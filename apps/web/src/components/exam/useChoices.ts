'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Submission } from '@platform/shared';
import { api, ApiError } from '../../lib/api';

const SAVE_EVERY_MS = 2000;

interface Answer {
  optionIds: string[];
  explanation: string;
}

const NO_ANSWER: Answer = { optionIds: [], explanation: '' };

/**
 * Holds the answers to multiple choice questions. A choice is saved to the server at once, and the explanation of it as
 * it is typed.
 */
export function useChoices(sessionId: string, submissions: Record<string, Submission>) {
  const [answers, setAnswers] = useState<Record<string, Answer>>(() =>
    Object.fromEntries(
      Object.values(submissions).flatMap((s) =>
        s.selectedOptionIds ? [[s.questionId, { optionIds: s.selectedOptionIds, explanation: s.answerExplanation ?? '' }]] : [],
      ),
    ),
  );
  const [unsaved, setUnsaved] = useState(false);
  const waiting = useRef(new Map<string, Answer>());
  const saving = useRef<Promise<void>>(Promise.resolve());

  // One request at a time, so that an earlier choice can never arrive after a later one.
  const save = useCallback(() => {
    saving.current = saving.current.then(async () => {
      for (const [questionId, answer] of [...waiting.current]) {
        try {
          await api.saveChoice({ sessionId, questionId, ...answer });
        } catch (err) {
          if (!(err instanceof ApiError) || err.status >= 500 || err.status === 429) return; // Tried again later
        }
        if (waiting.current.get(questionId) === answer) waiting.current.delete(questionId);
      }
      setUnsaved(waiting.current.size > 0);
    });
    return saving.current;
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

  const answerOf = (questionId: string) => answers[questionId] ?? NO_ANSWER;
  const change = (questionId: string, part: Partial<Answer>) => {
    const answer = { ...answerOf(questionId), ...part };
    setAnswers((prev) => ({ ...prev, [questionId]: answer }));
    waiting.current.set(questionId, answer);
    setUnsaved(true);
  };

  return {
    chosenOf: (questionId: string) => answerOf(questionId).optionIds,
    explanationOf: (questionId: string) => answerOf(questionId).explanation,
    // The text stays when every option is unticked, because the candidate may be about to tick another one.
    choose: (questionId: string, optionIds: string[]) => {
      change(questionId, { optionIds });
      void save();
    },
    explain: (questionId: string, explanation: string) => change(questionId, { explanation }),
    save,
    unsaved,
  };
}
