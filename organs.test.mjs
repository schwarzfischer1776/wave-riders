import assert from 'node:assert/strict';
import * as T from './dist/three.module.js';
import {makeOrgans} from './dist/organs.js';

const parent=new T.Group(),update=makeOrgans(parent),root=parent.children[0];
const hit={kind:'body-board',point:{x:1,y:.7,s:7},time:2,playerPart:'torso',otherPart:'board nose',speed:28,g:25};
const r={d:7,t:2.25,fatal:true,severe:true,wound:{...hit.point},surface:()=>0};
const visible=(context,contact,age=.25)=>{
  update(context,contact,age);
  return root.visible;
};
assert.equal(root.visible,false);
assert.deepEqual(root.children.map(m=>m.name),['Heart','Liver','Intestines']);
for(const mesh of root.children){
  assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
  assert.ok(mesh.geometry.attributes.normal.array.every(Number.isFinite));
}
assert.ok(visible(r,hit));
for(const age of [-1,0,3,Infinity,NaN])assert.equal(visible(r,hit,age),false);
assert.equal(visible(r,null),false);
for(const flags of [{swallowed:true},{severe:false},{fatal:false},{goreEnabled:false}]){
  assert.equal(visible({...r,...flags},hit),false);
}
for(const kind of ['wave','boat'])assert.equal(visible(r,{...hit,kind}),false);
for(const part of ['left shin','right thigh','right foot','left hand','right upper arm','left forearm']){
  assert.equal(visible(r,{...hit,playerPart:part,g:100}),false);
  assert.equal(visible({...r,npcHit:true,fatal:false},{...hit,kind:'board-body',otherPart:part}),false);
}
assert.ok(visible({...r,npcHit:true,fatal:false},{...hit,kind:'board-body',otherPart:'hips'}));
assert.ok(visible(r,{...hit,kind:'board-board',playerPart:'board nose',g:90}));
const late={kind:'secondary',point:hit.point,time:2,g:82,part:'waist',side:1,speed:14};
assert.ok(visible({...r,fatal:false,severe:false},late));
assert.equal(visible(r,{...late,part:'arm'}),false);
assert.equal(visible({...r,goreEnabled:false},late),false);

// Each piece leaves the torso, turns in the air, and settles back into the water.
update(r,hit,.08);
const rotations=root.children.map(m=>m.quaternion.clone());
update(r,hit,.36);
root.children.forEach((m,i)=>{
  assert.ok(m.position.y>r.wound.y&&m.position.distanceTo(new T.Vector3(1,.7,0))<2);
  assert.ok(m.quaternion.angleTo(rotations[i])>1);
});
update(r,hit,1.3);
for(const m of root.children)assert.ok(m.visible&&Math.abs(m.position.y)<.1);
update(r,hit,2.1);
for(const m of root.children)assert.ok(!m.visible||m.position.y<-.12);

// A replay moves the scene origin. Course-space poses at the same age
// must still match a live fall, including after seeking in reverse.
const replay=new T.Group(),seek=makeOrgans(replay);
let calls=0;
const surface=(x,s,t)=>{calls++;return .4*Math.sin(x+.2*s+t)};
function pose(method,group,d,age){
  const context={...r,surface,d,t:hit.time+age,wound:{x:1+age,y:.7,s:7+12*age}};
  calls=0;method(context,hit,age);
  assert.ok(calls<=4);
  return group.children.map(m=>[m.position.x,m.position.y,d-m.position.z,...m.quaternion.toArray()]);
}
const live=pose(update,root,7,.38);
for(const age of [1.55,.1,.76,1.03,1.89])pose(seek,replay.children[0],129,age);
const rewound=pose(seek,replay.children[0],129,.38);
live.forEach((a,i)=>a.forEach((n,j)=>assert.ok(Math.abs(n-rewound[i][j])<1e-10)));
assert.equal(root.children.length,3);
root.children.forEach((m,i)=>assert.equal(m.geometry,replay.children[0].children[i].geometry));
console.log('Organ effects, impact selection, water entry and replay seeking passed.');
