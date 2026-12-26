import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { db } from './db.js';
import { DATA_DIR, HTTPS } from './config.js';

const scrypt = promisify(crypto.scrypt);
const COST = { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 2 ** 20 };
const IDLE = 2 * 3600e3, LIFE = 7 * 24 * 3600e3;
export const COOKIE = HTTPS ? '__Host-djes' : 'djes';
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const same = (a, b) => { a = Buffer.from(a); b = Buffer.from(b); return a.length === b.length && crypto.timingSafeEqual(a, b); };

// One password check at a time, so a flood of guesses cannot exhaust memory.
let queue = Promise.resolve();
const hashPassword = (pw, salt) => { const r = queue.then(() => scrypt(pw.normalize('NFKC'), salt, 64, COST)); queue = r.catch(() => {}); return r; };

export const admin = () => db.prepare('SELECT * FROM admin WHERE id=1').get();
export function weakPassword(pw) {
  if (typeof pw !== 'string' || pw.length < 12) return 'Use at least 12 characters.';
  if (pw.length > 200) return 'Use fewer than 200 characters.';
  if (new Set(pw.toLowerCase()).size < 6 || /password|djesfilms|123456|qwerty|stephen/i.test(pw)) return 'That password is easy to guess. Try a few unrelated words.';
  return '';
}
export async function setPassword(pw) {
  const salt = crypto.randomBytes(32), hash = await hashPassword(pw, salt);
  db.prepare('INSERT INTO admin(id,salt,hash) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET salt=excluded.salt, hash=excluded.hash').run(salt, hash);
}
export async function checkPassword(pw) {
  const a = admin();
  const h = await hashPassword(typeof pw === 'string' ? pw.slice(0, 200) : '', a ? a.salt : Buffer.alloc(32));
  return !!a && same(h, a.hash);
}

// First run: the code proves the person can read files on this computer.
const codeFile = path.join(DATA_DIR, 'setup-code.txt');
export function setupCode() {
  if (admin()) { fs.rmSync(codeFile, { force: true }); return null; }
  if (!fs.existsSync(codeFile)) fs.writeFileSync(codeFile, crypto.randomBytes(10).toString('hex') + '\n', { mode: 0o600 });
  return fs.readFileSync(codeFile, 'utf8').trim();
}
export const checkSetupCode = c => { const real = setupCode(); return !!real && typeof c === 'string' && same(sha(c.trim()), sha(real)); };

export function startSession() {
  const token = crypto.randomBytes(32).toString('base64url'), now = Date.now();
  db.prepare('DELETE FROM sessions WHERE seen<? OR created<?').run(now - IDLE, now - LIFE);
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(sha(token), now, now);
  return token;
}
export function session(req) {
  const m = (req.headers.cookie || '').split(/;\s*/).find(c => c.startsWith(COOKIE + '='));
  const token = m && m.slice(COOKIE.length + 1);
  if (!token || token.length !== 43) return null;
  const id = sha(token), s = db.prepare('SELECT * FROM sessions WHERE token_hash=?').get(id), now = Date.now();
  if (!s) return null;
  if (now - s.seen > IDLE || now - s.created > LIFE) { endSession(id); return null; }
  if (now - s.seen > 60e3) db.prepare('UPDATE sessions SET seen=? WHERE token_hash=?').run(now, id);
  return { id, csrf: crypto.createHmac('sha256', token).update('csrf').digest('base64url') };
}
export const endSession = id => db.prepare('DELETE FROM sessions WHERE token_hash=?').run(id);
export const endOthers = id => db.prepare('DELETE FROM sessions WHERE token_hash<>?').run(id);
export const csrfOk = (s, h) => typeof h === 'string' && same(h, s.csrf);
export const cookie = (v, age) => `${COOKIE}=${v}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${HTTPS ? '; Secure' : ''}`;
export const LIFE_S = LIFE / 1000;

// Two-step codes (RFC 6238), compatible with every authenticator app.
const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const newTotp = () => [...crypto.randomBytes(32)].map(b => A[b & 31]).join('');
export function totpAt(secret, step) {
  let bits = ''; for (const c of secret) bits += A.indexOf(c).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g).map(b => parseInt(b, 2)));
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(step));
  const h = crypto.createHmac('sha1', key).update(msg).digest(), o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
export function totpStep(secret, code, last = 0) {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code.replace(/\s/g, ''))) return 0;
  const now = Math.floor(Date.now() / 30000);
  for (const s of [now, now - 1, now + 1]) if (s > last && same(totpAt(secret, s), code.replace(/\s/g, ''))) return s;
  return 0;
}

// Backup codes for a lost phone. Only their fingerprints are kept, and each works once.
const digits = c => typeof c === 'string' ? c.replace(/[\s-]/g, '') : '';
export function newBackupCodes() {
  const codes = Array.from({ length: 8 }, () => String(crypto.randomInt(1e10)).padStart(10, '0'));
  db.prepare('UPDATE admin SET backup=? WHERE id=1').run(JSON.stringify(codes.map(sha)));
  return codes.map(c => c.slice(0, 5) + '-' + c.slice(5));
}
export const codesLeft = () => { const a = admin(); return a?.totp ? JSON.parse(a.backup).length : 0; };
// The second step: a fresh code from the app, or an unused backup code. Either is used up here.
export function secondStep(code) {
  const a = admin(), step = totpStep(a.totp, code, a.totp_last);
  if (step) { db.prepare('UPDATE admin SET totp_last=? WHERE id=1').run(step); return 'app'; }
  const c = digits(code); if (!/^\d{10}$/.test(c)) return '';
  const list = JSON.parse(a.backup), k = list.findIndex(h => same(h, sha(c))); if (k < 0) return '';
  list.splice(k, 1); db.prepare('UPDATE admin SET backup=? WHERE id=1').run(JSON.stringify(list)); return 'backup';
}
