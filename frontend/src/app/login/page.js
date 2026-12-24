'use client';

import React, { useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { HOME_BY_ROLE } from '@/lib/useRequireRole';
import AuthLayout from '@/components/AuthLayout';
import { Loading, Notice } from '@/components/ui';
import PasswordField from '@/components/ui/PasswordField';

// Seeded accounts for local development. NODE_ENV is fixed at build time, so a production build
// contains neither the buttons nor these credentials.
const DEMO_ACCOUNTS = process.env.NODE_ENV === 'production' ? [] : [
  {
    label: 'Administrator',
    email: 'admin@clinic.et', password: 'Admin@123456', home: '/admin/dashboard'
  },
  {
    label: 'Doctor',
    email: 'doctor.abebe@clinic.et', password: 'Doctor@123456', home: '/doctor/dashboard'
  },
  {
    label: 'Reception',
    email: 'reception@clinic.et', password: 'Reception@123', home: '/reception/dashboard'
  }
];

function LoginForm() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const { login } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const isVerified = searchParams?.get('verified') === 'true';
  const accountDeleted = searchParams?.get('accountDeleted') === 'true';
  const passwordChanged = searchParams?.get('passwordChanged') === 'true';

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await login(email, password);
      router.push(HOME_BY_ROLE[res?.user?.role] || '/dashboard');
    } catch (err) {
      const msg = err.response?.data?.message || 'Login failed. Please verify credentials.';
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };


  const handleDemoLogin = async (account) => {
    setError('');
    setSubmitting(true);
    try {
      setEmail(account.email);
      setPassword(account.password);
      await login(account.email, account.password);
      router.push(account.home);
    } catch (e) {
      // No offline fallback: never fake a session with a mock token.
      setError(e.response?.data?.message || 'Demo login failed. Make sure the backend is running and the demo accounts are seeded.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout title="Sign in" lead="For patients and clinic staff.">
      {isVerified && <Notice tone="ok">Your email is verified. You can sign in now.</Notice>}
      {accountDeleted && !error && <Notice tone="ok">Your account was deleted.</Notice>}
      {passwordChanged && !error && <Notice tone="ok">Your password was changed. Sign in with your new password.</Notice>}
      {error && <Notice tone="bad">{error}</Notice>}

      <form onSubmit={handleSubmit}>
        <div className="form-group">
          <label className="form-label" htmlFor="login-email">Email</label>
          <input
            id="login-email" type="email" required autoComplete="email" className="form-control"
            placeholder="name@example.com" value={email} onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <PasswordField
          label="Password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          labelAction={<Link href="/forgot-password" className="link">Forgot password?</Link>}
        />
        <button type="submit" disabled={submitting} className="btn btn-primary btn-lg btn-block">
          {submitting ? 'Signing in…' : 'Sign in'}
        </button>
      </form>

      <p className="auth-foot">New patient? <Link href="/register" className="link">Create an account</Link></p>

      {/* One-click logins for local development only (see DEMO_ACCOUNTS) */}
      {DEMO_ACCOUNTS.length > 0 && (
        <div style={{ marginTop: '28px', paddingTop: '18px', borderTop: '1px solid var(--line)' }}>
          <p className="form-hint" style={{ marginBottom: '10px' }}>Demo accounts (development only)</p>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {DEMO_ACCOUNTS.map((account) => (
              <button key={account.email} type="button" onClick={() => handleDemoLogin(account)} disabled={submitting} className="btn btn-secondary btn-sm">
                {account.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </AuthLayout>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<Loading full />}>
      <LoginForm />
    </Suspense>
  );
}
