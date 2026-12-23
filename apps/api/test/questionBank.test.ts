import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { NewCodingQuestion } from '@platform/shared';
import { fromBank, QUESTION_BANK } from '../src/questionBank';
import { newQuestionSchema } from '../src/questions';

// One correct answer for each coding question in the bank. They prove that the expected outputs are right.
const SOLUTIONS: Record<string, (...args: any[]) => unknown> = {
  'code-fizzbuzz': (n) =>
    Array.from({ length: n }, (_, i) => ((i + 1) % 3 ? '' : 'Fizz') + ((i + 1) % 5 ? '' : 'Buzz') || String(i + 1)),
  'code-second-largest': (nums) => [...new Set<number>(nums)].sort((a, b) => b - a)[1] ?? -1,
  'code-two-sum': (nums: number[], target) => {
    const pairs = nums.flatMap((a, i) => nums.flatMap((b, j) => (i < j && a + b === target ? [[i, j]] : [])));
    assert.equal(pairs.length, 1, 'the question promises exactly one solution');
    return pairs[0];
  },
  'code-parentheses': (s: string) => {
    let left = s;
    for (let before = ''; before !== left; ) [before, left] = [left, left.replace(/\(\)|\[\]|\{\}/g, '')];
    return left === '';
  },
  'code-longest-substring': (s: string) => {
    let best = 0;
    for (let i = 0; i < s.length; i++)
      for (let j = i + 1; j <= s.length; j++) if (new Set(s.slice(i, j)).size === j - i) best = Math.max(best, j - i);
    return best;
  },
  'code-merge-intervals': (intervals: number[][]) => {
    const merged: number[][] = [];
    for (const [start, end] of [...intervals].sort((a, b) => a[0] - b[0])) {
      const last = merged.at(-1);
      if (last && start <= last[1]) last[1] = Math.max(last[1], end);
      else merged.push([start, end]);
    }
    return merged;
  },
  'code-top-words': (words: string[], k) => {
    const count = (w: string) => words.filter((x) => x === w).length;
    return [...new Set(words)].sort((a, b) => count(b) - count(a) || (a < b ? -1 : 1)).slice(0, k);
  },
  'code-lru-cache': (capacity, ops: [string, number, number][]) => {
    let entries: [number, number][] = [];
    return ops.flatMap(([op, key, value]) => {
      const found = entries.find(([k]) => k === key);
      if (op === 'GET' && !found) return [-1];
      entries = [...entries.filter(([k]) => k !== key), [key, op === 'GET' ? found![1] : value] as [number, number]].slice(-capacity);
      return op === 'GET' ? [found![1]] : [];
    });
  },
};

const { questions, templates } = QUESTION_BANK;

test('every bank question is valid and has its own id', () => {
  assert.equal(new Set(questions.map((q) => q.id)).size, questions.length);
  for (const q of questions) {
    const result = newQuestionSchema.safeParse(q);
    assert.ok(result.success, `${q.id}: ${result.error?.message}`);
  }
});

test('the expected outputs of the coding questions are right', () => {
  const coding = questions.filter((q): q is typeof q & NewCodingQuestion => q.type === 'CODING');
  assert.deepEqual(coding.map((q) => q.id).sort(), Object.keys(SOLUTIONS).sort());
  for (const q of coding) {
    assert.ok(q.testCases.some((tc) => tc.hidden) && q.testCases.some((tc) => !tc.hidden), q.id);
    for (const tc of q.testCases) {
      const args = tc.input.split('\n').map((line) => JSON.parse(line));
      assert.deepEqual(SOLUTIONS[q.id](...args), JSON.parse(tc.expectedOutput), `${q.id}: ${tc.input}`);
    }
  }
});

test('every ready-made test mixes both question types and uses only bank questions', () => {
  for (const { id, questionIds } of templates) {
    const chosen = fromBank(questionIds);
    assert.equal(chosen.length, questionIds.length, id);
    assert.deepEqual(new Set(chosen.map((q) => q.type)), new Set(['MCQ', 'CODING']), id);
  }
});
