import {simulationCount} from './settings.js';
// A moving patch of water in the local tangent plane. Each parcel represents
// a column of water. Its horizontal position and velocity are in course axes,
// y and vy are relative to the moving surface. Positive s is down-course.
const {sin,cos,min,max,sqrt,abs,exp}=Math;
const beam=.62;
export const parcelCount=simulationCount(100);
export class RailWater {
 constructor(percent=100){
   this.density=1000;
   this.hull=new Float64Array(9);
   this.fins=new Float64Array(3);
   this.resize(percent);
 }
 resize(percent){
   const count=simulationCount(percent);
   // Increase resolution across and along the board together. The same
   // area of water is divided into more (or fewer) lighter columns.
   this.lanes=2*Math.round(4*sqrt(count/parcelCount));
   this.spacing=.092*(this.lanes/8)*(parcelCount/count);
   this.particles=Array.from({length:count},()=>({}));
   this.reset();
 }
 reset(){
   this.cursor=0;this.next=0;this.sequence=0;
   this.lateral=this.drag=this.lift=0;
   for(const p of this.particles)p.mass=0;
 }
 // Measure the actual submerged footprint of the pitched, banked board.
 // Local u points towards the nose, v towards the right rail. Dimensions
 // follow surfboard() in models.js, including the three fins at the tail.
 measure(r,t=r.t){
   const sx=sin(r.boardAngle),sz=cos(r.boardAngle);
   const cp=cos(r.pitch),sp=sin(r.pitch),cr=cos(r.surfaceRoll-r.bank),sr=sin(r.surfaceRoll-r.bank);
   const wet=(u,v,h)=>{
     const across=v*cr-h*sr,up=v*sr+h*cr;
     const along=u*cp-up*sp;
     const x=r.x+along*sx+across*sz,s=r.d+along*sz-across*sx;
     return r.surface(x,s,t)-(r.y+r.deckHeight+u*sp+up*cp);
   };
   const hull=this.hull,fins=this.fins;
   let deepest=0,rail=0;
   for(let j=0;j<3;j++){
     const u=(j-1)*.86,w=j===1?.29:.20;
     const keel=j===1?-.025:j===0?-.008:.003;
     hull[3*j]=wet(u,-w,keel+.032);
     hull[3*j+1]=wet(u,0,keel);
     hull[3*j+2]=wet(u,w,keel+.032);
     rail=max(rail,hull[3*j],hull[3*j+2]);
     deepest=max(deepest,hull[3*j+1]);
   }
   fins[0]=wet(-.88,-.11,-.18);
   fins[1]=wet(-1.05,0,-.21);
   fins[2]=wet(-.88,.11,-.18);
   r.railDepth=rail;
   // At rest the centre fin reaches 19.2 cm below a flat surface. A
   // trailing fin or buried rail can keep skimming across a larger gap.
   deepest=max(deepest,rail,fins[0],fins[1],fins[2]);
   return r.air<=0?1:deepest/(deepest+r.air);
 }
 // Interpolate the wet hull between probes and include just the wetted
 // part of the tail fins. A dry forebody cannot turn the board.
 exposure(u,v,waterY){
   const f=min(1,abs(u)/.86),a=min(1,abs(v)/(.29-.09*f));
   const h=this.hull,k=v<0?-1:1,j=u<0?1:7;
   const mid=h[4]+a*(h[4+k]-h[4]),end=h[j]+a*(h[j+k]-h[j]);
   const bottom=mid+(end-mid)*f+waterY;
   const fin=u<-.49&&abs(v)<.185?this.fins[v<-.055?0:v>.055?2:1]+waterY:0;
   return min(1,max(0,bottom/.061,fin/.18));
 }
 step(dt,r,contact=true){
   if(contact)r.grip=this.measure(r,r.t-dt);
   contact=contact&&r.grip>0;
   const speed=r.speed,travel=dt*speed,boardMass=r.options.mass;
   const {lanes,spacing}=this;
   const sx=sin(r.heading),sz=cos(r.heading);
   // A yawed board also deflects water sideways as its fins re-enter.
   const tilt=min(.84,max(-.84,sin(r.bank)+.38*sin(r.airYaw))),alpha=abs(tilt);
   // Faster planing engages a shallower column. Foam entrains air.
   const planing=14.9/(speed+11)*min(1.55,max(1,sqrt(24/max(1,speed))))/(1+.011*max(0,min(53,speed-24)));
   // Scale the effective mass of each parcel, keeping the exchange
   // equal and opposite for the board and the displaced water.
   const mass=r.options.pushback*.01*this.density*spacing*beam/lanes*planing*(1-.28*r.foam);
   const distance=travel+1.04;
   if(contact&&this.next===0)this.next=-1.05;
   // Seed undisturbed rows ahead of the nose at fixed spatial intervals.
   // Swept overlap below keeps contacts continuous even at maximum speed.
   if(contact&&travel>0)while(this.next<distance){
     const u=this.next,phase=(this.sequence++*.61803398875)%1;
     for(let k=0;k<lanes;k++){
       const p=this.particles[this.cursor++%this.particles.length];
       const offset=beam*((k+.5+(phase-.5)*.24)/lanes-.5);
       p.x=r.x+offset*sz+u*sx;p.s=r.d-offset*sx+u*sz;
       p.y=p.vx=p.vs=p.vy=p.energy=p.age=0;p.mass=mass;
     }
     this.next+=spacing;
   }
   this.next=contact?this.next-travel:0;
   // A banked bottom directs water down and away from the turn. The
   // effective rake includes the fins. Response changes how hard they bite.
   const rake=(.044+.00075*r.options.response)*min(1,alpha/.41)*
     (1+1.25*max(0,alpha-.46))*(1.14-.2*r.options.drift*.01);
   const nx=-tilt,nz=rake,ny=-sqrt(max(0,1-nx*nx-nz*nz));
   let lateral=0,longitudinal=0,vertical=0;
   const fade=exp(-3.5*dt);
   for(const p of this.particles){
     if(!p.mass)continue;
     const dx=p.x-r.x,ds=p.s-r.d;
     const side=dx*sz-ds*sx,front=dx*sx+ds*sz;
     const va=p.vx*sz-p.vs*sx,vf=p.vx*sx+p.vs*sz;
     const sweep=(speed-vf)*dt;
     const hi=min(.88,front),lo=max(-1.05,front-sweep);
     if(contact&&hi>lo&&abs(side)<.31&&alpha>.001){
       const u=(hi+lo)*.5;
       // Rocker lifts the tips. Only the part of the underside below
       // this particle's free surface can transfer an impulse.
       const closing=(speed-vf)*nz-va*nx-p.vy*ny;
       const wet=this.exposure(u,side,p.y);
       if(wet>0&&closing>0){
         const fraction=1-exp(-wet*(hi-lo)*1.25);
         const dv=closing*fraction;
         const da=dv*nx,df=dv*nz;
         p.vx+=da*sz+df*sx;p.vs+=df*sz-da*sx;p.vy+=dv*ny;
         p.energy=min(1,p.energy+dv*.68);
         lateral+=p.mass*da;longitudinal+=p.mass*df;vertical+=p.mass*dv*ny;
       }
     }
     p.x+=p.vx*dt;p.s+=p.vs*dt;
     p.y+=p.vy*dt;
     if(front< -1.05||!contact){
       // The pressure pulse rebounds as a little curl of whitewater.
       p.vy+=(-130*p.y-10*p.vy)*dt;
       p.vx*=fade;p.vs*=fade;p.energy*=fade;
     }
     p.age+=dt;
     if(p.age>1.3||front< -9)p.mass=0;
   }
   // The equal and opposite impulses give the acceleration of rider and board.
   this.lateral=-lateral/(dt*boardMass);
   this.drag=longitudinal/(dt*boardMass);
   this.lift=-vertical/(dt*boardMass);
 }
}
