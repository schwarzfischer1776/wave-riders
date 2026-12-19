import assert from 'node:assert/strict';
import {Ride} from './dist/ride.js';
import {PerspectiveCamera,Vector3} from './dist/three.module.js';
import {makePOV} from './dist/pov.js';

const flat=(events=[])=>new Ride(false,e=>events.push(e),112,{amplitudeM:0,roughness:0,crowd:0});
function advance(r,seconds,hz=120){
 for(let i=0;i<Math.round(seconds*hz);i++)r.tick(1/hz,{});
}

// Compare an airborne release against the same squat cancelled at the
// same instant. Only the board pose should differ, through touchdown.
function kick(held,hz){
 const events=[],r=flat(events),control=flat();
 for(const ride of [r,control]){
   ride.jump();
   advance(ride,.7-held,hz);
   ride.beginJump();advance(ride,held,hz);
   assert.ok(ride.airtime&&ride.air>1&&!ride.jumpSupport());
   assert.equal(ride.airKick,0);
 }
 control.cancelJump();r.releaseJump();
 assert.ok(!r.charging&&!r.airKick&&!r.jumpDip);
 let peak=0,peakTime=0;
 for(let i=1;i<=hz*.65;i++){
   r.tick(1/hz,{});control.tick(1/hz,{});
   for(const k of ['x','y','d','speed','vy','air','airtime','airMax','deckHeight','grip',
     'manual','jumpCd','landingSpeed','sinceLanding','points','heading','pitch','roll'])
     assert.equal(r[k],control[k],k);
   assert.equal(control.airKick,0);
   assert.ok(r.airKick>=0&&r.airKick<=1);
   if(r.airKick>peak){peak=r.airKick;peakTime=i/hz}
   if(held===.6&&i/hz>=.08&&i/hz<.16)assert.ok(r.airKick>.8);
   if(i/hz>.37)assert.equal(r.airKick,0);
 }
 assert.ok(Math.abs(peakTime-.09)<1/hz);
 assert.ok(!r.airtime&&!r.airKick);
 assert.deepEqual(events,['jump','land']);
 return peak;
}
for(const hz of [60,120,240]){
 const tap=kick(0,hz),half=kick(.3,hz),full=kick(.6,hz);
 assert.ok(tap>0&&tap<half&&half<full&&full>.99);
}

// A supported launch uses only the water stroke. A cancellation never
// fires a kick, and a late kick fades as the board reaches the surface.
{
 const r=flat();
 r.beginJump();advance(r,.6);r.releaseJump();advance(r,.025);
 assert.ok(r.jumpDip>0&&!r.airKick);
 r.beginJump();advance(r,.4);r.cancelJump();advance(r,.08);
 assert.equal(r.airKick,0);
 r.beginJump();advance(r,.6);r.releaseJump();advance(r,.05);
 assert.ok(r.airKick>0);
 const value=r.airKick;
 r.beginJump();r.releaseJump();
 assert.equal(r.airKick,value);
 advance(r,.15);
 assert.ok(!r.airtime&&!r.airKick);
 r.releaseBoard(2,false);advance(r,.025);
 assert.equal(r.airKick,0);
}
// The projected tip should move lower in the frame and remain visible.
// Check it independently of the squat, including on a phone.
for(const aspect of [16/9,.46]){
 const camera=new PerspectiveCamera(72,aspect,.065,570),pose=makePOV(camera);
 const r=flat();r.jump();advance(r,.5);
 function noseY(kick){
   const nose=pose({...r,airKick:kick},true,r.glide);
   return nose.localToWorld(new Vector3(0,-.874,-1.34)).project(camera).y;
 }
 const start=noseY(0),end=noseY(1);
 assert.ok(start-end>.14&&end>-.96);
}
console.log('Airborne kick strength, first-person motion, timing and unchanged flight passed.');
