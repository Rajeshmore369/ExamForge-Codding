'use client';

import React, { useState } from 'react';
import { OctagonX } from 'lucide-react';
import { formatExamTime } from '@platform/shared';
import { errorText, Field, FormError, inputStyle, plainButton, StudioModal } from './studioForm';

const CONFIRM_WORD = 'STOP';

const stopButton: React.CSSProperties = {
  ...plainButton,
  background: 'var(--tint-danger)',
  border: '1px solid var(--line-danger)',
  color: 'var(--text-danger)',
};
const students = (count: number) => (count === 1 ? '1 student' : `${count} students`);

/** Asks before an exam ends, because that cannot be undone. With a confirm word, a click by mistake is not enough. */
const ConfirmStop: React.FC<{
  title: string;
  action: string;
  confirmWord?: string;
  onConfirm: () => Promise<void>;
  onClose: () => void;
  children: React.ReactNode;
}> = ({ title, action, confirmWord, onConfirm, onClose, children }) => {
  const [typed, setTyped] = useState('');
  const [stopping, setStopping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirmed = !confirmWord || typed.trim().toUpperCase() === confirmWord;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmed || stopping) return;
    setStopping(true);
    setError(null);
    try {
      await onConfirm();
      onClose();
    } catch (err) {
      setError(errorText(err));
      setStopping(false);
    }
  };

  return (
    <StudioModal title={title} width={480} onClose={onClose}>
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 14, fontSize: 15, color: 'var(--text-secondary)', textAlign: 'left' }}>
        {children}
        {confirmWord && (
          <Field label={`Type ${confirmWord} to confirm`}>
            <input autoFocus autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} style={inputStyle} />
          </Field>
        )}
        <FormError message={error} />
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" autoFocus={!confirmWord} onClick={onClose} disabled={stopping} style={plainButton}>
            Cancel
          </button>
          <button type="submit" disabled={!confirmed || stopping} style={{ ...stopButton, opacity: confirmed && !stopping ? 1 : 0.5 }}>
            {stopping ? 'Stopping...' : action}
          </button>
        </div>
      </form>
    </StudioModal>
  );
};

/** Stops a test for everyone, and lets students start it again. */
export const StopTest: React.FC<{
  title: string;
  stoppedAt?: string;
  /** How many candidates are taking the test now. */
  taking: number;
  onStop?: () => Promise<number>;
  onReopen: () => Promise<void>;
}> = ({ title, stoppedAt, taking, onStop, onReopen }) => {
  const [asking, setAsking] = useState(false);
  const [ended, setEnded] = useState<number | null>(null);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reopen = async () => {
    setOpening(true);
    setError(null);
    try {
      await onReopen();
      setEnded(null);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setOpening(false);
    }
  };

  if (!stoppedAt && !onStop) return null;
  return (
    <div
      style={{ marginTop: 10, padding: '12px 14px', borderRadius: 'var(--radius-xs)', border: `1px solid ${stoppedAt ? 'var(--line-danger)' : 'var(--border-color)'}`, background: 'var(--bg-input)', maxWidth: 650 }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, justifyContent: 'space-between', alignItems: 'center' }}>
        <div role="status" style={{ display: 'flex', gap: 8, flex: '1 1 260px', fontSize: 14, color: 'var(--text-secondary)' }}>
          <OctagonX size={16} color={stoppedAt ? 'var(--text-danger)' : 'var(--text-muted)'} style={{ marginTop: 2, flexShrink: 0 }} />
          <span>
            <strong style={{ color: stoppedAt ? 'var(--text-danger)' : 'var(--text-primary)' }}>
              {stoppedAt ? `Stopped on ${formatExamTime(stoppedAt)}` : taking ? `${students(taking)} taking this exam now` : 'Nobody is taking this exam now'}
            </strong>
            <span style={{ display: 'block', fontSize: 13 }}>
              {stoppedAt
                ? `${ended === null ? '' : `The exam ended for ${students(ended)}. `}Nobody can start until you allow it again, even if you set a new exam time.${taking ? ` ${students(taking)} with a new attempt taking it now.` : ''}`
                : 'Stopping ends the exam for everyone, and nobody else can start.'}
            </span>
          </span>
        </div>
        {onStop && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {stoppedAt && (
              <button type="button" disabled={opening} onClick={() => void reopen()} style={plainButton}>
                {opening ? 'Saving...' : 'Let students start again'}
              </button>
            )}
            {(!stoppedAt || taking > 0) && (
              <button type="button" onClick={() => setAsking(true)} style={stopButton}>
                <OctagonX size={14} /> Stop exam
              </button>
            )}
          </div>
        )}
      </div>
      <FormError message={error} />

      {asking && onStop && (
        <ConfirmStop
          title="Stop this exam for everyone?"
          action={taking ? `Stop for ${students(taking)}` : 'Stop exam'}
          confirmWord={CONFIRM_WORD}
          onConfirm={async () => setEnded(await onStop())}
          onClose={() => setAsking(false)}
        >
          <p>
            <strong style={{ color: 'var(--text-primary)' }}>{title}</strong>: {taking ? `${students(taking)} taking it now.` : 'nobody is taking it now.'}
          </p>
          <ul style={{ paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <li>Their exam ends right away. The answers saved so far are submitted and marked.</li>
            <li>Students who have not started cannot start, until you allow it again.</li>
            <li>Ended exams cannot be continued. You can only give a student a new attempt.</li>
          </ul>
        </ConfirmStop>
      )}
    </div>
  );
};

/** Stops the exam of one candidate. */
export const StopOneExam: React.FC<{ name: string; onStop: () => Promise<void> }> = ({ name, onStop }) => {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setAsking(true)} style={{ ...stopButton, padding: '6px 12px' }}>
        <OctagonX size={13} /> Stop exam
      </button>
      {asking && (
        <ConfirmStop title={`Stop the exam of ${name}?`} action="Stop exam" onConfirm={onStop} onClose={() => setAsking(false)}>
          <p>
            Their exam ends right away. The answers saved so far are submitted and marked. It cannot be continued, but you can
            give them a new attempt from their report. Other students go on.
          </p>
        </ConfirmStop>
      )}
    </>
  );
};
