'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  Camera,
  Mic,
  Monitor,
  AlertTriangle,
  ShieldCheck,
  ArrowRight,
  Wifi,
  UserCheck,
} from 'lucide-react';
import { ExamSession, Assessment, Candidate, MAX_STRIKES, PROCTORING_CONSENT } from '@platform/shared';
import { api } from '../../lib/api';
import { AudioMonitor, openCameraAndMicrophone } from '../../lib/proctoringEngine';

const describeProblem = (err: unknown): string => {
  switch (err instanceof DOMException ? err.name : '') {
    case 'NotAllowedError':
      return 'Access was refused. Allow the camera and microphone for this site in your browser settings, then try again.';
    case 'NotFoundError':
      return 'No camera or no microphone was found. Connect both, then try again.';
    case 'NotReadableError':
      return 'Another program is using your camera or microphone. Close it, then try again.';
    default:
      return 'The camera and microphone could not be opened. Check that both are connected, then try again. If this page opened inside another app, open it in Chrome or Safari.';
  }
};

interface ExamPreCheckViewProps {
  session: ExamSession;
  assessment: Assessment;
  candidate: Candidate;
  onCompletePreCheck: (data: {
    camera: boolean;
    microphone: boolean;
    browser: boolean;
    latency: number;
    consent: string;
  }) => Promise<void>;
}

export const ExamPreCheckView: React.FC<ExamPreCheckViewProps> = ({
  session,
  assessment,
  candidate,
  onCompletePreCheck,
}) => {
  const [devicesReady, setDevicesReady] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [micLevel, setMicLevel] = useState(0);
  const [heardSound, setHeardSound] = useState(false);
  const [browserValid, setBrowserValid] = useState<boolean | null>(null);
  const [latency, setLatency] = useState<number | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  // The camera and microphone stay off until the candidate agrees, and go off again if they change their mind.
  const [consented, setConsented] = useState(false);
  const [agreedToRules, setAgreedToRules] = useState(false);
  const [loading, setLoading] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    setBrowserValid('mediaDevices' in navigator && 'AudioContext' in window && 'WebAssembly' in window);
    api.measureLatency().then(setLatency, () => setLatency(null));
  }, []);

  // Opens the devices, and again each time the candidate asks to retry
  useEffect(() => {
    if (!consented) return;
    let cancelled = false;
    let monitor: AudioMonitor | undefined;
    let timer: ReturnType<typeof setInterval> | undefined;
    const lost = () => {
      if (cancelled) return;
      setDevicesReady(false);
      setProblem('Your camera or microphone was disconnected. Connect it, then try again.');
    };

    setProblem(null);
    openCameraAndMicrophone().then(
      (stream) => {
        if (cancelled) return stream.getTracks().forEach((t) => t.stop());
        streamRef.current = stream;
        stream.getTracks().forEach((t) => (t.onended = lost));
        if (videoRef.current) videoRef.current.srcObject = stream;
        monitor = new AudioMonitor(stream);
        timer = setInterval(() => {
          const { level } = monitor!.read();
          setMicLevel(level);
          if (level > 0) setHeardSound(true);
        }, 150);
        setDevicesReady(true);
      },
      (err) => !cancelled && setProblem(describeProblem(err)),
    );

    return () => {
      cancelled = true;
      setDevicesReady(false);
      setHeardSound(false);
      setMicLevel(0);
      setProblem(null);
      clearInterval(timer);
      monitor?.close();
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [attempt, consented]);

  const canStart = consented && devicesReady && browserValid === true && agreedToRules && !loading;

  const handleStartExam = async () => {
    if (!canStart) return;
    setLoading(true);
    setStartError(null);
    try {
      await onCompletePreCheck({ camera: true, microphone: true, browser: true, latency: latency ?? 0, consent: PROCTORING_CONSENT.version });
    } catch (err: unknown) {
      setStartError(err instanceof Error ? err.message : 'The exam could not be started. Please try again.');
      setLoading(false);
    }
  };

  return (
    <div style={{ maxWidth: 880, margin: '0 auto', padding: '36px 20px', display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Step Header */}
      <div style={{ textAlign: 'center' }}>
        <h1 style={{ fontSize: 22, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 4 }}>
          Hardware & Sensor Verification
        </h1>
        <p style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
          Candidate: <strong style={{ color: 'var(--text-primary)' }}>{candidate.name}</strong> • Assessment: <strong>{assessment.title}</strong> ({assessment.durationMinutes} Mins)
        </p>
      </div>

      {/* Consent */}
      <div className="glass-panel" style={{ padding: 20 }}>
        <h2 style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
          <Camera size={16} color="var(--accent-primary)" /> Your camera and microphone
        </h2>
        <ul style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--text-secondary)', paddingLeft: 18, marginBottom: 14, display: 'flex', flexDirection: 'column', gap: 4 }}>
          {PROCTORING_CONSENT.points.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={consented}
            disabled={loading}
            onChange={(e) => setConsented(e.target.checked)}
            style={{ width: 16, height: 16, flexShrink: 0, cursor: 'pointer', accentColor: 'var(--accent-primary)' }}
          />
          {PROCTORING_CONSENT.statement}
        </label>
        <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 10 }}>
          Your camera is off until you agree. If you do not agree, close this page and contact the people who invited you.
        </p>
      </div>

      {/* Main Pre-check Grid */}
      <div className="exam-check-grid">
        {/* Camera Live Preview & Face Positioning */}
        <div className="glass-panel" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Camera size={16} color="var(--accent-primary)" />
              <h3 style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)' }}>Webcam & Alignment</h3>
            </div>
            <span
              style={{
                fontSize: 11,
                fontWeight: 600,
                padding: '2px 8px',
                borderRadius: 4,
                background: devicesReady ? 'var(--tint-success)' : 'var(--tint-danger)',
                color: devicesReady ? 'var(--text-success)' : 'var(--text-danger)',
              }}
            >
              {devicesReady ? 'CAMERA ON' : consented ? 'REQUIRED' : 'CAMERA OFF'}
            </span>
          </div>

          <div
            style={{
              height: 240,
              borderRadius: 8,
              background: '#090d14',
              border: '1px solid #1e293b',
              position: 'relative',
              overflow: 'hidden',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                transform: 'scaleX(-1)',
                display: devicesReady ? 'block' : 'none',
              }}
            />

            {/* Subtle Alignment Boundary */}
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                pointerEvents: 'none',
              }}
            >
              <div
                style={{
                  width: 130,
                  height: 160,
                  borderRadius: 12,
                  border: '1px dashed #475569',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexDirection: 'column',
                  gap: 4,
                }}
              >
                <UserCheck size={28} color="#94a3b8" />
                <span style={{ fontSize: 10, color: '#94a3b8', fontWeight: 500 }}>FACE REGION</span>
              </div>
            </div>

            {problem && (
              <div
                role="alert"
                style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, padding: 20, background: '#090d14', textAlign: 'center' }}
              >
                <AlertTriangle size={24} color="#f87171" />
                <p style={{ fontSize: 13, color: '#f1f5f9' }}>{problem}</p>
                <button
                  onClick={() => setAttempt((n) => n + 1)}
                  style={{ padding: '6px 14px', borderRadius: 6, background: '#2563eb', border: 'none', color: '#fff', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
                >
                  Try again
                </button>
              </div>
            )}
          </div>

          <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Sit so that your face is inside the frame, with light in front of you. You need to be visible during the whole test.
          </p>
        </div>

        {/* Hardware Status & Rules */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Sensor checks */}
          <div className="glass-panel" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h3 style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
              Sensor Checklist
            </h3>

            {/* Mic Meter */}
            <div style={{ padding: 10, borderRadius: 6, background: 'var(--bg-secondary)', border: '1px solid var(--border-color)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 500 }}>
                  <Mic size={14} color="var(--accent-primary)" /> Microphone Input
                </div>
                <span style={{ fontSize: 11, color: devicesReady && heardSound ? 'var(--text-success)' : 'var(--text-warning)', fontWeight: 600 }}>
                  {!devicesReady ? 'Required' : heardSound ? 'Working' : 'No sound yet. Say something.'}
                </span>
              </div>
              <div style={{ height: 4, background: 'var(--bg-active)', borderRadius: 2, overflow: 'hidden' }}>
                <div
                  style={{
                    height: '100%',
                    width: `${micLevel}%`,
                    background: 'var(--accent-success)',
                    transition: 'width 0.15s ease',
                  }}
                />
              </div>
            </div>

            {/* Latency */}
            <div style={{ padding: 10, borderRadius: 6, background: 'var(--bg-secondary)', border: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 500 }}>
                <Wifi size={14} color="var(--text-info)" /> Network Latency
              </div>
              <span style={{ fontSize: 11, color: 'var(--text-success)', fontWeight: 600 }}>{latency === null ? 'Not measured' : `${latency} ms`}</span>
            </div>

            {/* Browser Environment */}
            <div style={{ padding: 10, borderRadius: 6, background: 'var(--bg-secondary)', border: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 500 }}>
                <Monitor size={14} color="var(--text-indigo)" /> Browser Assessment Environment
              </div>
              <span style={{ fontSize: 11, color: browserValid === false ? 'var(--text-danger)' : 'var(--text-success)', fontWeight: 600 }}>
                {browserValid === false ? 'Not supported. Use a current Chrome, Edge, Firefox or Safari.' : 'Supported'}
              </span>
            </div>
          </div>

          {/* Assessment Integrity Notice */}
          <div className="glass-panel" style={{ padding: '16px' }}>
            <h4 style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
              <ShieldCheck size={15} color="var(--accent-primary)" /> Integrity & Strike Policy
            </h4>
            <ul style={{ fontSize: 12, color: 'var(--text-secondary)', paddingLeft: 16, marginBottom: 14, display: 'flex', flexDirection: 'column', gap: 3 }}>
              <li>Leaving this page, pasting outside text, opening developer tools or turning the camera off gives a warning. <strong>{MAX_STRIKES} warnings end the exam.</strong></li>
              <li className="exam-touch-only">
                <strong>On a phone:</strong> turn on Do Not Disturb, close other apps, plug in the charger, and stand the phone up so that the front camera sees your face. Answering a call, opening another app or locking the screen counts as leaving this page.
              </li>
              <li>Your answers are saved as you go and graded when time runs out.</li>
            </ul>

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 12,
                fontWeight: 500,
                color: 'var(--text-primary)',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={agreedToRules}
                onChange={(e) => setAgreedToRules(e.target.checked)}
                style={{ width: 15, height: 15, cursor: 'pointer', accentColor: 'var(--accent-primary)' }}
              />
              I agree to follow these exam rules
            </label>
          </div>
        </div>
      </div>

      {startError && <p role="alert" style={{ textAlign: 'center', fontSize: 13, color: 'var(--text-danger)' }}>{startError}</p>}

      {/* Start Button */}
      <div style={{ display: 'flex', justifyContent: 'center', marginTop: 4 }}>
        <button
          onClick={handleStartExam}
          disabled={!canStart}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '12px 28px',
            borderRadius: 8,
            background: canStart ? 'var(--accent-fill)' : 'var(--bg-active)',
            color: canStart ? 'var(--on-accent)' : 'var(--text-muted)',
            border: 'none',
            fontWeight: 600,
            fontSize: 14,
            cursor: canStart ? 'pointer' : 'not-allowed',
            transition: 'background 0.15s ease',
          }}
        >
          {loading ? 'Initializing Assessment...' : 'Start Assessment'}
          <ArrowRight size={16} />
        </button>
      </div>
    </div>
  );
};
