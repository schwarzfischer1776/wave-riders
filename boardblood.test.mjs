import assert from 'node:assert/strict';
import {Group} from './dist/three.module.js';
import {makeSurfer} from './dist/models.js';
import {makeArmLosses} from './dist/render.js';
import {ReplayBuffer,ReplayView,replayEvents} from './dist/replay.js';
import {Ride} from './dist/ride.js';

const scene=new Group(),live=new Group(),hero=makeSurfer(),view=new ReplayView();
scene.add(live,hero);
const fx=makeArmLosses(live,hero,scene),spray=scene.getObjectByName('Shoulder spray');
function draw(r){
 live.visible=!r.review;
 hero.position.set(r.x,r.y+r.deckHeight,0);
 hero.rotation.set(r.pitch,-r.boardAngle,r.roll,'YXZ');
 hero.userData.pose(r.steer,r.poseCrouch,r.glide,r.t,r.bite,r.bank,r.airYaw,r.tremble,r.jumpFlex,r.airKick);
 fx.update(r);
 assert.equal(spray.visible,spray.count>0);
 assert.ok(spray.count<=spray.instanceMatrix.count);
 const m=spray.instanceMatrix.array.slice(0,16*spray.count);
 assert.ok(m.every(Number.isFinite));
 return m;
}

// Test both sides of a board strike, then a hand catching the other
// rider's thigh or hips with no contact between either board and an arm.
for(const npc of [true,false])for(const body of [false,true]){
 const type=body?'bodyArm':'boardArm';
 const r=new Ride(false,()=>{},112,{crowd:0,width:100,airAngle:90,amplitudeM:0,roughness:0,
   speed:540,healthMode:1,shoulderLimit:body?200:5,tearOnContact:body,immersion:npc||body?100:600});
 const level=body?.15:.8;
 Object.assign(r,{x:-42,speed:body?48:82,next:Infinity,goreEnabled:true},
   npc?{y:level,air:level,airMax:level,airtime:.3,grip:0}:body?{}:{sink:.8,deckHeight:-.782});
 const offset=body?(npc?.8:-.75):.55,yaw=body?(npc?-.25:.4):0;
 r.traffic=[{x:r.x+offset,s:body?3:2,skin:3,v:6,yaw,deflect:0,id:17}];
 r.advanceRider=(o,h)=>{o.s+=o.v*h};
 const buffer=new ReplayBuffer();
 buffer.capture(r);
 function tick(){r.tick(1/120,{});buffer.capture(r)}
 for(let i=0;i<(body?12:8);i++)tick();
 const {clip}=buffer,hit=clip.impact;
 assert.ok(hit[type]&&!hit.glance&&(npc?hit.otherArmLost:hit.playerArmLost));
 assert.ok(r.crashAge<0&&!r.strikes.length&&r.armLosses.length===1);
 assert.equal(!!r.lostArms,!npc);
 assert.deepEqual(replayEvents(clip),[hit]);
 const liveTime=r.t,liveSpray=draw(r);
 const plain=draw({...r,armLosses:[]});
 assert.equal(!!plain.length,!npc);
 assert.ok(liveSpray.length>plain.length+24*16);
 assert.equal(draw({...r,goreEnabled:false}).length,0);
 for(let i=0;i<27;i++)tick();
 const seek=time=>draw(view.sample(clip,time));
 assert.equal(seek(hit.time-.00001).length,0);
 const start=seek(hit.time),p=hit.point;
 assert.ok(start.length>24*16&&!view.ride.npcHit);
 assert.ok(Math.hypot(start[12]-p.x,start[13]-p.y,start[14]-(view.ride.d-p.s))<.00001);
 assert.deepEqual(seek(liveTime),liveSpray);
 seek(clip.end);
 assert.deepEqual(seek(hit.time),start);
 assert.equal(draw(view.sample({...clip,goreEnabled:false},liveTime)).length,0);
 assert.deepEqual(seek(liveTime),liveSpray);
 const sample=view.sample(clip,hit.time),[loss]=sample.armLosses;
 assert.ok(!loss.fall);
 for(const flags of [{glance:true},{[type]:false},{otherArmLost:false,playerArmLost:false}]){
   assert.equal(draw({...sample,armLosses:[{...loss,contact:{...hit,...flags}}]}).length,0);
 }
 assert.equal(draw({...sample,t:hit.time+.61}).length,0);
 assert.equal(draw({...sample,offshore:true}).length,0);
 draw({...sample,armLosses:Array(100).fill(loss)});
 fx.reset();assert.equal(spray.count,0);

 // A second real collision replaces the primary clip. The prior
 // injury still has exactly one pin and the same particles on rewind.
 r.traffic.push({x:r.x,s:r.d+2,skin:2,v:6,yaw:0,deflect:0,id:28});
 for(let i=0;i<20;i++)tick();
 const later=buffer.clip;
 assert.notEqual(later.impact,hit);
 assert.deepEqual(replayEvents(later).filter(e=>e[type]),[hit]);
 assert.deepEqual(draw(view.sample(later,hit.time)),start);
 assert.deepEqual(draw(view.sample(later,liveTime)),liveSpray);
 assert.equal(draw(view.sample(later,later.start)).length,0);
}
console.log('Player and opponent arm spray, exact board and body impacts, earlier replay pins and scrub cleanup passed.');
