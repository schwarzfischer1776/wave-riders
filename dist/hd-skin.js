// How people, boards and boats look: one shader for wet skin, cloth, hair,
// gloss paint, foam pads, metal and glass. Every pattern is drawn from the
// position in the modelled pose, so nothing slides when a limb moves.
import * as T from './three.module.js';
import {hdUniforms,hdLib,surfLib} from './hd-common.js';
import {bindPose,bone} from './hd-figure.js';

const B=bindPose(),v3=a=>`vec3(${a.map(x=>x.toFixed(5)).join(',')})`;
// Landmarks of the modelled pose, right side. The left is its mirror.
const pose=`
 const vec3 shoulderO=${v3(B.upper.o)},upperY=${v3(B.upper.y)},elbowO=${v3(B.fore.o)},foreY=${v3(B.fore.y)};
 const vec3 hipO=${v3(B.thigh.o)},thighY=${v3(B.thigh.y)},thighF=${v3(B.thigh.f)},thighS=${v3(B.thigh.s)},kneeO=${v3(B.shin.o)},shinY=${v3(B.shin.y)};
 const vec3 wristO=${v3(B.hand.o)},handY=${v3(B.hand.y)},handF=${v3(B.hand.f)},handS=${v3(B.hand.s)};
 // Metres inside a shirt or suit, negative on bare skin.
 float garment(vec3 b,float type){
   vec3 m=vec3(abs(b.x),b.yz);
   float neck=min(length((b-vec3(0.,.525,-.018))*vec3(1.,.9,1.))-.092-.02*step(2.5,type),.555-b.y);
   float arm=dot(m-shoulderO,upperY),fore=dot(m-elbowO,foreY),low=dot(m-kneeO,shinY);
   if(type<.5)return -1.;
   if(type<1.5)return min(min(neck,b.y+.03),.215-(m.x>.18?arm:0.));             // short sleeves
   if(type<2.5)return min(min(neck,b.y+.03),.262-(m.x>.4?fore:-1.));            // long sleeves
   if(type<3.5)return min(min(neck,.235-(m.x>.18?arm:0.)),m.y<-.2?-.02-low:1.); // spring suit
   if(type<4.5)return min(min(neck,.268-(m.x>.4?fore:-1.)),m.y<-.2?.395-low:1.);// full suit
   // Bikini top: two cups, a band and straps.
   float cup=.062-length((m-vec3(.072,.318,-.105))*vec3(1.,1.05,.6)),band=.013-abs(m.y-.268-.02*smoothstep(.02,.12,b.z));
   float strap=.0065-abs(m.x-.060-.05*(m.y-.36))-9.*max(0.,.33-m.y)*step(b.z,0.)-9.*max(0.,m.y-.50);
   return max(cup,max(band,strap));
 }
`;
export const craftUniforms=`
 uniform float uCastPass,uOwnOn,uSolid;
 uniform sampler2D uOwnTex;
 uniform mat4 uOwnMat;
 // 0 in the open, 1 the part under water seen through the surface, 2 the
 // hands, knee and nose of the first-person view.
 uniform float uMode,uFade,uClear;
 uniform sampler2D uSeeTex;   // nearest floating part per pixel, cropped to the bodies
 uniform mat4 uSeeMat;
 uniform vec2 uSeeLens;
`;
// Dual quaternions keep the girth of twisted and bent limbs. Bones that
// belong to a severed piece never pull on the rest of the body.
export const skinning=`
 uniform vec4 uBone[${2*bone.count}],uReal[${2*bone.count}];
 uniform float uPiece[${bone.count}],uStain[${bone.count}];
 vec4 row(int i,bool real){return real?uReal[i]:uBone[i];}
 void deform(vec4 id,vec4 w,bool real,out vec4 q,out vec4 d,out float piece){
   ivec4 b=ivec4(id+.5);
   piece=uPiece[b.x];
   w*=vec4(1.,vec3(equal(vec3(uPiece[b.y],uPiece[b.z],uPiece[b.w]),vec3(piece))));
   vec4 a=row(2*b.x,real),c=row(2*b.y,real),e=row(2*b.z,real),f=row(2*b.w,real);
   w.y*=dot(a,c)<0.?-1.:1.;w.z*=dot(a,e)<0.?-1.:1.;w.w*=dot(a,f)<0.?-1.:1.;
   q=a*w.x+c*w.y+e*w.z+f*w.w;
   d=row(2*b.x+1,real)*w.x+row(2*b.y+1,real)*w.y+row(2*b.z+1,real)*w.z+row(2*b.w+1,real)*w.w;
   float l=1./length(q);q*=l;d*=l;
 }
 vec3 turn(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
 vec3 moved(vec4 q,vec4 d,vec3 v){return turn(q,v)+2.*(q.w*d.xyz-d.w*q.xyz+cross(q.xyz,d.xyz));}
`;

// Light shared by every surface here. sun is what reaches the point.
export const lighting=`
 varying vec3 vPos,vReal;    // where it is drawn, where it is on the ride
 varying vec2 vLight;        // direct sun left by the wave, slope of the wall beside
 float ownShadow(vec3 p,vec3 n){
   if(uOwnOn<.5)return 1.;
   vec4 q=uOwnMat*vec4(p+n*.010,1.);
   if(any(lessThan(q.xyz,vec3(0.)))||any(greaterThan(q.xyz,vec3(1.))))return 1.;
   // Tent-weighted 4x4 comparison: a clean penumbra of about a centimetre.
   ivec2 size=textureSize(uOwnTex,0);vec2 t=q.xy*vec2(size)-.5,f=fract(t);ivec2 o=ivec2(floor(t))-1;
   vec4 wx=vec4(1.-f.x,2.-f.x,1.+f.x,f.x),wy=vec4(1.-f.y,2.-f.y,1.+f.y,f.y);float s=0.,z=q.z-.0045;
   for(int j=0;j<4;j++)for(int i=0;i<4;i++)s+=wx[i]*wy[j]*step(z,texelFetch(uOwnTex,clamp(o+ivec2(i,j),ivec2(0),size-1),0).r);
   return s/36.;
 }
 // Mirror image of the surroundings: sky above, the wave to starboard
 // while it stands higher than the reflected ray, dark water below.
 vec3 around(vec3 r,float rough){
   vec3 sky=hdEnvMap(normalize(vec3(r.x,max(r.y,.015),r.z)),rough*7.);
   vec3 sea=vec3(.010,.052,.074)+hdAmbient(vec3(0.,1.,0.))*vec3(.05,.11,.13);
   float wide=.06+rough*.5,rise=r.y/max(r.x,.05);
   vec3 c=mix(sea,sky,smoothstep(-wide,wide*.6,r.y));
   float wall=(1.-uSea)*smoothstep(.02,.35,r.x)*(1.-smoothstep(vLight.y-wide,vLight.y+wide,rise));
   float glow=hdSat(rise/max(vLight.y,.05));
   return mix(c,mix(sea*.5,vec3(.05,.27,.28),glow*glow*glow),wall);
 }
 // A photographer's fill, warm and soft from behind and to port. The sun
 // stands ahead, so without it the rider would be a silhouette.
 const vec3 fillFrom=vec3(-.44,.50,.746),fillE=vec3(1.62,1.24,.88);
 // Skylight. The wall of water takes the place of the sky on its side.
 vec3 shade(vec3 n){
   vec3 a=hdAmbient(n);
   float wall=(1.-uSea)*hdSat(vLight.y*.8)*max(0.,.25+.75*n.x);
   a=mix(a,vec3(.060,.125,.140),wall*.62);
   float k=max(0.,(dot(n,fillFrom)+.30)/1.30);
   return a+vec3(.030,.055,.062)*max(0.,-n.y)+fillE*.318*k*(.35+.65*k);
 }
 // Smooth normal distribution, Schlick Fresnel and Smith visibility.
 float gloss(vec3 n,vec3 v,vec3 l,float a,float f0){
   vec3 h=normalize(v+l);
   float nl=max(dot(n,l),0.),nv=max(dot(n,v),.03),nh=max(dot(n,h),0.),a2=a*a,d=nh*nh*(a2-1.)+1.;
   float f=f0+(1.-f0)*pow(1.-max(dot(v,h),0.),5.),k=a*.5;
   return a2/(3.1416*d*d)*f*nl/(4.*(nl*(1.-k)+k)*(nv*(1.-k)+k));
 }
 float mirror(vec3 n,vec3 v,float f0,float rough){float c=1.-max(dot(n,v),0.);return f0+(max(1.-rough,f0)-f0)*c*c*c*c*c;}
 // Drop what is dry, deep or behind another floating part, as in air.
 void sift(float deep){
   if(!gl_FrontFacing||deep<-.02||deep>1.3)discard;
   vec4 see=uSeeMat*vec4(vPos,1.);
   if(see.w>uSeeLens.y/(2.*texture2D(uSeeTex,see.xy/see.w*.5+.5).r-1.+uSeeLens.x)+.035)discard;
 }
 // Colour and cover of a part under water, dimmed and tinted by it.
 vec4 drown(vec3 c,vec3 v,float deep){
   vec3 sea=vec3(.004,.050,.072)*(hdAmbient(vec3(0.,1.,0.))*1.4+.10*uSunE);
   float path=deep*(1.+1.2/max(.35,v.y+.25)),clear=1.-pow(1.-max(v.y,0.),3.);
   return vec4(mix(sea,c*.72,exp(-path*vec3(1.55,.42,.36))),(.90*exp(-deep*1.7)+.05)*clear*(1.-smoothstep(1.,1.3,deep)));
 }
 // Tilt a normal by a height field that was sampled at this pixel and
 // one step to the right and up.
 vec3 bump(vec3 n,vec3 dx,vec3 dy,vec2 dh){
   vec3 a=cross(dy,n),b=cross(n,dx);float det=dot(dx,a);
   return normalize(abs(det)*n-sign(det)*(dh.x*a+dh.y*b));
 }
`;

const vertex=hdUniforms+craftUniforms+hdLib+surfLib+pose+skinning+`
 attribute vec4 trait,bones,weights;
 attribute vec4 aSkin,aTop,aLow,aBoard,aHair;
 uniform mat4 uRig;
 // What a hundred figures hand to the pixels weighs more than their
 // triangles, so colours travel packed and some places serve twice.
 varying vec3 vPos,vReal,vBind,vNormal2;
 varying vec3 vTrait;         // openness to the sky, place across a seam, severed piece
 varying vec3 vExtra;         // the way of a hair, or hold on its own piece, share of the deck, seen from within
 varying vec2 vLight,vWater;  // blood on this part, depth under the surface
 flat varying uvec4 vInk;     // top, shorts, board and hair with their types
 flat varying uint vMark;     // skin, kind of part and severed piece of this triangle
 uint ink(vec4 c){uvec4 b=uvec4(clamp(vec4(sqrt(max(c.rgb,0.))*255.,c.w),0.,255.)+.5);return b.x|b.y<<8|b.z<<16|b.w<<24;}
 void main(){
   float kind=floor(trait.z*12.75+.5),piece;
   vec3 p=position,n=normalize(normal);
   vec4 q,d;deform(bones,weights,false,q,d,piece);
   // Shirts lie on the skin. Tight shorts pull in the loose ones.
   if(kind<.5)p+=n*.0045*smoothstep(-.002,.006,garment(position,aTop.w));
   else if(kind<1.5)p-=n*.020*step(3.5,aTop.w)*smoothstep(0.,.3,trait.y);
   mat4 M=modelMatrix*instanceMatrix;
   vec4 w=M*vec4(moved(q,d,p),1.);
   // The first-person view stretches its props along the line of sight.
   vec3 k=vec3(dot(M[0].xyz,M[0].xyz),dot(M[1].xyz,M[1].xyz),dot(M[2].xyz,M[2].xyz));
   vNormal2=normalize(mat3(M)*(turn(q,n)/k));
   vPos=vReal=w.xyz;vBind=position;vTrait=vec3(trait.xy,piece);
   if(uMode>1.5){
     float same;deform(bones,weights,true,q,d,same);vReal=(uRig*vec4(moved(q,d,p),1.)).xyz;
   }
   vInk=uvec4(ink(aTop),ink(aLow),ink(aBoard),ink(aHair+vec4(0.,0.,0.,1.)));
   // An arm lost before this pose was baked, by side, or -1 for the body
   // that the camera itself looks out of.
   float lost=aSkin.w;
   vec4 part=vec4(uPiece[int(bones.x+.5)],uPiece[int(bones.y+.5)],uPiece[int(bones.z+.5)],uPiece[int(bones.w+.5)]);
   float hold=dot(weights,step(abs(part-piece),vec4(.5)));
   if(lost>.5&&kind<.5){float o=bones.x;hold-=dot(weights,step(1.5,lost)*step(4.5,bones)*step(bones,vec4(9.5))+step(.5,mod(lost,2.))*step(12.5,bones)*step(bones,vec4(17.5)));if((o>4.5&&o<9.5&&lost>1.5)||(o>12.5&&o<17.5&&mod(lost,2.)>.5))vTrait.z=-1.;}
   if(kind>6.5&&kind<7.5&&uPiece[int(bones.x+.5)]==uPiece[int(bones.y+.5)]&&!(lost>.5&&bones.x>1.5&&bones.x<2.5&&(bones.y<9.5?lost>1.5:mod(lost,2.)>.5)&&bones.y>4.5))vTrait.z=-1.;
   vMark=ink(vec4(aSkin.rgb,kind+16.*(vTrait.z+1.)));
   float s=uTravel-vReal.z,peak=uSea>.5?0.:hdCrest(s),away=uSea>.5?9.:max(.8,hdAxis(s)+5.*uCoast.x-vReal.x);
   // The crest lets some sun through, enough for a rim of light.
   vLight=vec2(mix(.28,1.,hdSunlit(vReal)),max(0.,peak-vReal.y)/away);
   // The skin of the trunk blends into a limb over a wide area. Keep it.
   if(bones.x<4.5&&kind<.5)hold=.5+(hold-.5)*2.2;
   vExtra=kind>1.5&&kind<2.5?normalize(mat3(M)*turn(q,position-vec3(.010,.745,.050))):vec3(hold,trait.w,step(lost,-.5));
   vWater=vec2(dot(weights,vec4(uStain[int(bones.x+.5)],uStain[int(bones.y+.5)],uStain[int(bones.z+.5)],uStain[int(bones.w+.5)])),0.);
   if(uMode>.5)vWater.y=hdLevel(vec2(vReal.x,s))-vReal.y;
   gl_Position=projectionMatrix*viewMatrix*w;
 }`;

const fragment=hdUniforms+craftUniforms+hdLib+pose+lighting+`
 varying vec3 vBind,vNormal2,vTrait,vExtra;
 varying vec2 vWater;
 flat varying uvec4 vInk;
 flat varying uint vMark;
 // Colours were packed as square roots, eight bits each.
 vec4 unpack(uint i){vec3 c=vec3(i&255u,i>>8&255u,i>>16&255u)/255.;return vec4(c*c,float(i>>24));}
 float line(float x,float w,float px){return 1.-smoothstep(w,w+px,abs(x));}
 // Noise from two projections, chosen by the direction of the surface.
 vec4 grain(vec3 p,vec3 n){
   vec3 a=abs(n);
   return a.y>max(a.x,a.z)?texture2D(uNoise,p.xz):a.x>a.z?texture2D(uNoise,p.zy):texture2D(uNoise,p.xy);
 }
 // The same inside a branch. Most of a crowd covers too few pixels for
 // the fine relief, so its texture reads stay behind such branches.
 vec4 grit(vec3 p,vec3 n,vec3 dx,vec3 dy){
   vec3 a=abs(n);
   return a.y>max(a.x,a.z)?textureGrad(uNoise,p.xz,dx.xz,dy.xz):a.x>a.z?textureGrad(uNoise,p.zy,dx.zy,dy.zy):textureGrad(uNoise,p.xy,dx.xy,dy.xy);
 }
 vec3 pull(vec3 b){return vec3(b.x*2.4+b.y*3.2,b.y*5.-abs(b.x)*2.,b.z*2.4);}
 // Cloth coordinates of the shorts: around the leg and down it. Above the
 // hip the axis turns upright and leaves through the waist, or the folds
 // would run together in a star on the seat.
 vec2 leg(vec3 b){
   vec3 k=vec3(abs(b.x),b.yz)-hipO;float t=dot(k,thighY);
   vec3 y=normalize(mix(vec3(0.,-1.,0.),thighY,smoothstep(-.05,.12,t)));k-=y*dot(k,y);
   return vec2(atan(dot(k,thighS),dot(k,thighF)+.03)*.159155,t*1.25);
 }
 // Height of the drops that sit on wet skin, one per cell at most.
 float drops(vec3 p,vec3 n){
   vec3 a=abs(n);vec2 q=(a.y>max(a.x,a.z)?p.xz:a.x>a.z?p.zy:p.xy)*82.;
   vec2 c=floor(q),h=vec2(hdHash(c+7.3),hdHash(c.yx+31.7));
   float r=mix(.10,.32,h.x*h.x),keep=step(.66,hdHash(c+53.1));
   vec2 d=(fract(q)-.5-(h-.5)*(.9-2.*r))/vec2(r,r*(1.+.8*h.y));
   return keep*r*.0050*max(0.,1.-dot(d,d));
 }
 // Hairline on the scalp, positive inside the hair.
 float hairline(vec3 h){
   vec3 q=h-vec3(0.,.031,.010);float a=atan(abs(q.x),-q.z),t=acos(clamp(q.y/length(q),-1.,1.));
   float e=.92-.08*smoothstep(.1,.4,a)*(1.-smoothstep(.5,.9,a))+.95*smoothstep(.75,1.4,a)-.38*smoothstep(1.45,1.7,a)+.68*smoothstep(1.9,2.5,a);
   return e-t;
 }
 void main(){
   uint mark=vMark>>24;float kind=float(mark&15u);
   // Triangles between two pieces would stretch across the gap.
   if(mark<16u||abs(vTrait.z+1.-float(mark>>4))>.002)discard;
   // Skin and cloth tear along a ragged line, not along the triangles.
   if(vExtra.x<.84&&kind<1.5){
     vec2 q=vBind.xy*vec2(1.9,2.6)+vBind.z*vec2(2.3,-1.7);
     if(vExtra.x<.48+.22*textureLod(uNoise,q,1.).r+.05*textureLod(uNoise,q*5.,1.).b)discard;
   }
   // In a first-person fall his own limbs come so close that the lens would
   // cut them open. They fade out before that.
   float solid=uSolid;
   if(uMode<.5&&vExtra.z>.5&&(kind<1.5||kind>2.5))solid*=smoothstep(.15,.22,distance(cameraPosition,vPos));
   if(solid<1.&&solid<=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))))discard;
   bool under=uMode>.5&&uMode<1.5;
   if(under)sift(vWater.y);
   // 2 leaves out board and legs, whose shadow the board would hide from
   // the rider's own eyes.
   if(uCastPass>.5){if(uCastPass>1.5&&vBind.y<-.12)discard;gl_FragColor=vec4(gl_FragCoord.z);return;}
   vec3 b=vBind,m=vec3(abs(b.x),b.yz),v=cameraPosition-vPos;float dist=length(v);v/=dist;
   vec3 dx=dFdx(vPos),dy=dFdy(vPos),bx=dFdx(b),by=dFdy(b);
   float px=max(length(bx),length(by));
   vec3 n=normalize(vNormal2),nb=normalize(cross(bx,by)+1e-9);
   bool inside=dot(n,v)<0.&&!gl_FrontFacing;
   if(inside)n=-n;
   else if(dot(n,v)<.02)n=normalize(n+v*(.02-dot(n,v)));
   vec3 smoothN=n;
   vec4 big=grain(b*1.7+.13,nb),fine=grain(b*9.,nb);
   float open=vTrait.x,near=smoothstep(.0030,.0008,px);
   vec3 col=vec3(.5);
   float rough=.5,film=0.,filmRough=.16,f0=.028,wrap=0.,metal=0.,through=0.;
   vec2 dh=vec2(0.),wh=vec2(0.);  // relief of the surface and of the water on it
   vec4 shirt=unpack(vInk.x),trunks=unpack(vInk.y),glaze=unpack(vInk.z),locks=unpack(vInk.w);
   vec3 hair=locks.rgb;
   if(kind<.5||(kind>6.5&&kind<7.5)){
     // Skin, or a tight garment printed on it.
     float suit=garment(b,shirt.w),edge=max(px,.0012);
     vec3 h=b-vec3(0.,.652,-.023),hm=vec3(abs(h.x),h.yz);
     bool face=b.y>.50;
     col=unpack(vMark).rgb;
     // Blood shows through on joints, hands, feet and the face. The sun
     // tans what faces up.
     float palm=smoothstep(.0,.6,dot(nb*vec3(b.x<0.?-1.:1.,1.,1.)*sign(dot(nb,nb)),handF))*step(.0,dot(m-wristO,handY))*step(.6,m.x);
     float flush=.28*smoothstep(.075,.03,length(m-elbowO+upperY*.02))+.55*smoothstep(.085,.03,length(m-kneeO-thighF*.03))
       +.5*smoothstep(.05,.12,dot(m-wristO,handY))*step(.6,m.x)+.45*smoothstep(-.60,-.70,b.y);
     float light=.5+.5*smoothstep(-.3,.5,m.x-.2);
     col*=.88+.30*big.r;
     col*=mix(vec3(1.),vec3(1.10,.86,.80),flush);
     col*=mix(vec3(1.),vec3(1.12,.97,.93),palm*.6);
     // Freckles and fine mottling.
     col*=1.-.16*near*smoothstep(.62,.75,fine.b)*smoothstep(.15,.42,b.y);
     col*=.95+.10*fine.r;
     float nip=length((m-vec3(.086,.318,-.112))*vec3(1.,1.,.4));
     if(locks.w<2.5)col*=mix(vec3(1.),vec3(.70,.49,.44)*(1.-.25*smoothstep(.0050,.0026,nip)),smoothstep(.0152,.0085,nip+.006*(fine.b-.5))*step(b.z,0.));
     float navel=length((h+vec3(0.,.652-.108,.0)).xy*vec2(1.,.8));
     col*=mix(1.,.45,smoothstep(.0085,.003,navel)*step(b.z,-.05));
     rough=.46;film=.62;wrap=1.;
     float muscle=1.;
     if(face){
       float fm=max(px*.7,.0006);
       bool front=h.z<-.045;
       // Cheeks, nose and ears run warmer, the jaw carries stubble.
       float cheek=smoothstep(.030,.008,length((hm.xy-vec2(.044,-.032))*vec2(.9,1.)))*float(front),nose=smoothstep(.020,.006,length(hm.xy-vec2(0.,-.040)))*float(front),ear=smoothstep(.070,.078,hm.x)*step(-.055,h.y);
       col*=mix(vec3(1.),vec3(1.13,.80,.76),max(max(cheek*.7,nose*.8),ear*.8));
       float jaw=smoothstep(-.036,-.060,h.y+.25*max(0.,hm.x-.02))*smoothstep(.035,-.01,h.z)*smoothstep(-.135,-.108,h.y+.02);
       float beard=jaw*(1.-smoothstep(.0,.004,.0225-length((hm.xy-vec2(0.,-.0745))*vec2(1.,2.2))));
       if(locks.w<2.5)col=mix(col,hair*.55+col*.25,beard*(.30+.30*fine.b));
       if(front){
         float lip=length((hm.xy-vec2(0.,-.0742))/vec2(.0245,.0102+.0015*step(h.y,-.0742)))-1.;
         col=mix(col,col*vec3(.90,.60,.60),smoothstep(.22,-.20,lip));film+=.15*smoothstep(.1,-.1,lip);
         float mouth=line(h.y+.0743+.02*hm.x*hm.x*18.,.0004,fm)*smoothstep(.0245,.0215,hm.x);col*=1.-.72*mouth;
         // Eyes: an almond opening with lids, iris, lashes and a glint.
         vec2 e=hm.xy-vec2(.0325,-.0042);e.y-=e.x*.10;
         float lid=abs(e.x/.0142),open2=.0056*(1.-lid*lid*(.85+.15*lid)),upper=e.y-open2,lower=-e.y-open2*.72;
         float white=smoothstep(fm,-fm,max(upper,lower))*step(lid,1.);
         float gaze=length(e-vec2(-.0006,.0006)),iris=smoothstep(.0060+fm,.0060-fm,gaze),pupil=smoothstep(.0026+fm,.0026-fm,gaze);
         vec3 ball=mix(vec3(.50,.45,.41),mix(vec3(.085,.045,.022),vec3(.004),pupil),iris)*(1.-.55*smoothstep(-.0035,0.,upper));
         col=mix(col,ball,white);
         float lash=smoothstep(.0012+fm,0.,abs(upper-.0004))*step(lid,1.12)*smoothstep(-.002,.001,e.y);
         col=mix(col,vec3(.015,.010,.008),lash*.85);
         col*=1.-.30*smoothstep(.006,0.,abs(e.y-.0085+.10*abs(e.x)))*step(lid,1.2);
         film=mix(film,1.6,white);
         float arch=h.y-(.0170+.0042*smoothstep(.012,.036,hm.x)-.0075*smoothstep(.036,.056,hm.x));
         float brow=smoothstep(.0056+fm,.0024,abs(arch))*smoothstep(.0085,.013,hm.x)*smoothstep(.057,.045,hm.x);
         col=mix(col,hair*.6,brow*(.62+.38*fine.b));
         open*=1.-.35*smoothstep(.012,.0,length(vec2(hm.x-.017,h.y-.002)));
       }
       if(locks.w>.5){
         float root=hairline(h)+.10*(big.b-.5)+.10*(fine.r-.5);
         float cover=smoothstep(-.02,.05,root);
         col=mix(col,hair*.62,cover*.94);film*=1.-.6*cover;
       }
     }else{
       // Nails, then fine hair and creases that only close views resolve.
       if(m.x>.72&&b.y>-.2){
         vec3 k=m-wristO;vec2 g=vec2(dot(k,handS),dot(k,handY));float back=-dot(k,handF);
         col*=1.+.05*near*(fine.b-.5);
       }
     }
     // A film of water with trails and drops. They bend the highlights,
     // never the soft light on the skin below.
     vec4 a=grain(b*4.3,nb);
     film*=.62+.75*smoothstep(.36,.64,.6*big.r+.4*a.g);filmRough=mix(.30,.20,smoothstep(.006,.001,px))*(.75+.6*a.b);
     if(px<.010){
       vec3 gx=bx*4.3,gy=by*4.3;
       wh=(vec2(grit((b+bx)*4.3,nb,gx,gy).r,grit((b+by)*4.3,nb,gx,gy).r)-a.r)*.0040*smoothstep(.010,.002,px);
       if(px<.0022){
         float pores=smoothstep(.0022,.0006,px)*(.25+.75*smoothstep(.0002,.0007,px)),d0=drops(b,nb),wet=step(1e-6,d0)*pores;gx=bx*37.;gy=by*37.;
         vec4 e0=grit(b*37.,nb,gx,gy),ex=grit((b+bx)*37.,nb,gx,gy),ey=grit((b+by)*37.,nb,gx,gy);
         dh=((vec2(ex.b,ey.b)-e0.b)*.00045+(vec2(ex.g,ey.g)-e0.g)*.00022)*pores;
         wh+=(vec2(drops(b+bx,nb),drops(b+by,nb))-d0)*pores;
         col*=1.-.10*pores*smoothstep(.50,.62,e0.g);
         filmRough=mix(filmRough,.07,wet);film=max(film,1.2*wet);
       }
     }
     // A torn body is dull flesh inside.
     if(inside&&kind<.5&&vExtra.z<.5&&(b.y>.06||vExtra.x<.995)){col=vec3(.30,.020,.016)*(.5+fine.r);film=.05;}
     if(kind>6.5){
       // The inside of a wound: wet flesh around pale bone.
       float r=length(vec2(vTrait.y,0.));
       col=mix(vec3(.55,.42,.30),vec3(.20,.008,.010)*(.6+.9*fine.r),smoothstep(.12,.26,vTrait.y+.10*(fine.r-.5)));
       col=mix(col,vec3(.42,.20,.12),smoothstep(.86,.95,vTrait.y));film=1.4;filmRough=.14;
     }
     if(suit>-.004&&kind<.5){
       float in_=smoothstep(-edge*.6,edge*.6,suit),hem=line(suit-.006,.0022,edge);
       vec3 c=shirt.rgb;
       float side=smoothstep(.0,.03,m.x-.115-.05*smoothstep(.05,.3,b.y))*step(m.x,.19)*step(-.1,b.y);
       // Panels: darker flanks and a chest stripe on some.
       if(shirt.w>1.5&&shirt.w<4.6)c=mix(c,trunks.rgb*1.4+.01,side*.85);
       if(shirt.w<1.5)c=mix(c,vec3(.72,.70,.66),line(b.y-.335,.016,edge)*step(m.x,.19));
       vec2 weave=vec2(fine.b,big.b);
       c*=.86+.16*fine.b;c*=1.-.45*hem;
       col=mix(col,c,in_);film=mix(film,.24,in_);filmRough=mix(filmRough,.40,in_);rough=mix(rough,.66,in_);wrap=mix(wrap,.12,in_);
       // Folds where the cloth bunches at the armpit and the waist.
       dh*=1.-in_;wh*=1.-in_;
       if(px<.03){
         vec3 q=pull(b),gx=pull(b+bx)-q,gy=pull(b+by)-q;
         dh+=(vec2(grit(q+gx,nb,gx,gy).r,grit(q+gy,nb,gx,gy).r)-grit(q,nb,gx,gy).r)*(shirt.w<2.5?.015:.008)*in_*smoothstep(.030,.015,px);
       }
     }
   }else if(kind<1.5){
     // Quick-drying cloth, dark where it is soaked.
     float t=dot(m-hipO,thighY),edge=max(px,.001),a=dot(m-hipO,thighS),f=dot(m-hipO,thighF);
     col=trunks.rgb;
     float side=line(a+(.012+.02*t),.030,edge)*step(f,.075);
     float side2=smoothstep(-.02,.0,-a-.062-.05*t);
     float pat=trunks.w;
     if(pat<.5){
       // The rider's pair: near-black navy with a slim lighter side panel.
       float panel=smoothstep(edge,-edge,abs(f-.004)-(.017+.05*max(0.,t-.05)))*step(a,0.);
       col=mix(col,col*2.1+vec3(.012,.016,.024),panel);
       col=mix(col,vec3(.42,.035,.030),line(abs(f-.004)-(.019+.05*max(0.,t-.05)),.0022,edge)*step(a,0.));
       vec2 q=vec2(f-.052,t-.262);
       float mark=smoothstep(edge,-edge,abs(length(q)-.0125)-.0022)+smoothstep(edge,-edge,abs(q.y+q.x*.5)-.002)*step(length(q),.0125);
       col=mix(col,vec3(.62,.60,.55),hdSat(mark)*step(a,.03)*step(0.,b.x));
     }else if(pat<1.5)col=mix(col,shirt.w>.5?shirt.rgb:col*1.9+.03,smoothstep(-edge,edge,t-.20));
     else if(pat<2.5){float w=smoothstep(.485,.515,textureLod(uNoise,leg(b)*vec2(1.,1.15)+shirt.r+.37*step(0.,b.x),max(0.,log2(px*840.))).r);col=mix(col,col*.42+vec3(.012),w);}
     else if(pat<3.5)col=mix(col,vec3(.66,.63,.57),line(mod(t*18.,1.)-.5,.12,edge*18.));
     col*=.84+.32*fine.b;
     // Waistband, tie cord, hems and seams.
     float hem=vTrait.y*.08,top=smoothstep(-.10,.0,b.y);
     col*=1.-.42*line(hem-.017,.0011,edge)*near;
     col=mix(col,col*.72,smoothstep(.034,.030,hem)*step(.02,b.y));
     float cord=line(length(vec2(m.x-.012-.02*(.075-b.y),0.)),.0022,edge)*step(b.y,.066)*step(.022,b.y)*step(b.z,-.06);
     if(pat<3.5&&shirt.w<2.5)col=mix(col,vec3(.70,.68,.62),cord);
     // Broad wet folds and small creases. The mip level is given, because
     // the angle jumps once around the leg.
     vec2 w0=leg(b),four=vec2(4.,3.);float l=log2(px*840.),l0=max(3.4,l),l1=max(2.6,l+2.),h0=textureLod(uNoise,w0,l0).r,g0=.5;
     if(px<.03){
       vec2 wx=leg(b+bx),wy=leg(b+by);
       dh=(vec2(textureLod(uNoise,wx,l0).r,textureLod(uNoise,wy,l0).r)-h0)*.034*smoothstep(.030,.015,px);
       if(px<.012){
         g0=textureLod(uNoise,w0*four,l1).r;
         if(px<.006)dh+=(vec2(textureLod(uNoise,wx*four,l1).r,textureLod(uNoise,wy*four,l1).r)-g0)*.0050*smoothstep(.006,.0015,px);
         g0=mix(.5,g0,smoothstep(.012,.007,px));
       }
     }
     col*=.62+.80*smoothstep(.34,.66,.75*h0+.25*g0);
     // Soaked towards the hems, drier over the seat.
     float soaked=smoothstep(.02,.26,t+.10*(h0-.5));col*=1.-.38*soaked*step(.03,dot(col,vec3(.33)));
     rough=.78;film=.15+.10*big.r;filmRough=.46;wrap=.10;f0=.03;
     film+=.10*soaked;if(inside)col*=.35;
   }else if(kind<2.5){
     // Hair: strands fan out from the crown, with two shifted highlights
     // and light through the tips.
     vec3 e=normalize(b-vec3(0.,.683,-.013)),K=vec3(.056,.866,.497),U=normalize(cross(vec3(0.,0.,1.),K)),W=cross(K,U);
     float along=acos(clamp(dot(e,K),-1.,1.)),turnAt=atan(dot(e,U),dot(e,W))+.5*along;
     vec4 g0=texture2D(uNoise,vec2(turnAt*.62,along*.30)),g1=texture2D(uNoise,vec2(turnAt*1.9,along*.55+.3));
     float strand=.6*g0.b+.4*g1.b,lock=smoothstep(.36,.66,.55*g0.r+.45*g1.r),tip=vTrait.y,thin=smoothstep(.0035,.0008,px);
     strand=mix(.5,strand,thin);
     col=hair*mix(.66,1.10,tip)*(.52+.70*lock)*(.55+.90*strand);
     col=mix(col,hair*2.2+vec3(.030,.016,.004),smoothstep(.55,1.,tip)*.18*lock);
     vec3 t=normalize(vExtra-n*dot(vExtra,n)+1e-5),side=cross(n,t);
     n=normalize(n+side*((strand-.5)*1.5+(lock-.5)*.5));t=normalize(t+n*.30*(lock-.5));
     vec3 h=normalize(v+uSun);
     float th=dot(t,h),tl=dot(t,uSun),sh=sqrt(max(0.,1.-th*th)),up=max(0.,dot(n,uSun)*.6+.4);
     float lit=vLight.x*ownShadow(vReal,n);
     vec3 sun=uSunE*lit;
     float s1=pow(sh,90.),s2=pow(max(0.,sqrt(max(0.,1.-pow(dot(normalize(t+n*.12),h),2.)))),26.);
     vec3 c=col*(sun*.318*(up*sqrt(max(0.,1.-tl*tl)))+shade(n)*open);
     // The second highlight has been through the strand, so black hair keeps most of it.
     c+=sun*(s1*.045+s2*.05*min(1.,.15+9.*hair.r)*col/max(max(col.r,col.g),.02))*up;
     float back=pow(max(0.,dot(-v,uSun)),6.);
     c+=sun*back*(.10+.5*tip)*pow(1.-max(0.,dot(n,v)),1.5)*hair*3.2;
     c+=around(reflect(-v,n),.55)*.030*open*lock;
     gl_FragColor=vec4(max(hdHaze(c,-v,dist),0.),1.);
     if(!under)return;
   }else if(kind<3.5){
     // Polished glass over foam. The deck is waxed, the bottom is slick.
     float z=b.z,x=b.x,edge=max(px,.0008),deck=smoothstep(.4,.6,vExtra.y),pat=glaze.w;
     vec3 white=vec3(.76,.745,.70),paint=glaze.rgb;
     col=white;
     float rail=vTrait.y*.06;
     if(pat<.5){
       // The rider's board: red nose with a bowed edge, fine pinlines.
       float bow=z+.70-.95*x*x+.10*abs(x);
       col=mix(col,paint,smoothstep(edge,-edge,bow));
       col=mix(col,vec3(.035,.035,.045),line(bow-.018,.0032,edge));
       col=mix(col,paint,line(bow-.033,.0045,edge));
       col=mix(col,paint*.9,smoothstep(edge,-edge,rail-.0065)*smoothstep(-.70,-.66,z)*smoothstep(1.2,1.12,z)*.92);
     }else if(pat<1.5)col=mix(paint,white,smoothstep(-edge,edge,abs(z+.05)-.62));
     else if(pat<2.5){col=mix(white,paint,smoothstep(edge,-edge,rail-.034));col=mix(col,vec3(.04),line(rail-.038,.0014,edge));}
     else if(pat<3.5)col=mix(paint,white,smoothstep(-edge,edge,x*.9+z*.35+.05));
     else if(pat<4.5){col=mix(white,paint,line(abs(x)-.085,.018,edge));col=mix(col,paint*.45,line(abs(x)-.040,.008,edge));}
     else if(pat<5.5)col=paint*(.82+.45*big.r);
     else{float q=smoothstep(.1,-.9,z);col=mix(paint,shirt.rgb*.8+.1,q);}
     // Wood stringer under the glass, and a maker's mark.
     col=mix(col,mix(col,vec3(.36,.22,.11),.85),line(x,.0017,edge)*(.75+.25*fine.b));
     vec2 q=vec2(x,z+.36)*vec2(1.,1.);
     float badge=smoothstep(edge,-edge,abs(length(q*vec2(1.,.55))-.040)-.0024)+smoothstep(edge,-edge,abs(q.x*.8+.014*sin(q.y*70.))-.0024)*step(length(q*vec2(1.,.55)),.036);
     if(pat<.5)col=mix(col,vec3(.06,.07,.09),hdSat(badge)*.9*(pat<.5?1.:deck));
     // A broad brush of colour under the hull, where it only shows in the air.
     if(pat<.5)col=mix(col,paint,(1.-deck)*smoothstep(edge,-edge,abs(x+.09*sin(z*3.1+.6))-.055*smoothstep(-.6,.1,z)));
     // Wax: a dull, slightly raised patch where the front foot stands.
     float waxed=smoothstep(.0,.08,.60-abs(z+.18))*smoothstep(.02,.05,rail)*deck;
     vec4 w0=texture2D(uNoise,b.xz*5.5),wx=texture2D(uNoise,(b.xz+bx.xz)*5.5),wy=texture2D(uNoise,(b.xz+by.xz)*5.5);
     dh=vec2(wx.g-w0.g,wy.g-w0.g)*.0016*waxed*smoothstep(.006,.001,px);
     col=mix(col,col*.93+.03,waxed*.6);
     col*=.965+.07*big.r;
     float puddle=smoothstep(.40,.62,big.g+.25*fine.r);
     rough=.55;film=mix(1.35,.55+.8*puddle,waxed);filmRough=mix(.055,.24-.15*puddle,waxed);f0=.045;wrap=.10;
   }else if(kind<4.5){
     // Fins: dark honeycomb glass with a red root.
     col=mix(glaze.w<.5?vec3(.42,.018,.016):glaze.rgb*.6,vec3(.018,.020,.026),smoothstep(.10,.42,vTrait.y));
     film=1.2;filmRough=.09;f0=.045;rough=.5;through=.35;
   }else if(kind<5.5){
     // Foam tail pad with moulded grooves.
     float z=b.z,x=b.x,step_=.0125,q=(z+abs(x)*.42)/step_,g=smoothstep(.62,.86,abs(fract(q)-.5)*2.),gx=smoothstep(.62,.86,abs(fract((z+bx.z+abs(x+bx.x)*.42)/step_)-.5)*2.),gy=smoothstep(.62,.86,abs(fract((z+by.z+abs(x+by.x)*.42)/step_)-.5)*2.);
     float sharp=smoothstep(.0060,.0022,px),split=max(line(abs(x)-.052,.0020,max(px,.0008)),line(z-.74-.12*abs(x),.0022,max(px,.0008)));
     vec3 c=glaze.w<.5?vec3(.30,.010,.022):vec3(.030,.032,.036);
     col=c*(1.-mix(.24,.62*g,sharp))*(.86+.26*fine.b);col*=1.-.7*split;
     dh=-vec2(gx-g,gy-g)*.0012*sharp+(vec2(texture2D(uNoise,(b.xz+bx.xz)*21.).b,texture2D(uNoise,(b.xz+by.xz)*21.).b)-texture2D(uNoise,b.xz*21.).b)*.0006*near;
     rough=.8;film=.42;filmRough=.30;f0=.035;wrap=.15;open*=.75+.25*vTrait.y;
   }else if(kind<6.5){
     col=glaze.w>6.5?glaze.rgb:vec3(.022,.024,.028);rough=.5;film=glaze.w>6.5?.32:.8;filmRough=glaze.w>6.5?.34:.20;
   }else if(kind>8.5){
     // Neoprene strap with a stitched edge and a hook-and-loop flap.
     float h=abs(vTrait.y-.5);
     col=mix(vec3(.026,.028,.033),vec3(.16,.012,.014),line(h-.30,.018,.02));
     col*=.85+.3*fine.b;rough=.75;film=.30;filmRough=.40;
   }else{
     // Buoyancy vest: quilted panels, webbing with buckles, a zip.
     float edge=max(px,.001),q=abs(fract(b.y/.088)-.5)*.088,side=m.x+.06*b.y;
     col=mix(glaze.rgb,vec3(.020,.022,.026),smoothstep(.150-edge,.150+edge,side));
     vec4 w0=grain(b*3.1,nb),wx=grain((b+bx)*3.1,nb),wy=grain((b+by)*3.1,nb);
     float quilt=smoothstep(.0,.026,q),qx=smoothstep(.0,.026,abs(fract((b.y+bx.y)/.088)-.5)*.088),qy=smoothstep(.0,.026,abs(fract((b.y+by.y)/.088)-.5)*.088);
     dh=vec2(qx-quilt,qy-quilt)*.007+vec2(wx.r-w0.r,wy.r-w0.r)*.016;open*=.72+.28*quilt;
     float strap=max(line(b.y-.158,.016,edge),line(b.y-.286,.016,edge));
     col=mix(col,vec3(.030),strap);col=mix(col,vec3(.62,.63,.60),line(b.y-.415,.012,edge)*step(.05,m.x)*step(m.x,.15));
     col=mix(col,vec3(.045),strap*step(m.x,.034)*step(b.z,0.));col*=1.-.6*line(b.x,.003,edge)*step(b.z,0.);
     col*=.88+.22*fine.b;col*=1.-.4*smoothstep(.10,.0,vTrait.y);
     rough=.7;film=.30;filmRough=.38;wrap=.10;if(inside)col*=.3;
   }
   if(vWater.x>.01&&kind<6.5){
     // Blood soaks in around a wound and spatters further out.
     vec4 s0=grain(vec3(b.x*2.1,b.y*1.2,b.z*2.1),nb),s1=grain(b*5.3+.4,nb);
     float soak=s0.r*.75+.25*s1.r+.18*(s1.g-.4),t=1.02-vWater.x*.78;
     float red=max(smoothstep(t,t+.07,soak),smoothstep(.70,.78,s1.g*(.62+vWater.x*.5))*step(.05,vWater.x));
     float thick=smoothstep(t+.05,t+.3,soak);
     col=mix(col,mix(vec3(.23,.006,.007),vec3(.055,.0015,.002),thick)*(.8+.3*fine.r),red*.94);
     film=mix(film,1.1,red);filmRough=mix(filmRough,.13,red);wrap*=1.-.7*red;
   }
   if(dh!=vec2(0.))n=bump(n,dx,dy,dh);
   vec3 wn=wh!=vec2(0.)?bump(n,dx,dy,wh):n;
   float lit=vLight.x*ownShadow(vReal,smoothN);
   vec3 sun=uSunE*lit;
   // Refraction lifts the sun and the surface takes most of it.
   vec3 beam=under?normalize(vec3(uSun.x,1.05,uSun.z)):uSun;if(under)sun*=.30;
   float nl=dot(n,beam);
   // Light bleeds past the terminator in skin, red the furthest.
   vec3 spread=vec3(.23,.105,.065)*wrap,dif=clamp((nl+spread)/(1.+spread),0.,1.);
   dif=mix(vec3(max(nl,0.)),dif*mix(vec3(1.),dif,.35),wrap);
   vec3 c=col*(sun*.318*dif+shade(n)*open);
   c+=col*sun*through*.318*max(0.,-nl)*.6;
   vec3 r=reflect(-v,wn);
   float hide=hdSat(open*1.25-.1);
   c+=sun*(gloss(n,v,uSun,rough*rough,f0)*.6+film*gloss(wn,v,uSun,filmRough*filmRough+.002,.03));
   c+=fillE*film*gloss(wn,v,fillFrom,filmRough*filmRough+.10,.03)*open;
   c+=around(r,filmRough)*min(1.,film)*mirror(n,v,.024,filmRough)*hide*(1.-.6*rough*step(film,.5));
   vec3 sea=vec3(.004,.050,.072)*(hdAmbient(vec3(0.,1.,0.))*1.4+.10*uSunE);
   float alpha=solid<1.?min(uFade,.95):uFade;
   if(under){vec4 q=drown(c,v,vWater.y);c=q.rgb;alpha*=q.a;
   }else if(uMode>1.5){
     // Hands and nose sink into the swell with the real ones on the rig.
     float sub=smoothstep(-.012,.076,vWater.y),below=smoothstep(-.06,.04,-uClear);
     c=mix(c,mix(sea*1.6,c,vec3(.10,.42,.50)),sub);
     alpha*=1.-(1.-.85*below)*smoothstep(0.,.13,vWater.y);
     if(alpha<.02)discard;
   }
   gl_FragColor=vec4(max(hdHaze(c,-v,dist),0.),alpha);
 }`;

// Every variant keeps the settings that three compiles into a program, so
// people, boards, ghosts and props share one.
export function makeSkinMaterial(env,shared,own={},mode=0){
 const m=new T.ShaderMaterial({uniforms:{...env.u,...shared,...own,uMode:{value:mode}},vertexShader:vertex,fragmentShader:fragment,side:T.DoubleSide,blending:T.NoBlending,forceSinglePass:true});
 if(mode){m.transparent=true;m.blending=T.CustomBlending}
 if(mode===1){m.depthWrite=false;m.depthFunc=T.GreaterDepth}
 m.userData.hd=true;m.name='HD surfer';return m;
}

const ready=new WeakSet();
// Send the first n items to the GPU, with one lasting record of the range.
const fresh=(a,n)=>{const r=a.range??={start:0,count:0};r.count=n*a.itemSize;a.updateRanges.length=0;a.updateRanges.push(r);a.needsUpdate=true};
// Every drawn figure or boat is an instance, so a few programs serve all.
// colours names the per-instance attributes, four numbers each.
export class Troupe{
 constructor(group,shapes,room,material,ghost,colours=['aSkin','aTop','aLow','aBoard','aHair']){
   this.room=room;this.meshes=[];
   this.levels=shapes.map(g=>{
     const {whole=Infinity,cull=false}=g.userData;
     const own=new T.BufferGeometry();
     for(const k in g.attributes)own.setAttribute(k,g.attributes[k]);
     own.setIndex(g.index);
     const looks=colours.map(k=>{const a=new T.InstancedBufferAttribute(new Float32Array(4*room),4);a.setUsage(T.DynamicDrawUsage);own.setAttribute(k,a);return a});
     const make=(m,L)=>{
       const mesh=new T.InstancedMesh(own,m,room);this.meshes.push(mesh);
       mesh.frustumCulled=mesh.matrixAutoUpdate=mesh.visible=false;mesh.count=0;mesh.name=m.name;group.add(mesh);
       // Back faces cost as much as front ones and only close views can
       // look inside a trouser leg. The sun can, so maps keep both sides,
       // and so does a torn body. The side is part of a program's key, so
       // it changes once that exists.
       if(cull){const maps=m.uniforms.uCastPass;mesh.onBeforeRender=()=>{if(maps.value<.5&&!L.cut&&ready.has(m))m.side=T.FrontSide};mesh.onAfterRender=()=>{ready.add(m);m.side=T.DoubleSide}}
       return mesh;
     };
     const L={looks,own,whole,cut:false},mesh=L.mesh=make(material,L),wet=L.wet=ghost&&make(ghost,L);
     mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
     if(wet){wet.instanceMatrix=mesh.instanceMatrix;wet.renderOrder=1}
     return L;
   });
 }
 begin(){for(const l of this.levels){l.mesh.count=0;l.cut=false}}
 // cut shows the closed ends of severed limbs.
 add(level,matrix,look,cut=false){
   const L=this.levels[level],{mesh,looks}=L,i=mesh.count;if(i>=this.room)return;
   L.cut||=cut||look[3]>0;
   matrix.toArray(mesh.instanceMatrix.array,16*i);
   for(let k=0;k<looks.length;k++){const a=looks[k].array,o=4*i,q=4*k;a[o]=look[q];a[o+1]=look[q+1];a[o+2]=look[q+2];a[o+3]=look[q+3]}
   mesh.count=i+1;
 }
 // layers(level) tells who should draw that level. ghost is true, or the
 // one level that stands in for the part under water.
 end(layers,ghost=false,seen=1<<2){
   for(let i=0;i<this.levels.length;i++){
     const {mesh,wet,looks,own,whole,cut}=this.levels[i],n=mesh.count;
     mesh.layers.mask=layers(i);mesh.visible=n>0&&mesh.layers.mask>0;own.setDrawRange(0,cut?Infinity:whole);
     if(wet){wet.count=n;wet.layers.mask=seen;wet.visible=n>0&&(ghost===true?(mesh.layers.mask&seen)>0:ghost===i)}
     if(!mesh.visible)continue;
     fresh(mesh.instanceMatrix,n);for(let k=0;k<looks.length;k++)fresh(looks[k],n);
   }
 }
 hide(){for(const m of this.meshes)m.visible=false}
}
