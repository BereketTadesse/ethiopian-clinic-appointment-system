'use client';

import React from 'react';
import { Building2, Plus, X } from 'lucide-react';
import { Notice } from '@/components/ui';
import { LogoMark } from '@/components/Logo';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

function Field({ label, ...input }) {
  return (
    <label className="form-group">
      <span className="form-label">{label}</span>
      {input.rows ? <textarea className="form-control" {...input} /> : <input type="text" className="form-control" {...input} />}
    </label>
  );
}

function ImagePicker({ label, hint, file, inputRef, preview, onChange, onRemove, onClear, accept, wide, fallback }) {
  return (
    <div className="form-group">
      <span className="form-label">{label}</span>
      <div style={{ display: 'flex', gap: '16px', alignItems: 'center', flexWrap: 'wrap' }}>
        <span className="image-box" style={{ width: wide ? '176px' : '72px' }}>
          {preview ? <img src={preview} alt="" style={{ objectFit: wide ? 'cover' : 'contain' }} /> : fallback || <Building2 size={24} aria-hidden="true" />}
        </span>
        <div style={{ minWidth: 0 }}>
          <input ref={inputRef} type="file" accept={accept} onChange={onChange} hidden />
          <div style={{ display: 'flex', gap: '8px' }}>
            <button type="button" onClick={() => inputRef.current?.click()} className="btn btn-secondary btn-sm">{preview ? 'Replace' : 'Choose image'}</button>
            {file && <button type="button" onClick={onRemove} className="btn btn-quiet btn-sm">Undo</button>}
            {!file && preview && <button type="button" onClick={onClear} className="btn btn-quiet btn-sm">Remove</button>}
          </div>
          <p className="form-hint" style={{ marginTop: '6px', overflowWrap: 'anywhere' }}>{file ? `${file.name}, saved when you save the profile` : hint}</p>
        </div>
      </div>
    </div>
  );
}

export default function ProfileEditForm({
  coverFile, coverInputRef, coverPreviewUrl, editClinicForm: f, error, handleAddService, handleCancelEditing, handleCoverFileChange,
  handleLogoFileChange, handleRemoveSelectedCover, handleRemoveSelectedLogo, handleRemoveService, handleSaveClinicProfile, handleToggleDay,
  logoFile, logoInputRef, logoPreviewUrl, newServiceInput, savingProfile, setEditClinicForm, setNewServiceInput, setShowManualUrl, showManualUrl
}) {
  const clearImage = (key) => setEditClinicForm({ ...f, media: { ...f.media, [key]: '' } });
  const set = (key) => (e) => setEditClinicForm({ ...f, [key]: e.target.value });
  const setIn = (group, key) => (e) => setEditClinicForm({ ...f, [group]: { ...f[group], [key]: e.target.value } });
  const setCoord = (key) => (e) => setEditClinicForm({ ...f, location: { ...f.location, coordinates: { ...f.location.coordinates, [key]: e.target.value } } });

  return (
    <form onSubmit={handleSaveClinicProfile} className="panel" style={{ maxWidth: '860px' }}>
      <div className="panel-body">
        <h2 className="form-section">Name and branding</h2>
        <div className="form-row">
          <Field label="Clinic name" required value={f.name} onChange={set('name')} />
          <Field label="Reception phone" type="tel" required placeholder="+251911234567" value={f.phoneNumber} onChange={set('phoneNumber')} />
        </div>
        <Field label="Description" rows={3} value={f.description} onChange={set('description')} />
        <div className="form-row">
          <ImagePicker
            label="Logo" hint={f.media.logo ? 'Square image, up to 5 MB' : 'Standard logo in use. Upload a square image to replace it.'}
            fallback={<span className="logo-loader"><LogoMark size={48} /></span>} onClear={() => clearImage('logo')} file={logoFile} inputRef={logoInputRef} preview={logoPreviewUrl || f.media.logo}
            onChange={handleLogoFileChange} onRemove={handleRemoveSelectedLogo} accept="image/png,image/jpeg,image/webp,image/svg+xml"
          />
          <ImagePicker
            wide label="Cover photo" hint="Wide image, up to 5 MB" onClear={() => clearImage('coverImage')} file={coverFile} inputRef={coverInputRef} preview={coverPreviewUrl || f.media.coverImage}
            onChange={handleCoverFileChange} onRemove={handleRemoveSelectedCover} accept="image/png,image/jpeg,image/webp"
          />
        </div>
        <button type="button" className="link" aria-expanded={showManualUrl} onClick={() => setShowManualUrl(!showManualUrl)} style={{ fontSize: '0.8125rem', marginBottom: '16px' }}>
          {showManualUrl ? 'Hide image links' : 'Use image links instead'}
        </button>
        {showManualUrl && (
          <div className="form-row">
            <Field label="Logo link" type="url" placeholder="https://" value={f.media.logo} onChange={setIn('media', 'logo')} />
            <Field label="Cover photo link" type="url" placeholder="https://" value={f.media.coverImage} onChange={setIn('media', 'coverImage')} />
          </div>
        )}

        <h2 className="form-section">Contact</h2>
        <div className="form-row">
          <Field label="Email" type="email" value={f.email} onChange={set('email')} />
          <Field label="Website" type="url" placeholder="https://" value={f.website} onChange={set('website')} />
        </div>

        <h2 className="form-section">Address</h2>
        <div className="form-row">
          <Field label="City" value={f.location.city} onChange={setIn('location', 'city')} />
          <Field label="Sub-city (ክፍለ ከተማ)" value={f.location.subCity} onChange={setIn('location', 'subCity')} />
          <Field label="Woreda (ወረዳ)" value={f.location.woreda} onChange={setIn('location', 'woreda')} />
        </div>
        <Field label="Street or landmark" value={f.location.fullAddress} onChange={setIn('location', 'fullAddress')} />
        <div className="form-row">
          <Field label="Latitude (optional)" type="number" step="any" min="-90" max="90" value={f.location.coordinates.latitude} onChange={setCoord('latitude')} />
          <Field label="Longitude (optional)" type="number" step="any" min="-180" max="180" value={f.location.coordinates.longitude} onChange={setCoord('longitude')} />
        </div>

        <h2 className="form-section">Opening hours</h2>
        <div className="form-row">
          <Field label="Opens" type="time" required value={f.workingHours.openTime} onChange={setIn('workingHours', 'openTime')} />
          <Field label="Closes" type="time" required value={f.workingHours.closeTime} onChange={setIn('workingHours', 'closeTime')} />
        </div>
        <fieldset className="form-group">
          <legend className="form-label" style={{ marginBottom: '6px' }}>Open days</legend>
          <div className="slot-list">
            {DAYS.map((day) => (
              <button key={day} type="button" className="chip" aria-pressed={f.workingHours.openDays.includes(day)} onClick={() => handleToggleDay(day)}>{day}</button>
            ))}
          </div>
        </fieldset>

        <h2 className="form-section">Services</h2>
        {f.services.length > 0 && (
          <div className="slot-list" style={{ marginBottom: '12px' }}>
            {f.services.map((s) => (
              <span key={s} className="tag">{s}<button type="button" onClick={() => handleRemoveService(s)} aria-label={`Remove ${s}`}><X size={14} /></button></span>
            ))}
          </div>
        )}
        <div style={{ display: 'flex', gap: '8px', maxWidth: '420px', marginBottom: '16px' }}>
          <input
            type="text" className="form-control" placeholder="Cardiology" aria-label="New service" value={newServiceInput} onChange={(e) => setNewServiceInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddService(); } }}
          />
          <button type="button" onClick={handleAddService} className="btn btn-secondary"><Plus size={15} /> Add</button>
        </div>
        {error && <Notice tone="bad">{error}</Notice>}
      </div>
      <div className="modal-foot">
        <button type="button" onClick={handleCancelEditing} disabled={savingProfile} className="btn btn-secondary">Cancel</button>
        <button type="submit" disabled={savingProfile} className="btn btn-primary">{savingProfile ? 'Saving…' : 'Save profile'}</button>
      </div>
    </form>
  );
}
