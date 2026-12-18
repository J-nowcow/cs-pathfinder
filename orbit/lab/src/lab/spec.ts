import { Project, route, validate } from '../model'
export type Flow = { name: string; count: number; start: number; interval: number; deadline: number }
export type Path = { from: string; via: string; to: string }
export type Station = { id: string; slots: number; ms: number; limit: number }
export type Pause = { id: string; start: number; end: number }
export type Design = {
  project: Project
  routes: Path[]
  services: Station[]
  pause: Pause | null
  omit: string | null
}
export type Input = { transit: number; flows: Flow[]; A: Design; B: Design | null }
export type Row = { id: string; flow: number; at: number; due: number }
export type Side = 'A' | 'B'
export type View = { side: Side; id: string; time: number }
export const maxRows = 5000,
  maxVisits = 60000,
  maxBytes = 2_000_000

export function check(ok: unknown, why: string): asserts ok {
  if (!ok) throw new Error(why)
}
export function fields(value: any, names: string[], where: string) {
  check(
    value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      Object.keys(value).length === names.length &&
      names.every((n) => Object.hasOwn(value, n)),
    where + ' 항목을 확인하세요.',
  )
}
export function integer(v: number, min: number, max: number, name: string) {
  check(
    Number.isSafeInteger(v) && v >= min && v <= max,
    name + ' 값은 ' + min + '~' + max + ' 사이의 정수여야 해요.',
  )
}
export function requestId(flow: number, number: number) {
  return 'F' + (flow + 1) + '-' + String(number).padStart(4, '0')
}
export function arrivals(flows: Flow[]): Row[] {
  return flows.flatMap(({ start, interval, count, deadline }, flow) =>
    Array.from({ length: count }, (_, i) => {
      const at = start + i * interval
      return { id: requestId(flow, i + 1), flow, at, due: at + deadline }
    }),
  )
}
export function path(p: Project, { from, via, to }: Path) {
  if (!via) return route(p, from, to)
  const a = route(p, from, via),
    b = route(p, via, to)
  return a.length && b.length ? [...a, ...b.slice(1)] : []
}
export function validateInput(input: Input) {
  fields(input, ['transit', 'flows', 'A', 'B'], '실험 조건')
  const { flows, A, B } = input
  integer(input.transit, 1, 60000, '한 구간 전송 시간(ms)')
  check(
    Array.isArray(flows) && flows.length >= 1 && flows.length <= 4,
    '흐름은 1~4개까지 만들 수 있어요.',
  )
  const names = new Set<string>()
  let total = 0
  for (const [i, f] of flows.entries()) {
    const label = '흐름 ' + (i + 1)
    fields(f, ['name', 'count', 'start', 'interval', 'deadline'], label)
    check(
      typeof f.name === 'string' &&
        f.name.trim() === f.name &&
        f.name.length > 0 &&
        f.name.length <= 16 &&
        !/[\p{C}\u2028\u2029]/u.test(f.name) &&
        !names.has(f.name.normalize()),
      label + ' 이름은 중복 없이 1~16자로 입력하세요.',
    )
    names.add(f.name.normalize())
    integer(f.count, 1, maxRows, label + ' 요청 수')
    integer(f.start, 0, 3600000, label + ' 시작(ms)')
    integer(f.interval, 0, 60000, label + ' 간격(ms)')
    integer(f.deadline, 1, 3600000, label + ' 기한(ms)')
    total += f.count
  }
  check(total <= maxRows, '전체 요청이 ' + total + '건이에요. 합계 5,000건까지 실행할 수 있어요.')
  const rows = arrivals(flows)
  function inspect(d: Design, side: Side) {
    fields(d, ['project', 'routes', 'services', 'pause', 'omit'], side + ' 설계')
    const p = validate(d.project),
      ids = new Set(p.nodes.map((n) => n.id))
    check(ids.size, side + '에 서비스가 없어요. 편집기에서 서비스를 추가하세요.')
    check(
      Array.isArray(d.services) && d.services.length === ids.size,
      side + '의 서비스별 조건이 빠졌어요.',
    )
    const seen = new Set<string>()
    for (const s of d.services) {
      fields(s, ['id', 'ms', 'slots', 'limit'], side + ' 처리 조건')
      check(ids.has(s.id) && !seen.has(s.id), side + '의 처리 조건에 없거나 중복된 서비스 ID가 있어요.')
      seen.add(s.id)
      const label = side + ' · ' + p.nodes.find((n) => n.id === s.id)!.name
      integer(s.slots, 1, 128, label + ' 동시 처리 수')
      integer(s.ms, 1, 60000, label + ' 처리 시간(ms)')
      integer(s.limit, 0, maxRows, label + ' 대기 한도')
    }
    if (d.pause !== null) {
      fields(d.pause, ['id', 'start', 'end'], side + ' 중단 조건')
      check(ids.has(d.pause.id), side + '에서 중단 대상을 다시 선택하거나 중단을 해제하세요.')
      integer(d.pause.start, 0, 360000000, side + ' 중단 시작(ms)')
      integer(d.pause.end, d.pause.start + 1, 360000001, side + ' 중단 종료(ms)')
    }
    check(
      d.omit === null || rows.some((r) => r.id === d.omit),
      side + '에서 제외할 요청 ID가 도착표에 없어요.',
    )
    check(
      Array.isArray(d.routes) && d.routes.length === flows.length,
      side + '의 흐름별 경로를 확인하세요.',
    )
    let visits = 0
    for (const [i, r] of d.routes.entries()) {
      fields(r, ['from', 'via', 'to'], side + ' 경로')
      for (const [id, name] of [
        [r.from, '출발지'],
        [r.to, '도착지'],
        ...(r.via === '' ? [] : [[r.via, '경유지']]),
      ])
        check(
          ids.has(id),
          side + ' · ' + flows[i].name + '의 ' + name + '가 설계에 없어요. 다시 선택하세요.',
        )
      visits += path(p, r).length * flows[i].count
    }
    check(
      visits <= maxVisits,
      side +
        '에서 ' +
        visits +
        '단계를 처리해야 해요. 요청 수와 경로 길이의 곱을 합쳐 60,000단계까지 실행할 수 있어요.',
    )
  }
  inspect(A, 'A')
  if (B !== null) inspect(B, 'B')
  return rows
}
