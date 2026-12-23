import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { after, describe, test } from 'node:test';
import { execute, Language, Outcome, prepare } from '../src/execute';

async function run(language: Language, source: string, args: unknown[] = [], limits = {}): Promise<Outcome> {
  const program = await prepare(language, source);
  return 'status' in program ? program : execute(program, { args, timeLimitMs: 2000, memoryLimitMb: 128, ...limits });
}
const js = (body: string) => run('javascript', `function solution() { ${body} }`);
const value = async (outcome: ReturnType<typeof run>) => {
  const o = await outcome;
  assert.equal(o.status, 'OK', JSON.stringify(o));
  return o.status === 'OK' ? o.result : undefined;
};

after(() => {
  const left = execFileSync('docker', ['ps', '-aq', '--filter', `name=exam-run-${process.pid}-`]).toString().trim();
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

  test('runs Java, C and C++', async () => {
    assert.equal(await value(run('java', 'class Solution {\n  public int solution(int a, int b) { return a + b; }\n}', [2, 3])), 5);
    assert.equal(await value(run('c', 'int solution(int a, int b) { return a + b; }', [2, 3])), 5);
    assert.equal(await value(run('cpp', 'int solution(int a, int b) { return a + b; }', [2, 3])), 5);
  });
  // Each program returns its inputs, so every type goes in and out.
  const TEXT = 'a"\\\n\t\u00e9\u20ac\u{1f600}';
  test('converts Java types', async () => {
    const java = (signature: string, body: string, args: unknown[]) =>
      value(run('java', `import java.util.*;\npublic class Solution { static ${signature} { ${body} } }`, args));
    assert.deepEqual(await java('Object solution(int a, long b, double c, boolean d, String e, char f)', 'return List.of(a, b, c, d, e, f);', [-1, 3e9, 0.5, true, TEXT, 'x']), [-1, 3e9, 0.5, true, TEXT, 'x']);
    assert.deepEqual(await java('Object solution(int[][] a, String[] b, List<List<Integer>> c, Map<String, Object> d)', 'return new Object[] { a, b, c };', [[[1], []], ['p'], [[2, 3]], 1]).catch(() => 'refused'), 'refused');
    assert.deepEqual(await java('Object solution(int[][] a, String[] b, List<List<Integer>> c)', 'return new Object[] { a, b, c, Map.of("k", 1) };', [[[1], []], ['p'], [[2, 3]]]), [[[1], []], ['p'], [[2, 3]], { k: 1 }]);
    assert.deepEqual(await java('String[][] solution(String[][] ops)', 'return ops;', [[['PUT', 1, 2.5], ['GET', 1]]]), [['PUT', '1', '2.5'], ['GET', '1']]);
  });
  test('converts C++ types', async () => {
    const cpp = (code: string, args: unknown[]) => value(run('cpp', `#include <vector>\n#include <string>\nusing namespace std;\n${code}`, args));
    assert.deepEqual(await cpp('pair<string, vector<double>> solution(const string& s, double d, bool b, char c, long long n) { return {s + c, {d, double(b), double(n)}}; }', [TEXT, 0.1, true, 'x', 3e9]), [TEXT + 'x', [0.1, 1, 3e9]]);
    assert.deepEqual(await cpp('vector<vector<string>> solution(vector<vector<string>>& ops) { return ops; }', [[['PUT', 1], []]]), [['PUT', '1'], []]);
    assert.deepEqual(await cpp('vector<bool> solution(vector<bool> v) { v.push_back(false); return v; }', [[true]]), [true, false]);
    assert.deepEqual(await cpp('#define int long long\nint solution(vector<int> v) { return v[0] * 2; }', [[3e9]]), 6e9);
  });
  test('converts C types, with sizes in the usual places', async () => {
    const c = (code: string, args: unknown[]) => value(run('c', `#include <stdlib.h>\n#include <string.h>\n#include <stdbool.h>\n${code}`, args));
    assert.deepEqual(await c('int* solution(int* a, int n, int t, int* returnSize) { *returnSize = n + 1; int* r = malloc(sizeof(int) * (n + 1)); memcpy(r, a, sizeof(int) * n); r[n] = t; return r; }', [[4, 5], 6]), [4, 5, 6]);
    assert.deepEqual(await c('int** solution(int** m, int n, int* cols, int* returnSize, int** returnColumnSizes) { *returnSize = n; *returnColumnSizes = cols; return m; }', [[[1, 2], [], [3]]]), [[1, 2], [], [3]]);
    assert.deepEqual(await c('char** solution(const char** w, int n, int* returnSize) { *returnSize = n; return (char**)w; }', [['a', TEXT]]), ['a', TEXT]);
    assert.deepEqual(await c('int solution(char*** ops, int n, int* cols) { return n * 100 + cols[1] * 10 + atoi(ops[0][1]); }', [[['PUT', 7], ['GET', 1, 2]]]), 237);
    assert.equal(await c('bool solution(char *s, double d, long long n) { return strlen(s) == 2 && d == 0.5 && n == 3000000000LL; }', ['ab', 0.5, 3e9]), true);
    assert.equal(await c('char* solution(char c) { return NULL; }', ['x']), null);
  });
  test('shows compile errors with the line', async () => {
    for (const [language, source, expected] of [
      ['java', 'class Solution {\n  int solution() { return x; }\n}', /^Solution\.java:2: error: cannot find symbol/],
      ['c', 'int solution() {\n  return x;\n}', /^solution\.c:.*\nsolution\.c:2:10: error: 'x' undeclared/],
      ['cpp', 'int solution() {\n  return x;\n}', /^solution\.cpp:.*\nsolution\.cpp:2:10: error: 'x' was not declared/],
      ['c', 'int other(void) { return 1; }', /^No function named "solution" was found$/],
      ['cpp', 'int other() { return 1; }', /^No function named "solution" was found$/],
      ['c', 'struct P { int x; };\nint solution(struct P p) { return p.x; }', /Use the ones of the starter code/],
      ['cpp', 'struct P { int x; };\nint solution(P p) { return p.x; }', /Use the types of the starter code/],
    ] as const) {
      const o = await run(language, source);
      assert.equal(o.status, 'COMPILE_ERROR', JSON.stringify(o));
      assert.match((o as { error: string }).error.replace(/[\u2018\u2019]/g, "'"), expected);
    }
  });
  test('explains how compiled programs fail', async () => {
    const LIST = 'import java.util.*;\n';
    for (const [language, source, args, status, expected] of [
      ['java', 'class Solution { int solution(int a) { return a / 0; } }', [1], 'RUNTIME_ERROR', /ArithmeticException.*Solution\.java:1/],
      ['java', 'class Solution { int solution(int a) { return solution(a) + 1; } }', [1], 'RUNTIME_ERROR', /StackOverflowError/],
      ['java', 'class Solution { int solution(int a) { return a; } }', [1, 2], 'RUNTIME_ERROR', /1 parameter.*2 input/],
      ['java', 'class Solution { int solution(int a) { return a; } }', ['x'], 'RUNTIME_ERROR', /does not fit the parameter type int/],
      ['java', 'class Other {}', [], 'RUNTIME_ERROR', /No class named "Solution"/],
      ['java', 'class Solution { int solution() { System.exit(0); return 1; } }', [], 'RUNTIME_ERROR', /ended without a result/],
      ['java', `${LIST}class Solution { int solution() { List<long[]> a = new ArrayList<>(); while (true) a.add(new long[1 << 17]); } }`, [], 'MEMORY_LIMIT', /Memory/],
      ['java', 'class Solution { int solution() { while (true) {} } }', [], 'TIME_LIMIT', /Time/],
      ['c', 'int solution(int a) { return 1 / (a - a); }', [1], 'RUNTIME_ERROR', /division by zero/],
      ['c', 'int solution(int* a, int n) { *(volatile int*)0 = 1; return 1; }', [[1]], 'RUNTIME_ERROR', /Segmentation fault/],
      ['c', 'int solution(int* a, int n) { return n; }', [1], 'RUNTIME_ERROR', /does not fit the parameter type array/],
      ['c', 'int solution(int a) { return a; }', [3e9], 'RUNTIME_ERROR', /does not fit the parameter type int/],
      ['c', '#include <stdlib.h>\n#include <string.h>\nint solution() { for (;;) memset(malloc(1 << 20), 1, 1 << 20); }', [], 'MEMORY_LIMIT', /Memory/],
      ['cpp', 'int solution(std::vector<int> v) { return v[v.size()]; }', [[1]], 'RUNTIME_ERROR', /./],
      ['cpp', 'int solution() { throw std::runtime_error("boom"); }', [], 'RUNTIME_ERROR', /^boom$/],
      ['cpp', 'int solution() { std::vector<std::string> v; for (;;) v.push_back(std::string(1 << 20, 1)); }', [], 'MEMORY_LIMIT', /Memory/],
      ['cpp', 'int solution() { for (volatile int i = 0;; i = i + 1); }', [], 'TIME_LIMIT', /Time/],
      ['cpp', 'int solution() { for (;;) puts("xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"); }', [], 'OUTPUT_LIMIT', /Output/],
    ] as const) {
      const o = await run(language, source, [...args]);
      assert.equal(o.status, status, `${source}: ${JSON.stringify(o)}`);
      assert.match((o as { error: string }).error, expected);
    }
  });
  test('keeps printed output apart from the result in compiled languages', async () => {
    for (const [language, source] of [
      ['java', 'class Solution { void solution() { System.out.print("hi"); } }'],
      ['c', '#include <stdio.h>\nvoid solution() { printf("hi"); }'],
      ['cpp', 'void solution() { std::cout << "hi"; }'],
    ] as const) {
      const o = await run(language, source);
      assert.ok(o.status === 'OK' && o.logs === 'hi' && o.result === null, JSON.stringify(o));
    }
  });
  test('isolates compiled programs and the compiler', async () => {
    const canary = 'RUNNER_CANARY';
    process.env[canary] = 'secret-canary';
    assert.deepEqual(
      await value(run('cpp', `#include <sys/socket.h>
#include <arpa/inet.h>
#include <fcntl.h>
std::vector<int> solution() {
  sockaddr_in to{}; to.sin_family = AF_INET; to.sin_port = htons(53); inet_pton(AF_INET, "1.1.1.1", &to.sin_addr);
  int s = socket(AF_INET, SOCK_STREAM, 0);
  return {connect(s, (sockaddr*)&to, sizeof to) == 0, (int)getuid(), open("/etc/x", O_CREAT | O_WRONLY, 0600) >= 0, access("/var/run/docker.sock", F_OK) == 0, getenv("${canary}") != nullptr, setuid(0) == 0};
}`)),
      [0, 65534, 0, 0, 0, 0],
    );
    assert.equal(await value(run('java', 'class Solution { boolean solution() { try { new java.net.Socket("1.1.1.1", 53); return true; } catch (java.io.IOException e) { return false; } } }')), false);
    // The compiler can read files, but only those of its own container.
    assert.equal((await run('c', '#include "/var/run/docker.sock"\nint solution() { return 1; }')).status, 'COMPILE_ERROR');
  });
  test('stops code that is made to overload the compiler', async () => {
    const o = await run('cpp', 'template <int N> struct A { A<N * 2> a; A<N * 2 + 1> b; };\ntemplate <long N> constexpr long f() { if constexpr (N > 0) return f<N - 1>() + f<N - 2>(); else return 1; }\nchar big[1 << 28] = {1};\nint solution() { return big[0]; }');
    assert.equal(o.status, 'COMPILE_ERROR', JSON.stringify(o));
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
