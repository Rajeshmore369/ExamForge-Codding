'use client';

import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { CODE_LANGUAGES, CodeLanguage, NewQuestion, Question, QuestionType } from '@platform/shared';
import { QuestionText } from '../QuestionText';
import { errorText, Field, FormError, inputStyle, labelStyle, plainButton, primaryButton, StudioModal } from './studioForm';

interface QuestionFormModalProps {
  onSave: (question: NewQuestion) => Promise<void>;
  onClose: () => void;
}

const MAX_OPTIONS = 10;
const code: React.CSSProperties = { ...inputStyle, fontFamily: 'JetBrains Mono, monospace', fontSize: 14 };
const STARTERS = {
  javascript: 'function solution(input) {\n  // Your code here\n}',
  typescript: 'function solution(input: any): any {\n  // Your code here\n}',
  python: 'def solution(input):\n    # Your code here\n    pass',
  // The server makes these from the test cases while they are empty.
  java: '',
  c: '',
  cpp: '',
};

const replaceAt = <T,>(list: T[], index: number, change: Partial<T>): T[] =>
  list.map((item, i) => (i === index ? { ...item, ...change } : item));

export const QuestionFormModal: React.FC<QuestionFormModalProps> = ({ onSave, onClose }) => {
  const [type, setType] = useState<QuestionType>('MCQ');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [difficulty, setDifficulty] = useState<Question['difficulty']>('Medium');
  const [marks, setMarks] = useState<Record<QuestionType, string>>({ MCQ: '2', WRITTEN: '5', CODING: '30' });

  const [options, setOptions] = useState(() => Array.from({ length: 4 }, () => ({ text: '', correct: false })));
  const [explanation, setExplanation] = useState('');

  const [testCases, setTestCases] = useState([
    { input: '', expectedOutput: '', hidden: false },
    { input: '', expectedOutput: '', hidden: true },
  ]);
  const [starterCode, setStarterCode] = useState(STARTERS);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const common = { title: title.trim(), description, difficulty, marks: Number(marks[type]) };
    let question: NewQuestion;
    if (type === 'MCQ') {
      const filled = options.filter((o) => o.text.trim());
      if (options.some((o) => o.correct && !o.text.trim())) return setError('An option marked as correct is empty.');
      if (filled.length < 2) return setError('Write at least 2 options.');
      if (!filled.some((o) => o.correct)) return setError('Tick the correct option, or more than one.');
      question = { type, ...common, options: filled, explanation };
    } else if (type === 'WRITTEN') {
      question = { type, ...common, explanation };
    } else {
      question = { type, ...common, testCases, starterCode };
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(question);
      onClose();
    } catch (err) {
      setError(errorText(err));
      setSaving(false);
    }
  };

  return (
    <StudioModal title="Add Question" width={680} onClose={onClose}>
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div role="radiogroup" aria-label="Question type" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 8 }}>
          {(['MCQ', 'WRITTEN', 'CODING'] as const).map((t) => (
            <label
              key={t}
              style={{
                display: 'flex',
                gap: 8,
                alignItems: 'center',
                padding: '10px 12px',
                cursor: 'pointer',
                fontSize: 15,
                fontWeight: 700,
                color: 'var(--text-primary)',
                borderRadius: 'var(--radius-xs)',
                background: 'var(--bg-input)',
                border: `1px solid ${type === t ? 'var(--accent-primary)' : 'var(--border-color)'}`,
              }}
            >
              <input type="radio" name="question-type" checked={type === t} onChange={() => { setType(t); setError(null); }} />
              {t === 'MCQ' ? 'Multiple choice (MCQ)' : t === 'WRITTEN' ? 'Written answer' : 'Coding problem'}
            </label>
          ))}
        </div>

        <Field label={type === 'CODING' ? 'Problem title' : 'Short title (optional, only your team sees it)'}>
          <input
            type="text"
            required={type === 'CODING'}
            maxLength={200}
            placeholder={type === 'CODING' ? 'e.g. Reverse a list' : 'e.g. Closures in loops'}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            style={inputStyle}
          />
        </Field>

        <div>
          <Field label={type === 'CODING' ? 'Problem description' : 'Question'}>
            <textarea
              rows={type === 'MCQ' ? 4 : 6}
              required
              placeholder={type === 'MCQ' ? 'What does this code print?' : type === 'WRITTEN' ? 'Predict the output, and explain why.' : 'What solution() receives, what it returns, limits and an example...'}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              style={inputStyle}
            />
          </Field>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}>
            To show code, put a line with ``` before it and after it. Three single quotes work too.
          </p>
          {description.trim() && (
            <div style={{ marginTop: 8 }}>
              <div style={labelStyle}>What the student sees</div>
              <div style={{ marginTop: 4, padding: 10, borderRadius: 'var(--radius-xs)', border: '1px solid var(--border-color)', color: 'var(--text-primary)', fontSize: 15 }}>
                <QuestionText text={description} />
              </div>
            </div>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field label="Difficulty">
            <select value={difficulty} onChange={(e) => setDifficulty(e.target.value as Question['difficulty'])} style={inputStyle}>
              <option>Easy</option>
              <option>Medium</option>
              <option>Hard</option>
            </select>
          </Field>
          <Field label="Marks">
            <input
              type="number"
              required
              min={1}
              max={1000}
              value={marks[type]}
              onChange={(e) => setMarks({ ...marks, [type]: e.target.value })}
              style={inputStyle}
            />
          </Field>
        </div>

        {type === 'MCQ' ? (
          <>
            <div>
              <div style={labelStyle}>Options</div>
              <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: '2px 0 6px' }}>
                Tick every correct option. If you tick more than one, candidates are told to choose all correct answers.
              </p>
              {options.map((option, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  <input
                    type="checkbox"
                    aria-label={`Option ${i + 1} is correct`}
                    checked={option.correct}
                    onChange={(e) => setOptions(replaceAt(options, i, { correct: e.target.checked }))}
                  />
                  <textarea
                    // A one-line field would drop the line breaks of pasted code.
                    rows={Math.min(8, option.text.split('\n').length)}
                    aria-label={`Option ${i + 1}`}
                    placeholder={`Option ${String.fromCharCode(65 + i)}`}
                    value={option.text}
                    onChange={(e) => setOptions(replaceAt(options, i, { text: e.target.value }))}
                    style={{ ...inputStyle, marginTop: 0, resize: 'vertical', borderColor: option.correct ? 'var(--accent-success)' : 'var(--border-color)' }}
                  />
                  <button
                    type="button"
                    aria-label={`Remove option ${i + 1}`}
                    disabled={options.length <= 2}
                    onClick={() => setOptions(options.filter((_, j) => j !== i))}
                    style={plainButton}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
              {options.length < MAX_OPTIONS && (
                <button type="button" onClick={() => setOptions([...options, { text: '', correct: false }])} style={plainButton}>
                  <Plus size={13} /> Add option
                </button>
              )}
            </div>
            <Field label="Explanation (optional, only your team sees it)">
              <textarea rows={2} value={explanation} onChange={(e) => setExplanation(e.target.value)} style={inputStyle} />
            </Field>
          </>
        ) : type === 'WRITTEN' ? (
          <div>
            <Field label="Model answer (optional, only your team sees it)">
              <textarea rows={6} value={explanation} onChange={(e) => setExplanation(e.target.value)} style={inputStyle} />
            </Field>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}>
              Candidates type their answer. You read it beside this model answer in the report, and give the marks there.
            </p>
          </div>
        ) : (
          <>
            <div>
              <div style={labelStyle}>Test cases</div>
              <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: '2px 0 6px' }}>
                Each input line becomes one argument of solution(). For example, the lines [3, 2, 4] and 6 call solution([3, 2, 4], 6).
                Candidates see only the test cases that are not hidden. Marks are shared equally between all of them.
              </p>
              {testCases.map((tc, i) => (
                <div key={i} style={{ padding: 10, marginBottom: 8, border: '1px solid var(--border-color)', borderRadius: 'var(--radius-xs)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <strong style={{ fontSize: 14, color: 'var(--text-primary)' }}>Case {i + 1}</strong>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <label style={{ ...labelStyle, display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={tc.hidden}
                          onChange={(e) => setTestCases(replaceAt(testCases, i, { hidden: e.target.checked }))}
                        />
                        Hidden
                      </label>
                      <button
                        type="button"
                        aria-label={`Remove case ${i + 1}`}
                        disabled={testCases.length <= 1}
                        onClick={() => setTestCases(testCases.filter((_, j) => j !== i))}
                        style={plainButton}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <Field label="Input">
                      <textarea
                        rows={2}
                        placeholder={'[3, 2, 4]\n6'}
                        value={tc.input}
                        onChange={(e) => setTestCases(replaceAt(testCases, i, { input: e.target.value }))}
                        style={code}
                      />
                    </Field>
                    <Field label="Expected output">
                      <textarea
                        rows={2}
                        required
                        placeholder="[1, 2]"
                        value={tc.expectedOutput}
                        onChange={(e) => setTestCases(replaceAt(testCases, i, { expectedOutput: e.target.value }))}
                        style={code}
                      />
                    </Field>
                  </div>
                </div>
              ))}
              <button type="button" onClick={() => setTestCases([...testCases, { input: '', expectedOutput: '', hidden: true }])} style={plainButton}>
                <Plus size={13} /> Add test case
              </button>
            </div>

            <details>
              <summary style={{ ...labelStyle, cursor: 'pointer' }}>Starter code that candidates see</summary>
              <p style={{ fontSize: 11, color: 'var(--text-muted)', margin: '6px 0 0' }}>
                Leave Java, C and C++ empty to get starter code with the right types, made from your test cases.
              </p>
              {(Object.keys(CODE_LANGUAGES) as CodeLanguage[]).map((language) => (
                <div key={language} style={{ marginTop: 10 }}>
                  <Field label={CODE_LANGUAGES[language]}>
                    <textarea
                      rows={3}
                      spellCheck={false}
                      value={starterCode[language]}
                      placeholder="Made from the test cases"
                      onChange={(e) => setStarterCode({ ...starterCode, [language]: e.target.value })}
                      style={code}
                    />
                  </Field>
                </div>
              ))}
            </details>
          </>
        )}

        <FormError message={error} />
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button type="button" onClick={onClose} style={plainButton}>Cancel</button>
          <button type="submit" disabled={saving} style={primaryButton}>{saving ? 'Saving...' : 'Save Question'}</button>
        </div>
      </form>
    </StudioModal>
  );
};
