// Counts visits without cookies and without keeping who anyone is. A visitor is a code made
// from a random key that is thrown away and replaced every day, so it cannot be traced back.
import crypto from 'node:crypto';
import { db, all, setting, saveSettings } from './db.js';
import { recall, keep } from './temp.js';

db.exec(`CREATE TABLE IF NOT EXISTS hits (id INTEGER PRIMARY KEY, at TEXT NOT NULL, day TEXT NOT NULL, kind TEXT NOT NULL, page TEXT NOT NULL, item INTEGER, source TEXT NOT NULL DEFAULT '', country TEXT NOT NULL DEFAULT '', visitor TEXT NOT NULL DEFAULT '');
CREATE INDEX IF NOT EXISTS hits_day ON hits(day, kind);`);
const add = { run: (...v) => db.prepare('INSERT INTO hits(at,day,kind,page,item,source,country,visitor) VALUES(?,?,?,?,?,?,?,?)').run(...v) };
const dayOf = (t = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: setting().timezone || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t));
const back = (day, n) => { const d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
export const tidy = () => db.prepare('DELETE FROM hits WHERE day < ?').run(back(dayOf(), 400));
tidy();

let key = { day: '', salt: null, n: 0 };
const today = () => {
  const day = dayOf(); if (key.day === day) return key;
  let salt = recall('visitor-key ' + day); if (!salt) keep('visitor-key ' + day, salt = crypto.randomBytes(32).toString('base64'), Date.parse(back(day, -2) + 'T00:00:00Z'));
  return key = { day, salt: Buffer.from(salt, 'base64'), n: db.prepare('SELECT COUNT(*) n FROM hits WHERE day=?').get(day).n };
};
const KINDS = new Set(['view', 'play', 'cv', 'whatsapp', 'email']), ROBOT = /bot|crawl|spider|slurp|headless|preview|monitor|curl|wget|python|node/i;
const READERS = [['ChatGPT', /GPTBot|OAI-SearchBot|ChatGPT-User/i], ['Claude', /Claude(Bot|-User|-SearchBot)/i], ['Perplexity', /Perplexity/i], ['Google', /Googlebot|GoogleOther|Google-Extended/i], ['Bing and Copilot', /bingbot/i], ['Apple', /Applebot/i], ['Meta AI', /meta-external/i], ['DuckDuckGo', /DuckDuckBot|DuckAssistBot/i]];
const SITES = [['ChatGPT', /(^|\.)(chatgpt|openai)\.com$/], ['Claude', /(^|\.)claude\.ai$/], ['Perplexity', /(^|\.)perplexity\.ai$/], ['Gemini', /^gemini\.google\.com$/], ['Copilot', /^copilot\.(microsoft|cloud\.microsoft)(\.com)?$/], ['Email', /^(mail\.|outlook\.)/], ['LinkedIn', /(^|\.)(linkedin\.com|lnkd\.in|com\.linkedin\.android)$/], ['WhatsApp', /(^|\.)(whatsapp\.com|wa\.me|com\.whatsapp)$/], ['Instagram', /(^|\.)instagram\.com$/], ['Facebook', /(^|\.)(facebook\.com|fb\.me)$/], ['TikTok', /(^|\.)tiktok\.com$/], ['YouTube', /(^|\.)(youtube\.com|youtu\.be)$/], ['X', /(^|\.)(x|twitter)\.com$|^t\.co$/], ['Bing', /(^|\.)bing\.com$/], ['Google', /(^|\.)google\.[a-z.]{2,6}$/]];
const DIRECT = 'Opened the link directly';
function sourceOf(ref, tag, own) {
  let h = ''; if (typeof tag === 'string' && /^[a-z0-9.-]{3,60}$/i.test(tag)) h = tag.toLowerCase();
  if (!h) { if (typeof ref !== 'string' || !ref) return DIRECT; try { h = new URL(ref.slice(0, 500)).hostname.toLowerCase(); } catch { return DIRECT; } }
  if (h === own) return ''; // moved here from another page of this site
  return SITES.find(([, r]) => r.test(h))?.[0] || (/^[a-z0-9.-]{3,60}$/.test(h) ? h.replace(/^www\./, '') : DIRECT);
}
const known = p => p === '/' || p === '/portfolio' || (/^\/for\/[a-z0-9-]{1,40}$/.test(p) && !!db.prepare('SELECT 1 FROM jobs WHERE visible=1 AND slug=?').get(p.slice(5)));

// One visit, play or button press, told by the page itself. Anything odd is dropped without a word.
export function seen(b, { ip, agent, country, own }) {
  const page = typeof b.page === 'string' ? b.page.replace(/(.)\/$/, '$1') : '';
  if (!KINDS.has(b.kind) || !known(page) || !agent || ROBOT.test(agent)) return;
  const k = today(); if (k.n > 20000) return;
  const item = b.kind === 'play' ? b.item : null; if (b.kind === 'play' && !(Number.isSafeInteger(item) && db.prepare('SELECT 1 FROM projects WHERE visible=1 AND id=?').get(item))) return;
  const who = crypto.createHmac('sha256', k.salt).update(ip + '|' + agent).digest('base64url').slice(0, 16);
  add.run(new Date().toISOString(), k.day, b.kind, page, item, b.kind === 'view' ? sourceOf(b.ref, b.tag, own) : '', /^[A-Z]{2}$/.test(country || '') && country !== 'XX' ? country : '', who); k.n++;
}
// AI assistants and search engines never run the page, so the server notes when one reads it.
export function reader(agent, page) {
  const name = READERS.find(([, r]) => r.test(agent || ''))?.[0]; if (!name) return; const k = today(); if (k.n > 20000) return;
  add.run(new Date().toISOString(), k.day, 'reader', page, null, name, '', ''); k.n++;
}

const people = 'COUNT(DISTINCT day||visitor)';
function totals(from, to) {
  const q = w => db.prepare(`SELECT COUNT(*) n, ${people} p FROM hits WHERE day BETWEEN ? AND ? AND ${w}`).get(from, to);
  const made = t => db.prepare(`SELECT created FROM ${t}`).all().filter(r => { const d = dayOf(r.created); return d >= from && d <= to; }).length;
  const reach = { WhatsApp: q("kind='whatsapp'").p, Email: q("kind='email'").p, 'Booked calls': made('bookings'), 'Contact form': made('enquiries') };
  return { visitors: q("kind='view'").p, plays: q("kind='play'").n, cv: q("kind='cv'").p, contacts: Object.values(reach).reduce((a, b) => a + b, 0), reach };
}
export function stats(days) {
  const to = dayOf(), from = back(to, days - 1), start = db.prepare("SELECT MIN(day) d FROM hits WHERE kind='view'").get().d;
  const by = new Map(db.prepare(`SELECT day, ${people} n FROM hits WHERE kind='view' AND day BETWEEN ? AND ? GROUP BY day`).all(from, to).map(r => [r.day, r.n]));
  const top = (col, w, max, n = people) => { const r = db.prepare(`SELECT ${col} name, ${n} n FROM hits WHERE day BETWEEN ? AND ? AND ${w} GROUP BY ${col} ORDER BY n DESC, name`).all(from, to); return r.length <= max ? r : [...r.slice(0, max - 1), { name: 'Other', n: r.slice(max - 1).reduce((a, x) => a + x.n, 0) }]; };
  const shown = all('projects', 'WHERE visible=1'), pid = new Map(shown.map(p => [p.id, p])), now = totals(from, to);
  return {
    start, now, before: start && start <= back(from, days) ? totals(back(from, days), back(from, 1)) : null, series: Array.from({ length: days }, (_, i) => { const d = back(to, days - 1 - i); return { d, n: by.get(d) || 0 }; }),
    videos: db.prepare("SELECT item, COUNT(*) n FROM hits WHERE kind='play' AND day BETWEEN ? AND ? GROUP BY item ORDER BY n DESC, item LIMIT 12").all(from, to).filter(r => pid.has(r.item)).slice(0, 6).map(r => { const p = pid.get(r.item); return { name: p.name || p.title, poster: p.poster, n: r.n }; }),
    sources: top('source', "kind='view' AND source<>''", 7), countries: top('country', "kind='view' AND country<>''", 7), readers: top('source', "kind='reader'", 8, 'COUNT(*)'),
    jobs: all('jobs', 'WHERE visible=1').map(j => { const p = '/for/' + j.slug, q = (k, n) => db.prepare(`SELECT ${n} n FROM hits WHERE page=? AND kind=? AND day BETWEEN ? AND ?`).get(p, k, from, to).n; return { title: j.title, slug: j.slug, visitors: q('view', people), plays: q('play', 'COUNT(*)'), cv: q('cv', people), last: db.prepare("SELECT MAX(at) t FROM hits WHERE page=? AND kind='view'").get(p).t }; }),
    site: { videos: shown.length, brands: new Set(shown.filter(p => !p.spec).map(p => p.brand).filter(Boolean)).size, reviews: all('testimonials', 'WHERE visible=1').filter(q => q.quote).length, jobs: all('jobs', 'WHERE visible=1').length },
    categories: all('categories', 'WHERE visible=1').map(c => ({ name: c.name, n: shown.filter(p => p.category_id === c.id).length })).sort((a, b) => b.n - a.n),
  };
}

// The bell. News comes from what is already stored; only which ones were read is kept.
const code = t => crypto.createHash('sha256').update(t).digest('hex').slice(0, 12), many = (n, a, b) => n === 1 ? a : `${n} ${b}`;
export function notes(todo) {
  const read = new Set(setting().notes_read || []), since = back(dayOf(), 14), o = [], zone = setting().timezone || 'UTC';
  for (const e of db.prepare('SELECT * FROM enquiries ORDER BY id DESC LIMIT 60').all()) if (dayOf(e.created) >= since || e.status === 'new') o.push({ id: 'e' + e.id, icon: 'mail', title: `New video request from ${e.name || 'a visitor'}`, text: (e.message || e.need || '').slice(0, 90), at: e.created, go: 'enquiries' });
  for (const b of db.prepare("SELECT * FROM bookings WHERE status='booked' ORDER BY id DESC LIMIT 60").all()) if (dayOf(b.created) >= since || b.starts > new Date().toISOString()) o.push({ id: 'b' + b.id, icon: 'call', title: `Call booked with ${b.name || 'a visitor'}`, text: new Date(b.starts).toLocaleString('en-GB', { timeZone: zone, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }), at: b.created, go: 'bookings' });
  const jobs = new Map(all('jobs').map(j => ['/for/' + j.slug, j.title]));
  for (const r of db.prepare(`SELECT page, day, MAX(at) at, ${people} n FROM hits WHERE kind='view' AND page LIKE '/for/%' AND day>=? GROUP BY page, day`).all(since)) if (jobs.has(r.page)) o.push({ id: `j${r.day}${r.page.slice(5)}`, icon: 'page', title: `Someone opened your job page`, text: `${jobs.get(r.page)}, ${many(r.n, '1 visitor', 'visitors')}`, at: r.at, go: 'home' });
  for (const r of db.prepare(`SELECT day, MAX(at) at, ${people} n FROM hits WHERE kind='cv' AND day>=? GROUP BY day`).all(since)) o.push({ id: 'c' + r.day, icon: 'page', title: many(r.n, 'Your CV was downloaded', 'people downloaded your CV'), text: '', at: r.at, go: 'home' });
  o.sort((a, b) => a.at < b.at ? 1 : -1);
  return [...o.slice(0, 40), ...todo.map(c => ({ id: 't' + code(c.text), icon: 'todo', title: c.text, text: 'Reminder', at: '', go: c.go }))].map(n => ({ ...n, fresh: !read.has(n.id) }));
}
export function readNotes(ids, todo) {
  const now = new Set(notes(todo).map(n => n.id)); // forgets the ones that are gone
  saveSettings({ notes_read: [...new Set([...(setting().notes_read || []), ...ids])].filter(i => now.has(i)) });
}
