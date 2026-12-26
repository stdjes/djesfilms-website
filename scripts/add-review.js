// Adds one client review from the feedback form to the testimonials, online and on this computer.
//   node scripts/add-review.js --done         lists the replies already handled
//   node scripts/add-review.js review.json    adds one
// review.json: { formName, submitted, permission, name, company, quote, photo }
// photo is the full path of a square JPG, or empty. A reply is only ever handled
// once, so a review removed in the dashboard does not come back.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import { db, all, insert } from '../lib/db.js';
import { DATA_DIR, UPLOADS, ROOT } from '../lib/paths.js';

const LIST = path.join(DATA_DIR, 'reviews-done.json');
const done = fs.existsSync(LIST) ? JSON.parse(fs.readFileSync(LIST, 'utf8')) : [];
const stop = m => { console.error(m); process.exit(1); };
const arg = process.argv[2];
if (arg === '--done') { console.log(done.join('\n')); process.exit(0); }
if (!arg) stop('Give the path of a review file, or --done.');

const r = JSON.parse(fs.readFileSync(arg, 'utf8'));
const s = k => String(r[k] ?? '').trim();
const key = `${s('formName')} | ${s('submitted')}`;
if (!s('formName') || !s('submitted')) stop('formName and submitted are needed.');
if (done.includes(key)) stop('Already handled: ' + key);
const yes = s('permission') === 'Yes', noPhoto = s('permission') === 'Yes, but without my photo';
if (!yes && !noPhoto) stop('No permission to show this one, so it was not added.');
if (!s('name') || s('name').length > 80 || s('company').length > 100 || !s('quote') || s('quote').length > 500) stop('Name (80), brand (100) or review (500) is empty or too long.');

let avatar = '', photo;
if (yes && s('photo')) {
  const b = fs.readFileSync(s('photo'));
  if (b[0] !== 0xff || b[1] !== 0xd8 || b.length > 2e6) stop('The photo must be a JPG under 2 MB.');
  avatar = crypto.randomBytes(16).toString('hex') + '.jpg';
  photo = b;
}
// The website online comes first. If it cannot be reached, nothing is marked as handled and the next try starts clean.
const keyFile = path.join(DATA_DIR, 'cloudflare-upkeep-key.txt');
if (fs.existsSync(keyFile)) {
  const site = process.env.ONLINE || fs.readFileSync(path.join(ROOT, 'wrangler.jsonc'), 'utf8').match(/"SITE_URL": "([^"]+)"/)[1];
  if (avatar && !process.env.ONLINE) {
    const tmp = path.join(os.tmpdir(), avatar); fs.writeFileSync(tmp, photo, { mode: 0o600 });
    const put = spawnSync(path.join(ROOT, 'node_modules/.bin/wrangler'), ['r2', 'object', 'put', 'djesfilms-media/' + avatar, '--file', tmp, '--content-type', 'image/jpeg', '--remote'], { cwd: ROOT, stdio: 'ignore' });
    fs.rmSync(tmp, { force: true }); if (put.status !== 0) stop('The photo did not reach Cloudflare. Nothing was added.');
  }
  const o = await fetch(site + '/api/upkeep', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: fs.readFileSync(keyFile, 'utf8').trim(), job: { do: 'review', name: s('name'), company: s('company'), quote: s('quote'), avatar } }) }).then(r => r.json()).catch(() => null);
  if (!o?.ok) stop('The website online did not take the review' + (o?.error ? ': ' + o.error : '.') + ' Nothing was added.');
  console.log('Added online: ' + site);
}
if (photo) fs.writeFileSync(path.join(UPLOADS, avatar), photo, { mode: 0o600 });
const copy = path.join(DATA_DIR, 'backups', 'before-last-review.db');
fs.rmSync(copy, { force: true });
db.prepare('VACUUM INTO ?').run(copy);
fs.chmodSync(copy, 0o600);
const position = Math.max(-1, ...all('testimonials').map(t => t.position)) + 1;
insert('testimonials', { position, name: s('name'), company: s('company'), quote: s('quote'), avatar, visible: 1 });
fs.writeFileSync(LIST, JSON.stringify([...done, key], null, 1), { mode: 0o600 });
console.log('Added: ' + key);
