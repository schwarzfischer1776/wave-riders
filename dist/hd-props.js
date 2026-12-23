// The rider's own view: forearms, hands, front knee and the nose of the
// board. The classic props in pov.js place them in front of the lens.
import * as T from './three.module.js';
import {Skeleton,bone,kind} from './hd-figure.js';
const {min}=Math;

// Part of a surfer: the same vertices, fewer triangles. The open end of
// a limb lies outside the picture, so back faces are never seen.
export function cut(g,test){
 const out=new T.BufferGeometry(),I=g.index.array,part=g.attributes.trait.array,bones=g.attributes.bones.array,idx=[];
 for(const k in g.attributes)out.setAttribute(k,g.attributes[k]);
 const ok=v=>test(bones[4*v],Math.round(part[4*v+2]/20));
 for(let t=0;t<I.length;t+=3)if(ok(I[t])&&ok(I[t+1])&&ok(I[t+2]))idx.push(I[t],I[t+1],I[t+2]);
 out.setIndex(new T.BufferAttribute(I instanceof Uint32Array?Uint32Array.from(idx):Uint16Array.from(idx),1));
 out.userData.cull=true;return out;
}
export function makeProps({world,actor,own,shape,sleeves,look,rider,seen}){
 const root=world.camera.getObjectByName('First-person controls'),[surf]=root.children;
 const V=()=>new T.Vector3(),named=n=>surf.children.filter(o=>o.name===n);
 const nose=named('Shortboard nose')[0],knee=named('Front knee')[0],fores=named('Forearm').reverse(),hands=named('Balancing hand').reverse();
 const lens=new T.Matrix4(),local=new T.Matrix4(),scale=V(),zero=V(),o=V(),y=V(),f=V(),a=V(),b=V(),up=V().set(0,1,0),down=V().set(0,-1,0);
 const fade={value:1},real={uReal:{value:rider.data},uRig:{value:world.hero[0].matrix},uFade:fade};
 const classic=m=>{if(!m.layers.isEnabled(1))m.layers.mask=2};
 let set=null;
 // Built for the first ride in first person.
 function build(){
   const g=shape(0,0),plain=shape(0,1),{fore,wrist,hand,left,thigh,shin}=bone,arm=v=>v===fore||v===wrist||v===hand;
   const make=(test,s,from=g)=>actor([cut(from,test)],{skeleton:s,light:own,mode:2,more:real});
   const still=new Skeleton();for(let i=0;i<bone.count;i++)still.data[8*i+3]=1;
   const arms=make((v,k)=>k===kind.skin&&(arm(v)||arm(v-left)),new Skeleton(),sleeves()),leg=make((v,k)=>k<2&&(v===thigh||v===shin),new Skeleton());
   const deck=make((v,k)=>k>=kind.board&&k<kind.rubber,still,plain);
   for(const t of [arms,leg,deck])for(const m of t.meshes)m.renderOrder=4;
   return {arms,leg,deck,all:[arms,leg,deck]};
 }
 const on=()=>seen,show=(t,m)=>{t.begin();if(m)t.add(0,m,look);t.end(on)};
 const drawn=new T.Matrix4();
 return {
   pose(frame,camera){
     root.traverse(classic);
     if(!root.visible||!surf.visible){if(set)for(const t of set.all)t.hide();return}
     set??=build();
     const {arms,leg,deck}=set;fade.value=nose.material.opacity??1;world.hero[0].updateMatrix();
     lens.compose(zero,root.quaternion,root.scale).premultiply(camera.matrixWorld);
     // Hands and forearms share one skin. The wrist sits where the classic
     // hand does, the elbow a true forearm's length behind it. The classic
     // props meet at up to 85 degrees, sideways. A wrist gives about 25, so
     // hand and forearm both turn until it is no more than that.
     const size=1.08*hands[0].scale.x,k=arms.skeleton;
     for(let i=0;i<2;i++){
       const s=i?-1:1,H=hands[i],F=fores[i],q=bone.left*i,gone=H.visible?1+i:-1;
       k.piece[bone.fore+q]=k.piece[bone.wrist+q]=k.piece[bone.hand+q]=gone;
       if(gone<0)continue;
       o.copy(H.position).divideScalar(size);
       y.set(-.696*s,.045,-.718).normalize().applyQuaternion(H.quaternion);f.copy(down).applyQuaternion(H.quaternion);a.copy(up).applyQuaternion(F.quaternion);
       const bend=y.angleTo(a),excess=bend-min(bend,.30+.12*bend);b.crossVectors(y,a).normalize();
       y.applyAxisAngle(b,.6*excess);f.applyAxisAngle(b,.6*excess);a.applyAxisAngle(b,-.4*excess);
       k.put('hand',i,o,y,f);o.addScaledVector(a,-.287);k.put('fore',i,o,a,f.set(-.6*s,.8,0));
     }
     k.derive();show(arms,drawn.copy(lens).scale(scale.setScalar(size)));
     if(knee.visible){
       const t=leg.skeleton,big=1.25*knee.scale.x;knee.updateMatrix();
       o.copy(knee.position).divideScalar(big);
       a.set(-.092,.11,-.185).applyMatrix4(local.copy(knee.matrix).setPosition(0,0,0)).normalize();b.set(-.055,-.26,-.04).applyMatrix4(local).normalize();
       f.subVectors(a,b);t.piece[bone.thigh]=t.piece[bone.shin]=1;
       t.put('shin',0,o,b,f);t.put('thigh',0,o.addScaledVector(a,-.446),a,f);t.derive();
       show(leg,drawn.copy(lens).scale(scale.setScalar(big)));
     }else show(leg,null);
     nose.updateMatrix();
     show(deck,drawn.multiplyMatrices(lens,nose.matrix).multiply(local.makeTranslation(0,-1.085,.0075)).scale(scale.setScalar(1.1)));
   }
 };
}
