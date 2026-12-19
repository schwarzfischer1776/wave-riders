import assert from 'node:assert/strict';
import {Group} from './dist/three.module.js';
import {Ride} from './dist/ride.js';
import {ReplayBuffer,ReplayView} from './dist/replay.js';
import {makeSplash} from './dist/splash.js';

const scene=new Group(),draw=makeSplash(scene);
const foam=scene.getObjectByName('Entry foam'),spray=scene.getObjectByName('Entry spray');
const r=new Ride(false,()=>{},112,{amplitudeM:0,roughness:0,crowd:0});
r.goreEnabled=false;
const buffer=new ReplayBuffer(),view=new ReplayView();
const advance=()=>{r.tick(1/120,{});buffer.capture(r)};

// A clean, charged landing leaves one entry with no preceding injury.
r.beginJump();
for(let i=0;i<80;i++)advance();
r.releaseJump();
for(let i=0;i<240&&!r.entries.length;i++)advance();
assert.equal(r.entries.length,1);
const [landing]=r.entries;
assert.equal(landing.kind,'Landing');assert.equal(landing.time,r.t);assert.equal(r.crashAge,-1);
draw(r);
assert.ok(foam.visible&&spray.visible);assert.equal(foam.geometry.instanceCount,1);
const getOrigin=()=>Array.from(foam.geometry.attributes.origin.array.slice(0,4));
assert.ok(getOrigin().slice(1).every(n=>n===0));
const density=spray.geometry.drawRange.count;
draw({...r,options:{...r.options,spray:0}});
assert.ok(foam.visible&&!spray.visible);
draw({...r,options:{...r.options,spray:600}});
assert.equal(spray.geometry.drawRange.count,density*6);

// The same two draws serve live play, backward seeks and different angles.
for(let i=0;i<24;i++)advance();
draw(r);
const after=getOrigin();
assert.ok(after[2]>0&&Math.abs(after[3]-.2)<1e-6);
const clip={frames:buffer.history,impact:{time:r.t,kind:'wave'},contacts:[],start:buffer.history[0].t,end:r.t,goreEnabled:false};
draw(view.sample(clip,landing.time-.00001));
assert.ok(!foam.visible&&!spray.visible);
draw(view.sample(clip,clip.end));assert.deepEqual(getOrigin(),after);
draw({...r,t:landing.time+2.01});assert.ok(!foam.visible&&!spray.visible);
draw(view.sample(clip,clip.end));assert.deepEqual(getOrigin(),after);

// Neighboring entries from one hit merge into the more energetic fan.
// Replaying a second fall in a long scene keeps fixed GPU buffer sizes.
const stronger={...landing,power:1.45,s:landing.s+.18};
draw({...r,entries:[landing,stronger]});
assert.equal(foam.geometry.instanceCount,1);
assert.ok(Math.abs(foam.geometry.attributes.motion.getZ(0)-stronger.power)<1e-6);
const batch=Array.from({length:60},(_,i)=>({...landing,x:i*2}));
const history=r.entries;
r.collectEntries({splashes:batch});
assert.equal(r.entries.length,48);assert.equal(history.length,1);
draw(r);
assert.equal(foam.geometry.instanceCount,foam.geometry.attributes.origin.count);
assert.equal(spray.geometry.instanceCount,foam.geometry.instanceCount);
draw(new Ride(true));assert.ok(!foam.visible&&!spray.visible);
console.log('Landing foam, spray density, bounded batches and replay seeks passed.');
