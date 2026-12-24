import { jest } from '@jest/globals';
import { verificationEmail, passwordResetEmail, emailChangeEmail } from '../../utils/emailTemplates.js';
import { getClinicBrand, clearClinicBrandCache } from '../../utils/clinicBrand.js';

const url = 'https://clinic.example/x/abc123';
const evil = '<img src=x onerror=alert(1)>';
const brand = { name: 'Selam General Clinic', logo: '', phone: '+251911000000' };
const emails = (b, value = 'Almaz') => ({
  verification: verificationEmail({ name: value, verificationUrl: url, brand: b }),
  reset: passwordResetEmail({ userName: value, frontendUrl: url, brand: b }),
  change: emailChangeEmail({ newEmail: value, frontendUrl: url, brand: b })
});

describe('Email templates', () => {
  it.each(['verification', 'reset', 'change'])('%s: shows the clinic name, and the first link is the action', (kind) => {
    const html = emails(brand)[kind];
    expect(html).toContain('Selam General Clinic');
    expect(html).not.toMatch(/CareSync|undefined/);
    expect(html.match(/href="([^"]+)"/)[1]).toBe(url);
  });

  it.each(['verification', 'reset', 'change'])('%s: escapes user and clinic values', (kind) => {
    const html = emails({ name: evil, logo: 'https://x.example/"onload="y', phone: evil }, evil)[kind];
    expect(html).not.toContain(evil);
    expect(html).not.toContain('"onload="');
  });
});

describe('getClinicBrand', () => {
  let fetchSpy;
  beforeEach(() => { clearClinicBrandCache(); fetchSpy = jest.spyOn(globalThis, 'fetch'); });
  afterEach(() => { fetchSpy.mockRestore(); clearClinicBrandCache(); });

  it('reads the clinic profile once and remembers it', async () => {
    fetchSpy.mockResolvedValue({ ok: true, json: async () => ({ data: { name: ' Selam\n Clinic ', phoneNumber: '1', media: { logo: 'https://x.example/l.png' } } }) });
    expect(await getClinicBrand()).toEqual({ name: 'Selam Clinic', logo: 'https://x.example/l.png', phone: '1' });
    await getClinicBrand();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('still returns a name when the clinic service is down', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    fetchSpy.mockRejectedValue(new Error('down'));
    expect((await getClinicBrand()).name).toBeTruthy();
  });
});
