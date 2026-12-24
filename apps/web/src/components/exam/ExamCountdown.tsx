'use client';

import React, { useEffect, useRef, useState } from 'react';
import { formatExamTime } from '@platform/shared';

/** What the API answers when a code is right, but the test has not opened yet. */
export interface NotOpenYet {
  title: string;
  opensAt: string;
  lastStartAt: string;
  serverTime: string;
}

// Staff can move the exam while students wait.
const CHECK_AGAIN_MS = 60_000;
// Hundreds of students wait for the same moment. Spreading them a little keeps the site quick for all of them.
const SPREAD_MS = 4000;

const pad = (n: number) => String(n).padStart(2, '0');
const inClock = (ms: number) => {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  const days = Math.floor(seconds / 86_400);
  const clock = [Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60].map(pad).join(':');
  return days ? `${days} ${days === 1 ? 'day' : 'days'} ${clock}` : clock;
};

/** Counts down on the server's clock, then calls onCheck. It also calls it now and then while waiting. */
export const ExamCountdown: React.FC<{ exam: NotOpenYet; onCheck: () => Promise<void> }> = ({ exam, onCheck }) => {
  const [left, setLeft] = useState(() => Date.parse(exam.opensAt) - Date.parse(exam.serverTime));
  const check = useRef(onCheck);
  check.current = onCheck;

  useEffect(() => {
    // The clock of a student's device can be wrong.
    const opensAt = Date.now() + Date.parse(exam.opensAt) - Date.parse(exam.serverTime);
    const enterAt = opensAt + Math.random() * SPREAD_MS;
    let nextCheck = Date.now() + CHECK_AGAIN_MS * (1 + Math.random());
    let checking = false;
    const tick = () => {
      const now = Date.now();
      setLeft(opensAt - now);
      if (checking || now < Math.min(enterAt, nextCheck)) return;
      checking = true;
      void check.current().finally(() => {
        checking = false;
        // After opening, this runs again only if the site could not be reached.
        nextCheck = Date.now() + (Date.now() >= enterAt ? SPREAD_MS * (1 + Math.random()) : CHECK_AGAIN_MS);
      });
    };
    tick();
    const timer = setInterval(tick, 500);
    return () => clearInterval(timer);
  }, [exam]);

  return (
    <div style={{ textAlign: 'center' }}>
      <h1 style={{ fontSize: 26, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 6 }}>
        {left > 0 ? 'Your exam has not opened yet' : 'Opening your exam...'}
      </h1>
      <p style={{ fontSize: 15, color: 'var(--text-secondary)' }}>{exam.title}</p>
      <div
        role="timer"
        aria-label="Time until the exam opens"
        style={{ margin: '20px 0', padding: '16px 8px', borderRadius: 8, background: 'var(--bg-input)', border: '1px solid var(--border-color)', fontSize: 34, fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: 'var(--accent-primary)' }}
      >
        {inClock(left)}
      </div>
      <p style={{ fontSize: 15, color: 'var(--text-primary)' }}>
        It opens on <strong>{formatExamTime(exam.opensAt)}</strong>.
      </p>
      <p style={{ fontSize: 14, color: 'var(--text-secondary)', marginTop: 8 }}>
        Keep this page open and it continues by itself. You can also close it and come back with the same code. The last time to
        start is {formatExamTime(exam.lastStartAt)}.
      </p>
    </div>
  );
};
