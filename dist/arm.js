import {makeSurfer,placeTraffic} from './models.js';
import {Ragdoll,boardMass,trafficMass} from './ragdoll.js';

// Evaluate the opposing shoulder at the same swept contact. The two
// riders exchange equal impulses, but the solver takes velocity change
// per kilogram of rider, excluding the weight of the board.
export function releaseOtherArm(r,o,hit){
 const side=hit.otherArmSide,bit=side<0?1:2;
 if(!(hit.armClash||hit.armBit)||!side||(o.lostArms&bit)||(!hit.tear&&!(hit.impulse>0)))return null;
 const {time:t,other}=hit.contact,{s,yaw}=other;
 const scale=(r.options.mass-boardMass)/trafficMass;
 placeTraffic(hit.rig,other,r.surface,t,s);
 const fall=new Ragdoll(hit.rig);
 const cut=fall.releaseArm(side,{
   npcHit:true,isolatedArm:!!hit.armBit,goreEnabled:true,lostArms:o.lostArms,options:r.options,surface:r.surface,
   d:s,t,yaw,vx:hit.vx,vy:hit.vy,speed:hit.otherSpeed,
   impactPoint:hit.otherImpactPoint,impactDir:hit.impactDir.clone().negate(),
   impactImpulse:hit.impulse*scale,impactG:hit.g*scale
 },hit.tear);
 if(!cut)return null;
 o.lostArms|=bit;
 if(r.goreEnabled!==false){
   fall.advance(r.t-t);
   r.armLosses.push({s,t,side,fall,npc:true,id:o.id,contact:hit.armBit?hit.contact:null});
 }
 return cut.peak;
}

// The pool can hand the same mesh to a different rider on the next
// frame. Swap cached geometry only when the visible injury changes.
export function updateTrafficArms(item,o,goreEnabled){
 const mask=goreEnabled===false?0:o.lostArms||0;
 if((item.userData.lostArms||0)===mask)return;
 item.children[0].geometry=makeSurfer(o.skin,false,mask).children[0].geometry;
 item.userData.lostArms=mask;
}
