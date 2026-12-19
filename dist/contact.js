// Sweep both posed surfers in a common frame with the player's deck at
// the origin. Axes match the scene: +X right, +Y up, +Z back towards us.
import * as T from './three.module.js';
import {makeSurfer,placeTraffic} from './models.js';
import {trafficMass,cutShare,boardMass,maxKickImpulse} from './ragdoll.js';
const {min,max,abs,sin,cos}=Math;
const V=(x,y,z)=>new T.Vector3(x,y,z),sat=n=>max(0,min(1,n));
const rigs=new Map(),brushLimitG=18;
function segment(part,side,mesh,radius,a,b){
 return {part,side,mesh,radius,a,b,start:V(),end:V(),da:V(),db:V(),
   lo:V(),hi:V(),hidden:false};
}

// A segment and radius per bone, with several strips following the
// rocker and tapered rails. The strips are narrow enough that raising
// one rail can miss a deck but still catch a shin above it.
function collider(skin){
 if(rigs.has(skin))return rigs.get(skin);
 const rig=makeSurfer(skin,true),parts=[];
 function capsule(part,side,mesh,radius,a,b){
   parts.push(segment(part,side,mesh,radius,a,b));
 }
 function bone(part,side,name,radius,a,b){
   capsule(part,side,rig.children.filter(c=>c.name===name)[side>0?1:0],radius,a,b);
 }
 const deck=rig.children[0];
 function strip(x,points){
   for(let i=1;i<points.length;i++){
     const [z0,y0]=points[i-1],[z1,y1]=points[i];
     capsule('board',0,deck,.051,V(x,y0,z0),V(x,y1,z1));
   }
 }
 strip(0,[[-1.177,.145],[-.91,.055],[-.44,.029],[.67,.033],[1.176,.079]]);
 for(const s of [-1,1]){
   strip(s*.088,[[-1.016,.083],[-.55,.032],[.62,.035],[1.093,.067]]);
   strip(s*.176,[[-.756,.047],[0,.029],[.802,.043]]);
   strip(s*.26,[[-.29,.033],[.37,.034]]);
 }
 bone('waist',0,'Board shorts',.145,V(-.072,0,0),V(.072,0,0));
 bone('waist',0,'Sun and swell jersey',.154,V(0,.05,0),V(0,.36,0));
 bone('waist',0,'Sun and swell jersey',.107,V(-.135,.391,0),V(.135,.391,0));
 bone('neck',0,'Windswept hair',.122,V(0,-.071,0),V(0,.077,0));
 for(const side of [-1,1]){
   bone('leg',side,'Shorts and thigh',.102,V(0,.05,0),V(0,.92,0));
   bone('leg',side,'Shin',.059,V(),V(0,1,0));
   bone('leg',side,'Bare foot',.05,V(0,-.028,.02),V(0,-.04,-.11));
 }
 // Test arms last so an exact tie with a leg, chest or deck is never
 // reported as an isolated arm strike.
 for(const side of [-1,1]){
   bone('arm',side,'Sleeve and upper arm',.079,V(),V(0,.98,0));
   bone('arm',side,'Forearm',.05,V(),V(0,1,0));
   bone('arm',side,'Hand',.045,V(),V(0,.125,0));
 }
 const result={rig,parts,across:[V(),V()]};
 rigs.set(skin,result);return result;
}

// Cache the two endpoints of every segment at the start and end of
// the tick. Bounds include both poses, not just the centre's path.
function sample({rig,parts,across},finish,lost=0){
 rig.updateMatrixWorld(true);
 across[+finish].setFromMatrixColumn(rig.matrixWorld,0);
 for(const p of parts){
   p.hidden=p.part==='arm'&&!!(lost&(p.side<0?1:2));
   if(!p.hidden)samplePart(p,finish,p.mesh.matrixWorld);
 }
}
function samplePart(p,finish,m){
 if(!finish){
   p.start.copy(p.a).applyMatrix4(m);p.end.copy(p.b).applyMatrix4(m);
   return;
 }
 p.da.copy(p.a).applyMatrix4(m);p.db.copy(p.b).applyMatrix4(m);
 p.lo.copy(p.start).min(p.end).min(p.da).min(p.db).addScalar(-p.radius);
 p.hi.copy(p.start).max(p.end).max(p.da).max(p.db).addScalar(p.radius);
 p.da.sub(p.start);p.db.sub(p.end);
}
function pose(player,npc,r,o,p,x,s,t,finish){
 const hero=player.rig,other=npc.rig,yaw=p.npcYaw??o.yaw??0;
 hero.rotation.set(p.pitch??r.pitch??0,-p.angle,p.roll??r.roll??0,'YXZ');
 const flex=p.poseCrouch??r.poseCrouch??((p.crouch??r.crouch??0)+1.6*(p.sink??r.sink??0));
 const glide=p.glide??r.glide??min(1,(p.air??r.air??0)*.7);
 hero.userData.pose(p.steer??r.steer,min(1,flex),glide,t,p.bite??r.bite,p.bank??r.bank,p.airYaw??r.airYaw,p.tremble??r.tremble,p.jumpFlex??r.jumpFlex,p.airKick??r.airKick);
 sample(player,finish,r.lostArms);
 placeTraffic(other,{x,s,yaw},r.surface,t,p.s);
 other.position.x-=p.x;other.position.y-=p.y;
 sample(npc,finish,o.lostArms);
}

// Each replay frame keeps its own short immutable shoulder history.
// Sample the posed jersey, including steering, twist and knee bend.
const shoulder=V();
export function sampleWounds(r){
 if(!r.lostArms||r.goreEnabled===false||r.crashAge>=0)return;
 const paths=r.armWounds;
 if(paths.every((path,i)=>!(r.lostArms&(1<<i))||path&&r.t-path[0].time<1/30-1e-8))return;
 const rig=collider(0).rig;
 rig.rotation.set(r.pitch,-r.boardAngle,r.roll,'YXZ');
 rig.userData.pose(r.steer,r.poseCrouch,r.glide,r.t,r.bite,r.bank,r.airYaw,r.tremble,r.jumpFlex,r.airKick);
 const torso=rig.getObjectByName('Sun and swell jersey');
 torso.updateWorldMatrix(true,false);
 r.armWounds=paths.map((path,i)=>{
   if(!(r.lostArms&(1<<i)))return null;
   const side=i?1:-1;
   shoulder.set(.196*side,.422,0).applyMatrix4(torso.matrixWorld);
   const p={time:r.t,side,x:r.x+shoulder.x,s:r.d-shoulder.z,y:r.y+r.deckHeight+shoulder.y,
     vx:r.vx,vs:r.speed*cos(r.heading),vy:r.vy};
   return [p,...(path??[]).filter(old=>r.t-old.time<.9)];
 });
}

// Closest points on two finite segments at fraction f. Keep temporaries
// outside the pair loop, including the contact velocity at those points.
const A=V(),B=V(),U=V(),W=V(),D=V(),normal=V(),motion=V(),helper=V();
let alongA,alongB;
function distance(a,b,f){
 A.copy(a.start).addScaledVector(a.da,f);B.copy(b.start).addScaledVector(b.da,f);
 U.copy(a.end).addScaledVector(a.db,f).sub(A);
 W.copy(b.end).addScaledVector(b.db,f).sub(B);
 D.subVectors(A,B);
 const uu=U.lengthSq(),ww=W.lengthSq(),uw=U.dot(W),ud=U.dot(D),wd=W.dot(D);
 const det=uu*ww-uw*uw;
 let u=det>1e-12?sat((uw*wd-ww*ud)/det):0;
 const w=sat((uw*u+wd)/ww);
 u=sat((uw*w-ud)/uu);
 alongA=u;alongB=w;
 A.addScaledVector(U,u);B.addScaledVector(W,w);
 motion.copy(a.da).lerp(a.db,u).sub(helper.copy(b.da).lerp(b.db,w));
 return normal.subVectors(A,B).length();
}

function sweep(a,b,latest){
 if(a.hi.z<b.lo.z||b.hi.z<a.lo.z||a.hi.x<b.lo.x||b.hi.x<a.lo.x||a.hi.y<b.lo.y||b.hi.y<a.lo.y)return;
 // Conservative advancement. The current separating plane cannot close
 // faster than the fastest pair of endpoints along its normal, even if
 // the rail rotates or the other rider's hand swings across the gap.
 let f=0;
 for(let i=0;i<18;i++){
   const d=distance(a,b,f),gap=d-a.radius-b.radius;
   if(gap<.0004){
     if(d>.00001)normal.multiplyScalar(1/d);
     else normal.copy(motion).negate().normalize();
     return f;
   }
   const closing=max(b.da.dot(normal),b.db.dot(normal))-min(a.da.dot(normal),a.db.dot(normal));
   if(closing<=0)return;
   f+=gap*d/closing;
   if(f>latest)return;
 }
}

// Name the actual capsule in the replay. Use the closest point along
// the board strip so a hit at its tip is distinct from a rail catch.
const labels={'Board shorts':'hips','Sun and swell jersey':'torso','Windswept hair':'head',
 'Shorts and thigh':'thigh',Shin:'shin','Bare foot':'foot',
 'Sleeve and upper arm':'upper arm',Forearm:'forearm',Hand:'hand'};
function partName(p,u){
 if(p.part!=='board')return (p.side<0?'left ':p.side>0?'right ':'')+labels[p.mesh.name];
 const z=p.a.z+u*(p.b.z-p.a.z);
 if(z<-.78)return 'board nose';
 if(z>.82)return 'board tail';
 return p.a.x<-.1?'left rail':p.a.x>.1?'right rail':'board deck';
}

// At the swept instant U and W run from nose to tail along the two
// curved strips. Crossing with each board's rail axis gives the actual
// local deck normal, including pitch, bank and the rise at the nose.
const railAxis=V(),deckNormal=V();
function facing({across},tangent,f){
 railAxis.lerpVectors(across[0],across[1],f);
 return deckNormal.crossVectors(tangent,railAxis).normalize().dot(normal);
}
function underside(player,npc,a,f,dt){
 // A rounded end cap or a parallel overlap cannot knock a board away.
 // The contact normal points from the other board toward our underside.
 const z=a.a.z+alongA*(a.b.z-a.a.z);
 if(abs(z)>=1.1||-normal.dot(motion)<.8*dt)return false;
 // Deep initial overlaps are left over from an earlier graze. Inside
 // them a tiny rocking motion can reverse the apparent contact normal.
 if(f===0&&A.distanceToSquared(B)<.07**2)return false;
 if(facing(player,U,f)<.58||-motion.dot(deckNormal)<.35*dt)return false;
 return facing(npc,W,f)>.38;
}

function firstContact(player,npc,mode,dt,armsChecked=false,armContacts=0,tearOnContact=false){
 let first,graze,arms;
 for(const a of player.parts){
   if(a.hidden)continue;
   for(const b of npc.parts){
     if(b.hidden||mode==='fall'&&b.part==='board')continue;
     const armClash=mode==='body'&&a.part==='arm'&&b.part==='arm';
     if(armClash&&armsChecked)continue;
     // Keep a separate bit for each shoulder and each surfer. Multiple
     // strips or bones in the same pass only load that shoulder once.
     const armBit=mode==='fall'?0:
       a.part==='arm'&&(b.part==='board'||tearOnContact&&b.part!=='arm')?(a.side<0?1:2):
       b.part==='arm'&&(a.part==='board'||tearOnContact&&a.part!=='arm')?(b.side<0?4:8):0;
     if(armBit&armContacts)continue;
     if(mode==='body'&&a.part!=='board'&&b.part!=='board'&&
       !armClash&&!armBit&&(a.mesh.name!=='Sun and swell jersey'||b.mesh.name!=='Sun and swell jersey'))continue;
     const f=sweep(a,b,first?.f??1);
     if(f===undefined||first&&f>first.f)continue;
     const decks=mode==='body'&&a.part==='board'&&b.part==='board';
     const boardKick=decks&&underside(player,npc,a,f,dt);
     const glance=decks&&!boardKick;
     // Never shorten the sweep for a harmless touch. A tail can reach
     // a shin later in this very step. Actual body contact wins a tie.
     if(glance&&graze&&f>=graze.f)continue;
     if(armClash||armBit){
       if(first)continue;
       // A fleeting arm brush must not mask a board or body strike
       // later in the same step, even at a low frame rate.
       if(arms&&(tearOnContact&&armClash!==arms.armClash?armClash:f>=arms.f))continue;
     }
     if(first&&f===first.f&&(!first.boardKick||decks))continue;
     const hit={a,b,f,alongA,alongB,armClash,armBit,boardKick,glance,normal:normal.clone(),motion:motion.clone(),point:A.clone().addScaledVector(normal,-a.radius)};
     if(armClash||armBit)arms=hit;
     else if(glance)graze=hit;
     else first=hit;
   }
 }
 // A yielding arm never shields either rider from a blade in the same step.
 first??=arms;
 if(first&&graze&&graze.f<first.f)first.graze=graze;
 return first??graze;
}

export function surfContact(r,o,prev,ox,os,dt){
 const x0=ox-prev.x,s0=os-prev.s,x1=o.x-r.x,s1=o.s-r.d;
 // A distant surfer never needs a posed rig, water samples or an allocation.
 if(min(x0,x1)>3.2||max(x0,x1)<-3.2||min(s0,s1)>3.2||max(s0,s1)<-3.2)return;
 const player=collider(0),npc=collider(o.skin||1);
 pose(player,npc,r,o,prev,ox,os,r.t-dt,false);
 pose(player,npc,r,o,{x:r.x,s:r.d,y:r.y+r.deckHeight,angle:r.boardAngle},o.x,o.s,r.t,true);
 const first=firstContact(player,npc,r.options.bodyHits?'body':'classic',dt,o.armsChecked,o.armContacts,r.options.tearOnContact);
 if(!first)return;
 const {a,b,f,point,boardKick,glance}=first,n=first.normal,v=first.motion.multiplyScalar(1/dt);
 const deck=a.part==='board',otherDeck=b.part==='board',board=deck&&(!otherDeck||boardKick);
 const kind=(deck?'board':'body')+'-'+(otherDeck?'board':'body');
 const armSide=a.part==='arm'?a.side:0;
 const speed=v.length();
 // Copy the swept contact before changing its reference frame for the
 // impulse solver. The scene's +Z points back down the course.
 const yaw=prev.npcYaw??o.yaw??0;
 function record(hit,kind,speed){
   const {a,b,f,point}=hit;
   return {kind,playerPart:partName(a,hit.alongA),otherPart:partName(b,hit.alongB),
     point:{x:prev.x+f*(r.x-prev.x)+point.x,y:prev.y+f*(r.y+r.deckHeight-prev.y)+point.y,
       s:prev.s+f*(r.d-prev.s)-point.z},
     other:{x:ox+f*(o.x-ox),s:os+f*(o.s-os),yaw:yaw+f*((o.yaw??0)-yaw),skin:o.skin||1,id:o.id,lostArms:o.lostArms||0},
     otherId:o.id,fraction:f,time:r.t-(1-f)*dt,speed};
 }
 const contact=record(first,kind,speed);
 if(glance){
   contact.glance=true;
   return {kind,glance,board,contact,fraction:f};
 }
 // Keep the first harmless graze in the same replay as the deciding
 // contact, even when both were inside one simulation step.
 if(o.grazed)contact.graze=o.grazed;
 else if(first.graze){
   contact.graze=record(first.graze,'board-board',first.graze.motion.length()/dt);
   contact.graze.glance=true;
 }
 if(board&&!first.armBit){
   // Express contact relative to the struck surfer,
   // including waterline motion and the rotating edge's vertical speed.
   point.x-=x0+f*(x1-x0);point.z+=s0+f*(s1-s0);
   const y0=r.surface(ox,os,r.t-dt)+.08;
   const y1=npc.rig.position.y+r.y+r.deckHeight;
   point.y-=(y0-prev.y)+f*(npc.rig.position.y-(y0-prev.y));
   const side=Math.sign(-point.x*cos(o.yaw||0)+point.z*sin(o.yaw||0)||v.x||1);
   if(boardKick){
     // Only the loose 3 kg board takes this impulse. Carry part of the
     // pass forward and send the board out from under the rider's feet.
     const approach=-n.dot(v);
     const dir=v.multiplyScalar(min(.4,1.35*approach/speed)).addScaledVector(n,-.72*approach);
     const lateral=side*.55*dir.length();
     dir.x+=lateral*cos(contact.other.yaw);dir.z-=lateral*sin(contact.other.yaw);
     const impulse=min(maxKickImpulse,dir.length()*boardMass/trafficMass);
     contact.boardKick=true;contact.g=impulse*trafficMass/(boardMass*.075*9.81);
     return {board,boardKick,kind,side,speed,impulse,contact,g:contact.g,fraction:f,
       impactPoint:point,impactDir:dir.normalize(),rig:npc.rig,vx:(o.x-ox)/dt,vy:(y1-y0)/dt};
   }
   // The edge pushes along the contact normal and carries some motion
   // along the cut. Use the same normal restitution as a deck clash.
   // Only the struck section resists the blade. Distribute its impulse
   // over the falling rider, keeping the loose board out of the pulse.
   const approach=-n.dot(v),drag=.32;
   const dir=v.multiplyScalar(drag).addScaledVector(n,drag*approach-1.12*max(0,approach));
   const section=trafficMass*cutShare[b.part],mass=r.options.mass;
   const impulse=dir.length()*mass*section/((mass+section)*trafficMass);
   contact.g=impulse/(.075*9.81);
   return {board,kind,armSide,cutPart:b.part,cutSide:b.side||side,side,speed,impulse,contact,
     g:contact.g,fraction:f,impactPoint:point,impactDir:dir.normalize(),
     rig:npc.rig,vx:(o.x-ox)/dt,vy:(y1-y0)/dt};
 }
 // In a deck clash the two long parallel surfaces may already overlap
 // at t=0. Use the line between their centres for the effective normal,
 // instead of the rocking angle of an individual strip on the deck.
 if(deck&&otherDeck&&abs(v.y)<.25*speed)n.set(-(x0+f*(x1-x0)),0,s0+f*(s1-s0)).normalize();
 if(n.lengthSq()<.5)n.copy(v).negate().normalize();
 if(n.lengthSq()<.5)n.set(0,0,1);
 const closing=max(0,-n.dot(v));
 // An extended arm yields at the elbow and shoulder before the full
 // impulse can transfer to the rider's centre of mass.
 const yields=armSide||first.armBit;
 const impulse=closing*1.12*85/(85+r.options.mass)*(yields?.16:1);
 const g=impulse/(9.81*(.065+.05*abs(n.x)));
 // The first swept pair determines which board cleared the other.
 // An isolated arm still yields at the shoulder under its own load.
 const cutPart=otherDeck&&!deck&&!armSide?a.part:null;
 contact.g=g;
 if(first.armClash||first.armBit){
   const y0=r.surface(ox,os,r.t-dt)+.08,y1=npc.rig.position.y+r.y+r.deckHeight;
   const p=contact.point,other=contact.other;
   const boardArm=!!first.armBit&&(deck||otherDeck),bodyArm=!!first.armBit&&!boardArm;
   if(boardArm)contact.boardArm=true;
   else if(bodyArm)contact.bodyArm=true;
   else contact.armClash=true;
   return {kind,armClash:first.armClash,boardArm,bodyArm,armBit:first.armBit,tear:!!(first.armBit&&r.options.tearOnContact),
     armSide,otherArmSide:b.part==='arm'?b.side:0,side:armSide,g,impulse,speed,contact,
     normalX:n.x,normalS:-n.z,fraction:f,impactPoint:point,impactDir:n,rig:npc.rig,
     otherImpactPoint:V(p.x-other.x,p.y-y0-f*(y1-y0),other.s-p.s),
     vx:(o.x-ox)/dt,vy:(y1-y0)/dt,otherSpeed:(o.s-os)/dt};
 }
 return {board,kind,armSide,cutPart,cutSide:a.side,g,impulse,speed,contact,side:Math.sign(n.x||-v.x||1),normalX:n.x,normalS:-n.z,
   fraction:f,impactPoint:point,impactDir:n,brush:!cutPart&&g<brushLimitG&&(g<6||closing<.52*speed)};
}

// A ragdoll's body transforms stay in its original course frame. Ignore
// the parent group, which the renderer moves to follow the camera.
const fallen=new WeakMap(),matrix=new T.Matrix4();
export function sampleFall(fall,finish){
 let model=fallen.get(fall);
 if(!model){
   model={parts:[],lo:V(),hi:V()};
   for(const p of collider(0).parts){
     if(p.part==='board')continue;
     const body=fall.bodies.find(b=>b.side===p.side&&b.members.some(m=>m.mesh.name===p.mesh.name));
     const mesh=body.members.find(m=>m.mesh.name===p.mesh.name).mesh;
     const piece=segment(p.part,p.side,mesh,p.radius,p.a,p.b);
     piece.body=body;model.parts.push(piece);
   }
   fallen.set(fall,model);
 }
 if(finish){model.lo.setScalar(Infinity);model.hi.setScalar(-Infinity)}
 for(const p of model.parts){
   const object=p.body.object;
   p.hidden=!object.visible;
   if(p.hidden)continue;
   object.updateMatrix();p.mesh.updateMatrix();
   samplePart(p,finish,matrix.multiplyMatrices(object.matrix,p.mesh.matrix));
   if(finish){model.lo.min(p.lo);model.hi.max(p.hi)}
 }
}

// Only the connected section can pass momentum on. A loose hand has
// much less leverage than a shoulder attached to the whole trunk.
export function fallContact(r,fall,o,ox,os,yaw,dt){
 const player=fallen.get(fall),{lo,hi}=player,d=fall.origin;
 if(min(ox,o.x)>hi.x+2||max(ox,o.x)<lo.x-2||d-max(os,o.s)>hi.z+2||d-min(os,o.s)<lo.z-2)return;
 const npc=collider(o.skin||1);
 placeTraffic(npc.rig,{x:ox,s:os,yaw},r.surface,r.t-dt,d);
 const y0=npc.rig.position.y;
 sample(npc,false,o.lostArms);
 placeTraffic(npc.rig,o,r.surface,r.t,d);
 const y1=npc.rig.position.y;
 sample(npc,true,o.lostArms);
 const hit=firstContact(player,npc,'fall');
 if(!hit)return;
 const {a,b,f,point,normal:n}=hit,body=a.body;
 // The fall advances in fixed substeps. Its instantaneous velocity at
 // contact avoids mistaking a short step with no pose update for rest.
 const velocity=V().crossVectors(body.omega,helper.subVectors(point,body.position)).add(body.velocity);
 velocity.addScaledVector(helper.copy(b.da).lerp(b.db,hit.alongB),-1/dt);
 const closing=-n.dot(velocity);
 if(closing<=.05)return;
 const root=fall.age?body.root:body;
 const mass=fall.age?root.connectedMass:body.mass;
 const effective=min(mass,4*body.mass);
 const impulse=1.12*closing*effective/(trafficMass+effective);
 const speed=velocity.length(),g=impulse/(.075*9.81),brush=impulse<1.6;
 const other={x:ox+f*(o.x-ox),s:os+f*(o.s-os),yaw:yaw+f*((o.yaw??0)-yaw),skin:o.skin||1,id:o.id};
 const contact={kind:'body-body',secondary:true,brush,playerPart:partName(a,hit.alongA),
   otherPart:partName(b,hit.alongB),point:{x:point.x,y:point.y,s:d-point.z},
   other,otherId:o.id,fraction:f,time:r.t-(1-f)*dt,speed,g};
 // The chain absorbs most of the reaction. Apply a bounded share at
 // the actual limb so it can fold and load the next joint. Subtract
 // this portion from the shared impulse to preserve total momentum.
 const reaction=impulse*trafficMass,local=min(.32*reaction,9*body.mass);
 const spin=helper.subVectors(point,body.position).clampLength(0,body.radius)
   .cross(n).multiplyScalar(local*body.spin).clampLength(0,10);
 for(let i=0;i<fall.bodies.length;i++){
   const piece=fall.bodies[i];
   if((fall.age?piece.root:piece)!==root)continue;
   const recoil=(reaction-local)/mass+(piece===body?local/body.mass:0);
   piece.velocity.addScaledVector(n,recoil);
   if(piece===body)piece.omega.add(spin);
   if(r.fall!==fall){
     const visible=r.fall.bodies[i];
     visible.velocity.addScaledVector(n,recoil);
     if(piece===body)visible.omega.add(spin);
   }
 }
 point.x-=other.x;point.z-=d-other.s;point.y-=y0+f*(y1-y0);
 return {secondary:true,brush,contact,speed,g,impulse,fraction:f,impactPoint:point,impactDir:n.negate(),
   rig:npc.rig,vx:(o.x-ox)/dt,vy:(y1-y0)/dt};
}
