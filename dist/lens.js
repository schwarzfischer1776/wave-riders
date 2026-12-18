// Near-eye spray lives in camera space. The rails and landing impulse
// launch the fan, while the actual eye waterline controls immersion.
import * as T from './three.module.js';

const {min,max,sqrt,abs,hypot}=Math;
const sat=x=>min(1,max(0,x));
export function makeLens(camera){
 const root=new T.Group();
 root.name='First-person spray';root.visible=false;camera.add(root);
 const overlay={transparent:true,depthTest:false,depthWrite:false};
 const water={value:new T.Vector4()};
 const wash=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
   ...overlay,uniforms:{water},
   vertexShader:`varying vec2 p;
     void main(){p=position.xy;gl_Position=vec4(p,0.,1.);}`,
   fragmentShader:`varying vec2 p;uniform vec4 water;
     void main(){
       float depth=water.x,t=water.y,life=abs(water.z);
       float edge=smoothstep(.35,1.25,length(p));
       float shade=.5-.5*p.y;
       vec3 tint=mix(vec3(.02,.66,.69),vec3(.008,.20,.34),.48*depth+.52*shade);
       float alpha=depth*(.30+.13*shade+.14*edge);
       if(life>0.){
         float wave=p.y-sign(water.z)*(1.-2.*life)*1.28;
         wave+=.082*sin(p.x*9.+5.*t)+.034*sin(p.x*25.-t*11.)+.011*sin(66.*p.x+t*8.);
         float crest=1.-smoothstep(.0,.13,abs(wave));
         float veil=(.11+.18*edge+.25*crest)*life*water.w;
         tint=mix(tint,vec3(.84,1.,1.),veil/(alpha+veil+.001));
         alpha+=veil;
       }
       gl_FragColor=vec4(tint,min(.67,alpha));
     }`
 }));
 wash.name='Surface wash';wash.renderOrder=90;wash.frustumCulled=false;root.add(wash);

 // One instanced draw for glancing foam, water beads and rising bubbles.
 const pool=Array.from({length:400},()=>({life:0}));
 const geom=new T.InstancedBufferGeometry().copy(wash.geometry);
 const state=new T.InstancedBufferAttribute(new Float32Array(pool.length*4),4).setUsage(T.DynamicDrawUsage);
 const shape=new T.InstancedBufferAttribute(new Float32Array(pool.length*4),4).setUsage(T.DynamicDrawUsage);
 geom.setAttribute('particle',state);geom.setAttribute('shape',shape);
 const aspect={value:1};
 const fan=new T.Mesh(geom,new T.ShaderMaterial({
   ...overlay,uniforms:{aspect},
   vertexShader:`attribute vec4 particle,shape;uniform float aspect;
     varying vec2 uvDrop;varying float strength,kind;
     void main(){
       uvDrop=position.xy;strength=particle.w;kind=shape.w;
       vec2 along=shape.xy,across=vec2(along.y,-along.x);
       vec2 d=(across*position.x+along*position.y*shape.z)*particle.z;
       gl_Position=vec4(particle.xy+d*vec2(1./aspect,1.),0.,1.);
     }`,
   fragmentShader:`varying vec2 uvDrop;varying float strength,kind;
     void main(){
       float r=dot(uvDrop,uvDrop);
       if(r>=1.)discard;
       float a=1.-smoothstep(.1,1.,r);
       vec3 c=vec3(.87,.99,1.);
       if(kind>.5){
         float rim=smoothstep(.3,.82,r)*(1.-smoothstep(.8,1.,r));
         vec2 h=uvDrop-vec2(-.26,.45);
         float glint=1.-smoothstep(.01,.12,dot(h,h));
         c=mix(vec3(.07,.38,.48),vec3(.92,1.,1.),clamp(.65-.6*uvDrop.y+glint,0.,1.));
         a=.12*a+.54*rim+.82*glint;
       }
       gl_FragColor=vec4(c,strength*a);
     }`
 }));
 fan.name='Rail mist';fan.frustumCulled=false;fan.renderOrder=91;root.add(fan);
 let ride=null,last=0,under=false,transition=0,cursor=0,carry=0,landing=0,seed=13;
 function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
 function clear(){
   root.visible=false;ride=null;transition=cursor=carry=0;
   for(const p of pool)p.life=0;
 }
 function launch(kind,side,power){
   const p=pool[cursor++%pool.length],size=random()**3;
   p.kind=kind;p.x=side*(.57+.45*random());p.y=-1.05+random()*.23;
   p.vx=-side*(.15+.93*random());p.vy=(1.1+3.45*random())*(.63+.74*power);
   p.r=.003+.016*size;p.alpha=.42+.42*random();p.life=.2+.33*random();
   if(kind===1){
     p.x=side*(.32+.67*random());p.y=1.94*random()-1;
     p.vy=-.03-.19*size;p.vx*=.025;
     p.r=.009+.033*size;p.life=.42+random()*.72;
   }else if(kind===2){
     p.x=side*(.21+.82*random());p.y=-1.02+.56*random();
     p.vy=.8+1.5*random();p.vx*=.11;
     p.r=.006+.027*size;p.life=.6+.72*random();
   }
   p.duration=p.life;
 }
 return function update(r,fp,dt,clearance){
   if(!fp||!r||r.offshore||r.over||r.crashAge>=0||!Number.isFinite(clearance)){
     if(ride)clear();return;
   }
   if(!(dt>0)||ride!==r||r.t<last||r.t-last>.35){
     clear();ride=r;under=clearance<0;landing=r.sinceLanding;
   }
   last=r.t;dt=min(max(dt||0,0),.09);aspect.value=camera.aspect;
   const scale=min(6,max(0,r.options.spray*.01)),density=sqrt(scale);
   const cross=under?clearance>.024:clearance<-.024;
   const hit=r.sinceLanding<landing&&r.sinceLanding<.15?sat((r.landingSpeed-1)/9):0;
   landing=r.sinceLanding;
   if(cross){under=!under;transition=1}
   const depth=sat(-clearance*3.1);
   wash.visible=depth>0||transition>0&&scale>0;
   water.value.set(sqrt(depth),r.t,(under?1:-1)*transition,min(1,density));
   transition=max(0,transition-dt*2.85);
   if(!scale){
     if(cursor)for(const p of pool)p.life=0;
     cursor=carry=transition=0;fan.visible=false;root.visible=wash.visible;return;
   }
   const speed=sat(r.speed/58),wet=r.grip??1;
   const power=sat(wet*(.035+.45*r.bite+.36*r.foam+.31*sat(r.sink*4))*(.4+.83*speed)+hit);
   // A crossing clears the old beads. The last sheet of water leaves
   // individual beads on emergence, and a short bubble cloud on entry.
   if(cross)for(const p of pool)p.life=0;
   carry+=density*(dt*(under?29+29*speed:167*power)+(cross?28:0)+hit*48);
   while(carry>=1){
     carry--;
     const side=random()<.5+.25*(r.steer||0)?1:-1;
     const bead=cross||random()<.055+.12*hit;
     launch(under?2:bead?1:0,side,power);
   }
   let count=0;
   for(const p of pool)if(p.life>0){
     p.life-=dt;if(p.life<=0)continue;
     p.x+=dt*p.vx;p.y+=dt*p.vy;
     if(!p.kind)p.vy-=dt*12.6;
     else if(p.kind===1)p.vy-=dt*.22;
     if(abs(p.x)>1.1||abs(p.y)>1.15){p.life=0;continue}
     const speed=hypot(p.vx*camera.aspect,p.vy)||1;
     const fade=sat(p.life*6)*sat((p.duration-p.life)*32);
     const edge=sat((abs(p.x)+.6*abs(p.y)-.23)*1.65);
     state.setXYZW(count,p.x,p.y,p.r,p.alpha*fade*edge);
     shape.setXYZW(count,p.vx*camera.aspect/speed,p.vy/speed,p.kind===0?1+min(2,speed*.3):1.09,p.kind);
     count++;
   }
   geom.instanceCount=count;fan.visible=!!count;root.visible=fan.visible||wash.visible;
   if(count){state.needsUpdate=shape.needsUpdate=true}
 };
}
