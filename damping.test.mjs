import assert from 'node:assert/strict';
import {Ride} from './dist/ride.js';
import {coastOptions} from './dist/settings.js';

const flat=(options,emit=()=>{})=>new Ride(false,emit,112,{
 crowd:0,barrelSpeed:0,amplitudeM:0,roughness:0,width:100,...options
});
assert.equal(coastOptions().squatDamping,0);
assert.deepEqual([-10,50,120].map(squatDamping=>coastOptions({squatDamping}).squatDamping),[0,50,100]);

for(const hz of [60,110,120,240]){
 const dt=1/hz;
 function land(squatDamping,hold,stop=false){
   const events=[],r=flat({squatDamping},event=>events.push(event));
   r.jump();
   const touchdown=10.8/9.81;
   while(r.airtime&&r.t<2){
     if(hold&&r.t>=touchdown-hold)r.beginJump();
     if(stop&&r.t+dt>=touchdown)r.cancelJump();
     r.tick(dt,{});
   }
   assert.equal(r.sinceLanding,0);
   assert.deepEqual(events,['jump','land']);
   assert.ok(r.entries.some(e=>e.kind==='Landing'&&e.power>0));
   return {r,events,loads:[r.jolt,r.waterLoad-1,r.sinkRate],
     impact:[r.landingSpeed,r.speed,r.d,r.points,r.bestAir,r.entries]};
 }
 const base=land(0,0),off=land(0,1),standing=land(100,0),cancelled=land(100,1,true);
 const half=land(50,1),shallow=land(100,.3),full=land(100,1);
 assert.ok(cancelled.r.jumpFlex>.5&&!cancelled.r.charging);
 assert.ok(shallow.r.jumpFlex>0&&shallow.r.jumpFlex<full.r.jumpFlex);
 // Bend and slider strength each reduce the load progressively. The
 // measured water entry, spray, travel, score and speed stay identical.
 for(const result of [off,standing,cancelled,half,shallow,full])assert.deepEqual(result.impact,base.impact);
 for(const result of [off,standing,cancelled])assert.deepEqual(result.loads,base.loads);
 for(const mid of [half,shallow])for(let i=0;i<3;i++){
   assert.ok(base.loads[i]>mid.loads[i]&&mid.loads[i]>full.loads[i]&&full.loads[i]>=0);
 }
 const {r,events}=full;
 assert.ok(r.charging&&r.charge===1&&r.jumpSupport()>0);
 r.releaseJump();r.releaseJump();
 assert.ok(r.manual&&!r.charging&&r.vy>0);
 r.tick(dt,{});
 assert.ok(r.air>0);assert.deepEqual(events,['jump','land','jump']);

 // At 40 m/s this face bottoms out 150 ms ahead. Subtract the free
 // fall over that span so the largest sampled clearance is exactly gap.
 function dip(gap,squatDamping,absorption=0,hold=true){
   const r=flat({squatDamping,absorption});
   if(hold)r.beginJump();
   for(let i=0;i<Math.round(.6*hz);i++)r.tick(dt,{});
   const origin=r.d,amplitude=(gap+.5*9.81*.15**2)/2;
   r.speed=40;
   r.surface=(x,s)=>amplitude*(Math.cos(Math.PI*(s-origin)/(40*.15))-1);
   r.tick(dt,{});
   return r;
 }
 assert.ok(dip(.19,0).airtime&&dip(.19,100,0,false).airtime);
 assert.equal(dip(.19,100).airtime,0);
 assert.ok(dip(.21,100).airtime);
 // The extra 20 cm add to the normal leg travel on a rough course.
 assert.ok(dip(.28,0,45).airtime);
 assert.equal(dip(.28,100,45).airtime,0);
 const crest=dip(.45,100,45),control=dip(.45,0,45);
 assert.ok(crest.airtime&&crest.charging&&!crest.manual);
 for(const key of ['air','vy','speed','d'])assert.equal(crest[key],control[key]);
}
console.log('Active squat damping, landing loads, spray, immediate rebound and limited dip absorption passed.');
