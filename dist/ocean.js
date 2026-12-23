import * as T from './three.module.js';
import {sharedGLSL} from './water.js';

// Seamless multi-scale noise for whitecaps, wind ripples, and cloud banks.
function oceanNoise(){
 const N=512,data=new Uint8Array(N*N*4),sum=new Float32Array(N*N),grid=new Float32Array(N*N);
 let n=3948571;
 for(let f=4;f<=N;f*=2){
   for(let i=0;i<f*f;i++){n=(1664525*n+1013904223)>>>0;grid[i]=n/4294967296}
   const w=Math.pow(4/f,0.65);
   for(let y=0;y<N;y++){
     const v=y*f/N,j=Math.floor(v),k=(j+1)%f; let fy=v-j;fy=fy*fy*(3-2*fy);
     for(let x=0;x<N;x++){
       const u=x*f/N,i=Math.floor(u),l=(i+1)%f;let fx=u-i;fx=fx*fx*(3-2*fx);
       const a=grid[j*f+i]*(1-fx)+grid[j*f+l]*fx,b=grid[k*f+i]*(1-fx)+grid[k*f+l]*fx;
       const m=x+y*N,q=(a*(1-fy)+fy*b)-.5;
       sum[m]+=q*w;
       if(f===16)data[4*m+1]=Math.round(255*(q+.5));
       if(f===64)data[4*m+2]=Math.round(255*(q+.5));
       if(f===N){data[4*m]=Math.max(0,Math.min(255,Math.round(127+sum[m]*131)));data[4*m+3]=255}
     }
   }
 }
 const tex=new T.DataTexture(data,N,N);tex.wrapS=tex.wrapT=T.RepeatWrapping;
 tex.generateMipmaps=true;tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter;tex.needsUpdate=true;return tex;
}
const skyVert=`
varying vec3 ray;
void main(){
 ray=position;
 gl_Position=(projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.)).xyww;
}`;
const skyFrag=`
uniform sampler2D grain;uniform float sea,clock,submerged;
varying vec3 ray;
void main(){
 vec3 d=normalize(ray);
 float h=max(.0,d.y);
 vec3 sun=normalize(vec3(-.32,.19,-1.));
 float gl=length(sun-d);
 vec3 low=mix(vec3(1.,.817,.62),vec3(1.,.566,.394),sea);
 vec3 high=mix(vec3(.12,.59,.85),vec3(.195,.31,.525),sea);
 vec3 sky=mix(low,high,1.-exp(-h*(3.25+sea*1.35)));
 sky=mix(sky,vec3(.04,.27,.54),smoothstep(.42,1.,h)*.82);
 vec2 p=(d.xz/(h+.055))*.085+vec2(clock*.002,0.);
 vec3 n=texture2D(grain,p).rgb;
 float cl=n.r+.22*texture2D(grain,p*2.7).r+.045*n.b;
 float cover=smoothstep(.62-sea*.19,.68-sea*.18,cl)*smoothstep(.005,.15,h);
 vec3 cloud=mix(vec3(1.,.90,.69),mix(vec3(.99,.733,.59),vec3(.34,.36,.51),sea),smoothstep(.61-sea*.18,.83,cl));
 sky=mix(sky,cloud,cover*.91);
 sky+=vec3(.42,.23,.068)*exp(-4.5*gl)+vec3(.07,.12,.065)*exp(-13.*gl);
 sky=mix(sky,vec3(1.,1.,.83),1.-smoothstep(.049,.051,gl));
 // Below the surface uncovered rays run out into deep water. Keep
 // shafts of light tied to the sun instead of the camera's roll.
 if(submerged>0.){
   vec2 current=vec2(d.x+.24*d.y,d.z+.08*d.y);
   vec3 drift=texture2D(grain,current*vec2(.31,.36)+clock*vec2(.007,-.009)).rgb;
   float light=smoothstep(-.92,.17,d.y);
   vec2 flow=current*vec2(1.7,.32)+.03*drift.rg;
   float caustic=texture2D(grain,flow+clock*vec2(.014,.007)).g;
   vec3 deep=mix(vec3(.006,.085,.20),vec3(.035,.65,.69),light*light);
   deep+=vec3(.035,.21,.23)*(.23+.77*light)*(.62*drift.r+.38*caustic);
   deep+=vec3(.05,.17,.13)*pow(max(0.,dot(sun,d)),10.);
   sky=mix(sky,deep,submerged);
 }
 gl_FragColor=vec4(sky,1.);
}`;
const waterVert=sharedGLSL.replace(/uBands\[28\]/g,'0.0')+`
uniform float clock, travel,sea,gridX;
uniform vec4 shape;
uniform vec4 coast; // lateral scale, phase per meter, amplitude, shoreline
uniform vec4 cut; // board x, rightward and forward direction, signed rail load
varying vec3 wp;
varying vec4 field;
varying vec2 chart;
varying vec3 pocket;
void main(){
 pocket=vec3(99.,1.,1.);
 float s=travel-position.z,t=clock;
 float x=position.x,y,white=0.,face=0.,lip=0.,d=0.;
 if(sea>.5){
   float p=stormPhase(x,s,t);
   y=storm(x,s,t);
   float run=stormSet(p,s,t);
   float wash=ramp(19.2,22.9,abs(x))*(1.-ramp(23.1,26.8,abs(x)));
   white=.86*run*ramp(.90,1.0,sin(p))+(.23+.09*sin(.31*s+.7*t))*wash;
   face=(sin(p)*.5+.5)*.8*run;
   chart=vec2(x,s);
 }else{
   s*=coast.y;
   float a=axis(s,t),b=breakAt(s,t),w=wall(s,t,coast.z),front=coastFront(s,t);
   #ifdef TUBE
    float f=position.x;
    float sweep=lipAngle(s,t);
    float angle=f*sweep;
    float r=4.4;
    float folding=closure(s,t),span=tubeSpan(s,t);
    float fray=ramp(.82,1.,f)*front;
    // Continue the incline of the face before the lip folds over.
    float shoulder=3.10*angle*exp(-2.3*angle)*(1.-ramp(.42,1.34,angle));
    float arch=ramp(.1,1.28,angle)*(1.-ramp(2.42,3.38,angle))*ramp(1.48,2.92,sweep);
    float fold=sin(.108*s-.67*t)+.47*sin(.23*s+.83*t);
    x=a+r+span*(r*(cos(angle)-1.)+shoulder-arch*(.85+.35*fold)+fray*(.27*sin(s*1.13-2.9*t)+.18*cos(s*3.4+5.8*t)+.07*sin(8.7*s+2.6*t)));
    // Narrow the roof of a full barrel. Anchor both ends at the original
    // waterline so the face and the particles along the lip stay connected.
    float ridge=ramp(1.45,2.36,sweep)*ramp(.0,.23,f)*(1.-ramp(.68,.96,f));
    float roof=mix(sin(angle),crest(angle,shape.x)-.18*min(1.0,shape.x),ridge*.68);
    roof+=arch*(.074*fold+.026*sin(.49*s-1.6*t+angle*3.));
    float base=swell(x,s,t,shape.x,shape.y,coast.z,shape.z);
    float origin=swell(a+4.4,s,t,shape.x,shape.y,coast.z,shape.z);
    float blend=mix(1.,.60*f,ramp(.0,.59,angle));
    y=w*(1.+roof)-.10*(1.-ramp(.0,.05,f))+mix(origin,base,blend);
    // The lip now meets the slope as the mouth narrows. Bury the roof
    // progressively in the face rather than unwinding the curl.
    float bed=base+w*bankRise(x-a);
    y=lipDrop(y,bed+0.20-0.20/max(.05,coast.z),f,b);
    y+=detailScale(coast.z)*(fray*(.19*sin(s*2.98-4.*t)+.19*sin(s*.87+4.*t))-.42*fray);
    y=mix(base-.32,y,ramp(.0,.52,front));
    y=mix(y,bed-.28,ramp(.65,.995,folding));
    lip=fray;
    face=.68+.32*sin(angle);
    white=.77*fray+.10*sin(angle)*sin(angle)+.8*folding;
    chart=vec2(4.4+r*angle,s+arch*(.79*sin(angle*2.7+.24*s-t)+.3*fold));
   #else
    x=(x+gridX)/coast.x;
    d=x-a;
    y=shore(x,s,t,shape.x,shape.y,coast.z,shape.z);
    pocket=vec3(x*coast.x-lineX(s,t,coast.x),lineRadius(s,t),1.-brokenFoam(d,s,t)*washScale(coast.z));
    face=.68*ramp(0.,.35,coast.z)*front*ramp(-3.85,4.35,d)*(1.-ramp(5.,14.,d));
    white=foamAt(x,s,t,coast.w/coast.x,shape.y,shape.z,coast.z)*(1.-ramp(3.,4.38,d));
    chart=vec2(x-a,s);
   #endif
   chart*=vec2(coast.x,1./coast.y);
   x*=coast.x;
   y=y*coast.z+shape.w*chop(x,travel-position.z,t);
   #ifndef TUBE
   // A narrow cut at the weighted rail, with a turbulent ridge rolling
   // out from the tail. Work in metres after the course scaling.
   if(abs(cut.w)>.005 && abs(x-cut.x)<3. && abs(position.z)<3.){
     vec2 offset=vec2(x-cut.x,position.z);
     float back=dot(offset,vec2(-cut.y,cut.z));
     float across=dot(offset,cut.zy)*sign(cut.w);
     float tail=smoothstep(-.62,.35,back)*(1.-smoothstep(.72,2.4,back));
     float groove=1.-smoothstep(.03,.31,abs(across-.08));
     float bow=1.-smoothstep(.05,.35,abs(across-.34));
     float rail=abs(cut.w)*smoothstep(-.94,-.32,back)*(1.-smoothstep(.45,1.18,back));
     float surge=1.-smoothstep(.04,.4+.14*tail,abs(across+.18+.56*back));
     float force=abs(cut.w)*tail;
     y+=rail*.075*bow+force*(surge*.155-.031*groove);
     white=max(white,max(1.34*bow*rail,force*(.76*groove+1.23*surge)));
   }
   #endif
 }
 wp=vec3(x,y,position.z);
 field=vec4(white,face,lip,d);
 gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
}`;

const waterFrag=`
uniform sampler2D grain;
uniform float clock,travel,sea;
uniform vec4 shape;
varying vec3 wp;
varying vec2 chart;
varying vec3 pocket;
varying vec4 field;
void main(){
 vec3 v=cameraPosition-wp;
 float dist=length(v);
 v=normalize(v);
 float white=field.x,face=field.y,lip=field.z;
 float time=clock;
 #ifdef TUBE
 // Let the chase camera and nearby riders pass through spray. Keep open sightlines at the lip.
 float curtain=1.-smoothstep(.0,1.05,lip);
 float cameraFade=smoothstep(.72,3.8,dist);
 if(dist<.72)discard;
 #endif
 vec2 p=chart;
 vec2 flow=vec2(-time*.67,time*.72);
 vec2 curl=vec2(.045*sin(p.y*.41+time)+.05*cos(p.x*.94+time),.13*sin(p.x*.5+time*.8));
 vec3 a=texture2D(grain,(p+flow)*vec2(.032,.048)+curl*.115).rgb;
 vec3 b=texture2D(grain,(p*.075+flow*.035)+.046*a.rr).rgb;
 vec3 c=texture2D(grain,vec2(p.x*.028-time*.043,p.y*.16+time*.046)+curl*.27+a.r*.041).rgb;
 vec3 tiny=texture2D(grain,(p-flow*.4)*vec2(.17,.33)+b.r*.095).rgb;
 vec3 n=normalize(cross(dFdx(wp),dFdy(wp)));
 if(dot(n,v)<0.)n=-n;
 float ripples=sea>.5?1.:sqrt(shape.w);
 float ripple=(.78+.22*sea)*ripples*(1.-smoothstep(25.,135.,dist));
 n=normalize(n+ripple*vec3((b.g-.5)*.14+(tiny.g-.5)*.11,.02,(c.g-.5)*.14+(c.r-.5)*.21+(tiny.b-.5)*.11));
 // On vertical walls the horizontal chart stretches into stripes.
 // Add ripples in the plane of the face at their world-space scale.
 float steep=1.-smoothstep(.07,.55,abs(n.y));
 if(steep>.001){
   vec2 vertical=vec2(dot(wp.xz,vec2(.31,.95)),wp.y);
   vec3 grains=texture2D(grain,(vertical+flow*.7)*.09).rgb;
   a=mix(a,grains,steep*.71);
   b=mix(b,texture2D(grain,vertical*.17-flow*.025).rgb,steep*.78);
   c=mix(c,texture2D(grain,vertical*vec2(.028,.16)+flow*.08).rgb,steep*.87);
   n=normalize(n+steep*.10*(grains-.5));
 }
 float f=pow(1.-clamp(dot(n,v),0.,1.),3.);
 vec3 sun=normalize(vec3(-.32,.19,-1.));
 vec3 ref=reflect(-v,n);
 float shine=clamp(dot(ref,sun),0.,1.);
 #ifdef TUBE
 // Soften the sun reflection through the curtain of breaking water.
 shine*=.92+.045*a.g;
 #endif
 float facing=clamp(dot(n,normalize(vec3(-.45,.65,-.62))),0.,1.);
 float beam=smoothstep(.32,.75,a.r+.24*(b.r-.5));
 float streak=abs(c.r-.54);
 // Light passing through a steepening face changes deep ultramarine to luminous aquamarine.
 vec3 deep=mix(vec3(.008,.144,.329),vec3(.025,.088,.211),sea);
 vec3 shelf=mix(vec3(.006,.643,.735),vec3(.037,.365,.519),sea);
 vec3 light=mix(vec3(.144,.973,.792),vec3(.08,.676,.718),sea);
 float depth=.305+.31*beam+.36*(c.r-.45)+.59*(facing-.49)+.13*sin(wp.x*.5+chart.y*.13+clock*.45);
 depth+=sea*wp.y*.014;
 vec3 col=mix(deep,shelf,clamp(depth,.0,1.));
 col=mix(col,light,.55*pow(max(.00001,face),1.8)+.20*beam*face);
 col+=vec3(.07,.156,.159)*smoothstep(.37,.73,c.r)*(.6+face*.6);
 vec3 reflected=mix(vec3(.625,.872,.94),vec3(.53,.585,.692),sea);
 reflected=mix(reflected,vec3(1.,.66,.35),pow(shine,14.)*.91);
 col=mix(col,reflected,f*.64);
 // Thin flow lines, glints and wind torn foam. Fine features fade into distance.
 float thread=(1.-smoothstep(.002,.021+fwidth(streak),streak))*.33;
 col+=vec3(.23,.66,.57)*thread*face*ripple;
 col+=vec3(.94,.62,.27)*(pow(shine,55.)*.40+pow(shine,440.)*1.25);
 col+=vec3(.49,.85,.85)*smoothstep(.81,.985,tiny.g*.58+c.g*.42)*ripple;
 float lace=a.g*.28+b.r*.33+tiny.r*.29+tiny.g*.13;
 float grainFoam=texture2D(grain,vec2(p.x*.22,p.y*.19)+.13*flow+tiny.rr*.15).r;
 float frothNoise=grainFoam*.54+tiny.g*.23+b.g*.23;
 float wrack=white*.77+.23*c.r+.09*tiny.g+.21*lip+.42*(frothNoise-.5);
 #ifdef TUBE
 // Let deep water in the roof frame the sunlit opening.
 float overhead=smoothstep(.70,1.,face);
 col*=mix(vec3(1.),vec3(.39,.66,.82),overhead*(.65+.35*beam));
 col+=vec3(.0,.09,.08)*smoothstep(.55,.82,c.g)*overhead;
 wrack+=.15*face*beam;
 if(lip>.68 && (lip-.68)*2.65 > frothNoise+.08) discard;
 #endif
 float shell=smoothstep(.84,1.17,wrack+lace*.48);
 float foam=smoothstep(1.06,1.32,wrack+lace-.08);
 float filigree=1.-smoothstep(.015,.048,abs(lace-.54));
 foam=max(foam,filigree*smoothstep(.33,.86,wrack)*.88);
 float frothLine=1.-smoothstep(.01,.033+fwidth(grainFoam)*.4,abs(grainFoam-.49));
 foam=max(foam,frothLine*smoothstep(.41,.89,wrack)*.92);
 col+=vec3(.09,.17,.18)*smoothstep(.53,.71,c.g)*smoothstep(.58,.8,tiny.b)*ripple;
 col+=vec3(.048,.099,.098)*smoothstep(.43,.75,grainFoam)*face;
 foam=max(foam,smoothstep(.86,.95,b.r*.6+c.r*.4)*.69);
 col=mix(col,vec3(.46,.93,.91),shell*.6);
 vec3 froth=mix(vec3(.61,.844,.9),vec3(1.,.998,.912),clamp(.02+lace*.64+facing*.23+frothNoise*.39,0.,1.));
 col=mix(col,froth,foam);
 #ifndef TUBE
 // A translucent seam of clear, fast water with streaks on its flanks.
 // Distance to the pocket comes from the same functions as board thrust.
 if(sea<.5){
   float along=chart.y+clock*4.8;
   float u=(pocket.x+.13*(a.g-.5)+.065*sin(along*.48))/pocket.y;
   float edge=abs(u);
   float heart=pocket.z*(1.-smoothstep(.10,.93,edge));
   float outer=pocket.z*(1.-smoothstep(.75,1.52,edge));
   float sheen=smoothstep(.35,.82,b.g+.12*c.r);
   float ray=sin(u*32.+1.9*sin(along*.4)+3.*a.g);
   float seam=pocket.z*(1.-smoothstep(.01,.12+fwidth(u),abs(edge-.73-.10*(b.g-.5))));
   vec3 tint=mix(vec3(.005,.66,.68),vec3(.27,1.,.79),.42+.32*sheen+.23*ray);
   col*=1.-.28*outer*(1.-heart);
   col=mix(col,tint,(.37+.44*sheen)*heart*(1.-foam*.57));
   col+=vec3(.32,.68,.49)*(.36*heart+seam*(.10+.59*sheen))*(1.-foam*.74);
 }
 #endif
 float haze=1.-exp(-pow(dist*(.0063-sea*.0021),1.69));
 col=mix(col,mix(vec3(.984,.831,.688),vec3(.968,.637,.48),sea),haze);
 #ifdef TUBE
 gl_FragColor=vec4(col,mix(.54,1.,curtain)*cameraFade);
 #else
 gl_FragColor=vec4(col,1.);
 #endif
}`;

function lattice(tube){
 const xs=[],zs=[];
 if(tube)for(let i=0;i<=80;i++)xs.push(i/80);
 else{
   for(let i=-121;i<=121;i++){
     const e=Math.max(0,Math.abs(i)-86);xs.push(i*.25+Math.sign(i)*(.018*e*e+.0065*e**3));
   }
 }
 // Fill the rear corners of the first-person view on near-sideways carves.
 for(let i=-25;i<0;i++)zs.push(16-i*.37-.017*i*i*i);
 for(let i=0;i<=235;i++){const e=Math.max(0,i-123);zs.push(i===43?0:16-i*.37-.000195*e*e*e)}
 const pos=[],idx=[],w=xs.length;
 for(let j=0;j<zs.length;j++)for(let i=0;i<w;i++){
   pos.push(xs[i],0,zs[j]);
   const k=i+j*w;if(i&&j)idx.push(k-w-1,k-w,k-1,k-w,k,k-1);
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(idx);return g;
}
export function makeOcean(scene){
 const uniforms={uBands:{value:new Float32Array(32)},submerged:{value:0},shape:{value:new T.Vector4(1,1,1,1)},cut:{value:new T.Vector4()},grain:{value:oceanNoise()},clock:{value:0},travel:{value:0},sea:{value:0},coast:{value:new T.Vector4(1,1,1,-15.3)},gridX:{value:0}};
 const sky=new T.Mesh(new T.SphereGeometry(12,32,20),new T.ShaderMaterial({vertexShader:skyVert,fragmentShader:skyFrag,side:T.BackSide,uniforms,depthWrite:false}));
 sky.frustumCulled=false;sky.renderOrder=-5;scene.add(sky);
 const water=(tube)=>{
  const mat=new T.ShaderMaterial({uniforms,transparent:tube,forceSinglePass:true,defines:tube?{TUBE:1}:{},vertexShader:waterVert,fragmentShader:waterFrag,side:T.DoubleSide});
  const m=new T.Mesh(lattice(tube),mat);m.frustumCulled=false;m.renderOrder=tube?1:0;scene.add(m);return m;
 };
 water(false);const lip=water(true);
 return (r,clearance=1)=>{
   uniforms.submerged.value=r.offshore?0:Math.min(1,Math.max(0,(.046-clearance)/.07));
   if(!r.offshore){
     const c=r.coast;
     uniforms.cut.value.set(r.x,Math.sin(r.boardAngle),Math.cos(r.boardAngle),r.crashAge<0?Math.sign(r.bank)*r.bite:0);
     uniforms.uBands.value=c.bands;
     uniforms.shape.value.set(c.sharpness,c.frequency,c.rate,c.roughness);
     uniforms.coast.value.set(c.lateral,c.longitudinal,c.height,c.left);
     // Keep the fine mesh under the rider even on a 500 m course.
     uniforms.gridX.value=r.x;
   }
   uniforms.clock.value=r.t;uniforms.travel.value=r.d;uniforms.sea.value=+r.offshore;lip.visible=!r.offshore&&r.coast.height>0};
}
