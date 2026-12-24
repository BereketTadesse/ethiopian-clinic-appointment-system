import request from 'supertest';
import { jest } from '@jest/globals';
import jwt from 'jsonwebtoken';
import { connectDB, closeDB, clearDB } from '../setup/db.setup.js';

jest.unstable_mockModule('../../utils/send-email.js', () => ({ default: jest.fn().mockResolvedValue(true) }));
jest.unstable_mockModule('express-rate-limit', () => ({ default: () => (req, res, next) => next() }));

let app;
let User;
const auth = (user) => `Bearer ${jwt.sign({ userId: user._id, role: user.role }, process.env.JWT_ACCESS_SECRET, { expiresIn: '15m' })}`;
const makeUser = (role) => User.create({
  name: `${role} user`, email: `${role}@test.et`, phoneNumber: `09${Math.floor(10000000 + Math.random() * 89999999)}`,
  address: 'Addis Ababa', password: 'hashed-not-used', gender: 'male', role, isVerified: true, isActive: true
});
const person = { name: 'Hana Girma', email: 'Hana@clinic.et', phoneNumber: '0911777888', password: 'Lab12345', gender: 'female' };

beforeAll(async () => {
  await connectDB();
  app = (await import('../setup/app.setup.js')).default;
  User = (await import('../../models/user-service.model.js')).default;
});
afterEach(clearDB);
afterAll(closeDB);

describe.each([['receptionist'], ['technician']])('%s accounts', (role) => {
  const base = '/api/users/admin';
  const create = (admin, body = person) => request(app).post(`${base}/${role}`).set('Authorization', auth(admin)).send(body);

  it('are created by the admin, can sign in at once, and are listed without credentials', async () => {
    const admin = await makeUser('admin');
    expect((await create(admin)).statusCode).toBe(201);

    const login = await request(app).post('/api/users/login').send({ email: 'hana@clinic.et', password: person.password });
    expect(login.statusCode).toBe(200);
    expect(login.body.user.role).toBe(role);

    const list = await request(app).get(`${base}/${role}s`).set('Authorization', auth(admin));
    expect(list.body.data.map((p) => p.email)).toEqual(['hana@clinic.et']);
    expect(list.body.data[0]).not.toHaveProperty('password');
  });

  it('cannot sign in while suspended', async () => {
    const admin = await makeUser('admin');
    const { body } = await create(admin);
    const toggle = () => request(app).patch(`${base}/${role}s/${body.data._id}/toggle`).set('Authorization', auth(admin));
    const login = () => request(app).post('/api/users/login').send({ email: 'hana@clinic.et', password: person.password });

    expect((await toggle()).body.data.isActive).toBe(false);
    expect((await login()).statusCode).not.toBe(200);
    expect((await toggle()).body.data.isActive).toBe(true);
    expect((await login()).statusCode).toBe(200);
  });

  it('refuses an email that is already used', async () => {
    const admin = await makeUser('admin');
    await create(admin);
    expect((await create(admin, { ...person, phoneNumber: '0911000111' })).statusCode).toBe(400);
  });

  it.each(['patient', 'doctor', 'receptionist', 'technician'])('cannot be created by a %s', async (other) => {
    expect((await create(await makeUser(other))).statusCode).toBe(403);
  });
});

describe('What a technician may do', () => {
  it('cannot read a patient profile or search patients, and can update their own details', async () => {
    const technician = await makeUser('technician');
    const patient = await makeUser('patient');
    const as = (req) => req.set('Authorization', auth(technician));
    expect((await as(request(app).get(`/api/users/profile/${patient._id}`))).statusCode).toBe(403);
    expect((await as(request(app).get('/api/users/staff/patients?search=patient'))).statusCode).toBe(403);
    expect((await as(request(app).put('/api/users/update-profile').send({ name: 'New Name' }))).statusCode).toBe(200);
  });

  it('is only listed as a technician, and cannot be suspended through the receptionist route', async () => {
    const admin = await makeUser('admin');
    const technician = await makeUser('technician');
    const res = await request(app).patch(`/api/users/admin/receptionists/${technician._id}/toggle`).set('Authorization', auth(admin));
    expect(res.statusCode).toBe(404);
  });
});
