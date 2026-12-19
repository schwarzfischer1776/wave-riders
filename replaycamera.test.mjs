import assert from 'node:assert/strict';
import {PerspectiveCamera,Vector3} from './dist/three.module.js';
import {Ride} from './dist/ride.js';
import {ReplayBuffer,ReplayView,aimReplay,replayCamera} from './dist/replay.js';
import {replayControls} from './dist/review.js';

const side={angle:{yaw:1.34,pitch:.28},zoom:1};
assert.deepEqual(replayCamera(),side);
assert.deepEqual(replayCamera({replayYaw:77,replayPitch:16,replayZoom:100}),side);
assert.deepEqual(replayCamera({replayYaw:NaN,replayPitch:null,replayZoom:Infinity}),side);
assert.deepEqual(replayCamera({replayYaw:-190,replayPitch:95,replayZoom:500}),
 {angle:{yaw:-Math.PI,pitch:85*Math.PI/180},zoom:.625});
assert.deepEqual(replayCamera({replayYaw:190,replayPitch:-10,replayZoom:0}),
 {angle:{yaw:Math.PI,pitch:-5*Math.PI/180},zoom:100/65});

function record(offshore){
 const buffer=new ReplayBuffer();
 const r=new Ride(offshore,()=>{},112,{crowd:0,amplitudeM:0,roughness:0});
 buffer.capture(r);r.tick(1/120,{});
 r.lastImpact={kind:offshore?'boat':'wave',time:r.t,point:{x:r.x,y:r.y+.6,s:r.d}};
 buffer.capture(r);r.tick(1/120,{});buffer.capture(r);
 return buffer.clip;
}
const coast=record(false),sea=record(true);
const camera=new PerspectiveCamera(60,16/9,.06,500);
{
 const view=new ReplayView(),r=view.sample(coast,coast.impact.time);
 const projectedWidth=replayZoom=>{
   const {angle,zoom}=replayCamera({replayYaw:0,replayPitch:0,replayZoom});
   aimReplay(camera,view,angle,zoom);
   return new Vector3(r.x+1,r.y+.78,0).project(camera).x;
 };
 assert.ok(projectedWidth(65)<projectedWidth(100)&&projectedWidth(100)<projectedWidth(160));
}

// Drive the real replay controls with a paused frame clock. A saved
// angle is read on open, independently of the recorded ride's options.
function element(){
 return {classList:{toggle(){}},style:{setProperty(){}},focus(){},setPointerCapture(){},
   setAttribute(k,v){this[k]=v},getAttribute(k){return this[k]},querySelector(){return this}};
}
const buttons=Array.from({length:4},element),nodes=new Map();
const get=id=>{
 if(!nodes.has(id))nodes.set(id,element());
 return nodes.get(id);
};
get('review').querySelectorAll=q=>q==='[data-camera]'?buttons:[];
const mocks={document:{getElementById:get},requestAnimationFrame:()=>1,cancelAnimationFrame(){}};
const saved=Object.keys(mocks).map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]);
try{
 Object.assign(globalThis,mocks);
 let current;
 const world={camera,draw(r,dt,fp,{angle,zoom,view}){
   current={angle:{...angle},zoom};
   aimReplay(camera,view,angle,zoom);
 }};
 const controls=replayControls(()=>{}),pad=get('reviewOrbit');
 const selected=()=>buttons.findIndex(b=>b['aria-pressed']==='true');
 const prefs=Object.freeze({replayYaw:-90,replayPitch:45,replayZoom:160});
 controls.open(coast,world,'Pause',prefs);
 assert.deepEqual(current,{angle:{yaw:-Math.PI/2,pitch:Math.PI/4},zoom:.625});
 assert.equal(selected(),-1);
 pad.onwheel({deltaY:-100,preventDefault(){}});assert.equal(current.zoom,.625);
 pad.onwheel({deltaY:200,preventDefault(){}});assert.ok(current.zoom>.625);
 controls.key({target:{},code:'KeyC',preventDefault(){}});
 assert.deepEqual(current,side);assert.equal(selected(),0);
 for(const [i,[yaw,pitch]] of [[1.34,.28],[.39,.51],[0,1.52],[-1.42,.25]].entries()){
   buttons[i].onclick();assert.deepEqual(current,{angle:{yaw,pitch},zoom:1});
   assert.equal(selected(),i);
 }
 pad.onpointerdown({clientX:0,clientY:0,pointerId:1});
 pad.onpointermove({clientX:20,clientY:30});pad.onpointerup();
 assert.equal(selected(),-1);assert.ok(current.angle.yaw>-1.42&&current.angle.pitch>.25);
 get('reviewBack').onclick();
 controls.open(coast,world,'Results',prefs);assert.deepEqual(current,replayCamera(prefs));
 get('reviewBack').onclick();
 controls.open(sea,world,'Pause',prefs);assert.deepEqual(current,side);assert.equal(selected(),0);
 pad.onwheel({deltaY:-1500,preventDefault(){}});assert.equal(current.zoom,.64);
 get('reviewBack').onclick();
}finally{
 for(const [key,descriptor] of saved){
   if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];
 }
}
console.log('Replay camera preferences, framing, presets, orbit and High Seas defaults passed.');
