// Distances in meters. s increases down-course, x to starboard.
// These scalar functions are shared by contacts, traffic and the vertex shader.
import {coastOptions,waveParameters} from './settings.js';
const defaultBands=waveParameters(coastOptions());
const {sin,cos,abs,min,max,sqrt,floor,pow}=Math;
export function sat(a){return min(1.0,max(0.0,a))}
function ramp(lo,hi,x){const f=sat((x-lo)/(hi-lo));return f*f*(3.0-2.0*f)}
// During each breaking section the face peels obliquely toward the
// beach. Its return bend happens mostly in the gap between two sets.
function breakPhase(s,t){
  return s*0.021+0.09*t+1.0+0.29*sin(s*0.015-0.22*t)
}
export function axis(s,t){
  const u=breakPhase(s,t);
  return 3.92*cos(u)+0.66*sin(0.034*s-0.20*t-1.10)+0.28*sin(0.058*s+0.13*t)
}
// Each gently shifting section has a clear entry, an open tube and
// a shoulder at the far end. The closing lip moves independently.
export function barrelCycle(s,t){
  return 0.024+0.0045*s+0.016*sin(s*0.026-t*0.41)+0.009*sin(s*0.053+0.47*t)
}
export function barrelPhase(s,t){
  const cycle=barrelCycle(s,t);
  return cycle-floor(cycle)
}
export function coastFront(s,t){
  const p=barrelPhase(s,t);
  return ramp(0.055,0.12,p)*(1.0-ramp(0.76,0.91,p))
}
export function breakAt(s,t){
  const p=barrelPhase(s,t);
  return ramp(0.085,0.165,p)*(1.0-ramp(0.68,0.83,p))
}
// Signed metres ahead of the whitewater. Its velocity is fixed in
// world space. A spent break can never travel into the next section.
export function breakDistance(s,t,uBands=defaultBands){
  const section=floor(barrelCycle(s,t));
  const front=uBands[26]+t*uBands[25];
  return s/uBands[24]-front+100000.0*abs(section-uBands[27])
}
export function closure(s,t,uBands=defaultBands){
  return 1.0-ramp(-5.0,9.0,breakDistance(s,t,uBands))
}
export function washout(s,t,uBands=defaultBands){
  const gap=breakDistance(s,t,uBands);
  return coastFront(s,t)*ramp(-62.0,-17.0,gap)*(1.0-ramp(-1.0,6.0,gap))
}
export function tubeSpan(s,t,uBands=defaultBands){
  return 1.0-0.77*closure(s,t,uBands)
}
// Scale the barrel more gently to keep the pocket legible on big faces.
export function detailScale(height){
  return min(1.0,sqrt(1.25/max(1.25,height)))
}
export function wall(s,t,height=1.25,uBands=defaultBands){
  return detailScale(height)*(1.0-0.82*closure(s,t,uBands))*(0.32*coastFront(s,t)+0.68*breakAt(s,t))*(4.25+0.67*sin(s*0.049+0.45*t)+0.49*sin(s*0.023-0.31*t))
}
export function lipAngle(s,t,uBands=defaultBands){
  return 0.48*coastFront(s,t)+breakAt(s,t)*(3.14+0.18*sin(s*0.064-0.82*t)+0.09*cos(s*0.11+t)+0.39*closure(s,t,uBands))
}
export function lipReach(s,t,uBands=defaultBands){
  if(uBands[28]>0.0)return curlX(lipThrow(s,t,uBands));
  return 4.4+4.4*(cos(lipAngle(s,t,uBands))-1.0)*tubeSpan(s,t,uBands)
}
export function bankRise(d){
  const a=sat((d+5.0)/9.4);
  return a*a*a*(1.0-ramp(5.0,18.0,d))
}
export function washCentre(s,t,uBands=defaultBands){
  return 0.4-3.8*ramp(0.0,46.0,-breakDistance(s,t,uBands))
}
export function brokenFoam(d,s,t,uBands=defaultBands){
  return washout(s,t,uBands)*(1.0-ramp(3.2,5.6,abs(d-washCentre(s,t,uBands))))
}
// Realistic surf. The same functions move the rider and draw the wave.
// uBands[28] is the height from trough to crest in units of the swell
// amplitude. Zero selects the classic course and skips all of this.
export function spent(s,t,uBands=defaultBands){
  return closure(s,t,uBands)*coastFront(s,t)
}
export function hollowness(s,t,uBands=defaultBands){
  return breakAt(s,t)*(1.0-spent(s,t,uBands))
}
// The wave stays a green shoulder between two hollow sections and drops
// to a rolling bore once its energy is spent.
export function surfHeight(s,t,uBands=defaultBands){
  return uBands[28]*(0.90+0.10*breakAt(s,t))*(1.0-0.55*spent(s,t,uBands))
    *(1.0+0.085*sin(s*0.049+0.45*t)+0.06*sin(s*0.023-0.31*t))
}
// Height across the wave as a share of the crest. The open shoulder is a
// wall that steepens toward a rounded crest. In a hollow section the bowl
// follows a quarter ellipse up to the vertical root of the lip. The trough
// in front of both is drawn down.
export function surfFace(d,hollow){
  const u=sat((d+1.8)/6.6);
  const v=sat((d+1.6)/6.0);
  const crown=ramp(3.9,5.3,d);
  const shoulder=pow(u,2.4)*(1.0-crown)+0.97*crown;
  const bowl=0.66*(1.0-sqrt(max(0.0,1.0-v*v)))+0.28*ramp(4.4,5.05,d);
  const back=1.0-ramp(5.2,19.0,d);
  return (shoulder+(bowl-shoulder)*hollow)*back-0.055*ramp(-9.0,-4.0,d)*(1.0-ramp(-2.6,0.4,d))
}
// How far the lip has travelled along its arc. It leaves the crest at 0,
// clears the apex at 1 and meets the trough at 2.
export function lipThrow(s,t,uBands=defaultBands){
  const pitch=1.80+0.27*sin(s*0.052-0.62*t)+0.09*sin(s*0.131+0.9*t);
  return min(2.0,breakAt(s,t)*(pitch+(2.0-pitch)*spent(s,t,uBands)))
}
// A quarter ellipse over the bowl, then a ballistic fall from the apex.
// The root follows the face as the shoulder steepens into the bowl.
export function curlX(p){
  return p<1.0?4.4-1.9*(1.0-cos(1.570796*p)):2.5-3.1*(p-1.0)
}
export function curlY(p,hollow){
  const root=surfFace(4.4,hollow);
  const apex=1.01-0.08*hollow;
  return p<1.0?root+(apex-root)*sin(1.570796*p):apex*(1.0-(p-1.0)*(p-1.0))
}
// The smooth pocket under the curl drifts across the face. Keep the
// challenge in board widths, independent of how wide the beach is.
export function lineX(s,t,lateral,uBands=defaultBands){
  return (axis(s,t)+1.25*min(1.0,uBands[28]))*lateral+0.16+0.86*sin(s*0.045+0.28*t-0.12)+0.40*sin(s*0.076-0.36*t+1.65)
}
export function lineRadius(s,t){
  return 1.36+0.23*sin(s*0.043-0.48*t)-0.12*breakAt(s,t)
}
export function linePower(offset,radius){
  return 1.0-ramp(0.22,1.08,abs(offset)/radius)
}
// A narrower bevel sharpens the crown without changing the wave height.
function crestShape(y,slope,sharpness){
  const crown=max(0.0,y);
  const radius=0.12/(1.0+4.0*max(0.0,sharpness-1.0));
  const bevel=sqrt(slope*slope+radius*radius)-radius;
  const amount=min(1.0,sharpness)+0.48*max(0.0,sharpness-1.0);
  return y+amount*(0.18-0.20*slope*slope-(0.52-0.22*slope)*crown*crown*bevel)
}
export function crest(phase,sharpness){
  return crestShape(sin(phase),cos(phase),sharpness)
}
// Warp the profile between a fixed crest and trough. The two coefficients
// are -cos(width*pi/2) and sin(width*pi/2). This keeps the extrema and
// their locations fixed while changing the raised fraction of one period.
function profile(y,bias){
  return (y+bias)/(1.0+bias*y)
}
export function waveCrest(phase,sharpness,bias,scale){
  const y=sin(phase);
  return crestShape(profile(y,bias),cos(phase)*scale/(1.0+bias*y),sharpness)
}
// A long travelling front meets the beach at a shallow angle. The
// slowly changing phase bends its ends without fragmenting the face.
export function wavePhase(across,s,t,rate=1,tilt=0.069,density=1){
  const p=density*(0.52*across+rate*(0.69*t+tilt*s+0.52*sin(0.021*s-0.26*t)+0.18*sin(0.043*s+0.14*t)));
  // The bounded phase offsets travel with the swell. Their incommensurate
  // periods vary individual gaps without accumulating a spacing error.
  return p+0.58*sin(0.381966*p)+0.29*sin(0.213562*p+0.5)
}
export function coastSet(p,s,t){
  // Offsetting the envelope by crest number staggers the gaps. The phase
  // is almost constant across the crown, so it fades as one broad ridge.
  const along=0.029*s-0.15*t+0.34*(p+cos(p))+0.41*sin(0.013*s+0.18*t);
  return ramp(-0.83,-0.13,sin(along))
}
// Resolve the slant in world metres before varying the gap. A band has
// its own clock and envelope so editing it cannot move the other crests.
function train(x,s,t,frequency,rate,count,tilt){
  return wavePhase((x-0.48*axis(s,t))*frequency,s,t,rate,tilt,count)
}
export function swell(x,s,t,sharpness=1,frequency=1,height=1.25,rate=1,uBands=defaultBands){
  const open=ramp(2.4,6.6,abs(x-axis(s,t)));
  const detail=detailScale(height);
  const ts=t*uBands[5];
  const tm=t*uBands[13];
  const tl=t*uBands[21];
  const ss=s*uBands[4];
  const sm=s*uBands[12];
  const sl=s*uBands[20];
  const ps=train(x,s,ts,frequency,rate,uBands[0],uBands[1]);
  const pm=train(x,s,tm,frequency,rate,uBands[8],uBands[9]);
  const pl=train(x,s,tl,frequency,rate,uBands[16],uBands[17]);
  const q=1.61*ps-0.29*sin(0.016*s-0.16*ts)+0.41;
  const ks=min(2.0,0.84*sharpness*uBands[6]);
  const km=min(2.0,sharpness*uBands[14]);
  const kl=min(2.0,sharpness*uBands[22]);
  const small=0.34*(0.31+0.88*open)*coastSet(q,ss+71.0,ts)*waveCrest(q,ks,uBands[2],uBands[7])
    +0.092*cos(2.09*ps+0.021*s+0.12*ts)+0.04*sin(3.31*ps-0.036*s+0.15*ts);
  const setHeight=0.5+0.5*sin(0.043*sm-0.21*tm-0.8);
  const peak=waveCrest(0.125*s*uBands[8]-0.32*tm+0.36*sin(0.056*s+0.24*tm),0.78*km,uBands[10],uBands[15]);
  const medium=0.84*setHeight*setHeight*peak*(1.0-0.44*open)
    +0.51*waveCrest(0.43*pm+0.07*tm+0.16*sin(s*0.02),km,uBands[10],uBands[15])*coastSet(0.43*pm,sm-92.0,tm);
  const strength=(0.18*detail*(1.0-open)+open)*(0.91+0.09*sin(sl*0.026+tl*0.31));
  const large=2.0*strength*coastSet(pl,sl,tl)*waveCrest(pl,kl,uBands[18],uBands[23]);
  return uBands[19]*large+detail*(uBands[3]*small+uBands[11]*medium)
}
export function shore(x,s,t,sharpness=1,frequency=1,height=1.25,rate=1,uBands=defaultBands){
  const d=x-axis(s,t);
  if(uBands[28]>0.0)return swell(x,s,t,sharpness,frequency,height,rate,uBands)+surfHeight(s,t,uBands)*surfFace(d,hollowness(s,t,uBands));
  return swell(x,s,t,sharpness,frequency,height,rate,uBands)+wall(s,t,height,uBands)*bankRise(d)
}
// Short wind waves travel independently of the large sets, in world
// metres. Their height stays small even with a large primary swell.
export function chop(x,s,t){
  const phase=1.38*x+0.34*s+2.96*t;
  const cross=2.61*x-0.58*s+4.18*t;
  return 0.017*sin(phase+0.35*sin(0.31*x-0.11*s-0.76*t))
    +0.010*sin(cross+0.25*sin(phase))+0.006*sin(4.05*x+0.87*s+5.73*t)
}
// Carry the end of a breaking lip all the way to its impact with the trough.
export function lipDrop(y,ground,f,b){
  const drop=ramp(0.74,0.995,f)*ramp(0.69,0.99,b);
  return y+(ground-0.20-y)*drop
}
// Broad, oblique fronts advance across the course. The gentle bow
// changes the heading needed to keep a boat on the same face.
export function stormPhase(x,s,t){
  return 0.109*x+0.018*s+0.19*t-1.04+0.41*sin(0.011*s-0.14*t)+0.085*sin(0.027*s+0.28*t)
}
// Fade each wall at its ends. The phase coordinate slows at a crest
// and trough so the taper changes mainly along the length of the wall.
export function stormSet(p,s,t){
  const n=p+0.5*sin(2.0*p);
  const front=0.0165*s-0.38*n+0.12*t+0.48+0.25*sin(0.006*s-0.16*t+0.08*n);
  return ramp(-0.89,-0.16,sin(front))
}
export function storm(x,s,t){
  const p=stormPhase(x,s,t);
  const strength=stormSet(p,s,t);
  const h=9.4+1.9*sin(0.46*p+0.003*s-0.09*t)+0.93*cos(0.0058*s-0.15*t);
  return h*strength*(crest(p,0.83)-0.115*cos(2.0*p))
    +1.25*sin(0.59*p+0.0042*s+0.23*t)+0.28*sin(2.1*p+0.011*s-0.49*t)+0.095*sin(4.6*p-0.023*s+0.74*t)
}
export function washScale(height){return ramp(0.0,0.35,height)}
export function foamAt(x,s,t,edge,frequency=1,rate=1,height=1.25,uBands=defaultBands){
  const a=axis(s,t);
  const d=x-a;
  const b=breakAt(s,t);
  const lip=d-lipReach(s,t,uBands);
  const tl=t*uBands[21];
  const phase=train(x,s,tl,frequency,rate,uBands[16],uBands[17]);
  const scatter=0.74+0.26*sin(s*0.12+0.38*x-1.31*t);
  const whitecaps=sat(uBands[19])*coastSet(phase,s*uBands[20],tl)
    *ramp(0.77,0.998,profile(sin(phase+0.14),uBands[18]))*ramp(4.4,6.9,-d)*scatter;
  // Realistic lips can hang clear of the trough. Only a landed one churns.
  const landed=uBands[28]>0.0?ramp(1.80,1.97,lipThrow(s,t,uBands)):1.0;
  const white=(1.0-ramp(0.32,1.38,abs(lip)))*ramp(0.80,0.99,b)*landed;
  const breaking=max(max(white,whitecaps),max(brokenFoam(d,s,t,uBands),coastFront(s,t)*ramp(3.18,4.76,d)));
  return max(breaking*washScale(height),1.0-ramp(edge-0.18,edge+3.1,x))
}
// Only pure, named mathematical expressions are translated. No dynamic JS evaluation.
// JavaScript receives the active mix per ride. In GLSL the same 32
// floats are a uniform array shared by the water, hands and fallen rider.
export const sharedGLSL='uniform float uBands[32];\n'+[sat,ramp,breakPhase,axis,barrelCycle,barrelPhase,coastFront,breakAt,breakDistance,closure,washout,tubeSpan,detailScale,wall,spent,hollowness,surfHeight,surfFace,lipThrow,curlX,curlY,lipAngle,lipReach,bankRise,washCentre,brokenFoam,lineX,lineRadius,linePower,crestShape,crest,profile,waveCrest,wavePhase,coastSet,train,swell,shore,chop,lipDrop,stormPhase,stormSet,storm,washScale,foamAt].map(fn=>
  fn.toString().replace(/,uBands(?:=defaultBands)?(?=\))/g,'').replace(/function (\w+)\((.+?)\)/,(_,name,params)=>'float '+name+'('+params.split(',').map(p=>'float '+p.split('=')[0]).join(',')+')')
    .replace(/\bconst /g,'float ').replace(/([^;}\s])\s*\}/g,'$1;\n}')
).join('\n');
