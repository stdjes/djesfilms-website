import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { emailPage, device } from '../lib/email.js';
import { callLink } from '../lib/calendar.js';
test('nothing a visitor types can add to the alert email', () => {
  const x = '"><script>alert(1)</script><a href="https://evil.com">', h = emailPage({ site: 'https://djesfilms.com', dashboard: 'https://djesfilms.com/x', title: x, intro: x, when: { day: x, time: x, theirs: x }, actions: [[x, x]], blocks: [[x, [[x, x, x]], x]] });
  assert.doesNotMatch(h, /<script|href="https:\/\/evil/); assert.equal((h.match(/<a /g) || []).length, 3);
});
test('the call link comes only from the owner’s script, and only if it is a Google Meet link', async () => {
  const env = { CALENDAR_URL: 'https://script.google.com/macros/s/test_1-a/exec', CALENDAR_KEY: 'k' }, c = { starts: 'x', minutes: 30, email: 'a@example.com' }, say = o => async () => new Response(typeof o === 'string' ? o : JSON.stringify(o));
  assert.deepEqual(await callLink({}, c, () => assert.fail('asked')), {});
  assert.deepEqual(await callLink({ ...env, CALENDAR_URL: 'https://evil.com/macros/s/a/exec' }, c, () => assert.fail('asked')), {});
  assert.deepEqual(await callLink(env, c, say({ link: 'https://meet.google.com/abc-defg-hij' })), { link: 'https://meet.google.com/abc-defg-hij' });
  for (const bad of [{ link: 'https://evil.com/' }, { link: 'https://meet.google.com.evil.com/a' }, { error: 'not allowed' }, '<html>Sign in</html>']) assert.deepEqual(await callLink(env, c, say(bad)), { failed: true });
});
test('devices are named simply', () => {
  assert.equal(device('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605 Version/18.0 Mobile Safari/604'), 'iPhone, Safari'); assert.equal(device(''), '');
});
test('the site script never replaces something the browser needs', () => {
  const s = fs.readFileSync(new URL('../public/js/site.js', import.meta.url), 'utf8');
  for (const n of ['open', 'close', 'stop', 'print', 'focus', 'blur', 'find', 'fetch', 'scroll', 'scrollTo', 'alert', 'confirm']) assert.doesNotMatch(s, new RegExp(`^(async )?function ${n}\\(`, 'm'), n);
});
