import assert from 'node:assert/strict';
import { ChildProcess, spawn } from 'node:child_process';
import { PROCTORING_CONSENT } from '@platform/shared';
import { after, before, test } from 'node:test';
import { removeDatabases, testEnvironment } from './environment';

const PORT = 4330;
const PASSWORD = 'test-only-password-123';
let server: ChildProcess;
let hr = '';

async function call(path: string, body?: unknown, as = hr, method = body ? 'POST' : 'GET') {
  const res = await fetch(`http://127.0.0.1:${PORT}/api/v1${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Cookie: as },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, body: await res.json(), cookie: res.headers.get('set-cookie')?.split(';')[0] ?? '' };
}
async function until(ready: () => unknown) {
  for (let i = 0; i < 80 && !(await ready()); i++) await new Promise((r) => setTimeout(r, 100));
  assert.ok(await ready(), 'this did not happen in time');
}

const signIn = async (email: string) => (await call('/auth/login', { email, password: PASSWORD }, '')).cookie;
const candidateOf = async (id: string) => (await call('/candidates')).body.data.find((c: any) => c.id === id);
const completed = async (id: string) => (await candidateOf(id)).status === 'COMPLETED';

const createTest = async () => {
  const questions = [
    { type: 'MCQ', description: 'Pick A', marks: 4, options: [{ text: 'A', correct: true }, { text: 'B', correct: false }] },
    { type: 'WRITTEN', description: 'Explain', marks: 6 },
  ];
  return (await call('/assessments', { title: 'Stoppable', durationMinutes: 60, questions })).body.data;
};
let people = 0;
async function invited(testId: string) {
  const id = (await call('/candidates', { name: 'Student', email: `student${++people}@candidates.test` })).body.data.id as string;
  const [{ secretCode }] = (await call(`/assessments/${testId}/assign`, { candidateIds: [id] })).body.data;
  return { id, secretCode: secretCode as string };
}
async function enter(secretCode: string) {
  const { body, cookie } = await call('/exam/authenticate', { secretCode }, '');
  const sessionId = body.data.session.id as string;
  await call('/exam/precheck', { sessionId, camera: true, microphone: true, browser: true, consent: PROCTORING_CONSENT.version }, cookie);
  return { sessionId, cookie };
}
const start = ({ sessionId, cookie }: Awaited<ReturnType<typeof enter>>) => call('/exam/start', { sessionId }, cookie);
async function taking(testId: string) {
  const person = await invited(testId);
  const exam = await enter(person.secretCode);
  assert.equal((await start(exam)).status, 200);
  return { ...person, ...exam };
}
const choose = (exam: { sessionId: string; cookie: string }, asm: any, option: number) =>
  call(`/exam/${exam.sessionId}/choice`, { questionId: asm.questions[0].id, optionIds: [asm.questions[0].options[option].id] }, exam.cookie);

before(async () => {
  server = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
    env: { ...process.env, ...(await testEnvironment()), PORT: String(PORT), SEED_PASSWORD: PASSWORD, RESEND_API_KEY: '' },
  });
  await until(() => fetch(`http://127.0.0.1:${PORT}/health`).then((r) => r.ok, () => false));
  hr = await signIn('sarah.jenkins@nexuscloud.io');
});
after(async () => {
  server.kill();
  await removeDatabases();
});

test('stopping a test ends every running exam with its saved answers, and no other test', async () => {
  const asm = await createTest();
  const other = await createTest();
  const [a, b, elsewhere] = [await taking(asm.id), await taking(asm.id), await taking(other.id)];
  await choose(a, asm, 0);
  await call(`/exam/${a.sessionId}/written-answer`, { questionId: asm.questions[1].id, text: 'Because' }, a.cookie);

  const { status, body } = await call(`/assessments/${asm.id}/stop`, {});
  assert.deepEqual([status, body.data.stopped], [200, 2]);
  assert.equal((await choose(b, asm, 0)).body.error.code, 'EXAM_OVER');

  await until(async () => (await completed(a.id)) && (await completed(b.id)));
  const report = (await call(`/reports/candidates/${a.id}`)).body.data;
  assert.equal(report.session.endedByStaff, true);
  assert.deepEqual([report.summary.finalScore, report.summary.toMark], [4, 1]);
  assert.equal(report.session.submissions[asm.questions[1].id].writtenAnswer, 'Because');
  const submitted = await call(`/exam/${a.sessionId}/submit`, {}, a.cookie);
  assert.equal(submitted.body.data.session.endedByStaff, true, 'the student is told why it ended');

  assert.equal((await choose(elsewhere, other, 0)).status, 200);
  const log = (await call('/audit-logs')).body.data.find((l: any) => l.action === 'STOPPED_EXAM');
  assert.match(log.details, /ended 2 running exams/);
});

test('nobody can start a stopped test until it is reopened, and ended exams stay ended', async () => {
  const asm = await createTest();
  const [running, ready, waiting] = [await taking(asm.id), await invited(asm.id), await invited(asm.id)];
  const atDeviceCheck = await enter(ready.secretCode);
  await call(`/assessments/${asm.id}/stop`, {});

  assert.equal((await start(atDeviceCheck)).body.error.code, 'EXAM_STOPPED');
  const refused = await call('/exam/authenticate', { secretCode: waiting.secretCode }, '');
  assert.deepEqual([refused.status, refused.body.error.code], [403, 'EXAM_STOPPED']);
  assert.ok(!JSON.stringify(refused.body).includes('questions'));
  assert.equal((await call(`/assessments/${asm.id}/assign`, { candidateIds: [waiting.id] })).body.error.code, 'EXAM_STOPPED');
  assert.deepEqual((await call('/candidates/send-again', { candidateIds: [waiting.id] })).body.data, { sending: 0, skipped: 1 });

  // A new exam time alone does not open it.
  const at = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
  await call(`/assessments/${asm.id}`, { schedule: { opensAt: at(-1), lastStartAt: at(60), timeZone: 'Asia/Kolkata' } }, hr, 'PATCH');
  assert.equal((await start(atDeviceCheck)).body.error.code, 'EXAM_STOPPED');

  // Someone who gets a new attempt after the stop can take it while the others cannot.
  await until(() => completed(running.id));
  await call(`/reports/candidates/${running.id}/decision`, { status: 'RE_EXAM_REQUESTED' });
  const again = await enter((await candidateOf(running.id)).assignment.secretCode);
  assert.equal((await start(again)).status, 200);

  assert.equal((await call(`/assessments/${asm.id}/reopen`, {})).body.data.stoppedAt, undefined);
  assert.equal((await start(atDeviceCheck)).status, 200);
  assert.equal((await start(running)).body.error?.code, 'EXAM_OVER');
});

test('one exam can be stopped while the others go on', async () => {
  const asm = await createTest();
  const [a, b] = [await taking(asm.id), await taking(asm.id)];
  assert.equal((await call(`/candidates/${a.id}/stop-exam`, {})).status, 200);
  assert.equal((await choose(a, asm, 0)).body.error.code, 'EXAM_OVER');
  assert.equal((await choose(b, asm, 0)).status, 200);
  await until(() => completed(a.id));
  const twice = await call(`/candidates/${a.id}/stop-exam`, {});
  assert.deepEqual([twice.status, twice.body.error.code], [409, 'EXAM_NOT_RUNNING']);
  assert.equal((await start(await enter((await invited(asm.id)).secretCode))).status, 200, 'others can still start');
});

test('only managers of the same company can stop an exam', async () => {
  const asm = await createTest();
  const exam = await taking(asm.id);
  const stranger = (
    await call('/auth/register-company', { companyName: 'Other', adminName: 'Other', adminEmail: 'boss@other.test', password: PASSWORD }, '')
  ).cookie;
  const recruiter = await signIn('alex.recruiter@nexuscloud.io');
  const paths = [`/assessments/${asm.id}/stop`, `/assessments/${asm.id}/reopen`, `/candidates/${exam.id}/stop-exam`];
  for (const path of paths) {
    assert.equal((await call(path, {}, stranger)).status, 404);
    assert.equal((await call(path, {}, recruiter)).status, 403);
    assert.equal((await call(path, {}, exam.cookie)).status, 401);
  }
  assert.equal((await choose(exam, asm, 0)).status, 200);
});
