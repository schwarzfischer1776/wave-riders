import './records.test.mjs';
import './replay.test.mjs';
import './secondary.test.mjs';
import './impact.test.mjs';
import './organs.test.mjs';
import './pileup.test.mjs';
import './entry.test.mjs';
import './splash.test.mjs';
import './bow.test.mjs';
import './lens.test.mjs';
import './watereffects.test.mjs';
import './jump.test.mjs';
import './damping.test.mjs';
import './waterturn.test.mjs';
import './squatturn.test.mjs';
import './squatvibration.test.mjs';
import './lives.test.mjs';
import './health.test.mjs';
import './pose.test.mjs';
import './boardkick.test.mjs';
import './bodyhits.test.mjs';
import './npcarm.test.mjs';
import './boardarm.test.mjs';
import './armcontact.test.mjs';
import './boardblood.test.mjs';
import './airkick.test.mjs';
import './bleeding.test.mjs';
import './replaycamera.test.mjs';
import './camera.test.mjs';
import './hitmotion.test.mjs';
import './shotpreview.test.mjs';
import './povfall.test.mjs';
import './povreplay.test.mjs';
import './realistic.test.mjs';
import './pace.test.mjs';
import assert from 'node:assert/strict';
import {Ride} from './dist/ride.js';
import {Ragdoll} from './dist/ragdoll.js';
import {makeSurfer} from './dist/models.js';
import {axis, foamAt, shore, storm, breakAt, lipAngle, crest} from './dist/water.js';
import {breakDistance, closure, lipReach, wall, brokenFoam, waveCrest, swell, coastFront, coastSet, wavePhase, stormPhase, stormSet} from './dist/water.js';
import {waveSizes, coastScale, coastDefaults, coastOptions, sliders, sliderValue, sliderPosition} from './dist/settings.js';
const step=1/110;
const run=(ride,seconds,keys={})=>{for(let i=0;i<Math.round(seconds/step);i++)ride.tick(step,typeof keys==='function'?keys(ride):keys);return ride};
const hero=()=>new Ride(false,()=>{},112);
const original={angle:75,response:60,drift:70,speed:160};
// Check the playable preset separately from the fixed reference course
// used below for the seeded physics and collision scenarios.
assert.deepEqual(coastOptions(coastDefaults),coastDefaults);
assert.deepEqual(coastOptions(null,coastDefaults),coastDefaults);
assert.deepEqual(coastOptions({angle:44,spray:0,amplitudeM:1,dropLife:2.4,povFall:false},coastDefaults),
 {...coastDefaults,angle:44,spray:0,amplitudeM:1,dropLife:2.4,povFall:0});
assert.equal(coastOptions({amplitude:160},coastDefaults).amplitudeM,3.2);
const freshCoast=new Ride(false,()=>{},112,coastDefaults);
assert.deepEqual(freshCoast.options,coastDefaults);
assert.deepEqual([freshCoast.limit,coastDefaults.angle,coastDefaults.waterNormal,coastDefaults.mass,
 coastDefaults.smallAngle,coastDefaults.mediumWidth,coastDefaults.largeCount,coastDefaults.particles,
 coastDefaults.faceSpray,coastDefaults.dropLife,coastDefaults.povHit,coastDefaults.povFall],
 [425/3.6,69,124/3,200,32,50,110,575,130,0,1,1]);
run(freshCoast,1,{up:true,shift:true,right:true});
assert.ok(freshCoast.distance>0&&Number.isFinite(freshCoast.y+freshCoast.heading));
assert.deepEqual(coastOptions(),{angle:35,response:20,drift:95,speed:300,hearts:1,width:56,length:105,spacing:36,amplitudeM:2.5,barrelSpeed:50,absorption:45,pushback:100,mass:85,immersion:100,particles:100,spray:100,faceSpray:100,dropLife:1.8,roughness:100,shake:1,tremor:1,sharpness:100,crowd:100,airAngle:35,airResponse:100,airSteer:100,diveBoost:100,shoulderLimit:56,hipLimit:72,
 chargeJump:1,tapHeight:.15,fullHeight:1.8,chargeTime:.6,earlyRelease:180,squatDamping:0,squatTurn:10,squatAir:10,squatVibration:1,
 vibrationStrength:100,vibrationOnset:1.9,airNormal:200/3,waterNormal:200/3,hitSlow:.8,healthMode:0,jumpMeter:1,turnGlide:1,bodyHits:1,shiftBoost:100,tearOnContact:0,
 camYaw:0,camPitch:0,camDistance:100,camZoom:100,hitYaw:0,hitPitch:0,hitDistance:100,hitZoom:100,replayYaw:77,replayPitch:16,replayZoom:100,
 hitSpeed:30,hitIn:.22,hitOut:.36,hitPan:70,povHit:0,povFall:0,povEase:.36,povTumble:100,
 ...Object.fromEntries(['small','medium','large'].flatMap(band=>
   ['Count','Angle','Width','Height','Length','Speed','Sharpness'].map(k=>[band+k,k==='Angle'?9:100]))) });
for(const opt of sliders){
 if(opt.centered)assert.equal(sliderPosition(opt,opt.value),100);
 for(let n=opt.min;n<=opt.max;n+=opt.step)assert.equal(sliderValue(opt,sliderPosition(opt,n)),n);
}
const peak=Math.PI/2;
assert.ok(crest(peak,1)-crest(peak+.05,1)>3*(1-Math.cos(.05)));
assert.ok(Math.abs(crest(peak,1)-crest(-peak,1)-2)<1e-8);
const falloff=sharp=>crest(peak,sharp)-crest(peak+.11,sharp);
assert.ok(falloff(0)<falloff(1)&&falloff(1)<falloff(2));
const baseRun=hero();
assert.equal(baseRun.x,baseRun.startX());
baseRun.tick(step,{up:true});
assert.equal(baseRun.tube,0);assert.equal(baseRun.barrels,0);assert.equal(baseRun.linePower,0);
assert.equal(coastFront(0,0),0);assert.equal(wall(0,0),0);
for(const width of [20,56,500]){
 const r=new Ride(false,()=>{},5,{width});
 const centered=()=>assert.ok(Math.abs((r.x-r.coast.left)-(r.center()+4*r.coast.lateral-r.x))<1e-8);
 centered();r.idle(0);
 for(let i=0;i<1200;i++){r.idle(.05);centered()}
 assert.ok(r.speed>0&&r.speed<5&&r.d>150);
 assert.equal(r.distance,0);assert.equal(r.points,0);assert.equal(r.life,1);
 assert.ok(r.breakGap===Infinity&&r.traffic.every(o=>o.s>r.d+25));
 r.applySettings({...r.options,width:width===500?56:500});centered();
 run(r,.5,{up:true});assert.ok(r.distance>1&&r.distance<8&&r.points>0);
}
// Track a fixed point on the moving face as the lip comes from behind.
const pursuitRide=(options={},events=[])=>{
 const r=new Ride(false,e=>events.push(e),112,{crowd:0,...options});
 r.d=100;r.x=r.fastLine();r.speed=23;
 r.surface=()=>0;r.y=0;r.tick(step,{});
 return r;
};
const chasing=pursuitRide(),bands=chasing.coast.bands,q=chasing.phase(100);
assert.ok(chasing.tube>.99&&chasing.breakGap>50);
assert.ok(lipReach(q,0,bands)<-3&&wall(q,0,1.25,bands)>3);
assert.ok(Math.abs(breakDistance(q,0,bands)-breakDistance(q,1,bands)-chasing.limit*.5)<.001);
assert.ok(closure(q,1.22,bands)>0&&closure(q,1.22,bands)<.5);
assert.ok(closure(q,1.52,bands)===1&&lipReach(q,1.52,bands)>1&&wall(q,1.52,1.25,bands)<1);
assert.ok(brokenFoam(0,q,1.5,bands)>.95&&foamAt(axis(q,1.5),q,1.5,-32,1,1,1.25,bands)>.95);
assert.equal(brokenFoam(-8,q,1.5,bands),0);
assert.equal(brokenFoam(0,q,4,bands),0);
assert.equal(closure(chasing.phase(620),50,bands),0);
// The front stays put across a settings change and follows its new speed.
const gapNow=()=>breakDistance(q,chasing.t,chasing.coast.bands),oldGap=gapNow();
chasing.applySettings({...chasing.options,barrelSpeed:75});
assert.ok(Math.abs(gapNow()-oldGap)<.001);
chasing.applySettings({...chasing.options,barrelSpeed:0});
assert.equal(closure(q,100,chasing.coast.bands),0);

// Every tenth of a metre including zero survives a saved settings round trip.
for(let i=0;i<=100;i++)assert.equal(coastOptions({amplitudeM:i/10}).amplitudeM,i/10);
assert.equal(coastOptions({amplitudeM:100}).amplitudeM,10);
assert.equal(coastOptions({amplitudeM:-1}).amplitudeM,0);
const calm=new Ride(false,()=>{},5,{amplitudeM:0,roughness:0,crowd:0});
for(let i=0;i<660;i++){
 calm.x=calm.fastLine();calm.tick(step,{up:true});
 assert.ok(calm.surface(-10,calm.d,calm.t)===0&&calm.y===0&&calm.foam===0);
}
assert.equal(calm.barrels,0);
calm.applySettings({...calm.options,roughness:100});
assert.notEqual(calm.surface(-10,calm.d,calm.t),0);

// Isolate each band. Every control changes the actual sampled surface.
// Muting the band also mutes its harmonics and any effect of its settings.
const silent={smallCount:0,mediumCount:0,largeCount:0};
const samples=raw=>{
 const c=coastScale(coastOptions(raw));
 return Array.from({length:100},(_,i)=>swell(-10-i*.21,i*2.7,.3+i*.14,c.sharpness,c.frequency,c.height,c.rate,c.bands));
};
const baseline=samples({}),muted=samples(silent);
assert.ok(muted.every(v=>v===0));
for(const [i,name] of waveSizes.entries()){
 const single={...silent,[name+'Count']:100},active=samples(single);
 const remaining=samples({[name+'Count']:0});
 assert.ok(active.some(y=>Math.abs(y)>.05));
 assert.ok(active.every((y,j)=>Math.abs(y+remaining[j]-baseline[j])<1e-8));
 for(const opt of sliders.filter(o=>o.band===name)){
   const changed=samples({...single,[opt.key]:opt.max});
   assert.ok(changed.every(Number.isFinite)&&changed.some((v,j)=>Math.abs(v-active[j])>.01),opt.key);
   if(!opt.key.endsWith('Count'))assert.deepEqual(samples({...silent,[opt.key]:opt.max}),muted);
 }
 const shape=width=>{
   const b=coastScale(coastOptions({[name+'Width']:width})).bands;
   return p=>waveCrest(p,1,b[8*i+2],b[8*i+7]);
 };
 const narrow=shape(25),wide=shape(175);
 assert.ok(narrow(0)<0&&wide(0)>0);
 for(const p of [peak,-peak])assert.ok(Math.abs(narrow(p)-wide(p))<1e-8);
}
const density=crowd=>new Ride(false,()=>{},112,{crowd}).traffic.length;
assert.ok(density(50)<density(100)&&density(100)<density(200));
const solo=hero();solo.applySettings({...solo.options,crowd:0});
assert.equal(solo.traffic.length,0);
run(solo,32,{up:true});
assert.equal(solo.life,1);assert.equal(solo.traffic.length,0);
solo.applySettings({...solo.options,crowd:200});
assert.ok(solo.traffic.length>0&&solo.traffic.every(o=>o.s>=solo.d+Math.max(31,.85*solo.speed)));
const minSurface=solo.surface(-18,83,4);
solo.applySettings({...solo.options,sharpness:0});
assert.notEqual(solo.surface(-18,83,4),minSurface);
// Sample the playable surface away from the main wall. Slopes across
// shore should dominate alongshore changes, including in the smaller waves.
let across=0,along=0,cover=0;
for(let d=0;d<6000;d+=3){
 const t=d/63,r=baseRun,s=r.phase(d);
 if(breakAt(s,t)>.82)cover++;
 assert.ok(Math.abs(r.fastLine(d,t)-r.center(d,t))<1.6);
 for(let x=-42;x<-10;x+=3.5){
   across+=Math.abs(r.surface(x+.5,d,t)-r.surface(x-.5,d,t));
   along+=Math.abs(r.surface(x,d+.5,t)-r.surface(x,d-.5,t));
 }
}
// An infinite straight train would make the longitudinal slope vanish.
assert.ok(across>5*along&&across<11*along&&cover>1000&&cover<1200);
// The same sustained tuck earns more speed in the narrow clean pocket.
// Compare inside the first open barrel, before the break. Remove grade and traffic.
const speedAt=offset=>{
 const r=new Ride(false,()=>{},112,{crowd:0});r.surface=()=>0;r.y=0;
 for(let i=0;i<110*2.6;i++){r.x=r.fastLine()+offset;r.tick(step,{up:true})}
 return r;
};
const onLine=speedAt(0),offLine=speedAt(2.4);
assert.equal(onLine.speed,onLine.limit);assert.ok(onLine.speed>offLine.speed*1.17);
assert.equal(offLine.linePower,0);assert.ok(onLine.d>offLine.d+40);
// The same tube can be outrun, left safely, or lost to the foam.
assert.ok(onLine.tube>.99&&onLine.breakGap>70&&onLine.barrels===1);
const follow=(r,seconds,keys,offset=0)=>run(r,seconds,r=>{
 if(r.crashAge<0)r.x=r.fastLine()+offset;
 return keys;
});
follow(onLine,5.1,{up:true});
assert.ok(onLine.barrels>=2&&onLine.life===1&&onLine.speed===onLine.limit);
const slowEvents=[],caught=pursuitRide({},slowEvents);
follow(caught,1.6,{down:true});assert.ok(caught.closing>.3&&caught.life===1);
follow(caught,.6,{down:true});
assert.ok(caught.swallowed&&!caught.life&&caught.crashAge>=0&&caught.washPressure>.9);
const finalDistance=caught.distance;run(caught,4);
assert.ok(caught.over&&caught.washPressure===0&&caught.distance===finalDistance);
assert.equal(slowEvents.filter(e=>e==='swallowed').length,1);
assert.equal(slowEvents.filter(e=>e==='over').length,1);
const spare=follow(pursuitRide({hearts:3}),5,{down:true});
assert.ok(spare.life===2&&spare.crashAge<0&&spare.crashCount===1&&!spare.swallowed);
const escaped=follow(pursuitRide(),.7,{down:true});
follow(escaped,4,{down:true},-11);assert.ok(escaped.life===1&&escaped.crashCount===0);
const accelerate=follow(pursuitRide(),.45,{down:true});
follow(accelerate,3.2,{up:true});assert.ok(accelerate.life===1&&accelerate.speed>70);
const disabled=follow(pursuitRide({barrelSpeed:0}),5,{down:true});
assert.ok(disabled.barrels===1&&disabled.life===1&&disabled.breakGap===Infinity);
const plain=run(hero(),.58,{right:true}),deep=run(hero(),.58,{right:true,shift:true});
assert.ok(deep.x>plain.x+.35);
assert.ok(run(hero(),.4,{up:true}).speed>run(hero(),.4,{down:true}).speed+5);
const surfer=hero();surfer.jump();run(surfer,.24);assert.ok(surfer.air>.6);run(surfer,1.45);assert.ok(surfer.air===0&&surfer.sinceLanding<.3&&!surfer.manual);
const launch=new Ride(true);launch.jump();run(launch,.24);assert.ok(launch.air>.65);
const sample=hero();sample.speed=20;sample.x=sample.coast.left;sample.y=sample.surface(sample.x,0,0);run(sample,.42);
assert.ok(sample.foam>.9&&sample.speed<20);
assert.ok(lipAngle(45,0)>Math.PI && breakAt(45,0)>.95);
assert.notEqual(shore(1,21,0),shore(1,21,3));assert.notEqual(storm(3,53,0),storm(3,53,3));
for(const [x,expected,options] of [[0,'impact',{bodyHits:0}],[1.9,'pass']]){
 const events=[],ride=new Ride(false,e=>events.push(e),70403,{hearts:3,...options});
 ride.traffic=[{x:x+ride.x,base:x+ride.x,s:1.55,seed:0,v:6,deflect:0}];run(ride,.35);
 assert.ok(events.includes(expected));assert.equal(ride.life,x?3:2);
}
// Verify little taps, sustained glide, delayed reversals and deep carves independently of the wave slope.
for(const shift of [false,true]){
 const straight=hero(),turn=hero(),reverse=hero();
 for(const r of [straight,turn,reverse]){r.traffic=[];r.next=Infinity}
 run(straight,.1,{shift});run(turn,.1,{left:true,shift});
 assert.ok(straight.x-turn.x<.05);
 run(straight,.35,{shift});run(turn,.35,{left:true,shift});run(reverse,.45,{left:true,shift});
 const lead=straight.x-turn.x;
 run(turn,.3,{shift});run(straight,.3,{shift});run(reverse,.3,{shift,right:true});
 assert.ok(straight.vx-turn.vx>2.25&&reverse.vx<straight.vx);
 run(straight,.70,{shift});run(turn,.70,{shift});run(reverse,.7,{shift,right:true});
 assert.ok(straight.x-turn.x-lead>2.3&&reverse.vx>straight.vx);
}
const rad=Math.PI/180;
// Isolate the water reaction on a level patch. Banking comes before any
// appreciable change of heading, even when the rider leans hard.
function patch(speed=24,options=original){
 const r=new Ride(false,()=>{},112,{...options,width:100,speed:300});
 r.traffic=[];r.next=Infinity;r.surface=()=>0;r.y=0;r.speed=speed;r.x=-42;
 return r;
}
// The boost changes how deeply the board leans, never the heading cap.
for(const side of ['left','right'])for(const speed of [24,80]){
 const carve=(shiftBoost,shift)=>run(patch(speed,{shiftBoost,waterNormal:100}),.45,{[side]:true,shift});
 const normal=carve(100,false),off=carve(0,true),standard=carve(100,true),hard=carve(200,true);
 assert.equal(normal.heading,off.heading);
 assert.equal(normal.heading,carve(200,false).heading);
 assert.ok(Math.abs(hard.bank)>Math.abs(standard.bank)&&Math.abs(standard.bank)>Math.abs(normal.bank));
 assert.ok(Math.abs(hard.heading)>Math.abs(standard.heading)&&Math.abs(standard.heading)>Math.abs(normal.heading));
 run(hard,.38,{[side]:true,shift:true});
 assert.equal(Math.abs(hard.heading),35*rad);
}
// Glide eases the drag only when actively steering on the surface.
// Compare the same water, inputs and approach speed with the switch off.
for(const side of ['left','right']){
 const coast=(turnGlide,keys,air=false)=>{
   const r=patch(55,{turnGlide});
   if(air)r.jump();
   return run(r,.45,keys).speed;
 };
 for(const shift of [false,true]){
   const turn={[side]:true,shift};
   const regular=coast(0,turn),glide=coast(1,turn);
   assert.ok(regular<glide&&glide<55);
   assert.ok(55-glide<(55-regular)*.65);
   for(const keys of [{shift},{...turn,up:true},{...turn,down:true},{left:true,right:true,shift}]){
     assert.equal(coast(1,keys),coast(0,keys));
   }
   assert.equal(coast(1,turn,true),coast(0,turn,true));
 }
}
for(const dir of [-1,1]){
 const keys={left:dir<0,right:dir>0},hard={...keys,shift:true};
 const cruise=run(patch(),.45),light=run(patch(),.45,keys),loaded=run(patch(),.45,hard);
 for(const input of [keys,hard]){
   const r=run(patch(),.1,input);
   assert.ok(r.bank*dir>9*rad&&Math.abs(r.boardAngle)<3*rad);
   assert.ok(r.railDepth>0&&r.sideForce*dir>0&&r.railDrag>0);
   assert.ok(r.roll*dir<0&&Math.abs(r.heading)<1.5*rad);
   run(r,.35,input);
   assert.ok(r.heading*dir>15*rad&&Math.abs(r.boardAngle-r.heading)<5*rad);
   run(r,.15,{left:dir>0,right:dir<0});
   assert.ok(r.bank*dir<0&&r.sideForce*dir<0&&r.heading*dir>0);
   r.jump();run(r,.14,keys);
   const clear=r.heading;
   run(r,.1,keys);
   assert.ok(r.air>.6);assert.equal(r.grip,0);assert.equal(r.bite,0);assert.equal(r.sideForce,0);
   assert.equal(r.railDrag,0);assert.ok(Math.abs(r.heading-clear)<=.075*.101);
 }
 assert.ok(loaded.railDepth>light.railDepth&&loaded.bite>light.bite);
 assert.ok(loaded.speed<light.speed-.2&&light.speed<cruise.speed-.3);
 const slow=run(patch(14),.32,keys),fast=run(patch(40),.32,keys);
 assert.ok(Math.abs(fast.heading)>Math.abs(slow.heading)&&Math.abs(fast.sideForce)>Math.abs(slow.sideForce));
 const still=patch(0);for(let i=0;i<50;i++)still.carve(step,dir,false,0,0);
 assert.equal(still.heading,0);assert.equal(Math.abs(still.sideForce),0);
}
// Shore waves keep their shape at any chop setting. The short-wave
// component varies directly with roughness, in metres at every scale.
{
 const [calm,normal,rough]=[0,100,300].map(roughness=>new Ride(false,()=>{},3,{roughness,crowd:0}));
 let height=0;
 for(let i=0;i<240;i++){
   const p=[-i*.125,i*.74,i/70],base=calm.surface(...p),difference=normal.surface(...p)-base;
   assert.ok(Math.abs(rough.surface(...p)-base-3*difference)<1e-8);
   assert.equal(normal.mainSwell(...p),base);
   height=Math.max(height,Math.abs(difference));
 }
 assert.ok(height>.024&&height<.034);
 run(calm,.4);run(rough,.4);assert.equal(calm.chopLoad,0);assert.ok(rough.chopLoad>.02);
}
// A vibration switch cannot change the path. The floor contact and
// hip-to-foot span stay fixed while the knee moves under load.
{
 const full=patch(55,{angle:75}),off=patch(55,{angle:75,shake:0,tremor:0});
 const keys={left:true,shift:true,up:true};
 let high=0;
 for(let i=0;i<67;i++){
   full.tick(step,keys);off.tick(step,keys);
   assert.equal(off.tremble,0);assert.equal(full.x,off.x);assert.equal(full.heading,off.heading);
   high=Math.max(high,Math.abs(full.tremble));
 }
 assert.ok(high>.35&&full.strain>.5);
 const hero=makeSurfer();
 function stance(shake){
   hero.userData.pose(-1,.74,0,1,.91,-.6,0,shake);
   return ['Bare foot','Shin','Shorts and thigh'].map(name=>hero.getObjectByName(name).position.clone());
 }
 const still=stance(0),working=stance(high);
 assert.ok(still[0].equals(working[0])&&still[2].equals(working[2]));
 assert.ok(still[1].distanceTo(working[1])>.008);
 run(full,1);assert.ok(full.strain<.01);
}
// Check the momentum exchange directly on a fresh patch. These particles
// are still under the board, before wake damping begins.
for(const dir of [-1,1]){
 const r=patch(24,{});r.bank=dir*.46;r.rollBoard(step,r.bank);
 r.water.step(step,r);
 const momentum=k=>r.water.particles.reduce((total,p)=>total+(p.mass?p.mass*p[k]:0),0);
 assert.ok(r.water.lateral*dir>0&&r.water.lift>0&&r.water.drag>0);
 assert.ok(Math.abs(momentum('vx')+85*r.water.lateral*step)<1e-8);
 assert.ok(Math.abs(momentum('vs')-85*r.water.drag*step)<1e-8);
 assert.ok(Math.abs(momentum('vy')+85*r.water.lift*step)<1e-8);
 const empty=patch(24,{}),normal=patch(24,{}),hard=patch(24,{});
 const input={left:dir<0,right:dir>0};
 empty.water.density=0;
 run(empty,.6,input);run(normal,.6,input);run(hard,.6,{...input,shift:true});
 assert.ok(empty.bank*dir>.4&&empty.heading===0&&empty.railDrag===0);
 assert.ok(normal.heading*dir>.15&&normal.sink>.02&&hard.sink>normal.sink+.012);
 assert.ok(hard.gLoad>normal.gLoad&&hard.deckHeight<normal.deckHeight);
 run(hard,1.3);assert.ok(hard.sink<.01);
}
// Adjust applied water momentum and immersion independently, including
// the case where the deck is already low when the settings are opened.
const trial=(pushback,immersion)=>run(patch(24,{pushback,immersion}),.42,{right:true,shift:true});
const dry=trial(0,100),weak=trial(50,100),firm=trial(150,100);
assert.equal(dry.heading,0);assert.ok(weak.heading>0&&firm.heading>2*weak.heading);
const flat=trial(100,0),standard=trial(100,100),low=trial(100,200);
assert.ok(flat.sink===0&&standard.sink>0&&low.sink>standard.sink*1.5);
low.applySettings({...low.options,immersion:0});
assert.equal(low.sink,0);assert.equal(low.sinkRate,0);assert.ok(low.deckHeight>0);
low.jump();run(low,1.3);assert.equal(low.sink,0);
const stripped=coastOptions({pushback:-1,immersion:845,sharpness:207,crowd:-5});
assert.equal(stripped.pushback,0);assert.equal(stripped.immersion,600);
assert.equal(stripped.sharpness,200);assert.equal(stripped.crowd,0);
// Vary mass with the same board, input, and flat approach. A heavier
// setup rides lower and gets less acceleration from a given impulse.
const carveTrial=opts=>run(patch(24,{angle:85,...opts}),.50,{right:true,shift:true});
const lightRide=carveTrial({mass:35}),baseRide=carveTrial({}),heavyRide=carveTrial({mass:200});
assert.ok(lightRide.sink<baseRide.sink&&baseRide.sink<heavyRide.sink);
assert.ok(lightRide.heading>baseRide.heading&&baseRide.heading>heavyRide.heading);
assert.ok(carveTrial({mass:200,immersion:0}).sink>0);
const farDown=carveTrial({immersion:600});
assert.ok(farDown.sink>carveTrial({immersion:300}).sink&&farDown.sink>baseRide.sink*4);
// Resolution changes the sampling density, preserving the water mass
// per metre travelled. Rendering preferences have no effect on motion.
const denseRide=carveTrial({particles:600}),noSpray=carveTrial({spray:0});
assert.ok(Math.abs(denseRide.heading/baseRide.heading-1)<.05);
assert.equal(noSpray.heading,baseRide.heading);assert.equal(noSpray.d,baseRide.d);
const varying=patch(24,{mass:200});
assert.equal(varying.water.particles.length,576);
for(const [particles,n] of [[25,144],[600,3456],[100,576]]){
 varying.applySettings({...varying.options,particles});
 assert.equal(varying.water.particles.length,n);
 varying.bank=.46;varying.rollBoard(step,varying.bank);
 varying.water.step(step,varying);
 const total=varying.water.particles.reduce((s,p)=>s+(p.mass?p.mass*p.vx:0),0);
 assert.ok(total<0&&Math.abs(total+200*varying.water.lateral*step)<1e-8);
 const pool=varying.water.particles;
 varying.applySettings({...varying.options,spray:600});
 assert.equal(varying.water.particles,pool);
}
// A twist rotates the board much further than it turns the velocity.
// A heavier rider drifts less in the wind and falls at the same rate.
function flightTrial(mass,shift,dir=1,options={}){
 const r=patch(52,{mass,angle:75,...options});
 r.y=r.air=2;r.airtime=.1;r.vy=2;r.grip=0;
 return run(r,.45,{right:dir>0,left:dir<0,shift});
}
const airNormal=flightTrial(85,false),airDeep=flightTrial(85,true),airHeavy=flightTrial(200,true);
assert.ok(airNormal.airYaw>.34&&airDeep.airYaw>airNormal.airYaw+.11);
assert.ok(airDeep.heading>airHeavy.heading&&airHeavy.heading>0);
assert.ok(airDeep.boardAngle>12*airDeep.heading&&airDeep.heading<.035);
assert.ok(airDeep.speed<flightTrial(85,false,0).speed&&airDeep.airDrag>0);
assert.equal(airDeep.y,airHeavy.y);assert.equal(airDeep.vy,airHeavy.vy);
assert.equal(airDeep.heading,-flightTrial(85,true,-1).heading);
run(airDeep,.35,{left:true,shift:true});
assert.ok(airDeep.grip===0&&airDeep.airYaw<-.30&&airDeep.boardAngle<0);
// The new rotation range, speed and aerodynamic multiplier are independent.
const turnInAir=opts=>flightTrial(85,true,1,opts);
const noYaw=turnInAir({airAngle:0}),noWind=turnInAir({airSteer:0}),wind=turnInAir({airSteer:600});
assert.equal(noYaw.airYaw,0);assert.equal(noYaw.heading,0);
assert.equal(noWind.heading,0);assert.equal(noWind.airDrag,0);
assert.equal(wind.airYaw,noWind.airYaw);assert.ok(wind.heading>5*airNormal.heading);
const lazy=turnInAir({airResponse:10}),quick=turnInAir({airResponse:300});
assert.ok(lazy.airYaw<airNormal.airYaw&&quick.airYaw>wind.airYaw);
// The unmodified range is independent of the maximum and the strength
// of the aerodynamic force. Shift and touch Lean always get full twist.
assert.equal(coastOptions({airNormal:-10}).airNormal,0);
assert.equal(coastOptions({airNormal:110}).airNormal,100);
assert.equal(coastOptions({airNormal:NaN}).airNormal,200/3);
for(const percent of [0,25,50,200/3,100]){
 const options={airNormal:percent,airAngle:60,airResponse:300};
 assert.equal(coastOptions(JSON.parse(JSON.stringify(coastOptions(options)))).airNormal,percent);
 for(const sign of [-1,1]){
   const normal=flightTrial(85,false,sign,options),full=flightTrial(85,true,sign,options);
   assert.ok(Math.abs(full.airYaw/rad-60*sign)<.01);
   assert.ok(Math.abs(normal.airYaw-full.airYaw*percent/100)<1e-8);
   if(!percent)assert.equal(normal.heading,0);
   if(percent===100)assert.equal(normal.heading,full.heading);
 }
}
const sideOn=turnInAir({angle:5,airAngle:90,airResponse:300});
assert.ok(sideOn.airYaw>86*rad&&sideOn.airYaw<=90*rad&&sideOn.heading<=5*rad);
const flightY=sideOn.y;
sideOn.applySettings({...sideOn.options,airAngle:15,immersion:600});
assert.equal(sideOn.y,flightY);assert.equal(sideOn.airYaw,15*rad);
assert.ok(Math.abs(sideOn.boardAngle-sideOn.heading-15*rad)<1e-10);
// Reproduce the same launch at different depths and velocities. While
// emerging, the actual centre is below the water and cannot earn airtime.
function submergedJump(hz,depth,rate){
 const r=patch(24,{crowd:0});
 r.sink=depth;r.sinkRate=rate;r.rollBoard(0,0);
 r.jump();
 assert.equal(r.vy,5.4-rate);
 let peak=0,clear=0,finClear=0;
 for(let i=1;i<2*hz;i++){
   r.tick(1/hz,{});
   if(!r.sinceLanding)break;
   const t=i/hz;
   const arc=-depth+(5.4-rate)*t-.5*9.81*t*t;
   assert.ok(Math.abs(r.y+r.deckHeight-.018-arc)<1e-8);
   if(arc<0)assert.ok(r.emerging&&!r.airtime&&r.grip===1);
   if(!clear&&r.airtime)clear=t-r.airtime;
   if(!finClear&&r.grip===0)finClear=t;
   peak=Math.max(peak,r.air);
 }
 assert.equal(r.sinceLanding,0);assert.ok(finClear>clear);
 return {peak,clear,land:r.t};
}
for(const hz of [110,120,240]){
 const shallow=submergedJump(hz,0,0),buried=submergedJump(hz,.2,0);
 assert.ok(Math.abs(shallow.peak-buried.peak-.2)<1e-7);
 assert.ok(buried.clear>.037&&buried.clear<.04&&buried.land<shallow.land);
 assert.ok(submergedJump(hz,.2,-.5).peak>buried.peak);
 assert.ok(submergedJump(hz,.2,.5).peak<buried.peak);
}
// Run the same moving crest at different approach speeds. The sign of
// the required support depends on speed relative to the moving wave.
function onCrest(speed,travel=3,tilt=0){
 const r=patch(speed,{crowd:0});
 r.surface=(x,s,t)=>1.4*Math.cos(.09*(s-travel*t)+tilt);
 r.y=r.surface(r.x,0,0);
 return r;
}
const buriedCrest=onCrest(50);
buriedCrest.sink=.2;buriedCrest.sinkRate=-.5;buriedCrest.rollBoard(0,0);
for(let i=1;i<=38;i++){
 buriedCrest.tick(step,{});
 const t=i*step;
 assert.ok(Math.abs(buriedCrest.y-buriedCrest.sink-(1.2+.5*t-4.905*t*t))<1e-8);
 if(i===2){
   assert.ok(buriedCrest.emerging&&buriedCrest.grip===1&&!buriedCrest.airtime);
   buriedCrest.applySettings({...buriedCrest.options,immersion:600});
 }
}
assert.ok(buriedCrest.air>.5&&!buriedCrest.grip);
const blocked=patch(24,{});blocked.sink=.15;blocked.sinkRate=6;blocked.jump();blocked.tick(step,{});
assert.ok(!blocked.emerging&&!blocked.airtime&&blocked.sinceLanding===Infinity);
const gentle=run(onCrest(20),.65),following=run(onCrest(52,41),.52);
assert.equal(gentle.sinceLanding,Infinity);assert.equal(gentle.airtime,0);
assert.equal(following.sinceLanding,Infinity);assert.equal(following.airtime,0);
const freeFlight=onCrest(50);
const startY=freeFlight.y;
for(let i=0;i<38;i++){
 freeFlight.tick(step,{});
 assert.ok(freeFlight.airtime>0&&!freeFlight.manual);
 assert.equal(Math.abs(freeFlight.sideForce),0);assert.equal(freeFlight.railDrag,0);
 assert.equal(freeFlight.linePower,0);assert.equal(freeFlight.railDepth,0);
 assert.equal(freeFlight.heading,0);
 const t=(i+1)*step;
 assert.ok(Math.abs(freeFlight.y-(startY-.5*9.81*t*t))<1e-8);
}
assert.ok(freeFlight.air>.6);
while(freeFlight.airtime&&freeFlight.t<1.6)freeFlight.tick(step,{});
assert.ok(freeFlight.sinceLanding===0&&freeFlight.landingSpeed>5&&freeFlight.sinkRate>0);
run(freeFlight,.07,{left:true});assert.ok(freeFlight.sink>.004&&freeFlight.sideForce<0);
// A fresh press in flight applies an extra g. Holding tuck through a
// crest keeps a normal arc, and releasing restores gravity immediately.
for(const hz of [110,120,240]){
 const r=patch(32,{});r.y=r.air=3;r.airtime=.2;r.grip=0;r.vy=2;
 r.wasGas=true;
 for(const [up,dive] of [[true,false],[false,false],[true,true],[true,true],[false,false]]){
   const initial=r.vy,y=r.y,accel=dive?19.62:9.81;
   r.tick(1/hz,{up});
   assert.equal(r.dive,dive);
   assert.ok(Math.abs((initial-r.vy)*hz-accel)<1e-10);
   assert.ok(Math.abs(r.y-y-initial/hz+.5*accel/(hz*hz))<1e-10);
 }
 run(r,.88,{up:true});assert.ok(!r.airtime&&!r.dive);
}
for(const diveBoost of [0,5,50,100,325,600]){
 const r=patch(35,{diveBoost});
 r.y=r.air=5;r.grip=0;r.airtime=.2;
 r.tick(step,{up:true});
 assert.equal(r.dive,diveBoost>0);
 assert.ok(Math.abs(-r.vy/step-9.81*(1+diveBoost/100))<1e-8);
 const v=r.vy;r.tick(step,{});
 assert.ok(Math.abs((v-r.vy)/step-9.81)<1e-8);
}
// A fresh tuck can absorb part of a rise. An already tucked rider still
// takes off. A hard crest overcomes even the initial burst of pressure.
const freshTuck=onCrest(40),heldTuck=onCrest(40),normalTuck=onCrest(40);
heldTuck.crouch=1;
run(freshTuck,.32,{up:true});run(heldTuck,.32,{up:true});run(normalTuck,.32);
assert.ok(normalTuck.air>.2&&Math.abs(heldTuck.air-normalTuck.air)<1e-9);
assert.ok(freshTuck.air<heldTuck.air*.5);
assert.ok(run(onCrest(62),.2,{up:true}).air>.2);
// Compare the same banked board skimming flat water at increasing heights.
function skim(height,angle=.32,pitch=0){
 const r=patch(24,{});
 r.y=r.air=height;r.airtime=height>0?.2:0;
 r.bank=angle;r.pitch=pitch;r.roll=-angle;r.rollBoard(0,angle);
 for(let i=0;i<8;i++){r.t+=step;r.water.step(step,r);r.d+=step*r.speed}
 return r;
}
let prior=skim(0);
for(const h of [.001,.02,.05,.10,.14,.17,.20]){
 const r=skim(h);
 assert.ok(r.grip<prior.grip&&r.water.lateral<prior.water.lateral);
 if(h<.17)assert.ok(r.grip>0&&r.water.lateral>0);
 prior=r;
}
assert.ok(prior.grip===0&&prior.water.lateral===0);
// At the same height a pitched-up nose can put the tail fin back in.
const tipped=skim(.22,.32,.14);
assert.ok(tipped.grip>0&&tipped.water.lateral>0);
assert.ok(skim(.22).grip===0&&skim(.19,0).grip>0&&skim(.20,0).grip===0);
// Roll in midair, keeping momentum until the first contact. The edge
// chosen before landing must start the turn before the centre touches.
function preLean(dir,shift){
 const r=patch(24,{});r.jump();run(r,.22);
 assert.ok(r.grip===0);
 const input={left:dir<0,right:dir>0,shift};
 run(r,.49,input);
 assert.ok(r.grip===0&&Math.abs(r.heading)<.035&&Math.abs(r.x+42)<.3);
 if(dir)assert.ok(r.airYaw*dir>.32&&r.heading*dir>0&&r.boardAngle*dir>8*r.heading*dir);
 else assert.equal(r.heading,0);
 assert.ok(dir===0||r.bank*dir>(shift?.55:.39));
 let early=false;
 while(r.airtime&&r.t<1.6){
   r.tick(step,input);
   if(r.grip>0&&r.grip<1&&r.air>0&&r.sideForce*dir>0)early=true;
 }
 assert.equal(early,dir!==0);
 assert.ok(!r.airtime&&r.grip===1);
 run(r,.055,dir?input:{right:true});
 return r.heading;
}
const late=preLean(0,false),rightLanding=preLean(1,false);
assert.ok(rightLanding>late+.025&&preLean(-1,false)<-.025);
assert.ok(preLean(1,true)>rightLanding+.01);
// Both uphill launches and downward drop-offs can lose support.
for(const sign of [-1,1]){
 const r=onCrest(51,3,-sign*.29);r.tick(step,{});
 assert.ok(r.airtime>0&&sign*r.vy>1);
}
// Verify an actual unassisted launch over the default Coast swell and
// compare frame rates. No test-only surface, launch command or boost.
for(const hz of [110,120,165,240]){
 const r=new Ride(false,()=>{},112,{crowd:0});
 for(let i=0;i<hz*2.7;i++)r.tick(1/hz,{right:i<hz,up:true});
 assert.ok(r.bestAir>1.5&&r.bestAir<5&&r.sinceLanding<1.1);
}
// Curvature under a moving board changes how much water loads the rail.
function pressureOnCurve(curvature){
 const r=patch();r.surface=(x,s)=>curvature*s*s;
 return run(r,.32,{right:true}).bite;
}
assert.ok(pressureOnCurve(.018)>pressureOnCurve(-.018));
// Measure travel independently of the mesh. Recenter between samples so
// even tests at 300 km/h have room to finish the turn.
function lockTime(angle,dir,shift,response,speed,drift){
 // Compare steering response and bank at the same target angle.
 const r=new Ride(false,()=>{},112,{angle,response,speed,drift,waterNormal:100});
 r.next=Infinity;r.traffic=[];r.surface=()=>0;r.y=0;
 let locked=0;
 for(let i=0;i<550;i++){
   // Shift the local patch along with the board to preserve water momentum.
   for(const p of r.water.particles)if(p.mass)p.x+=-12-r.x;
   const x=r.x=-12,d=r.d;
   r.speed=r.limit;
   r.tick(step,{left:dir<0,right:dir>0,shift,up:true});
   const dx=r.x-x,ds=r.d-d,heading=Math.atan2(dx,ds);
   assert.ok(ds>0&&Math.abs(Math.hypot(dx,ds)-r.speed*step)<1e-10);
   assert.ok(Math.abs(heading-r.heading)<1e-10&&Math.abs(heading)<=angle*rad+1e-10);
   if(!locked&&Math.abs(heading-dir*angle*rad)<1e-10)locked=r.t;
   if(locked){
     assert.ok(Math.abs(heading-dir*angle*rad)<1e-10);
     assert.equal(r.boardAngle,dir*angle*rad);
     if(r.t-locked>.1)return locked;
   }
 }
 assert.fail('Failed to reach and hold '+angle+'°');
}
for(const angle of [30,75,85])for(const dir of [-1,1])for(const speed of [60,160,300])for(const drift of [0,70,100]){
 const normal=lockTime(angle,dir,false,60,speed,drift);
 assert.ok(lockTime(angle,dir,true,60,speed,drift)<normal);
 assert.ok(lockTime(angle,dir,false,120,speed,drift)<normal);
 assert.ok(lockTime(angle,dir,false,20,speed,drift)>normal);
}
for(const dir of [-1,1])for(const shift of [false,true]){
 const r=new Ride(false,()=>{},112,original),keys={left:dir<0,right:dir>0,up:true,shift};
 // Give the rails uninterrupted water and enough room for a 75° arc.
 // On a crest, the rider can now take off before reaching full lock.
 r.x=-19;r.surface=()=>0;r.y=0;r.traffic=[];r.next=Infinity;
 run(r,shift?.95:1.17,keys);
 assert.equal(r.heading,dir*75*rad*(shift?1:r.options.waterNormal/100));
 r.applySettings({...r.options,angle:35});
 assert.equal(r.heading,dir*35*rad);assert.equal(r.boardAngle,r.heading);
 run(r,5,keys);assert.equal(r.edge,dir);
 const gap=()=>dir>0?r.center()+4*r.coast.lateral-r.x:r.x-r.coast.left;
 assert.ok(Math.abs(gap())<.001);
 run(r,.65,{left:dir>0,right:dir<0,shift});
 assert.ok(gap()>1&&r.heading*dir<0);
}
// Watch each approach to the boundary, both with full water contact
// and when a flight interrupts a turn before it reaches maximum lock.
for(const flat of [false,true])for(const dir of [-1,1])for(const shift of [false,true]){
 const r=hero();r.next=Infinity;r.traffic=[];
 if(flat)r.surface=()=>0;
 // Start where both the normal and the wider Shift line cross a crest.
 r.x=-9;r.y=r.surface(r.x,0,0);
 let deepest=0,flight=0;
 for(let i=0;i<660&&!r.edge;i++){
   const yaw=r.boardAngle,path=r.heading;
   r.tick(step,{up:true,shift,left:dir<0,right:dir>0});
   assert.ok(Math.abs(r.boardAngle-yaw)<7*rad&&Math.abs(r.heading-path)<7*rad);
   deepest=Math.max(deepest,dir*r.heading);
   if(r.airtime)flight++;
 }
 if(flat)assert.equal(deepest,r.maxAngle*(shift?1:r.options.waterNormal/100));
 else assert.ok(flight>0&&deepest>r.maxAngle*.5&&deepest<=r.maxAngle);
 assert.equal(r.edge,dir);
}
assert.equal(coastOptions({response:85,drift:20}).angle,35);
const config=coastOptions({speed:1,length:301,amplitude:160,width:100,drift:Infinity});
assert.equal(config.speed,60);assert.equal(config.length,200);assert.equal(config.drift,95);
const custom=new Ride(false,()=>{},7,config);
assert.ok(Math.abs((custom.coast.lateral*4-custom.coast.left)-100)<.01);
assert.ok(Math.abs(custom.surface(0,0,0)-shore(0,0,0,1,custom.coast.frequency,1.6,custom.coast.rate,custom.coast.bands)*1.6)<1e-6);
assert.ok(Math.abs(custom.phase(200)*.125-Math.PI*2)<1e-6);
run(custom,4,{up:true});assert.ok(custom.peak<=60/3.6+.0001);
const same=custom.d;custom.applySettings({width:20,amplitude:200,length:40,speed:280});
assert.equal(custom.d,same);assert.ok(Math.abs(custom.y-custom.air-custom.surface(custom.x,custom.d,custom.t))<.001);
const seaA=run(new Ride(true,()=>{},19),3,{up:true}),seaB=run(new Ride(true,()=>{},19,config),3,{up:true});
assert.equal(seaA.speed,seaB.speed);assert.equal(seaA.d,seaB.d);assert.equal(seaA.y,seaB.y);
// A side brush, a direct hit and a board-first landing at the same
// speed must have different outcomes, independent of the tick rate.
function collisionTrial(hz,speed,offset,height=0,vy=0,yaw=0,options={}){
 const r=patch(speed,{hearts:3,crowd:0,airAngle:90,...options});
 r.goreEnabled=options.goreEnabled;
 r.y=r.air=r.airMax=height;r.vy=vy;r.grip=height?0:1;r.airtime=height?.3:0;
 r.airYaw=r.boardAngle=yaw;
 r.traffic=[{x:r.x+offset,s:2,skin:3,v:6,yaw:0,deflect:0}];
 r.advanceRider=(o,dt)=>{o.s+=o.v*dt};
 for(let i=0;i<hz*.3&&r.crashAge<0&&!r.strikes.length&&!r.lostArms;i++)r.tick(1/hz,{});
 return r;
}
// Preserve the original deck-clash and arm-to-arm collision fixtures.
const legacyContact=(hz,speed,offset,options={})=>collisionTrial(hz,speed,offset,0,0,0,{bodyHits:0,...options});
for(const hz of [110,120,240]){
 const glance=legacyContact(hz,48,.78),direct=legacyContact(hz,82,0),soft=legacyContact(hz,22,0);
 assert.ok(glance.brush&&glance.fall.cuts.length===0&&glance.life===2&&glance.impactG<10);
 assert.ok(direct.fall&&direct.life===2&&direct.impactG>50);
 assert.ok(!soft.brush&&soft.fall&&soft.life===2);
 run(glance,1);assert.ok(glance.crashAge<0&&glance.cool>0);
 const overhead=collisionTrial(hz,82,0,1.72,-9),tip=collisionTrial(hz,48,.95,.7,-3,1.51);
 for(const r of [overhead,tip]){
   assert.ok(r.strikes.length===1&&!r.traffic.length&&r.life===3&&r.crashAge<0);
   assert.ok(!r.cool&&r.speed>45);
   const d=r.d;run(r,.55);assert.ok(r.strikes.length===1&&r.d>d+10&&r.life===3);
 }
 const clean=collisionTrial(hz,82,0,2);
 assert.ok(clean.life===3&&!clean.strikes.length&&clean.passes===1);
}
// Overtake a slower surfer in a straight line. The nose and tail meet
// well before the riders line up. Use a real jump on the high approach
// and the board's compression under load on the low approach.
function overtake(hz,gap,sink=0,jump=false,mass=85,goreEnabled=true,options={}){
 const r=patch(36,{mass,hearts:3,crowd:0,immersion:sink?600:100,...options});
 r.goreEnabled=goreEnabled;
 r.sink=sink;r.deckHeight=.018-sink;
 r.traffic=[{x:r.x,s:gap,skin:3,v:6,yaw:0,deflect:0}];
 r.advanceRider=(o,dt)=>{o.s+=o.v*dt};
 if(jump)r.jump();
 for(let i=0;i<hz*1.3&&r.crashAge<0&&!r.strikes.length;i++)r.tick(1/hz,{});
 return r;
}
for(const hz of [110,120,240]){
 const level=overtake(hz,3,0,false,85,true,{bodyHits:0});
 assert.ok(level.life===2&&!level.cutPart&&!level.fall.cuts.length);
 for(const [sink,part,joint] of [[.4,'leg','Leg R'],[.85,'waist','Rider']]){
   const low=overtake(hz,3,sink);
   assert.ok(low.life===0&&!low.brush&&low.impactG<75&&low.crashAge===0);
   assert.equal(low.cutPart,part);
   assert.deepEqual(low.fall.cuts.map(j=>j.child.object.name),[joint]);
   assert.ok(!low.strikes.length&&!low.passes);
   const distance=low.distance,points=low.points;
   run(low,3.3);assert.ok(low.over&&low.distance===distance&&low.points===points);
 }
 for(const [gap,part,joint] of [[28,'waist','Rider'],[31,'leg','Leg L']]){
   const high=overtake(hz,gap,0,true),hit=high.strikes[0];
   assert.ok(high.vy<0&&high.airtime>0&&high.life===3&&high.crashAge<0);
   assert.ok(hit.s-high.d>.8&&!high.traffic.length&&!high.passes);
   assert.equal(hit.cutPart,part);
   assert.deepEqual(hit.fall.cuts.map(j=>j.child.object.name),[joint]);
   const speed=high.speed;
   run(high,.1);
   assert.ok(high.speed<speed-1&&high.life===3&&high.crashAge<0);
   assert.ok(-hit.fall.chest.velocity.z>6);
   run(high,.6);assert.ok(high.strikes[0]===hit&&!high.passes);
   run(high,1.35);assert.ok(!high.strikes.length&&!high.passes);
 }
 // A low hit at the hips should carry the torso ahead of the trailing
 // pelvis. The speed builds during contact instead of jumping on frame one.
 const ride=overtake(hz,29,0,true),strike=ride.strikes[0];
 const {fall}=strike,{chest,pelvis}=fall;
 assert.equal(strike.cutPart,'waist');
 const offset=chest.position.z-pelvis.position.z;
 assert.ok(Math.abs(-chest.velocity.z-strike.speed)<.2);
 fall.advance(.025);
 const early=-chest.velocity.z;
 fall.advance(.075);
 assert.ok(early>strike.speed&&-chest.velocity.z>early+4);
 assert.ok(pelvis.velocity.z-chest.velocity.z>4);
 fall.advance(.15);
 assert.ok(offset-(chest.position.z-pelvis.position.z)>.4);
}
// Isolate the contact pulse from drag, buoyancy and player input.
// In the scene frame forward is -Z. Subtract the falling body's gravity.
for(const mass of [35,85,200]){
 const r=overtake(120,7,0,true,mass),hit=r.strikes[0],fall=hit.fall;
 fall.surface=()=>-20;
 const momentum=()=>['x','y','z'].map((axis,i)=>{
   let p=mass*[r.speed*Math.sin(r.heading),r.vy,-r.speed*Math.cos(r.heading)][i];
   for(const b of fall.bodies)if(!b.board)p+=b.mass*b.velocity[axis];
   return p+(i===1?fall.kg*9.81*fall.age:0);
 });
 const before=momentum();
 for(let i=0;i<12;i++){
   r.t+=1/120;r.advanceDebris();
   momentum().forEach((value,k)=>assert.ok(Math.abs(value-before[k])<1e-7));
 }
 assert.ok(fall.delivered()>0&&fall.delivered()===hit.impactImpulse);
 assert.ok(-fall.chest.velocity.z>hit.speed&&r.speed<35);
}
// The optional separation motion acts only on a broken connection.
// Switching it off keeps the pose intact without changing the outcome.
{
 const high=overtake(120,31,0,true),intact=overtake(120,31,0,true,85,false);
 const fall=high.strikes[0].fall,leg=fall.cuts[0];
 const gap=()=>leg.anchorA.clone().applyQuaternion(leg.parent.q).add(leg.parent.position)
   .distanceTo(leg.anchorB.clone().applyQuaternion(leg.child.q).add(leg.child.position));
 assert.ok(gap()<.01);
 run(high,.15);run(intact,.15);
 assert.ok(gap()>.4&&leg.child.omega.length()>5&&fall.cuts.length===1);
 assert.ok(intact.strikes[0].fall.joints.every(j=>!j.broken));
 for(const key of ['speed','heading','vy','points','life'])assert.equal(high[key],intact[key]);
 const low=overtake(120,3,.4,false,85,false);
 assert.ok(low.life===0&&low.cutPart==='leg'&&!low.fall.cuts.length);
 const arm=legacyContact(120,82,.78,{goreEnabled:false});
 assert.ok(arm.lostArms===2&&!arm.armLosses.length&&arm.life===3&&arm.crashAge<0);
 const recover=goreEnabled=>run(legacyContact(120,82,0,{goreEnabled,hipLimit:5,shoulderLimit:5}),2);
 const visible=recover(true),hidden=recover(false);
 assert.ok(visible.fall.cuts.length&&!hidden.fall.cuts.length&&hidden.fall.joints.some(j=>j.limit&&j.peak>j.limit));
 for(const key of ['x','d','speed','points','life','crashAge'])assert.equal(visible[key],hidden[key]);
}
// The full pulse and two seconds of motion must be available to replay
// even if the player is already hundreds of metres down the course.
{
 const r=patch(150,{crowd:0,airAngle:90});
 r.applySettings({...r.options,speed:540});r.speed=150;
 r.y=r.air=r.airMax=1.64;r.airtime=.3;r.grip=0;r.vy=-14;
 r.airYaw=r.boardAngle=.7;
 r.traffic=[{x:r.x-.95,s:3,v:6,skin:3,yaw:0,deflect:0}];
 r.advanceRider=(o,dt)=>{o.s+=o.v*dt};
 for(let i=0;i<8&&!r.strikes.length;i++)r.tick(1/120,{});
 const strike=r.strikes[0],{fall}=strike;
 for(let i=0;i<16;i++)r.tick(1/120,{});
 assert.ok(r.d-strike.s>10&&r.strikes[0]===strike&&fall.delivered()>0&&fall.delivered()===fall.impulse);
 while(r.t-strike.t<1.98)r.tick(1/120,{});
 assert.ok(r.strikes[0]===strike&&fall.age>=1.97&&Number.isFinite(fall.focus.length()));
 while(r.t-strike.t<2)r.tick(1/120,{});
 assert.equal(r.strikes.length,0);
}
// Test both sides of the raised rail with real steering and moving
// traffic. All three of these approaches are at zero air clearance.
function leanHit(hz,yaw,bank,offset,v,otherYaw,options={}){
 const r=patch(v,{hearts:3,crowd:0,...options});
 r.applySettings({...r.options,speed:540});r.speed=v;
 r.heading=r.boardAngle=yaw;
 r.bank=bank;r.roll=-bank;r.rollBoard(0,bank);
 r.traffic=[{x:r.x+offset+3*Math.tan(yaw),s:3,skin:3,v:6,yaw:otherYaw,deflect:0}];
 r.advanceRider=(o,dt)=>{o.s+=o.v*dt};
 for(let i=0;i<hz*.2&&r.crashAge<0&&!r.strikes.length;i++){
   r.tick(1/hz,{left:bank<0,right:bank>0,shift:true});
 }
 return r;
}
for(const hz of [110,120,240]){
 const blade=leanHit(hz,.61,-.62,-.4,65,.29);
 assert.equal(blade.strikes[0].cutPart,'leg');
 assert.ok(blade.life===3&&blade.crashAge<0&&!blade.air&&!blade.traffic.length&&blade.speed>62);
 const boards=leanHit(hz,.61,.62,0,65,0,{bodyHits:0});
 assert.ok(boards.life===2&&boards.fall&&!boards.strikes.length);
 const hard=leanHit(hz,-.61,-.6,-1.55,146,0,{bodyHits:0});
 assert.ok(hard.life===0&&hard.impactG>=75&&hard.crashAge>=0);
 const scored=hard.endDistance;
 run(hard,2.9);assert.ok(!hard.over&&hard.fall.age>1.8);
 run(hard,.5);assert.ok(hard.over);
 const time=hard.fall.age;hard.advanceCrash(.05);
 assert.ok(hard.fall.age>time&&hard.endDistance===scored);
 const arm=legacyContact(hz,82,.78);
 assert.ok(arm.lostArms===2&&arm.life===3&&arm.crashAge<0&&arm.armLosses.length===1);
 const loose=arm.armLosses[0].fall;
 assert.ok(loose.cuts[0].peak>arm.options.shoulderLimit);
 assert.deepEqual(loose.bodies.map(b=>b.kind),['Arm','Forearm']);
 const d=arm.d;run(arm,.3,{up:true});assert.ok(arm.d>d+20&&arm.lostArms===2);
 assert.equal(legacyContact(hz,82,.78,{shoulderLimit:200}).lostArms,0);
 assert.equal(legacyContact(hz,48,.78,{shoulderLimit:5}).lostArms,2);
 const custom=legacyContact(hz,48,0,{hipLimit:105,shoulderLimit:25});
 for(const j of custom.fall.joints)if(j.limit)assert.equal(j.limit,j.arm?25:105);
}
// The same total collision acceleration applied at different positions
// loads different joints. No global destruction flag or scripted flips.
function stumble(x,y,z,force,frameHz=60){
 const r=patch(75,{}),fall=new Ragdoll();
 r.impactPoint={x,y,z};r.impactDir={x:-x*1.1,y:0,z:1};
 r.impactG=force;r.impactImpulse=force*.065*9.81;
 fall.start(r);
 assert.equal(fall.joints.filter(j=>j.limit).length,4);
 assert.equal(fall.cuts.length,0);
 for(let i=1;i<=frameHz;i++){
   fall.advance(i/frameHz);
   assert.ok(Number.isFinite(fall.sensor.length()));
   for(const j of fall.joints){
     if(j.limit)assert.equal(j.broken,j.peak>j.limit);
     if(j.broken)continue;
     const a=j.anchorA.clone().applyQuaternion(j.parent.q).add(j.parent.position);
     const b=j.anchorB.clone().applyQuaternion(j.child.q).add(j.child.position);
     assert.ok(a.distanceTo(b)<1e-7);
   }
 }
 assert.ok(fall.splashes.length&&fall.chest.position.distanceTo(fall.board.position)>1);
 return fall;
}
const chestHit=stumble(0,1,-.2,47),armHit=stumble(-.5,1.3,-.03,47);
assert.equal(chestHit.cuts.length,0);
assert.deepEqual(armHit.cuts.map(j=>j.child.object.name),['Arm L']);
assert.deepEqual(stumble(.5,1.3,0,47).cuts.map(j=>j.child.object.name),['Arm R']);
assert.deepEqual(stumble(0,.24,-.4,47).cuts.map(j=>j.child.object.name),['Leg R']);
const slowFrames=stumble(-.5,1.3,-.03,47,24);
assert.equal(armHit.cuts[0].time,slowFrames.cuts[0].time);
assert.ok(armHit.focus.distanceTo(slowFrames.focus)<1e-9);
const gentleHit=legacyContact(120,22,0);
run(gentleHit,.75,{right:true,up:true});assert.equal(gentleHit.fall.cuts.length,0);
const passiveHit=legacyContact(120,22,0);
run(passiveHit,.75);assert.ok(gentleHit.fall.focus.distanceTo(passiveHit.fall.focus)<1e-8);
const crash=new Ride(false,()=>{},112,{hearts:3,bodyHits:0});
crash.traffic=[{x:crash.x,base:crash.x,s:1,seed:0,v:6,deflect:0}];run(crash,.3);
assert.equal(crash.life,2);assert.ok(crash.crashAge>.2);
const points=crash.points;crash.jump();run(crash,.5,{left:true});assert.equal(crash.points,points);assert.equal(crash.air,0);
run(crash,.66);assert.ok(crash.crashAge<0&&crash.cool>0&&crash.life===2);
const wipes=[];const wipe=new Ride(false,e=>wipes.push(e));
run(wipe,120,{up:true});assert.ok(wipe.over);assert.equal(wipe.life,0);assert.equal(wipes.filter(e=>e==='over').length,1);
let totalTube=0;
// These seeded Coast routes rely on deck clashes stopping the board
// before it reaches a leg. Keep their original long-run traffic coverage.
for(const [sea,period,options] of [[false,541,{bodyHits:0}],[false,480,{bodyHits:0}],[true,541]]){
 let peakTraffic=0,wet=0,under=0,flight=0;
 const hold=Math.round(period*.233);
 const events=[],ride=new Ride(sea,e=>events.push(e),70403,options);
 ride.life=10000;
 for(let i=0;i<180*110;i++){
   ride.tick(step,{up:i%180<116,left:i%period<hold,right:i%period>period-hold,shift:i%800<250});
   assert.ok(Number.isFinite(ride.y+ride.x+ride.speed+ride.points+ride.pitch+ride.roll));
   assert.ok(ride.air>=0&&ride.y>=ride.surface(ride.x,ride.d,ride.t)-.001);
   if(!sea&&ride.crashAge<0)assert.ok(ride.x<=ride.center()+4*ride.coast.lateral+.22&&ride.x>=ride.coast.left-.01);
   peakTraffic=Math.max(peakTraffic,ride.traffic.length);wet+=ride.foam*step;under+=ride.tube*step;flight+=ride.airtime>0?step:0;
 }
 assert.ok(peakTraffic<90&&ride.d>2600);
 if(sea)assert.ok(flight>12&&events.includes('perfect')&&ride.bestAir>6);
 else{assert.ok(wet>3&&events.includes('pass'));assert.ok(flight>4&&events.includes('jump')&&events.includes('land'));totalTube+=under}
 console.log(sea?'High Seas':'Coast',{meters:Math.round(ride.d),peakTraffic,foamSeconds:Math.round(wet),barrelSeconds:Math.round(under),airSeconds:Math.round(flight)});
}
assert.ok(totalTube>2);
const slow=new Ride(true);slow.life=999;run(slow,190,{down:true});
assert.ok(slow.traffic.length<28);
// Trace a single front at a fixed instant. It must stay tall for 180 m,
// drift sideways, bow away from its chord and then die out for a stretch.
function checkFront(label,xAt,strength){
 const start=xAt(0),span=xAt(180)-start;
 assert.ok(Math.abs(span)>4&&Math.abs(span)<55,label+' angle');
 let bow=0,gap=0;
 for(let d=0;d<=180;d+=5){
   assert.ok(strength(d)>.9,label+' continuity');
   bow=Math.max(bow,Math.abs(xAt(d)-start-span*d/180));
 }
 assert.ok(bow>.15&&bow<6,label+' curvature');
 for(let d=180;d<=680&&gap<20;d+=5)gap=strength(d)<.05?gap+5:0;
 assert.ok(gap>=20,label+' finite length');
}
// Follow a single crest even when neighbouring wavelengths vary.
function crestX(phase,p,s,t=0){
 let lo=-10000,hi=10000;
 for(let i=0;i<50;i++){
   const x=(lo+hi)*.5;
   if(phase(x,s,t)<p)lo=x;else hi=x;
 }
 return (lo+hi)*.5;
}
// Average several hundred primary crest gaps at fixed alongshore
// position. Course width and alongshore wavelength cannot bias the mean.
for(const [width,spacing,length] of [[20,8,105],[56,36,105],[500,36,40],[500,300,200]]){
 const r=new Ride(false,()=>{},3,{width,length,spacing,crowd:0,amplitudeM:100});
 const c=r.coast;
 const xAt=n=>crestX((x,s,t)=>wavePhase(x,s,t,c.rate,c.bands[17],c.bands[16]),peak+2*Math.PI*n,27,3)*c.lateral/c.frequency;
 const gaps=Array.from({length:400},(_,i)=>xAt(i)-xAt(i-1));
 assert.ok(Math.abs(gaps.reduce((a,b)=>a+b)/gaps.length-spacing)<.002*spacing);
 assert.ok(Math.min(...gaps)>.6*spacing&&Math.min(...gaps)<.94*spacing&&Math.max(...gaps)>1.1*spacing);
 assert.equal(c.height,5);assert.equal(c.lateral*4-c.left,width);
 r.d=154;r.t=r.d/36;r.x=r.fastLine();r.y=r.surface(r.x,r.d,r.t)+2.5;
 r.airtime=.1;r.air=2.5;
 r.applySettings({...r.options,width:width===500?20:500,amplitudeM:1,spacing:99});
 assert.ok(Math.abs(r.x-r.fastLine())<1e-8);
 assert.ok(Math.abs(r.y-r.surface(r.x,r.d,r.t)-2.5)<1e-8);
}
const coast=hero(),outer=peak-2*Math.PI;
checkFront('Barrel',d=>coast.center(d+55,0),d=>coastFront(coast.phase(d+55),0));
checkFront('Outer swell',d=>coast.coast.lateral*(crestX((x,s,t)=>wavePhase(x,s,t,coast.coast.rate,coast.coast.bands[17],coast.coast.bands[16]),outer,coast.phase(d+100))/coast.coast.frequency+.48*axis(coast.phase(d+100),0)),
 d=>coastSet(outer,coast.phase(d+100),0));
checkFront('High Seas',d=>crestX(stormPhase,peak,d),d=>stormSet(peak,d,0));
// Start on the starboard shoulder and make a steering decision every
// tenth of a second. Only the normal helm and throttle move the boat.
const wallBoat=new Ride(true);
wallBoat.traffic=[];wallBoat.next=Infinity;
wallBoat.x=16;wallBoat.y=wallBoat.surface(wallBoat.x,0,0);
for(let i=0;i<45&&wallBoat.wallRun<145;i++){
 const {x,d,t}=wallBoat,p=stormPhase(x,d,t);
 assert.ok(p>0&&p<1.2&&stormSet(p,d,t)>.8);
 assert.ok(storm(x+.5,d,t)-storm(x-.5,d,t)>.85);
 run(wallBoat,.1,{up:true,left:p>.58,right:p<.41});
 assert.equal(wallBoat.airtime,0);
}
assert.ok(wallBoat.wallRun>140&&wallBoat.wallRun<=wallBoat.d);
const record=wallBoat.bestWall;
wallBoat.jump();wallBoat.tick(step,{up:true});
assert.equal(wallBoat.wallRun,0);assert.equal(wallBoat.bestWall,record);
console.log('All ride tests passed.');


// Knee travel absorbs small ledges, leaving larger or deliberate launches unchanged.
for(const hz of [110,120,165,240]){
 function bump(absorption,speed,amplitude=.3,jump=false){
   const r=new Ride(false,()=>{},112,{absorption,crowd:0,barrelSpeed:0,roughness:0});
   r.x=-31;r.speed=speed;r.y=amplitude;r.surface=(x,s,t)=>amplitude*Math.cos(.19*(s-3*t));
   if(jump)r.jump();
   let peak=0,flex=0;
   for(let i=0;i<.7*hz;i++){
     r.tick(1/hz,{});
     peak=Math.max(peak,r.air);flex=Math.max(flex,r.kneeFlex);
   }
   return {peak,flex};
 }
 assert.ok(bump(0,40).peak>.045&&bump(0,40).flex===0);
 assert.equal(bump(45,40).peak,0);
 assert.ok(bump(45,50).peak>.16&&bump(100,50).peak===0);
 assert.ok(bump(100,50).flex>.2&&bump(100,50).flex<=.3);
 assert.equal(bump(100,40,1.4).peak,bump(0,40,1.4).peak);
 assert.equal(bump(100,40,.3,true).peak,bump(0,40,.3,true).peak);
}
console.log('Absorption response, large crests and jump arcs passed.');
