import assert from 'node:assert/strict';
import { ChildProcess, spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { AddressInfo, connect, createServer as createTcpServer, Socket } from 'node:net';
import { PROCTORING_CONSENT } from '@platform/shared';
import { after, before, test } from 'node:test';
import { createDatabase, endRunningExam, query, removeDatabases } from './environment';

// Set TEST_DATABASE_URL to a PostgreSQL server where databases can be created, for example
// postgresql://postgres:postgres@localhost:5432/postgres. The tests make and remove their own.
const serverUrl = process.env.TEST_DATABASE_URL;
const options = { skip: serverUrl ? false : 'TEST_DATABASE_URL is not set' };

const PORT = 4314;
const PASSWORD = 'test-only-password-123';
const HR = 'sarah.jenkins@nexuscloud.io';
const JPEG = 'data:image/jpeg;base64,/9j/4AAQ';
let runnerDelayMs = 0;
const runner = createServer(async (req, res) => {
  let text = '';
  for await (const chunk of req) text += chunk;
  const { source, tests } = JSON.parse(text);
  await wait(runnerDelayMs);
  const result = source.includes('good') ? [0, 2] : source.includes('bad') ? 'bad \0 \ud800 output' : 'no';
  res.end(JSON.stringify({ outcomes: tests.map(() => ({ status: 'OK', result, logs: '', ms: 1, memoryMb: 40 })) }));
});
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const running = new Set<ChildProcess>();
let database: URL;
let api: ChildProcess;

async function launch(url: string, port = PORT, env: Record<string, string> = {}) {
  const child = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
    env: {
      ...process.env,
      NODE_ENV: 'test',
      DATABASE_URL: url,
      PORT: String(port),
      SEED_PASSWORD: PASSWORD,
      RUNNER_URL: `http://127.0.0.1:${(runner.address() as AddressInfo).port}`,
      ...env,
    },
    stdio: 'ignore',
  });
  running.add(child);
  child.once('exit', () => running.delete(child));
  for (let i = 0; i < 100 && child.exitCode === null; i++) {
    if (await fetch(`http://127.0.0.1:${port}/health`).then((r) => r.ok, () => false)) break;
    await wait(100);
  }
  return child;
}
async function crash() {
  const gone = once(api, 'exit');
  api.kill('SIGKILL');
  await gone;
}
async function restart() {
  await crash();
  api = await launch(database.href);
}

async function call(path: string, body: unknown, as = '', method = 'POST', port = PORT) {
  const res = await fetch(`http://127.0.0.1:${port}/api/v1${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Cookie: as },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json(), cookie: res.headers.get('set-cookie')?.split(';')[0] ?? '' };
}
const read = (path: string, as: string) => call(path, undefined, as, 'GET');
const signIn = async (port = PORT) => (await call('/auth/login', { email: HR, password: PASSWORD }, '', 'POST', port)).cookie;

async function begin(hr: string, candidateId: string, durationMinutes = 60) {
  await endRunningExam(`http://127.0.0.1:${PORT}/api/v1`, hr, candidateId);
  const asm = await call('/assessments', { title: 'T', durationMinutes }, hr);
  const [{ secretCode }] = (await call(`/assessments/${asm.body.data.id}/assign`, { candidateIds: [candidateId] }, hr)).body.data;
  const entered = await call('/exam/authenticate', { secretCode });
  const id = entered.body.data.session.id as string;
  const as = entered.cookie;
  await call('/exam/precheck', { sessionId: id, camera: true, microphone: true, browser: true, consent: PROCTORING_CONSENT.version }, as);
  const started = await call('/exam/start', { sessionId: id }, as);
  return { id, as, secretCode, expiresAt: started.body.data.expiresAt };
}
const code = (sourceCode: string, questionId = 'q_1') => ({ questionId, language: 'python', sourceCode });

before(async () => {
  if (!serverUrl) return;
  await new Promise<void>((r) => runner.listen(0, '127.0.0.1', r));
  database = await createDatabase(serverUrl);
  api = await launch(database.href);
});
after(async () => {
  for (const child of running) child.kill('SIGKILL');
  runner.close();
  await removeDatabases();
});

test('an exam goes on after the API crashes', options, async () => {
  const hr = await signIn();
  const exam = await begin(hr, 'cand_1');
  await call(`/exam/${exam.id}/submissions`, code('good'), exam.as);
  await call(`/exam/${exam.id}/draft`, code('typed so far', 'q_2'), exam.as);
  await call(`/proctoring/${exam.id}/events`, { type: 'TAB_SWITCH', evidenceBase64: JPEG }, exam.as);
  await restart();

  // The same cookies still work, for staff and candidate.
  assert.equal((await read('/auth/me', hr)).status, 200);
  const heartbeat = { camera: true, microphone: true, faceCheck: true, focused: true };
  assert.equal((await call(`/proctoring/${exam.id}/heartbeat`, heartbeat, exam.as)).body.data.strikes, 1);
  const { session } = (await call('/exam/authenticate', { secretCode: exam.secretCode })).body.data;
  assert.deepEqual(
    [session.id, session.state, session.expiresAt, session.totalScore, session.drafts.q_2.sourceCode],
    [exam.id, 'IN_PROGRESS', exam.expiresAt, 8, 'typed so far'],
  );
  assert.deepEqual(session.proctoringSession.monitoring.gaps, []);

  await call(`/proctoring/${exam.id}/events`, { type: 'DEVTOOLS_ATTEMPT' }, exam.as);
  await call(`/exam/${exam.id}/submit`, {}, exam.as);
  await call('/reports/candidates/cand_1/decision', { status: 'REJECTED', notes: 'kept' }, hr);
  const before = (await read('/reports/candidates/cand_1', hr)).body;
  assert.deepEqual(before.data.session.proctoringSession.events.map((e: any) => [e.type, e.evidenceUrl]), [
    ['TAB_SWITCH', JPEG],
    ['DEVTOOLS_ATTEMPT', undefined],
  ]);
  await restart();
  assert.deepEqual((await read('/reports/candidates/cand_1', hr)).body, before);
});

test('everything staff can see is the same after a restart, and signing out lasts', options, async () => {
  const hr = await signIn();
  const old = await signIn();
  await call('/auth/logout', {}, old);
  const pages = ['/jobs', '/candidates', '/assessments', '/audit-logs', '/company/stats', '/company/users', '/reports/candidates/cand_4', '/question-bank'];
  await call('/question-bank/import', { topic: 'Kept', questions: [{ type: 'WRITTEN', description: 'Why?' }] }, hr);
  const first = await begin(hr, 'cand_5');
  await begin(hr, 'cand_5');
  const job = (await call('/jobs', { title: 'Short-lived' }, hr)).body.data;
  await call(`/jobs/${job.id}`, undefined, hr, 'DELETE');
  const before = await Promise.all(pages.map((p) => read(p, hr)));
  await restart();
  const now = await Promise.all(pages.map((p) => read(p, hr)));
  now.forEach((page, i) => assert.deepEqual(page.body, before[i].body, pages[i]));
  assert.equal(now.at(-1)!.body.data.questions[0].topic, 'Kept');
  assert.equal((await read('/auth/me', old)).status, 401);
  assert.equal((await call('/exam/authenticate', { secretCode: first.secretCode })).status, 404);
});

test('an exam whose time ran out while the API was down is graded when it is back', options, async () => {
  const hr = await signIn();
  const exam = await begin(hr, 'cand_2', 0.03);
  await call(`/exam/${exam.id}/draft`, code('good'), exam.as);
  await crash();
  await wait(1500);
  api = await launch(database.href);
  await wait(5700);
  const { session, summary } = (await read('/reports/candidates/cand_2', hr)).body.data;
  assert.deepEqual([session.id, session.submittedAt, summary.finalScore], [exam.id, exam.expiresAt, 8]);
});

test('reports from before a candidate could have more than one are kept', options, async () => {
  const hr = await signIn();
  const before = (await read('/reports/candidates/cand_4', hr)).body;
  await crash();
  // As it was: the report has the id of the candidate.
  await query(database, 'ALTER TABLE candidate_reports DROP CONSTRAINT candidate_reports_id_fkey');
  await query(database, "DELETE FROM candidate_reports WHERE id <> 'asgn_cand_4'");
  await query(database, "UPDATE candidate_reports SET id = 'cand_4'");
  await query(database, 'ALTER TABLE candidate_reports ADD CONSTRAINT candidate_reports_id_fkey FOREIGN KEY (id) REFERENCES candidates (id)');
  await query(database, "DELETE FROM schema_migrations WHERE name = '003_report_per_attempt.sql'");
  api = await launch(database.href);
  assert.deepEqual((await read('/reports/candidates/cand_4', hr)).body, before);
});

test('text that PostgreSQL cannot store does not block saving', options, async () => {
  const hr = await signIn();
  const exam = await begin(hr, 'cand_6');
  assert.equal((await call(`/exam/${exam.id}/draft`, code('a\0b\ud800c 😀'), exam.as)).status, 200);
  assert.equal((await call(`/exam/${exam.id}/submissions`, code('bad\0'), exam.as)).status, 200);
  await restart();
  const { session } = (await call('/exam/authenticate', { secretCode: exam.secretCode })).body.data;
  assert.equal(session.drafts.q_1.sourceCode, 'ab\ufffdc 😀');
});

test('a change that cannot be saved is not confirmed, and is saved once that works again', options, async () => {
  const hr = await signIn();
  await query(database, 'ALTER TABLE jobs RENAME TO jobs_away');
  const failed = await call('/jobs', { title: 'Retried' }, hr);
  assert.deepEqual([failed.status, failed.body.error.code], [503, 'STORAGE_UNAVAILABLE']);
  await query(database, 'ALTER TABLE jobs_away RENAME TO jobs');
  assert.equal((await call('/jobs', { title: 'Next' }, hr)).status, 201);
  await query(database, 'SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE pid <> pg_backend_pid() AND datname = current_database()');
  assert.equal((await call('/jobs', { title: 'New connection' }, hr)).status, 201);
  const titles = (await query(database, "SELECT data->>'title' AS title FROM jobs ORDER BY seq")).map((r: any) => r.title);
  assert.deepEqual(titles.slice(-3), ['Retried', 'Next', 'New connection']);
});

test('many candidates saving at once do not wait in line behind each other', options, async () => {
  // A database as far away as another country: 20 ms each way.
  const later = (from: Socket, to: Socket) => {
    from.on('data', (data) => setTimeout(() => to.writable && to.write(data), 20));
    from.on('close', () => to.destroy());
    from.on('error', () => to.destroy());
  };
  const farAway = createTcpServer((client) => {
    const server = connect(Number(database.port || 5432), database.hostname);
    later(client.setNoDelay(), server.setNoDelay());
    later(server, client);
  });
  await new Promise<void>((r) => farAway.listen(0, '127.0.0.1', r));
  const url = await createDatabase(serverUrl!);
  const near = new URL(url);
  url.hostname = '127.0.0.1';
  url.port = String((farAway.address() as AddressInfo).port);
  const busy = await launch(url.href, PORT + 3);
  const hr = await signIn(PORT + 3);

  const slowest = await Promise.all(
    Array.from({ length: 300 }, async (_, i) => {
      await wait(i * 10);
      const start = Date.now();
      assert.equal((await call('/jobs', { title: `Job ${i}` }, hr, 'POST', PORT + 3)).status, 201);
      return Date.now() - start;
    }),
  ).then((times) => Math.max(...times));
  assert.ok(slowest < 1500, `The slowest save took ${slowest} ms`);
  assert.equal((await query(near, "SELECT 1 FROM jobs WHERE data->>'title' LIKE 'Job %'")).length, 300);

  const closed = once(busy, 'exit');
  busy.kill('SIGKILL');
  await closed;
  farAway.close();
});

test('a second copy on the same port stops without disturbing the first', options, async () => {
  const hr = await signIn();
  const second = await launch(database.href);
  if (second.exitCode === null) await once(second, 'exit');
  assert.equal(second.exitCode, 1);
  assert.equal((await call('/jobs', { title: 'Undisturbed' }, hr)).status, 201);
});

test('a newer API takes over and the older one stops', options, async () => {
  const hr = await signIn();
  const newer = await launch(database.href, PORT + 1);
  const stopped = once(api, 'exit');
  await assert.rejects(call('/jobs', { title: 'Lost' }, hr));
  assert.deepEqual(await stopped, [1, null]);
  assert.equal((await call('/jobs', { title: 'Kept' }, hr, 'POST', PORT + 1)).status, 201);
  assert.equal((await query(database, "SELECT 1 FROM jobs WHERE data->>'title' = 'Lost'")).length, 0);
  const closed = once(newer, 'exit');
  newer.kill('SIGTERM');
  assert.deepEqual(await closed, [0, null]);
});

test('production needs a database and starts without demo data', options, async () => {
  const refused = await launch('', PORT + 2, { NODE_ENV: 'production', SEED_PASSWORD: '' });
  assert.equal(refused.exitCode, 1);
  const empty = await createDatabase(serverUrl!);
  await launch(empty.href, PORT + 2, { NODE_ENV: 'production', SEED_PASSWORD: '' });
  assert.equal((await query(empty, 'SELECT 1 FROM companies')).length, 0);
  assert.equal((await call('/exam/authenticate', { secretCode: 'CODE-AC88' }, '', 'POST', PORT + 2)).status, 404);
});
