import { randomInt, randomUUID } from 'crypto';
import type {
  Assessment,
  AssessmentCandidate,
  Candidate,
  CandidateReport,
  CodeExecutionResponse,
  ExamSession,
  Question,
  Submission,
  TestCaseResult,
} from '@platform/shared';
import { scheduleFor, typeOfQuestion } from '@platform/shared';
import { db } from './db';
import { emails, sendEmail } from './email';
import { closeMonitoring } from './proctoring';
import { CodeSandbox, isSupportedLanguage, RunnerUnavailableError } from './sandbox';
import { starterCodeOf } from './starters';

const INVITATION_DAYS = 7;
const EXPIRY_CHECK_MS = 5000;
/** Named as the author of a decision that no person has made yet. */
export const AUTO_EVALUATOR = 'System Auto-Evaluator';
// How long to keep trying to grade saved code when the runner is down or busy. When hundreds of candidates finish at the
// same moment, a small runner needs many minutes, and giving up would cost them marks.
const GRADING_RETRY_MS = 60 * 60_000;

// ---------------- Invitations ----------------
// No 0/O or 1/I/L, because candidates may type the code by hand.
const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

function newAccessCode(): string {
  const group = () => Array.from({ length: 4 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
  return `CODE-${group()}-${group()}-${group()}`;
}

const invitationExpiry = () => new Date(Date.now() + INVITATION_DAYS * 86_400_000).toISOString();

/** Until when the exam can be started with this code. */
export const codeWorksUntil = (assignment: AssessmentCandidate, assessment: Assessment): string =>
  scheduleFor(assignment, assessment)?.lastStartAt ?? assignment.expiresAt!;

/** Changes when a test opens. Exams that have started are not affected. */
export function setSchedule(assessment: Assessment, schedule: Assessment['schedule']) {
  if (assessment.schedule && !schedule) {
    // Codes sent long before a scheduled exam may be older than 7 days, and would stop working at this moment.
    for (const { assignment } of db.candidates.values()) {
      if (assignment?.assessmentId !== assessment.id || assignment.anyTime || sessionFor(assignment)?.startedAt) continue;
      assignment.expiresAt = invitationExpiry();
      db.assignments.save(assignment.id);
    }
  }
  assessment.schedule = schedule;
}

/** Gives the candidate a new attempt. Any earlier code stops working and an unfinished attempt is cancelled. */
export function issueAssignment(candidate: Candidate, assessment: Assessment, anyTime = false): AssessmentCandidate {
  const previous = candidate.assignment;
  if (previous) {
    const session = sessionFor(previous);
    if (session && session.state !== 'COMPLETED') {
      session.state = 'CANCELLED';
      db.examSessions.save(session.id);
    }
  }

  const assignment: AssessmentCandidate = {
    id: `asgn_${randomUUID()}`,
    assessmentId: assessment.id,
    assessmentTitle: assessment.title,
    candidateId: candidate.id,
    candidateName: candidate.name,
    candidateEmail: candidate.email,
    secretCode: newAccessCode(),
    state: 'INVITED',
    scheduledAt: new Date().toISOString(),
    expiresAt: invitationExpiry(),
    ...(anyTime && { anyTime }),
  };
  db.assignments.set(assignment.id, assignment);
  candidate.assignment = assignment;
  candidate.status = 'INVITED';
  db.candidates.save(candidate.id);
  return assignment;
}

export const sessionFor = (assignment: AssessmentCandidate): ExamSession | undefined =>
  Array.from(db.examSessions.values()).find((s) => s.assignmentId === assignment.id);

// ---------------- One evaluation at a time ----------------
const evaluations = new Map<string, Promise<unknown>>();

/** Returns undefined, without running the work, when this session is already evaluating something. */
export function evaluateExclusively<T>(session: ExamSession, work: () => Promise<T>): Promise<T> | undefined {
  if (evaluations.has(session.id)) return undefined;
  const running = work().finally(() => evaluations.delete(session.id));
  evaluations.set(session.id, running);
  return running;
}

/** Waits for code sent before the exam ended, so that it still counts. */
export const pendingEvaluation = (session: ExamSession): Promise<unknown> =>
  (evaluations.get(session.id) ?? Promise.resolve()).catch(() => {});

// ---------------- Time and state ----------------
const timeIsUp = (session: ExamSession) => Boolean(session.expiresAt) && Date.now() >= Date.parse(session.expiresAt!);

export const isRunning = (session: ExamSession) => session.state === 'IN_PROGRESS' && !timeIsUp(session);

/** Ends the exam if its time has passed, whether or not the candidate's browser is still open. */
export function finishIfExpired(session: ExamSession) {
  if (session.state === 'IN_PROGRESS' && timeIsUp(session)) endInBackground(session);
}

const endInBackground = (session: ExamSession) =>
  void endExam(session).catch((err) => console.error(`Could not finish exam ${session.id}:`, err));

/**
 * Ends every one of these exams that is still running, with the answers saved so far. Returns those it ended. Grading
 * goes on in the background, because it can take minutes when hundreds end together.
 */
export function stopExams(sessions: ExamSession[]): ExamSession[] {
  sessions.forEach(finishIfExpired);
  const running = sessions.filter(isRunning);
  for (const session of running) {
    session.endedByStaff = true;
    endInBackground(session);
  }
  return running;
}

export const startExpiryCheck = () =>
  setInterval(() => {
    for (const session of db.examSessions.values()) {
      finishIfExpired(session);
      if (session.state === 'EVALUATING') endInBackground(session);
    }
    // Also saves work that no request was waiting for.
    db.save().catch((err) => console.error('Changes could not be saved yet:', err.message));
  }, EXPIRY_CHECK_MS).unref();

// ---------------- Scoring ----------------
export async function scoreAnswer(
  session: ExamSession,
  question: Question,
  language: Parameters<typeof CodeSandbox.evaluate>[0],
  sourceCode: string,
): Promise<{ submission: Submission; evalResult: CodeExecutionResponse }> {
  const evalResult = await CodeSandbox.evaluate(language, sourceCode, question.testCases);
  const passedRatio = evalResult.totalCount > 0 ? evalResult.passedCount / evalResult.totalCount : 0;
  return {
    evalResult,
    submission: {
      id: `sub_${randomUUID()}`,
      sessionId: session.id,
      questionId: question.id,
      language,
      sourceCode,
      status: evalResult.allPassed ? 'ACCEPTED' : 'WRONG_ANSWER',
      score: Math.round(passedRatio * question.marks),
      executionMs: evalResult.executionMs,
      memoryMb: evalResult.memoryMb ?? 0,
      testCaseResults: evalResult.testCaseResults,
      createdAt: new Date().toISOString(),
    },
  };
}

const sumScores = (submissions: Submission[]) => submissions.reduce((acc, sub) => acc + sub.score, 0);

export function saveSubmission(session: ExamSession, submission: Submission) {
  session.submissions[submission.questionId] = submission;
  session.totalScore = sumScores(Object.values(session.submissions));
  db.examSessions.save(session.id);
}

/**
 * Saves the chosen options in place of the earlier ones. All correct options and no others give the marks.
 * The explanation never changes the marks. Leaving it out keeps the earlier one.
 */
export function saveChoice(session: ExamSession, question: Question, optionIds: string[], explanation?: string) {
  if (!optionIds.length) {
    delete session.submissions[question.id];
    session.totalScore = sumScores(Object.values(session.submissions));
    db.examSessions.save(session.id);
    return;
  }
  const correct = question.correctOptionIds ?? [];
  const right = correct.length === optionIds.length && correct.every((id) => optionIds.includes(id));
  saveSubmission(session, {
    id: `sub_${randomUUID()}`,
    sessionId: session.id,
    questionId: question.id,
    language: '',
    sourceCode: '',
    selectedOptionIds: optionIds,
    answerExplanation: (explanation ?? session.submissions[question.id]?.answerExplanation) || undefined,
    status: right ? 'ACCEPTED' : 'WRONG_ANSWER',
    score: right ? question.marks : 0,
    executionMs: 0,
    memoryMb: 0,
    testCaseResults: [],
    createdAt: new Date().toISOString(),
  });
}

/** Saves a written answer in place of the earlier one. It has no score until staff mark it. */
export function saveWrittenAnswer(session: ExamSession, question: Question, text: string) {
  if (!text.trim()) {
    delete session.submissions[question.id];
    db.examSessions.save(session.id);
    return;
  }
  saveSubmission(session, {
    id: `sub_${randomUUID()}`,
    sessionId: session.id,
    questionId: question.id,
    language: '',
    sourceCode: '',
    writtenAnswer: text,
    status: 'PENDING',
    score: 0,
    executionMs: 0,
    memoryMb: 0,
    testCaseResults: [],
    createdAt: new Date().toISOString(),
  });
}

// ---------------- Results ----------------
/** The report of the latest attempt at each test, for each candidate of a company, in the order they finished. */
export function latestReports(companyId: string): CandidateReport[] {
  const latest = new Map<string, CandidateReport>();
  for (const report of db.candidateReports.values()) {
    if (report.candidate.companyId !== companyId) continue;
    const key = `${report.candidate.id} ${report.assessment.id}`;
    latest.delete(key);
    latest.set(key, report);
  }
  return [...latest.values()];
}

/** The report of one attempt, or of the exam that this candidate finished last. */
export const reportOf = (candidate: Candidate, assignmentId?: string): CandidateReport | undefined =>
  Array.from(db.candidateReports.values())
    .filter((r) => r.candidate === candidate && (assignmentId === undefined || r.assignment.id === assignmentId))
    .at(-1);

function resultOf(session: ExamSession, assessment: Assessment) {
  const maxScore = session.maxScore ?? 0;
  const finalScore = session.totalScore ?? 0;
  const percentage = maxScore ? Math.round((finalScore / maxScore) * 100) : 0;
  const toMark = Object.values(session.submissions).filter((s) => s.writtenAnswer !== undefined && !s.markedBy).length;
  return { finalScore, maxScore, percentage, passed: percentage >= assessment.passingScore, toMark };
}

/** What the evaluator suggests until a person decides. It suggests nothing while the score can still change. */
function suggestionFor({ passed, integrityRisk, toMark }: CandidateReport['summary']) {
  if (toMark) {
    return { status: 'PENDING' as const, notes: 'Written answers still need marks. The score is not final.' };
  }
  return {
    status: passed && integrityRisk !== 'HIGH' ? ('SHORTLISTED' as const) : ('PENDING' as const),
    notes: passed ? 'Automated benchmark passed. Ready for HR manager interview schedule.' : 'Scored below passing threshold.',
  };
}

/** Gives a written answer its marks, which can be changed later, and brings the report up to date. */
export function markWrittenAnswer(report: CandidateReport, submission: Submission, question: Question, score: number, markedBy: string) {
  const { session, assignment, decision } = report;
  saveSubmission(session, {
    ...submission,
    score,
    markedBy,
    status: score === question.marks ? 'ACCEPTED' : 'WRONG_ANSWER',
  });

  const before = suggestionFor(report.summary);
  Object.assign(report.summary, resultOf(session, report.assessment));
  if (decision?.updatedBy === AUTO_EVALUATOR) {
    const { status, notes } = suggestionFor(report.summary);
    decision.status = status;
    // Staff can write notes without deciding. Those stay.
    if (decision.notes === before.notes) decision.notes = notes;
  }
  db.candidateReports.save(assignment.id);

  assignment.totalScore = session.totalScore;
  assignment.toMark = report.summary.toMark;
  db.assignments.save(assignment.id);
}

// ---------------- Ending an exam ----------------
const ending = new Map<string, Promise<void>>();

/**
 * Ends the exam. Nothing can be changed from this moment. Saved code that was never submitted is graded
 * before the report is made. Calling it again waits for, or retries, the same ending.
 */
export function endExam(session: ExamSession): Promise<void> {
  const underWay = ending.get(session.id);
  if (underWay) return underWay;
  if (session.state === 'IN_PROGRESS') {
    session.submittedAt = new Date(Math.min(Date.now(), Date.parse(session.expiresAt!))).toISOString();
    session.state = 'EVALUATING';
    db.examSessions.save(session.id);
  }
  if (session.state !== 'EVALUATING') return Promise.resolve();
  const work = gradeDraftsAndFinish(session).finally(() => ending.delete(session.id));
  ending.set(session.id, work);
  return work;
}

/** Saved code worth grading: changed from the blank starter and not already submitted. */
function ungradedDrafts(session: ExamSession): Question[] {
  return db.assessments.get(session.assessmentId)!.questions.filter((question) => {
    const draft = session.drafts?.[question.id];
    if (!draft?.sourceCode.trim()) return false;
    const starter = isSupportedLanguage(draft.language) ? starterCodeOf(question)[draft.language] : undefined;
    const submitted = session.submissions[question.id];
    return (
      draft.sourceCode.trim() !== starter?.trim() &&
      !(submitted?.language === draft.language && submitted.sourceCode === draft.sourceCode)
    );
  });
}

async function gradeDraftsAndFinish(session: ExamSession) {
  await pendingEvaluation(session);
  for (const question of ungradedDrafts(session)) {
    const { language, sourceCode } = session.drafts![question.id];
    if (!isSupportedLanguage(language)) continue;
    try {
      const { submission } = await scoreAnswer(session, question, language, sourceCode);
      const earlier = session.submissions[question.id];
      // Unfinished edits must not cost the candidate an answer that already scored better.
      if (!earlier || submission.score > earlier.score) saveSubmission(session, { ...submission, autoSubmitted: true });
      delete session.drafts![question.id];
      db.examSessions.save(session.id);
    } catch (err) {
      if (!(err instanceof RunnerUnavailableError)) throw err;
      // The regular check tries again. After the limit, the report says what was not graded.
      if (Date.now() < Date.parse(session.submittedAt!) + GRADING_RETRY_MS) return;
      break;
    }
  }
  // HR may have cancelled this attempt in the meantime.
  if (session.state === 'EVALUATING') finishExam(session);
}

function finishExam(session: ExamSession) {
  const endedAt = session.submittedAt!;
  const ungraded = ungradedDrafts(session).length;
  session.state = 'COMPLETED';
  closeMonitoring(session);

  const assessment = db.assessments.get(session.assessmentId)!;
  const candidate = db.candidates.get(session.candidateId)!;
  const assignment = db.assignments.get(session.assignmentId)!;
  const trustScore = session.proctoringSession.trustScore;
  const violations = session.proctoringSession.events.length;

  candidate.status = 'COMPLETED';
  assignment.state = 'COMPLETED';
  const result = resultOf(session, assessment);
  const { finalScore, maxScore, percentage, toMark } = result;
  assignment.totalScore = session.totalScore;
  assignment.toMark = toMark;
  assignment.integrityScore = trustScore;
  db.examSessions.save(session.id);
  db.candidates.save(candidate.id);
  db.assignments.save(assignment.id);

  // A clean record means little if the candidate was not being monitored.
  const coverage = session.proctoringSession.monitoring.coveragePercent!;
  const integrityRisk =
    trustScore < 60 || coverage < 50 || session.proctoringSession.endedByStrikes
      ? 'HIGH'
      : trustScore < 80 || coverage < 90
        ? 'MEDIUM'
        : 'LOW';

  const summary: CandidateReport['summary'] = {
    ...result,
    timeSpentMinutes: Math.max(1, Math.round((Date.parse(endedAt) - Date.parse(session.startedAt!)) / 60_000)),
    integrityScore: trustScore,
    integrityRisk,
    submissionsCount: Object.keys(session.submissions).length,
    totalViolations: violations,
  };
  const suggestion = suggestionFor(summary);
  const report: CandidateReport = {
    candidate,
    job: candidate.jobId ? db.jobs.get(candidate.jobId) : undefined,
    assessment,
    assignment,
    session,
    summary,
    decision: {
      status: suggestion.status,
      notes: ungraded
        ? `The code runner was unavailable, so the last saved code for ${ungraded} question(s) was not graded. The score may be too low.`
        : suggestion.notes,
      updatedBy: AUTO_EVALUATOR,
      updatedAt: endedAt,
    },
  };
  db.candidateReports.set(assignment.id, report);

  db.addAuditLog({
    companyId: candidate.companyId,
    userName: candidate.name,
    action: 'EXAM_SUBMITTED',
    entityType: 'ExamSession',
    entityId: session.id,
    details: `${session.endedByStaff ? 'Exam stopped by staff' : 'Submitted exam'} with score ${finalScore}/${maxScore} (${percentage}%)${toMark ? `, ${toMark} written answers to mark` : ''}, Trust score: ${trustScore}%`,
    createdAt: endedAt,
  });

  const company = db.companies.get(candidate.companyId);
  if (company) {
    sendEmail(
      { companyId: company.id, entityType: 'Candidate', entityId: candidate.id, email: company.email },
      emails.scoreDigest({
        candidateName: candidate.name,
        companyName: company.name,
        assessmentTitle: assessment.title,
        score: finalScore,
        maxScore,
        toMark,
        trustScore,
        violationsCount: violations,
      }),
    );
  }
}

// ---------------- What a candidate may see ----------------
// For hidden tests that is only whether each one passed: no input, answer, output or error text.
const hideTest = (result: TestCaseResult): TestCaseResult =>
  result.hidden
    ? {
        testCaseId: result.testCaseId,
        input: '',
        expectedOutput: '',
        actualOutput: '',
        passed: result.passed,
        hidden: true,
        executionMs: 0,
      }
    : result;

const isChoice = (submission: Submission) => submission.selectedOptionIds !== undefined;
const isWrittenAnswer = (submission: Submission) => submission.writtenAnswer !== undefined;

export const candidateSubmission = (submission: Submission): Submission => ({
  ...submission,
  // A score for a choice would let the candidate try each option until one is right.
  // Who marked a written answer, and with what, is for the hiring team.
  ...((isChoice(submission) || isWrittenAnswer(submission)) && { status: 'PENDING' as const, score: 0, markedBy: undefined }),
  testCaseResults: submission.testCaseResults?.map(hideTest),
});

/** Until the exam is over, the total leaves out multiple choice, because it would show which choices are right. */
export const candidateTotal = (session: ExamSession): number | undefined =>
  session.state === 'COMPLETED' || session.totalScore === undefined
    ? session.totalScore
    : sumScores(Object.values(session.submissions).filter((sub) => !isChoice(sub)));

export const candidateResult = (result: CodeExecutionResponse): CodeExecutionResponse => ({
  ...result,
  stdout: result.testCaseResults
    .map((r, i) => `Test Case #${i + 1}: ${r.passed ? 'PASSED' : 'FAILED'}${r.error && !r.hidden ? ` (${r.error})` : ''}`)
    .join('\n'),
  testCaseResults: result.testCaseResults.map(hideTest),
});

export const candidateSession = (session: ExamSession): ExamSession => ({
  ...session,
  serverTime: new Date().toISOString(),
  totalScore: candidateTotal(session),
  submissions: Object.fromEntries(
    Object.entries(session.submissions).map(([id, submission]) => [id, candidateSubmission(submission)]),
  ),
  proctoringSession: {
    ...session.proctoringSession,
    events: session.proctoringSession.events.map(({ evidenceUrl: _evidence, ...event }) => event),
  },
});

export const candidateAssessment = (assessment: Assessment): Assessment => ({
  ...assessment,
  questions: assessment.questions.map((question, i) => {
    const { correctOptionIds: _correct, explanation: _explanation, ...q } = question;
    return {
      ...q,
      // The title of other questions is for staff, and can give the answer away.
      ...(typeOfQuestion(q) === 'CODING' ? { starterCode: starterCodeOf(question) } : { title: `Question ${i + 1}` }),
      testCases: q.testCases.filter((tc) => !tc.hidden),
    };
  }),
});
