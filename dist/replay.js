// A short, in-memory history of the actual ride. Nothing here ticks the
// live simulation, rerolls traffic, or borrows a mutable physics body.
import * as T from './three.module.js';
import {axis,shore,chop,storm} from './water.js';
import {underwater,setWaterUniforms,copyFall,showFall,fallInfo,injuryHit} from './breakaway.js';
import {markFall} from './stains.js';
import {woundWet} from './impact.js';
import {aimFallPOV} from './pov.js';

const before=3.5,after=1.65,afterDeath=3.5;
const fields=('x y d speed vx vy heading pitch roll steer lean crouch poseCrouch jumpFlex airKick air airYaw airtime bank bite boardAngle '+
 'deckHeight sink glide grip foam surfaceRoll washPressure tremble strain squatLoad chopLoad landingSpeed sinceLanding').split(' ');
const mix=(a,b,f)=>a===b||!Number.isFinite(a)||!Number.isFinite(b)?a:a+(b-a)*f;
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));

// Keep the deciding collision as the start of the sequence. A loose
// limb can hit another surfer later without replacing the original clip.
export function replayEvents(clip){
 const result=[clip.impact,...clip.contacts];
 if(clip.impact.graze?.time>=clip.start)result.push(clip.impact.graze);
 // A surfer can continue after an arm strike and have a different
 // collision within the same recording. Keep the earlier pin for N.
 const seen=new Set(result);
 for(const frame of clip.frames)for(const {contact} of frame.armLosses??[]){
   if(seen.has(contact)||contact.time<clip.start||contact.time>clip.end)continue;
   seen.add(contact);result.push(contact);
 }
 if(clip.goreEnabled)for(const frame of clip.frames)for(const body of frame.bodies){
   const hit=body.model.info?.hit;
   if(!hit)continue;
   for(const e of body.events){
     if(seen.has(e)||(!e.water&&e.time<hit.time+.015)||e.time<=clip.impact.time||e.time>clip.end)continue;
     seen.add(e);
     result.push({...e,own:body.id==='player'});
   }
 }
 return result.sort((a,b)=>a.time-b.time);
}

// Only the transform changes from frame to frame. Keep one independent
// set of mesh offsets per fall, including when a live ragdoll is reused.
function snapshotBody(fall,models,id,r){
 let model=models.get(fall.joints);
 if(!model){
   model=copyFall(fall);models.set(fall.joints,model);model.group.userData.id=id;
   if(r)model.info=fallInfo(r);
 }
 if(model.events?.length!==fall.events.length)model.events=fall.events.slice();
 // Share immutable, roughly 30 Hz torso samples between adjacent frames.
 // Each frame holds its own head, so a seek cannot borrow a later pose,
 // a different victim's path, or a surface edited after the collision.
 const {info,woundTrail}=model,time=fall.time,injury=injuryHit(info,model.events,time);
 if(injury&&time-injury.time>=.035&&
     (!woundTrail||time-woundTrail.time>=1/30)){
   const {x,y,z}=fall.chest.position,s=fall.origin-z;
   const wet=woundWet(fall.surface(x,s,time)-y,time-injury.time);
   model.woundTrail={x,s,time,wet,prev:woundTrail};
 }
 const pose=new Float32Array(fall.bodies.length*7);
 fall.bodies.forEach((b,i)=>{
   b.position.toArray(pose,7*i);b.q.toArray(pose,7*i+3);
 });
 return {model,pose,id,events:model.events,woundTrail:model.woundTrail,
   x:fall.focus.x,y:fall.focus.y,s:fall.origin-fall.focus.z};
}

export class ReplayBuffer{
 constructor(){this.clear()}
 clear(){
   this.history=[];this.clip=null;this.last=null;this.sea=null;this.models=new WeakMap();
 }
 capture(r,riderLook=null){
   if(r.over&&this.clip?.fatal&&this.clip.end>=this.clip.impact.time+afterDeath)return;
   const fresh=r.lastImpact&&r.lastImpact!==this.last;
   const frames=this.history,prev=frames.at(-1);
   if(!fresh&&prev&&(r.t<=prev.t||r.t-prev.t<1/200&&!r.over))return;
   // Pursuit moves the break by editing the last two floats in place.
   const c=r.coast;
   if(!this.sea||this.options!==r.options||this.sea.bands[26]!==c.bands[26]||this.sea.bands[27]!==c.bands[27]){
     this.sea={...c,bands:c.bands.slice()};this.options=r.options;
   }
   const a={t:r.t,coast:this.sea,options:r.options,offshore:r.offshore,lostArms:r.goreEnabled===false?0:r.lostArms,
     crashAge:r.crashAge,crashCount:r.crashCount,entries:r.entries,railSpray:r.railSpray,armWounds:r.armWounds,traffic:[],bodies:[]};
   for(const k of fields)a[k]=r[k];
   // The live ride clears the charge just after handing off to the
   // ragdoll. Interpolate up to the stance it actually captured.
   if(r.crashAge===0&&(r.fall.jumpFlex||r.fall.airKick)){
     a.jumpFlex=r.fall.jumpFlex;a.poseCrouch=r.fall.poseCrouch;a.airKick=r.fall.airKick;
   }
   for(const o of r.traffic){
     if(o.s<r.d-20||o.s>r.d+85||Math.abs(o.x-r.x)>55)continue;
     a.traffic.push({x:o.x,s:o.s,yaw:o.yaw??0,skin:o.skin||1,id:o.id,lostArms:o.lostArms||0});
   }
   if(r.crashAge>=0){
     const player=snapshotBody(r.fall,this.models,'player',r);
     player.rotation=r.fall.povMotion?.rotation.clone();
     // Take the last riding angle into the tumble. The live ride clears
     // the jump and airtime fields as soon as the fall starts.
     player.model.entry??=riderLook?{x:riderLook.x,y:riderLook.y,z:riderLook.z}:
       ridingAngle(prev?.crashAge<0?prev:a,r.surface);
     a.bodies.push(player);
   }
   for(const hit of r.strikes)a.bodies.push(snapshotBody(hit.fall,this.models,hit.id,hit));
   if(r.goreEnabled!==false)for(const loss of r.armLosses){
     const body=snapshotBody(loss.fall,this.models,'arm');body.model.group.userData.owner=loss.npc?loss.id:0;
     a.bodies.push(body);
     // Keep the measured contact, never the live debris or its solver.
     if(loss.contact?.boardArm||loss.contact?.bodyArm){
       const {contact,side,npc,t}=loss;
       (a.armLosses??=[]).push(body.model.loss??={contact,side,npc,t});
     }
   }
   frames.push(a);
   while(frames.length>1&&frames[0].t<a.t-before)frames.shift();
   if(fresh){
     this.last=r.lastImpact;
     this.clip={impact:this.last,fatal:!r.life,goreEnabled:r.goreEnabled!==false,frames:frames.slice(),start:frames[0].t,end:a.t,contacts:[]};
   }else if(this.clip&&this.clip.end<this.clip.impact.time+(this.clip.fatal?afterDeath:after)){
     this.clip.frames.push(a);this.clip.end=a.t;
     if(r.fallContacts?.length>this.clip.contacts.length){
       this.clip.contacts=r.fallContacts.filter(hit=>hit.time>=this.clip.impact.time);
     }
   }
 }
}

const q=new T.Quaternion(),p=new T.Vector3();
function placeBody(root,body,next,f,d,water,intact,injury,events){
 const {model,pose}=body,group=model.group;
 group.children.forEach((limb,i)=>{
   const k=i*7;
   limb.position.fromArray(pose,k);limb.quaternion.fromArray(pose,k+3);
   if(next){
     limb.position.lerp(p.fromArray(next.pose,k),f);
     limb.quaternion.slerp(q.fromArray(next.pose,k+3),f);
   }
 });
 showFall(model,water,intact);
 markFall(group,!!injury,events);
 group.position.z=d-model.origin;
 root.add(group);
}

// The replay renderer reads this surrogate as a ride. Its ocean is
// evaluated at the recorded time and uses the settings from that frame.
export class ReplayView{
 constructor(){
   this.group=new T.Group();this.water=underwater();
   this.effects=[];
   this.ride={review:true,water:{particles:[]},strikes:[],armLosses:[],jolt:0,
     fall:{focus:{},povMotion:{rotation:new T.Quaternion()}},
     phase(s){return s*this.coast.longitudinal},
     center(s,t){return axis(this.phase(s),t)*this.coast.lateral}};
   const r=this.ride;
   r.surface=(x,s,t)=>{
     if(r.offshore)return storm(x,s,t);
     const c=r.coast;
     return shore(x/c.lateral,s*c.longitudinal,t,c.sharpness,c.frequency,c.height,c.rate,c.bands)*c.height+c.roughness*chop(x,s,t);
   };
 }
 sample(clip,time){
   const {frames,impact}=clip,r=this.ride;
   time=clamp(time,clip.start,clip.end);
   let lo=0,hi=frames.length-1;
   while(lo+1<hi){
     const mid=(lo+hi)>>1;
     if(frames[mid].t<=time)lo=mid;else hi=mid;
   }
   if(frames[hi].t<=time)lo=hi;
   const a=frames[lo],b=frames[hi],f=a===b?0:(time-a.t)/(b.t-a.t);
   const contact=Math.abs(time-impact.time)<1e-6?impact:
     impact.graze&&Math.abs(time-impact.graze.time)<1e-6?impact.graze:
     clip.contacts.find(e=>Math.abs(time-e.time)<1e-6)??
     b.armLosses?.find(loss=>Math.abs(time-loss.contact.time)<1e-6)?.contact;
   const source=contact&&a.t===contact.time&&lo>0?frames[lo-1]:a;
   this.impact=impact;r.fatal=clip.fatal;r.goreEnabled=clip.goreEnabled;
   r.npcHit=!impact.boardArm&&(impact.kind==='board-body'||!!impact.boardKick);this.offset=time-impact.time;
   r.swallowed=impact.kind==='wave'&&this.offset>=0;
   r.t=time;r.coast=source.coast;r.options=source.options;r.offshore=a.offshore;
   // The next sample includes crossings between frames. The renderer
   // filters by exact entry time, so spray appears at contact on a seek.
   r.entries=b.entries;
   r.railSpray=b.railSpray;
   r.crashAge=source.crashAge;r.crashCount=source.crashCount;r.lostArms=r.goreEnabled?source.lostArms:0;
   r.armWounds=r.goreEnabled?source.armWounds:null;
   r.armLosses=r.goreEnabled?b.armLosses:null;
   for(const k of fields)r[k]=mix(a[k],b[k],f);
   r.traffic=source.traffic.map(o=>{
     const n=b.traffic.find(v=>v.id===o.id);
     return !n||a===b?o:{...o,x:mix(o.x,n.x,f),s:mix(o.s,n.s,f),yaw:mix(o.yaw,n.yaw,f)};
   });
   // The victim can leave the traffic array during this very step.
   // Show the intact poses and the measured contact before separation.
   if(contact?.other){
     r.traffic=r.traffic.filter(o=>o.id!==contact.otherId);
     r.traffic.push(contact.other);
   }
   this.group.clear();setWaterUniforms(this.water,r);
   this.effects.length=0;
   this.player=this.entry=this.secondaryTarget=this.looseBoard=null;
   const rotation=r.fall.povMotion.rotation.identity();
   this.target=r.traffic.find(o=>o.id===impact.otherId);
   for(const body of source.bodies){
     if(!r.goreEnabled&&body.id==='arm')continue;
     const next=b.bodies.find(v=>v.model===body.model);
     const {info,group,origin}=body.model;
     // Physics can break a joint between captured frames. The event pin
     // and its splash must agree even on a seek to the exact break time.
     const events=next&&next.events.length>body.events.length?
       next.events.filter(e=>e.time<=time):body.events;
     const injury=r.goreEnabled&&injuryHit(info,events,time);
     placeBody(this.group,body,next,f,r.d,this.water,!r.goreEnabled,injury,events);
     if(injury){
       const p=group.getObjectByName('Rider').position;
       this.effects.push({...info,hit:injury,severe:true,t:r.t,d:r.d,surface:r.surface,coast:r.coast,events,
         wound:{x:p.x,y:p.y,s:origin-p.z},woundTrail:body.woundTrail});
     }
     const pos=next?{x:mix(body.x,next.x,f),y:mix(body.y,next.y,f),s:mix(body.s,next.s,f)}:body;
     if(body.id==='player'){
       this.player=group;this.entry=body.model.entry;
       // Interpolate the recorded camera motion, never integrate while
       // seeking. An intact display rebuilds positions only.
       if(body.rotation){
         rotation.copy(body.rotation);
         if(next?.rotation)rotation.slerp(next.rotation,f);
       }
       if(next)r.crashAge=mix(source.crashAge,b.crashAge,f);
       r.fall.focus.y=pos.y;
     }
     else if(body.id===impact.otherId){
       this.target=pos;
       if(impact.boardKick){
         const deck=group.getObjectByName('Shortboard').position;
         this.looseBoard={x:deck.x,y:deck.y,z:deck.z+r.d-origin};
       }
     }
     else if(this.inspection?.secondary&&body.id===this.inspection.otherId)this.secondaryTarget=pos;
   }
   return r;
 }
}

// The settings use whole degrees. Preserve the exact original Side
// framing at its rounded labels, including when only zoom changes.
export function replayCamera(options){
 const read=(n,lo,hi,fallback)=>Number.isFinite(n)?clamp(n,lo,hi):fallback;
 const yaw=read(options?.replayYaw,-180,180,77);
 const pitch=read(options?.replayPitch,-5,85,16);
 const percent=read(options?.replayZoom,65,160,100);
 // aimReplay scales the visible span, so a closer view uses less of it.
 return {angle:{yaw:yaw===77?1.34:yaw*Math.PI/180,pitch:pitch===16?.28:pitch*Math.PI/180},zoom:100/percent};
}

function ridingAngle(r,surface){
 const x=r.x+8*Math.sin(r.heading),s=r.d+8*Math.cos(r.heading);
 const slope=r.airtime?Math.atan2(r.vy,r.speed):
   Math.atan((surface(x,s,r.t)-surface(r.x,r.d,r.t))/8);
 // Match the live camera's YXZ Euler angles for the fall handoff.
 return {y:-r.heading,z:-.21*r.bank,
   x:clamp(.25*r.pitch+.4*slope-.098-.072*r.glide-.11*(r.jumpFlex||0),-.56,.36)};
}

// Replay can move in either direction. Rebuild the eye from the posed
// rider or the recorded head at this instant, without live camera lag.
export function aimReplayPOV(camera,{view,angle,zoom},hero){
 const r=view.ride;
 if(view.player){
   aimFallPOV(camera,r,view.player.getObjectByName('Head'),view.entry);
 }else{
   const head=hero.getObjectByName('Windswept hair');
   head.updateWorldMatrix(true,false);
   camera.position.set(0,.009,-.104).applyMatrix4(head.matrixWorld);
   const look=ridingAngle(r,r.surface);
   camera.rotation.set(look.x,look.y,look.z,'YXZ');
   camera.fov=72+7*clamp((r.speed-18)/31,0,1)+(camera.aspect<.8?10:0);
 }
 // Look around in the head's frame. Zoom changes the lens only, never
 // the eye's location, including when a wave passes over the rider.
 camera.rotateY(angle.yaw);camera.rotateX(angle.pitch);
 camera.fov=360/Math.PI*Math.atan(Math.tan(camera.fov*Math.PI/360)*zoom);
 camera.updateProjectionMatrix();camera.updateMatrixWorld();
 const {x,y,z}=camera.position;
 return y-r.surface(x,r.d-z,r.t);
}

// Frame the pair near impact and follow the affected rider afterwards.
// The orbit stays above the water between the lens and the subject.
export function aimReplay(camera,view,angle,zoom){
 const r=view.ride,boat=r.offshore,hit=view.impact,other=view.target;
 const fallen=r.crashAge>=0;
 const heroY=fallen?r.fall.focus.y:r.y+(boat?.52:r.deckHeight+.78);
 let x=r.x,y=heroY,z=0;
 const follow=r.npcHit&&view.offset>0;
 if(other&&hit.kind!=='wave'){
   const dz=r.d-other.s,dx=other.x-r.x;
   const distance=Math.hypot(dx,dz),span=boat?12:5;
   const weight=clamp((distance-span*.4)/span,0,1);
   const ratio=.5+(follow?.5:-.5)*weight;
   x+=dx*ratio;z+=dz*ratio;
   const otherY=other.y??r.surface(other.x,other.s,r.t)+(boat?.52:.83);
   y=mix(heroY,otherY,ratio);
 }
 const mark=view.inspection??hit;
 // Show the board sliding out from under the surfer. As it drifts
 // away, ease back to the rider instead of chasing a loose board.
 let extra=0;
 if(view.looseBoard&&other){
   const deck=view.looseBoard;
   const gap=Math.hypot(deck.x-other.x,deck.z-(r.d-other.s));
   const w=clamp(view.offset/.16,0,1)*clamp((10-gap)/3,0,1);
   x=mix(x,deck.x,.45*w);z=mix(z,deck.z,.45*w);
   extra=Math.max(0,gap-2)*1.13*w;
 }
 if(view.secondaryTarget){
   const other=view.secondaryTarget,age=r.t-mark.time;
   const w=clamp(age/.14,0,1)*clamp((1.06-age)/.37,0,1);
   x=mix(x,other.x,w);y=mix(y,other.y,w);z=mix(z,r.d-other.s,w);
 }
 const point=mark.point;
 const close=mark===hit ? .45*clamp(1-Math.abs(view.offset)/.12,0,1)
                        : .88*clamp(1-Math.abs(r.t-mark.time)/.24,0,1);
 x=mix(x,point.x,close);y=mix(y,point.y,close);z=mix(z,r.d-point.s,close);
 const surface=(a,b)=>r.surface(a,r.d-b,r.t);
 y=Math.max(y,surface(x,z)+.16);
 // Leave room for both board lengths when looking straight down the
 // course or from above, where the full gap projects into the frame.
 const above=Math.sin(angle.pitch);
 const size=(boat?10.5:5.7+extra)*zoom*(1+.48*above**4);
 const dist=Math.min(size,boat?12:7);
 const side=Math.sin(angle.yaw),back=Math.cos(angle.yaw);
 const dx=side*dist*Math.cos(angle.pitch),dz=back*dist*Math.cos(angle.pitch);
 let lift=dist*Math.sin(angle.pitch);
 for(const k of [.25,.5,.75,1]){
   const minY=surface(x+k*dx,z+k*dz,r.t)+.18+.32*k;
   lift=Math.max(lift,(minY-y)/k);
 }
 camera.position.set(x+dx,y+lift,z+dz);
 camera.lookAt(x,y-.04*dist,z);
 camera.translateY(-.055*dist*above**4);
 camera.fov=360/Math.PI*Math.atan(.38*size/dist*Math.max(1,1.32/camera.aspect));
 camera.updateProjectionMatrix();camera.updateMatrixWorld();
}
