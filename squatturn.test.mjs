import assert from 'node:assert/strict';
import {Ride} from './dist/ride.js';
import {coastOptions,sliders} from './dist/settings.js';

for(const key of ['squatTurn','squatAir']){
 const {min,max,step,value}=sliders.find(o=>o.key===key);
 assert.deepEqual([min,max,step,value,coastOptions()[key]],[0,50,1,10,10]);
 assert.deepEqual([-1,12.7,99].map(n=>coastOptions({[key]:n})[key]),[0,13,50]);
}

for(const air of [false,true])for(const shift of [false,true]){
 const [key,other]=air?['squatAir','squatTurn']:['squatTurn','squatAir'];
 const dir=shift?-1:1,keys={left:dir<0,right:dir>0,shift},dt=1/120;
 const angle=r=>dir*(air?r.airYaw:r.heading);
 const limit=(air?48:36)*(shift?1:.5)*Math.PI/180;
 function steer(boost,cross=0,held=72,cancel=false){
   const r=new Ride(false,()=>{},112,{width:500,crowd:0,roughness:0,amplitudeM:0,
     angle:36,waterNormal:50,airAngle:48,airNormal:50,airSteer:0,[key]:boost,[other]:cross});
   if(air)Object.assign(r,{grip:0,airtime:.1,y:60,air:60,vy:1});
   for(let i=0;i<72;i++){
     if(i===72-held)r.beginJump();
     r.tick(dt,{});
   }
   if(cancel){r.cancelJump();assert.ok(r.jumpFlex>.99)}
   const x=r.x;
   r.tick(dt,keys);
   const first=air?r.airYaw:r.bank;
   for(let i=1;i<12;i++)r.tick(dt,keys);
   return {r,first,early:[angle(r),dir*(r.x-x),r.bank,r.speed]};
 }
 const base=steer(0),fast=steer(50),half=steer(25);
 // Check the 50% rate increase on the first step from rest.
 const rate=1.5*9.4*dt;
 const expected=air?dir*limit*(1-(1+rate)*Math.exp(-rate)):base.first*1.5**2;
 assert.ok(Math.abs(fast.first-expected)<1e-12);
 // Half the bend with the full slider gives the same initial spring
 // response as a complete squat at half strength.
 assert.ok(Math.abs(half.first-steer(50,0,36).first)<1e-12);
 assert.ok(0<angle(base.r)&&angle(base.r)<angle(half.r)&&angle(half.r)<angle(fast.r)&&angle(fast.r)<limit);
 if(air)assert.equal(fast.r.heading,0);
 else assert.ok(fast.early[1]>base.early[1]&&base.early[1]>0);
 assert.deepEqual(steer(0,50).early,base.early);
 assert.deepEqual(steer(50,50,0).early,base.early);
 assert.deepEqual(steer(50,50,72,true).early,base.early);
 // Keep squatting but let go of the steering key. The board settles
 // at its usual rate regardless of the boost setting.
 const a=steer(0).r,b=steer(0).r;
 b.options[key]=50;
 a.tick(dt,{});b.tick(dt,{});
 assert.deepEqual([a.bank,a.airYaw],[b.bank,b.airYaw]);
 for(const {r} of [base,fast]){
   for(let i=12;i<240;i++){
     r.tick(dt,keys);
     assert.ok(angle(r)<=limit+1e-9);
   }
   assert.ok(Math.abs(angle(r)-limit)<1e-6);
 }
}
console.log('Held squat steering, independent water and air response, cancellation and Shift limits passed.');
