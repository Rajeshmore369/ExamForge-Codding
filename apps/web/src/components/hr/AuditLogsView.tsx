'use client';

import React from 'react';
import { History, Shield, User, Clock, FileText, CheckCircle2 } from 'lucide-react';
import { AuditLog } from '@platform/shared';

interface AuditLogsViewProps {
  logs: AuditLog[];
}

export const AuditLogsView: React.FC<AuditLogsViewProps> = ({ logs }) => {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div>
        <h1 style={{ fontSize: 24, fontWeight: 800 }}>Audit Logs & Compliance Trail</h1>
        <p style={{ fontSize: 14, color: 'var(--text-secondary)' }}>
          Immutable activity stream of user authentication, secret code dispatches, exam lifecycle events, and hiring evaluations.
        </p>
      </div>

      <div className="glass-panel" style={{ overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
          <thead>
            <tr
              style={{
                borderBottom: '1px solid var(--border-color)',
                background: 'rgba(255, 255, 255, 0.02)',
                fontSize: 12,
                color: 'var(--text-muted)',
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
              }}
            >
              <th style={{ padding: '14px 20px' }}>Timestamp</th>
              <th style={{ padding: '14px 16px' }}>Actor</th>
              <th style={{ padding: '14px 16px' }}>Action Event</th>
              <th style={{ padding: '14px 16px' }}>Entity Type</th>
              <th style={{ padding: '14px 20px' }}>Audit Details</th>
            </tr>
          </thead>
          <tbody>
            {logs.map((log) => (
              <tr
                key={log.id}
                style={{
                  borderBottom: '1px solid var(--border-color)',
                  fontSize: 13,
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
                      fontSize: 11,
                      fontWeight: 700,
                      background: 'rgba(99, 102, 241, 0.15)',
                      color: '#a5b4fc',
                      border: '1px solid rgba(99, 102, 241, 0.3)',
                    }}
                  >
                    {log.action}
                  </span>
                </td>
                <td style={{ padding: '16px 16px', color: 'var(--text-secondary)' }}>
                  {log.entityType}
                </td>
                <td style={{ padding: '16px 20px', color: 'var(--text-primary)' }}>
                  {log.details || 'No additional telemetry'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
