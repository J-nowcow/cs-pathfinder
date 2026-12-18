export const types = {
  web: '웹 서비스',
  api: 'API 서비스',
  db: '데이터베이스',
  queue: '메시지 큐',
  worker: '워커 (알림)',
  cache: '캐시',
  external: '외부 서비스',
}
export type Kind = keyof typeof types
export type Service = { id: string; name: string; type: Kind }
export type Edge = { from: string; to: string }
export type Project = { version: 1; title: string; nodes: Service[]; edges: Edge[] }
export const blank: Project = { version: 1, title: '새 설계', nodes: [], edges: [] }
export const example: Project = {
  version: 1,
  title: '온라인 서점',
  nodes: [
    { id: 'web', type: 'web', name: '웹' },
    { id: 'order', type: 'api', name: '주문 API' },
    { id: 'db', type: 'db', name: '주문 DB' },
    { id: 'queue', type: 'queue', name: '메시지 큐' },
    { id: 'notify', type: 'worker', name: '알림 서버' },
  ],
  edges: [
    { from: 'web', to: 'order' },
    { from: 'order', to: 'db' },
    { from: 'order', to: 'queue' },
    { from: 'queue', to: 'notify' },
  ],
}
export const keyOf = ({ from, to }: Edge) => from + '>' + to
// This projection is only passed to renderers. Keep references to the original
// edges so that choosing one still opens the corresponding full-project editor.
export function directConnections(p: Project, id: string) {
  const center = p.nodes.find((n) => n.id === id)
  if (!center) return
  const edges = p.edges.filter((e) => e.from === id || e.to === id)
  const ids = new Set([id, ...edges.flatMap((e) => [e.from, e.to])])
  const view = { ...p, nodes: p.nodes.filter((n) => ids.has(n.id)), edges }
  return {
    center,
    view,
    incoming: edges.filter((e) => e.to === id && e.from !== id),
    outgoing: edges.filter((e) => e.from === id && e.to !== id),
    loop: edges.find((e) => e.from === id && e.to === id),
  }
}
export type Connections = NonNullable<ReturnType<typeof directConnections>>
export const storageKey = 'orbit.lab.editor.v1'
const idPattern = /^[a-zA-Z가-힣_][a-zA-Z가-힣_0-9-]{0,39}$/
function fail(msg: string): never {
  throw new Error(msg)
}
function object(v: any, fields: string[], where: string) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) fail(where + ' 형식을 확인하세요.')
  for (const k of Object.keys(v))
    if (!fields.includes(k)) fail(where + '에 지원하지 않는 항목이 있어요. (' + k.slice(0, 35) + ')')
}
function validName(v: unknown, max: number) {
  return (
    typeof v === 'string' &&
    v === v.trim() &&
    v.length > 0 &&
    v.length <= max &&
    !/[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(v) &&
    /[^\p{Cf}\s]/u.test(v)
  )
}
export function validate(p: any): Project {
  object(p, ['version', 'title', 'nodes', 'edges'], '설계')
  if (p.version !== 1) fail('버전 1의 Orbit JSON 파일을 선택하세요.')
  if (!validName(p.title, 48)) fail('설계 이름을 1~48자로 입력하세요.')
  if (!Array.isArray(p.nodes) || !Array.isArray(p.edges)) fail('nodes와 edges는 배열이어야 해요.')
  if (p.nodes.length > 40 || p.edges.length > 100) fail('서비스 40개, 연결 100개까지 만들 수 있어요.')
  const ids = new Set(),
    names = new Set(),
    links = new Set()
  for (const [i, n] of p.nodes.entries()) {
    const line = '서비스 ' + (i + 1)
    object(n, ['id', 'type', 'name'], line)
    if (typeof n.id !== 'string' || !idPattern.test(n.id) || n.id.endsWith('-') || ids.has(n.id))
      fail(line + '의 ID를 확인하세요. ID는 서로 달라야 해요.')
    if (typeof n.type !== 'string' || !Object.hasOwn(types, n.type)) fail(line + '의 유형을 확인하세요.')
    if (!validName(n.name, 28)) fail(line + ' 이름을 1~28자로 입력하세요.')
    if (names.has(n.name.normalize()))
      fail('‘' + n.name + '’ 이름을 이미 쓰고 있어요. 다른 이름을 입력하세요.')
    ids.add(n.id)
    names.add(n.name.normalize())
  }
  for (const [i, e] of p.edges.entries()) {
    object(e, ['from', 'to'], '연결 ' + (i + 1))
    if (!ids.has(e.from) || !ids.has(e.to)) fail('연결 ' + (i + 1) + '의 출발지나 도착지 ID가 없어요.')
    if (links.has(keyOf(e))) fail('같은 방향의 연결이 이미 있어요.')
    links.add(keyOf(e))
  }
  return p
}
export function removeNode(p: Project, id: string): Project {
  return {
    ...p,
    nodes: p.nodes.filter((n) => n.id !== id),
    edges: p.edges.filter((e) => e.from !== id && e.to !== id),
  }
}
// Queue order makes ties deterministic, independent of the renderer's sorting.
export function route(p: Project, a: string, b: string) {
  if (!p.nodes.some((n) => n.id === a) || !p.nodes.some((n) => n.id === b)) return []
  const seen = new Set([a]),
    queue = [[a]]
  for (const path of queue) {
    const last = path.at(-1)!
    if (last === b) return path
    for (const e of p.edges)
      if (e.from === last && !seen.has(e.to)) {
        seen.add(e.to)
        queue.push([...path, e.to])
      }
  }
  return []
}
export function printCode(p: Project) {
  return [
    ...p.nodes.map((n) => n.id + ': ' + n.type + ' ' + JSON.stringify(n.name)),
    '',
    ...p.edges.map((e) => e.from + ' -> ' + e.to),
  ]
    .join('\n')
    .trim()
}
export function parseCode(value: string, title: string): Project {
  const p: Project = { version: 1, title, nodes: [], edges: [] }
  if (value.length > 30000) fail('설계 코드는 30,000자까지 입력할 수 있어요.')
  const chains: { line: number; ids: string[] }[] = []
  function at(line: number, msg: string): never {
    return fail(line + '행 · ' + msg)
  }
  function check(line: number) {
    try {
      validate(p)
    } catch (e) {
      at(line, (e as Error).message)
    }
  }
  value.split(/\r?\n/).forEach((source, i) => {
    const s = source.trim(),
      line = i + 1
    if (!s || s.startsWith('#')) return
    const m = s.match(/^([^\s:]+)\s*:\s*(\w+)(?:\s+("(?:[^"\\]|\\.)*"))?$/u)
    if (m) {
      if (!idPattern.test(m[1])) at(line, 'ID는 한글, 영문 또는 _로 시작하세요. 최대 40자예요.')
      if (!Object.hasOwn(types, m[2]))
        at(line, '지원하지 않는 유형이에요. ' + Object.keys(types).join(', ') + ' 중에서 고르세요.')
      let name = m[1]
      if (m[3])
        try {
          name = JSON.parse(m[3])
        } catch {
          at(line, '따옴표 안의 이름을 확인하세요.')
        }
      p.nodes.push({ id: m[1], type: m[2] as Kind, name })
      check(line)
      return
    }
    const ids = s.split(/\s*(?:->|→)\s*/u)
    if (ids.length < 2 || ids.some((t) => !idPattern.test(t) || t.endsWith('-')))
      at(line, '서비스는 A: web "웹" 형식으로, 연결은 A -> B 형식으로 쓰세요.')
    chains.push({ ids, line })
  })
  for (const { ids, line } of chains) {
    for (const [i, id] of ids.entries()) {
      if (!p.nodes.some((n) => n.id === id)) {
        p.nodes.push({ id, name: id, type: 'api' })
        check(line)
      }
      if (i) {
        p.edges.push({ from: ids[i - 1], to: id })
        check(line)
      }
    }
  }
  return p
}
