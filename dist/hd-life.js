// Life around the ride: gulls over the lagoon, sails and islands beyond the
// wave and, on High Seas, freighters. All of it follows from the clock, so a
// replay may run in either direction.
import * as T from './three.module.js';
import {hdUniforms,hdLib,surfLib} from './hd-common.js';
import {coastLib} from './hd-shore.js';
import {period,inland,seaward} from './hd-land.js';

const {sin,cos,min,max,abs,PI}=Math,mod=(a,b)=>((a%b)+b)%b;
// Flat-shaded triangles with a colour and a part number each.
class Shape{
 constructor(){this.pos=[];this.nrm=[];this.tone=[]}
 tri(a,b,c,k,part=0){
   const u=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],v=[c[0]-a[0],c[1]-a[1],c[2]-a[2]];
   const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],l=Math.hypot(...n)||1;
   for(const p of [a,b,c]){this.pos.push(...p);this.nrm.push(n[0]/l,n[1]/l,n[2]/l);this.tone.push(...k,part)}
 }
 quad(a,b,c,d,k,part){this.tri(a,b,c,k,part);this.tri(a,c,d,k,part)}
 // Box standing on y, centred on x and z.
 box(x,y,z,w,h,l,k,part){
   const p=(a,b,c)=>[x+a*w/2,y+b*h,z+c*l/2];
   this.quad(p(-1,1,1),p(1,1,1),p(1,1,-1),p(-1,1,-1),k,part);
   for(const [a,c] of [[1,0],[0,1],[-1,0],[0,-1]]){const u=c,v=-a;this.quad(p(a-u,0,c-v),p(a+u,0,c+v),p(a+u,1,c+v),p(a-u,1,c-v),k,part)}
 }
 // Joins sections of equal length into a skin. paint picks a colour per row.
 loft(rings,paint,part){for(let i=1;i<rings.length;i++)for(let j=1;j<rings[i].length;j++)this.quad(rings[i-1][j-1],rings[i-1][j],rings[i][j],rings[i][j-1],paint(j),part)}
 geometry(){
   const g=new T.InstancedBufferGeometry();
   g.setAttribute('position',new T.Float32BufferAttribute(this.pos,3));g.setAttribute('normal',new T.Float32BufferAttribute(this.nrm,3));g.setAttribute('tone',new T.Float32BufferAttribute(this.tone,4));
   return g;
 }
}
// A 12 m sloop on a reach: bow toward -z, sails set to +x.
function sloop(){
 const m=new Shape(),hull=[],white=[.80,.80,.77],wood=[.36,.25,.15],alloy=[.55,.57,.60];
 for(let i=0;i<=11;i++){
   const t=i/11,z=-6.3+12.2*t,b=max(.03,1.9*Math.pow(sin(PI*min(1,t*.80)),.72)),top=1.42-.42*t+.22*t*t,deep=-.5*sin(PI*min(1,.12+.8*t));
   hull.push([[-b,top,z],[-b*.97,.42,z],[-b*.86,.20,z],[-b*.5,deep*.6,z],[0,deep,z],[b*.5,deep*.6,z],[b*.86,.20,z],[b*.97,.42,z],[b,top,z]]);
 }
 m.loft(hull,j=>j===2||j===7?[.05,.13,.26]:white);
 for(let i=1;i<=11;i++)m.quad(hull[i-1][8],hull[i-1][0],hull[i][0],hull[i][8],wood);
 m.box(0,1.12,.6,1.9,.55,3.9,white);m.box(0,1.3,.4,1.94,.2,3.0,[.04,.05,.07]);
 m.box(0,1,-1.1,.13,16,.13,alloy);m.box(.42,2.15,1.75,.10,.10,5.3,alloy);
 // Cloth fills to leeward and twists open toward the head.
 const cloth=(corner,part)=>{
   const g=[];for(let v=0;v<=8;v++){const row=[];for(let u=0;u<=6;u++)row.push(corner(u/6,v/8));g.push(row)}
   m.loft(g,()=>[.86,.84,.78],part);
 };
 cloth((u,v)=>{const c=5.1*Math.pow(1-v,.82)+.12;return [.10+c*(.16*sin(PI*Math.pow(u,.8))+u*(.10+.16*v)),2.3+14.1*v+.25*u*(1-v),-1.0+c*u*(1-.12*v)]},1);
 cloth((u,v)=>{const c=5.0*(1-v),z=-6.0+4.6*v;return [.05+c*(.15*sin(PI*Math.pow(u,.8))+.14*u),1.55+12.6*v+.5*u*(1-v),z+c*u]},2);
 return m;
}
// A container ship, 186 m long. Every tenth bay is left low.
function freighter(){
 const m=new Shape(),hull=[],navy=[.035,.06,.11],red=[.20,.045,.03],pale=[.66,.67,.65];let s=77;
 const R=()=>{s=(Math.imul(1664525,s)+1013904223)>>>0;return s/4294967296};
 for(let i=0;i<=16;i++){
   const t=i/16,z=-96+186*t,b=max(.2,15*min(1,Math.pow(t/.20,.62))*(t>.93?1-.3*(t-.93)/.07:1)),flare=t<.16?(1-t/.16):0,top=10+4.5*flare,low=b*(1-.55*flare);
   hull.push([[-b,top,z],[-low,2.2,z+5*flare],[-low*.97,-3,z+7*flare],[low*.97,-3,z+7*flare],[low,2.2,z+5*flare],[b,top,z]]);
 }
 m.loft(hull,j=>j===1||j===5?navy:red);
 m.quad(hull[16][5],hull[16][0],hull[16][1],hull[16][4],navy);
 for(let i=1;i<=16;i++)m.quad(hull[i-1][5],hull[i-1][0],hull[i][0],hull[i][5],[.16,.09,.07]);
 const paint=[[.42,.11,.05],[.05,.17,.24],[.30,.05,.04],[.06,.10,.24],[.48,.33,.09],[.40,.40,.38],[.10,.21,.12],[.20,.21,.23]];
 for(let bay=0;bay<10;bay++)for(let row=0;row<6;row++){
   let y=10.4;const z=-72+bay*12.9,tiers=bay%10===8?1:2+Math.floor(R()*4),w=bay?4.7:3.4;
   for(let k=0;k<tiers;k++){const n=min(tiers-k,1+Math.floor(R()*2));m.box((row-2.5)*w,y,z,w*.97,2.6*n,12.2,paint[Math.floor(R()*8)]);y+=2.6*n;k+=n-1}
 }
 m.box(0,10,68,27,21,11,pale);m.box(0,31,67,33,3.2,9,pale);m.box(0,32,62.2,31,1.5,.6,[.03,.05,.07]);
 for(let i=0;i<6;i++)m.box(0,13.4+i*2.9,62.4,23,.9,.3,[.05,.06,.08]);
 m.box(0,10,81,9,25,7,navy);m.box(0,35,81,7,2,6,[.05,.05,.05]);m.box(0,34,67,.8,13,.8,pale);m.box(0,42,67,9,.5,.5,pale);m.box(0,14,-88,.8,13,.8,pale);
 return m;
}
// Broken water along a waterline: a band around the hull that a noise
// texture eats into. part 9 marks foam.
function foamBelt(m,half,beam,wide,stern){
 const n=26,at=(t,o)=>{const a=t*2*PI,c=cos(a),q=sin(a),bow=c<0?1:0;return [q*(beam+o*(1+.4*bow)),.25,(abs(c)**.6)*Math.sign(c)*(half+o*(c>0?stern:.7))]};
 for(let i=0;i<n;i++){const a=i/n,b=(i+1)/n;m.quad(at(a,0),at(b,0),at(b,wide),at(a,wide),[.8,.8,.8],9)}
}
const vesselVertex=hdUniforms+hdLib+surfLib+`
 attribute vec4 tone;
 attribute vec4 dye;        // colour of the sails, slot
 uniform vec4 spot[2];      // x, distance ahead, heading, length
 uniform float heavy;
 varying vec3 wp,nrm,col;varying float part;
 void main(){
   vec4 at=spot[int(dye.w)];vec2 c=vec2(at.x,uTravel+at.y),bow=vec2(sin(at.z),cos(at.z)),star=vec2(bow.y,-bow.x);
   float l=at.w*.5,fore=0.,aft=0.,mid=hdLevel(c),beam=l*.3;
   // A long hull averages the swell under it. A small one follows it.
   fore=(hdLevel(c+bow*l*.5)+hdLevel(c+bow*l))*.5;aft=(hdLevel(c-bow*l*.5)+hdLevel(c-bow*l))*.5;
   float roll=(hdLevel(c+star*beam)-hdLevel(c-star*beam))/(2.*beam);
   float y=mix(mid,(mid+fore+aft)*.27,heavy),pitch=atan((fore-aft)/(1.5*l))*mix(.8,.5,heavy);
   roll=mix(-.24-.05*sin(uTime*.7)+.5*atan(roll),clamp(roll,-1.,1.)*.10+.02*sin(uTime*.45),heavy);
   vec3 p=position,n=normal;part=tone.w;col=tone.w==1.?dye.rgb:tone.rgb;
   if(part>8.5){roll*=.2;pitch*=.6;}
   // Roll about the keel, pitch across it, then turn to the heading. The
   // model points its bow to -z, which is down the course.
   mat2 a=mat2(cos(roll),sin(roll),-sin(roll),cos(roll)),b=mat2(cos(pitch),sin(pitch),-sin(pitch),cos(pitch));
   p.xy=a*p.xy;n.xy=a*n.xy;p.yz=b*p.yz;n.yz=b*n.yz;
   p.xz=vec2(p.x*bow.y-p.z*bow.x,p.x*bow.x+p.z*bow.y);n.xz=vec2(n.x*bow.y-n.z*bow.x,n.x*bow.x+n.z*bow.y);
   wp=vec3(at.x,y,-at.y)+p;nrm=n;
   gl_Position=at.w<.5?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(wp,1.);
 }`;
const vesselFragment=hdUniforms+hdLib+`
 varying vec3 wp,nrm,col;varying float part;
 void main(){
   vec3 v=cameraPosition-wp;float dist=length(v);v/=dist;
   vec3 n=normalize(nrm);if(dot(n,v)<0.)n=-n;
   float a=1.;vec3 c;
   if(part>8.5){
     vec4 q=texture2D(uNoise,vec2(wp.x,uTravel-wp.z)*.021+uTime*.01);
     a=smoothstep(.42,.60,q.r+.25*(q.b-.5));c=hdFroth(vec3(0.,1.,0.),v,1.,1.);
     if(a<.05)discard;
   }else{
     float sun=max(dot(n,uSun),0.),cloth=step(.5,part);
     c=col*(hdAmbient(n)+uSunE*.3183*sun);
     // Sailcloth passes a good share of the light that falls on its back.
     c+=cloth*col*col*uSunE*.3183*.55*max(-dot(n,uSun),0.);
     c+=(1.-cloth)*.04*hdEnvMap(reflect(-v,n),4.);
   }
   gl_FragColor=vec4(hdHaze(c,-v,dist*.55),a);
 }`;
function makeVessels(env,shape,dyes,heavy){
 const g=shape.geometry(),n=dyes.length,spot={value:Array.from({length:2},()=>new T.Vector4())};
 g.setAttribute('dye',new T.InstancedBufferAttribute(Float32Array.from(dyes.flatMap((d,i)=>[...d,i])),4));g.instanceCount=n;
 const mesh=new T.Mesh(g,new T.ShaderMaterial({uniforms:{...env.u,spot,heavy:{value:heavy}},vertexShader:vesselVertex,fragmentShader:vesselFragment,side:T.DoubleSide,alphaToCoverage:true}));
 mesh.frustumCulled=false;mesh.material.userData.hd=true;
 return {mesh,spot:spot.value};
}

// One gull, 1.3 m across. tone.a is the place along the wing: 0 at the
// shoulder, 1 at the tip, negative to port.
function gull(){
 const m=new Shape(),body=[],white=[.80,.80,.78],grey=[.42,.45,.49],dark=[.035,.035,.04];
 for(const [z,r,y] of [[-.27,.005,-.01],[-.22,.030,0],[-.16,.045,.005],[-.07,.062,0],[.06,.060,0],[.17,.034,.008],[.24,.014,.012]])body.push(Array.from({length:7},(_,i)=>[r*cos(i*PI/3),y+r*.9*sin(i*PI/3),z]));
 m.loft(body,()=>white);m.tri([0,.004,-.33],[-.012,-.004,-.26],[.012,-.004,-.26],[.55,.36,.05]);
 m.quad([-.02,.012,.20],[.02,.012,.20],[.075,.012,.36],[-.075,.012,.36],white);
 for(const e of [-1,1]){
   // Leading and trailing edge at five places along the span.
   const rib=[[.03,-.10,.09],[.17,-.13,.07],[.31,-.12,.055],[.47,-.05,.075],[.655,.07,.105]];
   for(let i=1;i<5;i++){const [a,b,c]=rib[i-1],[d,f,g]=rib[i],k=i===4?dark:grey,w=q=>e*(q-.03)/.625;
     const o=[[[e*a,0,b],w(a)],[[e*a,0,c],w(a)],[[e*d,0,g],w(d)],[[e*d,0,f],w(d)]];
     for(const t of [[0,1,2],[0,2,3]]){const j=m.tone.length;m.tri(...t.map(q=>o[q][0]),k);t.forEach((q,x)=>{m.tone[j+x*4+3]=o[q][1]})}
   }
 }
 return m;
}
const flocks=5,each=6,loners=12;
const gullVertex=hdUniforms+hdLib+surfLib+coastLib+`
 attribute vec4 tone;attribute float bird;
 varying vec3 wp,nrm,col;varying float wing;
 void main(){
   float f=floor(bird/${each}.),alone=step(${flocks*each}.,bird),g=mix(f,bird*1.7,alone);
   vec4 h=vec4(hdHash(vec2(bird,1.)),hdHash(vec2(bird,2.)),hdHash(vec2(bird,3.)),hdHash(vec2(bird,4.)));
   vec2 k=vec2(hdHash(vec2(g,7.)),hdHash(vec2(g,8.)));
   // A flock mills about one spot over the lagoon. Loners ride the updraft
   // along the cliffs, where the wind has nowhere to go but up.
   float s=mix((f+k.x)*P/${flocks}.,(bird-${flocks*each}.+k.x)*P/${loners}.,alone),ahead=mod(s-along+300.,P)-300.;
   float port=mix(uCoast.w+22.,-70.,uSea);
   vec2 c=vec2(mix(mix(port,uSea>.5?70.:-24.,k.y),shoreX-20.-95.*k.y,alone),-ahead);
   float R=mix(8.+11.*h.x,18.+22.*h.x,alone),v=mix(8.5+2.5*h.y,11.,alone),way=k.x>.5?1.:-1.,a=way*uTime*v/R+h.z*6.283;
   vec2 o=vec2(cos(a),sin(a));
   float water=hdLevel(vec2(c.x,uTravel+ahead))*(1.-alone)*smoothstep(1500.,700.,ahead);
   vec3 at=vec3(c.x+o.x*R,0.,c.y+o.y*R*1.5);
   at.y=water+mix(7.+8.*h.w+1.3*sin(uTime*.6+h.x*9.),45.+95.*h.w+6.*sin(uTime*.21+h.x*9.),alone)+uSea*5.;
   vec2 go=normalize(vec2(-o.y,o.x*1.5))*way;
   vec3 ahd=vec3(go.x,0.,go.y),rgt=vec3(-go.y,0.,go.x);
   // Beats come in bouts with glides between them. The hand follows the arm.
   float bout=mix(smoothstep(-.1,.5,sin(uTime*(.5+.3*h.y)+h.z*20.)),.06,alone),beat=uTime*6.283*(2.5+.5*h.w)+h.x*6.3;
   float w=abs(tone.w),e=sign(tone.w),arm=.10+(.14+.62*sin(beat))*mix(.12,1.,bout),hand=arm-.32+.55*bout*sin(beat-1.);
   vec3 p=position;
   if(w>0.){
     float x=abs(p.x)-.03,q=min(x,.28),t=max(x-.28,0.);
     p=vec3(e*(.03+q*cos(arm)+t*cos(hand)),q*sin(arm)+t*sin(hand)+.02,p.z+.05*bout*cos(beat)*w);
   }
   float tilt=way*atan(v*v/(9.8*R))*.9;
   vec3 up=normalize(vec3(0.,1.,0.)+rgt*tan(tilt)*.8);rgt=normalize(cross(ahd,up));
   float size=1.15;
   wp=at+(rgt*p.x+up*p.y-ahd*p.z)*size;
   vec3 n=w>0.?vec3(-e*sin(mix(arm,hand,step(.45,w))),1.,0.):normal;
   nrm=normalize(rgt*n.x+up*n.y-ahd*n.z);col=tone.rgb;wing=w;
   gl_Position=ahead>1500.||alone*uSea>.5?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(wp,1.);
 }`;
const gullFragment=hdUniforms+hdLib+`
 varying vec3 wp,nrm,col;varying float wing;
 void main(){
   vec3 v=cameraPosition-wp;float dist=length(v);v/=dist;
   vec3 n=normalize(nrm),k=col;
   // Seen from below the wing is white, and the sun shines through it.
   if(dot(n,v)<0.){n=-n;if(wing>0.&&k.r>.1)k=vec3(.74,.74,.72);}
   vec3 c=k*(hdAmbient(n)+uSunE*.3183*(max(dot(n,uSun),0.)+.45*step(.001,wing)*max(-dot(n,uSun),0.)));
   gl_FragColor=vec4(hdHaze(c,-v,dist*.4),1.);
 }`;
function makeGulls(env,where){
 const g=gull().geometry(),n=flocks*each+loners;
 g.setAttribute('bird',new T.InstancedBufferAttribute(Float32Array.from({length:n},(_,i)=>i),1));g.instanceCount=n;
 const mesh=new T.Mesh(g,new T.ShaderMaterial({uniforms:{...env.u,...where},vertexShader:gullVertex,fragmentShader:gullFragment,side:T.DoubleSide}));
 mesh.name='HD gulls';mesh.frustumCulled=false;mesh.material.userData.hd=true;
 return mesh;
}

// Islands borrow a piece of the eroded coast and sink its rim into the sea.
const isles=[[3300,1500,.42,.31,.62],[4300,2100,.62,.36,.62],[8300,1750,.50,.30,.28],[12100,2600,.80,.34,.66]],lap=14000;
const isleVertex=hdUniforms+`
 uniform highp sampler2D land;uniform vec4 isle[4];uniform vec2 part[4];
 attribute float slot;varying vec3 wp;varying vec2 uv_;varying float edge;
 void main(){
   int i=int(slot);vec4 q=isle[i];vec2 p=position.xy;
   float r=length(p*vec2(1.,1.25))+.10*sin(atan(p.y,p.x)*3.+slot*2.)+.05*sin(atan(p.y,p.x)*7.+slot);
   edge=1.-smoothstep(.25,1.,r);
   uv_=part[i]+vec2(p.y*620./${period}.,p.x*400./${inland-seaward}.);
   float h=textureLod(land,uv_,0.).r;
   wp=vec3(q.x+p.x*400.*q.z,(h*edge+34.*edge-24.)*q.z*.8,-q.y-p.y*620.*q.z);
   gl_Position=q.z<.01?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(wp,1.);
 }`;
const isleFragment=hdUniforms+hdLib+`
 uniform sampler2D light,colour;varying vec3 wp;varying vec2 uv_;varying float edge;
 void main(){
   vec3 v=cameraPosition-wp;float dist=length(v);v/=dist;
   vec4 a=texture2D(light,uv_),b=texture2D(colour,uv_);
   vec3 n;n.xz=a.ba*2.-1.;n.y=sqrt(max(.02,1.-dot(n.xz,n.xz)));
   vec3 c=b.rgb*b.rgb*(uSunE*(a.r*.3183+.02*b.a)+hdAmbient(n)*b.a*b.a);
   float n2=texture2D(uNoise,vec2(wp.x,uTravel-wp.z)*.004+uTime*.004).r;
   c=mix(c,hdFroth(vec3(0.,1.,0.),v,1.,1.),smoothstep(9.,3.,wp.y+10.*n2));
   gl_FragColor=vec4(hdHaze(c,-v,dist*.36),1.);
 }`;
function makeIsles(env,maps){
 const g=new T.InstancedBufferGeometry(),pos=[],idx=[],n=45;
 for(let i=0;i<n;i++)for(let j=0;j<n;j++){pos.push(i/(n-1)*2-1,j/(n-1)*2-1,0);if(i&&j){const k=i*n+j;idx.push(k-n-1,k-1,k-n,k-n,k-1,k)}}
 g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(idx);
 g.setAttribute('slot',new T.InstancedBufferAttribute(Float32Array.from([0,1,2,3]),1));g.instanceCount=4;
 const isle={value:isles.map(()=>new T.Vector4())},part={value:isles.map(q=>new T.Vector2(q[3],q[4]))};
 const mesh=new T.Mesh(g,new T.ShaderMaterial({uniforms:{...env.u,land:{value:maps.height},light:{value:maps.light},colour:{value:maps.colour},isle,part},vertexShader:isleVertex,fragmentShader:isleFragment,side:T.DoubleSide}));
 mesh.name='HD islands';mesh.frustumCulled=false;mesh.material.userData.hd=true;
 return {mesh,update(travel){isles.forEach(([s,x,size],i)=>isle.value[i].set(x,mod(s-travel+900,lap)-900,size,0))}};
}

export function makeLife(env,where,maps){
 const root=new T.Group(),near=new T.Group(),gulls=makeGulls(env,where),islands=makeIsles(env,maps);
 const boat=sloop();foamBelt(boat,6.2,1.7,1.3,3.5);
 const ship=freighter();foamBelt(ship,93,14.5,9,4);
 const sails=makeVessels(env,boat,[[.78,.16,.045],[.80,.79,.74]],0),ships=makeVessels(env,ship,[[1,1,1],[1,1,1]],1);
 sails.mesh.name='HD sails';ships.mesh.name='HD freighters';
 near.add(sails.mesh,islands.mesh);root.add(near,gulls,ships.mesh);
 return {root,update(r){
   near.visible=!r.offshore;ships.mesh.visible=r.offshore;
   if(r.offshore){
     // One ship steams the same way, the other comes the other way.
     ships.spot[0].set(-560,mod(1500+8*r.t-r.d+700,5200)-700,.10,186);
     ships.spot[1].set(760,mod(3700-9*r.t-r.d+700,5200)-700,3.35,186);
   }else{
     sails.spot[0].set(150+25*sin(r.t*.05),mod(900+3.5*r.t-r.d+300,3400)-300,.05,12);
     sails.spot[1].set(330+30*sin(r.t*.04+2),mod(2300-3.2*r.t-r.d+300,3400)-300,3.02,12);
     islands.update(r.d);
   }
 }};
}
