'use client';

import { useState } from 'react';
import { Modal, Notice } from './index';

/**
 * Asks before a destructive action. `onConfirm(reason)` may be async: the dialog closes when it
 * resolves, and stays open showing the error message when it throws.
 */
export default function ConfirmDialog({ title, children, confirmLabel, cancelLabel = 'Go back', reasonLabel, reasonPlaceholder, danger = true, onConfirm, onClose }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onConfirm(reason.trim());
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={submit}>
        <p style={{ margin: '0 0 16px', color: 'var(--ink-2)' }}>{children}</p>
        {reasonLabel && (
          <label className="form-group">
            <span className="form-label">{reasonLabel}</span>
            <textarea rows={2} required className="form-control" placeholder={reasonPlaceholder} value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
        )}
        {error && <Notice tone="bad" style={{ marginBottom: '16px' }}>{error}</Notice>}
        <div className="form-actions">
          <button type="button" onClick={onClose} disabled={busy} className="btn btn-secondary">{cancelLabel}</button>
          <button type="submit" disabled={busy || (reasonLabel && !reason.trim())} className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`}>{busy ? 'Please wait…' : confirmLabel}</button>
        </div>
      </form>
    </Modal>
  );
}
