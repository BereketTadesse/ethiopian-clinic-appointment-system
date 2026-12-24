// Clinic name, logo and phone for emails, read from the same public profile the website uses.
const CACHE_MS = 10 * 60 * 1000;
const TIMEOUT_MS = 2500;

let cached = null;
let cachedAt = 0;

/** Never throws: if the clinic service is unavailable, the email still goes out with a plain name. */
export const getClinicBrand = async () => {
  if (cached && Date.now() - cachedAt < CACHE_MS) return cached;
  try {
    const base = process.env.CLINIC_SERVICE_URL || 'http://localhost:3002';
    const response = await fetch(`${base}/api/clinics/`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    const clinic = response.ok ? (await response.json())?.data : null;
    if (clinic?.name) {
      const logo = clinic.media?.logo;
      cached = {
        name: clinic.name.replace(/\s+/g, ' ').trim(),
        logo: /^https:\/\//i.test(logo || '') ? logo : '',
        phone: clinic.phoneNumber || ''
      };
      cachedAt = Date.now();
      return cached;
    }
  } catch (error) {
    console.warn(`Clinic profile unavailable for email branding: ${error.message}`);
  }
  return cached || { name: process.env.BREVO_SENDER_NAME || 'Clinic Appointments', logo: '', phone: '' };
};

export const clearClinicBrandCache = () => { cached = null; };
