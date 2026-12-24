'use client';

import { useState } from 'react';
import { Submission } from '@platform/shared';
import { api } from '../../lib/api';
import { useSaveQueue } from './useSaveQueue';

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
  const { add, save, unsaved } = useSaveQueue<Answer>((questionId, answer) => api.saveChoice({ sessionId, questionId, ...answer }));

  const answerOf = (questionId: string) => answers[questionId] ?? NO_ANSWER;
  const change = (questionId: string, part: Partial<Answer>) => {
    const answer = { ...answerOf(questionId), ...part };
    setAnswers((prev) => ({ ...prev, [questionId]: answer }));
    add(questionId, answer);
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
