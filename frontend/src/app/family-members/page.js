'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import API, { appointmentApi } from '@/lib/api';
import { Plus, Printer, Users } from 'lucide-react';
import { Avatar, EmptyState, Loading, Modal, Notice, PageHeader } from '@/components/ui';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import PatientCard from '@/components/PatientCard';
import MedicalFields, { toMedicalForm, toMedicalPayload } from '@/components/MedicalFields';

const RELATIONSHIPS = ['daughter', 'son', 'wife', 'husband', 'mother', 'father', 'sister', 'brother', 'grandmother', 'grandfather', 'other'];
const birthDate = (m) => (m.dateOfBirth ? new Date(m.dateOfBirth).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }) : 'Not recorded');

export default function FamilyMembersPage() {
  const { user, mounted } = useAuth();
  const router = useRouter();

  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingMember, setEditingMember] = useState(null); // null when adding, populated when editing
  const [activeMedicalMember, setActiveMedicalMember] = useState(null); // when viewing/editing medical profile
  const [activeCardMember, setActiveCardMember] = useState(null); // when viewing digital clinic card
  const [medicalProfile, setMedicalProfile] = useState(null);
  const [loadingMedical, setLoadingMedical] = useState(false);

  // Form State for Family Member basic info
  const [formData, setFormData] = useState({
    fullName: '',
    dateOfBirth: '',
    gender: 'female',
    relationship: 'daughter',
    phoneNumber: '',
    nationalId: '',
  });

  // Form State for Medical Profile
  const [medicalFormData, setMedicalFormData] = useState(() => toMedicalForm(null, 'parent'));

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loadError, setLoadError] = useState('');
  const [memberToRemove, setMemberToRemove] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  // Real card numbers per person (familyMemberId -> cardNumber). A member only gets a card
  // at their first booking, so a missing entry means "not assigned yet".
  const [cardNumbers, setCardNumbers] = useState({});

  const fetchCardNumbers = async () => {
    try {
      const { data } = await appointmentApi.get('/cards/family');
      const map = {};
      (data?.data || []).forEach((card) => {
        if (card.familyMemberId) map[String(card.familyMemberId)] = card.cardNumber;
      });
      setCardNumbers(map);
    } catch (err) {
      console.error('Fetch family cards error', err);
    }
  };

  // 1. Fetch All Family Members from Backend
  const fetchMembers = async () => {
    try {
      setLoading(true);
      fetchCardNumbers();
      const { data } = await API.get('/users/getAllFamilyMembers');
      setMembers(data.members || data.familyMembers || []);
    } catch (err) {
      console.error('Fetch members error', err);
      setLoadError('Family members could not be loaded. Refresh the page to try again.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (mounted) {
      if (!user) {
        router.push('/login');
      } else {
        fetchMembers();
      }
    }
  }, [mounted, user, router]);

  // Open modal for Adding
  const openAddModal = () => {
    setEditingMember(null);
    setFormData({
      fullName: '',
      dateOfBirth: '',
      gender: 'female',
      relationship: 'daughter',
      phoneNumber: '',
      nationalId: '',
    });
    setError('');
    setShowModal(true);
  };

  // Open modal for Editing
  const openEditModal = (member) => {
    setEditingMember(member);
    const dob = member.dateOfBirth ? new Date(member.dateOfBirth).toISOString().split('T')[0] : '';
    setFormData({
      fullName: member.fullName || '',
      dateOfBirth: dob,
      gender: member.gender || 'female',
      relationship: member.relationship || 'daughter',
      phoneNumber: member.phoneNumber || '',
      nationalId: member.nationalId || '',
    });
    setError('');
    setShowModal(true);
  };

  // 2. Submit Handler: Create OR Update
  const handleSubmitMember = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setSubmitting(true);

    // The API rejects empty strings; null clears an optional field
    const payload = { ...formData, phoneNumber: formData.phoneNumber.trim() || null, nationalId: formData.nationalId.trim() || null };

    try {
      if (editingMember) {
        // PATCH /api/users/updateFamilyMember/:id
        await API.patch(`/users/updateFamilyMember/${editingMember._id}`, payload);
        setSuccess(`Details saved for ${formData.fullName}.`);
      } else {
        // POST /api/users/createFamilyMember
        await API.post('/users/createFamilyMember', payload);
        setSuccess(`${formData.fullName} was added.`);
      }
      setShowModal(false);
      fetchMembers();
    } catch (err) {
      const resp = err.response?.data;
      setError(resp?.message || 'The details could not be saved. Check the form and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  // 3. Delete Handler
  const handleDelete = async (id, name) => {
    try {
      await API.delete(`/users/deleteFamilyMember/${id}`);
    } catch (err) {
      throw new Error(err.response?.data?.message || 'This person could not be removed.'); // shown in the dialog
    }
    setSuccess(`${name} was removed from your account.`);
    fetchMembers();
  };

  // 4. View/Edit Medical Profile Modal
  const openMedicalModal = async (member) => {
    setActiveMedicalMember(member);
    setLoadingMedical(true);
    setMedicalProfile(null);
    setError('');

    try {
      // GET /api/users/family-member-profile/:familyMemberId
      const { data } = await API.get(`/users/family-member-profile/${member._id}`);
      if (data.data) {
        setMedicalProfile(data.data);
        setMedicalFormData(toMedicalForm(data.data, 'parent'));
      }
    } catch (err) {
      setMedicalFormData(toMedicalForm(null, 'parent'));
      // 404 means nothing is recorded yet. Anything else must not look like an empty record.
      if (err.response?.status !== 404) {
        setActiveMedicalMember(null);
        setLoadError(`The medical information for ${member.fullName} could not be loaded. Try again.`);
      }
    } finally {
      setLoadingMedical(false);
    }
  };

  const handleSaveMedical = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');

    const payload = toMedicalPayload(medicalFormData, activeMedicalMember.gender);

    try {
      if (medicalProfile) {
        // PATCH /api/users/family-member-profile/:familyMemberId
        await API.patch(`/users/family-member-profile/${activeMedicalMember._id}`, payload);
      } else {
        // POST /api/users/family-member-profile/:familyMemberId
        await API.post(`/users/family-member-profile/${activeMedicalMember._id}`, payload);
      }
      setSuccess(`Medical information saved for ${activeMedicalMember.fullName}.`);
      setActiveMedicalMember(null);
    } catch (err) {
      setError(err.response?.data?.message || 'The medical information could not be saved.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!mounted || !user) return <Loading full />;

  const set = (key) => (e) => setFormData({ ...formData, [key]: e.target.value });

  return (
    <div className="page">
      <div className="container stack">
        <PageHeader title="Family members" description="Add the people you book for. Each person gets their own card and history.">
          <button type="button" onClick={openAddModal} className="btn btn-primary"><Plus size={16} /> Add family member</button>
        </PageHeader>

        {success && <Notice tone="ok">{success}</Notice>}
        {loadError && <Notice tone="bad">{loadError}</Notice>}

        <section className="panel">
          {loading ? <Loading>Loading family members…</Loading> : members.length === 0 ? (
            <EmptyState icon={Users} title="No family members yet">Add a child, parent or partner to book visits for them from your account.</EmptyState>
          ) : (
            <div className="table-wrap">
              <table className="table stack-sm">
                <thead><tr><th>Name</th><th>Date of birth</th><th>Phone</th><th>Card number</th><th><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>
                  {members.map((m) => (
                    <tr key={m._id}>
                      <td style={{ minWidth: '190px' }}>
                        <div className="person">
                          <Avatar name={m.fullName} />
                          <div><div className="cell-main">{m.fullName}</div><div className="cell-sub" style={{ textTransform: 'capitalize' }}>{m.isSelf ? 'You' : m.relationship}</div></div>
                        </div>
                      </td>
                      <td className="num" style={{ whiteSpace: 'nowrap' }}>{birthDate(m)}</td>
                      <td className="num" style={{ whiteSpace: 'nowrap' }}>{m.phoneNumber || '–'}</td>
                      <td className="num" style={{ whiteSpace: 'nowrap' }} data-label="Card">{cardNumbers[String(m._id)] || <span className="cell-sub">At first booking</span>}</td>
                      <td>
                        <div className="row-actions">
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setActiveCardMember(m)}>Card</button>
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => openMedicalModal(m)}>Medical</button>
                          {!m.isSelf && (
                            <>
                              <button type="button" className="btn btn-quiet btn-sm" onClick={() => openEditModal(m)}>Edit</button>
                              <button type="button" className="btn btn-quiet btn-sm danger" onClick={() => setMemberToRemove(m)}>Remove</button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {showModal && (
        <Modal title={editingMember ? `Edit ${editingMember.fullName}` : 'Add family member'} onClose={() => setShowModal(false)}>
          <form onSubmit={handleSubmitMember}>
            <label className="form-group">
              <span className="form-label">Full name</span>
              <input type="text" required minLength={2} className="form-control" value={formData.fullName} onChange={set('fullName')} />
            </label>
            <div className="form-row">
              <label className="form-group">
                <span className="form-label">Date of birth</span>
                <input type="date" required className="form-control" value={formData.dateOfBirth} onChange={set('dateOfBirth')} />
              </label>
              <label className="form-group">
                <span className="form-label">Gender</span>
                <select className="form-control" value={formData.gender} onChange={set('gender')}><option value="female">Female</option><option value="male">Male</option></select>
              </label>
            </div>
            <label className="form-group">
              <span className="form-label">Relationship to you</span>
              <select className="form-control" style={{ textTransform: 'capitalize' }} value={formData.relationship} onChange={set('relationship')}>
                {RELATIONSHIPS.map((r) => <option key={r} value={r}>{r[0].toUpperCase() + r.slice(1)}</option>)}
              </select>
            </label>
            <div className="form-row">
              <label className="form-group">
                <span className="form-label">Phone (optional)</span>
                <input type="tel" className="form-control" placeholder="0911234567" value={formData.phoneNumber} onChange={set('phoneNumber')} />
              </label>
              <label className="form-group">
                <span className="form-label">Fayda ID (optional)</span>
                <input type="text" className="form-control" value={formData.nationalId} onChange={set('nationalId')} />
              </label>
            </div>
            {error && <Notice tone="bad" style={{ marginBottom: '16px' }}>{error}</Notice>}
            <div className="form-actions">
              <button type="button" onClick={() => setShowModal(false)} className="btn btn-secondary">Cancel</button>
              <button type="submit" disabled={submitting} className="btn btn-primary">{submitting ? 'Saving…' : editingMember ? 'Save details' : 'Add family member'}</button>
            </div>
          </form>
        </Modal>
      )}

      {activeMedicalMember && (
        <Modal title="Medical information" description={activeMedicalMember.fullName} onClose={() => setActiveMedicalMember(null)}>
          {loadingMedical ? <Loading /> : (
            <form onSubmit={handleSaveMedical}>
              <MedicalFields value={medicalFormData} onChange={setMedicalFormData} gender={activeMedicalMember.gender} />
              {error && <Notice tone="bad" style={{ marginBottom: '16px' }}>{error}</Notice>}
              <div className="form-actions">
                <button type="button" onClick={() => setActiveMedicalMember(null)} className="btn btn-secondary">Cancel</button>
                <button type="submit" disabled={submitting} className="btn btn-primary">{submitting ? 'Saving…' : 'Save'}</button>
              </div>
            </form>
          )}
        </Modal>
      )}

      {activeCardMember && (
        <Modal
          title="Patient card" onClose={() => setActiveCardMember(null)}
          footer={(
            <>
              <button type="button" onClick={() => window.print()} className="btn btn-secondary"><Printer size={15} /> Print</button>
              <button type="button" onClick={() => router.push(activeCardMember.isSelf ? '/dashboard?book=1' : `/dashboard?bookMemberId=${activeCardMember._id}`)} className="btn btn-primary">Book appointment</button>
            </>
          )}
        >
          <PatientCard
            number={cardNumbers[String(activeCardMember._id)]}
            rows={[
              ['Name', activeCardMember.fullName],
              ['Relationship', activeCardMember.isSelf ? 'Account holder' : <span key="r" style={{ textTransform: 'capitalize' }}>{activeCardMember.relationship}</span>],
              ['Date of birth', birthDate(activeCardMember)],
              ['Gender', <span key="g" style={{ textTransform: 'capitalize' }}>{activeCardMember.gender}</span>]
            ]}
          />
        </Modal>
      )}

      {memberToRemove && (
        <ConfirmDialog title={`Remove ${memberToRemove.fullName}?`} confirmLabel="Remove" onConfirm={() => handleDelete(memberToRemove._id, memberToRemove.fullName)} onClose={() => setMemberToRemove(null)}>
          You will no longer be able to book visits for this person from your account.
        </ConfirmDialog>
      )}
    </div>
  );
}
