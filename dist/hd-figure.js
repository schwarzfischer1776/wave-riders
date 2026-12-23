// People for the realistic look, sculpted once from muscles, bones and
// cloth. x points to the right side of the body, y up and z to the back.
import * as T from './three.module.js';
import {Clay,unit,add,sub,dot,cross,clip,join} from './hd-sculpt.js';
const {hypot,min,max,abs,sqrt,sin,cos,PI}=Math;

// The body is modelled in an easy crouch with the arms out, close to the
// middle of the riding range, so no joint ever turns far from its shape.
// Bone lengths and pivots are those of the classic rig in models.js.
const at=(o,y,f)=>{
  y=unit(y);f=unit(add(f,y,-dot(f,y)));const s=cross(y,f);
  const p=(a,t,b)=>[0,1,2].map(i=>o[i]+s[i]*a+y[i]*t+f[i]*b);
  return Object.assign(p,{o,y,f,s,dir:(a,t,b)=>[0,1,2].map(i=>s[i]*a+y[i]*t+f[i]*b)});
};
export function bindPose(){
  const shoulder=[.202,.422,0],hip=[.101,-.041,0];
  const upper=unit([.86,-.46,-.20]),fore=unit([.72,-.28,-.64]),thigh=unit([.42,-.66,-.62]),shin=unit([.26,-.84,.48]);
  const elbow=add(shoulder,upper,.335),wrist=add(elbow,fore,.287),knee=add(hip,thigh,.446),ankle=add(knee,shin,.446);
  const crease=sub(fore,upper),bend=sub(thigh,shin);
  return {
    upper:at(shoulder,upper,crease),fore:at(elbow,fore,crease),hand:at(wrist,add(fore,[0,-.10,0]),[0,-1,0]),
    thigh:at(hip,thigh,bend),shin:at(knee,shin,bend),
    foot:at(ankle,[0,1,0],[.25,0,-.97]),head:[0,.652,-.023]
  };
}

function sculptBody(c,B,grip=false){
  // Trunk
  c.ball([0,-.012,.006],[.142,.098,.094],{tag:0});
  c.cone([0,.02,-.014],[0,.17,-.014],.114,.117,{wide:1.10,deep:.72,k:.06,tag:1});
  c.ball([0,.265,-.006],[.140,.175,.103],{k:.06,tag:2});
  c.ball([0,.378,.010],[.132,.090,.086],{k:.05,tag:2});
  c.cone([0,.440,.026],[0,.600,-.008],.062,.054,{k:.06,wide:1.05,tag:3});
  c.cone([0,.540,.034],[0,.400,.052],.036,.044,{k:.06,wide:1.5,tag:2});
  const n=c.n;
  c.ball([.076,-.062,.056],[.080,.086,.068],{k:.045,tag:0});
  c.ball([.110,.010,.012],[.046,.084,.070],{k:.05,tag:0});
  c.ball([.104,.080,-.006],[.032,.095,.064],{k:.05,tag:1});
  // Rectus and obliques, then chest, back and shoulder girdle
  c.cone([.032,-.045,-.062],[.036,.190,-.078],.032,.036,{k:.034,tag:1});
  c.ball([.070,.328,-.078],[.060,.092,.027],{up:[.95,.30,.14],k:.026,tag:2});
  c.ball([.100,.298,-.074],[.036,.048,.022],{up:[.95,.10,.2],k:.024,tag:2});
  c.cone([.030,.395,-.062],[.178,.412,-.024],.030,.036,{k:.04,tag:2});
  c.ball([.126,.300,.030],[.046,.112,.058],{up:[.22,.97,0],k:.045,tag:2});
  c.cone([.158,.362,.034],[.112,.175,.040],.036,.022,{k:.045,tag:2});
  c.ball([.098,.360,.066],[.054,.076,.030],{up:[-.34,.94,0],k:.028,tag:2});
  c.cone([.155,.436,.048],[.052,.400,.082],.018,.012,{k:.024,tag:2});
  c.cone([.024,.540,.020],[.165,.455,.018],.030,.027,{k:.045,tag:2});
  c.cone([.034,.400,.062],[.012,.215,.068],.028,.012,{k:.034,tag:2});
  c.cone([.034,-.020,.058],[.031,.250,.060],.032,.024,{k:.030,tag:1});
  c.cone([.016,.456,-.058],[.165,.466,-.012],.0085,.010,{k:.020,tag:2});
  c.cone([.050,.597,.008],[.014,.470,-.048],.0125,.009,{k:.018,tag:3});
  // Shoulder and arm
  const A=B.upper,m=(f,a,t,b,r,k,tag)=>c.ball(f(a,t,b),r,{up:f.y,back:f.f,k,tag});
  c.cone([.125,.425,.010],A.o,.056,.054,{k:.04,tag:5});
  m(A,.016,.055,0,[.050,.094,.054],.026,6);
  m(A,.004,.048,.028,[.034,.080,.034],.022,6);
  m(A,.004,.052,-.030,[.034,.082,.034],.022,6);
  c.cone(A(0,.06,0),A(0,.335,0),.043,.036,{k:.03,tag:6});
  m(A,-.002,.185,.022,[.034,.092,.031],.022,6);
  m(A,-.014,.160,-.026,[.032,.105,.031],.022,6);
  m(A,.014,.145,-.026,[.030,.082,.030],.020,6);
  m(A,.014,.260,.010,[.022,.065,.026],.022,6);
  m(A,0,.328,-.004,[.030,.034,.024],.026,6);
  m(A,0,.338,-.021,[.011,.018,.009],.020,7);
  const F=B.fore;
  c.cone(F(0,.010,0),F(0,.287,0),.0305,.0200,{back:F.f,deep:1.10,k:.03,tag:7});
  m(F,.013,.075,.010,[.029,.092,.032],.024,7);
  m(F,-.012,.085,0,[.031,.105,.035],.024,7);
  m(F,.008,.262,-.016,[.011,.018,.012],.014,8);
  // Leg
  const L=B.thigh;
  c.cone(L(0,0,0),L(0,.446,0),.076,.049,{k:.04,tag:10});
  m(L,.030,.225,.016,[.044,.180,.052],.030,10);
  m(L,.004,.205,.038,[.044,.180,.042],.026,10);
  m(L,-.028,.342,.020,[.034,.080,.036],.026,10);
  m(L,-.040,.095,-.006,[.046,.140,.058],.040,10);
  m(L,.018,.225,-.038,[.036,.175,.038],.024,10);
  m(L,-.020,.230,-.036,[.036,.175,.038],.024,10);
  m(L,.036,.045,.020,[.038,.105,.046],.040,10);
  const S=B.shin,cap=unit(add(L.f,S.f));
  m(S,0,.002,0,[.048,.056,.046],.030,11);
  c.ball(add(S.o,cap,.040),[.026,.032,.014],{up:unit(add(S.y,L.y)),back:cap,k:.018,tag:11});
  m(S,-.002,.060,.030,[.016,.022,.012],.02,11);
  c.cone(S(0,0,0),S(0,.446,0),.043,.031,{k:.03,tag:11});
  m(S,-.019,.130,-.034,[.033,.108,.035],.022,11);
  m(S,.019,.120,-.030,[.031,.096,.033],.022,11);
  m(S,0,.220,-.022,[.036,.120,.028],.024,11);
  m(S,.014,.150,.014,[.024,.140,.026],.022,11);
  c.cone(S(-.008,.05,.028),S(-.008,.40,.016),.011,.010,{k:.018,tag:11});
  c.cone(S(0,.30,-.022),S(0,.455,-.030),.013,.013,{k:.024,tag:11});
  sculptFoot(c,B.foot);sculptHand(c,B.hand,grip);
  c.mirror(n);
  return c;
}
function sculptFoot(c,A){
  // A(lateral, up, forward): the frame's y is up and its front is the toes.
  const g=(l,u,f)=>A(-l,u,f);
  c.ball(g(0,-.050,-.040),[.030,.031,.034],{up:A.y,back:A.f,k:.03,tag:12});
  c.ball(g(0,-.012,-.006),[.034,.042,.040],{up:A.y,back:A.f,k:.03,tag:12});
  c.ball(g(.030,-.010,-.006),[.012,.017,.013],{up:A.y,back:A.f,k:.016,tag:12});
  c.ball(g(-.031,-.004,.002),[.012,.017,.014],{up:A.y,back:A.f,k:.016,tag:12});
  c.cone(g(0,-.030,0),g(-.002,-.056,.095),.031,.023,{k:.03,tag:12});
  c.cone(g(-.004,-.006,.015),g(-.010,-.048,.105),.027,.017,{k:.02,tag:12});
  c.ball(g(-.022,-.062,.125),[.024,.019,.028],{up:A.y,back:A.f,k:.016,tag:12});
  c.ball(g(.022,-.066,.108),[.022,.015,.030],{up:A.y,back:A.f,k:.016,tag:12});
  c.cone(g(.014,-.062,-.030),g(.030,-.066,.100),.021,.015,{k:.016,tag:12});
  c.cone(g(-.026,-.066,.150),g(-.022,-.068,.188),.0135,.0115,{k:.010,tag:12});
  for(let i=0;i<4;i++){
    const l=-.002+i*.0125,f=.155-i*.0095-(i===3?.006:0);
    c.cone(g(l,-.064,f-.012),g(l+.001,-.070,f+.022-i*.002),.0095-i*.0006,.0082-i*.0006,{k:.006,tag:12});
  }
}
function sculptHand(c,H,grip=false){
  // H(thumb side, along, palm). grip closes it around a bar of 3 cm that
  // lies across the palm.
  const g=(t,y,n)=>H(t,y,n),k=.010;
  c.ball(g(0,-.004,0),[.027,.030,.0185],{up:H.y,back:H.f,k:.016,tag:9});
  const knuckle=[[.028,.092],[.008,.097],[-.012,.091],[-.030,.080]];
  knuckle.forEach(([t,y],i)=>c.cone(g(t*.45,.008,0),g(t,y,-.002),.0135,.0100-(i===3?.001:0),{k,tag:9}));
  c.ball(g(-.002,.052,.004),[.034,.040,.011],{up:H.y,back:H.f,k:.012,tag:9});
  c.cone(g(.014,.012,.007),g(.034,.046,.012),.0155,.0135,{k:.012,tag:9});
  c.ball(g(-.026,.034,.007),[.013,.030,.012],{up:H.y,back:H.f,k:.012,tag:9});
  const lengths=[[.042,.026,.019],[.046,.030,.020],[.042,.028,.020],[.033,.021,.018]],splay=[.16,.02,-.13,-.30],curl=[.20,.24,.30,.36];
  lengths.forEach((l,i)=>{
    let [t,y]=knuckle[i],n=-.002,a=0,p=g(t,y,n);
    const r=[.0090,.0092,.0087,.0076][i];
    l.forEach((d,j)=>{
      a+=grip?[.70,1.45,1.05][j]:curl[i]*[.55,.95,.7][j];t+=grip?0:sin(splay[i])*d;y+=(grip?1:cos(splay[i]))*cos(a)*d;n+=sin(a)*d;
      const q=g(t,y,n);c.cone(p,q,r*(1-j*.09),r*(.92-j*.11),{k:j?.003:.007,tag:9});p=q;
    });
  });
  if(grip){
    c.cone(g(.020,.016,.010),g(.040,.044,.026),.0135,.0115,{k:.010,tag:9});
    c.cone(g(.040,.044,.026),g(.036,.066,.046),.0112,.0098,{k:.004,tag:9});
    c.cone(g(.036,.066,.046),g(.018,.084,.050),.0098,.0078,{k:.003,tag:9});return;
  }
  c.cone(g(.020,.016,.008),g(.046,.050,.014),.0135,.0112,{k:.010,tag:9});
  c.cone(g(.046,.050,.014),g(.066,.080,.017),.0110,.0092,{k:.004,tag:9});
  c.cone(g(.066,.080,.017),g(.077,.105,.018),.0094,.0072,{k:.003,tag:9});
}
// Landmarks are relative to the middle of the head, level with the ears.
function sculptHead(c,H,{female=0}={}){
  const g=(x,y,z)=>[H[0]+x,H[1]+y,H[2]+z],t=4;
  c.ball(g(0,.030,.014),[.0755,.082,.091],{k:.03,tag:t});
  c.ball(g(0,.032,-.036),[.060,.050,.057],{k:.03,tag:t});
  c.ball(g(0,-.036,-.036),[.052,.074,.056],{k:.03,tag:t});
  c.ball(g(0,-.106,-.083),[.020,.0135,.015],{k:.022,tag:t});
  c.cone(g(0,.008,-.0925),g(0,-.040,-.1130),.0080,.0092,{wide:.80,k:.014,tag:t});
  c.ball(g(0,-.043,-.1155),[.0104,.0085,.0098],{k:.009,tag:t});
  c.ball(g(0,-.074,-.083),[.031,.024,.0175],{k:.020,tag:t});
  const n=c.n;
  c.cone(g(.050,-.064,.004),g(.015,-.102,-.076),.0155,.0145,{k:.030,tag:t});
  c.cone(g(.055,-.030,.010),g(.050,-.066,.003),.013,.015,{k:.028,tag:t});
  c.ball(g(.036,-.056,-.052),[.028,.034,.030],{k:.030,tag:t});
  // The chewing muscle, from the cheekbone to the corner of the jaw
  c.cone(g(.0535,-.030,-.030),g(.0490,-.070,-.006),.0125,.0125,{k:.028,tag:t});
  c.ball(g(.044,-.027,-.0655),[.022,.013,.016],{k:.022,tag:t});
  c.cone(g(.052,-.024,-.056),g(.070,-.014,-.006),.0060,.0065,{k:.022,tag:t});
  c.cone(g(.010,.014,-.0885),g(.046,.015,-.0720),.0100,.0088,{k:.020,tag:t});
  c.ball(g(.0325,-.004,-.1010),[.0190,.0110,.0140],{cut:1,k:.014,tag:t});
  c.ball(g(.0325,-.0045,-.0775),[.0160,.0125,.0150],{k:.007,tag:t});
  c.cone(g(.0195,.0050,-.0935),g(.0460,.0035,-.0835),.0012,.0012,{cut:1,k:.004,tag:t});
  c.ball(g(.0112,-.0465,-.1050),[.0074,.0068,.0098],{k:.006,tag:t});
  c.ball(g(.0058,-.0520,-.1090),[.0034,.0028,.0050],{cut:1,k:.003,tag:t});
  c.cone(g(0,-.0685,-.1015),g(.0225,-.0738,-.0905),.0054,.0024,{k:.005,tag:t});
  c.cone(g(0,-.0800,-.1000),g(.0195,-.0762,-.0905),.0060,.0028,{k:.005,tag:t});
  c.cone(g(0,-.0743,-.1080),g(.0215,-.0750,-.0975),.0012,.0008,{cut:1,k:.005,tag:t});
  // Ear: a tilted shell, its rim and the hollow inside
  const e=at(g(.0755,-.006,.018),unit([.16,.96,.22]),unit([.90,-.10,-.42]));
  c.ball(e(0,0,-.001),[.0165,.0290,.0055],{up:e.y,back:e.f,k:.008,tag:t});
  const rim=[[.0125,-.010],[.0155,.004],[.0135,.018],[.0050,.0270],[-.0060,.0250],[-.0120,.0150]];
  for(let i=1;i<rim.length;i++)c.cone(e(-rim[i-1][0],rim[i-1][1],.0035),e(-rim[i][0],rim[i][1],.0035),.0034,.0034,{k:.004,tag:t});
  c.ball(e(-.004,-.0250,.0015),[.0075,.0080,.0045],{up:e.y,back:e.f,k:.006,tag:t});
  c.ball(e(.0010,-.002,.0085),[.0085,.0140,.0070],{up:e.y,back:e.f,cut:1,k:.005,tag:t});
  c.ball(e(.0110,-.004,.0040),[.0040,.0060,.0050],{up:e.y,back:e.f,k:.005,tag:t});
  c.mirror(n);
  return c;
}
// Board shorts: loose legs that flare to a hem above the knee, with a few
// soft folds. Cut open at the waist and hems after meshing.
function sculptShorts(c,B){
  const L=B.thigh;
  c.ball([0,-.014,.008],[.158,.112,.112],{});
  c.cone([0,.01,-.004],[0,.12,-.010],.132,.130,{wide:1.24,deep:.86,k:.04});
  c.ball([0,-.105,-.022],[.055,.050,.062],{k:.05});
  const n=c.n;
  c.ball([.078,-.060,.056],[.088,.096,.080],{k:.05});
  c.cone(L(.004,-.01,0),L(.004,.42,.002),.097,.096,{k:.05});
  c.mirror(n);
  c.skin=(x,y,z,d)=>{
    x=abs(x)-L.o[0];y-=L.o[1];z-=L.o[2];
    const t=x*L.y[0]+y*L.y[1]+z*L.y[2],a=x*L.s[0]+y*L.s[1]+z*L.s[2],b=x*L.f[0]+y*L.f[1]+z*L.f[2],q=Math.atan2(a,b);
    return d+.0062*smooth(.06,.34,t)*cos(4*q+1.1+7*t)+.0042*smooth(-.03,.03,b)*(1-smooth(.12,.26,t))*sin(58*t+2.6*q)+.0026*smooth(.1,.3,t)*sin(9*q-17*t);
  };
  return c.bake();
}
const smooth=(a,b,x)=>{x=min(1,max(0,(x-a)/(b-a)));return x*x*(3-2*x)},mix=(a,b,t)=>a+(b-a)*t;

// Bones of the skinned body. The left side follows the right, 8 later.
export const bone={pelvis:0,waist:1,chest:2,neck:3,head:4,upper:5,elbow:6,fore:7,wrist:8,hand:9,thigh:10,shin:11,foot:12,board:21,count:22,left:8};
// Materials of the surfaces in one figure.
export const kind={skin:0,cloth:1,hair:2,board:3,fin:4,pad:5,rubber:6,flesh:7,vest:8,strap:9};

// Smooth weights from the position in the modelled pose. loose widens
// the reach of the limbs for cloth that hangs away from them.
function binder(B){
  const {upper:U,fore:F,hand:H,thigh:L,shin:S,foot:A}=B;
  const plane=(o,n)=>{n=unit(n);return (x,y,z)=>(x-o[0])*n[0]+(y-o[1])*n[1]+(z-o[2])*n[2]};
  const line=(o,d,l)=>(x,y,z)=>{x-=o[0];y-=o[1];z-=o[2];const t=max(0,min(l,x*d[0]+y*d[1]+z*d[2]));return hypot(x-d[0]*t,y-d[1]*t,z-d[2]*t)};
  const shoulder=plane(U.o,add(U.y,[1,0,0])),elbow=plane(F.o,add(U.y,F.y)),wrist=plane(H.o,add(F.y,H.y)),along=plane(U.o,U.y),down=plane(F.o,F.y);
  const hip=plane(L.o,add(L.y,[.3,-.5,0])),knee=plane(S.o,add(L.y,S.y)),ankle=plane(A.o,add(S.y,A.f,.7)),skull=plane([0,.585,-.012],[0,.75,-.66]);
  const armU=line(U.o,U.y,.335),armF=line(F.o,F.y,.45),legU=line(L.o,L.y,.446),legS=line(S.o,S.y,.48),sole=line(A(0,-.05,-.03),A.f,.21);
  const w=new Float32Array(bone.count);
  const limb=(x,y,z,o,loose)=>{
    let q=shoulder(x,y,z),a=0,l=0;
    if(q>-.05)a=smooth(-.05,.055,q)*(1-smooth(.085+loose,.16+loose,min(armU(x,y,z),armF(x,y,z))));
    // The flank under the armpit stays with the trunk when the arm goes.
    if(a>0&&x<.22)a*=1-.32*smooth(.405,.355,y)*smooth(.214,.188,x);
    if(a>0){
      const e=smooth(-.035,.035,elbow(x,y,z)),r=smooth(-.026,.026,wrist(x,y,z)),t=smooth(.03,.27,along(x,y,z)),k=smooth(.03,.26,down(x,y,z));
      w[5+o]=a*(1-e)*(1-t);w[6+o]=a*(1-e)*t;w[7+o]=a*e*(1-r)*(1-k);w[8+o]=a*e*(1-r)*k;w[9+o]=a*e*r;
    }
    q=hip(x,y,z);
    if(q>-.075)l=smooth(-.075,.085,q)*(1-smooth(.10+loose,.18+loose,min(legU(x,y,z),legS(x,y,z),sole(x,y,z))));
    if(l>0){
      const e=smooth(-.05,.05,knee(x,y,z)),r=smooth(-.03,.03,ankle(x,y,z));
      w[10+o]=l*(1-e);w[11+o]=l*e*(1-r);w[12+o]=l*e*r;
    }
    return a+l;
  };
  return (x,y,z,loose=0)=>{
    w.fill(0);
    const rest=max(0,1-limb(x,y,z,0,loose)-limb(-x,y,z,bone.left,loose));
    if(rest>0){
      const h=smooth(-.025,.03,skull(x,y,z)),n=smooth(.45,.54,y)*(1-h),c=smooth(.13,.29,y),p=1-smooth(-.01,.12,y);
      const t=1-h-n;w[4]=rest*h;w[3]=rest*n;w[2]=rest*t*c;w[0]=rest*t*p;w[1]=rest*t*(1-c)*(1-p);
    }
    return w;
  };
}

// Distance of the hairline from the crown, by direction around the head
// (0 at the face, pi at the nape): forehead, temple, sideburn, ear, nape.
const line=[[0,53],[.35,49],[.62,51],[.95,66],[1.22,92],[1.40,106],[1.56,99],[1.72,86],[1.95,90],[2.15,108],[2.5,120],[3.15,123]];
function hairline(a,back=0){
  let i=1;while(i<line.length-1&&line[i][0]<a)i++;
  const [p,u]=line[i-1],[q,v]=line[i];
  return (mix(u,v,smooth(p,q,a))+back*smooth(1.9,2.6,a))*PI/180;
}
// Where the scalp lies, sampled from the sculpted head.
function scalp(c,H){
  const C=[H[0],H[1]+.031,H[2]+.010],nu=20,nv=14,R=new Float32Array((nu+1)*(nv+1)),top=2.3;
  const dir=(a,t)=>[sin(t)*sin(a),cos(t),-sin(t)*cos(a)];
  for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++){
    const d=dir(i/nu*PI,j/nv*top);let r=.15;
    for(let k=0;k<9;k++)r-=c.at(C[0]+d[0]*r,C[1]+d[1]*r,C[2]+d[2]*r)*.92;
    R[i+j*(nu+1)]=r;
  }
  return (a,t,lift=0)=>{
    const u=min(nu-1e-4,abs(Math.atan2(sin(a),cos(a)))/PI*nu),v=min(nv-1e-4,t/top*nv),i=u|0,j=v|0,f=u-i,g=v-j,o=i+j*(nu+1),d=dir(a,t);
    const r=mix(mix(R[o],R[o+1],f),mix(R[o+nu+1],R[o+nu+2],f),g)+lift;
    return [C[0]+d[0]*r,C[1]+d[1]*r,C[2]+d[2]*r];
  };
}
function normals(pos,idx){
  const n=new Float32Array(pos.length);
  for(let t=0;t<idx.length;t+=3){
    const [i,j,k]=[3*idx[t],3*idx[t+1],3*idx[t+2]],a=[pos[j]-pos[i],pos[j+1]-pos[i+1],pos[j+2]-pos[i+2]],b=[pos[k]-pos[i],pos[k+1]-pos[i+1],pos[k+2]-pos[i+2]],c=cross(a,b);
    for(const v of [i,j,k])for(let q=0;q<3;q++)n[v+q]+=c[q];
  }
  for(let v=0;v<n.length;v+=3){const l=hypot(n[v],n[v+1],n[v+2])||1;n[v]/=l;n[v+1]/=l;n[v+2]/=l}
  return n;
}
const noise=(x,y)=>sin(x*3.1+1.7*sin(y*2.3+x))*.5+sin(y*4.7-x*1.9+2)*.3+sin(x*7.7+y*6.1)*.2;
// A closed cap of hair for the distance: clumps that follow the growth
// and thin out into the hairline. rise is its height, back its extra
// length at the nape and drop how far it hangs below it. Under real locks
// it is almost even, or its clumps would show between them.
function hairCap(where,{rise=.010,back=0,drop=0,nu=26,nv=11,curl=1,bumps=1}={}){
  const pos=[],open=[],seam=[],idx=[],row=nu;
  const down=drop?5:0;
  for(let j=0;j<=nv+down;j++)for(let i=0;i<nu;i++){
    const a=i/nu*2*PI-PI,edge=hairline(abs(a),back),u=min(1,j/nv),t=max(.001,edge*u);
    const clump=.72+bumps*(.42*noise(a*curl*3.2+u*1.4,u*curl*2.6+a)+.22*sin(a*11+u*5));
    const lift=rise*(.45+.55*sin(min(1,u*1.25)*PI*.75+.4))*clump*(1-u**7)+.0012;
    let p=where(a,t,lift);
    if(j>nv){
      // Long hair leaves the nape and falls behind the neck.
      const f=(j-nv)/down,w=smooth(1.35,2.1,abs(a));
      p=[p[0]*(1+.10*f*w),p[1]-drop*f*w*(1+.1*sin(a*9)),p[2]+(.030*sin(f*PI*.8)+.006*sin(a*7))*w];
    }
    pos.push(...p);open.push(.55+.45*min(1,clump));seam.push(j/(nv+down));
    if(j<nv+down){const n=(i+1)%nu,o=j*row;idx.push(o+i,o+row+i,o+n,o+n,o+row+i,o+row+n)}
  }
  const P=Float32Array.from(pos),I=Uint32Array.from(idx);
  return {pos:P,nor:normals(P,I),open:Float32Array.from(open),seam:Float32Array.from(seam),idx:I};
}
// Wet locks for close views: pointed ribbons that lie along the scalp
// and fan out from the crown. A fixed sequence keeps every start alike.
function hairLocks(where,{count=620,length=1,seed=7,sides=5,steps=4,back=0,rise=1,wide=1}={}){
  let s=seed;const R=()=>(s=(Math.imul(s,1664525)+1013904223)>>>0)/4294967296;
  const pos=[],nor=[],open=[],seam=[],idx=[],crown=.52,cx=.14;
  for(let i=0;i<count*1.05;i++){
    // Even points around the crown, which sits towards the back. A few more
    // fill the parting above the ears, where the growth turns.
    const more=i>=count,t0=more?.72+.55*R():Math.acos(1-1.62*(i+.5)/count),a0=more?(i&1?1:-1)*(1.0+.75*R()):i*2.39996+R()*.5;
    // The first locks start close to the crown and cover it.
    let d=i<26?unit([cx*.4+.10*sin(a0)*(i+4)/30,cos(crown),sin(crown)-.10*cos(a0)*(i+4)/30]):[sin(t0)*sin(a0),cos(t0),-sin(t0)*cos(a0)];
    let t=Math.acos(max(-1,min(1,d[1]))),a=Math.atan2(d[0],-d[2]);
    const edge=hairline(abs(a),back);
    if(t>edge*(.97+.05*R()))continue;
    const top=max(0,d[1]),near=t/edge,len=(.020+.015*R()+.016*top)*length*(1-.35*smooth(.7,1,near)*(abs(a)>1.1&&abs(a)<2?1:.3)),w=(.0036+.0028*R()+.0016*top)*wide;
    // Growth runs away from the crown, forward on top and down the sides.
    const away=[d[0]-cx*.4,d[1]-cos(crown),d[2]-sin(crown)];let f=unit(add(away,d,-dot(away,d)));
    f=unit([f[0]+.36*(R()-.5)+.22*top,f[1]-.8*(1-top),f[2]-.55*top+.35*(1-top)*smooth(-.4,.3,d[2])+.3*(R()-.5)]);
    const up=(.0030+.0068*top*R()+.0018*R())*rise,v0=pos.length/3,kink=(R()-.5)*.5;let p=where(a,t);
    for(let k=0;k<=steps;k++){
      const u=k/steps,n=d;f=unit(add(f,n,-dot(f,n)));const b=cross(n,f);
      const lift=up*(k?1-.62*u*u:.15),rad=w*(k?sqrt(1-u**3):.75)+.0002,thick=rad*.5,q=where(a,t,lift);
      for(let j=0;j<sides;j++){
        const z=j/sides*2*PI,c=cos(z),o=sin(z),m=unit(add(b.map(v=>v*c*.7),n,o));
        pos.push(q[0]+b[0]*c*rad+n[0]*o*thick,q[1]+b[1]*c*rad+n[1]*o*thick,q[2]+b[2]*c*rad+n[2]*o*thick);nor.push(...m);open.push(.5+.5*u);seam.push(u);
      }
      if(k<steps){
        // Walk along the scalp in the growth direction.
        const h=len/steps/.087;d=unit(add(add(d,f,h),b,h*kink));t=Math.acos(max(-1,min(1,d[1])));a=Math.atan2(d[0],-d[2]);
        for(let j=0;j<sides;j++){const m=(j+1)%sides,q=v0+k*sides;idx.push(q+j,q+sides+j,q+m,q+m,q+sides+j,q+sides+m)}
      }
    }
  }
  return {pos:Float32Array.from(pos),nor:Float32Array.from(nor),open:Float32Array.from(open),seam:Float32Array.from(seam),idx:Uint32Array.from(idx)};
}
const fill=(m,k,v)=>{m[k]=new Float32Array(m.pos.length/3).fill(v);return m};

// One surfer without the board. fine picks the close-up version.
export function buildFigure(fine=true){
  const B=bindPose(),c=new Clay(),{thigh:L,hand:H,foot:A}=B;
  sculptBody(c,B);sculptHead(c,B.head);c.bake();
  const [hb,hh,hw,hf]=fine?[.0098,.0042,.0036,.0046]:[.0155,.0082,.0068,.0082];
  const nq=unit([0,.9,-.44]),neck=(x,y,z)=>(y-.545)*nq[1]+z*nq[2];
  const reach=(x,y,z)=>{x=abs(x)-H.o[0];y-=H.o[1];z-=H.o[2];return hypot(x,y,z)<.30?x*H.y[0]+y*H.y[1]+z*H.y[2]-.004:-1},low=y=>A.o[1]+.030-y;
  // The shorts hide this part of the skin.
  const hem=(x,y,z)=>(abs(x)-L.o[0])*L.y[0]+(y-L.o[1])*L.y[1]+(z-L.o[2])*L.y[2];
  const covered=(x,y,z)=>y<.045&&hem(x,y,z)<.275&&y>-.42&&abs(x)<.30;
  const body=c.mesh([-.76,-.76,-.42],[.76,.66,.20],hb,{sides:1,keep:(x,y,z)=>neck(x,y,z)<hb*1.3&&reach(x,y,z)<hb*1.3&&low(y)<hb*1.3&&!covered(x,y,z)});
  const head=c.mesh([-.10,.50,-.16],[.10,.80,.12],hh,{sides:1,keep:(x,y,z)=>neck(x,y,z)>-hh*1.4});
  const hands=c.mesh([-.96,-.10,-.56],[.96,.26,-.16],hw,{sides:1,keep:(x,y,z)=>reach(x,y,z)>-hw*1.4});
  const feet=c.mesh([-.56,-.81,-.31],[.56,-.62,.06],hf,{sides:1,keep:(x,y,z)=>low(y)>-hf*1.4});
  const dress=m=>{
    fill(fill(m,'part',kind.skin),'seam',1);
    // Draw the skin in a little where cloth lies on it.
    for(let v=0;v<m.pos.length;v+=3){
      const [x,y,z]=[0,1,2].map(i=>m.pos[v+i]),t=hem(x,y,z),q=.006*max(smooth(.088,.070,y)*smooth(-.1,0,y),abs(x)<.32&&y<0&&y>-.42?smooth(.36,.32,t):0);
      for(let i=0;i<3;i++)m.pos[v+i]-=m.nor[v+i]*q;
    }
    return m;
  };
  const skin=dress(join(body,head,hands,feet));
  // The same body for a driver, whose hands close around a wheel.
  const driver=()=>{
    const g=new Clay();sculptBody(g,B,true);g.bake();
    return dress(join(body,head,feet,g.mesh([-.96,-.10,-.56],[.96,.26,-.16],hw,{sides:1,keep:(x,y,z)=>reach(x,y,z)>-hw*1.4})));
  };
  let shorts=sculptShorts(new Clay(),B).mesh([-.42,-.46,-.42],[.42,.14,.20],fine?.0105:.017,{sides:1});
  const cut=(x,y,z)=>max(y-.074-.10*max(0,z),hem(x,y,z)-.335);
  shorts=fill(clip(shorts,cut),'part',kind.cloth);
  shorts.seam=new Float32Array(shorts.pos.length/3).map((_,v)=>min(1,-cut(shorts.pos[3*v],shorts.pos[3*v+1],shorts.pos[3*v+2])/.08));
  return {B,skin,shorts,driver,where:scalp(c,B.head)};
}
// Buoyancy vest: the torso again, cut at the neck and armholes and puffed.
export function vest(skin,B){
  const U=B.upper,cut=(x,y,z)=>{
    const m=abs(x),arm=(m-U.o[0])*U.y[0]+(y-U.o[1])*U.y[1]+(z-U.o[2])*U.y[2];
    const neck=y>.42?.082-hypot(x*.95,z+.004):-1,front=z<0?min((y-.405)*.62-m,-z*3):-1;
    return max(.050-y,arm+.030,neck,front,y-.505-.9*max(0,z));
  };
  const m=clip(skin,cut);
  for(let v=0;v<m.pos.length;v+=3){
    const p=[0,1,2].map(i=>m.pos[v+i]),d=-cut(...p),q=.007+.020*sqrt(min(1,max(0,d)/.030));
    for(let i=0;i<3;i++)m.pos[v+i]+=m.nor[v+i]*q;
    m.seam[v/3]=min(1,max(0,d)/.05);
  }
  m.nor=normals(m.pos,m.idx);return fill(m,'part',kind.vest);
}
// The padded strap of a leash above the rear ankle, fitted to the leg.
export function cuff(skin,B,m=-1){
  const up=B.shin.y.map(v=>-v),e=at(add(B.foot.o,up,.062),up,B.shin.f),bins=28,fit=new Float32Array(bins),pos=[],seam=[],idx=[];
  for(let v=0;v<skin.pos.length;v+=3){
    const d=[skin.pos[v]*m-e.o[0],skin.pos[v+1]-e.o[1],skin.pos[v+2]-e.o[2]],h=dot(d,e.y);if(abs(h)>.032)continue;
    const x=dot(d,e.s),z=dot(d,e.f),r=hypot(x,z);if(r>.09)continue;
    const i=((Math.atan2(z,x)/(2*PI)*bins)%bins+bins)%bins|0;fit[i]=max(fit[i],r);
  }
  for(let i=0;i<bins;i++)if(!fit[i])fit[i]=max(fit[(i+1)%bins],fit[(i+bins-1)%bins],.034);
  // Radius over the skin along the height of the strap.
  const rows=[[-.0265,-.003],[-.0265,.0035],[-.022,.0066],[0,.0074],[.022,.0066],[.0265,.0035],[.0265,-.003]],n=rows.length;
  for(let j=0;j<n;j++)for(let i=0;i<bins;i++){
    const a=(i+.5)/bins*2*PI,r=(fit[(i+bins-1)%bins]+2*fit[i]+fit[(i+1)%bins])/4+rows[j][1],p=e(r*cos(a),rows[j][0],r*sin(a));
    pos.push(p[0]*m,p[1],p[2]);seam.push(j/(n-1));
    if(j<n-1){const k=(i+1)%bins,q=j*bins,w=[q+i,q+bins+i,q+k,q+k,q+bins+i,q+bins+k];if(m<0)w.reverse();idx.push(...w)}
  }
  const P=Float32Array.from(pos),I=Uint32Array.from(idx),c=pos.length/3;
  return {pos:P,nor:normals(P,I),open:new Float32Array(c).fill(.95),seam:Float32Array.from(seam),part:new Float32Array(c).fill(kind.strap),side:new Float32Array(c).fill(1),idx:I};
}
export function hair(where,style){return fill(style.locks?hairLocks(where,style):hairCap(where,style),'part',kind.hair)}

// Closed ends for limbs that come off. Both sides of a joint own one and
// it only shows while its two bones belong to different pieces.
export function stumps(B){
  const pos=[],seam=[],side=[],idx=[],{upper:U,fore:F,thigh:L,shin:S}=B,b=bone;
  // deep is how far the flesh reaches back under the skin, which tears
  // along a ragged line and leaves a gap.
  const cap=(a,z,o,y,rx,rz,f,deep=.034)=>{
    const e=at(o,y,f);
    for(const [own,other,s] of [[a,z,1],[z,a,-1]])for(const m of a<5&&z<5?[1]:[1,-1]){
      const v0=pos.length/3,rings=6,n=16,code=q=>q>4&&m<0?q+b.left:q;
      for(let j=0;j<=rings;j++)for(let i=0;i<n;i++){
        const t=i/n*2*PI,k=j>4?j-4:0,r=k?1.01-.05*k:j/4,h=k?(k>1?-deep:-.005)+.003*sin(5*t+k):.016*(1-r*r)*(1+.6*sin(3*t+j*2.1)*r)+.004*r*sin(7*t+j);
        const p=e(rx*r*cos(t),s*h,rz*r*sin(t));pos.push(p[0]*m,p[1],p[2]);seam.push(k?.86-.16*k:r);side.push(code(own)*32+code(other));
        if(j<rings){const k=(i+1)%n,q=v0+j*n,w=[q+i,q+n+i,q+k,q+k,q+n+i,q+n+k];if(s*m>0)w.reverse();idx.push(...w)}
      }
    }
  };
  cap(b.neck,b.head,[0,.585,-.012],[0,.75,-.66],.055,.068,[1,0,0]);
  cap(b.waist,b.pelvis,[0,.056,-.004],[0,-1,0],.146,.098,[0,0,-1]);
  cap(b.chest,b.upper,add(add(U.o,U.y,.004),[0,-1,0],.010),add(U.y,[1,0,0]),.068,.064,U.f);
  cap(b.elbow,b.fore,F.o,add(U.y,F.y),.036,.036,F.f);
  cap(b.pelvis,b.thigh,add(L.o,L.y,.01),add(L.y,[.3,-.5,0]),.086,.088,L.f,.075);
  cap(b.thigh,b.shin,S.o,add(L.y,S.y),.047,.047,L.f);
  const P=Float32Array.from(pos),I=Uint32Array.from(idx),n=pos.length/3;
  return {pos:P,nor:normals(P,I),open:new Float32Array(n).fill(.8),seam:Float32Array.from(seam),part:new Float32Array(n).fill(kind.flesh),side:Float32Array.from(side),idx:I};
}

// Bones and weights for a joined mesh, four per vertex.
export function bind(m,B){
  const n=m.pos.length/3,weigh=binder(B),I=new Uint8Array(4*n),W=new Uint8Array(4*n),top=[0,0,0,0],val=[0,0,0,0];
  for(let v=0;v<n;v++){
    const x=m.pos[3*v],y=m.pos[3*v+1],z=m.pos[3*v+2],p=m.part[v];
    if(p===kind.flesh){I[4*v]=m.side[v]/32|0;I[4*v+1]=m.side[v]%32;W[4*v]=255;m.side[v]=1;continue}
    const solid=p>=kind.board&&p<kind.flesh;
    if(solid||p===kind.hair&&y>.52){I[4*v]=solid?bone.board:bone.head;W[4*v]=255;continue}
    const w=weigh(x,y,z,p===kind.cloth?.05:0);
    val.fill(0);top.fill(0);
    for(let b=0;b<bone.count;b++){
      const q=w[b];if(q<=val[3])continue;
      let i=3;while(i&&q>val[i-1]){val[i]=val[i-1];top[i]=top[i-1];i--}
      val[i]=q;top[i]=b;
    }
    const s=val[0]+val[1]+val[2]+val[3];let left=255;
    for(let i=3;i>=0;i--){const q=i?Math.round(val[i]/s*255):left;left-=q;I[4*v+i]=top[i];W[4*v+i]=q}
  }
  return {bones:I,weights:W};
}

// Follow a classic rig. The named meshes give joint positions and bone
// directions. Rolls come from the bend of knees and elbows, the palms
// face the water, and the spine and neck share the turn between them.
const Q=()=>new T.Quaternion(),V=()=>new T.Vector3(),up=new T.Vector3(0,1,0);
const [va,vb,vc,vd,ve]=Array.from({length:5},V),qa=Q(),basis=new T.Matrix4();
function aim(out,y,f){
  ve.copy(f).addScaledVector(y,-f.dot(y));
  if(ve.lengthSq()<1e-6)ve.set(y.y,-y.x,0);
  ve.normalize();return out.setFromRotationMatrix(basis.makeBasis(vd.crossVectors(y,ve),y,ve));
}
let rest;
// Inverse orientation and origin of each limb in the modelled pose.
function restPose(){
  if(rest)return rest;
  const B=bindPose(),flip=(a,s)=>new T.Vector3(a[0]*s,a[1],a[2]);
  rest=[1,-1].map(s=>{
    const r={};
    for(const k of ['upper','fore','hand','thigh','shin','foot'])r[k]={o:flip(B[k].o,s),q:aim(Q(),flip(B[k].y,s),flip(B[k].f,s)).invert(),y:flip(B[k].y,s)};
    return r;
  });
  return rest;
}
// Names of the meshes that carry a joint, right side first.
export const limbs=['upper','fore','hand','thigh','shin','foot'];
const names={upper:'Sleeve and upper arm',fore:'Forearm',hand:'Hand',thigh:'Shorts and thigh',shin:'Shin',foot:'Bare foot'};
export function readRig(rig){
  const by=n=>rig.children.filter(c=>c.name===n),r={board:by('Sunburst shortboard')[0],chest:by('Sun and swell jersey')[0],head:by('Windswept hair')[0],pelvis:by('Board shorts')[0],side:[{},{}]};
  for(const k of limbs){const [l,q]=by(names[k]);r.side[0][k]=q;r.side[1][k]=l}
  return r;
}
const primary=[bone.board,bone.pelvis,bone.chest,bone.head],slot={upper:bone.elbow,fore:bone.fore,hand:bone.hand,thigh:bone.thigh,shin:bone.shin,foot:bone.foot};
const crease=[new T.Vector3(0,.45,-.89),new T.Vector3(0,-.35,-.94)];
const headRest=new T.Vector3(0,.652,-.023),hipRest=new T.Vector3(0,-.041,0),waistRest=new T.Vector3(0,.12,0),neckRest=new T.Vector3(0,.545,0);
export class Skeleton{
  constructor(){
    this.q=Array.from({length:bone.count},Q);this.p=Array.from({length:bone.count},V);
    this.data=new Float32Array(bone.count*8);this.piece=new Float32Array(bone.count);
  }
  // Transforms of the bones that a rig mesh drives directly.
  primary(r){
    const {q,p}=this,set=(b,m,o)=>{q[b].copy(m.quaternion);p[b].copy(m.position);if(o)p[b].sub(va.copy(o).applyQuaternion(q[b]))};
    if(r.board)set(bone.board,r.board);
    set(bone.pelvis,r.pelvis);set(bone.chest,r.chest);set(bone.head,r.head,headRest);
    restPose().forEach((R,i)=>{
      const S=r.side[i],o=i*bone.left,put=(k,f)=>{const b=slot[k]+o;va.copy(up).applyQuaternion(S[k].quaternion);aim(q[b],va,f).multiply(R[k].q);p[b].copy(S[k].position).sub(va.copy(R[k].o).applyQuaternion(q[b]))};
      // Knees always bend enough to define their plane. A nearly straight
      // elbow falls back to the way a relaxed arm would face.
      va.copy(up).applyQuaternion(S.thigh.quaternion);vb.copy(up).applyQuaternion(S.shin.quaternion);
      vc.subVectors(va,vb);put('thigh',vc);put('shin',vc);
      va.copy(up).applyQuaternion(S.foot.quaternion);vc.set(0,0,-1).applyQuaternion(S.foot.quaternion);
      q[slot.foot+o].copy(aim(qa,va,vc)).multiply(R.foot.q);p[slot.foot+o].copy(S.foot.position).sub(va.copy(R.foot.o).applyQuaternion(q[slot.foot+o]));
      va.copy(up).applyQuaternion(S.upper.quaternion);vb.copy(up).applyQuaternion(S.fore.quaternion);vb.sub(va);
      const w=smooth(.35,.8,vb.length());vc.copy(crease[i]).applyQuaternion(r.chest.quaternion).multiplyScalar(1-w).addScaledVector(vb.normalize(),w);
      put('upper',vc);put('fore',vc);
      vc.set(i?.35:-.35,-.1,-.2).applyQuaternion(r.chest.quaternion);vc.y-=1;put('hand',vc);
    });
    return this;
  }
  // Put one limb of the modelled pose at o, with its length along y and
  // its front near f. side is 0 for the right.
  put(key,side,o,y,f){
    const b=slot[key]+side*bone.left,R=restPose()[side][key];
    aim(this.q[b],va.copy(y).normalize(),f).multiply(R.q);
    this.p[b].copy(o).sub(va.copy(R.o).applyQuaternion(this.q[b]));return this;
  }
  // The bones between them, then dual quaternions for the shader.
  derive(){
    const {q,p,data,piece}=this,map=(out,b,v)=>out.copy(v).applyQuaternion(q[b]).add(p[b]),whole=piece[bone.pelvis]===piece[bone.chest];
    // The pelvis tips part of the way with the trunk, about the hips.
    if(whole){
      map(va,bone.pelvis,hipRest);
      q[bone.pelvis].slerp(q[bone.chest],.38);p[bone.pelvis].copy(va).sub(vb.copy(hipRest).applyQuaternion(q[bone.pelvis]));
    }
    const half=(b,x,y,v,joined)=>{
      if(!joined){q[b].copy(q[bone.chest]);p[b].copy(p[bone.chest]);return}
      q[b].slerpQuaternions(q[x],q[y],.5);p[b].copy(map(va,x,v)).add(map(vb,y,v)).multiplyScalar(.5).sub(vb.copy(v).applyQuaternion(q[b]));
    };
    half(bone.waist,bone.pelvis,bone.chest,waistRest,whole);half(bone.neck,bone.chest,bone.head,neckRest,piece[bone.head]===piece[bone.chest]);
    restPose().forEach((R,i)=>{
      const o=i*bone.left,E=bone.elbow+o,U=bone.upper+o,F=bone.fore+o,W=bone.wrist+o,H=bone.hand+o;
      // Near the shoulder the arm only swings, so the twist of the elbow
      // spreads over its length. The forearm turns with the hand.
      va.copy(R.upper.y).applyQuaternion(q[bone.chest]);vb.copy(R.upper.y).applyQuaternion(q[E]);
      if(piece[E]===piece[bone.chest])q[U].setFromUnitVectors(va,vb).multiply(q[bone.chest]).slerp(q[E],.30);else q[U].copy(q[E]);
      map(vc,E,R.upper.o);p[U].copy(vc).sub(va.copy(R.upper.o).applyQuaternion(q[U]));
      va.copy(R.fore.y).applyQuaternion(q[H]);vb.copy(R.fore.y).applyQuaternion(q[F]);
      q[W].setFromUnitVectors(va,vb).multiply(q[H]);
      if(q[W].dot(q[F])<0)q[W].set(-q[W].x,-q[W].y,-q[W].z,-q[W].w);
      q[W].slerp(q[F],.25);map(vc,F,R.hand.o);p[W].copy(vc).sub(va.copy(R.hand.o).applyQuaternion(q[W]));
    });
    for(let b=0;b<bone.count;b++){
      const {x,y,z,w}=q[b],t=p[b],i=8*b;
      data[i]=x;data[i+1]=y;data[i+2]=z;data[i+3]=w;
      data[i+4]=.5*(t.x*w+t.y*z-t.z*y);data[i+5]=.5*(t.y*w+t.z*x-t.x*z);data[i+6]=.5*(t.z*w+t.x*y-t.y*x);data[i+7]=-.5*(t.x*x+t.y*y+t.z*z);
    }
    return this;
  }
}
