import * as T from 'three'
import { Kit, pi, tau, random, type XYZ } from '../sculpt'
export const deck = 1.88,
  pay: [number, number, number] = [-6.32, -6.45, -0.55],
  settle: [number, number, number] = [-6.68, 12.35, 0.49],
  tower: [number, number] = [5.77, -1.49]
// Keep architectural scale constant as the bay opens up on wide displays.
// Only the water between berths and hence the rail lengths change.
export function moorings(band: number) {
  const a: [number, number, number] = [pay[0] - band * 1.58, pay[1] + 0.077 * band, pay[2]]
  const b: [number, number, number] = [settle[0] - 0.49 * band, settle[1] - 0.266 * band, settle[2]]
  const c: [number, number] = [tower[0] + 1.23 * band, tower[1] + 0.216 * band]
  return { band, pay: a, settle: b, tower: c }
}
export type Moorings = ReturnType<typeof moorings>
export const snow = '#f4f6f8',
  ivory = '#ecece9',
  slab = '#c8d3da',
  navy = '#1b3040',
  steel = '#657b8a',
  dark = '#344c5b',
  yellow = '#ffb51c',
  teal = '#00b5ae',
  red = '#ff652f'
const glass = ['#195563', '#173844', '#317584', '#10485c', '#245866', '#1b6472']
const leaves = ['#6e9f24', '#8cad19', '#305b1c', '#acc438', '#598519']
export function locate([cx, cz, yaw]: [number, number, number], x: number, z: number): [number, number] {
  return [cx + x * Math.cos(yaw) + z * Math.sin(yaw), cz + z * Math.cos(yaw) - x * Math.sin(yaw)]
}
export class Yard extends Kit {
  // Cylinders and bends share the vertex batches with the rest of the model.
  pipe(c: string, a: XYZ, b: XYZ, r = 0.035, segments = 8) {
    const p = new T.Vector3(...a),
      d = new T.Vector3(...b).sub(p)
    const q = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.clone().normalize())
    p.addScaledVector(d, 0.5)
    this.cylinder(c, p.x, p.y, p.z, r, r, d.length(), segments, q)
  }
  bend(c: string, points: XYZ[], r = 0.06) {
    const curve = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)))
    this.add(new T.TubeGeometry(curve, points.length * 3, r, 9, false), c, 0, 0, 0)
  }
  lamp(x: number, z: number, h = 1.21, y = deck) {
    this.cylinder(dark, x, y + 0.105, z, 0.071, 0.098, 0.21, 8)
    this.cylinder(snow, x, y + h / 2, z, 0.021, 0.043, h, 8)
    for (let j = 0; j < 2; j++)
      this.cylinder('#c83e2c', x, y + h * (0.65 + 0.2 * j), z, 0.033, 0.033, 0.087, 8)
    this.cylinder(navy, x, y + h, z, 0.068, 0.07, 0.08, 10)
    this.cylinder('!#ff3932', x, y + h + 0.087, z, 0.069, 0.064, 0.109, 10)
    this.cylinder('!#fffdfa', x, y + h + 0.111, z, 0.058, 0.058, 0.042, 10)
    this.points.push([x, y + h + 0.11, z])
  }
  rail(points: XYZ[], h = 0.32) {
    for (let i = 1; i < points.length; i++) {
      const [x, y, z] = points[i],
        a = points[i - 1]
      for (const height of [h, h * 0.52])
        this.pipe(snow, [a[0], a[1] + height, a[2]], [x, y + height, z], height === h ? 0.023 : 0.014, 6)
      const n = Math.ceil(Math.hypot(x - a[0], z - a[2]) / 0.65)
      for (let j = 0; j < n; j++) {
        const X = x + ((a[0] - x) * j) / n,
          Z = z + ((a[2] - z) * j) / n
        this.cylinder((j + i) % 3 === 0 ? yellow : slab, X, y + h / 2, Z, 0.025, 0.027, h, 6)
        this.cylinder(dark, X, y + 0.024, Z, 0.041, 0.042, 0.06, 6)
      }
    }
  }
  post(x: number, z: number, r = 0.21) {
    this.cylinder(steel, x, 0.8, z, r, r + 0.046, 1.96, 12)
    this.cylinder(dark, x, 0.046, z, r + 0.08, r + 0.092, 0.26, 12)
    this.cylinder(slab, x, 0.19, z, r + 0.053, r + 0.053, 0.049, 12)
    this.cylinder(dark, x, 1.45, z, r + 0.104, r + 0.044, 0.38, 12)
    this.cylinder(steel, x, 0.87, z, r + 0.02, r + 0.02, 0.093, 12)
  }
  hedge(x: number, y: number, z: number, w: number, d: number) {
    this.box(ivory, x, y + 0.18, z, w, 0.36, d)
    this.box(slab, x, y + 0.35, z, w + 0.025, 0.065, d + 0.025)
    this.box('#4c6a31', x, y + 0.39, z, w - 0.076, 0.04, d - 0.076)
    for (let i = 0; i < Math.ceil(w * d * 19); i++) {
      const a = x + (this.rand() - 0.5) * (w - 0.19),
        b = z + (this.rand() - 0.5) * (d - 0.19),
        r = 0.09 + this.rand() * 0.084
      this.blob(leaves[i % 5], a, y + 0.43, b, r, r * (0.8 + this.rand()), r)
    }
  }
  tree(x: number, y: number, z: number, h: number) {
    this.cylinder('#654b31', x, y + 0.27, z, 0.035, 0.07, 0.54, 7)
    this.cylinder('#446918', x, y + h * 0.56, z, 0.008, h * 0.175, h * 0.87, 8)
    for (let j = 0; j < 43; j++) {
      const f = this.rand(),
        a = this.rand() * tau,
        r = (1.18 - f) * h * 0.08
      this.blob(
        leaves[j % 5],
        x + Math.cos(a) * r,
        y + h * (0.18 + 0.77 * f),
        z + Math.sin(a) * r,
        r * 1.19,
        r * 1.46 + 0.055,
        r,
        0.86 + this.rand() * 0.23,
      )
    }
  }
  hazard(x: number, z: number, w: number, ry = 0, y = deck + 0.01) {
    for (let j = 0; j < Math.floor(w / 0.16); j++) {
      const dx = (j + 0.5) * 0.16 - w / 2
      this.box('#ffce23', x + dx * Math.cos(ry), y, z - dx * Math.sin(ry), 0.082, 0.012, 0.39, [
        0,
        ry + 0.49,
        0,
      ])
    }
  }
}
export function HVAC(m: Yard, x: number, z: number, w: number, h: number, y: number) {
  m.box(dark, x, y + 0.069, z, w * 0.83, 0.138, w * 0.76)
  m.box('#bdc9ce', x, y + 0.1 + h / 2, z, w, h, w * 0.86)
  m.box(snow, x, y + 0.1 + h, z, w + 0.037, 0.044, w * 0.86 + 0.037)
  m.box(steel, x, y + 0.1 + h / 2, z + w * 0.43, w * 0.8, h * 0.74, 0.021)
  for (let j = 1; j < 6; j++)
    m.box(navy, x, y + 0.1 + h * (0.13 + j * 0.12), z + w * 0.43 + 0.014, w * 0.76, 0.021, 0.021)
  m.cylinder(dark, x, y + 0.133 + h, z, w * 0.32, w * 0.32, 0.025, 20)
  m.cylinder(navy, x, y + 0.147 + h, z, w * 0.28, w * 0.28, 0.011, 20)
  for (let i = 0; i < 5; i++)
    m.box(steel, x, y + 0.165 + h, z, w * 0.498, 0.014, 0.037, [0, (i * pi) / 5, 0])
  m.cylinder(slab, x, y + 0.17 + h, z, w * 0.057, w * 0.057, 0.042, 12)
}
export function station(orange: boolean, terminal = false) {
  const m = new Yard(random(orange ? 544 : 932)),
    w = orange ? 8.91 : 6.22,
    d = orange ? 5.82 : 4.74
  const a = w / 2,
    b = d / 2,
    dock = orange ? settle : pay
  // Rounded concrete apron, laminated edge, paired cross braces.
  for (const [y, h, edge, material] of [
    [-0.28, 0.28, 0, steel],
    [-0.134, 0.154, 0.04, slab],
    [-0.049, 0.098, 0, '#c3c8ca'],
  ] as const)
    m.round(material, 0, deck + y, 0, w + edge, h, d + edge, 0.1)
  for (let i = -a + 0.3; i < a - 0.1; i += 0.87)
    m.box('#9eaeb6', i, deck + 0.002, 0, 0.012, 0.005, d - 0.04)
  for (let i = -b + 0.3; i < b - 0.1; i += 0.87)
    m.box('#aab5bb', 0, deck + 0.002, i, w - 0.04, 0.005, 0.012)
  for (const sign of [-1, 1]) {
    const count = orange ? 5 : 4
    for (let j = 0; j < count; j++) {
      const x = (w - 1) * (j / (count - 1) - 0.5),
        z = sign * (b - 0.47)
      m.post(x, z)
      if (j) {
        const prev = x - (w - 1) / (count - 1)
        m.beam(dark, [x, 0.4, z], [prev, 1.52, z], 0.1)
        m.beam(steel, [x, 1.5, z], [prev, 0.4, z], 0.1)
      }
    }
    for (const j of [-1, 1])
      m.beam(steel, [sign * (a - 0.5), 1.48, j * (b - 0.47)], [sign * (a - 0.5), 0.22, 0], 0.11)
    m.post(sign * (a - 0.5), 0)
    const Z = sign * (b - 0.082),
      X = sign * (a - 0.082)
    m.rail([
      [X, deck, -b + 0.14],
      [X, deck, b - 0.14],
    ])
    if (sign < 0 === orange) {
      const offset = orange ? 1.82 : 0
      m.rail([
        [-a + 0.14, deck, Z],
        [offset - 0.72, deck, Z],
      ])
      m.rail([
        [offset + 0.72, deck, Z],
        [a - 0.14, deck, Z],
      ])
    } else
      m.rail([
        [-a + 0.14, deck, Z],
        [a - 0.14, deck, Z],
      ])
    m.lamp(X * 0.943, sign * (b - 0.26), orange ? 1.12 : 1.65)
    for (const n of [-1, 1]) {
      m.cylinder(yellow, X, deck + 0.21, n * (b - 0.16), 0.069, 0.078, 0.416, 10)
      m.cylinder(navy, X, deck + 0.23, n * (b - 0.16), 0.072, 0.08, 0.094, 10)
    }
  }
  // A parcel depot can be seen through from either quay. Only the staff
  // kiosk is enclosed. The long canopy stops short of the departure track.
  if (orange) {
    const floor = deck + 0.105,
      top = deck + 1.78
    m.round('#d8d6ce', -0.44, deck + 0.04, 0.26, 6.49, 0.128, 3.53, 0.06)
    for (const z of [-1.37, 1.916]) m.box('#f2b345', -0.45, floor, z, 6.31, 0.017, 0.063)
    for (let k = 0; k < 5; k++) {
      const x = -3.26 + k * 1.42
      for (const s of [-1, 1]) {
        const z = s * 1.005 + 0.236
        m.box(slab, x, floor + 0.167, z, 0.23, 0.326, 0.23)
        m.box(yellow, x, floor + 0.293, z, 0.244, 0.079, 0.244)
        m.box(snow, x, (top + floor) / 2, z, 0.093, top - floor, 0.11)
        m.box(steel, x - 0.046, (top + floor) / 2, z, 0.017, top - floor, 0.083)
        m.beam(ivory, [x, top - 0.468, z], [x, top - 0.049, z + s * 0.49], 0.064)
        if (k !== 0) m.beam(ivory, [x, top - 0.493, z], [x - 0.44, top - 0.03, z], 0.069)
        if (k !== 4) m.beam(ivory, [x, top - 0.49, z], [x + 0.452, top - 0.03, z], 0.069)
      }
      m.box(dark, x, top - 0.052, 0.25, 0.13, 0.121, 3.18)
    }
    if (terminal) {
      // Passenger hall, long glazing, luggage marquee and a central entrance.
      m.round('#294958', -0.44, floor + 0.75, 0.24, 5.68, 1.51, 1.81, 0.085)
      for (let j = 0; j < 14; j++)
        for (const s of [-1, 1]) {
          const x = -3.28 + 0.408 * (j + 0.5),
            z = 0.24 + s * 0.922
          m.box(glass[j % 6], x, floor + 0.793, z, 0.377, 1.35, 0.038)
          m.box('#b1dfde', x, floor + 0.743, z + s * 0.022, 0.37, 0.05, 0.013)
          m.box(snow, x - 0.19, floor + 0.79, z + s * 0.023, 0.019, 1.35, 0.02)
        }
      m.box(snow, -0.44, top + 0.031, 0.22, 6.42, 0.216, 3.09)
      m.box('#456778', -0.44, top + 0.181, 0.22, 5.16, 0.117, 1.237)
      for (let k = 0; k < 12; k++) m.box(snow, -2.96 + 0.459 * k, top + 0.244, 0.22, 0.048, 0.065, 1.31)
      m.box('#e57443', -0.45, top - 0.38, 1.58, 2.07, 0.124, 0.907, [0.091, 0, 0])
      for (let j = 0; j < 3; j++)
        m.box(slab, -0.45, deck + 0.108 - 0.03 * j, 1.642 + 0.163 * j, 2.08, 0.09, 0.22)
    } else {
      // Orange standing seams on a shallow pitched canopy. Strip lights
      // face the two open loading lanes. A skylight runs between the slopes.
      for (const s of [-1, 1]) {
        const ry = s * 0.103,
          z = 0.24 + s * 0.916
        m.box('#bd431d', -0.43, top + 0.069, z, 6.478, 0.098, 1.456, [ry, 0, 0])
        m.box('#f47739', -0.43, top + 0.127, z, 6.51, 0.053, 1.464, [ry, 0, 0])
        m.box(red, -0.43, top + 0.007, 0.24 + s * 1.628, 6.51, 0.216, 0.095)
        m.box('#f69863', -0.43, top + 0.099, 0.24 + s * 1.662, 6.53, 0.033, 0.05)
        m.box('#83371c', -0.43, top - 0.103, 0.24 + s * 1.589, 6.47, 0.035, 0.072)
        for (let j = 0; j <= 20; j++)
          m.box('#f29055', -3.651 + j * 0.322, top + 0.163, z, 0.025, 0.032, 1.442, [ry, 0, 0])
        for (let j = 0; j < 4; j++)
          m.box('!#fff0c8', -2.57 + j * 1.411, top - 0.108, 0.24 + s * 1.317, 0.93, 0.047, 0.063)
      }
      m.box(snow, -0.43, top + 0.149, 0.24, 6.536, 0.184, 0.448)
      m.box('#497a87', -0.43, top + 0.251, 0.24, 6.18, 0.049, 0.319)
      for (let j = 0; j <= 14; j++) m.box(snow, -3.5 + j * 0.439, top + 0.29, 0.24, 0.038, 0.038, 0.42)
      // Recessed dispatch booth with an overhanging eave.
      m.box(snow, -2.48, floor + 0.757, 0.199, 1.35, 1.527, 1.808)
      for (let k = 0; k < 4; k++) {
        m.box(glass[k], -2.47 + (k - 1.5) * 0.289, floor + 0.846, 1.111, 0.263, 0.62, 0.036)
        m.box(glass[k], -3.155, floor + 0.846, 0.199 + (k - 1.5) * 0.402, 0.022, 0.62, 0.373)
      }
      m.box('#ec7842', -2.479, floor + 0.432, 1.124, 1.28, 0.095, 0.027)
      const conveyor = 0.509
      m.box(steel, 0.142, floor + 0.18, conveyor, 3.46, 0.137, 0.74)
      for (let j = 0; j < 27; j++) {
        const x = -1.47 + j * 0.123
        m.pipe(
          '#bdc9ce',
          [x, floor + 0.279, conveyor - 0.317],
          [x, floor + 0.279, conveyor + 0.317],
          0.046,
          8,
        )
      }
      for (let j = 0; j < 4; j++) {
        const x = -1.22 + j * 0.73,
          y = floor + 0.51,
          z = conveyor + (j % 2) * 0.07
        m.box(j % 2 ? '#b27637' : '#ce9351', x, y, z, 0.476, 0.39, 0.44)
        m.box('#eed498', x, y, z, 0.078, 0.396, 0.45)
        m.box(snow, x + 0.146, y + 0.072, z + 0.223, 0.12, 0.063, 0.009)
      }
      for (const x of [-1.53, -0.21, 1.45])
        for (const z of [0.21, 0.806]) m.box(dark, x, floor + 0.086, z, 0.12, 0.172, 0.073)
      for (const x of [1.14, 2.536]) m.cylinder(yellow, x, floor + 0.19, -1.336, 0.061, 0.071, 0.426, 12)
      m.hazard(1.84, -1.52, 1.39)
      for (const x of [1.45, 2.154]) m.box(navy, x, deck + 0.023, -2.03, 0.037, 0.038, 1.75)
    }
    m.hedge(-2.1, deck, b - 0.45, 2.69, 0.53)
    m.hedge(3.46, deck, 0.19, 1.208, 3.713)
    for (let j = 0; j < 4; j++)
      m.tree(3.54 + 0.193 * Math.sin(j * 1.67), deck + 0.34, -1.1 + j * 0.847, 1.17 + 0.73 * m.rand())
    for (const s of [-1, 1]) m.box('#cfcebf', s * 2.52, deck + 0.055, 2.232, 0.87, 0.052, 0.184)
    for (let j = 0; j < 3; j++) {
      const x = -3.73 + j * 0.473,
        z = -2.184
      m.box(steel, x, deck + 0.182, z, 0.41, 0.358, 0.528)
      m.box('#f5a44d', x, deck + 0.294, z, 0.42, 0.067, 0.54)
    }
  } else {
    // Daylight workshop. Each tooth has a vertical glass north light, a
    // folded metal slope and a triangular gable, all readable when rotated.
    const cx = 0.146,
      cz = -0.35,
      W = 4.183,
      D = 2.76,
      roof = deck + 1.825,
      front = cz + D / 2
    m.round(ivory, cx, deck + 0.9, cz, W, 1.803, D, 0.057)
    m.box('#afbdc4', cx, deck + 0.162, cz, W + 0.065, 0.31, D + 0.06)
    for (const sign of [-1, 1]) {
      const x = cx + (sign * W) / 2
      m.box(navy, x, deck + 1.004, cz, 0.049, 0.987, D - 0.24)
      for (let j = 0; j < 8; j++) {
        const z = cz + (j - 3.5) * 0.319
        m.box(glass[j % 6], x + sign * 0.026, deck + 1.006, z, 0.034, 0.907, 0.281)
      }
      m.box(slab, x, deck + 1.532, cz, 0.137, 0.074, D + 0.025)
      m.box(teal, x, deck + 0.492, cz, 0.11, 0.122, D + 0.031)
      for (let j = 0; j < 3; j++) {
        const z = cz + (j - 1) * 0.92
        m.triangle(snow, [x, roof, z - 0.46], [x, roof + 0.46, z + 0.46], [x, roof, z + 0.46])
        m.beam('#b0bfc3', [x, roof + 0.018, z - 0.46], [x, roof + 0.484, z + 0.46], 0.071)
      }
      const entry = sign * 1.41
      m.box('#123744', entry, deck + 0.866, front, 0.946, 1.19, 0.07)
      for (let row = 0; row < 2; row++)
        for (let col = 0; col < 3; col++) {
          m.box(
            glass[(row + col * 2) % 6],
            entry + 0.298 * (col - 1),
            deck + 0.602 + row * 0.575,
            front + 0.052,
            0.273,
            0.529,
            0.029,
          )
        }
      m.box(teal, entry, deck + 1.51, front + 0.065, 0.97, 0.135, 0.093)
      m.box(snow, sign * 0.876, deck + 0.83, front + 0.062, 0.11, 1.69, 0.184)
    }
    m.box(snow, cx, roof - 0.079, cz, W + 0.074, 0.19, D + 0.083)
    for (let j = 0; j < 3; j++) {
      const z = cz + (j - 1) * 0.92
      m.box('#396575', cx, roof + 0.219, z + 0.458, W - 0.075, 0.438, 0.048)
      for (let k = 0; k <= 9; k++)
        m.box('#bacecf', cx + (k - 4.5) * 0.448, roof + 0.22, z + 0.491, 0.031, 0.443, 0.06)
      m.box(snow, cx, roof + 0.242, z, W + 0.159, 0.063, 1.075, [-0.46365, 0, 0])
      for (let k = 0; k < 11; k++)
        m.box('#d6dcdf', cx + (k - 5) * 0.403, roof + 0.29, z, 0.023, 0.026, 1.016, [-0.46365, 0, 0])
      m.box(steel, cx, roof + 0.026, z - 0.44, W + 0.175, 0.051, 0.086)
      m.box(ivory, cx, roof + 0.475, z + 0.465, W + 0.15, 0.068, 0.093)
    }
    m.box('#102838', 0, deck + 0.72, front + 0.082, 1.549, 1.413, 0.086)
    for (let k = 0; k < 4; k++)
      m.box('#45626b', 0, deck + 0.903 + k * 0.094, front + 0.133, 1.508, 0.078, 0.043)
    m.box(teal, 0, deck + 1.44, front + 0.447, 1.946, 0.134, 0.91, [0.143, 0, 0])
    m.box('#0aa098', 0, deck + 1.353, front + 0.876, 1.964, 0.113, 0.085)
    m.box('!#faffee', 0, deck + 1.287, front + 0.852, 1.613, 0.018, 0.025)
    for (let j = 0; j < 3; j++) {
      const x = cx + W / 2 + 0.164 + j * 0.157,
        z = cz - 0.743 + j * 0.404,
        h = deck + 1.58 - j * 0.119
      m.bend(
        j === 1 ? slab : steel,
        [
          [x, deck, z],
          [x, h - 0.18, z],
          [x - 0.051, h - 0.039, z],
          [x - 0.173, h, z],
          [cx + W / 2 - 0.025, h, z],
        ],
        0.071,
      )
      for (const y of [deck + 0.219, h - 0.255]) m.cylinder(dark, x, y, z, 0.092, 0.092, 0.076, 12)
    }
    for (let j = 0; j < 2; j++) HVAC(m, 1.47 - 0.784 * j, cz - D / 2 - 0.261, 0.592, 0.678, deck)
    m.hedge(1.971, deck, b - 0.426, 1.812, 0.468)
    m.hazard(0, front + 0.637, 1.411)
    m.hedge(-2.506, deck, -0.516, 0.854, 2.54)
    for (let j = 0; j < 4; j++)
      m.tree(-2.528 + 0.07 * Math.sin(5 * j), deck + 0.354, -1.391 + j * 0.686, 1.32 + m.rand() * 0.98)
  }
  const group = m.finish()
  group.position.set(dock[0], 0, dock[1])
  group.rotation.y = dock[2]
  return group
}

// Glazed floors are distinct cylinders. Server lights and mullions sit
// behind the separate reflective curtain wall, not in a roof texture.
export function database() {
  const m = new Yard(random(191))
  const disk = (c: string, y: number, rt: number, rb: number, h: number, segments = 100) =>
    m.cylinder(c, 0, y, 0, rt, rb, h, segments)
  const arc = (a: number, r: number, y: number): XYZ => [Math.sin(a) * r, y, Math.cos(a) * r]
  const R = 5.09
  disk(steel, deck - 0.292, R, R - 0.19, 0.377, 32)
  disk(dark, deck - 0.135, R + 0.02, R, 0.067, 32)
  disk(slab, deck - 0.065, R + 0.03, R + 0.03, 0.124, 32)
  for (let i = 0; i < 24; i++) {
    const a = (i * tau) / 24,
      b = ((i + 1) * tau) / 24
    const [x, , z] = arc(a, 4.63, 0)
    m.post(x, z, 0.249)
    if (i % 2 === 0) {
      m.beam(steel, arc(a, 4.59, 1.46), arc(a, 4.94, 0.08), 0.484, 0.675)
      m.beam(dark, arc(a, 4.78, 0.31), arc(a, 4.99, -0.1), 0.548, 0.758)
    }
    m.beam(dark, arc(a, 4.48, 1.45), arc(b, 4.48, 0.25), 0.103)
    m.beam(steel, arc(a, 4.48, 0.25), arc(b, 4.48, 1.45), 0.111)
    if (i !== 18 && i !== 17 && i !== 16)
      m.rail([arc(a, R - 0.061, deck), arc((a + b) / 2, R - 0.061, deck), arc(b, R - 0.061, deck)])
    m.cylinder(yellow, x * 1.08, deck + 0.16, z * 1.08, 0.049, 0.063, 0.33, 8)
    m.beam('#96a5b0', arc(a, 3.94, deck), arc(a, R, deck), 0.018)
    if (i % 6 === 3) m.lamp(x * 1.058, z * 1.058, 1.25)
  }
  const floors = [
    [3.97, 1.62],
    [3.66, 1.47],
    [3.23, 1.12],
  ]
  const panels = new T.Group()
  let y = deck
  floors.forEach(([r, h], level) => {
    const lip = level === 2 ? 0.354 : 0.536
    const height = h - lip
    disk(steel, y + 0.038, r + 0.031, r + 0.065, 0.089)
    disk('#1c3847', y + height / 2, r - 0.2, r - 0.2, height)
    for (let j = 0; j < 80; j++) {
      const a = (j * tau) / 80,
        da = tau / 80
      const p = (offset: number, d: number, H: number) => arc(a + offset, r + d, y + H)
      const [x, , z] = p(0, -0.138, 0)
      m.box(glass[j % 6], x, y + height / 2, z, r * 0.074, height - 0.026, 0.048, [0, a, 0])
      for (let l = 0; l < 4; l++) {
        const [X, , Z] = p(0.011, -0.082, 0)
        m.box(
          m.rand() < 0.07 ? '!#ffbf74' : m.rand() < 0.32 ? '!#47dfde' : '#249c9b',
          X,
          y + (height * (l + 1)) / 5,
          Z,
          0.03 + 0.13 * m.rand(),
          0.027,
          0.014,
          [0, a, 0],
        )
      }
      m.beam(navy, p(-da / 2, 0, 0), p(-da / 2, 0, height), 0.041)
      if (j % 2 === 0) m.beam('#b3bcc8', p(-da / 2, 0.069, height + 0.03), p(-da / 2, -0.226, h), 0.013)
    }
    const pane = new T.Mesh(
      new T.CylinderGeometry(r - 0.026, r - 0.026, height, 128, 1, true),
      new T.MeshPhongMaterial({
        color: '#2d7285',
        transparent: true,
        opacity: 0.44,
        shininess: 42,
        specular: '#d7ffff',
        depthWrite: false,
      }),
    )
    pane.position.y = y + height / 2
    panels.add(pane)
    disk(snow, y + height + lip * 0.49, r - 0.226, r + 0.095, lip)
    disk(ivory, y + h - 0.025, r - 0.236, r - 0.23, 0.064)
    disk('#dde5e8', y + height + 0.023, r + 0.107, r + 0.109, 0.045)
    if (level !== 0) {
      for (let j = 0; j < 3; j++) {
        const a = (j * tau) / 3 + 0.42
        const line = Array.from({ length: 13 }, (_, i) =>
          arc(a + (i - 6) * 0.035, r + 0.018, y + height * 0.74),
        )
        for (let k = 1; k < line.length; k++) m.beam('!#70ffff', line[k - 1], line[k], 0.065)
      }
    }
    y += h
  })
  disk(slab, y + 0.011, 2.945, 2.973, 0.052)
  disk(navy, y + 0.092, 2.55, 2.62, 0.18)
  disk(steel, y + 0.18, 2.46, 2.51, 0.065)
  disk('!#68effa', y + 0.21, 2.352, 2.38, 0.042)
  disk('#354e64', y + 0.235, 2.291, 2.32, 0.034)
  for (let j = 0; j < 36; j++) {
    const a = (tau * j) / 36,
      b = (tau * (j + 1)) / 36
    if (j % 9 !== 8) m.rail([arc(a, 2.94, y + 0.04), arc(b, 2.94, y + 0.04)], 0.258)
    if (j % 12 === 6) m.lamp(2.86 * Math.sin(a), 2.86 * Math.cos(a), 0.567, y)
  }
  // An inlaid stack-of-disks mark.
  const top = y + 0.271
  for (let j = 0; j < 3; j++) {
    const z = (j - 1) * 0.403
    const start = j === 0 ? -pi : 0
    for (let i = 0; i < 32; i++) {
      const a = start + ((pi - start) * i) / 32,
        b = start + ((pi - start) * (i + 1)) / 32
      m.beam(
        '!#f2fdff',
        [0.565 * Math.cos(a), top, z + 0.294 * Math.sin(a)],
        [0.565 * Math.cos(b), top, z + 0.294 * Math.sin(b)],
        0.064,
      )
    }
  }
  for (const x of [-0.565, 0.565]) m.box('!#f4faff', x, top, 0, 0.064, 0.032, 0.844)
  const door = -0.385
  const entries = new T.Group()
  function port(angle: number, w: number, front: boolean) {
    const k = new Yard()
    const z = 3.898
    k.box(navy, 0, deck + 0.518, z, w, 1.025, 0.29)
    for (let j = 0; j < 7; j++) {
      const x = ((j - 3) * w) / 8
      k.box('#094855', x, deck + 0.484, z + 0.15, w * 0.109, 0.97, 0.053)
      for (let i = 0; i < 6; i++)
        k.box('!#27b6b9', x, deck + 0.23 + i * 0.115, z + 0.19, 0.128, 0.038, 0.027)
    }
    k.box('#435965', 0, deck + 0.043, 4.412, w + 0.24, 0.096, 1.19)
    const arch = new T.TorusGeometry(w / 2, 0.163, 9, 32, pi)
    for (let i = 0; i < 3; i++)
      k.add(arch, i === 2 ? snow : slab, 0, deck + 0.696, z + 0.088 + i * 0.144, 1, 0.86, 1)
    for (const sign of [-1, 1]) k.box(snow, (sign * w) / 2, deck + 0.375, z + 0.22, 0.323, 0.75, 0.598)
    if (front) k.hazard(0, 4.612, w * 0.86, 0, deck + 0.103)
    const g = k.finish()
    g.rotation.y = angle
    entries.add(g)
  }
  port(door, 1.94, true)
  port(-1.59, 1.39, false)
  for (let j = 0; j < 5; j++) {
    const a = 0.46 + j * 0.095
    m.bend(
      j % 2 ? steel : slab,
      [
        arc(a, 4.69, deck),
        arc(a, 4.69, deck + 0.52 + j * 0.068),
        arc(a, 4.64, deck + 0.72 + j * 0.068),
        arc(a, 4.51, deck + 0.846 + j * 0.068),
        arc(a, 4.22, deck + 0.846 + j * 0.068),
        arc(a, 3.81, deck + 0.846 + j * 0.068),
      ],
      0.106,
    )
    for (const h of [0.18, 0.43]) {
      const [x, , z] = arc(a, 4.69, 0)
      m.cylinder(dark, x, deck + h, z, 0.126, 0.126, 0.065, 12)
    }
  }
  const g = m.finish()
  g.add(panels, entries)
  g.position.set(tower[0], 0, tower[1])
  return g
}
export function islets() {
  const m = new Yard(random(771))
  for (const [x, z, r, h] of [
    [-2.28, -18.69, 0.89, 0.26],
    [-10.4, 1.84, 1.26, 0.511],
    [-17.61, 15.24, 4.58, 1.42],
    [-15, -12, 0.81, 0.49],
    [15.42, 10, 0.93, 0.6],
    [9, 24, 2.7, 0.84],
  ]) {
    for (let i = 0; i < Math.ceil(47 * r); i++) {
      const a = m.rand() * tau,
        d = r * Math.sqrt(m.rand()) * (0.96 + 0.21 * Math.sin(3 * a + 0.64)),
        size = (0.08 + m.rand() * 0.36) * Math.min(r, 1.74)
      const X = x + Math.cos(a) * d,
        Z = z + Math.sin(a) * d * 0.648,
        Y = (1 - d / r) * h
      const col = ['#687883', '#909794', '#7d817f', '#50616b', '#444d54'][i % 5]
      m.blob(col, X, Y * 0.52 - 0.09, Z, size * 0.84, size * 1.28 + Y * 0.48, size)
      for (let l = 0; l < 7; l++) {
        const v = m.rand() * tau,
          rad = size * (0.12 + m.rand() * 0.38)
        m.blob(
          col,
          X + 0.64 * size * Math.cos(v),
          Y * 0.61 + size * 0.31,
          Z + 0.66 * size * Math.sin(v),
          rad,
          1.51 * rad,
          rad,
          0.53 + 0.74 * m.rand(),
        )
      }
      if (m.rand() > 0.65 && Y > 0.29) {
        for (let k = 0; k < 25; k++) {
          const rad = (0.079 + m.rand() * 0.23) * size
          m.blob(
            leaves[k % 5],
            X + (m.rand() - 0.5) * size,
            Y * 0.82 + size + (m.rand() - 0.25) * size * 0.28,
            Z + (m.rand() - 0.5) * size,
            rad,
            rad * 0.92,
            rad,
          )
        }
      }
    }
  }
  return m.finish()
}
