'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Play,
  Send,
  Clock,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  RotateCcw,
  Maximize2,
  Lock,
  ChevronRight,
  ShieldAlert,
} from 'lucide-react';
import {
  ExamSession,
  Assessment,
  CodeExecutionResponse,
  CODE_LANGUAGES,
  isMcq,
  MAX_STRIKES,
} from '@platform/shared';
import { QuestionText } from '../QuestionText';
import { McqAnswerPanel } from './McqAnswerPanel';
import { useChoices } from './useChoices';
import { ExamLanguage, useDrafts } from './useDrafts';
import { useProctoring } from './useProctoring';

interface ExamIDEViewProps {
  session: ExamSession;
  assessment: Assessment;
  onRunCode: (data: {
    questionId: string;
    language: string;
    sourceCode: string;
    customInput?: string;
  }) => Promise<CodeExecutionResponse>;
  onSubmitQuestion: (data: {
    questionId: string;
    language: string;
    sourceCode: string;
  }) => Promise<{ score: number; evalResult: CodeExecutionResponse }>;
  onFinishExam: () => Promise<void>;
}

export const ExamIDEView: React.FC<ExamIDEViewProps> = ({
  session,
  assessment,
  onRunCode,
  onSubmitQuestion,
  onFinishExam,
}) => {
  const [currentQIndex, setCurrentQIndex] = useState(0);
  const currentQuestion = assessment.questions[currentQIndex] || assessment.questions[0];

  const [bottomTab, setBottomTab] = useState<'testcases' | 'output'>('testcases');
  const [customInput, setCustomInput] = useState('');
  const [selectedTestCaseIndex, setSelectedTestCaseIndex] = useState(0);

  // Execution states
  const [runningCode, setRunningCode] = useState(false);
  const [submittingQuestion, setSubmittingQuestion] = useState(false);
  const [runResult, setRunResult] = useState<CodeExecutionResponse | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [questionScores, setQuestionScores] = useState<Record<string, number>>(() =>
    // The server gives no score for multiple choice.
    Object.fromEntries(
      Object.values(session.submissions).filter((s) => !s.selectedOptionIds).map((s) => [s.questionId, s.score]),
    ),
  );

  const [autoSubmitCountdown, setAutoSubmitCountdown] = useState(3);
  const [isFullscreenMode, setIsFullscreenMode] = useState(false);

  // Remaining Timer (in seconds)
  // The server sets the deadline. Its clock is used too, so a wrong clock on this device does not matter.
  const [deadline] = useState(
    () => Date.now() + Date.parse(session.expiresAt ?? '') - Date.parse(session.serverTime ?? ''),
  );
  const secondsLeft = useCallback(() => Math.max(0, Math.ceil((deadline - Date.now()) / 1000)), [deadline]);
  const [secondsRemaining, setSecondsRemaining] = useState(secondsLeft);
  const [showConfirmSubmit, setShowConfirmSubmit] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const editorRef = useRef<HTMLTextAreaElement | null>(null);

  // Code comes back after a reload: the last saved draft, or else the last submitted answer.
  const [submittedCode] = useState(() =>
    Object.fromEntries(Object.entries(session.submissions).filter(([, s]) => !s.selectedOptionIds)),
  );
  const drafts = useDrafts(session.id, assessment.questions, { ...submittedCode, ...session.drafts });
  const choices = useChoices(session.id, session.submissions);
  const language = drafts.languageOf(currentQuestion.id);
  const currentCode = drafts.codeOf(currentQuestion);

  const [finishing, setFinishing] = useState(false);
  const [finishError, setFinishError] = useState<string | null>(null);
  const finishStarted = useRef(false);
  const { save: saveCode } = drafts;
  const { save: saveChoices } = choices;
  const saveAnswers = useCallback(async () => {
    await Promise.all([saveCode(), saveChoices()]);
  }, [saveCode, saveChoices]);

  const isAnswered = (q: Assessment['questions'][number]) =>
    isMcq(q) ? choices.chosenOf(q.id).length > 0 : questionScores[q.id] !== undefined;
  const unansweredMcqs = assessment.questions.filter((q) => isMcq(q) && !isAnswered(q)).length;

  const goToQuestion = (index: number) => {
    setCurrentQIndex(index);
    setSelectedTestCaseIndex(0);
    setRunResult(null);
    setRunError(null);
  };

  const proctoring = useProctoring({
    sessionId: session.id,
    initial: session.proctoringSession,
    videoRef,
    editorRef,
    beforeReport: saveAnswers,
    onOver: () => void finish(),
  });
  const { strikes, trustScore, telemetry, endedByStrikes, stop: stopProctoring } = proctoring;
  const faceProblem = telemetry && (telemetry.cameraCovered || (telemetry.faceCheck === 'ON' && telemetry.faceCount !== 1));

  const finish = useCallback(async () => {
    if (finishStarted.current) return;
    finishStarted.current = true;
    setFinishing(true);
    setFinishError(null);
    stopProctoring();
    try {
      await saveAnswers();
      await onFinishExam();
    } catch (err: unknown) {
      finishStarted.current = false;
      setFinishError(err instanceof Error ? err.message : 'The exam could not be submitted.');
    }
  }, [onFinishExam, saveAnswers, stopProctoring]);

  // Optional Fullscreen Toggle Helper
  const toggleFullscreen = useCallback(() => {
    if (typeof document === 'undefined') return;
    if (!document.fullscreenElement) {
      const elem = document.documentElement as any;
      const reqFs =
        elem.requestFullscreen ||
        elem.webkitRequestFullscreen ||
        elem.mozRequestFullScreen ||
        elem.msRequestFullscreen;
      if (reqFs) {
        reqFs.call(elem).catch(() => {});
      }
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    }
  }, []);

  useEffect(() => {
    const onChange = () => setIsFullscreenMode(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  // The server has already ended the exam. This only gives the candidate time to read why.
  useEffect(() => {
    if (!endedByStrikes) return;
    const timer = setInterval(() => setAutoSubmitCountdown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(timer);
  }, [endedByStrikes]);
  useEffect(() => {
    if (autoSubmitCountdown === 0) void finish();
  }, [autoSubmitCountdown, finish]);

  // Countdown timer loop
  useEffect(() => {
    if (endedByStrikes) return;
    const timer = setInterval(() => {
      const left = secondsLeft();
      setSecondsRemaining(left);
      // The server accepts nothing after the deadline, so the last changes are saved just before it.
      if (left > 0 && left <= 2) void saveAnswers();
      if (left === 0) {
        clearInterval(timer);
        void finish();
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [endedByStrikes, finish, saveAnswers, secondsLeft]);

  const handleRun = async () => {
    setRunningCode(true);
    setBottomTab('output');
    setRunResult(null);
    setRunError(null);
    try {
      const res = await onRunCode({
        questionId: currentQuestion.id,
        language,
        sourceCode: currentCode,
        customInput: customInput ? customInput : undefined,
      });
      setRunResult(res);
    } catch (err: unknown) {
      setRunError(err instanceof Error ? err.message : 'Your code could not be run. Please try again.');
    } finally {
      setRunningCode(false);
    }
  };

  const handleSubmitSolution = async () => {
    setSubmittingQuestion(true);
    setBottomTab('output');
    setRunResult(null);
    setRunError(null);
    try {
      const res = await onSubmitQuestion({
        questionId: currentQuestion.id,
        language,
        sourceCode: currentCode,
      });
      setRunResult(res.evalResult);
      setQuestionScores((prev) => ({ ...prev, [currentQuestion.id]: res.score }));
    } catch (err: unknown) {
      setRunError(err instanceof Error ? err.message : 'Your code could not be run. Please try again.');
    } finally {
      setSubmittingQuestion(false);
    }
  };

  const handleManualFinish = () => {
    setShowConfirmSubmit(false);
    void finish();
  };

  const minutes = Math.floor(secondsRemaining / 60);
  const seconds = secondsRemaining % 60;
  const isTimeCritical = secondsRemaining < 300;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: 'calc(100vh - 70px)',
        background: '#0a0d14',
        overflow: 'hidden',
      }}
    >
      {/* Top Header Bar */}
      <header
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '10px 20px',
          background: '#0f141f',
          borderBottom: '1px solid #1e293b',
          zIndex: 20,
        }}
      >
        {/* Left: Assessment title & Question pills */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flex: 1, minWidth: 0, marginRight: 14 }}>
          <span
            title={assessment.title}
            style={{ fontWeight: 700, fontSize: 14, color: '#f1f5f9', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flexShrink: 0 }}
          >
            {assessment.title}
          </span>

          <div style={{ height: 16, width: 1, background: '#1e293b' }} />

          {/* Question Tabs */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, minWidth: 0 }}>
            {assessment.questions.map((q, idx) => {
              const isActive = currentQIndex === idx;
              const hasScore = isAnswered(q);
              return (
                <button
                  key={q.id}
                  onClick={() => goToQuestion(idx)}
                  aria-current={isActive}
                  title={`${isMcq(q) ? 'Multiple choice' : 'Coding'}, ${hasScore ? 'answered' : 'not answered yet'}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '5px 12px',
                    borderRadius: 6,
                    border: isActive ? '1px solid #3b82f6' : '1px solid transparent',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                    background: isActive
                      ? '#1e293b'
                      : hasScore
                      ? 'rgba(16, 185, 129, 0.1)'
                      : 'transparent',
                    color: isActive ? '#f8fafc' : hasScore ? '#34d399' : '#94a3b8',
                  }}
                >
                  <span>Q{idx + 1}</span>
                  {hasScore && <CheckCircle2 size={12} color="#10b981" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Strike Indicator, Proctoring Status, Timer, Submit */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
          {/* Warning Strikes Indicator */}
          <div
            title={`${strikes} of ${MAX_STRIKES} warnings. The exam ends at ${MAX_STRIKES}.`}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '5px 10px',
              borderRadius: 6,
              background: '#131926',
              border: `1px solid ${strikes >= 4 ? '#ef4444' : strikes >= 2 ? '#f59e0b' : '#1e293b'}`,
            }}
          >
            <span
              style={{
                fontSize: 12,
                fontWeight: 600,
                color: strikes >= 4 ? '#f87171' : strikes >= 2 ? '#fbbf24' : '#94a3b8',
              }}
            >
              Warnings: {strikes}/{MAX_STRIKES}
            </span>

            <div style={{ display: 'flex', gap: 3 }}>
              {Array.from({ length: MAX_STRIKES }).map((_, i) => (
                <span
                  key={i}
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: '50%',
                    background: i < strikes ? '#ef4444' : '#334155',
                  }}
                />
              ))}
            </div>
          </div>

          {/* Proctoring Status Pill */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '5px 10px',
              borderRadius: 6,
              background: '#131926',
              border: '1px solid #1e293b',
              fontSize: 12,
              fontWeight: 500,
              color: trustScore >= 70 ? '#94a3b8' : '#f87171',
            }}
          >
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: trustScore >= 70 && !proctoring.devicesOff ? '#10b981' : '#ef4444',
              }}
            />
            {!telemetry || telemetry.faceCheck === 'LOADING'
              ? 'Starting proctoring'
              : proctoring.devicesOff
                ? 'Camera or microphone off'
                : trustScore >= 70
                  ? 'Proctoring active'
                  : `${trustScore}% trust`}
          </div>

          {/* Timer */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '5px 10px',
              borderRadius: 6,
              background: isTimeCritical ? 'rgba(239, 68, 68, 0.15)' : '#131926',
              border: `1px solid ${isTimeCritical ? '#ef4444' : '#1e293b'}`,
              color: isTimeCritical ? '#f87171' : '#f1f5f9',
              fontWeight: 600,
              fontSize: 13,
              fontFamily: 'monospace',
            }}
          >
            <Clock size={14} color={isTimeCritical ? '#f87171' : '#94a3b8'} />
            {String(minutes).padStart(2, '0')}:{String(seconds).padStart(2, '0')}
          </div>

          {/* Optional Fullscreen Toggle */}
          <button
            onClick={toggleFullscreen}
            title={isFullscreenMode ? 'Exit Fullscreen' : 'Toggle Fullscreen Mode'}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              padding: '6px 10px',
              borderRadius: 6,
              background: '#131926',
              border: '1px solid #1e293b',
              color: isFullscreenMode ? '#38bdf8' : '#94a3b8',
              fontSize: 12,
              cursor: 'pointer',
            }}
          >
            <Maximize2 size={13} />
          </button>

          {/* Finish Exam Button */}
          <button
            onClick={() => setShowConfirmSubmit(true)}
            style={{
              padding: '6px 14px',
              borderRadius: 6,
              background: '#2563eb',
              border: 'none',
              color: '#fff',
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Finish Exam
          </button>
        </div>
      </header>

      {proctoring.devicesOff && !finishing && !endedByStrikes && (
        <div role="alert" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 20px', background: '#450a0a', color: '#fecaca', fontSize: 13 }}>
          <ShieldAlert size={16} />
          <span>Your camera or microphone is off. The hiring team will see how long it stays off.</span>
          <button
            onClick={() => void proctoring.reconnect()}
            style={{ padding: '5px 12px', borderRadius: 5, background: '#fecaca', border: 'none', color: '#450a0a', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
          >
            Turn it back on
          </button>
        </div>
      )}
      {proctoring.notice && !finishing && !endedByStrikes && (
        <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 20px', background: '#422006', color: '#fde68a', fontSize: 13 }}>
          <AlertTriangle size={16} />
          <span>{proctoring.notice} This is not counted as a warning.</span>
        </div>
      )}

      {/* Main Workspace Layout */}
      <div style={{ display: 'grid', gridTemplateColumns: '400px 1fr', flex: 1, overflow: 'hidden' }}>
        {/* Left Pane: Question Details & Test Controls */}
        <div
          style={{
            borderRight: '1px solid #1e293b',
            background: '#0d111a',
            display: 'flex',
            flexDirection: 'column',
            overflowY: 'auto',
            padding: '20px',
          }}
        >
          {/* Question Title */}
          <div style={{ marginBottom: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  padding: '2px 8px',
                  borderRadius: 4,
                  background: '#1e293b',
                  color:
                    currentQuestion.difficulty === 'Easy'
                      ? '#34d399'
                      : currentQuestion.difficulty === 'Medium'
                      ? '#fbbf24'
                      : '#f87171',
                }}
              >
                {currentQuestion.difficulty}
              </span>
              <span style={{ fontSize: 12, fontWeight: 600, color: '#94a3b8' }}>
                {currentQuestion.marks} Marks
              </span>
            </div>
            <h2 style={{ fontSize: 16, fontWeight: 700, color: '#f1f5f9' }}>
              {/* The title of a multiple choice question is for staff and can give the answer away. */}
              {isMcq(currentQuestion) ? `Question ${currentQIndex + 1}` : currentQuestion.title}
            </h2>
          </div>

          {/* Description */}
          <div style={{ fontSize: 13, color: '#94a3b8', lineHeight: 1.6, marginBottom: 16 }}>
            <div style={{ color: '#cbd5e1' }}>
              <QuestionText text={currentQuestion.description} />
            </div>
          </div>

          {/* Constraints */}
          {currentQuestion.constraints && (
            <div
              style={{
                marginBottom: 16,
                padding: 10,
                borderRadius: 6,
                background: '#131926',
                border: '1px solid #1e293b',
              }}
            >
              <h4 style={{ fontSize: 11, fontWeight: 600, color: '#64748b', marginBottom: 4, textTransform: 'uppercase' }}>
                Constraints
              </h4>
              <pre style={{ fontSize: 12, color: '#94a3b8', fontFamily: 'monospace' }}>
                {currentQuestion.constraints}
              </pre>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 'auto', paddingTop: 12 }}>
            {[
              { label: 'Previous', to: currentQIndex - 1 },
              { label: 'Next question', to: currentQIndex + 1 },
            ].map(({ label, to }) => (
              <button
                key={label}
                onClick={() => goToQuestion(to)}
                disabled={!assessment.questions[to]}
                style={{
                  padding: '7px 14px',
                  borderRadius: 6,
                  background: '#1e293b',
                  border: '1px solid #334155',
                  color: '#f1f5f9',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: assessment.questions[to] ? 'pointer' : 'default',
                  opacity: assessment.questions[to] ? 1 : 0.4,
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Right Pane: Code Editor & Execution Console */}
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%', position: 'relative' }}>
          {/* Floating Candidate Webcam PiP */}
          <div
            style={{
              position: 'absolute',
              top: 10,
              right: 10,
              width: 170,
              height: 115,
              borderRadius: 8,
              overflow: 'hidden',
              background: '#090d14',
              border: `1px solid ${
                proctoring.devicesOff || faceProblem ? '#ef4444' : '#334155'
              }`,
              boxShadow: '0 8px 24px rgba(0, 0, 0, 0.6)',
              zIndex: 15,
            }}
          >
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                transform: 'scaleX(-1)',
              }}
            />

            {/* Live Indicator Badges */}
            <div
              style={{
                position: 'absolute',
                bottom: 3,
                left: 3,
                right: 3,
                background: 'rgba(0,0,0,0.85)',
                borderRadius: 4,
                padding: '2px 5px',
                fontSize: 9,
                fontWeight: 600,
                display: 'flex',
                justifyContent: 'space-between',
              }}
            >
              <span style={{ color: proctoring.devicesOff || faceProblem ? '#f87171' : '#34d399' }}>
                {!telemetry?.cameraOn
                  ? 'CAMERA OFF'
                  : telemetry.cameraCovered
                    ? 'PICTURE IS BLACK'
                    : telemetry.faceCheck === 'LOADING'
                      ? 'STARTING'
                      : telemetry.faceCheck === 'OFF'
                        ? 'NO FACE CHECK'
                        : telemetry.faceCount === 0
                          ? 'NO FACE'
                          : telemetry.faceCount > 1
                            ? `${telemetry.faceCount} FACES`
                            : 'FACE SEEN'}
              </span>
              <span style={{ color: '#94a3b8' }}>
                {telemetry?.microphoneOn ? (telemetry.speech ? 'SPEECH?' : `MIC ${telemetry.audioLevel}%`) : 'MIC OFF'}
              </span>
            </div>
          </div>

          {isMcq(currentQuestion) ? (
            <McqAnswerPanel
              question={currentQuestion}
              chosen={choices.chosenOf(currentQuestion.id)}
              unsaved={choices.unsaved}
              onChoose={(optionIds) => choices.choose(currentQuestion.id, optionIds)}
            />
          ) : (
          <>
          {/* Editor Sub-Header */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '6px 14px',
              background: '#0e131d',
              borderBottom: '1px solid #1e293b',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <select
                aria-label="Language"
                value={language}
                onChange={(e) => drafts.setLanguageOf(currentQuestion, e.target.value as ExamLanguage)}
                style={{
                  padding: '4px 8px',
                  borderRadius: 5,
                  background: '#131926',
                  border: '1px solid #1e293b',
                  color: '#f1f5f9',
                  fontSize: 12,
                  fontWeight: 500,
                  cursor: 'pointer',
                }}
              >
                {Object.entries(CODE_LANGUAGES).map(([id, name]) => (
                  <option key={id} value={id}>{name}</option>
                ))}
              </select>

              <button
                onClick={() => drafts.reset(currentQuestion)}
                title="Reset code template"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  padding: '4px 8px',
                  borderRadius: 5,
                  background: 'transparent',
                  border: '1px solid #1e293b',
                  color: '#94a3b8',
                  fontSize: 11,
                  cursor: 'pointer',
                }}
              >
                <RotateCcw size={11} /> Reset
              </button>
            </div>

            <div style={{ fontSize: 11, color: '#64748b', marginRight: 180 }}>
              {drafts.unsaved ? 'Saving...' : 'All code saved'}
            </div>
          </div>

          {/* Editor Area */}
          <div style={{ flex: 1, position: 'relative', display: 'flex', background: '#0a0d14' }}>
            <div
              style={{
                width: 38,
                padding: '14px 0',
                textAlign: 'center',
                color: '#334155',
                fontSize: 12,
                fontFamily: 'monospace',
                userSelect: 'none',
                lineHeight: 1.6,
                borderRight: '1px solid #162032',
              }}
            >
              {Array.from({ length: 24 }).map((_, i) => (
                <div key={i}>{i + 1}</div>
              ))}
            </div>

            <textarea
              value={currentCode}
              ref={editorRef}
              aria-label="Code editor"
              onChange={(e) => {
                const { inputType } = e.nativeEvent as InputEvent;
                if (proctoring.acceptsChange(currentCode, e.target.value, inputType)) {
                  drafts.setCodeOf(currentQuestion, e.target.value);
                }
              }}
              spellCheck={false}
              style={{
                flex: 1,
                padding: '14px',
                background: 'transparent',
                border: 'none',
                outline: 'none',
                color: '#f1f5f9',
                fontSize: 13,
                fontFamily: 'JetBrains Mono, monospace',
                lineHeight: 1.6,
                resize: 'none',
              }}
            />
          </div>

          {/* Bottom Execution Console */}
          <div
            style={{
              height: 220,
              background: '#0e131d',
              borderTop: '1px solid #1e293b',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            {/* Console Action Bar */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '6px 12px',
                borderBottom: '1px solid #1e293b',
                background: '#0b0f17',
              }}
            >
              <div style={{ display: 'flex', gap: 4 }}>
                <button
                  onClick={() => setBottomTab('testcases')}
                  style={{
                    padding: '4px 10px',
                    borderRadius: 5,
                    border: 'none',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                    background: bottomTab === 'testcases' ? '#1e293b' : 'transparent',
                    color: bottomTab === 'testcases' ? '#f1f5f9' : '#94a3b8',
                  }}
                >
                  Test Cases
                </button>
                <button
                  onClick={() => setBottomTab('output')}
                  style={{
                    padding: '4px 10px',
                    borderRadius: 5,
                    border: 'none',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                    background: bottomTab === 'output' ? '#1e293b' : 'transparent',
                    color: bottomTab === 'output' ? '#f1f5f9' : '#94a3b8',
                  }}
                >
                  Console Output
                </button>
              </div>

              {/* Run & Submit */}
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  onClick={handleRun}
                  disabled={runningCode || submittingQuestion}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '5px 12px',
                    borderRadius: 5,
                    background: '#1e293b',
                    border: '1px solid #334155',
                    color: '#f1f5f9',
                    fontSize: 12,
                    fontWeight: 500,
                    cursor: 'pointer',
                  }}
                >
                  <Play size={12} color="#34d399" />
                  {runningCode ? 'Running...' : 'Run Code'}
                </button>

                <button
                  onClick={handleSubmitSolution}
                  disabled={runningCode || submittingQuestion}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '5px 14px',
                    borderRadius: 5,
                    background: '#2563eb',
                    border: 'none',
                    color: '#fff',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <Send size={12} />
                  {submittingQuestion ? 'Evaluating...' : 'Submit Solution'}
                </button>
              </div>
            </div>

            {/* Console Content Area */}
            <div style={{ flex: 1, padding: 12, overflowY: 'auto', fontSize: 12 }}>
              {bottomTab === 'testcases' ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {currentQuestion.testCases.map((tc, idx) => (
                      <button
                        key={tc.id}
                        onClick={() => setSelectedTestCaseIndex(idx)}
                        style={{
                          padding: '3px 8px',
                          borderRadius: 4,
                          fontSize: 11,
                          fontWeight: 500,
                          border: 'none',
                          cursor: 'pointer',
                          background: selectedTestCaseIndex === idx ? '#1e293b' : '#131926',
                          color: selectedTestCaseIndex === idx ? '#f8fafc' : '#94a3b8',
                        }}
                      >
                        Case #{idx + 1}
                      </button>
                    ))}
                  </div>

                  {currentQuestion.testCases[selectedTestCaseIndex] && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                      <div>
                        <span style={{ color: '#64748b', fontSize: 11 }}>Input:</span>
                        <pre
                          style={{
                            padding: 6,
                            borderRadius: 4,
                            background: '#090d14',
                            border: '1px solid #1e293b',
                            color: '#f1f5f9',
                            marginTop: 2,
                            fontFamily: 'monospace',
                          }}
                        >
                          {currentQuestion.testCases[selectedTestCaseIndex].input}
                        </pre>
                      </div>
                      <div>
                        <span style={{ color: '#64748b', fontSize: 11 }}>Expected Output:</span>
                        <pre
                          style={{
                            padding: 6,
                            borderRadius: 4,
                            background: '#090d14',
                            border: '1px solid #1e293b',
                            color: '#34d399',
                            marginTop: 2,
                            fontFamily: 'monospace',
                          }}
                        >
                          {currentQuestion.testCases[selectedTestCaseIndex].expectedOutput}
                        </pre>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div>
                  {runError ? (
                    <p role="alert" style={{ color: '#f87171' }}>{runError}</p>
                  ) : runResult ? (
                    <div>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          marginBottom: 8,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span
                            style={{
                              padding: '2px 6px',
                              borderRadius: 4,
                              fontWeight: 600,
                              background: runResult.allPassed ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                              color: runResult.allPassed ? '#34d399' : '#f87171',
                            }}
                          >
                            {runResult.allPassed
                              ? 'ALL TEST CASES PASSED'
                              : `${runResult.passedCount}/${runResult.totalCount} PASSED`}
                          </span>
                          <span style={{ color: '#64748b' }}>
                            Runtime: <strong style={{ color: '#f1f5f9' }}>{runResult.executionMs} ms</strong>
                          </span>
                        </div>
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {runResult.testCaseResults.map((tc, idx) => (
                          <div
                            key={idx}
                            style={{
                              padding: '5px 8px',
                              borderRadius: 4,
                              background: '#131926',
                              border: '1px solid #1e293b',
                              display: 'flex',
                              flexWrap: 'wrap',
                              gap: '4px 12px',
                              justifyContent: 'space-between',
                            }}
                          >
                            <span style={{ color: tc.passed ? '#34d399' : '#f87171', fontWeight: 500 }}>
                              {tc.passed ? '✓' : '✗'} Case #{idx + 1} {tc.hidden ? '(Hidden)' : ''}
                            </span>
                            {/* An error can have several lines. A compile error is the same for every case, so it is shown once. */}
                            {!tc.hidden && tc.error && tc.error !== runResult.testCaseResults[idx - 1]?.error && (
                              <pre style={{ width: '100%', margin: 0, color: '#fca5a5', fontFamily: 'JetBrains Mono, monospace', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                                {tc.error}
                              </pre>
                            )}
                            {!tc.hidden && !tc.error && (
                              <span style={{ color: '#94a3b8' }}>
                                Output: <code style={{ color: '#f1f5f9' }}>{tc.actualOutput}</code>
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div style={{ color: '#64748b', textAlign: 'center', paddingTop: 20 }}>
                      Run or submit code to view execution benchmarks.
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
          </>
          )}
        </div>
      </div>

      {/* Warning Strike Modal (Strikes 1 to 4) */}
      {proctoring.warning && !endedByStrikes && !finishing && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.75)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 100,
            padding: 20,
          }}
        >
          <div
            style={{
              maxWidth: 440,
              padding: 24,
              textAlign: 'center',
              background: '#131926',
              border: '1px solid #334155',
              borderRadius: 12,
              boxShadow: '0 10px 40px rgba(0, 0, 0, 0.8)',
            }}
          >
            <AlertTriangle size={32} color="#f59e0b" style={{ margin: '0 auto 10px' }} />

            <h3 style={{ fontSize: 16, fontWeight: 700, marginBottom: 6, color: '#f1f5f9' }}>
              Proctoring Warning ({strikes}/{MAX_STRIKES})
            </h3>

            <p style={{ fontSize: 13, color: '#cbd5e1', marginBottom: 14, lineHeight: 1.5 }}>
              {proctoring.warning}
            </p>

            <div
              style={{
                background: '#0a0d14',
                padding: '10px',
                borderRadius: 6,
                marginBottom: 16,
                border: '1px solid #1e293b',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 6, color: '#64748b' }}>
                <span>Strikes: {strikes} of {MAX_STRIKES}</span>
                <span style={{ color: '#f87171' }}>{MAX_STRIKES - strikes} Warnings Left</span>
              </div>
              <div style={{ display: 'flex', gap: 4 }}>
                {Array.from({ length: MAX_STRIKES }).map((_, i) => (
                  <div
                    key={i}
                    style={{
                      flex: 1,
                      height: 5,
                      borderRadius: 3,
                      background: i < strikes ? '#ef4444' : '#1e293b',
                    }}
                  />
                ))}
              </div>
            </div>

            <button
              onClick={proctoring.dismissWarning}
              style={{
                width: '100%',
                padding: '10px 20px',
                borderRadius: 6,
                background: '#2563eb',
                border: 'none',
                color: '#fff',
                fontWeight: 600,
                fontSize: 13,
                cursor: 'pointer',
              }}
            >
              Acknowledge & Continue ({MAX_STRIKES - strikes} Left)
            </button>
          </div>
        </div>
      )}

      {/* 5-Strike Auto-Termination Modal */}
      {endedByStrikes && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(10, 13, 20, 0.98)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 300,
            padding: 20,
            textAlign: 'center',
          }}
        >
          <div
            style={{
              maxWidth: 480,
              padding: 32,
              background: '#131926',
              border: '1px solid #ef4444',
              borderRadius: 12,
              boxShadow: '0 10px 50px rgba(0, 0, 0, 0.9)',
            }}
          >
            <ShieldAlert size={40} color="#ef4444" style={{ margin: '0 auto 12px' }} />

            <h1 style={{ fontSize: 20, fontWeight: 700, color: '#f87171', marginBottom: 6 }}>
              Assessment Auto-Terminated
            </h1>

            <p style={{ fontSize: 13, color: '#94a3b8', marginBottom: 16, lineHeight: 1.5 }}>
              The maximum of <strong>5 proctoring violations</strong> has been reached, so this assessment has ended. The answers you saved have been sent to the hiring team.
            </p>

            <div
              style={{
                padding: '12px',
                borderRadius: 6,
                background: '#0a0d14',
                border: '1px solid #1e293b',
                marginBottom: 20,
                textAlign: 'left',
                fontSize: 12,
              }}
            >
              <div style={{ color: '#64748b', marginBottom: 4 }}>STATUS:</div>
              <div style={{ color: '#f87171', display: 'flex', justifyContent: 'space-between', marginBottom: 2 }}>
                <span>Violations Count:</span>
                <strong>5 / 5 (Limit Reached)</strong>
              </div>
              <div style={{ color: '#34d399', display: 'flex', justifyContent: 'space-between', marginBottom: 2 }}>
                <span>Camera & Mic:</span>
                <strong>Turned Off</strong>
              </div>
              <div style={{ color: '#38bdf8', display: 'flex', justifyContent: 'space-between' }}>
                <span>Submitting Session:</span>
                <strong>{autoSubmitCountdown}s</strong>
              </div>
            </div>

            <button
              onClick={() => void finish()}
              style={{
                width: '100%',
                padding: '12px',
                borderRadius: 6,
                background: '#ef4444',
                border: 'none',
                color: '#fff',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {autoSubmitCountdown ? `Continue (${autoSubmitCountdown}s)` : 'Submitting...'}
            </button>
          </div>
        </div>
      )}

      {/* Confirm Finish Modal */}
      {showConfirmSubmit && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.75)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 100,
            padding: 20,
          }}
        >
          <div
            style={{
              maxWidth: 440,
              padding: 24,
              background: '#131926',
              border: '1px solid #1e293b',
              borderRadius: 12,
            }}
          >
            <h3 style={{ fontSize: 16, fontWeight: 700, marginBottom: 6, color: '#f1f5f9' }}>
              Finalize & Submit Assessment?
            </h3>
            <p style={{ fontSize: 13, color: '#94a3b8', marginBottom: 20 }}>
              {unansweredMcqs > 0 && (
                <strong style={{ color: '#fbbf24' }}>
                  {unansweredMcqs} multiple choice {unansweredMcqs === 1 ? 'question has' : 'questions have'} no answer yet.{' '}
                </strong>
              )}
              You cannot come back after this. Code you have not submitted yet will be graded as it is now. Your camera and microphone will be turned off.
            </p>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                onClick={() => setShowConfirmSubmit(false)}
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
                Go Back
              </button>
              <button
                onClick={handleManualFinish}
                style={{
                  padding: '8px 16px',
                  borderRadius: 6,
                  background: '#2563eb',
                  border: 'none',
                  color: '#fff',
                  fontWeight: 600,
                  fontSize: 12,
                  cursor: 'pointer',
                }}
              >
                Yes, Submit
              </button>
            </div>
          </div>
        </div>
      )}

      {finishing && (
        <div
          role="alert"
          style={{ position: 'fixed', inset: 0, background: 'rgba(10, 13, 20, 0.95)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, zIndex: 400, color: '#f1f5f9', fontSize: 14 }}
        >
          {finishError ? (
            <>
              <p>{finishError}</p>
              <p style={{ color: '#94a3b8', fontSize: 13 }}>Your saved answers are safe. Check your connection and try again.</p>
              <button
                onClick={() => void finish()}
                style={{ padding: '8px 16px', borderRadius: 6, background: '#2563eb', border: 'none', color: '#fff', fontWeight: 600, cursor: 'pointer' }}
              >
                Try again
              </button>
            </>
          ) : (
            <p>Submitting your exam and grading your answers...</p>
          )}
        </div>
      )}
    </div>
  );
};
