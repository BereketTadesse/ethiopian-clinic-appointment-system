/**
 * Where a visit is today, for the doctor and reception queues.
 * The server keeps status 'scheduled' until completion and records arrival and start as times.
 */
export const visitStatus = ({ status, checkedInAt, startedAt }) => {
  if (status !== 'scheduled') return status; // completed or cancelled
  if (startedAt) return 'in_consultation';
  return checkedInAt ? 'checked_in' : 'expected';
};
