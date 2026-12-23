import dotenv from 'dotenv';
dotenv.config({ path: ['.env.local', '../../.env.local', '.env', '../../.env'], quiet: true });

import { createHash, timingSafeEqual } from 'crypto';
import { createServer, IncomingMessage, ServerResponse } from 'http';
import { z } from 'zod';
import { execute, LANGUAGES, prepare, prepareGcc, RunnerError } from './execute';

const token = process.env.RUNNER_TOKEN ?? '';
if (token.length < 32) throw new Error('RUNNER_TOKEN must be set to at least 32 characters');
if (process.env.NODE_ENV === 'production' && !process.env.RUNNER_RUNTIME) {
  throw new Error('RUNNER_RUNTIME must be set in production, for example to runsc (gVisor)');
}

const MAX_BODY_BYTES = 2 * 1024 * 1024;
const MAX_PARALLEL = Number(process.env.RUNNER_MAX_PARALLEL ?? 4);
const MAX_WAITING = 200;

const batchSchema = z.object({
  language: z.enum(LANGUAGES),
  source: z.string().max(100_000),
  tests: z
    .array(
      z.object({
        args: z.array(z.unknown()),
        timeLimitMs: z.number().int().min(100).max(10_000),
        memoryLimitMb: z.number().int().min(64).max(512),
      }),
    )
    .max(50),
});

// At most MAX_PARALLEL containers exist at once; the rest wait their turn.
let running = 0;
const waiting: (() => void)[] = [];
async function withSlot<T>(work: () => Promise<T>): Promise<T> {
  if (running >= MAX_PARALLEL) await new Promise<void>((resolve) => waiting.push(resolve));
  else running++;
  try {
    return await work();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else running--;
  }
}

const digest = (value: string) => createHash('sha256').update(value).digest();
const authorized = (req: IncomingMessage) =>
  timingSafeEqual(digest(req.headers.authorization ?? ''), digest(`Bearer ${token}`));

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage): Promise<string | undefined> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) return undefined;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  if (req.method === 'GET' && req.url === '/health') return send(res, 200, { status: 'ok' });
  if (!authorized(req)) return send(res, 401, { error: 'Unauthorized' });
  if (req.method !== 'POST' || req.url !== '/execute') return send(res, 404, { error: 'Not found' });

  const body = await readBody(req);
  if (body === undefined) return send(res, 413, { error: 'Request too large' });
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    return send(res, 400, { error: 'Invalid JSON' });
  }
  const batch = batchSchema.safeParse(json);
  if (!batch.success) return send(res, 400, { error: z.prettifyError(batch.error) });
  const { language, source, tests } = batch.data;
  if (waiting.length + tests.length > MAX_WAITING) return send(res, 503, { error: 'Runner is busy' });

  const program = await withSlot(() => prepare(language, source));
  if ('status' in program) return send(res, 200, { outcomes: tests.map(() => program) });

  // A new container per test, so one test can never see another test's input.
  const outcomes = await Promise.all(tests.map((t) => withSlot(() => execute(program, t))));
  send(res, 200, { outcomes });
}

const host = process.env.RUNNER_HOST ?? '127.0.0.1';
const port = Number(process.env.RUNNER_PORT ?? 4200);
createServer((req, res) => {
  handle(req, res).catch((err: unknown) => {
    console.error(err instanceof RunnerError ? `Runner failure: ${err.message}` : err);
    if (!res.headersSent) send(res, 500, { error: 'Runner failure' });
  });
}).listen(port, host, () => {
  console.log(`Code runner listening on ${host}:${port}`);
  prepareGcc().catch((err) => console.error(`C and C++ do not work yet: ${err.message}`));
});
