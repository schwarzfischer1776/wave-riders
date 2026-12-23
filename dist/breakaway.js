// Visual effects follow the same joint positions used by the physics.
import * as T from './three.module.js';
import {makeImpact} from './impact.js';
import {makeOrgans} from './organs.js';
import {markFall,seriousHit} from './stains.js';
import {sharedGLSL} from './water.js';

// Draw the submerged portion through the near face of the wave. The
// usual opaque pass still shows the dry portion of the rider and board.
export function underwater(){
  return new T.ShaderMaterial({
    transparent:true,depthWrite:false,depthFunc:T.GreaterDepth,vertexColors:true,
    uniforms:{uBands:{value:new Float32Array(32)},shape:{value:new T.Vector4()},coast:{value:new T.Vector3()},clock:{value:0},travel:{value:0}},
    vertexShader:sharedGLSL.replace(/uBands\[28\]/g,'0.0')+`
      uniform vec4 shape;
      uniform vec3 coast;
      uniform float clock,travel;
      varying vec3 ink;
      varying float depth;
      void main(){
        vec4 p=modelMatrix*vec4(position,1.);
        float level=shore(p.x/coast.x,(travel-p.z)*coast.y,clock,shape.x,shape.y,coast.z,shape.z)*coast.z
          +shape.w*chop(p.x,travel-p.z,clock);
        depth=level-p.y;
        ink=mix(vec3(.015,.33,.41),sqrt(color)*vec3(.72,.86,.9),.67);
        p.x+=.018*min(1.,max(0.,2.*depth))*sin(36.*p.z+clock*7.);
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader:`
      varying vec3 ink;
      varying float depth;
      void main(){
        if(depth<0. || depth>1.45)discard;
        gl_FragColor=vec4(ink,.55*(1.-smoothstep(.06,1.45,depth)));
      }`
  });
}
export function setWaterUniforms(wet,r){
  const u=wet.uniforms,c=r.coast;
  u.clock.value=r.t;u.travel.value=r.d;
  u.coast.value.set(c.lateral,c.longitudinal,c.height);
  u.uBands.value=c.bands;
  u.shape.value.set(c.sharpness,c.frequency,c.rate,c.roughness);
}

// Keep render-only transforms independent of the solver. Recorded falls
// and an already airborne rider can both be shown intact after toggling
// effects off. Only the displayed joint positions change.
export function copyFall(fall){
  const group=new T.Group();
  for(const b of fall.bodies){
    const limb=new T.Group();limb.name=b.object.name;
    for(const m of b.members)limb.add(m.mesh.clone(false));
    group.add(limb);
  }
  const joints=fall.joints.map(j=>({
    from:group.children[fall.bodies.indexOf(j.parent)],to:group.children[fall.bodies.indexOf(j.child)],
    a:j.anchorA,b:j.anchorB
  }));
  return {group,joints,origin:fall.origin,visible:fall.bodies.map(b=>b.object.visible)};
}
const offset=new T.Vector3();
export function showFall(model,water,intact){
  if(!model.wet){
    for(const limb of model.group.children)for(const mesh of limb.children){
      const sub=new T.Mesh(mesh.geometry,water);sub.renderOrder=1;mesh.add(sub);
    }
    model.wet=true;
  }
  model.group.children.forEach((limb,i)=>limb.visible=intact||model.visible[i]);
  if(intact)for(const {from,to,a,b} of model.joints){
    to.position.copy(a).applyQuaternion(from.quaternion).add(from.position)
      .sub(offset.copy(b).applyQuaternion(to.quaternion));
  }
  if(intact)markFall(model.group,false);
}
export function fallInfo(r){
  return {hit:r.lastImpact,npcHit:!!r.npcHit,swallowed:!!r.swallowed,brush:!!r.brush,
    goreEnabled:r.goreEnabled!==false,severe:!!seriousHit(r),fatal:!r.life&&!r.npcHit&&!r.armOnly};
}
// A clean initial fall can still turn into an injury when the body hits
// the water. Start at the first actual break, never at the earlier wave.
export function injuryHit(info,events,time){
  if(!info?.goreEnabled||info.hit?.boardKick||info.hit?.kind==='boat')return null;
  if(info.severe&&info.hit)return info.hit;
  const first=events?.[0];
  return first&&first.time<=time?first:null;
}
export function organHit(r){
  // A later failure of the waist can open a previously intact torso.
  return r.events?.find(e=>e.part==='waist'&&e.time>r.hit.time+.015)??r.hit;
}
export function makeBreakaway(scene){
  const root=new T.Group();
  root.name='Breakaway';root.visible=false;scene.add(root);
  const impactFX=makeImpact(root),organs=makeOrgans(root);
  let fall,context,wet,clean,age=0,cuts=0,bleeding=false;
  function reset(){
    root.visible=false;impactFX.reset();organs(null,null,0);
    if(clean){root.remove(clean.group);clean=null;fall.group.visible=true}
    cuts=age=0;bleeding=false;
  }
  function start(r){
    reset();
    fall=r.fall;
    if(fall.group.parent!==root){
      const previous=root.getObjectByName('Fallen rider');
      if(previous)root.remove(previous);
      fall.group.name='Fallen rider';root.add(fall.group);
      if(!r.armOnly){
        wet??=underwater();
        for(const b of fall.bodies)for(const m of b.members){
          const sub=new T.Mesh(m.mesh.geometry,wet);
          sub.renderOrder=1;m.mesh.add(sub);
        }
      }
    }
    context={...fallInfo(r),d:fall.origin,t:fall.startTime,surface:r.surface,impactG:r.impactG,
      coast:r.coast,events:fall.events,
      wound:{x:fall.chest.position.x,y:fall.chest.position.y,s:fall.origin-fall.chest.position.z}};
    delete fall.group.userData.injury;
    root.visible=true;
  }
  function update(r){
    if(!root.visible)return;
    root.position.z=r.d-fall.origin;
    if(wet)setWaterUniforms(wet,r);
    if(!r.armOnly&&fall.goreEnabled&&r.goreEnabled===false){
      if(!clean){clean=copyFall(fall);root.add(clean.group)}
      clean.group.children.forEach((limb,i)=>{
        limb.position.copy(fall.bodies[i].position);limb.quaternion.copy(fall.bodies[i].q);
      });
      showFall(clean,wet,true);
      clean.group.visible=true;fall.group.visible=false;
    }else if(clean){clean.group.visible=false;fall.group.visible=true}
    const dt=fall.age-age;
    context.t=fall.time;context.coast=r.coast;
    const show=context.goreEnabled&&r.goreEnabled!==false;
    if(!r.armOnly){
      const p=fall.chest.position;
      context.wound.x=p.x;context.wound.y=p.y;context.wound.s=fall.origin-p.z;
      if(show&&!bleeding){
        const injury=injuryHit(context,context.events,context.t);
        if(injury){
          context.hit=injury;context.severe=true;context.impactG=injury.g??context.impactG;
          impactFX.burst(context,fall);bleeding=true;
        }
      }
      markFall(fall.group,show&&context.severe,context.events);
      const hit=show&&context.hit?organHit(context):null;
      organs(context,hit,hit?context.t-hit.time:0);
    }
    if(show){
      while(cuts<fall.cuts.length)impactFX.detach(context,fall.cuts[cuts++],false);
      impactFX.step(context,dt,0);
    }else{impactFX.reset();bleeding=false}
    age=fall.age;
  }
  return {start,update,reset,
    get head(){return clean?.group.visible?clean.group.getObjectByName('Head'):fall.head.object}
  };
}
