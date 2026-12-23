import { execFile, spawn } from 'child_process';
import { randomUUID } from 'crypto';
import { CompiledLanguage, COMPILERS, GCC_SETUP, NO_SOLUTION } from './compile';
import { NODE_HARNESS, PYTHON_HARNESS } from './harness';

export const LANGUAGES = ['javascript', 'typescript', 'python', 'java', 'c', 'cpp'] as const;
export type Language = (typeof LANGUAGES)[number];

/** Code that is ready to run: the source itself, or what the compiler made of it. */
export interface Program {
  language: Language;
  source: string;
  compiled?: Buffer;
}

export interface Test {
  args: unknown[];
  timeLimitMs: number;
  memoryLimitMb: number;
}

export interface Failure {
  status: 'COMPILE_ERROR' | 'RUNTIME_ERROR' | 'TIME_LIMIT' | 'MEMORY_LIMIT' | 'OUTPUT_LIMIT';
  error: string;
}
export type Outcome = { status: 'OK'; result: unknown; logs: string; ms: number; memoryMb: number } | Failure;

/** The runner itself failed, so the outcome says nothing about the candidate's code. */
export class RunnerError extends Error {}

const NODE_IMAGE = process.env.RUNNER_NODE_IMAGE ?? 'node:22-alpine';
const PYTHON_IMAGE = process.env.RUNNER_PYTHON_IMAGE ?? 'python:3.13-alpine';
const JAVA_IMAGE = process.env.RUNNER_JAVA_IMAGE ?? 'eclipse-temurin:25-jdk-alpine';
const GCC_IMAGE = process.env.RUNNER_GCC_IMAGE ?? 'gcc:15';
const IMAGES: Record<Exclude<Language, 'c' | 'cpp'>, string> = {
  javascript: NODE_IMAGE,
  typescript: NODE_IMAGE,
  python: PYTHON_IMAGE,
  java: JAVA_IMAGE,
};
const RUNTIME = process.env.RUNNER_RUNTIME;

const MAX_OUTPUT_BYTES = 1024 * 1024;
const STARTUP_ALLOWANCE_MS = 4000;
const COMPILE_LIMIT_MS = 30_000;
const COMPILE_MEMORY_MB = 512;
const MAX_PROGRAM_BYTES = 16 * 1024 * 1024;
// The Java virtual machine needs memory of its own next to the heap, which gets the limit of the question.
const JAVA_EXTRA_MEMORY_MB = 192;
// Exit codes `docker run` uses for its own failures.
const DOCKER_FAILURES = [125, 126, 127];

interface Container {
  image: string;
  command: string[];
  input: Buffer | string;
  wallMs: number;
  memoryMb: number;
  maxOutputBytes: number;
  tmpfs: string;
}

interface Exit {
  code: number | null;
  stdout: Buffer;
  stderr: string;
  stopped?: 'TIME_LIMIT' | 'OUTPUT_LIMIT';
}

function dockerArgs(name: string, { image, command, wallMs, memoryMb, tmpfs }: Container): string[] {
  return [
    'run', '--rm', '--interactive', '--init', '--name', name,
    ...(RUNTIME ? ['--runtime', RUNTIME] : []),
    '--pull', 'never',
    '--network', 'none',
    '--read-only',
    '--tmpfs', `/tmp:rw,nosuid,nodev,${tmpfs}`,
    '--user', '65534:65534',
    '--cap-drop', 'ALL',
    '--security-opt', 'no-new-privileges',
    '--pids-limit', '64',
    '--cpus', '1',
    '--memory', `${memoryMb}m`,
    '--memory-swap', `${memoryMb}m`,
    '--ulimit', 'nofile=128:128',
    '--ulimit', 'core=0:0',
    '--log-driver', 'none',
    '--workdir', '/tmp',
    '--env', 'HOME=/tmp',
    image,
    // Second time limit inside the container, in case this service dies while it runs.
    'timeout', '-s', 'KILL', String(Math.ceil(wallMs / 1000) + 5),
    ...command,
  ];
}

/** Runs one command in a new container and removes the container. */
function runContainer(container: Container): Promise<Exit> {
  const name = `exam-run-${process.pid}-${randomUUID()}`;
  return new Promise((resolve, reject) => {
    const child = spawn('docker', dockerArgs(name, container), { stdio: 'pipe' });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    let bytes = 0;
    let stopped: Exit['stopped'];

    const stop = (reason: Exit['stopped']) => {
      if (stopped) return;
      stopped = reason;
      execFile('docker', ['rm', '--force', name], () => child.kill('SIGKILL'));
    };
    const timer = setTimeout(() => stop('TIME_LIMIT'), container.wallMs);
    const collect = (into: Buffer[]) => (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > container.maxOutputBytes) stop('OUTPUT_LIMIT');
      else into.push(chunk);
    };
    child.stdout.on('data', collect(stdout));
    child.stderr.on('data', collect(stderr));
    child.stdin.on('error', () => {}); // The program may exit before reading its input.
    child.stdin.end(container.input);

    child.on('error', (err) => {
      clearTimeout(timer);
      reject(new RunnerError(`Could not start docker: ${err.message}`));
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      const err = Buffer.concat(stderr).toString('utf8').trim();
      if (!stopped && code !== null && DOCKER_FAILURES.includes(code) && err.startsWith('docker:')) {
        return reject(new RunnerError(err));
      }
      resolve({ code, stdout: Buffer.concat(stdout), stderr: err, stopped });
    });
  });
}

let gccImage: Promise<string> | undefined;

/** The image for C and C++, which is made from the official one on first use. This takes about 10 seconds. */
export function prepareGcc(): Promise<string> {
  gccImage ??= makeGccImage().catch((err) => {
    gccImage = undefined; // Tried again with the next request
    throw err instanceof RunnerError ? err : new RunnerError(`Could not prepare the image for C and C++: ${err.message}`);
  });
  return gccImage;
}

async function makeGccImage(): Promise<string> {
  const image = GCC_SETUP.tag(GCC_IMAGE);
  const docker = (args: string[], input?: Buffer) =>
    new Promise<void>((resolve, reject) => {
      const child = execFile('docker', args, (err) => (err ? reject(err) : resolve()));
      child.stdin!.on('error', () => {});
      child.stdin!.end(input);
    });
  if (await docker(['image', 'inspect', image]).then(() => true, () => false)) return image;
  // Only the runner's own files are used here, so this container needs none of the limits for candidates' code.
  const name = `exam-setup-${randomUUID()}`;
  try {
    await docker(['run', '--interactive', '--name', name, '--pull', 'never', '--network', 'none', GCC_IMAGE, 'sh', '-c', GCC_SETUP.script], GCC_SETUP.input);
    await docker(['commit', name, image]);
  } finally {
    await docker(['rm', '--force', name]).catch(() => {});
  }
  return image;
}

const isC = (language: Language) => language === 'c' || language === 'cpp';
const imageFor = async (language: Language) => (language === 'c' || language === 'cpp' ? prepareGcc() : IMAGES[language]);

const isCompiled = (language: Language): language is CompiledLanguage => language in COMPILERS;

/** Compiles the code once for all of its tests. The compiler runs in a container too, because it reads untrusted code. */
export async function prepare(language: Language, source: string): Promise<Program | Failure> {
  if (!isCompiled(language)) return { language, source };
  const { script, harness, suffix } = COMPILERS[language];
  const { code, stdout, stderr, stopped } = await runContainer({
    image: await imageFor(language),
    command: ['sh', '-c', script],
    input: Buffer.concat([harness ?? Buffer.alloc(0), Buffer.from(source + suffix)]),
    wallMs: COMPILE_LIMIT_MS,
    memoryMb: COMPILE_MEMORY_MB,
    maxOutputBytes: MAX_PROGRAM_BYTES,
    tmpfs: 'noexec,size=64m',
  });
  const failed = (error: string): Failure => ({ status: 'COMPILE_ERROR', error });
  if (stopped === 'TIME_LIMIT') return failed('Your code took too long to compile');
  if (stopped === 'OUTPUT_LIMIT') return failed('Your compiled program is too large');
  if (code !== 0 || !stdout.length) {
    if (/'solution' was not declared/.test(stderr)) return failed(NO_SOLUTION);
    return failed(stderr.slice(0, 2000) || 'Your code could not be compiled');
  }
  return { language, source, compiled: stdout };
}

function command({ language, compiled }: Program, memoryLimitMb: number): string[] {
  if (isCompiled(language)) {
    return ['sh', '-c', `head -c ${compiled!.length} > program && ${COMPILERS[language].start(memoryLimitMb)}`];
  }
  if (language === 'python') return ['python3', '-I', '-B', '-c', PYTHON_HARNESS];
  return ['node', '--no-warnings', '--experimental-transform-types', '-e', NODE_HARNESS];
}

/** What a failed program most likely did, from the signal that ended it. */
function crash(code: number | null, compiled: boolean): Failure | undefined {
  // Node.js aborts when its memory is full. In C and C++, abort() means a failed check or damaged memory.
  if (code === 137 || (code === 134 && !compiled)) return { status: 'MEMORY_LIMIT', error: 'Memory limit exceeded' };
  if (!compiled) return undefined;
  if (code === 139) return { status: 'RUNTIME_ERROR', error: 'Segmentation fault: invalid memory access, or too much recursion' };
  if (code === 136 || code === 132) return { status: 'RUNTIME_ERROR', error: 'Invalid operation, such as a division by zero' };
  return undefined;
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

export async function execute(program: Program, { args, timeLimitMs, memoryLimitMb }: Test): Promise<Outcome> {
  const { language, source, compiled } = program;
  const marker = randomUUID();
  const { code, stdout, stderr, stopped } = await runContainer({
    image: await imageFor(language),
    command: command(program, memoryLimitMb),
    // The C++ harness relies on this order.
    input: compiled
      ? Buffer.concat([compiled, Buffer.from(JSON.stringify({ marker, args }))])
      : JSON.stringify({ language, source, args, marker }),
    wallMs: timeLimitMs + STARTUP_ALLOWANCE_MS,
    memoryMb: memoryLimitMb + (language === 'java' ? JAVA_EXTRA_MEMORY_MB : 0),
    maxOutputBytes: MAX_OUTPUT_BYTES,
    // Only a compiled C or C++ program has to be started from /tmp.
    tmpfs: isC(language) ? 'exec,size=32m' : 'noexec,size=16m',
  });
  if (stopped === 'TIME_LIMIT') return { status: 'TIME_LIMIT', error: 'Time limit exceeded' };
  if (stopped === 'OUTPUT_LIMIT') return { status: 'OUTPUT_LIMIT', error: 'Output limit exceeded' };

  const crashed = crash(code, Boolean(compiled));
  if (crashed) return stderr && crashed.status === 'RUNTIME_ERROR' ? { ...crashed, error: `${crashed.error}\n${stderr.slice(0, 1000)}` } : crashed;
  const out = stdout.toString('utf8');
  const at = out.lastIndexOf(`\n${marker}`);
  if (code !== 0 || at < 0) {
    return { status: 'RUNTIME_ERROR', error: stderr.slice(0, 2000) || 'The program ended without a result' };
  }
  const report = parseReport(out.slice(at + 1 + marker.length));
  if (!report) return { status: 'RUNTIME_ERROR', error: 'The program returned an unreadable result' };
  if (report.ms > timeLimitMs) return { status: 'TIME_LIMIT', error: 'Time limit exceeded' };
  return {
    status: 'OK',
    result: report.result,
    logs: out.slice(0, at).trim(),
    ms: report.ms,
    memoryMb: Math.round(report.memoryKb / 1024),
  };
}
