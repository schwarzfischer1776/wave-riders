import assert from 'node:assert/strict';
import {Ride} from './dist/ride.js';
import {coastOptions} from './dist/settings.js';

const flat=(options={},emit)=>new Ride(false,emit,112,{amplitudeM:0,roughness:0,crowd:0,...options});
const near=(a,b,tol=1e-9)=>assert.ok(Math.abs(a-b)<tol,`${a} vs ${b}`);
function advance(r,seconds,hz=120,keys={}){
 for(let i=0;i<Math.round(seconds*hz);i++)r.tick(1/hz,keys);
}
function clear(r){
 assert.equal(r.charging,false);
 assert.equal(r.charge,0);
}

// The tap and full heights describe travel above flat water. Sampling a
// ballistic arc once per tick can miss the apex by at most g*dt²/8.
function arc(hz,held,options={}){
 const events=[],r=flat(options,e=>events.push(e));
 clear(r);r.beginJump();
 advance(r,held,hz);
 assert.ok(r.charging&&!r.airtime&&!r.emerging);
 const q=Math.min(1,held/r.options.chargeTime);
 near(r.charge,q);if(q===1)assert.equal(r.charge,1);
 const pose=r.poseCrouch;
 near(pose,q*q*(3-2*q));
 assert.equal(r.crouch,0); // Squatting does not press the throttle.
 r.beginJump();near(r.charge,q);
 r.releaseJump();clear(r);near(r.poseCrouch,pose);
 const launch=r.vy;
 r.beginJump();r.releaseJump();clear(r);
 assert.equal(r.vy,launch);assert.deepEqual(events,['jump']);
 let peak=0;
 for(let i=0;i<3*hz&&r.airtime;i++){
   r.tick(1/hz,{});
   peak=Math.max(peak,r.air);
 }
 assert.equal(r.airtime,0);
 assert.ok(r.jumpCd>0);r.beginJump();assert.ok(r.charging);
 r.releaseJump();clear(r);assert.ok(!r.manual&&!r.airtime&&!r.emerging);
 const height=r.options.tapHeight+q*q*(r.options.fullHeight-r.options.tapHeight);
 near(peak,height,9.81/(8*hz*hz)+1e-9);
 return peak;
}
for(const hz of [60,110,120,240]){
 const tap=arc(hz,0),quick=arc(hz,.1),half=arc(hz,.3),full=arc(hz,.6);
 assert.ok(tap<quick&&quick<.2&&quick<half&&half<full);
 assert.ok(full>5.4**2/(2*9.81)&&full<2);
 near(arc(hz,1.2),full);
 for(const earlyRelease of [0,65,180,350])near(arc(hz,.6,{earlyRelease}),full);
}
arc(120,0,{tapHeight:.35});
arc(120,.2,{chargeTime:.2,fullHeight:4});
arc(120,1,{chargeTime:2,fullHeight:2.5});
const profile=coastOptions({tapHeight:-1,fullHeight:99,chargeTime:.72,chargeJump:false});
assert.deepEqual([profile.tapHeight,profile.fullHeight,profile.chargeTime,profile.chargeJump],[.05,4,.7,0]);
assert.deepEqual(coastOptions(JSON.parse(JSON.stringify(profile))),profile);
assert.equal(profile.earlyRelease,180);
assert.deepEqual([-20,0,63,182,356].map(earlyRelease=>coastOptions({earlyRelease}).earlyRelease),[0,0,65,180,350]);

// With squat assistance off, charging alone has no effect on a turn.
// Recovery eases out even when no jump follows the button press.
{
 const r=flat({squatTurn:0}),control=flat();
 r.beginJump();
 for(let i=0;i<90;i++){
   const keys={right:i<30,up:i>50};
   r.tick(1/120,keys);control.tick(1/120,keys);
   for(const k of ['x','d','speed','heading','sink','points','crouch'])assert.equal(r[k],control[k]);
 }
 assert.equal(r.poseCrouch,1);
 r.cancelJump();r.cancelJump();r.releaseJump();clear(r);
 advance(r,.8);assert.ok(!r.airtime&&!r.manual&&r.poseCrouch<.01);
 r.beginJump();advance(r,.1);
 r.applySettings({...r.options,chargeJump:0});r.releaseJump();clear(r);
 assert.equal(r.airtime,0);
}

// Keep the moving surface, board immersion and release velocity in
// the same takeoff calculation as an immediate jump.
{
 const r=flat();r.beginJump();advance(r,.6);
 r.surface=(x,s,t)=>2*(t-.6);
 r.sink=.2;r.sinkRate=.75;
 r.releaseJump();assert.ok(r.emerging&&!r.airtime);
 near(r.vy,Math.sqrt(2*9.81*1.8)+2-.75);
 const v=r.vy;r.beginJump();assert.ok(r.charging);
 r.releaseJump();clear(r);assert.equal(r.vy,v);
}

// Natural takeoff preserves the bend and charge already in progress.
// The falling crest still supports part of the downward stroke.
{
 const r=flat();r.beginJump();advance(r,.3);
 const d=r.d;r.speed=50;
 r.surface=(x,s)=>1.4*Math.cos(.09*(s-d));r.y=r.surface(r.x,r.d);
 r.tick(1/120,{});assert.ok(r.airtime&&!r.manual&&r.charging);
 near(r.charge,(.3+1/120)/r.options.chargeTime);
 assert.ok(r.poseCrouch>.5);
 const v=r.vy,q=r.charge,support=r.jumpSupport(),age=r.airtime;
 assert.ok(support>0&&support<1);
 r.releaseJump();clear(r);
 near(r.vy,v+support*Math.sqrt(2*9.81*(.15+(1.8-.15)*q*q)));
 assert.ok(r.manual&&r.airtime===age);
}

// Set up a coast over a local patch of water. Its height, attitude and
// velocity are independent of any previous tick's cached fin contact.
function skimming(gap,held=.6,vy=0){
 const r=flat();r.beginJump();advance(r,held);
 return Object.assign(r,{y:gap,air:gap,airMax:gap,airtime:.2,grip:0,vy});
}
{
 const loaded=skimming(.1),half=skimming(.1,.3),tap=skimming(.1,0);
 const support=loaded.jumpSupport();
 assert.ok(support>half.jumpSupport()&&half.jumpSupport()>0&&support<1);
 tap.grip=tap.water.measure(tap);
 assert.ok(tap.grip>0); // A fin skims, but the hull cannot press down.
 assert.equal(tap.jumpSupport(),0);
 tap.releaseJump();clear(tap);assert.ok(!tap.manual&&tap.vy===0);
 assert.ok(skimming(.03).jumpSupport()>support&&skimming(.2).jumpSupport()<support);
 assert.ok(skimming(.1,.6,.35).jumpSupport()>0);
 assert.ok(skimming(.1,.6,.35).jumpSupport()<support);
 assert.equal(skimming(.1,.6,6).jumpSupport(),0);
 const receding=skimming(.23,.6,1);
 assert.equal(receding.jumpSupport(),0);
 receding.surface=(x,s,t)=>1.2*(t-receding.t);
 assert.ok(receding.jumpSupport()>0);
 const dry=skimming(.38);dry.grip=1;
 assert.equal(dry.jumpSupport(),0);
 dry.releaseJump();clear(dry);
 assert.equal(dry.vy,0);assert.equal(dry.jumpCd,0);

 // A sloping face under one end can be reached even with a dry centre.
 const rail=skimming(.38);
 rail.surface=(x,s)=>s>rail.d+.65?.24:0;
 const before=[rail.grip,rail.railDepth,...rail.water.hull,...rail.water.fins];
 assert.ok(rail.jumpSupport()>0&&rail.jumpSupport()<support);
 assert.deepEqual([rail.grip,rail.railDepth,...rail.water.hull,...rail.water.fins],before);
 rail.boardAngle=Math.PI/2;
 assert.equal(rail.jumpSupport(),0);
 rail.pitch=-.35;
 assert.ok(rail.jumpSupport()>0);
}

// An airborne push adds only the supported impulse to the existing
// descent. It cannot reset the arc, cancel gravity or be spent twice.
for(const vy of [-1,-8]){
 const r=skimming(.1,.6,vy),support=r.jumpSupport();
 const age=r.airtime,peak=r.airMax;
 r.releaseJump();clear(r);
 near(r.vy,vy+Math.sqrt(2*9.81*r.options.fullHeight)*support);
 assert.equal(r.airtime,age);assert.equal(r.airMax,peak);
 assert.equal(r.vy>0,vy===-1);
 const v=r.vy;
 r.jumpCd=0;r.beginJump();
 assert.equal(r.jumpSupport(),0);
 r.releaseJump();clear(r);assert.equal(r.vy,v);
}

// A loaded release depresses the board briefly. The matching reaction
// goes into the local water columns without a second vertical boost.
for(const hz of [60,120,240]){
 const r=flat();r.beginJump();advance(r,.6,hz);
 const momentum=()=>r.water.particles.reduce((v,p)=>v+(p.mass?p.vy*p.mass:0),0);
 const before=momentum(),start=r.deckHeight;
 assert.equal(r.jumpSupport(),1);
 r.releaseJump();
 near(before-momentum(),r.vy*r.options.mass,1e-7);
 const v=r.vy;
 r.tick(1/hz,{});
 assert.ok(r.y+r.deckHeight<start&&r.jumpDip>0);
 near(r.vy,v-9.81/hz);
 advance(r,.15,hz);assert.equal(r.jumpDip,0);
 near(r.deckHeight,r.trimHeight);
}
// A manual jump remains spent after the launch timer runs out, even
// as the board comes back within reach on the downward part of the arc.
{
 const r=flat();r.beginJump();advance(r,.6);r.releaseJump();
 r.beginJump();
 for(let i=0;i<180&&(r.vy>0||r.air>.15);i++)r.tick(1/120,{});
 assert.ok(r.airtime&&r.manual&&!r.jumpCd&&r.charge===1);
 const v=r.vy;
 assert.equal(r.jumpSupport(),0);
 r.releaseJump();clear(r);assert.equal(r.vy,v);
}

// In flight the same press bends and extends the legs through the same
// range as on water. It cannot change the arc or queue a second jump.
for(const hz of [60,120,240]){
 const events=[],r=flat({},e=>events.push(e)),control=flat(),ground=flat();
 r.jump();control.jump();
 advance(r,.1,hz);advance(control,.1,hz);
 assert.ok(r.airtime&&!r.grip);
 r.beginJump();ground.beginJump();
 for(let i=0;i<1.4*hz;i++){
   if(i===.3*hz)r.beginJump(); // Repeat presses do not restart the squat.
   if(i===.6*hz){
     assert.ok(r.airtime&&r.charging);
     assert.equal(r.poseCrouch,1);assert.equal(r.charge,1);
     r.releaseJump();ground.cancelJump();clear(r);
     assert.equal(r.vy,control.vy);
   }
   r.tick(1/hz,{});control.tick(1/hz,{});ground.tick(1/hz,{});
   if(r.airtime)near(r.poseCrouch,ground.poseCrouch);
   for(const k of ['y','vy','airtime','speed','d','points','jumpCd'])assert.equal(r[k],control[k]);
 }
 assert.ok(!r.manual&&r.canJump());clear(r);
 assert.deepEqual(events,['jump','land']);
}

// A hold can cross touchdown or start during the recovery interval.
// Lifting off requires a deliberate release after support returns.
for(const throughLanding of [false,true]){
 const events=[],r=flat({},e=>events.push(e));
 r.jump();
 if(throughLanding)r.beginJump();
 for(let i=0;i<180&&r.airtime;i++)r.tick(1/120,{});
 assert.ok(!r.airtime&&r.jumpCd>0);
 if(throughLanding)assert.equal(r.charge,1);
 else r.beginJump();
 advance(r,.1);assert.ok(r.charging&&r.charge>0&&!r.canJump());
 advance(r,.6);assert.ok(r.charging&&r.canJump());
 assert.deepEqual(events,['jump','land']);
 r.releaseJump();clear(r);r.tick(1/120,{});assert.ok(r.manual&&r.airtime);
 assert.deepEqual(events,['jump','land','jump']);
}

// Jump again on the same frame the board touches down. The moving
// water and the board's compression each contribute exactly once.
for(const hz of [60,110,120,240])for(const lift of [-2,0,2])for(const speed of [1.7,5.4])for(const earlyRelease of [0,180]){
 const events=[],r=flat({earlyRelease},e=>events.push(e));
 r.surface=(x,s,t)=>lift*t;
 r.jump(speed);r.beginJump();
 for(let i=0;i<2*hz&&r.airtime;i++)r.tick(1/hz,{});
 assert.ok(r.sinceLanding===0&&r.jumpCd>0&&r.charging&&!r.canJump());
 const contact=r.jumpSupport(),compression=r.sinkRate,charge=r.charge;
 assert.ok(contact>.7&&compression>0&&charge>0);
 const height=r.options.tapHeight+charge**2*(r.options.fullHeight-r.options.tapHeight);
 r.releaseJump();clear(r);
 near(r.vy,lift+contact*Math.sqrt(2*9.81*height)-compression);
 assert.ok(r.airtime&&r.manual&&r.vy>lift);
 assert.equal(r.entries.filter(e=>e.board).length,1);
 const vy=r.vy;r.releaseJump();assert.equal(r.vy,vy);
 advance(r,.09,hz);assert.ok(r.air>.12);
 assert.deepEqual(events,['jump','land','jump']);
}

// Release while descending before contact. Finish the current stroke
// only if it reaches the wave. Sample both a jump and a free crest.
for(const hz of [60,110,120,240])for(const manual of [true,false]){
 function rebound(early,earlyRelease,action){
   const events=[],r=flat({earlyRelease},e=>events.push(e));
   r.releaseBoard(5.4,manual);r.beginJump();
   const end=10.8/9.81-early;
   while(r.t<end-1e-10)r.tick(Math.min(end-r.t,1/hz),{});
   assert.ok(r.air>0&&r.charge===1);
   const v=r.vy;r.releaseJump();assert.equal(r.vy,v);
   if(action==='cancel')r.cancelJump();
   if(action==='replace')r.beginJump();
   if(action==='disable')r.applySettings({...r.options,chargeJump:0});
   let peak=0;
   for(let i=0;i<hz*.8;i++){
     r.tick(1/hz,{});
     if(Number.isFinite(r.sinceLanding))peak=Math.max(peak,r.air);
   }
   assert.equal(events.filter(e=>e==='jump').length,1+Number(peak>0));
   assert.ok(r.entries.some(e=>e.board));
   return peak;
 }
 for(const [ms,early] of [[65,.001],[180,.11],[350,.28]]){
   const full=rebound(early,ms),partial=rebound(ms*.001-.035,ms);
   assert.ok(full>1.2&&partial>.2&&partial<full*.5);
   assert.equal(rebound(ms*.001+.015,ms),0);
 }
 if(manual)assert.equal(rebound(.001,0),0);
 for(const action of ['cancel','replace','disable'])assert.equal(rebound(.10,180,action),0);
}

// Short and full holds spend one impulse at the actual moving waterline.
// Neither the duration of the animation nor a repeated key-up can change it.
for(const lift of [-2,0,2])for(const hz of [60,110,120,240]){
 function launch(held){
   const events=[],r=flat({},e=>events.push(e));
   r.surface=(x,s,t)=>lift*t;
   r.jump();
   function until(t){while(r.t<t-1e-10)r.tick(Math.min(t-r.t,1/hz),{})}
   const release=10.8/9.81-.10;
   until(release-held);r.beginJump();until(release);
   let pushes=0,launchSpeed;
   const push=r.water.pushOff.bind(r.water);
   r.water.pushOff=(ride,reach,impulse)=>{
     assert.equal(ride.sinceLanding,0);near(ride.y,ride.surface(ride.x,ride.d,ride.t));
     pushes++;launchSpeed=lift+impulse/ride.options.mass-ride.sinkRate;
     push(ride,reach,impulse);
   };
   r.releaseJump();r.releaseJump();clear(r);
   for(let i=0;i<.2*hz&&r.sinceLanding!==0;i++){
     assert.equal(pushes,0);near(r.vy,lift+5.4-9.81*r.t);
     r.tick(1/hz,{});
   }
   r.releaseJump();
   assert.equal(pushes,1);near(r.vy,launchSpeed);
   assert.ok(r.manual&&r.airtime&&r.vy>lift);
   assert.deepEqual(events,['jump','land','jump']);
   return r.vy;
 }
 assert.ok(launch(.6)>launch(.025));
}

// A long early-release window must not steal an immediate rail push
// on a natural skim. With the window off all supported skims stay live.
for(const [earlyRelease,vy] of [[350,-1],[0,-8]]){
 const r=skimming(.1,.6,vy);r.airMax=1;r.options.earlyRelease=earlyRelease;
 const support=r.jumpSupport();
 assert.ok(support>0);
 r.releaseJump();near(r.vy,vy+support*Math.sqrt(2*9.81*r.options.fullHeight));
}

// A new press after landing still has to wait for recovery, even when
// the rider cancelled the previous hold after touching down.
{
 const r=flat();r.jump();r.beginJump();
 advance(r,1.12);assert.ok(r.jumpSupport()>0&&r.jumpCd>0);
 r.cancelJump();r.beginJump();assert.equal(r.jumpSupport(),0);
 r.releaseJump();advance(r,.1);assert.ok(!r.airtime&&!r.emerging);
}

// Only a wipeout interrupts charging. An isolated arm injury does not
// release the legs or eat the next Space-up event, even in classic mode.
for(const speed of [36,82]){
 const r=flat({hearts:3,bodyHits:0});r.x=-10;r.speed=speed;r.beginJump();
 r.traffic=[{x:r.x+(speed===82?.78:0),s:5,v:6,skin:3,yaw:0,deflect:0,id:1}];
 r.advanceRider=(o,h)=>{o.s+=o.v*h};
 for(let i=0;i<30&&r.charging;i++)r.tick(1/120,{});
 assert.ok(r.lastImpact);
 if(speed===36){
   assert.ok(r.crashAge>=0);clear(r);r.beginJump();clear(r);
   r.releaseJump();assert.ok(!r.manual&&!r.airtime);
 }else{
   assert.ok(r.lostArms&&r.crashAge<0&&r.charging&&r.charge>0);
   r.releaseJump();clear(r);assert.ok(r.manual&&r.airtime);
 }
}

// High Seas and the instant preference keep the original press impulse.
for(const sea of [false,true]){
 const ride=()=>sea?new Ride(true):flat({chargeJump:0,fullHeight:4});
 const a=ride(),b=ride();a.beginJump();b.jump();clear(a);
 assert.ok(a.manual&&a.airtime);
 if(!sea)assert.equal(a.vy,5.4);
 a.releaseJump();a.beginJump();clear(a);advance(a,.2);advance(b,.2);
 for(const k of ['air','vy','speed','points','jumpCd'])assert.equal(a[k],b[k]);
}
console.log('Charged jumps, airborne squats, landing recovery, cancellation and instant jumps passed.');

// Full air rotation requires the current modifier, even on takeoff
// from a deep lean. Unwinding a twist never changes inherited velocity.
for(const dir of [-1,1])for(const hz of [60,120,240]){
 const r=flat({angle:5,airAngle:60,airResponse:300,airSteer:600,width:160});
 const input={left:dir<0,right:dir>0},deep={...input,shift:true};
 Object.assign(r,{grip:0,lean:1,airtime:.1,y:60,air:60,vy:1,speed:48});
 const degrees=angle=>dir*angle*180/Math.PI;
 advance(r,.6,hz,input);
 near(degrees(r.airYaw),40,.0001);
 near(degrees(r.heading),5*2/3);
 advance(r,.45,hz,deep);
 near(degrees(r.airYaw),60,.001);near(degrees(r.heading),5);
 const before=degrees(r.airYaw);
 r.tick(1/hz,input);
 assert.ok(degrees(r.airYaw)<before&&degrees(r.airYaw)>55);
 near(degrees(r.heading),5);
 advance(r,.55,hz,input);
 near(degrees(r.airYaw),40,.0001);near(degrees(r.heading),5);
 advance(r,1.25,hz,{left:dir>0,right:dir<0});
 near(degrees(r.airYaw),-40,.001);
 near(degrees(r.heading),-5*2/3);
}
console.log('Air turn limits, Shift release and carried momentum passed.');
