import * as T from './three.module.js';
import {makeBreakaway,organHit} from './breakaway.js';
import {makeImpact} from './impact.js';
import {makeBleeding} from './bleeding.js';
import {updateTrafficArms} from './arm.js';
import {makeOrgans} from './organs.js';
import {aimReplay,aimReplayPOV,ReplayBuffer,ReplayView} from './replay.js';
import {activeStrike,aimFollow,aimWide,aimPOV,pullFromPOV} from './follow.js';
import {adjustCamera,previewStrike} from './camera.js';
import {makeSplash} from './splash.js';
import {makeBow} from './bow.js';
import {makeLens} from './lens.js';
import {makePOV,aimFallPOV,makePOVRecovery} from './pov.js';
import {makeOcean} from './ocean.js';
import {makeScenery} from './scenery.js';
import {makeSurfer,makeBoat,placeTraffic} from './models.js';
import {axis,wall,chop,detailScale,lipAngle,lipReach,bankRise,swell,sat,breakAt,lipDrop,coastFront,closure,washout,washCentre} from './water.js';
import {parcelCount} from './parcels.js';
import {approach,clamp,Ride} from './ride.js';
import {makeRealistic,raise,assign,layers} from './hd.js';
import {makePace} from './pace.js';
const {min,max,sin,cos,abs,atan,random}=Math;


// Continuous twin trails with torn edges and a translucent center, laid onto the moving surface.
function makeTrails(scene){
 const count=21,rows=32,cols=7,n=count*rows*cols;
 const pos=new Float32Array(n*3),alpha=new Float32Array(n),idx=[],g=new T.BufferGeometry();
 for(let i=0;i<count;i++)for(let j=1;j<rows;j++)for(let k=1;k<cols;k++){
   let l=(i*rows+j)*cols+k;idx.push(l-cols-1,l-cols,l-1,l-1,l-cols,l);
 }
 g.setIndex(idx);g.setAttribute('position',new T.BufferAttribute(pos,3).setUsage(T.DynamicDrawUsage));
 g.setAttribute('strength',new T.BufferAttribute(alpha,1).setUsage(T.DynamicDrawUsage));
 const mat=new T.ShaderMaterial({transparent:true,side:T.DoubleSide,depthWrite:false,forceSinglePass:true,
 vertexShader:'attribute float strength;varying float a;varying vec3 w;void main(){a=strength;w=position;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}',
 fragmentShader:`varying float a;varying vec3 w;void main(){
 float f=sin(w.x*28.+sin(w.z*3.)*5.)*sin(w.z*24.+w.x*11.)*.18;
 gl_FragColor=vec4(.89,1.,.98,clamp(a*(1.+f),0.,1.));}`});
 const mesh=new T.Mesh(g,mat);mesh.frustumCulled=false;mesh.renderOrder=2;scene.add(mesh);
 const history=[];let last=0;
 function draw(r,all){
   const boat=r.offshore;
   if(last>=r.d||r.review)history.length=0;
   // Measure the trail along the traveled arc. A flat 10 m down-course
   // projection would stretch the wake to over 100 m at an 85° turn.
   const prev=history[0];
   const dist=prev?(boat?r.d-prev.s:Math.hypot(r.d-prev.s,r.x-prev.x)):0;
   const path=(prev?.path||0)+dist;
   const wet=boat?1:r.grip;
   if(!prev||dist>.26||dist>.001&&abs(prev.wet-wet)>.08)
     history.unshift({s:r.d,x:r.x,air:r.air,wet,path,heading:r.heading,load:r.bite*Math.sign(r.bank)});
   if(history.length>100)history.length=100;last=r.d;
   let end=0;
   for(let h=0;h<all.length&&end<count;h++){
     const o=all[h],own=h===0;
     if(own&&r.crashAge>=0){history.length=0;continue}
     if(!own&&(o.s-r.d>84||o.s<r.d-8||abs(o.x-r.x)>70))continue;
     const len=own?(boat?16:10):(boat?11:6);
     let index=1;
     for(let j=0;j<rows;j++){
       const q=j/(rows-1),back=q*len+(boat?1.38:.32);
       let angle=own&&!boat?r.heading:0,load=0;
       let s=(own?r.d:o.s)-back*cos(angle);
       let mid=o.x+back*sin(own?(boat?-atan(r.vx/r.speed):-angle):o.yaw),strength=own?(boat&&r.air>.13?0:wet):.73;
       if(own&&history.length>1){
         const target=path-back;
         while(index<history.length-1&&history[index].path>target)index++;
         const a=history[index-1],b=history[index],f=sat((a.path-target)/(a.path-b.path));
         if(!boat){s=a.s+(b.s-a.s)*f;angle=a.heading+(b.heading-a.heading)*f;load=a.load+(b.load-a.load)*f}
         mid=a.x+(b.x-a.x)*f;
         // A trailing fin draws a fainter wake until it clears the water.
         strength=boat?sat(1-(a.air+(b.air-a.air)*f)*4):a.wet+(b.wet-a.wet)*f;
       }
       const w=(boat?.72:.22)+q*(boat?2.45:1.55)+.13*sin(s*3.4+r.t*3)+.09*sin(s*6.7-r.t*4);
       for(let k=0;k<cols;k++){
         // Each section remembers which rail cut it. The foamy fan widens
         // outside the old arc and stays there during a change of edges.
         const u=(k-3)/3,fan=Math.sqrt(q)*load;
         const offset=w*u-fan*(1.15+.77*abs(u))+.12*load;
         const x=mid+offset*cos(angle),along=s-offset*sin(angle),l=(end*rows+j)*cols+k;
         pos[l*3]=x;pos[l*3+1]=r.surface(x,along,r.t)+.052+.05*abs(u)+max(0,-load*u)*.17*(1-q);pos[l*3+2]=r.d-along;
         const edge=k===1||k===5;
         alpha[l]=strength*(k===0||k===6?0:edge?.97:.47+.21*sin(j*5.7+s*1.6+k*2))*(1-q*q);
       }
     }
     end++;
   }
   g.setDrawRange(0,end*(rows-1)*(cols-1)*6);
   g.attributes.position.needsUpdate=g.attributes.strength.needsUpdate=true;
 }
 return draw;
}

// A closeout catches the tail first. The rolling front follows the actual
// slope across the course, then a short sheet passes over the camera.
function makeCloseout(scene,camera){
 const cols=104,rows=18;
 const g=new T.PlaneGeometry(1,1,cols,rows);
 const pos=g.attributes.position.setUsage(T.DynamicDrawUsage);
 const data=new Uint8Array(128*128);
 for(let i=0,seed=53;i<data.length;i++){
   seed=(Math.imul(seed,1664525)+1013904223)>>>0;data[i]=seed>>>24;
 }
 const noise=new T.DataTexture(data,128,128,T.RedFormat);
 noise.wrapS=noise.wrapT=T.RepeatWrapping;
 noise.magFilter=noise.minFilter=T.LinearFilter;noise.needsUpdate=true;
 const uniforms={grain:{value:noise},flow:{value:new T.Vector4()}};
 const surface=`varying vec2 v;uniform vec4 flow;uniform sampler2D grain;
   float froth(vec2 p){
     vec2 a=vec2(.34,-1.7)*flow.x;
     float n=texture2D(grain,(p*2.7+a)/128.).r;
     float b=texture2D(grain,(p*8.6+3.*a+n*2.1)/128.).r;
     float c=texture2D(grain,(p*26.-a+vec2(n,b)*4.)/128.).r;
     float d=texture2D(grain,(p*74.+a*4.)/128.).r;
     return n*.40+b*.30+c*.18+d*.12;
   }`;
 const roller=new T.Mesh(g,new T.ShaderMaterial({
   uniforms,transparent:true,depthWrite:false,forceSinglePass:true,side:T.DoubleSide,
   vertexShader:`varying vec2 v;varying float eye;
     void main(){v=uv;eye=distance(position,cameraPosition);gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
   fragmentShader:surface+`varying float eye;void main(){
     float slope=sin(v.y*3.14159);
     float n=froth(v*vec2(11.,3.4)+vec2(.0,flow.x*1.14));
     float cap=smoothstep(.22,.62,n+.27*slope-.12*v.y);
     vec3 col=mix(vec3(.045,.55,.63),vec3(.90,1.,.98),cap);
     float fringe=smoothstep(.0,.32,slope+.95*(n-.58));
     float edge=1.-smoothstep(.34,.50,abs(v.x-.5));
     gl_FragColor=vec4(col,edge*fringe*flow.y*(.36+.44*cap)*smoothstep(.85,3.8,eye));
   }`
 }));
 roller.name='Rolling whitewater';roller.visible=false;roller.frustumCulled=false;roller.renderOrder=3;scene.add(roller);
 const sheet=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
   uniforms,transparent:true,depthWrite:false,depthTest:false,
   vertexShader:`varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`,
   fragmentShader:surface+`void main(){
     float t=flow.x,surge=flow.z;
     vec2 p=vec2((v.x-.5)*flow.w,v.y);
     float rise=1.65*surge-.43+.13*abs(p.x)+.05*sin(10.*p.x+t*4.);
     if(v.y>rise+.27)discard;
     float n=froth(p*3.9-vec2(.23*t,1.48*t));
     float h=rise-v.y+.44*(n-.5);
     float cover=smoothstep(-.05,.14,h);
     float bubbles=smoothstep(.35,.68,n+.24-.90*max(.0,h));
     float light=clamp(.12+v.y*.54+n*.33,0.,1.);
     vec3 tint=mix(vec3(.006,.113,.25),vec3(.018,.73,.75),light*light);
     tint=mix(tint,vec3(.87,.99,1.),bubbles);
     gl_FragColor=vec4(tint,cover*flow.y*(.61+.21*bubbles));
   }`
 }));
 sheet.name='Closeout wash';sheet.visible=false;sheet.frustumCulled=false;sheet.renderOrder=89;camera.add(sheet);
 let prev,crest=0;
 return function(r){
   const pressure=r.offshore?0:sat(r.washPressure||0);
   if(prev!==r||!pressure){prev=r;crest=0}
   // During a wipeout the breaking water dissipates in place rather
   // than running backwards across the surfer as pressure drops.
   crest=r.review?(r.swallowed?1:pressure):r.crashAge>=0?max(crest,pressure):pressure;
   roller.visible=pressure>.005;sheet.visible=!r.review&&roller.visible&&crest>.21;
   if(!roller.visible)return 0;
   const t=r.t,alpha=sat(pressure*1.35);
   uniforms.flow.value.set(t,alpha,crest,camera.aspect);
   const reach=2.96-5.22*crest;
   for(let i=0;i<=cols;i++){
     const dx=11*(i/cols-.5),x=r.x+dx;
     const z=reach-.11*dx+.23*sin(dx*2.1+t*3.6)+.14*sin(6.7*dx-4*t);
     const y0=r.surface(x,r.d-z,t),y1=r.surface(x,r.d-z-1.6,t),y2=r.surface(x,r.d-z-3.2,t);
     const height=(.16+2.25*crest*crest)*(1+.18*sin(4*dx-6*t)+.12*sin(12*dx+7*t));
     for(let j=0;j<=rows;j++){
       const q=j/rows,u=sin(Math.PI*q);
       const base=q<.5?y0+2*q*(y1-y0):y1+(2*q-1)*(y2-y1);
       const roll=height*(1.45-q)*Math.sqrt(max(0,u))*(1+.085*sin(dx*16+q*23+t*11));
       pos.setXYZ(j*(cols+1)+i,x,base+roll-.045,z+3.2*q-.57*roll);
     }
   }
   pos.needsUpdate=true;
   return crest;
 };
}

function makeSpray(scene){
 // Ballistic droplets, floating foam and distant spindrift share one draw.
 // Reuse the same buffers as the slider changes. Only the active prefix
 // is simulated, uploaded and drawn, even after switching tracks.
 const dropsAt100=1250,lipAt100=920,maxScale=6;
 const capacity=(dropsAt100+parcelCount+lipAt100)*maxScale;
 const A=new Float32Array(capacity*3),b=new Float32Array(capacity*2);
 const lives=new Float32Array(dropsAt100*maxScale),vel=new Float32Array(lives.length*3);
 const pos=new T.BufferAttribute(A,3).setUsage(T.DynamicDrawUsage);
 const sprite=new T.BufferAttribute(b,2).setUsage(T.DynamicDrawUsage);
 const g=new T.BufferGeometry();g.setAttribute('position',pos);g.setAttribute('sprite',sprite);
 const pointScale={value:1};
 const m=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{pointScale},
 vertexShader:`uniform float pointScale;attribute vec2 sprite;varying float alpha;void main(){
 if(sprite.y<.001){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;alpha=0.;return;}
 vec4 cp=viewMatrix*vec4(position,1.);gl_Position=projectionMatrix*cp;
 gl_PointSize=clamp(pointScale*sprite.x/max(.2,-cp.z),1.,48.*pointScale);alpha=sprite.y;}`,
 fragmentShader:`varying float alpha;void main(){
 float r=length((gl_PointCoord-vec2(.5))*2.);if(r>1.)discard;
 gl_FragColor=vec4(.93,.994,1.,(1.-smoothstep(.42,1.,r))*alpha);}`});
 const p=new T.Points(g,m);p.frustumCulled=false;p.renderOrder=3;scene.add(p);
 let cursor=0,lastD=0,lastT=0,lastCount=-1;
 return function(r,crest){
   const sea=r.offshore,scale=r.review?0:sea?1:clamp(r.options.spray*.01,0,maxScale);
   const pool=Math.round((sea?880:dropsAt100)*scale);
   const foam=sea?0:Math.round(parcelCount*scale),mist=sea?0:Math.round(lipAt100*scale*sat(r.coast.height/.35));
   const foamEnd=pool+foam,N=foamEnd+mist;
   const reset=r.t<lastT||r.t-lastT>.3||!r.t;
   const dt=reset?0:r.t-lastT,dz=r.d-lastD;
   if(reset||N!==lastCount){
     cursor=0;lives.fill(0);b.fill(0);lastCount=N;
     // Denser spray uses finer droplets to keep the rider in view.
     pointScale.value=Math.pow(max(1,scale),-.32);
     g.setDrawRange(0,N);p.visible=N>0;
   }
   lastD=r.d;lastT=r.t;
   if(!N)return;
   for(let i=0;i<pool;i++){
     if(lives[i]<=0)continue;
     lives[i]-=dt;
     const j=i*3;
     A[j]+=dt*vel[j];A[j+1]+=dt*vel[j+1];A[j+2]+=dt*vel[j+2]+dz;
     vel[j+1]-=dt*14;b[2*i+1]=sat(lives[i]*5)*.88;
   }
   const across=sin(r.boardAngle),along=cos(r.boardAngle);
   const bite=sea?0:r.bite,side=Math.sign(r.bank),flow=sat(r.speed/32);
   const rate=sea?1830*(1+.5*abs(r.steer)+r.foam):1150*(1+2.55*bite+1.42*r.foam+1.5*sat(r.sink*3));
   const n=Math.floor(dt*rate*scale*(sea?1:r.grip)+random());
   const drops=sea&&r.air>=.2?0:n;
   if(r.crashAge<0)for(let k=0;k<drops;k++){
     const i=cursor++%pool,j=i*3;
     const sample=sea?1:random();
     const crest=sample<.31*bite,fan=!crest&&sample<.89*bite;
     const f=crest?side:fan?-side:(random()>.5?1:-1);
     const power=1+r.foam*.64+r.jolt*2.7+(sea?max(0,-f*r.steer)*1.6:0);
     const back=sea?.70+random()*1.03:crest?random()*1.42-.91:fan?.38+random()*.56:.04+random()*.71;
     const acrossDeck=sea?f*.65:crest?side*(.21+random()*.13):fan?side*(.21-random()*.32):f*.19;
     const lag=sea||crest?0:random()*min(dt,.042)*r.speed;
     A[j]=r.x+(sea?acrossDeck-back*r.vx/max(10,r.speed):acrossDeck*along-back*across-lag*sin(r.heading));
     A[j+2]=back*along+acrossDeck*across+lag*cos(r.heading);
     A[j+1]=sea?r.y+.03-r.pitch*back:r.y+.042-(back+lag)*Math.tan(r.pitch)+acrossDeck*Math.tan(r.surfaceRoll);
     // During a skim, spray still starts on the water even if the deck is clear.
     if(!sea&&r.airtime)A[j+1]=r.surface(A[j],r.d-A[j+2],r.t)+.045;
     // Water pressed out from under the back foot fans across the wake.
     // Couple the height and sideways velocity so the spray forms a sheet.
     const jet=fan?(.38+random()*.62)*bite*(.45+.73*flow):0;
     const spray=f*(crest?.35+random()*1.6:fan?2+9.7*jet:(.65+random()*3.05)*power);
     vel[j+1]=fan?1.12+jet*(3.25+random()*2.2):((random()**2*3.8+.4)*power*(sea?1.45:.73));
     const speed=r.speed*(crest?.50+random()*.30:fan?.42+random()*.30:.12+random()*.49);
     if(!sea){
       if(crest)vel[j+1]=1.25+random()*3.2*bite;
       if(fan)vel[j+1]*=1.18;
       vel[j+1]+=clamp(spray*Math.tan(r.surfaceRoll)+speed*Math.tan(r.pitch),-4,5);
     }
     vel[j]=spray*along+speed*across;vel[j+2]=spray*across-speed*along;
     lives[i]=crest?.08+random()*.1:fan?.23+.22*random():.12+random()*.34;
     b[i*2]=(5+random()**2*(crest?44:fan?79:65))*(sea?1.45:1);b[i*2+1]=random()*.95;
   }
   // Throw droplets ahead of the collapsing whitewater. The spray
   // shares the same density setting, slots and draw as the board wake.
   if(crest>0){
     const count=Math.floor(dt*scale*2900*sat(r.washPressure||0)+random());
     for(let k=0;k<count;k++){
       const i=cursor++%pool,j=3*i,dx=(random()-.5)*7.1;
       const x=r.x+dx,z=3.45-5.22*crest-.11*dx+random()*.72;
       A[j]=x;A[j+2]=z;
       A[j+1]=r.surface(x,r.d-z,r.t)+(.13+1.65*crest*crest)*(.44+.6*random());
       vel[j]=(random()-.5)*4;vel[j+1]=(1.3+4.8*random())*(.63+.62*crest);
       vel[j+2]=-r.speed*cos(r.heading)-1.2-5*random();
       lives[i]=.14+.32*random();b[2*i]=9+83*random()**2;b[2*i+1]=.9*random();
     }
   }
   // Sample across the whole physics patch. More visible flecks than
   // parcels means scattering several around each disturbed column.
   const parcels=sea?null:r.water.particles,sources=sea?0:min(foam,parcels.length);
   for(let k=0;k<sources;k++){
     const index=Math.floor((k+(k*.618034)%1)*parcels.length/sources);
     const water=parcels[index],active=water.mass&&water.energy>=.035&&r.crashAge<0;
     const y=active?r.surface(water.x,water.s,r.t)+max(.014,.048+water.y*.56):0;
     for(let q=k;q<foam;q+=sources){
       const i=pool+q,j=i*3;
       if(!active){b[2*i+1]=0;continue}
       const spread=q===k?0:.085;
       A[j]=water.x+spread*cos(q*2.4);A[j+1]=y+spread*.44;
       A[j+2]=r.d-water.s+spread*sin(q*2.4);
       b[2*i]=9+22*water.energy*(.5+.5*sin(46.17*i));
       b[2*i+1]=.74*water.energy;
     }
   }
   // Reuse a crest sample across a cluster of droplets at high density.
   // Stable material coordinates keep the spindrift from flickering.
   for(let k=0;k<min(mist,lipAt100);k++){
     const seed=dropsAt100+parcelCount+k,s=r.d-9+((seed*7.83-r.d+999999)%71+71)%71;
     const q=r.phase(s),angle=lipAngle(q,r.t,r.coast.bands),a=axis(q,r.t);
     // As the roof falls, transfer the spray to the moving foam front.
     const fold=closure(q,r.t,r.coast.bands),wash=washout(q,r.t,r.coast.bands);
     const breaking=wash>0&&(fold>.83||k%2===0);
     const x=a+(breaking?washCentre(q,r.t,r.coast.bands)+2.2*sin(12.13*s):lipReach(q,r.t,r.coast.bands)),w=wall(q,r.t,r.coast.height,r.coast.bands);
     const c=r.coast,ground=swell(x,q,r.t,c.sharpness,c.frequency,c.height,c.rate,c.bands);
     const lip=breaking?0:w*(1+sin(angle))+swell(a+4.4,q,r.t,c.sharpness,c.frequency,c.height,c.rate,c.bands)*.4+ground*.6;
     const hit=breakAt(q,r.t),front=coastFront(q,r.t);
     const bed=ground+w*bankRise(x-a);
     const y=(breaking?bed:lipDrop(lip,bed+.2-.2/max(.05,c.height),1,hit)+(-.32+.94*hit)*detailScale(c.height))*c.height;
     const opacity=breaking?.62*wash:.78*front*(1-sat((fold-.64)*5.3));
     const edge=x*c.lateral+.19*cos(s*3.1+r.t);
     const lift=c.roughness*chop(x*c.lateral,s,r.t);
     for(let v=k;v<mist;v+=lipAt100){
       const i=foamEnd+v,j=i*3,f=(i*.618034+r.t*1.6)%1;
       A[j]=edge-f*(.42+.84*sin(i*7.8));
       A[j+1]=y+lift+f*(breaking?2.7+1.6*sin(i*1.79)-3.4*f:1.9*sin(i*1.79)-2.4*f);
       A[j+2]=r.d-s+(v===k?0:.12*sin(i*4.2));
       b[i*2]=(18+100*(.5+.5*cos(i*11.54)));b[i*2+1]=opacity*(1.-f);
     }
   }
   pos.clearUpdateRanges();pos.addUpdateRange(0,3*N);pos.needsUpdate=true;
   sprite.clearUpdateRanges();sprite.addUpdateRange(0,2*N);sprite.needsUpdate=true;
 };
}

// The shoulder stream belongs to the rider in the current view. The
// detached arms are live physics objects, hidden during replay.
export function makeArmLosses(scene,hero,display=scene){
 const torso=hero.getObjectByName('Sun and swell jersey');
 const cap=new T.IcosahedronGeometry(.073,0);
 const material=new T.MeshLambertMaterial({color:0x9e1124,flatShading:true});
 const arms=[-1,1].map((side,i)=>{
   const parts=['Sleeve and upper arm','Forearm','Hand'].map(name=>hero.children.filter(m=>m.name===name)[i]);
   const mark=new T.Mesh(cap,material);
   mark.name='Shoulder';mark.visible=false;mark.position.set(.196*side,.422,0);
   mark.scale.set(.73,1,1);torso.add(mark);
   return {side,bit:1<<i,parts,mark};
 });
 const bleeding=makeBleeding(display,arms),loose=[];
 function release(a){
   a.pieces.reset();a.loss=a.context=null;
 }
 function reset(){
   bleeding.reset();
   for(const a of loose)if(a.loss)release(a);
   for(const a of arms){
     a.mark.visible=false;
     for(const m of a.parts)m.visible=true;
   }
 }
 function update(r){
   const show=!r.offshore&&r.goreEnabled!==false;
   const riding=show&&(r.crashAge??-1)<0&&!r.over;
   for(const a of arms){
     const lost=riding&&!!(r.lostArms&a.bit);
     if(lost!==a.mark.visible){
       a.mark.visible=lost;
       for(const m of a.parts)m.visible=!lost;
     }
   }
   bleeding.update(r);
   if(r.review)return;
   // A clash can release the same side on two different riders. Key by
   // loss object so no piece can displace another rider's arm.
   const losses=r.armLosses;
   for(const a of loose)if(a.loss&&(!show||!losses?.includes(a.loss)))release(a);
   if(!show||!losses?.length)return;
   for(const loss of losses){
     let a=loose.find(p=>p.loss===loss)??loose.find(p=>!p.loss);
     if(!a){a={pieces:makeBreakaway(scene)};loose.push(a)}
     if(loss!==a.loss){
       a.loss=loss;
       a.context={fall:loss.fall,armOnly:true,surface:r.surface,coast:r.coast};
       a.pieces.start(a.context);
     }
     a.context.t=r.t;a.context.d=r.d;a.context.coast=r.coast;
     a.pieces.update(a.context);
   }
 }
 return {update,reset};
}

// Ride owns each struck surfer's motion, including the recoil on the
// player. Reuse the visual effects without restarting the fall on redraw.
function makeStrikes(scene){
 const pool=[];
 function release(slot){
   slot.pieces.reset();slot.hit=null;
 }
 function reset(){for(const slot of pool)release(slot)}
 function update(r){
   for(const slot of pool)if(slot.hit&&!r.strikes.includes(slot.hit))release(slot);
   for(const hit of r.strikes){
     let slot=pool.find(p=>p.hit===hit);
     if(!slot){
       slot=pool.find(p=>!p.hit);
       if(!slot){
         slot={pieces:makeBreakaway(scene)};pool.push(slot);
       }
       slot.hit=hit;
       slot.pieces.start(hit);
     }
     slot.pieces.update(r);
   }
 }
 return {update,reset};
}

// A few pictures with everything that can happen on one of the tracks, for
// World.warm(). Their only purpose is to make what draws them.
function* rehearse(world,sea,options){
 const r=new Ride(sea,()=>{},112,options),h=1/60;
 const pass=()=>{r.t+=h;r.d+=.3},rider=(skin,x,s)=>({id:skin,skin,x:r.x+x,s:r.d+s,yaw:0,v:6,deflect:0});
 r.idle(0);r.traffic=[1,2,3,4,5,6].map(i=>rider(i,2*i-7,3+4*i));
 // Foam around the lens. A still picture has other buffers than a moving one.
 if(!sea)r.washPressure=.9;
 world.draw(r,0,false);yield;
 pass();world.draw(r,h,false);yield;
 r.washPressure=0;pass();r.y-=sea?0:3;world.draw(r,h,true);yield;
 if(sea)return;
 // Back above the water, with spray in the face.
 r.y+=3;r.t+=.5;r.railSpray=[{id:1,time:r.t-.2,side:0,power:1}];world.draw(r,h,true);yield;
 // The rider and the others fall to pieces, live and in the replay.
 const tape=new ReplayBuffer(),view=new ReplayView(),fall=(other,x)=>({kind:'body-board',speed:26,side:1,g:90,impulse:9,normalX:-.3,normalS:1,
   vx:0,vy:2,fraction:1,cutPart:'waist',cutSide:1,impactPoint:{x:.05,y:1.05,z:0},impactDir:{x:-.3,y:.1,z:1},rig:makeSurfer(other.skin,true),
   contact:{kind:'body-board',playerPart:'waist',otherPart:'board nose',point:{x,y:r.y+1.05,s:r.d},other,otherId:other.id,fraction:1,time:r.t,speed:26,g:90}});
 r.railSpray=[];r.goreEnabled=true;tape.capture(r);
 const all=r.traffic;r.traffic=[];r.startFall(fall(all[0],r.x));
 for(const o of all)r.strikeRider(o,o.x,o.s-.1,0,h,fall(o,o.x));
 for(let i=0;i<12;i++){r.advanceCrash(h);tape.capture(r)}
 world.draw(r,h,false);yield;
 world.draw(view.sample(tape.clip,r.t),0,false,{view,angle:{yaw:.4,pitch:.5},zoom:1,pov:false});
}

export class World{
 constructor(canvas){
   this.canvas=canvas;
   const renderer=this.renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
   const scene=this.scene=new T.Scene();
   this.camera=new T.PerspectiveCamera(61,1,.065,570);
   scene.add(this.camera);this.pov=makePOV(this.camera);
   assign([this.camera],layers.shared);
   const props=new Set(this.camera.children);
   this.lens=makeLens(this.camera);
   assign(this.camera.children.filter(o=>!props.has(o)),layers.overlay);
   this.recovery=makePOVRecovery();
   scene.fog=new T.FogExp2(0xffdfbb,.0082);
   const hemi=new T.HemisphereLight(0xfff6ee,0x8bc4ef,1.92);
   const sun=new T.DirectionalLight(0xffefd7,2.38);sun.position.set(-5,9,-4);
   const rim=new T.DirectionalLight(0xffe6c6,.64);rim.position.set(1,3,5);
   scene.add(sun,hemi,rim);
   const before=new Set(scene.children);
   const ocean=makeOcean(scene);this.scenery=makeScenery(scene);
   this.ocean=(r,clearance)=>this.look==='realistic'?this.hd.update(r,this.step,clearance,this.view):ocean(r,clearance);
   assign(scene.children.filter(o=>!before.has(o)),layers.classic);
   this.hero=[makeSurfer(),makeBoat()];scene.add(...this.hero);
   this.head=this.hero[0].getObjectByName('Windswept hair');this.eye=new T.Vector3();
   // Hide the whole live effect pass while scrubbing. Recreating it on
   // return would fire old splashes a second time and restart blood trails.
   this.liveEffects=new T.Group();scene.add(this.liveEffects);
   this.replayEffects=[];
   this.pieces=makeBreakaway(this.liveEffects);this.breakId=0;
   this.strikes=makeStrikes(this.liveEffects);
   this.armLosses=makeArmLosses(this.liveEffects,this.hero[0],scene);
   this.others=[[],[]];
   const shared=new Set(scene.children),lenses=new Set(this.camera.children);
   this.trails=makeTrails(scene);this.spray=makeSpray(scene);this.splash=makeSplash(scene);
   this.bow=makeBow(scene);
   this.closeout=makeCloseout(scene,this.camera);
   this.shadow=new T.Mesh(new T.CircleGeometry(1,28),new T.MeshBasicMaterial({transparent:true,color:0x001d3e,opacity:.31,depthWrite:false,side:T.DoubleSide}));
   this.shadow.geometry.rotateX(-Math.PI/2);scene.add(this.shadow);
   assign(scene.children.filter(o=>!shared.has(o)),layers.classic);
   assign(this.camera.children.filter(o=>!lenses.has(o)),layers.overlay);
   assign([sun,hemi,rim],layers.classic);
   this.look='classic';this.sunset=scene.fog;this.setLook('classic');
   this.quality=1;this.resize();this.prev=null;this.losses=0;this.pace=makePace();
   // A lost context takes the baked sky, coast and foam with it. While the
   // look is being prepared, warm() reports the loss instead.
   canvas.addEventListener('webglcontextlost',()=>this.losses++);
   canvas.addEventListener('webglcontextrestored',()=>{
     if(this.warming)return;
     if(this.hd){
       this.drop();
       try{this.setLook(this.look)}catch(err){console.error(err);this.setLook('classic')}
     }
     // A paused ride or replay has no frame coming that would fill the empty picture.
     dispatchEvent(new Event('resize'));
   });
 }
 // Both looks draw the same ride. The realistic kit is built on demand
 // and shares this renderer, the camera, the surfers and their injuries.
 setLook(look){
   const next=look==='realistic'?'realistic':'classic';
   if(next==='realistic'&&!this.hd)try{this.hd=makeRealistic(this)}catch(err){this.drop();throw err}
   if(next!==this.look){this.prev=null;this.hd?.reset()}
   this.look=next;
   this.scene.fog=next==='realistic'?this.hd.air:this.sunset;
   this.camera.layers.disableAll();
   for(const layer of [layers.shared,layers.classic,layers.overlay])this.camera.layers.enable(layer);
   if(next==='classic'){this.camera.near=.065;this.camera.far=570;this.camera.updateProjectionMatrix()}
 }
 // True when an animation should leave out this refresh of the screen.
 skip(now){return this.look==='realistic'&&!this.pace.due(now/1000)}
 // Remove the kit, also after it failed halfway through a build or a frame.
 drop(){
   const {renderer}=this;this.hd?.remove();this.hd=null;this.warmed=undefined;
   renderer.setRenderTarget(null);renderer.autoClear=true;renderer.setClearColor(0,1);
 }
 // Settles once the context works, or fails if the browser keeps it.
 usable(){
   return new Promise((ok,no)=>{
     if(!this.renderer.getContext().isContextLost())return ok();
     this.canvas.addEventListener('webglcontextrestored',ok,{once:true});
     setTimeout(()=>no(new Error('The graphics context did not come back')),8000);
   });
 }
 // Has the realistic look been built and rehearsed for this track?
 ready(sea){return !!this.warmed?.[+sea]}
 // Do both, behind the loading message. Play then finds every program,
 // buffer and model in place. pause(ms) lets the page breathe and aside() is
 // other work for this thread while the driver is busy.
 async warm(sea,options,pause,aside){
   const {renderer,canvas:{style},losses}=this,gl=renderer.getContext();
   style.visibility='hidden';this.warming=true;
   try{
     if(!this.hd){
       const steps=raise(this);let step;
       while(!(step=steps.next()).done)await pause();
       this.hd=step.value;
     }
     this.setLook('realistic');
     const {hd}=this,{sky}=hd.parts,paint=()=>sky.update({r:{offshore:sea},clearance:1}),act=async run=>{
       const scenes=rehearse(this,sea,options);this.prev=null;hd.reset();
       while(!run(()=>scenes.next()).done)await pause();
     };
     paint();await pause();
     // First without pictures, so the driver can compile all programs at once.
     await act(hd.motions);
     while(!sky.done)paint();
     aside?.();await pause();
     while(!hd.settled())await pause(8);
     hd.check();await act(draw=>draw());hd.stock();
     const fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);gl.flush();
     while(gl.getSyncParameter(fence,gl.SYNC_STATUS)!==gl.SIGNALED&&!gl.isContextLost())await pause(4);
     gl.deleteSync(fence);
     // The next picture belongs to a new ride.
     this.prev=null;hd.reset();
     if(gl.isContextLost()||losses!==this.losses)throw new Error('The graphics context was lost');
     (this.warmed??=[])[+sea]=true;
   }finally{this.warming=false;renderer.setRenderTarget(null);style.visibility=''}
 }
 present(){
   if(this.look==='realistic')this.hd.render();
   else this.renderer.render(this.scene,this.camera);
 }
 resize(){
   // A hidden frame can report no size at all. Never let that become NaN.
   const w=innerWidth||1,h=innerHeight||1;const cam=this.camera;
   cam.aspect=w/h;cam.updateProjectionMatrix();
   this.renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.65,Math.sqrt(2350000/(w*h)))*this.quality);
   this.renderer.setSize(w,h,false);
 }
 fresh(r){
   this.strikes.reset();
   this.armLosses.reset();
   this.recovery.reset();this.riderLook=null;
   this.prev=r;this.breakId=0;this.pieces.reset();this.camX=r.x;this.camY=r.y+(r.offshore?4.1:2.5);
   this.camPitch=-.21;this.camTurn=r.heading;this.camRoll=0;
   this.surfSlope=0;
   // The classic haze. The realistic look carries its own.
   const fog=this.sunset??this.scene.fog;
   fog.color.set(r.offshore?0xffbe94:0xffe2c6);fog.density=r.offshore?.0053:.0088;
   for(const pool of this.others)for(const obj of pool)obj.visible=false;
 }
 // The solver and the other replay angles still need the full head.
 // Hide both its dry and underwater meshes only during this draw.
 renderView(head){
   if(!head){this.present();return}
   const visible=head.visible;
   head.visible=false;
   try{this.present()}
   finally{head.visible=visible}
 }
 // Only the player fades as the lens clears the back of their head.
 // The regular materials are shared with traffic and the replay rigs.
 renderPullback(hero,opacity){
   if(!this.fades){
     const copies=new Map();
     this.fades=[];
     hero.traverse(mesh=>{
       if(!mesh.isMesh)return;
       const original=mesh.material;
       if(!copies.has(original)){
         const fade=original.clone();
         fade.transparent=true;fade.forceSinglePass=true;
         copies.set(original,fade);
       }
       this.fades.push({mesh,original,fade:copies.get(original)});
     });
   }
   for(const {mesh,fade} of this.fades){fade.opacity=opacity;mesh.material=fade}
   try{this.present()}
   finally{for(const {mesh,original} of this.fades)mesh.material=original}
 }
 draw(r,dt,fp,review=null,cameraPreview=null){
   const sea=r.offshore,mode=+sea,cam=this.camera;
   const crashing=r.crashAge>=0;
   const deathPOV=crashing&&fp&&!sea&&!review&&!cameraPreview&&r.options.povFall===1;
   if(review)fp=!!review.pov&&!sea;
   if(crashing)fp=false;
   this.liveEffects.visible=!review;
   const fresh=!review&&r!==this.prev;
   if(fresh)this.fresh(r);
   const step=fresh?1:dt;
   this.step=dt;
   const realistic=this.look==='realistic',reach=realistic?280:135;
   const flying=!sea&&r.airtime>0&&!crashing;
   // The collider and camera use the same airborne pose as the live rig.
   const glide=sea||crashing?0:r.glide;
   const S=(x,z)=>r.surface(x,r.d-z,r.t);
   if(!realistic)this.scenery.update(r.d,r.t,sea,S,r.coast.left);
   const hero=this.hero[mode];this.hero[1-mode].visible=false;hero.visible=!fp&&!crashing;
   hero.position.set(r.x,r.y+(sea?.11:r.deckHeight),0);
   // The deck rolls into the working rail while the fins follow the moving water.
   const yaw=sea?-atan(r.vx/max(9,r.speed))*.9:-r.boardAngle;
   hero.rotation.set(r.pitch+(sea?.032:0),yaw,r.roll,'YXZ');
   // A visual offset only. Never feed vibration into the swept contacts.
   // In POV the eye follows the head, so attenuate the movement there
   // and keep the eye completely steady when camera shake is off.
   const vibration=sea||crashing?0:(r.squatLoad||0)*(fp ? .4*r.options.shake : 1);
   hero.userData.pose(r.steer,r.poseCrouch??min(1,r.crouch+1.6*r.sink),sea?sat(r.air*.5):glide,r.t,r.bite,r.bank,r.airYaw,r.tremble,r.jumpFlex,r.airKick,vibration);
   if(crashing&&!review){
     if(this.breakId!==r.crashCount){
       this.breakId=r.crashCount;
       this.pieces.start(r);
     }
     this.pieces.update(r,dt);
   }else if(!review&&this.breakId){this.pieces.reset();this.breakId=0}
   const shadow=this.shadow;shadow.visible=!crashing;
   shadow.position.set(r.x,S(r.x,0)+.036,0);
   const shX=sea?0:sin(r.boardAngle),shZ=sea?1:cos(r.boardAngle);
   const shPitch=(S(r.x+.4*shX,-.4*shZ)-S(r.x-.4*shX,.4*shZ))/.8;
   const shRoll=(S(r.x+.3*shZ,.3*shX)-S(r.x-.3*shZ,-.3*shX))/.6;
   shadow.rotation.set(atan(shPitch),yaw,atan(shRoll),'YXZ');
   shadow.scale.set(sea?.99:.45+.14*glide,1,sea?2.24:1.26+.18*glide);
   shadow.material.opacity=.35/(1+r.air*.31)*max(.12,1-r.sink*10);
   const pool=this.others[mode];let n=0;
   for(const o of r.traffic){
     const z=r.d-o.s;
     if(z>9||z<-(sea?185:reach)||abs(o.x-r.x)>155)continue;
     let item=pool[n];
     if(!item||item.userData.skin!==o.skin){
       if(item)this.scene.remove(item);
       item=pool[n]=(sea?makeBoat:makeSurfer)(o.skin);item.userData.skin=o.skin;this.scene.add(item);
     }
     n++;item.visible=true;
     placeTraffic(item,o,r.surface,r.t,r.d,sea);
     if(!sea)updateTrafficArms(item,o,r.goreEnabled);
   }
   for(let i=n;i<pool.length;i++)pool[i].visible=false;
   if(!review)this.strikes.update(r);
   this.armLosses.update(r);
   // The realistic kit draws its own water effects.
   if(!realistic){this.trails(r,[r,...r.traffic]);this.spray(r,this.closeout(r));this.splash(r)}
   this.view={fp:!!(fp&&!sea),review:!!review,deathPOV,pov:!!review?.pov&&!sea};
   if(this.reviewGroup&&this.reviewGroup!==review?.view.group){
     this.scene.remove(this.reviewGroup);this.reviewGroup=null;
     for(const fx of this.replayEffects){fx.blood.reset();fx.organs(null,null,0)}
   }
   if(review){
     if(!this.reviewGroup){this.reviewGroup=review.view.group;this.scene.add(this.reviewGroup)}
     const effects=review.view.effects;
     for(let i=0;i<Math.max(effects.length,this.replayEffects.length);i++){
       const fx=this.replayEffects[i]??={blood:makeImpact(this.scene),organs:makeOrgans(this.scene)};
       const c=effects[i];
       if(!c){fx.blood.reset();fx.organs(null,null,0);continue}
       fx.blood.seek(c,c.hit,r.t-c.hit.time);
       const hit=organHit(c);fx.organs(c,hit,r.t-hit.time);
     }
     const pov=review.pov&&!sea;
     let clearance=1;
     if(pov)clearance=aimReplayPOV(cam,review,hero);
     else aimReplay(cam,review.view,review.angle,review.zoom);
     this.ocean(r,clearance);
     const nose=this.pov(r,pov&&!review.view.player,glide,hero,clearance,1,review);
     if(!realistic)this.bow(r,nose);
     this.lens(r,pov&&!review.view.player,0,clearance);
     this.renderView(pov&&review.view.player?.getObjectByName('Head'));return;
   }
   if(deathPOV){
     const head=this.pieces.head;
     const clearance=aimFallPOV(cam,r,head,this.riderLook);
     if(r.life)this.recovery.remember(cam,r,clearance);
     this.hitLens=false;
     this.ocean(r,clearance);this.pov(r,false);if(!realistic)this.bow(r);this.lens(r,false,0,clearance);
     this.renderView(head);return;
   }
   if(!fp||sea){this.recovery.reset();this.riderLook=null}
   const pullback=crashing?sat(r.crashAge*4.4):0;
   const hz=sea?7.25:5.25+1.35*pullback+.57*glide;
   const back=fp?(sea?.88:.22):hz*(cam.aspect<.86?1.27:1);
   // Rotate the chase camera around the surfer. The shorter arc leaves the
   // turn visible, while first person looks along the rider's actual path.
   let x,z=back,yawCam,slope;
   if(sea){
     const slack=fp?0:clamp(r.vx*.064,-.97,.97)*Math.min(1,cam.aspect/.98);
     this.camX=approach(this.camX,r.x-slack,fp?55:cam.aspect<.82?25:17,step);
     x=this.camX;yawCam=-.068*r.steer;
     const look=13/max(18,r.speed);
     const ahead=r.surface(r.x+r.vx*look,r.d+13,r.t+look);
     slope=r.airtime?Math.atan2(r.vy,r.speed):atan((ahead-r.y)/13);
   }else{
     this.camTurn=approach(this.camTurn,crashing?0:r.heading,fp?17:9,step);
     const turn=this.camTurn*(fp?1:cam.aspect<.86?.53:.34);
     z=back*cos(turn);x=r.x-back*sin(turn);
     if(!fp)x=min(x,r.center(r.d-z)+2.92*r.coast.lateral);
     const lookAhead=fp?0:.12*this.camTurn*min(1,cam.aspect);
     yawCam=-Math.atan2(r.x-x,z)-lookAhead;
     if(fp){
       // The eye sits between the two eyes of the same articulated pose
       // used for contact. Roll, crouch and deck draft are already in it.
       hero.updateMatrixWorld(true);
       this.eye.set(0,.009,-.104).applyMatrix4(this.head.matrixWorld);
       x=this.eye.x;z=this.eye.z;
     }
     // Look along the flight path once clear of the crest. Waves
     // passing under the board should not pitch the camera in midair.
     const path=flying?Math.atan2(r.vy,r.speed):atan((S(r.x+8*sin(r.heading),-8*cos(r.heading))-S(r.x,0))/8);
     this.surfSlope=approach(this.surfSlope,path,flying?10:20,step);
     slope=this.surfSlope;
   }
   let apron=S(x,z);
   // A high, steep wall can stand between the board and chase camera.
   // Slide along the face toward open water before lifting the camera.
   if(!sea&&!fp&&apron>r.y+2.6){
     for(let i=0;i<4&&apron>r.y+2.6;i++){
       const gradient=(S(x+.18,z)-S(x-.18,z))/.36;
       if(abs(gradient)<.1)break;
       const next=x-clamp((apron-r.y-1.6)/gradient,-1.7,1.7);
       const y=S(next,z);
       if(y>=apron)break;
       x=next;apron=y;
     }
     yawCam=-Math.atan2(r.x-x,z);
   }
   const drop=sea?clamp(.24+r.speed*.0008-.32*slope+.016*r.air,.08,.54):clamp(.226-.2*slope+.035*glide,.16,.34);
   const h=fp?1.48-r.crouch*.19:(sea?3.77+r.air*.045:2.51-.22*glide);
   const targetY=fp&&!sea?this.eye.y:r.y+h-(sea?0:.14*r.bite+.4*r.sink)-(fp?0:clamp(slope*back*.40,-1.1,.79));
   this.camY=approach(this.camY,targetY,fp?24:sea?15:19,step);
   if(!sea)this.camY=min(this.camY,targetY+1);
   const target=crashing?max(r.y+.1,r.fall.focus.y+.08):r.y;
   const y=fp&&!sea?this.eye.y:crashing?max(apron+1.28,target+2.1+.31*pullback):
     max(this.camY,apron+(fp?.69:sea?1.55:.96),r.y+(fp?.91:1.71));
   const pitch=crashing?-atan((y-target)/back):fp?clamp((r.pitch*.25+slope*.4)-.098-.072*glide-.11*(r.jumpFlex||0),-.56,.36)
     :-.66*drop-.34*atan((y-r.y-.91)/back)+.034;
   this.camPitch=approach(this.camPitch,pitch,8,step);
   // Keep the rider framed when forced up by water behind the tail.
   if(!sea&&!fp){
     const centre=-Math.atan2(y-target-(crashing?0:.8),Math.hypot(x-r.x,z));
     this.camPitch=clamp(this.camPitch,centre-.28,centre+.30);
   }
   const bankView=sea?-.052*r.steer*(1+.6*r.lean):-(fp?.21:.07)*r.bank;
   this.camRoll=approach(this.camRoll,bankView,7,step);
   // Keep the eye on the actual head. Add a small angular vibration
   // from short-wave impacts and a slower pulse from a sustained carve.
   const shake=sea||r.options.shake,driving=shake&&!sea&&!crashing;
   const rough=driving?r.grip*r.chopLoad:0,load=driving?r.grip*r.strain:0;
   const tick=r.t,jolt=shake?r.jolt:0;
   const nod=rough*(.0028*sin(66*tick)+.0016*sin(43*tick))+.0025*load*sin(56*tick+.44*sin(9*tick));
   const shakeRoll=.0025*rough*sin(51*tick)+.0027*load*sin(77*tick);
   if(fp&&!sea)cam.position.copy(this.eye);
   else cam.position.set(x+jolt*.17*sin(tick*58),y+jolt*.12*cos(tick*67),z);
   cam.rotation.set(this.camPitch+nod,yawCam,this.camRoll+shakeRoll,'YXZ');
   const fov=(fp?72:sea?63:60)+sat((r.speed-18)/31)*7+(cam.aspect<.8?10:0);
   if(abs(cam.fov-fov)>.05||this.hitLens&&cam.fov!==fov){cam.fov=fov;cam.updateProjectionMatrix()}
   // Keep the struck rider between the chase camera and the player
   // briefly. The camera settles back without changing the riding line.
   const previewHit=!sea&&cameraPreview==='hit';
   const previewWide=!sea&&cameraPreview==='wide';
   const strike=previewHit||previewWide?previewStrike(r):cameraPreview==='chase'?null:activeStrike(r);
   const follow=strike&&!previewWide&&(previewHit||this.followRider);
   const wide=strike&&!crashing&&!fp&&(previewWide||this.impactCamera);
   // Start every hit frame at the chase lens, even during the last
   // fraction of a degree of recovery. No residual zoom can accumulate.
   this.hitLens=!!(follow||wide);
   if(!sea&&!fp&&!follow&&!wide)adjustCamera(cam,r);
   let visor=1,opacity=1;
   if(follow&&fp){
     if(r.options.povHit)aimPOV(cam,r,strike);
     else{
       const travel=pullFromPOV(cam,r,strike);
       visor=1-T.MathUtils.smoothstep(travel,.03,.87);
       opacity=T.MathUtils.smoothstep(travel,.47,1.96);
       hero.visible=opacity>0;
       fp=visor>0;
     }
   }else if(follow){
     aimFollow(cam,r,strike,false,previewHit);
   }else if(wide)aimWide(cam,r,strike,previewWide);
   const clearance=fp&&!sea?this.recovery.rise(cam,r,cam.position.y-S(cam.position.x,cam.position.z)):y-apron;
   // Preserve the actual gaze, including a glance at another surfer,
   // if a wipeout begins before the next first-person frame.
   if(fp&&!sea)(this.riderLook??=new T.Euler()).copy(cam.rotation);
   this.ocean(r,fp?clearance:1);
   const nose=this.pov(r,fp,glide,hero,clearance,visor);
   if(!realistic)this.bow(r,nose,visor);
   this.lens(r,fp,fresh?0:dt,clearance,visor);
   if(opacity>0&&opacity<1){this.renderPullback(hero,opacity);return}
   this.present();
 }
}
