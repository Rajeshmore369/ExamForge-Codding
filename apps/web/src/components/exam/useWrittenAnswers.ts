'use client';

import { useState } from 'react';
import { Submission } from '@platform/shared';
import { api } from '../../lib/api';
import { useSaveQueue } from './useSaveQueue';

/** Holds the answers to written questions, and saves them to the server as they are typed. */
export function useWrittenAnswers(sessionId: string, submissions: Record<string, Submission>) {
  const [answers, setAnswers] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.values(submissions).flatMap((s) => (s.writtenAnswer ? [[s.questionId, s.writtenAnswer]] : []))),
  );
  const { add, save, unsaved } = useSaveQueue<string>((questionId, text) => api.saveWrittenAnswer({ sessionId, questionId, text }));

  return {
    textOf: (questionId: string) => answers[questionId] ?? '',
    write: (questionId: string, text: string) => {
      setAnswers((prev) => ({ ...prev, [questionId]: text }));
      add(questionId, text);
    },
    save,
    unsaved,
  };
}
