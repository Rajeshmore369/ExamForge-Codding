import type { Assessment, CandidateReport, ExamSession, Question, Submission } from '@platform/shared';
import { CODE_LANGUAGES, MAX_STRIKES, typeOfQuestion } from '@platform/shared';
import { AUTO_EVALUATOR } from './exam';
import { Cell, makeWorkbook, Sheet } from './xlsx';

const TYPES = { CODING: 'Coding', MCQ: 'Multiple choice', WRITTEN: 'Written' };
const RISKS = { LOW: 'Low', MEDIUM: 'Medium', HIGH: 'High' };
const DECISIONS = {
  PENDING: 'Not decided',
  SHORTLISTED: 'Shortlisted',
  RE_EXAM_REQUESTED: 'Asked to retake',
  REJECTED: 'Rejected',
};

type Column<T> = { header: string; width?: number; value: (item: T) => Cell };
const toSheet = <T>(name: string, columns: Column<T>[], items: T[]): Sheet => ({
  name,
  columns,
  rows: items.map((item) => columns.map((column) => column.value(item))),
});

function endingOf(session: ExamSession): string {
  if (session.endedByStaff) return 'Stopped by your team';
  if (session.proctoringSession.endedByStrikes) return `Ended after ${MAX_STRIKES} warnings`;
  return session.submittedAt === session.expiresAt ? 'Time ran out' : 'Handed in by the student';
}

const date = (time: string | undefined) => (time ? new Date(time) : undefined);
const round = (value: number) => Math.round(value * 100) / 100;
const percent = (part: number, whole: number) => (whole ? round((part / whole) * 100) : undefined);

// ---------------- One question for one student ----------------
interface Answer {
  report: CandidateReport;
  /** Missing when staff removed the question from the test after this student had answered it. */
  question?: Question;
  /** Its place in the test, from 1. */
  number?: number;
  submission?: Submission;
}

const needsMarks = (submission?: Submission) => submission?.writtenAnswer !== undefined && !submission.markedBy;

/** Staff can add questions to a test that some students have already finished. Those students never saw them. */
const wasAsked = ({ session }: CandidateReport, question: Question) =>
  Boolean(session.submissions[question.id]) || !session.startedAt || question.createdAt <= session.startedAt;

function answersOf(report: CandidateReport): Answer[] {
  const { questions } = report.assessment;
  const { submissions } = report.session;
  const removed = Object.values(submissions).filter((s) => !questions.some((q) => q.id === s.questionId));
  return [
    ...questions.flatMap((question, i) =>
      wasAsked(report, question) ? [{ report, question, number: i + 1, submission: submissions[question.id] }] : [],
    ),
    ...removed.map((submission) => ({ report, submission })),
  ];
}

/** Nothing for a written answer that waits for marks, so that averages do not count it as zero. */
const marksOf = ({ submission }: Answer) => (needsMarks(submission) ? undefined : (submission?.score ?? 0));

function resultOf(answer: Answer): string {
  const { submission, question } = answer;
  if (!submission) return 'Not answered';
  if (needsMarks(submission)) return 'To mark';
  if (question ? submission.score >= question.marks : submission.status === 'ACCEPTED') return 'Full marks';
  return submission.score > 0 ? 'Some marks' : 'No marks';
}

const letterOf = (index: number) => String.fromCharCode(65 + index);

/** For example "B. 4", with one line for each option. */
const optionsText = (question: Question | undefined, ids: string[]) =>
  (question?.options ?? [])
    .flatMap((option, i) => (ids.includes(option.id) ? [`${letterOf(i)}. ${option.text}`] : []))
    .join('\n');

const answerText = ({ question, submission }: Answer) =>
  submission && (submission.writtenAnswer ?? (submission.selectedOptionIds ? optionsText(question, submission.selectedOptionIds) : submission.sourceCode));

const languageOf = (submission?: Submission): string | undefined =>
  submission?.language ? ((CODE_LANGUAGES as Record<string, string>)[submission.language] ?? submission.language) : undefined;

const testsOf = (submission?: Submission) => (submission?.sourceCode ? submission.testCaseResults : undefined);

// ---------------- Sheets ----------------
const studentColumns = (timeZone: string): Column<CandidateReport>[] => {
  const count = (header: string, kind: keyof CandidateReport['session']['proctoringSession']['violationsCount']) => ({
    header,
    value: (r: CandidateReport) => r.session.proctoringSession.violationsCount[kind],
  });
  return [
    { header: 'Name', width: 24, value: (r) => r.candidate.name },
    { header: 'Email', width: 30, value: (r) => r.candidate.email },
    { header: 'Phone', width: 16, value: (r) => r.candidate.phone },
    { header: 'Job', width: 22, value: (r) => r.job?.title },
    { header: 'Test', width: 28, value: (r) => r.assessment.title },
    { header: 'Score', value: (r) => r.summary.finalScore },
    { header: 'Out of', value: (r) => r.summary.maxScore },
    { header: 'Score %', value: (r) => percent(r.summary.finalScore, r.summary.maxScore) },
    { header: 'Pass mark %', value: (r) => r.assessment.passingScore },
    { header: 'Result', value: (r) => (r.summary.toMark ? 'Not final' : r.summary.passed ? 'Passed' : 'Did not pass') },
    { header: 'Written answers to mark', width: 24, value: (r) => r.summary.toMark ?? 0 },
    { header: `Started (${timeZone})`, width: 26, value: (r) => date(r.session.startedAt) },
    { header: `Finished (${timeZone})`, width: 26, value: (r) => date(r.session.submittedAt) },
    { header: 'Minutes taken', value: (r) => r.summary.timeSpentMinutes },
    { header: 'Trust %', value: (r) => r.summary.integrityScore },
    { header: 'Risk', value: (r) => RISKS[r.summary.integrityRisk] },
    { header: 'Time watched %', width: 16, value: (r) => r.session.proctoringSession.monitoring.coveragePercent },
    { header: 'Warnings', value: (r) => r.session.proctoringSession.strikes },
    { header: 'How it ended', width: 26, value: ({ session }) => endingOf(session) },
    { header: 'On a phone', value: (r) => (r.session.hardwareChecks?.phone ? 'Yes' : 'No') },
    count('Left the exam tab', 'tabSwitches'),
    count('Moved to another window', 'windowBlurs'),
    count('Left full screen', 'fullscreenExits'),
    count('Copy or paste', 'copyPastes'),
    count('Developer tools', 'devtoolsAttempts'),
    count('Camera or microphone off', 'cameraInterruptions'),
    count('No face', 'noFace'),
    count('More than one face', 'multipleFaces'),
    count('Speech', 'audioAnomalies'),
    { header: 'Decision', width: 18, value: (r) => DECISIONS[r.decision?.status ?? 'PENDING'] },
    {
      header: 'Decided by',
      width: 22,
      value: (r) => (r.decision?.updatedBy === AUTO_EVALUATOR ? 'Automatic suggestion' : r.decision?.updatedBy),
    },
    { header: 'Notes', width: 40, value: (r) => r.decision?.notes },
  ];
};

const marksColumn = (question: Question, i: number): Column<CandidateReport> => ({
  header: `Q${i + 1} (out of ${question.marks})`,
  value: (report) => {
    if (!wasAsked(report, question)) return undefined;
    return marksOf({ report, question, submission: report.session.submissions[question.id] }) ?? 'To mark';
  },
});

const ANSWER_COLUMNS: Column<Answer>[] = [
  { header: 'Name', width: 24, value: (a) => a.report.candidate.name },
  { header: 'Email', width: 30, value: (a) => a.report.candidate.email },
  { header: 'Test', width: 28, value: (a) => a.report.assessment.title },
  { header: 'Question', value: (a) => (a.number ? `Q${a.number}` : 'Removed') },
  { header: 'Title', width: 36, value: (a) => a.question?.title },
  { header: 'Type', width: 16, value: (a) => a.question && TYPES[typeOfQuestion(a.question)] },
  { header: 'Marks', value: marksOf },
  { header: 'Out of', value: (a) => a.question?.marks },
  { header: 'Result', value: resultOf },
  { header: 'Answer', width: 60, value: answerText },
  { header: 'Why they chose it', width: 40, value: (a) => a.submission?.answerExplanation },
  { header: 'Language', value: (a) => languageOf(a.submission) },
  { header: 'Code tests passed', width: 18, value: (a) => testsOf(a.submission)?.filter((t) => t.passed).length },
  { header: 'Code tests', value: (a) => testsOf(a.submission)?.length },
  { header: 'Marked by', width: 22, value: (a) => a.submission?.markedBy },
];

interface QuestionStats {
  assessment: Assessment;
  question: Question;
  number: number;
  answers: Answer[];
}

function questionColumns(mostOptions: number): Column<QuestionStats>[] {
  const marked = ({ answers }: QuestionStats) => answers.flatMap((a) => marksOf(a) ?? []);
  const average = (stats: QuestionStats) => {
    const marks = marked(stats);
    return marks.length ? marks.reduce((sum, m) => sum + m, 0) / marks.length : undefined;
  };
  const full = (stats: QuestionStats) => marked(stats).filter((m) => m >= stats.question.marks).length;
  return [
    { header: 'Test', width: 28, value: (s) => s.assessment.title },
    { header: 'Question', value: (s) => `Q${s.number}` },
    { header: 'Title', width: 36, value: (s) => s.question.title },
    { header: 'Type', width: 16, value: (s) => TYPES[typeOfQuestion(s.question)] },
    { header: 'Difficulty', value: (s) => s.question.difficulty },
    { header: 'Out of', value: (s) => s.question.marks },
    { header: 'Students', value: (s) => s.answers.length },
    { header: 'Answered', value: (s) => s.answers.filter((a) => a.submission).length },
    { header: 'Not answered', value: (s) => s.answers.filter((a) => !a.submission).length },
    { header: 'To mark', value: (s) => s.answers.filter((a) => needsMarks(a.submission)).length },
    { header: 'Average marks', value: (s) => (average(s) === undefined ? undefined : round(average(s)!)) },
    { header: 'Average %', value: (s) => (average(s) === undefined ? undefined : percent(average(s)!, s.question.marks)) },
    { header: 'Full marks', value: full },
    { header: 'Full marks %', value: (s) => percent(full(s), marked(s).length) },
    { header: 'Correct option', width: 30, value: (s) => optionsText(s.question, s.question.correctOptionIds ?? []) },
    ...Array.from({ length: mostOptions }, (_, i) => ({
      header: `Chose ${letterOf(i)}`,
      value: ({ question, answers }: QuestionStats) => {
        const option = question.options?.[i];
        return option && answers.filter((a) => a.submission?.selectedOptionIds?.includes(option.id)).length;
      },
    })),
  ];
}

/** An Excel file with one row for each student, one for each answer and one for each question. */
export function exportReports(reports: CandidateReport[], timeZone: string): Promise<Uint8Array> {
  const sorted = [...reports].sort(
    (a, b) => a.assessment.title.localeCompare(b.assessment.title) || a.candidate.name.localeCompare(b.candidate.name),
  );
  const tests = [...new Map(sorted.map((r) => [r.assessment.id, r.assessment])).values()];
  const answers = sorted.flatMap(answersOf);
  const stats = tests.flatMap((assessment) => {
    const ofTest = answers.filter((a) => a.report.assessment.id === assessment.id);
    return assessment.questions.map((question, i) => ({
      assessment,
      question,
      number: i + 1,
      answers: ofTest.filter((a) => a.question?.id === question.id),
    }));
  });
  const mostOptions = Math.max(0, ...stats.map((s) => s.question.options?.length ?? 0));

  return makeWorkbook(
    [
      // The first question of one test is not the first of another, so these columns make sense for one test only.
      toSheet('Students', [...studentColumns(timeZone), ...(tests.length === 1 ? tests[0].questions.map(marksColumn) : [])], sorted),
      toSheet('Answers', ANSWER_COLUMNS, answers),
      toSheet('Questions', questionColumns(mostOptions), stats),
    ],
    timeZone,
  );
}
