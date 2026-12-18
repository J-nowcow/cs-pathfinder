// All model time is integer milliseconds. No wall clock, DOM or playback state.
import { type Design, type Row, type Pause, type Input, path, validateInput } from './spec'

export type Outcome = 'done' | 'rejected' | 'timeout' | 'unreachable' | 'omitted'
export type Visit = {
  node: string
  enter: number
  start: number | null
  end: number
  ahead: number
  busy: number
  tail: string | null
  releasedBy: string | null
  paused: number
  stopped: boolean
}
export type Trace = Row & { outcome: Outcome; end: number; visits: Visit[] }
export type Stats = Record<Outcome, number> & { total: number; p95: number | null }
export type Result = { traces: Trace[]; totals: Stats; flows: Stats[]; end: number }
export function summarize(rows: Trace[]): Stats {
  const s: Stats = { total: 0, done: 0, rejected: 0, timeout: 0, unreachable: 0, omitted: 0, p95: null }
  const times: number[] = []
  for (const r of rows) {
    s[r.outcome]++
    if (r.outcome !== 'omitted') s.total++
    if (r.outcome === 'done') times.push(r.end - r.at)
  }
  times.sort((a, b) => a - b)
  s.p95 = times[Math.ceil(times.length * 0.95) - 1] ?? null
  return s
}
export function wait(v: Visit) {
  return (v.start ?? v.end) - v.enter
}

const enum Kind {
  Complete,
  Expire,
  Resume,
  Arrive,
}
type Event = { t: number; kind: Kind; row: number }
function before(a: Event, b: Event) {
  return a.t !== b.t ? a.t < b.t : a.kind !== b.kind ? a.kind < b.kind : a.row < b.row
}
// Binary min heap. A cancelled completion becomes a no-op after expiration.
class Calendar {
  data: Event[] = []
  put(t: number, kind: Kind, row: number) {
    const e = { t, kind, row },
      a = this.data
    let i = a.length
    while (i > 0) {
      const p = (i - 1) >> 1
      if (!before(e, a[p])) break
      a[i] = a[p]
      i = p
    }
    a[i] = e
  }
  take() {
    const a = this.data,
      e = a[0],
      tail = a.pop()!
    if (a.length) {
      let i = 0
      while (i * 2 + 1 < a.length) {
        let j = i * 2 + 1
        if (j + 1 < a.length && before(a[j + 1], a[j])) j++
        if (!before(a[j], tail)) break
        a[i] = a[j]
        i = j
      }
      a[i] = tail
    }
    return e
  }
}
export function stopped(p: Pause | null, id: string, t: number) {
  return p !== null && p.id === id && t >= p.start && t < p.end
}
// Expiration can unlink a request from anywhere in a FIFO. Keep both
// neighbors by row ID so neither dequeue nor removal has to scan the line.
class WaitingLine {
  private links = new Map<number, { prev: number | null; next: number | null }>()
  head: number | null = null
  tail: number | null = null
  get size() {
    return this.links.size
  }
  append(i: number) {
    this.links.set(i, { prev: this.tail, next: null })
    if (this.tail === null) this.head = i
    else this.links.get(this.tail)!.next = i
    this.tail = i
  }
  first(test: (row: number) => boolean) {
    for (let row = this.head; row !== null; row = this.links.get(row)!.next) {
      if (test(row)) return row
    }
    return this.head
  }
  remove(i: number) {
    const link = this.links.get(i)
    if (!link) return false
    const { prev, next } = link
    if (prev === null) this.head = next
    else this.links.get(prev)!.next = next
    if (next === null) this.tail = prev
    else this.links.get(next)!.prev = prev
    return this.links.delete(i)
  }
}
type Pool = {
  slots: number
  ms: number
  limit: number
  working: Set<number>
  line: WaitingLine
  released: string[]
}
function simulate(d: Design, input: Input, rows: Row[], priority?: { node: string; flow: number }): Result {
  const paths = d.routes.map((r) => path(d.project, r))
  const pools = new Map<string, Pool>()
  for (const s of d.services)
    pools.set(s.id, { ...s, working: new Set(), line: new WaitingLine(), released: [] })
  const cal = new Calendar(),
    finished = new Set<number>()
  const traces: Trace[] = rows.map((r, i) => {
    if (r.id === d.omit) finished.add(i)
    else {
      cal.put(r.at, Kind.Arrive, i)
      cal.put(r.due, Kind.Expire, i)
    }
    return { ...r, outcome: 'omitted', end: r.at, visits: [] }
  })
  const pause = d.pause
  if (pause) cal.put(pause.end, Kind.Resume, -1)
  const dirty = new Set<string>()
  let t = 0
  function finish(i: number, outcome: Outcome) {
    const r = traces[i]
    r.end = t
    r.outcome = outcome
    finished.add(i)
  }
  function start(i: number, s: Pool, by: string | null) {
    const v = traces[i].visits.at(-1)!
    v.start = t
    v.releasedBy = by
    s.working.add(i)
    const end = t + s.ms
    const delay =
      pause && pause.id === v.node && t < pause.start && end > pause.start ? pause.end - pause.start : 0
    cal.put(end + delay, Kind.Complete, i)
  }
  function release(i: number, s: Pool, v: Visit) {
    s.working.delete(i)
    v.end = t
    if (pause && v.node === pause.id)
      v.paused = Math.max(0, Math.min(t, pause.end) - Math.max(v.start!, pause.start))
    s.released.push(traces[i].id)
    dirty.add(v.node)
  }
  // Expire and release the entire time slice before assigning any freed slots.
  function dispatch() {
    for (const node of dirty) {
      const s = pools.get(node)!
      if (!stopped(pause, node, t)) {
        while (s.working.size < s.slots && s.line.size) {
          const i = priority?.node === node
            ? s.line.first((row) => traces[row].flow === priority.flow)!
            : s.line.head!
          s.line.remove(i)
          start(i, s, s.released.shift() ?? null)
        }
      }
      s.released.length = 0
    }
    dirty.clear()
  }
  while (cal.data.length) {
    const next = cal.data[0]
    if (dirty.size && (next.t !== t || next.kind === Kind.Arrive)) dispatch()
    const { t: now, kind, row: i } = cal.take()
    t = now
    if (kind === Kind.Resume) {
      dirty.add(pause!.id)
      continue
    }
    if (finished.has(i)) continue
    const r = traces[i],
      route = paths[r.flow],
      v = r.visits.at(-1)
    if (kind === Kind.Complete) {
      release(i, pools.get(v!.node)!, v!)
      if (r.visits.length === route.length) finish(i, 'done')
      else cal.put(t + input.transit, Kind.Arrive, i)
    } else if (kind === Kind.Expire) {
      if (v) {
        const s = pools.get(v.node)!
        if (s.working.has(i)) release(i, s, v)
        else if (s.line.remove(i)) v.end = t
      }
      finish(i, 'timeout')
    } else {
      if (!route.length) {
        finish(i, 'unreachable')
        continue
      }
      const node = route[r.visits.length],
        s = pools.get(node)!
      const blocked = stopped(pause, node, t)
      r.visits.push({
        node,
        enter: t,
        start: null,
        end: t,
        ahead: s.line.size,
        busy: s.working.size,
        tail: s.line.tail === null ? null : traces[s.line.tail].id,
        releasedBy: null,
        paused: 0,
        stopped: blocked,
      })
      if (!blocked && s.working.size < s.slots) start(i, s, null)
      else if (s.line.size >= s.limit) finish(i, 'rejected')
      else s.line.append(i)
    }
  }
  if (finished.size !== rows.length) throw Error('미완료 요청이 남았어요.')
  return {
    traces,
    totals: summarize(traces),
    flows: input.flows.map((_, i) => summarize(traces.filter((r) => r.flow === i))),
    end: Math.max(0, ...traces.map((r) => (r.outcome === 'omitted' ? 0 : r.end))),
  }
}
export function runPriority(input: Input, priority: { node: string; flow: number }) {
  const rows = validateInput(input)
  return simulate(input.A, input, rows, priority)
}

export function run(input: Input) {
  const rows = validateInput(input)
  return { rows, A: simulate(input.A, input, rows), B: input.B ? simulate(input.B, input, rows) : null }
}
