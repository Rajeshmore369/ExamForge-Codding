'use client';

import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  Briefcase,
  Users,
  Code2,
  FileCheck,
  History,
  Terminal,
  Building2,
  RotateCcw,
  Sun,
  Moon,
  Sparkles,
} from 'lucide-react';

export type AppMode = 'HR' | 'EXAM';
export type HRTab = 'dashboard' | 'jobs' | 'candidates' | 'assessments' | 'reports' | 'audit';
export type ThemeMode = 'cyber-dark' | 'slate-dark' | 'light';

interface NavigationProps {
  mode: AppMode;
  setMode: (m: AppMode) => void;
  hrTab: HRTab;
  setHrTab: (t: HRTab) => void;
  onLaunchExamCode?: (code: string) => void;
  onResetData?: () => Promise<void>;
  apiOnline?: boolean;
}

export const Navigation: React.FC<NavigationProps> = ({
  mode,
  setMode,
  hrTab,
  setHrTab,
  onLaunchExamCode,
  onResetData,
  apiOnline = true,
}) => {
  const [resetting, setResetting] = useState(false);
  const [resetSuccess, setResetSuccess] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>('cyber-dark');

  // Load theme from localStorage and apply
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const saved = (localStorage.getItem('nexus_theme') as ThemeMode) || 'cyber-dark';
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

  return (
    <header
      style={{
        borderBottom: '1px solid var(--border-color)',
        background: 'var(--bg-header)',
        backdropFilter: 'blur(12px)',
        position: 'sticky',
        top: 0,
        zIndex: 50,
        padding: '0 20px',
      }}
    >
      <div
        style={{
          maxWidth: 1440,
          margin: '0 auto',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          height: 60,
        }}
      >
        {/* Brand & Mode Switcher */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              cursor: 'pointer',
            }}
            onClick={() => setMode('HR')}
          >
            <div
              style={{
                width: 30,
                height: 30,
                borderRadius: 'var(--radius-xs)',
                background: 'linear-gradient(135deg, #0284c7 0%, #6366f1 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: 'var(--glow-cyan)',
              }}
            >
              <ShieldCheck size={18} color="#fff" />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ fontWeight: 800, fontSize: 16, color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>
                  Nexus<span style={{ color: 'var(--accent-primary)' }}>Proctor</span>
                </span>
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    background: 'var(--tag-bg)',
                    color: 'var(--accent-primary)',
                    border: '1px solid var(--tag-border)',
                    padding: '1px 6px',
                    borderRadius: 'var(--radius-xs)',
                    fontFamily: 'monospace',
                  }}
                >
                  v0.1.0
                </span>
              </div>
            </div>
          </div>

          <div style={{ height: 20, width: 1, background: 'var(--border-color)' }} />

          {/* Mode Switcher */}
          <div
            style={{
              display: 'flex',
              background: 'var(--bg-input)',
              padding: 2,
              borderRadius: 'var(--radius-xs)',
              border: '1px solid var(--border-color)',
            }}
          >
            <button
              onClick={() => setMode('HR')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '5px 12px',
                borderRadius: 'var(--radius-xs)',
                border: 'none',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
                background: mode === 'HR' ? 'var(--bg-card)' : 'transparent',
                color: mode === 'HR' ? 'var(--text-primary)' : 'var(--text-secondary)',
                boxShadow: mode === 'HR' ? '0 1px 3px rgba(0,0,0,0.3)' : 'none',
              }}
            >
              <Building2 size={13} color={mode === 'HR' ? 'var(--accent-primary)' : 'var(--text-secondary)'} />
              HR Portal
            </button>
            <button
              onClick={() => setMode('EXAM')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '5px 12px',
                borderRadius: 'var(--radius-xs)',
                border: 'none',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
                background: mode === 'EXAM' ? 'var(--bg-card)' : 'transparent',
                color: mode === 'EXAM' ? 'var(--text-primary)' : 'var(--text-secondary)',
                boxShadow: mode === 'EXAM' ? '0 1px 3px rgba(0,0,0,0.3)' : 'none',
              }}
            >
              <Terminal size={13} color={mode === 'EXAM' ? 'var(--accent-indigo)' : 'var(--text-secondary)'} />
              Candidate Exam Room
            </button>
          </div>
        </div>

        {/* Navigation Tabs or Quick Links */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {mode === 'HR' ? (
            <nav style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
              {[
                { id: 'dashboard', label: 'Dashboard', icon: ShieldCheck },
                { id: 'jobs', label: 'Jobs', icon: Briefcase },
                { id: 'candidates', label: 'Candidates', icon: Users },
                { id: 'assessments', label: 'Assessment Studio', icon: Code2 },
                { id: 'reports', label: 'Reports', icon: FileCheck },
                { id: 'audit', label: 'Audit Log', icon: History },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = hrTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setHrTab(tab.id as HRTab)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 5,
                      padding: '6px 11px',
                      borderRadius: 'var(--radius-xs)',
                      border: active ? '1px solid var(--border-color)' : '1px solid transparent',
                      fontSize: 12,
                      fontWeight: active ? 700 : 500,
                      cursor: 'pointer',
                      background: active ? 'var(--bg-card)' : 'transparent',
                      color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                    }}
                  >
                    <Icon size={14} color={active ? 'var(--accent-primary)' : 'var(--text-secondary)'} />
                    {tab.label}
                  </button>
                );
              })}
            </nav>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Demo Codes:</span>
              <button
                onClick={() => onLaunchExamCode?.('CODE-AC88')}
                style={{
                  padding: '4px 8px',
                  borderRadius: 'var(--radius-xs)',
                  border: '1px solid var(--border-color)',
                  background: 'var(--bg-card)',
                  color: 'var(--text-secondary)',
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Alex Chen (CODE-AC88)
              </button>
              <button
                onClick={() => onLaunchExamCode?.('CODE-SM21')}
                style={{
                  padding: '4px 8px',
                  borderRadius: 'var(--radius-xs)',
                  border: '1px solid var(--border-color)',
                  background: 'var(--bg-card)',
                  color: 'var(--text-secondary)',
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Sophia M. (CODE-SM21)
              </button>
            </div>
          )}

          <div style={{ height: 18, width: 1, background: 'var(--border-color)' }} />

          {/* Theme Switcher Toggle */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              background: 'var(--bg-input)',
              border: '1px solid var(--border-color)',
              borderRadius: 'var(--radius-xs)',
              padding: 2,
            }}
            title="Switch Theme"
          >
            <button
              onClick={() => switchTheme('cyber-dark')}
              style={{
                padding: '4px 6px',
                borderRadius: 'var(--radius-xs)',
                border: 'none',
                background: theme === 'cyber-dark' ? 'var(--bg-card)' : 'transparent',
                color: theme === 'cyber-dark' ? '#38bdf8' : 'var(--text-muted)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                fontSize: 11,
                fontWeight: 600,
              }}
            >
              <Sparkles size={12} />
              <span>Cyber</span>
            </button>
            <button
              onClick={() => switchTheme('slate-dark')}
              style={{
                padding: '4px 6px',
                borderRadius: 'var(--radius-xs)',
                border: 'none',
                background: theme === 'slate-dark' ? 'var(--bg-card)' : 'transparent',
                color: theme === 'slate-dark' ? '#60a5fa' : 'var(--text-muted)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                fontSize: 11,
                fontWeight: 600,
              }}
            >
              <Moon size={12} />
              <span>Slate</span>
            </button>
            <button
              onClick={() => switchTheme('light')}
              style={{
                padding: '4px 6px',
                borderRadius: 'var(--radius-xs)',
                border: 'none',
                background: theme === 'light' ? 'var(--bg-card)' : 'transparent',
                color: theme === 'light' ? '#0284c7' : 'var(--text-muted)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                fontSize: 11,
                fontWeight: 600,
              }}
            >
              <Sun size={12} />
              <span>Light</span>
            </button>
          </div>

          {/* Reset Demo Data Button */}
          {onResetData && (
            <button
              onClick={handleReset}
              disabled={resetting}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 5,
                padding: '5px 9px',
                borderRadius: 'var(--radius-xs)',
                border: '1px solid var(--border-color)',
                background: 'var(--bg-card)',
                color: resetSuccess ? 'var(--accent-success)' : 'var(--text-secondary)',
                fontSize: 11,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <RotateCcw size={12} className={resetting ? 'animate-spin' : ''} />
              {resetSuccess ? 'Reset Done' : resetting ? 'Resetting...' : 'Reset'}
            </button>
          )}

          {/* API Status */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 5,
              padding: '3px 7px',
              borderRadius: 'var(--radius-xs)',
              background: 'var(--bg-input)',
              border: '1px solid var(--border-color)',
              fontSize: 11,
              fontWeight: 600,
              color: apiOnline ? 'var(--accent-success)' : 'var(--accent-danger)',
              fontFamily: 'monospace',
            }}
          >
            <span
              style={{
                width: 5,
                height: 5,
                borderRadius: '50%',
                background: apiOnline ? 'var(--accent-success)' : 'var(--accent-danger)',
              }}
            />
            {apiOnline ? 'ONLINE' : 'OFFLINE'}
          </div>
        </div>
      </div>
    </header>
  );
};
