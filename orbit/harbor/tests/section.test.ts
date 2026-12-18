import { test } from 'node:test'
import assert from 'node:assert/strict'
import { db, frame, repair, study } from '../src/harbor/model'
import { keys } from '../src/harbor/timing'
import { assignment } from '../src/harbor/sectionState'
import { fromLink, link } from '../src/harbor/links'
test('Section and overview round trips retain the time, request and design, not a new input', () => {
  for (const h of [
    '#collision/db',
    '#collision/2/1/B/53/0/1/db',
    '#timing/queue/20/30/1/40/port',
    '#timing/queue/29/30/1/39/0/0/port',
  ]) {
    const c = fromLink(h)!
    assert.equal(c.alternate, true)
    assert.equal(link(c), h)
    const ref = fromLink(h.slice(0, h.lastIndexOf('/')))!
    assert.deepEqual({ ...ref, alternate: true }, c)
  }
  assert.equal(link(fromLink('#timing')!), '#timing/queue/20/30/1/30')
  for (const h of [
    '#collision/port',
    '#timing/db',
    '#timing/port/port',
    '#collision/db/db',
    '#timing/queue/20/30/1/40/db',
  ])
    assert.equal(fromLink(h), undefined)
})
test('Every physical slot in the cutaway matches all 2,646 schedules, including both sides of each release', () => {
  for (const strict of [true, false])
    for (const design of keys)
      for (let pay = 10; pay <= 30; pay++)
        for (let arrival = 20; arrival <= 40; arrival++) {
          const s = study(repair, { pay, arrival, strict, design })
          const pair = s.B.pairs[0]
          const times = new Set(
            pair.flatMap((r) => {
              const v = db(r)
              return [v.enter, v.start ?? v.end, v.end].flatMap((x) => [x - 0.01, x, x + 0.01])
            }),
          )
          for (const time of times) {
            const f = frame(s, 'B', time)
            const a = assignment(f)
            let busy = 0
            for (const [i, r] of pair.entries()) {
              const v = db(r)
              const active = v.start !== null && time >= v.start && time < v.end
              const waiting = time >= v.enter && time < (v.start ?? v.end)
              assert.equal(a.work.includes(i), active)
              assert.equal(a.rack === i, waiting)
              if (active) {
                busy++
                assert(a.vehicles[i].progress >= 0 && a.vehicles[i].progress < 1)
              } else assert.equal(a.vehicles[i].progress, 0)
              if (time >= v.end) assert.equal(a.vehicles[i].phase, r.outcome)
            }
            assert.equal(a.work.filter((x) => x !== null).length, busy)
            assert(busy <= f.slots)
            assert(a.rack < 0 || f.seats === 1)
          }
        }
})
