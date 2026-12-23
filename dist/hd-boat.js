// Speedboats for the realistic look: a deep-V hull, its fittings and two
// outboards, laid over the outline of the classic boat, because that is
// the shape the ride collides with.
import * as T from './three.module.js';
import {Clay,unit,add,sub,dot,cross} from './hd-sculpt.js';
import {spline} from './hd-gear.js';
import {hdUniforms,hdLib,surfLib} from './hd-common.js';
import {craftUniforms,lighting} from './hd-skin.js';
const {abs,max,min,sin,cos,pow,sqrt,sign,PI,hypot,round}=Math;
const smooth=(a,b,x)=>{x=min(1,max(0,(x-a)/(b-a)));return x*x*(3-2*x)},mix=(a,b,t)=>a+(b-a)*t;

// z, half beam, sheer and keel. The first row closes the stem.
const stations=[[-2.268,0,.516,.352],[-2.25,.019,.514,.345],[-2.00,.249,.492,.113],[-1.60,.513,.468,-.106],[-1.23,.665,.436,-.249],[-.81,.764,.402,-.302],[-.52,.796,.395,-.326],
 [-.25,.817,.40,-.33],[.22,.839,.416,-.324],[.69,.832,.435,-.299],[1.01,.808,.432,-.273],[1.34,.766,.421,-.264],[1.72,.69,.397,-.249]];
const hull=z=>[spline(stations,z,1),spline(stations,z,2),spline(stations,z,3)];
const stern=1.72,well=[-.36,1.10],floor=.187;

// What a face is made of. The shader draws each of them.
const M={gel:0,rubber:1,steel:2,vinyl:3,mat:4,cowl:5,dial:6,lamp:7,hull:8,deck:9,glass:10};

// Parts of a boat. Faces that meet at more than a gentle angle keep a
// hard edge between them.
class Forge{
 constructor(){this.pos=[];this.uv=[];this.tri=[];this.look=[];this.paints=[]}
 // Colour, finish and which colour of the owner replaces it (1 or 2).
 as(rgb,mat,swap=0){this.paints.push([...rgb,mat,swap]);return this}
 face(a,b,c){if(a!==b&&b!==c&&a!==c){this.tri.push(a,b,c);this.look.push(this.paints.length-1)}}
 // A net of points [x,y,z,u,v]. Its faces look away from a point inside,
 // or toward one.
 net(rows,{round=false,inside=null,toward=null}={}){
   const o=this.pos.length/3,m=rows[0].length,mid=[0,0,0];let n=0;
   for(const r of rows)for(const p of r){this.pos.push(p[0],p[1],p[2]);this.uv.push(p[3]??0,p[4]??0);mid[0]+=p[0];mid[1]+=p[1];mid[2]+=p[2];n++}
   const eye=toward??inside??mid.map(v=>v/n),quads=[];
   for(let j=0;j<rows.length-1;j++)for(let i=0;i<(round?m:m-1);i++){const k=(i+1)%m;quads.push([o+j*m+i,o+j*m+k,o+(j+1)*m+k,o+(j+1)*m+i])}
   const P=i=>this.pos.slice(3*i,3*i+3);let out=0;
   for(const [a,b,c,d] of quads){const p=P(a),q=cross(sub(P(c),p),sub(P(d),P(b)));out+=dot(q,sub(p,eye))}
   if(toward)out=-out;
   for(const [a,b,c,d] of quads){if(out>0){this.face(a,b,c);this.face(a,c,d)}else{this.face(a,c,b);this.face(a,d,c)}}
   return this;
 }
 // Round bar along a path of points.
 bar(path,r,{n=8,cap=true,round=false}={}){
   const rows=[],k=path.length,R=i=>typeof r==='function'?r(i/(k-1)):r;let side=null;
   for(let i=0;i<k;i++){
     const d=unit(sub(path[round?(i+1)%k:min(k-1,i+1)],path[round?(i+k-1)%k:max(0,i-1)]));
     side=unit(side?sub(side,d.map(v=>v*dot(side,d))):cross(d,abs(d[1])<.9?[0,1,0]:[1,0,0]));const up=cross(d,side);
     const ring=s=>Array.from({length:n},(_,j)=>{const a=j/n*2*PI;return path[i].map((v,q)=>v+(side[q]*cos(a)+up[q]*sin(a))*R(i)*s)});
     if(cap&&!round&&i===0)rows.push(ring(0));rows.push(ring(1));if(cap&&!round&&i===k-1)rows.push(ring(0));
   }
   if(round)rows.push(rows[0]);
   // Bend or not, faces look away from the path.
   const start=this.tri.length,o=this.pos.length/3;this.net(rows,{round:true});
   const a=this.tri[start+6*n]??this.tri[start],P=i=>this.pos.slice(3*i,3*i+3),row=Math.floor((a-o)/n),c=rows[row].reduce((s,p)=>add(s,p,1/n),[0,0,0]);
   const t=start+6*n<this.tri.length?start+6*n:start,f=cross(sub(P(this.tri[t+1]),P(this.tri[t])),sub(P(this.tri[t+2]),P(this.tri[t])));
   if(dot(f,sub(P(this.tri[t]),c))<0)for(let i=start;i<this.tri.length;i+=3)[this.tri[i+1],this.tri[i+2]]=[this.tri[i+2],this.tri[i+1]];
   return this;
 }
 // Cushion: a box whose edges are as round as e makes them (2 is a ball).
 pad(c,h,{e=4,n=14,m=9,up=[0,1,0],back=[0,0,1]}={}){
   const y=unit(up),z=unit(sub(back,y.map(v=>v*dot(back,y)))),x=cross(y,z),q=(a,b)=>sign(a)*pow(abs(a),2/e)*b,rows=[];
   for(let j=0;j<=m;j++){
     const a=(j/m-.5)*PI,v=q(sin(a),h[1]),s=pow(abs(cos(a)),2/e);
     rows.push(Array.from({length:n},(_,i)=>{const b=i/n*2*PI+PI/n,u=q(cos(b),h[0])*s,w=q(sin(b),h[2])*s;return [0,1,2].map(k=>c[k]+x[k]*u+y[k]*v+z[k]*w)}));
   }
   return this.net(rows,{round:true});
 }
 clay(m){const o=this.pos.length/3;for(const v of m.pos)this.pos.push(v);for(let i=0;i<m.pos.length/3;i++)this.uv.push(0,0);for(let t=0;t<m.idx.length;t+=3)this.face(o+m.idx[t],o+m.idx[t+1],o+m.idx[t+2]);return this}
 // Normals with creases, daylight from a height map, packed attributes.
 done(crease=42){
   const {pos,uv,tri,look,paints}=this,F=look.length,n=pos.length/3,N=new Float32Array(3*F),head=new Int32Array(n).fill(-1),next=new Int32Array(3*F),limit=cos(crease*PI/180);
   const P=i=>[pos[3*i],pos[3*i+1],pos[3*i+2]];
   for(let f=0;f<F;f++){
     const a=P(tri[3*f]);N.set(cross(sub(P(tri[3*f+1]),a),sub(P(tri[3*f+2]),a)),3*f);
     for(let k=0;k<3;k++){const v=tri[3*f+k];next[3*f+k]=head[v];head[v]=3*f+k}
   }
   const day=daylight(pos,tri),out=new Map(),p2=[],n2=[],tint=[],trait=[],idx=[];
   for(let f=0;f<F;f++)for(let k=0;k<3;k++){
     const v=tri[3*f+k],a=[N[3*f],N[3*f+1],N[3*f+2]],l=hypot(...a);if(l<1e-10){if(k===0)break;continue}
     let s=[0,0,0];for(let c=head[v];c>=0;c=next[c]){const g=c/3|0,b=[N[3*g],N[3*g+1],N[3*g+2]],m=hypot(...b);if(m>1e-10&&dot(a,b)>limit*l*m)s=add(s,b)}
     s=unit(s);const key=v*8192*4+((round(s[0]*15)+16)*1024+(round(s[1]*15)+16)*32+round(s[2]*15)+16);let i=out.get(key);
     if(i===undefined){
       out.set(key,i=p2.length/3);const p=P(v),[r,g,b,m,w]=paints[look[f]];
       p2.push(...p);n2.push(...s.map(q=>round(q*32767)),0);tint.push(...[r,g,b].map(q=>round(sqrt(q)*255)),m*16);
       trait.push(round(day(p,s)*255),w*100,round(min(1,max(0,uv[2*v]))*255),round(min(1,max(0,uv[2*v+1]))*255));
     }
     idx.push(i);
   }
   const g=new T.BufferGeometry(),A=(k,a,s,norm)=>g.setAttribute(k,new T.BufferAttribute(a,s,norm));
   A('position',Float32Array.from(p2),3);A('normal',Int16Array.from(n2),4,true);A('tint',Uint8Array.from(tint),4,true);A('trait',Uint8Array.from(trait),4,true);
   g.setIndex(new T.BufferAttribute(p2.length/3<65536?Uint16Array.from(idx):Uint32Array.from(idx),1));return g;
 }
}
// How much of the sky a point sees past everything that stands around it.
function daylight(pos,tri){
 const h=.035,x0=-.98,z0=-2.4,nx=56,nz=142,H=new Float32Array(nx*nz).fill(-9),P=i=>[(pos[3*i]-x0)/h,pos[3*i+1],(pos[3*i+2]-z0)/h];
 for(let t=0;t<tri.length;t+=3){
   const [a,b,c]=[P(tri[t]),P(tri[t+1]),P(tri[t+2])],d=(b[0]-a[0])*(c[2]-a[2])-(c[0]-a[0])*(b[2]-a[2]);if(abs(d)<1e-9)continue;
   for(let j=max(0,Math.floor(min(a[2],b[2],c[2])));j<=min(nz-1,max(a[2],b[2],c[2]));j++)for(let i=max(0,Math.floor(min(a[0],b[0],c[0])));i<=min(nx-1,max(a[0],b[0],c[0]));i++){
     const u=((i-a[0])*(c[2]-a[2])-(c[0]-a[0])*(j-a[2]))/d,v=((b[0]-a[0])*(j-a[2])-(i-a[0])*(b[2]-a[2]))/d;
     if(u>-.05&&v>-.05&&u+v<1.05){const y=a[1]+(b[1]-a[1])*u+(c[1]-a[1])*v;if(y>H[i+j*nx])H[i+j*nx]=y}
   }
 }
 return (p,n)=>{
   let sum=0,all=0;
   for(let k=0;k<10;k++){
     const a=k*PI/5,dx=cos(a),dz=sin(a),w=max(0,n[0]*dx*.7+n[2]*dz*.7+n[1]*.7+.15);if(!w)continue;
     let rise=0;for(const r of [.07,.14,.26,.44]){
       const i=round((p[0]+n[0]*.03+dx*r-x0)/h),j=round((p[2]+n[2]*.03+dz*r-z0)/h);if(i<0||j<0||i>=nx||j>=nz)continue;
       const y=H[i+j*nx]-p[1]-n[1]*.01;if(y>0)rise=max(rise,y/hypot(y,r));
     }
     sum+=w*(1-rise);all+=w;
   }
   return all?sum/all:1;
 };
}

const white=[.74,.73,.69],bone=[.58,.56,.51],black=[.014,.015,.017],steel=[.62,.64,.66],red=[.62,.022,.014];
const deckAt=(x,z)=>{const [w,y]=hull(z),e=.076*min(1,w/.35),c=e+.052*min(1,w/.55),q=min(1,abs(x)/max(.01,.80*w));return y+e+(c-e)*(1-q*q)};
// Half width of the cockpit opening, with rounded corners.
const opening=z=>{const c=(well[0]+well[1])/2,h=(well[1]-well[0])/2,t=abs((z-c)/h);return t>=1?0:.735*hull(z)[0]*pow(1-t**7,1/7)};
export const wheel={o:[.284,.752,-.062],n:unit([0,.42,.91]),r:.158};

// The fixed parts of one boat. detail scales the number of facets.
export function boat(detail=1){
 const f=new Forge(),N=(a,b=3)=>max(b,round(a*detail)),fine=detail>.8,near=detail>.4,both=make=>{make(1);make(-1)};
 const nz=N(50,11),zs=[-2.268];for(let j=0;j<=nz;j++)zs.push(-2.25+(stern+2.25)*pow(j/nz,1.22));
 for(const z of well)zs.push(z-.004,z+.004);if(near)zs.push(well[1]-.03,well[1]-.07,well[0]+.03);zs.sort((a,b)=>a-b);
 const inside=[0,.15,0];
 // Bottom with spray rails, topsides with a styling crease, rubbing rail.
 const low=z=>{
   const [w,y,k]=hull(z),cx=.905*w,cy=k+(y-k)*.43,s=smooth(-2.1,-1.5,z),P=t=>[cx*t,k+(cy-k)*t,z,0,t],step=(a,b)=>{const p=P(a),q=P(b);return [q[0],mix(q[1],p[1]-.004,s),z,0,b]};
   return fine?[P(0),P(.17),P(.33),step(.33,.385),P(.385),P(.5),P(.62),step(.62,.675),P(.675),P(.81),P(.945),step(.945,1.02)]:near?[P(0),P(.33),step(.33,.385),P(.385),P(.945),step(.945,1.02)]:[P(0),P(1.02)];
 };
 const top=z=>{
   const [w,y]=hull(z),a=low(z).at(-1),b=[w,y-.058];
   return (fine?[0,.04,.2,.4,.585,.61,.65,.82,1]:near?[0,.3,.6,.64,1]:[0,.5,1]).map(s=>[mix(a[0]+(s?.004*(1-s):0),b[0],pow(s,.75))+.010*sin(PI*s)*min(1,w*3)-.008*smooth(.59,.61,s)*smooth(-1.9,-1.2,z),mix(a[1],b[1],s),z,1,s]);
 };
 const lip=z=>{const [w,y]=hull(z),t=min(1,w*8+.3);return (near?[[0,-.060],[.013,-.054],[.018,-.038],[.013,-.022],[0,-.014]]:[[0,-.060],[.016,-.038],[0,-.014]]).map(([a,b])=>[w+a*t,y+b,z])};
 const edge=z=>{const [w,y]=hull(z);return (near?[[1,-.014],[.985,.012],[.955,.036],[.915,.053],[.865,.064]]:[[1,-.014],[.955,.036],[.865,.064]]).map(([a,b])=>[w*a-(a===1?.001:0),y+b*min(1,w/.35),z])};
 const inner=z=>{const w=hull(z)[0],i=opening(z),n=near?8:4;return Array.from({length:n+1},(_,k)=>{const x=mix(.80*w,i,k/n);return [x,deckAt(x,z),z]})};
 both(s=>{
   const flip=r=>r.map(p=>[p[0]*s,...p.slice(1)]),strip=(part,o)=>f.net(zs.map(z=>flip(part(z))),o);
   f.as(white,M.hull);strip(low,{inside:[0,.2,0]});strip(top,{inside:[0,.2,0]});
   f.as(black,M.rubber);strip(lip,{inside:[0,.2,0]});
   if(fine){f.as(steel,M.steel);strip(z=>{const [w,y]=hull(z),t=min(1,w*8+.3);return [[w+.016*t,y-.045,z],[w+.0205*t,y-.038,z],[w+.016*t,y-.031,z]]},{inside:[0,.2,0]})}
   f.as(white,M.deck);strip(z=>[...edge(z),...inner(z)],{inside:[0,-2,0]});
   // Transom, filled from the outline to the middle.
   const S=[...low(stern),...top(stern).slice(1),...lip(stern),...edge(stern).slice(1),...inner(stern).slice(1)];
   f.as(white,M.gel);f.net([flip(S),flip(S.map(p=>[0,p[1],p[2]]))],{inside});
 });
 if(near){f.as(steel,M.steel);f.bar([[0,.36,-2.262],[0,.44,-2.274],[0,.515,-2.270],[0,.565,-2.225]],.013,{n:6})}
 // Padded coaming, liner and floor of the cockpit.
 const m=N(64,20),loop=Array.from({length:m},(_,i)=>{
   const a=i/m*2*PI,c=cos(a),s=sin(a),z=(well[0]+well[1])/2+(well[1]-well[0])/2*sign(c)*pow(abs(c),2/6)*.999,x=sign(s)*opening(z);
   return [x,z];
 }),ring=(o,dy,y)=>loop.map(([x,z],i)=>{const p=loop[(i+1)%m],q=loop[(i+m-1)%m],l=hypot(p[0]-q[0],p[1]-q[1])||1,nx=(p[1]-q[1])/l,nz=-(p[0]-q[0])/l,k=nx*x+nz*(z-.37)>0?1:-1;return [x+nx*k*o,y??deckAt(x,z)+dy,z+nz*k*o]});
 f.as([.030,.032,.036],M.vinyl);f.net([[.034,.002],[.030,.022],[.010,.032],[-.010,.026],[-.018,.006],[-.018,-.03]].map(([o,d])=>ring(o,d)),{round:true,inside:[0,-1,.37]});
 f.as(bone,M.gel);f.net([ring(-.018,-.03),ring(-.026,-.10),ring(-.034,0,floor+.05),ring(-.055,0,floor)],{round:true,toward:[0,.6,.37]});
 const rows=[];for(let j=0,n=N(9,3);j<=n;j++){const z=mix(well[0]+.05,well[1]-.05,j/n),x=opening(z)-.045;rows.push([-x,-x/3,x/3,x].map(q=>[q,floor+.001,z]))}
 f.as([.30,.19,.10],M.mat);f.net(rows,{inside:[0,-3,0]});
 // Dash across the front with a hood before the driver.
 const dash=[[.44,-.60],[.555,-.575],[.612,-.50],[.622,-.40],[.612,-.325],[.592,-.300],[.505,-.262],[.44,-.290],[.18,-.36]],nx=N(26,8),bell=x=>Math.exp(-(((x-.284)/.17)**4));
 f.as([.022,.024,.028],M.vinyl);f.net(Array.from({length:nx+1},(_,i)=>{
   const u=2*i/nx-1,x=.552*sign(u)*pow(abs(u),.8),e=smooth(1,.80,abs(u)),k=bell(x);
   return dash.map(([y,z],j)=>[x,mix(.44,y,.4+.6*e)+k*[0,.02,.050,.062,.060,.040,.012,0,0][j],z+k*[0,0,0,.02,.045,.050,.015,0,0][j]]);
 }),{inside:[0,.45,-.45]});
 if(near){
   const n=unit([0,.44,.90]),e=[1,0,0],u=cross(n,e),face=(c,w,h,mat,swap,seg)=>{
     const R=(q,o)=>Array.from({length:seg},(_,i)=>{const a=i/seg*2*PI,x=cos(a),y=sin(a);return [0,1,2].map(k=>c[k]+e[k]*x*w*q+u[k]*y*h*q+n[k]*o).concat(.5+x*q*.5,.5+y*q*.5)});
     f.as(black,mat,swap);f.net([R(1,.005),R(.5,.005),R(0,.005)],{round:true,inside:add(c,n,-1)});
     f.as(steel,M.steel);f.net([R(1.13,-.004),R(1.13,.006),R(1.05,.010),R(1,.005)],{round:true,inside:add(c,n,-1)});
   };
   for(const s of [-1,1])face([.284+s*.058,.592,-.255],.043,.043,M.dial,0,fine?24:12);
   const c=[-.02,.548,-.283],q=[[-1,-1],[1,-1],[1,1],[-1,1]],R=(k,o)=>q.map(([a,b])=>[0,1,2].map(i=>c[i]+e[i]*a*.115*k+u[i]*b*.066*k+n[i]*o).concat(.5+a*.5,.5+b*.5));
   f.as(black,M.dial,2);f.net([[R(1,.010)[0],R(1,.010)[1]],[R(1,.010)[3],R(1,.010)[2]]],{inside:add(c,n,-1)});
   f.as(black,M.rubber);f.net([R(1.10,-.02),R(1.10,.006),R(1.03,.013),R(1,.010)],{round:true,inside:add(c,n,-1)});
   // Column and throttle.
   f.as(steel,M.steel);f.bar([[.284,.60,-.30],add(wheel.o,wheel.n,-.02)],.022,{n:10});
   f.as(black,M.rubber);f.pad([.02,.565,.08],[.040,.045,.075],{n:12,m:6});
   f.as(steel,M.steel);for(const s of [-1,1])f.bar([[.02+s*.018,.59,.07],[.02+s*.018,.675,.02]],.0055,{n:6});
   f.as(black,M.rubber,0);for(const s of [-1,1])f.pad([.02+s*.018,.688,.012],[.013,.018,.013],{e:2.4,n:8,m:5});
 }
 f.as([.045,.047,.052],M.vinyl);f.pad([0,.37,.42],[.050,.185,.50],{e:9,n:16,m:8});
 // Seats.
 both(s=>{
   const x=s*.29,lean=[0,.985,.17];
   if(near){
     const c=new Clay();
     c.box([x,.445,.46],[.205,.050,.225],{r:.045,k:.02});c.cone([x-.185,.505,.27],[x-.185,.515,.62],.040,.046,{k:.03});c.cone([x+.185,.505,.27],[x+.185,.515,.62],.040,.046,{k:.03});c.cone([x-.15,.500,.245],[x+.15,.500,.245],.038,.038,{k:.03});
     c.box([x,.715,.735],[.185,.235,.040],{r:.036,k:.02,up:lean});c.cone([x-.165,.545,.672],[x-.150,.865,.722],.045,.036,{k:.03});c.cone([x+.165,.545,.672],[x+.150,.865,.722],.045,.036,{k:.03});
     c.box([x,.955,.775],[.105,.062,.036],{r:.034,k:.03,up:lean});
     f.as([.050,.053,.060],M.vinyl);f.clay(c.mesh([x-.26,.36,.18],[x+.26,1.05,.86],fine?.024:.040));
     f.as(black,M.rubber);f.pad([x,.33,.47],[.15,.12,.17],{e:7,n:12,m:4});
   }else{f.as([.050,.053,.060],M.vinyl);f.pad([x,.44,.46],[.22,.08,.24],{n:8,m:4});f.pad([x,.72,.74],[.20,.26,.06],{n:8,m:4,up:lean})}
 });
 // Windscreen frame.
 const w=screen(N(24,6));
 f.as([.05,.052,.056],M.steel);f.bar(w.map(r=>r.at(-1)),fine?.0115:.014,{n:N(8,4)});
 f.as(black,M.rubber);f.bar(w.map(r=>add(r[0],[0,-.004,0])),.013,{n:N(7,4)});
 if(near)for(const i of [round((w.length-1)*.27),round((w.length-1)*.73)]){f.as([.05,.052,.056],M.steel);f.bar(w[i],.010,{n:6})}
 // Outboards: cowl, leg, gearcase, propeller.
 both(s=>{
   const X=s*.321,n=N(26,8),ringAt=(y,a,b,z,e=2.7)=>Array.from({length:n},(_,i)=>{const t=i/n*2*PI,c=cos(t),q=sin(t),k=1+.10*max(0,-q)*smooth(.3,.6,y);return [X+sign(c)*pow(abs(c),2/e)*a/k,y,z+sign(q)*pow(abs(q),2/e)*b,i/n,(y-.1)/.64]});
   const cowl=[[.130,.060,.105,1.992],[.150,.108,.140,1.995],[.185,.140,.172,1.998],[.24,.176,.205,1.997],[.285,.199,.222,1.996],[.296,.203,.225,1.995],[.299,.197,.219,1.995],[.306,.197,.219,1.995],[.309,.205,.227,1.995],[.38,.213,.233,1.988],[.46,.215,.232,1.978],[.54,.209,.226,1.970],[.61,.194,.209,1.962],[.665,.168,.183,1.955],[.700,.128,.142,1.949],[.716,.075,.085,1.946],[.720,0,0,1.946]];
   const pick=near?cowl:cowl.filter((_,i)=>[0,2,4,9,11,13,15,16].includes(i));
   f.as(black,M.cowl);f.net(pick.map(([y,a,b,z])=>ringAt(y,a,b,z)),{round:true,inside:[X,.4,1.98]});
   f.as([.030,.032,.036],M.cowl);
   f.net([[.16,.072,.110],[.05,.062,.105],[-.05,.052,.100],[-.06,.050,.098]].map(([y,a,b])=>ringAt(y,a,b,1.99)),{round:true,inside:[X,.05,1.99]});
   f.as([.030,.032,.036],M.cowl);f.net([[-.058,.02,.03],[-.058,.150,.165],[-.068,.155,.17],[-.078,.150,.165],[-.078,.02,.03]].map(([y,a,b])=>ringAt(y,a,b,2.02,3.4)),{round:true,inside:[X,-.068,2.02]});
   f.net([[-.076,.046,.092],[-.15,.030,.085],[-.21,.030,.085]].map(([y,a,b])=>ringAt(y,a,b,1.995,2.1)),{round:true,inside:[X,-.15,1.99]});
   if(near){
     const k=N(14,8),R=(z,r)=>Array.from({length:k},(_,i)=>{const a=i/k*2*PI;return [X+cos(a)*r,-.205+sin(a)*r,z]});
     f.net([[1.840,0],[1.846,.018],[1.875,.036],[1.93,.051],[2.02,.055],[2.12,.050],[2.165,.044]].map(([z,r])=>R(z,r)),{round:true,inside:[X,-.205,2]});
     f.net([[-.24,1.93,2.10],[-.33,1.985,2.10],[-.385,2.03,2.095]].map(([y,a,b])=>[[X,y,a],[X+.009,y,mix(a,b,.35)],[X+.004,y,b],[X-.004,y,b],[X-.009,y,mix(a,b,.35)]]),{round:true,inside:[X,-.3,2.04]});
     f.as(steel,M.steel);f.net([[2.165,.044],[2.25,.040],[2.275,.020],[2.278,0]].map(([z,r])=>R(z,r)),{round:true,inside:[X,-.205,2.2]});
     for(let b=0;b<3;b++){
       const a0=b*2*PI/3+s*.4,blade=(r,t)=>{const tw=mix(.95,.42,(r-.04)/.105),c=.062*sin(PI*min(1,(r-.02)/.150))+.022,a=a0+s*t*cos(tw)*c/r;return [X+cos(a)*r,-.205+sin(a)*r,2.21+t*sin(tw)*c]};
       f.net([.038,.075,.11,.138,.148].map(r=>[-1,-.4,.3,1].map(t=>blade(r,t*(r>.14?.45:1)))),{inside:[X,-.205,1.5]});
     }
     // Bracket on the transom and the rigging hose.
     f.as([.035,.037,.041],M.cowl);for(const q of [-1,1])f.pad([X+q*.062,.20,1.775],[.016,.115,.075],{e:8,n:10,m:5});f.pad([X,.12,1.86],[.055,.12,.06],{e:5,n:10,m:5});
     f.as(black,M.rubber);f.bar([[X*.72,.47,1.66],[X*.78,.55,1.72],[X*.92,.50,1.79],[X,.40,1.80]],.021,{n:7});
   }
 });
 if(near){
   // Rails, cleats and running lights.
   both(s=>{
     f.as(steel,M.steel);
     const curve=(p,n)=>new T.CatmullRomCurve3(p.map(q=>new T.Vector3(q[0]*s,q[1],q[2]))).getPoints(n).map(q=>q.toArray());
     f.bar(curve([[.690,.485,.20],[.700,.560,.27],[.706,.600,.42],[.694,.612,.72],[.676,.596,1.02],[.650,.535,1.17],[.640,.470,1.20]],N(20,8)),.0115,{n:7});
     f.bar(curve([[.600,.505,-1.02],[.575,.590,-1.10],[.468,.655,-1.46],[.255,.690,-1.86],[.075,.700,-2.10],[0,.702,-2.135]],N(22,8)),.0115,{n:7});
     for(const [x,y,z] of [[.468,.655,-1.46],[.255,.690,-1.86]])f.bar([[x*s,y,z],[(x+.012)*s,deckAt(x,z)-.01,z+.01]],.009,{n:6});
     for(const [x,z] of [[.52,-1.32],[.69,1.45]]){const y=deckAt(x,z);for(const q of [-.028,.028])f.bar([[x*s,y-.01,z+q],[x*s,y+.028,z+q]],.0075,{n:6});f.bar([[x*s,y+.031,z-.085],[x*s,y+.036,z-.04],[x*s,y+.036,z+.04],[x*s,y+.031,z+.085]],.0085,{n:6})}
     f.as(black,M.rubber);f.pad([.205*s,deckAt(.205,-1.93)+.008,-1.93],[.020,.020,.036],{e:3,n:10,m:5});
     f.as(s>0?[.02,.55,.22]:[.75,.02,.015],M.lamp);f.pad([.219*s,deckAt(.205,-1.93)+.012,-1.945],[.014,.014,.026],{e:2.4,n:10,m:5});
     f.as(black,M.rubber);for(let i=0;i<4;i++)f.pad([.36*s,deckAt(.36,1.27+.075*i)+.004,1.27+.075*i],[.15,.010,.020],{e:6,n:10,m:3});
   });
   f.as(white,M.gel);f.pad([0,deckAt(0,-1.32)+.004,-1.32],[.17,.018,.17],{e:9,n:16,m:4});
   f.as(steel,M.steel);f.bar([[-.05,deckAt(0,-1.2)+.028,-1.185],[.05,deckAt(0,-1.2)+.028,-1.185]],.007,{n:6});
 }
 return f.done();
}
// Curved windscreen, from the port end to the starboard end. Each row
// runs from the gasket to the top trim.
function screen(n){
 const line=p=>new T.CatmullRomCurve3([...p.slice(1).reverse().map(([x,y,z])=>new T.Vector3(-x,y,z)),...p.map(q=>new T.Vector3(...q))],false,'centripetal');
 const a=line([[0,.532,-.70],[.30,.522,-.655],[.50,.512,-.50],[.572,.512,-.25],[.592,.520,.12],[.594,.530,.36]]),b=line([[0,.900,-.345],[.26,.886,-.315],[.44,.852,-.210],[.525,.800,-.02],[.565,.690,.20],[.590,.565,.36]]);
 return Array.from({length:n+1},(_,i)=>{const p=a.getPointAt(i/n).toArray(),q=b.getPointAt(i/n).toArray();return Array.from({length:7},(_,j)=>{const t=j/6,d=.016*sin(PI*t);return [mix(p[0],q[0],t)*(1+d),mix(p[1],q[1],t)+d,mix(p[2],q[2],t)-d*.6,i/n,t]})});
}
export function glass(detail=1){const f=new Forge();f.as([.02,.03,.035],M.glass);f.net(screen(max(8,round(30*detail))),{inside:[0,.5,.2]});return f.done()}
// The steering wheel turns on its own, about its hub at the origin.
export function steering(detail=1){
 const f=new Forge(),n=wheel.n,e=[1,0,0],u=cross(n,e),at=(x,y,z)=>[0,1,2].map(k=>e[k]*x+u[k]*y+n[k]*z),N=(a,b)=>max(b,round(a*detail));
 rim(f,at,wheel.r,.0145,N(40,14),N(9,5));return f.done();
}
function rim(f,at,r,t,k,n){
 f.as([.018,.019,.022],M.vinyl);f.bar(Array.from({length:k},(_,i)=>{const a=i/k*2*PI;return at(cos(a)*r,sin(a)*r,0)}),t,{n,round:true});
 f.as(steel,M.steel);
 for(const a of [.12,PI-.12,-PI/2])for(const o of [0]){
   const c=cos(a),s=sin(a),row=(d,w,z)=>[-1,-.5,.5,1].map(q=>at(c*d-s*w*q,s*d+c*w*q,z+(abs(q)<1?.004:0)));
   f.net([row(.030,.022,-.016),row(.075,.015,-.014),row(r*.93,.011,-.002)],{inside:at(c*.07,s*.07,-1)});
   f.net([row(.030,.022,-.022),row(.075,.015,-.020),row(r*.93,.011,-.008)],{inside:at(c*.07,s*.07,1)});
 }
 const disc=(w,z,m=20)=>Array.from({length:m},(_,i)=>{const a=i/m*2*PI;return at(cos(a)*w,sin(a)*w,z)});
 f.as([.020,.021,.024],M.rubber);f.net([disc(.040,-.045),disc(.040,-.004),disc(.034,.004),disc(.020,.006),disc(0,.006)],{round:true,inside:at(0,0,-.02)});
 f.as(red,M.gel,1);f.net([disc(.016,.0065),disc(.012,.009),disc(0,.0095)],{round:true,inside:at(0,0,-.02)});
}


// The helm in first person, in the lens space of pov.js, where every point
// is a direction from the eye and only the angles count. It keeps the
// layout of the classic props, so the horizon stays clear.
export function helm(){
 const f=new Forge(),bow=[[.0,-1.231,1.93],[.090,-1.233,1.905],[.253,-1.240,1.81],[.526,-1.258,1.63],[.678,-1.272,1.36],[.750,-1.312,1.06]].map(([w,y,d])=>[d,w,y]).reverse();
 const beam=d=>max(0,spline(bow,d,1)),high=d=>spline(bow,d,2),both=make=>{make(1);make(-1)};
 const D=Array.from({length:23},(_,i)=>1.06+.87*pow(i/22,.8)),sheet=(d,u)=>[beam(d)*u,high(d)+.030*(1-u*u)-.050*u*u*u*u,-d];
 both(s=>{
   const side=p=>p.map(q=>[q[0]*s,q[1],q[2]]);
   f.as(white,M.deck);f.net(D.map(d=>side(Array.from({length:9},(_,i)=>sheet(d,i/8)))),{inside:[0,-3,-1.4]});
   f.as(black,M.rubber);f.net(D.map(d=>{const p=sheet(d,1);return side([[p[0]-.002,p[1]+.002,p[2]],[p[0]+.014,p[1]-.006,p[2]],[p[0]+.014,p[1]-.030,p[2]]])}),{inside:[0,-3,-1.4]});
   f.as(steel,M.steel);
   const rail=new T.CatmullRomCurve3([[.655,-1.258,-1.32],[.640,-1.205,-1.40],[.520,-1.165,-1.62],[.290,-1.140,-1.83],[.085,-1.130,-1.935],[0,-1.128,-1.95]].map(p=>new T.Vector3(p[0]*s,p[1],p[2]))).getPoints(26).map(p=>p.toArray());
   f.bar(rail,.0082,{n:8});
   for(const [x,y,z] of [[.520,-1.165,-1.62],[.290,-1.140,-1.83]])f.bar([[x*s,y,z],[x*s*.985,sheet(-z,.9)[1],z+.01]],.0062,{n:6});
 });
 // Padded dash top, an accent line and the panel below, along the base
 // of the glass.
 const K=44,at=i=>{const u=2*i/K-1,q=u*u,d=1.123-.42*q;return [1.64*u,d,q]},row=(a,b,c)=>Array.from({length:K+1},(_,i)=>{const [x,d,q]=at(i),k=.882-.055*q;return [x,-k*(d-.104)+a,.104-d+b+c*q]});
 f.as([.022,.024,.028],M.vinyl);f.net([row(.012,-.030,0),row(.004,-.006,0),row(.002,.010,0),row(-.006,.022,0),row(-.017,.028,0)],{inside:[0,-1.1,-1.4]});
 f.as(red,M.gel,1);f.net([row(-.017,.028,0),row(-.020,.031,0),row(-.025,.031,0),row(-.028,.028,0)],{inside:[0,-1.1,-1.4]});
 f.as([.030,.032,.037],M.vinyl);f.net([row(-.028,.026,0),row(-.036,.034,0),row(-.090,.040,0),row(-.40,.02,0)],{inside:[0,-1.1,-1.4]});
 // Frame of the screen: top trim, gasket and two posts.
 const edgeAt=i=>{const [x,d,q]=at(i),t=.702-.046*abs(2*i/K-1)+.051*q;return [x,-t*d,-d]},I=Array.from({length:K+1},(_,i)=>i);
 f.as([.035,.037,.040],M.steel);f.bar(I.map(edgeAt),.0078,{n:9});
 f.as(black,M.rubber);f.bar(row(.006,-.004,0),.0085,{n:8});
 for(const i of [K*.25,K*.75].map(round)){const a=edgeAt(i),b=row(0,0,0)[i];f.as([.035,.037,.040],M.steel);f.bar([a,b],.0105,{n:9})}
 // Two gauges in turned bezels.
 for(const s of [-1,1]){
   const c=[s*.328,-.839,-.850],n=unit([0,.10,.99]),e=[1,0,0],u=cross(n,e),m=36;
   const R=(q,o)=>Array.from({length:m},(_,i)=>{const a=i/m*2*PI,x=cos(a)*q,y=sin(a)*q;return [0,1,2].map(k=>c[k]+(e[k]*x+u[k]*y)*.072+n[k]*o).concat(.5+x*.5,.5+y*.5)});
   f.as(black,M.dial);f.net([R(1,.004),R(.5,.004),R(0,.004)],{round:true,inside:add(c,n,-1)});
   f.as(steel,M.steel);f.net([R(1.13,-.03),R(1.13,.010),R(1.09,.016),R(1.03,.014),R(1,.004)],{round:true,inside:add(c,n,-1)});
 }
 return f.done(48);
}
export function helmGlass(){
 const f=new Forge(),K=44;f.as([.02,.03,.035],M.glass);
 f.net(Array.from({length:K+1},(_,i)=>{const u=2*i/K-1,q=u*u,d=1.123-.42*q,t=.702-.046*abs(u)+.051*q,x=1.64*u,k=.882-.055*q;return Array.from({length:5},(_,j)=>[x,mix(-t*d,-k*(d-.104),j/4),mix(-d,.104-d,j/4)])}),{toward:[0,0,0]});
 return f.done();
}
export function helmWheel(){const f=new Forge();rim(f,(x,y,z)=>[x,y,z],.202,.0185,56,12);return f.done()}

const vertex=hdUniforms+craftUniforms+hdLib+surfLib+`
 attribute vec4 tint,trait,aMain,aAccent;
 varying vec3 vPos,vReal,vBind,vNormal2;
 varying vec2 vLight;
 varying vec4 vTint,vTrait,vMain,vAccent;
 varying float vDeep;
 void main(){
   mat4 M=modelMatrix*instanceMatrix;vec4 w=M*vec4(position,1.);
   vec3 k=vec3(dot(M[0].xyz,M[0].xyz),dot(M[1].xyz,M[1].xyz),dot(M[2].xyz,M[2].xyz));
   vNormal2=normalize(mat3(M)*(normalize(normal)/k));
   vPos=vReal=w.xyz;vTrait=trait;
   // The helm's foredeck carries the pattern of the real one.
   vBind=uMode>1.5&&uMode<2.5?vec3(position.x*1.04,position.y,position.z*1.46+.55):position;vMain=aMain;vAccent=aAccent;
   vTint=vec4(tint.rgb*tint.rgb,tint.a*15.9375);
   vLight=vec2(1.,0.);
   vDeep=uMode>1.5&&uMode<2.5?-1.:hdLevel(vec2(w.x,uTravel-w.z))-w.y;
   gl_Position=projectionMatrix*viewMatrix*w;
 }`;
const fragment=hdUniforms+craftUniforms+hdLib+lighting+`
 uniform vec4 uDials;         // speed and revs (0 to 1), clock
 varying vec3 vBind,vNormal2;
 varying vec4 vTint,vTrait,vMain,vAccent;
 varying float vDeep;
 float line(float x,float w,float px){return 1.-smoothstep(w,w+px,abs(x));}
 vec4 grain(vec3 p,vec3 n){
   vec3 a=abs(n);
   return a.y>max(a.x,a.z)?texture2D(uNoise,p.xz):a.x>a.z?texture2D(uNoise,p.zy):texture2D(uNoise,p.xy);
 }
 float studs(vec2 p){p*=165.;p.x+=.5*mod(floor(p.y),2.);return smoothstep(.45,.2,length(fract(p)-.5));}
 void main(){
   bool under=uMode>.5&&uMode<1.5;
   if(under)sift(vDeep);
   if(uCastPass>.5){gl_FragColor=vec4(gl_FragCoord.z);return;}
   int made=int(vTint.a+.5);
   vec3 b=vBind,v=cameraPosition-vPos;float dist=length(v);v/=dist;
   vec3 dx=dFdx(vPos),dy=dFdy(vPos),bx=dFdx(b),by=dFdy(b);
   float px=max(length(bx),length(by)),edge=max(px,.0009);
   vec3 n=normalize(vNormal2),nb=normalize(cross(bx,by)+1e-9);
   if(!gl_FrontFacing&&dot(n,v)<0.)n=-n;else if(dot(n,v)<.02)n=normalize(n+v*(.02-dot(n,v)));
   vec4 big=grain(b*.9+.2,nb),fine=grain(b*8.,nb);
   vec3 main_=vMain.rgb,accent=vAccent.rgb,col=vTint.rgb;
   if(vTrait.y>.1)col=vTrait.y<.5?main_:accent;
   float open=vTrait.x,rough=.5,film=1.15,filmRough=.05,f0=.045,metal=0.,glow=0.,kind=vMain.w,near=smoothstep(.0040,.0010,px);
   vec2 dh=vec2(0.);
   float ax=abs(b.x),z=b.z,u=vTrait.z,t=vTrait.w;
   if(made==8){
     // Hull. Below the chine plain gelcoat, above it a sweep of colour
     // that climbs towards the stern.
     if(u>.5){
       float s=smoothstep(-2.1,1.5,z),k=.10+.66*s*s;
       if(kind>.5&&kind<1.5)k=.52+.05*sin(z*2.);
       if(kind>1.5&&kind<2.5)k=1.2-1.1*smoothstep(-.4,-.1,z+.6*(t-.5));
       if(kind>2.5)k=1.2;
       float e=edge*2.5,q=t-k;
       col=mix(col,main_,smoothstep(e,-e,q));
       col=mix(col,accent,line(q-.055,.018,e));
       col=mix(col,main_,line(q-.115,.009,e));
     }else{
       col=mix(col,accent,smoothstep(.90,.90+edge*3.,t));
       col*=.93;
     }
     col*=.97+.06*big.r;
   }else if(made==9){
     // Deck: a broad stripe down the middle, grip where feet go. The
     // player's is the other way round, a white stripe on red, because a
     // white deck gets lost between foam and glitter.
     float w=.070+.105*smoothstep(-.7,-2.0,z),q=ax-w,stripe=smoothstep(edge,-edge,q)*step(z,.2);
     col=mix(col,main_,kind>3.5?1.-stripe:stripe);
     col=mix(col,accent,line(q-.018,.0045,edge)*step(z,.2));
     float grip=smoothstep(edge,-edge,abs(ax-.33)-.21)*smoothstep(edge,-edge,abs(z+1.05)-.27)*step(.05,q)
       +smoothstep(edge,-edge,abs(z-1.41)-.255)*smoothstep(edge,-edge,abs(ax-.31)-.235)
       +smoothstep(edge,-edge,abs(ax-.69)-.038)*smoothstep(edge,-edge,abs(z-.30)-.95);
     grip=min(1.,grip);
     col=mix(col,vec3(.42,.42,.40),grip*.75);
     dh=(vec2(studs(b.xz+bx.xz),studs(b.xz+by.xz))-studs(b.xz))*.0006*grip*near;
     film=mix(film,.30,grip);filmRough=mix(filmRough,.34,grip);
     col*=.96+.07*big.r;
   }else if(made==0){col*=.96+.06*big.r;}
   else if(made==1){film=.42;filmRough=.30;f0=.035;}
   else if(made==2){metal=1.;filmRough=.17;film=1.;}
   else if(made==3){
     // Stitched vinyl. On the seats a darker channelled centre and piping.
     film=.38;filmRough=.30;f0=.035;
     vec4 g0=grain(b*21.,nb),gx=grain((b+bx)*21.,nb),gy=grain((b+by)*21.,nb);
     dh=(vec2(gx.b,gy.b)-g0.b)*.0009*near;
     float side=ax-.29,seat=step(.20,z)*step(z,.90)*step(abs(side),.27)*step(.40,b.y)*step(ax,.56)*step(.07,ax);
     float q=abs(side)-.128,rows=abs(fract((b.y>.56?b.y:z)*17.)-.5);
     vec3 c=mix(vec3(.60,.58,.53),vec3(.040,.043,.050),smoothstep(edge,-edge,q));
     c=mix(c,main_,line(q-.006,.0042,edge));
     c=mix(c,main_*.9,step(.90,b.y)*smoothstep(edge,-edge,abs(side)-.055)*smoothstep(edge,-edge,abs(b.y-.955)-.028));
     c*=1.-.55*smoothstep(.40,.5,rows)*smoothstep(edge,-edge,q+.01)*step(b.y,.88);
     col=mix(col,c,seat);
     col*=.88+.24*fine.b;
   }else if(made==4){
     // Foam planks with dark seams.
     float q=abs(fract(b.x/.058+.5)-.5)*.058,seam=smoothstep(.0032+edge,.0032,q);
     col=mix(vec3(.30,.185,.095)*(.78+.45*texture2D(uNoise,vec2(b.x*7.,z*.7)).r),vec3(.020),seam);
     film=.22+.4*smoothstep(.5,.7,big.g);filmRough=.26;
   }else if(made==5){
     // Cowls: black gloss with a slanted band and a white mark.
     float y=b.y;
     if(col.r<.02){
       float slant=y-.40+.16*(z-1.98);
       float band=smoothstep(edge,-edge,abs(slant)-.030);
       col=mix(col,main_,band);col=mix(col,vec3(.70,.69,.65),line(abs(slant)-.040,.0028,edge));
       float side=ax-.321,letters=abs(fract((z-.42*y)*19.)-.5);
       col=mix(col,vec3(.72,.71,.68),smoothstep(.30,.30-edge*19.,letters)*smoothstep(edge,-edge,abs(y-.505)-.021)*smoothstep(edge,-edge,abs(z-1.985)-.112)*step(.17,abs(side)));
       float vent=smoothstep(edge,-edge,abs(y-.60)-.020)*step(z,1.86)*smoothstep(edge,-edge,abs(side)-.10);
       col=mix(col,vec3(.004),vent*(.4+.6*step(.5,fract(y*95.))));
     }else{film=.7;filmRough=.20;}
   }else if(made==6){
     vec2 q=vec2(u,t)*2.-1.;
     if(vTrait.y>.5){
       // Chart plotter.
       float e=edge*9.,h=texture2D(uNoise,q*.16+uDials.z*.0006).r,l=abs(fract(h*13.)-.5);
       col=mix(vec3(.004,.022,.050),vec3(.010,.110,.165),smoothstep(.5,.2,h));col=mix(col,vec3(.14,.32,.36),smoothstep(.08,.0,l)*.6);
       col=mix(col,vec3(.85,.40,.05),smoothstep(e,-e,abs(q.x+q.y*.0)-.02)*step(0.,q.y)*step(q.y,.8)*.7);
       col=mix(col,vec3(.9,.9,.85),smoothstep(e,-e,max(abs(q.x)*2.2+q.y,-q.y)-.09));
       col=mix(col,vec3(.010,.013,.018),step(.62,q.x));col=mix(col,vec3(.30,.80,.70),step(.68,q.x)*step(q.x,.92)*step(.5,fract(q.y*3.+.2))*step(.55,fract(q.x*17.)+.3*fract(q.y*3.)));
       glow=.55;
     }else{
       // Speed and revs with ticks, numerals are left out at this size.
       float r=length(q),f=atan(q.x,q.y)/2.35,e=edge*22.;   // f runs from -1 to 1 clockwise
       col=mix(vec3(.010,.011,.013),vec3(.020,.022,.026),r);
       float tick=abs(fract((f*.5+.5)*10.+.5)-.5)/10.*2.*2.35*r,small=abs(fract((f*.5+.5)*50.+.5)-.5)/50.*2.*2.35*r;
       float on=step(abs(f),1.02);
       col=mix(col,vec3(.72,.71,.66),on*smoothstep(e,-e,tick-.022)*step(.66,r)*step(r,.90));
       col=mix(col,vec3(.60,.59,.55),on*smoothstep(e,-e,small-.010)*step(.80,r)*step(r,.90));
       col=mix(col,vec3(.60,.03,.015),step(.80,f)*step(f,1.02)*step(.905,r)*step(r,.955));
       float want=(b.x>(uMode>1.5?0.:.284)?uDials.y:uDials.x)*2.-1.,w=want*2.35;vec2 d=vec2(sin(w),cos(w));
       float along=dot(q,d),off=abs(q.x*d.y-q.y*d.x);
       col=mix(col,vec3(.90,.16,.03),smoothstep(e,-e,off-.035*(1.-along*.75))*step(-.12,along)*step(along,.80));
       col=mix(col,vec3(.03),smoothstep(e,-e,r-.11));glow=.30;
     }
     film=1.1;filmRough=.04;
   }else if(made==7){glow=1.2;film=1.3;filmRough=.06;}
   // Spray keeps the lower hull and the motors wet.
   float wet=smoothstep(-.34,-.05,vDeep+.16*(big.r-.5))*step(float(made),9.5);
   col*=1.-.16*wet*(1.-metal);film=mix(film,max(film,1.1),wet);filmRough=mix(filmRough,min(filmRough,.12),wet);
   if(made==10){
     // Tinted glass: a mirror at a shallow angle, a pane head on.
     vec3 r=reflect(-v,n);float c1=1.-abs(dot(n,v)),fres=.05+.95*c1*c1*c1*c1*c1;
     float smear=.6+.4*texture2D(uNoise,b.xy*1.3+b.z).r,spots=smoothstep(.80,.90,fine.a)*.5;
     vec3 c=around(r,.03)*fres+uSunE*vLight.x*ownShadow(vReal,n)*gloss(n,v,uSun,.004,.05)*smear;
     c+=(hdAmbient(n)+uSunE*.04)*.035*spots;
     float cover=min(1.,.30+fres+.10*spots);
     gl_FragColor=vec4(max(hdHaze(c+col*.02,-v,dist),0.),cover);return;
   }
   if(dh!=vec2(0.))n=bump(n,dx,dy,dh);
   float lit=vLight.x*ownShadow(vReal,n);vec3 sun=uSunE*lit;
   vec3 beam=under?normalize(vec3(uSun.x,1.05,uSun.z)):uSun;if(under)sun*=.30;
   float nl=dot(n,beam);
   vec3 c=col*(1.-metal)*(sun*.318*max(nl,0.)+shade(n)*open),spec=mix(vec3(1.),col,metal);
   vec3 r=reflect(-v,n);float hide=hdSat(open*1.3-.12);
   c+=sun*spec*(film*gloss(n,v,uSun,filmRough*filmRough+.0012,mix(f0,.75,metal))+(1.-metal)*.5*gloss(n,v,uSun,rough*rough,.03));
   c+=around(r,filmRough)*spec*(metal>.5?.80:min(1.,film)*mirror(n,v,f0*.8,filmRough))*hide;
   c+=col*glow*.55;
   float alpha=uFade;
   if(under){vec4 q=drown(c,v,vDeep);c=q.rgb;alpha*=q.a;}
   gl_FragColor=vec4(max(hdHaze(c,-v,dist),0.),alpha);
 }`;
// mode: 0 solid, 1 the part under water, 2 the driver's own view, 3 glass.
export function boatMaterial(env,shared,own={},mode=0){
 const m=new T.ShaderMaterial({uniforms:{...env.u,...shared,...own,uMode:{value:mode}},vertexShader:vertex,fragmentShader:fragment,side:T.DoubleSide,blending:T.NoBlending,forceSinglePass:true});
 if(mode===1||mode===3){m.transparent=true;m.blending=T.CustomBlending;m.depthWrite=false}
 if(mode===1)m.depthFunc=T.GreaterDepth;
 if(mode===3){m.blendSrc=T.OneFactor;m.blendDst=T.OneMinusSrcAlphaFactor}
 m.userData.hd=true;m.name='HD boat';return m;
}
