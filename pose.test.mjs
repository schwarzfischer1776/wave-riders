import assert from 'node:assert/strict';
import {Vector3} from './dist/three.module.js';
import {makeSurfer,airStrokePose} from './dist/models.js';
import {Ride} from './dist/ride.js';
import {surfContact} from './dist/contact.js';
import {ReplayBuffer,ReplayView} from './dist/replay.js';

const rig=makeSurfer(),pose=rig.userData.pose;
const parts=name=>rig.children.filter(m=>m.name===name);
const hips=parts('Board shorts')[0],head=parts('Windswept hair')[0];
const feet=parts('Bare foot'),planted=feet.map(m=>m.position.clone());
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} vs ${b}`);
const tip=m=>new Vector3(0,m.scale.y,0).applyQuaternion(m.quaternion).add(m.position);
const flat=(options={})=>new Ride(false,()=>{},112,{crowd:0,width:100,amplitudeM:0,roughness:0,absorption:0,...options});

// Keep a distinct range below a fully loaded tuck. Both feet stay on
// their marks through the squat, including with a twisted board in air.
for(const [steer,tuck,air,yaw] of [[0,0,0,0],[0,1,0,0],[-1,1,0,0],[1,1,0,0],
                                 [0,0,1,0],[1,1,1,1.04],[-1,1,1,-1.04]]){
 const stance=q=>pose(steer,tuck+(1-tuck)*q,air,.42,Math.abs(steer),.61*steer,yaw,0,q);
 stance(0);
 const top=hips.position.y,eyes=head.position.y;
 let last=top,look=eyes;
 for(const q of [.25,.5,.75,1]){
   stance(q);
   assert.ok(hips.position.y<last-.04&&head.position.y<look-.05);
   last=hips.position.y;look=head.position.y;
   for(let i=0;i<2;i++){
     assert.deepEqual(feet[i].position,planted[i]);
     for(const [from,to,length] of [['Shorts and thigh','Shin',.446],['Shin','Bare foot',.446],
       ['Sleeve and upper arm','Forearm',.335],['Forearm','Hand',.287]]){
       const m=parts(from)[i];
       close(m.scale.y,length);
       close(tip(m).distanceTo(parts(to)[i].position),0);
     }
   }
 }
 assert.ok(top-last>(tuck?.18:.41)&&eyes-look>(tuck?.26:.60));
 assert.ok(last<.45&&look<.89);
}

// A loaded squat compresses the legs and carries through to the hands
// without displacing either foot, stretching a bone or drifting on seek.
{
 const stance=(time,vibration)=>{
   pose(.9,1,0,time,.8,.58,0,0,1,0,vibration);
   for(let i=0;i<2;i++){
     assert.deepEqual(feet[i].position,planted[i]);
     close(parts('Shin')[i].scale.y,.446);
     close(parts('Shorts and thigh')[i].scale.y,.446);
     close(parts('Sleeve and upper arm')[i].scale.y,.335);
     close(parts('Forearm')[i].scale.y,.287);
   }
   return [hips,head,...parts('Hand')].map(m=>m.position.clone());
 };
 const rest=stance(1.125,0),loaded=stance(1.125,1);
 for(let i=0;i<rest.length;i++){
   const delta=rest[i].distanceTo(loaded[i]);
   assert.ok(delta>.001&&delta<.05);
 }
 stance(.88,1);
 assert.deepEqual(stance(1.125,1),loaded);
 assert.deepEqual(stance(1.125,0),rest);
}

// A dry kick tilts the entire deck. Feet and leash must follow it
// exactly both on the outward stroke and when it settles.
const deck=rig.getObjectByName('Sunburst shortboard'),leash=rig.getObjectByName('Leash');
for(const k of [.5,1,.25,0]){
 pose(0,.3,1,.42,0,0,0,0,.3,k);
 close(deck.position.z,airStrokePose.back*k);
 close(deck.position.y,-airStrokePose.drop*k);
 close(deck.rotation.x,airStrokePose.pitch*k);
 if(k===1){
   const tail=new Vector3(0,0,1.18).applyQuaternion(deck.quaternion).add(deck.position);
   assert.ok(tail.z>1.45&&tail.y<-.38);
 }
 close(leash.position.distanceTo(deck.position),0);
 assert.ok(leash.quaternion.equals(deck.quaternion));
 for(let i=0;i<2;i++){
   close(feet[i].position.distanceTo(planted[i].clone().applyQuaternion(deck.quaternion).add(deck.position)),0);
   close(parts('Shin')[i].scale.y,.446);
 }
}

// Releasing extends the legs even when throttle holds poseCrouch at
// one. The same action in flight uses the same range without relaunching.
for(const airborne of [false,true]){
 // Disable the extra dive force so the takeoff lasts beyond the squat.
 const r=flat({diveBoost:0});r.crouch=1;
 if(airborne)r.jump();
 const height=()=>{
   pose(r.steer,r.poseCrouch,r.glide,r.t,r.bite,r.bank,r.airYaw,r.tremble,r.jumpFlex);
   return hips.position.y;
 };
 const start=height();
 r.beginJump();
 for(let i=0;i<72;i++)r.tick(1/120,{up:true});
 const low=height();
 assert.ok(start-low>.17);assert.equal(r.jumpFlex,1);
 if(airborne)assert.ok(r.air>1);
 const v=r.vy;
 r.releaseJump();close(height(),low);
 if(airborne)close(r.vy,v);
 for(let i=0;i<18;i++)r.tick(1/120,{up:true});
 assert.equal(r.poseCrouch,1);assert.ok(height()-low>.15);
}

// A raised opponent's deck clears a fully squatting rider. With the
// same ordinary tuck, extending into it produces a swept head contact.
{
 const r={x:0,d:0,y:0,t:1,deckHeight:0,boardAngle:0,poseCrouch:1,jumpFlex:1,
   glide:0,surface:()=>1.05,options:{mass:85}};
 const o={x:-.24,s:.15,skin:3,id:1,yaw:0};
 const prev={x:0,s:0,y:0,angle:0,poseCrouch:1,jumpFlex:1};
 const check=()=>surfContact(r,o,prev,o.x,o.s,.12)?.contact;
 assert.equal(check(),undefined);
 r.jumpFlex=0;
 const hit=check();
 assert.equal(hit.playerPart,'head');assert.ok(hit.fraction>0&&hit.fraction<1);
 r.jumpFlex=1;prev.jumpFlex=0;assert.equal(check().fraction,0);
}

// Record a full crouch into a real collision. The last riding pose and
// the first ragdoll must agree even after the live charge is cleared.
{
 const r=flat({bodyHits:0}),buffer=new ReplayBuffer(),view=new ReplayView();
 r.x=-42;r.speed=36;r.crouch=1;r.beginJump();
 const tick=()=>{r.tick(1/120,{up:true});buffer.capture(r)};
 for(let i=0;i<72;i++)tick();
 r.traffic=[{x:r.x,s:r.d+3,skin:3,v:6,yaw:0,id:17}];
 r.advanceRider=(o,h)=>{o.s+=o.v*h};
 for(let i=0;i<30&&!r.fall;i++)tick();
 const clip=buffer.clip,f=r.fall;
 assert.equal(r.jumpFlex,0);assert.equal(f.jumpFlex,1);
 const replay=t=>view.sample(clip,t).jumpFlex;
 close(replay(clip.impact.time),1);close(replay(.30),.5);close(replay(clip.impact.time),1);
 rig.position.set(r.x,r.y+r.deckHeight,0);rig.rotation.set(r.pitch,-r.boardAngle,r.roll,'YXZ');
 pose(r.steer,1,r.glide,r.t,r.bite,r.bank,r.airYaw,r.tremble,1);
 close(hips.getWorldPosition(new Vector3()).distanceTo(f.pelvis.position),0);
 close(head.getWorldPosition(new Vector3()).distanceTo(f.head.position),0);
}
console.log('Charged squat, planted feet, extension, swept pose and replay handoff passed.');
