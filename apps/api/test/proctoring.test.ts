import assert from 'node:assert/strict';
import { ChildProcess, spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { AddressInfo } from 'node:net';
import { PROCTORING_CONSENT } from '@platform/shared';
import { after, before, test } from 'node:test';
import { endRunningExam, removeDatabases, testEnvironment } from './environment';

// A stand-in for apps/runner. Code containing "good" returns [0, 2], which is the right answer to one sample of q_1.
const PORT = 4313;
const BASE = `http://127.0.0.1:${PORT}/api/v1`;
let runnerUp = true;
let runs = 0;
const runner = createServer(async (req, res) => {
  let text = '';
  for await (const chunk of req) text += chunk;
  const { source, tests } = JSON.parse(text);
  runs++;
  const outcomes = tests.map(() => ({ status: 'OK', result: source.includes('good') ? [0, 2] : 'no', logs: '', ms: 1, memoryMb: 40 }));
  res.writeHead(runnerUp ? 200 : 500).end(JSON.stringify({ outcomes }));
});
let server: ChildProcess;
let hr = '';
const PASSWORD = 'test-only-password-123';
const JPEG = 'data:image/jpeg;base64,/9j/4AAQ';

let agent = 'test'; // The browser that requests say they come from
async function call(path: string, body: unknown, as: string, method = 'POST') {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', Cookie: as, 'User-Agent': agent },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json(), cookie: res.headers.get('set-cookie')?.split(';')[0] ?? '' };
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const report = async (candidateId: string) =>
  (await call(`/reports/candidates/${candidateId}`, undefined, hr, 'GET')).body.data;

async function begin(candidateId: string, durationMinutes = 60) {
  await endRunningExam(`http://127.0.0.1:${PORT}/api/v1`, hr, candidateId);
  const asm = await call('/assessments', { title: 'T', durationMinutes }, hr);
  const [{ secretCode }] = (await call(`/assessments/${asm.body.data.id}/assign`, { candidateIds: [candidateId] }, hr)).body.data;
  const entered = await call('/exam/authenticate', { secretCode }, '');
  const as = entered.cookie;
  const id = entered.body.data.session.id as string;
  await call('/exam/precheck', { sessionId: id, camera: true, microphone: true, browser: true, latency: 20, consent: PROCTORING_CONSENT.version }, as);
  await call('/exam/start', { sessionId: id }, as);
  return {
    secretCode,
    as,
    id,
    questions: entered.body.data.assessment.questions,
    event: (type: string, over = {}) => call(`/proctoring/${id}/events`, { type, ...over }, as),
    beat: (over = {}) =>
      call(`/proctoring/${id}/heartbeat`, { camera: true, microphone: true, faceCheck: true, focused: true, ...over }, as),
    draft: (sourceCode: string, over = {}) =>
      call(`/exam/${id}/draft`, { questionId: 'q_1', language: 'python', sourceCode, ...over }, as),
    answer: (sourceCode: string) =>
      call(`/exam/${id}/submissions`, { questionId: 'q_1', language: 'python', sourceCode }, as),
    finish: () => call(`/exam/${id}/submit`, {}, as),
    assessmentId: asm.body.data.id as string,
  };
}

before(async () => {
  await new Promise<void>((r) => runner.listen(0, '127.0.0.1', r));
  server = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
    env: {
      ...process.env,
      ...(await testEnvironment()),
      PORT: String(PORT),
      SEED_PASSWORD: PASSWORD,
      RUNNER_URL: `http://127.0.0.1:${(runner.address() as AddressInfo).port}`,
    },
    stdio: 'ignore',
  });
  for (let i = 0; i < 100; i++) {
    if (await fetch(`http://127.0.0.1:${PORT}/health`).then((r) => r.ok, () => false)) break;
    await wait(100);
  }
  hr = (await call('/auth/login', { email: 'sarah.jenkins@nexuscloud.io', password: PASSWORD }, '')).cookie;
});
after(async () => {
  server.kill();
  await removeDatabases();
  runner.close();
});

test('the exam does not start until the candidate agrees to the camera, and the agreement is kept', async () => {
  const asm = await call('/assessments', { title: 'Consent' }, hr);
  const [{ secretCode }] = (await call(`/assessments/${asm.body.data.id}/assign`, { candidateIds: ['cand_6'] }, hr)).body.data;
  const entered = await call('/exam/authenticate', { secretCode }, '');
  const sessionId = entered.body.data.session.id;
  const check = (consent?: string) =>
    call('/exam/precheck', { sessionId, camera: true, microphone: true, browser: true, consent }, entered.cookie);
  for (const consent of [undefined, '', 'an older text']) assert.equal((await check(consent)).status, 400);
  assert.equal((await call('/exam/start', { sessionId }, entered.cookie)).body.error.code, 'PRECHECK_REQUIRED');

  const { consent } = (await check(PROCTORING_CONSENT.version)).body.data;
  assert.equal(consent.version, PROCTORING_CONSENT.version);
  assert.ok(Math.abs(Date.now() - Date.parse(consent.givenAt)) < 5000);
  // Coming back later does not change when the candidate first agreed.
  assert.deepEqual((await check(PROCTORING_CONSENT.version)).body.data.consent, consent);
});

test('the exam does not start without a camera and a microphone', async () => {
  const entered = await call('/exam/authenticate', { secretCode: 'CODE-AC88' }, '');
  const sessionId = entered.body.data.session.id;
  for (const checks of [{}, { camera: false, microphone: true, browser: true, consent: PROCTORING_CONSENT.version }, { camera: true, microphone: false, browser: true, consent: PROCTORING_CONSENT.version }]) {
    assert.equal((await call('/exam/precheck', { sessionId, ...checks }, entered.cookie)).status, 400);
  }
  assert.equal((await call('/exam/start', { sessionId }, entered.cookie)).body.error.code, 'PRECHECK_REQUIRED');
});

test('the server decides what an event is worth and refuses anything else', async () => {
  const exam = await begin('cand_5');
  for (const [type, over] of [
    ['MADE_UP', {}],
    ['TAB_SWITCH', { severity: 'LOW' }],
    ['TAB_SWITCH', { metadata: { message: '<b>x</b>' } }],
    ['TAB_SWITCH', { evidenceUrl: 'https://example.com/x.png' }],
    ['TAB_SWITCH', { evidenceBase64: 'data:text/html;base64,AAAA' }],
    ['TAB_SWITCH', { evidenceBase64: `data:image/jpeg;base64,${'A'.repeat(200_000)}` }],
  ] as const) {
    assert.equal((await exam.event(type, over)).status, 400);
  }
  const ok = await exam.event('COPY_PASTE_ATTEMPT', { evidenceBase64: JPEG, detail: { action: 'PASTE', count: 300 } });
  assert.deepEqual(ok.body.data, { state: 'IN_PROGRESS', strikes: 1, trustScore: 94 });
  await exam.finish();
  const [event] = (await report('cand_5')).session.proctoringSession.events;
  assert.deepEqual([event.severity, event.evidenceUrl, event.metadata.count], ['MEDIUM', JPEG, 300]);
});

test('leaving the tab is one strike, not two', async () => {
  const exam = await begin('cand_5');
  await exam.event('WINDOW_BLUR');
  assert.equal((await exam.event('TAB_SWITCH')).body.data.strikes, 1);
});

test('an event that is sent again after a lost answer counts once', async () => {
  const exam = await begin('cand_5');
  const eventId = '7b0d3a52-1f0e-4a59-9c1d-2f6f3d1f0a11';
  assert.equal((await exam.event('TAB_SWITCH', { eventId })).body.data.strikes, 1);
  await wait(2050);
  assert.equal((await exam.event('TAB_SWITCH', { eventId })).body.data.strikes, 1);
  assert.equal((await exam.event('TAB_SWITCH', { eventId: 'x' })).status, 400);
  assert.equal((await exam.event('TAB_SWITCH')).body.data.strikes, 2);
});

test('the report says when the exam was taken on a phone', async () => {
  for (const [candidateId, browser, phone] of [
    ['cand_1', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1', true],
    ['cand_2', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36', false],
  ] as const) {
    agent = browser;
    const exam = await begin(candidateId);
    await exam.finish();
    assert.equal((await report(candidateId)).session.hardwareChecks.phone, phone);
  }
  agent = 'test';
});

test('a test with phones turned off refuses phones, and staff can change that at any time', async () => {
  const PHONE = 'Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 Chrome/143.0.0.0 Mobile Safari/537.36';
  const make = (over = {}) => call('/assessments', { title: 'No phones', ...over }, hr).then((r) => r.body.data);
  assert.equal((await make()).phonesAllowed, true);
  const { id } = await make({ phonesAllowed: false });
  const allow = (phonesAllowed: unknown, as = hr) => call(`/assessments/${id}`, { phonesAllowed }, as, 'PATCH');
  const [{ secretCode }] = (await call(`/assessments/${id}/assign`, { candidateIds: ['cand_6'] }, hr)).body.data;
  const enter = async (browser: string, over = {}) => {
    agent = browser;
    const entered = await call('/exam/authenticate', { secretCode, ...over }, '');
    agent = 'test';
    return entered;
  };

  for (const refused of [await enter(PHONE), await enter('test', { phone: true })]) {
    assert.deepEqual([refused.status, refused.body.error.code, refused.cookie], [403, 'PHONE_NOT_ALLOWED', '']);
  }
  const laptop = await enter('test');
  assert.equal(laptop.status, 200);
  const sessionId = laptop.body.data.session.id;
  const check = (over = {}) =>
    call('/exam/precheck', { sessionId, camera: true, microphone: true, browser: true, ...over }, laptop.cookie);
  assert.equal((await check({ phone: true })).body.error.code, 'PHONE_NOT_ALLOWED');

  assert.equal((await allow(true, '')).status, 401);
  assert.equal((await allow('yes')).status, 400);
  assert.equal((await allow(true)).body.data.phonesAllowed, true);
  assert.equal((await enter(PHONE)).status, 200);
});

test('an exam that is running on a phone goes on there when staff turn phones off', async () => {
  agent = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1';
  const exam = await begin('cand_6');
  await call(`/assessments/${exam.assessmentId}`, { phonesAllowed: false }, hr, 'PATCH');
  assert.equal((await call('/exam/authenticate', { secretCode: exam.secretCode }, '')).status, 200);
  agent = 'test';
});

test('face and voice signals never give strikes, and their effect is limited', async () => {
  const exam = await begin('cand_5');
  let last: any;
  for (let i = 0; i < 4; i++) {
    for (const type of ['NO_FACE', 'MULTIPLE_FACES', 'VOICE_DETECTED']) last = await exam.event(type);
    await wait(2050);
  }
  assert.deepEqual(last.body.data, { state: 'IN_PROGRESS', strikes: 0, trustScore: 60 });
});

test('strikes survive coming back, the fifth ends the exam, and saved code is graded', async () => {
  const exam = await begin('cand_6');
  await exam.draft('good');
  for (const type of ['TAB_SWITCH', 'COPY_PASTE_ATTEMPT', 'DEVTOOLS_ATTEMPT', 'CAMERA_DISABLED']) await exam.event(type);
  const back = await call('/exam/authenticate', { secretCode: exam.secretCode }, '');
  assert.equal(back.body.data.session.proctoringSession.strikes, 4);
  await wait(2050);
  const fifth = await exam.event('WINDOW_BLUR');
  assert.equal(fifth.body.data.strikes, 5);
  assert.notEqual(fifth.body.data.state, 'IN_PROGRESS');
  assert.equal((await exam.answer('good')).body.error.code, 'EXAM_OVER');
  const { session } = (await exam.finish()).body.data;
  assert.deepEqual([session.state, session.totalScore, session.proctoringSession.endedByStrikes], ['COMPLETED', 8, true]);
  assert.equal((await report('cand_6')).summary.integrityRisk, 'HIGH');
});

test('time without a camera is reported as not monitored', async () => {
  const exam = await begin('cand_1');
  await exam.beat({ camera: false });
  await wait(1200);
  await exam.beat();
  await exam.finish();
  const { session, summary } = await report('cand_1');
  const { gaps, coveragePercent } = session.proctoringSession.monitoring;
  assert.equal(gaps[0].reason, 'CAMERA_OFF');
  assert.ok(coveragePercent < 50, `coverage ${coveragePercent}`);
  assert.equal(summary.integrityRisk, 'HIGH');
  assert.equal((await exam.beat()).body.error.code, 'EXAM_OVER');
});

test('saved code comes back after a reload, and invalid drafts are refused', async () => {
  const exam = await begin('cand_2');
  assert.equal((await exam.draft('half done')).status, 200);
  const back = await call('/exam/authenticate', { secretCode: exam.secretCode }, '');
  const saved = back.body.data.session.drafts.q_1;
  assert.deepEqual([saved.language, saved.sourceCode], ['python', 'half done']);
  assert.equal((await exam.draft('x', { language: 'cobol' })).status, 400);
  assert.equal((await exam.draft('x'.repeat(100_001))).status, 400);
  assert.equal((await exam.draft('x', { questionId: 'nope' })).status, 404);
});

test('saved code is graded at the deadline when the browser is gone', async () => {
  const exam = await begin('cand_2', 0.02);
  await exam.draft('good');
  await wait(6500);
  const { session, summary } = await report('cand_2');
  assert.deepEqual([session.id, summary.finalScore, session.submissions.q_1.autoSubmitted], [exam.id, 8, true]);
  assert.equal(session.submittedAt, session.expiresAt);
  assert.equal((await exam.draft('late')).body.error.code, 'EXAM_OVER');
});

test('worse edits keep the submitted score, and unchanged code is not run again', async () => {
  const worse = await begin('cand_1');
  await worse.answer('good');
  await worse.draft('broken edit');
  assert.equal((await worse.finish()).body.data.session.totalScore, 8);

  const same = await begin('cand_1');
  await same.answer('good');
  await same.draft('good');
  await same.draft(same.questions[1].starterCode.python, { questionId: 'q_2' });
  const before = runs;
  await same.finish();
  assert.equal(runs, before);
});

test('if the runner is down at the end, grading waits for it and nothing can be changed meanwhile', async () => {
  const exam = await begin('cand_2');
  await exam.draft('good');
  runnerUp = false;
  const finished = await exam.finish();
  assert.equal(finished.body.data.session.state, 'EVALUATING');
  assert.equal((await exam.draft('changed')).body.error.code, 'EXAM_OVER');
  runnerUp = true;
  await wait(5500);
  assert.equal((await exam.finish()).body.data.session.state, 'COMPLETED');
  assert.equal((await report('cand_2')).summary.finalScore, 8);
});
