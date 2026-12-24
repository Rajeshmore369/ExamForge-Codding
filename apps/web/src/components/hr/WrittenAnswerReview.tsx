'use client';

import React, { useState } from 'react';
import { Question, Submission } from '@platform/shared';
import { QuestionText } from '../QuestionText';
import { errorText, Field, FormError, inputStyle, primaryButton } from './studioForm';

interface WrittenAnswerReviewProps {
  question: Question;
  submission?: Submission;
  onMark: (score: number) => Promise<void>;
}

const block: React.CSSProperties = {
  padding: 14,
  borderRadius: 'var(--radius-xs)',
  background: 'var(--bg-input)',
  border: '1px solid var(--border-color)',
  color: 'var(--text-primary)',
  fontSize: 14,
  lineHeight: 1.6,
  fontFamily: 'JetBrains Mono, monospace',
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
};
const heading: React.CSSProperties = { fontSize: 14, fontWeight: 700, color: 'var(--text-secondary)', margin: '16px 0 6px' };

/** A written question with the candidate's answer, the model answer and a field for the marks. */
export const WrittenAnswerReview: React.FC<WrittenAnswerReviewProps> = ({ question, submission, onMark }) => {
  const [marks, setMarks] = useState(submission?.markedBy ? String(submission.score) : '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onMark(Number(marks));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ fontSize: 15, color: 'var(--text-primary)' }}>
      <QuestionText text={question.description} />
      <h4 style={heading}>The candidate's answer</h4>
      {submission ? (
        <div style={block}>{submission.writtenAnswer}</div>
      ) : (
        <p style={{ color: 'var(--text-muted)' }}>The candidate did not answer this question. It counts as 0 marks.</p>
      )}
      {question.explanation && (
        <>
          <h4 style={heading}>Model answer (only your team sees it)</h4>
          <div style={{ ...block, fontFamily: 'inherit', fontSize: 15 }}>
            <QuestionText text={question.explanation} />
          </div>
        </>
      )}
      {submission && (
        <form onSubmit={save} style={{ marginTop: 16 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: 10 }}>
            <Field label={`Marks, from 0 to ${question.marks}`}>
              <input
                type="number"
                required
                min={0}
                max={question.marks}
                step={0.5}
                value={marks}
                onChange={(e) => setMarks(e.target.value)}
                style={{ ...inputStyle, width: 160, display: 'block' }}
              />
            </Field>
            <button type="submit" disabled={saving} style={{ ...primaryButton, padding: '9px 16px' }}>
              {saving ? 'Saving...' : submission.markedBy ? 'Change marks' : 'Save marks'}
            </button>
            {submission.markedBy && <span style={{ fontSize: 14, color: 'var(--text-secondary)', paddingBottom: 9 }}>Marked by {submission.markedBy}</span>}
          </div>
          <FormError message={error} />
        </form>
      )}
    </div>
  );
};
