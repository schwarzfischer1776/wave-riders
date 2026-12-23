import {coastDefaults,realisticDefaults,lookOptions,lensOf,coastOptions,sliders,sliderValue,sliderPosition,simulationCount,waveSizes,carveBank,vibrationRamp} from './settings.js';
import {Ride} from './ride.js';
import {createRecords} from './records.js';
import {drawWavePreview} from './preview.js';
import {cameraPanel,bindCamera} from './camera-preview.js';
import {SurfSound} from './sound.js';
import {World} from './render.js';
import {ReplayBuffer} from './replay.js';
import {replayControls} from './review.js';
import {advanceShot} from './follow.js';

const $=id=>document.getElementById(id);
const audio=new SurfSound(),panel=$('panel'),hud=$('hud'),menu=$('menu'),touch=matchMedia('(any-pointer:coarse)').matches;
const load=(key)=>{try{return localStorage.getItem('wr.'+key)}catch{return null}};
const save=(key,value)=>{try{localStorage.setItem('wr.'+key,value)}catch{}};
let state='menu',offshore=location.hash==='#high-seas',fp=false,muted=load('muted')==='1',recordWarning=false;
let world,r,frame=0,last=0,toastUntil=0,noticeTimer,fromHelp='menu',oldBest=0;
let coast=coastDefaults,settingsOrigin='menu';
// The look changes the picture and, on Coast, the shape of the breaking
// wave. Each look remembers its own chase camera.
let look=load('look')==='realistic'?'realistic':'classic',loading=false,away=false;
const lenses={classic:lensOf(coastDefaults),realistic:lensOf(realisticDefaults)};
let replayEnabled=load('replay')!=='0',impactCamera=load('impactCamera')!=='0',goreEnabled=load('gore')!=='0';
let followRider=load('followRider')!=='0';
const tape=new ReplayBuffer(),review=replayControls(endReview);
function setReplayEnabled(enabled){
 if(!enabled||!replayEnabled){tape.clear();tape.last=r?.lastImpact}
 if(enabled&&!replayEnabled&&r&&!waiting&&!r.over)tape.capture(r);
 replayEnabled=enabled;save('replay',+enabled);
}
function setImpactCamera(enabled){
 impactCamera=enabled;save('impactCamera',+enabled);
 if(world)world.impactCamera=enabled;
}
function setFollowRider(enabled){
 followRider=enabled;save('followRider',+enabled);
 if(world)world.followRider=enabled;
}
function setGoreEnabled(enabled){
 goreEnabled=enabled;save('gore',+enabled);
 if(r)r.goreEnabled=enabled;
}
function watch(){
 if(!replayEnabled||!tape.clip)return;
 const over=state==='over';
 switchState('review');hud.hidden=true;
 review.open({...tape.clip,goreEnabled:goreEnabled&&tape.clip.goreEnabled},world,over?'Results':'Pause',coast,fp);
}
function endReview(){
 world.draw(r,0,fp);
 if(r.over){if(offshore)seaResults();else showResults()}
 else pause();
}
try{
 const saved=load('coast.v3'),old=JSON.parse(saved||load('coast.v2'));
 // Carry over custom profiles. If only water was edited, adopt the new handling.
 if(!saved&&old&&old.response===60&&old.drift===70&&old.speed===160&&(old.angle??75)===75){
   for(const key of ['angle','response','drift','speed'])delete old[key];
 }
 if(old)coast=coastOptions(old,coastDefaults);
 lenses.classic=lensOf(coast);
 lenses.realistic=lensOf(coastOptions(JSON.parse(load('realisticCamera'))??{},realisticDefaults));
}catch{}
if(look==='realistic')coast=lookOptions(coast,1,lenses.realistic);
// Always keep the classic camera in the shared profile.
function saveCoast(){
 lenses[look]=lensOf(coast);
 save('coast.v3',JSON.stringify(lookOptions(coast,0,lenses.classic)));
 save('realisticCamera',JSON.stringify(lenses.realistic));
}
function setLook(next){
 look=next;save('look',look);
 menu.classList.toggle('realistic',look==='realistic');document.body.dataset.look=look;
 for(const name of ['classic','realistic'])$(name).setAttribute('aria-pressed',look===name);
}
function pickLook(next){
 if(next!==look){lenses[look]=lensOf(coast);coast=lookOptions(coast,+(next==='realistic'),lenses[next])}
 setLook(next);
 $('best').textContent=num(best());
}
const held=new Set(),pointers=new Map(),keys={};
const records=createRecords(),course=()=>offshore?'High Seas':'Coast';
// The two Coast waves are ridden differently, so each has its own best.
const board=()=>course()+(look==='realistic'&&!offshore?' Realistic':''),best=()=>records.best(board());
const num=x=>Math.round(x).toLocaleString('en-US');
const icon=(id,name)=>$(id).querySelector('use').setAttribute('href','#'+name);
function notify(message){
 $('notice').textContent=message;$('notice').hidden=false;
 clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('notice').hidden=true,3400);
}
function pick(sea){
 offshore=sea;menu.classList.toggle('sea',sea);
 $('coast').setAttribute('aria-pressed',!sea);$('high').setAttribute('aria-pressed',sea);
 $('best').textContent=num(best()); $('courseName').textContent=course();
 $('throttle').textContent=sea?'Drive':'Tuck';
 $('settings').hidden=sea;
}
function toggleSound(flip=true){
 if(flip){muted=!muted;save('muted',+muted)}
 audio.enabled(!muted);if(flip&&!muted){audio.unlock();audio.hit('click')}
 icon('sound',muted?'mute':'volume');$('sound').setAttribute('aria-label',muted?'Enable sound':'Mute sound');
}
async function full(){
 try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
 catch{notify('Full screen is unavailable in this browser view.')}
}
document.addEventListener('fullscreenchange',()=>icon('fullscreen',document.fullscreenElement?'exitfull':'full'));
if(!document.fullscreenEnabled)$('fullscreen').hidden=true;
function resetKeys(){
 r?.cancelJump();$('jumpMeter').hidden=true;
 held.clear();pointers.clear();
 for(const k in keys)keys[k]=false;
 for(const el of document.querySelectorAll('#touch button'))el.classList.remove('active');
}
function switchState(s){
 state=s;document.body.dataset.state=s;
 $('results').hidden=true;
 const active=s==='running';
 $('view').hidden=$('pause').hidden=!active;
 menu.hidden=!(s==='menu'||(s==='help'&&fromHelp==='menu')||(s==='settings'&&settingsOrigin==='menu'));
 hud.hidden=!menu.hidden;
 if(!active){audio.update({playing:false});cancelAnimationFrame(frame);resetKeys()}
 if(!active&&s!=='review')listen();
 if(panel.open)panel.close();
}
function modal(title,kicker,content,actions){
 $('kicker').textContent=kicker;$('panelTitle').textContent=title;
 $('content').innerHTML=content;
 $('actions').replaceChildren();
 actions.forEach(([text,action],i)=>{
  const button=document.createElement('button');button.textContent=text;button.className=i?'plain':'cta';button.onclick=action;$('actions').append(button);
 });
 panel.showModal();$('actions').firstChild.focus({preventScroll:true});panel.scrollTop=0;
}
const row=(label,text,key=false)=>'<div class="row"><span>'+label+'</span>'+(key?'<kbd>'+text+'</kbd>':'<b>'+text+'</b>')+'</div>';
function settings(){
 if(offshore||state==='settings')return;
 settingsOrigin=state;
 switchState('settings');
 const draft={...coast},afterRun=r&&!r.life;
 let spare=lenses[draft.realistic?'classic':'realistic'];
 const scale=opt=>opt.toggle?
   '<label class="motion-setting"><span>'+opt.label+'</span><input id="cfg-'+opt.key+'" type="checkbox" role="switch"></label>':
   opt.choice?
   '<div id="cfg-hearts" class="heart-setting" role="radiogroup" aria-labelledby="hearts-label"><span id="hearts-label">'+opt.label+'</span>'+
   [opt.min,opt.max].map(n=>'<label><input id="cfg-hearts-'+n+'" type="radio" name="hearts" value="'+n+'" aria-label="'+n+(n===1?' heart':' hearts')+'"><span>'+n+'<svg aria-hidden="true"><use href="#heart"/></svg></span></label>').join('')+'</div>':
   '<div class="setting"><label for="cfg-'+opt.key+'">'+opt.label+'</label><output id="out-'+opt.key+'" for="cfg-'+opt.key+'"></output>'+
   '<input type="range" min="'+(opt.centered?0:opt.min)+'" max="'+(opt.centered?200:opt.max)+'" step="'+opt.step+'" id="cfg-'+opt.key+'"></div>';
 const options=new Map(sliders.map(opt=>[opt.key,opt]));
 const leanKey=touch?'Lean':'Shift';
 if(touch){
   options.set('waterNormal',{...options.get('waterNormal'),label:'Without Lean'});
   options.set('airNormal',{...options.get('airNormal'),label:'Without Lean'});
   options.set('shiftBoost',{...options.get('shiftBoost'),label:'Lean boost'});
 }
 const bands=waveSizes.map(size=>({
   size,label:size[0].toUpperCase()+size.slice(1)+' waves',
   controls:sliders.filter(opt=>opt.band===size)
 }));
 function group(name,keys,note='',style=''){
   const ranges={waterNormal:['water-range','Water steering'],shiftBoost:['bank-range','Board lean'],airNormal:['air-range','Air rotation']};
   const controls=keys.map(key=>scale(options.get(key))+(ranges[key]?rangeBar(...ranges[key]):''));
   return '<fieldset class="'+style+'"><legend>'+name+'</legend>'+controls.join('')+note+'</fieldset>';
 }
 function rangeBar(id,title){
   return '<div class="turn-range" id="'+id+'"><b>'+title+'</b><div aria-hidden="true"></div>'+
     '<span></span><strong></strong></div>';
 }
 function showRange(id,base,max){
   const bar=$(id),degrees=n=>Math.round(n*10)/10+'°';
   bar.style.setProperty('--base',max?100*base/max+'%':'0%');
   bar.classList.toggle('empty',max===0);
   bar.querySelector('span').textContent=degrees(base)+' normal';
   bar.querySelector('strong').textContent=degrees(max)+' with '+leanKey;
 }
 function sync(){
   const count=num(simulationCount(draft.particles));
   const extra=draft.diveBoost/100,total=(9.81*(1+extra)).toFixed(2);
   $('dive-extra').textContent='+'+extra+' g';
   $('dive-total').textContent=total+' m/s²';
   showRange('water-range',draft.angle*draft.waterNormal/100,draft.angle);
   showRange('air-range',draft.airAngle*draft.airNormal/100,draft.airAngle);
   showRange('bank-range',carveBank(draft,0)*180/Math.PI,carveBank(draft,1)*180/Math.PI);
   $('particle-count').textContent=count;
   $('pressure-note').textContent=draft.pushback===0?'At 0% pushback the rails lose their steering force.':'Higher counts need more processing power.';
   for(const opt of sliders){
     const n=draft[opt.key],input=$('cfg-'+opt.key);
     const display=opt.step===1/3?Math.round(n*10)/10:n;
     const off=opt.bonus||['barrelSpeed','hitSlow','earlyRelease','squatDamping','faceSpray','dropLife'].includes(opt.key)||opt.band&&opt.key.endsWith('Count');
     const value=off&&n===0?'Off':(opt.bonus?'+':'')+display+opt.unit;
     if(opt.choice){$('cfg-hearts-'+n).checked=true;continue}
     if(opt.toggle){input.checked=!!n;continue}
     input.value=sliderPosition(opt,n);
     input.setAttribute('aria-valuetext',opt.key==='particles'?value+', '+count+' particles':
       opt.key==='diveBoost'?value+', plus '+extra+' g, '+total+' metres per second squared total':value);
     input.setAttribute('aria-valuemin',opt.min);
     input.setAttribute('aria-valuemax',opt.max);
     input.setAttribute('aria-valuenow',n);
     input.style.setProperty('--level',100*(input.valueAsNumber-input.min)/(input.max-input.min)+'%');
     $('out-'+opt.key).textContent=value;
   }
   for(const key of ['tapHeight','fullHeight','chargeTime','earlyRelease','squatDamping','squatTurn','squatAir'])$('cfg-'+key).disabled=!draft.chargeJump;
   for(const key of ['vibrationStrength','vibrationOnset'])$('cfg-'+key).disabled=!draft.squatVibration||!draft.chargeJump;
   $('vibration-note').textContent=!draft.chargeJump?'Enable Charge jump under Athlete to squat.':
     !draft.squatVibration||!draft.vibrationStrength?'Squat vibration is off. Leg tremor works independently.':
     'At full squat, vibration builds to the selected strength at '+(draft.vibrationOnset+vibrationRamp).toFixed(1)+' g.';
   $('cfg-hitSpeed').disabled=draft.hitSlow===0;
   $('cfg-faceSpray').disabled=!draft.spray;
   $('cfg-dropLife').disabled=!draft.spray||!draft.faceSpray;
   $('spray-note').textContent=!draft.spray?'Raise Visible particles above 0% to enable face spray and droplets.':
     !draft.faceSpray?'Face spray is off. You still see water around the board and can go underwater.':
     !draft.dropLife?'Mist flies past without leaving droplets on your view.':
     'Hard carves throw spray at your face in first person. Turn off Droplet lifetime for mist only.';
   $('cfg-hearts').hidden=!!draft.healthMode;
   $('contactRules').textContent=draft.bodyHits?
     'Board taps are safe. Land on their board to kick it away. A hit to just an arm lets both riders keep surfing.':
     'Classic collisions. Even a board tap or a limb collision can knock you off.';
   $('lifeRules').textContent=(draft.healthMode?
     'Harder hits cost more health. At 0% the run ends.':
     'Each fall costs one heart.')+' Leg, torso and head cuts are fatal, as are torso hits of 75 g or more.'+
     (r&&!waiting?' Mode changes apply next ride.':'');
   if(!$('panel-mix').hidden)drawWavePreview($('wavePreview'),draft);
   if(r&&!afterRun)$('actions').firstChild.textContent=!draft.realistic===(look==='classic')?'Apply & resume':'Apply & restart';
   previewCamera();
 }
 function apply(){
   const viewOnly=sliders.every(opt=>opt.camera||opt.spray||coast[opt.key]===draft[opt.key]);
   const next=draft.realistic?'realistic':'classic',switched=next!==look;
   lenses[next==='realistic'?'classic':'realistic']=spare;
   if(switched)setLook(next);
   coast=coastOptions(draft);saveCoast();
   setReplayEnabled($('cfg-replay').checked);
   setFollowRider($('cfg-follow-rider').checked);
   setImpactCamera($('cfg-impact-camera').checked);
   setGoreEnabled($('cfg-gore').checked);
   if(afterRun){dismiss();return}
   // The other look breaks a different wave, so a ride can't carry over.
   // start() first saves the score for the wave it was ridden on.
   if(r&&switched){start();return}
   if(r){
     if(r.crashAge>=0&&!viewOnly){r.pendingSettings=coast;resume();return}
     if(viewOnly){
       // Editing the lens or spray should not reset a turn near the course edge,
       // water contact, or a mid-air spin. Keep recorded frames immutable.
       const next={...r.options};
       for(const {key,camera,spray} of sliders)if(camera||spray)next[key]=coast[key];
       r.options=next;
     }else{
       r.applySettings(coast);
       world.prev=null;
     }
     world.draw(r,0,fp);paint();resume();
   }else home();
 }
 function defaults(){
   const [mine,other]=draft.realistic?[realisticDefaults,coastDefaults]:[coastDefaults,realisticDefaults];
   Object.assign(draft,mine);spare=lensOf(other);
   for(const key of ['replay','follow-rider','impact-camera','gore'])$('cfg-'+key).checked=true;
   sync();
 }
 const water='<p class="setting-line"><svg aria-hidden="true"><use href="#wave"/></svg><span><strong><span id="particle-count"></span> particles</strong> simulate water pressure. <span id="pressure-note"></span></span></p>';
 const jump='<p class="setting-note">Tap <strong>'+(touch?'Jump':'Space')+'</strong> to hop. Hold to squat. For a rebound, release at touchdown or up to the selected time before it. The earliest releases give less lift.</p>';
 const air='<p class="setting-note">Squat to twist faster in the air. Press '+(touch?'Tuck':'↑ or W')+' again in midair to dive (<strong id="dive-extra"></strong>, <strong id="dive-total"></strong> total downward acceleration).</p>';
 const joints='<p class="setting-note" id="lifeRules"></p>'+
   scale(options.get('bodyHits'))+
   '<p class="setting-note" id="contactRules"></p>'+
   scale(options.get('tearOnContact'))+
   '<p class="setting-note">Lose an arm even on light contact with a board or body. Arm-to-arm brushes keep their usual rules.</p>';
 const turns='<p class="setting-note">Squat to switch edges faster. Hold <strong>'+leanKey+'</strong> for extra lean and the full steering angle. Glide reduces speed loss when turning without '+(touch?'Tuck':'↑ or W')+'.</p>';
 const courseNote='<p class="setting-note">Set Other surfers to <strong>0%</strong> to ride solo. Set Barrel speed to <strong>0%</strong> to turn off the chase.</p>';
 const spray='<p class="setting-note" id="spray-note"></p>';
 const motion='<p class="setting-note"><span id="vibration-note"></span> Turn off Camera shake for a steadier view.</p>';
 const visualSwitch=(key,label,description)=>
   '<label class="motion-setting"><span>'+label+'</span><input id="cfg-'+key+'" type="checkbox" role="switch" aria-describedby="note-'+key+'"></label>'+
   '<p class="setting-note" id="note-'+key+'">'+description+'</p>';
 const tune='<button type="button" id="tune-waves">Tune small, medium &amp; large waves <span aria-hidden="true">→</span></button>';
 const mix=bands.map(({size,label,controls})=>group(label,controls.map(o=>o.key),
   '<button type="button" class="wave-reset" id="reset-'+size+'" aria-label="Reset this size for '+size+' waves"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10a8 8 0 1 1 1.5 7M4 4v6h6"/></svg>Reset this size</button>',
   'wave-'+size)).join('');
 const sections=[
   {id:'athlete',label:'Athlete',icon:'<circle cx="12" cy="5" r="3"/><path d="M3 9l9 2 9-2M12 11v4l-5 7m5-7 5 7"/>',
    body:group('Turning &amp; speed',['angle','waterNormal','response','squatTurn','shiftBoost','drift','speed','turnGlide'],turns)+
      group('Jump &amp; board',['chargeJump','tapHeight','fullHeight','chargeTime','earlyRelease'],jump+scale(options.get('mass'))+scale(options.get('absorption'))+
        scale(options.get('squatDamping'))+'<p class="setting-note">Hold <strong>'+(touch?'Jump':'Space')+'</strong> to cushion bumps and landings. The deeper the squat, the more your legs absorb.</p>')+
      group('In the air',['airAngle','airNormal','airResponse','squatAir','airSteer','diveBoost'],air)+
      group('Collisions',['healthMode','hearts'],joints+scale(options.get('shoulderLimit'))+scale(options.get('hipLimit')))},
   {id:'terrain',label:'Terrain',icon:'<path d="M2 17 10 4l5 8 3-5 5 10M2 21h20M7 9l3 2 3-2"/>',
    body:group('Course',['width','length','barrelSpeed','crowd'],courseNote)+
      group('Wave shape',['spacing','amplitudeM','sharpness','roughness'],tune)+
      group('Board &amp; water',['pushback','immersion','particles'],water)},
   {id:'mix',label:'Wave mix',icon:'<use href="#wave"/>',
    body:'<svg id="wavePreview" viewBox="0 0 900 106" role="img" aria-label="Live preview of the small, medium and large waves"></svg>'+
      '<p class="mix-note">Higher counts bring crests closer together. Angles follow the shore at 0°. The barrel and surface chop are separate.</p>'+
      '<div class="setting-grid mix-grid">'+mix+'</div>'},
   {id:'visuals',label:'Visuals',icon:'<path d="M2 12Q12-3 22 12 12 27 2 12Z"/><circle cx="12" cy="12" r="3.5"/>',
    body:group('Look',[],
      '<div id="cfg-look" class="look-setting" role="radiogroup" aria-label="Look">'+[['classic','Classic'],['realistic','Realistic']].map(([id,label])=>
        '<label><input id="cfg-look-'+id+'" type="radio" name="look" value="'+id+'"><span>'+label+'</span></label>').join('')+'</div>'+
      '<p class="setting-note">Realistic brings a taller, hollower wave with its own light, coast and spray. It needs a faster graphics chip. Both looks share these settings, except for the chase camera.</p>','look-group')+
      group('Camera &amp; replay',[],
      visualSwitch('replay','Wipeout replay','Review the latest impact on either track from Pause or results.')+
      visualSwitch('follow-rider','Follow hit rider','Track the other surfer briefly. Overrides Impact camera. Adjust first person in Camera → POV.')+
      visualSwitch('impact-camera','Impact camera','With follow off, briefly pull back in chase view.')+
      scale(options.get('jumpMeter'))+
      '<p class="setting-note">Turn off to judge your squat by the rider’s stance alone.</p>')+
      group('Motion',['shake','tremor','squatVibration','vibrationStrength','vibrationOnset'],motion+
      '<button class="wave-reset" type="button" id="tune-shot">Tune hit shot &amp; slow motion <span aria-hidden="true">→</span></button>')+
      group('Impact effects',[],
        visualSwitch('gore','Cartoon gore','Show blood, separated limbs and organs. Turn off for intact falls and water spray only.')+
        scale(options.get('spray'))+scale(options.get('faceSpray'))+scale(options.get('dropLife'))+spray)},
   {id:'camera',label:'Camera',icon:'<path d="M3 6h4l2-3h6l2 3h4a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13" r="4"/>',
    body:cameraPanel(options,scale)}
 ];
 modal('Coast settings','',sections.map(({id,body},i)=>
   '<div id="panel-'+id+'" role="tabpanel" aria-labelledby="tab-'+id+'"'+(id==='mix'||id==='camera'?'':' class="setting-grid"')+(i?' hidden':'')+'>'+body+'</div>').join(''),
   [[afterRun?'Save for next ride':r?'Apply & resume':'Apply settings',apply],['Reset defaults',defaults]]);
 $('kicker').innerHTML='<div id="tuningTabs" role="tablist" aria-label="Coast settings">'+sections.map(({id,label,icon},i)=>
   '<button type="button" id="tab-'+id+'" role="tab" aria-selected="'+(i===0)+'" aria-controls="panel-'+id+'" tabindex="'+(i?-1:0)+'">'+
   '<svg aria-hidden="true" viewBox="0 0 24 24">'+icon+'</svg>'+label+'</button>').join('')+'</div>';
 $('cfg-replay').checked=replayEnabled;
 $('cfg-follow-rider').checked=followRider;
 $('cfg-impact-camera').checked=impactCamera;
 $('cfg-gore').checked=goreEnabled;
 $('cfg-look-'+look).checked=true;
 for(const id of ['classic','realistic'])$('cfg-look-'+id).onchange=()=>{
   // Bring up the camera of the other look, and keep this one for later.
   const old=lensOf(draft);Object.assign(draft,spare,{realistic:+(id==='realistic')});spare=old;sync();
 };
 const previewCamera=bindCamera(r,draft,options,sync);
 $('content').scrollTop=0;
 const tabs=sections.map(({id})=>$('tab-'+id)),scroll=tabs.map(()=>0);
 let activeTab=0;
 function selectTab(index){
   scroll[activeTab]=$('content').scrollTop;
   activeTab=index;
   tabs.forEach((tab,i)=>{
     tab.setAttribute('aria-selected',i===index);
     tab.tabIndex=i===index?0:-1;
     $(tab.getAttribute('aria-controls')).hidden=i!==index;
   });
   if(sections[index].id==='mix')drawWavePreview($('wavePreview'),draft);
   if(sections[index].id==='camera')previewCamera();
   tabs[index].focus({preventScroll:true});
   $('content').scrollTop=scroll[index];
 }
 tabs.forEach((tab,i)=>{
   tab.onclick=()=>selectTab(i);
   tab.onkeydown=e=>{
     const n=tabs.length;
     const next={ArrowLeft:(i+n-1)%n,ArrowRight:(i+1)%n,Home:0,End:n-1}[e.key];
     if(next!==undefined){e.preventDefault();selectTab(next)}
   };
 });
 $('tune-waves').onclick=()=>{const i=tabs.indexOf($('tab-mix'));scroll[i]=0;selectTab(i)};
 $('tune-shot').onclick=()=>{
   const i=tabs.indexOf($('tab-camera'));
   scroll[i]=0;selectTab(i);$('view-hit').click();$('shot-motion').click();
   $('shot-motion').focus({preventScroll:true});
 };
 for(const {size,controls} of bands)$('reset-'+size).onclick=()=>{
   for(const opt of controls)draft[opt.key]=coastDefaults[opt.key];
   sync();
 };
 const hints={
   angle:'Maximum turn on the water while holding '+leanKey+'.',
   waterNormal:'Share of the maximum steering angle on water without '+leanKey+'. Set to 100% for the same range either way.',
   length:'Distance along the course over which the wave front bends and curls.',
   spacing:'Average distance between neighbouring crests, measured toward the shore.',
   amplitudeM:'Main swell amplitude in steps of 0.1 m. For flat water set both amplitude and roughness to zero.',
   barrelSpeed:'How fast the lip closes behind you, as a percentage of top speed. Set to 0 to turn off the chase.',
   absorption:'Bend your knees to ride over small bumps. Increase this to skip fewer crests and keep the board in contact longer.',
   mass:'A heavier rider and board sit deeper, launch lower and need more force to turn.',
   pushback:'How strongly the water pushes back as you carve.',
   immersion:'How deep the board sinks under load. You launch from that depth as you leave a crest.',
   airAngle:'How far the nose can turn to either side of your flight path. Hold '+(touch?'Lean':'Shift')+' to reach the full angle.',
   airNormal:'Share of the maximum air rotation available without '+(touch?'Lean':'Shift')+'. At 100% both ranges are equal.',
   airResponse:'How quickly the board turns toward the angle you choose in midair.',
   airSteer:'How much air resistance changes your direction. At 0% you can still rotate the board to prepare for landing.',
   diveBoost:'Extra downward acceleration during a dive. At 0% you fall normally. At 100% you add 1 g and at 600% you add 6 g.',
   shoulderLimit:'Peak load each shoulder can withstand in an arm strike or a fall. Raise it to make separation less likely.',
   hipLimit:'Peak load each hip can withstand during a fall. Raise it to make separation less likely.',
   particles:'How many water particles interact with the board. Higher counts take more processing power.',
   spray:'How much spray you see. Set to 0% to hide it without changing the physics.',
   sharpness:'Move left for rounded swells or right for pointed crests.',
   roughness:'Short chop between the main swells. At 0% the small ripples flatten.',
   shake:'Switch camera shake on or off without changing the waves.',
   tremor:'Switch the rider’s leg tremor on or off independently of camera shake.',
   crowd:'Set to 0% for a solo ride or increase it to add more surfers.'
 };
 for(const opt of sliders){
   const input=$('cfg-'+opt.key);
   if(opt.choice){input.onchange=e=>{draft[opt.key]=Number(e.target.value)};continue}
   const hint=opt.hint||hints[opt.key];
   if(hint){input.title=hint;input.setAttribute('aria-description',hint)}
   if(opt.toggle){input.onchange=()=>{draft[opt.key]=Number(input.checked);if(opt.camera||['chargeJump','healthMode','bodyHits','squatVibration'].includes(opt.key))sync()};continue}
   input.oninput=()=>{draft[opt.key]=sliderValue(opt,input.valueAsNumber);sync()};
   if(opt.centered)input.onkeydown=e=>{
     const direction={ArrowLeft:-1,ArrowDown:-1,ArrowRight:1,ArrowUp:1}[e.key];
     if(!direction)return;
     e.preventDefault();
     draft[opt.key]=Math.max(opt.min,Math.min(opt.max,draft[opt.key]+direction*opt.step));sync();
   };
 }
 sync();
 tabs[0].focus({preventScroll:true});
}
function help(){
 fromHelp=state;switchState('help');
 const tuck=touch?'Tuck':'↑ or W';
 const collision=coast.bodyHits?'Board taps are safe. Land on their board to kick it away. Watch out for their board hitting your body or a torso-to-torso collision.':'Level boards can clash and knock you off.';
 const brief=offshore?'Match your direction to a sloping wave to build up wall ride distance. Release the throttle near a crest to launch. Press again to land on a downslope.':'Head right for the turquoise strip. Outrun the breaking wave behind you or steer left to escape. Tap '+tuck+' before a crest to press down. Steer in the air to set your landing edge. Hold '+(touch?'Lean':'Shift')+' for full steering on water and full rotation in the air. Press '+tuck+' again in midair to dive. Release to float. The gauge shows the load you feel. If your board hits a rider first, you knock them away and lose some speed. If their board cuts your legs or torso, your run ends. '+collision;
 const charged=!offshore&&coast.chargeJump;
 const jump=charged?' Tap '+(touch?'Jump':'Space')+' to hop. Hold to squat, then release to push down. Just above a wave you can still get some lift if the board reaches the water.':'';
 const instructions=touch?'<p>Steer with your left thumb. Use your right thumb to lean, brake, jump or '+(offshore?'drive.':'tuck.')+' Tap the camera for a first-person view.</p>':
 [['Steer','← → / A D'],[offshore?'Deep carve':'Full steering range','Shift + steer'],[offshore?'Drive / dive':'Tuck / accelerate','↑ / W'],['Brake','↓ / S'],[charged?'Hold &amp; release to jump':'Jump','Space'],['Switch view','C'],['Pause / resume','P / Esc'],['Replay last impact','V'],['Restart','R'],['Controls','H'],...(offshore?[]:[['Coast settings','G']]),document.fullscreenEnabled?['Sound / full screen','M / F']:['Sound','M'],['Track selection','T']].map(([a,b])=>row(a,b,true)).join('');
 modal('Controls',course(),'<p>'+brief+jump+'</p>'+instructions,[[fromHelp==='menu'?'Got it':'Back to pause',dismiss]]);
}
function pause(){
 if(!r)return;
 switchState('paused');
 const health=!offshore&&r.options.healthMode?row('Health',r.health+'%'):'';
 modal('Paused',course(),row('Score',num(r.points))+row('Distance',num(r.distance)+' m')+health,[['Resume',resume],...(tape.clip?[['Replay last impact',watch]]:[]),...(!offshore?[['Coast settings',settings]]:[]),['Restart ride',start],['Controls',help],['Select track',home]]);
}
function resume(){
 switchState('running');audio.unlock();
 last=performance.now();frame=requestAnimationFrame(loop);
}
function dismiss(){
 if(state==='settings'){if(settingsOrigin==='menu')home();else if(settingsOrigin==='running')resume();else if(settingsOrigin==='over')showResults();else pause()}
 else if(state==='help'){if(fromHelp==='menu')home();else pause()}
 else if(state==='paused')resume();else if(state==='over')home();
}
function home(){
 if(r)record();
 switchState('menu');pick(offshore);r=null;tape.clear();document.activeElement?.blur();
 if(recordWarning){
   notify('Browser storage unavailable. Your new best lasts until you reload.');
   recordWarning=false;
 }
}
function record(){
 if(r&&!records.record(r.offshore||!r.options.realistic?course():'Coast Realistic',r.points))recordWarning=true;
}
function showResults(){
   switchState('over');hud.hidden=true;
   $('resultTitle').textContent=r.swallowed?'Swallowed':r.cutPart?'Board strike':'Wipeout';
   $('resultBest').hidden=Math.round(r.points)<=oldBest;
   $('resultScore').textContent=num(r.points);$('resultDistance').textContent=num(r.distance);
   $('resultSpeed').textContent=num(r.peak*3.6);
   $('resultPasses').textContent=num(r.passes);$('resultBarrels').textContent=num(r.barrels);
   $('watch').hidden=!tape.clip;
   $('results').hidden=false;
   last=performance.now();frame=requestAnimationFrame(aftermath);
}
function finish(){
 record();audio.hit('over');
 if(offshore)seaResults();else showResults();
}
function seaResults(){
 switchState('over');
 const high=Math.round(r.points)>oldBest;
 modal('Wipeout',course()+(high?'  ·  New best':''),row('Score',num(r.points))+row('Distance',num(r.distance)+' m')+row('Top speed',num(r.peak*3.6)+' km/h')+row('Close passes',r.passes)+row(offshore?'Highest jump':'Barrels',offshore?r.bestAir.toFixed(1)+' m':r.barrels)+(offshore?row('Longest wall ride',num(r.bestWall)+' m'):''),[['Ride again',start],...(tape.clip?[['Watch replay',watch]]:[]),['Select track',home]]);
}
// The score is final. Keep the drifting body, foam and swell on the
// same display cadence as the ride, including on high-refresh screens.
function aftermath(now){
 if(state!=='over'||offshore||!r)return;
 if(world.skip(now)){frame=requestAnimationFrame(aftermath);return}
 const delta=(now-last)/1000,dt=Math.min(.09,delta);last=now;
 if(dt>0){
   r.advanceCrash(dt*.65*advanceShot(r,delta,followRider,impactCamera,fp));
   if(replayEnabled&&tape.clip)tape.capture(r);
   world.draw(r,dt,fp);
 }
 frame=requestAnimationFrame(aftermath);
}
function signal(kind,text){
 if(kind==='over')return;
 audio.hit(kind==='impact'&&!offshore&&!r.cutPart&&(r.brush||r.impactG<12)?'tumble':kind);
 if(text){
   if(kind==='impact'&&!offshore&&r.options.healthMode&&r.lastDamage)text+='  ·  −'+r.lastDamage+'%';
   $('toast').textContent=kind==='strike'&&replayEnabled&&!touch?text+'  ·  V to replay':text;
   toastUntil=r.t+1.02;
 }
}
// The realistic look bakes its sky and coast, compiles its shaders and
// rehearses a ride before the first one on each track. A message covers the
// page until the first picture is up, and no time passes in the ride.
async function prepare(){
 cancelAnimationFrame(frame);resetKeys();$('notice').hidden=true;
 loading=true;$('loading').hidden=false;hud.style.visibility='hidden';if(panel.open)panel.close();
 const {port1,port2}=new MessageChannel();
 const rest=ms=>new Promise(done=>{if(ms)setTimeout(done,ms);else{port1.onmessage=done;port2.postMessage(0)}});
 let fallback=false;
 try{
   await new Promise(requestAnimationFrame);await rest();
   // Our fonts have no side arrows. Finding them in the system's takes the
   // browser some frames, so let it happen here and not at the first turn.
   const {hidden}=hud;hud.hidden=false;
   $('tip').textContent=$('condition').textContent='← →';hud.offsetWidth;hud.hidden=hidden;
   world??=new World($('world'));
   try{await world.warm(offshore,coast,rest,()=>audio.unlock())}
   catch(err){
     console.error(err);fallback=true;world.drop();world.setLook('classic');pickLook('classic');
     // A graphics reset takes the context along. Classic has to wait until it is back.
     await world.usable();
   }
   loading=false;hud.style.visibility='';start();
 }catch(err){console.error(err);loading=false;$('loading').hidden=true;hud.style.visibility='';home();notify(noWebGL);return}
 if(away)pause();
 // Safari starts the sound only from a key or a touch, and that was too long ago.
 for(const type of ['keydown','pointerdown'])addEventListener(type,()=>audio.unlock(),{once:true});
 if(fallback)notify('Realistic needs a newer browser or graphics driver. Switched to Classic.');
 requestAnimationFrame(()=>$('loading').hidden=true);
}
const noWebGL='This game needs WebGL. Enable hardware acceleration or try a WebGL browser.';
function start(){
 if(loading)return;
 if(look==='realistic'&&!world?.ready(offshore)){prepare();return}
 audio.unlock();cancelAnimationFrame(frame);resetKeys();$('notice').hidden=true;
 try{world??=new World($('world'));world.setLook(look)}
 catch(err){console.error(err);notify(noWebGL);return}
 // Each look finds the resolution this computer can hold.
 if(drawn!==world.look){drawn=world.look;slow=fast=0;calm=240;if(world.quality<1){world.quality=1;world.resize()}}
 if(r)record();
 oldBest=best();toastUntil=0;
 r=new Ride(offshore,signal,(Math.random()*4294967296)>>>0,coast);
 r.goreEnabled=goreEnabled;world.impactCamera=impactCamera;world.followRider=followRider;tape.clear();
 $('forces').hidden=offshore;$('forcePeaks').hidden=true;peakUntil=0;
 waiting=!offshore;
 if(waiting)r.idle(0);else if(replayEnabled)tape.capture(r);
 switchState('running');document.activeElement?.blur();
 world.draw(r,0,fp);paint();
 if(!waiting)audio.hit('start');
 last=performance.now();frame=requestAnimationFrame(loop);
}
let peakUntil=0,waiting=false;
function launch(){
 if(!waiting||state!=='running')return;
 waiting=false;if(replayEnabled)tape.capture(r);audio.unlock();audio.hit('start');
}
const finite=x=>Number.isFinite(x)?x:0;
function paintForces(){
 const hit=r.crashAge>=0,free=r.airtime>0&&!r.grip;
 const impact=Math.max(0,finite(r.impactG));
 const sensor=hit?r.fall.sensor:null;
 const g=hit?sensor.length():(free?0:Math.max(0,finite(r.gLoad)))+(r.dive?r.options.diveBoost/100:0);
 const dial=$('forceDial'),dot=$('forceDot'),value=$('forceValue');
 const digits=g.toFixed(r.dive&&r.options.diveBoost%10?2:1),band=g>=5?'heavy':g>=2?'strong':'normal';
 if(value.textContent!==digits)value.textContent=digits;
 if(dial.dataset.band!==band)dial.dataset.band=band;
 // Resolve the signed lateral and normal loads onto a semicircular
 // display. Compress the radius so both a light carve and a heavy
 // collision fit. The three inner arcs mark 1, 3 and 6 g.
 const side=hit?sensor.x:free?0:finite(r.sideForce)/9.81;
 const normal=hit?Math.hypot(sensor.y,sensor.z):free?0:Math.max(0,finite(r.waterLoad));
 const angle=Math.atan2(side,normal),radius=50*g/(2+g);
 const x=(58+radius*Math.sin(angle)).toFixed(1),y=(57-radius*Math.cos(angle)).toFixed(1);
 dot.setAttribute('cx',x);dot.setAttribute('cy',y);
 $('forceLine').setAttribute('d','M58 57L'+x+' '+y);
 // Leave the last measured peaks readable while the player recovers.
 // The bars show the instantaneous share of each joint's own limit.
 if(hit)peakUntil=r.t+1.6;
 const panel=$('forcePeaks'),show=!!r.fall&&(hit||r.t<peakUntil);
 if(panel.hidden===show)panel.hidden=!show;
 if(!show)return;
 $('impactValue').textContent=impact.toFixed(1)+' g';
 let broken=false;
 for(const j of r.fall.joints){
   if(!j.limit)continue;
   const cell=$((j.arm?'shoulder':'hip')+(j.side<0?'L':'R'));
   const reading=(j.broken?'×':'')+finite(j.peak).toFixed(1);
   if(cell.textContent!==reading)cell.textContent=reading;
   cell.classList.toggle('failed',j.broken);
   cell.style.setProperty('--load',(hit?Math.min(100,100*finite(j.load)/j.limit):0)+'%');
   broken||=j.broken;
 }
 $('jointKey').hidden=!broken;
}
function paint(){
 $('score').textContent=num(r.points);$('meters').textContent=num(r.distance);$('speed').textContent=Math.round(r.speed*3.6);
 $('meter').style.transform='scaleX('+(r.speed/r.limit)+')';
 if(!offshore)paintForces();
 const flash=r.swallowed?0:r.brush?.18:Math.min(.82,.22+finite(r.impactG)*.016);
 $('hurt').style.opacity=r.crashAge>=0?Math.max(0,flash-3.1*r.crashAge):Math.max(0,(r.cool-1.6)*1.3);
 const hp=!offshore&&!!r.options.healthMode;
 $('lives').hidden=hp;
 $('health').hidden=!hp;
 if(hp){
   $('health').setAttribute('aria-valuenow',r.health);
   $('health').dataset.band=r.health<=25?'critical':r.health<=50?'low':'good';
   $('healthValue').textContent=r.health+'%';
   $('healthFill').style.transform='scaleX('+r.health/100+')';
 }else document.querySelectorAll('.lives svg').forEach((el,i)=>{
   const hide=!offshore&&i>=r.options.hearts;
   el.toggleAttribute('hidden',hide);el.classList.toggle('lost',!hide&&i>=r.life);
 });
 $('toast').hidden=r.crashAge>=0;
 $('toast').style.opacity=r.crashAge<0&&r.t<toastUntil?1:0;
 const line=offshore?'':r.airtime?(r.grip>.05?'Skimming':'Air'):r.linePower>.55?'Fast line':r.x<r.fastLine()?'Fast line →':'← Fast line';
 const section=offshore?(r.wallRun>=30?'Wall ride  '+Math.floor(r.wallRun)+' m':''):
   r.tube?line+'  ·  Barrel  '+r.inTube.toFixed(1)+' s':line;
 const impact=r.swallowed?'Swallowed by the wave':r.cutPart?
   'Board strike  ·  '+(r.cutPart==='leg'?'Leg':r.cutPart==='waist'?'Torso':'Head'):r.brush?'Glancing wipeout':'Wipeout';
 $('condition').textContent=r.crashAge>=0?(r.life&&r.crashAge>r.crashDuration*.58?'Back on board in '+Math.max(0,r.crashDuration-r.crashAge).toFixed(1)+' s':impact):r.dive?'Dive  ·  +'+r.options.diveBoost/100+' g':r.air>(offshore?.45:r.manual?.049:.16)?r.air.toFixed(1)+' m air':r.foam>.43?(offshore?'Crosscurrent':'Whitewater'):section;
 if(waiting)$('condition').textContent='Ready';
 $('jumpMeter').hidden=!r.charging||!r.options.jumpMeter;
 if(!$('jumpMeter').hidden){
   const support=r.jumpSupport(),ready=support>0;
   $('jumpLabel').textContent=!ready?'Squat':support<.99?'Skim':'Jump';
   $('jumpMeter').classList.toggle('squat',!ready);
   $('jumpFill').style.transform='scaleX('+r.charge+')';
   $('jumpLevel').textContent=ready&&r.charge>=1?'Release':Math.floor(r.charge*100)+'%';
   const air=r.airtime&&r.grip<.5,bonus=air?r.squatAir:r.squatTurn;
   $('squatBonus').textContent=bonus?(air?'Twist +':'Carve +')+Math.round(bonus)+'%':'';
 }
 const chase=!offshore&&Number.isFinite(r.breakGap)&&r.crashAge<0;
 const danger=chase&&r.closing>.14;
 const lead='Break · '+Math.ceil(Math.max(0,r.breakGap))+' m behind';
 const remaining=hp?r.health+'% health':r.life+(r.life===1?' heart left':' hearts left');
 const outcome=(hp&&r.lastDamage?'−'+r.lastDamage+'%  ·  ':'')+(r.life?remaining:touch?'Run over':'Run over  ·  G for settings');
 const hint=r.crashAge>=0?outcome:chase?lead+(danger?(touch?'  ·  Tuck or steer left':'  ·  Tuck ↑ or exit ←'):''):waiting?(touch?'Tap the water or steer to start':'Steer or press ↑ to start'):
   offshore?(touch?'Drive downhill · Release at the crest':'Hold ↑ downhill · Release at the crest'):
   (touch?'Steer right for the barrel':'← → Carve  ·  ↑ Tuck  ·  Barrel to the right');
 if($('tip').textContent!==hint)$('tip').textContent=hint;
 $('tip').classList.toggle('danger',danger);
 $('tip').style.opacity=r.crashAge>=0||chase||waiting||(r.t-r.startT<3.6&&!r.crashCount)?1:0;
}
let slow=0,fast=0,even=0,calm=240,drawn;
// Some browsers save power and draw only 30 times a second, whatever the
// picture, as Safari does in Low Power Mode. Less detail gains nothing there,
// so listen to the browser's beat on pages where nothing moves before calling
// a frame late.
let late=.0215;
function listen(){
 let before=0;const gaps=[];
 const tick=now=>{
   if(loading||state==='running'||state==='review')return;
   if(now-before<40)gaps.push(now-before);
   before=now;
   if(gaps.length<13){requestAnimationFrame(tick);return}
   const next=gaps.sort((a,b)=>a-b)[6]>28?.0435:.0215;
   if(next!==late){late=next;drawn=''}
 };
 requestAnimationFrame(tick);
}
function loop(now){
 if(state!=='running')return;
 if(world.skip(now)){frame=requestAnimationFrame(loop);return}
 const delta=(now-last)/1000;let dt=Math.min(.09,Math.max(.001,delta));last=now;
 // The follow shot and wide camera share one slowdown, never two.
 dt*=advanceShot(r,Math.max(0,delta),followRider,impactCamera,fp);
 const steps=Math.ceil(dt*110);
 if(waiting)r.idle(dt);
 else for(let i=0;i<steps;i++){
   r.tick(dt/steps,keys);
   if(replayEnabled)tape.capture(r,fp?world.riderLook:null);
 }
 // Resizing clears the WebGL canvas. Do it before drawing so a busy
 // impact frame isn't replaced by an empty screen as quality adapts.
 // The realistic picture gives up detail only to hold 60 Hz, or 30 where the
 // browser allows no more. Each time it has to step down it waits longer
 // before trying again.
 const realistic=world.look==='realistic';
 if(delta>(realistic?late:.028)){slow++;fast=0}else if(delta<(realistic?late*.885:.019)){fast++;slow=Math.max(0,slow-1)}
 if(slow>21&&world.quality>.61){
   world.quality=Math.max(.6,world.quality-.14);world.resize();slow=0;
   calm=realistic?Math.min(3600,calm*2):240;
 }
 if(fast>calm&&world.quality<.98){world.quality=Math.min(1,world.quality+.07);world.resize();fast=0}
 // If the least detail still gives an even 30, the browser sets the limit and
 // listen() had no quiet moment to notice.
 if(realistic&&late<.04&&world.quality<.61){
   even=Math.max(0,even+(delta>.028&&delta<.0385?1:-3));
   if(even>60){late=.0435;world.quality=1;world.resize();slow=fast=even=0}
 }
 world.draw(r,dt,fp);paint();
 audio.update({speed:r.speed,steer:offshore?r.steer:Math.sign(r.bank)*r.bite,air:r.air,foam:Math.max(r.foam,r.closing*.7,r.washPressure),tube:r.tube,offshore,playing:true,time:r.t});
 if(r.over){finish();return}
 frame=requestAnimationFrame(loop);
}
function camera(){
 if(r&&r.crashAge>=0)return;
 fp=!fp;$('view').setAttribute('aria-pressed',String(fp));if(r){world.prev=null;if(waiting)world.draw(r,0,fp)}
}
const bindings={ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right',ArrowUp:'up',KeyW:'up',ArrowDown:'down',KeyS:'down',ShiftLeft:'shift',ShiftRight:'shift'};
function readKeys(){
 for(const key of ['up','down','left','right','shift'])keys[key]=Array.from(held).some(code=>bindings[code]===key)||Array.from(pointers.values()).includes(key);
}
addEventListener('keydown',e=>{
 if(e.altKey||e.ctrlKey||e.metaKey)return;
 const code=e.code;
 if(code==='Tab')return;
 if(loading){if(!/^F\d/.test(code))e.preventDefault();return}
 if(state==='review'){review.key(e);return}
 if(code==='KeyV'&&!e.repeat&&['over','running','paused'].includes(state)){watch();return}
 if(state==='settings'){
   if(code==='Escape'){e.preventDefault();dismiss()}
   else if(code==='Enter'&&e.target.tagName==='INPUT'){e.preventDefault();$('actions').firstChild.click()}
   return;
 }
 if(!e.repeat&&code==='KeyG'&&!offshore&&['menu','paused','running','over'].includes(state)){settings();return}
 // Enter activates a focused toolbar button. Space still jumps during a ride.
 if(e.target.tagName==='BUTTON'&&(code==='Enter'||code==='Space'&&state!=='running')){
   if(e.repeat)e.preventDefault();
   return;
 }
 if(bindings[code]||['Space','Enter','Escape'].includes(code))e.preventDefault();
 if(e.repeat)return;
 if(code==='KeyM'){toggleSound();return}if(code==='KeyF'){full();return}
 if(code==='KeyR'&&r&&state!=='help'){start();return}
 if(code==='KeyT'&&r){home();return}
 if(state==='menu'){
   if(code==='KeyH')help();
   else if(bindings[code]==='up'||bindings[code]==='down')pickLook(bindings[code]==='down'?'realistic':'classic');
   else if(code==='Enter'||code==='Space')start();
   else if(bindings[code]==='left'||bindings[code]==='right')pick(bindings[code]==='right');
   else if(code==='KeyC')camera();
 }else if(state==='running'){
   if(bindings[code]){held.add(code);readKeys()}
   if((bindings[code]&&bindings[code]!=='shift')||code==='Space'||code==='Enter')launch();
   if(code==='Space'){held.add(code);r.beginJump()}
   if(code==='KeyP'||code==='Escape')pause();
   if(code==='KeyC')camera();
   if(code==='KeyH'){pause();help()}
 }else if(code==='KeyH'&&state==='paused')help();
 else if(code==='Escape'||(code==='KeyP'&&state==='paused'))dismiss();
 else if(code==='Enter'&&state==='over')start();
});
function endJump(cancel){
 if(state!=='running'||held.has('Space')||Array.from(pointers.values()).includes('jump'))return;
 if(cancel)r.cancelJump();else r.releaseJump();
}
addEventListener('keyup',e=>{
 if(held.delete(e.code)&&e.code==='Space')endJump(false);
 readKeys();
});
panel.addEventListener('cancel',e=>{e.preventDefault();dismiss()});
$('close').onclick=dismiss;
$('world').addEventListener('pointerdown',launch);
$('watch').onclick=watch;$('retry').onclick=start;$('resultSettings').onclick=settings;$('resultTracks').onclick=home;
$('coast').onclick=()=>{audio.unlock();audio.hit('click');pick(false);$('coast').blur()};
$('high').onclick=()=>{audio.unlock();audio.hit('click');pick(true);$('high').blur()};
for(const name of ['classic','realistic'])$(name).onclick=()=>{audio.unlock();audio.hit('click');pickLook(name);$(name).blur()};
$('settings').onclick=settings;$('help').onclick=help;$('start').onclick=start;$('pause').onclick=pause;$('view').onclick=camera;
$('sound').onclick=()=>{toggleSound();$('sound').blur()};$('fullscreen').onclick=()=>{full();$('fullscreen').blur()};
for(const el of document.querySelectorAll('#touch button')){
 const k=el.dataset.key;
 el.onpointerdown=e=>{
   e.preventDefault();el.setPointerCapture(e.pointerId);pointers.set(e.pointerId,k);el.classList.add('active');
   if(k!=='shift')launch();
   if(k==='jump')r.beginJump();readKeys();
 };
 el.onlostpointercapture=el.onpointercancel=el.onpointerup=e=>{
   if(!pointers.delete(e.pointerId))return;
   if(k==='jump')endJump(e.type!=='pointerup');
   readKeys();
   if(!Array.from(pointers.values()).includes(k))el.classList.remove('active');
 };
 el.oncontextmenu=e=>e.preventDefault();
}
addEventListener('blur',()=>{away=true;resetKeys();if(state==='running')pause();else if(state==='review')review.pause()});
addEventListener('focus',()=>away=false);
document.addEventListener('visibilitychange',()=>{if(document.hidden&&state==='running')pause();else if(document.hidden&&state==='review')review.pause()});
addEventListener('pagehide',record);
addEventListener('resize',()=>{if(world){world.resize();if(state==='review')review.display();else if(r&&!loading&&(waiting||state!=='running'))world.draw(r,0,fp)}});
setLook(look);pick(offshore);toggleSound(false);listen();
