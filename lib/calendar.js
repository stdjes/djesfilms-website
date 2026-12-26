// Asks the owner's own Google script (scripts/google-call-links.gs) for a calendar event with a Google Meet link.
// The invite holds nothing the visitor typed except their email address, so it cannot be used to send spam.
export async function callLink(e, { starts, minutes, email }, send = fetch) {
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(e.CALENDAR_URL || '') || !e.CALENDAR_KEY) return {};
  try {
    const r = await send(e.CALENDAR_URL, { method: 'POST', signal: AbortSignal.timeout(15000), headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ key: e.CALENDAR_KEY, starts, minutes, email }) });
    const { link } = await r.json(); if (!/^https:\/\/meet\.google\.com\/[a-z-]{6,40}$/.test(link || '')) throw new Error('no link');
    return { link };
  } catch (x) { console.error('Google did not create the call link:', x.name === 'SyntaxError' ? 'unexpected answer' : x.message); return { failed: true }; }
}
// The same script sends the automatic email to a visitor from the owner's Gmail, so an answer reaches the owner.
export async function sendReply(e, { to, answer, subject, html, text }, send = fetch) {
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(e.CALENDAR_URL || '') || !e.CALENDAR_KEY) return false;
  const r = await send(e.CALENDAR_URL, { method: 'POST', signal: AbortSignal.timeout(8000), headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ key: e.CALENDAR_KEY, kind: 'reply', to, answer, subject, html, text }) });
  if ((await r.json()).sent !== true) throw new Error('Google refused it'); return true;
}
