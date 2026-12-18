import * as T from 'three'
import { Finish } from '../finish'
import { section } from './section'
import { type XYZ, tau } from '../sculpt'
import { station, database, islets, moorings, locate } from './buildings'
import { course } from './rail'
import { buildSea, reef } from './ocean'
import type { Frame } from './model'
export type Vector = { x: number; y: number }
export type CameraCommand = 'left' | 'right' | 'up' | 'down' | 'in' | 'out' | 'fit'
export type Viewport = { left: number; top: number; width: number; height: number }
export type ViewState = {
  f: Frame
  flow: number
  follow: boolean
  moving: boolean
  clock: number
  interior?: boolean
}
const clamp = T.MathUtils.clamp
export type Projection = { pins: Vector[]; pods: Vector[]; bounds: Viewport; scale: number }
export async function open(canvas: HTMLCanvasElement, alive: () => boolean) {
  const img = await reef()
  if (!alive()) return
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: false,
  })
  if (!gl) throw Error('WebGL 2')
  const renderer = new T.WebGLRenderer({ canvas, context: gl, alpha: false })
  try {
    const finish = new Finish()
    type Scene = ReturnType<typeof world>
    let overview: Scene | undefined,
      inside: Scene | undefined,
      active: Scene | undefined,
      width = 0,
      height = 0
    function resize(w: number, h: number) {
      const ratio = Math.min(Math.max(devicePixelRatio, 1.32), 1.78, Math.sqrt(3400000 / (w * h)))
      if (w === width && h === height && ratio === renderer.getPixelRatio()) return
      width = w
      height = h
      renderer.setPixelRatio(ratio)
      renderer.setSize(w, h, false)
    }
    function draw(v: Viewport, state: ViewState) {
      const target = state.interior
        ? (inside ??= section(renderer, finish))
        : (overview ??= world(renderer, img, finish))
      if (target !== active) renderer.shadowMap.needsUpdate = true
      active = target
      active.resize(width, height)
      return active.draw(v, state)
    }
    return {
      resize,
      draw,
      command: (c: CameraCommand) => active?.command(c),
      rotate: (x: number, y: number) => active?.rotate(x, y),
      dolly: (n: number) => active?.dolly(n),
      dispose() {
        overview?.dispose()
        inside?.dispose()
        finish.dispose()
        renderer.dispose()
      },
    }
  } catch (e) {
    renderer.dispose()
    throw e
  }
}
function world(r: T.WebGLRenderer, img: HTMLImageElement, finish: Finish) {
  const scene = new T.Scene(),
    cam = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 800)
  const sun = new T.DirectionalLight('#fff0d9', 2.89)
  sun.position.set(11, 17, 3)
  sun.castShadow = true
  const soft = new T.DirectionalLight('#ecf6ff', 0.703)
  soft.position.set(-5, 7, -8)
  const sky = new T.HemisphereLight('#e9f3ff', '#92bcc8', 1.18)
  r.shadowMap.enabled = true
  r.shadowMap.type = T.PCFSoftShadowMap
  r.shadowMap.autoUpdate = false
  r.shadowMap.needsUpdate = true
  sun.shadow.mapSize.setScalar(Math.min(2048, r.capabilities.maxTextureSize))
  Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 0.1, far: 65 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.normalBias = 0.019
  sun.shadow.bias = -0.00011
  const ocean = buildSea(img)
  const pier = station(false),
    wharf = station(true),
    db = database(),
    coast = islets()
  const model = new T.Group()
  model.add(db, pier, wharf, coast)
  const material = harborMaterial()
  function coat(root: T.Object3D) {
    root.traverse((m) => {
      if (m instanceof T.Mesh && m.material instanceof T.MeshStandardMaterial) m.material = material
      if (m instanceof T.Sprite) m.scale.multiplyScalar(0.693)
    })
  }
  coat(model)
  scene.add(sun, soft, sky, model, ocean.group)
  const center = new T.Vector3()
  let width = 0,
    height = 0,
    pitch = 0,
    yaw = 0,
    zoom = 1,
    lastReflection = '',
    lastShadow = ''
  const bounds: XYZ[] = [],
    anchors: XYZ[] = []
  let band = -1,
    rail: T.Group,
    traffic: ReturnType<ReturnType<typeof course>['createTraffic']>
  function reposition(level: number) {
    if (level === band) return
    if (band >= 0) {
      for (const g of [rail, traffic.root]) {
        g.removeFromParent()
        g.traverse((o) => {
          if (o instanceof T.Mesh) o.geometry.dispose()
          if (o instanceof T.Sprite) o.material.dispose()
        })
      }
    }
    band = level
    const quays = moorings(band)
    const { pay, settle, tower } = quays
    const fork = course(quays)
    rail = fork.track()
    traffic = fork.createTraffic()
    model.add(rail, traffic.root)
    coat(rail)
    coat(traffic.root)
    pier.position.set(pay[0], 0, pay[1])
    wharf.position.set(settle[0], 0, settle[1])
    db.position.set(tower[0], 0, tower[1])
    if (level || lastShadow) ocean.setQuays(quays)
    const reach = 17 + band * 1.38
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach })
    sun.shadow.camera.updateProjectionMatrix()
    lastReflection = lastShadow = ''
    bounds.length = anchors.length = 0
    anchors.push(
      [pay[0] + 0.24, 4.59, pay[1] - 0.29],
      [settle[0] - 0.93, 4.03, settle[1] - 0.16],
      [tower[0], 6.266, tower[1] - 2.66],
    )
    for (const [dock, w, d, h] of [
      [pay, 6.22, 4.74, 4.21],
      [settle, 8.91, 5.82, 4.4],
    ] as const) {
      for (const x of [-w / 2, w / 2])
        for (const z of [-d / 2, d / 2]) {
          const [X, Z] = locate(dock, x, z)
          bounds.push([X, 1.65, Z], [X * 0.91, 0, Z * 0.97], [X * 0.96, h - 0.49, Z * 0.98])
        }
    }
    for (let j = 0; j < 48; j++) {
      const a = (tau * j) / 48
      for (const [y, r] of [
        [0, 4.93],
        [2, 5.11],
        [3.32, 4.18],
        [6.3, 3.22],
      ])
        bounds.push([tower[0] + Math.sin(a) * r, y, tower[1] + Math.cos(a) * r])
    }
  }
  function resize(w: number, h: number) {
    if (w === width && h === height) return
    width = w
    height = h
    lastReflection = ''
  }
  function draw(v: Viewport, { f, flow, follow, clock }: ViewState): Projection {
    reposition(clamp(Math.round((v.width / v.height - 1.68) * 3.28), 0, 6))
    const pods = traffic.update(f)
    const angle = clamp(0.485 + 0.27 * (v.height / v.width - 0.814) + pitch, 0.321, 1.16)
    const sx = Math.sin(yaw),
      cx = Math.cos(yaw),
      elev = Math.sin(angle),
      flat = Math.cos(angle)
    const xs = (p: XYZ) => p[0] * cx - p[2] * sx
    const ys = (p: XYZ) => (p[0] * sx + p[2] * cx) * elev - p[1] * flat
    const X = bounds.map(xs),
      Z = bounds.map(ys)
    let lo = Math.min(...X),
      hi = Math.max(...X),
      top = Math.min(...Z),
      bottom = Math.max(...Z)
    const gutter = v.width > 710 ? 18 : 9
    const space = Math.min(v.height * 0.123, v.width > 710 ? 49 : 38)
    const normal = Math.min(
      (v.width - gutter * 2) / (hi - lo),
      (v.height - space - gutter) / (bottom - top),
    )
    const px = normal * zoom * (follow ? 1.52 : 1)
    const xmid = follow ? xs(pods[flow]) : (lo + hi) / 2,
      ymid = follow ? ys(pods[flow]) : (top + bottom) / 2
    const tx = v.left + v.width / 2 - xmid * px
    const ty = v.top + (v.height + space - gutter) / 2 - ymid * px
    Object.assign(cam, {
      left: -tx / px,
      right: (width - tx) / px,
      bottom: (ty - height) / px,
      top: ty / px,
    })
    cam.position.set(sx * flat * 85, elev * 85, cx * flat * 85)
    cam.lookAt(center)
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    const shadow = [f.seats, f.slots, f.stages.join(), f.ms, Math.floor((f.t / f.scale) * 18)].join('/')
    if (lastShadow !== shadow) {
      lastShadow = shadow
      r.shadowMap.needsUpdate = true
    }
    const key = [yaw, angle, px, tx, ty, f.seats, f.slots].join('/')
    ocean.clock.value = clock
    if (lastReflection !== key) {
      lastReflection = key
      // Reflection of permanent structures only. Moving bodies have separate contact shadows.
      traffic.root.visible = false
      ocean.reflect(r, scene, cam, center, px)
      traffic.root.visible = true
      r.shadowMap.needsUpdate = true
    }
    finish.draw(r, scene, cam, px)
    const project = (p: XYZ) => ({ x: tx + xs(p) * px, y: ty + ys(p) * px })
    return { pins: anchors.map(project), pods: pods.map(project), bounds: v, scale: px }
  }
  function rotate(dx: number, dy: number) {
    yaw -= dx * 0.006
    pitch = clamp(pitch + dy * 0.004, -0.34, 0.57)
  }
  function dolly(factor: number) {
    zoom = clamp(zoom * factor, 0.68, 2.86)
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
        if (o.material === material || !o.material.vertexColors) o.material.dispose()
      }
      if (o instanceof T.Sprite) o.material.dispose()
    })
    sun.shadow.dispose()
    ocean.dispose()
  }
  return { resize, draw, command, rotate, dolly, dispose }
}
export type Port = NonNullable<Awaited<ReturnType<typeof open>>>

export function harborMaterial() {
  const material = new T.MeshStandardMaterial({
    side: T.DoubleSide,
    vertexColors: true,
    roughness: 0.516,
    metalness: 0.067,
  })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 portPos;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
     #include <begin_vertex>
     portPos=(modelMatrix*vec4(position,1.)).xyz;
   `,
      )
    shader.fragmentShader =
      'varying vec3 portPos;\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
     #include <color_fragment>
     vec3 originalColor=diffuseColor.rgb;
     bool leaf=originalColor.g>originalColor.b*2.4 && originalColor.r<originalColor.g;
     bool glass=originalColor.g>originalColor.r*2.25 && originalColor.b>originalColor.g && originalColor.b<.31;
     float grit=fract(sin(dot(floor(portPos*111.),vec3(12.9898,78.233,26.16)))*43758.5453);
     float under=1.-smoothstep(.28,2.23,portPos.y);
     float nature=max(leaf?1.:0.,(1.-smoothstep(.35,1.61,portPos.y))*(1.-smoothstep(.8,.97,abs(dot(normalize(vNormal),vec3(.0,1.,.0))))));
     bool metal=originalColor.b>originalColor.r*1.19 && originalColor.r>.072 && originalColor.r<.376 && !leaf && !glass;
     diffuseColor.rgb*=1.+(.041+.39*nature)*(grit-.5);
     diffuseColor.rgb*=mix(vec3(1.),vec3(.49,.61,.69),under);
     diffuseColor.rgb*=1.-.17*exp(-abs(portPos.y-1.896)*9.);
   `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
     if(glass){
       vec3 N=normalize(normal);
       vec3 dir=reflect(vec3(0.,0.,-1.),N);
       float lit=pow(max(0.,sin(dir.x*8.+dir.y*5.)),4.);
       float band=smoothstep(.02,.06,fract(portPos.y*1.31+dir.x*.4));
       outgoingLight+=vec3(.058,.112,.122)*lit*band;
       outgoingLight+=vec3(.062,.126,.171)*max(0.,dir.y)*smoothstep(.019,.38,fract(portPos.y*1.75+portPos.x*.091));
     }
     if(glass){
       float panes=fract(portPos.x*.29+portPos.z*.62+portPos.y*1.135);
       outgoingLight+=vec3(.077,.164,.164)*(.49+.53*cos(portPos.x*2.5+portPos.y))*smoothstep(.914,1.,panes);
       outgoingLight+=vec3(.039,.098,.089)*max(0.,.6+.31*cos(portPos.y*12.51+5.*normal.x));
     }
     if(metal){
       vec3 R=reflect(vec3(0.,0.,-1.),normalize(normal));
       float rim=pow(abs(R.x*.677+.68*R.y+.263*R.z),11.);
       float band=pow(abs(sin(R.x*4.521+R.y*2.81-.61)),16.);
       outgoingLight=outgoingLight*(.79+.31*R.y)+vec3(.62,.71,.78)*(rim+.34*band)*(.26+.74*smoothstep(.33,1.94,portPos.y));
     }
     if(nature>.1) outgoingLight*=.97+.15*sin(dot(floor(portPos*43.),vec3(13.69,8.32,21.61)));
     #include <opaque_fragment>
   `,
        )
  }
  return material
}
