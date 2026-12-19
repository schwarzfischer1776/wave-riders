import assert from 'node:assert/strict';
import {Ride} from './dist/ride.js';
import {ReplayBuffer,ReplayView,replayEvents} from './dist/replay.js';
import {activeStrike,impactRate,aimFollow,advanceShot,shotStrength,shotDuration} from './dist/follow.js';
import {makeImpact} from './dist/impact.js';
import {Euler,Group,PerspectiveCamera,Vector3} from './dist/three.module.js';

const dt=1/120;
const view=new ReplayView();
function tick(r,buffer,keys={},step=dt){
 r.tick(step,keys);
 buffer.capture(r);
}
// A level stretch with one slower rider. Both boards and both bodies
// still use the game's swept contacts and the normal fall solver.
function coast(sink=0,options={}){
 const r=new Ride(false,()=>{},112,{crowd:0,hearts:3,width:100,amplitudeM:0,roughness:0,immersion:sink?600:100,...options});
 r.x=-42;r.speed=36;r.sink=sink;r.deckHeight=.018-sink;
 return r;
}
function approach(r,buffer,gap,id=17,offset=0){
 r.traffic=[{x:r.x+offset,s:r.d+gap,skin:3,v:6,yaw:0,deflect:0,id}];
 r.next=Infinity;
 r.advanceRider=(o,h)=>{o.s+=o.v*h};
 const previous=buffer.clip;
 buffer.capture(r);
 for(let i=0;i<180&&previous===buffer.clip;i++)tick(r,buffer);
 assert.notEqual(buffer.clip,previous);
 const {clip}=buffer,hit=clip.impact;
 assert.equal(hit.otherId,id);
 assert.ok(hit.time>=clip.start&&hit.time<=clip.end);
 assert.ok(Object.values(hit.point).every(Number.isFinite));
 const at=view.sample(clip,hit.time);
 assert.deepEqual(view.target,hit.other);
 assert.equal(at.traffic.filter(o=>o.id===id).length,1);
 assert.equal(view.group.children.length,0);
 return clip;
}
// Copy values out of the reusable playback view before seeking again.
function pose(clip,t){
 const r=view.sample(clip,t);
 return [r.t,r.d,r.x,r.y,r.surface(r.x,r.d,r.t),r.crashAge,r.lostArms,
   view.target?.x,view.target?.s,...view.group.children.flatMap(group=>
     [group.position.z,...group.children.flatMap(b=>[...b.position,...b.quaternion])])];
}
function liveState(r,fall){
 return [r.t,r.points,r.distance,r.speed,r.life,r.x,r.y,r.crashAge,fall.age,
   ...fall.bodies.flatMap(b=>[...b.position,...b.q,...b.velocity])];
}

// Keep the harmless nose/tail touch available for inspection when a
// foot meets the same tail afterwards, even within a single long tick.
for(const [speed,hz] of [[36,120],[120,60]]){
 const r=coast(0,{speed:540}),buffer=new ReplayBuffer();
 r.speed=speed;r.next=Infinity;
 r.traffic=[{x:r.x,s:3,skin:3,v:6,yaw:0,deflect:0,id:17}];
 r.advanceRider=(o,h)=>{o.s+=o.v*h};
 buffer.capture(r);
 for(let i=0;i<20&&r.crashAge<0;i++)tick(r,buffer,{},1/hz);
 const {clip}=buffer,{impact}=clip,{graze}=impact;
 assert.ok(clip.fatal&&graze.glance&&graze.time<impact.time);
 assert.deepEqual(replayEvents(clip).slice(0,2),[graze,impact]);
 assert.deepEqual([graze.playerPart,graze.otherPart],['board nose','board tail']);
 assert.equal(impact.kind,'body-board');
 for(const mark of [impact,graze,impact]){
   const at=view.sample(clip,mark.time);
   assert.equal(view.target,mark.other);
   assert.equal(at.traffic.length,1);assert.equal(view.group.children.length,0);
 }
}

// Start each frame at the regular chase (or helmet) pose, as World.draw
// does. Project the whole board, rider and struck torso through the shot.
function checkShot(r,hit){
 const age=r.t-hit.t,falling=hit.secondary,other=hit.fall.chest.position.clone();
 other.z+=r.d-hit.fall.origin;
 const body=falling?r.fall.focus.clone():new Vector3(r.x,r.y+r.deckHeight+.78,0);
 const player=[body];
 if(falling){
   body.z+=r.d-r.fall.origin;
   player.push(r.fall.head.position.clone().add(new Vector3(0,0,r.d-r.fall.origin)));
 }else{
   const rotation=new Euler(r.pitch,-r.boardAngle,r.roll,'YXZ');
   const deck=new Vector3(r.x,r.y+r.deckHeight,0);
   for(const p of [new Vector3(0,.19,-1.225),new Vector3(0,.12,1.225),new Vector3(0,1.7,0)])
     player.push(p.applyEuler(rotation).add(deck));
 }
 for(const aspect of [16/9,.46])for(const fp of falling?[false]:[false,true]){
   const pull=falling?Math.min(1,r.crashAge*4.4):0;
   const back=(5.25+1.35*pull+.57*r.glide)*(aspect<.86?1.27:1);
   const turn=falling?0:r.heading*(aspect<.86?.53:.34);
   const fov=(fp?72:60)+Math.max(0,Math.min(1,(r.speed-18)/31))*7+(aspect<.8?10:0);
   const camera=new PerspectiveCamera(fov,aspect,.065,570);
   const y=falling?Math.max(r.y+.1,r.fall.focus.y+.08):r.y;
   const height=falling?2.1+.31*pull:2.51-.22*r.glide;
   camera.position.set(r.x-back*Math.sin(turn),y+height,back*Math.cos(turn));
   camera.rotation.set(falling?-Math.atan(height/back):-.21,-turn-.12*r.heading*Math.min(1,aspect),-.07*r.bank,'YXZ');
   if(fp)camera.position.set(r.x,r.y+1.42,.02);
   const base=camera.clone();
   aimFollow(camera,r,hit,fp);camera.updateMatrixWorld();
   assert.ok(camera.fov>=fov&&camera.fov<=fov+5);
   if(!fp){
     assert.ok(camera.position.distanceTo(base.position)<3.4);
     assert.ok(camera.quaternion.angleTo(base.quaternion)<.48);
     if(!activeStrike(r)){
       assert.ok(camera.position.equals(base.position)&&camera.quaternion.equals(base.quaternion));
       assert.equal(camera.fov,fov);
     }
   }
   const inside=(point,margin)=>{
     const p=point.clone().project(camera);
     assert.ok(Math.max(Math.abs(p.x),Math.abs(p.y))<margin&&Math.abs(p.z)<1);
   };
   for(const p of player)inside(p,.8);
   // Follow until the other surfer falls several board lengths behind.
   if(age<.49&&other.distanceTo(body)<6)inside(other,.92);
   if(age>.15&&age<.4&&other.distanceTo(body)<4){
     assert.ok(camera.fov>fov+1);
     const middle=body.clone().project(camera).lerp(other.clone().project(camera),.5);
     assert.ok(Math.max(Math.abs(middle.x),Math.abs(middle.y))<.2);
   }
 }
}

// Keep a rolling lead-in at high tick rates. The saved clip must outlive
// those frames in the rolling history, even after the next respawn.
{
 const r=coast(0,{bodyHits:0}),buffer=new ReplayBuffer();
 for(let i=0;i<5*240;i++)tick(r,buffer,{},1/240);
 assert.ok(!buffer.clip&&buffer.history.length<=701);
 const clip=approach(r,buffer,3);
 const hit=clip.impact;
 assert.deepEqual([hit.kind,hit.playerPart,hit.otherPart],['board-board','board nose','board tail']);
 assert.ok(hit.time-clip.start>3.47&&hit.time-clip.start<=3.5);
 for(let i=0;i<6*120;i++)tick(r,buffer);
 assert.ok(clip.end-hit.time>=1.65&&clip.end-hit.time<1.67);
 assert.ok(buffer.history[0].t>clip.end&&r.t-buffer.history[0].t<=3.5);
 assert.equal(clip.frames[0].t,clip.start);
 assert.equal(clip.frames.at(-1).t,clip.end);
 assert.ok(clip.frames.length<=1033&&clip.frames.every((a,i)=>!i||a.t>clip.frames[i-1].t));
 const t=hit.time+.125,falling=pose(clip,t);
 assert.equal(view.group.children.length,1);
 assert.equal(view.sample(clip,clip.end+10).t,clip.end);
 assert.equal(view.group.children.length,0);
 assert.equal(view.sample(clip,clip.start-10).t,clip.start);
 assert.deepEqual(pose(clip,t),falling);
 const second=approach(r,buffer,3,18);
 assert.ok(second.start>clip.end);
 assert.deepEqual(pose(clip,t),falling);
 buffer.clear();
 assert.equal(buffer.clip,null);assert.equal(buffer.history.length,0);
}

// A jumping board takes the opponent out of traffic. Follow that exact
// rider through the contact and the subsequent independent body motion.
{
 const r=coast(),buffer=new ReplayBuffer();
 r.jump();
 const clip=approach(r,buffer,28),hit=clip.impact;
 assert.deepEqual([hit.kind,hit.playerPart,hit.otherPart],['board-body','board nose','torso']);
 assert.equal(r.traffic.length,0);
 const {fall}=r.strikes[0];
 for(let i=0;i<12;i++)tick(r,buffer);
 const time=r.t,original=liveState(r,fall),after=pose(clip,time);
 assert.equal(activeStrike(r),r.strikes[0]);
 assert.equal(impactRate(r,true,true),impactRate(r,true,false));
 assert.equal(impactRate(r,true,false),r.options.hitSpeed/100);
 assert.equal(impactRate(r,false,false),1);
 checkShot(r,r.strikes[0]);
 assert.equal(view.target.x,fall.focus.x);
 assert.equal(view.target.s,fall.origin-fall.focus.z);
 assert.equal(view.group.children.length,1);
 assert.notEqual(view.group.children[0],fall.group);
 assert.ok(view.group.children[0].children[1].position.distanceTo(fall.chest.position)<1e-5);
 assert.equal(view.sample(clip,hit.time-.05).traffic.length,1);
 assert.equal(view.group.children.length,0);
 assert.deepEqual(pose(clip,time),after);
 assert.deepEqual(liveState(r,fall),original);
 // Switching effects off on an existing clip joins the displayed body
 // without overwriting the recorded poses or the current simulation.
 view.sample({...clip,goreEnabled:false},time);
 const clean=clip.frames.at(-1).bodies[0].model;
 for(const {from,to,a,b} of clean.joints){
   const start=a.clone().applyQuaternion(from.quaternion).add(from.position);
   const end=b.clone().applyQuaternion(to.quaternion).add(to.position);
   assert.ok(start.distanceTo(end)<1e-6);
 }
 assert.deepEqual(pose(clip,time),after);
 assert.deepEqual(liveState(r,fall),original);
 for(let i=0;i<245;i++)tick(r,buffer);
 assert.equal(r.strikes.length,0);
 assert.equal(activeStrike(r),undefined);assert.equal(impactRate(r,true,true),1);
 assert.deepEqual(pose(clip,time),after);
 const landing=clip.frames.findIndex(a=>a.sinceLanding===0);
 assert.ok(landing>0);
 const mid=(clip.frames[landing-1].t+clip.frames[landing].t)/2;
 assert.ok(!Number.isNaN(view.sample(clip,mid).sinceLanding));

 // Scrubbing back over contact clears the spray and returns the same
 // droplets and surface geometry the next time we visit a frame.
 const scene=new Group(),fx=makeImpact(scene);
 const drops=scene.getObjectByName('Impact droplets'),water=scene.getObjectByName('Water blooms');
 function seek(age,goreEnabled=true){
   const sample=view.sample(clip,hit.time+age);
   fx.seek({...sample,npcHit:true,goreEnabled},hit,age);
   const g=water.geometry,indices=g.index.array.subarray(0,g.drawRange.count);
   const visible=indices.length?Math.max(...indices)+1:0;
   return [drops.count,visible,...drops.instanceMatrix.array.subarray(0,drops.count*16),
     ...g.attributes.position.array.subarray(0,visible*3)];
 }
 const burst=seek(.12);
 assert.ok(burst[0]>0&&burst[1]>0&&burst.every(Number.isFinite));
 assert.equal(seek(1.3)[0],0);
 assert.deepEqual(seek(0).slice(0,2),[0,0]);
 assert.deepEqual(seek(-.01).slice(0,2),[0,0]);
 assert.deepEqual(seek(.12),burst);
 assert.deepEqual(seek(.12,false).slice(0,2),[0,0]);
}

// Exercise the approach, full follow and return at both normal and
// high speed. At 80 m/s the target soon goes behind the chase lens.
for(const speed of [36,80]){
 const r=coast(),buffer=new ReplayBuffer();
 r.speed=speed;r.jump();
 approach(r,buffer,speed===36?28:68);
 const [hit]=r.strikes;
 for(let i=0;i<=Math.ceil(120*shotDuration(r.options));i++){
   checkShot(r,hit);
   r.tick(dt,{});
 }
 assert.equal(activeStrike(r),undefined);
}

// A low approach reverses the roles. Later live animation and water
// changes must never move the recorded bodies or change the old surface.
{
 const r=coast(.4),buffer=new ReplayBuffer(),clip=approach(r,buffer,3),hit=clip.impact;
 assert.deepEqual([hit.kind,hit.playerPart,hit.otherPart],['body-board','right shin','board tail']);
 for(let i=0;i<450&&!r.over;i++)tick(r,buffer);
 assert.ok(r.over&&!r.life);
 const t=hit.time+.241,original=pose(clip,t),score=r.points;
 r.advanceCrash(.05);
 r.applySettings({...r.options,amplitudeM:6,roughness:200});
 const live=liveState(r,r.fall);
 assert.deepEqual(pose(clip,t),original);
 assert.equal(view.ride.options.amplitudeM,0);
 assert.equal(r.points,score);
 assert.deepEqual(liveState(r,r.fall),live);
}

// The two riders remain upright after this glancing contact. Only the
// detached arm should appear in the replay's independent body group.
{
 const r=coast(0,{bodyHits:0}),buffer=new ReplayBuffer();
 r.speed=82;
 const clip=approach(r,buffer,2,17,.78),hit=clip.impact;
 assert.deepEqual([hit.kind,hit.playerPart,hit.otherPart],['body-body','right hand','left upper arm']);
 for(let i=0;i<12;i++)tick(r,buffer);
 assert.equal(view.sample(clip,hit.time+.05).lostArms,2);
 assert.equal(view.group.children[0].children.length,2);
 assert.equal(view.sample({...clip,goreEnabled:false},hit.time+.05).lostArms,0);
 assert.equal(view.group.children.length,0);
 assert.equal(view.sample(clip,hit.time).lostArms,0);
 assert.equal(view.group.children.length,0);
}

// A fatal boat hit ends at the hull contact, with no Coast ragdoll.
{
 const r=new Ride(true),buffer=new ReplayBuffer();
 r.life=1;
 const clip=approach(r,buffer,7),hit=clip.impact;
 assert.deepEqual([hit.kind,hit.playerPart,hit.otherPart],['boat','hull','boat hull']);
 assert.ok(r.over&&clip.end===hit.time);
 const n=clip.frames.length;
 for(let i=0;i<12;i++)tick(r,buffer);
 assert.equal(clip.frames.length,n);
 assert.equal(view.sample(clip,clip.end).surface(r.x,r.d,r.t),r.surface(r.x,r.d,r.t));
}

// Stay in the barrel while braking. The break edits the wave coefficients
// in place, and the clip has no second rider to target.
{
 const r=new Ride(false,()=>{},112,{crowd:0}),buffer=new ReplayBuffer();
 r.d=100;r.x=r.fastLine();r.y=r.surface(r.x,r.d,r.t);r.speed=23;
 const initial=r.coast.bands.slice();
 buffer.capture(r);
 for(let i=0;i<800&&!r.over;i++){
   if(r.crashAge<0)r.x=r.fastLine();
   tick(r,buffer,{down:true});
 }
 assert.ok(r.over&&r.swallowed);
 const {clip}=buffer,hit=clip.impact;
 assert.deepEqual([hit.kind,hit.otherPart],['wave','breaking wave']);
 assert.deepEqual(view.sample(clip,clip.start).coast.bands,initial);
 assert.notDeepEqual(view.sample(clip,hit.time).coast.bands,initial);
 assert.equal(view.target,undefined);
 assert.ok(view.sample(clip,hit.time+.1).crashAge>0);
 assert.equal(view.group.children.length,1);
}
// A secondary contact remains part of the same fatal clip. At its pin
// the second rider is still standing. A later frame shows both falls.
{
 const r=coast(),buffer=new ReplayBuffer();
 Object.assign(r,{x:-42,d:100,t:5,next:Infinity,y:0,speed:36,life:0,surface:()=>0,
   deckHeight:.018,sink:0,traffic:[{id:2,x:-42,s:104,yaw:0,skin:3,v:6}]});
 r.advanceRider=(o,h)=>{o.s+=o.v*h};
 const first={kind:'body-board',time:5,point:{x:-42,y:.6,s:100},otherId:1,g:12};
 r.startFall({speed:30,side:1,g:12,impulse:3,normalX:0,normalS:1,
   impactPoint:{x:0,y:.6,z:0},impactDir:{x:0,y:0,z:1},brush:false,contact:first,cutPart:'leg',cutSide:1});
 buffer.capture(r);
 for(let i=0;i<60;i++)tick(r,buffer);
 const second=r.fallContacts[0];
 assert.ok(second&&second.secondary);assert.equal(activeStrike(r),r.strikes[0]);
 assert.ok(impactRate(r,true,false)<1&&impactRate(r,false,true)===1);
 for(let i=0;i<400&&!r.over;i++){
   if(activeStrike(r))checkShot(r,activeStrike(r));
   tick(r,buffer);
 }
 for(let i=0;i<150;i++){r.advanceCrash(.03);buffer.capture(r)}
 const clip=buffer.clip;
 assert.equal(clip.impact,first);assert.ok(replayEvents(clip).includes(second));
 assert.ok(clip.end-first.time>=3.5&&clip.end-first.time<3.54);
 assert.deepEqual(view.sample(clip,second.time).traffic.find(o=>o.id===2),second.other);
 view.sample(clip,second.time+.045);assert.equal(view.group.children.length,2);
 view.sample(clip,second.time-.025);assert.equal(view.group.children.length,1);
}
// A stationary victim keeps distance from ending the shot early. The
// timer must count wall time once regardless of simulation substeps.
function stationary(seconds){
 const r=coast(),position=new Vector3(r.x,r.y+.68,1.8);
 r.options.hitSlow=seconds;
 const hit={t:r.t,lastImpact:r.lastImpact,fall:{focus:position,chest:{position},origin:r.d}};
 r.strikes=[hit];return {r,hit,position};
}
for(const hz of [30,60,120])for(const duration of [0,.2,.8,2])for(const follow of [false,true]){
 const {r,hit}=stationary(duration);
 let lastSlow=0,lastCamera=0,sawFullSpeed=false;
 for(let i=1;i<=hz*2.1;i++){
   const rate=advanceShot(r,1/hz,follow,true,false);
   r.t+=rate/hz;
   if(rate<1){
     assert.ok(!sawFullSpeed&&activeStrike(r)===hit);
     lastSlow=i/hz;
   }else sawFullSpeed=true;
   if(activeStrike(r)){
     assert.ok(shotStrength(r,hit)>0);
     lastCamera=i/hz;
   }else assert.equal(rate,1);
 }
 assert.ok(lastSlow<=duration&&lastSlow>=duration*.88-1/hz);
 assert.ok(lastCamera>=Math.max(.5,duration)-1.01/hz&&lastSlow<=lastCamera);
}
// Chase only doesn't slow down the helmet view. Turning off both
// options, returning to the board or losing a target ends the slowdown.
for(const [follow,wide,fp] of [[false,true,true],[false,false,false]]){
 const {r}=stationary(.8);
 assert.equal(advanceShot(r,.02,follow,wide,fp),1);
 assert.equal(activeStrike(r),undefined);
}
{
 const {r,hit,position}=stationary(2);
 const speed=r.options.hitSpeed/100;
 assert.equal(advanceShot(r,.1,true,true,true),speed);
 const clock=hit.cameraTime;
 for(let i=0;i<20;i++)activeStrike(r);
 assert.equal(hit.cameraTime,clock);
 position.z=7;
 assert.equal(advanceShot(r,.02,true,true,true),speed);
 position.z=9;
 const recovering=advanceShot(r,.18,true,true,true);
 assert.ok(recovering>speed&&recovering<1);
 assert.equal(activeStrike(r),hit);
 // A fast separation triggers a smooth one-way return. A late bounce
 // into range must not prolong or restart the shot.
 position.z=1;
 assert.ok(advanceShot(r,.08,true,true,true)>recovering);
 assert.equal(advanceShot(r,.25,true,true,true),1);
 assert.equal(activeStrike(r),undefined);
 assert.equal(advanceShot(r,.02,true,true,true),1);
 assert.equal(activeStrike(r),undefined);
}
console.log('Replay capture, shot timing, follow camera, seeking and collision labels passed.');
