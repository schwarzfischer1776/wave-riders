// The impact fan follows a fixed arc so a replay can seek either way.
// Each separated joint also leaves its own trail as the bodies move.
import * as T from './three.module.js';
import {sharedGLSL} from './water.js';
const {sin,cos,min,max,exp}=Math;
const V=()=>new T.Vector3(),sat=n=>min(1,max(0,n));
function smooth(n){n=sat(n);return n*n*(3-2*n)}
export function woundWet(depth,age){return smooth((depth+.66)/.59)*smooth((age-.035)/.17)}

export function makeImpact(scene){
  const root=new T.Group();
  root.name='High-G impact';root.visible=false;scene.add(root);
  // Two ends for each of the ten joints, including knees and elbows.
  const ends=Array.from({length:20},()=>({anchor:V()}));
  const pool=Array.from({length:168},()=>({p:V(),v:V(),life:0}));
  // Reserve space in the same instanced draw for the first contact.
  const fanSize=88,trailTiles=3,bursts=4,secondarySize=14,waterSize=36;
  const blooms=ends.length+2+trailTiles+1+bursts;
  const drops=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),
    new T.MeshLambertMaterial({flatShading:true,emissive:0x43000b}),
    pool.length+ends.length+fanSize+bursts*waterSize);
  drops.name='Impact droplets';drops.frustumCulled=false;
  drops.instanceMatrix.setUsage(T.DynamicDrawUsage);root.add(drops);
  const paint=[0xea0934,0xff142e,0xff4326,0xa5082a].map(c=>new T.Color(c));
  const pose=new T.Object3D(),axis=V(),up=V().set(0,1,0),tip=V();
  function draw(point,q,x,y,z,color){
    pose.position.copy(point);pose.quaternion.copy(q);
    pose.scale.set(x,y,z);pose.updateMatrix();
    drops.setMatrixAt(drops.count,pose.matrix);
    drops.setColorAt(drops.count++,paint[color]);
  }

  // The pool, the continuous wake and the smaller stains use the same
  // grid topology, so all of them fit in a single streaming draw.
  const cells=8,side=cells+1,stride=side*side;
  const pos=new Float32Array(stride*blooms*3),alpha=new Float32Array(stride*blooms);
  const g=new T.BufferGeometry(),indices=[];
  const coords=Array.from({length:side},(_,i)=>2*i/cells-1);
  const profile=coords.flatMap(v=>coords.map(u=>1-smooth((Math.hypot(u,v)-.08)/.92)));
  for(let i=0;i<blooms;i++)for(let j=0;j<cells;j++)for(let k=0;k<cells;k++){
    const a=i*stride+j*side+k;
    indices.push(a,a+1,a+side,a+1,a+side+1,a+side);
  }
  g.setIndex(indices);
  g.setAttribute('position',new T.BufferAttribute(pos,3).setUsage(T.DynamicDrawUsage));
  g.setAttribute('opacity',new T.BufferAttribute(alpha,1).setUsage(T.DynamicDrawUsage));
  const water={drift:{value:new T.Vector2()},displace:{value:false},
    clock:{value:0},travel:{value:0},uBands:{value:new Float32Array(32)},
    coast:{value:new T.Vector3()},shape:{value:new T.Vector4()}};
  const stains=new T.Mesh(g,new T.ShaderMaterial({
    uniforms:water,
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:sharedGLSL.replace(/uBands\[28\]/g,'0.0')+`
      attribute float opacity;
      uniform vec2 drift;
      uniform bool displace;
      uniform vec4 shape;
      uniform vec3 coast;
      uniform float clock, travel;
      varying vec2 flow;
      varying float a;
      void main(){
        a=opacity;flow=position.xz+drift;
        vec3 p=position;
        if(displace){
          float s=travel-p.z;
          p.y+=shore(p.x/coast.x,s*coast.y,clock,shape.x,shape.y,coast.z,shape.z)*coast.z
            +shape.w*chop(p.x,s,clock);
        }
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`varying float a;varying vec2 flow;
      float hash21(vec2 p){
        vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float grain(vec2 p){
        vec2 i=floor(p),u=fract(p);
        u=u*u*(3.-2.*u);
        return mix(mix(hash21(i),hash21(i+vec2(1.,0.)),u.x),
                   mix(hash21(i+vec2(0.,1.)),hash21(i+1.),u.x),u.y);
      }
      void main(){
        // Broad eddies bend finer streaks. Both scales move in course
        // space, uninterrupted across the pool, wake and floating limbs.
        vec2 p=flow*vec2(1.95,1.34);
        float curl=grain(p);
        float streak=grain(p*vec2(3.6,2.35)+vec2(3.9,-2.8)*curl);
        float dye=.65*curl+.35*streak;
        float density=min(1.,a*(.53+.93*dye));
        float edge=smoothstep(-.16,.54,a+.70*(dye-.55));
        vec3 ink=mix(vec3(.89,.034,.105),vec3(.31,.002,.043),
          smoothstep(.26,1.17,density+.44*curl));
        ink+=vec3(.19,.035,.024)*smoothstep(.61,.91,streak);
        gl_FragColor=vec4(ink,density*(.36+.56*edge));
      }`
  }));
  stains.name='Water blooms';stains.renderOrder=2;stains.frustumCulled=false;root.add(stains);
  function vertex(r,k,x,z,a){
    // Custom surfaces without a coast profile still use the CPU sampler.
    pos[k*3]=x;pos[k*3+1]=water.displace.value?.046:r.surface(x,r.d-z,r.t)+.046;
    pos[k*3+2]=z;alpha[k]=a;
  }
  function bloom(r,b,i,c,amount=1){
    const t=r.t-b.time,f=sat(t/b.life),pulse=sat(t/.42);
    const power=amount*(.78+.21*b.strength)*smooth(t/.12)*(1-smooth((f-.37)/.63));
    const spread=b.radius*(3.25+2.6*b.strength)*(.29+Math.sqrt(pulse)+.54*f);
    const z=b.z+r.d-b.distance,eddy=sin(i*7+t*.71),cross=cos(i*3+t*.52);
    // Hold the centre at the wound. Shear and fold the outer, dilute
    // portion only, avoiding rigid rings oscillating around the body.
    for(let j=0;j<side;j++){
      const v=coords[j],bend=(.26*eddy*v+.17*cross)*v;
      for(let k=0;k<side;k++){
        const u=coords[k],n=j*side+k;
        const x=b.x+spread*(u*(1+.22*v*cross)+bend);
        const dz=spread*(1.31*v+u*(.29*cross*u-.21*eddy*v));
        vertex(r,c+n,x,z+dz,power*profile[n]);
      }
    }
  }

  // The fall uses a fixed local origin. During replay the origin travels
  // with the board instead, so store the contact in course coordinates.
  const hub={x:0,z:0},jet=V(),velocity=V();
  const fan=Array.from({length:fanSize},(_,i)=>{
    const angle=i*2.39996323;
    const a=.5+.5*sin(i*23.27+.6),b=.5+.5*cos(i*17.42);
    return {x:cos(angle),z:sin(angle),spread:1.7+5.1*a,rise:1.35+5.5*b,
      radius:.021+.041*a*a,life:.46+.59*b,streak:i%4===0,ink:i%4};
  });
  let flash=null;
  const enabled=r=>r.goreEnabled!==false&&!r.offshore&&!r.boardKick&&!r.hit?.boardKick&&
    r.hit?.kind!=='boat'&&(r.hit?.kind==='secondary'||(!r.swallowed&&!r.brush&&r.hit?.kind!=='wave'));
  const severe=r=>r.severe??(r.fatal||r.npcHit);
  function contact(r,point,time,g){
    const strength=sat(.54+(g||0)/95);
    const level=r.surface(point.x,point.s,time);
    return {x:point.x,y:max(level+.08,point.y),s:point.s,time,strength,
      speed:r.npcHit?7+9*strength:10+32*strength,life:r.npcHit?2.4:r.fatal?13:5};
  }
  function spray(r,hit,age,small=false,offset=0){
    const scale=small&&!hit.water?.69:1;
    if(age>=1.05*scale)return;
    // Closed-form horizontal drag and ballistic rise. The longer shards
    // point along the instantaneous velocity, shortening as they fall.
    const drag=exp(-1.8*age),span=(1-drag)/1.8;
    const count=hit.water?waterSize:small?secondarySize:fanSize;
    for(let i=0;i<count;i++){
      const d=fan[(i+offset)%fanSize];
      if(age>=d.life*scale)continue;
      const speed=d.spread*(.64+.48*hit.strength)*scale;
      const vx=d.x*speed+(hit.vx||0),vz=d.z*speed-hit.speed*(.58+.1*d.rise);
      jet.set(hit.x+d.x*speed*.017+vx*span,hit.y+scale*d.rise*(.011+age)-4.905*age*age,r.d-hit.s+vz*span);
      const surface=r.surface(jet.x,r.d-jet.z,r.t);
      // Start on top of a rising crest even when both joint anchors are
      // submerged. The short splash then detaches and falls under gravity.
      if(hit.water&&age<.25)jet.y=max(jet.y,surface+(.06+.027*d.rise)*smooth((.25-age)/.19));
      else if(jet.y<surface)continue;
      const radius=d.radius*sat((d.life*scale-age)*7)*(hit.water?1.18:small?.85:1);
      const stretch=d.streak?2+5*drag:1+1.15*drag;
      velocity.set(vx*drag,scale*d.rise-9.81*age,vz*drag).normalize();
      const q=pose.quaternion.setFromUnitVectors(up,velocity);
      draw(jet,q,radius,radius*stretch,radius,d.ink);
    }
  }
  function drawFan(r,hit){
    const age=r.t-hit.time;
    if(hit.separation||age<0||age>=hit.life)return 0;
    spray(r,hit,age);
    // Two offset lobes track where the initial fan enters the water.
    // Use the surface at the playback time, including on a reverse seek.
    let count=0;
    for(let i=0;i<2;i++){
      hub.time=hit.time+(i?.26:.035);
      hub.life=hit.life-(hub.time-hit.time);
      if(r.t<hub.time)continue;
      hub.distance=hit.s+hit.speed*(i?.23:.068);
      hub.x=hit.x+(i?.29:0);hub.radius=i?.101:.145;hub.strength=hit.strength;
      bloom(r,hub,i+3,count++*stride);
    }
    return count;
  }
  // Sample the newest secondary contacts by absolute time. Going back
  // across a joint failure immediately removes its fan and its stain.
  const extra={z:0};
  function secondary(r,hit,count){
    let active=0;
    for(let i=r.events.length-1;i>=0&&active<bursts;i--){
      const e=r.events[i],age=r.t-e.time;
      const water=!!(e.water||hit.separation);
      extra.life=water&&r.fatal?9:2.8;
      if((!water&&e.time<hit.time+.015)||age<0||age>=extra.life)continue;
      active++;
      const {x,y,s}=e.point;
      extra.x=x;extra.s=extra.distance=s;extra.time=e.time;
      extra.water=water;
      extra.strength=sat((water?.72:.38)+(e.g||0)/95);
      const carry=min(.55,24/max(1,e.speed||0));
      extra.vx=water?(e.vx||0)*carry:0;
      extra.speed=water?(e.vs||0)*carry:min(12,1.8+.32*(e.speed||0));
      if(age<(water?1.05:.73)){
        extra.y=max(y,r.surface(x,s,e.time)+(water?.14:.065));
        spray(r,extra,age,true,i*17);
      }
      if(water||age>.04){
        extra.radius=water?(e.part==='waist'?.235:.166):
          e.part==='waist'?.138:e.part==='knee'||e.part==='elbow'?.078:.105;
        if(water)extra.time-=.06;
        bloom(r,extra,17+i,count++*stride,water?1:sat(8*(age-.04)));
      }
    }
    return count;
  }
  // Keep the wet path in course coordinates. Resample by distance from
  // the *current* wound, so crossing a sample never shifts or reseeds a
  // row of stains. A rounded, tapered strip connects all of the samples.
  const history=Array.from({length:80},()=>({}));
  const wake=Array.from({length:trailTiles*cells+1},()=>({})),head={};
  const poolCentre={z:0,life:Infinity};
  let marks=0,tail=0;
  function drawWake(r,hit,count,wet){
    const body=r.wound,spacing=.21,reach=(wake.length-1)*spacing;
    head.x=body.x;head.s=body.s;head.time=r.t;head.wet=wet;
    // Replay samples link back through this rider's recorded path only.
    // An isolated pose has a pool but no invented trail to the impact.
    let recorded=r.woundTrail;
    let a=head,length=0,n=0,dyed=false;
    for(let i=0;n<wake.length&&(hit.replay?recorded:i<marks);i++){
      const b=hit.replay?recorded:history[(tail+history.length-i-1)%history.length];
      if(hit.replay)recorded=b.prev;
      const dx=b.x-a.x,ds=b.s-a.s,gap=Math.hypot(dx,ds);
      while(gap>0&&n<wake.length&&n*spacing<=length+gap){
        const k=(n*spacing-length)/gap,p=wake[n++];
        p.x=a.x+dx*k;p.s=a.s+ds*k;
        const lag=r.t-(a.time+(b.time-a.time)*k);
        p.wet=(a.wet+(b.wet-a.wet)*k)*(1-smooth(lag/2.4));
        if(p.wet>.001)dyed=true;
      }
      length+=gap;a=b;
      if(r.t-b.time>2.4)break;
    }
    if(!hit.replay&&(!marks||r.t-history[(tail+history.length-1)%history.length].time>=1/30)){
      Object.assign(history[tail],head);
      marks=min(history.length,marks+1);tail=(tail+1)%history.length;
    }
    if(n<2||!dyed)return count;
    length=min(length,reach);
    const end=wake[n-1];
    for(let i=n;i<wake.length;i++){
      const p=wake[i];p.x=end.x;p.s=end.s;p.wet=0;
    }
    for(let tile=0;tile<trailTiles;tile++){
      const c=count++*stride;
      for(let j=0;j<side;j++){
        const i=tile*cells+j,p=wake[i],prev=wake[max(0,i-1)],next=wake[min(wake.length-1,i+1)];
        const dx=next.x-prev.x,ds=next.s-prev.s,d=i*spacing;
        const power=.68*p.wet*hit.strength*smooth(d/.65)*smooth((length-d)/.73)
          *(1-smooth((d-1.6)/(reach-1.6)));
        const width=(.54+.062*d+.088*sin(1.7*p.x+.8*p.s+.63*r.t))/max(.001,Math.hypot(dx,ds));
        for(let k=0;k<side;k++){
          const v=coords[k],offset=width*v;
          vertex(r,c+j*side+k,p.x+ds*offset,r.d-p.s+dx*offset,power*(1-v*v)**2);
        }
      }
    }
    return count;
  }
  function bleed(r,hit,count){
    const body=r.wound,age=r.t-hit.time;
    if(!body||age<.035)return count;
    const depth=r.surface(body.x,body.s,r.t)-body.y;
    const wet=woundWet(depth,age);
    count=drawWake(r,hit,count,wet);
    // Smooth only concentration. Delaying the position makes the blood
    // visibly chase the rider on fast impacts.
    if(hit.replay){
      // Reconstruct the same short fade after a lift out of the water.
      // A contribution older than 1.61 seconds is already below .001.
      for(let b=r.woundTrail;b&&r.t-b.time<1.61;b=b.prev){
        if(!b.wet)continue;
        if(!poolCentre.wet){poolCentre.x=b.x;poolCentre.distance=b.s}
        poolCentre.wet=max(poolCentre.wet,b.wet*exp(-4.3*(r.t-b.time)));
      }
    }else poolCentre.wet*=exp(-4.3*(r.t-poolCentre.last));
    poolCentre.wet=max(wet,poolCentre.wet);
    poolCentre.last=r.t;
    if(poolCentre.wet>.001){
      // The torso continues to feed the pool on the results screen.
      // The initial colour slowly thins while the current moves through it.
      // When a swell lifts the wound clear, leave its dye in the water.
      if(wet){poolCentre.x=body.x;poolCentre.distance=body.s}
      poolCentre.time=hit.time;
      poolCentre.strength=hit.strength;poolCentre.radius=.174+.043*hit.strength;
      const feed=.49+.51*exp(-.073*max(0,age-4));
      bloom(r,poolCentre,7,count++*stride,poolCentre.wet*feed);
    }
    return count;
  }
  function burst(r,fall){
    if(!enabled(r)||!severe(r)){reset();return}
    const p=fall.point;
    flash=contact(r,r.hit?.point??{x:p.x,y:p.y,s:r.d-p.z},r.hit?.time??r.t,r.impactG);
    flash.separation=r.hit?.kind==='secondary';
    root.visible=true;
    step(r,0,0);
  }
  function seek(r,hit,age){
    // No live bodies or accumulated particles belong to a replay.
    reset();
    if(!enabled(r)||age<0||(!age&&hit.kind!=='secondary')||hit.boardKick||hit.kind==='wave'||hit.kind==='boat'||!severe(r))return;
    flash=contact(r,hit.point,r.t-age,hit.g);
    flash.replay=true;flash.separation=hit.kind==='secondary';
    root.visible=true;
    step(r,0,0);
  }

  let used=0,cursor=0,seed=0;
  // A local sequence leaves traffic and the main spray unaffected.
  function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
  function emit(p,source,burst){
    const {body:b,strength}=source;
    const d=pool[cursor++%pool.length],angle=random()*6.283;
    const speed=burst?(.8+4.3*random())*(.72+.48*strength):.4+random();
    d.p.copy(p);d.v.copy(b.velocity).multiplyScalar(burst?.69:.58);
    d.v.x+=cos(angle)*speed;d.v.z+=sin(angle)*speed*.72;
    d.v.y+=burst?random()*5.4-.7:random()*1.5-1.6;
    d.life=.42+random()*.52;
    d.radius=(.017+.032*random()**2+(random()<.09?.019:0))*(.84+.16*strength);
    d.ink=(random()*4)|0;
  }
  function reset(){
    root.visible=false;flash=null;tail=marks=used=cursor=drops.count=0;
    poolCentre.wet=poolCentre.last=0;
    for(const source of ends)source.body=null;
    for(const d of pool)d.life=0;
    g.setDrawRange(0,0);
  }
  // When several joints fail together the caller can queue all of them
  // before sampling the water and uploading the shared buffers once.
  function detach(r,cut,flush=true){
    if(!enabled(r)||used+2>ends.length)return;
    if(!used)seed=(r.d*131+137)>>>0;
    root.visible=true;
    const boost=r.npcHit||r.fatal ? .55 : 0;
    const strength=sat(((cut.load||r.impactG||30)-15)/45+boost);
    const size=cut.waist?.146:cut.neck?.068:cut.hinge?(cut.arm?.045:.062):cut.arm?.063:.082;
    for(let i=0;i<2;i++){
      const b=i?cut.child:cut.parent;
      // When the rider keeps going, only the loose arm belongs to
      // this simulation. The moving rider carries the other mark.
      if(!b.object.visible)continue;
      const source=ends[used++];
      source.body=b;source.ink=i?0:3;
      source.anchor.copy(i?cut.anchorB:cut.anchorA);
      source.radius=size*(i?1:.86);
      source.flat=cut.waist?.54:.92;
      source.strength=strength;source.start=r.t;source.time=-1;source.drip=0;
      source.life=r.fatal?15+4*strength:r.npcHit?2.4:severe(r)?4:.65;
      tip.copy(source.anchor).applyQuaternion(b.object.quaternion).add(b.object.position);
      if(tip.y>r.surface(tip.x,r.d-tip.z,r.t))
        for(let j=0;j<9+12*strength;j++)emit(tip,source,true);
    }
    if(flush)step(r,0,0);
  }
  function step(r,dt,travel){
    if(!root.visible)return;
    if(!enabled(r)){reset();return}
    drops.count=0;
    const elapsed=flash?r.t-flash.time:r.t;
    water.drift.value.set(.09*elapsed,(flash?.s??r.d)-r.d-.035*elapsed);
    const c=r.coast;
    water.displace.value=!!c;
    if(c){
      water.clock.value=r.t;water.travel.value=r.d;
      water.coast.value.set(c.lateral,c.longitudinal,c.height);
      water.uBands.value=c.bands;
      water.shape.value.set(c.sharpness,c.frequency,c.rate,c.roughness);
    }
    let count=flash?drawFan(r,flash):0;
    if(flash)count=bleed(r,flash,count);
    if(flash&&r.events?.length)count=secondary(r,flash,count);
    for(let i=0;i<used;i++){
      const source=ends[i],b=source.body,o=b.object,radius=source.radius;
      tip.copy(source.anchor).applyQuaternion(o.quaternion).add(o.position);
      draw(tip,o.quaternion,radius,radius*source.flat,radius,source.ink);
      // A wet foot alone cannot stain the water below a dry shoulder.
      const wet=tip.y<=r.surface(tip.x,r.d-tip.z,r.t)+(b.wet?.10:.02);
      if(source.time<0&&wet){
        source.time=r.t;source.x=tip.x;source.z=tip.z;source.distance=r.d;
      }
      if(source.time>=0){
        // Feed the stain from a submerged wound. It lags the limb in
        // the current and stays on the surface when the limb lifts off.
        if(r.t-source.time<source.life){
          if((r.fatal||r.npcHit)&&wet){
            const follow=1-exp(-17*dt);
            source.x+=(tip.x-source.x)*follow;source.z+=(tip.z-source.z)*follow;
          }
          bloom(r,source,i,stride*count++,.71);
        }
      }else if(r.t-source.start<.56){
        source.drip+=dt*(14+12*source.strength);
        while(source.drip>=1){source.drip--;emit(tip,source,false)}
      }
    }
    g.setDrawRange(0,count*cells*cells*6);
    if(count)for(const attr of [g.attributes.position,g.attributes.opacity]){
      attr.clearUpdateRanges();attr.addUpdateRange(0,count*stride*attr.itemSize);
      attr.needsUpdate=true;
    }
    const drag=exp(-.85*dt);
    for(const d of pool)if(d.life>0){
      const {p,v}=d;
      d.life-=dt;p.addScaledVector(v,dt);p.z+=travel*.055;
      p.y-=4.905*dt*dt;v.y-=9.81*dt;v.x*=drag;v.z*=drag;
      if(d.life<=0||p.y<r.surface(p.x,r.d-p.z,r.t)){d.life=0;continue}
      const radius=d.radius*sat(d.life*7);
      const q=pose.quaternion.setFromUnitVectors(up,axis.copy(v).normalize());
      draw(p,q,radius,radius*(1+min(3.1,v.length()*.21)),radius,d.ink);
    }
    drops.instanceMatrix.needsUpdate=true;
    if(drops.instanceColor)drops.instanceColor.needsUpdate=true;
  }
  reset();
  return {burst,seek,detach,step,reset};
}
