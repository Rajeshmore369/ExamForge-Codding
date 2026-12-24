'use client';

import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { Assessment } from '@platform/shared';
import { api } from '../../lib/api';

/** For example "2027-01-05", in the reader's own time zone. */
const today = () => new Date().toLocaleDateString('en-CA');

/** Downloads the reports of everyone who finished a test as one Excel file. */
export const DownloadReports: React.FC<{ assessments: Assessment[] }> = ({ assessments }) => {
  const [assessmentId, setAssessmentId] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const download = async () => {
    setDownloading(true);
    setProblem(null);
    try {
      const title = assessments.find((a) => a.id === assessmentId)?.title ?? 'All tests';
      const url = URL.createObjectURL(await api.downloadReports(assessmentId || undefined));
      const link = document.createElement('a');
      link.href = url;
      link.download = `${title.replace(/[^\p{L}\p{M}\p{N} _-]+/gu, ' ').trim()} reports ${today()}.xlsx`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err: unknown) {
      setProblem(err instanceof Error ? err.message : 'The reports could not be downloaded. Please try again.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="download">
      <div className="download-row">
        <select
          aria-label="Test to download"
          value={assessmentId}
          onChange={(e) => {
            setAssessmentId(e.target.value);
            setProblem(null);
          }}
        >
          <option value="">All tests</option>
          {assessments.map((a) => (
            <option key={a.id} value={a.id}>
              {a.title}
            </option>
          ))}
        </select>
        <button className="btn btn-main" onClick={download} disabled={downloading}>
          <Download size={16} aria-hidden /> {downloading ? 'Preparing…' : 'Download Excel'}
        </button>
      </div>
      {problem ? (
        <p role="alert" className="download-failed">
          {problem}
        </p>
      ) : (
        <p>One row for each student and test. Choose one test to also get the marks for each question side by side.</p>
      )}
    </div>
  );
};
