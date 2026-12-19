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

 const aspect={value:1};
 // Two instanced draws. For mist, shape is flight direction and stretch.
 // For beads, the same quad is upright with a slightly irregular outline.
 function layer(name,capacity,order,fragmentShader,uniforms={}){
   const geom=new T.InstancedBufferGeometry().copy(wash.geometry);
   const attribute=()=>new T.InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage);
   const state=attribute(),shape=attribute();
   geom.setAttribute('particle',state);geom.setAttribute('shape',shape);
   const mesh=new T.Mesh(geom,new T.ShaderMaterial({
     ...overlay,uniforms:{aspect,...uniforms},
     vertexShader:`attribute vec4 particle,shape;uniform float aspect;
       varying vec2 uvDrop;varying float strength,kind;
       void main(){
         uvDrop=position.xy;strength=particle.w;kind=shape.w;
         vec2 along=shape.xy,across=vec2(along.y,-along.x);
         vec2 d=(across*position.x+along*position.y*shape.z)*particle.z;
         gl_Position=vec4(particle.xy+d*vec2(1./aspect,1.),0.,1.);
       }`,fragmentShader
   }));
   mesh.name=name;mesh.frustumCulled=false;mesh.renderOrder=order;root.add(mesh);
   return {mesh,
     clear(){geom.instanceCount=0;mesh.visible=false},
     add(x,y,r,alpha,dx,dy,stretch,kind){
       if(geom.instanceCount>=capacity||alpha<=.002||abs(x)>1.16||abs(y)>1.22)return;
       const i=geom.instanceCount++;
       state.setXYZW(i,x,y,r,alpha);
       shape.setXYZW(i,dx,dy,stretch,kind);
     },
     finish(){
       mesh.visible=geom.instanceCount>0;
       if(mesh.visible)state.needsUpdate=shape.needsUpdate=true;
     }};
 }
 const fan=layer('Rail mist',1400,91,`
   varying vec2 uvDrop;varying float strength,kind;
   void main(){
     vec2 p=uvDrop;
     p.x*=1.+.32*p.y;
     float r=dot(p,p);
     if(r>=1.)discard;
     float a=1.-smoothstep(.04,1.,r);
     vec3 c=mix(vec3(.64,.93,1.),vec3(.99,1.,1.),a);
     if(kind>1.5){
       float rim=smoothstep(.3,.82,r)*(1.-smoothstep(.8,1.,r));
       float glint=1.-smoothstep(.04,.31,length(p-vec2(-.26,.45)));
       c=mix(vec3(.07,.38,.48),vec3(.92,1.,1.),clamp(.65-.6*p.y+glint,0.,1.));
       a=.12*a+.54*rim+.82*glint;
     }else if(kind>.5){
       a*=a;
     }
     gl_FragColor=vec4(c,strength*a);
   }`);
 const frame={value:null},resolution={value:new T.Vector2()},origin=new T.Vector2();
 const beads=layer('Lens droplets',180,92,`
   varying vec2 uvDrop;varying float strength,kind;
   uniform sampler2D frame;uniform vec2 resolution;
   void main(){
     vec2 p=uvDrop;
     p.x+=.048*sin(4.*p.y+kind);
     p.x*=1.08+.10*p.y+.055*cos(5.*p.y-kind);
     p.y*=1.09+.05*sin(5.*p.x+kind);
     float r=length(p);
     if(r>=1.)discard;
     // A curved layer of water bends the actual scene. The upper
     // reflection and lower bright rim move with the bead as it slips.
     vec2 px=1./resolution,uv=gl_FragCoord.xy*px;
     vec2 bend=(vec2(.0,.038)-p*(.079-.03*r))*vec2(resolution.y/resolution.x,1.);
     vec3 c=texture2D(frame,uv+bend).rgb;
     c=mix(c,texture2D(frame,uv+bend*.78+px).rgb,.42);
     c*=1.-.30*smoothstep(.53,.96,r);
     float reflection=1.-smoothstep(.03,.20,length((p-vec2(-.26,.54))*vec2(.77,1.6)));
     float edge=smoothstep(.47,.86,r)*max(.0,-p.y+.25*p.x);
     c=mix(c,vec3(.93,1.,1.),clamp(.86*reflection+.62*edge,0.,1.));
     gl_FragColor=vec4(c,strength*(1.-smoothstep(.78,1.,r)));
   }`,{frame,resolution});
 // Take one GPU copy only when there are visible drops. Reuse its
 // storage across frames and release it when the drawing buffer resizes.
 beads.mesh.onBeforeRender=renderer=>{
   const size=renderer.getDrawingBufferSize(resolution.value),old=frame.value;
   if(!old||old.image.width!==size.x||old.image.height!==size.y){
     old?.dispose();
     frame.value=new T.FramebufferTexture(size.x,size.y);
     frame.value.magFilter=frame.value.minFilter=T.LinearFilter;
   }
   renderer.copyFramebufferToTexture(origin,frame.value);
 };

 // Mix neighboring emission IDs so consecutive drops don't line up.
 // This generator is independent of the ride's traffic and physics.
 let seed=0;
 function random(){
   let n=seed=(seed+0x6d2b79f5)|0;
   n=Math.imul(n^(n>>>15),n|1);
   n^=n+Math.imul(n^(n>>>7),n|61);
   return ((n^(n>>>14))>>>0)/4294967296;
 }
 // Reconstruct from emission time instead of integrating during draws.
 // Each burst has independent seeds for mist and beads, so seeking,
 // frame rate and droplet lifetime cannot reshuffle the flying spray.
 function plume(id,side,power,age,gain,opacity){
   seed=Math.imul(id+1,0x9e3779b1);
   const count=Math.floor(random()+gain*power*(side?35:76));
   const rise=2.2+power*4.9,spread=.58+power*3.1;
   for(let i=0;i<count;i++){
     const sign=(random()<(side?.9:.5)?1:-1)*(side||1);
     const t=age-random()/30,life=.23+.23*random();
     const vx=-sign*spread*(.1+.92*random()),vy=rise*(.42+.75*random());
     const x=sign*(.57+.48*random())+vx*t,y=-1.05+.19*random()+t*(vy-6*t);
     const size=random()**3,soft=random()<.14;
     if(t<=0||t>=life)continue;
     const dx=vx*aspect.value,dy=vy-12*t,speed=hypot(dx,dy)||1;
     const fade=sat(t*48)*sat((life-t)*8)*opacity*(.36+.64*power);
     const radius=soft?.05+.11*size:.003+.018*size;
     fan.add(x,y,radius,fade*(soft?.16:.86),dx/speed,dy/speed,
       soft?1.6:1+min(2.4,speed*.3),soft?1:0);
     // Fine flecks separate from the tail of the heavier jets.
     if(!soft&&size>.58){
       fan.add(x-dx*t*.06,y-dy*t*.05,radius*.32,fade*.76,dx/speed,dy/speed,1.9,0);
       fan.add(x-dx*t*.08+.014*sign,y-dy*t*.1,radius*.17,fade*.63,dx/speed,dy/speed,1.5,0);
     }
   }
 }
 function droplets(id,side,power,age,gain,life,opacity,surface=false){
   seed=Math.imul(id+37,0x85ebca6b);
   const count=Math.floor(random()+gain*(surface?27:sat((power-.19)/.81)*(side?2.45:13)));
   for(let i=0;i<count;i++){
     const t=age-(surface?0:.085+.135*random());
     const sign=(random()<(side?.8:.5)?1:-1)*(side||1);
     const x=sign*(random()*1.14-.13),y=-.91+random()*(surface?1.86:.95+.94*power);
     const size=random()**2.5,phase=6.28*random(),radius=.009+.054*size;
     if(t<0||t>=life)continue;
     const slide=(.013+.09*size)*t*t;
     const fade=sat(t*40)*sat((life-t)/min(.46,life*.42))*opacity;
     const drift=.016*Math.sin(phase+t*4)*min(1,slide*5);
     beads.add(x+drift,y-slide,radius,fade*.9,0,1,1+.17*size+min(.52,slide),phase);
     if(size>.52)beads.add(x+.55*radius/aspect.value,y+1.55*radius-slide*.26,
       .24*radius,fade*.8,0,1,1.09,phase+2);
   }
 }
 function bubbles(time,since,speed,density,opacity){
   for(let id=Math.floor(time*30);id>=0&&time-id/30<1.32;id--){
     const t=time-id/30;
     if(t>since)break;
     seed=Math.imul(id+13,0x9e3779b1);
     const count=Math.floor(random()+density*(1+speed+(since-t<1/30?28:0)));
     for(let i=0;i<count;i++){
       const x=(random()<.5?1:-1)*(.21+.82*random()),y=-1.02+.56*random()+t*(.8+1.5*random());
       fan.add(x,y,.006+.027*random()**3,opacity*.72*sat(t*30)*sat((.6+.72*random()-t)*6),0,1,1.09,2);
     }
   }
 }
 let ride=null,last=0,under=false,crossed=-Infinity;
 return function update(r,fp,dt,clearance,opacity=1){
   root.visible=wash.visible=false;fan.clear();beads.clear();
   if(!fp||!r||r.offshore||r.over||r.crashAge>=0||!Number.isFinite(clearance)){
     ride=null;return;
   }
   if(ride!==r||r.review||r.t<last||r.t-last>.35){
     ride=r;under=clearance<0;crossed=-Infinity;
   }
   last=r.t;aspect.value=camera.aspect;
   const density=sqrt(min(6,max(0,r.options.spray*.01)));
   const gain=density*(r.options.faceSpray*.01),life=r.options.dropLife;
   if(under?clearance>.024:clearance<-.024){under=!under;crossed=r.t}
   const since=r.t-crossed,transition=sat(1-since*2.85);
   const depth=sat(-clearance*3.1);
   wash.visible=depth>0||transition>0&&density>0;
   water.value.set(sqrt(depth),r.t,(under?1:-1)*transition,min(1,density));
   if(under&&density)bubbles(r.t,since,sat(r.speed/58),density,opacity);
   if(!under&&gain){
     if(since<life)droplets(Math.floor(crossed*30),0,1,since,gain,life,opacity,true);
     for(const event of r.railSpray){
       const {id,time,side,power}=event,age=r.t-time;
       if(age<0)continue;
       if(time<crossed||age>max(.5,life+.22))break;
       if(age<.5)plume(id,side,power,age,gain,opacity);
       if(life&&age<life+.22)droplets(id,side,power,age,gain,life,opacity);
     }
   }
   fan.finish();beads.finish();
   root.visible=wash.visible||fan.mesh.visible||beads.mesh.visible;
 };
}
