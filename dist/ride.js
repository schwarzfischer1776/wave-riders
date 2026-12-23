import {axis,washScale,barrelCycle,breakDistance,breakAt,closure,lipReach,brokenFoam,shore,chop,storm,stormPhase,stormSet,foamAt,sat,lineX,lineRadius,linePower} from './water.js';
import {surfContact,sampleFall,fallContact,sampleWounds} from './contact.js';
import {releaseOtherArm} from './arm.js';
import {placeTraffic} from './models.js';
import {Ragdoll} from './ragdoll.js';
import {makeHeadTumble} from './tumble.js';
import {RailWater} from './parcels.js';
import {coastOptions,coastScale,carveBank,vibrationRamp} from './settings.js';
const {sin,cos,min,max,abs,exp,atan2,atan}=Math;
const degree=Math.PI/180, gravity=9.81, referenceMass=85, criticalLoad=75;
const pressTime=.035,kickTime=.09;
// Only an imminent touchdown can displace an already supported skim.
// Longer early-release settings extend the wait before this final stroke.
const landingStroke=.065;
// Extra displacement relative to the original board, spread over a
// 0.9 m² waterplane. At speed, planing lift carries part of the load.
// Limit the rise of lighter riders so the keel still skims the water.
function draft(kg,v){
 const load=kg-referenceMass;
 return (load>0?load/900:load*.00011)/(1+(v/53)**2);
}
export const clamp=(v,l,h)=>max(l,min(v,h));
export const approach=(v,t,k,dt)=>v+(t-v)*(1-exp(-k*dt));
function rng(seed){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}}

// Independent from the renderer. Integrate in short steps to catch crest release and swept contacts.
export class Ride {
 constructor(offshore=false,emit=()=>{},seed=70403,options={}){
   this.offshore=offshore; this.emit=emit; this.random=rng(seed);
   this.options=coastOptions(options);
   if(offshore)this.options.healthMode=0;
   this.coast=coastScale(this.options);
   this.water=offshore?null:new RailWater(this.options.particles);
   this.maxAngle=this.options.angle*degree;
   this.boardAngle=this.heading=this.bank=this.bankRate=0;
   this.airYaw=this.yawRate=this.airDrag=0;
   this.bite=this.railDepth=this.railDrag=this.sideForce=0;
   this.trimHeight=this.deckHeight=.018;this.waterLoad=this.gLoad=1;this.surfaceRoll=0;
   this.sink=this.sinkRate=0;
   this.landingSpeed=0;this.sinceLanding=Infinity;this.grip=1;
   this.limit=offshore?57:this.options.speed/3.6;
   this.strain=this.tremble=this.chopLoad=this.squatLoad=0;
   this.mainSwell=offshore?storm:(x,s,t)=>shore(x/this.coast.lateral,s*this.coast.longitudinal,t,this.coast.sharpness,this.coast.frequency,this.coast.height,this.coast.rate,this.coast.bands)*this.coast.height;
   this.surface=this.wave=offshore?storm:(x,s,t)=>this.mainSwell(x,s,t)+this.coast.roughness*chop(x,s,t);
   this.strikes=[];this.lostArms=0;this.armLosses=[];this.armWounds=[null,null];this.impactG=0;this.brush=false;this.fall=null;
   this.lastImpact=null;this.fallContacts=[];this.nextTrafficId=1;
   this.entries=[];this.railSpray=[];
   this.crashAge=-1;this.impactSpeed=0;this.impactSide=0;this.crashCount=0;this.crashDuration=1.32;
   this.t=0;this.d=0;this.startD=0;this.startT=0;this.edge=0;this.glide=0;
   // Split the *playable* span, including the moving outside boundary.
   this.x=offshore?0:this.startX();
   this.breakGap=Infinity;this.washPressure=this.kneeFlex=0;this.swallowed=false;
   this.linePower=0;
   this.y=this.surface(this.x,0,0);this.speed=offshore?33:min(24,this.limit*.84);
   if(!offshore){this.sink=draft(this.options.mass,this.speed);this.deckHeight-=this.sink}
   this.steer=this.crouch=this.lean=this.vx=this.vy=this.pitch=this.roll=this.air=this.airtime=this.airMax=0;
   this.closing=0;this.foam=this.tube=this.inTube=this.cool=this.stun=this.jolt=this.streak=this.points=this.passes=this.barrels=this.bestAir=0;
   this.health=100;this.lastDamage=0;
   this.life=offshore?3:this.options.healthMode?1:this.options.hearts;
   this.endDistance=null;this.peak=this.speed;this.over=false;this.manual=false;this.emerging=false;this.jumpCd=0;this.next=offshore?64:31; this.traffic=[]; this.serial=0;
   this.charging=this.landingCharge=false;this.charge=this.jumpFlex=0;this.airStroke=null;
   this.wallRun=this.wallPhase=this.wallGrace=this.bestWall=0;
   this.lastBarrel=-100;this.popWindow=0;this.wasGas=false;this.dive=false;this.buildTraffic();
 }
 // Sample the rendered phase at world distance s.
 phase(s){return s*this.coast.longitudinal}
 center(s=this.d,t=this.t){return axis(this.phase(s),t)*this.coast.lateral}
 startX(){
   // The realistic run starts closer, with the whole wall in view.
   if(this.options.realistic)return max(this.coast.left+2,this.center()-7*this.coast.lateral);
   return .5*(this.coast.left+this.center()+4*this.coast.lateral);
 }
 get distance(){return max(0,(this.endDistance??this.d)-this.startD)}
 // A safe roll-in carries the actual board through the moving water.
 // Keep a clear run-up and count only the distance under player control.
 idle(dt){
   const glide=3.3,ds=glide*dt;
   this.t+=dt;this.d+=ds;this.startT=this.t;this.startD=this.d;
   this.speed=this.peak=glide;this.x=this.startX();
   const S=this.surface,x=this.x,d=this.d,t=this.t,y=S(x,d,t);
   this.vy=dt?(y-this.y)/dt:0;this.y=y;
   this.sink=draft(this.options.mass,glide);this.deckHeight=.018-this.sink;
   this.pitch=approach(this.pitch,atan((S(x,d+.8,t)-S(x,d-.8,t))/1.6),7,dt);
   this.surfaceRoll=this.roll=approach(this.roll,clamp(atan(S(x+.5,d,t)-S(x-.5,d,t)),-.62,.62),6,dt);
   for(const o of this.traffic){o.s+=ds;this.advanceRider(o,0)}
   this.next+=ds;
 }
 fastLine(s=this.d,t=this.t){return lineX(this.phase(s),t,this.coast.lateral,this.coast.bands)}
 applySettings(options){
   if(this.offshore)return;
   const prev=this.coast,last=this.options;
   this.options=coastOptions(options);this.coast=coastScale(this.options);
   if(!this.options.chargeJump)this.cancelJump();
   if(!this.options.absorption)this.kneeFlex=0;
   // Rebase the travelling break when changing its speed. An unrelated
   // edit must neither restart the pursuit nor teleport a lip onto the board.
   const old=prev.bands,bands=this.coast.bands;
   if(last.length===this.options.length&&bands[25]>0&&old[27]>=0&&this.coast.height>=.2){
     bands[27]=old[27];bands[26]=old[26]+this.t*(old[25]-bands[25]);
   }else{
     this.breakGap=Infinity;this.washPressure=this.closing=0;
   }
   // The saved profile can change mid-ride. Keep the current mode and
   // starting allowance until the next run, including through recovery.
   const waiting=this.t===this.startT&&this.d===this.startD&&!this.airtime;
   const beforeLaunch=waiting&&!this.emerging&&!this.crashCount&&!this.lastDamage&&this.life===(last.healthMode?1:last.hearts);
   if(!beforeLaunch||options?.hearts==null)this.options.hearts=last.hearts;
   if(!beforeLaunch||options?.healthMode==null)this.options.healthMode=last.healthMode;
   if(beforeLaunch)this.life=this.options.healthMode?1:this.options.hearts;
   if(!this.options.tremor)this.tremble=0;
   if(!this.options.squatVibration||!this.options.vibrationStrength)this.squatLoad=0;
   if(!this.options.roughness)this.chopLoad=0;
   if(this.coast.height<.2)this.closing=this.tube=this.inTube=0;
   if(last.particles!==this.options.particles)this.water.resize(this.options.particles);
   else if(['pushback','width','length','spacing','amplitudeM','roughness','sharpness'].some(k=>last[k]!==this.options[k])
     ||prev.bands.some((v,i)=>v!==this.coast.bands[i]))this.water.reset();
   const oldDraft=this.airtime?0:draft(last.mass,this.speed);
   const ratioSink=last.immersion?this.options.immersion/last.immersion:0;
   this.limit=this.options.speed/3.6;
   this.speed=min(this.limit,this.speed);this.edge=0;
   const newDraft=this.airtime?0:draft(this.options.mass,this.speed);
   // A launch already in progress carries the actual departure height.
   if(!this.airtime&&!this.emerging){
     this.sink=newDraft+(this.sink-oldDraft)*ratioSink;
     this.sinkRate*=ratioSink;
   }
   this.rollBoard(0,0);
   this.maxAngle=this.options.angle*degree;
   const hullAngle=clamp(this.boardAngle-this.airYaw,-this.maxAngle,this.maxAngle);
   this.heading=clamp(this.heading,-this.maxAngle,this.maxAngle);
   const maxYaw=this.options.airAngle*degree;
   if(abs(this.airYaw)>=maxYaw)this.yawRate=0;
   this.airYaw=clamp(this.airYaw,-maxYaw,maxYaw);
   this.boardAngle=hullAngle+this.airYaw;
   this.vx=this.speed*sin(this.heading);
   if(last.width!==this.options.width||last.length!==this.options.length){
     // Rescale around the moving fast line, which can be on either side
     // of zero. Preserve offsets in the pocket and map both edges exactly.
     const fit=(x,s)=>{
       const q=s*prev.longitudinal,from=lineX(q,this.t,prev.lateral,prev.bands);
       const to=this.fastLine(s),dir=x<from?-1:1;
       const span=dir<0?from-prev.left:(axis(q,this.t)+4)*prev.lateral-from;
       const next=dir<0?to-this.coast.left:this.center(s)+4*this.coast.lateral-to;
       const margin=min(2.4,.75*min(span,next)),d=abs(x-from);
       return to+dir*(d<=margin?d:margin+(d-margin)*(next-margin)/(span-margin));
     };
     this.x=fit(this.x,this.d);
     for(const o of this.traffic){o.base=fit(o.base,o.s);o.x=fit(o.x,o.s)}
   }
   this.x=waiting?this.startX():clamp(this.x,this.coast.left,this.center()+4*this.coast.lateral);
   const level=this.surface(this.x,this.d,this.t);
   // Editing the water under a jump must not manufacture a landing.
   this.y=level+(this.airtime?this.air:0);
   this.grip=this.water.measure(this);
   if(last.crowd!==this.options.crowd){
     // Keep the immediate approach clear of new spawns when resuming.
     this.next=this.d+max(31,.85*this.speed);
     const keep=this.options.crowd/max(1,last.crowd);
     this.traffic=this.traffic.filter(o=>o.s<this.next-7&&(keep>=1||keep>0&&this.random()<keep));
     this.buildTraffic();
   }
 }
 buildTraffic(){
   const sea=this.offshore,R=this.random;
   const density=sea?1:this.options.crowd*.01;
   if(!density)return;
   // Below 100%, thin the groups and space them farther apart. Above
   // 100%, add groups without packing the riders closer side by side.
   const fill=min(1,Math.sqrt(density));
   while(this.next<this.d+(sea?335:190)){
     const width=this.options.width;
     // Avoid a pile-up when braking down to the speed of the other surfers.
     if(!sea&&this.traffic.length>=Math.ceil((24+.85*width)*density)){
       this.next=this.d+190;return;
     }
     const n=this.serial++,s=this.next;
     const extra=Math.round((width-20)/15);
     const target=(n%4===0?2:(n>6&&n%3===0?4:3))+extra;
     const count=sea?(n%3===0?2:1):max(1,Math.round(target*fill));
     const gap=(sea?9.5:width*.32)*sin(n*1.63+0.8)+(sea?0:this.coast.left+width*.53);
     const line=sea?0:this.fastLine(s);
     const xs=[];
     for(let j=0;j<count;j++){
       let x,offset;
       if(!sea&&j===0){
         // Riders at the break usually follow a shoulder. Occasionally
         // one crosses the fast line, leaving a gap on either side.
         // The opening face bends across a straight takeoff. Stagger
         // its first two riders on opposite sides of the pocket.
         offset=n===0?3.5:n%6===4?0:(n>1&&n%2?1:-1)*(2.65+R()*.85);
         if(n&&line+offset>this.center(s)+3*this.coast.lateral)offset=-abs(offset);
         x=line+offset;
       }else{
         for(let tries=0;tries<30;tries++){
           x=sea?(R()*32-16):this.coast.left+2.6+R()*(width-3.1);
           if(!sea&&abs(x-line)<4.1)continue;
           if(abs(x-gap)>(sea?3.8:2.15)&&xs.every(a=>abs(a-x)>(sea?6:3.3)))break;
         }
         if(!sea&&abs(x-line)<4.1)continue;
       }
       if(sea&&n===0&&j<2)x=(j?3.5:-5.5)*1.7;
       if(sea&&n===1&&j===0)x=0;
       if(!sea&&!n&&j>0&&abs(x-this.x)<6.5)continue;
       if(xs.some(a=>abs(a-x)<(sea?4:2.3)))continue;
       const seed=R()*6.28, speed=(sea?11:6)+R()*(sea?6:4);
       const o={s:s+(j?R()*(sea?17:8):0),base:x,x,v:speed,seed,skin:1+(n*3+j)%6,done:false,deflect:0,y:0,yaw:0};
       if(!sea){
         if(offset!==undefined)o.lineOffset=offset;
         this.advanceRider(o,0);
         // Moving riders may already occupy this part of the swell.
         if(this.traffic.some(a=>abs(a.s-o.s)<2.7&&abs(a.x-o.x)<1.55))continue;
       }
       o.id=this.nextTrafficId++;
       xs.push(x);
       this.traffic.push(o);
     }
     this.next+=(sea?75:33*count/(target*density))*(0.88+0.35*R())*(1-min(0.24,this.d/9000));
   }
 }
 canJump(){
   return !this.airtime&&!this.emerging&&this.jumpCd<=0&&!this.over&&this.crashAge<0;
 }
 beginJump(){
   if(this.offshore||!this.options.chargeJump)return this.jump();
   // The rider can bend in flight and during landing recovery.
   if(!this.over&&this.crashAge<0)this.charging=true;
 }
 cancelJump(){
   this.charging=this.landingCharge=false;this.charge=this.squatLoad=0;
   // Cancel any unspent push, keeping the visible pose for the ragdoll.
   if(this.airStroke)this.airStroke.charge=0;
 }
 // The stance shortens the legs by up to 20 cm. Even a tap has a
 // small ankle stroke. Measure the actual hull, not the trailing fins.
 get jumpReach(){return .045+.20*this.jumpFlex}
 // Only the active jump squat adds travel. An accelerator tuck, passive
 // knee flex or the animation after release doesn't store a second push.
 get activeSquat(){return this.charging&&this.options.chargeJump&&!this.offshore?this.jumpFlex:0}
 get squatDamping(){return this.activeSquat*this.options.squatDamping*.01}
 get squatTurn(){return this.activeSquat*this.options.squatTurn}
 get squatAir(){return this.activeSquat*this.options.squatAir}
 jumpSupport(){
   if(!this.charging||this.offshore||!this.options.chargeJump||this.over||this.crashAge>=0||
     (this.jumpCd>0&&!this.landingCharge)||this.emerging||this.manual)return 0;
   return this.water.jumpSupport(this,this.jumpReach,this.airtime?pressTime:0);
 }
 // The board moves down relative to the rider during extension, then
 // comes back under the feet. This changes contact without adding a
 // second buoyancy impulse or changing the ballistic centre of mass.
 get jumpDip(){
   if(!this.manual||!this.jumpStroke)return 0;
   const t=(this.t-this.jumpStroke.time)/(3*pressTime);
   return t>=0&&t<1?this.jumpStroke.reach*6.75*t*(1-t)**2:0;
 }
 // The legs kick the loose board back quickly, then draw it under the
 // rider. This pose is independent of the water probes and flight arc.
 get airKick(){
   if(!this.airtime||!this.airStroke)return 0;
   const {time,strength,from}=this.airStroke,age=this.t-time;
   const t=sat(age<kickTime?age/kickTime:1-(age-kickTime)/.28);
   const start=age<kickTime?from:0;
   // The tail sweeps through almost 40 cm. Draw the board back under
   // the rider before touchdown, even on a short hop or a steep dive.
   return min(sat(this.air/.40),start+(strength-start)*t*t*(3-2*t));
 }
 releaseJump(){
   if(!this.charging)return;
   const support=this.jumpSupport(),reach=this.jumpReach,charge=this.charge;
   // On the way back from a crest the nose may touch first. If the
   // board will land during the press, load the legs at impact instead
   // of spending the entire push braking the descent on that one rail.
   const look=min(landingStroke,this.options.earlyRelease*.001);
   const landing=look>0&&support&&this.airtime&&this.airMax>=.18&&charge>0&&
     this.y+(this.vy-.5*gravity*look)*look<=this.surface(
       this.x+this.vx*look,this.d+this.speed*cos(this.heading)*look,this.t+look);
   if(!support||landing){
     const from=this.airKick;
     this.cancelJump();
     if(this.airtime&&!this.offshore&&!this.over&&this.crashAge<0)
       this.airStroke={time:this.t,from,reach,charge,strength:max(from,.34+.66*charge*charge*(3-2*charge))};
     return;
   }
   this.pushJump(charge,reach,support);
 }
 // Water contact is already established, including for a leg stroke
 // that began in the air. Spend the charge and water impulse just once.
 pushJump(charge,reach,support){
   this.airStroke=null;
   const {tapHeight,fullHeight}=this.options;
   // Keep quick presses near the tap height. Convert the charged height
   // to takeoff speed, then add wave motion and rebound exactly once.
   const height=tapHeight+(fullHeight-tapHeight)*charge**2;
   const impulse=Math.sqrt(2*gravity*height)*support;
   this.jumpStroke={time:this.t,reach};
   this.water.pushOff(this,reach,this.options.mass*impulse);
   if(!this.airtime){
     // A nearly spent stroke can cushion the landing without a new arc.
     if(this.sinceLanding===0&&impulse<=this.sinkRate){
       this.sinkRate-=impulse;this.cancelJump();return;
     }
     return this.launchJump(impulse);
   }
   // The existing arc already contains the crest velocity and any
   // downward momentum. Spend one push without restarting airtime.
   this.cancelJump();this.manual=true;this.jumpCd=.78;
   this.vy+=impulse;
   if(this.airMax<.18&&this.vy>0)this.emit('jump');
 }
 jump(liftSpeed=5.4){
   if(!this.canJump())return;
   this.launchJump(liftSpeed);
 }
 launchJump(liftSpeed){
   // Inherit the moving takeoff surface, including when jumping immediately at the start.
   const h=.025;
   const lift=(this.surface(this.x+h*this.vx,this.d+h*this.speed*cos(this.heading),this.t+h)-this.y)/h;
   this.jumpCd=.78;
   if(!this.offshore){
     this.releaseBoard(clamp(lift,-3.6,4.6)+liftSpeed-this.sinkRate,true);
     return;
   }
   this.vy=clamp(lift*.87,-.2,18)+9.2;
   this.bite=this.railDepth=this.railDrag=this.sideForce=0;
   this.manual=true;this.airtime=.001;this.emit('jump');
 }
 // The board's centre relative to its unloaded trim is y - sink. Carry
 // this position into the arc without snapping up to the water surface.
 releaseBoard(vy,manual){
   this.landingCharge=false;
   if(manual)this.cancelJump();
   this.vy=vy;this.manual=manual;this.waterLoad=0;
   this.emerging=this.sink>0;
   if(this.emerging)return;
   this.y-=this.sink;this.air=max(0,-this.sink);
   this.sink=this.sinkRate=0;this.airtime=.001;
   if(manual)this.emit('jump');
 }
 advanceRider(o,dt){
   const sea=this.offshore,c=this.coast;
   o.s+=dt*o.v;
   const phase=o.seed+this.t*(sea?.65:1.14);
   const base=o.lineOffset===undefined?o.base:this.fastLine(o.s)+o.lineOffset;
   const shoulder=!!o.lineOffset;
   o.x=base+sin(phase)*(sea?3.8:shoulder?.68:1.65)+o.deflect;
   o.yaw=-(sea?.16:shoulder?.12:.29)*cos(phase);
   if(!sea)o.x=clamp(o.x,c.left+1.05,this.center(o.s)+3*c.lateral);
 }
 // Measure travel down one face, allowing brief steering corrections
 // but never bridging a jump, another crest or the end of a wave.
 trackWall(x,s,t,side,ds,dt){
   const p=stormPhase(this.x,this.d,this.t);
   const shift=abs(p-stormPhase(x,s,t));
   if(this.airtime||abs(this.x)>21||stormSet(p,this.d,this.t)<.4){
     this.wallRun=this.wallGrace=0;return;
   }
   if(this.wallRun&&abs(p-this.wallPhase)>.92)this.wallRun=this.wallGrace=0;
   if(abs(side)>.45&&shift<.84*dt){
     if(!this.wallRun)this.wallPhase=p;
     this.wallGrace=.31;
   }else this.wallGrace-=dt;
   if(this.wallGrace<=0){this.wallRun=0;return}
   this.wallRun+=ds;
   this.bestWall=max(this.bestWall,this.wallRun);
 }
 // Keep life binary in health mode so the usual fall, recovery and
 // results paths agree about whether the rider can get back up.
 loseHealth(amount){
   this.lastDamage=min(this.health,Math.round(amount));
   this.health-=this.lastDamage;
   this.life=Number(this.health>0);
 }
 // Evaluate a local strike over its short impulse interval using the
 // same joint solver as a fall. A failed shoulder unloads the rider.
 armContact(hit,prev){
   const side=hit.armSide,bit=side<0?1:2;
   if(this.lostArms&bit)return false;
   const fall=new Ragdoll();
   // The shoulder test is gameplay. Always evaluate it, even when the
   // detached limb and its effects are hidden for this ride.
   const pose={...this,goreEnabled:true,poseCrouch:this.poseCrouch,airKick:this.airKick,
     impactPoint:hit.impactPoint,impactDir:hit.impactDir,impactImpulse:hit.impulse,impactG:hit.g};
   if(hit.armBit){
     // At speed a hand may travel a metre between ticks. Start it at the
     // same interpolated pose and time as the measured contact.
     const {point,time,fraction}=hit.contact;
     pose.t=time;pose.x=point.x-hit.impactPoint.x;
     pose.d=point.s+hit.impactPoint.z;pose.y=point.y-hit.impactPoint.y-pose.deckHeight;
     pose.boardAngle=prev.angle+fraction*(pose.boardAngle-prev.angle);
     for(const key of ['pitch','roll','steer','poseCrouch','glide','bite','bank','airYaw','tremble','jumpFlex','airKick'])
       pose[key]=prev[key]+fraction*(pose[key]-prev[key]);
   }
   const cut=fall.releaseArm(side,pose,hit.tear);
   if(!cut)return false;
   this.lastImpact=hit.contact;
   this.lostArms|=bit;
   hit.contact.playerArmLost=true;hit.contact.shoulderG=cut.peak;
   if(this.goreEnabled!==false){
     fall.advance(this.t-pose.t);
     this.armLosses.push({s:pose.d,t:pose.t,side,fall,contact:hit.armBit?hit.contact:null});
   }
   this.impactG=hit.g;this.jolt=.16;
   if(this.options.healthMode){
     const damage=clamp(15+cut.peak/4,25,50);
     // An isolated board or body strike to the arm cannot take the last HP.
     this.loseHealth(hit.armBit?min(this.health-1,damage):damage);
     if(!this.life)return false;
   }
   this.emit('impact',(side<0?'Left':'Right')+' shoulder  ·  '+cut.peak.toFixed(1)+' g');
   return true;
 }
 strikeRider(o,ox,os,oldYaw,dt,hit){
   if(!hit.secondary)this.lastImpact=hit.contact;
   // Start at the swept instant, before the remainder of this step.
   // The surfer inherits their actual travel across the moving wave.
   const f=hit.fraction;
   const strike={x:ox+f*(o.x-ox),s:os+f*(o.s-os),t:this.t-(1-f)*dt,
     yaw:oldYaw+f*((o.yaw??0)-oldYaw),skin:o.skin,id:o.id,npcHit:true,secondary:!!hit.secondary,
     goreEnabled:this.goreEnabled,lastImpact:hit.contact,boardKick:!!hit.boardKick,lostArms:o.lostArms||0,
     vx:hit.vx,vy:hit.vy,speed:(o.s-os)/dt,surface:this.surface,options:this.options,
     cutPart:hit.cutPart,cutSide:hit.cutSide,impactG:hit.g,impactImpulse:hit.impulse,
     impactPoint:hit.impactPoint,impactDir:hit.impactDir,fall:new Ragdoll(hit.rig)};
   placeTraffic(hit.rig,strike,this.surface,strike.t,strike.s);
   strike.fall.start({...strike,d:strike.s});
   this.advanceStrike(strike);
   this.strikes.push(strike);
   o.struck=true;
   if(!hit.secondary)this.emit('strike',hit.boardKick?'Board kicked away':'Board strike');
 }
 advanceStrike(strike){
   const {fall}=strike,prior=fall.delivered();
   fall.advance(this.t-strike.t);
   this.collectEntries(fall);
   // Equal and opposite impulse, spread over the same contact interval.
   // Water supports the vertical reaction once the deck is back down.
   const recoil=(fall.delivered()-prior)*fall.kg/this.options.mass;
   if(recoil<=0||this.crashAge>=0||strike.secondary)return;
   const dir=fall.direction;
   const vx=this.speed*sin(this.heading)-recoil*dir.x;
   const forward=max(0,this.speed*cos(this.heading)+recoil*dir.z);
   this.speed=min(this.limit,Math.hypot(vx,forward));
   this.heading=clamp(atan2(vx,forward),-this.maxAngle,this.maxAngle);
   this.vx=this.speed*sin(this.heading);
   if(this.airtime||this.emerging)this.vy-=recoil*dir.y;
 }
 // Publish small, immutable batches so replay frames can share them.
 // Keep the foam in the water even after a surfer recovers or despawns.
 collectEntries(fall){
   const hits=fall.splashes,last=hits.at(-1);
   if(!last||last===fall.lastPublished)return;
   const first=hits.lastIndexOf(fall.lastPublished)+1;
   fall.lastPublished=last;
   this.entries=this.entries.filter(e=>this.t-e.time<2.1).concat(hits.slice(first)).slice(-48);
 }
 advanceDebris(){
   if(this.strikes.length)this.strikes=this.strikes.filter(hit=>{
     this.advanceStrike(hit);
     // Keep the entire two-second follow-through available for replay,
     // even if the player has already travelled well beyond the impact.
     return this.t-hit.t<2;
   });
   if(!this.armLosses.length)return;
   this.armLosses=this.armLosses.filter(hit=>{
     // Keep the board strike in replay even when the passing rider
     // quickly leaves the chase camera's view.
     if(this.t-hit.t>1.65||(!hit.contact&&this.d-hit.s+hit.fall.cuts[0].child.position.z>12))return false;
     hit.fall.advance(this.t-hit.t);
     this.collectEntries(hit.fall);
     return true;
   });
 }
 // The near end starts to peel once per section when the rider reaches
 // the hollow. From here on only elapsed time advances the lip. Heading,
 // a slow carve or braking can all cost the rider their lead.
 pursuit(phase,t,b,dx){
   const c=this.coast,bands=c.bands,section=Math.floor(barrelCycle(phase,t));
   const velocity=bands[25],enabled=velocity>0&&c.height>=.2;
   if(enabled&&bands[27]!==section&&b>.82&&dx>lipReach(phase,t,bands)+.38&&dx<3.32&&this.air<2.8){
     const lead=clamp(1.35*velocity,14,100);
     bands[26]=this.d-lead-t*velocity;
     bands[27]=section;
   }
   const gap=enabled&&bands[27]===section?breakDistance(phase,t,bands):Infinity;
   // A rider can leave the tube on the beach side or clear the lip in
   // the air. Crossing far behind spent foam is safe again.
   const exposed=b>.48&&dx>-4.05&&this.air<min(5.5,4.35*c.height)&&gap>-18;
   this.breakGap=exposed?gap:Infinity;
   this.closing=exposed?sat(1-gap/max(12,1.10*velocity)):0;
   this.washPressure=exposed?sat(1-gap/max(7,.42*velocity))**1.5:0;
   if(!exposed||gap>0||this.cool>0)return false;
   // Water surges forward through the legs with a broad, low impulse.
   const impulse=clamp(2.5+.13*(velocity-this.speed*cos(this.heading)),2.5,8);
   // This contact ends the step before the usual board-height update.
   // Sample at the impact time so the fall starts on the moving surface.
   const ground=this.surface(this.x,this.d,this.t);
   this.y=this.airtime?max(this.y,ground):ground;
   this.startFall({speed:velocity,side:-1,g:impulse/(.12*gravity),impulse,normalX:-.3,normalS:1,
     impactPoint:{x:0,y:.36,z:.23},impactDir:{x:-.32,y:-.18,z:-1},brush:false},true);
   return true;
 }
 startFall(hit,swallowed=false,source=null){
   this.cancelJump();
   // A cutting edge through a leg, the torso or the head is lethal in
   // either mode. The 75 g threshold applies only to body-first hits.
   const bodyHit=(hit.kind??hit.contact?.kind)?.startsWith('body-');
   const fatal=hit.cutPart||bodyHit&&hit.g>=criticalLoad;
   if(!this.options.healthMode)this.life=fatal?0:max(0,this.life-1);
   else if(this.health>0){ // A shoulder injury may have already spent the last HP.
     if(fatal)this.loseHealth(100);
     else if(swallowed)this.loseHealth(clamp(10+4*hit.impulse,20,40));
     else if(hit.brush)this.loseHealth(clamp(4+.8*hit.g,4,18));
     else this.loseHealth(clamp(15+hit.g,15,95));
   }
   this.streak=0;
   // The surge is sampled once, at the end of the simulation step.
   const p=hit.impactPoint;
   this.lastImpact=swallowed?{kind:'wave',playerPart:'legs',otherPart:'breaking wave',
     point:{x:this.x+p.x,y:this.y+this.deckHeight+p.y,s:this.d-p.z},
     fraction:1,time:this.t,speed:hit.speed,g:hit.g}:hit.contact;
   this.swallowed=swallowed;this.closing=0;this.washPressure=swallowed?1:0;
   this.cutPart=hit.cutPart;this.cutSide=hit.cutSide;
   this.impactSpeed=hit.speed;this.impactSide=hit.side;this.impactG=hit.g;
   this.impactImpulse=hit.impulse;this.impactX=hit.normalX;this.impactS=hit.normalS;
   this.impactPoint=hit.impactPoint;this.impactDir=hit.impactDir;
   this.hitX=this.x;this.brush=hit.brush;
   this.crashAge=0;this.crashCount++;
   this.crashDuration=this.life?(this.brush?.96:1.15+.48*sat(hit.g/55)):3.25;
   if(!this.life)this.endDistance=this.d;
   this.resumeSpeed=this.speed*(this.brush?.82:clamp(1-hit.impulse/max(this.speed,1),.43,.78));
   if(!this.fall)this.fall=new Ragdoll();
   this.fall.start(this);
   this.fall.povMotion=makeHeadTumble();
   // An intact display rig may have different drag after a joint would
   // have failed. Keep the original trajectory for a playable recovery.
   if(this.goreEnabled===false&&this.life){
     this.recoveryFall=new Ragdoll();
     this.recoveryFall.start({...this,goreEnabled:true,poseCrouch:this.poseCrouch,airKick:this.airKick});
   }
   this.jumpFlex=0;
   this.jolt=this.brush?.14:.64;
   this.linePower=this.tube=this.inTube=this.foam=this.air=this.airtime=this.airMax=0;
   this.dive=this.manual=this.emerging=false;
   if(this.strikes.length)this.traffic=this.traffic.filter(rider=>!rider.struck);
   this.fallContacts=[];
   // A recently passed surfer can catch up with the slowing body.
   // Track these contacts separately from completed scoring passes.
   this.fallTargets=new Set(this.traffic.filter(o=>o!==source&&
     (this.lastImpact?.otherId==null||this.lastImpact.otherId!==o.id)));
   this.emit(swallowed?'swallowed':'impact');
 }
 // The moving scene continues through the wipeout. A final hit finishes only
 // after the pieces have landed. Earlier hits respawn at the same moving break.
 advanceCrash(dt){
   this.crashAge+=dt;
   if(this.swallowed)this.washPressure=1-sat((this.crashAge-.24)/1.02);
   // Ease through the first instant of impact in slow motion. The body,
   // other surfers and ocean advance by the same amount of world time.
   dt*=this.brush?.84:.40+.45*sat(this.crashAge/.95);
   this.t+=dt;
   // Follow the inertial body through the fall. Distance and speed now
   // come from the simulated trunk, including water drag after entry.
   const fall=this.recoveryFall??this.fall;
   const check=this.fallTargets.size>0;
   if(check)sampleFall(fall,false);
   this.fall.advance(this.t-this.fall.startTime);
   this.fall.povMotion?.update(this.fall.head.q,this.fall.age,this.options.povTumble);
   this.collectEntries(this.fall);
   if(this.recoveryFall)fall.advance(this.t-fall.startTime);
   if(check)sampleFall(fall,true);
   this.d=fall.origin+fall.initial.z-fall.focus.z;
   this.x=this.hitX+fall.focus.x-fall.initial.x;
   this.speed=Math.hypot(fall.pelvis.velocity.x,fall.pelvis.velocity.z);
   this.jolt*=exp(-7*dt);
   this.y=this.surface(this.x,this.d,this.t);
   this.advanceDebris();
   const prior=this.fallContacts.length;
   for(const o of this.traffic){
     const ox=o.x,os=o.s,yaw=o.yaw??0;
     this.advanceRider(o,dt);
     if(check&&this.fallTargets.has(o)){
       const hit=fallContact(this,fall,o,ox,os,yaw,dt);
       if(hit){
         this.fallTargets.delete(o);o.done=true;
         this.fallContacts.push(hit.contact);
         if(hit.brush)o.deflect=(o.deflect||0)+Math.sign(hit.impactDir.x||o.x-this.x||1)*min(.55,.12+.27*hit.impulse);
         else this.strikeRider(o,ox,os,yaw,dt,hit);
       }
     }
     if(o.s<this.d+1.6)o.done=true;
   }
   if(this.fallContacts.length>prior){
     this.traffic=this.traffic.filter(o=>!o.struck);
     if(this.fallContacts.length>prior+1)this.fallContacts.sort((a,b)=>a.time-b.time);
   }
   if(this.crashAge<this.crashDuration)return;
   if(!this.life){
     if(!this.over){this.over=true;this.emit('over')}
     return;
   }
   this.fallTargets.clear();
   this.recoveryFall=null;
   this.crashAge=-1;this.edge=0;this.glide=0;this.water.reset();
   this.railSpray=[];
   this.kneeFlex=this.washPressure=this.closing=0;
   this.swallowed=false;this.breakGap=Infinity;
   this.strain=this.tremble=this.chopLoad=this.squatLoad=0;
   if(!this.brush)this.lostArms=0;
   this.armWounds=[null,null];
   this.x=clamp(this.x,this.coast.left+1,this.center()+this.coast.lateral*2.7);
   this.y=this.surface(this.x,this.d,this.t);
   this.speed=min(this.limit,max(13,this.resumeSpeed));
   this.boardAngle=this.heading=this.bank=this.bankRate=0;
   this.airYaw=this.yawRate=this.airDrag=0;
   this.bite=this.railDepth=this.railDrag=this.sideForce=0;
   this.trimHeight=this.deckHeight=.018;this.waterLoad=this.gLoad=1;this.surfaceRoll=0;
   this.sink=draft(this.options.mass,this.speed);this.sinkRate=0;this.deckHeight-=this.sink;
   this.landingSpeed=0;this.sinceLanding=Infinity;this.grip=1;
   this.steer=this.lean=this.pitch=this.roll=this.vx=this.vy=this.crouch=0;
   this.cool=this.brush?.65:1.5;this.jolt=0;this.jumpCd=.16;this.buildTraffic();
   if(this.pendingSettings){this.applySettings(this.pendingSettings);this.pendingSettings=null}
 }
 // Positive bank puts the right rail down. Weight transfer has inertia,
 // including on a reversal, when the surfer must first unload the old rail.
 rollBoard(dt,target,boost=0){
   const response=this.options.response*.01;
   // Quicker weight transfer leaves the target bank and the force
   // exchanged with the water at any given bank unchanged.
   const stiffness=(10+5.8*response)*(target*this.bank<=0?1.38:1)*(1+boost*.01);
   this.bankRate+=(stiffness*stiffness*(target-this.bank)-2*stiffness*this.bankRate)*dt;
   this.bank+=this.bankRate*dt;
   this.steer=clamp(this.bank/.65,-1,1);
   // Lower bevel of the 62 cm board. The planing centre rises as it rolls,
   // so the tucked edge sinks several centimetres while the other clears.
   const tilt=abs(sin(this.bank));
   this.trimHeight=.018+.126*tilt*tilt;
   this.deckHeight=this.trimHeight-this.sink-this.jumpDip;
   this.railDepth=max(0,.29*tilt-this.deckHeight-.007*cos(this.bank)-this.air);
 }
 // Load normal to the wave and turning acceleration combine at the feet.
 // The board settles against buoyancy with a damped rebound, so neither
 // the pressure nor the deck height jumps when the load changes.
 immerse(dt,normal,lateral,lift=0){
   const load=Math.hypot(normal,lateral/gravity);
   this.gLoad=approach(this.gLoad,load,15,dt);
   // The launch already inherited the spring velocity. Never apply
   // spring recovery a second time on the way out of the water.
   if(this.emerging||this.airtime)return;
   const scale=this.options.immersion*.01;
   const massRatio=this.options.mass/referenceMass;
   const base=draft(this.options.mass,this.speed);
   // More mass increases draft and landing impulse, not gravity in flight.
   const compression=max(0,this.gLoad-1)*massRatio;
   const loadDepth=(.074+.075*sat(abs(this.bank)/.6))*min(1,Math.sqrt(massRatio))*(1-exp(-.53*compression));
   const target=base+scale*loadDepth;
   // As the wetted area grows it also carries more of the load. Only
   // the short travel of the board and bent legs is free to compress.
   const support=scale*.10*lift/(1+lift/24);
   this.sinkRate+=(280*(target-this.sink)/massRatio-29*this.sinkRate/Math.sqrt(massRatio)-support)*dt;
   this.sink=clamp(this.sink+dt*this.sinkRate,min(base,0),max(0,base)+.148*scale);
 }
 // A wave can support the board, but it can't pull it down after a crest.
 // Sample one shortboard's span along the incoming velocity, advancing the
 // wave clock too. A moving swell can either lift or fall away under us.
 coastContact(dt,gas){
   const v=this.speed,t=this.t-dt,x=this.x,s=this.d;
   const vx=v*sin(this.heading),vs=v*cos(this.heading);
   const h=1.15/max(1,v);
   // The swell supplies the launch tangent. Wind chop still moves the
   // board, and is included when testing clearance above the water.
   const face=this.surface===this.wave?this.mainSwell:this.surface;
   const before=face(x-h*vx,s-h*vs,t-h),after=face(x+h*vx,s+h*vs,t+h);
   const centre=face===this.surface?this.y:face(x,s,t);
   const curvature=(after+before-2*centre)/(h*h);
   // Leg travel is finite. Pressing tuck briefly loads the board, while
   // staying tucked continues to streamline the rider after that pulse.
   const press=gas?17*(1-this.crouch):0;
   const support=gravity+curvature+press;
   const damping=this.squatDamping;
   const load=clamp(support/gravity,0,3.8);
   // Only the upward bump is cushioned. Preserve the deliberate tuck
   // pressure and the actual force needed to leave a falling surface.
   this.waterLoad=approach(this.waterLoad,load-.65*damping*max(0,load-1-press/gravity),10,dt);
   if(support>=0)return;
   // Use a shorter span for velocity so the tangent does not lag a
   // sharp crest, which would otherwise delay release at high frame rates.
   const ds=.12/max(1,v);
   const tangent=(face(x+ds*vx,s+ds*vs,t+ds)-face(x-ds*vx,s-ds*vs,t-ds))/(2*ds);
   // Soften the launch from near-vertical faces at arcade speeds. Ordinary
   // takeoffs (including level or descending ones) keep their exact tangent.
   // Positive sinkRate means the board is still being pressed down.
   // An unloading board carries its upward velocity off the crest.
   const vy=(tangent<=4?tangent:4+3.6*Math.tanh((tangent-4)/3.6))-this.sinkRate;
   // Reject only surface chatter and noses that immediately meet rising
   // water. There is no jump impulse, speed gate or cooldown on a crest.
   const ahead=.075;
   const water=face(x+vx*ahead,s+vs*ahead,t+ahead);
   if(centre+(vy-.5*gravity*ahead)*ahead-water<.006)return;
   const next=this.surface(x+vx*dt,s+vs*dt,this.t);
   if(this.y+(vy-.5*gravity*dt)*dt<=next)return;
   // The legs can extend into a small dip while the rider carries on
   // over it. Compare the projected trajectory from the submerged
   // board, including rebound speed, with the moving water across a
   // short extension stroke. A larger drop still releases at this crest.
   const reach=.22*(this.options.absorption??0)*.01+.20*damping;
   if(reach>0){
     const start=this.y-this.sink;
     let gap=0;
     for(let i=1;i<=3;i++){
       const h=i*ahead;
       const surface=this.surface(x+h*vx,s+h*vs,t+h);
       const clearance=start+(vy-.5*gravity*h)*h-surface;
       if(clearance<=0&&gap>0)break;
       gap=max(gap,clearance);
       if(gap>reach)break;
     }
     if(gap<=reach)return;
   }
   this.releaseBoard(vy,false);
 }
 // The rider twists the board against the torso. While clear of the
 // surface only the aerodynamic side force can bend the flight path.
 twistBoard(dt,drive,shift){
   const dry=this.airtime?1-this.grip:0;
   this.airDrag=0;
   if(!dry&&abs(this.airYaw)+abs(this.yawRate)<.0001){
     this.airYaw=this.yawRate=0;return;
   }
   const limit=this.options.airAngle*degree;
   // Read the button directly. A deep carve can leave the animated
   // lean near 100% for a moment after Shift is released.
   const range=shift?1:this.options.airNormal/100,stop=limit*range;
   const target=drive*stop*dry;
   // Cancel outward rotation at the new stop. The spring brings an
   // already twisted board back smoothly without snapping the pose.
   if(abs(this.airYaw)>=stop&&this.airYaw*this.yawRate>0)this.yawRate=0;
   const twist=drive?1+this.squatAir*.01:1;
   const spring=18*(1-dry)+9.4*this.options.airResponse*.01*dry*twist;
   // Exact damped spring step, including fast reversals at 300% response.
   const delta=this.airYaw-target,rate=this.yawRate+spring*delta,decay=exp(-spring*dt);
   const bound=min(limit,max(stop,abs(this.airYaw)));
   this.airYaw=clamp(target+(delta+dt*rate)*decay,-bound,bound);
   this.yawRate=(this.yawRate-spring*dt*rate)*decay;
   if(!dry)return;
   // Resolve aerodynamic drag into lateral and forward components. At
   // zero steering a twist changes the landing pose alone.
   const cross=sin(this.airYaw),v=this.speed;
   const q=.5*1.225*.24*v*v*dry/this.options.mass;
   const effect=this.options.airSteer*.01;
   const turn=effect*clamp(q*cross*cos(this.airYaw)/max(1,v),-.075,.075);
   this.airDrag=effect*q*cross*cross;
   // Limit new steering, preserving any wider line carried off a crest.
   const headingLimit=max(abs(this.heading),this.maxAngle*range);
   this.heading=clamp(this.heading+turn*dt,-headingLimit,headingLimit);
 }
 releaseRail(dt,drive){
   this.immerse(dt,this.airtime?0:1,0);
   // A rider can set the landing edge even without hydrodynamic force.
   this.rollBoard(dt,this.airtime?drive*carveBank(this.options,this.lean):0);
   this.water.step(dt,this,false);
   this.bite=this.railDepth=this.railDrag=this.sideForce=0;
   this.boardAngle=this.airtime?this.heading+this.airYaw:
     approach(this.boardAngle,this.heading,10,dt);
 }
 carve(dt,drive,brake,side,forward,shift=false){
   const v=this.speed,drift=this.options.drift*.01;
   if(this.edge&&(drive===this.edge||!this.grip)){
     const ds=v*dt,dx=this.edge>0?this.center(this.d+ds,this.t)+4*this.coast.lateral-this.x:0;
     this.heading=clamp(atan2(dx,ds),-this.maxAngle,this.maxAngle);
     return this.releaseRail(dt,drive);
   }
   this.edge=0;
   const right=sin(this.heading),ahead=cos(this.heading);
   const stop=shift?this.maxAngle:this.maxAngle*(this.options.waterNormal/100);
   const room=stop-drive*this.heading;
   // As pressure comes off the rear foot, the rider trims gently back
   // across the board. A high drift setting lets the old line run further.
   const trim=-this.grip*clamp(right*(.58-.31*drift),-.36,.36);
   const target=drive?drive*carveBank(this.options,this.lean)*(this.airtime?1:room>0?max(.38,sat(room/.17)):0):trim;
   // Round the last few metres onto the tangent of the moving wall or
   // beach. A circular arc of radius R needs R*(1-cos(angle)) clearance.
   const wall=this.center(this.d,this.t-dt)+4*this.coast.lateral;
   const edge=right<0?-1:1;
   const gap=edge<0?this.x-this.coast.left:wall-this.x;
   const radius=min(v*.18,this.options.width*.25);
   const near=gap<radius&&v>.01;
   const tangent=near&&edge>0?atan2(this.center(this.d+v*dt,this.t)+4*this.coast.lateral-wall,v*dt):0;
   const angle=near?Math.acos(sat(1-gap/radius)):Math.PI/2;
   const closing=edge*(this.heading-tangent);
   // The centre can rise before the last fin clears. Keep water forces
   // active through those last contacts, independently of torso twist.
   if(!this.grip){
     if(near&&closing>angle)this.heading=clamp(tangent+edge*angle,-this.maxAngle,this.maxAngle);
     return this.releaseRail(dt,drive);
   }
   // Shift release or touchdown can leave us outside the normal range.
   // Ease that excess out with water contact, without enabling a wider
   // turn on the opposite side or changing the free-flight trajectory.
   const excess=abs(this.heading)-stop;
   const limit=excess>0?stop+max(0,excess-dt*this.grip*min(3,.55+8*excess)):stop;
   const low=this.heading<0?-limit:-stop,high=this.heading>0?limit:stop;
   const cushion=near?sat((closing-angle+.18)/.18)*sat(closing/.53):0;
   // Keep passive trim and automatic wall correction at their normal rate.
   this.rollBoard(dt,target-(target+edge*.43)*cushion,drive?this.squatTurn*(1-cushion):0);

   this.water.step(dt,this);
   this.sideForce=this.water.lateral;
   this.railDrag=this.water.drag;
   this.immerse(dt,this.waterLoad,this.sideForce,this.water.lift);
   this.bite=sat(abs(this.sideForce)/(max(6,v)*(1+.012*this.options.response)));
   // Fins damp the cross-course slide when the board flattens. Countering
   // keeps the original momentum until the other edge develops pressure.
   const fin=drive?0:-v*right/(.21+1.06*drift);
   const slope=side*ahead-forward*right;
   const downFace=-5.4*slope/Math.sqrt(1+slope*slope)*(drive?sat(room/.17):1);
   const impulse=(this.sideForce+this.grip*(fin*(brake?1.65:1)+downFace))*dt;
   // Integrate the reaction normal to the current velocity. The nose
   // follows the resulting path with a few degrees of fin slip at most.
   const vx=v*right+impulse*ahead,vs=v*ahead-impulse*right;
   if(v>.01)this.heading=clamp(atan2(vx,vs),low,high);
   if(drive&&abs(stop-drive*this.heading)<1e-8)this.heading=drive*stop;
   if(near&&edge*(this.heading-tangent)>angle){
     this.heading=clamp(tangent+edge*angle,-this.maxAngle,this.maxAngle);
     this.railDrag+=v*.29*cushion;
   }
   const slip=this.sideForce/(v+1)*(.012+.031*drift);
   // The heading limit applies to travel. The rider can still aim the
   // board across the path, even when already at full steering lock.
   this.boardAngle=clamp(this.heading+slip,low,high)+this.airYaw;
 }
 // Keep a little flexion in reserve even when already tucked. The same
 // stance drives the mesh, swept contacts and the pose at a wipeout.
 get poseCrouch(){
   const reserve=.0018*(this.options.absorption??0);
   const stance=sat(this.crouch*(1-reserve)+1.6*this.sink+(this.kneeFlex??0));
   return stance+(1-stance)*this.jumpFlex;
 }
 // Record water leaving the rails, independent of the current camera.
 // Replay frames share each immutable history, including the run-up
 // before the clip. Five seconds of beads plus their flight fits here.
 sampleRailSpray(){
   const time=this.t,id=Math.floor(time*30),history=this.railSpray;
   const landing=this.sinceLanding===0?sat((this.landingSpeed-1)/9):0;
   if(!landing&&history[0]?.id===id)return;
   const speed=sat(this.speed/58),depth=sat(this.railDepth/.19),load=sat((this.gLoad-1.3)/5.5);
   const turn=sat((abs(this.bank)-.07)/.43)*(.28+.72*this.bite);
   const power=max(landing,this.grip*sat(speed*(.025+.18*this.foam)+
     turn*sat(speed*4)*(.13+.34*speed+.25*depth+.28*load)));
   if(power<.025||!this.options.spray||!this.options.faceSpray){
     if(history.length&&(!this.options.spray||!this.options.faceSpray||time-history[0].time>5.3))this.railSpray=[];
     return;
   }
   const side=landing||turn<.03?0:Math.sign(this.bank);
   this.railSpray=[{id,time,side,power},...history.filter(e=>time-e.time<5.3&&e.id!==id)];
 }
 // Loaded legs take time to tire, then unload as the edge releases.
 // Animation follows measured load and never perturbs steering input.
 riderFeedback(dt,x,s,t){
   const wet=this.grip,lean=sat((abs(this.bank)-.23)/.35);
   // Bend the knees without applying throttle.
   // Keep the extension smooth through takeoff and cancelled jumps.
   if(this.charging){
     const next=this.charge+dt/this.options.chargeTime;
     this.charge=next>=1-1e-10?1:next;
   }
   if(this.charging||this.jumpFlex){
     const q=this.charge;
     this.jumpFlex=max(q*q*(3-2*q),this.jumpFlex*exp(-20*dt));
     if(this.jumpFlex<.0001)this.jumpFlex=0;
   }
   const effort=wet*lean*sat((this.gLoad-1.25)/4.2);
   this.strain=approach(this.strain,effort,effort>this.strain?5.3:wet?7.2:18,dt);
   const tremor=.64*sin(56*this.t+.44*sin(9*this.t))+.36*sin(77*this.t);
   this.tremble=this.options.tremor?wet*this.strain*tremor:0;
   // A loaded squat sends a short vibration up the body. The normal
   // force catches a landing before the slower G meter has settled.
   const {squatVibration,vibrationStrength,vibrationOnset}=this.options;
   const squat=squatVibration?wet*this.activeSquat*(vibrationStrength/100):0;
   const stress=squat*sat((max(this.gLoad,this.waterLoad)-vibrationOnset)/vibrationRamp);
   this.squatLoad=squat?approach(this.squatLoad,stress,stress>this.squatLoad?24:15,dt):0;
   const impact=this.surface===this.wave&&wet&&this.coast.roughness?
     this.coast.roughness*abs(chop(this.x,this.d,this.t)-chop(x,s,t))/dt:0;
   const absorption=(this.options.absorption??0)*.01;
   const rough=wet*sat(impact*.75);
   this.chopLoad=approach(this.chopLoad,rough*(1-.65*absorption)*(1-.65*this.squatDamping),12,dt);
   // The board follows the ripple. The knees take up some of that
   // motion before it reaches the upper body, then extend more slowly.
   const flex=this.kneeFlex??0;
   const load=sat(1.25*rough+.52*max(0,this.waterLoad-1));
   const target=this.airtime||this.emerging?0:.30*absorption*load;
   this.kneeFlex=absorption?approach(flex,target,target>flex?22:12,dt):0;
 }
 tick(dt,k){
   if(this.over)return;
   if(this.crashAge>=0){this.advanceCrash(dt);return}
   const sea=this.offshore, S=this.surface, sp=this.speed, s=this.d, x=this.x, t=this.t;
   const prev={x,s,y:this.y+this.deckHeight,angle:this.boardAngle,pitch:this.pitch,roll:this.roll,air:this.air,
     steer:this.steer,crouch:this.crouch,bite:this.bite,bank:this.bank,airYaw:this.airYaw,sink:this.sink,glide:this.glide,tremble:this.tremble,kneeFlex:this.kneeFlex,poseCrouch:this.poseCrouch,jumpFlex:this.jumpFlex,airKick:this.airKick};
   this.t+=dt; this.cool=max(0,this.cool-dt);this.stun=max(0,this.stun-dt);this.jumpCd=max(0,this.jumpCd-dt);this.jolt*=exp(-5*dt);
   const gas=!!k.up, brake=!!k.down, bank=!!k.shift;
   // A fresh press after launch adds the selected downforce. Holding a
   // tuck across the crest leaves the natural arc unchanged.
   this.dive=!sea&&this.options.diveBoost>0&&!!this.airtime&&gas&&(this.dive||!this.wasGas);
   if(!gas&&this.wasGas)this.popWindow=0.53;
   this.wasGas=gas; this.popWindow=max(0,this.popWindow-dt);
   const drive=(+!!k.right)-(+!!k.left);
   if(sea)this.steer=approach(this.steer,drive,drive?10.3:12.4,dt);
   this.lean=approach(this.lean,bank?1:0,9,dt);
   this.crouch=approach(this.crouch,gas?1:0,8,dt);
   const forward=(S(x,s+0.65,t)-S(x,s-0.65,t))/1.3;
   const side=(S(x+0.45,s,t)-S(x-0.45,s,t))/0.9;
   if(!sea){
     this.sinceLanding+=dt;
     if(!this.airtime&&!this.emerging)this.coastContact(dt,gas);
     this.twistBoard(dt,drive,bank);
   }
   const free=this.airtime>0;
   if(sea){
     const helm=15.7*(1+0.46*this.lean)*(0.68+0.32*sat(sp/24))*(this.stun>0?0.35:1);
     this.vx=approach(this.vx,this.steer*helm-clamp(side,-2,2),free?1.6:5.7+this.lean*3.2,dt);
     this.x+=this.vx*dt;
     if(abs(this.x)>23){this.x=clamp(this.x,-23,23);this.vx*=-.16}
   }else this.carve(dt,drive,brake,side,forward,bank);
   const c=this.coast,phase=this.phase(s),a=axis(phase,t);
   const left=sea?-23:c.left;
   const b=breakAt(phase,t),dx=x/c.lateral-a;
   if(!sea&&this.pursuit(phase,t,b,dx))return;
   const closing=sea?0:closure(phase,t,c.bands);
   this.tube=(!sea&&c.height>=.2&&b>.82&&closing<.72&&dx>lipReach(phase,t,c.bands)+.38&&dx<3.32&&this.air<2.8*(1-closing))?b:0;
   if(this.tube){
     if(this.inTube===0&&s-this.lastBarrel>65){this.emit('barrel');this.barrels++;this.lastBarrel=s}
     this.inTube+=dt;this.points+=dt*(65+sp*2);this.lastBarrel=s;
   }else this.inTube=0;
   const foam=sea?sat((abs(x)-19.5)/3.3):foamAt(x/c.lateral,phase,t,left/c.lateral,c.frequency,c.rate,c.height,c.bands);
   this.foam=approach(this.foam,sea?(free?0:foam):this.grip*foam,10,dt);
   // Use the along-track grade as potential energy. Throttle pins the hull to a falling face.
   const wash=sea?0:brokenFoam(dx,phase,t,c.bands)*washScale(c.height);
   this.linePower=sea||free?0:(1-wash)*linePower(x-this.fastLine(s,t),lineRadius(phase,t));
   const thrust=8.4+.11*this.limit;
   const accel=sea?(gas?12.4:3.65):(gas?thrust:4.7);
   const drag=sea?0.00435:(gas?1.67*thrust/(this.limit*this.limit):.0077);
   const grade=sea?forward+side*this.vx/max(10,sp):forward*cos(this.heading)+side*sin(this.heading);
   const slope=-clamp(grade,-1.08,1.08);
   // Clean water adds drive continuously across the pocket. Leaving it
   // bleeds speed through drag, with no snap to a lower speed or heading.
   const boost=this.linePower*(gas?thrust*1.13+3.2*this.tube:5.8+3.2*this.tube);
   let force=accel-drag*sp*sp+slope*(sea?(gas?27:13):15)+boost;
   if(free)force=sea?-.85:-.85-this.airDrag-this.railDrag-this.grip*(this.foam*(6.7+.44*sp)+(brake?19:0));
   else force-=this.foam*(6.7+0.44*sp)+(sea?abs(this.steer)*(1.2+this.lean*1.3):this.railDrag);
   // Ease only the speed lost to coasting and the loaded rail. A slow
   // rider gets no extra thrust, and slope and whitewater still act in full.
   if(!sea&&!free&&!this.emerging&&drive&&!this.edge&&!gas&&!brake&&this.options.turnGlide){
     force+=.5*this.grip*max(0,drag*sp*sp+this.railDrag-accel);
   }
   if(brake&&(sea||!free))force-=sea?23:19;
   this.speed=clamp(sp+force*dt,free&&!sea?0:brake?min(sp,6):(sea?18:min(13,.68*this.limit,sp+10*dt)),this.limit);
   this.peak=max(this.peak,this.speed);
   // Split the capped speed along the heading. Even a deep carve advances down-course.
   // On very steep walls speed is measured along the incline. Spending
   // it all on horizontal travel would teleport a board up a steep face.
   const projection=sea||free||abs(grade)<.85?1:1/Math.hypot(1,abs(grade)-.85);
   const ds=this.speed*dt*(sea?1-0.11*this.steer**2:cos(this.heading)*projection);
   this.d+=ds;
   if(!sea){
     this.vx=this.speed*sin(this.heading)*projection;
     this.x+=this.vx*dt;
     const bound=this.center()+4*c.lateral;
     if(this.edge&&(drive===this.edge||!this.grip))this.x=this.edge>0?bound:left;
     else if(this.x<left||this.x>bound){
       const edge=this.x<left?-1:1;
       this.x=clamp(this.x,left,bound);
       if(this.heading*edge>0||drive===edge){
         this.edge=edge;
         this.vx=(this.x-x)/dt;
         this.heading=clamp(atan2(this.vx*dt,ds),-this.maxAngle,this.maxAngle);
       }
     }
   }
   const ground=S(this.x,this.d,this.t);
   const newV=(ground-this.y)/dt;
   if(!free&&!this.emerging){
     const loss=this.vy-newV;
     const pull=gas?66:23;
     if(sea && this.vy>1.0 && loss>dt*pull && this.jumpCd<=0 && sp>23){
       this.airtime=0.001;
       this.vy=min(21,this.vy+(this.popWindow>0?5.4:1.4));
       if(this.popWindow>0){this.emit('jump','Crest launch');this.speed=min(57,this.speed+4.8);this.points+=70; this.popWindow=0}
     }else{this.y=ground;this.vy=newV}
   }
   if(this.airtime||this.emerging){
     if(!this.emerging)this.airtime+=dt;
     if(sea){
       this.vy-=dt*(gas?39:23);
       this.y+=this.vy*dt;
       if(this.manual&&this.airtime<.51)this.y=max(this.y,ground+this.airtime*(.51-this.airtime)*16.5);
     }else{
       const down=gravity*(1+(this.dive?this.options.diveBoost*.01:0));
       const height=this.y-(this.emerging?this.sink:0)+(this.vy-.5*down*dt)*dt;
       this.vy-=down*dt;
       if(this.emerging){
         const depth=ground-height;
         if(depth>=0){
           // Still travelling up through water. Retain the full wet
           // footprint, with no airtime or bonus for a failed release.
           if(depth>=this.sink){
             this.emerging=this.manual=false;
             this.sinkRate=0;this.vy=newV;
           }else{
             this.sinkRate=(depth-this.sink)/dt;
             this.sink=depth;
           }
         }else{
           // Count only the part of this step after crossing the surface.
           this.airtime=max(1e-6,dt*(-depth)/(this.sink-depth));
           this.emerging=false;this.sink=this.sinkRate=0;
           if(this.manual)this.emit('jump');
         }
       }
       this.y=this.airtime?height:ground;
     }
   }
   if(this.airtime){
     this.air=max(0,this.y-ground);
     if(!sea&&!this.manual&&this.airMax<.18&&this.air>=.18)this.emit('jump');
     this.airMax=max(this.airMax,this.air);
     if(this.y<=ground){
       // Interpolate contact within this step, so the remaining leg
       // extension does not depend on which frame detected the landing.
       const stroke=this.airStroke,depth=ground-this.y;
       const age=stroke?this.t-stroke.time-dt*depth/max(1e-9,prev.air+depth):Infinity;
       // The surface can be moving up or down under a boat travelling
       // across a sloping wall, even if it is level straight ahead.
       const waterV=(ground-S(x,s,t))/dt;
       const landingGrade=waterV/max(10,sp);
       if(!sea){
         this.landingSpeed=max(0,waterV-this.vy);this.sinceLanding=0;
         if(this.airtime>.08&&this.landingSpeed>1.3){
           const power=min(1.34,.08+.053*this.landingSpeed+.006*min(55,this.speed));
           const entry={time:this.t,x:this.x,y:ground,s:this.d,vx:this.vx,vs:ds/dt,
             board:true,kind:'Landing',power};
           this.entries=this.entries.filter(e=>this.t-e.time<2.1).slice(-47).concat(entry);
         }
         // The water sees the full entry speed. Bent legs absorb some
         // of the load before it compresses the board and jolts the rider.
         const transmitted=1-.65*this.squatDamping;
         this.sinkRate=this.options.immersion*.01*min(1.45,this.landingSpeed*.075)*Math.sqrt(this.options.mass/referenceMass)*transmitted;
         const load=min(3.8,1+.21*this.landingSpeed);
         this.waterLoad=1+(load-1)*transmitted;
         this.vy=waterV;
         this.jolt=.27*sat((this.landingSpeed-1.6)/14)*transmitted;
       }
       if(this.airtime>0.23&&(sea||this.airMax>.14)){
         const perfect=sea&&landingGrade<-0.07&&this.vy<0;
         const bonus=Math.round(this.airtime*(perfect?220:60));
         this.points+=bonus; this.bestAir=max(this.bestAir,this.airMax);
         this.emit(perfect?'perfect':'land',perfect?'Clean landing  +'+bonus:(this.airtime>0.45?this.airMax.toFixed(1)+' m air  +'+bonus:''));
         if(perfect)this.speed=min(57,this.speed+5.8);
         else if(sea&&landingGrade>0.4)this.speed*=0.89;
         if(sea)this.jolt=perfect?0.09:min(0.36,this.airtime*0.19);
       }
       if(sea)this.vy=waterV;
       this.y=ground;
       this.dive=this.manual=false;this.airtime=this.airMax=this.air=0;this.jumpCd=max(this.jumpCd,0.18);
       this.airStroke=null;
       // Only the squat carried through contact bypasses recovery. A
       // fresh tap still has to wait, and an old kick cannot auto-hop.
       this.landingCharge=this.charging;
       const windowSec=this.options.earlyRelease*.001;
       if(windowSec>0&&!this.charging&&stroke?.charge>0&&age<windowSec){
         // Retain the stored bend until the final extension. Reduce both
         // reach and impulse smoothly when little travel remains at contact.
         const q=sat((windowSec-age)/min(windowSec,landingStroke)),remaining=q*q*(3-2*q);
         const reach=stroke.reach*remaining;
         const support=this.water.jumpSupport(this,reach,0);
         if(support)this.pushJump(stroke.charge,reach,support*remaining);
       }
     }
   }
   if(sea)this.trackWall(x,s,t,side,ds,dt);
   // Pitch along the nose and roll around it, even when riding across a steep face.
   const nose=sea?grade:forward*cos(this.boardAngle)+side*sin(this.boardAngle);
   const rail=sea?side:side*cos(this.boardAngle)-forward*sin(this.boardAngle);
   const pitch=this.airtime?atan2(this.vy,sp)+(this.dive?-.083:.085):atan(nose);
   this.pitch=approach(this.pitch,clamp(pitch,-0.83,0.86),sea?10:14,dt);
   if(sea)this.roll=approach(this.roll,clamp(atan(rail)*(free?0.1:0.9)-this.steer*(0.22+this.lean*0.19),-0.84,0.84),11,dt);
   else{
     this.surfaceRoll=approach(this.surfaceRoll,this.grip*atan(rail*cos(this.pitch)),5+21*this.grip,dt);
     this.roll=this.surfaceRoll-this.bank;
     // Keep the drawn deck and the contact probes on the same updated
     // waterline, even in the middle of a loaded turn or release.
     this.deckHeight=this.trimHeight-this.sink-this.jumpDip;
     this.grip=this.air>0?this.water.measure(this):1;
     const release=this.airtime?(1-this.grip)*sat(this.airtime*4)*sat(this.airMax/1.1):0;
     this.glide=approach(this.glide,release,this.airtime?15:12,dt);
     this.riderFeedback(dt,x,s,t);
     this.sampleRailSpray();
   }
   this.advanceDebris();
   for(const o of this.traffic){
     const ox=o.x,os=o.s;prev.npcYaw=o.yaw;
     this.advanceRider(o,dt);
     const z=o.s-this.d;
     if(o.done||z>(sea?3.45:3.2))continue;
     const gap=abs(o.x-this.x),safe=sea?1.65:0.83;
     const hit=sea?gap<safe&&this.air<1.4&&abs(z)<3.4:surfContact(this,o,prev,ox,os,dt);
     if(hit?.armClash||hit?.armBit){
       // Only test the shoulder that was touched. Keep this rider in
       // the sweep in case the same board reaches another body part.
       if(hit.armBit)o.armContacts=(o.armContacts||0)|hit.armBit;
       else o.armsChecked=true;
       if(this.cool>0||(!hit.tear&&hit.impulse<=0))continue;
       const peak=hit.otherArmSide?releaseOtherArm(this,o,hit):null;
       const other=peak!==null;
       hit.contact.otherArmLost=other;
       if(other)hit.contact.otherShoulderG=peak;
       const lost=hit.armSide&&this.armContact(hit,prev);
       if(!this.life){this.startFall(hit,false,o);return}
       if(!lost&&(other||hit.armBit&&!o.armInjury)){
         this.lastImpact=hit.contact;
         if(!other)hit.contact.glance=true;
         this.emit('graze',other?'Arm contact':'Arm graze  ·  No damage');
       }
       if(other||lost)o.armInjury=true;
       continue;
     }
     if(hit?.glance){
       // Keep testing this pair until the boards clear. No invulnerability,
       // steering offset or charge reset can hide the follow-through.
       if(!o.grazed){
         o.grazed=hit.contact;
         if(o.armInjury)continue;
         this.lastImpact=hit.contact;
         this.emit('graze','Board graze  ·  No damage');
       }
       continue;
     }
     if(hit){
       // Only startFall cancels a held jump. A successful strike or
       // shoulder injury leaves the rider in control of the release.
       o.done=true;
       if(!sea&&hit.board){
         this.strikeRider(o,ox,os,prev.npcYaw??0,dt,hit);continue;
       }
       // Leave the cutting edge on its line through the fall. The
       // usual avoidance offset would move it sideways in a single tick.
       if(sea||!hit.cutPart)o.deflect=(o.x>this.x?1:-1)*1.25;
       if(this.cool>0)continue;
       if(!sea&&hit.armSide&&hit.g<criticalLoad&&this.armContact(hit))continue;
       if(!sea){
         this.startFall(hit,false,o);return;
       }
       this.life--;this.streak=0;
       // Boat collisions use a discrete hull overlap. Mark its midpoint
       // before the speed penalty, including the final collision.
       this.lastImpact={kind:'boat',playerPart:'hull',otherPart:'boat hull',otherId:o.id,
         other:{x:o.x,s:o.s,yaw:o.yaw??0,skin:o.skin,id:o.id},
         point:{x:(this.x+o.x)/2,y:(this.y+.11+S(o.x,o.s,this.t)+.12)/2,s:(this.d+o.s)/2},
         fraction:1,time:this.t,speed:Math.hypot(this.x-x-(o.x-ox),this.d-s-(o.s-os))/dt};
       this.wallRun=this.wallGrace=0;
       this.speed*=0.64;this.cool=2.15;this.stun=0.29;this.jolt=1;
       this.vx=(o.x>this.x?-1:1)*6.5;
       if(!this.life){this.over=true;this.emit('over');return}
       this.emit('impact','Collision');
     }else if(z<(sea?-.86:-3.2)){
       o.done=true;
       if(!o.grazed&&!o.armInjury&&!o.armContacts&&gap<(sea?5.5:3.36)&&this.air<3.3){
         this.passes++;this.streak++;
         const bonus=Math.round((sea?155:110)*(1-gap/(sea?7.2:4.7))*(0.8+sp/42)*(1+min(5,this.streak-1)*0.12));
         this.points+=bonus;this.emit('pass','Close pass  +'+bonus);
       }
     }
   }
   // Fast traffic can leave through the front when the player brakes for a long time.
   if(this.lostArms)sampleWounds(this);
   this.traffic=this.traffic.filter(o=>!o.struck&&o.s>this.d-16&&o.s<this.d+(sea?445:266));
   this.buildTraffic();this.points+=ds;
 }
}
