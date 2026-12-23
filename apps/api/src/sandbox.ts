import { TestCase, TestCaseResult, CodeExecutionResponse } from '@platform/shared';

const LANGUAGES = ['javascript', 'typescript', 'python'] as const;
type Language = (typeof LANGUAGES)[number];

export const isSupportedLanguage = (value: unknown): value is Language => LANGUAGES.includes(value as Language);

/** The runner could not be used, so there is no result to score. */
export class RunnerUnavailableError extends Error {}

type Outcome =
  | { status: 'OK'; result: unknown; logs: string; ms: number; memoryMb: number }
  | { status: 'RUNTIME_ERROR' | 'TIME_LIMIT' | 'MEMORY_LIMIT' | 'OUTPUT_LIMIT'; error: string };

const clamp = (value: unknown, min: number, max: number, fallback: number) =>
  Math.min(max, Math.max(min, Math.round(Number(value) || fallback)));

/**
 * Candidate code never runs in this process. It is sent to the separate runner service
 * (apps/runner), and results are compared with the expected answers here.
 */
export class CodeSandbox {
  public static async evaluate(
    language: Language,
    sourceCode: string,
    testCases: TestCase[],
  ): Promise<CodeExecutionResponse> {
    const outcomes = testCases.length ? await this.runRemotely(language, sourceCode, testCases) : [];
    const results = testCases.map((tc, i) => this.score(tc, outcomes[i]));
    const passedCount = results.filter((r) => r.passed).length;

    return {
      stdout: results
        .map((r, i) => `Test Case #${i + 1}: ${r.passed ? 'PASSED' : 'FAILED'}${r.error ? ` (${r.error})` : ''}`)
        .join('\n'),
      executionMs: Math.round(results.reduce((sum, r) => sum + r.executionMs, 0) / (results.length || 1)),
      memoryMb: Math.max(0, ...results.map((r) => r.memoryMb ?? 0)),
      testCaseResults: results,
      allPassed: passedCount === testCases.length,
      passedCount,
      totalCount: testCases.length,
    };
  }

  private static async runRemotely(language: Language, source: string, testCases: TestCase[]): Promise<Outcome[]> {
    const url = process.env.RUNNER_URL ?? 'http://127.0.0.1:4200';
    try {
      const res = await fetch(`${url}/execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.RUNNER_TOKEN ?? ''}` },
        body: JSON.stringify({
          language,
          source,
          tests: testCases.map((tc) => ({
            args: this.parseInput(tc.input),
            timeLimitMs: clamp(tc.timeLimitMs, 100, 10_000, 2000),
            memoryLimitMb: clamp(tc.memoryLimitMb, 64, 512, 256),
          })),
        }),
        signal: AbortSignal.timeout(120_000),
      });
      if (!res.ok) throw new Error(`runner answered ${res.status}`);
      const { outcomes } = (await res.json()) as { outcomes: Outcome[] };
      if (outcomes?.length !== testCases.length) throw new Error('runner returned an incomplete result');
      return outcomes;
    } catch (err: unknown) {
      throw new RunnerUnavailableError(err instanceof Error ? err.message : String(err));
    }
  }

  /** Each non-empty input line is one argument: JSON when it parses, otherwise plain text. */
  private static parseInput(input: string): unknown[] {
    return String(input)
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        try {
          return JSON.parse(line);
        } catch {
          return line;
        }
      });
  }

  private static score(tc: TestCase, outcome: Outcome): TestCaseResult {
    const expected = String(tc.expectedOutput ?? '').trim();
    const base = { testCaseId: tc.id, input: tc.input, expectedOutput: expected, hidden: tc.hidden };
    if (outcome.status !== 'OK') {
      return { ...base, actualOutput: outcome.error, passed: false, executionMs: 0, error: outcome.error };
    }
    // A solution may return its answer or print it.
    const actual = (outcome.result === null ? outcome.logs : this.normalizeOutput(outcome.result)).trim();
    return {
      ...base,
      actualOutput: actual,
      passed: this.checkMatch(actual, expected),
      executionMs: Math.max(1, Math.round(outcome.ms)),
      memoryMb: outcome.memoryMb,
    };
  }

  private static normalizeOutput(val: unknown): string {
    if (val === undefined || val === null) return '';
    if (typeof val === 'boolean') return val ? 'true' : 'false';
    if (typeof val === 'number') return String(val);
    if (typeof val === 'string') return val;
    try {
      return JSON.stringify(val);
    } catch {
      return String(val);
    }
  }

  private static checkMatch(actual: string, expected: string): boolean {
    const act = actual.trim();
    const exp = expected.trim();
    if (act === exp) return true;

    // JSON array / object normalization
    try {
      const actObj = JSON.parse(act);
      const expObj = JSON.parse(exp);
      return JSON.stringify(actObj) === JSON.stringify(expObj);
    } catch {
      // Not json
    }

    // Boolean string matching
    if (act.toLowerCase() === exp.toLowerCase()) return true;

    return false;
  }
}
