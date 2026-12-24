import request from 'supertest';
import { jest } from '@jest/globals';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { fakeAxios, state, addSlot, addFamilyMember, resetFakeServices } from './setup/fakeServices.js';
import { connectDB, initModels, clearDB, closeDB } from './setup/db.js';

jest.unstable_mockModule('axios', () => ({ default: fakeAxios }));

let app, Appointment, PatientCard, runStartupMigrations;
let clinicDate, clinicTime, clinicYear;

const DOCTOR = new mongoose.Types.ObjectId().toString();
const INTERNAL = 'test-internal-secret';

// Tokens in the exact shape user-service issues ({ userId, role })
const tokenFor = (userId, role) =>
  `Bearer ${jwt.sign({ userId, role }, process.env.JWT_SECRET, { expiresIn: '15m' })}`;
const newId = () => new mongoose.Types.ObjectId().toString();

const daysFromToday = (n) => clinicDate(new Date(Date.now() + n * 24 * 60 * 60 * 1000));

const book = (patientId, slotId, date, extra = {}) =>
  request(app).post('/api/appointments')
    .set('Authorization', tokenFor(patientId, 'patient'))
    .send({ doctorId: DOCTOR, slotId, date, reasonForVisit: 'Checkup', ...extra });

beforeAll(async () => {
  process.env.JWT_SECRET = 'test-jwt-secret';
  process.env.INTERNAL_SERVICE_SECRET = INTERNAL;
  await connectDB();
  app = (await import('../app.js')).default;
  Appointment = (await import('../models/appointment.model.js')).default;
  PatientCard = (await import('../models/patientCard.model.js')).default;
  await import('../models/counter.model.js');
  ({ runStartupMigrations } = await import('../config/migrations.js'));
  ({ clinicDate, clinicTime, clinicYear } = await import('../utils/time.js'));
  await initModels();
});

beforeEach(() => {
  resetFakeServices();
  jest.clearAllMocks();
});

afterEach(async () => {
  await clearDB();
});

afterAll(async () => {
  await closeDB();
});

// ─────────────────────────────────────────────────────────────────────────────
describe('Auth token shape', () => {
  it('accepts real user-service tokens ({ userId }) and books for that patient', async () => {
    const patient = newId();
    const date = daysFromToday(2);
    const slot = addSlot({ doctorId: DOCTOR, date, startTime: '09:00', endTime: '09:40' });

    const res = await book(patient, slot, date);

    expect(res.statusCode).toBe(201);
    expect(res.body.data.patientId).toBe(patient);
    expect(res.body.data.reasonForVisit).toBe('Checkup'); // was silently dropped before
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('Queue order = appointment time', () => {
  it('numbers the queue by slot time, not by who booked first', async () => {
    const date = daysFromToday(2);
    const late = addSlot({ doctorId: DOCTOR, date, startTime: '10:00', endTime: '10:40' });
    const early = addSlot({ doctorId: DOCTOR, date, startTime: '08:00', endTime: '08:40' });
    const alice = newId();
    const bob = newId();

    const first = await book(alice, late, date);   // booked first, but at 10:00
    expect(first.body.data.queueNumber).toBe(1);   // alone in the queue for now

    const second = await book(bob, early, date);   // booked later, but at 08:00
    expect(second.body.data.queueNumber).toBe(1);

    const aliceView = await request(app).get('/api/appointments/my-appointments').set('Authorization', tokenFor(alice, 'patient'));
    expect(aliceView.body.data[0].queueNumber).toBe(2); // moved behind the 08:00 patient

    // Bob cancels -> Alice is first again
    await request(app).patch(`/api/appointments/${second.body.data._id}/cancel`).set('Authorization', tokenFor(bob, 'patient')).send({});
    const after = await request(app).get('/api/appointments/my-appointments').set('Authorization', tokenFor(alice, 'patient'));
    expect(after.body.data[0].queueNumber).toBe(1);
  });

  it("doctor's queue for today is sorted by time, keeps completed visits and leaves out cancelled ones", async () => {
    const today = clinicDate();
    const base = { doctorId: DOCTOR, date: today, cardNumber: 'CLN-2026-00001', endTime: 'x' };
    await Appointment.create([
      { ...base, patientId: newId(), slotId: 's3', startTime: '11:00', status: 'scheduled' },
      { ...base, patientId: newId(), slotId: 's1', startTime: '08:00', status: 'completed' },
      { ...base, patientId: newId(), slotId: 's2', startTime: '09:20', status: 'scheduled' },
      { ...base, patientId: newId(), slotId: 's4', startTime: '08:40', status: 'cancelled' }
    ]);

    const res = await request(app).get('/api/appointments/my-queue').set('Authorization', tokenFor(DOCTOR, 'doctor'));

    expect(res.statusCode).toBe(200);
    expect(res.body.data.map((a) => [a.startTime, a.queueNumber, a.status]))
      .toEqual([['08:00', 1, 'completed'], ['09:20', 2, 'scheduled'], ['11:00', 3, 'scheduled']]);
  });

  it("a doctor can prepare tomorrow's visits, but cannot start or complete them yet", async () => {
    const tomorrow = clinicDate(new Date(Date.now() + 24 * 60 * 60 * 1000));
    const base = { doctorId: DOCTOR, cardNumber: 'CLN-2026-00001', endTime: 'x', status: 'scheduled' };
    const [, visit] = await Appointment.create([
      { ...base, date: clinicDate(), patientId: newId(), slotId: 't1', startTime: '08:00' },
      { ...base, date: tomorrow, patientId: newId(), slotId: 't2', startTime: '09:20' },
      { ...base, date: tomorrow, patientId: newId(), slotId: 't3', startTime: '08:40' },
      { ...base, date: tomorrow, patientId: newId(), slotId: 't4', startTime: '08:00', doctorId: newId() }
    ]);
    const as = (req) => req.set('Authorization', tokenFor(DOCTOR, 'doctor'));

    const res = await as(request(app).get('/api/appointments/my-queue?day=tomorrow'));
    expect(res.body.data.map((a) => [a.date, a.startTime, a.queueNumber])).toEqual([[tomorrow, '08:40', 1], [tomorrow, '09:20', 2]]);
    for (const action of ['start', 'complete']) {
      expect((await as(request(app).patch(`/api/appointments/${visit._id}/${action}`).send({}))).statusCode).toBe(400);
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('Visit progress: check in, start, complete', () => {
  const act = (id, action, userId, role, body = {}) =>
    request(app).patch(`/api/appointments/${id}/${action}`).set('Authorization', tokenFor(userId, role)).send(body);
  const addVisit = (extra = {}) => Appointment.create({
    doctorId: DOCTOR, date: clinicDate(), cardNumber: 'CLN-2026-00001', patientId: newId(),
    slotId: newId(), startTime: '09:00', endTime: '09:40', ...extra
  });

  it('saves arrival and start for the doctor queue, and repeating keeps the first time', async () => {
    const visit = await addVisit();
    const first = await act(visit._id, 'check-in', newId(), 'receptionist');
    const again = await act(visit._id, 'check-in', newId(), 'receptionist');
    expect(first.statusCode).toBe(200);
    expect(first.body.data.checkedInAt).toBeTruthy();
    expect(again.body.data.checkedInAt).toBe(first.body.data.checkedInAt);

    expect((await act(visit._id, 'start', DOCTOR, 'doctor')).statusCode).toBe(200);
    const queue = await request(app).get('/api/appointments/my-queue').set('Authorization', tokenFor(DOCTOR, 'doctor'));
    expect(queue.body.data[0]).toMatchObject({ status: 'scheduled', checkedInAt: first.body.data.checkedInAt });
    expect(queue.body.data[0].startedAt).toBeTruthy();
  });

  it('a doctor can start without check-in, but only their own visits', async () => {
    const visit = await addVisit();
    expect((await act(visit._id, 'start', newId(), 'doctor')).statusCode).toBe(404);
    expect((await act(visit._id, 'start', newId(), 'receptionist')).statusCode).toBe(403);
    expect((await act(visit._id, 'check-in', DOCTOR, 'doctor')).statusCode).toBe(403);
    expect((await act(visit._id, 'start', DOCTOR, 'doctor')).statusCode).toBe(200);
  });

  it('refuses other days and finished or cancelled visits', async () => {
    const later = await addVisit({ date: daysFromToday(1) });
    const cancelled = await addVisit({ status: 'cancelled' });
    const completed = await addVisit({ status: 'completed' });
    for (const visit of [later, cancelled, completed]) {
      expect((await act(visit._id, 'check-in', newId(), 'admin')).statusCode).toBe(400);
      expect((await act(visit._id, 'start', DOCTOR, 'doctor')).statusCode).toBe(400);
    }
  });

  it('a started visit cannot be cancelled by staff or the patient, but can be completed', async () => {
    const visit = await addVisit({ startedAt: new Date() });
    expect((await act(visit._id, 'cancel', newId(), 'receptionist')).statusCode).toBe(400);
    expect((await act(visit._id, 'cancel', String(visit.patientId), 'patient')).statusCode).toBe(400);
    expect((await act(visit._id, 'complete', DOCTOR, 'doctor')).statusCode).toBe(200);
  });

  it('accepts only a follow-up date after today', async () => {
    const visit = await addVisit();
    for (const followUpDate of [clinicDate(), daysFromToday(-1), '2030-02-31', 'soon', { $gt: '' }]) {
      expect((await act(visit._id, 'complete', DOCTOR, 'doctor', { followUpDate })).statusCode).toBe(400);
    }
    expect((await Appointment.findById(visit._id)).status).toBe('scheduled');
    const res = await act(visit._id, 'complete', DOCTOR, 'doctor', { followUpDate: daysFromToday(7) });
    expect(res.body.data.followUpDate).toBe(daysFromToday(7));
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('Bug 1: cancelled slots can be booked again', () => {
  it('book -> cancel -> another patient books the same slot', async () => {
    const date = daysFromToday(3);
    const slot = addSlot({ doctorId: DOCTOR, date, startTime: '09:00', endTime: '09:40' });
    const alice = newId();

    const first = await book(alice, slot, date);
    expect(first.statusCode).toBe(201);
    await request(app).patch(`/api/appointments/${first.body.data._id}/cancel`).set('Authorization', tokenFor(alice, 'patient')).send({});
    expect(state.slots.get(slot).status).toBe('available');

    const again = await book(newId(), slot, date);
    expect(again.statusCode).toBe(201);
  });

  it('startup migration drops the legacy slotId_1 unique index', async () => {
    await Appointment.collection.dropIndex('slotId_active_unique');
    await Appointment.collection.createIndex({ slotId: 1 }, { unique: true, name: 'slotId_1' });

    await runStartupMigrations();

    const names = (await Appointment.collection.indexes()).map((i) => i.name);
    expect(names).not.toContain('slotId_1');
    expect(names).toContain('slotId_active_unique');
  });

  it('the database still refuses two ACTIVE appointments on one slot', async () => {
    const base = { doctorId: DOCTOR, date: daysFromToday(1), cardNumber: 'C', startTime: '08:00', endTime: '08:40', slotId: 'same' };
    await Appointment.create({ ...base, patientId: newId(), status: 'cancelled' });
    await Appointment.create({ ...base, patientId: newId(), status: 'scheduled' });
    await expect(Appointment.create({ ...base, patientId: newId(), status: 'scheduled' })).rejects.toMatchObject({ code: 11000 });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('Bug 2: race-safe numbers', () => {
  it('simultaneous first-time patients get unique, sequential card numbers', async () => {
    const date = daysFromToday(4);
    const bookings = Array.from({ length: 8 }, (_, i) => {
      const slot = addSlot({ doctorId: DOCTOR, date, startTime: `${String(8 + i).padStart(2, '0')}:00`, endTime: 'x' });
      return book(newId(), slot, date);
    });

    const results = await Promise.all(bookings);

    expect(results.map((r) => r.statusCode)).toEqual(Array(8).fill(201));
    const cards = results.map((r) => r.body.data.cardNumber).sort();
    const year = clinicYear();
    expect(cards).toEqual(Array.from({ length: 8 }, (_, i) => `CLN-${year}-${String(i + 1).padStart(5, '0')}`));
  });

  it('continues after the highest existing card number (cards issued before the counter existed)', async () => {
    const year = clinicYear();
    await PatientCard.create({ patientId: newId(), cardNumber: `CLN-${year}-00041` });
    const date = daysFromToday(4);
    const slot = addSlot({ doctorId: DOCTOR, date, startTime: '09:00', endTime: '09:40' });

    const res = await book(newId(), slot, date);

    expect(res.body.data.cardNumber).toBe(`CLN-${year}-00042`);
  });

  it('two patients racing for one slot: exactly one wins, and the slot stays booked for the winner', async () => {
    const date = daysFromToday(4);
    const slot = addSlot({ doctorId: DOCTOR, date, startTime: '09:00', endTime: '09:40' });

    const results = await Promise.all([book(newId(), slot, date), book(newId(), slot, date)]);

    expect(results.map((r) => r.statusCode).sort()).toEqual([201, 409]);
    const winner = results.find((r) => r.statusCode === 201).body.data;
    expect(state.slots.get(slot)).toMatchObject({ status: 'booked', appointmentId: winner._id });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('Bug 3: staff bookings fail closed', () => {
  const staffBook = (body) =>
    request(app).post('/api/appointments').set('Authorization', tokenFor(newId(), 'receptionist')).send(body);

  it('returns 503 and saves nothing when user-service is unreachable', async () => {
    state.userServiceDown = true;
    const date = daysFromToday(2);
    const slot = addSlot({ doctorId: DOCTOR, date, startTime: '09:00', endTime: '09:40' });

    const res = await staffBook({ patientId: newId(), doctorId: DOCTOR, slotId: slot, date });

    expect(res.statusCode).toBe(503);
    expect(await Appointment.countDocuments()).toBe(0);
    expect(await PatientCard.countDocuments()).toBe(0);
    expect(state.slots.get(slot).status).toBe('available');
  });

  it('returns 404 for an unknown patient', async () => {
    const date = daysFromToday(2);
    const slot = addSlot({ doctorId: DOCTOR, date, startTime: '09:00', endTime: '09:40' });
    const res = await staffBook({ patientId: newId(), doctorId: DOCTOR, slotId: slot, date });
    expect(res.statusCode).toBe(404);
  });

  it('books for a verified patient', async () => {
    const patient = newId();
    state.users.set(patient, 'patient');
    const date = daysFromToday(2);
    const slot = addSlot({ doctorId: DOCTOR, date, startTime: '09:00', endTime: '09:40' });
    const res = await staffBook({ patientId: patient, doctorId: DOCTOR, slotId: slot, date });
    expect(res.statusCode).toBe(201);
    expect(res.body.data.patientId).toBe(patient);
  });

  it('refuses a patient who deleted their account', async () => {
    const patient = newId();
    state.profiles.set(patient, { deletedAt: new Date() });
    const date = daysFromToday(2);
    const slot = addSlot({ doctorId: DOCTOR, date, startTime: '09:00', endTime: '09:40' });
    expect((await staffBook({ patientId: patient, doctorId: DOCTOR, slotId: slot, date })).statusCode).toBe(400);
    expect(state.slots.get(slot).status).toBe('available');
  });

  it('requires a patientId from staff', async () => {
    const res = await staffBook({ doctorId: DOCTOR, slotId: 'x', date: daysFromToday(2) });
    expect(res.statusCode).toBe(400);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('Bug 4: Addis Ababa time', () => {
  it('22:30 UTC is already the next day, 01:30, in Addis Ababa', () => {
    const instant = new Date('2026-11-16T22:30:00Z');
    expect(clinicDate(instant)).toBe('2026-11-17');
    expect(clinicTime(instant)).toBe('01:30');
  });

  it('rejects bookings for a past date', async () => {
    const date = daysFromToday(-1);
    const slot = addSlot({ doctorId: DOCTOR, date, startTime: '09:00', endTime: '09:40' });
    const res = await book(newId(), slot, date);
    expect(res.statusCode).toBe(400);
  });

  it('rejects a slot earlier today that has already started', async () => {
    const date = clinicDate();
    const slot = addSlot({ doctorId: DOCTOR, date, startTime: '00:00', endTime: '00:40' });
    const res = await book(newId(), slot, date);
    expect(res.statusCode).toBe(400);
    expect(state.slots.get(slot).status).toBe('available');
  });

  it('rejects malformed dates', async () => {
    const res = await book(newId(), 'x', '2026-13-45');
    expect(res.statusCode).toBe(400);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('Bug 5: correct errors from clinic-service', () => {
  it('slot taken between check and lock -> 409 (not "clinic offline")', async () => {
    const date = daysFromToday(2);
    const slot = addSlot({ doctorId: DOCTOR, date, startTime: '09:00', endTime: '09:40' });
    // Someone else locks it right after our availability check
    fakeAxios.get.mockImplementationOnce(async () => {
      const data = [{ ...state.slots.get(slot) }];
      Object.assign(state.slots.get(slot), { status: 'booked', appointmentId: 'someone-else' });
      return { status: 200, data: { success: true, data } };
    });

    const res = await book(newId(), slot, date);

    expect(res.statusCode).toBe(409);
    expect(res.body.message).toMatch(/just taken/);
    expect(state.slots.get(slot).appointmentId).toBe('someone-else'); // not released
  });

  it('clinic-service unreachable -> 503', async () => {
    state.clinicDown = true;
    const res = await book(newId(), 'x', daysFromToday(2));
    expect(res.statusCode).toBe(503);
  });

  it('slot no longer available -> 409', async () => {
    const res = await book(newId(), 'does-not-exist', daysFromToday(2));
    expect(res.statusCode).toBe(409);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('Bug 6: errors become JSON responses, not crashes', () => {
  it('malformed JSON -> 400 JSON', async () => {
    const res = await request(app).post('/api/appointments')
      .set('Authorization', tokenFor(newId(), 'patient'))
      .set('Content-Type', 'application/json')
      .send('{"broken":');
    expect(res.statusCode).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('unknown route -> 404 JSON', async () => {
    const res = await request(app).get('/api/nope');
    expect(res.statusCode).toBe(404);
    expect(res.body.success).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('Bug 7: cancel upcoming appointments of a deactivated doctor', () => {
  const url = `/api/appointments/internal/doctors/${DOCTOR}/cancel-upcoming`;

  const seed = async () => {
    const base = { cardNumber: 'C', endTime: 'x', patientId: newId() };
    return Appointment.create([
      { ...base, doctorId: DOCTOR, date: daysFromToday(3), slotId: 'f1', startTime: '09:00', status: 'scheduled' },
      { ...base, doctorId: DOCTOR, date: clinicDate(), slotId: 't1', startTime: '23:59', status: 'scheduled' },
      { ...base, doctorId: DOCTOR, date: daysFromToday(-2), slotId: 'p1', startTime: '09:00', status: 'scheduled' },
      { ...base, doctorId: DOCTOR, date: daysFromToday(3), slotId: 'c1', startTime: '10:00', status: 'completed', patientId: newId() },
      { ...base, doctorId: 'other-doctor', date: daysFromToday(3), slotId: 'o1', startTime: '09:00', status: 'scheduled' }
    ]);
  };

  it('rejects calls without the internal secret (even with an admin token)', async () => {
    const res = await request(app).patch(url).set('Authorization', tokenFor(newId(), 'admin'));
    expect(res.statusCode).toBe(403);
  });

  it("cancels only this doctor's scheduled appointments from today onward", async () => {
    await seed();

    const res = await request(app).patch(url).set('x-internal-service-secret', INTERNAL).send({});

    expect(res.statusCode).toBe(200);
    expect(res.body.cancelledCount).toBe(2);
    const bySlot = Object.fromEntries((await Appointment.find()).map((a) => [a.slotId, a]));
    expect(bySlot.f1).toMatchObject({ status: 'cancelled', cancelledBy: 'system' });
    expect(bySlot.t1.status).toBe('cancelled');
    expect(bySlot.p1.status).toBe('scheduled');  // past: untouched
    expect(bySlot.c1.status).toBe('completed');  // completed: untouched
    expect(bySlot.o1.status).toBe('scheduled');  // other doctor: untouched
    expect(bySlot.f1.cancelReason).toMatch(/no longer available/);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('Slot locking failures', () => {
  it('frees the slot when the lock went through but its response was lost', async () => {
    const date = daysFromToday(2);
    const slot = addSlot({ doctorId: DOCTOR, date, startTime: '09:00', endTime: '09:40' });
    state.lockResponseLost = true;
    expect((await book(newId(), slot, date)).statusCode).toBe(503);
    expect(state.slots.get(slot)).toMatchObject({ status: 'available', appointmentId: null });

    state.lockResponseLost = false;
    expect((await book(newId(), slot, date)).statusCode).toBe(201);
  });

  it('cancelling never frees a slot held by a different appointment', async () => {
    const date = daysFromToday(2);
    const patient = newId();
    const slot = addSlot({ doctorId: DOCTOR, date, startTime: '09:00', endTime: '09:40' });
    const booked = await book(patient, slot, date);
    state.slots.get(slot).appointmentId = 'someone-else';
    await request(app).patch(`/api/appointments/${booked.body.data._id}/cancel`).set('Authorization', tokenFor(patient, 'patient')).send({});
    expect(state.slots.get(slot).status).toBe('booked');
  });
});

describe('One active booking per person, doctor and day', () => {
  const twoSlots = (date) => ['09:00', '10:00'].map((startTime) => addSlot({ doctorId: DOCTOR, date, startTime, endTime: startTime.replace(':00', ':40') }));
  const statuses = (slots) => slots.map((id) => state.slots.get(id).status).sort();
  const cancel = (id, patient) =>
    request(app).patch(`/api/appointments/${id}/cancel`).set('Authorization', tokenFor(patient, 'patient')).send({});

  it('the database refuses a second active visit and the losing slot is given back', async () => {
    const date = daysFromToday(2);
    const slots = twoSlots(date);
    const patient = newId();
    // Hide the first booking from the up-front check, exactly as when both requests arrive together
    expect((await book(patient, slots[0], date)).statusCode).toBe(201);
    jest.spyOn(Appointment, 'findOne').mockImplementationOnce(async () => null);

    const second = await book(patient, slots[1], date);

    expect(second.statusCode).toBe(409);
    expect(second.body.message).toMatch(/already hold/);
    expect(await Appointment.countDocuments({ patientId: patient })).toBe(1);
    expect(statuses(slots)).toEqual(['available', 'booked']);
  });

  it('simultaneous requests: exactly one is booked', async () => {
    const date = daysFromToday(2);
    const slots = twoSlots(date);
    const patient = newId();
    const results = await Promise.all(slots.map((slot) => book(patient, slot, date)));
    expect(results.map((r) => r.statusCode).sort()).toEqual([201, 409]);
    expect(statuses(slots)).toEqual(['available', 'booked']);
  });

  it('allows booking again after cancelling', async () => {
    const date = daysFromToday(2);
    const slots = twoSlots(date);
    const patient = newId();
    const first = await book(patient, slots[0], date);
    await cancel(first.body.data._id, patient);
    expect((await book(patient, slots[1], date)).statusCode).toBe(201);
  });

  it('old duplicates do not stop the service from starting; the index is built once they are cancelled', async () => {
    const names = async () => (await Appointment.collection.indexes()).map((i) => i.name);
    const index = 'person_doctor_day_active_unique';
    const base = { doctorId: DOCTOR, patientId: newId(), date: daysFromToday(1), cardNumber: 'C', startTime: '08:00', endTime: '08:40' };
    await Appointment.collection.dropIndex(index);
    const [, extra] = await Appointment.create([{ ...base, slotId: 'd1' }, { ...base, slotId: 'd2' }]);
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});

    await runStartupMigrations();
    expect(await names()).toContain('slotId_active_unique');
    expect(await names()).not.toContain(index);
    expect(log.mock.calls.flat().join()).toContain(String(extra._id));
    log.mockRestore();

    await Appointment.updateOne({ _id: extra._id }, { status: 'cancelled' });
    await runStartupMigrations();
    expect(await names()).toContain(index);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('One person cannot see two doctors at the same time', () => {
  const OTHER = new mongoose.Types.ObjectId().toString();
  const date = () => daysFromToday(2);
  const slotAt = (doctorId, startTime, endTime) => addSlot({ doctorId, date: date(), startTime, endTime });
  const bookOther = (patient, slot, extra = {}) => book(patient, slot, date(), { doctorId: OTHER, ...extra });

  it('refuses an overlapping time and leaves that slot open', async () => {
    const patient = newId();
    await book(patient, slotAt(DOCTOR, '09:00', '09:40'), date());
    const slot = slotAt(OTHER, '09:20', '10:00');
    const res = await bookOther(patient, slot);
    expect(res.statusCode).toBe(409);
    expect(res.body.message).toMatch(/another appointment at that time \(09:00-09:40\)/);
    expect(state.slots.get(slot).status).toBe('available');
  });

  it('allows back-to-back visits, and another family member at the same time', async () => {
    const patient = newId();
    const child = addFamilyMember(patient, { fullName: 'Sara', relationship: 'daughter' });
    await book(patient, slotAt(DOCTOR, '09:00', '09:40'), date());
    expect((await bookOther(patient, slotAt(OTHER, '09:40', '10:20'))).statusCode).toBe(201);
    expect((await bookOther(patient, slotAt(OTHER, '09:00', '09:40'), { familyMemberId: child })).statusCode).toBe(201);
  });

  it('allows the time again once the first visit is cancelled', async () => {
    const patient = newId();
    const first = await book(patient, slotAt(DOCTOR, '09:00', '09:40'), date());
    await request(app).patch(`/api/appointments/${first.body.data._id}/cancel`).set('Authorization', tokenFor(patient, 'patient')).send({});
    expect((await bookOther(patient, slotAt(OTHER, '09:00', '09:40'))).statusCode).toBe(201);
  });

  it('simultaneous requests never leave two visits, and every refused slot is given back', async () => {
    for (let i = 0; i < 10; i += 1) {
      const patient = newId();
      const slots = [slotAt(DOCTOR, '09:00', '09:40'), slotAt(OTHER, '09:00', '09:40')];
      await Promise.all([book(patient, slots[0], date()), bookOther(patient, slots[1])]);
      const kept = await Appointment.find({ patientId: patient }).lean();
      expect(kept.length).toBeLessThanOrEqual(1);
      expect(slots.filter((id) => state.slots.get(id).status === 'booked')).toEqual(kept.map((a) => a.slotId));
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('Cancelling and completing safely', () => {
  const act = (id, action, userId, role, body = {}) =>
    request(app).patch(`/api/appointments/${id}/${action}`).set('Authorization', tokenFor(userId, role)).send(body);
  const booking = async () => {
    const date = daysFromToday(2);
    const patient = newId();
    const slot = addSlot({ doctorId: DOCTOR, date, startTime: '09:00', endTime: '09:40' });
    return { patient, slot, id: (await book(patient, slot, date)).body.data._id };
  };

  it.each(['patient', 'receptionist'])('%s: the appointment is already cancelled when its slot is freed', async (role) => {
    const { patient, id } = await booking();
    let statusAtRelease;
    const realPatch = fakeAxios.patch.getMockImplementation();
    fakeAxios.patch.mockImplementationOnce(async (...args) => {
      statusAtRelease = (await Appointment.findById(id)).status;
      return realPatch(...args);
    });
    const res = await act(id, 'cancel', role === 'patient' ? patient : newId(), role, { cancelReason: 'Sick' });
    expect(res.statusCode).toBe(200);
    expect(res.body.data).toMatchObject({ status: 'cancelled', cancelReason: 'Sick' });
    expect(statusAtRelease).toBe('cancelled');
  });

  it('two simultaneous cancellations: one succeeds, the other is told it is already cancelled', async () => {
    const { patient, id } = await booking();
    const results = await Promise.all([1, 2].map(() => act(id, 'cancel', patient, 'patient')));
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 400]);
  });

  it('completing a visit that was cancelled a moment earlier does not bring it back', async () => {
    const { id } = await booking();
    await Appointment.updateOne({ _id: id }, { date: clinicDate() }); // only today's visit can be completed
    const stale = await Appointment.findById(id);
    await Appointment.updateOne({ _id: id }, { status: 'cancelled' });
    jest.spyOn(Appointment, 'findOne').mockImplementationOnce(async () => stale);
    expect((await act(id, 'complete', DOCTOR, 'doctor')).statusCode).toBe(409);
    expect((await Appointment.findById(id)).status).toBe('cancelled');
  });
});

describe('GET /internal/active-slots', () => {
  it('lists slots held by active appointments, for internal services only', async () => {
    const base = { doctorId: DOCTOR, cardNumber: 'C', startTime: '09:00', endTime: 'x' };
    const [held] = await Appointment.create([
      { ...base, patientId: newId(), date: daysFromToday(1), slotId: 'held' },
      { ...base, patientId: newId(), date: daysFromToday(1), slotId: 'freed', status: 'cancelled' },
      { ...base, patientId: newId(), date: daysFromToday(-1), slotId: 'past' }
    ]);
    const url = '/api/appointments/internal/active-slots';
    const get = (query) => request(app).get(url + query).set('x-internal-service-secret', INTERNAL);
    expect((await get(`?from=${clinicDate()}`)).body.data).toEqual([{ slotId: 'held', appointmentId: String(held._id) }]);
    expect((await get('')).statusCode).toBe(400);
    expect((await request(app).get(url).set('Authorization', tokenFor(newId(), 'admin'))).statusCode).toBe(403);
  });
});

describe('GET /api/appointments/stats', () => {
  it('counts visits per doctor in the date range, for admins only', async () => {
    const visit = (i, date, status) => Appointment.create({
      doctorId: DOCTOR, patientId: newId(), cardNumber: `CLN-2026-0000${i}`, slotId: `s${i}`, date, startTime: '09:00', endTime: '09:40', status
    });
    await visit(1, '2026-01-10', 'completed');
    await visit(2, '2026-01-31', 'completed');
    await visit(3, '2026-01-11', 'cancelled');
    await visit(4, '2026-02-01', 'completed'); // outside the range
    const get = (role, query) => request(app).get(`/api/appointments/stats${query}`).set('Authorization', tokenFor(newId(), role));

    const res = await get('admin', '?from=2026-01-10&to=2026-01-31');
    expect(res.body.data).toEqual([{ doctorId: DOCTOR, completed: 2, scheduled: 0, cancelled: 1 }]);
    expect((await get('receptionist', '?from=2026-01-10&to=2026-01-31')).statusCode).toBe(403);
    expect((await get('admin', '?from=bad')).statusCode).toBe(400);
  });
});
