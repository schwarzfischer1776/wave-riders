import * as T from './three.module.js';
import {ReplayView,replayEvents,replayCamera} from './replay.js';

const $=id=>document.getElementById(id);
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const views=[replayCamera().angle,{yaw:.39,pitch:.51},{yaw:0,pitch:1.52},{yaw:-1.42,pitch:.25}];
const labels={'board-body':'Board strike','body-board':'Board impact','body-body':'Rider collision',
 'board-board':'Board clash',wave:'Swallowed',boat:'Boat collision'};

export function replayControls(close){
 const root=$('review'),timeline=$('timeline'),pin=$('contactPin'),dot=new T.Vector3();
 const cameras=[...root.querySelectorAll('[data-camera]')];
 const povButton=cameras[views.length];
 const options={view:new ReplayView(),angle:{yaw:0,pitch:0},zoom:1,pov:false};
 let closest=.64;
 let clip,world,position,playing=false,frame=0,last,hold=0,drag=null,events=[],current=null,selected=null;
 function describe(h){
   if(h===current)return;
   current=h;
   const part=({arm:'shoulder',leg:'hip'})[h.part]??h.part;
   const side=h.side<0?'left ':h.side>0?'right ':'';
   $('reviewName').textContent=h.boardArm||h.bodyArm?(h.glance?'Arm graze':'Arm strike'):h.armClash?'Arm contact':h.boardKick?'Board kick':h.glance?'Board graze':h.kind==='secondary'?'Joint failure':h.secondary?'Rider collision':labels[h.kind];
   $('reviewParts').textContent=h.kind==='secondary'?(h.own?'Your ':'Their ')+side+part:
     h.kind==='wave'?'Breaking wave against your legs':
     h.kind==='boat'?'Hull contact · estimated midpoint':'Your '+h.playerPart+' · Their '+h.otherPart;
   const load=h.shoulderG??h.otherShoulderG??h.g;
   $('reviewForce').textContent=h.glance?'No damage':load==null?'':load.toFixed(1)+' g'+
     (h.shoulderG?' · Your shoulder':h.otherShoulderG?' · Their shoulder':h.boardKick?' · Their board':'');
 }
 function display(){
   const {view}=options;
   const mark=selected??events.findLast(e=>e.time<=position+1e-6)??clip.impact;
   describe(mark);view.inspection=mark;
   const r=view.sample(clip,position);
   world.draw(r,0,options.pov,options);
   const delta=position-clip.impact.time;
   timeline.value=position-clip.start;
   const atHit=Math.abs(delta)<.0001;
   $('reviewTime').textContent=atHit?'Impact':(delta<0?'−':'+')+Math.abs(delta).toFixed(3)+' s';
   $('reviewTime').classList.toggle('at-impact',atHit);
   timeline.setAttribute('aria-valuetext',atHit?'Impact':Math.abs(delta).toFixed(3)+' seconds '+(delta<0?'before':'after')+' impact');
   timeline.style.setProperty('--played',(position-clip.start)/Math.max(.0001,clip.end-clip.start)*100+'%');
   const point=mark.point;
   pin.classList.toggle('graze',!!mark.glance);
   dot.set(point.x,point.y,r.d-point.s).project(world.camera);
   pin.hidden=Math.abs(position-mark.time)>.045||!(Math.abs(dot.x)<=1&&Math.abs(dot.y)<=1&&Math.abs(dot.z)<=1);
   pin.style.left=(dot.x+1)*50+'%';pin.style.top=(1-dot.y)*50+'%';
 }
 function setCamera({angle,zoom=1,pov=false}){
   drag=null;
   options.angle={...angle};options.zoom=zoom;options.pov=pov;
   root.classList.toggle('clear-view',false);
   pad.title=(pov?'Drag to look around':'Drag to orbit')+' · Scroll to zoom · Tap to hide controls';
   // A saved 160% view is slightly closer than the normal wheel limit.
   closest=Math.min(.64,zoom);
   cameras.forEach((b,i)=>b.setAttribute('aria-pressed',String(b===povButton?pov:
     !pov&&views[i].yaw===angle.yaw&&views[i].pitch===angle.pitch)));
   display();
 }
 function select(index){
   if(index===views.length){
     if(povButton&&!povButton.hidden)setCamera({angle:{yaw:0,pitch:0},pov:true});
   }else setCamera({angle:views[index]});
 }
 function cycleCamera(){
   const count=views.length+Number(!!povButton&&!povButton.hidden);
   select((cameras.findIndex(b=>b.getAttribute('aria-pressed')==='true')+1)%count);
 }
 function tick(now){
   if(!playing)return;
   if(world.skip(now)){frame=requestAnimationFrame(tick);return}
   const step=clamp((now-last)/1000,0,.1)*Number($('reviewRate').value);last=now;
   if(now>=hold){
     const next=Math.min(clip.end,position+step);
     if(position<clip.impact.time&&next>=clip.impact.time){
       position=clip.impact.time;hold=now+450;
     }else position=next;
     display();
     if(position>=clip.end&&now>=hold){play(false);return}
   }
   frame=requestAnimationFrame(tick);
 }
 function play(value){
   cancelAnimationFrame(frame);playing=value;hold=0;
   if(playing){
     selected=null;
     if(position>=clip.end)position=clip.start;
     last=performance.now();frame=requestAnimationFrame(tick);
   }
   const end=position>=clip.end;
   $('reviewPlay').setAttribute('aria-label',playing?'Pause replay':end?'Play again':'Play replay');
   $('reviewPlay').querySelector('use').setAttribute('href',playing?'#stop':end?'#again':'#play');
 }
 function seek(time,event=null){
   selected=event;position=clamp(time,clip.start,clip.end);play(false);display();
 }
 function open(c,w,back,coast,fp=false){
   clip=c;world=w;root.hidden=false;
   const h=c.impact;
   events=replayEvents(c);
   $('reviewBack').textContent=back;
   $('reviewEvent').hidden=events.length<2;
   timeline.max=Math.max(.0001,c.end-c.start);
   $('reviewTrack').style.setProperty('--impact',100*clamp((h.time-c.start)/timeline.max,0,1)+'%');
   for(const tick of root.querySelectorAll('.event-tick'))tick.remove();
   for(const event of events){
     if(event===h)continue;
     const tick=document.createElement('span');tick.className=event.glance?'event-tick graze':'event-tick';
     tick.style.left=100*(event.time-c.start)/timeline.max+'%';
     $('reviewTrack').append(tick);
   }
   position=Math.max(c.start,h.time-.92);
   const sea=c.frames[0].offshore;
   if(povButton)povButton.hidden=sea;
   const fell=c.frames.some(frame=>frame.t>=h.time&&frame.crashAge>=0);
   if(povButton&&!sea&&fp&&(fell?coast?.povFall:coast?.povHit))select(views.length);
   else setCamera(replayCamera(sea?undefined:coast));
   play(true);$('reviewPlay').focus({preventScroll:true});
 }
 function exit(){
   play(false);root.hidden=true;drag=null;
   options.view.group.clear();options.view.effects.length=0;events=[];selected=current=clip=world=null;
   close();
 }
 function step(direction){
   let time=direction>0?clip.end:clip.start;
   for(const a of clip.frames){
     if((a.t-position)*direction>1e-6&&(a.t-time)*direction<0)time=a.t;
   }
   for(const {time:hit} of events)if((hit-position)*direction>1e-6&&(hit-time)*direction<0)time=hit;
   seek(time);
 }
 function nextEvent(){
   // Distinct joints can yield in the same solver step. Cycle their
   // pins separately, even though the playhead stays on that frame.
   const index=position<events[0].time?0:(events.indexOf(current)+1)%events.length;
   const event=events[index];seek(event.time,event);
 }
 function key(e){
   if(e.target.tagName==='SELECT'&&!['Escape','KeyV'].includes(e.code))return;
   const actions={Escape:exit,KeyV:exit,Space:()=>play(!playing),KeyP:()=>play(!playing),
     ArrowLeft:()=>step(-1),ArrowRight:()=>step(1),Home:()=>seek(clip.start),End:()=>seek(clip.end),
     KeyN:nextEvent,KeyI:()=>seek(clip.impact.time),KeyC:cycleCamera,KeyH:toggleControls};
   const fn=actions[e.code];
   if(fn){e.preventDefault();if(!e.repeat||e.code.startsWith('Arrow'))fn()}
 }
 cameras.forEach((b,i)=>b.onclick=()=>select(i));
 $('reviewBack').onclick=exit;
 $('reviewPlay').onclick=()=>play(!playing);
 $('reviewRate').onchange=()=>$('reviewPlay').focus({preventScroll:true});
 $('reviewImpact').onclick=()=>seek(clip.impact.time);
 $('reviewEvent').onclick=nextEvent;
 $('reviewPrev').onclick=()=>step(-1);$('reviewNext').onclick=()=>step(1);
 timeline.oninput=()=>seek(clip.start+Number(timeline.value));
 const pad=$('reviewOrbit');
 function toggleControls(){
   const hidden=root.classList.toggle('clear-view');
   if(hidden)pad.focus({preventScroll:true});
   else $('reviewPlay').focus({preventScroll:true});
 }
 pad.onpointerdown=e=>{
   drag={x:e.clientX,y:e.clientY,...options.angle};
   pad.setPointerCapture(e.pointerId);
 };
 pad.onpointermove=e=>{
   if(!drag)return;
   if(!drag.moved&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<4)return;
   drag.moved=true;
   const yaw=drag.yaw+(e.clientX-drag.x)*.008,pitch=drag.pitch+(e.clientY-drag.y)*.007;
   options.angle.yaw=options.pov?clamp(yaw,-1.7,1.7):yaw;
   options.angle.pitch=options.pov?clamp(pitch,-1.35,1.35):clamp(pitch,-.1,1.55);
   if(!options.pov)cameras.forEach(b=>b.setAttribute('aria-pressed','false'));
   display();
 };
 pad.onpointerup=()=>{
   if(drag&&!drag.moved)toggleControls();
   drag=null;
 };
 pad.onlostpointercapture=pad.onpointercancel=()=>drag=null;
 pad.onwheel=e=>{e.preventDefault();options.zoom=clamp(options.zoom*Math.exp(e.deltaY*.001),closest,1.8);display()};
 return {open,key,display,pause:()=>play(false)};
}
