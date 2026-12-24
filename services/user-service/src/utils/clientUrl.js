// Public address of the website, used in emailed links and redirects.
// FRONTEND_URL may list several origins for CORS: the first one is the main site.
export const getClientUrl = () => {
  const first = (process.env.FRONTEND_URL || '').split(',').map((url) => url.trim()).find(Boolean);
  const fallback = process.env.NODE_ENV === 'production'
    ? 'https://your-clinic-frontend.vercel.app'
    : 'http://localhost:3000';
  return (first || fallback).replace(/\/+$/, '');
};
