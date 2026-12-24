'use client';

import React from 'react';
import { ArrowRight, Flag } from 'lucide-react';
import { Candidate, CandidateStatus } from '@platform/shared';

export const LOW_TRUST = 70;
const AFTER_EXAM: CandidateStatus[] = ['SUBMITTED', 'COMPLETED', 'SHORTLISTED', 'HIRED', 'REJECTED'];

export const hasFinished = (c: Candidate) => AFTER_EXAM.includes(c.status);

/** Every finished test of these candidates, one after the other. */
export const finishedTests = (candidates: Candidate[]) =>
  candidates.flatMap((candidate) => (candidate.results ?? []).map((result) => ({ candidate, result })));

export const FinishedExams: React.FC<{ candidates: Candidate[]; most?: number; onOpen: (candidateId: string, assignmentId: string) => void }> = ({
  candidates,
  most,
  onOpen,
}) => {
  const finished = finishedTests(candidates).slice(0, most);
  return finished.length ? (
    <ul className="rows">
      {finished.map(({ candidate: c, result }) => {
        const trust = result.integrityScore;
        const low = trust < LOW_TRUST;
        return (
          <li key={result.assignmentId}>
            <button className={`row ${low ? 'row-flagged' : ''}`} onClick={() => onOpen(c.id, result.assignmentId)}>
              <span className="row-who">
                <strong>{c.name}</strong>
                <span>{result.assessmentTitle}</span>
              </span>
              <span className="row-num">
                <strong>{result.totalScore}</strong>
                <span>{result.toMark ? `Score, ${result.toMark} to mark` : 'Score'}</span>
              </span>
              <span className="row-num row-trust">
                <strong>
                  {low && <Flag size={14} aria-hidden />} {trust}%
                </strong>
                <span>Trust</span>
              </span>
              <span className="row-open">
                Open report <ArrowRight size={15} aria-hidden />
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  ) : (
    <p className="empty">No one has finished an exam yet. Results appear here as soon as they do.</p>
  );
};
