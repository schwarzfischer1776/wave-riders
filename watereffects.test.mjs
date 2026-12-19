import assert from 'node:assert/strict';
import {Group} from './dist/three.module.js';
import {Ride} from './dist/ride.js';
import {makeBreakaway} from './dist/breakaway.js';
import {makeImpact} from './dist/impact.js';
import {ReplayBuffer,ReplayView,replayEvents} from './dist/replay.js';

// Give the fall no cutting edge or impact impulse. Only the water can
// load a joint, and the initial wave or light tumble must stay clean.
function landing(wave,speed,goreEnabled=true){
 const limit=wave?10:200;
 const r=new Ride(false,()=>{},112,{crowd:0,width:100,amplitudeM:0,roughness:0,
   hipLimit:limit,shoulderLimit:limit});
 Object.assign(r,{x:-42,d:100,t:5,next:Infinity,y:2,speed,vy:-2,roll:.7,life:1,traffic:[],goreEnabled});
 const contact={kind:'body-body',time:r.t,point:{x:-42,y:2.6,s:100},otherId:1,g:12};
 r.startFall({speed:30,side:1,g:12,impulse:0,normalX:0,normalS:1,
   impactPoint:{x:0,y:.6,z:0},impactDir:{x:0,y:0,z:1},brush:!wave,contact},wave);
 const scene=new Group(),pieces=makeBreakaway(scene),buffer=new ReplayBuffer();
 pieces.start(r);pieces.update(r);buffer.capture(r);
 const next=()=>{r.advanceCrash(1/57);buffer.capture(r);pieces.update(r)};
 return {r,scene,pieces,buffer,next};
}
function read(scene){
 const drops=scene.getObjectByName('Impact droplets'),g=scene.getObjectByName('Water blooms').geometry;
 const indices=g.index.array.subarray(0,g.drawRange.count),n=indices.length?Math.max(...indices)+1:0;
 const m=drops.instanceMatrix.array.slice(0,16*drops.count);
 const pos=g.attributes.position.array.slice(0,n*3),alpha=g.attributes.opacity.array.slice(0,n);
 assert.ok(m.every(Number.isFinite)&&pos.every(Number.isFinite)&&alpha.every(Number.isFinite));
 assert.ok(n<=g.attributes.position.count&&drops.count<=drops.instanceMatrix.count);
 return {m,pos,alpha};
}
function clean(scene){
 const {m,alpha}=read(scene);
 assert.equal(m.length,0);assert.equal(alpha.length,0);
}
function splash(scene,e,d){
 const {m,pos,alpha}=read(scene);
 // Count the drops above the surface, excluding submerged wound caps.
 let above=0;
 for(let i=13;i<m.length;i+=16)if(m[i]>.04)above++;
 assert.ok(above>=24);
 assert.ok(alpha.some((a,i)=>a>.32&&Math.hypot(pos[i*3]-e.point.x,d-pos[i*3+2]-e.point.s)<.25));
}
for(const wave of [true,false]){
 const {r,scene,pieces,buffer,next}=landing(wave,wave?36:64);
 const fall=r.fall;
 clean(scene);
 while(!fall.events.length&&fall.age<1){next();if(!fall.events.length)clean(scene)}
 const first=fall.events[0];
 assert.ok(first?.water&&first.time>r.lastImpact.time+.45);
 assert.equal(first.part,wave?'leg':'waist');
 if(!wave)assert.ok(first.point.y<-.1);
 splash(scene,first,fall.origin);
 assert.ok(fall.group.userData.injury>0);
 pieces.update({...r,goreEnabled:false});clean(scene);
 pieces.update(r);splash(scene,first,fall.origin);
 while(fall.age<1.6)next();
 assert.ok(read(scene).alpha.some(a=>a>.35));
 if(wave)assert.ok(fall.events.some(e=>e.part==='arm'&&e.water));

 const {clip}=buffer,view=new ReplayView(),review=new Group(),fx=makeImpact(review);
 assert.ok(replayEvents(clip).some(e=>e.time===first.time));
 assert.ok(!clip.frames.some(f=>f.t===first.time));
 function seek(time,gore=true){
   view.sample({...clip,goreEnabled:gore},time);
   const c=view.effects[0];
   if(c)fx.seek(c,c.hit,time-c.hit.time);else fx.reset();
   return read(review);
 }
 seek(first.time-.00001);clean(review);
 const eventFrame=seek(first.time);
 splash(review,first,view.ride.d);
 const later=seek(first.time+.11);
 assert.notDeepEqual(later,eventFrame);
 seek(first.time+.11,false);clean(review);
 seek(clip.end);assert.deepEqual(seek(first.time),eventFrame);
 seek(first.time-.00001);clean(review);
 assert.deepEqual(seek(first.time+.11),later);
 pieces.reset();clean(scene);
}

// No separation, no blood. Turning gore off also prevents the solver
// from breaking the same limbs, including on a high-speed water entry.
for(const [speed,gore] of [[20,true],[130,false]]){
 const {r,next,scene,buffer}=landing(true,speed,gore);
 while(r.fall.age<1.35)next();
 assert.deepEqual(r.fall.events,[]);clean(scene);
 const view=new ReplayView();view.sample(buffer.clip,r.t);
 assert.equal(view.effects.length,0);
}

// A rapidly rising crest cannot swallow the entire fan before the next
// frame. Even a very early water failure gets its own visible splash.
{
 const scene=new Group(),fx=makeImpact(scene);
 const hit={kind:'board-body',point:{x:2,y:.5,s:12},g:21,time:5};
 const e={kind:'secondary',part:'arm',water:true,time:5.009,g:63,speed:19,vx:-2,vs:15,
   point:{x:-3,y:-.5,s:15}};
 const r={hit,t:5.16,d:18,surface:(x,s,t)=>13*(t-5),events:[e],npcHit:true,severe:true};
 fx.seek(r,hit,r.t-hit.time);
 const {m}=read(scene);
 let count=0;
 for(let i=13;i<m.length;i+=16)if(m[i]>r.surface(0,0,r.t))count++;
 assert.ok(count>=24);
}
console.log('Water-driven joint breaks, surface blood, replay timing and clean falls passed.');
