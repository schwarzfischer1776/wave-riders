import assert from 'node:assert/strict';
import {Euler,PerspectiveCamera,Quaternion,Vector3} from './dist/three.module.js';
import {Ride} from './dist/ride.js';
import {makeSurfer} from './dist/models.js';
import {ReplayBuffer,ReplayView,aimReplayPOV} from './dist/replay.js';
import {replayControls} from './dist/review.js';

function record(jump=false,povTumble=100,gore=true,riderLook=null){
 const r=new Ride(false,()=>{},112,{crowd:0,width:100,amplitudeM:0,roughness:0,povTumble});
 r.goreEnabled=gore;
 r.x=-42;r.speed=36;r.next=Infinity;
 if(jump)r.jump();
 r.traffic=[{x:r.x,s:jump?28:10,skin:3,v:6,yaw:0,deflect:0,id:17}];
 r.advanceRider=(o,h)=>{o.s+=o.v*h};
 const tape=new ReplayBuffer();
 tape.capture(r,riderLook);
 for(let i=0;i<180;i++){
   r.tick(1/120,{});tape.capture(r,riderLook);
 }
 return tape.clip;
}
const fall=record(),strike=record(true);
assert.ok(fall.fatal&&fall.impact.kind==='body-board');
assert.ok(!strike.fatal&&strike.impact.kind==='board-body');

const camera=new PerspectiveCamera(60,16/9,.065,570),hero=makeSurfer(),view=new ReplayView();
function frame(clip,time,yaw=0,pitch=0,zoom=1){
 const r=view.sample(clip,time);
 hero.position.set(r.x,r.y+r.deckHeight,0);
 hero.rotation.set(r.pitch,-r.boardAngle,r.roll,'YXZ');
 hero.userData.pose(r.steer,r.poseCrouch,r.glide,r.t,r.bite,r.bank,r.airYaw,r.tremble,r.jumpFlex,r.airKick);
 const clearance=aimReplayPOV(camera,{view,angle:{yaw,pitch},zoom},hero);
 const {x,y,z}=camera.position;
 assert.ok(Math.abs(clearance-(y-r.surface(x,r.d-z,r.t)))<1e-8);
 assert.ok(camera.matrixWorldInverse.elements.every(Number.isFinite));
 assert.ok(camera.projectionMatrix.elements.every(Number.isFinite));
 if(!view.player){
   const head=hero.getObjectByName('Windswept hair');
   const eye=new Vector3(0,.009,-.104).applyMatrix4(head.matrixWorld);
   assert.ok(eye.distanceTo(camera.position)<1e-7);
 }else{
   const head=view.player.getObjectByName('Head');
   assert.ok(head.getWorldPosition(new Vector3()).distanceTo(camera.position)<.35);
 }
 return {eye:camera.position.toArray(),rotation:camera.quaternion.toArray(),fov:camera.fov};
}

// A replay can rewind across a wipeout and then show a different clip
// where the opponent falls. Never switch to the opponent's head.
for(const aspect of [16/9,.46]){
 camera.aspect=aspect;
 const time=fall.impact.time+.28;
 for(const goreEnabled of [true,false]){
   const clip={...fall,goreEnabled};
   const before=frame(clip,clip.start);
   assert.equal(view.player,null);
   const down=frame(clip,time);
   assert.ok(view.player);
   const look=frame(clip,time,.65,-.35,.8);
   assert.deepEqual(look.eye,down.eye);
   assert.ok(look.fov<down.fov);
   assert.notDeepEqual(look.rotation,down.rotation);
   frame(clip,clip.end);
   assert.deepEqual(frame(clip,clip.start),before);
   frame(strike,strike.impact.time+.12);
   assert.equal(view.player,null);
   assert.equal(view.group.children.length,1);
   assert.deepEqual(frame(clip,time),down);
 }
}

// The live camera can still be glancing at a passing rider on impact.
// Resetting that mutable Euler later must not change the recorded entry.
{
 const look=new Euler(-.29,.52,.11,'YXZ');
 const expected=new Quaternion().setFromEuler(look);
 const clip=record(false,100,true,look);
 const start=clip.frames.find(a=>a.crashAge===0).t;
 look.set(.1,-.8,.4);
 const initial=frame(clip,start);
 assert.ok(expected.angleTo(new Quaternion().fromArray(initial.rotation))<1e-6);
 frame(clip,clip.end);
 assert.deepEqual(frame(clip,start),initial);
}

// Partial turns are already integrated on the ride clock. A seek between
// samples interpolates their orientations once, in either direction.
for(const gore of [true,false]){
 const stationary=record(false,0,gore);
 const time=stationary.impact.time+.18;
 const fixed=frame(stationary,time);
 assert.deepEqual(view.ride.fall.povMotion.rotation,new Quaternion());
 for(const amount of [35,100]){
   const clip=record(false,amount,gore);
   const index=clip.frames.findIndex(a=>a.t>time);
   const a=clip.frames[index-1],b=clip.frames[index];
   const body=a=>a.bodies.find(o=>o.id==='player');
   assert.notEqual(body(a).rotation,body(b).rotation);
   const expected=body(a).rotation.clone().slerp(body(b).rotation,(time-a.t)/(b.t-a.t));
   const shot=frame(clip,time);
   assert.notDeepEqual(shot.rotation,fixed.rotation);
   assert.deepEqual(shot.eye,fixed.eye);
   assert.deepEqual(view.ride.fall.povMotion.rotation,expected);
   const clean=frame({...clip,goreEnabled:false},time);
   assert.deepEqual(view.ride.fall.povMotion.rotation,expected);
   frame(clip,clip.end);
   frame(strike,strike.impact.time+.08);
   assert.deepEqual(view.ride.fall.povMotion.rotation,new Quaternion());
   assert.deepEqual(frame({...clip,goreEnabled:false},time),clean);
   assert.deepEqual(frame(clip,time),shot);
 }
}

// Exercise the same button and keyboard path as the review overlay.
function element(){
 return {classList:{toggle(){}},style:{setProperty(){}},focus(){},setPointerCapture(){},
   setAttribute(k,v){this[k]=v},getAttribute(k){return this[k]},querySelector(){return this},append(){}};
}
const buttons=Array.from({length:5},element),nodes=new Map();
const get=id=>{
 if(!nodes.has(id))nodes.set(id,element());
 return nodes.get(id);
};
get('review').querySelectorAll=q=>q==='[data-camera]'?buttons:[];
const mocks={document:{getElementById:get,createElement:element},requestAnimationFrame:()=>1,cancelAnimationFrame(){}};
const saved=Object.keys(mocks).map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]);
try{
 Object.assign(globalThis,mocks);
 let current;
 const world={camera,draw(r,dt,fp,{angle,zoom,pov,view}){
   assert.equal(fp,pov);
   current={pov,zoom,...angle,falling:!!view.player};
 }};
 const controls=replayControls(()=>{}),pad=get('reviewOrbit');
 const key=code=>controls.key({target:{},code,preventDefault(){}});
 const selected=()=>buttons.findIndex(b=>b['aria-pressed']==='true');
 for(const fp of [false,true])for(const povFall of [0,1]){
   controls.open(fall,world,'Results',{povFall},fp);
   assert.equal(current.pov,fp&&!!povFall);
   assert.equal(selected(),fp&&povFall?4:0);
   assert.equal(buttons[4].hidden,false);
   buttons[4].onclick();key('End');
   assert.ok(current.pov&&current.falling);
   pad.onpointerdown({clientX:0,clientY:0,pointerId:1});
   pad.onpointermove({clientX:70,clientY:-80});pad.onpointerup();
   pad.onwheel({deltaY:-200,preventDefault(){}});
   assert.ok(current.yaw>0&&current.pitch<0&&current.zoom<1);
   assert.equal(selected(),4);
   const end=current;
   key('Home');assert.ok(current.pov&&!current.falling);
   key('End');assert.deepEqual(current,end);
   key('KeyC');assert.equal(selected(),0);assert.ok(!current.pov);
   buttons[3].onclick();key('KeyC');assert.equal(selected(),4);
   assert.deepEqual([current.yaw,current.pitch,current.zoom],[0,0,1]);
   key('Escape');
 }
 const sea={...fall,frames:fall.frames.map(f=>({...f,offshore:true}))};
 controls.open(sea,world,'Pause',{povFall:1},true);
 assert.ok(buttons[4].hidden&&!current.pov);
 buttons[3].onclick();key('KeyC');assert.equal(selected(),0);
 key('Escape');
}finally{
 for(const [key,descriptor] of saved){
   if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];
 }
}
console.log('Coast replay POV, recorded head motion, seeking, controls and High Seas isolation passed.');
