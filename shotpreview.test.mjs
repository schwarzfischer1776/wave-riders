import assert from 'node:assert/strict';
import {shotDemo} from './dist/camera-preview.js';
import {coastOptions} from './dist/settings.js';
import {activeStrike} from './dist/follow.js';

// Draft changes to the terrain, injury rules or ability to jump must not
// turn the sample landing into an unrelated encounter.
for(const hz of [30,60,144])for(const pov of [true,false]){
 const draft=Object.freeze(coastOptions({hitSpeed:15,hitIn:.16,hitSlow:1.2,povEase:.54,
   amplitudeM:0,bodyHits:0,speed:45,chargeJump:0,camYaw:25,hitZoom:121}));
 const sample=shotDemo(draft,false,pov),r=sample.ride;
 assert.equal(r.options.camYaw,25);assert.equal(r.options.hitZoom,121);
 assert.notEqual(r.options,draft);assert.ok(r.options.bodyHits);
 let min=1,rate;
 for(let i=0;i<hz*sample.duration;i++){
   rate=sample.step(1/hz,true,true);min=Math.min(min,rate);
 }
 assert.equal(min,.15);assert.equal(rate,1);assert.ok(!activeStrike(r));
 assert.ok(r.lastImpact.boardKick&&r.crashAge<0&&r.life===1);
 const again=shotDemo(draft,false,pov);
 for(let i=0;i<hz;i++)assert.equal(again.step(1/hz,false,false),1);
 assert.equal(again.ride.lastImpact.time,r.lastImpact.time);
 const fall=shotDemo(draft,true,pov);
 for(let i=0;i<hz*fall.duration;i++)fall.step(1/hz,true,true);
 assert.ok(fall.ride.crashAge>1&&!fall.ride.life&&!fall.ride.goreEnabled);
 assert.equal(r.crashAge,-1);
}

// Hold Space through a real swept blade strike or board kick. Test a
// partly loaded and a fully loaded jump, including during slow motion.
for(const kick of [false,true])for(const charged of [false,true])for(const pov of [false,true]){
 const sample=shotDemo(coastOptions(),false,pov),r=sample.ride;
 if(!kick){
   Object.assign(r,{y:r.surface(r.x,0,0),air:0,airtime:0,airMax:0,grip:1,vy:0,roll:0,bank:0,pitch:0});
   r.traffic[0].x=r.x+.12;
 }
 r.options.chargeTime=charged?.15:.6;
 r.beginJump();
 let seen=false;
 for(let i=0;i<100;i++){
   const before=r.charge;
   sample.step(1/60,true,true);
   assert.ok(r.charging&&r.charge>=before&&r.crashAge<0);
   if(r.strikes.length&&!seen){
     seen=true;
     assert.equal(r.lastImpact.kind,kick?'board-board':'board-body');
     assert.equal(r.charge===1,charged);
     assert.ok(r.jumpFlex>0);
   }
 }
 assert.ok(seen&&r.jumpSupport()>.9);
 assert.deepEqual([r.charge,r.jumpFlex,r.poseCrouch],[1,1,1]);
 r.releaseJump();
 assert.ok(!r.charging&&r.manual&&r.vy>5);
 const velocity=r.vy;r.releaseJump();assert.equal(r.vy,velocity);
}
console.log('Repeatable hit and fall previews, charge through a strike and single jump release passed.');
