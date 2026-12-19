import assert from 'node:assert/strict';
import {PerspectiveCamera,Vector3} from './dist/three.module.js';
import {Ride} from './dist/ride.js';
import {adjustCamera,previewStrike} from './dist/camera.js';
import {advanceShot,activeStrike,impactRate,shotDuration,shotStrength,aimFollow,aimWide,aimPOV,pullFromPOV} from './dist/follow.js';

function strike(options={}){
 const r=new Ride(false,()=>{},112,{crowd:0,width:100,amplitudeM:0,roughness:0,...options});
 Object.assign(r,{x:-42,d:100,t:5});
 const hit=previewStrike(r);
 hit.lastImpact=r.lastImpact;
 r.strikes=[hit];
 return {r,hit};
}
function chase(r,aspect=16/9){
 const c=new PerspectiveCamera(aspect<.8?72:62,aspect,.065,570);
 c.position.set(r.x,r.y+2.51,5.25*(aspect<.86?1.27:1));
 c.rotation.set(-.21,0,0,'YXZ');
 return c;
}
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} vs ${b}`);
const pose=c=>[...c.position,...c.quaternion,c.fov];
const aim=(camera,r,hit,follow,preview=false)=>follow?aimFollow(camera,r,hit,false,preview):aimWide(camera,r,hit,preview);

// The clock is real time. Framing and time dilation both ramp in and
// out once, even when the ride clock advances at a tenth of full speed.
for(const hz of [30,60,120,240])for(const follow of [false,true])for(const speed of [10,30,100]){
 const {r,hit}=strike({hitSpeed:speed});
 near(shotDuration(r.options),.8);
 assert.equal(impactRate(r,follow,true),1);
 let previousRate=1,previousWeight=0,peak=0,slowest=1;
 for(let i=1;i<=hz;i++){
   const rate=advanceShot(r,1/hz,follow,true,false);
   r.t+=rate/hz;
   const weight=shotStrength(r,hit);
   if(i===1&&speed<100)assert.ok(rate<1&&rate>speed/100);
   assert.ok(i/hz<.4?weight>=previousWeight:weight<=previousWeight);
   assert.ok(i/hz<.4?rate<=previousRate:rate>=previousRate);
   if(!activeStrike(r))assert.equal(rate,1);
   previousRate=rate;previousWeight=weight;
   peak=Math.max(peak,weight);slowest=Math.min(slowest,rate);
 }
 near(peak,1);near(slowest,speed/100);
 assert.equal(previousRate,1);assert.equal(previousWeight,0);
}
for(const [hitSlow,hitIn,hitOut,duration] of [[0,.06,.1,.5],[.1,.5,.9,1.4],[2,.06,.1,2]]){
 const {r,hit}=strike({hitSlow,hitIn,hitOut});
 near(shotDuration(r.options),duration);
 for(let i=1;i<=duration*100;i++){
   const rate=advanceShot(r,.01,true,true);
   if(i>=hitSlow*100)near(rate,1);
   if(i===hitIn*100)near(shotStrength(r,hit),1);
 }
 assert.ok(!activeStrike(r));
}

// With automatic movement at zero, the exact saved lens and orbit still
// apply. A stationary subject gives the same shot in preview and at speed.
for(const follow of [false,true]){
 const {r,hit}=strike({hitYaw:40,hitPitch:20,hitZoom:130,hitDistance:110,hitPan:0});
 const saved=chase(r);adjustCamera(saved,r,1);
 const actual=chase(r);aim(actual,r,hit,follow,true);
 assert.deepEqual(pose(actual),pose(saved));
 assert.notDeepEqual(pose(actual),pose(chase(r)));
 const fixed=strike();
 advanceShot(fixed.r,fixed.r.options.hitIn,follow,true,false);
 const animated=chase(fixed.r),still=chase(fixed.r);
 aim(animated,fixed.r,fixed.hit,follow);aim(still,fixed.r,fixed.hit,follow,true);
 pose(still).forEach((value,i)=>near(value,pose(animated)[i]));
}

// A near target has bounded slew. A fast ejection freezes the useful
// framing and smoothly unwinds it, even if debris bounces back in range.
for(const follow of [false,true])for(const aspect of [.46,16/9]){
 const {r,hit}=strike({hitSlow:2,hitPan:100});
 const dt=1/60;
 advanceShot(r,r.options.hitIn,follow,true);
 const old=hit.cameraOffset.clone();
 hit.fall.focus.x=r.x-3;
 advanceShot(r,dt,follow,true);
 assert.ok(old.distanceTo(hit.cameraOffset)>0&&old.distanceTo(hit.cameraOffset)<=10*dt+1e-9);
 const frozen=hit.cameraOffset.clone();
 let last=chase(r,aspect),weight=1,speed=.3;
 aim(last,r,hit,follow);
 for(let i=0;i<30;i++){
   hit.fall.focus.x=r.x+(i%2?.1:90);
   const rate=advanceShot(r,dt,follow,true);
   const next=chase(r,aspect);
   if(activeStrike(r))aim(next,r,hit,follow);
   const strength=shotStrength(r,hit);
   if(!i){near(strength,1);near(rate,.3)}
   assert.ok(strength<=weight&&rate>=speed);
   assert.ok(next.position.distanceTo(last.position)<.32);
   assert.ok(next.quaternion.angleTo(last.quaternion)<.05);
   next.updateMatrixWorld();
   const p=new Vector3(r.x,r.y+r.deckHeight+.78,0).project(next);
   assert.ok(Math.abs(p.x)<.85&&Math.abs(p.y)<.85);
   assert.deepEqual(hit.cameraOffset,frozen);
   last=next;weight=strength;speed=rate;
 }
 assert.equal(weight,0);assert.equal(speed,1);
 assert.deepEqual(pose(last),pose(chase(r,aspect)));
}

// The optional eye-level shot widens the lens and glances at the hit
// without moving the camera away from the head.
{
 const {r,hit}=strike({hitPan:100,hitYaw:90,hitZoom:150,povHit:1}),external=strike();
 assert.equal(r.options.povHit,1);
 const eye=chase(r);
 eye.position.set(r.x,r.y+1.42,.02);
 let maxTurn=0;
 for(let i=1;i<=60;i++){
   near(advanceShot(r,1/60,true,true,true),advanceShot(external.r,1/60,true,true,false));
   const c=eye.clone();aimPOV(c,r,hit);
   assert.deepEqual(c.position,eye.position);near(c.fov,eye.fov+7*shotStrength(r,hit));
   const turn=c.quaternion.angleTo(eye.quaternion);
   assert.ok(turn<.19);maxTurn=Math.max(turn,maxTurn);
   if(i===18){
     r.options.hitPan=0;
     const still=eye.clone();aimPOV(still,r,hit);
     assert.deepEqual(pose(still),pose(eye));
     r.options.hitPan=100;
     const classic=eye.clone();aimFollow(classic,r,hit,true);
     assert.ok(classic.position.distanceTo(eye.position)>2);
   }
   if(i>=48)assert.deepEqual(pose(c),pose(eye));
 }
 assert.ok(maxTurn>.04);
}
// Pull away from the actual eye pose, with no first- or last-frame
// camera cut. The POV travel time is independent of chase easing.
for(const aspect of [.46,16/9])for(const povEase of [.12,.36,.64]){
 const {r,hit}=strike({povEase,hitIn:.08,hitOut:.4,hitSlow:.6});
 const eye=chase(r,aspect);
 eye.position.set(r.x+.1,r.y+1.3,-.08);
 const duration=shotDuration(r.options,true);
 let prev=0,max=0;
 for(let i=0;i<=(duration+.02)*200;i++){
   const c=eye.clone();
   advanceShot(r,i?1/200:0,true,true,true);
   const travel=pullFromPOV(c,r,hit);
   if(i===0||i/200>=duration)assert.deepEqual(pose(c),pose(eye));
   if(i/200<=povEase)assert.ok(travel>=prev-1e-8);
   if(i/200>=duration-.4+.005)assert.ok(travel<=prev+1e-8);
   assert.ok(Math.abs(travel-prev)<.65);
   if(i===1||i/200>=duration-.005)assert.ok(travel<.07);
   max=Math.max(max,travel);prev=travel;
 }
 assert.ok(max>4&&prev===0);
}
{
 const {r,hit}=strike({povFall:1});
 hit.secondary=true;
 r.crashAge=.1;r.fall={focus:new Vector3(r.x,r.y+.8,0),origin:r.d,startTime:r.t-.1};
 assert.equal(advanceShot(r,.1,true,true,true),1);
 assert.ok(!activeStrike(r));
 const eye=chase(r);aimPOV(eye,r,hit);
 assert.deepEqual(pose(eye),pose(chase(r)));
}
{
 const {r,hit}=strike();r.offshore=true;
 assert.equal(advanceShot(r,.1,true,true),1);
 assert.equal(hit.cameraTime,undefined);
}
console.log('Live Coast hit motion, fast separation, lens settings and first-person glance passed.');
