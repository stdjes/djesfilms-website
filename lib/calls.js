import { db } from './db.js';
// Offset of a time zone at an instant, in ms.
const offset = (tz, t) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(t).map(x => [x.type, x.value])); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(t / 1000) * 1000; };
const toUtc = (tz, y, m, d, min) => { const g = Date.UTC(y, m, d, 0, min); let u = g - offset(tz, g); u = g - offset(tz, u); return u; };
export function openSlots(s, now = Date.now()) {
  const taken = new Set(db.prepare("SELECT starts FROM bookings WHERE status='booked' AND starts>?").all(new Date(now).toISOString()).map(r => r.starts));
  const local = new Date(now + offset(s.timezone, now)), out = [], len = s.minutes;
  for (let i = 0; i <= 35; i++) {
    const day = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + i));
    if (!s.days.includes(day.getUTCDay())) continue;
    for (let m = s.start_hour * 60; m + len <= s.end_hour * 60; m += len) {
      const t = toUtc(s.timezone, day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), m);
      const iso = new Date(t).toISOString();
      if (t > now + s.notice_hours * 3600e3 && !taken.has(iso)) out.push(iso);
    }
  }
  return out;
}
