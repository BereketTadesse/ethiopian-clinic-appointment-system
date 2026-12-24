// "Today" and "now" for the clinic are Addis Ababa time, whatever time zone the server runs in.
const CLINIC_TIME_ZONE = 'Africa/Addis_Ababa';

const dateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: CLINIC_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit'
});
const timeFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: CLINIC_TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});

/** 'YYYY-MM-DD' in Addis Ababa. */
export const clinicDate = (now = new Date()) => dateFormatter.format(now);

/** 'HH:MM' (24h) in Addis Ababa. */
export const clinicTime = (now = new Date()) => timeFormatter.format(now);
