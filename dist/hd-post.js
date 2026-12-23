// The realistic frame. The scene arrives as linear light in a multisampled
// half-float image and leaves as an exposed, graded and antialiased picture.
import * as T from './three.module.js';
import {pass,target} from './hd-common.js';

// Depth back to metres, and the eye that looks through it.
const lens=`
 uniform vec4 uLens;         // tangents of the half angles, near, far
 uniform mat3 uAxes;         // camera to world
 float metres(float d){return uLens.z*uLens.w/(uLens.w-d*(uLens.w-uLens.z));}
 vec3 sight(vec2 uv){return vec3((uv*2.-1.)*uLens.xy,-1.);}
`;
// Things that travel with the camera stay sharp: the rider on the board
// and, in first person, the hands and the nose of the board. The shapes
// live in the frame of the deck and hug it, so the water beside it blurs.
const company=`
 uniform mat4 uMate;
 uniform vec4 uDeck;         // half width, half thickness and half length of the hull, height of its middle
 uniform vec4 uBody;         // reach at the feet and at the hands, height of the hands, height of the head
 uniform vec2 uHands;
 float follows(vec3 p){
   vec3 q=(uMate*vec4(p,1.)).xyz;
   float l=q.z/uDeck.z,l2=l*l;
   float deck=max(max(abs(q.y-uDeck.w*(1.+l2))-uDeck.y,abs(q.z)-uDeck.z),abs(q.x)-uDeck.x*sqrt(max(0.,1.-l2*sqrt(abs(l)))));
   float body=max(length(q.xz)-mix(uBody.x,uBody.y,smoothstep(.1,uBody.z,q.y)),max(-.05-q.y,q.y-uBody.w));
   return max(1.-smoothstep(0.,.07,min(deck,body)),1.-smoothstep(uHands.x,uHands.y,-p.z));
 }
`;
// Share of the light that a lens scatters out of the sharp image. Only
// highlights lose a visible part, so shade keeps its depth.
const scatter=`
 // No negative light, no broken pixels, and a ceiling that keeps the hue.
 vec3 tame(vec3 c){c=clamp(c,0.,1e3);return c*min(1.,40./max(40.,max(c.r,max(c.g,c.b))));}
 uniform vec2 uGlow;
 float strays(vec3 c){return uGlow.x+uGlow.y*smoothstep(.75,4.,dot(c,vec3(.3,.42,.28)));}
`;
// Soft sprites are half size. Take them from texels at this depth, so
// spray behind the rider stops at the outline. A dithered fade has a noisy
// depth that cuts random holes into the spray behind it. The mean of many
// texels is what shines through, and uVeil holds that mean.
const layer=`
 uniform sampler2D uSprite,uRelief,uVeil;uniform float uWet;
 // Soft lookup in a quarter-size mean. The mean depth is alike all over a
 // dithered area but not across an outline, which has to stay sharp.
 vec4 wide(sampler2D map,vec2 uv,float near_){
   vec4 all=vec4(0.);vec2 px=1./vec2(textureSize(map,0));float n=0.;
   for(int i=0;i<4;i++){
     vec2 q=uv+((i&1)==0?1.:-1.)*(i<2?vec2(.9,.35):vec2(-.35,.9))*px;
     vec4 k=texture2D(uRelief,q);float e=(k.b-near_)/max(k.b,near_),w=(1.02-k.g)/(.5+e*e);
     all+=w*texture2D(map,q);n+=w;
   }
   return all/n;
 }
 // The leaves of the forest are dithered too, but far away, and want detail.
 float loosen(vec4 here,float z){return smoothstep(.0008,.004,1.-here.a)*(1.-here.g)*(z>1200.?1.:1.-smoothstep(60.,110.,z));}
 vec4 spray(vec2 uv,float z,float loose,float near_){
   float n=0.;vec4 sum=texture2D(uSprite,uv);
   if(loose<=0.&&sum.a+dot(sum.rgb,vec3(1.))<=.001)return vec4(0.);
   ivec2 top=textureSize(uSprite,0)-1;
   if(loose<1.){
     vec2 q=uv*vec2(top+1)-.5,f=fract(q);ivec2 b=ivec2(floor(q));
     sum=vec4(0.);
     for(int i=0;i<4;i++){
       ivec2 o=ivec2(i&1,i>>1),k=clamp(b+o,ivec2(0),top);
       vec2 g=mix(1.-f,f,vec2(o));
       float w=(g.x*g.y+.002)/(.02+abs(texelFetch(uRelief,k,0).r-z)/z);
       sum+=w*texelFetch(uSprite,k,0);n+=w;
     }
     sum/=n;
   }
   return loose>0.?mix(sum,wide(uVeil,uv,near_),loose):sum;
 }
`;
// The meter is a two pixel image that follows the scene by blending.
// Left: exposure in stops. Right: the visible share of the sun.
const metered=`
 uniform sampler2D uMeter;varying vec2 vUv;varying float vGain,vDisc;
 void main(){
   vUv=position.xy*.5+.5;
   vGain=exp2(texelFetch(uMeter,ivec2(0),0).r);vDisc=texelFetch(uMeter,ivec2(1,0),0).r;
   gl_Position=vec4(position.xy,0.,1.);
 }`;

// Half size: metres, what travels along, the mean of one over the depth,
// and how solid the surroundings are. Surfaces that fade by dithering have
// an alpha below one and flip between near and far from pixel to pixel.
// Only averages blur and blend them evenly.
const reliefShader=lens+company+`
 varying vec2 vUv;uniform highp sampler2D uDepth;uniform sampler2D uScene;uniform vec2 uPx;
 void main(){
   ivec2 at=ivec2(gl_FragCoord.xy)*2,end=textureSize(uDepth,0)-1;
   float z=metres(texelFetch(uDepth,min(at+1,end),0).r),n=1./z,solid=min(texture2D(uScene,vUv).a,1.);
   for(int i=0;i<3;i++)n+=1./metres(texelFetch(uDepth,min(at+ivec2(i&1,i>>1),end),0).r);
   for(int i=0;i<4;i++){vec2 o=i<2?vec2(3.,1.):vec2(-1.,3.);solid+=min(texture2D(uScene,vUv+((i&1)==0?o:-o)*uPx).a,1.);}
   gl_FragColor=vec4(z,follows(sight(vUv)*z),n*.25,clamp(solid*.2,0.,1.));
 }`;
// A quarter of the size: the mean of the spray or of the scene, without
// whoever travels along.
const veilShader=`
 varying vec2 vUv;uniform sampler2D uFrom,uRelief;uniform vec3 uPx;
 void main(){
   vec4 all=vec4(0.);float n=0.;
   for(int i=0;i<4;i++){
     vec2 q=vUv+vec2((i&1)==0?1.:-1.,i<2?1.:-1.)*uPx.xy;float w=1.001-texture2D(uRelief,q).g;
     all+=w*clamp(texture2D(uFrom,q),0.,uPx.z);n+=w;
   }
   gl_FragColor=all/n;
 }`;
// First and largest step of the glow. Weights by brightness keep a single
// glint from flickering. Alpha carries log luminance for the meter.
const gatherShader=scatter+`
 varying vec2 vUv;uniform sampler2D uScene,uSprite;uniform vec2 uPx;uniform float uWet;
 void add(inout vec4 s,vec2 o){vec3 c=tame(texture2D(uScene,vUv+o*uPx).rgb);float w=1./(1.+max(c.r,max(c.g,c.b)));s+=vec4(c*w,w);}
 void main(){
   vec4 s=vec4(0.);
   add(s,vec2(-1.,-1.));add(s,vec2(1.,-1.));add(s,vec2(-1.,1.));add(s,vec2(1.,1.));
   vec3 c=s.rgb/s.a;
   if(uWet>.5){vec4 p=clamp(texture2D(uSprite,vUv),0.,48.);c=c*(1.-min(p.a,1.))+p.rgb;}
   // Only as bright as the picture shows it, or the glitter on the water
   // would veil the surfers in front of it.
   c*=min(1.,6./max(6.,max(c.r,c.g)));
   gl_FragColor=vec4(c*strays(c),log2(max(dot(c,vec3(.2126,.7152,.0722)),.0015)));
 }`;
const downShader=`
 varying vec2 vUv;uniform sampler2D uFrom;uniform vec2 uPx;
 vec4 s(float x,float y){return texture2D(uFrom,vUv+vec2(x,y)*uPx);}
 void main(){
   gl_FragColor=s(0.,0.)*.125+(s(-1.,-1.)+s(1.,-1.)+s(-1.,1.)+s(1.,1.))*.125
     +(s(-2.,0.)+s(2.,0.)+s(0.,-2.)+s(0.,2.))*.0625+(s(-2.,-2.)+s(2.,-2.)+s(-2.,2.)+s(2.,2.))*.03125;
 }`;
// Every level mixes with the wider one under it, so the sum keeps the
// energy it started with. Alpha is the share of the wider level.
const upShader=`
 varying vec2 vUv;uniform sampler2D uFrom;uniform vec2 uPx;uniform float uWide;
 vec3 s(float x,float y){return texture2D(uFrom,vUv+vec2(x,y)*uPx).rgb;}
 void main(){
   vec3 c=s(0.,0.)*4.+(s(-1.,0.)+s(1.,0.)+s(0.,-1.)+s(0.,1.))*2.+s(-1.,-1.)+s(1.,-1.)+s(-1.,1.)+s(1.,1.);
   gl_FragColor=vec4(c/16.,uWide);
 }`;
const meterShader=`
 varying vec2 vUv;uniform sampler2D uFrom,uScene,uSprite;uniform vec4 uDisc,uRate;uniform vec2 uPivot;uniform float uWet;
 void main(){
   if(gl_FragCoord.x<1.){
     float sum=0.,n=0.;
     for(int y=0;y<6;y++)for(int x=0;x<8;x++){
       vec2 p=(vec2(x,y)+.5)/vec2(8.,6.),q=p-.5;float w=mix(.35,1.,exp(-6.*dot(q,q)));
       sum+=w*texture2D(uFrom,p).a;n+=w;
     }
     float ev=(uPivot.x-sum/n)*uPivot.y;
     gl_FragColor=vec4(.5*tanh(ev*2.),sum/n,0.,uRate.x);
   }else{
     // Points on the disc that shine through the crest, clouds and spray.
     float seen=0.;
     for(int i=0;i<16;i++){
       float a=float(i)*2.39996,r=sqrt((float(i)+.5)/16.);
       vec2 p=uDisc.xy+uDisc.zw*r*vec2(cos(a),sin(a)),k=clamp(p,0.,1.);
       vec3 c=texture2D(uScene,k).rgb;float v=smoothstep(3.,14.,max(c.r,c.g));
       if(uWet>.5)v*=1.-min(texture2D(uSprite,k).a,1.);
       seen+=k==p?v:0.;
     }
     gl_FragColor=vec4(seen/16.,0.,0.,uRate.y);
   }
 }`;
// Light in the air and in the lens, a quarter of the size. First pass:
// short steps toward the sun. Second: long steps, then the glare.
const rayShader=lens+`
 varying vec2 vUv;varying float vGain,vDisc;
 uniform sampler2D uFrom;uniform vec4 uDisc;uniform vec3 uSun;uniform float uReach;
 float open(vec2 p){
   if(p.x<0.||p.y<0.||p.x>1.||p.y>1.)return 0.;
   vec3 d=normalize(uAxes*sight(p));
   return smoothstep(-.55,.75,texture2D(uFrom,p).a)*exp(-10.*(1.-dot(d,uSun)));
 }
 void main(){
   vec2 way=(uDisc.xy-vUv)*uReach;float s=0.;
   for(int i=0;i<8;i++)s+=open(vUv+way*(float(i)+.5)/8.);
   gl_FragColor=vec4(s/8.,0.,0.,1.);
 }`;
const beamShader=lens+`
 varying vec2 vUv;varying float vGain,vDisc;
 uniform sampler2D uFrom,uRelief,uNoise;uniform vec4 uDisc,uBeam;uniform vec3 uSun,uSunE;uniform float uReach;
 void main(){
   vec3 d=normalize(uAxes*sight(vUv));
   float mu=clamp(dot(d,uSun),-1.,1.),t2=2.*(1.-mu);
   // Shafts: how much open light lies between here and the sun.
   vec2 way=(uDisc.xy-vUv)*uReach;float s=0.,w=1.,n=0.;
   for(int i=0;i<8;i++){s+=w*texture2D(uFrom,vUv+way*(float(i)+.5)/8.).r;n+=w;w*=.92;}
   // Close to the lens there is little air to light up.
   s=s/n*uBeam.y/(1.+t2*14.)*(1.-exp(-texture2D(uRelief,vUv).r/70.));
   // Glare: the point spread of a clean lens, an inner corona and a veil.
   float q=1./(1.+t2*2600.),g=uBeam.x*vDisc*(3.2*q*sqrt(q)+.085/(1.+t2*260.)+.022/(1.+t2*30.)+.007/(1.+t2*5.));
   vec3 c=uSunE*(g+s)*vec3(.300,.334,.326);
   // Thin ice cloud beside the sun: hanging curtains of light and, 28
   // degrees out, a faint mock sun. Both belong to the sky behind the wave
   // and to fair weather.
   vec2 h=normalize(uSun.xz);
   float a=atan(d.x*-h.y+d.z*h.x,dot(d.xz,h)),e=asin(clamp(d.y,-1.,1.))-asin(uSun.y);
   float sky=smoothstep(2500.,5000.,texture2D(uRelief,vUv).r);
   if(sky>0.&&uBeam.z>0.){
     // The coarse mip levels of the noise leave soft bands without grain.
     float drift=textureLod(uNoise,vec2(a*.9,.71),4.).r-.5,x=a+e*.10;
     float band=textureLod(uNoise,vec2(x*3.4+.13,e*.05+.2),3.5).r*.6+textureLod(uNoise,vec2(x*9.,e*.16+.6),3.).r*.4;
     float veil=exp(-pow((a+.27)/.10,2.)-pow((e-.045-drift*.35)/.085,2.));
     vec2 m=vec2(a+.49,e+.012)/vec2(.026,.040);
     float dog=exp(-dot(m,m))*(.4+1.2*band);
     c+=sky*uBeam.z*(vec3(1.,.94,.84)*veil*smoothstep(.42,.66,band)*.34+dog*.07*mix(vec3(1.,.70,.56),vec3(.80,.90,1.),1.-smoothstep(-1.1,.7,m.x)));
   }
   gl_FragColor=vec4(c,1.);
 }`;

// The view through water. Sea water swallows red first and shines with the
// light it scatters, brightest toward the sun. Ripples on the surface
// gather that light into rays that stay put in the sea. The lens is a dome
// a hand wide, so for a moment the waterline runs through the picture.
const soakShader=lens+scatter+layer+`
 varying vec2 vUv;uniform sampler2D uScene,uNoise;uniform highp sampler2D uDepth;
 uniform vec3 uLevel;                 // slope of the water in x and z, height of the eye above it
 uniform vec2 uPlace;                 // the eye in the sea, repeats every 64 m
 uniform vec3 uRay,uSunE;uniform float uTime;
 // Bright lines that the ripples draw where the ray through q meets the surface.
 float net(vec3 q,float lod){
   vec2 o=uPlace+q.xz+uRay.xz*clamp((max(-uLevel.z,0.)-q.y)/uRay.y,0.,14.);
   float a=textureLod(uNoise,mat2(8.,-4.,4.,8.)*o/64.+uTime*vec2(.021,.013),lod).a,b=textureLod(uNoise,mat2(6.,3.,-3.,6.)*o/64.-uTime*vec2(.017,.024)+.37,lod).a;
   return a*a*b*b;
 }
 void main(){
   vec3 e=sight(vUv);float far=length(e);
   vec3 d=normalize(uAxes*e),port=uAxes*e*uLens.z*1.1;
   float t=uTime,lie=dot(port.xz,vec2(uAxes[0].x,uAxes[0].z));
   float h=uLevel.z+port.y-dot(uLevel.xy,port.xz)+.0016*sin(lie*71.+t*7.)+.0011*sin(lie*173.-t*11.)+.0006*sin(lie*390.+t*19.);
   float wet=1.-smoothstep(-.0012,.0012,h),rim=exp(-h*h*90000.);
   // Light bends at the meniscus, and shivers a little below it.
   vec2 bend=vec2(sin(vUv.y*21.+t*2.3)+sin(vUv.y*9.-t*1.7),sin(vUv.x*17.-t*1.9)+sin(vUv.x*8.+t*2.6))*.0011*wet;
   vec2 rise=vec2(uAxes[0].y,uAxes[1].y);rise/=max(length(rise),.2);
   vec2 uv=clamp(vUv+bend+rise*rim*(h<0.?-.03:.045),.0005,.9995);
   float z=metres(texture2D(uDepth,uv).r);
   vec3 c=tame(texture2D(uScene,uv).rgb);
   if(uWet>.5){vec4 k=texture2D(uRelief,uv),s=spray(uv,z,loosen(k,z),k.b);c=c*(1.-min(s.a,1.))+s.rgb;}
   if(wet>.001){
     float run=min(z,60.)*far,under=max(-uLevel.z,0.),mu=max(dot(d,uRay),0.);
     // The lip is drawn from the air side only, so a look up the inside of a
     // hollow face finds a gap with the sky in it. Close it with water.
     if(z>50.&&d.y>0.){run=min(run,3./d.y);c=vec3(.02,.10,.12);}
     const vec3 sigma=vec3(.36,.17,.115),source=vec3(.041,.118,.153);
     // Focused sunlight plays over whatever is near.
     c*=mix(1.,.55+5.*net(d*run,1.),exp(-run*.35)*step(z,50.));
     float sum=0.,from=0.;
     for(int i=0;i<8;i++){
       float to=.42*exp2(float(i)*.66),x=mix(from,to,.5);
       sum+=net(d*x,1.5+float(i)*.25)*(exp(-from*.19)-exp(-to*.19))*clamp((run-from)/(to-from),0.,1.);
       from=to;
     }
     float lobe=.10+.30*pow(mu,3.)+.9*pow(mu,14.)+1.6*pow(mu,90.);
     vec3 glow=uSunE*source*lobe*(.35+4.2*sum)+mix(vec3(.003,.024,.036),vec3(.030,.170,.205),smoothstep(-.8,.95,d.y));
     vec3 clear=exp(-sigma*run);
     c=mix(c,c*clear+glow*(1.-clear)*exp(-under*vec3(.30,.10,.06)),wet);
   }
   // The film of water that clings to the glass catches the sky.
   float film=h-.0030-.0012*sin(lie*47.-t*3.);
   c=c*(1.-.35*rim)+vec3(.50,.58,.60)*exp(-film*film*1.6e6)*(.26+.26*sin(lie*29.+t*2.));
   gl_FragColor=vec4(c,1.);
 }`;

const developShader=lens+company+scatter+layer+`
 varying vec2 vUv;varying float vGain,vDisc;
 uniform sampler2D uScene,uCalm,uBloom,uBeams;uniform highp sampler2D uDepth;
 uniform vec2 uSize;uniform mat4 uBack;uniform vec4 uNear;uniform vec3 uShutter; // share of a frame, longest streak, calm
 uniform float uVignette,uExposure,uCool;
 vec3 film(vec3 x){return min((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),1.);}
 // Exposed light to display. Saturated turquoise gets denser instead of
 // brighter, like dye in film, and then pales. Highlights keep part of
 // their colour and end in cream. Shade ends in deep teal.
 vec3 print(vec3 x){
   float m=max(x.r,max(x.g,x.b))+1e-5,n=min(x.r,min(x.g,x.b)),s=1.-n/m;
   float cool=clamp((x.g-max(x.r,x.b*.5))/m*1.7,0.,1.),a=2.3*s*s*cool*m,g=pow(1.+a*a,-.46);
   float M=m*g;
   x=mix(x*g,vec3(M),.27*(1.-g)*(1.-x/m));
   vec3 y=mix(film(x),x/M*film(vec3(M)).r,.30*smoothstep(.25,1.4,M));
   float l=dot(y,vec3(.2126,.7152,.0722));
   y=mix(vec3(l),y,1.07);
   // Blue in the shade, a touch of rose in the haze, cream at the top.
   float k=smoothstep(.15,1.,l);
   vec3 tint=mix(vec3(1.),vec3(.985,.957,.908),smoothstep(.45,1.,l));
   tint.g*=1.-.12*k*(1.-k);tint.b*=1.+uCool*smoothstep(0.,.04,l)*(1.-smoothstep(.08,.22,l));
   y=y*tint+vec3(-.004,.0035,.0105)*(1.-smoothstep(.02,.5,l));
   return pow(clamp(y,0.,1.),vec3(1./2.2));
 }
 void main(){
   vec2 uv=vUv;
   float z=metres(texelFetch(uDepth,ivec2(gl_FragCoord.xy),0).r);
   vec3 c=tame(texture2D(uScene,uv).rgb);
   vec4 here=texture2D(uRelief,uv);vec2 v=vec2(0.);
   // The shutter stays open for part of a frame while the world slides by.
   if(uShutter.x>0.){
     vec3 ray=sight(uv);vec4 was=uBack*vec4(ray/here.b,1.);
     v=(uv-(was.xy/was.w*.5+.5))*uShutter.x*(1.-follows(ray*z));
   }
   float len=length(v*uSize),cap=uShutter.y/(uShutter.y+len),loose=loosen(here,z);
   v*=cap;len*=cap;
   // A fade made of dither melts together within a few pixels.
   float still=uShutter.z*(1.-smoothstep(3.,8.,len));
   if(loose>.02){v+=(len>.5?v/len:vec2(1.,0.)/uSize)*4.*loose;len+=4.*loose;}
   if(len>.6){
     vec3 k=fract(gl_FragCoord.xyx*vec3(.1031,.1030,.0973));k+=dot(k,k.yzx+33.33);
     float j=.2+.6*fract((k.x+k.y)*k.z);
     // Two of three steps lean to the sides, or an edge of dither would
     // turn into ruled lines.
     vec2 side=vec2(-v.y*uSize.y,v.x*uSize.x)/(len*uSize);
     bool mate=all(greaterThan(uv,uNear.xy))&&all(lessThan(uv,uNear.zw));
     int steps=3*int(clamp(ceil(len*.22+2.*loose),1.,4.));
     vec3 sum=c;float n=1.,y=dot(c,vec3(.3,.6,.1)),y2=y*y;
     for(int i=0;i<steps;i++){
       float o=float(i%3)-1.;
       vec2 q=uv+v*((float(i)+j)/float(steps)-.5)+side*mix(.2*o,o==0.?.5:1.5*o,loose);
       float w=mate?1.-textureLod(uRelief,q,0.).g:1.;
       vec3 a=clamp(textureLod(uScene,q,0.).rgb,0.,9.);float b=dot(a,vec3(.3,.6,.1));
       sum+=w*a;n+=w;y+=w*b;y2+=w*b*b;
     }
     c=sum/n;y/=n;
     // Dither in front of something bright needs more texels than that,
     // unless motion has mixed plenty already.
     if(loose*still>0.){
       vec3 far=wide(uCalm,uv,here.b).rgb;float f=dot(far,vec3(.3,.6,.1));
       c=mix(c,far,loose*still*smoothstep(.06,.2,max(sqrt(max(y2/n-y*y,0.)),abs(f-y))/(min(y,f)+.05)));
     }
   }
   if(uWet>.5){vec4 s=spray(uv,z,loose,here.b);c=c*(1.-min(s.a,1.))+s.rgb;}
   // The disc of the sun drowns in its glare, so it needs no outline.
   c*=min(1.,6./max(6.,max(c.r,c.g)));
   c=c*(1.-strays(c))+texture2D(uBloom,uv).rgb+texture2D(uBeams,uv).rgb;
   vec2 q=uv-.5;c*=1.-uVignette*dot(q,q)*2.;
   gl_FragColor=vec4(print(c*vGain*uExposure),1.-smoothstep(.6,5.,len));
 }`;

// Edges that stay jagged because one side is much brighter than the
// other are smoothed along their length. Elsewhere, detail is sharpened
// by an amount that respects the contrast already there.
const finishShader=`
 varying vec2 vUv;uniform sampler2D uFrom;uniform vec2 uPx;uniform vec3 uTouch; // sharpening, grain, seed
 float luma(vec3 c){return dot(c,vec3(.299,.587,.114));}
 float at(vec2 p){return luma(textureLod(uFrom,p,0.).rgb);}
 float hash(vec2 p){vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
 void main(){
   vec4 m=textureLod(uFrom,vUv,0.);
   vec3 u=textureLodOffset(uFrom,vUv,0.,ivec2(0,1)).rgb,d=textureLodOffset(uFrom,vUv,0.,ivec2(0,-1)).rgb;
   vec3 r=textureLodOffset(uFrom,vUv,0.,ivec2(1,0)).rgb,l=textureLodOffset(uFrom,vUv,0.,ivec2(-1,0)).rgb;
   float M=luma(m.rgb),U=luma(u),D=luma(d),R=luma(r),L=luma(l);
   float lo=min(M,min(min(U,D),min(R,L))),hi=max(M,max(max(U,D),max(R,L))),range=hi-lo;
   vec3 c;
   if(range>max(.045,hi*.14)){
     float UL=at(vUv+uPx*vec2(-1.,1.)),UR=at(vUv+uPx),DL=at(vUv-uPx),DR=at(vUv+uPx*vec2(1.,-1.));
     float horizontal=abs(UL+DL-2.*L)+2.*abs(U+D-2.*M)+abs(UR+DR-2.*R),vertical=abs(UL+UR-2.*U)+2.*abs(L+R-2.*M)+abs(DL+DR-2.*D);
     bool flatEdge=horizontal>=vertical;
     float A=flatEdge?D:L,B=flatEdge?U:R,ga=abs(A-M),gb=abs(B-M);
     float side=ga>=gb?-1.:1.,mean=.5*(M+(ga>=gb?A:B)),slope=.25*max(ga,gb);
     vec2 across=(flatEdge?vec2(0.,uPx.y):vec2(uPx.x,0.))*side,along=flatEdge?vec2(uPx.x,0.):vec2(0.,uPx.y);
     vec2 base=vUv+across*.5;
     float ea=0.,eb=0.,da=0.,db=0.;bool enda=false,endb=false;
     float step_=1.;
     for(int i=0;i<7;i++){
       if(!enda){da+=step_;ea=at(base-along*da)-mean;enda=abs(ea)>=slope;}
       if(!endb){db+=step_;eb=at(base+along*db)-mean;endb=abs(eb)>=slope;}
       if(enda&&endb)break;
       step_=i<3?1.5:2.5;
     }
     float near_=min(da,db),far_=da+db;bool dark=M<mean;
     bool good=((da<db?ea:eb)<0.)!=dark;
     float move=good?.5-near_/far_:0.;
     // A lone bright pixel has no edge to follow. Spread it a little.
     float mid=(2.*(U+D+L+R)+UL+UR+DL+DR)/12.,lone=smoothstep(0.,1.,clamp(abs(mid-M)/range,0.,1.));
     move=max(move,lone*lone*.6);
     c=textureLod(uFrom,vUv+across*move,0.).rgb;
   }else{
     float room=clamp(min(lo,1.-hi)/max(hi,.02),0.,1.),w=-sqrt(room)*uTouch.x*m.a;
     c=(m.rgb+w*(u+d+l+r))/(1.+4.*w);
     c=clamp(c,min(m.rgb,min(min(u,d),min(l,r)))-.02,max(m.rgb,max(max(u,d),max(l,r)))+.02);
   }
   vec2 p=gl_FragCoord.xy+uTouch.z;
   c+=(hash(p)+hash(p+19.7)-1.)*uTouch.y;
   gl_FragColor=vec4(c,1.);
 }`;

const lean=(rise,run)=>Math.max(-3,Math.min(3,rise/run))||0,wrap=x=>((x%64)+64)%64;

export function makePost(env){
 const {renderer,u}=env,v=()=>({value:null}),v2=()=>({value:new T.Vector2()}),v4=()=>({value:new T.Vector4()});
 const size=new T.Vector2(),blank=new T.DataTexture(new Uint8Array([0,0,0,0]),1,1);blank.needsUpdate=true;
 // Everything worth adjusting by hand, read again each frame.
 const tune={exposure:.82,adapt:.25,pivot:-2.45,bloomShade:.012,bloomLight:.15,spread:.66,glare:1,shafts:.15,ice:.6,
   shutter:.16,streak:9,sharpen:.11,grain:1/255,vignette:.36,cool:.18};
 const see={uLens:v4(),uAxes:{value:new T.Matrix3()}},mate={uMate:{value:new T.Matrix4()},uDeck:v4(),uBody:v4(),uHands:v2()};
 const stray={uGlow:v2()},disc=v4(),wet={value:0},meterTexture=v(),sun={uSun:u.uSun,uSunE:u.uSunE};
 const relief=pass(reliefShader,{...see,...mate,uDepth:v(),uScene:v(),uPx:v2()});
 const mean=pass(veilShader,{uFrom:v(),uRelief:v(),uPx:{value:new T.Vector3()}});
 const gather=pass(gatherShader,{...stray,uScene:v(),uSprite:v(),uPx:v2(),uWet:wet});
 const down=pass(downShader,{uFrom:v(),uPx:v2()});
 const up=pass(upShader,{uFrom:v(),uPx:v2(),uWide:{value:0}},{transparent:true});
 const meter=pass(meterShader,{uFrom:v(),uScene:v(),uSprite:v(),uDisc:disc,uRate:v4(),uPivot:v2(),uWet:wet},{transparent:true});
 const ray=pass(rayShader,{...see,...sun,uMeter:meterTexture,uFrom:v(),uDisc:disc,uReach:{value:.22}},{vertexShader:metered});
 const beam=pass(beamShader,{...see,...sun,uMeter:meterTexture,uFrom:v(),uRelief:v(),uNoise:u.uNoise,uDisc:disc,uBeam:v4(),uReach:{value:.9}},{vertexShader:metered});
 const develop=pass(developShader,{...see,...mate,...stray,uMeter:meterTexture,uScene:v(),uCalm:v(),uSprite:v(),uBloom:v(),uBeams:v(),uRelief:v(),uVeil:v(),uDepth:v(),
   uSize:v2(),uBack:{value:new T.Matrix4()},uNear:v4(),uShutter:{value:new T.Vector3()},uWet:wet,uVignette:{value:0},uExposure:{value:1},uCool:{value:0}},{vertexShader:metered});
 // Sunlight bends down as it enters the sea.
 const s0=u.uSun.value,refracted=new T.Vector3(s0.x/1.33,Math.sqrt(1-(s0.x*s0.x+s0.z*s0.z)/1.769),s0.z/1.33);
 const soak=pass(soakShader,{...see,...stray,uScene:v(),uSprite:v(),uRelief:v(),uVeil:v(),uDepth:v(),uWet:wet,uNoise:u.uNoise,uTime:u.uTime,uSunE:u.uSunE,
   uRay:{value:refracted},uLevel:{value:new T.Vector3(0,0,1)},uPlace:v2()});
 const last=pass(finishShader,{uFrom:v(),uPx:v2(),uTouch:{value:new T.Vector3()}});
 const gauge=target(2,1,{minFilter:T.NearestFilter,magFilter:T.NearestFilter});meterTexture.value=gauge.texture;
 for(const p of [relief,mean,gather,down,up,meter,ray,beam,develop,soak,last])p.material.userData.hd=true;
 // Hand all programs to the driver at once. It compiles them side by side
 // while the rest of the world is still being built.
 {
   const old=renderer.getRenderTarget(),eye=new T.Camera(),shape=new T.BufferGeometry();
   for(const [to,list] of [[gauge,[develop,soak,beam,ray,meter,relief,gather,down,up,mean]],[null,[last]]]){
     const all=new T.Scene();for(const p of list)all.add(new T.Mesh(shape,p.material));
     renderer.setRenderTarget(to);renderer.compile(all,eye);
   }
   renderer.setRenderTarget(old);
 }
 let hdr,sprites,form,veil,calm,rays,beams,picture,soaked,mips=[],w=0,h=0,ready=false;
 // The camera of the last finished frame.
 const past={live:false,view:new T.Matrix4(),place:new T.Vector3(),turn:new T.Quaternion(),d:0,fp:false,fov:0};
 const place=new T.Vector3(),turn=new T.Quaternion(),scale=new T.Vector3(),aim=new T.Vector3(),mid=new T.Vector3();
 function release(){
   hdr?.depthTexture.dispose();for(const t of [hdr,sprites,form,veil,calm,rays,beams,picture,soaked,...mips])t?.dispose();soaked=null;
 }
 function resize(){
   renderer.getDrawingBufferSize(size);
   const W=Math.max(1,size.x),H=Math.max(1,size.y);
   if(W===w&&H===h)return;
   release();w=W;h=H;past.live=false;
   const depth=new T.DepthTexture(w,h);depth.type=T.UnsignedIntType;depth.format=T.DepthFormat;
   hdr=target(w,h,{samples:4,depthBuffer:true,depthTexture:depth});
   const half=n=>Math.ceil(n/2);
   sprites=target(half(w),half(h));
   form=target(half(w),half(h));
   rays=target(half(half(w)),half(half(h)));beams=target(rays.width,rays.height);veil=target(rays.width,rays.height);calm=target(rays.width,rays.height);
   // Ten bits per channel hold the dark sky without bands.
   picture=target(w,h,{internalFormat:'RGB10_A2',type:'UNSIGNED_INT_2_10_10_10_REV'});
   mips=[];for(let i=0,a=half(w),b=half(h);i<7&&(i<2||a>5&&b>5);i++,a=Math.max(1,a>>1),b=Math.max(1,b>>1))mips.push(target(a,b));
 }
 // Where the eye stands, where the sun is in its picture, what moved.
 function look(f){
   const {camera,r}=f,P=camera.projectionMatrix.elements;
   see.uLens.value.set(1/P[0],1/P[5],camera.near,camera.far);
   see.uAxes.value.setFromMatrix4(camera.matrixWorld);
   camera.matrixWorld.decompose(place,turn,scale);
   aim.copy(u.uSun.value).transformDirection(camera.matrixWorldInverse);
   const ahead=aim.z<-.05,x=ahead?-aim.x/aim.z*P[0]*.5+.5:9,y=ahead?-aim.y/aim.z*P[5]*.5+.5:9;
   disc.value.set(x,y,.0056*P[0]*.5,.0056*P[5]*.5);
   // The rider, the boat, or the body in the water after a fall.
   const hero=f.world?.hero?.[+!!r.offshore],crash=r.crashAge>=0,fall=crash&&r.fall?.focus,M=mate.uMate.value;
   if(fall){
     const z=Number.isFinite(fall.z)&&Number.isFinite(r.fall.origin)?fall.z+r.d-r.fall.origin:0;
     mid.set(fall.x??r.x,fall.y??r.y,z);M.makeTranslation(-mid.x,1.2-mid.y,-z);mate.uDeck.value.set(.01,.01,.01,0);mate.uBody.value.set(1.4,1.4,1,2.4);
   }else if(hero&&!crash){ // its frame moves along in first person too, when it is hidden
     mid.set(0,.8,0).applyMatrix4(hero.matrixWorld);M.copy(hero.matrixWorld).invert();
     if(r.offshore&&!hero.visible){mate.uDeck.value.set(1.02,.55,2.75,.55);mate.uBody.value.set(.9,.9,1,1.6)}
     else if(r.offshore){mate.uDeck.value.set(.92,.65,2.5,.28);mate.uBody.value.set(.8,.9,1,1.6)}
     else{mate.uDeck.value.set(.34,.085,1.33,.045);mate.uBody.value.set(.44,1.06,.62,1.8)}
   }else{mid.set(0,-1e4,0);M.makeTranslation(0,1e4,0);mate.uDeck.value.set(.01,.01,.01,0);mate.uBody.value.set(.01,.01,1,.01)}
   // The part of the picture that needs a second look for the rider.
   const box=develop.uniforms.uNear.value.set(-9,-9,9,9);
   if(!f.fp&&!f.deathPOV){
     mid.applyMatrix4(camera.matrixWorldInverse);
     const reach=r.offshore?3.2:fall?2.2:1.9,z=-mid.z-reach;
     if(z>.3){
       const x=mid.x*P[0]*.5/-mid.z+.5,y=mid.y*P[5]*.5/-mid.z+.5,a=reach*P[0]*.5/z+.02,b=reach*P[5]*.5/z+.03;
       box.set(x-a,y-b,x+a,y+b);
     }
   }
   M.multiply(camera.matrixWorld);
   if(f.fp||f.deathPOV)mate.uHands.value.set(.6,1.2);else mate.uHands.value.set(.05,.1);
   const s=develop.uniforms.uShutter.value;s.set(0,1,1);
   // Cuts between cameras and dragging the replay's time look like
   // enormous speed. Skip them.
   const cut=!past.live||f.jump||f.review&&f.dt>.06||past.fp!==f.fp||Math.abs(past.fov-P[5])>.12||place.distanceTo(past.place)>2.5||Math.abs(turn.dot(past.turn))<.985;
   if(f.dt>0&&!cut){
     const back=develop.uniforms.uBack.value.copy(camera.matrixWorld);
     back.elements[14]-=r.d-past.d;back.premultiply(past.view);
     s.set(tune.shutter,tune.streak*w/1280,Math.min(1,Math.max(0,1.75-2.5*Math.abs(r.d-past.d))));
   }
   past.view.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
   past.place.copy(place);past.turn.copy(turn);past.d=r.d;past.fp=f.fp;past.fov=P[5];past.live=true;
 }
 // Is the lens in the water, or about to be? Waves are steep, so the
 // waterline leans with the surface around the eye.
 function near(f){
   const {r,camera}=f,p=camera.position,c=f.clearance;
   if(!(c<.2)||r.offshore||!(f.fp||f.deathPOV||f.review))return false;
   const s=r.d-p.z,e=.12;
   soak.uniforms.uLevel.value.set(r.surface?lean(r.surface(p.x+e,s,r.t)-r.surface(p.x-e,s,r.t),2*e):0,r.surface?lean(r.surface(p.x,s-e,r.t)-r.surface(p.x,s+e,r.t),2*e):0,c);
   soak.uniforms.uPlace.value.set(wrap(p.x),wrap(p.z-r.d));
   return true;
 }
 const run=(p,to)=>p.draw(renderer,to);
 const settle=(from,a,b,top,to)=>{const g=mean.uniforms;g.uFrom.value=from;g.uPx.value.set(1/a,1/b,top);run(mean,to)};
 return {
   get hdr(){return hdr},get depth(){return hdr.depthTexture},get sprites(){return sprites},get gauge(){return gauge},tune,
   scene(scene,camera){
     resize();
     renderer.setRenderTarget(hdr);renderer.render(scene,camera);renderer.setRenderTarget(null);
   },
   finish(f,hasSprites){
     look(f);
     const image=hasSprites?sprites.texture:blank,depth=hdr.depthTexture;let g,scene=hdr.texture,air=1;
     wet.value=+!!hasSprites;stray.uGlow.value.set(tune.bloomShade,tune.bloomLight);
     g=relief.uniforms;g.uDepth.value=depth;g.uScene.value=scene;g.uPx.value.set(1/w,1/h);run(relief,form);
     mean.uniforms.uRelief.value=form.texture;
     if(hasSprites)settle(image,sprites.width,sprites.height,48,veil);
     if(!ready){run(soak,mips[1]);ready=true} // compiled now rather than in the middle of a fall
     if(near(f)){
       air=Math.min(1,Math.max(0,.5+f.clearance*5));
       soaked??=target(w,h);g=soak.uniforms;g.uScene.value=scene;g.uSprite.value=image;g.uRelief.value=form.texture;g.uVeil.value=veil.texture;g.uDepth.value=depth;run(soak,soaked);
       scene=soaked.texture;wet.value=develop.uniforms.uShutter.value.z=0;
     }
     // At speed the shutter mixes enough pixels on its own.
     if(develop.uniforms.uShutter.value.z>0)settle(scene,w,h,9,calm);
     g=gather.uniforms;g.uScene.value=scene;g.uSprite.value=image;g.uPx.value.set(1/w,1/h);run(gather,mips[0]);
     for(let i=1;i<mips.length;i++){
       g=down.uniforms;g.uFrom.value=mips[i-1].texture;g.uPx.value.set(1/mips[i-1].width,1/mips[i-1].height);run(down,mips[i]);
     }
     g=meter.uniforms;g.uFrom.value=mips[mips.length-1].texture;g.uScene.value=scene;g.uSprite.value=image;
     g.uPivot.value.set(tune.pivot,tune.adapt);
     g.uRate.value.set(f.jump?1:1-Math.exp(-f.dt/.6),f.jump||!f.dt?1:1-Math.exp(-f.dt/.06),0,0);run(meter,gauge);
     g=ray.uniforms;g.uFrom.value=mips[1].texture;run(ray,rays);
     g=beam.uniforms;g.uFrom.value=rays.texture;g.uRelief.value=form.texture;g.uBeam.value.set(tune.glare,tune.shafts,f.r.offshore?0:tune.ice*air,0);run(beam,beams);
     for(let i=mips.length-1;i>0;i--){
       g=up.uniforms;g.uFrom.value=mips[i].texture;g.uPx.value.set(1/mips[i].width,1/mips[i].height);g.uWide.value=tune.spread;run(up,mips[i-1]);
     }
     g=develop.uniforms;g.uScene.value=scene;g.uCalm.value=calm.texture;g.uSprite.value=image;g.uBloom.value=mips[0].texture;g.uBeams.value=beams.texture;
     g.uRelief.value=form.texture;g.uVeil.value=veil.texture;g.uDepth.value=depth;g.uSize.value.set(w,h);g.uVignette.value=tune.vignette;g.uExposure.value=tune.exposure;g.uCool.value=tune.cool;
     run(develop,picture);
     g=last.uniforms;g.uFrom.value=picture.texture;g.uPx.value.set(1/w,1/h);g.uTouch.value.set(tune.sharpen,tune.grain,(u.uTime.value*61)%97);
     run(last,null);
   }
 };
}
