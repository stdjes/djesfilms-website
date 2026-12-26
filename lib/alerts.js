// Tells the owner when someone books a call (email and WhatsApp) or sends the form (email).
// A failed alert never stops the visitor: everything is saved in the dashboard first.
import { mail, whatsapp } from '#platform';
import { SITE_URL, ADMIN_PATH } from './config.js';
import { emailPage, device } from './email.js';

const line = t => String(t || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 300);
const isMail = v => /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[a-z]{2,}$/i.test(v || '');
const first = n => line(n).split(' ')[0].slice(0, 24);
const show = (zone, o, d = new Date()) => { try { return new Intl.DateTimeFormat('en-GB', { timeZone: zone, ...o }).format(d); } catch { return ''; } };
const CLOCK = { hour: 'numeric', minute: '2-digit', hour12: true }, DAY = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' };
// WhatsApp only understands numbers that carry their country code.
const waLink = p => { const d = String(p || '').replace(/[^\d+]/g, '').replace(/^00/, '+'); return /^\+\d{8,15}$/.test(d) ? 'https://wa.me/' + d.slice(1) : ''; };
const reach = c => isMail(c) ? ['Email', c, 'mailto:' + c] : ['Phone', line(c), 'tel:' + String(c).replace(/[^\d+]/g, '')];

function sentFrom({ ip, agent, place = {} }, zone) {
  let country = ''; try { country = place.country && new Intl.DisplayNames(['en'], { type: 'region' }).of(place.country); } catch { country = place.country; }
  const z = place.timezone || zone;
  return ['Where it was sent from', [['Location', [...new Set([place.city, place.region, country].filter(Boolean))].join(', ')], ['Their local time', z && show(z, { ...CLOCK, timeZoneName: 'shortOffset' })], ['IP address', ip], ['Internet provider', place.provider], ['Device', device(agent)]], place.city || country ? 'Location comes from the internet connection, so it is approximate. A VPN can change it.' : ''];
}
// Replies would quote the client's location and the private dashboard address back to them, so there is no reply address: the buttons start a clean email.
async function tell(subject, page) {
  const html = emailPage({ site: SITE_URL, dashboard: SITE_URL + ADMIN_PATH, ...page }), when = page.when ? [page.when.day, page.when.time, page.when.theirs] : [];
  const text = [page.title, page.intro, ...when, '', ...page.actions.map(([k, v]) => `${k}: ${v}`), ...page.blocks.flatMap(([h, rows, note]) => ['', h, ...rows.filter(r => r[1]).map(([k, v]) => `${k}: ${v}`), note]), '', `Your dashboard: ${SITE_URL}${ADMIN_PATH}`].filter(x => x !== undefined).join('\n');
  try { await Promise.race([mail({ subject: line(subject).slice(0, 150), text, html }), new Promise(r => setTimeout(r, 4000).unref?.())]); }
  catch (e) { console.error('The email alert was not sent:', e.code || e.message); }
}
export function callBooked(c, s, from, call = {}) {
  const start = new Date(c.starts), end = new Date(+start + s.minutes * 60e3), zone = c.visitor_zone, name = first(c.name);
  const stamp = d => d.toISOString().replace(/[-:]|\.\d+/g, ''), day = show(s.timezone, DAY, start), time = show(s.timezone, CLOCK, start), theirDay = show(zone, DAY, start);
  const calendar = 'https://calendar.google.com/calendar/render?' + new URLSearchParams({ action: 'TEMPLATE', text: `Call with ${line(c.name)}`, dates: `${stamp(start)}/${stamp(end)}`, details: `Contact: ${line(c.contact)}` });
  const phone = whatsapp([line(c.name), `${day}, ${time}`, line(c.contact)]).catch(e => console.error('The WhatsApp alert was not sent:', e.code || e.name));
  return Promise.all([phone, tell(`Call booked: ${line(c.name)}, ${show(s.timezone, { weekday: 'short', day: 'numeric', month: 'short' }, start).replace(',', '')}, ${time}`, {
    title: `${line(c.name)} booked a call`, intro: call.failed ? 'Google did not create a call link this time, so send the client a link yourself.' : undefined,
    when: { day, time: `${time} to ${show(s.timezone, CLOCK, end)}, your time`, theirs: theirDay && zone !== s.timezone ? `${show(zone, CLOCK, start)}${theirDay === day ? '' : ' on ' + theirDay} for ${name} (${line(zone)})` : '' },
    actions: [call.link ? ['Join the call', call.link, 'google'] : ['Add to Google Calendar', calendar, 'google'], [`Email ${name}`, 'mailto:' + c.contact]],
    blocks: [['About the client', [['Name', line(c.name)], reach(c.contact)]], sentFrom(from, zone)],
  })]);
}
export function messageSent(e, from) {
  const name = first(e.name), wa = waLink(isMail(e.contact) ? '' : e.contact), due = e.due && show('UTC', { day: 'numeric', month: 'long', year: 'numeric' }, new Date(e.due));
  return tell(`Video request: ${line(e.name)}${e.need ? ', ' + e.need : ''}`, {
    title: `New video request from ${line(e.name)}`, intro: e.message || undefined,
    actions: [isMail(e.contact) && [`Email ${name}`, 'mailto:' + e.contact], wa && [`WhatsApp ${name}`, wa, 'whatsapp'], e.link && ['Open the footage', e.link]].filter(Boolean),
    blocks: [['About the client', [reach(e.contact), ['Needs', e.need], ['Budget', e.budget], ['Needed by', due], ['Prefers', e.channel === 'whatsapp' ? 'WhatsApp' : 'Email or phone']]], sentFrom(from)],
  });
}
