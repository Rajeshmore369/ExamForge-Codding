'use client';

import React, { useState, useEffect } from 'react';
import { LogOut, Moon, RotateCcw, Sun } from 'lucide-react';

export type AppMode = 'HR' | 'EXAM';
export type HRTab = 'dashboard' | 'jobs' | 'candidates' | 'assessments' | 'reports' | 'audit';
export type ThemeMode = 'cyber-dark' | 'light';

const TABS: { id: HRTab; label: string }[] = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'jobs', label: 'Jobs' },
  { id: 'candidates', label: 'Candidates' },
  { id: 'assessments', label: 'Tests' },
  { id: 'reports', label: 'Reports' },
  { id: 'audit', label: 'Activity' },
];

interface NavigationProps {
  mode: AppMode;
  setMode: (m: AppMode) => void;
  hrTab: HRTab;
  setHrTab: (t: HRTab) => void;
  onResetData?: () => Promise<void>;
  staffName?: string;
  canManage?: boolean;
  onSignOut?: () => Promise<void>;
  apiOnline?: boolean;
}

export const Navigation: React.FC<NavigationProps> = ({
  mode,
  setMode,
  hrTab,
  setHrTab,
  onResetData,
  staffName,
  canManage = false,
  onSignOut,
  apiOnline = true,
}) => {
  const [resetting, setResetting] = useState(false);
  const [resetSuccess, setResetSuccess] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>('cyber-dark');

  // Load theme from localStorage and apply
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const saved: ThemeMode = localStorage.getItem('nexus_theme') === 'light' ? 'light' : 'cyber-dark';
    setTheme(saved);
    document.documentElement.setAttribute('data-theme', saved);
  }, []);

  const switchTheme = (newTheme: ThemeMode) => {
    setTheme(newTheme);
    if (typeof window !== 'undefined') {
      localStorage.setItem('nexus_theme', newTheme);
      document.documentElement.setAttribute('data-theme', newTheme);
    }
  };

  const handleReset = async () => {
    if (!onResetData || resetting) return;
    setResetting(true);
    try {
      await onResetData();
      setResetSuccess(true);
      setTimeout(() => setResetSuccess(false), 2500);
    } finally {
      setResetting(false);
    }
  };

  const dark = theme !== 'light';

  return (
    <header className="bar site-nav">
      <div className="bar-in">
        <button className="brand" onClick={() => setMode('HR')}>
          <svg viewBox="0 0 28 28" width="28" height="28" aria-hidden>
            <rect width="28" height="28" rx="7" fill="var(--accent-fill)" />
            <path d="M7.5 14.5l4.2 4.3L20.5 9.5" fill="none" stroke="var(--on-accent)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          ExamForge
        </button>

        {mode === 'HR' && staffName && (
          <nav className="tabs" aria-label="Pages">
            {TABS.filter((tab) => tab.id !== 'audit' || canManage).map((tab) => (
              <button
                key={tab.id}
                className="tab"
                aria-current={hrTab === tab.id ? 'page' : undefined}
                onClick={() => setHrTab(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </nav>
        )}

        <div className="bar-end">
          {!apiOnline && <span className="offline" role="status">No connection to the server</span>}
          <button className="quiet" onClick={() => setMode(mode === 'HR' ? 'EXAM' : 'HR')}>
            {mode === 'HR' ? 'Candidate Exam Room' : 'HR Portal'}
          </button>
          {onResetData && (
            <button className="quiet" onClick={handleReset} disabled={resetting}>
              <RotateCcw size={15} />
              {resetSuccess ? 'Reset done' : resetting ? 'Resetting...' : 'Reset'}
            </button>
          )}
          <button
            className="quiet"
            onClick={() => switchTheme(dark ? 'light' : 'cyber-dark')}
            aria-label={dark ? 'Use light mode' : 'Use dark mode'}
            title={dark ? 'Use light mode' : 'Use dark mode'}
          >
            {dark ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          {staffName && (
            <button className="quiet" onClick={onSignOut} title={`Signed in as ${staffName}`}>
              <LogOut size={15} /> Sign out
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
