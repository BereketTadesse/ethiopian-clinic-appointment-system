'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import AuthLayout from '@/components/AuthLayout';
import { Notice } from '@/components/ui';
import PasswordField from '@/components/ui/PasswordField';
import ConsentCheck from '@/components/ConsentCheck';
import { AddressFields, NameFields, emptyName, fullName } from '@/components/IdentityFields';

export default function RegisterPage() {
  const [formData, setFormData] = useState({
    ...emptyName,
    email: '',
    password: '',
    phoneNumber: '+251',
    gender: 'male',
    region: 'Addis Ababa',
    zone: '',
    role: 'patient',
  });
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState('');
  const [errorsList, setErrorsList] = useState([]);
  const [success, setSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const { register } = useAuth();
  const router = useRouter();

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const patch = (changes) => setFormData((prev) => ({ ...prev, ...changes }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setErrorsList([]);
    setSubmitting(true);

    try {
      await register({ ...formData, name: fullName(formData), address: `${formData.zone.trim()}, ${formData.region}`, healthDataConsent: consent });
      setSuccess(true);
      setTimeout(() => router.push('/login'), 2200);
    } catch (err) {
      const resp = err.response?.data;
      setError(resp?.message || 'Registration failed');
      if (resp?.errors) {
        setErrorsList(resp.errors);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout wide title="Create your account" lead="You can add family members after you sign in.">
      {success && <Notice tone="ok">Account created. Taking you to sign in…</Notice>}
      {error && (
        <Notice tone="bad">
          {error}
          {errorsList.length > 0 && (
            <ul style={{ margin: '6px 0 0', paddingLeft: '18px', listStyle: 'disc' }}>
              {errorsList.map((err, idx) => <li key={idx}>{err.message}</li>)}
            </ul>
          )}
        </Notice>
      )}

      <form onSubmit={handleSubmit}>
        <NameFields value={formData} onChange={patch} />
        <div className="form-group">
          <label className="form-label" htmlFor="reg-email">Email</label>
          <input id="reg-email" type="email" name="email" required autoComplete="email" className="form-control" placeholder="name@example.com" value={formData.email} onChange={handleChange} />
        </div>
        <div className="form-row">
        <div className="form-group">
          <label className="form-label" htmlFor="reg-phoneNumber">Phone number</label>
          <input id="reg-phoneNumber" type="tel" name="phoneNumber" required autoComplete="tel" className="form-control" placeholder="+251911223344" value={formData.phoneNumber} onChange={handleChange} />
        </div>
          <div className="form-group">
            <label className="form-label" htmlFor="reg-gender">Gender</label>
            <select id="reg-gender" name="gender" className="form-control" value={formData.gender} onChange={handleChange}>
              <option value="male">Male</option>
              <option value="female">Female</option>
              <option value="other">Other</option>
            </select>
          </div>
        </div>
        <AddressFields short required value={formData} onChange={patch} />
        <PasswordField
          label="Password"
          name="password"
          autoComplete="new-password"
          hint="At least 8 characters, with a capital letter and a number."
          value={formData.password}
          onChange={handleChange}
        />
        <ConsentCheck checked={consent} onChange={setConsent} />
        <button type="submit" disabled={submitting || success} className="btn btn-primary btn-lg btn-block">
          {submitting ? 'Creating account…' : 'Create account'}
        </button>
      </form>

      <p className="auth-foot">Already registered? <Link href="/login" className="link">Sign in</Link></p>
    </AuthLayout>
  );
}
