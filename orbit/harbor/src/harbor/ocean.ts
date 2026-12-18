import type { Plan } from '../layout'
import * as T from 'three'
import { moorings, locate, type Moorings } from './buildings'
declare const ORBIT_REEF: string

// R: reefs and breakwaters, G: pier contact, B: light occluded below the apron.
function bathymetry(plan?: Plan, { pay, settle, tower } = moorings(0)) {
  const c = document.createElement('canvas')
  c.width = c.height = 1024
  const g = c.getContext('2d')!
  g.fillStyle = 'black'
  g.fillRect(0, 0, 1024, 1024)
  g.translate(512, 512)
  g.scale(16, 16)
  g.globalCompositeOperation = 'lighter'
  function wash(x: number, z: number, w: number, d: number, color: string, p = 0.12, yaw = 0) {
    g.save()
    g.translate(x, z)
    g.rotate(-yaw)
    g.scale(w, d)
    const fill = g.createRadialGradient(0, 0, 0, 0, 0, 1)
    fill.addColorStop(0, color)
    fill.addColorStop(p, color)
    fill.addColorStop(1, 'black')
    g.fillStyle = fill
    g.fillRect(-1, -1, 2, 2)
    g.restore()
  }
  const pile = (x: number, z: number, r = 0.42) => wash(x, z, r, r, '#00ff00', 0.49)
  if (plan) {
    const radius = Math.max(plan.rx, plan.ry)
    wash(-radius * 0.24, -radius * 0.37, radius * 0.95, radius * 0.56, '#df0000', 0.11, 0.52)
    wash(-radius * 0.27, radius * 0.54, radius * 1.13, radius * 0.49, '#cc0000', 0.14, 0.19)
    for (const p of plan.places.values()) {
      wash(p.x, p.y, 3.47, 3.16, '#0000e6', 0.42)
      for (let i = 0; i < 10; i++) {
        const a = (i * Math.PI) / 5
        pile(p.x + 2.04 * Math.cos(a), p.y + 1.83 * Math.sin(a), 0.48)
      }
    }
    for (const road of plan.roads)
      for (let i = 9; i < road.path.length - 7; i += 12) {
        const p = road.path[i]
        pile(p.x, p.y, 0.28)
      }
  } else {
    for (const [x, z, r] of [
      [-2.28, -18.69, 0.89],
      [-10.4, 1.84, 1.26],
      [-17.61, 15.24, 4.58],
      [-15, -12, 0.81],
      [15.42, 10, 0.93],
      [9, 24, 2.7],
    ]) {
      wash(x, z, r * 4.7, r * 3.2, '#c00000')
      wash(x, z, r * 1.48, r * 1.07, '#00ff00', 0.38)
      wash(x, z, r * 1.84, r * 1.51, '#0000eb', 0.46)
      for (let i = 0; i < 20; i++) {
        const a = i * 2.39996
        wash(
          x + Math.cos(a) * r * (1.19 + 0.16 * Math.sin(i * 6.35)),
          z + Math.sin(a) * r * 0.79,
          0.18 + 0.21 * Math.cos(i) ** 2,
          0.19 + 0.19 * Math.sin(i) ** 2,
          '#009400',
          0.28,
        )
      }
    }
    wash(-5, 11, 17, 8, '#ee0000', 0.39, 0.61)
    wash(-6, -8, 17, 7, '#cb0000', 0.31, -0.26)
    wash(1, -0.3, 11, 4, '#8c0000', 0.07, 0.53)
    wash(tower[0], tower[1], 6.54, 6.5, '#0000fa', 0.63)
    for (let i = 0; i < 24; i++) {
      const a = (i * Math.PI) / 12
      pile(tower[0] + 4.72 * Math.sin(a), tower[1] + 4.72 * Math.cos(a), i % 2 ? 0.59 : 0.92)
    }
    for (const [origin, w, d, count] of [
      [pay, 6.22, 4.74, 4],
      [settle, 8.91, 5.82, 5],
    ] as const) {
      wash(origin[0], origin[1], w * 0.81, d * 0.81, '#0000ff', 0.52, origin[2])
      for (const sign of [-1, 1]) {
        for (let j = 0; j < count; j++)
          pile(...locate(origin, (w - 1) * (j / (count - 1) - 0.5), sign * (d / 2 - 0.47)), 0.54)
        pile(...locate(origin, sign * (w / 2 - 0.5), 0), 0.54)
      }
    }
  }
  const t = new T.CanvasTexture(c)
  t.flipY = false
  return t
}
const noise = `
float hash(vec2 p){
 vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
 p3+=dot(p3,p3.yzx+33.33);
 return fract((p3.x+p3.y)*p3.z);
}
float n(vec2 p){
 vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.)),f.x),f.y);
}
float swell(vec2 p,float t){
 vec2 q=p*vec2(1.,1.67);float a=n(q*.79+vec2(-.1,t*.29));
 float b=n(q*vec2(2.91,5.17)+vec2(a*2.-t*.17,a*.7+t*.26));
 float c=n(q*vec2(9.15,12.7)+vec2(a*3.+b*1.8,t*.49+b));
 float d=n(q*vec2(21.,26.)+c+.29*t);
 return a*.427+b*.317+c*.189+d*.067;
}`
const floorVertex = `
 uniform sampler2D depthMap;
 uniform sampler2D albedo;
 varying vec3 pos;
 varying vec2 uv1a;
 varying vec3 local;
 ${noise}
 void main(){
   vec2 p=position.xz;
   float bank=texture2D(depthMap,p/64.+.5).r;
   vec2 surface=p/31.+.5;
   float height=texture2D(albedo,surface).g;
   float depth=.52+.81*(1.-bank)+.17*n(p*.63)-.116*(height-.42);
   pos=vec3(p.x,-depth,p.y);
   uv1a=surface;
   local=vec3(bank,height,depth);
   gl_Position=projectionMatrix*modelViewMatrix*vec4(pos,1.);
 }`
const floorFragment = `
 uniform sampler2D albedo;
 uniform float clock;
 varying vec3 pos;
 varying vec2 uv1a;
 varying vec3 local;
 ${noise}
 void main(){
    vec2 p=pos.xz;
    float a=swell(p,clock);
    vec2 distortion=vec2(a-.5,n(p*vec2(5.,9.)+a)-.5)*.0042;
    vec3 color=texture2D(albedo,uv1a+distortion).rgb;
    float light=.54+.54*n(p*.243)+.12*n(p*1.56);
    float shoal=clamp(local.x*(.77+light*.6)+.24*n(p*.45)+.09*n(p*1.82)-.185,0.,1.);
    float vein=smoothstep(.62,.87,a);
    float detail=texture2D(albedo,uv1a*1.951+distortion).g;
    vec3 deep=vec3(.006,.232,.339)+vec3(.016,.195,.225)*(light-.5);
    color=mix(deep,vec3(.008,.074,.112)+color*vec3(1.08,1.037,.935),.064+.936*shoal);
    color+=vec3(.056,.397,.37)*(detail-.53)*shoal+.09*vein*shoal;
    color+=vec3(.016,.039,.036)*(a-.4);
    gl_FragColor=vec4(pow(max(color,vec3(.007)),vec3(2.2)),1.);
 }`
const surfaceVertex = `
 varying vec2 world;
 varying vec2 screen;
 uniform float clock;
 ${noise}
 void main(){
  world=position.xz;
  vec3 p=position;
  p.y=(swell(world,clock)-.48)*.097;
  vec4 clip=projectionMatrix*modelViewMatrix*vec4(p,1.);
  screen=clip.xy*.5+.5;
  gl_Position=clip;
 }`
const surfaceFragment = `
 uniform float clock;
 uniform sampler2D depthMap;
 uniform sampler2D mirrored;
 uniform vec2 distortion;
 varying vec2 world;
 varying vec2 screen;
 ${noise}
 void main(){
   float swell0=swell(world,clock);
   float breeze=n(vec2(world.x*.792+world.y*.48,world.y*5.67-world.x*1.32)+vec2(.082*clock,.78*clock+1.45*swell0));
   float a=mix(swell0,breeze,.213);
   float dx=dFdx(a),dy=dFdy(a);
   float scale=clamp(.009/max(.0001,length(dFdx(world))),.143,2.);
   vec3 normal=normalize(vec3(-dx*scale*3.2,1.,dy*scale*2.1));
   vec3 view=normalize(vec3(0.,.43,.91));
   vec3 reflected=reflect(-view,normal);
   float fresnel=.038+.47*pow(1.-clamp(dot(view,normal),0.,1.),3.);
   vec3 map=texture2D(depthMap,(world+vec2(.74*(a-.5),.73*(a-.5)))/64.+.5).rgb;
   float micro=n(world*vec2(18.,36.)+a*3.3+clock*.4);
   float ripple=.82*a+.18*micro;
   float foam=(1.-smoothstep(.12,.58,abs(map.y-.41)))*smoothstep(.418,.66,ripple+.051*map.y)*smoothstep(.023,.103,map.y);
   float crest=smoothstep(.72,.871,ripple)*(.071+.54*map.y);
   float streak=exp(-pow((screen.x-.84+.18*(screen.y-.45))*3.,2.));
   float shine=pow(max(0.,dot(reflected,normalize(vec3(.174,.705,-.688)))),81.);
   float glitter=smoothstep(.47,.97,micro)*shine*(.46+.84*streak);
   float line=smoothstep(.668,.833,breeze)*smoothstep(.612,.87,micro+.12*a);
   glitter+=line*(.064+streak*.38)*smoothstep(.17,.58,a);
   vec2 uv=vec2(screen.x,1.-screen.y)+vec2(normal.x*2.,normal.z*2.+.52*(a-.5))*distortion;
   vec4 mirror=texture2D(mirrored,clamp(uv,.0,1.));
   float shade=map.z*.74;
   vec3 sky=mix(vec3(.0004,.038,.072),vec3(.127,.46,.597),smoothstep(.399,.799,ripple));
   vec3 env=mix(sky,mirror.rgb*.21,mirror.a);
   float amount=clamp(fresnel*.89+.17*mirror.a+.021,0.,.58);
   float highlights=clamp((foam*1.48+crest+glitter*1.51)*.949,0.,1.);
   vec3 col=mix(mix(env,vec3(0.,.023,.039),shade),vec3(.973,.995,1.),highlights);
   gl_FragColor=vec4(col,clamp(amount+shade*.94+highlights,0.,1.));
 }`
export async function reef() {
  const image = new Image()
  image.src = ORBIT_REEF
  await image.decode()
  return image
}
export function buildSea(image: HTMLImageElement, plan?: Plan) {
  const albedo = new T.Texture(image)
  albedo.wrapS = albedo.wrapT = T.MirroredRepeatWrapping
  albedo.needsUpdate = true
  albedo.anisotropy = 4
  const target = new T.WebGLRenderTarget(2, 2)
  const map = bathymetry(plan)
  const uniforms = {
    clock: { value: 0 },
    albedo: { value: albedo },
    depthMap: { value: map },
    mirrored: { value: target.texture },
    distortion: { value: new T.Vector2() },
  }
  const size = plan ? Math.max(142, Math.max(plan.rx, plan.ry) * 8) : 131
  const plane = (n: number) => new T.PlaneGeometry(size, size, n, n).rotateX(-Math.PI / 2)
  const bottom = new T.Mesh(
    plane(302),
    new T.ShaderMaterial({ uniforms, vertexShader: floorVertex, fragmentShader: floorFragment }),
  )
  const water = new T.Mesh(
    plane(122),
    new T.ShaderMaterial({
      uniforms,
      vertexShader: surfaceVertex,
      fragmentShader: surfaceFragment,
      transparent: true,
      depthWrite: false,
    }),
  )
  water.renderOrder = -3
  const shadow = new T.Mesh(
    plane(1),
    new T.ShadowMaterial({ opacity: 0.29, color: 0x012432, depthWrite: false }),
  )
  shadow.receiveShadow = true
  shadow.position.y = 0.003
  shadow.renderOrder = -2
  const group = new T.Group()
  group.add(bottom, water, shadow)
  function reflect(
    r: T.WebGLRenderer,
    scene: T.Scene,
    c: T.OrthographicCamera,
    look: T.Vector3,
    px: number,
  ) {
    const mirror = c.clone()
    mirror.position.y *= -1
    mirror.lookAt(look)
    const { x, y } = r.getSize(new T.Vector2())
    target.setSize(Math.max(1, Math.ceil(x * 0.62)), Math.max(1, Math.ceil(y * 0.62)))
    uniforms.distortion.value.set((0.53 * px) / x, (0.65 * px) / y)
    group.visible = false
    r.setClearColor(0, 0)
    r.setRenderTarget(target)
    r.render(scene, mirror)
    r.setRenderTarget(null)
    group.visible = true
  }
  function setQuays(quays: Moorings) {
    const fresh = bathymetry(undefined, quays)
    map.image = fresh.image
    map.needsUpdate = true
    fresh.dispose()
  }
  return {
    group,
    reflect,
    setQuays,
    clock: uniforms.clock,
    dispose: () => {
      albedo.dispose()
      map.dispose()
      target.dispose()
    },
  }
}
