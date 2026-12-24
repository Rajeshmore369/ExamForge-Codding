import assert from 'node:assert/strict';
import { ChildProcess, spawn } from 'node:child_process';
import { after, before, test } from 'node:test';
import { PROCTORING_CONSENT } from '@platform/shared';
import { removeDatabases, testEnvironment } from './environment';

const PORT = 4331;
const PASSWORD = 'test-only-password-123';
let server: ChildProcess;
let hr = '';

async function call(path: string, body?: unknown, as = hr) {
  const res = await fetch(`http://127.0.0.1:${PORT}/api/v1${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', Cookie: as },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, body: await res.json(), cookie: res.headers.get('set-cookie')?.split(';')[0] ?? '' };
}

const createTest = async (title: string) => {
  const questions = [
    { type: 'MCQ', description: 'Pick A', marks: 4, options: [{ text: 'A', correct: true }, { text: 'B', correct: false }] },
    { type: 'WRITTEN', description: 'Explain', marks: 6 },
  ];
  return (await call('/assessments', { title, durationMinutes: 60, questions })).body.data;
};
let people = 0;
const addStudent = async () =>
  (await call('/candidates', { name: 'Student', email: `student${++people}@candidates.test` })).body.data.id as string;
const invite = async (testId: string, ...candidateIds: string[]) =>
  (await call(`/assessments/${testId}/assign`, { candidateIds })).body.data as { id: string; secretCode: string }[];
const candidateOf = async (id: string) => (await call('/candidates')).body.data.find((c: any) => c.id === id);

async function start(secretCode: string) {
  const { body, cookie } = await call('/exam/authenticate', { secretCode }, '');
  const sessionId = body.data.session.id as string;
  await call('/exam/precheck', { sessionId, camera: true, microphone: true, browser: true, consent: PROCTORING_CONSENT.version }, cookie);
  assert.equal((await call('/exam/start', { sessionId }, cookie)).status, 200);
  return { sessionId, cookie };
}
type Exam = Awaited<ReturnType<typeof start>>;
const choose = (exam: Exam, asm: any, option: number) =>
  call(`/exam/${exam.sessionId}/choice`, { questionId: asm.questions[0].id, optionIds: [asm.questions[0].options[option].id] }, exam.cookie);
const write = (exam: Exam, asm: any, text: string) =>
  call(`/exam/${exam.sessionId}/written-answer`, { questionId: asm.questions[1].id, text }, exam.cookie);
const finish = async (exam: Exam) =>
  assert.equal((await call(`/exam/${exam.sessionId}/submit`, {}, exam.cookie)).body.data.session.state, 'COMPLETED');

before(async () => {
  server = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
    env: { ...process.env, ...(await testEnvironment()), PORT: String(PORT), SEED_PASSWORD: PASSWORD, RESEND_API_KEY: '' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 100; i++) {
    if (await fetch(`http://127.0.0.1:${PORT}/health`).then((r) => r.ok, () => false)) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  hr = (await call('/auth/login', { email: 'sarah.jenkins@nexuscloud.io', password: PASSWORD }, '')).cookie;
});
after(async () => {
  server.kill();
  await removeDatabases();
});

test('a student can take a second test, and both results stay', async () => {
  const [first, second] = [await createTest('Morning'), await createTest('Afternoon')];
  const id = await addStudent();
  const [one] = await invite(first.id, id);
  const morning = await start(one.secretCode);
  await choose(morning, first, 0);
  await write(morning, first, 'Morning answer');
  await finish(morning);

  const [two] = await invite(second.id, id);
  assert.notEqual(two.secretCode, one.secretCode);
  let student = await candidateOf(id);
  assert.deepEqual([student.status, student.results.length], ['INVITED', 1], 'the first result shows while the second test waits');
  const afternoon = await start(two.secretCode);
  await choose(afternoon, second, 1);
  await write(afternoon, second, 'Afternoon answer');

  // While the second exam runs, the first can be marked and decided.
  const ofFirst = `/reports/candidates/${id}`;
  const query = `?assignmentId=${one.id}`;
  await call(`${ofFirst}/marks${query}`, { questionId: first.questions[1].id, score: 5 });
  assert.equal((await call(`${ofFirst}/decision${query}`, { status: 'RE_EXAM_REQUESTED' })).body.error.code, 'EXAM_IN_PROGRESS');
  assert.equal((await call(`${ofFirst}/decision${query}`, { status: 'SHORTLISTED' })).status, 200);
  assert.equal((await candidateOf(id)).status, 'IN_PROGRESS');
  await finish(afternoon);

  student = await candidateOf(id);
  assert.deepEqual(
    student.results.map((r: any) => [r.assignmentId, r.assessmentTitle, r.totalScore, r.toMark]),
    [[one.id, 'Morning', 9, 0], [two.id, 'Afternoon', 0, 1]],
  );
  const reports = [(await call(ofFirst + query)).body.data, (await call(ofFirst)).body.data];
  assert.deepEqual(reports.map((r) => r.assessment.title), ['Morning', 'Afternoon']);
  assert.equal(reports[0].session.submissions[first.questions[1].id].writtenAnswer, 'Morning answer');
  assert.deepEqual(reports.map((r) => r.decision.status), ['SHORTLISTED', 'PENDING']);
  const [other] = await invite(second.id, await addStudent());
  assert.equal((await call(`${ofFirst}?assignmentId=${other.id}`)).status, 404, "another student's attempt");

  for (const asm of [first, second]) {
    assert.equal((await fetch(`http://127.0.0.1:${PORT}/api/v1/reports/export?assessmentId=${asm.id}`, { headers: { Cookie: hr } })).status, 200);
  }
});

test('a new attempt at the same test replaces only the result of that test', async () => {
  const [first, second] = [await createTest('Retaken'), await createTest('Kept')];
  const id = await addStudent();
  const [one] = await invite(first.id, id);
  await finish(await start(one.secretCode));
  await finish(await start((await invite(second.id, id))[0].secretCode));
  await call(`/reports/candidates/${id}/decision?assignmentId=${one.id}`, { status: 'RE_EXAM_REQUESTED' });
  const again = await start((await candidateOf(id)).assignment.secretCode);
  await choose(again, first, 0);
  await finish(again);
  const { results } = await candidateOf(id);
  assert.deepEqual(results.map((r: any) => [r.assessmentTitle, r.totalScore]), [['Kept', 0], ['Retaken', 4]]);
});

test('an invitation leaves out people who are taking an exam or already have the test', async () => {
  const [first, second] = [await createTest('One'), await createTest('Two')];
  const [running, done, waiting] = [await addStudent(), await addStudent(), await addStudent()];
  const [a, b, c] = await invite(first.id, running, done, waiting);
  const exam = await start(a.secretCode);
  await finish(await start(b.secretCode));

  assert.deepEqual(await invite(first.id, running, done, waiting), []);
  assert.equal((await candidateOf(waiting)).assignment.secretCode, c.secretCode, 'the code that was sent goes on working');

  const invited = (await invite(second.id, running, done, waiting)) as any[];
  assert.deepEqual(invited.map((i) => i.candidateId), [done, waiting]);
  assert.equal((await choose(exam, first, 0)).status, 200, 'the running exam goes on');
  assert.equal((await call('/exam/authenticate', { secretCode: c.secretCode }, '')).status, 404, 'an unused code is replaced');
});
