import assert from 'node:assert/strict';
import {Group,Vector3} from './dist/three.module.js';
import {Ride} from './dist/ride.js';
import {surfContact} from './dist/contact.js';
import {maxKickImpulse,trafficMass} from './dist/ragdoll.js';
import {fallInfo,makeBreakaway} from './dist/breakaway.js';
import {makeImpact} from './dist/impact.js';

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,`${x} vs ${y}`);
function kick(side=1,mass=85,gore=true){
 const r=new Ride(false,()=>{},112,{bodyHits:1,crowd:0,width:100,amplitudeM:0,roughness:0,
   mass,shoulderLimit:5,hipLimit:5});
 Object.assign(r,{x:-31,d:70,t:6,y:.08,deckHeight:0,vy:-12,speed:32,airtime:.3,air:.08,goreEnabled:gore});
 const h=1/60,o={x:r.x+side*.31,s:r.d+1.5,id:7,skin:3,v:6,yaw:0};
 const prev={x:r.x,s:r.d-h*r.speed,y:r.y-h*r.vy,angle:0};
 const hit=surfContact(r,o,prev,o.x,o.s-h*o.v,h);
 assert.ok(hit.board&&hit.boardKick&&hit.contact.boardKick&&!hit.cutPart);
 assert.equal(hit.contact.kind,'board-board');
 assert.ok(hit.impactDir.y<0&&hit.impactDir.z<0&&hit.impactDir.x*side>0);
 assert.ok(hit.impulse>0&&hit.impulse<=maxKickImpulse);
 r.strikeRider(o,o.x,o.s-h*o.v,0,h,hit);
 const [strike]=r.strikes,fall=strike.fall;
 assert.ok(strike.boardKick&&fall.boardKick&&!fallInfo(strike).severe);
 near(fall.duration,.075);near(fall.kg,trafficMass);
 return {r,strike,fall};
}

// Remove water resistance after the swept step. Only the 3 kg deck
// gains net momentum. The player receives the reaction over the same
// pulse, including the vertical component while still in the air.
for(const mass of [35,85,200])for(const side of [-1,1]){
 const {r,strike,fall:f}=kick(side,mass);
 f.surface=()=>-100;
 const {board}=f,initial=f.delivered(),age=f.age,v=board.velocity.clone();
 const player=()=>new Vector3(r.speed*Math.sin(r.heading),r.vy,-r.speed*Math.cos(r.heading)).multiplyScalar(mass);
 const body=()=>{
   const p=new Vector3(0,9.81*f.age*f.kg,0);
   for(const b of f.bodies)if(!b.board)p.addScaledVector(b.velocity,b.mass);
   return p;
 };
 const before=player(),carried=body();
 assert.ok(initial>0&&initial<f.impulse);
 for(let i=0;i<24;i++){
   r.t+=1/240;r.advanceStrike(strike);
   const expected=f.direction.clone().multiplyScalar((f.delivered()-initial)*f.kg);
   const change=board.velocity.clone().sub(v);change.y+=9.81*(f.age-age);
   near(change.multiplyScalar(board.mass).distanceTo(expected),0);
   near(body().distanceTo(carried),0);
   near(player().sub(before).add(expected).length(),0);
   assert.ok(board.omega.length()<=14.001);
 }
 near(f.delivered(),strike.impactImpulse);
 assert.ok(board.omega.length()>2);
}

// The splash is a water entry. No blade, body stain, blood fan or
// failed connection is created, even with very low joint thresholds.
for(const side of [-1,1]){
 const {r,strike,fall:f}=kick(side),plain=kick(side,85,false).fall;
 const scene=new Group(),view=makeBreakaway(scene);view.start(strike);
 for(const age of [.12,.3,.75,1,1.95]){
   f.advance(age);plain.advance(age);view.update(r);
   assert.deepEqual(f.cuts,[]);assert.deepEqual(f.events,[]);
   assert.ok(f.joints.every(j=>!j.broken));
   assert.equal(f.group.userData.injury,0);
   assert.equal(scene.getObjectByName('High-G impact').visible,false);
   assert.equal(scene.getObjectByName('Cartoon organs').visible,false);
   for(const [i,b] of f.bodies.entries()){
     near(b.position.distanceTo(plain.bodies[i].position),0);
     assert.ok(b.object.visible&&Number.isFinite(b.omega.length()));
   }
   if(age===.3){
     assert.ok((f.board.position.x-f.chest.position.x)*side>1.2);
     assert.ok(f.board.position.distanceTo(f.pelvis.position)>2);
   }
   if(age===.75)assert.ok(f.head.position.y<.3);
 }
 assert.ok(f.splashes.some(e=>e.board)&&f.splashes.some(e=>!e.board));
 const review=new Group(),fx=makeImpact(review);
 fx.seek({...r,npcHit:true,severe:true},strike.lastImpact,.3);
 assert.equal(review.getObjectByName('High-G impact').visible,false);
}

// Defensively bound oversized input and clear the board-only response
// when the same rig is subsequently used for an ordinary cutting strike.
{
 const {strike,fall:f}=kick();
 f.start({...strike,d:strike.s,impactImpulse:100,impactG:1000});
 f.surface=()=>-100;
 const v=f.board.velocity.clone();f.advance(.14);
 const change=f.board.velocity.clone().sub(v);change.y+=9.81*f.age;
 near(change.length(),24);near(f.delivered(),maxKickImpulse);
 assert.ok(f.board.omega.length()<=14.001);
 f.start({...strike,d:strike.s,boardKick:false,lastImpact:{kind:'board-body'},cutPart:'waist'});
 assert.ok(!f.boardKick&&f.goreEnabled);
 assert.deepEqual(f.cuts.map(j=>j.part),['waist']);
}
console.log('Board kick, recoil, intact tumble and clean water entry passed.');
