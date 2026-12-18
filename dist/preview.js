import {coastScale,waveSizes} from './settings.js';
import {waveCrest} from './water.js';

const palette=['#74e6e1','#ffdb42','#ff9264'];
const narrow=matchMedia('(max-width: 700px)');
let current=null;
narrow.addEventListener('change',()=>{
 if(current?.svg.isConnected)drawWavePreview(current.svg,current.options);
});

// Show three slices of the same distance. The profile uses the game's
// crest equation. The inset looks down on the angle of a finite front.
export function drawWavePreview(svg,options){
 current={svg,options};
 const {bands,sharpness,rate}=coastScale(options),compact=narrow.matches;
 const w=compact?306:292,h=compact?81:103;
 svg.setAttribute('viewBox',compact?'0 0 306 255':'0 0 900 106');
 const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
 const captions=[];
 const panes=waveSizes.map((key,i)=>{
   const color=palette[i],a=8*i,n=bands[a],mult=[1.61,.43,1][i];
   const angle=options[key+'Angle'],active=options.amplitudeM>0&&n>0&&bands[a+3]>0;
   const gap=options.spacing/(mult*n),sweeps=mult*n*3;
   const label=active?'≈ '+Number(gap.toFixed(1))+' m apart':'Off';
   const name=key.toUpperCase(),y=compact?49:61;
   const facing=(angle>0?'+':'')+angle+'°';
   captions.push(key+' waves '+(active?label+' at '+facing:'off'));
   const width=w-89,period=width/Math.max(.05,sweeps);
   const length=Math.min(compact?18:27,19/Math.sqrt(bands[a+4]));
   const amp=(compact?15:19)*Math.min(1.5,Math.sqrt(bands[a+3]*options.amplitudeM/2.5))*[.6,.79,1][i];
   const bevel=Math.min(2,sharpness*bands[a+6]*(i===0?.84:1));
   const parts=[];
   const dx=Math.min(period,width*2);
   for(let j=0;j<=300;j++){
     const x=(width+dx)*j/300;
     const f=1.57079633+(x-width*.44)/period*2*Math.PI;
     const height=active?waveCrest(f,bevel,bands[a+2],bands[a+7]):0;
     parts.push((j?'L':'M')+x.toFixed(1)+' '+(y-height*amp).toFixed(2));
   }
   const speed=bands[a+5]*rate;
   const duration=active&&speed?Math.min(120,2*Math.PI/(.69*speed*mult*n)):0;
   const travel=duration&&!reduce&&period<=width*2?
     '<animateTransform attributeName="transform" type="translate" values="0 0;'+(-period).toFixed(2)+' 0" dur="'+duration.toFixed(2)+'s" repeatCount="indefinite"/>':'';
   const plan=w-36,cy=compact?49:61;
   const arcs=[-11,0,11].map(k=>'<path d="M'+k+' '+(-length)+' q-4 '+length+' 0 '+(2*length)+'" stroke="'+color+'" stroke-width="'+(1+options[key+'Width']*.012)+'" stroke-linecap="round"/>').join('');
   return '<g transform="translate('+(compact?0:i*304)+' '+(compact?i*87:1)+')">'+
     '<rect width="'+w+'" height="'+h+'" rx="10" fill="#062035" stroke="#52859f" stroke-opacity=".42"/>'+
     '<g font-family="Inter,sans-serif" font-size="12" font-weight="700">'+
     '<text x="12" y="19" fill="'+color+'" letter-spacing="1.2">'+name+'</text>'+
     '<text x="'+(width+12)+'" y="19" text-anchor="end" fill="#d9e8ef">'+label+'</text></g>'+
     '<defs><clipPath id="clip-'+key+'"><rect width="'+width+'" y="24" height="'+(h-28)+'"/></clipPath></defs>'+
     '<g transform="translate(12 0)" clip-path="url(#clip-'+key+')">'+
     '<path d="M0 '+y+'h'+width+'" stroke="#547185" stroke-dasharray="3 4"/>'+
     '<g opacity="'+(active?1:.35)+'">'+travel+'<path d="'+parts.join('')+'V'+h+'H0Z" fill="'+color+'" fill-opacity=".09"/>'+
     '<path d="'+parts.join('')+'" stroke="'+color+'" stroke-width="2" stroke-linejoin="round"/></g></g>'+
     '<path d="M'+(w-68)+' 10V'+(h-10)+'" stroke="#325265"/>'+
     '<g transform="translate('+plan+' '+cy+')"><path d="M0 -27V27" stroke="#94a7ba" stroke-dasharray="2 3"/>'+
     '<g transform="rotate('+(-angle)+')" opacity="'+(active?.92:.17)+'">'+arcs+'</g></g>'+
     '<text x="'+plan+'" y="17" font-size="12" font-family="Jet,monospace" text-anchor="middle" fill="#e1f3fc">'+facing+'</text></g>';
 });
 svg.setAttribute('aria-label',captions.join('. '));
 svg.innerHTML=panes.join('');
}
