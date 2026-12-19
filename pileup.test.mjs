import assert from 'node:assert/strict';
import {Ride} from './dist/ride.js';

// Flat water and straight traffic isolate the angular and linear motion
// of the fallen body. A nonzero time and distance exercise world mapping.
const step=1/120;
function advance(r,n){
 for(let i=0;i<n;i++)r.tick(step,{});
}
function fixture({offset=0,fatal=false,gore=true,passed=false}={}){
 const events=[];
 const r=new Ride(false,name=>events.push(name),112,{crowd:0,hearts:3,width:100});
 Object.assign(r,{x:-42,d:100,t:5,next:Infinity,y:0,speed:36,life:fatal?1:3,
   surface:()=>0,goreEnabled:gore,points:123,passes:4});
 const o={id:2,x:r.x+offset,base:r.x+offset,s:r.d+(passed?-3.4:4),yaw:0,skin:3,
   deflect:0,v:passed?9.95:6,done:passed};
 // The original surfer is closer to the body but must never be hit again.
 r.traffic=[{...o,id:1,s:r.d+2},o];
 r.advanceRider=(o,dt)=>{o.s+=o.v*dt;o.x=o.base+o.deflect};
 const initial={speed:30,side:1,g:12,impulse:3,normalX:0,normalS:1,
   impactPoint:{x:0,y:.6,z:0},impactDir:{x:0,y:0,z:1},brush:false,
   contact:{kind:fatal?'body-board':'board-board',otherId:1,time:r.t},
   cutPart:fatal?'leg':null,cutSide:1};
 r.startFall(initial);
 // Rendering shifts this group as the camera travels down the course.
 r.fall.group.position.set(0,0,45);
 return {r,o,initial,events};
}
const {r,o,initial,events}=fixture();
advance(r,60);
assert.equal(r.lastImpact,initial.contact);
assert.deepEqual(events,['impact']);
assert.deepEqual([r.points,r.passes,r.life],[123,4,2]);
assert.deepEqual(r.traffic.map(o=>o.id),[1]);
assert.equal(r.fallContacts.length,1);
const [hit]=r.fallContacts;
assert.deepEqual([hit.kind,hit.secondary,hit.brush,hit.playerPart,hit.otherPart],
 ['body-body',true,false,'right shin','left foot']);
assert.ok(hit.fraction>0&&hit.fraction<1&&hit.time>5.09&&hit.time<5.13);
assert.equal(hit.otherId,o.id);
assert.ok(Math.abs(hit.other.s-(104+o.v*(hit.time-5)))<1e-8);
assert.ok(Math.abs(hit.point.x-o.x)<.4&&hit.point.y>.05&&Math.abs(hit.point.s-hit.other.s)<.7);
assert.ok(hit.g>2&&hit.speed>20);
const [strike]=r.strikes;
assert.equal(r.strikes.length,1);
assert.ok(strike.secondary&&strike.npcHit&&strike.fall.age>0&&strike.fall.delivered()>0);
assert.equal(strike.lastImpact,hit);
assert.equal(strike.t,hit.time);
assert.equal(strike.id,o.id);

// Compare the contact step with an empty lane. Some momentum and
// rotation stay local to the shin, and none goes to the loose board.
const actual=fixture().r,empty=fixture({offset:3}).r;
for(let i=0;i<60&&!actual.strikes.length;i++){
 advance(actual,1);advance(empty,1);
}
const [recipient]=actual.strikes;
const balance=recipient.impactDir.clone().multiplyScalar(recipient.impactImpulse*recipient.fall.kg);
for(const [i,b] of actual.fall.bodies.entries()){
 const ref=empty.fall.bodies[i];
 const delta=b.velocity.clone().sub(ref.velocity);
 if(b.board)assert.equal(delta.length(),0);
 if(b.kind==='Shin'&&b.side===1){
   assert.ok(delta.length()>recipient.impactImpulse);
   assert.ok(b.omega.distanceTo(ref.omega)>1);
 }
 balance.addScaledVector(delta,b.mass);
}
assert.ok(balance.length()<1e-8);

// A separated right leg continues through the sweep independently.
const fatal=fixture({fatal:true});
advance(fatal.r,60);
assert.equal(fatal.r.life,0);
assert.ok(fatal.r.fall.cuts.some(j=>j.part==='leg'&&j.side===1));
assert.deepEqual(fatal.r.fallContacts.map(c=>[c.playerPart,c.otherPart]),[['right foot','hips']]);
assert.equal(fatal.r.strikes.length,1);
assert.equal(fatal.r.lastImpact,fatal.initial.contact);
assert.equal(fatal.r.endDistance,100);

// A passed surfer catches up after the results appear. The continuing
// simulation can knock them over without changing the final score.
const late=fixture({fatal:true,offset:-.2,passed:true}).r;
advance(late,400);
assert.ok(late.over&&!late.fallContacts.length);
const finish=late.t;
for(let i=0;i<60;i++)late.advanceCrash(.65/25);
assert.equal(late.fallContacts.length,1);
assert.ok(late.fallContacts[0].time>finish&&late.strikes[0].secondary);
assert.deepEqual([late.points,late.passes,late.life,late.endDistance],[123,4,0,100]);

// A grazing hand displaces the passing surfer just once, without a fall.
const graze=fixture({offset:-1});
advance(graze.r,94);
assert.equal(graze.r.fallContacts.length,1);
assert.equal(graze.r.fallContacts[0].playerPart,'left hand');
assert.ok(graze.r.fallContacts[0].brush&&graze.o.done&&graze.o.deflect<0);
assert.ok(graze.r.traffic.includes(graze.o)&&!graze.r.strikes.length);
assert.deepEqual([graze.r.points,graze.r.life],[123,2]);
const miss=fixture({offset:2.5});
advance(miss.r,94);
assert.equal(miss.r.fallContacts.length,0);
assert.equal(miss.o.deflect,0);

// The intact display rig may be different, but the playable trajectory
// and subsequent recovery must agree with the reference simulation.
const intact=fixture({gore:false}).r;
advance(intact,60);
assert.deepEqual(intact.fallContacts,r.fallContacts);
while(r.crashAge>=0){advance(r,1);advance(intact,1)}
assert.equal(intact.crashAge,-1);
for(const k of ['x','d','speed','life','points','heading','t'])assert.equal(intact[k],r[k]);
assert.equal(r.points,123);
r.startFall(initial);
assert.deepEqual(r.fallContacts,[]);
console.log('Wipeout pileups, detached limbs, brushes and recovery passed.');
