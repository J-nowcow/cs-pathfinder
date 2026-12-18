import { useMemo, useRef, memo, type Ref } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Plus,
  Minus,
  Play,
  RotateCcw,
  X,
  Timer,
  ChevronRight,
  Info,
} from 'lucide-react'
import { db, focusEvent, type Knobs, type Frame, type Study } from './model'
import { grid, keys, type Trial } from './timing'
import { labels, stamp, stateName } from './Stage'
import { wait } from '../lab/engine'

type Props = { s: Study; f: Frame; seek: (t: number, flow?: number) => void; inspect: () => void }
import { intervals } from './schedule'
import { type PointerEvent, useState } from 'react'
export function Chart({
  s,
  f,
  seek,
  inspect,
  caption = true,
  comparisonSpan,
}: Props & { caption?: boolean; comparisonSpan?: number }) {
  const start = f.pay.at
  const window = Math.max(s.span, comparisonSpan ?? 0)
  const span = f.t > start + window ? s.input.flows[0].interval : window
  const x = (t: number) => (100 * (t - start)) / span + '%'
  const duration = (n: number) => (100 * n) / span + '%'
  const ticks = Array.from({ length: Math.floor(span / s.scale) + 1 }, (_, i) => start + i * s.scale)
  const drag = useRef<{ left: number; width: number; origin: number; moving: boolean } | null>(null)
  const suppress = useRef(false)
  const [hint, show] = useState('')
  function scrub(e: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return
    const d = drag.current
    if (!d.moving && Math.abs(e.clientX - d.origin) > 3) {
      d.moving = true
      e.currentTarget.setPointerCapture(e.pointerId)
    }
    if (d.moving) {
      const time = Math.min(1, Math.max(0, (e.clientX - d.left) / d.width)) * span
      seek(start + (Math.round((time / s.scale) * 100) * s.scale) / 100)
    }
  }
  const attrs = (text: string) => ({
    title: text,
    'aria-label': text,
    onMouseEnter: () => show(text),
    onMouseLeave: () => show(''),
    onFocus: () => show(text),
    onBlur: () => show(''),
  })
  return (
    <section className="dispatch" aria-label="두 요청의 시간표">
      {caption && (
        <div className="dispatch-caption">
          <strong>요청 시간표</strong>
          <span className="interval-hint">{hint || '1ms = 1/1,000초'}</span>
          <button className="proof-link" onClick={inspect}>
            기록 보기
            <ChevronRight />
          </button>
        </div>
      )}
      <div
        className={'port-chart' + (ticks.length > 7 ? ' dense' : '')}
        onPointerDown={(e) => {
          if (e.button !== 0 || (e.target as Element).closest('.lane-name')) return
          const rect = e.currentTarget.getBoundingClientRect()
          suppress.current = false
          const blank = !(e.target as Element).closest('button')
          drag.current = { left: rect.left, width: rect.width, origin: e.clientX, moving: blank }
          if (blank) {
            e.currentTarget.setPointerCapture(e.pointerId)
            scrub(e)
          }
        }}
        onPointerMove={scrub}
        onPointerUp={(e) => {
          scrub(e)
          suppress.current = !!drag.current?.moving
          drag.current = null
        }}
        onPointerCancel={() => {
          drag.current = null
        }}
        onClickCapture={(e) => {
          if (e.detail && suppress.current) {
            suppress.current = false
            e.stopPropagation()
          }
        }}
      >
        <div className="ruler">
          <span>ms</span>
          {ticks.map((t) => (
            <button
              key={t}
              onClick={() => seek(t)}
              style={{ left: x(t) }}
              aria-label={stamp(t, s.scale) + ' 보기'}
              aria-current={t === f.t ? 'time' : undefined}
            >
              {t / s.scale}
            </button>
          ))}
        </div>
        {f.pair.map((r, i) => {
          const v = db(r)
          const outcome = stateName[r.outcome as 'timeout' | 'rejected' | 'done']
          const point = labels[i] + ' ' + outcome + ' · ' + stamp(v.end, s.scale)
          return (
            <div className={'port-lane flow' + i} key={i}>
              <button
                className="lane-name"
                onClick={() => seek(v.enter, i)}
                title={labels[i] + ' DB 도착 · ' + stamp(v.enter, s.scale)}
              >
                {labels[i]}
              </button>
              {intervals(r).map((a) => {
                const text =
                  labels[i] +
                  ' ' +
                  a.label +
                  ' · ' +
                  stamp(a.from, s.scale) +
                  ' – ' +
                  stamp(a.to, s.scale)
                const t = a.kind === 'move' ? (a.from + a.to) / 2 : a.from
                return (
                  <button
                    key={a.kind}
                    className={'segment lane-' + a.kind}
                    style={{ left: x(a.from), width: duration(a.to - a.from) }}
                    onClick={() => seek(t, i)}
                    {...attrs(text)}
                  >
                    <span>{a.label}</span>
                  </button>
                )
              })}
              {r.outcome !== 'done' && (
                <button
                  className={
                    'lane-error' +
                    (v.end > start + span * 0.72 ? ' short' : '') +
                    (r.outcome === 'timeout' ? ' expiry' : '')
                  }
                  style={{ left: x(v.end) }}
                  onClick={() => seek(v.end, i)}
                  {...attrs(point)}
                >
                  {r.outcome === 'timeout' ? <Timer /> : <X />}
                  <span>{outcome}</span>
                </button>
              )}
            </div>
          )
        })}
        <div aria-hidden className="port-hair" style={{ left: x(f.t) }} />
      </div>
    </section>
  )
}
export function Results({
  s,
  f,
  seek,
  inspect,
  edit,
  timing,
  compared,
  compare,
  showingBefore,
  comparisonText,
  comparisonSpan,
  timingLink,
}: {
  compared: boolean
  showingBefore: boolean
  comparisonText?: { condition: string; outcome: string; request: string }
  comparisonSpan?: number
  timingLink: Ref<HTMLButtonElement>
  edit: (k: Partial<Knobs>) => void
  timing: () => void
  compare: () => void
} & Props) {
  const { plan, seats, ms } = f
  const n = plan.failures.length
  const before = f.side === 'A'
  const showChange = compared || !before || s.input.B!.services.find((x) => x.id === 'pay')!.ms !== f.ms
  const diff = db(f.pay).enter - db(f.settle).enter
  const first = plan.first
  const time = stamp(db(f.pay).enter, s.scale)
  const why = n
    ? time + '에 두 요청이 겹쳤습니다. DB가 결제를 먼저 받아 정산이 기다릴 자리가 없었습니다.'
    : plan.wait
      ? '정산 ' + plan.waiting + '건이 ' + stamp(plan.wait, s.scale) + '씩 기다린 뒤 처리됐습니다.'
      : (diff > 0 ? '정산이' : '결제가') +
        ' ' +
        stamp(Math.abs(diff), s.scale) +
        ' 먼저 도착해 대기가 없었습니다.'
  return (
    <div className="results">
      <div className="port-head">
        <div>
          <h1 className={n ? 'danger' : undefined}>
            {n ? labels[first.flow] + ' ' + n + '건 거절' : plan.totals.done + '건 모두 완료'}
          </h1>
          {showChange && (
            <button className="proof-link" onClick={compare}>
              <RotateCcw />
              {showingBefore ? '변경 후' : '변경 전'}
            </button>
          )}
        </div>
        <p role="status">
          {comparisonText ? (
            <>
              <strong>{comparisonText.outcome}</strong>
              <span className="port-condition"> · {comparisonText.condition}</span>
              <br />
              {comparisonText.request}
            </>
          ) : (
            why
          )}
        </p>
      </div>
      <div className="port-choices">
        <strong>결제 처리 시간</strong>
        <div className="port-options">
          {[1, 2, 3].map((n) => (
            <button key={n} aria-pressed={ms === n} onClick={() => edit({ ms: n })}>
              {n}ms
            </button>
          ))}
        </div>
      </div>
      <div className="port-acts">
        <button className="port-primary" onClick={() => edit({ seats: seats ? 0 : 1 })}>
          {seats ? <Minus /> : <Plus />}대기 자리 1개 {seats ? '빼기' : '추가'}
        </button>
        {showChange && (
          <button ref={timingLink} onClick={timing} aria-label="다른 타이밍 검증">
            타이밍 검증
            <ArrowRight />
          </button>
        )}
      </div>
      <Chart {...{ s, f, seek, inspect, comparisonSpan }} />
    </div>
  )
}
const titles = { one: '기본', queue: '대기 1개', two: '처리 2개' }
const Cells = memo(function Cells({ q, adjust }: { q: Trial; adjust: (q: Trial) => void }) {
  const g = useMemo(() => grid(q.design, q.strict), [q.design, q.strict])
  const area = useRef<HTMLDivElement>(null)
  const failure = g.points.some((p) => p.first?.outcome === 'timeout') ? '기한 초과' : '거절'
  const current = (40 - q.arrival) * 21 + q.pay - 10
  return (
    <>
      <div className="port-score">
        {g.total}가지 중 <b>{g.passed}가지 성공</b> <small>(실패 {g.total - g.passed}가지)</small>
      </div>
      <div className="port-map">
        <div className="grid-y">
          정산
          <br />
          도착
        </div>
        <div className="y-ticks">
          <span>4ms</span>
          <span>3ms</span>
          <span>2ms</span>
        </div>
        <div
          ref={area}
          role="group"
          aria-label="결제 시간과 정산 도착 조합, 방향키로 이동"
          className="samples-grid"
          onKeyDown={(e) => {
            const dx = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
            const dy = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0
            if (!dx && !dy) return
            e.preventDefault()
            e.stopPropagation()
            if (q.pay + dx < 10 || q.pay + dx > 30 || q.arrival + dy < 20 || q.arrival + dy > 40) return
            const btn = area.current!.children[current + dx - dy * 21] as HTMLButtonElement
            btn.focus()
            btn.click()
          }}
        >
          {g.points.map((_, i) => {
            const p = g.points[(20 - Math.floor(i / 21)) * 21 + (i % 21)]
            const label =
              '결제 ' +
              p.pay / 10 +
              'ms · 정산 ' +
              p.arrival / 10 +
              'ms · ' +
              (p.first ? failure : '성공')
            return (
              <button
                key={i}
                className={p.first ? 'bad' : ''}
                aria-label={label}
                title={label}
                aria-pressed={current === i}
                tabIndex={current === i ? 0 : -1}
                onClick={() => adjust({ ...q, pay: p.pay, arrival: p.arrival })}
              />
            )
          })}
        </div>
        <div className="x-ticks">
          <span>1ms</span>
          <span>2ms</span>
          <span>3ms</span>
        </div>
        <div className="grid-x">결제 처리 시간</div>
      </div>
      <div className="grid-key">
        <span>성공</span>
        {g.total !== g.passed && <span>{failure}</span>}
      </div>
    </>
  )
})
export function Verification({
  s,
  f,
  seek,
  inspect,
  back,
  adjust,
  replay,
  heading,
}: Props & {
  back: () => void
  adjust: (q: Trial, holdTime?: boolean) => void
  replay: () => void
  heading: Ref<HTMLHeadingElement>
}) {
  const q = s.trial!,
    focus = focusEvent(f.pair),
    { fail, delayed } = focus
  const v = db(f.settle)
  const why = fail
    ? fail.outcome === 'timeout'
      ? `정산이 ${stamp(v.end, s.scale)}에 기한을 넘겼습니다.`
      : `${fail.flow ? '정산이' : '결제가'} ${stamp(fail.end, s.scale)}에 거절됐습니다.`
    : delayed
      ? `${delayed.flow ? '정산이' : '결제가'} ${stamp(wait(db(delayed)), s.scale)} 기다렸습니다.`
      : f.plan.totals.done + '건 모두 대기 없이 완료됐습니다.'
  return (
    <div className="verification">
      <div className="verify-config">
        <button className="verify-back" onClick={back}>
          <ArrowLeft />
          실험으로 돌아가기
        </button>
        <h1 ref={heading} tabIndex={-1}>
          타이밍 검증
        </h1>
        <p>결제 처리 시간과 정산 도착 시각을 0.1ms 간격으로 검사합니다.</p>
        <div className="check-option">
          <strong>정산 기한</strong>
          <div className="port-options">
            {[false, true].map((strict) => (
              <button
                key={String(strict)}
                aria-pressed={strict === q.strict}
                onClick={() => adjust({ ...q, strict }, true)}
              >
                {strict ? '1ms' : '100ms'}
              </button>
            ))}
          </div>
        </div>
        <div className="check-option">
          <strong>거래 DB</strong>
          <div className="port-options">
            {keys.map((design) => (
              <button
                key={design}
                aria-pressed={design === q.design}
                onClick={() => adjust({ ...q, design }, true)}
              >
                {titles[design]}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="verify-grid">
        <Cells q={q} adjust={adjust} />
      </div>
      <div className="verify-choice">
        <button className="verify-values" onClick={inspect}>
          결제 {q.pay / 10}ms · 정산 {q.arrival / 10}ms <Info />
        </button>
        <button className="verify-why" onClick={() => seek(focus.time, focus.flow)}>
          {why}
        </button>
        <button className="port-primary" onClick={replay}>
          <Play fill="currentColor" />이 순간 재생
        </button>
      </div>
    </div>
  )
}
