// Copies the content and the files the site uses from this computer to Cloudflare.
//   node cloudflare/copy.js files          videos and photos, to the real storage
//   node cloudflare/copy.js files --local  the same, to the test storage on this computer
//   SETUP_CODE=... node cloudflare/copy.js content https://address
// Logins, messages, bookings and statistics are never copied.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { COLLECTIONS } from '../lib/schema.js';
import { DATA_DIR, UPLOADS, ROOT } from '../lib/paths.js';
import { MEDIA } from '../lib/media.js';

const [what, ...rest] = process.argv.slice(2), db = new DatabaseSync(path.join(DATA_DIR, 'site.db'), { readOnly: true });
const content = Object.fromEntries([...Object.keys(COLLECTIONS), 'settings'].map(t => [t, db.prepare(`SELECT * FROM ${t}`).all()]));
content.settings = content.settings.filter(r => !['notes_read', 'launched'].includes(r.key)); db.close();
const names = [...new Set(JSON.stringify(content).match(/\b[0-9a-f]{32}\.[a-z0-9]{2,5}\b/g))].filter(f => fs.existsSync(path.join(UPLOADS, f)));

if (what === 'files') {
  const local = rest.includes('--local'), note = path.join(ROOT, 'data', 'cloudflare-files.json'), done = new Set(!local && fs.existsSync(note) ? JSON.parse(fs.readFileSync(note, 'utf8')) : []), todo = names.filter(f => !done.has(f)), failed = [];
  if (local) {
    const { getPlatformProxy } = await import('wrangler'), p = await getPlatformProxy({ persist: { path: path.join(ROOT, '.wrangler/state/v3') } });
    for (const f of todo) await p.env.MEDIA.put(f, fs.readFileSync(path.join(UPLOADS, f)), { httpMetadata: { contentType: MEDIA[f.split('.').pop()] } });
    await p.dispose();
  } else {
    let n = 0; const next = async () => { // six at a time; a second run carries on where this one stopped
      for (let f; (f = todo.shift());) {
        const ok = await new Promise(r => spawn(path.join(ROOT, 'node_modules/.bin/wrangler'), ['r2', 'object', 'put', 'djesfilms-media/' + f, '--file', path.join(UPLOADS, f), '--content-type', MEDIA[f.split('.').pop()], '--remote'], { cwd: ROOT, stdio: 'ignore' }).on('exit', c => r(c === 0)));
        if (ok) { done.add(f); fs.writeFileSync(note, JSON.stringify([...done])); if (++n % 20 === 0) console.log(`${done.size} of ${names.length}`); } else failed.push(f);
      }
    };
    await Promise.all(Array.from({ length: 6 }, next));
  }
  console.log(`${names.length - failed.length} of ${names.length} files are there${failed.length ? '. Run it again for the rest.' : ''}`); process.exit(failed.length ? 1 : 0);
} else if (what === 'content' && rest[0] && process.env.SETUP_CODE) {
  const r = await fetch(new URL('/api/load', rest[0]), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: process.env.SETUP_CODE, content }) });
  console.log(r.status, await r.text()); process.exit(r.ok ? 0 : 1);
} else { console.error('Say "files", or "content" with the address and SETUP_CODE.'); process.exit(1); }
