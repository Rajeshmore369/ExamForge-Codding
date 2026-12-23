import { randomInt, randomUUID } from 'crypto';
import type {
  Assessment,
  AssessmentCandidate,
  Candidate,
  CandidateReport,
  CodeExecutionResponse,
  ExamSession,
  Submission,
  TestCaseResult,
} from '@platform/shared';
import { db } from './db';
import { EmailService } from './email';

const INVITATION_DAYS = 7;
const EXPIRY_CHECK_MS = 5000;

// ---------------- Invitations ----------------
// No 0/O or 1/I/L, because candidates may type the code by hand.
const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

function newAccessCode(): string {
  const group = () => Array.from({ length: 4 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
  return `CODE-${group()}-${group()}-${group()}`;
}

/** Gives the candidate a new attempt. Any earlier code stops working and an unfinished attempt is cancelled. */
export function issueAssignment(candidate: Candidate, assessment: Assessment): AssessmentCandidate & { secretCode: string } {
  const previous = candidate.assignment;
  if (previous) {
    if (previous.secretCode) db.assignments.delete(previous.secretCode);
    const session = sessionFor(previous);
    if (session && session.state !== 'COMPLETED') session.state = 'CANCELLED';
  }

  const now = Date.now();
  const assignment = {
    id: `asgn_${randomUUID()}`,
    assessmentId: assessment.id,
    assessmentTitle: assessment.title,
    candidateId: candidate.id,
    candidateName: candidate.name,
    candidateEmail: candidate.email,
    secretCode: newAccessCode(),
    state: 'INVITED' as const,
    scheduledAt: new Date(now).toISOString(),
    expiresAt: new Date(now + INVITATION_DAYS * 86_400_000).toISOString(),
  };
  db.assignments.set(assignment.secretCode, assignment);
  db.assignments.set(assignment.id, assignment);
  candidate.assignment = assignment;
  candidate.status = 'INVITED';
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

/** Submits the exam if its time has passed, whether or not the candidate's browser is still open. */
export function finishIfExpired(session: ExamSession) {
  if (session.state === 'IN_PROGRESS' && timeIsUp(session) && !evaluations.has(session.id)) finishExam(session);
}

setInterval(() => {
  for (const session of db.examSessions.values()) {
    try {
      finishIfExpired(session);
    } catch (err) {
      console.error(`Could not finish expired exam ${session.id}:`, err);
    }
  }
}, EXPIRY_CHECK_MS).unref();

export function finishExam(session: ExamSession) {
  const endedAt = new Date(Math.min(Date.now(), Date.parse(session.expiresAt!))).toISOString();
  session.state = 'COMPLETED';
  session.submittedAt = endedAt;
  session.proctoringSession.endedAt = endedAt;

  const assessment = db.assessments.get(session.assessmentId)!;
  const candidate = db.candidates.get(session.candidateId)!;
  const assignment = db.assignments.get(session.assignmentId)!;
  const trustScore = session.proctoringSession.trustScore;
  const violations = session.proctoringSession.events.length;

  candidate.status = 'COMPLETED';
  assignment.state = 'COMPLETED';
  assignment.totalScore = session.totalScore;
  assignment.integrityScore = trustScore;

  const maxScore = session.maxScore ?? 0;
  const finalScore = session.totalScore ?? 0;
  const percentage = maxScore ? Math.round((finalScore / maxScore) * 100) : 0;
  const passed = percentage >= assessment.passingScore;
  const integrityRisk = trustScore >= 80 ? 'LOW' : trustScore >= 60 ? 'MEDIUM' : 'HIGH';

  const report: CandidateReport = {
    candidate,
    job: candidate.jobId ? db.jobs.get(candidate.jobId) : undefined,
    assessment,
    assignment,
    session,
    summary: {
      finalScore,
      maxScore,
      percentage,
      passed,
      timeSpentMinutes: Math.max(1, Math.round((Date.parse(endedAt) - Date.parse(session.startedAt!)) / 60_000)),
      integrityScore: trustScore,
      integrityRisk,
      submissionsCount: Object.keys(session.submissions).length,
      totalViolations: violations,
    },
    decision: {
      status: passed && integrityRisk !== 'HIGH' ? 'SHORTLISTED' : 'PENDING',
      notes: passed
        ? 'Automated benchmark passed. Ready for HR manager interview schedule.'
        : 'Scored below passing threshold.',
      updatedBy: 'System Auto-Evaluator',
      updatedAt: endedAt,
    },
  };
  db.candidateReports.set(candidate.id, report);

  db.auditLogs.unshift({
    id: `aud_${randomUUID()}`,
    companyId: candidate.companyId,
    userName: candidate.name,
    action: 'EXAM_SUBMITTED',
    entityType: 'ExamSession',
    entityId: session.id,
    details: `Submitted exam with score ${finalScore}/${maxScore} (${percentage}%), Trust score: ${trustScore}%`,
    createdAt: endedAt,
  });

  EmailService.sendHrScoreDigest({
    hrEmail: db.companies.get(candidate.companyId)?.email ?? '',
    candidateName: candidate.name,
    score: finalScore,
    maxScore,
    trustScore,
    violationsCount: violations,
    reportUrl: 'http://localhost:3000',
  }).catch(console.error);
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

export const candidateSubmission = (submission: Submission): Submission => ({
  ...submission,
  testCaseResults: submission.testCaseResults?.map(hideTest),
});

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
  questions: assessment.questions.map((q) => ({ ...q, testCases: q.testCases.filter((tc) => !tc.hidden) })),
});
