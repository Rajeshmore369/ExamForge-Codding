import assert from 'node:assert/strict';
import { ChildProcess, spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';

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
let sessionId = '';

async function call(path: string, body: unknown) {
  const res = await fetch(BASE + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json(), cookie: res.headers.get('set-cookie')?.split(';')[0] ?? '' };
}
const submit = (over = {}) =>
  call(`/exam/${sessionId}/submissions`, { questionId: 'q_1', language: 'python', sourceCode: 'x', ...over });

before(async () => {
  await new Promise<void>((r) => runner.listen(0, '127.0.0.1', r));
  server = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
    env: {
      ...process.env,
      PORT: String(PORT),
      SEED_PASSWORD: 'test-only-password-123',
      RUNNER_TOKEN: 'shared-token',
      RUNNER_URL: `http://127.0.0.1:${(runner.address() as AddressInfo).port}`,
    },
    stdio: 'ignore',
  });
  for (let i = 0; i < 100; i++) {
    if (await fetch(`http://127.0.0.1:${PORT}/health`).then((r) => r.ok, () => false)) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  const auth = await call('/exam/authenticate', { secretCode: 'CODE-AC88' });
  cookie = auth.cookie;
  sessionId = auth.body.data.session.id;
});
after(() => {
  server.kill();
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
  assert.equal((await submit({ language: 'cpp' })).body.error.code, 'UNSUPPORTED_LANGUAGE');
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
