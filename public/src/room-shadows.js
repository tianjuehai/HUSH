import { ShaderChunk, Vector4 } from 'three';
import { H, doors, front, gap, openings } from './plan.js';

// A point-shadow cubemap for every lamp would cost six extra scene draws
// per light. Instead, intersect the light-to-surface segment with the room
// partitions, letting light spill through the actual open doorway only.
const mask = `
uniform bool maskRooms;
uniform vec4 passages[3];
uniform float circuits[15];
// Ambient bounce belongs to the surface's room, not the camera's. This
// keeps the next room black while standing in a bright doorway.
float bounceAt(vec3 p) {
  int floorIndex=int(clamp(floor((p.y+.02)/${H}),0.,2.));
  int index=abs(p.x)<1.32 ? 4 : ((p.z>0.?2:0)+(p.x>0.?1:0));
  return mix(.32,1.,circuits[5*floorIndex+index]);
}
float roomLight(vec3 surface, vec3 source) {
  float f = clamp(floor(source.y / ${H}),0.,2.);
  float base = f * ${H};
  if (surface.y < base-.035 || surface.y > base+${H}-.04) return 0.;
  float src = sign(source.x) * step(1.32,abs(source.x));
  float dst = sign(surface.x) * step(1.32,abs(surface.x));
  if (src == dst) {
    if (src == 0. || surface.z*source.z >= 0.) return 1.;
    // The central lintel links the two rooms on this side of the stairs.
    vec2 openingPair = vec2[3](${openings.map((pair) => `vec2(${pair.join(',')})`).join(',')})[int(f)];
    float opening = src > 0. ? openingPair.y : openingPair.x;
    float t = -source.z / (surface.z-source.z);
    vec2 hit = mix(source.xy,surface.xy,t);
    float top = src < 0. && f!=1. ? 1.18 : 2.33;
    return .42*(1.-smoothstep(.52,.69,abs(hit.x-opening)))*(1.-smoothstep(top-.14,top,hit.y-base));
  }
  if(src*dst < 0.) return 0.;
  float side=src+dst;
  float t=(1.32*side-source.x)/(surface.x-source.x);
  vec2 hit=mix(source.yz,surface.yz,t);
  vec4 openDoors=passages[int(f)];
  float aperture = side<0. ? (hit.y<0. ? openDoors.x : openDoors.y) : (hit.y<0. ? openDoors.z : openDoors.w);
  float d=abs(abs(hit.y)-${front});
  return .56*aperture*(1.-smoothstep(${gap / 2 - 0.13},${gap / 2},d))*(1.-smoothstep(2.12,2.33,hit.x-base));
}`;
export function roomShadows(scene) {
  const passages = [new Vector4(), new Vector4(), new Vector4()];
  const enabled = { value: false },
    circuits = new Float32Array(15);
  const materials = new Set();
  scene.traverse((o) => {
    if (o.material?.isMeshStandardMaterial) materials.add(o.material);
  });
  // Only change this scene's PBR materials; keep the vendored Three.js intact.
  const pointCall = 'getPointLightInfo( pointLight, geometryPosition, directLight );';
  const chunk = ShaderChunk.lights_fragment_begin.replace(
    pointCall,
    `${pointCall}
    if(maskRooms && directLight.visible && pointLight.distance>2.) {
      directLight.color *= roomLight(cameraPosition+geometryPosition*mat3(viewMatrix),cameraPosition+pointLight.position*mat3(viewMatrix));
    }`,
  );
  for (const material of materials)
    material.onBeforeCompile = (shader) => {
      shader.uniforms.circuits = { value: circuits };
      shader.uniforms.passages = { value: passages };
      shader.uniforms.maskRooms = enabled;
      shader.fragmentShader =
        mask +
        '\n' +
        shader.fragmentShader.replace('#include <lights_fragment_begin>', chunk).replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
        if(maskRooms){
          float bounce=bounceAt(cameraPosition+geometryPosition*mat3(viewMatrix));
          reflectedLight.indirectDiffuse*=bounce;
          reflectedLight.indirectSpecular*=bounce;
        }`,
        );
    };
  return (state, menu) => {
    enabled.value = !menu;
    circuits.set(state.lit);
    for (const d of doors)
      passages[d.f].setComponent(d.i % 4, state.open[d.i] && !(d.i === 7 && state.collapse) ? 1 : 0);
  };
}
