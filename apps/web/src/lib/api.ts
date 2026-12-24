import {
  Company,
  User,
  Job,
  Candidate,
  Assessment,
  NewAssessment,
  NewQuestion,
  Question,
  BankQuestion,
  QuestionBank,
  QuestionImport,
  ExamSchedule,
  ExamSession,
  Submission,
  CandidateReport,
  AuditLog,
  CodeExecutionResponse,
  ExamState,
  ProctoringEventType,
} from '@platform/shared';
import { isTouchDevice } from './device';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

export interface StaffSession {
  user: User;
  company: Company;
  demoResetEnabled: boolean;
}

/** Fired when a staff request is refused because the session has ended. */
export const SIGNED_OUT_EVENT = 'staff-signed-out';
/** Fired when the server refuses an answer because the exam has ended, for example because staff stopped it. */
export const EXAM_OVER_EVENT = 'exam-over';
const CANDIDATE_OR_AUTH_PATH = /^\/(auth|exam|proctoring)\//;

/** The API answered, but refused the request. A lost connection gives another kind of error. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export interface ProctoringDetail {
  action?: 'COPY' | 'CUT' | 'PASTE' | 'DROP' | 'INSERT' | 'CAMERA' | 'MICROPHONE' | 'COVERED';
  count?: number;
}

export interface ProctoringStatus {
  state: ExamState;
  strikes: number;
  trustScore: number;
}

async function send(endpoint: string, options?: RequestInit): Promise<Response> {
  const url = `${API_BASE}${endpoint}`;
  try {
    const res = await fetch(url, {
      ...options,
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(options?.headers || {}),
      },
    });

    if (!res.ok) {
      if (res.status === 401 && !CANDIDATE_OR_AUTH_PATH.test(endpoint)) {
        window.dispatchEvent(new Event(SIGNED_OUT_EVENT));
      }
      const errJson = await res.json().catch(() => ({}));
      if (errJson?.error?.code === 'EXAM_OVER') window.dispatchEvent(new Event(EXAM_OVER_EVENT));
      throw new ApiError(
        errJson?.error?.message || `API error (${res.status}): ${res.statusText}`,
        res.status,
        errJson?.error?.code,
        errJson?.error?.details,
      );
    }

    return res;
  } catch (err: unknown) {
    console.warn(`[API Client Warning] Failed fetching ${endpoint}:`, err);
    throw err;
  }
}

async function request<T>(endpoint: string, options?: RequestInit): Promise<T> {
  const json = await (await send(endpoint, options)).json();
  return json.data !== undefined ? json.data : json;
}

export const api = {
  // Auth & Stats
  getMe: () => request<StaffSession>('/auth/me'),
  login: (email: string, password: string) =>
    request<StaffSession>('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
  registerCompany: (data: { companyName: string; adminName: string; adminEmail: string; password: string }) =>
    request<StaffSession>('/auth/register-company', { method: 'POST', body: JSON.stringify(data) }),
  logout: () => request<{ success: boolean }>('/auth/logout', { method: 'POST' }),
  getStats: () =>
    request<{
      totalCandidates: number;
      activeJobs: number;
      activeAssessments: number;
      completedExams: number;
      inProgressExams: number;
      invitedExams: number;
      averageScore: number;
      integrityAlertsCount: number;
      avgTrustScore: number;
    }>('/company/stats'),

  // Jobs
  getJobs: () => request<Job[]>('/jobs'),
  createJob: (data: Partial<Job>) =>
    request<Job>('/jobs', { method: 'POST', body: JSON.stringify(data) }),
  deleteJob: (id: string) => request<{ success: boolean }>(`/jobs/${id}`, { method: 'DELETE' }),

  // Candidates
  getCandidates: () => request<Candidate[]>('/candidates'),
  createCandidate: (data: Partial<Candidate>) =>
    request<Candidate>('/candidates', { method: 'POST', body: JSON.stringify(data) }),
  importCandidates: (candidates: Partial<Candidate>[]) =>
    request<{ created: Candidate[]; skipped: number }>('/candidates/import', {
      method: 'POST',
      body: JSON.stringify({ candidates }),
    }),
  updateCandidate: (id: string, data: Partial<Candidate>) =>
    request<Candidate>(`/candidates/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),

  // Assessments
  getAssessments: () => request<Assessment[]>('/assessments'),
  getAssessment: (id: string) => request<Assessment>(`/assessments/${id}`),
  getQuestionBank: () => request<QuestionBank>('/question-bank'),
  importQuestions: (data: QuestionImport) =>
    request<{ added: BankQuestion[]; skipped: number }>('/question-bank/import', { method: 'POST', body: JSON.stringify(data) }),
  deleteBankQuestions: (ids: string[]) =>
    request<{ deleted: number }>('/question-bank/delete', { method: 'POST', body: JSON.stringify({ ids }) }),
  createAssessment: (data: NewAssessment) =>
    request<Assessment>('/assessments', { method: 'POST', body: JSON.stringify(data) }),
  setPhonesAllowed: (id: string, phonesAllowed: boolean) =>
    request<Assessment>(`/assessments/${id}`, { method: 'PATCH', body: JSON.stringify({ phonesAllowed }) }),
  /** Null opens the test at any time. */
  setSchedule: (id: string, schedule: ExamSchedule | null) =>
    request<Assessment>(`/assessments/${id}`, { method: 'PATCH', body: JSON.stringify({ schedule }) }),
  /** Ends the exam for everyone who is taking this test, and lets nobody else start. */
  stopTest: (id: string) => request<{ assessment: Assessment; stopped: number }>(`/assessments/${id}/stop`, { method: 'POST' }),
  reopenTest: (id: string) => request<Assessment>(`/assessments/${id}/reopen`, { method: 'POST' }),
  stopExamOf: (candidateId: string) => request<{ stopped: number }>(`/candidates/${candidateId}/stop-exam`, { method: 'POST' }),
  deleteAssessment: (id: string) =>
    request<{ success: boolean }>(`/assessments/${id}`, { method: 'DELETE' }),
  addQuestion: (assessmentId: string, question: NewQuestion) =>
    request<Question>(`/assessments/${assessmentId}/questions`, {
      method: 'POST',
      body: JSON.stringify(question),
    }),
  addFromBank: (assessmentId: string, ids: string[]) =>
    request<Question[]>(`/assessments/${assessmentId}/questions/from-bank`, { method: 'POST', body: JSON.stringify({ ids }) }),
  removeQuestion: (assessmentId: string, questionId: string) =>
    request<{ success: boolean; remainingCount: number }>(
      `/assessments/${assessmentId}/questions/${questionId}`,
      { method: 'DELETE' },
    ),
  assignCandidates: (assessmentId: string, candidateIds: string[]) =>
    request<any[]>(`/assessments/${assessmentId}/assign`, {
      method: 'POST',
      body: JSON.stringify({ candidateIds }),
    }),
  sendInvitationsAgain: (candidateIds: string[]) =>
    request<{ sending: number; skipped: number }>('/candidates/send-again', { method: 'POST', body: JSON.stringify({ candidateIds }) }),

  // Candidate Exam
  authenticateExam: (secretCode: string) =>
    request<{
      session: ExamSession;
      assessment: Assessment;
      candidate: Candidate;
    }>('/exam/authenticate', {
      method: 'POST',
      body: JSON.stringify({ secretCode, phone: isTouchDevice() }),
    }),

  submitPreCheck: (data: {
    sessionId: string;
    camera: boolean;
    microphone: boolean;
    browser: boolean;
    latency: number;
    consent: string;
  }) =>
    request<ExamSession>('/exam/precheck', {
      method: 'POST',
      body: JSON.stringify({ ...data, phone: isTouchDevice() }),
    }),

  startExam: (sessionId: string) =>
    request<ExamSession>('/exam/start', {
      method: 'POST',
      body: JSON.stringify({ sessionId }),
    }),

  runCode: (data: {
    sessionId: string;
    questionId: string;
    language: string;
    sourceCode: string;
    customInput?: string;
  }) =>
    request<CodeExecutionResponse>(`/exam/${data.sessionId}/run-code`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  submitQuestionSolution: (data: {
    sessionId: string;
    questionId: string;
    language: string;
    sourceCode: string;
  }) =>
    request<{
      submission: Submission;
      evalResult: CodeExecutionResponse;
      totalScore: number;
    }>(`/exam/${data.sessionId}/submissions`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  // keepalive lets the request finish while the page closes. These requests are always small enough for it.
  saveChoice: (data: { sessionId: string; questionId: string; optionIds: string[]; explanation: string }) =>
    request<{ savedAt: string }>(`/exam/${data.sessionId}/choice`, { method: 'POST', body: JSON.stringify(data), keepalive: true }),

  saveWrittenAnswer: (data: { sessionId: string; questionId: string; text: string }) => {
    const body = JSON.stringify(data);
    return request<{ savedAt: string }>(`/exam/${data.sessionId}/written-answer`, {
      method: 'POST',
      body,
      keepalive: document.hidden && new Blob([body]).size < 60_000,
    });
  },

  saveDraft: (data: { sessionId: string; questionId: string; language: string; sourceCode: string }) => {
    const body = JSON.stringify(data);
    // keepalive lets the request finish while the page closes. Browsers allow it for small requests only.
    return request<{ savedAt: string }>(`/exam/${data.sessionId}/draft`, {
      method: 'POST',
      body,
      keepalive: document.hidden && new Blob([body]).size < 60_000,
    });
  },

  /** Round trip to the API in milliseconds: the middle of three tries. */
  measureLatency: async (): Promise<number> => {
    const times: number[] = [];
    for (let i = 0; i < 3; i++) {
      const start = performance.now();
      await fetch(API_BASE, { cache: 'no-store' });
      times.push(performance.now() - start);
    }
    return Math.round(times.sort((a, b) => a - b)[1]);
  },

  submitCompleteExam: (sessionId: string) =>
    request<{ session: ExamSession }>(`/exam/${sessionId}/submit`, {
      method: 'POST',
    }),

  // Proctoring
  emitProctoringEvent: (data: {
    sessionId: string;
    eventId: string;
    type: ProctoringEventType;
    evidenceBase64?: string;
    detail?: ProctoringDetail;
  }) =>
    request<ProctoringStatus>(`/proctoring/${data.sessionId}/events`, { method: 'POST', body: JSON.stringify(data) }),

  sendHeartbeat: (data: {
    sessionId: string;
    camera: boolean;
    microphone: boolean;
    faceCheck: boolean;
    focused: boolean;
  }) =>
    request<ProctoringStatus>(`/proctoring/${data.sessionId}/heartbeat`, { method: 'POST', body: JSON.stringify(data) }),

  getProctoringTimeline: (sessionId: string) =>
    request<any>(`/proctoring/${sessionId}/timeline`),

  // Reports & Audits
  getCandidateReport: (candidateId: string, assignmentId: string) =>
    request<CandidateReport>(`/reports/candidates/${candidateId}?assignmentId=${assignmentId}`),
  /** An Excel file with the reports of one test, or of all tests. */
  downloadReports: async (assessmentId?: string): Promise<Blob> => {
    const query = new URLSearchParams({ timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
    if (assessmentId) query.set('assessmentId', assessmentId);
    return (await send(`/reports/export?${query}`)).blob();
  },
  markAnswer: (candidateId: string, assignmentId: string, questionId: string, score: number) =>
    request<Pick<CandidateReport, 'summary' | 'decision'> & { submission: Submission }>(`/reports/candidates/${candidateId}/marks?assignmentId=${assignmentId}`, {
      method: 'POST',
      body: JSON.stringify({ questionId, score }),
    }),
  updateDecision: (candidateId: string, assignmentId: string, decision: { status?: string; notes?: string }) =>
    request<any>(`/reports/candidates/${candidateId}/decision?assignmentId=${assignmentId}`, {
      method: 'POST',
      body: JSON.stringify(decision),
    }),
  getAuditLogs: () => request<AuditLog[]>('/audit-logs'),
  resetData: () => request<{ message: string; codes: Record<string, string> }>('/reset', { method: 'POST' }),
};
