import { randomBytes } from 'crypto';
import { isProduction } from './env';
import { hashPasswordSync } from './password';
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
  CandidateReport,
} from '@platform/shared';

/** Password for the demo staff accounts. Without one in production, those accounts cannot sign in. */
function demoPasswordHash(): string | undefined {
  let password = process.env.SEED_PASSWORD;
  if (!password && !isProduction) {
    password = randomBytes(12).toString('base64url');
    console.log(`\n🔑 Demo staff password for this run: ${password}\n   Set SEED_PASSWORD in .env to choose your own.\n`);
  }
  return password ? hashPasswordSync(password) : undefined;
}

const DEMO_PASSWORD_HASH = demoPasswordHash();

export class MemoryDatabase {
  companies: Map<string, Company> = new Map();
  users: Map<string, User> = new Map();
  // Kept apart from users so a hash can never be returned with a user record.
  passwordHashes: Map<string, string> = new Map();
  jobs: Map<string, Job> = new Map();
  candidates: Map<string, Candidate> = new Map();
  assessments: Map<string, Assessment> = new Map();
  questions: Map<string, Question> = new Map();
  assignments: Map<string, AssessmentCandidate> = new Map();
  examSessions: Map<string, ExamSession> = new Map();
  auditLogs: AuditLog[] = [];
  candidateReports: Map<string, CandidateReport> = new Map();

  constructor() {
    this.seed();
  }

  public reset() {
    this.companies.clear();
    this.users.clear();
    this.passwordHashes.clear();
    this.jobs.clear();
    this.candidates.clear();
    this.assessments.clear();
    this.questions.clear();
    this.assignments.clear();
    this.examSessions.clear();
    this.auditLogs = [];
    this.candidateReports.clear();
    this.seed();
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
    users.forEach((u) => {
      this.users.set(u.id, u);
      if (DEMO_PASSWORD_HASH) this.passwordHashes.set(u.id, DEMO_PASSWORD_HASH);
    });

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
  const map = new Map();
  for (let j = 0; j < nums.length; j++) {
    const val = nums[j];
    if (map.has(val - target)) return [map.get(val - target), j];
    if (map.has(val + target)) return [map.get(val + target), j];
    if (!map.has(val)) map.set(val, j);
  }
  return [-1, -1];
}`,
        typescript: `function solution(nums: number[], target: number): [number, number] {
  // Your code here
  const map = new Map<number, number>();
  for (let j = 0; j < nums.length; j++) {
    const val = nums[j];
    if (map.has(val - target)) return [map.get(val - target)!, j];
    if (map.has(val + target)) return [map.get(val + target)!, j];
    if (!map.has(val)) map.set(val, j);
  }
  return [-1, -1];
}`,
        python: `def solution(nums, target):
    seen = {}
    for j, val in enumerate(nums):
        if (val - target) in seen:
            return [seen[val - target], j]
        if (val + target) in seen:
            return [seen[val + target], j]
        if val not in seen:
            seen[val] = j
    return [-1, -1]`,
        cpp: `// C++ starter
vector<int> solution(vector<int>& nums, int target) {
    // Return indices {i, j}
    return {-1, -1};
}`,
        java: `// Java starter
public class Solution {
    public static int[] solution(int[] nums, int target) {
        return new int[]{-1, -1};
    }
}`,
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
  function check(left, right, removesLeft) {
    while (left < right) {
      if (s[left] === s[right]) {
        left++;
        right--;
      } else {
        if (removesLeft === 0) return false;
        return check(left + 1, right, removesLeft - 1) || check(left, right - 1, removesLeft - 1);
      }
    }
    return true;
  }
  return check(0, s.length - 1, k);
}`,
        typescript: `function solution(s: string, k: number): boolean {
  function check(left: number, right: number, removesLeft: number): boolean {
    while (left < right) {
      if (s[left] === s[right]) {
        left++;
        right--;
      } else {
        if (removesLeft === 0) return false;
        return check(left + 1, right, removesLeft - 1) || check(left, right - 1, removesLeft - 1);
      }
    }
    return true;
  }
  return check(0, s.length - 1, k);
}`,
        python: `def solution(s: str, k: int) -> bool:
    def check(left, right, rem):
        while left < right:
            if s[left] == s[right]:
                left += 1
                right -= 1
            else:
                if rem == 0:
                    return False
                return check(left + 1, right, rem - 1) or check(left, right - 1, rem - 1)
        return True
    return check(0, len(s) - 1, k)`,
        cpp: `// C++ starter
bool solution(string s, int k) {
    return true;
}`,
        java: `// Java starter
public class Solution {
    public static boolean solution(String s, int k) {
        return true;
    }
}`,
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
  const cache = new Map();
  const results = [];

  for (const op of ops) {
    const type = op[0];
    if (type === 'GET') {
      const key = op[1];
      if (!cache.has(key)) {
        results.push(-1);
      } else {
        const val = cache.get(key);
        cache.delete(key);
        cache.set(key, val);
        results.push(val);
      }
    } else if (type === 'PUT') {
      const key = op[1];
      const val = op[2];
      if (cache.has(key)) {
        cache.delete(key);
      } else if (cache.size >= capacity) {
        const oldestKey = cache.keys().next().value;
        cache.delete(oldestKey);
      }
      cache.set(key, val);
    }
  }
  return results;
}`,
        typescript: `function solution(capacity: number, ops: Array<[string, number, number?]>): number[] {
  const cache = new Map<number, number>();
  const results: number[] = [];

  for (const op of ops) {
    const type = op[0];
    if (type === 'GET') {
      const key = op[1];
      if (!cache.has(key)) {
        results.push(-1);
      } else {
        const val = cache.get(key)!;
        cache.delete(key);
        cache.set(key, val);
        results.push(val);
      }
    } else if (type === 'PUT') {
      const key = op[1];
      const val = op[2]!;
      if (cache.has(key)) {
        cache.delete(key);
      } else if (cache.size >= capacity) {
        const oldestKey = cache.keys().next().value;
        if (oldestKey !== undefined) cache.delete(oldestKey);
      }
      cache.set(key, val);
    }
  }
  return results;
}`,
        python: `def solution(capacity, ops):
    from collections import OrderedDict
    cache = OrderedDict()
    results = []
    for op in ops:
        t = op[0]
        if t == "GET":
            k = op[1]
            if k in cache:
                cache.move_to_end(k)
                results.append(cache[k])
            else:
                results.append(-1)
        elif t == "PUT":
            k, v = op[1], op[2]
            if k in cache:
                cache.move_to_end(k)
            cache[k] = v
            if len(cache) > capacity:
                cache.popitem(last=False)
    return results`,
        cpp: `// C++ starter
vector<int> solution(int capacity, vector<vector<string>>& ops) {
    return {};
}`,
        java: `// Java starter
public class Solution {
    public static int[] solution(int capacity, Object[][] ops) {
        return new int[]{};
    }
}`,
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

    [q1, q2, q3].forEach((q) => this.questions.set(q.id, q));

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
        state:
          c.status === 'COMPLETED'
            ? 'COMPLETED'
            : c.status === 'IN_PROGRESS'
            ? 'IN_PROGRESS'
            : 'INVITED',
        totalScore: c.id === 'cand_3' ? 100 : c.id === 'cand_4' ? 65 : undefined,
        integrityScore: c.id === 'cand_3' ? 98 : c.id === 'cand_4' ? 58 : undefined,
      };
      this.assignments.set(c.secretCode, assignment);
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
    this.auditLogs.push(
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
    );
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
      sourceCode: q1.starterCode?.typescript || '',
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
      sourceCode: q2.starterCode?.typescript || '',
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
      sourceCode: q3.starterCode?.typescript || '',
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
      },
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
    this.candidateReports.set('cand_3', report);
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
      sourceCode: q1.starterCode?.javascript || '',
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
      sourceCode: q2.starterCode?.javascript || '',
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
      },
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
    this.candidateReports.set('cand_4', report);
  }
}

export const db = new MemoryDatabase();
