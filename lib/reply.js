// The automatic answer a visitor gets after sending the form.
// It never repeats their own message, link or any name that is not plain letters, so nobody can use it to send spam to someone else.
import { createHash } from 'node:crypto';
import { reply } from '#platform';
import { SITE_URL } from './config.js';
import { recall, keep } from './temp.js';
import { emailPage } from './email.js';
const plainName = n => { const f = String(n || '').trim().split(/\s+/)[0]; return /^[\p{L}\p{M}'’-]{2,20}$/u.test(f) ? f : ''; };
const day = d => /^\d{4}-\d\d-\d\d$/.test(d || '') ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(d)) : '';
// Only the form's own choices are repeated, or a budget that is just an amount.
const amount = b => /^(\p{Sc}|[A-Z]{3})?\s?\d[\d.,]{0,11}k?\s?(\p{Sc}|[A-Z]{3})?( (a|per) (month|week|video))?$/iu.test(b || '') ? b : '';
export function replyPage(e, s, site, choices = []) {
  const pick = v => choices.includes(v) ? v : '';
  const steps = String(s.r_steps || '').split('\n').map(x => x.trim()).filter(Boolean), name = plainName(e.name), wa = String(s.whatsapp || '').replace(/\D/g, '');
  const page = {
    title: `Thank you${name && ', ' + name}. ${s.r_title}`,
    intro: s.r_text,
    actions: [wa && ['Message me on WhatsApp', `https://wa.me/${wa}`, 'whatsapp'], s.show_calls && ['Book a free call', `${site}/#call`, 'main'], ['See my work', `${site}/portfolio`, 'plain']].filter(Boolean),
    steps: steps.length ? [s.r_next, steps] : undefined,
    blocks: [['Your request', [['Type of video', pick(e.need)], ['Budget', pick(e.budget) || amount(e.budget)], ['Needed by', day(e.due)]], 'Want to add or change something? Just reply to this email.'], [s.job_name, [['Video editor', 'djesfilms.com', site], ['Email', s.email, 'mailto:' + s.email]]]],
    foot: 'You’re getting this one-time email because this address was used on the contact form at djesfilms.com. If that wasn’t you, you can ignore it.',
  };
  const text = [page.title, page.intro, '', ...page.actions.map(([k, v]) => `${k}: ${v}`), ...(steps.length ? ['', s.r_next, ...steps.map((x, i) => `${i + 1}. ${x}`)] : []), ...page.blocks.flatMap(([h, rows, note]) => ['', h, ...rows.filter(r => r[1]).map(([k, v]) => `${k}: ${v}`), note]), '', page.foot].filter(x => x !== undefined).join('\n');
  return { subject: s.r_subject, html: emailPage({ site, ...page }), text };
}
// At most one a day for each address and 60 a day in all, so the form cannot be used to flood anyone or use up the owner's daily limit at Google.
const DAY = 864e5, isMail = v => /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[a-z]{2,}$/i.test(v || '');
export async function answerVisitor(e, s, choices) {
  if (!s.r_on || e.channel === 'whatsapp' || !isMail(e.contact)) return;
  const mine = 'reply:' + createHash('sha256').update(e.contact.toLowerCase()).digest('base64url'), now = Date.now(), total = recall('replies') || { n: 0, until: now + DAY };
  if (recall(mine) || total.n >= 60) return;
  keep(mine, 1, now + DAY); keep('replies', { n: total.n + 1, until: total.until }, total.until);
  try { await reply({ to: e.contact, answer: s.email, ...replyPage(e, s, SITE_URL, choices) }); }
  catch (x) { console.error('The automatic email was not sent:', x.name === 'SyntaxError' ? 'unexpected answer' : x.message); }
}
