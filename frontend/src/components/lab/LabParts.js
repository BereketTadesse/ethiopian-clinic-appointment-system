'use client';

import { FileText } from 'lucide-react';
import { Notice } from '@/components/ui';
import { resultFlag } from '@/lib/lab';

/** Remove together with LAB_PREVIEW once the backend stores lab requests. */
export const PreviewNotice = () => (
  <Notice tone="warn"><strong>Preview.</strong> Laboratory requests and results are not saved yet. They disappear when the page is refreshed, so do not use them for real patients.</Notice>
);

export const patientLine = (r) => [r.age && `${r.age} years`, r.gender, r.cardNumber].filter(Boolean).join(', ');

export function FileList({ files, children }) {
  return (
    <ul className="file-list">
      {files.map((f) => (
        <li key={f.url}>
          <a href={f.url} target="_blank" rel="noreferrer" className="link">
            {f.type.startsWith('image/') ? <img src={f.url} alt="" /> : <FileText size={20} aria-hidden="true" />} {f.name}
          </a>
          {children?.(f)}
        </li>
      ))}
    </ul>
  );
}

/** Finished results, read-only. */
export function LabResult({ request }) {
  const rows = request.rows.filter((r) => r.value.trim());
  return (
    <div>
      {rows.length > 0 && (
        <div className="table-wrap" style={{ border: '1px solid var(--line)', borderRadius: 'var(--r)' }}>
          <table className="table">
            <thead><tr><th>Test</th><th>Result</th><th>Normal range</th></tr></thead>
            <tbody>
              {rows.map((r) => {
                const flag = resultFlag(r);
                const range = r.low && r.high ? `${r.low} – ${r.high}` : r.low ? `${r.low} or more` : r.high ? `${r.high} or less` : '';
                return (
                  <tr key={r.name}>
                    <td>{r.name}</td>
                    <td className="cell-main num">{r.value} {r.unit} {flag && <span className="badge bad" style={{ marginLeft: '6px' }}>{flag}</span>}</td>
                    <td className="num">{range ? `${range} ${r.unit}` : <span className="cell-sub">Not given</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {request.files.length > 0 && <FileList files={request.files} />}
      {request.comment && <p style={{ margin: '12px 0 0', fontSize: '0.875rem' }}><span className="cell-sub">Laboratory comment:</span> {request.comment}</p>}
    </div>
  );
}
