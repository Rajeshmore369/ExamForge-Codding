'use client';

import React, { useEffect } from 'react';
import { CheckCircle2, ShieldCheck, ArrowRight, VideoOff, ShieldAlert } from 'lucide-react';
import { ExamSession } from '@platform/shared';
import { stopAllProctoringStreams } from '../../lib/proctoringEngine';

interface ExamSubmittedViewProps {
  session: ExamSession;
  onViewReportAsHr?: (candidateId: string) => void;
  onReturnToPortal: () => void;
}

export const ExamSubmittedView: React.FC<ExamSubmittedViewProps> = ({
  session,
  onViewReportAsHr,
  onReturnToPortal,
}) => {
  // Ensure all camera, microphone, and audio resources are 100% stopped and freed
  useEffect(() => {
    stopAllProctoringStreams();
  }, []);

  const { strikes, endedByStrikes: isAutoTerminated } = session.proctoringSession;
  const grading = session.state === 'EVALUATING';
  const toMark = Object.values(session.submissions).some((s) => s.writtenAnswer !== undefined);
  const { trustScore } = session.proctoringSession;

  return (
    <div
      style={{
        minHeight: '80vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px 16px',
      }}
    >
      <div
        className="glass-panel"
        style={{
          width: '100%',
          maxWidth: 520,
          padding: '36px 28px',
          textAlign: 'center',
          background: 'var(--bg-card)',
          border: `1px solid ${isAutoTerminated ? 'var(--accent-danger)' : 'var(--border-color)'}`,
          borderRadius: 12,
        }}
      >
        <div
          style={{
            width: 52,
            height: 52,
            borderRadius: 10,
            background: isAutoTerminated ? 'var(--bg-input)' : 'var(--bg-input)',
            border: `1px solid ${isAutoTerminated ? 'var(--accent-danger)' : 'var(--accent-success)'}`,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: 16,
          }}
        >
          {isAutoTerminated ? <ShieldAlert size={28} color="var(--text-danger)" /> : <CheckCircle2 size={28} color="var(--text-success)" />}
        </div>

        <h1 style={{ fontSize: 26, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 6 }}>
          {session.endedByStaff ? 'Your exam was stopped' : isAutoTerminated ? 'Your exam has ended' : 'Your exam is submitted'}
        </h1>

        <p style={{ fontSize: 15, color: 'var(--text-secondary)', marginBottom: 18, lineHeight: 1.5 }}>
          Thank you, <strong style={{ color: 'var(--text-primary)' }}>{session.candidateName}</strong>.{' '}
          {session.endedByStaff
            ? 'The hiring team stopped this exam. The answers you had saved until then have been sent to them.'
            : 'Your answers have been sent to the hiring team.'}
        </p>

        {/* Hardware Status Pill */}
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '4px 12px',
            borderRadius: 6,
            background: 'var(--bg-input)',
            border: '1px solid var(--border-color)',
            color: 'var(--text-success)',
            fontSize: 13,
            fontWeight: 500,
            marginBottom: 20,
          }}
        >
          <VideoOff size={13} /> Your camera and microphone are off
        </div>

        {/* Results Card */}
        <div
          style={{
            padding: 16,
            borderRadius: 8,
            background: 'var(--bg-input)',
            border: '1px solid var(--border-color)',
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 12,
            marginBottom: 24,
            textAlign: 'left',
          }}
        >
          <div>
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Score</div>
            <div style={{ fontSize: 26, fontWeight: 700, color: 'var(--text-success)', marginTop: 2 }}>
              {grading || toMark ? 'Pending' : `${session.totalScore ?? 0} / ${session.maxScore ?? 100}`}
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>{grading ? 'Your answers are still being graded' : toMark ? 'The hiring team marks your written answers' : 'Multiple choice and coding'}</div>
          </div>

          <div>
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              {isAutoTerminated ? 'Warnings' : 'Trust'}
            </div>
            <div
              style={{
                fontSize: 26,
                fontWeight: 700,
                color: isAutoTerminated ? 'var(--text-danger)' : 'var(--text-info)',
                marginTop: 2,
                display: 'flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              {isAutoTerminated ? strikes : `${trustScore}%`}
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              {isAutoTerminated ? 'The exam ends after 5' : 'From the camera and browser checks'}
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {onViewReportAsHr && <button
            onClick={() => onViewReportAsHr(session.candidateId)}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              padding: '10px 16px',
              borderRadius: 6,
              background: 'var(--accent-fill)',
              color: 'var(--on-accent)',
              border: 'none',
              fontWeight: 600,
              fontSize: 15,
              cursor: 'pointer',
            }}
          >
            Open the report <ArrowRight size={14} />
          </button>}

          <button
            onClick={onReturnToPortal}
            style={{
              padding: '8px 14px',
              borderRadius: 6,
              background: 'transparent',
              border: '1px solid var(--border-color)',
              color: 'var(--text-secondary)',
              fontWeight: 500,
              fontSize: 14,
              cursor: 'pointer',
            }}
          >
            Back to the start
          </button>
        </div>
      </div>
    </div>
  );
};
