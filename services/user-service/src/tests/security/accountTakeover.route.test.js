import request from 'supertest';
import { jest } from '@jest/globals';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { connectDB, closeDB, clearDB } from '../setup/db.setup.js';

const sendEmail = jest.fn().mockResolvedValue(true);
const upload = jest.fn().mockResolvedValue({ secure_url: 'https://img.example.com/a.jpg' });
jest.unstable_mockModule('../../utils/send-email.js', () => ({ default: sendEmail }));
jest.unstable_mockModule('express-rate-limit', () => ({ default: () => (req, res, next) => next() }));
jest.unstable_mockModule('cloudinary', () => ({ v2: { config: jest.fn(), uploader: { upload } } }));

let app, User, PatientProfile, FamilyMember, FamilyMemberProfile;
const PASSWORD = 'Password123';
const SECRETS = ['password', 'refreshToken', 'verificationToken', 'resetPasswordToken', 'resetPasswordExpires', 'emailUpdateToken', 'emailUpdateExpire'];

const bearer = (user) =>
  `Bearer ${jwt.sign({ userId: user._id, role: user.role }, process.env.JWT_ACCESS_SECRET, { expiresIn: '15m' })}`;
let seq = 10000000;
const makeUser = async (role, email, extra = {}) => User.create({
  name: `${role} user`, email, phoneNumber: `09${seq++}`, address: 'Addis Ababa',
  password: await bcrypt.hash(PASSWORD, 4), gender: 'male', role, isVerified: true, ...extra
});
const login = (email, password = PASSWORD) => request(app).post('/api/users/login').send({ email, password });
const refreshCookie = (res) => res.headers['set-cookie'].find((c) => c.startsWith('refreshToken=')).split(';')[0];
const refresh = (cookie) => request(app).post('/api/users/refresh-token').set('Cookie', cookie);
const secretsIn = (value) => SECRETS.filter((key) => JSON.stringify(value).includes(`"${key}"`));

beforeAll(async () => {
  process.env.JWT_ACCESS_SECRET ||= 'test_access_secret';
  process.env.JWT_REFRESH_SECRET ||= 'test_refresh_secret';
  await connectDB();
  app = (await import('../setup/app.setup.js')).default;
  User = (await import('../../models/user-service.model.js')).default;
  PatientProfile = (await import('../../models/PatientProfile.js')).default;
  FamilyMember = (await import('../../models/family_members.model.js')).default;
  FamilyMemberProfile = (await import('../../models/family_member_profile.model.js')).default;
});
afterEach(async () => { await clearDB(); jest.clearAllMocks(); });
afterAll(closeDB);

describe('Secrets never leave the service', () => {
  it('login returns no password hash or tokens, and the session still works', async () => {
    await makeUser('patient', 'p@test.et', { resetPasswordToken: 'x', emailUpdateToken: 'y' });
    const res = await login('p@test.et');
    expect(res.statusCode).toBe(200);
    expect(res.body.user.email).toBe('p@test.et');
    expect(secretsIn(res.body)).toEqual([]);
    expect((await refresh(refreshCookie(res))).body.accessToken).toBeDefined();
  });

  it.each(['receptionist', 'doctor'])('a %s cannot read the admin\'s tokens from the profile endpoint', async (role) => {
    const admin = await makeUser('admin', 'admin@test.et', { refreshToken: 'secret-refresh' });
    const staff = await makeUser(role, 'staff@test.et');
    const res = await request(app).get(`/api/users/profile/${admin._id}`).set('Authorization', bearer(staff));
    expect(secretsIn(res.body)).toEqual([]);
    expect(JSON.stringify(res.body)).not.toContain('secret-refresh');
  });

  it('admin user lists contain no secrets', async () => {
    const admin = await makeUser('admin', 'admin@test.et', { refreshToken: 't' });
    await makeUser('receptionist', 'r@test.et', { refreshToken: 't', resetPasswordToken: 'x' });
    for (const url of ['/api/users/getUsers', '/api/users/admin/receptionists']) {
      const res = await request(app).get(url).set('Authorization', bearer(admin));
      expect(res.body.data.length).toBeGreaterThan(0);
      expect(secretsIn(res.body)).toEqual([]);
    }
  });
});

describe('Patients can only write their own medical data', () => {
  let attacker, victim;
  beforeEach(async () => {
    attacker = await makeUser('patient', 'attacker@test.et');
    victim = await makeUser('patient', 'victim@test.et');
  });

  it.each([['post', '/api/users/patient-profile'], ['put', '/api/users/update-profile'], ['post', '/api/users/upload-profile']])(
    '%s %s ignores a `user` id in the body', async (method, url) => {
      await request(app)[method](url).set('Authorization', bearer(attacker)).send({ user: String(victim._id), bloodType: 'AB-' });
      expect(await PatientProfile.findOne({ user: victim._id })).toBeNull();
      expect((await PatientProfile.findOne({ user: attacker._id })).bloodType).toBe('AB-');
    });

  it('an existing profile cannot be reassigned to someone else', async () => {
    await PatientProfile.create({ user: attacker._id });
    await request(app).put('/api/users/update-profile').set('Authorization', bearer(attacker)).send({ user: String(victim._id), bloodType: 'O-' });
    expect(await PatientProfile.findOne({ user: victim._id })).toBeNull();
  });

  it.each(['post', 'patch'])('%s family-member-profile ignores a familyMemberId in the body', async (method) => {
    const member = (accountId) => FamilyMember.create({ accountId, fullName: 'Child', dateOfBirth: new Date('2015-01-01'), gender: 'male', relationship: 'son' });
    const mine = await member(attacker._id);
    const theirs = await member(victim._id);
    if (method === 'patch') await FamilyMemberProfile.create({ familyMemberId: mine._id });
    const res = await request(app)[method](`/api/users/family-member-profile/${mine._id}`)
      .set('Authorization', bearer(attacker)).send({ familyMemberId: String(theirs._id), bloodType: 'O-', chronicConditions: ['Asthma'] });
    expect(res.statusCode).toBeLessThan(300);
    expect(await FamilyMemberProfile.findOne({ familyMemberId: theirs._id })).toBeNull();
    expect((await FamilyMemberProfile.findOne({ familyMemberId: mine._id })).chronicConditions).toEqual(['Asthma']);
  });
});

describe('Email and password changes', () => {
  it('update-profile cannot change the email, but saves the birth date', async () => {
    const user = await makeUser('patient', 'p@test.et');
    const res = await request(app).put('/api/users/update-profile').set('Authorization', bearer(user))
      .send({ email: 'other@test.et', birthDate: '1990-05-01' });
    expect(res.statusCode).toBe(200);
    const saved = await User.findById(user._id);
    expect(saved.email).toBe('p@test.et');
    expect(saved.birthDate.toISOString()).toMatch(/^1990-05-01/);

    // The form is filled from this response, so it must carry the saved account details
    const profile = await request(app).get(`/api/users/profile/${user._id}`).set('Authorization', bearer(user));
    expect(profile.body.data.user).toMatchObject({ gender: 'male', address: 'Addis Ababa' });
    expect(profile.body.data.user.birthDate).toMatch(/^1990-05-01/);
  });

  it('the email changes only after the link sent to the new address is confirmed', async () => {
    const user = await makeUser('patient', 'p@test.et');
    const res = await request(app).post('/api/users/request-email-update').set('Authorization', bearer(user))
      .send({ newEmail: 'New@Test.et', currentpassword: PASSWORD });
    expect(res.statusCode).toBe(200);
    expect((await User.findById(user._id)).email).toBe('p@test.et');

    const [to, , html] = sendEmail.mock.calls[0];
    expect(to).toBe('new@test.et');
    const token = html.match(/verify-email-update\/([0-9a-f]+)/)[1];
    expect((await request(app).get(`/api/users/confirm-email-update/${token}`)).statusCode).toBe(200);
    expect((await User.findById(user._id)).email).toBe('new@test.et');
    expect((await request(app).get(`/api/users/confirm-email-update/${token}`)).statusCode).toBe(400); // single use
  });

  it('changing the password ends other sessions but keeps the current one', async () => {
    await makeUser('patient', 'p@test.et');
    const old = await login('p@test.et');
    const changed = await request(app).post('/api/users/change-password')
      .set('Authorization', `Bearer ${old.body.accessToken}`).send({ oldPassword: PASSWORD, newPassword: 'NewPassword1' });
    expect(changed.statusCode).toBe(200);
    expect(changed.body.accessToken).toBeDefined();
    expect((await refresh(refreshCookie(old))).statusCode).toBe(403);
    expect((await refresh(refreshCookie(changed))).statusCode).toBe(200);
  });

  it('resetting the password ends every session', async () => {
    await makeUser('patient', 'p@test.et');
    const old = await login('p@test.et');
    await request(app).post('/api/users/forgot-password').send({ email: 'p@test.et' });
    const token = sendEmail.mock.calls[0][2].match(/reset-password\/([0-9a-f]+)/)[1];
    expect((await request(app).post(`/api/users/reset-password/${token}`).send({ password: 'NewPassword1' })).statusCode).toBe(200);
    expect((await refresh(refreshCookie(old))).statusCode).toBe(403);
    expect((await login('p@test.et', 'NewPassword1')).statusCode).toBe(200);
  });

  it('escapes the user\'s name in emails', async () => {
    await request(app).post('/api/users/register').send({
      name: '<a href="https://evil.example">x</a>', email: 'n@test.et', password: PASSWORD, phoneNumber: '0911999001', gender: 'female', address: 'Bole, Addis'
    });
    expect(sendEmail.mock.calls[0][2]).not.toContain('<a href="https://evil.example">');
  });
});

describe('GET /admin/stats', () => {
  it('counts patients and family members by gender and age, for admins only', async () => {
    const admin = await makeUser('admin', 'admin@test.et');
    const parent = await makeUser('patient', 'p@test.et', { gender: 'female', birthDate: new Date('1950-01-01') });
    await makeUser('patient', 'q@test.et');
    await FamilyMember.create({ accountId: parent._id, fullName: 'Kid', dateOfBirth: new Date(Date.now() - 3 * 365 * 86400000), gender: 'male', relationship: 'son' });
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Addis_Ababa' }).format(new Date());
    const url = `/api/users/admin/stats?from=${today}&to=${today}`;

    const res = await request(app).get(url).set('Authorization', bearer(admin));
    expect(res.body.data).toMatchObject({
      total: 3, accounts: 2, familyMembers: 1,
      gender: { male: 2, female: 1, other: 0 }, age: { children: 1, adults: 0, seniors: 1, unknown: 1 }
    });
    expect((await request(app).get(url).set('Authorization', bearer(parent))).statusCode).toBe(403);
    expect((await request(app).get('/api/users/admin/stats?from=x&to=y').set('Authorization', bearer(admin))).statusCode).toBe(400);
  });
});
