'use client';

import React, { useState } from 'react';
import { BankQuestion, isMcq } from '@platform/shared';
import { InlineCode } from '../QuestionText';
import { errorText, FormError, inputStyle, plainButton, primaryButton, StudioModal, TypeBadge } from './studioForm';

interface QuestionBankModalProps {
  questions: BankQuestion[];
  assessmentTitle: string;
  onAdd: (ids: string[]) => Promise<void>;
  onClose: () => void;
}

export const QuestionBankModal: React.FC<QuestionBankModalProps> = ({ questions, assessmentTitle, onAdd, onClose }) => {
  const [topic, setTopic] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const topics = [...new Set(questions.map((q) => q.topic))];
  const shown = questions.filter((q) => !topic || q.topic === topic);
  const toggle = (id: string) => setPicked((prev) => (prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]));

  const add = async () => {
    setSaving(true);
    setError(null);
    try {
      await onAdd(picked);
      onClose();
    } catch (err) {
      setError(errorText(err));
      setSaving(false);
    }
  };

  return (
    <StudioModal title="Question Bank" width={760} onClose={onClose}>
      <p style={{ fontSize: 15, color: 'var(--text-secondary)', marginBottom: 12 }}>
        Tick the questions to add to <strong style={{ color: 'var(--accent-primary)' }}>{assessmentTitle}</strong>.
      </p>
      <select aria-label="Topic" value={topic} onChange={(e) => setTopic(e.target.value)} style={{ ...inputStyle, marginBottom: 12 }}>
        <option value="">All topics ({questions.length})</option>
        {topics.map((t) => (
          <option key={t} value={t}>
            {t} ({questions.filter((q) => q.topic === t).length})
          </option>
        ))}
      </select>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: '50vh', overflowY: 'auto' }}>
        {shown.map((q) => (
          <label
            key={q.id}
            style={{
              display: 'flex',
              gap: 10,
              alignItems: 'flex-start',
              padding: '10px 12px',
              cursor: 'pointer',
              borderRadius: 'var(--radius-xs)',
              background: 'var(--bg-input)',
              border: `1px solid ${picked.includes(q.id) ? 'var(--accent-primary)' : 'var(--border-color)'}`,
            }}
          >
            <input type="checkbox" checked={picked.includes(q.id)} onChange={() => toggle(q.id)} style={{ marginTop: 3 }} />
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                <strong style={{ fontSize: 15, color: 'var(--text-primary)' }}>{q.title}</strong>
                <TypeBadge mcq={isMcq(q)} />
                <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                  {q.topic}, {q.difficulty}, {q.marks} marks
                </span>
              </span>
              <span style={{ fontSize: 14, color: 'var(--text-secondary)' }}>
                <InlineCode text={q.description.split('\n')[0]} />
              </span>
            </span>
          </label>
        ))}
      </div>

      <div style={{ marginTop: 12 }}>
        <FormError message={error} />
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
        <button onClick={onClose} style={plainButton}>Cancel</button>
        <button onClick={add} disabled={!picked.length || saving} style={{ ...primaryButton, opacity: picked.length ? 1 : 0.5 }}>
          {saving ? 'Adding...' : `Add ${picked.length || ''} selected`.replace('  ', ' ')}
        </button>
      </div>
    </StudioModal>
  );
};
