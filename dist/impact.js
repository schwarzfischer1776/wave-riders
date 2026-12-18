// Only a detached joint creates an effect. Each end follows its own body
// and gets a separate water contact, even when joints fail far apart.
import * as T from './three.module.js';
const {sin,cos,min,max,exp}=Math;
const V=()=>new T.Vector3(),sat=n=>min(1,max(0,n));

export function makeImpact(scene){
  const root=new T.Group();
  root.name='High-G impact';root.visible=false;scene.add(root);
  // Two ends each for the shoulders, hips, waist and neck.
  const ends=Array.from({length:12},()=>({anchor:V()}));
  const pool=Array.from({length:144},()=>({p:V(),v:V(),life:0}));
  const drops=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),
    new T.MeshLambertMaterial({flatShading:true}),pool.length+ends.length);
  drops.name='Impact droplets';drops.frustumCulled=false;
  drops.instanceMatrix.setUsage(T.DynamicDrawUsage);root.add(drops);
  const paint=[0x920d29,0xbc1228,0xe52332,0x781129].map(c=>new T.Color(c));
  const pose=new T.Object3D(),axis=V(),up=V().set(0,1,0),tip=V();
  function draw(point,q,x,y,z,color){
    pose.position.copy(point);pose.quaternion.copy(q);
    pose.scale.set(x,y,z);pose.updateMatrix();
    drops.setMatrixAt(drops.count,pose.matrix);
    drops.setColorAt(drops.count++,paint[color]);
  }

  // A soft broken rim and an irregular inner edge. Both rings follow the
  // water independently, so a curved wave can pass through each splash.
  const sides=24,stride=sides*2+1;
  const pos=new Float32Array(stride*ends.length*3),alpha=new Float32Array(stride*ends.length);
  const g=new T.BufferGeometry(),indices=[];
  for(let i=0;i<ends.length;i++)for(let j=0;j<sides;j++){
    const c=i*stride,a=c+1+j,b=c+1+(j+1)%sides;
    indices.push(c,a,b,a,a+sides,b,b,a+sides,b+sides);
  }
  g.setIndex(indices);
  g.setAttribute('position',new T.BufferAttribute(pos,3).setUsage(T.DynamicDrawUsage));
  g.setAttribute('opacity',new T.BufferAttribute(alpha,1).setUsage(T.DynamicDrawUsage));
  const stains=new T.Mesh(g,new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`attribute float opacity;varying float a;
      void main(){a=opacity;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying float a;
      void main(){gl_FragColor=vec4(.69+.12*a,.028,.137,a);}`
  }));
  stains.name='Water blooms';stains.renderOrder=2;stains.frustumCulled=false;root.add(stains);
  function vertex(r,k,x,z,a){
    pos[k*3]=x;pos[k*3+1]=r.surface(x,r.d-z,r.t)+.046;pos[k*3+2]=z;alpha[k]=a;
  }
  function bloom(r,b,i,c){
    const t=r.t-b.time,f=sat(t/b.life),pulse=sat(t/.55);
    const fade=sat((f-.25)/.75);
    const power=(.65+.24*b.strength)*(1-fade*fade*(3-2*fade));
    const spread=b.radius*(2.5+2*b.strength)*(.28+Math.sqrt(pulse)+.64*f);
    const x=b.x+.09*sin(i*7+t*1.6),z=b.z+(.1+.25*f)*(r.d-b.distance);
    vertex(r,c,x,z,.75*power);
    for(let j=0;j<sides;j++){
      const u=j*(2*Math.PI/sides)+i*2;
      const radius=spread*(1+.14*sin(3*u+i+t)+.09*sin(7*u+f*3)+.12*sin(11*u+3*i-t*.64));
      const dx=cos(u)*radius,dz=1.38*sin(u)*radius;
      vertex(r,c+1+j,x+dx*.53,z+dz*.53,power*(.43+.13*cos(4*u-.3*i)));
      vertex(r,c+1+j+sides,x+dx,z+dz,0);
    }
  }

  let used=0,cursor=0,seed=0;
  // A local sequence leaves traffic and the main spray unaffected.
  function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
  function emit(p,source,burst){
    const {body:b,strength}=source;
    const d=pool[cursor++%pool.length],angle=random()*6.283;
    const speed=burst?(.6+3.6*random())*(.72+.48*strength):.4+random();
    d.p.copy(p);d.v.copy(b.velocity).multiplyScalar(burst?.69:.58);
    d.v.x+=cos(angle)*speed;d.v.z+=sin(angle)*speed*.72;
    d.v.y+=burst?random()*4.6-1.6:random()*1.5-1.6;
    d.life=.39+random()*.42;
    d.radius=(.012+.022*random()**2+(random()<.09?.018:0))*(.84+.16*strength);
    d.ink=(random()*4)|0;
  }
  function reset(){
    root.visible=false;used=cursor=drops.count=0;
    for(const source of ends)source.body=null;
    for(const d of pool)d.life=0;
    g.setDrawRange(0,0);
  }
  function detach(r,cut){
    if(used+2>ends.length)return;
    if(!used)seed=(r.d*131+137)>>>0;
    root.visible=true;
    const strength=sat(((cut.load||r.impactG||30)-15)/45);
    const size=cut.waist?.146:cut.neck?.068:cut.arm?.063:.082;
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
      source.life=r.fatal?4.8+.9*strength:.5;
      tip.copy(source.anchor).applyQuaternion(b.object.quaternion).add(b.object.position);
      if(tip.y>r.surface(tip.x,r.d-tip.z,r.t))
        for(let j=0;j<5+7*strength;j++)emit(tip,source,true);
    }
    step(r,0,0);
  }
  function step(r,dt,travel){
    if(!root.visible)return;
    drops.count=0;
    let count=0;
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
          if(r.fatal&&wet){
            const follow=1-exp(-6*dt);
            source.x+=(tip.x-source.x)*follow;source.z+=(tip.z-source.z)*follow;
          }
          bloom(r,source,i,stride*count++);
        }
      }else if(r.t-source.start<.32){
        source.drip+=dt*(10+7*source.strength);
        while(source.drip>=1){source.drip--;emit(tip,source,false)}
      }
    }
    g.setDrawRange(0,count*sides*9);
    if(count)g.attributes.position.needsUpdate=g.attributes.opacity.needsUpdate=true;
    const drag=exp(-.85*dt);
    for(const d of pool)if(d.life>0){
      const {p,v}=d;
      d.life-=dt;p.addScaledVector(v,dt);p.z+=travel*.055;
      p.y-=4.905*dt*dt;v.y-=9.81*dt;v.x*=drag;v.z*=drag;
      if(d.life<=0||p.y<r.surface(p.x,r.d-p.z,r.t)){d.life=0;continue}
      const radius=d.radius*sat(d.life*7);
      const q=pose.quaternion.setFromUnitVectors(up,axis.copy(v).normalize());
      draw(p,q,radius,radius*(1+min(1.7,v.length()*.18)),radius,d.ink);
    }
    drops.instanceMatrix.needsUpdate=true;
    if(drops.instanceColor)drops.instanceColor.needsUpdate=true;
  }
  return {detach,step,reset};
}
