// How often to draw on a fast screen. It gets every refresh while the picture
// keeps up. When frames go missing it gets every second one, because an even
// 60 looks smoother than a restless 90. A 60 Hz screen never skips.
const slowest=.0185;   // seconds between pictures, a little more than 1/60
export function makePace(){
 let beat=1/60,low=1,seen=0,before=0,drawn=0,every=1,missed=0,steady=0,wait=600;
 return {
   get every(){return every},
   // Seconds, called on each refresh. False when this one should be skipped.
   due(now){
     const gap=now-before;before=now;
     // The shortest gap of the last refreshes is the beat of the screen. It
     // changes when the window moves to another one or power saving sets in.
     if(gap>.002)low=Math.min(low,gap);
     if(++seen>=90){beat=Math.min(low,1/30);low=1;seen=0;while(every>1&&every*beat>slowest)every--}
     const since=now-drawn;
     if(since<(every-.5)*beat)return false;
     drawn=now;
     // A pause or a hidden tab is not a missed frame.
     if(since>.25)return true;
     const late=since>(every+.5)*beat;
     missed=Math.max(0,missed+(late?1:-.05));steady=late?0:steady+1;
     if(missed>6&&(every+1)*beat<slowest){every++;missed=steady=0;wait=Math.min(9600,wait*2)}
     else if(every>1&&steady>wait){every--;missed=steady=0}
     return true;
   }
 };
}
