// Solves every ready-made question in Java, C and C++, starting from the starter code that candidates get.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { Question } from '@platform/shared';
import { fromBank, QUESTION_BANK } from '../../api/src/questionBank';
import { buildQuestion } from '../../api/src/questions';
import { parseInput } from '../../api/src/sandbox';
import { starterCodeOf } from '../../api/src/starters';
import { execute, prepare } from '../src/execute';

type Bodies = Record<'java' | 'c' | 'cpp', string>;
const SOLUTIONS: Record<string, Bodies> = {
  'code-fizzbuzz': {
    java: 'String[] r = new String[n]; for (int i = 1; i <= n; i++) r[i-1] = i % 15 == 0 ? "FizzBuzz" : i % 3 == 0 ? "Fizz" : i % 5 == 0 ? "Buzz" : "" + i; return r;',
    c: 'char** r = malloc(n * sizeof(char*)); *returnSize = n; for (int i = 1; i <= n; i++) { r[i-1] = malloc(12); if (i % 15 == 0) strcpy(r[i-1], "FizzBuzz"); else if (i % 3 == 0) strcpy(r[i-1], "Fizz"); else if (i % 5 == 0) strcpy(r[i-1], "Buzz"); else sprintf(r[i-1], "%d", i); } return r;',
    cpp: 'vector<string> r; for (int i = 1; i <= n; i++) r.push_back(i % 15 == 0 ? "FizzBuzz" : i % 3 == 0 ? "Fizz" : i % 5 == 0 ? "Buzz" : to_string(i)); return r;',
  },
  'code-second-largest': {
    java: 'int a = -1, b = -1; for (int x : nums) { if (x > a) { b = a; a = x; } else if (x < a && x > b) b = x; } return b;',
    c: 'int a = -1, b = -1; for (int i = 0; i < numsSize; i++) { int x = nums[i]; if (x > a) { b = a; a = x; } else if (x < a && x > b) b = x; } return b;',
    cpp: 'set<int> s(nums.begin(), nums.end()); return s.size() < 2 ? -1 : *next(s.rbegin());',
  },
  'code-two-sum': {
    java: 'for (int i = 0; i < nums.length; i++) for (int j = i + 1; j < nums.length; j++) if (nums[i] + nums[j] == target) return new int[] {i, j}; return new int[0];',
    c: 'int* r = malloc(2 * sizeof(int)); *returnSize = 2; for (int i = 0; i < numsSize; i++) for (int j = i + 1; j < numsSize; j++) if (nums[i] + nums[j] == target) { r[0] = i; r[1] = j; } return r;',
    cpp: 'unordered_map<int, int> seen; for (int j = 0; j < (int)nums.size(); j++) { if (seen.count(target - nums[j])) return {seen[target - nums[j]], j}; seen[nums[j]] = j; } return {};',
  },
  'code-parentheses': {
    java: 'Deque<Character> st = new ArrayDeque<>(); for (char ch : s.toCharArray()) { int i = "([{".indexOf(ch); if (i >= 0) st.push(")]}".charAt(i)); else if (st.isEmpty() || st.pop() != ch) return false; } return st.isEmpty();',
    c: 'char* st = malloc(strlen(s) + 1); int n = 0; for (; *s; s++) { if (*s == \'(\') st[n++] = \')\'; else if (*s == \'[\') st[n++] = \']\'; else if (*s == \'{\') st[n++] = \'}\'; else if (!n || st[--n] != *s) return false; } return n == 0;',
    cpp: 'string st; for (char ch : s) { auto i = string("([{").find(ch); if (i != string::npos) st += ")]}"[i]; else if (st.empty() || st.back() != ch) return false; else st.pop_back(); } return st.empty();',
  },
  'code-longest-substring': {
    java: 'int best = 0, from = 0; Map<Character, Integer> last = new HashMap<>(); for (int i = 0; i < s.length(); i++) { from = Math.max(from, last.getOrDefault(s.charAt(i), -1) + 1); last.put(s.charAt(i), i); best = Math.max(best, i - from + 1); } return best;',
    c: 'int last[256], best = 0, from = 0; memset(last, -1, sizeof last); for (int i = 0; s[i]; i++) { unsigned char ch = s[i]; if (last[ch] >= from) from = last[ch] + 1; last[ch] = i; if (i - from + 1 > best) best = i - from + 1; } return best;',
    cpp: 'map<char, int> last; int best = 0, from = 0; for (int i = 0; i < (int)s.size(); i++) { if (last.count(s[i])) from = max(from, last[s[i]] + 1); last[s[i]] = i; best = max(best, i - from + 1); } return best;',
  },
  'code-merge-intervals': {
    java: 'Arrays.sort(intervals, (a, b) -> a[0] - b[0]); List<int[]> r = new ArrayList<>(); for (int[] x : intervals) { if (!r.isEmpty() && x[0] <= r.get(r.size() - 1)[1]) r.get(r.size() - 1)[1] = Math.max(r.get(r.size() - 1)[1], x[1]); else r.add(x); } return r.toArray(new int[0][]);',
    c: 'for (int i = 0; i < intervalsSize; i++) for (int j = i + 1; j < intervalsSize; j++) if (intervals[j][0] < intervals[i][0]) { int* t = intervals[i]; intervals[i] = intervals[j]; intervals[j] = t; } int n = 0; for (int i = 0; i < intervalsSize; i++) { int* x = intervals[i]; if (n && x[0] <= intervals[n-1][1]) { if (x[1] > intervals[n-1][1]) intervals[n-1][1] = x[1]; } else intervals[n++] = x; } *returnSize = n; *returnColumnSizes = malloc(n * sizeof(int)); for (int i = 0; i < n; i++) (*returnColumnSizes)[i] = 2; return intervals;',
    cpp: 'sort(intervals.begin(), intervals.end()); vector<vector<int>> r; for (auto& x : intervals) { if (!r.empty() && x[0] <= r.back()[1]) r.back()[1] = max(r.back()[1], x[1]); else r.push_back(x); } return r;',
  },
  'code-top-words': {
    java: 'Map<String, Integer> count = new TreeMap<>(); for (String w : words) count.merge(w, 1, Integer::sum); return count.keySet().stream().sorted((a, b) -> count.get(b) - count.get(a)).limit(k).toArray(String[]::new);',
    c: 'char** r = malloc(wordsSize * sizeof(char*)); int* n = calloc(wordsSize, sizeof(int)); int size = 0; for (int i = 0; i < wordsSize; i++) { int j = 0; while (j < size && strcmp(r[j], words[i])) j++; if (j == size) r[size++] = words[i]; n[j]++; } for (int i = 0; i < size; i++) for (int j = i + 1; j < size; j++) if (n[j] > n[i] || (n[j] == n[i] && strcmp(r[j], r[i]) < 0)) { char* t = r[i]; r[i] = r[j]; r[j] = t; int m = n[i]; n[i] = n[j]; n[j] = m; } *returnSize = k; return r;',
    cpp: 'map<string, int> count; for (auto& w : words) count[w]++; vector<string> r; for (auto& [w, n] : count) r.push_back(w); stable_sort(r.begin(), r.end(), [&](auto& a, auto& b) { return count[a] > count[b]; }); r.resize(k); return r;',
  },
  'code-lru-cache': {
    java: 'var cache = new LinkedHashMap<String, Integer>(16, 0.75f, true) { protected boolean removeEldestEntry(Map.Entry<String, Integer> e) { return size() > capacity; } }; List<Integer> r = new ArrayList<>(); for (String[] op : ops) { if (op[0].equals("PUT")) cache.put(op[1], Integer.parseInt(op[2])); else r.add(cache.getOrDefault(op[1], -1)); } return r.stream().mapToInt(i -> i).toArray();',
    c: 'int* key = malloc(capacity * sizeof(int)); int* val = malloc(capacity * sizeof(int)); int* r = malloc(opsSize * sizeof(int)); int n = 0, m = 0; for (int i = 0; i < opsSize; i++) { int k = atoi(ops[i][1]), at = 0; while (at < n && key[at] != k) at++; int put = !strcmp(ops[i][0], "PUT"); if (!put && at == n) { r[m++] = -1; continue; } int v = put ? atoi(ops[i][2]) : val[at]; if (!put) r[m++] = v; if (at == n) { if (n < capacity) n++; else at = 0; } for (int j = at; j < n - 1; j++) { key[j] = key[j+1]; val[j] = val[j+1]; } key[n-1] = k; val[n-1] = v; } *returnSize = m; return r;',
    cpp: 'list<pair<string, int>> cache; vector<int> r; for (auto& op : ops) { auto at = find_if(cache.begin(), cache.end(), [&](auto& e) { return e.first == op[1]; }); if (op[0] == "GET") { r.push_back(at == cache.end() ? -1 : at->second); if (at != cache.end()) cache.splice(cache.end(), cache, at); } else { if (at != cache.end()) cache.erase(at); cache.push_back({op[1], stoi(op[2])}); if ((int)cache.size() > capacity) cache.pop_front(); } } return r;',
  },
};

const coding: [string, Question][] = QUESTION_BANK.questions
  .filter((q) => q.type === 'CODING')
  .map((q, i) => [q.id, buildQuestion(fromBank([q.id])[0], i)]);

describe('ready-made questions', { concurrency: 3 }, () => {
  test('all have solutions here', () => assert.deepEqual(coding.map(([id]) => id).sort(), Object.keys(SOLUTIONS).sort()));
  for (const [id, question] of coding) {
    for (const language of ['java', 'c', 'cpp'] as const) {
      test(`${id} in ${language}`, async () => {
        const source = starterCodeOf(question)[language]!.replace('// Your code here', () => SOLUTIONS[id][language]);
        const program = await prepare(language, source);
        assert.ok(!('status' in program), JSON.stringify(program));
        for (const { input, expectedOutput, timeLimitMs, memoryLimitMb } of question.testCases) {
          const outcome = await execute(program, { args: parseInput(input), timeLimitMs, memoryLimitMb });
          assert.ok(outcome.status === 'OK', JSON.stringify(outcome));
          const expected = JSON.parse(expectedOutput);
          assert.deepEqual(outcome.result, expected, input);
        }
      });
    }
  }
});
