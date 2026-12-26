// Asks the owner's own Google script (scripts/google-call-links.gs) for a calendar event with a Google Meet link.
// The invite holds nothing the visitor typed except their email address, so it cannot be used to send spam.
// The time as the client sees it. Only a real time zone name is accepted, so nothing else a visitor sends can get in.
export function clientTime(starts, minutes, zone) {
  if (!/^[A-Za-z]+(\/[A-Za-z0-9_+-]+){0,2}$/.test(zone || '')) return {};
  try {
    const start = new Date(starts), show = (o, d = start) => new Intl.DateTimeFormat('en-GB', { timeZone: zone, ...o }).format(d), clock = { hour: 'numeric', minute: '2-digit', hour12: true };
    const gmt = new Intl.DateTimeFormat('en-GB', { timeZone: zone, timeZoneName: 'shortOffset' }).formatToParts(start).find(p => p.type === 'timeZoneName').value;
    return { zone, local: `${zone.split('/').pop().replace(/_/g, ' ')} time: ${show({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).replace(',', '')}, ${show(clock)} to ${show(clock, new Date(+start + minutes * 60e3))} (${gmt})` };
  } catch { return {}; }
}
export async function callLink(e, { starts, minutes, email, zone }, send = fetch) {
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(e.CALENDAR_URL || '') || !e.CALENDAR_KEY) return {};
  try {
    const r = await send(e.CALENDAR_URL, { method: 'POST', signal: AbortSignal.timeout(15000), headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ key: e.CALENDAR_KEY, starts, minutes, email, ...clientTime(starts, minutes, zone) }) });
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
