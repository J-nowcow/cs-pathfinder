import { db, type Frame } from './model'

// The DB clock owns each berth. Platform numbers are a visual convention:
// first arrival goes to the rear track, with input order breaking a tie.
// All released vehicles are off the service floor, including those whose
// deadline elapsed during work. A parked vehicle denotes a result, not a visit.
export function assignment(f: Frame) {
  const first = db(f.pay).enter <= db(f.settle).enter ? 0 : 1
  const work: Array<number | null> = Array.from({ length: f.slots }, () => null)
  const rack = f.stages.indexOf('wait')
  const vehicles = f.pair.map((r, i) => {
    const v = db(r)
    const phase = f.stages[i]
    const route = i === first ? 0 : 1
    const slot = f.slots === 2 ? route : 0
    const progress = phase === 'work' && v.start !== null ? (f.t - v.start) / f.serviceTime : 0
    const approach = phase === 'move' ? (f.t - r.visits[0].end) / (v.enter - r.visits[0].end) : 0
    if (phase === 'work') work[slot] = i
    return { phase, route, slot, progress, approach, id: r.id }
  })
  return { work, rack, vehicles }
}
