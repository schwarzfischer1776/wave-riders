// Visual effects follow the same joint positions used by the physics.
import * as T from './three.module.js';
import {makeImpact} from './impact.js';
import {Ragdoll} from './ragdoll.js';
import {sharedGLSL} from './water.js';

const {min,max,sin,cos}=Math;
const clamp=(x,lo,hi)=>max(lo,min(hi,x));

// One streaming draw for the impact fan and all subsequent water entries.
function sprayPool(parent){
  const n=360,pos=new Float32Array(3*n),vel=new Float32Array(3*n);
  const life=new Float32Array(n),data=new Float32Array(2*n);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.BufferAttribute(pos,3).setUsage(T.DynamicDrawUsage));
  g.setAttribute('drop',new T.BufferAttribute(data,2).setUsage(T.DynamicDrawUsage));
  const m=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`attribute vec2 drop;
      varying float opacity;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*p;
        gl_PointSize=clamp(drop.x/max(.7,-p.z),1.,40.);
        opacity=drop.y;
      }`,
    fragmentShader:`varying float opacity;
      void main(){
        float q=length(gl_PointCoord*2.-1.);
        if(q>=1.)discard;
        gl_FragColor=vec4(.86,1.,1.,opacity*(1.-smoothstep(.35,1.,q)));
      }`
  });
  const points=new T.Points(g,m);points.name='Impact spray';
  points.frustumCulled=false;points.renderOrder=5;parent.add(points);
  let index=0;
  function burst(x,y,z,count,power,angle){
    for(let i=0;i<count;i++){
      const k=index++%n,j=k*3,theta=i*2.39996323+angle;
      const a=sin(theta),b=cos(theta),u=.5+.5*sin(17.39*i+angle),v=.5+.5*cos(24.67*i+angle);
      const width=.03+.26*u,spread=power*(.9+3.5*v);
      pos[j]=x+a*width;pos[j+1]=y+.07+.1*v;pos[j+2]=z+b*width;
      vel[j]=spread*a;vel[j+1]=power*(1.55+5.25*u);vel[j+2]=spread*b;
      life[k]=.22+.27*v;data[2*k]=12+77*v*v;data[2*k+1]=.90;
    }
  }
  function step(dt,travel){
    for(let i=0;i<n;i++)if(life[i]>0){
      const j=i*3;
      life[i]-=dt;
      pos[j]+=vel[j]*dt;pos[j+1]+=vel[j+1]*dt;pos[j+2]+=vel[j+2]*dt+travel*.17;
      vel[j+1]-=18*dt;data[2*i+1]=clamp(life[i]*5,0,.91);
    }
    g.attributes.position.needsUpdate=g.attributes.drop.needsUpdate=true;
    g.setDrawRange(0,min(index,n));
  }
  function clear(){index=0;life.fill(0);data.fill(0);g.setDrawRange(0,0)}
  return {burst,step,clear};
}

// Draw the submerged portion through the near face of the wave. The
// usual opaque pass still shows the dry portion of the rider and board.
function underwater(){
  return new T.ShaderMaterial({
    transparent:true,depthWrite:false,depthFunc:T.GreaterDepth,vertexColors:true,
    uniforms:{uBands:{value:new Float32Array(28)},shape:{value:new T.Vector4()},coast:{value:new T.Vector3()},clock:{value:0},travel:{value:0}},
    vertexShader:sharedGLSL+`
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
export function makeBreakaway(scene){
  const root=new T.Group();
  root.name='Breakaway';root.visible=false;scene.add(root);
  const spray=sprayPool(root),impactFX=makeImpact(root);
  let fall,context,wet,age=0,cuts=0,splashes=0;
  function reset(){
    root.visible=false;spray.clear();impactFX.reset();
    cuts=splashes=age=0;
  }
  function start(hero,r){
    reset();
    // Player physics runs during Ride.tick. Traffic uses an independent
    // rig so a board strike never interrupts the player's next input.
    if(r.npcHit){
      if(fall?.rig!==hero)fall=new Ragdoll(hero);
      fall.start(r);
    }else fall=r.fall;
    if(fall.group.parent!==root){
      const previous=root.getObjectByName('Fallen rider');
      if(previous)root.remove(previous);
      fall.group.name='Fallen rider';root.add(fall.group);
      if(!r.npcHit){
        wet??=underwater();
        for(const b of fall.bodies)for(const m of b.members){
          const sub=new T.Mesh(m.mesh.geometry,wet);
          sub.renderOrder=1;m.mesh.add(sub);
        }
      }
    }
    context={d:fall.origin,t:fall.startTime,surface:r.surface,impactG:r.impactG,fatal:!r.life&&!r.npcHit&&!r.armOnly};
    if(!r.armOnly){
      const {x,z}=fall.initial;
      spray.burst(x,r.surface(x,fall.origin-z,context.t),z,r.brush?26:56,.46+min(.68,r.impactG*.014),fall.origin);
    }
    root.visible=true;
  }
  function update(r){
    if(!root.visible)return;
    if(r.npcHit)fall.advance(r.crashAge);
    root.position.z=r.d-fall.origin;
    if(wet){
      const u=wet.uniforms,c=r.coast;
      u.clock.value=r.t;u.travel.value=r.d;
      u.coast.value.set(c.lateral,c.longitudinal,c.height);
      u.uBands.value=c.bands;
      u.shape.value.set(c.sharpness,c.frequency,c.rate,c.roughness);
    }
    const dt=fall.age-age;
    context.t=fall.time;
    impactFX.step(context,dt,0);
    while(cuts<fall.cuts.length)impactFX.detach(context,fall.cuts[cuts++]);
    if(r.armOnly){
      // Ignore the hidden board and torso on a continuing ride. A
      // single small fan follows the detached arm's first water entry.
      if(!splashes)for(const b of fall.bodies){
        if(!b.object.visible||!b.wet)continue;
        const {x,z}=b.position;
        spray.burst(x,r.surface(x,fall.origin-z,fall.time),z,16,clamp(-b.velocity.y*.12,.3,.85),x);
        splashes=1;break;
      }
    }else while(splashes<fall.splashes.length){
      const hit=fall.splashes[splashes++];
      spray.burst(hit.x,hit.y,hit.z,hit.board?22:14,hit.power,hit.x+age*18);
    }
    spray.step(dt,0);age=fall.age;
  }
  return {start,update,reset};
}
