// Tells the owner when someone books a call (email and WhatsApp) or sends the form (email). A failed alert never stops the visitor: everything is saved in the dashboard first.
import { mail, whatsapp } from '#platform';
import { SITE_URL } from './config.js';

const line = t => String(t || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 300);
async function tell(subject, rows, contact) {
  const text = [...rows.filter(r => r[1]).map(([k, v]) => `${k}: ${v}`), '', `Open your dashboard: ${SITE_URL}/admin`].join('\n');
  try { await Promise.race([mail({ subject: line(subject).slice(0, 150), text, replyTo: /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[a-z]{2,}$/i.test(contact) ? contact : '' }), new Promise(r => setTimeout(r, 4000).unref?.())]); }
  catch (e) { console.error('The email alert was not sent:', e.code || e.message); }
}
export function callBooked(c, s) {
  const start = new Date(c.starts), end = new Date(+start + s.minutes * 60e3), show = zone => { try { return new Intl.DateTimeFormat('en-GB', { timeZone: zone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true }).format(start); } catch { return ''; } };
  const stamp = d => d.toISOString().replace(/[-:]|\.\d+/g, ''), mine = show(s.timezone);
  const calendar = 'https://calendar.google.com/calendar/render?' + new URLSearchParams({ action: 'TEMPLATE', text: `Call with ${line(c.name)}`, dates: `${stamp(start)}/${stamp(end)}`, details: `Contact: ${line(c.contact)}` });
  const phone = whatsapp([line(c.name), mine, line(c.contact)]).catch(e => console.error('The WhatsApp alert was not sent:', e.code || e.name));
  return Promise.all([phone, tell(`New call booked: ${c.name}, ${mine}`, [['Name', line(c.name)], ['Contact', line(c.contact)], ['Your time', mine], ['Their time', c.visitor_zone && show(c.visitor_zone) && `${show(c.visitor_zone)} (${line(c.visitor_zone)})`], ['Length', `${s.minutes} minutes`], ['Add it to Google Calendar', calendar]], c.contact)]);
}
export const messageSent = e => tell(`New message: ${e.name}${e.need ? ', ' + e.need : ''}`, [['Name', line(e.name)], ['Contact', line(e.contact)], ['Needs', line(e.need)], ['Budget', line(e.budget)], ['Needed by', line(e.due)], ['Footage', line(e.link)], ['Message', e.message], ['Reply by', e.channel === 'whatsapp' ? 'WhatsApp' : 'Email']], e.contact);
