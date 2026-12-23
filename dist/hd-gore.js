// Blood, dye in the water and wounds were drawn in display colours for the
// classic look. This look hangs its own version on each of them, which
// takes its light from the scene. Their motion stays exactly the same.
import * as T from './three.module.js';
import {hdUniforms,hdLib,surfLib} from './hd-common.js';
import {Clay,join} from './hd-sculpt.js';
const {sin,cos}=Math;

// One splash: a torn thread and a cloud of drops around the axis it flies
// along. Every drop knows its middle and size, to stay visible far away.
function splash(){
 const pos=[],tone=[];let s=9;const R=()=>(s=(Math.imul(s,1664525)+1013904223)>>>0)/4294967296;
 const bead=(x,y,z,r,long,detail,bow=0)=>{
   const g=new T.IcosahedronGeometry(1,detail).attributes.position,q=R();
   for(let i=0;i<g.count;i++){
     const t=g.getY(i),w=r*(1-.45*Math.max(0,-t))*(1+.35*sin(t*5.1+q*6)*bow);
     pos.push(x+g.getX(i)*w+bow*.10*sin(t*2.6+q*6),y+t*r*long,z+g.getZ(i)*w+bow*.08*cos(t*2.1+q*4));tone.push(q,x,y,z);
   }
 };
 bead(0,.10,0,.10,6.5,1,1);bead(.13,-.42,.07,.060,6,1,1);
 for(let i=0;i<20;i++){const a=i*2.4,r=.16+.95*Math.sqrt(R()),k=R();bead(cos(a)*r,-1.25+2.5*R(),sin(a)*r,.030+.085*k*k*k,1+1.4*R()*(1-k),0)}
 return {pos,tone};
}
function ball({pos,tone}){
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('tone',new T.Float32BufferAttribute(tone,4));
 // Smooth normals across the split triangles.
 const N=new Map(),key=i=>[0,1,2].map(j=>Math.round(pos[3*i+j]*4e3)).join(),a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),n=pos.length/3,out=new Float32Array(3*n);
 for(let i=0;i<n;i+=3){
   a.fromArray(pos,3*i);b.fromArray(pos,3*i+3).sub(a);c.fromArray(pos,3*i+6).sub(a);b.cross(c);
   for(let k=0;k<3;k++){const q=key(i+k),m=N.get(q);if(m)m.add(b);else N.set(q,b.clone())}
 }
 for(let i=0;i<n;i++)N.get(key(i)).clone().normalize().toArray(out,3*i);
 g.setAttribute('normal',new T.BufferAttribute(out,3));return g;
}
// Organs from the same clay as the bodies, in the classic sizes.
function organ(build,h){
 const parts=[],lump=(rgb,make)=>{const c=new Clay();make(c);const m=c.mesh([-.24,-.22,-.16],[.24,.22,.18],h);m.tone=new Float32Array(m.pos.length/3*4).map((_,i)=>i%4<3?rgb[i%4]:m.open[i>>2]);parts.push(m)};
 build(lump);const m=join(...parts),g=new T.BufferGeometry();
 g.setAttribute('position',new T.BufferAttribute(m.pos,3));g.setAttribute('normal',new T.BufferAttribute(m.nor,3));g.setAttribute('tone',new T.BufferAttribute(m.tone,4));
 g.setIndex(new T.BufferAttribute(m.idx,1));return g;
}
const tube=(c,path,r)=>{
 // A smooth curve through the points, laid as short overlapping pieces.
 const q=new T.CatmullRomCurve3(path.map(p=>new T.Vector3(...p))).getPoints(path.length*4).map(p=>p.toArray());
 for(let i=1;i<q.length;i++)c.cone(q[i-1],q[i],r*(1+.10*sin(i*1.9)),r*(1+.10*sin(i*1.9+1.9)),{k:r*.35});
};
const organs={
 Heart:()=>organ(lump=>{
   lump([.23,.020,.022],c=>{c.ball([.016,-.024,0],[.078,.120,.068],{up:[-.38,.92,0],k:.03});c.ball([-.040,.024,.007],[.060,.070,.060],{k:.03});c.ball([.045,.050,-.004],[.040,.040,.044],{k:.03})});
   lump([.40,.13,.09],c=>{tube(c,[[-.034,.057,0],[-.045,.136,0],[.027,.149,0],[.076,.108,-.044]],.024);tube(c,[[-.057,.04,.066],[.015,.008,.068],[.052,-.066,.056]],.006)});
   lump([.13,.045,.11],c=>tube(c,[[.013,.051,.035],[.015,.11,.041],[-.035,.13,.048],[-.088,.123,.039]],.017));
 },.0085),
 Liver:()=>organ(lump=>{
   lump([.115,.018,.016],c=>{c.ball([-.055,.002,0],[.122,.092,.072],{up:[-.36,.93,0],k:.05});c.ball([.075,.020,0],[.118,.052,.056],{up:[.18,.98,0],k:.06})});
   lump([.09,.075,.020],c=>c.ball([.020,-.060,.030],[.022,.045,.022],{up:[.5,.86,0]}));
 },.0095),
 Intestines:()=>organ(lump=>{
   lump([.46,.19,.155],c=>{tube(c,[[-.134,-.103,-.012],[-.086,-.073,-.02],[-.105,.077,-.033],[-.047,.113,.002],[.089,.099,.026],[.116,.046,.048],[.046,.020,.064],[-.05,.037,.039],[-.069,-.01,-.005],[-.01,-.035,-.028],[.079,-.027,-.012],[.107,-.085,.024],[.01,-.11,.042],[-.03,-.086,.072],[-.024,-.062,.104]],.030)});
   lump([.38,.13,.115],c=>tube(c,[[-.095,.039,-.039],[-.013,.013,-.064],[.062,.044,-.068],[.079,-.044,-.064],[.027,-.082,-.032]],.025));
 },.0085)
};
const vertex=hdUniforms+surfLib+`
 attribute vec4 tone;uniform float uOrgan;
 varying vec3 vP,vN,vB;varying vec4 vTone;varying float vLit;
 void main(){
   mat4 M=modelMatrix*instanceMatrix;vec4 w=M*vec4(position,1.);
   if(uOrgan<.5){
     // Drops never shrink below about a pixel, so the spray cannot flicker.
     vec4 c=M*vec4(tone.yzw,1.);vec3 o=w.xyz-c.xyz;float l=length(o),least=.0011*distance(cameraPosition,c.xyz);
     w.xyz=c.xyz+o*max(1.,least/max(l,1e-5));
   }
   vec3 k=vec3(dot(M[0].xyz,M[0].xyz),dot(M[1].xyz,M[1].xyz),dot(M[2].xyz,M[2].xyz));
   vN=mat3(M)*(normal/max(k,vec3(1e-9)));vP=w.xyz;vB=position;vTone=tone;vLit=hdSunlit(w.xyz);
   gl_Position=projectionMatrix*viewMatrix*w;
 }`;
const fragment=hdUniforms+hdLib+`
 varying vec3 vP,vN,vB;varying vec4 vTone;varying float vLit;
 uniform float uOrgan;
 void main(){
   vec3 n=normalize(vN),v=normalize(cameraPosition-vP);if(dot(n,v)<0.)n=normalize(n-v*dot(n,v)*1.02);
   float lit=vLit*hdCast(vP),nl=dot(n,uSun),open=1.;vec3 col;
   if(uOrgan>.5){
     // Wet tissue with fine vessels.
     vec4 g=texture2D(uNoise,vB.xy*2.3+vB.z*.7),q=texture2D(uNoise,vB.zy*6.1+vB.x);
     col=vTone.rgb*(.72+.5*g.r);col=mix(col,vec3(.16,.010,.014),.55*smoothstep(.70,.86,q.a));open=vTone.a;
   }else col=mix(vec3(.165,.0040,.0038),vec3(.072,.0014,.0018),vTone.x);
   vec3 sun=uSunE*lit,c=col*(sun*.318*clamp((nl+vec3(.42,.12,.10))/vec3(1.42,1.12,1.10),0.,1.)+hdAmbient(n)*open);
   // Light passes through a thin drop.
   c+=col*sun*.45*pow(max(dot(-v,uSun),0.),5.)*(1.-uOrgan);
   vec3 h=normalize(v+uSun);float a=.018,d=pow(max(dot(n,h),0.),2.)*(a-1.)+1.;
   float fres=.03+.97*pow(1.-max(dot(n,v),0.),5.);
   c+=sun*(a/(3.1416*d*d))*(.03+.97*pow(1.-max(dot(v,h),0.),5.))*.25*step(0.,nl);
   vec3 r=reflect(-v,n);c+=mix(vec3(.02,.05,.07),hdEnvMap(normalize(vec3(r.x,max(r.y,.02),r.z)),2.5),smoothstep(-.1,.1,r.y))*fres*open;
   gl_FragColor=vec4(max(hdHaze(c,-v,distance(cameraPosition,vP)),0.),1.);
 }`;
// The spreading dye keeps the patches of the classic surface mesh.
const dyeVertex=hdUniforms+surfLib+`
 attribute float opacity;uniform vec2 drift;
 varying vec2 vFlow;varying float vA,vLit;varying vec3 vP;
 void main(){
   vec4 w=modelMatrix*vec4(position,1.);float s=uTravel-w.z;
   w.y=hdLevel(vec2(w.x,s))+.03;
   vA=opacity;vFlow=position.xz+drift;vP=w.xyz;vLit=hdSunlit(w.xyz);
   vec4 e=viewMatrix*w;e.xyz*=1.-.05/max(.3,length(e.xyz));
   gl_Position=projectionMatrix*e;
 }`;
const dyeFragment=hdUniforms+hdLib+`
 varying vec2 vFlow;varying float vA,vLit;varying vec3 vP;
 void main(){
   vec2 p=vFlow*.115;
   vec4 a=texture2D(uNoise,p),b=texture2D(uNoise,p*3.1+(a.rg-.5)*.12),c=texture2D(uNoise,p*8.3+(b.rg-.5)*.12);
   float dye=.52*a.r+.33*b.r+.15*c.r;
   float dense=min(1.,vA*(.55+.95*dye)),edge=smoothstep(-.20,.70,vA+1.1*(dye-.60));
   vec3 v=normalize(cameraPosition-vP);
   float lit=vLit*hdCast(vP);
   // Thick dye swallows the light, thin dye tints the sea.
   vec3 ink=mix(vec3(.190,.016,.015),vec3(.070,.0020,.0032),smoothstep(.10,.85,dense+.35*(a.r-.5)));
   vec3 col=ink*(hdAmbient(vec3(0.,1.,0.))*1.1+uSunE*lit*.20);
   // It is dissolved, so the sea above it keeps its own gloss.
   vec3 n=normalize(cross(dFdx(vP),dFdy(vP)));
   float f=pow(1.-min(1.,abs(dot(n,v))),4.);
   gl_FragColor=vec4(max(hdHaze(col,-v,distance(cameraPosition,vP)),0.),(1.-.8*f)*dense*(.30+.60*edge)*smoothstep(.3,1.2,distance(cameraPosition,vP)));
 }`;

export function makeGore(env,group,world){
 const wet=organ=>{const m=new T.ShaderMaterial({uniforms:{...env.u,uOrgan:{value:organ}},vertexShader:vertex,fragmentShader:fragment});m.userData.hd=true;m.name='HD blood';return m};
 const blood=wet(0),tissue=wet(1),known=new WeakSet(),twins=[],hung=[],models={};let drop=null;
 function dress(o){
   known.add(o);
   const hang=(m,twin)=>{m.layers.mask=2;twin.layers.mask=4;twin.frustumCulled=false;twin.renderOrder=m.renderOrder;twin.name='HD '+m.name;m.add(twin);hung.push(twin);return twin};
   if(o.isInstancedMesh){
     // Same transforms and count, finer splashes.
     const t=hang(o,new T.InstancedMesh(drop??=ball(splash()),blood,1));t.instanceMatrix=o.instanceMatrix;twins.push([o,t]);
   }else if(o.name==='Water blooms'){
     const m=new T.ShaderMaterial({uniforms:{...env.u,drift:o.material.uniforms.drift},vertexShader:dyeVertex,fragmentShader:dyeFragment,transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true});
     m.userData.hd=true;hang(o,new T.Mesh(o.geometry,m));
   }else if(organs[o.name]){
     const t=hang(o,new T.InstancedMesh(models[o.name]??=organs[o.name](),tissue,1));t.setMatrixAt(0,new T.Matrix4());
   }
 }
 // Effects appear when they are first needed, so look for new ones.
 function visit(o){
   if(o.name==='High-G impact'||o.name==='Cartoon organs'){if(o.visible)for(const c of o.children)if(!known.has(c))dress(c)}
   else if(o.name==='Shoulder spray'&&!known.has(o))dress(o);
 }
 return {
   pose(){
     for(const o of world.scene.children)visit(o);
     for(const root of world.liveEffects.children)for(const o of root.children)visit(o);
     for(const [o,t] of twins)t.count=o.count;
   },
   remove(){for(const t of hung)t.removeFromParent()}
 };
}
