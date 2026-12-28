// WhatsApp alert to the owner through Meta's WhatsApp Cloud API. It sends a message template named "call_booked", approved by Meta:
// title {{1}} the visitor's first name; message {{1}} their name, {{2}} the time, {{3}} how to reach them.
const clean = t => String(t || '').replace(/\s+/g, ' ').trim().slice(0, 200) || '-'; // Meta refuses line breaks and empty values
export const ready = e => !!(e.WHATSAPP_TOKEN && /^\d{5,20}$/.test(e.WHATSAPP_FROM_ID || '') && /^\d{8,15}$/.test(e.WHATSAPP_TO || ''));
export async function sendWhatsApp(e, values, send = fetch) {
  if (!ready(e)) return false;
  const fill = list => list.map(v => ({ type: 'text', text: clean(v) })), title = clean(values[0]).split(' ')[0].slice(0, 40);
  const r = await send(`https://graph.facebook.com/v27.0/${e.WHATSAPP_FROM_ID}/messages`, {
    method: 'POST', signal: AbortSignal.timeout(4000), headers: { authorization: `Bearer ${e.WHATSAPP_TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to: e.WHATSAPP_TO, type: 'template',
      template: { name: 'call_booked', language: { code: e.WHATSAPP_LANG || 'en' }, components: [{ type: 'header', parameters: fill([title]) }, { type: 'body', parameters: fill(values) }] } }),
  });
  if (!r.ok) { const b = await r.json().catch(() => ({})); throw Object.assign(new Error('WhatsApp refused the alert'), { code: `whatsapp ${r.status} ${b.error?.code ?? ''}`.trim() }); }
  return true;
}
