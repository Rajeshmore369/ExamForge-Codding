import assert from 'node:assert/strict';
import { ChildProcess, spawn } from 'node:child_process';
import { after, before, test } from 'node:test';
import { removeDatabases, testEnvironment } from './environment';

// Settings that only the live site uses.
const PORT = 4391;
const BASE = `http://127.0.0.1:${PORT}/api/v1`;
let server: ChildProcess;

const post = (path: string, body: unknown, forwardedFor: string) =>
  fetch(BASE + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': forwardedFor },
    body: JSON.stringify(body),
  });

before(async () => {
  server = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
    env: { ...process.env, ...(await testEnvironment()), PORT: String(PORT), TRUST_PROXY_HOPS: '1', REGISTRATION: 'closed' },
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

test('nobody can create a company account when registration is closed', async () => {
  const res = await post('/auth/register-company', { companyName: 'X', adminName: 'X', adminEmail: 'x@x.test', password: 'long-password-1' }, '198.51.100.1');
  assert.equal(res.status, 403);
  assert.equal((await res.json()).error.code, 'REGISTRATION_CLOSED');
});

test('failed sign-ins limit one visitor and not everyone behind the proxy', async () => {
  const attempt = (address: string) => post('/auth/login', { email: 'a@x.test', password: 'wrong' }, address).then((r) => r.status);
  for (let i = 0; i < 10; i++) assert.equal(await attempt('198.51.100.2'), 401);
  assert.equal(await attempt('198.51.100.2'), 429);
  // The proxy adds the real address last, so an invented one in front does not help.
  assert.equal(await attempt('203.0.113.9, 198.51.100.2'), 429);
  assert.equal(await attempt('198.51.100.3'), 401);
});
