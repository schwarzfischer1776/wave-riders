// White water: where the lip lands, the foam ball, and the rolling bore.
// A small volume renderer. Two tables sample the wave functions around the
// rider once per frame, a march at low resolution finds the foam between
// them and the result is blended into the scene at full resolution.
import * as T from './three.module.js';
import {hdUniforms,hdLib,surfLib,pass,target} from './hd-common.js';
import {axis,breakDistance,washCentre} from './water.js';

const ROWS=512,COLS=5,WIDE=64,CUBE=128,ACROSS=16,RINGS=230,TX=48,TY=27;
// Rows of the tables lie .2 m apart at the rider and further apart with
// distance. The noise repeats every TILE metres and is turned by a rational
// angle, so the world repeats its foam every WRAP metres without a seam.
const SCALE=13.3,SPREAD=7.68,START=.42,TILE=10.4,WRAP=13*TILE*2,BEAT=1.3;
const ramp=(a,b,x)=>{const f=Math.min(1,Math.max(0,(x-a)/(b-a)));return f*f*(3-2*f)};

const table=`
 uniform vec3 rows;          // spacing: scale, spread, start
 uniform sampler2D line;     // one row per slice of the course
 float rowAt(float ahead){return rows.z+asinh(ahead/rows.x)/rows.y;}
 float aheadAt(float v){return rows.x*sinh((v-rows.z)*rows.y);}
 // The tables reach from 167 m behind the rider to 570 m ahead. The foam sinks
 // away before their ends.
 float within(float ahead){return smoothstep(-165.,-125.,ahead)*(1.-smoothstep(480.,560.,ahead));}
 vec4 slice(float c,float v){return textureLod(line,vec2((c+.5)/${COLS}.,v),0.);}
 // Where the lip no longer lands, torn foam stays on the water for a while.
 float remains(float ahead){float p=barrelPhase((uTravel+ahead)*uCoast.y,uTime);return ramp(.655,.70,p)*(1.-ramp(.76,.86,p))*within(ahead);}
 // Height of the lip over d units from the axis, without the swell.
 float lipP(float d){return d<2.5?1.+(2.5-d)/3.1:acos(clamp(1.-(4.4-d)/1.9,-1.,1.))/1.570796;}
`;

// Everything that depends on the course alone.
const lineShader=hdUniforms+hdLib+surfLib+table+`
 varying vec2 vUv;
 // Splashes along the course. Each cell throws one up fast, lets it fall
 // slowly and then draws lots for the next. Returns the highest, 0 to 1.
 float splash(float s,float size,float key){
   float v=0.,c=floor(s/size);
   for(int j=-1;j<=1;j++){
     float i=c+float(j),h=hdHash(vec2(i,key)),q=uTime/(.95+.7*h)+h*9.,n=mod(floor(q),64.),u=fract(q);
     float g=hdHash(vec2(i+n*1.7,key+5.)),o=hdHash(vec2(i-n*2.3,key+9.));
     float x=abs(s/size-i-.5-.6*(o-.5)),y=x/(.34+.30*g);
     v=max(v,(.3+.7*g)*smoothstep(0.,.24,u)*(1.-smoothstep(.3,1.,u))*exp(-y*y)*(1.-smoothstep(.7,1.2,x)));
   }
   return v;
 }
 void main(){
   float ahead=aheadAt(vUv.y),sm=uTravel+ahead,s=sm*uCoast.y,L=uCoast.x;
   int c=int(gl_FragCoord.x);
   float a=axis(s,uTime),H=surfHeight(s,uTime)*uCoast.z,hollow=hollowness(s,uTime),reach=lipThrow(s,uTime);
   float p=barrelPhase(s,uTime),b=breakAt(s,uTime),gap=clamp(breakDistance(s,uTime),-99.,99.);
   float base=swell(a+4.4,s,uTime,uShape.x,uShape.y,uCoast.z,uShape.z)*uCoast.z;
   float size=clamp(H*.1,.2,1.25)*washScale(uCoast.z);
   // The lip reaches the trough here and there. Where it has landed for the
   // last time the ridge settles into a low and wide carpet of foam.
   float land=ramp(1.72,1.97,reach)*ramp(.72,.97,b),after=ramp(.655,.70,p)*(1.-ramp(.71,.80,p));
   float I=max(land,after)*within(ahead),rest=after*(1.-land),x0=mix(-.6,curlX(reach),.6*land)*L;
   if(c==0){
     // All that a sample in empty space needs. The second number is how many
     // metres along the course surely hold no splash: the distance to the
     // next one divided by the steepest slopes of the wave functions. It is
     // 0 at a splash.
     float run=I>0.?0.:min(max((1.72-reach)/.0955,(.72-b)/.0481),mod(.655-p,1.)/.0026)*.4788/uCoast.y;
     gl_FragColor=vec4(a*L,run,gap,base+H);return;
   }
   if(c==1){gl_FragColor=vec4(H,hollow,base,max(splash(sm+19.,5.2,71.),.7*splash(sm,2.7,83.)));return;}
   if(c==2){
     // The splash stands up from the landing line in tongues of all sizes.
     float s1=splash(sm+1.3,1.9,29.),s2=splash(sm+.4,.95,61.),up=.62*splash(sm,3.7,11.)+.30*s1+.16*s2;
     // Just ahead of the collapse it also climbs the inside of the curtain.
     float in_=land*(1.-ramp(3.,11.,gap)),top=(mix(.55,.12,rest)+mix(2.3,.38,rest)*up+in_*(.35+.45*s1+.45*s2))*size*I,wide=(.95+.45*up)*(1.+.25*in_+.7*rest)*size;
     gl_FragColor=vec4(x0+mix(-.25,.12,in_)*wide,wide,top-.5*(1.-smoothstep(0.,.3,I)),1.-1.25*in_);return;
   }
   if(c==3){
     // Where the section opens the lip no longer reaches the water. Its
     // edge breaks up and falls on along the path the lip would have taken.
     float up=splash(sm+57.,2.6,47.),loose=ramp(.665,.70,p)*(1.-ramp(.785,.84,p))*ramp(.4,1.,reach)*ramp(-7.,1.,gap)*within(ahead);
     float tipX=curlX(reach),tipY=curlY(reach,hollow)*H+mix(base,swell(a+tipX,s,uTime,uShape.x,uShape.y,uCoast.z,uShape.z)*uCoast.z,smoothstep(.6,2.,reach));
     gl_FragColor=vec4(tipX*L,tipY,size*(.20+.30*up)*loose-.3*(1.-loose),curlX(min(2.,reach+loose*(.12+.55*up)))*L);return;
   }
   float toe=washCentre(s,uTime)-2.3,cx=(toe+1.5)*L;
   gl_FragColor=vec4(base+.32*H,toe,cx,hdLevel(vec2(a*L+cx,sm))+.3*min(H,6.));
 }`;

// The cross-section: ground, lip, edge of the shadow and depth of the bore.
const bedShader=hdUniforms+hdLib+surfLib+table+`
 varying vec2 vUv;
 void main(){
   float ahead=aheadAt(vUv.y),sm=uTravel+ahead,s=sm*uCoast.y,L=uCoast.x,d=vUv.x*16.-9.5;
   vec4 A=slice(0.,vUv.y),B=slice(1.,vUv.y),E=slice(4.,vUv.y);
   float a=A.x/L,H=B.x,g=hdLevel(vec2(A.x+d*L,sm));
   float P=lipP(d),low=swell(a+d,s,uTime,uShape.x,uShape.y,uCoast.z,uShape.z)*uCoast.z;
   float lip=curlY(P,B.y)*H+mix(B.z,low,smoothstep(.6,2.,P));
   // Follow the sun up the wave and keep the highest thing it has to clear.
   float hl=length(uSun.xz),edge=-30.,far=max(5.6-d,0.)*L/uSun.x*hl;
   for(int i=1;i<=9;i++){
     float run=far*float(i)/9.,v=rowAt(ahead-run*uSun.z/hl);
     vec4 a1=slice(0.,v),b1=slice(1.,v),d1=slice(3.,v);
     float x=(A.x+d*L+run*uSun.x/hl-a1.x)/L;
     float top=b1.z+b1.x*(x*L>d1.x+.2&&x<4.4?curlY(lipP(x),b1.y):surfFace(x,b1.y));
     edge=max(edge,top-run*uSun.y/hl);
   }
   // The spent wave is a mound of foam. Its front runs ahead of it.
   float gap=A.z,toe=E.y,on=coastFront(s,uTime)*(1.-ramp(3.,9.,gap))*(1.-.93*ramp(18.,64.,-gap))*within(ahead);
   float mound=smoothstep(toe-.1,toe+.9,d)*(1.-.45*ramp(toe+1.6,4.2,d))*(1.-smoothstep(4.6,7.,d));
   float U=max(mound*min(H,6.)*(.46+.42*B.w),(lip-g+.4+.8*ramp(0.,5.,-gap))*smoothstep(-1.1,-.3,d)*(1.-smoothstep(4.,4.9,d)))*on*washScale(uCoast.z);
   gl_FragColor=vec4(g,lip,edge,U-1.6*(1.-smoothstep(0.,.5,U)));
 }`;

const field=table+`
 precision highp sampler3D;
 uniform sampler2D bed;
 uniform sampler3D lumps;
 uniform vec2 mean,gain;     // average of the noise and what scales it to unit spread
 uniform vec3 beat;          // cycle and fraction of the boil, wrapped course distance
 uniform vec3 eye,way;       // lens, and from there to the rider
 uniform vec4 hole;          // clear view: radius at the lens and at the rider, length squared; radius of the wash over the rider, whose billows are gone at -1.5
 uniform float seal;         // 1 when the wash has closed the view
 uniform vec3 lull;          // x of the rider; how far the foam around one behind the collapse has sunk; how much of the wash is still on the lens
 uniform float split;        // with the lens in the foam: distance ahead of the collapse where the near march hands over
 vec4 A,C,D,E,G;             // the tables at the current sample
 bool keep=false;            // use them again for a neighbour
 float X,h,rise,lean,fall,body,clear,low; // place in the cross-section and what kind of foam it is; below 1 where it has sunk
 float puff,wide,fine,airy,bare,still; // height of the billow, below 0 in a crease, and of its broadest part; share of foam; 1 for torn and misty foam; body before the view is cut; 1 for a ridge that has settled
 vec3 turn(vec3 q){return vec3(dot(q,vec3(12.,-4.,3.)),dot(q,vec3(3.,12.,4.)),dot(q,vec3(-4.,-3.,12.)))/13.;}
 vec2 rot(float a){float q=a*a;return vec2(1.-q*(.4967-.0371*q),a*(1.-q*(.1605-.0076*q)));} // cosine and sine up to 2
 // Billows that turn with the water. A pattern that turned for ever would
 // tear, so two copies take turns: each starts behind its place of rest,
 // moves through it and fades while the other takes over.
 vec4 beatA,beatB;           // cosine and sine of the turn, time from rest, cycle
 float turnB;                // share of the second copy
 void turnover(vec3 p,float spin){
   float s=beat.z-p.z,x=beat.y+1.2*abs(fract(s*${(17/WRAP).toFixed(8)})-.5)+.7*abs(fract(s*${(43/WRAP).toFixed(8)}+.2)-.5),f=fract(x),g=fract(x+.5);
   turnB=abs(2.*f-1.);f-=.5;g-=.5;
   beatA=vec4(rot(spin*f*${BEAT.toFixed(2)}),f*${BEAT.toFixed(2)},mod(floor(x)+beat.x,16.));
   beatB=vec4(rot(spin*g*${BEAT.toFixed(2)}),g*${BEAT.toFixed(2)},mod(floor(x+.5)+beat.x,16.)+16.);
 }
 vec2 lump(vec4 b,vec3 p,vec2 m,vec3 move,float lod,float k){
   vec3 q=turn(vec3(b.x*m.x+b.y*m.y-move.x*b.z,b.x*m.y-b.y*m.x-move.y*b.z,beat.z-p.z-move.z*b.z))/${TILE.toFixed(1)}+fract(vec3(.37,.71,.13)*b.w);
   return textureLod(lumps,q*k,lod).rg;
 }
 vec2 boil(vec3 p,vec2 m,vec3 move,float lod,float k){
   return (mix(lump(beatA,p,m,move,lod,k),lump(beatB,p,m,move,lod,k),turnB)-mean)*gain/sqrt(1.-2.*turnB*(1.-turnB));
 }
 float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
 // The bodies of foam without their billows, as a rough distance in metres.
 float shape(vec3 p){
   float v=rowAt(-p.z);
   if(!keep){
     // Rows without effect are not read.
     A=slice(0.,v);C=vec4(0.,1.,-.5,1.);D=vec4(-99.,-99.,-.3,-99.);E=vec4(0.);
     if(A.y<6.){C=slice(2.,v);D=slice(3.,v);}
     if(A.z<6.)E=slice(4.,v);
     G=textureLod(bed,vec2(((p.x-A.x)/uCoast.x+9.5)/16.,v),0.);
     // The collapse rolls on and leaves a caught rider in low foam.
     float off=length(p.xz-vec2(lull.x,0.));low=1.-lull.y*smoothstep(-1.,-6.,A.z)*(.8*smoothstep(30.,15.,off)+.27*smoothstep(11.,4.,off));
     G.w*=G.w>0.?low:1.;C.z=(C.z+.5)*low-.5;
   }
   // Away from the wave to either side the next splash is further off.
   X=p.x-A.x;float d=X/uCoast.x,f=max(max(A.y,1.),max(-.6*uCoast.x-6.2-X,X-4.4*uCoast.x-1.5));
   h=p.y-G.x;rise=lean=fall=0.;
   if(C.z>-.49){
     rise=h/max(C.z,.45);lean=X-C.x+C.w*(.34*h+.07*h*h);
     f=max((abs(lean)-C.y*(1.-.62*smoothstep(-.1,1.,rise)))*.85,(h-C.z)*.8);
   }
   float side=(d-1.1)/2.6;
   f=A.z<12.?smin(f,max((h-G.w)*.6,A.z+1.1*side*side),.6):min(f,A.z);
   if(D.z>0.){
     float w=.5*(D.x-D.w),x=abs(X-.5*(D.x+D.w))-w;
     x=max(x,abs(p.y-G.y)*.5-D.z*(1.-.6*hdSat((D.x-X)/max(2.*w,.1))));
     fall=smoothstep(.3,-.3,x-f);f=smin(f,x,.3);
   }
   body=1.-smoothstep(2.5,5.,A.z);clear=9.;
   if(hole.z>0.){
     vec3 o=p-eye;float along=hole.y>0.?clamp(dot(o,way)/hole.z,0.,1.):1.,off=length(o-way*along);
     if(hole.w>-1.5){f=smin(f,off-hole.w,.8);body=max(body,1.-smoothstep(hole.w,hole.w+2.,off));}
     if(hole.y>0.)clear=off/mix(hole.x,hole.y,along);
   }
   return f;
 }
 float foam(vec3 p,float t,int octaves){
   float f=shape(p),tunnel=0.;bare=f;wide=0.;
   if(clear<9.){vec3 o=p-eye;tunnel=mix(hole.x,hole.y,clamp(dot(o,way)/hole.z,0.,1.));f=max(f,tunnel*(.4-clear-3.*seal));}
   puff=0.;
   if(f<.9&&octaves>0){
     float ball=body*smoothstep(-9.,-2.,A.z);
     vec2 c=mix(vec2(C.x,G.x),mix(E.zw,vec2(.9*uCoast.x,E.x),ball),body),m=vec2(X,p.y)-c;
     float R=mix(3.6,6.5,ball),spin=body*mix(1.9,2.1,ball)/(1.+dot(m,m)/(R*R)),roll=.32*body*min(length(m),6.);
     vec2 cs=rot(roll);m=vec2(cs.x*m.x+cs.y*m.y,cs.x*m.y-cs.y*m.x);turnover(p,spin);
     // The splash shoots up along the lip and falls on its outer side.
     vec3 move=vec3(vec2(-1.4,1.5*clamp(.4+.8*lean/max(C.y,.5),-1.,1.))*(1.-body),3.4*exp(-.16*abs(A.z+1.))*body);
     move=mix(move,vec3(-1.2,-4.5,0.),fall);m.y*=mix(mix(.45,.22,fall),1.,body);
     float scale=clamp(uCoast.z*.8,.3,1.2),k=mix(mix(clamp(.42+.55*h,.4,1.15),.75,fall),.5+.5*low,body)*scale,lod=log2(max(t,.1)*${(.012*CUBE/64).toFixed(4)});
     // Amplitudes in metres, from billows as wide as a car down to fizz.
     vec2 n=boil(p,m,move,max(lod,0.),1.);
     puff=.6*n.r+.4*n.g;wide=puff;
     // Billows make the edge of the clear view ragged, but leave its middle.
     float edge=clear+.5*min(wide,.2);if(tunnel>0.)f=max(f,tunnel*(.5-edge-3.*seal));
     f-=k*(mix(.10,.19,body)*n.r+mix(.13,.08,body)*n.g)+(.12*body-.10*hdSat(rise)*(1.-body))*scale;
     if(octaves>1&&f<mix(.5,.32,body)&&t<90.){
       m.y/=mix(1.,mix(mix(.45,.22,fall),1.,body),.4*fall);n=boil(p,m,move,max(lod+2.,0.),4.);
       f-=scale*(mix(.15,.055,body)*n.r+mix(.10,.035,body)*n.g);puff+=mix(.45,.32,body)*n.r+mix(.3,.2,body)*n.g;
       if(octaves>2&&t<50.){m.y/=mix(1.,mix(mix(.45,.22,fall),1.,body),.6);n=boil(p,m,move,max(lod+4.,0.),16.);float near=1.-smoothstep(18.,50.,t);f-=near*(mix(.045,.018,body)*n.r+mix(.028,.009,body)*n.g);puff+=near*(.6*n.r+.5*n.g);}
#ifndef NEAR
       if(octaves>2&&t<11.){n=boil(p,m,move,max(lod+5.6,0.),48.);float near=1.-smoothstep(4.,11.,t);f-=near*(.016*n.r+.009*n.g);puff+=near*(.6*n.r+.55*n.g);}
#endif
     }
   }
   // Far away drops merge into mist, up close they are lumps.
   airy=max((1.-body)*max(hdSat(.25+.75*rise)*(1.-fall),.9*fall),.58*body*smoothstep(-14.,-3.,A.z));still=(1.-body)*(1.-fall)*smoothstep(.95,.45,C.z);float torn=max(airy,still);airy*=mix(mix(.12,.5,fall),1.,smoothstep(5.,20.,t));
   // Foam that has settled is full of holes.
   fine=(1.-.45*airy)*(1.-.75*still)*mix(1.,smoothstep(-1.5+still,.1+.8*still,puff),torn*(1.-body))*smoothstep(-.08,.34,h+.12*wide)*mix(smoothstep(.5,1.5,clear+.5*min(wide,.2)),1.,seal);
   if(X>D.x&&X<4.4*uCoast.x)fine*=mix(1.,smoothstep(0.,.55,abs(G.y-p.y)),smoothstep(-4.,-1.,A.z));
   // The volume ends 66 m behind the front. It thins out before that.
   fine*=smoothstep(-65.,-42.,A.z);
   return f;
 }
`;

// A closed hull around the foam. It tells where each ray may enter and leave
// foam. x is the corner, y the part, z the row of the table. With the lens
// in the foam a second march covers the whole picture up to a slice just
// ahead of the collapse, and the hull begins there.
const hullVertex=hdUniforms+hdLib+surfLib+field+`
 varying vec3 wp;
 uniform mat4 view;
 // Highest foam in this ring of the hull and in its neighbours. The hull
 // closes one ring further on, where there is none left to cut off, and
 // always at its ends: rays that found no way out would stop at once.
 float next(float c,float v,float way){return slice(c,v+way/${RINGS}.).z;}
 float tall(float c,float v){return max(slice(c,v).z,max(next(c,v,-1.),next(c,v,1.)));}
 void main(){
   float one=step(split,-90.);
   float v=position.z,L=uCoast.x,part=position.y;int k=int(position.x);
   A=slice(0.,v);C=slice(2.,v);D=slice(3.,v);
   vec2 q;
   if(part<.5){                 // the landing line with the lumps it throws
     vec2 o=k==0?vec2(-1.,-.5):k==1?vec2(-1.1,.35):k==2?vec2(-.7,.9):k==3?vec2(0.,1.):k==4?vec2(.75,.8):k==5?vec2(1.,.3):k==6?vec2(1.,-.5):vec2(0.,-.6);
     float flat_=step(.001,remains(aheadAt(v-1./${RINGS}.))+remains(aheadAt(v))+remains(aheadAt(v+1./${RINGS}.))),on=max(step(-.49,tall(2.,v)),flat_)*step(split-1.,A.z);
     q=vec2(C.x,0.)+vec2(o.x<0.?o.x*max(C.y+2.6,5.*flat_):o.x*max(C.y+1.,7.*flat_),o.y*(max(C.z,1.)+1.1))*on;
     q.y+=textureLod(bed,vec2((q.x/L+9.5)/16.,v),0.).x;
   }else if(part<1.5){          // the ball and the bore
     float d=k<6?mix(-7.4,6.4,float(k)/5.):k==6?6.4:-7.4,on=one*step(1./${RINGS}.,v)*step(next(0.,v,-1.),3.)*step(-66.,next(0.,v,1.));
     vec4 g=textureLod(bed,vec2((d+9.5)/16.,v),0.),g1=textureLod(bed,vec2((d+10.6)/16.,v),0.),g0=textureLod(bed,vec2((d+8.4)/16.,v),0.);
     float top=max(max(g.x+max(g.w,0.),g1.x+max(g1.w,0.)),g0.x+max(g0.w,0.))+1.2;
     // The underside runs below the lowest water in front of the wave.
     if(k>5)top=min(textureLod(bed,vec2(.13,v),0.).x,min(textureLod(bed,vec2(.33,v),0.).x,textureLod(bed,vec2(.52,v),0.).x))-1.;
     q=mix(vec2(0.,A.w),vec2(d*L,top),on);
   }else if(part<2.5){          // loose foam on the edge of the lip
     float x=k==0?D.x+1.:k<4?mix(D.x,D.w,float(k-1)*.5):k==4?D.w-1.:mix(D.w,D.x,float(k-5)*.5),e=k<1||k==4?0.:k<4?1.:-1.;
     float y=textureLod(bed,vec2((x/L+9.5)/16.,v),0.).y,on=step(0.,tall(3.,v))*step(split-1.,A.z);
     q=mix(D.xy,vec2(x,y+e*(2.*D.z+1.7)),on);
   }else{                       // the wash that goes over the rider
     vec3 o=vec3(k&1,(k>>1)&1,k>>2),a=hole.y>0.?min(eye,eye+way):eye+way,b=hole.y>0.?max(eye,eye+way):eye+way;
     wp=hole.w>-1.5&&one>0.?mix(a-hole.w-1.6,b+hole.w+1.6,o):eye+vec3(0.,-999.,0.);
     gl_Position=view*vec4(wp,1.);return;
   }
   wp=vec3(A.x+q.x,q.y,-aheadAt(v));
   gl_Position=view*vec4(wp,1.);
 }`;
// Nearest front, farthest side and nearest back, kept by taking maxima.
const spanShader=`
 uniform vec3 eye;
 varying vec3 wp;
 void main(){float d=length(wp-eye);gl_FragColor=vec4(gl_FrontFacing?1./d:0.,d,gl_FrontFacing?0.:1./d,1.);}`;

// The march runs in one large triangle. In the hull's own thin triangles the
// graphics chip would march most pixels several times over.
const rayVertex=hdUniforms+hdLib+surfLib+field+`
 uniform mat3 lens;
 varying vec3 wp;
 varying vec2 lensIn;        // 1 where the march has to start at the lens; how deep the lens is in foam
 void main(){
   float f=shape(eye),at=X/uCoast.x;lensIn=vec2(1.,max(lull.z,smoothstep(1.,-.8,f)));
#ifndef NEAR
   lensIn.x=max(step(split,-90.)*step(-8.5,at)*step(at,7.5)*step(A.z,4.)*step(-67.,A.z)*step(h,max(G.w,0.)+4.),step(f,2.6)*step(split,A.z));
#endif
   wp=eye+lens*vec3(position.xy,1.);gl_Position=vec4(position.xy,0.,1.);
 }`;

const marchShader=hdUniforms+hdLib+surfLib+field+`
#ifdef NEAR
#define ROUGH 1              // octaves of billows in the march, samples toward the sun
#define SHADE 2
#else
#define ROUGH 2
#define SHADE 3
#endif
 layout(location=0) out highp vec4 outColor;
 layout(location=1) out highp vec4 outDepth;
 varying vec3 wp;
 varying vec2 lensIn;
 uniform sampler2D span;     // where the ray enters and leaves the hull
 // Integral of smoothstep, to sum the density over a whole step.
 float area(float u){return u<0.?0.:u<1.?u*u*u*(1.-.5*u):u-.5;}
 void main(){
   vec3 rd=normalize(wp-eye);float start=.15,end=320.;
#ifndef NEAR
   vec4 ends=texelFetch(span,ivec2(gl_FragCoord.xy),0);
   if(ends.y==0.){outColor=outDepth=vec4(0.);return;}
   if(lensIn.x<.5&&ends.x>ends.z)start=1./ends.x;
   end=ends.y+.5;
#endif
   float t=start,T=1.,tb=0.,ground=0.,sum=0.,depth=0.,was=-1.,old=0.,state=0.,step_=0.,high=1.,mist=0.,loose=0.,gate=999.;
   float len=sqrt(hole.z);
   // Four neighbours step at different paces and are averaged later, which
   // hides the bands that steps leave in thin foam.
   ivec2 px=ivec2(gl_FragCoord.xy)&1;float pace=.82+.12*float((px.x^px.y)*2+px.y);
   int used=0,back=0;
   for(int i=0;i<64;i++){
     used=i;
     vec3 p=eye+rd*t;
     float f=foam(p,t,ROUGH),d=X/uCoast.x;
     // A step into the water is taken back to its surface.
     bool stop=ground>0.;
     if(!stop&&h<-.12){float k=step_*hdSat(h/(h-high));step_-=k;t-=k;ground=t;continue;}
     // The sheet of the lip hides what is behind it. Rays go on at its torn
     // edge, which stands in foam, through the window that the ocean opens in
     // it around the rider, and while there is hardly any foam in front of it.
     float now=X<D.x||A.z<-5.?0.:d<4.4?p.y-G.y:1.;
     if(!stop&&now*state<0.){
       vec3 o=p-eye;float a=dot(o,way)/len;
       if(t<3.6||lensIn.y>.5||a<len&&length(o-way*(a/len))<2.7||X<D.x+1.3*uCoast.x&&(T>.8||length(vec2(X-D.x,p.y-D.y))<1.6+2.*max(D.z,0.)))gate=min(gate,t);
       else{stop=true;float k=step_*hdSat(1.-state/(state-now));step_-=k;t-=k;}
     }
     // Foam around the lens is a white blur, a few metres deep.
     float veil=lensIn.y*(1.-smoothstep(3.,10.,t)),thin=max(airy,veil);
     float firm=(1.-smoothstep(4.,14.,t))*(1.-veil),hi=mix(mix(.16,.07,firm),mix(.22,.30,veil),thin),u=(hi-f)/(hi-mix(mix(-.30,-.12,firm),mix(-.30,-.62,veil),thin));
     float rho=mix(mix(9.,15.,firm),mix(4.,1.5,veil),thin)*fine*smoothstep(.3,1.5,t);
     // The two marches hand over to each other in a soft slice.
     float part=smoothstep(split,split+2.,A.z);
#ifdef NEAR
     rho*=1.-part;if(part==1.&&bare>.5)break;
#else
     rho*=part;
#endif
     float r0=old*smoothstep(0.,1.,was),r1=rho*smoothstep(0.,1.,u);
     float w=T*(1.-exp(-.5*(rho+old)*step_*(abs(u-was)>.01?(area(u)-area(was))/(u-was):smoothstep(0.,1.,u))));
     // A step that swallows the light at once is taken again, shorter.
     if(tb==0.&&!stop&&veil<.5&&T-w<.67&&back<2&&step_>.1+.005*t){back++;t-=.65*step_;step_*=.35;continue;}
     // Shade where a third of the light is gone. Solved inside the part of
     // the step that lies in foam, so the length of the steps does not show.
     float run=step_*(was<0.&&u>0.?u/(u-was):1.);
     if(tb==0.&&T-w<.67){float g=log(T/.67)/run;tb=t-run*(1.-min(1.,2.*g/(r0+sqrt(max(r0*r0+2.*(r1-r0)*g,1e-6)))));}
     sum+=w;depth+=w*(t-.5*run);mist+=w*thin;loose+=w*(1.-body);T-=w;was=u;old=rho;state=now;high=h;
     if(stop||T<.05)break;
     // Behind the visible surface and deep in the veil nothing changes fast.
     step_=pace*(max(f,0.)*mix(.6,.8,hdSat(f-.8))+max(.07+veil*(.30+.30*smoothstep(0.,-.8,f)),.012*t)*(tb>0.?2.2:1.));
     t+=step_;
     if(t>end||rd.y>0.&&p.y>A.w+3.&&lensIn.x<.5||d<-8.5&&rd.x<0.||d>7.5&&rd.x>0.)break;
   }
   if(ground==0.&&used==63&&T>.02&&rd.y<-.01)ground=t+max(high,0.)/-rd.y;
   // Foam and curtain keep the sun off the water at their feet. The water
   // knows the shadow of the crest only, the rest is added here.
   float dark=0.,milk=0.;vec3 pale=vec3(0.);
   if(ground>0.&&T>.02){
     vec3 p=eye+rd*ground;float f=foam(p,ground,1),sh=1.,sun=smoothstep(-.6,.8,G.x-G.z),d=X/uCoast.x,shone=hdSunlit(p),lit=shone*smoothstep(.6,-.6,X-D.x),calm=still,aside=smoothstep(1.2,3.,length(p.xz-vec2(lull.x,0.)));
     // Each march shades the water in its own share.
     float own=smoothstep(split,split+2.,A.z);
#ifdef NEAR
     own=1.-own;
#endif
     float feet=own*max(smoothstep(3.,1.,A.z)*step(-66.,A.z)*smoothstep(E.y-1.6,E.y,d),smoothstep(-.4,.2,C.z)*smoothstep(-2.4,-.6,X-C.x+C.y)*(1.-smoothstep(0.,1.,X-C.x-C.y)));
     // The torn foam is drawn up the wave. The water below it is milky.
     float left=remains(-p.z),rest=own*left*smoothstep(1.6,.6,abs(d+.4*left))*smoothstep(-7.,1.,A.z);
     if(sun*feet>.02)for(int i=1;i<=4;i++){float l=.35*float(i*i);sh=min(sh,.4+.9*foam(p+uSun*l,ground,1)/l);}
     if(rest>.004){
       // Walls between bubbles of all sizes. They thin out as the foam ages.
       // At flat angles they close, from above the water shows between them.
       vec3 o=turn(vec3(p.x-4.*uTime,.3*uTime,beat.z-p.z))/${TILE.toFixed(1)};float lod=log2(ground*${(.016*CUBE/64).toFixed(4)}/sqrt(max(-rd.y,.02))),net=2.8*rest-4.4+1.6*(1.-exp(.25/min(rd.y,-.01))),k=1.;
       for(int i=0;i<4;i++,k*=4.){vec2 n=(textureLod(lumps,o*k,max(0.,lod+2.*float(i))).rg-mean)*gain;net+=i<1?.6*n.r+.35*n.g:-(i<2?.8:.55)*n.r-.45*n.g;}
       float thin=smoothstep(.02,.3,rest)*aside,lace=.85*thin*smoothstep(-.2,.9,net),pool=.3*thin*smoothstep(-2.,.5,net)*(1.-lace),both=max(pool+lace,.001);
       milk=T*both;pale=milk*hdHaze(hdFroth(vec3(0.,1.,0.),-rd,sun*mix(.5,1.,hdSat(sh))*shone,1.)*(vec3(.17,.38,.45)*pool+.86*lace)/both,rd,ground);
     }
     dark=(T-milk)*feet*(1.-.8*calm)*max(.5*max(lit,sun)*(1.-sun*hdSat(sh)),.22*(1.-smoothstep(0.,.9,f)));
     // Above the small waves that the riders make.
     ground-=min(.4/max(-rd.y,.02),.12*ground);
   }
   dark+=milk;
   if(sum<.004){float al=dark>.004?dark:0.;outColor=vec4(al>0.?pale:vec3(0.),al);outDepth=vec4(ground*al,0.,0.,al);return;}
   if(tb==0.)tb=depth/sum;
   if(ground>0.)tb=min(tb,ground);
   mist/=sum;
   vec3 p=eye+rd*tb;
   float e=max(.05,.004*tb)*(1.+.6*mist*mist*smoothstep(4.,16.,tb)),f=foam(p,tb,3);
   float pf=puff,pw=wide,over=p.y-G.z,roof=X>D.x&&X<4.4*uCoast.x?smoothstep(-.3,.8,G.y-p.y):0.,deep=smoothstep(-2.6,.6,X/uCoast.x);
   keep=true;
   vec3 n=normalize(vec3(foam(p+vec3(e,0.,0.),tb,3),foam(p+vec3(0.,e,0.),tb,3),foam(p+vec3(0.,0.,e),tb,3))-f+1e-5);
   keep=false;
   float sh=1.;
   for(int i=1;i<=SHADE;i++){float l=.3*float(i*i);sh=min(sh,i==1?.45+.75*foam(p+uSun*l,tb,ROUGH)/l:.5+.8*foam(p+uSun*l,tb,1)/l);}
   // Light passes from bubble to bubble. That lifts the undersides and the
   // creases, the more the thinner the foam.
   float close=lensIn.y*(1.-smoothstep(4.,11.,tb)),soft=max(.8*mist*(.4+.6*smoothstep(5.,18.,tb)),close);
   n=normalize(n+vec3(0.,.35+.8*soft,0.)+uSun*.6*soft);
   float lit=smoothstep(-.6,.8,over)*hdSat(sh),fold=mix(smoothstep(mix(-2.6,-3.4,body),1.2,pf),1.,.5*soft);
   float open=mix(.55,1.,fold)*(1.-.45*roof*(1.-close)*deep);
   // Shade is filled by the bright foam around it, which takes the blue
   // out of it. In the tube the sun also glows through the lip.
   lit*=mix(.6,1.,fold);
   vec3 c=hdFroth(n,-rd,lit,open)+uSunE*(.017*open+.05*close+roof*(.030*(1.-deep)+vec3(.45,.8,.86)*.010)*(.65+.35*n.y)*mix(.6,1.,fold));
   c*=mix(mix(.45,.72,smoothstep(5.,18.,tb)),1.,fold);
   // Under the wash the water shows through thin places.
   c=mix(c,vec3(.16,.31,.35),close*.55*smoothstep(.3,-1.7,.7*pw+.3*pf));
   c=mix(c,vec3(dot(c,vec3(.3,.4,.3))),.16*(1.-lit))*mix(vec3(1.),vec3(.86,.94,1.03),roof*(1.-close));
   c=hdHaze(c,rd,tb);
   float al=min(1.,sum*1.05);
   outColor=vec4(c*al+pale,min(1.,al+dark));
   // A little nearer, so that the ripples of the lip do not cut into it.
   outDepth=vec4(mix(tb<gate?tb-min(.5,.04*tb):tb+.2,min(tb,1.2),close)*al,loose/sum*al,0.,al);
 }`;

const buffers=`
 uniform sampler2D color,depth;
 uniform mat3 lens;`;

// The foam runs over up to a tenth of the picture in one exposure. It is
// smeared at its own low resolution, past its edges.
const flatVertex='varying vec2 vUv;void main(){vUv=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}';
const smearShader=buffers+`
 varying vec2 vUv;
 uniform mat3 back;
 uniform vec3 shift;         // how far still water moves past the lens during the exposure
 layout(location=0) out highp vec4 outColor;
 layout(location=1) out highp vec4 outDepth;
 void main(){
   vec2 px=.5/vec2(textureSize(depth,0));vec4 c=vec4(0.),z=textureLod(depth,vUv,0.);float t=3.;
   vec4 o=z*4.;for(int i=0;i<12;i++){float a=float(i)*2.4;o+=textureLod(depth,vUv+px*(5.+3.*float(i))*vec2(cos(a),sin(a)),0.);}
#ifndef NEAR
   // Beside the foam the picture moves as the foam next to it does.
   if(o.a<.004){outColor=outDepth=vec4(0.);return;}
   t=o.r/o.a;
#endif
   vec3 ray=lens*vec3(vUv*2.-1.,1.);float far=length(ray);vec3 q=back*(ray*mix(t,z.r/max(z.a,.001),smoothstep(0.,.2,z.a))/far+shift);
   vec2 run=q.z>.05?q.xy/q.z*.5+.5-vUv:vec2(0.);run*=min(1.,.05/max(length(run),1e-5));z=c;
   for(int i=0;i<14;i++){vec2 o=vUv+run*((float(i)+.5)/14.-.5);c+=textureLod(color,o,0.);z+=textureLod(depth,o,0.);}
   // Depth along the view. The second one is for the mist: the splash stands
   // in the mist that it throws up, so it hides only what is far behind it.
   z/=14.;z.r/=far;
#ifdef NEAR
   z.g=z.r;
#else
   z.g=z.r+10.*z.g;
#endif
   outColor=c/14.;outDepth=vec4(z.rg,step(.002,o.a+z.a),z.a);
 }`;

// Blend the foam into the scene. Its own depth lets riders, the lip and
// the water hide it with clean edges. The picture is cut into tiles, and
// those without foam nearby are dropped.
const tileVertex=buffers+`
 attribute vec2 tile;
 varying vec2 vUv;
 void main(){
   float any=0.;for(int i=0;i<9;i++)any+=textureLod(depth,tile+vec2(i%3-1,i/3-1)/vec2(${3*TX},${3*TY}),0.).b;
   vUv=position.xy*.5+.5;gl_Position=any>0.?vec4(position.xy,0.,1.):vec4(2.,2.,2.,1.);
 }`;
const blendShader=buffers+`
 varying vec2 vUv;
 uniform vec2 clip;
 void main(){
   vec2 px=.5/vec2(textureSize(depth,0));vec4 c=vec4(0.),z=c;
   for(int i=0;i<4;i++)z+=.25*textureLod(depth,vUv+px*(2.*vec2(i&1,i>>1)-1.),0.);
   if(z.a<.004)discard;
   float t=z.r/max(z.a,.001);
#ifdef SOLID
   // Thin foam moves back, so that spray behind it shows through.
   if(z.a<.25)discard;
   float d=1.-smoothstep(.25,.75,z.a);t=z.g/z.a+45.*d*d*d;
#else
   for(int i=0;i<4;i++)c+=.25*textureLod(color,vUv+px*(2.*vec2(i&1,i>>1)-1.),0.);
#endif
   gl_FragDepth=clamp(.5+.5*(clip.x+clip.y/t),0.,1.);
   gl_FragColor=c;
 }`;

// Tiling noise made of rounded bumps with soft valleys: r coarse, g fine.
function bakeLumps(renderer){
 const wide=CUBE*ACROSS,t=target(wide,CUBE*CUBE/ACROSS,{type:T.UnsignedByteType,minFilter:T.NearestFilter,magFilter:T.NearestFilter});
 const p=pass(`
   vec3 h3(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
   float grad(vec3 p,float n){
     vec3 i=floor(p),f=fract(p),u=f*f*f*(f*(f*6.-15.)+10.);float r=0.;
     for(int k=0;k<8;k++){vec3 o=vec3(k&1,(k>>1)&1,k>>2);vec3 g=h3(mod(i+o,n)+n*3.1)*2.-1.;vec3 w=mix(1.-u,u,o);r+=dot(g,f-o)*w.x*w.y*w.z;}
     return r;
   }
   float cells(vec3 p,float n){
     vec3 i=floor(p),f=fract(p);float a=0.;
     for(int z=-1;z<=1;z++)for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec3 g=vec3(x,y,z),o=g+h3(mod(i+g,n)+n*1.7)-f;a+=exp(-11.*dot(o,o));}
     return 1.+log(a+.006)/11.;
   }
   void main(){
     vec2 c=floor(gl_FragCoord.xy),tile=floor(c/${CUBE}.);
     vec3 q=vec3(mod(c,${CUBE}.),tile.x+tile.y*${ACROSS}.)/${CUBE}.;
     q+=.06*vec3(grad(q*4.,4.),grad(q*4.+17.,4.),grad(q*4.+31.,4.));
     gl_FragColor=clamp(vec4(cells(q*4.,4.),cells(q*9.,9.),0.,1.),0.,1.);
   }`);
 p.draw(renderer,t);
 const raw=new Uint8Array(wide*t.height*4),data=new Uint8Array(CUBE**3*2),sum=[0,0],square=[0,0];
 renderer.readRenderTargetPixels(t,0,0,wide,t.height,raw);
 for(let z=0,o=0;z<CUBE;z++)for(let y=0;y<CUBE;y++){
   let i=((Math.floor(z/ACROSS)*CUBE+y)*wide+(z%ACROSS)*CUBE)*4;
   for(let x=0;x<CUBE;x++,i+=4){data[o++]=raw[i];data[o++]=raw[i+1]}
 }
 let n=0;for(let i=0;i<data.length;i+=14,n++)for(let k=0;k<2;k++){const v=data[i+k]/255;sum[k]+=v;square[k]+=v*v}
 t.dispose();p.material.dispose();
 const out=new T.Data3DTexture(data,CUBE,CUBE,CUBE),mean=sum.map(v=>v/n),gain=mean.map((m,k)=>1/Math.sqrt(square[k]/n-m*m));
 out.format=T.RGFormat;out.type=T.UnsignedByteType;out.wrapS=out.wrapT=out.wrapR=T.RepeatWrapping;out.unpackAlignment=1;
 out.minFilter=T.LinearMipmapLinearFilter;out.magFilter=T.LinearFilter;out.generateMipmaps=true;out.needsUpdate=true;
 return {texture:out,mean:new T.Vector2(...mean),gain:new T.Vector2(...gain)};
}

// Closed tubes of eight corners along the course, and one box.
function shell(){
 const pos=[],idx=[],n=RINGS;
 for(let part=0;part<3;part++)for(let j=0;j<n;j++)for(let k=0;k<8;k++){
   const i=pos.length/3;pos.push(k,part,(j+.5)/n);
   if(j){const a=i-8,b=(k+1)%8-k;part<2?idx.push(a,a+b,i,a+b,i+b,i):idx.push(a,i,a+b,a+b,i,i+b)}
 }
 const o=pos.length/3;for(let k=0;k<8;k++)pos.push(k,3,0);
 for(const [a,b,c,d] of [[0,2,3,1],[4,5,7,6],[0,1,5,4],[2,6,7,3],[0,4,6,2],[1,3,7,5]])idx.push(o+a,o+b,o+c,o+a,o+c,o+d);
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(idx);return g;
}

function mosaic(){
 const pos=[],tile=[],idx=[];
 for(let y=0;y<TY;y++)for(let x=0;x<TX;x++){
   const o=pos.length/3;idx.push(o,o+1,o+3,o,o+3,o+2);
   for(let k=0;k<4;k++){pos.push((x+(k&1))/TX*2-1,(y+(k>>1))/TY*2-1,0);tile.push((x+.5)/TX,(y+.5)/TY)}
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('tile',new T.Float32BufferAttribute(tile,2));g.setIndex(idx);return g;
}

export function makeBreaker(env,group){
 const {renderer,u}=env,size=new T.Vector2(),noise=bakeLumps(renderer);
 const own={
   rows:{value:new T.Vector3(SCALE,SPREAD,START)},line:{value:null},bed:{value:null},lumps:{value:noise.texture},mean:{value:noise.mean},gain:{value:noise.gain},
   beat:{value:new T.Vector3()},eye:{value:new T.Vector3()},way:{value:new T.Vector3(0,0,-1)},hole:{value:new T.Vector4(0,0,1,-9)},seal:{value:0},lull:{value:new T.Vector3()},split:{value:-99},
   lens:{value:new T.Matrix3()},back:{value:new T.Matrix3()},shift:{value:new T.Vector3()},
   clip:{value:new T.Vector2()},span:{value:null},color:{value:null},depth:{value:null},view:{value:new T.Matrix4()}
 };
 // The far march leaves the wash around the lens to the near one.
 const uniforms={...u,...own},distant={...uniforms,hole:{value:new T.Vector4(0,0,1,-9)}},near={...own,color:{value:null},depth:{value:null}};
 const line=target(COLS,ROWS),bed=target(WIDE,ROWS/2);
 const drawLine=pass(lineShader,uniforms),drawBed=pass(bedShader,uniforms);
 const stage=new T.Scene(),still=new T.Camera(),quad=new T.BufferGeometry(),tiles=mosaic();
 quad.setAttribute('position',new T.BufferAttribute(new Float32Array([-1,-1,0,3,-1,0,-1,3,0]),3));
 const mesh=(shape,material)=>{const m=new T.Mesh(shape,new T.ShaderMaterial({depthTest:false,depthWrite:false,blending:T.NoBlending,...material}));m.frustumCulled=false;stage.add(m);return m};
 const march=(uniforms,defines)=>mesh(quad,{uniforms,defines,vertexShader:rayVertex,fragmentShader:marchShader,glslVersion:T.GLSL3});
 const hull=mesh(shell(),{uniforms:distant,vertexShader:hullVertex,fragmentShader:spanShader,side:T.DoubleSide,
   blending:T.CustomBlending,blendEquation:T.MaxEquation,blendSrc:T.OneFactor,blendDst:T.OneFactor});
 const far=march(distant,{}),veil=march(uniforms,{NEAR:1}),clear=new T.Color();
 const smear=defines=>mesh(quad,{uniforms:{...own,color:{value:null},depth:{value:null}},defines,vertexShader:flatVertex,fragmentShader:smearShader,glslVersion:T.GLSL3});
 const blur=smear({}),blur1=smear({NEAR:1}),feed=(uniforms,{texture})=>{uniforms.color.value=texture[0];uniforms.depth.value=texture[1]};
 const buffer=(w,h)=>{
   const v=new T.WebGLMultipleRenderTargets(w,h,2,{type:T.HalfFloatType,depthBuffer:false});
   for(const x of v.texture){x.minFilter=x.magFilter=T.LinearFilter;x.generateMipmaps=false}
   return v;
 };
 // A running game smears the foam over more than ten pixels, so a third of
 // the resolution is enough, and a sixth around the lens. Still pictures get
 // more, in buffers of their own that are made when the first one is drawn.
 const sets={};let set=null,lens=null,w=0,h=0;
 const add=share=>{const a=Math.ceil(w/share),b=Math.ceil(h/share);return sets[share]={view:buffer(a,b),out:buffer(a,b),span:share<4?target(a,b):null}};
 function resize(still){
   const far=still?2:3,near_=still?4:6;renderer.getDrawingBufferSize(size);
   if(size.x!==w||size.y!==h){for(const k in sets){for(const x of Object.values(sets[k]))x?.dispose();delete sets[k]}w=size.x;h=size.y}
   set=sets[far]||add(far);lens=sets[near_]||add(near_);
   own.span.value=set.span.texture;feed(blur.material.uniforms,set.view);feed(own,set.out);feed(blur1.material.uniforms,lens.view);feed(near,lens.out);
 }
 const make=(name,order,uniforms,extra)=>{
   const m=new T.Mesh(tiles,new T.ShaderMaterial({uniforms,vertexShader:tileVertex,fragmentShader:blendShader,transparent:true,...extra}));
   m.name=name;m.renderOrder=order;m.frustumCulled=m.visible=false;m.material.userData.hd=true;m.layers.set(2);group.add(m);return m;
 };
 const over={depthWrite:false,premultipliedAlpha:true,blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,blendEquation:T.AddEquation};
 // Dense foam also leaves its depth for the spray to test against.
 const dense={defines:{SOLID:1},colorWrite:false};
 const soft=make('HD white water',1,own,over),solid=make('HD white water depth',1.1,own,dense);
 // Foam around the lens covers the mist at the shore too, which is drawn at 2.
 const soft1=make('HD white water at the lens',2.2,near,{...over,defines:{NEAR:1}}),solid1=make('HD white water at the lens depth',2.3,near,dense);
 const seen=new T.Matrix4(),proj=new T.Matrix4(),inverse=new T.Matrix4(),last=new T.Vector3(),goal=new T.Vector3(),ahead=new T.Vector3();
 let travel=0,ride=null,shut=0;
 // May foam surround the lens? It stands in the slices behind the collapse.
 function foamy({x,y,z}){
   const s=ride.d-z,q=ride.phase(s),{bands,lateral}=ride.coast,gap=breakDistance(q,ride.t,bands),at=x/lateral-axis(q,ride.t);
   return gap<4&&gap>-30&&at>-6&&at<6.4&&y-ride.surface(x,s,ride.t)<(gap>-8?9:4.8)*(1-.75*own.lull.value.y*ramp(1,6,-gap));
 }
 const draw=(mesh,to)=>{for(const m of stage.children)m.visible=m===mesh;renderer.setRenderTarget(to);renderer.render(stage,still)};
 function trace(camera,late){
   const e=camera.matrixWorld.elements,p=camera.projectionMatrix.elements,hole=own.hole.value;
   seen.copy(camera.matrixWorld);proj.copy(camera.projectionMatrix);
   own.eye.value.setFromMatrixPosition(camera.matrixWorld);
   own.way.value.subVectors(goal,own.eye.value);hole.z=Math.max(.04,own.way.value.lengthSq());
   const x=1/p[0],y=1/p[5];
   own.lens.value.set(e[0]*x,e[4]*y,-e[8], e[1]*x,e[5]*y,-e[9], e[2]*x,e[6]*y,-e[10]);
   own.back.value.copy(own.lens.value).invert();
   own.clip.value.set(-p[10],p[14]);
   own.view.value.multiplyMatrices(camera.projectionMatrix,inverse.copy(camera.matrixWorld).invert());
   const inside=!late&&(hole.y>0&&hole.w>-1.5||foamy(own.eye.value)),was=soft1.visible;
   own.split.value=inside?4.5:-99;distant.hole.value.copy(hole);if(inside)distant.hole.value.w=-9;
   // The mist runs softly over the foam around the lens until the wash has closed the view.
   if(!late){soft1.visible=inside;solid1.visible=inside&&shut>.5}
   const old=renderer.getRenderTarget(),auto=renderer.autoClear,alpha=renderer.getClearAlpha();
   renderer.getClearColor(clear);renderer.setClearColor(0x000000,0);renderer.autoClear=true;
   const open=!inside||shut<.98;if(open)draw(hull,set.span);
   draw(open?far:null,set.view);draw(open?blur:null,set.out);
   if(inside)draw(veil,lens.view);
   if(inside||late&&was)draw(inside?blur1:null,lens.out);
   renderer.setRenderTarget(old);renderer.autoClear=auto;renderer.setClearColor(clear,alpha);
 }
 // The picture may be taken from another camera than the one update() saw.
 soft.onBeforeRender=(r,scene,camera)=>{if(!seen.equals(camera.matrixWorld)||!proj.equals(camera.projectionMatrix))trace(camera,true)};
 return {update(f){
   const {r,camera}=f,on=!r.offshore&&r.coast.height>.02&&group.visible;
   soft.visible=solid.visible=on;ride=r;
   if(!on){soft1.visible=solid1.visible=false;return}
   resize(f.review||!(f.dt>0));
   const t=r.t,cycle=Math.floor(t/BEAT);
   own.beat.value.set(((cycle%16)+16)%16,t/BEAT-cycle,((r.d%WRAP)+WRAP)%WRAP);
   // The wash goes over the rider. The view of them stays open until then.
   // Afterwards the collapse rolls on and the foam around them sinks, but
   // not for a rider who is beside it.
   const wash=r.washPressure||0,near_=ramp(0,1,wash),{bands,lateral}=r.coast,q=r.phase(r.d);
   const past=-breakDistance(q,t,bands),toe=washCentre(q,t,bands)-2.3,among=ramp(toe-2.5,toe-.5,r.x/lateral-axis(q,t));
   // Once the wash has hit, the view from outside opens on the tumbling rider, live and in the replay.
   const hit=r.crashAge>=0,film=f.fp?0:f.review?1:hit?ramp(.1,.55,r.crashAge):0,mix=(a,b)=>a+(b-a)*film;
   shut=(1-film)*ramp(.6,1,wash);own.lull.value.set(r.x,among*ramp(0,5,past),r.swallowed&&hit?1-(f.fp?ramp(.7,2.2,r.crashAge):ramp(.1,.8,r.crashAge)):0);
   if(f.fp)goal.copy(camera.position).add(ahead.set(0,0,-9).applyQuaternion(camera.quaternion));else goal.set(r.x,hit?mix(r.y+.9,r.fall.focus.y+.3):r.y+.9,0);
   if(f.review&&f.fp)own.hole.value.set(0,0,1,-9);
   else own.hole.value.set(mix(2.1-1.1*near_,1.6),mix((f.fp?6:4.6)*(1-.5*near_),3.2),1,mix(3.4*ramp(.2,1,wash)-1.5*(1-ramp(.05,.3,wash)),-9));
   own.seal.value=(1-film)*Math.max(shut,hit?among*ramp(-3,0,past):0);
   // Displacement of still water relative to the lens, for the blur.
   // A paused picture keeps the exposure it had.
   if(f.dt>0||f.jump||r.d!==travel||!last.equals(camera.position)){
     const k=f.dt>0&&!f.jump?.5*Math.min(1,1/60/f.dt):0;
     own.shift.value.set(last.x-camera.position.x,last.y-camera.position.y,r.d-travel+last.z-camera.position.z).multiplyScalar(k);
     last.copy(camera.position);travel=r.d;
   }
   own.line.value=null;drawLine.draw(renderer,line);own.line.value=line.texture;
   own.bed.value=null;drawBed.draw(renderer,bed);own.bed.value=bed.texture;
   trace(camera);
 }};
}
