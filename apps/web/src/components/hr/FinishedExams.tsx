'use client';

import React from 'react';
import { ArrowRight, Flag } from 'lucide-react';
import { Candidate, CandidateStatus } from '@platform/shared';

export const LOW_TRUST = 70;
const AFTER_EXAM: CandidateStatus[] = ['SUBMITTED', 'COMPLETED', 'SHORTLISTED', 'HIRED', 'REJECTED'];

export const hasFinished = (c: Candidate) => AFTER_EXAM.includes(c.status);

export const FinishedExams: React.FC<{ candidates: Candidate[]; onOpen: (candidateId: string) => void }> = ({
  candidates,
  onOpen,
}) =>
  candidates.length ? (
    <ul className="rows">
      {candidates.map((c) => {
        const trust = c.assignment?.integrityScore;
        const low = trust !== undefined && trust < LOW_TRUST;
        return (
          <li key={c.id}>
            <button className={`row ${low ? 'row-flagged' : ''}`} onClick={() => onOpen(c.id)}>
              <span className="row-who">
                <strong>{c.name}</strong>
                <span>{c.jobTitle ?? c.email}</span>
              </span>
              <span className="row-num">
                <strong>{c.assignment?.totalScore ?? 'Pending'}</strong>
                <span>{c.assignment?.toMark ? `Score, ${c.assignment.toMark} to mark` : 'Score'}</span>
              </span>
              <span className="row-num row-trust">
                <strong>
                  {low && <Flag size={14} aria-hidden />} {trust === undefined ? 'Pending' : `${trust}%`}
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
