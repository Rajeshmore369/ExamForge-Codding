'use client';

import React, { RefObject } from 'react';
import { MAX_WRITTEN_ANSWER } from '@platform/shared';
import { CodeKeys } from './CodeKeys';

interface WrittenAnswerPanelProps {
  questionId: string;
  text: string;
  unsaved: boolean;
  onWrite: (text: string) => void;
  /** Proctoring lets candidates copy and paste their own text in this field only. */
  answerRef: RefObject<HTMLTextAreaElement | null>;
  acceptsChange: (before: string, after: string, inputType?: string, caret?: number) => boolean;
}

export const WrittenAnswerPanel: React.FC<WrittenAnswerPanelProps> = ({ questionId, text, unsaved, onWrite, answerRef, acceptsChange }) => (
  <>
    <div className="exam-options exam-written">
      <label htmlFor="written-answer" style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)' }}>
        Your answer
      </label>
      <p id="written-answer-help" style={{ fontSize: 14, color: 'var(--text-secondary)', margin: '2px 0 8px' }}>
        Write your explanation, and any code, here. A person reads and marks it. Code is not run.
      </p>
      <textarea
        key={questionId}
        id="written-answer"
        aria-describedby="written-answer-help"
        ref={answerRef}
        maxLength={MAX_WRITTEN_ANSWER}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        autoComplete="off"
        value={text}
        onChange={(e) => {
          const { value, selectionStart } = e.target;
          if (acceptsChange(text, value, (e.nativeEvent as InputEvent).inputType, selectionStart)) onWrite(value);
        }}
        style={{
          width: '100%',
          padding: '12px 14px',
          borderRadius: 6,
          background: 'var(--bg-card)',
          border: '1px solid var(--border-strong)',
          color: 'var(--text-primary)',
          fontFamily: 'JetBrains Mono, monospace',
          fontSize: 16,
          lineHeight: 1.6,
          resize: 'vertical',
        }}
      />
      <p style={{ marginTop: 8, fontSize: 14, color: 'var(--text-secondary)' }}>
        <span role="status">{unsaved ? 'Saving...' : text.trim() ? 'Answer saved. You can still change it.' : 'Not answered yet'}</span>
        {text.length > MAX_WRITTEN_ANSWER - 1000 && ` ${MAX_WRITTEN_ANSWER - text.length} characters left.`}
      </p>
    </div>
    <CodeKeys editorRef={answerRef} onType={onWrite} />
  </>
);
