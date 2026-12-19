import assert from 'node:assert/strict';
import {Ride} from './dist/ride.js';
import {surfContact} from './dist/contact.js';
import {makeSurfer} from './dist/models.js';
import {releaseOtherArm,updateTrafficArms} from './dist/arm.js';

function encounter(hz,offset,speed,shoulderLimit=56){
 const dt=1/hz;
 const r=new Ride(false,()=>{},112,{crowd:0,width:100,amplitudeM:0,roughness:0,
   healthMode:1,speed:540,shoulderLimit});
 r.x=-42;r.speed=speed;
 const o={x:r.x+offset,s:2,skin:1,v:6,yaw:0,deflect:0,id:17};
 r.advanceRider=(o,h)=>{o.s+=o.v*h};
 return {r,o,dt};
}

// Inspect the swept collision independently of the player damage path.
function shoulder(hz,offset,speed,limit){
 const {r,o,dt}=encounter(hz,offset,speed,limit);
 for(let i=0;i<hz/2;i++){
   const prev={...r,s:r.d,y:r.y+r.deckHeight,angle:r.boardAngle,poseCrouch:r.poseCrouch};
   const os=o.s;
   r.tick(dt,{});r.advanceRider(o,dt);
   const hit=surfContact(r,o,prev,o.x,os,dt);
   if(hit?.armClash)return {r,o,hit};
 }
 assert.fail('Expected arm contact');
}

for(const hz of [60,110,120,240])for(const offset of [1.05,-1.15]){
 const side=offset>0?-1:1,bit=side<0?1:2;
 for(const [speed,limit] of [[48,56],[120,200]]){
   const {r,o,hit}=shoulder(hz,offset,speed,limit);
   assert.equal(releaseOtherArm(r,o,hit),null);
   assert.ok(!o.lostArms&&!r.armLosses.length);
 }
 const {r,o,hit}=shoulder(hz,offset,120);
 const dir=hit.impactDir.clone(),peak=releaseOtherArm(r,o,hit);
 assert.ok(peak>r.options.shoulderLimit);
 assert.equal(o.lostArms,bit);
 assert.deepEqual([r.health,r.lostArms,r.crashAge],[100,0,-1]);
 assert.equal(releaseOtherArm(r,o,hit),null);
 assert.equal(r.armLosses.length,1);
 const [drop]=r.armLosses,{fall}=drop;
 assert.deepEqual([drop.npc,drop.id,drop.side,drop.t,drop.s],
   [true,o.id,side,hit.contact.time,hit.contact.other.s]);
 assert.ok(hit.impactDir.equals(dir)&&fall.direction.dot(dir)<-.999);
 assert.deepEqual(fall.bodies.map(b=>b.kind),['Arm','Forearm']);
 assert.ok(fall.bodies.every(b=>b.side===side));
 fall.advance(.8);
 assert.ok(fall.bodies.every(b=>Number.isFinite(b.position.length()+b.velocity.length())));
 const hidden=shoulder(hz,offset,120);
 hidden.r.goreEnabled=false;
 assert.equal(releaseOtherArm(hidden.r,hidden.o,hidden.hit),peak);
 assert.equal(hidden.o.lostArms,bit);assert.equal(hidden.r.armLosses.length,0);
}

// Both riders stay on course after the arm contact. Gore changes
// neither the lost-arm masks nor the player's health or trajectory.
{
 const pass=gore=>{
   const {r,o,dt}=encounter(120,1.05,120);
   r.goreEnabled=gore;r.traffic=[o];
   for(let i=0;i<36;i++)r.tick(dt,{});
   assert.ok(o.lostArms===1&&!o.struck&&r.crashAge<0&&r.life&&r.d>30);
   return [o.s,o.lostArms,r.x,r.d,r.speed,r.health,r.lostArms];
 };
 assert.deepEqual(pass(true),pass(false));
}

// Changing a recycled traffic slot must never remove an arm from all
// other surfers sharing the original geometry, or move the posed mesh.
{
 const a=makeSurfer(1),b=makeSurfer(1),mesh=a.children[0],base=mesh.geometry;
 const show=(mask,gore=true)=>updateTrafficArms(a,{skin:1,lostArms:mask},gore);
 a.position.set(-4,1,7);a.rotation.set(.1,.2,-.3);a.updateMatrixWorld(true);
 const transform=mesh.matrixWorld.clone();
 show(1);const left=mesh.geometry;
 assert.ok(left.attributes.position.count<base.attributes.position.count);
 assert.equal(b.children[0].geometry,base);
 show(2);assert.notEqual(mesh.geometry,left);
 show(3);assert.ok(mesh.geometry.attributes.position.count<left.attributes.position.count);
 show(3,false);assert.equal(mesh.geometry,base);
 show(1);assert.equal(mesh.geometry,left);
 show(0);assert.equal(mesh.geometry,base);
 a.updateMatrixWorld(true);assert.ok(mesh.matrixWorld.equals(transform));
}
console.log('Opponent shoulder loads, continuing ride, detached arms and pooled traffic meshes passed.');
