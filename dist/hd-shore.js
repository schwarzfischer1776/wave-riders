// The foot of the land: sand, swash, a small shore break and its mist.
// Nothing here is simulated step by step. Every wave follows from the clock,
// so the shore survives pauses, seeks and a replay that runs backwards.
import * as T from './three.module.js';
import {hdUniforms,hdLib,surfLib} from './hd-common.js';
import {inland,seaward} from './hd-land.js';

// Where things are, shared by every part of the coast.
export const coastLib=`
 uniform float shoreX;      // x of the mean shoreline
 uniform float along,lap;   // distance down-course modulo the period, periods gone by
 uniform float bank;        // steepness of the beach, 1 for the usual swell
 uniform float swellSize;   // height of the shore break, 1 for the usual swell
 const float P=4096.,TAU=6.2831853,beat=7.5;
 // Sand x metres inland. It drops fast under the water, so the lowest
 // trough never bares the bed where a board can be.
 float sand(float x,float s){
   float cusp=sin(TAU*s*146./P+1.7*sin(TAU*s*24./P))*smoothstep(-2.,9.,x)*smoothstep(33.,17.,x);
   return bank*(4.6-5.6*pow(max(0.,1.-x/36.),1.5)+.20*cusp);
 }
 float lift(){return (bank-1.)*4.6;}
`;
// Air between the eye and the land, worked out per vertex: the common haze,
// thinner here so that the cliffs keep their weight, and a sea mist that
// lies low and drifts into the valleys. col*clear+air applies both.
export const coastAir=`
 varying vec3 air,clear;
 void breathe(vec3 p){
   vec3 d=p-cameraPosition;float dist=length(d);d/=dist;
   air=hdHaze(vec3(0.),d,dist*.27);clear=hdHaze(vec3(1.),d,dist*.27)-air;
   float s=uTravel-p.z,x=shoreX-p.x,a=cameraPosition.y/30.,b=p.y/30.;
   float wisp=textureLod(uNoise,vec2(s*5./P+uTime*.0011,x*.0016-uTime*.0009),0.).r*.7+textureLod(uNoise,vec2(s*17./P-uTime*.002,x*.004+p.y*.006),0.).r*.5;
   // Mean density of a layer that thins out with height, along the ray.
   float layer=abs(b-a)<.02?exp(-a):(exp(-a)-exp(-b))/(b-a);
   float f=exp(-layer*dist*uHazeScale*(.00001+.00026*smoothstep(.47,.80,wisp)*smoothstep(60.,220.,x)));
   vec3 glow=hdAmbient(vec3(0.,1.,0.))*.62+uSunE*(.105+.16*pow(hdSat(dot(d,uSun)),4.));
   air=air*f+glow*(1.-f);clear*=f;
 }
`;
// A wave runs in at sqrt(g depth) over a plane beach, which leaves it
// proportional to sqrt(depth) seconds from the shoreline. One phase then
// gives every front, from the first break to the last tongue of swash.
const breakLib=`
 float still(float x,float z){return hdLevel(vec2(shoreX-x,uTravel-z))*(1.-smoothstep(700.,2600.,abs(z)));}
 float phase(float depth,float s){
   return (uTime+3.2*sqrt(max(depth,0.)))/beat+12.*lap+s*12./P
     +.50*sin(TAU*s*13./P)+.30*sin(TAU*s*29./P+1.3)+.13*sin(TAU*s*71./P+.4);
 }
 // Every wave has its own strength, changing along its crest.
 float power(float n,float s){
   return smoothstep(.30,.68,textureLod(uNoise,vec2(s*7./P+n*.37,n*.193+.1),0.).r);
 }
 // Water above the still level, q seconds after the front went by.
 float bore(float depth,float q,float amp){
   float grow=smoothstep(4.8,1.9,depth)*smoothstep(-.1,.9,depth);
   return (.45+1.25*amp)*grow*smoothstep(0.,.5,q)*(exp(-q*.75)+.08);
 }
 // The swash climbs like a thrown stone and drains back.
 float swash(float q,float amp){float w=min(q/5.6,1.);return (.35+.95*amp)*4.*w*(1.-w);}
`;
const vertex=hdUniforms+hdLib+surfLib+coastLib+breakLib+`
 varying vec3 wp,nrm;
 varying vec4 at;           // metres inland, along, bed, water
 varying vec3 tide;         // still depth, still level, highest recent water
 vec4 surface(float x,float z){
   float s=along-z,bed=sand(x,s),l=still(x,z),d=l-bed,k=phase(d,s),n=floor(k),q=(k-n)*beat,amp=power(n,s);
   // Broken water is lumpy, and more so while it is young.
   float lump=textureLod(uNoise,vec2(s*96.,(x+q*2.)*90.)/P,2.).r-.5;
   float w=max(bore(d,q,amp)*(1.+1.1*lump),swash(q,amp)*(1.+.5*lump)*smoothstep(1.5,0.,d));
   // Boards stop 15 m out, and this mesh starts there. All of it lies
   // clear of the open water, whose columns are metres apart, or the two
   // would cut through each other.
   return vec4(bed,l+.30*bank+(w*swellSize+.10)*smoothstep(-14.5,-8.5,x),d,l);
 }
 void main(){
   float x=position.x,z=position.z;
   vec4 a=surface(x,z),b=surface(x+.5,z),c=surface(x,z-1.2);
   float y=max(a.x,a.y);
   vec3 h=vec3(y,max(b.x,b.y)-y,max(c.x,c.y)-y);
   wp=vec3(shoreX-x,y,z);
   nrm=normalize(vec3(h.y/.5,1.,h.z/1.2));
   // Sand stays wet for a while after the swell has drawn back.
   float t=uTime,s=(uTravel-z)*uCoast.y,u=(shoreX-x)/uCoast.x,calm=1.-smoothstep(700.,2600.,abs(z)),top=a.w;
   if(x>-13.)for(int i=1;i<4;i++)top=max(top,shore(u,s,t-4.*float(i),uShape.x,uShape.y,uCoast.z,uShape.z)*uCoast.z*calm-.10*float(i));
   at=vec4(x,along-z,a.x,a.y);tide=vec3(a.z,a.w,top);
   gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
 }`;
const fragment=hdUniforms+hdLib+surfLib+coastLib+breakLib+`
 uniform highp sampler2D land;uniform sampler2D light,colour;
 varying vec3 wp,nrm;varying vec4 at;varying vec3 tide;
 // The land as wet sand mirrors it: four looks along the ray, softened,
 // with the share of the ray that meets land in the last place.
 vec4 hills(vec3 r,float x,float s){
   vec4 c=vec4(0.);float t=95.;vec3 sky=hdAmbient(vec3(0.,1.,0.));
   for(int i=0;i<4;i++){
     vec2 q=vec2(x-r.x*t,s-r.z*t),uv=vec2(q.y/P,(q.x-(${seaward}.))/${inland-seaward}.);
     float k=smoothstep(-.10,.10,textureLod(land,uv,0.).r/t-r.y)*smoothstep(40.,75.,q.x);
     vec4 a=textureLod(light,uv,3.),b=textureLod(colour,uv,3.);
     c+=(1.-c.a)*k*vec4(b.rgb*b.rgb*(uSunE*(a.r*.3183+.02*b.a)+sky*b.a*b.a*.8),1.);
     t*=1.9;
   }
   return c;
 }
 void main(){
   vec3 v=cameraPosition-wp;float dist=length(v);v/=dist;
   vec3 n=normalize(nrm);
   float x=at.x,s=at.y,depth=at.w-at.z,k=phase(tide.x,s),m=floor(k),q=(k-m)*beat,amp=power(m,s);
   float close=smoothstep(140.,20.,dist),far=smoothstep(60.,420.,dist);
   vec4 a=texture2D(uNoise,vec2(s*52.,(x+q*.9)*46.)/P);
   vec2 drift=vec2(s,x+q*1.1)+(a.rb-.5)*1.6;
   vec4 b=texture2D(uNoise,drift*410./P),c=texture2D(uNoise,drift.yx*vec2(1150.,1040.)/P+a.r);
   vec4 g=texture2D(uNoise,vec2(s*900.,x*900.)/P),h=texture2D(uNoise,vec2(s*160.,x*300.)/P);
   // Sand: dry and pale above the reach of the water, dark and glossy below.
   float reach=tide.z+(.55+.5*a.r)*swellSize,wet=smoothstep(reach+.45,reach-.15,at.z);
   vec3 grain=mix(vec3(.50,.42,.31),vec3(.70,.61,.47),hdSat(.15+.45*h.r+.45*g.b+.35*(g.g-.4)*close));
   // A line of weed and driftwood where the last high tide stopped.
   float wrack=smoothstep(.55,.0,abs(x-23.-3.*sin(TAU*s*24./P)-2.*(h.r-.5)))*smoothstep(.52,.70,g.r*.5+h.b*.5+.1*c.b);
   grain=mix(grain*mix(1.,.78,smoothstep(26.,35.,x)),vec3(.11,.085,.05),wrack*.8);
   vec3 rough=normalize(n+vec3(g.b-.5+.8*(h.r-.5),0.,g.r-.5+.8*(h.b-.5))*(1.-wet)*.55*(1.-far));
   vec3 sky=hdAmbient(n),sun=uSunE*max(dot(rough,uSun),0.)*.3183;
   vec3 r=reflect(-v,normalize(mix(n,vec3(0.,1.,0.),.5)));r.y=abs(r.y);
   float f=.02+.98*pow(1.-hdSat(dot(n,v)),5.);
   vec4 hill=hills(r,x,s);
   vec3 mirror=mix(hdEnvMap(r,3.),hill.rgb/max(hill.a,.01),hill.a);
   vec3 col=grain*mix(1.,.36,wet)*(sun+sky)+mirror*f*wet*.75;
   // A film of water over the sand, then turquoise as it deepens.
   if(depth>.004){
     vec3 clear=exp(-vec3(.75,.13,.11)*depth*2.4);
     vec3 body=grain*.42*(sun+sky)*clear+vec3(.006,.075,.085)*(sky*1.5+uSunE*.12)*(1.-clear);
     vec3 lake=mix(body,mirror,f*.75);
     // Lace opens up as the foam ages. Fresh foam covers everything.
     float front=(.5+.8*amp)*smoothstep(4.8,2.6,tide.x)*exp(-q*.40);
     float edge=smoothstep(.13,.02,depth);
     float old=.31+.75*(a.r-.45)-.05*max(tide.x-1.,0.)+.24*far;
     float full=hdSat(max(max(front*1.3,edge*.9),old));
     float lace=hdSat(1.05-1.25*b.g)*.62+hdSat(1.-1.15*c.g)*.38+.22*(c.b-.5);
     lace=mix(lace,.62,far*.75);
     float white=smoothstep(1.02-full,1.30-full,lace+.12)*smoothstep(.004,.03,depth);
     vec3 fn=normalize(n+vec3(c.b-.5+b.r-.5,0.,g.r-.5+b.b-.5)*.8*(1.-far));
     float thick=.68+.32*full+.25*(b.r-.5);
     col=mix(lake,hdFroth(fn,v,1.,1.)*thick,white*(.80+.20*full));
   }
   col=hdHaze(col,-v,dist*.4);
   // The ocean draws the same milky water and lace, so this fades in.
   gl_FragColor=vec4(col,smoothstep(-15.,-8.,x+4.*(b.r-.5)+5.*(a.r-.5))*smoothstep(-15.4,-12.5,x));
 }`;

export function makeShore(env,where,maps){
 const xs=[],zs=[],pos=[],idx=[];
 for(let x=-15.5;x<38.5;x+=x<-12?1.1:x<14?.6:1.7)xs.push(x);
 for(let i=110;i>0;i--)zs.push(1.3*Math.sinh(.036*i)/.036);
 for(let i=0;i<=380;i++)zs.push(-1.3*Math.sinh(.0132*i)/.0132);
 const w=xs.length;
 for(const [j,z] of zs.entries())for(const [i,x] of xs.entries()){
   pos.push(x,0,z);const k=i+j*w;
   if(i&&j)idx.push(k-w-1,k-1,k-w,k-w,k-1,k);
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(idx);
 const mesh=new T.Mesh(g,new T.ShaderMaterial({uniforms:{...env.u,...where,land:{value:maps.height},light:{value:maps.light},colour:{value:maps.colour}},vertexShader:vertex,fragmentShader:fragment,transparent:true}));
 mesh.name='HD beach';mesh.frustumCulled=false;mesh.renderOrder=1;mesh.material.userData.hd=true;
 return mesh;
}

// Mist beaten up by the shore break. Each puff is born as a front lands,
// swells, drifts inland and thins out.
const gap=16,puffs=170;
const mistVertex=hdUniforms+hdLib+surfLib+coastLib+breakLib+`
 attribute float slot;
 uniform vec2 first;        // id of the nearest puff and its z
 varying vec2 uv_;varying vec3 wp;varying vec4 seed;varying float thick;
 void main(){
   float id=mod(first.x+slot,256.),z=first.y-slot*${gap}.,s=along-z;
   seed=vec4(hdHash(vec2(id,3.)),hdHash(vec2(id,17.)),hdHash(vec2(id,41.)),mod(id,2.));
   float k=(phase(1.1,s)+seed.w)*.5,n=floor(k),age=(k-n)*beat*2.,amp=power(2.*n-seed.w,s);
   float big=(.35+1.1*amp*amp)*(.6+.8*seed.x);
   vec2 size=vec2(8.+2.0*age,2.2+.62*age)*big*mix(.5,1.,min(swellSize,1.5));
   vec3 c=vec3(shoreX+11.-1.1*age+6.*(seed.y-.5),0.,z+(seed.z-.5)*14.+.8*age);
   c.y=still(0.,z)*.5+size.y*.72+.4;
   vec2 q=position.xy;
   vec3 look=normalize(vec3(cameraPosition.x-c.x,0.,cameraPosition.z-c.z)),side=vec3(look.z,0.,-look.x);
   wp=c+side*q.x*size.x+vec3(0.,q.y*size.y,0.);uv_=q;
   float dist=distance(cameraPosition,c);
   thick=min(1.,swellSize)*(.04+.96*amp)*smoothstep(0.,1.6,age)*pow(max(0.,1.-age/(beat*2.)),1.4)*smoothstep(18.,150.,dist)*smoothstep(${gap*puffs-260}.,${gap*puffs-900}.,-z);
   gl_Position=thick<.01?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(wp,1.);
 }`;
const mistFragment=hdUniforms+hdLib+`
 varying vec2 uv_;varying vec3 wp;varying vec4 seed;varying float thick;
 void main(){
   vec3 v=cameraPosition-wp;float dist=length(v);v/=dist;
   vec2 p=uv_*vec2(.17,.10)+seed.xy*7.;
   float n=texture2D(uNoise,p+vec2(.004,-.012)*uTime).r*.62+texture2D(uNoise,p*2.7-vec2(.01,.02)*uTime+seed.z).r*.38;
   float r=length(uv_*vec2(1.,uv_.y<0.?1.5:1.));
   float a=smoothstep(.36,.80,n+.42*(1.-r)-.10)*smoothstep(1.,.35,r)*smoothstep(-.66,-.05,uv_.y)*thick;
   if(a<.004)discard;
   // Fine droplets glow toward the sun.
   float glow=pow(hdSat(dot(-v,uSun)*.5+.5),3.);
   vec3 c=hdFroth(normalize(vec3(uv_.x*.4+.45,.8+.4*uv_.y,-.35)),v,.85+.2*n,1.)+uSunE*.10*glow;
   gl_FragColor=vec4(hdHaze(c,-v,dist*.4),a*.62);
 }`;
export function makeMist(env,where){
 const g=new T.InstancedBufferGeometry(),first={value:new T.Vector2()};
 g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));g.setIndex([0,1,2,0,2,3]);
 // Far puffs first, so near ones blend over them.
 g.setAttribute('slot',new T.InstancedBufferAttribute(Float32Array.from({length:puffs},(_,i)=>puffs-1-i),1));g.instanceCount=puffs;
 const mesh=new T.Mesh(g,new T.ShaderMaterial({uniforms:{...env.u,...where,first},vertexShader:mistVertex,fragmentShader:mistFragment,transparent:true,depthWrite:false,side:T.DoubleSide}));
 mesh.name='HD shore mist';mesh.frustumCulled=false;mesh.renderOrder=2;mesh.material.userData.hd=true;
 return {mesh,update(travel){
   const k=Math.floor((travel-260)/gap);
   first.value.set(((k%256)+256)%256,travel-k*gap);
 }};
}
