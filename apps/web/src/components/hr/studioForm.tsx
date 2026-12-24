'use client';

import React from 'react';
import { X } from 'lucide-react';
import { Question, typeOfQuestion } from '@platform/shared';

export const TYPE_LABELS = { MCQ: 'MCQ', CODING: 'Coding', WRITTEN: 'Written' };

/** For example "3 MCQ, 1 coding, 16 written". Kinds that are missing are left out. */
export const countTypes = (questions: Pick<Question, 'type'>[]) =>
  (['MCQ', 'CODING', 'WRITTEN'] as const)
    .map((type) => [questions.filter((q) => typeOfQuestion(q) === type).length, type === 'MCQ' ? 'MCQ' : type.toLowerCase()] as const)
    .filter(([count]) => count)
    .map(([count, name]) => `${count} ${name}`)
    .join(', ') || 'No questions';

export const labelStyle: React.CSSProperties = { fontSize: 14, fontWeight: 700, color: 'var(--text-secondary)' };
export const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '8px 10px',
  borderRadius: 'var(--radius-xs)',
  background: 'var(--bg-input)',
  border: '1px solid var(--border-color)',
  color: 'var(--text-primary)',
  fontSize: 15,
  marginTop: 4,
};
export const plainButton: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 5,
  padding: '7px 12px',
  borderRadius: 'var(--radius-xs)',
  background: 'transparent',
  border: '1px solid var(--border-color)',
  color: 'var(--text-secondary)',
  fontSize: 14,
  fontWeight: 600,
  cursor: 'pointer',
};
export const primaryButton: React.CSSProperties = {
  ...plainButton,
  background: 'var(--accent-fill)',
  border: 'none',
  color: 'var(--on-accent)',
  fontWeight: 700,
};

export const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <label style={{ ...labelStyle, display: 'block' }}>
    {label}
    {children}
  </label>
);

export const FormError: React.FC<{ message: string | null }> = ({ message }) =>
  message ? (
    <p role="alert" style={{ fontSize: 14, color: 'var(--accent-danger)' }}>
      {message}
    </p>
  ) : null;

export const errorText = (err: unknown) => (err instanceof Error ? err.message : 'Something went wrong. Please try again.');

export const StudioModal: React.FC<{ title: string; width: number; onClose: () => void; children: React.ReactNode }> = ({
  title,
  width,
  onClose,
  children,
}) => (
  <div
    style={{
      position: 'fixed',
      inset: 0,
      background: 'var(--overlay)',
      backdropFilter: 'blur(8px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 100,
      padding: 20,
    }}
  >
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="glass-panel"
      style={{
        width: '100%',
        maxWidth: width,
        maxHeight: '90vh',
        overflowY: 'auto',
        borderRadius: 'var(--radius-md)',
        padding: 24,
        border: '1px solid var(--border-color)',
        background: 'var(--bg-card)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <h3 style={{ fontSize: 20, fontWeight: 700, color: 'var(--text-primary)' }}>{title}</h3>
        <button onClick={onClose} aria-label="Close" style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
          <X size={20} />
        </button>
      </div>
      {children}
    </div>
  </div>
);

export const TypeBadge: React.FC<{ question: Pick<Question, 'type'> }> = ({ question }) => (
  <span
    style={{
      fontSize: 12,
      fontWeight: 700,
      padding: '1px 6px',
      borderRadius: 'var(--radius-xs)',
      background: 'var(--tag-bg)',
      color: 'var(--accent-primary)',
      border: '1px solid var(--tag-border)',
      whiteSpace: 'nowrap',
    }}
  >
    {TYPE_LABELS[typeOfQuestion(question)]}
  </span>
);
