import assert from 'node:assert/strict';
import {Ride} from './dist/ride.js';
import {Ragdoll} from './dist/ragdoll.js';
const h=1/240,t0=12.3;
function start(overrides={}){
 const ride=new Ride(false,()=>{},112,{crowd:0,hipLimit:200,shoulderLimit:200});
 Object.assign(ride,{life:2,t:t0,d:140,x:-6,y:1.75,vy:-2,speed:30,surface:()=>0,
   impactPoint:{x:0,y:.6,z:0},impactDir:{x:0,y:0,z:1},
   impactG:0,impactImpulse:0,goreEnabled:false,...overrides});
 const f=new Ragdoll();f.start(ride);return f;
}
function isolate({kind='Head',clearance=.01,vx=0,vy=-3,vs=0,surface=()=>0}={}){
 const f=start({surface}),b=f.bodies.find(b=>b.kind===kind);
 f.bodies=[b];f.joints=[];
 b.position.set(-6,clearance+b.radius-Math.min(...b.probes.map(p=>p.arm.y)),.8);
 b.velocity.set(vx,vy,-vs);
 return {f,b};
}

// The whole rider hits flat water with no load spike or broken joint.
// Both sides of the body and the board get distinct, ordered entries.
function landing(hz){
 const f=start();
 for(let i=1;i<=hz*2;i++)f.advance(i/hz);
 assert.equal(f.cuts.length,0);
 const first=f.splashes.filter(e=>e.time<t0+.8);
 assert.deepEqual(first.map(e=>e.kind).sort(),f.bodies.map(b=>b.kind).sort());
 assert.equal(first.filter(e=>e.board).length,1);
 for(const [i,e] of f.splashes.entries()){
   assert.ok(Object.isFrozen(e));
   assert.ok(e.time>=t0&&e.time<=f.time&&(!i||e.time>=f.splashes[i-1].time));
   assert.equal(e.s,f.origin-e.z);
   assert.equal(e.y,0);
   assert.ok(e.power>0&&e.power<=1.5&&[e.vx,e.vs,e.x,e.s].every(Number.isFinite));
 }
 return f.splashes;
}
assert.deepEqual(landing(24),landing(120));

// A very shallow, high-speed skim can carry more energy than a slow
// vertical entry. The effect follows the point's world velocity.
const skim=isolate({clearance:.00025,vx:4,vs:48,vy:-.08}).f;
skim.advance(2*h);
const [hit]=skim.splashes;
assert.ok(hit.power>.9&&hit.time>t0&&hit.time<t0+2*h);
assert.equal(hit.vx,4);assert.equal(hit.vs,48);
assert.ok(hit.x>-6&&hit.x<-5.98&&hit.s>139.2&&hit.s<139.41);
const slow=isolate({clearance:.00025,vy:-.08}).f;
slow.advance(2*h);
assert.ok(slow.splashes[0].power>0&&slow.splashes[0].power<hit.power*.1);

// The surface overtakes a stationary body during the very first step.
// A passing crest's measured speed is independent of clamped drag.
const wave=(x,s,t)=>12*(t-t0);
const surge=isolate({clearance:.013,vy:0,surface:wave}).f;
surge.advance(h);
const [crest]=surge.splashes;
assert.ok(crest.time>t0&&crest.time<t0+h&&crest.power>.85);
assert.ok(Math.abs(crest.y-.013)<1e-8);
assert.equal(crest.y,wave(crest.x,crest.s,crest.time));

// A wet start and sustained immersion do not create or repeat bursts.
// A bounce clears the water and then creates a second independent mark.
const submerged=isolate({clearance:-.02,vy:-.3});
submerged.f.advance(.08);
assert.ok(submerged.b.wet&&!submerged.f.splashes.length);
const {f,b}=isolate();
f.advance(.08);
const previous=structuredClone(f.splashes);
assert.ok(b.wet&&previous.length===1);
b.velocity.y=4;
f.advance(.23);
assert.ok(!b.wet);
f.advance(1.3);
assert.equal(f.splashes.length,2);
assert.deepEqual(f.splashes[0],previous[0]);
assert.ok(f.splashes[1].time>t0+.7);

// For identical motion, the torso displaces more water than a hand.
function drop(kind){
 const f=isolate({kind,vy:-7,vs:15}).f;
 f.advance(.025);
 assert.equal(f.splashes.length,1);
 return f.splashes[0];
}
assert.ok(drop('Rider').power>drop('Forearm').power);

// Oscillate the waterline around one probe to exercise bounded storage
// during an extended results screen, keeping the latest entries.
const bob=isolate();
bob.f.surface=(x,s,t)=>bob.b.position.y-bob.b.radius+.03*Math.sin(30*Math.PI*(t-t0)-.7);
bob.f.advance(10);
assert.equal(bob.f.splashes.length,128);
assert.ok(bob.f.splashes.at(-1).time>t0+9.9);
console.log('Water-entry timing, skims, re-entry and bounded history passed.');
