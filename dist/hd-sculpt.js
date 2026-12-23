// Organic shapes for the realistic look. Muscles, joints and folds of cloth
// are primitives of a blended distance field, turned into a mesh once.
// Metres throughout. Runs in Node as well, so shapes can be checked there.
const {abs,min,max,sqrt,hypot,floor,ceil}=Math;
export const add=(a,b,k=1)=>[a[0]+b[0]*k,a[1]+b[1]*k,a[2]+b[2]*k];
export const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
export const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const unit=a=>{const l=hypot(...a)||1;return [a[0]/l,a[1]/l,a[2]/l]};
// Any right-handed frame whose y axis follows d and whose z axis is near b.
export function frame(d,b=[0,0,1]){
 const y=unit(d);let z=sub(b,y.map(v=>v*dot(b,y)));
 if(hypot(...z)<1e-4)z=sub([1,0,0],y.map(v=>v*y[0]));
 z=unit(z);return [cross(y,z),y,z];
}
const size=24;
export class Clay{
 constructor(){this.p=[];this.n=0;this.tags=[]}
 // One row per primitive: kind, blend, centre, axes, sizes, bounds.
 push(kind,cut,k,c,[x,y,z],sizes,tag){
   this.p.push(kind,cut,k,...c,...x,...y,...z,...sizes,...Array(9-sizes.length).fill(0));
   this.tags.push(tag);this.n++;return this;
 }
 // Tapered capsule from a to b. wide and deep stretch its cross-section
 // along the frame built from back.
 cone(a,b,ra,rb,{k=.02,wide=1,deep=1,back,cut=0,tag=0}={}){
   const d=sub(b,a),h=max(hypot(...d),1e-5),s=min(.999,max(-.999,(ra-rb)/h));
   return this.push(0,cut,k,a,frame(d,back),[ra,rb,h,s,sqrt(1-s*s),1/wide,1/deep],tag);
 }
 // Ellipsoid with half sizes r. Its y axis can point along up.
 ball(c,r,{k=.02,up=[0,1,0],back,cut=0,tag=0}={}){
   if(typeof r==='number')r=[r,r,r];
   return this.push(1,cut,k,c,frame(up,back),r,tag);
 }
 // Rounded box, r is the edge radius.
 box(c,h,{k=.004,r=.002,up=[0,1,0],back,cut=0,tag=0}={}){
   return this.push(2,cut,k,c,frame(up,back),[h[0]-r,h[1]-r,h[2]-r,r],tag);
 }
 // Reflect every primitive added since n across x = 0.
 mirror(n=0){
   const m=this.n;
   for(let i=n;i<m;i++){
     const r=this.p.slice(i*size,(i+1)*size);
     for(const j of [3,6,9,12])r[j]=-r[j];
     this.p.push(...r);this.tags.push(-this.tags[i]);this.n++;
   }
   return this;
 }
 bake(){this.d=Float64Array.from(this.p);return this}
 // Distance to the blended surface. L holds the rows of the primitives
 // that matter here. The gradient lands in g when it is given.
 at(x,y,z,L=this.d,g=null){
   let D=1,gx=0,gy=1,gz=0;
   for(let o=0;o<L.length;o+=size){
     const px=x-L[o+3],py=y-L[o+4],pz=z-L[o+5];
     let a=L[o+6]*px+L[o+7]*py+L[o+8]*pz,b=L[o+9]*px+L[o+10]*py+L[o+11]*pz,c=L[o+12]*px+L[o+13]*py+L[o+14]*pz;
     let e,u=0,v=0,w=0;const kind=L[o];
     if(kind===0){
       const ix=L[o+20],iz=L[o+21],ra=L[o+15],h=L[o+17],s=L[o+18],t=L[o+19];a*=ix;c*=iz;
       const q2=a*a+c*c,q=sqrt(q2),k=t*b-s*q;
       if(k<0){const l=sqrt(q2+b*b);e=l-ra;u=a;v=b;w=c}
       else if(k>t*h){const l=sqrt(q2+(b-h)*(b-h));e=l-L[o+16];u=a;v=b-h;w=c}
       else{e=t*q+s*b-ra;const n=t/(q||1);u=a*n;v=s;w=c*n}
       if((ix!==1||iz!==1)&&q2>1e-12){e/=sqrt((a*a*ix*ix+c*c*iz*iz)/q2);u*=ix;w*=iz}
     }else if(kind===1){
       const rx=L[o+15],ry=L[o+16],rz=L[o+17];a/=rx;b/=ry;c/=rz;
       const l=sqrt(a*a+b*b+c*c);
       if(l<1e-6)e=-min(rx,ry,rz);
       else{u=a/rx;v=b/ry;w=c/rz;e=l*(l-1)/sqrt(u*u+v*v+w*w)}
     }else{
       const r=L[o+18],p=abs(a)-L[o+15],q=abs(b)-L[o+16],n=abs(c)-L[o+17],m=max(p,q,n);
       e=hypot(max(p,0),max(q,0),max(n,0))+min(m,0)-r;
       if(m>0){u=max(p,0);v=max(q,0);w=max(n,0)}else if(m===p)u=1;else if(m===q)v=1;else w=1;
       if(a<0)u=-u;if(b<0)v=-v;if(c<0)w=-w;
     }
     const k=L[o+2],cut=L[o+1];let f;
     if(cut){const m=k>0?max(k-abs(D+e),0)/k:0;f=D>-e?1-m*.5:m*.5;D=max(D,-e)+m*m*k*.25}
     else{const m=k>0?max(k-abs(D-e),0)/k:0;f=D<e?1-m*.5:m*.5;D=min(D,e)-m*m*k*.25}
     if(g&&f<1){
       // Mix the unit gradients with the weights of the blend.
       const n=(1-f)*(cut?-1:1)/(sqrt(u*u+v*v+w*w)||1);
       gx=gx*f+n*(L[o+6]*u+L[o+9]*v+L[o+12]*w);gy=gy*f+n*(L[o+7]*u+L[o+10]*v+L[o+13]*w);gz=gz*f+n*(L[o+8]*u+L[o+11]*v+L[o+14]*w);
     }
   }
   if(g){const l=sqrt(gx*gx+gy*gy+gz*gz)||1;g[0]=gx/l;g[1]=gy/l;g[2]=gz/l}
   return this.skin?this.skin(x,y,z,D):D;
 }
 // Rows of the primitives that can shape the surface within r of a point.
 near(x,y,z,r,L){
   const n=L.length/size,e=new Float64Array(n);let best=1e9,m=0;
   for(let i=0;i<n;i++){
     const o=i*size,px=x-L[o+3],py=y-L[o+4],pz=z-L[o+5];
     let a=L[o+6]*px+L[o+7]*py+L[o+8]*pz,b=L[o+9]*px+L[o+10]*py+L[o+11]*pz,c=L[o+12]*px+L[o+13]*py+L[o+14]*pz;
     if(L[o]===0){b=max(0,-b,b-L[o+17]);e[i]=sqrt(a*a+b*b+c*c)-max(L[o+15],L[o+16])*max(1,1/L[o+20],1/L[o+21])}
     else if(L[o]===1){a=max(0,abs(a)-L[o+15]);b=max(0,abs(b)-L[o+16]);c=max(0,abs(c)-L[o+17]);e[i]=max(sqrt(a*a+b*b+c*c),sqrt(px*px+py*py+pz*pz)-max(L[o+15],L[o+16],L[o+17]))}
     else{a=max(0,abs(a)-L[o+15]);b=max(0,abs(b)-L[o+16]);c=max(0,abs(c)-L[o+17]);e[i]=sqrt(a*a+b*b+c*c)-L[o+18]}
   }
   // Lower bounds above. A primitive also matters if it can blend in.
   best=this.at(x,y,z,L);
   for(let i=0;i<n;i++)if(e[i]<(L[i*size+1]?r:max(0,best)+r*2)+L[i*size+2])e[m++]=i;
   const out=new Float64Array(m*size);for(let i=0;i<m;i++)out.set(L.subarray(e[i]*size,e[i]*size+size),i*size);
   return out;
 }
 // Naive surface nets on a sparse grid, then two Newton steps onto the
 // exact surface. sides=1 meshes x >= 0 and mirrors it. keep(x,y,z)
 // drops cells, for example where another mesh takes over. The result
 // also holds how open each point is to its surroundings (0 to 1).
 mesh(lo,hi,h,{sides=2,keep=null}={}){
   if(!this.d)this.bake();
   lo=lo.slice();if(sides===1)lo[0]=-h;
   const nx=ceil((hi[0]-lo[0])/h)+1,ny=ceil((hi[1]-lo[1])/h)+1,nz=ceil((hi[2]-lo[2])/h)+1,row=nx,slab=nx*ny;
   const val=new Float32Array(slab*nz).fill(NaN),cell=new Int32Array(slab*nz).fill(-1),leaves=[],B=4;
   const X=i=>lo[0]+i*h,Y=j=>lo[1]+j*h,Z=k=>lo[2]+k*h;
   const visit=(i,j,k,n,L)=>{
     if(i>=nx-1||j>=ny-1||k>=nz-1)return;
     const c=n*h/2,x=X(i)+c,y=Y(j)+c,z=Z(k)+c,r=c*1.7321;
     if(abs(this.at(x,y,z,L))>r*1.35+.004)return;
     const own=this.near(x,y,z,r,L);
     if(n>B){const q=n/2;for(let a=0;a<8;a++)visit(i+(a&1)*q,j+(a>>1&1)*q,k+(a>>2)*q,q,own);return}
     const x1=min(nx-1,i+n),y1=min(ny-1,j+n),z1=min(nz-1,k+n);
     for(let c=k;c<=z1;c++)for(let b=j;b<=y1;b++)for(let a=i;a<=x1;a++){
       const q=a+b*row+c*slab;if(val[q]!==val[q])val[q]=this.at(sides===1?abs(X(a)):X(a),Y(b),Z(c),own);
     }
     leaves.push([i,j,k,x1,y1,z1,own]);
   };
   let top=B;while(top<max(nx,ny,nz))top*=2;
   const step=min(top,64);
   for(let k=0;k<nz;k+=step)for(let j=0;j<ny;j+=step)for(let i=0;i<nx;i+=step)visit(i,j,k,step,this.d);
   const pos=[],lists=[],cells=[];
   for(const leaf of leaves){
     const [i0,j0,k0,i1,j1,k1]=leaf;
     for(let k=k0;k<k1;k++)for(let j=j0;j<j1;j++)for(let i=max(i0,sides===1?1:0);i<i1;i++){
       const q=i+j*row+k*slab;let mask=0,n=0,x=0,y=0,z=0;
       for(let a=0;a<8;a++)if(val[q+(a&1)+(a>>1&1)*row+(a>>2)*slab]<0)mask|=1<<a;
       if(!mask||mask===255)continue;
       for(let a=0;a<8;a++)for(let e=0;e<3;e++){
         const b=a|1<<e;if(a===b||(mask>>a&1)===(mask>>b&1))continue;
         const u=val[q+(a&1)+(a>>1&1)*row+(a>>2)*slab],v=val[q+(b&1)+(b>>1&1)*row+(b>>2)*slab],f=u/(u-v);
         x+=(a&1)+(e===0?f:0);y+=(a>>1&1)+(e===1?f:0);z+=(a>>2)+(e===2?f:0);n++;
       }
       const px=X(i)+x/n*h,py=Y(j)+y/n*h,pz=Z(k)+z/n*h;
       if(keep&&!keep(px,py,pz))continue;
       cell[q]=lists.length;lists.push(leaf);pos.push(px,py,pz);cells.push(i,j,k);
     }
   }
   const n=lists.length,twin=sides===1?n:0,P=new Float32Array(3*(n+twin)),N=new Float32Array(3*(n+twin)),O=new Float32Array(n+twin),g=[0,0,0];
   for(let v=0;v<n;v++){
     const L=lists[v][6];let x=pos[3*v],y=pos[3*v+1],z=pos[3*v+2];
     for(let i=0;i<2;i++){const d=max(-h*.6,min(h*.6,this.at(x,y,z,L,g)));x-=g[0]*d;y-=g[1]*d;z-=g[2]*d}
     const [a,b,c]=g;let open=1;
     for(const [r,k] of [[.012,.32],[.036,.42],[.080,.50]])open-=k*max(0,1-this.at(x+a*r,y+b*r,z+c*r,L)/r);
     if(twin&&x<0)x=0;
     P[3*v]=x;P[3*v+1]=y;P[3*v+2]=z;N[3*v]=a;N[3*v+1]=b;N[3*v+2]=c;O[v]=max(0,open);
     if(twin){const w=v+n;P[3*w]=-x;P[3*w+1]=y;P[3*w+2]=z;N[3*w]=-a;N[3*w+1]=b;N[3*w+2]=c;O[w]=O[v]}
   }
   const idx=[],quad=(a,b,c,d,seam)=>{
     if(a<0||b<0||c<0||d<0)return;
     // Split along the diagonal whose ends agree best, then face outward.
     const w=(u,v)=>N[3*u]*N[3*v]+N[3*u+1]*N[3*v+1]+N[3*u+2]*N[3*v+2];
     const t=w(a,c)>w(b,d)?[a,b,c,a,c,d]:[a,b,d,b,c,d];
     for(let o=0;o<6;o+=3){
       const u=t[o],v=t[o+1],q=t[o+2],i=3*u,j=3*v,k=3*q;
       const ax=P[j]-P[i],ay=P[j+1]-P[i+1],az=P[j+2]-P[i+2],bx=P[k]-P[i],by=P[k+1]-P[i+1],bz=P[k+2]-P[i+2];
       const back=(ay*bz-az*by)*(N[i]+N[j]+N[k])+(az*bx-ax*bz)*(N[i+1]+N[j+1]+N[k+1])+(ax*by-ay*bx)*(N[i+2]+N[j+2]+N[k+2])<0;
       if(back)idx.push(q,v,u);else idx.push(u,v,q);
       if(twin&&!seam){if(back)idx.push(u+n,v+n,q+n);else idx.push(q+n,v+n,u+n)}
     }
   };
   for(let v=0;v<n;v++){
     const i=cells[3*v],j=cells[3*v+1],k=cells[3*v+2],q=i+j*row+k*slab,s=val[q]<0,seam=twin&&i===1;
     const side=c=>seam?cell[c+1]<0?-1:cell[c+1]+n:cell[c];   // the cell across x = 0 is a reflection
     if(j&&k&&s!==val[q+1]<0)quad(v,cell[q-row],cell[q-row-slab],cell[q-slab]);
     if(k&&i&&s!==val[q+row]<0)quad(v,cell[q-slab],side(q-slab-1),side(q-1),seam);
     if(j&&i&&s!==val[q+slab]<0)quad(v,side(q-1),side(q-1-row),cell[q-row],seam);
   }
   return {pos:P,nor:N,open:O,idx:Uint32Array.from(idx)};
 }
}

// Every shape below is {pos, nor, open, idx} plus any per-vertex arrays.
const width=(m,k)=>m[k].length/(m.pos.length/3),streams=m=>Object.keys(m).filter(k=>k!=='idx');
// Keep the part of a mesh where f(x,y,z) < 0 and cut its triangles
// exactly along f = 0, for hems, cuffs and waistbands.
export function clip(m,f){
 const n=m.pos.length/3,d=new Float32Array(n),keys=streams(m),w=keys.map(k=>width(m,k)),to=new Int32Array(n).fill(-1),edge=new Map();
 const out=keys.map(()=>[]),idx=[];let count=0;
 for(let v=0;v<n;v++)d[v]=f(m.pos[3*v],m.pos[3*v+1],m.pos[3*v+2]);
 const own=v=>{if(to[v]<0){to[v]=count++;keys.forEach((k,a)=>{for(let i=0;i<w[a];i++)out[a].push(m[k][v*w[a]+i])})}return to[v]};
 const cross=(a,b)=>{
   if(a>b)[a,b]=[b,a];const key=a*n+b;let v=edge.get(key);
   if(v===undefined){
     const t=d[a]/(d[a]-d[b]);v=count++;edge.set(key,v);
     keys.forEach((k,q)=>{for(let i=0;i<w[q];i++)out[q].push(m[k][a*w[q]+i]*(1-t)+m[k][b*w[q]+i]*t)});
   }
   return v;
 };
 for(let t=0;t<m.idx.length;t+=3){
   const tri=[m.idx[t],m.idx[t+1],m.idx[t+2]],poly=[];
   if(tri.every(v=>d[v]>=0))continue;
   for(let i=0;i<3;i++){const a=tri[i],b=tri[(i+1)%3];if(d[a]<0)poly.push(own(a));if(d[a]<0!==d[b]<0)poly.push(cross(a,b))}
   for(let i=2;i<poly.length;i++)idx.push(poly[0],poly[i-1],poly[i]);
 }
 const r={idx:Uint32Array.from(idx)};keys.forEach((k,a)=>r[k]=Float32Array.from(out[a]));return r;
}
export function join(...list){
 const r={},keys=streams(list[0]);let n=0;
 for(const k of keys){const all=new Float32Array(list.reduce((s,m)=>s+m[k].length,0));let o=0;for(const m of list){all.set(m[k],o);o+=m[k].length}r[k]=all}
 r.idx=new Uint32Array(list.reduce((s,m)=>s+m.idx.length,0));let o=0;
 for(const m of list){for(let i=0;i<m.idx.length;i++)r.idx[o++]=m.idx[i]+n;n+=m.pos.length/3}
 return r;
}
// Merge the vertices in each cube of the given size. Thin limbs keep
// their girth because a merged vertex moves out to its own surface.
export function coarser(m,size){
 const n=m.pos.length/3,keys=streams(m),w=keys.map(k=>width(m,k)),at=new Map(),to=new Int32Array(n),part=m.part;
 let count=0;
 for(let v=0;v<n;v++){
   // Opposite sides of a thin shape must not collapse onto each other.
   const N=3*v,ax=abs(m.nor[N]),ay=abs(m.nor[N+1]),az=abs(m.nor[N+2]),side=ax>ay&&ax>az?(m.nor[N]>0?0:1):ay>az?(m.nor[N+1]>0?2:3):m.nor[N+2]>0?4:5;
   const g=a=>floor(m.pos[N+a]/size+.5)+256,key=((g(0)*512+g(1))*512+g(2))*48+side*8+(part?part[v]:0);
   let i=at.get(key);if(i===undefined)at.set(key,i=count++);to[v]=i;
 }
 const sum=new Float32Array(count),out=keys.map((k,a)=>new Float32Array(count*w[a]));
 for(let v=0;v<n;v++){const i=to[v];sum[i]++;keys.forEach((k,a)=>{for(let j=0;j<w[a];j++)out[a][i*w[a]+j]+=m[k][v*w[a]+j]})}
 const r={};
 keys.forEach((k,a)=>{for(let i=0;i<count;i++)for(let j=0;j<w[a];j++)out[a][i*w[a]+j]/=sum[i];r[k]=out[a]});
 if(part)for(let v=0;v<n;v++)r.part[to[v]]=part[v];
 const lift=new Float32Array(count);
 for(let i=0;i<count;i++){const l=hypot(r.nor[3*i],r.nor[3*i+1],r.nor[3*i+2])||1;for(let j=0;j<3;j++)r.nor[3*i+j]/=l}
 for(let v=0;v<n;v++){const i=3*to[v];lift[to[v]]=max(lift[to[v]],(m.pos[3*v]-r.pos[i])*r.nor[i]+(m.pos[3*v+1]-r.pos[i+1])*r.nor[i+1]+(m.pos[3*v+2]-r.pos[i+2])*r.nor[i+2])}
 for(let i=0;i<count;i++)for(let j=0;j<3;j++)r.pos[3*i+j]+=r.nor[3*i+j]*lift[i]*.6;
 const idx=[],seen=new Set();
 for(let t=0;t<m.idx.length;t+=3){
   const a=to[m.idx[t]],b=to[m.idx[t+1]],c=to[m.idx[t+2]];if(a===b||b===c||a===c)continue;
   const lo=min(a,b,c),key=a===lo?`${a},${b},${c}`:b===lo?`${b},${c},${a}`:`${c},${a},${b}`;
   if(!seen.has(key)){seen.add(key);idx.push(a,b,c)}
 }
 r.idx=Uint32Array.from(idx);return r;
}
