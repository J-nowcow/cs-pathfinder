import type { Trace } from '../lab/engine'
import { db } from './model'

// Keep intervals half-open. A rejection is a point, never a period of work.
export type Interval = {
  from: number
  to: number
  label: string
  kind: 'api' | 'move' | 'wait' | 'work'
}
export function intervals(trace: Trace) {
  const segments: Interval[] = []
  const add = (kind: Interval['kind'], label: string, from: number, to: number) => {
    if (to > from) segments.push({ kind, label, from, to })
  }
  const api = trace.visits.find((v) => v.node === 'pay')
  const visit = db(trace)
  if (api && api.start !== null) {
    add('api', 'API 처리', api.start, api.end)
    add('move', '이동', api.end, visit.enter)
  }
  add('wait', '대기', visit.enter, visit.start ?? visit.end)
  if (visit.start !== null) add('work', 'DB 처리', visit.start, visit.end)
  return segments
}
