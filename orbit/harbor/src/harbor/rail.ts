import * as T from 'three'
import { pi, tau, type XYZ } from '../sculpt'
import {
  Yard,
  locate,
  deck,
  type Moorings,
  snow,
  slab,
  steel,
  navy,
  teal,
  red,
  yellow,
  dark,
} from './buildings'
import { db, type Frame } from './model'
const Y = deck + 0.064
const vector = (x: number, z: number) => new T.Vector3(x, Y, z)
export function capsule(c: string) {
  const m = new Yard()
  m.round(navy, 0, 0.15, 0, 0.54, 0.215, 1.53, 0.094)
  m.round(c, 0, 0.396, 0, 0.664, 0.59, 1.69, 0.18)
  m.round('#0c2e3b', 0, 0.454, 0, 0.689, 0.347, 1.711, 0.15)
  m.round(c, 0, 0.651, -0.023, 0.611, 0.149, 1.439, 0.073)
  m.round('#576d77', 0, 0.731, -0.099, 0.339, 0.027, 0.627, 0.01)
  for (let j = 0; j < 5; j++) m.box(navy, 0, 0.75, -0.271 + 0.074 * j, 0.271, 0.017, 0.029)
  for (const sign of [-1, 1]) {
    m.box('!#f1f8e9', 0.31 * sign, 0.224, 0, 0.011, 0.039, 1.346)
    for (let j = 0; j < 3; j++) m.box(c, sign * 0.325, 0.458, -0.502 + 0.43 * j, 0.015, 0.338, 0.025)
    for (const z of [-0.49, 0.49]) {
      m.cylinder(dark, 0.262 * sign, 0.092, z, 0.085, 0.085, 0.103, 10, [0, 0, pi / 2])
    }
    m.box('!#fffbd1', sign * 0.183, 0.236, 0.802, 0.107, 0.067, 0.032)
    m.box('!#ff4123', sign * 0.19, 0.225, -0.797, 0.091, 0.047, 0.03)
  }
  for (const dir of [-1, 1]) {
    m.round('#122d3c', 0, 0.445, 0.836 * dir, 0.483, 0.304, 0.079, 0.033)
    m.box('#387489', 0, 0.518, 0.877 * dir, 0.381, 0.032, 0.011)
    m.box('!#eafcfa', 0, 0.597, 0.831 * dir, 0.384, 0.018, 0.024)
    m.box(c == teal ? '!#95f7ed' : '!#ffce9c', 0.336 * dir, 0.593, 0, 0.023, 0.025, 1.277)
    m.box('#538595', dir * 0.344, 0.494, 0, 0.012, 0.032, 1.29)
    for (const x of [-0.51, -0.27, 0.27, 0.55])
      m.box('#15303e', 0.349 * dir, 0.462, x, 0.012, 0.272, 0.018)
    m.box('!#fff6bf', 0.168 * dir, 0.242, -0.826, 0.109, 0.067, 0.03)
    m.box('!#fff8db', 0.168 * dir, 0.251, 0.826, 0.11, 0.068, 0.034)
    m.box('!#cefaff', 0.338 * dir, 0.293, 0, 0.019, 0.027, 1.367)
    m.box(c, 0.345 * dir, 0.45, 0.571, 0.012, 0.274, 0.029)
  }
  m.round(c, 0, 0.224, -0.799, 0.526, 0.219, 0.139, 0.058)
  m.round(c, 0, 0.224, 0.799, 0.526, 0.219, 0.139, 0.058)
  for (const dir of [-1, 1])
    for (const side of [-1, 1]) {
      m.round(navy, side * 0.164, 0.245, 0.879 * dir, 0.149, 0.113, 0.015, 0.008)
      m.box('!#fff9bc', side * 0.164, 0.245, 0.89 * dir, 0.102, 0.072, 0.013)
      m.points.push([side * 0.164, 0.245, 0.898 * dir])
    }
  return m.finish()
}

export function course({ pay, settle, tower, band }: Moorings) {
  const join = vector(-3.35, 0.48)
  const paths = [
    new T.CatmullRomCurve3([
      vector(...locate(pay, 0, 1.3)),
      vector(...locate(pay, 0, 2.48)),
      vector(-7.46 - 1.58 * band, -3.22 + 0.077 * band),
      vector(-6.48 - 1.37 * band, -2.05),
      vector(-5.09 - 0.623 * band, -0.64),
      vector(-4.31, 0.29),
      join,
    ]),
    new T.CatmullRomCurve3([
      vector(...locate(settle, 1.82, -1)),
      vector(...locate(settle, 1.82, -2.94)),
      vector(-4.76 - 0.318 * band, 5.51 - 0.072 * band),
      vector(-4.04, 2.27),
      join,
    ]),
    new T.CatmullRomCurve3([
      join,
      vector(-1.98, -0.06),
      vector(0.47 + 0.623 * band, -1.157 + band * 0.108),
      vector(tower[0] - 3.55, tower[1] - 0.07),
    ]),
  ]
  function pose(k: number, v: number, lateral = 0) {
    const path = paths[k]
    v = T.MathUtils.clamp(v, 0, 1)
    const p = path.getPointAt(v),
      dir = path.getTangentAt(v)
    p.x += dir.z * lateral
    p.z -= dir.x * lateral
    return { p, a: Math.atan2(dir.x, dir.z) }
  }
  function point(k: number, v: number, r: number, h = 0): XYZ {
    const { p } = pose(k, v, r)
    return [p.x, p.y + h, p.z]
  }
  function track() {
    const m = new Yard()
    for (const [k, path] of paths.entries()) {
      const n = Math.ceil(path.getLength() * 4)
      const cut = 1.487 / path.getLength()
      for (let i = 0; i < n; i++) {
        const start = k === 2 ? cut : 0
        const t = start + ((1 - cut) * i) / n,
          u = start + ((1 - cut) * (i + 1)) / n
        const strip = (color: string, a: number, b: number, y: number, y2 = y) =>
          m.quad(color, point(k, t, a, y), point(k, t, b, y2), point(k, u, b, y2), point(k, u, a, y))
        strip('#8497a6', -0.65, 0.65, -0.003 * k)
        strip('#aec1ca', -0.032, 0.032, 0.014 + k * 0.002)
        strip('#3cd0cd', -0.016, 0.016, 0.017 + k * 0.002)
        strip(steel, 0.596, -0.596, -0.347)
        for (const sign of [-1, 1]) {
          strip(slab, sign * 0.65, sign * 0.596, 0, -0.347)
          strip(snow, sign * 0.514, sign * 0.648, 0.018 + 0.003 * k)
          strip('#495976', sign * 0.284, sign * 0.312, 0.008 + k * 0.003)
          const away = k === 2 ? t * path.getLength() : (1 - t) * path.getLength()
          if (away < 0.73 || (k === 0 && t < 0.112) || (k === 1 && t < 0.202) || (k === 2 && t > 0.817))
            continue
          // Keep the side gates and diverging second lane clear.
          if ((k === 2 && sign < 0) || (k < 2 && sign === (k ? -1 : 1) && Math.abs(t - stop[k]) < 0.144))
            continue
          strip(snow, sign * 0.594, sign * 0.647, 0.112)
          strip(slab, sign * 0.594, sign * 0.594, 0, 0.112)
          strip(ivoryWall, sign * 0.649, sign * 0.649, 0, 0.112)
          for (const height of [0.195, 0.273]) {
            m.pipe(snow, point(k, t, sign * 0.624, height), point(k, u, sign * 0.624, height), 0.017, 6)
          }
          if (!(i % 2))
            m.pipe(
              i % 6 ? steel : yellow,
              point(k, t, sign * 0.624, 0.09),
              point(k, t, sign * 0.624, 0.272),
              0.022,
              6,
            )
        }
      }
      const props =
        band === 0
          ? k === 0
            ? [0.29, 0.62]
            : k === 1
              ? [0.4, 0.69]
              : [0.44]
          : Array.from(
              { length: Math.max(1, Math.round((path.getLength() - 2.6) / 3.17)) },
              (_, j) =>
                (1.37 +
                  ((j + 0.5) * (path.getLength() - 2.74)) /
                    Math.max(1, Math.round((path.getLength() - 2.6) / 3.17))) /
                path.getLength(),
            )
      for (const v of props) {
        const { p, a } = pose(k, v)
        m.post(p.x, p.z, 0.147)
        m.box(dark, p.x, Y - 0.401, p.z, 1.189, 0.186, 0.348, [0, a, 0])
        for (const sign of [-1, 1])
          m.beam(steel, point(k, v, sign * 0.51, -0.36), point(k, v, 0, -0.873), 0.122)
      }
    }
    m.post(join.x, join.z, 0.242)
    m.cylinder('#8295a5', join.x, Y - 0.191, join.z, 0.777, 0.67, 0.35, 24)
    // Continuous fillets through the fork. Build the road and curb from the same parametric boundary.
    const legs = [0, 2, 1]
    const tip = (k: number) =>
      k === 2 ? 1.487 / paths[k].getLength() : 1 - 1.487 / paths[k].getLength()
    const center = new T.Vector3(join.x, Y, join.z)
    for (let j = 0; j < 3; j++) {
      const k = legs[j],
        next = legs[(j + 1) % 3]
      const edge = (k: number, right: number) =>
        new T.Vector3(...point(k, tip(k), (k === 2 ? -1 : 1) * right * 0.646))
      const opposite = edge(k, -1)
      m.triangle(
        '#8497a6',
        [join.x, Y, join.z],
        [opposite.x, Y, opposite.z],
        point(k, tip(k), (k === 2 ? -1 : 1) * 0.649),
      )
      const a = edge(k, 1),
        b = edge(next, -1),
        tangent = (k: number) => paths[k].getTangentAt(tip(k)).multiplyScalar((k === 2 ? -1 : 1) * 0.671)
      const curve = new T.CubicBezierCurve3(
        a,
        a.clone().add(tangent(k)),
        b.clone().add(tangent(next)),
        b,
      )
      for (let v = 0; v < 20; v++) {
        const P = curve.getPoint(v / 20),
          Q = curve.getPoint((v + 1) / 20)
        const A: XYZ = [P.x, Y, P.z],
          B: XYZ = [Q.x, Y, Q.z]
        m.triangle('#8497a6', A, B, [join.x, Y, join.z])
        m.quad(slab, A, [P.x, Y - 0.34, P.z], [Q.x, Y - 0.34, Q.z], B)
        m.beam(snow, [P.x, Y + 0.047, P.z], [Q.x, Y + 0.047, Q.z], 0.135, 0.129)
        for (const y of [0.195, 0.273]) m.pipe(snow, [P.x, Y + y, P.z], [Q.x, Y + y, Q.z], 0.016, 6)
        if (v % 5 === 0) m.pipe(steel, A, [P.x, Y + 0.274, P.z], 0.021, 6)
      }
      if (k !== 2) {
        const start = pose(k, tip(k)).p,
          end = pose(2, tip(2)).p
        const lane = new T.QuadraticBezierCurve3(start, center, end)
        for (let v = 0; v < 16; v++) {
          const P = lane.getPoint(v / 16),
            Q = lane.getPoint((v + 1) / 16)
          m.beam('#69e1dc', [P.x, Y + 0.023, P.z], [Q.x, Y + 0.023, Q.z], 0.031)
        }
      }
    }
    m.lamp(-3.42, -0.32, 0.902)
    return m.finish()
  }
  const ivoryWall = '#e6ebf0'
  function barrier() {
    const m = new Yard()
    m.box(snow, 0.59, 0, 0, 1.18, 0.144, 0.075)
    for (let i = 0; i < 7; i++)
      m.box('!#f64033', 0.106 + i * 0.161, 0, 0, 0.078, 0.15, 0.082, [0, 0, -0.5])
    m.box('!#ff402e', 1.18, 0, 0, 0.075, 0.168, 0.084)
    return m.finish()
  }
  const stop = [0.704, 0.612]
  function platform(flow: number) {
    const m = new Yard()
    const s = flow === 1 ? -1 : 1
    m.round('#49677b', s * 0.93, -0.143, 0, 1.17, 0.293, 2.12, 0.074)
    m.box('#f5b338', s * 0.914, 0.04, 0, 1.09, 0.086, 2.08)
    m.box('#ffdd7a', s * 0.914, 0.09, 0, 0.794, 0.018, 1.888)
    m.rail([
      [s * 1.42, 0.077, -1.03],
      [s * 1.42, 0.077, 1.03],
    ])
    for (const z of [-0.81, 0.81]) m.cylinder(steel, s * 1.212, -0.95, z, 0.096, 0.149, 2, 10)
    for (const z of [-0.73, 0.73]) m.box('#fff7ce', s * 0.889, 0.111, z, 0.761, 0.025, 0.062)
    return m.finish()
  }
  function secondLane() {
    const m = new Yard()
    for (let i = 0; i < 19; i++) {
      const a = i / 19,
        b = (i + 1) / 19
      m.quad(
        slab,
        point(2, a, -0.54, -0.012),
        point(2, b, -0.54, -0.012),
        point(2, b, -1.529, -0.012),
        point(2, a, -1.529, -0.012),
      )
      m.beam(snow, point(2, a, -1.515), point(2, b, -1.515), 0.14, 0.296)
      m.beam(teal, point(2, a, -1.024, 0.017), point(2, b, -1.024, 0.017), 0.042)
    }
    return m.finish()
  }
  // Blend the entering and exiting tangents across the fork. Distance is
  // interpolated only within a trace interval, including during a reverse seek.
  function junction(g: T.Group, i: number, u: number, lane = 0) {
    const back = 1.52 / paths[i].getLength(),
      front = 1.59 / paths[2].getLength()
    if (u <= -back) return put(g, i, 1 + u)
    if (u >= front) return put(g, 2, u, lane)
    const a = pose(i, 1 - back).p,
      b = pose(2, front, lane).p
    const curve = new T.QuadraticBezierCurve3(a, join, b)
    const progress = u < 0 ? 0.5 * (1 + u / back) : 0.5 + (0.5 * u) / front
    const dir = curve.getTangent(progress)
    g.position.copy(curve.getPoint(progress))
    g.rotation.y = Math.atan2(dir.x, dir.z)
  }
  function put(g: T.Group, k: number, t: number, side = 0) {
    const { p, a } = pose(k, t, side)
    g.position.copy(p)
    g.rotation.y = a
  }
  function createTraffic() {
    const root = new T.Group()
    const vehicles = [capsule(teal), capsule(red)]
    const platforms = [platform(0), platform(1)]
    const lane = secondLane()
    const gates = [barrier(), barrier()]
    vehicles.forEach((g) =>
      g.traverse((s) => {
        if (s instanceof T.Sprite) s.scale.setScalar(0.39)
      }),
    )
    root.add(...vehicles, lane)
    for (let i = 0; i < 2; i++) {
      const base = new Yard()
      for (const sign of [-1, 1]) {
        base.cylinder(navy, sign * 0.619, 0.309, 0, 0.046, 0.061, 0.628, 10)
        base.cylinder(slab, sign * 0.619, 0.621, 0, 0.063, 0.064, 0.137, 10)
        base.cylinder('!#ff4e26', sign * 0.619, 0.729, 0, 0.054, 0.051, 0.084, 8)
      }
      const arm = base.finish()
      put(arm, i, stop[i] + 0.11)
      arm.add(gates[i])
      arm.userData.flow = i
      gates[i].position.set(-0.62, 0.567, 0)
      put(platforms[i], i, stop[i])
      root.add(arm, platforms[i])
    }
    function update(f: Frame) {
      lane.visible = f.slots === 2
      const waitFlow = db(f.pay).enter > db(f.settle).enter ? 0 : 1
      const positions: XYZ[] = []
      f.pair.forEach((r, i) => {
        const v = db(r),
          stage = f.stages[i],
          g = vehicles[i]
        const duration = f.scale
        const side = i ? -1 : 1
        platforms[i].visible = !!f.seats && i === waitFlow
        const approach = Math.max(0, Math.min(1, (f.t - v.enter) / duration))
        const paused = stage === 'wait' || stage === 'timeout'
        const queued = (v.start ?? v.end) > v.enter
        const opening =
          v.start === null ? 0 : T.MathUtils.smoothstep(f.t, v.start - 0.112 * duration, v.start)
        gates[i].parent!.visible = i === waitFlow && f.slots === 1
        gates[i].rotation.z =
          stage === 'rejected' || stage === 'timeout'
            ? 0
            : pi * 0.46 * (queued && f.t >= v.enter ? opening : 1)
        g.visible = stage !== 'done' && stage !== 'pay' && (!i ? stage !== 'ready' : true)
        const start = r.visits[0].end
        if (stage === 'work' || (stage === 'timeout' && v.start !== null)) {
          const progress = (Math.min(f.t, v.end) - v.start!) / duration
          // Animate the assigned berth within service time. Settlement has no transit visit.
          const fromGate = i === 1 || v.start !== v.enter
          const travel = fromGate ? progress / 0.432 : 1
          const laneOffset = i === 1 && f.slots === 2 ? -1.021 : 0
          const u =
            travel < 1
              ? (stop[i] - 1) * (1 - travel)
              : fromGate
                ? (progress - 0.432) / 0.568
                : 0.51 + 0.49 * progress
          junction(g, i, u, laneOffset)
          if (queued && travel < 0.58) {
            const shift = 1 - T.MathUtils.smoothstep(travel, 0, 0.58)
            g.translateX(side * 0.903 * shift)
            g.position.y += 0.118 * shift
          }
        } else if (stage === 'move') {
          const progress = (f.t - start) / (v.enter - start)
          // General travelling path ends on the pay gate when contention is expected.
          const final = v.start === v.enter ? 1 : stop[i]
          if (final === 1)
            junction(g, 0, progress > 0.75 ? (progress - 0.75) * 2.04 : progress / 0.75 - 1)
          else {
            const turn = queued ? T.MathUtils.smoothstep(progress, 0.71, 1) : 0
            put(g, 0, progress * final, side * 0.903 * turn)
            g.position.y += turn * 0.118
          }
        } else {
          const shift = paused ? side * 0.903 : 0
          put(g, i, stop[i], shift)
          if (paused) g.position.y += 0.118
          if (stage === 'rejected') g.position.y += 0.12 * Math.sin(approach * pi)
          if (stage === 'ready' && i === 1) {
            const progress = T.MathUtils.clamp((f.t - f.pay.at) / (v.enter - f.pay.at), 0, 1)
            const turn = queued ? T.MathUtils.smoothstep(progress, 0.77, 1) : 0
            put(g, i, 0.16 + (stop[i] - 0.16) * progress, side * 0.903 * turn)
            g.position.y += 0.118 * turn
          }
        }
        const p = g.position
        positions.push(
          g.visible
            ? [p.x, p.y + 0.85, p.z]
            : i === 0 && stage === 'pay'
              ? [pay[0], deck + 1, pay[1]]
              : [tower[0], deck + 1, tower[1]],
        )
      })
      return positions
    }
    return { root, update }
  }

  return { track, createTraffic }
}
