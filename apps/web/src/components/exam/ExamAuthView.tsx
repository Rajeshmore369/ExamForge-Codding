'use client';

import React, { useState } from 'react';
import { ShieldCheck, Key, Mail, Terminal, ArrowRight, Lock, CheckCircle2, Sparkles } from 'lucide-react';

interface ExamAuthViewProps {
  onAuthenticate: (code: string) => Promise<void>;
  initialCode?: string;
}

export const ExamAuthView: React.FC<ExamAuthViewProps> = ({ onAuthenticate, initialCode = '' }) => {
  const [secretCode, setSecretCode] = useState(initialCode);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!secretCode) return;
    setLoading(true);
    setError(null);
    try {
      await onAuthenticate(secretCode.trim().toUpperCase());
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Invalid secret code or exam expired.');
    } finally {
      setLoading(false);
    }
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
          <h1 style={{ fontSize: 22, fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '-0.02em', marginBottom: 6 }}>
            Proctored Assessment Entry
          </h1>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
            Enter your candidate secret code to begin hardware pre-check and technical assessment.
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
              fontSize: 13,
              marginBottom: 16,
            }}
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 8 }}>
              Secret Exam Access Code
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
                  fontSize: 14,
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
              fontSize: 14,
              cursor: 'pointer',
              transition: 'background 0.15s ease',
            }}
          >
            {loading ? 'Validating Session...' : 'Authenticate & Begin Pre-Check'}
            <ArrowRight size={16} />
          </button>
        </form>

        {/* Requirements Bullet list */}
        <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 6, fontSize: 11, color: 'var(--text-muted)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <CheckCircle2 size={13} color="var(--text-success)" /> Working Webcam & Microphone required
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <CheckCircle2 size={13} color="var(--text-success)" /> Browser AI proctoring active
          </div>
        </div>
      </div>
    </div>
  );
};
