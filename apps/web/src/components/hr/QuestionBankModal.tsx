'use client';

import React, { useState } from 'react';
import { BankQuestion, QuestionImport } from '@platform/shared';
import { InlineCode } from '../QuestionText';
import { errorText, FormError, inputStyle, plainButton, primaryButton, StudioModal, TypeBadge } from './studioForm';

interface QuestionBankModalProps {
  questions: BankQuestion[];
  /** The test that questions are added to. Without one, the bank can only be read and changed. */
  assessmentTitle?: string;
  onAdd: (ids: string[]) => Promise<void>;
  onImport: (data: QuestionImport) => Promise<{ added: BankQuestion[]; skipped: number }>;
  onDelete: (ids: string[]) => Promise<void>;
  onClose: () => void;
}

const MOST_BYTES = 1_500_000;
const questionCount = (n: number) => `${n} ${n === 1 ? 'question' : 'questions'}`;

export const QuestionBankModal: React.FC<QuestionBankModalProps> = ({ questions, assessmentTitle, onAdd, onImport, onDelete, onClose }) => {
  const [topic, setTopic] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const topics = [...new Set(questions.map((q) => q.topic))];
  const shown = questions.filter((q) => !topic || q.topic === topic);
  const allShownPicked = shown.length > 0 && shown.every((q) => picked.includes(q.id));
  const pickedOwn = questions.filter((q) => q.companyId && picked.includes(q.id));
  const toggle = (id: string) => setPicked((prev) => (prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]));
  const toggleShown = () => {
    const ids = shown.map((q) => q.id);
    setPicked((prev) => [...prev.filter((id) => !ids.includes(id)), ...(allShownPicked ? [] : ids)]);
  };

  const run = async (work: () => Promise<void>) => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await work();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  const importFile = (file: File) =>
    run(async () => {
      if (file.size > MOST_BYTES) throw new Error('This file is too large for a question paper.');
      let data: QuestionImport;
      try {
        data = JSON.parse(await file.text());
      } catch {
        throw new Error('This is not a question file. Choose a .json file made for the ExamForge question bank.');
      }
      const { added, skipped } = await onImport(data);
      setTopic(added[0]?.topic ?? '');
      setNotice(`${questionCount(added.length)} added to the bank.${skipped ? ` ${skipped} skipped, because they are already there.` : ''}`);
    });

  const remove = () => {
    if (!window.confirm(`Delete ${questionCount(pickedOwn.length)} from the bank? Tests that already use them do not change.`)) return;
    void run(async () => {
      await onDelete(pickedOwn.map((q) => q.id));
      setPicked([]);
      setTopic('');
    });
  };

  return (
    <StudioModal title="Question Bank" width={760} onClose={onClose}>
      <p style={{ fontSize: 15, color: 'var(--text-secondary)', marginBottom: 12 }}>
        {assessmentTitle ? (
          <>
            Tick the questions to add to <strong style={{ color: 'var(--accent-primary)' }}>{assessmentTitle}</strong>.
          </>
        ) : (
          'Create a test first to add questions to it.'
        )}
      </p>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginBottom: 12 }}>
        <select aria-label="Topic" value={topic} onChange={(e) => setTopic(e.target.value)} style={{ ...inputStyle, marginTop: 0, flex: '1 1 220px', width: 'auto' }}>
          <option value="">All topics ({questions.length})</option>
          {topics.map((t) => (
            <option key={t} value={t}>
              {t} ({questions.filter((q) => q.topic === t).length})
            </option>
          ))}
        </select>
        <button type="button" onClick={toggleShown} disabled={!shown.length} style={plainButton}>
          {allShownPicked ? 'Untick' : 'Tick'} all {shown.length}
        </button>
        <label style={plainButton}>
          Import questions
          <input
            type="file"
            accept=".json,application/json"
            disabled={saving}
            className="visually-hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void importFile(file);
            }}
          />
        </label>
      </div>
      {notice && <p role="status" style={{ fontSize: 15, color: 'var(--text-success)', marginBottom: 10 }}>{notice}</p>}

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
                <TypeBadge question={q} />
                <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                  {q.topic}, {q.difficulty ?? 'Medium'}, {q.marks} {q.marks === 1 ? 'mark' : 'marks'}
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
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
        {pickedOwn.length > 0 && (
          <button onClick={remove} disabled={saving} style={{ ...plainButton, marginRight: 'auto', color: 'var(--text-danger)' }}>
            Delete {pickedOwn.length} from the bank
          </button>
        )}
        <button onClick={onClose} style={plainButton}>Close</button>
        {assessmentTitle && (
          <button
            onClick={() => run(async () => { await onAdd(picked); onClose(); })}
            disabled={!picked.length || saving}
            style={{ ...primaryButton, opacity: picked.length ? 1 : 0.5 }}
          >
            {saving ? 'Saving...' : `Add ${picked.length || ''} selected`.replace('  ', ' ')}
          </button>
        )}
      </div>
    </StudioModal>
  );
};
