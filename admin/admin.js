// The page is built only from elements and plain text, so nothing a visitor
// types into a form can ever run as code in here.
import { bell, overview } from './stats.js';
const $ = q => document.querySelector(q);
const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (v === undefined || v === null) continue; k.includes('-') || k === 'role' ? e.setAttribute(k, v) : e[k] = v; }
  e.append(...kids.flat().filter(k => k !== null && k !== undefined && k !== false)); return e;
};
const app = $('#app'); let csrf = '', piece = 0, S, view = 'home', editing = null, filter = 0, two = false, codesLeft = 0, dirty = false;
const media = n => '/media/' + n;
let tt; const toast = (t, bad) => { const b = $('#toast'); b.textContent = t; b.className = 'on' + (bad ? ' bad' : ''); clearTimeout(tt); tt = setTimeout(() => { b.className = ''; }, bad ? 6000 : 2400); };
const logo = () => el('div', { className: 'logo', role: 'img', 'aria-label': 'djesfilms' }, el('img', { src: '/img/logo.png', alt: '' }), el('i'));

async function api(method, url, body) {
  const r = await fetch('/api/admin/' + url, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), 'X-CSRF': csrf, 'X-Door': location.pathname.replace(/\/$/, '') }, body: body ? JSON.stringify(body) : undefined }).catch(() => null);
  const o = r && await r.json().catch(() => null);
  if (!r) throw new Error('The site is not running. Start it and try again.');
  if (r.status === 401 && S) { S = null; start(); }
  if (!r.ok) throw new Error(o?.error || 'Something went wrong. Try again.');
  return o;
}
const attempt = async (fn, done) => { try { const r = await fn(); if (done) toast(done); return r ?? true; } catch (e) { toast(e.message, true); return null; } };
let ring; // the bell on screen
// Looks for news once a minute while the dashboard is open and in view.
setInterval(async () => { if (!S || document.hidden) return; try { S.notes = (await api('GET', 'notes')).notes; ring?.update(S.notes); } catch {} }, 60e3);
const reload = async () => { S = await api('GET', 'all'); draw(); };

// ------------------------------------------------------------------ log in
async function start() {
  const st = await api('GET', 'state').catch(e => ({ err: e.message }));
  if (st.in) { csrf = st.csrf; two = st.two; codesLeft = st.codes; piece = st.piece; await reload(); return; }
  gate(st.setup, st.err, st.cloud);
}
function gate(setup, problem, cloud) {
  const err = el('p', { className: 'err', role: 'alert', textContent: problem || '' });
  const pw = el('input', { type: 'password', name: 'password', autocomplete: setup ? 'new-password' : 'current-password', required: true });
  const again = el('input', { type: 'password', autocomplete: 'new-password' }), code = el('input', { type: 'text', autocomplete: 'off', spellcheck: false });
  const otp = el('input', { type: 'text', inputMode: 'numeric', autocomplete: 'one-time-code', maxLength: 12 }), otpL = el('label', { hidden: true }, 'Six-digit code from your authenticator app', otp, el('small', { textContent: 'Phone lost? Type one of your backup codes instead.' }));
  const go = el('button', { className: 'btn', textContent: setup ? 'Create password' : 'Log in' });
  const f = el('form', { onsubmit: async e => {
    e.preventDefault(); err.textContent = '';
    if (setup && pw.value !== again.value) { err.textContent = 'The two passwords are different.'; return; }
    go.disabled = true;
    try {
      const o = await api('POST', setup ? 'setup' : 'login', setup ? { code: code.value, password: pw.value } : { password: pw.value, ...(otp.value ? { code: otp.value } : {}) });
      if (o.need_code) { otpL.hidden = false; otp.focus(); } else { view = 'home'; await start(); }
    } catch (x) { err.textContent = x.message; } finally { go.disabled = false; }
  } }, logo(), el('h1', { textContent: setup ? 'Choose your password' : 'Log in' }),
    el('p', { textContent: setup ? `The setup code is in the file data/${cloud ? 'cloudflare-' : ''}setup-code.txt, inside the site folder on your computer. It proves this site is yours.` : 'This dashboard is only for you.' }),
    setup && el('label', {}, 'Setup code', code), el('label', {}, setup ? 'New password' : 'Password', pw, setup && el('small', { textContent: 'At least 12 characters. A few unrelated words work well.' })), setup && el('label', {}, 'Password again', again), otpL, go, err);
  app.replaceChildren(el('div', { className: 'gate' }, f)); (setup ? code : pw).focus();
}

// ------------------------------------------------------------------- frame
const leave = () => !dirty || confirm('You have changes that are not saved. Leave without saving?');
function go(v) { if (!leave()) return; dirty = false; view = v; editing = null; draw(); scrollTo(0, 0); }
addEventListener('beforeunload', e => { if (dirty) e.preventDefault(); });
function draw() {
  const link = (id, label, n) => el('button', { onclick: () => go(id), 'aria-current': view === id ? 'page' : null }, label, n ? el('em', { textContent: n }) : null);
  const side = el('nav', { className: 'side', 'aria-label': 'Dashboard' }, logo(), link('home', 'Overview'), link('enquiries', 'Enquiries', S.enquiries.filter(e => e.status === 'new').length), link('bookings', 'Booked calls', S.bookings.filter(b => b.status === 'booked' && b.starts > new Date().toISOString()).length), el('hr'),
    ...Object.entries(S.schema).map(([k, c]) => link(k, c.label)), el('hr'), ...Object.entries(S.groups).map(([k, c]) => link(k, c.label)), el('hr'), link('security', 'Security'),
    el('button', { onclick: async () => { if (leave() && await attempt(() => api('POST', 'logout'))) { dirty = false; S = null; start(); } } }, 'Log out'));
  const main = el('main', {}); const head = (t, ...a) => el('div', { className: 'head' }, el('div', {}, el('button', { className: 'btn line nav', textContent: 'Menu', onclick: () => side.classList.toggle('on') }), el('h1', { textContent: t })), el('div', {}, ...a, ring = bell(el, S.notes, { open: async v => { if (!leave()) return; dirty = false; if (await attempt(reload)) { view = v; editing = null; draw(); scrollTo(0, 0); } }, read: ids => attempt(() => api('POST', 'notes', { ids })) })));
  const site = () => el('a', { className: 'btn line', href: '/', target: '_blank', rel: 'noopener', textContent: 'View site' });
  let panel = null;
  if (view === 'home') home(main, head, site); else if (view === 'enquiries' || view === 'bookings') inbox(main, head); else if (S.schema[view]) panel = list(main, head, site); else if (S.groups[view]) settings(main, head, site); else security(main, head);
  main.addEventListener('click', e => { if (!e.target.closest('.nav')) side.classList.remove('on'); });
  app.replaceChildren(el('div', { className: 'shell' + (panel ? ' edit' : '') }, side, main, panel || ''));
}
const when = t => new Date(t).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
function home(main, head, site) {
  overview(el, main, { head, site, when, audit: S.audit, load: d => attempt(() => api('GET', 'stats/' + d)) });
}

// ------------------------------------------------------------------- inbox
function inbox(main, head) {
  const calls = view === 'bookings', rows = S[view];
  main.append(head(calls ? 'Booked calls' : 'Enquiries'));
  if (!rows.length) return main.append(el('p', { className: 'empty', textContent: calls ? 'Calls people book on your site will appear here.' : 'Messages from your site will appear here, even if the person never sends the WhatsApp message.' }));
  for (const r of rows) {
    const st = el('select', { 'aria-label': 'Status', onchange: async () => { if (await attempt(() => api('PUT', `${view}/${r.id}`, { status: st.value }), 'Status saved')) reload(); else st.value = r.status; } }, S.inbox[view].map(x => el('option', { value: x, textContent: x[0].toUpperCase() + x.slice(1), selected: x === r.status })));
    const mail = /@/.test(r.contact), d = r.contact.replace(/\D/g, '');
    const reach = el('a', mail ? { href: 'mailto:' + encodeURIComponent(r.contact).replace('%40', '@') } : { href: 'https://wa.me/' + d, target: '_blank', rel: 'noopener noreferrer' }, r.contact);
    const foot = r.link && /^https:\/\//.test(r.link) ? el('a', { href: r.link, target: '_blank', rel: 'noopener noreferrer nofollow', textContent: r.link }) : '';
    const info = calls ? [['Call time', when(r.starts) + ' (your time)'], ['Length', r.minutes + ' minutes'], ['Call link', r.link && /^https:\/\//.test(r.link) ? foot : ''], ['Email', reach], ['Their time zone', r.visitor_zone], ['Booked on', when(r.created)]] : [['Reach them at', reach], ['Needs', r.need], ['Budget', r.budget], ['Needed by', r.due], ['Footage', foot], ['Message', r.message], ['Chose', r.channel === 'whatsapp' ? 'WhatsApp' : 'Email or phone'], ['Received', when(r.created)]];
    main.append(el('div', { className: 'box card' }, el('div', { className: 'top' }, el('h2', { textContent: r.name }), st), el('dl', {}, info.filter(x => x[1]).flatMap(([k, v]) => [el('dt', { textContent: k }), el('dd', {}, v)])),
      el('div', { className: 'actions' }, el('span'), el('button', { className: 'btn line bad', textContent: 'Delete', onclick: async () => { if (confirm(`Delete the ${calls ? 'call' : 'message'} from ${r.name}? This cannot be undone.`) && await attempt(() => api('DELETE', `${view}/${r.id}`), 'Deleted')) reload(); } }))));
  }
}

// ------------------------------------------------------- lists and editing
const label = (f, v) => f.type === 'ref' ? (S.data[f.to].find(x => x.id === v)?.[S.schema[f.to].title] || 'None') : v;
function list(main, head, site) {
  const name = view, c = S.schema[name], all = S.data[name], isP = name === 'projects', rows = isP && filter ? all.filter(p => p.category_id === filter) : all;
  const open = id => { if (leave()) { dirty = false; editing = id; draw(); } };
  main.append(head(c.label, site(), el('button', { className: 'btn', textContent: `Add ${c.one}`, onclick: () => open('new') })));
  if (c.help) main.append(el('p', { className: 'sub', textContent: c.help }));
  if (isP) main.append(el('div', { className: 'tabs', role: 'group', 'aria-label': 'Filter by category' }, [{ id: 0, name: 'All' }, ...S.data.categories].map(k => el('button', { textContent: k.name, 'aria-pressed': filter === k.id, onclick: () => { filter = k.id; draw(); } }))));
  main.append(el('div', { className: 'row cols' }, el('span', { className: 'grip' }), c.thumb && el('span', { className: 'thumb' }), el('span', { className: 'name', textContent: c.one[0].toUpperCase() + c.one.slice(1) }), c.columns.map(k => el('span', { className: 'col' + (c.fields[k].type === 'bool' ? ' sw' : ''), textContent: { home: 'Main page', brand: 'Client', featured: 'First', mono: 'One colour', visible: 'Visible', show_price: 'Price' }[k] || c.fields[k].label })), el('span', { className: 'moves' })));
  const save = async ids => { const pos = all.map(x => x.id); if (rows !== all) { const set = new Set(ids); let i = 0; ids = pos.map(x => set.has(x) ? ids[i++] : x); } if (await attempt(() => api('POST', `items/${name}/order`, { ids }), 'Order saved')) reload(); };
  const move = (from, to) => { const ids = rows.map(r => r.id); ids.splice(to, 0, ...ids.splice(from, 1)); save(ids); };
  let from = null;
  rows.forEach((r, i) => {
    const title = r[c.title];
    main.append(el('div', { className: 'row' + (editing === r.id ? ' on' : ''), draggable: true, ondragstart(e) { from = i; this.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; }, ondragend() { this.classList.remove('drag'); }, ondragover(e) { if (from !== null) { e.preventDefault(); this.classList.add('over'); } }, ondragleave() { this.classList.remove('over'); }, ondrop(e) { e.preventDefault(); this.classList.remove('over'); if (from !== null && from !== i) move(from, i); } },
      el('span', { className: 'grip', textContent: '⋮⋮', 'aria-hidden': 'true' }), c.thumb && (r[c.thumb] ? el('img', { className: 'thumb', src: media(r[c.thumb]), alt: '', loading: 'lazy', draggable: false }) : el('span', { className: 'thumb' })),
      el('button', { className: 'name', onclick: () => open(r.id) }, title, isP && r.spec ? el('small', { textContent: 'Spec video' }) : null),
      c.columns.map(k => { const f = c.fields[k]; return f.type === 'bool' ? el('span', { className: 'col sw' }, el('input', { type: 'checkbox', checked: !!r[k], 'aria-label': `${f.label}: ${title}`, onchange: async e => { if (await attempt(() => api('PUT', `items/${name}/${r.id}`, { [k]: e.target.checked }), 'Saved')) r[k] = +e.target.checked; else e.target.checked = !!r[k]; } })) : el('span', { className: 'col', textContent: label(f, r[k]) }); }),
      el('span', { className: 'moves' }, el('button', { textContent: '↑', 'aria-label': `Move ${title} up`, disabled: !i, onclick: () => move(i, i - 1) }), el('button', { textContent: '↓', 'aria-label': `Move ${title} down`, disabled: i === rows.length - 1, onclick: () => move(i, i + 1) }))));
  });
  if (!rows.length) main.append(el('p', { className: 'empty', textContent: `Nothing here yet. Add your first ${c.one}.` }));
  if (editing === null) return null;
  const isNew = editing === 'new', row = isNew ? Object.fromEntries(Object.entries(c.fields).map(([k, f]) => [k, f.type === 'bool' ? f.def : f.type === 'choice' ? f.options[0] : k === 'category_id' ? filter || S.data.categories[0]?.id : ''])) : all.find(x => x.id === editing);
  if (!row) { editing = null; return null; }
  const form = build(c.fields, row), btn = el('button', { className: 'btn', textContent: isNew ? `Add ${c.one}` : 'Save changes' });
  return el('form', { className: 'panel', 'aria-label': 'Edit', onsubmit: async e => {
    e.preventDefault(); if (form.busy()) return toast('Wait for the upload to finish.', true); btn.disabled = true;
    const o = await attempt(() => isNew ? api('POST', `items/${name}`, form.values()) : api('PUT', `items/${name}/${row.id}`, form.values()), isNew ? 'Added' : 'Saved'); btn.disabled = false;
    if (o) { dirty = false; editing = isNew ? o.id : editing; reload(); }
  } }, el('h2', { textContent: isNew ? `New ${c.one}` : `Edit ${c.one}` }), form.nodes, name === 'jobs' && !isNew && el('div', { className: 'actions' }, el('button', { type: 'button', className: 'btn line', textContent: 'Copy link', onclick: () => attempt(() => navigator.clipboard.writeText(`${location.origin}/for/${row.slug}`), 'Link copied') }), el('a', { className: 'btn line', href: '/for/' + row.slug, target: '_blank', rel: 'noopener', textContent: 'See the page' })),
    el('div', { className: 'actions' }, btn, el('button', { type: 'button', className: 'btn line', textContent: 'Close', onclick: () => open(null) }),
    !isNew && el('button', { type: 'button', className: 'btn line bad', textContent: 'Delete', onclick: async () => { if (confirm(`Delete “${row[c.title]}”? This cannot be undone.`) && await attempt(() => api('DELETE', `items/${name}/${row.id}`), 'Deleted')) { dirty = false; editing = null; reload(); } } })));
}
function settings(main, head, site) {
  const g = S.groups[view], form = build(g.fields, S.settings), btn = el('button', { className: 'btn', textContent: 'Save changes' });
  main.append(head(g.label, site()), el('form', { className: 'box', onsubmit: async e => { e.preventDefault(); if (form.busy()) return toast('Wait for the upload to finish.', true); btn.disabled = true; const o = await attempt(() => api('PUT', 'settings/' + view, form.values()), 'Saved'); btn.disabled = false; if (o) { dirty = false; reload(); if (view === 'look') { const l = $('link[href^="/theme.css"]'); l.href = '/theme.css?' + Date.now(); } } } }, form.nodes, el('div', { className: 'actions' }, btn)));
}

// ------------------------------------------------------------------ fields
function build(fields, row) {
  const get = {}, set = {}, nodes = []; let busy = 0;
  const touch = () => { dirty = true; };
  for (const [k, f] of Object.entries(fields)) {
    const v = row[k] ?? '', help = f.help ? el('small', { textContent: f.help }) : null; let i;
    if (f.type === 'bool') { i = el('input', { type: 'checkbox', checked: !!v, onchange: touch }); get[k] = () => i.checked; nodes.push(el('label', { className: 'sw' }, el('span', {}, f.label, help), i)); continue; }
    if (['image', 'video', 'pdf'].includes(f.type)) { nodes.push(drop(k, f, v)); continue; }
    if (f.type === 'days') {
      const on = new Set(v || []); get[k] = () => [...on]; nodes.push(el('label', { textContent: f.label }), el('div', { className: 'days', role: 'group', 'aria-label': f.label }, ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d, n) => el('button', { type: 'button', textContent: d, 'aria-pressed': on.has(n), onclick() { on.has(n) ? on.delete(n) : on.add(n); this.setAttribute('aria-pressed', on.has(n)); touch(); } })))); continue;
    }
    if (f.type === 'picks') { nodes.push(picks(k, f, v)); continue; }
    if (f.type === 'area') i = el('textarea', { value: v, rows: Math.min(8, Math.max(3, String(v).split('\n').length + 1)) });
    else if (f.type === 'choice') i = el('select', {}, f.options.map(o => el('option', { value: o, textContent: o[0].toUpperCase() + o.slice(1), selected: o === v })));
    else if (f.type === 'ref') i = el('select', {}, !f.required && el('option', { value: '', textContent: 'None' }), S.data[f.to].map(o => el('option', { value: o.id, textContent: o[S.schema[f.to].title], selected: o.id === v })));
    else if (f.type === 'timezone') i = el('select', {}, [...new Set([v, ...Intl.supportedValuesOf('timeZone')])].map(z => el('option', { value: z, textContent: z.replaceAll('_', ' '), selected: z === v })));
    else i = el('input', { type: { int: 'number', color: 'color', email: 'email', url: 'url', phone: 'tel' }[f.type] || 'text', value: v, min: f.min, max: f.type === 'int' ? f.max : undefined });
    if (f.max && f.type !== 'int' && 'maxLength' in i) i.maxLength = f.max;
    i.oninput = touch; get[k] = () => f.type === 'ref' ? (i.value ? Number(i.value) : null) : i.value; set[k] = x => { i.value = x; };
    nodes.push(el('label', {}, f.label, i, help));
  }
  // An ordered list of videos: add from the menu, then move them up or down.
  function picks(k, f, start) {
    const from = S.data[f.to], c = S.schema[f.to], by = new Map(from.map(x => [x.id, x])), name = x => x.name || x[c.title];
    let ids = []; try { ids = JSON.parse(start || '[]').filter(id => by.has(id)); } catch {}
    get[k] = () => ids; const box = el('ol', { className: 'picks' }), add = el('select', { 'aria-label': 'Add a video', onchange: () => { if (add.value) { ids.push(Number(add.value)); touch(); paint(); } } });
    const move = (i, d) => { ids.splice(i + d, 0, ...ids.splice(i, 1)); touch(); paint(); box.children[i + d]?.querySelector('button:not(:disabled)')?.focus(); };
    const paint = () => {
      box.replaceChildren(...ids.map((id, i) => { const x = by.get(id), n = name(x); return el('li', {}, x[c.thumb] ? el('img', { src: media(x[c.thumb]), alt: '' }) : el('i'), el('span', {}, n, !x.visible && el('small', { textContent: 'Hidden on the site, so it will not show' })),
        el('button', { type: 'button', textContent: '↑', 'aria-label': `Move ${n} up`, disabled: !i, onclick: () => move(i, -1) }), el('button', { type: 'button', textContent: '↓', 'aria-label': `Move ${n} down`, disabled: i === ids.length - 1, onclick: () => move(i, 1) }), el('button', { type: 'button', textContent: '×', 'aria-label': `Remove ${n}`, onclick: () => { ids.splice(i, 1); touch(); paint(); } })); }));
      add.disabled = ids.length >= f.max; add.replaceChildren(el('option', { value: '', textContent: 'Add a video…' }), ...from.filter(x => !ids.includes(x.id)).map(x => el('option', { value: x.id, textContent: name(x) })));
    };
    paint(); return el('div', {}, el('label', { textContent: f.label }), box, add, f.help && el('small', { className: 'help', textContent: f.help }));
  }
  function drop(k, f, start) {
    let name = start; const kind = f.type, box = el('div', { className: 'media' }), pick = el('input', { type: 'file', hidden: true, accept: { image: 'image/jpeg,image/png,image/webp', video: 'video/mp4,video/webm', pdf: 'application/pdf' }[kind] });
    get[k] = () => name; set[k] = x => { name = x; paint(); };
    const paint = pct => box.replaceChildren(...[name && (kind === 'pdf' ? el('a', { href: media(name), textContent: 'See the current PDF' }) : el(kind === 'image' ? 'img' : 'video', { src: media(name), alt: '', controls: kind === 'video', preload: 'metadata' })), el('div', {}, el('button', { type: 'button', className: 'btn line', textContent: name ? 'Replace' : `Choose ${{ image: 'an image', video: 'a video', pdf: 'a PDF' }[kind]}`, onclick: () => pick.click() }), name && el('button', { type: 'button', className: 'btn line', textContent: 'Remove', onclick: () => { name = ''; touch(); paint(); } })), pct !== undefined && el('progress', { max: 1, value: pct, 'aria-label': 'Upload progress' })].filter(Boolean));
    const take = async file => {
      busy++; paint(0);
      try {
        if (kind === 'video') { const m = await peek(file); name = await send(file, 'video', paint); const sh = typeof f.shape === 'string' ? f.shape : (k === 'video' || f.shape) && 'shape'; if (m && sh && set[sh]) set[sh](m.w > m.h ? 'landscape' : 'portrait'); const p = f.poster; if (p && m?.shot && !get[p]()) set[p](await send(m.shot, 'image')); }
        else name = kind === 'pdf' ? await send(file, 'pdf', paint) : await send(await shrink(file), 'image', paint);
        touch(); toast('Uploaded. Save to keep it.');
      } catch (e) { toast(e.message, true); } finally { busy--; paint(); }
    };
    pick.onchange = () => pick.files[0] && take(pick.files[0]);
    box.ondragover = e => e.preventDefault(); box.ondrop = e => { e.preventDefault(); if (e.dataTransfer.files[0]) take(e.dataTransfer.files[0]); };
    paint(); return el('div', {}, el('label', { textContent: f.label }), box, pick, f.help && el('small', { className: 'help', textContent: f.help }));
  }
  return { nodes, busy: () => busy > 0, values: () => Object.fromEntries(Object.entries(get).map(([k, g]) => [k, g()])) };
}
const put = (path, blob, progress) => new Promise((ok, no) => {
  const x = new XMLHttpRequest(); x.open('PUT', '/api/admin/upload/' + path); x.setRequestHeader('X-CSRF', csrf); x.setRequestHeader('Content-Type', 'application/octet-stream');
  if (progress) x.upload.onprogress = e => progress(e.loaded);
  x.onerror = () => no(new Error('The upload stopped. Try again.')); x.onload = () => { let o = {}; try { o = JSON.parse(x.responseText); } catch {} x.status === 200 ? ok(o) : no(new Error(o.error || 'The upload failed. Try again.')); }; x.send(blob);
});
// Some hosts only take large files in pieces. The server says how big a piece may be.
async function send(blob, kind, progress = () => {}) {
  const size = blob.size, to = done => progress(done / size);
  if (!piece || size <= piece) return (await put(kind, blob, to)).name;
  const n = Math.ceil(size / piece), first = await put(kind + '?start=1', blob.slice(0, piece), to), parts = [first.etag], at = `${kind}?key=${first.key}&id=${encodeURIComponent(first.id)}&part=`;
  for (let i = 1; i < n; i++) {
    const cut = blob.slice(i * piece, (i + 1) * piece), go = () => put(at + (i + 1), cut, d => to(i * piece + d));
    parts.push((await go().catch(go)).etag); // one more try if the connection drops
  }
  return (await api('POST', 'upload/' + at + n, { parts })).name;
}
const canvas = (src, w, h, type = 'image/jpeg') => new Promise(done => { const k = Math.min(1, 1920 / Math.max(w, h)), c = el('canvas', { width: Math.round(w * k), height: Math.round(h * k) }); c.getContext('2d').drawImage(src, 0, 0, c.width, c.height); c.toBlob(done, type, .88); });
// Redrawing a photo makes it lighter and removes hidden details such as GPS location.
async function shrink(file) { let b; try { b = await createImageBitmap(file); } catch { throw new Error('Upload a JPG, PNG or WebP image.'); } return canvas(b, b.width, b.height, file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png'); }
const peek = file => new Promise(done => {
  const v = el('video', { muted: true, preload: 'auto', playsInline: true, src: URL.createObjectURL(file) }), end = r => { clearTimeout(t); URL.revokeObjectURL(v.src); done(r); }, t = setTimeout(() => end(null), 8000);
  v.onerror = () => end(null); v.onloadeddata = () => { v.currentTime = Math.min(2, v.duration / 3); }; v.onseeked = async () => end({ w: v.videoWidth, h: v.videoHeight, shot: await canvas(v, v.videoWidth, v.videoHeight) });
});

// ---------------------------------------------------------------- security
function qrPicture(rows) {
  const n = rows.length + 8, c = el('canvas', { className: 'qr', width: n * 6, height: n * 6, role: 'img', 'aria-label': 'QR code for your authenticator app' }), x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, n * 6, n * 6); x.fillStyle = '#000';
  rows.forEach((r, j) => [...r].forEach((v, i) => { if (v === '1') x.fillRect((i + 4) * 6, (j + 4) * 6, 6, 6); })); return c;
}
const backupCodes = codes => [el('h2', { textContent: 'Save your backup codes' }),
  el('p', { className: 'sub', textContent: 'If you lose your phone, type one of these instead of the six-digit code. Each works once. Keep them somewhere safe that is not your phone. They will not be shown again.' }),
  el('code', { className: 'codes', textContent: codes.join('\n') }),
  el('div', { className: 'actions' }, el('button', { type: 'button', className: 'btn', textContent: 'Copy the codes', onclick: () => attempt(() => navigator.clipboard.writeText(codes.join('\n')), 'Copied') }), el('button', { type: 'button', className: 'btn', textContent: 'I have saved them', onclick: reload }))];
function security(main, head) {
  const pass = (l, a) => el('input', { type: 'password', autocomplete: a, required: true, 'aria-label': l });
  const cur = pass('Current password', 'current-password'), nw = pass('New password', 'new-password'), nw2 = pass('New password again', 'new-password');
  const p2 = pass('Password', 'current-password'), code = el('input', { inputMode: 'numeric', autocomplete: 'one-time-code', maxLength: 12 }), extra = el('div');
  let started = false; const btn = el('button', { className: 'btn', textContent: two ? 'Turn off two-step login' : 'Set up two-step login' });
  main.append(head('Security'),
    el('form', { className: 'box', onsubmit: async e => {
      e.preventDefault(); btn.disabled = true;
      if (two) { if (await attempt(() => api('POST', 'two-step/off', { password: p2.value, code: code.value }), 'Two-step login is off')) { two = false; await reload(); } }
      else if (!started) { const o = await attempt(() => api('POST', 'two-step/start', { password: p2.value })); if (o) { started = true; extra.replaceChildren(el('p', { textContent: 'Scan this with your phone’s camera or an authenticator app, then type the six-digit code it shows. On an iPhone, the Passwords app works. On Android, use Google Authenticator.' }), qrPicture(o.qr), el('p', { className: 'help' }, 'Can’t scan it? ', el('a', { href: o.link, textContent: 'Open it on this device' }), ', or type this key into the app:'), el('code', { textContent: o.secret }), el('label', {}, 'Six-digit code', code)); btn.textContent = 'Turn on'; code.focus(); } }
      else { const o = await attempt(() => api('POST', 'two-step/confirm', { password: p2.value, code: code.value }), 'Two-step login is on'); if (o) { two = true; codesLeft = o.codes.length; e.target.replaceChildren(...backupCodes(o.codes)); return; } }
      btn.disabled = false;
    } }, el('h2', { textContent: two ? 'Two-step login is on' : 'Two-step login' }), el('p', { className: 'sub', textContent: 'Even if someone learns your password, they cannot log in without your phone or Mac.' + (two ? ` Backup codes left: ${codesLeft}. To get new ones, turn it off and on again.` : '') }), el('label', {}, 'Your password', p2), two && el('label', {}, 'Six-digit code, or a backup code', code), extra, el('div', { className: 'actions' }, btn)),
    el('form', { className: 'box', onsubmit: async e => { e.preventDefault(); if (nw.value !== nw2.value) return toast('The two new passwords are different.', true); if (await attempt(() => api('POST', 'password', { current: cur.value, password: nw.value }), 'Password changed. Other devices are logged out')) e.target.reset(); } }, el('h2', { textContent: 'Change password' }), el('label', {}, 'Current password', cur), el('label', {}, 'New password', nw, el('small', { textContent: 'At least 12 characters. A few unrelated words work well.' })), el('label', {}, 'New password again', nw2), el('div', { className: 'actions' }, el('button', { className: 'btn', textContent: 'Change password' }))),
    el('div', { className: 'box' }, el('h2', { textContent: 'Logins and changes' }), el('table', {}, el('tbody', {}, S.audit.map(a => el('tr', {}, el('td', { textContent: when(a.at) }), el('td', { textContent: a.action + (a.detail ? `: ${a.detail}` : '') }), el('td', { textContent: a.ip })))))));
}
start();
