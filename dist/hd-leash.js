// The leash between the rear ankle and the tail of the board: a chain of
// points with weight, drag in air and water and a fixed length. It is only
// drawn and never pulls on the ride.
import * as T from './three.module.js';
import {bindPose,bone,kind} from './hd-figure.js';
import {outline,deckHeight} from './hd-gear.js';

const {min,max,abs,sqrt,exp,sin,cos,ceil,floor,PI}=Math;
const n=bone.count,length=1.83,seg=length/(n-1),smooth=(a,b,x)=>{x=min(1,max(0,(x-a)/(b-a)));return x*x*(3-2*x)};
const plugZ=1.075,rear=bone.left; // the classic stance keeps the left foot back

// A straight cord along y. Each bone of the figure shader moves one node.
function cord(rings=84,sides=6){
 const pos=[],nor=[],trait=[],bones=[],weights=[],idx=[];
 for(let j=0;j<=rings;j++){
   const u=j/rings,y=u*length,f=min(n-1.0001,u*(n-1)),b=floor(f),w=Math.round((f-b)*255);
   // A flat strap over the rail, then the round cord with a swivel at
   // each end.
   const strap=1-smooth(.17,.20,y),swivel=max(smooth(.20,.21,y)*(1-smooth(.235,.245,y)),smooth(length-.05,length-.04,y));
   const rx=.0036+.0082*strap+.0032*swivel,rz=.0036-.0016*strap+.0032*swivel;
   for(let i=0;i<sides;i++){
     const a=i/sides*2*PI,c=cos(a),s=sin(a),l=sqrt(c*c/rx/rx+s*s/rz/rz);
     pos.push(rx*c,y,rz*s);nor.push(c/rx/l*32767,0,s/rz/l*32767,0);trait.push(255,strap>.5||swivel>.5?255:0,kind.rubber*20,255);
     bones.push(b,b+1,0,0);weights.push(255-w,w,0,0);
     if(j<rings){const k=(i+1)%sides,q=j*sides;idx.push(q+i,q+sides+i,q+k,q+k,q+sides+i,q+sides+k)}
   }
 }
 const g=new T.BufferGeometry(),put=(k,A,size,norm)=>g.setAttribute(k,new T.BufferAttribute(A,size,norm));
 put('position',Float32Array.from(pos),3);put('normal',Int16Array.from(nor),4,true);put('trait',Uint8Array.from(trait),4,true);
 put('bones',Uint8Array.from(bones),4);put('weights',Uint8Array.from(weights),4,true);g.setIndex(idx);return g;
}
let shape;
export function makeLeash(actor,seen,afloat){
 const troupe=actor([shape??=cord()],{ghost:true}),{data}=troupe.skeleton,identity=new T.Matrix4();
 const look=new Float32Array(20);look.set([.040,.046,.056,7],12);
 const P=new Float64Array(3*n),O=new Float64Array(3*n),V=new Float64Array(3*n),sea=new Float64Array(n);
 const S=bindPose().shin,F=bindPose().foot,horn=new T.Vector3(...F.o).addScaledVector(new T.Vector3(...S.y),-.062).addScaledVector(new T.Vector3(...S.s),S.s[0]>0?.050:-.050);horn.x*=-1;
 // Outline and deck of the tail, so the cord lies on the board.
 const tail=Array.from({length:33},(_,i)=>{const z=i/32*1.22;return [outline(z)[0],deckHeight(0,z)]}),wide=Float64Array.from(tail,t=>t[0]),deck=Float64Array.from(tail,t=>t[1]);
 const plug=new T.Vector3(0,deckHeight(0,plugZ)+.004,plugZ),A=new T.Vector3(),B=new T.Vector3(),A0=new T.Vector3(),B0=new T.Vector3();
 const origin=new T.Vector3(),X=new T.Vector3(),Y=new T.Vector3(),Z=new T.Vector3(),q=new T.Quaternion(),turn=new T.Quaternion(),t0=new T.Vector3(),t1=new T.Vector3(),m=new T.Matrix4();
 let drawn=-9,loose=false,last=0;
 // Pull two nodes towards a distance, or only push them apart to it.
 function tie(i,j,l,wi,wj,push){
   const x=P[j]-P[i],y=P[j+1]-P[i+1],z=P[j+2]-P[i+2],d=sqrt(x*x+y*y+z*z)||1e-6;if(push&&d>=l||!(wi+wj))return;
   const f=(d-l)/d/(wi+wj)*(push?.6:1);P[i]+=x*f*wi;P[i+1]+=y*f*wi;P[i+2]+=z*f*wi;P[j]-=x*f*wj;P[j+1]-=y*f*wj;P[j+2]-=z*f*wj;
 }
 // Links hold their length and urethane resists a tight bend, swept in
 // turn from both ends.
 function links(l,free){
   const e=3*(n-1),bend=l*1.84;
   P[0]=A.x;P[1]=A.y;P[2]=A.z;if(!free){P[e]=B.x;P[e+1]=B.y;P[e+2]=B.z}
   for(let k=0;k<10;k++){
     for(let i=0;i<e-3;i+=3)tie(i,i+6,bend,i?1:0,i+6<e||free?1:0,true);
     if(k&1)for(let i=e-3;i>=0;i-=3)tie(i,i+3,l,i?1:0,i+3<e||free?1:0,false);
     else for(let i=0;i<e;i+=3)tie(i,i+3,l,i?1:0,i+3<e||free?1:0,false);
   }
 }
 function step(h,wind,t,l,free){
   O.set(P);
   for(let i=1;i<n;i++){
     const k=3*i,wet=P[k+1]<sea[i],gust=1+.05*sin(t*13+i*.45)+.03*sin(t*21-i*.7);
     const x=V[k]-wind*.05*sin(t*9+i*.30),y=V[k+1]-wind*.03*sin(t*12-i*.35),z=V[k+2]-wind*gust,v=sqrt(x*x+y*y+z*z),f=1-exp(-(wet?20:.11)*v*h);
     V[k]-=x*f;V[k+1]-=y*f;V[k+2]-=z*f;
     // A cord dragged through water planes up to the surface.
     V[k+1]+=h*(wet?min(30,(sea[i]-P[k+1])*(20+12*v)):-9.8);
     P[k]+=V[k]*h;P[k+1]+=V[k+1]*h;P[k+2]+=V[k+2]*h;
   }
   links(l,free);
   for(let i=1;i<n-1;i++){
     const k=3*i,x=P[k]-origin.x,y=P[k+1]-origin.y,z=P[k+2]-origin.z,c=x*Z.x+y*Z.y+z*Z.z;
     if(c<0||c>1.21)continue;
     const s=c/1.22*32,j=floor(s),f=s-j,a=x*X.x+y*X.y+z*X.z,b=x*Y.x+y*Y.y+z*Y.z,top=deck[j]*(1-f)+deck[j+1]*f+.006;
     if(abs(a)<wide[j]*(1-f)+wide[j+1]*f&&b<top&&b>top-.10){const d=top-b;P[k]+=Y.x*d;P[k+1]+=Y.y*d;P[k+2]+=Y.z*d}
   }
   for(let i=3;i<3*n;i++)V[i]=max(-60,min(60,(P[i]-O[i])/h));
 }
 // Where the two ends are now, then as many short steps as time has
 // passed. After a cut in time the cord settles before it is seen.
 return {
   pose({r,dt,jump},skeleton,matrix,near){
     troupe.begin();
     const {q:rot,p:off,piece}=skeleton,shin=bone.shin+rear,b=bone.board;
     if(!near||piece[b]<0){troupe.end(()=>0);return}
     const q1=rot[b];A.copy(plug).applyQuaternion(q1).add(off[b]).applyMatrix4(matrix);
     origin.copy(off[b]).applyMatrix4(matrix);X.set(1,0,0).applyQuaternion(q1).transformDirection(matrix);Y.set(0,1,0).applyQuaternion(q1).transformDirection(matrix);Z.crossVectors(X,Y);
     B.copy(horn).applyQuaternion(rot[shin]).add(off[shin]).applyMatrix4(matrix);
     const fresh=jump||r.t-drawn>.25||r.t<drawn||A.distanceToSquared(A0)>1||B.distanceToSquared(B0)>1;drawn=r.t;
     const gap=A.distanceTo(B),speed=fresh||dt<=0?r.speed||0:max(0,min(60,(r.d-last)/dt));last=r.d;
     if(fresh)loose=false;loose||=gap>length*1.5||piece[shin]<0;
     const l=loose?seg:max(length,gap*1.002)/(n-1);
     // Four soundings of the water are enough for a cord this short.
     if(fresh||dt>0){
       if(fresh){for(let i=0;i<n;i++){const u=i/(n-1),k=3*i;P[k]=A.x+(B.x-A.x)*u;P[k+1]=A.y+(B.y-A.y)*u+.03*sin(PI*u);P[k+2]=A.z+(B.z-A.z)*u+sin(PI*u)*.8;V[k]=V[k+1]=0;V[k+2]=0}A0.copy(A);B0.copy(B)}
       for(let c=0;c<4;c++){const i=c*7,k=3*i;sea[i]=r.surface(P[k],r.d-P[k+2],r.t)}
       for(let i=0;i<n-1;i++){const c=min(2,floor(i/7)),f=(i-c*7)/7;sea[i]=sea[c*7]*(1-f)+sea[c*7+7]*f}
       const steps=fresh?28:min(12,ceil(dt*120)),h=fresh?1/120:dt/steps;t0.copy(A);t1.copy(B);
       for(let i=1;i<=steps;i++){A.lerpVectors(A0,t0,i/steps);B.lerpVectors(B0,t1,i/steps);step(h,speed,r.t+i*h,l,loose)}
       A0.copy(t0);B0.copy(t1);
     }
     // One frame per node, carried along without twist.
     const at=(i,o)=>{const a=3*max(0,i-1),c=3*min(n-1,i+1);return o.set(P[c]-P[a],P[c+1]-P[a+1],P[c+2]-P[a+2]).normalize()};
     at(0,t0);X.addScaledVector(t0,-X.dot(t0)).normalize();q.setFromRotationMatrix(m.makeBasis(X,t0,Y.crossVectors(X,t0)));
     for(let i=0;i<n;i++){
       if(i){at(i,t1);q.premultiply(turn.setFromUnitVectors(t0,t1));t0.copy(t1)}
       const {x,y,z,w}=q,k=8*i,v=3*i,s=i*seg,tx=P[v]-2*(x*y-w*z)*s,ty=P[v+1]-(1-2*(x*x+z*z))*s,tz=P[v+2]-2*(y*z+w*x)*s;
       data[k]=x;data[k+1]=y;data[k+2]=z;data[k+3]=w;
       data[k+4]=.5*(tx*w+ty*z-tz*y);data[k+5]=.5*(ty*w+tz*x-tx*z);data[k+6]=.5*(tz*w+tx*y-ty*x);data[k+7]=-.5*(tx*x+ty*y+tz*z);
     }
     troupe.dip.value=1;troupe.add(0,identity,look);troupe.end(()=>seen|afloat,true);
   },
   nodes:P
 };
}
