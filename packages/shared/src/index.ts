export type UserRole = 'SUPER_ADMIN' | 'COMPANY_ADMIN' | 'HR_MANAGER' | 'RECRUITER';
export type CandidateStatus =
  | 'APPLIED'
  | 'SCREENING'
  | 'ELIGIBLE'
  | 'INVITED'
  | 'SCHEDULED'
  | 'IN_PROGRESS'
  | 'SUBMITTED'
  | 'COMPLETED'
  | 'SHORTLISTED'
  | 'HIRED'
  | 'REJECTED';

export type ExamState =
  | 'INVITED'
  | 'SCHEDULED'
  | 'AUTHENTICATING'
  | 'PRECHECK'
  | 'READY'
  | 'IN_PROGRESS'
  | 'SUBMITTED'
  | 'EVALUATING'
  | 'COMPLETED'
  | 'EXPIRED'
  | 'CANCELLED'
  | 'TECHNICAL_FAILURE';

export type ProctoringEventType =
  | 'NO_FACE'
  | 'MULTIPLE_FACES'
  | 'FACE_CHANGED'
  | 'CAMERA_DISABLED'
  | 'VOICE_DETECTED'
  | 'MULTIPLE_VOICES'
  | 'TAB_SWITCH'
  | 'WINDOW_BLUR'
  | 'FULLSCREEN_EXIT'
  | 'NETWORK_DISCONNECT'
  | 'COPY_PASTE_ATTEMPT'
  | 'DEVTOOLS_ATTEMPT';

export type Severity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

/** This many strikes end the exam. */
export const MAX_STRIKES = 5;

/**
 * What a candidate agrees to before the camera opens. Change the version with every change of the points, because the
 * version is saved as the record of what was agreed to.
 */
export const PROCTORING_CONSENT = {
  version: '2026-12-24',
  points: [
    'Your camera and microphone are on from now until you finish. Your own device checks them, and no video or sound is recorded.',
    'When something needs review, such as no face or a second face, one still picture from your camera is sent to the hiring team.',
    'Each picture is deleted 1 day after it is taken. The note of what happened stays in your exam report.',
  ],
  statement: 'I agree to the use of my camera and microphone, and to these pictures, for this exam.',
} as const;

export interface Company {
  id: string;
  name: string;
  email: string;
  website?: string;
  createdAt: string;
  updatedAt: string;
}

export interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  companyId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Job {
  id: string;
  title: string;
  department?: string;
  description?: string;
  requirements?: string[];
  passingScore?: number;
  companyId: string;
  createdAt: string;
  updatedAt: string;
}

export interface Candidate {
  id: string;
  name: string;
  email: string;
  phone?: string;
  status: CandidateStatus;
  companyId: string;
  jobId?: string;
  jobTitle?: string;
  resumeUrl?: string;
  createdAt: string;
  updatedAt: string;
  /** The latest invitation. Only its code works. */
  assignment?: AssessmentCandidate;
  /** The latest result of each test that this person finished, newest last. Set on the list of candidates only. */
  results?: TestResult[];
}

/** One finished test of a candidate, in short. */
export interface TestResult {
  /** The attempt, which names the report. */
  assignmentId: string;
  assessmentId: string;
  assessmentTitle: string;
  totalScore: number;
  integrityScore: number;
  toMark?: number; // Written answers that have no marks yet
}

/** The languages that candidates can write code in, with the names that people see. */
export const CODE_LANGUAGES = {
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  python: 'Python 3',
  java: 'Java',
  c: 'C',
  cpp: 'C++',
} as const;

export type CodeLanguage = keyof typeof CODE_LANGUAGES;

export type StarterCode = Record<CodeLanguage, string>;

export interface TestCase {
  id: string;
  questionId: string;
  input: string;
  expectedOutput: string;
  hidden: boolean;
  timeLimitMs: number;
  memoryLimitMb: number;
  explanation?: string;
}

/** Written answers are marked by staff. The other two are marked by the server. */
export type QuestionType = 'CODING' | 'MCQ' | 'WRITTEN';

export interface QuestionOption {
  id: string;
  text: string;
}

export interface Question {
  id: string;
  /** Questions made before multiple choice existed have no type. They are coding questions. */
  type?: QuestionType;
  title: string;
  description: string;
  inputFormat?: string;
  outputFormat?: string;
  constraints?: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  starterCode?: Partial<StarterCode>;
  testCases: TestCase[]; // Empty for multiple choice
  options?: QuestionOption[]; // Multiple choice only, like the next three
  multipleAnswers?: boolean; // More than one option is correct, and the candidate is told so
  correctOptionIds?: string[]; // Never sent to candidates
  explanation?: string; // For a written question, the model answer. Never sent to candidates
  order?: number;
  marks: number;
  createdAt: string;
}

/** The most characters a candidate can write to explain a multiple choice answer. */
export const MAX_ANSWER_EXPLANATION = 2000;

export const typeOfQuestion = (question: Pick<Question, 'type'>): QuestionType => question.type ?? 'CODING';
export const isMcq = (question: Pick<Question, 'type'>) => question.type === 'MCQ';
export const isWritten = (question: Pick<Question, 'type'>) => question.type === 'WRITTEN';

/** The most characters in a written answer. */
export const MAX_WRITTEN_ANSWER = 20_000;

interface NewQuestionBase {
  description: string;
  difficulty?: Question['difficulty'];
  marks?: number;
}

export interface NewCodingQuestion extends NewQuestionBase {
  type?: 'CODING';
  title: string;
  inputFormat?: string;
  outputFormat?: string;
  constraints?: string;
  starterCode?: Partial<StarterCode>;
  testCases: { input: string; expectedOutput: string; hidden: boolean }[];
}

export interface NewMcqQuestion extends NewQuestionBase {
  type: 'MCQ';
  title?: string; // Made from the question text when it is left out
  options: { text: string; correct: boolean }[];
  explanation?: string;
}

export interface NewWrittenQuestion extends NewQuestionBase {
  type: 'WRITTEN';
  title?: string; // Made from the question text when it is left out
  explanation?: string; // The model answer
}

/** What staff send to add a question. The server gives the ids. */
export type NewQuestion = NewCodingQuestion | NewMcqQuestion | NewWrittenQuestion;

/** Questions that a company imported have its id. The ready-made ones have none and are there for everyone. */
export type BankQuestion = NewQuestion & { id: string; title: string; topic: string; companyId?: string };

/** A question paper that staff import into their question bank. This is also the format of the file. */
export interface QuestionImport {
  topic: string;
  questions: NewQuestion[];
}

/** A ready-made test: a set of questions from the bank. */
export interface TestTemplate {
  id: string;
  title: string;
  description: string;
  durationMinutes: number;
  questionIds: string[];
}

export interface QuestionBank {
  questions: BankQuestion[];
  templates: TestTemplate[];
}

/** When a test can be started. A student who starts at the last moment still gets the full time limit. */
export interface ExamSchedule {
  opensAt: string;
  lastStartAt: string;
  /** The time zone of the person who set it, for example Asia/Kolkata. Emails show the times in it. */
  timeZone: string;
}

export interface NewAssessment {
  title: string;
  description?: string;
  durationMinutes: number;
  passingScore: number;
  jobId?: string;
  questionBankIds: string[];
  phonesAllowed: boolean;
  schedule?: ExamSchedule | null;
}

export interface Assessment {
  id: string;
  title: string;
  description?: string;
  durationMinutes: number;
  passingScore: number;
  companyId: string;
  jobId?: string;
  jobTitle?: string;
  questions: Question[];
  rules?: string[];
  /** Whether candidates can take the test on a phone or a tablet. Only false stops them. */
  phonesAllowed?: boolean;
  /** Without one, a candidate can start at any time while the code works. */
  schedule?: ExamSchedule;
  /** When staff stopped the test. Codes given before this moment cannot start it until staff open it again. */
  stoppedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AssessmentCandidate {
  id: string;
  assessmentId: string;
  candidateId: string;
  candidateName?: string;
  candidateEmail?: string;
  assessmentTitle?: string;
  secretCode: string;
  secretCodeHash?: string;
  state: ExamState;
  scheduledAt?: string;
  /** Counts only while no schedule applies. See scheduleFor. */
  expiresAt?: string;
  /** A new attempt given after the test had opened. The schedule of the test does not hold it back. */
  anyTime?: boolean;
  sessionId?: string;
  totalScore?: number;
  integrityScore?: number;
  toMark?: number; // Written answers that have no marks yet
  /** What happened to the last email with this code. SENT means that the email provider accepted it. */
  invitation?: {
    state: 'SENDING' | 'SENT' | 'NOT_SENT';
    problem?: string;
    at: string;
    /** The schedule that the email told the candidate. */
    schedule?: ExamSchedule;
  };
}

/** The schedule that this candidate has to keep to, if any. */
export const scheduleFor = (assignment: AssessmentCandidate, assessment: Assessment): ExamSchedule | undefined =>
  assignment.anyTime ? undefined : assessment.schedule;

/** Whether staff stopped the test after giving this code. A new attempt that they grant afterwards can be started. */
export const isStoppedFor = (assignment: AssessmentCandidate, { stoppedAt }: Assessment): boolean =>
  Boolean(stoppedAt) && (assignment.scheduledAt ?? '') <= stoppedAt!;

/**
 * Why a candidate cannot be invited to a test now, if there is a reason. A new invitation replaces the code before it,
 * so nobody is invited while an exam is running, and nobody gets the same test twice by mistake.
 */
export function whyNotInvite(
  { status, assignment }: Pick<Candidate, 'status' | 'assignment'>,
  finishedAssessmentIds: string[],
  assessmentId: string,
): 'TAKING_EXAM' | 'FINISHED_IT' | 'ALREADY_INVITED' | undefined {
  if (assignment?.state === 'IN_PROGRESS') return 'TAKING_EXAM';
  if (finishedAssessmentIds.includes(assessmentId)) return 'FINISHED_IT';
  return status === 'INVITED' && assignment?.assessmentId === assessmentId ? 'ALREADY_INVITED' : undefined;
}

/** For example "Tuesday, 5 January 2027 at 10:00 am IST". Without a time zone, in that of the reader. */
export const formatExamTime = (time: string, timeZone?: string): string =>
  new Intl.DateTimeFormat('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
    timeZone,
  }).format(new Date(time));

export interface TestCaseResult {
  testCaseId: string;
  input: string;
  expectedOutput: string;
  actualOutput: string;
  passed: boolean;
  hidden: boolean;
  executionMs: number;
  memoryMb?: number;
  error?: string;
}

export interface CodeExecutionRequest {
  language: string;
  sourceCode: string;
  input?: string;
  testCases?: TestCase[];
}

export interface CodeExecutionResponse {
  stdout: string;
  stderr?: string;
  executionMs: number;
  memoryMb?: number;
  testCaseResults: TestCaseResult[];
  allPassed: boolean;
  passedCount: number;
  totalCount: number;
}

export interface Submission {
  id: string;
  sessionId: string;
  questionId: string;
  language: string; // Empty for multiple choice and written answers, like sourceCode
  sourceCode: string;
  selectedOptionIds?: string[]; // Set for multiple choice only
  writtenAnswer?: string; // Set for written questions only
  markedBy?: string; // The person who gave the marks for a written answer. Missing until then.
  answerExplanation?: string; // Why the candidate chose these options, in their own words. It gives no marks.
  status: 'PENDING' | 'ACCEPTED' | 'WRONG_ANSWER' | 'TIME_LIMIT_EXCEEDED' | 'RUNTIME_ERROR';
  score: number;
  executionMs: number;
  memoryMb: number;
  testCaseResults: TestCaseResult[];
  autoSubmitted?: boolean; // Saved code that was graded when the exam ended
  createdAt: string;
}

/** Code as last typed, kept so that it survives a reload and can be graded when the exam ends. */
export interface Draft {
  language: string;
  sourceCode: string;
  savedAt: string;
}

export interface ProctoringEvent {
  id: string;
  proctoringSessionId: string;
  type: ProctoringEventType;
  severity: Severity;
  evidenceUrl?: string;
  hasEvidence?: boolean; // A picture is stored and is sent with the report
  evidenceDeletedAt?: string; // There was a picture, and it was deleted because of its age
  metadata?: Record<string, unknown>;
  occurredAt: string;
}

export type MonitoringGapReason =
  | 'NO_SIGNAL'
  | 'CAMERA_OFF'
  | 'MICROPHONE_OFF'
  | 'FACE_CHECK_OFF'
  | 'AWAY_FROM_EXAM';

/** How much of the exam the browser was actually being monitored. */
export interface Monitoring {
  monitoredSeconds: number;
  coveragePercent?: number; // Set when the exam ends
  lastSignal?: { at: number; problem?: MonitoringGapReason };
  gaps: { from: string; to: string; reason: MonitoringGapReason }[];
}

export interface ProctoringSession {
  id: string;
  examSessionId: string;
  startedAt?: string;
  endedAt?: string;
  trustScore: number; // 0 - 100
  violationsCount: {
    tabSwitches: number;
    multipleFaces: number;
    noFace: number;
    audioAnomalies: number;
    windowBlurs: number;
    fullscreenExits: number;
    copyPastes: number;
    cameraInterruptions: number;
    devtoolsAttempts: number;
  };
  strikes: number;
  endedByStrikes?: boolean;
  monitoring: Monitoring;
  events: ProctoringEvent[];
}

export interface ExamSession {
  id: string;
  assignmentId: string;
  candidateId: string;
  candidateName: string;
  candidateEmail: string;
  assessmentId: string;
  assessmentTitle: string;
  durationMinutes: number;
  state: ExamState;
  hardwareChecks?: {
    camera: boolean;
    microphone: boolean;
    browser: boolean;
    networkLatencyMs: number;
    /** The browser said at least once that it was on a phone or a tablet. */
    phone?: boolean;
    verifiedAt: string;
  };
  /** The candidate's agreement to the camera, microphone and pictures. Exams from before this was asked have none. */
  consent?: { version: string; givenAt: string };
  startedAt?: string;
  expiresAt?: string;
  submittedAt?: string;
  /** Staff stopped this exam before the candidate finished or the time was up. */
  endedByStaff?: boolean;
  serverTime?: string; // Set on responses, so the browser can correct for its own clock
  submissions: Record<string, Submission>; // questionId -> Submission
  drafts?: Record<string, Draft>; // questionId -> Draft
  proctoringSession: ProctoringSession;
  totalScore?: number;
  maxScore?: number;
}

export interface CandidateReport {
  candidate: Candidate;
  job?: Job;
  assessment: Assessment;
  assignment: AssessmentCandidate;
  session: ExamSession;
  summary: {
    finalScore: number;
    maxScore: number;
    percentage: number;
    passed: boolean;
    timeSpentMinutes: number;
    integrityScore: number;
    integrityRisk: 'LOW' | 'MEDIUM' | 'HIGH';
    toMark?: number; // Written answers that have no marks yet, so the score can still go up
    submissionsCount: number;
    totalViolations: number;
  };
  decision?: {
    status: 'PENDING' | 'SHORTLISTED' | 'RE_EXAM_REQUESTED' | 'REJECTED';
    notes?: string;
    updatedBy?: string;
    updatedAt?: string;
  };
}

export interface AuditLog {
  id: string;
  companyId?: string;
  userId?: string;
  userName?: string;
  action: string;
  entityType: string;
  entityId?: string;
  details?: string;
  createdAt: string;
}
