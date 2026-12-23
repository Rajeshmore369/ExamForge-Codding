'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Draft, Question } from '@platform/shared';
import { api, ApiError } from '../../lib/api';

const SAVE_EVERY_MS = 2000;

export type ExamLanguage = 'javascript' | 'typescript' | 'python';

const starterOf = (question: Question, language: ExamLanguage) => question.starterCode?.[language] ?? '';
const keyOf = (questionId: string, language: string) => `${questionId}:${language}`;

/** Holds the candidate's code for each question and language, and saves it to the server as it is typed. */
export function useDrafts(
  sessionId: string,
  questions: Question[],
  saved: Record<string, Pick<Draft, 'language' | 'sourceCode'>>,
) {
  const [languages, setLanguages] = useState<Record<string, ExamLanguage>>(() =>
    Object.fromEntries(Object.entries(saved).map(([id, draft]) => [id, draft.language as ExamLanguage])),
  );
  const [code, setCode] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(saved).map(([id, draft]) => [keyOf(id, draft.language), draft.sourceCode])),
  );
  const [unsaved, setUnsaved] = useState(false);
  const waiting = useRef(new Map<string, { language: ExamLanguage; sourceCode: string }>());
  const saving = useRef<Promise<void> | null>(null);

  const languageOf = (questionId: string): ExamLanguage => languages[questionId] ?? 'javascript';
  const codeOf = (question: Question) => {
    const language = languageOf(question.id);
    return code[keyOf(question.id, language)] ?? starterOf(question, language);
  };

  const change = (question: Question, language: ExamLanguage, sourceCode: string) => {
    setLanguages((prev) => ({ ...prev, [question.id]: language }));
    setCode((prev) => ({ ...prev, [keyOf(question.id, language)]: sourceCode }));
    waiting.current.set(question.id, { language, sourceCode });
    setUnsaved(true);
  };

  const save = useCallback(async () => {
    await saving.current;
    const work = (async () => {
      for (const [questionId, draft] of [...waiting.current]) {
        try {
          await api.saveDraft({ sessionId, questionId, ...draft });
        } catch (err) {
          if (!(err instanceof ApiError) || err.status >= 500 || err.status === 429) return; // Tried again later
        }
        // Typing may have gone on while this was being saved.
        if (waiting.current.get(questionId) === draft) waiting.current.delete(questionId);
      }
      setUnsaved(waiting.current.size > 0);
    })();
    saving.current = work;
    await work;
  }, [sessionId]);

  useEffect(() => {
    const timer = setInterval(() => waiting.current.size && save(), SAVE_EVERY_MS);
    const saveNow = () => void (document.hidden && waiting.current.size && save());
    document.addEventListener('visibilitychange', saveNow);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', saveNow);
    };
  }, [save]);

  return {
    languageOf,
    codeOf,
    setCodeOf: (question: Question, sourceCode: string) => change(question, languageOf(question.id), sourceCode),
    setLanguageOf: (question: Question, language: ExamLanguage) => {
      const existing = code[keyOf(question.id, language)];
      if (existing !== undefined) return change(question, language, existing);
      // The server keeps one draft for each question. Looking at a blank template must not replace real code.
      setLanguages((prev) => ({ ...prev, [question.id]: language }));
    },
    reset: (question: Question) =>
      change(question, languageOf(question.id), starterOf(question, languageOf(question.id))),
    save,
    unsaved,
  };
}
