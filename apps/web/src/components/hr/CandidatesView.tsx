'use client';

import React, { useEffect, useState } from 'react';
import {
  Users,
  Plus,
  Mail,
  Key,
  ShieldCheck,
  AlertTriangle,
  Play,
  FileCheck,
  Search,
  Filter,
  Upload,
  Send,
  Copy,
  Check,
} from 'lucide-react';
import { inWords } from '../../lib/words';
import { Candidate, Assessment, ExamSchedule, formatExamTime, isStoppedFor, Job, scheduleFor, whyNotInvite } from '@platform/shared';
import { StopOneExam } from './StopExam';
import { ImportCandidatesModal, ImportResult, NewCandidate } from './ImportCandidatesModal';

/** The free plan of the email provider sends this many a day. */
const FREE_EMAILS_PER_DAY = 100;
const FIRST_BATCH = 90;

interface CandidatesViewProps {
  candidates: Candidate[];
  assessments: Assessment[];
  jobs: Job[];
  onCreateCandidate: (cand: Partial<Candidate>) => Promise<void>;
  onImportCandidates: (candidates: NewCandidate[]) => Promise<ImportResult>;
  /** Returns how many were invited. The server leaves out people who cannot get the test at that moment. */
  onAssignAssessment: (assessmentId: string, candidateIds: string[]) => Promise<number>;
  /** Left out for people who may not stop an exam. */
  onStopExam?: (candidateId: string) => Promise<void>;
  onSendAgain: (candidateIds: string[]) => Promise<{ sending: number; skipped: number }>;
  onSelectCandidateReport: (candidateId: string, assignmentId: string) => void;
  onLaunchExamCode: (code: string) => void;
}

const secondaryButton: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  padding: '8px 14px',
  borderRadius: 10,
  background: 'transparent',
  border: '1px solid var(--border-color)',
  color: 'var(--text-secondary)',
  fontWeight: 600,
  fontSize: 15,
  cursor: 'pointer',
};

const InvitationState = ({ invitation }: { invitation: NonNullable<Candidate['assignment']>['invitation'] }) => {
  if (!invitation) return null;
  const { state, problem } = invitation;
  if (state === 'NOT_SENT') {
    return (
      <div style={{ marginTop: 6, maxWidth: 240, fontSize: 14, color: 'var(--text-danger)' }}>
        <strong>Not sent</strong>: {problem}
      </div>
    );
  }
  return (
    <div style={{ marginTop: 6, fontSize: 14, color: 'var(--text-muted)' }}>{state === 'SENDING' ? 'Sending the email…' : 'Email sent'}</div>
  );
};

const resultRow: React.CSSProperties = { display: 'flex', flexDirection: 'column', justifyContent: 'center', height: 44 };

const WHY_NOT = {
  TAKING_EXAM: 'is taking an exam now',
  FINISHED_IT: 'has already taken this test',
  ALREADY_INVITED: 'already has a code for this test',
};

const sameTimes = (a?: ExamSchedule, b?: ExamSchedule) => a?.opensAt === b?.opensAt && a?.lastStartAt === b?.lastStartAt;

export const CandidatesView: React.FC<CandidatesViewProps> = ({
  candidates,
  assessments,
  jobs,
  onCreateCandidate,
  onImportCandidates,
  onAssignAssessment,
  onStopExam,
  onSendAgain,
  onSelectCandidateReport,
  onLaunchExamCode,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [showAddModal, setShowAddModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [inviting, setInviting] = useState<Candidate[]>([]);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [sendingAgain, setSendingAgain] = useState(false);
  const [againResult, setAgainResult] = useState<{ text: string; failed?: boolean } | null>(null);
  // The marks in the list show how it ends.
  useEffect(() => {
    if (!againResult || againResult.failed) return;
    const timer = setTimeout(() => setAgainResult(null), 8000);
    return () => clearTimeout(timer);
  }, [againResult]);
  const [chosenAssessmentId, setChosenAssessmentId] = useState('');
  // The list can load after this view opens. The newest test is most likely the one to send.
  const selectedAssessmentId = chosenAssessmentId || assessments.at(-1)?.id || '';
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // New Candidate Form State
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [jobId, setJobId] = useState(jobs[0]?.id || '');
  const [loading, setLoading] = useState(false);

  const filteredCandidates = candidates.filter((c) => {
    const matchesSearch =
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      c.email.toLowerCase().includes(search.toLowerCase()) ||
      (c.jobTitle && c.jobTitle.toLowerCase().includes(search.toLowerCase())) ||
      (c.assignment?.secretCode && c.assignment.secretCode.toLowerCase().includes(search.toLowerCase()));

    const matchesStatus = statusFilter === 'ALL' || c.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const whyNot = (c: Candidate) => whyNotInvite(c, (c.results ?? []).map((r) => r.assessmentId), selectedAssessmentId);
  const invitable = selectedAssessmentId ? filteredCandidates.filter((c) => !whyNot(c)) : [];
  // Rejected people can be ticked one by one, but never by a button that ticks many.
  const forAll = invitable.filter((c) => c.status !== 'REJECTED');
  // Only what is on the screen counts, so that nobody hidden by a search is invited by surprise.
  const chosen = invitable.filter((c) => ticked.has(c.id));

  // The test can be changed in the dialog, and somebody can start an exam while it is open.
  const toInvite = inviting.map((c) => candidates.find((now) => now.id === c.id) ?? c).filter((c) => !whyNot(c));
  const losingCode = toInvite.filter((c) => c.status === 'INVITED');

  const notSent = filteredCandidates.filter((c) => c.status === 'INVITED' && c.assignment?.invitation?.state === 'NOT_SENT');

  // The email names another exam time than the test has now. Nobody is told about a time that has passed.
  const oldTime = filteredCandidates.filter((c) => {
    const test = assessments.find((a) => a.id === c.assignment?.assessmentId);
    if (c.status !== 'INVITED' || c.assignment?.invitation?.state !== 'SENT' || !test || isStoppedFor(c.assignment, test)) return false;
    const schedule = scheduleFor(c.assignment, test);
    return !sameTimes(schedule, c.assignment.invitation.schedule) && !(schedule && Date.parse(schedule.lastStartAt) <= Date.now());
  });
  const chosenSchedule = assessments.find((a) => a.id === selectedAssessmentId)?.schedule;

  const sendAgain = async (people: Candidate[]) => {
    setSendingAgain(true);
    setAgainResult(null);
    try {
      const { sending, skipped } = await onSendAgain(people.map((c) => c.id));
      setAgainResult({
        text: `Sending ${sending} ${sending === 1 ? 'invitation' : 'invitations'} again.${skipped ? ` ${skipped} left out, because the email is already on its way, the exam has started, its time has passed or the test is stopped.` : ''}`,
      });
    } catch (err: unknown) {
      setAgainResult({ text: err instanceof Error ? err.message : 'The invitations could not be sent again. Please try again.', failed: true });
    } finally {
      setSendingAgain(false);
    }
  };

  const toggle = (id: string) =>
    setTicked((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !email) return;
    setLoading(true);
    try {
      await onCreateCandidate({
        name,
        email,
        phone,
        jobId,
        status: 'ELIGIBLE',
      });
      setShowAddModal(false);
      setName('');
      setEmail('');
      setPhone('');
    } finally {
      setLoading(false);
    }
  };

  const openInvite = (people: Candidate[]) => {
    setInviteError(null);
    setInviting(people);
  };

  const handleAssign = async () => {
    if (!toInvite.length || !selectedAssessmentId) return;
    setLoading(true);
    setInviteError(null);
    try {
      const invited = await onAssignAssessment(selectedAssessmentId, toInvite.map((c) => c.id));
      const missed = toInvite.length - invited;
      setAgainResult(
        missed
          ? { text: `${missed} of ${toInvite.length} were not invited, because they are taking an exam now or already have this test.`, failed: true }
          : null,
      );
      setInviting([]);
      setTicked(new Set());
    } catch (err: unknown) {
      setInviteError(err instanceof Error ? err.message : 'The invitations could not be created. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedCode(text);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {/* Top Controls */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
        <div>
          <h1 style={{ fontSize: 34, fontWeight: 700 }}>Candidates</h1>
          <p style={{ fontSize: 15, color: 'var(--text-secondary)' }}>
            Send exam codes, follow who is taking a test, and open results.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 12 }}>
          <button onClick={() => setShowImportModal(true)} style={secondaryButton}>
            <Upload size={16} /> Add many
          </button>
          <button
            onClick={() => setShowAddModal(true)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '10px 18px',
              borderRadius: 10,
              background: 'var(--accent-fill)',
              color: 'var(--on-accent)',
              border: 'none',
              fontWeight: 600,
              fontSize: 15,
              cursor: 'pointer',
              boxShadow: 'var(--card-shadow)',
            }}
          >
            <Plus size={16} /> Add a candidate
          </button>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div
        className="glass-panel"
        style={{
          padding: '16px 20px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 16,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 280 }}>
          <Search size={18} color="var(--text-muted)" />
          <input
            type="text"
            placeholder="Search by name, email, job or exam code"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{
              width: '100%',
              background: 'transparent',
              border: 'none',
              color: 'var(--text-primary)',
              fontSize: 15,
              outline: 'none',
            }}
          />
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <Filter size={15} color="var(--text-muted)" />
          <span style={{ fontSize: 14, color: 'var(--text-muted)' }}>Status:</span>
          {['ALL', 'INVITED', 'IN_PROGRESS', 'COMPLETED', 'ELIGIBLE'].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              style={{
                padding: '5px 10px',
                borderRadius: 6,
                fontSize: 14,
                fontWeight: 600,
                border: 'none',
                cursor: 'pointer',
                background: statusFilter === st ? 'var(--accent-fill)' : 'var(--surface-subtle)',
                color: statusFilter === st ? 'var(--on-accent)' : 'var(--text-secondary)',
              }}
            >
              {inWords(st)}
            </button>
          ))}
        </div>
      </div>

      {/* Inviting many at once */}
      {assessments.length > 0 && filteredCandidates.length > 0 && (
        <div className="glass-panel" style={{ padding: '12px 20px', display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 15, fontWeight: 600, minWidth: 0 }}>
            Test to send
            <select
              value={selectedAssessmentId}
              onChange={(e) => {
                setChosenAssessmentId(e.target.value);
                setTicked(new Set());
              }}
              style={{
                minWidth: 0,
                maxWidth: 320,
                padding: '8px 10px',
                borderRadius: 8,
                background: 'var(--bg-input)',
                border: '1px solid var(--border-color)',
                color: 'var(--text-primary)',
                fontSize: 15,
              }}
            >
              {assessments.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.title}
                </option>
              ))}
            </select>
          </label>
          <span style={{ fontSize: 15, color: 'var(--text-secondary)' }}>
            {chosen.length
              ? `${chosen.length} of ${invitable.length} ticked`
              : invitable.length
                ? `${invitable.length} can get this test`
                : 'Everyone shown already has this test or is taking an exam. Choose another test.'}
          </span>
          {forAll.length > FIRST_BATCH && (
            <button onClick={() => setTicked(new Set(forAll.slice(0, FIRST_BATCH).map((c) => c.id)))} style={secondaryButton}>
              Tick the next {FIRST_BATCH}
            </button>
          )}
          {chosen.length > 0 && (
            <>
              <button onClick={() => setTicked(new Set())} style={secondaryButton}>
                Clear
              </button>
              <button
                onClick={() => openInvite(chosen)}
                style={{ ...secondaryButton, background: 'var(--accent-fill)', border: 'none', color: 'var(--on-accent)' }}
              >
                <Send size={14} /> Invite {chosen.length}
              </button>
            </>
          )}
        </div>
      )}

      {/* Invitations that did not go out */}
      {(notSent.length > 0 || oldTime.length > 0 || againResult) && (
        <div className="glass-panel" style={{ padding: '12px 20px', display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          {notSent.length > 0 && (
            <>
              <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 15, color: 'var(--text-danger)' }}>
                <AlertTriangle size={16} />
                {notSent.length === 1 ? '1 invitation email was not sent' : `${notSent.length} invitation emails were not sent`}
              </span>
              <button onClick={() => sendAgain(notSent.slice(0, FIRST_BATCH))} disabled={sendingAgain} style={secondaryButton}>
                <Send size={14} /> Send {notSent.length > FIRST_BATCH ? `the first ${FIRST_BATCH}` : notSent.length === 1 ? 'it' : `all ${notSent.length}`} again
              </button>
            </>
          )}
          {oldTime.length > 0 && (
            <>
              <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 15, color: 'var(--text-warning)' }}>
                <AlertTriangle size={16} />
                {oldTime.length === 1 ? '1 invited candidate does' : `${oldTime.length} invited candidates do`} not know the new exam time
              </span>
              <button onClick={() => sendAgain(oldTime.slice(0, FIRST_BATCH))} disabled={sendingAgain} style={secondaryButton}>
                <Send size={14} /> Email the new time{oldTime.length > FIRST_BATCH ? ` to the first ${FIRST_BATCH}` : ''}
              </button>
            </>
          )}
          {againResult && (
            <span role={againResult.failed ? 'alert' : 'status'} style={{ fontSize: 15, color: againResult.failed ? 'var(--text-danger)' : 'var(--text-secondary)' }}>
              {againResult.text}
            </span>
          )}
        </div>
      )}

      {/* Candidate Table */}
      <div className="glass-panel" style={{ overflowX: 'auto' }}>
        <table className="list" style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
          <thead>
            <tr
              style={{
                borderBottom: '1px solid var(--border-color)',
                background: 'var(--surface-subtle)',
                fontSize: 14,
                color: 'var(--text-muted)',
              }}
            >
              <th style={{ padding: '14px 0 14px 20px', width: 36 }}>
                <input
                  type="checkbox"
                  aria-label="Tick everyone shown who can get this test"
                  disabled={!forAll.length}
                  checked={forAll.length > 0 && forAll.every((c) => ticked.has(c.id))}
                  onChange={(e) => setTicked(new Set(e.target.checked ? forAll.map((c) => c.id) : []))}
                />
              </th>
              <th style={{ padding: '14px 20px' }}>Candidate</th>
              <th style={{ padding: '14px 16px' }}>Job</th>
              <th style={{ padding: '14px 16px' }}>Stage</th>
              <th style={{ padding: '14px 16px' }}>Exam code</th>
              <th style={{ padding: '14px 16px' }}>Score</th>
              <th style={{ padding: '14px 16px' }}>Trust</th>
              <th style={{ padding: '14px 20px', textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredCandidates.map((cand) => {
              const assignment = cand.assignment;
              const hasCode = Boolean(assignment?.secretCode);
              const isInProgress = cand.status === 'IN_PROGRESS';
              const results = cand.results ?? [];
              const latest = results.at(-1);
              const isFinished = Boolean(latest) && !isInProgress && cand.status !== 'INVITED';
              const reason = selectedAssessmentId ? whyNot(cand) : undefined;

              return (
                <tr
                  key={cand.id}
                  style={{
                    borderBottom: '1px solid var(--border-color)',
                    fontSize: 15,
                    transition: 'background 0.15s',
                  }}
                >
                  <td style={{ padding: '16px 0 16px 20px' }}>
                    <input
                      type="checkbox"
                      aria-label={`Tick ${cand.name}`}
                      title={reason && `${cand.name} ${WHY_NOT[reason]}`}
                      disabled={Boolean(reason) || !selectedAssessmentId}
                      checked={!reason && ticked.has(cand.id)}
                      onChange={() => toggle(cand.id)}
                    />
                  </td>

                  {/* Candidate */}
                  <td style={{ padding: '16px 20px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <div
                        style={{
                          width: 36,
                          height: 36,
                          borderRadius: '50%',
                          background: 'var(--bg-active)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontWeight: 700,
                          fontSize: 15,
                          color: 'var(--text-primary)',
                        }}
                      >
                        {cand.name
                          .split(' ')
                          .map((n) => n[0])
                          .join('')}
                      </div>
                      <div>
                        <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{cand.name}</div>
                        <div style={{ fontSize: 14, color: 'var(--text-muted)' }}>{cand.email}</div>
                      </div>
                    </div>
                  </td>

                  {/* Target Role */}
                  <td style={{ padding: '16px 16px', color: 'var(--text-secondary)' }}>
                    {cand.jobTitle || '—'}
                  </td>

                  {/* Lifecycle Status */}
                  <td style={{ padding: '16px 16px' }}>
                    <span
                      style={{
                        padding: '4px 10px',
                        borderRadius: 20,
                        fontSize: 13,
                        fontWeight: 700,
                        background:
                          cand.status === 'COMPLETED'
                            ? 'var(--tint-success)'
                            : cand.status === 'IN_PROGRESS'
                            ? 'var(--tint-info)'
                            : cand.status === 'INVITED'
                            ? 'var(--tint-indigo)'
                            : 'var(--surface-subtle)',
                        color:
                          cand.status === 'COMPLETED'
                            ? 'var(--text-success)'
                            : cand.status === 'IN_PROGRESS'
                            ? 'var(--text-info)'
                            : cand.status === 'INVITED'
                            ? 'var(--text-indigo)'
                            : 'var(--text-secondary)',
                        border: `1px solid ${
                          cand.status === 'COMPLETED'
                            ? 'var(--line-success)'
                            : cand.status === 'IN_PROGRESS'
                            ? 'var(--line-info)'
                            : cand.status === 'INVITED'
                            ? 'var(--line-indigo)'
                            : 'var(--border-color)'
                        }`,
                      }}
                    >
                      {inWords(cand.status)}
                    </span>
                  </td>

                  {/* Secret Exam Code */}
                  <td style={{ padding: '16px 16px' }}>
                    {hasCode ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <code
                          style={{
                            padding: '4px 8px',
                            background: 'var(--surface-inset)',
                            border: '1px solid var(--border-color)',
                            borderRadius: 6,
                            color: 'var(--text-indigo)',
                            fontSize: 14,
                            fontWeight: 700,
                          }}
                        >
                          {assignment?.secretCode}
                        </code>
                        <button
                          onClick={() => copyToClipboard(assignment!.secretCode)}
                          title="Copy code"
                          style={{
                            background: 'transparent',
                            border: 'none',
                            color: copiedCode === assignment?.secretCode ? 'var(--text-success)' : 'var(--text-muted)',
                            cursor: 'pointer',
                          }}
                        >
                          {copiedCode === assignment?.secretCode ? <Check size={14} /> : <Copy size={14} />}
                        </button>
                      </div>
                    ) : (
                      <span style={{ fontSize: 14, color: 'var(--text-muted)' }}>Not assigned</span>
                    )}
                    {hasCode && (
                      <div style={{ marginTop: 6, maxWidth: 240, fontSize: 14, color: 'var(--text-secondary)' }}>{assignment?.assessmentTitle}</div>
                    )}
                    {cand.status === 'INVITED' && <InvitationState invitation={assignment?.invitation} />}
                  </td>

                  {/* One line for each test that was finished */}
                  <td style={{ padding: '16px 16px', verticalAlign: results.length ? 'top' : undefined }}>
                    {results.map((result) => (
                      <div key={result.assignmentId} style={resultRow}>
                        <button
                          onClick={() => onSelectCandidateReport(cand.id, result.assignmentId)}
                          aria-label={`Open the report of ${cand.name} for ${result.assessmentTitle}`}
                          style={{ padding: 0, border: 'none', background: 'none', textAlign: 'left', fontWeight: 700, fontSize: 15, color: 'var(--text-success)', textDecoration: 'underline', cursor: 'pointer' }}
                        >
                          {result.totalScore} points
                        </button>
                        <div
                          title={result.assessmentTitle}
                          style={{ maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 14, color: result.toMark ? 'var(--text-warning)' : 'var(--text-muted)' }}
                        >
                          {result.toMark ? `${result.toMark} to mark, ` : ''}
                          {result.assessmentTitle}
                        </div>
                      </div>
                    ))}
                    {isInProgress ? (
                      <div style={{ color: 'var(--text-info)', fontSize: 14, display: 'flex', alignItems: 'center', gap: 4 }}>
                        <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--text-info)' }} />
                        Taking the exam
                      </div>
                    ) : (
                      !latest && <span style={{ color: 'var(--text-muted)', fontSize: 14 }}>—</span>
                    )}
                  </td>

                  {/* AI Proctoring */}
                  <td style={{ padding: '16px 16px', verticalAlign: results.length ? 'top' : undefined }}>
                    {results.map(({ assignmentId, integrityScore }) => {
                      const isHighRisk = integrityScore < 70;
                      return (
                        <div key={assignmentId} style={{ ...resultRow, alignItems: 'flex-start' }}>
                          <div
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6,
                              padding: '3px 8px',
                              borderRadius: 6,
                              fontSize: 13,
                              fontWeight: 700,
                              background: isHighRisk ? 'var(--tint-danger)' : 'var(--tint-success)',
                              color: isHighRisk ? 'var(--text-danger)' : 'var(--text-success)',
                              border: `1px solid ${isHighRisk ? 'var(--line-danger)' : 'var(--line-success)'}`,
                            }}
                          >
                            {isHighRisk ? <AlertTriangle size={12} /> : <ShieldCheck size={12} />}
                            {integrityScore}%
                          </div>
                        </div>
                      );
                    })}
                    {!latest && <span style={{ color: 'var(--text-muted)', fontSize: 14 }}>—</span>}
                  </td>

                  {/* Actions */}
                  <td style={{ padding: '16px 20px', textAlign: 'right' }}>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                      {isFinished && (
                        <button
                          onClick={() => openInvite([cand])}
                          style={{ ...secondaryButton, padding: '6px 12px', borderRadius: 6, fontSize: 14, gap: 4, whiteSpace: 'nowrap' }}
                        >
                          <Send size={12} />
                          New test
                        </button>
                      )}
                      {isFinished ? (
                        <button
                          onClick={() => onSelectCandidateReport(cand.id, latest!.assignmentId)}
                          style={{
                            padding: '6px 12px',
                            borderRadius: 6,
                            background: 'var(--tint-indigo)',
                            border: '1px solid var(--line-indigo)',
                            color: 'var(--text-indigo)',
                            fontSize: 14,
                            fontWeight: 600,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 4,
                          }}
                        >
                          <FileCheck size={13} />
                          Report
                        </button>
                      ) : hasCode ? (
                        <>
                          {isInProgress && onStopExam && <StopOneExam name={cand.name} onStop={() => onStopExam(cand.id)} />}
                          {cand.status === 'INVITED' && (
                            <button
                              onClick={() => sendAgain([cand])}
                              disabled={sendingAgain || assignment?.invitation?.state === 'SENDING'}
                              title="Email the invitation again"
                              style={{ ...secondaryButton, padding: '6px 12px', borderRadius: 6, fontSize: 14, gap: 4 }}
                            >
                              <Send size={12} />
                              Send again
                            </button>
                          )}
                          <button
                            onClick={() => onLaunchExamCode(assignment!.secretCode)}
                            style={{
                              padding: '6px 12px',
                              borderRadius: 6,
                              background: 'var(--accent-fill)',
                              border: 'none',
                              color: 'var(--on-accent)',
                              fontSize: 14,
                              fontWeight: 600,
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: 4,
                            }}
                          >
                            <Play size={12} />
                            Open exam
                          </button>
                        </>
                      ) : (
                        <button
                          onClick={() => openInvite([cand])}
                          style={{
                            padding: '6px 12px',
                            borderRadius: 6,
                            background: 'var(--tint-indigo)',
                            border: '1px solid var(--line-indigo)',
                            color: 'var(--text-indigo)',
                            fontSize: 14,
                            fontWeight: 600,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 4,
                          }}
                        >
                          <Send size={12} />
                          Send code
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Add Candidate Modal */}
      {showAddModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'var(--overlay)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 100,
            padding: 20,
          }}
        >
          <div className="glass-panel" style={{ width: '100%', maxWidth: 480, padding: 28, background: 'var(--bg-card)' }}>
            <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 6 }}>Add a candidate</h2>
            <p style={{ fontSize: 15, color: 'var(--text-secondary)', marginBottom: 20 }}>
              You can send them an exam code after this.
            </p>

            <form onSubmit={handleCreate} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div>
                <label style={{ display: 'block', fontSize: 14, fontWeight: 600, marginBottom: 6 }}>Full Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Rachel Zane"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: 8,
                    background: 'var(--surface-subtle)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)',
                    fontSize: 15,
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 14, fontWeight: 600, marginBottom: 6 }}>Email Address</label>
                <input
                  type="email"
                  required
                  placeholder="e.g. rachel.zane@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: 8,
                    background: 'var(--surface-subtle)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)',
                    fontSize: 15,
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 14, fontWeight: 600, marginBottom: 6 }}>Phone (Optional)</label>
                <input
                  type="text"
                  placeholder="+1 (555) 000-0000"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: 8,
                    background: 'var(--surface-subtle)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)',
                    fontSize: 15,
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 14, fontWeight: 600, marginBottom: 6 }}>Job</label>
                <select
                  value={jobId}
                  onChange={(e) => setJobId(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: 8,
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)',
                    fontSize: 15,
                  }}
                >
                  {jobs.map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.title} ({j.department})
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 10 }}>
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  style={{
                    padding: '10px 16px',
                    borderRadius: 8,
                    background: 'transparent',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-secondary)',
                    fontWeight: 600,
                    fontSize: 15,
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  style={{
                    padding: '10px 20px',
                    borderRadius: 8,
                    background: 'var(--accent-fill)',
                    border: 'none',
                    color: 'var(--on-accent)',
                    fontWeight: 600,
                    fontSize: 15,
                    cursor: 'pointer',
                  }}
                >
                  {loading ? 'Adding...' : 'Add Candidate'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showImportModal && (
        <ImportCandidatesModal jobs={jobs} onImport={onImportCandidates} onClose={() => setShowImportModal(false)} />
      )}

      {/* Assign Assessment Modal */}
      {inviting.length > 0 && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'var(--overlay)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 100,
            padding: 20,
          }}
        >
          <div className="glass-panel" style={{ width: '100%', maxWidth: 500, padding: 28, background: 'var(--bg-card)' }}>
            <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 6 }}>Choose a test and make an exam code</h2>
            <p style={{ fontSize: 15, color: 'var(--text-secondary)', marginBottom: 20 }}>
              Invite <strong>{inviting.length === 1 ? inviting[0].name : `${toInvite.length} candidates`}</strong>. Each person gets
              their own secret code{chosenSchedule ? '' : ', which works for 7 days'}.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div>
                <label style={{ display: 'block', fontSize: 14, fontWeight: 600, marginBottom: 6 }}>Test</label>
                <select
                  value={selectedAssessmentId}
                  onChange={(e) => setChosenAssessmentId(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: 8,
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)',
                    fontSize: 15,
                  }}
                >
                  {assessments.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.title} ({a.durationMinutes} mins • {a.questions.length} questions)
                    </option>
                  ))}
                </select>
              </div>

              {toInvite.length < inviting.length && (
                <p role="status" style={{ fontSize: 14, color: 'var(--text-warning)' }}>
                  {inviting.length === 1
                    ? `${inviting[0].name} ${WHY_NOT[whyNot(candidates.find((c) => c.id === inviting[0].id) ?? inviting[0]) ?? 'TAKING_EXAM']}. Choose another test.`
                    : `${inviting.length - toInvite.length} left out, because they are taking an exam now or already have this test.`}{' '}
                  To let someone take the same test again, open their report and choose Ask to retake.
                </p>
              )}
              {losingCode.length > 0 && (
                <p role="status" style={{ fontSize: 14, color: 'var(--text-warning)' }}>
                  {losingCode.length === 1
                    ? `${losingCode[0].name} has not started ${losingCode[0].assignment?.assessmentTitle ?? 'an earlier test'} yet. The code for it stops working.`
                    : `${losingCode.length} of them have not started an earlier test yet. Their codes for it stop working.`}
                </p>
              )}

              {chosenSchedule && (
                <p style={{ fontSize: 14, color: 'var(--text-secondary)' }}>
                  The email says that the test opens on <strong>{formatExamTime(chosenSchedule.opensAt)}</strong> and that the last time
                  to start is {formatExamTime(chosenSchedule.lastStartAt)}. Codes do not open it earlier.
                </p>
              )}

              <div style={{ padding: 14, background: 'var(--tint-indigo)', borderRadius: 8, border: '1px solid var(--line-indigo)' }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-indigo)', marginBottom: 4 }}>
                  ✉️ Automated Dispatch Notification
                </div>
                <p style={{ fontSize: 14, color: 'var(--text-secondary)' }}>
                  {toInvite.length === 1 ? 'The candidate gets' : 'Each candidate gets'} an email with the secret exam code and instructions. The candidate list shows whether it was sent. You can also copy the code from the candidate list.
                </p>
                {toInvite.length > FREE_EMAILS_PER_DAY && (
                  <p role="alert" style={{ fontSize: 14, color: 'var(--text-warning)', marginTop: 8 }}>
                    Resend&apos;s free plan sends {FREE_EMAILS_PER_DAY} emails a day. With that plan, invite {FIRST_BATCH} today and the others on the next days{chosenSchedule ? ', before the exam' : ''}. A second test on the same day counts too.
                  </p>
                )}
              </div>

              {!assessments.length && (
                <p role="alert" style={{ fontSize: 15, color: 'var(--text-danger)' }}>Create an assessment first.</p>
              )}
              {inviteError && <p role="alert" style={{ fontSize: 15, color: 'var(--text-danger)' }}>{inviteError}</p>}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 10 }}>
                <button
                  type="button"
                  onClick={() => setInviting([])}
                  style={{
                    padding: '10px 16px',
                    borderRadius: 8,
                    background: 'transparent',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-secondary)',
                    fontWeight: 600,
                    fontSize: 15,
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
                <button
                  onClick={handleAssign}
                  disabled={loading || !selectedAssessmentId || !toInvite.length}
                  style={{
                    padding: '10px 20px',
                    borderRadius: 8,
                    background: 'var(--accent-fill)',
                    border: 'none',
                    color: 'var(--on-accent)',
                    fontWeight: 600,
                    fontSize: 15,
                    cursor: 'pointer',
                  }}
                >
                  {loading ? 'Inviting...' : toInvite.length > 1 ? `Send ${toInvite.length} Invitations` : 'Send Invitation'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
