'use client';

import React, { useState } from 'react';
import {
  Code2,
  Plus,
  Clock,
  Award,
  Layers,
  CheckCircle,
  Eye,
  FileCode,
  ChevronDown,
  ChevronUp,
  Trash2,
  BookOpen,
  Sparkles,
  Zap,
  HelpCircle,
  X,
} from 'lucide-react';
import { Assessment, Question, Job } from '@platform/shared';

interface AssessmentsViewProps {
  assessments: Assessment[];
  jobs: Job[];
  onCreateAssessment: (asm: Partial<Assessment>) => Promise<void>;
  onAddQuestion: (assessmentId: string, q: Partial<Question>) => Promise<void>;
  onRemoveQuestion?: (assessmentId: string, questionId: string) => Promise<void>;
}

// Pre-built curated Question Bank Library templates
const QUESTION_BANK_TEMPLATES: Partial<Question>[] = [
  {
    title: 'Two Sum Target Index',
    difficulty: 'Easy',
    marks: 25,
    description: `Given an array of integers \`nums\` and an integer \`target\`, return indices of the two numbers such that they add up to target.\n\nYou may assume that each input would have exactly one solution, and you may not use the same element twice.`,
    inputFormat: 'Line 1: Array of integers nums. Line 2: target integer',
    outputFormat: 'Array of 2 indices [index1, index2]',
    starterCode: {
      javascript: `function twoSum(nums, target) {\n  const map = new Map();\n  for (let i = 0; i < nums.length; i++) {\n    const complement = target - nums[i];\n    if (map.has(complement)) return [map.get(complement), i];\n    map.set(nums[i], i);\n  }\n  return [];\n}`,
      typescript: `function twoSum(nums: number[], target: number): number[] {\n  const map = new Map<number, number>();\n  for (let i = 0; i < nums.length; i++) {\n    const complement = target - nums[i];\n    if (map.has(complement)) return [map.get(complement)!, i];\n    map.set(nums[i], i);\n  }\n  return [];\n}`,
      python: `def two_sum(nums, target):\n    seen = {}\n    for i, num in enumerate(nums):\n        if target - num in seen:\n            return [seen[target - num], i]\n        seen[num] = i\n    return []`,
    },
    testCases: [
      {
        id: 'tc_ts_1',
        questionId: 'template',
        input: '[2, 7, 11, 15]\n9',
        expectedOutput: '[0, 1]',
        hidden: false,
        timeLimitMs: 2000,
        memoryLimitMb: 256,
      },
      {
        id: 'tc_ts_2',
        questionId: 'template',
        input: '[3, 2, 4]\n6',
        expectedOutput: '[1, 2]',
        hidden: false,
        timeLimitMs: 2000,
        memoryLimitMb: 256,
      },
      {
        id: 'tc_ts_3',
        questionId: 'template',
        input: '[11, 15, 3, 7]\n18',
        expectedOutput: '[0, 3]',
        hidden: true,
        timeLimitMs: 2000,
        memoryLimitMb: 256,
      },
    ],
  },
  {
    title: 'Valid Parentheses Validator',
    difficulty: 'Easy',
    marks: 25,
    description: `Given a string \`s\` containing just the characters '(', ')', '{', '}', '[' and ']', determine if the input string is valid.\n\nAn input string is valid if open brackets are closed by the same type of brackets and in the correct order.`,
    inputFormat: 'Single string s',
    outputFormat: 'boolean (true or false)',
    starterCode: {
      javascript: `function isValid(s) {\n  const stack = [];\n  const map = { ')': '(', '}': '{', ']': '[' };\n  for (let c of s) {\n    if (map[c]) {\n      if (stack.pop() !== map[c]) return false;\n    } else {\n      stack.push(c);\n    }\n  }\n  return stack.length === 0;\n}`,
      typescript: `function isValid(s: string): boolean {\n  const stack: string[] = [];\n  const map: Record<string, string> = { ')': '(', '}': '{', ']': '[' };\n  for (const c of s) {\n    if (map[c]) {\n      if (stack.pop() !== map[c]) return false;\n    } else {\n      stack.push(c);\n    }\n  }\n  return stack.length === 0;\n}`,
      python: `def is_valid(s: str) -> bool:\n    stack = []\n    mapping = {')': '(', '}': '{', ']': '['}\n    for char in s:\n        if char in mapping:\n            if not stack or stack.pop() != mapping[char]:\n                return False\n        else:\n            stack.append(char)\n    return not stack`,
    },
    testCases: [
      {
        id: 'tc_vp_1',
        questionId: 'template',
        input: '()[]{}',
        expectedOutput: 'true',
        hidden: false,
        timeLimitMs: 2000,
        memoryLimitMb: 256,
      },
      {
        id: 'tc_vp_2',
        questionId: 'template',
        input: '(]',
        expectedOutput: 'false',
        hidden: false,
        timeLimitMs: 2000,
        memoryLimitMb: 256,
      },
      {
        id: 'tc_vp_3',
        questionId: 'template',
        input: '({[()]})',
        expectedOutput: 'true',
        hidden: true,
        timeLimitMs: 2000,
        memoryLimitMb: 256,
      },
    ],
  },
  {
    title: 'Longest Substring Without Repeating Characters',
    difficulty: 'Medium',
    marks: 35,
    description: `Given a string \`s\`, find the length of the longest substring without repeating characters.`,
    inputFormat: 'String s',
    outputFormat: 'Integer representing the length of the longest substring',
    starterCode: {
      javascript: `function lengthOfLongestSubstring(s) {\n  let maxLen = 0, start = 0;\n  const map = new Map();\n  for (let i = 0; i < s.length; i++) {\n    if (map.has(s[i]) && map.get(s[i]) >= start) {\n      start = map.get(s[i]) + 1;\n    }\n    map.set(s[i], i);\n    maxLen = Math.max(maxLen, i - start + 1);\n  }\n  return maxLen;\n}`,
      typescript: `function lengthOfLongestSubstring(s: string): number {\n  let maxLen = 0, start = 0;\n  const map = new Map<string, number>();\n  for (let i = 0; i < s.length; i++) {\n    if (map.has(s[i]) && (map.get(s[i]) as number) >= start) {\n      start = (map.get(s[i]) as number) + 1;\n    }\n    map.set(s[i], i);\n    maxLen = Math.max(maxLen, i - start + 1);\n  }\n  return maxLen;\n}`,
      python: `def length_of_longest_substring(s: str) -> int:\n    seen = {}\n    max_len = start = 0\n    for i, ch in enumerate(s):\n        if ch in seen and seen[ch] >= start:\n            start = seen[ch] + 1\n        seen[ch] = i\n        max_len = max(max_len, i - start + 1)\n    return max_len`,
    },
    testCases: [
      {
        id: 'tc_ls_1',
        questionId: 'template',
        input: 'abcabcbb',
        expectedOutput: '3',
        hidden: false,
        timeLimitMs: 2000,
        memoryLimitMb: 256,
      },
      {
        id: 'tc_ls_2',
        questionId: 'template',
        input: 'bbbbb',
        expectedOutput: '1',
        hidden: false,
        timeLimitMs: 2000,
        memoryLimitMb: 256,
      },
      {
        id: 'tc_ls_3',
        questionId: 'template',
        input: 'pwwkew',
        expectedOutput: '3',
        hidden: true,
        timeLimitMs: 2000,
        memoryLimitMb: 256,
      },
    ],
  },
  {
    title: 'LRU Cache Design',
    difficulty: 'Hard',
    marks: 40,
    description: `Design a data structure that follows the constraints of a Least Recently Used (LRU) cache. Implement \`get\` and \`put\` in O(1) average time complexity.`,
    inputFormat: 'Commands and values',
    outputFormat: 'Sequence of returns',
    starterCode: {
      javascript: `class LRUCache {\n  constructor(capacity) {\n    this.capacity = capacity;\n    this.cache = new Map();\n  }\n  get(key) {\n    if (!this.cache.has(key)) return -1;\n    const val = this.cache.get(key);\n    this.cache.delete(key);\n    this.cache.set(key, val);\n    return val;\n  }\n  put(key, value) {\n    if (this.cache.has(key)) this.cache.delete(key);\n    else if (this.cache.size >= this.capacity) {\n      this.cache.delete(this.cache.keys().next().value);\n    }\n    this.cache.set(key, value);\n  }\n}`,
      typescript: `class LRUCache {\n  private capacity: number;\n  private cache = new Map<number, number>();\n  constructor(capacity: number) {\n    this.capacity = capacity;\n  }\n  get(key: number): number {\n    if (!this.cache.has(key)) return -1;\n    const val = this.cache.get(key)!;\n    this.cache.delete(key);\n    this.cache.set(key, val);\n    return val;\n  }\n  put(key: number, value: number): void {\n    if (this.cache.has(key)) this.cache.delete(key);\n    else if (this.cache.size >= this.capacity) {\n      this.cache.delete(this.cache.keys().next().value!);\n    }\n    this.cache.set(key, value);\n  }\n}`,
      python: `from collections import OrderedDict\n\nclass LRUCache:\n    def __init__(self, capacity: int):\n        self.capacity = capacity\n        self.cache = OrderedDict()\n    def get(self, key: int) -> int:\n        if key not in self.cache:\n            return -1\n        self.cache.move_to_end(key)\n        return self.cache[key]\n    def put(self, key: int, value: int) -> None:\n        if key in self.cache:\n            self.cache.move_to_end(key)\n        self.cache[key] = value\n        if len(self.cache) > self.capacity:\n            self.cache.popitem(last=False)`,
    },
    testCases: [
      {
        id: 'tc_lru_1',
        questionId: 'template',
        input: 'put(1,1), put(2,2), get(1)',
        expectedOutput: '1',
        hidden: false,
        timeLimitMs: 2000,
        memoryLimitMb: 256,
      },
      {
        id: 'tc_lru_2',
        questionId: 'template',
        input: 'put(3,3), get(2)',
        expectedOutput: '-1',
        hidden: true,
        timeLimitMs: 2000,
        memoryLimitMb: 256,
      },
    ],
  },
];

export const AssessmentsView: React.FC<AssessmentsViewProps> = ({
  assessments,
  jobs,
  onCreateAssessment,
  onAddQuestion,
  onRemoveQuestion,
}) => {
  const [selectedAsmId, setSelectedAsmId] = useState(assessments[0]?.id || '');
  const [showCreateAsmModal, setShowCreateAsmModal] = useState(false);
  const [showAddQModal, setShowAddQModal] = useState(false);
  const [showQuestionBankDrawer, setShowQuestionBankDrawer] = useState(false);
  const [expandedQId, setExpandedQId] = useState<string | null>(null);
  const [deletingQId, setDeletingQId] = useState<string | null>(null);

  // New Assessment Form
  const [asmTitle, setAsmTitle] = useState('');
  const [asmDesc, setAsmDesc] = useState('');
  const [duration, setDuration] = useState(60);
  const [passingScore, setPassingScore] = useState(70);
  const [jobId, setJobId] = useState(jobs[0]?.id || '');

  // Custom Question Form
  const [qTitle, setQTitle] = useState('');
  const [qDesc, setQDesc] = useState('');
  const [difficulty, setDifficulty] = useState<'Easy' | 'Medium' | 'Hard'>('Medium');
  const [marks, setMarks] = useState(30);
  const [inputFormat, setInputFormat] = useState('Standard input args');
  const [outputFormat, setOutputFormat] = useState('Result value');
  const [sampleInput, setSampleInput] = useState('[1, 2, 3]');
  const [sampleOutput, setSampleOutput] = useState('[1, 2, 3]');
  const [starterJs, setStarterJs] = useState('function solution(input) {\n  // Write solution\n  return input;\n}');

  const [loading, setLoading] = useState(false);

  const currentAsm = assessments.find((a) => a.id === selectedAsmId) || assessments[0];

  const handleCreateAsm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!asmTitle) return;
    setLoading(true);
    try {
      await onCreateAssessment({
        title: asmTitle,
        description: asmDesc,
        durationMinutes: Number(duration),
        passingScore: Number(passingScore),
        jobId,
      });
      setShowCreateAsmModal(false);
      setAsmTitle('');
      setAsmDesc('');
    } finally {
      setLoading(false);
    }
  };

  const handleAddQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qTitle || !currentAsm) return;
    setLoading(true);
    try {
      await onAddQuestion(currentAsm.id, {
        title: qTitle,
        description: qDesc,
        difficulty,
        marks: Number(marks),
        inputFormat,
        outputFormat,
        starterCode: {
          javascript: starterJs,
          typescript: starterJs,
          python: `def solution(input):\n    # Write solution\n    return input`,
        },
        testCases: [
          {
            id: `tc_${Date.now()}_pub`,
            questionId: 'temp',
            input: sampleInput,
            expectedOutput: sampleOutput,
            hidden: false,
            timeLimitMs: 2000,
            memoryLimitMb: 256,
          },
          {
            id: `tc_${Date.now()}_hid`,
            questionId: 'temp',
            input: sampleInput,
            expectedOutput: sampleOutput,
            hidden: true,
            timeLimitMs: 2000,
            memoryLimitMb: 256,
          },
        ],
      });
      setShowAddQModal(false);
      setQTitle('');
      setQDesc('');
    } finally {
      setLoading(false);
    }
  };

  const handleAddFromBank = async (template: Partial<Question>) => {
    if (!currentAsm) return;
    setLoading(true);
    try {
      await onAddQuestion(currentAsm.id, template);
      setShowQuestionBankDrawer(false);
    } finally {
      setLoading(false);
    }
  };

  const handleRemoveQuestion = async (questionId: string) => {
    if (!currentAsm || !onRemoveQuestion) return;
    setDeletingQId(questionId);
    try {
      await onRemoveQuestion(currentAsm.id, questionId);
    } finally {
      setDeletingQId(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <h1 style={{ fontSize: 22, fontWeight: 800, color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>
              Assessment Studio & Question Bank
            </h1>
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                padding: '2px 7px',
                borderRadius: 'var(--radius-xs)',
                background: 'var(--tag-bg)',
                color: 'var(--accent-primary)',
                border: '1px solid var(--tag-border)',
                fontFamily: 'monospace',
              }}
            >
              {assessments.length} ASSESSMENTS
            </span>
          </div>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>
            Manage coding challenges, configure hidden edge cases, and add or remove algorithmic questions.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10 }}>
          <button
            onClick={() => setShowQuestionBankDrawer(true)}
            className="sharp-button"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '8px 14px',
              borderRadius: 'var(--radius-xs)',
              background: 'var(--bg-card)',
              color: 'var(--accent-indigo)',
              border: '1px solid var(--accent-indigo)',
              fontSize: 12,
              fontWeight: 700,
            }}
          >
            <BookOpen size={15} /> Question Bank ({QUESTION_BANK_TEMPLATES.length})
          </button>

          <button
            onClick={() => setShowCreateAsmModal(true)}
            className="sharp-button"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '8px 16px',
              borderRadius: 'var(--radius-xs)',
              background: 'var(--accent-primary)',
              color: '#fff',
              border: 'none',
              fontSize: 12,
              fontWeight: 700,
              boxShadow: 'var(--glow-cyan)',
            }}
          >
            <Plus size={15} /> Create Assessment
          </button>
        </div>
      </div>

      {/* Main Studio Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: '320px 1fr', gap: 16 }}>
        {/* Left: Assessment Selector List */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            Assessments
          </div>
          {assessments.map((asm) => {
            const isSelected = (currentAsm?.id || '') === asm.id;
            const totalMarks = asm.questions.reduce((a, q) => a + q.marks, 0);
            return (
              <div
                key={asm.id}
                onClick={() => setSelectedAsmId(asm.id)}
                className="glass-panel"
                style={{
                  padding: '16px',
                  cursor: 'pointer',
                  borderRadius: 'var(--radius-sm)',
                  border: isSelected ? '1px solid var(--accent-primary)' : '1px solid var(--border-color)',
                  background: isSelected ? 'rgba(56, 189, 248, 0.08)' : 'var(--bg-card)',
                  transition: 'all 0.15s',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent-primary)', fontFamily: 'monospace' }}>
                    {asm.durationMinutes} MIN
                  </span>
                  <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)' }}>{totalMarks} MARKS</span>
                </div>
                <h3 style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 4 }}>{asm.title}</h3>
                <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 8, lineHeight: 1.3 }}>
                  {asm.questions.length} Questions Configured
                </p>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', display: 'flex', justifyContent: 'space-between' }}>
                  <span>Pass Threshold:</span>
                  <strong style={{ color: 'var(--accent-success)' }}>{asm.passingScore}%</strong>
                </div>
              </div>
            );
          })}
        </div>

        {/* Right: Questions Manager for Selected Assessment */}
        {currentAsm ? (
          <div className="glass-panel" style={{ padding: '20px', borderRadius: 'var(--radius-sm)', display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Assessment Details Bar */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                borderBottom: '1px solid var(--border-color)',
                paddingBottom: 14,
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <h2 style={{ fontSize: 18, fontWeight: 800, color: 'var(--text-primary)' }}>{currentAsm.title}</h2>
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      padding: '2px 6px',
                      borderRadius: 'var(--radius-xs)',
                      background: 'var(--bg-input)',
                      border: '1px solid var(--border-color)',
                      color: 'var(--text-muted)',
                      fontFamily: 'monospace',
                    }}
                  >
                    ID: {currentAsm.id}
                  </span>
                </div>
                <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2, maxWidth: 650 }}>
                  {currentAsm.description}
                </p>
                <div style={{ display: 'flex', gap: 16, marginTop: 10 }}>
                  <span style={{ fontSize: 12, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 4 }}>
                    <Clock size={13} color="var(--accent-primary)" /> {currentAsm.durationMinutes} min limit
                  </span>
                  <span style={{ fontSize: 12, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 4 }}>
                    <Award size={13} color="var(--accent-success)" /> {currentAsm.passingScore}% passing score
                  </span>
                  <span style={{ fontSize: 12, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 4 }}>
                    <Layers size={13} color="var(--accent-indigo)" /> {currentAsm.questions.length} questions
                  </span>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  onClick={() => setShowQuestionBankDrawer(true)}
                  className="sharp-button"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '7px 12px',
                    borderRadius: 'var(--radius-xs)',
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-secondary)',
                    fontSize: 12,
                    fontWeight: 600,
                  }}
                >
                  <BookOpen size={13} /> Add From Bank
                </button>
                <button
                  onClick={() => setShowAddQModal(true)}
                  className="sharp-button"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '7px 12px',
                    borderRadius: 'var(--radius-xs)',
                    background: 'var(--accent-primary)',
                    color: '#fff',
                    border: 'none',
                    fontSize: 12,
                    fontWeight: 700,
                  }}
                >
                  <Plus size={13} /> Custom Question
                </button>
              </div>
            </div>

            {/* Questions List */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Assessment Questions ({currentAsm.questions.length})
                </span>
                {currentAsm.questions.length === 0 && (
                  <span style={{ fontSize: 12, color: 'var(--accent-warning)' }}>No questions yet. Add one from the bank!</span>
                )}
              </div>

              {currentAsm.questions.map((q, index) => {
                const isExpanded = expandedQId === q.id;
                const publicCount = q.testCases?.filter((tc) => !tc.hidden).length || 0;
                const hiddenCount = q.testCases?.filter((tc) => tc.hidden).length || 0;
                const isDeleting = deletingQId === q.id;

                return (
                  <div
                    key={q.id || index}
                    style={{
                      borderRadius: 'var(--radius-xs)',
                      background: 'var(--bg-card)',
                      border: '1px solid var(--border-color)',
                      overflow: 'hidden',
                      transition: 'border-color 0.15s ease',
                    }}
                  >
                    <div
                      style={{
                        padding: '12px 16px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      }}
                    >
                      <div
                        onClick={() => setExpandedQId(isExpanded ? null : q.id)}
                        style={{ display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer', flex: 1 }}
                      >
                        <span
                          style={{
                            width: 26,
                            height: 26,
                            borderRadius: 'var(--radius-xs)',
                            background: 'var(--tag-bg)',
                            color: 'var(--accent-primary)',
                            border: '1px solid var(--tag-border)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontWeight: 800,
                            fontSize: 11,
                            fontFamily: 'monospace',
                          }}
                        >
                          Q{index + 1}
                        </span>

                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-primary)' }}>{q.title}</span>
                            <span
                              style={{
                                fontSize: 10,
                                fontWeight: 700,
                                padding: '1px 6px',
                                borderRadius: 'var(--radius-xs)',
                                background:
                                  q.difficulty === 'Easy'
                                    ? 'rgba(16, 185, 129, 0.12)'
                                    : q.difficulty === 'Medium'
                                    ? 'rgba(245, 158, 11, 0.12)'
                                    : 'rgba(239, 68, 68, 0.12)',
                                color:
                                  q.difficulty === 'Easy'
                                    ? '#34d399'
                                    : q.difficulty === 'Medium'
                                    ? '#fbbf24'
                                    : '#f87171',
                                border: `1px solid ${
                                  q.difficulty === 'Easy'
                                    ? 'rgba(16, 185, 129, 0.3)'
                                    : q.difficulty === 'Medium'
                                    ? 'rgba(245, 158, 11, 0.3)'
                                    : 'rgba(239, 68, 68, 0.3)'
                                }`,
                                textTransform: 'uppercase',
                                fontFamily: 'monospace',
                              }}
                            >
                              {q.difficulty}
                            </span>
                            <span style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                              {q.marks} Marks
                            </span>
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                            {publicCount} Public Test Cases • {hiddenCount} Hidden Evaluator Cases
                          </div>
                        </div>
                      </div>

                      {/* Right Action Icons: Delete & Expand */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        {onRemoveQuestion && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              if (window.confirm(`Are you sure you want to remove "${q.title}" from this assessment?`)) {
                                handleRemoveQuestion(q.id);
                              }
                            }}
                            disabled={isDeleting}
                            title="Remove Question"
                            style={{
                              padding: '5px 8px',
                              borderRadius: 'var(--radius-xs)',
                              background: 'transparent',
                              border: '1px solid transparent',
                              color: 'var(--text-muted)',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: 4,
                              fontSize: 11,
                              transition: 'all 0.15s ease',
                            }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.color = 'var(--accent-danger)';
                              e.currentTarget.style.borderColor = 'rgba(239, 68, 68, 0.3)';
                              e.currentTarget.style.background = 'rgba(239, 68, 68, 0.1)';
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.color = 'var(--text-muted)';
                              e.currentTarget.style.borderColor = 'transparent';
                              e.currentTarget.style.background = 'transparent';
                            }}
                          >
                            <Trash2 size={14} />
                            <span>{isDeleting ? 'Removing...' : 'Delete'}</span>
                          </button>
                        )}

                        <button
                          onClick={() => setExpandedQId(isExpanded ? null : q.id)}
                          style={{
                            background: 'transparent',
                            border: 'none',
                            color: 'var(--text-muted)',
                            cursor: 'pointer',
                            padding: 4,
                          }}
                        >
                          {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div
                        style={{
                          padding: '14px 16px',
                          borderTop: '1px solid var(--border-color)',
                          background: 'var(--bg-input)',
                        }}
                      >
                        <div style={{ marginBottom: 12 }}>
                          <h4 style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 4 }}>
                            Problem Statement:
                          </h4>
                          <pre
                            style={{
                              whiteSpace: 'pre-wrap',
                              fontSize: 12,
                              color: 'var(--text-primary)',
                              background: 'var(--bg-card)',
                              padding: 10,
                              borderRadius: 'var(--radius-xs)',
                              border: '1px solid var(--border-color)',
                              fontFamily: 'inherit',
                            }}
                          >
                            {q.description}
                          </pre>
                        </div>

                        {/* Test Cases Overview */}
                        <div>
                          <h4 style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 6 }}>
                            Test Case Suite ({q.testCases?.length || 0}):
                          </h4>
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                            {q.testCases?.map((tc, tcIdx) => (
                              <div
                                key={tc.id || tcIdx}
                                style={{
                                  padding: 8,
                                  borderRadius: 'var(--radius-xs)',
                                  background: 'var(--bg-card)',
                                  border: '1px solid var(--border-color)',
                                  fontSize: 11,
                                }}
                              >
                                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 2 }}>
                                  <strong style={{ color: 'var(--text-primary)' }}>Case #{tcIdx + 1}</strong>
                                  <span style={{ color: tc.hidden ? '#fbbf24' : '#34d399', fontWeight: 700, fontFamily: 'monospace' }}>
                                    {tc.hidden ? '🔒 HIDDEN' : '👁️ SAMPLE'}
                                  </span>
                                </div>
                                <div style={{ color: 'var(--text-muted)' }}>Input: <code>{tc.input.replace('\n', ' ')}</code></div>
                                <div style={{ color: 'var(--text-muted)' }}>Expected: <code>{tc.expectedOutput}</code></div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>

      {/* Question Bank Drawer / Modal */}
      {showQuestionBankDrawer && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.75)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 100,
            padding: 20,
          }}
        >
          <div
            className="glass-panel"
            style={{
              width: '100%',
              maxWidth: 720,
              maxHeight: '85vh',
              overflowY: 'auto',
              borderRadius: 'var(--radius-md)',
              padding: 24,
              border: '1px solid var(--border-color)',
              background: 'var(--bg-card)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <BookOpen size={20} color="var(--accent-indigo)" />
                <h3 style={{ fontSize: 18, fontWeight: 800, color: 'var(--text-primary)' }}>Question Bank Library</h3>
              </div>
              <button
                onClick={() => setShowQuestionBankDrawer(false)}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
              >
                <X size={20} />
              </button>
            </div>

            <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 16 }}>
              Select a pre-built algorithmic problem with verified test cases to immediately add to{' '}
              <strong style={{ color: 'var(--accent-primary)' }}>{currentAsm?.title}</strong>.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {QUESTION_BANK_TEMPLATES.map((tmpl, idx) => (
                <div
                  key={idx}
                  style={{
                    padding: 14,
                    borderRadius: 'var(--radius-xs)',
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-color)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <div style={{ flex: 1, paddingRight: 16 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                      <strong style={{ fontSize: 14, color: 'var(--text-primary)' }}>{tmpl.title}</strong>
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          padding: '1px 5px',
                          borderRadius: 'var(--radius-xs)',
                          background:
                            tmpl.difficulty === 'Easy'
                              ? 'rgba(16, 185, 129, 0.15)'
                              : tmpl.difficulty === 'Medium'
                              ? 'rgba(245, 158, 11, 0.15)'
                              : 'rgba(239, 68, 68, 0.15)',
                          color:
                            tmpl.difficulty === 'Easy'
                              ? '#34d399'
                              : tmpl.difficulty === 'Medium'
                              ? '#fbbf24'
                              : '#f87171',
                          fontFamily: 'monospace',
                        }}
                      >
                        {tmpl.difficulty}
                      </span>
                      <span style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                        {tmpl.marks} Marks
                      </span>
                    </div>
                    <p style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.3 }}>
                      {tmpl.description?.split('\n')[0]}
                    </p>
                  </div>

                  <button
                    onClick={() => handleAddFromBank(tmpl)}
                    disabled={loading}
                    className="sharp-button"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 4,
                      padding: '6px 12px',
                      borderRadius: 'var(--radius-xs)',
                      background: 'var(--accent-primary)',
                      color: '#fff',
                      border: 'none',
                      fontSize: 11,
                      fontWeight: 700,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <Plus size={13} /> Add to Assessment
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Create Custom Question Modal */}
      {showAddQModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.75)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 100,
            padding: 20,
          }}
        >
          <div
            className="glass-panel"
            style={{
              width: '100%',
              maxWidth: 620,
              maxHeight: '90vh',
              overflowY: 'auto',
              borderRadius: 'var(--radius-md)',
              padding: 24,
              border: '1px solid var(--border-color)',
              background: 'var(--bg-card)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h3 style={{ fontSize: 18, fontWeight: 800, color: 'var(--text-primary)' }}>
                Add Custom Coding Question
              </h3>
              <button
                onClick={() => setShowAddQModal(false)}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleAddQuestion} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>Problem Title</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Reverse Linked List"
                  value={qTitle}
                  onChange={(e) => setQTitle(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: 'var(--radius-xs)',
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)',
                    fontSize: 13,
                    marginTop: 4,
                  }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>Difficulty</label>
                  <select
                    value={difficulty}
                    onChange={(e) => setDifficulty(e.target.value as any)}
                    style={{
                      width: '100%',
                      padding: '8px 10px',
                      borderRadius: 'var(--radius-xs)',
                      background: 'var(--bg-input)',
                      border: '1px solid var(--border-color)',
                      color: 'var(--text-primary)',
                      fontSize: 13,
                      marginTop: 4,
                    }}
                  >
                    <option value="Easy">Easy</option>
                    <option value="Medium">Medium</option>
                    <option value="Hard">Hard</option>
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>Marks / Weight</label>
                  <input
                    type="number"
                    value={marks}
                    onChange={(e) => setMarks(Number(e.target.value))}
                    style={{
                      width: '100%',
                      padding: '8px 10px',
                      borderRadius: 'var(--radius-xs)',
                      background: 'var(--bg-input)',
                      border: '1px solid var(--border-color)',
                      color: 'var(--text-primary)',
                      fontSize: 13,
                      marginTop: 4,
                    }}
                  />
                </div>
              </div>

              <div>
                <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>Problem Description</label>
                <textarea
                  rows={4}
                  required
                  placeholder="Write clear instructions, input/output formats, and constraints..."
                  value={qDesc}
                  onChange={(e) => setQDesc(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: 'var(--radius-xs)',
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)',
                    fontSize: 13,
                    marginTop: 4,
                  }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>Sample Test Input</label>
                  <input
                    type="text"
                    value={sampleInput}
                    onChange={(e) => setSampleInput(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '8px 10px',
                      borderRadius: 'var(--radius-xs)',
                      background: 'var(--bg-input)',
                      border: '1px solid var(--border-color)',
                      color: 'var(--text-primary)',
                      fontSize: 12,
                      marginTop: 4,
                      fontFamily: 'monospace',
                    }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>Expected Output</label>
                  <input
                    type="text"
                    value={sampleOutput}
                    onChange={(e) => setSampleOutput(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '8px 10px',
                      borderRadius: 'var(--radius-xs)',
                      background: 'var(--bg-input)',
                      border: '1px solid var(--border-color)',
                      color: 'var(--text-primary)',
                      fontSize: 12,
                      marginTop: 4,
                      fontFamily: 'monospace',
                    }}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 10 }}>
                <button
                  type="button"
                  onClick={() => setShowAddQModal(false)}
                  style={{
                    padding: '8px 14px',
                    borderRadius: 'var(--radius-xs)',
                    background: 'transparent',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-secondary)',
                    fontSize: 12,
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="sharp-button"
                  style={{
                    padding: '8px 16px',
                    borderRadius: 'var(--radius-xs)',
                    background: 'var(--accent-primary)',
                    color: '#fff',
                    border: 'none',
                    fontSize: 12,
                    fontWeight: 700,
                  }}
                >
                  {loading ? 'Adding...' : 'Save Question'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Assessment Modal */}
      {showCreateAsmModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.75)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 100,
            padding: 20,
          }}
        >
          <div
            className="glass-panel"
            style={{
              width: '100%',
              maxWidth: 540,
              borderRadius: 'var(--radius-md)',
              padding: 24,
              border: '1px solid var(--border-color)',
              background: 'var(--bg-card)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h3 style={{ fontSize: 18, fontWeight: 800, color: 'var(--text-primary)' }}>Create New Assessment</h3>
              <button
                onClick={() => setShowCreateAsmModal(false)}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleCreateAsm} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>Assessment Title</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Backend Lead Coding Benchmark"
                  value={asmTitle}
                  onChange={(e) => setAsmTitle(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: 'var(--radius-xs)',
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)',
                    fontSize: 13,
                    marginTop: 4,
                  }}
                />
              </div>

              <div>
                <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>Description</label>
                <textarea
                  rows={3}
                  placeholder="Goals and instructions for the candidate..."
                  value={asmDesc}
                  onChange={(e) => setAsmDesc(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: 'var(--radius-xs)',
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)',
                    fontSize: 13,
                    marginTop: 4,
                  }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>Duration (Minutes)</label>
                  <input
                    type="number"
                    value={duration}
                    onChange={(e) => setDuration(Number(e.target.value))}
                    style={{
                      width: '100%',
                      padding: '8px 10px',
                      borderRadius: 'var(--radius-xs)',
                      background: 'var(--bg-input)',
                      border: '1px solid var(--border-color)',
                      color: 'var(--text-primary)',
                      fontSize: 13,
                      marginTop: 4,
                    }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>Passing Score (%)</label>
                  <input
                    type="number"
                    value={passingScore}
                    onChange={(e) => setPassingScore(Number(e.target.value))}
                    style={{
                      width: '100%',
                      padding: '8px 10px',
                      borderRadius: 'var(--radius-xs)',
                      background: 'var(--bg-input)',
                      border: '1px solid var(--border-color)',
                      color: 'var(--text-primary)',
                      fontSize: 13,
                      marginTop: 4,
                    }}
                  />
                </div>
              </div>

              <div>
                <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>Associate with Job Posting</label>
                <select
                  value={jobId}
                  onChange={(e) => setJobId(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: 'var(--radius-xs)',
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)',
                    fontSize: 13,
                    marginTop: 4,
                  }}
                >
                  {jobs.map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.title} ({j.department})
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 10 }}>
                <button
                  type="button"
                  onClick={() => setShowCreateAsmModal(false)}
                  style={{
                    padding: '8px 14px',
                    borderRadius: 'var(--radius-xs)',
                    background: 'transparent',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-secondary)',
                    fontSize: 12,
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="sharp-button"
                  style={{
                    padding: '8px 16px',
                    borderRadius: 'var(--radius-xs)',
                    background: 'var(--accent-primary)',
                    color: '#fff',
                    border: 'none',
                    fontSize: 12,
                    fontWeight: 700,
                  }}
                >
                  {loading ? 'Creating...' : 'Create Assessment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
