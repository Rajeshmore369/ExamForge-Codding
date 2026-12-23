'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Play,
  Send,
  Clock,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Camera,
  Mic,
  RotateCcw,
  Maximize2,
  Lock,
  ChevronRight,
  ShieldAlert,
} from 'lucide-react';
import {
  ExamSession,
  Assessment,
  Question,
  CodeExecutionResponse,
  ProctoringEventType,
  Severity,
} from '@platform/shared';
import {
  ClientProctoringEngine,
  ProctoringTelemetry,
  stopAllProctoringStreams,
} from '../../lib/proctoringEngine';

const MAX_WARNING_STRIKES = 5;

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
  onEmitProctoringEvent: (data: {
    type: ProctoringEventType;
    severity: Severity;
    evidenceBase64?: string;
    metadata?: Record<string, unknown>;
  }) => Promise<void>;
}

export const ExamIDEView: React.FC<ExamIDEViewProps> = ({
  session,
  assessment,
  onRunCode,
  onSubmitQuestion,
  onFinishExam,
  onEmitProctoringEvent,
}) => {
  const [currentQIndex, setCurrentQIndex] = useState(0);
  const currentQuestion = assessment.questions[currentQIndex] || assessment.questions[0];

  const [language, setLanguage] = useState<'javascript' | 'typescript' | 'python'>('javascript');
  const [codeMap, setCodeMap] = useState<Record<string, string>>({});
  const [bottomTab, setBottomTab] = useState<'testcases' | 'output'>('testcases');
  const [customInput, setCustomInput] = useState('');
  const [selectedTestCaseIndex, setSelectedTestCaseIndex] = useState(0);

  // Execution states
  const [runningCode, setRunningCode] = useState(false);
  const [submittingQuestion, setSubmittingQuestion] = useState(false);
  const [runResult, setRunResult] = useState<CodeExecutionResponse | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [questionScores, setQuestionScores] = useState<Record<string, number>>({});

  // Proctoring & 5-Strike State
  const [trustScore, setTrustScore] = useState(session.proctoringSession?.trustScore ?? 100);
  const [strikeCount, setStrikeCount] = useState(0);
  const [isAutoTerminating, setIsAutoTerminating] = useState(false);
  const [autoSubmitCountdown, setAutoSubmitCountdown] = useState(3);
  const [warningModalMessage, setWarningModalMessage] = useState<string | null>(null);
  const [isFullscreenMode, setIsFullscreenMode] = useState(false);

  // Live Telemetry from Client Engine
  const [telemetry, setTelemetry] = useState<ProctoringTelemetry>({
    faceDetected: true,
    faceCount: 1,
    gazeDirection: 'CENTER',
    cameraCovered: false,
    audioDecibels: 20,
    voiceDetected: false,
    isFullscreen: false,
    activeViolations: [],
  });

  // Remaining Timer (in seconds)
  // The server sets the deadline. Its clock is used too, so a wrong clock on this device does not matter.
  const [deadline] = useState(
    () => Date.now() + Date.parse(session.expiresAt ?? '') - Date.parse(session.serverTime ?? ''),
  );
  const secondsLeft = useCallback(() => Math.max(0, Math.ceil((deadline - Date.now()) / 1000)), [deadline]);
  const [secondsRemaining, setSecondsRemaining] = useState(secondsLeft);
  const [showConfirmSubmit, setShowConfirmSubmit] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const engineRef = useRef<ClientProctoringEngine | null>(null);

  // Complete hardware & stream release helper
  const cleanupHardwareAndStreams = useCallback(() => {
    if (engineRef.current) {
      engineRef.current.destroy();
      engineRef.current = null;
    }
    stopAllProctoringStreams();
  }, []);

  // Initialize starter codes
  useEffect(() => {
    const initialMap: Record<string, string> = {};
    assessment.questions.forEach((q) => {
      initialMap[q.id] =
        q.starterCode?.[language] ||
        q.starterCode?.javascript ||
        `function solution(input) {\n  // Write solution here\n}`;
    });
    setCodeMap(initialMap);
  }, [assessment]);

  // Unified Strike & Violation Handler (Audio silent)
  const triggerStrikeViolation = useCallback(
    (params: {
      type: ProctoringEventType;
      severity: Severity;
      evidenceBase64?: string;
      metadata?: Record<string, unknown>;
      message: string;
    }) => {
      if (isAutoTerminating) return;

      setStrikeCount((prev) => {
        const nextStrike = prev + 1;

        // Emit proctoring event to server
        onEmitProctoringEvent({
          type: params.type,
          severity: params.severity,
          evidenceBase64: params.evidenceBase64 || engineRef.current?.captureSnapshot(),
          metadata: {
            ...params.metadata,
            strikeNumber: nextStrike,
            maxAllowedStrikes: MAX_WARNING_STRIKES,
            message: params.message,
          },
        });

        // Degrade trust score
        const penalty = params.severity === 'CRITICAL' ? 16 : params.severity === 'HIGH' ? 8 : 4;
        setTrustScore((t) => Math.max(10, t - penalty));

        if (nextStrike >= MAX_WARNING_STRIKES) {
          // 5th strike reached -> Instant Auto-Termination
          setIsAutoTerminating(true);
          setWarningModalMessage(null);
          cleanupHardwareAndStreams();
        } else {
          setWarningModalMessage(params.message);
        }

        return nextStrike;
      });
    },
    [isAutoTerminating, onEmitProctoringEvent, cleanupHardwareAndStreams],
  );

  const triggerStrikeRef = useRef(triggerStrikeViolation);
  useEffect(() => {
    triggerStrikeRef.current = triggerStrikeViolation;
  }, [triggerStrikeViolation]);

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

  // Auto-termination countdown effect
  useEffect(() => {
    if (!isAutoTerminating) return;

    const timer = setInterval(() => {
      setAutoSubmitCountdown((c) => {
        if (c <= 1) {
          clearInterval(timer);
          cleanupHardwareAndStreams();
          onFinishExam();
          return 0;
        }
        return c - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [isAutoTerminating, onFinishExam, cleanupHardwareAndStreams]);

  // Initialize Client AI Proctoring Engine & Event Listeners once on mount
  useEffect(() => {
    const engine = new ClientProctoringEngine();
    engineRef.current = engine;

    if (videoRef.current) {
      engine.initialize(
        videoRef.current,
        (violation) => {
          let userMsg = 'Proctoring integrity violation detected.';
          if (violation.type === 'NO_FACE') {
            userMsg = 'No face detected in camera frame. Please keep your face clearly visible.';
          } else if (violation.type === 'MULTIPLE_FACES') {
            userMsg = 'Multiple faces detected in camera frame.';
          } else if (violation.type === 'VOICE_DETECTED') {
            userMsg = 'Human speech or voice activity detected by audio sensor.';
          } else if (violation.type === 'CAMERA_DISABLED') {
            userMsg = 'Camera was covered or disconnected.';
          }

          triggerStrikeRef.current({
            type: violation.type,
            severity: violation.severity,
            evidenceBase64: violation.evidenceBase64,
            metadata: violation.metadata,
            message: userMsg,
          });
        },
        (telem) => {
          setTelemetry(telem);
        },
      );
    }

    // Fullscreen state listener (for optional indicator)
    const handleFullscreenChange = () => {
      setIsFullscreenMode(Boolean(document.fullscreenElement));
    };

    // Tab switch listener
    const handleVisibilityChange = () => {
      if (document.hidden) {
        triggerStrikeRef.current({
          type: 'TAB_SWITCH',
          severity: 'HIGH',
          evidenceBase64: engine.captureSnapshot(),
          metadata: { message: 'Candidate switched browser tabs' },
          message: 'Tab switch detected. Navigating away from the assessment is prohibited.',
        });
      }
    };

    // Window blur listener
    const handleBlur = () => {
      triggerStrikeRef.current({
        type: 'WINDOW_BLUR',
        severity: 'MEDIUM',
        metadata: { message: 'Assessment window lost focus' },
        message: 'Assessment window lost focus. Please remain active on the exam screen.',
      });
    };

    // Anti-cheat shortcuts
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'c' || e.key === 'v')) {
        e.preventDefault();
        triggerStrikeRef.current({
          type: 'COPY_PASTE_ATTEMPT',
          severity: 'MEDIUM',
          evidenceBase64: engine.captureSnapshot(),
          metadata: { key: e.key, action: e.key === 'c' ? 'Copy' : 'Paste' },
          message: 'Copy / Paste disabled during proctored assessment.',
        });
      }
      if (e.key === 'F12' || ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 'I')) {
        e.preventDefault();
        triggerStrikeRef.current({
          type: 'DEVTOOLS_ATTEMPT',
          severity: 'HIGH',
          metadata: { action: 'DevTools inspection shortcut' },
          message: 'Developer tools inspection is disabled.',
        });
      }
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('keydown', handleKeyDown);
      cleanupHardwareAndStreams();
    };
  }, [cleanupHardwareAndStreams]);

  // Countdown timer loop
  useEffect(() => {
    if (isAutoTerminating) return;

    const timer = setInterval(() => {
      const left = secondsLeft();
      setSecondsRemaining(left);
      if (left === 0) {
        clearInterval(timer);
        cleanupHardwareAndStreams();
        onFinishExam();
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [isAutoTerminating, onFinishExam, cleanupHardwareAndStreams, secondsLeft]);

  const currentCode =
    codeMap[currentQuestion.id] ||
    currentQuestion.starterCode?.[language] ||
    `function solution() {}`;

  const handleCodeChange = (newCode: string) => {
    setCodeMap((prev) => ({ ...prev, [currentQuestion.id]: newCode }));
  };

  const handleLanguageChange = (lang: 'javascript' | 'typescript' | 'python') => {
    setLanguage(lang);
    if (currentQuestion.starterCode?.[lang]) {
      setCodeMap((prev) => ({ ...prev, [currentQuestion.id]: currentQuestion.starterCode![lang]! }));
    }
  };

  const handleResetStarter = () => {
    const starter =
      currentQuestion.starterCode?.[language] ||
      currentQuestion.starterCode?.javascript ||
      '';
    setCodeMap((prev) => ({ ...prev, [currentQuestion.id]: starter }));
  };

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

  const handleManualFinish = async () => {
    setShowConfirmSubmit(false);
    cleanupHardwareAndStreams();
    await onFinishExam();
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
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <span style={{ fontWeight: 700, fontSize: 14, color: '#f1f5f9' }}>
            {assessment.title}
          </span>

          <div style={{ height: 16, width: 1, background: '#1e293b' }} />

          {/* Question Tabs */}
          <div style={{ display: 'flex', gap: 4 }}>
            {assessment.questions.map((q, idx) => {
              const isActive = currentQIndex === idx;
              const hasScore = questionScores[q.id] !== undefined;
              return (
                <button
                  key={q.id}
                  onClick={() => {
                    setCurrentQIndex(idx);
                    setRunResult(null);
                    setRunError(null);
                  }}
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
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {/* Warning Strikes Indicator */}
          <div
            title={`${strikeCount} of ${MAX_WARNING_STRIKES} violation warnings. Assessment automatically terminates at 5 warnings.`}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '5px 10px',
              borderRadius: 6,
              background: '#131926',
              border: `1px solid ${strikeCount >= 4 ? '#ef4444' : strikeCount >= 2 ? '#f59e0b' : '#1e293b'}`,
            }}
          >
            <span
              style={{
                fontSize: 12,
                fontWeight: 600,
                color: strikeCount >= 4 ? '#f87171' : strikeCount >= 2 ? '#fbbf24' : '#94a3b8',
              }}
            >
              Warnings: {strikeCount}/{MAX_WARNING_STRIKES}
            </span>

            <div style={{ display: 'flex', gap: 3 }}>
              {Array.from({ length: MAX_WARNING_STRIKES }).map((_, i) => (
                <span
                  key={i}
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: '50%',
                    background: i < strikeCount ? '#ef4444' : '#334155',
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
                background: trustScore >= 70 ? '#10b981' : '#ef4444',
              }}
            />
            {trustScore >= 70 ? 'Proctoring Active' : `${trustScore}% Trust`}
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
            <h2 style={{ fontSize: 16, fontWeight: 700, color: '#f1f5f9' }}>{currentQuestion.title}</h2>
          </div>

          {/* Description */}
          <div style={{ fontSize: 13, color: '#94a3b8', lineHeight: 1.6, marginBottom: 16 }}>
            <pre
              style={{
                whiteSpace: 'pre-wrap',
                fontFamily: 'inherit',
                color: '#cbd5e1',
              }}
            >
              {currentQuestion.description}
            </pre>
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

          {/* Demo Violation Simulator */}
          <div style={{ marginTop: 'auto', paddingTop: 14, borderTop: '1px solid #1e293b' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <span style={{ fontSize: 11, fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
                Testing Simulator:
              </span>
              <span style={{ fontSize: 11, color: '#64748b' }}>
                {MAX_WARNING_STRIKES - strikeCount} Warnings Left
              </span>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              <button
                onClick={() => {
                  triggerStrikeViolation({
                    type: 'TAB_SWITCH',
                    severity: 'HIGH',
                    message: 'Tab switch detected.',
                  });
                }}
                style={{
                  fontSize: 11,
                  padding: '4px 8px',
                  borderRadius: 4,
                  background: '#131926',
                  border: '1px solid #1e293b',
                  color: '#fbbf24',
                  cursor: 'pointer',
                  fontWeight: 500,
                }}
              >
                +1 Tab Switch Warning
              </button>

              <button
                onClick={() => {
                  triggerStrikeViolation({
                    type: 'NO_FACE',
                    severity: 'HIGH',
                    message: 'Face out of camera frame.',
                  });
                }}
                style={{
                  fontSize: 11,
                  padding: '4px 8px',
                  borderRadius: 4,
                  background: '#131926',
                  border: '1px solid #1e293b',
                  color: '#38bdf8',
                  cursor: 'pointer',
                  fontWeight: 500,
                }}
              >
                +1 Face Out Warning
              </button>

              <button
                onClick={() => {
                  for (let i = 0; i < 5; i++) {
                    triggerStrikeViolation({
                      type: 'TAB_SWITCH',
                      severity: 'CRITICAL',
                      message: 'Proctoring violation limit reached (5/5 strikes).',
                    });
                  }
                }}
                style={{
                  fontSize: 11,
                  padding: '4px 8px',
                  borderRadius: 4,
                  background: '#1c1917',
                  border: '1px solid #ef4444',
                  color: '#f87171',
                  cursor: 'pointer',
                  fontWeight: 600,
                }}
              >
                Trigger 5th Warning Auto-Submit
              </button>
            </div>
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
                !telemetry.faceDetected || telemetry.faceCount > 1 || telemetry.cameraCovered
                  ? '#ef4444'
                  : '#334155'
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
              <span style={{ color: telemetry.faceDetected ? '#34d399' : '#f87171' }}>
                {telemetry.cameraCovered
                  ? 'COVERED'
                  : !telemetry.faceDetected
                  ? 'NO FACE'
                  : telemetry.faceCount > 1
                  ? '2+ FACES'
                  : 'FACE OK'}
              </span>
              <span style={{ color: '#94a3b8' }}>
                {telemetry.audioDecibels} dB
              </span>
            </div>
          </div>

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
                value={language}
                onChange={(e) => handleLanguageChange(e.target.value as any)}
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
                <option value="javascript">JavaScript (Node.js)</option>
                <option value="typescript">TypeScript</option>
                <option value="python">Python 3</option>
              </select>

              <button
                onClick={handleResetStarter}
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
              Gaze: <strong style={{ color: telemetry.gazeDirection === 'CENTER' ? '#34d399' : '#fbbf24' }}>
                {telemetry.gazeDirection}
              </strong>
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
              onChange={(e) => handleCodeChange(e.target.value)}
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
                              justifyContent: 'space-between',
                            }}
                          >
                            <span style={{ color: tc.passed ? '#34d399' : '#f87171', fontWeight: 500 }}>
                              {tc.passed ? '✓' : '✗'} Case #{idx + 1} {tc.hidden ? '(Hidden)' : ''}
                            </span>
                            {!tc.hidden && (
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
        </div>
      </div>

      {/* Warning Strike Modal (Strikes 1 to 4) */}
      {warningModalMessage && !isAutoTerminating && (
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
              Proctoring Warning ({strikeCount}/{MAX_WARNING_STRIKES})
            </h3>

            <p style={{ fontSize: 13, color: '#cbd5e1', marginBottom: 14, lineHeight: 1.5 }}>
              {warningModalMessage}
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
                <span>Strikes: {strikeCount} of {MAX_WARNING_STRIKES}</span>
                <span style={{ color: '#f87171' }}>{MAX_WARNING_STRIKES - strikeCount} Warnings Left</span>
              </div>
              <div style={{ display: 'flex', gap: 4 }}>
                {Array.from({ length: MAX_WARNING_STRIKES }).map((_, i) => (
                  <div
                    key={i}
                    style={{
                      flex: 1,
                      height: 5,
                      borderRadius: 3,
                      background: i < strikeCount ? '#ef4444' : '#1e293b',
                    }}
                  />
                ))}
              </div>
            </div>

            <button
              onClick={() => setWarningModalMessage(null)}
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
              Acknowledge & Continue ({MAX_WARNING_STRIKES - strikeCount} Left)
            </button>
          </div>
        </div>
      )}

      {/* 5-Strike Auto-Termination Modal */}
      {isAutoTerminating && (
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
              The maximum of <strong>5 proctoring violations</strong> has been reached. In accordance with integrity rules, this assessment has ended and your solutions are being submitted to the recruitment committee.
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
              onClick={() => {
                cleanupHardwareAndStreams();
                onFinishExam();
              }}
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
              Submitting Assessment ({autoSubmitCountdown}s)...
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
              Your test evaluation and proctoring telemetry will be submitted to the hiring team. Camera and microphone hardware will be immediately turned off.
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
                Continue Coding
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
    </div>
  );
};
