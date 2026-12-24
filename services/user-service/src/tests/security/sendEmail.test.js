import { jest } from '@jest/globals';
import sendEmail from '../../utils/send-email.js';

const LINK = 'https://app.example.com/reset-password/secret-token';
const saved = { ...process.env };
let log;
beforeEach(() => {
  delete process.env.BREVO_API_KEY;
  log = jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => { process.env = { ...saved }; jest.restoreAllMocks(); });

it('never logs account links in production, and reports the email as not sent', async () => {
  process.env.NODE_ENV = 'production';
  expect(await sendEmail('a@test.et', 's', `<a href="${LINK}">x</a>`)).toBeNull();
  expect(JSON.stringify(log.mock.calls)).not.toContain('secret-token');
});

it('prints the link in development so sign-up works without an email provider', async () => {
  process.env.NODE_ENV = 'development';
  expect(await sendEmail('a@test.et', 's', `<a href="${LINK}">x</a>`)).toBeTruthy();
  expect(JSON.stringify(log.mock.calls)).toContain('secret-token');
});
