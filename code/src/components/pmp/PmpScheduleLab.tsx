'use client'

import { useEffect, useRef, useState } from 'react'
import { calculateFloat, parseFloatDuration } from '@/lib/pmp/float'
import { scheduleDefaults, scheduleNetwork } from '@/lib/pmp/schedule'

const fields = Object.fromEntries(Object.entries(scheduleDefaults).map(([id, duration]) => [id, String(duration)]))

function readDurations(form: HTMLFormElement) {
  const entries = new FormData(form)
  return Object.fromEntries(scheduleNetwork.order.map((id) => [id, String(entries.get(id) ?? '')]))
}

export function PmpScheduleLab() {
  const form = useRef<HTMLFormElement>(null)
  const [input, setInput] = useState(fields)
  useEffect(() => {
    // Read edits that arrived while the server-rendered inputs were already visible.
    if (form.current) setInput(readDurations(form.current))
  }, [])
  const durations = Object.fromEntries(scheduleNetwork.order.map((id) => [id, parseFloatDuration(input[id]) ?? NaN]))
  const result = calculateFloat(scheduleNetwork, durations)

  return (
    <section className="pmp-float-lab" id="schedule-lab" aria-labelledby="schedule-title">
      <p className="study-meta">작업 네 개로 비교하는 일정</p>
      <h2 id="schedule-title">어떤 작업을 줄여야 더 일찍 끝날까요?</h2>
      <p>A가 끝나면 B와 C를 동시에 시작할 수 있습니다. 두 작업이 모두 끝나야 D를 시작합니다.</p>
      <form ref={form} onInput={(event) => setInput(readDurations(event.currentTarget))}
        onReset={() => setInput(fields)} onSubmit={(event) => event.preventDefault()}>
        <div className="pmp-float-inputs">
          {scheduleNetwork.order.map((id) => (
            <label key={id}>
              {id} 기간 (일)
              <input type="number" name={id} inputMode="numeric" min="1" max="100" step="1"
                defaultValue={fields[id]} aria-invalid={Number.isNaN(durations[id])}
                aria-describedby="schedule-help" />
            </label>
          ))}
        </div>
        <p id="schedule-help" className="study-meta">기간은 1~100일 사이의 정수로 입력하세요. 바꾼 기간은 지금 실습에만 적용됩니다.</p>
        <div className="pmp-float-presets">
          <button type="reset">처음 기간으로 되돌리기</button>
        </div>
      </form>
      {result ? (
        <>
          <figure className="pmp-float-figure">
            <svg viewBox="0 0 336 155" role="img" aria-label="A가 끝나면 B와 C를 동시에 시작합니다. 둘 다 끝나야 D를 시작합니다.">
              <path className={result.rows.B.tf === 0 ? 'is-critical' : 'has-float'} d="M74 75 L131 38 M202 38 L260 75" />
              <path className={result.rows.C.tf === 0 ? 'is-critical' : 'has-float'} d="M74 81 L131 118 M202 118 L260 81" />
              {([[38, 78, 'A'], [166, 38, 'B'], [166, 118, 'C'], [296, 78, 'D']] as const).map(([x, y, id]) => (
                <g key={id} className={result.rows[id].tf === 0 ? 'is-critical' : undefined}>
                  <rect x={x - 36} y={y - 19} width="72" height="38" rx="8" />
                  <text x={x} y={y + 5} textAnchor="middle">{id} · {durations[id]}일</text>
                </g>
              ))}
            </svg>
            <figcaption>실선은 임계 경로, 점선은 여유가 있는 경로입니다.</figcaption>
          </figure>
          <div className="pmp-float-summary" aria-live="polite" aria-atomic="true">
            <p>총 기간 <strong>{result.total}일</strong></p>
            <p>임계 경로 {result.critical.length}개 · {result.critical.map((path) => path.ids.join(' → ')).join(' / ')}</p>
            <p>B 경로 {result.paths[0].days}일 · C 경로 {result.paths[1].days}일</p>
            <p>B의 총 여유 {result.rows.B.tf}일 · C의 총 여유 {result.rows.C.tf}일</p>
          </div>
          <p>두 경로 중 더 오래 걸리는 쪽이 완료일을 정합니다. 길이가 같으면 한쪽만 줄여도 완료일은 그대로입니다.</p>
        </>
      ) : <p role="status">모든 기간을 1~100일 사이의 정수로 입력하면 일정을 다시 계산합니다.</p>}
    </section>
  )
}
