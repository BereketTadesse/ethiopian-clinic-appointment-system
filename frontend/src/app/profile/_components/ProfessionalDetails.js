'use client';

import React, { useEffect, useState } from 'react';
import { clinicApi } from '@/lib/api';
import { Details, Loading, Notice } from '@/components/ui';

/** Doctors only. Specialty and license are set by the administrator; the doctor edits the rest. */
export default function ProfessionalDetails({ doctorId }) {
  const [record, setRecord] = useState(null);
  const [form, setForm] = useState({ yearsOfExperience: 0, bio: '' });
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState(null); // { tone, text }

  useEffect(() => {
    let current = true;
    clinicApi.get(`/getAllDoctors/${doctorId}`).then((res) => {
      if (!current) return;
      const doctor = res.data.data;
      setRecord(doctor);
      setForm({ yearsOfExperience: doctor.yearsOfExperience ?? 0, bio: doctor.bio || '' });
    }).catch((err) => {
      if (!current) return;
      setLoadError(err.response?.status === 404
        ? 'Your doctor record has not been set up yet. Ask the clinic administrator to add it.'
        : 'Your professional details could not be loaded. Refresh the page to try again.');
    });
    return () => { current = false; };
  }, [doctorId]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setResult(null);
    try {
      await clinicApi.patch('/me', { yearsOfExperience: Number(form.yearsOfExperience), bio: form.bio.trim() });
      setResult({ tone: 'ok', text: 'Professional details saved.' });
    } catch (err) {
      setResult({ tone: 'bad', text: err.response?.data?.message || 'Your professional details could not be saved.' });
    } finally {
      setSaving(false);
    }
  };

  if (loadError) return <Notice tone="warn">{loadError}</Notice>;
  if (!record) return <section className="panel"><Loading>Loading your professional details…</Loading></section>;

  return (
    <form onSubmit={handleSave} className="panel" style={{ maxWidth: '680px' }}>
      <div className="panel-body">
        {result && <Notice tone={result.tone} style={{ marginBottom: '16px' }}>{result.text}</Notice>}
        <Details rows={[['Specialty', record.specialization || 'Not recorded'], ['License', record.licenseNumber || 'Not recorded']]} />
        <p className="form-hint" style={{ margin: '8px 0 20px' }}>The clinic administrator sets your specialty and license.</p>
        <label className="form-group" style={{ maxWidth: '200px' }}>
          <span className="form-label">Years of experience</span>
          <input type="number" required min="0" max="60" className="form-control" value={form.yearsOfExperience} onChange={(e) => setForm({ ...form, yearsOfExperience: e.target.value })} />
        </label>
        <label className="form-group">
          <span className="form-label">Short description</span>
          <textarea rows={3} maxLength={1000} className="form-control" value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} />
        </label>
      </div>
      <div className="modal-foot"><button type="submit" disabled={saving} className="btn btn-primary">{saving ? 'Saving…' : 'Save details'}</button></div>
    </form>
  );
}
