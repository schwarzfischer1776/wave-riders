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
const duration=r=>Math.max(.5,r.options.hitSlow);
function subjects(r,hit){
 if(hit.secondary){
   player.copy(r.fall.focus);player.z+=r.d-r.fall.origin;
   player.y=Math.max(player.y,r.y+.10);
 }else player.set(r.x,r.y+r.deckHeight+.78,0);
 const fall=hit.fall;
 other.copy(fall.focus).lerp(fall.chest.position,.68);
 other.z+=r.d-fall.origin;
}
// Both the lens and the speed recover as the two riders separate. The
// shot ends early when keeping the other surfer would lose our own line.
function remaining(r,hit){
 const time=ageOf(r,hit)/duration(r);
 if(time>=1)return 0;
 subjects(r,hit);
 const gap=other.distanceTo(player);
 return (1-ease((time-.58)/.42))*(1-ease((gap-5.8)/2.7));
}
export function activeStrike(r){
 if(r.offshore)return;
 const hit=r.strikes.at(-1);
 if(!hit)return;
 if(hit.secondary){
   if(r.crashAge<0||hit.t<r.fall.startTime)return;
 }else if(r.crashAge>=0||hit.lastImpact!==r.lastImpact)return;
 if(remaining(r,hit)>0)return hit;
}
export function shotStrength(r,hit){
 return ease(ageOf(r,hit)/Math.min(.22,duration(r)*.33))*remaining(r,hit);
}
export function impactRate(r,follow,wide,fp=false){
 const hit=activeStrike(r);
 if(!hit||!r.options.hitSlow||!follow&&(!wide||fp||hit.secondary))return 1;
 const speed=hit.secondary?.61:follow?.29:.27;
 // Get back to full speed just before the camera settles. Very short
 // or disabled slowdown still leaves a brief, smooth pullback.
 const slow=1-ease((ageOf(r,hit)/r.options.hitSlow-.5)/.5);
 const amount=Math.min(slow,remaining(r,hit));
 if(amount<=.04)return 1;
 if(amount>=1)return speed;
 return 1-(1-speed)*(amount-.04)/.96;
}
export function advanceShot(r,dt,follow,wide,fp){
 const hit=activeStrike(r);
 if(!hit){
   // Once the riders separate, returning debris cannot restart the shot.
   const last=r.strikes.at(-1);
   if(last)last.cameraTime=Infinity;
   return 1;
 }
 if(!follow&&(!wide||fp||hit.secondary)){
   hit.cameraTime=Infinity;return 1;
 }
 hit.cameraTime=ageOf(r,hit)+dt;
 return impactRate(r,follow,wide,fp);
}

export function aimFollow(camera,r,hit,firstPerson,preview=false){
 const portrait=camera.aspect<.86;
 const surface=(x,z)=>r.surface(x,r.d-z,r.t);
 const weight=preview?1:shotStrength(r,hit);
 if(preview)subjects(r,hit);
 if(firstPerson){
   // Cut to the normal chase distance, clear of the helmet, then use
   // the same two-rider framing. The renderer restores the visor view.
   const turn=r.heading*(portrait?.53:.34);
   const distance=(5.25+.57*r.glide)*(portrait?1.27:1);
   const x=r.x-Math.sin(turn)*distance,z=Math.cos(turn)*distance;
   camera.position.set(x,Math.max(r.y+2.51,surface(x,z)+.96),z);
   camera.lookAt(aim.copy(player).addScaledVector(camera.up,.34));
 }
 if(!weight)return adjustCamera(camera,r);
 other.y=Math.max(other.y,surface(other.x,other.z)+.075);
 original.copy(camera.quaternion);
 back.subVectors(camera.position,player).setY(0).normalize();
 right.crossVectors(camera.up,back);
 const delta=aim.subVectors(other,player);
 const trailing=Math.max(0,delta.dot(back)),side=delta.dot(right);
 const pull=.38+2.23*Math.tanh(trailing/5.5);
 const offset=limit(.45*side+.30*Math.sign(hit.impactDir?.x||1),1.52);
 lens.copy(camera.position).addScaledVector(back,pull).addScaledVector(right,offset);
 lens.y+=.18+.40*pull;
 lens.y=Math.max(lens.y,surface(lens.x,lens.z)+.80);
 camera.position.lerp(lens,weight);
 camera.position.y=Math.max(camera.position.y,surface(camera.position.x,camera.position.z)+.55);
 camera.fov+=(2+.95*pull)*weight;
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
 camera.quaternion.slerp(original,1-weight);
 adjustCamera(camera,r,weight,hit);
}
