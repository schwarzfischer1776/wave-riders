import assert from 'node:assert/strict';
import {PerspectiveCamera} from './dist/three.module.js';
import {makeLens} from './dist/lens.js';
import {Ride} from './dist/ride.js';
import {ReplayBuffer,ReplayView} from './dist/replay.js';
import {sliders,coastOptions} from './dist/settings.js';

for(const [key,max,step,value] of [['faceSpray',300,5,100],['dropLife',5,.1,1.8]]){
 const o=sliders.find(opt=>opt.key===key);
 assert.deepEqual([o.min,o.max,o.step,coastOptions()[key]],[0,max,step,value]);
}
const dt=1/120,camera=new PerspectiveCamera(72,16/9,.065,570),lens=makeLens(camera);
function particles(name){
 const mesh=camera.getObjectByName(name);
 assert.ok(mesh?.isMesh);
 for(let obj=mesh;obj;obj=obj.parent)if(!obj.visible)return [];
 const {instanceCount:n,attributes:{particle:p}}=mesh.geometry;
 assert.ok(p.itemSize===4&&n>=0&&n<=p.count);
 const data=p.array.slice(0,n*4);
 assert.ok(data.every(Number.isFinite));
 for(let i=3;i<data.length;i+=4)assert.ok(data[i-1]>0&&data[i]>0&&data[i]<=1);
 return n?data:[];
}
function draw(r,fp=true){
 lens(r,fp,r.review?0:dt,1.4);
 return [particles('Rail mist'),particles('Lens droplets')];
}
const empty=frame=>frame.every(p=>!p.length);
function flat(options){
 const r=new Ride(false,()=>{},112,{width:500,crowd:0,roughness:0,amplitudeM:0,angle:75,...options});
 r.speed=65;return r;
}
const r=flat(),left=flat(),straight=flat(),off=flat({faceSpray:0}),mistOnly=flat({dropLife:0});
const turn={right:true,shift:true},tape=new ReplayBuffer();
for(let i=0;i<96;i++){
 straight.tick(dt,{});left.tick(dt,{left:true,shift:true});
 for(const ride of [r,off,mistOnly])ride.tick(dt,turn);
 for(const k of ['x','d','speed','heading','bank','railDepth','gLoad','points']){
   assert.equal(off[k],r[k]);assert.equal(mistOnly[k],r[k]);
 }
 if(i===95)r.lastImpact={kind:'board-board',glance:true,time:r.t,point:{x:r.x,y:r.y,s:r.d}};
 tape.capture(r);
}
assert.ok(r.railSpray.length&&r.gLoad>4&&r.railDepth>.1);
const time=r.t,history=r.railSpray,saved=structuredClone(history);
const quiet=draw(straight),live=draw(r),brief=draw(mistOnly);
assert.ok(live.every((p,i)=>p.length>quiet[i].length));
assert.deepEqual(brief[0],live[0]);assert.ok(!brief[1].length&&empty(draw(off)));
assert.ok(empty(draw(r,false))&&empty(draw(new Ride(true))));

// A carve throws most of the fan off the loaded rail. The two
// sliders use independent seeds, including at the particle limits.
const bias=mist=>mist.reduce((x,v,i)=>i%4?x:x+v,0)*4/mist.length;
assert.ok(bias(live[0])>.1&&bias(draw(left)[0])<-.1);
const amount=(faceSpray,spray=100)=>draw({...r,options:{...r.options,faceSpray,spray}});
const low=amount(25),high=amount(300),max=amount(300,600);
for(let i=0;i<2;i++)assert.ok(low[i].length<live[i].length&&live[i].length<high[i].length&&high[i].length<=max[i].length);

// Isolate one real plume. Each bead keeps its radius while sliding,
// so its visible lifetime can be measured independently of flight time.
for(const dropLife of [.1,5]){
 const event=history[0],burst={...r,railSpray:[event],options:{...r.options,faceSpray:300,dropLife}};
 const born=new Map();
 let longest=0,drops;
 for(let i=0;i*dt<=dropLife+.25;i++){
   burst.t=event.time+i*dt;
   drops=draw(burst)[1];
   for(let k=2;k<drops.length;k+=4){
     const radius=drops[k];
     if(!born.has(radius))born.set(radius,i);
     longest=Math.max(longest,(i-born.get(radius))*dt);
   }
 }
 assert.ok(!drops.length&&longest<=dropLife&&longest>dropLife-3*dt);
}

// Leave the water long enough to stop fresh spray. Glancing mist
// clears first, then the attached droplets run out of time.
r.jump(15);
for(let i=0;i<108;i++){r.tick(dt,{});tape.capture(r)}
const later=r.t,beads=draw(r);
assert.ok(!r.grip&&!beads[0].length&&beads[1].length);
for(let i=0;i<180;i++)r.tick(dt,{});
assert.ok(r.airtime&&empty(draw(r)));
assert.deepEqual(history,saved);
const view=new ReplayView(),seek=t=>draw(view.sample(tape.clip,t));
assert.deepEqual(seek(later),beads);
assert.deepEqual(seek(time),live);
seek(tape.clip.start);assert.deepEqual(seek(time),live);
console.log('First-person rail mist, droplet lifetime, unchanged physics and replay seeks passed.');
