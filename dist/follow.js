// Keep the regular chase camera moving underneath the hit shot. Only
// live animation frames advance the shot clock, never pause or replay.
import * as T from './three.module.js';
import {adjustCamera} from './camera.js';

function ease(value){
 const t=Math.max(0,Math.min(1,value));
 return t*t*(3-2*t);
}
const player=new T.Vector3(),other=new T.Vector3(),back=new T.Vector3(),right=new T.Vector3();
const lens=new T.Vector3(),aim=new T.Vector3(),inverse=new T.Quaternion(),original=new T.Quaternion();
const limit=(n,bound)=>Math.max(-bound,Math.min(bound,n));
const ageOf=(r,hit)=>hit.cameraTime??Math.max(0,r.t-hit.t);
export function shotDuration(options,pov=false){
 return Math.max(.5,options.hitSlow,(pov?options.povEase:options.hitIn)+options.hitOut);
}
const endOf=(r,hit)=>Math.min(shotDuration(r.options,hit.fromPOV),hit.cameraEnd??Infinity);
const returnWeight=(r,hit)=>ease((endOf(r,hit)-ageOf(r,hit))/r.options.hitOut);
const pan=r=>r.options.hitPan/100;
function subjects(r,hit){
 if(hit.secondary){
   player.copy(r.fall.focus);player.z+=r.d-r.fall.origin;
   player.y=Math.max(player.y,r.y+.10);
 }else player.set(r.x,r.y+r.deckHeight+.78,0);
 const fall=hit.fall;
 other.copy(fall.focus).lerp(fall.chest.position,.68);
 other.z+=r.d-fall.origin;
}
export function activeStrike(r){
 if(r.offshore)return;
 const hit=r.strikes.at(-1);
 if(!hit)return;
 if(hit.secondary){
   if(r.crashAge<0||hit.t<r.fall.startTime)return;
 }else if(r.crashAge>=0||hit.lastImpact!==r.lastImpact)return;
 if(ageOf(r,hit)<endOf(r,hit)-1e-9)return hit;
}
export function shotStrength(r,hit){
 return ease(ageOf(r,hit)/(hit.fromPOV?r.options.povEase:r.options.hitIn))*returnWeight(r,hit);
}
function enabled(r,hit,follow,wide,fp){
 if(hit.secondary)return follow&&!(fp&&r.options.povFall);
 return follow||wide&&!fp;
}
export function impactRate(r,follow,wide,fp=false){
 const hit=activeStrike(r);
 if(!hit||!r.options.hitSlow||!enabled(r,hit,follow,wide,fp))return 1;
 const {hitSlow,hitSpeed,hitIn,hitOut}=r.options,t=ageOf(r,hit);
 // Let the first impact read at slow speed even on a long camera move.
 // Finish the recovery with the lens or sooner on a short slowdown.
 const attack=Math.min(.09,.5*hitIn,.25*hitSlow);
 const recovery=Math.min(hitOut,.5*hitSlow);
 const amount=ease(t/attack)*Math.min(ease((hitSlow-t)/recovery),returnWeight(r,hit));
 const speed=hitSpeed/100;
 return amount===1?speed:1-(1-speed)*amount;
}
export function advanceShot(r,dt,follow,wide,fp){
 if(r.offshore)return 1;
 const hit=activeStrike(r);
 if(!hit){
   // Once the riders separate, returning debris cannot restart the shot.
   const last=r.strikes.at(-1);
   if(last)last.cameraTime=Infinity;
   return 1;
 }
 if(!enabled(r,hit,follow,wide,fp)){
   hit.cameraTime=Infinity;return 1;
 }
 hit.fromPOV=!!fp&&!hit.secondary;
 const t=hit.cameraTime=ageOf(r,hit)+dt;
 if(t>=endOf(r,hit)-1e-9){hit.cameraTime=Infinity;return 1}
 // Damp relative motion, not world coordinates. The chase follows the
 // player immediately. The opposing rider can only move the aim by a
 // bounded amount per second, even when ejected across the whole frame.
 subjects(r,hit);
 const offset=other.sub(player),gap=offset.length();
 offset.clampLength(0,5.8);
 if(!hit.cameraOffset)hit.cameraOffset=offset.clone();
 if(!hit.cameraEnd){
   if(gap>6.5){
     // Freeze the last useful framing and ease back once. A loose body
     // bouncing into range again cannot bring back the slow motion.
     hit.cameraEnd=Math.max(t,r.options.hitIn)+r.options.hitOut;
   }else{
     offset.sub(hit.cameraOffset).multiplyScalar(1-Math.exp(-14*dt)).clampLength(0,10*dt);
     hit.cameraOffset.add(offset);
   }
 }
 return impactRate(r,follow,wide,fp);
}

// Feed the same bounded target to the automatic pan and the user lens
// correction. Never scale the saved angle, distance or zoom by hitPan.
const target={fall:{focus:other,chest:{position:other}}};
function frame(r,hit,preview){
 subjects(r,hit);
 if(!preview&&hit.cameraOffset)other.copy(hit.cameraOffset).add(player);
 other.y=Math.max(other.y,r.surface(other.x,r.d-other.z,r.t)+.075);
 other.sub(player).clampLength(0,5.8).add(player);
 target.fall.origin=r.d;target.frame=preview?hit.frame:null;
}
function profile(camera,r,weight){
 other.lerp(player,1-pan(r));
 adjustCamera(camera,r,weight,pan(r)?target:null);
}

export function aimFollow(camera,r,hit,firstPerson,preview=false){
 const portrait=camera.aspect<.86;
 const surface=(x,z)=>r.surface(x,r.d-z,r.t);
 // First-person pullbacks blend the complete target with the live
 // eye pose below. Never orbit through an unrelated saved chase angle.
 const weight=preview||firstPerson?1:shotStrength(r,hit);
 frame(r,hit,preview);
 if(firstPerson){
   // Exterior target for a pullback that begins at the rider's eyes.
   const turn=r.heading*(portrait?.53:.34);
   const distance=(5.25+.57*r.glide)*(portrait?1.27:1);
   const x=r.x-Math.sin(turn)*distance,z=Math.cos(turn)*distance;
   camera.position.set(x,Math.max(r.y+2.51,surface(x,z)+.96),z);
   camera.lookAt(aim.copy(player).addScaledVector(camera.up,.34));
 }
 if(!weight||!pan(r))return adjustCamera(camera,r,weight);
 const move=weight*pan(r);
 original.copy(camera.quaternion);
 back.subVectors(camera.position,player).setY(0).normalize();
 right.crossVectors(camera.up,back);
 const delta=aim.subVectors(other,player);
 const trailing=Math.max(0,delta.dot(back)),side=delta.dot(right);
 const pull=.54+3.18*Math.tanh(trailing/5.5);
 const offset=limit(.64*side+.43*Math.sign(hit.impactDir?.x||1),2.16);
 lens.copy(camera.position).addScaledVector(back,pull).addScaledVector(right,offset);
 lens.y+=.26+.40*pull;
 lens.y=Math.max(lens.y,surface(lens.x,lens.z)+.80);
 camera.position.lerp(lens,move);
 camera.position.y=Math.max(camera.position.y,surface(camera.position.x,camera.position.z)+.55);
 camera.fov+=(2.85+.95*pull)*move;
 camera.updateProjectionMatrix();

 // Bisect the two sight lines in camera space. Bound the pan by the
 // lens in each axis, keeping the player and board inside a phone frame
 // even if the other rider goes behind the lens or off to one side.
 camera.lookAt(player);
 aim.subVectors(other,camera.position).normalize().applyQuaternion(inverse.copy(camera.quaternion).invert());
 const halfHeight=Math.tan(camera.fov*Math.PI/360),denom=Math.max(.4,1-aim.z);
 aim.set(limit(aim.x/denom,Math.min(.21,.38*halfHeight*camera.aspect)),
   limit(aim.y/denom,Math.min(.24,.36*halfHeight)),-1);
 aim.applyQuaternion(camera.quaternion).add(camera.position);
 camera.lookAt(aim);
 camera.quaternion.slerp(original,1-move);
 profile(camera,r,weight);
}

export function aimWide(camera,r,hit,preview=false){
 const weight=preview?1:shotStrength(r,hit);
 if(!weight||!pan(r))return adjustCamera(camera,r,weight);
 frame(r,hit,preview);
 const move=weight*pan(r),gap=other.z-player.z,pull=Math.max(0,gap+1.6)*move;
 camera.position.z+=pull;camera.position.x+=.24*pull;
 const water=r.surface(camera.position.x,r.d-camera.position.z,r.t);
 camera.position.y=Math.max(camera.position.y+.37*pull,water+.75);
 original.copy(camera.quaternion);
 camera.lookAt(r.x,r.y+.64,Math.max(0,gap*.46));
 camera.quaternion.slerp(original,1-move);
 profile(camera,r,weight);
}

const eye=new T.Vector3(),gaze=new T.Quaternion();
// The ordinary helmet pose is recomputed each frame. Blend from it to
// the moving shot, never from last frame's already displaced camera.
export function pullFromPOV(camera,r,hit){
 const t=shotStrength(r,hit);
 if(!t)return 0;
 eye.copy(camera.position);gaze.copy(camera.quaternion);
 const fov=camera.fov;
 aimFollow(camera,r,hit,true);
 // Start gently where nearby objects have the strongest parallax.
 const fraction=t*(.55+.45*t);
 camera.position.lerp(eye,1-fraction);
 camera.quaternion.slerp(gaze,1-t);
 camera.fov=fov+(camera.fov-fov)*t;
 camera.updateProjectionMatrix();
 const p=camera.position;
 const submerged=Math.max(0,r.surface(eye.x,r.d-eye.z,r.t)-eye.y);
 p.y=Math.max(p.y,r.surface(p.x,r.d-p.z,r.t)+.5*fraction-(1-t)*submerged);
 return eye.distanceTo(p);
}

// Keep the lens on the rider's eyes. A departing surfer can turn the
// gaze by at most nine degrees sideways and five degrees vertically.
export function aimPOV(camera,r,hit){
 if(hit.secondary)return;
 const move=shotStrength(r,hit)*pan(r);
 if(!move)return;
 frame(r,hit,false);
 aim.subVectors(other,camera.position).applyQuaternion(inverse.copy(camera.quaternion).invert());
 const depth=Math.max(1.7,-aim.z);
 camera.rotateY(-.157*Math.tanh(aim.x/depth)*move);
 camera.rotateX(.087*Math.tanh(aim.y/depth)*move);
 camera.fov+=7*move;
 camera.updateProjectionMatrix();
}
