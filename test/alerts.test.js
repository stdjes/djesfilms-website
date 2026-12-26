import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { emailPage, device } from '../lib/email.js';
import { callLink, clientTime } from '../lib/calendar.js';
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
test('the client’s invite shows their own time', () => {
  assert.equal(clientTime('2026-12-28T07:00:00.000Z', 30, 'Europe/Tallinn').local, 'Tallinn time: Monday 28 December 2026, 9:00 am to 9:30 am (GMT+2)');
  assert.equal(clientTime('2026-12-28T01:00:00.000Z', 30, 'America/New_York').local, 'New York time: Sunday 27 December 2026, 8:00 pm to 8:30 pm (GMT-5)');
  assert.match(clientTime('2027-07-01T07:00:00.000Z', 30, 'Europe/London').local, /8:00 am to 8:30 am \(GMT\+1\)/);
  for (const bad of ['', undefined, 'Buy/now', 'https://evil.com', 'a b', '<b>']) assert.deepEqual(clientTime('2026-12-28T07:00:00.000Z', 30, bad), {});
});
test('the Google script puts that time in the invite', () => {
  const src = fs.readFileSync(new URL('../scripts/google-call-links.gs', import.meta.url), 'utf8'); let ev;
  const run = new Function('Calendar', 'Utilities', src + '; return makeCall;')({ Events: { insert: x => { ev = x; return { id: '1', hangoutLink: 'x' }; } } }, { getUuid: () => 'u' });
  run(new Date('2026-12-28T07:00:00Z'), 30, 'a@example.com', 'Europe/Tallinn', 'Tallinn time: 9:00 am');
  assert.deepEqual(ev.start, { dateTime: '2026-12-28T07:00:00.000Z', timeZone: 'Europe/Tallinn' }); assert.equal(ev.end.dateTime, '2026-12-28T07:30:00.000Z'); assert.match(ev.description, /^Tallinn time: 9:00 am\n/);
  run(new Date('2026-12-28T07:00:00Z'), 30, ''); assert.deepEqual(ev.start, { dateTime: '2026-12-28T07:00:00.000Z' }); assert.match(ev.description, /^A free call/);
});
