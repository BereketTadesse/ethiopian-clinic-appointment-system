'use client';

import { useState } from 'react';
import { Upload, X } from 'lucide-react';
import { resultFlag, saveDraft, sampleTypes, sendResults, testNames } from '@/lib/lab';
import { Details, Modal, Notice } from '@/components/ui';
import { FileList, LabResult, patientLine } from '@/components/lab/LabParts';

const MAX_FILE_MB = 5;

/** One request: the technician types the values, uploads a file, or both. Read-only once sent. */
export default function RequestModal({ request, onClose, onSent }) {
  const [rows, setRows] = useState(request.rows);
  const [comment, setComment] = useState(request.comment);
  const [files, setFiles] = useState(request.files);
  const [error, setError] = useState('');
  const sent = request.status === 'done';

  const set = (index, key) => (e) => setRows(rows.map((r, i) => (i === index ? { ...r, [key]: e.target.value } : r)));

  const addFiles = (e) => {
    const chosen = [...e.target.files];
    e.target.value = '';
    const usable = chosen.filter((f) => (f.type.startsWith('image/') || f.type === 'application/pdf') && f.size <= MAX_FILE_MB * 1024 * 1024);
    setError(usable.length < chosen.length ? `Only photos and PDF files up to ${MAX_FILE_MB} MB can be added.` : '');
    setFiles([...files, ...usable.map((f) => ({ name: f.name, type: f.type, url: URL.createObjectURL(f) }))]);
  };

  const handleSend = (e) => {
    e.preventDefault();
    const missing = rows.filter((r) => !r.value.trim());
    if (missing.length > 0 && files.length === 0) {
      setError(`Enter a result for ${missing.map((r) => r.name).join(', ')}, or upload the result as a file.`);
      return;
    }
    sendResults(request.id, { rows, comment: comment.trim(), files });
    onSent();
  };

  return (
    <Modal
      wide
      title={request.patientName}
      description={patientLine(request)}
      onClose={onClose}
      footer={sent ? <button type="button" className="btn btn-secondary" onClick={onClose}>Close</button> : (
        <>
          <button type="button" className="btn btn-secondary" onClick={() => { saveDraft(request.id, { rows, comment, files }); onClose(); }}>Save draft</button>
          <button type="submit" form="lab-result" className="btn btn-primary">Send to doctor</button>
        </>
      )}
    >
      {request.urgent && !sent && <Notice tone="bad" style={{ marginBottom: '16px' }}><strong>Urgent</strong></Notice>}
      <Details rows={[
        ['Tests', testNames(request)],
        ['Sample', sampleTypes(request)],
        ['Ordered by', request.doctorName],
        ['Doctor’s note', request.note]
      ]} />
      <h3 className="form-section" style={{ marginTop: '20px' }}>Results</h3>
      {sent ? <LabResult request={request} /> : (
        <form id="lab-result" onSubmit={handleSend}>
          {rows.map((r, i) => {
            const flag = resultFlag(r);
            return (
              <fieldset key={r.name} className="result-row">
                <legend>{r.name} {flag && <span className="badge bad">{flag}</span>}</legend>
                <label className="wide"><span className="form-label">Result</span><input className="form-control" value={r.value} onChange={set(i, 'value')} /></label>
                <label><span className="form-label">Unit</span><input className="form-control" value={r.unit} onChange={set(i, 'unit')} /></label>
                <label><span className="form-label">Normal from</span><input className="form-control" inputMode="decimal" value={r.low} onChange={set(i, 'low')} /></label>
                <label><span className="form-label">Normal to</span><input className="form-control" inputMode="decimal" value={r.high} onChange={set(i, 'high')} /></label>
              </fieldset>
            );
          })}
          <div className="form-group">
            <div>
              <label className="btn btn-secondary file-btn">
                <Upload size={16} /> Upload photo or PDF
                <input type="file" multiple accept="image/*,application/pdf" className="sr-only" onChange={addFiles} />
              </label>
            </div>
            <FileList files={files}>
              {(f) => <button type="button" className="icon-btn" aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((x) => x !== f))}><X size={16} /></button>}
            </FileList>
          </div>
          <label className="form-group">
            <span className="form-label">Comment for the doctor (optional)</span>
            <textarea rows={2} className="form-control" value={comment} onChange={(e) => setComment(e.target.value)} />
          </label>
          {error && <Notice tone="bad">{error}</Notice>}
        </form>
      )}
    </Modal>
  );
}
