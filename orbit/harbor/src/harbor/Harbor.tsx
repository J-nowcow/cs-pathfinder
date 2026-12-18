import { useState, useMemo, useEffect, useRef, useCallback, useLayoutEffect } from 'react'
import {
  Pause,
  Play,
  SkipBack,
  SkipForward,
  ChevronDown,
  Ellipsis,
  FlaskConical,
  Repeat2,
  RotateCcw,
  Download,
  Folder,
  Table2,
  AudioLines,
  ScanSearch,
  Info,
  Check,
  X,
} from 'lucide-react'
import {
  db,
  focusEvent,
  study,
  frame,
  repair,
  initialCursor,
  exportTrial,
  type Cursor,
  type Knobs,
  type Frame,
  type Study,
} from './model'
import { verifyTiming, format, defaultTrial, type Trial } from './timing'
import { link } from './links'
import { parse, restore } from '../lab/file'
import { maxBytes } from '../lab/spec'
import { Modal } from '../lab/Settings'
import { wait } from '../lab/engine'
import { Stage, stamp, labels, stateName } from './Stage'
import { Chrome } from '../Chrome'
import { Chart, Results, Verification } from './Panels'

type Design = Pick<Cursor, 'k' | 'side'>
export type PortComparison = {
  before: Design & { study: Study }
  after: Design & { study: Study }
  current: 'before' | 'after'
  outsideTime?: number
}
type Props = {
  comparison?: PortComparison
  setComparison: (next: PortComparison | undefined) => void
  restoreEditorFocus: boolean
  timingOrigin: { current: Cursor | undefined }
  initial: Cursor
  invalid: boolean
  navigate: (hash: string, raw?: string) => void
  remember: (c: Cursor) => void
}
function Explain({
  s,
  f,
  close,
  seek,
  download,
}: {
  s: Study
  f: Frame
  close: () => void
  seek: (t: number, flow?: number) => void
  download: () => void
}) {
  const [p, q] = f.pair,
    a = db(p),
    b = db(q)
  const same = a.enter === b.enter
  const fmt = (n: number) => stamp(n, s.scale)
  const first = f.plan.first
  return (
    <Modal title="거래 DB에서 일어난 일" close={close}>
      <div className="port-explain">
        <h3>
          {f.plan.totals.total}건 중 {f.plan.failures.length}건 실패 · {f.plan.totals.done}건 완료
        </h3>
        <p>
          1ms는 1초의 1,000분의 1입니다. 결제와 정산은 각각 {fmt(s.input.flows[0].interval)}마다
          도착합니다. 현재 요청은 {f.plan.pairs.length}쌍 중 {f.number + 1}번째입니다.
        </p>
        <p>
          결제는 API에서 {fmt(f.ms)} 동안 처리한 뒤 {fmt(s.input.transit)} 만에 DB로 이동합니다. 정산
          부두의 열차는 도착을 예고합니다. 정산 요청은 DB에 바로 도착합니다.
        </p>
        <p>
          {same
            ? '두 요청 모두 ' +
              fmt(a.enter) +
              '에 DB에 도착했습니다. 동시에 도착하면 이 실험의 입력 순서에 따라 결제를 먼저 배정합니다.'
            : '결제는 ' + fmt(a.enter) + ', 정산은 ' + fmt(b.enter) + '에 DB에 도착했습니다.'}{' '}
          DB는 한 번에 {f.slots}건씩 처리하며 한 건에{' '}
          {fmt(s.input[f.side]!.services.find((x) => x.id === 'db')!.ms)}가 걸립니다.{' '}
          {f.seats ? '대기 자리는 ' + f.seats + '개입니다.' : '대기 자리는 없습니다.'}
        </p>
        <Chart s={s} f={f} seek={seek} inspect={close} caption={false} />
        {f.pair.map((r, i) => {
          const v = db(r)
          return (
            <div className="proof-row" key={i}>
              <strong>
                {labels[i]} · {r.id}
              </strong>
              <p>
                DB 도착 {fmt(v.enter)} · 마감 {fmt(r.due)} · 대기 {fmt(wait(v))}
              </p>
              <p>
                {v.start !== null
                  ? `${fmt(v.start)}부터 ${fmt(v.end)}까지 처리${r.outcome === 'timeout' ? ' 중 기한 초과' : ''}${v.releasedBy ? ' · ' + v.releasedBy + '의 자리를 이어받음' : ''}`
                  : r.outcome === 'rejected'
                    ? fmt(r.end) + '에 거절 · 처리하거나 기다릴 자리가 없었습니다.'
                    : fmt(r.end) + '에 기한 초과 · 기한이 지난 요청은 자리가 나도 처리하지 않습니다.'}
              </p>
              <button onClick={() => seek(v.start ?? v.end, i)}>{fmt(v.start ?? v.end)} 보기</button>
            </div>
          )
        })}
        {first && (
          <button className="proof-link" onClick={() => seek(first.end, first.flow)}>
            첫 실패 · {first.id} · {fmt(first.end)}로 이동
          </button>
        )}
        {s.trial && (
          <p>
            0.1ms 간격으로 고른 441개 조합만 검사합니다. 한 칸에서 요청 {s.rows.length}건을 모두 완료하면
            성공입니다. 실험 파일의 10틱은 1ms입니다.
          </p>
        )}
        <p>
          같은 시각에는 완료, 기한 만료, 대기 요청 배정, 새 도착 순서로 계산합니다. 1×로 재생하면 실험 속
          1ms가 화면에서 1초 동안 흐릅니다.
        </p>
      </div>
      <footer>
        <button onClick={download}>
          <Download />
          실험 내보내기
        </button>
        <button className="port-primary" onClick={close}>
          돌아가기
        </button>
      </footer>
    </Modal>
  )
}
export function Harbor({
  initial,
  navigate,
  invalid,
  remember,
  comparison,
  setComparison,
  restoreEditorFocus,
  timingOrigin,
}: Props) {
  const [c, set] = useState(initial)
  const [playing, play] = useState(false),
    [rate, speed] = useState(1),
    [loop, repeat] = useState(false)
  const menuOwner = useRef<HTMLElement | null>(null)
  const editorLink = useRef<HTMLButtonElement>(null)
  const timingOwner = useRef<HTMLElement | null>(null)
  const timingFocus = useRef<'enter' | 'back' | undefined>(undefined)
  const timingLink = useRef<HTMLButtonElement>(null)
  const fromResult = useRef(false)
  const timingHeading = useRef<HTMLHeadingElement>(null)
  const timingTools = useRef<HTMLButtonElement>(null)
  const [compared, mark] = useState(initial.side === 'B')
  const [menu, show] = useState(''),
    [info, explain] = useState(false)
  const [error, fail] = useState(
    invalid ? '주소의 실험 조건을 확인할 수 없어 기본 장면을 열었습니다.' : '',
  )
  const [reduced, reduce] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const file = useRef<HTMLInputElement>(null)
  const before = useRef(initial.trial ? (timingOrigin.current ?? initialCursor()) : initial)
  const s = useMemo(() => study(c.k, c.trial), [c.k, c.trial])
  const f = frame(s, c.side, c.time)
  const end = c.full ? s.end : s.span
  const time = c.time
  const running = useRef(time)
  const trial = c.trial
  running.current = time
  useEffect(() => {
    const mq = matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => reduce(mq.matches)
    const onVis = () => {
      if (document.hidden) play(false)
    }
    const close = (e: PointerEvent) => {
      if (!(e.target as Element).closest('.port-menu,.port-menu-trigger')) show('')
    }
    mq.addEventListener('change', sync)
    document.addEventListener('visibilitychange', onVis)
    document.addEventListener('pointerdown', close)
    return () => {
      mq.removeEventListener('change', sync)
      document.removeEventListener('visibilitychange', onVis)
      document.removeEventListener('pointerdown', close)
    }
  }, [])
  useLayoutEffect(() => {
    remember(c)
    if (!playing && location.hash !== link(c)) history.replaceState(null, '', link(c))
  }, [c, playing])
  useEffect(() => {
    if (!playing) return
    let id = 0,
      last = 0
    let cursor = running.current
    function move(now: number) {
      if (last) cursor += (Math.min(140, now - last) * rate * s.scale) / 1000
      last = now
      if (cursor >= end) {
        if (loop) cursor %= end
        else {
          cursor = end
          play(false)
        }
      }
      const next = cursor
      set((old) => ({ ...old, time: next }))
      if (cursor < end) id = requestAnimationFrame(move)
    }
    id = requestAnimationFrame(move)
    return () => cancelAnimationFrame(id)
  }, [playing, rate, end, loop, s])
  function seek(t: number, flow = c.flow) {
    play(false)
    explain(false)
    show('')
    set((old) => ({ ...old, time: Math.max(0, Math.min(s.end, t)), flow, full: old.full || t > s.span }))
  }
  function range() {
    play(false)
    set({ ...c, full: !c.full, time: c.full ? 0 : c.time })
    show('')
  }
  function replay() {
    set((old) => ({ ...old, time: trial ? f.pay.at : 0, full: !!trial && old.full }))
    play(true)
    show('')
  }
  function toggle() {
    if (playing) {
      play(false)
      return
    }
    if (time >= end) set({ ...c, time: 0 })
    play(true)
  }
  function step(delta: number) {
    const points = [
      0,
      end,
      ...Array.from({ length: Math.floor(end / s.scale) + 1 }, (_, i) => i * s.scale),
      ...f.plan.pairs.flatMap((pair) =>
        pair.flatMap((x) => x.visits.flatMap((v) => [v.enter, v.start ?? v.end, v.end])),
      ),
    ]
    const values = points.filter((x) => x <= end && delta * (x - time) > 1e-6)
    if (values.length) seek(delta === 1 ? Math.min(...values) : Math.max(...values))
  }
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (menu) menuOwner.current?.focus({ preventScroll: true })
        show('')
        return
      }
      if (
        info ||
        e.defaultPrevented ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        (e.target as HTMLElement).closest('a,input,button,select,textarea,dialog,canvas')
      )
        return
      if (e.code === 'Space') {
        e.preventDefault()
        toggle()
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        step(e.key === 'ArrowRight' ? 1 : -1)
      }
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  })
  useLayoutEffect(() => {
    if (restoreEditorFocus) editorLink.current?.focus({ preventScroll: true })
  }, [restoreEditorFocus])
  useLayoutEffect(() => {
    if (timingFocus.current === 'enter' && trial) {
      timingHeading.current?.focus({ preventScroll: true })
      timingFocus.current = undefined
    } else if (timingFocus.current === 'back' && !trial) {
      const owner = timingOwner.current
      const target = (fromResult.current ? timingLink.current : owner) ?? timingTools.current
      if (target?.isConnected) target.focus({ preventScroll: true })
      else timingTools.current?.focus({ preventScroll: true })
      timingFocus.current = undefined
    }
  }, [trial])
  function change(k: Partial<Knobs>) {
    const x = { ...c.k, ms: f.ms, seats: f.seats, ...k }
    play(false)
    if (x.ms === f.ms && x.seats === f.seats) return
    mark(true)
    const side = x.ms === 2 && x.seats === 0 ? 'A' : 'B'
    const kNext = side === 'A' ? repair : x
    const plan = study(kNext)
    setComparison({
      before: { k: c.k, side: c.side, study: s },
      after: { k: kNext, side, study: plan },
      current: 'after',
      outsideTime: c.time > plan.end ? c.time : undefined,
    })
    const full = c.full || c.time > plan.span
    set({ ...c, k: kNext, side, full, time: Math.min(plan.end, c.time) })
  }
  function compare() {
    mark(true)
    play(false)
    if (comparison) {
      const current = comparison.current === 'before' ? 'after' : 'before'
      const next = comparison[current]
      const desired =
        c.time === comparison[comparison.current].study.end ? (comparison.outsideTime ?? c.time) : c.time
      setComparison({
        ...comparison,
        current,
        outsideTime: desired > next.study.end ? desired : undefined,
      })
      set({
        ...c,
        k: next.k,
        side: next.side,
        time: Math.min(desired, next.study.end),
        full: c.full || desired > next.study.span,
      })
    } else {
      set({ ...c, side: c.side === 'A' ? 'B' : 'A' })
    }
  }
  function inspect() {
    play(false)
    show('')
    explain(true)
  }
  function timing() {
    play(false)
    show('')
    before.current = c
    timingOrigin.current = c
    timingOwner.current = document.activeElement as HTMLElement
    fromResult.current = timingOwner.current === timingLink.current
    timingFocus.current = 'enter'
    const next = {
      ...c,
      side: 'B' as const,
      trial: defaultTrial,
      alternate: undefined,
      time: defaultTrial.arrival,
      flow: 1,
      full: false,
    }
    history.pushState(null, '', link(next))
    set(next)
  }
  function back() {
    play(false)
    timingFocus.current = 'back'
    set(before.current)
    show('')
  }
  const adjust = useCallback((trial: Trial, holdTime = false) => {
    const t = study(repair, trial)
    play(false)
    set((prev) => {
      // Switching DB capacity or the deadline compares the same request at
      // the same instant. Only selecting a sample seeks its representative event.
      if (holdTime)
        return { ...prev, trial, side: 'B', time: Math.min(prev.time, prev.full ? t.end : t.span) }
      const { time, flow } = focusEvent(t.B.pairs[0])
      return { ...prev, trial, side: 'B', time, flow, full: false }
    })
  }, [])
  function openMenu(name: string) {
    menuOwner.current = document.activeElement as HTMLElement
    show(menu === name ? '' : name)
    play(false)
  }
  useLayoutEffect(() => {
    if (menu) document.querySelector<HTMLElement>('.port-menu button')?.focus({ preventScroll: true })
  }, [menu])
  async function exportFile(lab = false) {
    play(false)
    show('')
    try {
      if (c.time !== Math.floor(c.time)) set({ ...c, time: Math.floor(c.time) })
      const raw = await exportTrial(s, c)
      if (lab && !trial) {
        navigate('#lab', raw)
        return
      }
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob([raw], { type: 'application/json' }))
      a.download =
        'Orbit-Harbor-' +
        (trial
          ? trial.design + '-' + trial.pay + '-' + trial.arrival + '.timing'
          : f.ms + 'ms-' + f.seats + '.orbit') +
        '.json'
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 1200)
    } catch (e) {
      fail((e as Error).message)
    }
  }
  async function readFile(upload: File) {
    play(false)
    show('')
    try {
      if (upload.size > maxBytes) throw Error('2 MB 이하의 실험 파일을 선택하세요.')
      const raw = new TextDecoder('utf-8', { fatal: true }).decode(await upload.arrayBuffer())
      if (parse(raw)?.format === format) {
        const { trial, view, arrivals } = await verifyTiming(raw)
        const flow = arrivals.find((x) => x.id === view.id)!.flow
        const t = study(repair, trial)
        setComparison(undefined)
        if (!c.trial) {
          before.current = c
          timingOrigin.current = c
        }
        set({
          ...c,
          alternate: undefined,
          trial: { ...trial, design: view.side === 'A' ? 'one' : trial.design },
          side: 'B',
          time: view.time,
          flow,
          full: view.time > t.span,
        })
      } else {
        const data = parse(raw)
        if (data?.format !== 'orbit-lab/1')
          throw Error('실험 파일을 선택하세요. 설계 JSON은 설계 편집에서 열 수 있습니다.')
        const b = data.input?.B?.services
        const ms = Array.isArray(b) && b.find((x) => x.id === 'pay')?.ms,
          seats = Array.isArray(b) && b.find((x) => x.id === 'db')?.limit
        if ([1, 2, 3].includes(ms) && [0, 1].includes(seats) && data.arrivals?.length === 24) {
          const k = { ...repair, ms, seats },
            t = study(k)
          if (JSON.stringify(t.input) === JSON.stringify(data.input)) {
            const { view, rows } = await restore(raw)
            const flow = rows.find((x) => x.id === view.id)!.flow
            if (frame(t, view.side, view.time).pair[flow].id === view.id) {
              setComparison(undefined)
              set({ k, side: view.side, time: view.time, flow, full: view.time > t.span })
              return
            }
          }
        }
        navigate('#lab', raw)
      }
    } catch (e) {
      fail((e as Error).message)
    }
  }

  const inspectFlow = (flow: number) => {
    set((old) => ({ ...old, flow }))
  }
  const props = { s, f, seek, inspect }
  let comparisonText: { condition: string; outcome: string; request: string } | undefined
  if (!trial && comparison && !playing) {
    const { before, after } = comparison
    const from = frame(before.study, before.side, time)
    const to = frame(after.study, after.side, time)
    const condition =
      from.seats !== to.seats
        ? `대기 자리 1개 ${to.seats > from.seats ? '추가' : '빼기'}`
        : `결제 처리 ${stamp(from.ms, s.scale)} → ${stamp(to.ms, s.scale)}`
    const priorRejected = from.plan.result.flows[1].rejected
    const nextRejected = to.plan.result.flows[1].rejected
    const outcome =
      priorRejected === nextRejected
        ? `정산 거절 ${nextRejected}건 유지`
        : `정산 거절 ${priorRejected}건 → ${nextRejected}건`
    const request = to.pair[c.flow]
    const sameRequest =
      from.pair[c.flow].id === request.id && time <= Math.min(before.study.end, after.study.end)
    const original = from.stages[c.flow]
    const updated = to.stages[c.flow]
    const selected = to.number === 0 ? '첫 ' + labels[c.flow] : labels[c.flow] + ' ' + (to.number + 1)
    const point = stamp(time, s.scale)
    const outside = comparison.outsideTime
    let detail = '같은 시각의 요청 상태는 비교할 수 없습니다.'
    if (outside && time === comparison[comparison.current].study.end) {
      detail = `${stamp(outside, s.scale)}는 새 조건의 재생 범위 밖입니다. 마지막 시각인 ${point}를 표시합니다.`
    } else if (sameRequest && original === 'rejected' && updated === 'wait') {
      detail = `${point}에 거절됐던 ${selected} 요청은 변경 후 ${stamp(wait(db(request)), s.scale)} 기다립니다.`
    } else if (sameRequest) {
      const states =
        original === updated
          ? `${stateName[updated]} 유지`
          : `${stateName[original]} → ${stateName[updated]}`
      detail = `${point}의 ${selected} · ${states}`
    }
    comparisonText = { condition, outcome, request: detail }
  }
  const mouseStart = useRef<{ x: number; at?: number; flow?: number } | null>(null)
  function grab(clientX: number, el: HTMLInputElement) {
    // Capture on press. The selected timestamp can gain several digits before release.
    play(false)
    const line = el.previousElementSibling!.getBoundingClientRect()
    const target = ((clientX - line.left) / line.width) * end
    const mark = f.plan.failures
      .filter((r) => r.end <= end && (Math.abs(r.end - target) * line.width) / end <= 6)
      .sort((a, b) => Math.abs(a.end - target) - Math.abs(b.end - target))[0]
    mouseStart.current = { x: clientX, at: mark?.end, flow: mark?.flow }
  }
  function snap(clientX: number) {
    const start = mouseStart.current
    mouseStart.current = null
    if (start?.at !== undefined && Math.abs(start.x - clientX) <= 3) seek(start.at, start.flow)
  }
  const pct = (100 * time) / end
  return (
    <div className={'harbor' + (trial ? ' timing' : '')} data-scale={s.scale} data-side={c.side}>
      <Chrome className="port-nav" reset={() => navigate('#collision')}>
        <button
          className="port-title port-menu-trigger"
          aria-expanded={menu === 'cases'}
          onClick={() => openMenu('cases')}
        >
          결제와 정산
          <ChevronDown />
        </button>
        <div className="port-nav-right">
          <button ref={editorLink} onClick={() => navigate('#editor')} aria-label="설계 편집">
            <span>설계 편집</span>
          </button>
          <button
            className="port-menu-trigger"
            aria-label="실험 도구"
            ref={timingTools}
            aria-expanded={menu === 'tools'}
            onClick={() => openMenu('tools')}
          >
            <span>실험 도구</span>
            <ChevronDown />
          </button>
          <button
            className="port-menu-trigger"
            aria-label="더 보기"
            aria-expanded={menu === 'more'}
            onClick={() => openMenu('more')}
          >
            <Ellipsis />
          </button>
        </div>
        {menu && menu !== 'speed' && (
          <div className={'port-menu ' + menu}>
            {menu === 'cases' ? (
              <>
                {[
                  ['collision', '결제와 정산'],
                  ['concert', '공연 예매'],
                  ['one-ms', 'DB가 1ms 느려지면'],
                  ['order-103', '103번째 주문'],
                ].map(([id, title]) => (
                  <button key={id} onClick={() => navigate('#' + id)}>
                    {title}
                  </button>
                ))}
              </>
            ) : (
              <>
                {menu === 'tools' && (
                  <>
                    <button onClick={trial ? back : timing}>
                      <Table2 />
                      {trial ? '기본 실험으로' : '타이밍 검증'}
                    </button>
                    <button onClick={() => (trial ? navigate('#lab-collision') : exportFile(true))}>
                      <ScanSearch />
                      {trial ? '기본 예시로 부하 실험' : '부하 실험 · 조건 설정'}
                    </button>
                    <button onClick={() => navigate('#lab')}>
                      <FlaskConical />내 설계로 새 실험
                    </button>
                  </>
                )}
                <button onClick={inspect}>
                  <Info />두 요청의 기록
                </button>
                <button onClick={() => file.current?.click()}>
                  <Folder />
                  실험 열기
                </button>
                <button onClick={() => exportFile()}>
                  <Download />
                  내보내기
                </button>
              </>
            )}
          </div>
        )}
        <input
          hidden
          ref={file}
          type="file"
          accept=".json,application/json"
          onChange={(e) => {
            const upload = e.target.files?.[0]
            e.target.value = ''
            if (upload) readFile(upload)
          }}
        />
      </Chrome>
      <div className="port-stage">
        <div className="port-panel">
          {trial ? (
            <Verification {...props} {...{ back, adjust, replay }} heading={timingHeading} />
          ) : (
            <Results
              {...props}
              compared={compared || !!comparison}
              showingBefore={comparison ? comparison.current === 'before' : c.side === 'A'}
              comparisonText={comparisonText}
              comparisonSpan={
                comparison && Math.max(comparison.before.study.span, comparison.after.study.span)
              }
              edit={change}
              timing={timing}
              timingLink={timingLink}
              compare={compare}
            />
          )}
        </div>
        <Stage
          {...{
            f,
            flow: c.flow,
            moving: playing,
            interior: !!trial !== !!c.alternate,
            switchCamera: () => {
              play(false)
              set((old) => ({ ...old, alternate: !old.alternate }))
            },
            reduced,
            select: inspectFlow,
            inspect,
            dialog: !!menu || info,
          }}
        />
        {trial && <Chart {...props} />}
        <div className="port-dock">
          <button
            className="port-play"
            title={playing ? '일시 정지' : '재생'}
            aria-label={playing ? '일시 정지' : '재생'}
            onClick={toggle}
          >
            {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
          </button>
          <button
            className="dock-again"
            title="첫 두 요청 다시 보기"
            aria-label="처음부터 재생"
            onClick={replay}
          >
            <RotateCcw />
          </button>
          <button
            className="port-time"
            aria-label={c.full ? '첫 두 요청만 보기' : '전체 ' + f.plan.totals.total + '건 보기'}
            title={c.full ? '첫 두 요청만 보기' : '전체 ' + f.plan.totals.total + '건 보기'}
            onClick={range}
          >
            <span>{stamp(time, s.scale)}</span>
            <small>/ {stamp(end, s.scale)}</small>
            <ChevronDown />
          </button>
          <div className="port-timeline">
            <div className="port-track">
              <div style={{ width: pct + '%' }} />
              {f.plan.failures
                .filter((r) => r.end <= end)
                .map((r) => (
                  <span key={r.id} style={{ left: (100 * r.end) / end + '%' }} />
                ))}
              <b style={{ left: pct + '%' }} />
            </div>
            <input
              aria-label="재생 시각"
              type="range"
              min={0}
              max={end}
              step={s.scale / 100}
              value={time}
              aria-valuetext={stamp(time, s.scale)}
              onPointerDown={(e) => grab(e.clientX, e.currentTarget)}
              onPointerMove={(e) => {
                if (mouseStart.current && Math.abs(e.clientX - mouseStart.current.x) > 3)
                  mouseStart.current = null
              }}
              onPointerUp={(e) => snap(e.clientX)}
              onPointerCancel={() => {
                mouseStart.current = null
              }}
              onChange={(e) => seek(+e.target.value)}
              onKeyDown={(e) => {
                if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
                  e.preventDefault()
                  step(e.key === 'ArrowRight' ? 1 : -1)
                }
              }}
            />
          </div>
          <div className="port-steps">
            <button title="이전" aria-label="이전 사건" disabled={!time} onClick={() => step(-1)}>
              <SkipBack fill="currentColor" />
            </button>
            <button title="다음" aria-label="다음 사건" disabled={time >= end} onClick={() => step(1)}>
              <SkipForward fill="currentColor" />
            </button>
          </div>
          <button
            className="dock-loop"
            aria-pressed={loop}
            aria-label="반복 재생"
            title="반복 재생"
            onClick={() => repeat(!loop)}
          >
            <Repeat2 />
          </button>
          <button
            className="port-rate port-menu-trigger"
            aria-expanded={menu === 'speed'}
            aria-label="재생 설정"
            onClick={() => openMenu('speed')}
          >
            {rate} ×<ChevronDown />
          </button>
          {menu === 'speed' && (
            <div className="port-menu speed">
              <strong>1×로 재생하면 실험 속 1ms가 1초 동안 흐릅니다.</strong>
              <div className="port-options">
                {[0.5, 1, 2, 10].map((n) => (
                  <button
                    key={n}
                    aria-pressed={rate === n}
                    onClick={() => {
                      speed(n)
                      show('')
                    }}
                  >
                    {n}×
                  </button>
                ))}
              </div>
              <button onClick={replay}>
                <RotateCcw />첫 두 요청 다시 보기
              </button>
              <button aria-pressed={loop} onClick={() => repeat(!loop)}>
                <Repeat2 />
                반복 재생 {loop && <Check />}
              </button>
              <button aria-pressed={c.full} onClick={range}>
                <AudioLines />
                {c.full ? '첫 두 요청만 보기' : '전체 ' + f.plan.totals.total + '건 보기'}
              </button>
            </div>
          )}
        </div>
      </div>
      {info && (
        <Explain {...{ s, f, seek, close: () => explain(false), download: () => exportFile() }} />
      )}
      {error && (
        <div role="alert" className="port-alert">
          {error}
          <button aria-label="닫기" onClick={() => fail('')}>
            <X />
          </button>
        </div>
      )}
    </div>
  )
}
