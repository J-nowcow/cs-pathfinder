import { stopped, type Result, type Trace } from './engine'
import { type Design, path } from './spec'
export const colors = ['#ff9428', '#00e4cb', '#c291ff', '#ff638c']
type Span = { begin: number[]; end: number[] }
type Flight = { id: string; flow: number; edge: string; begin: number; end: number }
export type Traffic = {
  pools: Map<string, { busy: number; queue: number; stopped: boolean; slots: number }>
  dots: { edge: string; color: string; t: number; chosen: boolean; id: string }[]
  moving: number
  working: number
  waiting: number
  done: number
  failed: number
  unreachable: number
  active: string
  failure: { node: string; kind: 'timeout' | 'rejected' } | null
}
const asc = (a: number, b: number) => a - b
export function upper(list: number[], t: number) {
  let a = 0,
    b = list.length
  while (a < b) {
    const m = (a + b) >>> 1
    if (list[m] <= t) a = m + 1
    else b = m
  }
  return a
}
function count(span: Span, t: number) {
  return upper(span.begin, t) - upper(span.end, t)
}
const empty = (): Span => ({ begin: [], end: [] })
function span(s: Span, start: number, end: number) {
  if (end > start) {
    s.begin.push(start)
    s.end.push(end)
  }
}
export function indexRun(r: Result, d: Design, transit: number) {
  const pools = new Map(
    d.services.map((s) => [s.id, { queue: empty(), busy: empty(), slots: s.slots, ms: s.ms }]),
  )
  const done: number[] = [],
    failed: number[] = [],
    unreachable: number[] = [],
    moving: Flight[] = []
  const times = new Set([0, r.end])
  const changes = new Map<number, number>()
  function change(t: number, n: number) {
    changes.set(t, (changes.get(t) ?? 0) + n)
  }
  if (d.pause) for (const t of [d.pause.start, d.pause.end]) if (t <= r.end) times.add(t)
  const paths = d.routes.map((rt) => path(d.project, rt))
  for (const row of r.traces) {
    if (row.outcome === 'omitted') continue
    times.add(row.at)
    times.add(row.end)
    ;(row.outcome === 'done' ? done : row.outcome === 'unreachable' ? unreachable : failed).push(row.end)
    row.visits.forEach((v, i) => {
      const s = pools.get(v.node)!
      times.add(v.enter)
      times.add(v.end)
      const until = v.start ?? v.end
      span(s.queue, v.enter, until)
      if (until > v.enter) {
        change(v.enter, 1)
        change(until, -1)
      }
      if (v.start !== null) {
        times.add(v.start)
        span(s.busy, v.start, v.end)
      }
      if (v.end < row.end) {
        const edge = v.node + '>' + paths[row.flow][i + 1]
        moving.push({
          id: row.id,
          flow: row.flow,
          edge,
          begin: v.end,
          end: Math.min(row.end, v.end + transit),
        })
      }
    })
  }
  let q = 0,
    peak = 0
  const curve = [...changes]
    .sort(([a], [b]) => a - b)
    .map(([t, delta]) => {
      q += delta
      peak = Math.max(q, peak)
      return { t, q }
    })
  for (const s of pools.values())
    for (const v of [s.queue, s.busy]) {
      v.begin.sort(asc)
      v.end.sort(asc)
    }
  moving.sort((a, b) => a.begin - b.begin)
  return {
    pools,
    done: done.sort(asc),
    failed: failed.sort(asc),
    unreachable: unreachable.sort(asc),
    moving,
    begins: moving.map((m) => m.begin),
    transit,
    pause: d.pause,
    times: [...times].sort(asc),
    curve,
    peak,
  }
}
export type Index = ReturnType<typeof indexRun>
export function snapshot(index: Index, t: number, row: Trace): Traffic {
  const pools: Traffic['pools'] = new Map()
  let working = 0,
    waiting = 0
  for (const [id, s] of index.pools) {
    const busy = count(s.busy, t),
      queue = count(s.queue, t)
    working += busy
    waiting += queue
    pools.set(id, { busy, queue, slots: s.slots, stopped: stopped(index.pause, id, t) })
  }
  const { begins, transit, moving } = index
  const flights: Flight[] = []
  for (let i = upper(begins, t - transit); i < moving.length && moving[i].begin <= t; i++) {
    if (moving[i].end > t) flights.push(moving[i])
  }
  // Only marker density is capped. Counters and the selected flight stay exact.
  const dots: Traffic['dots'] = []
  const stride = Math.ceil(flights.length / 96)
  flights.forEach((m, i) => {
    if (m.id === row.id || !(i % stride))
      dots.push({
        edge: m.edge,
        id: m.id,
        chosen: m.id === row.id,
        color: colors[m.flow],
        t: (t - m.begin) / transit,
      })
  })
  dots.sort((a, b) => Number(a.chosen) - Number(b.chosen))
  const active = row.visits.find((v) => v.enter <= t && t < v.end)?.node ?? ''
  const last = row.visits.at(-1)
  let failure: Traffic['failure'] = null
  if (
    last &&
    row.end === t &&
    last.end === t &&
    (row.outcome === 'timeout' || row.outcome === 'rejected')
  ) {
    // A deadline can also fall exactly on a successful non-final departure.
    // That station had already released its slot. Do not mark it as failed.
    if (last.start === null || last.end - last.start - last.paused < index.pools.get(last.node)!.ms)
      failure = { node: last.node, kind: row.outcome }
  }
  return {
    failure,
    pools,
    dots,
    working,
    waiting,
    moving: flights.length,
    done: upper(index.done, t),
    failed: upper(index.failed, t),
    unreachable: upper(index.unreachable, t),
    active,
  }
}

// Reconstruct the FIFO just before this arrival, including only earlier rows in
// the same millisecond. Storing every queue at every arrival would be quadratic.
export function aheadOf(result: Result, atRow: number, step: number) {
  const visit = result.traces[atRow].visits[step],
    time = visit.enter
  const earlier: {
    i: number
    id: string
    flow: number
    enter: number
    start: number | null
    end: number
    paused: number
    busy: boolean
  }[] = []
  result.traces.forEach((r, i) => {
    for (const v of r.visits) {
      if (v.node !== visit.node || v.end <= time || v.enter > time || (v.enter === time && i >= atRow))
        continue
      earlier.push({
        i,
        id: r.id,
        flow: r.flow,
        enter: v.enter,
        start: v.start,
        end: v.end,
        paused: v.paused,
        busy: v.start !== null && v.start <= time,
      })
    }
  })
  return earlier.sort((a, b) => Number(b.busy) - Number(a.busy) || a.enter - b.enter || a.i - b.i)
}

// Tie order agrees with the model even when a non-final stage completes
// exactly at the deadline and the request then expires before its next hop.
export function firstRelease(ahead: ReturnType<typeof aheadOf>, ms: number) {
  return ahead
    .filter((x) => x.busy)
    .map((x) => ({ ...x, expired: x.end - x.start! - x.paused < ms }))
    .sort((a, b) => a.end - b.end || Number(a.expired) - Number(b.expired) || a.i - b.i)[0]
}
