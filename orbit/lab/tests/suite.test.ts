import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { suite } from '../src/lab/suite'
const cases = JSON.parse(readFileSync('tests/conformance-v1.json', 'utf8'))
test('independently recorded conformance vectors', () => {
  assert.deepEqual(suite(cases), { verified: true, cases: 119, designs: 231, requests: 2652 })
})
test('conformance rejects empty, changed, missing and reordered expectations', () => {
  assert.throws(() => suite([]))
  const x = structuredClone(cases[0])
  assert.throws(() => suite([{ ...x, expected: { A: {}, B: null } }]))
  x.expected.A.totals.p95 = null
  assert.throws(() => suite([x]), /tie-expiry.A.totals.p95: expected null, actual 20/)
  x.expected.A.totals.p95 = 20
  x.expected.A.traces.reverse()
  assert.throws(() => suite([x]), /traces\[0\].id/)
  x.expected.A.traces.pop()
  assert.throws(() => suite([x]), /traces.length/)
})
