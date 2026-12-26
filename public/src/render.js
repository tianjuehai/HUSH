import * as T from 'three';
import { FXAAShader } from '../lib/shaders/FXAAShader.js';
// Linear half-float scene, a depth-reconstructed camera pass and FXAA in display space.
const vs = `varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`;
const fs = `
#include <common>
#include <tonemapping_pars_fragment>
varying vec2 vUv;
uniform sampler2D src,dep,glow;
uniform vec2 invSize,motion;
uniform float grain,intensity,aspect,scaleY,hi,threat,menu;
float linearZ(vec2 uv){return 1.2/(30.-texture2D(dep,uv).r*29.96);}
vec3 view(vec2 uv){return vec3((uv*2.-1.)*scaleY*vec2(aspect,1.),-1.)*linearZ(uv);}
float rnd(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
void main(){
 vec2 uv=vUv;vec3 p=view(uv);float z=-p.z;
 vec3 n=normalize(cross(dFdx(p),dFdy(p)));vec3 col=texture2D(src,uv).rgb;
 if(hi>.5){
  float occ=0.;float a=rnd(floor(uv/invSize))*.85;
  for(int i=0;i<12;i++){
   a+=2.39996;vec2 ray=vec2(cos(a)/aspect,sin(a));vec3 delta=view(uv+ray*min(.135,.095/z)*(.06+float(i)*.084))-p;
   float len=length(delta);occ+=max(dot(n,delta)/max(.001,len)-.13,0.)*(1.-smoothstep(.03,.43,len));
  }
  col*=1.-min(occ*.145,.56);
  vec3 up=vec3(0.,1.,0.);
  if(dot(n,up)>.70&&z>1.2&&uv.y<.55){
   vec3 rd=reflect(normalize(p),n);vec3 hit=p+.035*n;float stepLen=.052;
   for(int j=0;j<22;j++){
    hit+=rd*stepLen;stepLen*=1.13;vec2 sampleUV=.5-hit.xy/(2.*hit.z*vec2(aspect,1.)*scaleY);
    if(any(lessThan(sampleUV,vec2(0.)))||any(greaterThan(sampleUV,vec2(1.)))||hit.z>-.1)break;
    float dz=-hit.z-linearZ(sampleUV);
    if(dz>0.&&dz<stepLen*1.75){col+=texture2D(src,sampleUV).rgb*.092*smoothstep(.0,.22,1.-sampleUV.y)*(1.-float(j)/24.);break;}
   }
  }
 }
 if(length(motion)>.0005){for(int j=1;j<5;j++)col+=texture2D(src,uv+motion*float(j)*.18).rgb;col/=5.;}
 vec3 b=texture2D(glow,uv).rgb;
 col+=b*.22;col*=intensity;
 col=ACESFilmicToneMapping(col);
 col=mix(vec3(dot(col,vec3(.2126,.7152,.0722))),col,.78);
 col=pow(max(vec3(0.),col),vec3(.455));
 vec2 v=uv-.5;float corner=dot(v,v)*1.65;
 col=col*vec3(.98,1.012,1.02)+vec3(.002,.009,.012);
 col*=1.-smoothstep(.12,.92,corner)*(.78+menu*.15);col+=threat*vec3(.52,.013,.006)*corner;
 col+=(rnd(uv/invSize+grain)-.5)*(.031+.013*menu);
 gl_FragColor=vec4(col,1.);
}`;
export function createRenderer(canvas) {
  const ctx = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    powerPreference: 'high-performance',
  });
  if (!ctx) throw Error('浏览器没有开启 WebGL2 硬件加速');
  const renderer = new T.WebGLRenderer({ canvas, context: ctx });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  const float = !!ctx.getExtension('EXT_color_buffer_float'),
    type = float ? T.HalfFloatType : T.UnsignedByteType;
  const rt = new T.WebGLRenderTarget(1, 1, { type, depthTexture: new T.DepthTexture(1, 1) }),
    aa = new T.WebGLRenderTarget(1, 1, { depthBuffer: false }),
    low = new T.WebGLRenderTarget(1, 1, { type, depthBuffer: false }),
    blur = low.clone();
  const flat = new T.Scene(),
    cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1),
    quad = new T.Mesh(new T.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  flat.add(quad);
  const vals = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { value: v }]));
  const u = vals({
    src: rt.texture,
    dep: rt.depthTexture,
    glow: blur.texture,
    grain: 0,
    intensity: 1,
    aspect: 1,
    scaleY: 1,
    invSize: new T.Vector2(),
    hi: 1,
    threat: 0,
    motion: new T.Vector2(),
    menu: 0,
    toneMappingExposure: 1,
  });
  const grade = new T.ShaderMaterial({
    uniforms: u,
    vertexShader: vs,
    fragmentShader: fs,
    toneMapped: false,
  });
  // One exit avoids a spurious uninitialized-return warning in ANGLE's HLSL compiler.
  const fxaa = FXAAShader.fragmentShader
    .replace('texture( tex2D, uv )', 'textureLod( tex2D, uv, 0.0 )')
    .replace(
      /if \( ShouldSkipPixel[\s\S]*?float pixelBlend/,
      'if(!ShouldSkipPixel(luminance)){ float pixelBlend',
    )
    .replace('return Sample( tex2D, uv );', '} return Sample( tex2D, uv );');
  const final = new T.ShaderMaterial({
    ...FXAAShader,
    fragmentShader: fxaa,
    vertexShader: vs,
    toneMapped: false,
  });
  final.uniforms.tDiffuse.value = aa.texture;
  const bloom = new T.ShaderMaterial({
    uniforms: vals({ image: rt.texture, dir: new T.Vector2(), gate: 1 }),
    vertexShader: vs,
    fragmentShader: `varying vec2 vUv;uniform sampler2D image;uniform vec2 dir;uniform float gate;void main(){vec3 c=vec3(0.);float s=0.;for(int i=-6;i<=6;i++){float fi=float(i),w=exp(-.074*fi*fi);vec3 p=texture2D(image,vUv+dir*fi).rgb;c+=w*min(max(p-.52*gate,0.),vec3(4.));s+=w;}gl_FragColor=vec4(c/s,1.);}`,
    toneMapped: false,
  });
  function pass(mat, dest) {
    renderer.setRenderTarget(dest);
    quad.material = mat;
    renderer.render(flat, cam);
  }
  function size(quality = 1) {
    const requested =
        quality === 2
          ? Math.min(1.45, Math.max(1.2, devicePixelRatio))
          : Math.min(devicePixelRatio, 1) * (quality === 0 ? 0.72 : 1),
      budget = [1100000, 2100000, 3700000][quality] || 2100000,
      ratio = Math.min(requested, Math.sqrt(budget / Math.max(1, innerWidth * innerHeight))),
      w = Math.max(4, Math.floor(innerWidth * ratio)),
      h = Math.max(4, Math.floor(innerHeight * ratio));
    renderer.setSize(w, h, false);
    rt.setSize(w, h);
    aa.setSize(w, h);
    for (const t of [low, blur]) t.setSize(Math.floor(w / 4), Math.floor(h / 4));
    u.aspect.value = w / h;
    u.invSize.value.set(1 / w, 1 / h);
    final.uniforms.resolution.value.copy(u.invSize.value);
    u.hi.value = quality ? 1 : 0;
  }
  size();
  return {
    renderer,
    size,
    render(scene, camera, t, ev, dx, dy, danger, isMenu) {
      renderer.setRenderTarget(rt);
      renderer.render(scene, camera);
      let b = bloom.uniforms;
      b.dir.value.set(1 / low.width, 0);
      b.gate.value = 1;
      b.image.value = rt.texture;
      pass(bloom, low);
      b.image.value = low.texture;
      b.dir.value.set(0, 1 / low.height);
      b.gate.value = 0;
      pass(bloom, blur);
      u.grain.value = t * 13;
      u.intensity.value = ev;
      u.motion.value.set(dx, dy).clampLength(0, 0.012);
      u.threat.value = danger;
      u.menu.value = +isMenu;
      u.scaleY.value = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
      pass(grade, aa);
      pass(final, null);
    },
  };
}
