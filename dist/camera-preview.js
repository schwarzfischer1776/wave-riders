import {World} from './render.js';
import {Ride} from './ride.js';
import {ReplayView,replayCamera} from './replay.js';
import {sliders,coastDefaults,realisticDefaults} from './settings.js';
import {advanceShot,shotDuration} from './follow.js';

// Give every preview the same approach, regardless of the live course,
// loadout, or replay. Only camera settings carry across. Fixed steps
// keep the board landing on the same rail on every display.
export function shotDemo(draft,fall=false,pov=false){
 const ride=new Ride(false,()=>{},112,{crowd:0,amplitudeM:1.5,roughness:10,width:100,barrelSpeed:0,shake:0,realistic:draft.realistic});
 for(const {camera,key} of sliders)if(camera)ride.options[key]=draft[key];
 ride.goreEnabled=false;ride.speed=18;
 ride.traffic=[{id:1,skin:1,x:ride.x+(fall?-.17:.38),s:fall?3.86:3.3,yaw:0,v:11,deflect:0}];
 ride.advanceRider=(o,h)=>{o.s+=o.v*h};
 if(!fall)Object.assign(ride,{y:ride.y+1.5,air:1.5,airMax:1.5,airtime:.3,grip:0,vy:-2,pitch:.08,roll:.16,bank:-.16});
 let carry=0;
 return {ride,duration:fall?2.2:.60+shotDuration(draft,pov),
   step(delta,follow,wide){
     const rate=advanceShot(ride,delta,follow,wide,pov);
     carry+=delta*rate;
     while(carry>=1/120){ride.tick(1/120,{});carry-=1/120}
     return rate;
   }};
}

// Reuse one small renderer across settings visits. Never orbit the live
// camera or advance the ride, a strike, or a recorded replay while editing.
let world,building;
function cameraPreview(ride,host,draft){
 let sample,view,shape;
 return (profile,wide)=>{
   if(!world){
     world=new World(document.createElement('canvas'));
     world.renderer.setPixelRatio(1);
   }
   // The realistic look takes a moment to build. Come back when it is there.
   if(draft.realistic&&!world.ready(false)){
     host.textContent='Building the ocean';
     return building??=world.warm(false,draft,ms=>new Promise(ok=>setTimeout(ok,ms))).finally(()=>building=null);
   }
   world.setLook(draft.realistic?'realistic':'classic');
   // The two looks break different waves. Never show one on the other.
   if(!sample||shape!==!!draft.realistic){
     shape=!!draft.realistic;
     const base=ride?.crashAge<0&&!!ride.options.realistic===shape?ride:new Ride(false,()=>{},112,{...draft,crowd:0});
     sample=Object.assign(Object.create(base),{options:draft,traffic:[],strikes:[],armLosses:[],
       entries:[],goreEnabled:false,water:{particles:[]}});
   }
   if(world.canvas.parentNode!==host)host.replaceChildren(world.canvas);
   const aspect=innerWidth/innerHeight,w=Math.round(Math.min(960,640*aspect)),h=Math.round(w/aspect);
   if(world.canvas.width!==w||world.canvas.height!==h){
     world.renderer.setSize(w,h,false);
     world.camera.aspect=w/h;
     world.camera.updateProjectionMatrix();
   }
   const r=sample,replay=profile==='replay';
   r.review=replay;
   const other={x:r.x+(replay?.15:1.3),s:r.d+(replay?2.35:-.75),skin:1,yaw:replay?0:-.19};
   r.traffic=profile==='cam'?[]:[other];
   world.prev=null;
   if(profile==='pov'){
     world.draw(r,0,true,null,'chase');
     return;
   }
   if(!replay){
     world.draw(r,0,false,null,profile==='cam'?'chase':wide?'wide':'hit');
     world.prev=null;
     return;
   }
   view??=new ReplayView();
   view.ride=r;view.target=other;view.offset=0;
   const x=(r.x+other.x)/2,s=(r.d+other.s)/2;
   view.impact={kind:'board-board',point:{x,s,y:r.surface(x,s,r.t)+.1}};
   world.draw(r,0,false,{view,...replayCamera(draft)});
 };
}

const profiles=[
 ['cam','Chase','Distance moves the camera. Zoom changes the lens.'],
 ['hit','Hit shot','Drag to orbit both riders. Scroll to adjust the lens.'],
 ['replay','Replay','Sets the opening angle and zoom for wipeout replays.'],
 ['pov','POV','0% steadies the horizon. 100% follows every roll.']
];
const controls=key=>sliders.filter(opt=>opt.camera===key).map(opt=>opt.key);
export function cameraPanel(options,scale){
 function fields(profile){
   const list=controls(profile).map(k=>options.get(k));
   if(profile==='hit')return '<div id="motion-settings">'+list.filter(o=>o.timing).map(scale).join('')+
     '</div><div id="framing-settings" hidden>'+list.filter(o=>!o.timing).map(scale).join('')+'</div>';
   if(profile==='pov')return list.map(o=>scale(o)+(o.toggle?'<p class="setting-note">'+o.hint+'</p>':'')).join('');
   return list.map(scale).join('');
 }
 return '<div id="cameraViews" role="group" aria-label="Camera view">'+
   profiles.map(([key,label])=>'<button type="button" id="view-'+key+'" aria-controls="adjust-'+key+'" aria-pressed="'+(key==='cam')+'">'+label+'</button>').join('')+
   '</div><div id="cameraTools"><div id="shotSections" role="group" aria-label="Hit shot settings" hidden>'+
   '<button type="button" id="shot-motion" aria-controls="motion-settings" aria-pressed="true">Motion</button>'+
   '<button type="button" id="shot-framing" aria-controls="framing-settings" aria-pressed="false">Framing</button></div>'+
   '<button type="button" class="wave-reset" id="reset-camera" aria-label="Reset view" title="Reset this camera view"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10a8 8 0 1 1 1.5 7M4 4v6h6"/></svg><span>Reset view</span></button></div>'+
   '<div id="cameraFrame"><div id="cameraScene" role="img" aria-label="Preview of the selected camera"></div>'+
   '<div id="shot-player" hidden><button type="button" id="shot-play">Play shot</button><button type="button" id="fall-play" hidden>Play fall</button>'+
   '<progress id="shot-progress" max="1" value="0" aria-label="Sample playback"></progress><span id="shot-rate"></span></div>'+
   '<p id="cameraDrag" class="setting-note">Drag to orbit · Scroll to zoom</p></div>'+
   '<div id="cameraSliders">'+profiles.map(([key])=>
     '<fieldset id="adjust-'+key+'" aria-labelledby="view-'+key+'"'+(key==='cam'?'':' hidden')+'>'+
     fields(key)+'</fieldset>').join('')+
   '<p id="cameraNote" class="setting-note"></p></div>';
}

export function bindCamera(ride,draft,options,sync){
 const $=id=>document.getElementById(id);
 const pad=$('cameraScene'),draw=cameraPreview(ride,pad,draft);
 const play=$('shot-play'),fall=$('fall-play'),progress=$('shot-progress'),rate=$('shot-rate');
 let profile='cam',drag=null,failed=false,motion=true,frame=0,later;
 function section(useMotion){
   motion=useMotion;
   $('shot-motion').setAttribute('aria-pressed',motion);
   $('shot-framing').setAttribute('aria-pressed',!motion);
   $('motion-settings').hidden=!motion;
   $('framing-settings').hidden=motion;
   preview();
 }
 $('shot-motion').onclick=()=>section(true);
 $('shot-framing').onclick=()=>section(false);
 for(const [key] of profiles)$('view-'+key).onclick=()=>{
   profile=key;
   drag=null;
   $('shotSections').hidden=key!=='hit';
   $('shot-player').hidden=key!=='hit'&&key!=='pov';
   fall.hidden=key!=='pov';
   $('cameraDrag').hidden=key==='pov'||key==='hit';
   pad.classList.toggle('helmet',key==='pov');
   for(const [k] of profiles){
     $('view-'+k).setAttribute('aria-pressed',k===key);
     $('adjust-'+k).hidden=k!==key;
   }
   preview();
 };
 $('reset-camera').onclick=()=>{
   const base=draft.realistic?realisticDefaults:coastDefaults;
   for(const key of controls(profile))draft[key]=base[key];
   sync();
 };
 function move(suffix,value){
   const key=profile+suffix,{min,max}=options.get(key);
   draft[key]=Math.max(min,Math.min(max,Math.round(value)));
 }
 pad.onpointerdown=e=>{
   if(!e.isPrimary||e.button!==0||profile==='pov')return;
   drag={x:e.clientX,y:e.clientY,yaw:draft[profile+'Yaw'],pitch:draft[profile+'Pitch']};
   pad.setPointerCapture(e.pointerId);
 };
 pad.onpointermove=e=>{
   if(!drag||!pad.hasPointerCapture(e.pointerId))return;
   move('Yaw',drag.yaw+(e.clientX-drag.x)*.5);
   move('Pitch',drag.pitch+(e.clientY-drag.y)*.4);
   sync();
 };
 pad.onlostpointercapture=pad.onpointercancel=pad.onpointerup=()=>drag=null;
 pad.onwheel=e=>{
   if(profile==='pov')return;
   e.preventDefault();
   move('Zoom',draft[profile+'Zoom']-Math.sign(e.deltaY)*Math.ceil(Math.abs(e.deltaY)*.08));
   sync();
 };
 function stop(){
   if(frame)cancelAnimationFrame(frame);
   frame=0;
   play.classList.remove('playing');fall.classList.remove('playing');
   play.textContent=profile==='pov'?'Play hit':'Play shot';fall.textContent='Play fall';
 }
 function unavailable(err){
   stop();failed=true;play.disabled=fall.disabled=true;
   console.warn('Camera preview unavailable',err);
   pad.textContent='Preview unavailable. You can still adjust the sliders.';
 }
 function animate(button){
   if(later)return;
   if(button.classList.contains('playing')){preview();return}
   stop();
   const pov=profile==='pov',follow=$('cfg-follow-rider').checked,wide=$('cfg-impact-camera').checked;
   const demo=shotDemo(draft,button===fall,pov);
   world.followRider=follow;world.impactCamera=wide;
   button.classList.add('playing');button.textContent='Stop';
   let elapsed=0,previous;
   function run(now){
     if(!pad.isConnected||document.body.dataset.state!=='settings'||$('panel-camera').hidden){stop();return}
     const delta=Math.min(.09,Math.max(0,(now-(previous??now))*.001));
     previous=now;elapsed+=delta;
     try{
       const speed=demo.step(delta,follow,wide);
       world.draw(demo.ride,delta*speed,pov);
       rate.textContent=Math.round(100*speed)+'%';
       progress.value=elapsed/demo.duration;
       if(elapsed>=demo.duration){stop();return}
       frame=requestAnimationFrame(run);
     }catch(err){unavailable(err)}
   }
   frame=requestAnimationFrame(run);
 }
 play.onclick=()=>animate(play);fall.onclick=()=>animate(fall);
 function preview(){
   stop();
   if(!pad.isConnected||$('panel-camera').hidden)return;
   progress.value=0;
   const enabled=$('cfg-follow-rider').checked||profile!=='pov'&&$('cfg-impact-camera').checked;
   rate.textContent=(draft.hitSlow&&enabled?draft.hitSpeed:100)+'%';
   const disabled=profile==='pov'&&!draft.povFall?'Enable Stay in POV on wipeouts to preview head rotation.':
     profile==='hit'&&!$('cfg-follow-rider').checked&&!$('cfg-impact-camera').checked
     ?'Enable Follow hit rider or Impact camera in Visuals to use this view.'
     :profile==='replay'&&!$('cfg-replay').checked?'Enable Wipeout replay in Visuals to use this view.':'';
   $('cameraNote').textContent=disabled||(profile==='hit'&&motion?
     'Longer easing makes the move gentler. Lower camera movement keeps the view closer to you.':profiles.find(([key])=>key===profile)[2]);
   if(failed||later)return;
   try{later=draw(profile,!$('cfg-follow-rider').checked&&$('cfg-impact-camera').checked)?.then(()=>{later=null;preview()},unavailable)}
   catch(err){unavailable(err)}
 }
 return preview;
}
