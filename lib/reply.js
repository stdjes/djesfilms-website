// The automatic answer a visitor gets after sending the form.
// It never repeats their own message, link or any name that is not plain letters, so nobody can use it to send spam to someone else.
import { emailPage } from './email.js';
const plainName = n => { const f = String(n || '').trim().split(/\s+/)[0]; return /^[\p{L}\p{M}'’-]{2,20}$/u.test(f) ? f : ''; };
const day = d => /^\d{4}-\d\d-\d\d$/.test(d || '') ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(d)) : '';
// Only the form's own choices are repeated, or a budget that is just an amount.
const amount = b => /^(\p{Sc}|[A-Z]{3})?\s?\d[\d.,]{0,11}k?\s?(\p{Sc}|[A-Z]{3})?$/iu.test(b || '') ? b : '';
export function replyPage(e, s, site, choices = []) {
  const pick = v => choices.includes(v) ? v : '';
  const name = plainName(e.name), wa = String(s.whatsapp || '').replace(/\D/g, '');
  const page = {
    title: name ? `Thank you, ${name}. Your request has been received.` : 'Thank you. Your request has been received.',
    intro: 'I’ll read it myself and get back to you as soon as I can. If it’s urgent, WhatsApp is the quickest way to reach me.',
    actions: [wa && ['Message me on WhatsApp', `https://wa.me/${wa}`, 'whatsapp'], s.show_calls && ['Book a free call', `${site}/#call`, 'main'], ['See my work', `${site}/portfolio`, 'plain']].filter(Boolean),
    steps: ['What happens next', ['I go through your request and what you need.', 'I reply with any questions, the price and the delivery time.', 'Once we agree, you send your footage and I start editing.']],
    blocks: [['Your request', [['Type of video', pick(e.need)], ['Budget', pick(e.budget) || amount(e.budget)], ['Needed by', day(e.due)]], 'Want to add or change something? Just reply to this email.'], ['Stephen Eze', [['Video editor', 'djesfilms.com', site], ['Email', s.email, 'mailto:' + s.email]]]],
    foot: 'You’re getting this one-time email because this address was used on the contact form at djesfilms.com. If that wasn’t you, you can ignore it.',
  };
  return { subject: 'Your video editing request has been received', html: emailPage({ site, ...page }) };
}
