import { test } from 'node:test'
import assert from 'node:assert/strict'
import { scenario, hand } from '../src/lab/examples'
import { sweep, pair, budget, type Range } from '../src/lab/sweep'
import { run } from '../src/lab/engine'
import { execute, restore, save } from '../src/lab/file'
const options: Range = { side: 'B', id: 'pay', low: 1, high: 5 }
test('non-monotone collision at 2 ms only, adjacent pair export and rewind', async () => {
  const x = structuredClone(scenario('collision').input)
  const before = JSON.stringify(x)
  const result = sweep(x, options)
  assert.deepEqual(
    result.samples.map((s) => s.stats.rejected),
    [0, 12, 0, 0, 0],
  )
  assert.deepEqual(result.ranges, [[2, 2]])
  assert.deepEqual(result.samples[1].impact!.view, { side: 'B', id: 'F2-0001', time: 3 })
  assert.deepEqual(result.samples[2].impact!.view, { side: 'A', id: 'F2-0001', time: 3 })
  for (const sample of result.samples.slice(1)) {
    const input = pair(x, options, sample.ms)
    const s = await execute(input, sample.impact!.view)
    assert.deepEqual(s.B!.totals, sample.stats)
    assert.deepEqual((await restore(save(s, s.view))).hashes, s.hashes)
  }
  assert.equal(JSON.stringify(x), before)
})
test('two disjoint time windows and exact 100 vs 101 ms comparison', () => {
  const x = structuredClone(scenario('collision').input)
  x.flows[0].count = 1
  x.flows[1].interval = 3
  x.flows[1].count = 2
  assert.deepEqual(sweep(x, options).ranges, [
    [2, 2],
    [5, 5],
  ])
  const y = scenario('one-ms').input
  const scan = sweep(y, { side: 'A', id: 'db', low: 100, high: 101 })
  assert.deepEqual(
    scan.samples.map((s) => s.stats.done),
    [12, 6],
  )
  assert.deepEqual(scan.samples[1].impact!.view, { side: 'B', id: 'F1-0002', time: 225 })
})
test('only timeout and no failures, omitted rows, unreachable and empty denominator', () => {
  const x = hand(0)
  const range: Range = { side: 'A', id: 'sms', low: 2, high: 6 }
  x.flows[0].deadline = 1
  assert.deepEqual(sweep(x, range).ranges, [[2, 6]])
  x.flows[0].count = 1
  x.A.omit = 'F1-0001'
  const empty = sweep(x, range)
  assert.equal(empty.samples[1].impact!.kind, 'empty')
  assert.equal(empty.samples[0].stats.total, 0)
  assert.equal(empty.ranges.length, 0)
  const z = structuredClone(scenario('collision').input)
  z.B!.project.edges = []
  z.B!.omit = 'F1-0001'
  const u = sweep(z, options)
  assert.equal(u.samples[0].stats.unreachable, 11)
  assert.equal(u.samples[0].stats.total, 23)
  assert.equal(u.ranges.length, 0)
  assert.equal(u.samples[1].impact!.kind, 'same')
  assert.equal(run(pair(z, options, 2)).B!.totals.omitted, 1)
})
test('invalid sweep, integer boundaries and budget', () => {
  const x = scenario('collision').input
  for (const delta of [
    { low: 0 },
    { low: 5 },
    { low: 1.2 },
    { high: 202 },
    { high: 60001 },
    { id: 'no' },
  ])
    assert.throws(() => sweep(x, { ...options, ...delta }))
  assert.equal(budget(x, x.A), 201)
})
