import { all, setting } from './db.js';
import { parseEmbed } from './embed.js';
import { facts } from './seo.js';
import { HTTPS } from './config.js';

// Every value from the database goes through esc() before it reaches the page.
const esc = v => String(v ?? '').replace(/[&<>"'`]/g, c => `&#${c.charCodeAt(0)};`);
const lines = v => String(v || '').split('\n').map(x => x.trim()).filter(Boolean);
const media = n => n ? '/media/' + esc(n) : '';

const SOCIAL = {
  instagram: ['Instagram', '<rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><path d="M17 7h.01"/>'],
  facebook: ['Facebook', '<path d="M14 20.500v-7.200h2.700l.5-3.100H14V8.300c0-1 .5-1.700 1.800-1.700h1.500V3.800c-.4-.1-1.200-.2-2.100-.2-2.500 0-4.200 1.500-4.200 4.300v2.300H8.300v3.100H11v7.200z"/>'],
  tiktok: ['TikTok', '<path d="M13.5 3.5v11.7a3.9 3.9 0 1 1-3.9-3.9M13.5 3.5c.3 2.9 2.2 4.8 5 5"/>'],
  youtube: ['YouTube', '<rect x="2.5" y="5.5" width="19" height="13" rx="4"/><path d="M10.3 9.3v5.4l4.5-2.7z"/>'],
  linkedin: ['LinkedIn', '<rect x="3.5" y="3.5" width="17" height="17" rx="3.5"/><path d="M8 11v5.5M8 7.8h.01M12 16.5V11M12 13.4c0-3.2 4.3-3.2 4.3 0v3.1"/>'],
};
// A network with no link yet shows as a faded stand-in on the local copy only, never on the live site.
const socials = s => {
  const out = Object.entries(SOCIAL).filter(([k]) => s[k] || !HTTPS).map(([k, [name, d]]) => {
    const svg = `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
    return s[k] ? `<a href="${esc(s[k])}" target="_blank" rel="noopener noreferrer" aria-label="${name}">${svg}</a>` : `<span title="Add your ${name} link in the dashboard, under Contact and links">${svg}</span>`;
  }).join('');
  return out && `<div class="social">${out}</div>`;
};

const DOODLE = {
  burst: ['0 0 120 120', 'M60 34C61 24 59 14 61 5M82 42C89 33 96 27 103 18M88 62C98 61 107 63 116 60M80 82C88 90 95 96 101 105M37 42C31 33 24 26 16 20M31 63C21 62 13 64 4 61'],
  squig: ['0 0 300 40', 'M4 24C20 2 34 4 46 22S74 38 88 18 116 4 130 22 158 38 172 18 200 4 214 22 242 38 256 18 284 6 296 16'],
  arrow: ['0 0 170 130', 'M8 10C30 70 62 86 84 66S70 24 54 48 82 118 148 104M122 82C132 90 142 97 152 103C142 109 133 116 126 125'],
  under: ['0 0 520 40', 'M6 20C120 6 330 4 512 14C380 14 220 20 118 32C220 26 330 26 420 32'],
  ring: ['0 0 220 110', 'M188 26C140 0 40 4 14 44S60 108 128 102 224 62 198 30 120 6 74 14'],
};
const ICON = {
  meet: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4.500 6h9A2.500 2.500 0 0 1 16 8.500v7a2.500 2.500 0 0 1-2.500 2.500h-9A2.500 2.500 0 0 1 2 15.500v-7A2.500 2.500 0 0 1 4.500 6zM17.500 10.200l3.300-2.500c.5-.4 1.200 0 1.200.6v7.400c0 .6-.7 1-1.200.6l-3.300-2.500z"/></svg>',
  tri: '<svg class="ic tri" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.8c0-1.300 1.400-2.100 2.500-1.400l10.600 6.900c1 .7 1 2.200 0 2.800L9.500 20.500C8.400 21.300 7 20.500 7 19.200z"/></svg>',
  wa: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 20.5l1.3-4.6A8.5 8.5 0 1 1 8.2 19.3z"/><path class="f" d="M9 8.5c0 3.5 3 6.5 6.5 6.5l1-2-2.2-1-.9.9a5 5 0 0 1-2.3-2.3l.9-.9-1-2.2z"/></svg>',
  play: '<span class="play" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M7 4.8c0-1.300 1.400-2.100 2.500-1.400l10.600 6.900c1 .7 1 2.200 0 2.800L9.500 20.500C8.400 21.300 7 20.500 7 19.200z"/></svg></span>',
};

// Icons for the process steps, chosen in the dashboard.
const STEP = {
  send: 'M12 15V4M7.5 8.5 12 4l4.5 4.5M4 14v4.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V14',
  brief: 'M6 3.5h9L19 7.5V20.5H6zM9.5 11h6M9.5 14.5h6M9.5 18h3.5',
  watch: 'M3.5 5h17v12h-17zM10.5 8.5v5l4-2.5zM8 20.5h8',
  refine: 'M4 7h9M17 7h3M4 12h3M11 12h9M4 17h8M16 17h4M15 5v4M9 10v4M14 15v4',
  deliver: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8',
  call: 'M5 4h3.5l1.5 4-2 1.5a11 11 0 0 0 6.5 6.5l1.5-2 4 1.5V19a1.5 1.5 0 0 1-1.5 1.5A15.5 15.5 0 0 1 3.5 5.5 1.5 1.5 0 0 1 5 4z',
};
const initials = n => String(n).split(/\s+/).map(w => [...w][0] || '').slice(0, 2).join('').toUpperCase();

export function theme() {
  const { accent } = setting(), rgb = [1, 3, 5].map(i => parseInt(accent.slice(i, i + 2), 16));
  const lum = c => { const [r, g, b] = c.map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
  const mix = (c, to, a) => c.map((v, i) => Math.round(v * (1 - a) + to[i] * a)), css = c => `rgb(${c.join(' ')})`;
  // Button text is white, so the button gets darker until white is easy to read on it.
  let btn = rgb; for (let a = .05; 1.05 / (lum(btn) + .05) < 4.6 && a < 1; a += .05) btn = mix(rgb, [30, 10, 0], a);
  let line = rgb; for (let a = .05; (lum(line) + .05) / .053 < 5 && a < 1; a += .05) line = mix(rgb, [255, 255, 255], a);
  // On the light theme the same accent is darkened until it reads well on white.
  let ink = rgb; for (let a = .05; 1 / (lum(ink) + .05) < 4.8 && a < 1; a += .05) ink = mix(rgb, [40, 14, 0], a);
  const dark = { u: css(line), ul: css(mix(line, [255, 255, 255], .35)), glow: css(mix(rgb, [120, 50, 10], .3)) }, light = { u: css(mix(rgb, [90, 40, 10], .15)), ul: css(ink), glow: css(mix(rgb, [255, 214, 178], .45)) };
  const vars = f => Object.keys(dark).map(k => `--${k}:${f(k)}`).join(';');
  return `:root{--b1:${css(btn)};--b2:${css(mix(btn, [20, 8, 0], .3))};${vars(k => dark[k])}}@supports(color:light-dark(#000,#fff)){:root{${vars(k => `light-dark(${light[k]},${dark[k]})`)}}}`;
}

const doodler = s => (n, cls) => !s.doodles ? '' : `<svg class="dd ${cls}" viewBox="${DOODLE[n][0]}" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" d="${DOODLE[n][1]}"/></svg>`;
const wa = (s, home) => s.whatsapp ? `href="https://wa.me/${esc(s.whatsapp.slice(1))}" target="_blank" rel="noopener noreferrer"` : `href="${home}#contact"`;
const playable = p => p && (p.video || (p.embed && parseEmbed(p.embed)));
const cvLink = s => s.cv ? `<p class="cv"><a class="btn line" href="${media(s.cv)}" download="${esc(s.cv_name || 'CV')}.pdf">${esc(s.btn_cv)}</a></p>` : '';
const slug = n => String(n).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'videos';

const clipData = (p, cat) => `data-id="${p.id}" data-title="${esc(p.name || p.title)}" data-cat="${esc(cat)}" data-shape="${esc(p.shape)}"${p.brand ? ` data-brand="${esc(p.brand)}"` : ''}${p.story ? ` data-story="${esc(p.story)}"` : ''}${p.role ? ` data-role="${esc(p.role)}"` : ''}${p.year ? ` data-year="${esc(p.year)}"` : ''}${p.edit ? ` data-edit="${esc(p.edit)}"` : ''}${p.impact ? ` data-impact="${esc(p.impact)}"` : ''}${p.spec ? ' data-spec="1"' : ''}${p.video ? ` data-video="${media(p.video)}"` : p.embed ? ` data-embed="${esc(parseEmbed(p.embed))}"${p.preview ? ` data-preview="${media(p.preview)}"` : ''}` : ''}`;

const quoteCard = (q, on, work) => `<figure${on ? ' class="on"' : ''}><blockquote>“${esc(q.quote)}”</blockquote><figcaption>${q.avatar ? `<img src="${media(q.avatar)}" alt="" width="48" height="48" loading="lazy">` : `<i aria-hidden="true">${esc(initials(q.name))}</i>`}<div><b>${esc(q.name)}</b><span>${esc(q.company)}</span>${work && q.work ? `<span class="did">Worked together on ${esc(q.work)}</span>` : ''}</div></figcaption></figure>`;
// The first three reviews in the dashboard stay on top at the front. The rest are placed by length,
// a long one with a short one, so the columns end level. With an odd number the last column holds one.
const cardHeight = q => 134 + 28.5 * Math.ceil((q.quote.length + 2) / 37) + (q.company.length > 36 ? 25 : 0);
export function stacks(quotes) {
  if (quotes.length < 5) return quotes.map(q => [q]);
  const cols = Math.ceil(quotes.length / 2), fixed = Math.min(3, cols);
  // Places: every top from left to right, then every place underneath.
  const place = [...quotes], tall = place.map(cardHeight);
  const cost = () => {
    const h = Array.from({ length: cols }, (_, c) => tall[c] + (tall[c + cols] ?? 0)), max = Math.max(...h);
    // Reviews without a photo lean towards the end, when that costs no space.
    return max * 20 + h.reduce((n, x) => n + (max - x) ** 2 / 50, 0) + place.reduce((n, q, k) => n + (q.avatar ? 0 : (cols - k % cols) * 2 + (k < cols ? 12 : 0)), 0);
  };
  const swap = (a, b) => { [place[a], place[b]] = [place[b], place[a]]; [tall[a], tall[b]] = [tall[b], tall[a]]; };
  let best = cost();
  for (let pass = 0, better = true; better && pass < 30; pass++) {
    better = false;
    for (let a = fixed; a < place.length; a++) for (let b = a + 1; b < place.length; b++) { swap(a, b); const now = cost(); if (now < best - .01) { best = now; better = true; } else swap(a, b); }
  }
  return Array.from({ length: cols }, (_, c) => [place[c], place[c + cols]].filter(Boolean));
}

// The controls that sit on top of a playing clip.
const CONTROLS = '<div class="sounds"><button type="button" class="pause" aria-label="Pause the clips"><svg viewBox="0 0 24 24" aria-hidden="true"><path class="ii" d="M7.6 5h2.6c.5 0 .8.3.8.8v12.4c0 .5-.3.8-.8.8H7.6c-.5 0-.8-.3-.8-.8V5.800c0-.5.3-.8.8-.8zM13.800 5h2.600c.5 0 .8.3.8.8v12.400c0 .5-.3.8-.8.8h-2.600c-.5 0-.8-.3-.8-.8V5.800c0-.5.3-.8.8-.8z"/><path class="go" d="M8 5.300c0-.9 1-1.500 1.800-1l10 6.700c.7.500.7 1.500 0 2l-10 6.700c-.8.500-1.800-.1-1.800-1z"/></svg></button><button type="button" class="big" aria-label="Open this clip large"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M10 20H4v-6M20 4l-6.500 6.500M4 20l6.500-6.500"/></svg></button><input class="seek" type="range" min="0" max="1000" value="0" aria-label="Move through the video"><span class="time" aria-hidden="true"></span><div class="mix"><input class="vol" type="range" min="0" max="100" value="0" aria-label="Volume"><button type="button" class="sound" aria-pressed="false" aria-label="Sound"><svg viewBox="0 0 24 24" aria-hidden="true"><path class="cone" d="M3 9.200v5.600c0 .5.400.9.900.9h3.300l4.700 3.900c.6.500 1.500.1 1.500-.7V5.100c0-.8-.9-1.200-1.500-.7L7.200 8.300H3.900c-.5 0-.9.4-.9.900z"/><path class="wave" d="M16.500 9a4.300 4.300 0 0 1 0 6M19 6.300a8 8 0 0 1 0 11.400"/><path class="mute" d="M16.800 9.600l4.800 4.800M21.600 9.600l-4.800 4.800"/></svg></button></div></div>';

// The frame both pages share: head, menu, footer and the player.
function shell({ site, apple, s, at, title, desc, share, nav, body, job, list, hidden }) {
  const home = at === '/' ? '' : '/', waLink = wa(s, home), url = esc(site) + at;
  const logo = `<a class="logo" href="${home || '#main'}" aria-label="djesfilms, ${home ? 'main page' : 'back to top'}">${s.logo_image ? `<img class="own" src="${media(s.logo_image)}" alt="">` : '<img src="/img/logo.png" alt="" width="142" height="40"><i></i>'}</a>`;
  return `<!doctype html>
<html lang="en"${apple ? ' class="apple"' : ''}>
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:type" content="website"><meta property="og:site_name" content="djesfilms"><meta name="twitter:card" content="summary_large_image">${hidden ? '' : '<meta name="robots" content="max-image-preview:large, max-snippet:-1, max-video-preview:-1">'}<meta property="og:url" content="${url}">${share ? `<meta property="og:image" content="${esc(site)}${media(share)}">` : ''}
<meta name="theme-color" content="#070504"><link rel="canonical" href="${url}">
<link rel="icon" href="/img/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="/theme.css"><link rel="stylesheet" href="/css/site.css">
<script src="/js/theme.js"></script><script src="/js/site.js" defer></script>
${hidden ? '' : facts(site, at, { projects: list, name: title, desc })}
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="top${job ? ' plain' : ''}"><div class="wrap">
${logo}
<nav id="nav" aria-label="Main">${nav.map(x => `<a href="${esc(x[0])}"${x[0] === at ? ' aria-current="page"' : ''}>${esc(x[1])}</a>`).join('')}</nav>
${job ? '' : `<a class="btn small ask" href="${home}#contact">${esc(s.btn_ask)}</a>
`}<button class="theme" type="button" aria-label="Switch theme"><svg viewBox="0 0 24 24" aria-hidden="true"><g class="sun"><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4l1.4-1.4M17 7l1.4-1.4"/></g><path class="moon" d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/></svg></button>
<button class="menu" type="button" aria-expanded="false" aria-controls="nav"${job ? ' hidden' : ''}>Menu</button>
</div></header>
<main id="main"${s.scroll_motion ? ' data-motion' : ''}>
${body}
</main>
<footer class="wrap"><div class="foot"><div>${logo}<p>${esc(s.footer_line)}</p></div>${socials(s)}</div>
<div class="base"><span>© ${new Date().getFullYear()} ${esc(s.copyright)}</span>${s.whatsapp ? `<a ${waLink}>WhatsApp</a>` : ''}${s.email ? `<a href="mailto:${esc(s.email)}">Email</a>` : ''}</div></footer>
<div class="dock">${job ? job : `<a class="btn ask" href="${home}#contact">${esc(s.btn_ask)}</a>`}${!job && s.show_calls ? `<a class="btn line" href="${home}#call">${esc(s.nav_call)}</a>` : ''}</div>
<dialog id="player" aria-labelledby="ptitle"><button type="button" class="close" aria-label="Close">×</button><div class="screen"></div><div class="about"><h3 id="ptitle"></h3><p class="pcat"></p><p class="pstory"></p></div></dialog>${job || at === '/portfolio' ? `<dialog id="reel" aria-label="Portfolio videos"><div class="feed" tabindex="-1"></div><button type="button" class="close" aria-label="Close">×</button><div class="hop"><button type="button" data-hop="-1" aria-label="Previous video"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg></button><button type="button" data-hop="1" aria-label="Next video"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button></div></dialog><template id="controls">${CONTROLS}</template>` : ''}
</body></html>`;
}

export function page(site, apple) {
  const s = setting(), cats = all('categories', 'WHERE visible=1'), byId = new Map(cats.map(c => [c.id, c]));
  const projects = all('projects', 'WHERE visible=1 AND home=1').filter(p => byId.has(p.category_id) && playable(p)), pid = new Map(projects.map(p => [p.id, p]));
  const doodle = doodler(s), data = p => clipData({ ...p, name: '' }, byId.get(p.category_id)?.name);
  const chosen = cats.map(c => ({ c, p: pid.get(c.lead_project_id) || projects.find(p => p.category_id === c.id) })).filter(x => x.p);
  // Every clip, category by category, each category opening with its chosen clip.
  // Projects marked to play near the end wait until every other clip has had its turn.
  const line = chosen.flatMap(h => { const mine = [h.p, ...projects.filter(p => p.category_id === h.c.id && p.id !== h.p.id)]; return mine.map((p, i) => ({ c: h.c, p, k: i + 1, of: mine.length, cover: (!i && h.c.lead_image) || p.poster })); }), reel = [...line.filter(x => !x.p.late), ...line.filter(x => x.p.late)];
  // The strip under the clips follows the order in which the categories first play.
  const heroes = [...new Set(reel.map(r => r.c.id))].map(id => chosen.find(x => x.c.id === id));
  // Up to four stills from a category's own clips, laid out like frames on a timeline.
  const frames = c => [...new Set(reel.filter(r => r.c.id === c.id).map(r => r.cover).filter(Boolean))].slice(0, 4).map(f => `<img src="${media(f)}" alt="" loading="lazy">`).join('');
  const n = reel.length, place = i => { let d = i; if (d > n / 2) d -= n; return Math.abs(d) > 2 ? 'x' : d; };
  const cover = x => media(x.c.lead_image || x.p.poster);
  const steps = all('steps', 'WHERE visible=1'), packs = all('packages', 'WHERE visible=1'), faqs = all('faqs', 'WHERE visible=1'), quotes = all('testimonials', 'WHERE visible=1').filter(q => !HTTPS || (q.quote && q.name !== 'Client name')); // stand-ins never go online
 
  const brands = all('brands', 'WHERE visible=1'), tools = all('tools', 'WHERE visible=1'), pairs = all('compares', 'WHERE visible=1').filter(c => (c.before_video && c.after_video) || (c.before_image && c.after_image));
  const first = projects.filter(p => p.featured).length;
  const opts = a => a.map(x => `<option>${esc(x)}</option>`).join('');
  const ownBox = `<label class="full own" hidden>${esc(s.f_own_box)}<input name="budget_own" maxlength="60" placeholder="${esc(s.f_own_hint)}"></label>`;
  const nav = [[s.show_portfolio ? '/portfolio' : '#work', s.show_portfolio ? s.nav_folio : 'Work', s.show_portfolio || n], ['#about', s.nav_about, s.show_intro], ['#services', s.nav_services, s.show_services], ['#packages', s.nav_packages, s.show_packages && packs.length], ['#faq', s.nav_faq, s.show_faqs && faqs.length], ['#call', s.nav_call, s.show_calls]].filter(x => x[2]);

  // Who I am and my experience. The empty video box shows on the local copy only.
  const facts = lines(s.intro_facts).map(l => l.split(/:(.*)/s)).filter(x => x[1]?.trim()), box = s.intro_video || !HTTPS;
  // Facts that open with a number become counting cards, the kinds of video become picture cards.
  const mark = b => { const img = (f, c) => `<img${c ? ` class="${c}"` : ''} src="${media(f)}" alt="${esc(b.name)}" loading="lazy">`; return b.mono ? img(b.logo, 'mono') : b.logo_light ? img(b.logo, 'on-dark') + img(b.logo_light, 'on-light') : img(b.logo); };
  const kinds = new Map(); for (const k of all('experience', 'WHERE visible=1')) kinds.set(k.heading, [...(kinds.get(k.heading) || []), k]);
  const counts = facts.map(([, v]) => v.trim().match(/^(\d{1,4})(\+?)\s+(.+)$/s)).filter(Boolean), said = facts.filter(([, v]) => !/^\d{1,4}\+?\s/.test(v.trim())), shown = brands.filter(b => b.logo);
  const xnum = ([, n, plus, words]) => `<div><b class="xnum" role="img" aria-label="${n}${plus}"><span data-to="${n}">${n}</span>${plus}</b><p>${esc(words)}</p></div>`;
  // A line that climbs one step for each year. It follows the number, so 8 years gives 8 steps.
  const climb = n => {
    if (n < 2 || n > 15) return '';
    const pt = Array.from({ length: n }, (_, i) => [24 + i * 352 / (n - 1), 150 - 128 * (i / (n - 1)) ** 1.8].map(v => +v.toFixed(1)));
    const line = pt.reduce((d, [x, y], i) => { if (!i) return `M${x} ${y}`; const [a, b] = pt[i - 1], m = (a + x) / 2; return `${d}C${m} ${b} ${m} ${y} ${x} ${y}`; }, '');
    return `<svg class="xline" viewBox="0 0 400 196" aria-hidden="true"><defs><linearGradient id="xfade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#fff" stop-opacity=".34"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient><clipPath id="xwipe"><rect width="400" height="196"/></clipPath></defs>${pt.map(([x, y]) => `<path class="xgrid" d="M${x} 168V${y}"/>`).join('')}<g clip-path="url(#xwipe)"><path fill="url(#xfade)" d="${line}V168H24Z"/><path class="xpath" d="${line}"/></g>${pt.map(([x, y], i) => `<g class="xdot"><circle cx="${x}" cy="${y}" r="${i === n - 1 ? 8 : 5}"/><text x="${x}" y="190">${i + 1}</text></g>`).join('')}</svg>`;
  };
  const xp = [
    ...counts.map((c, i) => i === 1 && shown.length ? `<div class="xcard xbrands">${xnum(c)}<div class="xwin" data-turn="${s.brand_seconds}"><ul class="xlogos">${shown.map(b => `<li>${mark(b)}</li>`).join('')}</ul></div></div>` : `<div class="xcard${i ? '' : ' xfirst'}">${xnum(c)}${i ? '' : climb(+c[1])}</div>`),
    ...[...kinds].map(([h, list]) => `<div class="xcard xkinds${list[0].shape === 'landscape' ? ' xwide' : ''}"><h3>${esc(h)}</h3><ul>${list.map(k => `<li>${k.image ? `<img src="${media(k.image)}" alt="" loading="lazy">` : '<i></i>'}<span>${esc(k.name)}</span></li>`).join('')}</ul></div>`),
    ...said.map(([k, v]) => `<div class="xcard"><h3>${esc(k.trim())}</h3><p>${esc(v.trim())}</p></div>`),
  ].join('');
  const intro = s.show_intro ? `<section class="intro wrap${box ? s.intro_video && s.intro_shape === 'portrait' ? ' tall' : '' : ' plain'}${s.intro_top ? ' first' : ''}" id="about">
${box ? `<div class="frame">${s.intro_video ? `<button type="button" class="open" data-title="${esc(s.intro_heading)}" data-shape="${esc(s.intro_shape)}" data-video="${media(s.intro_video)}" aria-label="Play the intro video">${s.intro_poster ? `<img src="${media(s.intro_poster)}" alt="">` : ''}${ICON.play}</button>` : `<div class="soon">${ICON.play}Intro video coming soon</div>`}</div>` : ''}
<div><h2><span class="mark">${esc(s.intro_heading)}${doodle('under', 'line')}</span></h2>${lines(s.intro_text).map(t => `<p>${esc(t)}</p>`).join('')}${cvLink(s)}</div>
<div class="know">${xp ? `<div class="xp">${xp}</div>` : ''}</div>${tools.length ? `<div class="kit">${s.h_tools ? `<h2>${esc(s.h_tools)}</h2>` : ''}<ul>${tools.map(t => `<li><button type="button"${t.logo ? '' : ' class="bare"'}>${t.logo ? `<img src="${media(t.logo)}" alt="" width="72" height="72" loading="lazy">` : ''}<span><b>${esc(t.name)}</b></span></button></li>`).join('')}</ul></div>` : ''}
</section>` : '';

  const body = `<section class="hero">
${doodle('burst', 'h1d')}${doodle('squig', 'h2d')}
<h1>${esc(s.headline)} <span class="framed">${esc(s.headline_framed)}<b></b><b></b><b></b><b></b></span></h1>
<p class="lead">${esc(s.hero_text)}</p>
<div class="cta"><a class="btn ask" href="#contact">${esc(s.btn_ask)}</a>${s.show_calls ? `<a class="btn line" href="#call">${esc(s.btn_call)}</a>` : ''}</div>
${s.intro_top && intro ? `</section>
${intro}
<section class="clips">` : ''}
${n ? `<div class="fan" id="work" data-turn="${Math.min(60, Math.max(3, Number(s.clip_seconds) || 7))}">${reel.map((x, i) => `<button type="button" class="card p${place(i)}" ${data(x.p)} data-n="${x.k}" data-of="${x.of}" data-cover="${media(x.cover)}" data-poster="${media(x.p.poster)}" aria-label="${esc(x.p.title)}${x.p.brand ? ` for ${esc(x.p.brand)}` : ''}, ${esc(x.c.name)}"><img src="${media(x.cover)}" alt="" ${i ? 'loading="lazy"' : 'fetchpriority="high"'}>${x.p.spec ? `<span class="spec">${esc(s.w_spec)}</span>` : ''}${!x.p.video && playable(x.p) ? ICON.play : ''}</button>`).join('')}
${CONTROLS}
</div>
<div class="now"><button type="button" data-step="-1" aria-label="Previous clip">‹</button><p><b></b><span></span></p><button type="button" data-step="1" aria-label="Next clip">›</button></div>
<div class="strip" role="group" aria-label="Pick a style of edit"><div class="track">${heroes.map((x, i) => `<button type="button" aria-pressed="${!i}" data-cat="${esc(x.c.name)}" data-desc="${esc(x.c.description)}"><i class="frames" aria-hidden="true">${frames(x.c)}</i><span>${esc(x.c.name)}</span></button>`).join('')}<i class="head"></i></div></div>
<p class="desc">${esc(heroes[0].c.description)}</p>` : ''}
${s.show_portfolio ? `<p class="all"><a class="btn line" href="/portfolio">${ICON.tri}${esc(s.btn_folio)}</a></p>` : ''}
${s.show_brands && brands.length ? `<div class="brands wrap"><span>${esc(s.h_brands)}</span><ul>${brands.map(b => { const img = (f, c) => `<img${c ? ` class="${c}"` : ''} src="${media(f)}" alt="${esc(b.name)}" loading="lazy">`; return `<li>${!b.logo ? `<b>${esc(b.name)}</b>` : b.mono ? img(b.logo, 'mono') : b.logo_light ? img(b.logo, 'on-dark') + img(b.logo_light, 'on-light') : img(b.logo)}</li>`; }).join('')}</ul></div>` : ''}
</section>
${s.show_work && projects.length ? `<section class="work wrap">
<h2><span class="mark">${esc(s.h_work)}${doodle('ring', 'circle')}</span></h2>
<div class="bar"><div class="filters" role="group" aria-label="Filter by category"><button type="button" data-f="" aria-pressed="true">All</button>${cats.filter(c => projects.some(p => p.category_id === c.id)).map(c => `<button type="button" data-f="${esc(c.name)}" aria-pressed="false">${esc(c.name)}</button>`).join('')}</div>
<div class="shapes" role="group" aria-label="Filter by shape"><button type="button" data-s="portrait" aria-pressed="false" aria-label="Portrait only" title="Portrait only"><i></i></button><button type="button" data-s="landscape" aria-pressed="false" aria-label="Landscape only" title="Landscape only"><i></i></button></div></div>
<div class="grid">${projects.map(p => `<article class="${esc(p.shape)}"${first && !p.featured ? ' data-more hidden' : ''}><button type="button" class="open" ${data(p)}${playable(p) ? '' : ' disabled'} aria-label="${playable(p) ? 'Play ' : ''}${esc(p.title)}"><img src="${media(p.poster)}" alt="" loading="lazy">${p.spec ? `<span class="spec">${esc(s.w_spec)}</span>` : ''}</button><h3>${esc(p.title)}</h3><p>${esc(byId.get(p.category_id).name)}</p></article>`).join('')}</div>
<p class="none" hidden>No projects match both filters yet.</p>
${first && first < projects.length ? '<div class="center"><button type="button" class="btn line" id="more">Show more work</button></div>' : ''}
</section>` : ''}
${s.intro_top ? '' : intro}
${s.show_compare && pairs.length ? `<section class="wrap compare">
<div><h2>${esc(s.h_compare)}</h2><p>${esc(s.compare_text)}</p>${doodle('arrow', 'point')}</div>
<div class="pairs">${pairs.map(c => { const vid = c.before_video && c.after_video, side = (v, img, cls, alt) => vid ? `<video class="${cls}" muted playsinline preload="none" data-src="${media(v)}"${img ? ` poster="${media(img)}"` : ''} aria-label="${alt}"></video>` : `<img class="${cls}" src="${media(img)}" alt="${alt}" loading="lazy">`;
    return `<div class="pair ${esc(c.shape)}"><div class="ba ${esc(c.shape)}">${side(c.after_video, c.after_image, 'done', 'The finished shot')}${side(c.before_video, c.before_image, 'raw', 'The same shot straight from the camera')}<span class="tag l">${esc(s.w_raw)}</span><span class="tag r">${esc(s.w_done)}</span><i class="grip" aria-hidden="true"></i><input type="range" min="0" max="100" value="50" aria-label="${esc(c.title)}: slide between raw and finished"></div><p>${esc(c.title)}</p></div>`; }).join('')}</div>
</section>` : ''}
${s.show_services ? `<section class="wrap" id="services"><h2>${esc(s.h_services)}</h2>
<div class="services"><div>${cats.map((c, i) => { const x = heroes.find(h => h.c.id === c.id); return `<button type="button" class="svc" aria-pressed="${!i}" data-img="${x ? cover(x) : ''}"><b>${esc(c.name)}</b><span>${esc(c.description)}</span></button>`; }).join('')}</div>${n ? `<img id="svcimg" src="${cover(heroes[0])}" alt="" loading="lazy">` : ''}</div></section>` : ''}
${s.show_testimonials && quotes.length ? `<section class="wrap sub"><div class="row"><h2>${esc(s.h_quotes)}</h2><div class="turn" hidden><button type="button" data-turn="-1" aria-label="Previous testimonials">‹</button><button type="button" data-turn="1" aria-label="Next testimonials">›</button></div></div><div class="quotes" data-turn="${Number(s.quote_seconds ?? 5) || 0}" tabindex="0" role="group" aria-label="Testimonials">${stacks(quotes).map((c, i) => `<div class="stack">${c.map((q, k) => quoteCard(q, (i + k) % 2 === 1)).join('')}</div>`).join('')}</div></section>` : ''}
${s.show_packages && packs.length ? `<section class="wrap sub" id="packages"><h2>${esc(s.h_packs)}</h2><ul class="packs">${packs.map(p => { const price = p.show_price && p.price; return `<li${p.highlight ? ' class="hot"' : ''}><div><h3>${esc(p.name)}</h3><p>${esc([p.summary, ...lines(p.features)].filter(Boolean).join('. '))}</p></div><b>${price ? esc(p.price) : ''}</b><a class="btn line" href="#contact" data-pack="${esc(p.name)}">${price ? 'Choose' : 'Get a quote'}<span class="vh"> ${esc(p.name)}</span></a></li>`; }).join('')}</ul></section>` : ''}
${s.show_steps && steps.length ? `<section class="wrap sub lit right" id="process"><div><h2>${esc(s.h_steps)}</h2><ol class="steps">${steps.map(x => `<li><div><b>${esc(x.title)}</b><span>${esc(x.text)}</span></div>${Object.hasOwn(STEP, x.icon ?? '') ? `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${STEP[x.icon]}"/></svg>` : ''}</li>`).join('')}</ol></div></section>` : ''}
<section class="wrap contact" id="contact"><div class="two desk"><div class="side"><h2><span class="mark">${esc(s.h_contact)}${doodle('under', 'line')}</span></h2>
<p>${esc(s.contact_text)}</p>
${s.show_calls ? `<div class="ways" role="group" aria-label="How would you like to start?"><button type="button" data-t="enquiry" aria-pressed="true"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.500h16v11H9l-5 4z"/></svg><span>${esc(s.f_message)}<small>${esc(s.f_message_note)}</small></span></button><button type="button" data-t="call" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5.500" width="16" height="14.500" rx="3"/><path d="M4 10h16M8.500 3.500v4M15.500 3.500v4"/></svg><span>${esc(s.btn_call)}<small>${esc(s.f_call_note)}</small></span></button></div>` : ''}</div>
<div class="forms">
<form id="enquiry" novalidate>
<label>${esc(s.f_name)}<input name="name" autocomplete="name" maxlength="80" required></label>
<label>${esc(s.f_contact)}<input name="contact" autocomplete="email" maxlength="160" required></label>
<label>${esc(s.f_need)}<select name="need">${opts([...cats.map(c => c.name), s.f_other])}</select></label>
<label>${esc(s.f_budget)}<select name="budget">${opts(lines(s.budgets))}<option data-own>${esc(s.f_own)}</option></select></label>${ownBox}
<label>${esc(s.f_due)}<input name="due" type="date"></label>
<label>${esc(s.f_link)}<input name="link" type="url" maxlength="500" placeholder="https://"></label>
<label class="full">${esc(s.f_more)}<textarea name="message" rows="3" maxlength="1500"></textarea></label>
<label class="trap" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off"></label>
<button class="btn full${s.whatsapp ? ' wa' : ''}" value="${s.whatsapp ? 'whatsapp' : 'email'}">${s.whatsapp ? ICON.wa + esc(s.f_send) : 'Send request'}</button>
<p class="note full">${s.whatsapp ? `${esc(s.f_note)} <button class="link" value="email">${esc(s.f_email)}</button>` : 'I’ll reply by email or phone.'} ${esc(s.f_privacy)}</p>
<p class="msg full" role="status"></p>
</form>
${s.show_calls ? `<form id="call" novalidate hidden><h3>${esc(s.btn_call)}</h3><p class="zone"></p>
<div class="month"><button type="button" data-m="-1" aria-label="Previous month">‹</button><b></b><button type="button" data-m="1" aria-label="Next month">›</button></div>
<div class="days" role="group" aria-label="Choose a day"></div><div class="times" role="group" aria-label="Choose a time"></div>
<div class="who" hidden><label>${esc(s.f_name)}<input name="name" autocomplete="name" maxlength="80" required></label><label>${esc(s.f_email_box)}<input name="contact" type="email" autocomplete="email" maxlength="160" required></label><label class="trap" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off"></label><p class="note full">${esc(s.f_privacy)}</p></div>
<button class="btn line" disabled>Choose a time</button><p class="msg" role="status"></p></form>` : ''}
</div></div></section>
${s.show_calls ? `<dialog class="pop" id="booked" aria-labelledby="oktitle"><button type="button" class="close" aria-label="Close">×</button>
<svg class="tick" viewBox="0 0 56 56" aria-hidden="true"><circle cx="28" cy="28" r="28"/><path d="M17 29l8 8 15-17"/></svg>
<h2 id="oktitle" tabindex="-1">${esc(s.ok_title)}</h2>${s.ok_text ? `<p>${esc(s.ok_text)}</p>` : ''}
<div class="when"><div class="leaf" aria-hidden="true"><span></span><b></b></div><div><b class="day"></b><span class="hour"></span><span class="theirs"></span></div></div>
<div class="join"><a class="btn meet" target="_blank" rel="noopener noreferrer">${ICON.meet}${esc(s.ok_join)}</a><button type="button" class="btn line">Copy link</button><p>${esc(s.ok_link)}</p></div>
${lines(s.ok_steps).length ? `<h3>${esc(s.ok_next)}</h3><ol>${lines(s.ok_steps).map(t => `<li>${esc(t)}</li>`).join('')}</ol>` : ''}
<button type="button" class="link" data-shut>${esc(s.ok_done)}</button></dialog>` : ''}
${s.whatsapp ? `<dialog class="pop" id="towa" aria-labelledby="watitle"><button type="button" class="close" aria-label="Close">×</button>
<h2 id="watitle">${esc(s.wa_title)}</h2>${s.wa_text ? `<p>${esc(s.wa_text)}</p>` : ''}
<div class="pick"><button type="button" class="btn wa" data-go="whatsapp">${ICON.wa}${esc(s.wa_yes)}</button><button type="button" class="btn line" data-go="email">${esc(s.wa_no)}</button></div></dialog>` : ''}
${s.show_faqs && faqs.length ? `<section class="wrap sub lit left" id="faq"><div><h2>${esc(s.h_faq)}</h2>${faqs.map(f => `<details><summary>${esc(f.question)}<i></i></summary><div class="ans"><div>${lines(f.answer).map(t => `<p>${esc(t)}</p>`).join('')}</div></div></details>`).join('')}</div></section>` : ''}`;
  return shell({ site, apple, s, at: '/', title: s.seo_title || `djesfilms: ${s.headline} ${s.headline_framed}`, desc: s.seo_text || s.hero_text, share: s.share_image || projects.find(p => p.poster)?.poster, nav, body });
}

// The full portfolio: every visible project with its details, one category after another.
export function portfolio(site, apple) {
  const s = setting(), doodle = doodler(s), waLink = wa(s, '/');
  // A project shows once it has a video. The best ones lead each category, and the rest wait behind a button.
  const projects = all('projects', 'WHERE visible=1').filter(playable), best = projects.filter(p => p.featured).length, cut = best > 0 && best < projects.length;
  const groups = all('categories', 'WHERE visible=1').map(c => ({ c, id: slug(c.name), list: projects.filter(p => p.category_id === c.id).sort((a, b) => b.featured - a.featured) })).filter(g => g.list.length);
  const item = (p, c) => {
    const name = p.name || p.title, role = p.role || s.folio_role;
    const facts = [[p.spec ? s.w_brand : s.w_client, p.brand], [s.w_year, p.year], [s.w_type, p.name && p.title], [s.w_role, role], [s.w_tools, p.tools]].filter(x => x[1]);
    const text = (h, v) => lines(v).length ? `<h4>${esc(h)}</h4>${lines(v).map(t => `<p>${esc(t)}</p>`).join('')}` : '';
    return `<article class="${esc(p.shape)}" id="video-${p.id}"${cut && !p.featured ? ' data-more hidden' : ''}><button type="button" class="open" ${clipData(p, c.name)}aria-label="Play ${esc(name)}">${p.poster ? `<img src="${media(p.poster)}" alt="" loading="lazy">` : ''}${p.spec ? `<span class="spec">${esc(s.w_spec)}</span>` : ''}${ICON.play}</button>
<div class="facts"><h3>${esc(name)}</h3><dl>${facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>${text(s.w_story, p.story)}${text(s.w_edit, p.edit)}${text(s.w_impact, p.impact)}</div></article>`;
  };
  const body = `<section class="folio-top wrap">${doodle('burst', 'f1d')}
<h1>${esc(s.folio_heading)}</h1><p>${esc(s.folio_text)}</p>${cvLink(s)}</section>
${groups.length > 1 ? `<div class="jump"><div class="wrap filters" role="group" aria-label="Filter by category"><button type="button" data-g="" aria-pressed="true">All</button>${groups.map(g => `<button type="button" data-g="${g.id}" aria-pressed="false">${esc(g.c.name)}</button>`).join('')}</div></div>` : ''}
${groups.map(g => `<section class="folio wrap" id="${g.id}"${cut && !g.list.some(p => p.featured) ? ' hidden' : ''}><h2>${esc(g.c.name)}</h2><p>${esc(g.c.description)}</p><div class="rows">${g.list.map(p => item(p, g.c)).join('')}</div></section>`).join('\n')}
${cut ? `<div class="center folio-more"><button type="button" class="btn line">${esc(s.btn_more)}</button></div>` : ''}
<section class="wrap folio-end"><h2><span class="mark">${esc(s.folio_end)}${s.folio_end ? doodle('under', 'line') : ''}</span></h2><div class="cta"><a class="btn" ${waLink}>${ICON.wa}${esc(s.btn_wa)}</a>${s.show_calls ? `<a class="btn line" href="/#call">${esc(s.btn_call)}</a>` : ''}</div></section>`;
  const nav = [['/', s.nav_home], ['/portfolio', s.nav_folio], s.show_intro && ['/#about', s.nav_about], s.show_calls && ['/#call', s.nav_call]].filter(Boolean);
  return shell({ site, apple, s, at: '/portfolio', title: s.folio_title, list: projects, desc: s.folio_desc || s.folio_text || s.hero_text, share: s.share_image || projects.find(p => p.poster)?.poster, nav, body });
}

// A short page for one kind of job: the facts an employer looks for, then only the chosen videos, in order.
export function jobPage(site, apple, at) {
  const j = all('jobs', 'WHERE visible=1').find(x => x.slug === at); if (!j) return null;
  const s = setting(), waLink = wa(s, '/'), cats = new Map(all('categories').map(c => [c.id, c.name])), have = new Map(all('projects', 'WHERE visible=1').filter(playable).map(p => [p.id, p]));
  const list = JSON.parse(j.picks || '[]').map(id => have.get(id)).filter(Boolean), [first, ...rest] = list;
  const name = p => p.name || p.title;
  const cover = p => `<button type="button" class="open" ${clipData(p, cats.get(p.category_id) || '')} aria-label="Play ${esc(name(p))}">${p.poster ? `<img src="${media(p.poster)}" alt="" loading="lazy">` : ''}${p.spec ? `<span class="spec">${esc(s.w_spec)}</span>` : ''}${ICON.play}</button>`;
  const part = (h, v) => lines(v).length ? `<h4>${esc(h)}</h4>${lines(v).map(t => `<p>${esc(t)}</p>`).join('')}` : '';
  const under = p => [p.brand, p.name && p.title].filter(Boolean).map(esc).join(', ');
  const email = s.email ? `<a class="btn" href="mailto:${esc(s.email)}">${esc(s.btn_email)}</a>` : `<a class="btn" ${waLink}>${esc(s.btn_wa_short)}</a>`;
  const file = j.cv || s.cv, cv = file ? `<a class="btn line" href="${media(file)}" download="${esc(s.cv_name || 'CV')}.pdf">${esc(s.btn_cv)}</a>` : '';
  const cta = `<div class="cta">${email}${cv}${s.linkedin ? `<a class="link" href="${esc(s.linkedin)}" target="_blank" rel="noopener noreferrer">LinkedIn</a>` : ''}${s.whatsapp && s.email ? `<a class="link" ${waLink}>WhatsApp</a>` : ''}</div>`;
  const facts = lines(s.job_facts).map(l => l.split(/:(.*)/s)).filter(x => x[1]?.trim());
  const said = JSON.parse(j.quotes || '[]').map(id => all('testimonials', 'WHERE visible=1').find(q => q.id === id)).filter(q => q?.quote);
  const past = lines(s.job_history).map(l => l.split('|').map(x => x.trim()));
  const body = `<section class="folio-top job-top wrap"><div class="job-hero${first ? ' ' + esc(first.shape) : ''}"><div><p class="who">${esc(s.job_name)}</p><h1>${esc(j.title)}</h1>${j.text ? `<p>${esc(j.text)}</p>` : ''}${cta}</div>
${first ? `<div class="folio rows lead"><article class="${esc(first.shape)}">${cover(first)}<p class="lead-name"><b>${esc(name(first))}</b> <span>${under(first)}</span></p></article></div>` : ''}</div>
${facts.length ? `<dl class="job-facts">${facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v.trim())}</dd></div>`).join('')}</dl>` : ''}</section>
${first ? `<section class="folio job wrap"><h2>${esc(s.job_first)}: ${esc(name(first))}</h2><div class="facts about">${[[s.w_role, first.role || s.folio_role], [s.w_story, first.story], [s.w_edit, first.edit], [s.w_impact, first.impact]].map(([h, v]) => part(h, v)).filter(Boolean).map(x => `<div>${x}</div>`).join('')}</div>
${rest.length ? `<h2>${esc(j.more || s.job_more)}</h2><div class="rows more${rest.every(p => p.shape === 'landscape') ? ' wide' : ''}">${rest.map(p => `<article class="${esc(p.shape)}">${cover(p)}<div class="facts"><h3>${esc(name(p))}</h3><p class="under">${under(p)}</p><p>${esc(p.edit || p.story)}</p></div></article>`).join('')}</div>` : ''}</section>` : ''}
${said.length ? `<section class="wrap job-said"><h2>${esc(s.job_quotes)}</h2><div class="quotes still">${said.map(q => quoteCard(q, false, true)).join('')}</div></section>` : ''}
${past.length ? `<section class="wrap job-past"><h2>${esc(s.job_past)}</h2><ul>${past.map(([role, when, kind]) => `<li><b>${esc(role)}</b><span>${esc(kind)}</span><span>${esc(when)}</span></li>`).join('')}</ul></section>` : ''}
<section class="wrap job-end"><h2>${esc(s.job_end)}</h2>${s.job_end_text ? `<p>${esc(s.job_end_text)}</p>` : ''}${cta}</section>`;
  return shell({ site, apple, s, at: '/for/' + j.slug, title: `${s.job_name}, ${j.title}`, list, hidden: !j.search, desc: j.text || s.hero_text, share: first?.poster || s.share_image, nav: s.show_portfolio ? [['/portfolio', s.btn_folio]] : [], body, job: email + cv });
}
