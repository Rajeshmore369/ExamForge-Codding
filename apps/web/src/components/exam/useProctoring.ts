'use client';

import { RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { MAX_STRIKES, ProctoringEventType, ProctoringSession } from '@platform/shared';
import { api, ApiError, EXAM_OVER_EVENT, ProctoringDetail } from '../../lib/api';
import { isTouchDevice } from '../../lib/device';
import { ClientProctoringEngine, ProctoringTelemetry } from '../../lib/proctoringEngine';

const HEARTBEAT_MS = 10_000;
const NOTICE_MS = 8000;
// Losing focus and hiding the tab arrive as separate browser events. Waiting shows which of the two it was.
const FOCUS_LOSS_DELAY_MS = 300;
// On a phone, brushing the notification bar takes focus for a moment.
const TOUCH_FOCUS_LOSS_DELAY_MS = 2000;
// How long a phone gets to turn the camera back on by itself after the candidate returns.
const RECOVERY_MS = 1000;
// A person does not type this many characters in one input event.
const MAX_TYPED_AT_ONCE = 80;

const MESSAGES: Partial<Record<ProctoringEventType, string>> = {
  TAB_SWITCH: 'You left the exam tab. Please stay on this page until you finish.',
  WINDOW_BLUR: 'You moved to another window. Please stay on this page until you finish.',
  COPY_PASTE_ATTEMPT: 'You can only copy, cut and paste your own text inside the answer box.',
  DEVTOOLS_ATTEMPT: 'Developer tools are not allowed during the exam.',
  CAMERA_DISABLED: 'Your camera or microphone stopped. Please turn it back on.',
  NO_FACE: 'We cannot see your face. Please sit in front of the camera with enough light.',
  MULTIPLE_FACES: 'The camera sees more than one face. Please take the exam alone.',
  VOICE_DETECTED: 'We hear something that sounds like speech. Please keep the room quiet.',
};

const isDevtoolsShortcut = (e: KeyboardEvent) => {
  const key = e.key.toLowerCase();
  if (e.key === 'F12') return true;
  if ((e.ctrlKey || e.metaKey) && key === 'u') return true;
  // With Alt held, macOS reports a special character as the key, so the physical key is used.
  return ((e.ctrlKey && e.shiftKey) || (e.metaKey && (e.altKey || e.shiftKey))) && ['KeyI', 'KeyJ', 'KeyC'].includes(e.code);
};

const normalize = (text: string) => text.replace(/\r\n/g, '\n');

interface Options {
  sessionId: string;
  initial: ProctoringSession;
  videoRef: RefObject<HTMLVideoElement | null>;
  editorRef: RefObject<HTMLTextAreaElement | null>;
  /** Runs before an event is sent, because the event may end the exam. */
  beforeReport: () => Promise<void>;
  /** The server ended the exam for a reason other than strikes. */
  onOver: () => void;
}

/** Watches the candidate's browser and reports to the API, which decides the strikes. */
export function useProctoring({ sessionId, initial, videoRef, editorRef, beforeReport, onOver }: Options) {
  const [strikes, setStrikes] = useState(initial.strikes);
  const [trustScore, setTrustScore] = useState(initial.trustScore);
  const [warning, setWarning] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<ProctoringTelemetry | null>(null);
  const [connecting, setConnecting] = useState(true);
  const engineRef = useRef<ClientProctoringEngine | null>(null);
  const telemetryRef = useRef<ProctoringTelemetry | null>(null);
  const strikesRef = useRef(initial.strikes);
  const queue = useRef<Parameters<typeof api.emitProctoringEvent>[0][]>([]);
  const sending = useRef(false);
  const ownClipboard = useRef<string | null>(null);
  const stopped = useRef(false);
  const callbacks = useRef({ beforeReport, onOver });
  callbacks.current = { beforeReport, onOver };

  const endedByStrikes = strikes >= MAX_STRIKES;

  const handleStatus = useCallback((status: Awaited<ReturnType<typeof api.sendHeartbeat>>, type?: ProctoringEventType) => {
    setTrustScore(status.trustScore);
    if (status.strikes > strikesRef.current && type) setWarning(MESSAGES[type] ?? null);
    strikesRef.current = status.strikes;
    setStrikes(status.strikes);
    if (status.state !== 'IN_PROGRESS' && status.strikes < MAX_STRIKES) callbacks.current.onOver();
  }, []);

  /** Sends waiting events in order. Events are kept while the connection is down. */
  const flush = useCallback(async () => {
    if (sending.current) return;
    sending.current = true;
    try {
      while (queue.current.length && !stopped.current) {
        await callbacks.current.beforeReport();
        try {
          handleStatus(await api.emitProctoringEvent(queue.current[0]), queue.current[0].type);
        } catch (err) {
          if (!(err instanceof ApiError)) return; // No connection: the next heartbeat tries again.
          if (err.code === 'EXAM_OVER') return void (stopped.current || callbacks.current.onOver());
        }
        queue.current.shift();
      }
    } finally {
      sending.current = false;
    }
  }, [handleStatus]);

  const report = useCallback(
    (type: ProctoringEventType, detail?: ProctoringDetail) => {
      if (stopped.current || strikesRef.current >= MAX_STRIKES) return;
      if (['NO_FACE', 'MULTIPLE_FACES', 'VOICE_DETECTED'].includes(type)) setNotice(MESSAGES[type]!);
      queue.current.push({ sessionId, eventId: crypto.randomUUID(), type, detail, evidenceBase64: engineRef.current?.captureSnapshot() });
      void flush();
    },
    [sessionId, flush],
  );

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  const stop = useCallback(() => {
    stopped.current = true;
    engineRef.current?.destroy();
    engineRef.current = null;
  }, []);

  useEffect(() => {
    if (endedByStrikes) stop();
  }, [endedByStrikes, stop]);

  // Camera, microphone and heartbeat
  useEffect(() => {
    if (!videoRef.current) return;
    stopped.current = false;
    const engine = new ClientProctoringEngine(
      videoRef.current,
      ({ type, detail }) => report(type, detail),
      (t) => {
        telemetryRef.current = t;
        setTelemetry(t);
      },
    );
    engineRef.current = engine;
    void engine.start().finally(() => setConnecting(false));

    const heartbeat = async () => {
      const t = telemetryRef.current;
      if (stopped.current) return;
      try {
        handleStatus(
          await api.sendHeartbeat({
            sessionId,
            camera: Boolean(t?.cameraOn),
            microphone: Boolean(t?.microphoneOn),
            faceCheck: t?.faceCheck === 'ON',
            focused: document.hasFocus() && !document.hidden,
          }),
        );
        void flush();
      } catch (err) {
        if (err instanceof ApiError && err.code === 'EXAM_OVER' && !stopped.current) callbacks.current.onOver();
      }
    };
    const timer = setInterval(heartbeat, HEARTBEAT_MS);
    return () => {
      clearInterval(timer);
      stop();
    };
  }, [sessionId, videoRef, report, flush, handleStatus, stop]);

  // Someone who is typing learns from the next save that staff stopped the exam. The heartbeat tells the others.
  useEffect(() => {
    const onExamOver = () => void (stopped.current || callbacks.current.onOver());
    window.addEventListener(EXAM_OVER_EVENT, onExamOver);
    return () => window.removeEventListener(EXAM_OVER_EVENT, onExamOver);
  }, []);

  // Leaving the page
  const connectingRef = useRef(connecting);
  connectingRef.current = connecting;
  useEffect(() => {
    let away = false; // One report for each time the candidate leaves, until they come back
    let timer: ReturnType<typeof setTimeout> | undefined;
    const leave = (type: 'TAB_SWITCH' | 'WINDOW_BLUR') => {
      if (away) return;
      away = true;
      report(type);
    };
    const onVisibility = () => {
      if (document.hidden) leave('TAB_SWITCH');
      else if (document.hasFocus()) away = false;
    };
    const onBlur = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        // The browser's own camera permission question also takes focus.
        if (!document.hidden && !document.hasFocus() && !connectingRef.current) leave('WINDOW_BLUR');
      }, isTouchDevice() ? TOUCH_FOCUS_LOSS_DELAY_MS : FOCUS_LOSS_DELAY_MS);
    };
    const onFocus = () => {
      clearTimeout(timer);
      away = false;
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
    };
  }, [report]);

  // Copying, pasting and developer tools. These events also cover menus, the mouse and mobile keyboards.
  useEffect(() => {
    let draggingOwnCode = false;
    const inEditor = (e: Event) => e.target === editorRef.current;

    const onCopyOrCut = (e: ClipboardEvent) => {
      const editor = editorRef.current;
      if (inEditor(e) && editor) {
        ownClipboard.current = normalize(editor.value.slice(editor.selectionStart, editor.selectionEnd));
        return;
      }
      e.preventDefault();
      report('COPY_PASTE_ATTEMPT', { action: e.type === 'cut' ? 'CUT' : 'COPY' });
    };
    const onPaste = (e: ClipboardEvent) => {
      const text = normalize(e.clipboardData?.getData('text/plain') ?? '');
      if (inEditor(e) && text !== '' && text === ownClipboard.current) return;
      e.preventDefault();
      report('COPY_PASTE_ATTEMPT', { action: 'PASTE', count: Math.min(text.length, 100_000) });
    };
    const onDragStart = (e: DragEvent) => {
      draggingOwnCode = inEditor(e);
      if (!draggingOwnCode) e.preventDefault();
    };
    const onDragEnd = () => (draggingOwnCode = false);
    const onDragOver = (e: DragEvent) => {
      // Without this the browser would open a dropped file instead of sending a drop event.
      if (!draggingOwnCode) e.preventDefault();
    };
    const onDrop = (e: DragEvent) => {
      if (draggingOwnCode && inEditor(e)) return;
      e.preventDefault();
      report('COPY_PASTE_ATTEMPT', { action: 'DROP' });
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isDevtoolsShortcut(e)) return;
      e.preventDefault();
      if (!e.repeat) report('DEVTOOLS_ATTEMPT');
    };
    // On a phone, a long press selects text in the editor. Blocking its menu would block selecting as well.
    const onContextMenu = (e: Event) => {
      if (!(inEditor(e) && isTouchDevice())) e.preventDefault();
    };

    const listeners: [string, (e: any) => void][] = [
      ['copy', onCopyOrCut],
      ['cut', onCopyOrCut],
      ['paste', onPaste],
      ['dragstart', onDragStart],
      ['dragend', onDragEnd],
      ['dragover', onDragOver],
      ['drop', onDrop],
      ['keydown', onKeyDown],
      ['contextmenu', onContextMenu],
    ];
    listeners.forEach(([type, fn]) => document.addEventListener(type, fn, true));
    return () => listeners.forEach(([type, fn]) => document.removeEventListener(type, fn, true));
  }, [report, editorRef]);

  /** Refuses a change that adds more text at once than a person can type, such as from a browser extension. */
  const acceptsChange = (before: string, after: string, inputType?: string, caret = 0): boolean => {
    const known = ['insertFromPaste', 'insertFromDrop', 'historyUndo', 'historyRedo'].includes(inputType ?? '');
    const added = after.length - before.length;
    if (known || added <= MAX_TYPED_AT_ONCE) return true;
    // Phone keyboards have their own paste button, which does not send a paste event.
    const own = ownClipboard.current;
    if (own && added <= own.length && after.slice(0, caret).endsWith(own)) return true;
    report('COPY_PASTE_ATTEMPT', { action: 'INSERT', count: Math.min(added, 100_000) });
    return false;
  };

  const reconnect = useCallback(async () => {
    setConnecting(true);
    await engineRef.current?.connect();
    setConnecting(false);
  }, []);

  // A phone turns the camera off when the candidate leaves, and may not turn it on again.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onVisibility = () => {
      clearTimeout(timer);
      if (document.hidden) return;
      timer = setTimeout(() => {
        const engine = engineRef.current;
        if (engine && !connectingRef.current && !engine.devicesLive()) void reconnect();
      }, RECOVERY_MS);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [reconnect]);

  // Keeps the screen on, because a phone that locks itself counts as leaving the page. The browser lets go of this
  // each time the page is hidden.
  useEffect(() => {
    let lock: WakeLockSentinel | undefined;
    let over = false;
    const keepOn = async () => {
      if (document.hidden || !('wakeLock' in navigator)) return;
      const next = await navigator.wakeLock.request('screen').catch(() => undefined);
      if (over) void next?.release();
      else lock = next;
    };
    void keepOn();
    document.addEventListener('visibilitychange', keepOn);
    return () => {
      over = true;
      document.removeEventListener('visibilitychange', keepOn);
      void lock?.release();
    };
  }, []);

  // The back button or back swipe would leave the exam. It stays on this page instead.
  useEffect(() => {
    const stay = () => window.history.pushState(window.history.state, '');
    stay();
    window.addEventListener('popstate', stay);
    return () => window.removeEventListener('popstate', stay);
  }, []);

  return {
    strikes,
    trustScore,
    endedByStrikes,
    warning,
    dismissWarning: () => setWarning(null),
    notice,
    telemetry,
    connecting,
    devicesOff: !connecting && Boolean(telemetry) && !(telemetry!.cameraOn && telemetry!.microphoneOn),
    reconnect,
    acceptsChange,
    stop,
  };
}
