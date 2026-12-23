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
          background: '#131926',
          border: `1px solid ${isAutoTerminated ? '#ef4444' : '#1e293b'}`,
          borderRadius: 12,
        }}
      >
        <div
          style={{
            width: 52,
            height: 52,
            borderRadius: 10,
            background: isAutoTerminated ? '#1c1917' : '#0e1726',
            border: `1px solid ${isAutoTerminated ? '#ef4444' : '#10b981'}`,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: 16,
          }}
        >
          {isAutoTerminated ? <ShieldAlert size={28} color="#ef4444" /> : <CheckCircle2 size={28} color="#10b981" />}
        </div>

        <h1 style={{ fontSize: 20, fontWeight: 700, color: '#f1f5f9', marginBottom: 6 }}>
          {isAutoTerminated ? 'Assessment Auto-Terminated & Submitted' : 'Assessment Successfully Submitted'}
        </h1>

        <p style={{ fontSize: 13, color: '#94a3b8', marginBottom: 18, lineHeight: 1.5 }}>
          Candidate: <strong style={{ color: '#f1f5f9' }}>{session.candidateName}</strong>. Your evaluation benchmarks and proctoring telemetry have been transmitted to the HR review board.
        </p>

        {/* Hardware Status Pill */}
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '4px 12px',
            borderRadius: 6,
            background: '#0a0d14',
            border: '1px solid #1e293b',
            color: '#34d399',
            fontSize: 11,
            fontWeight: 500,
            marginBottom: 20,
          }}
        >
          <VideoOff size={13} /> Camera & Microphone Sensors Turned Off
        </div>

        {/* Results Card */}
        <div
          style={{
            padding: 16,
            borderRadius: 8,
            background: '#0a0d14',
            border: '1px solid #1e293b',
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 12,
            marginBottom: 24,
            textAlign: 'left',
          }}
        >
          <div>
            <div style={{ fontSize: 11, color: '#64748b', textTransform: 'uppercase' }}>Technical Score</div>
            <div style={{ fontSize: 20, fontWeight: 700, color: '#34d399', marginTop: 2 }}>
              {grading ? 'Pending' : `${session.totalScore ?? 0} / ${session.maxScore ?? 100}`}
            </div>
            <div style={{ fontSize: 11, color: '#64748b' }}>{grading ? 'Your answers are still being graded' : 'Multiple choice and coding'}</div>
          </div>

          <div>
            <div style={{ fontSize: 11, color: '#64748b', textTransform: 'uppercase' }}>
              {isAutoTerminated ? 'Integrity Violations' : 'Proctoring Trust'}
            </div>
            <div
              style={{
                fontSize: 20,
                fontWeight: 700,
                color: isAutoTerminated ? '#f87171' : '#38bdf8',
                marginTop: 2,
                display: 'flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              {isAutoTerminated ? `${strikes} Strikes` : `${trustScore}%`}
            </div>
            <div style={{ fontSize: 11, color: '#64748b' }}>
              {isAutoTerminated ? '5-Strike Rule Triggered' : 'Based on proctoring signals'}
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
              background: '#2563eb',
              color: '#fff',
              border: 'none',
              fontWeight: 600,
              fontSize: 13,
              cursor: 'pointer',
            }}
          >
            Inspect Candidate Report in HR Portal <ArrowRight size={14} />
          </button>}

          <button
            onClick={onReturnToPortal}
            style={{
              padding: '8px 14px',
              borderRadius: 6,
              background: 'transparent',
              border: '1px solid #1e293b',
              color: '#94a3b8',
              fontWeight: 500,
              fontSize: 12,
              cursor: 'pointer',
            }}
          >
            Return to Assessment Entry
          </button>
        </div>
      </div>
    </div>
  );
};
