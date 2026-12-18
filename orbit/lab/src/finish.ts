import * as T from 'three'
// Orthographic view-space contact shading. Work in world units, so changing the
// zoom does not turn thin trim into dark outlines. No network textures or HDRIs.
const fragment = `
 uniform sampler2D pixels;
 uniform sampler2D depths;
 uniform vec2 texel;
 uniform float scale;
 varying vec2 uv0;
 float z(vec2 p){return texture2D(depths,p).x*799.9;}
 float mild(float a,float b){return abs(a)<abs(b)?a:b;}
 void main(){
   vec3 color=texture2D(pixels,uv0).rgb;
   float here=z(uv0);
   vec2 u=vec2(texel.x,0.),v=vec2(0.,texel.y);
   vec2 slope=vec2(mild(z(uv0+u)-here,here-z(uv0-u)),mild(z(uv0+v)-here,here-z(uv0-v)));
   vec3 light=vec3(0.);
   float ao=0.;
   vec2 dir=vec2(1.,0.);
   for(int i=0;i<24;i++){
    float f=(float(i)+.5)/24.;
    float rad=.029+.424*f*f;
    vec2 offset=scale*rad*dir;
    vec2 p=uv0+texel*offset;
    float diff=here-z(p);
    float height=diff+clamp(dot(slope,offset),-rad*1.6,rad*1.6);
    ao+=smoothstep(.009,.025+rad*.58,height)*(1.-smoothstep(.26,1.49,abs(diff)));
    vec3 s=texture2D(pixels,p).rgb;
    light+=max(s-vec3(.67,.54,.38),vec3(0.))*smoothstep(.78,.98,s.x)*(.97-.6*f);
    dir=mat2(-.737369,-.67549,.67549,-.737369)*dir;
   }
   color*=1.-min(.52,ao*.032)*vec3(.98,.985,1.);
   color+=light*.038;
   color=color*vec3(1.017,1.,.982)+vec3(.003,.002,.005);
   gl_FragColor=vec4(color,1.);
   #include <colorspace_fragment>
 }`
export class Finish {
  target = new T.WebGLRenderTarget(1, 1, {
    samples: 4,
    depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
  })
  quad = new T.Scene()
  camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  screen = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        pixels: { value: this.target.texture },
        depths: { value: this.target.depthTexture },
        texel: { value: new T.Vector2() },
        scale: { value: 1 },
      },
      vertexShader: 'varying vec2 uv0;void main(){uv0=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: fragment,
    }),
  )
  constructor() {
    this.quad.add(this.screen)
  }
  draw(r: T.WebGLRenderer, world: T.Scene, c: T.Camera, px: number) {
    const { x, y } = r.getDrawingBufferSize(new T.Vector2())
    this.target.setSize(x, y)
    const u = this.screen.material.uniforms
    u.texel.value.set(1 / x, 1 / y)
    u.scale.value = Math.max(8, Math.min(px * r.getPixelRatio(), 120))
    r.setRenderTarget(this.target)
    r.render(world, c)
    r.setRenderTarget(null)
    r.render(this.quad, this.camera)
  }
  dispose() {
    this.target.dispose()
    this.screen.geometry.dispose()
    this.screen.material.dispose()
  }
}
