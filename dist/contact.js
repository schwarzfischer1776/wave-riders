// Sweep both posed surfers in a common frame with the player's deck at
// the origin. Axes match the scene: +X right, +Y up, +Z back towards us.
import * as T from './three.module.js';
import {makeSurfer} from './models.js';
const {min,max,abs,sin,cos,atan}=Math;
const V=(x,y,z)=>new T.Vector3(x,y,z),sat=n=>max(0,min(1,n));
const rigs=new Map(),brushLimitG=18;

// A segment and radius per bone, with several strips following the
// rocker and tapered rails. The strips are narrow enough that raising
// one rail can miss a deck but still catch a shin above it.
function collider(skin){
 if(rigs.has(skin))return rigs.get(skin);
 const rig=makeSurfer(skin,true),parts=[];
 function capsule(part,side,mesh,radius,a,b){
   parts.push({part,side,mesh,radius,a,b,start:V(),end:V(),da:V(),db:V(),
     lo:V(),hi:V(),hidden:false});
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
 const result={rig,parts};
 rigs.set(skin,result);return result;
}

// Cache the two endpoints of every segment at the start and end of
// the tick. Bounds include both poses, not just the centre's path.
function sample({rig,parts},finish,lost=0){
 rig.updateMatrixWorld(true);
 for(const p of parts){
   p.hidden=p.part==='arm'&&!!(lost&(p.side<0?1:2));
   if(p.hidden)continue;
   const m=p.mesh.matrixWorld;
   if(!finish){
     p.start.copy(p.a).applyMatrix4(m);p.end.copy(p.b).applyMatrix4(m);
     continue;
   }
   p.da.copy(p.a).applyMatrix4(m);p.db.copy(p.b).applyMatrix4(m);
   p.lo.copy(p.start).min(p.end).min(p.da).min(p.db).addScalar(-p.radius);
   p.hi.copy(p.start).max(p.end).max(p.da).max(p.db).addScalar(p.radius);
   p.da.sub(p.start);p.db.sub(p.end);
 }
}
function pose(player,npc,r,o,p,x,s,t,finish){
 const hero=player.rig,other=npc.rig,yaw=p.npcYaw??o.yaw??0;
 hero.rotation.set(p.pitch??r.pitch??0,-p.angle,p.roll??r.roll??0,'YXZ');
 const flex=p.poseCrouch??r.poseCrouch??((p.crouch??r.crouch??0)+1.6*(p.sink??r.sink??0));
 const glide=p.glide??r.glide??min(1,(p.air??r.air??0)*.7);
 hero.userData.pose(p.steer??r.steer,min(1,flex),glide,t,p.bite??r.bite,p.bank??r.bank,p.airYaw??r.airYaw,p.tremble??r.tremble);
 sample(player,finish,r.lostArms);
 const S=r.surface;
 other.position.set(x-p.x,S(x,s,t)+.08-p.y,p.s-s);
 other.rotation.set(atan((S(x,s+.75,t)-S(x,s-.75,t))/1.5),yaw,
   atan(S(x+.5,s,t)-S(x-.5,s,t))+yaw*.45,'YXZ');
 sample(npc,finish);
}

// Closest points on two finite segments at fraction f. Keep temporaries
// outside the pair loop, including the contact velocity at those points.
const A=V(),B=V(),U=V(),W=V(),D=V(),normal=V(),motion=V(),helper=V();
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

export function surfContact(r,o,prev,ox,os,dt){
 const x0=ox-prev.x,s0=os-prev.s,x1=o.x-r.x,s1=o.s-r.d;
 // A distant surfer never needs a posed rig, water samples or an allocation.
 if(min(x0,x1)>3.2||max(x0,x1)<-3.2||min(s0,s1)>3.2||max(s0,s1)<-3.2)return;
 const player=collider(0),npc=collider(o.skin||1);
 pose(player,npc,r,o,prev,ox,os,r.t-dt,false);
 pose(player,npc,r,o,{x:r.x,s:r.d,y:r.y+r.deckHeight,angle:r.boardAngle},o.x,o.s,r.t,true);
 let first;
 for(const a of player.parts){
   if(a.hidden)continue;
   for(const b of npc.parts){
     const f=sweep(a,b,first?.f??1);
     if(f===undefined||first&&f>=first.f)continue;
     first={a,b,f,normal:normal.clone(),motion:motion.clone(),point:A.clone().addScaledVector(normal,-a.radius)};
   }
 }
 if(!first)return;
 const {a,b,f,point}=first,n=first.normal,v=first.motion.multiplyScalar(1/dt);
 const deck=a.part==='board',otherDeck=b.part==='board',board=deck&&!otherDeck;
 const kind=(deck?'board':'body')+'-'+(otherDeck?'board':'body');
 const armSide=a.part==='arm'?a.side:0;
 const speed=v.length();
 if(board){
   // The blade strikes the NPC. Express contact relative to that surfer,
   // including waterline motion and the rotating edge's vertical speed.
   point.x-=x0+f*(x1-x0);point.z+=s0+f*(s1-s0);
   const y0=r.surface(ox,os,r.t-dt)+.08-prev.y;
   point.y-=y0+f*(npc.rig.position.y-y0);
   const side=Math.sign(-point.x*cos(o.yaw||0)+point.z*sin(o.yaw||0)||v.x||1);
   const impulse=speed,dir=speed>1e-8?v.normalize():n.negate();
   if(dir.lengthSq()<.5)dir.set(0,-1,0);
   return {board,kind,armSide,cutPart:b.part,cutSide:b.side||side,side,speed,impulse,
     g:impulse/(.075*9.81),fraction:f,impactPoint:point,impactDir:dir};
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
 const impulse=closing*1.12*85/(85+r.options.mass)*(armSide?.16:1);
 const g=impulse/(9.81*(.065+.05*abs(n.x)));
 return {board,kind,armSide,g,impulse,speed,side:Math.sign(n.x||-v.x||1),normalX:n.x,normalS:-n.z,
   fraction:f,impactPoint:point,impactDir:n,brush:g<brushLimitG&&(g<6||closing<.52*speed)};
}
