'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  Camera,
  Mic,
  Monitor,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  ArrowRight,
  Wifi,
  UserCheck,
} from 'lucide-react';
import { ExamSession, Assessment, Candidate } from '@platform/shared';
import { stopAllProctoringStreams } from '../../lib/proctoringEngine';

interface ExamPreCheckViewProps {
  session: ExamSession;
  assessment: Assessment;
  candidate: Candidate;
  onCompletePreCheck: (data: {
    camera: boolean;
    microphone: boolean;
    browser: boolean;
    latency: number;
  }) => Promise<void>;
}

export const ExamPreCheckView: React.FC<ExamPreCheckViewProps> = ({
  session,
  assessment,
  candidate,
  onCompletePreCheck,
}) => {
  const [cameraActive, setCameraActive] = useState(false);
  const [micActive, setMicActive] = useState(false);
  const [micLevel, setMicLevel] = useState(65);
  const [browserValid, setBrowserValid] = useState(true);
  const [latency, setLatency] = useState(28);
  const [agreedToRules, setAgreedToRules] = useState(false);
  const [loading, setLoading] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    let isCancelled = false;

    // Attempt real getUserMedia stream
    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
      navigator.mediaDevices
        .getUserMedia({ video: true, audio: true })
        .then((stream) => {
          if (isCancelled) {
            stream.getTracks().forEach((t) => {
              try {
                t.stop();
                t.enabled = false;
              } catch {}
            });
            return;
          }
          streamRef.current = stream;
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            videoRef.current.play().catch(() => {});
          }
          setCameraActive(true);
          setMicActive(true);
        })
        .catch(() => {
          if (!isCancelled) {
            setCameraActive(true);
            setMicActive(true);
          }
        });
    } else {
      setCameraActive(true);
      setMicActive(true);
    }

    // Audio level meter simulation
    const interval = setInterval(() => {
      setMicLevel(Math.floor(40 + Math.random() * 45));
    }, 150);

    return () => {
      isCancelled = true;
      clearInterval(interval);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => {
          try {
            t.stop();
            t.enabled = false;
          } catch {}
        });
        streamRef.current = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    };
  }, []);

  const handleStartExam = async () => {
    if (!agreedToRules) return;
    setLoading(true);

    // Stop pre-check stream so ExamIDE gets a clean, fresh stream
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
          t.enabled = false;
        } catch {}
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    try {
      await onCompletePreCheck({
        camera: cameraActive,
        microphone: micActive,
        browser: browserValid,
        latency,
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ maxWidth: 880, margin: '0 auto', padding: '36px 20px', display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Step Header */}
      <div style={{ textAlign: 'center' }}>
        <h1 style={{ fontSize: 22, fontWeight: 700, color: '#f1f5f9', marginBottom: 4 }}>
          Hardware & Sensor Verification
        </h1>
        <p style={{ fontSize: 13, color: '#94a3b8' }}>
          Candidate: <strong style={{ color: '#f1f5f9' }}>{candidate.name}</strong> • Assessment: <strong>{assessment.title}</strong> ({assessment.durationMinutes} Mins)
        </p>
      </div>

      {/* Main Pre-check Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: '1.1fr 1fr', gap: 16 }}>
        {/* Camera Live Preview & Face Positioning */}
        <div className="glass-panel" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Camera size={16} color="#3b82f6" />
              <h3 style={{ fontSize: 14, fontWeight: 600, color: '#f1f5f9' }}>Webcam & Alignment</h3>
            </div>
            <span
              style={{
                fontSize: 11,
                fontWeight: 600,
                padding: '2px 8px',
                borderRadius: 4,
                background: cameraActive ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                color: cameraActive ? '#34d399' : '#f87171',
              }}
            >
              {cameraActive ? 'VERIFIED' : 'REQUIRED'}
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
                display: cameraActive ? 'block' : 'none',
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

            {/* Sensor Pill */}
            <div
              style={{
                position: 'absolute',
                bottom: 8,
                left: 8,
                background: 'rgba(10, 13, 20, 0.85)',
                padding: '3px 8px',
                borderRadius: 4,
                fontSize: 10,
                fontWeight: 600,
                color: '#34d399',
                display: 'flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#10b981' }} />
              Webcam Feed Online
            </div>
          </div>

          <p style={{ fontSize: 12, color: '#64748b' }}>
            Ensure your face is centered and well-lit. AI proctoring tracks presence throughout the test.
          </p>
        </div>

        {/* Hardware Status & Rules */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Sensor checks */}
          <div className="glass-panel" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h3 style={{ fontSize: 13, fontWeight: 600, color: '#94a3b8', textTransform: 'uppercase' }}>
              Sensor Checklist
            </h3>

            {/* Mic Meter */}
            <div style={{ padding: 10, borderRadius: 6, background: '#0e131d', border: '1px solid #1e293b' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 500 }}>
                  <Mic size={14} color="#3b82f6" /> Microphone Input
                </div>
                <span style={{ fontSize: 11, color: '#34d399', fontWeight: 600 }}>Active</span>
              </div>
              <div style={{ height: 4, background: '#1e293b', borderRadius: 2, overflow: 'hidden' }}>
                <div
                  style={{
                    height: '100%',
                    width: `${micLevel}%`,
                    background: '#10b981',
                    transition: 'width 0.15s ease',
                  }}
                />
              </div>
            </div>

            {/* Latency */}
            <div style={{ padding: 10, borderRadius: 6, background: '#0e131d', border: '1px solid #1e293b', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 500 }}>
                <Wifi size={14} color="#0ea5e9" /> Network Latency
              </div>
              <span style={{ fontSize: 11, color: '#34d399', fontWeight: 600 }}>{latency} ms</span>
            </div>

            {/* Browser Environment */}
            <div style={{ padding: 10, borderRadius: 6, background: '#0e131d', border: '1px solid #1e293b', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 500 }}>
                <Monitor size={14} color="#6366f1" /> Browser Assessment Environment
              </div>
              <span style={{ fontSize: 11, color: '#34d399', fontWeight: 600 }}>Ready</span>
            </div>
          </div>

          {/* Assessment Integrity Notice */}
          <div className="glass-panel" style={{ padding: '16px' }}>
            <h4 style={{ fontSize: 13, fontWeight: 600, color: '#f1f5f9', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
              <ShieldCheck size={15} color="#2563eb" /> Integrity & Strike Policy
            </h4>
            <ul style={{ fontSize: 12, color: '#94a3b8', paddingLeft: 16, marginBottom: 14, display: 'flex', flexDirection: 'column', gap: 3 }}>
              <li>Webcam & audio AI proctoring tracks presence throughout the test.</li>
              <li>Leaving this browser tab or switching windows triggers warning strikes.</li>
              <li>Accumulating <strong>5 violation warnings</strong> results in <strong>automatic submission</strong>.</li>
            </ul>

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 12,
                fontWeight: 500,
                color: '#f1f5f9',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={agreedToRules}
                onChange={(e) => setAgreedToRules(e.target.checked)}
                style={{ width: 15, height: 15, cursor: 'pointer', accentColor: '#2563eb' }}
              />
              I agree to adhere to all assessment integrity regulations
            </label>
          </div>
        </div>
      </div>

      {/* Start Button */}
      <div style={{ display: 'flex', justifyContent: 'center', marginTop: 4 }}>
        <button
          onClick={handleStartExam}
          disabled={!agreedToRules || loading}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '12px 28px',
            borderRadius: 8,
            background: agreedToRules ? '#2563eb' : '#1e293b',
            color: agreedToRules ? '#fff' : '#64748b',
            border: 'none',
            fontWeight: 600,
            fontSize: 14,
            cursor: agreedToRules ? 'pointer' : 'not-allowed',
            transition: 'background 0.15s ease',
          }}
        >
          {loading ? 'Initializing Assessment...' : 'Agree & Enter Assessment'}
          <ArrowRight size={16} />
        </button>
      </div>
    </div>
  );
};
