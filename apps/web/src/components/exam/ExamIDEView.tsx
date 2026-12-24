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
  isWritten,
  MAX_STRIKES,
  Submission,
} from '@platform/shared';
import { isTouchDevice } from '../../lib/device';
import { QuestionText } from '../QuestionText';
import { McqAnswerPanel } from './McqAnswerPanel';
import { WrittenAnswerPanel } from './WrittenAnswerPanel';
import { useChoices } from './useChoices';
import { useWrittenAnswers } from './useWrittenAnswers';
import { ExamLanguage, useDrafts } from './useDrafts';
import { CodeKeys } from './CodeKeys';
import { useProctoring } from './useProctoring';

const LANGUAGES = Object.entries(CODE_LANGUAGES) as [ExamLanguage, string][];

const TYPE_NAMES = { MCQ: 'Multiple choice', WRITTEN: 'Written answer', CODING: 'Coding' };
const isCode = (submission: Submission) => !submission.selectedOptionIds && submission.writtenAnswer === undefined;

const STRAIGHT: Record<string, string> = { '\u2018': "'", '\u2019': "'", '\u201c': '"', '\u201d': '"', '\u2014': '--' };
/** Phone keyboards turn quotes and double hyphens into typographic ones, which break code. */
const straighten = (text: string) => text.replace(/[\u2018\u2019\u201c\u201d\u2014]/g, (c) => STRAIGHT[c]);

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
    // The server gives no score for multiple choice and written answers.
    Object.fromEntries(
      Object.values(session.submissions).filter(isCode).map((s) => [s.questionId, s.score]),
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
    Object.fromEntries(Object.entries(session.submissions).filter(([, s]) => isCode(s))),
  );
  const drafts = useDrafts(session.id, assessment.questions, { ...submittedCode, ...session.drafts });
  const choices = useChoices(session.id, session.submissions);
  const written = useWrittenAnswers(session.id, session.submissions);
  const language = drafts.languageOf(currentQuestion.id);
  const currentCode = drafts.codeOf(currentQuestion);

  const [finishing, setFinishing] = useState(false);
  const [finishError, setFinishError] = useState<string | null>(null);
  const finishStarted = useRef(false);
  const { save: saveCode } = drafts;
  const { save: saveChoices } = choices;
  const { save: saveWritten } = written;
  const saveAnswers = useCallback(async () => {
    await Promise.all([saveCode(), saveChoices(), saveWritten()]);
  }, [saveCode, saveChoices, saveWritten]);

  const isAnswered = (q: Assessment['questions'][number]) =>
    isMcq(q)
      ? choices.chosenOf(q.id).length > 0
      : isWritten(q)
        ? written.textOf(q.id).trim() !== ''
        : questionScores[q.id] !== undefined;
  // Code that was not submitted is graded anyway, so it is left out.
  const unanswered = assessment.questions.filter((q) => (isMcq(q) || isWritten(q)) && !isAnswered(q)).length;

  const goToQuestion = (index: number) => {
    setCurrentQIndex(index);
    window.scrollTo(0, 0);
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

  // The device check before this may have been scrolled down.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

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
    <div className="exam-screen" style={{ background: 'var(--bg-input)' }}>
      {/* Top Header Bar */}
      <header
        className="exam-header"
        style={{
          background: 'var(--bg-secondary)',
          borderBottom: '1px solid var(--border-color)',
          zIndex: 20,
        }}
      >
        {/* Left: Assessment title & Question pills */}
        <div className="exam-header-questions">
          <span
            className="exam-wide-only"
            title={assessment.title}
            style={{ fontWeight: 700, fontSize: 15, color: 'var(--text-primary)', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flexShrink: 0 }}
          >
            {assessment.title}
          </span>

          <div className="exam-wide-only" style={{ height: 16, width: 1, background: 'var(--bg-active)' }} />

          {/* Question Tabs */}
          <div className="exam-question-tabs">
            {assessment.questions.map((q, idx) => {
              const isActive = currentQIndex === idx;
              const hasScore = isAnswered(q);
              return (
                <button
                  key={q.id}
                  onClick={() => goToQuestion(idx)}
                  aria-current={isActive}
                  title={`${TYPE_NAMES[q.type ?? 'CODING']}, ${hasScore ? 'answered' : 'not answered yet'}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '5px 12px',
                    borderRadius: 6,
                    border: isActive ? '1px solid var(--accent-primary)' : '1px solid transparent',
                    fontSize: 14,
                    fontWeight: 600,
                    cursor: 'pointer',
                    background: isActive
                      ? 'var(--bg-active)'
                      : hasScore
                      ? 'var(--tint-success)'
                      : 'transparent',
                    color: isActive ? 'var(--text-primary)' : hasScore ? 'var(--text-success)' : 'var(--text-secondary)',
                  }}
                >
                  <span>Q{idx + 1}</span>
                  {hasScore && <CheckCircle2 size={12} color="var(--text-success)" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Strike Indicator, Proctoring Status, Timer, Submit */}
        <div className="exam-header-status">
          {/* Warning Strikes Indicator */}
          <div
            title={`${strikes} of ${MAX_STRIKES} warnings. The exam ends at ${MAX_STRIKES}.`}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '5px 10px',
              borderRadius: 6,
              background: 'var(--bg-card)',
              border: `1px solid ${strikes >= 4 ? 'var(--accent-danger)' : strikes >= 2 ? 'var(--accent-warning)' : 'var(--border-color)'}`,
            }}
          >
            <span
              style={{
                fontSize: 14,
                fontWeight: 600,
                color: strikes >= 4 ? 'var(--text-danger)' : strikes >= 2 ? 'var(--text-warning)' : 'var(--text-secondary)',
              }}
            >
              Warnings: {strikes}/{MAX_STRIKES}
            </span>

            <div className="exam-warning-dots">
              {Array.from({ length: MAX_STRIKES }).map((_, i) => (
                <span
                  key={i}
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: '50%',
                    background: i < strikes ? 'var(--accent-danger)' : 'var(--border-strong)',
                  }}
                />
              ))}
            </div>
          </div>

          {/* Proctoring Status Pill */}
          <div
            className="exam-wide-only"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '5px 10px',
              borderRadius: 6,
              background: 'var(--bg-card)',
              border: '1px solid var(--border-color)',
              fontSize: 14,
              fontWeight: 500,
              color: trustScore >= 70 ? 'var(--text-secondary)' : 'var(--text-danger)',
            }}
          >
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: trustScore >= 70 && !proctoring.devicesOff ? 'var(--accent-success)' : 'var(--accent-danger)',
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
              background: isTimeCritical ? 'var(--tint-danger)' : 'var(--bg-card)',
              border: `1px solid ${isTimeCritical ? 'var(--accent-danger)' : 'var(--border-color)'}`,
              color: isTimeCritical ? 'var(--text-danger)' : 'var(--text-primary)',
              fontWeight: 600,
              fontSize: 14,
              fontFamily: 'monospace',
            }}
          >
            <Clock size={14} color={isTimeCritical ? 'var(--text-danger)' : 'var(--text-secondary)'} />
            {String(minutes).padStart(2, '0')}:{String(seconds).padStart(2, '0')}
          </div>

          {/* Optional Fullscreen Toggle */}
          <button
            className="exam-wide-only"
            onClick={toggleFullscreen}
            title={isFullscreenMode ? 'Exit Fullscreen' : 'Toggle Fullscreen Mode'}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              padding: '6px 10px',
              borderRadius: 6,
              background: 'var(--bg-card)',
              border: '1px solid var(--border-color)',
              color: isFullscreenMode ? 'var(--text-info)' : 'var(--text-secondary)',
              fontSize: 14,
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
              background: 'var(--accent-fill)',
              border: 'none',
              color: 'var(--on-accent)',
              fontSize: 14,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Finish<span className="exam-wide-only"> exam</span>
          </button>
        </div>
      </header>

      {proctoring.devicesOff && !finishing && !endedByStrikes && (
        <div role="alert" className="exam-notice" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 20px', background: '#450a0a', color: '#fecaca', fontSize: 14 }}>
          <ShieldAlert size={16} />
          <span>Your camera or microphone is off. The hiring team will see how long it stays off.</span>
          <button
            onClick={() => void proctoring.reconnect()}
            style={{ padding: '5px 12px', borderRadius: 5, background: '#fecaca', border: 'none', color: '#450a0a', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}
          >
            Turn it back on
          </button>
        </div>
      )}
      {proctoring.notice && !finishing && !endedByStrikes && (
        <div role="status" className="exam-notice" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 20px', background: '#422006', color: '#fde68a', fontSize: 14 }}>
          <AlertTriangle size={16} />
          <span>{proctoring.notice} This is not counted as a warning.</span>
        </div>
      )}

      {/* Main Workspace Layout */}
      <div className="exam-workspace">
        {/* Left Pane: Question Details & Test Controls */}
        <div
          className="exam-question"
          style={{
            borderRight: '1px solid var(--border-color)',
            background: 'var(--bg-secondary)',
          }}
        >
          {/* Question Title */}
          <div style={{ marginBottom: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <span
                style={{
                  fontSize: 13,
                  fontWeight: 600,
                  padding: '2px 8px',
                  borderRadius: 4,
                  background: 'var(--bg-active)',
                  color:
                    currentQuestion.difficulty === 'Easy'
                      ? 'var(--text-success)'
                      : currentQuestion.difficulty === 'Medium'
                      ? 'var(--text-warning)'
                      : 'var(--text-danger)',
                }}
              >
                {currentQuestion.difficulty}
              </span>
              <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-secondary)' }}>
                {currentQuestion.marks} marks
              </span>
            </div>
            <h2 style={{ fontSize: 19, fontWeight: 700, color: 'var(--text-primary)' }}>
              {currentQuestion.title}
            </h2>
          </div>

          {/* Description */}
          <div style={{ fontSize: 14, color: 'var(--text-secondary)', lineHeight: 1.6, marginBottom: 16 }}>
            <div style={{ color: 'var(--text-primary)' }}>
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
                background: 'var(--bg-card)',
                border: '1px solid var(--border-color)',
              }}
            >
              <h4 style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 4 }}>
                Constraints
              </h4>
              <pre style={{ fontSize: 14, color: 'var(--text-secondary)', fontFamily: 'monospace' }}>
                {currentQuestion.constraints}
              </pre>
            </div>
          )}

          <div className="exam-steps">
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
                  background: 'var(--bg-active)',
                  border: '1px solid var(--border-strong)',
                  color: 'var(--text-primary)',
                  fontSize: 14,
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
        <div className="exam-answer">
          {/* Floating Candidate Webcam PiP */}
          <div
            className="exam-camera"
            style={{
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
              <span className="exam-wide-only" style={{ color: '#94a3b8' }}>
                {telemetry?.microphoneOn ? (telemetry.speech ? 'SPEECH?' : `MIC ${telemetry.audioLevel}%`) : 'MIC OFF'}
              </span>
            </div>
          </div>

          {isMcq(currentQuestion) ? (
            <McqAnswerPanel
              question={currentQuestion}
              chosen={choices.chosenOf(currentQuestion.id)}
              explanation={choices.explanationOf(currentQuestion.id)}
              unsaved={choices.unsaved}
              onChoose={(optionIds) => choices.choose(currentQuestion.id, optionIds)}
              onExplain={(text) => choices.explain(currentQuestion.id, text)}
              explanationRef={editorRef}
              acceptsChange={proctoring.acceptsChange}
            />
          ) : isWritten(currentQuestion) ? (
            <WrittenAnswerPanel
              questionId={currentQuestion.id}
              text={written.textOf(currentQuestion.id)}
              unsaved={written.unsaved}
              onWrite={(text) => written.write(currentQuestion.id, text)}
              answerRef={editorRef}
              acceptsChange={proctoring.acceptsChange}
            />
          ) : (
          <>
          {/* Editor Sub-Header */}
          <div
            className="exam-editor-bar"
            style={{
              background: 'var(--bg-secondary)',
              borderBottom: '1px solid var(--border-color)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {/* Buttons, because opening a list takes focus from the page on some phones, which looks like leaving it. */}
              <div role="group" aria-label="Language" style={{ display: 'flex', flexWrap: 'wrap', borderRadius: 5, background: 'var(--bg-card)', border: '1px solid var(--border-color)', overflow: 'hidden' }}>
                {LANGUAGES.map(([id, name]) => (
                  <button
                    key={id}
                    onClick={() => drafts.setLanguageOf(currentQuestion, id)}
                    aria-pressed={language === id}
                    style={{
                      padding: '4px 10px',
                      background: language === id ? 'var(--bg-active)' : 'transparent',
                      border: 'none',
                      color: language === id ? 'var(--text-primary)' : 'var(--text-secondary)',
                      fontSize: 14,
                      fontWeight: 500,
                      cursor: 'pointer',
                    }}
                  >
                    {name}
                  </button>
                ))}
              </div>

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
                  border: '1px solid var(--border-color)',
                  color: 'var(--text-secondary)',
                  fontSize: 13,
                  cursor: 'pointer',
                }}
              >
                <RotateCcw size={11} /> Reset
              </button>
            </div>

            <div className="exam-saved" style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              {drafts.unsaved ? 'Saving...' : 'All code saved'}
            </div>
          </div>

          {/* Editor Area */}
          <div className="exam-editor" style={{ background: 'var(--bg-input)' }}>
            <div
              className="exam-wide-only"
              style={{
                width: 38,
                padding: '14px 0',
                textAlign: 'center',
                color: 'var(--text-muted)',
                fontSize: 13,
                fontFamily: 'JetBrains Mono, monospace',
                userSelect: 'none',
                lineHeight: 1.6,
                borderRight: '1px solid var(--border-color)',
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
                const editor = e.target;
                const { inputType } = e.nativeEvent as InputEvent;
                if (!proctoring.acceptsChange(currentCode, editor.value, inputType, editor.selectionStart)) return;
                if (isTouchDevice() && straighten(currentCode) === currentCode && straighten(editor.value) !== editor.value) {
                  const caret = straighten(editor.value.slice(0, editor.selectionStart)).length;
                  editor.value = straighten(editor.value);
                  editor.setSelectionRange(caret, caret);
                }
                drafts.setCodeOf(currentQuestion, editor.value);
              }}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              autoComplete="off"
              className="exam-code"
              style={{
                background: 'transparent',
                border: 'none',
                outline: 'none',
                color: 'var(--text-primary)',
                fontFamily: 'JetBrains Mono, monospace',
                lineHeight: 1.6,
                resize: 'none',
              }}
            />
          </div>
          <CodeKeys editorRef={editorRef} onType={(code) => drafts.setCodeOf(currentQuestion, code)} />

          {/* Bottom Execution Console */}
          <div
            className="exam-console"
            style={{
              background: 'var(--bg-secondary)',
              borderTop: '1px solid var(--border-color)',
            }}
          >
            {/* Console Action Bar */}
            <div
              className="exam-console-bar"
              style={{
                borderBottom: '1px solid var(--border-color)',
                background: 'var(--bg-secondary)',
              }}
            >
              <div style={{ display: 'flex', gap: 4 }}>
                <button
                  onClick={() => setBottomTab('testcases')}
                  style={{
                    padding: '4px 10px',
                    borderRadius: 5,
                    border: 'none',
                    fontSize: 14,
                    fontWeight: 600,
                    cursor: 'pointer',
                    background: bottomTab === 'testcases' ? 'var(--bg-active)' : 'transparent',
                    color: bottomTab === 'testcases' ? 'var(--text-primary)' : 'var(--text-secondary)',
                  }}
                >
                  Test cases
                </button>
                <button
                  onClick={() => setBottomTab('output')}
                  style={{
                    padding: '4px 10px',
                    borderRadius: 5,
                    border: 'none',
                    fontSize: 14,
                    fontWeight: 600,
                    cursor: 'pointer',
                    background: bottomTab === 'output' ? 'var(--bg-active)' : 'transparent',
                    color: bottomTab === 'output' ? 'var(--text-primary)' : 'var(--text-secondary)',
                  }}
                >
                  Output
                </button>
              </div>

              {/* Run & Submit */}
              <div className="exam-run" style={{ display: 'flex', gap: 6 }}>
                <button
                  onClick={handleRun}
                  disabled={runningCode || submittingQuestion}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '5px 12px',
                    borderRadius: 5,
                    background: 'var(--bg-active)',
                    border: '1px solid var(--border-strong)',
                    color: 'var(--text-primary)',
                    fontSize: 14,
                    fontWeight: 500,
                    cursor: 'pointer',
                  }}
                >
                  <Play size={12} color="var(--text-success)" />
                  {runningCode ? 'Running...' : 'Run code'}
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
                    background: 'var(--accent-fill)',
                    border: 'none',
                    color: 'var(--on-accent)',
                    fontSize: 14,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <Send size={12} />
                  {submittingQuestion ? 'Checking...' : 'Submit answer'}
                </button>
              </div>
            </div>

            {/* Console Content Area */}
            <div style={{ flex: 1, padding: 12, overflowY: 'auto', fontSize: 14 }}>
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
                          fontSize: 13,
                          fontWeight: 500,
                          border: 'none',
                          cursor: 'pointer',
                          background: selectedTestCaseIndex === idx ? 'var(--bg-active)' : 'var(--bg-card)',
                          color: selectedTestCaseIndex === idx ? 'var(--text-primary)' : 'var(--text-secondary)',
                        }}
                      >
                        Case #{idx + 1}
                      </button>
                    ))}
                  </div>

                  {currentQuestion.testCases[selectedTestCaseIndex] && (
                    <div className="exam-case">
                      <div>
                        <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>Input</span>
                        <pre
                          style={{
                            padding: 6,
                            borderRadius: 4,
                            background: 'var(--bg-input)',
                            border: '1px solid var(--border-color)',
                            color: 'var(--text-primary)',
                            marginTop: 2,
                            fontFamily: 'monospace',
                          }}
                        >
                          {currentQuestion.testCases[selectedTestCaseIndex].input}
                        </pre>
                      </div>
                      <div>
                        <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>Expected output</span>
                        <pre
                          style={{
                            padding: 6,
                            borderRadius: 4,
                            background: 'var(--bg-input)',
                            border: '1px solid var(--border-color)',
                            color: 'var(--text-success)',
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
                    <p role="alert" style={{ color: 'var(--text-danger)' }}>{runError}</p>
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
                              background: runResult.allPassed ? 'var(--tint-success)' : 'var(--tint-danger)',
                              color: runResult.allPassed ? 'var(--text-success)' : 'var(--text-danger)',
                            }}
                          >
                            {runResult.allPassed
                              ? 'All test cases passed'
                              : `${runResult.passedCount}/${runResult.totalCount} passed`}
                          </span>
                          <span style={{ color: 'var(--text-muted)' }}>
                            Runtime: <strong style={{ color: 'var(--text-primary)' }}>{runResult.executionMs} ms</strong>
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
                              background: 'var(--bg-card)',
                              border: '1px solid var(--border-color)',
                              display: 'flex',
                              flexWrap: 'wrap',
                              gap: '4px 12px',
                              justifyContent: 'space-between',
                            }}
                          >
                            <span style={{ color: tc.passed ? 'var(--text-success)' : 'var(--text-danger)', fontWeight: 500 }}>
                              {tc.passed ? '✓' : '✗'} Case #{idx + 1} {tc.hidden ? '(Hidden)' : ''}
                            </span>
                            {/* An error can have several lines. A compile error is the same for every case, so it is shown once. */}
                            {!tc.hidden && tc.error && tc.error !== runResult.testCaseResults[idx - 1]?.error && (
                              <pre style={{ width: '100%', margin: 0, color: 'var(--text-danger)', fontFamily: 'JetBrains Mono, monospace', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                                {tc.error}
                              </pre>
                            )}
                            {!tc.hidden && !tc.error && (
                              <span style={{ color: 'var(--text-secondary)' }}>
                                Output: <code style={{ color: 'var(--text-primary)' }}>{tc.actualOutput}</code>
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div style={{ color: 'var(--text-muted)', textAlign: 'center', paddingTop: 20 }}>
                      Run your code to see the result here.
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
            background: 'var(--overlay)',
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
              background: 'var(--bg-card)',
              border: '1px solid var(--border-strong)',
              borderRadius: 12,
              boxShadow: '0 10px 40px rgba(0, 0, 0, 0.8)',
            }}
          >
            <AlertTriangle size={32} color="var(--text-warning)" style={{ margin: '0 auto 10px' }} />

            <h3 style={{ fontSize: 19, fontWeight: 700, marginBottom: 6, color: 'var(--text-primary)' }}>
              Warning ({strikes}/{MAX_STRIKES})
            </h3>

            <p style={{ fontSize: 14, color: 'var(--text-primary)', marginBottom: 14, lineHeight: 1.5 }}>
              {proctoring.warning}
            </p>

            <div
              style={{
                background: 'var(--bg-input)',
                padding: '10px',
                borderRadius: 6,
                marginBottom: 16,
                border: '1px solid var(--border-color)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6, color: 'var(--text-muted)' }}>
                <span>Warnings: {strikes} of {MAX_STRIKES}</span>
                <span style={{ color: 'var(--text-danger)' }}>{MAX_STRIKES - strikes} warnings left</span>
              </div>
              <div style={{ display: 'flex', gap: 4 }}>
                {Array.from({ length: MAX_STRIKES }).map((_, i) => (
                  <div
                    key={i}
                    style={{
                      flex: 1,
                      height: 5,
                      borderRadius: 3,
                      background: i < strikes ? 'var(--accent-danger)' : 'var(--bg-active)',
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
                background: 'var(--accent-fill)',
                border: 'none',
                color: 'var(--on-accent)',
                fontWeight: 600,
                fontSize: 14,
                cursor: 'pointer',
              }}
            >
              Continue the exam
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
              background: 'var(--bg-card)',
              border: '1px solid var(--accent-danger)',
              borderRadius: 12,
              boxShadow: '0 10px 50px rgba(0, 0, 0, 0.9)',
            }}
          >
            <ShieldAlert size={40} color="var(--text-danger)" style={{ margin: '0 auto 12px' }} />

            <h1 style={{ fontSize: 24, fontWeight: 700, color: 'var(--text-danger)', marginBottom: 6 }}>
              Your exam has ended
            </h1>

            <p style={{ fontSize: 14, color: 'var(--text-secondary)', marginBottom: 16, lineHeight: 1.5 }}>
              The maximum of <strong>5 warnings</strong> has been reached, so this exam has ended. The answers you saved have been sent to the hiring team.
            </p>

            <div
              style={{
                padding: '12px',
                borderRadius: 6,
                background: 'var(--bg-input)',
                border: '1px solid var(--border-color)',
                marginBottom: 20,
                textAlign: 'left',
                fontSize: 14,
              }}
            >
              <div style={{ color: 'var(--text-muted)', marginBottom: 4 }}>What happens now</div>
              <div style={{ color: 'var(--text-danger)', display: 'flex', justifyContent: 'space-between', marginBottom: 2 }}>
                <span>Warnings</span>
                <strong>5 of 5</strong>
              </div>
              <div style={{ color: 'var(--text-success)', display: 'flex', justifyContent: 'space-between', marginBottom: 2 }}>
                <span>Camera and microphone</span>
                <strong>Off</strong>
              </div>
              <div style={{ color: 'var(--text-info)', display: 'flex', justifyContent: 'space-between' }}>
                <span>Sending your answers in</span>
                <strong>{autoSubmitCountdown}s</strong>
              </div>
            </div>

            <button
              onClick={() => void finish()}
              style={{
                width: '100%',
                padding: '12px',
                borderRadius: 6,
                background: '#dc2626',
                border: 'none',
                color: '#fff',
                fontSize: 14,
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
            background: 'var(--overlay)',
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
              background: 'var(--bg-card)',
              border: '1px solid var(--border-color)',
              borderRadius: 12,
            }}
          >
            <h3 style={{ fontSize: 19, fontWeight: 700, marginBottom: 6, color: 'var(--text-primary)' }}>
              Finish and submit your exam?
            </h3>
            <p style={{ fontSize: 14, color: 'var(--text-secondary)', marginBottom: 20 }}>
              {unanswered > 0 && (
                <strong style={{ color: 'var(--text-warning)' }}>
                  {unanswered} {unanswered === 1 ? 'question has' : 'questions have'} no answer yet.{' '}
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
                  border: '1px solid var(--border-color)',
                  color: 'var(--text-secondary)',
                  fontWeight: 500,
                  fontSize: 14,
                  cursor: 'pointer',
                }}
              >
                Keep working
              </button>
              <button
                onClick={handleManualFinish}
                style={{
                  padding: '8px 16px',
                  borderRadius: 6,
                  background: 'var(--accent-fill)',
                  border: 'none',
                  color: 'var(--on-accent)',
                  fontWeight: 600,
                  fontSize: 14,
                  cursor: 'pointer',
                }}
              >
                Submit exam
              </button>
            </div>
          </div>
        </div>
      )}

      {finishing && (
        <div
          role="alert"
          style={{ position: 'fixed', inset: 0, background: 'var(--bg-primary)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, zIndex: 400, color: 'var(--text-primary)', fontSize: 15 }}
        >
          {finishError ? (
            <>
              <p>{finishError}</p>
              <p style={{ color: 'var(--text-secondary)', fontSize: 14 }}>Your saved answers are safe. Check your connection and try again.</p>
              <button
                onClick={() => void finish()}
                style={{ padding: '8px 16px', borderRadius: 6, background: 'var(--accent-fill)', border: 'none', color: 'var(--on-accent)', fontWeight: 600, cursor: 'pointer' }}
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
