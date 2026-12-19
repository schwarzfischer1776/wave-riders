import assert from 'node:assert/strict';
import * as T from './dist/three.module.js';
import {World} from './dist/render.js';
import {makeSurfer,makeBoat} from './dist/models.js';
import {makeBreakaway} from './dist/breakaway.js';
import {makePOV,makePOVRecovery} from './dist/pov.js';
import {makeHeadTumble} from './dist/tumble.js';
import {Ride} from './dist/ride.js';
import {ReplayBuffer,ReplayView} from './dist/replay.js';

// Exercise the real camera, rider, water clearance and visibility logic
// without requiring a GPU. Inspect the scene at the instant of rendering.
function makeWorld(){
 const w=Object.create(World.prototype),scene=new T.Scene(),camera=new T.PerspectiveCamera(61,1.6,.065,570);
 const liveEffects=new T.Group(),hero=[makeSurfer(),makeBoat()];
 scene.fog=new T.FogExp2();scene.add(camera,liveEffects,...hero);
 const noop=()=>{},unused={update:noop,reset:noop};
 Object.assign(w,{scene,camera,hero,liveEffects,head:hero[0].getObjectByName('Windswept hair'),
   eye:new T.Vector3(),pov:makePOV(camera),pieces:makeBreakaway(liveEffects),recovery:makePOVRecovery(),
   lens:noop,bow:noop,strikes:unused,armLosses:unused,scenery:unused,others:[[],[]],shadow:new T.Mesh(),
   replayEffects:[],trails:noop,spray:noop,closeout:noop,splash:noop,ocean:(r,c)=>w.clearance=c,
   renderer:{render(){
     w.visible=new Set();
     scene.traverseVisible(o=>w.visible.add(o.name));
     assert.ok([...camera.position,...camera.quaternion,camera.fov,w.clearance].every(Number.isFinite));
   }}});
 return w;
}
const step=1/60,location=new T.Vector3();
function checkEye(w,head,steady=true){
 const {camera,visible}=w;
 assert.ok(!visible.has('Head')&&!visible.has('Windswept hair')&&!visible.has('First-person controls'));
 assert.ok(head.visible);
 head.getWorldPosition(location);
 assert.ok(camera.position.distanceTo(location)<.22);
 assert.ok(Math.hypot(location.x-camera.position.x,location.z-camera.position.z)<.13);
 if(steady)assert.ok(Math.abs(camera.rotation.z)<.31&&Math.abs(camera.rotation.x)<.58);
}
function start(fatal,tumble=0,gore=true){
 const r=new Ride(false,()=>{},112,{crowd:0,width:100,amplitudeM:0,roughness:0,hearts:3});
 Object.assign(r,{x:-42,d:100,t:5,next:Infinity,y:.6,speed:45,vy:-2,heading:.31,boardAngle:.31,
   vx:45*Math.sin(.31),bank:.33,roll:-.25,goreEnabled:gore,traffic:[]});
 r.options.povFall=1;r.options.povTumble=tumble;
 const w=makeWorld(),cam=w.camera,buffer=new ReplayBuffer();
 w.draw(r,step,true);buffer.capture(r);
 assert.ok(w.visible.has('First-person controls'));
 const position=cam.position.clone(),rotation=cam.quaternion.clone();
 r.t+=step;
 const g=fatal?86:18,contact={kind:fatal?'body-board':'body-body',time:r.t,
   point:{x:r.x,y:r.y+1.4,s:r.d},speed:42,g,otherId:2};
 r.startFall({speed:42,side:1,g,impulse:fatal?32:4,normalX:-.3,normalS:1,
   impactPoint:{x:.08,y:1.4,z:0},impactDir:{x:-.3,y:.1,z:1},
   cutPart:fatal?'neck':null,contact});
 buffer.capture(r);w.draw(r,step,true);
 assert.ok(cam.position.distanceTo(position)<.01&&cam.quaternion.angleTo(rotation)<.01);
 checkEye(w,w.pieces.head);
 return {w,r,cam,buffer};
}

// Even if the head separates, the eyes stay with it past the end of
// the run. The standing avatar and its simulated hands stay hidden.
{
 const {w,r,cam,buffer}=start(true);
 assert.ok(r.fall.events.some(e=>e.part==='neck'));
 const previous=cam.quaternion.clone();
 for(let i=0;i<240;i++){
   r.advanceCrash(step);buffer.capture(r);w.draw(r,step,true);
   checkEye(w,r.fall.head.object);
   assert.ok(cam.quaternion.angleTo(previous)<.18);
   previous.copy(cam.quaternion);
   if(r.crashAge>1.3)assert.ok(w.clearance>=.105);
 }
 assert.ok(r.over);
 const atRest=cam.position.clone(),pose=r.fall.head.position.clone();
 r.goreEnabled=false;w.draw(r,0,true);
 assert.notEqual(w.pieces.head,r.fall.head.object);
 checkEye(w,w.pieces.head);
 assert.deepEqual(r.fall.head.position,pose);
 r.goreEnabled=true;w.draw(r,0,true);
 assert.deepEqual(cam.position,atRest);

 // The review camera uses the recorded player group and restores
 // its face when a different angle is selected.
 const review={view:new ReplayView(),pov:true,angle:{yaw:0,pitch:0},zoom:1};
 function seek(time){
   w.draw(review.view.sample(buffer.clip,time),0,review.pov,review);
   return [...cam.position,...cam.quaternion,cam.fov];
 }
 const t=buffer.clip.impact.time+.52,shot=seek(t);
 checkEye(w,review.view.player.getObjectByName('Head'));
 seek(buffer.clip.start);assert.ok(w.visible.has('First-person controls'));
 review.pov=false;seek(t);assert.ok(w.visible.has('Head'));
 review.pov=true;assert.deepEqual(seek(t),shot);
 w.draw(r,0,true);assert.deepEqual(cam.position,atRest);
 for(const [fp,enabled] of [[false,1],[true,0]]){
   r.options.povFall=enabled;w.draw(r,0,fp);
   assert.ok(w.visible.has('Head')&&!w.visible.has('First-person controls'));
   assert.ok(cam.position.z>2);
 }
}

// Repeated absolute poses (including rotations through 180 degrees) must
// carry the camera forward, even when the dial is only partly open.
for(const hz of [60,120,240])for(const amount of [0,35,100]){
 const motion=makeHeadTumble(),roll=new T.Vector3(0,0,1);
 const head=new T.Quaternion(),last=new T.Quaternion(),level=new T.Quaternion();
 let angle=0,lowest=1;
 for(let i=0;i<=hz;i++){
   head.setFromAxisAngle(roll,4*Math.PI*i/hz);
   motion.update(head,i/hz,amount);
   const turn=motion.rotation.angleTo(last);
   assert.ok(turn<4*Math.PI/hz+.0001);
   angle+=turn;last.copy(motion.rotation);
   lowest=Math.min(lowest,new T.Vector3(0,1,0).applyQuaternion(last).y);
   motion.update(head,i/hz,amount);assert.deepEqual(motion.rotation,last);
 }
 assert.ok(Math.abs(angle-4*Math.PI*amount/100)<.15);
 if(amount===100)assert.ok(lowest<-.99);
 if(!amount)assert.deepEqual(motion.rotation,level);
 // Stop at an arbitrary tilt. Wait through the camera's settling time.
 for(let i=hz+1;i<=3*hz;i++){
   if(i<=hz+hz/4)head.setFromAxisAngle(roll,4*Math.PI+6*(i-hz)/hz);
   motion.update(head,i/hz,amount);
 }
 assert.ok(motion.rotation.angleTo(level)<.01);
}

// Follow the real solver through several turns. The clip must preserve
// the same camera at a recorded time without sharing its mutable state.
for(const gore of [true,false])for(const amount of [35,100]){
 const {w,r,cam,buffer}=start(true,amount,gore);
 const previous=cam.quaternion.clone();
 let raw=0,shown=0;
 for(let i=0;i<60;i++){
   const oldHead=r.fall.head.q.clone();
   r.advanceCrash(step);buffer.capture(r);w.draw(r,step,true);
   checkEye(w,w.pieces.head,false);
   const turn=previous.angleTo(cam.quaternion);
   assert.ok(turn<.68);
   shown+=turn;raw+=oldHead.angleTo(r.fall.head.q);
   previous.copy(cam.quaternion);
   if(amount===100&&i<35)assert.ok(r.fall.povMotion.rotation.angleTo(r.fall.head.q)<.4);
 }
 assert.ok(raw>4*Math.PI&&Math.abs(shown/raw-amount/100)<.09);
 const time=r.t,live=cam.quaternion.clone(),position=cam.position.clone();
 const review={view:new ReplayView(),pov:true,angle:{yaw:0,pitch:0},zoom:1};
 for(let i=0;i<12;i++){r.advanceCrash(step);buffer.capture(r)}
 w.draw(review.view.sample(buffer.clip,time),0,true,review);
 assert.ok(cam.quaternion.angleTo(live)<.001);
 assert.ok(cam.position.distanceTo(position)<.001);
}

// The automatic recovery resets the standing pose in one tick. Rise
// smoothly from the floating eye instead of jumping to full height.
for(const amount of [0,50,100]){
 const {w,r,cam}=start(false,amount);
 while(r.crashAge>=0){
   const y=cam.position.y;
   r.advanceCrash(step);w.draw(r,step,true);
   if(r.crashAge>=0)checkEye(w,r.fall.head.object,!amount);
   else assert.ok(Math.abs(cam.position.y-y)<.09);
 }
 assert.ok(w.visible.has('First-person controls'));
 for(let i=0;i<22;i++){
   const y=cam.position.y,q=cam.quaternion.clone();
   r.tick(step,{});w.draw(r,step,true);
   assert.ok(Math.abs(cam.position.y-y)<.19);
   assert.ok(q.angleTo(cam.quaternion)<.32);
 }
 assert.ok(cam.position.distanceTo(w.eye)<1e-8);
}
console.log('First-person wipeouts, scaled head turns, settling, clean rig, replay angles and recovery passed.');
