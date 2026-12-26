// The same as lib/platform.js, for Cloudflare: the database lives inside a Durable Object,
// videos and photos in R2, and the design files are served by Cloudflare itself.
import { env } from 'cloudflare:workers';
import { Halt } from '../lib/halt.js';
import { sendWhatsApp } from '../lib/whatsapp.js';
import { callLink as ask, sendReply } from '../lib/calendar.js';

let storage; // the live database, handed over each time the site wakes up
export const connect = s => { storage = s; };
const plain = v => v instanceof ArrayBuffer ? Buffer.from(v) : v;
const bind = v => ArrayBuffer.isView(v) ? v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength) : v;
const rows = (sql, a) => storage.sql.exec(sql, ...a.map(bind)).toArray().map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, plain(v)])));
export const db = {
  exec(sql) { storage.sql.exec(sql); },
  prepare: sql => ({
    all: (...a) => rows(sql, a), get: (...a) => rows(sql, a)[0],
    run(...a) { rows(sql, a); return { lastInsertRowid: rows('SELECT last_insert_rowid() id', [])[0].id }; },
  }),
};
export const tx = fn => storage.transactionSync(fn);
const ready = () => db.exec('CREATE TABLE IF NOT EXISTS upkeep (key TEXT PRIMARY KEY, value INTEGER NOT NULL)');
export const version = () => { ready(); return db.prepare("SELECT value FROM upkeep WHERE key='version'").get()?.value ?? 0; };
export const setVersion = n => { ready(); db.prepare("INSERT INTO upkeep VALUES('version',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(n); };
// Cloudflare keeps 30 days of history for this kind of database, so no copies are made here.
export const snapshot = () => '';
export const sample = () => '';

// As strong as the setting on a computer, in the smaller memory Cloudflare allows.
export const COST = { N: 2 ** 14, r: 8, p: 5, maxmem: 64 * 2 ** 20 };
// First run: the code is a Cloudflare secret, so only the owner of the account has it.
export const firstCode = { read: () => { const c = process.env.SETUP_CODE || ''; return c.length >= 20 ? c : null; }, done() {} };

// Alerts only ever go to the owner's own address, kept as a Cloudflare secret.
export async function mail({ subject, text, html }) {
  if (!env.ALERT_TO || !env.ALERTS) return;
  await env.ALERTS.send({ to: env.ALERT_TO, from: { email: 'alerts@' + new URL(env.SITE_URL).hostname, name: 'djesfilms website' }, subject, text, html });
}
export const whatsapp = values => sendWhatsApp(env, values);
export const callLink = call => ask(env, call);
export const reply = letter => sendReply(env, letter);
// Written by the worker from what Cloudflare knows, never by the visitor.
export const place = req => { try { return JSON.parse(decodeURIComponent(req.headers['x-visitor-place'] || '')); } catch { return {}; } };

export const PIECE = 20 * 2 ** 20; // larger files arrive in pieces of this size
// The worker answers these before the site is asked.
export const staticFile = () => false;
export const sendMedia = () => { throw new Halt(404, 'Not found.'); };
export const upload = sendMedia;
