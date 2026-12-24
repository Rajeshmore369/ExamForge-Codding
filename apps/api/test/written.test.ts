import assert from 'node:assert/strict';
import { ChildProcess, spawn } from 'node:child_process';
import { PROCTORING_CONSENT } from '@platform/shared';
import { after, before, test } from 'node:test';
import { removeDatabases, testEnvironment } from './environment';

const PORT = 4318;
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
const read = async (path: string, as = hr) => (await call(path, undefined, as, 'GET')).body.data;

const MCQ = { type: 'MCQ', description: 'Two plus two?', marks: 2, options: [{ text: '3', correct: false }, { text: '4', correct: true }] };
const WRITTEN = { type: 'WRITTEN', description: 'Why?\n```\nint x = 1;\n```', marks: 4, explanation: 'secret-model-answer' };

async function takeExam(candidateId: string, questions: unknown[], passingScore = 70) {
  const asm = (await call('/assessments', { title: 'Paper', questions, passingScore })).body.data;
  const [{ secretCode }] = (await call(`/assessments/${asm.id}/assign`, { candidateIds: [candidateId] })).body.data;
  const entered = await call('/exam/authenticate', { secretCode }, '');
  const as = entered.cookie;
  const { id } = entered.body.data.session;
  await call('/exam/precheck', { sessionId: id, camera: true, microphone: true, browser: true, consent: PROCTORING_CONSENT.version }, as);
  await call('/exam/start', { sessionId: id }, as);
  return {
    ids: asm.questions.map((q: any) => q.id) as string[],
    assessment: entered.body.data.assessment,
    write: (questionId: string, text: unknown) => call(`/exam/${id}/written-answer`, { questionId, text }, as),
    post: (path: string, body: object) => call(`/exam/${id}/${path}`, body, as),
    reopen: async () => (await call('/exam/authenticate', { secretCode }, '')).body.data,
    finish: async () => (await call(`/exam/${id}/submit`, {}, as)).body.data.session,
  };
}
const mark = (candidateId: string, questionId: string, score: unknown, as = hr) =>
  call(`/reports/candidates/${candidateId}/marks`, { questionId, score }, as);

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

test('written answers are saved for staff, and each question type takes only its own answers', async () => {
  const exam = await takeExam('cand_5', [MCQ, { ...WRITTEN, title: 'Staff title' }, { ...WRITTEN, description: 'Cleared' }]);
  const [mcq, written, cleared] = exam.ids;
  assert.doesNotMatch(JSON.stringify(exam.assessment), /secret-model-answer|starterCode|Staff title/);
  assert.equal((await exam.write(mcq, 'x')).body.error.code, 'WRONG_QUESTION_TYPE');
  assert.equal((await exam.post('choice', { questionId: written, optionIds: ['opt_1'] })).body.error.code, 'WRONG_QUESTION_TYPE');
  for (const path of ['run-code', 'submissions', 'draft']) {
    const res = await exam.post(path, { questionId: written, language: 'java', sourceCode: 'x' });
    assert.equal(res.body.error.code, 'WRONG_QUESTION_TYPE', path);
  }
  assert.equal((await exam.write('nope', 'x')).status, 404);
  assert.equal((await exam.write(written, 5)).status, 400);
  assert.equal((await exam.write(written, 'x'.repeat(20_001))).status, 400);
  await exam.write(written, 'first');
  await exam.write(written, '  because\n\tint x;');
  await exam.write(cleared, 'gone');
  await exam.write(cleared, ' ');
  const { submissions } = (await exam.reopen()).session;
  assert.equal(submissions[written].writtenAnswer, '  because\n\tint x;');
  assert.equal(submissions[cleared], undefined);
  await exam.finish();
  assert.equal((await exam.write(written, 'late')).body.error.code, 'EXAM_OVER');
});

test('staff give marks, and the result follows them', async () => {
  const exam = await takeExam('cand_6', [MCQ, WRITTEN, { ...WRITTEN, description: 'Second' }, { ...WRITTEN, description: 'Not answered' }], 40);
  const [mcq, first, second, blank] = exam.ids;
  await exam.post('choice', { questionId: mcq, optionIds: ['opt_2'] });
  await exam.write(first, 'one');
  await exam.write(second, 'two');
  await exam.finish();

  let report = await read('/reports/candidates/cand_6');
  assert.deepEqual([report.summary.finalScore, report.summary.maxScore, report.summary.toMark], [2, 14, 2]);
  assert.match(report.decision.notes, /still need marks/);
  const inList = async () => (await read('/candidates')).find((c: any) => c.id === 'cand_6').assignment;
  assert.equal((await inList()).toMark, 2);

  for (const wrong of [-1, 5, 1.3, '2', null]) assert.equal((await mark('cand_6', first, wrong)).status, 400, String(wrong));
  assert.equal((await mark('cand_6', mcq, 1)).status, 404);
  assert.equal((await mark('cand_6', blank, 1)).status, 404);

  assert.equal((await mark('cand_6', first, 1)).body.data.summary.toMark, 1);
  await mark('cand_6', first, 3.5); // Changed
  const last = (await mark('cand_6', second, 0)).body.data;
  assert.equal(last.submission.markedBy, 'Sarah Jenkins');
  report = await read('/reports/candidates/cand_6');
  assert.deepEqual([report.summary.finalScore, report.summary.percentage, report.summary.passed, report.summary.toMark], [5.5, 39, false, 0]);
  assert.equal(report.decision.notes, 'Scored below passing threshold.');
  assert.deepEqual([(await inList()).totalScore, (await inList()).toMark], [5.5, 0]);

  // A note without a decision stays, and so does a decision.
  await call('/reports/candidates/cand_6/decision', { notes: 'my note' });
  const passed = (await mark('cand_6', second, 4)).body.data;
  assert.deepEqual([passed.summary.passed, passed.decision.notes], [true, 'my note']);
  await call('/reports/candidates/cand_6/decision', { status: 'PENDING', notes: 'wait' });
  assert.equal((await mark('cand_6', second, 0)).body.data.decision.status, 'PENDING');

  const seen = JSON.stringify(await exam.reopen());
  assert.doesNotMatch(seen, /Sarah|secret-model-answer/);
});

test('a company imports questions that only it can use and delete', async () => {
  const paper = { topic: 'Paper X', questions: [MCQ, WRITTEN, { ...MCQ, description: 'No title\nsecond line' }] };
  const imported = await call('/question-bank/import', paper);
  assert.equal(imported.status, 201, JSON.stringify(imported.body));
  assert.deepEqual(imported.body.data.added.map((q: any) => q.title), ['Two plus two?', 'Why?', 'No title']);
  const again = (await call('/question-bank/import', { ...paper, questions: [...paper.questions, { ...WRITTEN, description: 'New' }] })).body.data;
  assert.deepEqual([again.added.length, again.skipped], [1, 3]);

  const own = (await read('/question-bank')).questions.filter((q: any) => q.topic === 'Paper X');
  assert.equal(own.length, 4);
  const asm = (await call('/assessments', { title: 'Mixed', questionBankIds: [own[1].id, 'py-slice'] })).body.data;
  assert.deepEqual(asm.questions.map((q: any) => [q.type, q.marks]), [['WRITTEN', 4], ['MCQ', 2]]);
  assert.equal((await call(`/assessments/${asm.id}/questions/from-bank`, { ids: [own[0].id] })).status, 201);

  const rival = (await call('/auth/register-company', { companyName: 'Rival', adminName: 'R', adminEmail: 'r@rival.test', password: PASSWORD }, '')).cookie;
  assert.ok(rival);
  assert.equal((await read('/question-bank', rival)).questions.some((q: any) => q.topic === 'Paper X'), false);
  assert.equal((await call('/assessments', { title: 'x', questionBankIds: [own[0].id] }, rival)).status, 400);
  assert.equal((await call('/question-bank/delete', { ids: [own[0].id] }, rival)).status, 404);
  assert.equal((await mark('cand_6', 'any', 1, rival)).status, 404);

  assert.equal((await call('/question-bank/delete', { ids: ['py-slice'] })).status, 404);
  assert.equal((await call('/question-bank/delete', { ids: own.map((q: any) => q.id) })).body.data.deleted, 4);
  assert.equal((await read('/question-bank')).questions.some((q: any) => q.topic === 'Paper X'), false);
  assert.equal((await read(`/assessments/${asm.id}`)).questions.length, 3);
});

test('a file with a mistake adds nothing and says which question is wrong', async () => {
  const bad = await call('/question-bank/import', { topic: 'Bad', questions: [WRITTEN, { ...MCQ, options: MCQ.options.map((o) => ({ ...o, correct: false })) }] });
  assert.equal(bad.status, 400);
  assert.equal(bad.body.error.message, 'Question 2: Mark at least one option as correct');
  for (const body of [{}, [], { topic: 'Bad' }, { topic: '', questions: [WRITTEN] }, { topic: 'Bad', questions: [] }]) {
    assert.equal((await call('/question-bank/import', body)).status, 400, JSON.stringify(body));
  }
  assert.equal((await read('/question-bank')).questions.some((q: any) => q.topic === 'Bad'), false);
});
