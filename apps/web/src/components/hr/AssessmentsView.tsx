'use client';

import React, { useEffect, useState } from 'react';
import { Plus, Clock, Award, Layers, ChevronDown, ChevronUp, Trash2, BookOpen, X } from 'lucide-react';
import { Assessment, isMcq, Job, NewAssessment, NewQuestion, QuestionBank } from '@platform/shared';
import { api } from '../../lib/api';
import { InlineCode, QuestionText } from '../QuestionText';
import { QuestionBankModal } from './QuestionBankModal';
import { QuestionFormModal } from './QuestionFormModal';
import { errorText, FormError, TypeBadge } from './studioForm';

interface AssessmentsViewProps {
  assessments: Assessment[];
  jobs: Job[];
  onCreateAssessment: (asm: NewAssessment) => Promise<Assessment>;
  onAddQuestion: (assessmentId: string, q: NewQuestion) => Promise<void>;
  onAddFromBank: (assessmentId: string, questionIds: string[]) => Promise<void>;
  onSetPhonesAllowed: (assessmentId: string, allowed: boolean) => Promise<void>;
  onRemoveQuestion?: (assessmentId: string, questionId: string) => Promise<void>;
}

const AllowPhones: React.FC<{ checked: boolean; disabled: boolean; onChange: (allowed: boolean) => void }> = ({ checked, disabled, onChange }) => (
  <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, marginTop: 10, fontSize: 13, color: 'var(--text-primary)', cursor: 'pointer' }}>
    <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} style={{ width: 16, height: 16, marginTop: 2, accentColor: 'var(--accent-primary)' }} />
    <span>
      <strong>Allow phones</strong>
      <span style={{ display: 'block', fontSize: 12, color: 'var(--text-secondary)' }}>
        {checked ? 'Students can use a phone, a tablet or a computer.' : 'Students need a laptop or a computer. Phones and tablets are refused.'}
      </span>
    </span>
  </label>
);

export const AssessmentsView: React.FC<AssessmentsViewProps> = ({
  assessments,
  jobs,
  onCreateAssessment,
  onAddQuestion,
  onAddFromBank,
  onSetPhonesAllowed,
  onRemoveQuestion,
}) => {
  const [selectedAsmId, setSelectedAsmId] = useState(assessments[0]?.id || '');
  const [showCreateAsmModal, setShowCreateAsmModal] = useState(false);
  const [showAddQModal, setShowAddQModal] = useState(false);
  const [showQuestionBankDrawer, setShowQuestionBankDrawer] = useState(false);
  const [expandedQId, setExpandedQId] = useState<string | null>(null);
  const [deletingQId, setDeletingQId] = useState<string | null>(null);

  // New Assessment Form
  const [asmTitle, setAsmTitle] = useState('');
  const [asmDesc, setAsmDesc] = useState('');
  const [duration, setDuration] = useState(60);
  const [passingScore, setPassingScore] = useState(70);
  const [jobId, setJobId] = useState(jobs[0]?.id || '');

  const [phonesAllowed, setPhonesAllowed] = useState(true);
  const [savingPhones, setSavingPhones] = useState(false);
  const [templateId, setTemplateId] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [bank, setBank] = useState<QuestionBank>({ questions: [], templates: [] });
  useEffect(() => {
    api.getQuestionBank().then(setBank, () => setError('The question bank could not be loaded. Reload the page to try again.'));
  }, []);
  const template = bank.templates.find((t) => t.id === templateId);

  const currentAsm = assessments.find((a) => a.id === selectedAsmId) || assessments[0];

  const handleCreateAsm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!asmTitle) return;
    setLoading(true);
    setError(null);
    try {
      const created = await onCreateAssessment({
        title: asmTitle,
        description: asmDesc,
        durationMinutes: Number(duration),
        passingScore: Number(passingScore),
        jobId,
        questionBankIds: template?.questionIds ?? [],
        phonesAllowed,
      });
      setSelectedAsmId(created.id);
      setShowCreateAsmModal(false);
      setAsmTitle('');
      setAsmDesc('');
      setTemplateId('');
      setPhonesAllowed(true);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  };

  const handleSetPhones = async (allowed: boolean) => {
    if (!currentAsm) return;
    setSavingPhones(true);
    setError(null);
    try {
      await onSetPhonesAllowed(currentAsm.id, allowed);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSavingPhones(false);
    }
  };

  const handleRemoveQuestion = async (questionId: string) => {
    if (!currentAsm || !onRemoveQuestion) return;
    setDeletingQId(questionId);
    setError(null);
    try {
      await onRemoveQuestion(currentAsm.id, questionId);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setDeletingQId(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <h1 style={{ fontSize: 22, fontWeight: 800, color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>
              Assessment Studio & Question Bank
            </h1>
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                padding: '2px 7px',
                borderRadius: 'var(--radius-xs)',
                background: 'var(--tag-bg)',
                color: 'var(--accent-primary)',
                border: '1px solid var(--tag-border)',
                fontFamily: 'monospace',
              }}
            >
              {assessments.length} ASSESSMENTS
            </span>
          </div>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>
            Build tests from multiple choice and coding questions. Write your own, or start from the question bank.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10 }}>
          <button
            onClick={() => setShowQuestionBankDrawer(true)}
            className="sharp-button"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '8px 14px',
              borderRadius: 'var(--radius-xs)',
              background: 'var(--bg-card)',
              color: 'var(--accent-indigo)',
              border: '1px solid var(--accent-indigo)',
              fontSize: 12,
              fontWeight: 700,
            }}
          >
            <BookOpen size={15} /> Question Bank ({bank.questions.length})
          </button>

          <button
            onClick={() => {
              setError(null);
              setShowCreateAsmModal(true);
            }}
            className="sharp-button"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '8px 16px',
              borderRadius: 'var(--radius-xs)',
              background: 'var(--accent-primary)',
              color: '#fff',
              border: 'none',
              fontSize: 12,
              fontWeight: 700,
              boxShadow: 'var(--glow-cyan)',
            }}
          >
            <Plus size={15} /> Create Assessment
          </button>
        </div>
      </div>

      {!showCreateAsmModal && <FormError message={error} />}

      {/* Main Studio Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: '320px 1fr', gap: 16 }}>
        {/* Left: Assessment Selector List */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            Assessments
          </div>
          {assessments.map((asm) => {
            const isSelected = (currentAsm?.id || '') === asm.id;
            const totalMarks = asm.questions.reduce((a, q) => a + q.marks, 0);
            return (
              <div
                key={asm.id}
                onClick={() => setSelectedAsmId(asm.id)}
                className="glass-panel"
                style={{
                  padding: '16px',
                  cursor: 'pointer',
                  borderRadius: 'var(--radius-sm)',
                  border: isSelected ? '1px solid var(--accent-primary)' : '1px solid var(--border-color)',
                  background: isSelected ? 'rgba(56, 189, 248, 0.08)' : 'var(--bg-card)',
                  transition: 'all 0.15s',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent-primary)', fontFamily: 'monospace' }}>
                    {asm.durationMinutes} MIN
                  </span>
                  <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)' }}>{totalMarks} MARKS</span>
                </div>
                <h3 style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 4 }}>{asm.title}</h3>
                <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 8, lineHeight: 1.3 }}>
                  {asm.questions.filter(isMcq).length} MCQ, {asm.questions.filter((q) => !isMcq(q)).length} coding
                </p>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', display: 'flex', justifyContent: 'space-between' }}>
                  <span>Pass Threshold:</span>
                  <strong style={{ color: 'var(--accent-success)' }}>{asm.passingScore}%</strong>
                </div>
              </div>
            );
          })}
        </div>

        {/* Right: Questions Manager for Selected Assessment */}
        {currentAsm ? (
          <div className="glass-panel" style={{ padding: '20px', borderRadius: 'var(--radius-sm)', display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Assessment Details Bar */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                borderBottom: '1px solid var(--border-color)',
                paddingBottom: 14,
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <h2 style={{ fontSize: 18, fontWeight: 800, color: 'var(--text-primary)' }}>{currentAsm.title}</h2>
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      padding: '2px 6px',
                      borderRadius: 'var(--radius-xs)',
                      background: 'var(--bg-input)',
                      border: '1px solid var(--border-color)',
                      color: 'var(--text-muted)',
                      fontFamily: 'monospace',
                    }}
                  >
                    ID: {currentAsm.id}
                  </span>
                </div>
                <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2, maxWidth: 650 }}>
                  {currentAsm.description}
                </p>
                <div style={{ display: 'flex', gap: 16, marginTop: 10 }}>
                  <span style={{ fontSize: 12, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 4 }}>
                    <Clock size={13} color="var(--accent-primary)" /> {currentAsm.durationMinutes} min limit
                  </span>
                  <span style={{ fontSize: 12, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 4 }}>
                    <Award size={13} color="var(--accent-success)" /> {currentAsm.passingScore}% passing score
                  </span>
                  <span style={{ fontSize: 12, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 4 }}>
                    <Layers size={13} color="var(--accent-indigo)" /> {currentAsm.questions.filter(isMcq).length} MCQ, {currentAsm.questions.filter((q) => !isMcq(q)).length} coding
                  </span>
                </div>
                <AllowPhones checked={currentAsm.phonesAllowed !== false} disabled={savingPhones} onChange={(allowed) => void handleSetPhones(allowed)} />
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  onClick={() => setShowQuestionBankDrawer(true)}
                  className="sharp-button"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '7px 12px',
                    borderRadius: 'var(--radius-xs)',
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-secondary)',
                    fontSize: 12,
                    fontWeight: 600,
                  }}
                >
                  <BookOpen size={13} /> Add From Bank
                </button>
                <button
                  onClick={() => setShowAddQModal(true)}
                  className="sharp-button"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '7px 12px',
                    borderRadius: 'var(--radius-xs)',
                    background: 'var(--accent-primary)',
                    color: '#fff',
                    border: 'none',
                    fontSize: 12,
                    fontWeight: 700,
                  }}
                >
                  <Plus size={13} /> Add Question
                </button>
              </div>
            </div>

            {/* Questions List */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Assessment Questions ({currentAsm.questions.length})
                </span>
                {currentAsm.questions.length === 0 && (
                  <span style={{ fontSize: 12, color: 'var(--accent-warning)' }}>No questions yet. Add an MCQ or a coding question, or choose some from the bank.</span>
                )}
              </div>

              {currentAsm.questions.map((q, index) => {
                const isExpanded = expandedQId === q.id;
                const publicCount = q.testCases?.filter((tc) => !tc.hidden).length || 0;
                const hiddenCount = q.testCases?.filter((tc) => tc.hidden).length || 0;
                const isDeleting = deletingQId === q.id;

                return (
                  <div
                    key={q.id || index}
                    style={{
                      borderRadius: 'var(--radius-xs)',
                      background: 'var(--bg-card)',
                      border: '1px solid var(--border-color)',
                      overflow: 'hidden',
                      transition: 'border-color 0.15s ease',
                    }}
                  >
                    <div
                      style={{
                        padding: '12px 16px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      }}
                    >
                      <div
                        onClick={() => setExpandedQId(isExpanded ? null : q.id)}
                        style={{ display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer', flex: 1 }}
                      >
                        <span
                          style={{
                            width: 26,
                            height: 26,
                            borderRadius: 'var(--radius-xs)',
                            background: 'var(--tag-bg)',
                            color: 'var(--accent-primary)',
                            border: '1px solid var(--tag-border)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontWeight: 800,
                            fontSize: 11,
                            fontFamily: 'monospace',
                          }}
                        >
                          Q{index + 1}
                        </span>

                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-primary)' }}>{q.title}</span>
                            <TypeBadge mcq={isMcq(q)} />
                            <span
                              style={{
                                fontSize: 10,
                                fontWeight: 700,
                                padding: '1px 6px',
                                borderRadius: 'var(--radius-xs)',
                                background:
                                  q.difficulty === 'Easy'
                                    ? 'rgba(16, 185, 129, 0.12)'
                                    : q.difficulty === 'Medium'
                                    ? 'rgba(245, 158, 11, 0.12)'
                                    : 'rgba(239, 68, 68, 0.12)',
                                color:
                                  q.difficulty === 'Easy'
                                    ? '#34d399'
                                    : q.difficulty === 'Medium'
                                    ? '#fbbf24'
                                    : '#f87171',
                                border: `1px solid ${
                                  q.difficulty === 'Easy'
                                    ? 'rgba(16, 185, 129, 0.3)'
                                    : q.difficulty === 'Medium'
                                    ? 'rgba(245, 158, 11, 0.3)'
                                    : 'rgba(239, 68, 68, 0.3)'
                                }`,
                                textTransform: 'uppercase',
                                fontFamily: 'monospace',
                              }}
                            >
                              {q.difficulty}
                            </span>
                            <span style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                              {q.marks} Marks
                            </span>
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                            {isMcq(q)
                              ? `${q.options?.length ?? 0} options, ${q.multipleAnswers ? `${q.correctOptionIds?.length} correct answers` : 'one correct answer'}`
                              : `${publicCount} Public Test Cases • ${hiddenCount} Hidden Evaluator Cases`}
                          </div>
                        </div>
                      </div>

                      {/* Right Action Icons: Delete & Expand */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        {onRemoveQuestion && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              if (window.confirm(`Are you sure you want to remove "${q.title}" from this assessment?`)) {
                                handleRemoveQuestion(q.id);
                              }
                            }}
                            disabled={isDeleting}
                            title="Remove Question"
                            style={{
                              padding: '5px 8px',
                              borderRadius: 'var(--radius-xs)',
                              background: 'transparent',
                              border: '1px solid transparent',
                              color: 'var(--text-muted)',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: 4,
                              fontSize: 11,
                              transition: 'all 0.15s ease',
                            }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.color = 'var(--accent-danger)';
                              e.currentTarget.style.borderColor = 'rgba(239, 68, 68, 0.3)';
                              e.currentTarget.style.background = 'rgba(239, 68, 68, 0.1)';
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.color = 'var(--text-muted)';
                              e.currentTarget.style.borderColor = 'transparent';
                              e.currentTarget.style.background = 'transparent';
                            }}
                          >
                            <Trash2 size={14} />
                            <span>{isDeleting ? 'Removing...' : 'Delete'}</span>
                          </button>
                        )}

                        <button
                          onClick={() => setExpandedQId(isExpanded ? null : q.id)}
                          style={{
                            background: 'transparent',
                            border: 'none',
                            color: 'var(--text-muted)',
                            cursor: 'pointer',
                            padding: 4,
                          }}
                        >
                          {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div
                        style={{
                          padding: '14px 16px',
                          borderTop: '1px solid var(--border-color)',
                          background: 'var(--bg-input)',
                        }}
                      >
                        <div style={{ marginBottom: 12 }}>
                          <h4 style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 4 }}>
                            {isMcq(q) ? 'Question:' : 'Problem Statement:'}
                          </h4>
                          <div
                            style={{
                              fontSize: 12,
                              color: 'var(--text-primary)',
                              background: 'var(--bg-card)',
                              padding: 10,
                              borderRadius: 'var(--radius-xs)',
                              border: '1px solid var(--border-color)',
                            }}
                          >
                            <QuestionText text={q.description} />
                          </div>
                        </div>

                        {isMcq(q) ? (
                          <div style={{ fontSize: 12, color: 'var(--text-primary)' }}>
                            {q.options?.map((option, i) => {
                              const correct = q.correctOptionIds?.includes(option.id);
                              return (
                                <div
                                  key={option.id}
                                  style={{
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    gap: 12,
                                    padding: '7px 10px',
                                    marginBottom: 4,
                                    borderRadius: 'var(--radius-xs)',
                                    background: 'var(--bg-card)',
                                    border: `1px solid ${correct ? 'var(--accent-success)' : 'var(--border-color)'}`,
                                  }}
                                >
                                  <span style={{ whiteSpace: 'pre-wrap' }}>
                                    {String.fromCharCode(65 + i)}. <InlineCode text={option.text} />
                                  </span>
                                  {correct && <strong style={{ color: 'var(--accent-success)' }}>Correct</strong>}
                                </div>
                              );
                            })}
                            {q.explanation && (
                              <p style={{ marginTop: 8, color: 'var(--text-secondary)' }}>Explanation: {q.explanation}</p>
                            )}
                          </div>
                        ) : (
                        <div>
                          <h4 style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 6 }}>
                            Test Case Suite ({q.testCases?.length || 0}):
                          </h4>
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                            {q.testCases?.map((tc, tcIdx) => (
                              <div
                                key={tc.id || tcIdx}
                                style={{
                                  padding: 8,
                                  borderRadius: 'var(--radius-xs)',
                                  background: 'var(--bg-card)',
                                  border: '1px solid var(--border-color)',
                                  fontSize: 11,
                                }}
                              >
                                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 2 }}>
                                  <strong style={{ color: 'var(--text-primary)' }}>Case #{tcIdx + 1}</strong>
                                  <span style={{ color: tc.hidden ? '#fbbf24' : '#34d399', fontWeight: 700, fontFamily: 'monospace' }}>
                                    {tc.hidden ? '🔒 HIDDEN' : '👁️ SAMPLE'}
                                  </span>
                                </div>
                                <div style={{ color: 'var(--text-muted)' }}>Input: <code>{tc.input.replaceAll('\n', ' ')}</code></div>
                                <div style={{ color: 'var(--text-muted)' }}>Expected: <code>{tc.expectedOutput}</code></div>
                              </div>
                            ))}
                          </div>
                        </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>

      {showQuestionBankDrawer && currentAsm && (
        <QuestionBankModal
          questions={bank.questions}
          assessmentTitle={currentAsm.title}
          onAdd={(ids) => onAddFromBank(currentAsm.id, ids)}
          onClose={() => setShowQuestionBankDrawer(false)}
        />
      )}

      {showAddQModal && currentAsm && (
        <QuestionFormModal
          onSave={(question) => onAddQuestion(currentAsm.id, question)}
          onClose={() => setShowAddQModal(false)}
        />
      )}

      {/* Create Assessment Modal */}
      {showCreateAsmModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.75)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 100,
            padding: 20,
          }}
        >
          <div
            className="glass-panel"
            style={{
              width: '100%',
              maxWidth: 540,
              borderRadius: 'var(--radius-md)',
              padding: 24,
              border: '1px solid var(--border-color)',
              background: 'var(--bg-card)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h3 style={{ fontSize: 18, fontWeight: 800, color: 'var(--text-primary)' }}>Create New Assessment</h3>
              <button
                onClick={() => setShowCreateAsmModal(false)}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleCreateAsm} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label htmlFor="start-with" style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>
                  Start with
                </label>
                <select
                  id="start-with"
                  value={templateId}
                  onChange={(e) => {
                    const chosen = bank.templates.find((t) => t.id === e.target.value);
                    setTemplateId(e.target.value);
                    if (!chosen) return;
                    setAsmTitle(chosen.title);
                    setAsmDesc(chosen.description);
                    setDuration(chosen.durationMinutes);
                  }}
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: 'var(--radius-xs)',
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)',
                    fontSize: 13,
                    marginTop: 4,
                  }}
                >
                  <option value="">An empty test</option>
                  {bank.templates.map((t) => {
                    const mcqs = t.questionIds.filter((id) => bank.questions.some((q) => q.id === id && isMcq(q))).length;
                    return (
                      <option key={t.id} value={t.id}>
                        {t.title}: {mcqs} MCQ and {t.questionIds.length - mcqs} coding
                      </option>
                    );
                  })}
                </select>
                <p style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                  You can add and remove questions after you create it.
                </p>
              </div>

              <div>
                <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>Assessment Title</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Backend Lead Coding Benchmark"
                  value={asmTitle}
                  onChange={(e) => setAsmTitle(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: 'var(--radius-xs)',
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)',
                    fontSize: 13,
                    marginTop: 4,
                  }}
                />
              </div>

              <div>
                <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>Description</label>
                <textarea
                  rows={3}
                  placeholder="Goals and instructions for the candidate..."
                  value={asmDesc}
                  onChange={(e) => setAsmDesc(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: 'var(--radius-xs)',
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)',
                    fontSize: 13,
                    marginTop: 4,
                  }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>Duration (Minutes)</label>
                  <input
                    type="number"
                    value={duration}
                    onChange={(e) => setDuration(Number(e.target.value))}
                    style={{
                      width: '100%',
                      padding: '8px 10px',
                      borderRadius: 'var(--radius-xs)',
                      background: 'var(--bg-input)',
                      border: '1px solid var(--border-color)',
                      color: 'var(--text-primary)',
                      fontSize: 13,
                      marginTop: 4,
                    }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>Passing Score (%)</label>
                  <input
                    type="number"
                    value={passingScore}
                    onChange={(e) => setPassingScore(Number(e.target.value))}
                    style={{
                      width: '100%',
                      padding: '8px 10px',
                      borderRadius: 'var(--radius-xs)',
                      background: 'var(--bg-input)',
                      border: '1px solid var(--border-color)',
                      color: 'var(--text-primary)',
                      fontSize: 13,
                      marginTop: 4,
                    }}
                  />
                </div>
              </div>

              <div>
                <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>Associate with Job Posting</label>
                <select
                  value={jobId}
                  onChange={(e) => setJobId(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: 'var(--radius-xs)',
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)',
                    fontSize: 13,
                    marginTop: 4,
                  }}
                >
                  {jobs.map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.title} ({j.department})
                    </option>
                  ))}
                </select>
              </div>

              <AllowPhones checked={phonesAllowed} disabled={loading} onChange={setPhonesAllowed} />

              <FormError message={error} />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 10 }}>
                <button
                  type="button"
                  onClick={() => setShowCreateAsmModal(false)}
                  style={{
                    padding: '8px 14px',
                    borderRadius: 'var(--radius-xs)',
                    background: 'transparent',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-secondary)',
                    fontSize: 12,
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="sharp-button"
                  style={{
                    padding: '8px 16px',
                    borderRadius: 'var(--radius-xs)',
                    background: 'var(--accent-primary)',
                    color: '#fff',
                    border: 'none',
                    fontSize: 12,
                    fontWeight: 700,
                  }}
                >
                  {loading ? 'Creating...' : 'Create Assessment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
