import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
export type XYZ = [number, number, number]
export const pi = Math.PI,
  tau = pi * 2
export function random(seed: number) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}
const unitBox = new T.BoxGeometry(),
  stone = new T.DodecahedronGeometry(1),
  ball = new T.IcosahedronGeometry(1, 1)
const basic = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })
const matte = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, side: T.DoubleSide })
const cylinders = new Map<string, T.BufferGeometry>()
const geoCache = new Map<T.BufferGeometry, T.BufferGeometry>()
function raw(g: T.BufferGeometry) {
  if (!g.index) return g
  let clone = geoCache.get(g)
  if (!clone) {
    clone = g.toNonIndexed()
    geoCache.set(g, clone)
  }
  return clone
}
class Vertices {
  p: number[] = []
  n: number[] = []
  c: number[] = []
  flush() {
    const g = new T.BufferGeometry()
    for (const [key, data] of [
      ['position', this.p],
      ['normal', this.n],
      ['color', this.c],
    ] as const)
      g.setAttribute(key, new T.Float32BufferAttribute(data, 3))
    return g
  }
}
const v = new T.Vector3(),
  n = new T.Vector3(),
  normal = new T.Matrix3(),
  q = new T.Quaternion(),
  matrix = new T.Matrix4(),
  tint = new T.Color()
export class Kit {
  points: XYZ[] = []
  solid = new Vertices()
  lit = new Vertices()
  constructor(public rand = random(85)) {}
  // A single vertex-color draw per material, even for the window trim and foliage.
  add(
    geom: T.BufferGeometry,
    c: string,
    x: number,
    y: number,
    z: number,
    w = 1,
    h = 1,
    d = 1,
    r: XYZ | T.Quaternion = [0, 0, 0],
    shade = 1,
  ) {
    const g = raw(geom),
      a = g.attributes.position,
      b = g.attributes.normal
    const glow = c.startsWith('!'),
      dst = glow ? this.lit : this.solid
    tint.set(glow ? c.slice(1) : c).multiplyScalar(shade)
    matrix.compose(
      v.set(x, y, z),
      r instanceof T.Quaternion ? r : q.setFromEuler(new T.Euler(...r, 'YXZ')),
      n.set(w, h, d),
    )
    normal.getNormalMatrix(matrix)
    for (let i = 0; i < a.count; i++) {
      v.fromBufferAttribute(a, i)
      const ao = glow ? 1 : 1 + Math.min(0, v.y) * 0.26
      v.applyMatrix4(matrix)
      n.fromBufferAttribute(b, i).applyNormalMatrix(normal)
      dst.p.push(v.x, v.y, v.z)
      dst.n.push(n.x, n.y, n.z)
      dst.c.push(tint.r * ao, tint.g * ao, tint.b * ao)
    }
  }
  box(
    c: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    r?: XYZ | T.Quaternion,
    shade?: number,
  ) {
    this.add(unitBox, c, x, y, z, w, h, d, r, shade)
  }
  round(
    c: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    rad = 0.04,
    r?: XYZ | T.Quaternion,
  ) {
    this.add(new RoundedBoxGeometry(w, h, d, 1, rad), c, x, y, z, 1, 1, 1, r)
  }
  cylinder(
    c: string,
    x: number,
    y: number,
    z: number,
    rt: number,
    rb: number,
    h: number,
    segments = 16,
    r?: XYZ | T.Quaternion,
  ) {
    const k = rt / rb + ':' + segments
    if (!cylinders.has(k)) cylinders.set(k, new T.CylinderGeometry(rt / rb, 1, 1, segments))
    this.add(cylinders.get(k)!, c, x, y, z, rb, h, rb, r)
  }
  blob(c: string, x: number, y: number, z: number, w: number, h = w, d = w, shade = 1, smooth = false) {
    this.add(
      smooth ? ball : stone,
      c,
      x,
      y,
      z,
      w,
      h,
      d,
      [this.rand() * 0.5, this.rand() * tau, this.rand() * 0.5],
      shade,
    )
  }
  beam(c: string, a: XYZ, b: XYZ, s: number, depth = s) {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      dz = b[2] - a[2]
    q.setFromUnitVectors(n.set(0, 1, 0), v.set(dx, dy, dz).normalize())
    this.add(
      unitBox,
      c,
      a[0] + dx / 2,
      a[1] + dy / 2,
      a[2] + dz / 2,
      s,
      Math.hypot(dx, dy, dz),
      depth,
      q,
    )
  }
  triangle(c: string, a: XYZ, b: XYZ, d: XYZ, f = 1) {
    const dst = c.startsWith('!') ? this.lit : this.solid
    tint.set(c.replace('!', '')).multiplyScalar(f)
    n.set(b[0] - a[0], b[1] - a[1], b[2] - a[2])
      .cross(v.set(d[0] - a[0], d[1] - a[1], d[2] - a[2]))
      .normalize()
    for (const p of [a, b, d]) {
      dst.p.push(...p)
      dst.n.push(n.x, n.y, n.z)
      dst.c.push(tint.r, tint.g, tint.b)
    }
  }
  quad(c: string, a: XYZ, b: XYZ, d: XYZ, e: XYZ, f = 1) {
    this.triangle(c, a, b, d, f)
    this.triangle(c, d, e, a, f)
  }
  finish() {
    const group = new T.Group()
    if (this.solid.p.length) {
      const m = new T.Mesh(this.solid.flush(), matte)
      m.castShadow = m.receiveShadow = true
      group.add(m)
    }
    if (this.lit.p.length) group.add(new T.Mesh(this.lit.flush(), basic))
    if (this.points.length) {
      const material = new T.SpriteMaterial({
        color: 0xff9b32,
        map: halo(),
        depthWrite: false,
        transparent: true,
        blending: T.AdditiveBlending,
      })
      for (const p of this.points) {
        const light = new T.Sprite(material)
        light.position.set(...p)
        light.scale.setScalar(0.908)
        light.renderOrder = 3
        group.add(light)
      }
    }
    return group
  }
}

let glowTexture: T.CanvasTexture
function halo() {
  if (glowTexture) return glowTexture
  const c = document.createElement('canvas')
  c.width = c.height = 96
  const ctx = c.getContext('2d')!
  const g = ctx.createRadialGradient(48, 48, 0, 48, 48, 48)
  g.addColorStop(0, '#ffffff')
  g.addColorStop(0.11, '#ffffffbd')
  g.addColorStop(0.275, '#ffffff61')
  g.addColorStop(0.57, '#ffffff19')
  g.addColorStop(1, '#ffffff00')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 96, 96)
  glowTexture = new T.CanvasTexture(c)
  return glowTexture
}
