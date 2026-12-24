import express from 'express';
import request from 'supertest';
import { jest } from '@jest/globals';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

// user-service and appointment-service are not running: every call to them succeeds
const ok = async () => ({ status: 200, data: { success: true, cancelledCount: 0 } });
jest.unstable_mockModule('axios', () => ({ default: { get: jest.fn(ok), post: jest.fn(ok), patch: jest.fn(ok) } }));

process.env.JWT_SECRET = 'test-secret';
process.env.INTERNAL_SERVICE_SECRET = 'internal';
delete process.env.JWT_ACCESS_SECRET;
delete process.env.REDIS_URL;

const EVERY_DAY = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const ADMIN_ID = new mongoose.Types.ObjectId().toString();
const token = (role, userId = ADMIN_ID) => `Bearer ${jwt.sign({ userId, role }, 'test-secret')}`;

let mongo, app, Doctor, Slot, Holiday, allocateSlotWindow, clinicDate;
const day = (n) => clinicDate(new Date(Date.now() + n * 86400000));
const admin = (method, url) => request(app)[method](`/api/clinics${url}`).set('Authorization', token('admin'));
const internal = (method, url) => request(app)[method](`/api/clinics${url}`).set('x-internal-service-secret', 'internal');
const setStatus = (slot, body) => internal('patch', `/slots/${slot._id}/status`).send(body);

let license = 0;
const addDoctor = (extra = {}) => Doctor.create({
  _id: new mongoose.Types.ObjectId().toString(), specialization: 'GP', licenseNumber: `L${++license}`,
  availableDays: EVERY_DAY, startTime: '08:00', endTime: '12:00', ...extra // 6 slots a day
});
const openDates = async (doctor) => (await Slot.distinct('date', { doctorId: doctor._id, status: 'available' })).sort();
const next7Days = () => Array.from({ length: 7 }, (_, i) => day(i));

beforeAll(async () => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  const { default: routes } = await import('../routes/clinic.routes.js');
  Doctor = (await import('../models/doctor.model.js')).default;
  Slot = (await import('../models/slot.model.js')).default;
  Holiday = (await import('../models/holiday.model.js')).default;
  ({ allocateSlotWindow } = await import('../cron/slotCron.js'));
  ({ clinicDate } = await import('../utils/clinicTime.js'));
  app = express().use(express.json()).use('/api/clinics', routes);
  await Promise.all([Doctor.init(), Slot.init(), Holiday.init()]);
});
afterEach(() => Promise.all([Doctor.deleteMany({}), Slot.deleteMany({}), Holiday.deleteMany({})]));
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });

describe('Bookable days', () => {
  it('opens all 7 days shown to patients, and running again adds no duplicates', async () => {
    const doctor = await addDoctor();
    await allocateSlotWindow();
    await allocateSlotWindow();
    expect(await openDates(doctor)).toEqual(next7Days());
    expect(await Slot.countDocuments()).toBe(42);
  });

  it('a new doctor is bookable immediately', async () => {
    const userId = new mongoose.Types.ObjectId().toString();
    const res = await admin('post', '/createDoctorProfile').send({
      userId, specialization: 'GP', licenseNumber: 'NEW', availableDays: EVERY_DAY, startTime: '08:00', endTime: '12:00'
    });
    expect(res.statusCode).toBe(201);
    expect(await openDates({ _id: userId })).toEqual(next7Days());
  });

  it('holidays close a day, removing them reopens it, and the public list hides the admin id', async () => {
    const doctor = await addDoctor();
    await allocateSlotWindow();
    const created = await admin('post', '/holidays').send({ date: day(3), name: 'Closed' });
    expect(await openDates(doctor)).not.toContain(day(3));

    const list = await request(app).get('/api/clinics/holidays');
    expect(list.body.data).toHaveLength(1);
    expect(JSON.stringify(list.body)).not.toContain(ADMIN_ID);

    await admin('delete', `/holidays/${created.body.data._id}`);
    expect(await openDates(doctor)).toContain(day(3));
  });

  it('removing an approved leave reopens those days', async () => {
    const doctor = await addDoctor();
    await allocateSlotWindow();
    const leave = await admin('post', `/doctors/${doctor._id}/leaves`).send({ startDate: day(2), endDate: day(4) });
    expect(await openDates(doctor)).toEqual([day(0), day(1), day(5), day(6)]);
    await admin('delete', `/doctors/${doctor._id}/leaves/${leave.body.data.leave._id}`);
    expect(await openDates(doctor)).toEqual(next7Days());
  });

  it("a doctor's profile includes the break, so editing hours does not overwrite it", async () => {
    const doctor = await addDoctor({ breakStart: '10:00', breakEnd: '10:40' });
    const res = await request(app).get(`/api/clinics/getAllDoctors/${doctor._id}`);
    expect(res.body.data).toMatchObject({ breakStart: '10:00', breakEnd: '10:40' });
  });

  it('changing hours rebuilds open slots but keeps booked ones, without overlaps', async () => {
    const doctor = await addDoctor();
    await allocateSlotWindow();
    const booked = await Slot.findOne({ date: day(2), startTime: '08:40' });
    await setStatus(booked, { status: 'booked', appointmentId: 'A' });

    await admin('patch', `/admin/updateDoctorProfile/${doctor._id}`).send({ startTime: '08:20', endTime: '11:00' });

    const slots = await Slot.find({ date: day(2) }).sort({ startTime: 1 }).lean();
    expect(slots.map((s) => [s.startTime, s.status])).toEqual([['08:40', 'booked'], ['09:40', 'available'], ['10:20', 'available']]);
    expect((await Slot.find({ date: day(3) }).sort({ startTime: 1 })).map((s) => s.startTime)).toEqual(['08:20', '09:00', '09:40', '10:20']);
  });
});

describe('Deactivating and reactivating a doctor', () => {
  const toggle = (doctor, isActive) => admin('patch', `/admin/toggleDoctorStatus/${doctor._id}`).send({ isActive });

  it('closes upcoming slots, then opens them all again, including previously booked times', async () => {
    const doctor = await addDoctor();
    await allocateSlotWindow();
    await setStatus(await Slot.findOne({ date: day(2) }), { status: 'booked', appointmentId: 'A' });

    expect((await toggle(doctor, false)).statusCode).toBe(200);
    expect(await Slot.countDocuments({ date: { $gt: day(0) } })).toBe(0);

    expect((await toggle(doctor, true)).statusCode).toBe(200);
    expect(await Slot.countDocuments({ status: 'available' })).toBe(42);
  });

  it("recovers doctors whose slots were marked 'cancelled' by the old version", async () => {
    const doctor = await addDoctor();
    await allocateSlotWindow();
    await Slot.updateMany({}, { $set: { status: 'cancelled' } });
    await toggle(doctor, true);
    expect(await Slot.countDocuments({ status: 'available' })).toBe(42);
  });
});

describe('Slot locking', () => {
  let slot;
  const reload = () => Slot.findById(slot._id);
  beforeEach(async () => {
    const doctor = await addDoctor();
    slot = await Slot.create({ doctorId: doctor._id, date: day(1), startTime: '08:00', endTime: '08:40' });
  });

  it('exactly one of many simultaneous bookings wins', async () => {
    const results = await Promise.all(Array.from({ length: 10 }, (_, i) => setStatus(slot, { status: 'booked', appointmentId: `A${i}` })));
    const winners = results.map((r, i) => [r.statusCode, i]).filter(([code]) => code === 200);
    expect(winners).toHaveLength(1);
    expect(results.filter((r) => r.statusCode === 409)).toHaveLength(9);
    expect((await reload()).appointmentId).toBe(`A${winners[0][1]}`);
  });

  it('retrying the same booking succeeds', async () => {
    await setStatus(slot, { status: 'booked', appointmentId: 'A' });
    expect((await setStatus(slot, { status: 'booked', appointmentId: 'A' })).statusCode).toBe(200);
  });

  it.each(['blocked', 'expired'])('a %s slot cannot be booked', async (status) => {
    await Slot.updateOne({ _id: slot._id }, { status });
    expect((await setStatus(slot, { status: 'booked', appointmentId: 'A' })).statusCode).toBe(409);
    expect((await internal('post', '/bookslots').send({ slotId: slot._id, appointmentId: 'A' })).statusCode).toBe(400);
    expect((await reload()).status).toBe(status);
  });

  it('only the appointment holding a slot can release it', async () => {
    await setStatus(slot, { status: 'booked', appointmentId: 'A' });
    expect((await setStatus(slot, { status: 'available', appointmentId: 'B' })).statusCode).toBe(409);
    expect((await internal('post', `/releaseSlot/${slot._id}`).send({ appointmentId: 'B' })).statusCode).toBe(400);
    expect((await reload()).status).toBe('booked');
    expect((await setStatus(slot, { status: 'available', appointmentId: 'A' })).statusCode).toBe(200);
    expect((await setStatus(slot, { status: 'available', appointmentId: 'A' })).statusCode).toBe(200); // repeat is harmless
    expect(await reload()).toMatchObject({ status: 'available', appointmentId: null });
  });

  it('rejects query operators and missing ids as the appointment id', async () => {
    await setStatus(slot, { status: 'booked', appointmentId: 'A' });
    expect((await setStatus(slot, { status: 'booked', appointmentId: { $ne: null } })).statusCode).toBe(400);
    expect((await setStatus(slot, { status: 'booked' })).statusCode).toBe(400);
  });

  it('blocks an open slot, refuses a booked one, and unblocking never frees a booking', async () => {
    const body = { doctorId: slot.doctorId, date: slot.date, startTime: slot.startTime, endTime: slot.endTime };
    expect((await admin('post', '/blockSlots').send(body)).statusCode).toBe(200);
    expect((await reload()).status).toBe('blocked');
    expect((await admin('post', `/cancelBlockedSlot/${slot._id}`).send({})).statusCode).toBe(200);
    await setStatus(slot, { status: 'booked', appointmentId: 'A' });
    expect((await admin('post', '/blockSlots').send(body)).statusCode).toBe(409);
    expect((await admin('post', `/cancelBlockedSlot/${slot._id}`).send({})).statusCode).toBe(409);
    expect((await reload()).status).toBe('booked');
  });
});

describe('A freed slot on a closed day is not offered again', () => {
  let doctor, slot;
  const release = () => setStatus(slot, { status: 'available', appointmentId: 'A' });
  const addLeave = () => admin('post', `/doctors/${doctor._id}/leaves`).send({ startDate: day(2), endDate: day(2) });
  const closures = {
    holiday: () => admin('post', '/holidays').send({ date: day(2), name: 'Closed' }),
    leave: addLeave,
    'day off': () => Doctor.updateOne({ _id: doctor._id }, { availableDays: EVERY_DAY.filter((d) => d !== EVERY_DAY[(new Date(day(2)).getUTCDay() + 6) % 7]) }),
    'shorter hours': () => Doctor.updateOne({ _id: doctor._id }, { startTime: '10:00' }),
    'new break': () => Doctor.updateOne({ _id: doctor._id }, { breakStart: '08:00', breakEnd: '09:00' })
  };
  beforeEach(async () => {
    doctor = await addDoctor();
    await allocateSlotWindow();
    slot = await Slot.findOne({ date: day(2), startTime: '08:00' });
    await setStatus(slot, { status: 'booked', appointmentId: 'A' });
  });

  it.each(Object.keys(closures))('%s: cancelling removes the slot', async (name) => {
    await closures[name]();
    expect((await release()).statusCode).toBe(200);
    expect(await Slot.findById(slot._id)).toBeNull();
  });

  it('on a normal day the slot opens again', async () => {
    await release();
    expect((await Slot.findById(slot._id)).status).toBe('available');
  });

  it('the slot comes back when the holiday is removed', async () => {
    const holiday = await closures.holiday();
    await release();
    await admin('delete', `/holidays/${holiday.body.data._id}`);
    expect(await Slot.countDocuments({ date: day(2), status: 'available' })).toBe(6);
  });

  it('unblocking on a holiday does not open the slot', async () => {
    await Slot.updateOne({ _id: slot._id }, { status: 'blocked', appointmentId: null });
    await closures.holiday();
    expect((await admin('post', `/cancelBlockedSlot/${slot._id}`).send({})).statusCode).toBe(200);
    expect(await Slot.findById(slot._id)).toBeNull();
  });

  it.each(['holiday', 'leave'])('%s: slots reopened by the old version are cleaned up', async (name) => {
    await closures[name]();
    await Slot.updateOne({ _id: slot._id }, { status: 'available', appointmentId: null });
    await allocateSlotWindow();
    expect(await Slot.countDocuments({ date: day(2) })).toBe(0);
  });
});

describe('Slot repair', () => {
  let repairSlots, axios, doctor;
  const HOUR = 3600000;
  const addSlot = (startTime, fields = {}, changedAgo = HOUR) => Slot.create(
    [{ doctorId: doctor._id, date: day(1), startTime, endTime: '12:00', updatedAt: new Date(Date.now() - changedAgo), ...fields }],
    { timestamps: false }
  ).then(([slot]) => slot);
  const booked = (appointmentId) => ({ status: 'booked', appointmentId });
  const holds = (...pairs) => axios.get.mockImplementationOnce(async () => ({
    status: 200, data: { success: true, data: pairs.map(([slot, appointmentId]) => ({ slotId: String(slot._id), appointmentId })) }
  }));
  const reload = (slot) => Slot.findById(slot._id).lean();

  beforeAll(async () => {
    axios = (await import('axios')).default;
    ({ repairSlots } = await import('../cron/slotRepair.js'));
  });
  beforeEach(async () => { doctor = await addDoctor(); });

  it('frees slots nobody holds, re-books held ones, and leaves correct ones alone', async () => {
    const orphan = await addSlot('08:00', booked('gone'));
    const lost = await addSlot('08:40');
    const wrongTag = await addSlot('09:20', booked('gone'));
    const correct = await addSlot('10:00', booked('C'));
    const open = await addSlot('10:40');
    const blocked = await addSlot('11:20', { status: 'blocked' });
    holds([lost, 'A'], [wrongTag, 'B'], [correct, 'C']);

    expect(await repairSlots()).toEqual({ freed: 1, booked: 2 });
    expect(await reload(orphan)).toMatchObject({ status: 'available', appointmentId: null });
    expect(await reload(lost)).toMatchObject(booked('A'));
    expect(await reload(wrongTag)).toMatchObject(booked('B'));
    expect(await reload(correct)).toMatchObject(booked('C'));
    expect((await reload(open)).status).toBe('available');
    expect((await reload(blocked)).status).toBe('blocked');
  });

  it('does not reopen an orphaned slot on a holiday', async () => {
    const orphan = await addSlot('08:00', booked('gone'));
    await Holiday.create({ date: day(1), name: 'Closed' });
    holds();
    expect(await repairSlots()).toEqual({ freed: 1, booked: 0 });
    expect(await reload(orphan)).toBeNull();
  });

  it('leaves a booking in progress and past slots alone', async () => {
    const inProgress = await addSlot('08:00', booked('new'), 1000);
    const past = await addSlot('08:00', { ...booked('old'), date: day(-1) });
    holds();
    expect(await repairSlots()).toEqual({ freed: 0, booked: 0 });
    expect((await reload(inProgress)).status).toBe('booked');
    expect((await reload(past)).status).toBe('booked');
  });

  it('does not overwrite a slot that changed while the job was running', async () => {
    const slot = await addSlot('08:00');
    axios.get.mockImplementationOnce(async () => {
      await setStatus(slot, booked('B')); // someone books it after the job read it
      return { data: { success: true, data: [{ slotId: String(slot._id), appointmentId: 'A' }] } };
    });
    await repairSlots();
    expect(await reload(slot)).toMatchObject(booked('B'));
  });

  it('changes nothing when appointment-service fails or answers unexpectedly', async () => {
    const slot = await addSlot('08:00', booked('A'));
    axios.get.mockImplementationOnce(async () => { throw new Error('down'); });
    await expect(repairSlots()).rejects.toThrow('down');
    axios.get.mockImplementationOnce(async () => ({ data: '<html>waking up</html>' }));
    await expect(repairSlots()).rejects.toThrow('unexpected answer');
    expect((await reload(slot)).status).toBe('booked');
  });
});

it('slot stats count booked vs offered per doctor, for admins only', async () => {
  const doctor = await addDoctor();
  await allocateSlotWindow();
  await setStatus(await Slot.findOne({ date: day(1) }), { status: 'booked', appointmentId: 'A' });
  const url = `/admin/slot-stats?from=${day(1)}&to=${day(1)}`;
  expect((await admin('get', url)).body.data).toEqual([{ doctorId: doctor._id, offered: 6, booked: 1 }]);
  expect((await request(app).get(`/api/clinics${url}`).set('Authorization', token('doctor'))).statusCode).toBe(403);
  expect((await admin('get', '/admin/slot-stats')).statusCode).toBe(400);
});

describe('Clinic logo', () => {
  it('stays when it is not sent, and is removed when sent empty', async () => {
    const save = async (body) => (await admin('put', '/updateClinicProfile').send(body)).body.data.media;
    await admin('post', '/').send({ name: 'Selam', phoneNumber: '+251911223344' });
    await save({ logo: 'https://img.example.com/logo.png', coverImage: 'https://img.example.com/cover.png' });
    expect((await save({ name: 'Selam' })).logo).toBe('https://img.example.com/logo.png');
    expect(await save({ logo: '' })).toMatchObject({ logo: '', coverImage: 'https://img.example.com/cover.png' });
  });
});
