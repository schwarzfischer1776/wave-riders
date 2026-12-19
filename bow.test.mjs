import assert from 'node:assert/strict';
import {Group,PerspectiveCamera,Vector3,Matrix4} from './dist/three.module.js';
import {Ride} from './dist/ride.js';
import {ReplayBuffer,ReplayView} from './dist/replay.js';
import {makeBow} from './dist/bow.js';
import {makePOV} from './dist/pov.js';

const scene=new Group(),draw=makeBow(scene);
const foam=scene.getObjectByName('Bow foam'),spray=scene.getObjectByName('Bow spray');
const pos=foam.geometry.attributes.position,flecks=spray.geometry.attributes.position;
const flat=()=>new Ride(false,()=>{},112,{crowd:0,width:100,amplitudeM:0,roughness:0});
const r=flat(),strength=draw(r);
function off(ride){
 assert.equal(draw(ride),strength);
 assert.deepEqual(strength,[0,0]);assert.ok(!foam.visible&&!spray.visible);
}
function height(){
 let high=0;
 for(let i=0;i<pos.count;i++)high=Math.max(high,pos.getY(i));
 return high;
}

// Ordinary planing leaves a low seam hugging each rail. It should
// neither bridge the board's centre nor rise as high as the old fan.
assert.ok(foam.visible&&spray.visible&&strength[0]>.6&&strength[0]===strength[1]);
const density=spray.geometry.drawRange.count;
assert.ok(density>0);
const half=pos.count/2;
for(const start of [0,half]){
 const side=start?1:-1;
 assert.ok(pos.getZ(start)<-.8&&pos.getZ(start)>-1.225);
 const offset=i=>(pos.getX(start+i)-r.x)*side;
 assert.ok(offset(0)>.17&&offset(0)<.24);
 assert.ok(offset(half-1)>.48&&offset(half-1)<.7);
 for(let i=0;i<half;i++)assert.ok(offset(i)>.15&&offset(i)<.72);
 assert.ok(pos.getZ(start+half-1)>0);
}
const peak=height();
assert.ok(peak>.025&&peak<.055);
draw({...r,speed:15});assert.ok(height()>.018&&height()<peak);
draw({...r,speed:45});assert.ok(height()>peak);
off({...r,speed:0});off({...r,crashAge:0});off(new Ride(true));
off({...r,options:{...r.options,spray:0}});
draw({...r,options:{...r.options,spray:600}});
assert.equal(spray.geometry.drawRange.count,density*6);
assert.equal(spray.geometry.attributes.position,flecks);

// The actual water under the nose controls the effect, independently of
// the wake, grip and three tail fins. A dipping nose can touch first.
{
 const air=flat();
 air.y=air.air=.11;
 assert.ok(air.water.measure(air)>0);
 off(air);
 air.pitch=-.22;
 draw(air);assert.ok(foam.visible);
 // A dry stroke lifts the tip off the water again.
 draw({...air,airKick:1});assert.ok(!foam.visible);
 air.air=air.y=0;air.pitch=.13;
 off(air);
 air.pitch=0;air.surface=(x,s)=>s>.35?-.14:0;
 off(air);
 air.y=-.6;off(air);
}
for(const side of [-1,1]){
 const bank=.45*side;
 draw({...r,bank,roll:-bank,deckHeight:.042});
 assert.ok(strength[side>0?1:0]>.9&&strength[side>0?0:1]<.3);
}
// Rotate the same hull across the course. The foam rotates with it and
// every vertex rides over the local surface, including on a sloped face.
draw(r);
const straight=pos.array.slice();
draw({...r,heading:Math.PI/2,boardAngle:Math.PI/2});
for(let i=0;i<pos.count;i++){
 assert.ok(Math.abs(pos.getX(i)-r.x+straight[3*i+2])<1e-5);
 assert.ok(Math.abs(pos.getZ(i)-(straight[3*i]-r.x))<1e-5);
}
{
 const surface=(x,s)=>.2*(x-r.x)+.08*(s-r.d);
 draw({...r,surface,pitch:Math.atan(.08),roll:Math.atan(.2)});
 assert.ok(strength[0]>.5&&strength[1]>.5);
 for(let i=0;i<pos.count;i++){
   const gap=pos.getY(i)-surface(pos.getX(i),r.d-pos.getZ(i));
   assert.ok(gap>=.0119&&gap<.06);
 }
}

// In POV the real rails are below the frame. The same foam must flank
// the visible nose, then return to world space when changing cameras.
for(const aspect of [16/9,390/844]){
 const camera=new PerspectiveCamera(72,aspect,.065,570),pov=makePOV(camera);
 camera.position.set(-23,1.36,-.4);camera.rotation.set(-.1,.24,.14);
 for(const bend of [0,1]){
   const ride=flat();ride.jumpFlex=bend;
   const nose=pov(ride,true);draw(ride,nose);
   assert.ok(foam.matrix.equals(spray.matrix));
   const visible=[0,0],v=new Vector3();
   for(let i=0;i<pos.count;i++){
     v.fromBufferAttribute(pos,i).applyMatrix4(foam.matrix).project(camera);
     if(Math.abs(v.x)<1&&Math.abs(v.y)<1&&Math.abs(v.z)<1)visible[Number(v.x>0)]++;
   }
   assert.ok(Math.min(...visible)>20);
   draw(ride,pov(ride,false));
   assert.ok(foam.matrix.equals(new Matrix4())&&foam.matrix.equals(spray.matrix));
 }
}

// A replay seek reconstructs both dynamic buffers without stepping the
// ride or borrowing a previous camera's simulation state.
{
 const buffer=new ReplayBuffer(),view=new ReplayView();
 r.goreEnabled=false;
 for(let i=0;i<45;i++){r.tick(1/120,{});buffer.capture(r)}
 draw(r);
 const live=pos.array.slice(),points=flecks.array.slice(0,density*3),flow=foam.material.uniforms.flow.value;
 const clip={frames:buffer.history,impact:{time:r.t,kind:'wave'},contacts:[],start:buffer.history[0].t,end:r.t,goreEnabled:false};
 draw(view.sample(clip,clip.start));
 assert.notEqual(foam.material.uniforms.flow.value,flow);
 assert.ok(points.some((x,i)=>x!==flecks.array[i]));
 draw(view.sample(clip,clip.end));
 assert.equal(foam.material.uniforms.flow.value,flow);
 assert.ok(live.every((x,i)=>x===pos.array[i]));
 assert.ok(points.every((x,i)=>x===flecks.array[i]));
 assert.equal(scene.children.length,2);
}
console.log('Bow waterline, low rail wash, speed, density, dry fins and deterministic replay passed.');
