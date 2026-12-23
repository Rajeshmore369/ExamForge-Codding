'use client';

import React from 'react';
import { History, Shield, User, Clock, FileText, CheckCircle2 } from 'lucide-react';
import { inWords } from '../../lib/words';
import { AuditLog } from '@platform/shared';

interface AuditLogsViewProps {
  logs: AuditLog[];
}

export const AuditLogsView: React.FC<AuditLogsViewProps> = ({ logs }) => {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div>
        <h1 style={{ fontSize: 34, fontWeight: 700 }}>Activity</h1>
        <p style={{ fontSize: 15, color: 'var(--text-secondary)' }}>
          Who did what: sign-ins, exam codes sent, exams, and hiring decisions.
        </p>
      </div>

      <div className="glass-panel" style={{ overflowX: 'auto' }}>
        <table className="list" style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
          <thead>
            <tr
              style={{
                borderBottom: '1px solid var(--border-color)',
                background: 'var(--surface-subtle)',
                fontSize: 14,
                color: 'var(--text-muted)',
              }}
            >
              <th style={{ padding: '14px 20px' }}>Time</th>
              <th style={{ padding: '14px 16px' }}>Who</th>
              <th style={{ padding: '14px 16px' }}>What</th>
              <th style={{ padding: '14px 16px' }}>About</th>
              <th style={{ padding: '14px 20px' }}>Details</th>
            </tr>
          </thead>
          <tbody>
            {logs.map((log) => (
              <tr
                key={log.id}
                style={{
                  borderBottom: '1px solid var(--border-color)',
                  fontSize: 15,
                }}
              >
                <td style={{ padding: '16px 20px', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Clock size={14} />
                    {new Date(log.createdAt).toLocaleString()}
                  </div>
                </td>
                <td style={{ padding: '16px 16px', fontWeight: 600 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <User size={14} color="var(--accent-primary)" />
                    {log.userName || 'System'}
                  </div>
                </td>
                <td style={{ padding: '16px 16px' }}>
                  <span
                    style={{
                      padding: '3px 8px',
                      borderRadius: 4,
                      fontSize: 13,
                      fontWeight: 700,
                      background: 'var(--tint-indigo)',
                      color: 'var(--text-indigo)',
                      border: '1px solid var(--line-indigo)',
                    }}
                  >
                    {inWords(log.action)}
                  </span>
                </td>
                <td style={{ padding: '16px 16px', color: 'var(--text-secondary)' }}>
                  {inWords(log.entityType)}
                </td>
                <td style={{ padding: '16px 20px', color: 'var(--text-primary)' }}>
                  {log.details}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
