import test from 'node:test';
import assert from 'node:assert/strict';
import { GROUPS, groupsOf, groupOf, nameOf, find } from '../admin/nav.js';
import { COLLECTIONS, SETTINGS } from '../lib/schema.js';
const S = { schema: COLLECTIONS, groups: SETTINGS, data: { projects: [{ id: 7, title: 'Brand trust video', brand: 'Asdin.net' }] } };
test('every dashboard page is in exactly one group', () => {
  const ids = GROUPS.flatMap(g => g[1]); assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual([...ids].sort(), [...Object.keys(COLLECTIONS), ...Object.keys(SETTINGS), 'enquiries', 'bookings', 'security'].sort());
  for (const id of ids) assert.ok(nameOf(S, id), id);
  assert.equal(groupOf({ ...S, groups: { ...SETTINGS, extra: { label: 'Extra', fields: {} } } }, 'extra'), 'Settings'); assert.equal(groupsOf(S).length, 7);
});
test('the search finds pages, settings and videos', () => {
  assert.equal(find(S, 'faq')[0].view, 'faqs'); assert.ok(find(S, 'budget').some(x => x.view === 'contact')); assert.equal(find(S, 'asdin')[0].item, 7); assert.deepEqual(find(S, '  '), []); assert.deepEqual(find(S, 'zzzz'), []);
});
