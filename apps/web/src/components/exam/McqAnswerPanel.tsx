'use client';

import React, { RefObject } from 'react';
import { MAX_ANSWER_EXPLANATION, Question } from '@platform/shared';
import { QuestionText } from '../QuestionText';

interface McqAnswerPanelProps {
  question: Question;
  chosen: string[];
  explanation: string;
  unsaved: boolean;
  onChoose: (optionIds: string[]) => void;
  onExplain: (text: string) => void;
  /** Proctoring lets candidates copy and paste their own text in this field only. */
  explanationRef: RefObject<HTMLTextAreaElement | null>;
  acceptsChange: (before: string, after: string, inputType?: string, caret?: number) => boolean;
}

export const McqAnswerPanel: React.FC<McqAnswerPanelProps> = ({
  question,
  chosen,
  explanation,
  unsaved,
  onChoose,
  onExplain,
  explanationRef,
  acceptsChange,
}) => {
  const multiple = Boolean(question.multipleAnswers);
  const pick = (id: string) => {
    if (!multiple) return onChoose([id]);
    onChoose(chosen.includes(id) ? chosen.filter((c) => c !== id) : [...chosen, id]);
  };

  return (
    <div className="exam-options">
      <fieldset style={{ border: 'none', padding: 0, margin: 0, maxWidth: 720 }}>
        <legend style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 12 }}>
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
                fontSize: 16,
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
                <QuestionText text={option.text} />
              </span>
            </label>
          );
        })}
      </fieldset>
      {chosen.length > 0 && (
        <div style={{ maxWidth: 720, margin: '10px 0 12px' }}>
          <label htmlFor="answer-explanation" style={{ display: 'block', fontSize: 15, fontWeight: 600, color: 'var(--text-primary)' }}>
            Why did you choose {chosen.length > 1 ? 'these answers' : 'this answer'}? (optional)
          </label>
          <p id="answer-explanation-help" style={{ fontSize: 14, color: 'var(--text-secondary)', margin: '2px 0 6px' }}>
            The hiring team reads this. It does not change your marks.
          </p>
          <textarea
            key={question.id}
            id="answer-explanation"
            aria-describedby="answer-explanation-help"
            ref={explanationRef}
            rows={4}
            maxLength={MAX_ANSWER_EXPLANATION}
            autoComplete="off"
            value={explanation}
            onChange={(e) => {
              const { value, selectionStart } = e.target;
              if (acceptsChange(explanation, value, (e.nativeEvent as InputEvent).inputType, selectionStart)) onExplain(value);
            }}
            style={{
              display: 'block',
              width: '100%',
              padding: '10px 12px',
              borderRadius: 6,
              background: 'var(--bg-card)',
              border: '1px solid var(--border-strong)',
              color: 'var(--text-primary)',
              font: 'inherit',
              fontSize: 16,
              lineHeight: 1.5,
              resize: 'vertical',
            }}
          />
          {explanation.length > MAX_ANSWER_EXPLANATION - 200 && (
            <p style={{ fontSize: 14, color: 'var(--text-secondary)', marginTop: 4 }}>
              {MAX_ANSWER_EXPLANATION - explanation.length} characters left
            </p>
          )}
        </div>
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 6, fontSize: 14, color: 'var(--text-secondary)' }}>
        <span role="status">{unsaved ? 'Saving...' : chosen.length ? 'Answer saved. You can still change it.' : 'Not answered yet'}</span>
        {chosen.length > 0 && (
          <button
            onClick={() => onChoose([])}
            style={{ padding: '4px 8px', borderRadius: 5, background: 'transparent', border: '1px solid var(--border-strong)', color: 'var(--text-primary)', fontSize: 14, cursor: 'pointer' }}
          >
            Clear answer
          </button>
        )}
      </div>
    </div>
  );
};
