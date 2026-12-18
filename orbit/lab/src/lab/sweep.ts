import { run, type Result, type Stats, type Outcome } from './engine'
import {
  check,
  integer,
  path,
  validateInput,
  type Design,
  type Input,
  type Side,
  type View,
} from './spec'
export type Range = { side: Side; id: string; low: number; high: number }
export type Impact = {
  view: View
  before: Outcome
  after: Outcome
  kind: 'outcome' | 'duration' | 'same' | 'empty'
}
export type Sample = { ms: number; stats: Stats; impact: Impact | null }
export type Sweep = { samples: Sample[]; ranges: [number, number][] }
export function budget(input: Input, d: Design) {
  const cost = d.routes.reduce(
    (n, rt, i) => n + Math.max(1, path(d.project, rt).length) * input.flows[i].count,
    0,
  )
  return Math.min(201, Math.floor(1200000 / cost))
}
function timed(d: Design, id: string, ms: number): Design {
  return { ...d, services: d.services.map((s) => (s.id === id ? { ...s, ms } : s)) }
}
export function pair(x: Input, { side, id }: Range, upper: number): Input {
  const d = x[side]!
  return { ...x, A: timed(d, id, upper - 1), B: timed(d, id, upper) }
}
// Report the earliest failure whose outcome changed. Only when no outcome
// changed do we look for the first change in completion time. Iteration order
// resolves ties without relying on object identity or locale-dependent sorting.
function impact(a: Result, b: Result): Impact {
  let best: Impact | undefined
  let rank = Infinity
  for (const [i, left] of a.traces.entries()) {
    const right = b.traces[i]
    if (left.outcome === 'omitted') continue
    const kind =
      left.outcome !== right.outcome ? 'outcome' : left.end !== right.end ? 'duration' : 'same'
    const priority = kind === 'outcome' ? 0 : kind === 'duration' ? 1 : 2
    const side: Side =
      kind === 'outcome'
        ? right.outcome !== 'done' && (left.outcome === 'done' || right.end <= left.end)
          ? 'B'
          : 'A'
        : right.end <= left.end
          ? 'B'
          : 'A'
    const time = kind === 'same' ? left.at : side === 'B' ? right.end : left.end
    if (!best || priority < rank || (priority === rank && time < best.view.time)) {
      rank = priority
      best = { view: { side, id: left.id, time }, before: left.outcome, after: right.outcome, kind }
    }
  }
  return (
    best ?? {
      kind: 'empty',
      before: 'omitted',
      after: 'omitted',
      view: { side: 'A', time: 0, id: a.traces[0].id },
    }
  )
}
export function sweep(x: Input, range: Range, progress?: (i: number) => void): Sweep {
  validateInput(x)
  const { side, id, low, high } = range
  check(side === 'A' || side === 'B', 'A 또는 B를 선택하세요.')
  const d = x[side]
  check(d && d.services.some((s) => s.id === id), '기준 설계 또는 서비스 ID가 없습니다.')
  integer(low, 1, 59999, '시작(ms)')
  integer(high, low + 1, 60000, '끝(ms)')
  const cap = budget(x, d)
  check(high - low + 1 <= cap, '이 설계에서는 한 번에 ' + cap + '개 값까지 검사합니다. 범위를 줄이세요.')
  const samples: Sample[] = [],
    ranges: [number, number][] = []
  let last: Result | undefined
  for (let ms = low; ms <= high; ms++) {
    const r = run({ ...x, A: timed(d, id, ms), B: null }).A
    samples.push({ ms, stats: r.totals, impact: last ? impact(last, r) : null })
    if (r.totals.rejected + r.totals.timeout > 0) {
      const tail = ranges.at(-1)
      if (tail && tail[1] === ms - 1) tail[1] = ms
      else ranges.push([ms, ms])
    }
    last = r
    progress?.(samples.length)
  }
  return { samples, ranges }
}
