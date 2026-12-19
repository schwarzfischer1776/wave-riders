// Use the original local mesh coordinates, so the marks stick to the
// jersey, limbs and board as each individual piece rolls in the water.
import * as T from './three.module.js';

export function seriousHit(r){
 if(r.swallowed||r.armOnly||r.brush||r.boardKick||r.lastImpact?.boardKick)return false;
 if(r.secondary)return r.impactG>=18;
 return r.npcHit||!r.life||r.impactG>=30;
}
const paint=`
 varying vec3 stainLocal;
 uniform vec4 stainProfile;
 float specks(vec3 p){
   vec3 cell=floor(p);
   float seed=fract(sin(dot(cell,vec3(73.23,31.43,91.87)))*2923.6);
   vec3 center=.27+.46*fract(seed*vec3(13.9,17.1,43.9));
   return 1.-smoothstep(.12,.19,distance(fract(p),center)-.16*seed);
 }
 vec3 bloodMarks(vec3 color){
   vec3 p=stainLocal;
   p.y=p.y*stainProfile.x-stainProfile.y;
   float line=p.y+.33*p.x+sin(28.*p.z+17.*p.x)*.036;
   float edge=.026*sin(68.*p.x-39.*p.y)+.015*sin(97.*p.z+55.*p.y);
   float area=abs(line)+edge+.08*abs(p.z);
   float ink=1.-smoothstep(stainProfile.z*.65,stainProfile.z,area);
   vec3 uv=p*vec3(8.5,6.8,8.5);
   float fleck=max(specks(uv+2.7),specks(uv*2.7+.3));
   ink=max(ink,fleck*stainProfile.w);
   float shine=.5+.5*sin(p.z*54.+p.x*83.-p.y*31.);
   vec3 red=mix(vec3(.32,.001,.012),vec3(.94,.006,.029),.25+.46*shine+.25*fleck);
   return mix(color,red,clamp(ink,0.,.98));
 }`;

const original=new WeakMap(),variants=new WeakMap();
function stained(material,profile){
 const base=original.get(material)??material;
 if(!profile)return base;
 let cache=variants.get(base);
 if(!cache){cache=new Map();variants.set(base,cache)}
 if(cache.has(profile))return cache.get(profile);
 const m=base.clone(),wet=!!base.isShaderMaterial;
 if(wet)m.uniforms={...base.uniforms}; // Follow the same sampled wave.
 m.name='Blood on '+profile;
 m.customProgramCacheKey=()=>wet?'blood-wet':'blood-dry';
 m.onBeforeCompile=shader=>{
   shader.uniforms.stainProfile={value:profiles[profile]};
   shader.vertexShader='varying vec3 stainLocal;\n'+shader.vertexShader.replace(/void main\s*\(\s*\)\s*\{/,'void main(){ stainLocal=position;');
   shader.fragmentShader=paint+'\n'+(wet?
     shader.fragmentShader.replace('vec4(ink,','vec4(bloodMarks(ink),'):
     shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\n diffuseColor.rgb=bloodMarks(diffuseColor.rgb);'));
 };
 cache.set(profile,m);original.set(m,base);
 return m;
}
// Local height scale, stain centre, soaked width and splatter intensity.
const profiles={
 jersey:new T.Vector4(1,.125,.129,1),
 collar:new T.Vector4(1,.427,.126,1),
 core:new T.Vector4(1,.16,.207,1),
 shorts:new T.Vector4(1,.026,.076,1),
 leg:new T.Vector4(.43,.055,.134,1),
 joint:new T.Vector4(.35,.028,.114,1),
 face:new T.Vector4(1,-.062,.067,.88),
 spatter:new T.Vector4(.4,-1,.01,.88),
 deck:new T.Vector4(1,.04,.055,.89)
};
export function markFall(group,injury,events=[]){
 const key=injury?1+events.length:0;
 if(group.userData.injury===key)return;
 group.userData.injury=key;
 const neck=events.some(e=>e.part==='neck'),waist=events.some(e=>e.part==='waist');
 for(const limb of group.children){
   const side=limb.name.endsWith(' L')?-1:1;
   const arm=/^(Arm|Forearm)/.test(limb.name);
   const hit=events.some(e=>e.side===side&&(arm?e.part==='arm'||e.part==='elbow':e.part==='leg'||e.part==='knee'));
   for(const mesh of limb.children){
     const name=mesh.name;
     let profile=null;
     if(injury){
       if(name==='Sun and swell jersey')profile=waist?'core':neck?'collar':'jersey';
       else if(name==='Board shorts')profile='shorts';
       else if(name==='Windswept hair')profile=neck?'face':'spatter';
       else if(name==='Sunburst shortboard')profile='deck';
       else if(name!=='Leash')profile=hit?(arm?'joint':'leg'):'spatter';
     }
     mesh.material=stained(mesh.material,profile);
     for(const sub of mesh.children)if(sub.isMesh)sub.material=stained(sub.material,profile);
   }
 }
}
