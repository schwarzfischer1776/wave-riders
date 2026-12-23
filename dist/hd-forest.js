// Trees. Each kind is modelled leaf by leaf once, drawn into an atlas of
// normals and shade, and then planted as cards that turn to the eye. They
// carry the forest at the beach and break up the line of the ridges.
import * as T from './three.module.js';
import {hdUniforms,hdLib,target} from './hd-common.js';
import {coastLib,coastAir} from './hd-shore.js';
import {period,seaward,inland} from './hd-land.js';

const {sin,cos,sqrt,min,max,floor,PI}=Math;
function dice(seed){let s=seed>>>0;return()=>{s=(Math.imul(1664525,s)+1013904223)>>>0;return s/4294967296}}
const columns=4,rows=2;
// Collects triangles in tree space: x across, y up from 0 to 1, z to the eye.
class Model{
 constructor(){this.pos=[];this.nrm=[];this.box=[0,0]}
 tile(i){this.box=[i%columns,floor(i/columns)]}
 vertex(x,y,z,nx,ny,nz,shade){
   const [c,r]=this.box,l=1/(Math.hypot(nx,ny,nz)||1);
   this.pos.push((c+.5+min(.485,max(-.485,x))*.98)/columns*2-1,(r+.01+min(.985,max(0,y))*.98)/rows*2-1,z*.4);
   this.nrm.push(nx*l,ny*l,nz*l,shade);
 }
}
function trunk(m,x0,x1,y1,w0,w1,bend){
 const n=9,at=t=>[x0+(x1-x0)*(t*(1-bend)+t*t*bend),y1*t,w0+(w1-w0)*t+.6*w0*max(0,.1-t)*6];
 for(let i=0;i<n;i++){
   const a=at(i/n),b=at((i+1)/n),v=[[a,-1],[a,1],[b,1],[a,-1],[b,1],[b,-1]];
   for(const [p,e] of v)m.vertex(p[0]+e*p[2],p[1],-.02,e*.8,.1,.6,.05);
 }
}
// A coconut palm: a leaning trunk and a crown of arching fronds, each a
// spine with two rows of hanging leaflets.
function palm(m,R){
 const lean=(R()-.5)*.34,cy=.70+.06*R(),fronds=22;
 trunk(m,-lean*.7,lean*.3,cy,.013,.0085,.55);
 for(let i=0;i<fronds;i++){
   const age=i/fronds,turn=i*2.39996+R()*.4,rise=1.25-2.0*age+.25*(R()-.5),long=(.27+.07*R())*(1-.12*age);
   const ox=cos(turn),oz=sin(turn),droop=.24+.34*age,shade=.26+.74*(1-age)*(.55+.45*R()),tilt=(R()-.5)*.9;
   const spine=t=>{const h=long*(t*cos(rise)+.10*t*t),y=long*t*sin(rise)-droop*long*1.5*t*t;return [lean*.3+ox*h,cy+.01+y,oz*h]};
   let p=spine(0);
   for(let j=1;j<=26;j++){
     const t=j/26,q=spine(t),len=long*(.30*sin(PI*min(1,.12+.90*t))+.03),dx=q[0]-p[0],dy=q[1]-p[1],dz=q[2]-p[2];
     for(const side of [-1,1]){
       // Leaflets spread level near the crown and hang near the tip.
       const sx=-oz*side,sz=ox*side,hang=.35+.75*t+.25*R();
       const ex=q[0]+(sx*.8+ox*.45)*len,ey=q[1]-hang*len,ez=q[2]+(sz*.8+oz*.45)*len;
       const nx=ox*.55+sx*(hang*.8+tilt),ny=.8,nz=oz*.55+sz*(hang*.8+tilt)+.2;
       m.vertex(p[0]-dx*.15,p[1]-dy*.15,p[2]-dz*.15,nx,ny,nz,shade);m.vertex(q[0]+dx*.15,q[1]+dy*.15,q[2]+dz*.15,nx,ny,nz,shade);m.vertex(ex,ey,ez,nx,ny,nz,shade*.92);
     }
     p=q;
   }
 }
}
// Clumps of leaf sprays. `form` lists the clumps: x, y, z, radius.
function canopy(m,R,form,leaf,count){
 for(const [cx,cy,cz,r] of form)for(let i=0;i<count*r*r*36;i++){
   const u=2*R()-1,a=2*PI*R(),k=sqrt(1-u*u),dx=k*cos(a),dy=u,dz=k*sin(a),d=r*(.72+.34*R());
   const x=cx+dx*d,y=cy+dy*d*.86,z=cz+dz*d;
   // Leaves inside another clump stay dark, and the deepest are dropped.
   let hidden=0;if(z<-.24)continue;
   for(let j=0;j<form.length;j++){const q=form[j],ex=x-q[0],ey=(y-q[1])*1.163,ez=z-q[2],e=(ex*ex+ey*ey+ez*ez)/(q[3]*q[3]);if(e<.6724)hidden=max(hidden,(.82-sqrt(e))*2)}
   if(hidden>.7)continue;
   const shade=max(.12,(.40+.36*dy+.24*R())*(1-hidden)*(.62+.5*min(1,y)))+.1;
   const w=leaf*(.6+.8*R()),b=R()*6.283,c=cos(b)*w,s=sin(b)*w,t=.45+.3*R();
   const nx=dx+(cx+dx*r)*.9+(R()-.5)*.5,ny=dy+.35+(R()-.5)*.5,nz=dz*.8+.35;
   m.vertex(x-c,y-s,z,nx,ny,nz,shade);m.vertex(x+c,y+s,z,nx,ny,nz,shade);m.vertex(x-s*t*2,y+c*t*2,z,nx,ny,nz,shade);
   m.vertex(x+c*.8,y+s*.8,z,nx,ny,nz,shade);m.vertex(x-c*.8,y-s*.8,z,nx,ny,nz,shade);m.vertex(x+s*t*2,y-c*t*2,z,nx,ny,nz,shade*.8);
 }
}
function broadleaf(m,R){
 const form=[],lean=(R()-.5)*.14;
 trunk(m,-lean*.4,lean*.5,.52,.026,.014,.5);
 for(let i=0;i<12;i++){const a=i*2.4+R(),e=sqrt((i+.5)/12)*.30;form.push([lean+cos(a)*e,.72-.62*e*e*3.2+(R()-.5)*.10,sin(a)*e*.8,.12+.075*R()])}
 form.push([lean*1.2,.80,0,.155]);
 canopy(m,R,form,.017,330);
}
// Ironwood: tall, thin and ragged.
function ironwood(m,R){
 const form=[];trunk(m,0,.02,.92,.016,.004,.3);
 for(let i=0;i<17;i++){const y=.22+.72*i/16,w=.155*Math.pow(1-(y-.2)/.86,.75)+.02;form.push([(R()-.5)*w*1.8+.02*y,y+(R()-.5)*.03,(R()-.5)*w,w*(.55+.4*R())+.022])}
 canopy(m,R,form,.013,390);
}
function scrub(m,R){
 const form=[];for(let i=0;i<13;i++){const x=(i/12-.5)*.60;form.push([x+(R()-.5)*.05,.14+.48*(1-7*x*x)*(.35+.75*R()),(R()-.5)*.2,.10+.075*R()])}
 canopy(m,R,form,.017,270);
}
function drawAtlas(renderer){
 const m=new Model(),kinds=[palm,palm,palm,broadleaf,broadleaf,broadleaf,ironwood,scrub];
 kinds.forEach((kind,i)=>{m.tile(i);kind(m,dice(911*i+77))});
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.BufferAttribute(new Float32Array(m.pos),3));g.setAttribute('leaf',new T.BufferAttribute(new Float32Array(m.nrm),4));
 const atlas=target(2048,1024,{type:T.UnsignedByteType,depthBuffer:true,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter,anisotropy:4});
 const mesh=new T.Mesh(g,new T.ShaderMaterial({side:T.DoubleSide,
   vertexShader:'attribute vec4 leaf;varying vec4 l;void main(){l=leaf;gl_Position=vec4(position.xy,-position.z,1.);}',
   fragmentShader:'varying vec4 l;void main(){vec3 n=normalize(l.xyz);if(n.z<0.)n.z=-n.z;gl_FragColor=vec4(n.xy*.5+.5,l.w,1.);}'}));
 mesh.frustumCulled=false;const scene=new T.Scene();scene.add(mesh);
 const old=renderer.getRenderTarget(),colour=renderer.getClearColor(new T.Color()),alpha=renderer.getClearAlpha();
 renderer.setRenderTarget(atlas);renderer.setClearColor(0,0);renderer.clear();renderer.render(scene,new T.Camera());
 renderer.setRenderTarget(old);renderer.setClearColor(colour,alpha);
 g.dispose();mesh.material.dispose();
 return atlas.texture;
}
// Where trees stand: metres inland, along the shore, height, kind + colour.
function plan(land){
 const R=dice(4021),out=[],{height,flow,nx,ns,cell}=land;
 const add=(x,s,h,kind)=>out.push(x,((s%period)+period)%period,h,kind+R()*.98);
 // The strip behind the beach: scrub on the crest, palms, then taller wood.
 for(let s=0;s<period;s+=2.1){
   const wood=.5+.5*sin(s*2*PI*5/period+1)*sin(s*2*PI*13/period);
   add(35+4*R(),s+R()*2,1.6+1.8*R(),7);
   if(R()<.42)add(38+13*R(),s+R()*2,9+7*R(),floor(R()*3));
   if(R()<.30+.4*wood)add(41+22*R()*R(),s+R()*2,7+6*R(),R()<.35?6:3+floor(R()*3));
   if(R()<.6)add(52+34*R(),s+R()*2,8+6*R(),R()<.12?floor(R()*3):3+floor(R()*3));
 }
 for(let i=20;i<nx-2;i++)for(let j=0;j<ns;j++){
   const k=i*ns+j,x=seaward+i*cell,crest=flow[k]<=cell*cell*1.5&&height[k]>40;
   if(!crest&&(x<=84||x>=420))continue;
   const y=height[k],s=j*cell,a=height[k-ns],b=height[k+ns],c=height[j?k-1:k+ns-1],d=height[j<ns-1?k+1:k+1-ns];
   // Ridges collect no water and fall away on both sides.
   if(crest&&(a+b+c+d-4*y)/cell<-2.2){if(R()<.36)add(x+(R()-.5)*3,s+(R()-.5)*3,2.6+3.4*R()*R(),R()<.8?7:3+floor(R()*3))}
   else if(x<420&&x>84){
     const level=(b-a)*(b-a)+(d-c)*(d-c)<2.25*cell*cell;
     if(level?R()<.05:flow[k]>cell*cell*12&&R()<.42){const low=R()<.62;add(x+R()*4,s+R()*4,low?2.6+2.4*R():4+4*R(),low?7:3+floor(R()*3))}
   }
 }
 return new Float32Array(out);
}
const vertex=hdUniforms+hdLib+coastLib+coastAir+`
 attribute vec4 tree;
 uniform highp sampler2D land;uniform sampler2D light,colour;
 varying vec3 wp;varying vec2 card;varying vec4 tint;varying vec3 face;varying float airy;
 void main(){
   float ahead=mod(tree.y-along+900.,P)-900.,kind=floor(tree.w),id=fract(tree.w);
   vec2 uv=vec2(tree.y/P,(tree.x-(${seaward}.))/${inland-seaward}.);
   vec3 c=vec3(shoreX-tree.x,textureLod(land,uv,0.).r+lift(),-ahead);
   vec3 to=cameraPosition-c;float dist=length(to),wild=step(84.,tree.x);
   // Distant ridges are drawn with a coarser mesh that cuts their edge.
   // Averaging as widely as its cells keeps the trees rooted.
   vec2 e=(1.5+dist*.0055)/vec2(P,${inland-seaward}.);
   float around=.25*(textureLod(land,uv+vec2(e.x,0.),0.).r+textureLod(land,uv-vec2(e.x,0.),0.).r+textureLod(land,uv+vec2(0.,e.y),0.).r+textureLod(land,uv-vec2(0.,e.y),0.).r)+lift();
   c.y=mix(c.y,min(c.y,around),wild)-tree.z*mix(.03,kind>6.5?.34:.26,wild);
   face=normalize(vec3(to.x,0.,to.z));
   vec3 side=vec3(face.z,0.,-face.x);
   float far=mix(3100.,1700.,wild),size=tree.z*smoothstep(far,far*.8,dist),turn=id>.5?1.:-1.;
   // The breeze moves the crowns, not the trunks.
   float sway=sin(uTime*1.3+tree.y*.31+tree.x)*.012*position.y*position.y;
   wp=c+side*((position.x+sway)*size*(kind>6.5?1.7:1.))+vec3(0.,position.y*size,0.);
   card=(vec2(mod(kind,${columns}.),floor(kind/${columns}.))+vec2(.5+position.x*turn*.98,.01+position.y*.98))/vec2(${columns}.,${rows}.);
   // A tree in a gully sees no more sky than the ground around it.
   float shade=textureLod(light,uv,2.).g,bare=textureLod(colour,uv,3.).a;airy=mix(1.,min(1.,bare*bare*1.25),wild);
   tint=vec4(shade,id,kind,turn);
   if(dist>far){gl_Position=vec4(2.,2.,2.,1.);return;}
   breathe(wp);gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
 }`;
const fragment=hdUniforms+hdLib+`
 uniform sampler2D atlas;
 varying vec3 wp,air,clear;varying vec2 card;varying vec4 tint;varying vec3 face;varying float airy;
 void main(){
   vec4 t=texture2D(atlas,card);
   // Keep the average cover when leaves shrink below a pixel.
   float a=t.a*1.25;a=clamp((a-.42)/max(fwidth(a),.02)+.5,0.,1.);
   if(a<.02)discard;
   t.rgb/=max(t.a,.02);
   vec3 v=normalize(cameraPosition-wp);
   vec2 q=t.xy*2.-1.;q.x*=tint.w;
   vec3 n=normalize(vec3(face.z,0.,-face.x)*q.x+vec3(0.,q.y,0.)+face*sqrt(max(.05,1.-dot(q,q))));
   float leaf=smoothstep(.08,.16,t.b),palm=step(tint.z,2.5);
   vec3 k=mix(vec3(.020,.044,.013),vec3(.060,.090,.022),tint.y*tint.y);
   k=mix(k,vec3(.055,.082,.022),palm*.75);
   k=mix(vec3(.115,.095,.075),k,leaf);
   float sky=(.25+.75*t.b)*airy,direct=max(0.,dot(n,uSun)*.7+.3)*smoothstep(.10,.60,t.b);
   float through=pow(hdSat(dot(-v,uSun)*.5+.5),2.5)*leaf*t.b;
   vec3 c=k*(hdAmbient(n)*sky+uSunE*(vec3(.020,.022,.012)*sky+tint.x*(1.-.7*smoothstep(-.10,.55,dot(-v,uSun)))*(direct*.3183+vec3(.24,.27,.08)*through)));
   gl_FragColor=vec4(c*clear+air,a);
 }`;
export function makeForest(env,where,maps,land){
 const atlas=drawAtlas(env.renderer),list=plan(land),g=new T.InstancedBufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute([-.5,0,0,.5,0,0,.5,1,0,-.5,1,0],3));g.setIndex([0,1,2,0,2,3]);
 g.setAttribute('tree',new T.InstancedBufferAttribute(list,4));g.instanceCount=list.length/4;
 const mesh=new T.Mesh(g,new T.ShaderMaterial({uniforms:{...env.u,...where,land:{value:maps.height},light:{value:maps.light},colour:{value:maps.colour},atlas:{value:atlas}},
   vertexShader:vertex,fragmentShader:fragment,side:T.DoubleSide,alphaToCoverage:true}));
 mesh.name='HD trees';mesh.frustumCulled=false;mesh.material.userData.hd=true;
 return mesh;
}
