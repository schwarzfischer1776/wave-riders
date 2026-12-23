// Water in the air: rail fans, landings, spindrift, plumes and mist.
// Every puff and drop is one record written when it leaves the water. Its
// place at any later time follows from the record alone: drag toward the
// wind plus settling, solved exactly. Records sit in fixed time slots, so
// the frame rate, a pause or a seek in a replay cannot change the picture.
import * as T from './three.module.js';
import {hdUniforms,hdLib,surfLib,flatVertex,pass,target} from './hd-common.js';
import {axis,barrelPhase,breakAt,breakDistance,coastFront,curlX,curlY,hollowness,lipThrow,sat,stormPhase,stormSet,surfFace,surfHeight,washCentre,washout} from './water.js';
const {min,max,sin,cos,abs,sqrt,floor,exp,hypot,PI}=Math;
const ramp=(a,b,x)=>{const f=sat((x-a)/(b-a));return f*f*(3-2*f)},mix=(a,b,f)=>a+(b-a)*f;

// Sixteen puffs are ray marched once through a real 3D density. Each keeps
// the light that leaves toward the eye for light arriving from six sides,
// and its thickness while fresh and once torn apart by the wind.
const noise3=`
 vec3 h3(vec3 p){vec3 q=fract(p*vec3(.1031,.1030,.0973));q+=dot(q,q.yxz+33.33);return fract((q.xxy+q.yxx)*q.zyx);}
 float knot(vec3 i,vec3 f,vec3 o,float n){return dot(h3(mod(i+o,n)+n)*2.-1.,f-o);}
 float grad3(vec3 p,float n){
   vec3 i=floor(p),f=fract(p),u=f*f*f*(f*(f*6.-15.)+10.);
   vec4 a=vec4(knot(i,f,vec3(0.,0.,0.),n),knot(i,f,vec3(0.,1.,0.),n),knot(i,f,vec3(0.,0.,1.),n),knot(i,f,vec3(0.,1.,1.),n));
   vec4 b=vec4(knot(i,f,vec3(1.,0.,0.),n),knot(i,f,vec3(1.,1.,0.),n),knot(i,f,vec3(1.,0.,1.),n),knot(i,f,vec3(1.,1.,1.),n));
   a=mix(a,b,u.x);a.xy=mix(a.xz,a.yw,u.y);return mix(a.x,a.y,u.z);
 }
 float cell3(vec3 p,float n){
   vec3 i=floor(p),f=fract(p);float d=9.;
   for(int z=-1;z<=1;z++)for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
     vec3 g=vec3(x,y,z),o=g+h3(mod(i+g,n)+n*1.7)-f;d=min(d,dot(o,o));
   }
   return 1.-min(1.,sqrt(d));
 }`;
// Tiling volume: r billows, g cells, b soft turbulence, a fine cells.
function bakeVolume(renderer){
 const n=64,volume=new T.WebGL3DRenderTarget(n,n,n,{depthBuffer:false}),t=volume.texture;
 t.format=T.RGBAFormat;t.type=T.UnsignedByteType;t.minFilter=t.magFilter=T.LinearFilter;
 t.wrapS=t.wrapT=t.wrapR=T.RepeatWrapping;
 const depth={value:0},scene=new T.Scene(),eye=new T.OrthographicCamera(-1,1,1,-1,0,1);
 const sheet=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({uniforms:{depth},depthTest:false,depthWrite:false,
   vertexShader:flatVertex,fragmentShader:'varying vec2 vUv;uniform float depth;'+noise3+`
   void main(){
     vec3 p=vec3(vUv,depth);
     float a=cell3(p*4.,4.),b=cell3(p*8.,8.),c=cell3(p*16.,16.),d=cell3(p*28.,28.);
     float f=grad3(p*4.,4.)+.5*grad3(p*8.+3.,8.)+.25*grad3(p*16.+7.,16.);
     gl_FragColor=vec4(a*.60+b*.28+c*.12,b*.62+c*.38,.5+f*.62,c*.5+d*.5);
   }`}));
 sheet.frustumCulled=false;scene.add(sheet);
 const old=renderer.getRenderTarget();
 for(let i=0;i<n;i++){depth.value=(i+.5)/n;renderer.setRenderTarget(volume,i);renderer.render(scene,eye)}
 renderer.setRenderTarget(old);sheet.geometry.dispose();sheet.material.dispose();
 return volume;
}
const puffShape=`
 uniform highp sampler3D volume;
 varying vec2 vUv;
 uniform float back;
 float tile;vec3 seed;
 // x fresh, y torn
 vec2 density(vec3 q){
   vec3 bend=texture(volume,q*.19+seed.zyx).gbr-.5;
   if(tile<7.5){                    // billow
     float edge=smoothstep(1.,.70,length(q));
     q+=bend*.62;
     vec4 n=texture(volume,q*.27+seed),m=texture(volume,q*.74+seed.yzx);
     float body=1.-length(q*vec3(1.,1.12,1.))/.92;
     float d=body*.98+(n.r-.52)*1.75+(n.b-.5)*1.05-.08;
     float fresh=d-(1.-m.g)*.55*(1.-smoothstep(0.,.9,d))+(m.b-.5)*.30;
     float torn=d*.66+(m.b-.5)*1.05-(1.-m.g)*.38+.03;
     return clamp(vec2(fresh*1.15,torn*.95),0.,1.)*edge;
   }
   if(tile<11.5){                   // jet: a sheaf of thin fingers, each with its own length
     float h=q.y*.5+.5;
     q.x+=bend.x*.55*h*h;q.z+=bend.y*.55*h*h;
     vec4 n=texture(volume,q*vec3(.88,.10,.88)+seed),m=texture(volume,q*vec3(1.9,.52,1.9)+seed.zxy);
     float w=mix(.30,.92,sqrt(max(h,0.))),r=length(q.xz*vec2(1.,1.4))/w;
     float top=smoothstep(.93,.30,h+(.62-n.r)*1.7+.16*r*r),foot=smoothstep(.03,.60,h);
     float d=(1.-r)*.72+(n.r-mix(.36,.60,h))*1.9+(n.b-.5)*.6;     // whole at the foot, split at the top
     float fresh=d-(1.-m.g)*.50*(1.-smoothstep(0.,1.,d));
     float torn=d*.62+(m.b-.5)*1.05-(1.-m.g)*.40;
     return clamp(vec2(fresh*.95,torn*.85),0.,1.)*top*foot*smoothstep(1.,.66,length(q.xy*vec2(1.04,.94)));
   }
   // veil: a thin sheet drawn out by the wind along x
   q.y+=bend.x*.55+.10*sin(q.x*2.6+seed.x*40.);q.z+=bend.y*.4;
   vec4 n=texture(volume,q*vec3(.12,.42,.34)+seed),m=texture(volume,q*vec3(.26,1.25,.8)+seed.zxy),k=texture(volume,q*vec3(.30,2.5,1.5)+seed.yzx);
   float r=length(q*vec3(.98,1.12,1.4)),d=(1.-r/.97)*.95+(n.b-.5)*1.25+(n.r-.5)*.8-.12;
   float fresh=d-(1.-m.g)*.34+(k.b-.5)*.75,torn=d*.8-(1.-m.g)*.46+(m.b-.5)*.6+(k.b-.5)*.8;
   return clamp(vec2(fresh*.95,torn*.85),0.,1.)*smoothstep(1.,.62,length(q.xy));
 }
 float shade(vec3 q,vec3 l){
   float sum=0.,h=.07;
   for(int i=0;i<6;i++){q+=l*h;sum+=density(q).x*h;h*=1.45;}
   // The slow term stands in for light scattered many times.
   return .60*exp(-sum*7.)+.40*exp(-sum*1.5);
 }
 void main(){
   vec2 at=vUv*4.,cell=floor(at),uv=fract(at)*2.-1.;
   tile=cell.x+4.*cell.y;seed=fract(vec3(.137,.731,.419)*(tile*3.7+1.3));
   const int N=40;
   float T=1.,dz=2./float(N);vec3 light=vec3(0.);vec2 thick=vec2(0.);
   for(int i=0;i<N;i++){
     vec3 q=vec3(uv,1.-(float(i)+.5)*dz);
     vec2 d=density(q);thick+=d*dz;
     float body=max(d.x,d.y*.6);
     if(body<.004||T<.01)continue;
     float a=1.-exp(-body*dz*9.);
     light+=T*a*vec3(shade(q,vec3(back,0.,0.)),shade(q,vec3(0.,back,0.)),shade(q,vec3(0.,0.,back)));
     T*=1.-a;
   }
   light/=max(1.-T,1e-3);
   // Fingers and veils are thin: store them stronger to keep their edges.
   float full=tile<7.5?.85:tile<11.5?1.15:1.1;
   gl_FragColor=vec4(sqrt(clamp(vec4(light,(back>0.?thick.x:thick.y)*full),0.,1.)));
 }`;
function bakePuffs(env){
 const {renderer}=env,volume=bakeVolume(renderer);
 const make=back=>{
   const t=target(1024,1024,{type:T.UnsignedByteType,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter,anisotropy:2});
   const p=pass(puffShape,{volume:{value:volume.texture},back:{value:back}});
   p.draw(renderer,t);p.material.dispose();return t.texture;
 };
 const maps=[make(1),make(-1)];
 volume.dispose();
 return maps;
}

const tubeLight=`
 // The thrown lip above or below a point: x is 1 where it covers the
 // point from above, y how many metres it stands over it.
 vec2 roof(vec3 p){
   if(uSea>.5)return vec2(0.);
   float s=(uTravel-p.z)*uCoast.y,reach=lipThrow(s,uTime);
   if(reach<.2)return vec2(0.);
   float d=p.x/uCoast.x-axis(s,uTime),h=hollowness(s,uTime);
   float at=d>2.5?acos(clamp((d-2.5)/1.9,0.,1.))*.63662:1.+(2.5-d)/3.1;
   return vec2(smoothstep(-.10,.25,reach-at)*smoothstep(4.9,4.2,d),curlY(at,h)*surfHeight(s,uTime)*uCoast.z-p.y);
 }
 float roofed(vec3 p){vec2 q=roof(p);return q.x*smoothstep(-.4,1.,q.y);}
 // Light in the tube: blue-green through the roof, white from its open ends.
 vec3 tubeGlow(){return vec3(.155,.182,.215)*(.4+1.4*hdSat(uSunE.g*.2));}
`;
const puffVertex=hdUniforms+hdLib+surfLib+tubeLight+`
 uniform float den;                     // 1 while the camera is inside the tube
 attribute vec4 place,look,light,drift; // xyz radius | depth, tile, angle, torn | sun, sky, seed, stretch | velocity, comb
 varying vec2 uvPuff,glow;               // glow: light thrown forward, how thin the puff is
 varying vec3 comb;                      // place along the wave, strength of the streaks: above 0 they leave the board
 varying vec4 uvGrain,body;             // noise, place in the puff | optical depth, torn, distance, half thickness
 varying vec3 toSun,sun,top,side,low,clear,haze;
 void main(){
   vec3 to=place.xyz-cameraPosition;float dist=length(to),r=place.w;vec3 f=to/dist;
   vec3 up=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
   vec3 x=normalize(cross(f,up)),y=cross(x,f);
   vec2 q=position.xy,way=vec2(dot(drift.xyz,x),dot(drift.xyz,y));
   float turn=look.z,run=length(way);
   vec3 X=x*cos(turn)+y*sin(turn),Y=y*cos(turn)-x*sin(turn);
   vec3 o=(X*q.x*(1.+max(0.,-light.w))+Y*q.y*(1.+max(0.,light.w)))*r;
   // Smear along the path across the lens, as a shutter would.
   float smear=min(.0052*run/r,2.2);
   vec3 w=run>.01?(x*way.x+y*way.y)/run:x;
   vec2 streak=vec2(dot(o,w)/(1.+.8*smear+min(2.,run*.05)),dot(o,cross(f,w)));
   o+=w*dot(o,w)*smear;
   vec3 p=place.xyz+o;
   uvPuff=(vec2(mod(look.y,4.),floor(look.y*.25))+.5+q*.498)*.25;
   uvGrain=vec4(streak/r*(.045+.075*r)+light.z*vec2(7.3,3.1),q);
   // The pattern repeats every 1000 m, which keeps the numbers small.
   comb=vec3(vec2(mod(uTravel,1000.)-p.z+.4*p.x,p.y)*.035,drift.w);
   body=vec4(look.x/(1.+.45*smear),look.w,-(viewMatrix*vec4(place.xyz,1.)).z,r*.62);
   toSun=vec3(dot(uSun,X),dot(uSun,Y),-dot(uSun,f));
   float inside=roofed(p),lit=hdSunlit(p)*(1.-inside);
   // From inside the tube the lip hides whatever lies on top of it, and the
   // falling curtain most of the mist outside.
   if(den>0.){
     float s=(uTravel-place.z)*uCoast.y,out_=1.-roofed(place.xyz);
     body.x*=1.-den*out_*smoothstep(.8,1.2,lipThrow(s,uTime))*max(smoothstep(2.4,3.2,place.x/uCoast.x-axis(s,uTime)),.8*smoothstep(60.,25.,dist));
   }
   // Sunlit edges are cream. Deep inside a plume the light has mixed with
   // that of the sky and the water and is close to grey. The orange sun of
   // High Seas needs more of it, or the spray looks like dust.
   vec3 edge=mix(vec3(1.,.92,.79),vec3(1.10,1.21,1.48),uSea),deep=mix(vec3(.97,.98,.97),vec3(.90,1.17,1.98),uSea);
   sun=uSunE*mix(deep,edge,smoothstep(.12,.62,light.x))*light.x*lit;
   // Water throws light forward: a wide lobe around the sun on top of the
   // diffuse light that leaks through.
   float mu=dot(f,uSun),g=.62;
   glow=vec2(.0796*(1.-g*g)/pow(1.+g*g-2.*g*mu,1.5),1.-smoothstep(.10,.85,body.x));
   vec3 tube=tubeGlow();
   float dim=1.+.8*(1.-lit);
   top=mix(hdAmbient(vec3(0.,1.,0.)),tube,inside)*light.y*dim;
   side=mix(hdAmbient(normalize(vec3(-f.x,.12,-f.z))),tube*.8,inside)*mix(.55,1.,light.y)*dim;
   low=mix(hdAmbient(vec3(0.,-1.,0.)),tube*.6,inside)*dim;
   clear=exp(-dist*uHazeScale*vec3(.00040,.00047,.00060));
   haze=min(hdSky(normalize(vec3(f.x,max(f.y,.015),f.z))),vec3(2.4))*vec3(.88,.92,.97)*(1.-clear);
   gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
 }`;
const puffFragment=`
 uniform sampler2D litA,litB,uNoise,sceneDepth;
 uniform vec2 lens;            // turns the depth buffer back into metres
 uniform vec4 rider;           // pixel, radius in pixels, eye distance
 uniform vec3 rail;            // pixel where the water leaves the board, metres per pixel there
 uniform float uTime;
 varying vec2 uvPuff,glow;
 varying vec3 comb;
 varying vec4 uvGrain,body;
 varying vec3 toSun,sun,top,side,low,clear,haze;
 void main(){
   vec4 a=texture2D(litA,uvPuff,.7),b=texture2D(litB,uvPuff,.7);
   // The bake is a dense puff. Light falls off exponentially with the water
   // it crosses, so a thinner puff needs only a smaller exponent.
   float k=min(2.,.30+.62*body.x);
   a=vec4(pow(a.rgb,vec3(k)),a.a*a.a);b=vec4(pow(b.rgb,vec3(k)),b.a*b.a);
   vec4 n=texture2D(uNoise,uvGrain.xy),m=texture2D(uNoise,uvGrain.xy*3.3+.37);
   float grain=n.r+.35*n.b-.675+.45*(m.r-.5)+.15*(m.b-.5),thick=mix(a.a,b.a,body.y);
   // Noise of its own averages out where many puffs overlap. A pattern they
   // share does not: rays that run out from the board, torn rags elsewhere.
   vec2 out_=gl_FragCoord.xy-rail.xy;
   float ring=length(out_),fan=step(0.,comb.z);
   vec2 at=mix(vec2(comb.x,comb.y*.42-uTime*.10),vec2(atan(out_.x,out_.y)*.4774648+.05*(n.r-.5),log2(ring*rail.z+.3)*.05-uTime*.30),fan);
   float fine=mix(log2(1.+.06*body.z),max(0.,log2(244./(ring+1.))),fan);
   vec4 h=textureLod(uNoise,at,fine),e=textureLod(uNoise,at*vec2(3.,mix(2.,3.,fan))+.31,fine+1.);
   float rays=(h.r-.5)*1.5+(e.r-.5)*.8+(e.b-.5)*.5;
   grain+=rays*abs(comb.z)*mix(1.,smoothstep(.2,2.2,ring*rail.z),fan);
   thick=max(0.,thick+grain*(.55+.35*body.y)*smoothstep(0.,.30,thick)-.05-.10*body.y);
   // Thin mist has no outline, and neither has the wall of it at the wave:
   // there the puffs melt into one body and the shared pattern gives it form.
   float middle=max(0.,1.-dot(uvGrain.zw,uvGrain.zw));
   thick*=mix(1.,2.*middle*middle,max(glow.y,comb.z<0.?.85:0.));
   // Only the part of the puff in front of the scene counts.
   float behind=lens.y/(texelFetch(sceneDepth,min(ivec2(gl_FragCoord.xy*2.),textureSize(sceneDepth,0)-1),0).r*2.-1.+lens.x);
   float seen=clamp((behind-body.z+body.w)/(2.*body.w),0.,1.);
   float cover=1.-exp(-thick*body.x*seen);
   // Keep a soft window on the rider in anything nearer than them.
   float open=smoothstep(.45,1.25,length(gl_FragCoord.xy-rider.xy)/rider.z);
   cover*=mix(1.,open,step(body.z,rider.w)*.72);
   if(cover<.004)discard;
   vec3 P=max(toSun,0.),N=max(-toSun,0.);
   float through=b.b,direct=(dot(a.rgb,P)+dot(b.rgb,N))/dot(P+N,vec3(1.));
   vec3 c=sun*(.23*direct+glow.x*(.12+.85*through))*max(.3,1.+1.7*grain);
   c+=.95*(top*(.18+.82*a.g)*.46+side*(.3+.7*a.b)*.36+low*(.3+.7*b.g)*.30);
   gl_FragColor=vec4((c*clear+haze)*cover,cover);
 }`;
const dropVertex=hdUniforms+hdLib+surfLib+tubeLight+`
 attribute vec4 born,fling,grain;       // x y s time | velocity, life | radius, drag, settling, seed
 uniform vec2 pixel;                    // metres per pixel at one metre, exposure time
 uniform vec3 eyeMotion;
 uniform float share;                   // of the drops, from the spray setting
 varying vec3 q;varying vec4 tint;
 void main(){
   float age=uTime-born.w;
   if(age<=0.||age>=fling.w||grain.w>share){gl_Position=vec4(2.,2.,2.,1.);return;}
   float k=grain.y,decay=exp(-k*age),e=(1.-decay)/k;
   vec3 air=vec3(uSea>.5?-3.:5.,-grain.z,0.);  // x, y, s
   vec3 at=born.xyz+air*age+(fling.xyz-air)*e,v=air+(fling.xyz-air)*decay;
   vec3 p=vec3(at.xy,uTravel-at.z);
   vec3 to=p-cameraPosition;float dist=length(to);vec3 f=to/dist;
   vec3 move=(vec3(v.xy,-v.z)-eyeMotion)*pixel.y;
   move-=f*dot(move,f);
   float run=length(move);vec3 along=run>1e-4?move/run:vec3(0.,1.,0.),wide=normalize(cross(f,along));
   // Never thinner than a pixel. What is lost in width is taken from the
   // brightness, so distant drops fade instead of glittering.
   float r=grain.x,w=max(r,pixel.x*dist*.62),l=w+run*.5;
   vec2 c=position.xy;
   p+=wide*c.x*w+along*c.y*l;q=vec3(c,l/w);
   float inside=roofed(p),lit=hdSunlit(p)*(1.-inside),mu=max(dot(f,uSun),0.);
   // A drop is a small lens: before the sky it is nearly as bright as that.
   vec3 pale=mix(hdAmbient(vec3(0.,1.,0.))*.75,min(hdSky(f),vec3(2.))*.85,smoothstep(-.02,.35,f.y));
   vec3 col=mix(pale,tubeGlow(),inside)+uSunE*vec3(1.,.93,.82)*lit*(.13+.30*pow(mu,3.)+2.2*pow(mu,28.));
   float a=.8*r/w*min(1.,.05+r*2.2/(r+run*.3));
   a*=smoothstep(0.,.03,age)*(1.-smoothstep(.6,1.,age/fling.w))*smoothstep(1.,3.5,dist);
   tint=vec4(hdHaze(col,f,dist),a);
   gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
 }`;
const dropFragment=`
 varying vec3 q;varying vec4 tint;
 void main(){
   // A capsule: round ends whatever the length of the streak.
   float y=max(0.,abs(q.y)*q.z-q.z+1.),a=max(0.,1.-q.x*q.x-y*y);
   a*=tint.a*(1.-.55*q.y*q.y);
   if(a<.003)discard;
   gl_FragColor=vec4(tint.rgb*a,a);
 }`;

// Each slot seeds its own numbers, so it always holds the same puff. The
// ride's generator is never touched.
let dice=1;
const roll=()=>{dice=(dice+0x6d2b79f5)|0;let n=Math.imul(dice^(dice>>>15),dice|1);n^=n+Math.imul(n^(n>>>7),n|61);return((n^(n>>>14))>>>0)/4294967296};
const reseed=(a,b)=>{dice=Math.imul(a|0,0x9e3779b1)^Math.imul(b+1,0x85ebca6b)};
const lot=(i,k)=>{let n=Math.imul(i^0x5bd1e995,0x27d4eb2d)+Math.imul(k+1,0x165667b1);n^=n>>>15;n=Math.imul(n,0x2c1b3c6d);n^=n>>>12;n=Math.imul(n,0x297a2d39);return((n^(n>>>15))>>>0)/4294967296};
const gust=(x,k)=>{const i=floor(x),f=x-i;return mix(lot(i,k),lot(i+1,k),f*f*(3-2*f))};

// Fields of a puff record. wind is the speed of the air along x, axis the
// direction of the finger it belongs to, torn how ragged it starts.
const P=20,px=2,py=3,ps=4,vx=5,vy=6,vs=7,radius=8,growth=9,drag=10,settle=11,water=12,tile=13,wind=14,seed=15,axisX=16,axisY=17,axisS=18,torn=19;
const D=12;                                    // floats of a drop, as in dropVertex
// Tiles of the atlas. A strand is a veil that lies along its finger instead
// of the wind.
const billow=()=>floor(roll()*8),jet=()=>8+floor(roll()*4),veil=()=>12+floor(roll()*4),strand=()=>16+floor(roll()*4);
const most=2048,cells=64,rowsUp=32,levels=4,cell=.7,deg=PI/180,past=1024;
export function makeSpray(env,group){
 const {renderer,u}=env,maps=bakePuffs(env);
 // A stream owns a run of slots. Slot n of a stream leaves the water at
 // n/rate seconds on the ride clock and is overwritten rate*hold later.
 const streams=[];let puffSlots=0,dropSlots=0;
 const stream=(rate,hold,drops,emit)=>{
   const cap=Math.ceil(rate*hold)+4,at=drops?dropSlots:puffSlots;
   if(drops)dropSlots+=cap;else puffSlots+=cap;
   const one={rate,cap,at,drops,emit,last:-Infinity,salt:streams.length};streams.push(one);return one;
 };
 // The rider or boat between the last two frames.
 const make=()=>({t:-99,x:0,y:0,s:0,vx:0,vy:0,vs:0,speed:0,angle:0,bank:0,bite:0,grip:0,foam:0,air:0,slopeX:0,slopeS:0});
 const was=make(),now=make(),at=make();
 // Its path of the last 17 seconds, one entry for each sixtieth. After a
 // seek the slots are filled from here and hold the same water as before.
 const trace=Array.from({length:past},make),place=t=>trace[((floor(t*60+.5)%past)+past)%past];
 let ride=null,sea=false,amount=1,L=3,K=.48,H=1.25,bands=null,history=null,cursor=0,ground=null,guess=false;
 let A=null,I=null,born=null,life=null;        // puffs, their slot numbers, birth and duration
 let F=null,J=null;                            // drops and theirs
 function between(a,b,t){
   const f=min(1,(t-a.t)/(b.t-a.t));
   at.t=t;at.x=a.x+(b.x-a.x)*f;at.y=a.y+(b.y-a.y)*f;at.s=a.s+(b.s-a.s)*f;
   at.vx=a.vx+(b.vx-a.vx)*f;at.vy=a.vy+(b.vy-a.vy)*f;at.vs=a.vs+(b.vs-a.vs)*f;
   at.speed=a.speed+(b.speed-a.speed)*f;at.angle=a.angle+(b.angle-a.angle)*f;at.bank=a.bank+(b.bank-a.bank)*f;
   at.bite=a.bite+(b.bite-a.bite)*f;at.grip=a.grip+(b.grip-a.grip)*f;at.foam=a.foam+(b.foam-a.foam)*f;at.air=a.air+(b.air-a.air)*f;
   at.slopeX=a.slopeX+(b.slopeX-a.slopeX)*f;at.slopeS=a.slopeS+(b.slopeS-a.slopeS)*f;
   return at;
 }
 // The state of the board at time t.
 function board(t){
   if(t>=was.t&&now.t>was.t)return between(was,now,t);
   let a=null,b=null;
   for(let i=0;i<20&&!a;i++){const e=place(t-i/60);if(e.t<=t&&e.t>t-.4)a=e}
   for(let i=0;a&&i<20&&!b;i++){const e=place(t+i/60);if(e.t>t&&e.t<t+.4)b=e}
   if(b)return between(a,b,t);
   // Nothing on record: carry it back along its path. Such slots are
   // filled again at the next seek, when more may be known.
   guess=true;Object.assign(at,now);const back=now.t-t;
   at.x-=back*now.vx;at.s-=back*now.vs;at.y-=back*now.vy;at.bite=0;
   if(history)for(;cursor<history.length;cursor++)if(history[cursor].time<=t+.034){
     const e=history[cursor];if(e.time>t-.034){at.bite=e.power*.9;at.bank=e.side*.8}break;
   }
   return at;
 }
 // Where and how fast the next piece of water leaves. x, y and s point to
 // starboard, up and down the course. c is the velocity it shares with its
 // neighbours: the rest draws them out into a finger.
 const go={x:0,y:0,s:0,vx:0,vy:0,vs:0,cx:0,cy:0,cs:0};
 // The wave stands still in x, so the water runs through it toward +x, as
 // in hdFlow(), and calm air does the same.
 function flow(x,s,t){
   if(sea)return 0;
   const d=x/L-axis(s*K,t);
   return mix(1.2,7.5,ramp(-11,-3,d))*(1-.55*ramp(1,4.4,d))*(1-.6*ramp(4.6,8,d));
 }
 // From the hull: back and off in its own frame, o along the surface to
 // starboard, h away from the surface, keep the share of the hull's speed.
 function leave(b,back,off,o,h,keep){
   const {slopeX,slopeS}=b,c=cos(b.angle),n=sin(b.angle),x=off*c-n*back,s=-off*n-c*back,q=1/hypot(slopeX,1,slopeS);
   go.x=b.x+x;go.s=b.s+s;go.y=b.y+.02+slopeX*x+slopeS*s;
   go.cx=b.vx*keep+flow(go.x,go.s,b.t)*(1-keep);go.cy=b.vy*keep;go.cs=b.vs*keep;
   go.vx=go.cx+o*c-slopeX*q*h;go.vs=go.cs-o*n-slopeS*q*h;go.vy=go.cy+q*h+(slopeX*c-slopeS*n)*o;
 }
 // hold seconds from radius r growing by g, drag k, optical depth at full
 // size. blow is the share of the wind over the wave, 0 near the water.
 const puff=(i,t,hold,r,g,k,fall,depth,kind,blow,old=0)=>{
   const w=sea?-10*blow:mix(flow(go.x,go.s,t),9,blow);
   born[i/P]=t;life[i/P]=hold;A[i+px]=go.x;A[i+py]=go.y;A[i+ps]=go.s;A[i+vx]=go.vx;A[i+vy]=go.vy;A[i+vs]=go.vs;
   A[i+radius]=r;A[i+growth]=g;A[i+drag]=k;A[i+settle]=fall-(sea?.8:2)*blow;A[i+water]=depth*(r+g)*sqrt(r+g);A[i+tile]=kind;A[i+wind]=w;A[i+seed]=roll();
   A[i+axisX]=go.vx-go.cx;A[i+axisY]=go.vy-go.cy;A[i+axisS]=go.vs-go.cs;A[i+torn]=old;
 };
 // Drops fall at g/k in the end, so a small k is a heavy drop.
 const drop=(i,t,hold,r,k)=>{
   F[i]=go.x;F[i+1]=go.y;F[i+2]=go.s;F[i+3]=t;F[i+4]=go.vx;F[i+5]=go.vy;F[i+6]=go.vs;F[i+7]=hold;F[i+8]=r;F[i+9]=k;F[i+10]=9.81/k;F[i+11]=roll();
 };

 // A loaded rail peels a sheet off the water and throws it to the outside
 // of the turn. The sheet is whole where it leaves the rail and splits into
 // rays further out. A ray keeps its place along the rail for a while, so
 // its water is strung out by speed from root to tip and stays connected.
 // Returns how strong this moment of the sheet is, 0 for none.
 let tip=0,thin=1,ray=0;
 function fan(t){
   const b=board(t),pace=min(1.5,b.speed/70),load=b.grip*sat(b.bite*1.5)*sat(abs(b.bank)*4);
   if(load<.04)return 0;
   const n=floor(roll()*7),beat=t*(2.1+.4*n)+n*.37,m=floor(beat)*7+n,f=beat-floor(beat);
   ray=roll()<.58?sqrt(sin(PI*f))*(.45+.55*lot(m,1)):0;
   const power=load*(.62+.38*ray);
   // A light load still peels a whole sheet, only a thinner one.
   const chance=max(power,min(.45,3*power));if(roll()>chance*min(1,.25+pace))return 0;
   const out=b.bank>0?-1:1,high=ray?(n+.15+.7*lot(m,2))/7:roll()**1.15;
   const lift=(7+57*high+(ray?4:9)*(roll()-.5))*deg,reach=roll();
   const force=(17+12*ray*lot(m,3))*(.18+.82*reach)*(.4+.6*load)*(.3+.7*pace)*(1.05-.25*high);
   leave(b,.15+.95*roll(),out*(.10+.18*roll()),out*force*cos(lift),force*sin(lift),.68+.12*lot(m,4)+.08*roll());
   const loose=ray?.10:.18;go.vx+=(roll()-.5)*loose*force;go.vy+=(roll()-.5)*loose*force;go.vs+=(roll()-.5)*loose*force;
   tip=reach;thin=power/chance;
   return power*(.4+.6*min(1,force/16));
 }

 // The speedboat: sheets from both sides of the bow, a rooster tail from
 // the engines. Returns the strength like fan().
 function hull(t){
   const b=board(t),pace=b.speed/50;if(roll()>.75*b.grip*pace)return 0;
   const stern=roll()<.30,side=roll()<.5?-1:1,g=.3+.4*gust(t*2.5,stern?61:62+side);
   if(stern)leave(b,2.2+.3*roll(),side*.5*roll(),side*2.5*roll(),(2+7*roll()*g)*pace,.12+.2*roll());
   else{
     const f=(4+13*g*roll())*pace*(1+.8*max(0,-side*b.bank)),e=(14+36*roll())*deg;
     leave(b,-1.6+2.6*roll(),side*.75,side*f*cos(e),f*sin(e),.55+.25*roll());
   }
   return .4+.6*g;
 }
 stream(2700,1.2,false,(i,t)=>{
   if(sea){
     const p=hull(t);if(!p)return;
     const kind=roll(),big=(.5+.7*p)*(.7+.6*roll()),wet=.5+.8*roll();
     if(kind<.32)puff(i,t,.45+.6*roll(),.12+.12*roll(),(.4+.5*roll())*big,2.2+roll(),1.4+1.6*roll(),.30*wet,jet(),.3,.2);
     else if(kind<.70)puff(i,t,.6+.7*roll(),.14+.14*roll(),(.6+.7*roll())*big,2.2+roll(),1+1.4*roll(),.26*wet,strand(),.4,.25);
     else puff(i,t,.9+.8*roll(),.14+.14*roll(),(.7+.9*roll())*big,2.4+roll(),.4+roll(),.17*wet,billow(),.5,.55);
     return;
   }
   const p=fan(t);if(!p)return;
   const big=.6+.8*roll(),fast=hypot(go.vx-at.vx*.6,go.vy);
   // Threads of heavy water at the root, the rays and the torn sheet between
   // them, and the mist that all of it leaves behind.
   const kind=roll(),wet=(.7+.6*roll())*thin;
   if(kind<.22)puff(i,t,(.45+.40*roll())*(.6+.5*p),.12+.12*roll(),(.42+.030*fast)*big,1.6+1.2*roll(),1.5+2.5*roll(),(.26+.28*p)*wet*(1-.6*tip),jet(),.1,.2);
   else if(kind<.72)puff(i,t,(.75+.45*roll())*(.6+.5*p),.14+.14*roll(),(ray?.62+.055*fast:.9+.085*fast)*big,1.8+1.3*roll(),.8+1.6*roll(),(ray?.26+.26*p:.15+.17*p)*wet,strand(),.15,.25);
   else puff(i,t,(1.0+.45*roll())*(.6+.5*p),.14+.14*roll(),(1.1+.11*fast)*big,2.2+1.4*roll(),.2+.8*roll(),(.12+.13*p)*wet,billow(),.25,.6);
 });
 stream(2400,.7,true,(i,t)=>{
   if(sea){if(hull(t))drop(i,t,.3+.4*roll(),.0022+.007*roll()**4,1.4+1.6*roll());return}
   const p=fan(t);if(!p)return;
   go.vx*=1+.15*roll();go.vy*=1+.25*roll();
   drop(i,t,.22+.45*roll(),.0018+.0060*roll()**4,1.8+2*roll());
 });
 // Running straight, the tail lifts a low rooster tail and the rails turn
 // out two thin curls. Less water makes them thinner more than sparser:
 // single puffs would look like feathers. Returns how much water there is.
 function trail(t){
   const b=board(t),pace=min(1.5,b.speed/70),lean=sat(abs(b.bank)*1.6),power=b.grip*min(1,.12+1.5*pace)*(.6+.4*b.foam)*(1-.6*lean);
   const chance=min(1,.05+.85*pace)*min(1,.15+1.7*power);
   if(power<.01||roll()>chance)return 0;
   const curl=roll()<.5,side=roll()<.5?1:-1,burst=gust(t*11,curl?21:22);
   leave(b,curl?.1+.9*roll():1.0+.25*roll(),side*(curl?.25:.14*roll()),side*(curl?1.8+4*roll():.2+1.2*roll())*(.4+.6*pace),
     (curl?.9+2.2*roll():1.3+5.5*burst*roll())*(.45+.55*pace),.30+.35*roll());
   go.y+=.05;
   return power/chance*(curl?.8+.4*burst:.5+burst)*(1-side*lean*Math.sign(b.bank));
 }
 const tail=stream(1700,.6,false,(i,t)=>{
   if(sea)return;
   const p=trail(t),pace=sat(at.speed/70);if(p<.03)return;
   // Mostly a ribbon of mist drawn out along the wake, with a few spurts.
   const lies=roll()<.7;if(lies){go.cx=go.vx;go.cy=go.vy;go.cs=go.vs-60}
   puff(i,t,(.27+.3*roll())/(.6+1.2*pace),.24+.12*roll(),(.25+.36*roll())*(.5+.6*pace),3+2*roll(),.6+1.2*roll(),(lies?.055:.041)*(.4+.6*pace)*p,lies?strand():jet(),.05,lies?.1:.35);
 });
 stream(1100,.6,true,(i,t)=>{
   if(sea||roll()>trail(t)*.75)return;
   drop(i,t,.2+.3*roll(),.0016+.0045*roll()**4,2+1.5*roll());
 });
 // The others leave small wakes and carve now and then. Only those count
 // that a replay knows as well, so that it finds the same ones.
 const known=a=>abs(a.s-now.s-33)<47&&abs(a.x-now.x)<50;
 const wakes=stream(200,.8,false,(i,t)=>{
   const list=ground.traffic;let count=0,o=null;if(!list)return;
   for(const a of list)if(known(a))count++;
   let k=floor(roll()*max(12,count));if(k>=count)return;
   for(const a of list)if(known(a)&&k--===0){o=a;break}
   const v=o.v??(sea?14:8),back=now.t-t,yaw=o.yaw||0,turn=sin(yaw)*3,side=roll()<.5+.5*turn?-1:1,c=cos(yaw),n=sin(yaw);
   const wide=sea?.8:.22,tail=sea?2:1.05,out=side*(.5+1.7*roll())*(sea?2.4:1);
   if(back>.1)guess=true;
   go.x=o.x+side*wide*c-n*tail;go.s=o.s-v*back-side*wide*n-c*tail;go.y=ground.surface(go.x,go.s,t)+.03;
   go.vx=out*c+v*n*.4+.6*flow(o.x,o.s,t);go.vs=v*.5-out*n;go.vy=(.6+2.0*roll()*(1+abs(turn)))*(sea?2:1);
   // Drawn out along the wake.
   go.cx=go.vx-60*n;go.cy=go.vy;go.cs=go.vs-60*c;
   puff(i,t,.35+.45*roll(),(.14+.10*roll())*(sea?2:1),(.16+.30*roll())*(sea?2.4:1),3,1,.075*(.6+.8*roll()),strand(),.2,.15);
 });

 const tall=(s,t)=>surfHeight(s*K,t,bands)*H,bulk=high=>min(1,.2+.1*high);
 // A place on the wave, at p along the path of the lip: 0 is its root on
 // the crest, 1 the apex, 2 the landing in the trough.
 function brim(s,t,p){
   const q=s*K,d=p>0?curlX(p):5,h=hollowness(q,t,bands);
   go.x=(axis(q,t)+d)*L;go.s=s;
   go.y=ground.surface(go.x,s,t)+(p>0?(curlY(p,h)-surfFace(d,h))*surfHeight(q,t,bands)*H:0);
 }
 // Points down the course, denser near the rider. A continuous source steps
 // evenly through them: thrown dice would leave clumps and gaps in the wall.
 const ahead=(from,to,x=roll())=>from+(to-from)*x**1.8,step=(t,rate,k)=>{const x=floor(t*rate+.5)*k;return x-floor(x)};
 // The offshore wind tears the crest off. In a storm it blows with the
 // waves instead.
 const crest=stream(760,2.4,false,(i,t)=>{
   const b=board(t);
   if(sea){
     const ds=ahead(-25,260),s=b.s+ds,far=1+max(0,ds)/140,g=ramp(.30,.72,.60*gust(s*.17+.7*sin(t*.31),31)+.40*gust(s*.043-t*.4,32));
     const x=b.x+(roll()-.5)*200,n=Math.round((stormPhase(x,s,t)-PI/2)/(2*PI)),at=x+(PI/2+2*PI*n-stormPhase(x,s,t))/.109;
     if(roll()>stormSet(PI/2+2*PI*n,s,t)*(.3+.7*g))return;
     go.x=at-1.5+2*roll();go.s=s;go.y=ground.surface(go.x,s,t)-.1;go.vx=-3-6*roll();go.vy=2+7*roll()*roll();go.vs=2-5*roll();
     // Drawn out along the crest: single cards of it would look like feathers.
     go.cx=go.vx;go.cy=go.vy;go.cs=go.vs-60;
     puff(i,t,1.0+.5*roll(),.35*far,(1.8+2.2*roll())*far,1.1,.7,.13*(.5+roll()),roll()<.7?strand():billow(),1,.45);return;
   }
   if(H<.1)return;
   // A thin band of mist hugs the rim. Here and there a gust holds on to
   // one spot for a second or two and pulls a streamer out of it.
   const low=roll()<.5;let s=b.s+ahead(-22,240),kick=0,swing=0;
   for(let k=0;k<3&&!low&&!kick;k++){
     const n=floor((b.s+ahead(-22,400))/6),time=t*.55+lot(n,51),m=n*157+floor(time);
     if(lot(m,52)<.5){kick=sin(PI*(time-floor(time)))*(.45+.55*lot(m,53));s=(n+.2+.6*lot(m,54))*6+(roll()-.5)*1.1;swing=lot(m,55)-.5}
   }
   if(!low&&!kick)return;
   const q=s*K,open=breakAt(q,t),far=1+max(0,s-b.s)/140;
   if(roll()>.55+.45*max(.55*coastFront(q,t),open))return;
   // It leaves the front of the rim. The wind has just climbed the face, so
   // it lifts the water first and bends back over the crest above.
   // The sheet is up to a metre and a half thick there, and the mist comes
   // off its upper side. From inside the barrel the roof hides it.
   if(open>.5){const p=.05+.5*roll();brim(s,t,p);go.y+=(1.55*exp(-1.15*p)+.35)*min(1,tall(s,t)/9)}
   else{go.x=(axis(q,t)+4.45+.45*roll())*L;go.s=s;go.y=ground.surface(go.x,s,t)+.1}
   const size=far*sat(tall(s,t)/7);
   if(low){
     go.vx=1.2*roll();go.vy=.8+2.2*roll();go.vs=-1+2*roll();
     const lies=roll()<.88;if(lies){go.cx=go.vx;go.cy=go.vy;go.cs=go.vs-60}
     puff(i,t,.8+1.0*roll(),.28*far,(.5+.8*roll())*size,1.5,-1,(lies?1.7:.6)*(.5+.8*roll()),lies?strand():billow(),.30,lies?.3:.7);return;
   }
   go.vx=.5+1.5*roll();go.vy=(4+8*kick)*(.5+.5*roll());go.vs=swing*7+roll()-.5;
   puff(i,t,.6+.7*roll(),.24*far,(.9+1.4*roll())*size,1.4,-1.0,1.35*(.4+.6*kick)*(.6+.7*roll()),roll()<.35?jet():veil(),.55,.5);
 });
 // Where the lip lands it drives up a wall of white mist, and the wind
 // pushes that back over the falling water.
 stream(580,2.8,false,(i,t)=>{
   if(sea||H<.1)return;
   const b=board(t),ds=ahead(-34,440,step(t,580,.7548776662)),s=b.s+ds,q=s*K,far=1+max(0,ds)/170;
   // A weak landing throws up thinner mist, not fewer puffs: a few thick
   // ones on their own would look like balls of cotton.
   const land=ramp(1.52,1.92,lipThrow(q,t,bands))*breakAt(q,t),chance=min(1,2.5*land);
   if(roll()>chance)return;
   brim(s,t,1.98);go.x-=1.2*roll();go.y+=.2;
   const g=ramp(.15,.85,gust(s*.09+t*.7,41))*(.5+.5*land),lift=step(t,580,.5698402910)**2.2,high=tall(s,t);
   go.vx=-(1+8*roll()*(1-.6*lift));go.vy=(2+17*lift*(.25+.75*g)+3*g)*sqrt(sat(high/9));go.vs=(roll()-.5)*6;
   // Heavy jets, the torn water between them, and mist. All of them start
   // wide: the lip hits along its whole length, not in points.
   const kind=roll(),wet=(.65+.5*roll())*(.05+.95*land*land)*land/chance*(1-.55*lift),wide=far*(.45+.55*land)*bulk(high);
   go.cx=.55*go.vx-2+4*roll();go.cs=go.vs-3+6*roll();
   if(kind<.24)puff(i,t,1.0+.4*roll()+.4*lift,.7*far,(1.1+1.2*roll()+1.8*lift*g+.6*g)*wide,1.2,2.2,.95*wet,jet(),.4,.45);
   else if(kind<.56)puff(i,t,1.3+.4*roll()+.4*lift,.9*far,(1.4+1.5*roll()+2.6*lift*g+.7*g)*wide,1.2,1.1,1.2*wet,strand(),.5,.3+.3*roll());
   else puff(i,t,1.4+.5*roll()+.4*lift,.9*far,(1.5+1.5*roll()+2.8*lift*g+.8*g)*wide,1.2,.6,.70*wet,billow(),.55,.2+.45*roll());
 });
 // The collapsing tube chases the rider and blows its air out in front.
 stream(380,2.4,false,(i,t)=>{
   if(sea||H<.1||!bands)return;
   const s=bands[26]+t*bands[25]+4-46*roll()**1.4;
   if(abs(s-board(t).s)>240)return;
   const q=s*K,w=washout(q,t,bands),e=max(w,ramp(-12,0,breakDistance(q,t,bands))*(1-ramp(3,8,breakDistance(q,t,bands)))*breakAt(q,t));
   if(roll()>e)return;
   go.x=(axis(q,t)+washCentre(q,t,bands)-2.4+4.8*roll())*L;go.s=s;go.y=ground.surface(go.x,s,t)+.2;
   const lift=roll(),high=tall(s,t);go.vx=(roll()-.55)*11;go.vy=(2+12*lift*lift)*sqrt(sat(high/9));go.vs=2+13*roll();
   puff(i,t,1.0+1.4*roll(),.55,(1.2+1.9*roll())*bulk(high),1.3,.8,.46*(.5+.8*roll()),billow(),.35,.1+.4*roll());
 });
 // Mist hangs in the tube and is breathed out at its open ends.
 stream(220,2.3,false,(i,t)=>{
   if(sea||H<.1)return;
   const s=board(t).s+ahead(-12,300),q=s*K,open=hollowness(q,t,bands),reach=lipThrow(q,t,bands);
   if(reach<.8||open<.2)return;
   const mouth=open<.92,d=.4+2.8*roll();
   go.x=(axis(q,t)+d)*L;go.s=s;go.y=ground.surface(go.x,s,t)+(.08+.34*roll())*tall(s,t)*(1-d/6);
   if(mouth){
     const out=barrelPhase(q,t)<.4?-1:1,g=ramp(.45,.8,gust(t*.55,out+51));if(roll()>.6*g)return;
     go.vx=-3*roll();go.vy=.5+2*roll();go.vs=out*(6+10*roll());
     puff(i,t,1.0+1.1*roll(),1.1,1.4+1.7*roll(),.9,.3,.15*(.5+roll()),roll()<.75?strand():jet(),.25,.45);
   }else{
     go.vx=-.5+roll();go.vy=.4*roll();go.vs=2+3*roll();
     puff(i,t,1.2+1.1*roll(),1.0,1.2+1.4*roll(),1,.15,.03*(.5+roll()),veil(),0,.5);
   }
 });
 // Drops shed by the falling edge of the lip, and thrown up where it lands.
 stream(1500,1.35,true,(i,t)=>{
   if(sea||H<.1)return;
   const s=board(t).s+ahead(-14,110),q=s*K,open=breakAt(q,t);if(roll()>open)return;
   const reach=lipThrow(q,t,bands);if(reach<.3)return;
   const landed=reach>1.9&&roll()<.55;
   brim(s,t,max(.05,min(1.97,reach)-(landed?0:.12*roll())));
   if(landed){go.vx=-(1+8*roll());go.vy=3+10*roll()*roll();go.vs=(roll()-.5)*7}
   else{const v=sqrt(max(0,reach-1))*tall(s,t)*.55;go.vx=-3.5-3*roll();go.vy=1.5*roll()-v;go.vs=(roll()-.5)*2}
   drop(i,t,.5+.8*roll(),.002+.005*roll()**3,1.1+roll());
 });

 // Splashes are single events with a ring of their own. A big one takes
 // several places in it, a small one overwrites the oldest and no more.
 const splashes=24,share=24,beads=46,firstPuff=puffSlots,firstDrop=dropSlots;
 puffSlots+=splashes*share;dropSlots+=splashes*beads;
 const seen=new Float64Array(64).fill(NaN);let turn=0,noted=0;
 // power 1 is a surfer coming down from a few metres.
 function splash(e){
   const key=e.time*64+e.x;
   for(let i=0;i<64;i++)if(abs(seen[i]-key)<1e-6)return;
   seen[noted++&63]=key;reseed(floor(e.time*1000),e.x*64|0);
   const deck=!!e.board,boat=e.kind==='Hull',w=max(.12,e.power),fast=hypot(e.vx||0,e.vs||0);
   const span=deck?min(.12,1.6/max(8,fast)):.05,small=deck?1:min(1,.45+.5*w),air=flow(e.x,e.s,e.time);
   for(let p=boat?4:w<.35?1:w<.9?2:3;p>0;p--){
     const n=turn++%splashes,first=(firstDrop+n*beads)*D;
     for(let j=0;j<share+beads;j++){
       const dry=j>=share,i=dry?first+(j-share)*D:(firstPuff+n*share+j)*P;
       // Even steps around the crown and outward: with gaps it falls apart.
       const born=e.time+roll()*span,late=born-e.time,even=(j%share+roll())/share,reach=(j*.618034+.2*roll())%1,a=even*6*PI,side=deck?j&1?-1:1:roll()<.5?-1:1;
       const lift=(deck?18+50*(even*3%1):38+44*roll())*deg,f=(deck?3+14*reach:2+8*reach)*(.35+.65*w)*(boat?1.5:1);
       const back=deck?(roll()-.5)*(boat?4:2.2):0,c=deck?side:cos(a),d=deck?.35*(roll()-.5):sin(a),keep=deck?.45+.35*roll():.25+.4*roll();
       go.x=e.x+(e.vx||0)*late+c*(boat?.8:.25);go.s=e.s+(e.vs||0)*late+back+d*.2;go.y=e.y+.03;
       go.cx=(e.vx||0)*keep+air*(1-keep);go.cs=(e.vs||0)*keep;go.cy=0;
       go.vx=go.cx+c*f*cos(lift);go.vs=go.cs+d*f*cos(lift);go.vy=f*sin(lift);
       if(dry)drop(i,born,.4+.7*roll(),(.0025+.007*roll()**3)*small,1.2+1.4*roll());
       else if(roll()<.6)puff(i,born,.45+.35*roll()*(.5+.5*w),.06+.08*roll(),(.6+.5*roll()+.6*reach)*(.25+.8*w)*(boat?1.6:1),2+1.2*roll(),1.5+2*roll(),.26*(.6+.6*roll()),roll()<.7?jet():strand(),.1,.35);
       else puff(i,born,.6+.4*roll(),.10+.12*roll(),(1.1+.7*roll()+.8*reach)*(.25+.8*w)*(boat?1.6:1),2.2+1.2*roll(),.5+roll(),.12*(.6+.6*roll()),billow(),.25,.7);
     }
     dropBuffer.addUpdateRange(first,beads*D);dropBuffer.needsUpdate=true;
   }
 }
 // Events the ride does not report. Kept, so a replay shows them again.
 const leaps=Array.from({length:8},()=>({time:-9,x:0,y:0,s:0,vx:0,vs:0,power:0,kind:'',board:true}));let hops=0;
 function leap(kind,from,power){const e=leaps[hops++&7];e.time=now.t;e.kind=kind;e.power=power;e.x=from.x;e.y=from.y;e.s=from.s;e.vx=now.vx;e.vs=now.vs}
 let touched=false;

 A=new Float64Array(puffSlots*P);born=new Float64Array(puffSlots);life=new Float32Array(puffSlots);I=new Float64Array(puffSlots).fill(NaN);
 F=new Float32Array(dropSlots*D);J=new Float64Array(dropSlots).fill(NaN);
 const raw=new Float32Array(most*16),sorted=new Float32Array(most*16);
 const keys=new Uint16Array(most),order=new Uint16Array(most),heads=new Uint32Array(1026);
 const grid=new Float32Array(cells*rowsUp*levels);
 const quad=(buffer,names)=>{
   const g=new T.InstancedBufferGeometry();
   g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,-1,1,0,1,1,0],3));g.setIndex([0,1,2,2,1,3]);
   names.forEach((n,i)=>g.setAttribute(n,new T.InterleavedBufferAttribute(buffer,4,i*4)));g.instanceCount=0;return g;
 };
 const puffBuffer=new T.InstancedInterleavedBuffer(sorted,16).setUsage(T.DynamicDrawUsage),dropBuffer=new T.InstancedInterleavedBuffer(F,D).setUsage(T.DynamicDrawUsage);
 const own={den:{value:0},rail:{value:new T.Vector3()},litA:{value:maps[0]},litB:{value:maps[1]},sceneDepth:{value:null},lens:{value:new T.Vector2()},rider:{value:new T.Vector4()}};
 const over={transparent:true,depthWrite:false,blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,blendSrcAlpha:T.OneFactor,blendDstAlpha:T.OneMinusSrcAlphaFactor};
 const cloud=new T.Mesh(quad(puffBuffer,['place','look','light','drift']),new T.ShaderMaterial({uniforms:{...u,...own},vertexShader:puffVertex,fragmentShader:puffFragment,depthTest:false,...over}));
 cloud.material.userData.hd=true;cloud.name='HD spray';cloud.frustumCulled=false;cloud.layers.enableAll();
 const stage=new T.Scene();stage.add(cloud);
 const view={pixel:{value:new T.Vector2()},eyeMotion:{value:new T.Vector3()},share:{value:1}};
 const beadsMesh=new T.Mesh(quad(dropBuffer,['born','fling','grain']),new T.ShaderMaterial({uniforms:{...u,...view},vertexShader:dropVertex,fragmentShader:dropFragment,...over}));
 beadsMesh.material.userData.hd=true;beadsMesh.name='HD drops';beadsMesh.frustumCulled=false;beadsMesh.renderOrder=30;beadsMesh.geometry.instanceCount=dropSlots;group.add(beadsMesh);

 function fill(st,t,all){
   const j1=floor(t*st.rate),j0=all||st.last>j1?j1-st.cap+1:max(st.last+1,j1-st.cap+1),ids=st.drops?J:I,step=st.drops?D:P;
   let low=Infinity,high=-1;
   for(let j=all?j1:j0;all?j>=j0:j<=j1;all?j--:j++){
     const k=st.at+((j%st.cap)+st.cap)%st.cap;
     if(ids[k]===j)continue;
     ids[k]=j;const i=k*step;low=min(low,k);high=max(high,k);
     if(st.drops)F[i+7]=0;else life[k]=0;
     reseed(j,st.salt);go.cx=go.cy=go.cs=0;guess=false;st.emit(i,j/st.rate);
     if(guess)ids[k]=NaN;
   }
   st.last=j1;
   if(st.drops&&high>=0){dropBuffer.addUpdateRange(low*D,(high-low+1)*D);dropBuffer.needsUpdate=true}
 }
 function snapshot(r,o){
   o.t=r.t;o.x=r.x;o.y=r.y;o.s=r.d;o.speed=r.speed;o.angle=r.offshore?Math.atan((r.vx||0)/max(9,r.speed)):r.boardAngle||0;
   o.bank=r.bank||0;o.bite=r.bite||0;o.foam=r.foam||0;o.air=r.air||0;
   o.grip=r.crashAge>=0||r.t<=0?0:r.offshore?+(r.air<.25):r.grip??1;
   o.vx=r.vx||0;o.vy=r.air>.02?r.vy||0:0;o.vs=r.speed*cos(r.heading||0);
   const e=.35;
   o.slopeX=(r.surface(r.x+e,r.d,r.t)-r.surface(r.x-e,r.d,r.t))/(2*e);
   o.slopeS=(r.surface(r.x,r.d+e,r.t)-r.surface(r.x,r.d-e,r.t))/(2*e);
 }
 // The first to know an instant writes it down: the ride itself, or a
 // replay of one that is long over.
 const note=()=>{const e=place(now.t);if(abs(e.t-now.t)>.009)Object.assign(e,now)};
 function update(f){
   const {r}=f,c=r.coast;
   sea=!!r.offshore;bands=c?.bands;
   if(!sea){L=c.lateral;K=c.longitudinal;H=c.height}
   amount=sea?1:sat(sqrt((r.options?.spray??600)/600));
   ground=r;
   if(f.jump){
     // Records stay valid for a replay of the ride they came from.
     const same=ride&&(r===ride||f.review&&r.options===ride.options);
     if(!same){I.fill(NaN);J.fill(NaN);life.fill(0);F.fill(0);for(const e of trace)e.t=-99;for(const e of leaps)e.time=-9}
     seen.fill(NaN);life.fill(0,firstPuff);F.fill(0,firstDrop*D);touched=true;
     if(!f.review)ride=r;
     snapshot(r,now);Object.assign(was,now);note();history=r.railSpray||null;
   }else if(r.t>now.t){
     Object.assign(was,now);snapshot(r,now);
     // Measured velocity, which includes the climb up a steep face.
     const k=1/(now.t-was.t);now.vx=(now.x-was.x)*k;now.vs=(now.s-was.s)*k;
     if(now.air<.02)now.vy=max(-14,min(14,(now.y-was.y)*k));
     note();
     // The ride reports neither take-offs nor landings of the boat.
     if(!f.review){
       if(!sea&&was.air<=.04&&now.air>.04&&was.grip&&now.vy>3)leap('Leap',was,min(.8,now.vy*.07));
       else if(sea&&was.air>.35&&now.air<=.05)leap('Hull',now,min(1.6,.5+max(0,-was.vy)*.09));
     }
   }
   beadsMesh.visible=amount>0;
   if(!amount)return;
   for(const st of streams){cursor=0;fill(st,r.t,f.jump)}
   if(r.entries)for(const e of r.entries)splash(e);
   for(const e of leaps)if(e.time<=r.t&&e.time>r.t-2.1)splash(e);
   if(touched){touched=false;dropBuffer.clearUpdateRanges();dropBuffer.needsUpdate=true}
   const camera=f.camera,h=renderer.getDrawingBufferSize(size).y;
   view.pixel.value.set(2*Math.tan(camera.fov*PI/360)/h,.0036);view.eyeMotion.value.set(now.vx,0,-now.vs);view.share.value=amount;
 }
 const size=new T.Vector2();

 // Counting sort of the first n keys into order.
 function rank(n,buckets){
   heads.fill(0,0,buckets+1);
   for(let i=0;i<n;i++)heads[keys[i]+1]++;
   for(let b=0;b<buckets;b++)heads[b+1]+=heads[b];
   for(let i=0;i<n;i++)order[heads[keys[i]]++]=i;
 }
 // Light that reaches every puff through the others. They are visited from
 // the source outward. Each reads the water already crossed from a small
 // pyramid of grids and then adds its own share.
 function shadow(n,slot,ax,ay,az,bx,by,bz,cx,cy,cz,x0,y0,z0,gain){
   grid.fill(0);
   for(let i=0,j=0;i<n;i++,j+=16){
     const w=(raw[j]-x0)*cx+(raw[j+1]-y0)*cy+(raw[j+2]-z0)*cz;
     keys[i]=128-127*w/(abs(w)+22);
   }
   rank(n,256);
   const g=grid,all=raw,row=cells,area=.40*PI/(cell*cell);
   for(let k=0;k<n;k++){
     const j=order[k]*16,x=all[j]-x0,y=all[j+1]-y0,z=all[j+2]-z0,r=all[j+3];
     const gu=(x*ax+y*ay+z*az)/cell,gv=(x*bx+y*by+z*bz)/cell;
     const own=r<cell?0:r<2*cell?1:r<4*cell?2:3;
     // Puffs much finer than this one hardly matter to it.
     let l=own>1?own-1:0,scale=1/(1<<l),sum=0,left=all[j+4]*area*r*r;
     for(;l<levels;l++,scale*=.5){
       const fu=gu*scale+cells/2-.5,fv=gv*scale+rowsUp/2-.5;
       if(!(fu>=0&&fv>=0&&fu<cells-1&&fv<rowsUp-1))continue;
       const iu=fu|0,iv=fv|0,q=(l*rowsUp+iv)*row+iu,a=fu-iu,b=fv-iv,c=1-a,d=1-b;
       sum+=(g[q]*c+g[q+1]*a)*d+(g[q+row]*c+g[q+row+1]*a)*b;
       if(l>=own&&left){
         const m=left*scale*scale;left=0;
         g[q]+=m*c*d;g[q+1]+=m*a*d;g[q+row]+=m*c*b;g[q+row+1]+=m*a*b;
       }
     }
     // Rational stand-ins for two exponentials: light straight through, and
     // light handed on from drop to drop.
     const w=sum*gain,e=.07*w;
     all[j+slot]=.42/(1+w*(1+w*(.5+w*.17)))+.58/(1+e+.5*e*e);
   }
 }
 // Spray is one connected body. How much of it surrounds each puff, seen
 // along one axis: all of them are entered in the pyramid, then each reads
 // what the others left around it. The smaller of two views counts.
 function company(n,ax,ay,az,bx,by,bz,x0,y0,z0){
   const g=grid,all=raw,row=cells,area=.40*PI/(cell*cell),end=n*16;g.fill(0);
   for(let add=1;add>=0;add--)for(let j=0;j<end;j+=16){
     const x=all[j]-x0,y=all[j+1]-y0,z=all[j+2]-z0,r=all[j+3];
     if(z<-80)continue;                          // too far down the course to stand out
     const gu=(x*ax+y*ay+z*az)/cell,gv=(x*bx+y*by+z*bz)/cell,own=r<cell?0:r<2*cell?1:r<4*cell?2:3;
     let l=add||!own?own:own-1,scale=1/(1<<l),sum=0,left=all[j+4]*area*r*r,known=false;
     for(;l<levels;l++,scale*=.5){
       const fu=gu*scale+cells/2-.5,fv=gv*scale+rowsUp/2-.5;
       if(!(fu>=0&&fv>=0&&fu<cells-1&&fv<rowsUp-1))continue;
       const iu=fu|0,iv=fv|0,q=(l*rowsUp+iv)*row+iu,a=fu-iu,b=fv-iv,c=1-a,d=1-b,m=l>=own?left*scale*scale:0;
       if(add){g[q]+=m*c*d;g[q+1]+=m*a*d;g[q+row]+=m*c*b;g[q+row+1]+=m*a*b;break}
       sum+=(g[q]*c+g[q+1]*a)*d+(g[q+row]*c+g[q+row+1]*a)*b;
       if(m){sum-=m*(c*c+a*a)*(d*d+b*b);left=0;known=true}
     }
     if(!add&&known)all[j+8]=min(all[j+8],sum);
   }
 }
 let keep=1;
 function gather(f){
   const {r,camera}=f,e=camera.matrixWorld.elements,t=r.t;
   const cx=e[12],cy=e[13],cz=e[14],rx=e[0],ry=e[1],rz=e[2],ux=e[4],uy=e[5],uz=e[6],fx=-e[8],fy=-e[9],fz=-e[10];
   const high=Math.tan(camera.fov*PI/360),broad=high*camera.aspect,cap=min(most,700+2*(r.options?.particles??575));
   const cross=sea?.4:-.19;                       // wind along s for each m/s along x
   let n=0,load=0;
   const data=A,start=born,span=life,out=raw,all=puffSlots,fall=keep>=1?1:0;
   for(let slot=0;slot<all&&n<cap;slot++){
     const hold=span[slot],age=t-start[slot];
     if(!(age>0&&age<hold))continue;
     const i=slot*P,s=data[i+seed],stay=min(1,(keep-s)*7+fall);
     if(stay<=0)continue;
     const k=data[i+drag],wx=data[i+wind],wy=-data[i+settle],ws=cross*wx,g=exp(-k*age),m=(1-g)/k,ux0=data[i+vx]-wx,uy0=data[i+vy]-wy,us0=data[i+vs]-ws;
     const x=data[i+px]+wx*age+ux0*m,y=data[i+py]+wy*age+uy0*m,z=r.d-(data[i+ps]+ws*age+us0*m);
     const dx=x-cx,dy=y-cy,dz=z-cz,deep=dx*fx+dy*fy+dz*fz;
     if(deep<.25)continue;
     const reach=2*(data[i+radius]+data[i+growth]+.03*abs(wx)*age);
     if(abs(dx*rx+dy*ry+dz*rz)>deep*broad+reach||abs(dx*ux+dy*uy+dz*uz)>deep*high+reach)continue;
     let grown=1+.7*age;grown*=grown;grown*=grown;       // close to exp(2.8*age)
     const size=reach*.5-data[i+growth]/grown;
     const far=sqrt(dx*dx+dy*dy+dz*dz);
     // Nothing right before the lens. The trail and the wakes of the others
     // are too thin to be seen from close by and would cost many pixels.
     const clear=slot<tail.at||slot>=wakes.at+wakes.cap?0:slot<wakes.at?5:9,near=clear?ramp(clear*.55,clear*1.1,far):far>2.2+.9*size?1:ramp(1.0,2.2+.9*size,far);
     if(near<=0)continue;
     const q=age/hold,wide=size/(deep*high);
     // A puff that fills the lens has no shape left. It would only veil the ride.
     const body=data[i+water]/(size*sqrt(size))*near*(1-.82*ramp(.22,.95,wide))*stay*min(1,age*(45-55*data[i+torn]))*(1-ramp(.28,1,q))*amount-.006;
     if(body<=0)continue;
     const j=n++*16,v=data[i+tile],ax=wx+ux0*g,ay=wy+uy0*g,az=-(ws+us0*g);
     out[j]=x;out[j+1]=y;out[j+2]=z;out[j+3]=size;
     out[j+4]=min(1.9,body);out[j+5]=v>15?v-4:v;
     // Jets lie along the finger they belong to, veils along the wind, and
     // billows turn slowly in any direction.
     let lie=s*39+(s*7%1-.5)*1.1*age,long=0;
     if(v>7){
       const jet=v<12,along=jet||v>15,p=along?data[i+axisX]:ax,q=along?data[i+axisY]:ay,w=along?-data[i+axisS]:az;
       // The two axes of the picture plane at this puff, as in the shader.
       let xx=dy*uz-dz*uy,xy=dz*ux-dx*uz,xz=dx*uy-dy*ux;const l=1/sqrt(xx*xx+xy*xy+xz*xz),e=1/far;xx*=l;xy*=l;xz*=l;
       const a=p*xx+q*xy+w*xz,b=(p*(xy*dz-xz*dy)+q*(xz*dx-xx*dz)+w*(xx*dy-xy*dx))*e,run=sqrt(a*a+b*b);
       lie=(jet?Math.atan2(-a,b+.5):Math.atan2(b,a))+(s-.5)*.4;
       long=min(jet?1.6:1.1,.25+run*m*(jet?.10:.05)/size)*(jet?1:-1);
     }
     out[j+6]=lie;out[j+7]=max(data[i+torn],ramp(.08,.8,q));out[j+8]=9;out[j+9]=v<8||slot<crest.at||slot>=crest.at+crest.cap?1:0;out[j+10]=s;out[j+11]=long;
     out[j+12]=ax-now.vx;out[j+13]=ay;out[j+14]=az+now.vs;out[j+15]=slot<tail.at?sea?-.5:.9:slot<tail.at+tail.cap?.5:slot>=firstPuff?-.5:-.35;
   }
   if(!n)return 0;
   const sun=u.uSun.value,h=1/hypot(sun.x,sun.z),ax=-sun.z*h,az=sun.x*h;
   const x0=r.x,y0=r.y+3,z0=0;
   company(n,rx,ry,rz,ux,uy,uz,x0,y0,z0);company(n,0,0,1,1,0,0,x0,y0,z0);
   // Without company a puff is no more than a wisp, however wet it started.
   // Round ones need more of it than streaks do, and the streaks along the
   // crest are one band already.
   for(let j=0,e=n*16;j<e;j+=16)if(raw[j+9]){
     const s=raw[j+8],q=raw[j+4]/(sea?.2+.85*s:raw[j+5]<8?.06+.8*s:.10+1.3*s);
     raw[j+4]/=sqrt(1+q*q);raw[j+7]=max(raw[j+7],1-ramp(.05,.7,sea?s+.13:s));
   }
   shadow(n,8,ax,0,az,-az*sun.y,az*sun.x-ax*sun.z,ax*sun.y,sun.x,sun.y,sun.z,x0,y0,z0,.48);
   shadow(n,9,1,0,0,0,0,1,0,1,0,x0,y0,z0,.42);
   for(let i=0,j=0;i<n;i++,j+=16){const a=raw[j]-cx,b=raw[j+1]-cy,c=raw[j+2]-cz,d=sqrt(a*a+b*b+c*c);keys[i]=1023-1023*d/(d+14)}
   rank(n,1024);
   let shown=0;
   for(let i=0;i<n;i++){
     const a=order[i]*16,b=shown*16;if(raw[a+4]<.008)continue;
     const wide=raw[a+3]/(((raw[a]-cx)*fx+(raw[a+1]-cy)*fy+(raw[a+2]-cz)*fz)*high);load+=min(1.3,.785*wide*wide/camera.aspect);shown++;
     for(let k=0;k<16;k++)sorted[b+k]=raw[a+k];
   }
   n=shown;
   // Too much overlap for the time available: draw fewer puffs.
   const budget=f.fp?12:20;keep=min(1.02,max(.25,keep+(min(1.03,keep*budget/max(load,.01))-keep)*.1));
   if(!n)return 0;
   puffBuffer.clearUpdateRanges();puffBuffer.addUpdateRange(0,n*16);puffBuffer.needsUpdate=true;
   return n;
 }
 // The camera is under the lip when this returns 1.
 function indoors(x,y,s,t){
   const q=s*K,reach=sea||H<.1?0:lipThrow(q,t,bands);if(reach<.2)return 0;
   const d=x/L-axis(q,t),at=d>2.5?Math.acos(sat((d-2.5)/1.9))/PI*2:1+(2.5-d)/3.1;
   return ramp(-.1,.25,reach-at)*ramp(4.9,4.2,d)*ramp(-.4,1,curlY(at,hollowness(q,t,bands))*surfHeight(q,t,bands)*H-y);
 }
 const spot=new T.Vector3(),clear=new T.Color(),stats={puffs:0,keep:1,slots:puffSlots,drops:dropSlots};
 return {
   update,stats,
   // Draw soft sprites into post.sprites, tested against post.depth.
   draw(post,f){
     const n=amount&&group.visible?gather(f):0;
     stats.puffs=n;stats.keep=keep;
     if(!n)return false;
     const {camera,r}=f,m=camera.projectionMatrix.elements,to=post.sprites;
     cloud.geometry.instanceCount=n;
     own.den.value=indoors(camera.position.x,camera.position.y,r.d-camera.position.z,r.t);
     own.sceneDepth.value=post.depth;own.lens.value.set(m[10],m[14]);
     // Rays need the board in the picture, so first person goes without.
     spot.set(r.x,r.y+.1,sea?2:.8).applyMatrix4(camera.matrixWorldInverse);
     const deep=-spot.z,pitch=2*Math.tan(camera.fov*PI/360)*max(1,deep)/to.height;spot.applyMatrix4(camera.projectionMatrix);
     if(deep>1.5)own.rail.value.set((spot.x*.5+.5)*to.width,(spot.y*.5+.5)*to.height,pitch);else own.rail.value.set(to.width*.5,-to.height,.01);
     spot.set(r.x,r.y+.95,0);
     const d=spot.distanceTo(camera.position);spot.project(camera);
     // No window in first person, in the replay viewer or in a fall.
     const on=!f.fp&&!f.review&&r.crashAge<0&&spot.z<1&&!sea;
     own.rider.value.set((spot.x*.5+.5)*to.width,(spot.y*.5+.5)*to.height,1.05/(d*Math.tan(camera.fov*PI/360))*.5*to.height,on?d-.5:0);
     const old=renderer.getRenderTarget(),auto=renderer.autoClear,alpha=renderer.getClearAlpha();renderer.getClearColor(clear);
     renderer.setRenderTarget(to);renderer.setClearColor(0x000000,0);renderer.clear();
     renderer.autoClear=false;renderer.render(stage,camera);
     renderer.autoClear=auto;renderer.setClearColor(clear,alpha);renderer.setRenderTarget(old);
     return true;
   }
 };
}
