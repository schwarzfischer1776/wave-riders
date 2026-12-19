import assert from 'node:assert/strict';
import {Ride} from './dist/ride.js';
import {surfContact} from './dist/contact.js';

// Both passes are straight, over a flat wave. The player is either
// airborne over the other rider's shoulder or depressed into the water
// under load, with a lowered hand just in the path of the other rail.
const player={level:-.65,offset:.72,gap:2},npc={level:1,offset:.7,gap:3};
function setup({level,offset,gap,speed=120,hz=120,bodyHits=1,limit=56,gore=true,health=100,healthMode=1}){
 const r=new Ride(false,()=>{},112,{crowd:0,width:100,healthMode,bodyHits,shoulderLimit:limit,
   immersion:level<0?600:100,amplitudeM:0,roughness:0,speed:540});
 r.x=-42;r.speed=speed;r.goreEnabled=gore;r.health=health;
 if(level>0){r.air=r.airMax=r.y=level;r.airtime=.3;r.grip=0}
 else{r.sink=-level;r.deckHeight-=r.sink}
 const o={x:r.x+offset,s:gap,skin:3,v:6,yaw:0,deflect:0,id:17};
 r.advanceRider=(o,h)=>{o.s+=o.v*h};
 return {r,o,dt:1/hz};
}

function run(options){
 const {r,o,dt}=setup(options),hits=[],debris=[];
 r.traffic=[o];
 for(let i=0;i<.25/dt;i++){
   r.tick(dt,{});
   if(r.lastImpact&&r.lastImpact!==hits.at(-1)){
     hits.push(r.lastImpact);
     debris.push(...r.armLosses.filter(d=>d.contact===r.lastImpact));
   }
   if(r.crashAge>=0||o.struck)break;
 }
 return {r,o,hits,debris};
}

// Check the actual swept parts before either rider's response is applied.
for(const target of [player,npc])for(const bodyHits of [1,0]){
 const {r,o,dt}=setup({...target,bodyHits});
 let hit;
 for(let i=0;i<12&&!hit;i++){
   const prev={...r,s:r.d,y:r.y+r.deckHeight,angle:r.boardAngle,poseCrouch:r.poseCrouch};
   const os=o.s;
   r.tick(dt,{});r.advanceRider(o,dt);
   hit=surfContact(r,o,prev,o.x,os,dt);
 }
 assert.ok(hit?.boardArm&&hit.contact.boardArm&&!hit.armClash);
 assert.deepEqual([hit.kind,hit.armSide,hit.otherArmSide,hit.contact.playerPart,hit.contact.otherPart],
   target===player?['body-board',1,0,'right hand','left rail']:['board-body',0,-1,'right rail','left forearm']);
 assert.ok(hit.impulse>0&&hit.contact.time>0&&hit.contact.otherId===o.id);
}

for(const hz of [60,110,120,240])for(const bodyHits of [1,0])for(const target of [player,npc]){
 const options={...target,hz,bodyHits};
 const self=target===player;
 // A slower touch or a stronger shoulder lets the rail slide past.
 // Several successive deck strips still produce only one contact.
 for(const [speed,limit] of [[48,56],[120,200]]){
   const {r,o,hits,debris}=run({...options,speed,limit});
   assert.ok(hits.length===1&&hits[0].boardArm&&hits[0].glance);
   assert.ok(!o.struck&&!r.lostArms&&!o.lostArms&&!debris.length);
   assert.deepEqual([r.crashAge,r.strikes.length,r.health],[-1,0,100]);
 }
 const result=gore=>{
   const {r,o,hits,debris}=run({...options,gore});
   assert.ok(hits.length===1&&hits[0].boardArm&&!hits[0].glance);
   const [hit]=hits;
   assert.equal(!!hit.playerArmLost,self);
   assert.equal(!!hit.otherArmLost,!self);
   assert.ok((self?hit.shoulderG:hit.otherShoulderG)>r.options.shoulderLimit);
   assert.deepEqual([r.lostArms,o.lostArms||0],self?[2,0]:[0,1]);
   assert.ok(r.crashAge<0&&r.life&&r.d>20&&!o.struck&&!r.strikes.length);
   assert.ok(self?r.health>0&&r.health<100:r.health===100);
   assert.equal(debris.length,+gore);
   if(gore){
     const [drop]=debris;
     assert.equal(!!drop.npc,!self);
     assert.equal(drop.side,self?1:-1);
     assert.deepEqual(drop.fall.bodies.map(b=>b.kind),['Arm','Forearm']);
   }
   return [hit,r.x,r.d,r.speed,r.health,o.x,o.s];
 };
 assert.deepEqual(result(true),result(false));
}

// A shoulder injury alone can't take the last HP or spend a heart.
for(const health of [1,12]){
 const {r}=run({...player,health});
 assert.deepEqual([r.lostArms,r.health,r.life,r.lastDamage,r.crashAge],[2,1,1,health-1,-1]);
}
{
 const {r}=run({...player,healthMode:0});
 assert.equal(r.lostArms,2);
 assert.equal(r.life,r.options.hearts);
}

// A closer line puts the torso behind the arm. Keep testing the same
// rider after both a graze and a release, even in one long sweep.
for(const target of [{level:-.75,offset:.4,gap:3},{level:1,offset:.35,gap:3,speed:130}]){
 const self=target.level<0;
 for(const hz of [60,110,120,240])for(const limit of [56,200]){
   const {r,o,hits}=run({...target,hz,limit});
   assert.equal(hits.length,2);
   const [arm,body]=hits;
   assert.ok(arm.boardArm&&arm.time<body.time&&arm.otherId===body.otherId);
   assert.equal(!!(self?arm.playerArmLost:arm.otherArmLost),limit===56);
   assert.equal(self?body.playerPart:body.otherPart,'torso');
   if(self)assert.ok(r.crashAge===0&&r.cutPart==='waist'&&!r.life);
   else assert.ok(r.crashAge<0&&o.struck&&r.strikes.length===1);
 }
 const {hits}=run({...target,gap:2.1,hz:60});
 assert.equal(hits.length,1);
 assert.equal(self?hits[0].playerPart:hits[0].otherPart,'torso');
 assert.ok(hits[0].time<1/60);
}
console.log('Board-to-arm sweeps, shoulder loads, health floor and torso follow-through passed.');
