import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { audit, pages } from '../src/model.js';

const { conditions } = JSON.parse(await readFile(new URL('../src/conditions.json', import.meta.url)));
const flatten = raw => raw.flatMap(({ orderId, itemRows }) => Array.from({ length: itemRows }, (_, i) => [orderId, i + 1]));
const result = rows => ({ rows, columns: ['order_id', 'item_no'], integer: rows.map(() => true) });

test('all five ledgers preserve their order count and their own complete page contract', () => {
  assert.deepEqual(conditions.map(({ raw }) => raw.length), [48, 48, 48, 48, 48]);
  assert.deepEqual(conditions.map(({ raw }) => flatten(raw).length), [222, 48, 60, 61, 47]);
  for (const { raw } of conditions) {
    const results = pages.map(page => result(flatten(raw.slice(page * 20, (page + 1) * 20))));
    assert.equal(audit(raw, results).good, true);
  }
});

test('default example exposes each affected row and changed baseline reveals the 14th item', () => {
  const score = ({ raw }) => audit(raw, pages.map(page => result(flatten(raw).slice(page * 20, (page + 1) * 20))));
  const base = score(conditions[0]);
  assert.deepEqual(base.pages.map(page => page.orders), [3, 6, 6]);
  assert.deepEqual(base.pages[0].clipped, [{ order: 3, missingItems: [4, 5, 6], indexes: [18, 19, 20] }]);
  assert.deepEqual(base.overlaps[0], [3, [{ page: 0, indexes: [18, 19, 20] }, { page: 1, indexes: [1, 2, 3] }]]);
  assert.equal(score(conditions[2]).good, true);
  assert.equal(score(conditions[3]).good, false);
  assert.deepEqual(score(conditions[3]).pages[2].clipped[0].missingItems, [14]);
});

test('the detector flags duplicate, wrong-page, out-of-order and invalid rows independently', () => {
  const { raw } = conditions[1];
  const first = result([[2, 1], [1, 1], [1, 1], [23, 1], [4, 2]]);
  const checked = audit(raw, [first, result(flatten(raw.slice(20, 40))), result(flatten(raw.slice(40)))]);
  assert.deepEqual(checked.pages[0].sequence, [2]);
  assert.deepEqual(checked.pages[0].duplicates, [3]);
  assert.deepEqual(checked.pages[0].outside, [4]);
  assert.deepEqual(checked.pages[0].invalid, [5]);
  assert.ok(checked.pages[0].missing.includes(4));
});
