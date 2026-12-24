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
import { ApiError } from '../../lib/api';
import { inWords } from '../../lib/words';
import { CandidateReport, CODE_LANGUAGES, CodeLanguage, MonitoringGapReason, ProctoringEvent, isMcq, isWritten, ProctoringEventType, Submission } from '@platform/shared';
import { McqAnswerReview } from './McqAnswerReview';
import { TYPE_LABELS } from './studioForm';
import { WrittenAnswerReview } from './WrittenAnswerReview';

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
  onMark: (candidateId: string, questionId: string, score: number) => Promise<CandidateReport>;
}

const EVENT_LABELS: Partial<Record<ProctoringEventType, string>> = {
  NO_FACE: 'No face',
  MULTIPLE_FACES: 'More than one face',
  CAMERA_DISABLED: 'Camera or microphone off',
  VOICE_DETECTED: 'Speech',
  TAB_SWITCH: 'Left the exam tab',
  WINDOW_BLUR: 'Moved to another window',
  FULLSCREEN_EXIT: 'Left full screen',
  COPY_PASTE_ATTEMPT: 'Copy or paste',
  DEVTOOLS_ATTEMPT: 'Developer tools',
};

const needsMarks = (submission: Submission | undefined) => submission?.writtenAnswer !== undefined && !submission.markedBy;

export const CandidateReportView: React.FC<CandidateReportViewProps> = ({
  report,
  onBack,
  onUpdateDecision,
  onMark,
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

  // Only the code of the latest invitation works.
  const { status: stage, assignment: latest } = report.candidate;
  const waitingFor = stage === 'INVITED' && latest && latest.id !== report.assignment.id ? latest.assessmentTitle : undefined;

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
      showToast(err instanceof ApiError ? err.message : 'Failed to save decision. Please try again.');
    } finally {
      setSavingDecision(false);
    }
  };

  const handleMark = async (questionId: string, score: number) => {
    const { decision } = await onMark(report.candidate.id, questionId, score);
    setDecisionStatus(decision?.status ?? 'PENDING');
    // Notes that are being typed stay.
    if (decisionNotes === (report.decision?.notes ?? '')) setDecisionNotes(decision?.notes ?? '');
    showToast('Marks saved');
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
            fontSize: 15,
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
            fontSize: 15,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          <ChevronLeft size={16} /> Back to candidates
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 14, color: 'var(--text-muted)' }}>Status:</span>
          <span
            style={{
              padding: '3px 8px',
              borderRadius: 'var(--radius-xs)',
              fontSize: 13,
              fontWeight: 700,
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
            {decisionStatus === 'RE_EXAM_REQUESTED' ? 'Asked to retake' : inWords(decisionStatus)}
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
              fontSize: 18,
              fontWeight: 700,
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
              <h1 style={{ fontSize: 20, fontWeight: 700, color: 'var(--text-primary)' }}>
                {report.candidate.name}
              </h1>
              <code
                style={{
                  fontSize: 13,
                  padding: '2px 6px',
                  borderRadius: 'var(--radius-xs)',
                  background: 'var(--bg-input)',
                  border: '1px solid var(--border-color)',
                  color: 'var(--text-muted)',
                }}
              >
                {report.assignment.secretCode}
              </code>
              {report.session.endedByStaff && (
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    padding: '2px 6px',
                    borderRadius: 'var(--radius-xs)',
                    background: 'var(--tint-warning)',
                    border: '1px solid var(--line-warning)',
                    color: 'var(--text-warning)',
                  }}
                >
                  Stopped by your team
                </span>
              )}
              {report.session.proctoringSession.endedByStrikes && (
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    padding: '2px 6px',
                    borderRadius: 'var(--radius-xs)',
                    background: 'var(--tint-danger)',
                    border: '1px solid var(--accent-danger)',
                    color: 'var(--text-danger)',
                  }}
                >
                  Ended after 5 warnings
                </span>
              )}
            </div>
            <p style={{ fontSize: 14, color: 'var(--text-secondary)', marginTop: 2 }}>
              {report.candidate.email} • {report.job && `${report.job.title} • `}{report.assessment.title}
            </p>
            <p style={{ fontSize: 14, color: 'var(--text-muted)', marginTop: 2 }}>
              {report.session.consent
                ? `Agreed to camera, microphone and pictures on ${new Date(report.session.consent.givenAt).toLocaleString()} (text of ${report.session.consent.version})`
                : 'No agreement to camera, microphone and pictures was saved'}
            </p>
          </div>
        </div>

        {/* KPIs */}
        <div style={{ display: 'flex', gap: 20, alignItems: 'center' }}>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 700 }}>
              Score
            </div>
            <div
              style={{
                fontSize: 20,
                fontWeight: 700,
                color: report.summary.toMark ? 'var(--text-warning)' : report.summary.passed ? 'var(--accent-success)' : 'var(--accent-danger)',
              }}
            >
              {report.summary.finalScore} / {report.summary.maxScore}
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
              {report.summary.toMark ? `So far, ${report.summary.toMark} to mark` : report.summary.passed ? 'Passed' : 'Did not pass'}
            </div>
          </div>

          <div style={{ height: 28, width: 1, background: 'var(--border-color)' }} />

          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 700 }}>
              Trust
            </div>
            <div
              style={{
                fontSize: 20,
                fontWeight: 700,
                color: isHighRisk ? 'var(--accent-danger)' : 'var(--accent-success)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 4,
              }}
            >
              {isHighRisk ? <AlertTriangle size={16} /> : <ShieldCheck size={16} />}
              {trustScore}%
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
              {isHighRisk ? 'Please check' : 'Nothing unusual'}
            </div>
          </div>

          <div style={{ height: 28, width: 1, background: 'var(--border-color)' }} />

          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 700 }}>
              Time taken
            </div>
            <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--text-primary)' }}>
              {report.summary.timeSpentMinutes} min
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
              of {report.assessment.durationMinutes} min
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
              fontSize: 14,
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
              fontSize: 13,
              fontWeight: 600,
            }}
          >
            Save note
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
              fontSize: 14,
              fontWeight: 700,
              boxShadow: decisionStatus === 'SHORTLISTED' ? 'var(--glow-green)' : 'none',
            }}
          >
            <ThumbsUp size={14} />
            <span>Shortlist</span>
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
              fontSize: 14,
              fontWeight: 700,
            }}
          >
            <RotateCcw size={14} />
            <span>Ask to retake</span>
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
              fontSize: 14,
              fontWeight: 700,
            }}
          >
            <ThumbsDown size={14} />
            <span>Reject</span>
          </button>
        </div>
        {waitingFor && (
          <p style={{ width: '100%', margin: 0, fontSize: 14, color: 'var(--text-warning)' }}>
            {report.candidate.name} has a code for {waitingFor} and has not started it. Ask to retake replaces that code.
          </p>
        )}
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
            fontSize: 14,
            fontWeight: 700,
            cursor: 'pointer',
            background: activeTab === 'proctoring' ? 'var(--bg-card)' : 'transparent',
            color: activeTab === 'proctoring' ? 'var(--accent-primary)' : 'var(--text-secondary)',
                      }}
        >
          <ShieldCheck size={14} /> Timeline ({report.session.proctoringSession.events.length})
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
            fontSize: 14,
            fontWeight: 700,
            cursor: 'pointer',
            background: activeTab === 'code' ? 'var(--bg-card)' : 'transparent',
            color: activeTab === 'code' ? 'var(--accent-primary)' : 'var(--text-secondary)',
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
            fontSize: 14,
            fontWeight: 700,
            cursor: 'pointer',
            background: activeTab === 'evidence' ? 'var(--bg-card)' : 'transparent',
            color: activeTab === 'evidence' ? 'var(--accent-primary)' : 'var(--text-secondary)',
                      }}
        >
          <Camera size={14} /> Pictures ({report.session.proctoringSession.events.filter((e) => e.evidenceUrl).length})
        </button>
      </div>

      {/* Tab 1: AI Proctoring Audit */}
      {activeTab === 'proctoring' && (
        <div className="side-by-side" style={{ gridTemplateColumns: 'minmax(0, 1fr) 320px' }}>
          {/* Incident Timeline */}
          <div className="glass-panel" style={{ padding: '20px', borderRadius: 'var(--radius-sm)' }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 4, color: 'var(--text-primary)' }}>
              Timeline
            </h3>
            <p style={{ fontSize: 14, color: 'var(--text-secondary)', marginBottom: 16 }}>
              Each time the candidate left the page, or the camera or microphone noticed something.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {report.session.proctoringSession.events.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--accent-success)' }}>
                  <CheckCircle2 size={32} style={{ margin: '0 auto 8px' }} />
                  <p style={{ fontWeight: 700, fontSize: 15 }}>Nothing unusual</p>
                  <p style={{ fontSize: 14, color: 'var(--text-secondary)' }}>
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
                            <strong style={{ fontSize: 15, color: 'var(--text-primary)' }}>{EVENT_LABELS[evt.type] ?? inWords(evt.type)}</strong>
                            <span
                              style={{
                                fontSize: 12,
                                fontWeight: 700,
                                padding: '1px 5px',
                                borderRadius: 'var(--radius-xs)',
                                background: isCrit ? 'var(--tint-danger)' : isHigh ? 'var(--tint-warning)' : 'var(--bg-card)',
                                color: isCrit ? 'var(--text-danger)' : isHigh ? 'var(--text-warning)' : 'var(--text-muted)',
                              }}
                            >
                              {inWords(evt.severity)}
                            </span>
                          </div>
                          <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>
                            {evt.metadata?.message ? String(evt.metadata.message) : 'Noticed during the exam.'}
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
                              fontSize: 13,
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                          >
                            <Eye size={12} /> Frame
                          </button>
                        )}
                        <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                          {new Date(evt.occurredAt).toLocaleTimeString()}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Column: How often */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="glass-panel" style={{ padding: '16px', borderRadius: 'var(--radius-sm)' }}>
              <h4 style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 8 }}>
                Time watched
              </h4>
              <strong style={{ fontSize: 20, color: monitoring.coveragePercent! < 90 ? 'var(--text-danger)' : 'var(--text-primary)' }}>
                {monitoring.coveragePercent}%
              </strong>
              {report.session.hardwareChecks?.phone && (
                <p style={{ fontSize: 14, color: 'var(--text-secondary)', marginTop: 8 }}>
                  Taken on a phone. A phone hides more from proctoring than a laptop does.
                </p>
              )}
              {monitoring.gaps.length > 0 && (
                <ul style={{ fontSize: 14, color: 'var(--text-secondary)', paddingLeft: 16, marginTop: 8 }}>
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
              <h4 style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 12 }}>
                How often
              </h4>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {[
                  { label: 'Left the exam tab', count: report.session.proctoringSession.violationsCount.tabSwitches },
                  { label: 'More than one face', count: report.session.proctoringSession.violationsCount.multipleFaces },
                  { label: 'No face', count: report.session.proctoringSession.violationsCount.noFace },
                  { label: 'Speech', count: report.session.proctoringSession.violationsCount.audioAnomalies },
                  { label: 'Moved to another window', count: report.session.proctoringSession.violationsCount.windowBlurs },
                  { label: 'Left full screen', count: report.session.proctoringSession.violationsCount.fullscreenExits },
                  { label: 'Copy or paste', count: report.session.proctoringSession.violationsCount.copyPastes },
                  { label: 'Camera or microphone off', count: report.session.proctoringSession.violationsCount.cameraInterruptions },
                  { label: 'Developer tools', count: report.session.proctoringSession.violationsCount.devtoolsAttempts },
                ].map((item, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: 14,
                      padding: '4px 0',
                      borderBottom: '1px solid var(--border-subtle)',
                    }}
                  >
                    <span style={{ color: 'var(--text-secondary)' }}>{item.label}</span>
                    <strong style={{ color: item.count > 0 ? 'var(--text-danger)' : 'var(--text-muted)' }}>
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
        <div className="side-by-side" style={{ gridTemplateColumns: '260px minmax(0, 1fr)' }}>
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
                    <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--accent-primary)' }}>
                      Q{idx + 1}, {TYPE_LABELS[q.type ?? 'CODING']}, {q.difficulty.toLowerCase()}
                    </span>
                    <span style={{ fontSize: 13, fontWeight: 700, color: needsMarks(sub) ? 'var(--text-warning)' : sub ? 'var(--accent-success)' : 'var(--text-muted)' }}>
                      {needsMarks(sub) ? `To mark, of ${q.marks}` : sub ? `${sub.score}/${q.marks} marks` : 'No answer'}
                    </span>
                  </div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>{q.title}</div>
                </div>
              );
            })}
          </div>

          {/* Code Viewer & Evaluator Output */}
          <div className="glass-panel" style={{ padding: '18px', borderRadius: 'var(--radius-sm)', display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-color)', paddingBottom: 10 }}>
              <div>
                <h3 style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                  {currentQuestion?.title}
                </h3>
                <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                  {currentSubmission?.language && <>Language: <strong>{CODE_LANGUAGES[currentSubmission.language as CodeLanguage] ?? currentSubmission.language}</strong> • </>}Status:{' '}
                  <strong style={{ color: needsMarks(currentSubmission) ? 'var(--text-warning)' : currentSubmission?.status === 'ACCEPTED' || currentSubmission?.markedBy ? 'var(--text-success)' : 'var(--text-danger)' }}>
                    {currentSubmission?.writtenAnswer !== undefined
                      ? currentSubmission.markedBy ? 'Marked' : 'Needs marks'
                      : inWords(currentSubmission?.status || 'NOT_SUBMITTED')}
                  </strong>
                </span>
              </div>
              <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>
                Score: {currentSubmission?.score || 0} / {currentQuestion?.marks || 0}
              </div>
            </div>

            {currentSubmission?.autoSubmitted && (
              <p style={{ fontSize: 14, color: 'var(--text-secondary)' }}>
                The candidate did not press Submit for this code. It was saved while they typed and graded when the exam ended.
              </p>
            )}
            {currentQuestion && isMcq(currentQuestion) ? (
              <McqAnswerReview question={currentQuestion} submission={currentSubmission} />
            ) : currentQuestion && isWritten(currentQuestion) ? (
              <WrittenAnswerReview
                key={currentQuestion.id}
                question={currentQuestion}
                submission={currentSubmission}
                onMark={(score) => handleMark(currentQuestion.id, score)}
              />
            ) : currentSubmission ? (
              <div>
                <pre
                  style={{
                    padding: 14,
                    borderRadius: 'var(--radius-xs)',
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)',
                    fontSize: 14,
                    lineHeight: 1.5,
                    overflowX: 'auto',
                    fontFamily: 'JetBrains Mono, monospace',
                  }}
                >
                  {currentSubmission.sourceCode}
                </pre>

                {currentSubmission.testCaseResults && currentSubmission.testCaseResults.length > 0 && (
                  <div style={{ marginTop: 12 }}>
                    <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6 }}>
                      Test cases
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
                            fontSize: 13,
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            {res.passed ? <CheckCircle2 size={13} color="var(--text-success)" /> : <XCircle size={13} color="var(--text-danger)" />}
                            <span style={{ color: 'var(--text-primary)' }}>Case #{i + 1} {res.hidden ? '(hidden)' : ''}</span>
                          </div>
                          <div style={{ display: 'flex', gap: 12 }}>
                            <span style={{ color: 'var(--text-muted)' }}>Expected: <code>{res.expectedOutput}</code></span>
                            <span style={{ color: res.passed ? 'var(--text-success)' : 'var(--text-danger)' }}>Actual: <code style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{res.actualOutput}</code></span>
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
                <h3 style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                  Pictures
                </h3>
                <p style={{ fontSize: 14, color: 'var(--text-secondary)' }}>
                  Taken by the candidate's browser when a proctoring event happened. The browser can be tampered with, so treat these as signals to review and not as proof. Each picture is deleted 1 day after it was taken.
                </p>
                {deletedPictures > 0 && (
                  <p style={{ fontSize: 14, color: 'var(--text-secondary)', marginTop: 6 }}>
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
                          fontSize: 12,
                          fontWeight: 700,
                          padding: '2px 6px',
                          borderRadius: 'var(--radius-xs)',
                          background: 'rgba(0,0,0,0.85)',
                          color: evt.severity === 'CRITICAL' ? '#f87171' : '#fbbf24',
                        }}
                      >
                        {EVENT_LABELS[evt.type] ?? inWords(evt.type)}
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
                        <strong style={{ fontSize: 14, color: 'var(--text-primary)' }}>{EVENT_LABELS[evt.type] ?? inWords(evt.type)}</strong>
                        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          {new Date(evt.occurredAt).toLocaleTimeString()}
                        </span>
                      </div>
                      <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>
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
                <h3 style={{ fontSize: 18, fontWeight: 700, color: 'var(--text-primary)' }}>
                  Camera picture • {selectedEvidenceModal.type.replace(/_/g, ' ')}
                </h3>
                <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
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

            <div style={{ fontSize: 14, color: 'var(--text-secondary)', background: 'var(--bg-input)', padding: 10, borderRadius: 'var(--radius-xs)' }}>
              <strong>What happened:</strong> {String(selectedEvidenceModal.metadata?.message ?? 'None')}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
