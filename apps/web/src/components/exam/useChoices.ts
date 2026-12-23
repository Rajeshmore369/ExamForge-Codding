'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Submission } from '@platform/shared';
import { api, ApiError } from '../../lib/api';

const RETRY_EVERY_MS = 2000;

/** Holds the chosen options of multiple choice questions, and saves each change to the server at once. */
export function useChoices(sessionId: string, submissions: Record<string, Submission>) {
  const [chosen, setChosen] = useState<Record<string, string[]>>(() =>
    Object.fromEntries(Object.values(submissions).flatMap((s) => (s.selectedOptionIds ? [[s.questionId, s.selectedOptionIds]] : []))),
  );
  const [unsaved, setUnsaved] = useState(false);
  const waiting = useRef(new Map<string, string[]>());
  const saving = useRef<Promise<void>>(Promise.resolve());

  // One request at a time, so that an earlier choice can never arrive after a later one.
  const save = useCallback(() => {
    saving.current = saving.current.then(async () => {
      for (const [questionId, optionIds] of [...waiting.current]) {
        try {
          await api.saveChoice({ sessionId, questionId, optionIds });
        } catch (err) {
          if (!(err instanceof ApiError) || err.status >= 500 || err.status === 429) return; // Tried again later
        }
        if (waiting.current.get(questionId) === optionIds) waiting.current.delete(questionId);
      }
      setUnsaved(waiting.current.size > 0);
    });
    return saving.current;
  }, [sessionId]);

  useEffect(() => {
    const timer = setInterval(() => waiting.current.size && save(), RETRY_EVERY_MS);
    return () => clearInterval(timer);
  }, [save]);

  const choose = (questionId: string, optionIds: string[]) => {
    setChosen((prev) => ({ ...prev, [questionId]: optionIds }));
    waiting.current.set(questionId, optionIds);
    setUnsaved(true);
    void save();
  };

  return { chosenOf: (questionId: string) => chosen[questionId] ?? [], choose, save, unsaved };
}
