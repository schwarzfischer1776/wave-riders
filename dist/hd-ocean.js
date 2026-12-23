// The realistic sea. One grid of columns runs from the beach across the open
// water, up the face, around the thrown lip, down the back and out to sea, so
// there is no seam to leak. A pass on the GPU works out every vertex once per
// frame. The meshes only look it up, and so do the shades of the water.
import * as T from './three.module.js';
import {hdUniforms,hdLib,surfLib,pass,target} from './hd-common.js';
import {fluidLib} from './hd-fluid.js';
import {surfFace} from './water.js';

// Parts of the grid: -1 open water, 0 face, 1 under the lip, 2 over the lip, 3 back.
const {PI,sinh,asinh,cos,sin,hypot,round,sqrt,min,max,pow}=Math;
// Rows are .34 m apart at the rider and spread out with distance, so that no
// triangle gets much thinner than a pixel. Past 2600 m the sea is a plane.
function layRows(){
 const lay=(near,share)=>{
   const list=[];
   for(let z=0;z<2600;){z+=min(.34*hypot(1,z/near)*hypot(1,z/170),max(2,share*z));list.push(z)}
   return [...list,3400,5200,9000];
 };
 const back=lay(6,.07),front=lay(17,.035);
 return new Float32Array([...back.reverse(),0,...front.map(z=>-z)]);
}
const lines=layRows(),rows=lines.length;
// Every pattern repeats after 1024 m, so the distance can be wrapped in
// double precision here and never loses digits on a long ride.
const lap=1024,tiles=[19,77,331],waveCount=44;

// ---- Vertex positions and what the shading needs to know about them ----
const shapeShader=hdUniforms+hdLib+surfLib+fluidLib+`
 layout(location=0) out highp vec4 o0;   // x, y, z, seconds along the stream
 layout(location=1) out highp vec4 o1;   // metres of water toward the sun, direct sun, foam, sky left inside the tube
 layout(location=2) out highp vec4 o2;   // units from the axis, crest height in metres, hollowness, throw of the lip
 layout(location=3) out highp vec4 o3;   // metres off the fast line, its radius, travel along the lip (elsewhere height on the wave), thickness of the lip (elsewhere spent)
 uniform highp sampler2D columns,clock;
 uniform vec4 span;          // open water: left, right, centre, tightness
 // Swell fades with distance. Beyond that only its slope statistics matter.
 float calm(vec2 p){return 1.-smoothstep(700.,2600.,length(p));}
 float level(float x,float z){
   float k=calm(vec2(x-uRider.x,z));
   return k>0.?hdLevel(vec2(x,uTravel-z))*k:0.;
 }
 // Seconds the stream needs from d = -11 to d.
 float stream(float d,float hollow){
   if(d<-11.)return (d+11.)/1.2*uCoast.x;
   float u=min(d+11.,24.99)*${(511/25).toFixed(4)},i=floor(u);
   vec2 t=mix(texelFetch(clock,ivec2(int(i),0),0).rg,texelFetch(clock,ivec2(int(i)+1,0),0).rg,u-i);
   return mix(t.x,t.y,hollow)+max(0.,d-14.)/1.35*uCoast.x;
 }
 // Water between p and the sun, through the body of the wave and the lip.
 // Rays bend less here than on a flat sea, because the back slopes at them.
 float sunPath(vec3 p,float top){
   vec3 l=normalize(uSun+vec3(0.,.10,0.));
   float reach=min((top*1.03-p.y)/l.y,70.),sum=0.,last=0.,side=1.;
   if(reach<=0.)return 0.;
   int n=abs(p.z)<260.?14:8;
   for(int i=1;i<=n;i++){
     float f=float(i)/float(n),t=reach*f*mix(f,1.,.35),dt=t-last;last=t;
     vec3 q=p+l*(t-.5*dt);
     float s=(uTravel-q.z)*uCoast.y,e=q.x/uCoast.x-axis(s,uTime);
     float h=hollowness(s,uTime),crest=surfHeight(s,uTime)*uCoast.z,y=surfFace(e,h)*crest;
     float w=smoothstep(-.35,.35,y-q.y),above=1.;
     if(e<4.4){
       // The lip is thinner than a step. Notice when the ray changes sides,
       // a little at a time, or tall waves would show the steps as stripes.
       float c=e>2.5?acos(1.-(4.4-e)/1.9)/1.570796:1.+(2.5-e)/3.1;
       above=clamp((q.y-curlY(c,h)*crest)/(.25+.6*dt*l.y),-1.,1.);
       if(above>side)sum+=(above-side)*(1.55*exp(-1.15*c)+.13)*1.1*smoothstep(-.05,.1,lipThrow(s,uTime)-c);
     }
     side=above;
     sum+=w*dt;
   }
   return sum;
 }
 float grain(vec2 p){return textureLod(uNoise,p,0.).r;}
 void main(){
   ivec2 at=ivec2(gl_FragCoord.xy);
   vec4 col=texelFetch(columns,ivec2(at.x,0),0);
   float part=col.x,c=col.y,z=texelFetch(columns,ivec2(at.y,2),0).r,s=uTravel-z,x,y;
   o3=vec4(99.,1.,0.,9.);
   if(uSea>.5){
     x=span.z+span.w*sinh(mix(asinh((span.x-span.z)/span.w),asinh((span.y-span.z)/span.w),c));
     float k=calm(vec2(x-uRider.x,z));
     y=(k>0.?storm(x,s,uTime):0.)*k;
     float ph=stormPhase(x,s,uTime),set=stormSet(ph,s,uTime);
     float e=mod(ph-1.570796+3.14159265,6.2831853)-3.14159265;    // 0 at the crest, falling toward the front
     // The sun stands behind the crest. March through the swell itself.
     float path=0.;
     if(k>0.&&e>-2.6&&e<.4&&set>.05){
       vec3 l=normalize(uSun+vec3(0.,.10,0.));float last=0.;
       for(int i=1;i<=8;i++){
         float f=float(i)/8.,t=34.*f*f,dt=t-last;last=t;
         vec3 q=vec3(x,y,z)+l*(t-.5*dt);
         path+=smoothstep(-.5,.5,storm(q.x,uTravel-q.z,uTime)*k-q.y)*dt;
       }
     }
     float crest=e<0.?smoothstep(-.46,-.05,e):exp(-e*3.2);
     o0=vec4(x,y,z,x/1.2);o1=vec4(path*.55,exp(-path*.9),.95*set*crest*k*smoothstep(.36,.60,grain(vec2(s*.0036+ph*.13,uTime*.012+ph*.21))),1.);
     o2=vec4(e,10.5*set,0.,0.);
     return;
   }
   float L=uCoast.x,h=uCoast.z,q=s*uCoast.y,a=axis(q,uTime);
   float hollow=hollowness(q,uTime),H=surfHeight(q,uTime)*h,done=spent(q,uTime);
   float reach=lipThrow(q,uTime)*smoothstep(.1,.2,h);
   float d,thick=9.,p=0.,foam=0.,open=1.,tau,high=0.,back=mix(4.4,5.05,hollow*smoothstep(.1,.2,h));   // no lip, no room for its root
   // The torn edge of the lip: fingers run ahead of the sheet and fall back.
   float finger=.6*grain(vec2(s*.031,uTime*.045))+.4*grain(vec2(s*.117,uTime*.09+.4));
   float tip=min(reach*(1.+.34*(finger-.52)),2.04);
   if(part<-.5||part>3.5){
     if(part<0.){
       // Dense columns under the rider. The last one lands exactly on the
       // first column of the face.
       float right=(a-9.)*L,mid=min(span.z,right-2.);
       x=mid+span.w*sinh(mix(asinh((span.x-mid)/span.w),asinh((right-mid)/span.w),c));
     }else x=(a+back+64.4)*L+c*c*c*6000.;
     y=level(x,z)*(part>3.5?1.-smoothstep(.10,.42,c):1.);d=x/L-a;
   }else if(part<.5){
     d=mix(-9.,4.4,1.-pow(1.-c,1.42));x=(a+d)*L;y=level(x,z);
   }else if(part<2.5){
     bool under=part<1.5;
     p=(under?c:1.-c)*tip;d=curlX(p);
     float base=swell(a+(under?4.4:back),q,uTime,uShape.x,uShape.y,h,uShape.z);
     vec2 r=vec2(d*L,curlY(p,hollow)*H),f=vec2(curlX(p+.01)*L,curlY(p+.01,hollow)*H)-r;
     vec2 n=normalize(vec2(f.y,-f.x)+vec2(0.,1e-5));     // out of the cavity, away from the rider
     float left=tip-p;
     // Folds along the stream, a few centimetres inside and more outside.
     float fold=grain(vec2(s*.083,(p*1.35-uTime)*.055))+.5*grain(vec2(s*.27,(p*1.35-uTime)*.11))-.77;
     thick=(1.55*exp(-1.15*p)+.13)*smoothstep(-.03,.34,left)*min(1.,H/9.);
     // The free edge curls up into a roll.
    float roll=clamp(left/.34,0.,1.),bulk=thick*(1.+1.5*fold*smoothstep(.1,.7,p))+1.2*sqrt(roll*(1.-roll))*(1.+.8*fold)*smoothstep(.35,.8,tip)*min(1.,H/9.);
     if(!under){
       vec2 root=vec2(back*L,surfFace(back,hollow)*H);
       r=mix(root,r+n*bulk,smoothstep(0.,min(.55,reach*.9+.001),p));
     }else r-=n*.10*fold*smoothstep(.15,.6,p);
     float ground=swell(a+curlX(p),q,uTime,uShape.x,uShape.y,h,uShape.z);
     x=a*L+r.x;high=r.y;
     y=r.y+mix(base,ground,smoothstep(.6,2.,p))*h+uShape.w*chop(x,s,uTime)*(1.-smoothstep(0.,.4,p));
     float k=calm(vec2(0.,z));y*=k;
     // It starts a finger's width below the edge of the face. Edges that only
     // meet let single pixels of the sky shine through.
     if(under&&c<=0.){x=(a+4.4)*L;y=level(x,z)-.02;}
   }else{
     float u=c;d=back+u*2.4+u*u*u*62.;x=(a+d)*L;y=level(x,z);
     // Ragged, blown crest where no board can go.
     y+=(grain(vec2(s*.21,uTime*.11))-.5)*.55*smoothstep(4.75,5.1,d)*(1.-smoothstep(5.2,6.4,d))*min(1.,H/9.)*(1.-smoothstep(.02,.2,reach));
   }
   bool lip=part>.5&&part<2.5;
   float ride=x/L;
   tau=lip?stream(part<1.5?4.4:back,hollow)+1.35*sqrt(H/9.5+.01)*p:stream(d,hollow);
   // The wave rides on the swell, so its light is worked out above the
   // level of the swell. Otherwise a dip in the sea would lie in the dark.
   float path=0.,lit=1.,rise=lip?high:surfFace(d,hollow)*H;
   if(part>-.5&&d<7.&&part<3.5&&abs(z)<2600.){
     vec3 own=vec3(x,rise,z);
     path=sunPath(own,H);
     lit=hdSunlit(own+vec3(0.,.15,0.));
     // The face and the back must agree at the crest while no lip is out.
     lit*=exp(-3.*path*(part<1.5?hollow:mix(hollow,1.,smoothstep(4.4,5.2,lip?back+p:d))));
     if(part>.5&&part<1.5)path=max(path,thick*2.2*smoothstep(0.,.35,p));
     float in_=smoothstep(-9.,-7.5,d);path*=in_;lit=mix(1.,lit,in_);
   }
   float tube=smoothstep(1.,1.9,reach);
   if(part>-.5&&part<.5)path=mix(path,max(path,5.),tube*smoothstep(4.2,2.8,d)*smoothstep(-2.5,-1.,d));
   // Share of the sky left over by the wall of water in front.
   float wall=max(H*.95-rise,0.),off=max(5.-d,.1)*L+.4;
   float half_=.5+.5*off/sqrt(off*off+wall*wall);
   if(part<.5&&part>-.5){
     // Foam at the top of the face belongs to the lip and is drawn there.
     foam=foamAt(a+min(d,3.15),q,uTime,-1e5,uShape.y,uShape.z,h);
     open=half_*(1.-.66*tube*smoothstep(-2.2,1.,d));
   }else if(part<-.5||part>3.5){foam=foamAt(ride,q,uTime,-1e5,uShape.y,uShape.z,h);foam*=(1.-smoothstep(.0,.10,part>3.5?c:0.))*(1.-smoothstep(260.,620.,abs(z)));if(d<0.)open=half_;}
   else if(part<1.5){
     // The underside grows out of the face and starts with its light and foam.
     foam=max(.5*smoothstep(.5,1.8,p),foamAt(a+3.15,q,uTime,-1e5,uShape.y,uShape.z,h)*smoothstep(.7,0.,p));
     open=mix(half_*(1.-.66*tube),.42,smoothstep(0.,.5,p));
   }
   else if(part<2.5){foam=mix(.55,1.,smoothstep(.15,1.35,p))*smoothstep(.0,.5,reach);open=mix(1.,.8,smoothstep(0.,.5,p));}
   else{open=mix(half_,1.,hollow);foam=max(max(.55*smoothstep(.0,.5,reach),.7*breakAt(q,uTime))*exp(-max(0.,d-back)*.34),.45*coastFront(q,uTime)*exp(-max(0.,d-back)*.14));}
   foam*=washScale(h);
   // Small waves of the rider and the boats.
   // They end below the root of the lip, or a gap would open there.
   if(!lip&&abs(z)<90.)y+=hdRipple(vec2(x,s)).x*(1.-smoothstep(3.6,4.35,d));
   o0=vec4(x,y,z,tau);o1=vec4(path,lit,foam,open);
   o2=vec4(d,H,hollow,tip);
   o3=vec4(x-lineX(q,uTime,L),lineRadius(q,uTime),lip?p:rise,lip?thick:done);
 }`;

const vertex=`
 uniform highp sampler2D shape0,shape1,shape2,shape3,columns;
 uniform vec4 joint;         // columns around the seam between face and lip
 varying vec3 wp,nrm;
 varying vec4 vA,vB,vC,vD;
 varying float part;
 vec3 at(float i,float j){return texelFetch(shape0,ivec2(int(i),int(j)),0).xyz;}
 void main(){
   vec4 c=texelFetch(columns,ivec2(int(position.x),0),0),e=texelFetch(columns,ivec2(int(position.x),1),0);
   ivec2 me=ivec2(position.xy);float j=position.y;
   vec4 q=texelFetch(shape0,me,0);
   vA=q;vB=texelFetch(shape2,me,0);vC=texelFetch(shape1,me,0);vD=texelFetch(shape3,me,0);
   wp=q.xyz;part=c.x;
   vec3 b=at(position.x,min(j+1.,${rows-1}.))-at(position.x,max(j-1.,0.));
   // Before the lip is thrown the face meets the back in one round crest.
   vec3 n=cross(at(c.w,j)-at(c.z,j),b),m=cross(at(e.y,j)-at(e.x,j),b);
   float k=smoothstep(.02,.30,vB.w);
   nrm=normalize(mix(m/(length(m)+1e-9),n/(length(n)+1e-9),e.z>.5?k:1.)+vec3(0.,1e-6,0.));
   if(part>.5&&part<1.5){
     // A young lip leaves the round crest at an angle. Turn the light around
     // that corner bit by bit, starting from the normal of the face.
     vec3 b0=at(joint.y,min(j+1.,${rows-1}.))-at(joint.y,max(j-1.,0.)),from=at(joint.x,j);
     vec3 n0=cross(at(joint.z,j)-from,b0),m0=cross(at(joint.w,j)-from,b0);
     n0=mix(m0/(length(m0)+1e-9),n0/(length(n0)+1e-9),k)+vec3(0.,1e-6,0.);
     nrm=normalize(mix(normalize(n0),nrm,smoothstep(0.,.5,vD.z)));
   }
   gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
 }`;

// ---- Small waves: a few dozen real ones per tile, moving at the speed
// that gravity and surface tension give their length ----
const waveShader=`varying vec2 vUv;uniform vec4 w[${waveCount}];
 void main(){
   vec2 p=vUv,o=vec2(0.),g=vec2(0.);float k=0.;
   // Water gathers under the crests, which sharpens them.
   for(int i=0;i<${waveCount};i++){vec4 a=w[i];o+=a.xy*(a.w*inversesqrt(dot(a.xy,a.xy))*sin(dot(a.xy,p)+a.z));}
   p+=o*1.6;
   for(int i=0;i<${waveCount};i++){vec4 a=w[i];float f=dot(a.xy,p)+a.z;g-=a.xy*(a.w*sin(f));k+=length(a.xy)*a.w*cos(f);}
   gl_FragColor=vec4(g,dot(g,g),k);
 }`;
function spectrum(tile,short,long,slope,seed){
 const list=[],used=new Set();let n=seed;
 const rnd=()=>(n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296;
 for(let i=0;list.length<waveCount&&i<4000;i++){
   const wave=long*pow(short/long,(list.length+rnd())/waveCount),k=tile/wave;
   // Mostly toward the beach, spread like a young wind sea.
   const turn=(rnd()+rnd()+rnd()-1.5)*1.5*(rnd()<.12?2.2:1),a=round(k*cos(turn)),b=round(k*sin(turn));
   if(!a&&!b||used.has(a+'/'+b))continue;used.add(a+'/'+b);
   const m=2*PI*hypot(a,b)/tile;
   list.push({a:2*PI*a,b:2*PI*b,rate:sqrt(9.81*m+7.4e-5*m*m*m),phase:rnd()*2*PI,amp:slope*sqrt(2/waveCount)*(.6+.8*rnd())/(2*PI*hypot(a,b))});
 }
 return list;
}

// ---- Foam ----
// need: how dense the foam must be to cover a point. Walls between bubbles
// of all sizes need little, the middle of a large hole needs much.
const laceShader=hdUniforms+hdLib+`varying vec2 vUv;
 vec2 h2(vec2 p){vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
 vec3 cells(vec2 p,float n){
   p*=n;vec2 i=floor(p),f=fract(p);float a=9.,b=9.,id=0.;
   for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
     vec2 g=vec2(x,y),h=h2(mod(i+g,n)+n*1.7),o=g+.08+.84*h-f;float d=dot(o,o);
     if(d<a){b=a;a=d;id=fract(h.x*7.3+h.y*3.1);}else if(d<b)b=d;
   }
   return vec3(sqrt(a),sqrt(b)-sqrt(a),id);
 }
 float dome(vec3 c){return sqrt(max(0.,1.-c.x*c.x*1.6));}
 vec2 field(vec2 u){
   vec2 w=vec2(texture2D(uNoise,u*2.).r,texture2D(uNoise,u*2.+.37).r)-.5;
   vec2 q=u+w*.045,r=u+w*.020;
   vec3 a=cells(q,8.),b=cells(r+.013*w,21.),c=cells(u+w*.008,53.),e=cells(u,127.);
   // Webs within webs: the holes of one size hold the walls of the next.
   float A=smoothstep(.0,.55,a.y)*(.5+.5*a.z),B=smoothstep(.0,.55,b.y)*(.4+.6*b.z);
   float C=smoothstep(.0,.55,c.y)*(.4+.6*c.z),D=smoothstep(.0,.6,e.y)*(.4+.6*e.z);
   float large=texture2D(uNoise,u).r*.6+texture2D(uNoise,u*3.+.2).r*.4;
   float need=clamp(.5+1.5*(.36*A+.27*B+.21*C+.16*D-.38)+.55*(.5-large),0.,1.);
   // Clumps of all sizes, round on top, deep creases in between.
   float relief=.30*dome(a)+.34*dome(b)*(.35+.65*b.z)+.24*dome(c)*(.3+.7*c.z)+.14*dome(e)*e.z+.75*(large-.5);
   return vec2(need,clamp(relief*1.1,0.,1.));
 }
 void main(){
   vec2 e=vec2(1./1024.,0.),f=field(vUv);
   float x=field(vUv+e.xy).y-field(vUv-e.xy).y,y=field(vUv+e.yx).y-field(vUv-e.yx).y;
   gl_FragColor=vec4(f,clamp(vec2(x,y)*3.+.5,0.,1.));
 }`;

const fragment=hdUniforms+hdLib+surfLib+fluidLib+`
 uniform sampler2D waveA,waveB,waveC,lace;
 uniform vec3 motion;        // wrapped distance, metres moved while the shutter is open, first person
 varying vec3 wp,nrm;
 varying vec4 vA,vB,vC,vD;
 varying float part;
 const vec3 sigma=vec3(.36,.17,.115);          // light lost per metre of sea water
 const vec3 source=vec3(.021,.112,.180);       // share of a sunbeam that thick water scatters forward
 vec4 pick(sampler2D t,vec2 q,vec2 gx,vec2 gy,float k){return textureGrad(t,q*(k/${lap}.),gx*(k/${lap}.),gy*(k/${lap}.));}
 // What rough water mirrors: the sky, and to port the dark coast below it.
 vec3 sky(vec3 r,float lod,float sig){
   vec3 c=min(hdEnvMap(normalize(vec3(r.x,max(r.y,.012),r.z)),lod),vec3(2.6));
   if(uSea>.5)return c;
   float ridge=115./max(70.,wp.x-uCoast.w+110.)*max(-r.x,0.),e=.05+sig;
   return mix(c,vec3(.050,.066,.062),.86*smoothstep(ridge+e,ridge-e,r.y)*smoothstep(.02,.25,-r.x));
 }
 // The wave as other water sees it: nearly black below, lit through the crest.
 vec3 faceTone(float f){return vec3(.003,.018,.034)+uSunE*source*.5*exp(-sigma*(1.5+26.*(1.-f)));}
 void main(){
   vec3 eye=cameraPosition-wp;float dist=length(eye);vec3 v=eye/dist;
   bool sea=uSea>.5,below=!gl_FrontFacing;
   // At the rim of a triangle these can lie outside their range, and a
   // negative way through the water would turn into a red flash.
   vec4 own=max(vC,0.);
   float L=uCoast.x,d=vB.x,H=max(vB.y,.3),hollow=vB.z,tip=vB.w,path=own.x,lit=own.y,density=own.z,open=own.w,p=vD.z,thick=max(vD.w,0.);
   vec3 up=hdAmbient(vec3(0.,1.,0.));
   if(abs(wp.z)<20.)lit*=hdCast(wp);
   // Place in the stream. The footprint grows along the course by the
   // distance the water moves while the shutter is open, so close water
   // streaks instead of flickering.
   vec2 q=vec2(1.2*(vA.w-uTime),motion.x-wp.z),gx=dFdx(q),gy=dFdy(q),hx=gx,hy=gy;
   float turn=abs(gx.y)+abs(gy.y)+1e-6;gx.y+=motion.y*gx.y/turn;gy.y+=motion.y*gy.y/turn;
   vec3 n0=normalize(nrm);if(below)n0=-n0;
   vec3 ts=normalize(vec3(0.,0.,-1.)+n0*n0.z),tx=cross(ts,n0);if(below)tx=-tx;
#ifdef LIP
   bool under=part<1.5;if(!under)tx=-tx;
   float g=mix(.23,.125,smoothstep(.5,1.5,p)),fast=1.,pull=1.,line=0.;
#else
   float g=sea?1.:1.2/(mix(1.2,7.5,ramp(-11.,-3.,d))*(1.-.55*ramp(1.,4.4,d))*(1.-.6*ramp(4.6,8.,d)));
   float fast=sea?0.:smoothstep(-8.6,-4.6,d)*(1.-smoothstep(5.4,8.,d)),pull=sea?0.:smoothstep(-7.,-1.,d)*(1.-smoothstep(5.,9.,d))*min(1.,H*.25);
   vec2 rx=dFdx(vD.xy),ry=dFdy(vD.xy);
#endif
   // ---- Broad patterns: gusts and slicks, then ribbons along the stream
   vec4 big=texture2D(uNoise,q*vec2(4.,5.)/${lap}.);
   vec2 bend=(vec2(big.r,big.a)-.5)*vec2(.35,9.);
   vec4 s1=texture2D(uNoise,vec2(q.x*.058+bend.x,(q.y+bend.y)*44./${lap}.)),s2=texture2D(uNoise,vec2(q.x*.135-bend.x,(q.y+bend.y*.6+3.*(s1.r-.5))*122./${lap}.));
#ifdef LIP
   // The falling sheet hangs in folds several metres wide. Finer strands only
   // fray their edges.
   vec4 s3=texture2D(uNoise,vec2(q.x*.28+.2,(q.y+bend.y*.35)*410./${lap}.)),s4=texture2D(uNoise,vec2(q.x*.8+.6,(q.y+bend.y*.35)*1434./${lap}.));
   // Half of the web lies above .5, a tenth below .42 and a tenth above .58.
   float web=mix(s1.r*.60+s2.r*.30+s3.r*.10,s1.r*.46+s2.r*.36+s3.r*.12+s4.r*.06,smoothstep(.3,1.2,p)),ridge=1.;
   // The free edge rolls up into a thick rim of foam.
   float rim=smoothstep(.44,.24,tip-p)*smoothstep(.28,.7,p);
#else
   // The fast line. Its edges wander with the water that runs along it.
   float drift=sea?0.:textureLod(uNoise,vec2(vD.x*.03+.3,(q.y+uTime*7.)*37./${lap}.),3.5).g-.5;
   float side_=abs(vD.x+drift*2.6)/(vD.y*(1.+.4*smoothstep(25.,90.,dist))),line=sea?0.:(1.-smoothstep(.10,1.40,side_))*(1.-vD.w),flank=sea?0.:(1.-smoothstep(.9,1.8,side_))*(1.-line)*(1.-vD.w);
#endif
#ifdef LIP
   // A soft hole in the sheet between the lens and the rider. It is a cone,
   // so the roof right above the lens stays closed.
   vec3 to=uRider.xyz;to.z=0.;to.y+=.9;to-=cameraPosition;float len=length(to);to/=len;
   float along=dot(-eye,to),aside=length(-eye-to*along)*len/max(along,.3);
   float hide=(1.-smoothstep(.9,2.6,aside))*step(.0,along)*(1.-smoothstep(len-1.6,len+.4,along))*(1.-motion.z);
   hide=max(hide,1.-smoothstep(.4,1.8,dist));
   if(hide>.985)discard;
#endif
   // ---- Small waves. The stream stretches what it carries, six times on
   // the face. Long waves turn into ribs. Short ones are renewed by the
   // wind, so there they use a denser chart.
   float amp=.8*uShape.w*(.62+.76*big.r)*(sea?1.7:1.),slick=1.-.55*line,gs=mix(1.,g*4.,fast);
   vec3 k=amp*slick*mix(vec3(sea?1.7:1.,1.,1.),vec3(.26,.62,.70),pull);
#ifdef LIP
   k*=mix(vec3(1.),vec3(1.,.5,.4),smoothstep(0.,.6,p));
#endif
   vec4 A=pick(waveA,q,gx,gy,${tiles[0]}.),B=vec4(0.),C=vec4(0.);vec2 F2=vec2(0.),e=vec2(4.,1.);bool sunny=lit>.004;
   if(fast<.999){float w=1.-fast;w/=sqrt(w*w+fast*fast);vec4 m=vec4(w,w,w*w,w);B=pick(waveB,q,gx,gy,${tiles[1]}.)*m;C=pick(waveC,q,gx,gy,${tiles[2]}.)*m;if(sunny)F2=pick(waveC,q,hx,hy,${tiles[2]}.).xy*w;}
   if(fast>.001){
     float w=fast/sqrt(fast*fast+(1.-fast)*(1.-fast));vec4 m=vec4(w,w,w*w,w);
     B+=pick(waveB,q*e,gx*e,gy*e,${tiles[1]}.)*m;C+=pick(waveC,q*e,gx*e,gy*e,${tiles[2]}.)*m;if(sunny)F2+=pick(waveC,q*e,hx*e,hy*e,${tiles[2]}.).xy*w;
   }
   vec2 G=A.xy*vec2(g,1.)*k.x+(B.xy*k.y+C.xy*k.z)*vec2(gs,1.);
   float rough=dot(max(vec3(A.z-dot(A.xy,A.xy),B.z-dot(B.xy,B.xy),C.z-dot(C.xy,C.xy)),0.),k*k)*.5+.0008*(.4+amp);
   if(dist<120.)G+=hdRipple(vec2(wp.x,uTravel-wp.z)).yz;
   G/=1.+max(0.,length(G)-.45);
   float heave=max(A.w*k.x+B.w*k.y+.6*C.w*k.z,-.4);          // no trough so deep that light turns negative
   vec3 n=normalize(n0-tx*G.x-ts*G.y),soft=normalize(n0-(tx*G.x+ts*G.y)*mix(.5,.2,pull));
   if(dot(n,v)<.03)n=normalize(n+v*(.03-dot(n,v)));
   // ---- Light inside the water: skylight from above, and the sun behind
   // the wave, dimmed by the water on its way.
   vec3 w=refract(-v,soft,.75);
   float mu=dot(w,uSun),phase=min(1.6,2.4*pow(.35/(1.35-mu),3.)+.03);
   float uneven=.42+1.15*s1.r,light=(.62+.55*smoothstep(.3,.8,s2.r)+.25*(s1.a-.5))*(1.+mix(2.2,1.1,pull)*heave);
   vec3 body=up*vec3(.009,.072,.080)*open*(1.+1.6*heave)*(.7+.6*big.a);
   body+=uSunE*light*source*phase*exp(-sigma*path*uneven)*mix(1.,.10+.42*hdSat(lit),smoothstep(2.4,0.,path));
#ifndef LIP
   // Sunlit water sends light back up from its top metres. The shadow of the
   // wave keeps it from the foot of the face, which stays the darkest place.
   if(!sea)body+=uSunE*hdSat(lit)*vec3(.0004,.0046,.0062)*(1.-pull)*(.75+.5*big.a)*(1.+1.2*heave);
   // The open face is nearly black at its foot and green glass below the crest.
   body*=mix(vec3(1.),mix(vec3(.55,.60,.68),vec3(1.15,1.40,1.10),smoothstep(.15,.85,p/H)),sea?0.:pull*(1.-hollow));
#endif
   // The bottom comes up toward the beach. Sand shows through first, and the
   // water over it turns milky green. hd-shore.js takes over from there.
   float off=wp.x-uCoast.w+15.;
   if(!sea&&off<95.){
     float bed=max(5.6*pow(1.+max(off,0.)/36.,1.5)-4.6+wp.y,.3);
     vec3 clear=exp(-vec3(.75,.13,.11)*bed*2.4),shallow=vec3(.25,.21,.16)*(up+uSunE*.104)*clear*(.5+big.b+.5*(s2.r-.5))+vec3(.006,.075,.085)*(up*1.5+uSunE*.12)*(1.-clear);
     body=mix(body,shallow,smoothstep(95.,24.,off+30.*(big.r-.5)));
   }
   // ---- Reflection. Slopes too fine to see spread it and lift it off the horizon.
   float sig=sqrt(rough),c=max(dot(n,v),.02);
   float F=(.02+.98*pow(1.-c,5.*exp(-2.69*sig))/(1.+22.7*pow(sig,1.5)))*mix(.62,.15,pull);
   vec3 r=reflect(-v,n);r.y+=(.07+1.1*sig)*(1.-c);r=normalize(r);
   vec3 mirror=F>.007?sky(r,clamp(2.6+log2(1.+sig*50.),2.,6.),sig):up;
   float hit=0.;
#ifndef LIP
   if(!sea&&d<5.2){
     // Where the ray runs into the wave's own face or the roof of the
     // tube it finds dark water. The only sky in there is the opening ahead.
     float over=((H-p)*r.x-r.y*(5.-d)*L)/H,e=.10+1.3*sig;hit=smoothstep(-e,e,over)*smoothstep(5.2,4.2,d)*min(1.,vB.y);
     mirror=mix(mirror,mix(vec3(.008,.040,.054),mirror,.8*smoothstep(.80,.985,-r.z)),smoothstep(.55,.28,open));
     mirror=mix(mirror,faceTone(clamp((p+r.y*(3.2-d)*L/max(r.x,.05))/H,max(p/H,0.),1.)),hit*.85);
   }
#endif
#ifdef LIP
   if(under)mirror=mix(mirror,mix(vec3(.010,.042,.055),mirror,.35*smoothstep(.80,.985,-r.z)),smoothstep(0.,.4,p));
   e.x=2.;
#endif
   vec3 col=body*(1.-F)+mirror*F;
#ifdef LIP
   // A sheet of water in the air: what stands behind it, blurred by its
   // rough skin and tinted by its thickness, plus the light it scatters.
   // Foam on the outside keeps the light out.
   float strand=smoothstep(.30,.70,s2.r*.62+s1.a*.38),veiled=smoothstep(.10,1.2,p)*(.30+.70*strand);
   float deep=thick*(.5+.9*s1.r)/max(abs(dot(n0,v)),.35);
   vec3 out_=normalize(-v+(n-n0)*.8);
   vec3 beyond=under?mix(hdAmbient(-n0),sky(out_,5.,.1),.35):vec3(.004,.030,.044);
   vec3 through=beyond*exp(-(sigma+.16)*deep)*(1.-.86*veiled);
   vec3 inside=uSunE*source*phase*exp(-sigma*(under?thick*1.5:path+thick))*(1.-exp(-sigma*deep*2.2))*light;
   // From outside, bubbles in the sheet spread the sun that has come through the roof.
   vec3 sheet=through*.62+inside+(under?up*.13*veiled*exp(-sigma*deep):uSunE*source*lit*(.35+1.3*s2.r)*light+(uSunE*exp(-sigma*path)*vec3(.014,.052,.044)+up*vec3(.02,.07,.07))*(.25+1.5*s3.r)*smoothstep(.1,.9,p));
   col=mix(col,sheet*(1.-F)+mirror*F*.6,smoothstep(0.,.5,p));
   float gap=max(H*(.97-curlY(p,hollow)),0.),thin=exp(-gap*1.3)*(1.-hollow)*smoothstep(.5,0.,p)*min(1.,H*.25);
#else
   // The last metre below the crest lets the bright sky behind it through.
   float gap=0.,thin=0.;
   if(!sea){
     gap=max(H*.97-p,0.);thin=exp(-gap*1.3)*smoothstep(1.5,4.,d)*(1.-smoothstep(4.6,6.6,d))*(1.-hollow*smoothstep(5.,4.8,d))*min(1.,H*.25);
   }
#endif
   if(thin>.004)col+=sky(-v+vec3(0.,.12,0.),4.,.1)*exp(-sigma*(2.6+gap*3.)*(.4+1.2*s1.r))*thin*.20*(1.-F);
   // ---- Sun glitter: every facet that leans the right way flashes
   vec3 spark=vec3(0.);
   if(sunny){
     vec2 G2=G+(F2-C.xy)*k.z*vec2(gs,1.);
     // Near the lens ripples of a few centimetres break the flashes up.
     if(dist<40.)G2+=textureGrad(waveC,q.yx*(${tiles[2]*4}./${lap}.),hx.yx*(${tiles[2]*4}./${lap}.),hy.yx*(${tiles[2]*4}./${lap}.)).yx*(.55*amp*smoothstep(40.,10.,dist));
     vec3 h=normalize(v+uSun),nn=normalize(n0-tx*G2.x-ts*G2.y);
     float hn=max(dot(nn,h),.05),zz=(1.-hn*hn)/(hn*hn),m2=max(rough,.0007)*2.;
     float glint=exp(-zz/m2)/(3.14159*m2*hn*hn*hn*hn),fh=.02+.98*pow(1.-max(dot(h,v),0.),5.);
     // On film the flashes of a sunny sea end in cream. Only the sun itself is white.
     float flash=.16*fh*glint/max(dot(n0,v),.2);
     spark=uSunE*lit*(sea?min(flash,2.2):flash/(1.+3.*flash))*(1.-hit);
   }
   // ---- Foam: what the fluid carries near the rider, the wave's own beyond
   vec2 xs=vec2(wp.x,uTravel-wp.z),in_=abs((xs-uFoamRect.xy)*uFoamRect.zw-.5);
   vec4 trail=vec4(0.);
#ifndef LIP
   // The lip carries none of it, so a trail thins out on the way up to it.
   if(dist<170.)trail=hdFoam(xs+B.xy*.5+C.xy*.22)*(1.-hollow*smoothstep(3.3,4.35,d));
   // Lace left behind by the shore break.
   if(!sea&&off<60.)density=max(density,smoothstep(60.,18.,off)*smoothstep(.34,.72,big.b*.55+s2.r*.45)*.62*(1.-hollow*smoothstep(3.3,4.35,d)));
#endif
   float sim=smoothstep(0.,.1,.5-max(in_.x,in_.y))*(1.-smoothstep(3.2,4.2,d));
#ifdef LIP
   sim=0.;density*=mix(.35,1.15,strand);if(under){lit*=smoothstep(.4,0.,p);density*=max(smoothstep(.9,1.7,p)*.8,smoothstep(.7,0.,p));}
#endif
   float air=max(trail.g,density*.8*(1.-sim)),front=density;
   density=max(density*(1.-sim),trail.r);
#ifndef LIP
   // A whitecap breaks in places, never along a whole crest at once, and
   // foam a few seconds old drifts apart into islands. Where gusts pile up
   // the chop, small crests spill as well.
   if(!sea){
     float place=smoothstep(.40,.60,big.g*.5+s1.b*.3+s2.r*.2),ribbon=max(smoothstep(.04,.4,front),smoothstep(.8,3.5,trail.b)*sim)*smoothstep(-5.,-7.,d);
     density*=mix(1.,place*(.55+.6*s2.r),ribbon);air*=mix(1.,.25+.75*place,ribbon);
     density=max(density,.62*smoothstep(.17,.30,A.w*k.x+B.w*k.y)*smoothstep(.48,.66,big.r)*(1.-pull));
     // Quick water gathers flecks of foam, and torn threads of it along both edges.
     if(line>.02){
       vec2 f=vec2(.52,46./${lap}.);vec4 m=textureGrad(uNoise,vec2(vD.x,q.y+uTime*7.)*f,vec2(rx.x,gx.y)*f,vec2(ry.x,gy.y)*f);
       density=max(density,max(.66*line*smoothstep(.53,.73,m.b),2.6*line*(1.-line)*smoothstep(.47,.64,m.r))*smoothstep(4.,14.,dist));
     }
   }
#endif
   // Bubbles rising out of milky water keep feeding a thin lace.
   density+=.38*air*(1.-density);
#ifndef LIP
   // The accelerating stream draws foam out into streaks.
   float drawn=max(smoothstep(.5,6.,trail.a)*sim*smoothstep(-2.,0.,d),hollow*smoothstep(-1.4,.8,d))*(1.-smoothstep(4.1,4.9,d))*(1.-hdWake(xs));
   float comb=mix(1.,.06+1.05*smoothstep(.40,.68,s2.r*.55+s1.r*.45),drawn);
   if(sea){
     // Gales comb it along the wind and leave thin lines everywhere.
     float gale=texture2D(uNoise,vec2(q.x*.013,q.y*46./${lap}.)).r*.6+texture2D(uNoise,vec2(q.x*.031+.4,q.y*170./${lap}.)).r*.4;
     comb=mix(1.,.10+1.*smoothstep(.36,.66,gale),smoothstep(-.05,.45,d));density=max(density,.34*smoothstep(.55,.72,gale));
   }
   density*=comb;air*=mix(1.,.5*comb,drawn);
#endif
   // Old foam that the stream has drawn up the face hangs on it like a veil.
   float veil=smoothstep(-2.5,.5,d)*pull*smoothstep(.50,.80,s1.r*.66+s2.r*.34+.14*(big.a-.5)),need=0.,relief=0.,cover=0.,blur=0.;
   vec3 milk=vec3(0.),white=vec3(0.);
#ifndef LIP
   if(density+air+veil+spark.r>.012){
#endif
   // The pattern rides on the stream with the foam.
#ifndef LIP
   // Where the stream runs faster a denser chart keeps the cells round.
   float dense=log2(max(1.,1./(g*mix(1.1,1.7,pull)))),share=smoothstep(.2,.8,fract(dense));e.x=exp2(floor(dense)+step(.5,share));
#endif
   vec2 at=q*e,ax=gx*e,ay=gy*e;
   vec4 l1=pick(lace,at,ax,ay,171.),l2=pick(lace,at.yx*vec2(1.,-1.),ax.yx*vec2(1.,-1.),ay.yx*vec2(1.,-1.),41.);
#ifndef LIP
   if(abs(share-.5)<.49){
     vec2 f=vec2(share>.5?.5:2.,1.);share=min(share,1.-share);float keep=inversesqrt(share*share+(1.-share)*(1.-share));
     l1=.5+(mix(l1,pick(lace,at*f,ax*f,ay*f,171.),share)-.5)*keep;
     l2=.5+(mix(l2,pick(lace,(at*f).yx*vec2(1.,-1.),(ax*f).yx*vec2(1.,-1.),(ay*f).yx*vec2(1.,-1.),41.),share)-.5)*keep;
   }
#endif
#ifdef LIP
   l2.r=mix(l2.r,1.-s2.r*.55-s1.a*.45,.55);
#endif
   col+=spark*mix(1.,.15+1.7*smoothstep(.30,.62,l2.r),smoothstep(12.,60.,dist));
   // Single bubbles, only where a pixel can show them.
   vec4 l3=vec4(.5);float fine=smoothstep(30.,12.,dist);
   if(fine>0.&&density>.10)l3=mix(l3,textureLod(lace,at.yx*(577./${lap}.),log2(1.+577.*sqrt(length(ax)*length(ay)))),fine);
   blur=clamp(length(ax)+length(ay),0.,3.);need=.52*(l1.r-.5)+.45*(l2.r-.5)+.40*(l3.r-.5);
#ifdef LIP
   need+=.585;float wide=.21+.22*smoothstep(.05,1.2,blur);
#else
   need=.66+.12*pull*(1.-hdSat(lit))+1.75*need;float wide=.17-.07*hdSat(lit)+.30*smoothstep(.02,1.2,blur);
#endif
#ifdef LIP
   if(under)cover=smoothstep(need-wide,need+wide,density);
   else{
     // Clear water shows between the strands, less and less of it on the way down.
     float cut=mix(.54,.42,smoothstep(.08,.95,p))-.10*rim,edge=mix(.095,.055,smoothstep(.2,1.1,p))+.08*smoothstep(.05,1.2,blur);
     web+=.13*(l2.r-.5)+.09*(l1.r-.5);ridge=smoothstep(cut-.03,cut+.15,web);
     cover=smoothstep(cut-edge,cut+edge,web)*mix(.84,1.,max(rim,smoothstep(.36,.60,s4.r)))*smoothstep(0.,.45,own.z);
   }
#else
   // Foam that was only just whipped up is closed. A thin film of bubbles surrounds the rest.
   float thickness=density+.22*exp(-1.6*trail.b)*sim*smoothstep(.5,1.,trail.r);
   cover=max(smoothstep(need-wide,need+wide,thickness),.40*smoothstep(need-.55,need+.15,thickness))*smoothstep(.02,.16,density);
#endif
   vec2 bump=(l1.ba-.5)+(l2.ba-.5)*1.3+(l3.ba-.5)*.6;
#ifdef LIP
   // Falling foam is drawn out into silk. Its folds run with the fall.
   vec2 silk=vec2(s2.r*.6+s1.r*.4,s1.g*.5+s2.g*.5)-.5;
   vec3 fn=normalize(n0-(tx*bump.x+ts*bump.y)*.35-ts*(silk.y*1.5)-tx*(silk.x*.4));
#else
   vec3 fn=normalize(n0-(tx*bump.x+ts*bump.y)*1.7-(tx*G.x+ts*G.y)*.5);
#endif
   relief=.44*l1.g+.56*l2.g+.34*(l3.g-.5);float hollowed=mix(.15,1.08,smoothstep(.38,.86,relief+.10*(1.-density)));
#ifdef LIP
   hollowed=under?mix(.62,1.08,smoothstep(.30,.72,s2.r*.45+s1.r*.35+relief*.25)):mix(.72,1.10,ridge*(.72+.56*s4.r));
   // Thin foam glows with the sun behind it, most of all toward the sun.
   vec3 behind=uSunE*exp(-sigma*(path+thick))*(.013+.07*pow(max(dot(-v,uSun),0.),5.));
   white=(under?hdAmbient(fn)*open*.7+hdAmbient(-n0)*.42:hdFroth(fn,v,lit*.27,open*.56)*mix(vec3(1.),vec3(.60,.61,.72),max(rim*smoothstep(1.05,.45,ridge*.5+relief*.4+.25*smoothstep(.14,.42,tip-p)),.6*smoothstep(1.1,1.9,p))))+behind*(1.-.6*rim)*smoothstep(.3,1.,p);
   // The folds shade each other.
   if(!under)white*=mix(vec3(.70,.73,.88),vec3(1.),ridge);
#else
   white=hdFroth(fn,v,lit*(sea?.34:.37),open*(sea?1.25:mix(.85,.55,lit)))+uSunE*exp(-sigma*(path+1.))*.07*mix(.45,1.,hdSat(lit));
#endif
   white*=mix(hollowed*hollowed*vec3(1.24,1.12,1.16),vec3(hollowed),hdSat(lit));
   // Bubbles below the surface turn the water milky.
   veil*=.55+.7*l2.g;
   milk=(up*open*.55+uSunE*(lit*.045+.025*exp(-sigma*path)))*vec3(.20,.62,.66)*(.6+.8*l2.g);
   vec3 film=hdAmbient(n0)*open*vec3(.46,.46,.56)+uSunE*(lit*.024+.008);
   col=mix(col,milk,(1.-exp(-2.2*air))*.72*(1.-F));
   col=mix(col,film,max(veil*.55,.30*smoothstep(.05,.7,density))*(1.-cover));
   col=mix(col,white,cover*mix(.70,.95,smoothstep(.45,.80,relief)));
#ifndef LIP
   }
   if(below){
     // From below: the whole sky bends into a round window overhead. Around
     // it the surface mirrors the deep. hd-post.js adds the water between.
     vec3 o=refract(-v,n,1.333),r2=reflect(-v,n);
     float out2=dot(o,o)>.5?1.-(.02+.98*pow(1.-max(dot(o,-n),0.),5.)):0.;
     vec3 deep=mix(vec3(.002,.017,.028),vec3(.010,.105,.125),smoothstep(-.9,.5,r2.y))*(.7+.8*hdSat(.5+heave*4.));
     vec3 above=min(hdEnvMap(vec3(o.x,max(o.y,.01),o.z),2.),vec3(6.))+uSunE*4.*smoothstep(.992,.9985,dot(o,uSun));
     col=mix(deep,above*vec3(.62,.93,.96),out2);
     col=mix(col,(up*.20+uSunE*lit*.055)*vec3(.55,.95,1.),cover*.9);
   }
#endif
#ifndef LIP
   // ---- The fast line, where the board gets its drive: clear water full of
   // air that lights up from within and streams past quicker than the rest,
   // between darker flanks. The player has to find it at a glance, so it
   // gains strength where it is only a few pixels wide.
   if(line+flank>.004&&!below){
     vec2 f=vec2(vD.x,q.y+uTime*7.),fx=vec2(rx.x,gx.y),fy=vec2(ry.x,gy.y),k1=vec2(.29,37./${lap}.),k2=vec2(.83,71./${lap}.);
     float run=textureGrad(uNoise,f*k1,fx*k1,fy*k1).r*.55+textureGrad(uNoise,f*k2+.3,fx*k2,fy*k2).r*.45,far=smoothstep(15.,50.,dist);
     // Outside the barrel it lies in the shadow of the wave: dimmer, bluer, with
     // dark water between its streaks.
     float shade=(1.-hollow)*(1.-hdSat(lit));
     vec3 glow=(uSunE*vec3(.0155,.047,.056)*mix(vec3(1.),vec3(.61,.67,.75),shade)+up*vec3(.052,.160,.178))*(.56+.92*smoothstep(.32,.70,run))*mix(1.,light,.8)*mix(.38,1.,hdSat(open*1.6));
     // Ripples shade it a little, or it would lie there like paint. They cross
     // the streaks, so with more of it the band looks woven.
     glow*=clamp(1.+1.8*dot(n-n0,uSun),.7,1.4);
     col*=1.-.30*flank*(1.-cover);
     col=mix(col,glow*(1.+.75*far)+mirror*F*.55,line*mix(.62+.36*smoothstep(.38,.62,run),.42+.54*smoothstep(.36,.66,run),shade*(1.-far))*(1.-.5*smoothstep(.35,.80,dot(n0,v)))*(1.-cover));
   }
#endif
   // The first tens of metres of air stay clear, or their glow would grey the dark water.
   col=hdHaze(col,-v,dist*dist/(dist+90.));
   float alpha=1.;
#ifdef LIP
   // Every strand ends at its own length, and a few gaps open between them
   // on the way down.
   alpha=smoothstep(-.05,.5,(tip-p)*8.-1.5*need*smoothstep(0.,.8,tip)+2.5*min(web-.55,0.)*smoothstep(.5,1.,tip));
   alpha*=smoothstep(-.008,.018,web-mix(.28*smoothstep(.35,.95,p),.37,smoothstep(.55,.12,tip-p)*smoothstep(.5,1.1,p)));
   // Seen along the sheet, single strands would hang in the sky as hairs.
   float face_=abs(dot(n0,v));alpha*=mix(1.,smoothstep(.01,.05,face_),smoothstep(.4,.8,p))*mix(1.,smoothstep(.02,.09,face_),smoothstep(.45,.15,tip-p));
   alpha*=smoothstep(hide*1.3-.3,hide*1.3,.02+.96*mix(strand,1.-need,.4));
   float dither=hdHash(gl_FragCoord.xy+17.*mod(floor(uTime*60.),61.));
   alpha=clamp(alpha+(dither-.5)*.25*step(.001,alpha)*step(alpha,.999),0.,1.);
   if(alpha<.02)discard;
#endif
   gl_FragColor=vec4(col,alpha);
 }`;

// Columns of the grid: part, position within it, then the neighbours that
// give the normal. The second line holds the neighbours while no lip is out,
// the third the distance of every row.
function layout(){
 const cols=[],start={};
 const add=(part,n)=>{start[part]=cols.length;for(let i=0;i<=n;i++)cols.push({part,c:i/n,first:!i,last:i===n})};
 add(-1,188);add(0,124);add(1,48);add(2,42);add(3,46);add(4,34);
 const w=max(cols.length,rows),data=new Float32Array(w*3*4);
 cols.forEach((o,i)=>{
   let a=max(0,i-1),b=min(cols.length-1,i+1),c,d,alt=0;
   if(o.first&&i)a=i-2;                      // the seam is drawn twice in the same place
   if(o.last&&i<cols.length-1)b=i+2;
   c=a;d=b;
   if(o.part===1&&o.last)b=d=i;
   if(o.part===2&&o.first)a=c=i;
   if(o.part===0&&o.last){d=start[3]+1;alt=1}
   if(o.part===3&&o.first){c=start[1]-2;alt=1}
   data.set([o.part,o.c,a,b],i*4);data.set([c,d,alt,0],(w+i)*4);
 });
 lines.forEach((z,j)=>data[(w*2+j)*4]=z);
 const tex=new T.DataTexture(data,w,3,T.RGBAFormat,T.FloatType);tex.needsUpdate=true;
 return {w:cols.length,start,tex};
}
// Seconds the water needs along the surface from d = -11 on, at the speed
// of hdFlow. One column for the open shoulder, one for the hollow bowl.
function streamClock(){
 const n=512,step=25/(n-1),data=new Float32Array(n*4),tex=new T.DataTexture(data,n,1,T.RGBAFormat,T.FloatType);
 const ramp=(a,b,x)=>{const f=min(1,max(0,(x-a)/(b-a)));return f*f*(3-2*f)};
 const speed=d=>(1.2+6.3*ramp(-11,-3,d))*(1-.55*ramp(1,4.4,d))*(1-.6*ramp(4.6,8,d));
 let old='';
 return {tex,fit(L,H){
   const key=L+'/'+H;if(key===old)return;old=key;
   for(const k of [0,1])for(let i=1,t=0;i<n;i++){
     for(let j=0;j<8;j++){const a=-11+(i-1+j/8)*step,b=a+step/8;t+=hypot(b-a,(surfFace(b,k)-surfFace(a,k))*H/L)*L/speed(a)}
     data[i*4+k]=t;
   }
   tex.needsUpdate=true;
 }};
}

export function makeOcean(env,group){
 const {renderer,u}=env,{w:W,start,tex:columns}=layout(),clock=streamClock();
 // ---- The grid
 const shape=new T.WebGLMultipleRenderTargets(W,rows,4,{type:T.HalfFloatType,format:T.RGBAFormat,depthBuffer:false,
   minFilter:T.NearestFilter,magFilter:T.NearestFilter});
 if(renderer.extensions.has('EXT_color_buffer_float'))shape.texture[0].type=T.FloatType;
 const span={value:new T.Vector4(-300,300,0,12)};
 const build=pass(shapeShader,{...u,columns:{value:columns},clock:{value:clock.tex},span},{glslVersion:T.GLSL3});
 // ---- Small waves
 const waves=tiles.map((n,i)=>{
   const list=spectrum(lap/n,[2.7,.75,.15][i],[27,5,1.1][i],[.060,.095,.140][i],[11,97,331][i]);
   const at=list.map(a=>new T.Vector4(a.a,a.b,0,a.amp));
   const t=target(256,256,{wrapS:T.RepeatWrapping,wrapT:T.RepeatWrapping,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter,anisotropy:4});
   return {list,at,t,p:pass(waveShader,{w:{value:at}})};
 });
 // ---- Foam
 const lace=target(1024,1024,{type:T.UnsignedByteType,wrapS:T.RepeatWrapping,wrapT:T.RepeatWrapping,generateMipmaps:true,
   minFilter:T.LinearMipmapLinearFilter,anisotropy:6});
 pass(laceShader,u).draw(renderer,lace);
 const own={motion:{value:new T.Vector3()},joint:{value:new T.Vector4(start[1]-2,start[1],start[1]+1,start[3]+1)},columns:{value:columns},lace:{value:lace.texture},
   waveA:{value:waves[0].t.texture},waveB:{value:waves[1].t.texture},waveC:{value:waves[2].t.texture}};
 shape.texture.forEach((t,i)=>own['shape'+i]={value:t});
 const uniforms={...u,...own};
 const position=new Float32Array(W*rows*3);
 for(let j=0,k=0;j<rows;j++)for(let i=0;i<W;i++){position[k++]=i;position[k++]=j;position[k++]=0}
 const vertices=new T.BufferAttribute(position,3);
 const make=(name,from,to,skip,defines,extra)=>{
   const idx=new Uint32Array((to-from-skip.length)*(rows-1)*6);let k=0;
   for(let j=1;j<rows;j++)for(let i=from+1;i<=to;i++){
     if(skip.includes(i))continue;
     const a=i+j*W;idx[k++]=a-W-1;idx[k++]=a-W;idx[k++]=a-1;idx[k++]=a-W;idx[k++]=a;idx[k++]=a-1;
   }
   const g=new T.BufferGeometry();g.setAttribute('position',vertices);g.setIndex(new T.BufferAttribute(idx.subarray(0,k),1));
   const m=new T.Mesh(g,new T.ShaderMaterial({uniforms,defines,vertexShader:vertex,fragmentShader:fragment,side:T.DoubleSide,...extra}));
   m.name=name;m.frustumCulled=false;m.material.userData.hd=true;group.add(m);
   // Draw only the rows that the camera can see.
   const line=k/(rows-1);
   m.onBeforeRender=(_,__,camera)=>{const [a,b]=visible(camera);g.setDrawRange(a*line,(b-a)*line)};
   return m;
 };
 // The corners of the view, on the way to the far plane, bound the rows.
 const seen=[0,rows-1],corner=new T.Vector3();let eye=null,stamp=-1;
 const visible=camera=>{
   if(camera===eye&&stamp===renderer.info.render.frame)return seen;
   eye=camera;stamp=renderer.info.render.frame;
   let lo=camera.matrixWorld.elements[14],hi=lo;
   for(let i=0;i<4;i++){corner.set(i&1?1:-1,i&2?1:-1,1).unproject(camera);lo=min(lo,corner.z);hi=max(hi,corner.z)}
   let a=0,b=rows-1;while(a<rows-2&&lines[a+1]>hi+6)a++;while(b>a+1&&lines[b-1]<lo-6)b--;
   seen[0]=a;seen[1]=b;return seen;
 };
 // Front parts first, so that what they hide is never shaded.
 const lip=make('HD wave lip',start[1],start[3]-1,[start[2]],{LIP:1},{side:T.FrontSide,alphaToCoverage:true});
 const face=make('HD wave face',start[0],start[1]-1,[],{});
 const back=make('HD wave back',start[3],W-1,[start[4]],{});
 make('HD open water',0,start[0]-1,[],{});
 return {update(f){
   const {r}=f,sea=r.offshore;
   own.motion.value.set(((r.d%lap)+lap)%lap,f.review?0:min(.5,r.speed*cos(r.heading||0)/2200),+!!(f.fp||f.deathPOV));
   face.visible=back.visible=!sea;lip.visible=!sea&&r.coast.height>.1;
   if(!sea)clock.fit(r.coast.lateral,Math.round(8*r.coast.height*r.coast.bands[28])/8);
   if(sea)span.value.set(r.x-6000,r.x+6000,r.x,16);
   else span.value.set(r.coast.left-1500,0,r.x,12);
   for(const {list,at,p,t} of waves){
     for(let i=0;i<list.length;i++)at[i].z=(list[i].phase+list[i].rate*r.t)%(2*PI);
     p.draw(renderer,t);
   }
   build.draw(renderer,shape);
 }};
}
