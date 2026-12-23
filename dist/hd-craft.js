// Realistic surfers, boards and boats, and the shadow they cast. The
// classic rigs stay in charge of every pose. They move to the classic
// layer and drive smooth, skinned stand-ins that only this look draws.
import * as T from './three.module.js';
import {hdUniforms,surfLib,pass} from './hd-common.js';
import {makeSurfer} from './models.js';
import {Ragdoll} from './ragdoll.js';
import {clip,coarser,join} from './hd-sculpt.js';
import {buildFigure,hair,vest,cuff,bind,stumps,readRig,limbs,bindPose,Skeleton,bone,kind} from './hd-figure.js';
import {board} from './hd-gear.js';
import {makeSkinMaterial,Troupe} from './hd-skin.js';
import {makeGore} from './hd-gore.js';
import {makeProps,cut} from './hd-props.js';
import {makeFleet} from './hd-fleet.js';
import {makeLeash} from './hd-leash.js';

const {min,max,abs,floor,sin}=Math;
const lin=(hex,k=1)=>{const c=new T.Color(hex);return [c.r*k,c.g*k,c.b*k]};
// Who draws a mesh: the main camera, or one of the three depth maps.
const seen=1<<2,water=1<<4,self=1<<5,afloat=1<<6;

// Shapes are built once and shared by every renderer.
const shelf=new Map(),keep=(key,make)=>{let v=shelf.get(key);if(!v)shelf.set(key,v=make());return v};
const styles=[{},{rise:.013},{rise:.012,drop:.17,back:12},{rise:.016,curl:2.1},{rise:.018,back:7},{rise:.007,drop:.20,back:6},{rise:.004}];
const fill=(m,k,v)=>{m[k]??=new Float32Array(m.pos.length/3).fill(v);return m};
// Level 0 is for close views, 1 for the chase camera, the rest for a crowd.
// Triangles span two to three pixels at the near end of each range.
const levels=[
 {nz:84,nu:44},{size:.014,nz:46,nu:26},
 {size:.030,nz:24,nu:14,cap:[18,7]},{size:.055,nz:14,nu:8,cap:[10,4]},{size:.130,nz:8,nu:6,fins:false,cap:[6,3]},{size:.250,nz:6,nu:4,fins:false,cap:[5,2]}
];
const curls=[{locks:true,count:1500,sides:4,wide:.60,length:1.18},{locks:true,count:250,sides:3,steps:3,wide:1.55,length:1.1}];
function shape(who,level){
 return keep('surfer '+who+' '+level,()=>{
   const L=levels[level],f=keep('figure '+!level,()=>buildFigure(!level)),style=styles[who];
   const body=keep('body '+!level,()=>join(...[f.skin,f.shorts].map(m=>fill(m,'side',1))));
   const cap=o=>fill(hair(f.where,o),'side',1),parts=[level?keep('body '+level,()=>coarser(body,L.size)):body,keep('board '+level,()=>board({pad:level<2,...L}))];
   if(L.cap)parts.push(cap({...style,nu:L.cap[0],nv:L.cap[1]}));else parts.push(cap({...style,bumps:.3}),keep('locks '+level,()=>cap(curls[level])));
   if(level<2&&!who)parts.push(cuff(f.skin,f.B));
   // The ends of severed limbs come last, so a whole body can skip them.
   const whole=parts.reduce((n,m)=>n+m.idx.length,0);if(level<2)parts.push(keep('stumps',()=>stumps(f.B)));
   const g=pack(parts,f.B);Object.assign(g.userData,{whole,cull:level>0});return g;
 });
}
// A driver for the boats: no board, hands closed, a vest over the suit.
function sailor(level){
 return keep('sailor '+level,()=>{
   const L=levels[level],f=keep('figure '+!level,()=>buildFigure(!level));
   const body=keep('sailor body '+!level,()=>{const skin=f.driver();return join(...[skin,f.shorts,vest(skin,f.B)].map(m=>fill(m,'side',1)))});
   const cap=o=>fill(hair(f.where,o),'side',1),trunk=level?coarser(body,L.size):body;
   const g=pack(L.cap?[trunk,cap({nu:L.cap[0],nv:L.cap[1]})]:[trunk,cap({bumps:.3}),keep('locks '+level,()=>cap(curls[level]))],f.B);g.userData.cull=level>0;return g;
 });
}
// Arms for the rider's own view. A hand is sculpted finer than that view
// needs, and triangles of two pixels shade slowly.
const sleeves=()=>keep('arms',()=>{const f=keep('figure true',()=>buildFigure(true));return pack([coarser(clip(fill(f.skin,'side',1),x=>.34-abs(x)),.0052)],f.B)});
// The weights depend only on the place in the body, so a part that all
// surfers share is bound once.
const ties=new WeakMap();
function pack(parts,B){
 const tied=parts.map(p=>{let t=ties.get(p);if(!t)ties.set(p,t=bind(p,B));return t}),m=join(...parts);
 const n=m.pos.length/3,g=new T.BufferGeometry(),nor=new Int16Array(4*n),trait=new Uint8Array(4*n),bones=new Uint8Array(4*n),weights=new Uint8Array(4*n);
 let o=0;for(const t of tied){bones.set(t.bones,o);weights.set(t.weights,o);o+=t.bones.length}
 for(let v=0;v<n;v++){
   for(let i=0;i<3;i++)nor[4*v+i]=Math.round(m.nor[3*v+i]*32767);
   trait[4*v]=m.open[v]*255;trait[4*v+1]=min(1,max(0,m.seam[v]))*255;trait[4*v+2]=m.part[v]*20;trait[4*v+3]=(m.part[v]===kind.flesh?1:m.side[v])*255;
 }
 g.setAttribute('position',new T.BufferAttribute(m.pos,3));g.setAttribute('normal',new T.BufferAttribute(nor,4,true));
 g.setAttribute('trait',new T.BufferAttribute(trait,4,true));
 g.setAttribute('bones',new T.BufferAttribute(bones,4));g.setAttribute('weights',new T.BufferAttribute(weights,4,true));
 g.setIndex(new T.BufferAttribute(n<65536?Uint16Array.from(m.idx):m.idx,1));
 return g;
}

// Colours of one surfer: skin and lost arms, top and its type, shorts and
// their pattern, board and its pattern, hair and its style.
const tones=[[.62,.40,.28],[.42,.225,.135],[.20,.100,.062],[.55,.33,.215],[.32,.165,.10],[.68,.46,.35]];
const hairs=[[.018,.012,.009],[.075,.040,.022],[.21,.115,.045],[.33,.21,.09],[.10,.035,.014],[.030,.020,.015]];
// The wave is dark, so the others wear shirts and boards that show from
// afar. Dark shorts on a bare back and a red board belong to the player.
const bright=[0xe8a21c,0xe9e3d4,0xe2632a,0x2aa3c4,0x9cc53b,0xef7d9a,0x59c7c0,0xf0d040];
// Shorts under a vest are plain and dark, as most are.
const dull=[0x0c1c33,0x15181d,0x2b2f38,0x22384f,0x3d3a33];
const paint=[0xf2b51f,0x0f93a0,0x3f74dc,0x8bbf3a,0xf1ead9,0xef7d9a,0x59c7c0,0xf08a24,0x7d5bd0];
export function look(id,skin,out=new Float32Array(20)){
 const put=(o,c,w)=>{out[o]=c[0];out[o+1]=c[1];out[o+2]=c[2];out[o+3]=w};
 if(!skin){
   put(0,[.405,.208,.124],0);put(4,[0,0,0],0);put(8,[.0105,.0155,.030],0);put(12,[.60,.012,.014],0);put(16,[.060,.032,.016],0);
   return out;
 }
 let s=Math.imul((id|0)+17,2654435761)>>>0;const R=()=>{s=Math.imul(s^s>>>15,2246822519)>>>0;s=(s^s>>>13)>>>0;return s/4294967296},of=a=>a[floor(R()*a.length)];
 const tone=of(tones).map(v=>v*(.92+.16*R())),dark=tone[0]<.25,shirt=lin(of(bright),.9),top=R(),vest=top>=.22&&top<=.88;
 put(0,tone,0);
 put(4,shirt,top<.22?0:top<.55?1:top<.88?2:top<.95?3:4);
 // A coloured hem, blotches, stripes or none.
 const cut=R();put(8,top>.88?lin(0x15181d):vest?lin(of(dull),.75):lin(of(bright),.8),top>.88||cut<.3?1:cut<.55?2:cut<.68?3:4);
 put(12,lin(of(paint),.85),1+floor(R()*6));
 put(16,dark?hairs[0]:of(hairs),0);
 return out;
}
// A wreck: the limbs of a fall and the classic meshes they carry.
const limbOf={upper:'Arm',fore:'Forearm',hand:'Forearm',thigh:'Leg',shin:'Shin',foot:'Shin'},boneOf={upper:bone.elbow,fore:bone.fore,hand:bone.hand,thigh:bone.thigh,shin:bone.shin,foot:bone.foot};
const meshOf={upper:'Sleeve and upper arm',fore:'Forearm',hand:'Hand',thigh:'Shorts and thigh',shin:'Shin',foot:'Bare foot'};
const wrecks=new WeakMap();
function dissect(g){
 let w=wrecks.get(g);if(w)return w;
 const links=[],limb={};for(const c of g.children)limb[c.name]=c;
 // A replay shows a torn off arm alone. Its pose needs the rest, unseen.
 if(!limb.Rider){
   const who=g.children[0].children[0].geometry.userData.surfer;
   for(const c of new Ragdoll(who?makeSurfer(who,true):makeSurfer()).group.children)if(!limb[c.name]){c.visible=false;limb[c.name]=c}
 }
 const find=(l,name,b)=>{const m=limb[l].children.find(c=>c.name===name);links.push({limb:limb[l],mesh:m,bone:b});return m};
 const parts={board:find('Shortboard','Sunburst shortboard',bone.board),chest:find('Rider','Sun and swell jersey',bone.chest),pelvis:find('Pelvis','Board shorts',bone.pelvis),head:find('Head','Windswept hair',bone.head),
   side:[' R',' L'].map((s,i)=>{const r={};for(const k of limbs)r[k]=find(limbOf[k]+s,meshOf[k],boneOf[k]+i*bone.left);return r})};
 w={parts,links,limb,sides:[' R',' L'].map(s=>['Arm','Forearm','Leg','Shin'].map(k=>limb[k+s])),who:parts.chest.geometry.userData.surfer??0};
 wrecks.set(g,w);return w;
}
const isFall=g=>g.visible&&(g.children[0]?.name==='Shortboard'||g.userData.id==='arm');
const stain={jersey:.62,collar:.80,core:1,shorts:.62,leg:.85,joint:.85,face:.72,spatter:.30,deck:.45};

// Most of the wave lies in its own shade, so a rider in the air throws no
// shadow there. The sky he hides from the water right below him still tells
// how high he is and where he comes down.
const shadeVertex=hdUniforms+surfLib+`
 uniform vec4 spot;uniform vec2 span;varying vec2 at;
 void main(){
   at=position.xy;vec2 q=at*span;
   vec4 w=vec4(spot.x+q.x*spot.w+q.y*spot.z,0.,spot.y+q.x*spot.z-q.y*spot.w,1.);
   w.y=hdLevel(vec2(w.x,uTravel-w.z))+.03;
   vec4 e=viewMatrix*w;e.xyz*=1.-.05/max(.3,length(e.xyz));
   gl_Position=projectionMatrix*e;
 }`;
const shadeFragment=`uniform vec2 tone;varying vec2 at;
 void main(){float a=tone.x*(1.-smoothstep(tone.y,1.,length(at)));if(a<.004)discard;gl_FragColor=vec4(0.,0.,0.,a);}`;
function makeShade(env,group){
 const own={spot:{value:new T.Vector4()},span:{value:new T.Vector2()},tone:{value:new T.Vector2()}};
 // It only darkens. The cover of the water in the picture stays as it is.
 const m=new T.Mesh(new T.PlaneGeometry(2,2,10,14),new T.ShaderMaterial({uniforms:{...env.u,...own},vertexShader:shadeVertex,fragmentShader:shadeFragment,
   transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.CustomBlending,blendSrc:T.ZeroFactor,blendDst:T.OneMinusSrcAlphaFactor,blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneFactor}));
 m.name='HD shade below the rider';m.material.userData.hd=true;m.frustumCulled=false;m.renderOrder=.5;m.layers.mask=seen;group.add(m);
 return r=>{
   m.visible=!(r.crashAge>=0);if(!m.visible)return;
   const sea=r.offshore,air=max(0,r.air||0),far=min(1,air/.8),a=sea?Math.atan(r.vx/max(9,r.speed))*.9:r.boardAngle;
   const slope=(r.surface(r.x+.4,r.d,r.t)-r.surface(r.x-.4,r.d,r.t))/.8,wide=1+.09*air;
   own.spot.value.set(r.x,0,sin(a),Math.cos(a));
   own.span.value.set((sea?1.5:.82)*wide/Math.hypot(1,slope),(sea?3.3:1.55)*wide);
   own.tone.value.set((.30+.52*far)/(1+.06*air)*max(.1,1-10*(r.sink||0)),.45-.20*far);
 };
}

export function makeCraft(env,group,world){
 const {renderer,u}=env,blank=u.uCastTex.value,mat=()=>({value:new T.Matrix4()});
 // GL takes flat values from the last corner of a triangle and Metal from
 // the first, so every draw with one would sort its corners anew. Mine are
 // equal in all three, or only compared, and no other shader has any.
 const corner=renderer.getContext().getExtension('WEBGL_provoking_vertex');corner?.provokingVertexWEBGL(corner.FIRST_VERTEX_CONVENTION_WEBGL);
 const shared={uCastPass:{value:0},uSeeTex:{value:blank},uSeeMat:mat(),uSeeLens:{value:new T.Vector2()},uClear:{value:1}};
 // The tight shadow map belongs to the rider and to a body in the water.
 const own={uOwnTex:{value:blank},uOwnMat:mat(),uOwnOn:{value:0},uSolid:{value:1}},plain={...own,uOwnOn:{value:0},uSolid:{value:1}};
 const still={uReal:{value:new Float32Array(8*bone.count)},uRig:mat(),uFade:{value:1}};
 const actor=(shapes,{skeleton=new Skeleton(),room=1,light=plain,ghost=false,mode=0,more={}}={})=>{
   const o={...light,...still,uBone:{value:skeleton.data},uPiece:{value:skeleton.piece},uStain:{value:new Float32Array(bone.count)},...more},dip={value:0};
   const t=new Troupe(group,shapes,room,makeSkinMaterial(env,shared,o,mode),ghost&&makeSkinMaterial(env,shared,{...o,uFade:dip},1));
   // One figure: its own level for the camera, a plainer one below the
   // surface and in the maps, where little of it can be told apart.
   let l=0,s=0,d=0,front=0,sunny=0;const mask=i=>(i===l?front:0)|(i===s?sunny:0)|(i===d?afloat:0);
   const show=(at,matrix,look,shown,wet,extra=0,cut=false)=>{
     l=at;s=max(1,l);d=l?max(2,l):1;front=shown?seen:0;sunny=self|extra;
     t.add(l,matrix,look,cut);if(s!==l)t.add(s,matrix,look,cut);if(d!==s&&d!==l)t.add(d,matrix,look,cut);
     t.end(mask,wet&&d);
   };
   return Object.assign(t,{skeleton,dip,show,stain:o.uStain.value});
 };
 // The player.
 const rig=readRig(world.hero[0]),player=actor([0,1,2,3,4,5].map(l=>shape(0,l)),{light:own,ghost:true}),heroLook=look(0,0);

 // Traffic: one pose per classic skin, drawn as instances by distance.
 // A light copy of the nearest ones throws their shadows.
 const crowd=[],shade=[],sway=[];
 for(let skin=1;skin<7;skin++){
   const skeleton=new Skeleton(),rig=makeSurfer(skin,true);sway[skin]={skeleton,pose:rig.userData.pose,parts:readRig(rig)};
   crowd[skin]=actor([1,2,3,4,5].map(l=>shape(skin,l)),{skeleton,room:96});
   shade[skin]=actor([shape(skin,3)],{skeleton,room:16});
 }
 // They keep their balance about the classic stance, each skin in its own
 // time. The clock of the ride makes a replay show the same again.
 function balance(t){
   for(let i=1;i<7;i++){
     const {skeleton,pose,parts}=sway[i],a=t*(.75+.06*i)+2.1*i;
     pose(.4*sin(7*i)+.13*sin(a)+.06*sin(2.3*a),.22+.10*sin(1.6*a+i),0,.8*t+i);
     skeleton.primary(parts).derive();
   }
 }
 const looks=new Map(),lookOf=(id,skin)=>{
   let l=looks.get(id);if(!l){if(looks.size>900)looks.clear();looks.set(id,l=look(id,skin))}
   return l;
 };

 // Bodies in the water, live and in replays. Each needs its own pose.
 const dolls=[],rest=bindPose(),tmp=new T.Vector3(),tmp2=new T.Vector3(),at=new T.Vector3(),place=new T.Matrix4(),trim=new T.Matrix4().makeRotationX(.024);
 function doll(who){
   let d=dolls.find(d=>!d.busy&&d.who===who);
   if(!d){d=actor([0,1,2,3,4,5].map(l=>shape(who,l)),{ghost:true});d.who=who;d.body=new T.Vector3();dolls.push(d)}
   d.busy=true;return d;
 }
 const loose=(k,a,b,o,m=1)=>{
   tmp.set(o[0]*m,o[1],o[2]).applyQuaternion(k.q[a]).add(k.p[a]);tmp2.set(o[0]*m,o[1],o[2]).applyQuaternion(k.q[b]).add(k.p[b]);
   return tmp.distanceToSquared(tmp2)>.0020;
 };
 const cutOff=(limb,id,whole,cut)=>!limb.visible?-1:cut?id:whole;
 function poseFall(g,d){
   const {parts,links,limb,sides}=dissect(g),k=d.skeleton,{q,p,piece}=k;
   k.primary(parts);
   for(const {limb:l,bone:b} of links){q[b].premultiply(l.quaternion);p[b].applyQuaternion(l.quaternion).add(l.position)}
   // A joint has come apart once its two ends no longer meet.
   const chest=piece[bone.chest]=piece[bone.waist]=piece[bone.neck]=limb.Rider.visible?0:-1,head=limb.Head;
   tmp.set(0,.397,-.023).applyQuaternion(parts.chest.quaternion).multiplyScalar(-.23).add(parts.head.position).applyQuaternion(head.quaternion).add(head.position);
   tmp2.set(0,.5607,-.0177).applyQuaternion(q[bone.chest]).add(p[bone.chest]);
   piece[bone.head]=cutOff(head,1,chest,tmp.distanceToSquared(tmp2)>.0020);
   const hips=piece[bone.pelvis]=cutOff(limb.Pelvis,2,chest,loose(k,bone.chest,bone.pelvis,[0,0,0]));
   for(let i=0;i<2;i++){
     const o=i*bone.left,m=i?-1:1,[A,F,L,S]=sides[i];
     const arm=cutOff(A,3+i,chest,chest<0||loose(k,bone.chest,bone.elbow+o,rest.upper.o,m)),fore=cutOff(F,5+i,arm,arm<0||loose(k,bone.elbow+o,bone.fore+o,rest.fore.o,m));
     const leg=cutOff(L,7+i,hips,hips<0||loose(k,bone.pelvis,bone.thigh+o,rest.thigh.o,m)),shin=cutOff(S,9+i,leg,leg<0||loose(k,bone.thigh+o,bone.shin+o,rest.shin.o,m));
     piece[bone.upper+o]=piece[bone.elbow+o]=arm;piece[bone.fore+o]=piece[bone.wrist+o]=piece[bone.hand+o]=fore;piece[bone.thigh+o]=leg;piece[bone.shin+o]=piece[bone.foot+o]=shin;
   }
   piece[bone.board]=limb.Shortboard.visible?12:-1;
   // What is gone stays beside the rest. The skin that led to it is cut off
   // after a fraction of its length, and an arm may be lost far behind.
   const near=links.find(l=>l.bone!==bone.board&&piece[l.bone]>=0)?.bone;
   if(near!==undefined)for(const {bone:b} of links)if(piece[b]<0){q[b].copy(q[near]);p[b].copy(p[near])}
   k.derive();
   const S=d.stain;S.fill(0);if(!g.userData.injury)return;
   for(const {mesh,bone:b} of links){const n=mesh.material.name;S[b]=n.startsWith('Blood on ')?stain[n.slice(9)]??0:0}
   S[bone.waist]=max(S[bone.chest]*.9,S[bone.pelvis]*.5);S[bone.neck]=max(S[bone.chest]*.8,S[bone.head]*.8);
   for(const o of [0,bone.left]){S[bone.upper+o]=S[bone.elbow+o];S[bone.wrist+o]=S[bone.fore+o]}
 }

 // Shadow maps: a wide one for the water, a tight one for the rider.
 const dim=[];
 const lamp=new T.OrthographicCamera(-1,1,1,-1,0,1);
 // Three compiles the fog and the number of lights into every program. With
 // the same set as the main scene the depth maps need none of their own.
 const stage=new T.Scene();stage.fog=new T.FogExp2(0,0);stage.children.push(group);
 for(const l of [new T.DirectionalLight(0xffffff,0),new T.LightProbe()]){l.matrixAutoUpdate=false;group.add(l);dim.push(l)}
 const map=(w,h)=>{const t=new T.WebGLRenderTarget(w,h,{minFilter:T.NearestFilter,magFilter:T.NearestFilter});t.depthTexture=new T.DepthTexture(w,h,T.UnsignedIntType);return t};
 // The wide one keeps depth as a filtered colour. hdCast() asks at each of
 // its four points only whether something stands in the sun, so the edge
 // of a plain depth map would fall on the water as steps. The rider is
 // stamped in from the tight map instead: across his outline the depth
 // rises steadily through that of the water below, which gives a soft,
 // even edge at any angle. Green keeps the depth of the rider himself, so
 // that a reader can undo the ramp and get the exact share of shadow.
 const white=new T.Color(1,1,1),clear=new T.Color();
 const wide=new T.WebGLRenderTarget(2048,1024,{type:T.HalfFloatType,format:T.RGFormat,minFilter:T.LinearFilter,magFilter:T.LinearFilter}),tight=map(640,640),sunward=new T.Vector3(),
   size=new T.Vector4(),box=new T.Vector4(),spot=new T.Vector3(),side=new T.Vector3(),
   stamp=pass(hdUniforms+surfLib+`varying vec2 vUv;uniform sampler2D map;uniform vec4 size,box;uniform vec3 spot,side;
     void main(){
       vec2 e=.0062/size.xy;float c=0.,z=1.;
       for(int j=-3;j<4;j++)for(int i=-3;i<4;i++){
         float a=texture2D(map,vUv+vec2(i,j)*e).r;
         if(a<1.){c+=float((4-abs(i))*(4-abs(j)));z=min(z,a);}
       }
       c/=256.;if(c<=0.)discard;
       vec2 q=(vUv-.5)*size.xy;float far=z*size.w-size.z;
       vec3 p=spot+side*q.x+cross(uSun,side)*q.y-uSun*far;
       float drop=max(.03,p.y-hdLevel(vec2(p.x,uTravel-p.z)))/uSun.y;
       gl_FragColor=vec4(far+box.x+drop*(c>.5?2.-2.*c:4.-6.*c),far+box.x,0.,0.)/box.y;
     }`,{...u,map:{value:null},size:{value:size},box:{value:box},spot:{value:spot},side:{value:side}}),toUnit=new T.Matrix4().set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1);
 function depths(target,camera,pass=1){
   const old=renderer.getRenderTarget();
   const a=renderer.getClearAlpha();renderer.getClearColor(clear);renderer.setClearColor(white,1);
   shared.uCastPass.value=pass;renderer.setRenderTarget(target);renderer.clear();renderer.render(stage,camera);renderer.setRenderTarget(old);shared.uCastPass.value=0;
   renderer.setClearColor(clear,a);
 }
 function shoot(target,casters,centre,halfW,halfH,ahead,behind,matrix,slack,pass){
   sunward.copy(u.uSun.value);
   lamp.position.copy(centre).addScaledVector(sunward,ahead);lamp.up.set(0,1,0);lamp.lookAt(centre);
   lamp.left=-halfW;lamp.right=halfW;lamp.top=halfH;lamp.bottom=-halfH;lamp.near=0;lamp.far=ahead+behind;lamp.layers.mask=casters;
   lamp.updateProjectionMatrix();lamp.updateMatrixWorld();
   matrix.multiplyMatrices(lamp.projectionMatrix,lamp.matrixWorldInverse).premultiply(toUnit);
   // hdCast() allows .004 of the depth range. Trade that for centimetres.
   matrix.elements[14]+=.004-slack/(ahead+behind);
   depths(target,lamp,pass);
 }
 const frameOf=new T.Vector4();
 function imprint(centre,halfW,halfH,reach,wideW,wideH,ahead,behind){
   size.set(2*halfW,2*halfH,reach,2*reach);box.set(ahead,ahead+behind,0,0);spot.copy(centre);side.set(-u.uSun.value.z,0,u.uSun.value.x).normalize().multiplyScalar(-1);
   stamp.uniforms.map.value=tight.depthTexture;
   const {width:w,height:h}=wide,x=halfW/wideW,y=halfH/wideH;
   frameOf.copy(wide.viewport);wide.viewport.set(w*(1-x)/2,h*(1-y)/2,w*x,h*y);
   stamp.draw(renderer,wide);wide.viewport.copy(frameOf);stamp.uniforms.map.value=null;
 }

 // How far a body reaches below the surface, for the look through it.
 const probes=[[bone.hand,.80,.02,-.36],[bone.hand+bone.left,-.80,.02,-.36],[bone.foot,.40,-.76,-.2],[bone.foot+bone.left,-.40,-.76,-.2],[bone.head,0,.65,0],[bone.pelvis,0,-.05,0],
   [bone.board,0,.05,-1.1],[bone.board,0,.05,1.1],[bone.board,.25,.05,.1],[bone.board,-.25,.05,.1]].map(([b,...p])=>({b,o:new T.Vector3(...p)}));
 function sink(r,actor,m){
   let deep=0;const {q,p,piece}=actor.skeleton;
   for(const {b,o} of probes)if(piece[b]>=0){tmp2.copy(o).applyQuaternion(q[b]).add(p[b]).applyMatrix4(m);deep=max(deep,r.surface(tmp2.x,r.d-tmp2.z,r.t)-tmp2.y)}
   actor.dip.value=min(1,max(0,(deep-.008)/.014));return actor.dip.value>0;
 }
 // The nearest part of every floating body as the camera sees it, on a
 // crop of the screen. Without it a submerged leg shows through the board.
 const eye=new T.Camera(),near=map(768,512),crop=new T.Matrix4(),bodies=[],spheres=Array.from({length:16},()=>new T.Sphere(new T.Vector3(),1.75));
 eye.layers.mask=afloat;eye.matrixAutoUpdate=eye.matrixWorldAutoUpdate=false;
 function peek(camera){
   const e=camera.projectionMatrix.elements;let x0=1,x1=-1,y0=1,y1=-1;
   for(const b of bodies){
     const c=tmp.copy(b.center).applyMatrix4(camera.matrixWorldInverse),w=-c.z,R=b.radius;
     if(w<-R)continue;
     if(w<R*1.3){x0=y0=-1;x1=y1=1;break}
     const x=(e[0]*c.x+e[8]*c.z)/w,y=(e[5]*c.y+e[9]*c.z)/w,rx=e[0]*R/(w-R),ry=e[5]*R/(w-R);
     x0=min(x0,x-rx);x1=max(x1,x+rx);y0=min(y0,y-ry);y1=max(y1,y+ry);
   }
   x0=max(-1,x0);x1=min(1,x1);y0=max(-1,y0);y1=min(1,y1);if(x1<=x0||y1<=y0)return;
   const a=2/(x1-x0),b=2/(y1-y0);
   crop.set(a,0,0,-a*(x0+x1)/2,0,b,0,-b*(y0+y1)/2,0,0,1,0,0,0,0,1);
   eye.projectionMatrix.multiplyMatrices(crop,camera.projectionMatrix);eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
   eye.matrixWorld.copy(camera.matrixWorld);eye.matrixWorldInverse.copy(camera.matrixWorldInverse);
   shared.uSeeMat.value.multiplyMatrices(eye.projectionMatrix,eye.matrixWorldInverse);shared.uSeeLens.value.set(e[10],e[14]);
   depths(near,eye);
 }

 const props=makeProps({env,group,world,actor,own,shape,sleeves,look:heroLook,rider:player.skeleton,seen}),gore=makeGore(env,group,world);
 const leash=makeLeash(actor,seen,afloat),below=makeShade(env,group);
 let fleet=null;
 const frustum=new T.Frustum(),both=new T.Matrix4(),ball=new T.Sphere(new T.Vector3(),1.9);
 const visible=(p,radius)=>{ball.center.copy(p);ball.radius=radius;return frustum.intersectsSphere(ball)};
 const hide=o=>{o.layers.mask=2},ids=new WeakMap(),none=()=>0,shown=()=>seen,shaded=()=>water,falls=[];let frame=null,hurt=false,scale=1,lens=null;
 // Level of detail from the pixels that a metre covers at p.
 const level=p=>{const k=scale/max(.3,lens.position.distanceTo(p));return k>170?0:k>75?1:k>38?2:k>16?3:k>7?4:5};
 // Bodies that touch the water take part in the map behind peek().
 const afoot=(c,radius)=>{if(bodies.length>=spheres.length)return false;const s=spheres[bodies.length];s.center.copy(c);s.radius=radius;bodies.push(s);return true};
 const float=(c,actor,m)=>sink(frame.r,actor,m)&&afoot(c,1.75);
 // Which surfer a live wreck belongs to. Copies in a replay share its geometry.
 function owner(r,g){
   const m=dissect(g).parts.chest.geometry,hit=r.strikes?.find(h=>h.fall.group===g)??r.armLosses?.find(l=>l.fall.group===g);
   if(hit?.id!==undefined)ids.set(m,hit.id);
   return ids.get(m);
 }
 return {
   remove(){gore.remove()},
   update(f){
     frame=f;for(const l of dim)l.layers.mask=water|self|afloat;
     world.hero[0].traverse(hide);world.hero[1].traverse(hide);
     if(f.r.offshore)return;
     const k=player.skeleton;hurt=false;
     for(let i=0;i<2;i++){const o=i*bone.left,gone=rig.side[i].upper.visible?0:-1;hurt||=gone<0;for(let b=bone.upper;b<=bone.hand;b++)k.piece[b+o]=gone}
     k.primary(rig).derive();
   },
   // Choose what to draw, then render the maps behind hdCast() and the
   // rider's own shadow before the main image.
   cast(scene,camera){
     if(!frame)return;
     const {r}=frame,sea=r.offshore,rider=world.hero[0],riding=!sea&&!(r.crashAge>=0);
     both.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);frustum.setFromProjectionMatrix(both);
     renderer.getDrawingBufferSize(at);scale=at.y/2*camera.projectionMatrix.elements[5];lens=camera;
     let focus=null,tied=false;bodies.length=0;
     player.begin();
     if(riding){
       rider.updateMatrix();tmp.copy(rider.position);tmp.y+=.6;
       const l=level(tmp),wet=rider.visible&&float(tmp,player,rider.matrix);
       player.show(l,rider.matrix,heroLook,rider.visible,wet,0,hurt);
       leash.pose(frame,player.skeleton,rider.matrix,rider.visible&&l<3);tied=true;
       focus=at.copy(rider.position);focus.y+=.7;
       const f=world.fades?.[0];own.uSolid.value=f&&f.mesh.material===f.fade?f.fade.opacity:1;
     }else player.end(none);

     for(let s=1;s<7;s++){crowd[s].begin();shade[s].begin()}
     if(!sea){
       const pool=world.others[0];let n=0;balance(r.t);
       for(const o of r.traffic){
         const z=r.d-o.s;if(z>9||z<-280||abs(o.x-r.x)>155)continue;
         const item=pool[n++];if(!item?.visible)continue;
         const m=item.children[0],skin=o.skin||1;if(m.layers.mask!==2)m.layers.mask=2;
         tmp.copy(item.position);tmp.y+=.7;
         const nearby=item.position.distanceToSquared(rider.position)<260,open=visible(tmp,1.9);
         if(!open&&!nearby)continue;
         const paints=lookOf(o.id??o.skin,skin);paints[3]=r.goreEnabled===false?0:o.lostArms||0;
         // The classic boards hover. Here they plane, fins down, on the tail.
         item.updateMatrix();place.multiplyMatrices(item.matrix,trim);place.elements[13]-=.113;
         if(open)crowd[skin].add(max(0,level(tmp)-1),place,paints);
         if(nearby)shade[skin].add(0,place,paints);
       }
     }
     for(let s=1;s<7;s++){crowd[s].end(shown);shade[s].end(shaded)}

     falls.length=0;for(const d of dolls){d.busy=false;d.hide()}
     if(!sea){
       if(world.liveEffects.visible)for(const root of world.liveEffects.children)if(root.visible)for(const g of root.children)if(isFall(g))falls.push([g,root.position.z+g.position.z,owner(r,g)]);
       if(world.reviewGroup)for(const g of world.reviewGroup.children)if(isFall(g))falls.push([g,g.position.z,g.userData.owner??g.userData.id??owner(r,g)]);
       for(const [g,z,id] of falls){
         const {limb,who}=dissect(g),d=doll(who),c=d.body.copy(limb.Rider.visible?limb.Rider.position:g.children.find(l=>l.visible)?.position??limb.Rider.position);c.z+=z;
         g.traverse(hide);poseFall(g,d);place.makeTranslation(0,0,z);
         const l=level(c),within=!limb.Head.visible&&limb.Rider.visible,hers=who?lookOf(id??-who,who):heroLook;hers[3]=within?-1:0;
         // A first-person fall looks out of a head that is not drawn. Nobody
         // sees his own neck either.
         if(within)d.skeleton.piece[bone.head]=d.skeleton.piece[bone.neck]=-1;
         const wet=float(c,d,place);
         const mine=!who&&limb.Rider.visible&&!focus;if(mine)focus=at.copy(c);
         // Its pieces drift some metres apart.
         d.begin();d.show(l,place,hers,visible(c,5),wet,mine?0:water,true);hers[3]=0;
         if(!who&&!tied){leash.pose(frame,d.skeleton,place,l<3);tied=true}
       }
     }
     if(!tied)leash.pose(frame,player.skeleton,place,false);
     props.pose(frame,camera,r);gore.pose(r);below(r);
     // High Seas brings its own cast, built on the first visit.
     let ship=null;
     if(sea){
       fleet??=makeFleet({env,group,world,shared,own,plain,actor,sailor,look,cut,seen,water,self,afloat});
       ship=fleet.pose(r,camera,level,visible,afoot);if(ship){focus=at.copy(ship.position);focus.y+=.45}
     }else fleet?.hide();

     // The rider stays fixed in the maps, so the shadow cannot crawl.
     for(const o of [own,plain]){o.uOwnOn.value=0;o.uOwnTex.value=blank}
     shared.uSeeTex.value=u.uCastTex.value=blank;u.uCastOn.value=0;shared.uClear.value=frame.clearance;
     if(focus){
       const drop=max(3,(at.y-r.surface(at.x,r.d-at.z,r.t)+1.3)/u.uSun.value.y*1.35);
       const w=sea?2.35:1.45,h=sea?1.75:1.45,reach=sea?3:2,behind=max(13,drop);
       shoot(wide,water,at,14,7,13,behind,u.uCastMat.value,.035);
       shoot(tight,self,at,w,h,reach,reach,own.uOwnMat.value,.018,riding&&!rider.visible?2:1);
       imprint(at,w,h,reach,14,7,13,behind);
       own.uOwnTex.value=tight.depthTexture;own.uOwnOn.value=1;
       if(!riding&&!sea)plain.uOwnOn.value=1;
       u.uCastTex.value=wide.texture;u.uCastOn.value=1;
     }
     if(bodies.length){peek(camera);shared.uSeeTex.value=near.depthTexture}
   }
 };
}
