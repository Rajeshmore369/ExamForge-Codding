import React from 'react';

/** Question text with ``` code blocks ``` and `inline code`. Everything else is shown as typed. */
export const QuestionText: React.FC<{ text: string }> = ({ text }) => (
  <div style={{ lineHeight: 1.6, overflowWrap: 'anywhere' }}>
    {text.split(/```(?:\w*\n)?/).map((part, i) =>
      i % 2 ? (
        <pre
          key={i}
          style={{
            margin: '8px 0',
            padding: 10,
            borderRadius: 4,
            background: 'rgba(100, 116, 139, 0.14)',
            border: '1px solid rgba(100, 116, 139, 0.3)',
            fontFamily: 'JetBrains Mono, monospace',
            fontSize: 12,
            whiteSpace: 'pre-wrap',
          }}
        >
          {part.trimEnd()}
        </pre>
      ) : (
        part.trim() && (
          <div key={i} style={{ whiteSpace: 'pre-wrap' }}>
            <InlineCode text={part.trim()} />
          </div>
        )
      ),
    )}
  </div>
);

export const InlineCode: React.FC<{ text: string }> = ({ text }) => (
  <>
    {text.split(/`([^`\n]+)`/).map((part, i) =>
      i % 2 ? (
        <code key={i} style={{ padding: '1px 4px', borderRadius: 3, background: 'rgba(100, 116, 139, 0.2)', fontFamily: 'JetBrains Mono, monospace', fontSize: '0.92em' }}>
          {part}
        </code>
      ) : (
        part
      ),
    )}
  </>
);
