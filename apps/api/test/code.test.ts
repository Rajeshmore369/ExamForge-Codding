import assert from 'node:assert/strict';
import { ChildProcess, spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { AddressInfo } from 'node:net';
import { PROCTORING_CONSENT } from '@platform/shared';
import { after, before, test } from 'node:test';
import { endRunningExam, removeDatabases, testEnvironment } from './environment';

// A stand-in for apps/runner, so these tests need no Docker.
const PORT = 4312;
const BASE = `http://127.0.0.1:${PORT}/api/v1`;
let reply: { status: number; delayMs?: number; result?: unknown } = { status: 200 };
const received: { auth?: string; body: any }[] = [];
const runner = createServer(async (req, res) => {
  let text = '';
  for await (const chunk of req) text += chunk;
  const body = JSON.parse(text);
  received.push({ auth: req.headers.authorization, body });
  await new Promise((r) => setTimeout(r, reply.delayMs ?? 0));
  const outcomes = body.tests.map(() => ({ status: 'OK', result: reply.result, logs: '', ms: 1, memoryMb: 40 }));
  res.writeHead(reply.status).end(JSON.stringify({ outcomes }));
});
let server: ChildProcess;
let cookie = '';
let hr = '';
const PASSWORD = 'test-only-password-123';
let sessionId = '';

async function call(path: string, body?: unknown, as = cookie, method = 'POST') {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', Cookie: as },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json(), cookie: res.headers.get('set-cookie')?.split(';')[0] ?? '' };
}
const submit = (over = {}) =>
  call(`/exam/${sessionId}/submissions`, { questionId: 'q_1', language: 'python', sourceCode: 'x', ...over });

async function enter(secretCode: string) {
  const res = await call('/exam/authenticate', { secretCode }, '');
  return { status: res.status, body: res.body, cookie: res.cookie, id: res.body.data?.session.id as string };
}
async function begin(as: string, id: string) {
  await call('/exam/precheck', { sessionId: id, camera: true, microphone: true, browser: true, consent: PROCTORING_CONSENT.version }, as);
  return call('/exam/start', { sessionId: id }, as);
}
/** Invites a candidate to a new assessment and returns the access code. */
async function invite(candidateId: string, durationMinutes = 60): Promise<string> {
  await endRunningExam(`http://127.0.0.1:${PORT}/api/v1`, hr, candidateId);
  const asm = await call('/assessments', { title: 'T', durationMinutes }, hr);
  return (await call(`/assessments/${asm.body.data.id}/assign`, { candidateIds: [candidateId] }, hr)).body.data[0].secretCode;
}
const answer = (as: string, id: string, questionId = 'q_1') =>
  call(`/exam/${id}/submissions`, { questionId, language: 'python', sourceCode: 'x' }, as);
const report = async (candidateId: string) => (await call(`/reports/candidates/${candidateId}`, undefined, hr, 'GET')).body.data;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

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
  ({ cookie, id: sessionId } = await enter('CODE-AC88'));
  await begin(cookie, sessionId);
  hr = (await call('/auth/login', { email: 'sarah.jenkins@nexuscloud.io', password: PASSWORD })).cookie;
});
after(async () => {
  server.kill();
  await removeDatabases();
  runner.close();
});

test('scores by comparing results in the API and never sends expected answers', async () => {
  reply = { status: 200, result: [0, 2] };
  const res = await submit();
  assert.equal(res.body.data.evalResult.passedCount, 1);
  assert.equal(res.body.data.submission.score, 8);
  const sent = received.at(-1)!;
  assert.equal(sent.auth, 'Bearer shared-token');
  assert.deepEqual(Object.keys(sent.body.tests[0]).sort(), ['args', 'memoryLimitMb', 'timeLimitMs']);
  assert.deepEqual(sent.body.tests[0].args, [[1, 5, 3, 4, 2], 2]);
});

test('unsupported languages and oversized code are refused', async () => {
  assert.equal((await submit({ language: 'cobol' })).body.error.code, 'UNSUPPORTED_LANGUAGE');
  assert.equal((await submit({ language: undefined })).status, 400);
  assert.equal((await submit({ sourceCode: 'x'.repeat(100_001) })).status, 400);
});

test('a runner failure gives 503 and keeps the earlier score', async () => {
  reply = { status: 500 };
  const failed = await submit();
  assert.equal(failed.status, 503);
  assert.equal(failed.body.error.code, 'RUNNER_UNAVAILABLE');
  reply = { status: 200, result: 'wrong' };
  assert.equal((await submit({ questionId: 'q_2' })).body.data.totalScore, 8);
});

test('one session can run only one evaluation at a time', async () => {
  reply = { status: 200, delayMs: 300 };
  const statuses = (await Promise.all([submit(), submit()])).map((r) => r.status);
  assert.deepEqual(statuses.sort(), [200, 429]);
  reply = { status: 200 };
  assert.equal((await submit()).status, 200);
});

test('candidates get blank starter code and no hidden tests', async () => {
  const { body } = await enter(await invite('cand_6'));
  const { questions } = body.data.assessment;
  assert.ok(questions.length > 0);
  for (const q of questions) {
    assert.ok(q.testCases.every((tc: any) => !tc.hidden));
    for (const code of Object.values<string>(q.starterCode)) {
      assert.match(code, /Your code here/);
      assert.doesNotMatch(code, /\breturn\b/);
    }
  }
  assert.equal(body.data.candidate.assignment, undefined);
});

test('nothing sent to a candidate reveals a hidden test', async () => {
  const { cookie: as, id } = await enter(await invite('cand_6'));
  await begin(as, id);
  reply = { status: 200, result: 'stolen-hidden-input' };
  const submitted = await answer(as, id);
  const hidden = submitted.body.data.evalResult.testCaseResults.filter((r: any) => r.hidden);
  assert.equal(hidden.length, 2);
  for (const r of hidden) assert.deepEqual([r.input, r.expectedOutput, r.actualOutput, r.error], ['', '', '', undefined]);
  const finished = await call(`/exam/${id}/submit`, {}, as);
  for (const res of [submitted, finished]) assert.doesNotMatch(JSON.stringify(res.body), /\[10, 20, 30, 40\]|\[7, 3, 5, 1\]/);
  // HR still sees everything.
  assert.match(JSON.stringify(await report('cand_6')), /\[7, 3, 5, 1\]/);
});

test('the exam must be checked and started first, and its deadline never moves', async () => {
  const { cookie: as, id } = await enter(await invite('cand_5'));
  assert.equal((await call('/exam/start', { sessionId: id }, as)).body.error.code, 'PRECHECK_REQUIRED');
  assert.equal((await answer(as, id)).body.error.code, 'EXAM_NOT_STARTED');
  assert.equal((await call(`/exam/${id}/submit`, {}, as)).status, 409);
  const first = await begin(as, id);
  await wait(50);
  const again = await begin(as, id);
  assert.equal(again.body.data.state, 'IN_PROGRESS');
  assert.equal(again.body.data.expiresAt, first.body.data.expiresAt);
});

test('a finished exam cannot be changed or restarted, and finishing twice is harmless', async () => {
  const { cookie: as, id } = await enter(await invite('cand_5'));
  await begin(as, id);
  const first = await call(`/exam/${id}/submit`, {}, as);
  assert.equal(first.body.data.session.state, 'COMPLETED');
  assert.equal((await call(`/exam/${id}/submit`, {}, as)).body.data.session.submittedAt, first.body.data.session.submittedAt);
  for (const res of [
    await answer(as, id),
    await call(`/exam/${id}/run-code`, { questionId: 'q_1', language: 'python', sourceCode: 'x' }, as),
    await call(`/proctoring/${id}/events`, { type: 'TAB_SWITCH' }, as),
    await call('/exam/precheck', { sessionId: id }, as),
    await call('/exam/start', { sessionId: id }, as),
  ]) {
    assert.equal(res.body.error?.code, 'EXAM_OVER');
  }
});

test('late answers are refused, and an abandoned exam is submitted at its deadline', async () => {
  const { cookie: as, id } = await enter(await invite('cand_2', 0.02));
  const started = await begin(as, id);
  await wait(1300);
  assert.equal((await answer(as, id)).body.error.code, 'EXAM_OVER');

  const other = await enter(await invite('cand_5', 0.02));
  await begin(other.cookie, other.id);
  await wait(6500); // No request from the candidate: only the server's own check can finish it.
  const abandoned = await report('cand_5');
  assert.equal(abandoned.session.id, other.id);
  assert.equal(abandoned.session.submittedAt, abandoned.session.expiresAt);
  assert.equal((await report('cand_2')).session.submittedAt, started.body.data.expiresAt);
});

test('an answer sent before the deadline still counts if it finishes after', async () => {
  const { cookie: as, id } = await enter(await invite('cand_6', 0.02));
  await begin(as, id);
  reply = { status: 200, result: [0, 2], delayMs: 1500 };
  const [sent, finished] = await Promise.all([answer(as, id), wait(1300).then(() => call(`/exam/${id}/submit`, {}, as))]);
  assert.equal(sent.status, 200);
  assert.equal(finished.body.data.session.totalScore, 8);
  reply = { status: 200 };
});

test('a re-exam is a clean attempt with a new code, and the old code stops working', async () => {
  assert.equal((await enter('CODE-LD90')).body.data.session.state, 'COMPLETED');
  await call('/reports/candidates/cand_3/decision', { status: 'RE_EXAM_REQUESTED' }, hr);
  const list = (await call('/candidates', undefined, hr, 'GET')).body.data;
  const { secretCode } = list.find((c: any) => c.id === 'cand_3').assignment;
  assert.match(secretCode, /^CODE(-[2-9A-HJKMNP-Z]{4}){3}$/);
  assert.equal((await enter('CODE-LD90')).status, 404);
  const { session } = (await enter(secretCode)).body.data;
  assert.deepEqual([session.state, session.totalScore, session.submissions], ['AUTHENTICATING', undefined, {}]);
  assert.doesNotMatch(JSON.stringify((await call('/audit-logs', undefined, hr, 'GET')).body), new RegExp(secretCode));
});

test('a new invitation cancels an attempt that has not started', async () => {
  const old = await enter(await invite('cand_1'));
  await invite('cand_1');
  assert.equal((await begin(old.cookie, old.id)).body.error.code, 'EXAM_OVER');
});
