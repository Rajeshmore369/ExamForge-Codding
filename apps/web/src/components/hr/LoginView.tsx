'use client';

import React, { useState } from 'react';
import { Lock } from 'lucide-react';
import { api, StaffSession } from '../../lib/api';

interface LoginViewProps {
  onSignedIn: (session: StaffSession) => void;
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '10px 12px',
  borderRadius: 8,
  background: 'var(--bg-input)',
  border: '1px solid var(--border-color)',
  color: 'var(--text-primary)',
  fontSize: 14,
};

export const LoginView: React.FC<LoginViewProps> = ({ onSignedIn }) => {
  const [registering, setRegistering] = useState(false);
  const [form, setForm] = useState({ companyName: '', adminName: '', email: '', password: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const field = (
    name: keyof typeof form,
    label: string,
    input: React.InputHTMLAttributes<HTMLInputElement> = {},
  ) => (
    <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>
      <span style={{ display: 'block', marginBottom: 6 }}>{label}</span>
      <input
        required
        name={name}
        value={form[name]}
        onChange={(e) => setForm((prev) => ({ ...prev, [name]: e.target.value }))}
        style={inputStyle}
        {...input}
      />
    </label>
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      onSignedIn(
        registering
          ? await api.registerCompany({
              companyName: form.companyName,
              adminName: form.adminName,
              adminEmail: form.email,
              password: form.password,
            })
          : await api.login(form.email, form.password),
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Sign-in failed. Please try again.');
      setLoading(false);
    }
  };

  return (
    <div style={{ display: 'flex', justifyContent: 'center', padding: '60px 16px' }}>
      <div className="glass-panel" style={{ width: '100%', maxWidth: 420, padding: '32px 28px' }}>
        <h1 style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 20, fontWeight: 700, marginBottom: 20 }}>
          <Lock size={18} color="var(--accent-primary)" />
          {registering ? 'Register your company' : 'Staff sign in'}
        </h1>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {registering && field('companyName', 'Company name', { autoComplete: 'organization' })}
          {registering && field('adminName', 'Your name', { autoComplete: 'name' })}
          {field('email', 'Email', { type: 'email', autoComplete: 'username' })}
          {field(
            'password',
            registering ? 'Password (at least 12 characters)' : 'Password',
            registering
              ? { type: 'password', autoComplete: 'new-password', minLength: 12 }
              : { type: 'password', autoComplete: 'current-password' },
          )}

          {error && (
            <div role="alert" style={{ color: 'var(--accent-danger)', fontSize: 13 }}>
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            style={{
              padding: 12,
              borderRadius: 8,
              border: 'none',
              background: 'var(--accent-fill)',
              color: 'var(--on-accent)',
              fontSize: 14,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {loading ? 'Please wait...' : registering ? 'Create account' : 'Sign in'}
          </button>
        </form>

        <button
          type="button"
          onClick={() => {
            setRegistering(!registering);
            setError(null);
          }}
          style={{
            marginTop: 16,
            padding: 0,
            border: 'none',
            background: 'none',
            color: 'var(--accent-primary)',
            fontSize: 13,
            cursor: 'pointer',
          }}
        >
          {registering ? 'Already have an account? Sign in' : 'New company? Register'}
        </button>
      </div>
    </div>
  );
};
