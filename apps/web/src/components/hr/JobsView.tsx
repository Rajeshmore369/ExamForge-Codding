'use client';

import React, { useState } from 'react';
import { Briefcase, Plus, Users, Target, CheckCircle, Tag, Trash2 } from 'lucide-react';
import { Job } from '@platform/shared';

interface JobsViewProps {
  jobs: Job[];
  onCreateJob: (job: Partial<Job>) => Promise<void>;
  onDeleteJob: (id: string) => Promise<void>;
  onNavigateCandidatesForJob: (jobId: string) => void;
}

export const JobsView: React.FC<JobsViewProps> = ({
  jobs,
  onCreateJob,
  onDeleteJob,
  onNavigateCandidatesForJob,
}) => {
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [title, setTitle] = useState('');
  const [department, setDepartment] = useState('Core Engineering');
  const [description, setDescription] = useState('');
  const [requirements, setRequirements] = useState('React, TypeScript, Node.js, System Design');
  const [passingScore, setPassingScore] = useState(70);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title) return;
    setLoading(true);
    try {
      await onCreateJob({
        title,
        department,
        description,
        requirements: requirements.split(',').map((r) => r.trim()).filter(Boolean),
        passingScore: Number(passingScore),
      });
      setShowCreateModal(false);
      setTitle('');
      setDescription('');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h1 style={{ fontSize: 34, fontWeight: 700 }}>Jobs</h1>
          <p style={{ fontSize: 15, color: 'var(--text-secondary)' }}>
            The roles you are hiring for, and the score needed to pass.
          </p>
        </div>
        <button
          onClick={() => setShowCreateModal(true)}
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
            fontSize: 15,
            cursor: 'pointer',
            boxShadow: 'var(--card-shadow)',
          }}
        >
          <Plus size={16} /> Add a job
        </button>
      </div>

      {/* Jobs Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(360px, 100%), 1fr))', gap: 18 }}>
        {jobs.map((job) => (
          <div key={job.id} className="glass-panel glass-panel-hover" style={{ padding: '24px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
                <div>
                  <span
                    style={{
                      fontSize: 13,
                      fontWeight: 700,
                      padding: '3px 8px',
                      borderRadius: 4,
                      background: 'var(--tint-info)',
                      color: 'var(--text-info)',
                      border: '1px solid var(--line-info)',
                    }}
                  >
                    {job.department || 'Engineering'}
                  </span>
                  <h3 style={{ fontSize: 19, fontWeight: 700, marginTop: 8, lineHeight: 1.3 }}>{job.title}</h3>
                </div>
                <button
                  onClick={() => onDeleteJob(job.id)}
                  title="Delete job"
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--text-muted)',
                    cursor: 'pointer',
                    padding: 4,
                  }}
                >
                  <Trash2 size={16} />
                </button>
              </div>

              <p style={{ fontSize: 15, color: 'var(--text-secondary)', marginBottom: 16, minHeight: 40 }}>
                {job.description}
              </p>

              {/* Requirements tags */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 20 }}>
                {(job.requirements ?? []).map((req, idx) => (
                  <span
                    key={idx}
                    style={{
                      fontSize: 13,
                      padding: '3px 8px',
                      borderRadius: 6,
                      background: 'var(--surface-subtle)',
                      border: '1px solid var(--border-color)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {req}
                  </span>
                ))}
              </div>
            </div>

            <div
              style={{
                borderTop: '1px solid var(--border-color)',
                paddingTop: 16,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 15, color: 'var(--text-secondary)' }}>
                <Target size={15} color="var(--accent-primary)" />
                <span>Passing score: <strong style={{ color: 'var(--text-primary)' }}>{job.passingScore || 70}%</strong></span>
              </div>

              <button
                onClick={() => onNavigateCandidatesForJob(job.id)}
                style={{
                  padding: '6px 12px',
                  borderRadius: 8,
                  background: 'var(--tint-indigo)',
                  border: '1px solid var(--line-indigo)',
                  color: 'var(--text-indigo)',
                  fontSize: 14,
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <Users size={14} /> See candidates
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Create Modal */}
      {showCreateModal && (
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
          <div className="glass-panel" style={{ width: '100%', maxWidth: 520, padding: 28, background: 'var(--bg-card)' }}>
            <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 6 }}>Add a job</h2>
            <p style={{ fontSize: 15, color: 'var(--text-secondary)', marginBottom: 20 }}>
              Define position requirements, engineering department, and assessment threshold.
            </p>

            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div>
                <label style={{ display: 'block', fontSize: 14, fontWeight: 600, marginBottom: 6 }}>Job Title</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Senior Backend Systems Engineer"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: 8,
                    background: 'var(--surface-subtle)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)',
                    fontSize: 15,
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 14, fontWeight: 600, marginBottom: 6 }}>Department</label>
                <select
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: 8,
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)',
                    fontSize: 15,
                  }}
                >
                  <option value="Core Engineering">Core Engineering</option>
                  <option value="AI & Data Platforms">AI & Data Platforms</option>
                  <option value="Cloud Infrastructure">Cloud Infrastructure</option>
                  <option value="Product & Mobile">Product & Mobile</option>
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 14, fontWeight: 600, marginBottom: 6 }}>Description</label>
                <textarea
                  rows={3}
                  placeholder="Brief role responsibilities and team mission..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: 8,
                    background: 'var(--surface-subtle)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)',
                    fontSize: 15,
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 14, fontWeight: 600, marginBottom: 6 }}>
                  Required Skills / Criteria (comma separated)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Node.js, Go, PostgreSQL, Microservices"
                  value={requirements}
                  onChange={(e) => setRequirements(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: 8,
                    background: 'var(--surface-subtle)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)',
                    fontSize: 15,
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 14, fontWeight: 600, marginBottom: 6 }}>
                  Minimum Passing Score (%)
                </label>
                <input
                  type="number"
                  min={40}
                  max={100}
                  value={passingScore}
                  onChange={(e) => setPassingScore(Number(e.target.value))}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: 8,
                    background: 'var(--surface-subtle)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)',
                    fontSize: 15,
                  }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 10 }}>
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  style={{
                    padding: '10px 16px',
                    borderRadius: 8,
                    background: 'transparent',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-secondary)',
                    fontWeight: 600,
                    fontSize: 15,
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
                    fontSize: 15,
                    cursor: 'pointer',
                  }}
                >
                  {loading ? 'Creating...' : 'Create Job Opening'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
