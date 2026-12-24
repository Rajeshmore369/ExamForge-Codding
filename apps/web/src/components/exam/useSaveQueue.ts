'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../../lib/api';

const SAVE_EVERY_MS = 2000;

/** Sends the newest answer to each question to the server, and tries again when that fails. */
export function useSaveQueue<T>(send: (questionId: string, answer: T) => Promise<unknown>) {
  const [unsaved, setUnsaved] = useState(false);
  const waiting = useRef(new Map<string, T>());
  const saving = useRef<Promise<void>>(Promise.resolve());
  const sendRef = useRef(send);
  sendRef.current = send;

  // One request at a time, so that an earlier answer can never arrive after a later one.
  const save = useCallback(() => {
    saving.current = saving.current.then(async () => {
      for (const [questionId, answer] of [...waiting.current]) {
        try {
          await sendRef.current(questionId, answer);
        } catch (err) {
          if (!(err instanceof ApiError) || err.status >= 500 || err.status === 429) return; // Tried again later
        }
        if (waiting.current.get(questionId) === answer) waiting.current.delete(questionId);
      }
      setUnsaved(waiting.current.size > 0);
    });
    return saving.current;
  }, []);

  useEffect(() => {
    const timer = setInterval(() => waiting.current.size && save(), SAVE_EVERY_MS);
    const saveNow = () => void (document.hidden && waiting.current.size && save());
    document.addEventListener('visibilitychange', saveNow);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', saveNow);
    };
  }, [save]);

  const add = (questionId: string, answer: T) => {
    waiting.current.set(questionId, answer);
    setUnsaved(true);
  };

  return { add, save, unsaved };
}
