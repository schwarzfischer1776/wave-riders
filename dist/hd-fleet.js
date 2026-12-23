// High Seas in the realistic look: the player's boat and its driver, the
// other boats, and the helm as the driver sees it. The classic rigs give
// every position. This only decides what is drawn there.
import * as T from './three.module.js';
import {boat,glass,steering,boatMaterial,helm,helmGlass,helmWheel,wheel} from './hd-boat.js';
import {Skeleton,bone,kind} from './hd-figure.js';
import {Troupe} from './hd-skin.js';
const {min,max,sin,cos,sqrt,PI}=Math;
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),X=V(1,0,0);

// Bend an arm of the modelled lengths from the shoulder s to the wrist w.
const E=V(),D=V(),P=V(),F=V(),U=V();
function reach(k,side,s,w,pole){
 const a=.335,b=.287,d=min(a+b-.004,D.subVectors(w,s).length());D.normalize();
 const t=(a*a-b*b+d*d)/(2*d),h=sqrt(max(0,a*a-t*t));
 P.copy(pole).addScaledVector(D,-pole.dot(D)).normalize();E.copy(s).addScaledVector(D,t).addScaledVector(P,h);
 U.subVectors(E,s).normalize();D.subVectors(w,E).normalize();F.subVectors(D,U);
 k.put('upper',side,s,U,F);k.put('fore',side,E,D,F);
}
const e=X,n=V(...wheel.n),up=V().crossVectors(n,e),radial=V(),grip=V(),q=V(),r0=V(),r1=V(),pole=V(),turn=new T.Euler();
const hip=V(),knee=V(),ankle=V(),thigh=V(),shin=V(),bend=V(),toes=V(),socket=V(),wrist=V(),sole=V(0,.95,-.30);
// Where a hand holds the rim at angle a, and how it lies there.
function hold(k,side,o,radius,a,size=1){
 radial.copy(e).multiplyScalar(cos(a)).addScaledVector(up,sin(a));
 grip.copy(o).addScaledVector(radial,radius);
 // Fingers go around the far side, the palm faces the hub.
 r0.copy(n).multiplyScalar(-.93).addScaledVector(radial,-.28).addScaledVector(up,.10).normalize();r1.copy(radial).negate();
 grip.addScaledVector(r0,-.080*size).addScaledVector(radial,.024*size);
 k.put('hand',side,q.copy(grip).divideScalar(size),r0,r1);return grip;
}
// A driver at the wheel. angle is how far the wheel is turned.
export function sit(k,{angle=0,lean=0,yaw=0,roll=0,rise=0}={}){
 const {q:Q,p}=k,{pelvis,chest,head}=bone;
 Q[pelvis].setFromAxisAngle(X,.16);p[pelvis].set(.284,.612+rise,.478);
 Q[chest].setFromEuler(turn.set(.02+lean,yaw,roll,'YXZ'));
 p[chest].set(0,.12,0).applyQuaternion(Q[pelvis]).add(p[pelvis]).sub(q.set(0,.12,0).applyQuaternion(Q[chest]));
 Q[head].setFromEuler(turn.set(lean*.25+.02,yaw*1.6,roll*.35,'YXZ'));
 p[head].set(0,.545,0).applyQuaternion(Q[chest]).add(p[chest]).sub(q.set(0,.545,0).applyQuaternion(Q[head]));
 for(let i=0;i<2;i++){
   const s=i?-1:1,a=i?PI-.30+angle:.30+angle;
   hip.set(.101*s,-.041,0).applyQuaternion(Q[pelvis]).add(p[pelvis]);thigh.set(.13*s,.050-rise,-.99).normalize();knee.copy(hip).addScaledVector(thigh,.446);
   shin.set(.02*s,-.74,-.67).normalize();ankle.copy(knee).addScaledVector(shin,.446);bend.subVectors(thigh,shin);
   k.put('thigh',i,hip,thigh,bend);k.put('shin',i,knee,shin,bend);k.put('foot',i,ankle,sole,toes.set(.10*s,-.3,-.95));
   wrist.copy(hold(k,i,wheel0,wheel.r,a));
   reach(k,i,socket.set(.202*s,.422,0).applyQuaternion(Q[chest]).add(p[chest]),wrist,pole.set(.55*s,-.8,.25));
 }
 return k.derive();
}
const wheel0=V(...wheel.o);

// Red is the player's boat. The others are light or vivid, so that they
// show against a slate sea in time to steer clear.
const paints=[[.60,.020,.012],[.66,.64,.58],[.62,.30,.010],[.030,.33,.36],[.62,.16,.012],[.10,.27,.58],[.26,.44,.05]];
const seconds=[[.012,.020,.045],[.66,.64,.58],[.60,.020,.012],[.012,.020,.045],[.62,.36,.02]];

export function makeFleet({env,group,world,shared,own,plain,actor,sailor,look,cut,seen,water,self,afloat}){
 const dials={value:new T.Vector4(.3,.3,0,0)},still={uFade:{value:1},uDials:dials},colours=['aMain','aAccent'];
 const dip={value:0},make=(light,mode,more={})=>boatMaterial(env,shared,{...light,...still,...more},mode);
 const solid=make(own,0),pane=make(own,3);
 const hulls=[boat(1),boat(.5),boat(.2)],ship=new Troupe(group,hulls,1,solid,make(own,1,{uFade:dip}),colours),boats=new Troupe(group,hulls,24,solid,null,colours);
 const wheels=new Troupe(group,[steering(1),steering(.5)],24,solid,null,colours),panes=new Troupe(group,[glass(1),glass(.45)],24,pane,null,colours);
 for(const m of panes.meshes)m.renderOrder=3;
 // Drivers. The player's moves, the others share one pose.
 const captain=actor([0,1,2,3,4].map(sailor),{light:own}),crew=actor([1,2,3,4,5].map(sailor),{light:own,room:24,skeleton:sit(new Skeleton())});
 const suit=(l,vest)=>{l[7]=4;l[4]=l[5]=l[6]=l[8]=l[9]=l[10]=.011;l[6]=l[10]=.014;l[11]=1;l.set(vest,12);l[15]=0;return l};
 const mine=new Float32Array([.74,.070,.014,4,...seconds[0],0]),me=suit(look(0,0).slice(),paints[0]);
 const known=new Map(),of=id=>{
   let l=known.get(id);
   if(!l){
     if(known.size>200)known.clear();let s=Math.imul((id|0)+5,2654435761)>>>0;const R=n=>{s=Math.imul(s^s>>>15,2246822519)>>>0;return (s>>>8)%n};
     const main=paints[1+R(paints.length-1)];l={boat:new Float32Array([...main,R(4),...seconds[R(seconds.length)],0]),crew:suit(look((id|0)*7+3,1).slice(),paints[1+R(paints.length-1)])};known.set(id,l);
   }
   return l;
 };
 const spin=new T.Matrix4(),hub=new T.Matrix4(),place=new T.Matrix4(),axis=V(...wheel.n),centre=V();
 const fit=(rig,angle)=>spin.copy(rig).multiply(hub.makeRotationAxis(axis,angle).setPosition(wheel0));

 // The driver's own view, in the lens space of the classic props.
 const root=world.camera.getObjectByName('First-person controls'),cabin=root.children[1],[deck,screen,rimRig]=cabin.children,near=1.27;
 const lens=new T.Matrix4(),drawn=new T.Matrix4(),scale=V(),zero=V(),fixed=make(plain,2);
 let view=null;
 function build(){
   const g=sailor(0),{fore,wrist,hand,left}=bone,arm=v=>v===fore||v===wrist||v===hand,one=(g,m)=>new Troupe(group,[g],1,m,null,colours);
   const sheet=one(helmGlass(),make(plain,3));for(const m of sheet.meshes)m.renderOrder=5;
   const arms=actor([cut(g,(v,k)=>k===kind.skin&&(arm(v)||arm(v-left)))],{light:own,mode:2,more:{uReal:{value:captain.skeleton.data},uRig:{value:world.hero[1].matrix}}});
   for(const m of arms.meshes)m.renderOrder=4;
   const still=arms.skeleton;for(let i=0;i<bone.count;i++)still.data[8*i+3]=1;
   // Only forearms and hands are posed, so nothing else may pull on them.
   for(const b of [fore,wrist,hand]){still.piece[b]=1;still.piece[b+left]=2}
   return {body:one(helm(),fixed),wheel:one(helmWheel(),fixed),sheet,arms};
 }
 const on=()=>seen,show=(t,m,l)=>{t.begin();t.add(0,m,l);t.end(on)};
 function drive(camera,r){
   const on=root.visible&&cabin.visible;
   if(!on){if(view)for(const k in view)view[k].hide();return}
   view??=build();
   lens.compose(zero,root.quaternion,root.scale).premultiply(place.makeScale(near,near,near)).premultiply(camera.matrixWorld);
   for(const m of [deck,screen,rimRig])m.updateMatrix();
   show(view.body,drawn.multiplyMatrices(lens,deck.matrix),mine);show(view.sheet,drawn.multiplyMatrices(lens,screen.matrix),mine);
   show(view.wheel,drawn.multiplyMatrices(lens,rimRig.matrix),mine);
   // Hands on the rim. The classic wheel faces the eye squarely.
   const k=view.arms.skeleton,size=1.10;
   for(let i=0;i<2;i++){
     const s=i?-1:1,a=i?PI-.74:.74;
     radial.set(cos(a),sin(a),0);grip.copy(radial).multiplyScalar(.202);
     r0.set(-.34*s,.30,-.86).normalize();r1.copy(radial).negate();
     grip.addScaledVector(r0,-.080*size).addScaledVector(radial,.026*size);grip.z+=.012;
     k.put('hand',i,q.copy(grip).divideScalar(size),r0,r1);
     U.set(-.30*s,.72,-.62).normalize();k.put('fore',i,q.addScaledVector(U,-.287),U,F.set(-.6*s,.8,0));
   }
   k.derive();show(view.arms,drawn.scale(scale.setScalar(size)),me);
 }
 const all=[ship,boats,wheels,panes,captain,crew],detail=l=>l<2?0:l<4?1:2;let casting=0;const mineToo=()=>casting,near2=i=>i<2?seen|water:seen,near3=i=>i<3?seen|water:seen;
 return {
   hide(){for(const t of all)t.hide();if(view)for(const k in view)view[k].hide()},
   // Returns the player's boat, the middle of the shadow maps.
   pose(r,camera,level,visible,float){
     const rig=world.hero[1],pilot=rig.children[1];rig.updateMatrix();
     for(const t of all)t.begin();
     dials.value.set(min(1,r.speed/62),min(1,.25+.6*(r.speed/57)+.12*(r.air>0?1:0)),r.t,0);
     const angle=-.95*(r.steer||0),lift=.035*min(1,(r.air||0)*.4);
     sit(captain.skeleton,{angle,lean:(pilot.rotation.x+.102)*.9,yaw:pilot.rotation.y,roll:pilot.rotation.z,rise:lift});
     centre.copy(rig.position);centre.y+=.5;
     const riding=!(r.crashAge>=0),l=level(centre),mask=rig.visible?seen:0;let wet=false;
     if(riding){
       const d=detail(l);ship.add(d,rig.matrix,mine);captain.add(min(4,l),rig.matrix,me);
       if(mask&&d<2){wheels.add(d,fit(rig.matrix,angle),mine);panes.add(d,rig.matrix,mine)}
       dip.value=1;wet=rig.visible&&float(centre,2.6);
     }
     const pool=world.others[1];let i=0;
     for(const o of r.traffic){
       const z=r.d-o.s;if(z>9||z<-185||Math.abs(o.x-r.x)>155)continue;
       const item=pool[i++];if(!item?.visible)continue;
       const m=item.children[0];if(m.layers.mask!==2)m.layers.mask=2;
       centre.copy(item.position);centre.y+=.5;if(!visible(centre,3))continue;
       item.updateMatrix();const L=of(o.id??o.skin),k=level(centre),d=detail(k);
       boats.add(d,item.matrix,L.boat);crew.add(max(0,min(4,k-1)),item.matrix,L.crew);
       if(d<2){wheels.add(d,fit(item.matrix,0),L.boat);panes.add(d,item.matrix,L.boat)}
     }
     casting=mask|self|afloat;ship.end(mineToo,wet);captain.end(mineToo);boats.end(near2);crew.end(near3);wheels.end(on);panes.end(on);
     drive(camera,r);
     return riding?rig:null;
   }
 };
}
