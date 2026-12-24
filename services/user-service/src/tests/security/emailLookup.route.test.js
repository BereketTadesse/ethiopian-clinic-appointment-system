import request from 'supertest';
import { jest } from '@jest/globals';
import bcrypt from 'bcryptjs';
import { connectDB, closeDB, clearDB } from '../setup/db.setup.js';

const sendEmail = jest.fn().mockResolvedValue(true);
jest.unstable_mockModule('../../utils/send-email.js', () => ({ default: sendEmail }));
jest.unstable_mockModule('express-rate-limit', () => ({ default: () => (req, res, next) => next() }));

let app, User;
const PASSWORD = 'Password123';
const originalFrontendUrl = process.env.FRONTEND_URL;
let seq = 20000000;
const makeUser = async (email, password = PASSWORD) => User.create({
  name: 'Test User', email, phoneNumber: `09${seq++}`, address: 'Addis Ababa',
  password: await bcrypt.hash(password, 4), gender: 'male', role: 'patient', isVerified: true
});
const post = (path, body) => request(app).post(`/api/users${path}`).send(body);
const register = (email) => post('/register', {
  name: 'New User', email, password: PASSWORD, phoneNumber: `09${seq++}`, gender: 'female', address: 'Bole, Addis'
});

beforeAll(async () => {
  process.env.JWT_ACCESS_SECRET ||= 'test_access_secret';
  process.env.JWT_REFRESH_SECRET ||= 'test_refresh_secret';
  await connectDB();
  app = (await import('../setup/app.setup.js')).default;
  User = (await import('../../models/user-service.model.js')).default;
});
afterEach(async () => {
  await clearDB();
  jest.clearAllMocks();
  if (originalFrontendUrl === undefined) delete process.env.FRONTEND_URL;
  else process.env.FRONTEND_URL = originalFrontendUrl;
});
afterAll(closeDB);

describe('Email capital letters', () => {
  it('stores new emails in lowercase and refuses the same address in another case', async () => {
    expect((await register('Almaz@Test.et')).statusCode).toBe(201);
    expect(await User.countDocuments({ email: 'almaz@test.et' })).toBe(1);
    expect((await register('ALMAZ@test.et')).statusCode).toBe(400);
    expect(await User.countDocuments()).toBe(1);
  });

  it('refuses to duplicate an older account stored with capitals', async () => {
    await makeUser('Old@Test.et');
    expect((await register('old@test.et')).statusCode).toBe(400);
  });

  it.each(['old@test.et', 'Old@Test.et', ' OLD@TEST.ET '])('an older account with capitals can log in as "%s"', async (typed) => {
    await makeUser('Old@Test.et');
    expect((await post('/login', { email: typed, password: PASSWORD })).statusCode).toBe(200);
  });

  it('two older accounts that differ only by case each reach their own account', async () => {
    const upper = await makeUser('Same@test.et', 'UpperPass1');
    const lower = await makeUser('same@test.et', 'LowerPass1');
    expect((await post('/login', { email: 'Same@test.et', password: 'UpperPass1' })).body.user._id).toBe(String(upper._id));
    expect((await post('/login', { email: 'same@test.et', password: 'LowerPass1' })).body.user._id).toBe(String(lower._id));
  });
});

describe('Forgot password', () => {
  it('gives the same answer for known and unknown emails, and only emails the known one', async () => {
    await makeUser('Known@test.et');
    const known = await post('/forgot-password', { email: 'known@test.et' });
    const unknown = await post('/forgot-password', { email: 'nobody@test.et' });
    expect([known.statusCode, known.body]).toEqual([unknown.statusCode, unknown.body]);
    expect(known.statusCode).toBe(200);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendEmail.mock.calls[0][0]).toBe('Known@test.et');
  });

  it('links to the first site when FRONTEND_URL lists several', async () => {
    process.env.FRONTEND_URL = 'https://clinic.example/, http://localhost:3000';
    await makeUser('p@test.et');
    await post('/forgot-password', { email: 'p@test.et' });
    expect(sendEmail.mock.calls[0][2]).toMatch(/https:\/\/clinic\.example\/reset-password\/[0-9a-f]{64}/);
    expect(sendEmail.mock.calls[0][2]).not.toContain('localhost');
  });
});
