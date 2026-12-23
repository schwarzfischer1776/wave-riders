export const waveSizes=['small','medium','large'];
// Extra leg load from the onset to full squat vibration, in g.
export const vibrationRamp=3.3;
// Board roll is distinct from the steering angle along the course.
export function carveBank(options,lean){
 return .48+.17*lean*(options.shiftBoost/100);
}
const waveControls=[
 ['Count','Wave count',0,250,5,100,'%','Relative number of crests across the same strip of ocean. Set to 0 to remove this size.'],
 ['Angle','Angle to shore',-60,60,1,9,'°','Zero follows the coastline. Positive angles bend toward the beach ahead. A negative angle reverses the slant.'],
 ['Width','Face width',25,175,5,100,'%','Widen the raised part of each wave without changing the gap between the crests.'],
 ['Height','Wave height',0,250,5,100,'%','Scale the amplitude of this size independently of its neighbours.'],
 ['Length','Crest length',25,300,5,100,'%','How far each ridge runs along the coast before it fades.'],
 ['Speed','Travel speed',0,300,5,100,'%','How fast these waves move toward shore. Set to 0 to hold this set in place.'],
 ['Sharpness','Peak sharpness',0,200,5,100,'%','Round off this size or give its crests a sharper edge.']
];
// All Coast controls have the same limits in storage, simulation and UI.
export const sliders=[
 {key:'angle',label:'Max steering angle',min:5,max:85,step:1,value:35,centered:true,unit:'°'},
 {key:'waterNormal',label:'Without Shift',min:0,max:100,step:1/3,value:200/3,unit:'%'},
 {key:'response',label:'Steering response',min:1,max:120,step:1,value:20,centered:true,unit:'%'},
 {key:'squatTurn',label:'Squat turn boost',min:0,max:50,step:1,value:10,unit:'%',bonus:true,
  hint:'How much faster you roll onto an edge at full squat. A half squat gives half the boost. Your steering angle stays the same.'},
 {key:'shiftBoost',label:'Shift boost',min:0,max:200,step:5,value:100,unit:'%',
  hint:'Scales the extra board lean when carving. At 100% the board leans about 10° farther. Adjust the steering range separately above.'},
 {key:'drift',label:'Drift',min:0,max:150,step:1,value:95,centered:true,unit:'%'},
 {key:'turnGlide',label:'Glide in turns',min:0,max:1,step:1,value:1,unit:'',toggle:true,
  hint:'Lose less speed while steering without accelerating or braking. Turn off for the original drag.'},
 {key:'speed',label:'Top speed',min:60,max:540,step:5,value:300,unit:' km/h'},
 {key:'hearts',label:'Starting hearts',min:1,max:3,step:2,value:1,unit:'',choice:true},
 {key:'bodyHits',label:'Body hits only',min:0,max:1,step:1,value:1,unit:'',toggle:true,
  hint:'Board taps are safe. Watch for a board hitting your body, a torso collision or a shoulder injury. Turn off for classic board clashes.'},
 {key:'tearOnContact',label:'Arm loss on contact',min:0,max:1,step:1,value:0,unit:'',toggle:true,
  hint:'An arm touching the other surfer’s board or body comes off, even below the shoulder limit. Arm-to-arm brushes keep their usual rules.'},
 {key:'healthMode',label:'100% health',min:0,max:1,step:1,value:0,unit:'',toggle:true,
  hint:'Use a health bar instead of hearts. Harder hits take more health. Choose before launch.'},
 {key:'width',label:'Course width',min:20,max:500,step:2,value:56,unit:' m'},
 {key:'length',label:'Along-course wavelength',min:40,max:200,step:5,value:105,unit:' m'},
 {key:'spacing',label:'Mean crest spacing',min:8,max:300,step:1,value:36,unit:' m'},
 {key:'amplitudeM',label:'Wave amplitude',min:0,max:10,step:.1,value:2.5,unit:' m'},
 {key:'pushback',label:'Water pushback',min:0,max:200,step:5,value:100,unit:'%'},
 {key:'barrelSpeed',label:'Barrel speed',min:0,max:100,step:5,value:50,unit:'%'},
 {key:'absorption',label:'Bump absorption',min:0,max:100,step:5,value:45,unit:'%'},
 {key:'squatDamping',label:'Squat damping',min:0,max:100,step:5,value:0,unit:'%',
  hint:'Extra cushioning while you hold a jump. Deeper squats absorb more of a bump or landing. Set to 0% for normal bump absorption alone.'},
 {key:'mass',label:'Rider + board mass',min:35,max:200,step:5,value:85,unit:' kg'},
 {key:'immersion',label:'Board submersion',min:0,max:600,step:5,value:100,unit:'%'},
 {key:'particles',label:'Simulated particles',min:25,max:600,step:25,value:100,unit:'%'},
 {key:'spray',label:'Visible particles',min:0,max:600,step:5,value:100,unit:'%',spray:true},
 {key:'faceSpray',label:'POV face spray',min:0,max:300,step:5,value:100,unit:'%',spray:true,
  hint:'How much spray reaches your face in first person. At 0% you still see water around the board and can go underwater.'},
 {key:'dropLife',label:'Droplet lifetime',min:0,max:5,step:.1,value:1.8,unit:' s',spray:true,
  hint:'How long droplets stay on your view. At zero you still see mist fly past.'},
 {key:'sharpness',label:'Crest sharpness',min:0,max:200,step:5,value:100,unit:'%'},
 {key:'roughness',label:'Surface roughness',min:0,max:300,step:5,value:100,unit:'%'},
 {key:'hitSlow',camera:'hit',timing:true,label:'Slow motion duration',min:0,max:2,step:.1,value:.8,unit:' s',
  hint:'Maximum time in slow motion. At zero the camera can still pull back at normal speed.'},
 {key:'hitSpeed',camera:'hit',timing:true,label:'Playback speed',min:10,max:100,step:5,value:30,unit:'%',
  hint:'Speed during the hit. Choose 100% to keep the camera move at normal speed.'},
 {key:'hitIn',camera:'hit',timing:true,label:'Ease in',min:.06,max:.5,step:.02,value:.22,unit:' s',
  hint:'Time to move from chase view into the hit shot. Adjust first-person timing under POV.'},
 {key:'hitOut',camera:'hit',timing:true,label:'Ease out',min:.1,max:.9,step:.02,value:.36,unit:' s',
  hint:'Time to glide back to your usual view. The camera can keep moving after normal speed returns.'},
 {key:'hitPan',camera:'hit',timing:true,label:'Camera movement',min:0,max:100,step:5,value:70,unit:'%',
  hint:'How much the camera automatically pulls back and follows the other rider. Your framing adjustments still apply.'},
 {key:'povHit',camera:'pov',label:'Stay in POV on hits',min:0,max:1,step:1,value:0,unit:'',toggle:true,
  hint:'On a hit, widen your view slightly at eye level. Turn off to glide back and see both riders.'},
 {key:'povEase',camera:'pov',label:'Zoom out time',min:.12,max:.64,step:.02,value:.36,unit:' s',
  hint:'How long the hit shot takes to open from first person. Higher values make the movement gentler.'},
 {key:'povFall',camera:'pov',label:'Stay in POV on wipeouts',min:0,max:1,step:1,value:0,unit:'',toggle:true,
  hint:'Follow your head through the fall. Turn off to watch the fall from behind.'},
 {key:'povTumble',camera:'pov',label:'Head rotation on falls',min:0,max:100,step:5,value:100,unit:'%',
  hint:'At 100% the view rolls with your head. Choose 0% for a steady horizon.'},
 {key:'shake',label:'Camera shake',min:0,max:1,step:1,value:1,unit:'',toggle:true},
 {key:'tremor',label:'Leg tremor',min:0,max:1,step:1,value:1,unit:'',toggle:true},
 {key:'squatVibration',label:'Squat vibration',min:0,max:1,step:1,value:1,unit:'',toggle:true,
  hint:'During a loaded squat, vibration travels from your hips to your shoulders and hands. Camera shake also lets you feel it in first person.'},
 {key:'vibrationStrength',label:'Vibration strength',min:0,max:300,step:5,value:100,unit:'%',
  hint:'How far your body and hands move during a loaded squat. At 200% the movement doubles.'},
 {key:'vibrationOnset',label:'Vibration starts at',min:0,max:10,step:.1,value:1.9,unit:' g',
  hint:'Leg load above which a squat starts to vibrate. Below 1 g, even a squat on flat water can vibrate.'},
 {key:'jumpMeter',label:'Show jump meter',min:0,max:1,step:1,value:1,unit:'',toggle:true,
  hint:'Show jump charge while squatting. You can also judge the charge by the bend in your knees.'},
 {key:'crowd',label:'Other surfers',min:0,max:200,step:5,value:100,unit:'%'},
 {key:'chargeJump',label:'Charge jump',min:0,max:1,step:1,value:1,unit:'',toggle:true,
  hint:'Hold to crouch, then release to jump. Turn off to jump immediately on press.'},
 {key:'tapHeight',label:'Tap height',min:.05,max:.8,step:.05,value:.15,unit:' m',
  hint:'Height of a quick tap on flat water.'},
 {key:'fullHeight',label:'Full jump height',min:.8,max:4,step:.1,value:1.8,unit:' m',
  hint:'Height of a fully charged jump on flat water. A rising wave can lift you higher.'},
 {key:'chargeTime',label:'Charge time',min:.2,max:2,step:.05,value:.6,unit:' s',
  hint:'Time to reach full power. You can keep holding until you want to jump.'},
 {key:'earlyRelease',label:'Early release',min:0,max:350,step:5,value:180,unit:' ms',
  hint:'How early you can release a squat before landing. The board pushes off at touchdown. Set to 0 to turn off early releases.'},
 {key:'airAngle',label:'Max air rotation',min:0,max:90,step:1,value:35,unit:'°'},
 // Thirds of a percent preserve the original two-thirds limit exactly.
 {key:'airNormal',label:'Without Shift',min:0,max:100,step:1/3,value:200/3,unit:'%'},
 {key:'airResponse',label:'Rotation speed',min:10,max:300,step:5,value:100,unit:'%'},
 {key:'squatAir',label:'Squat air boost',min:0,max:50,step:1,value:10,unit:'%',bonus:true,
  hint:'How much faster you twist the board in the air at full squat. Your maximum rotation stays the same.'},
 {key:'airSteer',label:'Air steering',min:0,max:600,step:5,value:100,unit:'%'},
 {key:'diveBoost',label:'Dive boost',min:0,max:600,step:5,value:100,unit:'%'},
 {key:'shoulderLimit',label:'Shoulder limit',min:5,max:200,step:1,value:56,unit:' g'},
 {key:'hipLimit',label:'Hip limit',min:5,max:200,step:1,value:72,unit:' g'},
 ...['cam','hit','replay'].flatMap(prefix=>{
   const replay=prefix==='replay';
   return [
     {key:prefix+'Yaw',label:'Side angle',min:replay?-180:-90,max:replay?180:90,step:1,value:replay?77:0,unit:'°'},
     {key:prefix+'Pitch',label:'Elevation',min:replay?-5:-15,max:replay?85:55,step:1,value:replay?16:0,unit:'°'},
     ...(replay?[]:[{key:prefix+'Distance',label:'Distance',min:55,max:175,step:1,value:100,unit:'%'}]),
     {key:prefix+'Zoom',label:'Zoom',min:65,max:160,step:1,value:100,unit:'%'}
   ].map(opt=>({...opt,camera:prefix}));
 }),
 ...waveSizes.flatMap(band=>waveControls.map(([suffix,label,min,max,step,value,unit,hint])=>
   ({key:band+suffix,label,min,max,step,value,unit,hint,band})))
];
export function simulationCount(percent){return Math.round(576*percent/100)}
export function coastOptions(raw={},defaults={}){
 // Old profiles used 100% for a 2 m swell. Convert once, then apply
 // the same bounds and tenth-metre steps as the slider.
 if(raw?.amplitudeM==null&&Number.isFinite(raw?.amplitude))raw={...raw,amplitudeM:raw.amplitude/50};
 const values={};
 for(const {key,min,max,step,value,toggle} of sliders){
   const f=toggle&&typeof raw?.[key]==='boolean'?Number(raw[key]):raw?.[key];
   const n=Number.isFinite(f)?Math.max(min,Math.min(max,min+step*Math.round((f-min)/step))):(defaults[key]??value);
   values[key]=step===1/3?Math.round(n*3)/3:step<1?Number(n.toFixed(2)):n;
 }
 // The look also selects the wave, so what you see is what you ride.
 if(raw?.realistic)values.realistic=1;
 return values;
}
// The starting Coast setup is independent of the reference values used
// for slider calibration, the scripted camera demo and physics tests.
export const coastDefaults=Object.freeze(coastOptions({
 angle:69,waterNormal:124/3,response:10,squatTurn:17,shiftBoost:200,drift:132,speed:425,
 tapHeight:.8,fullHeight:2.1,chargeTime:.3,mass:200,absorption:10,squatDamping:70,
 airAngle:64,airNormal:43,airResponse:120,squatAir:17,airSteer:600,diveBoost:475,
 tearOnContact:1,shoulderLimit:30,
 width:176,barrelSpeed:10,crowd:105,spacing:86,sharpness:35,roughness:125,
 pushback:105,immersion:90,particles:575,
 smallCount:140,smallAngle:32,smallWidth:110,smallHeight:110,
 mediumAngle:3,mediumWidth:50,
 largeCount:110,largeAngle:3,largeWidth:70,largeHeight:95,largeLength:110,largeSpeed:90,largeSharpness:105,
 vibrationStrength:220,spray:600,faceSpray:130,dropLife:0,
 camPitch:-9,camDistance:114,camZoom:114,
 hitSlow:1.3,hitSpeed:80,hitIn:.32,hitOut:.42,hitPan:100,hitYaw:-1,hitPitch:-9,hitDistance:127,hitZoom:115,
 replayYaw:15,replayPitch:6,povHit:1,povEase:.48,povFall:1
}));
// The realistic run keeps the same handling and course. Its camera sits
// further back so the whole height of the wave fits in the picture.
export const realisticDefaults=Object.freeze(coastOptions({
 ...coastDefaults,realistic:1,camPitch:-7,camDistance:165,camZoom:100
}));
// Both looks share one saved profile, so handling, course and swell carry
// over. Only the chase camera is kept for each of them.
const lensKeys=['camYaw','camPitch','camDistance','camZoom'];
export const lensOf=options=>Object.fromEntries(lensKeys.map(key=>[key,options[key]]));
export function lookOptions(options,realistic,lens){
 return coastOptions({...options,realistic,...lens},realistic?realisticDefaults:coastDefaults);
}
// Give both sides of the preferred handling value half the travel. Keyboard
// steps and saved options stay in degrees, percent and km/h.
export function sliderPosition(opt,n){
 if(!opt.centered)return n;
 const span=n<opt.value?opt.value-opt.min:opt.max-opt.value;
 return 100+Math.round(100*(n-opt.value)/span);
}
export function sliderValue(opt,pos){
 if(!opt.centered)return pos;
 const span=pos<100?opt.value-opt.min:opt.max-opt.value;
 return opt.value+Math.round((pos-100)*span/100);
}
// Resolve the controls once per edit, then share the coefficients with
// every simulated contact and all the shaders that sample the same ocean.
// Each set occupies 8 consecutive floats in the GPU uniform array.
export function waveParameters(options){
 // Floats 24 to 27 describe the breaking section. The time intercept
 // and active section are set on entering the first barrel. Float 28 is
 // the realistic wave, zero on the classic course.
 const values=new Float32Array(32);
 const rate=Math.min(1,30/options.spacing);
 const phasePerMetre=2*Math.PI/options.spacing;
 const along=(Math.PI*2/.125)/options.length;
 waveSizes.forEach((key,i)=>{
   const get=suffix=>options[key+suffix]*.01;
   const density=get('Count'),tilt=options[key+'Angle']*Math.PI/180;
   const width=get('Width')*Math.PI*.5;
   values.set([density,Math.tan(tilt)*phasePerMetre/(along*rate),-Math.cos(width),
     density?get('Height'):0,1/get('Length'),get('Speed'),get('Sharpness'),Math.sin(width)],8*i);
 });
 values.set([along,options.speed/3.6*options.barrelSpeed*.01,0,-100],24);
 values[28]=options.realistic?surfScale(options):0;
 return values;
}
// Crest height over the trough, relative to the swell amplitude. At the
// starting 2.5 m swell on a 176 m course this is a 10 m wave face.
function surfScale({amplitudeM,width}){
 const height=amplitudeM/2;
 return 8*Math.min(1,Math.sqrt(1.25/Math.max(1.25,height)))*Math.min(1.2,Math.max(.6,Math.sqrt(width/176)));
}
export function coastScale(options){
 const lateral=Math.sqrt(options.width/19.3);
 return {
   lateral,
   bands:waveParameters(options),
   longitudinal:(Math.PI*2/.125)/options.length,
   height:options.amplitudeM/2,
   sharpness:options.sharpness/100,
   roughness:options.roughness/100,
   frequency:2*Math.PI*lateral/(.52*options.spacing),
   // Keep wide swells approaching shore at a shallow angle.
   rate:Math.min(1,30/options.spacing),
   left:4*lateral-options.width
 };
}
