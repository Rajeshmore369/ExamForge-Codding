'use client';

import React from 'react';
import {
  Users,
  Briefcase,
  Code2,
  CheckCircle2,
  AlertTriangle,
  Clock,
  ArrowUpRight,
  ShieldCheck,
  Zap,
  Activity,
  UserCheck,
  TrendingUp,
} from 'lucide-react';
import { Candidate } from '@platform/shared';

interface DashboardViewProps {
  stats: {
    totalCandidates: number;
    activeJobs: number;
    activeAssessments: number;
    completedExams: number;
    inProgressExams: number;
    invitedExams: number;
    averageScore: number;
    integrityAlertsCount: number;
    avgTrustScore: number;
  };
  candidates: Candidate[];
  onSelectCandidateReport: (candidateId: string) => void;
  onNavigateTab: (tab: any) => void;
  onLaunchExamCode: (code: string) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  stats,
  candidates,
  onSelectCandidateReport,
  onNavigateTab,
  onLaunchExamCode,
}) => {
  const completedCandidates = candidates.filter((c) => c.status === 'COMPLETED');
  const inProgressCandidates = candidates.filter((c) => c.status === 'IN_PROGRESS');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
      {/* Welcome Banner */}
      <div
        className="glass-panel"
        style={{
          padding: '28px 32px',
          background: 'linear-gradient(135deg, var(--tint-indigo) 0%, var(--tint-info) 100%)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        <div style={{ maxWidth: 650, zIndex: 2 }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              background: 'var(--tint-indigo)',
              padding: '4px 12px',
              borderRadius: 20,
              fontSize: 12,
              fontWeight: 600,
              color: 'var(--text-indigo)',
              marginBottom: 12,
            }}
          >
            <Zap size={14} /> Real-Time Recruitment & Proctoring Intelligence
          </div>
          <h1 style={{ fontSize: 26, fontWeight: 800, marginBottom: 8, letterSpacing: '-0.02em' }}>
            Nexus Cloud Engineering Recruitment
          </h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: 14 }}>
            Multi-tenant technical hiring pipeline with automated algorithmic sandboxing, candidate verification, and AI-driven cheating telemetry.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 12, zIndex: 2 }}>
          <button
            onClick={() => onNavigateTab('candidates')}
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
            <Users size={16} />
            Manage Candidates
          </button>
          <button
            onClick={() => onNavigateTab('assessments')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '10px 18px',
              borderRadius: 10,
              background: 'var(--surface-subtle)',
              color: 'var(--text-primary)',
              border: '1px solid var(--border-color)',
              fontWeight: 600,
              fontSize: 13,
              cursor: 'pointer',
            }}
          >
            <Code2 size={16} />
            Assessment Studio
          </button>
        </div>
      </div>

      {/* Metrics Row */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: 16,
        }}
      >
        {[
          {
            title: 'Total Candidates',
            value: stats.totalCandidates,
            subtitle: `${stats.invitedExams} invited / pending`,
            icon: Users,
            color: 'var(--text-indigo)',
          },
          {
            title: 'Active Job Openings',
            value: stats.activeJobs,
            subtitle: `${stats.activeAssessments} active assessments`,
            icon: Briefcase,
            color: 'var(--text-info)',
          },
          {
            title: 'Completed Submissions',
            value: stats.completedExams,
            subtitle: `Avg score ${stats.averageScore}/100`,
            icon: CheckCircle2,
            color: 'var(--text-success)',
          },
          {
            title: 'AI Proctoring Trust',
            value: `${stats.avgTrustScore}%`,
            subtitle: `${stats.integrityAlertsCount} flagged sessions`,
            icon: ShieldCheck,
            color: stats.integrityAlertsCount > 0 ? 'var(--text-warning)' : 'var(--text-success)',
          },
          {
            title: 'Active Live Exams',
            value: stats.inProgressExams,
            subtitle: 'Real-time telemetry stream',
            icon: Activity,
            color: 'var(--text-live)',
          },
        ].map((item, idx) => {
          const Icon = item.icon;
          return (
            <div key={idx} className="glass-panel glass-panel-hover" style={{ padding: '20px 24px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 }}>
                <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-secondary)' }}>{item.title}</span>
                <div
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 8,
                    background: `color-mix(in srgb, ${item.color} 12%, transparent)`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: item.color,
                  }}
                >
                  <Icon size={18} />
                </div>
              </div>
              <div style={{ fontSize: 28, fontWeight: 800, marginBottom: 4, letterSpacing: '-0.02em' }}>
                {item.value}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{item.subtitle}</div>
            </div>
          );
        })}
      </div>

      {/* Main Grid: Live Feed & Recent Submissions */}
      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 20 }}>
        {/* Recent Submissions & Proctoring Audits */}
        <div className="glass-panel" style={{ padding: '24px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
            <div>
              <h2 style={{ fontSize: 18, fontWeight: 700 }}>Recent Candidate Submissions</h2>
              <p style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                Evaluate code execution scores, test case results, and AI proctoring logs.
              </p>
            </div>
            <button
              onClick={() => onNavigateTab('reports')}
              style={{
                background: 'transparent',
                border: 'none',
                color: 'var(--accent-primary)',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 4,
              }}
            >
              View All <ArrowUpRight size={14} />
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {completedCandidates.map((cand) => {
              const assignment = cand.assignment;
              const isHighRisk = (assignment?.integrityScore ?? 100) < 70;
              return (
                <div
                  key={cand.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '14px 18px',
                    borderRadius: 12,
                    background: 'var(--surface-subtle)',
                    border: '1px solid var(--border-color)',
                    transition: 'all 0.15s',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                    <div
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: '50%',
                        background: 'linear-gradient(135deg, #2563eb, #4f46e5)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 700,
                        fontSize: 14,
                        color: '#fff',
                      }}
                    >
                      {cand.name
                        .split(' ')
                        .map((n) => n[0])
                        .join('')}
                    </div>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 14 }}>{cand.name}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        {cand.jobTitle || 'Senior Full-Stack Engineer'} • {cand.email}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
                    {/* Score */}
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-success)' }}>
                        {assignment?.totalScore ?? 90} / 100
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Score (Passed)</div>
                    </div>

                    {/* Proctoring Trust Badge */}
                    <div
                      style={{
                        padding: '4px 10px',
                        borderRadius: 20,
                        fontSize: 12,
                        fontWeight: 600,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        background: isHighRisk ? 'var(--tint-danger)' : 'var(--tint-success)',
                        border: `1px solid ${isHighRisk ? 'var(--line-danger)' : 'var(--line-success)'}`,
                        color: isHighRisk ? 'var(--text-danger)' : 'var(--text-success)',
                      }}
                    >
                      {isHighRisk ? <AlertTriangle size={13} /> : <ShieldCheck size={13} />}
                      {assignment?.integrityScore ?? 98}% Trust
                    </div>

                    {/* Action Button */}
                    <button
                      onClick={() => onSelectCandidateReport(cand.id)}
                      style={{
                        padding: '7px 14px',
                        borderRadius: 8,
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
                      Review Audit <ArrowUpRight size={13} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Live Proctoring & Quick Action Center */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Live Session HUD */}
          <div
            className="glass-panel scanline-effect"
            style={{
              padding: '20px',
              border: '1px solid var(--line-live)',
              background: 'var(--tint-live)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    background: 'var(--text-live)',
                    boxShadow: '0 0 10px var(--text-live)',
                    animation: 'pulse-soft 1.5s infinite',
                  }}
                />
                <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-live)', textTransform: 'uppercase' }}>
                  Live Exam Telemetry
                </span>
              </div>
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Real-time</span>
            </div>

            <div style={{ padding: '12px', background: 'var(--surface-inset)', borderRadius: 8, marginBottom: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                <span style={{ fontWeight: 600, fontSize: 13 }}>Sophia Martinez</span>
                <span style={{ fontSize: 11, color: 'var(--text-info)' }}>Exam in progress</span>
              </div>
              <p style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 8 }}>
                Assessment: Full-Stack Algorithmic & Data Structures
              </p>
              <div style={{ display: 'flex', gap: 6 }}>
                <span style={{ fontSize: 10, padding: '2px 6px', background: 'var(--tint-success)', color: 'var(--text-success)', borderRadius: 4 }}>
                  Camera: Verified
                </span>
                <span style={{ fontSize: 10, padding: '2px 6px', background: 'var(--tint-success)', color: 'var(--text-success)', borderRadius: 4 }}>
                  Mic: Active
                </span>
                <span style={{ fontSize: 10, padding: '2px 6px', background: 'var(--tint-indigo)', color: 'var(--text-indigo)', borderRadius: 4 }}>
                  Focus: 100%
                </span>
              </div>
            </div>

            <button
              onClick={() => onLaunchExamCode('CODE-SM21')}
              style={{
                width: '100%',
                padding: '9px',
                borderRadius: 8,
                background: 'var(--accent-fill)',
                border: 'none',
                color: 'var(--on-accent)',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Open Live Exam Room (CODE-SM21)
            </button>
          </div>

          {/* Quick Invite Center */}
          <div className="glass-panel" style={{ padding: '20px' }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 8 }}>Quick Candidate Invitations</h3>
            <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 14 }}>
              Dispatches unique secret codes & starts candidate pre-checks instantly.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button
                onClick={() => onLaunchExamCode('CODE-AC88')}
                style={{
                  padding: '9px 12px',
                  borderRadius: 8,
                  background: 'var(--surface-subtle)',
                  border: '1px solid var(--border-color)',
                  color: 'var(--text-primary)',
                  fontSize: 12,
                  fontWeight: 500,
                  cursor: 'pointer',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <span>Launch Alex Chen</span>
                <code style={{ color: 'var(--text-indigo)', fontSize: 11 }}>CODE-AC88</code>
              </button>
              <button
                onClick={() => onNavigateTab('candidates')}
                style={{
                  padding: '9px 12px',
                  borderRadius: 8,
                  background: 'var(--tint-indigo)',
                  border: '1px solid var(--line-indigo)',
                  color: 'var(--text-indigo)',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  textAlign: 'center',
                }}
              >
                + Assign More Candidates
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
