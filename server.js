import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { PORT, HOST, HTTPS, SITE_URL, TRUST_PROXY, UPLOADS, ROOT, ALLOWED_HOSTS, ALLOWED_ORIGINS } from './lib/config.js';
import { db, all, exists, insert, update, setting, saveSettings, tx, audit, backup } from './lib/db.js';
import { COLLECTIONS, SETTINGS } from './lib/schema.js';
import { record, field, Invalid } from './lib/validate.js';
import { FRAME_HOSTS } from './lib/embed.js';
import { qr } from './lib/qr.js';
import * as auth from './lib/auth.js';
import { openSlots } from './lib/calls.js';
import { page, portfolio, jobPage, theme } from './lib/render.js';
import { seen, reader, stats, notes, readNotes, tidy } from './lib/stats.js';
import { sitemap, robots, llms, openJobs, launch } from './lib/seo.js';

class Halt extends Error { constructor(status, message) { super(message); this.status = status; } }

// ------------------------------------------------------------------ headers
const CSP = [
  "default-src 'none'", "script-src 'self'", "style-src 'self'", "img-src 'self' blob:", "media-src 'self' blob:", "font-src 'self'",
  "connect-src 'self'", `frame-src ${FRAME_HOSTS}`, "form-action 'self'", "base-uri 'none'", "frame-ancestors 'none'", "manifest-src 'self'",
  "require-trusted-types-for 'script'", ...(HTTPS ? ['upgrade-insecure-requests'] : []),
].join('; ');
function harden(res) {
  const h = {
    'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin', 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Resource-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()',
  };
  if (HTTPS) h['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains';
  for (const [k, v] of Object.entries(h)) res.setHeader(k, v);
}

// -------------------------------------------------------------- rate limits
const buckets = new Map();
function limit(key, max, ms) {
  const now = Date.now(); let b = buckets.get(key);
  if (!b || b.until < now) buckets.set(key, b = { n: 0, until: now + ms });
  if (++b.n > max) throw new Halt(429, 'Too many tries. Wait a few minutes and try again.');
}
setInterval(() => { const n = Date.now(); for (const [k, b] of buckets) if (b.until < n) buckets.delete(k); }, 60e3).unref();
const ipOf = req => {
  if (TRUST_PROXY) { const f = String(req.headers['x-forwarded-for'] || '').split(',').pop().trim(); if (f) return f.slice(0, 64); }
  return req.socket.remoteAddress || '?';
};

// ------------------------------------------------------------------ helpers
const send = (res, status, body, type = 'text/plain; charset=utf-8', extra = {}) => { res.writeHead(status, { 'Content-Type': type, 'Content-Length': Buffer.byteLength(body), ...extra }); res.end(res.req.method === 'HEAD' ? undefined : body); };
const json = (res, status, o, extra) => send(res, status, JSON.stringify(o), 'application/json; charset=utf-8', { 'Cache-Control': 'no-store', ...extra });
async function readJson(req, max = 32 * 1024) {
  if (!/^application\/json\b/.test(req.headers['content-type'] || '')) throw new Halt(415, 'Send the form again.');
  const parts = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > max) throw new Halt(413, 'That is too long.'); parts.push(c); }
  try { const o = JSON.parse(Buffer.concat(parts)); if (!o || typeof o !== 'object' || Array.isArray(o)) throw 0; return o; } catch { throw new Halt(400, 'Send the form again.'); }
}
// Anything that changes data must come from our own pages.
function sameSite(req) {
  const o = req.headers.origin;
  if (!o || !ALLOWED_ORIGINS.has(o)) throw new Halt(403, 'Open the page again and retry.');
  if (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin') throw new Halt(403, 'Open the page again and retry.');
}

// ------------------------------------------------------------- static files
// Files are read once at start. A request can only ever match this list.
const TYPES = { '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ttf': 'font/ttf', '.html': 'text/html; charset=utf-8' };
const files = new Map();
for (const [dir, base] of [['public', '/'], ['admin', '/admin/']]) {
  for (const f of fs.readdirSync(path.join(ROOT, dir), { recursive: true, withFileTypes: true })) {
    const type = TYPES[path.extname(f.name)]; if (!f.isFile() || !type) continue;
    const full = path.join(f.parentPath, f.name), buf = fs.readFileSync(full);
    const gz = /\.(png)$/.test(f.name) ? null : zlib.gzipSync(buf);
    files.set(base + path.relative(path.join(ROOT, dir), full).split(path.sep).join('/'), { buf, gz, type, tag: '"' + crypto.createHash('sha256').update(buf).digest('base64url').slice(0, 20) + '"' });
  }
}
function sendFile(req, res, f, cache = 'no-cache') {
  const h = { 'Content-Type': f.type, ETag: f.tag, 'Cache-Control': cache, Vary: 'Accept-Encoding' };
  if (req.headers['if-none-match'] === f.tag) { res.writeHead(304, h); return res.end(); }
  const gz = f.gz && /\bgzip\b/.test(req.headers['accept-encoding'] || ''), b = gz ? f.gz : f.buf;
  res.writeHead(200, { ...h, 'Content-Length': b.length, ...(gz ? { 'Content-Encoding': 'gzip' } : {}) });
  res.end(req.method === 'HEAD' ? undefined : b);
}
const MEDIA = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', mp4: 'video/mp4', webm: 'video/webm', pdf: 'application/pdf' };
function sendMedia(req, res, name) {
  const m = name.match(/^[a-f0-9]{32}\.(jpg|png|webp|mp4|webm|pdf)$/); if (!m) throw new Halt(404, 'Not found.');
  const full = path.join(UPLOADS, name); let st; try { st = fs.statSync(full); } catch { throw new Halt(404, 'Not found.'); }
  const h = { 'Content-Type': MEDIA[m[1]], 'Cache-Control': 'public, max-age=31536000, immutable', 'Accept-Ranges': 'bytes' };
  if (m[1] === 'pdf') h['Content-Disposition'] = 'attachment'; // a PDF is only ever downloaded, never opened as part of the site
  let start = 0, end = st.size - 1, status = 200; const r = req.headers.range;
  if (r) {
    const x = r.match(/^bytes=(\d*)-(\d*)$/);
    if (x && (x[1] || x[2])) {
      if (x[1]) { start = +x[1]; if (x[2]) end = Math.min(end, +x[2]); } else start = Math.max(0, st.size - +x[2]);
      if (start > end || start >= st.size) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); return res.end(); }
      status = 206; h['Content-Range'] = `bytes ${start}-${end}/${st.size}`;
    }
  }
  res.writeHead(status, { ...h, 'Content-Length': end - start + 1 });
  if (req.method === 'HEAD') return res.end();
  pipeline(fs.createReadStream(full, { start, end }), res).catch(() => {});
}

// ------------------------------------------------------------------ uploads
// The type is decided by the first bytes of the file, never by its name.
const sniff = b => {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'png';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  if (b.toString('latin1', 4, 8) === 'ftyp') return b.toString('latin1', 8, 10) === 'qt' ? 'mov' : 'mp4';
  if (b.toString('latin1', 0, 5) === '%PDF-') return 'pdf';
  if (b.readUInt32BE(0) === 0x1a45dfa3) return 'webm';
  return null;
};
async function upload(req, kind) {
  const video = kind === 'video', pdf = kind === 'pdf', max = video ? 700 * 2 ** 20 : 15 * 2 ** 20;
  if (Number(req.headers['content-length'] || 0) > max) throw new Halt(413, video ? 'Keep videos under 700 MB.' : pdf ? 'Keep the PDF under 15 MB.' : 'Keep images under 15 MB.');
  const tmp = path.join(UPLOADS, crypto.randomBytes(16).toString('hex') + '.part'); let n = 0, ext, head = Buffer.alloc(0);
  const judge = () => {
    ext = head.length >= 12 ? sniff(head) : null;
    if (ext === 'mov') throw new Halt(400, 'This is a .mov file. Export it as an MP4 (H.264) and upload that.');
    if (!(video ? ['mp4', 'webm'] : pdf ? ['pdf'] : ['jpg', 'png', 'webp']).includes(ext)) throw new Halt(400, video ? 'Upload an MP4 or WebM video.' : pdf ? 'Upload a PDF.' : 'Upload a JPG, PNG or WebP image.');
  };
  const guard = new Transform({
    transform(c, _, cb) {
      try {
        n += c.length; if (n > max) throw new Halt(413, 'That file is too large.');
        if (!ext) { head = Buffer.concat([head, c.subarray(0, 64)]); if (head.length >= 12) judge(); }
        cb(null, c);
      } catch (e) { cb(e); }
    },
    flush(cb) { try { if (!ext) judge(); cb(); } catch (e) { cb(e); } },
  });
  try { await pipeline(req, guard, fs.createWriteStream(tmp, { mode: 0o600, flags: 'wx' })); } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
  const name = crypto.randomBytes(16).toString('hex') + '.' + ext;
  fs.renameSync(tmp, path.join(UPLOADS, name));
  return name;
}

// ------------------------------------------------------------- public forms
const T = (label, max, o = {}) => ({ type: 'text', label, max, ...o });
const contactField = { ...T('Email or phone', 160, { required: true }) };
const looksReachable = v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) || /^\+?[\d\s().-]{7,20}$/.test(v);
const ENQUIRY = { name: T('Your name', 80, { required: true }), contact: contactField, need: T('What do you need', 80), budget: T('Budget', 60), due: T('When do you need it', 10), link: { type: 'url', label: 'Link to your footage', max: 500 }, message: { type: 'area', label: 'Message', max: 1500 }, channel: { type: 'choice', label: 'Reply by', options: ['whatsapp', 'email'] } };
const CALL = { name: T('Your name', 80, { required: true }), contact: contactField, starts: T('Time', 30, { required: true }), visitor_zone: T('Time zone', 60) };

async function publicPost(req, res, url, ip) {
  sameSite(req);
  const body = await readJson(req);
  // "website" is hidden from people. Only bots fill it, and they get a polite nothing.
  const trap = body.website; delete body.website;
  if (url === '/api/enquiries') {
    limit('enq:' + ip, 6, 3600e3); limit('enq', 200, 3600e3);
    const e = record(ENQUIRY, body);
    if (!looksReachable(e.contact)) throw new Invalid('Email or phone: check it, so I can reply.');
    if (e.due && !/^\d{4}-\d\d-\d\d$/.test(e.due)) throw new Invalid('When do you need it: choose a date.');
    if (trap) return json(res, 200, { ok: true });
    insert('enquiries', { created: new Date().toISOString(), ...e });
    const s = setting(); let whatsapp = '';
    if (e.channel === 'whatsapp' && s.whatsapp) {
      const lines = [`Hi, I’m ${e.name}.`, e.need && `I need: ${e.need}`, e.budget && `Budget: ${e.budget}`, e.due && `Needed by: ${e.due}`, e.link && `Footage: ${e.link}`, e.message].filter(Boolean);
      whatsapp = `https://wa.me/${s.whatsapp.slice(1)}?text=${encodeURIComponent(lines.join('\n'))}`;
    }
    return json(res, 200, { ok: true, whatsapp });
  }
  if (url === '/api/calls') {
    limit('call:' + ip, 4, 3600e3); limit('call', 60, 3600e3);
    const s = setting(); if (!s.show_calls) throw new Halt(404, 'Not found.');
    const c = record(CALL, body);
    if (!looksReachable(c.contact)) throw new Invalid('Email or phone: check it, so I can confirm.');
    if (trap) return json(res, 200, { ok: true });
    if (!openSlots(s).includes(c.starts)) throw new Halt(409, 'That time was just taken. Choose another.');
    try { insert('bookings', { created: new Date().toISOString(), minutes: s.minutes, ...c }); } catch { throw new Halt(409, 'That time was just taken. Choose another.'); }
    return json(res, 200, { ok: true });
  }
  throw new Halt(404, 'Not found.');
}

// ---------------------------------------------------------------- dashboard
const inbox = { enquiries: ['new', 'replied', 'booked', 'closed'], bookings: ['booked', 'done', 'cancelled'] };
function checklist(s) {
  const o = [], add = (text, go) => o.push({ text, go });
  if (!s.whatsapp) add('Add your WhatsApp number, so the buttons work', 'contact');
  if (!s.email) add('Add your public email', 'contact');
  if (!s.intro_video) add('Record and upload your intro video', 'hero');
  if (s.show_packages && all('packages', 'WHERE visible=1 AND show_price=1').some(p => !p.price || /\$0+\b/.test(p.price))) add('Set real prices, or switch prices off', 'packages');
  if (all('testimonials', 'WHERE visible=1').some(t => t.name === 'Client name')) add('Replace the sample testimonials with real ones', 'testimonials');
  if (all('projects', "WHERE visible=1 AND video='' AND embed=''").length) add('Add a video to every project that has none', 'projects');
  const bare = all('projects', "WHERE visible=1 AND (COALESCE(year,'')='' OR COALESCE(edit,'')='')").length;
  if (s.show_portfolio && bare) add(`Add the year and what you did to ${bare} ${bare === 1 ? 'project' : 'projects'}, for the portfolio page`, 'projects');
  const samples = new Set(s.samples || []);
  if (all('compares').some(c => samples.has(c.before_video))) add(s.show_compare ? 'Replace the sample raw clips. They are not your own edits' : 'Add your own raw and finished clips, then switch Raw to finished back on', 'compares');
  if (!s.cv) add('Upload your CV', 'hero');
  if (all('brands', 'WHERE visible=1').some(b => samples.has(b.logo))) add('Replace the stand-in brand logos with the real ones', 'brands');
  if (!auth.admin()?.totp) add('Turn on two-step login', 'security');
  return o;
}
async function adminApi(req, res, url, ip) {
  const P = req.method, parts = url.slice('/api/admin/'.length).split('/');
  if (P !== 'GET') sameSite(req);
  if (parts[0] === 'state' && P === 'GET') {
    const s = auth.session(req);
    return json(res, 200, s ? { in: true, csrf: s.csrf, two: !!auth.admin().totp, codes: auth.codesLeft() } : { in: false, setup: !auth.admin() });
  }
  if (parts[0] === 'setup' && P === 'POST') {
    limit('login:' + ip, 8, 900e3);
    const b = await readJson(req);
    if (auth.admin() || !auth.checkSetupCode(b.code)) { audit(ip, 'setup refused'); throw new Halt(403, 'That setup code is not right.'); }
    const weak = auth.weakPassword(b.password); if (weak) throw new Halt(400, weak);
    await auth.setPassword(b.password); auth.setupCode(); audit(ip, 'password created');
    return json(res, 200, { ok: true }, { 'Set-Cookie': auth.cookie(auth.startSession(), auth.LIFE_S) });
  }
  if (parts[0] === 'login' && P === 'POST') {
    limit('login:' + ip, 8, 900e3); limit('login', 150, 900e3);
    const b = await readJson(req), good = await auth.checkPassword(b.password), a = auth.admin();
    if (!good) { audit(ip, 'login refused'); throw new Halt(401, 'That did not match. Check it and try again.'); }
    if (a.totp) {
      if (!b.code) return json(res, 200, { need_code: true });
      const by = auth.secondStep(b.code);
      if (!by) { audit(ip, 'login refused', 'two-step code'); throw new Halt(401, 'That code did not match. Use the newest one.'); }
      if (by === 'backup') audit(ip, 'backup code used', `${auth.codesLeft()} left`);
    }
    buckets.delete('login:' + ip); audit(ip, 'login');
    return json(res, 200, { ok: true }, { 'Set-Cookie': auth.cookie(auth.startSession(), auth.LIFE_S) });
  }

  // Everything below needs a live session, and changes also need its token.
  const s = auth.session(req);
  if (!s) throw new Halt(401, 'Log in again.');
  if (P !== 'GET' && !auth.csrfOk(s, req.headers['x-csrf'])) throw new Halt(403, 'Open the page again and retry.');
  const [a, b, c] = parts, id = Number(b);

  if (a === 'all' && P === 'GET') {
    const data = {}; for (const k of Object.keys(COLLECTIONS)) data[k] = all(k);
    return json(res, 200, { schema: COLLECTIONS, groups: SETTINGS, data, settings: setting(), enquiries: db.prepare('SELECT * FROM enquiries ORDER BY id DESC LIMIT 500').all(), bookings: db.prepare('SELECT * FROM bookings ORDER BY starts DESC LIMIT 500').all(), inbox, notes: notes(checklist(setting())), audit: db.prepare('SELECT at,ip,action,detail FROM audit ORDER BY id DESC LIMIT 40').all() });
  }
  if (a === 'stats' && P === 'GET' && ['7', '30', '90'].includes(b)) return json(res, 200, stats(Number(b)));
  if (a === 'notes' && P === 'GET') return json(res, 200, { notes: notes(checklist(setting())) });
  if (a === 'notes' && P === 'POST') {
    const { ids } = await readJson(req); if (!Array.isArray(ids) || ids.length > 100 || !ids.every(i => typeof i === 'string' && /^[a-z0-9-]{2,60}$/.test(i))) throw new Halt(400, 'Try again.');
    readNotes(ids, checklist(setting())); return json(res, 200, { ok: true });
  }
  if (a === 'logout' && P === 'POST') { auth.endSession(s.id); audit(ip, 'logout'); return json(res, 200, { ok: true }, { 'Set-Cookie': auth.cookie('', 0) }); }
  if (a === 'upload' && P === 'PUT' && ['image', 'video', 'pdf'].includes(b)) { const name = await upload(req, b); audit(ip, 'uploaded ' + b, name); return json(res, 200, { name }); }
  if (a === 'settings' && P === 'PUT' && Object.hasOwn(SETTINGS, b)) {
    const v = record(SETTINGS[b].fields, await readJson(req), { partial: true });
    if (b === 'calls') { const m = { ...setting(), ...v }; if (m.end_hour <= m.start_hour) throw new Invalid('Last hour: make it later than the first hour.'); }
    saveSettings(v); audit(ip, 'changed settings', SETTINGS[b].label); return json(res, 200, { ok: true });
  }
  if (a === 'password' && P === 'POST') {
    limit('pw:' + s.id, 8, 900e3);
    const d = await readJson(req); if (!await auth.checkPassword(d.current)) throw new Halt(400, 'Your current password did not match.');
    const weak = auth.weakPassword(d.password); if (weak) throw new Halt(400, weak);
    await auth.setPassword(d.password); auth.endOthers(s.id); audit(ip, 'password changed'); return json(res, 200, { ok: true });
  }
  if (a === 'two-step' && P === 'POST') {
    limit('pw:' + s.id, 12, 900e3);
    const d = await readJson(req);
    if (!await auth.checkPassword(d.password)) throw new Halt(400, 'Your password did not match.');
    if (b === 'start') { const secret = auth.newTotp(); pending.set(s.id, secret); const link = `otpauth://totp/djesfilms:admin?secret=${secret}&issuer=djesfilms`; return json(res, 200, { secret, link, qr: qr(link) }); }
    if (b === 'confirm') {
      if (auth.admin().totp) throw new Halt(400, 'Two-step login is already on.');
      const secret = pending.get(s.id), step = secret && auth.totpStep(secret, d.code); if (!step) throw new Halt(400, 'That code did not match. Use the newest one.');
      db.prepare('UPDATE admin SET totp=?, totp_last=? WHERE id=1').run(secret, step); pending.delete(s.id); auth.endOthers(s.id); audit(ip, 'two-step login on'); return json(res, 200, { ok: true, codes: auth.newBackupCodes() });
    }
    if (b === 'off') {
      if (!auth.admin().totp || !auth.secondStep(d.code)) throw new Halt(400, 'That code did not match. Use the newest one.');
      db.prepare("UPDATE admin SET totp=NULL, backup='[]' WHERE id=1").run(); audit(ip, 'two-step login off'); return json(res, 200, { ok: true });
    }
  }
  if (Object.hasOwn(inbox, a) && Number.isSafeInteger(id)) {
    if (P === 'PUT') {
      const { status } = await readJson(req); if (!inbox[a].includes(status)) throw new Halt(400, 'Choose a status from the list.');
      try { db.prepare(`UPDATE ${a} SET status=? WHERE id=?`).run(status, id); } catch { throw new Halt(409, 'Someone else has booked that time.'); }
      return json(res, 200, { ok: true });
    }
    if (P === 'DELETE') { db.prepare(`DELETE FROM ${a} WHERE id=?`).run(id); audit(ip, 'deleted from ' + a, id); return json(res, 200, { ok: true }); }
  }
  if (a === 'items' && Object.hasOwn(COLLECTIONS, b)) {
    const col = COLLECTIONS[b], n = Number(c);
    if (P === 'POST' && c === 'order') {
      const { ids } = await readJson(req); if (!Array.isArray(ids) || ids.length > 1000 || !ids.every(Number.isSafeInteger)) throw new Halt(400, 'Try moving it again.');
      tx(() => ids.forEach((x, i) => db.prepare(`UPDATE ${b} SET position=? WHERE id=?`).run(i, x))); return json(res, 200, { ok: true });
    }
    const free = v => { if (b === 'jobs' && v.slug && db.prepare('SELECT 1 FROM jobs WHERE slug=? AND id IS NOT ?').get(v.slug, Number.isSafeInteger(n) ? n : null)) throw new Halt(409, 'Page address: another job page already uses it.'); };
    if (P === 'POST' && c === undefined) {
      const v = record(col.fields, await readJson(req), { exists }); free(v);
      const top = b === 'projects' ? 'MIN(position)-1' : 'MAX(position)+1';
      v.position = db.prepare(`SELECT COALESCE(${top},0) p FROM ${b}`).get().p;
      if (b === 'projects') v.added = new Date().toISOString();
      const nid = insert(b, v); audit(ip, 'added ' + col.one, v[col.title]); return json(res, 200, { id: nid });
    }
    if (!Number.isSafeInteger(n) || !exists(b, n)) throw new Halt(404, 'That no longer exists.');
    if (P === 'PUT') { const v = record(col.fields, await readJson(req), { partial: true, exists }); free(v); update(b, n, v); audit(ip, 'changed ' + col.one, v[col.title] ?? n); return json(res, 200, { ok: true }); }
    if (P === 'DELETE') {
      if (b === 'categories' && db.prepare('SELECT 1 FROM projects WHERE category_id=?').get(n)) throw new Halt(409, 'Move its projects to another category first.');
      tx(() => {
        if (b === 'projects') { db.prepare('UPDATE categories SET lead_project_id=NULL WHERE lead_project_id=?').run(n); }
        db.prepare(`DELETE FROM ${b} WHERE id=?`).run(n);
      });
      audit(ip, 'deleted ' + col.one, n); return json(res, 200, { ok: true });
    }
  }
  throw new Halt(404, 'Not found.');
}
const pending = new Map();

// ------------------------------------------------------------------- router
async function handle(req, res) {
  harden(res);
  if (!ALLOWED_HOSTS.has(req.headers.host)) throw new Halt(421, 'Unknown address.');
  const ip = ipOf(req), url = req.url.split('?')[0], get = req.method === 'GET' || req.method === 'HEAD';
  if (url.startsWith('/api/')) {
    limit('api:' + ip, 600, 60e3);
    if (url.startsWith('/api/admin/')) return adminApi(req, res, url, ip);
    if (url === '/api/calls' && get) { const s = setting(); return json(res, 200, { minutes: s.minutes, zone: s.timezone, from: s.start_hour, to: s.end_hour, slots: s.show_calls ? openSlots(s) : [] }); }
    if (url === '/api/seen' && req.method === 'POST') {
      sameSite(req); limit('seen:' + ip, 90, 60e3); const b = await readJson(req, 2048);
      if (!auth.session(req)) seen(b, { ip, agent: String(req.headers['user-agent'] || '').slice(0, 300), country: TRUST_PROXY ? req.headers['cf-ipcountry'] : '', own: new URL(SITE_URL).hostname });
      res.writeHead(204); return res.end();
    }
    if (req.method === 'POST') return publicPost(req, res, url, ip);
    throw new Halt(404, 'Not found.');
  }
  if (!get) throw new Halt(405, 'Not allowed.');
  if (/^\/(portfolio|llms\.txt|for\/[a-z0-9-]{1,40})?\/?$/.test(url) && req.method === 'GET') reader(req.headers['user-agent'], url);
  const job = url.match(/^\/for\/([a-z0-9-]{1,40})\/?$/);
  if (job) {
    const html = jobPage(SITE_URL, /Mac OS X|iPhone|iPad/.test(req.headers['user-agent'] || ''), job[1]); if (!html) throw new Halt(404, 'Page not found.');
    return send(res, 200, html, TYPES['.html'], { 'Cache-Control': 'no-cache', Vary: 'User-Agent', ...(openJobs().some(j => j.slug === job[1]) ? {} : { 'X-Robots-Tag': 'noindex, nofollow' }) });
  }
  const show = url === '/' ? page : /^\/portfolio\/?$/.test(url) && setting().show_portfolio ? portfolio : null;
  if (show) { const apple = /Mac OS X|iPhone|iPad/.test(req.headers['user-agent'] || ''); return send(res, 200, show(SITE_URL, apple), TYPES['.html'], { 'Cache-Control': 'no-cache', Vary: 'User-Agent' }); }
  if (url === '/theme.css') return send(res, 200, theme(), TYPES['.css'], { 'Cache-Control': 'no-cache' });
  if (url === '/robots.txt') return send(res, 200, robots(SITE_URL));
  if (url === '/sitemap.xml') return send(res, 200, sitemap(SITE_URL), 'application/xml; charset=utf-8');
  if (url === '/llms.txt') return send(res, 200, llms(SITE_URL), 'text/plain; charset=utf-8', { 'X-Robots-Tag': 'noindex' });
  if (url.startsWith('/media/')) return sendMedia(req, res, url.slice(7));
  if (url === '/admin' || url === '/admin/') { res.setHeader('X-Robots-Tag', 'noindex, nofollow'); res.setHeader('Referrer-Policy', 'no-referrer'); return sendFile(req, res, files.get('/admin/index.html'), 'no-store'); }
  const f = files.get(url); if (f) return sendFile(req, res, f, url.startsWith('/fonts/') ? 'public, max-age=31536000' : 'no-cache');
  throw new Halt(404, 'Page not found.');
}
const server = http.createServer({ maxHeaderSize: 16 * 1024 }, (req, res) => {
  handle(req, res).catch(e => {
    const known = e instanceof Halt || e instanceof Invalid, status = e instanceof Halt ? e.status : known ? 400 : 500;
    if (!known && e.code !== 'ERR_STREAM_PREMATURE_CLOSE' && e.code !== 'ECONNRESET') console.error(new Date().toISOString(), req.method, req.url.split('?')[0], e);
    if (res.headersSent) return res.destroy();
    // Visitors never see internal details, only a plain sentence.
    const msg = known ? e.message : 'Something went wrong. Try again.';
    if (!req.complete) { res.setHeader('Connection', 'close'); req.resume(); }
    req.url.startsWith('/api/') ? json(res, status, { error: msg }) : send(res, status, msg);
  });
});
server.headersTimeout = 15e3; server.requestTimeout = 15 * 60e3; server.keepAliveTimeout = 5e3; server.maxConnections = 500;
for (const f of fs.readdirSync(UPLOADS)) if (f.endsWith('.part')) fs.rmSync(path.join(UPLOADS, f), { force: true });
launch();
const safeBackup = () => { try { backup(); } catch (e) { console.error('Backup failed:', e.message); } };
safeBackup(); setInterval(() => { safeBackup(); tidy(); }, 6 * 3600e3).unref();
server.listen(PORT, HOST, () => {
  console.log(`Site       ${SITE_URL}\nDashboard  ${SITE_URL}/admin`);
  if (auth.setupCode()) console.log('First visit: choose your password at /admin. The setup code is in data/setup-code.txt');
});
