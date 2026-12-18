import * as T from 'three'
import type { Finish } from '../finish'
import { pi, tau, type XYZ } from '../sculpt'
import { Yard, teal, red, slab, navy, steel, snow, dark } from './buildings'
import { capsule } from './rail'
import type { CameraCommand, Projection, ViewState, Viewport } from './render'
import { assignment } from './sectionState'
import type { Frame } from './model'

const bone = '#e2e6e3',
  rim = '#b7c4c9',
  zinc = '#82969c',
  iron = '#3b505d',
  ink = '#162a34',
  black = '#0c1922',
  brass = '#f9b52c',
  oxide = '#ae5425'
const entry = -7.22,
  out = 7.22,
  machine = 1.16,
  hold = -2.94,
  gauge = 1.28
const at = (angle: number, r: number, y: number): XYZ => [r * Math.sin(angle), y, -r * Math.cos(angle)]
const trackZ = (i: number) => (i ? gauge : -gauge)
const clamp = T.MathUtils.clamp
const full: [number, number] = [-pi, pi]
const arch: [number, number] = [-1.112, 1.112]

// Sectioned, concentric wall profiles. Each strip is a real four-sided
// solid, including the end face exposed when the wall is cut away.
function arc(
  m: Yard,
  c: string,
  inner: number,
  outer: number,
  lo: number,
  hi: number,
  range: [number, number] = full,
  n = Math.ceil((range[1] - range[0]) * 22),
) {
  const [from, to] = range
  for (let i = 0; i < n; i++) {
    const a = from + ((to - from) * i) / n,
      b = from + ((to - from) * (i + 1)) / n
    const l = at(a, inner, lo),
      r = at(b, inner, lo),
      L = at(a, outer, lo),
      R = at(b, outer, lo)
    const u = at(a, inner, hi),
      v = at(b, inner, hi),
      U = at(a, outer, hi),
      V = at(b, outer, hi)
    m.quad(c, u, v, V, U)
    m.quad(c, l, L, R, r, 0.65)
    m.quad(c, l, r, v, u, 0.88)
    m.quad(c, R, L, U, V, 0.86)
    if (!i) m.quad(c, l, u, U, L)
    if (i === n - 1) m.quad(c, r, R, V, v)
  }
}
function socket(m: Yard, x: number, y: number, z: number, r = 0.052) {
  m.cylinder(steel, x, y, z, r, r, 0.026, 10)
  m.cylinder(ink, x, y + 0.019, z, r * 0.66, r * 0.66, 0.019, 6)
}
function handrail(m: Yard, points: XYZ[], h = 0.43) {
  for (let i = 0; i < points.length; i++) {
    const p = points[i],
      a = points[i - 1],
      top: XYZ = [p[0], p[1] + h, p[2]]
    m.pipe(zinc, p, top, 0.022)
    m.cylinder(iron, p[0], p[1] + 0.027, p[2], 0.044, 0.061, 0.055, 8)
    if (a)
      for (const k of [1, 0.48])
        m.pipe(
          k === 1 ? brass : rim,
          [a[0], a[1] + k * h, a[2]],
          [p[0], p[1] + k * h, p[2]],
          k === 1 ? 0.028 : 0.015,
        )
  }
}
function grate(m: Yard, x: number, y: number, z: number, w: number, d: number) {
  m.box(ink, x, y, z, w, 0.037, d)
  const n = Math.ceil(w / 0.096)
  for (let j = 0; j < n; j++)
    m.box(zinc, x + w * ((j + 0.5) / n - 0.5), y + 0.023, z, 0.027, 0.023, d - 0.035)
  for (const k of [-0.5, 0.5]) m.box(steel, x, y + 0.026, z + k * d, w + 0.051, 0.042, 0.038)
}
function stripe(m: Yard, x: number, y: number, z: number, w: number, length = 0.19) {
  m.box(ink, x, y, z, w, 0.022, length)
  for (let i = 0; i < Math.floor(w / 0.276); i++) {
    const a = x - w / 2 + 0.276 * i + 0.02
    m.quad(
      brass,
      [a, y + 0.013, z + length / 2],
      [a + 0.14, y + 0.013, z + length / 2],
      [a + 0.25, y + 0.013, z - length / 2],
      [a + 0.11, y + 0.013, z - length / 2],
    )
  }
}
function arrow(m: Yard, x: number, y: number, z: number, c = bone) {
  for (const side of [-1, 1])
    m.beam(c, [x - 0.087, y, z + side * 0.175], [x + 0.052, y, z], 0.043, 0.042)
}
function plinth() {
  const m = new Yard()
  // Cut through the slab to expose the cable chase and its steel ring.
  m.cylinder(black, 0, -0.795, 0, 5.64, 5.46, 0.24, 112)
  m.cylinder(iron, 0, -0.593, 0, 5.84, 5.72, 0.201, 112)
  m.cylinder(ink, 0, -0.315, 0, 5.62, 5.63, 0.526, 112)
  m.cylinder('#88989d', 0, -0.08, 0, 5.86, 5.91, 0.157, 112)
  m.cylinder('#bcc4c0', 0, -0.011, 0, 5.66, 5.66, 0.026, 112)
  arc(m, bone, 5.73, 5.985, -0.224, -0.032)
  arc(m, rim, 5.66, 5.92, -0.639, -0.537)
  arc(m, dark, 5.46, 5.64, -0.845, -0.783)
  arc(m, steel, 5.56, 5.7, -0.017, 0.026)
  for (let i = 0; i < 54; i++) {
    const a = (i * tau) / 54
    m.box(zinc, ...at(a, 5.706, -0.385), 0.083, 0.32, 0.175, [0, -a, 0])
    if (i % 3 === 0) {
      m.box(slab, ...at(a, 5.835, -0.401), 0.215, 0.469, 0.177, [0, -a, 0])
      m.box(iron, ...at(a, 5.922, -0.43), 0.116, 0.169, 0.04, [0, -a, 0])
    }
    if (Math.abs(Math.cos(a)) > 0.422) socket(m, ...at(a, 5.803, -0.018), 0.045)
  }
  for (const r of [5.68, 5.738, 5.792]) {
    const y = -0.401 + (r - 5.74) * 1.53
    arc(m, r > 5.77 ? oxide : zinc, r, r + 0.043, y, y + 0.043)
  }
  for (let k = -5; k <= 5; k++) {
    const span = Math.sqrt(5.56 ** 2 - k * k) * 2
    m.box('#87969a', k, 0.005, 0, 0.013, 0.005, span)
    m.box('#788991', 0, 0.005, k, span, 0.005, 0.013)
  }
  // Bay windows, deep mullions and a walkable ring below the cut edge.
  arc(m, iron, 5.48, 5.89, -0.04, 0.42, arch)
  arc(m, bone, 5.48, 5.96, 0.29, 0.55, arch)
  for (let i = 0; i < 24; i++) {
    const a = arch[0] + ((i + 0.5) * 2.224) / 24
    const d: [number, number] = [a - 0.04633, a + 0.04633]
    arc(m, ['#2a5260', '#2a6671', '#1b4857', '#225360'][i % 4], 5.64, 5.685, 0.53, 2.018, d, 3)
    for (const j of [0, 1]) {
      const t = a - (j ? 0.044 : 0)
      m.box(j ? zinc : iron, ...at(t, 5.616, 1.249), j ? 0.056 : 0.026, 1.525, 0.081, [0, -t, 0])
    }
    m.box('#59909a', ...at(a, 5.606, 1.807), 0.36, 0.018, 0.04, [0, -a, 0])
    m.box('#89bfbb', ...at(a + 0.027, 5.602, 1.372), 0.016, 0.584, 0.031, [0, -a, 0])
  }
  for (const j of [0.564, 1.55, 1.945]) arc(m, steel, 5.556, 5.822, j, j + 0.052, arch)
  arc(m, bone, 5.33, 5.983, 1.976, 2.22, arch)
  arc(m, '#eaece7', 5.27, 6.006, 2.2, 2.277, arch)
  arc(m, iron, 5.464, 5.742, 2.277, 2.306, arch)
  arc(m, rim, 5.525, 5.578, 2.306, 2.354, arch)
  arc(m, steel, 5.688, 5.77, 2.306, 2.343, arch)
  arc(m, '!#fff6d5', 5.368, 5.413, 1.945, 1.973, arch)
  for (let j = 0; j <= 12; j++) {
    const a = arch[0] + (j * 2.224) / 12
    m.box(bone, ...at(a, 5.406, 1.08), 0.116, 2.166, 0.214, [0, -a, 0])
    m.box(steel, ...at(a, 5.287, 1.08), 0.044, 2.088, 0.046, [0, -a, 0])
    for (const h of [1.886, 0.188]) m.box(iron, ...at(a, 5.375, h), 0.19, 0.194, 0.29, [0, -a, 0])
    for (const r of [5.375, 5.88]) socket(m, ...at(a, r, 2.29), 0.045)
    if (j % 2 === 0) {
      m.beam(zinc, at(a, 5.32, 1.52), at(a, 4.87, 1.948), 0.066, 0.102)
      m.box(bone, ...at(a, 5.021, 1.961), 0.124, 0.143, 0.782, [0, -a, 0])
      m.box('!#fff5d9', ...at(a, 4.723, 1.878), 0.117, 0.041, 0.239, [0, -a, 0])
    }
  }
  for (const s of [-1, 1]) {
    const a = arch[s === 1 ? 1 : 0]
    m.box(slab, ...at(a, 5.67, 1.13), 0.225, 2.27, 0.591, [0, -a, 0])
    m.box(iron, ...at(a + s * 0.024, 5.675, 1.15), 0.061, 1.968, 0.364, [0, -a, 0])
    for (let i = 0; i < 3; i++) {
      const r = 5.56 + 0.12 * i
      m.pipe(i === 0 ? brass : steel, at(a + s * 0.03, r, 0.204), at(a + s * 0.03, r, 2.02), 0.031)
    }
  }
  // A low section through the front shell leaves the switch gear visible.
  const front: [number, number] = [2.028, tau - 2.028]
  arc(m, iron, 5.361, 5.844, 0, 0.15, front)
  arc(m, rim, 5.532, 5.86, 0.15, 0.328, front)
  arc(m, bone, 5.36, 5.988, 0.308, 0.412, front)
  arc(m, '#677e8c', 5.526, 5.734, 0.412, 0.441, front)
  for (let i = 0; i < 25; i++) {
    const a = front[0] + ((front[1] - front[0]) * i) / 24
    m.box(bone, ...at(a, 5.622, 0.45), 0.061, 0.03, 0.248, [0, -a, 0])
    socket(m, ...at(a, 5.827, 0.434), 0.04)
  }
  return m.finish()
}

function infrastructure() {
  const m = new Yard()
  // A glazed operator booth with an offset steel stair. No ceiling over
  // the rail pits: the removed half is the actual camera opening.
  m.box(iron, 0.24, 0.31, -3.926, 4.025, 0.6, 1.475)
  m.box(slab, 0.24, 0.624, -3.825, 4.12, 0.127, 1.757)
  for (let j = 0; j < 9; j++) {
    m.box(zinc, -1.46 + j * 0.42, 0.298, -3.17, 0.359, 0.49, 0.08)
    m.box(dark, -1.464 + j * 0.42, 0.479, -3.122, 0.261, 0.051, 0.027)
    m.box(snow, -1.594 + j * 0.42, 0.32, -3.114, 0.016, 0.126, 0.023)
  }
  m.box(ink, 0.385, 1.084, -4.029, 3.177, 0.81, 1.06)
  m.box('#145465', 0.374, 1.201, -3.475, 3.189, 0.774, 0.103)
  for (let i = 0; i < 8; i++) {
    const x = -1.178 + 0.451 * i
    m.box(slab, x, 1.254, -3.384, 0.039, 0.879, 0.092)
    if (i === 7) continue
    m.box('#479498', x + 0.211, 1.488, -3.41, 0.389, 0.036, 0.042)
    m.box('#6099a1', x + 0.303, 1.23, -3.414, 0.022, 0.358, 0.038, [0, 0, -0.27])
    m.box('#1f3946', x + 0.19, 1.003, -3.396, 0.288, 0.153, 0.066)
    m.box(i % 3 ? '#659da2' : '#d4b681', x + 0.19, 1.03, -3.36, 0.148, 0.031, 0.014)
  }
  for (const y of [0.889, 1.368, 1.581]) m.box(bone, 0.389, y, -3.392, 3.22, 0.04, 0.09)
  m.box(bone, 0.382, 1.694, -3.924, 3.502, 0.17, 1.302)
  m.box(iron, 0.376, 1.788, -3.937, 3.193, 0.038, 1.044)
  for (let i = 0; i < 14; i++) m.box(zinc, -1.089 + i * 0.224, 1.824, -3.937, 0.198, 0.038, 1.032)
  m.box('!#fff0bd', 0.382, 1.601, -3.293, 3.27, 0.025, 0.03)
  handrail(m, [
    [-1.746, 0.691, -2.996],
    [-1.185, 0.691, -2.996],
    [-0.441, 0.691, -2.996],
    [0.313, 0.691, -2.996],
    [1.08, 0.691, -2.996],
    [1.73, 0.691, -2.996],
    [2.248, 0.691, -2.996],
  ])
  for (let i = 0; i < 6; i++) {
    const x = -2.9 + i * 0.191,
      h = 0.098 + i * 0.113
    m.box(iron, x, h / 2, -3.277, 0.197, h, 0.638)
    m.box(slab, x, h, -3.277, 0.205, 0.045, 0.678)
    m.box(brass, x - 0.084, h + 0.026, -3.277, 0.034, 0.015, 0.614)
  }
  for (const z of [-2.943, -3.6])
    handrail(
      m,
      [
        [-2.98, 0.123, z],
        [-2.45, 0.414, z],
        [-1.834, 0.69, z],
      ],
      0.388,
    )
  // Two coolant loops pass through the exposed service trench. A pump,
  // shutoff valves and couplings make the paths legible from above.
  for (const side of [-1, 1]) {
    for (const [j, c] of [slab, iron, '#3b827d'].entries()) {
      const x = side * (3.206 + j * 0.234),
        z = -(3.765 - j * 0.205)
      const h = 1.346 + j * 0.086
      m.bend(
        c,
        [
          [x, 0.041, -2.44],
          [x, 0.947, -2.44],
          [x, 1.217, -2.57],
          [x, h, z + 0.224],
          [x * 0.938, h, z],
          [side * 2.66, h, z - 0.379],
          [side * 2.506, 0.909, z - 0.458],
          [side * 2.53, 0.088, z - 0.503],
        ],
        0.078,
      )
      for (const y of [0.227, 0.834]) m.cylinder(zinc, x, y, -2.44, 0.101, 0.101, 0.082, 12)
      m.cylinder(j === 0 ? brass : steel, x, 0.677, -2.44, 0.088, 0.088, 0.082, 12)
    }
    for (let i = 0; i < 2; i++) {
      const x = side * (4.456 - i * 0.279),
        z = -2.398 - i * 0.214
      m.cylinder(i ? '#b34b27' : rim, x, 0.454, z, 0.147, 0.147, 0.87, 16)
      m.cylinder(iron, x, 0.918, z, 0.082, 0.133, 0.093, 12)
      m.cylinder(brass, x, 1.011, z, 0.077, 0.071, 0.063, 12)
      m.cylinder(bone, x, 0.499, z, 0.158, 0.158, 0.145, 16)
    }
  }
  // Floor access covers and the exposed return duct, not extra processing slots.
  for (const s of [-1, 1]) {
    const x = s * 2.623
    m.box(iron, x, 0.043, 3.077, 2.03, 0.084, 1.288)
    for (let k = 0; k < 5; k++) {
      m.box('#99a8a8', x - 0.812 + 0.406 * k, 0.092, 3.073, 0.39, 0.056, 1.23)
      for (const dir of [-1, 1]) socket(m, x - 0.817 + 0.406 * k, 0.126, 3.073 + 0.492 * dir, 0.029)
    }
    grate(m, x, 0.139, 3.35, 1.858, 0.321)
    m.box(bone, x, 0.141, 2.689, 1.923, 0.029, 0.035)
    const boxX = s * 4.081
    m.box(bone, boxX, 0.341, 2.798, 0.584, 0.686, 0.644)
    m.box(iron, boxX, 0.396, 3.127, 0.493, 0.449, 0.067)
    for (let k = 0; k < 5; k++) m.box(steel, boxX, 0.244 + k * 0.069, 3.167, 0.403, 0.032, 0.093)
    for (const y of [0.082, 0.642]) m.box(zinc, boxX, y, 2.802, 0.643, 0.066, 0.685)
    m.box(brass, boxX, 0.719, 2.841, 0.258, 0.052, 0.19)
    m.bend(
      s === 1 ? oxide : steel,
      [
        [boxX, 0.271, 2.603],
        [s * 4.3, 0.191, 2.297],
        [s * 4.449, 0.162, 1.803],
        [s * 4.49, 0.125, 1.59],
      ],
      0.055,
    )
  }
  m.box(ink, 0, 0.056, 3.473, 3.07, 0.096, 1.702)
  for (let i = 0; i < 4; i++) {
    const z = 2.875 + i * 0.374
    m.pipe([zinc, '#4a9892', rim, oxide][i], [-1.632, 0.194, z], [1.632, 0.194, z], 0.111, 12)
    for (const x of [-1.279, -0.182, 0.992]) {
      m.pipe(iron, [x, 0.194, z], [x + 0.081, 0.194, z], 0.143, 12)
      m.pipe(rim, [x + 0.026, 0.194, z], [x + 0.061, 0.194, z], 0.155, 12)
    }
  }
  for (let j = 0; j < 2; j++) grate(m, (j ? 1 : -1) * 1.186, 0.35, 3.473, 0.581, 1.714)
  for (const z of [2.521, 4.367]) m.box(bone, 0, 0.224, z, 3.142, 0.413, 0.091)
  for (const dir of [-1, 1]) {
    const points: XYZ[] = []
    for (let i = 0; i < 6; i++) points.push(at(pi + dir * (0.051 + i * 0.136), 4.904, 0.081))
    handrail(m, points, 0.37)
    for (const i of [1, 4]) {
      const p = points[i]
      m.box(steel, p[0], 0.136, p[2], 0.224, 0.157, 0.142)
    }
  }
  return m.finish()
}

// The datum of a rail is the top of the running surface. Both turnout
// branches and straight rails are generated from the same spline.
const railY = 0.19
function road(m: Yard, nodes: [number, number][], ties = true) {
  const curve = new T.CatmullRomCurve3(nodes.map(([x, z]) => new T.Vector3(x, railY, z)))
  const length = curve.getLength(),
    n = Math.ceil(length * 4.84)
  const local = (t: number, z: number, y: number): XYZ => {
    const pos = curve.getPointAt(t),
      dir = curve.getTangentAt(t)
    return [pos.x - dir.z * z, y, pos.z + dir.x * z]
  }
  for (let j = 0; j < n; j++) {
    const a = j / n,
      b = (j + 1) / n
    for (const s of [-1, 1]) {
      for (const [c, x, y, w] of [
        [iron, 0.36, 0.143, 0.084],
        ['#e4e7df', 0.36, 0.189, 0.052],
        [steel, 0.512, 0.093, 0.04],
      ] as const)
        m.beam(c, local(a, x * s, y), local(b, x * s, y), w)
      if (ties) m.box(iron, ...local(a, s * 0.361, 0.108), 0.115, 0.056, 0.21)
    }
    if (ties) {
      m.beam('#515d64', local(a, -0.534, 0.069), local(a, 0.534, 0.069), 0.09, 0.085)
      if (j % 2 === 0) m.beam(rim, local(a, -0.064, 0.121), local(a, 0.064, 0.121), 0.049, 0.058)
    }
  }
}
function tracks() {
  const m = new Yard()
  for (const side of [-1, 1])
    for (const j of [0, 1]) {
      const z = trackZ(j),
        x = side * 6.95
      m.box(iron, x, -0.378, z, 3.51, 0.381, 1.512)
      m.box(zinc, x, -0.114, z, 3.64, 0.233, 1.711)
      m.box('#344754', x, 0.018, z, 3.55, 0.033, 1.18)
      m.box(ink, side * 8.664, -0.246, z, 0.21, 0.659, 1.708)
      for (const d of [-1, 1]) {
        m.box(bone, x, -0.124, z + d * 0.79, 3.651, 0.395, 0.172)
        m.box(brass, x, 0.062, z + d * 0.655, 3.542, 0.025, 0.046)
        for (let i = 0; i < 11; i++)
          m.box(steel, side * (5.722 + i * 0.274), -0.141, z + d * 0.89, 0.046, 0.289, 0.061)
        if (d === 1)
          handrail(
            m,
            Array.from(
              { length: 5 },
              (_, i) => [side * (5.917 + i * 0.666), 0.074, z + d * 0.819] as XYZ,
            ),
            0.321,
          )
      }
      stripe(m, side * 8.326, 0.063, z - 0.001, 0.289, 0.98)
      if (side > 0 || j === 0)
        road(m, [
          [5.267 * side, z],
          [8.501 * side, z],
        ])
      else
        road(m, [
          [-8.501, z],
          [-5.44, z],
        ])
      for (const k of [-1, 1]) m.box('#b1c0c7', side * 8.618, 0.189, z + k * 0.397, 0.115, 0.342, 0.206)
    }
  road(m, [
    [-5.295, -gauge],
    [5.284, -gauge],
  ])
  for (const x of [-4.978, -4.665, -1.946, 3.84, 4.16]) arrow(m, x, 0.109, -gauge, brass)
  return m.finish()
}

// The transfer bridge at the left of the machine carries a waiting wagon
// sideways. Its position is the DB allocation, never an added travel time.
function configuration(count: number, waiting: boolean) {
  const m = new Yard()
  if (count === 2) {
    road(m, [
      [-5.47, gauge],
      [5.31, gauge],
    ])
    for (const x of [-4.978, -4.665, -1.946, 3.84, 4.16]) arrow(m, x, 0.11, gauge, brass)
  } else {
    // Only the fitted working track continues to the exit switch.
    road(m, [
      [2.753, -gauge],
      [3.294, -gauge + 0.168],
      [3.97, -0.344],
      [4.482, 0.947],
      [5.291, gauge],
    ])
    if (waiting) {
      road(m, [
        [-5.49, gauge],
        [-4.21, gauge],
        [-1.733, gauge],
        [-1.241, 1.04],
        [-0.71, 0.131],
        [-0.24, -1.024],
        [0.395, -gauge],
      ])
      m.box('#384650', hold, 0.036, gauge, 3.404, 0.056, 1.517)
      for (const s of [-1, 1]) {
        const z = gauge + 0.772 * s
        m.box('#b47d26', hold, 0.123, z, 3.556, 0.228, 0.239)
        m.box(brass, hold, 0.25, z, 3.556, 0.041, 0.211)
        stripe(m, hold, 0.277, z, 3.431, 0.154)
        m.box('#f6e1b1', hold, 0.22, z - 0.111 * s, 3.511, 0.04, 0.045)
      }
      for (const x of [-4.716, -1.417]) {
        m.box(iron, x, 0.14, gauge, 0.107, 0.229, 1.504)
        for (const s of [-1, 1]) {
          m.cylinder(ink, x, 0.39, gauge + s * 0.75, 0.057, 0.086, 0.617)
          m.cylinder('!#ffc864', x, 0.739, gauge + s * 0.75, 0.065, 0.051, 0.121, 12)
        }
      }
      handrail(
        m,
        [
          [-4.467, 0.24, 2.139],
          [-3.808, 0.24, 2.139],
          [-3.137, 0.24, 2.139],
          [-2.466, 0.24, 2.139],
          [-1.67, 0.24, 2.139],
        ],
        0.312,
      )
    } else {
      // Blanking plates cover the unused track. There is no parking position.
      for (let i = 0; i < 6; i++) {
        const x = -4.386 + i * 0.596
        m.box(rim, x, 0.033, 1.255, 0.573, 0.06, 1.448)
        for (const z of [0.73, 1.8]) socket(m, x, 0.069, z, 0.039)
        m.box(steel, x, 0.065, 1.314, 0.136, 0.023, 0.044)
      }
      m.box(iron, -5.201, 0.172, gauge, 0.234, 0.334, 1.506)
      for (const s of [-1, 1]) m.box(steel, -5.303, 0.344, gauge + s * 0.397, 0.168, 0.293, 0.251)
    }
    for (const z of [0.739, 1.998]) m.box(steel, 1.289, 0.017, z, 2.82, 0.021, 0.031)
    for (let i = 0; i < 4; i++)
      m.box('#e6e5db', 0.195 + 0.699 * i, 0.023, 1.402, 0.104, 0.021, 0.55, [0, -0.42, 0])
  }
  return m.finish()
}
function berth(slot: number) {
  const m = new Yard()
  m.box(ink, 0, 0.032, 0, 3.346, 0.046, 1.676)
  for (const s of [-1, 1]) {
    const z = s * 0.786
    // Longitudinal bearing beds, stop pins, rack and live mechanical reader.
    m.box(iron, 0, 0.131, z, 3.445, 0.223, 0.332)
    m.box(rim, 0, 0.244, z, 3.457, 0.074, 0.223)
    m.box(snow, 0, 0.287, z, 3.457, 0.027, 0.097)
    m.box(steel, 0, 0.176, z + s * 0.186, 3.42, 0.153, 0.074)
    m.box(brass, 0, 0.222, z + s * 0.202, 3.42, 0.04, 0.082)
    for (const x of [-1.631, 1.631]) {
      m.round(bone, x, 0.337, z, 0.328, 0.651, 0.39, 0.067)
      m.box(iron, x, 0.377, z + s * 0.211, 0.243, 0.359, 0.06)
      m.box(dark, x, 0.629, z, 0.229, 0.187, 0.31)
      m.box(brass, x, 0.724, z, 0.219, 0.035, 0.303)
      for (let k = -1; k <= 1; k++)
        m.box(steel, x + 0.062 * k, 0.341, z + s * 0.244, 0.025, 0.238, 0.024)
    }
    for (let i = 0; i < 19; i++)
      m.box(zinc, -1.384 + i * 0.153, 0.296, z + 0.093 * s, 0.038, 0.048, 0.085)
    for (const x of [-1.042, 1.042]) m.box('#e3c068', x, 0.053, 0.586 * s, 0.69, 0.04, 0.044)
    stripe(m, 0, 0.043, s * 1.079, 3.47, 0.128)
  }
  const g = m.finish()
  g.position.set(machine, 0, trackZ(slot))
  return g
}
function reader() {
  const m = new Yard()
  for (const s of [-1, 1]) {
    m.box(dark, 0, 0.358, s * 0.803, 0.426, 0.157, 0.241)
    m.box('#9eaaab', 0, 0.833, s * 0.803, 0.237, 1.05, 0.223)
    m.box(iron, 0, 0.883, s * 0.928, 0.092, 0.879, 0.059)
    m.box(brass, 0, 1.288, s * 0.803, 0.251, 0.168, 0.253)
    m.box(steel, -0.156, 0.889, s * 0.803, 0.049, 0.604, 0.102)
    m.box(zinc, 0, 1.44, s * 0.881, 0.272, 0.155, 0.121)
  }
  m.round(bone, 0, 1.539, 0, 0.301, 0.173, 1.943, 0.052)
  m.box(iron, 0, 1.638, 0, 0.197, 0.033, 1.637)
  m.box(rim, 0, 1.394, -0.066, 0.318, 0.161, 0.754)
  m.box(snow, 0, 1.287, -0.066, 0.242, 0.062, 0.442)
  m.box(ink, 0.005, 1.255, -0.066, 0.239, 0.044, 0.323)
  return m.finish()
}
function wagon(color: string) {
  const vehicle = capsule(color)
  const m = new Yard()
  // More of the same car is visible here, including the coupler, wheel
  // hubs, roof latches and the small recessed passenger-side door.
  for (const s of [-1, 1]) {
    m.box(color, s * 0.332, 0.207, 0, 0.027, 0.133, 1.228)
    for (const z of [-0.49, 0.49]) {
      m.cylinder(zinc, s * 0.315, 0.086, z, 0.061, 0.061, 0.02, 16, [0, 0, pi / 2])
      m.cylinder(dark, s * 0.328, 0.086, z, 0.033, 0.033, 0.018, 12, [0, 0, pi / 2])
    }
    for (const z of [-0.589, -0.429, 0.391, 0.55]) {
      m.box('#b2e4e6', s * 0.348, 0.519, z, 0.013, 0.013, 0.109)
    }
    m.box(ink, 0, 0.104, 0.866 * s, 0.112, 0.07, 0.097)
    m.box(steel, 0, 0.124, 0.912 * s, 0.162, 0.035, 0.046)
    m.box(color, s * 0.252, 0.709, -0.11, 0.034, 0.032, 0.95)
    for (const z of [-0.549, 0.287]) m.box(bone, s * 0.191, 0.727, z, 0.067, 0.031, 0.073)
  }
  vehicle.add(m.finish())
  vehicle.rotation.y = pi / 2
  vehicle.scale.setScalar(1.374)
  return vehicle
}
function gate(c: string) {
  const m = new Yard()
  m.box(bone, 0, 0.563, 0, 0.112, 0.145, 1.492)
  for (let i = 0; i < 6; i++)
    m.box(c, -0.005, 0.564, -0.643 + 0.245 * i, 0.13, 0.149, 0.124, [0.19, 0, 0])
  for (const k of [-1, 1]) {
    m.box(iron, 0, 0.332, 0.725 * k, 0.212, 0.666, 0.193)
    m.box(bone, 0, 0.528, 0.725 * k, 0.247, 0.286, 0.197)
    m.cylinder('!#ff472d', 0, 0.752, 0.725 * k, 0.065, 0.077, 0.134)
  }
  return m.finish()
}
function failureEmblem(expired: boolean) {
  const m = new Yard()
  const paint = '!#c3341e'
  m.cylinder(ink, 0, 0, -0.04, 0.324, 0.324, 0.088, 32, [pi / 2, 0, 0])
  m.cylinder('!#fff6da', 0, 0, 0.016, 0.304, 0.304, 0.036, 32, [pi / 2, 0, 0])
  m.cylinder(paint, 0, 0, 0.04, 0.274, 0.274, 0.023, 32, [pi / 2, 0, 0])
  if (expired) {
    m.add(new T.TorusGeometry(0.177, 0.021, 6, 28), '!#fff', 0, 0, 0.063)
    m.beam('!#fff', [0, 0.139, 0.062], [0, -0.008, 0.062], 0.035)
    m.beam('!#fff', [-0.007, 0.003, 0.062], [0.091, -0.059, 0.062], 0.036)
  } else {
    for (const s of [-1, 1])
      m.beam('!#fff', [s * -0.135, 0.135, 0.064], [s * 0.135, -0.135, 0.064], 0.058)
  }
  const g = m.finish()
  g.rotation.x = -0.408
  g.position.set(-5.632, 0.912, gauge + 0.096)
  return g
}
function signal(selected: boolean) {
  const m = new Yard()
  for (const s of [-1, 1]) {
    for (const x of [-1.407, 1.407]) {
      m.box(selected ? '!#56f9ca' : '#2b4c53', x, 0.345, s * 0.783, 0.231, 0.067, 0.116)
      m.box(selected ? '!#71fad5' : '#39505c', x, 0.171, s * 1.017, 0.311, 0.056, 0.021)
    }
  }
  return m.finish()
}
function panel(text: string, w: number, h: number, color: string, fore: string, weight = 710) {
  // Labels are printed on the metal plate. Use the embedded font at high
  // sampling density. It stays on the part when the user rotates the view.
  const paper = document.createElement('canvas')
  paper.width = 512
  paper.height = Math.round((512 * h) / w)
  const g = paper.getContext('2d')!
  g.fillStyle = color
  g.fillRect(0, 0, paper.width, paper.height)
  g.fillStyle = fore
  g.textBaseline = 'middle'
  g.textAlign = 'center'
  g.font = weight + ' ' + Math.round(paper.height * 0.742) + 'px Pretendard, sans-serif'
  g.fillText(text, paper.width / 2, paper.height * 0.532, paper.width * 0.944)
  const map = new T.CanvasTexture(paper)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map }))
}
function sign(text: string, x: number, z: number, optional = false) {
  const g = new T.Group()
  g.position.set(x, 0.014, z)
  const label = panel(
    text,
    1.95,
    0.508,
    optional ? '#ffd05c' : '#123540',
    optional ? '#212d32' : '#f9ffff',
  )
  label.rotation.x = -0.79
  label.position.set(0, 0.298, 0.155)
  const m = new Yard()
  m.box(iron, 0, 0.16, -0.014, 2.043, 0.263, 0.33)
  m.box(iron, 0, 0.252, 0.109, 2.042, 0.568, 0.071, [-0.79, 0, 0])
  g.add(m.finish(), label)
  return g
}

function paint() {
  const coat = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.57,
    metalness: 0.086,
    side: T.DoubleSide,
  })
  coat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 wall;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nwall=(modelMatrix*vec4(position,1.)).xyz;',
      )
    shader.fragmentShader =
      'varying vec3 wall;\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
      #include <color_fragment>
      vec3 pigment=diffuseColor.rgb;
      bool glazing=pigment.g>pigment.r*2.6 && pigment.b>pigment.g && pigment.b<.36;
      bool bare=abs(pigment.r-pigment.b)<.135 && pigment.r<.59;
      vec3 grain=floor(wall*146.);
      float grit=fract(sin(dot(grain,vec3(18.77,36.2,9.22)))*27138.13);
      float stone=smoothstep(.45,.64,pigment.r)*(1.-smoothstep(.03,.16,abs(wall.y)));
      diffuseColor.rgb*=1.+(.068+.12*stone)*(grit-.5);
      diffuseColor.rgb*=1.-.15*(1.-smoothstep(0.,.7,wall.y));
    `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
      vec3 refl=reflect(vec3(0.,0.,-1.),normalize(normal));
      float rim=pow(abs(refl.x*.561+refl.y*.819),8.);
      float top=pow(max(0.,dot(refl,normalize(vec3(-.52,.4,.61)))),12.);
      if(glazing){
        outgoingLight+=vec3(.11,.218,.238)*(.1+rim+top);
        outgoingLight+=vec3(.106,.147,.151)*smoothstep(.925,.95,fract((wall.x+wall.y*.5)*.86));
      }else if(bare){
        outgoingLight+=vec3(.124,.177,.198)*(rim*.42+top*.67);
      }
      #include <opaque_fragment>
    `,
        )
  }
  return coat
}
function equipment() {
  const root = new T.Group()
  const cars = [wagon(teal), wagon(red)]
  const dock = [berth(0), berth(1)]
  const bridge = [reader(), reader()]
  const off = [signal(false), signal(false)],
    on = [signal(true), signal(true)]
  const stop = gate('#dd3c25')
  const refusal = failureEmblem(false),
    expired = failureEmblem(true)
  stop.position.set(-5.806, 0, gauge)
  const labels = [
    sign('처리  01', machine, -0.198),
    sign('처리  02', machine, gauge + 1.117),
    sign('대기', hold, 2.304, true),
  ]
  const routes = [configuration(1, false), configuration(1, true), configuration(2, false)]
  root.add(...cars, ...dock, ...bridge, ...on, ...off, ...labels, stop, refusal, expired, ...routes)
  function update(f: Frame): XYZ[] {
    const assigned = assignment(f)
    const layout = f.slots === 2 ? 2 : f.seats ? 1 : 0
    routes.forEach((line, n) => (line.visible = n === layout))
    stop.visible = f.rejected || f.timeout
    refusal.visible = f.rejected
    expired.visible = f.timeout
    labels[2].visible = !!f.seats
    // The second bridge obscures the front edge of the first pit. With
    // two slots, put both plates beside the respective incoming tracks.
    labels[0].position.x = layout === 2 ? -2.572 : machine
    labels[1].position.x = -2.572
    for (const i of [0, 1]) {
      const valid = i < f.slots,
        flow = assigned.work[i],
        active = valid && flow !== null
      const pct = active ? assigned.vehicles[flow].progress : 0
      labels[i].visible = dock[i].visible = bridge[i].visible = valid
      on[i].visible = active
      off[i].visible = valid && !active
      on[i].position.copy(dock[i].position)
      off[i].position.copy(dock[i].position)
      // A carriage advances under the reader only during the actual visit.
      bridge[i].position.set(machine + (active ? 1.29 - 2.58 * pct : 1.684), 0, trackZ(i))
    }
    return assigned.vehicles.map(({ phase, route, slot, progress, approach }, i) => {
      const car = cars[i]
      let x = entry,
        z = trackZ(route)
      car.visible = phase !== 'ready' && phase !== 'pay'
      if (phase === 'move') {
        x = -8.084 + 0.976 * approach
      } else if (phase === 'work') {
        x = machine - 0.168 + 0.336 * progress
        z = trackZ(slot)
      } else if (phase === 'wait') {
        x = hold
        z = gauge
      } else if (phase === 'done') {
        x = out
      } else if (phase === 'timeout' || phase === 'rejected') {
        x = entry
        z = gauge
      }
      car.position.set(x, railY + 0.031, z)
      return [x, car.visible ? 1.302 : 0.56, z]
    })
  }
  return { root, update }
}

export function section(r: T.WebGLRenderer, finish: Finish) {
  const scene = new T.Scene()
  const cam = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 800)
  const key = new T.DirectionalLight('#fff1d8', 2.546)
  key.position.set(-6, 14, 6)
  key.castShadow = true
  key.shadow.mapSize.setScalar(Math.min(2048, r.capabilities.maxTextureSize))
  Object.assign(key.shadow.camera, { left: -10, right: 10, bottom: -10, top: 10, near: 0.22, far: 44 })
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.normalBias = 0.013
  key.shadow.bias = -0.000119
  const fill = new T.DirectionalLight('#a9dbff', 1.128)
  fill.position.set(7, 6, -4)
  r.shadowMap.enabled = true
  r.shadowMap.type = T.PCFSoftShadowMap
  r.shadowMap.autoUpdate = false
  const floor = new T.Mesh(
    new T.PlaneGeometry(348, 348),
    new T.MeshStandardMaterial({ color: '#192d39', roughness: 0.95 }),
  )
  floor.rotation.x = -pi / 2
  floor.receiveShadow = true
  floor.position.y = -0.928
  floor.material.onBeforeCompile = (s) => {
    s.vertexShader =
      'varying vec2 pos;\n' +
      s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\npos=position.xy;')
    s.fragmentShader =
      'varying vec2 pos;\n' +
      s.fragmentShader.replace(
        '#include <color_fragment>',
        `
      #include <color_fragment>
      float dust=fract(sin(dot(floor(pos*96.),vec2(8.379,11.372)))*45445.);
      float radius=length(pos);
      diffuseColor.rgb*=mix(1.28,.34,smoothstep(5.,16.,radius))*(.91+.18*dust);
      diffuseColor.rgb*=.41+.59*smoothstep(5.3,7.47,radius);
    `,
      )
  }
  const surface = paint()
  const kit = equipment()
  const pieces = new T.Group()
  pieces.add(plinth(), infrastructure(), tracks(), kit.root)
  pieces.traverse((o) => {
    if (o instanceof T.Mesh && o.material instanceof T.MeshStandardMaterial) o.material = surface
    if (o instanceof T.Sprite) o.scale.setScalar(0.33)
  })
  scene.add(key, fill, new T.HemisphereLight('#ecf7ff', '#92b7bc', 1.207), pieces, floor)
  let yaw = 0,
    pitch = 0,
    zoom = 1,
    width = 0,
    height = 0,
    lastShadow = ''
  const bounds: XYZ[] = []
  for (let i = 0; i < 84; i++) {
    const a = (tau * i) / 84
    bounds.push(at(a, 6.04, -0.857), at(a, 6.04, 0.522))
    bounds.push(at(arch[0] + (2.224 * i) / 84, 6.02, 2.378))
  }
  for (const x of [-8.8, 8.8])
    for (const z of [-2.194, 2.194]) for (const y of [-0.611, 1.306]) bounds.push([x, y, z])
  function resize(w: number, h: number) {
    width = w
    height = h
  }
  function draw(v: Viewport, { f, flow, follow }: ViewState): Projection {
    const cars = kit.update(f)
    const ratio = v.width / v.height
    const a = yaw - 0.216,
      b = clamp(0.694 - 0.236 * (ratio - 1.83) + pitch, 0.266, 1.246)
    const sn = Math.sin(a),
      cs = Math.cos(a),
      e = Math.sin(b),
      flat = Math.cos(b)
    const X = (p: XYZ) => p[0] * cs - p[2] * sn
    const Y = (p: XYZ) => (p[0] * sn + p[2] * cs) * e - p[1] * flat
    const xs = bounds.map(X),
      ys = bounds.map(Y)
    const x0 = Math.min(...xs),
      x1 = Math.max(...xs),
      y0 = Math.min(...ys),
      y1 = Math.max(...ys)
    const space = Math.min(21, v.height * 0.038)
    const px =
      Math.max(1, Math.min((v.width - 2 * space) / (x1 - x0), (v.height - 2 * space) / (y1 - y0))) *
      zoom *
      (follow ? 1.72 : 1)
    const tx = v.left + v.width / 2 - px * (follow ? X(cars[flow]) : (x0 + x1) / 2)
    const ty = v.top + v.height / 2 - px * (follow ? Y(cars[flow]) : (y0 + y1) / 2)
    Object.assign(cam, {
      left: -tx / px,
      right: (width - tx) / px,
      bottom: (ty - height) / px,
      top: ty / px,
    })
    cam.position.set(sn * flat * 85, e * 85, cs * flat * 85)
    cam.lookAt(0, 0, 0)
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    const shadow = [f.t, f.slots, f.seats, f.ms, ...f.stages, ...cars.flat()].join('/')
    if (lastShadow !== shadow) r.shadowMap.needsUpdate = true
    lastShadow = shadow
    finish.draw(r, scene, cam, px)
    const project = (p: XYZ) => ({ x: tx + X(p) * px, y: ty + Y(p) * px })
    const pods = cars.map(project)
    return { bounds: v, scale: px, pods, pins: [...pods, project([0, 2, 0])] }
  }
  function rotate(dx: number, dy: number) {
    yaw -= dx * 0.006
    pitch = clamp(pitch + dy * 0.004, -0.48, 0.71)
  }
  function dolly(factor: number) {
    zoom = clamp(zoom * factor, 0.7, 2.91)
  }
  function command(c: CameraCommand) {
    if (c === 'fit') {
      yaw = pitch = 0
      zoom = 1
    }
    if (c === 'left' || c === 'right') rotate(c === 'left' ? -54 : 54, 0)
    if (c === 'up' || c === 'down') rotate(0, c === 'up' ? 36 : -36)
    if (c === 'in' || c === 'out') dolly(c === 'in' ? 1.23 : 1 / 1.23)
  }
  function dispose() {
    scene.traverse((o) => {
      if (o instanceof T.Mesh) {
        o.geometry.dispose()
        if (o.material.map) {
          o.material.map.dispose()
          o.material.dispose()
        }
      }
      if (o instanceof T.Sprite) o.material.dispose()
    })
    surface.dispose()
    key.shadow.dispose()
    floor.material.dispose()
  }
  return { resize, draw, rotate, dolly, command, dispose }
}
