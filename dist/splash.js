// A water entry stays at its course position. Both the sheet of foam and
// the droplets are evaluated from the recorded age, even on a reverse seek.
import * as T from './three.module.js';
import {sharedGLSL} from './water.js';
import {setWaterUniforms} from './breakaway.js';

const capacity=16,life=2,perFan=148;
function rings(){
 const pos=[],index=[],n=40;
 for(const radius of [0,.22,.38,.48,.56,.67,.8,1]){
   for(let i=0;i<n;i++){
     const a=i*2*Math.PI/n,j=pos.length/3,k=i===n-1?j+1-n:j+1;
     pos.push(Math.cos(a)*radius,Math.sin(a)*radius,radius);
     if(radius)index.push(j-n,k-n,j,k-n,k,j);
   }
 }
 const g=new T.InstancedBufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
 g.setIndex(index);
 return g;
}
const attributes=`
 attribute vec4 origin, motion;
 float random1(float x){return fract(sin(x)*43758.5453);}
`;
const sheetVertex=sharedGLSL.replace(/uBands\[28\]/g,'0.0')+attributes+`
 uniform vec3 coast;
 uniform vec4 shape;
 uniform float clock, travel;
 varying vec2 uvFoam;
 varying vec4 detail;
 void main(){
   float age=origin.w, power=motion.z, seed=motion.w;
   vec2 velocity=vec2(motion.x,-motion.y);
   float speed=length(velocity);
   vec2 forward=speed>.01?velocity/speed:vec2(0.,-1.);
   vec2 side=vec2(-forward.y,forward.x);
   float flow=min(speed*.029,1.7);
   float spread=1.-exp(-4.2*age);
   float radius=(.19+.23*power)+(.42+.88*power)*(spread+age*.21);
   float angle=atan(position.y,position.x+.0001);
   float ripple=sin(angle*7.+seed)+.5*sin(angle*13.-seed)+.5*cos(angle*3.+seed);
   float width=radius*(1.+.105*ripple);
   // A pair of raised, scalloped lips, strongest across the path of entry.
   float burst=smoothstep(0.,.11,age)*(1.-smoothstep(.11,.24+power*.22,age));
   float rim=max(0.,1.-abs(position.z-.54)*5.5);
   float crest=.19*power*burst*rim*(.25+.68*abs(position.x)*1.8)*(.74+.26*ripple);
   vec3 p=origin.xyz;
   p.xz+=width*(position.x*side+position.y*forward*(1.+.78*flow))
         +forward*flow*spread*(.59+.59*power);
   p.y=shore(p.x/coast.x,(travel-p.z)*coast.y,clock,shape.x,shape.y,coast.z,shape.z)*coast.z
         +shape.w*chop(p.x,travel-p.z,clock)+.032+crest;
   uvFoam=position.xy;
   detail=vec4(age,power,seed,crest);
   gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
 }`;
const sheetFragment=`
 varying vec2 uvFoam;
 varying vec4 detail;
 float hash(vec2 p){
   vec3 v=fract(p.xyx*vec3(.1031,.103,.0973));
   v+=dot(v,v.yzx+33.33);
   return fract((v.x+v.y)*v.z);
 }
 float noise(vec2 p){
   vec2 i=floor(p),f=fract(p);
   f=f*f*(3.-2.*f);
   return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
 }
 void main(){
   float t=detail.x,strength=detail.y,crest=detail.w;
   vec2 p=uvFoam*(8.+t*2.)+detail.z;
   float lace=.49*noise(p)+.32*noise(2.6*p+vec2(t,-t))+.19*noise(8.7*p);
   float r=length(uvFoam)+.48*(lace-.5);
   float lip=1.-smoothstep(.02,.23,abs(r-.55-.11*t));
   float opacity=(1.-smoothstep(.64,1.,r))*(1.-smoothstep(.14,.83+.80*strength,t));
   float white=smoothstep(.35,.68,lace+.12*lip+.26*crest-.095*t);
   vec3 ink=mix(vec3(.32,.85,.91),vec3(.97,1.,1.),white);
   gl_FragColor=vec4(ink,opacity*min(1.,.26+.78*strength)*(.07+.51*white+.12*lip)*(1.-smoothstep(.04,.31,crest)));
 }`;
const sprayVertex=attributes+`
 uniform float pointScale;
 varying float opacity, mist;
 void main(){
   float t=origin.w,strength=motion.z,i=position.x+motion.w*10.;
   float a=position.x*2.399963+motion.w;
   float u=random1(i+.21),v=random1(i+1.91),w=random1(i+3.1);
   float lift=(1.1+4.*strength)*(.33+.89*u);
   float spread=(.26+2.17*strength)*(.3+.99*v);
   mist=step(.73,random1(i+1.55));
   lift*=1.-mist*.43;
   vec3 p=origin.xyz;
   p.xz+=vec2(cos(a),sin(a))*(.08+.22*v*strength+t*spread);
   p.xz+=vec2(motion.x,-motion.y)*(.045+.24*w)*t;
   p.y+=.045+t*(lift-7.6*t);
   vec4 eye=viewMatrix*vec4(p,1.);
   gl_Position=projectionMatrix*eye;
   float size=mix(7.+48.*w*w,(75.+130.*v)*(.65+.6*t),mist);
   gl_PointSize=clamp(size*(.48+.64*strength)*pointScale/max(.5,-eye.z),1.,72.);
   opacity=(.36+.55*v)*min(1.,strength*1.6)*(1.-smoothstep(.11,.27+.47*u*strength,t));
 }`;
const sprayFragment=`
 varying float opacity, mist;
 void main(){
   float r=length(gl_PointCoord*2.-1.);
   float edge=mix(1.-smoothstep(.29,1.,r),.44*(1.-smoothstep(.0,.97,r)),mist);
   gl_FragColor=vec4(.87,.99,1.,opacity*edge);
 }`;

export function makeSplash(scene){
 const origin=new T.InstancedBufferAttribute(new Float32Array(4*capacity),4).setUsage(T.DynamicDrawUsage);
 const motion=origin.clone(),surface=rings(),drops=new T.InstancedBufferGeometry();
 const ids=new Float32Array(perFan*6*3);
 for(let i=0;i<ids.length;i+=3)ids[i]=i/3;
 drops.setAttribute('position',new T.BufferAttribute(ids,3));
 const uniforms={uBands:{value:null},coast:{value:new T.Vector3()},shape:{value:new T.Vector4()},
   clock:{value:0},travel:{value:0},pointScale:{value:1}};
 const foam=new T.Mesh(surface,new T.ShaderMaterial({vertexShader:sheetVertex,fragmentShader:sheetFragment,uniforms,
   transparent:true,depthWrite:false,forceSinglePass:true,side:T.DoubleSide}));
 const spray=new T.Points(drops,new T.ShaderMaterial({vertexShader:sprayVertex,fragmentShader:sprayFragment,uniforms,
   transparent:true,depthWrite:false}));
 foam.name='Entry foam';spray.name='Entry spray';foam.renderOrder=4;spray.renderOrder=5;
 for(const o of [foam,spray]){
   o.geometry.setAttribute('origin',origin);o.geometry.setAttribute('motion',motion);
   o.frustumCulled=false;o.visible=false;scene.add(o);
 }
 const active=[];
 return function(r){
   active.length=0;
   // Adjacent limbs entering together make one fan. Keep the higher
   // energy crossing, including when a board and its rider land together.
   if(!r.offshore)for(const e of r.entries){
     if(e.power<.075||r.t<e.time||r.t-e.time>=life)continue;
     const near=active.findIndex(p=>Math.abs(p.time-e.time)<.065&&(p.x-e.x)**2+(p.s-e.s)**2<.88);
     if(near>=0){if(e.power>active[near].power)active[near]=e}
     else active.push(e);
   }
   if(active.length>capacity)active.splice(0,active.length-capacity);
   foam.visible=active.length>0;
   spray.visible=foam.visible&&r.options.spray>0&&active.some(e=>r.t-e.time<1);
   if(!foam.visible)return;
   setWaterUniforms(foam.material,r);
   const count=r.options.spray/100;
   uniforms.pointScale.value=Math.max(1,count)**-.32;
   drops.setDrawRange(0,Math.round(perFan*count));
   surface.instanceCount=drops.instanceCount=active.length;
   for(let i=0;i<active.length;i++){
     const e=active[i];
     origin.setXYZW(i,e.x,e.y,r.d-e.s,r.t-e.time);
     motion.setXYZW(i,e.vx,e.vs,e.power,(e.time*73.71+e.x*3.79)%37);
   }
   origin.needsUpdate=motion.needsUpdate=true;
 };
}
