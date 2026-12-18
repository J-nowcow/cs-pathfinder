import { Diagram } from './Diagram'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Focus, Layers, Maximize, Minus, Plus, RotateCcw, RotateCw, LocateFixed, X } from 'lucide-react'
import { open, type Port, type CameraCommand, type Projection } from './render'
import { db, type Frame, type Stage as Phase } from './model'

export const stateName: Record<Phase, string> = {
  pay: 'API 처리 중',
  move: '이동 중',
  wait: '대기 중',
  work: 'DB 처리 중',
  rejected: '거절',
  timeout: '기한 초과',
  done: '완료',
  ready: '도착 전',
}
export const labels = ['결제', '정산']
export function stamp(t: number, scale: number) {
  return Math.floor((t * 100) / scale + 1e-7) / 100 + 'ms'
}
export function status(f: Frame) {
  return f.timeout
    ? '기한 초과'
    : f.rejected
      ? '거절'
      : f.waiting
        ? '대기 1'
        : f.busy
          ? '처리 ' + f.stages.filter((x) => x === 'work').length
          : f.stages.every((x) => x === 'done')
            ? '완료'
            : '비어 있음'
}

type Props = {
  f: Frame
  flow: number
  moving: boolean
  interior: boolean
  switchCamera: () => void
  reduced: boolean
  select: (flow: number) => void
  inspect: () => void
  dialog: boolean
}
export function Stage({
  f,
  flow,
  moving,
  reduced,
  select,
  inspect,
  dialog,
  interior,
  switchCamera,
}: Props) {
  const [retry, attempt] = useState(0)
  const [ready, setReady] = useState(false),
    [lost, setLost] = useState(false),
    [flat, setFlat] = useState(false)
  const [follow, track] = useState(false),
    [menu, show] = useState(false),
    [note, setNote] = useState(-1)
  const box = useRef<HTMLDivElement>(null),
    frame = useRef<HTMLDivElement>(null),
    canvas = useRef<HTMLCanvasElement>(null)
  const port = useRef<Port | undefined>(undefined),
    projection = useRef<Projection | undefined>(undefined),
    drag = useRef<{ x: number; y: number; dist: number } | undefined>(undefined)
  const state = useRef({ f, flow, moving, follow, reduced, flat, interior })
  const dirty = useRef(true)
  useLayoutEffect(() => {
    state.current = { f, flow, moving, follow, reduced, flat, interior }
    dirty.current = true
  })
  const returnFocus = useRef<HTMLElement | null>(null)
  function dismiss() {
    show(false)
    setNote(-1)
    track(false)
  }
  useEffect(() => {
    if (dialog) dismiss()
  }, [dialog])
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && (note >= 0 || menu || follow)) {
        dismiss()
        returnFocus.current?.focus({ preventScroll: true })
      }
    }
    const outside = (event: PointerEvent) => {
      if (!(event.target as Element).closest('.port-note,.port-cam,.port-tag,.port-dock')) dismiss()
    }
    window.addEventListener('keydown', key)
    document.addEventListener('pointerdown', outside)
    return () => {
      window.removeEventListener('keydown', key)
      document.removeEventListener('pointerdown', outside)
    }
  }, [menu, note, follow])
  useEffect(() => {
    let dead = false,
      handle = 0,
      water = 0,
      last = 0
    const el = canvas.current!,
      wrap = box.current!,
      view = frame.current!
    const tags = Array.from(wrap.querySelectorAll<HTMLElement>('.port-tag'))
    const toolbar = wrap.querySelector('.port-cam')!
    function layout(p: Projection) {
      const v = p.bounds,
        bounds = wrap.getBoundingClientRect(),
        camera = toolbar.getBoundingClientRect()
      const occupied = [
        {
          left: camera.left - bounds.left - 5,
          top: camera.top - bounds.top - 6,
          right: v.left + v.width,
          bottom: v.top + v.height,
        },
      ]
      for (const i of [2, 0, 1]) {
        const tag = tags[i],
          pt = p.pins[i],
          w = tag.offsetWidth,
          h = tag.offsetHeight
        if (state.current.interior && i === 2) {
          tag.style.transform = 'translate(0,0)'
          tag.style.visibility = 'visible'
          occupied.push({ left: 0, top: 0, right: w + 18, bottom: h + 14 })
          continue
        }
        const hidden =
          pt.x < v.left - 2 ||
          pt.x > v.left + v.width + 2 ||
          pt.y < v.top - 15 ||
          pt.y > v.top + v.height + 10
        const anchor = Math.max(v.left + 5, Math.min(v.left + v.width - w - 5, pt.x - w / 2))
        const top = Math.min(v.top + v.height - h - 12, Math.max(v.top + 6, pt.y - h - 10))
        let placed = false
        const front =
          state.current.interior &&
          i < 2 &&
          p.pods[1 - i].y < pt.y &&
          Math.abs(p.pods[1 - i].x - pt.x) < p.scale * 2 &&
          Math.abs(p.pods[1 - i].y - pt.y) < p.scale * 2.42
        const side = pt.x < v.width * 0.66 ? 1 : -1
        const lateral = side * (p.scale * 1.375 + w / 2)
        for (const [dx, dy] of [
          ...(front
            ? [
                [lateral, h + p.scale * 0.25],
                [lateral, h * 0.37],
                [-lateral, h + p.scale * 0.25],
              ]
            : []),
          [0, 0],
          [-w * 0.65, 0],
          [w * 0.65, 0],
          [0, -h - 10],
          [0, h + 18],
          [-w, 0],
          [w, 0],
          [0, h * 2 + 28],
        ]) {
          const x = anchor + dx,
            y = top + dy
          if (x < v.left || x + w > v.left + v.width || y < v.top || y + h > v.top + v.height) continue
          if (
            occupied.some(
              (a) => a.left < x + w + 6 && a.top < y + h + 8 && a.right > x - 6 && a.bottom > y - 8,
            )
          )
            continue
          if (
            p.pods.some(
              (a, j) =>
                state.current.f.stages[j] !== 'done' &&
                state.current.f.stages[j] !== 'pay' &&
                a.x > x - p.scale * 0.72 &&
                a.x < x + w + p.scale * 0.72 &&
                a.y > y - p.scale * 0.75 &&
                a.y < y + h + 4,
            )
          )
            continue
          const sideways = front && Math.abs(dx) === Math.abs(lateral)
          tag.dataset.side = sideways ? (dx > 0 ? 'right' : 'left') : ''
          tag.style.setProperty(
            '--lead',
            Math.max(9, Math.abs(pt.x - x - (dx > 0 ? 0 : w)) - p.scale * 0.89) + 'px',
          )
          tag.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)'
          tag.style.setProperty('--tip', Math.max(12, Math.min(w - 12, pt.x - x)) + 'px')
          occupied.push({ left: x, top: y, right: x + w, bottom: y + h })
          placed = true
          break
        }
        tag.style.visibility = hidden || !placed ? 'hidden' : 'visible'
      }
      const panel = wrap.querySelector<HTMLElement>('.port-note')
      if (panel) {
        const w = panel.offsetWidth,
          h = panel.offsetHeight
        let best = Infinity
        for (const ay of [1, 0.81, 0.53, 0.24, 0])
          for (const ax of [1, 0, 0.5]) {
            const x = v.left + 8 + (v.width - w - 16) * ax,
              y = v.top + 8 + (v.height - h - 16) * ay
            const score =
              occupied.reduce(
                (n, t) =>
                  n +
                  Math.max(0, Math.min(t.right, x + w) - Math.max(t.left, x)) *
                    Math.max(0, Math.min(t.bottom, y + h) - Math.max(t.top, y)),
                0,
              ) +
              p.pods.filter((a) => a.x > x - 45 && a.x < x + w + 45 && a.y > y - 19 && a.y < y + h + 17)
                .length *
                620
            if (score < best) {
              panel.style.left = Math.round(x) + 'px'
              panel.style.top = Math.round(y) + 'px'
              best = score
            }
          }
      }
    }
    function lostContext(e: Event) {
      e.preventDefault()
      fail()
    }
    function restored() {
      attempt((n) => n + 1)
    }
    function fail() {
      if (dead) return
      cancelAnimationFrame(handle)
      setLost(true)
      setReady(false)
      port.current?.dispose()
      port.current = undefined
    }
    const observer = new ResizeObserver(() => {
      dirty.current = true
    })
    observer.observe(view)
    observer.observe(wrap)
    tags.forEach((t) => observer.observe(t))
    function tick(now: number) {
      if (dead || !port.current) return
      const s = state.current
      if (
        !document.hidden &&
        !s.flat &&
        (dirty.current || (!s.reduced && !s.interior && now - last > 54))
      ) {
        const a = wrap.getBoundingClientRect(),
          b = view.getBoundingClientRect()
        const v = { left: b.left - a.left, top: b.top - a.top, width: b.width, height: b.height }
        if (v.width >= 1 && v.height >= 1) {
          try {
            if (!s.reduced) water += Math.min(now - last, 84) / 1000
            last = now
            port.current.resize(wrap.clientWidth, wrap.clientHeight)
            const p = port.current.draw(v, { ...s, clock: water })
            projection.current = p
            if (dirty.current) layout(p)
            dirty.current = false
            setLost(false)
            setReady(true)
          } catch (e) {
            console.warn(e)
            fail()
            return
          }
        }
      }
      handle = requestAnimationFrame(tick)
    }
    el.addEventListener('webglcontextlost', lostContext)
    el.addEventListener('webglcontextrestored', restored)
    // Paint the interactive track diagram before requesting a GPU context.
    handle = requestAnimationFrame(() => {
      handle = requestAnimationFrame(() => {
        open(el, () => !dead)
          .then((p) => {
            if (!p) return
            if (dead) {
              p.dispose()
              return
            }
            port.current = p
            handle = requestAnimationFrame(tick)
          })
          .catch(fail)
      })
    })
    function wheel(e: WheelEvent) {
      if (!port.current || state.current.flat) return
      e.preventDefault()
      port.current.dolly(Math.exp(-Math.sign(e.deltaY) * Math.min(0.15, Math.abs(e.deltaY) * 0.002)))
      dirty.current = true
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => {
      dead = true
      observer.disconnect()
      cancelAnimationFrame(handle)
      el.removeEventListener('wheel', wheel)
      el.removeEventListener('webglcontextlost', lostContext)
      el.removeEventListener('webglcontextrestored', restored)
      port.current?.dispose()
      port.current = undefined
    }
  }, [retry])
  function command(c: CameraCommand) {
    if (c === 'fit') track(false)
    port.current?.command(c)
    dirty.current = true
  }
  function choose(i: number) {
    returnFocus.current = document.activeElement as HTMLElement
    show(false)
    if (i === 2) {
      inspect()
      return
    }
    setNote(i)
    select(i)
  }
  const diagram = flat || !ready
  const used = f.stages.filter((x) => x === 'work').length
  const stopped = (i: number) => f.stages[i] === 'timeout' || f.stages[i] === 'rejected'
  return (
    <div className={'port-world' + (diagram ? ' flat' : '') + (interior ? ' interior' : '')} ref={box}>
      <div className="port-fit" ref={frame} />
      <canvas
        key={retry}
        ref={canvas}
        tabIndex={diagram ? -1 : 0}
        aria-label={
          (interior ? '거래 DB 내부' : '항구') +
          ' 3D 보기. 방향키로 회전, 더하기와 빼기로 확대와 축소, Home으로 전체 보기'
        }
        onKeyDown={(e) => {
          const commandMap: Record<string, CameraCommand> = {
            ArrowLeft: 'left',
            ArrowRight: 'right',
            ArrowUp: 'up',
            ArrowDown: 'down',
            Home: 'fit',
            '+': 'in',
            '=': 'in',
            '-': 'out',
          }
          if (commandMap[e.key]) {
            e.preventDefault()
            command(commandMap[e.key])
          }
        }}
        onPointerDown={(e) => {
          if (e.button !== 0) return
          show(false)
          setNote(-1)
          drag.current = { x: e.clientX, y: e.clientY, dist: 0 }
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          const d = drag.current
          if (!d) return
          const dx = e.clientX - d.x,
            dy = e.clientY - d.y
          d.x = e.clientX
          d.y = e.clientY
          d.dist += Math.hypot(dx, dy)
          port.current?.rotate(dx, dy)
          dirty.current = true
        }}
        onPointerUp={(e) => {
          const d = drag.current
          drag.current = undefined
          if (!d || d.dist > 5 || !projection.current) return
          const b = e.currentTarget.getBoundingClientRect(),
            p = projection.current
          const i = p.pods.findIndex(
            (a) => Math.hypot(a.x - e.clientX + b.x, a.y - e.clientY + b.y) < Math.max(29, p.scale),
          )
          if (i >= 0) choose(i)
        }}
        onPointerCancel={() => {
          drag.current = undefined
        }}
      />
      {diagram && (
        <div className="port-plan">
          <Diagram f={f} select={choose} />
          <span>
            {lost ? '3D를 사용할 수 없어 경로로 표시합니다.' : ready ? '' : '3D 준비 중 · 실시간 경로'}
          </span>
        </div>
      )}
      {['결제 API', '정산', '거래 DB'].map((name, i) => (
        <button
          key={name}
          className="port-tag"
          data-station={i}
          onClick={() => choose(i)}
          title={i === 1 ? '정산 요청은 거래 DB에 바로 도착합니다.' : name + ' 자세히 보기'}
        >
          {interior ? (i === 2 ? '거래 DB 내부' : labels[i]) : name}
          {interior && i === 2 && (
            <b>
              처리 {used}/{f.slots}
              {'\u3000'}
              {f.seats ? '대기 ' + Number(f.waiting) + '/' + f.seats : '대기 자리 없음'}
            </b>
          )}
          {interior && i < 2 && (
            <b data-state={stopped(i) ? 'error' : f.stages[i] === 'wait' ? 'wait' : 'ok'}>
              {stateName[f.stages[i]]}
            </b>
          )}
          {!interior && i === 2 && (
            <b data-state={f.timeout || f.rejected ? 'error' : f.waiting ? 'wait' : 'ok'}>{status(f)}</b>
          )}
          {!interior && i === 0 && f.stages[i] === 'pay' && <b>처리 중</b>}
        </button>
      ))}
      {note >= 0 && (
        <div className="port-note">
          <button
            aria-label="추적 닫기"
            onClick={() => {
              dismiss()
              returnFocus.current?.focus({ preventScroll: true })
            }}
          >
            <X />
          </button>
          <strong>
            {labels[note]} · {f.pair[note].id} · {stateName[f.stages[note]]}
          </strong>
          <span>
            {note
              ? '부두의 열차는 정산 도착을 예고합니다. 정산 요청은 ' +
                stamp(f.settle.at, f.scale) +
                '에 바로 DB에 도착합니다.'
              : '결제 API에서 ' +
                stamp(f.ms, f.scale) +
                ' 동안 처리한 뒤 DB까지 이동하는 데 ' +
                stamp(db(f.pay).enter - f.pay.visits[0].end, f.scale) +
                '가 걸립니다.'}
          </span>
          {!diagram && (
            <button
              aria-pressed={follow}
              onClick={() => {
                select(note)
                track(!follow)
              }}
            >
              <LocateFixed />
              {follow ? '추적 해제' : '요청 따라가기'}
            </button>
          )}
        </div>
      )}
      <div className="port-cam">
        {lost && (
          <button className="retry" onClick={() => attempt((n) => n + 1)}>
            3D 다시 보기
          </button>
        )}
        {menu && (
          <div className="camera-popup">
            {(
              [
                ['left', '왼쪽 회전', RotateCcw],
                ['right', '오른쪽 회전', RotateCw],
                ['in', '확대', Plus],
                ['out', '축소', Minus],
              ] as const
            ).map(([k, n, I]) => (
              <button key={k} disabled={diagram} title={n} aria-label={n} onClick={() => command(k)}>
                <I />
              </button>
            ))}
            <button
              onClick={() => {
                setFlat(!flat)
                show(false)
              }}
              disabled={lost || !ready}
            >
              <Layers />
              {flat ? '3D' : '경로도'}
            </button>
          </div>
        )}
        {!lost && (
          <>
            {!diagram && (
              <button
                className="port-perspective"
                onClick={() => {
                  dismiss()
                  switchCamera()
                }}
              >
                <svg
                  viewBox="0 0 22 22"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  aria-hidden="true"
                >
                  {interior ? (
                    <path d="m2 9 9-5 9 5-9 5zM2 13l9 5 9-5" />
                  ) : (
                    <>
                      <path d="M3 7v8a8 3.5 0 0 0 16 0V7M3 11a8 3.5 0 0 0 16 0" />
                      <ellipse cx="11" cy="7" rx="8" ry="3.5" />
                    </>
                  )}
                </svg>
                {interior ? '항구 전경' : 'DB 내부'}
              </button>
            )}
            <button
              disabled={diagram}
              onClick={(e) => {
                returnFocus.current = e.currentTarget
                track(!follow)
                setNote(follow ? -1 : flow)
                show(false)
              }}
              title="선택 요청 따라가기"
              aria-label="선택 요청 따라가기"
              aria-pressed={follow}
            >
              <Focus />
            </button>
            <button
              onClick={(e) => {
                returnFocus.current = e.currentTarget
                setNote(-1)
                track(false)
                show(!menu)
              }}
              aria-expanded={menu}
              title="보기 설정"
              aria-label="보기 설정"
              disabled={lost}
            >
              <Layers />
            </button>
            <button
              title="전체 맞춤"
              aria-label="전체 맞춤"
              onClick={() => {
                command('fit')
                setNote(-1)
                show(false)
              }}
              disabled={diagram}
            >
              <Maximize />
            </button>
          </>
        )}
      </div>
    </div>
  )
}
