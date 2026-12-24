'use client';

import React, { useState, Suspense } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import API from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import AuthLayout from '@/components/AuthLayout';
import { Loading, Notice } from '@/components/ui';

function VerifyEmailUpdate() {
  const token = useParams()?.token;
  const { logout } = useAuth();
  const [status, setStatus] = useState('idle'); // 'idle' | 'loading' | 'done' | 'error'
  const [message, setMessage] = useState('');

  // Confirmed with a click rather than on page load: email scanners open links automatically,
  // and the link works only once.
  const confirm = async () => {
    setStatus('loading');
    try {
      const { data } = await API.get(`/users/confirm-email-update/${encodeURIComponent(token)}`);
      setMessage(data.message);
      setStatus('done');
      await logout(); // the saved session still shows the old address
    } catch (err) {
      setMessage(err.response?.data?.message || 'Could not confirm the new email. Please try again.');
      setStatus('error');
    }
  };

  const done = status === 'done';
  return (
    <AuthLayout title={done ? 'Email updated' : 'Confirm your new email'} lead={done ? message : 'Confirm to start using this email address for your clinic account.'}>
      {status === 'error' && <Notice tone="bad">{message}</Notice>}
      {done ? (
        <Link href="/login" className="btn btn-primary btn-lg btn-block">Sign in</Link>
      ) : (
        <button type="button" onClick={confirm} disabled={status === 'loading'} className="btn btn-primary btn-lg btn-block">
          {status === 'loading' ? 'Confirming…' : 'Confirm email'}
        </button>
      )}
    </AuthLayout>
  );
}

export default function VerifyEmailUpdatePage() {
  return (
    <Suspense fallback={<Loading full />}>
      <VerifyEmailUpdate />
    </Suspense>
  );
}
