// What the site needs from the machine it runs on: a database, a place for files and a clock.
// This one is for a computer or a normal server. cloudflare/platform.js is the same for Cloudflare.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { DATA_DIR, UPLOADS, ROOT } from './paths.js';
import { ADMIN_PATH } from './config.js';
import { Halt } from './halt.js';
import { MEDIA, mediaName, LIMITS, tooBig, judge, range } from './media.js';

fs.mkdirSync(UPLOADS, { recursive: true, mode: 0o700 });
fs.chmodSync(DATA_DIR, 0o700);
const file = path.join(DATA_DIR, 'site.db');
export const db = new DatabaseSync(file);
db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000; PRAGMA secure_delete=ON; PRAGMA trusted_schema=OFF;');
for (const f of [file, file + '-wal', file + '-shm']) if (fs.existsSync(f)) fs.chmodSync(f, 0o600);

export function tx(fn) { db.exec('BEGIN IMMEDIATE'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } }
export const version = () => db.prepare('PRAGMA user_version').get().user_version;
export const setVersion = n => db.exec(`PRAGMA user_version=${Number(n)}`);

const BACKUPS = path.join(DATA_DIR, 'backups');
export function snapshot(name) {
  fs.mkdirSync(BACKUPS, { recursive: true, mode: 0o700 }); const f = path.join(BACKUPS, name + '.db');
  if (!fs.existsSync(f)) { db.prepare('VACUUM INTO ?').run(f); fs.chmodSync(f, 0o600); }
  return f;
}
export function backup() {
  const f = snapshot('site-' + new Date().toISOString().slice(0, 10));
  for (const x of fs.readdirSync(BACKUPS).filter(x => /^site-\d{4}-\d\d-\d\d\.db$/.test(x)).sort().slice(0, -14)) fs.unlinkSync(path.join(BACKUPS, x));
  return f;
}
// Sample files for a brand new site.
export function sample(f) {
  const src = path.join(ROOT, 'seed/media', f); if (!fs.existsSync(src)) return '';
  const name = crypto.randomBytes(16).toString('hex') + path.extname(f);
  fs.copyFileSync(src, path.join(UPLOADS, name)); fs.chmodSync(path.join(UPLOADS, name), 0o600); return name;
}

// How hard a password is to guess from its fingerprint.
export const COST = { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 2 ** 20 };
// First run: the code proves the person can read files on this computer.
const codeFile = path.join(DATA_DIR, 'setup-code.txt');
export const firstCode = {
  read() {
    if (!fs.existsSync(codeFile)) fs.writeFileSync(codeFile, crypto.randomBytes(10).toString('hex') + '\n', { mode: 0o600 });
    return fs.readFileSync(codeFile, 'utf8').trim();
  },
  done() { fs.rmSync(codeFile, { force: true }); },
};

// Alerts need Cloudflare. On a computer nothing is sent.
export const mail = async () => {};
export const whatsapp = async () => false;
export const callLink = async () => ({});
// The automatic email is only written to a file, so it can be looked at.
export const reply = async ({ html }) => { fs.writeFileSync(path.join(DATA_DIR, 'last-automatic-email.html'), html, { mode: 0o600 }); };
export const place = () => ({});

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
export function staticFile(req, res, url) {
  const front = url === ADMIN_PATH || url === ADMIN_PATH + '/', f = url === '/admin/index.html' ? null : files.get(front ? '/admin/index.html' : url); if (!f) return false;
  if (front) { res.setHeader('X-Robots-Tag', 'noindex, nofollow'); res.setHeader('Referrer-Policy', 'no-referrer'); }
  const h = { 'Content-Type': f.type, ETag: f.tag, 'Cache-Control': front ? 'no-store' : url.startsWith('/fonts/') ? 'public, max-age=31536000' : 'no-cache', Vary: 'Accept-Encoding' };
  if (url === '/img/logo.png') res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin'); // the alert emails show it
  if (req.headers['if-none-match'] === f.tag) { res.writeHead(304, h); res.end(); return true; }
  const gz = f.gz && /\bgzip\b/.test(req.headers['accept-encoding'] || ''), b = gz ? f.gz : f.buf;
  res.writeHead(200, { ...h, 'Content-Length': b.length, ...(gz ? { 'Content-Encoding': 'gzip' } : {}) });
  res.end(req.method === 'HEAD' ? undefined : b); return true;
}

// ---------------------------------------------------------- videos and photos
export function sendMedia(req, res, name) {
  const m = name.match(mediaName); if (!m) throw new Halt(404, 'Not found.');
  const full = path.join(UPLOADS, name); let st; try { st = fs.statSync(full); } catch { throw new Halt(404, 'Not found.'); }
  const h = { 'Content-Type': MEDIA[m[1]], 'Cache-Control': 'public, max-age=31536000, immutable', 'Accept-Ranges': 'bytes' };
  if (m[1] === 'pdf') h['Content-Disposition'] = 'attachment'; // a PDF is only ever downloaded, never opened as part of the site
  const r = range(req.headers.range, st.size);
  if (r === false) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); return res.end(); }
  const { start, end } = r || { start: 0, end: st.size - 1 };
  if (r) h['Content-Range'] = `bytes ${start}-${end}/${st.size}`;
  res.writeHead(r ? 206 : 200, { ...h, 'Content-Length': end - start + 1 });
  if (req.method === 'HEAD') return res.end();
  pipeline(fs.createReadStream(full, { start, end }), res).catch(() => {});
}
export const PIECE = 0; // 0 means a file arrives in one go
export async function upload(req, kind) {
  const max = LIMITS[kind];
  if (Number(req.headers['content-length'] || 0) > max) throw new Halt(413, tooBig(kind));
  const tmp = path.join(UPLOADS, crypto.randomBytes(16).toString('hex') + '.part'); let n = 0, ext, head = Buffer.alloc(0);
  const guard = new Transform({
    transform(c, _, cb) {
      try {
        n += c.length; if (n > max) throw new Halt(413, 'That file is too large.');
        if (!ext) { head = Buffer.concat([head, c.subarray(0, 64)]); if (head.length >= 12) ext = judge(head, kind); }
        cb(null, c);
      } catch (e) { cb(e); }
    },
    flush(cb) { try { if (!ext) ext = judge(head, kind); cb(); } catch (e) { cb(e); } },
  });
  try { await pipeline(req, guard, fs.createWriteStream(tmp, { mode: 0o600, flags: 'wx' })); } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
  const name = crypto.randomBytes(16).toString('hex') + '.' + ext;
  fs.renameSync(tmp, path.join(UPLOADS, name));
  return name;
}
for (const f of fs.readdirSync(UPLOADS)) if (f.endsWith('.part')) fs.rmSync(path.join(UPLOADS, f), { force: true });
