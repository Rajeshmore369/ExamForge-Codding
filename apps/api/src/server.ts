import 'dotenv/config';
import express, { Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { db } from './db';
import { CodeSandbox } from './sandbox';
import { EmailService } from './email';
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
    origin: '*',
    credentials: true,
  }),
);
app.use(express.json({ limit: '25mb' }));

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
app.post('/api/v1/auth/login', (req: Request, res: Response) => {
  const { email } = req.body;
  const user = Array.from(db.users.values()).find((u) => u.email === email) ?? Array.from(db.users.values())[0];
  const company = user ? db.companies.get(user.companyId ?? 'comp_1') : Array.from(db.companies.values())[0];

  res.json({
    data: {
      token: 'demo-jwt-token-recruitment-platform',
      user,
      company,
    },
  });
});

app.post('/api/v1/auth/register-company', (req: Request, res: Response) => {
  const { companyName, companyEmail, adminName, adminEmail } = req.body;
  const now = new Date().toISOString();
  const companyId = `comp_${Date.now()}`;
  const userId = `usr_${Date.now()}`;

  const company = {
    id: companyId,
    name: companyName || 'My Organization',
    email: companyEmail || 'admin@myorg.io',
    createdAt: now,
    updatedAt: now,
  };
  db.companies.set(company.id, company);

  const user = {
    id: userId,
    name: adminName || 'Admin User',
    email: adminEmail || 'admin@myorg.io',
    role: 'COMPANY_ADMIN' as const,
    companyId: company.id,
    createdAt: now,
    updatedAt: now,
  };
  db.users.set(user.id, user);

  res.json({ data: { company, user, token: 'demo-jwt-token' } });
});

app.get('/api/v1/auth/me', (_req: Request, res: Response) => {
  const user = Array.from(db.users.values())[0];
  const company = db.companies.get(user.companyId ?? 'comp_1');
  res.json({ data: { user, company } });
});

// ----------------------------------------------------
// Company Stats & Users
// ----------------------------------------------------
app.get('/api/v1/company/stats', (_req: Request, res: Response) => {
  const candidates = Array.from(db.candidates.values());
  const jobs = Array.from(db.jobs.values());
  const assessments = Array.from(db.assessments.values());
  const sessions = Array.from(db.examSessions.values());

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

app.get('/api/v1/company/users', (_req: Request, res: Response) => {
  res.json({ data: Array.from(db.users.values()) });
});

// ----------------------------------------------------
// Jobs Management
// ----------------------------------------------------
app.get('/api/v1/jobs', (_req: Request, res: Response) => {
  const jobs = Array.from(db.jobs.values()).map((job) => {
    const candidateCount = Array.from(db.candidates.values()).filter((c) => c.jobId === job.id).length;
    return { ...job, candidateCount };
  });
  res.json({ data: jobs });
});

app.post('/api/v1/jobs', (req: Request, res: Response) => {
  const { title, department, description, requirements, passingScore } = req.body;
  const now = new Date().toISOString();
  const newJob: Job = {
    id: `job_${Date.now()}`,
    title: title || 'Software Engineer',
    department: department || 'Engineering',
    description: description || 'Responsible for full stack feature engineering.',
    requirements: Array.isArray(requirements) ? requirements : ['TypeScript', 'System Design'],
    passingScore: passingScore || 70,
    companyId: 'comp_1',
    createdAt: now,
    updatedAt: now,
  };
  db.jobs.set(newJob.id, newJob);

  db.auditLogs.unshift({
    id: `aud_${Date.now()}`,
    companyId: 'comp_1',
    userName: 'Sarah Jenkins',
    action: 'CREATED_JOB',
    entityType: 'Job',
    entityId: newJob.id,
    details: `Created job posting: ${newJob.title}`,
    createdAt: now,
  });

  res.status(201).json({ data: newJob });
});

app.patch('/api/v1/jobs/:id', (req: Request, res: Response) => {
  const id = getParam(req.params.id);
  const job = db.jobs.get(id);
  if (!job) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Job not found' } });
  Object.assign(job, req.body, { updatedAt: new Date().toISOString() });
  res.json({ data: job });
});

app.delete('/api/v1/jobs/:id', (req: Request, res: Response) => {
  const id = getParam(req.params.id);
  db.jobs.delete(id);
  res.json({ data: { success: true } });
});

// ----------------------------------------------------
// Candidate Management
// ----------------------------------------------------
app.get('/api/v1/candidates', (_req: Request, res: Response) => {
  const list = Array.from(db.candidates.values()).map((c) => {
    const job = c.jobId ? db.jobs.get(c.jobId) : undefined;
    const assignment = Array.from(db.assignments.values()).find((a) => a.candidateId === c.id);
    return { ...c, jobTitle: job?.title ?? c.jobTitle, assignment };
  });
  res.json({ data: list });
});

app.post('/api/v1/candidates', (req: Request, res: Response) => {
  const { name, email, phone, jobId, status } = req.body;
  const now = new Date().toISOString();
  const id = `cand_${Date.now()}`;
  const job = jobId ? db.jobs.get(jobId) : undefined;

  const candidate: Candidate = {
    id,
    name: name || 'New Candidate',
    email: email || `candidate_${Date.now()}@example.com`,
    phone: phone || '+1 (555) 000-0000',
    status: (status as CandidateStatus) || 'APPLIED',
    companyId: 'comp_1',
    jobId,
    jobTitle: job?.title,
    createdAt: now,
    updatedAt: now,
  };
  db.candidates.set(candidate.id, candidate);

  db.auditLogs.unshift({
    id: `aud_${Date.now()}`,
    companyId: 'comp_1',
    userName: 'Sarah Jenkins',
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
    const id = `cand_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const cand: Candidate = {
      id,
      name: item.name,
      email: item.email,
      phone: item.phone,
      status: 'APPLIED',
      companyId: 'comp_1',
      jobId: item.jobId || 'job_1',
      jobTitle: item.jobTitle || 'Senior Full-Stack Engineer',
      createdAt: now,
      updatedAt: now,
    };
    db.candidates.set(cand.id, cand);
    created.push(cand);
  }

  res.status(201).json({ data: created, count: created.length });
});

app.patch('/api/v1/candidates/:id', (req: Request, res: Response) => {
  const id = getParam(req.params.id);
  const cand = db.candidates.get(id);
  if (!cand) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Candidate not found' } });
  Object.assign(cand, req.body, { updatedAt: new Date().toISOString() });
  res.json({ data: cand });
});

// ----------------------------------------------------
// Assessments & Authoring
// ----------------------------------------------------
app.get('/api/v1/assessments', (_req: Request, res: Response) => {
  res.json({ data: Array.from(db.assessments.values()) });
});

app.get('/api/v1/assessments/:id', (req: Request, res: Response) => {
  const id = getParam(req.params.id);
  const asm = db.assessments.get(id);
  if (!asm) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Assessment not found' } });
  res.json({ data: asm });
});

app.post('/api/v1/assessments', (req: Request, res: Response) => {
  const { title, description, durationMinutes, passingScore, jobId, questions } = req.body;
  const now = new Date().toISOString();
  const asmId = `asm_${Date.now()}`;
  const job = jobId ? db.jobs.get(jobId) : undefined;

  const assessment: Assessment = {
    id: asmId,
    title: title || 'Coding Assessment',
    description: description || 'Technical coding assessment',
    durationMinutes: Number(durationMinutes) || 60,
    passingScore: Number(passingScore) || 70,
    companyId: 'comp_1',
    jobId,
    jobTitle: job?.title,
    questions: Array.isArray(questions) ? questions : Array.from(db.questions.values()).slice(0, 2),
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
    companyId: 'comp_1',
    userName: 'Sarah Jenkins',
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
  const asm = db.assessments.get(asmId);
  if (!asm) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Assessment not found' } });

  const { title, description, inputFormat, outputFormat, constraints, difficulty, marks, starterCode, testCases } = req.body;
  const now = new Date().toISOString();
  const qId = `q_${Date.now()}`;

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
  const asm = db.assessments.get(asmId);
  if (!asm) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Assessment not found' } });

  asm.questions = asm.questions.filter((q) => q.id !== qId);
  db.questions.delete(qId);

  db.auditLogs.unshift({
    id: `aud_${Date.now()}`,
    companyId: 'comp_1',
    userName: 'Sarah Jenkins',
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
  const asm = db.assessments.get(asmId);
  if (!asm) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Assessment not found' } });

  const { candidateIds } = req.body;
  const ids: string[] = Array.isArray(candidateIds) ? candidateIds : [];
  const assignments: any[] = [];

  for (const candId of ids) {
    const candidate = db.candidates.get(candId);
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
    companyId: 'comp_1',
    userName: 'Sarah Jenkins',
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
  const { secretCode } = req.body;
  if (!secretCode) {
    return res.status(400).json({ error: { code: 'MISSING_SECRET_CODE', message: 'Secret code is required' } });
  }

  const assignment = db.assignments.get(secretCode.trim().toUpperCase());
  if (!assignment) {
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
app.post('/api/v1/exam/precheck', (req: Request, res: Response) => {
  const { sessionId, camera, microphone, browser, latency } = req.body;
  const session = db.examSessions.get(sessionId);
  if (!session) {
    return res.status(404).json({ error: { code: 'SESSION_NOT_FOUND', message: 'Exam session not found' } });
  }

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
app.post('/api/v1/exam/start', (req: Request, res: Response) => {
  const { sessionId } = req.body;
  const session = db.examSessions.get(sessionId);
  if (!session) {
    return res.status(404).json({ error: { code: 'SESSION_NOT_FOUND', message: 'Exam session not found' } });
  }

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

// Step 4: Run Code (Against public & sample test cases)
app.post('/api/v1/exam/:sessionId/run-code', async (req: Request, res: Response) => {
  const { questionId, language, sourceCode, customInput } = req.body;
  const question = db.questions.get(questionId);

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

  const result = await CodeSandbox.evaluate(language || 'javascript', sourceCode, testCases);
  res.json({ data: result });
});

// Step 5: Submit Question Solution (Evaluated against ALL test cases including hidden)
app.post('/api/v1/exam/:sessionId/submissions', async (req: Request, res: Response) => {
  const sessionId = getParam(req.params.sessionId);
  const { questionId, language, sourceCode } = req.body;
  const session = db.examSessions.get(sessionId);
  if (!session) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Exam session not found' } });
  }

  const question = db.questions.get(questionId);
  if (!question) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Question not found' } });
  }

  // Evaluate against all test cases
  const evalResult = await CodeSandbox.evaluate(language || 'javascript', sourceCode, question.testCases);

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
    memoryMb: evalResult.memoryMb || 20,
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
app.post('/api/v1/exam/:sessionId/submit', async (req: Request, res: Response) => {
  const sessionId = getParam(req.params.sessionId);
  const session = db.examSessions.get(sessionId);
  if (!session) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Exam session not found' } });
  }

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
    companyId: 'comp_1',
    userName: candidate?.name || 'Candidate',
    action: 'EXAM_SUBMITTED',
    entityType: 'ExamSession',
    entityId: session.id,
    details: `Submitted exam with score ${totalScore}/${totalPossible} (${percentage}%), Trust score: ${trustScore}%`,
    createdAt: now,
  });

  // Dispatch Score Digest to HR
  EmailService.sendHrScoreDigest({
    hrEmail: 'sarah.jenkins@nexuscloud.io',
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
app.post('/api/v1/proctoring/:sessionId/events', (req: Request, res: Response) => {
  const sessionId = getParam(req.params.sessionId);
  const { type, severity, evidenceBase64, evidenceUrl, metadata } = req.body;
  const session = db.examSessions.get(sessionId);
  if (!session) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Exam session not found' } });
  }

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

app.get('/api/v1/proctoring/:sessionId/timeline', (req: Request, res: Response) => {
  const sessionId = getParam(req.params.sessionId);
  const session = db.examSessions.get(sessionId);
  if (!session) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Session not found' } });
  }
  res.json({ data: session.proctoringSession });
});

app.get('/api/v1/reports/candidates/:id', (req: Request, res: Response) => {
  const candId = getParam(req.params.id);
  let report = db.candidateReports.get(candId);

  if (!report) {
    const candidate = db.candidates.get(candId);
    if (!candidate) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Candidate not found' } });
    const session = db.examSessions.get(`sess_${candId}`) || Array.from(db.examSessions.values())[0];
    const asm = db.assessments.get('asm_1') || Array.from(db.assessments.values())[0];
    const job = candidate.jobId ? db.jobs.get(candidate.jobId) : undefined;
    const assignment = db.assignments.get(`asgn_${candId}`) || {
      id: `asgn_${candId}`,
      assessmentId: asm.id,
      candidateId: candidate.id,
      secretCode: 'CODE-DEMO',
      state: 'COMPLETED' as const,
    };

    report = {
      candidate,
      job,
      assessment: asm,
      assignment,
      session,
      summary: {
        finalScore: session?.totalScore ?? 85,
        maxScore: 100,
        percentage: session?.totalScore ?? 85,
        passed: (session?.totalScore ?? 85) >= (asm?.passingScore || 70),
        timeSpentMinutes: 38,
        integrityScore: session?.proctoringSession?.trustScore ?? 94,
        integrityRisk: (session?.proctoringSession?.trustScore ?? 94) < 70 ? 'HIGH' : 'LOW',
        submissionsCount: Object.keys(session?.submissions ?? {}).length || 3,
        totalViolations: session?.proctoringSession?.events?.length ?? 0,
      },
      decision: {
        status: candidate.status === 'HIRED' ? 'SHORTLISTED' : candidate.status === 'REJECTED' ? 'REJECTED' : 'PENDING',
        notes: 'Under review by hiring team',
        updatedBy: 'Hiring Committee',
        updatedAt: new Date().toISOString(),
      },
    };
    db.candidateReports.set(candId, report);
  }

  res.json({ data: report });
});

app.post('/api/v1/reports/candidates/:id/decision', (req: Request, res: Response) => {
  const candId = getParam(req.params.id);
  const { status, notes, updatedBy } = req.body;
  const cand = db.candidates.get(candId);
  if (!cand) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Candidate not found' } });

  let report = db.candidateReports.get(candId);
  if (!report) {
    const session = db.examSessions.get(`sess_${candId}`) || Array.from(db.examSessions.values())[0];
    const asm = db.assessments.get('asm_1') || Array.from(db.assessments.values())[0];
    const job = cand.jobId ? db.jobs.get(cand.jobId) : undefined;
    const assignment = db.assignments.get(`asgn_${candId}`) || {
      id: `asgn_${candId}`,
      assessmentId: asm.id,
      candidateId: cand.id,
      secretCode: 'CODE-DEMO',
      state: 'COMPLETED' as const,
    };
    report = {
      candidate: cand,
      job,
      assessment: asm,
      assignment,
      session,
      summary: {
        finalScore: session?.totalScore ?? 85,
        maxScore: 100,
        percentage: session?.totalScore ?? 85,
        passed: true,
        timeSpentMinutes: 35,
        integrityScore: session?.proctoringSession?.trustScore ?? 92,
        integrityRisk: 'LOW',
        submissionsCount: 3,
        totalViolations: 0,
      },
      decision: {
        status: status || 'SHORTLISTED',
        notes: notes || '',
        updatedBy: updatedBy || 'Sarah Jenkins',
        updatedAt: new Date().toISOString(),
      },
    };
    db.candidateReports.set(candId, report);
  } else {
    report.decision = {
      status,
      notes: notes !== undefined ? notes : report.decision?.notes || '',
      updatedBy: updatedBy || 'Sarah Jenkins',
      updatedAt: new Date().toISOString(),
    };
  }

  // Update candidate status and dispatch automated candidate notification emails
  if (status === 'RE_EXAM_REQUESTED') {
    cand.status = 'INVITED';
    const newSecretCode = `CODE-${cand.name
      .split(' ')
      .map((n) => n[0])
      .join('')
      .toUpperCase()}${Math.floor(10 + Math.random() * 90)}`;

    const asm = report.assessment || db.assessments.get('asm_1') || Array.from(db.assessments.values())[0];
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
      companyId: 'comp_1',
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
      companyName: 'Nexus Cloud Technologies',
      notes,
    }).catch(console.error);

    db.auditLogs.unshift({
      id: `aud_${Date.now()}_mail`,
      companyId: 'comp_1',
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
      companyName: 'Nexus Cloud Technologies',
      notes,
    }).catch(console.error);

    db.auditLogs.unshift({
      id: `aud_${Date.now()}_mail`,
      companyId: 'comp_1',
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
    companyId: 'comp_1',
    userName: updatedBy || 'Sarah Jenkins',
    action: 'DECISION_UPDATED',
    entityType: 'Candidate',
    entityId: candId,
    details: `Updated decision for ${cand.name} to ${status}. Note: ${notes || 'No extra notes'}`,
    createdAt: new Date().toISOString(),
  });

  res.json({ data: report.decision });
});

app.get('/api/v1/audit-logs', (_req: Request, res: Response) => {
  res.json({ data: db.auditLogs });
});

// Reset Demo Data endpoint
app.post('/api/v1/reset', (_req: Request, res: Response) => {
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
