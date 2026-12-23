import assert from 'node:assert/strict';
import { ChildProcess, spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { AddressInfo } from 'node:net';
import { PROCTORING_CONSENT } from '@platform/shared';
import { after, before, test } from 'node:test';
import { removeDatabases, testEnvironment } from './environment';

const PORT = 4315;
const PASSWORD = 'test-only-password-123';
const FROM = 'ExamForge <exams@exams.test>';

// Stands in for Resend, so no real email is sent.
let answers: (number | [status: number, body: object])[] = [];
const received: { path?: string; authorization?: string; key?: string; body: any }[] = [];
const resend = createServer(async (req, res) => {
  let text = '';
  for await (const chunk of req) text += chunk;
  const { authorization, 'idempotency-key': key } = req.headers;
  received.push({ path: req.url, authorization, key: String(key), body: JSON.parse(text) });
  const answer = answers.shift() ?? 200;
  const [status, content] = Array.isArray(answer) ? answer : [answer, answer === 200 ? { id: 'x' } : { message: 'no' }];
  res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(content));
});
const runner = createServer(async (req, res) => {
  let text = '';
  for await (const chunk of req) text += chunk;
  const outcomes = JSON.parse(text).tests.map(() => ({ status: 'OK', result: [0, 2], logs: '', ms: 1, memoryMb: 40 }));
  res.end(JSON.stringify({ outcomes }));
});
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
let server: ChildProcess;
let output = '';
let hr = '';

async function call(path: string, body?: unknown, as = hr, method = body ? 'POST' : 'GET') {
  const res = await fetch(`http://127.0.0.1:${PORT}/api/v1${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Cookie: as },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, body: await res.json(), cookie: res.headers.get('set-cookie')?.split(';')[0] ?? '' };
}
const audit = async () => (await call('/audit-logs')).body.data.filter((l: any) => l.userName === 'Email service');
async function until(ready: () => unknown) {
  for (let i = 0; i < 80 && !(await ready()); i++) await wait(100);
  assert.ok(await ready(), 'this did not happen in time');
}
async function invite(name: string, email: string) {
  const candidate = (await call('/candidates', { name, email })).body.data;
  const assessment = (await call('/assessments', { title: 'Graphs & <Trees>', durationMinutes: 60 })).body.data;
  const [{ secretCode }] = (await call(`/assessments/${assessment.id}/assign`, { candidateIds: [candidate.id] })).body.data;
  return { id: candidate.id as string, secretCode: secretCode as string };
}

before(async () => {
  for (const s of [resend, runner]) await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
  const url = (s: typeof resend) => `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
  server = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
    env: {
      ...process.env,
      ...(await testEnvironment()),
      PORT: String(PORT),
      SEED_PASSWORD: PASSWORD,
      RUNNER_URL: url(runner),
      WEB_URL: 'https://exams.test',
      RESEND_API_KEY: 'key-for-tests',
      RESEND_BASE_URL: url(resend),
      EMAIL_FROM: FROM,
    },
  });
  for (const stream of [server.stdout!, server.stderr!]) stream.on('data', (d) => (output += d));
  await until(() => fetch(`http://127.0.0.1:${PORT}/health`).then((r) => r.ok, () => false));
  hr = (await call('/auth/login', { email: 'sarah.jenkins@nexuscloud.io', password: PASSWORD }, '')).cookie;
});
after(async () => {
  server.kill();
  resend.close();
  runner.close();
  await removeDatabases();
});

test('an invitation goes to Resend with the code and link, and without HTML from other people', async () => {
  const { secretCode } = await invite('<img src=x> O"Neil', 'one@candidates.test');
  await until(() => received.length === 1);
  const [{ path, authorization, body }] = received;
  assert.deepEqual([path, authorization, body.from, body.to], ['/emails', 'Bearer key-for-tests', FROM, ['one@candidates.test']]);
  assert.equal(body.subject, 'Your coding assessment: Graphs & <Trees>');
  assert.ok(body.html.includes(secretCode) && body.html.includes('href="https://exams.test"'));
  assert.ok(body.html.includes('&lt;img src=x&gt; O&quot;Neil') && !body.html.includes('<img'));
  assert.ok(body.text.includes('Hello <img src=x> O"Neil') && body.text.includes('Open the exam: https://exams.test'));
  await until(async () => (await audit())[0]?.action === 'EXAM_INVITATION_SENT');
  assert.ok(!output.includes(secretCode), 'the code is not in the server log');
});

test('a busy provider is tried again as the same email, and a refusal is shown in the audit log', async () => {
  received.length = 0;
  answers = [429, 500, 200, 403];
  await invite('Two', 'two@candidates.test');
  await until(() => received.length === 3);
  assert.equal(new Set(received.map((r) => r.key)).size, 1);
  await invite('Three', 'three@candidates.test');
  await until(async () => (await audit())[0]?.action === 'EXAM_INVITATION_NOT_SENT');
  assert.equal(received.length, 4);
  assert.match((await audit())[0].details, /three@candidates\.test was not sent: the email provider refused it \(403\)/);
});

test('a failed invitation is shown with its reason, and is sent again with the same code', async () => {
  received.length = 0;
  answers = [[429, { name: 'daily_quota_exceeded', message: 'no' }]];
  const { id, secretCode } = await invite('Failed', 'failed@candidates.test');
  const assignment = async () => (await call('/candidates')).body.data.find((c: any) => c.id === id).assignment;
  await until(async () => (await assignment()).invitation.state === 'NOT_SENT');
  assert.match((await assignment()).invitation.problem, /daily email limit/);
  assert.equal(received.length, 1, 'a used-up limit is not tried again at once');

  const again = async (as = hr) => (await call('/candidates/send-again', { candidateIds: [id, id] }, as)).body;
  const other = await call('/auth/register-company', { companyName: 'Other', adminName: 'O', adminEmail: 'o@other.test', password: PASSWORD }, '');
  assert.deepEqual((await again(other.cookie)).data, { sending: 0, skipped: 1 }, 'another company cannot send it');
  assert.deepEqual((await again()).data, { sending: 1, skipped: 0 });
  await until(async () => (await assignment()).invitation.state === 'SENT');
  assert.equal((await assignment()).invitation.problem, undefined);
  assert.equal(received.length, 2);
  assert.ok(received[1].body.html.includes(secretCode) && (await assignment()).secretCode === secretCode);

  const entered = await call('/exam/authenticate', { secretCode }, '');
  const sessionId = entered.body.data.session.id;
  await call('/exam/precheck', { sessionId, camera: true, microphone: true, browser: true, consent: PROCTORING_CONSENT.version }, entered.cookie);
  await call('/exam/start', { sessionId }, entered.cookie);
  assert.deepEqual((await again()).data, { sending: 0, skipped: 1 }, 'not after the exam has started');
});

test('the reasons that staff can solve are given in words', async () => {
  const refusals: [number, string, RegExp][] = [
    [401, 'API key is invalid', /does not accept the API key/],
    [403, 'The exams.test domain is not verified. Please, add and verify your domain', /not verified in Resend/],
    [403, 'You can only send testing emails to your own email address (a@b.test)', /own address/],
  ];
  for (const [status, message, expected] of refusals) {
    answers = [[status, { name: 'validation_error', message }]];
    const { id } = await invite('Refused', 'refused@candidates.test');
    const invitation = async () => (await call('/candidates')).body.data.find((c: any) => c.id === id).assignment.invitation;
    await until(async () => (await invitation()).state === 'NOT_SENT');
    assert.match((await invitation()).problem, expected);
  }
});

test('nothing is sent to demo addresses', async () => {
  received.length = 0;
  await invite('Demo', 'demo@example.com');
  await until(async () => /demo address/.test((await audit())[0].details));
  assert.equal(received.length, 0);
});

test('a decision is emailed once, without the private notes', async () => {
  const { id, secretCode } = await invite('Four', 'four@candidates.test');
  const entered = await call('/exam/authenticate', { secretCode }, '');
  const sessionId = entered.body.data.session.id;
  await call('/exam/precheck', { sessionId, camera: true, microphone: true, browser: true, consent: PROCTORING_CONSENT.version }, entered.cookie);
  await call('/exam/start', { sessionId }, entered.cookie);
  await call(`/exam/${sessionId}/submit`, {}, entered.cookie);
  await until(async () => /demo address/.test((await audit())[0].details)); // The result for the demo company
  received.length = 0;

  const decide = (body: object) => call(`/reports/candidates/${id}/decision`, body);
  const suggested = (await call(`/reports/candidates/${id}`)).body.data.decision;
  assert.equal((await decide({ notes: 'private words' })).body.data.updatedBy, 'System Auto-Evaluator');
  await decide({ status: suggested.status });
  await decide({ status: 'REJECTED', notes: 'private words' });
  await decide({ status: 'REJECTED', notes: 'more private words' });
  await decide({ status: 'RE_EXAM_REQUESTED' });
  const code = (await call('/candidates')).body.data.find((c: any) => c.id === id).assignment.secretCode;
  await decide({ status: 'RE_EXAM_REQUESTED', notes: 'again' });
  await until(() => received.some((r) => r.body.subject.startsWith('New attempt')));
  await wait(300);
  const sent = received.map((r) => r.body.subject);
  assert.deepEqual(sent.slice(suggested.status === 'SHORTLISTED' ? 1 : 0), [
    'Update on your application for Software Engineer',
    'New attempt granted: Graphs & <Trees>',
  ]);
  assert.ok(!JSON.stringify(received).includes('private words'));
  assert.ok(received.at(-1)!.body.html.includes(code), 'the emailed code is the one that works');
  assert.equal((await call('/candidates')).body.data.find((c: any) => c.id === id).assignment.secretCode, code);
});
