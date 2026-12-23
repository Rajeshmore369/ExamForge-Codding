import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Question } from '@platform/shared';
import { starterCodeOf, typeOf } from '../src/starters';

const question = (javascript: string | undefined, tests: [string, string][], own = {}): Question => ({
  id: 'q',
  title: 'T',
  description: 'D',
  difficulty: 'Easy',
  marks: 1,
  createdAt: '',
  starterCode: { javascript, ...own },
  testCases: tests.map(([input, expectedOutput], i) => ({
    id: String(i), questionId: 'q', input, expectedOutput, hidden: false, timeLimitMs: 2000, memoryLimitMb: 256,
  })),
});
const signature = (code?: string) => code?.split('\n').find((line) => line.includes('solution('))?.trim();
const signatures = (q: Question) => {
  const { java, c, cpp } = starterCodeOf(q);
  return [java, c, cpp].map(signature);
};

test('finds one type for all test cases', () => {
  const cases: [unknown[], string, number][] = [
    [[1, 2], 'int', 0],
    [[1, 3e9], 'long', 0],
    [[1, 0.5], 'double', 0],
    [[true], 'bool', 0],
    [[[], []], 'int', 1],
    [[[], ['a']], 'string', 1],
    [[[['PUT', 1, 1]], [['GET', 1]]], 'string', 2],
    [[[[[1]]]], 'string', 0],
    [[[1], 2], 'string', 0],
    [[{ a: 1 }], 'string', 0],
    [[null], 'string', 0],
  ];
  for (const [values, scalar, depth] of cases) assert.deepEqual(typeOf(values), { scalar, depth }, JSON.stringify(values));
});

test('makes typed starter code with the names of the question', () => {
  assert.deepEqual(signatures(question('function solution(nums, target) {}', [['[1, 2]\n3', '[0, 1]']])), [
    'public int[] solution(int[] nums, int target) {',
    'int* solution(int* nums, int numsSize, int target, int* returnSize) {',
    'vector<int> solution(vector<int>& nums, int target) {',
  ]);
  assert.deepEqual(signatures(question('function solution(grid) {}', [['[["a"]]', '[["a"]]']])), [
    'public String[][] solution(String[][] grid) {',
    'char*** solution(char*** grid, int gridSize, int* gridColSize, int* returnSize, int** returnColumnSizes) {',
    'vector<vector<string>> solution(vector<vector<string>>& grid) {',
  ]);
});

test('does not use names that would not compile, and works without inputs', () => {
  for (const js of ['function solution(char, b) {}', 'function solution(input) {}', 'function solution({ a }, b) {}', undefined]) {
    assert.equal(signatures(question(js, [['1\n2', 'yes']]))[0], 'public String solution(int input1, int input2) {');
  }
  assert.deepEqual(signatures(question(undefined, [['', 'true']])), ['public boolean solution() {', 'bool solution(void) {', 'bool solution() {']);
});

test('keeps the starter code that staff wrote', () => {
  const starters = starterCodeOf(question('function solution(a) {}', [['1', '2']], { java: 'class Solution { /* mine */ }', c: ' ' }));
  assert.equal(starters.java, 'class Solution { /* mine */ }');
  assert.equal(signature(starters.c), 'int solution(int a) {');
});
