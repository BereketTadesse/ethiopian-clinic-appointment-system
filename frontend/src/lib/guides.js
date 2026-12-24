import { LAB_PREVIEW } from './lab';

/**
 * The guide of each page, shown on a person's first visit (components/PageGuide.js).
 * Key: the page's path, with ?tab= for a section. `roles` keeps it away while someone is being redirected.
 * Steps: [CSS selector of the part to light up, title, text]. A part that is not on screen is skipped.
 * The key is stored with the account, so renaming one shows that guide again.
 */
const HEAD = '.page-actions';
const NUMBERS = '.stats';
const FILTERS = '.toolbar';
const LIST = '.panel';
const TABS = 'main .seg';

const admin = ['admin'];
const doctor = ['doctor'];
const patient = ['patient'];

export const GUIDES = {
  // ── Administrator ─────────────────────────────────────────────
  '/admin/dashboard': { roles: admin, steps: [
    [NUMBERS, 'The day at a glance', 'How many visits are booked, which times are still free, and leave requests waiting for you. Select a number to open its page.'],
    [FILTERS, 'Find a booking', 'Search by patient or card number, or choose another date, doctor or status.'],
    [LIST, 'Every booking of the day', 'Select View for the details. If you cancel a booking, the patient sees the reason you write.']
  ] },
  '/admin/dashboard?tab=open_slots': { roles: admin, steps: [
    [FILTERS, 'Choose a date', 'See which times are still free on that day.'],
    [LIST, 'Free times by doctor', 'They are created from each doctor’s schedule. Reception books them for walk-ins and phone calls.']
  ] },
  '/admin/dashboard?tab=treated': { roles: admin, steps: [
    [LIST, 'Finished visits', 'The doctor’s notes, the prescription and the follow-up date of each visit.'],
    [HEAD, 'Print the list', 'Print the finished visits for your records.']
  ] },
  '/admin/dashboard?tab=doctors': { roles: admin, steps: [
    [HEAD, 'Add a doctor', 'Enter their details, working days and hours. You choose their first password and give it to them.'],
    [LIST, 'Your doctors', 'Open a doctor’s appointments, or deactivate a doctor who has left. Deactivating cancels their upcoming appointments.']
  ] },
  '/admin/dashboard?tab=receptionists': { roles: admin, steps: [
    [HEAD, 'Add a receptionist', 'Choose their first password, then copy the sign-in details and give them to the person.'],
    [LIST, 'Your front desk staff', 'Suspend someone to stop them from signing in. You can reactivate them later.']
  ] },
  '/admin/dashboard?tab=technicians': { roles: admin, steps: [
    [HEAD, 'Add a lab technician', 'Choose their first password, then copy the sign-in details and give them to the person.'],
    [LIST, 'Your laboratory staff', 'They only see the laboratory page. Suspend someone to stop them from signing in.']
  ] },
  '/admin/analytics': { roles: admin, steps: [
    [HEAD, 'Choose the period', 'All the numbers on this page follow this choice.'],
    [NUMBERS, 'The main numbers', 'Patients registered and visits in that period.'],
    [LIST, 'Compare your doctors', 'Completed visits, and how much of each doctor’s schedule was booked.']
  ] },
  '/admin/clinic': { roles: admin, steps: [
    [LIST, 'What patients see', 'Your clinic’s name, logo, contact details and opening hours.'],
    [HEAD, 'Edit the profile', 'Change these details or upload your logo. The logo also appears on printed prescriptions.']
  ] },
  '/admin/clinic?tab=leaves': { roles: admin, steps: [
    [FILTERS, 'Filter the requests', 'Show the requests that still need a decision, or look back at old ones.'],
    [LIST, 'Approve or reject', 'When you approve leave, the doctor’s free times on those days are removed.']
  ] },
  '/admin/clinic?tab=holidays': { roles: admin, steps: [
    [HEAD, 'Add closed days', 'Add the Ethiopian public holidays in one step, or add a single day when the clinic is closed.'],
    [LIST, 'Closed days', 'Patients cannot book on days marked Closed.']
  ] },
  '/admin/clinic?tab=maintenance': { roles: admin, steps: [
    ['.two-col', 'Slots look after themselves', 'New times are created every night. You only need Run now if old times still show.']
  ] },

  // ── Reception ─────────────────────────────────────────────────
  '/reception/dashboard': { roles: ['receptionist', 'admin'], steps: [
    [NUMBERS, 'Today at the front desk', 'How many patients are expected, have arrived, or are with the doctor.'],
    [FILTERS, 'Find a patient', 'Search by name, card number or doctor.'],
    [LIST, 'Check patients in', 'When a patient arrives, select Check in. The doctor sees it on their own screen.'],
    [HEAD, 'Book a walk-in', 'For a patient who comes or calls without a booking. You can register a new patient there too.']
  ] },
  '/reception/dashboard?tab=slots': { roles: ['receptionist', 'admin'], steps: [
    [LIST, 'Free times today', 'Select a time next to a doctor to book it for a patient.']
  ] },
  '/reception/dashboard?tab=patients': { roles: ['receptionist', 'admin'], steps: [
    [FILTERS, 'Search registered patients', 'Use their name, phone number or email. A new patient is registered when you book their first walk-in.'],
    ['.panel + .panel', 'Booked today', 'Everyone with an appointment today.']
  ] },

  // ── Doctor ────────────────────────────────────────────────────
  '/doctor/dashboard': { roles: doctor, steps: [
    [TABS, 'Today and tomorrow', 'Look at tomorrow’s patients to prepare. In the evening, after the clinic closes, tomorrow opens by itself.'],
    [NUMBERS, 'Your patients today', 'Select a number to see only those patients, for example the ones who have arrived.'],
    [LIST, 'Work through the list', LAB_PREVIEW
      ? 'Select Start visit when the patient comes in. Then open their file to see the history, send tests to the laboratory, and write the diagnosis and prescription.'
      : 'Select Start visit when the patient comes in. Then open their file to see the history, and write the diagnosis and prescription.']
  ] },
  '/doctor/lab-results': { roles: doctor, steps: [
    [TABS, 'Results and waiting tests', 'See the results you received, or the tests still at the laboratory.'],
    [LIST, 'Open a result', 'Read it, tell the patient, and write and print the prescription in the same window.']
  ] },
  '/doctor/profile': { roles: doctor, steps: [
    [TABS, 'Hours and leave', 'Switch between your working hours and your leave requests.'],
    [HEAD, 'Make a change', 'Edit your hours here. Under Leave, this button sends a request to the administrator.'],
    [LIST, 'What patients can book', 'Your days, hours and break decide which times patients see.']
  ] },

  // ── Laboratory ────────────────────────────────────────────────
  '/lab': { roles: ['technician', 'doctor'], steps: [
    [NUMBERS, 'Your work', 'Select Waiting, In progress or Sent today to see those requests.'],
    [LIST, 'Do a test', 'Select Start to take a request. Type the result or upload a photo or PDF, then send it to the doctor. Urgent requests are at the top.']
  ] },

  // ── Patient ───────────────────────────────────────────────────
  '/dashboard': { roles: patient, steps: [
    ['.pd-head .btn-primary', 'Book an appointment', 'Choose who it is for, the doctor and a time. You get your queue number straight away.'],
    ['main section', 'Your appointments', 'Your upcoming visits and queue numbers. After a visit, the doctor’s notes and prescription are here too.'],
    ['#doctor-directory', 'Free times by doctor', 'You can also start by picking a time from this list.']
  ] },
  '/family-members': { roles: patient, steps: [
    [HEAD, 'Add your family', 'Add a child, a parent or anyone else you book for.'],
    [LIST, 'One card for each person', 'Open their clinic card, or fill in their allergies and medicines for the doctor.']
  ] },

  // ── Everyone ──────────────────────────────────────────────────
  '/profile': { roles: ['admin', 'receptionist', 'doctor', 'technician', 'patient'], steps: [
    [TABS, 'Your details and password', 'Update your details here. If someone gave you a temporary password, open Password and email and choose your own.']
  ] }
};

const WELCOME = {
  admin: 'You manage the doctors, the staff and the clinic’s details.',
  receptionist: 'You check patients in and book visits at the front desk.',
  doctor: 'You see your patients here, record each visit and write prescriptions.',
  technician: 'You receive the doctors’ test requests and send back the results.',
  patient: 'You can book visits for yourself and your family.'
};

/** The guide of the current page for this role: { key, steps }, or null. Unknown tabs show the page's first section. */
export const guideFor = (pathname, tab, role) => {
  const key = tab && GUIDES[`${pathname}?tab=${tab}`] ? `${pathname}?tab=${tab}` : pathname;
  const guide = GUIDES[key];
  return guide?.roles.includes(role) ? { key, steps: guide.steps } : null;
};

/** Put before the very first guide someone sees. */
export const welcomeSteps = (user) => [
  [null, `Welcome, ${String(user.name || '').replace(/^Dr\.?\s*/i, '').split(' ')[0] || 'there'}`, `${WELCOME[user.role]} This short guide shows you around.`],
  ['.sidebar-nav, .topbar .icon-btn.only-mobile', 'The menu', 'Move between pages from here. Each page shows its own short guide the first time you open it.']
];
