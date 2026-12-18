import * as T from 'three'
import { type Plan, type Point, sample, dist } from '../layout'
import { keyOf, type Project } from '../model'
import type { ViewState } from '../scene'
import { type XYZ, random } from '../sculpt'
import { type Traffic } from '../lab/index'
import { pier, pierHeight } from './services'
import { Yard, snow, steel, slab, dark, navy, yellow, teal, red } from './buildings'
import { buildSea, reef } from './ocean'
import { harborMaterial } from './render'
import { capsule } from './rail'

export const railHeight = pierHeight + 0.039
export const preference = 'orbit.harbor.view.v1'
export type ViewMode = 'harbor' | 'town' | 'diagram'
export function savedMode(): ViewMode {
  try {
    const mode = localStorage.getItem(preference)
    if (mode === 'town' || mode === 'diagram') return mode
  } catch {}
  return 'harbor'
}
export function persist(mode: ViewMode) {
  try {
    localStorage.setItem(preference, mode)
  } catch {}
}
export function piers(p: Project, plan: Plan) {
  const compact = p.nodes.length > 13 || p.edges.length > 26
  return p.nodes.map((n) => {
    const m = pier(n.type, compact)
    const point = plan.places.get(n.id)!
    m.position.set(point.x, 0, point.y)
    m.traverse((c) => {
      c.userData.id = n.id
    })
    return m
  })
}
export function tracks(plan: Plan) {
  const k = new Yard(random(942)),
    group = new T.Group(),
    dense = plan.roads.length > 26
  const bands = new Map<string, T.Mesh>()
  const Y = railHeight
  plan.roads.forEach((e, index) => {
    const path = e.path,
      key = keyOf(e)
    const y = Y + 0.00042 * index
    const total = path.reduce((d, q, i) => (i ? d + dist(q, path[i - 1]) : 0), 0)
    const n = Math.max(8, Math.ceil(total / (dense ? 0.84 : 0.357)))
    const width = dense ? 0.182 : 0.346
    const points: Point[] = []
    for (let j = 0; j <= n; j++) points.push(sample(path, j / n))
    const at = (i: number, w: number, h = 0): XYZ => {
      const p = points[i],
        a = points[Math.max(0, i - 1)],
        b = points[Math.min(n, i + 1)]
      const scale = w / (dist(a, b) || 1)
      return [p.x + (b.y - a.y) * scale, y + h, p.y - (b.x - a.x) * scale]
    }
    const vertices: number[] = []
    for (let j = 0; j < n; j++) {
      const P = (w: number, h = 0) => at(j, w, h),
        Q = (w: number, h = 0) => at(j + 1, w, h)
      k.quad('#718393', P(-width), P(width), Q(width), Q(-width))
      const r = width * 0.79
      vertices.push(
        ...P(-r, 0.061),
        ...Q(-r, 0.061),
        ...P(r, 0.061),
        ...P(r, 0.061),
        ...Q(-r, 0.061),
        ...Q(r, 0.061),
      )
      const d = (Math.min(j, n - j) * total) / n
      if (d < 1.29) continue
      for (const sign of [-1, 1]) {
        const side = width * sign
        k.quad(slab, P(side), P(side, -0.193), Q(side, -0.193), Q(side))
        k.beam(snow, P(side, 0.012), Q(side, 0.012), dense ? 0.048 : 0.069)
        if (!dense && d > 2.299) {
          k.pipe(snow, P(side, 0.151), Q(side, 0.151), 0.014, 5)
          if (j % 2 === 0) k.beam(j % 6 ? steel : yellow, P(side), P(side, 0.151), 0.021)
        }
      }
      if (!dense) k.beam('!#61d5d0', P(0, 0.011), Q(0, 0.011), 0.018)
      if (d > 2.29 && j % (dense ? 5 : 6) === 0) {
        const [x, , z] = P(0)
        k.cylinder(dark, x, y * 0.46, z, 0.083, 0.119, y, 8)
        k.cylinder(steel, x, 0.104, z, 0.137, 0.155, 0.066, 8)
        k.beam(steel, P(-width, -0.17), P(width, -0.17), 0.116)
      }
    }
    const mark = new T.BufferGeometry()
    mark.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
    const band = new T.Mesh(mark, new T.MeshBasicMaterial({ color: '#008a80', side: T.DoubleSide }))
    band.visible = false
    bands.set(key, band)
    group.add(band)
    const count = Math.max(1, Math.floor(total / 6.1))
    for (let i = 1; i <= count; i++) {
      const f = i / (count + 1),
        center = sample(path, f)
      const a = sample(path, f - 0.017),
        b = sample(path, f + 0.017),
        l = dist(a, b) || 1
      const arrow = (x: number, z: number): XYZ => [
        center.x + ((b.x - a.x) * x + (a.y - b.y) * z) / l,
        y + 0.09,
        center.y + ((b.y - a.y) * x + (b.x - a.x) * z) / l,
      ]
      const sz = dense ? 0.66 : 1
      k.beam('!#ffffff', arrow(-0.208 * sz, 0), arrow(0.197 * sz, 0), 0.067)
      for (const sign of [-1, 1])
        k.beam('!#ffffff', arrow(0.064 * sz, sign * 0.147 * sz), arrow(0.208 * sz, 0), 0.065)
    }
  })
  // Small rocky outcrops are only added where no route or pier can touch them.
  for (const [x, z] of [
    [-plan.rx * 0.77, -plan.ry * 0.69],
    [plan.rx * 0.83, plan.ry * 0.72],
    [-plan.rx * 0.85, plan.ry * 0.79],
    [plan.rx * 0.34, -plan.ry * 0.889],
  ]) {
    if (
      plan.places.size === 0 ||
      Array.from(plan.places.values()).some((p) => dist({ x, y: z }, p) < 3.74) ||
      plan.roads.some((r) => r.path.some((p) => dist({ x, y: z }, p) < 1.97))
    )
      continue
    for (let j = 0; j < 76; j++) {
      const angle = k.rand() * 6.28,
        r = k.rand() * 1.36,
        w = 0.09 + 0.259 * k.rand()
      const X = x + Math.cos(angle) * r,
        Z = z + 0.71 * Math.sin(angle) * r
      const h = 0.62 - r * 0.37
      k.blob(
        j % 2 ? '#75808a' : '#6a787e',
        X,
        h * 0.27 - 0.144,
        Z,
        w,
        w + h * 0.44,
        w,
        0.79 + k.rand() * 0.39,
      )
      if (j % 3 === 0 && h > 0.36)
        k.blob(j % 2 ? '#89ad2b' : '#67921d', X, h * 0.79, Z, 0.17, 0.14, 0.14)
    }
  }
  group.add(k.finish())
  return { root: group, active: bands }
}
let image: Promise<HTMLImageElement> | undefined
type Batch = { matrices: T.InstancedMesh[]; size: number }
export class Fleet {
  root = new T.Group()
  water?: ReturnType<typeof buildSea>
  material = harborMaterial()
  routes: Map<string, Point[]>
  batches: Batch[] = []
  destroyed = false
  reflection = ''
  constructor(
    public plan: Plan,
    readonly wake: () => void,
  ) {
    this.routes = new Map(plan.roads.map((r) => [keyOf(r), r.path]))
    // Share vehicle geometry and issue a single draw per paint/material.
    for (const color of [red, teal, '#975aca', '#d44c75', teal]) {
      const car = capsule(color)
      const matrices: T.InstancedMesh[] = []
      car.traverse((child) => {
        if (!(child instanceof T.Mesh)) return
        const m = new T.InstancedMesh(
          child.geometry,
          child.material instanceof T.MeshStandardMaterial ? this.material : child.material,
          97,
        )
        m.frustumCulled = false
        m.count = 0
        matrices.push(m)
        this.root.add(m)
      })
      this.batches.push({ matrices, size: 0 })
    }
    image ??= reef()
    image
      .then((img) => {
        if (this.destroyed) return
        this.water = buildSea(img, plan)
        this.root.add(this.water.group)
        this.wake()
      })
      .catch(() => {
        image = undefined
      })
  }
  reflect(r: T.WebGLRenderer, scene: T.Scene, c: T.OrthographicCamera, unit: number) {
    if (!this.water) return
    const key = c.projectionMatrix.elements.join() + c.position.toArray().join()
    if (key === this.reflection) return
    this.reflection = key
    this.water.reflect(r, scene, c, new T.Vector3(), unit)
  }
  sync(view: ViewState) {
    const dummy = new T.Object3D()
    this.batches.forEach((b) => (b.size = 0))
    const present = (id: string, t: number, flow: number, chosen: boolean) => {
      const points = this.routes.get(id)
      if (!points) return
      const total = points.reduce((d, p, i) => (i ? d + dist(p, points[i - 1]) : 0), 0)
      const margin = Math.min(0.39, 1.79 / total)
      const at = margin + t * (1 - 2 * margin),
        a = sample(points, at - 0.009),
        b = sample(points, at + 0.009),
        p = sample(points, at)
      dummy.position.set(p.x, railHeight + 0.077, p.y)
      dummy.rotation.y = Math.atan2(b.x - a.x, b.y - a.y)
      dummy.scale.setScalar((this.plan.roads.length > 26 ? 0.412 : 0.656) * (chosen ? 1.109 : 1))
      dummy.updateMatrix()
      const batch = this.batches[flow]
      for (const mesh of batch.matrices) mesh.setMatrixAt(batch.size, dummy.matrix)
      batch.size++
    }
    const motion = view.motion
    if (motion && motion.index < motion.route.length - 1)
      present(motion.route[motion.index] + '>' + motion.route[motion.index + 1], motion.t, 4, true)
    if (view.traffic)
      for (const d of view.traffic.dots)
        present(
          d.edge,
          d.t,
          Math.max(0, ['#ff9428', '#00e4cb', '#c291ff', '#ff638c'].indexOf(d.color)),
          d.chosen,
        )
    for (const b of this.batches)
      for (const mesh of b.matrices) {
        mesh.count = b.size
        mesh.instanceMatrix.needsUpdate = true
      }
    return this.batches.reduce((sum, b) => sum + b.size, 0)
  }
  dispose() {
    this.destroyed = true
    this.water?.dispose()
    for (const b of this.batches) for (const m of b.matrices) m.dispose()
    this.material.dispose()
  }
}
