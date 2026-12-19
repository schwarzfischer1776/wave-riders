import assert from 'node:assert/strict';
import {Group,Vector3} from './dist/three.module.js';
import {makeImpact} from './dist/impact.js';
import {Ride} from './dist/ride.js';
import {ReplayBuffer,ReplayView} from './dist/replay.js';

const scene=new Group(),fx=makeImpact(scene);
const drops=scene.getObjectByName('Impact droplets');
const stains=scene.getObjectByName('Water blooms'),water=stains.geometry;
const hit={time:19,g:82,kind:'body-board',point:{x:1,y:.97,s:49}};
const surface=(x,s,t)=>.54*Math.sin(x*2.7+.3*s-t)+.21*Math.cos(1.7*s+t);
const r={d:49,t:19,hit,surface,impactG:82,fatal:true,severe:true,goreEnabled:true};
const fall={point:new Vector3(1,.97,0)};
function read(){
 const indices=water.index.array.subarray(0,water.drawRange.count);
 const n=indices.length?1+Math.max(...indices):0;
 assert.ok(water.drawRange.count<=water.index.count&&drops.count<=drops.instanceMatrix.count);
 const spray=drops.instanceMatrix.array.slice(0,drops.count*16);
 const pos=water.attributes.position.array.slice(0,n*3),alpha=water.attributes.opacity.array.slice(0,n);
 assert.ok(spray.every(Number.isFinite)&&pos.every(Number.isFinite)&&alpha.every(Number.isFinite));
 return {spray,pos,alpha};
}
function clear(){
 assert.equal(drops.count,0);
 assert.equal(water.drawRange.count,0);
}

// Each deposited patch stays on the moving, curved surface even after
// the camera has travelled far from the original point of impact.
fx.burst(r,fall);
assert.ok(drops.count>0);
for(let i=1;i<=16;i++){
 r.t=hit.time+i/10;
 r.wound={x:1+i*.11,s:49+i*.73,y:-.88};
 fx.step(r,.1,0);
}
const trail=read();
let near=0,behind=0;
for(let i=0;i<trail.pos.length;i+=3){
 const x=trail.pos[i],s=r.d-trail.pos[i+2];
 const lift=trail.pos[i+1]-surface(x,s,r.t);
 assert.ok(lift>.01&&lift<.08);
 if(trail.alpha[i/3]>.3){
   if(Math.hypot(x-r.wound.x,s-r.wound.s)<.4)near++;
   if(s<r.wound.s-1&&s>r.wound.s-3)behind++;
 }
}
assert.ok(near>0&&behind>0);

// A moving rider leaves a continuous wake. Passing the old deposit
// spacing or wrapping the history must not reseed or delay the pool.
{
 const c={...r,t:hit.time,wound:{x:hit.point.x,s:hit.point.s,y:-2}};
 fx.reset();fx.burst(c,fall);
 let prev;
 for(let i=1;i<=450;i++){
   c.t=hit.time+i/120;
   c.wound.s=hit.point.s+i*.07;
   c.wound.x=hit.point.x+.28*Math.sin(i/41);
   fx.step(c,1/120,0);
   if(i<110)continue;
   const {alpha,pos}=read();
   assert.ok(alpha.some((a,k)=>a>.92&&Math.hypot(pos[k*3]-c.wound.x,
     c.d-pos[k*3+2]-c.wound.s)<.001));
   if(prev){
     assert.equal(alpha.length,prev.length);
     assert.ok(alpha.every((a,k)=>Math.abs(a-prev[k])<.025));
   }
   prev=alpha;
 }
}

// The live coast uses the same wave parameters as the ocean shader.
// Only contact and wetness need CPU samples, regardless of mesh size.
{
 const ride=new Ride(false,()=>{},112,{crowd:0});
 const {coast}=ride,u=stains.material.uniforms;
 function sample(travel,distance,useGPU){
   let calls=0;
   const c={...r,d:travel,t:hit.time+2.2,coast:useGPU?coast:null,
     woundTrail:{x:hit.point.x,s:hit.point.s,time:hit.time+.55,wet:1},
     wound:{x:hit.point.x,y:-10,s:hit.point.s+distance},
     surface(x,s,t){calls++;return ride.surface(x,s,t)}};
   fx.seek(c,hit,2.2);
   assert.equal(u.displace.value,useGPU);
   return {calls,...read()};
 }
 const cpu=sample(58,4.4,false),gpu=sample(58,4.4,true);
 assert.ok(cpu.calls>400&&gpu.calls<=2);
 assert.equal(cpu.calls-gpu.calls,cpu.alpha.length);
 assert.equal(u.travel.value,58);assert.equal(u.clock.value,hit.time+2.2);
 assert.equal(u.uBands.value,coast.bands);
 assert.deepEqual(u.coast.value.toArray(),[coast.lateral,coast.longitudinal,coast.height]);
 assert.deepEqual(u.shape.value.toArray(),[coast.sharpness,coast.frequency,coast.rate,coast.roughness]);
 assert.deepEqual(gpu.alpha,cpu.alpha);
 assert.ok(gpu.pos.every((v,k)=>k%3===1?Math.abs(v-.046)<1e-6:v===cpu.pos[k]));
 // A submillimetre move across the old spacing threshold stays smooth.
 const before=sample(58,1.6499,true),after=sample(58,1.6501,true);
 assert.equal(before.alpha.length,after.alpha.length);
 assert.ok(before.alpha.every((a,k)=>Math.abs(a-after.alpha[k])<.001));
 const moved=sample(72,4.4,true);
 assert.deepEqual(moved.alpha,gpu.alpha);
 assert.ok(moved.pos.every((v,k)=>Math.abs(v-gpu.pos[k]-(k%3===2?14:0))<1e-5));
 assert.deepEqual(sample(58,4.4,true),gpu);
 assert.deepEqual(sample(58,4.4,false),cpu);
}

function fatalRider(){
 const rider=new Ride(false,()=>{},112,{crowd:0,hearts:1,width:100,amplitudeM:0,roughness:0,bodyHits:0});
 rider.x=-42;rider.speed=36;
 rider.traffic=[{x:rider.x,s:3,skin:3,v:6,yaw:0,id:17}];
 rider.advanceRider=(o,h)=>{o.s+=o.v*h};
 for(let i=0;i<30&&!rider.fall;i++)rider.tick(1/120,{});
 assert.equal(rider.life,0);
 return rider;
}

// Record a curved path and a second victim moving the opposite way.
// The bend is far from the straight line between impact and end pose.
{
 const rider=fatalRider(),other=fatalRider(),f=rider.fall,hit=rider.lastImpact;
 const buffer=new ReplayBuffer(),view=new ReplayView();
 rider.strikes=[{...other,id:90,npcHit:true}];
 buffer.capture(rider);
 const live={...r,hit,d:rider.d,t:hit.time,coast:rider.coast,surface:rider.surface,impactG:hit.g};
 fx.reset();fx.burst(live,f);
 let earlier;
 for(let i=0;i<=100;i++){
   const u=i/100,x=hit.point.x+2.2*Math.sin(Math.PI*u),s=hit.point.s+4*u;
   rider.t=f.time=other.fall.time=live.t=hit.time+.2+u;
   f.chest.position.set(x,-.3,f.origin-s);
   other.fall.chest.position.set(-20,-.3,other.fall.origin+s);
   live.wound={x,y:-.3,s};
   fx.step(live,.01,0);buffer.capture(rider);
   if(i===46)earlier=live.t;
 }
 const end=read(),clip=buffer.clip;
 function replay(time){
   view.sample(clip,time);
   assert.equal(view.effects.length,2);
   const [c,second]=view.effects;
   assert.equal(second.woundTrail.x,-20);
   let n=0;
   for(let p=c.woundTrail;p;p=p.prev){
     assert.ok(p.x<-39&&p.time<=time);
     if(p.prev)assert.ok(p.time-p.prev.time>=1/30);
     n++;
   }
   assert.ok(n>8&&n<=31);
   fx.seek(c,c.hit,time-c.hit.time);
   return read();
 }
 const atEnd=replay(clip.end);
 assert.ok(atEnd.alpha.some((a,i)=>a>.19&&atEnd.pos[i*3]>hit.point.x+1.85));
 assert.equal(atEnd.pos.length,end.pos.length);
 assert.ok(atEnd.pos.every((v,k)=>Math.abs(v-end.pos[k])<.0001));
 assert.ok(atEnd.alpha.every((v,k)=>Math.abs(v-end.alpha[k])<.0001));
 const previous=replay(earlier);
 f.chest.position.set(99,99,99);
 assert.deepEqual(replay(clip.end),atEnd);
 assert.deepEqual(replay(earlier),previous);
}

// An actual fatal board clash keeps colouring the water around the
// floating torso well after the initial contact spray has expired.
{
 const rider=fatalRider(),f=rider.fall;
 const context={...r,hit:rider.lastImpact,surface:rider.surface,d:f.origin,t:f.startTime,wound:null};
 fx.reset();fx.burst(context,f);
 let atResults;
 for(let i=0;i<410;i++){
   const age=f.age;
   rider.advanceCrash(.05);
   const {x,y,z}=f.chest.position;
   context.t=f.time;context.wound={x,y,s:f.origin-z};
   fx.step(context,f.age-age,0);
   if(rider.over&&!atResults)atResults=Math.max(...read().alpha);
 }
 const late=read(),peak=Math.max(...late.alpha);
 assert.ok(f.age>16&&atResults>peak&&peak>.35);
 assert.ok(late.alpha.some((a,i)=>a>.35&&Math.hypot(late.pos[3*i]-context.wound.x,
   f.origin-late.pos[3*i+2]-context.wound.s)<.36));
}

// Secondary hits are drawn at their own time, never before it, and
// the original cut does not double the first contact's splash.
const event=(time,i)=>({kind:'secondary',time:hit.time+time,g:61,speed:14,part:'knee',side:1,
 point:{x:1+.16*i,y:.92,s:49+i*.38}});
function seek(age,events=[]){
 fx.seek({...r,t:hit.time+age,events},hit,age);
 return read();
}
const events=[event(.004,0),event(.28,1)];
assert.deepEqual(seek(.1,events),seek(.1));
const after=seek(.42,events),plain=seek(.42);
assert.ok(after.spray.length>plain.spray.length&&after.pos.length>plain.pos.length);
seek(-.02,events);clear();
assert.deepEqual(seek(.42,events),after);

// Even simultaneous failures of every joint fit in the reserved draws.
fx.reset();r.t=hit.time;r.events=Array.from({length:10},(_,i)=>event(.07,i));
fx.burst(r,fall);r.t+=.19;
function body(x){
 const object=new Group();object.position.set(x,1,0);
 return {object,velocity:new Vector3(0,1,-2)};
}
const bodies=Array.from({length:20},(_,i)=>body(.1*i));
const initialCount=drops.count;
for(let i=0;i<20;i+=2){
 fx.detach(r,{parent:bodies[i],child:bodies[i+1],anchorA:new Vector3(),anchorB:new Vector3(),load:95},false);
}
assert.equal(drops.count,initialCount);
fx.step(r,0,0);
assert.ok(read().spray.length>100*16);
for(const b of bodies)b.object.position.y=-1;
r.t+=.06;fx.step(r,.06,0);
assert.ok(read().pos.length>trail.pos.length);
fx.step({...r,goreEnabled:false},.01,0);clear();
for(const flags of [{goreEnabled:false},{brush:true},{swallowed:true},{offshore:true},{severe:false}]){
 fx.burst({...r,...flags},fall);clear();
 fx.seek({...r,...flags},hit,.25);clear();
}
for(const kind of ['wave','boat']){
 fx.seek(r,{...hit,kind},.25);clear();
}
console.log('Impact spray, flowing stains and replay event timing passed.');
