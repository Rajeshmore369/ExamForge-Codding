import assert from 'node:assert/strict';
import { ChildProcess, spawn } from 'node:child_process';
import { after, before, test } from 'node:test';
import { PROCTORING_CONSENT } from '@platform/shared';
import { strFromU8, unzipSync } from 'fflate';
import { makeWorkbook } from '../src/xlsx';
import { removeDatabases, testEnvironment } from './environment';

const PORT = 4321;
const BASE = `http://127.0.0.1:${PORT}/api/v1`;
const PASSWORD = 'test-only-password-123';
let server: ChildProcess;
let hr = '';

async function call(path: string, body?: unknown, as = hr, method = 'POST') {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', Cookie: as },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json(), cookie: res.headers.get('set-cookie')?.split(';')[0] ?? '' };
}

const unescape = (text: string) =>
  text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

/** The rows of a sheet, as objects with the headers as keys. */
function rowsOf(file: Uint8Array, sheet: number): Record<string, string | number>[] {
  const xml = strFromU8(unzipSync(file)[`xl/worksheets/sheet${sheet}.xml`]);
  const rows = [...xml.matchAll(/<row [^>]*>(.*?)<\/row>/gs)].map(([, row]) =>
    Object.fromEntries(
      [...row.matchAll(/<c r="([A-Z]+)\d+"[^>]*>(?:<v>(.*?)<\/v>|<is><t[^>]*>(.*?)<\/t><\/is>)<\/c>/gs)].map(
        ([, column, number, text]) => [column, number === undefined ? unescape(text) : Number(number)],
      ),
    ),
  );
  const [headers, ...data] = rows;
  return data.map((row) => Object.fromEntries(Object.entries(row).map(([column, value]) => [headers[column], value])));
}

async function download(query = '', as = hr) {
  const res = await fetch(`${BASE}/reports/export${query}`, { headers: { Cookie: as } });
  if (!res.ok) return { status: res.status, message: (await res.json()).error.message, students: [], answers: [], questions: [] };
  const file = new Uint8Array(await res.arrayBuffer());
  return { status: res.status, message: '', students: rowsOf(file, 1), answers: rowsOf(file, 2), questions: rowsOf(file, 3) };
}

const MCQ = { type: 'MCQ', description: 'Two plus two?', marks: 2, options: [{ text: '3', correct: false }, { text: '4', correct: true }] };
const WRITTEN = { type: 'WRITTEN', description: 'Why?', marks: 4 };
const FORMULA = '=HYPERLINK("http://example.com","<open>")';

async function takeTest(asm: any, candidateId: string, choice: string | undefined, text: string, stopped = false) {
  const [{ secretCode }] = (await call(`/assessments/${asm.id}/assign`, { candidateIds: [candidateId] })).body.data;
  const entered = await call('/exam/authenticate', { secretCode }, '');
  const as = entered.cookie;
  const { id } = entered.body.data.session;
  await call('/exam/precheck', { sessionId: id, camera: true, microphone: true, browser: true, consent: PROCTORING_CONSENT.version }, as);
  await call('/exam/start', { sessionId: id }, as);
  const [mcq, written] = asm.questions;
  if (choice) await call(`/exam/${id}/choice`, { questionId: mcq.id, optionIds: [choice], explanation: 'I counted' }, as);
  if (text) await call(`/exam/${id}/written-answer`, { questionId: written.id, text }, as);
  if (stopped) await call(`/candidates/${candidateId}/stop-exam`, {});
  // For a stopped exam this only waits for its result.
  assert.equal((await call(`/exam/${id}/submit`, {}, as)).body.data.session.state, 'COMPLETED');
}

before(async () => {
  server = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
    env: { ...process.env, ...(await testEnvironment()), PORT: String(PORT), SEED_PASSWORD: PASSWORD },
    stdio: 'ignore',
  });
  for (let i = 0; i < 100; i++) {
    if (await fetch(`http://127.0.0.1:${PORT}/health`).then((r) => r.ok, () => false)) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  hr = (await call('/auth/login', { email: 'sarah.jenkins@nexuscloud.io', password: PASSWORD })).cookie;
});
after(async () => {
  server.kill();
  await removeDatabases();
});

test('one file holds every student, answer and question of a test', async () => {
  const asm = (await call('/assessments', { title: 'Paper', questions: [MCQ, WRITTEN] })).body.data;
  const [mcq, written] = asm.questions;
  assert.deepEqual((await download(`?assessmentId=${asm.id}`)).message, 'Nobody has finished this test yet');
  await takeTest(asm, 'cand_1', 'opt_2', FORMULA);
  await takeTest(asm, 'cand_2', 'opt_1', '');

  const first = await download(`?assessmentId=${asm.id}&timeZone=Asia/Kolkata`);
  assert.equal(first.students.length, 2);
  const name = (await call('/candidates', undefined, hr, 'GET')).body.data.find((c: any) => c.id === 'cand_1').name;
  const of = (rows: Record<string, string | number>[]) => rows.filter((r) => r.Name === name);
  let [student] = of(first.students);
  assert.equal(student.Result, 'Not final');
  assert.equal(student['Q1 (out of 2)'], 2);
  assert.equal(student['Q2 (out of 4)'], 'To mark');
  // Excel counts days from 1900. The clock in India is 5.5 hours ahead of UTC.
  const clock = Date.now() / 86_400_000 + 25_569 + 5.5 / 24;
  assert.ok(Math.abs((student['Started (Asia/Kolkata)'] as number) - clock) < 0.01);

  const [choice, text] = of(first.answers);
  assert.deepEqual([choice.Answer, choice['Why they chose it'], choice.Result], ['B. 4', 'I counted', 'Full marks']);
  assert.deepEqual([text.Answer, text.Marks, text.Result], [FORMULA, undefined, 'To mark']);
  const [q1, q2] = first.questions;
  assert.deepEqual([q1['Average marks'], q1['Full marks %'], q1['Chose A'], q1['Chose B'], q1['Correct option']], [1, 50, 1, 1, 'B. 4']);
  assert.deepEqual([q2.Students, q2.Answered, q2['To mark'], q2['Average marks']], [2, 1, 1, 0]);

  await call(`/reports/candidates/cand_1/marks`, { questionId: written.id, score: 2.5 });
  [student] = of((await download(`?assessmentId=${asm.id}`)).students);
  assert.deepEqual([student.Score, student['Out of'], student['Score %'], student.Result], [4.5, 6, 75, 'Passed']);

  // A question that is added later was never asked. One that is removed stays among the answers.
  await call(`/assessments/${asm.id}/questions`, MCQ);
  await call(`/assessments/${asm.id}/questions/${mcq.id}`, undefined, hr, 'DELETE');
  const changed = await download(`?assessmentId=${asm.id}`);
  assert.equal(of(changed.students)[0]['Q2 (out of 2)'], undefined);
  assert.deepEqual(of(changed.answers).map((a) => a.Question), ['Q1', 'Removed']);
});

test('an exam that staff stopped is in the file with its saved answers', async () => {
  const asm = (await call('/assessments', { title: 'Stopped', questions: [MCQ, WRITTEN] })).body.data;
  await takeTest(asm, 'cand_5', 'opt_2', '', true);
  await takeTest(asm, 'cand_1', 'opt_1', '');
  const { students } = await download(`?assessmentId=${asm.id}`);
  const byEnding = Object.fromEntries(students.map((s) => [s['How it ended'], s.Score]));
  assert.deepEqual(byEnding, { 'Stopped by your team': 2, 'Handed in by the student': 0 });
});

test('all tests come in one file, without columns for single questions', async () => {
  const { students } = await download();
  assert.ok(new Set(students.map((s) => s.Test)).size > 1);
  const { name } = (await call('/candidates', undefined, hr, 'GET')).body.data.find((c: any) => c.id === 'cand_1');
  assert.deepEqual(students.filter((s) => s.Name === name).map((s) => s.Test), ['Paper', 'Stopped'], 'both tests of one student');
  assert.ok(!students.some((s) => Object.keys(s).some((header) => /^Q\d/.test(header))));
});

test('only staff of the company get its reports, and the audit log names who did', async () => {
  assert.equal((await download('', '')).status, 401);
  const other = await call('/auth/register-company', {
    companyName: 'Other',
    adminName: 'Other Admin',
    adminEmail: 'admin@other.example',
    password: PASSWORD,
  }, '');
  assert.equal((await download('', other.cookie)).message, 'Nobody has finished an exam yet');
  const own = (await call('/assessments', undefined, hr, 'GET')).body.data[0].id;
  assert.equal((await download(`?assessmentId=${own}`, other.cookie)).message, 'Assessment not found');
  assert.equal((await download('?timeZone=Nowhere')).status, 400);
  const logs = (await call('/audit-logs', undefined, hr, 'GET')).body.data;
  assert.equal(logs.find((l: any) => l.action === 'DOWNLOADED_REPORTS').userName, 'Sarah Jenkins');
});

test('text of any kind keeps the file readable', async () => {
  const cells = ['=1+1', 'a\u0000b\ud800', '_x0041_', 'x'.repeat(40_000), ' two  spaces ', 'line\r\nline'];
  const file = await makeWorkbook([{ name: 'A & B', columns: [{ header: 'T' }], rows: cells.map((c) => [c]) }], 'UTC');
  const xml = strFromU8(unzipSync(file)['xl/worksheets/sheet1.xml']);
  assert.doesNotMatch(xml, /<f>|\u0000/);
  const [formula, broken, escaped, long, spaces, lines] = rowsOf(file, 1).map((r) => r.T as string);
  assert.deepEqual([formula, broken, escaped, spaces, lines], ['=1+1', 'a\ufffdb\ufffd', '_x005F_x0041_', ' two  spaces ', 'line\nline']);
  assert.equal(long.length, 32_767);
});
