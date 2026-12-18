import { useMemo, useState } from 'react'
import { SkipBack, StepBack, StepForward, Play, Pause } from 'lucide-react'
import { upper, type Traffic, type Index } from './index'
import type { Playback } from './worker'
import type { View } from './spec'
import { title, ms, outcome } from './Inspect'

function wave(series: Index['curve'], end: number, peak: number) {
  // Preserve short spikes as well as the final value in each display column.
  const line = ['M0 39']
  const height = (q: number) => (39 - (36 * q) / peak).toFixed(2)
  for (let i = 0; i < series.length; ) {
    const x = Math.floor((series[i].t * 1000) / end)
    let min = series[i].q,
      max = min
    do {
      min = Math.min(min, series[i].q)
      max = Math.max(max, series[i].q)
      i++
    } while (i < series.length && Math.floor((series[i].t * 1000) / end) === x)
    line.push('H' + x + 'V' + height(min))
    if (min !== max) line.push('V' + height(max) + 'V' + height(series[i - 1].q))
  }
  return line.join('') + 'H1000'
}
type Props = {
  s: Playback
  view: View
  traffic: Traffic
  index: number
  rate: number
  speed: (n: number) => void
  playing: boolean
  toggle: () => void
  toFailure: (id: string, t: number) => void
  seek: (v: number) => void
}
export function Player({
  s,
  view,
  traffic,
  index,
  rate,
  speed,
  playing,
  toggle,
  toFailure,
  seek,
}: Props) {
  const [entry, setEntry] = useState<string>()
  const { side, time: t } = view
  const { A, B } = s.indices
  const end = s.times.at(-1)!
  const r = s[side]!.traces[index],
    d = s.input[side]!
  const stage = r.visits.find((v) => v.enter <= t && t < v.end)
  const status =
    r.outcome === 'omitted'
      ? '제외'
      : t < r.at
        ? '출발 전'
        : t >= r.end
          ? outcome[r.outcome]
          : stage
            ? title(d, stage.node) +
              ' · ' +
              (stage.start === null || stage.start > t
                ? '대기 중'
                : traffic.pools.get(stage.node)?.stopped
                  ? '처리 중단'
                  : '처리 중')
            : '이동 중'
  const peak = Math.max(A.peak, B?.peak ?? 0, 1)
  const curves = useMemo(() => [wave(A.curve, end || 1, peak), B && wave(B.curve, end || 1, peak)], [s])
  const failures = s.indices[side]!.failed
  const marks = useMemo(
    () =>
      Array.from(
        new Set(failures.map((ms) => Math.round((ms * 1000) / (end || 1)))),
        (x) => 'M' + x + ' 4v29',
      ).join(''),
    [failures, end],
  )
  function inspectFailure(x: number, width: number) {
    if (!failures.length) return
    const target = (x * end) / width,
      i = upper(failures, target)
    const a = failures[i - 1] ?? -Infinity,
      b = failures[i] ?? Infinity
    const nearest = target - a <= b - target ? a : b
    if (Math.abs(nearest - target) * width > 5 * end) return
    const row = s[side]!.traces.find(
      (r) => r.end === nearest && (r.outcome === 'timeout' || r.outcome === 'rejected'),
    )
    if (row) toFailure(row.id, nearest)
  }
  const pointer = upper(s.times, t)
  const previous = s.times[pointer - 1] === t ? pointer - 2 : pointer - 1
  const pct = (100 * t) / (end || 1)
  return (
    <div className="player">
      <div className="live">
        <b>{side} 현재</b>
        <span>
          이동 <b>{traffic.moving}</b>
        </span>
        <span>
          처리 <b>{traffic.working}</b>
        </span>
        <span className={traffic.waiting ? 'queue-live' : ''}>
          대기 <b>{traffic.waiting}</b>
        </span>
        <span>
          완료 <b>{traffic.done}</b>
        </span>
        <span
          className={marks ? 'fail-key' : ''}
          title="거절과 기한 초과의 합 · 시간 막대에서 주홍색 표시를 누르면 해당 요청을 엽니다"
        >
          실패 <b>{traffic.failed}</b>
        </span>
        {traffic.unreachable > 0 && (
          <span>
            경로 없음 <b>{traffic.unreachable}</b>
          </span>
        )}
        <strong>
          {r.id} · {status}
        </strong>
      </div>
      <div className="scrub">
        <div className="wave-head">
          대기 수<b>최대 {s.indices[side]!.peak}</b>
        </div>
        <div className="wave">
          <svg viewBox="0 0 1000 40" preserveAspectRatio="none" aria-hidden>
            {curves.map(
              (p, i) =>
                p && (
                  <path
                    key={i}
                    d={p}
                    fill="none"
                    stroke={i ? '#525bbc' : '#008374'}
                    strokeWidth={side === (i ? 'B' : 'A') ? 2.8 : 1.6}
                    opacity={side === (i ? 'B' : 'A') ? 1 : 0.5}
                    vectorEffect="non-scaling-stroke"
                  />
                ),
            )}
            {marks && (
              <path
                className="failure-ticks"
                d={marks}
                fill="none"
                stroke="#e34823"
                strokeWidth={failures.length > 100 ? 1.4 : 2.8}
                vectorEffect="non-scaling-stroke"
              />
            )}
          </svg>
          <div className="cursor" style={{ left: pct + '%' }} />
          <input
            type="range"
            min={0}
            max={end || 1}
            value={t}
            disabled={!end}
            aria-label="재생 시각"
            title={
              marks ? '주홍색 선을 누르면 실패한 요청을 확인할 수 있습니다.' : '원하는 시각으로 이동'
            }
            onClick={(e) => {
              if (e.detail) inspectFailure(e.nativeEvent.offsetX, e.currentTarget.clientWidth)
            }}
            onPointerDown={() => seek(t)}
            onChange={(e) => seek(+e.target.value)}
          />
        </div>
      </div>
      <div className="controls">
        <button aria-label="처음으로" title="처음으로" onClick={() => seek(0)}>
          <SkipBack />
        </button>
        <button
          aria-label="이전 사건"
          title="이전 사건"
          onClick={() => seek(s.times[previous])}
          disabled={previous < 0}
        >
          <StepBack />
        </button>
        <button
          className="primary"
          aria-label={playing ? '일시 정지' : '재생'}
          title={playing ? '일시 정지' : '재생'}
          onClick={toggle}
          disabled={!end}
        >
          {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
        </button>
        <button
          aria-label="다음 사건"
          title="다음 사건"
          onClick={() => seek(s.times[pointer])}
          disabled={pointer >= s.times.length}
        >
          <StepForward />
        </button>
        <div className="clock">
          {entry === undefined ? (
            <button
              title="재생 시각 직접 입력"
              aria-label="재생 시각 직접 입력"
              onClick={() => {
                seek(t)
                setEntry(String(t))
              }}
            >
              {ms(t)}
            </button>
          ) : (
            <input
              aria-label="시각 입력(ms)"
              autoFocus
              type="number"
              min={0}
              max={end}
              step={1}
              value={entry}
              onFocus={(e) => e.currentTarget.select()}
              onBlur={() => setEntry(undefined)}
              onChange={(e) => setEntry(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setEntry(undefined)
                if (e.key === 'Enter' && entry && e.currentTarget.reportValidity()) {
                  seek(+entry)
                  setEntry(undefined)
                }
              }}
            />
          )}
          <small>/ {ms(end)}</small>
        </div>
        <div className="series">
          <span>
            <u />A
          </span>
          {B && (
            <span>
              <u />B
            </span>
          )}
        </div>
        <select aria-label="재생 속도" value={rate} onChange={(e) => speed(+e.target.value)}>
          {[0.01, 0.1, 0.25, 0.5, 1, 2, 4, 10, 100, 1000].map((n) => (
            <option key={n} value={n}>
              {n}×
            </option>
          ))}
        </select>
      </div>
    </div>
  )
}
