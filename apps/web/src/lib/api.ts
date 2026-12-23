import {
  Company,
  User,
  Job,
  Candidate,
  Assessment,
  Question,
  ExamSession,
  Submission,
  CandidateReport,
  AuditLog,
  CodeExecutionResponse,
  ProctoringEventType,
  Severity,
} from '@platform/shared';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

export interface StaffSession {
  user: User;
  company: Company;
  demoResetEnabled: boolean;
}

/** Fired when a staff request is refused because the session has ended. */
export const SIGNED_OUT_EVENT = 'staff-signed-out';
const CANDIDATE_OR_AUTH_PATH = /^\/(auth|exam|proctoring)\//;

async function request<T>(endpoint: string, options?: RequestInit): Promise<T> {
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
      throw new Error(errJson?.error?.message || `API error (${res.status}): ${res.statusText}`);
    }

    const json = await res.json();
    return json.data !== undefined ? json.data : json;
  } catch (err: unknown) {
    console.warn(`[API Client Warning] Failed fetching ${endpoint}:`, err);
    throw err;
  }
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
    request<{ count: number; data: Candidate[] }>('/candidates/import', {
      method: 'POST',
      body: JSON.stringify({ candidates }),
    }),
  updateCandidate: (id: string, data: Partial<Candidate>) =>
    request<Candidate>(`/candidates/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),

  // Assessments
  getAssessments: () => request<Assessment[]>('/assessments'),
  getAssessment: (id: string) => request<Assessment>(`/assessments/${id}`),
  createAssessment: (data: Partial<Assessment>) =>
    request<Assessment>('/assessments', { method: 'POST', body: JSON.stringify(data) }),
  deleteAssessment: (id: string) =>
    request<{ success: boolean }>(`/assessments/${id}`, { method: 'DELETE' }),
  addQuestion: (assessmentId: string, question: Partial<Question>) =>
    request<Question>(`/assessments/${assessmentId}/questions`, {
      method: 'POST',
      body: JSON.stringify(question),
    }),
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

  // Candidate Exam
  authenticateExam: (secretCode: string) =>
    request<{
      session: ExamSession;
      assessment: Assessment;
      candidate: Candidate;
    }>('/exam/authenticate', {
      method: 'POST',
      body: JSON.stringify({ secretCode }),
    }),

  submitPreCheck: (data: {
    sessionId: string;
    camera: boolean;
    microphone: boolean;
    browser: boolean;
    latency: number;
  }) =>
    request<ExamSession>('/exam/precheck', {
      method: 'POST',
      body: JSON.stringify(data),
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

  submitCompleteExam: (sessionId: string) =>
    request<{ session: ExamSession; report: CandidateReport }>(`/exam/${sessionId}/submit`, {
      method: 'POST',
    }),

  // Proctoring
  emitProctoringEvent: (data: {
    sessionId: string;
    type: ProctoringEventType;
    severity: Severity;
    evidenceBase64?: string;
    evidenceUrl?: string;
    metadata?: Record<string, unknown>;
  }) =>
    request<{
      event: any;
      trustScore: number;
      violationsCount: any;
    }>(`/proctoring/${data.sessionId}/events`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  getProctoringTimeline: (sessionId: string) =>
    request<any>(`/proctoring/${sessionId}/timeline`),

  // Reports & Audits
  getCandidateReport: (candidateId: string) =>
    request<CandidateReport>(`/reports/candidates/${candidateId}`),
  updateDecision: (candidateId: string, decision: { status: string; notes?: string }) =>
    request<any>(`/reports/candidates/${candidateId}/decision`, {
      method: 'POST',
      body: JSON.stringify(decision),
    }),
  getAuditLogs: () => request<AuditLog[]>('/audit-logs'),
  resetData: () => request<{ message: string; codes: Record<string, string> }>('/reset', { method: 'POST' }),
};
