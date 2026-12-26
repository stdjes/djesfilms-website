import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

// The same checks run on both versions: npm test, and npm run test:cloudflare.
const CLOUD = process.env.CLOUD === '1', CODE = crypto.randomBytes(16).toString('hex');
const PORT = 4877, BASE = `http://localhost:${PORT}`, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'djes-test-'));
const DOOR = '/door-' + crypto.randomBytes(6).toString('hex'); // the private dashboard address
const PW = crypto.randomBytes(12).toString('base64url'); // made fresh for each run
let proc, cookie = '', csrf = '', auth;
const root = path.resolve(import.meta.dirname, '..');
const start = () => CLOUD ? spawn('node_modules/.bin/wrangler', ['dev', '--port', PORT, '--persist-to', path.join(dir, 'cloud'), '--var', 'SETUP_CODE:' + CODE, '--var', 'SITE_URL:' + BASE, '--var', 'ADMIN_PATH:' + DOOR, '--show-interactive-dev-session=false', '--log-level', 'info'], { cwd: root, detached: true, env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' } }) : spawn('node', ['server.js'], { cwd: root, env: { ...process.env, PORT, DATA_DIR: dir, SITE_URL: BASE, ADMIN_PATH: DOOR } });
const boot = () => new Promise((ok, no) => { proc = start(); proc.stdout.on('data', d => { if (process.env.LOUD) process.stderr.write(d); if (/Dashboard|Ready on/.test(d)) ok(); }); proc.stderr.on('data', d => (!CLOUD || process.env.LOUD) && process.stderr.write(d)); proc.on('exit', c => c && no(new Error('server stopped'))); });
const stop = () => new Promise(r => { proc.on('exit', r); CLOUD ? process.kill(-proc.pid, 'SIGTERM') : proc.kill(); });
const call = (m, u, body, h = {}) => fetch(BASE + u, { method: m, redirect: 'manual', headers: { Origin: BASE, 'X-Door': DOOR, ...(body && !Buffer.isBuffer(body) ? { 'Content-Type': 'application/json' } : {}), ...h }, body: body && !Buffer.isBuffer(body) ? JSON.stringify(body) : body });
const admin = (m, u, body, h = {}) => call(m, '/api/admin/' + u, body, { Cookie: cookie, 'X-CSRF': csrf, ...h });
const raw = (p, headers = {}) => new Promise((ok, no) => http.get({ port: PORT, host: '127.0.0.1', path: p, headers: { Host: `localhost:${PORT}`, ...headers } }, r => { let b = ''; r.on('data', d => b += d); r.on('end', () => ok({ status: r.statusCode, body: b, headers: r.headers })); }).on('error', no));

before(async () => { process.env.DATA_DIR = dir; process.env.PORT = PORT; await boot(); auth = await import('../lib/auth.js'); });
after(async () => { await stop(); fs.rmSync(dir, { recursive: true, force: true }); });

test('setup needs the code from this computer, and a strong password', async () => {
  assert.equal((await call('POST', '/api/admin/setup', { code: 'wrong', password: PW })).status, 403);
  const code = CLOUD ? CODE : fs.readFileSync(path.join(dir, 'setup-code.txt'), 'utf8').trim();
  assert.equal((await call('POST', '/api/admin/setup', { code, password: 'short' })).status, 400);
  assert.equal((await call('POST', '/api/admin/setup', { code, password: 'djesfilms-2026!' })).status, 400);
  const r = await call('POST', '/api/admin/setup', { code, password: PW }); assert.equal(r.status, 200);
  const sc = r.headers.get('set-cookie'); assert.match(sc, /HttpOnly/); assert.match(sc, /SameSite=Strict/);
  cookie = sc.split(';')[0]; csrf = (await (await admin('GET', 'state')).json()).csrf;
  assert.equal((await call('POST', '/api/admin/setup', { code, password: PW })).status, 403, 'setup cannot run twice');
  if (!CLOUD) assert.equal(fs.existsSync(path.join(dir, 'setup-code.txt')), false);
});
test('strangers cannot read or change anything in the dashboard', async () => {
  for (const [m, u, b] of [['GET', 'all'], ['PUT', 'settings/contact', { email: 'x@evil.com' }], ['POST', 'items/projects', { title: 'x', category_id: 1 }], ['DELETE', 'items/projects/1'], ['DELETE', 'enquiries/1'], ['PUT', 'upload/image', Buffer.from('x')], ['POST', 'password', {}], ['POST', 'two-step/off', {}]])
    assert.equal((await call(m, '/api/admin/' + u, b)).status, 401, `${m} ${u}`);
  assert.equal((await call('GET', '/api/admin/all', null, { Cookie: 'djes=' + 'A'.repeat(43) })).status, 401);
});
test('the dashboard opens only at its private address', async () => {
  const r = await call('GET', DOOR); assert.equal(r.status, 200); assert.match(r.headers.get('x-robots-tag'), /noindex/); assert.equal(r.headers.get('cache-control'), 'no-store');
  for (const u of ['/admin', '/admin/', '/admin/index.html', '/admin/index']) assert.equal((await fetch(BASE + u)).status, 404, u);
  for (const h of [{}, { 'X-Door': '/admin' }]) {
    assert.equal((await fetch(BASE + '/api/admin/state', { headers: h })).status, 404);
    assert.equal((await fetch(BASE + '/api/admin/login', { method: 'POST', headers: { ...h, Origin: BASE, 'Content-Type': 'application/json' }, body: JSON.stringify({ password: PW }) })).status, 404, 'even the right password');
  }
  for (const u of ['/', '/portfolio', '/robots.txt', '/sitemap.xml', '/llms.txt', '/admin/admin.js']) assert.ok(!(await (await call('GET', u)).text()).includes(DOOR), u);
});
test('another website cannot act through a logged-in browser', async () => {
  assert.equal((await admin('PUT', 'settings/contact', { email: 'x@evil.com' }, { Origin: 'https://evil.com' })).status, 403);
  assert.equal((await admin('PUT', 'settings/contact', { email: 'x@evil.com' }, { 'X-CSRF': 'nope' })).status, 403);
  assert.equal((await call('POST', '/api/enquiries', { name: 'a', contact: 'a@b.co' }, { Origin: 'https://evil.com' })).status, 403);
  assert.equal((await raw('/', { Host: 'evil.com' })).status, 421);
});
test('protective headers are on every page', async () => {
  for (const u of ['/', '/portfolio', DOOR, '/admin', '/nope', '/api/nope']) {
    const h = (await call('GET', u)).headers, c = h.get('content-security-policy');
    assert.match(c, /default-src 'none'/); assert.match(c, /frame-ancestors 'none'/); assert.doesNotMatch(c, /unsafe/); assert.equal(h.get('x-content-type-options'), 'nosniff'); assert.equal(h.get('x-powered-by'), null);
  }
  for (const u of ['/', '/portfolio']) { const r = await call('GET', u); assert.equal(r.status, 200); assert.doesNotMatch(await r.text(), /<script(?![^>]*src=)(?! type="application\/ld\+json">)|\sstyle=|\son\w+=/i, 'nothing inline'); }
});
test('private files cannot be reached', async () => {
  for (const u of ['/../data/site.db', '/%2e%2e/data/site.db', '/data/site.db', '/media/../site.db', '/media/..%2fsite.db', '/media/site.db', '/server.js', '/lib/auth.js', '/admin/../server.js', '/.env', '/package.json', '/media/%00.jpg'])
    assert.notEqual((await raw(u)).status, 200, u);
  if (!CLOUD) assert.equal(fs.statSync(path.join(dir, 'site.db')).mode & 0o077, 0); if (!CLOUD) assert.equal(fs.statSync(dir).mode & 0o077, 0);
});
test('code typed into any field shows as plain text', async () => {
  const x = `"><img src=x onerror=alert(1)><script>alert(1)</script>'\``;
  const id = (await (await admin('POST', 'items/projects', { title: x, name: x, brand: x, year: '"><b>x', role: x, tools: x, edit: x, impact: x, category_id: 1, story: x, embed: 'https://youtu.be/dQw4w9WgXcQ' })).json()).id; assert.ok(id);
  assert.equal((await admin('PUT', 'settings/hero', { headline: '<script>alert(1)</script>' })).status, 200);
  const html = await (await call('GET', '/')).text();
  assert.ok(html.includes('&#60;script&#62;')); assert.doesNotMatch(html, /<script>|<img src=x/);
  const folio = await (await call('GET', '/portfolio')).text(); assert.ok(folio.includes('id="video-' + id)); assert.doesNotMatch(folio, /<script>|<img src=x|<b>x/);
  await admin('DELETE', 'items/projects/' + id); await admin('PUT', 'settings/hero', { headline: 'Talking head videos people' });
});
test('the portfolio page is run from the dashboard', async () => {
  const get = async u => (await call('GET', u)).text();
  const id = (await (await admin('POST', 'items/projects', { title: 'Launch film', name: 'Quiet Harbour', year: '2026', role: 'Editor and colourist', category_id: 1, home: false, embed: 'https://youtu.be/dQw4w9WgXcQ' })).json()).id;
  const f = await get('/portfolio'); for (const t of ['Quiet Harbour', '2026', 'Editor and colourist', 'Launch film']) assert.ok(f.includes(t), t);
  assert.ok(!(await get('/')).includes('Quiet Harbour'), 'kept off the main page');
  await admin('PUT', 'items/projects/' + id, { embed: '' }); assert.ok(!(await get('/portfolio')).includes('Quiet Harbour'), 'waits for its video'); await admin('PUT', 'items/projects/' + id, { embed: 'https://youtu.be/dQw4w9WgXcQ' });
  await admin('PUT', 'items/projects/' + id, { visible: false }); assert.ok(!(await get('/portfolio')).includes('Quiet Harbour'), 'hidden');
  await admin('PUT', 'settings/words', { h_faq: 'Common questions' }); assert.ok((await get('/')).includes('Common questions'));
  await admin('PUT', 'settings/portfolio', { show_portfolio: false }); assert.equal((await call('GET', '/portfolio')).status, 404); assert.ok(!(await get('/')).includes('/portfolio'));
  await admin('PUT', 'settings/portfolio', { show_portfolio: true }); await admin('DELETE', 'items/projects/' + id);
});
test('job pages show only the chosen videos, and stay out of search', async () => {
  const add = async (name, o = {}) => (await (await admin('POST', 'items/projects', { title: 'Ad', name, category_id: 1, embed: 'https://youtu.be/dQw4w9WgXcQ', ...o })).json()).id;
  const a = await add('First Pick'), b = await add('Second Pick'), c = await add('Left Out'), x = '"><script>alert(1)</script>';
  const made = await admin('POST', 'items/jobs', { title: x, slug: 'Short Form', text: x, picks: [b, a], more: x }); assert.equal(made.status, 200); const id = (await made.json()).id;
  const r = await call('GET', '/for/short-form'); assert.equal(r.status, 200); assert.match(r.headers.get('x-robots-tag'), /noindex/); const h = await r.text();
  assert.ok(h.indexOf('Second Pick') > 0 && h.indexOf('Second Pick') < h.indexOf('First Pick')); assert.ok(!h.includes('Left Out')); assert.doesNotMatch(h, /<script>|<script(?![^>]*src=)(?! type="application\/ld\+json">)|\sstyle=|\son\w+=/i);
  const q = (await (await admin('POST', 'items/testimonials', { quote: 'Great work ' + x, name: 'Test Client', company: 'Test Brand', work: 'Test Film ' + x })).json()).id;
  assert.equal((await admin('PUT', 'items/jobs/' + id, { quotes: [q] })).status, 200); assert.equal((await admin('PUT', 'items/jobs/' + id, { quotes: [999999] })).status, 400);
  const said = await (await call('GET', '/for/short-form')).text(); for (const t of ['Test Client', 'Worked together on Test Film', 'Work history', 'Aug 2019 to present']) assert.ok(said.includes(t), t); assert.doesNotMatch(said, /<script>/);
  await admin('PUT', 'items/testimonials/' + q, { visible: false }); assert.ok(!(await (await call('GET', '/for/short-form')).text()).includes('Test Client'), 'a hidden testimonial is skipped'); await admin('DELETE', 'items/testimonials/' + q);
  for (const u of ['/', '/portfolio']) assert.ok(!(await (await call('GET', u)).text()).includes('/for/'), 'not linked');
  assert.equal((await admin('POST', 'items/jobs', { title: 'Copy', slug: 'short-form' })).status, 409);
  for (const bad of [{ picks: [999999] }, { picks: ['1'] }, { picks: '1' }, { slug: '../admin' }, { slug: '' }]) assert.equal((await admin('PUT', 'items/jobs/' + id, bad)).status, 400, JSON.stringify(bad));
  assert.equal((await admin('PUT', 'items/jobs/' + id, { slug: 'short-form' })).status, 200, 'keeps its own address');
  await admin('DELETE', 'items/projects/' + b); assert.equal((await call('GET', '/for/short-form')).status, 200, 'a deleted video is skipped');
  const cv = 'a'.repeat(32) + '.pdf'; assert.equal((await admin('PUT', 'items/jobs/' + id, { cv: 'b'.repeat(32) + '.jpg' })).status, 400, 'only a PDF'); assert.equal((await admin('PUT', 'items/jobs/' + id, { cv })).status, 200);
  assert.ok((await (await call('GET', '/for/short-form')).text()).includes(cv), 'the page offers its own CV'); assert.ok(!(await (await call('GET', '/')).text()).includes(cv));
  await admin('PUT', 'items/jobs/' + id, { visible: false }); assert.equal((await call('GET', '/for/short-form')).status, 404); assert.equal((await call('GET', '/for/nope')).status, 404);
  await admin('DELETE', 'items/jobs/' + id); await admin('DELETE', 'items/projects/' + a); await admin('DELETE', 'items/projects/' + c);
});
test('visits are counted without cookies or personal details, and only the owner sees them', async () => {
  const ua = { 'User-Agent': 'Mozilla/5.0 Test Browser' }, tell = (b, h = {}) => call('POST', '/api/seen', b, { ...ua, ...h }), read = async () => (await admin('GET', 'stats/7')).json();
  for (const u of ['stats/7', 'notes']) assert.equal((await call('GET', '/api/admin/' + u)).status, 401);
  assert.equal((await admin('GET', 'stats/9999')).status, 404);
  const a = await read(); const r = await tell({ kind: 'view', page: '/', ref: 'https://www.linkedin.com/feed/' }); assert.equal(r.status, 204); assert.equal(r.headers.get('set-cookie'), null);
  await tell({ kind: 'view', page: '/portfolio', ref: BASE + '/' }); await tell({ kind: 'cv', page: '/' });
  let b = await read(); assert.equal(b.now.visitors, a.now.visitors + 1, 'one person, two pages'); assert.equal(b.now.cv, a.now.cv + 1); assert.ok(b.sources.some(s => s.name === 'LinkedIn')); assert.equal(b.series.length, 7);
  for (const bad of [{ kind: 'view', page: '/admin' }, { kind: 'x', page: '/' }, { kind: 'play', page: '/', item: 999999 }, { kind: 'play', page: '/', item: "1' OR 1=1" }, { page: ['/'] }, { kind: 'view', page: '/for/nope' }]) assert.equal((await tell(bad)).status, 204);
  await tell({ kind: 'view', page: '/' }, { Cookie: cookie }); await tell({ kind: 'view', page: '/' }, { 'User-Agent': 'SomeBot/1.0' });
  const c = await read(); assert.deepEqual([c.now.visitors, c.now.plays], [b.now.visitors, b.now.plays], 'odd, own and robot visits are not counted');
  assert.equal((await tell({ kind: 'view', page: '/' }, { Origin: 'https://evil.com' })).status, 403);
  await tell({ kind: 'view', page: '/', ref: 'https://<b>x.com/' }, { 'User-Agent': 'Mozilla Two' }); await call('GET', '/', null, { 'User-Agent': 'Mozilla/5.0 (compatible; OAI-SearchBot/1.3)' });
  assert.ok((await read()).readers.some(x => x.name === 'ChatGPT'));
  if (!CLOUD) { const { DatabaseSync } = await import('node:sqlite'), d = new DatabaseSync(path.join(dir, 'site.db'), { readOnly: true }), kept = JSON.stringify(d.prepare('SELECT * FROM hits').all()); d.close(); assert.doesNotMatch(kept, /127\.0\.0\.1|::1|Mozilla|<b>/); }
  const n = (await (await admin('GET', 'notes')).json()).notes, id = n[0].id; assert.ok(n[0].fresh); await admin('POST', 'notes', { ids: [id] }); assert.equal((await (await admin('GET', 'notes')).json()).notes.find(x => x.id === id).fresh, false);
  assert.equal((await admin('POST', 'notes', { ids: ['<script>'] })).status, 400); assert.equal((await admin('POST', 'notes', { ids: [id] }, { 'X-CSRF': 'x' })).status, 403);
});
test('search engines and AI assistants can read the facts, and nothing private', async () => {
  const get = async u => (await call('GET', u)).text(), evil = 'x</script><script>alert(1)</script>';
  const id = (await (await admin('POST', 'items/projects', { title: 'Ad', name: evil, category_id: 1, embed: 'https://youtu.be/dQw4w9WgXcQ' })).json()).id;
  for (const u of ['/', '/portfolio']) { const m = (await get(u)).match(/<script type="application\/ld\+json">(.*?)<\/script>/s); const g = JSON.parse(m[1])['@graph']; assert.ok(g.some(x => x['@type'] === 'Person')); assert.ok(!m[1].includes('<')); }
  assert.ok(JSON.stringify(JSON.parse((await get('/portfolio')).match(/ld\+json">(.*?)<\/script>/s)[1])).includes('alert(1)'), 'kept as text');
  const job = (await (await admin('POST', 'items/jobs', { title: 'Hidden editor', slug: 'find-me' })).json()).id;
  for (const u of ['/sitemap.xml', '/llms.txt']) assert.ok(!(await get(u)).includes('find-me'));
  await admin('PUT', 'items/jobs/' + job, { search: true });
  for (const u of ['/sitemap.xml', '/llms.txt']) assert.ok((await get(u)).includes('find-me')); assert.equal((await call('GET', '/for/find-me')).headers.get('x-robots-tag'), null);
  assert.match(await get('/robots.txt'), /Disallow: \/api[\s\S]*Sitemap:/); assert.ok(!(await get('/llms.txt')).includes('/admin'));
  await admin('DELETE', 'items/jobs/' + job); await admin('DELETE', 'items/projects/' + id);
});
test('database tricks are treated as text or refused', async () => {
  const sql = "x'); DROP TABLE projects;--";
  assert.equal((await call('POST', '/api/enquiries', { name: sql, contact: 'a@b.co' })).status, 200);
  assert.equal((await admin('PUT', 'items/projects/1', { 'title=1;--': 'x' })).status, 400);
  assert.equal((await admin('PUT', 'items/projects/1', { position: 5 })).status, 400);
  for (const u of ['items/admin/1', 'items/__proto__/1', 'items/constructor', 'items/sessions/1', 'settings/__proto__', "items/projects/1'%20OR%201=1"]) assert.ok([400, 404].includes((await admin('PUT', u, {})).status), u);
  const d = await (await admin('GET', 'all')).json(); assert.ok(d.data.projects.length > 5); assert.equal(d.enquiries[0].name, sql);
  assert.doesNotMatch(JSON.stringify(d), /"(salt|hash|totp|token_hash)"/);
});
test('dangerous links are refused', async () => {
  for (const v of ['javascript:alert(1)', 'http://example.com', 'data:text/html,x', 'https://u:p@example.com']) assert.equal((await admin('PUT', 'settings/contact', { instagram: v })).status, 400, v);
  for (const v of ['https://evil.com/embed/x', 'https://youtube.com.evil.com/watch?v=aaaaaaaaaaa', 'javascript:alert(1)', 'https://www.youtube.com/watch?v="><script>']) assert.equal((await admin('PUT', 'items/projects/1', { embed: v })).status, 400, v);
  assert.equal((await admin('PUT', 'items/projects/1', { embed: 'https://youtu.be/dQw4w9WgXcQ' })).status, 200);
  assert.equal((await admin('PUT', 'settings/look', { accent: 'red;}body{display:none' })).status, 400);
});
test('uploads are judged by content, not by name', async () => {
  for (const [k, b] of [['image', '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'], ['image', '<html><script>alert(1)</script></html>'], ['video', '#!/bin/sh\necho hacked everything'], ['image', 'x'], ['video', '\0\0\0\x14ftypqt  \0\0\0\0']]) assert.equal((await admin('PUT', 'upload/' + k, Buffer.from(b, 'latin1'))).status, 400, b);
  const jpg = Buffer.concat([Buffer.from([255, 216, 255, 224]), Buffer.alloc(60)]);
  assert.equal((await admin('PUT', 'upload/video', jpg)).status, 400); assert.equal((await admin('PUT', 'upload/pdf', jpg)).status, 400); assert.equal((await admin('PUT', 'upload/pdf', Buffer.from('<script>alert(1)</script>%PDF-'))).status, 400);
  const cv = Buffer.from('%PDF-1.4\n1 0 obj'); assert.equal((await admin('PUT', 'upload/image', cv)).status, 400); const doc = (await (await admin('PUT', 'upload/pdf', cv)).json()).name;
  const d = await call('GET', '/media/' + doc); assert.equal(d.headers.get('content-disposition'), 'attachment'); assert.equal(d.headers.get('content-type'), 'application/pdf'); await d.arrayBuffer();
  const { name } = await (await admin('PUT', 'upload/image', jpg)).json(); assert.match(name, /^[a-f0-9]{32}\.jpg$/);
  const r = await call('GET', '/media/' + name); assert.equal(r.headers.get('content-type'), 'image/jpeg'); await r.arrayBuffer();
  assert.equal((await call('GET', '/media/' + name, null, { Range: 'bytes=0-3' })).status, 206); assert.equal((await call('GET', '/media/' + name, null, { Range: 'bytes=999-' })).status, 416);
  if (!CLOUD) assert.equal(fs.readdirSync(path.join(dir, 'uploads')).some(f => f.endsWith('.part')), false);
});
test('large videos arrive in pieces, only from the owner', { skip: !CLOUD }, async () => {
  const { piece } = await (await admin('GET', 'state')).json(); assert.ok(piece > 5e6);
  const film = Buffer.concat([Buffer.from('\0\0\0\x18ftypmp42', 'latin1'), crypto.randomBytes(piece + 5e6)]);
  assert.equal((await admin('PUT', 'upload/video', film)).status, 413, 'too big for one go');
  assert.equal((await call('PUT', '/api/admin/upload/video?start=1', film.subarray(0, piece))).status, 401); assert.equal((await admin('PUT', 'upload/video?start=1', Buffer.from('<html>not a film</html>'))).status, 400);
  const a = await (await admin('PUT', 'upload/video?start=1', film.subarray(0, piece))).json(), at = `upload/video?key=${a.key}&id=${encodeURIComponent(a.id)}&part=2`;
  assert.equal((await call('PUT', '/api/admin/' + at, film.subarray(piece))).status, 401); assert.equal((await admin('PUT', 'upload/video?key=../x&id=1&part=2', film.subarray(piece))).status, 400);
  const b = await (await admin('PUT', at, film.subarray(piece))).json(), done = await admin('POST', at, { parts: [a.etag, b.etag] }); assert.equal(done.status, 200);
  const { name } = await done.json(), back = await call('GET', '/media/' + name); assert.equal(back.headers.get('content-type'), 'video/mp4'); assert.ok(Buffer.from(await back.arrayBuffer()).equals(film), 'the same film comes back');
  const cut = await call('GET', '/media/' + name, null, { Range: 'bytes=100-199' }); assert.equal(cut.headers.get('content-range'), `bytes 100-199/${film.length}`); assert.ok(Buffer.from(await cut.arrayBuffer()).equals(film.subarray(100, 200)));
});
test('the content door on Cloudflare stays shut', { skip: !CLOUD }, async () => {
  assert.equal((await (await call('POST', '/api/load', { code: CODE, content: {} })).json()).ok, false, 'closed once a password exists');
});
test('oversized and broken requests are refused calmly', async () => {
  assert.equal((await call('POST', '/api/enquiries', { name: 'a'.repeat(50000), contact: 'a@b.co' })).status, 413);
  const r = await fetch(BASE + '/api/enquiries', { method: 'POST', headers: { Origin: BASE, 'Content-Type': 'application/json' }, body: '{bad' }); assert.equal(r.status, 400); assert.doesNotMatch(await r.text(), /at |Error|node/);
  assert.equal((await call('POST', '/')).status, 405);
});
test('a booking takes a name and a real email, and nothing else', async () => {
  const { slots } = await (await call('GET', '/api/calls')).json(), b = { name: 'Detail <b>Test</b>', contact: 'd@example.com', starts: slots.at(-1) };
  for (const bad of [{ contact: '+442079460000' }, { name: '' }, { link: 'https://evil.com' }]) assert.equal((await call('POST', '/api/calls', { ...b, ...bad })).status, 400, JSON.stringify(bad));
  const r = await call('POST', '/api/calls', b); assert.equal(r.status, 200); assert.equal((await r.json()).link, '');
  const row = (await (await admin('GET', 'all')).json()).bookings.find(x => x.contact === b.contact); assert.equal(row.name, b.name); assert.equal(row.link, null);
  await admin('DELETE', 'bookings/' + row.id);
});
test('a call can only be booked at an open time, once', async () => {
  const { slots } = await (await call('GET', '/api/calls')).json(); assert.ok(slots.length); const b = { name: 'A', contact: 'a@b.co' };
  for (const t of slots.slice(0, 20)) { const h = new Date(t).getUTCHours() + 1; assert.ok(h >= 8 && h < 23, 'inside Lagos hours'); assert.ok(![0, 6].includes(new Date(t).getUTCDay())); }
  assert.equal((await call('POST', '/api/calls', { ...b, starts: '2020-01-01T10:00:00.000Z' })).status, 409);
  const two = await Promise.all([1, 2].map(() => call('POST', '/api/calls', { ...b, starts: slots[0] }))); assert.deepEqual(two.map(r => r.status).sort(), [200, 409]);
});
test('two-step login works, and a code cannot be used twice', async () => {
  const { secret, qr } = await (await admin('POST', 'two-step/start', { password: PW })).json(), step = Math.floor(Date.now() / 30000);
  assert.equal((await admin('POST', 'two-step/start', { password: 'wrong' })).status, 400);
  assert.equal(qr.length, 37);
  const on = await admin('POST', 'two-step/confirm', { password: PW, code: auth.totpAt(secret, step) }); assert.equal(on.status, 200);
  const { codes } = await on.json(); assert.equal(new Set(codes).size, 8);
  assert.equal((await (await call('POST', '/api/admin/login', { password: PW })).json()).need_code, true, 'password alone is not enough');
  assert.equal((await call('POST', '/api/admin/login', { password: PW, code: auth.totpAt(secret, step) })).status, 401, 'used code');
  assert.equal((await call('POST', '/api/admin/login', { password: PW, code: auth.totpAt(secret, step + 1) })).status, 200);
  assert.equal((await call('POST', '/api/admin/login', { password: 'wrong', code: codes[0] })).status, 401, 'a backup code alone is not enough');
  assert.equal((await call('POST', '/api/admin/login', { password: PW, code: '00000-00000' })).status, 401);
  assert.equal((await call('POST', '/api/admin/login', { password: PW, code: codes[0] })).status, 200);
  assert.equal((await call('POST', '/api/admin/login', { password: PW, code: codes[0] })).status, 401, 'used backup code');
  assert.equal((await (await admin('GET', 'state')).json()).codes, 7);
  assert.ok(!(await (await admin('GET', 'all')).text()).includes('backup":'), 'fingerprints stay on the server');
  assert.equal((await admin('POST', 'two-step/off', { password: PW, code: codes[0] })).status, 400);
  assert.equal((await admin('POST', 'two-step/off', { password: PW, code: codes[1] })).status, 200);
  assert.equal((await admin('GET', 'state')).status, 200);
});
test('logging out ends the session for good', async () => {
  assert.equal((await admin('GET', 'all')).status, 200); await admin('POST', 'logout'); assert.equal((await admin('GET', 'all')).status, 401);
});
test('bots and floods are slowed down', async () => {
  let last; for (let i = 0; i < 10; i++) last = (await call('POST', '/api/admin/login', { password: 'guess' + i })).status; assert.equal(last, 429);
  for (let i = 0; i < 8; i++) last = (await call('POST', '/api/enquiries', { name: 'a', contact: 'a@b.co' })).status; assert.equal(last, 429);
});
test('a public address without https is refused', { skip: CLOUD }, () => new Promise(ok => { const p = spawn('node', ['server.js'], { cwd: root, env: { ...process.env, HOST: '0.0.0.0', PORT: 4878, DATA_DIR: dir, SITE_URL: '' } }); p.on('exit', c => { assert.notEqual(c, 0); ok(); }); }));
test('two-step codes match the published standard', () => assert.equal(auth.totpAt('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', Math.floor(1111111109 / 30)), '081804'));
