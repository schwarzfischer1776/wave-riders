// Fluid on the surface, simulated on the GPU. Foam floats on the water and
// is carried up the face by the stream, torn by eddies and swept aside by
// the plume of air trapped below it. A second field holds the small waves
// made by boards, boats and splashes. Read both in a shader through fluidLib.
import * as T from './three.module.js';
import {axis,hollowness,surfHeight,surfFace} from './water.js';
import {hdUniforms,hdLib,surfLib,pass,target} from './hd-common.js';
const {sin,cos,min,max,abs,exp,floor,ceil,hypot,atan2}=Math;

export const fluidLib=`
 // Three nested windows: uFoam reaches 145 m ahead, uFoamFine 39 m, and
 // uFoamNear holds the wake right behind the rider in full detail. Only
 // the widest has mip levels. Where a pixel covers several texels of a
 // finer one, the next wider window takes over.
 uniform sampler2D uFoamFine,uFoamNear;
 uniform vec4 uFoamFineRect,uFoamNearRect;
 uniform float uFluidPx;       // radians per pixel
 uniform vec4 uWakePath;       // the fresh wake of the rider: its place at the tail and at its end
 uniform vec3 uWakeForm;       // how far it bends sideways, relative width, 1 while the board is wet
 // Footprint of a pixel on the sea in metres: its short and its long side.
 // A vertex shader has to assume a flat sea. A fragment shader knows the real
 // slope of the water, which matters most where it leans away from the eye.
 float hdFootprint(vec2 xs,out vec2 across,out vec2 along){
   vec2 e=xs-vec2(cameraPosition.x,uTravel-cameraPosition.z);
   float g=dot(e,e),h=max(1.5,cameraPosition.y-mix(min(uRider.y,0.),uRider.y,uSea)),w=g+h*h,size=w*uFluidPx/h;
   e*=inversesqrt(max(g,1e-4));
   across=vec2(-e.y,e.x)*sqrt(w)*uFluidPx;along=e*size;
#ifdef gl_FragDepthEXT
   vec2 p=dFdx(xs),q=dFdy(xs);
   float A=dot(vec2(p.x,q.x),vec2(p.x,q.x)),B=p.x*p.y+q.x*q.y,C=dot(vec2(p.y,q.y),vec2(p.y,q.y)),k=.5*(A-C),l=sqrt(.5*(A+C)+sqrt(k*k+B*B));
   // Called inside a branch, the derivatives may be nonsense at its border.
   // Within these bounds that costs a little sharpness and no more.
   float real=clamp(l,.05*size,8.*size);
   vec2 way=k>0.?vec2(l*l-C,B):vec2(B,l*l-A);way=dot(way,way)>1e-16?normalize(way):e;
   along=way*real;across=vec2(-way.y,way.x)*min(real,abs(p.x*q.y-p.y*q.x)/max(l,1e-5));
   size=real;
#endif
   return size;
 }
 // 1 inside a window of the simulation, 0 at its edge.
 float hdInside(vec2 xs,vec4 rect,vec2 rim){
   vec2 q=(xs-rect.xy)*rect.zw,e=smoothstep(vec2(0.),rim,.5-abs(q-.5));
   return e.x*e.y;
 }
 // xs = (x, s) in metres. r foam 0..1, g air trapped under the surface
 // 0..1, b age of the foam in seconds, a how far the stream has carried it
 // along x since it formed, in metres.
 vec4 hdFoam(vec2 xs){
   // In a storm half of the water carries no foam at all, and one look at a
   // coarse level of the widest window settles that.
   if(uSea>.5&&textureLod(uFoam,xs*uFoamRect.zw,4.).r<5e-5)return vec4(0.);
   vec2 a,b;float size=hdFootprint(xs,a,b);
   float n=hdInside(xs,uFoamNearRect,vec2(.12,.08))*(1.-smoothstep(.06,.12,size));
   float f=n<1.?hdInside(xs,uFoamFineRect,vec2(.10))*(1.-smoothstep(.26,.44,size)):0.;
   vec4 c=vec4(0.);
   if(n<1.&&f<1.){
     float w=hdInside(xs,uFoamRect,vec2(.10,.08));
     if(w>0.)c=textureGrad(uFoam,xs*uFoamRect.zw,a*uFoamRect.zw,b*min(1.,8./size)*uFoamRect.zw)*w;
   }
   if(f>0.){
     // Samples no further apart than the texels, spread a little beyond the
     // pixel. Gaps between them would turn the strands into rows of dots.
     vec2 p=xs*uFoamFineRect.zw,k=b*uFoamFineRect.zw;
     vec4 m=textureLod(uFoamFine,p-.2*k,0.)+textureLod(uFoamFine,p+.2*k,0.);
     if(size>.12)m=.68*m+.32*(textureLod(uFoamFine,p-.6*k,0.)+textureLod(uFoamFine,p+.6*k,0.));
     c=mix(c,.5*m,f);
   }
   if(n>0.){
     vec2 p=xs*uFoamNearRect.zw,k=.25*b*uFoamNearRect.zw;
     c=mix(c,size>.035?.5*(textureLod(uFoamNear,p-k,0.)+textureLod(uFoamNear,p+k,0.)):textureLod(uFoamNear,p,0.),n);
   }
   c.ba/=max(c.r,.01);
   return vec4(min(c.r,1.),min(c.g,1.),c.ba);
 }
 // 1 on the rider's own wake, up to about ten metres behind the board. For
 // effects that change old foam and should spare what was only just laid.
 float hdWake(vec2 xs){
   vec2 e=uWakePath.xy-uWakePath.zw,q=uWakePath.xy-xs;float L=max(length(e),.5);e/=L;
   float b=dot(q,e),u=clamp(b/L,0.,1.),v=dot(q,vec2(-e.y,e.x))-uWakeForm.x*u*(1.-u);
   return uWakeForm.z*smoothstep(-1.,-.3,b)*(1.-smoothstep(.7,1.,b/L))*(1.-smoothstep(.75,1.3,abs(v)/((.24+.085*max(b,0.))*uWakeForm.y)));
 }
 // Height in metres and its slope along x and s.
 vec3 hdRipple(vec2 xs){
   vec2 a,b;float near=hdInside(xs,uRippleRect,vec2(.12));
   if(near<=0.)return vec3(0.);
   near*=1.-smoothstep(.16,.38,hdFootprint(xs,a,b));
   if(near<=0.)return vec3(0.);
   vec2 p=xs*uRippleRect.zw,k=.3*b*uRippleRect.zw;
   return (textureLod(uRipple,p-k,0.).rba+textureLod(uRipple,p+k,0.).rba)*near*.5;
 }
`;

// Every window is a torus: a texel always holds the same place modulo the
// size of the window. Moving the window rewrites only the rows it uncovers.
const windowVertex=hdUniforms+hdLib+surfLib+`
 uniform vec4 win;             // lower corner minus the rider, size, in metres
 uniform vec2 turn;            // the same corner as a fraction of the size
 uniform vec3 old;             // lower corner of the last frame, 0 if there was none
 uniform float root;           // 1 for the widest window, which seeds itself
 varying vec2 tc,rel;          // texture coordinates, metres from the rider
 varying vec4 sea;             // stream along x, breaking water, trough, loss over the lip
 varying vec4 seed;            // foam, age and drift of a sea that has always run, cosine of the face
 // Horizontal speed of the water that climbs the face, cosine of its slope.
 vec2 stream(float x,float s,float d){
   if(uSea>.5)return vec2(0.,1.);
   float p=s*uCoast.y,h=hollowness(p,uTime),e=.1;
   float slope=surfHeight(p,uTime)*uCoast.z*(surfFace(d+e,h)-surfFace(d-e,h))/(2.*e*uCoast.x),lean=1./sqrt(1.+slope*slope);
   return vec2(hdFlow(vec2(x,s))*lean,lean);
 }
 // Where water breaks. The same function slows the ride.
 float breaking(float x,float s,float d,float t){
   if(uSea>.5){
     float p=stormPhase(x,s,t),rim=ramp(19.5,22.8,abs(x))*(1.-ramp(24.,28.,abs(x)));
     return max(.95*stormSet(p,s,t)*ramp(.90,1.,sin(p)),.36*rim);
   }
   // The lip lands and throws its foam outward. What climbs the face behind it
   // wells up from below and is clear.
   return foamAt(x/uCoast.x,s*uCoast.y,t,uCoast.w/uCoast.x,uShape.y,uShape.z,uCoast.z)*(1.-ramp(3.,3.7,d))*(1.-.95*hollowness(s*uCoast.y,t)*ramp(-.9,.3,d));
 }
 void main(){
   vec2 tile=vec2(mod(position.z,2.),floor(position.z*.5));
   tc=mix(mix(turn,vec2(0.),tile),mix(vec2(1.),turn,tile),position.xy);
   rel=win.xy+(tc-turn+tile)*win.zw;
   float x=uRider.x+rel.x,s=uRider.z+rel.y,p=s*uCoast.y,a=uSea>.5?-1e3:axis(p,uTime),d=x/uCoast.x-a;
   vec2 v=stream(x,s,d);
   sea=vec4(v.x,breaking(x,s,d,uTime),0.,0.);
   if(uSea<.5){
     sea.z=ramp(-9.,-6.,d)*(1.-ramp(-3.5,-1.5,d))*washScale(uCoast.z);
     sea.w=hollowness(p,uTime)*(ramp(4.5,5.4,d)+.7*ramp(-.7,.3,d)*(1.-ramp(3.,4.,d)));
   }
   // Follow the stream back in time to everything that broke on the way.
   seed=vec4(0.,0.,0.,v.y);
   vec2 q=(rel-old.xy)/win.zw;
   if(root>.5&&(old.z<.5||any(lessThan(q,vec2(.03)))||any(greaterThan(q,vec2(.97))))){
     float sum=1e-4,most=0.,from=x;
     for(int i=0;i<9;i++){
       float t=float(i)*.5,w=breaking(from,s,from/uCoast.x-a,uTime-t)*exp(-.30*t);
       most=max(most,w);w*=w;sum+=w;seed.yz+=w*vec2(t,x-from);
       from-=.5*stream(from,s,from/uCoast.x-a).x;
     }
     seed.xyz=vec3(most,seed.yz/sum);
   }
   gl_Position=vec4(tc*2.-1.,0.,1.);
 }`;

// Catmull-Rom in five fetches. Repeated linear filtering would blur the
// filaments away within a second.
const sharp=`
 vec4 sharp(sampler2D t,vec2 p){
   vec2 size=vec2(textureSize(t,0)),q=p*size-.5,i=floor(q),f=q-i;
   vec2 a=f*(-.5+f*(1.-.5*f)),d=f*f*(-.5+.5*f),m=1.-a-d,o=(i+.5+f*(.5+f*(2.-1.5*f))/m)/size;
   vec2 lo=(i-.5)/size,hi=(i+2.5)/size;
   vec4 c=textureLod(t,o,0.)*m.x*m.y+textureLod(t,vec2(lo.x,o.y),0.)*a.x*m.y+textureLod(t,vec2(hi.x,o.y),0.)*d.x*m.y
     +textureLod(t,vec2(o.x,lo.y),0.)*m.x*a.y+textureLod(t,vec2(o.x,hi.y),0.)*m.x*d.y;
   return c/(m.x*m.y+(a.x+d.x)*m.y+m.x*(a.y+d.y));
 }`;
// Noise with f periods in 512 m, so it repeats exactly where the grain does.
// The mip level follows the size of a texel: wide strides at full
// resolution would alias and cost five times as much.
const grit=`
 uniform float cell;           // size of a texel in metres
 vec4 grit(vec2 p,float f){return textureLod(uNoise,p*(f/512.),log2(max(1.,f*cell)));}`;

// State: foam, trapped air, foam * age, foam * drift. The products mix
// correctly when two patches meet.
const foamFragment=hdUniforms+hdLib+sharp+grit+`
 uniform sampler2D prev,parent,child,swirl;
 uniform vec4 win,up,down,inner; // up and down map metres from the rider to the wider and the finer window. inner is the place of the finer one, if any
 uniform vec3 old;
 uniform vec2 grain;           // place of the rider modulo 512 m, the period of all noise
 uniform vec3 live;            // heading of the rider and length of the wake that is drawn in every frame
 uniform float dt,root,lag;    // lag: how long ago the wider window was drawn
 varying vec2 tc,rel;varying vec4 sea,seed;
 // Offset of the noise that rides on a patch of foam: how far it has drifted
 // and when it was born. Without the time, all that leaves the landing lip at
 // one place would share one pattern and fade in stripes along the stream.
 vec2 born(vec4 q){float r=max(q.r,.03);return vec2(q.a/r+3.5*(uTime-q.b/r),0.);}
 // Foam gathers on the borders of cells and thins out inside them.
 float holes(vec2 m){return .62*grit(m,44.).g+.38*grit(m+.37,116.).g;}
 void main(){
   vec2 p=rel+grain,from=rel-old.xy;
   vec4 q;
   // Texels whose water came from outside the old window. The stream may
   // reach further within a frame than a fine texel.
   vec2 rim=3.*cell+vec2(9.,2.)*dt;
   if(old.z<.5||any(lessThan(from,rim))||any(greaterThan(from,win.zw-rim))){
     if(root<.5){
       q=textureLod(parent,(rel-vec2(sea.x*lag,0.))*up.xy+up.zw,0.);
       q.ba+=q.r*lag*vec2(1.,sea.x);
       q.rba*=smoothstep(.0,.42,q.r+.5*(.24-holes(p-born(q))));
     }else{
       float n=holes(p-vec2(seed.z+3.5*(uTime-seed.y),0.)),big=grit(p,9.).r;
       float r=smoothstep(.30,.85,seed.x*1.15+(big-.5)*1.3*(1.-seed.x*seed.x))*exp(-seed.y*mix(.10,.60,smoothstep(.08,.42,n)));
       q=vec4(r,seed.x*exp(-seed.y*.9),r*seed.y,r*seed.z);
     }
   }else{
     vec4 c=texelFetch(prev,ivec2(gl_FragCoord.xy),0);
     // Rising bubbles drag water up. It spreads at the surface, clears
     // the middle of a wake and gathers the foam along both of its edges.
     float h=max(.12,2.*cell),plume=.20;vec2 e=h/win.zw;
     float l=textureLod(prev,tc-vec2(e.x,0.),0.).g,r=textureLod(prev,tc+vec2(e.x,0.),0.).g;
     float b=textureLod(prev,tc-vec2(0.,e.y),0.).g,f=textureLod(prev,tc+vec2(0.,e.y),0.).g;
     float lap=(l+r+b+f-4.*c.g)/(h*h);
     vec2 v=plume*vec2(l-r,b-f)/(2.*h);
     // Eddies ride with the water. They fade together with the air.
     vec2 m=p-born(c);
     vec4 big=textureLod(swirl,m*(32./512.)+vec2(.011,-.007)*uTime,log2(max(1.,16.*cell)));
     vec4 small=textureLod(swirl,m*(90./512.)-vec2(.017,.023)*uTime,log2(max(1.,45.*cell)));
     v+=(.10+1.15*c.g)*(.60*big.xy+.34*big.zw+.32*small.xy+.30*small.zw);
     // The wake right behind the rider is laid down anew in every frame. Here
     // the foam only drifts, or its older copies would show beside the new one.
     float back=-dot(rel,live.xy),free=1.;
     if(live.z>0.&&back>-3.&&back<live.z)free=max(smoothstep(.72,1.,back/live.z),smoothstep(.6,1.,abs(dot(rel,vec2(live.y,-live.x)))/mix(4.5,9.,uSea)));
     v*=free;
     v.x=v.x*seed.w+sea.x;
     q=max(sharp(prev,tc-v*dt/win.zw),0.);
     float age=q.b/max(q.r,.02),n=holes(p-born(q));
     float rate=mix(.07,.60,smoothstep(.10,.44,n))*smoothstep(0.,2.2,age)+.45*smoothstep(4.5,8.,age)+sea.w*(.9+3.2*smoothstep(.06,.40,n));
     q.rba*=exp(dt*(clamp(plume*lap,-1.1,1.)*free-rate));
     q.rba*=max(0.,1.-.02*dt/max(q.r,.001));
     q.g=mix(q.g,(l+r+b+f)*.25,min(.5,.02*dt/(h*h)))*exp(-dt*(.75+2.*sea.w));
     q.b+=q.r*dt;q.a+=q.r*sea.x*dt;
     if(q.r>1.)q.rba/=q.r;
   }
   // Breaking water, in ragged patches where it only just breaks and in lace
   // along their borders.
   float ragged=grit(p,40.).r;
   if(sea.y>.02){
     float big=grit(p+vec2(.23,-.17)*uTime,9.).r,thin=1.-sea.y*sea.y;
     float want=smoothstep(.42,.70,sea.y*1.2+(1.1*(big-.5)+.6*(ragged-.5)+1.3*(.24-holes(p)))*thin);
     q=mix(q,vec4(1.,1.,0.,0.),want*(1.-exp(-7.*dt)));
   }
   // Old foam adrift in the trough. The face draws it out into streaks.
   q.r+=(1.-q.r)*.5*dt*sea.z*smoothstep(.60,.74,grit(p+vec2(0.,.11)*uTime,14.).r)*smoothstep(.45,.75,ragged);
   // The finer window inside this one knows better.
   vec2 o=(rel-inner.xy)/max(inner.zw,vec2(1e-3)),w=smoothstep(vec2(.01),vec2(.05),.5-abs(o-.5));
   if(inner.z>0.&&w.x*w.y>0.){
     // A tent two texels wide. Strands narrower than a texel would turn
     // into rows of dots under a smaller one.
     vec2 c=rel*down.xy+down.zw,k=.65*cell*down.xy,l=vec2(k.x,-k.y),m=vec2(k.x,0.),n=vec2(0.,k.y);
     q=mix(q,.25*textureLod(child,c,0.)+.125*(textureLod(child,c+m,0.)+textureLod(child,c-m,0.)+textureLod(child,c+n,0.)+textureLod(child,c-n,0.))
       +.0625*(textureLod(child,c+k,0.)+textureLod(child,c-k,0.)+textureLod(child,c+l,0.)+textureLod(child,c-l,0.)),w.x*w.y);
   }
   gl_FragColor=q;
 }`;

// Deep water waves: dh/dt = |k| phi, dphi/dt = -g h - pressure. The operator
// |k| is a sum of rings: radius in texels, taps, phase, weight. It follows
// the true dispersion within a tenth for the waves of a board (0.25 to 2.5 m)
// and within a quarter up to 18 m, so wakes and rings spread like real ones.
const ringTaps=[[1,4,0,1.70384],[2,4,Math.PI/4,.2012],[3.3,8,Math.PI/8,.19117],[6.5,8,0,.11942],[13,8,Math.PI/8,.03582],[34,8,0,.06426]];
const rippleFragment=hdUniforms+hdLib+sharp+`
 uniform sampler2D prev;uniform vec4 win;uniform vec3 old;uniform vec2 limit;uniform float dt,cell;
 varying vec2 tc,rel;varying vec4 sea,seed;
 float far(vec2 p,float x,float y,float t){vec2 v=textureLod(prev,p+vec2(x,y)*cell/win.zw,0.).rg;return v.g-9.81*t*v.r;}
 void main(){
   vec2 from=rel-old.xy;
   vec2 rim=3.*cell+vec2(9.,0.)*dt;
   if(old.z<.5||any(lessThan(from,rim))||any(greaterThan(from,win.zw-rim))){gl_FragColor=vec4(0.);return;}
   vec2 p=tc-vec2(sea.x*dt,0.)/win.zw;
   vec2 v=sharp(prev,p).rg;
   // One step per frame is stable below 0.1 s. A longer frame slows the waves.
   float t=min(dt,.06),phi=v.g-9.81*t*v.r,k=0.;
${ringTaps.map(([R,n,ph,w])=>`   k+=${(w/n).toFixed(6)}*(${n}.*phi${Array.from({length:n},(_,i)=>{const a=ph+i*2*Math.PI/n;return `-far(p,${(R*cos(a)).toFixed(4)},${(R*sin(a)).toFixed(4)},t)`}).join('')});`).join('\n')}
   float h=v.r+t*k/cell;
   // Calm the rim of the window, or waves would come back in on the far side.
   vec2 q=rel-win.xy;q=min(q,win.zw-q)/win.zw;
   float calm=exp(-dt*(.45+9.*(1.-smoothstep(0.,.10,min(q.x,q.y)))));
   h=limit.x*tanh(h/limit.x)*calm;phi=clamp(phi,-limit.y,limit.y)*calm;
   vec2 e=cell/win.zw;
   gl_FragColor=vec4(h,phi,
     (textureLod(prev,p+vec2(e.x,0.),0.).r-textureLod(prev,p-vec2(e.x,0.),0.).r)/(2.*cell),
     (textureLod(prev,p+vec2(0.,e.y),0.).r-textureLod(prev,p-vec2(0.,e.y),0.).r)/(2.*cell));
 }`;

// Stamps are quads around a stretch of a path, given in metres from the
// rider. A second copy covers the far side of the seam of the torus.
const stampVertex=`
 attribute vec4 way,form,kind,edge; // see the fragment shaders below
 uniform vec4 win;uniform vec2 turn;
 varying vec2 place;varying vec4 vWay,vForm,vKind,vEdge;
 void main(){
   vec2 a=way.xy,b=way.zw,dir=b-a;float len=length(dir);dir=len>1e-4?dir/len:vec2(0.,1.);
   float r=REACH;
   place=mix(a,b,position.y*.5+.5)+dir*position.y*CAP+vec2(dir.y,-dir.x)*position.x*r;
   vec2 mid=((a+b)*.5-win.xy)/win.zw,k=floor(mid+turn),c=mid+turn-k,t=(place-win.xy)/win.zw+turn-k;
   vec2 tile=vec2(mod(position.z,2.),floor(position.z*.5));
   t-=tile*sign(c-.5);
   vWay=way;vForm=form;vKind=kind;vEdge=edge;
   gl_Position=any(lessThan(mid,vec2(0.)))||any(greaterThan(mid,vec2(1.)))?vec4(2.):vec4(t*2.-1.,0.,1.);
 }`;
// Half width of a wake b metres behind the tail. o: how hard this side is
// thrown out, by the rail in a turn or by a landing.
const wakeShape=`
 float opening(float b,float o,float boat){
   b=max(b,0.);
   float k=mix(9.,5.,min(1.,o*1.5)),board=.20+(.13+.36*o)*k*(1.-exp(-b/k));
   return mix(board,.92+(.13+.12*o)*24.*(1.-exp(-b/24.)),boat);
 }`;
const foamStampVertex=wakeShape+stampVertex
 .replace('REACH','kind.y>1.5?form.x*1.6:(1.6+.9*min(1.,max(abs(edge.x),abs(edge.y))+max(edge.z,edge.w)))*opening(max(form.x,form.y),max(abs(edge.x),abs(edge.y))+max(edge.z,edge.w),kind.y)+.1')
 .replace('CAP','(kind.y>1.5?form.x*1.6:.12)');
// way: old and new end. form: metres behind the tail at both ends, strength
// at both ends. kind: path coordinate of the old end, 0 board 1 boat
// 2 burst. edge: load of the rail at both ends, splash of a landing at both
// ends.
const clip=`
 uniform vec4 win;
 // What sticks out of the window would come back in on its far side.
 bool outside(vec2 p){p-=win.xy;return any(lessThan(p,vec2(0.)))||any(greaterThan(p,win.zw));}`;
// Drawn twice. The broom clears the older foam that a loaded hull sweeps
// aside, then the foam of the wake is laid on with a maximum. The stretch
// behind the hull is drawn again in every frame, and this way nothing adds up.
// Where the stretch ends, the simulation carries on from what was drawn last.
const foamStampFragment=broom=>hdUniforms+hdLib+grit+wakeShape+clip+`
 uniform vec2 grain;uniform vec4 inner;
 varying vec2 place;varying vec4 vWay,vForm,vKind,vEdge;
 float n(vec2 p,float per){return textureLod(uNoise,p,max(0.,log2(512.*per*cell))).r;}
 void main(){
   if(outside(place))discard;
   // A finer window has drawn this part already.
   vec2 rim=smoothstep(vec2(.01),vec2(.05),.5-abs((place-inner.xy)/max(inner.zw,vec2(1e-3))-.5));
   float own=inner.z>0.?1.-smoothstep(.5,1.,rim.x*rim.y):1.;
   if(own<=0.)discard;
   vec2 a=vWay.xy,b=vWay.zw,dir=b-a;float len=max(length(dir),1e-3);dir=len>1e-3?dir/len:vec2(0.,1.);
   vec2 q=place-a,c=vec2(0.);
   float far=dot(q,dir)/len,u=clamp(far,0.,1.),v=dot(q,vec2(dir.y,-dir.x)),power=vForm.z,cover=0.,sweep=0.;
   if(vKind.y>1.5){
     // Where something hit the water: a crown thrown out in jets, lace inside.
     vec2 o=place-.5*(a+b);o=vec2(dot(o,dir)/(vForm.x+.5*len),dot(o,vec2(dir.y,-dir.x))/vForm.x);
     float r=length(o),spin=vKind.x;vec2 to=o/max(r,1e-3);
     r/=1.+1.1*(n(to*.13+spin*.37,.13/vForm.x)-.5)+1.*(n(to*.42+spin*.71,.42/vForm.x)-.5)+.6*(grit(place+grain,60.).r-.5);
     float ring=exp(-pow((r-.82)/.13,2.)),inside=1.-smoothstep(.70,.98,r),web=smoothstep(.08,.40,grit(place+grain,96.).g);
     c=vec2(max(ring*(1.-.45*web),inside*(1.-.88*web)),inside);sweep=.5*inside;
     cover=1.-smoothstep(.95,1.12,r);
   }else{
     float back=mix(vForm.x,vForm.y,far),along=vKind.x+far*len;power=mix(vForm.z,vForm.w,u);
     float boat=vKind.y,load=mix(vEdge.x,vEdge.y,u),side=v<0.?-1.:1.;
     // The outside of a turn, blended across the middle.
     float o=abs(load)*smoothstep(-.05,.35+.05*back,-v*sign(load))+mix(vEdge.z,vEdge.w,u);
     float bend=smoothstep(0.,2.5,back),both=smoothstep(-.12,.12,v);
     vec2 l=vec2(n(vec2(along/9.,.1),.1),n(vec2(along/9.,.6),.1))+.55*vec2(n(vec2(along/2.6,.35),.3),n(vec2(along/2.6,.85),.3))-.775;
     float open=opening(back,o,boat)*(1.+mix(l.x,l.y,both)*(.34+1.06*min(o,1.))*bend),w=abs(v)/open;
     // 1 where strands and gaps are finer than the texels of this window.
     float blur=smoothstep(.14,.40,cell/open);
     cover=smoothstep(-.7-.9*boat,-.1-.7*boat,back);
     // Both rims meander along the path as a whole.
     float edge=w+(.26*(n(vec2(side*.23+.5,along/2.6),.38)-.5)+.14*(n(vec2(v*.35,along/1.1),.9)-.5))*smoothstep(.5,3.,back);`+(broom?`
     // Up to the crest of the rims, where the new foam is solid.
     sweep=(1.-smoothstep(.72,.88,edge))*(1.-blur);`:`
     // Strands fan out from the tail and stay long along the path. The foam is
     // left graded: its fine lace is a matter of whoever draws it.
     float lane=v/(.35+.65*open),torn=smoothstep(.3,5.,back),rim=smoothstep(.64,.82,edge);
     float fine=n(vec2(lane*1.9+.7,along/6.5),2.2),lace=grit(place+grain,88.).g,cloud=grit(place+grain,110.).r,D;
     if(boat<.5){
       float a1=n(vec2(lane*.42+.13,along/23.),.5),a2=n(vec2(lane*1.25+.4,along/8.),1.4);
       // The sheets off both rails fall back in two lines, and the wash from
       // under the board runs between them. How much of the space it fills
       // changes over a few metres, so the clear water shows in long windows.
       // (The noise averages .38 along this line, .5 elsewhere.)
       float mid=v/open-(.80*(n(vec2(along/31.,.23),.04)-.5)+.30*(n(vec2(along/9.,.71),.11)-.5))*bend-.12*load;
       float fill=mix(.78,.34+1.7*(n(vec2(along/21.,.37),1.4)-.38),smoothstep(.2,3.,back));
       float wash=1.-smoothstep(-.19,.19,abs(mid)-fill+.4*(a1-.5)+1.1*(a2-.5)+.9*(fine-.5));
       // In a turn the outside is one broad apron.
       float apron=smoothstep(.14,.62,.55*a1+.45*a2+.15*exp(-back/4.));
       D=max(rim,mix(wash*mix(1.,.8,torn),apron,min(1.,1.5*o)));
       c.g=(1.-w*w*w*w)*hdSat(.5+1.5*(cloud-.5));
     }else{
       // The jets of two propellers merge into one wash between the sheets
       // thrown off the hull.
       float W=.72+.055*back,jets=exp(-pow((abs(v+.10*(l.x-l.y)*bend)-.34)/(.13+.075*max(back,0.)),2.))*smoothstep(-.3,.05,back);
       float wash=(1.-smoothstep(.70,1.10,abs(v)/W+.9*(n(vec2(along/7.,side*.2+.45),.15)-.5)))*mix(jets,1.,smoothstep(1.5,5.5,back));
       float s=.52*n(vec2(v*.33+.2,along/9.),.33)+.48*n(vec2(v*.8,along/3.4),.8)+.24*exp(-pow((w-.82)/max(.17,.08/open),2.));
       float T=mix(.62,mix(.22,.55,smoothstep(1.,24.,back)),wash)-.2*min(o,1.);
       D=smoothstep(-.20,.20,s-T-.04+.34*(fine-.5)+torn*.18*(.22-lace));
       c.g=max(wash,.62*(1.-w*w))*(.6+.8*(cloud-.5));
     }
     // Where the board lifts off or lands, some strands reach further than others.
     power=hdSat(power+3.*power*(1.-power)*(1.2*(fine-.5)+1.4*(n(vec2(v*1.3+.4,along/3.),.9)-.5)));
     // Solid at the tail, then streaked and thinner further back.
     D*=1.-torn*(.12+.7*(.5-fine)+.3*(lace-.22));
     c.r=mix(D,mix(.95,.62,torn),blur)*(1.-smoothstep(.86,1.18,edge));`)+`
   }
   gl_FragColor=`+(broom?'vec4(0.,0.,0.,own*hdSat(sweep*cover)*smoothstep(.3,.85,power))':'vec4(clamp(c,0.,1.)*own*hdSat(cover)*smoothstep(0.,.65,power),0.,0.)')+`;
 }`;
// way: the hull at the start and at the end of the frame. form: radius,
// pressure / density * time, half length. Every point gets its share of the
// frame under the hull, so the trench is even at any speed and frame rate.
// kind: 0 a hull, 1 a round splash, 2 the wake of a craft that has been on its
// way for a while, followed by its speed.
const pushStampVertex=stampVertex.replace('REACH','form.x*(kind.x>1.5?12.:2.6)').replace('CAP','(form.z+form.x*2.6)');
const pushStampFragment=clip+`
 uniform sampler2D trench;
 varying vec2 place;varying vec4 vWay,vForm,vKind,vEdge;
 void main(){
   if(outside(place))discard;
   vec2 dir=vWay.zw-vWay.xy;float len=length(dir);dir=len>1e-4?dir/len:vec2(0.,1.);len=max(len,.02);
   vec2 q=place-vWay.xy,side=vec2(dir.y,-dir.x);float u=dot(q,dir),v=dot(q,side),R=vForm.x;
   if(vKind.x>1.5){
     float back=max(0.,len-u),t=back/vKind.y,e=.02;vec2 k=vec2(1./(12.*R),.1*sqrt(9.81/R)),m=vec2(abs(v),t)*k;
     vec2 w=textureLod(trench,m,0.).rg;
     float across=(textureLod(trench,m+vec2(e,0.),0.).r-w.r)/e*k.x*sign(v),along=(textureLod(trench,m+vec2(0.,e),0.).r-w.r)/e*k.y/vKind.y;
     float a=vForm.y*exp(-.45*t)*clamp(.5+(len-u)/(2.*vForm.z),0.,1.)*(1.-smoothstep(.55,1.,back/len))*(1.-smoothstep(.8,1.,m.x));
     gl_FragColor=vec4(vec2(w.r,0.)/sqrt(9.81*R)+vec2(0.,w.g),(side*across-dir*along)/sqrt(9.81*R))*a;
   }else if(vKind.x>.5)gl_FragColor=vec4(0.,vForm.y*exp(-dot(q,q)/(R*R)),0.,0.);
   else{
     float hull=max(vForm.z,R),share=max(0.,min(u+hull,len)-max(u-hull,0.))/len;
     gl_FragColor=vec4(0.,vForm.y*share*exp(-v*v/(R*R)),0.,0.);
   }
 }`;
// How the trench behind a fast hull spreads into waves: every wavelength runs
// sideways at its own speed. Height and potential over distance (0 to 12 radii)
// and time (0 to 10 radii of free fall), for a trench of any width.
const trenchFragment=`varying vec2 vUv;void main(){
   float y=12.*vUv.x,t=10.*vUv.y;vec2 sum=vec2(0.);
   for(int i=0;i<72;i++){float k=(float(i)+.5)*.075,w=sqrt(k);sum+=exp(-.25*k*k)*cos(k*y)*vec2(w*sin(w*t),cos(w*t));}
   gl_FragColor=vec4(sum*.075/1.7725,0.,1.);
 }`;
// Eddies as two layers of velocity without divergence, on one tile.
const swirlFragment=`varying vec2 vUv;
 vec2 h2(vec2 p){vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
 float grad(vec2 p,float n){
   vec2 i=floor(p),f=fract(p),u=f*f*f*(f*(f*6.-15.)+10.);
   vec2 a=h2(mod(i,n)+n)*2.-1.,b=h2(mod(i+vec2(1.,0.),n)+n)*2.-1.,c=h2(mod(i+vec2(0.,1.),n)+n)*2.-1.,d=h2(mod(i+1.,n)+n)*2.-1.;
   return mix(mix(dot(a,f),dot(b,f-vec2(1.,0.)),u.x),mix(dot(c,f-vec2(0.,1.)),dot(d,f-1.),u.x),u.y);
 }
 vec2 psi(vec2 p){return vec2(grad(p*5.,5.)/5.+.5*grad(p*9.,9.)/9.,grad(p*17.,17.)/17.+.5*grad(p*31.,31.)/31.);}
 void main(){
   float e=1./512.;
   vec2 x=(psi(vUv+vec2(e,0.))-psi(vUv-vec2(e,0.)))/(2.*e),y=(psi(vUv+vec2(0.,e))-psi(vUv-vec2(0.,e)))/(2.*e);
   gl_FragColor=vec4(y.x,-x.x,y.y,-x.y)*1.3;
 }`;

const loop={wrapS:T.RepeatWrapping,wrapT:T.RepeatWrapping},mips={...loop,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter};
function torus(w,h,cell,options=loop){
 const make=()=>target(w,h,options);
 let now=make(),next=make();
 return {cell,W:w*cell,H:h*cell,x:0,s:0,oldX:0,oldS:0,live:false,
   get now(){return now},get next(){return next},
   swap(){const t=now;now=next;next=t},
   move(x,s){this.oldX=this.x;this.oldS=this.s;this.x=cell*Math.round(x/cell);this.s=cell*Math.round(s/cell)}};
}
const wrap=x=>x-floor(x);
// Cover a torus with four tiles that meet at its seams. The vertices carry
// everything that varies slowly: the stream, the breaking water, the seed.
function tiles(nx,ns){
 const pos=[],idx=[];
 for(let t=0;t<4;t++)for(let j=0;j<=ns;j++)for(let i=0;i<=nx;i++){
   const k=pos.length/3;pos.push(i/nx,j/ns,t);
   if(i&&j)idx.push(k-nx-2,k-nx-1,k-1,k-nx-1,k,k-1);
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(idx);return g;
}
// A list of stamps with sixteen floats each, drawn on top of a window.
function stamps(capacity,...materials){
 const g=new T.InstancedBufferGeometry(),pos=[],idx=[];
 for(let t=0;t<4;t++){pos.push(-1,-1,t,1,-1,t,1,1,t,-1,1,t);const k=4*t;idx.push(k,k+1,k+2,k,k+2,k+3)}
 g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(idx);
 const data=new Float32Array(capacity*16),buffer=new T.InstancedInterleavedBuffer(data,16).setUsage(T.DynamicDrawUsage);
 ['way','form','kind','edge'].forEach((name,i)=>g.setAttribute(name,new T.InterleavedBufferAttribute(buffer,4,4*i)));
 const meshes=materials.map((m,i)=>{const q=new T.Mesh(g,m);q.frustumCulled=false;q.renderOrder=i+1;return q});
 let n=0;
 return {meshes,clear(){n=0},
   add(x0,s0,x1,s1,a,b,c,d,e=0,f=0,l0=0,l1=0,z0=0,z1=0){
     if(n>=capacity)return;
     const k=16*n++;
     data[k]=x0;data[k+1]=s0;data[k+2]=x1;data[k+3]=s1;data[k+4]=a;data[k+5]=b;data[k+6]=c;data[k+7]=d;
     data[k+8]=e;data[k+9]=f;data[k+12]=l0;data[k+13]=l1;data[k+14]=z0;data[k+15]=z1;
   },
   upload(){
     g.instanceCount=n;for(const m of meshes)m.visible=n>0;
     if(!n)return;
     buffer.clearUpdateRanges();buffer.addUpdateRange(0,16*n);buffer.needsUpdate=true;
   }};
}
const ramp=(a,b,x)=>{const f=min(1,max(0,(x-a)/(b-a)));return f*f*(3-2*f)};

export function makeFluid(env,group){
 const {renderer,u}=env;
 const swirl=target(256,256,mips),trench=target(128,96);
 Object.assign(u,{uFoamFine:{value:u.uFoam.value},uFoamNear:{value:u.uFoam.value},uFoamFineRect:{value:new T.Vector4()},uFoamNearRect:{value:new T.Vector4()},uFluidPx:{value:.0015},uWakePath:{value:new T.Vector4()},uWakeForm:{value:new T.Vector3()}});
 const grain={value:new T.Vector2()},live={value:new T.Vector3()},flat=new T.OrthographicCamera(-1,1,1,-1,0,1);
 const off={depthTest:false,depthWrite:false};
 const own=win=>({win:{value:new T.Vector4()},turn:{value:new T.Vector2()},old:{value:new T.Vector3()},prev:{value:null},parent:{value:null},child:{value:null},
   up:{value:new T.Vector4()},down:{value:new T.Vector4()},inner:{value:new T.Vector4()},limit:{value:new T.Vector2(1,1)},
   cell:{value:win.cell},root:{value:0},live,swirl:{value:swirl.texture},trench:{value:trench.texture},grain,dt:{value:0},lag:{value:0}});
 // One scene per window: the sea first, then the stamps, in a single pass.
 function stage(win,fragmentShader,grid,capacity,stamp){
   const mine=own(win),uniforms={...u,...mine},scene=new T.Scene();
   const make=o=>{const m=new T.ShaderMaterial({uniforms,...off,...o});m.userData.hd=true;return m};
   const sheet=new T.Mesh(tiles(...grid),make({vertexShader:windowVertex,fragmentShader}));
   sheet.frustumCulled=false;
   const list=stamps(capacity,...stamp.map(o=>make({transparent:true,blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneFactor,...o})));
   scene.add(sheet,...list.meshes);
   return {win,own:mine,list,sheet,scene,due:true,wait:0,draw(r){
     mine.dt.value=this.wait;this.wait=0;
     mine.prev.value=win.now.texture;
     mine.win.value.set(win.x-r.x,win.s-r.d,win.W,win.H);
     mine.turn.value.set(wrap(win.x/win.W),wrap(win.s/win.H));
     mine.old.value.set(win.oldX-r.x,win.oldS-r.d,+win.live);
     list.upload();
     renderer.setRenderTarget(win.next);renderer.render(scene,flat);
     win.swap();win.live=true;
   }};
 }
 const froth=[
   {vertexShader:foamStampVertex,fragmentShader:foamStampFragment(true),blendSrc:T.ZeroFactor,blendDst:T.OneMinusSrcAlphaFactor},
   {vertexShader:foamStampVertex,fragmentShader:foamStampFragment(false),blendEquation:T.MaxEquation}];
 // From fine to coarse. Each window hands its result to the next wider one
 // and takes the water it uncovers from there. A mip chain costs more than
 // the whole pass that fills a window, so only the widest one has it.
 const near=stage(torus(384,640,.03),foamFragment,[8,16],400,froth);
 const mid=stage(torus(512,768,.08),foamFragment,[32,48],700,froth);
 const wide=stage(torus(512,768,.25,{...mips,anisotropy:4}),foamFragment,[48,72],1400,froth);
 wide.own.root.value=1;
 const foam=[near,mid,wide];
 const calm=stage(torus(512,512,.12),rippleFragment,[24,24],256,[{vertexShader:pushStampVertex,fragmentShader:pushStampFragment}]);

 // The stream of windowVertex, for the few points that JavaScript follows.
 let axisX=0,hollow=0,crest=0;
 function stream(r,x){
   if(r.offshore)return 0;
   const L=r.coast.lateral,d=(x-axisX)/L,e=.1,slope=crest*(surfFace(d+e,hollow)-surfFace(d-e,hollow))/(2*e*L);
   return (1.2+6.3*ramp(-11,-3,d))*(1-.55*ramp(1,4.4,d))*(1-.6*ramp(4.6,8,d))/hypot(1,slope);
 }
 // Where a point of water has gone after some seconds.
 function carried(r,x,time){
   const n=max(1,ceil(time/.3));
   for(let i=0;i<n;i++)x+=stream(r,x)*time/n;
   return x;
 }
 // Add a stretch of wake to every window that can see it, unless a finer one
 // knows all of it. After a jump there is nothing to take over yet.
 let leap=false;
 function lay(r,x0,s0,x1,s1,b0,b1,p0,p1,path,sea,l0=0,l1=0,z0=0,z1=0){
   const x=(x0+x1)*.5+r.x,s=(s0+s1)*.5+r.d,ex=abs(x1-x0)*.5+(sea?6:2.5),es=abs(s1-s0)*.5+(sea?6:2.5);
   for(let i=0;i<3;i++){
     if(!foam[i].due)continue;
     const w=foam[i].win,v=i&&!leap?foam[i-1].win:null;
     if(v&&x-ex>v.x+.05*v.W&&x+ex<v.x+.95*v.W&&s-es>v.s+.05*v.H&&s+es<v.s+.95*v.H)return;
     if(x>w.x&&x<w.x+w.W&&s>w.s&&s<w.s+w.H)foam[i].list.add(x0,s0,x1,s1,b0,b1,p0,p1,path,sea,l0,l1,z0,z1);
   }
 }

 // The path of the tail over the last minutes, in order of time. A replay
 // finds its wake here again, at any time it jumps to.
 const N=4096,at=new Float64Array(N),px=new Float64Array(N),ps=new Float64Array(N),pp=new Float64Array(N),pl=new Float32Array(N),pw=new Float32Array(N),pz=new Float32Array(N);
 let count=0;                                // points written so far, only the last N are kept
 function find(t){
   let lo=max(0,count-N),hi=count-1;
   if(hi<lo||at[lo%N]>t)return -1;
   while(lo<hi){const m=(lo+hi+1)>>1;if(at[m%N]<=t)lo=m;else hi=m-1}
   return lo;
 }
 const tail={x:0,s:0,load:0,want:0,wet:0,splash:0,yaw:0};
 let height=0;                               // peak of the present jump
 function locate(r){
   const sea=r.offshore,back=sea?2.1:1.1;
   tail.yaw=sea?atan2(r.vx||0,max(1,r.speed)):r.boardAngle??r.heading??0;
   tail.x=r.x-sin(tail.yaw)*back;tail.s=r.d-cos(tail.yaw)*back;
   tail.want=sea?max(-1,min(1,-(r.vx||0)*.03)):(r.bite||0)*max(-1,min(1,(r.bank||0)*4));
   const contact=r.crashAge>=0||r.over?0:sea?+(r.air<.15):(r.grip??1);
   tail.wet=contact*(.35+.65*min(1,max(0,(r.speed-3)/(sea?14:16))));
 }
 function write(t,x,s,path){const k=count++%N;at[k]=t;px[k]=x;ps[k]=s;pp[k]=path;pl[k]=tail.load;pw[k]=tail.wet;pz[k]=tail.splash}
 // Returns the last point to draw from, after adding the present one.
 function remember(r){
   const last=(count-1)%N;
   if(count&&r.t<=at[last]){
     const k=find(r.t),j=k%N;
     if(k>=0&&hypot(ps[j]-tail.s,px[j]-tail.x)<max(3,r.speed*.06)){tail.load=pl[j];tail.splash=pz[j];return k}
     count=0;                                // another ride
   }else if(count&&(r.t-at[last]>.5||hypot(ps[last]-tail.s,px[last]-tail.x)>50))count=0;
   if(!count){
     // No history: assume a straight run up to here.
     tail.load=tail.want;tail.splash=0;height=0;
     const v=max(4,r.speed),dx=r.offshore?sin(tail.yaw):sin(r.heading||0),ds=Math.sqrt(1-dx*dx);
     for(let i=40;i>0;i--)write(r.t-i*2/v,tail.x-dx*i*2,tail.s-ds*i*2,-i*2);
     write(r.t,tail.x,tail.s,0);
     return count-1;
   }
   const h=r.t-at[last],step=hypot(tail.x-carried(r,px[last],h),tail.s-ps[last]),two=(count-2)%N;
   // The rail bites within a metre or two, never at once.
   tail.load=pl[last]+(tail.want-pl[last])*(1-exp(-step/1.6));
   // A landing throws water to both sides until the board planes again.
   tail.splash=pz[last]*exp(-step/(r.offshore?9:4.5));
   const dry=tail.wet<.05;
   // Skipping over chop thins the wake but does not cut it.
   tail.wet=max(tail.wet,pw[last]*exp(-step/(r.offshore?9:5)));
   if(dry)height=max(height,r.air||0);
   else if(height>0){tail.splash=min(1.2,tail.splash+min(1.1,.25+height*(r.offshore?.35:.45)));height=0}
   // Slide the newest point until it is far enough from its neighbour.
   if(count>1&&pp[last]+step-pp[two]<.7&&abs(pw[last]-tail.wet)<.1&&abs(pz[last]-tail.splash)<.1)count--;
   write(r.t,tail.x,tail.s,pp[last]+step);
   return count-1;
 }
 const metres=p=>p-640*floor(p/640);
 function wake(r,jump){
   locate(r);
   const end=remember(r),sea=+!!r.offshore,length=max(sea?26:9,2.2*r.speed*mid.wait),first=max(0,count-N);
   live.value.set(sin(tail.yaw),cos(tail.yaw),tail.wet>.05?length:0);
   u.uWakeForm.value.z=0;
   if(end<first)return;
   // The rails cut the water a little ahead of the tail.
   const e=end%N,path=pp[e]+hypot(tail.x-px[e],tail.s-ps[e]),nose=sea?1.6:.7;
   let x1=tail.x,s1=tail.s,b1=0,w1=tail.wet,l1=tail.load,z1=tail.splash,mx=x1,ms=s1,ex=x1,es=s1;
   if(w1>.02)lay(r,x1-r.x,s1-r.d,x1+sin(tail.yaw)*nose-r.x,s1+cos(tail.yaw)*nose-r.d,0,-nose,w1,w1,metres(path),sea,l1,l1,z1,z1);
   for(let i=end;i>=first;i--){
     const k=i%N,age=r.t-at[k],b=path-pp[k];
     if(b<.05)continue;
     // Older water is already in the windows, except after a jump.
     const live=b1<length;
     if(!live&&(!jump||age>2.6))break;
     const x=carried(r,px[k],age),s=ps[k],fade=live?1:exp(-.45*age);
     if(pw[k]+w1>.03)lay(r,x-r.x,s-r.d,x1-r.x,s1-r.d,b,b1,pw[k]*fade,w1*fade,metres(pp[k]),sea,pl[k],l1,pz[k],z1);
     if(live){if(b<.6*length)mx=x,ms=s;ex=x;es=s}
     x1=x;s1=s;b1=b;w1=pw[k];l1=pl[k];z1=pz[k];
   }
   // The fresh wake for hdWake(): both ends, and how far its middle bends off the straight line.
   const L=max(.5,hypot(tail.x-ex,tail.s-es)),dx=(tail.x-ex)/L,ds=(tail.s-es)/L,m=((tail.x-mx)*dx+(tail.s-ms)*ds)/L;
   u.uWakePath.value.set(tail.x,tail.s,ex,es);
   u.uWakeForm.value.set(m>.1&&m<.9?((mx-tail.x)*ds-(ms-tail.s)*dx)/(m*(1-m)):0,(1+1.3*abs(tail.load))*(sea?1.6:1),+(tail.wet>.05));
 }

 // Other craft leave a wake too. It lies along their path through the
 // water, which itself runs up the face: was[] holds where each one was.
 const M=1024,id=new Int32Array(M),seen=new Int32Array(M),was=new Float64Array(M*3);
 function others(r,h,jump){
   const beat=calm.wait;
   const sea=+!!r.offshore,long=sea?11:3.4,back=sea?2:1,nose=sea?1.6:.7,w=wide.win,c=calm.win;
   if(jump){id.fill(-1);seen.fill(-1)}
   for(const o of r.traffic){
     if(o.s<w.s||o.s>w.s+w.H||o.x<w.x||o.x>w.x+w.W)continue;
     const yaw=o.yaw||0,k=(o.id||0)&(M-1),j=3*k,fresh=id[k]!==o.id||!h||abs(o.s-was[j+1])>40*h+1;
     if(fresh&&!wide.due)continue;           // its older trail has to go into all windows at once
     let vx=-sin(yaw)*(o.v||8),vs=cos(yaw)*(o.v||8);
     if(!fresh){vx=(o.x-was[j])/h;vs=(o.s-was[j+1])/h}
     vx-=stream(r,o.x);
     const x=o.x-r.x,s=o.s-r.d,v=max(1,hypot(vx,vs)),dx=vx/v,ds=vs/v,tx=x+sin(yaw)*back,ts=s-cos(yaw)*back,power=min(1,v/7);
     if(fresh)was[j+2]=(o.id*7.3)%640;
     id[k]=o.id;was[j]=o.x;was[j+1]=o.s;was[j+2]=(was[j+2]+v*h)%640;
     lay(r,tx-dx*long,ts-ds*long,tx+dx*nose,ts+ds*nose,long,-nose,power,power,was[j+2]-long,sea);
     if(fresh)for(let i=0;i<6;i++){
       // It has been riding for a while: lay the trail it would have left.
       const l=v*.45,b1=long*.5+i*l,b0=b1+l,p1=power*(1-i/6)*exp(-.12*i),p0=power*(1-(i+1)/6)*exp(-.12*i-.12);
       lay(r,tx-dx*b0,ts-ds*b0,tx-dx*b1,ts-ds*b1,b0,b1,p0,p1,was[j+2]-b0,sea);
     }
     if(!calm.due||o.x<c.x+4||o.x>c.x+c.W-4||o.s<c.s+4||o.s>c.s+c.H-4)continue;
     const press=sea?2.6:1.1,R=sea?.85:.32,half=sea?1.5:.5,trail=v*1.5;
     if(seen[k]!==o.id){seen[k]=o.id;calm.list.add(x-dx*trail,s-ds*trail,x,s,R,-press*2*half/v,half,0,2,v)}
     if(beat)calm.list.add(x-dx*v*beat,s-ds*v*beat,x,s,R,-press*beat,half,0);
   }
 }
 function bursts(r){
   for(const e of r.entries||[]){
     const age=r.t-e.time;
     if(age<0||age>.5)continue;
     const v=hypot(e.vx,e.vs)||1,l=min(3,v*.03)*(e.board?1:.6),dx=e.vx/v*l,ds=e.vs/v*l,x=carried(r,e.x,age)-r.x,s=e.s-r.d;
     // The board itself lands in its own wake, see remember().
     if(!e.board){
       const body=e.kind==='Rider'||e.kind==='Pelvis',R=(body?.65:.38)*(.7+.5*e.power)*1.5*(1-exp(-7*(age+.03))),power=min(1,.5+e.power)*(1-ramp(.25,.5,age));
       for(const g of foam)if(g.due)g.list.add(x-dx*.4,s-ds*.4,x+dx,s+ds,R,0,power,power,(e.time*7.13)%13,2);
     }
     // The impulse of the hit lasts for .08 s, however long the frame is.
     const part=(min(r.t,e.time+.08)-max(r.t-calm.wait,e.time))/.08;
     if(calm.due&&part>0)calm.list.add(x,s,x+dx*.2,s+ds*.2,.26+.14*e.power,-(e.board?.16:.10)*e.power*part,0,0,1);
   }
 }
 let lastX=0,lastS=0;
 function push(r,jump){
   if(!calm.due)return;
   const h=calm.wait,x0=lastX+stream(r,lastX)*h-r.x,s0=lastS-r.d;lastX=r.x;lastS=r.d;
   if(r.crashAge>=0||r.over)return;
   const sea=r.offshore,contact=sea?+(r.air<.15):(r.grip??1),R=sea?.85:.30,half=sea?1.5:.5;
   if(contact<.02)return;
   // The weight of rider and board on a planing hull. Water has little time
   // to give way at speed. The wake is kept visible beyond 90 km/h.
   const weight=(sea?3.4:2*(1+1.2*(r.bite||0)))*contact*max(1,r.speed/25)*(1+tail.splash);
   if(h)calm.list.add(x0,s0,0,0,R,-weight*h,half,0);
   else if(jump&&r.speed>2){
     const v=r.speed,trail=min(18,v*1.5),dx=(sea?r.vx||0:sin(r.heading||0)*v)-stream(r,r.x),l=hypot(dx,v);
     calm.list.add(-dx/l*trail,-v/l*trail,0,0,R,-weight*2*half/v,half,0,2,v);
   }
 }

 const all=[near,mid,wide,calm];let flip=false;
 const link=(to,win,r)=>to.value.set(1/win.W,1/win.H,wrap(r.x/win.W),wrap(r.d/win.H));
 const publish=(rect,key,win)=>{key.value=win.now.texture;rect.value.set(win.x,win.s,1/win.W,1/win.H)};
 const size=new T.Vector2();
 // Hand all programs to the driver at once. Compiled one by one on first use
 // they would hold up the first frame for almost a second.
 const before=renderer.getRenderTarget();
 for(const g of all){renderer.setRenderTarget(g.win.next);renderer.compile(g.scene,flat)}
 renderer.setRenderTarget(before);
 pass(swirlFragment).draw(renderer,swirl);pass(trenchFragment).draw(renderer,trench);
 return {near:near.win,fine:mid.win,coarse:wide.win,ripple:calm.win,stages:all,
   update(f){
     const {r,jump,camera}=f,h=jump?0:f.dt;
     renderer.getDrawingBufferSize(size);
     u.uFluidPx.value=2*Math.tan(camera.fov*Math.PI/360)/max(1,size.y);
     if(!jump&&!h)return;                    // paused: the water keeps its state
     const sea=r.offshore,W=wide.win,c=r.coast;
     if(!sea){
       const p=r.d*c.longitudinal;
       axisX=axis(p,r.t)*c.lateral;hollow=hollowness(p,r.t,c.bands);crest=surfHeight(p,r.t,c.bands)*c.height;
     }
     // The widest window and the ripples change slowly. They take turns, so
     // a frame pays for only one of them.
     flip=!flip;leap=jump;wide.due=jump||flip;calm.due=jump||!flip;
     for(const g of all){
       g.wait=jump?0:g.wait+h;
       if(jump)g.win.live=false;
       if(g.due)g.list.clear();
     }
     // Nothing worth simulating lies far behind the crest.
     if(wide.due)W.move((sea?r.x+W.W*.5:min(r.x+W.W*.5,max(r.x+20,axisX+34)))-W.W,r.d-47);
     if(calm.due)calm.win.move(r.x-calm.win.W*.5,r.d-20);
     mid.win.move(r.x-mid.win.W*.5,r.d-22);near.win.move(r.x-near.win.W*.5,r.d-16);
     grain.value.set(r.x-512*floor(r.x/512),r.d-512*floor(r.d/512));
     wake(r,jump);others(r,h,jump);bursts(r);push(r,jump);
     calm.own.limit.value.set(sea?.34:.07,sea?3:.6);
     const old=renderer.getRenderTarget();
     // The mip chain of the widest window has to come last. Another pass
     // after it would stall the GPU for longer than all of this takes.
     if(calm.due)calm.draw(r);
     for(let i=0;i<3;i++){
       // After a jump the widest window comes first, so the finer ones can start from it.
       const j=jump?2-i:i,g=foam[j],o=g.own;
       if(!g.due)continue;
       if(j<2){const wider=foam[j+1];o.parent.value=wider.win.now.texture;o.lag.value=wider.wait;link(o.up,wider.win,r)}
       if(j){
         const w=foam[j-1].win;o.child.value=w.now.texture;link(o.down,w,r);
         if(jump)o.inner.value.set(0,0,0,0);else o.inner.value.set(w.x-r.x,w.s-r.d,w.W,w.H);
       }
       g.draw(r);
     }
     renderer.setRenderTarget(old);
     publish(u.uFoamRect,u.uFoam,wide.win);publish(u.uFoamFineRect,u.uFoamFine,mid.win);publish(u.uFoamNearRect,u.uFoamNear,near.win);
     publish(u.uRippleRect,u.uRipple,calm.win);
   }};
}
