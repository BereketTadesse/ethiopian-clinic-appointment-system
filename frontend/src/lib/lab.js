import { useSyncExternalStore } from 'react';

/**
 * Laboratory requests. PREVIEW: there is no backend for them yet, so they live in this browser tab only
 * and disappear on refresh. Production builds contain neither the lab screens nor the sample patients.
 * To connect the backend, replace the functions below with API calls; the screens only use these.
 */
export const LAB_PREVIEW = process.env.NODE_ENV !== 'production';

/** The tests a doctor can order. `fields` are the values the technician fills in: [name, unit]. */
export const LAB_TESTS = [
  { id: 'cbc', name: 'Blood count', sample: 'Blood', fields: [['Haemoglobin', 'g/dL'], ['White blood cells', '10³/µL'], ['Platelets', '10³/µL']] },
  { id: 'glucose', name: 'Blood sugar', sample: 'Blood', fields: [['Blood sugar', 'mg/dL']] },
  { id: 'malaria', name: 'Malaria blood film', sample: 'Blood', fields: [['Malaria parasites', '']] },
  { id: 'typhoid', name: 'Typhoid test', sample: 'Blood', fields: [['Typhoid', '']] },
  { id: 'group', name: 'Blood group', sample: 'Blood', fields: [['Blood group and Rh', '']] },
  { id: 'urine', name: 'Urine test', sample: 'Urine', fields: [['Urine findings', '']] },
  { id: 'stool', name: 'Stool test', sample: 'Stool', fields: [['Stool findings', '']] }
];

const emptyRows = (tests) => tests.flatMap((t) => t.fields.map(([name, unit]) => ({ name, unit, value: '', low: '', high: '' })));
const pick = (...ids) => LAB_TESTS.filter((t) => ids.includes(t.id));
export const testNames = (request) => request.tests.map((t) => t.name).join(', ');
export const sampleTypes = (request) => [...new Set(request.tests.map((t) => t.sample).filter(Boolean))].join(', ');

/** 'High' or 'Low' against the range the technician entered; null when it cannot be compared. */
export const resultFlag = ({ value, low, high }) => {
  const number = (v) => (String(v ?? '').trim() === '' ? NaN : Number(v));
  if (number(value) < number(low)) return 'Low';
  if (number(value) > number(high)) return 'High';
  return null;
};

const sampleRequests = () => {
  const ago = (minutes) => Date.now() - minutes * 60000;
  const make = (n, patientName, age, gender, tests, more) => ({
    id: `sample-${n}`, sample: true, visitId: null, cardNumber: `SAMPLE-0000${n}`, patientName, age, gender, allergies: [],
    doctorName: 'Sample doctor', note: '', urgent: false, tests, rows: emptyRows(tests), comment: '', files: [],
    status: 'waiting', requestedAt: ago(20), sentAt: null, readAt: null, technicianName: '', prescription: null, ...more
  });
  return [
    make(1, 'Abebe Kebede', 34, 'Male', pick('cbc', 'glucose'), { urgent: true, note: 'Fever for 3 days, very tired.', requestedAt: ago(12) }),
    make(2, 'Sara Ali', 27, 'Female', pick('urine'), { note: 'Pain when passing urine.', requestedAt: ago(35) }),
    make(3, 'Hana Girma', 45, 'Female', pick('glucose'), { status: 'in_progress', requestedAt: ago(50), technicianName: 'Sample technician' }),
    make(4, 'Dawit Haile', 52, 'Male', pick('glucose', 'malaria'), {
      status: 'done', note: 'Fever and thirst.', requestedAt: ago(90), sentAt: ago(25), technicianName: 'Sample technician', allergies: ['Penicillin'],
      rows: [
        { name: 'Blood sugar', unit: 'mg/dL', value: '168', low: '70', high: '100' },
        { name: 'Malaria parasites', unit: '', value: 'Not seen', low: '', high: '' }
      ],
      comment: 'Sample taken before breakfast.'
    })
  ];
};

const NONE = [];
let requests = null; // created on first use in the browser
const listeners = new Set();
const current = () => (requests ??= LAB_PREVIEW ? sampleRequests() : NONE);
const save = (next) => { requests = next; listeners.forEach((notify) => notify()); };
const change = (matches, patch) => save(current().map((r) => (matches(r) ? { ...r, ...patch } : r)));
const subscribe = (notify) => { listeners.add(notify); return () => listeners.delete(notify); };

/** Every request, urgent first, then oldest first. */
export const useLabRequests = () => useSyncExternalStore(subscribe, current, () => NONE);
export const byUrgency = (a, b) => Number(b.urgent) - Number(a.urgent) || a.requestedAt - b.requestedAt;

export const orderTests = ({ testIds, otherTest, ...details }) => {
  const tests = LAB_TESTS.filter((t) => testIds.includes(t.id));
  if (otherTest) tests.push({ id: 'other', name: otherTest, sample: '', fields: [[otherTest, '']] });
  save([...current(), {
    id: `request-${Date.now()}`, sample: false, allergies: [], rows: emptyRows(tests), comment: '', files: [], status: 'waiting',
    requestedAt: Date.now(), sentAt: null, readAt: null, technicianName: '', prescription: null, ...details, tests
  }]);
};
export const startRequest = (id, technicianName) => change((r) => r.id === id && r.status === 'waiting', { status: 'in_progress', technicianName });
export const saveDraft = (id, { rows, comment, files }) => change((r) => r.id === id, { rows, comment, files });
export const sendResults = (id, result) => { saveDraft(id, result); change((r) => r.id === id, { status: 'done', sentAt: Date.now() }); };
export const markRead = (id) => change((r) => r.id === id && !r.readAt, { readAt: Date.now() });
/** The doctor finished the visit: `prescription` is the saved text, possibly empty. */
export const closeRequest = (id, prescription) => change((r) => r.id === id, { prescription });
export const closeVisitRequests = (visitId, prescription) => change((r) => r.visitId === visitId, { prescription });
