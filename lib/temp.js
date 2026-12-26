// Short-lived notes to self: failed logins, a two-step setup in progress, today's visitor key.
// Kept in the database, because on Cloudflare the site sleeps between visits and would forget them.
import { db } from '#platform';
db.exec('CREATE TABLE IF NOT EXISTS temp (key TEXT PRIMARY KEY, value TEXT NOT NULL, until INTEGER NOT NULL)');
export const recall = key => { const r = db.prepare('SELECT value FROM temp WHERE key=? AND until>?').get(key, Date.now()); return r ? JSON.parse(r.value) : null; };
export function keep(key, value, until) {
  db.prepare('DELETE FROM temp WHERE until<=?').run(Date.now());
  db.prepare('INSERT INTO temp(key,value,until) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, until=excluded.until').run(key, JSON.stringify(value), until);
}
export const forget = key => db.prepare('DELETE FROM temp WHERE key=?').run(key);
