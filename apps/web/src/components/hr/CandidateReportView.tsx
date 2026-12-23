'use client';

import React, { useState } from 'react';
import {
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Clock,
  FileCode,
  Camera,
  Mic,
  Monitor,
  RotateCcw,
  ThumbsUp,
  ThumbsDown,
  ChevronLeft,
  Maximize2,
  Download,
  X,
  MessageSquare,
  Check,
  Eye,
} from 'lucide-react';
import { CandidateReport, MonitoringGapReason, ProctoringEvent, isMcq } from '@platform/shared';
import { McqAnswerReview } from './McqAnswerReview';

const GAP_LABELS: Record<MonitoringGapReason, string> = {
  NO_SIGNAL: 'no signal from the browser',
  CAMERA_OFF: 'camera off',
  MICROPHONE_OFF: 'microphone off',
  FACE_CHECK_OFF: 'face check not running',
  AWAY_FROM_EXAM: 'exam page not in front',
};

interface CandidateReportViewProps {
  report: CandidateReport;
  onBack: () => void;
  onUpdateDecision: (candidateId: string, decision: { status?: string; notes?: string }) => Promise<void>;
}

export const CandidateReportView: React.FC<CandidateReportViewProps> = ({
  report,
  onBack,
  onUpdateDecision,
}) => {
  const [selectedQuestionId, setSelectedQuestionId] = useState(
    report.assessment.questions[0]?.id || '',
  );
  const [activeTab, setActiveTab] = useState<'proctoring' | 'code' | 'evidence'>('proctoring');
  const [decisionNotes, setDecisionNotes] = useState(report.decision?.notes || '');
  const [decisionStatus, setDecisionStatus] = useState(report.decision?.status || 'PENDING');
  const [savingDecision, setSavingDecision] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [selectedEvidenceModal, setSelectedEvidenceModal] = useState<ProctoringEvent | null>(null);

  const isHighRisk = report.summary.integrityRisk === 'HIGH';
  const trustScore = report.summary.integrityScore;
  const { monitoring } = report.session.proctoringSession;
  const submissions = report.session.submissions || {};
  const currentSubmission = submissions[selectedQuestionId];
  const currentQuestion = report.assessment.questions.find((q) => q.id === selectedQuestionId);

  const deletedPictures = report.session.proctoringSession.events.filter((e) => e.evidenceDeletedAt).length;

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const handleDecisionSubmit = async (status: string) => {
    setSavingDecision(true);
    try {
      await onUpdateDecision(report.candidate.id, {
        status,
        notes: decisionNotes,
      });
      setDecisionStatus(status as any);
      showToast(`Hiring action saved: Candidate marked as ${status.replace(/_/g, ' ')}`);
    } catch (err) {
      showToast('Failed to save decision. Please try again.');
    } finally {
      setSavingDecision(false);
    }
  };

  const handleSaveNotes = async () => {
    setSavingDecision(true);
    try {
      await onUpdateDecision(report.candidate.id, {
        notes: decisionNotes,
      });
      showToast('Interview notes saved successfully');
    } catch (err) {
      showToast('Failed to save notes.');
    } finally {
      setSavingDecision(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Toast Notification */}
      {toastMessage && (
        <div
          style={{
            position: 'fixed',
            top: 20,
            right: 20,
            background: 'var(--bg-card)',
            border: '1px solid var(--accent-success)',
            color: 'var(--accent-success)',
            padding: '10px 16px',
            borderRadius: 'var(--radius-xs)',
            boxShadow: 'var(--card-shadow)',
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            fontSize: 13,
            fontWeight: 700,
          }}
        >
          <Check size={16} />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Top Bar: Back Link & Status */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <button
          onClick={onBack}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            background: 'transparent',
            border: 'none',
            color: 'var(--text-secondary)',
            fontSize: 13,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          <ChevronLeft size={16} /> Back to Pipeline
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Status:</span>
          <span
            style={{
              padding: '3px 8px',
              borderRadius: 'var(--radius-xs)',
              fontSize: 11,
              fontWeight: 800,
              fontFamily: 'monospace',
              textTransform: 'uppercase',
              background:
                decisionStatus === 'SHORTLISTED'
                  ? 'var(--tint-success)'
                  : decisionStatus === 'RE_EXAM_REQUESTED'
                  ? 'var(--tint-warning)'
                  : decisionStatus === 'REJECTED'
                  ? 'var(--tint-danger)'
                  : 'var(--bg-input)',
              color:
                decisionStatus === 'SHORTLISTED'
                  ? 'var(--text-success)'
                  : decisionStatus === 'RE_EXAM_REQUESTED'
                  ? 'var(--text-warning)'
                  : decisionStatus === 'REJECTED'
                  ? 'var(--text-danger)'
                  : 'var(--text-secondary)',
              border: `1px solid ${
                decisionStatus === 'SHORTLISTED'
                  ? 'var(--line-success)'
                  : decisionStatus === 'RE_EXAM_REQUESTED'
                  ? 'var(--line-warning)'
                  : decisionStatus === 'REJECTED'
                  ? 'var(--line-danger)'
                  : 'var(--border-color)'
              }`,
            }}
          >
            {decisionStatus}
          </span>
        </div>
      </div>

      {/* Candidate Profile Summary Card */}
      <div
        className="glass-panel"
        style={{
          padding: '18px 20px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 16,
          borderRadius: 'var(--radius-sm)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 'var(--radius-xs)',
              background: 'var(--bg-active)',
              border: '1px solid var(--border-color)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 16,
              fontWeight: 800,
              color: 'var(--text-primary)',
              boxShadow: 'var(--card-shadow)',
            }}
          >
            {report.candidate.name
              .split(' ')
              .map((n) => n[0])
              .join('')}
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <h1 style={{ fontSize: 18, fontWeight: 800, color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>
                {report.candidate.name}
              </h1>
              <code
                style={{
                  fontSize: 11,
                  padding: '2px 6px',
                  borderRadius: 'var(--radius-xs)',
                  background: 'var(--bg-input)',
                  border: '1px solid var(--border-color)',
                  color: 'var(--text-muted)',
                  fontFamily: 'monospace',
                }}
              >
                {report.assignment.secretCode}
              </code>
              {report.session.proctoringSession.endedByStrikes && (
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 800,
                    padding: '2px 6px',
                    borderRadius: 'var(--radius-xs)',
                    background: 'var(--tint-danger)',
                    border: '1px solid var(--accent-danger)',
                    color: 'var(--text-danger)',
                    fontFamily: 'monospace',
                  }}
                >
                  5-STRIKE TERMINATED
                </span>
              )}
            </div>
            <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
              {report.candidate.email} • {report.job && `${report.job.title} • `}{report.assessment.title}
            </p>
            <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
              {report.session.consent
                ? `Agreed to camera, microphone and pictures on ${new Date(report.session.consent.givenAt).toLocaleString()} (text of ${report.session.consent.version})`
                : 'No agreement to camera, microphone and pictures was saved'}
            </p>
          </div>
        </div>

        {/* KPIs */}
        <div style={{ display: 'flex', gap: 20, alignItems: 'center' }}>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
              Technical Score
            </div>
            <div
              style={{
                fontSize: 18,
                fontWeight: 800,
                color: report.summary.passed ? 'var(--accent-success)' : 'var(--accent-danger)',
                fontFamily: 'monospace',
              }}
            >
              {report.summary.finalScore} / {report.summary.maxScore}
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
              {report.summary.passed ? 'Passed Benchmark' : 'Below Passing'}
            </div>
          </div>

          <div style={{ height: 28, width: 1, background: 'var(--border-color)' }} />

          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
              Proctor Trust
            </div>
            <div
              style={{
                fontSize: 18,
                fontWeight: 800,
                color: isHighRisk ? 'var(--accent-danger)' : 'var(--accent-success)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 4,
                fontFamily: 'monospace',
              }}
            >
              {isHighRisk ? <AlertTriangle size={16} /> : <ShieldCheck size={16} />}
              {trustScore}%
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
              {isHighRisk ? 'Flagged Risk' : 'Verified Audio/Vision'}
            </div>
          </div>

          <div style={{ height: 28, width: 1, background: 'var(--border-color)' }} />

          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
              Time Spent
            </div>
            <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--text-primary)', fontFamily: 'monospace' }}>
              {report.summary.timeSpentMinutes} min
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
              of {report.assessment.durationMinutes}m allowed
            </div>
          </div>
        </div>
      </div>

      {/* Global Interactive Hiring Action Bar (ALWAYS Accessible & Clickable) */}
      <div
        className="glass-panel"
        style={{
          padding: '14px 18px',
          borderRadius: 'var(--radius-sm)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 14,
          background: 'var(--bg-input)',
          border: '1px solid var(--border-color)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 280 }}>
          <MessageSquare size={16} color="var(--accent-primary)" />
          <input
            type="text"
            placeholder="Add reviewer notes or hiring justification. They are not sent to the candidate."
            value={decisionNotes}
            onChange={(e) => setDecisionNotes(e.target.value)}
            style={{
              flex: 1,
              padding: '6px 10px',
              borderRadius: 'var(--radius-xs)',
              background: 'var(--bg-card)',
              border: '1px solid var(--border-color)',
              color: 'var(--text-primary)',
              fontSize: 12,
            }}
          />
          <button
            onClick={handleSaveNotes}
            disabled={savingDecision}
            className="sharp-button"
            style={{
              padding: '6px 10px',
              borderRadius: 'var(--radius-xs)',
              background: 'var(--bg-card)',
              border: '1px solid var(--border-color)',
              color: 'var(--text-secondary)',
              fontSize: 11,
              fontWeight: 600,
            }}
          >
            Save Note
          </button>
        </div>

        {/* 3 Clickable Hiring Action Buttons */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            onClick={() => handleDecisionSubmit('SHORTLISTED')}
            disabled={savingDecision}
            className="sharp-button"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '7px 14px',
              borderRadius: 'var(--radius-xs)',
              background: 'var(--success-fill)',
              color: '#fff',
              border: 'none',
              fontSize: 12,
              fontWeight: 700,
              boxShadow: decisionStatus === 'SHORTLISTED' ? 'var(--glow-green)' : 'none',
            }}
          >
            <ThumbsUp size={14} />
            <span>Shortlist Candidate</span>
          </button>

          <button
            onClick={() => handleDecisionSubmit('RE_EXAM_REQUESTED')}
            disabled={savingDecision}
            className="sharp-button"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '7px 14px',
              borderRadius: 'var(--radius-xs)',
              background: 'var(--bg-card)',
              border: '1px solid var(--accent-warning)',
              color: 'var(--text-warning)',
              fontSize: 12,
              fontWeight: 700,
            }}
          >
            <RotateCcw size={14} />
            <span>Request Re-Exam</span>
          </button>

          <button
            onClick={() => handleDecisionSubmit('REJECTED')}
            disabled={savingDecision}
            className="sharp-button"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '7px 14px',
              borderRadius: 'var(--radius-xs)',
              background: 'var(--bg-card)',
              border: '1px solid var(--accent-danger)',
              color: 'var(--text-danger)',
              fontSize: 12,
              fontWeight: 700,
            }}
          >
            <ThumbsDown size={14} />
            <span>Reject Candidate</span>
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div style={{ display: 'flex', gap: 6, borderBottom: '1px solid var(--border-color)', paddingBottom: 6 }}>
        <button
          onClick={() => setActiveTab('proctoring')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '7px 14px',
            borderRadius: 'var(--radius-xs)',
            border: 'none',
            fontSize: 12,
            fontWeight: 700,
            cursor: 'pointer',
            background: activeTab === 'proctoring' ? 'var(--bg-card)' : 'transparent',
            color: activeTab === 'proctoring' ? 'var(--accent-primary)' : 'var(--text-secondary)',
            boxShadow: activeTab === 'proctoring' ? '0 1px 3px rgba(0,0,0,0.3)' : 'none',
          }}
        >
          <ShieldCheck size={14} /> Proctoring Audit Log ({report.session.proctoringSession.events.length})
        </button>
        <button
          onClick={() => setActiveTab('code')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '7px 14px',
            borderRadius: 'var(--radius-xs)',
            border: 'none',
            fontSize: 12,
            fontWeight: 700,
            cursor: 'pointer',
            background: activeTab === 'code' ? 'var(--bg-card)' : 'transparent',
            color: activeTab === 'code' ? 'var(--accent-primary)' : 'var(--text-secondary)',
            boxShadow: activeTab === 'code' ? '0 1px 3px rgba(0,0,0,0.3)' : 'none',
          }}
        >
          <FileCode size={14} /> Answers ({Object.keys(submissions).length})
        </button>
        <button
          onClick={() => setActiveTab('evidence')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '7px 14px',
            borderRadius: 'var(--radius-xs)',
            border: 'none',
            fontSize: 12,
            fontWeight: 700,
            cursor: 'pointer',
            background: activeTab === 'evidence' ? 'var(--bg-card)' : 'transparent',
            color: activeTab === 'evidence' ? 'var(--accent-primary)' : 'var(--text-secondary)',
            boxShadow: activeTab === 'evidence' ? '0 1px 3px rgba(0,0,0,0.3)' : 'none',
          }}
        >
          <Camera size={14} /> Evidence Visual Snapshots ({report.session.proctoringSession.events.filter((e) => e.evidenceUrl).length})
        </button>
      </div>

      {/* Tab 1: AI Proctoring Audit */}
      {activeTab === 'proctoring' && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 320px', gap: 16 }}>
          {/* Incident Timeline */}
          <div className="glass-panel" style={{ padding: '20px', borderRadius: 'var(--radius-sm)' }}>
            <h3 style={{ fontSize: 14, fontWeight: 800, marginBottom: 4, color: 'var(--text-primary)' }}>
              Proctoring Telemetry Timeline
            </h3>
            <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 16 }}>
              Chronological log of focus events, computer vision alerts, and audio spikes.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {report.session.proctoringSession.events.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--accent-success)' }}>
                  <CheckCircle2 size={32} style={{ margin: '0 auto 8px' }} />
                  <p style={{ fontWeight: 700, fontSize: 14 }}>100% Clean Proctoring Audit</p>
                  <p style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    No tab switches, multiple faces, or background speech detected.
                  </p>
                </div>
              ) : (
                report.session.proctoringSession.events.map((evt, idx) => {
                  const isCrit = evt.severity === 'CRITICAL';
                  const isHigh = evt.severity === 'HIGH';
                  return (
                    <div
                      key={evt.id || idx}
                      style={{
                        padding: '10px 14px',
                        borderRadius: 'var(--radius-xs)',
                        background: 'var(--bg-input)',
                        border: `1px solid ${isCrit ? 'var(--line-danger)' : isHigh ? 'var(--line-warning)' : 'var(--border-color)'}`,
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                      }}
                    >
                      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                        <div
                          style={{
                            width: 28,
                            height: 28,
                            borderRadius: 'var(--radius-xs)',
                            background: 'var(--bg-card)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            color: isCrit ? 'var(--text-danger)' : isHigh ? 'var(--text-warning)' : 'var(--text-secondary)',
                            border: '1px solid var(--border-color)',
                          }}
                        >
                          {evt.type === 'TAB_SWITCH' || evt.type === 'WINDOW_BLUR' ? (
                            <Monitor size={14} />
                          ) : evt.type === 'VOICE_DETECTED' ? (
                            <Mic size={14} />
                          ) : (
                            <Camera size={14} />
                          )}
                        </div>

                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <strong style={{ fontSize: 13, color: 'var(--text-primary)' }}>{evt.type.replace(/_/g, ' ')}</strong>
                            <span
                              style={{
                                fontSize: 9,
                                fontWeight: 800,
                                padding: '1px 5px',
                                borderRadius: 'var(--radius-xs)',
                                textTransform: 'uppercase',
                                background: isCrit ? 'var(--tint-danger)' : isHigh ? 'var(--tint-warning)' : 'var(--bg-card)',
                                color: isCrit ? 'var(--text-danger)' : isHigh ? 'var(--text-warning)' : 'var(--text-muted)',
                                fontFamily: 'monospace',
                              }}
                            >
                              {evt.severity}
                            </span>
                          </div>
                          <p style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>
                            {evt.metadata?.message ? String(evt.metadata.message) : 'Incident telemetry recorded.'}
                          </p>
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        {evt.evidenceUrl && (
                          <button
                            onClick={() => setSelectedEvidenceModal(evt)}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 4,
                              padding: '4px 8px',
                              borderRadius: 'var(--radius-xs)',
                              background: 'var(--bg-card)',
                              border: '1px solid var(--border-color)',
                              color: 'var(--accent-primary)',
                              fontSize: 11,
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                          >
                            <Eye size={12} /> Frame
                          </button>
                        )}
                        <span style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                          {new Date(evt.occurredAt).toLocaleTimeString()}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Column: Violation Matrix */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="glass-panel" style={{ padding: '16px', borderRadius: 'var(--radius-sm)' }}>
              <h4 style={{ fontSize: 12, fontWeight: 800, color: 'var(--text-muted)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Time Monitored
              </h4>
              <strong style={{ fontSize: 20, color: monitoring.coveragePercent! < 90 ? 'var(--text-danger)' : 'var(--text-primary)' }}>
                {monitoring.coveragePercent}%
              </strong>
              {report.session.hardwareChecks?.phone && (
                <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 8 }}>
                  Taken on a phone. A phone hides more from proctoring than a laptop does.
                </p>
              )}
              {monitoring.gaps.length > 0 && (
                <ul style={{ fontSize: 12, color: 'var(--text-secondary)', paddingLeft: 16, marginTop: 8 }}>
                  {monitoring.gaps.map((gap) => (
                    <li key={gap.from}>
                      {new Date(gap.from).toLocaleTimeString()}: {GAP_LABELS[gap.reason]} for{' '}
                      {Math.max(1, Math.round((Date.parse(gap.to) - Date.parse(gap.from)) / 1000))} s
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="glass-panel" style={{ padding: '16px', borderRadius: 'var(--radius-sm)' }}>
              <h4 style={{ fontSize: 12, fontWeight: 800, color: 'var(--text-muted)', marginBottom: 12, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Violation Matrix
              </h4>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {[
                  { label: 'Tab Switches', count: report.session.proctoringSession.violationsCount.tabSwitches },
                  { label: 'Multiple Faces', count: report.session.proctoringSession.violationsCount.multipleFaces },
                  { label: 'No Face in Frame', count: report.session.proctoringSession.violationsCount.noFace },
                  { label: 'Audio / Speech Spikes', count: report.session.proctoringSession.violationsCount.audioAnomalies },
                  { label: 'Window Blurs', count: report.session.proctoringSession.violationsCount.windowBlurs },
                  { label: 'Fullscreen Exits', count: report.session.proctoringSession.violationsCount.fullscreenExits },
                  { label: 'Copy / Paste Attempts', count: report.session.proctoringSession.violationsCount.copyPastes },
                  { label: 'Camera / Mic Interruptions', count: report.session.proctoringSession.violationsCount.cameraInterruptions },
                  { label: 'Developer Tools Attempts', count: report.session.proctoringSession.violationsCount.devtoolsAttempts },
                ].map((item, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: 12,
                      padding: '4px 0',
                      borderBottom: '1px solid var(--border-subtle)',
                    }}
                  >
                    <span style={{ color: 'var(--text-secondary)' }}>{item.label}</span>
                    <strong style={{ color: item.count > 0 ? 'var(--text-danger)' : 'var(--text-muted)', fontFamily: 'monospace' }}>
                      {item.count}
                    </strong>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Code Submissions */}
      {activeTab === 'code' && (
        <div style={{ display: 'grid', gridTemplateColumns: '260px 1fr', gap: 16 }}>
          {/* Questions Selector */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {report.assessment.questions.map((q, idx) => {
              const isSelected = q.id === selectedQuestionId;
              const sub = submissions[q.id];
              return (
                <div
                  key={q.id}
                  onClick={() => setSelectedQuestionId(q.id)}
                  className="glass-panel"
                  style={{
                    padding: '12px 14px',
                    borderRadius: 'var(--radius-xs)',
                    cursor: 'pointer',
                    border: isSelected ? '1px solid var(--accent-primary)' : '1px solid var(--border-color)',
                    background: isSelected ? 'var(--bg-input)' : 'var(--bg-card)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 2 }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent-primary)', fontFamily: 'monospace' }}>
                      Q{idx + 1} • {isMcq(q) ? 'MCQ' : 'Coding'} • {q.difficulty}
                    </span>
                    <span style={{ fontSize: 11, fontWeight: 700, color: sub ? 'var(--accent-success)' : 'var(--text-muted)', fontFamily: 'monospace' }}>
                      {sub ? `${sub.score}/${q.marks} Pts` : 'No Answer'}
                    </span>
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>{q.title}</div>
                </div>
              );
            })}
          </div>

          {/* Code Viewer & Evaluator Output */}
          <div className="glass-panel" style={{ padding: '18px', borderRadius: 'var(--radius-sm)', display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-color)', paddingBottom: 10 }}>
              <div>
                <h3 style={{ fontSize: 15, fontWeight: 800, color: 'var(--text-primary)' }}>
                  {currentQuestion?.title}
                </h3>
                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  {currentSubmission?.language && <>Language: <strong>{currentSubmission.language}</strong> • </>}Status:{' '}
                  <strong style={{ color: currentSubmission?.status === 'ACCEPTED' ? 'var(--text-success)' : 'var(--text-danger)' }}>
                    {currentSubmission?.status || 'NOT_SUBMITTED'}
                  </strong>
                </span>
              </div>
              <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--accent-success)', fontFamily: 'monospace' }}>
                Score: {currentSubmission?.score || 0} / {currentQuestion?.marks || 0}
              </div>
            </div>

            {currentSubmission?.autoSubmitted && (
              <p style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                The candidate did not press Submit for this code. It was saved while they typed and graded when the exam ended.
              </p>
            )}
            {currentQuestion && isMcq(currentQuestion) ? (
              <McqAnswerReview question={currentQuestion} submission={currentSubmission} />
            ) : currentSubmission ? (
              <div>
                <pre
                  style={{
                    padding: 14,
                    borderRadius: 'var(--radius-xs)',
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)',
                    fontSize: 12,
                    lineHeight: 1.5,
                    overflowX: 'auto',
                    fontFamily: 'JetBrains Mono, monospace',
                  }}
                >
                  {currentSubmission.sourceCode}
                </pre>

                {currentSubmission.testCaseResults && currentSubmission.testCaseResults.length > 0 && (
                  <div style={{ marginTop: 12 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6, textTransform: 'uppercase' }}>
                      Test Case Suite Breakdown:
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {currentSubmission.testCaseResults.map((res, i) => (
                        <div
                          key={i}
                          style={{
                            padding: '6px 10px',
                            borderRadius: 'var(--radius-xs)',
                            background: 'var(--bg-input)',
                            border: '1px solid var(--border-color)',
                            display: 'flex',
                            justifyContent: 'space-between',
                            fontSize: 11,
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            {res.passed ? <CheckCircle2 size={13} color="var(--text-success)" /> : <XCircle size={13} color="var(--text-danger)" />}
                            <span style={{ color: 'var(--text-primary)' }}>Case #{i + 1} {res.hidden ? '(Hidden Evaluator)' : '(Public Sample)'}</span>
                          </div>
                          <div style={{ display: 'flex', gap: 12, fontFamily: 'monospace' }}>
                            <span style={{ color: 'var(--text-muted)' }}>Expected: <code>{res.expectedOutput}</code></span>
                            <span style={{ color: res.passed ? 'var(--text-success)' : 'var(--text-danger)' }}>Actual: <code>{res.actualOutput}</code></span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div style={{ textAlign: 'center', padding: '30px 0', color: 'var(--text-muted)' }}>
                Candidate did not submit code for this question.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 3: Evidence Visual Snapshots */}
      {activeTab === 'evidence' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="glass-panel" style={{ padding: '20px', borderRadius: 'var(--radius-sm)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <div>
                <h3 style={{ fontSize: 15, fontWeight: 800, color: 'var(--text-primary)' }}>
                  Camera Pictures
                </h3>
                <p style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  Taken by the candidate's browser when a proctoring event happened. The browser can be tampered with, so treat these as signals to review and not as proof. Each picture is deleted 1 day after it was taken.
                </p>
                {deletedPictures > 0 && (
                  <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 6 }}>
                    {deletedPictures === 1 ? '1 picture has' : `${deletedPictures} pictures have`} already been deleted. The events stay in the timeline.
                  </p>
                )}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 14 }}>
              {/* Event Evidence Frames */}
              {report.session.proctoringSession.events
                .filter((e) => e.evidenceUrl)
                .map((evt, idx) => (
                  <div
                    key={evt.id || idx}
                    style={{
                      borderRadius: 'var(--radius-xs)',
                      border: `1px solid ${evt.severity === 'CRITICAL' ? 'var(--line-danger)' : 'var(--border-color)'}`,
                      background: 'var(--bg-input)',
                      overflow: 'hidden',
                      cursor: 'pointer',
                    }}
                    onClick={() => setSelectedEvidenceModal(evt)}
                  >
                    <div
                      style={{
                        height: 180,
                        background: '#090d14',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        position: 'relative',
                      }}
                    >
                      {evt.evidenceUrl?.startsWith('data:image') ? (
                        <img
                          src={evt.evidenceUrl}
                          alt="Proctor evidence"
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        />
                      ) : (
                        <div style={{ color: '#f87171' }}>
                          <AlertTriangle size={32} />
                        </div>
                      )}
                      <span
                        style={{
                          position: 'absolute',
                          top: 8,
                          left: 8,
                          fontSize: 9,
                          fontWeight: 800,
                          padding: '2px 6px',
                          borderRadius: 'var(--radius-xs)',
                          background: 'rgba(0,0,0,0.85)',
                          color: evt.severity === 'CRITICAL' ? '#f87171' : '#fbbf24',
                          fontFamily: 'monospace',
                        }}
                      >
                        {evt.type.replace(/_/g, ' ')}
                      </span>
                      <button
                        style={{
                          position: 'absolute',
                          bottom: 8,
                          right: 8,
                          background: 'rgba(0,0,0,0.7)',
                          border: 'none',
                          color: 'var(--text-primary)',
                          padding: 4,
                          borderRadius: 'var(--radius-xs)',
                          cursor: 'pointer',
                        }}
                      >
                        <Maximize2 size={14} />
                      </button>
                    </div>

                    <div style={{ padding: 10 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong style={{ fontSize: 12, color: 'var(--text-primary)' }}>{evt.type.replace(/_/g, ' ')}</strong>
                        <span style={{ fontSize: 10, color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                          {new Date(evt.occurredAt).toLocaleTimeString()}
                        </span>
                      </div>
                      <p style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>
                        {evt.metadata?.message ? String(evt.metadata.message) : 'Telemetry visual captured.'}
                      </p>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* Enlarged Evidence Snapshot Modal */}
      {selectedEvidenceModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.85)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 200,
            padding: 20,
          }}
          onClick={() => setSelectedEvidenceModal(null)}
        >
          <div
            className="glass-panel"
            style={{
              maxWidth: 640,
              width: '100%',
              borderRadius: 'var(--radius-md)',
              padding: 20,
              background: 'var(--bg-card)',
              border: '1px solid var(--border-color)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <div>
                <h3 style={{ fontSize: 16, fontWeight: 800, color: 'var(--text-primary)' }}>
                  Camera picture • {selectedEvidenceModal.type.replace(/_/g, ' ')}
                </h3>
                <span style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                  Recorded at {new Date(selectedEvidenceModal.occurredAt).toLocaleString()}
                </span>
              </div>
              <button
                onClick={() => setSelectedEvidenceModal(null)}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
              >
                <X size={20} />
              </button>
            </div>

            <div style={{ borderRadius: 'var(--radius-xs)', overflow: 'hidden', background: '#000', marginBottom: 12 }}>
              {selectedEvidenceModal.evidenceUrl?.startsWith('data:image') ? (
                <img
                  src={selectedEvidenceModal.evidenceUrl}
                  alt="Full evidence frame"
                  style={{ width: '100%', height: 'auto', display: 'block' }}
                />
              ) : (
                <div style={{ padding: 40, textAlign: 'center', color: '#f87171' }}>
                  Telemetry frame metadata recorded without raw image stream.
                </div>
              )}
            </div>

            <div style={{ fontSize: 12, color: 'var(--text-secondary)', background: 'var(--bg-input)', padding: 10, borderRadius: 'var(--radius-xs)' }}>
              <strong>What happened:</strong> {String(selectedEvidenceModal.metadata?.message ?? 'None')}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
