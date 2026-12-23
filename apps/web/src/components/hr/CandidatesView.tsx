'use client';

import React, { useState } from 'react';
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
import { Candidate, Assessment, Job } from '@platform/shared';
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
  onAssignAssessment: (assessmentId: string, candidateIds: string[]) => Promise<void>;
  onSelectCandidateReport: (candidateId: string) => void;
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
  fontSize: 13,
  cursor: 'pointer',
};

export const CandidatesView: React.FC<CandidatesViewProps> = ({
  candidates,
  assessments,
  jobs,
  onCreateCandidate,
  onImportCandidates,
  onAssignAssessment,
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
  const [chosenAssessmentId, setChosenAssessmentId] = useState('');
  // The list can load after this view opens.
  const selectedAssessmentId = chosenAssessmentId || assessments[0]?.id || '';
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

  // A second invitation would cancel the first code, so only people without one can be ticked.
  const canInvite = (c: Candidate) => !c.assignment?.secretCode;
  const invitable = filteredCandidates.filter(canInvite);
  // Only what is on the screen counts, so that nobody hidden by a search is invited by surprise.
  const chosen = invitable.filter((c) => ticked.has(c.id));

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
    if (!inviting.length || !selectedAssessmentId) return;
    setLoading(true);
    setInviteError(null);
    try {
      await onAssignAssessment(selectedAssessmentId, inviting.map((c) => c.id));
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
          <h1 style={{ fontSize: 24, fontWeight: 800 }}>Candidate Pipeline & Exam Invitations</h1>
          <p style={{ fontSize: 14, color: 'var(--text-secondary)' }}>
            Track applicant lifecycle, issue tamper-proof secret exam codes, and inspect results.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 12 }}>
          <button onClick={() => setShowImportModal(true)} style={secondaryButton}>
            <Upload size={16} /> Add Many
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
              fontSize: 13,
              cursor: 'pointer',
              boxShadow: 'var(--card-shadow)',
            }}
          >
            <Plus size={16} /> Add Candidate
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
            placeholder="Search by name, email, role, or secret code..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{
              width: '100%',
              background: 'transparent',
              border: 'none',
              color: 'var(--text-primary)',
              fontSize: 14,
              outline: 'none',
            }}
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Filter size={15} color="var(--text-muted)" />
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Status:</span>
          {['ALL', 'INVITED', 'IN_PROGRESS', 'COMPLETED', 'ELIGIBLE'].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              style={{
                padding: '5px 10px',
                borderRadius: 6,
                fontSize: 12,
                fontWeight: 600,
                border: 'none',
                cursor: 'pointer',
                background: statusFilter === st ? 'var(--accent-fill)' : 'var(--surface-subtle)',
                color: statusFilter === st ? 'var(--on-accent)' : 'var(--text-secondary)',
              }}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Inviting many at once */}
      {invitable.length > 0 && (
        <div className="glass-panel" style={{ padding: '12px 20px', display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
            {chosen.length ? `${chosen.length} of ${invitable.length} ticked` : `${invitable.length} not invited yet`}
          </span>
          {invitable.length > FIRST_BATCH && (
            <button onClick={() => setTicked(new Set(invitable.slice(0, FIRST_BATCH).map((c) => c.id)))} style={secondaryButton}>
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

      {/* Candidate Table */}
      <div className="glass-panel" style={{ overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
          <thead>
            <tr
              style={{
                borderBottom: '1px solid var(--border-color)',
                background: 'var(--surface-subtle)',
                fontSize: 12,
                color: 'var(--text-muted)',
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
              }}
            >
              <th style={{ padding: '14px 0 14px 20px', width: 36 }}>
                <input
                  type="checkbox"
                  aria-label="Tick everyone shown who is not invited yet"
                  disabled={!invitable.length}
                  checked={invitable.length > 0 && chosen.length === invitable.length}
                  onChange={(e) => setTicked(new Set(e.target.checked ? invitable.map((c) => c.id) : []))}
                />
              </th>
              <th style={{ padding: '14px 20px' }}>Candidate</th>
              <th style={{ padding: '14px 16px' }}>Target Role</th>
              <th style={{ padding: '14px 16px' }}>Lifecycle Status</th>
              <th style={{ padding: '14px 16px' }}>Secret Exam Code</th>
              <th style={{ padding: '14px 16px' }}>Exam Result</th>
              <th style={{ padding: '14px 16px' }}>AI Proctoring</th>
              <th style={{ padding: '14px 20px', textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredCandidates.map((cand) => {
              const assignment = cand.assignment;
              const hasCode = Boolean(assignment?.secretCode);
              const isCompleted = cand.status === 'COMPLETED';
              const isInProgress = cand.status === 'IN_PROGRESS';
              const trustScore = assignment?.integrityScore ?? 100;
              const isHighRisk = trustScore < 70;

              return (
                <tr
                  key={cand.id}
                  style={{
                    borderBottom: '1px solid var(--border-color)',
                    fontSize: 13,
                    transition: 'background 0.15s',
                  }}
                >
                  <td style={{ padding: '16px 0 16px 20px' }}>
                    {canInvite(cand) && (
                      <input
                        type="checkbox"
                        aria-label={`Tick ${cand.name}`}
                        checked={ticked.has(cand.id)}
                        onChange={() => toggle(cand.id)}
                      />
                    )}
                  </td>

                  {/* Candidate */}
                  <td style={{ padding: '16px 20px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <div
                        style={{
                          width: 36,
                          height: 36,
                          borderRadius: '50%',
                          background: 'linear-gradient(135deg, #4f46e5, #0369a1)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontWeight: 700,
                          fontSize: 13,
                          color: '#fff',
                        }}
                      >
                        {cand.name
                          .split(' ')
                          .map((n) => n[0])
                          .join('')}
                      </div>
                      <div>
                        <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{cand.name}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{cand.email}</div>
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
                        fontSize: 11,
                        fontWeight: 700,
                        textTransform: 'uppercase',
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
                      {cand.status}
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
                            fontSize: 12,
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
                      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Not assigned</span>
                    )}
                  </td>

                  {/* Exam Result */}
                  <td style={{ padding: '16px 16px' }}>
                    {isCompleted ? (
                      <div>
                        <div style={{ fontWeight: 700, color: 'var(--text-success)', fontSize: 14 }}>
                          {assignment?.totalScore ?? 0} points
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>See report</div>
                      </div>
                    ) : isInProgress ? (
                      <div style={{ color: 'var(--text-info)', fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}>
                        <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--text-info)' }} />
                        Testing in progress
                      </div>
                    ) : (
                      <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>—</span>
                    )}
                  </td>

                  {/* AI Proctoring */}
                  <td style={{ padding: '16px 16px' }}>
                    {isCompleted ? (
                      <div
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          padding: '3px 8px',
                          borderRadius: 6,
                          fontSize: 11,
                          fontWeight: 700,
                          background: isHighRisk ? 'var(--tint-danger)' : 'var(--tint-success)',
                          color: isHighRisk ? 'var(--text-danger)' : 'var(--text-success)',
                          border: `1px solid ${isHighRisk ? 'var(--line-danger)' : 'var(--line-success)'}`,
                        }}
                      >
                        {isHighRisk ? <AlertTriangle size={12} /> : <ShieldCheck size={12} />}
                        {trustScore}% Trust
                      </div>
                    ) : (
                      <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>—</span>
                    )}
                  </td>

                  {/* Actions */}
                  <td style={{ padding: '16px 20px', textAlign: 'right' }}>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                      {isCompleted ? (
                        <button
                          onClick={() => onSelectCandidateReport(cand.id)}
                          style={{
                            padding: '6px 12px',
                            borderRadius: 6,
                            background: 'var(--tint-indigo)',
                            border: '1px solid var(--line-indigo)',
                            color: 'var(--text-indigo)',
                            fontSize: 12,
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
                        <button
                          onClick={() => onLaunchExamCode(assignment!.secretCode)}
                          style={{
                            padding: '6px 12px',
                            borderRadius: 6,
                            background: 'var(--accent-fill)',
                            border: 'none',
                            color: 'var(--on-accent)',
                            fontSize: 12,
                            fontWeight: 600,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 4,
                          }}
                        >
                          <Play size={12} />
                          Open Exam
                        </button>
                      ) : (
                        <button
                          onClick={() => openInvite([cand])}
                          style={{
                            padding: '6px 12px',
                            borderRadius: 6,
                            background: 'var(--tint-indigo)',
                            border: '1px solid var(--line-indigo)',
                            color: 'var(--text-indigo)',
                            fontSize: 12,
                            fontWeight: 600,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 4,
                          }}
                        >
                          <Send size={12} />
                          Assign Code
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
            <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 6 }}>Add Candidate to Pipeline</h2>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 20 }}>
              Add applicant details to trigger eligibility screening and coding assessment.
            </p>

            <form onSubmit={handleCreate} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>Full Name</label>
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
                    fontSize: 13,
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>Email Address</label>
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
                    fontSize: 13,
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>Phone (Optional)</label>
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
                    fontSize: 13,
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>Target Job Role</label>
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
                    fontSize: 13,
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
                    fontSize: 13,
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
                    fontSize: 13,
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
            <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 6 }}>Assign Assessment & Generate Secret Code</h2>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 20 }}>
              Invite <strong>{inviting.length === 1 ? inviting[0].name : `${inviting.length} candidates`}</strong>. Each person gets
              their own secret code, which works for 7 days.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>Choose Assessment</label>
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
                    fontSize: 13,
                  }}
                >
                  {assessments.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.title} ({a.durationMinutes} mins • {a.questions.length} questions)
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ padding: 14, background: 'var(--tint-indigo)', borderRadius: 8, border: '1px solid var(--line-indigo)' }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-indigo)', marginBottom: 4 }}>
                  ✉️ Automated Dispatch Notification
                </div>
                <p style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  {inviting.length === 1 ? 'The candidate gets' : 'Each candidate gets'} an email with the secret exam code and instructions. The audit log shows whether it was sent. You can also copy the code from the candidate list.
                </p>
                {inviting.length > FREE_EMAILS_PER_DAY && (
                  <p role="alert" style={{ fontSize: 12, color: 'var(--text-warning)', marginTop: 8 }}>
                    Resend&apos;s free plan sends {FREE_EMAILS_PER_DAY} emails a day. With that plan, invite {FIRST_BATCH} today and the others on the next days.
                  </p>
                )}
              </div>

              {!assessments.length && (
                <p role="alert" style={{ fontSize: 13, color: 'var(--text-danger)' }}>Create an assessment first.</p>
              )}
              {inviteError && <p role="alert" style={{ fontSize: 13, color: 'var(--text-danger)' }}>{inviteError}</p>}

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
                    fontSize: 13,
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
                <button
                  onClick={handleAssign}
                  disabled={loading || !selectedAssessmentId}
                  style={{
                    padding: '10px 20px',
                    borderRadius: 8,
                    background: 'var(--accent-fill)',
                    border: 'none',
                    color: 'var(--on-accent)',
                    fontWeight: 600,
                    fontSize: 13,
                    cursor: 'pointer',
                  }}
                >
                  {loading ? 'Inviting...' : inviting.length === 1 ? 'Send Invitation' : `Send ${inviting.length} Invitations`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
