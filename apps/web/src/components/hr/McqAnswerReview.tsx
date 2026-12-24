'use client';

import React from 'react';
import { Question, Submission } from '@platform/shared';
import { QuestionText } from '../QuestionText';

/** The options of a multiple choice question, with the candidate's choice and the correct answer. */
export const McqAnswerReview: React.FC<{ question: Question; submission?: Submission }> = ({ question, submission }) => {
  const chosen = submission?.selectedOptionIds ?? [];
  return (
    <div style={{ fontSize: 15, color: 'var(--text-primary)' }}>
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
              <span style={{ display: 'flex', gap: 6, minWidth: 0 }}>
                {String.fromCharCode(65 + i)}. <QuestionText text={option.text} />
              </span>
              <span style={{ fontSize: 14, fontWeight: 700, whiteSpace: 'nowrap', color: correct ? 'var(--accent-success)' : 'var(--accent-danger)' }}>
                {[picked && 'Chosen', correct && 'Correct answer'].filter(Boolean).join(', ')}
              </span>
            </div>
          );
        })}
      </div>
      {!submission ? (
        <p style={{ color: 'var(--text-muted)' }}>The candidate did not answer this question.</p>
      ) : submission.answerExplanation ? (
        <div style={{ marginTop: 12, padding: '10px 12px', borderRadius: 'var(--radius-xs)', background: 'var(--tint-info)', border: '1px solid var(--border-color)' }}>
          <h4 style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>Why the candidate chose this</h4>
          <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', lineHeight: 1.5 }}>{submission.answerExplanation}</p>
        </div>
      ) : (
        <p style={{ color: 'var(--text-muted)', marginTop: 12 }}>The candidate did not explain this answer.</p>
      )}
      {question.explanation && <p style={{ color: 'var(--text-secondary)', marginTop: 8 }}>Why the correct answer is right: {question.explanation}</p>}
    </div>
  );
};
