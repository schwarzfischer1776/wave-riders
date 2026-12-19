import assert from 'node:assert/strict';
import {Ride} from './dist/ride.js';

// Straight passes isolate a hand on the other rider's hip or thigh.
// Raising or sinking the player brings a single arm into the rail.
const ownBody={offset:-.75,yaw:.4,speed:38},otherBody={offset:.8,yaw:-.25,level:.15};
const ownBoard={offset:.72,gap:2,level:-.65},otherBoard={offset:.7,level:1};
const arms={offset:1.05,gap:2,skin:1},follow={offset:.5,yaw:.4,level:.25,speed:38};
function run({offset,yaw=0,level=0,gap=3,skin=3,speed=48,hz=120,bodyHits=1,
              tearOnContact,health=100,gore=true,shoulderLimit=200}){
 const r=new Ride(false,()=>{},112,{crowd:0,width:100,healthMode:1,bodyHits,tearOnContact,
   shoulderLimit,immersion:level<0?600:100,amplitudeM:0,roughness:0,speed:540});
 r.x=-42;r.speed=speed;r.goreEnabled=gore;r.health=health;
 if(level>0){r.air=r.airMax=r.y=level;r.airtime=.3;r.grip=0}
 if(level<0){r.sink=-level;r.deckHeight-=r.sink}
 const o={x:r.x+offset,s:gap,skin,v:6,yaw,deflect:0,id:17};
 r.advanceRider=(o,h)=>{o.s+=o.v*h};
 r.traffic=[o];
 const hits=[],drops=[];
 for(let i=0;i<.3*hz;i++){
   r.tick(1/hz,{});
   if(r.lastImpact&&r.lastImpact!==hits.at(-1))hits.push(r.lastImpact);
   for(const drop of r.armLosses)if(!drops.includes(drop))drops.push(drop);
   if(r.crashAge>=0||o.struck)break;
 }
 return {r,o,hits,drops};
}

// Raise the shoulder limit well above these contact loads. With the
// option off, the hands pass harmlessly and the rails only graze.
const cases=[
 [ownBody,  'bodyArm', 'left hand','hips',1,0],
 [otherBody,'bodyArm', 'right thigh','left hand',0,1],
 [ownBoard, 'boardArm','right hand','left rail',2,0],
 [otherBoard,'boardArm','right rail','left forearm',0,1]
];
for(const hz of [60,110,120,240])for(const [line,type,playerPart,otherPart,own,other] of cases){
 const baseline=run({...line,hz});
 assert.equal(baseline.r.options.tearOnContact,0);
 assert.ok(!baseline.r.lostArms&&!baseline.o.lostArms&&!baseline.drops.length);
 assert.deepEqual([baseline.r.health,baseline.r.crashAge,baseline.r.strikes.length],[100,-1,0]);
 if(type==='boardArm'){
   assert.equal(baseline.hits.length,1);
   assert.ok(baseline.hits[0].boardArm&&baseline.hits[0].glance);
 }else{
   assert.equal(baseline.hits.length,0);
   const classic=run({...line,hz,bodyHits:0,tearOnContact:0});
   assert.ok(classic.r.crashAge===0&&!classic.drops.length);
 }

 for(const bodyHits of [1,0]){
   const pass=gore=>{
     const {r,o,hits,drops}=run({...line,hz,bodyHits,gore,tearOnContact:1,health:1});
     assert.equal(hits.length,1,`${playerPart} / ${otherPart}, ${hz} Hz, bodyHits=${bodyHits}`);
     const [hit]=hits;
     assert.ok(hit[type]&&!hit.armClash&&!hit.glance);
     assert.deepEqual([hit.playerPart,hit.otherPart,hit.otherId],[playerPart,otherPart,o.id]);
     assert.ok(hit.time>0&&hit.time<.12&&hit.fraction>=0&&hit.fraction<=1);
     assert.equal(!!hit.playerArmLost,!!own);
     assert.equal(!!hit.otherArmLost,!!other);
     assert.ok((own?hit.shoulderG:hit.otherShoulderG)<r.options.shoulderLimit);
     assert.deepEqual([r.lostArms,o.lostArms||0],[own,other]);
     assert.deepEqual([r.life,r.health,r.crashAge,r.strikes.length],[1,1,-1,0]);
     assert.ok(r.d>10&&!o.struck);
     assert.equal(drops.length,+gore);
     if(gore){
       const [drop]=drops;
       assert.equal(drop.contact,hit);
       assert.equal(!!drop.npc,!!other);
       assert.equal(drop.side,own===2?1:-1);
       assert.deepEqual(drop.fall.bodies.map(b=>b.kind),['Arm','Forearm']);
     }
     return [hit,r.d,r.x,r.speed,o.x,o.s];
   };
   assert.deepEqual(pass(true),pass(false));
 }
}

// Arm-to-arm brushes still use the shoulder solver for both riders.
for(const hz of [60,120,240])for(const speed of [48,120]){
 const clash=tearOnContact=>{
   const {r,o,hits,drops}=run({...arms,hz,speed,shoulderLimit:56,tearOnContact});
   assert.ok(o.armsChecked&&r.crashAge<0&&!o.struck);
   if(speed===48)assert.ok(!r.lostArms&&!o.lostArms&&!drops.length);
   else assert.ok(hits[0]?.armClash&&r.lostArms&&o.lostArms);
   return [r.health,r.lostArms,o.lostArms,drops.length,hits];
 };
 assert.deepEqual(clash(0),clash(1));
}

// Losing the opponent's hand cannot shield either torso moments later.
for(const hz of [60,110,120,240]){
 const {r,o,hits}=run({...follow,hz,tearOnContact:1});
 assert.equal(hits.length,2);
 const [hand,torso]=hits;
 assert.ok(hand.bodyArm&&hand.otherArmLost&&!hand.playerArmLost);
 assert.deepEqual([hand.playerPart,hand.otherPart],['right shin','left hand']);
 assert.ok(hand.time<torso.time&&hand.otherId===torso.otherId);
 assert.deepEqual([torso.playerPart,torso.otherPart],['torso','torso']);
 assert.ok(o.lostArms===1&&r.crashAge===0);
}
// With a slightly different crossing angle the other arm can also meet
// the opposing rider before the chests meet. Resolve each shoulder once.
{
 const {hits,drops}=run({...follow,yaw:.25,tearOnContact:1});
 assert.equal(hits.length,3);
 assert.ok(hits[0].bodyArm&&hits[0].otherArmLost);
 assert.ok(hits[1].bodyArm&&hits[1].playerArmLost);
 assert.equal(hits[2].playerPart,'torso');
 assert.deepEqual(drops.map(d=>d.contact),hits.slice(0,2));
}
console.log('Opt-in arm release, body and rail contacts, shoulder thresholds and torso follow-through passed.');
