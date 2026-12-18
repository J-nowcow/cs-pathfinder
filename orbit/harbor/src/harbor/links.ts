import { initialCursor, repair, study, focusEvent, type Cursor, type Knobs } from './model'
import { defaultTrial, type DesignKey, type Trial } from './timing'
export function link(c: Cursor): string {
  // The camera is a link preference. The exported experiment schema stays unchanged.
  return locationFor(c) + (c.alternate ? (c.trial ? '/port' : '/db') : '')
}
function locationFor(c: Cursor) {
  const t = Math.floor(c.time * 100 + 1e-7) / 100,
    q = c.trial
  const ext =
    c.flow === 0 || c.full || (q && q.design !== 'two' && q.pay + 10 > q.arrival)
      ? '/' + c.flow + '/' + Number(c.full)
      : ''
  if (q) return '#timing/' + [q.design, q.pay, q.arrival, q.strict ? 1 : 100, t].join('/') + ext
  if (c.side === 'A' && c.time === 3 && c.k.ms === 2 && c.k.seats === 1 && !ext) return '#collision'
  return '#collision/' + [c.k.ms, c.k.seats, c.side, t].join('/') + ext
}
export function fromLink(hash: string): Cursor | undefined {
  const suffix = hash.startsWith('#timing') ? '/port' : '/db'
  const alternate = hash.endsWith(suffix)
  if (alternate && !hash.startsWith('#')) return
  const cursor = parseLocation(alternate ? hash.slice(0, -suffix.length) : hash)
  return cursor && alternate ? { ...cursor, alternate: true } : cursor
}
function parseLocation(hash: string): Cursor | undefined {
  if (hash === '#timing')
    return { ...initialCursor(), side: 'B', trial: defaultTrial, time: defaultTrial.arrival }
  if (hash === '' || hash === '#collision') return initialCursor()
  const match =
    /^#timing\/(one|queue|two)\/(1\d|2\d|30)\/(2\d|3\d|40)\/(1|100)\/(\d{1,4}(?:\.\d{1,2})?)(?:\/([01])\/([01]))?$/.exec(
      hash,
    )
  const normal =
    /^#collision\/([123])\/([01])\/([AB])\/(\d{1,3}(?:\.\d{1,2})?)(?:\/([01])\/([01]))?$/.exec(hash)
  const m = match ?? normal
  if (!m) return
  const trial: Trial | undefined = match
    ? { design: m[1] as DesignKey, pay: +m[2], arrival: +m[3], strict: m[4] === '1' }
    : undefined
  const k: Knobs = match ? repair : { ...repair, ms: +m[1], seats: +m[2] }
  const s = study(k, trial)
  const n = match ? 5 : 4,
    time = +m[n]
  if (time > s.end) return
  const side = trial || m[3] === 'B' ? 'B' : 'A'
  return {
    trial,
    k,
    time,
    side,
    flow: m[n + 1] ? +m[n + 1] : focusEvent(s[side].pairs[0]).flow,
    full: time > s.span || m[n + 2] === '1',
  }
}
