// Makes a clean copy of the website, ready to upload to a web host.
// It holds the code, your content and only the files the site uses. Your password,
// logins, activity log, messages and bookings are left out.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { ROOT, DATA_DIR, UPLOADS } from '../lib/paths.js';

const out = path.resolve(process.argv[2] || path.join(ROOT, '..', 'upload-to-host'));
const mark = path.join(out, 'host-copy.txt');
if (out === ROOT || ROOT.startsWith(out + path.sep) || out.startsWith(ROOT + path.sep)) throw new Error('Choose a folder outside the website folder.');
if (fs.existsSync(out) && fs.readdirSync(out).length && !fs.existsSync(mark)) throw new Error(`${out} already holds other files. Choose an empty folder.`);
fs.mkdirSync(out, { recursive: true });
// Only clears what an earlier run of this script made.
for (const f of ['server.js', 'package.json', 'README.md', 'lib', 'admin', 'public', 'scripts', 'data']) fs.rmSync(path.join(out, f), { recursive: true, force: true });
fs.writeFileSync(mark, `Made on ${new Date().toISOString().slice(0, 10)} by "npm run host-copy". Upload everything in this folder, then follow README.md.\n`);
for (const f of ['server.js', 'package.json', 'README.md', 'lib', 'admin', 'public', 'scripts'])
  fs.cpSync(path.join(ROOT, f), path.join(out, f), { recursive: true, filter: s => path.basename(s) !== '.DS_Store' });

const up = path.join(out, 'data', 'uploads'), file = path.join(out, 'data', 'site.db');
fs.mkdirSync(up, { recursive: true, mode: 0o700 });
const live = new DatabaseSync(path.join(DATA_DIR, 'site.db'), { readOnly: true });
live.prepare('VACUUM INTO ?').run(file); live.close();
const db = new DatabaseSync(file);
db.exec('PRAGMA secure_delete=ON; DELETE FROM admin; DELETE FROM sessions; DELETE FROM audit; DELETE FROM enquiries; DELETE FROM bookings; DROP TABLE IF EXISTS hits; DROP TABLE IF EXISTS temp; DELETE FROM settings WHERE key=\'notes_read\'; VACUUM;');

const used = new Set();
for (const { name } of db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all())
  for (const row of db.prepare(`SELECT * FROM "${name}"`).all())
    for (const v of Object.values(row)) if (typeof v === 'string') for (const m of v.match(/\b[0-9a-f]{32}\.[a-z0-9]{2,5}\b/g) || []) used.add(m);
db.close(); fs.chmodSync(file, 0o600);
let bytes = 0; const missing = [];
for (const f of used) {
  const src = path.join(UPLOADS, f);
  if (!fs.existsSync(src)) { missing.push(f); continue; }
  fs.copyFileSync(src, path.join(up, f), fs.constants.COPYFILE_FICLONE); fs.chmodSync(path.join(up, f), 0o600); bytes += fs.statSync(src).size;
}
console.log(`Ready: ${out}\n${used.size - missing.length} media files, ${(bytes / 1e9).toFixed(2)} GB`);
if (missing.length) console.log('Listed but not found:', missing.join(', '));
