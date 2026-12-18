import {coastOptions,sliders,sliderValue,sliderPosition,simulationCount,waveSizes} from './settings.js';
import {Ride} from './ride.js';
import {drawWavePreview} from './preview.js';
import {SurfSound} from './sound.js';
import {World} from './render.js';

const $=id=>document.getElementById(id);
const audio=new SurfSound(),panel=$('panel'),hud=$('hud'),menu=$('menu'),touch=matchMedia('(any-pointer:coarse)').matches;
const load=(key)=>{try{return localStorage.getItem('wr.'+key)}catch{return null}};
const save=(key,value)=>{try{localStorage.setItem('wr.'+key,value)}catch{}};
let state='menu',offshore=location.hash==='#high-seas',fp=false,muted=load('muted')==='1';
let world,r,frame=0,last=0,toastUntil=0,noticeTimer,fromHelp='menu',oldBest=0;
let coast=coastOptions(),settingsOrigin='menu';
try{
 const saved=load('coast.v3'),old=JSON.parse(saved||load('coast.v2'));
 // Carry over custom profiles. If only water was edited, adopt the new handling.
 if(!saved&&old&&old.response===60&&old.drift===70&&old.speed===160&&(old.angle??75)===75){
   for(const key of ['angle','response','drift','speed'])delete old[key];
 }
 coast=coastOptions(old);
}catch{}
const held=new Set(),pointers=new Map(),keys={};
const course=()=>offshore?'High Seas':'Coast',best=()=>Number(load('best.'+course()))||0;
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
 const scale=opt=>opt.toggle?
   '<label class="motion-setting"><span>'+opt.label+'</span><input id="cfg-'+opt.key+'" type="checkbox" role="switch"></label>':
   opt.choice?
   '<div id="cfg-hearts" class="heart-setting" role="radiogroup" aria-labelledby="hearts-label"><span id="hearts-label">'+opt.label+'</span>'+
   [opt.min,opt.max].map(n=>'<label><input id="cfg-hearts-'+n+'" type="radio" name="hearts" value="'+n+'" aria-label="'+n+(n===1?' heart':' hearts')+'"><span>'+n+'<svg aria-hidden="true"><use href="#heart"/></svg></span></label>').join('')+'</div>':
   '<div class="setting"><label for="cfg-'+opt.key+'">'+opt.label+'</label><output id="out-'+opt.key+'" for="cfg-'+opt.key+'"></output>'+
   '<input type="range" min="'+(opt.centered?0:opt.min)+'" max="'+(opt.centered?200:opt.max)+'" step="'+opt.step+'" id="cfg-'+opt.key+'"></div>';
 const options=new Map(sliders.map(opt=>[opt.key,opt]));
 const bands=waveSizes.map(size=>({
   size,label:size[0].toUpperCase()+size.slice(1)+' waves',
   controls:sliders.filter(opt=>opt.band===size)
 }));
 function group(name,keys,note='',style=''){
   return '<fieldset class="'+style+'"><legend>'+name+'</legend>'+keys.map(key=>options.get(key)).filter(Boolean).map(scale).join('')+note+'</fieldset>';
 }
 function sync(){
   const count=num(simulationCount(draft.particles));
   const extra=draft.diveBoost/100,total=(9.81*(1+extra)).toFixed(2);
   $('dive-extra').textContent='+'+extra+' g';
   $('dive-total').textContent=total+' m/s²';
   $('particle-count').textContent=count;
   $('pressure-note').textContent=draft.pushback===0?'At 0% pushback the rails lose their steering force.':'Visible particles only change the spray.';
   for(const opt of sliders){
     const n=draft[opt.key],input=$('cfg-'+opt.key);
     const value=(opt.key==='barrelSpeed'||opt.band&&opt.key.endsWith('Count'))&&n===0?'Off':n+opt.unit;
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
   drawWavePreview($('wavePreview'),draft);
 }
 function apply(){
   coast=coastOptions(draft);save('coast.v3',JSON.stringify(coast));
   if(afterRun){dismiss();return}
   if(r){
     if(r.crashAge>=0){r.pendingSettings=coast;resume();return}
     r.applySettings(coast);
     if(r.crashAge<0)world.prev=null;
     world.draw(r,0,fp);paint();resume();
   }else home();
 }
 function defaults(){Object.assign(draft,coastOptions());sync()}
 const water='<p class="setting-line"><svg aria-hidden="true"><use href="#wave"/></svg><span><strong><span id="particle-count"></span> particles</strong> simulate water pressure. <span id="pressure-note"></span></span></p>';
 const air='<p class="setting-note">Hold '+(touch?'Lean':'Shift')+' for full rotation. Press '+(touch?'Tuck':'↑ or W')+' again in midair to dive (<strong id="dive-extra"></strong>, <strong id="dive-total"></strong> total downward acceleration).</p>';
 const joints='<p class="setting-note">A shoulder can give way while you keep riding. A body hit at 75 g ends the run.</p>';
 const tune='<button type="button" id="tune-waves">Tune small, medium &amp; large waves <span aria-hidden="true">→</span></button>';
 const mix=bands.map(({size,label,controls})=>group(label,controls.map(o=>o.key),
   '<button type="button" class="wave-reset" id="reset-'+size+'" aria-label="Reset this size for '+size+' waves"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10a8 8 0 1 1 1.5 7M4 4v6h6"/></svg>Reset this size</button>',
   'wave-'+size)).join('');
 modal('Coast settings','',
   '<div class="setting-grid" id="panel-ride" role="tabpanel" aria-labelledby="tab-ride">'+group('Handling &amp; riders',['angle','response','drift','speed','mass','crowd','hearts'])+
   group('Waves',['width','length','spacing','amplitudeM','sharpness','roughness','barrelSpeed'],tune)+
   group('Board &amp; water',['pushback','immersion','absorption','particles','spray'],water+scale(options.get('shake'))+scale(options.get('tremor')))+
   group('In the air',['airAngle','airResponse','airSteer','diveBoost'],air,'air-settings')+
   group('Joint limits',['shoulderLimit','hipLimit'],joints,'joint-settings')+'</div>'+
   '<div id="panel-mix" role="tabpanel" aria-labelledby="tab-mix" hidden>'+
   '<svg id="wavePreview" viewBox="0 0 900 106" role="img" aria-label="Live preview of the small, medium and large waves"></svg>'+
   '<p class="mix-note">Higher counts bring crests closer together. Angles follow the shore at 0°. The barrel and surface chop are separate.</p>'+
   '<div class="setting-grid mix-grid">'+mix+'</div></div>',
   [[afterRun?'Save for next ride':r?'Apply & resume':'Apply settings',apply],['Reset defaults',defaults]]);
 $('kicker').innerHTML='<div id="tuningTabs" role="tablist" aria-label="Coast settings">'+
   '<button type="button" id="tab-ride" role="tab" aria-selected="true" aria-controls="panel-ride"><svg aria-hidden="true"><use href="#tune"/></svg>Ride</button>'+
   '<button type="button" id="tab-mix" role="tab" aria-selected="false" aria-controls="panel-mix" tabindex="-1"><svg aria-hidden="true"><use href="#wave"/></svg>Wave mix</button></div>';
 $('content').scrollTop=0;
 const tabs=[$('tab-ride'),$('tab-mix')],scroll=[0,0];
 let activeTab=0;
 function selectTab(index){
   scroll[activeTab]=$('content').scrollTop;
   activeTab=index;
   tabs.forEach((tab,i)=>{
     tab.setAttribute('aria-selected',i===index);
     tab.tabIndex=i===index?0:-1;
     $(tab.getAttribute('aria-controls')).hidden=i!==index;
   });
   tabs[index].focus({preventScroll:true});
   $('content').scrollTop=scroll[index];
 }
 tabs.forEach((tab,i)=>{
   tab.onclick=()=>selectTab(i);
   tab.onkeydown=e=>{
     const next={ArrowLeft:1-i,ArrowRight:1-i,Home:0,End:1}[e.key];
     if(next!==undefined){e.preventDefault();selectTab(next)}
   };
 });
 $('tune-waves').onclick=()=>{scroll[1]=0;selectTab(1)};
 for(const {size,controls} of bands)$('reset-'+size).onclick=()=>{
   for(const opt of controls)draft[opt.key]=opt.value;
   sync();
 };
 const hints={
   length:'Distance along the course over which the wave front bends and curls.',
   spacing:'Average distance between neighbouring crests, measured toward the shore.',
   amplitudeM:'Main swell amplitude in steps of 0.1 m. For flat water set both amplitude and roughness to zero.',
   barrelSpeed:'How fast the lip closes behind you, as a percentage of top speed. Set to 0 to turn off the chase.',
   absorption:'Bend your knees to ride over small bumps. Increase this to skip fewer crests and keep the board in contact longer.',
   mass:'A heavier rider and board sit deeper, launch lower and need more force to turn.',
   pushback:'How strongly the water pushes back as you carve.',
   immersion:'How deep the board sinks under load. You launch from that depth as you leave a crest.',
   airAngle:'How far the nose can turn to either side of your flight path. Hold '+(touch?'Lean':'Shift')+' to reach the full angle.',
   airResponse:'How quickly the board turns toward the angle you choose in midair.',
   airSteer:'How much air resistance changes your direction. At 0% you can still rotate the board to prepare for landing.',
   diveBoost:'Extra downward acceleration during a dive. At 0% you fall normally. At 100% you add 1 g and at 600% you add 6 g.',
   shoulderLimit:'Peak load each shoulder can withstand during a fall. Raise it to make separation less likely.',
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
   if(opt.toggle){input.onchange=()=>{draft[opt.key]=Number(input.checked)};continue}
   input.oninput=()=>{draft[opt.key]=sliderValue(opt,input.valueAsNumber);sync()};
   if(opt.centered)input.onkeydown=e=>{
     const direction={ArrowLeft:-1,ArrowDown:-1,ArrowRight:1,ArrowUp:1}[e.key];
     if(!direction)return;
     e.preventDefault();
     draft[opt.key]=Math.max(opt.min,Math.min(opt.max,draft[opt.key]+direction*opt.step));sync();
   };
 }
 sync();
}
function help(){
 fromHelp=state;switchState('help');
 const tuck=touch?'Tuck':'↑ or W';
 const brief=offshore?'Match your direction to a sloping wave to build up wall ride distance. Release the throttle near a crest to launch. Press again to land on a downslope.':'Head right for the turquoise strip. Outrun the breaking wave behind you or steer left to escape. Tap '+tuck+' before a crest to press down. Steer in the air to set your landing edge. Press '+tuck+' again in midair to dive. Release to float. The gauge shows the load you feel. A brush costs speed. You can lose an arm and ride on. A severe body hit ends the run. Hit another surfer’s body with your board first to keep riding. Board clashes can still knock you off.';
 const instructions=touch?'<p>Steer with your left thumb. Use your right thumb to lean, brake, jump or '+(offshore?'drive.':'tuck.')+' Tap the camera for a first-person view.</p>':
 [['Steer','← → / A D'],[offshore?'Deep carve':'Lean deeper','Shift + steer'],[offshore?'Drive / dive':'Tuck / accelerate','↑ / W'],['Brake','↓ / S'],['Jump','Space'],['Switch view','C'],['Pause / resume','P / Esc'],['Restart','R'],...(offshore?[]:[['Coast settings','G']]),['Sound / full screen','M / F'],['Track selection','T']].map(([a,b])=>row(a,b,true)).join('');
 modal('Controls',course(),'<p>'+brief+'</p>'+instructions,[[fromHelp==='menu'?'Got it':'Back to pause',dismiss]]);
}
function pause(){
 if(!r)return;
 switchState('paused');
 modal('Paused',course(),row('Score',num(r.points))+row('Distance',num(r.distance)+' m'),[['Resume',resume],...(!offshore?[['Coast settings',settings]]:[]),['Restart ride',start],['Controls',help],['Select track',home]]);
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
 switchState('menu');pick(offshore);r=null;document.activeElement?.blur();
}
function record(){
 if(r&&Math.round(r.points)>best())save('best.'+course(),Math.round(r.points));
}
function showResults(){
   switchState('over');hud.hidden=true;
   $('resultTitle').textContent=r.swallowed?'Swallowed':'Wipeout';
   $('resultBest').hidden=Math.round(r.points)<=oldBest;
   $('resultScore').textContent=num(r.points);$('resultDistance').textContent=num(r.distance);
   $('resultSpeed').textContent=num(r.peak*3.6);
   $('resultPasses').textContent=num(r.passes);$('resultBarrels').textContent=num(r.barrels);
   $('results').hidden=false;
   last=performance.now();frame=requestAnimationFrame(aftermath);
}
function finish(){
 record();audio.hit('over');
 if(!offshore){showResults();return}
 switchState('over');
 const high=Math.round(r.points)>oldBest;
 modal('Wipeout',course()+(high?'  ·  New best':''),row('Score',num(r.points))+row('Distance',num(r.distance)+' m')+row('Top speed',num(r.peak*3.6)+' km/h')+row('Close passes',r.passes)+row(offshore?'Highest jump':'Barrels',offshore?r.bestAir.toFixed(1)+' m':r.barrels)+(offshore?row('Longest wall ride',num(r.bestWall)+' m'):''),[['Ride again',start],['Select track',home]]);
}
// The score is final. Let the body, debris and the swell drift beneath
// the results at a lower frame rate until a deliberate retry or exit.
function aftermath(now){
 if(state!=='over'||offshore||!r)return;
 const elapsed=(now-last)/1000;
 if(elapsed>=1/25){
   const dt=Math.min(.09,elapsed);last=now;
   r.advanceCrash(dt*.65);world.draw(r,dt,false);
 }
 frame=requestAnimationFrame(aftermath);
}
function signal(kind,text){
 if(kind==='over')return;
 audio.hit(kind==='impact'&&!offshore&&(r.brush||r.impactG<12)?'tumble':kind);
 if(text){$('toast').textContent=text;toastUntil=r.t+1.02}
}
function start(){
 audio.unlock();cancelAnimationFrame(frame);resetKeys();
 try{if(!world)world=new World($('world'))}catch(err){console.error(err);notify('This game needs WebGL. Enable hardware acceleration or try a WebGL browser.');return}
 if(r)record();
 oldBest=best();toastUntil=0;
 r=new Ride(offshore,signal,(Math.random()*4294967296)>>>0,coast);
 $('forces').hidden=offshore;$('forcePeaks').hidden=true;peakUntil=0;
 waiting=!offshore;
 if(waiting)r.idle(0);
 switchState('running');document.activeElement?.blur();
 world.draw(r,0,fp);paint();
 if(!waiting)audio.hit('start');
 last=performance.now();frame=requestAnimationFrame(loop);
}
let peakUntil=0,waiting=false;
function launch(){
 if(!waiting||state!=='running')return;
 waiting=false;audio.unlock();audio.hit('start');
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
 document.querySelectorAll('.lives svg').forEach((el,i)=>{
   const hide=!offshore&&i>=r.options.hearts;
   el.toggleAttribute('hidden',hide);el.classList.toggle('lost',!hide&&i>=r.life);
 });
 $('toast').hidden=r.crashAge>=0;
 $('toast').style.opacity=r.crashAge<0&&r.t<toastUntil?1:0;
 const line=offshore?'':r.airtime?(r.grip>.05?'Skimming':'Air'):r.linePower>.55?'Fast line':r.x<r.fastLine()?'Fast line →':'← Fast line';
 const section=offshore?(r.wallRun>=30?'Wall ride  '+Math.floor(r.wallRun)+' m':''):
   r.tube?line+'  ·  Barrel  '+r.inTube.toFixed(1)+' s':line;
 const impact=r.swallowed?'Swallowed by the wave':r.brush?'Brush':'Wipeout';
 $('condition').textContent=r.crashAge>=0?(r.life&&r.crashAge>r.crashDuration*.58?'Back on board in '+Math.max(0,r.crashDuration-r.crashAge).toFixed(1)+' s':impact):r.dive?'Dive  ·  +'+r.options.diveBoost/100+' g':r.air>(offshore?.45:.16)?r.air.toFixed(1)+' m air':r.foam>.43?(offshore?'Crosscurrent':'Whitewater'):section;
 if(waiting)$('condition').textContent='Ready';
 const chase=!offshore&&Number.isFinite(r.breakGap)&&r.crashAge<0;
 const danger=chase&&r.closing>.14;
 const lead='Break · '+Math.ceil(Math.max(0,r.breakGap))+' m behind';
 const hint=r.crashAge>=0?'G  ·  Coast settings':chase?lead+(danger?(touch?'  ·  Tuck or steer left':'  ·  Tuck ↑ or exit ←'):''):waiting?(touch?'Tap the water or steer to start':'Steer or press ↑ to start'):
   offshore?(touch?'Drive downhill · Release at the crest':'Hold ↑ downhill · Release at the crest'):
   (touch?'Steer right for the barrel':'← → Carve  ·  ↑ Tuck  ·  Barrel to the right');
 if($('tip').textContent!==hint)$('tip').textContent=hint;
 $('tip').classList.toggle('danger',danger);
 $('tip').style.opacity=(!offshore&&!touch&&!r.life)||chase||waiting||(r.t-r.startT<3.6&&!r.crashCount)?1:0;
}
let slow=0,fast=0;
function loop(now){
 if(state!=='running')return;
 const delta=(now-last)/1000,dt=Math.min(.09,Math.max(.001,delta));last=now;
 const steps=Math.ceil(dt*110);
 if(waiting)r.idle(dt);
 else for(let i=0;i<steps;i++)r.tick(dt/steps,keys);
 world.draw(r,dt,fp);paint();
 audio.update({speed:r.speed,steer:offshore?r.steer:Math.sign(r.bank)*r.bite,air:r.air,foam:Math.max(r.foam,r.closing*.7,r.washPressure),tube:r.tube,offshore,playing:true,time:r.t});
 if(r.over){finish();return}
 if(delta>.028){slow++;fast=0}else if(delta<.019){fast++;slow=Math.max(0,slow-1)}
 if(slow>21&&world.quality>.61){world.quality=Math.max(.6,world.quality-.14);world.resize();slow=0}
 if(fast>240&&world.quality<.98){world.quality=Math.min(1,world.quality+.07);world.resize();fast=0}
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
 if(state==='settings'){
   if(code==='Escape'){e.preventDefault();dismiss()}
   else if(code==='Enter'&&e.target.tagName==='INPUT'){e.preventDefault();$('actions').firstChild.click()}
   return;
 }
 if(!e.repeat&&code==='KeyG'&&!offshore&&['menu','paused','running','over'].includes(state)){settings();return}
 if(['Space','Enter'].includes(code)&&document.activeElement.tagName==='BUTTON'&&(panel.open||state==='menu'||state==='over'))return;
 if(bindings[code]||['Space','Enter','Escape'].includes(code))e.preventDefault();
 if(e.repeat)return;
 if(code==='KeyM'){toggleSound();return}if(code==='KeyF'){full();return}
 if(code==='KeyR'&&r&&state!=='help'){start();return}
 if(code==='KeyT'&&r){home();return}
 if(state==='menu'){
   if(code==='KeyH')help();
   else if(code==='Enter'||code==='Space')start();
   else if(bindings[code]==='left'||bindings[code]==='right')pick(bindings[code]==='right');
   else if(code==='KeyC')camera();
 }else if(state==='running'){
   if(bindings[code]){held.add(code);readKeys()}
   if((bindings[code]&&bindings[code]!=='shift')||code==='Space'||code==='Enter')launch();
   if(code==='Space')r.jump();
   if(code==='KeyP'||code==='Escape')pause();
   if(code==='KeyC')camera();
   if(code==='KeyH'){pause();help()}
 }else if(code==='Escape'||(code==='KeyP'&&state==='paused'))dismiss();
 else if(code==='Enter'&&state==='over')start();
});
addEventListener('keyup',e=>{held.delete(e.code);readKeys()});
panel.addEventListener('cancel',e=>{e.preventDefault();dismiss()});
$('close').onclick=dismiss;
$('world').addEventListener('pointerdown',launch);
$('retry').onclick=start;$('resultSettings').onclick=settings;$('resultTracks').onclick=home;
$('coast').onclick=()=>{audio.unlock();audio.hit('click');pick(false);$('coast').blur()};
$('high').onclick=()=>{audio.unlock();audio.hit('click');pick(true);$('high').blur()};
$('settings').onclick=settings;$('help').onclick=help;$('start').onclick=start;$('pause').onclick=pause;$('view').onclick=camera;
$('sound').onclick=()=>{toggleSound();$('sound').blur()};$('fullscreen').onclick=()=>{full();$('fullscreen').blur()};
for(const el of document.querySelectorAll('#touch button')){
 const k=el.dataset.key;
 el.onpointerdown=e=>{
   e.preventDefault();el.setPointerCapture(e.pointerId);pointers.set(e.pointerId,k);el.classList.add('active');
   if(k!=='shift')launch();
   if(k==='jump')r.jump();readKeys();
 };
 el.onlostpointercapture=el.onpointercancel=el.onpointerup=e=>{pointers.delete(e.pointerId);readKeys();el.classList.remove('active')};
 el.oncontextmenu=e=>e.preventDefault();
}
addEventListener('blur',()=>{resetKeys();if(state==='running')pause()});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&state==='running')pause()});
addEventListener('pagehide',record);
addEventListener('resize',()=>{if(world){world.resize();if(r&&(waiting||state!=='running'))world.draw(r,0,fp)}});
pick(offshore);toggleSound(false);
