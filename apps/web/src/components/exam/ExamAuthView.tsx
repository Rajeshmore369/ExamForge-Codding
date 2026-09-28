'use client';

import React, { useState } from 'react';
import { ShieldCheck, Key, Mail, Terminal, ArrowRight, Lock, CheckCircle2, Sparkles } from 'lucide-react';

interface ExamAuthViewProps {
  onAuthenticate: (code: string) => Promise<void>;
  initialCode?: string;
}

export const ExamAuthView: React.FC<ExamAuthViewProps> = ({ onAuthenticate, initialCode = '' }) => {
  const [secretCode, setSecretCode] = useState(initialCode || 'CODE-AC88');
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
        className="glass-panel"
        style={{
          width: '100%',
          maxWidth: 480,
          padding: '36px 32px',
          background: 'rgba(17, 24, 39, 0.85)',
          border: '1px solid rgba(99, 102, 241, 0.25)',
          boxShadow: '0 20px 60px rgba(0, 0, 0, 0.6), 0 0 40px rgba(99, 102, 241, 0.15)',
        }}
      >
        {/* Header Icon */}
        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: 10,
              background: '#2563eb',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 16,
            }}
          >
            <Lock size={24} color="#fff" />
          </div>
          <h1 style={{ fontSize: 22, fontWeight: 700, color: '#f1f5f9', letterSpacing: '-0.02em', marginBottom: 6 }}>
            Proctored Assessment Entry
          </h1>
          <p style={{ fontSize: 13, color: '#94a3b8' }}>
            Enter your candidate secret code to begin hardware pre-check and technical assessment.
          </p>
        </div>

        {error && (
          <div
            style={{
              padding: '10px 14px',
              borderRadius: 6,
              background: 'rgba(239, 68, 68, 0.15)',
              border: '1px solid #ef4444',
              color: '#f87171',
              fontSize: 13,
              marginBottom: 16,
            }}
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#94a3b8', marginBottom: 8 }}>
              Secret Exam Access Code
            </label>
            <div style={{ position: 'relative' }}>
              <Key
                size={16}
                color="#3b82f6"
                style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)' }}
              />
              <input
                type="text"
                required
                placeholder="e.g. CODE-AC88"
                value={secretCode}
                onChange={(e) => setSecretCode(e.target.value.toUpperCase())}
                style={{
                  width: '100%',
                  padding: '11px 14px 11px 40px',
                  borderRadius: 8,
                  background: '#0a0d14',
                  border: '1px solid #1e293b',
                  color: '#f1f5f9',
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
              background: '#2563eb',
              color: '#fff',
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

        {/* Demo Fast Codes */}
        <div
          style={{
            marginTop: 20,
            paddingTop: 16,
            borderTop: '1px solid #1e293b',
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 600, color: '#64748b', marginBottom: 8, textAlign: 'center' }}>
            TEST DEMO ACCESS CODES:
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <button
              type="button"
              onClick={() => setSecretCode('CODE-AC88')}
              style={{
                padding: '8px',
                borderRadius: 6,
                background: '#0a0d14',
                border: '1px solid #1e293b',
                color: '#cbd5e1',
                fontSize: 11,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Alex Chen: <code style={{ color: '#38bdf8' }}>CODE-AC88</code>
            </button>
            <button
              type="button"
              onClick={() => setSecretCode('CODE-SM21')}
              style={{
                padding: '8px',
                borderRadius: 6,
                background: '#0a0d14',
                border: '1px solid #1e293b',
                color: '#cbd5e1',
                fontSize: 11,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Sophia M: <code style={{ color: '#34d399' }}>CODE-SM21</code>
            </button>
          </div>
        </div>

        {/* Requirements Bullet list */}
        <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 6, fontSize: 11, color: '#64748b' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <CheckCircle2 size={13} color="#10b981" /> Working Webcam & Microphone required
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <CheckCircle2 size={13} color="#10b981" /> Browser AI proctoring active
          </div>
        </div>
      </div>
    </div>
  );
};
