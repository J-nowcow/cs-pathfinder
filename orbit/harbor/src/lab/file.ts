import { run } from './engine'
import { check, fields, integer, maxBytes, type Input, type View } from './spec'
export const format = 'orbit-lab/1'
export type Hashes = { input: string; A: string; B: string | null }
export type Session = ReturnType<typeof run> & { input: Input; hashes: Hashes; view: View }
const bytes = new TextEncoder()
async function digest(s: string) {
  const hash = await crypto.subtle.digest('SHA-256', bytes.encode(s))
  return Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('')
}
// Call only on validated shapes. Object order has no semantics in input JSON.
function canonical(value: unknown) {
  return JSON.stringify(value, (_, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, v[k]]),
        )
      : v,
  )
}
export async function execute(input: Input, preferred?: View): Promise<Session> {
  const result = run(input)
  const { rows, A, B } = result
  const [key, a, b] = await Promise.all([
    digest(canonical({ format, input, arrivals: rows })),
    digest(JSON.stringify(A)),
    B ? digest(JSON.stringify(B)) : null,
  ])
  const view: View = preferred ?? { side: 'A', id: rows[0].id, time: 0 }
  fields(view, ['side', 'id', 'time'], '재생 위치')
  check(view.side === 'A' || (view.side === 'B' && !!B), '표시할 설계가 파일에 없어요.')
  check(
    rows.some((r) => r.id === view.id),
    '선택한 요청 ID가 도착표에 없어요.',
  )
  integer(view.time, 0, Math.max(A.end, B?.end ?? 0), '재생 시각(ms)')
  return { input, ...result, view, hashes: { input: key, A: a, B: b } }
}
export function save({ input, rows, hashes }: Session, view: View) {
  return JSON.stringify({ format, input, arrivals: rows, view, hashes }, null, 2) + '\n'
}
export function parse(raw: string) {
  check(bytes.encode(raw).length <= maxBytes, '2 MB 이하의 실험 JSON 파일을 선택하세요.')
  try {
    return JSON.parse(raw)
  } catch {
    throw Error('실험 파일의 JSON 문법을 확인하세요.')
  }
}
export async function restore(raw: string) {
  const f = parse(raw)
  fields(f, ['format', 'input', 'arrivals', 'view', 'hashes'], '실험 파일')
  check(f.format === format, 'orbit-lab/1 실험 파일을 선택하세요.')
  fields(f.hashes, ['input', 'A', 'B'], '비교값')
  fields(f.view, ['side', 'id', 'time'], '재생 위치')
  const s = await execute(f.input, f.view)
  check(
    Array.isArray(f.arrivals) &&
      f.arrivals.length === s.rows.length &&
      s.rows.every((r, i) => {
        const a = f.arrivals[i]
        return (
          a &&
          a.id === r.id &&
          a.flow === r.flow &&
          a.at === r.at &&
          a.due === r.due &&
          Object.keys(a).length === 4
        )
      }),
    '도착표가 입력 조건과 일치하지 않아요.',
  )
  check(f.hashes.input === s.hashes.input, '입력 비교값이 달라요. 조건이나 설계가 바뀌었어요.')
  check(
    f.hashes.A === s.hashes.A && f.hashes.B === s.hashes.B,
    '결과 비교값이 달라요. 파일과 엔진 버전을 확인하세요.',
  )
  return s
}
