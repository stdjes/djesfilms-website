// Two doors for the owner's computer, each behind a long secret kept in Cloudflare.
import crypto from 'node:crypto';
import { db, tx, all, insert, audit } from '../lib/db.js';
import { COLLECTIONS } from '../lib/schema.js';
import { admin, checkSetupCode } from '../lib/auth.js';
import { recall, keep } from '../lib/temp.js';
import { mediaName } from '../lib/media.js';

const slow = () => { const b = recall('door') || { n: 0, until: Date.now() + 900e3 }; if (b.n >= 20) return true; keep('door', { n: b.n + 1, until: b.until }, b.until); return false; };
const sha = s => crypto.createHash('sha256').update(String(s)).digest();
const no = error => ({ ok: false, error });

export function load(code, content) {
  if (slow() || admin() || !checkSetupCode(code)) return no('Not allowed.');
  const tables = [...Object.keys(COLLECTIONS), 'settings'];
  if (!content || !tables.every(t => Array.isArray(content[t]))) return no('The content is not complete.');
  tx(() => {
    for (const t of tables) {
      const cols = new Set(db.prepare(`PRAGMA table_info(${t})`).all().map(c => c.name)); db.exec(`DELETE FROM ${t}`);
      for (const row of content[t]) insert(t, Object.fromEntries(Object.entries(row).filter(([k]) => cols.has(k))));
    }
    audit('owner', 'content loaded');
  });
  return { ok: true, counts: Object.fromEntries(tables.map(t => [t, content[t].length])) };
}

export function upkeep(key, job) {
  const real = process.env.UPKEEP_KEY || ''; if (real.length < 32 || slow() || !crypto.timingSafeEqual(sha(key), sha(real))) return no('Not allowed.');
  if (job?.do === 'review') {
    const s = k => String(job[k] ?? '').trim();
    if (!s('name') || s('name').length > 80 || s('company').length > 100 || !s('quote') || s('quote').length > 500 || (s('avatar') && !mediaName.test(s('avatar')))) return no('Something in the review is empty or too long.');
    const id = insert('testimonials', { position: Math.max(-1, ...all('testimonials').map(t => t.position)) + 1, name: s('name'), company: s('company'), quote: s('quote'), avatar: s('avatar'), visible: 1 });
    audit('owner', 'added review', s('name')); return { ok: true, id };
  }
  if (job?.do === 'copy') { const o = {}; for (const t of [...Object.keys(COLLECTIONS), 'settings', 'enquiries', 'bookings']) o[t] = db.prepare(`SELECT * FROM ${t}`).all(); return { ok: true, content: o }; }
  return no('Unknown job.');
}
