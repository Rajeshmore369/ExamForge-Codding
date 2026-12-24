'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { api, SIGNED_OUT_EVENT, StaffSession } from '../lib/api';
import { Navigation, AppMode, HRTab } from '../components/Navigation';
import { LoginView } from '../components/hr/LoginView';
import { DashboardView } from '../components/hr/DashboardView';
import { JobsView } from '../components/hr/JobsView';
import { CandidatesView } from '../components/hr/CandidatesView';
import { AssessmentsView } from '../components/hr/AssessmentsView';
import { CandidateReportView } from '../components/hr/CandidateReportView';
import { FinishedExams, finishedTests } from '../components/hr/FinishedExams';
import { DownloadReports } from '../components/hr/DownloadReports';
import { AuditLogsView } from '../components/hr/AuditLogsView';
import { ExamAuthView } from '../components/exam/ExamAuthView';
import { ExamPreCheckView } from '../components/exam/ExamPreCheckView';
import { ExamIDEView } from '../components/exam/ExamIDEView';
import { ExamSubmittedView } from '../components/exam/ExamSubmittedView';
import { stopAllProctoringStreams } from '../lib/proctoringEngine';
import {
  Job,
  Candidate,
  Assessment,
  Question,
  ExamSession,
  CandidateReport,
  AuditLog,
  ProctoringEventType,
  Severity,
} from '@platform/shared';

const EMPTY_STATS = {
  totalCandidates: 0,
  activeJobs: 0,
  activeAssessments: 0,
  completedExams: 0,
  inProgressExams: 0,
  invitedExams: 0,
  averageScore: 0,
  integrityAlertsCount: 0,
  avgTrustScore: 0,
};

export default function Home() {
  const [mode, setMode] = useState<AppMode>('HR');
  const [hrTab, setHrTab] = useState<HRTab>('dashboard');
  const [apiOnline, setApiOnline] = useState(true);
  // undefined while the existing session is being checked
  const [staff, setStaff] = useState<StaffSession | null | undefined>(undefined);

  // HR State
  const [stats, setStats] = useState(EMPTY_STATS);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [currentReport, setCurrentReport] = useState<CandidateReport | null>(null);

  // Exam State
  const [examStep, setExamStep] = useState<'AUTH' | 'PRECHECK' | 'IDE' | 'SUBMITTED'>('AUTH');
  const [examCode, setExamCode] = useState('');
  const [activeSession, setActiveSession] = useState<ExamSession | null>(null);
  const [activeAssessment, setActiveAssessment] = useState<Assessment | null>(null);
  const [activeCandidate, setActiveCandidate] = useState<Candidate | null>(null);

  const signedIn = Boolean(staff);
  const canManage = staff?.user.role === 'COMPANY_ADMIN' || staff?.user.role === 'HR_MANAGER';

  // Load all initial HR data
  const loadData = useCallback(async () => {
    try {
      const [statsData, jobsData, candData, asmData, logsData] = await Promise.all([
        api.getStats().catch(() => null),
        api.getJobs().catch(() => []),
        api.getCandidates().catch(() => []),
        api.getAssessments().catch(() => []),
        canManage ? api.getAuditLogs().catch(() => []) : [],
      ]);

      if (statsData) setStats(statsData);
      if (jobsData) setJobs(jobsData);
      if (candData) setCandidates(candData);
      if (asmData) setAssessments(asmData);
      if (logsData) setAuditLogs(logsData);
      setApiOnline(true);
    } catch {
      setApiOnline(false);
    }
  }, [canManage]);

  const clearStaffData = useCallback(() => {
    setStaff(null);
    setStats(EMPTY_STATS);
    setJobs([]);
    setCandidates([]);
    setAssessments([]);
    setAuditLogs([]);
    setSelectedReportId(null);
    setCurrentReport(null);
    setHrTab('dashboard');
  }, []);

  useEffect(() => {
    api.getMe().then(setStaff, () => setStaff(null));
    window.addEventListener(SIGNED_OUT_EVENT, clearStaffData);
    return () => window.removeEventListener(SIGNED_OUT_EVENT, clearStaffData);
  }, [clearStaffData]);

  useEffect(() => {
    if (!signedIn) return;
    loadData();
    const interval = setInterval(loadData, 6000);
    return () => clearInterval(interval);
  }, [loadData, signedIn]);

  // Handle Candidate Report Selection
  const handleSelectCandidateReport = async (candidateId: string, assignmentId: string) => {
    try {
      const report = await api.getCandidateReport(candidateId, assignmentId);
      setCurrentReport(report);
      setSelectedReportId(candidateId);
      setHrTab('reports');
    } catch (err) {
      console.error('Failed to load candidate report:', err);
    }
  };

  // Launch candidate exam directly from HR portal
  const handleLaunchExamCode = async (code: string) => {
    stopAllProctoringStreams();
    setExamCode(code);
    setMode('EXAM');
    try {
      const res = await api.authenticateExam(code);
      setActiveSession(res.session);
      setActiveAssessment(res.assessment);
      setActiveCandidate(res.candidate);

      if (['EVALUATING', 'COMPLETED'].includes(res.session.state)) {
        setExamStep('SUBMITTED');
      } else if (res.session.state === 'IN_PROGRESS') {
        setExamStep('IDE');
      } else {
        setExamStep('PRECHECK');
      }
    } catch {
      setExamStep('AUTH');
    }
  };

  // Candidate Exam Handlers
  const handleAuthenticate = async (code: string) => {
    stopAllProctoringStreams();
    const res = await api.authenticateExam(code);
    setActiveSession(res.session);
    setActiveAssessment(res.assessment);
    setActiveCandidate(res.candidate);

    if (['EVALUATING', 'COMPLETED'].includes(res.session.state)) {
      setExamStep('SUBMITTED');
    } else {
      setExamStep('PRECHECK');
    }
  };

  const handlePreCheckComplete = async (data: {
    camera: boolean;
    microphone: boolean;
    browser: boolean;
    latency: number;
    consent: string;
  }) => {
    if (!activeSession) return;
    await api.submitPreCheck({
      sessionId: activeSession.id,
      ...data,
    });
    const started = await api.startExam(activeSession.id);
    setActiveSession(started);
    setExamStep('IDE');
  };

  const handleRunCode = async (data: {
    questionId: string;
    language: string;
    sourceCode: string;
    customInput?: string;
  }) => {
    if (!activeSession) throw new Error('No active exam session');
    return api.runCode({
      sessionId: activeSession.id,
      ...data,
    });
  };

  const handleSubmitQuestion = async (data: {
    questionId: string;
    language: string;
    sourceCode: string;
  }) => {
    if (!activeSession) throw new Error('No active exam session');
    const res = await api.submitQuestionSolution({
      sessionId: activeSession.id,
      ...data,
    });
    setActiveSession((prev) => (prev ? { ...prev, totalScore: res.totalScore } : prev));
    return { score: res.submission.score, evalResult: res.evalResult };
  };

  const handleFinishExam = async () => {
    stopAllProctoringStreams();
    if (!activeSession) return;
    const res = await api.submitCompleteExam(activeSession.id);
    setActiveSession(res.session);
    setExamStep('SUBMITTED');
    if (signedIn) loadData();
  };

  const handleResetData = async () => {
    await api.resetData();
    setSelectedReportId(null);
    setCurrentReport(null);
    setActiveSession(null);
    setActiveAssessment(null);
    setActiveCandidate(null);
    setExamStep('AUTH');
    setExamCode('');
    await loadData();
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      {/* Top Navbar */}
      <Navigation
        mode={mode}
        setMode={(m) => {
          if (m === 'HR') stopAllProctoringStreams();
          setMode(m);
        }}
        hrTab={hrTab}
        setHrTab={(t) => {
          setHrTab(t);
          setSelectedReportId(null);
          setCurrentReport(null);
        }}
        onResetData={staff?.demoResetEnabled && canManage ? handleResetData : undefined}
        staffName={staff?.user.name}
        canManage={canManage}
        onSignOut={async () => {
          await api.logout();
          clearStaffData();
        }}
        apiOnline={apiOnline}
      />

      {/* Main App Body */}
      <main style={{ flex: 1, padding: mode === 'HR' ? '28px 24px 60px' : 0 }}>
        {mode === 'HR' && !staff ? (
          staff === null && <LoginView onSignedIn={setStaff} />
        ) : mode === 'HR' ? (
          <div style={{ maxWidth: 1440, margin: '0 auto' }}>
            {hrTab === 'dashboard' && (
              <DashboardView
                companyName={staff?.company.name ?? ''}
                stats={stats}
                candidates={candidates}
                onSelectCandidateReport={handleSelectCandidateReport}
                onNavigateTab={setHrTab}
              />
            )}

            {hrTab === 'jobs' && (
              <JobsView
                jobs={jobs}
                onCreateJob={async (j) => {
                  await api.createJob(j);
                  loadData();
                }}
                onDeleteJob={async (id) => {
                  await api.deleteJob(id);
                  loadData();
                }}
                onNavigateCandidatesForJob={() => setHrTab('candidates')}
              />
            )}

            {hrTab === 'candidates' && (
              <CandidatesView
                candidates={candidates}
                assessments={assessments}
                jobs={jobs}
                onCreateCandidate={async (c) => {
                  await api.createCandidate(c);
                  loadData();
                }}
                onImportCandidates={async (list) => {
                  const result = await api.importCandidates(list);
                  loadData();
                  return result;
                }}
                onAssignAssessment={async (asmId, cIds) => {
                  const invited = await api.assignCandidates(asmId, cIds);
                  await loadData();
                  return invited.length;
                }}
                onStopExam={
                  canManage
                    ? async (candidateId) => {
                        await api.stopExamOf(candidateId);
                        await loadData();
                      }
                    : undefined
                }
                onSendAgain={async (cIds) => {
                  const result = await api.sendInvitationsAgain(cIds);
                  await loadData();
                  return result;
                }}
                onSelectCandidateReport={handleSelectCandidateReport}
                onLaunchExamCode={handleLaunchExamCode}
              />
            )}

            {hrTab === 'assessments' && (
              <AssessmentsView
                assessments={assessments}
                jobs={jobs}
                takingNow={(asmId) =>
                  candidates.filter((c) => c.status === 'IN_PROGRESS' && c.assignment?.assessmentId === asmId).length
                }
                onStop={
                  canManage
                    ? async (asmId) => {
                        const { stopped } = await api.stopTest(asmId);
                        await loadData();
                        return stopped;
                      }
                    : undefined
                }
                onReopen={async (asmId) => {
                  await api.reopenTest(asmId);
                  await loadData();
                }}
                onCreateAssessment={async (a) => {
                  const created = await api.createAssessment(a);
                  await loadData();
                  return created;
                }}
                onAddQuestion={async (asmId, q) => {
                  await api.addQuestion(asmId, q);
                  await loadData();
                }}
                onAddFromBank={async (asmId, ids) => {
                  await api.addFromBank(asmId, ids);
                  await loadData();
                }}
                onSetPhonesAllowed={async (asmId, allowed) => {
                  await api.setPhonesAllowed(asmId, allowed);
                  await loadData();
                }}
                onSetSchedule={async (asmId, schedule) => {
                  await api.setSchedule(asmId, schedule);
                  await loadData();
                }}
                onRemoveQuestion={async (asmId, qId) => {
                  await api.removeQuestion(asmId, qId);
                  loadData();
                }}
              />
            )}

            {hrTab === 'reports' && (
              <div>
                {currentReport ? (
                  <CandidateReportView
                    report={currentReport}
                    onBack={() => {
                      setSelectedReportId(null);
                      setCurrentReport(null);
                      setHrTab('candidates');
                    }}
                    onUpdateDecision={async (candId, decision) => {
                      await api.updateDecision(candId, currentReport.assignment.id, decision);
                      loadData();
                    }}
                    onMark={async (candId, questionId, score) => {
                      const { submission, summary, decision } = await api.markAnswer(candId, currentReport.assignment.id, questionId, score);
                      const report = {
                        ...currentReport,
                        summary,
                        decision,
                        session: { ...currentReport.session, submissions: { ...currentReport.session.submissions, [questionId]: submission } },
                      };
                      setCurrentReport(report);
                      loadData();
                      return report;
                    }}
                  />
                ) : (
                  <div className="page">
                    <header className="page-head">
                      <div>
                        <h1>Reports</h1>
                        <p>Everyone who has finished an exam. Open a report to see the answers and what the camera noticed.</p>
                      </div>
                      {finishedTests(candidates).length > 0 && <DownloadReports assessments={assessments} />}
                    </header>
                    <section className="sheet">
                      <FinishedExams candidates={candidates} onOpen={handleSelectCandidateReport} />
                    </section>
                  </div>
                )}
              </div>
            )}

            {hrTab === 'audit' && <AuditLogsView logs={auditLogs} />}
          </div>
        ) : (
          /* Candidate Exam Portal */
          <div>
            {examStep === 'AUTH' && (
              <ExamAuthView
                onAuthenticate={handleAuthenticate}
                initialCode={examCode}
              />
            )}

            {examStep === 'PRECHECK' && activeSession && activeAssessment && activeCandidate && (
              <ExamPreCheckView
                session={activeSession}
                assessment={activeAssessment}
                candidate={activeCandidate}
                onCompletePreCheck={handlePreCheckComplete}
              />
            )}

            {examStep === 'IDE' && activeSession && activeAssessment && (
              <ExamIDEView
                session={activeSession}
                assessment={activeAssessment}
                onRunCode={handleRunCode}
                onSubmitQuestion={handleSubmitQuestion}
                onFinishExam={handleFinishExam}
              />
            )}

            {examStep === 'SUBMITTED' && activeSession && (
              <ExamSubmittedView
                session={activeSession}
                onViewReportAsHr={
                  signedIn
                    ? () => {
                        setMode('HR');
                        handleSelectCandidateReport(activeSession.candidateId, activeSession.assignmentId);
                      }
                    : undefined
                }
                onReturnToPortal={() => setExamStep('AUTH')}
              />
            )}
          </div>
        )}
      </main>
    </div>
  );
}
