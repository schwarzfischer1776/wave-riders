// The shape of the coast. Rock is lifted out of the sea and cut by its own
// rain: dh/dt = U - K sqrt(A) dh/dx, where A is the area drained through a
// point. Slopes steeper than the rock can hold slide away. The strip
// repeats along the shore every `period` metres. Pure typed arrays, no GL.
const {abs,min,max,sqrt,floor,ceil,imul}=Math;
export const period=4096;
export const inland=1280;
export const seaward=-32;
const sat=v=>v<0?0:v>1?1:v,ramp=(a,b,x)=>{const f=sat((x-a)/(b-a));return f*f*(3-2*f)};
function hash(i,j){
 let h=imul(i,374761393)+imul(j,668265263)|0;
 h=imul(h^h>>>13,1274126177);return((h^h>>>16)>>>0)/4294967296;
}
// Smooth noise in 0..1. n lattice cells make one period along the shore.
function noise(x,s,n,k){
 const i=floor(x)+k,j=floor(s);let f=x-floor(x),g=s-j;f=f*f*(3-2*f);g=g*g*(3-2*g);
 const a=((j%n)+n)%n,b=(a+1)%n;
 return (hash(i,a)*(1-g)+hash(i,b)*g)*(1-f)+(hash(i+1,a)*(1-g)+hash(i+1,b)*g)*f;
}
// Signed distance along the shore, the short way round.
const gap=(s,c)=>{let d=(s-c)%period;if(d<0)d+=period;return d>period/2?d-period:d};
// Valley floors: metres inland, place along the shore, height, half width.
// They fix where the drainage reaches the sea. Everything between them
// finds its own ridges.
export const valleys=[
 [[-40,330,-4,190],[90,335,6,175],[200,350,8,140],[420,320,14,85],[640,290,27,44],[860,390,56,14],[1060,340,100,5],[1260,350,170,2]],
 [[640,250,28,12],[800,110,62,6],[960,-80,120,3],[1130,-130,185,2]],
 [[-40,1990,-4,85],[90,1985,6,75],[240,1950,12,46],[480,2005,34,20],[740,1930,78,6],[980,2000,140,3],[1260,1960,235,2]],
 [[-40,3110,-4,150],[90,3105,6,135],[260,3120,9,95],[540,3060,24,50],[880,3160,62,14],[1260,3100,150,4]]
];
const spline=(a,b,c,d,f)=>b+.5*f*(c-a+f*(2*a-5*b+4*c-d+f*(3*(b-c)+d-a)));
const rock={lift:1.12,cut:.046,strength:1.62,steepen:.0017};

function grid(size){
 const ns=period/size,nx=(inland-seaward)/size+1|0,n=nx*ns,f=()=>new Float32Array(n),i=()=>new Int32Array(n);
 return {size,ns,nx,n,H:f(),U:f(),K:f(),C:f(),A:f(),D:f(),base:new Uint8Array(n),rec:i(),first:i(),next:i(),order:i()};
}
// Uplift, erodibility and strength vary with the rock.
function geology(g){
 const {size,nx,ns,H,U,K,C}=g;
 for(let i=0,k=0;i<nx;i++)for(let j=0;j<ns;j++,k++){
   const x=seaward+i*size,s=j*size;
   const low=ramp(620,360,abs(gap(s,3620)))*ramp(980,420,x);          // the low headland
   const high=ramp(900,300,abs(gap(s,1150)))+.55*ramp(520,160,abs(gap(s,2520)));
   const broad=noise(x/170.67,s/170.667,24,3),mid=noise(x/85.33,s/85.333,48,57),fine=noise(x/42.67,s/42.667,96,9);
   U[k]=rock.lift*(1-.76*low)*(.60+.50*broad+.34*high);
   K[k]=rock.cut*(1+1.35*(mid-.5)+.5*(fine-.5))*(1+1.4*low);
   C[k]=rock.strength*(1-.64*low)*(.78+.40*fine)*(.86+.28*broad);
   H[k]=20+hash(i*7,j*3)*20;
 }
}
function double(a,o,b,g){
 for(let i=0,k=0;i<g.nx;i++){
   const u=min(o.nx-1.001,i/2),p=(u|0)*o.ns,f=u-(u|0);
   for(let j=0;j<g.ns;j++,k++){
     const q=j>>1,r=q+1<o.ns?q+1:0,h=j&1?.5:0;
     b[k]=(a[p+q]*(1-h)+a[p+r]*h)*(1-f)+(a[p+o.ns+q]*(1-h)+a[p+o.ns+r]*h)*f;
   }
 }
}
// Sea bed, beach and valley floors stay where they are.
function shores(g){
 const {size,nx,ns,H,base}=g;
 for(let j=0;j<ns;j++){
   const s=j*size,foot=82+34*(noise(0,s/256,16,21)-.5)+20*(noise(0,s/64,64,33)-.5);
   for(let i=0,x=seaward;i<nx&&x<=foot;i++,x+=size){const k=i*ns+j;base[k]=1;H[k]=ground(x)}
 }
 for(const line of valleys)for(let q=0;q+1<line.length;q++){
   const a=line[max(0,q-1)],b=line[q],c=line[q+1],d=line[min(line.length-1,q+2)];
   for(let i=max(0,ceil((b[0]-seaward)/size)),x=seaward+i*size;i<nx&&x<c[0];i++,x+=size){
     const f=(x-b[0])/(c[0]-b[0]),mid=spline(a[1],b[1],c[1],d[1],f),y=spline(a[2],b[2],c[2],d[2],f);
     const w=max(size*.75,(b[3]+(c[3]-b[3])*f)*(.75+.5*noise(x/60,q,64,71)));
     for(let j=ceil((mid-w)/size);j*size<=mid+w;j++){
       const k=i*ns+((j%ns)+ns)%ns,e=(j*size-mid)/w,v=max(ground(x),y+.05*w*e*e);
       if(!base[k]||H[k]>v){base[k]=1;H[k]=v}
     }
   }
 }
}
// Height of the untouched coastal shelf, x metres inland.
export function ground(x){return x<36?min(4.6,x*.13):4.6+(x-36)*.055}
// Send each cell's water to its steepest neighbour. Cells that keep
// their water start the list that drain() walks upstream.
function route(g){
 const {H,base,rec,D,A,first,next,order,nx,ns,size}=g,flat=1/size,skew=flat*Math.SQRT1_2,far=size*Math.SQRT2;
 first.fill(-1);A.fill(size*size);let n=0;
 for(let i=0,k=0;i<nx;i++)for(let j=0;j<ns;j++,k++){
   if(base[k]){rec[k]=k;order[n++]=k;continue}
   const y=H[k],l=j?-1:ns-1,r=j<ns-1?1:1-ns;let best=0,to=k,d=size,z;
   z=(y-H[k+l])*flat;if(z>best){best=z;to=k+l}
   z=(y-H[k+r])*flat;if(z>best){best=z;to=k+r}
   if(i){
     z=(y-H[k-ns])*flat;if(z>best){best=z;to=k-ns}
     z=(y-H[k-ns+l])*skew;if(z>best){best=z;to=k-ns+l;d=far}
     z=(y-H[k-ns+r])*skew;if(z>best){best=z;to=k-ns+r;d=far}
   }
   if(i<nx-1){
     z=(y-H[k+ns])*flat;if(z>best){best=z;to=k+ns;d=size}
     z=(y-H[k+ns+l])*skew;if(z>best){best=z;to=k+ns+l;d=far}
     z=(y-H[k+ns+r])*skew;if(z>best){best=z;to=k+ns+r;d=far}
   }
   rec[k]=to;D[k]=d;
   if(to===k)order[n++]=k;else{next[k]=first[to];first[to]=k}
 }
 return n;
}
function drain(g,n){
 const {rec,A,first,next,order}=g;
 for(let q=0;q<n;q++)for(let c=first[order[q]];c>=0;c=next[c])order[n++]=c;
 for(let q=n-1;q>=0;q--){const k=order[q],r=rec[k];if(r!==k)A[r]+=A[k]}
 return n;
}
// Implicit, so a step may span thousands of years. Works upstream from
// the sea: every cell already knows the new height below it.
function erode(g,n,dt){
 const {H,base,rec,D,A,U,K,C,order}=g,steep=rock.steepen;
 for(let q=0;q<n;q++){
   const k=order[q],r=rec[k];if(base[k])continue;
   if(r===k){H[k]+=U[k]*dt;continue}
   const y=H[r],d=D[k],f=K[k]*dt*sqrt(A[k])/d,v=(H[k]+U[k]*dt+f*y)/(1+f),top=y+C[k]*(1+steep*y)*d;
   H[k]=v<top?v:top;
 }
}
let made;
// Coarse valleys first, then finer ones inside them.
export function makeLand(){
 if(made)return made;
 let g,o;
 for(const [size,steps,dt] of [[32,34,14],[16,16,10],[8,8,8],[4,4,6]]){
   o=g;g=grid(size);
   if(size>8)geology(g);else for(const k of 'UKC')double(o[k],o,g[k],g);
   if(o){
     double(o.H,o,g.H,g);
     for(let k=0;k<g.n;k++)g.H[k]+=(hash(k,size)-.5)*size*.35;
   }
   shores(g);
   for(let i=0;i<steps;i++)erode(g,drain(g,route(g)),dt);
 }
 return made={height:g.H,flow:g.A,nx:g.nx,ns:g.ns,cell:g.size};
}
