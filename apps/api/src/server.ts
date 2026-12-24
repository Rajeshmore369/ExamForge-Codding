import { demoResetEnabled, registrationOpen, trustedProxies, webOrigin } from './env';
import { randomUUID } from 'crypto';
import { once } from 'events';
import express, { NextFunction, Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { z } from 'zod';
import { db } from './db';
import { CodeSandbox, isSupportedLanguage, RunnerUnavailableError } from './sandbox';
import { emails, emailsSent, sendEmail } from './email';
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
import {
  AUTO_EVALUATOR,
  candidateAssessment,
  candidateResult,
  candidateSession,
  candidateSubmission,
  candidateTotal,
  codeWorksUntil,
  endExam,
  evaluateExclusively,
  finishIfExpired,
  issueAssignment,
  isRunning,
  latestReports,
  reportOf,
  saveChoice,
  saveSubmission,
  saveWrittenAnswer,
  markWrittenAnswer,
  scoreAnswer,
  sessionFor,
  setSchedule,
  startExpiryCheck,
  stopExams,
} from './exam';
import {
  heartbeatSchema,
  newProctoringSession,
  proctoringEventSchema,
  proctoringStatus,
  recordEvent,
  recordHeartbeat,
  startPictureDeletion,
} from './proctoring';
import { buildQuestion, newQuestionSchema, shortTitle } from './questions';
import { fromBank, QUESTION_BANK } from './questionBank';
import { hashPassword, verifyPassword } from './password';
import { exportReports } from './reportExport';
import {
  ExamSession,
  Candidate,
  Company,
  Job,
  Assessment,
  AssessmentCandidate,
  ExamSchedule,
  Question,
  CandidateStatus,
  formatExamTime,
  scheduleFor,
  isMcq,
  isWritten,
  isStoppedFor,
  TestResult,
  whyNotInvite,
  typeOfQuestion,
  MAX_WRITTEN_ANSWER,
  MAX_ANSWER_EXPLANATION,
  MAX_STRIKES,
  PROCTORING_CONSENT,
} from '@platform/shared';

const app = express();
app.set('trust proxy', trustedProxies);
let ready = false;
app.use((_req, res, next) => {
  if (ready) return next();
  res.status(503).json({ error: { code: 'STARTING', message: 'The service is starting. Please try again in a moment.' } });
});
app.use(helmet({ contentSecurityPolicy: false }));
app.use(
  cors({
    origin: webOrigin,
    credentials: true,
  }),
);
app.use(requireTrustedOrigin);
app.use(express.json({ limit: '2mb' }));

// A change is saved before it is confirmed. If it cannot be saved, nobody is told that it was.
app.use((req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const send = res.json.bind(res);
  res.json = (body) => {
    db.save().then(
      () => send(body),
      (err) => {
        console.error('Changes could not be saved:', err);
        res.status(503);
        send({ error: { code: 'STORAGE_UNAVAILABLE', message: 'This could not be saved right now. Please try again.' } });
      },
    );
    return res;
  };
  next();
});

const MINUTE = 60_000;
const loginByAccount = new AttemptLimiter(10, 15 * MINUTE);
const loginByIp = new AttemptLimiter(50, 15 * MINUTE);
const registerByIp = new AttemptLimiter(10, 60 * MINUTE);
// A whole college can share one address, and wrong codes from one student must not lock out the others. Codes are far
// too long to guess at this rate.
const examCodeByIp = new AttemptLimiter(1000, 15 * MINUTE);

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

function ownedList<T extends { companyId?: string }>(res: Response, map: Map<string, T>): T[] {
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
  const valid = await verifyPassword(password, user && db.passwordHashes.get(user.id)?.hash);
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
  if (!registrationOpen) {
    return res.status(403).json({ error: { code: 'REGISTRATION_CLOSED', message: 'New company accounts are not open on this site' } });
  }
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
  db.passwordHashes.set(user.id, { hash: passwordHash });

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
    '/api/v1/question-bank',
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

  db.addAuditLog({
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
  db.jobs.save(job.id);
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
  const results = new Map<string, TestResult[]>();
  for (const { candidate, assessment, assignment, summary } of latestReports(staffOf(res).company.id)) {
    const { finalScore: totalScore, integrityScore, toMark } = summary;
    const result = { assignmentId: assignment.id, assessmentId: assessment.id, assessmentTitle: assessment.title, totalScore, integrityScore, toMark };
    results.set(candidate.id, [...(results.get(candidate.id) ?? []), result]);
  }
  const list = ownedList(res, db.candidates).map((c) => {
    const job = c.jobId ? db.jobs.get(c.jobId) : undefined;
    return { ...c, jobTitle: job?.title ?? c.jobTitle, results: results.get(c.id) ?? [] };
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

  db.addAuditLog({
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

const importSchema = z.object({
  candidates: z
    .array(
      z.object({
        name: z.string().trim().min(1, 'A name is missing').max(200),
        email: z.string().trim().toLowerCase().max(254).pipe(z.email('An email address is not valid')),
        phone: z.string().trim().max(50).optional(),
        jobId: z.string().optional(),
      }),
    )
    .min(1, 'Add at least one candidate')
    .max(1000, 'Add at most 1,000 candidates at a time'),
});

// Adds many candidates. An email that the company already has is skipped, so the same list can be sent again.
app.post('/api/v1/candidates/import', (req: Request, res: Response) => {
  const input = importSchema.safeParse(req.body);
  if (!input.success) return invalidInput(res, input.error);
  const { company, user } = staffOf(res);
  const known = new Set(ownedList(res, db.candidates).map((c) => c.email.toLowerCase()));
  const now = new Date().toISOString();
  const created: Candidate[] = [];

  for (const { name, email, phone, jobId } of input.data.candidates) {
    if (known.has(email)) continue;
    known.add(email);
    const job = owned(res, db.jobs, jobId);
    const candidate: Candidate = {
      id: `cand_${randomUUID()}`,
      name,
      email,
      phone: phone || undefined,
      status: 'ELIGIBLE',
      companyId: company.id,
      jobId: job?.id,
      jobTitle: job?.title,
      createdAt: now,
      updatedAt: now,
    };
    db.candidates.set(candidate.id, candidate);
    created.push(candidate);
  }

  if (created.length) {
    db.addAuditLog({
      companyId: company.id,
      userName: user.name,
      action: 'IMPORTED_CANDIDATES',
      entityType: 'Candidate',
      entityId: created[0].id,
      details: `Added ${created.length} candidates from a list`,
      createdAt: now,
    });
  }
  res.status(201).json({ data: { created, skipped: input.data.candidates.length - created.length } });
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
  db.candidates.save(cand.id);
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

// Holds correct answers, so it is for staff only and is not part of the web app's code.
app.get('/api/v1/question-bank', (_req: Request, res: Response) => {
  res.json({ data: { ...QUESTION_BANK, questions: [...ownedList(res, db.bankQuestions), ...QUESTION_BANK.questions] } });
});

const questionImportSchema = z.object({
  topic: z.string('Give the questions a topic').trim().min(1, 'Give the questions a topic').max(100, 'The topic is too long'),
  questions: z
    .array(newQuestionSchema, 'The file has no list of questions')
    .min(1, 'The file has no questions')
    .max(100, 'Import at most 100 questions at a time'),
});

// Adds all questions or none. A question that is already there, with the same topic and text, is skipped.
app.post('/api/v1/question-bank/import', managers, (req: Request, res: Response) => {
  const input = questionImportSchema.safeParse(req.body);
  if (!input.success) {
    const message = input.error.issues
      .slice(0, 5)
      .map(({ path, message }) => (typeof path[1] === 'number' ? `Question ${path[1] + 1}: ${message}` : message))
      .join('. ');
    return res.status(400).json({ error: { code: 'INVALID_INPUT', message } });
  }
  const { topic, questions } = input.data;
  const { user, company } = staffOf(res);
  const known = new Set(ownedList(res, db.bankQuestions).filter((q) => q.topic === topic).map((q) => q.description));
  const added = questions.flatMap((question) => {
    if (known.has(question.description)) return [];
    known.add(question.description);
    const title = question.title || shortTitle(question.description);
    return { ...question, title, topic, id: `bank_${randomUUID()}`, companyId: company.id };
  });
  for (const question of added) db.bankQuestions.set(question.id, question);
  db.addAuditLog({
    companyId: company.id,
    userName: user.name,
    action: 'IMPORTED_QUESTIONS',
    entityType: 'QuestionBank',
    details: `Imported ${added.length} questions into the question bank: ${topic}`,
    createdAt: new Date().toISOString(),
  });
  res.status(201).json({ data: { added, skipped: questions.length - added.length } });
});

// Tests keep their own copy of a question, so they do not change.
app.post('/api/v1/question-bank/delete', managers, (req: Request, res: Response) => {
  const input = z.object({ ids: z.array(z.string()).min(1).max(1000) }).safeParse(req.body);
  if (!input.success) return invalidInput(res, input.error);
  const found = input.data.ids.filter((id) => owned(res, db.bankQuestions, id));
  if (found.length !== input.data.ids.length) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Only questions that your team imported can be deleted' } });
  }
  for (const id of found) db.bankQuestions.delete(id);
  db.addAuditLog({
    companyId: staffOf(res).company.id,
    userName: staffOf(res).user.name,
    action: 'DELETED_BANK_QUESTIONS',
    entityType: 'QuestionBank',
    details: `Deleted ${found.length} questions from the question bank`,
    createdAt: new Date().toISOString(),
  });
  res.json({ data: { deleted: found.length } });
});

const bankIdsSchema = z.array(z.string()).max(100);
/** Ready-made questions and those of this company. Undefined if one is in neither. */
function chooseFromBank(res: Response, ids: string[]) {
  const chosen = fromBank(ids, (id) => owned(res, db.bankQuestions, id));
  return chosen.length === ids.length ? chosen : undefined;
}
const notInBank = (res: Response) =>
  res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'A question is not in the question bank' } });

const isTimeZone = (name: string) => {
  try {
    return Boolean(new Intl.DateTimeFormat('en', { timeZone: name }));
  } catch {
    return false;
  }
};
const LONGEST_SCHEDULE_MS = 366 * 24 * 60 * MINUTE;
const examTime = z.iso.datetime({ offset: true, error: 'Choose a date and a time' }).transform((time) => new Date(time).toISOString());
const scheduleSchema = z
  .strictObject({
    opensAt: examTime,
    lastStartAt: examTime,
    timeZone: z.string().max(100).refine(isTimeZone, 'The time zone is not known'),
  })
  .refine((s) => s.lastStartAt > s.opensAt, 'The last time to start must be after the test opens')
  .refine((s) => Date.parse(s.lastStartAt) > Date.now(), 'This time has already passed')
  .refine((s) => Date.parse(s.lastStartAt) < Date.now() + LONGEST_SCHEDULE_MS, 'Choose a time within the next year');
const inWords = (schedule: ExamSchedule | undefined) =>
  schedule
    ? `Opens ${formatExamTime(schedule.opensAt, schedule.timeZone)}, last start ${formatExamTime(schedule.lastStartAt, schedule.timeZone)}`
    : 'Open at any time';

const assessmentQuestionsSchema = z.object({
  questions: z.array(newQuestionSchema).max(100).optional(),
  questionBankIds: bankIdsSchema.optional(),
  phonesAllowed: z.boolean().default(true),
  schedule: scheduleSchema.nullish(),
});

app.post('/api/v1/assessments', (req: Request, res: Response) => {
  const { title, description, durationMinutes, passingScore, jobId } = req.body;
  const input = assessmentQuestionsSchema.safeParse(req.body);
  if (!input.success) return invalidInput(res, input.error);
  const { questions, questionBankIds } = input.data;
  const banked = chooseFromBank(res, questionBankIds ?? []);
  if (!banked) return notInBank(res);
  const chosen = questions || questionBankIds ? [...(questions ?? []), ...banked] : undefined;
  const duration = Number(durationMinutes ?? 60);
  if (!(duration > 0 && duration <= 1440)) {
    return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Duration must be between 1 minute and 24 hours' } });
  }
  const now = new Date().toISOString();
  const asmId = `asm_${randomUUID()}`;
  const job = owned(res, db.jobs, jobId);

  const assessment: Assessment = {
    id: asmId,
    title: title || 'Coding Assessment',
    description: description || 'Technical coding assessment',
    durationMinutes: duration,
    passingScore: Number(passingScore) || 70,
    companyId: staffOf(res).company.id,
    jobId: job?.id,
    jobTitle: job?.title,
    questions: chosen?.map((q, i) => buildQuestion(q, i + 1)) ?? ownedList(res, db.assessments).flatMap((a) => a.questions).slice(0, 2),
    phonesAllowed: input.data.phonesAllowed,
    schedule: input.data.schedule ?? undefined,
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

  db.addAuditLog({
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

app.patch('/api/v1/assessments/:id', (req: Request, res: Response) => {
  const asm = owned(res, db.assessments, getParam(req.params.id));
  if (!asm) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Assessment not found' } });
  const input = z
    .strictObject({ phonesAllowed: z.boolean().optional(), schedule: scheduleSchema.nullable().optional() })
    .refine((change) => Object.keys(change).length > 0, 'There is nothing to change')
    .safeParse(req.body);
  if (!input.success) return invalidInput(res, input.error);
  const { phonesAllowed, schedule } = input.data;
  const now = new Date().toISOString();
  if (phonesAllowed !== undefined) asm.phonesAllowed = phonesAllowed;
  if (schedule !== undefined) setSchedule(asm, schedule ?? undefined);
  asm.updatedAt = now;
  db.assessments.save(asm.id);

  db.addAuditLog({
    companyId: staffOf(res).company.id,
    userName: staffOf(res).user.name,
    action: 'UPDATED_ASSESSMENT',
    entityType: 'Assessment',
    entityId: asm.id,
    details: [
      ...(phonesAllowed === undefined ? [] : [`Phones ${phonesAllowed ? 'allowed' : 'not allowed'}`]),
      ...(schedule === undefined ? [] : [inWords(asm.schedule)]),
    ].join('. ') + `: ${asm.title}`,
    createdAt: now,
  });
  res.json({ data: asm });
});

const exams = (count: number) => `${count} running ${count === 1 ? 'exam' : 'exams'}`;

// Ends the exam for everyone who is taking this test, and lets nobody else start. It can be repeated.
app.post('/api/v1/assessments/:id/stop', managers, (req: Request, res: Response) => {
  const asm = owned(res, db.assessments, getParam(req.params.id));
  if (!asm) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Assessment not found' } });
  const now = new Date().toISOString();
  asm.stoppedAt = now;
  asm.updatedAt = now;
  db.assessments.save(asm.id);
  const stopped = stopExams(Array.from(db.examSessions.values()).filter((s) => s.assessmentId === asm.id)).length;

  db.addAuditLog({
    companyId: staffOf(res).company.id,
    userName: staffOf(res).user.name,
    action: 'STOPPED_EXAM',
    entityType: 'Assessment',
    entityId: asm.id,
    details: `Stopped the test and ended ${exams(stopped)}: ${asm.title}`,
    createdAt: now,
  });
  res.json({ data: { assessment: asm, stopped } });
});

// Lets candidates start again. Exams that were ended stay ended.
app.post('/api/v1/assessments/:id/reopen', managers, (req: Request, res: Response) => {
  const asm = owned(res, db.assessments, getParam(req.params.id));
  if (!asm) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Assessment not found' } });
  if (asm.stoppedAt) {
    const now = new Date().toISOString();
    asm.stoppedAt = undefined;
    asm.updatedAt = now;
    db.assessments.save(asm.id);
    db.addAuditLog({
      companyId: staffOf(res).company.id,
      userName: staffOf(res).user.name,
      action: 'REOPENED_TEST',
      entityType: 'Assessment',
      entityId: asm.id,
      details: `Let students start the test again: ${asm.title}`,
      createdAt: now,
    });
  }
  res.json({ data: asm });
});

// Ends the exam of one candidate. The others go on.
app.post('/api/v1/candidates/:id/stop-exam', managers, (req: Request, res: Response) => {
  const candidate = owned(res, db.candidates, req.params.id);
  if (!candidate) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Candidate not found' } });
  const session = candidate.assignment && sessionFor(candidate.assignment);
  if (!session || !stopExams([session]).length) {
    return res.status(409).json({ error: { code: 'EXAM_NOT_RUNNING', message: `${candidate.name} is not taking an exam now` } });
  }
  db.addAuditLog({
    companyId: staffOf(res).company.id,
    userName: staffOf(res).user.name,
    action: 'STOPPED_EXAM',
    entityType: 'Candidate',
    entityId: candidate.id,
    details: `Stopped the exam of ${candidate.name}: ${session.assessmentTitle}`,
    createdAt: new Date().toISOString(),
  });
  res.json({ data: { stopped: 1 } });
});

// The questions of a running exam stay as they are, so every candidate is scored on the test they were given.
const isBeingTaken = (asm: Assessment) =>
  Array.from(db.examSessions.values()).some(
    (s) => s.assessmentId === asm.id && ['IN_PROGRESS', 'EVALUATING'].includes(s.state),
  );
const examInProgress = (res: Response) =>
  res.status(409).json({
    error: {
      code: 'EXAM_IN_PROGRESS',
      message: 'A candidate is taking this test now. Change its questions after they finish.',
    },
  });
const totalMarks = (asm: Assessment) => asm.questions.reduce((acc, q) => acc + q.marks, 0);

app.post('/api/v1/assessments/:id/questions', (req: Request, res: Response) => {
  const asmId = getParam(req.params.id);
  const asm = owned(res, db.assessments, asmId);
  if (!asm) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Assessment not found' } });

  if (isBeingTaken(asm)) return examInProgress(res);
  const input = newQuestionSchema.safeParse(req.body);
  if (!input.success) return invalidInput(res, input.error);

  const question = buildQuestion(input.data, asm.questions.length + 1);
  asm.questions.push(question);
  db.assessments.save(asm.id);

  res.status(201).json({ data: question });
});

app.post('/api/v1/assessments/:id/questions/from-bank', (req: Request, res: Response) => {
  const asm = owned(res, db.assessments, getParam(req.params.id));
  if (!asm) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Assessment not found' } });
  if (isBeingTaken(asm)) return examInProgress(res);
  const input = z.object({ ids: bankIdsSchema.min(1, 'Choose at least one question') }).safeParse(req.body);
  if (!input.success) return invalidInput(res, input.error);

  const chosen = chooseFromBank(res, input.data.ids);
  if (!chosen) return notInBank(res);
  const added = chosen.map((q, i) => buildQuestion(q, asm.questions.length + i + 1));
  asm.questions.push(...added);
  db.assessments.save(asm.id);

  res.status(201).json({ data: added });
});

app.delete('/api/v1/assessments/:id/questions/:questionId', (req: Request, res: Response) => {
  const asmId = getParam(req.params.id);
  const qId = getParam(req.params.questionId);
  const asm = owned(res, db.assessments, asmId);
  if (!asm) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Assessment not found' } });

  if (isBeingTaken(asm)) return examInProgress(res);
  asm.questions = asm.questions.filter((q) => q.id !== qId);
  db.assessments.save(asm.id);

  db.addAuditLog({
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

const toCandidate = (candidate: Candidate) => ({
  companyId: candidate.companyId,
  entityType: 'Candidate' as const,
  entityId: candidate.id,
  email: candidate.email,
});
const invitationTo = (
  candidate: Candidate,
  assessment: Assessment,
  assignment: AssessmentCandidate,
  company: Company,
) => ({
  candidateName: candidate.name,
  companyName: company.name,
  assessmentTitle: assessment.title,
  durationMinutes: assessment.durationMinutes,
  phonesAllowed: assessment.phonesAllowed !== false,
  secretCode: assignment.secretCode,
  expiresAt: codeWorksUntil(assignment, assessment),
  schedule: scheduleFor(assignment, assessment),
});

/** Emails the code and keeps the result with it, so that staff see which invitations failed or name an old exam time. */
function sendInvitation(candidate: Candidate, assessment: Assessment, assignment: AssessmentCandidate, company: Company, kind: 'invitation' | 'reExam') {
  const schedule = scheduleFor(assignment, assessment);
  const content = emails[kind](invitationTo(candidate, assessment, assignment, company));
  const record = (state: 'SENDING' | 'SENT' | 'NOT_SENT', problem?: string) => {
    assignment.invitation = { state, problem, at: new Date().toISOString(), schedule };
    // The demo reset may have removed it meanwhile.
    if (db.assignments.get(assignment.id) === assignment) db.assignments.save(assignment.id);
  };
  record('SENDING');
  sendEmail(toCandidate(candidate), content, (problem) => record(problem ? 'NOT_SENT' : 'SENT', problem));
}

const hasClosed = (schedule: ExamSchedule | undefined) => Boolean(schedule) && Date.now() >= Date.parse(schedule!.lastStartAt);

// Gives each candidate a new secret code and emails it. The answer holds only those who were invited: it leaves out anyone
// who is taking an exam, already has this test or has finished it. A code for another test that was not used stops working.
app.post('/api/v1/assessments/:id/assign', async (req: Request, res: Response) => {
  const asmId = getParam(req.params.id);
  const asm = owned(res, db.assessments, asmId);
  if (!asm) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Assessment not found' } });
  if (asm.stoppedAt) {
    const message = 'This test is stopped. Let students start it again in Tests first, then invite.';
    return res.status(409).json({ error: { code: 'EXAM_STOPPED', message } });
  }
  if (hasClosed(asm.schedule)) {
    const message = 'The exam time of this test has passed. Set a new time in Tests first, then invite.';
    return res.status(409).json({ error: { code: 'EXAM_CLOSED', message } });
  }

  const { candidateIds } = req.body;
  const ids: string[] = Array.isArray(candidateIds) ? candidateIds : [];
  const finished = new Set(latestReports(asm.companyId).flatMap((r) => (r.assessment === asm ? r.candidate.id : [])));
  const assignments: any[] = [];

  for (const candId of ids) {
    const candidate = owned(res, db.candidates, candId);
    if (!candidate || whyNotInvite(candidate, finished.has(candidate.id) ? [asm.id] : [], asm.id)) continue;

    const assignment = issueAssignment(candidate, asm);
    assignments.push(assignment);

    sendInvitation(candidate, asm, assignment, staffOf(res).company, 'invitation');
  }

  db.addAuditLog({
    companyId: staffOf(res).company.id,
    userName: staffOf(res).user.name,
    action: 'ASSIGNED_ASSESSMENT',
    entityType: 'Assessment',
    entityId: asm.id,
    details: `Assigned assessment to ${assignments.length} candidates`,
    createdAt: new Date().toISOString(),
  });

  res.json({ data: assignments });
});

// Emails the same code again to candidates who have not started, with the exam time as it is now. Only an expired code is
// replaced by a new one. Nobody is invited to a test whose time has passed.
const sendAgainSchema = z.object({ candidateIds: z.array(z.string()).min(1).max(1000) });

app.post('/api/v1/candidates/send-again', (req: Request, res: Response) => {
  const input = sendAgainSchema.safeParse(req.body);
  if (!input.success) return invalidInput(res, input.error);
  const { user, company } = staffOf(res);
  const ids = [...new Set(input.data.candidateIds)];
  let sending = 0;

  for (const id of ids) {
    const candidate = owned(res, db.candidates, id);
    const current = candidate?.assignment;
    const asm = current && owned(res, db.assessments, current.assessmentId);
    if (!candidate || !current || !asm || current.invitation?.state === 'SENDING') continue;
    if (candidate.status !== 'INVITED' || sessionFor(current)?.startedAt) continue;
    if (isStoppedFor(current, asm) || hasClosed(scheduleFor(current, asm))) continue;

    const works = Date.now() < Date.parse(codeWorksUntil(current, asm));
    sendInvitation(candidate, asm, works ? current : issueAssignment(candidate, asm, current.anyTime), company, 'invitation');
    sending++;
  }

  if (sending) {
    db.addAuditLog({
      companyId: company.id,
      userName: user.name,
      action: 'SENT_INVITATIONS_AGAIN',
      entityType: 'Candidate',
      entityId: ids[0],
      details: `Sent the invitation again to ${sending} ${sending === 1 ? 'candidate' : 'candidates'}`,
      createdAt: new Date().toISOString(),
    });
  }
  res.json({ data: { sending, skipped: ids.length - sending } });
});

// ----------------------------------------------------
// Candidate Exam Lifecycle
// ----------------------------------------------------

/**
 * Refuses an exam that cannot start now, because staff stopped the test or because of its schedule. Returns undefined when it can. The browser counts down
 * with these times. The questions are not sent before the test opens.
 */
function cannotStartNow(res: Response, assignment: AssessmentCandidate, assessment: Assessment) {
  if (isStoppedFor(assignment, assessment)) {
    const message = 'This test was stopped, so it cannot be started now. Contact the people who invited you.';
    return res.status(403).json({ error: { code: 'EXAM_STOPPED', message } });
  }
  const schedule = scheduleFor(assignment, assessment);
  if (!schedule) return undefined;
  const { opensAt, lastStartAt, timeZone } = schedule;
  const now = Date.now();
  if (now < Date.parse(opensAt)) {
    const message = `This test opens on ${formatExamTime(opensAt, timeZone)}. Your code works from then on.`;
    const details = { title: assessment.title, opensAt, lastStartAt, serverTime: new Date(now).toISOString() };
    return res.status(403).json({ error: { code: 'EXAM_NOT_OPEN', message, details } });
  }
  if (!hasClosed(schedule)) return undefined;
  const message = `The last time to start this test was ${formatExamTime(lastStartAt, timeZone)}. Contact the people who invited you.`;
  return res.status(403).json({ error: { code: 'EXAM_CLOSED', message } });
}

// Step 1: Candidate Authenticate with Secret Code & Email
app.post('/api/v1/exam/authenticate', (req: Request, res: Response) => {
  const { secretCode } = req.body ?? {};
  if (!secretCode || typeof secretCode !== 'string') {
    return res.status(400).json({ error: { code: 'MISSING_SECRET_CODE', message: 'Secret code is required' } });
  }

  const ip = req.ip ?? 'unknown';
  if (!examCodeByIp.take(ip)) return tooManyAttempts(res);
  const code = secretCode.trim().toUpperCase();
  const assignment = db.assignmentByCode(code);
  if (!assignment) {
    return res.status(404).json({ error: { code: 'INVALID_CODE', message: 'Secret exam code not found or expired.' } });
  }

  const assessment = db.assessments.get(assignment.assessmentId);
  const candidate = db.candidates.get(assignment.candidateId);

  if (!assessment || !candidate) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Assessment or candidate profile not found' } });
  }

  // Create or retrieve exam session
  let session = sessionFor(assignment);
  if (phoneRefused(req, assessment, session)) {
    examCodeByIp.release(ip);
    return noPhones(res);
  }
  if (session) finishIfExpired(session);
  if (!session?.startedAt) {
    const refused = cannotStartNow(res, assignment, assessment);
    if (refused) {
      examCodeByIp.release(ip);
      return refused;
    }
    const until = codeWorksUntil(assignment, assessment);
    if (until && Date.now() >= Date.parse(until)) {
      return res.status(404).json({ error: { code: 'INVALID_CODE', message: 'Secret exam code not found or expired.' } });
    }
  }
  if (!session) {
    const sessionId = `sess_${randomUUID()}`;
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
      proctoringSession: newProctoringSession(sessionId),
      maxScore: totalMarks(assessment),
    };
    db.examSessions.set(session.id, session);
  }
  examCodeByIp.release(ip);
  startExamSession(req, res, session.id);

  res.json({
    data: {
      session: candidateSession(session),
      assessment: candidateAssessment(assessment),
      candidate: { id: candidate.id, name: candidate.name, email: candidate.email },
    },
  });
});

const examIsOver = (res: Response) =>
  res.status(409).json({ error: { code: 'EXAM_OVER', message: 'This exam has ended. Nothing more can be changed.' } });

/** Everything a candidate does during the exam needs a started exam with time left on the server's clock. */
function requireRunningExam(_req: Request, res: Response, next: NextFunction) {
  const session = examSessionOf(res);
  finishIfExpired(session);
  if (isRunning(session)) return next();
  if (session.startedAt || session.state === 'CANCELLED') return examIsOver(res);
  res.status(409).json({ error: { code: 'EXAM_NOT_STARTED', message: 'Start the exam first' } });
}

/** A phone asked for the desktop version of a page hides what it is, so the page also says whether it is on a touch screen. */
const isPhone = (req: Request) => req.body?.phone === true || /Mobi|Android/i.test(req.get('user-agent') ?? '');
/** An exam that was started on a phone goes on there, also if staff turn phones off meanwhile. */
const phoneRefused = (req: Request, asm: Assessment | undefined, session: ExamSession | undefined) =>
  asm?.phonesAllowed === false && isPhone(req) && !(session?.startedAt && session.hardwareChecks?.phone);
const noPhones = (res: Response) =>
  res.status(403).json({
    error: { code: 'PHONE_NOT_ALLOWED', message: 'This test cannot be taken on a phone or a tablet. Open it on a laptop or a computer. Your code still works.' },
  });

// Step 2: Pre-check submission (camera, mic, browser). The exam cannot start without a camera and a microphone.
const precheckSchema = z.object({
  camera: z.literal(true, 'Your camera must be on to take this exam'),
  microphone: z.literal(true, 'Your microphone must be on to take this exam'),
  browser: z.literal(true, 'This browser cannot run the exam'),
  latency: z.number().min(0).max(60_000).default(0),
  consent: z.literal(PROCTORING_CONSENT.version, 'Agree to the use of your camera and microphone first. Reload the page if you already did'),
});

app.post('/api/v1/exam/precheck', requireExamSession, (req: Request, res: Response) => {
  const session = examSessionOf(res);
  finishIfExpired(session);
  if (!['AUTHENTICATING', 'READY', 'IN_PROGRESS'].includes(session.state)) return examIsOver(res);

  if (phoneRefused(req, db.assessments.get(session.assessmentId), session)) return noPhones(res);
  const input = precheckSchema.safeParse(req.body);
  if (!input.success) return invalidInput(res, input.error);
  session.hardwareChecks = {
    camera: input.data.camera,
    microphone: input.data.microphone,
    browser: input.data.browser,
    networkLatencyMs: Math.round(input.data.latency),
    phone: session.hardwareChecks?.phone || isPhone(req),
    verifiedAt: new Date().toISOString(),
  };
  session.consent ??= { version: input.data.consent, givenAt: new Date().toISOString() };
  // Coming back to a running exam must not take it out of progress.
  if (session.state !== 'IN_PROGRESS') session.state = 'READY';
  db.examSessions.save(session.id);

  res.json({ data: candidateSession(session) });
});

// Step 3: Start Exam
app.post('/api/v1/exam/start', requireExamSession, (req: Request, res: Response) => {
  const session = examSessionOf(res);
  finishIfExpired(session);

  // The deadline is set once. Starting again returns the exam that is already running.
  if (session.state === 'READY') {
    // Staff may have moved or stopped the exam, or the last time to start may have passed during the device check.
    const assigned = db.assignments.get(session.assignmentId);
    const refused = assigned && cannotStartNow(res, assigned, db.assessments.get(session.assessmentId)!);
    if (refused) return refused;

    const now = Date.now();
    session.state = 'IN_PROGRESS';
    session.startedAt = new Date(now).toISOString();
    session.expiresAt = new Date(now + session.durationMinutes * 60_000).toISOString();
    session.proctoringSession.startedAt = session.startedAt;
    // Questions may have changed since the candidate entered the code.
    session.maxScore = totalMarks(db.assessments.get(session.assessmentId)!);
    db.examSessions.save(session.id);

    const candidate = db.candidates.get(session.candidateId);
    if (candidate) {
      candidate.status = 'IN_PROGRESS';
      db.candidates.save(candidate.id);
    }
    const assignment = db.assignments.get(session.assignmentId);
    if (assignment) {
      assignment.state = 'IN_PROGRESS';
      db.assignments.save(assignment.id);
    }
  } else if (session.state === 'AUTHENTICATING') {
    return res.status(409).json({ error: { code: 'PRECHECK_REQUIRED', message: 'Complete the device check first' } });
  } else if (!isRunning(session)) {
    return examIsOver(res);
  }

  res.json({ data: candidateSession(session) });
});

const MAX_SOURCE_LENGTH = 100_000;
const SUBMIT_WAIT_MS = 20_000;

const alreadyRunning = (res: Response) =>
  res.status(429).json({ error: { code: 'ALREADY_RUNNING', message: 'Your previous run has not finished yet' } });

function requireRunnableCode(req: Request, res: Response, next: NextFunction) {
  const { language, sourceCode } = req.body ?? {};
  if (!isSupportedLanguage(language)) {
    return res.status(400).json({ error: { code: 'UNSUPPORTED_LANGUAGE', message: 'This language is not supported' } });
  }
  if (typeof sourceCode !== 'string' || sourceCode.length > MAX_SOURCE_LENGTH) {
    return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Source code is missing or too long' } });
  }
  next();
}

const examQuestion = (res: Response, id: unknown): Question | undefined =>
  db.assessments.get(examSessionOf(res).assessmentId)?.questions.find((q) => q.id === id);

const wrongQuestionType = (res: Response) =>
  res.status(400).json({ error: { code: 'WRONG_QUESTION_TYPE', message: 'This question needs another kind of answer' } });

// Multiple choice: saves the chosen options. The answer says only that they were saved, not whether they are right.
const choiceSchema = z.object({
  questionId: z.string(),
  optionIds: z.array(z.string()).max(20).transform((ids) => [...new Set(ids)]),
  explanation: z.string().max(MAX_ANSWER_EXPLANATION, 'The explanation is too long').trim().optional(),
});

app.post('/api/v1/exam/:sessionId/choice', requireExamSession, requireRunningExam, (req: Request, res: Response) => {
  const input = choiceSchema.safeParse(req.body);
  if (!input.success) return invalidInput(res, input.error);
  const { questionId, optionIds, explanation } = input.data;
  const question = examQuestion(res, questionId);
  if (!question) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Question not found' } });
  if (!isMcq(question)) return wrongQuestionType(res);
  if (
    !optionIds.every((id) => question.options?.some((option) => option.id === id)) ||
    (optionIds.length > 1 && !question.multipleAnswers)
  ) {
    return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Choose from the options of this question' } });
  }
  saveChoice(examSessionOf(res), question, optionIds, explanation);
  res.json({ data: { savedAt: new Date().toISOString() } });
});

// Written answers are saved as they are typed. Staff mark them after the exam.
const writtenAnswerSchema = z.object({
  questionId: z.string(),
  text: z.string().max(MAX_WRITTEN_ANSWER, 'The answer is too long'),
});

app.post('/api/v1/exam/:sessionId/written-answer', requireExamSession, requireRunningExam, (req: Request, res: Response) => {
  const input = writtenAnswerSchema.safeParse(req.body);
  if (!input.success) return invalidInput(res, input.error);
  const question = examQuestion(res, input.data.questionId);
  if (!question) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Question not found' } });
  if (!isWritten(question)) return wrongQuestionType(res);
  saveWrittenAnswer(examSessionOf(res), question, input.data.text);
  res.json({ data: { savedAt: new Date().toISOString() } });
});

// Step 4: Run Code (Against public & sample test cases)
app.post('/api/v1/exam/:sessionId/run-code', requireExamSession, requireRunningExam, requireRunnableCode, async (req: Request, res: Response) => {
  const { questionId, language, sourceCode, customInput } = req.body;
  const question = examQuestion(res, questionId);
  if (question && typeOfQuestion(question) !== 'CODING') return wrongQuestionType(res);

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

  const result = await evaluateExclusively(examSessionOf(res), () =>
    CodeSandbox.evaluate(language, sourceCode, testCases),
  );
  if (!result) return alreadyRunning(res);
  res.json({ data: candidateResult(result) });
});

// Step 5: Submit Question Solution (Evaluated against ALL test cases including hidden)
app.post('/api/v1/exam/:sessionId/submissions', requireExamSession, requireRunningExam, requireRunnableCode, async (req: Request, res: Response) => {
  const { questionId, language, sourceCode } = req.body;
  const session = examSessionOf(res);

  const question = examQuestion(res, questionId);
  if (!question) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Question not found' } });
  }
  if (typeOfQuestion(question) !== 'CODING') return wrongQuestionType(res);

  // Scored inside the exclusive run, so finishing the exam waits for the score to be saved.
  const outcome = await evaluateExclusively(session, async () => {
    const scored = await scoreAnswer(session, question, language, sourceCode);
    // HR may have cancelled this attempt while the code was running.
    if (session.state === 'CANCELLED') return 'CANCELLED' as const;
    saveSubmission(session, scored.submission);
    return scored;
  });
  if (!outcome) return alreadyRunning(res);
  if (outcome === 'CANCELLED') return examIsOver(res);

  res.json({
    data: {
      submission: candidateSubmission(outcome.submission),
      evalResult: candidateResult(outcome.evalResult),
      totalScore: candidateTotal(session),
    },
  });
});

const draftSchema = z.strictObject({
  sessionId: z.string().optional(),
  questionId: z.string(),
  language: z.string().refine(isSupportedLanguage, 'This language is not supported'),
  sourceCode: z.string().max(MAX_SOURCE_LENGTH),
});

// Keeps code as it is typed. It is not scored until the exam ends.
app.post('/api/v1/exam/:sessionId/draft', requireExamSession, requireRunningExam, (req: Request, res: Response) => {
  const input = draftSchema.safeParse(req.body);
  if (!input.success) return invalidInput(res, input.error);
  const { questionId, language, sourceCode } = input.data;
  const session = examSessionOf(res);
  const question = examQuestion(res, questionId);
  if (!question) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Question not found' } });
  }
  if (typeOfQuestion(question) !== 'CODING') return wrongQuestionType(res);
  const savedAt = new Date().toISOString();
  session.drafts = { ...session.drafts, [questionId]: { language, sourceCode, savedAt } };
  db.examSessions.save(session.id);
  res.json({ data: { savedAt } });
});

// Step 6: Finalize & Submit Complete Exam. Repeating it returns the same finished exam.
// If grading takes long, the answer is an exam in the EVALUATING state and grading goes on without the candidate.
app.post('/api/v1/exam/:sessionId/submit', requireExamSession, async (_req: Request, res: Response) => {
  const session = examSessionOf(res);
  if (!session.startedAt || session.state === 'CANCELLED') {
    return res.status(409).json({ error: { code: 'EXAM_NOT_RUNNING', message: 'This exam is not in progress' } });
  }
  let timer: NodeJS.Timeout | undefined;
  await Promise.race([endExam(session), new Promise((r) => (timer = setTimeout(r, SUBMIT_WAIT_MS)))]);
  clearTimeout(timer);
  res.json({ data: { session: candidateSession(session) } });
});

// ----------------------------------------------------
// Proctoring signals from the candidate's browser
// ----------------------------------------------------
app.post('/api/v1/proctoring/:sessionId/events', requireExamSession, requireRunningExam, (req: Request, res: Response) => {
  const input = proctoringEventSchema.safeParse(req.body);
  if (!input.success) return invalidInput(res, input.error);
  const session = examSessionOf(res);
  if (recordEvent(session, input.data) >= MAX_STRIKES) {
    session.proctoringSession.endedByStrikes = true;
    endExam(session).catch((err) => console.error(`Could not finish exam ${session.id}:`, err));
  }
  res.json({ data: proctoringStatus(session) });
});

app.post('/api/v1/proctoring/:sessionId/heartbeat', requireExamSession, requireRunningExam, (req: Request, res: Response) => {
  const input = heartbeatSchema.safeParse(req.body);
  if (!input.success) return invalidInput(res, input.error);
  const session = examSessionOf(res);
  recordHeartbeat(session, input.data);
  res.json({ data: proctoringStatus(session) });
});

app.get('/api/v1/proctoring/:sessionId/timeline', requireStaff, async (req: Request, res: Response) => {
  const session = db.examSessions.get(getParam(req.params.sessionId));
  if (!session || !owned(res, db.candidates, session.candidateId)) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Session not found' } });
  }
  res.json({ data: (await db.withEvidence(session)).proctoringSession });
});

/** Which attempt of the candidate is meant. Without this, it is the exam that they finished last. */
const attemptOf = (req: Request) => (typeof req.query.assignmentId === 'string' ? req.query.assignmentId : undefined);

// A report exists only once the candidate has submitted an exam.
app.get('/api/v1/reports/candidates/:id', async (req: Request, res: Response) => {
  const candidate = owned(res, db.candidates, req.params.id);
  const report = candidate && reportOf(candidate, attemptOf(req));
  if (!report) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'No exam report for this candidate yet' } });
  }
  res.json({ data: { ...report, session: await db.withEvidence(report.session) } });
});

const exportSchema = z.object({
  assessmentId: z.string().optional(),
  timeZone: z.string().max(100).refine(isTimeZone, 'The time zone is not known').default('UTC'),
});

// The latest report of every student for each test they finished, as one Excel file. Without a test, it covers all of them.
app.get('/api/v1/reports/export', async (req: Request, res: Response) => {
  const input = exportSchema.safeParse(req.query);
  if (!input.success) return invalidInput(res, input.error);
  const { assessmentId, timeZone } = input.data;
  const asm = assessmentId === undefined ? undefined : owned(res, db.assessments, assessmentId);
  if (assessmentId !== undefined && !asm) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Assessment not found' } });
  }
  const { user, company } = staffOf(res);
  const reports = latestReports(company.id).filter((r) => !asm || r.assessment === asm);
  if (!reports.length) {
    return res.status(404).json({
      error: { code: 'NO_REPORT', message: asm ? 'Nobody has finished this test yet' : 'Nobody has finished an exam yet' },
    });
  }
  const file = await exportReports(reports, timeZone);
  db.addAuditLog({
    companyId: company.id,
    userName: user.name,
    action: 'DOWNLOADED_REPORTS',
    entityType: 'Assessment',
    entityId: asm?.id,
    details: `Downloaded ${reports.length} ${reports.length === 1 ? 'report' : 'reports'}: ${asm?.title ?? 'all tests'}`,
    createdAt: new Date().toISOString(),
  });
  res
    .set('Cache-Control', 'no-store')
    .attachment('exam-reports.xlsx') // Also sets the content type
    .send(Buffer.from(file));
});

// Marks for one written answer. They can be changed later.
app.post('/api/v1/reports/candidates/:id/marks', managers, (req: Request, res: Response) => {
  const candidate = owned(res, db.candidates, req.params.id);
  const report = candidate && reportOf(candidate, attemptOf(req));
  const question = report?.assessment.questions.find((q) => q.id === req.body?.questionId);
  const submission = question && report?.session.submissions[question.id];
  if (!report || !question || submission?.writtenAnswer === undefined) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'There is no written answer to mark here' } });
  }
  const input = z
    .object({
      score: z
        .number('Enter the marks as a number')
        .min(0, 'Marks cannot be below 0')
        .max(question.marks, `This question has at most ${question.marks} marks`)
        .multipleOf(0.5, 'Use whole or half marks'),
    })
    .safeParse(req.body);
  if (!input.success) return invalidInput(res, input.error);

  const { user, company } = staffOf(res);
  markWrittenAnswer(report, submission, question, input.data.score, user.name);
  db.addAuditLog({
    companyId: company.id,
    userName: user.name,
    action: 'MARKED_ANSWER',
    entityType: 'Candidate',
    entityId: candidate.id,
    details: `Gave ${candidate.name} ${input.data.score} of ${question.marks} marks for "${question.title}"`,
    createdAt: new Date().toISOString(),
  });
  res.json({
    data: {
      submission: report.session.submissions[question.id],
      summary: report.summary,
      decision: report.decision,
    },
  });
});

const decisionSchema = z.object({
  /** Left out when only the notes change. */
  status: z.enum(['SHORTLISTED', 'REJECTED', 'RE_EXAM_REQUESTED', 'PENDING']).optional(),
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

  const report = reportOf(cand, attemptOf(req));
  if (!report) {
    return res.status(409).json({ error: { code: 'NO_REPORT', message: 'This candidate has not completed an exam yet' } });
  }
  const takingExam = cand.assignment?.state === 'IN_PROGRESS';
  if (status === 'RE_EXAM_REQUESTED' && takingExam) {
    const message = `${cand.name} is taking an exam now. Ask for a new attempt after it ends.`;
    return res.status(409).json({ error: { code: 'EXAM_IN_PROGRESS', message } });
  }
  const previous = report.decision;
  if (!status && previous) {
    previous.notes = notes ?? previous.notes;
  } else {
    report.decision = {
      status: status ?? 'PENDING',
      notes: notes ?? previous?.notes ?? '',
      updatedBy: user.name,
      updatedAt: new Date().toISOString(),
    };
  }
  db.candidateReports.save(report.assignment.id);

  // Choosing the same status again must not email the candidate twice or replace a new exam code. A suggestion by the
  // evaluator does not count as chosen. Notes are for the hiring team, so they are never part of an email.
  if (status && (status !== previous?.status || previous.updatedBy === AUTO_EVALUATOR)) {
    const names = { candidateName: cand.name, companyName: company.name, jobTitle: cand.jobTitle || 'Software Engineer' };
    if (status === 'RE_EXAM_REQUESTED') {
      const asm = db.assessments.get(report.assessment.id) ?? report.assessment;
      // The others have already taken the test at its time, so this person can start at any time.
      const opened = Boolean(asm.schedule) && Date.now() >= Date.parse(asm.schedule!.opensAt);
      sendInvitation(cand, asm, issueAssignment(cand, asm, opened), company, 'reExam');
    } else if (status === 'REJECTED') {
      if (!takingExam) cand.status = 'REJECTED';
      db.candidates.save(cand.id);
      sendEmail(toCandidate(cand), emails.rejection(names));
    } else if (status === 'SHORTLISTED') {
      if (!takingExam) cand.status = 'HIRED';
      db.candidates.save(cand.id);
      sendEmail(toCandidate(cand), emails.shortlist(names));
    }
  }

  db.addAuditLog({
    companyId: company.id,
    userName: user.name,
    action: 'DECISION_UPDATED',
    entityType: 'Candidate',
    entityId: candId,
    details: `${status ? `Updated decision for ${cand.name} to ${status}` : `Updated notes for ${cand.name}`}. Note: ${notes || 'No extra notes'}`,
    createdAt: new Date().toISOString(),
  });

  res.json({ data: report.decision });
});

app.get('/api/v1/audit-logs', managers, (_req: Request, res: Response) => {
  res.json({ data: ownedList(res, db.auditLogs).reverse() }); // Newest first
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

async function start() {
  // The port comes first. A second copy started by mistake then fails here, before it takes over the database.
  const server = app.listen(port);
  await once(server, 'listening');
  await db.open();
  startExpiryCheck();
  startPictureDeletion();
  ready = true;
  console.log(`\n======================================================`);
  console.log(`🚀 Recruitment Platform API live at http://localhost:${port}`);
  console.log(`   - Health check: http://localhost:${port}/health`);
  console.log(`   - API surface:  http://localhost:${port}/api/v1`);
  console.log(`======================================================\n`);

  const stop = () => {
    server.close();
    server.closeAllConnections();
    Promise.race([emailsSent(), new Promise((r) => setTimeout(r, 5000))])
      .then(() => db.close())
      .then(
      () => process.exit(0),
      (err) => {
        console.error('The last changes could not be saved:', err);
        process.exit(1);
      },
    );
  };
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
}

start().catch((err) => {
  console.error('The API could not start:', err.message || err);
  process.exit(1);
});
