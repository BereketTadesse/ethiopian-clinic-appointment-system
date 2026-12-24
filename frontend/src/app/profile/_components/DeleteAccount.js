'use client';

import { useState } from 'react';
import API from '@/lib/api';
import { Modal, Notice } from '@/components/ui';
import PasswordField from '@/components/ui/PasswordField';

export default function DeleteAccount({ onDeleted }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const close = () => { setOpen(false); setPassword(''); setError(''); };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await API.delete('/users/delete-me', { data: { password } });
      await onDeleted();
    } catch (err) {
      setError(err.response?.status === 401 ? 'The password is not correct.' : err.response?.data?.message || 'Your account could not be deleted. Try again.');
      setBusy(false);
    }
  };

  return (
    <section className="panel">
      <div className="panel-head"><h2 className="panel-title">Delete account</h2></div>
      <div className="panel-body">
        <p className="cell-sub" style={{ margin: '0 0 16px' }}>Removes your login, for you and the family members on this account. The clinic keeps your medical records and past visits.</p>
        <button type="button" className="btn btn-danger" onClick={() => setOpen(true)}>Delete my account</button>
      </div>
      {open && (
        <Modal title="Delete your account?" onClose={close}>
          <form onSubmit={submit}>
            <p style={{ margin: '0 0 16px', color: 'var(--ink-2)' }}>
              Upcoming appointments for you and your family will be cancelled, and you will no longer be able to log in.
              The clinic keeps your names, medical information and past visits as part of its records. This cannot be undone.
            </p>
            <PasswordField label="Your password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            {error && <Notice tone="bad" style={{ marginBottom: '16px' }}>{error}</Notice>}
            <div className="form-actions">
              <button type="button" onClick={close} disabled={busy} className="btn btn-secondary">Keep my account</button>
              <button type="submit" disabled={busy || !password} className="btn btn-danger">{busy ? 'Deleting…' : 'Delete account'}</button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}
