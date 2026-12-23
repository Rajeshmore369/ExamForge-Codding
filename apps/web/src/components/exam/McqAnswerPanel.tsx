'use client';

import React from 'react';
import { Question } from '@platform/shared';
import { InlineCode } from '../QuestionText';

interface McqAnswerPanelProps {
  question: Question;
  chosen: string[];
  unsaved: boolean;
  onChoose: (optionIds: string[]) => void;
}

export const McqAnswerPanel: React.FC<McqAnswerPanelProps> = ({ question, chosen, unsaved, onChoose }) => {
  const multiple = Boolean(question.multipleAnswers);
  const pick = (id: string) => {
    if (!multiple) return onChoose([id]);
    onChoose(chosen.includes(id) ? chosen.filter((c) => c !== id) : [...chosen, id]);
  };

  return (
    <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '20px 200px 20px 24px' }}>
      <fieldset style={{ border: 'none', padding: 0, margin: 0, maxWidth: 720 }}>
        <legend style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 12 }}>
          {multiple ? 'Choose all correct answers. You get the marks only if every one is right.' : 'Choose one answer.'}
        </legend>
        {question.options?.map((option, i) => {
          const selected = chosen.includes(option.id);
          return (
            <label
              key={option.id}
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 12,
                padding: '12px 14px',
                marginBottom: 8,
                borderRadius: 6,
                background: selected ? 'var(--tint-info)' : 'var(--bg-card)',
                border: `1px solid ${selected ? 'var(--accent-primary)' : 'var(--border-color)'}`,
                color: 'var(--text-primary)',
                fontSize: 14,
                lineHeight: 1.5,
                cursor: 'pointer',
              }}
            >
              <input
                type={multiple ? 'checkbox' : 'radio'}
                name={question.id}
                checked={selected}
                onChange={() => pick(option.id)}
                style={{ marginTop: 4, accentColor: 'var(--accent-primary)' }}
              />
              <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>{String.fromCharCode(65 + i)}</span>
              <span style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                <InlineCode text={option.text} />
              </span>
            </label>
          );
        })}
      </fieldset>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 6, fontSize: 12, color: 'var(--text-secondary)' }}>
        <span role="status">{unsaved ? 'Saving...' : chosen.length ? 'Answer saved. You can still change it.' : 'Not answered yet'}</span>
        {chosen.length > 0 && (
          <button
            onClick={() => onChoose([])}
            style={{ padding: '4px 8px', borderRadius: 5, background: 'transparent', border: '1px solid var(--border-strong)', color: 'var(--text-primary)', fontSize: 12, cursor: 'pointer' }}
          >
            Clear answer
          </button>
        )}
      </div>
    </div>
  );
};
