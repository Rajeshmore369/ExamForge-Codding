'use client';

import React, { RefObject } from 'react';

const KEYS = ['Tab', '(', ')', '{', '}', '[', ']', ';', ':', '=', '<', '>', '"', "'", '+', '-', '*', '/', '%', '&', '|', '!', '_', ',', '.', '#'];

interface CodeKeysProps {
  editorRef: RefObject<HTMLTextAreaElement | null>;
  onType: (code: string) => void;
}

/** The characters that code needs and that phone keyboards hide on a second page. Shown on touch screens only. */
export const CodeKeys: React.FC<CodeKeysProps> = ({ editorRef, onType }) => {
  const type = (key: string) => {
    const editor = editorRef.current;
    if (!editor) return;
    editor.setRangeText(key === 'Tab' ? '  ' : key, editor.selectionStart, editor.selectionEnd, 'end');
    editor.focus();
    onType(editor.value);
  };

  return (
    <div className="exam-code-keys exam-touch-only" role="group" aria-label="Characters for code">
      {KEYS.map((key) => (
        <button
          key={key}
          type="button"
          // Keeps the keyboard open and the place in the code.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => type(key)}
          style={{ background: 'var(--bg-card)', border: '1px solid var(--border-color)', color: 'var(--text-primary)' }}
        >
          {key}
        </button>
      ))}
    </div>
  );
};
