// The Overview page with its charts, and the bell. Everything is built from elements and plain text.
const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, props = {}, ...kids) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(props)) e.setAttribute(k, v); e.append(...kids); return e; };
const ICONS = { mail: 'M3 6h18v12H3zM3 7l9 7 9-7', call: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5', page: 'M6 3h9l4 4v14H6zM14 3v5h5', todo: 'M4 4h16v16H4zM8 12l3 3 5-6', bell: 'M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9M10 20a2.2 2.2 0 0 0 4 0' };
const icon = n => svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('path', { d: ICONS[n] }));
const day = (d, o) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', ...o });
const ago = t => { if (!t) return ''; const m = Math.round((Date.now() - new Date(t)) / 6e4); return m < 2 ? 'Just now' : m < 60 ? `${m} minutes ago` : m < 120 ? '1 hour ago' : m < 1440 ? `${Math.floor(m / 60)} hours ago` : m < 2880 ? 'Yesterday' : new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); };
const nations = new Intl.DisplayNames(['en'], { type: 'region' }), nation = c => { try { return nations.of(c); } catch { return c; } };
const people = n => `${n} ${n === 1 ? 'visitor' : 'visitors'}`;

export function bell(el, list, { open, read }) {
  const count = el('span', { className: 'count' }), btn = el('button', { type: 'button', className: 'bell', 'aria-expanded': 'false' }, icon('bell'), count), body = el('div', {});
  const clear = el('button', { type: 'button', textContent: 'Mark all as read', onclick: () => mark(list.filter(n => n.fresh)) }), box = el('div', { className: 'drop', hidden: true, role: 'region', 'aria-label': 'Notifications' }, el('header', {}, el('h2', { textContent: 'Notifications' }), clear), body), wrap = el('div', { className: 'belly' }, btn, box);
  const show = v => { box.hidden = !v; btn.setAttribute('aria-expanded', v); };
  const mark = l => { l.forEach(n => { n.fresh = false; }); paint(); return l.length ? read(l.map(n => n.id)) : null; };
  const row = n => el('button', { type: 'button', className: 'item' + (n.fresh ? ' new' : ''), onclick: async () => { if (n.fresh) await mark([n]); show(false); open(n.go); } }, el('span', {}, icon(n.icon)), el('span', {}, el('b', { textContent: n.title }), el('small', { textContent: [n.text, ago(n.at)].filter(Boolean).join(', ') })));
  function paint() {
    const n = list.filter(x => x.fresh).length; count.textContent = n > 99 ? '99+' : n; count.hidden = clear.hidden = !n; btn.setAttribute('aria-label', n ? `Notifications, ${n} new` : 'Notifications');
    const part = (t, l) => l.length ? [el('h3', { textContent: t }), ...l.map(row)] : [], todo = list.filter(x => x.icon === 'todo'), news = list.filter(x => x.icon !== 'todo');
    body.replaceChildren(...part('New', news.filter(x => x.fresh)), ...part('Reminders', todo), ...part('Earlier', news.filter(x => !x.fresh)), ...(list.length ? [] : [el('p', { className: 'none', textContent: 'Nothing new. Messages, booked calls and job page visits show here.' })]));
  }
  btn.onclick = () => show(box.hidden);
  document.addEventListener('pointerdown', e => { if (!wrap.contains(e.target)) show(false); }); wrap.addEventListener('keydown', e => { if (e.key === 'Escape' && !box.hidden) { show(false); btn.focus(); } });
  wrap.update = l => { list = l; paint(); }; paint(); return wrap;
}

function bars(el, rows, empty, pic) {
  if (!rows.length) return el('p', { className: 'none', textContent: empty });
  const max = Math.max(...rows.map(r => r.n));
  return el('ul', { className: 'bars' + (pic ? ' pic' : '') }, rows.map(r => { const b = el('i'); b.style.width = r.n / max * 100 + '%'; return el('li', { title: `${r.name}: ${r.n}` }, pic && (r.poster ? el('img', { src: '/media/' + r.poster, alt: '', loading: 'lazy' }) : el('em')), el('span', { className: 'n', textContent: r.name }), el('span', { className: 'v', textContent: r.n }), b); }));
}
function chart(el, a) {
  const box = el('div', { className: 'plot' }), tip = el('div', { className: 'tip', hidden: true });
  const draw = () => {
    const W = box.clientWidth; if (!W) return; const H = 230, L = 34, B = 26, T = 12, R = 6, peak = Math.max(...a.map(x => x.n), 1), step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1e3, 2e3, 5e3, 1e4, 5e4].find(s => s * 4 >= peak) || peak, max = Math.ceil(peak / step) * step;
    const x = i => L + (W - L - R) * i / (a.length - 1), y = v => T + (H - T - B) * (1 - v / max), line = a.map((p, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p.n).toFixed(1)).join(''), n = W < 500 ? 3 : 5;
    const text = (t, p) => { const e = svg('text', p); e.textContent = t; return e; }, s = svg('svg', { role: 'img', 'aria-label': 'Visitors each day' });
    for (let v = 0; v <= max; v += step) s.append(svg('line', { class: 'rule', x1: L, x2: W - R, y1: y(v), y2: y(v) }), text(v, { x: L - 8, y: y(v) + 4, 'text-anchor': 'end' }));
    s.append(svg('path', { class: 'fill', d: `${line}L${x(a.length - 1)} ${y(0)}L${x(0)} ${y(0)}Z` }), svg('path', { class: 'line', d: line }));
    for (let k = 0; k < n; k++) { const i = Math.round(k * (a.length - 1) / (n - 1)); s.append(text(day(a[i].d), { x: x(i), y: H - 4, 'text-anchor': k ? k === n - 1 ? 'end' : 'middle' : 'start' })); }
    const rule = svg('line', { class: 'here', y1: T, y2: y(0) }), dot = svg('circle', { r: 5 }), mark = svg('g', { visibility: 'hidden' }, rule, dot); s.append(mark); box.replaceChildren(s, tip);
    box.onpointermove = e => { const i = Math.max(0, Math.min(a.length - 1, Math.round((e.clientX - box.getBoundingClientRect().left - L) / (W - L - R) * (a.length - 1)))), p = a[i]; mark.setAttribute('visibility', 'visible'); rule.setAttribute('x1', x(i)); rule.setAttribute('x2', x(i)); dot.setAttribute('cx', x(i)); dot.setAttribute('cy', y(p.n)); tip.hidden = false; tip.style.left = Math.max(62, Math.min(W - 62, x(i))) + 'px'; tip.replaceChildren(el('b', { textContent: people(p.n) }), day(p.d, { weekday: 'short' })); };
    box.onpointerleave = () => { tip.hidden = true; mark.setAttribute('visibility', 'hidden'); };
  };
  new ResizeObserver(draw).observe(box); return box;
}
let days = 30;
export function overview(el, main, { head, site, load, audit, when }) {
  const body = el('div', { className: 'stats' }), pick = el('div', { className: 'range', role: 'group', 'aria-label': 'Period' }, [7, 30, 90].map(d => el('button', { type: 'button', textContent: `${d} days`, 'aria-pressed': d === days, onclick: () => { days = d; [...pick.children].forEach((b, i) => b.setAttribute('aria-pressed', [7, 30, 90][i] === d)); show(); } })));
  const card = (t, note, content, full) => el('section', { className: 'box' + (full ? ' full' : '') }, el('h2', { textContent: t }), note && el('p', { textContent: note }), content);
  async function show() {
    const want = days, s = await load(want); if (!s || want !== days) return; const b = s.before, top = s.series.reduce((x, y) => y.n > x.n ? y : x);
    const tile = (t, n, was) => { const c = n - was; return el('div', {}, el('dt', { textContent: t }), el('dd', { textContent: n.toLocaleString() }, el('small', { textContent: b ? c ? `${Math.abs(c)} ${c > 0 ? 'more' : 'fewer'} than the ${want} days before` : `Same as the ${want} days before` : `In the last ${want} days` }))); };
    const th = t => el('th', { textContent: t, scope: 'col' }), td = t => el('td', { textContent: t });
    body.replaceChildren(el('dl', { className: 'tiles' }, tile('Visitors', s.now.visitors, b?.visitors), tile('Videos played', s.now.plays, b?.plays), tile('CV downloads', s.now.cv, b?.cv), tile('People who contacted you', s.now.contacts, b?.contacts)),
      el('div', { className: 'cards' },
        card('Visitors each day', s.start ? `${top.n ? `Busiest day: ${day(top.d, { weekday: 'short' })}, with ${people(top.n)}. ` : ''}Counting since ${day(s.start, { year: 'numeric' })}. Your own visits are left out while you are logged in.` : 'No visits yet. The first one will show here. Your own visits are left out while you are logged in.', chart(el, s.series), true),
        card('Most played videos', 'Times a video was played', bars(el, s.videos, 'No plays yet.', true)), card('Where visitors come from', 'The site or app they clicked your link on', bars(el, s.sources, 'No visits yet.')),
        card('Job pages', 'See if employers open the link you sent, and what they do next', el('div', { className: 'scroll' }, el('table', {}, el('thead', {}, el('tr', {}, ['Page', 'Visitors', 'Videos played', 'CV downloads', 'Last opened'].map(th))), el('tbody', {}, s.jobs.map(j => el('tr', {}, td(j.title), td(j.visitors), td(j.plays), td(j.cv), td(ago(j.last) || 'Not yet')))))), true),
        card('AI assistants and search engines', 'Times each one read your pages, so it can recommend you', bars(el, s.readers, 'None yet. This starts once the site is online.')), card('How people contact you', 'Buttons pressed, messages and booked calls', bars(el, Object.entries(s.now.reach).map(([name, n]) => ({ name, n })).filter(r => r.n).sort((x, y) => y.n - x.n), 'No one yet.')),
        card('Countries', 'Where your visitors are', bars(el, s.countries.map(c => ({ ...c, name: c.name === 'Other' ? c.name : nation(c.name) })), 'Shows once the site is online.')), card('Your site now', '', el('div', { className: 'now' }, [['videos', 'Videos'], ['brands', 'Brands'], ['reviews', 'Reviews'], ['jobs', 'Job pages']].map(([k, t]) => el('div', {}, el('b', { textContent: s.site[k] }), el('span', { textContent: t }))))),
        card('Videos in each category', '', bars(el, s.categories, 'No videos yet.')), card('Recent activity', '', el('table', { className: 'log' }, el('tbody', {}, audit.slice(0, 8).map(a => el('tr', {}, td(when(a.at)), td(a.action + (a.detail ? `: ${a.detail}` : '')))))))));
  }
  main.append(head('Overview', pick, site()), body); show();
}
