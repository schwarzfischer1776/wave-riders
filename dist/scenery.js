import * as THREE from './three.module.js';

// S is distance along the run, so a fixed point on shore projects to z = travel - s.
const TAU = Math.PI * 2, sin = Math.sin, cos = Math.cos;
const cycle = 480, length = 96;
const mod = (a,b) => a - b * Math.floor(a/b);
const wrap = (a,b) => mod(a+b*.5,b)-b*.5;
const cap = v => Math.min(1,Math.max(0,v));
const between = (a,b,t) => a + (b-a)*t;
const plus = (p,x,y,z) => [p[0]+x,p[1]+y,p[2]+z];
const rgb = new Map();
function color(c) {
  if (!rgb.has(c)) rgb.set(c,new THREE.Color(c));
  return rgb.get(c);
}
function random(seed) {
  let s = seed >>> 0;
  return () => {
    s = (1664525*s + 1013904223) >>> 0;
    return s/4294967296;
  };
}

// A whole stretch of beach, foliage and architecture is a single draw.
class Batch {
  constructor() { this.p=[]; this.c=[]; }
  tri(a,b,c,col,k=1) {
    this.p.push(...a,...b,...c);
    const v=color(col),r=v.r*k,g=v.g*k,d=v.b*k;
    this.c.push(r,g,d,r,g,d,r,g,d);
  }
  quad(a,b,c,d,col,k=1,faceting=1) {
    this.tri(a,b,c,col,k);
    this.tri(a,c,d,col,k*faceting);
  }
  strip(bottom,top,col,k=1) {
    const n=bottom.length;
    for(let i=0;i<n;i++) {
      const j=(i+1)%n;
      this.quad(bottom[i],bottom[j],top[j],top[i],col,k*(.84+.16*cos(TAU*(i+.5)/n-1.42)));
    }
  }
  ring([x,y,z],rx,rz,n=8,angle=0) {
    return Array.from({length:n},(_,i)=>[x+rx*cos(i*TAU/n+angle),y,z+rz*sin(i*TAU/n+angle)]);
  }
  cap(r,p,col,k=1) {
    for(let i=0;i<r.length;i++) this.tri(r[i],r[(i+1)%r.length],p,col,k);
  }
  cone(p,r1,r2,h,col,n=8,roof=col) {
    const top=plus(p,0,h,0), a=this.ring(p,r1,r1,n), b=this.ring(top,r2,r2,n);
    this.strip(a,b,col);
    if(r2>0) this.cap(b,top,roof);
  }
  box([x,y,z],w,h,d,col,top=col) {
    const a=w/2,b=d/2;
    const r=[[x+a,y,z-b],[x+a,y,z+b],[x-a,y,z+b],[x-a,y,z-b]], t=r.map(p=>plus(p,0,h,0));
    for(let i=0;i<4;i++)this.quad(r[i],r[(i+1)%4],t[(i+1)%4],t[i],col,[.77,1,.6,.72][i]);
    this.quad(...t,top,1.08);
  }
  mesh(mat) {
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(this.p,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(this.c,3));
    geo.computeBoundingSphere();
    return new THREE.Mesh(geo,mat);
  }
}

// Raised sea stacks, quiet coves and the ridges above them have different profiles.
function peak(s,c,r,p=1.5) {
  return Math.pow(cap(1-Math.abs(wrap(s-c,cycle))/r),p);
}
function point(s) {
  return Math.max(peak(s,81,39,1.08),peak(s,205,51,1.18)*.9,peak(s,292,35,1.1)*.86,peak(s,398,41,1.22));
}
function shore(s) {
  const t=s*TAU/cycle;
  return -30.4+10.3*point(s)+1.08*sin(t*9+.7)+.63*sin(t*18)+.35*sin(t*36);
}
function coastSection(s) {
  const t=s*TAU/cycle, p=point(s), x=shore(s);
  const r=sin(t*17)*.78+.49*sin(t*31)+.35*sin(t*49);
  const m=5+23*peak(s,65,41,.75)+28*peak(s,100,39,1.22)+
    16*peak(s,115,13)+29*peak(s,193,52,.9)+14*peak(s,212,15,.9)+
    17*peak(s,270,36)+28*peak(s,291,43,.9)+14*peak(s,316,24)+
    27*peak(s,395,61,.95)+17*peak(s,382,24,1.05)+16*peak(s,442,41)+
    2.4*sin(t*6)+1.28*r;
  const h=cap(p*1.98), a=7.4*p+.58*r*h, ridge=(m-5)*.24;
  const v=(xx,y,offset=0)=>[x-xx,y,-s+offset];
  const b=1.08*sin(t*11)+.54*sin(t*23);
  return [
    v(-6,-8),v(-1.5,-1.25),v(.08,.02),v(.72,.19),v(1.85,.61),
    v(4.5-2.7*h,1.15+h*.52),v(7.5-5*h,1.52+a*.75),
    v(9.7-5*h+.46*r,2.1+a),v(12-4*h+.85*r,2.6+a+.2*r),
    v(14-4*h+b,3.8+a+ridge*.36+r*.56),
    v(15-2*h+b+r,4+a+ridge*.74+r*.55),
    v(19-2*h+2*b+r,5.1+a+ridge*1.05+r),
    v(22+2.8*b+2*r,m*.78+1.6+r),
    v(24+2.4*b+2.5*r,m+1.1),
    v(29+2*b+r,m*.86),v(40,4),
    v(55+4*b,15+6*sin(8*t)+4*sin(t*13)+r*2),
    v(76+3*r,28+7*sin(9*t)+9*sin(4*t)+r*3),v(100,-12)
  ];
}
function strand(g,start,rng) {
  let prev=coastSection(start);
  for(let i=1;i<=32;i++) {
    const s=start+i*3, next=coastSection(s), p=point(s-1.5);
    const shadow=.89+.09*sin(s*.39)+.06*sin(s*.18);
    const ledge=p>.3;
    const colors=[
      0x2d9d97,0x71d2b4,0xffefb8,0xffcf86,0xffdf98,
      ledge?0x947460:0xffe6a3,ledge?0x765957:0xe9c081,ledge?0x4e5652:0xbac25c,
      0x72a046,0x38825a,0x457b49,0x2c7362,0x5c9450,0x317569,0x277069,
      0x377b78,0x367778,0x396f7a
    ];
    for(let j=0;j<prev.length-1;j++) {
      let shade=1, col=colors[j];
      if(j>=8) {
        const rise=next[j+1][1]-prev[j+1][1];
        const striation=next[j+1][0]-prev[j+1][0];
        shade=shadow*(.90+.14*rng()+Math.max(-.25,Math.min(.3,.08*rise-.075*striation)));
        if(j>=10 && j<=12 && Math.abs(next[j+1][1]-next[j][1])>5.5) {
          col=rise<0?0x46635c:0x687359;
          if(striation>1.3) col=0x335855;
        }
      } else if(j>4) shade=.84+.18*rng();
      g.quad(prev[j],next[j],next[j+1],prev[j+1],col,shade,j<=4?1:.86+.24*rng());
    }
    prev=next;
  }
}
function mound(g,p,sx,sy,sz,col,top,rng,n=6) {
  const a=g.ring(p,sx,sz,n,.17), mid=plus(p,(rng()-.5)*sx*.4,sy*.67,0);
  const b=g.ring(mid,sx*.77,sz*.77,n,.41);
  for(let i=0;i<n;i++) {
    b[i][1]+=(rng()-.5)*.38*sy;
    const j=(i+1)%n;
    g.quad(a[i],a[j],b[j],b[i],col,.66+.37*rng(),.76+.38*rng());
  }
  const cap=plus(mid,-sx*.11,sy*.33,sz*.14);
  for(let i=0;i<n;i++)g.tri(b[i],b[(i+1)%n],cap,top,.74+.33*rng());
}
function palm(g,p,H,rng) {
  const lean=(rng()-.13)*H*.52, wind=(rng()-.5)*H*.45;
  let a=g.ring(p,.037*H,.037*H,5),c=p;
  for(let i=1;i<=6;i++) {
    const f=i/6,r=H*(.032-.017*f);
    c=plus(p,lean*(1-(1-f)**2),H*f,wind*f);
    const b=g.ring(c,r,r,5);
    g.strip(a,b,i%2?0x995632:0xab6841);
    a=b;
  }
  const angle0=rng()*TAU;
  for(let i=0;i<11;i++) {
    const angle=i*2.4+angle0,dx=cos(angle),dz=sin(angle), len=H*(.35+.19*rng());
    const y0=.52+(i%3)*.35, drop=.93+.47*rng();
    const col=[0x147049,0x36893b,0x76ad39,0x1e8252,0x9cbd3d][i%5];
    let A=c,B=c,D=c;
    for(let j=1;j<=4;j++) {
      const f=j/4,w=sin(f*Math.PI)*len*.118;
      const back=plus(c,len*f*dx,len*f*(y0-drop*f),len*f*dz);
      const side=plus(back,-dz*w,-w*.5,dx*w),other=plus(back,dz*w,-w*.6,-dx*w);
      if(j>1) {
        g.tri(A,B,back,col,.84);
        g.tri(D,A,back,col,1.05);
      }
      if(j<4) {
        g.tri(B,side,back,col,.76);
        g.tri(other,D,back,col,.96);
      }
      A=back; B=side; D=other;
    }
  }
}
function lookout(g,p) {
  const q=(x,y,z)=>plus(p,x,y,z);
  for(let i of [-1,1]) for(let j of [-1,1])g.box(q(1.02*i,-.78,1.26*j),.18,3,.18,0x773f31);
  g.box(q(0,2,0),3.7,.26,4.4,0xfff0cc);
  g.box(q(-.5,2.2,0),2.3,1.16,3.2,0xea5633);
  g.box(q(-.5,3.35,0),2.33,.89,3.22,0x25546a);
  for(let i of [-1,1])for(let j of [-1,1])g.box(q(-.5+1.11*i,3.3,1.56*j),.14,1.1,.14,0xffedc7);
  g.box(q(-.42,4.2,0),3.25,.25,4,0xff642a);
  g.box(q(1.62,2.36,0),.09,.73,.11,0xfef5e5);
  g.box(q(1.62,3.09,0),.09,.09,4,0xfef5e5);
  g.box(q(-.98,4.4,.88),.08,2.2,.08,0xfff7ce);
  g.tri(q(-.98,6.6,.88),q(-.98,5.74,.88),q(-.47,6.16,2.57),0xfd4732);
}
function lighthouse(g,p) {
  const stack=(y,r,r2,h,col)=>g.cone(plus(p,0,y,0),r,r2,h,col,12);
  stack(-1.2,2.56,2.05,2.3,0x8c6554);
  stack(1,1.77,1.51,2.14,0xf9eed5);
  stack(3.13,1.51,1.32,2.25,0xf05234);
  stack(5.36,1.32,1.04,2.44,0xfff9df);
  stack(7.77,1.2,1.73,.54,0x304353);
  stack(8.27,1.73,1.73,.21,0xfff4da);
  stack(8.46,.92,.92,1.61,0x245061);
  for(let i=0;i<8;i++) {
    const x=cos(i*TAU/8),z=sin(i*TAU/8);
    g.box(plus(p,x*.91,8.48,z*.91),.11,1.63,.11,0xfff4da);
    g.box(plus(p,x*1.58,8.48,z*1.58),.07,.62,.07,0x183f52);
  }
  const a=g.ring(plus(p,0,9.02,0),1.62,1.62,8);
  g.strip(a,a.map(v=>plus(v,0,.08,0)),0x2b494d);
  stack(10,1.24,1.24,.15,0xe64226);
  stack(10.13,1.25,.18,1.07,0xf25229);
  stack(11.18,.15,.06,.65,0x243b51);
}
function makeSection(start,mat) {
  const g=new Batch(),rng=random(start+531);
  strand(g,start,rng);
  for(let i=0;i<36;i++) {
    const s=start+96*rng(), h=point(s), x=shore(s);
    const size=1.1+rng()*2.2;
    mound(g,[x-9-rng()*3,1.55+h*7,-s],size,size*(.71+rng()*.49),size,
      0x2b6b46,[0x78a337,0x428e46,0x519442,0x3c9856][i%4],rng,5);
  }
  for(let i=0;i<17;i++) {
    const s=start+96*rng(), h=point(s),x=shore(s);
    const size=(.61+rng()*2.8)*(.44+.96*h);
    mound(g,[x+rng()*2.4-1.45,-1.22,-s],size,size*(1.14+rng()*.6),size*1.33,
      0x615153,h>.4?0x877466:0x9c7961,rng);
  }
  for(let i=0;i<4;i++) {
    const s0=start+7+i*23+4*rng();
    for(let j=0;j<3;j++) {
      const s=s0+rng()*8, h=point(s);
      if(h>.77)continue;
      const x=shore(s)-(h>.22?9.8:5.7)-rng()*3.6;
      palm(g,[x,.97+h*7.1,-s],4.6+rng()*4.45,rng);
    }
  }
  if(start===0 || start===288) {
    const s=start+81;
    const x=shore(s)-5.8;
    mound(g,[x,1,-s],4.7,8.7,7.1,0x675757,0x7d9d3e,rng,9);
    lighthouse(g,[x,9.15,-s]);
  }
  if(start!==288) {
    const s=[38,147,250,0,456][start/length];
    lookout(g,[shore(s)-5.75,1.22,-s]);
    for(let i=0;i<5;i++) {
      const t=s-i*3.4-5.3, p=[shore(t)-3.4-.7*rng(),.68,-t];
      g.cone(p,.046,.046,1.93,0xffe6b7,5);
      const brim=g.ring(plus(p,0,1.85,0),1.27,1.27,10);
      for(let j=0;j<10;j++) g.tri(brim[j],brim[(j+1)%10],plus(p,0,2.38,0),j%2?0xfffbdc:[0xff5d3c,0x1cb7af,0xff9820][i%3]);
    }
  }
  return g.mesh(mat);
}
function sailboat(mat,col) {
  const b=new Batch();
  b.strip(b.ring([0,-.52,0],.68,1.67,8),b.ring([0,.42,0],1.04,2.52,8),0xf9f1d9);
  b.cone([0,.31,0],.065,.047,6.42,0x354858,5);
  b.tri([0,.61,-2.14],[0,6.39,-.07],[-.29,.61,-.12],0xfdf6dc);
  b.tri([0,1.06,2.37],[0,6.72,.1],[-.4,1.06,.08],col);
  b.tri([0,1.44,2.17],[-.34,2.24,1.84],[-.34,1.44,.2],0xfff8d7);
  const mesh=b.mesh(mat);
  mesh.rotation.y=.83;
  return mesh;
}
function freighter(mat) {
  const b=new Batch(),rng=random(2323);
  const hull=(y,w,tip,stern)=>[
    [w,y,stern],[w,y,-15],[w*.73,y,-20],[0,y,tip],
    [-w*.73,y,-20],[-w,y,-15],[-w,y,stern]
  ];
  const bottom=hull(-4.4,4.7,-21,20),paint=hull(1.6,5.6,-24,21),rim=hull(5.42,5.7,-26,21.3);
  b.strip(bottom,paint,0xbc452d);
  b.strip(paint,rim,0x1b3447);
  b.cap(rim,[0,5.42,0],0x725b4f);
  b.strip(rim,hull(5.85,5.7,-26,21.3),0xfaf0da);
  const palette=[0xff8234,0x2ba6ac,0xe14229,0x326294,0xf6c84e,0x9b3635,0xa9d2c4];
  for(let i=0;i<5;i++) {
    for(let j=0;j<4;j++) {
      const n=1+Math.floor(rng()*3);
      for(let k=0;k<n;k++) {
        const col=palette[Math.floor(rng()*palette.length)];
        b.box([-3.77+j*2.52,5.46+k*1.93,-13.6+i*5.82],2.42,1.86,5.59,col);
      }
    }
  }
  b.box([0,5.7,14.18],8,5.87,6.77,0xeaece5);
  b.box([0,11.44,13.85],10.86,.59,6.5,0xfaf8ed);
  b.box([0,11.98,13.85],9.52,1.24,5.92,0x1d3f53);
  b.box([0,13.22,13.85],10.22,.42,6.58,0xfffcf1);
  b.box([0,7,18.3],3.22,6.1,2.86,0xe7472e);
  b.box([0,13.1,18.3],3.22,1.09,2.86,0x162838);
  b.box([0,13.61,14.3],.24,4.91,.24,0xf1eddd);
  b.box([0,16.3,14.3],4,.18,.17,0xf1eddd);
  b.box([0,5.5,-21.5],.18,5.5,.18,0xf9eee2);
  b.box([0,9.5,-21.5],3,.18,.18,0xf9eee2);
  for(let i of [-1,1]) {
    const bow=[0,.17,-27],edge=[i*6,.13,-13];
    b.tri(bow,edge,[i*8,.55,-14],0xc6f4f4);
    b.tri([i*5.66,.25,-13],[i*6.8,.12,21],[i*8,.55,-14],0xf2fbfd);
    for(let j=0;j<18;j++) {
      const s=rng()*11,w=1.84+rng()*1.34;
      const p=[i*(1.55+s*.44),1.01,-24+s];
      b.tri(p,plus(p,i*w,.1,w),plus(p,i*w*.45,rng()*2.1+.4,.92),0xd2f6ff);
    }
  }
  return b.mesh(mat);
}
function flock(mat) {
  const g=new Batch();
  // Slender, bent wings. Deform only their tips, keeping the gliding silhouette.
  const positions=[[-5,1.88,-3],[-1.85,1.15,0],[.5,.05,-2.2],[2.5,1.6,-5.7],[5,1.2,-4.9],[6.58,2,-8.44]];
  const spans=[];
  for(const p of positions) {
    for(const d of [-1,1]) {
      const start=g.p.length;
      const shoulder=plus(p,d*.51,.21,-.05);
      g.tri(p,plus(p,0,-.04,.5),shoulder,0x273b4c);
      g.tri(shoulder,plus(p,0,-.04,.5),plus(p,d*.55,.2,.2),0x293d4d);
      g.tri(shoulder,plus(p,d*.55,.2,.2),plus(p,d*1.03,.12,.27),0x1f3849);
      spans.push(start+25);
    }
    g.tri(plus(p,0,0,-.24),plus(p,-.13,-.09,.45),plus(p,.13,-.09,.45),0x223447);
  }
  const mesh=g.mesh(mat);
  const attrib=mesh.geometry.attributes.position;
  attrib.setUsage(THREE.DynamicDrawUsage);
  function fly(time,sea,surface) {
    for(let i=0;i<spans.length;i++) {
      const j=i>>1;
      attrib.array[spans[i]]=positions[j][1]+.16+.32*sin(time*4.8+j*1.67)*Math.pow(.5+.5*sin(time*1.14+j),2);
    }
    attrib.needsUpdate=true;
    mesh.position.set(-9.8+9*sin(time*.096), (sea?11.8:6.4)+1.55*sin(time*.39),-28.7-7.5*sin(time*.173));
    mesh.rotation.y=.35*cos(time*.175);
    mesh.rotation.z=.14*sin(time*.81);
    if(sea&&surface) {
      // Check each bird in the formation. A long sloping wall may reach
      // the outer wing of the flock before it passes under the centre.
      const cy=cos(mesh.rotation.y),sy=sin(mesh.rotation.y);
      const cr=cos(mesh.rotation.z),sr=sin(mesh.rotation.z);
      let floor=-Infinity;
      for(const [x,y,z] of positions) {
        const across=x*cr-y*sr;
        const water=surface(mesh.position.x+across*cy+z*sy,mesh.position.z+z*cy-across*sy);
        floor=Math.max(floor,water+5-(x*sr+y*cr));
      }
      // Ease into the climb over a four-metre band.
      const lift=floor-mesh.position.y;
      if(lift>-2)mesh.position.y+=lift>2?lift:(lift+2)*(lift+2)/8;
    }
  }
  return {mesh,fly};
}
export function makeScenery(scene) {
  const mat=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide,toneMapped:false});
  const coast=new THREE.Group(), offshoreGroup=new THREE.Group();
  scene.add(coast,offshoreGroup);
  const chunks=Array.from({length:cycle/length},(_,i)=>makeSection(i*length,mat));
  const sail=[sailboat(mat,0xf96738),sailboat(mat,0xffbc28),sailboat(mat,0xfff4ea)];
  coast.add(...chunks,...sail);
  const ship=freighter(mat),farShip=ship.clone();
  farShip.scale.setScalar(.81);
  offshoreGroup.add(ship,farShip);
  const gulls=flock(mat);
  scene.add(gulls.mesh);

  function update(distance,time,offshore=false,surface=null,edge=-15.3) {
    coast.visible=!offshore; offshoreGroup.visible=!!offshore;
    gulls.fly(time,offshore,surface);
    if(!offshore) {
      coast.position.x=edge+15.3;
      // A section wraps only once it and any overhanging foliage are behind the camera.
      const offset=mod(distance,cycle);
      for(let i=0;i<chunks.length;i++) {
        const start=i*length;
        const ahead=mod(start-offset+length+28,cycle)-length-28;
        chunks[i].position.z=start-ahead;
        chunks[i].visible=ahead<=270 && ahead>=-length-28;
      }
      for(let i=0;i<sail.length;i++) {
        const z=24-mod(24+[52,170,345][i]-offset,cycle);
        const x=-17.88+1.23*sin(.23*time+i*2.5);
        const boat=sail[i];
        boat.visible=z>-240 && z<14;
        if(!boat.visible)continue;
        boat.position.set(x,(surface?surface(x+coast.position.x,z):.14*sin(time*1.13+i))+.04,z);
        boat.rotation.z=.113*sin(time*1.4+i*3);
        boat.rotation.x=.066*cos(time*1.6+i);
      }
    } else {
      for(let i=0;i<2;i++) {
        const boat=i?farShip:ship, side=i?1:-1;
        const x=side*(45+9*sin(time*.088+i) + i*19);
        const z=-88-35*sin(time*.126+i)-i*57;
        const yaw=side*(.91+.2*sin(time*.164+i));
        const dx=sin(yaw)*15, dz=cos(yaw)*15;
        const fore=surface?surface(x-dx,z-dz):2.9*sin(time*1.13+i);
        const aft=surface?surface(x+dx,z+dz):3.1*cos(time*.94+i);
        const mid=surface?surface(x,z):2.1*sin(time*1.22+i);
        boat.position.set(x,mid*.44+(fore+aft)*.28-.37,z);
        const pitch=Math.max(-.42,Math.min(.42,Math.atan2(fore-aft,30)));
        // Measure slope across the ship's own beam. A heavy freighter
        // responds to the swell with less roll than a small speedboat.
        const halfBeam=5*boat.scale.x;
        const bx=cos(yaw)*halfBeam,bz=-sin(yaw)*halfBeam;
        const rise=surface?surface(x+bx,z+bz)-surface(x-bx,z-bz):0;
        const roll=.24*Math.tanh(2.1*Math.atan2(rise,2*halfBeam));
        boat.rotation.set(pitch+.037*sin(time*2.24+i),yaw,roll+.025*sin(time*1.52+i),'YXZ');
      }
    }
  }
  update(0,0,false);
  return {update};
}
