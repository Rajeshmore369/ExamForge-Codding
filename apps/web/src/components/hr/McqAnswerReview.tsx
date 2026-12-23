'use client';

import React from 'react';
import { Question, Submission } from '@platform/shared';
import { InlineCode, QuestionText } from '../QuestionText';

/** The options of a multiple choice question, with the candidate's choice and the correct answer. */
export const McqAnswerReview: React.FC<{ question: Question; submission?: Submission }> = ({ question, submission }) => {
  const chosen = submission?.selectedOptionIds ?? [];
  return (
    <div style={{ fontSize: 13, color: 'var(--text-primary)' }}>
      <QuestionText text={question.description} />
      <div style={{ marginTop: 12 }}>
        {question.options?.map((option, i) => {
          const correct = question.correctOptionIds?.includes(option.id);
          const picked = chosen.includes(option.id);
          return (
            <div
              key={option.id}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                gap: 12,
                padding: '9px 12px',
                marginBottom: 6,
                borderRadius: 'var(--radius-xs)',
                background: 'var(--bg-input)',
                border: `1px solid ${correct ? 'var(--accent-success)' : picked ? 'var(--accent-danger)' : 'var(--border-color)'}`,
              }}
            >
              <span style={{ whiteSpace: 'pre-wrap' }}>
                {String.fromCharCode(65 + i)}. <InlineCode text={option.text} />
              </span>
              <span style={{ fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap', color: correct ? 'var(--accent-success)' : 'var(--accent-danger)' }}>
                {[picked && 'Chosen', correct && 'Correct answer'].filter(Boolean).join(', ')}
              </span>
            </div>
          );
        })}
      </div>
      {!submission && <p style={{ color: 'var(--text-muted)' }}>The candidate did not answer this question.</p>}
      {question.explanation && <p style={{ color: 'var(--text-secondary)', marginTop: 8 }}>Explanation: {question.explanation}</p>}
    </div>
  );
};
