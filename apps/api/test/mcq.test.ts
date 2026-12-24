import assert from 'node:assert/strict';
import { ChildProcess, spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { AddressInfo } from 'node:net';
import { PROCTORING_CONSENT } from '@platform/shared';
import { after, before, test } from 'node:test';
import { removeDatabases, testEnvironment } from './environment';

const PORT = 4316;
const BASE = `http://127.0.0.1:${PORT}/api/v1`;
const PASSWORD = 'test-only-password-123';
// A stand-in for apps/runner that answers [1, 2] to every test.
const runner = createServer(async (req, res) => {
  let text = '';
  for await (const chunk of req) text += chunk;
  const outcomes = JSON.parse(text).tests.map(() => ({ status: 'OK', result: [1, 2], logs: '', ms: 1, memoryMb: 40 }));
  res.end(JSON.stringify({ outcomes }));
});
let server: ChildProcess;
let hr = '';

async function call(path: string, body?: unknown, as = hr, method = 'POST') {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', Cookie: as },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json(), cookie: res.headers.get('set-cookie')?.split(';')[0] ?? '' };
}

const SINGLE = {
  type: 'MCQ',
  description: 'Two plus two?',
  marks: 2,
  options: [
    { text: 'Three', correct: false },
    { text: 'Four', correct: true },
  ],
  explanation: 'secret-explanation',
};
const MULTIPLE = {
  type: 'MCQ',
  title: 'Primes',
  description: 'Which are prime?',
  marks: 3,
  options: [
    { text: 'Two', correct: true },
    { text: 'Four', correct: false },
    { text: 'Five', correct: true },
  ],
};
const CODING = {
  title: 'Pair',
  description: 'Return the pair',
  marks: 10,
  testCases: [
    { input: '1', expectedOutput: '[1, 2]', hidden: false },
    { input: '2', expectedOutput: '[9, 9]', hidden: true },
  ],
};

async function makeTest(questions: unknown[] = [SINGLE, MULTIPLE, CODING]) {
  const res = await call('/assessments', { title: 'Mixed', questions });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.data;
}
async function enter(assessmentId: string, candidateId: string) {
  const assigned = await call(`/assessments/${assessmentId}/assign`, { candidateIds: [candidateId] });
  const { secretCode } = assigned.body.data[0];
  const entered = await call('/exam/authenticate', { secretCode }, '');
  const as = entered.cookie;
  const { id } = entered.body.data.session;
  return {
    secretCode,
    entered: entered.body.data,
    start: async () => {
      await call('/exam/precheck', { sessionId: id, camera: true, microphone: true, browser: true, consent: PROCTORING_CONSENT.version }, as);
      return (await call('/exam/start', { sessionId: id }, as)).body.data;
    },
    choose: (questionId: string, optionIds: unknown) => call(`/exam/${id}/choice`, { questionId, optionIds }, as),
    explain: (questionId: string, optionIds: string[], explanation: unknown) =>
      call(`/exam/${id}/choice`, { questionId, optionIds, explanation }, as),
    post: (path: string, body: object) => call(`/exam/${id}/${path}`, body, as),
    finish: async () => (await call(`/exam/${id}/submit`, {}, as)).body.data.session,
  };
}
const report = async (id: string) => (await call(`/reports/candidates/${id}`, undefined, hr, 'GET')).body.data;

before(async () => {
  await new Promise<void>((r) => runner.listen(0, '127.0.0.1', r));
  server = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
    env: {
      ...process.env,
      ...(await testEnvironment()),
      PORT: String(PORT),
      SEED_PASSWORD: PASSWORD,
      RUNNER_TOKEN: 'shared-token',
      RUNNER_URL: `http://127.0.0.1:${(runner.address() as AddressInfo).port}`,
    },
    stdio: 'ignore',
  });
  for (let i = 0; i < 100; i++) {
    if (await fetch(`http://127.0.0.1:${PORT}/health`).then((r) => r.ok, () => false)) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  hr = (await call('/auth/login', { email: 'sarah.jenkins@nexuscloud.io', password: PASSWORD })).cookie;
});
after(async () => {
  server.kill();
  await removeDatabases();
  runner.close();
});

test('staff can add both question types, and a question without a type is a coding question', async () => {
  const { id } = await makeTest([]);
  const added = [];
  for (const q of [SINGLE, MULTIPLE, CODING]) added.push((await call(`/assessments/${id}/questions`, q)).body.data);
  assert.deepEqual(added.map((q) => q.type), ['MCQ', 'MCQ', 'CODING']);
  assert.deepEqual(added.map((q) => q.order), [1, 2, 3]);
  assert.equal(added[0].title, 'Two plus two?');
  assert.deepEqual([added[0].correctOptionIds, added[0].multipleAnswers], [['opt_2'], false]);
  assert.deepEqual([added[1].correctOptionIds, added[1].multipleAnswers], [['opt_1', 'opt_3'], true]);
  assert.equal(added[2].testCases[1].questionId, added[2].id);
});

test('incomplete questions are refused', async () => {
  const { id } = await makeTest([]);
  const wrong = [
    {},
    { ...SINGLE, type: 'ESSAY' },
    { ...SINGLE, description: ' ' },
    { ...SINGLE, options: SINGLE.options.slice(1) },
    { ...SINGLE, options: SINGLE.options.map((o) => ({ ...o, correct: false })) },
    { ...SINGLE, options: [{ text: 'A', correct: true }, { text: 'A ', correct: false }] },
    { ...SINGLE, marks: 0 },
    { ...CODING, testCases: [] },
  ];
  for (const q of wrong) assert.equal((await call(`/assessments/${id}/questions`, q)).status, 400, JSON.stringify(q));
  assert.equal((await call('/assessments', { title: 'x', questions: [wrong[1]] })).status, 400);
});

test('a candidate never sees which options are right, not even through the score', async () => {
  const asm = await makeTest();
  const [single, multiple, coding] = asm.questions;
  const exam = await enter(asm.id, 'cand_5');
  const seen: unknown[] = [exam.entered, await exam.start()];
  const right = await exam.choose(single.id, ['opt_2']);
  const wrong = await exam.choose(multiple.id, ['opt_1']);
  assert.deepEqual(Object.keys(right.body.data), ['savedAt']);
  assert.deepEqual(Object.keys(wrong.body.data), ['savedAt']);
  const submitted = await exam.post('submissions', { questionId: coding.id, language: 'python', sourceCode: 'x' });
  assert.equal(submitted.body.data.totalScore, 5); // The coding marks only
  const reopened = (await call('/exam/authenticate', { secretCode: exam.secretCode }, '')).body.data;
  assert.equal(reopened.session.totalScore, 5);
  assert.deepEqual(reopened.session.submissions[single.id].selectedOptionIds, ['opt_2']);
  const finished = await exam.finish();
  assert.equal(finished.totalScore, 7);
  for (const session of [reopened.session, finished]) {
    for (const q of [single, multiple]) {
      assert.deepEqual([session.submissions[q.id].status, session.submissions[q.id].score], ['PENDING', 0]);
    }
  }
  seen.push(reopened, finished);
  assert.doesNotMatch(JSON.stringify(seen), /correctOptionIds|secret-explanation/);
  assert.equal(exam.entered.assessment.questions[1].multipleAnswers, true);
});

test('all correct options and no others give the marks, and the last choice counts', async () => {
  const asm = await makeTest([SINGLE, MULTIPLE, { ...SINGLE, description: 'Again?' }]);
  const [single, multiple, cleared] = asm.questions;
  const exam = await enter(asm.id, 'cand_6');
  await exam.start();
  await exam.choose(single.id, ['opt_2']);
  await exam.choose(single.id, ['opt_1']); // Changed to a wrong option
  await exam.choose(multiple.id, ['opt_3', 'opt_1']);
  await exam.choose(cleared.id, ['opt_2']);
  await exam.choose(cleared.id, []);
  await exam.finish();
  const { summary, session } = await report('cand_6');
  assert.deepEqual([summary.finalScore, summary.maxScore, summary.percentage], [3, 7, 43]);
  assert.equal(session.submissions[single.id].status, 'WRONG_ANSWER');
  assert.equal(session.submissions[multiple.id].status, 'ACCEPTED');
  assert.equal(session.submissions[cleared.id], undefined);
  assert.equal((await exam.choose(single.id, ['opt_2'])).body.error.code, 'EXAM_OVER');
});

test('a candidate can explain a choice, which staff can read and which gives no marks', async () => {
  const asm = await makeTest([SINGLE, MULTIPLE, { ...SINGLE, description: 'Again?' }]);
  const [single, multiple, cleared] = asm.questions;
  const exam = await enter(asm.id, 'cand_6');
  await exam.start();
  assert.equal((await exam.explain(single.id, ['opt_1'], 'x'.repeat(2001))).status, 400);
  assert.equal((await exam.explain(single.id, ['opt_1'], 5)).status, 400);
  assert.deepEqual(Object.keys((await exam.explain(single.id, ['opt_1'], ' I counted\non my fingers ')).body.data), ['savedAt']);
  await exam.choose(single.id, ['opt_2']); // Without an explanation, the earlier one stays
  await exam.explain(multiple.id, ['opt_1', 'opt_3'], 'first thought');
  await exam.explain(multiple.id, ['opt_1'], '  '); // Taken back
  await exam.explain(cleared.id, ['opt_2'], 'gone');
  await exam.explain(cleared.id, [], 'gone');

  const reopened = (await call('/exam/authenticate', { secretCode: exam.secretCode }, '')).body.data;
  assert.equal(reopened.session.submissions[single.id].answerExplanation, 'I counted\non my fingers');
  await exam.finish();
  const { summary, session } = await report('cand_6');
  assert.equal(session.submissions[single.id].answerExplanation, 'I counted\non my fingers');
  assert.equal(session.submissions[multiple.id].answerExplanation, undefined);
  assert.equal(session.submissions[cleared.id], undefined);
  assert.equal(summary.finalScore, 2); // The marks for the one right choice
});

test('each question type accepts only its own kind of answer', async () => {
  const asm = await makeTest();
  const [single, multiple, coding] = asm.questions;
  const exam = await enter(asm.id, 'cand_5');
  assert.equal((await exam.choose(single.id, ['opt_1'])).body.error.code, 'EXAM_NOT_STARTED');
  await exam.start();
  const code = { questionId: single.id, language: 'python', sourceCode: 'x' };
  for (const path of ['run-code', 'submissions', 'draft']) {
    assert.equal((await exam.post(path, code)).body.error.code, 'WRONG_QUESTION_TYPE', path);
  }
  assert.equal((await exam.choose(coding.id, ['opt_1'])).body.error.code, 'WRONG_QUESTION_TYPE');
  assert.equal((await exam.choose('q_1', ['opt_1'])).status, 404); // A question of another test
  assert.equal((await exam.choose(single.id, ['opt_1', 'opt_2'])).status, 400); // Only one may be chosen
  assert.equal((await exam.choose(multiple.id, ['opt_9'])).status, 400);
  assert.equal((await exam.choose(multiple.id, 'opt_1')).status, 400);
});

test('questions can change until a candidate starts, and not while the exam runs', async () => {
  const asm = await makeTest([SINGLE]);
  const exam = await enter(asm.id, 'cand_1');
  assert.equal(exam.entered.session.maxScore, 2);
  const added = await call(`/assessments/${asm.id}/questions`, MULTIPLE);
  assert.equal(added.status, 201);
  assert.equal((await exam.start()).maxScore, 5);
  for (const res of [
    await call(`/assessments/${asm.id}/questions`, SINGLE),
    await call(`/assessments/${asm.id}/questions/from-bank`, { ids: ['py-slice'] }),
    await call(`/assessments/${asm.id}/questions/${added.body.data.id}`, undefined, hr, 'DELETE'),
  ]) {
    assert.equal(res.body.error?.code, 'EXAM_IN_PROGRESS');
  }
  await exam.finish();
  assert.equal((await call(`/assessments/${asm.id}/questions`, SINGLE)).status, 201);
});

test('the question bank is for staff only and fills a test', async () => {
  assert.equal((await call('/question-bank', undefined, '', 'GET')).status, 401);
  const bank = (await call('/question-bank', undefined, hr, 'GET')).body.data;
  const [template] = bank.templates;
  const asm = (await call('/assessments', { title: 'Ready', questionBankIds: template.questionIds })).body.data;
  assert.equal(asm.questions.length, template.questionIds.length);
  const added = await call(`/assessments/${asm.id}/questions/from-bank`, { ids: ['py-slice', 'code-fizzbuzz'] });
  assert.deepEqual(added.body.data.map((q: any) => [q.type, q.order]), [['MCQ', 13], ['CODING', 14]]);
  assert.equal((await call(`/assessments/${asm.id}/questions/from-bank`, { ids: ['nope'] })).status, 400);
  assert.equal((await call('/assessments', { title: 'x', questionBankIds: ['nope'] })).status, 400);
});
