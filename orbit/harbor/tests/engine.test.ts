import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { run, wait, summarize, type Result } from '../src/lab/engine'
import { indexRun, snapshot, aheadOf, firstRelease } from '../src/lab/index'
import { hand, concert, scenario, initial } from '../src/lab/examples'
import { type Input, type Design, arrivals, validateInput, path } from '../src/lab/spec'
import { execute, save, restore } from '../src/lab/file'
import { parseCode } from '../src/model'

test('one slot and one waiting place, release before the arrival at 10', () => {
  const x = hand(0)
  let r = run(x).A
  assert.deepEqual(
    r.traces.map((t) => [t.visits[0].start, t.end]),
    [
      [0, 10],
      [10, 20],
      [20, 30],
    ],
  )
  assert.equal(r.totals.p95, 20)
  x.A.services[0].limit = 0
  r = run(x).A
  assert.equal(r.totals.rejected, 1)
  assert.equal(r.totals.done, 2)
  assert.equal(r.totals.p95, 10)
  x.flows[0].deadline = 9
  r = run(x).A
  assert.equal(r.totals.p95, null)
  assert.equal(r.totals.total, 3)
  assert.equal(r.totals.timeout, 2)
  assert.equal(r.totals.rejected, 1)
})
test('nearest rank 19 of 20, no empty or rejected samples in p95', () => {
  const x = hand(0)
  Object.assign(x.flows[0], { count: 20, deadline: 1000, interval: 0 })
  x.A.services[0].limit = 19
  assert.equal(run(x).A.totals.p95, 190)
  assert.deepEqual(summarize([]), {
    total: 0,
    done: 0,
    timeout: 0,
    rejected: 0,
    unreachable: 0,
    omitted: 0,
    p95: null,
  })
})
test('two slots, one exclusion can leave the same start time or advance it', () => {
  for (const n of [3, 4]) {
    const { A, B } = run(hand(n))
    const a = A.traces.at(-1)!.visits[0],
      b = B!.traces.at(-1)!.visits[0]
    assert.equal(a.start, n === 3 ? 10 : 20)
    assert.equal(a.releasedBy, hand(n).B!.omit)
    assert.equal(b.start, 10)
    assert.equal(B!.totals.total, n)
    assert.equal(B!.totals.omitted, 1)
  }
})
test('deadline includes exact completion, frees busy slots and removes expired waiters', () => {
  const x = hand(0)
  Object.assign(x.flows[0], { deadline: 10 })
  const r = run(x).A
  assert.deepEqual(
    r.traces.map((t) => [t.outcome, t.end]),
    [
      ['done', 10],
      ['timeout', 15],
      ['timeout', 20],
    ],
  )
  assert.equal(r.traces[2].visits[0].start, 15)
  x.flows[0].deadline = 4
  x.flows[0].interval = 2
  assert.equal(run(x).A.traces[1].visits[0].start, 4)
  const y = hand(3)
  y.flows[0].deadline = 10
  assert.equal(run(y).A.traces[2].visits[0].start, null)
  assert.equal(run(y).A.traces[3].visits[0].start, 10)
})
test('pause freezes work across [5,15), release at start, resume before arrival, deadline during pause', () => {
  const x = hand(0)
  x.A.pause = { id: 'sms', start: 5, end: 15 }
  x.A.services[0].limit = 2
  let r = run(x).A
  assert.deepEqual(
    r.traces.map((t) => [t.visits[0].start, t.end, t.visits[0].paused]),
    [
      [0, 20, 10],
      [20, 30, 0],
      [30, 40, 0],
    ],
  )
  x.A.services[0].ms = 5
  x.flows[0].interval = 5
  r = run(x).A
  assert.deepEqual(
    r.traces.map((t) => [t.visits[0].start, t.end]),
    [
      [0, 5],
      [15, 20],
      [20, 25],
    ],
  )
  x.flows[0].deadline = 7
  x.A.services[0].ms = 10
  r = run(x).A
  assert.equal(r.traces[0].visits[0].paused, 2)
  assert.equal(r.traces[1].visits[0].start, null)
  assert.equal(r.traces[2].visits[0].start, 15)
})
test('cycles, reverse directions, identical endpoints, missing segment and timeout mid-edge', () => {
  const p = parseCode('A -> B -> C -> A\nB -> A\nD -> D', '회로')
  const x = initial(p, 'C', 'C')
  const rt = x.A.routes[0]
  assert.deepEqual(path(p, rt), ['C'])
  rt.via = 'B'
  assert.deepEqual(path(p, rt), ['C', 'A', 'B', 'C'])
  rt.to = 'A'
  assert.deepEqual(path(p, rt), ['C', 'A', 'B', 'A'])
  rt.to = 'D'
  assert.equal(run(x).A.totals.unreachable, 20)
  rt.to = 'C'
  x.flows[0].deadline = 800
  const r = run(x).A
  assert.equal(r.traces[0].visits[0].end, 700)
  assert.equal(r.traces[0].end, 800)
  assert.equal(snapshot(indexRun(r, x.A, x.transit), 799, r.traces[0]).moving, 1)
  assert.equal(snapshot(indexRun(r, x.A, x.transit), 800, r.traces[0]).moving, 0)
})
test('concert: identical arrivals, two senders, real tradeoff and a third replay', () => {
  const x = concert(),
    { A, B } = run(x)
  for (const d of [x.A, x.B!]) {
    const workers = d.services.filter((s) => ['otp', 'sms'].includes(s.id))
    assert.equal(
      workers.reduce((n, s) => n + s.slots, 0),
      2,
    )
    assert.ok(workers.every((w) => w.ms === 900))
  }
  assert.deepEqual(
    A.traces.map((r) => [r.id, r.at, r.due]),
    B!.traces.map((r) => [r.id, r.at, r.due]),
  )
  assert.deepEqual(
    A.flows.map((s) => s.p95),
    [8220, 8370],
  )
  assert.deepEqual(
    B!.flows.map((s) => s.p95),
    [16245, 2560],
  )
  const v = A.traces[18].visits[2]
  assert.deepEqual(
    [v.enter, v.ahead, v.tail, v.releasedBy, wait(v)],
    [2830, 14, 'F1-0018', 'F1-0017', 6590],
  )
  x.B = { ...x.A, omit: v.releasedBy }
  assert.equal(run(x).B!.traces[18].end, 9495)
})
test('one millisecond and 103rd order boundary', () => {
  const x = run(scenario('one-ms').input)
  assert.deepEqual([x.A.totals.done, x.B!.totals.done], [12, 6])
  const y = run(scenario('order-103').input)
  assert.equal(y.A.traces.find((r) => r.outcome === 'rejected')!.id, 'F1-0103')
  assert.equal(y.B!.totals.done, 103)
})

// A separate millisecond reference model for a single station. No events, heap,
// completion prediction, index or simulation helper from the production model.
function reference(x: Input) {
  const s = x.A.services[0],
    stop = x.A.pause
  const rows = arrivals(x.flows).map((r) => ({
    ...r,
    left: s.ms,
    start: null as number | null,
    end: -1,
    outcome: '',
  }))
  const working: typeof rows = [],
    line: typeof rows = []
  for (let t = 0; t <= Math.max(...rows.map((r) => r.due)); t++) {
    const paused = stop && stop.start <= t && stop.end > t
    for (const group of [working, line])
      for (let i = group.length - 1; i >= 0; i--) {
        const r = group[i]
        if (!r.left || r.due === t) {
          r.end = t
          r.outcome = !r.left ? 'done' : 'timeout'
          group.splice(i, 1)
        }
      }
    function serve() {
      while (!paused && line.length && working.length < s.slots) {
        const r = line.shift()!
        r.start = t
        working.push(r)
      }
    }
    serve()
    for (const r of rows)
      if (r.at === t) {
        line.push(r)
        serve()
        if (line.length > s.limit) {
          line.pop()
          r.outcome = 'rejected'
          r.end = t
        }
      }
    if (!paused) for (const r of working) r.left--
  }
  return rows.map((r) => [r.start, r.end, r.outcome])
}
let seed = 0x20261218
function random(n: number) {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
  return seed % n
}
test('500 seeded single-station trials against an independent 1 ms model', () => {
  for (let i = 0; i < 500; i++) {
    const x = hand(4)
    x.B = null
    x.A.services[0] = { id: 'sms', slots: 1 + random(4), limit: random(6), ms: 1 + random(15) }
    for (const f of x.flows)
      Object.assign(f, {
        start: random(15),
        interval: random(7),
        deadline: 1 + random(36),
        count: 1 + random(12),
      })
    if (random(2)) x.A.pause = { id: 'sms', start: random(20), end: 20 + random(15) }
    assert.deepEqual(
      run(x).A.traces.map((r) => [r.visits[0].start, r.end, r.outcome]),
      reference(x),
      JSON.stringify(x),
    )
  }
})
function compareSnapshots(result: Result, d: Design, transit: number) {
  const index = indexRun(result, d, transit)
  const at = (time: number) => snapshot(index, time, result.traces[0])
  const times = index.times.flatMap((t) => [t - 1, t, t + 1]).filter((t) => t >= 0)
  const saved = times.map(at)
  for (let i = times.length - 1; i >= 0; i--) {
    const t = times[i],
      actual = at(t)
    assert.deepEqual(actual, saved[i])
    const rows = result.traces.filter((r) => r.outcome !== 'omitted' && r.at <= t)
    assert.equal(
      rows.length,
      actual.done + actual.failed + actual.unreachable + actual.moving + actual.working + actual.waiting,
    )
    assert.equal(rows.filter((r) => r.outcome === 'done' && r.end <= t).length, actual.done)
    const visits = rows.flatMap((r) => r.visits).filter((v) => v.enter <= t && v.end > t)
    for (const s of d.services) {
      const q = actual.pools.get(s.id)!
      const here = visits.filter((v) => v.node === s.id)
      assert.equal(q.busy, here.filter((v) => v.start !== null && v.start <= t).length)
      assert.equal(q.queue, here.length - q.busy)
      assert.ok(q.queue <= s.limit && q.busy <= s.slots)
    }
  }
  assert.equal(
    result.totals.total,
    result.totals.done + result.totals.rejected + result.totals.timeout + result.totals.unreachable,
  )
}
test('reverse seek and conservation at every event and adjacent millisecond on 40 mixed runs', () => {
  for (let i = 0; i < 40; i++) {
    const x = concert()
    x.transit = random(22) + 1
    x.A.pause = { id: ['sms', 'web', 'login'][random(3)], start: random(60), end: 60 + random(50) }
    x.A.services.forEach((s) =>
      Object.assign(s, { ms: 1 + random(18), limit: random(6), slots: random(4) + 1 }),
    )
    x.flows.forEach((f) =>
      Object.assign(f, { start: random(20), deadline: 1 + random(150), interval: random(10) }),
    )
    compareSnapshots(run(x).A, x.A, x.transit)
  }
})
test('files reproduce across key order, reject invalid shapes, budget and hash changes', async () => {
  for (const id of ['Hand-0', 'Hand-3', 'Hand-4', 'Concert', 'one-ms', 'order-103']) {
    const raw = await readFile('examples/' + id + '.orbit.json', 'utf8')
    const s = await restore(raw)
    assert.equal(save(s, s.view), raw)
  }
  const s = await execute(concert())
  const raw = save(s, s.view)
  const changed = JSON.parse(raw)
  changed.input.A.project = Object.fromEntries(Object.entries(changed.input.A.project).reverse())
  assert.deepEqual((await restore(JSON.stringify(changed))).hashes, s.hashes)
  for (const mutate of [
    (f: any) => f.input.A.services[0].slots++,
    (f: any) => f.arrivals[0].at++,
    (f: any) => (f.input.A.services[0].slots = 0),
    (f: any) => (f.input.B.services[0].id = 'gone'),
    (f: any) => (f.input.B.routes[1].via = 'gone'),
    (f: any) => (f.input.B.pause = { id: 'gone', start: 0, end: 1 }),
    (f: any) => (f.input.A.project.nodes[0].type = '__proto__'),
    (f: any) => (f.input.A.routes = []),
    (f: any) => (f.input.B.omit = 'F1-0000'),
    (f: any) => (f.input.flows[0].count = 5000),
    (f: any) => (f.input.transit = 0),
    (f: any) => (f.input.flows[0].interval = 0.1),
    (f: any) => (f.format = 'orbit-lab/2'),
    (f: any) => (f.view.id = '404'),
    (f: any) => (f.view.time = -1),
    (f: any) => (f.hashes.A = 'wrong'),
    (f: any) => (f.hashes.B = 'wrong'),
    (f: any) => (f.unexpected = 1),
  ]) {
    const f = JSON.parse(raw)
    mutate(f)
    await assert.rejects(restore(JSON.stringify(f)))
  }
  await assert.rejects(restore('['))
  await assert.rejects(restore(' '.repeat(2000001)))
  const x = initial(
    parseCode('A -> B -> C -> D -> E -> F -> G -> H -> I -> J -> K -> L -> M', '한도'),
    'A',
    'M',
  )
  x.flows[0].count = 5000
  assert.throws(() => validateInput(x), /60,000/)
})
test('rejection evidence uses actual occupancy, including expiration and resume', () => {
  for (const [name, id, end] of [
    ['one-ms', 'F1-0001', 226],
    ['order-103', 'F1-0101', 10326],
  ] as const) {
    const x = scenario(name),
      d = x.input[x.view.side]!,
      result = run(x.input)[x.view.side]!
    const row = result.traces.findIndex((t) => t.id === x.view.id)
    const earlier = aheadOf(result, row, 2)
    const by = firstRelease(earlier, d.services[2].ms)
    assert.deepEqual([by.id, by.end, by.expired, by.end - x.view.time], [id, end, false, 1])
    assert.equal(earlier.length, name === 'one-ms' ? 1 : 2)
  }
  const x = hand(3)
  x.B = null
  x.A.services[0].limit = 0
  x.A.pause = { id: 'sms', start: 1, end: 7 }
  x.flows[0].deadline = 5
  const earlier = aheadOf(run(x).A, 2, 0)
  assert.deepEqual(
    earlier.map((r) => r.id),
    ['F1-0001', 'F1-0002'],
  )
  const by = firstRelease(earlier, 10)
  assert.deepEqual([by.id, by.end, by.expired, by.paused], ['F1-0001', 5, true, 4])
  const tie = firstRelease(
    [
      { ...earlier[0], end: 11, paused: 2 },
      { ...earlier[1], end: 11, paused: 1 },
    ],
    10,
  )
  assert.equal(tie.id, 'F1-0002')
})
test('failure markers are instantaneous, never attribute a deadline between stations to a building', () => {
  const x = initial(parseCode('A -> B', '이동'), 'A', 'B')
  for (const due of [119, 120, 121, 440, 441]) {
    x.flows[0].deadline = due
    const result = run(x).A
    const idx = indexRun(result, x.A, x.transit)
    const r = result.traces[0]
    assert.equal(snapshot(idx, due, r).failure?.node, due === 119 ? 'A' : due === 441 ? 'B' : undefined)
    assert.equal(snapshot(idx, due + 1, r).failure, null)
  }
})
