import request from 'supertest';
import { jest } from '@jest/globals';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { connectDB, closeDB, clearDB } from '../setup/db.setup.js';

const axiosPatch = jest.fn();
jest.unstable_mockModule('axios', () => ({ default: { get: jest.fn().mockRejectedValue(new Error('offline')), patch: axiosPatch, post: jest.fn() } }));
jest.unstable_mockModule('../../utils/send-email.js', () => ({ default: jest.fn().mockResolvedValue(true) }));
jest.unstable_mockModule('express-rate-limit', () => ({ default: () => (req, res, next) => next() }));

let app, User, PatientProfile, FamilyMember, FamilyMemberProfile;
const PASSWORD = 'Password123';
let seq = 10000000;
const makeUser = async (role = 'patient', extra = {}) => User.create({
  name: 'Almaz Kebede', email: `u${++seq}@test.et`, phoneNumber: `09${seq}`, address: 'Old address',
  password: await bcrypt.hash(PASSWORD, 4), gender: 'female', role, isVerified: true, ...extra
});
const auth = (user) => `Bearer ${jwt.sign({ userId: user._id, role: user.role }, process.env.JWT_ACCESS_SECRET, { expiresIn: '15m' })}`;
const update = (user, body) => request(app).put('/api/users/update-profile').set('Authorization', auth(user)).send(body);

beforeAll(async () => {
  process.env.JWT_ACCESS_SECRET ||= 'test_access_secret';
  process.env.INTERNAL_SERVICE_SECRET = 'test-internal-secret';
  await connectDB();
  app = (await import('../setup/app.setup.js')).default;
  User = (await import('../../models/user-service.model.js')).default;
  PatientProfile = (await import('../../models/PatientProfile.js')).default;
  FamilyMember = (await import('../../models/family_members.model.js')).default;
  FamilyMemberProfile = (await import('../../models/family_member_profile.model.js')).default;
});
afterEach(async () => { await clearDB(); jest.clearAllMocks(); });
afterAll(closeDB);

describe('Name and address parts', () => {
  it('rebuild the full name and address, also when only some parts are sent', async () => {
    const user = await makeUser();
    const res = await update(user, {
      firstName: 'Almaz', fatherName: 'Kebede', grandfatherName: 'Tadesse',
      region: 'Addis Ababa', zone: 'Bole', woreda: '03', kebele: 'Kebele 05', houseNumber: '123'
    });
    expect(res.statusCode).toBe(200);
    expect(res.body.data.user).toMatchObject({
      name: 'Almaz Kebede Tadesse', fatherName: 'Kebede', address: 'House 123, Kebele 05, Woreda 03, Bole, Addis Ababa'
    });
    await update(user, { grandfatherName: '', woreda: '04' });
    expect(await User.findById(user._id)).toMatchObject({ name: 'Almaz Kebede', address: 'House 123, Kebele 05, Woreda 04, Bole, Addis Ababa' });
  });

  it('older requests with only a full name still work, and clear parts that no longer match', async () => {
    const user = await makeUser('patient', { firstName: 'Almaz', fatherName: 'Kebede' });
    await update(user, { name: 'Sara Haile', address: 'Adama' });
    expect(await User.findById(user._id)).toMatchObject({ name: 'Sara Haile', firstName: '', fatherName: '', address: 'Adama' });
  });

  it('blank address parts never erase the saved address', async () => {
    const user = await makeUser();
    await update(user, { region: '', zone: '' });
    expect((await User.findById(user._id)).address).toBe('Old address');
  });
});

describe('Fayda ID', () => {
  it('accepts 12 or 16 digits with spaces, can be cleared, and rejects anything else', async () => {
    const user = await makeUser();
    await update(user, { nationalId: '1234 5678 9012' });
    expect((await User.findById(user._id)).nationalId).toBe('123456789012');
    expect((await update(user, { nationalId: '12345' })).statusCode).toBe(400);
    expect((await update(user, { nationalId: 'ABCDEFGHIJKL' })).statusCode).toBe(400);
    expect((await update(user, { nationalId: '1234-5678-9012-3456' })).statusCode).toBe(200);
    await update(user, { nationalId: '' });
    expect((await User.findById(user._id)).nationalId).toBe('');
  });
});

describe('Medical details', () => {
  const details = {
    chronicConditions: ['Asthma'], pastSurgeries: ['Appendectomy 2015'], pregnancyStatus: 'pregnant',
    medications: [{ name: 'Metformin 500 mg' }]
  };

  it('are saved for the account holder and can be cleared', async () => {
    const user = await makeUser();
    expect((await update(user, details)).body.data).toMatchObject(details);
    await update(user, { chronicConditions: [], pregnancyStatus: null });
    const profile = await PatientProfile.findOne({ user: user._id }).lean();
    expect(profile).toMatchObject({ chronicConditions: [], pregnancyStatus: null, pastSurgeries: ['Appendectomy 2015'] });
    expect((await update(user, { pregnancyStatus: 'maybe' })).statusCode).toBe(400);
  });

  it('are saved for a family member and passed on to the appointment service', async () => {
    const user = await makeUser();
    const member = await FamilyMember.create({ accountId: user._id, fullName: 'Liya', dateOfBirth: '1995-01-01', gender: 'female', relationship: 'sister' });
    const url = `/api/users/family-member-profile/${member._id}`;
    expect((await request(app).post(url).set('Authorization', auth(user)).send({ bloodType: 'A+' })).statusCode).toBe(201);
    expect((await request(app).patch(url).set('Authorization', auth(user)).send(details)).statusCode).toBe(200);
    const res = await request(app).get(`/api/users/internal/family-members/${member._id}`).set('x-internal-service-secret', 'test-internal-secret');
    expect(res.body.data.profile).toMatchObject(details);
  });
});

describe('Consent', () => {
  const signUp = (extra) => request(app).post('/api/users/register').send({
    name: 'Almaz Kebede', email: 'new@test.et', password: PASSWORD, phoneNumber: '0911999000', gender: 'female', address: 'Bole, Addis Ababa', ...extra
  });

  it('is recorded at sign-up, together with the name parts', async () => {
    expect((await signUp({ firstName: 'Almaz', fatherName: 'Kebede', grandfatherName: 'Tadesse', healthDataConsent: true })).statusCode).toBe(201);
    const user = await User.findOne({ email: 'new@test.et' });
    expect(user.name).toBe('Almaz Kebede Tadesse');
    expect(user.healthDataConsent).toMatchObject({ recordedBy: 'patient', acceptedAt: expect.any(Date) });
  });

  it('cannot be sent as refused', async () => {
    expect((await signUp({ healthDataConsent: false })).statusCode).toBe(400);
  });

  it('keeps the first date when it is sent again', async () => {
    const user = await makeUser();
    await update(user, { healthDataConsent: true });
    const first = (await User.findById(user._id)).healthDataConsent.acceptedAt;
    await update(user, { healthDataConsent: true });
    expect((await User.findById(user._id)).healthDataConsent.acceptedAt).toEqual(first);
  });

  it('is recorded as given to staff for a walk-in', async () => {
    const reception = await makeUser('receptionist');
    const res = await request(app).post('/api/users/staff/patients').set('Authorization', auth(reception))
      .send({ name: 'Walk In', firstName: 'Walk', fatherName: 'In', grandfatherName: 'Person', phoneNumber: '0922000111', gender: 'male', healthDataConsent: true });
    expect(res.statusCode).toBe(201);
    expect(await User.findById(res.body.data._id)).toMatchObject({ name: 'Walk In Person', healthDataConsent: { recordedBy: 'staff' } });
  });
});

describe('Patient account deletion', () => {
  const seed = async () => {
    const user = await makeUser();
    const member = await FamilyMember.create({ accountId: user._id, fullName: 'Dawit', dateOfBirth: '2018-01-01', gender: 'male', relationship: 'son' });
    await FamilyMemberProfile.create({ familyMemberId: member._id, allergies: ['Peanuts'] });
    await PatientProfile.create({ user: user._id });
    return user;
  };
  const counts = async () => [await User.countDocuments(), await PatientProfile.countDocuments(), await FamilyMember.countDocuments(), await FamilyMemberProfile.countDocuments()];
  const remove = (user, password = PASSWORD) => request(app).delete('/api/users/delete-me').set('Authorization', auth(user)).send({ password });

  const removeOk = async (user) => {
    axiosPatch.mockResolvedValueOnce({ status: 200, data: { success: true } });
    expect((await remove(user)).statusCode).toBe(200);
  };
  const post = (path, body) => request(app).post(`/api/users${path}`).send(body);

  it('cancels upcoming visits and keeps every medical record', async () => {
    const user = await seed();
    await PatientProfile.updateOne({ user: user._id }, { allergies: ['Penicillin'] });
    await removeOk(user);
    const [url, , config] = axiosPatch.mock.calls[0];
    expect(url).toMatch(new RegExp(`/api/appointments/internal/patients/${user._id}/cancel-upcoming$`));
    expect(config.headers['x-internal-service-secret']).toBe('test-internal-secret');
    expect(await counts()).toEqual([1, 1, 1, 1]);

    const res = await request(app).get(`/api/users/profile/${user._id}`).set('Authorization', auth(await makeUser('doctor')));
    expect(res.body.data).toMatchObject({ allergies: ['Penicillin'], user: { name: 'Almaz Kebede' } });
    expect(res.body.data.user.deletedAt).toBeTruthy();
  });

  it('removes everything used to log in', async () => {
    const user = await seed();
    await User.updateOne({ _id: user._id }, { refreshToken: 'r', resetPasswordToken: 't', emailUpdateToken: 'e', pendingEmail: 'p@test.et', profilePicture: 'pic' });
    await removeOk(user);
    const saved = await User.findById(user._id).lean();
    expect(saved).toMatchObject({ isActive: false, refreshToken: null, password: '!', deletedPhoneNumber: user.phoneNumber });
    for (const field of ['phoneNumber', 'resetPasswordToken', 'emailUpdateToken', 'pendingEmail', 'profilePicture']) expect(saved).not.toHaveProperty(field);
    expect(JSON.stringify(saved)).not.toContain(user.email);

    expect((await post('/login', { email: user.email, password: PASSWORD })).statusCode).toBe(400);
    expect((await post('/login', { email: saved.email, password: PASSWORD })).statusCode).toBe(400);
    expect((await update(user, { address: 'New address' })).statusCode).toBe(403); // the old token
  });

  it('the person can register again with the same email and phone, as a separate account', async () => {
    const user = await seed();
    await removeOk(user);
    const walkIn = await post('/staff/patients', { name: 'Almaz Kebede', phoneNumber: user.phoneNumber, email: user.email, gender: 'female' })
      .set('Authorization', auth(await makeUser('receptionist')));
    expect(walkIn.statusCode).toBe(201);
    expect(walkIn.body.data._id).not.toBe(String(user._id));
  });

  it('staff cannot find or reactivate a deleted account', async () => {
    const user = await seed();
    await removeOk(user);
    const admin = auth(await makeUser('admin', { name: 'Admin' }));
    const get = (path) => request(app).get(`/api/users${path}`).set('Authorization', admin);
    expect((await get('/staff/patients?search=Almaz')).body.count).toBe(0);
    expect((await get('/getUsers?role=patient')).body.totalCount).toBe(0);
    const res = await request(app).patch(`/api/users/admin/update-user-status/${user._id}`).set('Authorization', admin).send({ isActive: true });
    expect(res.statusCode).toBe(400);
    expect((await User.findById(user._id)).isActive).toBe(false);
  });

  it('deletes nothing if the visits cannot be cancelled or the password is wrong', async () => {
    const user = await seed();
    axiosPatch.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    expect((await remove(user)).statusCode).toBe(502);
    expect((await remove(user, 'WrongPassword1')).statusCode).toBe(401);
    expect(await counts()).toEqual([1, 1, 1, 1]);
    expect(await User.findById(user._id)).toMatchObject({ isActive: true, email: user.email, deletedAt: null });
  });
});
