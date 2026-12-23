import { randomUUID } from 'crypto';
import { z } from 'zod';
import { db } from './db';
import type {
  ExamSession,
  Monitoring,
  MonitoringGapReason,
  ProctoringEventType,
  ProctoringSession,
  Severity,
} from '@platform/shared';

const SAME_INCIDENT_MS = 2000;
const HEARTBEAT_LIMIT_MS = 30_000;
const MAX_EVENTS = 500;
const MAX_IMAGES = 100;
const MAX_IMAGE_LENGTH = 200_000;
const MAX_GAPS = 200;
const MIN_TRUST = 10;
/** Camera pictures are deleted this long after they were taken. The record of what happened stays. */
export const PICTURE_LIFETIME_MS = 24 * 60 * 60_000;
const PICTURE_CHECK_MS = 60_000;

type Counter = keyof ProctoringSession['violationsCount'];
interface Rule {
  severity: Severity;
  penalty: number;
  /** The most this kind of event can take off the trust score in one exam. */
  maxPenalty?: number;
  /** Strikes are only for things the browser knows for certain. */
  strike?: boolean;
  counter: Counter;
  message: string;
}

/**
 * The browser reports what happened. What it is worth is decided here.
 * Face and voice detection can be wrong, so those signals are for a person to review: they lower the
 * trust score up to a limit, but they never count towards ending an exam.
 */
const RULES = {
  TAB_SWITCH: { severity: 'HIGH', penalty: 8, strike: true, counter: 'tabSwitches', message: 'Left the exam tab' },
  WINDOW_BLUR: { severity: 'MEDIUM', penalty: 4, strike: true, counter: 'windowBlurs', message: 'Moved to another window' },
  COPY_PASTE_ATTEMPT: { severity: 'MEDIUM', penalty: 6, strike: true, counter: 'copyPastes', message: 'Tried to copy from or paste into the exam' },
  DEVTOOLS_ATTEMPT: { severity: 'HIGH', penalty: 8, strike: true, counter: 'devtoolsAttempts', message: 'Tried to open developer tools' },
  CAMERA_DISABLED: { severity: 'CRITICAL', penalty: 10, strike: true, counter: 'cameraInterruptions', message: 'Camera or microphone was turned off or disconnected' },
  MULTIPLE_FACES: { severity: 'HIGH', penalty: 10, maxPenalty: 20, counter: 'multipleFaces', message: 'More than one face seen by the camera' },
  NO_FACE: { severity: 'MEDIUM', penalty: 4, maxPenalty: 12, counter: 'noFace', message: 'No face seen by the camera' },
  VOICE_DETECTED: { severity: 'LOW', penalty: 2, maxPenalty: 8, counter: 'audioAnomalies', message: 'Speech-like sound heard' },
} satisfies Partial<Record<ProctoringEventType, Rule>>;
type ReportedType = keyof typeof RULES;

export const proctoringEventSchema = z.strictObject({
  sessionId: z.string().optional(),
  /** Made by the browser for each event, so that an event sent twice counts once. */
  eventId: z.uuid().optional(),
  type: z.enum(Object.keys(RULES) as [ReportedType, ...ReportedType[]]),
  evidenceBase64: z
    .string()
    .max(MAX_IMAGE_LENGTH)
    .regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/, 'Evidence must be a JPEG image')
    .optional(),
  detail: z
    .strictObject({
      action: z.enum(['COPY', 'CUT', 'PASTE', 'DROP', 'INSERT', 'CAMERA', 'MICROPHONE', 'COVERED']).optional(),
      count: z.number().int().min(0).max(100_000).optional(),
    })
    .optional(),
});

export const heartbeatSchema = z.strictObject({
  sessionId: z.string().optional(),
  camera: z.boolean(),
  microphone: z.boolean(),
  faceCheck: z.boolean(),
  focused: z.boolean(),
});

export const newProctoringSession = (examSessionId: string): ProctoringSession => ({
  id: `proc_${randomUUID()}`,
  examSessionId,
  trustScore: 100,
  violationsCount: {
    tabSwitches: 0,
    multipleFaces: 0,
    noFace: 0,
    audioAnomalies: 0,
    windowBlurs: 0,
    fullscreenExits: 0,
    copyPastes: 0,
    cameraInterruptions: 0,
    devtoolsAttempts: 0,
  },
  strikes: 0,
  monitoring: { monitoredSeconds: 0, gaps: [] },
  events: [],
});

export const proctoringStatus = (session: ExamSession) => ({
  state: session.state,
  strikes: session.proctoringSession.strikes,
  trustScore: session.proctoringSession.trustScore,
});

// Leaving the tab also takes focus from the window, so the two are one incident.
const incidentOf = (type: ProctoringEventType) => (type === 'WINDOW_BLUR' ? 'TAB_SWITCH' : type);

/** Records an event and returns the number of strikes. */
export function recordEvent(session: ExamSession, input: z.infer<typeof proctoringEventSchema>): number {
  const proctoring = session.proctoringSession;
  const now = Date.now();
  const { eventId } = input;
  // A phone that sleeps can lose the answer to an event that arrived here, and then sends the event again.
  if (eventId && proctoring.events.some((e) => e.metadata?.eventId === eventId)) return proctoring.strikes;
  const repeated = proctoring.events.some(
    (e) => incidentOf(e.type) === incidentOf(input.type) && now - Date.parse(e.occurredAt) < SAME_INCIDENT_MS,
  );
  if (repeated) return proctoring.strikes;

  const rule: Rule = RULES[input.type];
  const earlier = proctoring.violationsCount[rule.counter]++;
  const left = (rule.maxPenalty ?? Infinity) - earlier * rule.penalty;
  proctoring.trustScore = Math.max(MIN_TRUST, proctoring.trustScore - Math.max(0, Math.min(rule.penalty, left)));
  if (rule.strike) proctoring.strikes++;
  db.examSessions.save(session.id);

  if (proctoring.events.length < MAX_EVENTS) {
    const hasRoom = proctoring.events.filter((e) => e.evidenceUrl || e.hasEvidence || e.evidenceDeletedAt).length < MAX_IMAGES;
    proctoring.events.push({
      id: `pe_${randomUUID()}`,
      proctoringSessionId: proctoring.id,
      type: input.type,
      severity: rule.severity,
      evidenceUrl: hasRoom ? input.evidenceBase64 : undefined,
      metadata: {
        message: input.detail?.action === 'COVERED' ? 'Camera picture is black, so no face can be seen' : rule.message,
        ...input.detail,
        ...(eventId && { eventId }),
        ...(rule.strike && { strike: proctoring.strikes }),
      },
      occurredAt: new Date(now).toISOString(),
    });
  }
  return proctoring.strikes;
}

// ---------------- Deleting old pictures ----------------
export function startPictureDeletion() {
  const check = () =>
    db
      .deletePicturesBefore(Date.now() - PICTURE_LIFETIME_MS)
      .catch((err) => console.error('Old camera pictures could not be deleted yet:', err.message));
  void check();
  setInterval(check, PICTURE_CHECK_MS).unref();
}

// ---------------- Monitored time ----------------
type Signal = NonNullable<Monitoring['lastSignal']>;

/** Counts the time since the last heartbeat as monitored, or records it as a gap. */
function advance(session: ExamSession, beat: Signal) {
  const { monitoring } = session.proctoringSession;
  const previous = monitoring.lastSignal ?? { at: Date.parse(session.startedAt!), problem: undefined };
  const elapsed = beat.at - previous.at;
  if (elapsed <= 0) return;
  const reason = elapsed > HEARTBEAT_LIMIT_MS ? 'NO_SIGNAL' : (beat.problem ?? previous.problem);
  if (!reason) {
    monitoring.monitoredSeconds += elapsed / 1000;
    return;
  }
  const from = new Date(previous.at).toISOString();
  const to = new Date(beat.at).toISOString();
  const latest = monitoring.gaps.at(-1);
  if (latest?.reason === reason && latest.to === from) latest.to = to;
  else if (monitoring.gaps.length < MAX_GAPS) monitoring.gaps.push({ from, to, reason });
}

export function recordHeartbeat(session: ExamSession, input: z.infer<typeof heartbeatSchema>) {
  const problem: MonitoringGapReason | undefined = !input.camera
    ? 'CAMERA_OFF'
    : !input.microphone
      ? 'MICROPHONE_OFF'
      : !input.faceCheck
        ? 'FACE_CHECK_OFF'
        : !input.focused
          ? 'AWAY_FROM_EXAM'
          : undefined;
  const beat = { at: Date.now(), problem };
  advance(session, beat);
  session.proctoringSession.monitoring.lastSignal = beat;
  db.examSessions.save(session.id);
}

export function closeMonitoring(session: ExamSession) {
  const { proctoringSession: proctoring } = session;
  const endedAt = Date.parse(session.submittedAt!);
  advance(session, { at: endedAt });
  delete proctoring.monitoring.lastSignal;
  proctoring.endedAt = session.submittedAt;
  const total = (endedAt - Date.parse(session.startedAt!)) / 1000;
  const { monitoring } = proctoring;
  monitoring.monitoredSeconds = Math.round(monitoring.monitoredSeconds);
  monitoring.coveragePercent = total > 0 ? Math.min(100, Math.round((monitoring.monitoredSeconds / total) * 100)) : 100;
}
