'use client';

import { useId, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

export default function PasswordField({ label, hint, labelAction, ...input }) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  return (
    <div className="form-group">
      <div className="label-row">
        <label className="form-label" htmlFor={id}>{label}</label>
        {labelAction}
      </div>
      <div className="input-icon has-action" style={{ position: 'relative' }}>
        <input id={id} type={visible ? 'text' : 'password'} required className="form-control" style={{ paddingLeft: '12px' }} {...input} />
        <button type="button" className="icon-btn" onClick={() => setVisible(!visible)} aria-label={visible ? 'Hide password' : 'Show password'}>
          {visible ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
      </div>
      {hint && <p className="form-hint">{hint}</p>}
    </div>
  );
}
