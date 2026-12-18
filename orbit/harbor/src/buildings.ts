import { Group } from 'three'
import { Kit, pi, tau, XYZ } from './sculpt'
import type { Kind } from './model'
const cream = '#ffebc9',
  stone = '#dfc6a9',
  white = '#fff7e5',
  wood = '#8c4825',
  brass = '#b36d33',
  dark = '#3b3540',
  lit = '!#ffe194',
  glass = '!#fff2bf'
const leaf = ['#739333', '#557832', '#a0b834', '#507332']
function pot(k: Kit, x: number, z: number, s = 1) {
  k.cylinder('#b97445', x, 0.18 * s, z, 0.19 * s, 0.13 * s, 0.32 * s)
  k.cylinder('#f4b073', x, 0.33 * s, z, 0.22 * s, 0.22 * s, 0.08 * s)
  for (let i = 0; i < 8; i++)
    k.blob(
      leaf[i % 4],
      x + 0.1 * Math.cos(i) * s,
      (0.43 + 0.2 * k.rand()) * s,
      z + 0.1 * Math.sin(i) * s,
      0.16 * s,
      0.21 * s,
      0.16 * s,
    )
}
function lamp(k: Kit, x: number, z: number, y = 0) {
  k.points.push([x, y + 1, z + 0.112])
  k.cylinder(dark, x, y + 0.07, z, 0.068, 0.106, 0.14, 8)
  k.cylinder('#594844', x, y + 0.49, z, 0.03, 0.045, 0.88, 8)
  k.cylinder(brass, x, y + 0.87, z, 0.083, 0.053, 0.09, 8)
  k.cylinder('!#fff5bc', x, y + 1, z, 0.099, 0.067, 0.19, 6)
  k.cylinder('#4a4242', x, y + 1.14, z, 0.028, 0.144, 0.12, 6)
  k.blob(brass, x, y + 1.21, z, 0.033)
}
function base(k: Kit, w: number, d: number) {
  k.round('#bda690', 0, 0.087, 0, w, 0.165, d, 0.07)
  k.round('#ffe4bf', 0, 0.195, 0, w - 0.13, 0.085, d - 0.13, 0.036)
}
function windowPane(
  k: Kit,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  side = 0,
  frame = wood,
) {
  function pane(c: string, u: number, v: number, f: number, a: number, b: number, d: number) {
    k.box(c, x + (side ? side * f : u), y + v, z + (side ? u : f), side ? d : a, b, side ? a : d)
  }
  pane('#845132', 0, 0, 0, w + 0.09, h + 0.095, 0.064)
  pane(frame, 0, 0, 0.045, w, h, 0.068)
  pane(lit, 0, 0, 0.086, w - 0.085, h - 0.1, 0.02)
  pane(glass, 0, 0.09 * h, 0.097, w - 0.106, h * 0.42, 0.01)
  pane(frame, 0, 0, 0.117, 0.037, h, 0.042)
  pane(frame, 0, 0.14 * h, 0.117, w, 0.036, 0.04)
  pane(stone, 0, -h / 2 - 0.045, 0.08, w + 0.17, 0.084, 0.21)
}
function door(k: Kit, x: number, z: number, y = 0.25, w = 0.64) {
  k.box('#633820', x, y + 0.61, z, w + 0.09, 1.23, 0.11)
  k.box(wood, x, y + 0.59, z + 0.067, w, 1.18, 0.087)
  for (const s of [-1, 1]) {
    k.box('#ad6334', x + s * w * 0.225, y + 0.29, z + 0.114, w * 0.37, 0.42, 0.03)
    k.box(lit, x + s * w * 0.225, y + 0.83, z + 0.113, w * 0.38, 0.51, 0.028)
    k.box(brass, x + s * w * 0.225, y + 0.83, z + 0.14, w * 0.38, 0.031, 0.028)
    k.blob('#e7ad56', x + s * 0.064, y + 0.54, z + 0.16, 0.033)
  }
}
function roof(
  k: Kit,
  x: number,
  z: number,
  y: number,
  w: number,
  d: number,
  h: number,
  clr: string,
  trim: string,
  tile = false,
) {
  const a = Math.atan2(h, w / 2),
    l = Math.hypot(h, w / 2)
  for (const s of [-1, 1]) {
    const r: XYZ = [0, 0, -s * a]
    k.box(trim, x + (s * w) / 4, y + h / 2, z, l + 0.06, 0.144, d, r)
    k.box(clr, x + (s * w) / 4, y + h / 2 + 0.08, z, l + 0.035, 0.115, d - 0.04, r)
    if (tile) {
      const rows = Math.ceil(l / 0.32),
        n = Math.ceil(d / 0.36)
      for (let i = 0; i < rows; i++)
        for (let j = 0; j < n; j++) {
          const t = (i + 0.5) / rows
          k.box(
            clr,
            x + (s * t * w) / 2,
            y + h * (1 - t) + 0.16,
            z + d * ((j + 0.5) / n - 0.5),
            l / rows - 0.01,
            0.073,
            d / n - 0.013,
            [0, 0, -s * (a - 0.08)],
            0.87 + 0.32 * k.rand(),
          )
        }
    } else
      for (let j = 0; j < 7; j++)
        k.box(trim, x + (s * w) / 4, y + h / 2 + 0.149, z + d * (j / 7 - 0.44), l, 0.055, 0.043, r)
    for (const side of [-1, 1])
      k.box(trim, x + (s * w) / 4, y + h / 2 + 0.03, z + (side * d) / 2, l + 0.07, 0.21, 0.085, r)
  }
  k.cylinder(trim, x, y + h + 0.155, z, 0.106, 0.106, d + 0.12, 10, [pi / 2, 0, 0])
}
function gable(k: Kit, c: string, x: number, z: number, y: number, w: number, h: number, d: number) {
  const p = (i: number, s: number): XYZ => [x + (i * w) / 2, y + (i === 0 ? h : 0), z + (s * d) / 2]
  k.triangle(c, p(-1, 1), p(1, 1), p(0, 1))
  k.triangle(c, p(1, -1), p(-1, -1), p(0, -1))
  for (const i of [-1, 1]) k.quad(c, p(i, 1), p(i, -1), p(0, -1), p(0, 1))
}
function book(k: Kit, x: number, y: number, z: number, s: number) {
  for (const side of [-1, 1]) {
    const r: XYZ = [0, 0, side * 0.2]
    k.box('#834627', x + side * 0.176 * s, y, z, 0.38 * s, 0.48 * s, 0.082 * s, r)
    k.box(glass, x + side * 0.162 * s, y + 0.04 * s, z + 0.05 * s, 0.305 * s, 0.39 * s, 0.04 * s, r)
    for (let i = 0; i < 3; i++)
      k.box(
        '!#dfa153',
        x + side * 0.168 * s,
        y + (0.13 - i * 0.089) * s,
        z + 0.08 * s,
        0.224 * s,
        0.021 * s,
        0.013 * s,
        r,
      )
  }
}
function shop(k: Kit) {
  base(k, 3.34, 2.86)
  k.box(cream, 0, 1, 0, 3.03, 1.6, 2.51)
  gable(k, cream, 0, 0, 1.78, 3.03, 1, 2.51)
  k.box('#a95e38', 0, 0.32, 0, 3.08, 0.23, 2.57)
  for (const s of [-1, 1]) {
    k.box(stone, 1.43 * s, 1, 1.27, 0.13, 1.6, 0.13)
    windowPane(k, s * 0.894, 0.966, 1.265, 0.885, 0.94)
    windowPane(k, s * 1.516, 1, 0, 1.69, 0.92, s)
    for (let i = 0; i < 6; i++) {
      const h = 0.12 + k.rand() * 0.22
      k.box(
        ['#b2442d', '#978440', '#337467', '#954725', '#b37330'][i % 5],
        s * 0.89 + (i - 2.5) * 0.115,
        0.55 + h / 2,
        1.375,
        0.096,
        h,
        0.063,
      )
    }
    k.box(wood, s * 0.9, 0.827, 1.42, 0.92, 0.046, 0.135)
  }
  door(k, 0, 1.27)
  k.box(wood, 0, 1.73, 1.27, 3.08, 0.093, 0.15)
  for (let j = -5; j <= 5; j++) {
    const c = j % 2 ? '#31785a' : white
    k.box(c, j * 0.27, 1.609, 1.55, 0.27, 0.062, 0.665, [0.446, 0, 0])
    k.box(c, j * 0.27, 1.406, 1.835, 0.27, 0.16, 0.058)
    k.cylinder(c, j * 0.27, 1.336, 1.835, 0.071, 0.071, 0.26, 10, [0, 0, pi / 2])
  }
  roof(k, 0, 0, 1.69, 3.55, 2.95, 1.12, '#dd613e', '#ae4227', true)
  k.box('#d87e51', -0.95, 2.58, -0.49, 0.43, 1.1, 0.44)
  for (let i = 0; i < 5; i++) k.box('#ffb17b', -0.95, 2.36 + i * 0.16, -0.49, 0.44, 0.019, 0.45)
  k.box('#f49461', -0.95, 3.13, -0.49, 0.55, 0.15, 0.56)
  k.box('#63362e', -0.95, 3.21, -0.49, 0.36, 0.023, 0.37)
  book(k, 0, 2.139, 1.33, 1.06)
  for (const s of [-1, 1]) pot(k, s * 1.464, 1.66, 0.94)
  k.box(stone, 0, 0.125, 1.53, 1.11, 0.192, 0.46)
  k.box('#f1d5b1', 0, 0.068, 1.803, 1.12, 0.12, 0.27)
  k.box(wood, -0.86, 0.452, 1.988, 0.62, 0.81, 0.091, [-0.24, 0, 0])
  k.box('#24404a', -0.86, 0.465, 2.04, 0.537, 0.706, 0.032, [-0.24, 0, 0])
  book(k, -0.86, 0.538, 2.108, 0.484)
  k.box(cream, -0.86, 0.318, 2.105, 0.324, 0.027, 0.02)
  lamp(k, 1.918, 1.476)
  for (let i = -3; i <= 3; i++)
    for (let j = 0; j < 2; j++) {
      const h = 0.153 + k.rand() * 0.192
      k.box(
        ['#b03e24', '#783d2b', '#3c6864', '#a4652f'][(i + j + 4) % 4],
        -1.64,
        0.541 + h / 2 + j * 0.476,
        i * 0.214,
        0.073,
        h,
        0.157,
      )
    }
  k.box(wood, -1.655, 0.976, 0, 0.107, 0.061, 1.68)
  for (let i = 0; i < 3; i++)
    k.round(
      i % 2 ? '#cab399' : '#e6cdae',
      i * 0.086,
      0.041,
      2.147 + i * 0.43,
      0.676,
      0.068,
      0.344,
      0.034,
      [0, 0.153 * i, 0],
    )
}
function clock(k: Kit, z: number, y: number) {
  const face = (c: string, r: number, f: number, d: number) =>
    k.cylinder(c, 0, y, z + f, r, r, d, 48, [pi / 2, 0, 0])
  face(wood, 0.418, 0, 0.16)
  face('#f2bc68', 0.384, 0.091, 0.04)
  face('#493932', 0.353, 0.12, 0.032)
  face('!#fff0c0', 0.319, 0.143, 0.029)
  for (let i = 0; i < 12; i++) {
    const a = (i * tau) / 12
    k.box('#432d24', Math.sin(a) * 0.265, y + Math.cos(a) * 0.265, z + 0.166, 0.027, 0.052, 0.02, [
      0,
      0,
      -a,
    ])
  }
  k.beam(dark, [0, y, z + 0.18], [0.135, y + 0.082, z + 0.18], 0.036)
  k.beam(dark, [0, y, z + 0.18], [0, y + 0.215, z + 0.18], 0.035)
  k.blob(brass, 0, y, z + 0.201, 0.042)
}
function civic(k: Kit) {
  base(k, 4.11, 2.96)
  k.box('#f9ddb7', 0, 1.115, 0, 3.8, 1.92, 2.56)
  k.box(stone, 0, 0.364, 0, 3.93, 0.24, 2.66)
  for (const s of [-1, 1]) {
    windowPane(k, s * 1.62, 1.13, 1.28, 0.356, 0.937)
    for (let i = -1; i <= 1; i++) windowPane(k, 1.91 * s, 1.12, i * 0.749, 0.416, 0.96, s)
  }
  k.box(white, 0, 2.014, 0, 3.97, 0.131, 2.74)
  // Seamed copper hip roof, recessed upper storey and raised pediment.
  for (const side of [-1, 1]) {
    const a: XYZ = [-2.1, 2.08, side * 1.502],
      b: XYZ = [2.1, 2.08, side * 1.502],
      c: XYZ = [1.34, 3, side * 0.73],
      d: XYZ = [-1.34, 3, side * 0.73]
    k.quad('#30887b', a, b, c, d)
    k.beam('#205d56', a, b, 0.121, 0.143)
    k.beam('#65b8a3', a, d, 0.083)
    k.beam('#62a596', b, c, 0.083)
    for (let i = -5; i <= 5; i++)
      k.beam('#499d90', [i * 0.36, 2.11, side * 1.53], [i * 0.236, 3.01, side * 0.75], 0.033)
    k.quad(
      '#25766b',
      [side * 2.1, 2.08, 1.502],
      [side * 2.1, 2.08, -1.502],
      [side * 1.34, 3, -0.73],
      [side * 1.34, 3, 0.73],
    )
    for (let i = -3; i <= 3; i++)
      k.beam('#4e9d92', [side * 2.116, 2.095, i * 0.363], [side * 1.35, 3.025, i * 0.184], 0.034)
    k.box('#245955', side * 2.1, 2.08, 0, 0.105, 0.16, 3.09)
  }
  k.box('#328c7f', 0, 3, 0, 2.77, 0.11, 1.56)
  k.box('#4c9783', 0, 3.065, 0, 2.66, 0.03, 1.48)
  for (let i = -4; i <= 4; i++) k.box('#7bb499', i * 0.3, 3.09, 0, 0.021, 0.043, 1.48)
  k.box(cream, 0, 1.395, 1.357, 2.45, 2.31, 0.61)
  gable(k, cream, 0, 1.21, 2.55, 2.451, 0.754, 1.01)
  k.box(white, 0, 2.024, 1.672, 2.565, 0.171, 0.237)
  k.box('#f4c985', 0, 2.089, 1.743, 2.672, 0.043, 0.224)
  for (const s of [-1, 1]) k.beam(white, [s * 1.258, 2.421, 1.855], [0, 3.164, 1.855], 0.111, 0.125)
  for (const s of [-1, 1]) {
    windowPane(k, s * 0.985, 1.179, 1.674, 0.293, 0.86)
    k.cylinder(white, s * 0.606, 1.163, 1.9, 0.123, 0.157, 1.477, 16)
    for (const y of [0.433, 0.58, 1.82, 1.922])
      k.box(y < 0.6 ? stone : white, s * 0.606, y, 1.9, 0.372, 0.121, 0.375)
    pot(k, s * 1.205, 1.939, 1.043)
    lamp(k, s * 1.6, 1.736, 0.112)
  }
  door(k, 0, 1.698, 0.395, 0.819)
  k.cylinder(wood, 0, 1.44, 1.738, 0.436, 0.436, 0.16, 32, [pi / 2, 0, 0])
  k.cylinder(lit, 0, 1.44, 1.833, 0.362, 0.362, 0.048, 32, [pi / 2, 0, 0])
  for (let i = -1; i <= 1; i++)
    k.beam(wood, [0, 1.42, 1.89], [i * 0.297, 1.78 - Math.abs(i) * 0.117, 1.89], 0.037)
  k.box(wood, 0, 1.434, 1.913, 0.829, 0.049, 0.065)
  for (let i = 0; i < 4; i++)
    k.box(i === 3 ? white : stone, 0, 0.055 * (i + 1), 2.205 - 0.154 * i, 1.34, (i + 1) * 0.11, 0.411)
  roof(k, 0, 1.26, 2.49, 2.785, 1.253, 0.83, '#399989', '#22695e')
  clock(k, 1.752, 2.531)
  k.cylinder('#62716c', 0, 3.54, 1.206, 0.082, 0.133, 0.335)
  k.cylinder('#564436', 0, 3.983, 1.206, 0.025, 0.025, 0.885, 10)
  k.blob('#ffbe52', 0, 4.449, 1.206, 0.059)
  k.quad(white, [0.02, 4.416, 1.206], [0.43, 4.359, 1.146], [0.43, 4.009, 1.146], [0.02, 4.052, 1.206])
  k.quad('#ffe0a2', [0.43, 4.359, 1.146], [0.749, 4.416, 1.26], [0.68, 4.05, 1.26], [0.43, 4.009, 1.146])
}
function tower(k: Kit, cache: boolean) {
  const main = cache ? '#5fa784' : '#6895d8',
    edge = cache ? '#347968' : '#345585',
    band = cache ? '#aeedc2' : '#b3d4ff'
  k.cylinder('#d4d5ca', 0, 0.082, 0, 1.545, 1.597, 0.16, 48)
  const floors = cache ? 2 : 3
  for (let i = 0; i < floors; i++) {
    const y = 0.176 + i * 0.811
    k.cylinder(edge, 0, y + 0.36, 0, 1.133, 1.183, 0.785, 48)
    k.cylinder(main, 0, y + 0.317, 0, 1.172, 1.185, 0.681, 48)
    k.cylinder(edge, 0, y + 0.736, 0, 1.214, 1.17, 0.105, 48)
    k.cylinder(band, 0, y + 0.816, 0, 1.218, 1.218, 0.077, 48)
    for (let n = 0; n < 16; n++) {
      const a = (n * tau) / 16 + 0.074
      const piece = (c: string, r: number, h: number, w: number, dy = 0) =>
        k.box(c, Math.sin(a) * r, y + 0.334 + dy, Math.cos(a) * r, w, h, 0.057, [0, a, 0])
      piece(edge, 1.163, 0.326, 0.394)
      piece(n % 4 === 2 ? '#30507e' : lit, 1.184, 0.223, 0.306)
      piece(n % 4 === 2 ? '#7893ba' : glass, 1.196, 0.042, 0.305, 0.07)
    }
  }
  const y = 0.238 + floors * 0.811
  k.cylinder(main, 0, y, 0, 1.117, 1.211, 0.136, 48)
  k.cylinder(band, 0, y + 0.084, 0, 0.971, 0.987, 0.035, 48)
  k.cylinder(main, 0, y + 0.118, 0, 0.937, 0.942, 0.062, 48)
  lamp(k, -1.546, 0.599)
  if (cache)
    for (const s of [-1, 1])
      k.beam('!#fff0a3', [0.22 * s, y + 0.188, -0.48 * s], [-0.09 * s, y + 0.188, 0.031 * s], 0.15)
}
function parcel(k: Kit, x: number, y: number, z: number, s: number) {
  k.round('#d69046', x, y + s * 0.445, z, s, 0.89 * s, 0.878 * s, 0.027)
  k.box('#ffcb80', x, y + s * 0.45, z, s * 0.166, s * 0.9, s * 0.89)
  k.box(cream, x + s * 0.245, y + s * 0.43, z + 0.448 * s, 0.248 * s, 0.178 * s, 0.02)
}
function depot(k: Kit) {
  base(k, 3.83, 2.86)
  k.box('#d8782f', 0, 1, 0, 3.48, 1.58, 2.47)
  gable(k, '#f79844', 0, 0, 1.769, 3.48, 0.937, 2.47)
  for (let i = -9; i <= 9; i++)
    k.box('#fa8731', i * 0.18, 1, 1.251, 0.155, 1.556, 0.044, undefined, 0.84 + k.rand() * 0.24)
  k.box('#7a4d2b', 0, 0.872, 1.285, 1.954, 1.357, 0.111)
  k.box('#392d25', 0, 0.774, 1.349, 1.718, 1.003, 0.022)
  for (const s of [-1, 1]) {
    k.box(cream, s * 0.997, 0.899, 1.411, 0.121, 1.396, 0.174)
    for (let j = -1; j < 2; j++) windowPane(k, 1.743 * s, 1.023, 0.737 * j, 0.363, 0.717, s)
    lamp(k, s * 1.35, 1.39, 0.31)
  }
  k.box(white, 0, 1.553, 1.417, 2.125, 0.132, 0.214)
  for (let i = 0; i < 3; i++) k.box('#a89b8c', 0, 1.438 - i * 0.074, 1.39, 1.884, 0.064, 0.073)
  roof(k, 0, 0, 1.686, 3.921, 2.861, 1.066, '#656a79', '#51515c')
  for (let i = 0; i < 2; i++) {
    k.cylinder('#88949e', 1.092, 2.563, -0.595 + i * 0.68, 0.184, 0.193, 0.589, 16)
    k.cylinder('#b1c1c9', 1.092, 2.827, -0.595 + i * 0.68, 0.2, 0.226, 0.151, 16)
  }
  for (let j = 0; j < 11; j++)
    k.cylinder('#7e7b74', 0, 0.349, 1.44 + j * 0.117, 0.055, 0.055, 0.806, 8, [0, 0, pi / 2])
  for (const s of [-1, 1]) {
    k.box('#504943', s * 0.453, 0.345, 2, 0.092, 0.183, 1.331)
    k.box(dark, s * 0.453, 0.184, 2.575, 0.113, 0.356, 0.128)
  }
  parcel(k, 0, 0.42, 1.601, 0.41)
  parcel(k, 0, 0.42, 2.329, 0.412)
  parcel(k, -1.32, 0.02, 1.862, 0.643)
  parcel(k, -1.32, 0.6, 1.862, 0.51)
  parcel(k, -0.869, 0.02, 2.19, 0.465)
  const hex = Array.from(
    { length: 6 },
    (_, i): XYZ => [Math.sin((i * pi) / 3) * 0.326, 2.119 + Math.cos((i * pi) / 3) * 0.326, 1.334],
  )
  for (let i = 0; i < 6; i++) k.beam(glass, hex[i], hex[(i + 1) % 6], 0.049)
  for (const i of [1, 3, 5]) k.beam(glass, [0, 2.119, 1.334], hex[i], 0.048)
}
function station(k: Kit, external: boolean) {
  const blue = external ? '#9464a8' : '#487ec1',
    navy = external ? '#674580' : '#315b92'
  base(k, 3.13, 2.408)
  k.box(cream, 0, 0.998, 0, 2.947, 1.693, 2.102)
  k.box(blue, 0, 1.807, 0, 3.117, 0.242, 2.331)
  k.box(navy, 0, 1.96, 0, 3.17, 0.072, 2.384)
  for (const s of [-1, 1]) {
    windowPane(k, s * 1.203, 0.909, 1.06, 0.331, 0.765)
    for (let j = -1; j <= 1; j++) windowPane(k, 1.477 * s, 1, 0.635 * j, 0.338, 0.756, s)
    pot(k, s * 1.342, 1.404, 0.759)
  }
  k.box(white, -0.162, 1.146, 1.039, 1.616, 1.936, 0.684)
  gable(k, cream, -0.162, 1.018, 2.083, 1.616, 0.549, 0.759)
  roof(k, -0.162, 0.989, 2.02, 1.923, 1.111, 0.663, blue, navy)
  door(k, -0.16, 1.404)
  k.box(blue, -0.16, 1.394, 1.66, 1.033, 0.097, 0.561, [0.278, 0, 0])
  k.box(stone, -0.16, 0.119, 1.643, 1.158, 0.191, 0.433)
  k.cylinder('!#ffedb9', -0.162, 1.938, 1.419, 0.393, 0.393, 0.087, 32, [pi / 2, 0, 0])
  if (!external) {
    k.blob(blue, -0.162, 2.039, 1.512, 0.146, 0.156, 0.094, 1, true)
    k.cylinder(blue, -0.162, 1.958, 1.522, 0.143, 0.194, 0.221)
    k.cylinder(navy, -0.162, 1.839, 1.522, 0.222, 0.222, 0.075)
    k.blob(brass, -0.162, 1.757, 1.536, 0.062)
    for (const i of [-1, 1])
      for (const j of [-1, 1]) {
        const leg = (t: number, s: number): XYZ => [
          0.761 + i * (0.298 - 0.245 * t) * s,
          2 + 1.663 * t,
          -0.156 + j * (0.298 - 0.245 * t),
        ]
        k.beam(dark, leg(0, 1), leg(1, 1), 0.057)
        for (let m = 0; m < 3; m++) k.beam('#45546e', leg(m / 3, 1), leg((m + 1) / 3, -1), 0.034)
      }
    k.blob('!#fff6cc', 0.761, 3.682, -0.156, 0.091)
    k.cylinder('#acc3ce', 1.2, 2.866, -0.036, 0.217, 0.207, 0.058, 20, [0.29, 0, -1.016])
    k.beam(dark, [0.75, 2.53, -0.13], [1.19, 2.855, -0.036], 0.042)
    for (const s of [-1, 1])
      for (const rad of [0.283, 0.483]) {
        for (let m = 0; m < 8; m++) {
          const pos = (a: number): XYZ => [
            0.761 + s * Math.cos(a) * rad,
            3.682 + Math.sin(a) * rad,
            -0.156,
          ]
          k.beam('!#8fffe5', pos((m - 4) * 0.184), pos((m - 3) * 0.184), 0.057)
        }
      }
  } else {
    for (const i of [-1, 0, 1])
      k.blob(blue, -0.162 + i * 0.159, 1.958 - Math.abs(i) * 0.086, 1.508, 0.166, 0.165, 0.093, 1, true)
    k.cylinder('#765571', 0.826, 2.207, 0, 0.169, 0.261, 0.481)
    k.blob('#a997db', 0.826, 2.767, 0, 0.528, 0.528, 0.528, 1, true)
  }
  lamp(k, -1.616, 1.031)
}
const templates = new Map<Kind, Group>()
export function building(type: Kind) {
  if (!templates.has(type)) {
    const k = new Kit()
    switch (type) {
      case 'web':
        shop(k)
        break
      case 'api':
        civic(k)
        break
      case 'db':
      case 'cache':
        tower(k, type === 'cache')
        break
      case 'queue':
        depot(k)
        break
      default:
        station(k, type === 'external')
    }
    templates.set(type, k.finish())
  }
  return templates.get(type)!.clone()
}
