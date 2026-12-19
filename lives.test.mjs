import assert from 'node:assert/strict';
import {Ride} from './dist/ride.js';

function coast(options={},events=[]){
 const r=new Ride(false,e=>events.push(e),112,{amplitudeM:0,roughness:0,crowd:0,width:100,...options});
 r.x=-42;r.advanceRider=(o,h)=>{o.s+=o.v*h};
 return r;
}
function advance(r,frames){
 for(let i=0;i<frames;i++)r.tick(1/120,{});
}
function contact(r,speed,offset){
 assert.ok(r.crashAge<0&&!r.cool&&!r.over);
 r.speed=speed;
 r.traffic=[{x:r.x+offset,s:r.d+2,skin:3,v:6,yaw:0,deflect:0}];
 for(let i=0;i<60&&r.crashAge<0&&!r.lostArms;i++)advance(r,1);
}

// A glancing tumble used to respawn a one-heart rider for free.
for(const gore of [true,false])for(const offset of [.78,0]){
 const events=[],r=coast({bodyHits:0},events);
 assert.equal(r.life,1);
 r.goreEnabled=gore;
 contact(r,48,offset);
 assert.equal(r.brush,!!offset);assert.equal(r.crashAge,0);
 assert.equal(r.life,0);assert.equal(r.endDistance,r.d);
 const score=r.points,distance=r.distance;
 r.applySettings({...r.options,hearts:3});
 assert.equal(r.options.hearts,1);assert.equal(r.life,0);
 advance(r,450);
 assert.ok(r.over);assert.equal(r.points,score);assert.equal(r.distance,distance);
 assert.deepEqual(events,['impact','over']);
}

// Each actual fall counts once. Settings saved during recovery and
// later edits cannot change the active run's allowance or refill it.
{
 const events=[],r=coast({hearts:3,bodyHits:0},events);
 for(const left of [2,1,0]){
   contact(r,48,.78);
   assert.ok(r.brush);assert.equal(r.life,left);
   if(left)r.pendingSettings={...r.options,hearts:1,shake:0};
   advance(r,420);
   assert.equal(r.over,left===0);assert.equal(r.life,left);
   assert.equal(r.options.hearts,3);
   if(left){
     assert.equal(r.options.shake,0);
     r.applySettings({...r.options,shake:1});
     assert.equal(r.life,left);
   }
 }
 assert.deepEqual(events,['impact','impact','impact','over']);
}

// Choosing extra hearts during the waiting glide applies immediately.
// Once riding, even before the first fall, a change is for the next run.
{
 const r=coast();
 r.idle(1);r.applySettings({...r.options,hearts:3});
 assert.equal(r.life,3);assert.equal(r.options.hearts,3);
 advance(r,1);
 const next={...r.options,hearts:1};
 r.applySettings(next);
 assert.equal(r.life,3);assert.equal(r.options.hearts,3);
 assert.equal(coast(next).life,1);
}

// An isolated shoulder injury can leave the rider on the board.
// High Seas still has three hearts and loses one per boat collision.
{
 const r=coast({bodyHits:0});contact(r,82,.78);
 assert.ok(r.lostArms&&r.crashAge<0);assert.equal(r.life,1);
 const sea=new Ride(true,()=>{},112,{hearts:1});
 assert.equal(sea.life,3);
 sea.traffic=[{x:sea.x,s:1,v:6,yaw:0}];sea.advanceRider=()=>{};
 advance(sea,1);assert.equal(sea.life,2);assert.ok(!sea.over);
}
console.log('Coast wipeouts, starting hearts, settings and High Seas lives passed.');
