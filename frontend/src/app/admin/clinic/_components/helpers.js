export const calculateDays = (start, end) => {
  const days = Math.round((new Date(end) - new Date(start)) / 86400000) + 1;
  return days > 0 ? days : 1;
};

/** '2027-01-07' -> 'Thu, Jan 7, 2027'. Calendar dates only, so no time-zone shift. */
export const formatDay = (value) => {
  const iso = String(value || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return value || '';
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
};
