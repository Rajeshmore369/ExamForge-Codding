import { demoResetEnabled, webOrigin } from './env';
import { randomUUID } from 'crypto';
import express, { NextFunction, Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { z } from 'zod';
import { db } from './db';
import { CodeSandbox, isSupportedLanguage, RunnerUnavailableError } from './sandbox';
import { EmailService } from './email';
import {
  AttemptLimiter,
  endStaffSession,
  examSessionOf,
  requireExamSession,
  requireRole,
  requireStaff,
  requireTrustedOrigin,
  staffOf,
  startExamSession,
  startStaffSession,
} from './auth';
import { hashPassword, verifyPassword } from './password';
import {
  Candidate,
  Job,
  Assessment,
  Question,
  Submission,
  ProctoringEvent,
  CandidateStatus,
  ProctoringEventType,
  Severity,
  CandidateReport,
} from '@platform/shared';

const app = express();
app.use(helmet({ contentSecurityPolicy: false }));
app.use(
  cors({
    origin: webOrigin,
    credentials: true,
  }),
);
app.use(requireTrustedOrigin);
app.use(express.json({ limit: '25mb' }));

const MINUTE = 60_000;
const loginByAccount = new AttemptLimiter(10, 15 * MINUTE);
const loginByIp = new AttemptLimiter(50, 15 * MINUTE);
const registerByIp = new AttemptLimiter(10, 60 * MINUTE);
const examCodeByIp = new AttemptLimiter(20, 15 * MINUTE);

const managers = requireRole('COMPANY_ADMIN', 'HR_MANAGER');

const tooManyAttempts = (res: Response) =>
  res.status(429).json({ error: { code: 'TOO_MANY_ATTEMPTS', message: 'Too many attempts. Please try again later.' } });

const invalidInput = (res: Response, error: z.ZodError) =>
  res.status(400).json({
    error: { code: 'INVALID_INPUT', message: error.issues.map((i) => i.message).join('. ') },
  });

/** Returns the record only when it belongs to the signed-in user's company. */
function owned<T extends { companyId: string }>(res: Response, map: Map<string, T>, id: unknown): T | undefined {
  const record = typeof id === 'string' ? map.get(id) : undefined;
  return record?.companyId === staffOf(res).company.id ? record : undefined;
}

function ownedList<T extends { companyId: string }>(res: Response, map: Map<string, T>): T[] {
  return Array.from(map.values()).filter((record) => record.companyId === staffOf(res).company.id);
}

const getParam = (val: string | string[] | undefined): string => {
  if (Array.isArray(val)) return val[0] || '';
  return val ? String(val) : '';
};

// ----------------------------------------------------
// Health & Info
// ----------------------------------------------------
app.get('/health', (_req, res) =>
  res.json({ status: 'ok', service: 'api', version: '0.1.0', timestamp: new Date().toISOString() }),
);

app.get('/api/v1', (_req, res) =>
  res.json({
    service: 'Recruitment Coding Assessment & AI Proctoring Platform API',
    version: '0.1.0',
    status: 'ready',
    endpoints: {
      auth: '/api/v1/auth/*',
      company: '/api/v1/company/*',
      jobs: '/api/v1/jobs',
      candidates: '/api/v1/candidates',
      assessments: '/api/v1/assessments',
      exam: '/api/v1/exam/*',
      proctoring: '/api/v1/proctoring/*',
      reports: '/api/v1/reports/*',
    },
  }),
);

// ----------------------------------------------------
// Auth Routes
// ----------------------------------------------------
const loginSchema = z.object({
  email: z.string().trim().toLowerCase().max(254),
  password: z.string().min(1).max(200),
});

app.post('/api/v1/auth/login', async (req: Request, res: Response) => {
  const input = loginSchema.safeParse(req.body);
  if (!input.success) {
    return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Email and password are required' } });
  }
  const { email, password } = input.data;
  const ip = req.ip ?? 'unknown';
  const accountKey = `${ip}|${email}`;
  if (!loginByIp.take(ip) || !loginByAccount.take(accountKey)) return tooManyAttempts(res);

  const user = Array.from(db.users.values()).find((u) => u.email.toLowerCase() === email);
  const valid = await verifyPassword(password, user && db.passwordHashes.get(user.id));
  const company = db.companies.get(user?.companyId ?? '');
  if (!valid || !user || !company) {
    return res.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Incorrect email or password' } });
  }

  loginByIp.release(ip);
  loginByAccount.release(accountKey);
  startStaffSession(req, res, user.id);
  res.json({ data: { user, company, demoResetEnabled } });
});

const registerSchema = z.object({
  companyName: z.string().trim().min(1, 'Company name is required').max(200),
  companyEmail: z.string().trim().toLowerCase().pipe(z.email('A valid company email is required')).optional(),
  adminName: z.string().trim().min(1, 'Your name is required').max(200),
  adminEmail: z.string().trim().toLowerCase().pipe(z.email('A valid email is required')),
  password: z.string().min(12, 'Password must be at least 12 characters').max(200),
});

app.post('/api/v1/auth/register-company', async (req: Request, res: Response) => {
  if (!registerByIp.take(req.ip ?? 'unknown')) return tooManyAttempts(res);
  const input = registerSchema.safeParse(req.body);
  if (!input.success) return invalidInput(res, input.error);
  const { companyName, companyEmail, adminName, adminEmail, password } = input.data;

  const passwordHash = await hashPassword(password);
  // Checked after the only await, so two simultaneous requests cannot both register the email.
  if (Array.from(db.users.values()).some((u) => u.email.toLowerCase() === adminEmail)) {
    return res.status(409).json({ error: { code: 'EMAIL_IN_USE', message: 'This email is already registered' } });
  }

  const now = new Date().toISOString();
  const company = {
    id: `comp_${randomUUID()}`,
    name: companyName,
    email: companyEmail ?? adminEmail,
    createdAt: now,
    updatedAt: now,
  };
  const user = {
    id: `usr_${randomUUID()}`,
    name: adminName,
    email: adminEmail,
    role: 'COMPANY_ADMIN' as const,
    companyId: company.id,
    createdAt: now,
    updatedAt: now,
  };
  db.companies.set(company.id, company);
  db.users.set(user.id, user);
  db.passwordHashes.set(user.id, passwordHash);

  startStaffSession(req, res, user.id);
  res.status(201).json({ data: { user, company, demoResetEnabled } });
});

app.post('/api/v1/auth/logout', (req: Request, res: Response) => {
  endStaffSession(req, res);
  res.json({ data: { success: true } });
});

app.get('/api/v1/auth/me', requireStaff, (_req: Request, res: Response) => {
  res.json({ data: { ...staffOf(res), demoResetEnabled } });
});

// Everything under these paths belongs to signed-in staff. Candidate exam routes are guarded separately.
app.use(
  [
    '/api/v1/company',
    '/api/v1/jobs',
    '/api/v1/candidates',
    '/api/v1/assessments',
    '/api/v1/reports',
    '/api/v1/audit-logs',
    '/api/v1/reset',
  ],
  requireStaff,
);

// ----------------------------------------------------
// Company Stats & Users
// ----------------------------------------------------
app.get('/api/v1/company/stats', (_req: Request, res: Response) => {
  const candidates = ownedList(res, db.candidates);
  const jobs = ownedList(res, db.jobs);
  const assessments = ownedList(res, db.assessments);
  const sessions = Array.from(db.examSessions.values()).filter((s) => owned(res, db.candidates, s.candidateId));

  const completed = candidates.filter((c) => c.status === 'COMPLETED').length;
  const inProgress = candidates.filter((c) => c.status === 'IN_PROGRESS').length;
  const invited = candidates.filter((c) => c.status === 'INVITED').length;

  const scores = sessions.map((s) => s.totalScore ?? 0);
  const avgScore = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 82;

  const trustScores = sessions.map((s) => s.proctoringSession?.trustScore ?? 100);
  const integrityAlerts = sessions.filter((s) => (s.proctoringSession?.trustScore ?? 100) < 70).length;

  res.json({
    data: {
      totalCandidates: candidates.length,
      activeJobs: jobs.length,
      activeAssessments: assessments.length,
      completedExams: completed,
      inProgressExams: inProgress,
      invitedExams: invited,
      averageScore: avgScore,
      integrityAlertsCount: integrityAlerts,
      avgTrustScore: trustScores.length ? Math.round(trustScores.reduce((a, b) => a + b, 0) / trustScores.length) : 92,
    },
  });
});

app.get('/api/v1/company/users', managers, (_req: Request, res: Response) => {
  res.json({ data: Array.from(db.users.values()).filter((u) => u.companyId === staffOf(res).company.id) });
});

// ----------------------------------------------------
// Jobs Management
// ----------------------------------------------------
app.get('/api/v1/jobs', (_req: Request, res: Response) => {
  const jobs = ownedList(res, db.jobs).map((job) => {
    const candidateCount = Array.from(db.candidates.values()).filter((c) => c.jobId === job.id).length;
    return { ...job, candidateCount };
  });
  res.json({ data: jobs });
});

app.post('/api/v1/jobs', (req: Request, res: Response) => {
  const { title, department, description, requirements, passingScore } = req.body;
  const now = new Date().toISOString();
  const newJob: Job = {
    id: `job_${randomUUID()}`,
    title: title || 'Software Engineer',
    department: department || 'Engineering',
    description: description || 'Responsible for full stack feature engineering.',
    requirements: Array.isArray(requirements) ? requirements : ['TypeScript', 'System Design'],
    passingScore: passingScore || 70,
    companyId: staffOf(res).company.id,
    createdAt: now,
    updatedAt: now,
  };
  db.jobs.set(newJob.id, newJob);

  db.auditLogs.unshift({
    id: `aud_${Date.now()}`,
    companyId: staffOf(res).company.id,
    userName: staffOf(res).user.name,
    action: 'CREATED_JOB',
    entityType: 'Job',
    entityId: newJob.id,
    details: `Created job posting: ${newJob.title}`,
    createdAt: now,
  });

  res.status(201).json({ data: newJob });
});

const jobPatchSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  department: z.string().max(200).optional(),
  description: z.string().max(20_000).optional(),
  requirements: z.array(z.string().max(500)).max(100).optional(),
  passingScore: z.number().min(0).max(100).optional(),
});

app.patch('/api/v1/jobs/:id', (req: Request, res: Response) => {
  const id = getParam(req.params.id);
  const job = owned(res, db.jobs, id);
  if (!job) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Job not found' } });
  const input = jobPatchSchema.safeParse(req.body);
  if (!input.success) return invalidInput(res, input.error);
  Object.assign(job, input.data, { updatedAt: new Date().toISOString() });
  res.json({ data: job });
});

app.delete('/api/v1/jobs/:id', managers, (req: Request, res: Response) => {
  const id = getParam(req.params.id);
  if (!owned(res, db.jobs, id)) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Job not found' } });
  }
  db.jobs.delete(id);
  res.json({ data: { success: true } });
});

// ----------------------------------------------------
// Candidate Management
// ----------------------------------------------------
app.get('/api/v1/candidates', (_req: Request, res: Response) => {
  const list = ownedList(res, db.candidates).map((c) => {
    const job = c.jobId ? db.jobs.get(c.jobId) : undefined;
    const assignment = Array.from(db.assignments.values()).find((a) => a.candidateId === c.id);
    return { ...c, jobTitle: job?.title ?? c.jobTitle, assignment };
  });
  res.json({ data: list });
});

app.post('/api/v1/candidates', (req: Request, res: Response) => {
  const { name, email, phone, jobId, status } = req.body;
  const now = new Date().toISOString();
  const id = `cand_${randomUUID()}`;
  const job = owned(res, db.jobs, jobId);

  const candidate: Candidate = {
    id,
    name: name || 'New Candidate',
    email: email || `candidate_${Date.now()}@example.com`,
    phone: phone || '+1 (555) 000-0000',
    status: (status as CandidateStatus) || 'APPLIED',
    companyId: staffOf(res).company.id,
    jobId: job?.id,
    jobTitle: job?.title,
    createdAt: now,
    updatedAt: now,
  };
  db.candidates.set(candidate.id, candidate);

  db.auditLogs.unshift({
    id: `aud_${Date.now()}`,
    companyId: staffOf(res).company.id,
    userName: staffOf(res).user.name,
    action: 'ADDED_CANDIDATE',
    entityType: 'Candidate',
    entityId: candidate.id,
    details: `Added candidate ${candidate.name} (${candidate.email})`,
    createdAt: now,
  });

  res.status(201).json({ data: candidate });
});

app.post('/api/v1/candidates/import', (req: Request, res: Response) => {
  const { candidates } = req.body;
  if (!Array.isArray(candidates)) {
    return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'candidates must be an array' } });
  }

  const now = new Date().toISOString();
  const created: Candidate[] = [];

  for (const item of candidates) {
    const id = `cand_${randomUUID()}`;
    const job = owned(res, db.jobs, item.jobId);
    const cand: Candidate = {
      id,
      name: item.name,
      email: item.email,
      phone: item.phone,
      status: 'APPLIED',
      companyId: staffOf(res).company.id,
      jobId: job?.id,
      jobTitle: job?.title,
      createdAt: now,
      updatedAt: now,
    };
    db.candidates.set(cand.id, cand);
    created.push(cand);
  }

  res.status(201).json({ data: created, count: created.length });
});

// Outcomes such as HIRED and REJECTED are set only through the decision route.
const candidatePatchSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  email: z.email().max(254).optional(),
  phone: z.string().max(50).optional(),
  status: z.enum(['APPLIED', 'SCREENING', 'ELIGIBLE']).optional(),
});

app.patch('/api/v1/candidates/:id', (req: Request, res: Response) => {
  const id = getParam(req.params.id);
  const cand = owned(res, db.candidates, id);
  if (!cand) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Candidate not found' } });
  const input = candidatePatchSchema.safeParse(req.body);
  if (!input.success) return invalidInput(res, input.error);
  Object.assign(cand, input.data, { updatedAt: new Date().toISOString() });
  res.json({ data: cand });
});

// ----------------------------------------------------
// Assessments & Authoring
// ----------------------------------------------------
app.get('/api/v1/assessments', (_req: Request, res: Response) => {
  res.json({ data: ownedList(res, db.assessments) });
});

app.get('/api/v1/assessments/:id', (req: Request, res: Response) => {
  const id = getParam(req.params.id);
  const asm = owned(res, db.assessments, id);
  if (!asm) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Assessment not found' } });
  res.json({ data: asm });
});

app.post('/api/v1/assessments', (req: Request, res: Response) => {
  const { title, description, durationMinutes, passingScore, jobId, questions } = req.body;
  const now = new Date().toISOString();
  const asmId = `asm_${randomUUID()}`;
  const job = owned(res, db.jobs, jobId);

  const assessment: Assessment = {
    id: asmId,
    title: title || 'Coding Assessment',
    description: description || 'Technical coding assessment',
    durationMinutes: Number(durationMinutes) || 60,
    passingScore: Number(passingScore) || 70,
    companyId: staffOf(res).company.id,
    jobId: job?.id,
    jobTitle: job?.title,
    questions: Array.isArray(questions) ? questions : ownedList(res, db.assessments).flatMap((a) => a.questions).slice(0, 2),
    rules: [
      'Webcam & microphone required',
      'Tab switching is recorded',
      'Copy-paste is disabled',
      'Auto-submits on timer expiration',
    ],
    createdAt: now,
    updatedAt: now,
  };
  db.assessments.set(assessment.id, assessment);

  db.auditLogs.unshift({
    id: `aud_${Date.now()}`,
    companyId: staffOf(res).company.id,
    userName: staffOf(res).user.name,
    action: 'CREATED_ASSESSMENT',
    entityType: 'Assessment',
    entityId: assessment.id,
    details: `Created assessment: ${assessment.title}`,
    createdAt: now,
  });

  res.status(201).json({ data: assessment });
});

app.post('/api/v1/assessments/:id/questions', (req: Request, res: Response) => {
  const asmId = getParam(req.params.id);
  const asm = owned(res, db.assessments, asmId);
  if (!asm) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Assessment not found' } });

  const { title, description, inputFormat, outputFormat, constraints, difficulty, marks, starterCode, testCases } = req.body;
  const now = new Date().toISOString();
  const qId = `q_${randomUUID()}`;

  const question: Question = {
    id: qId,
    title: title || 'Algorithm Challenge',
    description: description || 'Write an efficient algorithm.',
    inputFormat,
    outputFormat,
    constraints,
    difficulty: difficulty || 'Medium',
    marks: Number(marks) || 30,
    starterCode: starterCode || {
      javascript: `function solution(input) {\n  // your code\n  return input;\n}`,
      typescript: `function solution(input: any): any {\n  // your code\n  return input;\n}`,
      python: `def solution(input):\n    # your code\n    return input`,
    },
    testCases: Array.isArray(testCases) && testCases.length ? testCases : [
      {
        id: `tc_${qId}_1`,
        questionId: qId,
        input: '5',
        expectedOutput: '5',
        hidden: false,
        timeLimitMs: 2000,
        memoryLimitMb: 256,
      },
    ],
    order: asm.questions.length + 1,
    createdAt: now,
  };

  db.questions.set(question.id, question);
  asm.questions.push(question);

  res.status(201).json({ data: question });
});

app.delete('/api/v1/assessments/:id/questions/:questionId', (req: Request, res: Response) => {
  const asmId = getParam(req.params.id);
  const qId = getParam(req.params.questionId);
  const asm = owned(res, db.assessments, asmId);
  if (!asm) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Assessment not found' } });

  asm.questions = asm.questions.filter((q) => q.id !== qId);
  // The question may still be used elsewhere, including by another company.
  if (!Array.from(db.assessments.values()).some((a) => a.questions.some((q) => q.id === qId))) {
    db.questions.delete(qId);
  }

  db.auditLogs.unshift({
    id: `aud_${Date.now()}`,
    companyId: staffOf(res).company.id,
    userName: staffOf(res).user.name,
    action: 'REMOVED_QUESTION',
    entityType: 'Assessment',
    entityId: asm.id,
    details: `Removed question ${qId} from assessment: ${asm.title}`,
    createdAt: new Date().toISOString(),
  });

  res.json({ data: { success: true, remainingCount: asm.questions.length } });
});

// Assign candidate & generate secret code + Dispatch email
app.post('/api/v1/assessments/:id/assign', async (req: Request, res: Response) => {
  const asmId = getParam(req.params.id);
  const asm = owned(res, db.assessments, asmId);
  if (!asm) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Assessment not found' } });

  const { candidateIds } = req.body;
  const ids: string[] = Array.isArray(candidateIds) ? candidateIds : [];
  const assignments: any[] = [];

  for (const candId of ids) {
    const candidate = owned(res, db.candidates, candId);
    if (!candidate) continue;

    const secretCode = `CODE-${candidate.name.split(' ').map((n) => n[0]).join('').toUpperCase()}${Math.floor(10 + Math.random() * 90)}`;
    const assignment = {
      id: `asgn_${candId}`,
      assessmentId: asm.id,
      assessmentTitle: asm.title,
      candidateId: candidate.id,
      candidateName: candidate.name,
      candidateEmail: candidate.email,
      secretCode,
      state: 'INVITED' as const,
      scheduledAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 86400000 * 7).toISOString(),
    };

    db.assignments.set(secretCode, assignment);
    db.assignments.set(assignment.id, assignment);

    candidate.status = 'INVITED';
    candidate.assignment = assignment;
    assignments.push(assignment);

    // Dispatch real email notification via EmailService
    EmailService.sendExamInvitation({
      candidateName: candidate.name,
      candidateEmail: candidate.email,
      assessmentTitle: asm.title,
      durationMinutes: asm.durationMinutes,
      secretCode,
      examUrl: `http://localhost:3000`,
    }).catch(console.error);
  }

  db.auditLogs.unshift({
    id: `aud_${Date.now()}`,
    companyId: staffOf(res).company.id,
    userName: staffOf(res).user.name,
    action: 'ASSIGNED_ASSESSMENT',
    entityType: 'Assessment',
    entityId: asm.id,
    details: `Assigned assessment to ${assignments.length} candidates with secret codes dispatched via email`,
    createdAt: new Date().toISOString(),
  });

  res.json({ data: assignments });
});

// ----------------------------------------------------
// Candidate Exam Lifecycle
// ----------------------------------------------------

// Step 1: Candidate Authenticate with Secret Code & Email
app.post('/api/v1/exam/authenticate', (req: Request, res: Response) => {
  const { secretCode } = req.body ?? {};
  if (!secretCode || typeof secretCode !== 'string') {
    return res.status(400).json({ error: { code: 'MISSING_SECRET_CODE', message: 'Secret code is required' } });
  }

  const ip = req.ip ?? 'unknown';
  if (!examCodeByIp.take(ip)) return tooManyAttempts(res);
  const code = secretCode.trim().toUpperCase();
  const assignment = db.assignments.get(code);
  // Compared with the code itself because the map is also keyed by assignment ID.
  if (!assignment || assignment.secretCode !== code) {
    return res.status(404).json({ error: { code: 'INVALID_CODE', message: 'Secret exam code not found or expired.' } });
  }

  const assessment = db.assessments.get(assignment.assessmentId);
  const candidate = db.candidates.get(assignment.candidateId);

  if (!assessment || !candidate) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Assessment or candidate profile not found' } });
  }

  // Create or retrieve exam session
  let session = Array.from(db.examSessions.values()).find((s) => s.assignmentId === assignment.id);
  if (!session) {
    const sessionId = `sess_${assignment.candidateId}`;
    const procSession = {
      id: `proc_${assignment.candidateId}`,
      examSessionId: sessionId,
      trustScore: 100,
      violationsCount: {
        tabSwitches: 0,
        multipleFaces: 0,
        noFace: 0,
        audioAnomalies: 0,
        windowBlurs: 0,
        fullscreenExits: 0,
        copyPastes: 0,
      },
      events: [],
    };

    session = {
      id: sessionId,
      assignmentId: assignment.id,
      candidateId: candidate.id,
      candidateName: candidate.name,
      candidateEmail: candidate.email,
      assessmentId: assessment.id,
      assessmentTitle: assessment.title,
      durationMinutes: assessment.durationMinutes,
      state: 'AUTHENTICATING',
      submissions: {},
      proctoringSession: procSession,
      maxScore: assessment.questions.reduce((acc, q) => acc + q.marks, 0),
    };
    db.examSessions.set(session.id, session);
  }
  examCodeByIp.release(ip);
  startExamSession(req, res, session.id);

  res.json({
    data: {
      session,
      assessment: {
        ...assessment,
        questions: assessment.questions.map((q) => ({
          ...q,
          testCases: q.testCases.filter((tc) => !tc.hidden), // hide hidden test cases from client
        })),
      },
      candidate,
    },
  });
});

// Step 2: Pre-check submission (camera, mic, browser)
app.post('/api/v1/exam/precheck', requireExamSession, (req: Request, res: Response) => {
  const { camera, microphone, browser, latency } = req.body;
  const session = examSessionOf(res);

  session.hardwareChecks = {
    camera: Boolean(camera),
    microphone: Boolean(microphone),
    browser: Boolean(browser),
    networkLatencyMs: Number(latency) || 32,
    verifiedAt: new Date().toISOString(),
  };
  session.state = 'READY';

  res.json({ data: session });
});

// Step 3: Start Exam
app.post('/api/v1/exam/start', requireExamSession, (req: Request, res: Response) => {
  const session = examSessionOf(res);

  const now = new Date();
  session.state = 'IN_PROGRESS';
  session.startedAt = session.startedAt || now.toISOString();
  session.expiresAt = new Date(now.getTime() + session.durationMinutes * 60000).toISOString();
  session.proctoringSession.startedAt = session.startedAt;

  // Update candidate status
  const cand = db.candidates.get(session.candidateId);
  if (cand) cand.status = 'IN_PROGRESS';

  res.json({ data: session });
});

const MAX_SOURCE_LENGTH = 100_000;
const evaluating = new Set<string>();

/** Checks the submitted code and allows one evaluation at a time for each exam session. */
function requireRunnableCode(req: Request, res: Response, next: NextFunction) {
  const { language, sourceCode } = req.body ?? {};
  if (!isSupportedLanguage(language)) {
    return res.status(400).json({ error: { code: 'UNSUPPORTED_LANGUAGE', message: 'This language is not supported' } });
  }
  if (typeof sourceCode !== 'string' || sourceCode.length > MAX_SOURCE_LENGTH) {
    return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Source code is missing or too long' } });
  }
  const sessionId = examSessionOf(res).id;
  if (evaluating.has(sessionId)) {
    return res.status(429).json({ error: { code: 'ALREADY_RUNNING', message: 'Your previous run has not finished yet' } });
  }
  evaluating.add(sessionId);
  res.on('close', () => evaluating.delete(sessionId));
  next();
}

// Step 4: Run Code (Against public & sample test cases)
app.post('/api/v1/exam/:sessionId/run-code', requireExamSession, requireRunnableCode, async (req: Request, res: Response) => {
  const { questionId, language, sourceCode, customInput } = req.body;
  const question = db.assessments
    .get(examSessionOf(res).assessmentId)
    ?.questions.find((q) => q.id === questionId);

  let testCases = question ? question.testCases.filter((tc) => !tc.hidden) : [];
  if (customInput) {
    testCases = [
      {
        id: 'tc_custom',
        questionId: questionId || 'q_custom',
        input: customInput,
        expectedOutput: '',
        hidden: false,
        timeLimitMs: 2000,
        memoryLimitMb: 256,
      },
    ];
  }

  const result = await CodeSandbox.evaluate(language, sourceCode, testCases);
  res.json({ data: result });
});

// Step 5: Submit Question Solution (Evaluated against ALL test cases including hidden)
app.post('/api/v1/exam/:sessionId/submissions', requireExamSession, requireRunnableCode, async (req: Request, res: Response) => {
  const sessionId = getParam(req.params.sessionId);
  const { questionId, language, sourceCode } = req.body;
  const session = examSessionOf(res);

  const question = db.assessments
    .get(examSessionOf(res).assessmentId)
    ?.questions.find((q) => q.id === questionId);
  if (!question) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Question not found' } });
  }

  // Evaluate against all test cases
  const evalResult = await CodeSandbox.evaluate(language, sourceCode, question.testCases);

  const passedRatio = evalResult.totalCount > 0 ? evalResult.passedCount / evalResult.totalCount : 0;
  const score = Math.round(passedRatio * question.marks);
  const status = evalResult.allPassed ? 'ACCEPTED' : 'WRONG_ANSWER';

  const submission: Submission = {
    id: `sub_${sessionId}_${questionId}`,
    sessionId,
    questionId,
    language,
    sourceCode,
    status,
    score,
    executionMs: evalResult.executionMs,
    memoryMb: evalResult.memoryMb ?? 0,
    testCaseResults: evalResult.testCaseResults,
    createdAt: new Date().toISOString(),
  };

  session.submissions[questionId] = submission;

  // Re-calculate total score
  const totalScore = Object.values(session.submissions).reduce((acc, sub) => acc + sub.score, 0);
  session.totalScore = totalScore;

  res.json({
    data: {
      submission,
      evalResult,
      totalScore,
    },
  });
});

// Step 6: Finalize & Submit Complete Exam
app.post('/api/v1/exam/:sessionId/submit', requireExamSession, async (req: Request, res: Response) => {
  const session = examSessionOf(res);

  const now = new Date().toISOString();
  session.state = 'COMPLETED';
  session.submittedAt = now;
  session.proctoringSession.endedAt = now;

  const assessment = db.assessments.get(session.assessmentId);
  const candidate = db.candidates.get(session.candidateId);
  const job = candidate?.jobId ? db.jobs.get(candidate.jobId) : undefined;
  const assignment = db.assignments.get(`asgn_${session.candidateId}`);

  if (candidate) candidate.status = 'COMPLETED';
  if (assignment) {
    assignment.state = 'COMPLETED';
    assignment.totalScore = session.totalScore;
    assignment.integrityScore = session.proctoringSession.trustScore;
  }

  // Create Candidate Report
  const totalPossible = assessment?.questions.reduce((a, q) => a + q.marks, 0) || 100;
  const totalScore = session.totalScore || 0;
  const percentage = Math.round((totalScore / totalPossible) * 100);
  const passingScore = assessment?.passingScore || 70;
  const passed = percentage >= passingScore;

  const trustScore = session.proctoringSession.trustScore;
  const integrityRisk: 'LOW' | 'MEDIUM' | 'HIGH' = trustScore >= 80 ? 'LOW' : trustScore >= 60 ? 'MEDIUM' : 'HIGH';

  const report: CandidateReport = {
    candidate: candidate!,
    job,
    assessment: assessment!,
    assignment: assignment!,
    session,
    summary: {
      finalScore: totalScore,
      maxScore: totalPossible,
      percentage,
      passed,
      timeSpentMinutes: Math.round(
        (new Date(now).getTime() - new Date(session.startedAt || now).getTime()) / 60000,
      ) || 28,
      integrityScore: trustScore,
      integrityRisk,
      submissionsCount: Object.keys(session.submissions).length,
      totalViolations: session.proctoringSession.events.length,
    },
    decision: {
      status: (passed && integrityRisk !== 'HIGH' ? 'SHORTLISTED' : 'PENDING') as any,
      notes: passed
        ? 'Automated benchmark passed. Ready for HR manager interview schedule.'
        : 'Scored below passing threshold.',
      updatedBy: 'System Auto-Evaluator',
      updatedAt: now,
    },
  };

  db.candidateReports.set(session.candidateId, report);

  db.auditLogs.unshift({
    id: `aud_${Date.now()}`,
    companyId: candidate?.companyId ?? '',
    userName: candidate?.name || 'Candidate',
    action: 'EXAM_SUBMITTED',
    entityType: 'ExamSession',
    entityId: session.id,
    details: `Submitted exam with score ${totalScore}/${totalPossible} (${percentage}%), Trust score: ${trustScore}%`,
    createdAt: now,
  });

  // Dispatch Score Digest to HR
  EmailService.sendHrScoreDigest({
    hrEmail: db.companies.get(candidate?.companyId ?? '')?.email ?? '',
    candidateName: candidate?.name || 'Candidate',
    score: totalScore,
    maxScore: totalPossible,
    trustScore,
    violationsCount: session.proctoringSession.events.length,
    reportUrl: `http://localhost:3000`,
  }).catch(console.error);

  res.json({ data: { session, report } });
});

// ----------------------------------------------------
// AI Proctoring Telemetry with Evidence Snapshots
// ----------------------------------------------------
app.post('/api/v1/proctoring/:sessionId/events', requireExamSession, (req: Request, res: Response) => {
  const { type, severity, evidenceBase64, evidenceUrl, metadata } = req.body;
  const session = examSessionOf(res);

  const now = new Date().toISOString();
  const event: ProctoringEvent = {
    id: `pe_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    proctoringSessionId: session.proctoringSession.id,
    type: (type as ProctoringEventType) || 'TAB_SWITCH',
    severity: (severity as Severity) || 'MEDIUM',
    evidenceUrl: evidenceBase64 || evidenceUrl,
    metadata,
    occurredAt: now,
  };

  session.proctoringSession.events.push(event);

  // Update violation counters & calculate trust score degradation
  const vc = session.proctoringSession.violationsCount;
  let penalty = 0;

  switch (event.type) {
    case 'TAB_SWITCH':
      vc.tabSwitches++;
      penalty = 8;
      break;
    case 'WINDOW_BLUR':
      vc.windowBlurs++;
      penalty = 4;
      break;
    case 'FULLSCREEN_EXIT':
      vc.fullscreenExits++;
      penalty = 0; // Exiting fullscreen is an access barrier, not a strike or score penalty
      break;
    case 'MULTIPLE_FACES':
      vc.multipleFaces++;
      penalty = 18;
      break;
    case 'NO_FACE':
      vc.noFace++;
      penalty = 12;
      break;
    case 'VOICE_DETECTED':
    case 'MULTIPLE_VOICES':
      vc.audioAnomalies++;
      penalty = 10;
      break;
    case 'COPY_PASTE_ATTEMPT':
      vc.copyPastes++;
      penalty = 6;
      break;
    default:
      penalty = 3;
  }

  session.proctoringSession.trustScore = Math.max(10, session.proctoringSession.trustScore - penalty);

  res.json({
    data: {
      event,
      trustScore: session.proctoringSession.trustScore,
      violationsCount: vc,
    },
  });
});

app.get('/api/v1/proctoring/:sessionId/timeline', requireStaff, (req: Request, res: Response) => {
  const session = db.examSessions.get(getParam(req.params.sessionId));
  if (!session || !owned(res, db.candidates, session.candidateId)) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Session not found' } });
  }
  res.json({ data: session.proctoringSession });
});

// A report exists only once the candidate has submitted an exam.
app.get('/api/v1/reports/candidates/:id', (req: Request, res: Response) => {
  const candidate = owned(res, db.candidates, req.params.id);
  const report = candidate && db.candidateReports.get(candidate.id);
  if (!report) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'No exam report for this candidate yet' } });
  }
  res.json({ data: report });
});

const decisionSchema = z.object({
  status: z.enum(['SHORTLISTED', 'REJECTED', 'RE_EXAM_REQUESTED', 'PENDING']),
  notes: z.string().max(10_000).optional(),
});

app.post('/api/v1/reports/candidates/:id/decision', managers, (req: Request, res: Response) => {
  const { user, company } = staffOf(res);
  const candId = getParam(req.params.id);
  const cand = owned(res, db.candidates, candId);
  if (!cand) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Candidate not found' } });
  const input = decisionSchema.safeParse(req.body);
  if (!input.success) return invalidInput(res, input.error);
  const { status, notes } = input.data;

  const report = db.candidateReports.get(candId);
  if (!report) {
    return res.status(409).json({ error: { code: 'NO_REPORT', message: 'This candidate has not completed an exam yet' } });
  }
  report.decision = {
    status,
    notes: notes ?? report.decision?.notes ?? '',
    updatedBy: user.name,
    updatedAt: new Date().toISOString(),
  };

  // Update candidate status and dispatch automated candidate notification emails
  if (status === 'RE_EXAM_REQUESTED') {
    cand.status = 'INVITED';
    const newSecretCode = `CODE-${cand.name
      .split(' ')
      .map((n) => n[0])
      .join('')
      .toUpperCase()}${Math.floor(10 + Math.random() * 90)}`;

    const asm = report.assessment;
    const newAssignment = {
      id: `asgn_${cand.id}`,
      assessmentId: asm.id,
      assessmentTitle: asm.title,
      candidateId: cand.id,
      candidateName: cand.name,
      candidateEmail: cand.email,
      secretCode: newSecretCode,
      state: 'INVITED' as const,
      scheduledAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 86400000 * 7).toISOString(),
    };

    db.assignments.set(newSecretCode, newAssignment);
    db.assignments.set(newAssignment.id, newAssignment);
    cand.assignment = newAssignment;
    report.assignment = newAssignment;

    // Dispatch automated Re-Exam email with fresh access code
    EmailService.sendReExamInvitation({
      candidateName: cand.name,
      candidateEmail: cand.email,
      assessmentTitle: asm.title,
      durationMinutes: asm.durationMinutes,
      secretCode: newSecretCode,
      examUrl: 'http://localhost:3000',
      notes,
    }).catch(console.error);

    db.auditLogs.unshift({
      id: `aud_${Date.now()}_mail`,
      companyId: company.id,
      userName: 'Email Automation Service',
      action: 'RE_EXAM_EMAIL_DISPATCHED',
      entityType: 'Candidate',
      entityId: candId,
      details: `Dispatched retry invitation email with new access code ${newSecretCode} to ${cand.email}`,
      createdAt: new Date().toISOString(),
    });
  } else if (status === 'REJECTED') {
    cand.status = 'REJECTED';

    // Dispatch automated rejection notice email
    EmailService.sendRejectionNotice({
      candidateName: cand.name,
      candidateEmail: cand.email,
      jobTitle: cand.jobTitle || 'Software Engineer',
      companyName: company.name,
      notes,
    }).catch(console.error);

    db.auditLogs.unshift({
      id: `aud_${Date.now()}_mail`,
      companyId: company.id,
      userName: 'Email Automation Service',
      action: 'REJECTION_EMAIL_DISPATCHED',
      entityType: 'Candidate',
      entityId: candId,
      details: `Dispatched rejection feedback email to ${cand.email}`,
      createdAt: new Date().toISOString(),
    });
  } else if (status === 'SHORTLISTED') {
    cand.status = 'HIRED';

    // Dispatch automated shortlist congratulations email
    EmailService.sendShortlistNotice({
      candidateName: cand.name,
      candidateEmail: cand.email,
      jobTitle: cand.jobTitle || 'Software Engineer',
      companyName: company.name,
      notes,
    }).catch(console.error);

    db.auditLogs.unshift({
      id: `aud_${Date.now()}_mail`,
      companyId: company.id,
      userName: 'Email Automation Service',
      action: 'SHORTLIST_EMAIL_DISPATCHED',
      entityType: 'Candidate',
      entityId: candId,
      details: `Dispatched shortlist next-round email to ${cand.email}`,
      createdAt: new Date().toISOString(),
    });
  }

  db.auditLogs.unshift({
    id: `aud_${Date.now()}`,
    companyId: company.id,
    userName: user.name,
    action: 'DECISION_UPDATED',
    entityType: 'Candidate',
    entityId: candId,
    details: `Updated decision for ${cand.name} to ${status}. Note: ${notes || 'No extra notes'}`,
    createdAt: new Date().toISOString(),
  });

  res.json({ data: report.decision });
});

app.get('/api/v1/audit-logs', managers, (_req: Request, res: Response) => {
  res.json({ data: db.auditLogs.filter((log) => log.companyId === staffOf(res).company.id) });
});

// Reset Demo Data endpoint
app.post('/api/v1/reset', managers, (_req: Request, res: Response) => {
  if (!demoResetEnabled) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found' } });
  }
  db.reset();
  res.json({
    data: {
      message: 'Database reset to fresh pristine demo state',
      timestamp: new Date().toISOString(),
      codes: {
        alexChen: 'CODE-AC88',
        sophiaMartinez: 'CODE-SM21',
        liamDavis: 'CODE-LD90',
        elenaRostova: 'CODE-ER44',
      },
    },
  });
});

// Nothing is saved or scored when code could not be run.
app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
  if (!(err instanceof RunnerUnavailableError)) return next(err);
  console.error('Code runner unavailable:', err.message);
  res.status(503).json({
    error: { code: 'RUNNER_UNAVAILABLE', message: 'Code cannot be run right now. Your answer was not scored. Please try again.' },
  });
});

// 404 handler
app.use((_req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found' } }));

const port = Number(process.env.PORT ?? 4000);
app.listen(port, () => {
  console.log(`\n======================================================`);
  console.log(`🚀 Recruitment Platform API live at http://localhost:${port}`);
  console.log(`   - Health check: http://localhost:${port}/health`);
  console.log(`   - API surface:  http://localhost:${port}/api/v1`);
  console.log(`======================================================\n`);
});
