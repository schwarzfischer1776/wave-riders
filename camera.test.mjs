import assert from 'node:assert/strict';
import {PerspectiveCamera,Vector3,Matrix4} from './dist/three.module.js';
import {Ride} from './dist/ride.js';
import {makeSurfer,placeTraffic} from './dist/models.js';
import {adjustCamera,previewStrike} from './dist/camera.js';
import {aimFollow,shotStrength} from './dist/follow.js';

function coast(){
 const r=new Ride(false,()=>{},112,{crowd:0,roughness:0,amplitudeM:0,width:100});
 Object.assign(r,{x:-42,t:4,d:100});
 r.traffic=[{x:r.x+1.3,s:r.d-.75,yaw:-.19,skin:3}];
 return r;
}
function chase(r,aspect=16/9){
 const camera=new PerspectiveCamera(aspect<.8?72:62,aspect,.065,570);
 camera.position.set(r.x,r.y+2.51,5.25*(aspect<.86?1.27:1));
 camera.rotation.set(-.21,0,0,'YXZ');
 return camera;
}
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} vs ${b}`);
const state=c=>[...c.position,...c.quaternion,c.fov,c.zoom,...c.projectionMatrix.elements];
const radius=(camera,r)=>camera.position.distanceTo(new Vector3(r.x,r.y+r.deckHeight+.78,0));

// No adjustment to the original chase pose or the boat camera. Slider
// units are degrees, percentages of the orbit radius and optical zoom.
{
 const r=coast(),base=chase(r),distance=radius(base,r);
 const original=state(base);
 for(const w of [0,.013,.37,.59,1]){
   adjustCamera(base,r,w);
   assert.deepEqual(state(base),original);
 }
 const using=overrides=>{
   const camera=chase(r);
   adjustCamera(camera,{...r,options:{...r.options,...overrides}});
   return camera;
 };
 const side=using({camYaw:90});
 near(side.position.z,0);near(side.position.x-r.x,5.25);
 const high=using({camPitch:30});
 near(radius(high,r),distance);
 near(Math.atan2(high.position.y-r.y-r.deckHeight-.78,high.position.z)-
   Math.atan2(2.51-r.deckHeight-.78,5.25),Math.PI/6);
 near(radius(using({camDistance:145}),r),1.45*distance);
 const zoom=using({camZoom:140});
 near(radius(zoom,r),distance);
 near(Math.tan(base.fov*Math.PI/360)/Math.tan(zoom.fov*Math.PI/360),1.4);
 assert.equal(zoom.zoom,1);
 r.offshore=true;r.options.camYaw=70;
 adjustCamera(base,r);
 assert.deepEqual(state(base),original);
}

// Project the actual posed meshes, including hands, fins and both tips.
const point=new Vector3(),transform=new Matrix4();
function inFrame(camera,rig){
 camera.updateMatrixWorld();rig.updateMatrixWorld(true);
 let bound=0;
 rig.traverse(m=>{
   if(!m.isMesh)return;
   transform.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(m.matrixWorld);
   const positions=m.geometry.attributes.position;
   for(let i=0;i<positions.count;i++){
     point.fromBufferAttribute(positions,i).applyMatrix4(transform);
     bound=Math.max(bound,Math.abs(point.x),Math.abs(point.y),Math.abs(point.z));
   }
 });
 assert.ok(bound<1,`Mesh out of frame (${bound})`);
}
const hero=makeSurfer(),npc=makeSurfer(3,true);
{
 const r=coast();
 hero.position.set(r.x,r.y+r.deckHeight,0);hero.userData.pose(0,0,0,r.t);
 placeTraffic(npc,r.traffic[0],r.surface,r.t,r.d);
 const hit=previewStrike(r);
 for(const aspect of [16/9,.46])for(const mode of ['cam','hit'])
 for(const yaw of [-90,-45,0,45,90])for(const pitch of [-15,0,25,55])
 for(const distance of [55,100,175])for(const zoom of [65,100,160]){
   Object.assign(r.options,{[mode+'Yaw']:yaw,[mode+'Pitch']:pitch,
     [mode+'Distance']:distance,[mode+'Zoom']:zoom});
   const camera=chase(r,aspect);
   if(mode==='hit')aimFollow(camera,r,hit,false,true);
   else adjustCamera(camera,r);
   assert.ok(radius(camera,r)>2&&camera.position.y>.6);
   inFrame(camera,hero);
   if(mode==='hit')inFrame(camera,npc);
 }
 assert.equal(r.lastImpact,null);assert.equal(r.strikes.length,0);
}

// The hit profile replaces the normal profile at full strength. Each
// frame starts from the original chase, with no accumulated rotation.
{
 const r=coast(),hit=previewStrike(r);
 Object.assign(r.options,{hitYaw:67,hitPitch:25,hitZoom:130,hitDistance:115,hitSlow:.8});
 const preview=()=>{const cam=chase(r);aimFollow(cam,r,hit,false,true);return state(cam)};
 const original=preview();
 Object.assign(r.options,{camYaw:-65,camPitch:-12,camDistance:85,camZoom:80});
 assert.deepEqual(preview(),original);
 delete hit.frame;
 let previous;
 for(let i=0;i<=100;i++){
   hit.cameraTime=i/120;
   const camera=chase(r);
   aimFollow(camera,r,hit,false);
   if(previous)assert.ok(camera.quaternion.angleTo(previous.quaternion)<.25);
   previous=camera;inFrame(camera,hero);
   if(!shotStrength(r,hit)){
     const normal=chase(r);adjustCamera(normal,r);
     assert.deepEqual(state(camera),state(normal));
   }
 }
 // The first-person cut begins clear of the rider at chase distance.
 hit.cameraTime=.3;
 const eye=chase(r);eye.position.set(r.x,r.y+1.4,0);
 aimFollow(eye,r,hit,true);
 assert.ok(radius(eye,r)>2);inFrame(eye,hero);
}

// A crest between the player and a low, distant lens must not block
// the sight line even when the water under the lens itself is flat.
{
 const r=coast(),cam=chase(r);
 r.surface=(x,s)=>2.4*Math.exp(-(((r.d-s-2.75)/.48)**2));
 Object.assign(r.options,{camDistance:175,camPitch:-15});
 adjustCamera(cam,r);inFrame(cam,hero);
 for(let i=0;i<=100;i++){
   const f=i/100,y=(r.y+r.deckHeight+.78)*(1-f)+cam.position.y*f;
   assert.ok(y>r.surface(r.x,r.d-cam.position.z*f));
 }
}
console.log('Coast chase, hit camera, optical zoom, mesh framing and wave clearance passed.');
