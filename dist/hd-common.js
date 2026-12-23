// Shared light, atmosphere and GPU helpers for the realistic look.
// Colours are linear and scene referred. hd-post.js applies the exposure.
import * as T from './three.module.js';
import {sharedGLSL} from './water.js';

// A low sun ahead and to starboard, just above the crest. The face of the
// wave stays in shade while light passes through the top of it.
const azimuth=32*Math.PI/180,elevation=19*Math.PI/180;
const sunDirection=new T.Vector3(Math.sin(azimuth)*Math.cos(elevation),Math.sin(elevation),-Math.cos(azimuth)*Math.cos(elevation));
const sunIrradiance=new T.Vector3(5.4,4.35,3.05);

// Every realistic material spreads these uniform objects into its own.
// They are shared by reference, so each value is written once per frame.
export function makeEnv(renderer){
 const blank=new T.DataTexture(new Uint8Array([0,0,0,0]),1,1);blank.needsUpdate=true;
 const u={
   uTime:{value:0},          // ride clock, seconds
   uTravel:{value:0},        // distance down-course at z = 0, metres
   uSea:{value:0},           // 1 on High Seas
   uBands:{value:new Float32Array(32)},              // the wave, see water.js
   uShape:{value:new T.Vector4(1,1,1,1)},            // crest sharpness, frequency, rate, ripple height
   uCoast:{value:new T.Vector4(3,.48,1.25,-160)},    // metres per lateral unit, phase per metre, swell height, x of the shore
   uRider:{value:new T.Vector4(0,0,0,0)},            // x, y, s, speed of the player
   uSun:{value:sunDirection.clone()},
   uSunE:{value:sunIrradiance.clone()},
   uSH:{value:Array.from({length:9},()=>new T.Vector3())}, // sky irradiance / pi
   uPano:{value:blank},      // sky panorama with clouds, for reflections
   uPanoLod:{value:0},       // last mip level of the panorama
   uNoise:{value:blank},     // tiling noise: r fbm, g cells, b fine, a ridges
   uHazeScale:{value:1},     // multiplies the density of the air
   uFoam:{value:blank},      // foam and trapped air on the surface, see hd-fluid.js
   uFoamRect:{value:new T.Vector4(0,0,0,0)},
   uRipple:{value:blank},    // wakes and rings around the rider
   uRippleRect:{value:new T.Vector4(0,0,0,0)},
   uCastTex:{value:blank},   // see hd-craft.js
   uCastMat:{value:new T.Matrix4()},
   uCastOn:{value:0}
 };
 const env={renderer,u,time:0};
 u.uNoise.value=bakeNoise(renderer);
 return env;
}

export const hdUniforms=`
 uniform float uTime,uTravel,uSea,uPanoLod,uHazeScale,uCastOn;
 uniform vec3 uSun,uSunE,uSH[9];
 uniform sampler2D uPano,uNoise,uFoam,uRipple,uCastTex;
 uniform vec4 uFoamRect,uRippleRect,uShape,uCoast,uRider;
 uniform mat4 uCastMat;
`;
// Small, dependency-free helpers. The names all start with hd.
export const hdLib=`
 float hdSat(float x){return clamp(x,0.,1.);}
 float hdHash(vec2 p){vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
 // Clear sky without clouds. Also the colour that distant objects fade to.
 // Rational fits of three layers of air, cheap enough for every pixel:
 // clean air that fills in along the path, a shallow haze over the sea and
 // two Henyey-Greenstein lobes for the glow around the sun.
 vec3 hdSky(vec3 d){
   float h=max(d.y,0.),mu=dot(d,uSun);
   vec2 g=vec2(1.9409,1.5986)-vec2(1.94,1.5474)*mu;g=1./(g*sqrt(g));
   if(uSea>.5){
     // the storm: slate above, and a glow that pours through the gap
     float m=max(mu,0.);m*=m;
     return vec3(.042,.056,.098)+vec3(.105,.098,.102)/(1.+55.*h*h)+m*m*(vec3(.34,.105,.034)+vec3(.85,.27,.06)/(1.+110.*h*h))
       +vec3(3.9,2.2,.9)*(1e-4*g.x)+vec3(.0255,.0112,.0031)*g.y;
   }
   vec3 c=vec3(.0289,vec2(.1912,.572)/(h+vec2(.983,1.494)))*(1.+mu*(.117+.161*mu));
   c+=vec3(.695,.476,.157)*((1.+mu*(.2+.35*mu*max(mu,0.)))/(1.+106.*h*h));
   c+=(vec3(3.96,2.71,2.36)*(1e-4*g.x)+vec3(.0231,.0161,.0073)*g.y)*(.605+.395/(1.+3.8*h));
   return c;
 }
 // Rows follow the height of the ray, which spends texels where clouds
 // stand and needs no arcsine. The lowest 3 percent are below the horizon.
 vec2 hdPanoUV(vec3 d){return vec2(atan(d.x,-d.z)*.15915494+.5,(d.y+.03)/1.03);}
 // Sky with clouds, for reflections. lod counts from a panorama 2048 wide.
 vec3 hdEnvMap(vec3 d,float lod){return textureLod(uPano,hdPanoUV(d),lod+uPanoLod-9.).rgb;}
 // Light on a white diffuse surface from the whole sky, by direction.
 vec3 hdAmbient(vec3 n){
   return max(vec3(0.),uSH[0]+uSH[1]*n.y+uSH[2]*n.z+uSH[3]*n.x+uSH[4]*(n.x*n.y)+uSH[5]*(n.y*n.z)
     +uSH[6]*(3.*n.z*n.z-1.)+uSH[7]*(n.x*n.z)+uSH[8]*(n.x*n.x-n.y*n.y));
 }
 // Aerial perspective. dir points from the eye to the surface.
 vec3 hdHaze(vec3 c,vec3 dir,float dist){
   vec3 t=exp(-dist*uHazeScale*vec3(.00040,.00047,.00060));
   // Little air lies in front of the wave, so the core of the glow stays out.
   vec3 air=min(hdSky(normalize(vec3(dir.x,max(dir.y,.015),dir.z))),vec3(2.4));
   return mix(air*vec3(.88,.92,.97),c,t);
 }
 // Sunlight left after the rider and craft block it. 1 is fully lit.
 float hdCast(vec3 p){
   if(uCastOn<.5)return 1.;
   vec4 q=uCastMat*vec4(p,1.);
   if(any(lessThan(q.xyz,vec3(0.)))||any(greaterThan(q.xyz,vec3(1.))))return 1.;
   vec2 px=1.2/vec2(textureSize(uCastTex,0));float s=0.,z=q.z-.004;
   // Red is the depth to compare, green the depth of the caster itself.
   // Between the two the edge of the shadow fades.
   for(int i=0;i<4;i++){
     vec2 o=vec2(i&1,i>>1)*2.-1.,t=texture2D(uCastTex,q.xy+o*px).rg;
     float x=(t.r-t.g)/max(z-t.g,1e-5);s+=z<=t.g?1.:x<1.?.5*x:min(1.,(2.+x)/6.);
   }
   return s*.25;
 }
 // Lit white water. v points to the eye, lit is the direct sun that
 // arrives (0 to 1) and sky the share of open sky. Foam and spray use the
 // same light, so a puff leaves the surface without changing colour.
 vec3 hdFroth(vec3 n,vec3 v,float lit,float sky){
   float wrap=max(0.,dot(n,uSun)*.62+.38),through=pow(max(dot(-v,uSun),0.),5.);
   return vec3(.90,.925,.94)*(hdAmbient(n)*sky+uSunE*lit*(.318*wrap+.26*through));
 }
`;
// The analytic wave in metres, for shaders that need to follow it. Uses
// the functions of water.js, so it always agrees with the ride.
export const surfLib=sharedGLSL+`
 // x of the wave axis at course distance s.
 float hdAxis(float s){return axis(s*uCoast.y,uTime)*uCoast.x;}
 // Height of the water, identical to Ride.surface(x,s,t).
 float hdLevel(vec2 xs){
   if(uSea>.5)return storm(xs.x,xs.y,uTime);
   return shore(xs.x/uCoast.x,xs.y*uCoast.y,uTime,uShape.x,uShape.y,uCoast.z,uShape.z)*uCoast.z+uShape.w*chop(xs.x,xs.y,uTime);
 }
 // Height of the crest above its trough at s, without the smaller swells.
 float hdCrest(float s){return surfHeight(s*uCoast.y,uTime)*uCoast.z;}
 // Direct sun after the wave has cast its own shadow. The sun stands
 // behind the crest, so the trough and most of the face are in shade.
 float hdSunlit(vec3 p){
   if(uSea>.5)return 1.;
   float s=uTravel-p.z,run=0.,q=s;
   for(int i=0;i<2;i++){run=((hdAxis(q)+5.2*uCoast.x)-p.x)/uSun.x;q=s-run*uSun.z;}
   if(run<=0.)return 1.;
   float over=p.y+run*uSun.y-hdCrest(q)*.97;
   return smoothstep(-.35-.02*run,.45+.02*run,over);
 }
 // Speed of the water along the surface toward +x, in metres per second.
 // In the frame of the wave the trough streams in and climbs the face.
 float hdFlow(vec2 xs){
   if(uSea>.5)return 0.;
   float d=(xs.x-hdAxis(xs.y))/uCoast.x;
   return mix(1.2,7.5,ramp(-11.,-3.,d))*(1.-.55*ramp(1.,4.4,d))*(1.-.6*ramp(4.6,8.,d));
 }
`;

// Draw one full-screen triangle into a target. Used by every bake and sim.
const flat=new T.OrthographicCamera(-1,1,1,-1,0,1),triangle=new T.BufferGeometry();
triangle.setAttribute('position',new T.BufferAttribute(new Float32Array([-1,-1,0,3,-1,0,-1,3,0]),3));
export const flatVertex='varying vec2 vUv;void main(){vUv=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}';
export function pass(fragmentShader,uniforms={},extra={}){
 const mesh=new T.Mesh(triangle,new T.ShaderMaterial({vertexShader:flatVertex,fragmentShader,uniforms,depthTest:false,depthWrite:false,...extra}));
 mesh.frustumCulled=false;
 const scene=new T.Scene();scene.add(mesh);
 return {uniforms,material:mesh.material,draw(renderer,target,clear=false){
   const old=renderer.getRenderTarget(),auto=renderer.autoClear;
   renderer.autoClear=clear;renderer.setRenderTarget(target);renderer.render(scene,flat);
   renderer.setRenderTarget(old);renderer.autoClear=auto;
 }};
}
export function target(w,h,options={}){
 const t=new T.WebGLRenderTarget(w,h,{type:T.HalfFloatType,format:T.RGBAFormat,depthBuffer:false,
   minFilter:T.LinearFilter,magFilter:T.LinearFilter,...options});
 return t;
}
// Seamless 512 px noise with mipmaps, generated on the GPU in one draw.
function bakeNoise(renderer){
 const t=target(512,512,{type:T.UnsignedByteType,wrapS:T.RepeatWrapping,wrapT:T.RepeatWrapping,
   generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter,anisotropy:8});
 const p=pass(`varying vec2 vUv;
   vec2 h2(vec2 p){vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
   float grad(vec2 p,float n){
     vec2 i=floor(p),f=fract(p),u=f*f*f*(f*(f*6.-15.)+10.);
     vec2 a=h2(mod(i,n)+n)*2.-1.,b=h2(mod(i+vec2(1.,0.),n)+n)*2.-1.,c=h2(mod(i+vec2(0.,1.),n)+n)*2.-1.,d=h2(mod(i+1.,n)+n)*2.-1.;
     return mix(mix(dot(a,f),dot(b,f-vec2(1.,0.)),u.x),mix(dot(c,f-vec2(0.,1.)),dot(d,f-1.),u.x),u.y);
   }
   float cells(vec2 p,float n){
     vec2 i=floor(p),f=fract(p);float a=9.,b=9.;
     for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
       vec2 g=vec2(x,y),o=g+h2(mod(i+g,n)+n*1.7)-f;float d=dot(o,o);
       if(d<a){b=a;a=d;}else if(d<b)b=d;
     }
     return sqrt(b)-sqrt(a);
   }
   void main(){
     float f=0.,r=0.,w=.5,n=4.;
     for(int i=0;i<6;i++){float g=grad(vUv*n+float(i)*3.,n);f+=w*g;r+=w*(1.-abs(g)*2.2);w*=.52;n*=2.;}
     float c=.65*cells(vUv*12.,12.)+.35*cells(vUv*29.,29.);
     float b=grad(vUv*64.,64.)*.6+grad(vUv*128.,128.)*.4;
     gl_FragColor=vec4(.5+f*.95,c,.5+b*.9,r*.92);
   }`);
 p.draw(renderer,t);return t.texture;
}
