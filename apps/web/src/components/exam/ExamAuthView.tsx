'use client';

import React, { useState } from 'react';
import { ApiError } from '../../lib/api';
import { ExamCountdown, NotOpenYet } from './ExamCountdown';
import { ShieldCheck, Key, Mail, Terminal, ArrowRight, Lock, CheckCircle2, Sparkles } from 'lucide-react';

interface ExamAuthViewProps {
  onAuthenticate: (code: string) => Promise<void>;
  initialCode?: string;
}

export const ExamAuthView: React.FC<ExamAuthViewProps> = ({ onAuthenticate, initialCode = '' }) => {
  const [secretCode, setSecretCode] = useState(initialCode);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Set while the code is right but the test has not opened yet
  const [waiting, setWaiting] = useState<NotOpenYet | null>(null);

  const enter = async () => {
    try {
      await onAuthenticate(secretCode.trim().toUpperCase());
    } catch (err: unknown) {
      if (err instanceof ApiError && err.code === 'EXAM_NOT_OPEN') return setWaiting(err.details as NotOpenYet);
      // A student who is waiting goes on waiting when the connection is lost or the site is busy.
      if (waiting && !(err instanceof ApiError && err.status < 500 && err.status !== 429)) return;
      setWaiting(null);
      setError(err instanceof Error ? err.message : 'Invalid secret code or exam expired.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!secretCode) return;
    setLoading(true);
    setError(null);
    await enter();
    setLoading(false);
  };

  return (
    <div
      style={{
        minHeight: '80vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px 16px',
      }}
    >
      <div
        className="glass-panel exam-entry"
        style={{
          width: '100%',
          maxWidth: 480,
          padding: '36px 32px',
          background: 'var(--bg-card)',
          border: '1px solid var(--line-indigo)',
          boxShadow: 'var(--card-shadow)',
        }}
      >
        {waiting ? (
          <>
            <ExamCountdown exam={waiting} onCheck={enter} />
            <div style={{ textAlign: 'center', marginTop: 16 }}>
              <button
                type="button"
                onClick={() => setWaiting(null)}
                style={{ background: 'transparent', border: 'none', color: 'var(--accent-primary)', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}
              >
                Use another code
              </button>
            </div>
          </>
        ) : (
          <>
        {/* Header Icon */}
        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: 10,
              background: 'var(--accent-fill)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 16,
            }}
          >
            <Lock size={24} color="var(--on-accent)" />
          </div>
          <h1 style={{ fontSize: 30, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 6 }}>
            Start your exam
          </h1>
          <p style={{ fontSize: 15, color: 'var(--text-secondary)' }}>
            Type the exam code from your invitation email. Next, we check your camera and microphone.
          </p>
        </div>

        {error && (
          <div
            style={{
              padding: '10px 14px',
              borderRadius: 6,
              background: 'var(--tint-danger)',
              border: '1px solid var(--accent-danger)',
              color: 'var(--text-danger)',
              fontSize: 15,
              marginBottom: 16,
            }}
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <label style={{ display: 'block', fontSize: 14, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 8 }}>
              Exam code
            </label>
            <div style={{ position: 'relative' }}>
              <Key
                size={16}
                color="var(--accent-primary)"
                style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)' }}
              />
              <input
                type="text"
                required
                autoCapitalize="characters"
                autoCorrect="off"
                autoComplete="off"
                spellCheck={false}
                placeholder="CODE-XXXX"
                value={secretCode}
                onChange={(e) => setSecretCode(e.target.value.toUpperCase())}
                style={{
                  width: '100%',
                  padding: '11px 14px 11px 40px',
                  borderRadius: 8,
                  background: 'var(--bg-input)',
                  border: '1px solid var(--border-color)',
                  color: 'var(--text-primary)',
                  fontSize: 16,
                  fontWeight: 700,
                  letterSpacing: '0.05em',
                  fontFamily: 'monospace',
                  outline: 'none',
                }}
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              padding: '12px',
              borderRadius: 8,
              background: 'var(--accent-fill)',
              color: 'var(--on-accent)',
              border: 'none',
              fontWeight: 600,
              fontSize: 16,
              cursor: 'pointer',
              transition: 'background 0.15s ease',
            }}
          >
            {loading ? 'Checking the code...' : 'Continue'}
            <ArrowRight size={16} />
          </button>
        </form>
          </>
        )}

        {/* Requirements Bullet list */}
        <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, color: 'var(--text-muted)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <CheckCircle2 size={13} color="var(--text-success)" /> You need a working camera and microphone
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <CheckCircle2 size={13} color="var(--text-success)" /> The exam is watched while you take it
          </div>
        </div>
      </div>
    </div>
  );
};
