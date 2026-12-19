// A passive rigid-body chain in metres, kg and seconds. The origin stays
// at the contact distance so all parts see the same moving wave, even as
// the camera follows the rider. No keyframes or steering after impact.
import * as T from './three.module.js';
import {makeSurfer} from './models.js';
const {min,max,abs,sqrt,exp,cos,sin,atan2,PI}=Math;
const V=()=>new T.Vector3(),Q=()=>new T.Quaternion(),clamp=(n,a,b)=>min(b,max(a,n));
const step=1/240,g=9.81;
const tmp=V(),axis=V(),pos=V(),speed=V(),kick=V(),delta=Q(),relative=Q(),target=Q();
let playerRig;

// A cutting rail couples to the struck section before it separates.
// The remaining mass is carried by the pelvis and the opposite limbs.
export const trafficMass=82;
export const boardMass=3;
// Board strikes use the same impulse-per-traffic-mass units as a rail
// strike. Limit the loose board's change of speed to 24 m/s.
export const maxKickImpulse=boardMass*24/trafficMass;
const chestShare=.361,headShare=.080,armShare=.028,forearmShare=.023,thighShare=.099,shinShare=.052;
export const cutShare={waist:chestShare,neck:headShare,arm:armShare+forearmShare,leg:thighShare+shinShare};
const upperShare=chestShare+headShare+2*cutShare.arm;
const jointPart={Rider:'waist',Head:'neck',Arm:'arm',Forearm:'elbow',Leg:'leg',Shin:'knee'};
// Local, filtered loads in g. The trunk carries much more mass per
// joint than a forearm or shin. These extra limits apply only to a
// fatal fall or a struck surfer, never to the four adjustable meters.
const secondaryLimit={waist:21,neck:54,elbow:78,knee:92};

// Mesh origins are the joints of the live posed rig. Keep hands and
// feet on their distal bones, and let the neck and waist yield as well.
function part(rig,group,kind,side,share,radius,length,...names){
 const object=new T.Group();
 object.name=kind+(side<0?' L':side>0?' R':'');group.add(object);
 const members=names.map(name=>{
   const source=rig.children.filter(c=>c.name===name)[side>0?1:0];
   const mesh=new T.Mesh(source.geometry,source.material);
   mesh.name=name;object.add(mesh);
   return {source,mesh};
 });
 return {kind,side,share,radius,length,object,members,position:object.position,q:object.quaternion,
   velocity:V(),omega:V(),shift:V(),probes:[],board:kind==='Shortboard'};
}
function anchor(b){return b.members[0].mesh.position}
function capture(b,kg,velocity){
 const p=b.position;
 b.q.identity();b.wet=false;b.splashed=false;b.omega.set(0,0,0);
 b.velocity.copy(velocity);b.probes.length=0;
 for(const {source,mesh} of b.members)source.matrixWorld.decompose(mesh.position,mesh.quaternion,mesh.scale);
 const m=b.members[0].mesh;
 const bone=b.side!==0;
 const at=(x,y,z)=>V().set(x,y,z).applyQuaternion(m.quaternion).add(m.position);
 if(bone)p.copy(at(0,m.scale.y*(b.members.length>1?.59:.49),0));
 else if(b.kind==='Rider')p.copy(at(0,.255,0));
 else if(b.board)p.copy(at(0,.04,0));
 else p.copy(m.position);
 function probe(point){b.probes.push({arm:point.sub(p),water:null})}
 if(b.board){
   for(const z of [-1,.92])probe(at(0,.06,z));
   for(const x of [-.24,.24])probe(at(x,.015,0));
   probe(at(0,.01,0));
 }else if(bone){
   probe(at(0,.20*m.scale.y,0));probe(at(0,.88*m.scale.y,0));
   if(b.members.length>1)probe(b.members[1].mesh.position.clone());
 }else if(b.kind==='Rider'){
   probe(at(0,.10,0));probe(at(0,.415,0));
 }else probe(p.clone());
 for(const {mesh} of b.members)mesh.position.sub(p);
 b.mass=b.board?boardMass:kg*b.share;
 b.inv=1/b.mass;
 // Mean rotational inertia of a short capsule about a transverse axis.
 b.spin=b.inv/(b.length*b.length/12+.5*b.radius*b.radius);
}
function connect(parent,child,angle,arm=false,limit=0,hinge=false){
 const pivot=anchor(child).clone().add(child.position);
 if(child.kind==='Head')pivot.lerp(parent.position,.23);
 const j={parent,child,arm,part:jointPart[child.kind],side:child.side,limit,angle,hinge,
   anchorA:pivot.clone().sub(parent.position),anchorB:pivot.clone().sub(child.position),
   a:V(),b:V(),bias:V(),inverse:new T.Matrix3(),impulse:V(),axis:V(),broken:false,
   peak:0,load:0,distalMass:child.mass};
 if(hinge){
   const u=V().subVectors(pivot,parent.position).normalize(),v=V().subVectors(child.position,pivot).normalize();
   j.axis.crossVectors(u,v);j.flex=atan2(j.axis.length(),u.dot(v));
   if(j.axis.lengthSq()<1e-7)j.axis.set(1,0,0);
   j.axis.normalize();
 }
 return j;
}
// Change the linear and angular momentum at one point of a body.
function push(b,arm,impulse,scale){
 b.velocity.addScaledVector(impulse,b.inv*scale);
 b.omega.addScaledVector(tmp.crossVectors(arm,impulse),b.spin*scale);
}
// The external impulse belongs to the loose deck. While the feet lose
// their grip, they slide with it and the torso rocks back. Those opposing
// impulses sum to zero. Subtract their moment from the deck's lever so
// the rider does not get a second copy of the contact torque.
function kickBoard(fall){
 const {board,point,kg,chest}=fall;
 board.weight=kg;
 board.offset=V().subVectors(point,board.position).clampLength(0,1.22);
 for(const b of fall.bodies)if(!b.board){
   const share=b.kind==='Shin'?.11:b===chest?-.22:0;
   b.weight=kg*share;
   if(!share)continue;
   b.offset=V();
   board.offset.addScaledVector(b.position,-share);
 }
 // A rail can slide under the striking board. Bound the rotational
 // impulse before the solver distributes it over the contact interval.
 const spin=tmp.crossVectors(board.offset,fall.direction).length()*board.spin*kg*fall.impulse;
 if(spin>14)board.offset.multiplyScalar(14/spin);
}
function prepare(j,h){
 const {parent:A,child:B,a,b}=j;
 a.copy(j.anchorA).applyQuaternion(A.q);
 b.copy(j.anchorB).applyQuaternion(B.q);
 j.impulse.set(0,0,0);
 j.bias.subVectors(B.position,A.position).add(b).sub(a).multiplyScalar(.24/h);
 // Effective mass at the two anchors. Include both lever arms so that
 // a force on the wrist can twist the chest rather than translating it.
 const ma=A.spin,mb=B.spin,d=A.inv+B.inv+ma*a.lengthSq()+mb*b.lengthSq();
 const xy=-ma*a.x*a.y-mb*b.x*b.y,xz=-ma*a.x*a.z-mb*b.x*b.z,yz=-ma*a.y*a.z-mb*b.y*b.z;
 j.inverse.set(d-ma*a.x*a.x-mb*b.x*b.x,xy,xz,
   xy,d-ma*a.y*a.y-mb*b.y*b.y,yz,xz,yz,d-ma*a.z*a.z-mb*b.z*b.z).invert();

 // No restoring pose inside the anatomical range. Elbows and knees
 // bend around the axis captured from the stance at contact.
 relative.copy(A.q).invert().multiply(B.q);
 if(relative.w<0)relative.set(-relative.x,-relative.y,-relative.z,-relative.w);
 axis.set(relative.x,relative.y,relative.z);
 const angle=2*atan2(axis.length(),relative.w);
 if(j.hinge){
   const flex=2*atan2(axis.dot(j.axis),relative.w);
   target.setFromAxisAngle(j.axis,clamp(flex,.035-j.flex,j.angle-j.flex));
 }else if(angle>j.angle)target.setFromAxisAngle(axis.normalize(),j.angle);
 else target.copy(relative);
 delta.copy(target).multiply(relative.invert());
 axis.set(delta.x,delta.y,delta.z).applyQuaternion(A.q).multiplyScalar(.32/h);
 speed.subVectors(B.omega,A.omega);
 if(j.hinge){
   tmp.copy(j.axis).applyQuaternion(A.q);
   const flexRate=speed.dot(tmp);
   speed.addScaledVector(tmp,-flexRate).multiplyScalar(.46).addScaledVector(tmp,.019*flexRate);
 }else speed.multiplyScalar(.012);
 axis.sub(speed).multiplyScalar(1/(ma+mb));
 A.omega.addScaledVector(axis,-ma);B.omega.addScaledVector(axis,mb);
}
function solve(j){
 const {parent:A,child:B,a,b}=j;
 kick.crossVectors(A.omega,a).add(A.velocity).sub(B.velocity)
   .sub(tmp.crossVectors(B.omega,b)).sub(j.bias).applyMatrix3(j.inverse);
 push(A,a,kick,-1);push(B,b,kick,1);
 j.impulse.add(kick);
}
function breakJoint(j,fall){
 j.broken=true;j.time=fall.age;
 j.waist=j.part==='waist';j.neck=j.part==='neck';
 fall.cuts.push(j);
 // Snapshot the attachment point and its speed before the release
 // impulse. Neither moving the body nor reusing it can move this mark.
 const b=j.child;
 pos.copy(j.anchorB).applyQuaternion(b.q);
 speed.crossVectors(b.omega,pos).add(b.velocity);
 pos.add(b.position);
 const event={kind:'secondary',part:j.part,side:j.side,time:fall.startTime+j.time,
   point:{x:pos.x,y:pos.y,s:fall.origin-pos.z},g:j.load,speed:speed.length()};
 // Water loads can travel up the chain. A leg catching the surface can
 // break the waist while the chest itself is still clear of the water.
 if(fall.age>0&&fall.bodies.some(p=>!p.board&&p.wet)){
   event.water=true;event.vx=speed.x;event.vs=-speed.z;
 }
 fall.events.push(event);
}
function checkLoad(j,h,fall){
 // Resolve the accumulated constraint impulse into tension, shear and
 // compression along this limb. Short solver spikes must not tear a joint.
 const axial=j.impulse.dot(axis.copy(j.b).normalize());
 const shear2=max(0,j.impulse.lengthSq()-axial*axial);
 const load=sqrt(.66*shear2+axial*axial*(axial>0?1:.12))/(h*j.distalMass*g);
 j.load+=(load-j.load)*(1-exp(-h/.024));
 j.peak=max(j.peak,j.load);
 if(fall.goreEnabled&&j.load>(j.limit||secondaryLimit[j.part]))breakJoint(j,fall);
}
// A short release pulse opens a gap at the joint that actually failed.
// The two connected sections get opposite momentum. Turn the loose one
// about its own centre of mass so its intact joints move together.
function separate(fall,j,h){
 const age=fall.age-j.time,duration=.075;
 if(age<=0||age>=duration+h)return;
 if(!j.release){
   const strength=clamp(sqrt(j.peak/65),.25,1);
   const outward=V().subVectors(j.child.position,j.parent.position).normalize();
   outward.x+=(j.side||Math.sign(fall.direction.x)||1)*.86;
   outward.y+=1.55;outward.z*=.55;outward.normalize();
   const spin=V().crossVectors(outward,fall.direction);
   if(spin.lengthSq()<.01)spin.set(1,0,0);
   j.release=outward.multiplyScalar(3.2+4.4*strength);
   // Keep the release itself below the weakest remaining joint's
   // centripetal load, using a metre of reach for an outstretched arm.
   let rate=8+9*strength;
   for(const link of fall.joints)if(!link.broken&&link.limit&&link.parent.root===j.child.root)
     rate=min(rate,sqrt(link.limit*g));
   j.tumble=spin.setLength(rate);
 }
 const part=j.child.root,rest=j.parent.root;
 const pulse=.5*(cos(PI*max(0,age-h)/duration)-cos(PI*min(1,age/duration)));
 kick.copy(j.release).multiplyScalar(pulse/(1/part.connectedMass+1/rest.connectedMass));
 pos.set(0,0,0);
 for(const b of fall.bodies)if(b.root===part)pos.addScaledVector(b.position,b.mass/part.connectedMass);
 for(const b of fall.bodies){
   if(b.root===rest)b.velocity.addScaledVector(kick,-1/rest.connectedMass);
   if(b.root!==part)continue;
   b.velocity.addScaledVector(kick,1/part.connectedMass);
   b.velocity.addScaledVector(tmp.crossVectors(j.tumble,axis.subVectors(b.position,pos)),pulse);
   b.omega.addScaledVector(j.tumble,pulse).clampLength(0,38);
 }
}
function integrate(b,h){
 const spin=b.omega.length();
 if(spin>38)b.omega.multiplyScalar(38/spin);
 b.position.addScaledVector(b.velocity,h);
 if(spin>1e-7){
   delta.setFromAxisAngle(axis.copy(b.omega).normalize(),min(spin,38)*h);
   b.q.premultiply(delta).normalize();
 }
}
// A probe crosses the moving surface between two fixed solver samples.
// Retain the course position and velocity at entry, independent of how
// the body moves afterwards or how frequently the renderer draws.
function entryMark(b,fall,probe,depth,h){
 const f=-probe.depth/(depth-probe.depth);
 const x=probe.x+f*(pos.x-probe.x),z=probe.z+f*(pos.z-probe.z);
 const time=fall.time-(1-f)*h,s=fall.origin-z;
 // A fast skim throws spray even when vertical velocity is small.
 // Use the actual change of immersion, before the drag solver limits
 // wave velocity, so an overtaking crest can also drive the burst.
 const approach=(depth-probe.depth)/h;
 const size=b.board?.88:min(1.25,.42+.45*sqrt(b.mass/20)+b.radius);
 const power=min(1.5,size*Math.hypot(approach,.26*speed.x,.26*speed.z)/10);
 return {time,x,y:fall.surface(x,s,time),s,z,vx:speed.x,vs:-speed.z,power,board:b.board,kind:b.kind};
}
function water(b,fall,h){
 const {surface,origin,time}=fall;
 let submerged=0,clear=true,mark;
 for(const probe of b.probes){
   axis.copy(probe.arm).applyQuaternion(b.q);pos.copy(b.position).add(axis);
   const level=surface(pos.x,origin-pos.z,time);
   const depth=level-pos.y+b.radius;
   if(probe.water===null){
     // Starting partly underwater is not an entry. Leave probe.water
     // untouched so the original first-step drag calculation still runs.
     probe.depth=surface(pos.x,origin-pos.z,fall.startTime)-pos.y+b.radius;
     probe.x=pos.x;probe.z=pos.z;
     if(probe.depth>0)b.splashed=true;
   }
   if(depth>-.004)clear=false;
   const waveV=probe.water===null?0:clamp((level-probe.water)/h,-8,8);
   probe.water=level;
   if(depth<=0){
     probe.depth=depth;probe.x=pos.x;probe.z=pos.z;
     continue;
   }
   const fraction=min(1,depth/(2*b.radius));
   submerged+=fraction;
   speed.crossVectors(b.omega,axis).add(b.velocity);
   const entry=speed.y-waveV;
   if(!b.splashed&&probe.depth<=0){
     const candidate=entryMark(b,fall,probe,depth,h);
     if(!mark||candidate.time<mark.time)mark=candidate;
   }
   // Buoyancy and drag act at each wet point, producing torque when
   // just one extremity hits the moving surface.
   const k=b.board?.038:.36,wet=fraction/b.probes.length;
   const damping=1-exp(-h*k*speed.length());
   kick.copy(speed).multiplyScalar(-damping);
   kick.y=(b.board?28:17)*h+min(2,depth)*h*(b.board?128:52)-entry*(1-exp(-h*12));
   kick.multiplyScalar(wet*b.mass);
   push(b,axis,kick,1);
 }
 // Multiple probes describe a single rigid section. All of them must
 // clear the surface before another entry can throw a fresh splash.
 if(clear)b.splashed=false;
 if(mark&&!b.splashed){
   b.splashed=true;
   const events=fall.splashes;
   let i=events.length;
   while(i&&events[i-1].time>mark.time)i--;
   events.splice(i,0,Object.freeze(mark));
   if(events.length>128)events.shift();
 }
 b.wet=submerged>0;
 b.omega.multiplyScalar(exp(-h*(.30+3.1*submerged/b.probes.length)));

}

export class Ragdoll {
 constructor(rig){
   if(!rig){if(!playerRig)playerRig=makeSurfer();rig=playerRig}
   this.rig=rig;this.group=new T.Group();
   const add=(...spec)=>part(rig,this.group,...spec);
   this.board=add('Shortboard',0,0,.045,2.4,'Sunburst shortboard','Leash');
   this.chest=add('Rider',0,chestShare,.154,.55,'Sun and swell jersey');
   this.pelvis=add('Pelvis',0,.155,.137,.35,'Board shorts');
   this.head=add('Head',0,headShare,.121,.27,'Windswept hair');
   this.bodies=[this.board,this.chest,this.pelvis,this.head];
   for(const s of [-1,1])this.bodies.push(
     add('Arm',s,armShare,.065,.335,'Sleeve and upper arm'),
     add('Forearm',s,forearmShare,.052,.36,'Forearm','Hand'),
     add('Leg',s,thighShare,.098,.446,'Shorts and thigh'),
     add('Shin',s,shinShare,.062,.5,'Shin','Bare foot'));
   this.focus=V();this.direction=V();this.point=V();
   this.sensor=V();this.external=V();
 }
 start(r){
   const rig=this.rig;
   if(!r.npcHit){
     rig.position.set(r.x,r.y+r.deckHeight,0);
     rig.rotation.set(r.pitch,-r.boardAngle,r.roll,'YXZ');
     this.poseCrouch=r.poseCrouch??clamp(r.crouch+1.6*r.sink,0,1);
     this.jumpFlex=r.jumpFlex??0;
     this.airKick=r.airKick??0;
     rig.userData.pose(r.steer,this.poseCrouch,r.glide??min(1,r.air*.7),r.t,r.bite,r.bank,r.airYaw,r.tremble,this.jumpFlex,this.airKick);
   }
   rig.updateWorldMatrix(true,true);
   this.origin=r.d;this.startTime=this.time=r.t;this.age=0;this.surface=r.surface;
   this.cuts=[];this.events=[];this.splashes=[];
   this.boardKick=!!(r.npcHit&&(r.boardKick||r.lastImpact?.boardKick));
   this.goreEnabled=r.goreEnabled!==false&&!this.boardKick;
   // Keep the live rider's recovery path independent of the extra motion.
   this.tumble=this.goreEnabled&&!r.swallowed&&(r.npcHit||r.life===0);
   const kg=this.kg=r.npcHit?trafficMass:max(20,(r.options?.mass||85)-boardMass);
   this.sensor.set(0,r.gLoad||1,0);
   const velocity=V().set(r.vx,clamp(r.vy-(r.sinkRate||0),-12,12),-r.speed*cos(r.heading||0));
   this.point.copy(r.impactPoint).add(rig.position);
   this.direction.copy(r.impactDir).normalize();
   // As the board drives through, the moving rail also pushes the upper
   // body ahead. Route its mass share of the forward impulse through the
   // chest. Sideways and downward pressure still act at the cut.
   this.carry=null;
   // Clipping an outstretched arm never drives the chest.
   if(r.npcHit&&!this.boardKick&&!r.isolatedArm){
     const yaw=r.yaw??0,forward=V().set(-sin(yaw),0,-cos(yaw));
     this.carry=forward.multiplyScalar(upperShare*max(0,forward.dot(this.direction)));
   }
   this.impulse=this.boardKick?clamp(r.impactImpulse,0,maxKickImpulse):r.impactImpulse;
   const change=this.boardKick?this.impulse*kg/boardMass:this.impulse;
   this.duration=clamp(change/max(.001,r.impactG*g),.045,.12);
   this.joints=[];
   for(const b of this.bodies){
     capture(b,kg,velocity);
     const missing=r.goreEnabled!==false&&(b.kind==='Arm'||b.kind==='Forearm')&&(r.lostArms&(b.side<0?1:2));
     b.object.visible=!missing;
     if(missing){b.probes.length=0;b.weight=0}
   }
   this.joints.push(connect(this.pelvis,this.chest,.53),connect(this.chest,this.head,.61));
   for(const i of [4,8]){
     const [arm,fore,thigh,shin]=this.bodies.slice(i,i+4);
     const shoulder=connect(this.chest,arm,2.05,true,r.options?.shoulderLimit??56);
     const hip=connect(this.pelvis,thigh,1.38,false,r.options?.hipLimit??72);
     shoulder.distalMass+=fore.mass;hip.distalMass+=shin.mass;
     this.joints.push(shoulder,connect(arm,fore,2.57,true,0,true),hip,connect(thigh,shin,2.46,false,0,true));
   }
   for(const j of this.joints)if(!j.child.object.visible)j.broken=true;
   // A cutting edge severs only the connection it crossed. All other
   // joints, including those on the struck rider, still resolve loads.
   if(this.goreEnabled&&r.cutPart){
     const cut=this.joints.find(j=>j.part===r.cutPart&&(!j.side||j.side===r.cutSide));
     if(cut){
       cut.load=cut.peak=r.impactG;breakJoint(cut,this);
     }
   }
   if(this.boardKick)kickBoard(this);
   else{
     // Spread contact pressure over the nearby anatomy, preserving total
     // impulse. Weight by mass and proximity to the actual strike point.
     let sum=0;
     for(const b of this.bodies){
       if(b.board||!b.object.visible)continue;
       const dist=b.position.distanceToSquared(this.point);
       b.weight=b.mass*(.024+exp(-dist/.103));sum+=b.weight;
       b.offset=V().subVectors(this.point,b.position).clampLength(0,b.radius*.65);
     }
     for(const b of this.bodies)if(!b.board)b.weight*=kg/sum;
   }
   this.centre();this.initial=this.focus.clone();
 }
 releaseArm(side,contact,tearOnContact=false){
   if(contact.goreEnabled===false)return null;
   // Test the isolated arm against the initial strike only. Exclude the
   // hypothetical later splashdown of a full rider who stayed on board.
   this.start(contact);
   const shoulder=()=>this.joints.find(j=>j.arm&&j.limit&&j.side===side);
   const load=shoulder();
   while(this.age<this.duration&&!load.broken)this.tick(step);
   // Still measure the real shoulder load for the HUD and replay when
   // a light contact is enough to release the arm.
   if(!load.broken&&!tearOnContact)return null;
   // Start the flying pieces at contact time, without skipping ahead by
   // the length of the test pulse. Only the elbow remains connected.
   this.start(contact);
   const cut=shoulder();
   cut.peak=cut.load=load.peak;breakJoint(cut,this);
   for(const b of this.bodies)b.object.visible=b.side===side&&(b.kind==='Arm'||b.kind==='Forearm');
   this.bodies=this.bodies.filter(b=>b.object.visible);
   this.joints=this.joints.filter(j=>j.child.object.visible&&!j.broken);
   return cut;
 }
 centre(){
   this.focus.copy(this.chest.position).lerp(this.pelvis.position,.42);
 }
 advance(age){
   while(this.age+step<=age+1e-8)this.tick(step);
   this.centre();
 }
 // Cumulative change in speed from the contact pulse, excluding water
 // and gravity. The striking surfer receives the opposite momentum.
 delivered(){
   return this.age>=this.duration?this.impulse:this.impulse*.5*(1-cos(PI*this.age/this.duration));
 }
 tick(h){
   const before=this.delivered();this.age+=h;this.time=this.startTime+this.age;
   // Only the external contact pulse contributes to the striking board's recoil.
   const pulse=this.delivered()-before;
   // The live meter tracks proper acceleration. Internal impulses
   // cancel, and gravity alone contributes zero felt g in free fall.
   this.external.set(0,0,0);
   for(const b of this.bodies){
     if(!b.object.visible)continue;
     b.velocity.y-=g*h;
     if(!b.board)this.external.addScaledVector(b.velocity,-b.mass);
     if(pulse&&(this.boardKick?b.weight:!b.board)){
       kick.copy(this.direction).multiplyScalar(pulse*b.weight);
       // Weights sum to kg, so the redistribution adds no net impulse.
       if(this.carry)kick.addScaledVector(this.carry,pulse*((b===this.chest?this.kg:0)-b.weight));
       push(b,b.offset,kick,1);
     }
     water(b,this,h);
     if(!b.board)this.external.addScaledVector(b.velocity,b.mass);
   }
   this.sensor.lerp(this.external.multiplyScalar(1/(this.kg*g*h)),1-exp(-h/.035));
   for(const j of this.joints)if(!j.broken)prepare(j,h);
   for(let i=0;i<8;i++)for(const j of this.joints)if(!j.broken)solve(j);
   for(const j of this.joints)if(!j.broken&&(j.limit||this.tumble))checkLoad(j,h,this);
   for(const b of this.bodies)integrate(b,h);
   // Remove residual integration drift in tree order. Keep the centre of
   // mass of each connected chain fixed, including any detached limb.
   for(const b of this.bodies){
     b.root=b;b.shift.set(0,0,0);b.connectedMass=b.mass;
   }
   for(const j of this.joints)if(!j.broken){
     const {parent:A,child:B}=j,root=B.root=A.root;
     pos.copy(j.anchorA).applyQuaternion(A.q).add(A.position)
       .sub(tmp.copy(j.anchorB).applyQuaternion(B.q));
     root.shift.addScaledVector(tmp.subVectors(B.position,pos),B.mass);
     root.connectedMass+=B.mass;
     B.position.copy(pos);
   }
   for(const b of this.bodies)b.position.addScaledVector(b.root.shift,1/b.root.connectedMass);
   if(this.tumble)for(const j of this.cuts)separate(this,j,h);
 }
}
