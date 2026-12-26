import { parseEmbed } from './embed.js';
export class Invalid extends Error {}
const MEDIA = /^[a-f0-9]{32}\.(jpg|png|webp|mp4|webm|pdf)$/;
// Control characters have no use in any field; new lines are kept in long text only.
const clean = (v, multi) => String(v).normalize('NFC').replace(multi ? /[\u0000-\u0009\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g : /[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim();

export function field(f, raw, exists = () => true) {
  const fail = m => { throw new Invalid(`${f.label}: ${m}`); };
  if (f.type === 'bool') { if (![true, false, 0, 1].includes(raw)) fail('choose on or off.'); return raw ? 1 : 0; }
  if (f.type === 'int' || f.type === 'ref') {
    if (raw === null || raw === '' || raw === undefined) { if (f.required || f.type === 'int') fail('this is needed.'); return null; }
    const n = Number(raw);
    if (!Number.isSafeInteger(n)) fail('use a whole number.');
    if (f.type === 'ref') { if (!exists(f.to, n)) fail('choose one from the list.'); return n; }
    if (n < f.min || n > f.max) fail(`use a number from ${f.min} to ${f.max}.`);
    return n;
  }
  if (f.type === 'days') {
    if (!Array.isArray(raw) || raw.length > 7 || raw.some(d => !Number.isInteger(d) || d < 0 || d > 6)) fail('choose days from the list.');
    return [...new Set(raw)].sort();
  }
  if (f.type === 'picks') {
    if (!Array.isArray(raw) || raw.length > f.max) fail(`choose up to ${f.max}.`);
    if (!raw.every(n => Number.isSafeInteger(n) && exists(f.to, n))) fail('choose from the list.');
    return JSON.stringify([...new Set(raw)]);
  }
  if (raw === null || raw === undefined) raw = '';
  if (typeof raw !== 'string') fail('use text.');
  const v = clean(raw, f.type === 'area');
  if (!v) { if (f.required) fail('this is needed.'); if (f.type === 'choice' || f.type === 'color') fail('choose one.'); return ''; }
  if (f.max && v.length > f.max) fail(`keep it under ${f.max} characters.`);
  switch (f.type) {
    case 'choice': if (!f.options.includes(v)) fail('choose one from the list.'); break;
    case 'slug': { const x = v.toLowerCase().replace(/[\s_]+/g, '-'); if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(x)) fail('use letters, numbers and hyphens only.'); return x; }
    case 'image': if (!MEDIA.test(v) || /\.(mp4|webm|pdf)$/.test(v)) fail('upload an image.'); break;
    case 'pdf': if (!MEDIA.test(v) || !v.endsWith('.pdf')) fail('upload a PDF.'); break;
    case 'video': if (!MEDIA.test(v) || !/\.(mp4|webm)$/.test(v)) fail('upload a video.'); break;
    case 'color': if (!/^#[0-9a-f]{6}$/i.test(v)) fail('use a colour like #c58a5e.'); return v.toLowerCase();
    case 'email': if (!/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']{2,}$/.test(v)) fail('check the email address.'); break;
    case 'phone': { const d = v.replace(/[\s()+\-.]/g, ''); if (!/^[1-9]\d{7,14}$/.test(d)) fail('include the country code, digits only.'); return '+' + d; }
    case 'url': { let u; try { u = new URL(v); } catch { fail('paste a full link.'); } if (u.protocol !== 'https:' || u.username || u.password) fail('the link must start with https://'); return u.href; }
    case 'embed': if (!parseEmbed(v)) fail('use a YouTube, Vimeo or Bunny link.'); break;
    case 'timezone': try { new Intl.DateTimeFormat('en', { timeZone: v }); } catch { fail('choose a time zone.'); } break;
  }
  return v;
}

export function record(fields, body, { partial = false, exists } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Invalid('Send the form again.');
  for (const k of Object.keys(body)) if (!Object.hasOwn(fields, k)) throw new Invalid('Unknown field.');
  const out = {};
  for (const [k, f] of Object.entries(fields)) {
    if (!Object.hasOwn(body, k)) {
      if (partial) continue;
      if (f.required) throw new Invalid(`${f.label}: this is needed.`);
      out[k] = f.type === 'bool' ? f.def : f.type === 'choice' ? f.options[0] : f.type === 'ref' ? null : '';
      continue;
    }
    out[k] = field(f, body[k], exists);
  }
  return out;
}
