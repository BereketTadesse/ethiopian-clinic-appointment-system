'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import API, { appointmentApi } from '@/lib/api';
import { AlertTriangle } from 'lucide-react';
import { Avatar, Details, EmptyState, Loading, Notice, PageHeader, Segmented } from '@/components/ui';
import PasswordField from '@/components/ui/PasswordField';
import PatientCard from '@/components/PatientCard';
import ConsentCheck from '@/components/ConsentCheck';
import { ADDRESS_PARTS, AddressFields, NameFields, addressParts, emptyName, nameParts } from '@/components/IdentityFields';
import MedicalFields, { PREGNANCY, toMedicalForm, toMedicalPayload } from '@/components/MedicalFields';
import DeleteAccount from './_components/DeleteAccount';
import ProfessionalDetails from './_components/ProfessionalDetails';

const ROLE = { patient: 'Patient', doctor: 'Doctor', receptionist: 'Receptionist', technician: 'Laboratory technician', admin: 'Administrator' };

export default function PatientProfilePage() {
  const { user, updateUserState, logout, mounted } = useAuth();
  const router = useRouter();

  const [activeTab, setActiveTab] = useState('overview'); // 'overview' | 'medical' | 'personal' | 'professional' (doctors) | 'security'
  const [cardNumber, setCardNumber] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // Personal Info State
  const [personalData, setPersonalData] = useState({
    name: '',
    phoneNumber: '',
    address: '',
    gender: 'male',
    birthDate: '',
    nationalId: '',
    ...emptyName, // patients only: the parts the full name is built from
    ...addressParts(null),
  });

  const [saved, setSaved] = useState({ phoneNumber: '', address: '' }); // as stored on the server

  // Avatar state
  const [avatarFile, setAvatarFile] = useState(null);
  const [previewURL, setPreviewURL] = useState('');

  const [medicalData, setMedicalData] = useState(() => toMedicalForm(null, 'spouse'));
  const [consented, setConsented] = useState(true); // whether an agreement is already on record
  const [consentChecked, setConsentChecked] = useState(false);
  const [visits, setVisits] = useState(null); // null while loading, 'error' if they could not be loaded
  const [profileFailed, setProfileFailed] = useState(false); // saving now would overwrite details we could not show

  // Password Change State
  const [passwordData, setPasswordData] = useState({
    oldPassword: '',
    newPassword: '',
    confirmPassword: ''
  });
  const [changingPassword, setChangingPassword] = useState(false);
  const leaving = useRef(false); // signing out after a password change or account deletion, which redirect themselves

  // Email Change State (the address only changes after the emailed link is confirmed)
  const [emailData, setEmailData] = useState({ newEmail: '', currentPassword: '' });
  const [requestingEmail, setRequestingEmail] = useState(false);

  const handleRequestEmailChange = async (e) => {
    e.preventDefault();
    setRequestingEmail(true);
    setMessage('');
    setError('');
    try {
      const { data } = await API.post('/users/request-email-update', {
        newEmail: emailData.newEmail,
        currentpassword: emailData.currentPassword
      });
      setMessage(data.message);
      setEmailData({ newEmail: '', currentPassword: '' });
    } catch (err) {
      setError(err.response?.data?.message || 'Could not request the email change');
    } finally {
      setRequestingEmail(false);
    }
  };

  // Fetch complete profile from backend
  const fetchFullProfile = async (userId) => {
    try {
      setLoading(true);
      setError('');
      // Calls GET /api/users/profile/:id
      const { data } = await API.get(`/users/profile/${userId}`);
      const profile = data.data;

      if (profile) {
        // Core user fields
        const u = profile.user || user;
        setPersonalData({
          name: u.name || '',
          phoneNumber: u.phoneNumber || '',
          address: u.address || profile.address || '',
          gender: u.gender || profile.gender || 'male',
          nationalId: u.nationalId || '',
          ...nameParts(u),
          ...addressParts(u),
          birthDate: u.birthDate || profile.birthDate ? new Date(u.birthDate || profile.birthDate).toISOString().split('T')[0] : '',
        });

        setSaved({ phoneNumber: u.phoneNumber || '', address: u.address || '' });

        if (u.profilePicture) {
          setPreviewURL(u.profilePicture);
        }

        setMedicalData(toMedicalForm(profile, 'spouse'));
        setConsented(Boolean(u.healthDataConsent?.acceptedAt));
        setProfileFailed(false);
      }
    } catch (err) {
      console.error('Error loading patient profile:', err);
      setProfileFailed(true);
      setError('Your profile could not be loaded. Refresh the page before making changes.');
      if (user) {
        setPersonalData({
          nationalId: '',
          ...nameParts(user),
          ...addressParts(null),
          name: user.name || '',
          phoneNumber: user.phoneNumber || '',
          address: user.address || '',
          gender: user.gender || 'male',
          birthDate: user.birthDate ? new Date(user.birthDate).toISOString().split('T')[0] : '',
        });
        if (user.profilePicture) setPreviewURL(user.profilePicture);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (mounted) {
      if (!user) {
        if (!leaving.current) router.push('/login');
      } else {
        const userId = user._id || user.id;
        if (userId) {
          fetchFullProfile(userId);
        }
        if (user.role === 'patient') {
          appointmentApi.get('/appointments/history').then((res) => {
            // The account holder's own finished visits; family members have their own cards
            setVisits((res.data?.data || []).filter((a) => a.status === 'completed' && !a.familyMemberId));
          }).catch(() => setVisits('error'));
          appointmentApi.get('/cards/me').then((res) => setCardNumber(res.data?.data?.cardNumber || '')).catch(() => {}); // no card before the first booking
        }
      }
    }
  }, [mounted, user, router]);

  // Handle avatar select
  const handleAvatarChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setAvatarFile(file);
      setPreviewURL(URL.createObjectURL(file));
    }
  };

  // 1. Save Personal Details (with Cloudinary avatar)
  const handleSavePersonal = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMessage('');
    setError('');

    try {
      const formData = new FormData();
      // The server rejects a blank phone or address, so one that was never filled in is left out
      if (personalData.phoneNumber.trim() || saved.phoneNumber) formData.append('phoneNumber', personalData.phoneNumber.trim());
      if (user.role === 'patient') {
        for (const key of [...Object.keys(emptyName), ...ADDRESS_PARTS, 'nationalId']) formData.append(key, personalData[key].trim());
      } else {
        formData.append('name', personalData.name);
        if (personalData.address.trim() || saved.address) formData.append('address', personalData.address.trim());
      }
      formData.append('gender', personalData.gender);
      if (personalData.birthDate) {
        formData.append('birthDate', personalData.birthDate);
      }
      if (avatarFile) {
        formData.append('profilePicture', avatarFile);
      }

      const { data } = await API.put('/users/update-profile', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      setMessage('Personal details saved.');
      if (data.data?.user) {
        updateUserState(data.data.user);
      } else if (data.user) {
        updateUserState(data.user);
      }
      setAvatarFile(null);
    } catch (err) {
      setError(err.response?.data?.errors?.[0]?.message || err.response?.data?.message || 'Your details could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  // 2. Save Medical Information
  const handleSaveMedical = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMessage('');
    setError('');

    try {
      await API.put('/users/update-profile', {
        ...toMedicalPayload(medicalData, personalData.gender),
        ...(!consented && consentChecked && { healthDataConsent: true })
      });

      setMessage('Medical information saved.');
      const userId = user._id || user.id;
      if (userId) fetchFullProfile(userId);
    } catch (err) {
      setError(err.response?.data?.errors?.[0]?.message || err.response?.data?.message || 'Your medical information could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (passwordData.newPassword !== passwordData.confirmPassword) {
      setError('New passwords do not match');
      return;
    }
    if (passwordData.newPassword.length < 8) {
      setError('New password must be at least 8 characters long');
      return;
    }
    setChangingPassword(true);
    setMessage('');
    setError('');
    try {
      const { data } = await API.post('/users/change-password', {
        oldPassword: passwordData.oldPassword,
        newPassword: passwordData.newPassword
      });
      // The server ended the earlier sessions and started a new one. End that one too, so the
      // person signs in again with the new password.
      if (data.accessToken) localStorage.setItem('accessToken', data.accessToken);
      leaving.current = true;
      await logout();
      router.replace('/login?passwordChanged=true');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to change password');
    } finally {
      setChangingPassword(false);
    }
  };

  if (!mounted || !user) return <Loading full />;

  const isPatient = user.role === 'patient' || !user.role;
  const isDoctor = user.role === 'doctor';
  // Doctors have no overview: it would only repeat the fields of their Personal details form
  const tab = isDoctor && activeTab === 'overview' ? 'personal' : activeTab;
  const contact = medicalData.emergencyContact;
  const setPersonal = (patch) => setPersonalData((prev) => ({ ...prev, ...patch }));
  const text = (items) => items.join(', ') || 'None recorded';
  const displayName = personalData.name || user.name;
  const showTab = (next) => { setMessage(''); setError(''); setActiveTab(next); };

  return (
    <div className="page">
      <div className="container stack" style={{ maxWidth: '980px' }}>
        <PageHeader title="My profile" description={isPatient ? 'Your details, medical information and sign-in settings.' : 'Your details and sign-in settings.'} />

        <div>
          <Segmented
            label="Profile section" value={tab} onChange={showTab}
            options={[
              ...(isDoctor ? [] : [{ id: 'overview', label: 'Overview' }]),
              ...(isPatient ? [{ id: 'medical', label: 'Medical information' }] : []),
              { id: 'personal', label: 'Personal details' },
              ...(isDoctor ? [{ id: 'professional', label: 'Professional details' }] : []),
              { id: 'security', label: 'Password and email' }
            ]}
          />
        </div>

        {message && <Notice tone="ok">{message}</Notice>}
        {error && <Notice tone="bad">{error}</Notice>}

        {loading ? (
          <section className="panel"><Loading>Loading your profile…</Loading></section>
        ) : (
          <>
            {tab === 'overview' && (
              <>
                <section className="panel panel-body person" style={{ flexWrap: 'wrap' }}>
                  <span className="avatar-lg"><Avatar name={displayName} src={previewURL} /></span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <h2 style={{ fontSize: '1.125rem', fontWeight: 600, margin: 0 }}>{displayName}</h2>
                    <div className="cell-sub" style={{ overflowWrap: 'anywhere' }}>{ROLE[user.role] || 'Patient'} · {user.email}</div>
                  </div>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => showTab('personal')}>Edit details</button>
                </section>

                <div className="two-col" style={{ alignItems: 'start' }}>
                  {isPatient && (
                    <PatientCard number={cardNumber} rows={[['Name', displayName], ['Blood type', medicalData.bloodType || 'Not recorded'], ['Allergies', medicalData.allergies.join(', ') || 'None recorded']]} />
                  )}
                  <section className="panel">
                    <div className="panel-head"><h2 className="panel-title">Contact details</h2></div>
                    <div className="panel-body">
                      <Details
                        rows={[
                          ['Phone', personalData.phoneNumber || 'Not recorded'],
                          ['Address', personalData.address || 'Not recorded'],
                          ['Gender', <span key="g" style={{ textTransform: 'capitalize' }}>{personalData.gender}</span>],
                          ['Date of birth', personalData.birthDate],
                          ['Fayda ID', isPatient ? personalData.nationalId || 'Not recorded' : null]
                        ]}
                      />
                    </div>
                  </section>

                  {isPatient && (
                    <>
                      <section className="panel">
                        <div className="panel-head">
                          <h2 className="panel-title">Health information</h2>
                          <button type="button" className="link" onClick={() => showTab('medical')}>Edit</button>
                        </div>
                        <div className="panel-body">
                          {medicalData.allergies.length > 0 ? (
                            <div className="slot-list" style={{ marginBottom: '18px' }}>
                              {medicalData.allergies.map((x) => <span key={x} className="tag bad"><AlertTriangle size={14} aria-hidden="true" /> {x}</span>)}
                            </div>
                          ) : <p className="cell-sub" style={{ margin: '0 0 18px' }}>No allergies recorded.</p>}
                          <Details
                            rows={[
                              ['Conditions', text(medicalData.chronicConditions)],
                              ['Medicines', text(medicalData.medications)],
                              ['Operations', text(medicalData.pastSurgeries)],
                              ['Pregnancy', personalData.gender === 'male' ? null : PREGNANCY[medicalData.pregnancyStatus]]
                            ]}
                          />
                          <h3 className="form-section" style={{ marginTop: '18px' }}>Emergency contact</h3>
                          <Details
                            rows={contact.name || contact.phoneNumber
                              ? [['Contact', contact.name], ['Relationship', <span key="r" style={{ textTransform: 'capitalize' }}>{contact.relationship}</span>], ['Phone', contact.phoneNumber && <a className="link" href={`tel:${contact.phoneNumber}`}>{contact.phoneNumber}</a>]]
                              : [['Contact', 'Not recorded']]}
                          />
                        </div>
                      </section>

                      <section className="panel">
                        <div className="panel-head">
                          <div><h2 className="panel-title">Past visits</h2><p className="panel-sub">Recorded by your doctor</p></div>
                        </div>
                        {visits === null ? <Loading>Loading your visits…</Loading>
                          : visits === 'error' ? <div className="panel-body"><Notice tone="bad">Your visits could not be loaded. Refresh the page to try again.</Notice></div>
                            : visits.length === 0 ? <EmptyState>No finished visits yet.</EmptyState> : (
                              <table className="table">
                                <tbody>
                                  {visits.map((v) => (
                                    <tr key={v._id}>
                                      <td className="num" style={{ whiteSpace: 'nowrap', verticalAlign: 'top' }}>{v.date}</td>
                                      <td>
                                        <div className="cell-main">{v.doctorNotes || v.reasonForVisit || 'Visit'}</div>
                                        {v.prescription && <div className="cell-sub pre-line">Prescribed: {v.prescription}</div>}
                                        {v.followUpDate && <div className="cell-sub">Follow-up recommended: {v.followUpDate}</div>}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            )}
                      </section>
                    </>
                  )}
                </div>
              </>
            )}

            {tab === 'medical' && (
              <form onSubmit={handleSaveMedical} className="panel" style={{ maxWidth: '680px' }}>
                <div className="panel-body">
                  <MedicalFields value={medicalData} onChange={setMedicalData} gender={personalData.gender} />
                  {!consented && <ConsentCheck checked={consentChecked} onChange={setConsentChecked} />}
                  <p className="form-hint">Your doctor sees this information at your visit.</p>
                </div>
                <div className="modal-foot"><button type="submit" disabled={saving || profileFailed} className="btn btn-primary">{saving ? 'Saving…' : 'Save medical information'}</button></div>
              </form>
            )}

            {tab === 'personal' && (
              <form onSubmit={handleSavePersonal} className="panel" style={{ maxWidth: '680px' }}>
                <div className="panel-body">
                  <div className="person" style={{ marginBottom: '20px' }}>
                    <span className="avatar-lg"><Avatar name={displayName} src={previewURL} /></span>
                    <div>
                      <label className="btn btn-secondary btn-sm file-btn">
                        {previewURL ? 'Change photo' : 'Add photo'}
                        <input type="file" accept="image/*" onChange={handleAvatarChange} className="sr-only" />
                      </label>
                      <p className="form-hint" style={{ marginTop: '6px' }}>{avatarFile ? 'Saved when you save your details' : 'PNG, JPG or WebP, up to 5 MB'}</p>
                    </div>
                  </div>
                  {isPatient && <NameFields value={personalData} onChange={setPersonal} />}
                  <div className="form-row">
                    {!isPatient && (
                      <label className="form-group">
                        <span className="form-label">Full name</span>
                        <input type="text" required autoComplete="name" className="form-control" value={personalData.name} onChange={(e) => setPersonal({ name: e.target.value })} />
                      </label>
                    )}
                    <label className="form-group">
                      <span className="form-label">Phone</span>
                      <input type="tel" autoComplete="tel" className="form-control" placeholder="0911234567" value={personalData.phoneNumber} onChange={(e) => setPersonalData({ ...personalData, phoneNumber: e.target.value })} />
                    </label>
                  </div>
                  {isPatient ? (
                    <>
                      <AddressFields value={personalData} onChange={setPersonal} />
                      {personalData.address && !ADDRESS_PARTS.some((key) => personalData[key]) && (
                        <p className="form-hint" style={{ marginBottom: '16px' }}>Address on record: {personalData.address}. Filling in the fields above replaces it.</p>
                      )}
                      <label className="form-group">
                        <span className="form-label">Fayda ID (optional)</span>
                        <input type="text" inputMode="numeric" className="form-control" placeholder="12 or 16 digits" value={personalData.nationalId} onChange={(e) => setPersonal({ nationalId: e.target.value })} />
                      </label>
                    </>
                  ) : (
                    <label className="form-group">
                      <span className="form-label">Address</span>
                      <input type="text" className="form-control" placeholder="Bole, Woreda 03" value={personalData.address} onChange={(e) => setPersonal({ address: e.target.value })} />
                    </label>
                  )}
                  <div className="form-row">
                    <label className="form-group">
                      <span className="form-label">Gender</span>
                      <select className="form-control" value={personalData.gender} onChange={(e) => setPersonalData({ ...personalData, gender: e.target.value })}>
                        <option value="male">Male</option>
                        <option value="female">Female</option>
                        <option value="other">Other</option>
                      </select>
                    </label>
                    <label className="form-group">
                      <span className="form-label">Date of birth</span>
                      <input type="date" className="form-control" value={personalData.birthDate} onChange={(e) => setPersonalData({ ...personalData, birthDate: e.target.value })} />
                    </label>
                  </div>
                </div>
                <div className="modal-foot"><button type="submit" disabled={saving || profileFailed} className="btn btn-primary">{saving ? 'Saving…' : 'Save details'}</button></div>
              </form>
            )}

            {tab === 'professional' && <ProfessionalDetails doctorId={user._id || user.id} />}

            {tab === 'security' && (
              <div className="two-col" style={{ alignItems: 'start' }}>
                <form onSubmit={handleChangePassword} className="panel">
                  <div className="panel-head"><div><h2 className="panel-title">Change password</h2><p className="panel-sub">You will be signed out and need to sign in again.</p></div></div>
                  <div className="panel-body">
                    <PasswordField label="Current password" autoComplete="current-password" value={passwordData.oldPassword} onChange={(e) => setPasswordData({ ...passwordData, oldPassword: e.target.value })} />
                    <PasswordField label="New password" autoComplete="new-password" hint="At least 8 characters, with upper and lower case letters and a number." value={passwordData.newPassword} onChange={(e) => setPasswordData({ ...passwordData, newPassword: e.target.value })} />
                    <PasswordField label="Repeat new password" autoComplete="new-password" value={passwordData.confirmPassword} onChange={(e) => setPasswordData({ ...passwordData, confirmPassword: e.target.value })} />
                    <button type="submit" disabled={changingPassword} className="btn btn-primary">{changingPassword ? 'Saving…' : 'Change password'}</button>
                  </div>
                </form>
                <form onSubmit={handleRequestEmailChange} className="panel">
                  <div className="panel-head"><div><h2 className="panel-title">Change email</h2><p className="panel-sub">Current email: {user.email}</p></div></div>
                  <div className="panel-body">
                    <label className="form-group">
                      <span className="form-label">New email</span>
                      <input type="email" required autoComplete="email" className="form-control" value={emailData.newEmail} onChange={(e) => setEmailData({ ...emailData, newEmail: e.target.value })} />
                    </label>
                    <PasswordField label="Current password" autoComplete="current-password" value={emailData.currentPassword} onChange={(e) => setEmailData({ ...emailData, currentPassword: e.target.value })} />
                    <p className="form-hint" style={{ marginBottom: '16px' }}>We send a link to the new address. Your email changes once you open it.</p>
                    <button type="submit" disabled={requestingEmail} className="btn btn-primary">{requestingEmail ? 'Sending…' : 'Send confirmation link'}</button>
                  </div>
                </form>
                {isPatient && (
                  <DeleteAccount
                    onDeleted={async () => {
                      leaving.current = true;
                      await logout();
                      router.replace('/login?accountDeleted=true');
                    }}
                  />
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
