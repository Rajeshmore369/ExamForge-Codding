import { createHash, randomBytes } from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import type { Company, ExamSession, User, UserRole } from '@platform/shared';
import { db, Login } from './db';
import { isProduction, webOrigin } from './env';

export const STAFF_COOKIE = 'staff_session';
export const EXAM_COOKIE = 'exam_session';
const STAFF_TTL_MS = 8 * 60 * 60 * 1000;
const EXAM_TTL_MS = 12 * 60 * 60 * 1000;

// ---------------- Sessions ----------------
// Only a hash of each token is kept, so the store never holds a usable credential.
class SessionStore {
  constructor(
    private kind: Login['kind'],
    private ttlMs: number,
  ) {}

  private key(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }

  create(subjectId: string): string {
    const now = Date.now();
    for (const [key, login] of db.logins) if (login.expiresAt <= now) db.logins.delete(key);
    const token = randomBytes(32).toString('base64url');
    db.logins.set(this.key(token), { kind: this.kind, subjectId, expiresAt: now + this.ttlMs });
    return token;
  }

  find(token: string | undefined): string | undefined {
    const login = token && db.logins.get(this.key(token));
    return login && login.kind === this.kind && login.expiresAt > Date.now() ? login.subjectId : undefined;
  }

  revoke(token: string | undefined) {
    if (token && db.logins.has(this.key(token))) db.logins.delete(this.key(token));
  }
}

const staffSessions = new SessionStore('staff', STAFF_TTL_MS);
const examSessions = new SessionStore('exam', EXAM_TTL_MS);

function readCookie(req: Request, name: string): string | undefined {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const at = part.indexOf('=');
    if (at > 0 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
  }
  return undefined;
}

const cookieOptions = { httpOnly: true, secure: isProduction, sameSite: 'strict' as const, path: '/' };

export function startStaffSession(req: Request, res: Response, userId: string) {
  staffSessions.revoke(readCookie(req, STAFF_COOKIE));
  res.cookie(STAFF_COOKIE, staffSessions.create(userId), { ...cookieOptions, maxAge: STAFF_TTL_MS });
}

export function endStaffSession(req: Request, res: Response) {
  staffSessions.revoke(readCookie(req, STAFF_COOKIE));
  res.clearCookie(STAFF_COOKIE, cookieOptions);
}

export function startExamSession(req: Request, res: Response, examSessionId: string) {
  examSessions.revoke(readCookie(req, EXAM_COOKIE));
  res.cookie(EXAM_COOKIE, examSessions.create(examSessionId), { ...cookieOptions, maxAge: EXAM_TTL_MS });
}

// ---------------- Middleware ----------------
export interface StaffContext {
  user: User;
  company: Company;
}

const fail = (res: Response, status: number, code: string, message: string) =>
  res.status(status).json({ error: { code, message } });

/** Rejects state-changing requests that a browser sends from any other site. */
export function requireTrustedOrigin(req: Request, res: Response, next: NextFunction) {
  const origin = req.headers.origin;
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && origin && origin !== webOrigin) {
    return fail(res, 403, 'UNTRUSTED_ORIGIN', 'Request origin is not allowed');
  }
  next();
}

export function requireStaff(req: Request, res: Response, next: NextFunction) {
  const user = db.users.get(staffSessions.find(readCookie(req, STAFF_COOKIE)) ?? '');
  const company = db.companies.get(user?.companyId ?? '');
  if (!user || !company) return fail(res, 401, 'UNAUTHENTICATED', 'Please sign in');
  res.locals.staff = { user, company } satisfies StaffContext;
  next();
}

export const staffOf = (res: Response): StaffContext => res.locals.staff;

export const requireRole =
  (...roles: UserRole[]) =>
  (_req: Request, res: Response, next: NextFunction) =>
    roles.includes(staffOf(res).user.role)
      ? next()
      : fail(res, 403, 'FORBIDDEN', 'Your role does not allow this action');

/** The candidate must hold the cookie issued for this exact exam session. */
export function requireExamSession(req: Request, res: Response, next: NextFunction) {
  const requested = req.params.sessionId ?? req.body?.sessionId;
  const ownId = examSessions.find(readCookie(req, EXAM_COOKIE));
  const session = db.examSessions.get(ownId ?? '');
  if (!session) return fail(res, 401, 'UNAUTHENTICATED', 'Please enter your exam access code');
  if (requested !== session.id) return fail(res, 403, 'FORBIDDEN', 'This exam session is not yours');
  res.locals.examSession = session;
  next();
}

export const examSessionOf = (res: Response): ExamSession => res.locals.examSession;

// ---------------- Failed-attempt limits ----------------
export class AttemptLimiter {
  private attempts = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private max: number,
    private windowMs: number,
  ) {}

  /** Counts an attempt up front, so parallel requests cannot slip past the limit. */
  take(key: string): boolean {
    const now = Date.now();
    if (this.attempts.size > 10_000) {
      for (const [k, entry] of this.attempts) if (entry.resetAt <= now) this.attempts.delete(k);
    }
    const entry = this.attempts.get(key);
    if (!entry || entry.resetAt <= now) {
      this.attempts.set(key, { count: 1, resetAt: now + this.windowMs });
      return true;
    }
    entry.count++;
    return entry.count <= this.max;
  }

  /** Gives back one attempt after a success. */
  release(key: string) {
    const entry = this.attempts.get(key);
    if (entry) entry.count--;
  }
}
