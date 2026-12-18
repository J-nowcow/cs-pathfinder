import type { Traffic } from './index'
import { sample, type Point, type Plan } from '../layout'
import { keyOf } from '../model'
// The orthographic camera projects both roads and the traffic layer. Redrawing
// traffic alone avoids paying for the island's shadow and AO passes on each tick.
export function paint(
  el: HTMLCanvasElement,
  w: number,
  h: number,
  unit: number,
  plan: Plan,
  traffic: Traffic,
  project: (p: Point) => Point,
) {
  const scale = Math.min(2, Math.max(1.5, devicePixelRatio))
  if (el.width !== Math.round(w * scale) || el.height !== Math.round(h * scale)) {
    el.width = Math.round(w * scale)
    el.height = Math.round(h * scale)
  }
  const ctx = el.getContext('2d')!
  ctx.setTransform(scale, 0, 0, scale, 0, 0)
  ctx.clearRect(0, 0, w, h)
  ctx.lineCap = 'round'
  for (const [id, s] of traffic.pools) {
    if (!s.busy && !s.queue && !s.stopped && traffic.active !== id) continue
    const a = plan.places.get(id)
    if (!a) continue
    const ring = (radius: number, start: number, end: number, color: string, width: number) => {
      ctx.beginPath()
      for (let i = 0; i <= 48; i++) {
        const angle = (start + ((end - start) * i) / 48) * 2 * Math.PI
        const p = project({ x: a.x + Math.cos(angle) * radius, y: a.y + Math.sin(angle) * radius })
        if (!i) ctx.moveTo(p.x, p.y)
        else ctx.lineTo(p.x, p.y)
      }
      ctx.strokeStyle = color
      ctx.lineWidth = width
      ctx.stroke()
    }
    // Only draw the front arc, even when the camera is rotated.
    const axis = project({ x: a.x + 1, y: a.y }),
      base = project(a),
      depth = project({ x: a.x, y: a.y + 1 })
    const mid = Math.atan2(depth.y - base.y, axis.y - base.y) / (2 * Math.PI)
    const l = mid - 0.23,
      r = mid + 0.23
    const thick = Math.max(3, Math.min(6, unit * 0.12))
    if (traffic.active === id) ring(2.45, l, r, 'white', thick + 3)
    ring(2.45, l, r, '#113047c9', thick)
    if (s.stopped || s.busy)
      ring(
        2.45,
        l,
        s.stopped ? r : l + (0.46 * s.busy) / s.slots,
        s.stopped ? '#ff5959' : '#43ffdc',
        thick,
      )
    const count = Math.min(s.queue, 18)
    for (let i = 0; i < count; i++) {
      const angle = (mid + ((count - 1) / 2 - i) * 0.023) * 2 * Math.PI
      const q = project({ x: a.x + Math.cos(angle) * 2.87, y: a.y + Math.sin(angle) * 2.87 })
      ctx.beginPath()
      ctx.arc(q.x, q.y, Math.min(unit * 0.15, 5.7), 0, Math.PI * 2)
      ctx.fillStyle = '#ffaf32'
      ctx.fill()
      ctx.strokeStyle = '#743b13'
      ctx.lineWidth = 1.25
      ctx.stroke()
    }
  }
  const roads = new Map(plan.roads.map((e) => [keyOf(e), e.path]))
  for (const dot of traffic.dots) {
    const road = roads.get(dot.edge)
    if (!road) continue
    const r = dot.chosen ? 8 : 4.9
    const at = (t: number) => project(sample(road, 0.17 + 0.66 * Math.max(0, t)))
    const a = at(dot.t - 0.09),
      b = at(dot.t)
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(b.x, b.y)
    ctx.strokeStyle = dot.color + 'a0'
    ctx.lineWidth = r * 1.25
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(b.x, b.y, r, 0, 2 * Math.PI)
    ctx.fillStyle = dot.color
    ctx.fill()
    ctx.strokeStyle = '#14284399'
    ctx.lineWidth = dot.chosen ? 7 : 4
    ctx.stroke()
    ctx.strokeStyle = 'white'
    ctx.lineWidth = dot.chosen ? 4 : 2
    ctx.stroke()
  }
}
