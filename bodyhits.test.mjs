import assert from 'node:assert/strict';
import {Ride} from './dist/ride.js';
import {surfContact} from './dist/contact.js';

// Keep the opponent on a straight line. The player's deck, airborne
// motion, pose, water pressure and both collision rigs run normally.
function approach(hz,{speed=48,offset=0,gap=3,sink=0,pose={},healthMode=0}={}){
 const dt=1/hz,events=[];
 const r=new Ride(false,e=>events.push(e),112,{crowd:0,hearts:3,width:100,airAngle:90,
   amplitudeM:0,roughness:0,speed:540,immersion:sink?600:100,healthMode});
 assert.equal(r.options.bodyHits,1);
 Object.assign(r,{x:-42,speed,sink,deckHeight:.018-sink,...pose});
 const o={x:r.x+offset,s:gap,skin:3,v:6,yaw:0,deflect:0,id:17};
 r.traffic=[o];r.next=Infinity;r.advanceRider=(o,h)=>{o.s+=o.v*h};
 function until(done){
   for(let i=0;i<hz/2&&!done();i++)r.tick(dt,{});
   assert.ok(done());
 }
 return {r,o,dt,events,until};
}

// Classify a sweep before the ride consumes it. Use a separate run
// for the actual collision response so the two checks are independent.
function firstHit(hz,options){
 const {r,o,dt}=approach(hz,options);
 r.traffic=[];
 for(let i=0;i<hz/2;i++){
   const prev={...r,s:r.d,y:r.y+r.deckHeight,angle:r.boardAngle,poseCrouch:r.poseCrouch};
   const os=o.s;
   r.tick(dt,{});r.advanceRider(o,dt);
   const hit=surfContact(r,o,prev,o.x,os,dt);
   if(hit)return hit;
 }
 assert.fail('Expected a swept contact');
}

for(const hz of [60,110,120,240]){
 // A nose brushing a tail neither hurts nor protects the rider. Keeping
 // the jump button held must not obscure the later foot strike.
 {
   const hit=firstHit(hz);
   assert.ok(hit.glance&&hit.contact.glance&&!hit.board);
   const {r,o,until,events}=approach(hz,{healthMode:1});
   r.beginJump();
   until(()=>r.lastImpact);
   const first=r.lastImpact;
   assert.deepEqual([first.kind,first.playerPart,first.otherPart],['board-board','board nose','board tail']);
   assert.ok(first.glance&&r.charging&&!r.cool&&!o.done&&r.traffic.includes(o));
   assert.deepEqual([r.health,r.lastDamage,r.crashCount,o.deflect],[100,0,0,0]);
   until(()=>r.crashAge>=0);
   assert.equal(r.lastImpact.otherId,first.otherId);
   assert.ok(r.lastImpact.time>first.time&&!r.charging);
   assert.deepEqual([r.lastImpact.kind,r.cutPart,r.health,r.life],['body-board','leg',0,0]);
   assert.deepEqual(events,['graze','impact']);
 }

 // The same side-by-side pass is safe until banking brings the two
 // torsos together. Earlier limb contacts cannot decide the outcome.
 for(const bank of [0,.32]){
   const {r,o,until,events}=approach(hz,{offset:.5,gap:2,pose:{roll:-bank,bank}});
   until(()=>o.done);
   if(bank){
     assert.deepEqual([r.lastImpact.playerPart,r.lastImpact.otherPart],['torso','torso']);
     assert.ok(r.crashAge>=0&&r.life===2);
     assert.deepEqual(events,['graze','impact']);
   }else{
     assert.ok(r.lastImpact.glance&&!r.lostArms&&r.life===3&&r.crashAge<0);
     assert.deepEqual(events,['graze']);
   }
 }

 // A soft arm brush is harmless. Harder contact can cost a shoulder
 // without a wipeout, repeated damage, or a broken jump charge.
 for(const speed of [48,82]){
   const {r,o,until,events}=approach(hz,{speed,offset:.78,gap:2,healthMode:1});
   r.beginJump();
   until(()=>o.done);
   assert.ok(r.crashAge<0&&r.charging&&o.armsChecked);
   if(speed===48){
     assert.deepEqual(events,['pass']);
     assert.ok(!r.lastImpact&&!r.lostArms&&r.health===100);
   }else{
     assert.deepEqual(events,['impact']);
     assert.ok(r.lastImpact.armClash&&r.lastImpact.playerArmLost&&r.lostArms===2);
     assert.equal(r.health,100-r.lastDamage);assert.ok(r.health<100&&r.health>0);
     const health=r.health;
     for(let i=0;i<2*hz;i++)r.tick(1/hz,{up:true});
     assert.ok(!r.armLosses.length&&r.lostArms===2&&r.d>100&&r.health===health);
     assert.ok(r.armWounds[1].length>12&&r.armWounds[1].length<=28&&!r.armWounds[0]);
   }
 }

 // Ride low enough for the opponent's tail to reach a shin or torso.
 for(const [sink,offset,part] of [[.4,0,'leg'],[.88,-.03,'waist']]){
   const {r,until}=approach(hz,{speed:36,sink,offset});
   until(()=>r.crashAge>=0);
   assert.deepEqual([r.lastImpact.kind,r.cutPart,r.life],['body-board',part,0]);
   assert.ok(r.impactG<75&&!r.strikes.length);
 }

 // A dipped tip skims along the other rail as the board levels out.
 // The continuing overlap must not turn into an underside kick.
 {
   const {r,o,until,events}=approach(hz,{offset:.54,gap:2.8,pose:{y:.1,air:.1,airMax:.1,
     airtime:.3,grip:0,pitch:-.22,boardAngle:.24,airYaw:.24}});
   until(()=>o.done);
   assert.deepEqual(events,['graze']);
   assert.deepEqual([r.lastImpact.playerPart,r.lastImpact.otherPart],['board nose','left rail']);
   assert.ok(r.lastImpact.glance&&!r.strikes.length&&r.life===3&&r.crashAge<0);
 }

 // Mid-air twist and tucked knees, landing diagonally on a tail.
 // Classic rules lost the only heart despite no contact above the rail.
 for(const bodyHits of [1,0]){
   const {r,o,until}=approach(hz,{offset:.3,gap:2.28,pose:{y:.32,air:.32,airMax:.8,
     airtime:.45,grip:0,vy:-6,pitch:.1,roll:-.46,bank:.46,boardAngle:.85,
     airYaw:.85,crouch:1,jumpFlex:.6,glide:1}});
   r.life=1;r.options.bodyHits=bodyHits;
   until(()=>o.done);
   const h=r.lastImpact;
   assert.deepEqual([h.kind,h.playerPart,h.otherPart],['board-board','board deck','board tail']);
   assert.equal(!!h.boardKick,!!bodyHits);
   assert.equal(r.life,bodyHits);
   assert.equal(r.crashAge<0,!!bodyHits);
   if(bodyHits){
     until(()=>r.t>.3);
     assert.equal(r.crashCount,0);
     assert.equal(r.lastImpact,h);
   }
 }

 // The underside of a descending rail can kick out the other board
 // without a blade injury or any damage to the attacking rider.
 {
   const landing={offset:.4,gap:2,healthMode:1,pose:{y:.3,air:.3,airMax:.3,airtime:.3,
     grip:0,vy:-10,pitch:.08,roll:.16,bank:-.16}};
   const hit=firstHit(hz,landing);
   assert.ok(hit.board&&hit.boardKick&&hit.contact.boardKick&&!hit.glance);
   assert.equal(hit.contact.kind,'board-board');
   const {r,o,dt,until}=approach(hz,landing);
   until(()=>r.strikes.length);
   const [strike]=r.strikes,{fall}=strike;
   assert.ok(strike.boardKick&&strike.id===o.id&&!r.traffic.includes(o));
   for(let i=0;i<Math.round(hz*.2);i++)r.tick(dt,{});
   assert.ok(fall.board.position.distanceTo(fall.pelvis.position)>1.5);
   assert.ok(!strike.cutPart&&!fall.cuts.length&&r.crashAge<0&&r.health===100);
 }
}

// At high speed both contacts fit into one tick. The harmless deck
// touch must not shorten the sweep and hide the later damaging hit.
{
 const {r,dt,events}=approach(60,{speed:120});
 r.tick(dt,{});
 assert.deepEqual(events,['impact']);
 assert.equal(r.lastImpact.kind,'body-board');assert.equal(r.life,0);
}
console.log('Board grazes, follow-through, torso contact, fatal cuts and underside kicks passed.');
