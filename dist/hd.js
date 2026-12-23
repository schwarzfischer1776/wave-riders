// The realistic look. World owns one kit, built the first time a player
// selects it. The ride, its physics and its scoring know nothing of it.
import * as T from './three.module.js';
import {makeEnv} from './hd-common.js';
import {makeSky} from './hd-sky.js';
import {makeTerrain} from './hd-terrain.js';
import {makeFluid} from './hd-fluid.js';
import {makeOcean} from './hd-ocean.js';
import {makeBreaker} from './hd-breaker.js';
import {makeSpray} from './hd-spray.js';
import {makeCraft} from './hd-craft.js';
import {makePost} from './hd-post.js';

// Objects of one look live on their own layer, so switching between the
// two never has to touch the visibility flags the effects manage.
export const layers={shared:0,classic:1,realistic:2,overlay:3};
export function assign(objects,layer){
 for(const o of objects)o.traverse(m=>m.layers.set(layer));
}
// Make the kit part by part. Whoever runs this can let the page breathe in
// between. The parts that mostly wait for the driver come first. It compiles
// their programs while the coast and the surfers are worked out.
export const raise=function*(world){
 const {renderer,scene,camera}=world,{extensions}=renderer;
 // Without float targets every pass would draw black.
 if(!extensions.has('EXT_color_buffer_float')&&!extensions.has('EXT_color_buffer_half_float'))throw new Error('No float render targets');
 const env=makeEnv(renderer),u=env.u;
 const root=new T.Group(),groups={};root.name='Realistic look';
 // Drawn and updated in this order.
 for(const name of ['sky','terrain','craft','fluid','ocean','breaker','spray']){const g=groups[name]=new T.Group();g.name='HD '+name;root.add(g)}
 // Ordinary Lambert and Standard materials share the light of the sky.
 const sun=new T.DirectionalLight(0xffffff,1),probe=new T.LightProbe();
 const air=new T.FogExp2(0xffffff,.0006);
 // Three writes the lights and the fog of a scene into every program, so
 // materials are handed over under the ones they will be drawn with.
 const stage=new T.Scene(),eye=new T.Camera();stage.fog=air;stage.children.push(sun,probe);
 for(const o of [sun,probe,eye])o.layers.set(layers.realistic);
 const post=makePost(env);yield;
 const hand=(scene,camera,all)=>renderer.compile({traverse:f=>all.forEach(f),traverseVisible(){}},camera,scene);
 const part=(make,name)=>{
   const made=make(env,groups[name],world),all=[],old=renderer.getRenderTarget();
   groups[name].traverse(o=>{if(o.material)all.push(o)});
   renderer.setRenderTarget(post.gauge);hand(stage,eye,all);renderer.setRenderTarget(old);return made;
 };
 const fluid=part(makeFluid,'fluid');yield;
 const sky=part(makeSky,'sky');yield;
 const terrain=part(makeTerrain,'terrain');yield;
 const craft=part(makeCraft,'craft');yield;
 const ocean=part(makeOcean,'ocean');yield;
 const breaker=part(makeBreaker,'breaker'),spray=part(makeSpray,'spray');
 sun.position.copy(u.uSun.value);
 // Three's probe keeps radiance coefficients. hdAmbient's are already
 // convolved and divided by pi.
 const c=u.uSH.value,k=probe.sh.coefficients,PI=Math.PI;
 const light=()=>[PI/.886227,PI/1.023328,PI/1.023328,PI/1.023328,PI/.858086,PI/.858086,PI*3/.743125,PI/.858086,PI/.429043]
   .forEach((scale,i)=>k[i].copy(c[i]).multiplyScalar(scale));
 root.add(sun,probe);assign([root],layers.realistic);scene.add(root);
 let lit=-1,dry=false;
 const frame={r:null,dt:0,jump:true,fp:false,review:false,clearance:1,camera,world};
 let last=null,time=0;
 return {env,air,groups,frame,parts:{sky,terrain,craft,fluid,ocean,breaker,spray,post},
   // A new ride, a replay seek or a switch of looks breaks continuity.
   reset(){last=null},
   remove(){scene.remove(root);craft.remove()},
   // Go through the motions of draw() without a picture. The driver gets all
   // the programs it uses at once and compiles them side by side.
   motions(draw){
     const render=renderer.render;dry=true;
     renderer.render=(scene,camera)=>{
       const all=[];scene.traverseVisible(o=>{if(o.material&&o.layers.test(camera.layers))all.push(o)});hand(scene,camera,all);
     };
     try{return draw()}finally{renderer.render=render;dry=false}
   },
   settled(){return renderer.info.programs.every(p=>p.isReady())},
   // Three looks at a program before its first use, which waits for every
   // draw queued so far. Do that for all of them now, before the first draw.
   // A broken one is an error while the other look can still take over.
   check(){
     for(const p of renderer.info.programs){
       p.getUniforms();p.getAttributes();
       if(p.diagnostics?.runnable===false)throw new Error('A shader of the realistic look does not work here');
     }
   },
   // Send the models that no picture has shown yet to the GPU, one of each
   // and shrunk to a point: other distances, other surfers.
   stock(){
     const all=[],point=new T.Matrix4().makeScale(0,0,0),old=renderer.getRenderTarget();
     root.traverse(o=>{if(o.isInstancedMesh&&!o.count)all.push({o,visible:o.visible,mask:o.layers.mask})});
     for(const {o} of all){o.setMatrixAt(0,point);o.count=1;o.visible=true;o.layers.set(layers.realistic);o.instanceMatrix.needsUpdate=true}
     stage.children=[sun,probe,...all.map(a=>a.o)];camera.layers.set(layers.realistic);
     renderer.setRenderTarget(post.hdr);renderer.render(stage,camera);renderer.setRenderTarget(old);
     for(const {o,visible,mask} of all){o.count=0;o.visible=visible;o.layers.mask=mask}
     stage.children=[sun,probe];
   },
   update(r,dt,clearance,view){
     const step=r.t-time;
     frame.jump=r!==last||step<0||step>.3;frame.dt=frame.jump?0:Math.min(.1,step);
     last=r;time=r.t;
     Object.assign(frame,view);frame.r=r;frame.clearance=clearance;
     u.uTime.value=r.t;u.uTravel.value=r.d;u.uSea.value=+r.offshore;u.uRider.value.set(r.x,r.y,r.d,r.speed);
     if(!r.offshore){
       const {bands,sharpness,frequency,rate,roughness,lateral,longitudinal,height,left}=r.coast;
       u.uBands.value=bands;u.uShape.value.set(sharpness,frequency,rate,roughness);u.uCoast.value.set(lateral,longitudinal,height,left);
     }
     const near=frame.fp||frame.deathPOV||frame.pov?.065:.2;
     if(camera.near!==near||camera.far!==9000){camera.near=near;camera.far=9000;camera.updateProjectionMatrix()}
     camera.updateMatrixWorld();
     // The sky paints itself bit by bit and must not skip any of it.
     for(const part of [sky,terrain,craft,fluid,ocean,breaker,spray])if(!dry||part!==sky)part.update(frame);
     if(lit!==sky.version){
       const e=u.uSunE.value;lit=sky.version;light();sun.color.setRGB(e.x,e.y,e.z);
       if(r.offshore)air.color.setRGB(.15,.155,.20);else air.color.setRGB(.74,.78,.80);
     }
   },
   render(){
     camera.updateMatrixWorld();
     craft.cast(scene,camera);
     camera.layers.disableAll();camera.layers.enable(layers.shared);camera.layers.enable(layers.realistic);
     post.scene(scene,camera);
     const sprites=spray.draw(post,frame);
     post.finish(frame,sprites);
     // Drops on the lens refract the finished picture.
     camera.layers.set(layers.overlay);
     const auto=renderer.autoClear;renderer.autoClear=false;
     try{renderer.render(scene,camera)}finally{renderer.autoClear=auto}
   }
 };
}
export function makeRealistic(world){
 const steps=raise(world);let step;
 do step=steps.next();while(!step.done);
 return step.value;
}
