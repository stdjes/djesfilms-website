// The dashboard's sidebar: pages in groups, and a search over everything that can be edited.
export const GROUPS = [
  ['Clients', ['enquiries', 'bookings', 'calls', 'reply']],
  ['Videos', ['projects', 'categories', 'compares', 'portfolio']],
  ['Main page', ['hero', 'experience', 'tools', 'steps', 'packages', 'faqs']],
  ['Reviews and brands', ['testimonials', 'brands']],
  ['Job applications', ['jobs', 'jobinfo']],
  ['Words and design', ['words', 'labels', 'look']],
  ['Settings', ['contact', 'search', 'security']],
];
const OWN = { home: 'Overview', enquiries: 'Video requests', bookings: 'Booked calls', security: 'Security' };
export const nameOf = (S, id) => OWN[id] || S.schema[id]?.label || S.groups[id]?.label;
// A page that is in no group yet still shows, under Settings.
export function groupsOf(S) {
  const placed = new Set(GROUPS.flatMap(g => g[1])), rest = [...Object.keys(S.schema), ...Object.keys(S.groups)].filter(k => !placed.has(k));
  return GROUPS.map(([name, ids], i) => [name, [...ids, ...(i === GROUPS.length - 1 ? rest : [])].filter(id => nameOf(S, id))]);
}
export const groupOf = (S, id) => groupsOf(S).find(g => g[1].includes(id))?.[0];

// Every word typed must be found. Pages come first, then settings, then videos, reviews and the rest.
export function find(S, text) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean); if (!words.length) return [];
  const hit = (...t) => { const all = t.join(' ').toLowerCase(); return words.every(w => all.includes(w)); }, pages = [], fields = [], items = [];
  for (const [group, ids] of groupsOf(S)) for (const id of ids) {
    const page = nameOf(S, id); if (hit(page)) pages.push({ view: id, title: page, where: group });
    for (const f of Object.values(S.groups[id]?.fields || {})) if (hit(f.label, page)) fields.push({ view: id, title: f.label, where: page, field: f.label });
    const c = S.schema[id]; if (c) for (const r of S.data[id] || []) if (hit(r[c.title] || '', r.name || '', r.brand || '')) items.push({ view: id, title: r[c.title] || r.name, where: page, item: r.id });
  }
  return [...pages, ...fields, ...items].slice(0, 12);
}

export function sidebar(el, S, view, { logo, go, counts, logout, scroll = 0 }) {
  const now = groupOf(S, view), badge = n => n ? el('em', { textContent: n }) : null;
  const link = id => el('button', { onclick: () => go(id), 'aria-current': view === id ? 'page' : null }, nameOf(S, id), badge(counts[id]));
  // Only one group is open at a time: opening one closes the last.
  const show = n => groups.forEach((g, i) => { g.lastChild.hidden = i !== n; g.firstChild.setAttribute('aria-expanded', String(i === n)); });
  const groups = groupsOf(S).map(([name, ids], i) => {
    const box = el('div', { className: 'kids', id: 'group' + i, hidden: name !== now }, ids.map(link));
    const head = el('button', { className: 'group', 'aria-expanded': String(name === now), 'aria-controls': box.id, onclick: () => show(box.hidden ? i : -1) }, el('span', { textContent: name }), badge(ids.reduce((n, id) => n + (counts[id] || 0), 0)), el('i', { 'aria-hidden': 'true' }));
    return el('div', { className: 'set' + (name === now ? ' here' : '') }, head, box);
  });
  const list = el('div', { className: 'tree' }, link('home'), groups), found = el('div', { className: 'found', hidden: true, role: 'status' });
  const box = el('input', { type: 'search', placeholder: 'Search', 'aria-label': 'Search the dashboard', autocomplete: 'off', oninput: () => {
    const r = find(S, box.value), on = !!box.value.trim(); list.hidden = on; found.hidden = !on;
    found.replaceChildren(...(r.length ? r.map(x => el('button', { onclick: () => go(x.view, x) }, el('span', {}, x.title, el('small', { textContent: x.where })))) : [el('p', { textContent: 'Nothing found. Try another word.' })]));
  }, onkeydown: e => { if (e.key === 'Escape') { box.value = ''; box.oninput(); } if (e.key === 'Enter') found.querySelector('button')?.click(); } });
  const side = el('nav', { className: 'side', 'aria-label': 'Dashboard' }, logo(), box, list, found, el('button', { className: 'out', textContent: 'Log out', onclick: logout }));
  requestAnimationFrame(() => { side.scrollTop = scroll; }); return side;
}
