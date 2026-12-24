'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import API from '@/lib/api';
import AuthLayout from '@/components/AuthLayout';
import { Notice } from '@/components/ui';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setSuccess(false);

    try {
      // Calls POST /api/users/forgot-password
      await API.post('/users/forgot-password', { email });
      setSuccess(true);
    } catch (err) {
      const resp = err.response?.data;
      setError(resp?.message || 'Failed to send reset link. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Reset your password"
      lead={success ? undefined : 'Enter the email you registered with and we will send you a link to choose a new password.'}
    >
      {success ? (
        <div style={{ marginTop: '20px' }}>
          <Notice tone="ok">
            If an account exists for <strong>{email}</strong>, we have sent it a reset link. The link works for 1 hour.
          </Notice>
          <Link href="/login" className="btn btn-primary btn-lg btn-block">Back to sign in</Link>
        </div>
      ) : (
        <>
          {error && <Notice tone="bad">{error}</Notice>}
          <form onSubmit={handleSubmit}>
            <div className="form-group">
              <label className="form-label" htmlFor="forgot-email">Email</label>
              <input id="forgot-email" type="email" required autoComplete="email" className="form-control" placeholder="name@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <button type="submit" disabled={loading} className="btn btn-primary btn-lg btn-block">{loading ? 'Sending…' : 'Send reset link'}</button>
          </form>
          <p className="auth-foot"><Link href="/login" className="link">Back to sign in</Link></p>
        </>
      )}
    </AuthLayout>
  );
}
