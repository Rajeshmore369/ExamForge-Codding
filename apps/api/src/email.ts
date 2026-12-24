import { randomUUID } from 'crypto';
import { ExamSchedule, formatExamTime } from '@platform/shared';
import { db } from './db';
import { isProduction, webOrigin } from './env';

const ATTEMPTS = 3;
const TIMEOUT_MS = 10_000;
const LONGEST_WAIT_MS = 10_000;
// The demo data uses these. Some could belong to a real person, so nothing is ever sent to them.
const DEMO_ADDRESS = /@(example\.(com|net|org)|nexuscloud\.io)$/i;

interface Recipient {
  companyId: string;
  entityType: 'Candidate';
  entityId: string;
  email: string;
}
interface Content {
  /** What the email is called in the audit log. */
  kind: string;
  subject: string;
  html: string;
}

/** Text from people goes into HTML only through this. */
const escape = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Builds HTML and escapes every value in it, except HTML made with this same function. */
class Html {
  constructor(readonly text: string) {}
}
const html = (parts: TemplateStringsArray, ...values: (string | number | Html)[]) =>
  new Html(String.raw({ raw: parts }, ...values.map((v) => (v instanceof Html ? v.text : escape(String(v))))));

const paragraph = (content: Html) =>
  html`<p style="color: #cbd5e1; font-size: 14px; line-height: 1.6;">${content}</p>`;
const button = (label: string) =>
  html`<p style="text-align: center; margin: 24px 0;"><a href="${webOrigin}" style="background: #0284c7; color: #ffffff; padding: 12px 26px; border-radius: 4px; text-decoration: none; font-weight: bold; font-size: 14px; display: inline-block;">${label}</a></p>`;
const page = (title: string, companyName: string, ...content: Html[]) =>
  html`<div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; max-width: 600px; margin: 0 auto; background: #0b0f19; color: #f8fafc; padding: 32px; border-radius: 6px;">
<h1 style="color: #38bdf8; font-size: 22px; margin: 0 0 16px;">${title}</h1>
${new Html(content.map((c) => c.text).join('\n'))}
<p style="color: #94a3b8; font-size: 11px; margin-top: 32px; border-top: 1px solid #1e293b; padding-top: 16px;">Sent automatically for ${companyName}.</p>
</div>`.text;

interface Invitation {
  candidateName: string;
  companyName: string;
  assessmentTitle: string;
  durationMinutes: number;
  phonesAllowed: boolean;
  secretCode: string;
  expiresAt: string;
  schedule?: ExamSchedule;
}

const examTimes = ({ opensAt, lastStartAt, timeZone }: ExamSchedule) => html`
<div style="background: #111827; padding: 20px; border-radius: 4px; border: 1px solid #38bdf8; margin: 24px 0; text-align: center;">
<p style="color: #94a3b8; font-size: 12px; margin: 0 0 6px;">The test opens on</p>
<div style="font-size: 18px; font-weight: bold; color: #f8fafc;">${formatExamTime(opensAt, timeZone)}</div>
<p style="color: #cbd5e1; font-size: 13px; margin: 10px 0 0;">Start it no later than <strong>${formatExamTime(lastStartAt, timeZone)}</strong>.</p>
</div>`;

const invitationDetails = (data: Invitation) => html`${data.schedule ? examTimes(data.schedule) : ''}
<div style="background: #111827; padding: 20px; border-radius: 4px; border: 1px solid #27354a; margin: 24px 0; text-align: center;">
<p style="color: #94a3b8; font-size: 12px; margin: 0 0 6px;">Your secret exam code</p>
<div style="font-size: 24px; font-weight: bold; color: #38bdf8; font-family: monospace;">${data.secretCode}</div>
</div>
<ul style="color: #cbd5e1; font-size: 13px; line-height: 1.6; padding-left: 20px;">
${
  data.schedule
    ? html`<li>You can enter the code early. The page then counts down, and the test opens by itself. Do not share the code.</li>`
    : html`<li>The code works until ${new Date(data.expiresAt).toUTCString()}. Do not share it.</li>`
}
${data.phonesAllowed ? '' : html`<li><strong>Use a laptop or a computer.</strong> This test does not open on a phone or a tablet.</li>`}
<li>You need a working camera and microphone. They are checked on your own device, and no video or sound is recorded.</li>
<li>When something needs review, one still picture is sent to the hiring team. Pictures are deleted 1 day after they are taken.</li>
<li>Leaving the exam page or pasting outside text gives a warning. Too many warnings end the exam.</li>
</ul>
${button('Open the exam')}`;

export const emails = {
  invitation: (data: Invitation): Content => ({
    kind: 'EXAM_INVITATION',
    subject: `Your coding assessment: ${data.assessmentTitle}`,
    html: page(
      'Coding assessment',
      data.companyName,
      paragraph(html`Hello ${data.candidateName},`),
      paragraph(
        html`${data.companyName} has invited you to the coding assessment <strong>${data.assessmentTitle}</strong>. You have ${data.durationMinutes} minutes once you start.`,
      ),
      invitationDetails(data),
    ),
  }),

  reExam: (data: Invitation): Content => ({
    kind: 'RE_EXAM_INVITATION',
    subject: `New attempt granted: ${data.assessmentTitle}`,
    html: page(
      'You can take the assessment again',
      data.companyName,
      paragraph(html`Hello ${data.candidateName},`),
      paragraph(
        html`${data.companyName} has given you a new attempt at <strong>${data.assessmentTitle}</strong>. You have ${data.durationMinutes} minutes once you start. Your earlier code no longer works.`,
      ),
      invitationDetails(data),
    ),
  }),

  rejection: (data: { candidateName: string; companyName: string; jobTitle: string }): Content => ({
    kind: 'REJECTION_NOTICE',
    subject: `Update on your application for ${data.jobTitle}`,
    html: page(
      'Update on your application',
      data.companyName,
      paragraph(html`Dear ${data.candidateName},`),
      paragraph(
        html`Thank you for taking the assessment for <strong>${data.jobTitle}</strong> at <strong>${data.companyName}</strong>. We will not be moving forward with your application for this role.`,
      ),
      paragraph(html`We appreciate your time and wish you every success.`),
    ),
  }),

  shortlist: (data: { candidateName: string; companyName: string; jobTitle: string }): Content => ({
    kind: 'SHORTLIST_NOTICE',
    subject: `You have been shortlisted for ${data.jobTitle}`,
    html: page(
      'You have been shortlisted',
      data.companyName,
      paragraph(html`Dear ${data.candidateName},`),
      paragraph(
        html`Congratulations! You have been shortlisted for <strong>${data.jobTitle}</strong> at <strong>${data.companyName}</strong>. The hiring team will contact you about the next step.`,
      ),
    ),
  }),

  scoreDigest: (data: {
    candidateName: string;
    companyName: string;
    assessmentTitle: string;
    score: number;
    maxScore: number;
    toMark: number;
    trustScore: number;
    violationsCount: number;
  }): Content => ({
    kind: 'SCORE_DIGEST',
    subject: `Exam finished: ${data.candidateName}, ${data.assessmentTitle}`,
    html: page(
      'Exam finished',
      data.companyName,
      paragraph(html`${data.candidateName} has finished <strong>${data.assessmentTitle}</strong>.`),
      paragraph(
        html`${data.toMark ? `Score before ${data.toMark} written answers are marked` : 'Score'}: <strong>${data.score} of ${data.maxScore}</strong><br>Trust score: <strong>${data.trustScore}%</strong><br>Proctoring events: <strong>${data.violationsCount}</strong>`,
      ),
      paragraph(html`Camera pictures are deleted 1 day after they are taken, so review them soon.`),
      button('Open the report'),
    ),
  }),
};

// ---------------- Sending ----------------
let queue: Promise<void> = Promise.resolve();

/**
 * Sends an email in the background, one at a time to stay within Resend's rate limit. The audit log says whether
 * Resend accepted it, and so does `onResult`. An email still waiting when the API crashes is not sent.
 */
export function sendEmail(to: Recipient, content: Content, onResult?: (problem: string | undefined) => void) {
  queue = queue.then(() => sendAndRecord(to, content, onResult)).catch((err) => console.error('An email could not be handled:', err));
}

/** Resolves when nothing is waiting to be sent. */
export const emailsSent = () => queue;

async function sendAndRecord(to: Recipient, content: Content, onResult?: (problem: string | undefined) => void) {
  // A code must work before a candidate gets it.
  await db.save();
  const problem = await deliver(to.email, content);
  onResult?.(problem);
  db.addAuditLog({
    companyId: to.companyId,
    userName: 'Email service',
    action: `${content.kind}_${problem ? 'NOT_SENT' : 'SENT'}`,
    entityType: to.entityType,
    entityId: to.entityId,
    details: problem ? `Email to ${to.email} was not sent: ${problem}` : `Email to ${to.email} was accepted for delivery`,
    createdAt: new Date().toISOString(),
  });
  await db.save();
}

/** The refusals that staff can solve, in words. Trying again at once does not help with these. */
function knownReason(status: number, answer: string): string | undefined {
  if (answer.includes('daily_quota_exceeded')) return 'the daily email limit of Resend is used up. It starts again at midnight UTC (5:30 AM in India)';
  if (answer.includes('monthly_quota_exceeded')) return 'the monthly email limit of Resend is used up';
  if (status === 401) return 'Resend does not accept the API key';
  if (status === 403 && /testing emails/i.test(answer)) return "Resend's test sender reaches only your own address. Use a sender on your own domain";
  if (status === 403 && /domain is not verified/i.test(answer)) return 'the domain of the sender address is not verified in Resend';
  return undefined;
}

/** Returns why the email was not sent, or undefined when Resend accepted it. */
async function deliver(to: string, { kind, subject, html: body }: Content): Promise<string | undefined> {
  const { RESEND_API_KEY: key, EMAIL_FROM: from } = process.env;
  if (!key || !from) {
    // The email holds a secret exam code, so it is printed only in development.
    if (isProduction) console.error(`Email ${kind} was not sent: RESEND_API_KEY and EMAIL_FROM are not both set`);
    else console.log(`\n✉️  Not sent, because RESEND_API_KEY and EMAIL_FROM are not both set\n   To: ${to}\n   ${subject}\n${asText(body)}\n`);
    return 'email is not set up';
  }
  if (DEMO_ADDRESS.test(to)) return 'this is a demo address';

  const request = {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      // Resend sends an email with the same key only once, so trying again is safe.
      'Idempotency-Key': randomUUID(),
    },
    body: JSON.stringify({ from, to: [to], subject: subject.replace(/\s+/g, ' '), html: body, text: asText(body) }),
  };
  const url = `${process.env.RESEND_BASE_URL || 'https://api.resend.com'}/emails`;
  for (let attempt = 1; ; attempt++) {
    let waitMs = 1000 * attempt;
    let problem: string;
    let canRetry = true;
    try {
      const res = await fetch(url, { ...request, signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (res.ok) return undefined;
      const answer = await res.text();
      console.error(`Resend refused email ${kind} (${res.status}):`, answer.slice(0, 500));
      const reason = knownReason(res.status, answer);
      problem = reason ?? `the email provider refused it (${res.status})`;
      canRetry = !reason && (res.status === 429 || res.status >= 500);
      waitMs = Math.min(Number(res.headers.get('retry-after')) * 1000 || waitMs, LONGEST_WAIT_MS);
    } catch (err) {
      console.error(`Resend could not be reached for email ${kind}:`, err);
      problem = 'the email provider could not be reached';
    }
    if (!canRetry || attempt === ATTEMPTS) return problem;
    await new Promise((r) => setTimeout(r, waitMs));
  }
}

/** The same email for programs that do not show HTML. */
const asText = (body: string) =>
  body
    .replace(/<a href="([^"]*)"[^>]*>(.*?)<\/a>/g, '$2: $1')
    .replace(/<br>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
