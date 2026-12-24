'use client';

import React from 'react';
import { Plus } from 'lucide-react';
import { Candidate } from '@platform/shared';
import { HRTab } from '../Navigation';
import { FinishedExams, finishedTests, hasFinished, LOW_TRUST } from './FinishedExams';

interface DashboardViewProps {
  companyName: string;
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
  onSelectCandidateReport: (candidateId: string, assignmentId: string) => void;
  onNavigateTab: (tab: HRTab) => void;
}

const ROWS = 8;

export const DashboardView: React.FC<DashboardViewProps> = ({
  companyName,
  stats,
  candidates,
  onSelectCandidateReport,
  onNavigateTab,
}) => {
  const finished = candidates.filter(hasFinished);
  const taking = candidates.filter((c) => c.status === 'IN_PROGRESS');
  const invited = candidates.filter((c) => c.status === 'INVITED' || c.status === 'SCHEDULED');
  const results = finishedTests(candidates).map(({ result }) => result);
  const flagged = results.filter((r) => r.integrityScore < LOW_TRUST).length;
  const scores = results.flatMap((r) => (r.toMark ? [] : r.totalScore));
  const averageScore = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
  const stages = [
    { label: 'Not invited yet', count: candidates.length - finished.length - taking.length - invited.length, tone: 'idle' },
    { label: 'Invited', count: invited.length, tone: 'invited' },
    { label: 'Taking the exam', count: taking.length, tone: 'taking' },
    { label: 'Finished', count: finished.length, tone: 'finished' },
  ];

  return (
    <div className="dash">
      <header className="dash-head">
        <div>
          <h1>{companyName}</h1>
          <p>
            {stats.activeJobs} open {stats.activeJobs === 1 ? 'job' : 'jobs'} and {stats.activeAssessments}{' '}
            {stats.activeAssessments === 1 ? 'test' : 'tests'} ready to send
          </p>
        </div>
        <div className="dash-actions">
          <button className="btn" onClick={() => onNavigateTab('assessments')}>Create a test</button>
          <button className="btn btn-main" onClick={() => onNavigateTab('candidates')}>
            <Plus size={16} /> Invite candidates
          </button>
        </div>
      </header>

      <section className="roll" aria-label="Candidates by stage">
        <p className="roll-total">
          <strong>{candidates.length}</strong> {candidates.length === 1 ? 'candidate' : 'candidates'}
        </p>
        <div className="roll-stages">
          {stages.map((s) => (
            <div key={s.label} className={`roll-stage roll-${s.tone}`} style={{ flexGrow: Math.max(s.count, 0.6) }}>
              <div className="roll-bar" />
              <span className="roll-count">{s.count}</span>
              <span className="roll-label">{s.label}</span>
            </div>
          ))}
        </div>
      </section>

      <div className="dash-cols">
        <section className="sheet">
          <div className="sheet-head">
            <h2>Finished exams</h2>
            {results.length > 0 && (
              <p>
                {averageScore === null ? 'Waiting for scores' : `Average score ${averageScore}`}
                {flagged > 0 && <>, <span className="flagged">{flagged} to check for cheating</span></>}
              </p>
            )}
          </div>
          <FinishedExams candidates={candidates} most={ROWS} onOpen={onSelectCandidateReport} />
          {results.length > ROWS && (
            <button className="link" onClick={() => onNavigateTab('reports')}>See all {results.length}</button>
          )}
        </section>

        <section className="sheet">
          <div className="sheet-head">
            <h2>Taking the exam now</h2>
          </div>
          {taking.length ? (
            <ul className="rows">
              {taking.slice(0, ROWS).map((c) => (
                <li key={c.id} className="row-now">
                  <span className="now-dot" aria-hidden />
                  <span className="row-who">
                    <strong>{c.name}</strong>
                    <span>{c.jobTitle ?? c.email}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty">No exam is running.</p>
          )}
          {taking.length > ROWS && (
            <button className="link" onClick={() => onNavigateTab('candidates')}>See all {taking.length}</button>
          )}
        </section>
      </div>
    </div>
  );
};
