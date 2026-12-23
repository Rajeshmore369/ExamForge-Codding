import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { after, describe, test } from 'node:test';
import { execute, Language } from '../src/execute';

const run = (language: Language, source: string, args: unknown[] = [], limits = {}) =>
  execute({ language, source, args, timeLimitMs: 2000, memoryLimitMb: 128, ...limits });
const js = (body: string) => run('javascript', `function solution() { ${body} }`);
const value = async (outcome: ReturnType<typeof run>) => {
  const o = await outcome;
  assert.equal(o.status, 'OK', JSON.stringify(o));
  return o.status === 'OK' ? o.result : undefined;
};

after(() => {
  const left = execFileSync('docker', ['ps', '-aq', '--filter', 'name=exam-run-']).toString().trim();
  assert.equal(left, '', 'containers were left behind');
});

describe('code runner', { concurrency: 3 }, () => {
  test('runs JavaScript', async () => assert.equal(await value(run('javascript', 'const solution = (a, b) => a + b', [2, 3])), 5));
  test('runs TypeScript, including enums', async () =>
    assert.equal(await value(run('typescript', 'enum E { A = 4 }\nfunction solution(n: number): number { return n + E.A }', [3])), 7));
  test('runs real Python', async () =>
    assert.deepEqual(
      await value(run('python', 'from collections import Counter\ndef solution(s):\n    return sorted(Counter(s).items())', ['aab'])),
      [['a', 2], ['b', 1]],
    ));
  test('keeps printed output apart from the result', async () => {
    const o = await js('console.log("hi")');
    assert.ok(o.status === 'OK' && o.logs === 'hi' && o.result === null);
  });
  test('reports errors and missing solutions', async () => {
    assert.deepEqual(await js('throw new Error("boom")'), { status: 'RUNTIME_ERROR', error: 'boom' });
    assert.equal((await run('python', 'x = 1')).status, 'RUNTIME_ERROR');
    assert.equal((await run('javascript', 'function (')).status, 'RUNTIME_ERROR');
    assert.equal((await js('process.exit(0)')).status, 'RUNTIME_ERROR');
  });

  test('survives code that damages the result or imitates a Docker failure', async () => {
    assert.equal((await js('JSON.stringify = () => "{broken"; return 1')).status, 'RUNTIME_ERROR');
    assert.equal((await js('JSON.stringify = () => "null"; return 1')).status, 'RUNTIME_ERROR');
    assert.equal((await js('process.exit(125)')).status, 'RUNTIME_ERROR');
  });

  test('stops an endless loop', async () => assert.equal((await js('while (true) {}')).status, 'TIME_LIMIT'));
  test('stops an endless wait', async () => assert.equal((await js('return new Promise(() => setInterval(() => {}, 1e3))')).status, 'TIME_LIMIT'));
  test('stops runaway memory', async () => {
    assert.equal((await js('const a = []; while (true) a.push(Buffer.alloc(1e7, 1))')).status, 'MEMORY_LIMIT');
    assert.equal((await run('python', 'def solution():\n    a = []\n    while True: a.append(bytearray(10**7))')).status, 'MEMORY_LIMIT');
  });
  test('stops endless output', async () =>
    assert.equal((await js('while (true) require("fs").writeSync(1, "x".repeat(65536))')).status, 'OUTPUT_LIMIT'));
  test('limits processes', async () => {
    const o = await run('python', 'import os, time\ndef solution():\n    n = 0\n    try:\n        while n < 500:\n            if os.fork() == 0:\n                time.sleep(30)\n                os._exit(0)\n            n += 1\n    except OSError:\n        pass\n    return n');
    // gVisor's own threads count too, and it stops the whole container at the limit.
    if (process.env.RUNNER_RUNTIME === 'runsc') assert.equal(o.status, 'RUNTIME_ERROR');
    else assert.ok(((await value(Promise.resolve(o))) as number) < 64);
  });

  test('has no network', async () => {
    assert.deepEqual(await value(js('return Object.keys(require("os").networkInterfaces()).filter((n) => n !== "lo")')), []);
    assert.equal(
      await value(js('return new Promise((r) => require("net").connect(53, "1.1.1.1").on("connect", () => r("open")).on("error", (e) => r(e.code)))')),
      'ENETUNREACH',
    );
  });
  test('sees no host secrets, runs without privileges and cannot write to the system', async () => {
    process.env.RUNNER_CANARY = 'secret-canary';
    const env = JSON.stringify(await value(js('return process.env')));
    assert.doesNotMatch(env, /canary|TOKEN/i);
    assert.equal(await value(js('return process.getuid()')), 65534);
    assert.match(String(await value(js('return require("fs").readFileSync("/proc/self/status", "utf8").match(/CapEff:\\s*(\\w+)/)[1]'))), /^0+$/);
    // gVisor checks the permission before it checks that the filesystem is read-only.
    assert.match(String(await value(js('try { require("fs").writeFileSync("/etc/x", "") } catch (e) { return e.code }'))), /^(EROFS|EACCES)$/);
    assert.equal(await value(js('return require("fs").existsSync("/var/run/docker.sock")')), false);
  });
  test('leaves nothing behind for the next run', async () => {
    await js('require("fs").writeFileSync("/tmp/left", "x")');
    assert.equal(await value(js('return require("fs").existsSync("/tmp/left")')), false);
  });
});
