import { useRef, useLayoutEffect, useMemo, useState, MutableRefObject } from 'react'
import { AppWindow, CodeXml, Database, Inbox, Bell, Zap, Cloud } from 'lucide-react'
import { layout, sample, Point } from './layout'
import { types, keyOf, Kind, Project } from './model'
import { Village, CameraAction, ViewState } from './scene'

const icons = {
  web: AppWindow,
  api: CodeXml,
  db: Database,
  queue: Inbox,
  worker: Bell,
  cache: Zap,
  external: Cloud,
}
export function Badge({ type }: { type: Kind }) {
  const Icon = icons[type]
  return (
    <span className={'badge ' + type}>
      <Icon />
    </span>
  )
}
type Props = ViewState & {
  marine?: boolean
  p: Project
  inspectId: string
  select: (id: string, x: number, y: number) => void
  clear: () => void
  command: MutableRefObject<(a: CameraAction) => void>
  fallback: () => void
}
export function Town(props: Props) {
  const { p, command, fallback, select, clear } = props
  const canvas = useRef<HTMLCanvasElement>(null),
    ref = useRef<Village | null>(null)
  const plan = useMemo(() => layout(p), [p])
  useLayoutEffect(() => {
    const el = canvas.current!
    let v: Village
    try {
      v = new Village(el, props.marine)
    } catch {
      fallback()
      return
    }
    ref.current = v
    const lost = (e: Event) => {
      e.preventDefault()
      fallback()
    }
    const resize = new ResizeObserver(() => v.resize())
    resize.observe(el)
    const scroll = (e: WheelEvent) => {
      e.preventDefault()
      v.zoom(
        Math.exp(-Math.max(-220, Math.min(220, e.deltaY)) * 0.0015),
        e.offsetX - v.width / 2,
        e.offsetY - v.height / 2,
      )
      v.draw()
    }
    el.addEventListener('wheel', scroll, { passive: false })
    el.addEventListener('webglcontextlost', lost)
    command.current = (a) => v.command(a)
    return () => {
      resize.disconnect()
      el.removeEventListener('wheel', scroll)
      el.removeEventListener('webglcontextlost', lost)
      v.destroy()
      ref.current = null
    }
  }, [])
  useLayoutEffect(() => {
    try {
      // Install project and its matching playback frame atomically. An outgoing
      // graph may still contain a loaded station that the new one removed.
      const v = ref.current
      if (v) {
        v.view = props
        v.setProject(p, plan, props.inspectId)
      }
    } catch (e) {
      console.error(e)
      fallback()
    }
  }, [p, plan, props.inspectId])
  useLayoutEffect(() => {
    const v = ref.current
    if (v && v.view !== props) {
      const onlyTraffic =
        !!props.traffic &&
        !!v.view.traffic &&
        v.view.selected === props.selected &&
        v.view.focus === props.focus
      v.view = props
      v.draw(onlyTraffic)
    }
  })
  const drag = useRef<{ x: number; y: number; move: boolean; pan: boolean } | null>(null)
  return (
    <div className={props.marine ? 'town seaport' : 'town'}>
      <canvas
        ref={canvas}
        tabIndex={props.marine ? 0 : undefined}
        onKeyDown={(e) => {
          const v = ref.current
          if (!v || !props.marine) return
          if (e.key === 'Home') v.command('fit')
          else if (e.key === '+' || e.key === '=') v.command('zoomIn')
          else if (e.key === '-') v.command('zoomOut')
          else if (['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(e.key))
            v.drag(
              e.key === 'ArrowRight' ? 47 : e.key === 'ArrowLeft' ? -47 : 0,
              e.key === 'ArrowUp' ? 36 : e.key === 'ArrowDown' ? -36 : 0,
              e.shiftKey,
            )
          else return
          e.preventDefault()
        }}
        aria-label={
          (props.marine ? '3D 항구' : '3D 마을') +
          '. 드래그해서 회전하고 Shift 키를 누른 채 드래그해서 이동하세요.'
        }
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = { x: e.clientX, y: e.clientY, move: false, pan: e.shiftKey || e.button !== 0 }
        }}
        onPointerMove={(e) => {
          const d = drag.current,
            v = ref.current
          if (!v) return
          if (!d) {
            const { offsetX: x, offsetY: y } = e.nativeEvent
            e.currentTarget.style.cursor = v.pick(x, y) ? 'pointer' : 'grab'
            return
          }
          const dx = e.clientX - d.x,
            dy = e.clientY - d.y
          if (!d.move && Math.hypot(dx, dy) < 4) return
          d.move = true
          d.x = e.clientX
          d.y = e.clientY
          e.currentTarget.style.cursor = 'grabbing'
          v.drag(dx, dy, d.pan)
        }}
        onPointerCancel={() => {
          drag.current = null
        }}
        onPointerUp={(e) => {
          const d = drag.current
          drag.current = null
          e.currentTarget.style.cursor = 'grab'
          if (!d || d.move) return
          const id = ref.current?.pick(e.nativeEvent.offsetX, e.nativeEvent.offsetY)
          if (id) select(id, e.clientX, e.clientY)
          else clear()
        }}
      />
      {props.traffic && <canvas className="traffic" aria-hidden="true" />}
      {p.nodes.map((n) => (
        <button
          key={n.id}
          className={
            'pin ' + (props.selected === n.id ? 'selected' : '') + activity(props.traffic, n.id)
          }
          data-pin={n.id}
          data-kind={n.type}
          title={n.name}
          onClick={(e) => select(n.id, e.clientX, e.clientY)}
        >
          <span>{n.name}</span>
          {props.traffic && <Load traffic={props.traffic} id={n.id} />}
        </button>
      ))}
    </div>
  )
}

const reset = { x: 0, y: 0, zoom: 1 }
export function Diagram({ p, selected, focus, motion, command, select, clear, traffic }: Props) {
  const svg = useRef<HTMLDivElement>(null)
  const [{ w, h }, dimensions] = useState({ w: 900, h: 700 })
  const [frame, setFrame] = useState(reset)
  const plan = useMemo(() => layout(p, true), [p])
  const scene = useMemo(() => {
    const spot = (v: Point) => ({ x: v.x * 37, y: v.y * 23 })
    const places = new Map([...plan.places.entries()].map(([id, v]) => [id, spot(v)]))
    const all = [...places.values(), ...plan.roads.flatMap((e) => e.path.map(spot))]
    const halfW = Math.max(0, ...all.map((v) => Math.abs(v.x))) + 117,
      halfH = Math.max(0, ...all.map((v) => Math.abs(v.y))) + 65
    const roads = plan.roads.map((e) => {
      const a = places.get(e.from)!,
        b = places.get(e.to)!
      const outside = (v: Point, c: Point) => Math.abs(v.x - c.x) > 92 || Math.abs(v.y - c.y) > 37
      const path = e.path.map(spot)
      const first = path.findIndex((v) => outside(v, a)),
        last = path.findLastIndex((v) => outside(v, b))
      const points = path.slice(Math.max(first, 0), last + 1)
      return { ...e, points, d: 'M' + points.map((v) => v.x + ' ' + v.y).join(' L') }
    })
    return { roads, places, halfW, halfH }
  }, [plan])
  useLayoutEffect(() => {
    setFrame(reset)
  }, [plan])
  useLayoutEffect(() => {
    const el = svg.current!
    const resize = new ResizeObserver(() => dimensions({ w: el.clientWidth, h: el.clientHeight }))
    resize.observe(el)
    const zoom = (f: number) => setFrame((b) => ({ ...b, zoom: Math.min(6, Math.max(0.3, b.zoom * f)) }))
    const scroll = (e: WheelEvent) => {
      e.preventDefault()
      zoom(Math.exp(-e.deltaY * 0.0016))
    }
    el.addEventListener('wheel', scroll, { passive: false })
    command.current = (a) => (a === 'fit' ? setFrame(reset) : zoom(a === 'zoomIn' ? 1.21 : 1 / 1.21))
    return () => {
      resize.disconnect()
      el.removeEventListener('wheel', scroll)
    }
  }, [])
  const scale =
    Math.max(
      0.05,
      Math.min(1.28, (w - 32) / (2 * scene.halfW), (h - (traffic ? 40 : 196)) / (2 * scene.halfH)),
    ) * frame.zoom
  const drag = useRef<{ x: number; y: number } | null>(null)
  const current =
    motion && motion.index < motion.route.length - 1
      ? motion.route[motion.index] + '>' + motion.route[motion.index + 1]
      : focus
  return (
    <div
      className="diagram"
      ref={svg}
      onPointerDown={(e) => {
        if ((e.target as Element).closest('button')) return
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = { x: e.clientX, y: e.clientY }
        clear()
      }}
      onPointerMove={(e) => {
        if (!drag.current) return
        const x = e.clientX - drag.current.x,
          y = e.clientY - drag.current.y
        drag.current = { x: e.clientX, y: e.clientY }
        setFrame((f) => ({ ...f, x: f.x + x, y: f.y + y }))
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
    >
      <div
        className="paper"
        style={{
          transform:
            'translate(' +
            (w / 2 + frame.x) +
            'px,' +
            (h / 2 - (traffic ? 0 : 24) + frame.y) +
            'px) scale(' +
            scale +
            ')',
        }}
      >
        <svg width={1} height={1} overflow="visible" aria-label="방향 연결">
          <defs>
            {['#52697a', '#008678'].map((c, i) => (
              <marker
                id={'tip' + i}
                key={i}
                markerWidth="11"
                markerHeight="11"
                refX="7.5"
                refY="4"
                orient="auto"
                markerUnits="userSpaceOnUse"
                viewBox="0 0 8 8"
              >
                <path d="M0 0 L8 4 L0 8 L1.8 4Z" fill={c} />
              </marker>
            ))}
          </defs>
          {scene.roads.map((e) => {
            const active = keyOf(e) === current,
              ball = active && motion && sample(e.points, motion.t)
            return (
              <g key={keyOf(e)} data-link={keyOf(e)}>
                <path d={e.d} fill="none" stroke="#f5f9f9" strokeWidth={9} />
                <path
                  d={e.d}
                  fill="none"
                  stroke={active ? '#008678' : '#52697a'}
                  strokeWidth={active ? 4 : 2.3}
                  markerEnd={'url(#tip' + Number(active) + ')'}
                />
                {traffic?.dots
                  .filter((dot) => dot.edge === keyOf(e))
                  .map((dot) => {
                    const p = sample(e.points, dot.t)
                    return (
                      <circle
                        key={dot.id}
                        cx={p.x}
                        cy={p.y}
                        r={dot.chosen ? 11 : 7}
                        fill={dot.color}
                        stroke="white"
                        strokeWidth={dot.chosen ? 4 : 2}
                      />
                    )
                  })}
                {ball && (
                  <circle
                    r={8.5}
                    cx={ball.x}
                    cy={ball.y}
                    fill="#ff8c17"
                    stroke="white"
                    strokeWidth="3"
                  />
                )}
              </g>
            )
          })}
        </svg>
        {p.nodes.map((n) => {
          const pos = scene.places.get(n.id)!
          return (
            <button
              className={'node ' + (selected === n.id ? 'selected' : '') + activity(traffic, n.id)}
              key={n.id}
              data-node={n.id}
              style={{ left: pos.x, top: pos.y }}
              title={n.name}
              onClick={(e) => select(n.id, e.clientX, e.clientY)}
            >
              <Badge type={n.type} />
              <span>
                <b>{n.name}</b>
                <small>{traffic ? <Load traffic={traffic} id={n.id} diagram /> : types[n.type]}</small>
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

function activity(traffic: ViewState['traffic'], id: string) {
  const q = traffic?.pools.get(id)
  if (traffic?.failure?.node === id) return ' failed-now'
  return (
    (q?.stopped ? ' paused' : q?.queue ? ' queued' : q?.busy ? ' busy' : '') +
    (traffic?.active === id ? ' here' : '')
  )
}
function Load({
  traffic,
  id,
  diagram,
}: {
  traffic: NonNullable<ViewState['traffic']>
  id: string
  diagram?: boolean
}) {
  const s = traffic.pools.get(id)
  if (!s) return null
  if (traffic.failure?.node === id)
    return (
      <em>
        {traffic.failure.kind === 'rejected' ? '거절' : '기한 초과'}
        {s.queue ? ' · 대기 ' + s.queue : ''}
      </em>
    )
  if (!diagram && !s.queue && !s.busy && !s.stopped) return null
  return (
    <em>
      {s.stopped
        ? '중단'
        : s.queue
          ? '대기 ' + s.queue
          : (diagram ? '처리 ' : '') + s.busy + '/' + s.slots}
      {s.stopped && s.queue ? ' · ' + s.queue : ''}
    </em>
  )
}
