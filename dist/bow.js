// The forward rails shed thin rivulets into the wake. Work from the
// current hull and course distance so a replay can seek in either direction.
import * as T from './three.module.js';
import {airStrokePose,boardProfile} from './models.js';

const {sin,cos,min,max,sqrt}=Math;
const sat=x=>min(1,max(0,x));
const ease=x=>{x=sat(x);return x*x*(3-2*x)};
const rows=22,cols=6,perSide=rows*cols,drops=60;
function profile(z,column){
 for(let j=1;j<boardProfile.length;j++){
   const a=boardProfile[j-1],b=boardProfile[j];
   if(z<=b[0])return a[column]+(b[column]-a[column])*sat((z-a[0])/(b[0]-a[0]));
 }
 return boardProfile.at(-1)[column];
}
const probes=[.39,.51,.61,.74,.90,1.01,1.11,1.225].map(u=>[u,profile(-u,1),profile(-u,2)]);

const foamVertex=`
 attribute vec3 sheet;
 varying vec3 uvw;
 void main(){
   uvw=sheet;
   gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
 }`;
const foamFragment=`
 varying vec3 uvw;
 uniform float flow;
 float hash(vec2 p){
   vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));
   q+=dot(q,q.yzx+33.33);
   return fract((q.x+q.y)*q.z);
 }
 float noise(vec2 p){
   vec2 i=floor(p),u=fract(p);
   u=u*u*(3.-2.*u);
   return mix(mix(hash(i),hash(i+vec2(1.,0.)),u.x),
     mix(hash(i+vec2(0.,1.)),hash(i+1.),u.x),u.y);
 }
 void main(){
   float along=abs(uvw.x),side=sign(uvw.x),across=uvw.y;
   // Shear the texture in the direction of flow. Break the outside
   // of the film into wisps and let the sea show through between them.
   vec2 uv=vec2(8.*(along-flow),5.*across+side*17.);
   float eddy=noise(uv*vec2(.62,.54)+vec2(0.,flow*.58));
   uv.y+=.97*eddy-.7*along;
   float streak=noise(uv*vec2(1.13,2.4));
   float grain=noise(uv*vec2(4.5,6.1)+1.62*streak);
   float fizz=noise(uv*vec2(15.,10.)+grain);
   float broken=.34*eddy+.32*streak+.22*grain+.12*fizz;
   float edge=across+.24*(.5-eddy)+.13*(.5-grain);
   float trail=smoothstep(.0,.12,along)*(1.-smoothstep(.51,1.,along+.23*(.5-streak)));
   float water=smoothstep(.0,.18,across)*(1.-smoothstep(.32,.96,edge));
   float rim=1.-smoothstep(.015,.16,abs(edge-.30));
   float foam=smoothstep(.39,.66,broken+.13*rim-.16*across);
   float lace=smoothstep(.47,.67,broken+.13*grain+.05*rim);
   vec3 tint=mix(vec3(.15,.69,.78),vec3(.91,.99,1.),.2+.65*foam+.15*grain);
   float light=.08+.46*foam+.26*lace+.15*rim*streak;
   float specks=smoothstep(.68,.88,fizz)*smoothstep(.48,.75,grain);
   gl_FragColor=vec4(tint,uvw.z*trail*water*(light+.29*specks));
 }`;
const dropVertex=`
 attribute vec3 drift;
 attribute vec2 fleck;
 varying vec2 axis;
 varying float alpha;
 void main(){
   vec4 eye=modelViewMatrix*vec4(position,1.);
   gl_Position=projectionMatrix*eye;
   // Project each droplet's travel, including the camera roll in POV.
   vec3 v=mat3(modelViewMatrix)*drift;
   vec2 tangent=v.xy*max(.001,-eye.z)+eye.xy*v.z;
   axis=normalize(tangent+vec2(.00001));
   gl_PointSize=clamp(fleck.x/max(.2,-eye.z),1.,16.);
   alpha=fleck.y;
 }`;
const dropFragment=`
 varying vec2 axis;
 varying float alpha;
 void main(){
   vec2 p=(gl_PointCoord*2.-1.)*vec2(1.,-1.);
   vec2 d=vec2(dot(p,axis),dot(p,vec2(-axis.y,axis.x)));
   d.y*=1.8+.45*d.x;
   float edge=1.-smoothstep(.06,1.,dot(d,d));
   gl_FragColor=vec4(.85,.98,1.,alpha*edge);
 }`;

const dynamic=(count,size)=>new T.BufferAttribute(new Float32Array(count*size),size).setUsage(T.DynamicDrawUsage);
export function makeBow(scene){
 const sheet=new T.BufferGeometry(),pts=new T.BufferGeometry(),idx=[];
 const pos=dynamic(2*perSide,3),uv=dynamic(2*perSide,3);
 const sprayPos=dynamic(12*drops,3),fleck=dynamic(12*drops,2),drift=dynamic(12*drops,3);
 for(let side=0;side<2;side++)for(let j=1;j<rows;j++)for(let k=1;k<cols;k++){
   const i=side*perSide+j*cols+k;
   idx.push(i-cols-1,i-1,i-cols,i-cols,i-1,i);
 }
 sheet.setIndex(idx);sheet.setAttribute('position',pos);sheet.setAttribute('sheet',uv);
 pts.setAttribute('position',sprayPos);pts.setAttribute('fleck',fleck);pts.setAttribute('drift',drift);
 const flow={value:0};
 const foam=new T.Mesh(sheet,new T.ShaderMaterial({vertexShader:foamVertex,fragmentShader:foamFragment,
   uniforms:{flow},transparent:true,side:T.DoubleSide,forceSinglePass:true,depthWrite:false}));
 const spray=new T.Points(pts,new T.ShaderMaterial({vertexShader:dropVertex,fragmentShader:dropFragment,
   transparent:true,depthWrite:false}));
 foam.name='Bow foam';spray.name='Bow spray';foam.renderOrder=3;spray.renderOrder=4;
 for(const o of [foam,spray]){o.visible=false;o.frustumCulled=false;o.matrixAutoUpdate=false;scene.add(o)}

 const board=new T.Quaternion(),kick=new T.Quaternion(),angles=new T.Euler();
 const origin=new T.Vector3(),p=new T.Vector3();
 // Fit the real waterline to the foreshortened first-person board. Use
 // the same noise and droplets, including while squatting or looking away.
 const toLocal=new T.Matrix4(),unit=new T.Vector3(1,1,1);
 const toNose=new T.Matrix4().makeScale(.72,.65,.25).setPosition(0,-.988,-.977);
 const keel=new Float64Array(probes.length),strengths=[0,0];
 let seed=92;
 function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
 const seeds=Array.from({length:12*drops},()=>[random(),random(),random(),random(),random()]);
 function depth(r){
   p.applyQuaternion(board).add(origin);
   return r.surface(p.x,r.d-p.z,r.t)-p.y;
 }
 function rail(z,side){
   p.set(side*profile(z,1),.027,z).applyQuaternion(board).add(origin);
 }
 return function drawBow(r,nose,opacity=1){
   foam.visible=spray.visible=false;
   strengths[0]=strengths[1]=0;
   if(r.offshore||r.crashAge>=0||!r.options.spray)return strengths;
   const speed=r.speed*cos(r.boardAngle-r.heading);
   if(speed<=.2)return strengths;
   const density=min(6,r.options.spray*.01),count=Math.round(drops*density);
   const drive=sat(speed/40),power=ease(speed/12)*min(1,sqrt(density))*(nose?opacity:1);
   const size=(nose?.095:1)*max(1,density)**-.32;
   const sx=sin(r.boardAngle),sz=cos(r.boardAngle),stroke=r.airKick||0;
   board.setFromEuler(angles.set(r.pitch,-r.boardAngle,r.roll,'YXZ'));
   origin.set(0,-airStrokePose.drop*stroke,airStrokePose.back*stroke).applyQuaternion(board);
   origin.x+=r.x;origin.y+=r.y+r.deckHeight;
   if(stroke)board.multiply(kick.setFromEuler(angles.set(airStrokePose.pitch*stroke,0,0)));

   // Water displaced by the keel climbs the tucked edge. A raised
   // rail sheds no spray, even if the other rail is completely buried.
   const skim=.017*(1-sat(r.air/.032));
   for(let j=0;j<probes.length;j++){
     const [u,,h]=probes[j];
     p.set(0,h-.091,-u);keel[j]=depth(r);
   }
   const flowTime=.55*r.t+.046*r.d;
   flow.value=flowTime;
   let active=0,particles=0;
   for(let side=-1;side<=1;side+=2){
     let front=0,previous=0,wet=0,pressure=0,shallow=-Infinity;
     for(let j=0;j<probes.length;j++){
       const [u,w,h]=probes[j];
       p.set(side*w*.93,h-.059,-u);
       const d=depth(r),contact=max(d+.5*skim,min(keel[j]+skim,d+3.1*skim));
       wet=max(wet,contact);pressure=max(pressure,d);
       shallow=max(shallow,-max(keel[j],d));
       if(contact>0)front=u;
       else if(previous>0)front+=(u-front)*previous/(previous-contact);
       previous=contact;
     }
     if(!front||shallow<=-.24)continue;
     const load=sat(pressure/.092);
     const strength=ease(wet/.023)*ease((shallow+.24)/.16)*power;
     const force=(.24+.77*drive+.38*load)*strength;
     strengths[side>0?1:0]=min(1,force);
     // Water first runs nearly parallel to the rail. Only the broken,
     // downstream end fans out. Keep the crest low on a planing board.
     const length=front+.48+.31*drive;
     const spread=.10+.13*drive+.23*load;
     for(let j=0;j<rows;j++){
       const q=j/(rows-1),z=-front+q*length;
       rail(z,side);
       const ripple=sin(22*(q-flowTime)+side*2.7)+.52*sin(53*(q-.74*flowTime)-side*.98);
       const width=(.086+spread*sqrt(q))*(1+.11*ripple);
       const offset=.009+spread*q*q*.7+.009*ripple;
       const crest=force*(.037+.008*ripple+.028*load)*ease(q*8)*(1-ease(q));
       for(let k=0;k<cols;k++){
         const f=k/(cols-1),across=side*(offset+width*(f-.18));
         const x=p.x+sz*across,z=p.z+sx*across;
         const height=.012+crest*max(0,1-2.1*Math.abs(f-.31));
         const i=active*perSide+j*cols+k;
         pos.setXYZ(i,x,r.surface(x,r.d-z,r.t)+height,z);
         uv.setXYZ(i,side*q,f,strength);
       }
     }
     // Short, oblique skips from many points along the wet edge. Let
     // spray lose contact with the rail as it travels toward the tail.
     for(let j=0;j<count;j++){
       const i=particles++,[a,b,c,d,e]=seeds[2*j+(side>0?1:0)];
       const age=(flowTime*(2.5+1.6*a)+b)%1;
       const z=-front+(.03+.42*c*c+age*(.35+.30*d))*length;
       rail(z,side);
       const spreadV=side*(.04+spread*(.17+1.51*e*e));
       const across=side*(.004+.028*d)+age*spreadV;
       const x=p.x+sz*across,wz=p.z+sx*across;
       const rise=force*(.012+(.086+.11*load)*a*a);
       const high=.014+4*rise*age*(1-age);
       sprayPos.setXYZ(i,x,r.surface(x,r.d-wz,r.t)+high,wz);
       const back=(.35+.30*d)*length;
       drift.setXYZ(i,spreadV*sz-back*sx,4*rise*(1-2*age),spreadV*sx+back*sz);
       fleck.setXY(i,(6+22*e*e)*size,strength*(.35+.57*c)*ease(age*10)*(1-ease((age-.47)/.53)));
     }
     active++;
   }
   if(!active)return strengths;
   if(nose){
     nose.updateWorldMatrix(true,false);
     toLocal.compose(origin,board,unit).invert();
     foam.matrix.copy(nose.matrixWorld).multiply(toNose).multiply(toLocal);
   }else foam.matrix.identity();
   spray.matrix.copy(foam.matrix);
   foam.matrixWorldNeedsUpdate=spray.matrixWorldNeedsUpdate=true;
   foam.visible=true;spray.visible=particles>0;
   sheet.setDrawRange(0,active*idx.length/2);pts.setDrawRange(0,particles);
   pos.needsUpdate=uv.needsUpdate=true;
   for(const a of [sprayPos,fleck,drift]){
     a.clearUpdateRanges();a.addUpdateRange(0,a.itemSize*particles);a.needsUpdate=true;
   }
   return strengths;
 };
}
