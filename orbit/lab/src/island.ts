import * as T from 'three'
import { Kit, random, tau, XYZ } from './sculpt'
import { Plan, Point, pt, dist } from './layout'

const waterVertex = `
 varying vec2 world;
 varying vec2 frame;
 void main(){
   vec4 clip=projectionMatrix*modelViewMatrix*vec4(position,1.);
   world=(modelMatrix*vec4(position,1.)).xz;
   frame=clip.xy*.5+.5;
   gl_Position=clip;
 }`
const waterFragment = `
 varying vec2 world;
 varying vec2 frame;
 uniform vec2 coast;
 float hash(vec2 p){
   vec3 v=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
   v+=dot(v,v.yzx+33.33);
   return fract((v.x+v.y)*v.z);
 }
 float noise(vec2 p){
   vec2 i=floor(p), f=fract(p);f=f*f*(3.-2.*f);
   return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
 }
 void main(){
   vec2 p=world*vec2(1.,1.6);
   float n=noise(p*.7), m=noise(p*vec2(3.,6.)+n*2.), a=noise(p*vec2(8.,18.)+n*5.+m*2.);
   float b=noise(p*vec2(21.,31.)+a*2.),rip=.25*n+.38*m+.25*a+.12*b;
   float bank=length(world/coast)-1.;
   float sky=frame.y*.54+(.8-frame.x)*.37;
   vec3 color=mix(vec3(.014,.276,.361),vec3(.123,.54,.628),sky);
   color+=vec3(.016,.128,.128)*exp(-abs(bank-.043)*6.);
   color+=(rip-.45)*vec3(.153,.172,.186);
   float sun=exp(-dot((frame-vec2(-.07,1.06))*vec2(3.6,2.45),(frame-vec2(-.07,1.06))*vec2(3.6,2.45)));
   float sparkle=smoothstep(.782-.064*sun,.875-.104*sun,rip+.056*b);
   color+=vec3(.82,.546,.332)*sun*(.34+.56*rip);
   color+=vec3(1.,.919,.744)*sparkle*(.19+sun*1.53+.27*(1.-frame.x));
   color+=vec3(.31,.44,.431)*smoothstep(.83,.99,rip+.19*(1.-smoothstep(0.,.052,abs(bank-.01))));
   gl_FragColor=vec4(pow(max(color,vec3(0.)),vec3(2.2)),1.);
 }`
function water(rx: number, ry: number) {
  const sea = new T.Mesh(
    new T.PlaneGeometry(4000, 4000),
    new T.ShaderMaterial({
      uniforms: { coast: { value: new T.Vector2(rx, ry) } },
      vertexShader: waterVertex,
      fragmentShader: waterFragment,
    }),
  )
  sea.rotation.x = -Math.PI / 2
  sea.position.y = -0.91
  return sea
}
const palette = ['#5e6944', '#8c9e47', '#59813b', '#92ab45', '#bdc453']
function pine(k: Kit, x: number, z: number, h: number) {
  const rand = k.rand
  k.cylinder('#72462b', x, h * 0.238, z, h * 0.038, h * 0.054, h * 0.478, 7)
  const f = 0.77 + rand() * 0.42
  const tones = ['#326641', '#397547', '#508749', '#72a052']
  for (let i = 0; i < 4; i++) {
    const y = h * (0.21 + 0.174 * i),
      r = h * (0.246 - i * 0.036),
      n = 9
    const ring: XYZ[] = [],
      mid: XYZ[] = []
    for (let j = 0; j < n; j++) {
      const a = (j * tau) / n + i * 0.41,
        d = r * (0.89 + rand() * 0.2)
      ring.push([x + Math.cos(a) * d, y + h * 0.058 * rand(), z + Math.sin(a) * d])
      mid.push([x + Math.cos(a) * d * 0.734, y + h * 0.138, z + Math.sin(a) * d * 0.734])
    }
    for (let j = 0; j < n; j++) {
      const a = (j + 1) % n,
        b = 0.87 + rand() * 0.28
      k.triangle('#2e5139', [x, y, z], ring[j], ring[a], 0.84)
      k.quad(tones[i], ring[a], ring[j], mid[j], mid[a], b * f)
      k.triangle(tones[i], mid[a], mid[j], [x, y + h * (0.43 - i * 0.038), z], b * f * 1.088)
    }
  }
}
function shrub(k: Kit, x: number, z: number, s: number, flowers: boolean) {
  for (let i = 0; i < 6; i++) {
    const a = (i * tau) / 6
    k.blob(
      palette[i % 4],
      x + Math.cos(a) * s * 0.46,
      0.106 * s,
      z + Math.sin(a) * s * 0.46,
      s * 0.575,
      s * (0.46 + k.rand() * 0.74),
      s * 0.56,
      0.8 + k.rand() * 0.27,
    )
  }
  if (flowers)
    for (let i = 0; i < 6; i++)
      k.blob(
        i % 3 ? '#fff1c8' : '#ffcf4e',
        x + Math.cos(i) * s * 0.75,
        s * (0.59 + k.rand() * 0.414),
        z + Math.sin(i) * s * 0.786,
        0.067,
        0.057,
        0.066,
      )
}
function landRadius(a: number) {
  return (
    1 +
    0.026 * Math.sin(5 * a) +
    0.016 * Math.cos(9 * a) +
    0.009 * Math.sin(19 * a) +
    0.005 * Math.cos(41 * a)
  )
}
export function island(plan: Plan) {
  const { places, roads, rx, ry } = plan,
    rand = random(302),
    k = new Kit(rand)
  const group = new T.Group()
  group.add(water(rx, ry))
  const canvas = document.createElement('canvas')
  const size = rx + ry > 43 ? 1536 : 1024
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  const image = ctx.createImageData(size, size)
  const raw = image.data
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const a = (y * size + x) * 4
      const v = (x / size) * rx,
        u = (y / size) * ry
      const patches =
        Math.sin(4 * v + Math.cos(7 * u)) * 0.45 +
        Math.sin(6 * u + 3 * v) * 0.45 +
        Math.cos(11 * v + 8 * u) * 0.22
      const f = rand() - 0.5,
        r = (rand() - 0.5) * 32 + patches * 10 + f * 21
      raw[a] = 136 + r + patches * 5
      raw[a + 1] = 168 + r
      raw[a + 2] = 70 + r * 0.68
      raw[a + 3] = 255
    }
  ctx.putImageData(image, 0, 0)
  ctx.translate(size / 2, size / 2)
  ctx.scale(size / (2.24 * rx), size / (2.24 * ry))
  for (let i = 0; i < 36000; i++) {
    const x = (rand() * 2 - 1) * rx,
      y = (rand() * 2 - 1) * ry
    ctx.fillStyle = rand() > 0.5 ? '#f8ed8354' : '#48712c40'
    ctx.fillRect(x, y, 0.017 + rand() * 0.069, 0.018 + rand() * 0.025)
  }
  function contact(x: number, z: number, w: number, d: number, strength = 0.72) {
    ctx.save()
    ctx.translate(x, z)
    ctx.scale(w, d)
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
    grad.addColorStop(0, 'rgba(31,34,19,' + strength + ')')
    grad.addColorStop(0.516, 'rgba(38,45,23,' + strength * 0.76 + ')')
    grad.addColorStop(1, 'rgba(43,55,21,0)')
    ctx.fillStyle = grad
    ctx.fillRect(-1, -1, 2, 2)
    ctx.restore()
  }
  const n = Math.round((rx + ry) * 7.25),
    top: number[] = [],
    uv: number[] = [],
    idx: number[] = []
  const point = (a: number, y: number, r: number): XYZ => [rx * Math.cos(a) * r, y, ry * Math.sin(a) * r]
  function vertex([x, y, z]: XYZ) {
    top.push(x, y, z)
    uv.push(0.5 + x / (2.24 * rx), 0.5 - z / (2.24 * ry))
  }
  vertex([0, 0, 0])
  const columns: XYZ[][] = []
  const rocks = ['#817e79', '#a09a8b', '#8f8d89', '#b7a996', '#868486', '#686f77']
  for (let i = 0; i < n; i++) {
    const a = (i * tau) / n,
      r = landRadius(a) + 0.013 * (rand() - 0.5)
    const col = [
      point(a, -0.046, r),
      point(a, -0.145 - rand() * 0.136, r + 0.009),
      point(a, -0.565 - rand() * 0.246, r + 0.021 + rand() * 0.019),
      point(a, -1.26, r + 0.04 + rand() * 0.037),
    ]
    columns.push(col)
    vertex(point(a, 0, r - 0.042))
    vertex(col[0])
    const l = i * 2 + 1,
      b = ((i + 1) % n) * 2 + 1
    idx.push(0, b, l, l, b, b + 1, b + 1, l + 1, l)
    if (rand() < 0.185) {
      const [x, , z] = point(a, 0, r - 0.054),
        s = 0.145 + rand() * 0.404
      const occupied = [...places.values()].some((q) => dist(q, pt(x, z)) < 2.72 + s)
      const tone = rocks[Math.floor(rand() * 6)]
      if (!occupied) {
        k.blob(tone, x, 0.017, z, s * 1.21, s * 0.914, s, 0.95)
        contact(x, z, s * 1.677, s * 1.5)
      } else {
        rand()
        rand()
        rand()
      }
    }
    if (rand() < 0.204) {
      const [x, , z] = point(a, 0, r + 0.067 + rand() * 0.062),
        s = 0.168 + rand() * 0.622
      k.blob(rocks[Math.floor(rand() * 6)], x, -0.943, z, s, s * 0.99, s * 0.861)
    }
  }
  for (let i = 0; i < n; i++) {
    const a = columns[i],
      b = columns[(i + 1) % n]
    const tone = rocks[Math.floor(rand() * 6)]
    for (let j = 0; j < 3; j++) {
      const c = j === 0 ? '#859343' : tone
      k.triangle(c, a[j], b[j], a[j + 1], 1.13 - j * 0.14)
      k.triangle(c, a[j + 1], b[j], b[j + 1], 0.929 - j * 0.109)
    }
    const v = a[1],
      s = 0.322 + rand() * 0.393
    if (rand() < 0.728) k.blob(tone, v[0], -0.659, v[2], s, s * 0.741, s, 0.94)
  }
  const ground = new T.BufferGeometry()
  ground.setAttribute('position', new T.Float32BufferAttribute(top, 3))
  ground.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  ground.setIndex(idx)
  ground.computeVertexNormals()
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  const grass = new T.Mesh(ground, new T.MeshStandardMaterial({ map, roughness: 1 }))
  grass.receiveShadow = true
  group.add(grass)
  const occupied: Point[] = [],
    lots = [...places.values()],
    pavement = roads.flatMap((r) => r.path)
  for (const { x, y } of places.values()) contact(x, y, 2.919, 2.405, 0.914)
  for (const { path } of roads) {
    ctx.beginPath()
    for (const q of path) ctx.lineTo(q.x, q.y)
    ctx.strokeStyle = '#56442851'
    ctx.lineWidth = 0.843
    ctx.stroke()
  }
  function allow(p: Point, min: number) {
    if (Math.hypot(p.x / rx, p.y / ry) > 0.933) return false
    if (
      lots.some((q) => dist(p, q) < min || (p.y > q.y && p.y - q.y < min + 1 && Math.abs(p.x - q.x) < 2))
    )
      return false
    return !pavement.some((q) => Math.abs(p.x - q.x) < 1 && dist(p, q) < 0.81)
  }
  const trees = Math.min(62, Math.round(rx * ry * 0.202))
  for (let i = 0; i < trees * 12 && occupied.length < trees; i++) {
    const c =
      occupied.length && rand() < 0.533 ? occupied[Math.floor(rand() * occupied.length)] : undefined
    const x = c ? c.x + rand() * 3.47 - 1.735 : (rand() * 2 - 1) * rx,
      z = c ? c.y + rand() * 3.47 - 1.735 : (rand() * 2 - 1) * ry
    const p = pt(x, z),
      s = (1.222 + rand() * 1.521) * (z > 0 ? 0.785 : 1)
    if (
      pavement.some((q) => Math.abs(q.x - x) < 0.84 && q.y < z && z - q.y < 3.36) ||
      !allow(p, 3.055) ||
      occupied.some((q) => dist(p, q) < 0.81) ||
      (z > 1 && rand() < 0.36)
    )
      continue
    occupied.push(p)
    pine(k, x, z, s)
    contact(x, z, 0.41 * s, 0.365 * s)
  }
  // Fill open patches away from routes with small groves.
  for (const [dx, dz] of [
    [-0.31, 0.447],
    [0.35, -0.731],
    [-0.119, -0.83],
  ]) {
    for (const [ox, oz, h] of [
      [0, 0, 2.09],
      [-0.839, 0.599, 1.756],
      [0.972, 0.263, 1.003],
    ]) {
      const p = pt(rx * dx + ox, ry * dz + oz)
      if (
        !allow(p, 3.21) ||
        occupied.some((o) => dist(o, p) < 0.873) ||
        pavement.some((q) => Math.abs(q.x - p.x) < 0.9 && q.y < p.y && p.y - q.y < 3.2)
      )
        continue
      occupied.push(p)
      pine(k, p.x, p.y, h)
      contact(p.x, p.y, 0.41 * h, 0.365 * h)
    }
  }
  for (let i = 0; i < Math.min(520, rx * ry * 2.66); i++) {
    const x = (rand() * 2 - 1) * rx,
      z = (rand() * 2 - 1) * ry,
      p = pt(x, z)
    if (!allow(p, 2.32)) continue
    const s = 0.138 + rand() * 0.311
    if (rand() < 0.352) {
      shrub(k, x, z, s, rand() < 0.487)
      contact(x, z, 1.68 * s, 1.49 * s)
    } else {
      for (let j = 0; j < 7; j++) {
        const a = (j * tau) / 7
        k.triangle(
          palette[j % 5],
          [x - 0.038, 0, z + 0.04],
          [x + 0.031, 0, z - 0.029],
          [x + Math.cos(a) * s * 0.44, s * rand() * 0.886, z + Math.sin(a) * s * 0.476],
        )
      }
      contact(x, z, s * 0.874, s * 0.874, 0.55)
    }
  }
  group.add(k.finish())
  return group
}
