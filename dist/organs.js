// Three hand-built pieces, one draw each. Share the geometry across
// simultaneous falls and replay, keeping only the transforms per pool.
import * as T from './three.module.js';
const {sin,cos,min,max,sqrt,exp}=Math;
const v=(...p)=>new T.Vector3(...p);
const sat=x=>max(0,min(1,x));
let models;
const finish=new T.MeshPhongMaterial({vertexColors:true,flatShading:true,
  side:T.DoubleSide,shininess:26,specular:0x60303d,emissive:0x210209});

function sculpt(build){
  const positions=[],colors=[];
  function add(shape,ink){
    const a=shape.attributes.position,ix=shape.index,c=new T.Color(ink);
    for(let i=0;i<(ix?ix.count:a.count);i++){
      const k=ix?ix.getX(i):i;
      positions.push(a.getX(k),a.getY(k),a.getZ(k));colors.push(c.r,c.g,c.b);
    }
    shape.dispose();
  }
  const lobe=(center,size,roll,ink)=>add(new T.IcosahedronGeometry(1,1)
    .scale(...size).rotateZ(roll).translate(...center),ink);
  const tube=(path,radius,ink)=>add(new T.TubeGeometry(
    new T.CatmullRomCurve3(path.map(p=>v(...p))),path.length*3,radius,7,false),ink);
  build(lobe,tube);
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  return geometry;
}

function shapes(){
  const heart=sculpt((lobe,tube)=>{
    lobe([.016,-.024,0],[.082,.127,.072],.39,0xf0163b);
    lobe([-.042,.017,.007],[.069,.082,.070],.55,0xb80934);
    tube([[-.034,.057,0],[-.045,.136,0],[.027,.149,0],[.076,.108,-.044]],.026,0xff4841);
    tube([[.013,.051,.035],[.015,.11,.041],[-.035,.13,.048],[-.088,.123,.039]],.018,0x8542a5);
    tube([[-.057,.04,.074],[.015,.008,.075],[.052,-.066,.062]],.009,0xff9776);
  });
  const liver=sculpt((lobe,tube)=>{
    lobe([-.055,.002,0],[.126,.096,.084],.39,0x92103d);
    lobe([.068,.022,0],[.127,.059,.069],-.18,0xc52948);
    lobe([-.086,.04,.056],[.065,.024,.026],.35,0xf85059);
    tube([[-.03,-.065,.002],[.017,-.018,.066],[.083,-.031,.04]],.014,0x6d1536);
  });
  const gut=sculpt((lobe,tube)=>{
    // A continuous folded coil. Stagger the turns in depth so it keeps
    // its silhouette while it tumbles past a side-on camera.
    tube([[-.134,-.103,-.012],[-.086,-.073,-.02],[-.105,.077,-.033],
      [-.047,.113,.002],[.089,.099,.026],[.116,.046,.048],
      [.046,.020,.064],[-.05,.037,.039],[-.069,-.01,-.005],
      [-.01,-.035,-.028],[.079,-.027,-.012],[.107,-.085,.024],
      [.01,-.11,.042],[-.03,-.086,.072],[-.024,-.062,.104]],.033,0xff7790);
    tube([[-.095,.039,-.039],[-.013,.013,-.064],[.062,.044,-.068],
      [.079,-.044,-.064],[.027,-.082,-.032]],.028,0xdf355e);
    lobe([-.024,-.062,.104],[.033,.034,.029],0,0xff91a2);
  });
  return [heart,liver,gut];
}

function eject(r,hit){
  if(!hit?.point||r.goreEnabled===false||r.swallowed||hit.kind==='wave'||hit.kind==='boat')return false;
  if(hit.kind==='secondary')return hit.part==='waist';
  if(!r.severe||!(r.fatal||r.npcHit))return false;
  const part=r.npcHit?hit.otherPart:hit.playerPart;
  if(part==='hips'||part==='torso'||part==='waist')return true;
  return !!r.fatal&&hit.g>=75&&!/arm|hand|leg|thigh|shin|foot|head/.test(part);
}

export function makeOrgans(parent){
  const root=new T.Group();
  root.name='Cartoon organs';root.visible=false;parent.add(root);
  models??=shapes();
  const pieces=[
    ['Heart',-1.10,-.38,4.35,11.3,v(.72,.18,-.47)],
    ['Liver',1.17,-.28,3.32,-8.7,v(-.25,.84,.42)],
    ['Intestines',.04,1.08,2.77,9.5,v(.57,-.72,.34)]
  ].map(([name,dx,ds,rise,spin,axis],i)=>{
    const mesh=new T.Mesh(models[i],finish);
    mesh.name=name;root.add(mesh);
    return {mesh,dx,ds,rise,spin,axis:axis.normalize()};
  });
  // Evaluate the flight and water entry directly at the requested age.
  // No integration history, random numbers or particle queues to rewind.
  return function update(r,hit,age){
    root.visible=false;
    if(!(age>0&&age<2.6&&eject(r,hit)))return;
    const p=hit.point,wound=r.wound;
    const level=r.surface(p.x,p.s,hit.time??(r.t-age));
    const height=max(.16,min(1.35,p.y-level));
    const force=.78+.32*sat((hit.speed||0)/60+(hit.g||0)/95);
    const scale=1-(1-sat(age/.062))**3;
    const spread=force*(1-exp(-3.3*age));
    // Inherit the torso's travel. If no body was recorded, estimate its
    // glide using a short drag-limited path starting at the strike.
    const originX=wound?.x??p.x,originY=wound?.y??(level+height);
    const originS=wound?.s??(p.s+min(15,(hit.speed||0)*.38)*(1-exp(-2.2*age))/2.2);
    for(const {mesh,dx,ds,rise,spin,axis} of pieces){
      const lift=force*rise;
      const flight=(lift+sqrt(lift*lift+19.62*height))/9.81;
      const air=min(age,flight),wet=age-air;
      const sink=sat((wet-.6)/.72);
      mesh.visible=sink<1;
      if(!mesh.visible)continue;
      root.visible=true;
      const x=originX+spread*dx+.055*sin(wet*4.2);
      const s=originS+spread*ds+.07*sin(wet*3.1);
      const surface=r.surface(x,s,r.t);
      // The parabola meets the moving surface at water entry. A damped
      // dip and rebound give way to a short drift and a slow sink.
      const float=surface+.035-.125*sin(19*wet)*exp(-4.6*wet)-.56*sink*sink;
      const y=originY+(float-originY)*(air/flight)+4.905*air*(flight-air);
      mesh.position.set(x,y,r.d-s);
      mesh.scale.setScalar(scale);
      mesh.quaternion.setFromAxisAngle(axis,spin*(air+.16*(1-exp(-5*wet)))+.18*sin(5*wet));
    }
  };
}
