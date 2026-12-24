'use client';

import React, { useEffect, useState } from 'react';
import { Check, Copy, Plus, TestTube, Users } from 'lucide-react';
import API from '@/lib/api';
import { Avatar, Details, EmptyState, Loading, Modal, Notice } from '@/components/ui';

/** Staff who only need a sign-in, by the ?tab= that lists them. Doctors also have a schedule: see AddDoctorModal. */
export const STAFF_ACCOUNTS = {
  receptionists: {
    title: 'Receptionists', one: 'receptionist', path: 'receptionist', icon: Users, email: 'reception@clinic.et',
    description: 'Front desk staff who check patients in and book walk-ins.',
    can: 'They can check patients in and book walk-ins.', cannot: 'They cannot change clinic settings.'
  },
  technicians: {
    title: 'Lab technicians', one: 'lab technician', path: 'technician', icon: TestTube, email: 'lab@clinic.et',
    description: 'Laboratory staff who receive test requests and send results to the doctor.',
    can: 'They can open the laboratory page and send results to doctors.', cannot: 'They cannot see patients’ full medical history.'
  }
};

const EMPTY_FORM = { name: '', email: '', phoneNumber: '', password: '', gender: 'female', address: 'Addis Ababa, Bole' };

/** The list of one kind of staff, with suspend and reactivate, and the form to add someone. */
export default function StaffAccounts({ kind, adding, setAdding, notify, notifyError }) {
  const staff = STAFF_ACCOUNTS[kind];
  const [people, setPeople] = useState(null); // null while loading

  const load = async () => {
    try {
      const res = await API.get(`/users/admin/${staff.path}s`);
      setPeople(res.data?.data || []);
    } catch (err) {
      setPeople((current) => current || []);
      notifyError(`Could not load the ${staff.one} list: ${err.response?.data?.message || err.message}`);
    }
  };

  useEffect(() => {
    load();
    return () => setAdding(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggle = async (id) => {
    try {
      const res = await API.patch(`/users/admin/${staff.path}s/${id}/toggle`);
      setPeople((current) => current.map((p) => (p._id === id ? { ...p, isActive: res.data.data.isActive } : p)));
      notify(res.data.message);
    } catch (err) {
      notifyError(err.response?.data?.message || `Could not change this ${staff.one}'s access.`);
    }
  };

  return (
    <>
      <section className="panel table-wrap">
        {people === null ? <Loading>Loading…</Loading> : people.length === 0 ? (
          <EmptyState
            icon={staff.icon} title={`No ${staff.one}s yet`}
            action={<button type="button" onClick={() => setAdding(true)} className="btn btn-primary btn-sm"><Plus size={15} /> Add {staff.one}</button>}
          >
            {staff.can} {staff.cannot}
          </EmptyState>
        ) : (
          <table className="table stack-sm">
            <thead><tr><th>Name</th><th>Phone</th><th>Location</th><th>Added</th><th>Access</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {people.map((p) => (
                <tr key={p._id} className={p.isActive ? '' : 'is-off'}>
                  <td>
                    <div className="person">
                      <Avatar name={p.name} off={!p.isActive} />
                      <div><div className="cell-main">{p.name}</div><div className="cell-sub">{p.email}</div></div>
                    </div>
                  </td>
                  <td className="num">{p.phoneNumber || '—'}</td>
                  <td>{p.address || '—'}</td>
                  <td className="num">{p.createdAt ? new Date(p.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}</td>
                  <td><span className={`badge ${p.isActive ? 'ok' : ''}`}>{p.isActive ? 'Active' : 'Suspended'}</span></td>
                  <td>
                    <div className="row-actions">
                      <button type="button" onClick={() => toggle(p._id)} className={`btn btn-quiet btn-sm ${p.isActive ? 'danger' : ''}`}>{p.isActive ? 'Suspend' : 'Reactivate'}</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      {adding && <AddStaffModal staff={staff} onAdded={load} onClose={() => setAdding(false)} />}
    </>
  );
}

function AddStaffModal({ staff, onAdded, onClose }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [created, setCreated] = useState(null); // the sign-in details, shown once
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const signInUrl = `${window.location.origin}/login`;
  const field = (key) => ({ className: 'form-control', value: form[key], onChange: (e) => setForm({ ...form, [key]: e.target.value }) });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await API.post(`/users/admin/${staff.path}`, form);
      setCreated(form);
      onAdded();
    } catch (err) {
      setError(err.response?.data?.message || `The ${staff.one} could not be added.`);
    } finally {
      setSaving(false);
    }
  };

  if (created) {
    const copy = async () => {
      await navigator.clipboard.writeText(`Clinic sign-in\nName: ${created.name}\nEmail: ${created.email}\nPassword: ${created.password}\nSign in at: ${signInUrl}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    };
    return (
      <Modal
        title={`${staff.one[0].toUpperCase()}${staff.one.slice(1)} added`} description="Give them these details. The password is not shown again." onClose={onClose}
        footer={(
          <>
            <button type="button" className="btn btn-secondary" onClick={copy}>{copied ? <Check size={16} /> : <Copy size={16} />} {copied ? 'Copied' : 'Copy details'}</button>
            <button type="button" onClick={onClose} className="btn btn-primary">Done</button>
          </>
        )}
      >
        <Details rows={[['Name', created.name], ['Email', created.email], ['Temporary password', created.password], ['Sign in at', signInUrl]]} />
      </Modal>
    );
  }

  return (
    <Modal title={`Add a ${staff.one}`} description={staff.can} onClose={onClose}>
      <form onSubmit={handleSubmit}>
        <label className="form-group"><span className="form-label">Full name</span><input type="text" required minLength={2} placeholder="e.g. Selamawit Tadesse" {...field('name')} /></label>
        <div className="form-row">
          <label className="form-group"><span className="form-label">Email (used to sign in)</span><input type="email" required placeholder={staff.email} {...field('email')} /></label>
          <label className="form-group"><span className="form-label">Phone number</span><input type="text" required minLength={9} placeholder="+251 91 122 3344" {...field('phoneNumber')} /></label>
        </div>
        <div className="form-row">
          <label className="form-group"><span className="form-label">Temporary password</span><input type="text" required minLength={6} autoComplete="off" placeholder="At least 6 characters" {...field('password')} /></label>
          <label className="form-group"><span className="form-label">Gender</span>
            <select {...field('gender')}><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option></select>
          </label>
        </div>
        <label className="form-group"><span className="form-label">Location or branch</span><input type="text" {...field('address')} /></label>
        {error && <Notice tone="bad">{error}</Notice>}
        <div className="form-actions">
          <button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button>
          <button type="submit" disabled={saving} className="btn btn-primary">{saving ? 'Adding…' : `Add ${staff.one}`}</button>
        </div>
      </form>
    </Modal>
  );
}
