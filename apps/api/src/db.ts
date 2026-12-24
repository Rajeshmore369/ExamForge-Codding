import { randomBytes, randomUUID } from 'crypto';
import { isProduction } from './env';
import { hashPasswordSync } from './password';
import { SEED_SOLUTIONS } from './seedSolutions';
import { Store, Table } from './store';
import {
  Company,
  User,
  Job,
  Candidate,
  Assessment,
  Question,
  TestCase,
  AssessmentCandidate,
  ExamSession,
  Submission,
  ProctoringSession,
  ProctoringEvent,
  AuditLog,
  BankQuestion,
  CandidateReport,
} from '@platform/shared';

const DEMO_USER_IDS = ['usr_1', 'usr_2'];

export interface Login {
  kind: 'staff' | 'exam';
  subjectId: string;
  expiresAt: number;
}

export class Database {
  companies = new Table<Company>('companies');
  users = new Table<User>('users');
  // Kept apart from users so a hash can never be returned with a user record.
  passwordHashes = new Table<{ hash: string }>('password_hashes');
  jobs = new Table<Job>('jobs');
  assessments = new Table<Assessment>('assessments');
  // Questions that companies imported. The ready-made ones are in questionBank.ts.
  bankQuestions = new Table<BankQuestion & { companyId: string }>('bank_questions');
  candidates = new Table<Candidate>('candidates', ({ assignment, ...candidate }) => ({
    ...candidate,
    assignmentId: assignment?.id,
  }));
  assignments = new Table<AssessmentCandidate>('assignments');
  examSessions = new Table<ExamSession>('exam_sessions', (session) => ({
    ...session,
    proctoringSession: { ...session.proctoringSession, events: undefined },
  }));
  // One for each finished attempt, under the id of its assignment.
  candidateReports = new Table<CandidateReport>('candidate_reports', (report) => ({
    jobId: report.job?.id,
    assessmentId: report.assessment.id,
    assignmentId: report.assignment.id,
    sessionId: report.session.id,
    summary: report.summary,
    decision: report.decision,
  }));
  auditLogs = new Table<AuditLog>('audit_logs');
  logins = new Table<Login>('logins');

  private store = new Store(
    [
      this.companies,
      this.users,
      this.passwordHashes,
      this.jobs,
      this.assessments,
      this.bankQuestions,
      this.candidates,
      this.assignments,
      this.examSessions,
      this.candidateReports,
      this.auditLogs,
      this.logins,
    ],
    this.examSessions,
  );

  /** Loads everything from PostgreSQL. Without DATABASE_URL, data is kept in memory only. */
  async open() {
    const url = process.env.DATABASE_URL;
    if (!url && isProduction) throw new Error('DATABASE_URL is required in production');
    if (!url) console.warn('\n⚠️  DATABASE_URL is not set. All data is lost when the API stops.\n');
    const hasData = url ? await this.load(url) : false;

    if (!hasData && (!isProduction || process.env.SEED_PASSWORD)) {
      this.seed();
      this.setDemoPassword();
    } else if (hasData && !isProduction && process.env.SEED_PASSWORD) {
      this.setDemoPassword();
    }
    await this.save();
  }

  private load(url: string): Promise<boolean> {
    const plain = <T>(table: Table<T>) => [table, (id: string, data: T) => table.load(id, data)] as const;
    const currentAssignment = new Map<string, Candidate>();
    return this.store.open(
      url,
      new Map<Table<any>, (id: string, data: any) => void>([
        plain(this.companies),
        plain(this.users),
        plain(this.passwordHashes),
        plain(this.jobs),
        plain(this.assessments),
        plain(this.bankQuestions),
        plain(this.auditLogs),
        plain(this.logins),
        [
          this.candidates,
          (id, { assignmentId, ...candidate }) => {
            this.candidates.load(id, candidate);
            if (assignmentId) currentAssignment.set(assignmentId, candidate);
          },
        ],
        [
          this.assignments,
          (id, assignment) => {
            // Emails wait in memory, so one that was waiting when the API stopped is lost.
            if (assignment.invitation?.state === 'SENDING') {
              assignment.invitation = { ...assignment.invitation, state: 'NOT_SENT', problem: 'the server restarted while it was being sent' };
            }
            this.assignments.load(id, assignment);
            const candidate = currentAssignment.get(id);
            if (candidate) candidate.assignment = assignment;
          },
        ],
        [
          this.examSessions,
          (id, session) => {
            session.proctoringSession.events = [];
            this.examSessions.load(id, session);
          },
        ],
        [
          this.candidateReports,
          (id, { jobId, assessmentId, sessionId, summary, decision }) => {
            const assignment = this.assignments.get(id)!;
            this.candidateReports.load(id, {
              candidate: this.candidates.get(assignment.candidateId)!,
              job: this.jobs.get(jobId),
              assessment: this.assessments.get(assessmentId)!,
              assignment,
              session: this.examSessions.get(sessionId)!,
              summary,
              decision,
            });
          },
        ],
      ]),
    );
  }

  /** Writes all changes so far. Every request that changes something waits for this before it is answered. */
  save = () => this.store.save();
  close = () => this.store.close();

  /** Deletes camera pictures taken before this time, and keeps the events they belong to. */
  deletePicturesBefore = (time: number) => this.store.deletePicturesBefore(time);

  /** The exam session with the camera pictures, for staff only. */
  async withEvidence(session: ExamSession): Promise<ExamSession> {
    const events = await this.store.eventsWithEvidence(session);
    return { ...session, proctoringSession: { ...session.proctoringSession, events } };
  }

  /** A code works only while it belongs to the candidate's latest invitation. */
  assignmentByCode(code: string): AssessmentCandidate | undefined {
    for (const assignment of this.assignments.values()) {
      if (assignment.secretCode === code) {
        return this.candidates.get(assignment.candidateId)?.assignment === assignment ? assignment : undefined;
      }
    }
    return undefined;
  }

  addAuditLog(entry: Omit<AuditLog, 'id'>) {
    const id = `aud_${randomUUID()}`;
    this.auditLogs.set(id, { id, ...entry });
  }

  public reset() {
    this.store.replaceEverything();
    const hashes = new Map(this.passwordHashes);
    for (const table of [
      this.companies,
      this.users,
      this.passwordHashes,
      this.jobs,
      this.assessments,
      this.bankQuestions,
      this.candidates,
      this.assignments,
      this.examSessions,
      this.candidateReports,
      this.auditLogs,
    ]) {
      table.clear();
      table.changed.clear();
      table.removed.clear();
    }
    this.seed();
    for (const id of DEMO_USER_IDS) if (hashes.has(id)) this.passwordHashes.set(id, hashes.get(id)!);
  }

  /** Password for the demo staff accounts: SEED_PASSWORD, or a random one that is printed once. */
  private setDemoPassword() {
    let password = process.env.SEED_PASSWORD;
    if (!password) {
      password = randomBytes(12).toString('base64url');
      console.log(
        `\n🔑 Demo staff password: ${password}\n   It is shown only now. Set SEED_PASSWORD in .env to choose your own.\n`,
      );
    }
    const hash = hashPasswordSync(password);
    for (const id of DEMO_USER_IDS) if (this.users.has(id)) this.passwordHashes.set(id, { hash });
  }

  private seed() {
    const now = new Date().toISOString();

    // 1. Company
    const company: Company = {
      id: 'comp_1',
      name: 'Nexus Cloud Technologies',
      email: 'hr@nexuscloud.io',
      website: 'https://nexuscloud.io',
      createdAt: now,
      updatedAt: now,
    };
    this.companies.set(company.id, company);

    // 2. Users
    const users: User[] = [
      {
        id: 'usr_1',
        email: 'sarah.jenkins@nexuscloud.io',
        name: 'Sarah Jenkins',
        role: 'HR_MANAGER',
        companyId: company.id,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'usr_2',
        email: 'alex.recruiter@nexuscloud.io',
        name: 'Alex Morgan',
        role: 'RECRUITER',
        companyId: company.id,
        createdAt: now,
        updatedAt: now,
      },
    ];
    users.forEach((u) => this.users.set(u.id, u));

    // 3. Jobs
    const jobs: Job[] = [
      {
        id: 'job_1',
        title: 'Senior Full-Stack Engineer (React & TypeScript)',
        department: 'Product Engineering',
        description:
          'Join our core platform squad building real-time collaboration engines and micro-frontends.',
        requirements: ['React 18+', 'TypeScript', 'Node.js/Express', 'Algorithms & Data Structures'],
        passingScore: 70,
        companyId: company.id,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'job_2',
        title: 'Backend Platform & Cloud Systems Engineer',
        department: 'Core Infrastructure',
        description:
          'Design distributed microservices, queue processing, and low-latency database architectures.',
        requirements: ['Distributed Systems', 'PostgreSQL', 'Redis/Queues', 'Concurrency'],
        passingScore: 75,
        companyId: company.id,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'job_3',
        title: 'AI / ML Applied Systems Engineer',
        department: 'AI & Data Platforms',
        description:
          'Develop high-throughput inference pipelines, model evaluation sandboxes, and feature stores.',
        requirements: ['Python', 'PyTorch/TensorFlow', 'Vector DBs', 'System Optimization'],
        passingScore: 75,
        companyId: company.id,
        createdAt: now,
        updatedAt: now,
      },
    ];
    jobs.forEach((j) => this.jobs.set(j.id, j));

    // 4. Questions & Test Cases
    const q1: Question = {
      id: 'q_1',
      title: 'Two Sum with Target Difference',
      description: `Given an array of integers \`nums\` and an integer \`target\`, return the indices of two numbers such that their absolute difference equals \`target\` (i.e. \`|nums[i] - nums[j]| == target\` where \`i != j\`).
If multiple pairs exist, return the pair with the smallest first index \`[i, j]\` with \`i < j\`. If no such pair exists, return \`[-1, -1]\`.

### Example 1:
\`\`\`
Input: nums = [1, 5, 3, 4, 2], target = 2
Output: [0, 2]
Explanation: |nums[0] - nums[2]| = |1 - 3| = 2.
\`\`\`

### Example 2:
\`\`\`
Input: nums = [8, 12, 16], target = 4
Output: [0, 1]
\`\`\``,
      inputFormat: 'Line 1: JSON array of integers `nums`\nLine 2: Integer `target`',
      outputFormat: 'JSON array `[i, j]`',
      constraints: '2 <= nums.length <= 10^5\n-10^9 <= nums[i] <= 10^9\n0 <= target <= 10^9',
      difficulty: 'Easy',
      marks: 30,
      order: 1,
      createdAt: now,
      starterCode: {
        javascript: `function solution(nums, target) {
  // Your code here
}`,
        typescript: `function solution(nums: number[], target: number): number[] {
  // Your code here
}`,
        python: `def solution(nums, target):
    # Your code here
    pass`,
      },
      testCases: [
        {
          id: 'tc_1_1',
          questionId: 'q_1',
          input: `[1, 5, 3, 4, 2]\n2`,
          expectedOutput: `[0, 2]`,
          hidden: false,
          timeLimitMs: 2000,
          memoryLimitMb: 256,
          explanation: '|1 - 3| = 2 at indices 0 and 2',
        },
        {
          id: 'tc_1_2',
          questionId: 'q_1',
          input: `[8, 12, 16]\n4`,
          expectedOutput: `[0, 1]`,
          hidden: false,
          timeLimitMs: 2000,
          memoryLimitMb: 256,
        },
        {
          id: 'tc_1_3',
          questionId: 'q_1',
          input: `[10, 20, 30, 40]\n15`,
          expectedOutput: `[-1, -1]`,
          hidden: true,
          timeLimitMs: 2000,
          memoryLimitMb: 256,
        },
        {
          id: 'tc_1_4',
          questionId: 'q_1',
          input: `[7, 3, 5, 1]\n4`,
          expectedOutput: `[0, 1]`,
          hidden: true,
          timeLimitMs: 2000,
          memoryLimitMb: 256,
        },
      ],
    };

    const q2: Question = {
      id: 'q_2',
      title: 'Valid Palindrome with At Most K Removals',
      description: `Given a string \`s\` and an integer \`k\`, determine whether the string can be transformed into a palindrome by removing at most \`k\` characters.

Return \`true\` if it is possible, or \`false\` otherwise.

### Example 1:
\`\`\`
Input: s = "abcba", k = 0
Output: true
\`\`\`

### Example 2:
\`\`\`
Input: s = "abca", k = 1
Output: true (remove 'c' -> "aba")
\`\`\`

### Example 3:
\`\`\`
Input: s = "abcdef", k = 1
Output: false
\`\`\``,
      inputFormat: 'Line 1: String `s`\nLine 2: Integer `k`',
      outputFormat: 'Boolean `true` or `false`',
      constraints: '1 <= s.length <= 1000\n0 <= k <= 5\ns contains only lowercase English letters.',
      difficulty: 'Medium',
      marks: 35,
      order: 2,
      createdAt: now,
      starterCode: {
        javascript: `function solution(s, k) {
  // Your code here
}`,
        typescript: `function solution(s: string, k: number): boolean {
  // Your code here
}`,
        python: `def solution(s: str, k: int) -> bool:
    # Your code here
    pass`,
      },
      testCases: [
        {
          id: 'tc_2_1',
          questionId: 'q_2',
          input: `"abca"\n1`,
          expectedOutput: `true`,
          hidden: false,
          timeLimitMs: 2000,
          memoryLimitMb: 256,
        },
        {
          id: 'tc_2_2',
          questionId: 'q_2',
          input: `"abcdef"\n1`,
          expectedOutput: `false`,
          hidden: false,
          timeLimitMs: 2000,
          memoryLimitMb: 256,
        },
        {
          id: 'tc_2_3',
          questionId: 'q_2',
          input: `"racecar"\n0`,
          expectedOutput: `true`,
          hidden: true,
          timeLimitMs: 2000,
          memoryLimitMb: 256,
        },
        {
          id: 'tc_2_4',
          questionId: 'q_2',
          input: `"aguokepatgbnvfqmgmlcupuufxoohdfpgjdmysgvhmvffcnqxjjxqncffvmhvgvysmdjgpdfhdooxfuupuculmgmqfvnbgtapekouga"\n8`,
          expectedOutput: `true`,
          hidden: true,
          timeLimitMs: 2000,
          memoryLimitMb: 256,
        },
      ],
    };

    const q3: Question = {
      id: 'q_3',
      title: 'LRU Cache Operation Sequence Simulator',
      description: `Design a data structure that follows the constraints of a **Least Recently Used (LRU) Cache**.
Given a capacity \`capacity\` and a sequence of operations \`ops\` where each operation is either:
- \`["PUT", key, value]\`
- \`["GET", key]\`

Return an array containing the outputs for each \`"GET"\` operation (return \`-1\` if key not present).

### Example 1:
\`\`\`
Input: capacity = 2, ops = [["PUT", 1, 1], ["PUT", 2, 2], ["GET", 1], ["PUT", 3, 3], ["GET", 2], ["GET", 3]]
Output: [1, -1, 3]
Explanation:
- PUT 1,1
- PUT 2,2
- GET 1 -> returns 1 (key 1 is now most recently used)
- PUT 3,3 -> evicts key 2 (least recently used)
- GET 2 -> returns -1 (not found)
- GET 3 -> returns 3
\`\`\``,
      inputFormat: 'Line 1: Integer `capacity`\nLine 2: JSON array of operations `ops`',
      outputFormat: 'JSON array of integers',
      constraints: '1 <= capacity <= 1000\n1 <= ops.length <= 1000\n0 <= key, value <= 10^5',
      difficulty: 'Medium',
      marks: 35,
      order: 3,
      createdAt: now,
      starterCode: {
        javascript: `function solution(capacity, ops) {
  // Your code here
}`,
        typescript: `function solution(capacity: number, ops: Array<[string, number, number?]>): number[] {
  // Your code here
}`,
        python: `def solution(capacity, ops):
    # Your code here
    pass`,
      },
      testCases: [
        {
          id: 'tc_3_1',
          questionId: 'q_3',
          input: `2\n[["PUT", 1, 1], ["PUT", 2, 2], ["GET", 1], ["PUT", 3, 3], ["GET", 2], ["GET", 3]]`,
          expectedOutput: `[1, -1, 3]`,
          hidden: false,
          timeLimitMs: 2000,
          memoryLimitMb: 256,
        },
        {
          id: 'tc_3_2',
          questionId: 'q_3',
          input: `1\n[["PUT", 10, 100], ["GET", 10], ["PUT", 20, 200], ["GET", 10], ["GET", 20]]`,
          expectedOutput: `[100, -1, 200]`,
          hidden: false,
          timeLimitMs: 2000,
          memoryLimitMb: 256,
        },
        {
          id: 'tc_3_3',
          questionId: 'q_3',
          input: `3\n[["PUT", 1, 1], ["PUT", 2, 2], ["PUT", 3, 3], ["PUT", 4, 4], ["GET", 1], ["GET", 3], ["GET", 4]]`,
          expectedOutput: `[-1, 3, 4]`,
          hidden: true,
          timeLimitMs: 2000,
          memoryLimitMb: 256,
        },
      ],
    };

    // 5. Assessments
    const asm1: Assessment = {
      id: 'asm_1',
      title: 'Full-Stack Core Algorithmic & Data Structures Assessment',
      description:
        'Comprehensive 60-minute coding challenge covering hash mapping, two-pointer string validation, and LRU cache architecture with live AI proctoring.',
      durationMinutes: 60,
      passingScore: 70,
      companyId: company.id,
      jobId: 'job_1',
      jobTitle: 'Senior Full-Stack Engineer (React & TypeScript)',
      questions: [q1, q2, q3],
      rules: [
        'Webcam & microphone must stay enabled throughout the exam.',
        'Leaving the browser window or switching tabs is recorded in the proctoring log.',
        'Copy-pasting and external AI assistance tools are blocked.',
        'Exam will automatically submit when the timer expires.',
      ],
      createdAt: now,
      updatedAt: now,
    };
    this.assessments.set(asm1.id, asm1);

    // 6. Candidates & Assignments
    const candidatesData = [
      {
        id: 'cand_1',
        name: 'Alex Chen',
        email: 'alex.chen@example.com',
        phone: '+1 (555) 234-5678',
        status: 'INVITED' as const,
        secretCode: 'CODE-AC88',
        companyId: company.id,
        jobId: 'job_1',
        jobTitle: 'Senior Full-Stack Engineer',
      },
      {
        id: 'cand_2',
        name: 'Sophia Martinez',
        email: 'sophia.m@example.com',
        phone: '+1 (555) 876-5432',
        status: 'IN_PROGRESS' as const,
        secretCode: 'CODE-SM21',
        companyId: company.id,
        jobId: 'job_1',
        jobTitle: 'Senior Full-Stack Engineer',
      },
      {
        id: 'cand_3',
        name: 'Liam Davis',
        email: 'liam.davis@example.com',
        phone: '+1 (555) 345-6789',
        status: 'COMPLETED' as const,
        secretCode: 'CODE-LD90',
        companyId: company.id,
        jobId: 'job_1',
        jobTitle: 'Senior Full-Stack Engineer',
      },
      {
        id: 'cand_4',
        name: 'Elena Rostova',
        email: 'elena.rostova@example.com',
        phone: '+1 (555) 901-2345',
        status: 'COMPLETED' as const,
        secretCode: 'CODE-ER44',
        companyId: company.id,
        jobId: 'job_1',
        jobTitle: 'Senior Full-Stack Engineer',
      },
      {
        id: 'cand_5',
        name: 'David Kim',
        email: 'david.kim@example.com',
        phone: '+1 (555) 456-7890',
        status: 'ELIGIBLE' as const,
        secretCode: 'CODE-DK55',
        companyId: company.id,
        jobId: 'job_2',
        jobTitle: 'Backend Platform & Cloud Systems Engineer',
      },
      {
        id: 'cand_6',
        name: 'Maya Patel',
        email: 'maya.patel@example.com',
        phone: '+1 (555) 678-9012',
        status: 'APPLIED' as const,
        secretCode: 'CODE-MP77',
        companyId: company.id,
        jobId: 'job_3',
        jobTitle: 'AI / ML Applied Systems Engineer',
      },
    ];

    candidatesData.forEach((c) => {
      const assignment: AssessmentCandidate = {
        id: `asgn_${c.id}`,
        assessmentId: asm1.id,
        assessmentTitle: asm1.title,
        candidateId: c.id,
        candidateName: c.name,
        candidateEmail: c.email,
        secretCode: c.secretCode,
        // The demo candidate who is shown taking the exam has no exam that could end, so a new invitation is possible.
        state: c.status === 'COMPLETED' ? 'COMPLETED' : 'INVITED',
        totalScore: c.id === 'cand_3' ? 100 : c.id === 'cand_4' ? 65 : undefined,
        integrityScore: c.id === 'cand_3' ? 98 : c.id === 'cand_4' ? 58 : undefined,
      };
      this.assignments.set(assignment.id, assignment);

      const candidate: Candidate = {
        id: c.id,
        name: c.name,
        email: c.email,
        phone: c.phone,
        status: c.status,
        companyId: c.companyId,
        jobId: c.jobId,
        jobTitle: c.jobTitle,
        createdAt: now,
        updatedAt: now,
        assignment,
      };
      this.candidates.set(candidate.id, candidate);
    });

    // 7. Seed completed sessions & reports for Liam Davis (High score, low risk) and Elena Rostova (Suspicious proctoring)
    this.seedCompletedCandidateLiam(now, asm1, q1, q2, q3);
    this.seedCompletedCandidateElena(now, asm1, q1, q2, q3);

    // 8. Audit logs
    const logs: AuditLog[] = [
      {
        id: 'aud_1',
        companyId: company.id,
        userName: 'Sarah Jenkins',
        action: 'CREATED_ASSESSMENT',
        entityType: 'Assessment',
        entityId: asm1.id,
        details: 'Created assessment: Full-Stack Core Algorithmic & Data Structures',
        createdAt: new Date(Date.now() - 86400000 * 2).toISOString(),
      },
      {
        id: 'aud_2',
        companyId: company.id,
        userName: 'Sarah Jenkins',
        action: 'ASSIGNED_CANDIDATES',
        entityType: 'Candidate',
        entityId: 'cand_1',
        details: 'Generated secret codes & sent exam invites to candidates',
        createdAt: new Date(Date.now() - 86400000).toISOString(),
      },
      {
        id: 'aud_3',
        companyId: company.id,
        userName: 'Liam Davis',
        action: 'EXAM_SUBMITTED',
        entityType: 'ExamSession',
        entityId: 'sess_cand_3',
        details: 'Submitted exam with score 100/100 and clean proctoring log',
        createdAt: new Date(Date.now() - 3600000 * 3).toISOString(),
      },
    ];
    logs.forEach((log) => this.auditLogs.set(log.id, log));
  }

  private seedCompletedCandidateLiam(
    now: string,
    asm: Assessment,
    q1: Question,
    q2: Question,
    q3: Question,
  ) {
    const sessId = 'sess_cand_3';
    const sub1: Submission = {
      id: 'sub_3_1',
      sessionId: sessId,
      questionId: q1.id,
      language: 'typescript',
      sourceCode: SEED_SOLUTIONS.q_1.typescript,
      status: 'ACCEPTED',
      score: 30,
      executionMs: 14,
      memoryMb: 24,
      testCaseResults: q1.testCases.map((tc) => ({
        testCaseId: tc.id,
        input: tc.input,
        expectedOutput: tc.expectedOutput,
        actualOutput: tc.expectedOutput,
        passed: true,
        hidden: tc.hidden,
        executionMs: 12,
      })),
      createdAt: now,
    };

    const sub2: Submission = {
      id: 'sub_3_2',
      sessionId: sessId,
      questionId: q2.id,
      language: 'typescript',
      sourceCode: SEED_SOLUTIONS.q_2.typescript,
      status: 'ACCEPTED',
      score: 35,
      executionMs: 18,
      memoryMb: 26,
      testCaseResults: q2.testCases.map((tc) => ({
        testCaseId: tc.id,
        input: tc.input,
        expectedOutput: tc.expectedOutput,
        actualOutput: tc.expectedOutput,
        passed: true,
        hidden: tc.hidden,
        executionMs: 16,
      })),
      createdAt: now,
    };

    const sub3: Submission = {
      id: 'sub_3_3',
      sessionId: sessId,
      questionId: q3.id,
      language: 'typescript',
      sourceCode: SEED_SOLUTIONS.q_3.typescript,
      status: 'ACCEPTED',
      score: 35,
      executionMs: 22,
      memoryMb: 28,
      testCaseResults: q3.testCases.map((tc) => ({
        testCaseId: tc.id,
        input: tc.input,
        expectedOutput: tc.expectedOutput,
        actualOutput: tc.expectedOutput,
        passed: true,
        hidden: tc.hidden,
        executionMs: 20,
      })),
      createdAt: now,
    };

    const procEvents: ProctoringEvent[] = [
      {
        id: 'pe_3_1',
        proctoringSessionId: 'proc_3',
        type: 'CAMERA_DISABLED',
        severity: 'LOW',
        occurredAt: new Date(Date.now() - 3600000 * 3 + 60000).toISOString(),
        metadata: { message: 'Camera permission initialized and stream verified' },
      },
    ];

    const procSession: ProctoringSession = {
      id: 'proc_3',
      examSessionId: sessId,
      startedAt: new Date(Date.now() - 3600000 * 3).toISOString(),
      endedAt: new Date(Date.now() - 3600000 * 2).toISOString(),
      trustScore: 98,
      violationsCount: {
        tabSwitches: 0,
        multipleFaces: 0,
        noFace: 0,
        audioAnomalies: 0,
        windowBlurs: 0,
        fullscreenExits: 0,
        copyPastes: 0,
        cameraInterruptions: 0,
        devtoolsAttempts: 0,
      },
      strikes: 0,
      monitoring: { monitoredSeconds: 3600, coveragePercent: 100, gaps: [] },
      events: procEvents,
    };

    const session: ExamSession = {
      id: sessId,
      assignmentId: 'asgn_cand_3',
      candidateId: 'cand_3',
      candidateName: 'Liam Davis',
      candidateEmail: 'liam.davis@example.com',
      assessmentId: asm.id,
      assessmentTitle: asm.title,
      durationMinutes: 60,
      state: 'COMPLETED',
      startedAt: new Date(Date.now() - 3600000 * 3).toISOString(),
      submittedAt: new Date(Date.now() - 3600000 * 2).toISOString(),
      submissions: {
        [q1.id]: sub1,
        [q2.id]: sub2,
        [q3.id]: sub3,
      },
      proctoringSession: procSession,
      totalScore: 100,
      maxScore: 100,
    };
    this.examSessions.set(session.id, session);

    const report: CandidateReport = {
      candidate: this.candidates.get('cand_3')!,
      job: this.jobs.get('job_1'),
      assessment: asm,
      assignment: this.assignments.get('asgn_cand_3')!,
      session,
      summary: {
        finalScore: 100,
        maxScore: 100,
        percentage: 100,
        passed: true,
        timeSpentMinutes: 44,
        integrityScore: 98,
        integrityRisk: 'LOW',
        submissionsCount: 3,
        totalViolations: 0,
      },
      decision: {
        status: 'SHORTLISTED',
        notes: 'Outstanding performance across all algorithmic questions. Clean proctoring audit.',
        updatedBy: 'Sarah Jenkins',
        updatedAt: now,
      },
    };
    this.candidateReports.set(report.assignment.id, report);
  }

  private seedCompletedCandidateElena(
    now: string,
    asm: Assessment,
    q1: Question,
    q2: Question,
    q3: Question,
  ) {
    const sessId = 'sess_cand_4';
    const sub1: Submission = {
      id: 'sub_4_1',
      sessionId: sessId,
      questionId: q1.id,
      language: 'javascript',
      sourceCode: SEED_SOLUTIONS.q_1.javascript,
      status: 'ACCEPTED',
      score: 30,
      executionMs: 15,
      memoryMb: 25,
      testCaseResults: q1.testCases.map((tc) => ({
        testCaseId: tc.id,
        input: tc.input,
        expectedOutput: tc.expectedOutput,
        actualOutput: tc.expectedOutput,
        passed: true,
        hidden: tc.hidden,
        executionMs: 12,
      })),
      createdAt: now,
    };

    const sub2: Submission = {
      id: 'sub_4_2',
      sessionId: sessId,
      questionId: q2.id,
      language: 'javascript',
      sourceCode: SEED_SOLUTIONS.q_2.javascript,
      status: 'ACCEPTED',
      score: 35,
      executionMs: 19,
      memoryMb: 27,
      testCaseResults: q2.testCases.map((tc) => ({
        testCaseId: tc.id,
        input: tc.input,
        expectedOutput: tc.expectedOutput,
        actualOutput: tc.expectedOutput,
        passed: true,
        hidden: tc.hidden,
        executionMs: 18,
      })),
      createdAt: now,
    };

    const sub3: Submission = {
      id: 'sub_4_3',
      sessionId: sessId,
      questionId: q3.id,
      language: 'javascript',
      sourceCode: `// Attempted solution with partial test cases
function solution(capacity, ops) {
  return [1, -1];
}`,
      status: 'WRONG_ANSWER',
      score: 0,
      executionMs: 25,
      memoryMb: 30,
      testCaseResults: [
        {
          testCaseId: 'tc_3_1',
          input: '2\n[...]',
          expectedOutput: '[1, -1, 3]',
          actualOutput: '[1, -1]',
          passed: false,
          hidden: false,
          executionMs: 20,
        },
      ],
      createdAt: now,
    };

    const procEvents: ProctoringEvent[] = [
      {
        id: 'pe_4_1',
        proctoringSessionId: 'proc_4',
        type: 'TAB_SWITCH',
        severity: 'HIGH',
        occurredAt: new Date(Date.now() - 7200000 + 400000).toISOString(),
        metadata: { durationSeconds: 12, target: 'External Browser Tab' },
      },
      {
        id: 'pe_4_2',
        proctoringSessionId: 'proc_4',
        type: 'MULTIPLE_FACES',
        severity: 'CRITICAL',
        occurredAt: new Date(Date.now() - 7200000 + 900000).toISOString(),
        evidenceUrl: 'snapshot_multiple_faces_incident.jpg',
        metadata: { facesDetected: 2, confidence: 0.94 },
      },
      {
        id: 'pe_4_3',
        proctoringSessionId: 'proc_4',
        type: 'WINDOW_BLUR',
        severity: 'MEDIUM',
        occurredAt: new Date(Date.now() - 7200000 + 1400000).toISOString(),
        metadata: { message: 'Lost window focus for 18 seconds' },
      },
      {
        id: 'pe_4_4',
        proctoringSessionId: 'proc_4',
        type: 'VOICE_DETECTED',
        severity: 'HIGH',
        occurredAt: new Date(Date.now() - 7200000 + 1800000).toISOString(),
        metadata: { decibels: 78, frequency: 'Human speech bandwidth' },
      },
      {
        id: 'pe_4_5',
        proctoringSessionId: 'proc_4',
        type: 'COPY_PASTE_ATTEMPT',
        severity: 'MEDIUM',
        occurredAt: new Date(Date.now() - 7200000 + 2200000).toISOString(),
        metadata: { characters: 245, intercepted: true },
      },
    ];

    const procSession: ProctoringSession = {
      id: 'proc_4',
      examSessionId: sessId,
      startedAt: new Date(Date.now() - 7200000).toISOString(),
      endedAt: new Date(Date.now() - 3600000).toISOString(),
      trustScore: 58,
      violationsCount: {
        tabSwitches: 3,
        multipleFaces: 1,
        noFace: 0,
        audioAnomalies: 2,
        windowBlurs: 2,
        fullscreenExits: 1,
        copyPastes: 2,
        cameraInterruptions: 0,
        devtoolsAttempts: 0,
      },
      strikes: 5,
      endedByStrikes: true,
      monitoring: { monitoredSeconds: 3600, coveragePercent: 100, gaps: [] },
      events: procEvents,
    };

    const session: ExamSession = {
      id: sessId,
      assignmentId: 'asgn_cand_4',
      candidateId: 'cand_4',
      candidateName: 'Elena Rostova',
      candidateEmail: 'elena.rostova@example.com',
      assessmentId: asm.id,
      assessmentTitle: asm.title,
      durationMinutes: 60,
      state: 'COMPLETED',
      startedAt: new Date(Date.now() - 7200000).toISOString(),
      submittedAt: new Date(Date.now() - 3600000).toISOString(),
      submissions: {
        [q1.id]: sub1,
        [q2.id]: sub2,
        [q3.id]: sub3,
      },
      proctoringSession: procSession,
      totalScore: 65,
      maxScore: 100,
    };
    this.examSessions.set(session.id, session);

    const report: CandidateReport = {
      candidate: this.candidates.get('cand_4')!,
      job: this.jobs.get('job_1'),
      assessment: asm,
      assignment: this.assignments.get('asgn_cand_4')!,
      session,
      summary: {
        finalScore: 65,
        maxScore: 100,
        percentage: 65,
        passed: false,
        timeSpentMinutes: 58,
        integrityScore: 58,
        integrityRisk: 'HIGH',
        submissionsCount: 3,
        totalViolations: 9,
      },
      decision: {
        status: 'RE_EXAM_REQUESTED',
        notes:
          'Flagged due to multiple detected tab switches and secondary face presence during Section 2.',
        updatedBy: 'Sarah Jenkins',
        updatedAt: now,
      },
    };
    this.candidateReports.set(report.assignment.id, report);
  }
}

export const db = new Database();
