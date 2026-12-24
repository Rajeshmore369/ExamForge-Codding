import React from 'react';
import { BLOCK, splitQuestion } from '../lib/questionText';

/** Question text with ``` code blocks ``` or ''' code blocks ''' and `inline code`. Everything else is shown as typed. */
export const QuestionText: React.FC<{ text: string }> = ({ text }) => (
  <div style={{ lineHeight: 1.6, overflowWrap: 'anywhere' }}>
    {splitQuestion(text).map((part, i) =>
      part.code ? (
        <pre
          key={i}
          style={{
            margin: '8px 0',
            padding: 10,
            borderRadius: 4,
            background: 'rgba(100, 116, 139, 0.14)',
            border: '1px solid rgba(100, 116, 139, 0.3)',
            fontFamily: 'JetBrains Mono, monospace',
            fontSize: 13,
            whiteSpace: 'pre-wrap',
          }}
        >
          {part.text.split('\n').map((line, j) => (
            <CodeLine key={j} line={line} />
          ))}
        </pre>
      ) : (
        <div key={i} style={{ whiteSpace: 'pre-wrap' }}>
          <InlineCode text={part.text} />
        </div>
      ),
    )}
  </div>
);

/** A line that is too long for the screen continues below its own indentation, not at the left edge. */
const CodeLine: React.FC<{ line: string }> = ({ line }) => {
  const [indent] = /^\s*/.exec(line)!;
  const width = indent.replace(/\t/g, BLOCK);
  const hang = Math.min(width.length + 2, 14);
  return (
    <div style={{ paddingLeft: `${hang}ch`, textIndent: `-${hang}ch` }}>
      {'\u00a0'.repeat(width.length) + line.slice(indent.length) || '\u00a0'}
    </div>
  );
};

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
