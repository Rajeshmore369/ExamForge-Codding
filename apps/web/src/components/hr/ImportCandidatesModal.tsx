'use client';

import React, { useMemo, useState } from 'react';
import { Candidate, Job } from '@platform/shared';
import { ListedCandidate, readCandidateList } from '../../lib/candidateList';

export type NewCandidate = ListedCandidate & { jobId?: string };
export interface ImportResult {
  created: Candidate[];
  skipped: number;
}

const MOST_AT_ONCE = 1000;
const field: React.CSSProperties = {
  width: '100%',
  padding: '10px 12px',
  borderRadius: 8,
  background: 'var(--bg-input)',
  border: '1px solid var(--border-color)',
  color: 'var(--text-primary)',
  fontSize: 13,
};
const label: React.CSSProperties = { display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 };
const button: React.CSSProperties = { padding: '10px 18px', borderRadius: 8, fontWeight: 600, fontSize: 13, cursor: 'pointer' };

interface Props {
  jobs: Job[];
  onImport: (candidates: NewCandidate[]) => Promise<ImportResult>;
  onClose: () => void;
}

export const ImportCandidatesModal: React.FC<Props> = ({ jobs, onImport, onClose }) => {
  const [text, setText] = useState('');
  const [jobId, setJobId] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const { candidates, problems, repeated } = useMemo(() => readCandidateList(text), [text]);
  const tooMany = candidates.length > MOST_AT_ONCE;

  const openFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    if (/\.xlsx?$/i.test(file.name)) return setError('This is an Excel file. In Excel, save it as CSV, or copy the cells and paste them here.');
    if (file.size > 1_000_000) return setError('This file is too large for a list of candidates.');
    setText(await file.text());
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      setResult(await onImport(candidates.map((c) => ({ ...c, jobId: jobId || undefined }))));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'The list could not be saved. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-title"
      style={{ position: 'fixed', inset: 0, background: 'var(--overlay)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: 20 }}
    >
      <div className="glass-panel" style={{ width: '100%', maxWidth: 600, maxHeight: '100%', overflowY: 'auto', padding: 28, background: 'var(--bg-card)', color: 'var(--text-primary)' }}>
        <h2 id="import-title" style={{ fontSize: 20, fontWeight: 700, marginBottom: 6 }}>Add Many Candidates</h2>
        {result ? (
          <>
            <p role="status" style={{ fontSize: 14, margin: '12px 0 20px' }}>
              {result.created.length} added.{result.skipped > 0 && ` ${result.skipped} skipped, because they are already in your list.`} Nobody
              has been invited yet. Tick them in the candidate list to invite them.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button onClick={onClose} style={{ ...button, background: 'var(--accent-fill)', border: 'none', color: 'var(--on-accent)' }}>Done</button>
            </div>
          </>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
              Copy the name, email and phone columns from Excel or Google Sheets and paste them here, or open a CSV file. The phone can be left out.
            </p>
            <div>
              <label htmlFor="import-text" style={label}>Candidates, one on each line</label>
              <textarea
                id="import-text"
                rows={8}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={'Asha Rao, asha@example.com, 9800000000\nRavi Das, ravi@example.com'}
                style={{ ...field, fontFamily: 'monospace', resize: 'vertical' }}
              />
              <input
                type="file"
                aria-label="Open a CSV file"
                accept=".csv,.tsv,.txt,.xlsx,.xls"
                onChange={(e) => {
                  void openFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
                style={{ marginTop: 8, fontSize: 12, color: 'var(--text-secondary)' }}
              />
            </div>
            <div>
              <label htmlFor="import-job" style={label}>Job role (optional)</label>
              <select id="import-job" value={jobId} onChange={(e) => setJobId(e.target.value)} style={field}>
                <option value="">None</option>
                {jobs.map((j) => (
                  <option key={j.id} value={j.id}>{j.title} ({j.department})</option>
                ))}
              </select>
            </div>

            {text.trim() && (
              <div role="status" style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                <strong style={{ color: 'var(--text-primary)' }}>{candidates.length} ready to add.</strong>
                {candidates[0] && ` The first is ${candidates[0].name}, ${candidates[0].email}.`}
                {repeated > 0 && ` ${repeated} repeated ${repeated === 1 ? 'line is' : 'lines are'} left out.`}
                {problems.length > 0 && (
                  <div style={{ color: 'var(--text-warning)', marginTop: 8 }}>
                    {problems.length} {problems.length === 1 ? 'line' : 'lines'} cannot be used and will be left out:
                    <ul style={{ paddingLeft: 18, marginTop: 4 }}>
                      {problems.slice(0, 5).map((p) => (
                        <li key={p.line}>Line {p.line}: {p.reason} ({p.text})</li>
                      ))}
                      {problems.length > 5 && <li>and {problems.length - 5} more</li>}
                    </ul>
                  </div>
                )}
              </div>
            )}
            {tooMany && <p role="alert" style={{ fontSize: 13, color: 'var(--text-danger)' }}>Add at most {MOST_AT_ONCE.toLocaleString()} at a time.</p>}
            {error && <p role="alert" style={{ fontSize: 13, color: 'var(--text-danger)' }}>{error}</p>}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button onClick={onClose} style={{ ...button, background: 'transparent', border: '1px solid var(--border-color)', color: 'var(--text-secondary)' }}>Cancel</button>
              <button
                onClick={save}
                disabled={saving || !candidates.length || tooMany}
                style={{ ...button, background: 'var(--accent-fill)', border: 'none', color: 'var(--on-accent)', opacity: saving || !candidates.length || tooMany ? 0.5 : 1 }}
              >
                {saving ? 'Adding...' : `Add ${candidates.length} Candidates`}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
