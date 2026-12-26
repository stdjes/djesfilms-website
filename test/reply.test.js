import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os'; import path from 'node:path'; import fs from 'node:fs';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'reply-'));
const { replyPage, answerVisitor } = await import('../lib/reply.js'), { sendReply } = await import('../lib/calendar.js'), { DEFAULTS } = await import('../lib/schema.js');
const S = { ...DEFAULTS, whatsapp: '+2340000000', email: 'owner@example.com' }, U = 'https://djesfilms.com', file = path.join(process.env.DATA_DIR, 'last-automatic-email.html');
test('the automatic email cannot carry someone else’s words', () => {
  const p = replyPage({ name: 'evil.com/x now', need: 'BUY-IT', budget: 'WIN evil.com', due: 'x', message: 'SECRET', link: 'https://evil.com' }, S, U, ['Events']);
  assert.doesNotMatch(p.html + p.text + p.subject, /evil|BUY-IT|WIN|SECRET/);
});
test('real answers are shown', () => {
  const p = replyPage({ name: 'Mark Jones', need: 'Events', budget: '$2,500 a month', due: '2027-01-15' }, S, U, ['Events']);
  for (const x of [p.html, p.text]) { assert.match(x, /Mark/); assert.match(x, /Events/); assert.match(x, /2,500 a month/); assert.match(x, /15 January 2027/); }
});
test('it goes once a day to an email address, and never on WhatsApp or when switched off', async () => {
  const sent = () => { const y = fs.existsSync(file); fs.rmSync(file, { force: true }); return y; };
  await answerVisitor({ name: 'A', contact: '+2340000000', channel: 'email' }, S, []); assert.equal(sent(), false);
  await answerVisitor({ name: 'A', contact: 'a@example.com', channel: 'whatsapp' }, S, []); assert.equal(sent(), false);
  await answerVisitor({ name: 'A', contact: 'a@example.com', channel: 'email' }, { ...S, r_on: 0 }, []); assert.equal(sent(), false);
  await answerVisitor({ name: 'A', contact: 'a@example.com', channel: 'email' }, S, []); assert.equal(sent(), true);
  await answerVisitor({ name: 'A', contact: 'A@example.com', channel: 'email' }, S, []); assert.equal(sent(), false);
  for (let i = 0; i < 70; i++) await answerVisitor({ name: 'A', contact: `n${i}@example.com`, channel: 'email' }, S, []);
  sent(); await answerVisitor({ name: 'A', contact: 'last@example.com', channel: 'email' }, S, []); assert.equal(sent(), false);
});
test('only the owner’s script is asked to send it', async () => {
  const env = { CALENDAR_URL: 'https://script.google.com/macros/s/a_1/exec', CALENDAR_KEY: 'k' }, l = { to: 'a@example.com' };
  assert.equal(await sendReply({ ...env, CALENDAR_URL: 'https://evil.com/exec' }, l, () => assert.fail('asked')), false);
  assert.equal(await sendReply(env, l, async () => Response.json({ sent: true })), true);
  await assert.rejects(sendReply(env, l, async () => Response.json({ error: 'bad request' })));
});
