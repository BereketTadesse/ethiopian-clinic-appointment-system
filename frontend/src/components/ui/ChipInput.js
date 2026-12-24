'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Plus, X } from 'lucide-react';

/** A list of short entries. Text still in the box when the form is submitted is added too, so it is never lost. */
export default function ChipInput({ label, hint, placeholder, minLength = 1, items, onChange }) {
  const id = useId();
  const [text, setText] = useState('');
  const input = useRef(null);
  const latestAdd = useRef(null);

  const add = () => {
    const entry = text.trim();
    if (entry.length < minLength) return;
    if (!items.some((x) => x.toLowerCase() === entry.toLowerCase())) onChange([...items, entry]);
    setText('');
  };

  // The form's own listener runs before React's onSubmit; flushSync makes the entry part of what gets saved.
  // (Adding on blur instead would move the page under the pointer and make the click on Save miss.)
  useLayoutEffect(() => { latestAdd.current = add; });
  useEffect(() => {
    const { form } = input.current;
    const onSubmit = () => flushSync(() => latestAdd.current());
    form?.addEventListener('submit', onSubmit);
    return () => form?.removeEventListener('submit', onSubmit);
  }, []);

  return (
    <div className="form-group">
      <label className="form-label" htmlFor={id}>{label}</label>
      <div style={{ display: 'flex', gap: '8px' }}>
        <input
          ref={input} id={id} type="text" maxLength={200} className="form-control" placeholder={placeholder} value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
        />
        <button type="button" onClick={add} className="btn btn-secondary" aria-label={`Add to ${label.toLowerCase()}`}><Plus size={15} /> Add</button>
      </div>
      {hint && <p className="form-hint">{hint}</p>}
      {items.length > 0 && (
        <div className="slot-list" style={{ marginTop: '8px' }}>
          {items.map((x) => (
            <span key={x} className="tag">{x}<button type="button" onClick={() => onChange(items.filter((y) => y !== x))} aria-label={`Remove ${x}`}><X size={14} /></button></span>
          ))}
        </div>
      )}
    </div>
  );
}
