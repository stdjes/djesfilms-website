// Brings the content over from the owner's computer, before the dashboard has a password.
import { db, tx, insert, audit } from '../lib/db.js';
import { COLLECTIONS } from '../lib/schema.js';
import { admin, checkSetupCode } from '../lib/auth.js';
import { recall, keep } from '../lib/temp.js';

const slow = () => { const b = recall('door') || { n: 0, until: Date.now() + 900e3 }; if (b.n >= 20) return true; keep('door', { n: b.n + 1, until: b.until }, b.until); return false; };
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
