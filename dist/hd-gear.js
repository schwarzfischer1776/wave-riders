// Boards for the realistic look: lofted from the outline the physics uses.
import {boardProfile} from './models.js';
const {abs,max,min,sin,cos,pow,sqrt,sign,PI,hypot}=Math;
const smooth=(a,b,x)=>{x=min(1,max(0,(x-a)/(b-a)));return x*x*(3-2*x)};

// Column k of a table of stations at P[i][0]=z, by a curve that never
// overshoots them.
export function spline(P,z,k){
  const n=P.length;let i=1;while(i<n-1&&P[i][0]<z)i++;
  const a=P[max(0,i-2)],b=P[i-1],c=P[i],d=P[min(n-1,i+1)],h=c[0]-b[0],t=(z-b[0])/h;
  const slope=(p,q,r)=>{const l=(q[k]-p[k])/max(1e-6,q[0]-p[0]),m=(r[k]-q[k])/max(1e-6,r[0]-q[0]);return p===q?m:q===r?l:l*m<=0?0:2*l*m/(l+m)};
  const u=slope(a,b,c)*h,v=slope(b,c,d)*h,s=t*t,q=s*t;return b[k]*(2*q-3*s+1)+u*(q-2*s+t)+c[k]*(3*s-2*q)+v*(q-s);
}
// Half width and deck height along the board, through the stations of the
// classic model. z runs from the nose to the tail.
export const outline=z=>[max(.004,spline(boardProfile,z,1)),spline(boardProfile,z,2)];
const thickness=z=>.066*(1-.52*smooth(.55,1.22,abs(z)));
const domed=.42,boxy=.62;
export function deckHeight(x,z){
  const [w,y]=outline(z),t=thickness(z),c=pow(min(1,abs(x)/w),1/boxy);
  return y-.002-t*.47+t*.47*pow(max(0,1-c*c),domed*.5);
}
// Rounded rails: full above the apex and flat below it.
export function board({nz=72,nu=40,fins=true,pad=true}={}){
  const pos=[],open=[],seam=[],part=[],side=[],idx=[];
  const put=(p,kind,o=1,s=0,top=1)=>{pos.push(...p);open.push(o);seam.push(s);part.push(kind);side.push(top)};
  const ring=[];
  // Closer stations where the outline and rocker curve most.
  for(let j=0;j<=nz;j++){const u=2*j/nz-1;ring[j]=1.225*(u*.62+.38*sin(u*PI/2))}
  for(let j=0;j<=nz;j++){
    const z=ring[j],[w,y]=outline(z),t=thickness(z),mid=y-.002-t*.47;
    for(let i=0;i<nu;i++){
      const a=i/nu*2*PI,c=cos(a),s=sin(a);
      const x=w*sign(c)*pow(abs(c),boxy),q=s>0?mid+t*.47*pow(s,domed):mid-t*.53*pow(-s,.60)+(.0035*max(0,1-(x/w)**2*3)*smooth(-.9,-.2,z));
      put([x,q,z],3,1,min(1,(w-abs(x))/.06),+(s>-.02));
      if(j<nz){const n=(i+1)%nu,o=j*nu;idx.push(o+i,o+n,o+nu+i,o+n,o+nu+n,o+nu+i)}
    }
  }
  if(fins){
    // Two toed-in side fins and one behind them, foiled and raked.
    const fin=(x0,z0,chord,tall,rake,lean,toe)=>{
      const y0=outline(z0)[1]-.002-thickness(z0)*.92,rows=7,m=12,o=pos.length/3;
      for(let j=0;j<=rows;j++){
        const h=j/rows,c=chord*(1-h*.35-.60*h*h*h)*(j===rows?.55:1),lead=z0-chord*.5+rake*pow(h,1.35),fat=.0052*(1-.75*h);
        for(let i=0;i<m;i++){
          const a=i/m*2*PI,q=.5-.5*cos(a),foil=fat*sin(a)*(1.35-q);
          const dz=lead+q*c-z0,x=x0+lean*h*tall+foil+toe*dz;
          put([x,y0+.006-h*tall,z0+dz],4,1,h);
          if(j<rows){const n=(i+1)%m,b=o+j*m;idx.push(b+i,b+n,b+m+i,b+n,b+m+n,b+m+i)}
        }
      }
      for(let i=1;i<m-1;i++)idx.push(o+rows*m,o+rows*m+i,o+rows*m+i+1);
    };
    fin(.152,.80,.112,.115,.058,.10,-.05);fin(-.152,.80,.112,.115,.058,-.10,.05);fin(0,1.02,.108,.118,.062,0,0);
  }
  if(pad){
    // Grippy foam under the back foot, with a kick at the tail.
    const o=pos.length/3,a0=.335,a1=1.02,nx=14,nl=22;
    for(let j=0;j<=nl;j++)for(let i=0;i<=nx;i++){
      const v=j/nl,u=2*i/nx-1,z=a0+(a1-a0)*v,w=outline(z)[0],arch=v<.1?.62+.38*sqrt(max(0,1-(1-v/.1)**2)):1;
      const x=u*(w-.020)*.93*arch,rim=min(1,min(1-abs(u),min(v,1-v)*2.4)*9);
      const kick=.024*smooth(.86,1.0,v)*(1-.35*u*u);
      put([x,deckHeight(x,z)+.0052*smooth(0,1,rim)+kick*rim-.001,z],5,.55+.45*rim,rim);
      if(j<nl&&i<nx){const q=o+j*(nx+1)+i;idx.push(q,q+nx+1,q+1,q+1,q+nx+1,q+nx+2)}
    }
  }
  const P=Float32Array.from(pos),I=Uint32Array.from(idx),N=new Float32Array(P.length);
  for(let t=0;t<I.length;t+=3){
    const [i,j,k]=[3*I[t],3*I[t+1],3*I[t+2]],a=[P[j]-P[i],P[j+1]-P[i+1],P[j+2]-P[i+2]],b=[P[k]-P[i],P[k+1]-P[i+1],P[k+2]-P[i+2]];
    const c=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
    for(const v of [i,j,k])for(let q=0;q<3;q++)N[v+q]+=c[q];
  }
  for(let v=0;v<N.length;v+=3){const l=hypot(N[v],N[v+1],N[v+2])||1;N[v]/=l;N[v+1]/=l;N[v+2]/=l}
  return {pos:P,nor:N,open:Float32Array.from(open),seam:Float32Array.from(seam),part:Float32Array.from(part),side:Float32Array.from(side),idx:I};
}
