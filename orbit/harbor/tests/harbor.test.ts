import { test } from 'node:test'
import assert from 'node:assert/strict'
import { base, db, frame, repair, study, initialCursor, exportTrial } from '../src/harbor/model'
import { restore } from '../src/lab/file'
import { indexRun, snapshot } from '../src/lab/index'
test('One DB slot. Simultaneous arrivals enter in row order and release before new arrivals', () => {
  const s = study(repair)
  assert.deepEqual(
    s.A.failures.map((r) => r.end),
    Array.from({ length: 12 }, (_, i) => 3 + 10 * i),
  )
  assert.equal(s.A.totals.total, 24)
  assert.equal(s.A.first.id, 'F2-0001')
  const p = frame(s, 'A', 3)
  assert.equal(p.settle.visits.length, 1)
  assert.equal(p.settle.at, db(p.settle).enter)
  assert.equal(db(p.settle).busy, 1)
  assert.deepEqual(frame(s, 'A', 2.9999).stages, ['move', 'ready'])
  assert.deepEqual(p.stages, ['work', 'rejected'])
  assert.deepEqual(frame(s, 'B', 3).stages, ['work', 'wait'])
  assert.deepEqual(frame(s, 'B', 3.9999).stages, ['work', 'wait'])
  assert.deepEqual(frame(s, 'B', 4).stages, ['done', 'work'])
  assert.deepEqual(frame(s, 'B', 5).stages, ['done', 'done'])
  assert.equal(s.B.wait, 1)
  assert.equal(s.B.waiting, 12)
  assert.equal(s.B.totals.done, 24)
  assert.equal(db(s.B.pairs[0][1]).releasedBy, 'F1-0001')
})
test('A single seat cannot beat a 1 ms settlement deadline', () => {
  const s = study({ ...repair, deadline: 1 })
  assert.equal(s.B.totals.timeout, 12)
  assert.deepEqual(frame(s, 'B', 4).stages, ['done', 'timeout'])
  assert.equal(study({ ...base, ms: 1, deadline: 1 }).B.totals.done, 24)
})
test('Every tick on both sides and every variant agrees with the CLI index, even in reverse', () => {
  for (const ms of [1, 2, 3])
    for (const seats of [0, 1])
      for (const deadline of [1, 100]) {
        const s = study({ ms, seats, deadline })
        assert.equal(s.B.totals.done, ms === 2 && (!seats || deadline === 1) ? 12 : 24)
        for (const side of ['A', 'B'] as const) {
          const index = indexRun(s[side].result, s.input[side]!, s.input.transit)
          for (let t = s.end; t >= 0; t -= 0.25) {
            const f = frame(s, side, t)
            const x = snapshot(index, t, f.settle)
            assert.equal(x.pools.get('db')!.busy, Number(f.busy))
            assert.equal(x.waiting, Number(f.waiting))
            assert.equal(x.moving, Number(f.stages.includes('move')))
          }
        }
      }
})
test('Fractional seeking exports a v1 file at the previous integer boundary', async () => {
  const c = { ...initialCursor(), time: 3.999, side: 'B' as const }
  const s = study(c.k)
  const loaded = await restore(await exportTrial(s, c))
  assert.deepEqual(loaded.view, { id: 'F2-0001', time: 3, side: 'B' })
  assert.deepEqual(loaded.B, s.B.result)
  assert.deepEqual(loaded.rows, s.rows)
})
import { grid, keys, scaled, defaultTrial, evidence, verifyTiming } from '../src/harbor/timing'
import { run } from '../src/lab/engine'
test('All sampled cells agree with interval overlap and deadline arithmetic', () => {
  for (const strict of [false, true])
    for (const design of keys) {
      const g = grid(design, strict)
      for (const p of g.points) {
        const delta = p.pay + 10 - p.arrival
        const conflict = Math.abs(delta) < 10
        const failed = conflict && (design === 'one' || (design === 'queue' && strict && delta <= 0))
        assert.equal(p.done, failed ? 12 : 24)
        if (failed) {
          assert.equal(p.first?.id, delta > 0 ? 'F1-0001' : 'F2-0001')
          assert.equal(p.first?.outcome, design === 'queue' ? 'timeout' : 'rejected')
        }
      }
    }
  const x = run(scaled({ ...defaultTrial, pay: 29, design: 'one' }))
  assert.equal(x.B!.traces[0].outcome, 'rejected')
})
test('Timing evidence verifies all inputs and units without weakening the v1 parser', async () => {
  const record = await evidence(defaultTrial)
  const raw = JSON.stringify(record)
  assert.deepEqual(await verifyTiming(raw), record)
  await assert.rejects(restore(raw))
  for (const change of [
    (f: any) => (f.ticksPerMs = 1),
    (f: any) => f.arrivals.reverse(),
    (f: any) => (f.trial.pay = 29),
    (f: any) => (f.view.time = -1),
    (f: any) => (f.hashes.B = 'bad'),
  ]) {
    const f = JSON.parse(raw)
    change(f)
    await assert.rejects(verifyTiming(JSON.stringify(f)))
  }
})
import { fromLink, link } from '../src/harbor/links'
import { intervals } from '../src/harbor/schedule'
test('Absolute event links preserve time, scope and request. Reject out-of-range inputs.', () => {
  for (const hash of [
    '#collision',
    '#collision/2/1/A/53/1/1',
    '#timing/one/29/30/1/39',
    '#timing/queue/29/30/1/39',
    '#timing/two/20/30/1/40',
    '#timing/queue/20/30/1/40',
    '#collision/2/1/B/2.96/0/0',
  ]) {
    const c = fromLink(hash)!
    const round = fromLink(link(c))!
    assert.equal(c.time, round.time)
    assert.equal(c.flow, round.flow)
    assert.equal(c.side, round.side)
    assert.equal(c.full, round.full)
    assert.deepEqual(c.trial, round.trial)
  }
  assert.equal(fromLink('#timing/queue/29/30/1/39')?.flow, 0)
  for (const raw of [
    '#timing/two/21/41/1/40',
    '#timing/one/5/30/1/40',
    '#timing/one/21/30/5/12',
    '#timing/queue/21/30/1/9999',
    '#collision/2/1/A/116',
    '#collision/2/1/B/Infinity',
    '#collision/2/1/A/5/2/0',
    '#timing/two/20/30/1/40/01/1',
    '#timing/__proto__/20/30/1/40',
    '#collision/2/1/A/-1',
  ])
    assert.equal(fromLink(raw), undefined)
})
test('The timetable never creates a settlement trip or a treatment interval for a rejected visit', () => {
  const s = study(repair)
  assert.deepEqual(
    intervals(s.A.pairs[0][0]).map((x) => [x.from, x.to, x.kind]),
    [
      [0, 2, 'api'],
      [2, 3, 'move'],
      [3, 4, 'work'],
    ],
  )
  assert.deepEqual(intervals(s.A.pairs[0][1]), [])
  assert.deepEqual(
    intervals(s.B.pairs[5][1]).map((x) => [x.from, x.to, x.kind]),
    [
      [53, 54, 'wait'],
      [54, 55, 'work'],
    ],
  )
  const timing = study(repair, { design: 'queue', pay: 29, arrival: 40, strict: true })
  assert.deepEqual(
    intervals(timing.B.pairs[0][1]).map((x) => [x.from, x.to, x.kind]),
    [
      [40, 49, 'wait'],
      [49, 50, 'work'],
    ],
  )
  assert.equal(frame(timing, 'B', 49).stages[1], 'work')
  assert.equal(frame(timing, 'B', 50).stages[1], 'timeout')
})
