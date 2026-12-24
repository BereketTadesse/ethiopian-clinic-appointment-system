import { pick } from './pick.js';

// Ethiopian names are a given name followed by the father's and grandfather's names.
export const NAME_PARTS = ['firstName', 'fatherName', 'grandfatherName'];
export const ADDRESS_PARTS = ['region', 'zone', 'woreda', 'kebele', 'houseNumber'];

const has = (value) => Boolean(value && String(value).trim());
// "03" -> "Woreda 03", but "Woreda 03" stays as typed
const labelled = (label, value) => (has(value) ? (/^\d/.test(value) ? `${label} ${value}` : value) : '');

export const composeName = (p) => NAME_PARTS.map((key) => p[key]).filter(has).join(' ');
export const composeAddress = (p) =>
  [labelled('House', p.houseNumber), labelled('Kebele', p.kebele), labelled('Woreda', p.woreda), p.zone, p.region].filter(has).join(', ');

/**
 * The name and address fields to save for a request. `name` and `address` stay the single full-text
 * values that search, bookings and emails use; when the separate parts are sent they are rebuilt from them.
 * `current` is the saved user, so a request may send only some of the parts.
 */
export const identityUpdates = (body, current = {}) => {
  const updates = {};
  for (const [parts, field, compose] of [[NAME_PARTS, 'name', composeName], [ADDRESS_PARTS, 'address', composeAddress]]) {
    const sent = pick(body, parts);
    if (Object.keys(sent).length > 0) {
      Object.assign(updates, sent);
      const full = compose({ ...pick(current, parts), ...sent });
      if (full) updates[field] = full;
    } else if (body[field]) {
      updates[field] = body[field];
      // The full text was changed on its own, so the old parts no longer describe it
      if (body[field] !== current[field]) {
        for (const key of parts) if (has(current[key])) updates[key] = '';
      }
    }
  }
  return updates;
};
