'use client';

import { LogoLoader } from '../Logo';
import React, { useEffect, useRef } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

/** Page title, one-line description and the page's main actions. */
export function PageHeader({ title, description, children }) {
  return (
    <div className="page-head">
      <div style={{ minWidth: 0 }}>
        <h1 className="page-title">{title}</h1>
        {description && <p className="page-desc">{description}</p>}
      </div>
      {children && <div className="page-actions">{children}</div>}
    </div>
  );
}

const STATUS = {
  scheduled: ['Scheduled', 'info'],
  expected: ['Expected', 'warn'],
  checked_in: ['Arrived', 'ok'],
  in_consultation: ['In consultation', 'info'],
  completed: ['Completed', 'ok'],
  cancelled: ['Cancelled', 'bad'],
  pending: ['Pending', 'warn'],
  approved: ['Approved', 'ok'],
  rejected: ['Rejected', 'bad'],
  terminated: ['Ended early', ''],
  urgent: ['Urgent', 'bad'],
  lab_waiting: ['Waiting for lab', 'warn'],
  lab_in_progress: ['Being tested', 'info'],
  lab_done: ['Result received', 'ok'],
  lab_ready: ['Lab result ready', 'ok'],
  lab_new: ['New', 'info'],
  lab_read: ['Read', '']
};

/** The one place appointment and leave statuses get their wording and colour. */
export function StatusBadge({ status }) {
  const [label, tone] = STATUS[status] || [String(status || 'Unknown').replace(/_/g, ' '), ''];
  return <span className={`badge ${tone}`}>{label}</span>;
}

/** "2:30 – 3:10 ጠዋት (8:30 – 9:10 AM)" on two lines: Ethiopian clock, then international. */
export function ClinicTime({ value }) {
  const [ethiopian, international] = String(value || '').split(' (');
  return (
    <div className="time num">
      <span>{ethiopian}</span>
      {international && <span className="cell-sub">{international.replace(/\)$/, '')}</span>}
    </div>
  );
}

const NOTICE_ICON = { ok: CheckCircle2, bad: AlertCircle, warn: AlertTriangle, info: Info };

export function Notice({ tone = 'info', children, action, style }) {
  const Icon = NOTICE_ICON[tone] || Info;
  return (
    <div className={`notice ${tone}`} role={tone === 'bad' ? 'alert' : 'status'} style={style}>
      <Icon size={17} aria-hidden="true" />
      <div className="grow">{children}</div>
      {action}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, children, action }) {
  return (
    <div className="empty">
      {Icon && <Icon size={30} strokeWidth={1.5} aria-hidden="true" />}
      {title && <h3>{title}</h3>}
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function Loading({ children = 'Loading…', full }) {
  if (full) return <div className="loading full" role="status"><LogoLoader /><span className="sr-only">{children}</span></div>;
  return (
    <div className="loading" role="status">
      <span className="spinner" aria-hidden="true" /> {children}
    </div>
  );
}

const initials = (name) => {
  const parts = String(name || '').replace(/^Dr\.?\s*/i, '').trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || '?') + (parts[1]?.[0] || '')).toUpperCase();
};

export function Avatar({ name, src, off }) {
  return (
    <span className={`avatar ${off ? 'off' : ''}`} aria-hidden="true">
      {src ? <img src={src} alt="" /> : initials(name)}
    </span>
  );
}

/** options: [{ id, label }] */
export function Segmented({ options, value, onChange, label }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={value === o.id} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** rows: [[label, value]]; rows with an empty value are left out. */
export function Details({ rows }) {
  return (
    <dl className="dl">
      {rows.filter(([, v]) => v !== undefined && v !== null && v !== '').map(([label, value]) => (
        <React.Fragment key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}

/**
 * Modal dialog. Uses the browser's own <dialog>, which keeps keyboard focus inside and closes on Esc.
 * Clicking outside does not close it, so a half-filled form is never lost by accident.
 */
export function Modal({ title, description, onClose, footer, wide, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
      if (el?.open) el.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={`modal ${wide ? 'wide' : ''}`}
      aria-label={typeof title === 'string' ? title : undefined}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
    >
      <div className="modal-head">
        <div style={{ minWidth: 0 }}>
          <h2 className="modal-title">{title}</h2>
          {description && <p className="modal-sub">{description}</p>}
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button>
      </div>
      <div className="modal-body">{children}</div>
      {footer && <div className="modal-foot">{footer}</div>}
    </dialog>
  );
}
