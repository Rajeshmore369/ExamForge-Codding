'use client';

import React, { useState } from 'react';
import { CalendarClock } from 'lucide-react';
import { ExamSchedule, formatExamTime } from '@platform/shared';
import { errorText, Field, FormError, inputStyle, plainButton, primaryButton } from './studioForm';

const LATE_START_MINUTES = [5, 10, 15, 30, 45, 60, 120, 240, 480, 1440];
const DEFAULT_LATE_START = 30;

const inHours = (minutes: number) =>
  minutes < 60 ? `${minutes} minutes` : minutes === 60 ? '1 hour' : minutes % 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes / 60} hours`;

/** The value of a date and time field, in the time zone of this computer. */
const asFieldValue = (time: Date) => new Date(time.getTime() - time.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

const lateStartOf = ({ opensAt, lastStartAt }: ExamSchedule) => Math.round((Date.parse(lastStartAt) - Date.parse(opensAt)) / 60_000);

export interface ScheduleDraft {
  opensAt: string;
  lateStart: number;
}
export const draftOf = (schedule?: ExamSchedule): ScheduleDraft => ({
  opensAt: schedule ? asFieldValue(new Date(schedule.opensAt)) : '',
  lateStart: schedule ? lateStartOf(schedule) : DEFAULT_LATE_START,
});
/** Null while no date is chosen, which means that the test is open at any time. */
export const scheduleOf = ({ opensAt, lateStart }: ScheduleDraft): ExamSchedule | null => {
  if (!opensAt) return null;
  const opens = new Date(opensAt);
  return {
    opensAt: opens.toISOString(),
    lastStartAt: new Date(opens.getTime() + lateStart * 60_000).toISOString(),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
};

export const ScheduleFields: React.FC<{ draft: ScheduleDraft; onChange: (draft: ScheduleDraft) => void }> = ({ draft, onChange }) => {
  const choices = LATE_START_MINUTES.includes(draft.lateStart)
    ? LATE_START_MINUTES
    : [...LATE_START_MINUTES, draft.lateStart].sort((a, b) => a - b);
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
      <Field label="Opens on (your local time)">
        <input
          type="datetime-local"
          value={draft.opensAt}
          onChange={(e) => onChange({ ...draft, opensAt: e.target.value })}
          style={inputStyle}
        />
      </Field>
      <Field label="Students can start late by up to">
        <select value={draft.lateStart} onChange={(e) => onChange({ ...draft, lateStart: Number(e.target.value) })} style={inputStyle}>
          {choices.map((minutes) => (
            <option key={minutes} value={minutes}>
              {inHours(minutes)}
            </option>
          ))}
        </select>
      </Field>
    </div>
  );
};

/** Shows when a test opens, and lets staff change it. */
export const ScheduleEditor: React.FC<{
  schedule?: ExamSchedule;
  durationMinutes: number;
  onSave: (schedule: ExamSchedule | null) => Promise<void>;
}> = ({ schedule, durationMinutes, onSave }) => {
  const [draft, setDraft] = useState<ScheduleDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (next: ExamSchedule | null) => {
    setSaving(true);
    setError(null);
    try {
      await onSave(next);
      setDraft(null);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  const closed = schedule && Date.now() >= Date.parse(schedule.lastStartAt);
  return (
    <div style={{ marginTop: 14, padding: '12px 14px', borderRadius: 'var(--radius-xs)', border: '1px solid var(--border-color)', background: 'var(--bg-input)', maxWidth: 650 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', gap: 8, fontSize: 14, color: 'var(--text-secondary)' }}>
          <CalendarClock size={16} color="var(--accent-primary)" style={{ marginTop: 2, flexShrink: 0 }} />
          {schedule ? (
            <span>
              <strong style={{ color: 'var(--text-primary)' }}>
                {closed ? 'Closed. It opened' : 'Opens'} on {formatExamTime(schedule.opensAt)}
              </strong>
              <span style={{ display: 'block', fontSize: 13 }}>
                The last time to start {closed ? 'was' : 'is'} {formatExamTime(schedule.lastStartAt)}. Everyone gets {durationMinutes} minutes from their own start.
              </span>
            </span>
          ) : (
            <span>
              <strong style={{ color: 'var(--text-primary)' }}>No exam time set</strong>
              <span style={{ display: 'block', fontSize: 13 }}>Students can start as soon as they have their code.</span>
            </span>
          )}
        </div>
        {!draft && (
          <button type="button" onClick={() => setDraft(draftOf(schedule))} style={plainButton}>
            {schedule ? 'Change the time' : 'Set an exam time'}
          </button>
        )}
      </div>

      {draft && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save(scheduleOf(draft));
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 12 }}
        >
          <ScheduleFields draft={draft} onChange={setDraft} />
          <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            Students who already have an invitation keep their code. The Candidates page then offers to email them the new time.
          </p>
          <FormError message={error} />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button type="submit" disabled={saving || !draft.opensAt} style={{ ...primaryButton, opacity: draft.opensAt ? 1 : 0.5 }}>
              {saving ? 'Saving...' : 'Save the time'}
            </button>
            {schedule && (
              <button type="button" disabled={saving} onClick={() => void save(null)} style={plainButton}>
                Remove the time
              </button>
            )}
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setDraft(null);
                setError(null);
              }}
              style={plainButton}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
