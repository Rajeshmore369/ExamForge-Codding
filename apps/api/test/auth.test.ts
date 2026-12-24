import assert from 'node:assert/strict';
import { ChildProcess, spawn } from 'node:child_process';
import { PROCTORING_CONSENT } from '@platform/shared';
import { after, before, test } from 'node:test';
import { removeDatabases, testEnvironment } from './environment';

const PORT = 4311;
const BASE = `http://127.0.0.1:${PORT}/api/v1`;
const PASSWORD = 'test-only-password-123';
const HR = 'sarah.jenkins@nexuscloud.io';
const RECRUITER = 'alex.recruiter@nexuscloud.io';
let server: ChildProcess;

async function call(method: string, path: string, body?: unknown, cookie = '', headers = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', Cookie: cookie, ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const setCookie = res.headers.get('set-cookie') ?? '';
  return { status: res.status, body: await res.json(), setCookie, cookie: setCookie.split(';')[0], headers: res.headers };
}

const login = async (email: string) => (await call('POST', '/auth/login', { email, password: PASSWORD })).cookie;
let companies = 0;
const register = () =>
  call('POST', '/auth/register-company', {
    companyName: 'Rival',
    adminName: 'Rival Admin',
    adminEmail: `admin${++companies}@rival.test`,
    password: 'rival-password-123',
  });

before(async () => {
  server = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
    env: {
      ...process.env,
      ...(await testEnvironment()),
      PORT: String(PORT),
      SEED_PASSWORD: PASSWORD,
      WEB_URL: 'http://localhost:3000',
      NODE_ENV: 'test',
      ALLOW_DEMO_RESET: 'false',
    },
    stdio: 'ignore',
  });
  for (let i = 0; i < 100; i++) {
    if (await fetch(`http://127.0.0.1:${PORT}/health`).then((r) => r.ok, () => false)) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('API did not start');
});
after(async () => {
  server.kill();
  await removeDatabases();
});

test('wrong password, unknown email and missing password are refused', async () => {
  const wrong = await call('POST', '/auth/login', { email: HR, password: 'nope' });
  const unknown = await call('POST', '/auth/login', { email: 'nobody@x.test', password: 'nope' });
  assert.equal(wrong.status, 401);
  assert.deepEqual([unknown.status, unknown.body], [wrong.status, wrong.body]);
  assert.equal((await call('POST', '/auth/login', { email: HR })).status, 400);
  assert.equal(wrong.setCookie, '');
});

test('sign-in sets a protected cookie, never returns a hash, and sign-out revokes it', async () => {
  const res = await call('POST', '/auth/login', { email: HR.toUpperCase(), password: PASSWORD });
  assert.equal(res.status, 200);
  assert.match(res.setCookie, /HttpOnly/);
  assert.match(res.setCookie, /SameSite=Strict/);
  assert.doesNotMatch(JSON.stringify(res.body), /hash|password|token/i);
  assert.equal((await call('GET', '/auth/me', undefined, res.cookie)).body.data.user.email, HR);
  await call('POST', '/auth/logout', undefined, res.cookie);
  assert.equal((await call('GET', '/auth/me', undefined, res.cookie)).status, 401);
});

const STAFF_ROUTES: [string, string][] = [
  ['GET', '/auth/me'],
  ['GET', '/company/stats'],
  ['GET', '/company/users'],
  ['GET', '/jobs'],
  ['POST', '/jobs'],
  ['PATCH', '/jobs/job_1'],
  ['DELETE', '/jobs/job_1'],
  ['GET', '/candidates'],
  ['POST', '/candidates'],
  ['POST', '/candidates/import'],
  ['PATCH', '/candidates/cand_1'],
  ['GET', '/assessments'],
  ['POST', '/assessments'],
  ['GET', '/assessments/asm_1'],
  ['POST', '/assessments/asm_1/questions'],
  ['DELETE', '/assessments/asm_1/questions/q_1'],
  ['POST', '/assessments/asm_1/assign'],
  ['GET', '/question-bank'],
  ['POST', '/question-bank/import'],
  ['POST', '/question-bank/delete'],
  ['GET', '/reports/candidates/cand_3'],
  ['POST', '/reports/candidates/cand_3/marks'],
  ['POST', '/reports/candidates/cand_3/decision'],
  ['GET', '/proctoring/sess_cand_3/timeline'],
  ['GET', '/audit-logs'],
  ['POST', '/reset'],
];

test('every staff route refuses anonymous requests, whatever the letter case', async () => {
  for (const [method, path] of STAFF_ROUTES) {
    for (const p of [path, path.toUpperCase().replace(/(JOB|CAND|ASM|Q|SESS)_\w+/g, (id) => id.toLowerCase())]) {
      const res = await call(method, p, method === 'GET' ? undefined : {});
      assert.equal(res.status, 401, `${method} ${p}`);
    }
  }
});

test('exam and proctoring routes refuse requests without the exam cookie', async () => {
  for (const path of ['/exam/precheck', '/exam/start', '/exam/sess_cand_3/run-code', '/exam/sess_cand_3/submissions', '/exam/sess_cand_3/submit', '/proctoring/sess_cand_3/events']) {
    assert.equal((await call('POST', path, { sessionId: 'sess_cand_3' })).status, 401, path);
  }
});

test('a candidate can take their own exam but not touch another one or HR data', async () => {
  const auth = await call('POST', '/exam/authenticate', { secretCode: 'CODE-AC88' });
  const sessionId = auth.body.data.session.id;
  assert.equal((await call('POST', '/exam/precheck', { sessionId, camera: true, microphone: true, browser: true, consent: PROCTORING_CONSENT.version }, auth.cookie)).status, 200);
  assert.equal((await call('POST', '/exam/start', { sessionId }, auth.cookie)).status, 200);
  assert.equal((await call('POST', `/proctoring/${sessionId}/events`, { type: 'TAB_SWITCH' }, auth.cookie)).body.data.trustScore, 92);
  assert.equal((await call('POST', '/exam/sess_cand_4/submit', {}, auth.cookie)).status, 403);
  assert.equal((await call('POST', '/proctoring/sess_cand_4/events', {}, auth.cookie)).status, 403);
  assert.equal((await call('GET', '/candidates', undefined, auth.cookie)).status, 401);
  assert.equal((await call('POST', `/exam/${sessionId}/submit`, {}, auth.cookie)).status, 200);
});

test('one company cannot see or change another company', async () => {
  const rival = await register();
  assert.equal(rival.status, 201);
  for (const path of ['/jobs', '/candidates', '/assessments', '/audit-logs']) {
    assert.deepEqual((await call('GET', path, undefined, rival.cookie)).body.data, [], path);
  }
  assert.equal((await call('GET', '/company/users', undefined, rival.cookie)).body.data.length, 1);
  assert.equal((await call('GET', '/company/stats', undefined, rival.cookie)).body.data.totalCandidates, 0);
  const attempts: [string, string, unknown?][] = [
    ['PATCH', '/jobs/job_1', { title: 'x' }],
    ['DELETE', '/jobs/job_1'],
    ['PATCH', '/candidates/cand_1', { name: 'x' }],
    ['GET', '/assessments/asm_1'],
    ['POST', '/assessments/asm_1/questions', {}],
    ['DELETE', '/assessments/asm_1/questions/q_1'],
    ['POST', '/assessments/asm_1/assign', { candidateIds: ['cand_1'] }],
    ['GET', '/reports/candidates/cand_3'],
    ['POST', '/reports/candidates/cand_3/decision', { status: 'REJECTED' }],
    ['GET', '/proctoring/sess_cand_3/timeline'],
  ];
  for (const [method, path, body] of attempts) {
    assert.equal((await call(method, path, body, rival.cookie)).status, 404, `${method} ${path}`);
  }
  const own = await call('POST', '/assessments', { title: 'Own' }, rival.cookie);
  assert.deepEqual(own.body.data.questions, []);
  const assigned = await call('POST', `/assessments/${own.body.data.id}/assign`, { candidateIds: ['cand_1'] }, rival.cookie);
  assert.deepEqual(assigned.body.data, []);
});

test('a list of candidates is checked, added once and invited together', async () => {
  const { cookie } = await register();
  const add = (candidates: unknown) => call('POST', '/candidates/import', { candidates }, cookie);
  for (const bad of [undefined, [], [{ name: 'A' }], [{ name: '', email: 'a@x.test' }], [{ name: 'A', email: 'nope' }]]) {
    assert.equal((await add(bad)).status, 400);
  }
  // One bad person means that nobody is added.
  assert.equal((await add([{ name: 'Good', email: 'good@x.test' }, { name: 'Bad', email: 'bad' }])).status, 400);
  assert.deepEqual((await call('GET', '/candidates', undefined, cookie)).body.data, []);

  const people = Array.from({ length: 400 }, (_, i) => ({ name: `Student ${i}`, email: `s${i}@example.com`, status: 'HIRED', jobId: 'job_1' }));
  const first = await add([...people, { name: 'Again', email: ' S1@Example.com ' }]);
  assert.deepEqual([first.status, first.body.data.created.length, first.body.data.skipped], [201, 400, 1]);
  const [one] = first.body.data.created;
  assert.deepEqual([one.status, one.jobId], ['ELIGIBLE', undefined]); // job_1 belongs to another company
  assert.deepEqual((await add(people)).body.data, { created: [], skipped: 400 });

  const asm = await call('POST', '/assessments', { title: 'Own' }, cookie);
  const ids = first.body.data.created.map((c: { id: string }) => c.id);
  const invited = await call('POST', `/assessments/${asm.body.data.id}/assign`, { candidateIds: ids }, cookie);
  assert.equal(new Set(invited.body.data.map((a: { secretCode: string }) => a.secretCode)).size, 400);
});

test('recruiters cannot delete jobs, decide on candidates or read the audit log', async () => {
  const cookie = await login(RECRUITER);
  assert.equal((await call('GET', '/candidates', undefined, cookie)).status, 200);
  assert.equal((await call('DELETE', '/jobs/job_3', undefined, cookie)).status, 403);
  assert.equal((await call('POST', '/reports/candidates/cand_3/decision', { status: 'REJECTED' }, cookie)).status, 403);
  assert.equal((await call('GET', '/audit-logs', undefined, cookie)).status, 403);
});

test('decisions are recorded under the signed-in user', async () => {
  const cookie = await login(HR);
  const res = await call('POST', '/reports/candidates/cand_4/decision', { status: 'PENDING', updatedBy: 'Forged' }, cookie);
  assert.equal(res.body.data.updatedBy, 'Sarah Jenkins');
  assert.equal((await call('GET', '/audit-logs', undefined, cookie)).body.data[0].userName, 'Sarah Jenkins');
});

test('protected fields cannot be edited', async () => {
  const cookie = await login(HR);
  const res = await call('PATCH', '/candidates/cand_2', { phone: '123', companyId: 'x', id: 'y' }, cookie);
  assert.deepEqual([res.body.data.phone, res.body.data.companyId, res.body.data.id], ['123', 'comp_1', 'cand_2']);
  assert.equal((await call('PATCH', '/candidates/cand_2', { status: 'HIRED' }, cookie)).status, 400);
});

test('demo reset is off unless enabled', async () => {
  assert.equal((await call('POST', '/reset', {}, await login(HR))).status, 404);
});

test('other websites are refused', async () => {
  const res = await call('POST', '/auth/logout', {}, await login(HR), { Origin: 'https://evil.test' });
  assert.equal(res.status, 403);
  assert.equal(res.headers.get('access-control-allow-origin'), 'http://localhost:3000');
});

test('registration needs a real email, a long password and an unused email', async () => {
  const base = { companyName: 'C', adminName: 'A', adminEmail: 'c@c.test', password: 'long-enough-password' };
  assert.equal((await call('POST', '/auth/register-company', { ...base, password: 'short' })).status, 400);
  assert.equal((await call('POST', '/auth/register-company', { ...base, adminEmail: 'nope' })).status, 400);
  assert.equal((await call('POST', '/auth/register-company', { ...base, adminEmail: HR })).status, 409);
});

test('repeated wrong passwords and exam codes are blocked', async () => {
  const email = 'target@x.test';
  const statuses = await Promise.all(Array.from({ length: 12 }, () => call('POST', '/auth/login', { email, password: 'x' }).then((r) => r.status)));
  assert.equal(statuses.filter((s) => s === 401).length, 10);
  assert.equal(statuses.filter((s) => s === 429).length, 2);
  // A whole college can share one address, so many more wrong exam codes are allowed than wrong passwords.
  const codes = await Promise.all(
    Array.from({ length: 1005 }, (_, i) => call('POST', '/exam/authenticate', { secretCode: `CODE-ZZ${i}` }).then((r) => r.status)),
  );
  assert.equal(codes.filter((s) => s === 404).length, 1000);
  assert.equal(codes.filter((s) => s === 429).length, 5);
});
