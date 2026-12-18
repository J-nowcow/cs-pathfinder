import * as T from 'three'
import {
  Yard,
  HVAC,
  station,
  database,
  deck,
  teal,
  slab,
  steel,
  navy,
  ivory,
  snow,
  dark,
  red,
  yellow,
} from './buildings'
import { pi, tau, random, type XYZ } from '../sculpt'
import type { Kind } from '../model'

export const pierHeight = 1.041
export const height: Record<Kind, number> = {
  web: 2.78,
  api: 3.19,
  db: 3.43,
  queue: 3.12,
  worker: 4.28,
  external: 3.4,
  cache: 2.91,
}
const H = pierHeight

function base(m: Yard, w: number, d: number, compact: boolean) {
  const a = w / 2,
    b = d / 2
  if (compact) m.box(slab, 0, H - 0.147, 0, w, 0.29, d)
  else {
    m.round(steel, 0, H - 0.23, 0, w - 0.082, 0.26, d - 0.082, 0.084)
    m.round(dark, 0, H - 0.111, 0, w, 0.082, d, 0.039)
    m.round('#d4d7d9', 0, H - 0.055, 0, w, 0.111, d, 0.049)
    for (let j = 0; j < 7; j++)
      m.box('#9da8af', 0, H + 0.003, (j - 3) * d * 0.135, w - 0.072, 0.006, 0.009)
    for (let j = 0; j < 9; j++)
      m.box('#a6adb4', (j - 4) * w * 0.107, H + 0.003, 0, 0.012, 0.006, d - 0.061)
  }
  for (const s of [-1, 1]) {
    for (const z of [-b + 0.258, b - 0.258]) {
      const x = s * (a - 0.263)
      m.cylinder(dark, x, 0.414, z, 0.125, 0.168, 1.097, 9)
      m.cylinder(steel, x, 0.712, z, 0.217, 0.141, 0.225, 9)
      if (!compact) {
        m.cylinder(steel, x, 0.123, z, 0.201, 0.203, 0.072, 9)
        m.beam(steel, [x, 0.137, z], [x, 0.862, 0], 0.091)
        m.beam(dark, [x, 0.17, z], [0, 0.847, z], 0.08)
      }
    }
    if (compact) continue
    m.cylinder(dark, 0, 0.417, s * (b - 0.25), 0.166, 0.2, 1.072, 10)
    m.cylinder(dark, s * (a - 0.25), 0.417, 0, 0.151, 0.183, 1.03, 10)
    for (const t of [-1, 1]) {
      const x = (a - 0.054) * s,
        z = (b - 0.054) * t
      m.rail(
        [
          [s * 0.56, H, z],
          [x, H, z],
          [x, H, t * 0.6],
        ],
        0.204,
      )
      m.cylinder(yellow, x, H + 0.084, z, 0.037, 0.051, 0.215, 8)
      m.cylinder(navy, x, H + 0.101, z, 0.043, 0.045, 0.062, 8)
    }
    m.lamp(s * (a - 0.136), s * (b - 0.142), 0.71, H)
  }
}
function depot(
  m: Yard,
  x: number,
  z: number,
  w: number,
  d: number,
  h: number,
  color: string,
  compact: boolean,
) {
  const front = z + d / 2,
    roof = H + h
  m.box(ivory, x, H + h * 0.5, z, w, h, d)
  m.box('#2a5565', x, H + h * 0.442, z, w + 0.024, h * 0.62, d + 0.03)
  m.box(slab, x, H + 0.082, z, w + 0.03, 0.164, d + 0.04)
  m.box(color, x, roof - 0.208, z, w + 0.061, 0.15, d + 0.058)
  m.box(snow, x, roof - 0.032, z, w + 0.07, 0.145, d + 0.07)
  m.box('#97a7b2', x, roof + 0.04, z, w - 0.163, 0.071, d - 0.16)
  if (compact) return
  for (let i = 0; i <= 8; i++) {
    const X = x - w * 0.448 + i * w * 0.112
    m.box(navy, X, H + h * 0.46, front + 0.023, 0.024, h * 0.653, 0.036)
    if (i % 3 === 1) m.box('!#ffeba2', X + 0.087, H + 0.627, front + 0.046, 0.112, 0.021, 0.014)
  }
  for (const s of [-1, 1]) {
    m.box(snow, x + s * (w / 2 - 0.065), H + h * 0.5, front + 0.02, 0.132, h, 0.131)
    m.box(snow, x + s * (w / 2 - 0.065), H + h * 0.5, z - d / 2, 0.132, h, 0.131)
  }
  for (let i = 0; i < 3; i++) {
    const X = x - w / 2 - 0.187,
      Z = z + (i - 1) * 0.186
    m.bend(
      '#7d909b',
      [
        [X, H, Z],
        [X, roof - 0.59, Z],
        [X + 0.048, roof - 0.447, Z],
        [X + 0.29, roof - 0.412, Z],
      ],
      0.069,
    )
    m.cylinder(slab, X, H + 0.134, Z, 0.08, 0.08, 0.064, 8)
  }
  m.box(color, x, roof - 0.32, front + 0.145, w * 0.72, 0.083, 0.391, [0.167, 0, 0])
  m.box('!#fffadc', x, roof - 0.394, front + 0.311, w * 0.66, 0.021, 0.032)
  m.hazard(x, front + 0.241, Math.min(1.14, w * 0.54), 0, H + 0.012)
}
function mast(m: Yard, x: number, z: number, compact: boolean) {
  const point = (i: number, j: number): XYZ => {
    const radius = 0.327 - (0.247 * i) / 6
    return [x + Math.cos((j * tau) / 3) * radius, H + i * 0.532, z + Math.sin((j * tau) / 3) * radius]
  }
  for (let i = 0; i < 6; i++) {
    const c = i % 2 ? '#fdfcfa' : '#ec4224'
    for (let j = 0; j < 3; j++) {
      m.beam(c, point(i, j), point(i + 1, j), 0.052)
      m.beam(c, point(i, j), point(i, j + 1), 0.047)
      m.beam(c, point(i, j), point(i + 1, j + 1), 0.028)
      if (!compact) m.beam(c, point(i, j + 1), point(i + 1, j), 0.026)
    }
  }
  m.cylinder(steel, x, H + 3.32, z, 0.014, 0.026, 0.56, 8)
  for (let i = 0; i < 4; i++) {
    const a = (i * pi) / 2
    m.box(
      i % 2 ? snow : slab,
      x + Math.sin(a) * 0.142,
      H + 2.91,
      z + Math.cos(a) * 0.142,
      0.113,
      0.435,
      0.075,
      [0, a, 0],
    )
  }
  m.cylinder('!#ff4a31', x, H + 3.63, z, 0.052, 0.044, 0.101, 8)
  m.points.push([x, H + 3.681, z])
}
function dish(m: Yard, x: number, y: number, z: number, r: number, a: number) {
  const tilt = 1.03
  m.box(steel, x, y + 0.05, z, r * 1.21, 0.099, r * 0.93)
  m.pipe(dark, [x, y, z], [x, y + r * 0.992, z], r * 0.098)
  const q = new T.Quaternion().setFromEuler(new T.Euler(-tilt, a, 0, 'YXZ'))
  const coords = (X: number, Y: number, Z: number): XYZ => {
    const p = new T.Vector3(X, Y, Z).applyQuaternion(q)
    return [x + p.x, y + r * 0.94 + p.y, z + p.z]
  }
  for (let j = 0; j < 20; j++) {
    const p = (k: number, scale: number) =>
      coords(
        r * Math.cos((k * tau) / 20) * scale,
        r * Math.sin((k * tau) / 20) * scale,
        r * 0.26 * scale * scale,
      )
    m.triangle(snow, coords(0, 0, 0), p(j, 0.4), p(j + 1, 0.4))
    m.quad(ivory, p(j, 0.4), p(j, 1), p(j + 1, 1), p(j + 1, 0.4))
    m.pipe(slab, p(j, 1), p(j + 1, 1), 0.014, 5)
    if (j % 5 === 0) m.pipe(steel, p(j, 0.9), coords(0, 0, r * 0.89), 0.008, 5)
  }
  m.pipe(navy, coords(0, 0, r * 0.77), coords(0, 0, r * 0.978), 0.035)
}
function freight(m: Yard, compact: boolean) {
  depot(m, -0.62, -1.135, 2.91, 1.043, 0.97, teal, compact)
  for (const x of [-1.36, -0.359]) HVAC(m, x, -1.14, 0.48, 0.212, H + 1.04)
  m.box(dark, -1.21, H + 0.429, -0.58, 1.24, 0.857, 0.044)
  for (let j = 0; j < 9; j++) m.box('#00897d', -1.21, H + 0.049 + j * 0.092, -0.55, 1.172, 0.078, 0.045)
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) {
      if (i === 2 && j === 2) continue
      const x = (i - 1) * 1.289,
        z = 0.062 + j * 0.655,
        c = (i + j) % 2 ? teal : red
      m.box(c, x, H + 0.254, z, 1.162, 0.487, 0.563)
      m.box(dark, x, H + 0.058, z, 1.166, 0.05, 0.565)
      if (compact) continue
      for (let v = 0; v < 12; v++) {
        const X = x - 0.53 + v * 0.096
        m.box(c, X, H + 0.287, z + 0.284, 0.036, 0.371, 0.02, undefined, 0.56)
        m.box(c, X, H + 0.493, z, 0.039, 0.019, 0.516, undefined, 0.88)
      }
      for (const s of [-1, 1]) {
        m.box(dark, x + 0.586, H + 0.261, z + s * 0.166, 0.014, 0.393, 0.032)
        m.box(snow, x + 0.59, H + 0.31, z + s * 0.164, 0.019, 0.089, 0.026)
      }
    }
  // Twin girders, trolley, hoist rope and rolling bogies.
  const gold = '#ffb318'
  const u = H + 1.78
  for (const x of [0.43, 1.91]) {
    for (const z of [-1.32, 1.56]) {
      m.box(navy, x, H + 0.119, z, 0.248, 0.188, 0.347)
      m.box(gold, x, H + 0.893, z, 0.094, 1.66, 0.128)
      m.beam(gold, [x, H + 0.49, z], [x, u - 0.13, z * 0.69], 0.057)
      if (!compact)
        for (const s of [-1, 1])
          m.cylinder(dark, x + 0.118, H + 0.077, z + s * 0.115, 0.084, 0.084, 0.047, 8, [0, 0, pi / 2])
    }
    m.box(gold, x, u, 0.117, 0.123, 0.131, 3.246)
    m.box(snow, x, u + 0.087, 0.117, 0.063, 0.032, 3.23)
  }
  for (const z of [-1.29, 1.53, 0.041, 0.424]) {
    m.box(gold, 1.17, u + 0.144, z, 1.67, 0.141, 0.106)
    m.box(yellow, 1.17, u + 0.329, z, 1.67, 0.033, 0.034)
    if (!compact)
      for (let i = 0; i < 6; i++) m.box(gold, 0.423 + i * 0.295, u + 0.221, z, 0.023, 0.224, 0.024)
  }
  m.box(dark, 1.296, u + 0.174, 0.223, 0.431, 0.233, 0.39)
  for (const x of [1.01, 1.553]) m.box(navy, x, u - 0.345, 0.22, 0.02, 0.683, 0.02)
  m.box(gold, 1.281, u - 0.682, 0.22, 0.802, 0.086, 0.211)
}
const cache = new Map<string, T.Group>()
export function pier(kind: Kind, compact: boolean) {
  const key = kind + Number(compact)
  let master = cache.get(key)
  if (!master) {
    master = new T.Group()
    const k = new Yard(random(736))
    if (!compact && (kind === 'web' || kind === 'api' || kind === 'db')) {
      const g = kind === 'db' ? database() : station(kind === 'web', kind === 'web')
      const scale = kind === 'db' ? 0.479 : kind === 'web' ? 0.528 : 0.689
      g.position.set(0, 0, 0)
      g.rotation.set(0, 0, 0)
      g.scale.set(scale, H / deck, scale)
      master.add(g)
      if (kind === 'api') {
        for (let i = 0; i < 2; i++) {
          const x = 1.71,
            z = -0.455 + i * 0.681
          k.cylinder(steel, x, H + 0.69, z, 0.279, 0.279, 1.37, 20)
          for (const y of [0.077, 0.69, 1.25]) k.cylinder(slab, x, H + y, z, 0.288, 0.288, 0.041, 20)
          k.cylinder(ivory, x, H + 1.421, z, 0.062, 0.287, 0.122, 20)
          k.cylinder(navy, x, H + 1.54, z, 0.052, 0.058, 0.126, 10)
        }
        k.box(red, 0.127, H + 0.858, 0.925, 0.83, 0.134, 0.086)
      }
    } else {
      base(k, kind === 'queue' ? 4.89 : 4.33, kind === 'queue' ? 3.94 : 3.46, compact)
      if (kind === 'queue') freight(k, compact)
      else if (kind === 'worker' || kind === 'external') {
        depot(k, -0.264, 0.04, 2.51, 1.65, 1.14, kind === 'worker' ? red : '#526ab7', compact)
        if (kind === 'worker') mast(k, 1.344, -0.671, compact)
        else {
          k.cylinder('#64819b', 1.322, H + 0.92, -0.119, 0.287, 0.412, 1.84, 14)
          dish(k, 1.322, H + 1.85, -0.119, 0.68, -0.83)
        }
        dish(k, -0.831, H + 1.22, 0.12, 0.384, 0.37)
        if (!compact) dish(k, 0.178, H + 1.22, 0.12, 0.35, 0.327)
      } else if (kind === 'db') {
        for (let j = 0; j < 3; j++) {
          k.cylinder(
            '#14546a',
            0,
            H + 0.343 + j * 0.632,
            0,
            1.31 - j * 0.133,
            1.31 - j * 0.133,
            0.52,
            26,
          )
          k.cylinder(ivory, 0, H + 0.599 + j * 0.632, 0, 1.31 - j * 0.133, 1.457 - j * 0.133, 0.241, 26)
        }
      } else if (kind === 'cache') {
        for (let j = 0; j < 4; j++) {
          k.box(j % 2 ? '#18504f' : '#1a3c47', 0, H + 0.262 + j * 0.398, 0, 2.668, 0.309, 1.78)
          k.box(snow, 0, H + 0.445 + j * 0.398, 0, 2.861, 0.129, 1.89)
          for (let n = 0; n < 6; n++)
            k.box('!#73e57f', -0.945 + n * 0.374, H + 0.252 + j * 0.398, 0.901, 0.211, 0.058, 0.021)
        }
        k.box('#91d844', 0, H + 1.742, 0, 2.72, 0.134, 1.82)
      } else depot(k, 0, 0, 2.93, 1.61, 1.56, kind === 'api' ? teal : red, true)
      if (!compact && kind !== 'queue') {
        k.hedge(-1.77, H, -0.636, 0.466, 1.52)
        k.tree(-1.827, H + 0.31, -0.849, 1.299)
        k.tree(-1.778, H + 0.31, -0.212, 0.833)
      }
    }
    master.add(k.finish())
    cache.set(key, master)
  }
  const g = master.clone()
  g.rotation.y = {
    web: 0.51,
    api: 0.42,
    db: 0,
    queue: 0.526,
    worker: -0.45,
    external: 0.19,
    cache: -0.33,
  }[kind]
  g.traverse((o) => {
    o.userData.shared = true
    if (o instanceof T.Sprite) {
      o.scale.multiplyScalar(0.61)
      o.raycast = () => {}
    }
  })
  return g
}
