import { execFile, spawn } from 'child_process';
import { randomUUID } from 'crypto';
import { NODE_HARNESS, PYTHON_HARNESS } from './harness';

export type Language = 'javascript' | 'typescript' | 'python';

export interface Job {
  language: Language;
  source: string;
  args: unknown[];
  timeLimitMs: number;
  memoryLimitMb: number;
}

export type Outcome =
  | { status: 'OK'; result: unknown; logs: string; ms: number; memoryMb: number }
  | { status: 'RUNTIME_ERROR' | 'TIME_LIMIT' | 'MEMORY_LIMIT' | 'OUTPUT_LIMIT'; error: string };

/** The runner itself failed, so the outcome says nothing about the candidate's code. */
export class RunnerError extends Error {}

const NODE_IMAGE = process.env.RUNNER_NODE_IMAGE ?? 'node:22-alpine';
const PYTHON_IMAGE = process.env.RUNNER_PYTHON_IMAGE ?? 'python:3.13-alpine';
const RUNTIME = process.env.RUNNER_RUNTIME;

const MAX_OUTPUT_BYTES = 1024 * 1024;
const STARTUP_ALLOWANCE_MS = 4000;
// Exit codes `docker run` uses for its own failures.
const DOCKER_FAILURES = [125, 126, 127];

function dockerArgs(name: string, job: Job, wallMs: number): string[] {
  const python = job.language === 'python';
  return [
    'run', '--rm', '--interactive', '--init', '--name', name,
    ...(RUNTIME ? ['--runtime', RUNTIME] : []),
    '--pull', 'never',
    '--network', 'none',
    '--read-only',
    '--tmpfs', '/tmp:rw,noexec,nosuid,nodev,size=16m',
    '--user', '65534:65534',
    '--cap-drop', 'ALL',
    '--security-opt', 'no-new-privileges',
    '--pids-limit', '64',
    '--cpus', '1',
    '--memory', `${job.memoryLimitMb}m`,
    '--memory-swap', `${job.memoryLimitMb}m`,
    '--ulimit', 'nofile=128:128',
    '--ulimit', 'core=0:0',
    '--log-driver', 'none',
    '--workdir', '/tmp',
    '--env', 'HOME=/tmp',
    python ? PYTHON_IMAGE : NODE_IMAGE,
    // Second time limit inside the container, in case this service dies while it runs.
    'timeout', '-s', 'KILL', String(Math.ceil(wallMs / 1000) + 5),
    ...(python
      ? ['python3', '-I', '-B', '-c', PYTHON_HARNESS]
      : ['node', '--no-warnings', '--experimental-transform-types', '-e', NODE_HARNESS]),
  ];
}

/** The report comes from the same process as the candidate's code, so it may be damaged on purpose. */
function parseReport(text: string): { result: unknown; ms: number; memoryKb: number } | undefined {
  try {
    const { result = null, ms, memoryKb } = JSON.parse(text);
    return Number.isFinite(ms) && Number.isFinite(memoryKb) ? { result, ms, memoryKb } : undefined;
  } catch {
    return undefined;
  }
}

export function execute(job: Job): Promise<Outcome> {
  const name = `exam-run-${randomUUID()}`;
  const marker = randomUUID();
  const wallMs = job.timeLimitMs + STARTUP_ALLOWANCE_MS;

  return new Promise((resolve, reject) => {
    const child = spawn('docker', dockerArgs(name, job, wallMs), { stdio: 'pipe' });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    let bytes = 0;
    let stopped: 'TIME_LIMIT' | 'OUTPUT_LIMIT' | undefined;

    const stop = (reason: typeof stopped) => {
      if (stopped) return;
      stopped = reason;
      execFile('docker', ['rm', '--force', name], () => child.kill('SIGKILL'));
    };
    const timer = setTimeout(() => stop('TIME_LIMIT'), wallMs);
    const collect = (into: Buffer[]) => (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > MAX_OUTPUT_BYTES) stop('OUTPUT_LIMIT');
      else into.push(chunk);
    };
    child.stdout.on('data', collect(stdout));
    child.stderr.on('data', collect(stderr));
    child.stdin.on('error', () => {}); // The program may exit before reading its input.
    child.stdin.end(JSON.stringify({ language: job.language, source: job.source, args: job.args, marker }));

    child.on('error', (err) => {
      clearTimeout(timer);
      reject(new RunnerError(`Could not start docker: ${err.message}`));
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (stopped === 'TIME_LIMIT') return resolve({ status: 'TIME_LIMIT', error: 'Time limit exceeded' });
      if (stopped === 'OUTPUT_LIMIT') return resolve({ status: 'OUTPUT_LIMIT', error: 'Output limit exceeded' });

      const out = Buffer.concat(stdout).toString('utf8');
      const err = Buffer.concat(stderr).toString('utf8').trim();
      if (code !== null && DOCKER_FAILURES.includes(code) && err.startsWith('docker:')) return reject(new RunnerError(err));
      if (code === 137 || code === 134) {
        return resolve({ status: 'MEMORY_LIMIT', error: 'Memory limit exceeded' });
      }
      const at = out.lastIndexOf(`\n${marker}`);
      if (code !== 0 || at < 0) {
        return resolve({ status: 'RUNTIME_ERROR', error: err.slice(0, 2000) || 'The program ended without a result' });
      }
      const report = parseReport(out.slice(at + 1 + marker.length));
      if (!report) return resolve({ status: 'RUNTIME_ERROR', error: 'The program returned an unreadable result' });
      if (report.ms > job.timeLimitMs) return resolve({ status: 'TIME_LIMIT', error: 'Time limit exceeded' });
      resolve({
        status: 'OK',
        result: report.result,
        logs: out.slice(0, at).trim(),
        ms: report.ms,
        memoryMb: Math.round(report.memoryKb / 1024),
      });
    });
  });
}
