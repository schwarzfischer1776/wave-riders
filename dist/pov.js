// Camera-space props. The camera's field of view can change independently of the rig.
import * as T from './three.module.js';
import {sharedGLSL} from './water.js';
import {squatPulse} from './models.js';

const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),up=v(0,1,0);
const {PI,sin,cos,min,max,sqrt}=Math;
const ease=t=>{t=min(1,max(0,t));return t*t*(3-2*t)};
const centre=v(),vertical=v(),forward=v(),side=v();

// Use the displayed head, including the intact rig when gore is off.
// The fall group already carries the moving course origin. Sampling its
// transform here works equally well on the first frame after a rewind.
export function aimFallPOV(camera,r,head,initial){
  const face=head.getObjectByName('Windswept hair');
  face.updateWorldMatrix(true,false);
  const eye=camera.position.set(0,.009,-.104).applyMatrix4(face.matrixWorld);
  centre.setFromMatrixPosition(head.matrixWorld);
  const release=ease(r.crashAge/.26),settle=ease((r.crashAge-.36)/.88);
  const x=sin(r.heading),z=cos(r.heading);
  // Start exactly between the eyes. As the head rolls, stabilise the
  // small optical offset so it cannot orbit the skull at solver speed.
  eye.x+=(centre.x+.08*x-eye.x)*release;
  eye.y+=(centre.y+.06-eye.y)*release;
  eye.z+=(centre.z-.08*z-eye.z)*release;
  const level=r.surface(eye.x,r.d-eye.z,r.t);
  // Allow the initial plunge. Ease up to a low view across the water
  // once the head floats, with a soft transition across the waterline.
  const gap=level+.145-eye.y;
  eye.y+=min(.14,.5*(gap+sqrt(gap*gap+.0025)))*settle;
  const clearance=eye.y-level;
  // Project rotation onto the original course axes. Unlike Euler angles
  // from the tumbling head these stay continuous through a complete roll.
  side.set(z,0,x);
  forward.set(x,0,-z).applyQuaternion(head.quaternion);
  vertical.set(0,1,0).applyQuaternion(head.quaternion);
  const lean=Math.tanh((centre.x-r.x)*z+centre.z*x);
  const swing=release*(1-.83*settle);
  const start=1-release;
  const yaw=(initial?.y??-r.heading)*start-r.heading*release-.32*lean*release-.12*forward.dot(side)*swing;
  const pitch=(initial?.x??(.25*r.pitch-.098))*start+
    (.035-.22*ease(clearance/2))*release+.14*forward.y*swing;
  const roll=(initial?.z??(-.21*r.bank))*start-(.19*vertical.dot(side)+.10*lean)*swing;
  camera.rotation.set(pitch,yaw,roll,'YXZ');
  const motion=r.fall?.povMotion;
  if(motion&&r.options?.povTumble!==0)camera.quaternion.premultiply(motion.rotation);
  camera.fov=72+7*min(1,max(0,(r.speed-18)/31))+(camera.aspect<.8?10:0);
  camera.updateProjectionMatrix();camera.updateMatrixWorld();
  return clearance;
}

// Ride resets the board and standing pose in a single tick. Keep the
// last eye position relative to the moving water while the rider rises.
export function makePOVRecovery(){
  const eye=v(),rotation=new T.Quaternion();
  let time=null;
  return {
    reset(){time=null},
    remember(camera,r,clearance){
      time=r.t;rotation.copy(camera.quaternion);
      eye.set(camera.position.x-r.x,clearance,camera.position.z);
    },
    rise(camera,r,clearance){
      if(time===null)return clearance;
      const progress=ease((r.t-time)/.26);
      if(progress>=1||r.t<time){time=null;return clearance}
      const p=camera.position;
      p.x+=(r.x+eye.x-p.x)*(1-progress);
      p.z+=(eye.z-p.z)*(1-progress);
      const water=r.surface(p.x,r.d-p.z,r.t);
      p.y+=(water+eye.y-p.y)*(1-progress);
      camera.quaternion.slerp(rotation,1-progress);
      return p.y-water;
    }
  };
}

const ivory=0xfff4d8,orange=0xff481b,gold=0xffae0a,navy=0x152941,deep=0x071628,metal=0xaac6ce;
const paint=new T.MeshLambertMaterial({vertexColors:true,flatShading:true,side:T.DoubleSide,fog:false});
const pane=new T.MeshBasicMaterial({color:0x79ddef,transparent:true,opacity:.23,side:T.DoubleSide,depthWrite:false,fog:false});

function batch(){
  const xyz=[],rgb=[],point=v(),c=new T.Color();
  function write(p){xyz.push(p.x,p.y,p.z);rgb.push(c.r,c.g,c.b)}
  function geom(g,hex,center,rotation){
    const pos=g.attributes.position,ix=g.index;
    c.setHex(hex);
    for(let i=0,n=ix?ix.count:pos.count;i<n;i++){
      point.fromBufferAttribute(pos,ix?ix.getX(i):i);
      if(rotation)point.applyQuaternion(rotation);
      write(point.add(center));
    }
    g.dispose();
  }
  function quad(a,b,d,e,hex){
    c.setHex(hex);write(a);write(b);write(d);write(d);write(e);write(a);
  }
  function tube(a,b,r,hex,r2=r,sides=8){
    const vec=b.clone().sub(a);
    geom(new T.CylinderGeometry(r2,r,vec.length(),sides),hex,a.clone().lerp(b,.5),new T.Quaternion().setFromUnitVectors(up,vec.normalize()));
  }
  function shape(p,w,h,d,hex,yaw=0,detail=0){
    geom(new T.IcosahedronGeometry(1,detail).scale(w,h,d).rotateY(yaw),hex,p);
  }
  function mesh(parent,name,material=paint){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
    g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
    g.computeVertexNormals();
    const m=new T.Mesh(g,material);m.name=name;parent.add(m);return m;
  }
  return {quad,tube,shape,mesh};
}

function nose(parent){
  const b=batch();
  for(const s of [-1,1]){
    let prev;
    // The stringer and pinline follow the rocker of the board.
    for(const [w,y,z] of [[.008,-.874,-1.34],[.092,-.911,-1.25],[.166,-.94,-1.114],[.227,-.957,-.952],[.284,-.982,-.743],[.305,-1.012,-.39]]){
      const row=[[0,.006],[.13,.006],[.865,-.008],[.94,-.014],[1,-.027],[.96,-.065]].map(([u,dy])=>v(s*w*u,y+dy,z));
      if(prev)for(let i=0;i<5;i++)b.quad(prev[i],prev[i+1],row[i+1],row[i],[ivory,orange,ivory,orange,0xc92d10][i]);
      prev=row;
    }
  }
  b.quad(v(0,-.90,-1.257),v(-.073,-.929,-1.149),v(0,-.922,-1.169),v(.073,-.929,-1.149),navy);
  b.quad(v(0,-.917,-1.21),v(-.045,-.935,-1.129),v(0,-.933,-1.143),v(.045,-.935,-1.129),ivory);
  return b.mesh(parent,'Shortboard nose');
}

// The front leg folds toward the rider's chest. Like the shortboard
// and hands it is drawn in lens space so it stays below the sight line
// even on a narrow phone. Drive the bend from the live or recorded pose.
function frontKnee(parent){
  const b=batch(),skin=0xc36a3e;
  const knee=v(),hip=v(.092,-.11,.185),ankle=v(-.055,-.26,-.04);
  const along=t=>knee.clone().lerp(hip,t);
  b.tube(knee,ankle,.065,skin,.05);
  b.shape(knee,.074,.072,.077,skin,.38,1);
  b.tube(knee,along(.47),.069,skin,.081);
  b.tube(along(.42),along(.5),.09,navy,.093);
  b.tube(along(.5),along(.57),.093,ivory,.095);
  b.tube(along(.57),hip,.095,navy,.113);
  const mesh=b.mesh(parent,'Front knee');
  return (r,aspect,width,bend)=>{
    mesh.visible=bend>0;
    const shift=.035*r.steer+.057*(r.airYaw||0);
    const pulse=r.squatLoad?r.squatLoad*squatPulse(r.t):0;
    mesh.position.set((.177-shift)*aspect,-.682+.271*bend+.008*(r.tremble||0)+.006*pulse,-.545);
    mesh.rotation.z=-.42*r.bank;
    mesh.scale.set(width,.88+.12*width,1);
  };
}

function arm(parent,s){
  const skin=0xc36a3e,light=0xd67f4d;
  const a=batch(),h=batch();
  // Local +Y along forearm, from elbow toward the wrist.
  const stations=[[0,.073],[.36,.068],[.66,.047],[.89,.038],[1,.035]];
  for(let i=1;i<stations.length;i++){
    const [y0,r0]=stations[i-1],[y1,r1]=stations[i];
    a.tube(v(0,y0,0),v(0,y1,0),r0,skin,r1,10);
  }
  if(s<0){
    a.tube(v(0,.801,0),v(0,.894,0),.046,deep,.043,12);
    a.tube(v(0,.818,0),v(0,.837,0),.0466,gold,.0465);
  }
  const fore=a.mesh(parent,'Forearm');
  // Relaxed spread, visible first and second knuckles, opposing thumb.
  const pos=(u,l,y)=>v(s*(.718*u-.696*l),.045*l+y,-.696*u-.718*l);
  h.shape(pos(0,.044,0),.053,.032,.078,skin,.77*s,1);
  h.shape(pos(0,.088,.001),.06,.025,.048,light,.77*s,1);
  h.shape(pos(-.034,.047,-.004),.029,.025,.041,skin,.92*s);
  const fingers=[[-.039,.103,-.026],[-.012,.113,-.003],[.015,.097,.022],[.041,.074,.044]];
  for(let i=0;i<4;i++){
    const [u,length,gap]=fingers[i],r=.0137-.00075*i;
    const start=pos(u,.091,0), joint=pos(u+gap*.36,.1+length*.46,.003-i*.003);
    const mid=pos(u+gap*.73,.102+length*.77,-.008-i*.004);
    const tip=pos(u+gap,.102+length,-.012-i*.004);
    h.shape(start,r*1.22,r*1.28,r*1.28,light);
    h.tube(start,joint,r,light,r*.91,7);
    h.tube(joint,mid,r*.952,skin,r*.819,7);
    h.tube(mid,tip,r*.849,skin,r*.648,7);
    h.shape(tip,r*.69,r*.68,r*.66,skin);
  }
  const base=pos(-.032,.03,-.004),knuckle=pos(-.075,.064,-.018),tip=pos(-.101,.102,-.022);
  h.tube(base,knuckle,.024,skin,.017);h.tube(knuckle,tip,.017,light,.012);h.shape(tip,.012,.013,.012,light);
  const hand=h.mesh(parent,'Balancing hand');
  const dir=v(),elbow=v(),wrist=v();
  return (r,aspect,width,air,bend)=>{
    hand.visible=fore.visible=r.goreEnabled===false||!(r.lostArms&(s<0?1:2));
    if(!hand.visible)return;
    const turn=r.steer*s,t=r.t+.83*s,twist=max(-.68,min(.68,r.airYaw||0));
    const lift=.021*sin(4*t)-(.09+.082*r.bite)*turn+.11*air-.019*r.crouch;
    // As the shoulders turn against the board, one hand reaches toward
    // the landing and the other draws back toward the rider.
    const reach=.22*max(0,s*(r.airYaw||0)-.68);
    wrist.set((s*(.835-.033*turn+.019*cos(2*t)+reach)-.11*twist)*aspect*.75,(-.864+lift)*.75,-.75-.079*s*twist);
    elbow.set((s*1.154-.05*twist)*aspect*.516,(-1.156+lift)*.516,-.516-.04*s*twist);
    // Reach over the front knee and draw the watch hand back for balance.
    wrist.x+=(s>0?-.119:.046)*aspect*bend;
    wrist.y+=(s>0?.123:.047)*bend;
    wrist.z-=(s>0?.105:.012)*bend;
    elbow.x-=s*.084*aspect*bend;
    elbow.y+=.04*bend;
    if(r.squatLoad){
      elbow.y+=.007*r.squatLoad*squatPulse(r.t-.037);
      wrist.y+=.012*r.squatLoad*squatPulse(r.t-.049);
    }
    dir.subVectors(wrist,elbow);
    fore.position.copy(elbow);fore.scale.set(width,dir.length(),width);
    fore.quaternion.setFromUnitVectors(up,dir.normalize());
    hand.position.copy(wrist);hand.scale.setScalar(width);
    hand.rotation.set(.053*sin(4*t)-.046*turn,.09*sin(3*t)*s-.14*r.steer+.095+.46*twist,s*(.09+.13*turn+.075*sin(2*t)));
    hand.rotation.x-=.26*bend;
    hand.rotation.y+=s*.22*bend;
  };
}

function cockpit(parent){
  const b=batch(), glass=batch(), wheel=batch();
  // Coaming, tinted glass, deck and rails. Keep the centre of the horizon clear.
  for(const s of [-1,1]){
    const center=v(0,-1.23,-1.92),tip=v(s*.019,-1.231,-1.92);
    let last=[center,tip,tip,tip,tip];
    for(const [w,y,d] of [[.253,-1.242,1.81],[.526,-1.261,1.63],[.678,-1.273,1.36],[.750,-1.316,1.06]]){
      const row=[0,.09,.19,.91,1].map(u=>v(s*w*u,y-.065*u,d*-1));
      for(let j=0;j<4;j++) b.quad(last[j],last[j+1],row[j+1],row[j],[ivory,gold,orange,ivory][j]);
      b.tube(last[4],row[4],.011,navy);
      last=row;
    }
    b.tube(v(.384*s,-1.262,-1.695),v(.564*s,-1.292,-1.457),.013,metal);
    let prev;
    for(let j=0;j<=16;j++){
      const u=j/16,x=s*1.64*u;
      const d=1.123-.42*u*u, top=.702-.046*u+.051*u*u;
      const row=[v(x,-top*d,-d),v(x,-(.882-.055*u*u)*(d-.104),.104-d),v(x,-(.904-.058*u*u)*(d-.124),.124-d),v(x,-1.21*(d-.124),.124-d)];
      if(prev){
        glass.quad(prev[0],prev[1],row[1],row[0],ivory);
        b.tube(prev[0],row[0],.007,navy,.007,5);
        b.tube(prev[0].clone().add(v(0,.004,0)),row[0].clone().add(v(0,.004,0)),.0034,metal,.0034,5);
        b.quad(prev[1],prev[2],row[2],row[1],0x52667c);
        b.quad(prev[2],prev[3],row[3],row[2],deep);
        b.tube(prev[2],row[2],.006,orange,.006,5);
      }
      if(j===8)b.tube(row[0],row[1],.017,navy);
      prev=row;
    }
    // Recessed analogue gauges with ticks and needles, flanking the wheel.
    const hub=v(s*.328,-.839,-.856);
    const dpos=(a,r,z)=>hub.clone().add(v(cos(a)*r,sin(a)*r,z));
    for(const [rad,z,c] of [[.078,0,metal],[.072,.005,navy],[.064,.008,deep]])
      b.tube(hub,dpos(0,0,.005+z),rad,c,rad,24);
    for(let j=0;j<13;j++){
      const a=PI*(1.145-j*.108);
      b.tube(dpos(a,.045,.014),dpos(a,.058,.014),.0025,j>9?orange:ivory,.0025,4);
    }
    b.tube(dpos(0,0,.015),dpos(1.34+s*.51,.053,.015),.0045,orange,.0025);
    // Glove and sleeve are in the rotating wheel's local coordinates.
    const a=PI*.237,hand=v(s*.202*cos(a),.202*sin(a),.009);
    const wrist=hand.clone().add(v(s*.065,-.076,.046));
    const elbow=wrist.clone().add(v(s*.136,-.249,.106));
    wheel.tube(elbow,wrist,.067,navy,.043,9);
    wheel.tube(wrist,wrist.clone().lerp(hand,.26),.049,ivory,.047,9);
    wheel.tube(wrist.clone().lerp(hand,.25),wrist.clone().lerp(hand,.38),.048,orange,.049);
    wheel.shape(hand.clone().lerp(wrist,.42),.056,.063,.045,navy,s*.42,1);
    wheel.shape(hand.clone().lerp(wrist,.52).add(v(0,.01,.038)),.032,.021,.011,orange,s*.42,1);
    for(let j=0;j<4;j++){
      const angle=a+.20-j*.135;
      const ph=v(s*.211*cos(angle),.211*sin(angle),.011);
      wheel.shape(ph,.019,.019,.026,navy,s*.42,1);
      wheel.shape(ph.clone().add(v(0,.004,.025)),.013,.012,.012,j===0?orange:ivory);
    }
    wheel.tube(hand.clone().add(v(-s*.026,-.036,.01)),hand.clone().add(v(-s*.046,.003,.016)),.018,navy,.014);
    wheel.tube(v(),hand.clone().multiplyScalar(.92),.031,metal,.018);
  }
  for(let i=0;i<40;i++){
    const wp=j=>v(.202*cos(j*PI/20),.202*sin(j*PI/20),0);
    wheel.tube(wp(i),wp(i+1),.019,i===9||i===10?gold:deep,.019,8);
  }
  wheel.tube(v(0,0,-.026),v(0,0,.023),.068,navy,.052,12);
  wheel.tube(v(0,0,.023),v(0,0,.025),.029,orange,.027,12);
  const deck=b.mesh(parent,'Speedboat helm'),screen=glass.mesh(parent,'Windscreen',pane);
  const helm=wheel.mesh(parent,'Racing wheel and gloves');
  return (r,aspect,width,air)=>{
    const lean=.015*r.steer-.005*r.roll;
    deck.scale.x=screen.scale.x=max(.57,min(1.45,aspect*.67));
    deck.rotation.z=screen.rotation.z=lean;
    const y=.017*r.pitch-.008*r.crouch+.002*sin(18*r.t)-.008*air;
    deck.position.y=screen.position.y=y;
    helm.scale.setScalar(.97*width);
    helm.position.set(-r.steer*.013,-.774+.108*(1-width)+y*.59,-.727);
    helm.rotation.z=-.42*r.steer;
  };
}

// The camera-space props are small enough to fit a phone screen. Test
// them against the swell at their real physical positions on the rig,
// so the submerged rail and reaching hand disappear before the eyes dip.
function waterline(mesh,source,offset=v()){
  const curve={value:new T.Vector4()},shape={value:new T.Vector4()},clock={value:new T.Vector2()};
  const uBands={value:new Float32Array(32)};
  const material=mesh.material=paint.clone();
  material.transparent=true;mesh.renderOrder=4;
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{boneWorld:{value:source.matrixWorld},offset:{value:offset},
      curve,shape,uBands,swimTime:clock});
    shader.vertexShader=sharedGLSL.replace(/uBands\[28\]/g,'0.0')+`
      uniform mat4 boneWorld;
      uniform vec3 offset;
      uniform vec4 curve,shape;
      uniform vec2 swimTime;
      varying float wetDepth;
      `+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vec3 probe=(boneWorld*vec4(position+offset,1.)).xyz;
        float water=shore(probe.x/curve.x,(swimTime.x-probe.z)*curve.y,swimTime.y,shape.x,shape.y,curve.z,shape.z)*curve.z
          +shape.w*chop(probe.x,swimTime.x-probe.z,swimTime.y);
        wetDepth=water-probe.y;
      `);
    shader.fragmentShader='varying float wetDepth;uniform vec4 curve;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      float sub=smoothstep(-.012,.076,wetDepth);
      float below=smoothstep(-.06,.04,-curve.w);
      outgoingLight=mix(outgoingLight,outgoingLight*vec3(.17,.61,.8)+vec3(.0,.11,.14),sub);
      diffuseColor.a*=1.-(1.-.85*below)*smoothstep(.0,.13,wetDepth);
      if(diffuseColor.a<.02)discard;
      #include <opaque_fragment>
    `);
  };
  return (r,clearance)=>{
    const c=r.coast;
    curve.value.set(c.lateral,c.longitudinal,c.height,clearance);
    uBands.value=c.bands;
    shape.value.set(c.sharpness,c.frequency,c.rate,c.roughness);
    clock.value.set(r.d,r.t);
  };
}

export function makePOV(camera){
  const root=new T.Group(),surf=new T.Group(),boat=new T.Group();
  root.name='First-person controls';root.visible=false;
  root.add(surf,boat);camera.add(root);
  const board=nose(surf),tip=v(),knee=frontKnee(surf),left=arm(surf,-1),right=arm(surf,1),drive=cockpit(boat);
  let samples;
  return function update(r,firstPerson,glide=0,hero,clearance,opacity=1,review=null){
    root.visible=!!firstPerson&&!!r;
    if(!root.visible)return;
    // In a replay the rider can look around independently of the deck.
    // Undo that head turn for the hands and nose, including optical zoom.
    const fov=Math.tan(camera.fov*PI/360)/camera.zoom/(review?.zoom||1),aspect=camera.aspect;
    if(review)root.rotation.set(-review.angle.pitch,-review.angle.yaw,0,'XYZ');
    else root.quaternion.identity();
    const width=max(.52,min(1.08,sqrt(aspect/1.53))),air=min(1,r.air*.42);
    // Project the same way at different gameplay FOVs. The near plane stays
    // clear of the fingertips and the far tip remains in front of the water.
    root.scale.set(fov*.289,fov*.289,.289);
    boat.visible=!!r.offshore;surf.visible=!boat.visible;
    if(boat.visible)drive(r,aspect,width,air);
    else {
      if(hero&&!samples){
        samples=[waterline(board,hero.getObjectByName('Sunburst shortboard'),v(0,1.066,.115)),
          waterline(surf.getObjectByName('Front knee'),hero.children.filter(o=>o.name==='Shin')[1])];
        for(const [name,real] of [['Forearm','Forearm'],['Balancing hand','Hand']]){
          const pair=hero.children.filter(o=>o.name===real);
          surf.children.filter(o=>o.name===name).forEach((m,i)=>samples.push(waterline(m,pair[i])));
        }
      }
      if(samples){
        for(const sample of samples)sample(r,clearance);
        for(const m of surf.children)m.material.opacity=opacity;
      }
      board.scale.x=max(.46,min(1.14,width));
      // The board rises under the feet and tips forward with the descent.
      const float=glide*(.059+.067*Math.tanh(r.vy/7));
      const kick=r.airKick||0;
      const bend=.8*(r.jumpFlex||0)+.2*(r.poseCrouch??r.crouch);
      // Draw the nose back toward the viewer as the tail drops. The
      // nose-up rotation alone would hide the stroke in perspective.
      board.position.set((.081*r.steer+.011*sin(3.2*r.t)+.031*bend)*width,
        .026*r.pitch+.253*bend+float-.22*kick,.365*kick-.051*bend);
      // The camera follows momentum. Swing the nose toward the selected
      // landing edge and keep the motion legible on a narrow phone.
      const turn=(r.airYaw||0)*min(.88,.52+aspect*.49);
      const yaw=Math.abs(turn)<.45?turn:Math.sign(turn)*(.45+.53*Math.tanh((Math.abs(turn)-.45)/.53));
      board.rotation.set(.14*kick,-yaw,r.surfaceRoll*.19-.55*r.bank,'YXZ');
      // At a sideways landing the real tip can leave the camera frustum.
      // Frame the projected nose like a rider glancing down at the deck.
      if(turn){
        tip.set(0,-.874,-1.34).applyQuaternion(board.quaternion).add(board.position);
        const halfWidth=-tip.z*aspect,offset=Math.abs(tip.x)/halfWidth;
        const margin=min(.2,.08+.08*aspect);
        if(offset>.34)board.position.x+=Math.sign(tip.x)*halfWidth*(.34+margin*Math.tanh((offset-.34)/margin)-offset);
        board.position.y+=max(0,(.74+.13*kick)*tip.z-tip.y);
      }
      knee(r,aspect,width,bend);
      left(r,aspect,width,glide,bend);right(r,aspect,width,glide,bend);
      return board;
    }
  };
}
