import assert from 'node:assert/strict';
import {Ride} from './dist/ride.js';
import {ReplayBuffer,ReplayView} from './dist/replay.js';
import {coastOptions,sliders} from './dist/settings.js';

assert.equal(coastOptions().squatVibration,1);
for(const [key,limit,step,initial] of [['vibrationStrength',300,5,100],['vibrationOnset',10,.1,1.9]]){
 const opt=sliders.find(o=>o.key===key);
 assert.deepEqual([opt.min,opt.max,opt.step,coastOptions()[key]],[0,limit,step,initial]);
 assert.deepEqual([-1,limit+1].map(n=>coastOptions({[key]:n})[key]),[0,limit]);
}
const saved=coastOptions({vibrationStrength:187,vibrationOnset:4.63});
assert.deepEqual([saved.vibrationStrength,saved.vibrationOnset],[185,4.6]);
assert.deepEqual(coastOptions(JSON.parse(JSON.stringify(saved))),saved);
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,`${a} vs ${b}`);
function ride(options,hold=true){
 const r=new Ride(false,()=>{},112,{width:500,crowd:0,roughness:0,amplitudeM:0,
   angle:75,squatTurn:0,squatDamping:0,...options});
 r.speed=65;
 if(hold)r.beginJump();
 return r;
}
const full=ride(),partial=ride({chargeTime:2}),off=ride({squatVibration:0}),standing=ride({},false);
const muted=ride({vibrationStrength:0}),half=ride({vibrationStrength:50}),boost=ride({vibrationStrength:300});
const high=ride({vibrationOnset:10});
const dt=1/120,turn={right:true,shift:true},tape=new ReplayBuffer(),samples=[];

// Probe the first attack sample at known forces. Both the normal load
// at touchdown and the slower G meter use the same 3.3 g ramp.
for(const vibrationOnset of [0,1.9,6.4,10]){
 function response(extra,water=false){
   const r=ride({vibrationOnset});
   r.charge=r.jumpFlex=1;
   r.gLoad=r.waterLoad=0;
   r[water?'waterLoad':'gLoad']=vibrationOnset+extra;
   r.riderFeedback(dt,r.x,r.d,r.t);
   return r.squatLoad;
 }
 const peak=response(5);
 assert.ok(peak>0);
 assert.equal(response(0),0);
 near(response(.01),peak*.01/3.3);
 near(response(1.65,true),peak/2);
 near(response(3.3),peak);
}

// Charge on a flat straight, then drive the rail hard enough to load
// the knees. Every rider takes the same line at the same speed.
for(let i=0;i<132;i++){
 for(const r of [full,partial,off,standing,muted,half,boost,high]){
   r.tick(dt,i<72?{}:turn);
   assert.ok(r.squatLoad>=0&&r.squatLoad<=r.options.vibrationStrength/100);
   if(i<72||r.gLoad<1.6)assert.equal(r.squatLoad,0);
   for(const k of ['x','d','speed','heading','bank','sink','gLoad','points'])assert.equal(r[k],full[k],k);
 }
 for(const r of [off,standing,muted,high])assert.equal(r.squatLoad,0);
 near(half.squatLoad,full.squatLoad/2);near(boost.squatLoad,3*full.squatLoad);
 samples.push([boost.t,boost.squatLoad]);
 // Mark the end of the turn for review without disturbing the carve.
 if(i===131)boost.lastImpact={kind:'board-board',glance:true,time:boost.t,point:{x:boost.x,y:boost.y,s:boost.d}};
 tape.capture(boost);
}
assert.ok(full.gLoad>4&&full.jumpFlex===1&&partial.jumpFlex<1);
assert.ok(full.squatLoad>partial.squatLoad&&partial.squatLoad>0);
assert.ok(boost.squatLoad>2);
boost.applySettings({...boost.options,vibrationStrength:0});
assert.equal(boost.squatLoad,0);

// Squat again during the jump. Even while the measured load is still
// decaying from the turn, a dry board must not vibrate.
full.releaseJump();assert.equal(full.squatLoad,0);full.beginJump();
let dryUnderLoad=false;
for(let i=0;i<60;i++){
 full.tick(dt,turn);
 if(full.airtime&&!full.grip){
   dryUnderLoad||=full.gLoad>1.9;
   assert.equal(full.squatLoad,0);
 }
}
assert.ok(dryUnderLoad&&full.charging);
const view=new ReplayView();
for(const i of [131,0,110,125,94,110,131]){
 const [time,load]=samples[i];
 assert.equal(view.sample(tape.clip,time).squatLoad,load);
}
const [[a,lo],[b,hi]]=samples.slice(110,112);
assert.ok(hi>lo&&Math.abs(view.sample(tape.clip,(a+b)/2).squatLoad-(lo+hi)/2)<1e-10);
console.log('Squat vibration threshold, gain, unchanged steering, dry flight and replay seeks passed.');
