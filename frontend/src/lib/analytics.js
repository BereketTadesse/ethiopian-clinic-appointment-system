import API, { appointmentApi, clinicApi } from './api';
import { clinicDateFromToday, clinicToday } from './time';

const DAYS_BACK = { today: 0, week: 6, month: 29 };

export const EMPTY_STATS = {
  totalUsers: 0,
  gender: { male: 0, female: 0, other: 0 },
  age: { children: 0, adults: 0, seniors: 0, unknown: 0 },
  totalDoctors: 0,
  activeDoctors: 0,
  patientsTreated: 0,
  doctors: []
};

/**
 * Admin analytics for the last 1, 7 or 30 days (Addis Ababa dates, including today).
 * Each service reports on the data it owns; they are joined here by doctor id.
 * Rejects if any part is unavailable, so the page never shows partial numbers as if complete.
 */
export const loadStats = async (timeframe) => {
  const params = { from: clinicDateFromToday(-DAYS_BACK[timeframe]), to: clinicToday() };
  const [patients, visits, slots, roster] = (await Promise.all([
    API.get('/users/admin/stats', { params }),
    appointmentApi.get('/appointments/stats', { params }),
    clinicApi.get('/admin/slot-stats', { params }),
    clinicApi.get('/getAllDoctors', { params: { all: 'true' } })
  ])).map((res) => res.data.data);

  const visitsByDoctor = new Map(visits.map((v) => [v.doctorId, v]));
  const slotsByDoctor = new Map(slots.map((s) => [s.doctorId, s]));

  return {
    totalUsers: patients.total,
    gender: patients.gender,
    age: patients.age,
    totalDoctors: roster.length,
    activeDoctors: roster.filter((d) => d.isActive !== false).length,
    // Summed from visits, not the roster, so visits to since-removed doctors still count
    patientsTreated: visits.reduce((sum, v) => sum + v.completed, 0),
    doctors: roster
      .map((d) => ({
        id: d._id,
        name: d.accountDetails?.fullName || 'Name unavailable',
        specialty: d.specialization,
        completed: visitsByDoctor.get(d._id)?.completed || 0,
        offered: slotsByDoctor.get(d._id)?.offered || 0,
        booked: slotsByDoctor.get(d._id)?.booked || 0
      }))
      .sort((a, b) => b.completed - a.completed)
  };
};
