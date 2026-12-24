import request from 'supertest';
import { jest } from '@jest/globals';
import jwt from 'jsonwebtoken';
import { connectDB, closeDB, clearDB } from '../setup/db.setup.js';

jest.unstable_mockModule('express-rate-limit', () => ({ default: () => (req, res, next) => next() }));

let app;
let User;
const auth = (user) => `Bearer ${jwt.sign({ userId: user._id, role: user.role }, process.env.JWT_ACCESS_SECRET, { expiresIn: '15m' })}`;
const makeUser = (role) => User.create({
  name: role, email: `${role}@test.et`, phoneNumber: '0911000111', address: 'Addis Ababa', password: 'x', gender: 'male', role, isVerified: true
});
const URL = '/api/users/me/guides';

beforeAll(async () => {
  await connectDB();
  app = (await import('../setup/app.setup.js')).default;
  User = (await import('../../models/user-service.model.js')).default;
});
afterEach(clearDB);
afterAll(closeDB);

describe('Page guides', () => {
  it('remembers each guide once, and only for the person who saw it', async () => {
    const doctor = await makeUser('doctor');
    const technician = await makeUser('technician');
    const get = async (user) => (await request(app).get(URL).set('Authorization', auth(user))).body.data;
    const see = (guide) => request(app).post(URL).set('Authorization', auth(doctor)).send({ guide });

    expect(await get(doctor)).toEqual([]);
    await see('/doctor/dashboard');
    await see('/doctor/dashboard');
    await see('/admin/dashboard?tab=open_slots');
    expect(await get(doctor)).toEqual(['/doctor/dashboard', '/admin/dashboard?tab=open_slots']);
    expect(await get(technician)).toEqual([]);
  });

  it.each(['', 'x'.repeat(100), '<script>', '/a?b=c', { $gt: '' }])('refuses %p', async (guide) => {
    const doctor = await makeUser('doctor');
    expect((await request(app).post(URL).set('Authorization', auth(doctor)).send({ guide })).statusCode).toBe(400);
  });

  it('needs a sign-in', async () => {
    expect((await request(app).get(URL)).statusCode).toBe(401);
  });
});
