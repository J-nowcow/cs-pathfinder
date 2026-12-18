import { useEffect, useState, useRef } from 'react'
import { Play, Search } from 'lucide-react'
import { Modal } from './Settings'
import { outcome, title, num } from './Inspect'
import { budget, pair, type Range, type Sweep } from './sweep'
import { type Input, type Side, type View } from './spec'
declare const ORBIT_WORKER: string
type Props = {
  input: Input
  side: Side
  selected: string
  close: () => void
  compare: (x: Input, v: View) => void
}
export function Scan({ input, side, selected, close, compare }: Props) {
  const d = input[side]!,
    other = input[side === 'A' ? 'B' : 'A']
  const different = d.services.find((s) =>
    other?.services.some(
      (o) => o.id === s.id && (o.ms !== s.ms || o.limit !== s.limit || o.slots !== s.slots),
    ),
  )
  const target =
    d.services.find((s) => s.id === selected) ??
    different ??
    d.services.find((s) => s.id === d.routes[0].to) ??
    d.services[0]
  function defaults(id: string): Range {
    const v = d.services.find((s) => s.id === id)!.ms
    const low = Math.max(1, Math.min(59996, v - 2))
    return { side, id, low, high: low + 4 }
  }
  const [range, set] = useState(() => defaults(target.id))
  const [result, show] = useState<Sweep>(),
    [error, fail] = useState('')
  const [progress, count] = useState<number>()
  const runner = useRef<Worker | null>(null)
  const url = useRef('')
  const max = budget(input, d)
  const total = range.high - range.low + 1
  function stop() {
    runner.current?.terminate()
    runner.current = null
    if (url.current) URL.revokeObjectURL(url.current)
    url.current = ''
  }
  function change(r: Range) {
    stop()
    show(undefined)
    count(undefined)
    fail('')
    set(r)
  }
  useEffect(() => () => stop(), [])
  function start() {
    change(range)
    if (
      !(
        Number.isInteger(range.low) &&
        Number.isInteger(range.high) &&
        range.low >= 1 &&
        range.high <= 60000 &&
        total >= 2 &&
        total <= max
      )
    ) {
      fail('1~60,000ms 사이에서 연속한 정수 2~' + max + '개를 선택하세요.')
      return
    }
    count(0)
    url.current = URL.createObjectURL(new Blob([ORBIT_WORKER], { type: 'text/javascript' }))
    const worker = (runner.current = new Worker(url.current))
    worker.onmessage = ({ data }) => {
      if (runner.current !== worker) return
      if (data.progress !== undefined) {
        count(data.progress)
        return
      }
      stop()
      count(undefined)
      if (data.error) fail(data.error)
      else show(data.sweep)
    }
    worker.onerror = () => {
      stop()
      count(undefined)
      fail('검사를 끝내지 못했습니다. 검사 범위를 줄여 보세요.')
    }
    worker.postMessage({ kind: 'sweep', input, range })
  }
  useEffect(start, [])
  const running = progress !== undefined
  const coincident =
    d.services.some((s) => s.id === 'pay' && title(d, s.id) === '결제 API') &&
    input.flows.some((f) => f.name === '정산')
  return (
    <Modal title="실패 구간 찾기" close={close}>
      <div className="settings sweep">
        <p>
          <b>
            {side} · {d.project.title}
          </b>
          에서 한 서비스의 건당 처리 시간만 1ms씩 바꿉니다. 요청표, 경로, 전송 시간, 처리 칸, 대기 한도와
          중단 조건은 고정합니다.{d.omit && ' ' + d.omit + ' 제외도 유지합니다.'}
        </p>
        {coincident && (
          <p className="assumption">
            기본 예시에서는 두 흐름이 10ms마다 반복되고 DB 대기 자리는 없습니다. 동시에 도착하면 먼저
            등록한 결제가 우선입니다.
          </p>
        )}
        <div className="scan-form">
          <label>
            대상 서비스
            <select
              aria-label="검사 서비스"
              value={range.id}
              onChange={(e) => change(defaults(e.target.value))}
            >
              {d.services.map((s) => (
                <option key={s.id} value={s.id}>
                  {title(d, s.id)} · {s.ms}ms
                </option>
              ))}
            </select>
          </label>
          <label>
            시작(ms)
            <input
              type="number"
              value={Number.isFinite(range.low) ? range.low : ''}
              onChange={(e) => change({ ...range, low: e.target.valueAsNumber })}
            />
          </label>
          <label>
            끝(ms)
            <input
              type="number"
              value={Number.isFinite(range.high) ? range.high : ''}
              onChange={(e) => change({ ...range, high: e.target.valueAsNumber })}
            />
          </label>
          {running ? (
            <button className="primary" onClick={() => change(range)}>
              검사 취소
            </button>
          ) : (
            <button className="primary" onClick={start}>
              <Search />
              전부 검사
            </button>
          )}
        </div>
        {error ? (
          <p role="alert" className="danger">
            {error}
          </p>
        ) : (
          <p>
            양 끝을 포함해 최대 {max}개 값을 검사합니다. 실패는 거절과 기한 초과의 합입니다. 경로 없음은
            따로 셉니다.
          </p>
        )}
        {running && <progress value={progress} max={total} />}
        {result && (
          <>
            <div className="range-result">
              <b>
                {range.low}~{range.high}ms · {result.samples.length}개 값 검사
              </b>
              <strong>
                {!result.samples[0].stats.total
                  ? '투입 요청 없음'
                  : !result.ranges.length
                    ? '검사한 범위에서 실패 없음'
                    : '실패 발생 · ' +
                      result.ranges
                        .map(([a, b]) => (a === b ? a + 'ms' : a + '~' + b + 'ms'))
                        .join(', ')}
              </strong>
            </div>
            <div className="scan-head">
              <span>건당 시간</span>
              <span>실패 / 투입</span>
              <span>완료</span>
              <span>거절</span>
              <span>기한 초과</span>
              <span>경로 없음</span>
              <span>두 값 재생</span>
            </div>
            {result.samples.map(({ ms, stats: s, impact }) => {
              const n = s.rejected + s.timeout
              return (
                <div className={'scan-row ' + (n ? 'bad' : '')} key={ms}>
                  <b>{num(ms)} ms</b>
                  <div className="fraction">
                    <div>
                      <div style={{ width: (100 * n) / (s.total || 1) + '%' }} />
                    </div>
                    <span>
                      {n} / {s.total}
                    </span>
                  </div>
                  <span>{s.done}</span>
                  <span>{s.rejected}</span>
                  <span>{s.timeout}</span>
                  <span>{s.unreachable}</span>
                  {impact && (
                    <button
                      className="link"
                      title={
                        impact.kind === 'empty'
                          ? '투입 없음'
                          : impact.view.id +
                            ' · ' +
                            outcome[impact.before] +
                            ' → ' +
                            outcome[impact.after]
                      }
                      onClick={() => compare(pair(input, range, ms), impact.view)}
                    >
                      <Play />
                      {ms - 1} → {ms}
                    </button>
                  )}
                </div>
              )
            })}
          </>
        )}
      </div>
      <footer>
        <p>
          두 값을 A와 B로 엽니다. 최종 상태가 달라진 요청 중 첫 실패 시각을 선택합니다. 상태가 모두
          같으면 가장 먼저 종료 시각이 달라진 요청을 표시합니다.
        </p>
        <button onClick={close}>돌아가기</button>
      </footer>
    </Modal>
  )
}
