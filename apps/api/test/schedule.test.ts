import assert from 'node:assert/strict';
import { ChildProcess, spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { AddressInfo } from 'node:net';
import { PROCTORING_CONSENT } from '@platform/shared';
import { after, before, test } from 'node:test';
import { removeDatabases, testEnvironment } from './environment';

const PORT = 4329;
const PASSWORD = 'test-only-password-123';
// Stands in for Resend, so no real email is sent.
const mails: { to: string[]; html: string }[] = [];
const resend = createServer(async (req, res) => {
  let text = '';
  for await (const chunk of req) text += chunk;
  mails.push(JSON.parse(text));
  res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"id":"x"}');
});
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
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(ready: () => unknown) {
  for (let i = 0; i < 80 && !(await ready()); i++) await wait(100);
  assert.ok(await ready(), 'this did not happen in time');
}

/** A schedule that opens and closes this many seconds from now. */
const from = (opens: number, closes: number) => ({
  opensAt: new Date(Date.now() + opens * 1000).toISOString(),
  lastStartAt: new Date(Date.now() + closes * 1000).toISOString(),
  timeZone: 'Asia/Kolkata',
});
const createTest = (schedule?: object | null) => call('/assessments', { title: 'Scheduled', durationMinutes: 60, schedule });
const change = (id: string, schedule: unknown) => call(`/assessments/${id}`, { schedule }, hr, 'PATCH');
const candidateOf = async (id: string) => (await call('/candidates')).body.data.find((c: any) => c.id === id);
let people = 0;
async function invited(schedule?: object) {
  const testId = (await createTest(schedule)).body.data.id as string;
  const email = `student${++people}@candidates.test`;
  const id = (await call('/candidates', { name: 'Student', email })).body.data.id as string;
  const [{ secretCode }] = (await call(`/assessments/${testId}/assign`, { candidateIds: [id] })).body.data;
  await until(async () => (await candidateOf(id)).assignment.invitation.state === 'SENT');
  return { testId, id, email, secretCode: secretCode as string };
}
const enter = async (secretCode: string) => {
  const entered = await call('/exam/authenticate', { secretCode }, '');
  return { ...entered, sessionId: entered.body.data?.session.id as string };
};
type Entered = Awaited<ReturnType<typeof enter>>;
const check = ({ sessionId, cookie }: Entered) =>
  call('/exam/precheck', { sessionId, camera: true, microphone: true, browser: true, consent: PROCTORING_CONSENT.version }, cookie);
const start = ({ sessionId, cookie }: Entered) => call('/exam/start', { sessionId }, cookie);

before(async () => {
  await new Promise<void>((r) => resend.listen(0, '127.0.0.1', r));
  server = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
    env: {
      ...process.env,
      ...(await testEnvironment()),
      PORT: String(PORT),
      SEED_PASSWORD: PASSWORD,
      RESEND_API_KEY: 'key-for-tests',
      RESEND_BASE_URL: `http://127.0.0.1:${(resend.address() as AddressInfo).port}`,
      EMAIL_FROM: 'ExamForge <exams@exams.test>',
    },
  });
  await until(() => fetch(`http://127.0.0.1:${PORT}/health`).then((r) => r.ok, () => false));
  hr = (await call('/auth/login', { email: 'sarah.jenkins@nexuscloud.io', password: PASSWORD }, '')).cookie;
});
after(async () => {
  server.kill();
  resend.close();
  await removeDatabases();
});

test('a code does not open the test early, and opens it by itself at the set time', async () => {
  const schedule = from(3, 60);
  const { secretCode } = await invited(schedule);
  const early = await enter(secretCode);
  assert.deepEqual([early.status, early.body.error.code, early.cookie], [403, 'EXAM_NOT_OPEN', '']);
  const { serverTime, ...details } = early.body.error.details;
  assert.deepEqual(details, { title: 'Scheduled', opensAt: schedule.opensAt, lastStartAt: schedule.lastStartAt });
  assert.ok(Math.abs(Date.parse(serverTime) - Date.now()) < 2000);
  assert.ok(!JSON.stringify(early.body).includes('questions'));

  await wait(Date.parse(schedule.opensAt) - Date.now() + 50);
  const entered = await enter(secretCode);
  assert.equal(entered.status, 200);
  await check(entered);
  const { startedAt, expiresAt } = (await start(entered)).body.data;
  assert.equal(Date.parse(expiresAt) - Date.parse(startedAt), 60 * 60_000, 'the full time counts from the own start');
});

test('nobody can start after the last time, but a running exam goes on', async () => {
  const schedule = from(-60, 3);
  const running = await invited(schedule);
  const slow = await invited(schedule);
  const late = await invited(schedule);
  const [a, b] = [await enter(running.secretCode), await enter(slow.secretCode)];
  await check(a);
  await check(b);
  assert.equal((await start(a)).status, 200);

  await wait(Math.max(0, Date.parse(schedule.lastStartAt) - Date.now()) + 50);
  assert.equal((await start(b)).body.error.code, 'EXAM_CLOSED');
  assert.equal((await enter(late.secretCode)).body.error.code, 'EXAM_CLOSED');
  assert.equal((await start(a)).status, 200);
  assert.equal((await enter(running.secretCode)).body.data.session.state, 'IN_PROGRESS');

  const refused = await call(`/assessments/${late.testId}/assign`, { candidateIds: [late.id] });
  assert.deepEqual([refused.status, refused.body.error.code], [409, 'EXAM_CLOSED']);
  assert.equal((await candidateOf(late.id)).assignment.secretCode, late.secretCode, 'the refused invitation changed nothing');
  assert.deepEqual((await call('/candidates/send-again', { candidateIds: [late.id] })).body.data, { sending: 0, skipped: 1 });

  // More time for those who missed it, with the same code
  assert.equal((await change(late.testId, from(-60, 60))).status, 200);
  assert.equal((await enter(late.secretCode)).status, 200);
});

test('the email names the exam time in the time zone of the staff, and again after a change', async () => {
  const day = new Date(Date.now() + 30 * 86_400_000);
  const date = day.toISOString().slice(0, 10);
  const inWords = day.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const at = (time: string) => ({ opensAt: `${date}T${time}:00.000Z`, lastStartAt: `${date}T05:00:00.000Z`, timeZone: 'Asia/Kolkata' });
  const { testId, id, email, secretCode } = await invited(at('04:30'));
  const mailsTo = () => mails.filter((m) => m.to[0] === email).map((m) => m.html);
  assert.match(mailsTo()[0], new RegExp(`${inWords} at 10:00\\s?am IST`, 'i'));
  assert.match(mailsTo()[0], /10:30\s?am IST/i);
  assert.ok(!mailsTo()[0].includes('The code works until'));

  await change(testId, at('03:30'));
  const before = await candidateOf(id);
  assert.equal(before.assignment.invitation.schedule.opensAt, at('04:30').opensAt, 'staff can see that the email is out of date');
  assert.equal((await call('/candidates/send-again', { candidateIds: [id] })).body.data.sending, 1);
  await until(() => mailsTo().length === 2);
  assert.match(mailsTo()[1], /9:00\s?am IST/i);
  assert.ok(mailsTo()[1].includes(secretCode));
  await until(async () => (await candidateOf(id)).assignment.invitation.schedule.opensAt === at('03:30').opensAt);
});

test('staff can move, set and remove the time, and other companies cannot', async () => {
  const { testId, secretCode } = await invited();
  assert.equal((await change(testId, from(600, 1200))).status, 200);
  assert.equal((await enter(secretCode)).body.error.code, 'EXAM_NOT_OPEN');
  assert.equal((await call(`/assessments/${testId}`, { phonesAllowed: false }, hr, 'PATCH')).body.data.schedule.timeZone, 'Asia/Kolkata');
  const other = await call('/auth/register-company', { companyName: 'O', adminName: 'O', adminEmail: 'o@other.test', password: PASSWORD }, '');
  assert.equal((await call(`/assessments/${testId}`, { schedule: null }, other.cookie, 'PATCH')).status, 404);
  assert.equal((await change(testId, null)).body.data.schedule, undefined);
  assert.equal((await enter(secretCode)).status, 200);
});

test('a candidate who is already inside cannot start when the test is moved to later', async () => {
  const { testId, secretCode } = await invited(from(-60, 600));
  const entered = await enter(secretCode);
  await check(entered);
  await change(testId, from(600, 1200));
  assert.equal((await start(entered)).body.error.code, 'EXAM_NOT_OPEN');
});

test('times that make no sense are refused', async () => {
  const good = from(60, 120);
  for (const bad of [
    from(120, 60),
    from(-120, -60),
    from(60, 400 * 86_400),
    { ...good, timeZone: 'Mars/Base' },
    { ...good, opensAt: 'tomorrow' },
    { opensAt: good.opensAt },
  ]) {
    assert.equal((await createTest(bad)).status, 400, JSON.stringify(bad));
  }
  const { id } = (await createTest(null)).body.data;
  assert.equal((await call(`/assessments/${id}`, {}, hr, 'PATCH')).status, 400);
});

test('a new attempt after the exam can be started at any time', async () => {
  const schedule = from(-60, 3);
  const { id, email, secretCode } = await invited(schedule);
  const entered = await enter(secretCode);
  await check(entered);
  await start(entered);
  await call(`/exam/${entered.sessionId}/submit`, {}, entered.cookie);
  await wait(Math.max(0, Date.parse(schedule.lastStartAt) - Date.now()) + 50);

  assert.equal((await call(`/reports/candidates/${id}/decision`, { status: 'RE_EXAM_REQUESTED' })).status, 200);
  const again = (await candidateOf(id)).assignment.secretCode;
  assert.notEqual(again, secretCode);
  assert.equal((await enter(again)).status, 200);
  await until(() => mails.filter((m) => m.to[0] === email).length === 2);
  assert.ok(mails.filter((m) => m.to[0] === email)[1].html.includes('The code works until'));
});
