// The harbor is a lens on a small orbit-lab/1 input. It never schedules events.
import { scaled, unit, evidence, type Trial } from './timing'
import preset from '../../examples/collision.input.json'
import { run, wait, type Trace, type Result } from '../lab/engine'
import { execute, save } from '../lab/file'
import { type Input, type Side, type View } from '../lab/spec'

export type Knobs = { ms: number; seats: number; deadline: number }
export const base: Knobs = {
  ms: preset.B.services.find((x) => x.id === 'pay')!.ms,
  seats: preset.B.services.find((x) => x.id === 'db')!.limit,
  deadline: preset.flows[1].deadline,
}
export const repair: Knobs = { ...base, seats: 1 }
export const example = (k: Knobs): Input => {
  const input = structuredClone(preset) as Input
  input.A = structuredClone(input.B!)
  input.B!.services.find((s) => s.id === 'pay')!.ms = k.ms
  input.B!.services.find((s) => s.id === 'db')!.limit = k.seats
  input.flows[1].deadline = k.deadline
  return input
}
export function study(k: Knobs, trial?: Trial) {
  const scale = trial ? unit : 1
  const input = trial ? scaled(trial) : example(k)
  const { A, B, rows } = run(input)
  const before = analyze(A),
    after = analyze(B!)
  const span = Math.max(
    before.pairs[0][0].end,
    before.pairs[0][1].end,
    after.pairs[0][0].end,
    after.pairs[0][1].end,
    5 * scale,
  )
  return { scale, trial, input, A: before, B: after, rows, span, end: Math.max(A.end, B!.end) }
}
export type Study = ReturnType<typeof study>
export function analyze(result: Result) {
  const { traces, totals } = result
  const payments = traces.filter((r) => r.flow === 0),
    settlements = traces.filter((r) => r.flow === 1)
  const pairs = payments.map((p, i) => [p, settlements[i]])
  const failures = traces.filter((x) => x.outcome !== 'done').sort((a, b) => a.end - b.end)
  const first = failures[0]
  const waits = traces.map((x) => wait(db(x)))
  return {
    result,
    totals,
    pairs,
    failures,
    first,
    wait: Math.max(...waits),
    waiting: waits.filter(Boolean).length,
  }
}
export const db = (r: Trace) => r.visits.find((v) => v.node === 'db')!
export function focusEvent(pair: Trace[]) {
  const fail = pair.find((x) => x.outcome !== 'done')
  const delayed = pair.find((r) => wait(db(r)) > 0)
  const selected = fail ?? delayed ?? pair[1]
  return { fail, delayed, time: fail?.end ?? db(selected).enter, flow: selected.flow }
}
export type Stage = 'ready' | 'pay' | 'move' | 'wait' | 'work' | 'done' | 'rejected' | 'timeout'
export function phase(r: Trace, t: number): Stage {
  if (t < r.at) return 'ready'
  if (t >= r.end)
    return r.outcome === 'rejected' ? 'rejected' : r.outcome === 'timeout' ? 'timeout' : 'done'
  const v = db(r)
  if (t < v.enter) return t < r.visits[0].end ? 'pay' : 'move'
  if (v.start === null || t < v.start) return 'wait'
  return 'work'
}
export function frame(s: Study, side: Side, t: number) {
  const plan = s[side]
  const number = plan.pairs.findLastIndex(([p]) => p.at <= t)
  const pair = plan.pairs[Math.max(0, number)]
  const [pay, settle] = pair
  const stages = pair.map((r) => phase(r, t))
  const d = s.input[side]!
  const seats = d.services.find((x) => x.id === 'db')!.limit
  const service = d.services.find((x) => x.id === 'db')!
  const slots = service.slots
  const ms = d.services.find((x) => x.id === 'pay')!.ms
  const rejected = stages.includes('rejected')
  const timeout = stages.includes('timeout')
  const waiting = stages.includes('wait')
  const busy = stages.includes('work')
  return {
    scale: s.scale,
    slots,
    serviceTime: service.ms,
    plan,
    t,
    side,
    number,
    pair,
    pay,
    settle,
    stages,
    ms,
    seats,
    rejected,
    timeout,
    waiting,
    busy,
  }
}
export type Frame = ReturnType<typeof frame>
export type Cursor = {
  k: Knobs
  side: Side
  time: number
  flow: number
  full: boolean
  trial?: Trial
  alternate?: boolean
}
export function initialCursor(): Cursor {
  const s = study(repair)
  return { k: repair, side: 'A', time: s.A.first.end, flow: s.A.first.flow, full: false }
}
export function viewAt(s: Study, c: Cursor): View {
  const f = frame(s, c.side, c.time)
  // The interoperable format has integer times. Quantize toward the event
  // which has already happened, never across the next event boundary.
  return { id: f.pair[c.flow].id, side: c.side, time: Math.floor(c.time) }
}
export async function exportTrial(s: Study, c: Cursor) {
  const v = viewAt(s, c)
  if (s.trial) return JSON.stringify(await evidence(s.trial, v), null, 2) + '\n'
  const session = await execute(s.input, v)
  return save(session, v)
}
