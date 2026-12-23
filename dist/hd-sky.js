// The sky: a clear gradient with a halo, cumulus marched through real
// density fields, cirrus, and the ambient light all of it casts.
//
// The clouds are lit once and baked into a panorama. A small version is
// complete before the first frame. The sharp one follows tile by tile.
import * as T from './three.module.js';
import {hdUniforms,hdLib,flatVertex,target} from './hd-common.js';

const {sin,cos,abs,min,max,sqrt,floor,ceil,hypot,asin,PI}=Math;

// Draws into part of a target, or into one layer of a volume.
function quad(renderer,fragmentShader,uniforms,extra={}){
 const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(new Float32Array([-1,-1,0,3,-1,0,-1,3,0]),3));
 const mesh=new T.Mesh(g,new T.ShaderMaterial({vertexShader:flatVertex,fragmentShader,uniforms,depthTest:false,depthWrite:false,...extra}));
 const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,0,1);mesh.frustumCulled=false;scene.add(mesh);
 return {uniforms,draw(t,rect,layer=0){
   const old=renderer.getRenderTarget(),auto=renderer.autoClear;
   t.scissorTest=!!rect;if(rect)t.scissor.set(...rect);
   renderer.autoClear=false;renderer.setRenderTarget(t,layer);renderer.render(scene,camera);
   renderer.setRenderTarget(old);renderer.autoClear=auto;t.scissorTest=false;
 }};
}

// Tiling volume noise. r and g hold one paraboloid per cell, so a level
// set of them is a heap of balls: the lobes of a cauliflower. b and a are
// gradient noise that bends and frays them.
const voxels=128;
function bakeVolume(renderer){
 const t=new T.WebGL3DRenderTarget(voxels,voxels,voxels,{depthBuffer:false}),x=t.texture;
 x.minFilter=x.magFilter=T.LinearFilter;x.wrapS=x.wrapT=x.wrapR=T.RepeatWrapping;
 const q=quad(renderer,`varying vec2 vUv;uniform float z;
   vec3 h3(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
   float cells(vec3 p,float n){
     p*=n;vec3 i=floor(p),f=p-i;float a=2.;
     for(int z=-1;z<=1;z++)for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
       vec3 g=vec3(x,y,z),o=g+.1+.8*h3(mod(i+g,n)+n*3.7)-f;a=min(a,dot(o,o));
     }
     return 1.-min(a,1.);
   }
   float grad(vec3 p,float n,float s){
     p*=n;vec3 i=floor(p),f=p-i,u=f*f*f*(f*(f*6.-15.)+10.);float r=0.;
     for(int k=0;k<8;k++){
       vec3 g=vec3(k&1,(k>>1)&1,k>>2),w=mix(1.-u,u,g);
       r+=w.x*w.y*w.z*dot(h3(mod(i+g,n)+s)*2.-1.,f-g);
     }
     return r;
   }
   void main(){
     vec3 p=vec3(vUv,z);
     float b=grad(p,4.,11.)+.5*grad(p,8.,23.)+.25*grad(p,16.,37.),a=grad(p,6.,51.)+.5*grad(p,13.,67.)+.3*grad(p,27.,83.);
     gl_FragColor=vec4(cells(p,5.),cells(p,12.),.5+.62*b,.5+.62*a);
   }`,{z:{value:0}});
 for(let k=0;k<voxels;k++){q.uniforms.z.value=(k+.5)/voxels;q.draw(t,null,k)}
 return x;
}

// One cloud is a heap of overlapping balls with a flat floor. x runs along
// the horizon, y is altitude and z the distance from the eye, all in km.
const maxPuffs=160;      // uniforms are scarce on phones, 224 in the worst case
const rng=seed=>()=>{seed=seed+0x6d2b79f5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
// Plumes rise from a common floor. Each is a column of bubbles that shrink
// and drift with the wind, with smaller bubbles budding from their sides.
// w, h, deep: size. n: plumes. peak: where the tallest stands, -1 to 1.
// steep: 1 a broad mound, higher a spire. rough: how uneven the plumes are.
// spread: the plumes cover an area, so that the floor shows from below.
function heap({w,h,deep=w*.42,n=5,lean=.15,peak=0,steep=1.2,rough=.45,buds=2,spread=0,seed=1}){
 const r=rng(seed*7919),out=[],gap=spread?sqrt(w*deep/n):w/n;
 const put=(x,y,z,q)=>{if(out.length<maxPuffs)out.push([x,y,z,q])};
 const plume=(x,z,t,share)=>{
   const top=h*max(.1,Math.pow(1-Math.pow(min(1,t),1.7),steep)*share);
   let q=gap*(.6+.35*r())*(spread||1);if(!spread)q=min(max(top*.5,gap*.55),q);
   let y=spread?min(q*.2,top*.5):min(q*.35,top-q);
   for(let k=0;k<8;k++){
     const wz=z+(r()-.5)*q*.6;put(x,y,wz,q);
     for(let j=0;j<buds;j++){
       // buds point outward and up, like the lobes of a cauliflower
       const a=r()*2*PI,e=r()*1.25-.1,l=q*(.76+.22*r()),b=q*(.28+.24*r());
       if(y+sin(e)*l+b<top*1.03&&y+sin(e)*l>0)put(x+cos(a)*cos(e)*l,y+sin(e)*l,wz+sin(a)*cos(e)*l,b);
     }
     if(y+q*1.06>=top)break;
     const next=max(q*(.60+.28*r()),h*.06),rise=min(q*.55+next*.45,max(.04*h,top-next-y));
     y+=rise;x+=lean*rise+(r()-.5)*q*.55;q=next;
   }
 };
 for(let i=0;i<n;i++){
   const j=r()-.5,k=r()-.5,share=1-rough*r();
   if(spread){const a=i*2.4+j,q=sqrt((i+.5)/n)*(1+.5*k);plume(cos(a)*q*w*.5,sin(a)*q*deep*.5,hypot(cos(a)*q-peak,sin(a)*q),share)}
   else{const u=(i+.5)/n*2-1+j*.7/n;plume(u*w*.5,k*deep,abs(u-peak)/(u<peak?1+peak:1-peak),share)}
 }
 return out;
}

// The fair-weather sky of the coast. Angles in degrees: az 0 is ahead and
// + to starboard, el is the height of the floor, wide and tall the size as
// seen. Every floor lies at the same altitude, so el also sets the distance.
// The sun stands at az 32, el 19.
const D=PI/180,floorHeight=1.05;
const coastClouds=[
 // to port and ahead, the big bank over the cliffs
 {az:-32,el:7.6,wide:29,tall:11.6,n:9,peak:.2,seed:13,lobe:2.6},
 {az:-61,el:6.0,wide:26,tall:14,n:7,peak:-.2,seed:12,lobe:2.8},
 {az:-46,el:3.6,wide:26,tall:8.5,n:9,peak:.2,seed:17,lobe:2.0},
 {az:-13.5,el:12.6,wide:6,tall:1.3,n:4,seed:46,lobe:.8,squash:2.2,fray:.6},
 // puffs strung along the horizon ahead
 {az:-10,el:6.0,wide:8,tall:4.9,n:5,peak:-.2,seed:27,lobe:1.25,steep:1.4},
 {az:-1.5,el:6.6,wide:7,tall:3.7,n:5,peak:-.2,seed:24,lobe:1.15,steep:1.4},
 {az:7,el:5.4,wide:7.2,tall:4.0,n:5,peak:-.2,seed:29,lobe:1.1,steep:1.4},
 {az:15.5,el:4.5,wide:7.4,tall:3.2,n:5,peak:-.2,seed:26,lobe:1.0,steep:1.4},
 {az:-20,el:2.6,wide:18,tall:4.8,n:7,peak:.3,seed:41,lobe:1.05},
 {az:0,el:2.0,wide:20,tall:3.1,n:8,peak:-.5,seed:42,lobe:.8},
 {az:17,el:1.5,wide:18,tall:2.2,n:8,peak:-.2,seed:43,lobe:.65},
 {az:-5.4,el:4.6,wide:4.2,tall:.8,n:4,seed:44,lobe:.4,fray:.5,squash:2},
 {az:3.2,el:4.4,wide:3.4,tall:.7,n:3,seed:45,lobe:.35,fray:.5,squash:2},
 // a stray above them
 {az:-19,el:23.5,wide:6.5,tall:2.6,n:5,seed:51,lobe:1.2,fray:1,squash:1.5},
 // starboard, past the sun
 {az:47,el:2.4,wide:12,tall:3.1,n:6,seed:61,lobe:.95,steep:1.3},
 {az:63,el:2.4,wide:20,tall:7,n:7,peak:.3,seed:22,lobe:1.35},
 {az:78,el:1.7,wide:20,tall:5.5,n:7,peak:-.3,seed:64,lobe:1.1},
 {az:92,el:4.4,wide:21,tall:8.4,n:6,peak:-.3,seed:20,lobe:1.9},
 // astern: a large stray seen from below, and towers on the horizon under it
 {az:143,el:21,wide:40,tall:14,n:17,peak:-.3,rough:.8,deep:2.2,spread:.95,buds:1,squash:1.6,seed:66,lobe:3.4},
 {az:122,el:12.5,wide:19,tall:4,n:9,peak:-.2,rough:.6,deep:1.3,spread:1.05,buds:1,squash:2,seed:70,lobe:1.6},
 {az:110,el:1.7,wide:26,tall:8.5,n:7,peak:.4,seed:81,lobe:1.5},
 {az:128,el:1.5,wide:20,tall:6.5,n:6,peak:.3,seed:83,lobe:1.25},
 {az:145,el:1.5,wide:20,tall:12.5,n:6,peak:.1,seed:76,lobe:1.6},
 {az:161,el:1.4,wide:19,tall:6,n:7,peak:.4,seed:74,lobe:1.2},
 {az:172,el:1.5,wide:14,tall:9,n:5,peak:-.1,seed:79,lobe:1.3},
 {az:184,el:1.4,wide:18,tall:6.4,n:6,peak:-.4,seed:84,lobe:1.2},
 {az:197,el:1.5,wide:15,tall:4.2,n:6,peak:.2,seed:78,lobe:.95},
 {az:204,el:12.6,wide:8.5,tall:1.3,n:5,peak:.3,seed:92,lobe:.7,squash:2.6},
 {az:214,el:2.8,wide:19,tall:10,n:6,peak:.1,seed:82,lobe:1.7},
 {az:233,el:4.2,wide:24,tall:10,n:8,peak:.3,seed:21,lobe:2.0},
 // abeam to port, the giant behind the cliffs
 {az:262,el:7.4,wide:42,tall:21,n:10,peak:.15,rough:.35,seed:86,lobe:3.2},
 {az:285,el:30,wide:12,tall:3.6,n:6,seed:93,lobe:1.7,fray:.8,squash:1.6}
];

// High Seas: towers and torn shelves around a gap that the sun burns through.
const stormClouds=[
 // to port, the tower that drives the storm
 {az:-44,el:3.6,wide:50,tall:25,n:9,peak:.2,rough:.35,seed:105,lobe:3.0,base:.8},
 {az:-14,el:2.6,wide:26,tall:9,n:8,peak:-.5,seed:106,lobe:1.6,base:.8},
 // in the burning gap, low and dark against the light
 {az:12,el:1.6,wide:30,tall:4.2,n:9,peak:-.2,seed:107,lobe:.9,base:.8},
 {az:40,el:1.5,wide:28,tall:3.6,n:9,peak:.3,seed:108,lobe:.8,base:.8},
 {az:17,el:6.0,wide:20,tall:2.6,n:8,peak:-.4,seed:109,lobe:1.0,squash:2,fray:.6,base:.8},
 {az:45,el:7.6,wide:21,tall:3.4,n:8,peak:.5,seed:110,lobe:1.2,squash:1.8,fray:.6,base:.8},
 {az:30,el:4.0,wide:16,tall:1.6,n:7,seed:119,lobe:.7,squash:2,fray:.6,base:.8},
 // shelves over the gap, seen from below
 {az:-6,el:25,wide:62,tall:9,n:20,deep:2.2,spread:1,buds:1,rough:.7,squash:2,seed:111,lobe:3.6,fray:.35,base:.8},
 {az:62,el:27,wide:46,tall:9,n:16,deep:2.0,spread:1,buds:1,rough:.7,squash:2,seed:112,lobe:3.6,fray:.35,base:.8},
 // starboard and astern
 {az:78,el:3.2,wide:38,tall:22,n:8,peak:-.1,rough:.4,seed:113,lobe:2.7,base:.8},
 {az:118,el:2.8,wide:40,tall:14,n:8,peak:.2,seed:114,lobe:2.2,base:.8},
 {az:158,el:3.4,wide:48,tall:27,n:9,peak:-.1,rough:.35,seed:115,lobe:2.8,base:.8},
 {az:205,el:2.8,wide:44,tall:16,n:9,peak:.3,seed:116,lobe:2.2,base:.8},
 {az:250,el:3.2,wide:50,tall:21,n:9,peak:-.2,rough:.4,seed:117,lobe:2.7,base:.8},
 {az:175,el:27,wide:70,tall:8,n:18,deep:2.0,spread:1,buds:1,rough:.7,squash:2,seed:118,lobe:3.6,fray:.35,base:.8}
];

// A cloud is first sampled into a small volume, kept as an atlas of slices:
// r distance to the smooth union of its balls, g and b kilometres of cloud
// toward the sun and toward the zenith, a how far the surface faces up.
const NX=96,NY=48,NZ=64,AX=8,AY=8;
const slices=`
 #define GRID vec3(${NX}.,${NY}.,${NZ}.)
 #define TILES vec2(${AX}.,${AY}.)
 varying vec2 vUv;
 uniform vec3 lo,hi;        // bounds in km
 uniform vec4 form;         // azimuth, altitude of the floor, lobe size, texel in radians
 uniform sampler2D atlas;
 vec3 voxel(){
   vec2 g=vUv*TILES,c=floor(g);
   return mix(lo,hi,vec3(((g-c)*GRID.xy-.5)/(GRID.xy-1.),(c.x+c.y*TILES.x)/(GRID.z-1.)));
 }
 vec4 vol(vec3 p){
   vec3 q=clamp((p-lo)/(hi-lo),0.,1.)*(GRID-1.);
   float z=min(floor(q.z),GRID.z-2.);vec2 s=1./(GRID.xy*TILES);
   vec4 o=vec4(mod(z,TILES.x),floor(z/TILES.x),mod(z+1.,TILES.x),floor((z+1.)/TILES.x))*GRID.xyxy+q.xyxy+.5;
   return mix(textureLod(atlas,o.xy*s,0.),textureLod(atlas,o.zw*s,0.),q.z-z);
 }
`;
// Explicit level, because these lookups sit inside loops and branches.
const grain='precision highp sampler3D;uniform sampler3D vox;vec4 grain(vec3 p){return textureLod(vox,p,0.);}';
const shape=slices+`
 uniform vec4 puff[${maxPuffs}];uniform int count;uniform float seed,squash;
 ${grain}
 float meet(float a,float b,float r){float e=max(r-abs(a-b),0.);return max(a,b)+e*e/r*.25;}
 void main(){
   // Bend the balls out of shape before they are joined.
   vec3 at=voxel(),n=vec3(0.),q0=at/(form.z*21.)+seed*vec3(.31,.17,.23);float s=0.,k=6./form.z;
   vec3 p=at+(vec3(grain(q0).b,grain(q0.zxy+.4).b,grain(q0.yzx+.7).b)-.5)*form.z*vec3(2.8,1.3,2.8);
   p.y=form.y+(p.y-form.y)*squash;
   for(int i=0;i<count;i++){
     vec3 q=p-puff[i].xyz;float l=length(q),w=exp2(clamp((puff[i].w-l)*k,-60.,60.));
     s+=w;n+=q*(w/max(l,1e-4));
   }
   n/=max(s,1e-20);
   float d=-log2(max(s,1e-20))/(k*squash),f=form.y-at.y,r=form.z*.34;
   if(f>d-r)n=mix(n,vec3(0.,-1.,0.),smoothstep(-r,r,f-d));
   // Close the cloud before it meets a wall of the volume.
   vec3 m=min(at-lo,hi-at);
   d=meet(d,form.z*.62-min(min(m.x,m.z),hi.y-at.y),form.z);
   gl_FragColor=vec4(meet(d,f,r),0.,0.,n.y);
 }`;
const light=slices+`
 uniform vec3 sun;
 float through(vec3 p,vec3 dir,float dt,float grow){
   float sum=0.,t=0.;
   for(int i=0;i<18;i++){
     vec3 q=p+dir*(t+dt*.5);if(any(lessThan(q,lo))||any(greaterThan(q,hi)))break;
     sum+=clamp(.5-vol(q).r/dt,0.,1.)*dt;t+=dt;dt*=grow;
   }
   return sum;
 }
 void main(){
   vec3 p=voxel();vec4 v=vol(p);
   gl_FragColor=vec4(v.r,through(p,sun,form.z*.16,1.13),through(p,vec3(0.,1.,0.),form.z*.2,1.13),v.a);
 }`;

const march=hdUniforms+hdLib+`
${grain}
 uniform vec2 rows;         // height of the ray in the first and last row of the image
 uniform vec3 sun;
 uniform vec3 look;         // seed, thickness of the skin, how far the wind has torn it
 uniform vec3 under,over;   // light from the sea and from the open sky
 uniform float murk;        // density of the air
 uniform float gate;        // 1 when the sun only comes through holes in a ceiling
`+slices+`
 // Lobes on lobes. v is the volume at p and px the size of a texel there,
 // finer detail is left out. The result differs from the smooth distance
 // by less than reach(). skin is the depth over which the edge fills in. It
 // widens low down and wherever the cloud is drying out.
 float reach(){return form.z*.52;}
 float lobes(vec3 p,vec4 v,float px,int n,out float skin){
   float z=form.z,up=smoothstep(form.y,form.y+z*1.4,p.y);
   vec3 q=p+look.x*vec3(3.1,1.7,2.3);
   vec4 w=grain(q/(z*13.)+.37),a=grain(q/(z*5.)+(w.bab-.5)*.05);
   float amp=z*mix(.16+.24*gate,mix(.42,.60,up),smoothstep(-.95,-.35,v.a))*(.55+.8*w.a),s=v.r+(w.b-.5)*z*.42-amp*((a.r-.66)+(a.g-.66)*.5);
   float torn=look.z+.45*smoothstep(.48,.72,w.a)*(1.-smoothstep(.35,.62,w.b))+.2*(1.-up);
   skin=look.y*(1.+4.*torn);
   if(n>1){
     vec4 b=grain((q.yzx+(a.bab-.5)*z*.10)/(z*.87)+.13);
     s-=amp*(.24*(b.r-.66)*smoothstep(.6,1.6,z*.174/px)+.11*(b.g-.66)*smoothstep(.6,1.6,z*.072/px));
     // drying edges trail off in shreds along the wind
     if(torn>.01)s+=look.y*torn*(6.*(grain(q.yzx*vec3(1.4,1.6,.8)/max(z*.9,px*70.)+.2).a-.36)+3.*(b.a-.5)*smoothstep(1.,2.,z*.032/px));
     if(n>2){float e=smoothstep(.7,1.6,z*.03/px);if(e>0.)s-=amp*.05*e*(grain(q.zxy/(z*.15)+.7).r-.66);}
   }
   return s;
 }
 // Sunlight that finds a hole in the ceiling 3 km up.
 float beam(vec3 p){
   if(gate<.5)return 1.;
   vec3 q=p+sun*((3.-p.y)/sun.y);float c=cos(form.x),s=sin(form.x);
   vec2 g=vec2(c*q.x+s*q.z,s*q.x-c*q.z);
   return .10+.90*smoothstep(.47,.60,textureLod(uNoise,g*.031+vec2(.40,.13),0.).r);
 }
 // Kilometres of cloud toward the sun: detail nearby, the volume beyond.
 float shade(vec3 p,float px){
   float sum=0.,t=0.,dt=max(form.z*.05,px*1.2),k;
   for(int j=0;j<3;j++){
     vec3 q=p+sun*(t+dt*.5);float s=lobes(q,vol(q),px,j<2?2:1,k);
     sum+=clamp(.5-s/max(dt,k),0.,1.)*dt;t+=dt;dt*=1.9;
   }
   // Interpolation smears the depth past the surface by part of a voxel,
   // which would draw contour lines on faces in full sun.
   return sum+max(0.,vol(p+sun*t).g-.32*dot(abs(sun),(hi-lo)/(GRID-1.)));
 }
 float hg(float m,float g){return (1.-g*g)/(12.566*pow(1.+g*g-2.*g*m,1.5));}
 void main(){
   float az=(vUv.x-.5)*6.2831853-form.x;az-=6.2831853*floor(az/6.2831853+.5);
   float y=mix(rows.x,rows.y,vUv.y),c=sqrt(max(0.,1.-y*y));
   vec3 dir=vec3(sin(az)*c,y,cos(az)*c),world=vec3(sin(az+form.x)*c,y,-cos(az+form.x)*c);
   vec3 inv=1./(dir+vec3(1e-6)),a=lo*inv,b=hi*inv,t0=min(a,b),t1=max(a,b);
   float t=max(max(t0.x,t0.y),max(t0.z,.05)),end=min(t1.x,min(t1.y,t1.z));
   if(t>=end)discard;
   float mu=dot(dir,sun),clear=1.,depth=0.,sigma=95.;
   vec3 sum=vec3(0.);
   t+=hdHash(gl_FragCoord.xy)*t*form.w;
   for(int i=0;i<90;i++){
     if(t>end||clear<.012)break;
     float px=t*form.w,least=max(px,form.z*.018);
     vec3 p=dir*t;
     vec4 v=vol(p);
     // The bent field can change faster than distance, so hold back a little.
     if(v.r>reach()){t+=max((v.r-reach()*.9)*.62,least);continue;}
     float skin,s=lobes(p,v,px,3,skin);
     if(s>0.){t+=max(s*.65,least);continue;}
     float dt=max(least,.5/sigma)*(1.+2.*(1.-clear)),tau=sigma*clamp(-s/skin,0.,1.)*dt,od=v.g*sigma,deep=smoothstep(16.,28.,od);
     if(deep<1.)od=mix(shade(p,px)*sigma,od,deep);   // detail no longer shows that far inside
     // Sunlight in three orders of scattering. Each later one is weaker,
     // less directed and reaches deeper.
     float cav=smoothstep(-.55,.75,v.r/(form.z*.42)),direct=.38*exp(-od)+.34*exp(-od*.22)+.28*exp(-od*.045);
     float ahead=.30*hg(mu,.84)*exp(-od*.8)+.34*hg(mu,.55)*exp(-od*.16);
     vec3 lit=uSunE*vec3(1.,1.01,1.05)*((direct*mix(.30,.44,cav)+ahead*.55)*beam(p));
     // Skylight, by the way the surface faces and how deep it sits between lobes.
     vec3 fill=mix(under,over,v.a*.5+.5)*mix(.5,1.1,cav);
     lit+=fill*(.72+.4*exp(-v.b*2.2));
     float q=clear*(1.-exp(-tau));
     sum+=q*lit;depth+=q*t;clear*=exp(-tau);t+=dt;
   }
   float cover=1.-clear;if(cover<.004)discard;
   depth/=cover;
   // Air between the eye and the cloud. The haze is densest near the sea.
   float hy=max(dir.y*depth,.001)/.6;
   vec3 air=exp(-depth*murk*(vec3(.084,.090,.103)*(1.-exp(-hy))/hy+vec3(.0015,.0035,.0085)));
   sum=sum*air+hdSky(world)*(1.-air)*cover;
   gl_FragColor=vec4(sum,cover);
 }`;

// Thin or far cloud, treated as a sheet that scatters sunlight once. Each
// sheet is drawn first and also clears what the image is painted on.
const sheet=hdUniforms+hdLib+`
 varying vec2 vUv;uniform vec2 rows;
 float tex(vec2 p){return texture2D(uNoise,p).r;}
 vec3 ray;float az,mu,h;
 // Where the ray meets a shell H above a round earth, in units of 10 km.
 vec2 shell(float H){float R=637.1;return ray.xz*(sqrt(R*R*h*h+2.*R*H+H*H)-R*h);}
 void aim(){
   az=(vUv.x-.5)*6.2831853;float y=mix(rows.x,rows.y,vUv.y),c=sqrt(max(0.,1.-y*y));
   ray=vec3(sin(az)*c,y,-cos(az)*c);mu=dot(ray,uSun);h=max(y,0.);
 }
`;
// Ice cloud at 9 km, combed out by the wind, and a few loose shreds.
const shreds=[[196,17,14,4],[207,24.5,15,5],[188,11.5,11,2.6],[217,19,16,3],[173,13.5,10,2.4],[-76,25,14,4],[-9,17,13,3],[99,17,14,4],[116,26,14,5],[2,25,12,3]];
const cirrus=sheet+`
 uniform vec4 wisps[${shreds.length}];     // azimuth, elevation, width and height
 float comb(vec2 p,vec2 k,vec2 ex,vec2 ey){return textureGrad(uNoise,p*k,ex*k,ey*k).r;}
 void main(){
   aim();
   vec2 p=shell(.9);p=vec2(-.574*p.x-.819*p.y,.819*p.x-.574*p.y);      // along and across the wind
   p.y+=(tex(p*.05+.4)-.5)*1.1+(tex(p*vec2(.11,.17)+.8)-.5)*.35;
   float patches=tex(p*vec2(.055,.13)+vec2(.13,.62)),bands=tex(p*vec2(.06,.6)+.6),hair=tex(p*vec2(.13,2.7)+.3);
   float near=smoothstep(.70,.96,mu);
   float tau=smoothstep(.50,.80,patches+.12*near+.35*(bands-.5))*(.62+.38*smoothstep(.34,.74,hair+.4*(bands-.5)))*(.055+.085*near)*smoothstep(.03,.18,h);
   vec2 e=vec2(az,asin(ray.y)),ex=dFdx(e),ey=dFdy(e);
   for(int i=0;i<${shreds.length};i++){
     vec4 w=wisps[i];vec2 q=e-w.xy;q.x-=6.2831853*floor(q.x/6.2831853+.5);
     float m=1.-dot(q/w.zw,q/w.zw);
     if(m>0.){
       q.y+=(comb(q+w.yx/1.3,vec2(1.3),ex,ey)-.5)*.05;
       float t=comb(q+w.xy,vec2(1.3,5.),ex,ey)*.6+comb(q+w.yx,vec2(3.1,17.),ex,ey)*.4,edge=mix(.80,.40,sqrt(m));
       tau+=.34*smoothstep(edge,edge+.30,t);
     }
   }
   float g=1.6084-1.56*mu;g=1./(g*sqrt(g));
   vec3 lit=uSunE*vec3(1.,1.,1.02)*(.054+.026*g)+vec3(.13,.145,.19);
   float o=1.-exp(-tau);
   gl_FragColor=vec4(lit*o,o);
 }`;
// The storm: a torn ceiling at 3 km that lies open around the sun, streaks
// that catch fire in the gap, and curtains of rain.
const ceiling=sheet+`
 void main(){
   aim();
   vec2 p=shell(.3);p=vec2(-.574*p.x-.819*p.y,.819*p.x-.574*p.y);
   vec2 q=p+(vec2(tex(p*.52+.4),tex(p*.52+.83))-.5)*.34;
   float big=tex(q*vec2(.27,.36)+.27),rolls=tex(q*vec2(.8,1.3)+.61),fine=tex(q*vec2(2.6,3.4)+.15);
   float n=.55*big+.30*rolls+.15*fine,open=smoothstep(.70,.97,mu+.30*(big-.5));
   float tau=7.*smoothstep(.30,.62,n+.26-.62*open)*smoothstep(.0,.13,h-.10*open);
   float relief=smoothstep(.34,.68,.45*rolls+.35*fine+.2*big),m=max(mu,0.);
   vec3 c=mix(vec3(.026,.033,.054),vec3(.098,.106,.148),relief)*(1.+1.2*m*m);
   float g=1.36-1.2*mu;g=1./(g*sqrt(g));
   c+=uSunE*(.010+.026*g)*exp(-tau*.55);
   float o=1.-exp(-tau);
   // streaks below it: thin edges burn, thick cores stay dark
   vec2 b=shell(.22);b=vec2(-.574*b.x-.819*b.y,.819*b.x-.574*b.y);b.y+=(tex(b*.31+.2)-.5)*.5;
   float t=3.2*smoothstep(.47,.74,.6*tex(b*vec2(.19,.95)+.5)+.4*tex(b*vec2(.8,3.9)+.7)+.10*m)*smoothstep(.05,.16,h)*smoothstep(.1,.6,m);
   vec3 fire=vec3(.052,.050,.070)+uSunE*(.016+.022*g)*exp(-t*1.5);
   float k=exp(-t);c=c*o*k+fire*(1.-k);o=1.-(1.-o)*k;
   // rain, leaning with the wind
   float sweep=az*3.1+h*2.4,shaft=smoothstep(.52,.74,tex(vec2(az*.19+.07,.31)))*(1.-smoothstep(.6,.98,mu));
   float rain=(1.-exp(-1.7*shaft*(.55+.9*(tex(vec2(sweep,h*.35))-.5))))*(1.-smoothstep(.04,.30,h));
   vec3 wet=hdSky(ray)*.55+vec3(.012,.016,.024);
   gl_FragColor=vec4(mix(c,wet,rain),1.-(1.-o)*(1.-rain));
 }`;

const compose=hdUniforms+hdLib+`
 varying vec2 vUv;uniform sampler2D clouds;uniform vec2 rows,tap;
 void main(){
   float a=(vUv.x-.5)*6.2831853,y=vUv.y*1.03-.03,c=sqrt(max(0.,1.-y*y));
   vec4 q=vec4(0.);
   for(int i=0;i<4;i++)q+=.25*textureLod(clouds,vec2(vUv.x,(y-rows.x)/(rows.y-rows.x))+(vec2(i&1,i>>1)-.5)*tap,0.);
   gl_FragColor=vec4(hdSky(vec3(sin(a)*c,y,-cos(a)*c))*(1.-q.a)+q.rgb,1.);
 }`;

const dome=hdUniforms+hdLib+`
 varying vec3 ray;
 uniform sampler2D soft,sharp;uniform float fine,drift,under;uniform vec2 rows;
 void main(){
   vec3 d=normalize(ray);
   vec2 uv=hdPanoUV(d);uv.x+=drift;
   float k=fine*(1.-smoothstep(rows.y-.07,rows.y,d.y));
   vec4 q=k<1.?textureLod(soft,uv,0.):vec4(0.);
   if(k>0.){vec2 w=vec2(uv.x,(d.y-rows.x)/(rows.y-rows.x)),e=.5/vec2(textureSize(sharp,0));q=mix(q,.25*(textureLod(sharp,w+e,0.)+textureLod(sharp,w-e,0.)+textureLod(sharp,w+vec2(e.x,-e.y),0.)+textureLod(sharp,w+vec2(-e.x,e.y),0.)),k);}
   float mu=dot(d,uSun);
   vec3 c=hdSky(d)+uSunE*vec3(.19,.20,.21)*(90.*smoothstep(.999955,.999985,mu)+3.5*pow(max(mu,0.),2600.));
   c=c*(1.-q.a)+q.rgb;
   // Only water lies below the horizon. The sea hides it, but through the hole
   // in the lip the lens looks past the surface and into the wave.
   vec3 deep=mix(vec3(.002,.017,.028),vec3(.010,.105,.125),smoothstep(-.8,.8,d.y));
   c=mix(deep,c,smoothstep(-.022,-.010,d.y));
   if(under>0.){
     // Below the surface: the sky shrinks into Snell's window, 49 degrees
     // around the zenith, and ripples bend its rim. Outside it the surface
     // mirrors the deep.
     vec2 q=d.xz/max(abs(d.y),.2),w=vec2(textureLod(uNoise,q*.21+uTime*vec2(.031,.012),1.).r,textureLod(uNoise,q.yx*.24-uTime*vec2(.017,.029),1.).r)-.5;
     q=d.xz*1.333+w*.34;
     float s=length(q),window=d.y>0.?1.-smoothstep(.90,1.03,s):0.;
     vec3 up=vec3(q,sqrt(max(0.,1.-s*s))).xzy;
     float beam=max(dot(d,normalize(vec3(uSun.xz/1.333,.70).xzy)),0.);
     deep+=uSunE*vec3(.004,.030,.030)*pow(beam,7.);
     c=mix(c,mix(deep,hdEnvMap(up,4.)*vec3(.16,.52,.56),window),under);
   }
   gl_FragColor=vec4(c,1.);
 }`;

// Real spherical harmonics up to order 2, already convolved with the
// cosine lobe. hdAmbient() evaluates them in the order written here.
function projectSH(sample,out){
 const n=32,m=16,sum=Array.from({length:9},()=>[0,0,0]);
 for(let j=0;j<m;j++)for(let i=0;i<n;i++){
   const y=-1+2*(j+.5)/m,a=2*Math.PI*(i+.5)/n,r=Math.sqrt(1-y*y),x=r*Math.sin(a),z=-r*Math.cos(a);
   const c=sample(x,y,z),w=4*Math.PI/(n*m);
   const b=[.282095,.488603*y,.488603*z,.488603*x,1.092548*x*y,1.092548*y*z,.315392*(3*z*z-1),1.092548*x*z,.546274*(x*x-y*y)];
   const k=[1,2/3,2/3,2/3,.25,.25,.25,.25,.25];
   const f=[.282095,.488603,.488603,.488603,1.092548,1.092548,.315392,1.092548,.546274];
   for(let q=0;q<9;q++)for(let v=0;v<3;v++)sum[q][v]+=c[v]*b[q]*k[q]*f[q]*w;
 }
 for(let q=0;q<9;q++)out[q].set(...sum[q]);
}

// Place a cloud in its own frame and find the texels it can touch. A
// squashed cloud is a normal heap seen in a space that is taller. The
// margins leave room for the bend and the lobes that the shaders add.
function place(o){
 const base=o.base??floorHeight,dist=base/Math.tan(o.el*D),far=hypot(base,dist),q=o.squash??1;
 const c={...o,base,dist,squash:q,lobe:o.lobe*D*far,w:2*far*Math.tan(o.wide*D/2),h:(dist*Math.tan((o.el+o.tall)*D)-base)*q};
 const wide=c.lobe*1.6,high=c.lobe*1.1,list=heap(c).map(([x,y,z,r])=>({x,y:base+y,z:dist+z,r}));
 for(const p of list){
   const r=p.r+wide,up=p.r/q+high,y=base+(p.y-base)/q,flat=hypot(p.x,p.z),l=hypot(flat,y),a=Math.atan2(p.x,p.z),e=asin(y/l),da=asin(min(1,r/flat)),de=asin(min(1,r/l));
   p.box=[a-da,a+da,max(e-de,Math.atan2(base-.12*c.lobe,flat+r)),min(e+de,Math.atan2(y+up,max(.05,flat-r)))];p.top=y+up;
 }
 const wrap=(k,f)=>list.reduce((m,p)=>f(m,p.box[k]),k%2?-9:9),edge=(k,s,f)=>list.reduce((m,p)=>f(m,p[k]+s*(p.r+wide)),-s*1e9);
 const lo=[edge('x',-1,min),base-.2*c.lobe,edge('z',-1,min)],hi=[edge('x',1,max),list.reduce((m,p)=>max(m,p.top),0),edge('z',1,max)];
 return {o:c,list,lo,hi,left:wrap(0,min)+o.az*D,right:wrap(1,max)+o.az*D,low:sin(wrap(2,min)),high:sin(wrap(3,max))};
}

// What sets the two skies apart. width: of the sharp image. sun: light that
// reaches the scene, if not the usual. haze and murk: density of the air for
// the scene and for the clouds. sea: light that comes back up from the water.
// under and over: skylight on a cloud from below and from above.
const moods=[
 {clouds:coastClouds,sheet:cirrus,width:8192,sun:null,haze:1,murk:1,sea:[.030,.070,.095],under:[.255,.243,.305],over:[.39,.42,.53]},
 {clouds:stormClouds,sheet:ceiling,width:6144,sun:[5.0,2.95,1.35],haze:1.6,murk:1.1,sea:[.014,.030,.042],under:[.052,.056,.084],over:[.085,.098,.145]}
];

export function makeSky(env,root){
 const {renderer,u}=env,own={...u,uPano:{value:null}},size=new T.Vector2(),fair=u.uSunE.value.clone();
 const {x:sunX,y:sunY,z:sunZ}=u.uSun.value,sunAt=Math.atan2(sunX,-sunZ),sunFlat=hypot(sunX,sunZ);
 const vox=bakeVolume(renderer),puffs=Array.from({length:maxPuffs},()=>new T.Vector4());
 const cells=()=>target(NX*AX,NY*AY),first=cells(),volume=cells(),rows={value:new T.Vector2()};
 const frame={lo:{value:new T.Vector3()},hi:{value:new T.Vector3()},form:{value:new T.Vector4()},sun:{value:new T.Vector3()}};
 const shaper=quad(renderer,shape,{...frame,vox:{value:vox},puff:{value:puffs},count:{value:0},seed:{value:0},squash:{value:1}});
 const lighter=quad(renderer,light,{...frame,atlas:{value:first.texture}});
 const cloud=quad(renderer,march,{...own,...frame,rows,vox:{value:vox},atlas:{value:volume.texture},look:{value:new T.Vector3()},under:{value:new T.Vector3()},over:{value:new T.Vector3()},murk:{value:1},gate:{value:0}},
   {transparent:true,blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor});
 const sheets=moods.map(m=>quad(renderer,m.sheet,{...own,rows,wisps:{value:shreds.map(([a,e,w,h])=>new T.Vector4(a*D,e*D,w*D/2,h*D/2))}}));
 const mix=quad(renderer,compose,{...own,rows,clouds:{value:null},tap:{value:new T.Vector2()}});
 // An image of the clouds alone, premultiplied. It covers the ray heights
 // from a to b.
 const image=(w,h,a,b)=>({t:target(w,h,{wrapS:T.RepeatWrapping}),w,h,a,b});
 // Fill the volume with one cloud and set up its march.
 function shapeUp({o,list,lo,hi},texel){
   list.forEach((p,i)=>puffs[i].set(p.x,p.y,p.z,p.r));shaper.uniforms.count.value=list.length;shaper.uniforms.seed.value=o.seed;shaper.uniforms.squash.value=o.squash;
   const a=sunAt-o.az*D;frame.sun.value.set(sin(a)*sunFlat,sunY,cos(a)*sunFlat);
   frame.lo.value.set(...lo);frame.hi.value.set(...hi);frame.form.value.set(o.az*D,o.base,o.lobe,texel);
   cloud.uniforms.look.value.set(o.seed,o.lobe*.07,o.fray??0);
   shaper.draw(first);lighter.draw(volume);
 }
 // Everything it takes to paint an image: strips of the sheet, then the
 // clouds from far to near, each a volume and the tiles it can touch.
 function jobs(clouds,{w,h,a,b},tile){
   const out=[],X=az=>(az/(2*PI)+.5)*w,Y=y=>(y-a)/(b-a)*h,strip=min(w,1024);
   for(let x=0;x<w;x+=strip)out.push({sheet:[x,0,strip,h]});
   for(const c of clouds){
     const az=c.o.az*D,x0=floor(X(c.left)),x1=min(ceil(X(c.right)),x0+w),y0=max(0,floor(Y(c.low))),y1=min(h,ceil(Y(c.high)));
     out.push({c,texel:2*PI/w});
     for(let x=x0;x<x1;x+=tile)for(let y=y0;y<y1;y+=tile){
       const n=min(tile,x1-x),m=min(tile,y1-y),at=((x%w)+w)%w;
       if(!c.list.some(({box:b})=>X(b[1]+az)>x&&X(b[0]+az)<x+n&&Y(sin(b[3]))>y&&Y(sin(b[2]))<y+m))continue;
       out.push({rect:[at,y,min(n,w-at),m]});if(at+n>w)out.push({rect:[0,y,at+n-w,m]});
     }
   }
   return out;
 }
 function run({t,a,b},{sheet,c,texel,rect}){
   rows.value.set(a,b);
   if(sheet)sheets[mood].draw(t,sheet);else if(rect)cloud.draw(t,rect);else shapeUp(c,texel);
   return sheet?35000:rect?rect[2]*rect[3]:25000;
 }
 // Lay an image over the clear sky, as far up as it reaches.
 const paint=(from,to,x=0,y=0)=>{
   rows.value.set(from.a,from.b);mix.uniforms.clouds.value=from.t.texture;mix.uniforms.tap.value.set(x,y);
   mix.draw(to,[0,0,to.width,floor((from.b+.03)/1.03*to.height+1e-6)]);
 };
 const small=target(64,32),raw=new Uint16Array(64*32*4),shrink=quad(renderer,'varying vec2 vUv;uniform sampler2D t;void main(){gl_FragColor=textureLod(t,vUv,4.5);}',{t:{value:null}});

 // A sky that is complete at once, if soft: enough for reflections, for
 // the ambient light and for the first second on screen.
 const skies=[];let mood=0,version=0;
 function build(){
   const m=moods[mood],soft=image(2048,512,-.03,1),clouds=m.clouds.map(place).sort((a,b)=>b.o.dist-a.o.dist);
   const pano=target(2048,512,{generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter,wrapS:T.RepeatWrapping});
   for(const j of jobs(clouds,soft,4096))run(soft,j);
   paint(soft,pano);shrink.uniforms.t.value=pano.texture;shrink.draw(small);
   renderer.readRenderTargetPixels(small,0,0,64,32,raw);
   const half=T.DataUtils.fromHalfFloat,sh=Array.from({length:9},()=>new T.Vector3());
   projectSH((x,y,z)=>{
     if(y<-.03)return m.sea;
     const k=4*(min(31,floor((y+.03)/1.03*32))*64+min(63,floor((Math.atan2(x,-z)/(2*PI)+.5)*64)));
     return [half(raw[k]),half(raw[k+1]),half(raw[k+2])];
   },sh);
   return {clouds,soft,pano,sh,sharp:null,work:null,todo:[],next:0,fade:0};
 }
 function use(k){
   mood=k;version++;
   const m=moods[k],c=cloud.uniforms,sea=u.uSea.value;
   if(m.sun)u.uSunE.value.set(...m.sun);else u.uSunE.value.copy(fair);
   u.uHazeScale.value=m.haze;c.under.value.set(...m.under);c.over.value.set(...m.over);c.murk.value=m.murk;c.gate.value=k;
   u.uSea.value=k;const s=skies[k]??=build();u.uSea.value=sea;
   s.next=0;      // the volume holds another cloud now, so an unfinished image starts over
   u.uPano.value=s.pano.texture;u.uPanoLod.value=9;s.sh.forEach((v,i)=>u.uSH.value[i].copy(v));
 }
 use(0);
 const material=new T.ShaderMaterial({uniforms:{...u,soft:{value:null},sharp:{value:null},fine:{value:0},drift:{value:0},under:{value:0},rows:{value:new T.Vector2(0,1)}},side:T.BackSide,depthWrite:false,fragmentShader:dome,
   vertexShader:'varying vec3 ray;void main(){ray=position;vec4 p=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);gl_Position=p.xyww;}'}),v=material.uniforms;
 const mesh=new T.Mesh(new T.SphereGeometry(10,48,32),material);
 mesh.name='HD sky';mesh.frustumCulled=false;mesh.renderOrder=-10;material.userData.hd=true;root.add(mesh);
 // Paint a little of the sharp image each frame. About one texel per
 // pixel at the edge of the screen is enough.
 function refine(s){
   if(!s.todo.length){
     renderer.getDrawingBufferSize(size);
     const w=min(renderer.capabilities.maxTextureSize,moods[mood].width,max(3072,ceil(size.y*7.4/1024)*1024));
     if(s.sharp&&s.sharp.w>=w)return;
     s.work=image(w,w/8,0,.8);s.todo=jobs(s.clouds,s.work,256);s.next=0;
   }
   for(let cost=0;s.next<s.todo.length&&cost<100000;)cost+=run(s.work,s.todo[s.next++]);
   if(s.next<s.todo.length)return;
   s.sharp?.t.dispose();s.sharp=s.work;s.work=null;s.todo=[];
   paint(s.sharp,s.pano,1/4096,1/1024);
 }
 return {
   // Rises when the light changes: uSunE, uSH, uHazeScale and uPano belong
   // to the sky on screen.
   get version(){return version},
   // True once the sharp image is on screen.
   get done(){const s=skies[mood];return s.fade>=1&&!s.todo.length},
   update(f){
     const k=+!!f.r?.offshore;if(k!==mood)use(k);
     const s=skies[k];refine(s);
     if(s.sharp&&s.fade<1)s.fade=min(1,s.fade+.05);
     v.soft.value=s.soft.t.texture;v.sharp.value=s.sharp?s.sharp.t.texture:null;v.fine.value=s.fade;
     if(s.sharp)v.rows.value.set(s.sharp.a,s.sharp.b);
     // The clouds sway by two degrees, slower than the eye notices.
     v.drift.value=.0055*sin(u.uTime.value*.012);
     v.under.value=k?0:min(1,max(0,(.046-f.clearance)/.07));
   }};
}
