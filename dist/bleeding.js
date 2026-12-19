// A continuing shoulder wound is independent of the detached arm. Rebuild
// each drop from its release time so a seek needs no prior rendered frames.
import * as T from './three.module.js';

const {sin,cos,min,max,exp,hypot}=Math;
const rate=70,life=.60,count=Math.ceil(rate*life);
const fanSize=40,maxFans=4;
const sat=x=>min(1,max(0,x)),mix=(a,b,f)=>a+(b-a)*f;

export function makeBleeding(scene,arms){
 const drops=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),
   new T.MeshLambertMaterial({flatShading:true,emissive:0x45000b}),arms.length*(count+1)+maxFans*fanSize);
 drops.name='Shoulder spray';drops.frustumCulled=false;
 drops.instanceMatrix.setUsage(T.DynamicDrawUsage);scene.add(drops);
 const colors=[0xf50b33,0xb30726,0xff3a2e,0xd9062e].map(c=>new T.Color(c));
 const pose=new T.Object3D(),up=new T.Vector3(0,1,0),normal=new T.Vector3();
 const source=new T.Vector3(),axis=new T.Vector3(),now={};
 function draw(x,y,z,dx,dy,dz,radius,length,ink){
   pose.position.set(x,y,z);
   pose.quaternion.setFromUnitVectors(up,axis.set(dx,dy,dz).normalize());
   pose.scale.set(radius,length,radius);pose.updateMatrix();
   drops.setMatrixAt(drops.count,pose.matrix);
   drops.setColorAt(drops.count++,colors[ink]);
 }
 // The board can clip either surfer. Keep this brief fan at the swept
 // contact even as the arm, shoulder and board move away from each other.
 function burst(r,hit,side,age){
   const p=hit.point,force=.85+.45*sat(hit.g/9);
   const carry=min(95,hit.speed)*(hit.playerArmLost?.78:.36);
   for(let i=0;i<fanSize;i++){
     const angle=2.39996*i+hit.time*7,seed=.5+.5*cos(i*17.83+p.s);
     const fade=sat((.38+.2*seed-age)*8);
     if(!fade)continue;
     const spread=(1.2+3.4*seed)*force;
     const vx=.86*side+spread*cos(angle),vs=spread*sin(angle);
     const vy=force*(2.5+2.9*sin(i*7.31)+1.2*seed);
     const drag=1.24+.92*seed,decay=exp(-age*drag),span=(1-decay)/drag;
     // Streaks start with one end on the blade. Gravity and drag turn
     // them into separate droplets over the next few tenths of a second.
     const tail=i===0?0:(.012+.023*seed)*sat(1-age*4);
     const x=p.x+vx*(span+tail),z=r.d-p.s-carry*span-vs*(span+tail);
     const y=p.y+vy*(span+tail)-9.81*(age-span)/drag;
     const radius=(.022+.027*seed)*fade;
     const length=radius*1.35+tail*hypot(vx,vy,vs);
     draw(x,y,z,vx*decay,vy*decay-9.81*span,-vs*decay,radius,length,i&3);
   }
 }
 function stream(r,arm,i){
   const {mark,side}=arm,t=r.t,path=r.armWounds?.[i];
   mark.getWorldPosition(source);
   normal.set(side,0,0).transformDirection(mark.matrixWorld);
   // Keep the first bead joined to the exact current shoulder, including
   // between replay samples, while crouching or rotating in a jump.
   const flow=.5+.5*sin(13*t+side*2);
   draw(source.x+.04*normal.x,source.y+.04*normal.y,source.z+.04*normal.z,
     normal.x,normal.y,normal.z,.046+.008*flow,.077+.026*flow,1);
   const latest=path?.[0],samples=path?.length??0;
   now.time=t;now.x=source.x;now.s=r.d-source.z;now.y=source.y;
   now.vx=latest?.vx??r.vx??0;now.vs=latest?.vs??(r.speed??0)*cos(r.heading??0);
   now.vy=latest?.vy??r.vy??0;
   const first=path?.at(-1)?.time??r.armLosses?.find(a=>!a.npc&&a.side===side)?.t??-Infinity;
   // Walk the newest-first samples once. The phase belongs to the birth
   // time, never to the position of a sample in the rolling history.
   const last=Math.floor(t*rate);
   let a=now,k=0;
   for(let j=0;j<count;j++){
     const id=last-j,birth=id/rate,age=t-birth;
     if(birth<first)break;
     while(k<samples&&path[k].time>birth)a=path[k++];
     const b=path?.[k]??a;
     const f=a.time>b.time?sat((a.time-birth)/(a.time-b.time)):0;
     const vx=mix(a.vx,b.vx,f),vs=mix(a.vs,b.vs,f),vy=mix(a.vy,b.vy,f);
     // Older clips without a sampled path can still shed drops from the
     // current pose. In normal play each particle keeps its birth velocity.
     const back=latest?0:age;
     const x=mix(a.x,b.x,f)-vx*back,s=mix(a.s,b.s,f)-vs*back,y=mix(a.y,b.y,f)-vy*back;
     const noise=.5+.5*sin(id*77.63+side),pulse=.5+.5*sin(13*birth+side*2);
     const speed=hypot(vx,vs),turn=sat(age*7),fan=sin(id*17.82+side);
     const spread=(1.34+1.6*pulse)*(.8+.55*noise);
     // New drops follow the wound normal. Detached drops follow the
     // heading at emission, so an old trail never pivots with the board.
     const dx=spread*mix(normal.x,side*vs/max(1,speed),turn)+.48*fan;
     const ds=spread*mix(-normal.z,-side*vx/max(1,speed),turn)+.62*cos(id*41.18);
     const dy=.9*normal.y*(1-turn)+1.2*pulse+.78*fan-.41;
     const drag=.93+.46*noise,decay=exp(-age*drag),span=(1-decay)/drag;
     const px=x+(vx+dx)*span,pz=r.d-s-(vs+ds)*span;
     const py=y+(vy+dy)*span-9.81*(age-span)/drag;
     // Thin out before reaching the chase camera, even at maximum speed.
     const fade=sat((life-age)*8)*sat((4.25-hypot(px-source.x,pz-source.z))*.96);
     if(!fade)continue;
     const radius=(.015+.018*noise+.01*pulse)*fade;
     const ux=(vx+dx)*decay-vx,uz=vs-(vs+ds)*decay,uy=(vy+dy)*decay-vy-9.81*span;
     const length=radius*(1.2+.63*noise)+min(.092,.005*hypot(ux,uy,uz))*fade;
     draw(px,py,pz,ux,uy,uz,radius,length,id&3);
   }
 }
 function reset(){drops.visible=false;drops.count=0}
 function update(r){
   reset();
   if(r.offshore||r.goreEnabled===false||r.over)return;
   if(!(r.crashAge>=0))for(let i=0;i<arms.length;i++)if(r.lostArms&arms[i].bit)stream(r,arms[i],i);
   for(let i=(r.armLosses?.length??0)-1,n=0;i>=0&&n<maxFans;i--){
     const {contact,side}=r.armLosses[i];
     if(!(contact?.boardArm||contact?.bodyArm)||contact.glance||!(contact.playerArmLost||contact.otherArmLost))continue;
     const age=r.t-contact.time;
     if(age<0||age>=.58)continue;
     burst(r,contact,side,age);n++;
   }
   drops.visible=drops.count>0;
   if(!drops.visible)return;
   drops.instanceMatrix.needsUpdate=true;
   if(drops.instanceColor)drops.instanceColor.needsUpdate=true;
 }
 reset();
 return {update,reset};
}
