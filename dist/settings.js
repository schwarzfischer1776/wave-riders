export const waveSizes=['small','medium','large'];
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
 {key:'response',label:'Steering response',min:1,max:120,step:1,value:20,centered:true,unit:'%'},
 {key:'drift',label:'Drift',min:0,max:150,step:1,value:95,centered:true,unit:'%'},
 {key:'speed',label:'Top speed',min:60,max:540,step:5,value:300,unit:' km/h'},
 {key:'hearts',label:'Starting hearts',min:1,max:3,step:2,value:1,unit:'',choice:true},
 {key:'width',label:'Course width',min:20,max:500,step:2,value:56,unit:' m'},
 {key:'length',label:'Along-course wavelength',min:40,max:200,step:5,value:105,unit:' m'},
 {key:'spacing',label:'Mean crest spacing',min:8,max:300,step:1,value:36,unit:' m'},
 {key:'amplitudeM',label:'Wave amplitude',min:0,max:10,step:.1,value:2.5,unit:' m'},
 {key:'pushback',label:'Water pushback',min:0,max:200,step:5,value:100,unit:'%'},
 {key:'barrelSpeed',label:'Barrel speed',min:0,max:100,step:5,value:50,unit:'%'},
 {key:'absorption',label:'Bump absorption',min:0,max:100,step:5,value:45,unit:'%'},
 {key:'mass',label:'Rider + board mass',min:35,max:200,step:5,value:85,unit:' kg'},
 {key:'immersion',label:'Board submersion',min:0,max:600,step:5,value:100,unit:'%'},
 {key:'particles',label:'Simulated particles',min:25,max:600,step:25,value:100,unit:'%'},
 {key:'spray',label:'Visible particles',min:0,max:600,step:5,value:100,unit:'%'},
 {key:'sharpness',label:'Crest sharpness',min:0,max:200,step:5,value:100,unit:'%'},
 {key:'roughness',label:'Surface roughness',min:0,max:300,step:5,value:100,unit:'%'},
 {key:'shake',label:'Camera shake',min:0,max:1,step:1,value:1,unit:'',toggle:true},
 {key:'tremor',label:'Leg tremor',min:0,max:1,step:1,value:1,unit:'',toggle:true},
 {key:'crowd',label:'Other surfers',min:0,max:200,step:5,value:100,unit:'%'},
 {key:'airAngle',label:'Max air rotation',min:0,max:90,step:1,value:35,unit:'°'},
 {key:'airResponse',label:'Rotation speed',min:10,max:300,step:5,value:100,unit:'%'},
 {key:'airSteer',label:'Air steering',min:0,max:600,step:5,value:100,unit:'%'},
 {key:'diveBoost',label:'Dive boost',min:0,max:600,step:5,value:100,unit:'%'},
 {key:'shoulderLimit',label:'Shoulder limit',min:5,max:200,step:1,value:56,unit:' g'},
 {key:'hipLimit',label:'Hip limit',min:5,max:200,step:1,value:72,unit:' g'},
 ...waveSizes.flatMap(band=>waveControls.map(([suffix,label,min,max,step,value,unit,hint])=>
   ({key:band+suffix,label,min,max,step,value,unit,hint,band})))
];
export function simulationCount(percent){return Math.round(576*percent/100)}
export function coastOptions(raw={}){
 // Old profiles used 100% for a 2 m swell. Convert once, then apply
 // the same bounds and tenth-metre steps as the slider.
 if(raw?.amplitudeM==null&&Number.isFinite(raw?.amplitude))raw={...raw,amplitudeM:raw.amplitude/50};
 const values={};
 for(const {key,min,max,step,value} of sliders){
   const f=raw?.[key];
   const n=Number.isFinite(f)?Math.max(min,Math.min(max,min+step*Math.round((f-min)/step))):value;
   values[key]=step<1?Number(n.toFixed(2)):n;
 }
 return values;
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
 // The last four floats describe the breaking section. The time
 // intercept and active section are set on entering the first barrel.
 const values=new Float32Array(28);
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
 return values;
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
