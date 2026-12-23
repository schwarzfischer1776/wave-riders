// Wave Riders • player and traffic models. All units are metres, heading is -Z.
import * as THREE from './three.module.js';

const V = (x=0, y=0, z=0) => new THREE.Vector3(x,y,z);
const UP = V(0,1,0), PI = Math.PI;
// Full dry stroke in the board's local frame, shared by the posed
// rider, collision rig and waterline probes.
export const airStrokePose={back:.32,drop:.13,pitch:.23};
// Use ride time for both camera views so the movement also follows a
// slow-motion replay or a scrub back to the same instant.
export function squatPulse(t){
  return .69*Math.sin(46*t+.42*Math.sin(8*t))+.31*Math.sin(69*t);
}
const finish = new THREE.MeshLambertMaterial({vertexColors:true, flatShading:true, side:THREE.DoubleSide});
const white = 0xfff4d8, ink = 0x102338, graphite = 0x142a43, dark = 0x081421;
const paints = [
  [0xffae0a,0xff481b,0xbe6435,0x211c28,0x122844],
  [0xf73857,0xffdc27,0xd78c5d,0x482525,0x193451],
  [0x00c5a6,0xff7954,0x8e482d,0x18152b,0x352149],
  [0xfdf2da,0xfa355e,0xb4673d,0x251e25,0x203b69],
  [0x7652f1,0x55ffdb,0xd99560,0xa44824,0x152440],
  [0x05355f,0xffaf00,0x9f4e2f,0x151425,0xe83724],
  [0x8cdd34,0x4c3ad1,0x914630,0x28182a,0x15364f],
];
const color = n => new THREE.Color(n);
const tint = (n,k) => color(n).multiplyScalar(k).getHex();
const npcCache = new Map();
const group = (parent,name) => {
  const part = new THREE.Group();
  part.name=name; parent.add(part); return part;
};

// A builder batches the differently coloured surfaces of each articulated piece.
function batch() {
  const coords=[], rgb=[];
  const point= (p,c) => {coords.push(p[0],p[1],p[2]); rgb.push(c.r,c.g,c.b);};
  function tri(a,b,c,paint) {
    const col = color(paint); point(a,col); point(b,col); point(c,col);
  }
  function quad(a,b,c,d,paint) {tri(a,b,c,paint); tri(c,d,a,paint);}
  function geometry(geo,paint,p=[0,0,0],rot=[0,0,0]) {
    const col=color(paint), v=V(), r=new THREE.Euler(...rot);
    const pos=geo.attributes.position, ix=geo.index;
    for(let i=0, n=ix?ix.count:pos.count; i<n; i++) {
      v.fromBufferAttribute(pos,ix?ix.getX(i):i).applyEuler(r);
      coords.push(v.x+p[0],v.y+p[1],v.z+p[2]); rgb.push(col.r,col.g,col.b);
    }
    geo.dispose();
  }
  const ell = (p,s,c,r,d=0) => geometry(new THREE.IcosahedronGeometry(1,d).scale(...s),c,p,r);
  const box = (p,s,c,r) => geometry(new THREE.BoxGeometry(...s),c,p,r);
  const rod = (a,b,rad,c,n=7,end=rad) => {
    const va=V(...a),vb=V(...b),dir=vb.clone().sub(va);
    const geo = new THREE.CylinderGeometry(end,rad,dir.length(),n);
    geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP,dir.normalize()));
    geometry(geo,c,va.lerp(vb,.5).toArray());
  };
  // Each cross section gives height, width and depth radii, then optional X/Z offset.
  function loft(rows,paint,n=10) {
    let prev;
    for (let k=0;k<rows.length;k++) {
      const [y,wx,wz,x=0,z=0]=rows[k], ring=[];
      for(let i=0;i<n;i++) {
        const a = i*PI*2/n;
        ring.push([x+wx*Math.cos(a),y,z+wz*Math.sin(a)]);
      }
      const col = j => Array.isArray(paint)?paint[j]:paint;
      for(let i=0;i<n;i++) {
        const j=(i+1)%n;
        if(prev) quad(prev[i],ring[i],ring[j],prev[j],col(k-1));
        else tri([x,y,z],ring[i],ring[j],col(0));
        if(k===rows.length-1) tri([x,y,z],ring[j],ring[i],col(k-1));
      }
      prev=ring;
    }
  }
  function add(parent,name) {
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(coords,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g,finish); m.name=name; parent.add(m); return m;
  }
  return {tri,quad,box,ell,rod,loft,add};
}

function staticTraffic(rig,key) {
  rig.updateMatrixWorld(true);
  const p=[],rgb=[],v=V();
  rig.traverse(m=>{
    if(!m.isMesh) return;
    const a=m.geometry.attributes;
    for(let i=0;i<a.position.count;i++) {
      v.fromBufferAttribute(a.position,i).applyMatrix4(m.matrixWorld);
      p.push(v.x,v.y,v.z);
      rgb.push(a.color.getX(i),a.color.getY(i),a.color.getZ(i));
    }
    m.geometry.dispose();
  });
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
  g.computeVertexNormals();
  npcCache.set(key,g);
  return traffic(key);
}
function traffic(key) {
  const rig=new THREE.Group(), mesh=new THREE.Mesh(npcCache.get(key),finish);
  rig.name=key; rig.add(mesh);
  rig.userData.pose=(steer=0,crouch=0,air=0,time=0)=>{
    mesh.rotation.z=-steer*.10;
    mesh.rotation.x=air*.068;
    if(key.startsWith('Surfer')) mesh.scale.y=1-crouch*.10+.016*Math.sin(time*3);
  };
  return rig;
}

// Keep the visible traffic, swept collision shapes and falling rider
// on the same moving waterline with the same pitch, yaw and roll.
export function placeTraffic(item,{x,s,yaw=0},surface,t,d,sea=false){
  item.position.set(x,surface(x,s,t)+(sea?.12:.08),d-s);
  const pitch=Math.atan((surface(x,s+.75,t)-surface(x,s-.75,t))/1.5);
  const roll=Math.atan(surface(x+.5,s,t)-surface(x-.5,s,t))+yaw*.45;
  item.rotation.set(pitch,yaw,roll,'YXZ');
}

// Local z, half width and crown height. The water follows these same
// stations as the rail tapers and turns up at the nose.
export const boardProfile=[[-1.225,.006,.192],[-1.11,.10,.138],[-.90,.192,.094],[-.61,.263,.073],[-.25,.303,.066],[.08,.31,.066],[.36,.297,.068],[.66,.26,.074],[.83,.224,.081],[.89,.209,.085],[.945,.193,.089],[1.04,.164,.099],[1.14,.127,.112],[1.205,.076,.12],[1.225,.004,.123]];
function surfboard(rig,paint,minor) {
  const b=batch(), cream=0xffefc6, rails=tint(paint,.6);
  let last;
  boardProfile.forEach(([z,w,y],i)=>{
    const row=[[-1,-.027],[-.94,-.007],[-.86,0],[-.13,.011],[.13,.011],[.86,0],[.94,-.007],[1,-.027],[.93,-.059],[0,-.091],[-.93,-.059]].map(([u,h])=>[w*u,y+h,z]);
    if(last) for(let j=0;j<row.length;j++){
      const n=(j+1)%row.length;
      let c = j>6?rails:(j===1||j===5||j===3)?cream:paint;
      if(j>=1&&j<=5&&(i===9||i===11)) c=cream;
      b.quad(last[j],row[j],row[n],last[n],c);
    }
    last=row;
  });
  if(!minor) {
    for(const s of [-1,1]) {
      b.quad([.022*s,.085,.29],[.217*s,.075,.29],[.169*s,.09,.813],[.022*s,.094,.813],ink);
      for (let i=0;i<5;i++) {
        const z=.4+i*.076;
        b.rod([.04*s,.087+.016*(z-.3),z+.04],[s*(.19-i*.008),.081+.017*(z-.3),z],.0045,0x406078,4);
      }
      b.tri([.1*s,-.005,.63],[.11*s,-.18,.88],[.1*s,-.005,.875],ink);
    }
    b.tri([0,-.01,.77],[0,-.21,1.05],[0,-.01,1.05],ink);
    b.tri([-.082,.105,-.86],[.082,.105,-.86],[0,.126,-1.022],ink);
    b.tri([-.042,.104,-.839],[.042,.104,-.839],[0,.113,-.925],cream);
    b.rod([0,.11,1.057],[0,.126,1.057],.022,ink);
  }
  return b.add(rig,'Sunburst shortboard');
}

function headMesh(rig,skin,hair,minor) {
  const b=batch();
  b.loft([[-.109,.047,.059,0,-.041],[-.076,.084,.093,0,-.017],[-.015,.102,.107,0,-.007],[.061,.103,.109],[.115,.078,.073]],skin,minor?7:10);
  b.ell([0,.07,.009],[.123,.112,.145],hair,[.10,0,.03],minor?0:1);
  b.ell([0,.015,.066],[.11,.101,.082],hair,[-.3,0,.11]);
  if(!minor) {
    const lit=tint(hair,1.8);
    b.ell([0,-.029,-.111],[.019,.025,.026],skin);
    for(const s of [-1,1]) {
      b.ell([s*.102,-.017,.006],[.024,.034,.022],skin);
      b.ell([s*.098,.029,-.024],[.021,.048,.045],hair);
      b.ell([s*.04,-.006,-.104],[.018,.006,.005],ink);
      b.ell([s*.04,.009,-.104],[.024,.005,.006],hair,[0,0,s*.14]);
    }
    // Uneven, swept locks break the silhouette at the crown and nape.
    for(const [x,y,z,w,h,d,r,c] of [
      [-.056,.119,-.042,.084,.059,.127,-.38,lit],
      [.026,.136,.011,.078,.060,.16,-.27,hair],
      [.08,.096,.043,.063,.06,.133,-.13,lit],
      [-.083,.055,.038,.057,.063,.145,.12,hair],
      [.038,.028,.098,.077,.064,.089,.42,hair],
      [-.035,.035,.092,.084,.063,.102,.34,lit],
      [.072,-.013,.09,.046,.048,.064,.82,hair],
      [-.048,-.026,.084,.061,.048,.056,.78,hair]
    ]) b.ell([x,y,z],[w,h,d],c,[r,.15,-.15]);
  }
  return b.add(rig,'Windswept hair');
}

function shirtMesh(rig,shirt,skin,minor) {
  const b=batch(),under=tint(shirt,.70);
  b.loft([[-.015,.175,.125],[.022,.181,.126],[.089,.153,.102],[.213,.156,.105],[.34,.192,.127],[.411,.211,.12],[.456,.202,.106],[.494,.11,.088],[.505,.081,.075]],
    [under,shirt,shirt,shirt,shirt,shirt,shirt,ink],minor?8:12);
  b.rod([0,.472,0],[0,.592,-.012],.071,skin,8,.066);
  if(!minor) {
    // A cream rising sun cut by two curling waves on the back of the jersey.
    const mark=(x,y)=>[x,.335+y,.133-.23*Math.abs(x)-Math.max(0,.33-y-.335)*.17];
    for(let i=0;i<14;i++){
      const a=i/14*PI,an=(i+1)/14*PI;
      b.tri(mark(0,.003),mark(.089*Math.cos(a),.003+.089*Math.sin(a)),mark(.089*Math.cos(an),.003+.089*Math.sin(an)),white);
    }
    for (let line=0;line<2;line++){
      const sy=-.026-line*.036;
      const path=[[ -.107,0 ],[-.061,-.013],[-.02,-.003],[.022,.013],[.057,.017],[.099,.003]];
      for(let i=1;i<path.length;i++){
        const [x,y]=path[i-1],[u,v]=path[i];
        b.quad(mark(x,sy+y),mark(u,sy+v),mark(u,sy+v-.019),mark(x,sy+y-.019),white);
      }
    }
    for(const s of [-1,1]) b.rod([s*.083,.495,.026],[s*.193,.456,.023],.007,white,5);
  }
  return b.add(rig,'Sun and swell jersey');
}

function limb(rig,name,rows,paints,minor) {
  const b=batch(); b.loft(rows,paints,minor?6:9); return b.add(rig,name);
}

export function makeSurfer(variant=0,articulated=false,lostArms=0) {
  const minor=variant!==0, idx=Math.abs(Math.trunc(variant))%paints.length;
  const key='Surfer '+idx+(lostArms?' arms '+lostArms:'');
  if(minor&&!articulated&&npcCache.has(key)) return traffic(key);
  const [shirt,board,skin,hair,trunks]=paints[idx], rig=new THREE.Group();
  rig.name='Surfer';
  const deck=surfboard(rig,board,minor);
  let leashMesh;
  const torso=shirtMesh(rig,shirt,skin,minor), head=headMesh(rig,skin,hair,minor);
  const hips=limb(rig,'Board shorts',[[-.10,.195,.134],[-.019,.197,.144],[.043,.184,.128],[.055,.173,.124]],[trunks,trunks,ink],minor);
  const legs=[],arms=[];
  for(const s of [-1,1]){
    const thigh=limb(rig,'Shorts and thigh',[
      [-.04,.104,.111],[.167,.126,.118],[.54,.114,.11],[.59,.117,.11],[.637,.113,.11],[.66,.084,.086],[.84,.077,.078],[1.012,.063,.065]
    ],[trunks,trunks,white,trunks,tint(skin,.68),skin,skin],minor);
    const calf=limb(rig,'Shin',[
      [-.095,.046,.048],[-.015,.066,.066],[.177,.062,.068],[.35,.067,.067],[.76,.042,.043],[1.025,.035,.035]
    ],skin,minor);
    const foot=batch();
    foot.ell([0,-.038,-.051],[.057,.045,.134],skin,[.025,0,0],minor?0:1);
    foot.ell([0,-.012,0],[.048,.058,.062],skin);
    if(!minor) {
      foot.ell([0,-.048,-.14],[.056,.028,.063],skin);
      if(s===-1) foot.rod([0,.008,0],[0,.067,0],.05,ink,8,.048);
    }
    const footM=foot.add(rig,'Bare foot');
    footM.position.set(s*.034,.148,s>0?-.456:.495);
    footM.rotation.y=s>0?.94:1.55;
    legs.push({s,thigh,calf,foot:footM.position,footM,rest:footM.position.clone(),orientation:footM.quaternion.clone()});
    // Bake a capped shoulder into the static traffic mesh. The contact
    // rig always retains both arms so its bone indices stay stable.
    if(minor&&!articulated&&(lostArms&(s<0?1:2))){
      const cap=batch();
      cap.ell([s*.196,.422,0],[.054,.073,.073],0x9e1124);
      cap.add(torso,'Shoulder');
      continue;
    }
    const upper=limb(rig,'Sleeve and upper arm',[
      [-.223,.044,.047],[-.065,.09,.09],[.196,.094,.09],[.423,.082,.08],[.491,.082,.082],[.544,.079,.079],[.559,.064,.065],[.765,.062,.064],[1.035,.047,.052]
    ],[shirt,shirt,shirt,white,shirt,tint(skin,.62),skin,skin],minor);
    const fore=limb(rig,'Forearm',[
      [-.084,.035,.039],[.04,.049,.051],[.26,.056,.054],[.70,.037,.039],[1.022,.029,.03]
    ],skin,minor);
    const hand=batch();
    hand.ell([0,.05,0],[.047,.078,.026],skin,[0,0,0],minor?0:1);
    if(!minor) {
      for(let i=0;i<4;i++){
        const x=(i-1.5)*.021;
        hand.rod([x,.082,0],[x*1.35,.164-Math.abs(i-1)*.012,.013],.012,skin,5,.008);
      }
      hand.rod([s*.025,.026,0],[s*.072,.087,.01],.018,skin,5,.012);
      if(s===-1) hand.rod([0,-.04,0],[0,-.012,0],.036,ink,7);
    }
    arms.push({s,upper,fore,hand:hand.add(rig,'Hand')});
  }
  if(!minor||articulated){
    const leash=batch(),points=[[-.025,.189,.522],[-.125,.17,.62],[-.152,.129,.726],[-.15,.119,.82],[-.125,.115,.949],[-.067,.126,1.013],[0,.13,1.057]];
    for(let i=1;i<points.length;i++) leash.rod(points[i-1],points[i],.0065,ink,5);
    leashMesh=leash.add(rig,'Leash');
  }
  const dir=V(),goal=V(),joint=V(),bend=V(),base=V(),end=V();
  const target=new THREE.Quaternion(),angles=new THREE.Euler(),reach=V();
  function connect(part,start,finishPoint) {
    dir.subVectors(finishPoint,start);
    part.position.copy(start);
    part.scale.y=dir.length();
    part.quaternion.setFromUnitVectors(UP,dir.normalize());
  }
  // Place the knee on the circle where the two fixed-length leg bones meet.
  function pose(steer=0,crouch=0,air=0,time=0,bite=0,bank=0,airYaw=0,tremble=0,jumpFlex=0,airKick=0,vibration=0) {
    // Kick the deck down and tailward relative to the rider. The feet
    // and leash stay fixed to the rotating deck throughout the stroke.
    if(!minor&&(airKick||deck.position.z)){
      deck.position.set(0,-airStrokePose.drop*airKick,airStrokePose.back*airKick);
      deck.rotation.x=airStrokePose.pitch*airKick;
      leashMesh.position.copy(deck.position);leashMesh.quaternion.copy(deck.quaternion);
      for(const {foot,footM,rest,orientation} of legs){
        foot.copy(rest).applyQuaternion(deck.quaternion).add(deck.position);
        footM.quaternion.multiplyQuaternions(deck.quaternion,orientation);
      }
    }
    // The feet follow the board. The hips turn partway back toward the
    // flight path, and the shoulders and extended arms counter the spin.
    // Keep the remaining twist through the first instant of contact.
    const twist=minor?0:airYaw;
    // Drop the hips toward the tail as pressure builds. The deck supplies
    // much of the lean already, so keep the upper body balanced over the rail.
    const load=minor?0:Math.min(1,.38*Math.abs(steer)+.62*bite)*(1-air);
    // A hard turn or full throttle can already use the entire riding
    // tuck. The takeoff squat has its own travel below that stance.
    const flex=Math.min(1,crouch+.23*Math.abs(steer)+.41*load);
    const squat=minor?0:jumpFlex;
    const sway=.013*Math.sin(3.1*time), roll=.15*steer;
    hips.position.set(.088+.155*steer+.041*flex,.863-.245*flex+sway,.053+.055*flex);
    hips.position.x+=(.064*steer-hips.position.x)*load;
    hips.position.z+=.049*load;
    if(squat){
      // Sit back over the heels and centre the weight between the feet.
      hips.position.x+=(.15+.04*steer-hips.position.x)*squat;
      hips.position.y-=(.187+.68*sway)*squat;
      hips.position.z+=(.126-hips.position.z)*squat;
    }
    // Let the legs compress first. The shoulder girdle responds a
    // fraction later. Solve the knees below with both feet still fixed.
    const pulse=vibration&&vibration*squatPulse(time);
    const ripple=vibration&&vibration*squatPulse(time-.021);
    const armPulse=vibration&&vibration*squatPulse(time-.037);
    hips.position.y+=.014*pulse;
    hips.rotation.set(-.05,1.105-.098*steer+.31*twist,-.065*steer+.017*pulse,'YXZ');
    if(airKick&&!minor){
      hips.position.z+=.15*airKick;
      // Follow the rear ankle only as far as the leg's reach requires.
      for(const {s,foot} of legs){
        base.set(.101*s,-.041,0).applyQuaternion(hips.quaternion).add(hips.position);
        const span=.882**2-(base.x-foot.x)**2-(base.z-foot.z)**2;
        hips.position.y-=Math.max(0,base.y-foot.y-Math.sqrt(Math.max(.01,span)));
      }
    }
    torso.position.copy(hips.position);
    torso.rotation.set(-.284-.445*flex+.064*air-.20*squat,.631-.205*steer,.092-roll+.047*flex,'YXZ');
    if(load){
      target.setFromEuler(angles.set(-.40-.26*flex-.24*squat,.63-.38*steer,.34*bank-.04*steer,'ZXY'));
      torso.quaternion.slerp(target,load);
    }
    if(twist)torso.quaternion.premultiply(target.setFromAxisAngle(UP,1.16*twist));
    if(ripple){torso.rotateX(.019*ripple);torso.rotateZ(-.024*ripple)}
    head.position.set(0,.652,-.023).applyQuaternion(torso.quaternion).add(torso.position);
    head.rotation.set(-.106-.11*flex+.13*squat,.08-.435*steer,.075-.13*steer,'YXZ');
    if(load){
      target.setFromEuler(angles.set(-.09,.04-.61*steer,.8*bank,'ZXY'));
      head.quaternion.slerp(target,load);
    }
    if(twist)head.quaternion.premultiply(target.setFromAxisAngle(UP,.64*twist));
    for(const leg of legs) {
      const {s,foot}=leg;
      base.set(.101*s,-.041,0).applyQuaternion(hips.quaternion).add(hips.position);
      goal.subVectors(foot,base);
      const d=goal.length(); goal.normalize();
      // Open the back knee toward the tail when the toe rail drops.
      bend.set(-.84,0,s>0?-.63:-.043+.55*load*Math.max(0,-steer));
      bend.z+=(s>0?-.21:.29)*squat;
      // Rotate the bend plane around the hip-to-foot axis. Both feet
      // stay planted and the two fixed-length leg bones keep their reach.
      if(tremble)bend.applyAxisAngle(goal,tremble*s*(s*steer>0?.19:.115));
      if(twist)bend.applyAxisAngle(UP,.2*twist);
      bend.addScaledVector(goal,-bend.dot(goal)).normalize();
      joint.lerpVectors(base,foot,.5).addScaledVector(bend,Math.sqrt(Math.max(.004,.446**2-.25*d*d)));
      connect(leg.thigh,base,joint); connect(leg.calf,joint,foot);
    }
    const extension=load*Math.min(1,Math.abs(steer)*3);
    // As the shoulders twist across the board, float the elbows over
    // the bent knees rather than swinging through them.
    const balance=Math.min(1,.79*air+1.75*Math.abs(twist));
    for(const arm of arms) {
      const {s}=arm;
      base.set(.202*s,.422,0).applyQuaternion(torso.quaternion).add(torso.position);
      const lift=.75*air+.57*s*steer-.27*flex+.08*Math.sin(3.7*time+s);
      // Skim the inside hand past the rail and extend the opposite arm
      // for balance. Keep arm lengths constant through the rail change.
      const inside=s*steer>0;
      bend.set(s*.82,(s>0?-.48:-.225)+lift,-s*.59);
      if(extension)bend.lerp(inside?reach.set(s*.9,s>0?-.26:-.68,s>0?0:.26):reach.set(s*.85,-.35,-s*.62),extension);
      // Draw the elbows in for takeoff. The forward hand reaches past
      // the front knee while the trailing arm swings back for balance.
      if(squat){
        const rise=.18*s*steer+.82*balance;
        bend.lerp(s>0?reach.set(.74,-.58+rise,-.24):reach.set(-.72,-.39+rise,.70),squat);
      }
      bend.y+=.034*armPulse;
      if(twist)bend.applyAxisAngle(UP,1.09*twist);
      bend.setLength(.335);
      joint.copy(base).add(bend);
      end.set(s*.663-.18,(s>0?-.16:-.68)+lift*.78,-s*.79-.12);
      if(extension)end.lerp(inside?reach.set(s*.64,-.68,-s*.33-.18):reach.set(s*.72,-.50,-s*.55),extension);
      if(squat){
        const rise=.18*s*steer+.52*balance;
        end.lerp(s>0?reach.set(.08,-.42+rise,-1):reach.set(-.69,-.87+rise,.05),squat);
      }
      if(twist)end.applyAxisAngle(UP,.94*twist);
      end.setLength(.287).add(joint);
      connect(arm.upper,base,joint); connect(arm.fore,joint,end);
      arm.hand.position.copy(end);
      dir.y-=.16; arm.hand.quaternion.setFromUnitVectors(UP,dir.normalize());
      arm.hand.rotateY(s*.91);
    }
  }
  pose(minor?Math.sin(idx*7)*.4:0,minor?.22:0,0,0);
  // Lets the realistic look recognise the pieces of a wreck.
  rig.traverse(m=>{if(m.isMesh)m.geometry.userData.surfer=minor?idx||paints.length:0});
  if(minor&&!articulated) return staticTraffic(rig,key);
  rig.userData.pose=pose; return rig;
}

// Deep-V racing runabout with a recessed cockpit, swept glazing and two outboards.
export function makeBoat(variant=0) {
  const idx=Math.abs(Math.trunc(variant))%paints.length, minor=variant!==0,key='Boat '+idx;
  if(minor&&npcCache.has(key)) return traffic(key);
  const rig=new THREE.Group(), b=batch();
  const [,paint,skin]=paints[idx],accent=idx?paints[idx][0]:0xffb400;
  const steel=0x7895a2,aluminum=0xc4d8db,glass=0x17506b,shade=tint(paint,.6);
  rig.name='Sea racer';
  const profiles=[
    [-2.25,.019,.514,.345],[-2.00,.249,.492,.113],[-1.60,.513,.468,-.106],
    [-1.23,.665,.436,-.249],[-.81,.764,.402,-.302],[-.52,.796,.395,-.326],
    [-.25,.817,.40,-.33],[.22,.839,.416,-.324],[.69,.832,.435,-.299],
    [1.01,.808,.432,-.273],[1.34,.766,.421,-.264],[1.72,.69,.397,-.249]
  ];
  for(const s of [-1,1]) {
    let last;
    profiles.forEach(([z,w,y,keel],i)=>{
      const x=w*s, up=Math.min(.13,w*.25);
      const row=[[0,keel,z],[x*.87,keel+(y-keel)*.44,z],[x*.932,y-.217,z],[x*.977,y-.128,z],[x,y-.058,z],[x,y-.023,z],[x*.984,y+.011,z],[x*.88,y+.063,z],[x*.763,y+.076,z],[x*.73,y+up*.64,z],[0,y+up,z]];
      if (last){
        const cols=[dark,shade,paint,white,ink,white,paint,white,paint,paint];
        for(let j=0;j<row.length-1;j++){
          if(i>=6&&i<=9&&j===9) continue;
          b.quad(last[j],last[j+1],row[j+1],row[j],cols[j]);
        }
        if(i<6||i>=10){
          const place=(r,u,lift=.006)=>[r[9][0]*u,r[10][1]+(r[9][1]-r[10][1])*u+lift,r[9][2]];
          for(const [l,h,c] of [[0,.105,white],[.131,.217,accent]]) {
            b.quad(place(last,l),place(last,h),place(row,h),place(row,l),c);
          }
        }
        if(i>=6&&i<=9) b.quad(last[9],row[9],[row[9][0],.173,z],[last[9][0],.173,last[9][2]],ink);
        if(i>2) {
          const deco=r=>[r[2][0]+s*.005,r[2][1]+.01,r[2][2]];
          b.rod(deco(last),deco(row),.009,accent,4);
        }
      }
      if(i===profiles.length-1||!i) for(let j=0;j<row.length-1;j++)
        b.tri(row[j],row[j+1],[0,.223,z],j<2?ink:j<5?paint:white);
      last=row;
    });
    const pane=[[0,.535,-.67],[s*.55,.494,-.46],[s*.572,.535,.378],[s*.484,.818,-.148],[0,.91,-.312]];
    b.quad(pane[0],pane[1],pane[3],pane[4],glass);
    b.tri(pane[1],pane[2],pane[3],0x246177);
    b.rod(pane[2],pane[3],.019,aluminum,6);
    b.rod(pane[3],pane[4],.021,ink,6);
    b.rod(pane[1],pane[3],.025,ink,6);
    b.rod(pane[0],pane[1],.022,graphite,6);
    b.rod([s*.47,.35,.97],[s*.47,.536,.986],.05,ink,5);
    b.box([s*.29,.466,.481],[.448,.135,.49],graphite);
    b.box([s*.29,.64,.706],[.463,.466,.135],ink,[.145,0,0]);
    b.box([s*.29,.794,.729],[.342,.175,.157],white,[.145,0,0]);
    b.box([s*.29,.78,.821],[.096,.163,.022],paint,[.145,0,0]);
    // Transom, outboard housings and cowling stripe.
    const x=s*.321;
    b.box([x,.212,1.77],[.258,.307,.294],steel);
    b.box([x,.034,1.995],[.183,.591,.194],graphite);
    b.loft([[.18,.134,.163,x,1.999],[.281,.199,.221,x,1.996],[.493,.214,.227,x,1.974],[.53,.215,.228,x,1.974],[.653,.188,.207,x,1.959],[.707,.144,.143,x,1.94]],
      [dark,ink,paint,graphite,0x243e54],8);
    b.box([x,.388,2.214],[.208,.062,.015],white);
    if (!minor) {
      for(let j=0;j<3;j++) b.box([x,.568+.026*j,2.173-j*.004],[.135,.011,.029],dark);
      b.box([x,-.068,2.03],[.331,.035,.267],dark);
      b.rod([x,-.202,1.889],[x,-.202,2.25],.075,steel,8,.052);
      for(let j=0;j<3;j++){
        const angle=j*PI*2/3;
        b.ell([x+.081*Math.cos(angle),-.202+.081*Math.sin(angle),2.182],[.108,.049,.026],aluminum,[.48,0,angle+.33]);
      }
      for(const z of [-1.14,1.1]){
        const xx=(z<0?.598:.747)*s, yy=z<0?.544:.55;
        b.rod([xx,yy-.045,z],[xx,yy,z],.021,steel);
        b.rod([xx,yy,z-.063],[xx,yy,z+.063],.013,aluminum);
      }
      const topRail=[[s*.698,.506,.248],[s*.715,.62,.365],[s*.695,.645,.92],[s*.646,.526,1.254]];
      for(let j=1;j<topRail.length;j++) b.rod(topRail[j-1],topRail[j],.014,aluminum,6);
      b.box([s*.595,.366,1.718],[.119,.043,.027],s>0?0x00b892:0xff2a1b);
    }
  }
  b.box([0,.199,.227],[1.205,.068,1.65],ink);
  b.box([0,.464,-.372],[1.078,.293,.218],graphite,[.14,0,0]);
  b.box([0,.366,1.01],[1.137,.283,.063],graphite);
  b.box([0,.419,.43],[.099,.25,1.071],steel);
  b.rod([0,.558,.073],[0,.694,-.044],.019,ink);
  b.ell([0,.701,-.04],[.032,.034,.033],paint);
  b.rod([.284,.609,-.279],[.284,.696,-.103],.042,steel,6);
  if(!minor) {
    for(let i=0;i<10;i++){
      const point=j=>[.284+.132*Math.cos(j*.2*PI),.684+.099*Math.sin(j*.2*PI),-.113-.055*Math.sin(j*.2*PI)];
      b.rod(point(i),point(i+1),.012,ink,5);
    }
    for(let i=0;i<4;i++) for(const s of [-1,1])
      b.box([s*.344,.534-i*.003,1.21+.068*i],[.271,.025,.042],ink,[.05,0,0]);
    b.box([0,.554,-1.276],[.037,.023,.24],aluminum);
  }
  b.add(rig,'Offshore hull');
  const driver=group(rig,'Pilot'), d=batch();
  d.loft([[0,.155,.112],[.196,.181,.116],[.312,.206,.127],[.377,.119,.105]],[graphite,accent,accent],9);
  for (const s of [-1,1]) {
    d.rod([s*.134,.296,.092],[s*.109,.038,.085],.035,ink,5);
    d.rod([s*.174,.302,0],[s*.197,.143,-.123],.075,graphite,7,.055);
    d.rod([s*.197,.143,-.123],[s*.108,.161,-.389],.057,skin,7,.033);
    d.ell([s*.108,.161,-.395],[.052,.051,.056],ink);
  }
  d.rod([0,.354,0],[0,.411,0],.073,skin);
  d.loft([[.397,.103,.119,0,-.013],[.452,.129,.143],[.533,.139,.149],[.569,.132,.148],[.619,.099,.111],[.644,.051,.056]],
    [ink,white,paint,white,white],12);
  d.ell([0,.491,-.093],[.128,.074,.077],0x092634);
  d.add(driver,'Helmet and life jacket'); driver.position.set(.284,.553,.36);
  function pose(steer=0,crouch=0,air=0,time=0) {
    driver.rotation.set(-.102-.165*crouch-.12*air+.017*Math.sin(13*time),-.082*steer,-.172*steer);
  }
  pose();
  if (minor) return staticTraffic(rig,key);
  rig.userData.pose=pose; return rig;
}
