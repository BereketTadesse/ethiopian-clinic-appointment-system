'use client';

import React, { useState, Suspense } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import API from '@/lib/api';
import AuthLayout from '@/components/AuthLayout';
import { Loading, Notice } from '@/components/ui';
import PasswordField from '@/components/ui/PasswordField';

function ResetPasswordForm() {
  const params = useParams();
  const token = params?.token;
  const router = useRouter();

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    if (password.length < 8) {
      setError('Password must be at least 8 characters long');
      return;
    }

    setLoading(true);

    try {
      await API.post(`/users/reset-password/${token}`, { password });
      setSuccess(true);
      setTimeout(() => {
        router.push('/login');
      }, 2500);
    } catch (err) {
      const resp = err.response?.data;
      setError(resp?.message || 'Password reset failed. The link may be expired.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout title="Choose a new password" lead={success ? undefined : 'You will use it the next time you sign in.'}>
      {success ? (
        <div style={{ marginTop: '20px' }}>
          <Notice tone="ok">Your password is changed. Taking you to sign in…</Notice>
          <Link href="/login" className="btn btn-primary btn-lg btn-block">Sign in now</Link>
        </div>
      ) : (
        <>
          {error && <Notice tone="bad">{error}</Notice>}
          <form onSubmit={handleSubmit}>
            <PasswordField label="New password" autoComplete="new-password" hint="At least 8 characters, with a capital letter and a number." value={password} onChange={(e) => setPassword(e.target.value)} />
            <PasswordField label="Repeat new password" autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
            <button type="submit" disabled={loading} className="btn btn-primary btn-lg btn-block">{loading ? 'Saving…' : 'Save new password'}</button>
          </form>
        </>
      )}
    </AuthLayout>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<Loading full />}>
      <ResetPasswordForm />
    </Suspense>
  );
}
