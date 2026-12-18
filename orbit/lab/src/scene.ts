import type { Traffic } from './lab/index'
import { paint } from './lab/overlay'
import { Finish } from './finish'
import * as T from 'three'
import { building } from './buildings'
import { island } from './island'
import { Plan, Point, sample, dist } from './layout'
import { Kind, Project, keyOf } from './model'
import { Kit, XYZ } from './sculpt'
export type Motion = { route: string[]; index: number; t: number }
export type ViewState = { selected: string; focus: string; motion?: Motion; traffic?: Traffic }
export type CameraAction = 'zoomIn' | 'zoomOut' | 'fit'
const heights: Record<Kind, number> = {
  web: 3.24,
  api: 4.16,
  db: 2.76,
  cache: 2.29,
  worker: 3.48,
  external: 3.22,
  queue: 2.752,
}
function dispose(root: T.Object3D) {
  root.traverse((o) => {
    if (o instanceof T.Mesh && !o.userData.shared) {
      o.geometry.dispose()
      if (!o.material.vertexColors) {
        o.material.map?.dispose()
        o.material.dispose()
      }
    }
  })
}
function ribbon(path: Point[], width: number, height: number, color: string, active = false) {
  const pos: number[] = [],
    idx: number[] = []
  path.forEach((p, i) => {
    const a = path[i - 1] ?? p,
      b = path[i + 1] ?? p,
      l = dist(a, b) || 1
    for (const s of [-1, 1])
      pos.push(p.x + (s * width * (b.y - a.y)) / l, height, p.y - (s * width * (b.x - a.x)) / l)
    const j = i * 2
    if (i) idx.push(j - 2, j - 1, j, j, j - 1, j + 1)
  })
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  const m = new T.Mesh(
    g,
    active
      ? new T.MeshBasicMaterial({ color, side: T.DoubleSide })
      : new T.MeshStandardMaterial({ color, side: T.DoubleSide, roughness: 1 }),
  )
  m.receiveShadow = true
  return m
}
function streets(plan: Plan) {
  const root = new T.Group(),
    active = new Map<string, T.Mesh>()
  const k = new Kit()
  for (const [i, e] of plan.roads.entries()) {
    const path = e.path,
      h = 0.021 + i * 0.00014
    const band = ribbon(path, 0.304, 0.048, '#008d87', true)
    band.visible = false
    active.set(keyOf(e), band)
    root.add(ribbon(path, 0.368, 0.016, '#e4d5c4'), ribbon(path, 0.302, h, '#78777a'), band)
    const count = Math.max(
      1,
      Math.round(path.reduce((n, p, i) => (i ? n + dist(p, path[i - 1]) : 0), 0) / 7),
    )
    for (let j = 0; j < count; j++) {
      const t = (j + 1) / (count + 1),
        center = sample(path, t),
        a = sample(path, t - 0.015),
        b = sample(path, t + 0.015),
        l = dist(a, b) || 1
      const f = (x: number, z: number): XYZ => [
        center.x + (x * (b.x - a.x) + z * (a.y - b.y)) / l,
        0.066,
        center.y + (x * (b.y - a.y) + z * (b.x - a.x)) / l,
      ]
      const c = '!#fffdf2'
      k.beam(c, f(-0.234, 0), f(0.196, 0), 0.068)
      for (const s of [-1, 1]) k.beam(c, f(0.03, 0.155 * s), f(0.223, 0), 0.071)
    }
  }
  root.add(k.finish())
  return { root, active }
}
function disk(r: number, inside: number, color: string) {
  const mesh = new T.Mesh(
    new T.RingGeometry(inside, r, 96),
    new T.MeshBasicMaterial({ color, side: T.DoubleSide }),
  )
  mesh.rotation.x = -Math.PI / 2
  return mesh
}
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
export class Village {
  finish = new Finish()
  scene = new T.Scene()
  camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 800)
  renderer: T.WebGLRenderer
  light = new T.DirectionalLight(0xffe2ae, 3.16)
  ring = disk(2.46, 2.356, '#6bffdf')
  parcel = new T.Group()
  sunTarget = new T.Object3D()
  world = new T.Group()
  models: T.Group[] = []
  yaw = 0
  pitch = 0.542
  scale = 1
  panX = 0
  panY = 0
  width = 0
  height = 0
  unit = 1
  plan!: Plan
  p!: Project
  bands = new Map<string, T.Mesh>()
  view: ViewState = { selected: '', focus: '' }
  labels = new Map<string, HTMLButtonElement>()
  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', {
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    })
    if (!gl) throw new Error('WebGL 2')
    const r = (this.renderer = new T.WebGLRenderer({ canvas, context: gl, antialias: true }))
    r.setPixelRatio(Math.min(Math.max(devicePixelRatio, 1.32), 1.65))
    r.shadowMap.enabled = true
    r.shadowMap.type = T.PCFSoftShadowMap
    r.shadowMap.autoUpdate = false
    const light = this.light
    light.castShadow = true
    light.shadow.mapSize.setScalar(Math.min(2048, r.capabilities.maxTextureSize))
    light.shadow.normalBias = 0.024
    light.shadow.bias = -0.00024
    light.shadow.radius = 2
    light.target = this.sunTarget
    const sky = new T.HemisphereLight(0xe7efff, 0xffd5bb, 1.54)
    const rim = new T.DirectionalLight(0xffede6, 0.936)
    rim.position.set(3, 6, 7)
    this.scene.add(light, sky, rim, this.sunTarget, this.world, this.ring, this.parcel)
    for (const [i, c] of ['#fff9dd', '#ff8b1e'].entries()) {
      const m = new T.Mesh(
        new T.SphereGeometry(i ? 0.142 : 0.21, 24, 16),
        new T.MeshBasicMaterial({ color: c, depthTest: false, depthWrite: false }),
      )
      m.renderOrder = 10 + i
      this.parcel.add(m)
    }
    this.parcel.visible = false
  }
  private inspectId = ''
  setProject(p: Project, plan: Plan, inspectId: string) {
    const switched = this.inspectId !== inspectId
    this.inspectId = inspectId
    const reset = !this.plan || this.plan.rx !== plan.rx || this.plan.ry !== plan.ry
    this.p = p
    this.plan = plan
    this.models.forEach((m) => m.removeFromParent())
    dispose(this.world)
    this.world.clear()
    this.models = []
    const { rx, ry, places } = plan
    const s = streets(plan)
    this.bands = s.active
    this.world.add(island(plan), s.root)
    for (const n of p.nodes) {
      const { x, y } = places.get(n.id)!,
        m = building(n.type)
      m.traverse((obj) => {
        obj.userData.shared = true
        obj.userData.id = n.id
      })
      m.position.set(x, 0.04, y)
      m.rotation.y = {
        web: 0.512,
        api: -0.027,
        queue: -0.376,
        worker: -0.478,
        external: 0.312,
        db: 0,
        cache: 0,
      }[n.type]
      m.scale.setScalar(n.type === 'api' ? 1.065 : 1)
      m.traverse((child) => {
        if (child instanceof T.Sprite) child.raycast = () => {}
      })
      this.models.push(m)
      this.world.add(m)
    }
    const d = Math.max(rx, ry) * 1.29
    this.light.position.set(-d * 1.67, d * 1.78, -d * 1.32)
    Object.assign(this.light.shadow.camera, { left: -d, right: d, top: d, bottom: -d, far: d * 6 })
    this.light.shadow.camera.updateProjectionMatrix()
    this.renderer.shadowMap.needsUpdate = true
    this.labels = new Map(
      Array.from(this.canvas.parentElement!.querySelectorAll<HTMLButtonElement>('[data-pin]')).map(
        (el) => [el.dataset.pin!, el],
      ),
    )
    if (reset || switched) this.fit()
    this.draw()
  }
  resize() {
    this.width = this.canvas.clientWidth
    this.height = this.canvas.clientHeight
    this.renderer.setSize(this.width, this.height, false)
    this.draw()
  }
  fit() {
    this.panX = this.panY = this.yaw = 0
    const lots = [...this.plan.places.values()]
    this.pitch = lots.some((a) =>
      lots.some((b) => a !== b && Math.abs(a.x - b.x) < 1.6 && Math.abs(a.y - b.y) < 11),
    )
      ? 0.679
      : 0.542
    this.scale = 1
  }
  command(action: CameraAction) {
    if (action === 'fit') this.fit()
    else this.zoom(action === 'zoomIn' ? 1.21 : 1 / 1.21)
    this.draw()
  }
  zoom(factor: number, x = 0, y = 0) {
    const next = clamp(this.scale * factor, 0.35, 8)
    this.panX = x + ((this.panX - x) * next) / this.scale
    this.panY = y + ((this.panY - y) * next) / this.scale
    this.scale = next
  }
  drag(dx: number, dy: number, pan: boolean) {
    if (pan) {
      this.panX += dx
      this.panY += dy
    } else {
      this.yaw -= dx * 0.006
      this.pitch = clamp(this.pitch + dy * 0.004, 0.375, 1.275)
    }
    this.draw()
  }
  pick(x: number, y: number) {
    const ray = new T.Raycaster()
    ray.setFromCamera(new T.Vector2((2 * x) / this.width - 1, 1 - (2 * y) / this.height), this.camera)
    return ray.intersectObjects(this.models, true)[0]?.object.userData.id as string | undefined
  }
  project(v: T.Vector3) {
    const a = v.clone().project(this.camera)
    return { x: ((a.x + 1) * this.width) / 2, y: ((1 - a.y) * this.height) / 2 }
  }
  refreshTraffic() {
    const traffic = this.view.traffic
    if (!traffic || !this.width || !this.height || !this.plan) return
    const canvas = this.canvas.parentElement!.querySelector<HTMLCanvasElement>('.traffic')
    if (canvas)
      paint(canvas, this.width, this.height, this.unit, this.plan, traffic, (p) =>
        this.project(new T.Vector3(p.x, 0.23, p.y)),
      )
  }
  draw(overlayOnly = false) {
    if (!this.plan || !this.width || !this.height) return
    const {
      width: w,
      height: h,
      camera: c,
      plan: { rx, ry, places },
      view: { selected, motion, focus },
    } = this
    const spanX = Math.hypot(rx * Math.cos(this.yaw), ry * Math.sin(this.yaw))
    const spanY = Math.hypot(ry * Math.cos(this.yaw), rx * Math.sin(this.yaw)) * Math.sin(this.pitch)
    const safe = this.view.traffic ? 12 : h > 810 ? 94 : 82
    const labelHeight = h > 820 ? 58 : 48
    const available = (h - safe) * 0.512
    const ceiling = Math.max(
      1,
      ...this.p.nodes.map((n) => {
        const { x, y } = places.get(n.id)!
        const depth = (x * Math.sin(this.yaw) + y * Math.cos(this.yaw)) * Math.sin(this.pitch)
        return heights[n.type] * Math.cos(this.pitch) - depth
      }),
    )
    const px = (this.unit =
      this.scale *
      Math.min(
        w / (spanX * 2.085),
        (h - safe - 34) / (spanY * 2 + 1.47),
        Math.max(60, available - labelHeight) / ceiling,
        Math.min(w * 0.143, h * 0.113),
      ))
    c.left = (-w / 2 - this.panX) / px
    c.right = c.left + w / px
    c.top = ((h - safe) * 0.512 + this.panY + px * 0.566) / px
    c.bottom = c.top - h / px
    c.position
      .set(
        Math.sin(this.yaw) * Math.cos(this.pitch),
        Math.sin(this.pitch),
        Math.cos(this.yaw) * Math.cos(this.pitch),
      )
      .multiplyScalar(200)
    c.lookAt(0, 0, 0)
    c.updateProjectionMatrix()
    c.updateMatrixWorld()
    const sel = places.get(selected)
    this.ring.visible = !!sel
    if (sel) {
      this.ring.position.set(sel.x, 0.085, sel.y)
      const type = this.p.nodes.find((n) => n.id === selected)?.type
      this.ring.scale.setScalar(
        type === 'db' || type === 'cache' ? 0.721 : type === 'api' || type === 'queue' ? 1.109 : 0.891,
      )
    }
    let current = focus
    this.parcel.visible = false
    if (motion && motion.index < motion.route.length - 1) {
      current = motion.route[motion.index] + '>' + motion.route[motion.index + 1]
      const road = this.plan.roads.find((e) => keyOf(e) === current)
      if (road) {
        const q = sample(road.path, motion.t)
        this.parcel.visible = true
        this.parcel.position.set(q.x, 0.257, q.y)
        this.parcel.scale.setScalar(Math.max(0.9, 10 / px))
      }
    }
    this.positionLabels(px)
    for (const [id, band] of this.bands) band.visible = id === current
    this.refreshTraffic()
    if (!overlayOnly) this.finish.draw(this.renderer, this.scene, c, px)
  }
  positionLabels(px: number) {
    type Rect = { x: number; y: number; w: number; h: number }
    const dot = this.parcel.visible ? this.project(this.parcel.position) : null
    const radius = this.parcel.scale.x * px * 0.21
    const busy: Rect[] = []
    const priority =
      this.view.traffic?.failure?.node ||
      this.view.motion?.route[this.view.motion.index] ||
      this.view.selected
    const sorted = [...this.p.nodes].sort(
      (a, b) => Number(b.id === priority) - Number(a.id === priority),
    )
    const facades = sorted.map((n) => {
      const { x, y } = this.plan.places.get(n.id)!
      const foot = this.project(new T.Vector3(x, 0.17, y))
      const a = this.project(new T.Vector3(x, heights[n.type] * 0.69, y))
      return {
        id: n.id,
        x: a.x - 1.26 * px,
        y: a.y - 0.25 * px,
        w: 2.52 * px,
        h: foot.y - a.y + 0.669 * px,
      }
    })
    const overlaps = (r: Rect, b: Rect) =>
      r.x < b.x + b.w + 4 && r.x + r.w + 4 > b.x && r.y < b.y + b.h + 9 && r.y + r.h + 9 > b.y
    const measured = sorted.map((n) => {
      const el = this.labels.get(n.id)
      if (!el) return
      const { x, y } = this.plan.places.get(n.id)!
      const p = this.project(new T.Vector3(x, heights[n.type], y))
      return { n, el, p, w: el.offsetWidth, h: el.offsetHeight }
    })
    for (const info of measured) {
      if (!info) continue
      const { n, el, p, w, h } = info
      const left = clamp(p.x - w / 2, 8, this.width - w - 8)
      const limit = this.view.traffic ? 10 : left < 197 || left + w > this.width - 125 ? 69 : 9
      const top = p.y - Math.min(34, px * 0.56) - 7 - h
      const r = { x: left, y: Math.max(limit, top), w, h }
      const blockers = [...busy, ...facades.filter((b) => b.id !== n.id)]
      const ceiling = Math.max(limit, top - Math.min(px * 1.65, 82))
      let shifted = false
      for (let i = 0; i < 4; i++) {
        const obstacle = blockers.find((b) => overlaps(r, b))
        if (!obstacle) break
        r.y = obstacle.y - r.h - 12
        shifted = true
      }
      if (shifted && r.y < ceiling && priority === n.id) r.y = Math.max(limit, top)
      const hidden =
        p.x < 0 ||
        p.x > this.width ||
        p.y > this.height + 26 ||
        (top < limit - 43 && this.scale > 1.1) ||
        r.y < ceiling ||
        busy.some((b) => overlaps(r, b))
      el.style.visibility = hidden ? 'hidden' : 'visible'
      if (!hidden) busy.push(r)
      el.style.transform = 'translate(' + Math.round(r.x) + 'px,' + Math.round(r.y) + 'px)'
      const lead = Math.max(0, top - r.y)
      el.style.setProperty('--lead', lead + 'px')
      // Fade only where the travelling disc intersects a label or its tail.
      // Keep the layout and hit targets stable while the view rotates.
      let alpha = 1
      if (dot && !hidden) {
        const boxGap = Math.hypot(dot.x - clamp(dot.x, r.x, r.x + w), dot.y - clamp(dot.y, r.y, r.y + h))
        const tailGap = Math.hypot(
          dot.x - clamp(dot.x, r.x + w / 2 - 6, r.x + w / 2 + 6),
          dot.y - clamp(dot.y, r.y + h, r.y + h + lead + 15),
        )
        alpha = clamp(0.12 + (Math.min(boxGap, tailGap) - radius) / 14, 0.12, 1)
      }
      el.style.opacity = alpha === 1 ? '' : String(alpha)
    }
  }
  destroy() {
    this.models.forEach((m) => m.removeFromParent())
    dispose(this.scene)
    this.light.shadow.dispose()
    this.finish.dispose()
    this.renderer.dispose()
  }
}
