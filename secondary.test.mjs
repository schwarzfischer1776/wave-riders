import assert from 'node:assert/strict';
import {Ragdoll} from './dist/ragdoll.js';
import {Ride} from './dist/ride.js';

// Isolate a cut from the force of the original hit. All later loads
// come from the release motion, an explicit impulse or the water.
function fixture(changes={}){
 const ride=new Ride(false,()=>{},112,{crowd:0,amplitudeM:0,roughness:0,hipLimit:200,shoulderLimit:200});
 return Object.assign(ride,{life:0,t:12.3,d:140,x:-6,y:3,speed:36,vy:-2,roll:.7,
   impactPoint:{x:0,y:1,z:-.2},impactDir:{x:0,y:0,z:1},
   impactG:85,impactImpulse:0,cutPart:'leg',cutSide:1,...changes});
}
const dry=()=>-500;
const parts=f=>f.events.map(e=>e.part);
function checkEvents(f){
 assert.equal(f.events.length,f.cuts.length);
 assert.equal(new Set(f.cuts).size,f.cuts.length);
 for(const [i,e] of f.events.entries()){
   const j=f.cuts[i];
   assert.equal(e.kind,'secondary');
   assert.equal(e.time,f.startTime+j.time);
   assert.equal(e.part,j.part);assert.equal(e.side,j.side);
   assert.equal(e.g,j.load);
   assert.ok(j.broken&&e.speed>=0&&[e.speed,e.g,e.point.x,e.point.y,e.point.s].every(Number.isFinite));
   if(i)assert.ok(e.time>=f.events[i-1].time);
 }
}

// A later tug on the torso can break the waist. With no tug, or a
// smaller one, the same time in free flight leaves it connected.
for(const impulse of [0,8,28]){
 const f=new Ragdoll(),ride=fixture({surface:dry,roll:0});
 f.start(ride);f.advance(.35);
 assert.deepEqual(parts(f),['leg']);
 assert.equal(f.events[0].time,ride.t);
 const first=structuredClone(f.events[0]);
 const waist=f.joints.find(j=>j.part==='waist');
 const point=waist.anchorB.clone().applyQuaternion(f.chest.q).add(f.chest.position);
 f.chest.velocity.y+=impulse;
 f.advance(.8);checkEvents(f);
 assert.deepEqual(f.events[0],first);
 if(impulse<28){assert.deepEqual(parts(f),['leg']);continue}
 assert.deepEqual(parts(f),['leg','waist']);
 assert.ok(waist.time>.35&&waist.time<.4&&waist.waist);
 const event=f.events[1];
 assert.deepEqual(event.point,{x:point.x,y:point.y,s:f.origin-point.z});
 const history=f.events,saved=structuredClone(history);
 f.advance(2);f.start(ride);
 assert.deepEqual(history,saved);
 assert.deepEqual(parts(f),['leg']);
}

// Even at the lowest adjustable limits, a release alone should not
// cause additional failures in an otherwise freely falling chain.
for(const cutPart of ['leg','arm','neck','waist']){
 const f=new Ragdoll(),ride=fixture({cutPart,surface:dry});
 ride.options.hipLimit=ride.options.shoulderLimit=5;
 f.start(ride);f.advance(3);
 assert.deepEqual(parts(f),[cutPart]);
 checkEvents(f);
}

// The same approach at greater horizontal speed catches a leading
// knee in the water, then loads the trunk and remaining limbs.
function landing(speed,hz){
 const f=new Ragdoll();f.start(fixture({speed}));
 assert.equal(f.joints.filter(j=>j.limit).length,4);
 f.advance(.45);assert.deepEqual(parts(f),['leg']);
 for(let i=1;i<=hz*2;i++)f.advance(.45+i/hz);
 const events=structuredClone(f.events);
 f.advance(8);checkEvents(f);
 assert.deepEqual(f.events,events);
 for(const b of f.bodies){
   assert.ok(Number.isFinite(b.position.length())&&Math.abs(b.q.length()-1)<1e-8);
   if(!b.board)assert.ok(b.velocity.length()<3);
 }
 return events;
}
assert.equal(landing(36,60).length,1);
const heavy=landing(130,24);
assert.deepEqual(heavy,landing(130,120));
for(const part of ['waist','neck','elbow','knee'])assert.ok(heavy.some(e=>e.part===part));
assert.ok(heavy.at(-1).time>heavy[1].time);

// The extra failure modes belong only to a fatal fall or the other
// surfer. The same load in a normal recovery keeps the core intact.
for(const changes of [{life:2},{life:2,npcHit:true},{goreEnabled:false},{swallowed:true}]){
 const f=new Ragdoll(),ride=fixture({surface:dry,roll:0,cutPart:null,...changes});
 if(ride.npcHit)f.start({...ride,npcHit:false}); // Pose the traffic rig before impact.
 f.start(ride);f.advance(.35);f.chest.velocity.y+=28;f.advance(.8);
 assert.deepEqual(parts(f),ride.npcHit?['waist']:[]);
 checkEvents(f);
}
console.log('Secondary loads, cut events and water recovery passed.');
