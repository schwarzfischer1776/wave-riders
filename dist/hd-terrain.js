// The coast to port: beach, shore break, headlands and cliffs.
// hd-land.js erodes the rock. Here the GPU cuts the finer rills, plants the
// forest and bakes the light of the fixed sun, so a frame only looks it up.
import * as T from './three.module.js';
import {hdUniforms,hdLib,pass,target} from './hd-common.js';
import {makeLand,period,inland,seaward} from './hd-land.js';
import {coastLib,coastAir,makeShore,makeMist} from './hd-shore.js';
import {makeForest} from './hd-forest.js';
import {makeLife} from './hd-life.js';

const span=inland-seaward,wide=4096,deep=1024;
const place=`
 const float P=${period}.,LOW=${seaward}.,SPAN=${span}.,TAU=6.2831853;
 // Texture coordinates run along the shore, then inland.
 vec2 onLand(vec2 uv){return vec2(uv.y*SPAN+LOW,uv.x*P);}
`;
const random=`
 vec2 h2(vec2 p){vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
`;
// Height in metres, and what grows there.
const shape=place+random+`
 varying vec2 vUv;
 uniform highp sampler2D grid;uniform sampler2D uNoise;
 layout(location=0) out highp float height;
 layout(location=1) out highp vec4 cover;
 // Cubic B-spline over the eroded grid: height and slope inland and along.
 vec3 rock(vec2 p){
   ivec2 size=textureSize(grid,0);
   vec2 g=vec2(p.y,p.x-LOW)/4.,i=floor(g),f=g-i,e=1.-f;
   vec2 w[4],d[4];
   w[0]=e*e*e/6.;w[1]=(4.-6.*f*f+3.*f*f*f)/6.;w[2]=(4.-6.*e*e+3.*e*e*e)/6.;w[3]=f*f*f/6.;
   d[0]=-e*e*.5;d[1]=(3.*f*f-4.*f)*.5;d[2]=(4.*e-3.*e*e)*.5;d[3]=f*f*.5;
   vec3 r=vec3(0.);
   for(int b=0;b<4;b++)for(int a=0;a<4;a++){
     ivec2 c=ivec2(i)+ivec2(a-1,b-1);
     c.x=(c.x+size.x)%size.x;c.y=clamp(c.y,0,size.y-1);
     float h=texelFetch(grid,c,0).r;
     r+=h*vec3(w[a].x*w[b].y,w[a].x*d[b].y*.25,d[a].x*w[b].y*.25);
   }
   return r;
 }
 // Rills run straight down the slope: sharp ribs, round beds. Blending
 // the waves as phasors keeps the ribs crisp where neighbours disagree.
 // n cells make one period, so the pattern closes on itself.
 vec3 rills(vec2 p,vec2 side,float n){
   vec2 i=floor(p),f=p-i,z=vec2(0.);float total=0.;
   for(int a=-1;a<=2;a++)for(int b=-1;b<=2;b++){
     vec2 o=vec2(a,b),c=i+o;c.y=mod(c.y,n);
     vec2 q=f-o-h2(c+n)*.5;
     float w=exp(-2.2*dot(q,q)),t=dot(q,side)*TAU;
     z+=w*vec2(cos(t),sin(t));total+=w;
   }
   float k=smoothstep(0.,.45,length(z)/total),h=atan(z.y,z.x)*.5;
   return k*vec3(1.27-2.*abs(sin(h)),-TAU*cos(h)*sign(h)*side);
 }
 // Rounded crowns. Returns height and a random number per tree.
 vec2 crowns(vec2 p,float n){
   vec2 i=floor(p),best=vec2(0.);
   for(int a=-1;a<=1;a++)for(int b=-1;b<=1;b++){
     vec2 o=vec2(a,b),c=i+o;c.y=mod(c.y,n);vec2 r=h2(c+n),q=p-i-o-.2-.6*r;
     float id=fract(r.x*7.3+r.y*3.7),h=(.55+.45*id)*sqrt(max(0.,1.-dot(q,q)*(1.5+.9*r.y)));
     if(h>best.x)best=vec2(h,id);
   }
   return best;
 }
 void main(){
   vec2 p=onLand(vUv);
   vec3 b=rock(p);
   float slope=length(b.yz),steep=smoothstep(.30,1.05,slope);
   vec4 wide=texture(uNoise,p.yx*3./P),near=texture(uNoise,p.yx*17./P+.37);
   float h=b.x,n=120.,a=.105,cut=0.;vec2 g=b.yz;
   for(int i=0;i<3;i++){
     vec2 side=normalize(vec2(-g.y,g.x)+1e-4);
     vec3 r=rills(p*n/P,side,n);
     float k=a*slope*P/n*steep*(.55+.9*wide.r);
     h+=r.x*k;g+=r.yz*(k*n/P);cut+=r.x*(i==0?.6:.25);
     n*=2.;a*=.92;
   }
   // Trees hold on up to about 50 degrees, and further in damp gullies.
   float lean=length(g);
   float trees=smoothstep(.30,-.22,.8*(lean-1.15)+.55*cut-1.3*(near.r-.5)-.5*smoothstep(110.,15.,b.x))*smoothstep(34.,48.,p.x);
   vec2 crown=crowns(p*560./P,560.),bush=crowns(p*1240./P,1240.);
   h+=crown.x*trees*(3.+5.*near.a)+bush.x*(1.-trees)*.9*smoothstep(34.,48.,p.x);
   height=h;
   cover=vec4(trees,.5+.5*clamp(cut,-1.,1.),mix(bush.y,crown.y,trees),lean/4.);
 }`;
// The height a shadow reaches above each point. Doubling the step covers
// a kilometre toward the sun in ten draws.
const reach=place+`
 varying vec2 vUv;uniform highp sampler2D from;uniform float run,fall,first;uniform vec2 toSun;
 void main(){
   vec2 uv=vUv+toSun*run/vec2(P,SPAN);
   float far=(uv.y<0.?-99.:textureLod(from,uv,0.).r)-fall*run;
   gl_FragColor=vec4(first>.5?far:max(textureLod(from,vUv,0.).r,far));
 }`;
// Open sky above the surface: horizons in ten directions.
const open=place+`
 varying vec2 vUv;uniform highp sampler2D land;
 float at(vec2 uv){return textureLod(land,uv,0.).r;}
 void main(){
   vec2 e=vec2(2./P,2.6/SPAN);
   float h=at(vUv);
   vec2 g=vec2(at(vUv+vec2(e.x,0.))-at(vUv-vec2(e.x,0.)),at(vUv+vec2(0.,e.y))-at(vUv-vec2(0.,e.y)))/vec2(4.,5.2);
   float dark=0.;
   for(int i=0;i<10;i++){
     float a=float(i)*.62832+.2,top=dot(vec2(cos(a),sin(a)),g);vec2 d=vec2(cos(a),sin(a));
     float base=top/sqrt(1.+top*top),r=3.5;
     for(int j=0;j<8;j++){
       top=max(top,(at(vUv+d*r/vec2(P,SPAN))-h)/r);r*=1.9;
     }
     dark+=max(0.,top/sqrt(1.+top*top)-base);
   }
   gl_FragColor=vec4(1.-dark/10.*1.15);
 }`;
// What the frame reads: direct light, shadow and normal, then colour and
// open sky. Averaging light instead of normals keeps far ribs steady.
const paint=place+random+`
 varying vec2 vUv;
 uniform highp sampler2D land,shade,sky;uniform sampler2D cover,uNoise;uniform vec3 uSun;
 layout(location=0) out highp vec4 light;
 layout(location=1) out highp vec4 colour;
 float at(ivec2 c){ivec2 s=textureSize(land,0);c=ivec2((c.x+s.x)%s.x,clamp(c.y,0,s.y-1));return texelFetch(land,c,0).r;}
 void main(){
   ivec2 c=ivec2(gl_FragCoord.xy);vec2 p=onLand(vUv);
   float h=at(c),cell=SPAN/${deep}.;
   vec2 g=vec2((at(c+ivec2(0,1))-at(c-ivec2(0,1)))/(2.*cell),(at(c+ivec2(1,0))-at(c-ivec2(1,0)))*.5);
   vec3 n=normalize(vec3(g.x,1.,g.y));
   float lit=1.-smoothstep(0.,3.5,textureLod(shade,vUv,0.).r-h);
   vec4 k=texelFetch(cover,c,0);
   vec4 broad=texture(uNoise,p.yx*2./P),mid=texture(uNoise,p.yx*11./P+.2),fine=texture(uNoise,p.yx*67./P+.7);
   float lean=k.a*4.,trees=k.r,id=k.b;
   float d=mod(p.y-3620.+P*.5,P)-P*.5,low=smoothstep(640.,380.,abs(d))*smoothstep(900.,420.,p.x);
   // Grass and fern on the ribs, forest in the hollows.
   float dry=clamp(.25+.9*(broad.r-.45)+.5*(mid.r-.5)+.55*low+.25*(k.g-.5),0.,1.);
   vec3 grass=mix(vec3(.092,.134,.022),vec3(.170,.166,.040),dry);
   vec3 forest=mix(vec3(.024,.056,.016),vec3(.070,.112,.026),id*id)*mix(vec3(1.),vec3(1.35,1.02,.8),low*.8);
   vec3 a=mix(grass*(.75+.5*id),forest,trees);
   // Lava beds: dark basalt with red bands of baked soil between them.
   float bed=h*.052+.6*broad.r+.25*mid.r,seam=smoothstep(.30,.0,abs(fract(bed)-.5))*smoothstep(.35,.62,mid.a);
   vec3 stone=mix(vec3(.105,.092,.078),vec3(.050,.046,.046),fine.r+.3*(mid.g-.4));
   stone=mix(stone,vec3(.180,.090,.052),seam*.7);
   float bare=smoothstep(1.95,2.9,lean+1.4*(mid.r-.5)+.9*(fine.r-.5))*(1.-trees);
   a=mix(a,stone,bare);
   // The trees behind the beach are planted later. Their shade falls here,
   // while lit stays as it is, because the trees read it for themselves.
   float roof=smoothstep(38.,46.,p.x)*smoothstep(104.,84.,p.x)*(.72+.28*smoothstep(.65,.35,mid.b));
   a=mix(a,vec3(.040,.042,.018),roof*.7);
   light=vec4(max(0.,dot(n,uSun))*lit*(1.-.86*roof),lit,n.xz*.5+.5);
   colour=vec4(sqrt(a),textureLod(sky,vUv,0.).r*(1.-.42*roof));
 }`;

// A tile of shrubs and tussocks for near slopes, 41 m wide: slope of the
// relief, its height and a random number per plant.
const tileSize=period/100;
const leafy=random+`
 varying vec2 vUv;uniform sampler2D uNoise;
 vec2 plants(vec2 p,float n,float full){
   vec2 i=floor(p),best=vec2(0.);
   for(int a=-1;a<=1;a++)for(int b=-1;b<=1;b++){
     vec2 o=vec2(a,b),c=mod(i+o,n),r=h2(c+n),s=h2(c*1.7+n+9.);
     if(s.x>full)continue;
     vec2 q=p-i-o-.15-.7*r;float h=(.45+.55*s.y)*sqrt(max(0.,1.-dot(q,q)*(1.7+2.2*s.x)));
     if(h>best.x)best=vec2(h,fract(s.y*7.7));
   }
   return best;
 }
 vec2 relief(vec2 p){
   p=fract(p);
   vec4 a=texture(uNoise,p*2.),b=texture(uNoise,p*vec2(9.,3.)),c=texture(uNoise,p*9.);
   vec2 big=plants(p*15.+(c.rb-.5)*.55,15.,.35+.6*a.r),low=plants(p*37.+(c.br-.5)*.5,37.,.85);
   vec2 h=big*vec2(1.25,1.);if(low.x*.5>h.x)h=vec2(low.x*.5,low.y);
   return vec2(h.x+.30*(b.r-.5)+.24*(c.b-.5)+.10*c.g,h.y);
 }
 void main(){
   const float e=1./512.;
   vec2 h=relief(vUv);
   vec2 g=vec2(relief(vUv+vec2(e,0.)).x-relief(vUv-vec2(e,0.)).x,relief(vUv+vec2(0.,e)).x-relief(vUv-vec2(0.,e)).x)/(2.*e*${tileSize});
   gl_FragColor=vec4(clamp(g,-2.,2.)*.25+.5,clamp(.15+h.x*.6,0.,1.),h.y);
 }`;

function bake(env){
 const {renderer,u}=env,land=makeLand(),old=renderer.getRenderTarget();
 const grid=new T.DataTexture(land.height,land.ns,land.nx,T.RedFormat,T.FloatType);grid.needsUpdate=true;
 const pair=(options,types)=>{
   const t=new T.WebGLMultipleRenderTargets(wide,deep,2,{depthBuffer:false,wrapS:T.RepeatWrapping,...options});
   types.forEach((o,i)=>Object.assign(t.texture[i],o));return t;
 };
 const plain={minFilter:T.NearestFilter,magFilter:T.NearestFilter},fine=renderer.extensions.has('EXT_color_buffer_float');
 const height=pair({},[{format:T.RedFormat,type:fine?T.FloatType:T.HalfFloatType,...plain},{format:T.RGBAFormat,type:T.UnsignedByteType,...plain}]);
 const modern={glslVersion:T.GLSL3};
 pass(shape,{grid:{value:grid},uNoise:u.uNoise},modern).draw(renderer,height);
 // Shadow and sky need half the resolution.
 const half={format:T.RedFormat,type:T.HalfFloatType,wrapS:T.RepeatWrapping};
 let a=target(wide/2,deep/2,half),b=target(wide/2,deep/2,half);
 const sun=u.uSun.value,flat=Math.hypot(sun.x,sun.z),from={value:height.texture[0]};
 const throwing={from,run:{value:0},fall:{value:sun.y/flat},first:{value:1},toSun:{value:new T.Vector2(-sun.z/flat,-sun.x/flat)}};
 const step=pass(reach,throwing);
 for(let i=0,run=5;i<9;i++){
   throwing.run.value=run;throwing.first.value=+!i;
   step.draw(renderer,b);[a,b]=[b,a];from.value=a.texture;if(i)run*=2;
 }
 pass(open,{land:{value:height.texture[0]}}).draw(renderer,b);
 const maps=pair({generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter,anisotropy:8},[{},{}]);
 pass(paint,{land:{value:height.texture[0]},cover:{value:height.texture[1]},shade:{value:a.texture},sky:{value:b.texture},uNoise:u.uNoise,uSun:u.uSun},modern).draw(renderer,maps);
 const leaves=target(512,512,{type:T.UnsignedByteType,wrapS:T.RepeatWrapping,wrapT:T.RepeatWrapping,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter,anisotropy:8});
 pass(leafy,{uNoise:u.uNoise}).draw(renderer,leaves);
 renderer.setRenderTarget(old);
 return {land,leaves:leaves.texture,height:height.texture[0],light:maps.texture[0],colour:maps.texture[1]};
}

// Nested squares of grid around the camera. Every vertex sits still on the
// land and slides onto the next coarser grid before that one takes over.
const cells=32,levels=5,near=430;
const vertex=hdUniforms+hdLib+coastLib+coastAir+`
 attribute vec4 tile;       // metres inland, along the shore, z of its edge, size
 const float LOW=${seaward}.,SPAN=${span}.;
 uniform highp sampler2D land;
 varying vec3 wp;varying vec2 uv_;
 float at(vec2 p){
   vec2 q=vec2(p.y/P,(p.x-LOW)/SPAN)*vec2(${wide}.,${deep}.)-.5,i=floor(q),f=q-i;ivec2 c=ivec2(i);
   int w=${wide}-1,l=clamp(c.y,0,${deep}-1),r=clamp(c.y+1,0,${deep}-1);
   return mix(mix(texelFetch(land,ivec2(c.x&w,l),0).r,texelFetch(land,ivec2((c.x+1)&w,l),0).r,f.x),
     mix(texelFetch(land,ivec2(c.x&w,r),0).r,texelFetch(land,ivec2((c.x+1)&w,r),0).r,f.x),f.y);
 }
 void main(){
   vec2 cell=vec2(${span/1024},1.)*tile.w/${cells}.,g=position.xy;
   vec2 w=vec2(shoreX-tile.x-g.x*cell.x,tile.z-g.y*cell.y);
   float range=${near}.*tile.w/64.,m=smoothstep(.76,.98,length(w-cameraPosition.xz)/range);
   g-=mod(g,2.)*m;
   vec2 p=tile.xy+g*cell;
   // The beach is a mesh of its own. Here the land stays below it.
   float y=at(p)+lift();y=mix(min(y,sand(p.x,p.y))-1.5,y,smoothstep(29.,37.,p.x));
   wp=vec3(shoreX-p.x,y,tile.z-g.y*cell.y);uv_=vec2(p.y/P,(p.x-LOW)/SPAN);
   breathe(wp);
   gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
 }`;
const fragment=hdUniforms+hdLib+`
 uniform sampler2D light,colour,leaves;uniform float shoreX;
 varying vec3 wp,air,clear;varying vec2 uv_;
 void main(){
   vec3 v=cameraPosition-wp;float dist=length(v);v/=dist;
   vec4 a=texture2D(light,uv_),b=texture2D(colour,uv_);
   vec3 n;n.xz=a.ba*2.-1.;n.y=sqrt(max(.02,1.-dot(n.xz,n.xz)));
   // Shrubs, projected along the axis each slope faces most.
   vec3 q=vec3(shoreX-wp.x,wp.y,uv_.x*${period}.)/${tileSize},w=max(abs(n)-vec3(.18,.35,.18),0.);w/=w.x+w.y+w.z+1e-4;
   vec4 e=texture2D(leaves,q.zy),f=texture2D(leaves,q.xy+.37),g=texture2D(leaves,q.zx+.71);
   vec3 bump=vec3(0.,e.y-.5,.5-e.x)*w.x+vec3(.5-f.x,f.y-.5,0.)*w.z+vec3(.5-g.y,0.,.5-g.x)*w.y;
   bump.y=-bump.y;
   vec2 plant=e.ba*w.x+f.ba*w.z+g.ba*w.y;
   vec3 m=normalize(n+vec3(-bump.x,bump.y,-bump.z)*3.2);
   float close=smoothstep(1500.,300.,dist),shade=mix(1.,.30+1.15*plant.x,.45+.55*close);
   vec3 k=b.rgb*b.rgb*mix(vec3(1.),vec3(.72+.62*plant.y,.80+.40*plant.y,.85+.3*plant.y),close)*shade;
   float direct=max(0.,a.r+a.g*(max(dot(m,uSun),0.)-max(dot(n,uSun),0.)));
   // Sunlit slopes and the sea throw some light into the shade.
   // Against the sun they stand as a dark shape, lit by the sky.
   float against=smoothstep(-.10,.55,dot(-v,uSun));direct*=1.-.82*against;
   vec3 col=k*(uSunE*(direct*.3183+vec3(.020,.022,.012)*b.a)+hdAmbient(m)*b.a*b.a*.82);
   // Leaves let light through, so growth glows when seen against the sun.
   float through=pow(hdSat(dot(-v,uSun)*.6+.4),3.);
   col+=k*vec3(1.1,1.15,.35)*uSunE*a.g*through*.10*(1.-.75*against)*hdSat(1.4-n.y);
   gl_FragColor=vec4(col*clear+air,1.);
 }`;

function makeCliffs(env,maps,where){
 const g=new T.InstancedBufferGeometry(),pos=[],idx=[],n=cells+1;
 for(let i=0;i<n;i++)for(let j=0;j<n;j++)pos.push(i,j,0);
 for(let i=0;i<cells;i++)for(let j=0;j<cells;j++){const k=i*n+j;idx.push(k,k+1,k+n,k+n,k+1,k+n+1)}
 g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(idx);
 const list=new Float32Array(4*600),tile=new T.InstancedBufferAttribute(list,4).setUsage(T.DynamicDrawUsage);
 g.setAttribute('tile',tile);
 const mesh=new T.Mesh(g,new T.ShaderMaterial({uniforms:{...env.u,land:{value:maps.height},light:{value:maps.light},colour:{value:maps.colour},leaves:{value:maps.leaves},...where},vertexShader:vertex,fragmentShader:fragment}));
 mesh.name='HD cliffs';mesh.frustumCulled=false;mesh.material.userData.hd=true;
 const frustum=new T.Frustum(),box=new T.Box3(),view=new T.Matrix4(),size=64*2**(levels-1);
 let count=0,travel=0,eye=null,x0=0;
 // s is the distance down-course of the tile's near edge.
 function pick(level,x,s,size){
   const depth=size*span/1024;
   box.min.set(x0-x-depth,-8,travel-s-size);box.max.set(x0-x,480,travel-s);
   if(!frustum.intersectsBox(box))return;
   const dx=Math.max(box.min.x-eye.x,0,eye.x-box.max.x),dz=Math.max(box.min.z-eye.z,0,eye.z-box.max.z);
   if(level&&Math.hypot(dx,dz)<near*2**(level-1)){
     const h=size/2,d=depth/2;
     for(let i=0;i<4;i++)pick(level-1,x+(i>>1)*d,s+(i&1)*h,h);
   }else if(count<600){
     const o=4*count++;list[o]=x;list[o+1]=((s%period)+period)%period;list[o+2]=travel-s;list[o+3]=size;
   }
 }
 // Three calls update() on objects marked isLOD with the camera that is
 // about to draw them, so the tiles always fit the picture.
 const lod=new T.Object3D(),spot=new T.Vector3();lod.isLOD=true;lod.autoUpdate=true;lod.add(mesh);
 lod.update=camera=>{
   eye=spot.setFromMatrixPosition(camera.matrixWorld);x0=where.shoreX.value;count=0;
   frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
   const first=Math.floor((travel-eye.z-3000)/size),last=Math.floor((travel-eye.z+8900)/size);
   for(let i=first;i<=last;i++)pick(levels-1,seaward,i*size,size);
   g.instanceCount=count;tile.clearUpdateRanges();tile.addUpdateRange(0,4*count);tile.needsUpdate=true;
 };
 return {root:lod,update(d){travel=d}};
}

export function makeTerrain(env,group){
 const maps=bake(env),coast=new T.Group();
 const where={shoreX:{value:-179},along:{value:0},lap:{value:0},bank:{value:1},swellSize:{value:1}};
 const cliffs=makeCliffs(env,maps,where),beach=makeShore(env,where,maps),mist=makeMist(env,where),life=makeLife(env,where,maps);
 coast.add(cliffs.root,makeForest(env,where,maps,maps.land),beach,mist.mesh);group.add(coast,life.root);
 return {maps,where,update(f){
   const {r}=f;
   where.along.value=((r.d%period)+period)%period;where.lap.value=Math.floor(r.d/period);
   coast.visible=!r.offshore;life.update(r);
   if(r.offshore)return;
   const height=r.coast.height/1.25;
   where.shoreX.value=r.coast.left-15;
   where.bank.value=Math.max(1,.8*height);where.swellSize.value=Math.min(1.6,.12+.88*height);
   cliffs.update(r.d);mist.update(r.d);
 }};
}
