import assert from 'node:assert/strict';
import {Ride} from './dist/ride.js';
import {coastOptions,sliders} from './dist/settings.js';

const rad=Math.PI/180;
const near=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol,`${a} vs ${b}`);
const slider=sliders.find(opt=>opt.key==='waterNormal');
assert.deepEqual([slider.min,slider.max,slider.step,slider.value],[0,100,1/3,200/3]);
assert.equal(coastOptions().waterNormal,200/3);
for(let i=0;i<=300;i++){
 const options=coastOptions({waterNormal:i/3});
 assert.equal(options.waterNormal,i/3);
 assert.equal(coastOptions(JSON.parse(JSON.stringify(options))).waterNormal,i/3);
}
assert.equal(coastOptions({waterNormal:-5}).waterNormal,0);
assert.equal(coastOptions({waterNormal:105}).waterNormal,100);

function flat(speed,options={}){
 const r=new Ride(false,()=>{},112,{width:500,crowd:0,roughness:0,amplitudeM:0,...options});
 r.speed=speed;
 return r;
}

// Measure actual travel every tick, independently of the drawn nose.
// The wide, flat course leaves room for both turns and their release.
function steer(r,hz,keys,seconds,limit){
 for(let i=0;i<Math.round(hz*seconds);i++){
   const x=r.x,d=r.d;
   r.tick(1/hz,keys);
   const dx=r.x-x,ds=r.d-d;
   assert.ok(ds>0&&!r.edge&&!r.airtime);
   near(r.vx,dx*hz);near(Math.hypot(dx,ds)*hz,r.speed);
   near(Math.atan2(dx,ds),r.heading);
   assert.ok(Math.abs(r.heading)<=limit+1e-9&&Math.abs(r.boardAngle)<=limit+1e-9);
 }
}

for(const dir of [-1,1]){
 const turn={left:dir<0,right:dir>0},deep={...turn,shift:true};
 for(const [hz,speed] of [[60,24],[120,80],[240,24]]){
   const r=flat(speed),full=35*rad,normal=full*2/3;
   steer(r,hz,turn,1.3,normal);
   near(r.heading,dir*normal);near(r.boardAngle,dir*normal);
   steer(r,hz,deep,1,full);
   near(r.heading,dir*full);near(r.boardAngle,dir*full);
   // Keep steering while releasing Shift. Neither direction nor pose
   // should jump from full lock to the smaller cap in one frame.
   for(let i=0;i<hz*1.5;i++){
     const path=r.heading,board=r.boardAngle;
     steer(r,hz,turn,1/hz,full);
     assert.ok(Math.abs(path-r.heading)<3*rad&&Math.abs(board-r.boardAngle)<3*rad);
     assert.ok(dir*r.heading>=normal-1e-8&&dir*r.heading<=dir*path+1e-8);
   }
   near(r.heading,dir*normal,1e-4);near(r.boardAngle,dir*normal,1e-4);
 }

 // Water range, air range and the extra bank from Shift are independent.
 // Even with no extra bank Shift can still reach the full steering angle.
 for(const waterNormal of [0,100/3,100]){
   const r=flat(30,{angle:42,waterNormal,airNormal:100-waterNormal,shiftBoost:0});
   const normal=42*rad*waterNormal/100,full=42*rad;
   steer(r,120,turn,1.5,normal);
   near(r.heading,dir*normal);near(r.boardAngle,dir*normal);
   steer(r,120,deep,1.5,full);
   near(r.heading,dir*full);near(r.boardAngle,dir*full);
   steer(r,120,turn,1,full);
   near(r.heading,dir*normal);near(r.boardAngle,dir*normal);
 }

 // Launch from a full carve, then release Shift after the fins clear.
 // With aerodynamic steering off the inherited path remains unchanged
 // while the nose unwinds to the separate, smaller air rotation range.
 {
   const r=flat(30,{angle:36,waterNormal:0,airAngle:60,airNormal:25,airSteer:0});
   steer(r,120,deep,1.5,36*rad);
   near(r.heading,dir*36*rad);
   r.jump();
   for(let i=0;i<24;i++)r.tick(1/120,deep);
   assert.ok(r.airtime&&!r.grip&&dir*r.airYaw>15*rad);
   const carried=r.heading;
   for(let i=0;i<84;i++){
     const x=r.x,d=r.d;
     r.tick(1/120,turn);
     assert.ok(r.airtime&&!r.grip);
     near(Math.atan2(r.x-x,r.d-d),carried);
     near(r.heading,carried);
   }
   near(r.airYaw,dir*15*rad,.5*rad);
 }
}
console.log('Coast steering range, Shift release, velocity and independent air rotation passed.');
