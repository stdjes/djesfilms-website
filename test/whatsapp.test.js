import test from 'node:test';
import assert from 'node:assert/strict';
import { sendWhatsApp } from '../lib/whatsapp.js';
const env = { WHATSAPP_TOKEN: 'test', WHATSAPP_FROM_ID: '123456789', WHATSAPP_TO: '15550001111' };
test('the WhatsApp alert goes only to the owner, as the approved template', async () => {
  let got; const ok = async (url, o) => { got = { url, ...o, body: JSON.parse(o.body) }; return new Response('{}'); };
  assert.equal(await sendWhatsApp(env, ['A\n\tB', 'Monday', ''], ok), true);
  assert.equal(new URL(got.url).host, 'graph.facebook.com'); assert.equal(got.body.to, env.WHATSAPP_TO); assert.equal(got.body.template.name, 'call_booked');
  assert.deepEqual(got.body.template.components.map(c => [c.type, ...c.parameters.map(p => p.text)]), [['header', 'A'], ['body', 'A B', 'Monday', '-']]);
});
test('nothing is sent before it is set up, and a refusal never shows the key', async () => {
  assert.equal(await sendWhatsApp({}, ['A'], () => assert.fail('sent')), false);
  await assert.rejects(sendWhatsApp(env, ['A'], async () => new Response('{"error":{"code":190,"message":"test"}}', { status: 401 })), e => e.code === 'whatsapp 401 190' && !/test/.test(e.message));
});
