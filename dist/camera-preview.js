import {World} from './render.js';
import {Ride} from './ride.js';
import {ReplayView,replayCamera} from './replay.js';
import {sliders} from './settings.js';

// Reuse one small renderer across settings visits. Never orbit the live
// camera or advance the ride, a strike, or a recorded replay while editing.
let world;
function cameraPreview(ride,host,draft){
 let sample,view;
 return (profile,wide)=>{
   if(!world){
     world=new World(document.createElement('canvas'));
     world.renderer.setPixelRatio(1);
   }
   if(!sample){
     const base=ride?.crashAge<0?ride:new Ride(false,()=>{},112,{...draft,crowd:0});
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
 ['hit','Hit shot','Frames both riders during the brief slow-motion shot.'],
 ['replay','Replay','Sets the opening angle and zoom for wipeout replays.']
];
const controls=key=>sliders.filter(opt=>opt.camera===key).map(opt=>opt.key);
export function cameraPanel(options,scale){
 return '<div id="cameraViews" role="group" aria-label="Camera view">'+
   profiles.map(([key,label])=>'<button type="button" id="view-'+key+'" aria-controls="adjust-'+key+'" aria-pressed="'+(key==='cam')+'">'+label+'</button>').join('')+
   '</div><button type="button" class="wave-reset" id="reset-camera"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10a8 8 0 1 1 1.5 7M4 4v6h6"/></svg>Reset view</button>'+
   '<div id="cameraFrame"><div id="cameraScene" role="img" aria-label="Frozen preview of the selected camera"></div>'+
   '<p class="setting-note">Drag to orbit · Scroll to zoom</p></div>'+
   '<div id="cameraSliders">'+profiles.map(([key])=>
     '<fieldset id="adjust-'+key+'" aria-labelledby="view-'+key+'"'+(key==='cam'?'':' hidden')+'>'+
     controls(key).map(k=>scale(options.get(k))).join('')+'</fieldset>').join('')+
   '<p id="cameraNote" class="setting-note"></p></div>';
}

export function bindCamera(ride,draft,options,sync){
 const $=id=>document.getElementById(id);
 const pad=$('cameraScene'),draw=cameraPreview(ride,pad,draft);
 let profile='cam',drag=null,failed=false;
 for(const [key] of profiles)$('view-'+key).onclick=()=>{
   profile=key;
   for(const [k] of profiles){
     $('view-'+k).setAttribute('aria-pressed',k===key);
     $('adjust-'+k).hidden=k!==key;
   }
   preview();
 };
 $('reset-camera').onclick=()=>{
   for(const key of controls(profile))draft[key]=options.get(key).value;
   sync();
 };
 function move(suffix,value){
   const key=profile+suffix,{min,max}=options.get(key);
   draft[key]=Math.max(min,Math.min(max,Math.round(value)));
 }
 pad.onpointerdown=e=>{
   if(!e.isPrimary||e.button!==0)return;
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
   e.preventDefault();
   move('Zoom',draft[profile+'Zoom']-Math.sign(e.deltaY)*Math.ceil(Math.abs(e.deltaY)*.08));
   sync();
 };
 function preview(){
   if($('panel-camera').hidden)return;
   const disabled=profile==='hit'&&!$('cfg-follow-rider').checked&&!$('cfg-impact-camera').checked
     ?'Enable Follow hit rider or Impact camera in Visuals to use this view.'
     :profile==='replay'&&!$('cfg-replay').checked?'Enable Wipeout replay in Visuals to use this view.':'';
   $('cameraNote').textContent=disabled||profiles.find(([key])=>key===profile)[2];
   if(failed)return;
   try{draw(profile,!$('cfg-follow-rider').checked&&$('cfg-impact-camera').checked)}
   catch(err){
     failed=true;
     console.warn('Camera preview unavailable',err);
     pad.textContent='Preview unavailable. You can still adjust the sliders.';
   }
 }
 return preview;
}
