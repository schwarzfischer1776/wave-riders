import assert from 'node:assert/strict';
import {Ride} from './dist/ride.js';

const dt=1/120;
function advance(r,frames){
 for(let i=0;i<frames;i++)r.tick(dt,{});
}
function coast(options={},events=[]){
 const r=new Ride(false,e=>events.push(e),112,{healthMode:1,hearts:3,width:100,speed:540,
   crowd:0,roughness:0,amplitudeM:0,...options});
 r.x=-42;r.advanceRider=(o,h)=>{o.s+=o.v*h};
 return r;
}
function contact(r,speed,offset=0,gap=2){
 assert.ok(r.crashAge<0&&!r.cool&&!r.over);
 r.speed=speed;
 r.traffic=[{x:r.x+offset,s:r.d+gap,skin:3,v:6,yaw:0,deflect:0}];
 for(let i=0;i<120&&r.crashAge<0&&!r.lostArms&&!r.strikes.length;i++)advance(r,1);
 return r;
}

// Use the measured contact, including the board's normal velocity.
// Even a very fast deck clash is different from a lethal body hit.
{
 const glance=contact(coast({bodyHits:0}),48,.78);
 assert.ok(glance.brush&&glance.crashAge===0);
 assert.ok(glance.lastDamage>=4&&glance.lastDamage<=18);
 let damage=glance.lastDamage;
 for(const speed of [22,48,82,120]){
   const r=contact(coast({bodyHits:0}),speed);
   assert.equal(r.lastImpact.kind,'board-board');
   assert.ok(r.lastDamage>damage&&r.lastDamage<=95);
   assert.equal(r.health,100-r.lastDamage);assert.equal(r.life,1);
   if(speed===120)assert.ok(r.impactG>=75);
   damage=r.lastDamage;
 }
}

for(const gore of [true,false]){
 // A shoulder can fail without a fall. The last few points must still
 // end the run, with only one impact and the exact amount actually lost.
 const arm=coast({bodyHits:0});arm.goreEnabled=gore;
 contact(arm,82,.78);
 assert.ok(arm.lostArms&&arm.crashAge<0&&arm.life===1);
 assert.ok(arm.lastDamage>=25&&arm.lastDamage<=50);
 assert.equal(arm.health,100-arm.lastDamage);
 const events=[],r=coast({bodyHits:0},events);r.goreEnabled=gore;
 contact(r,82);
 const hp=r.health;
 assert.ok(hp>0&&hp<25);
 r.pendingSettings={...r.options,shake:0,healthMode:0,hearts:1};
 advance(r,450);
 assert.equal(r.options.shake,0);assert.equal(r.options.healthMode,1);
 assert.equal(r.health,hp);assert.equal(r.life,1);
 contact(r,82,.78);
 assert.ok(r.lostArms&&r.crashAge===0);
 assert.deepEqual([r.lastDamage,r.health,r.life],[hp,0,0]);
 advance(r,450);
 assert.ok(r.over);assert.deepEqual(events,['impact','impact','over']);

 // Cutting edges remain fatal at a low measured load. The visual
 // preference never changes injury severity or recovery eligibility.
 for(const [sink,part] of [[.4,'leg'],[.85,'waist']]){
   const low=coast({immersion:600});low.goreEnabled=gore;
   low.sink=sink;low.deckHeight=.018-sink;
   contact(low,36,0,3);
   assert.ok(low.impactG<75&&low.cutPart===part);
   assert.deepEqual([low.lastDamage,low.health,low.life],[100,0,0]);
 }
}

// Isolate the exact threshold and the head from board orientation.
for(const [g,part,lethal] of [[74,null,false],[75,null,true],[8,'neck',true]]){
 const r=coast();
 r.startFall({kind:part?'body-board':'body-body',cutPart:part,g,impulse:3,speed:30,side:1,
   impactPoint:{x:0,y:.6,z:0},impactDir:{x:0,y:0,z:1},brush:false});
 assert.equal(r.health===0,lethal);assert.equal(r.life,Number(!lethal));
}

// An outgoing strike and subsequent recoil do not injure the player.
{
 const r=coast();r.jump();contact(r,36,0,28);
 assert.ok(r.strikes.length);advance(r,24);
 assert.deepEqual([r.health,r.lastDamage,r.life],[100,0,1]);
}

// A second surfer hit by the falling rider does not add another
// injury. The next independent wipeout can exhaust the remainder.
{
 const r=coast({bodyHits:0}),solo=contact(coast({bodyHits:0}),36);
 r.speed=36;
 r.traffic=[2,4].map((s,id)=>({x:r.x,s,id,skin:3,v:6,yaw:0,deflect:0}));
 advance(r,120);
 assert.ok(r.fallContacts.length===1&&r.strikes[0].secondary);
 assert.deepEqual([r.health,r.lastDamage],[solo.health,solo.lastDamage]);
 advance(r,300);
 contact(r,82);
 assert.deepEqual([r.life,r.health,r.lastDamage],[0,0,solo.health]);
 advance(r,420);assert.ok(r.over);
}

// Losing the barrel costs health once, without refilling on recovery.
{
 const r=new Ride(false,()=>{},112,{healthMode:1,crowd:0});
 Object.assign(r,{d:100,speed:23,surface:()=>0,y:0});
 for(let i=0;i<360&&r.crashAge<0;i++){
   r.x=r.fastLine();r.tick(dt,{down:true});
 }
 assert.ok(r.swallowed&&r.lastDamage>=20&&r.lastDamage<=40);
 const hp=100-r.lastDamage;
 advance(r,240);
 assert.ok(r.crashAge<0&&r.life===1);assert.equal(r.health,hp);
}

// The waiting glide can change modes. Once launched, both modes stay
// locked, including a health setting passed to the High Seas course.
{
 const r=coast({healthMode:0});r.idle(1);
 assert.equal(r.life,3);
 r.applySettings({...r.options,healthMode:1});
 assert.deepEqual([r.life,r.health,r.lastDamage],[1,100,0]);
 r.applySettings({...r.options,healthMode:0});assert.equal(r.life,3);
 advance(r,1);r.applySettings({...r.options,healthMode:1});
 assert.equal(r.options.healthMode,0);assert.equal(r.life,3);
 assert.equal(new Ride().options.healthMode,0);
 const sea=new Ride(true,()=>{},112,{healthMode:1});
 assert.equal(sea.options.healthMode,0);assert.equal(sea.life,3);
}
console.log('Coast health, damage severity, injury, recovery and mode locking passed.');
