import assert from 'node:assert/strict';
import {Group,Vector3} from './dist/three.module.js';
import {makeSurfer} from './dist/models.js';
import {makeArmLosses} from './dist/render.js';
import {ReplayBuffer,ReplayView} from './dist/replay.js';
import {Ride} from './dist/ride.js';

const scene=new Group(),live=new Group(),hero=makeSurfer();
scene.add(live,hero);
const fx=makeArmLosses(live,hero,scene),spray=scene.getObjectByName('Shoulder spray');
const caps=hero.getObjectByName('Sun and swell jersey').children.filter(m=>m.name==='Shoulder');
function frame(r){
 live.visible=!r.review;
 hero.position.set(r.x,r.y+r.deckHeight,0);
 hero.rotation.set(r.pitch,-r.boardAngle,r.roll,'YXZ');
 hero.userData.pose(r.steer,r.poseCrouch,r.glide,r.t,r.bite,r.bank,r.airYaw,r.tremble,r.jumpFlex,r.airKick);
 fx.update(r);
 assert.ok(spray.count<=spray.instanceMatrix.count);
 assert.equal(spray.visible,spray.count>0);
 const m=spray.instanceMatrix.array.slice(0,16*spray.count);
 assert.ok(m.every(Number.isFinite));
 return m;
}
function clear(){
 assert.equal(spray.count,0);assert.ok(!spray.visible&&caps.every(c=>!c.visible));
 for(const m of hero.children)if(['Sleeve and upper arm','Forearm','Hand'].includes(m.name))assert.ok(m.visible);
}
function attached(m,i){
 const source=caps[i].getWorldPosition(new Vector3());
 assert.ok(caps[i].visible&&m.some((v,k)=>k%16===12&&
   Math.hypot(v-source.x,m[k+1]-source.y,m[k+2]-source.z)<.05));
}
function clash(side){
 const r=new Ride(false,()=>{},112,{bodyHits:1,crowd:0,hearts:3,width:100,
   amplitudeM:0,roughness:0,speed:360,shoulderLimit:5});
 Object.assign(r,{x:-42,speed:82,next:Infinity,goreEnabled:true});
 r.traffic=[{x:r.x+side*.78,s:2,skin:3,v:6,yaw:0,deflect:0,id:21}];
 r.advanceRider=(o,h)=>{o.s+=o.v*h};
 const buffer=new ReplayBuffer();
 const tick=keys=>{r.tick(1/120,keys??{});buffer.capture(r)};
 buffer.capture(r);
 for(let i=0;i<60&&!r.lostArms;i++)tick();
 assert.equal(r.lostArms,side<0?1:2);
 return {r,buffer,tick};
}

// Two loose arms can coexist even when their side flags match. Only a
// player's own injury hides a player limb and drives a shoulder stream.
const {r,buffer,tick}=clash(1),other=clash(-1).r;
const own=r.armLosses.find(a=>!a.npc),npc=other.armLosses.find(a=>a.npc);
assert.equal(own.side,npc.side);
frame({...r,lostArms:0,armLosses:[npc]});clear();
assert.ok(npc.fall.group.parent.visible);
attached(frame({...r,armLosses:[npc,own]}),1);
assert.ok(!caps[0].visible&&own.fall.group.parent.visible&&npc.fall.group.parent.visible);
assert.notEqual(own.fall.group.parent,npc.fall.group.parent);
frame(r);
assert.ok(r.armLosses.every(a=>a.fall.group.parent.visible));
assert.ok(!npc.fall.group.parent?.visible);

// The loose limb despawns, but the live shoulder keeps bleeding. A
// fast carve and changing knee angle move the emitter with the jersey.
let recorded,time;
r.beginJump();
for(let i=0;i<330;i++){
 if(i===50)r.releaseJump();
 tick({right:i<34,left:i>=34&&i<61});
 if(i===96){time=r.t;recorded=frame(r)}
}
assert.equal(r.crashAge,-1);assert.equal(r.armLosses.length,0);
const late=frame(r);attached(late,1);
assert.ok(late.length>8*16&&recorded.length>8*16);
assert.ok(live.children.every(group=>!group.visible));
assert.ok(r.armWounds[1].length<=29);
const view=new ReplayView(),clip=buffer.clip;
const replay=t=>frame(view.sample(clip,t));
assert.deepEqual(replay(time),recorded);
replay(clip.start);clear();
replay(clip.end);assert.deepEqual(replay(time),recorded);
frame(view.sample({...clip,goreEnabled:false},time));clear();
assert.deepEqual(frame(r),late);

// A second injury gets an independent stream. Sampling a newer or
// older view, or hiding the effect, retains no frame-to-frame particles.
r.lostArms=3;
for(let i=0;i<90;i++)tick();
const both=frame(r);attached(both,0);attached(both,1);
const right=frame({...r,lostArms:2}),left=frame({...r,lostArms:1});
assert.equal(both.length,left.length+right.length);
for(const flags of [{goreEnabled:false},{lostArms:0},{offshore:true},{crashAge:0},{over:true}]){
 frame({...r,...flags});clear();
 assert.deepEqual(frame(r),both);
}
const old={...r,armWounds:undefined,review:true};
attached(frame(old),0);attached(frame(old),1);
fx.reset();clear();
console.log('Moving shoulder streams, loose NPC arms, replay seeks and cleanup passed.');
