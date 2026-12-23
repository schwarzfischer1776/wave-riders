import assert from 'node:assert/strict';
import {makePace} from './dist/pace.js';

// A browser on a screen with the given refresh rate. One picture may be in
// the works while the next is prepared, as Chrome does it.
function play(pace,hz,cost,seconds,from=1){
 const beat=1/hz,shown=[];let busy=from,ready=from;
 for(let n=Math.ceil(from/beat);n*beat<from+seconds;n++){
   const now=n*beat;
   if(now<ready-1e-9)continue;
   if(!pace.due(now+.0002*Math.sin(n*7.1)))continue;
   shown.push(now);ready=busy;busy=Math.max(busy,now)+(typeof cost==='function'?cost(now):cost);
 }
 return shown.slice(1).map((t,i)=>t-shown[i]);
}
const uneven=gaps=>{const mean=gaps.reduce((a,b)=>a+b)/gaps.length;return gaps.filter(g=>Math.abs(g-mean)>.3*mean).length/gaps.length};
const rate=gaps=>gaps.length/gaps.reduce((a,b)=>a+b);
const late=gaps=>gaps.slice(-Math.floor(gaps.length*.6));

{ // An ordinary screen draws every refresh, fast or slow.
 for(const cost of [.004,.012,.022]){const p=makePace();play(p,60,cost,20);assert.equal(p.every,1)}
}
{ // A picture that keeps up gets the full rate of a fast screen.
 const p=makePace(),gaps=play(p,120,.006,20);
 assert.equal(p.every,1);assert.ok(rate(gaps)>118);
}
{ // One that almost keeps up settles on an even 60.
 const plain=play({due:()=>true},120,.0105,20),p=makePace(),gaps=late(play(p,120,.0105,20));
 assert.ok(uneven(plain)>.2,'the test browser does not stutter');
 assert.equal(p.every,2);assert.ok(uneven(gaps)<.01,`${uneven(gaps)} of the frames are uneven`);
 assert.ok(Math.abs(rate(gaps)-60)<1);
}
{ // It never goes below 60 for smoothness, whatever the screen.
 for(const hz of [90,120,144,165,240]){
   const p=makePace(),gaps=late(play(p,hz,.0125,30));
   assert.ok(rate(gaps)>54,`${hz} Hz shows ${rate(gaps)}`);
 }
}
{ // After a heavy stretch it tries the full rate again, and not all the time.
 const p=makePace();let changes=0,last=1;
 const watch={due:t=>{const d=p.due(t);if(p.every!==last){last=p.every;changes++}return d}};
 play(watch,120,t=>t<8?.0105:.005,60);
 assert.equal(p.every,1);
 const heavy=makePace();changes=0;last=1;
 play({due:t=>{const d=heavy.due(t);if(heavy.every!==last){last=heavy.every;changes++}return d}},120,.0105,180);
 assert.ok(changes<10,`${changes} changes in three minutes`);
}
{ // A single hitch, a pause and a move to a slow screen change nothing.
 const p=makePace();play(p,120,t=>Math.abs(t-5)<.004?.12:.005,10);assert.equal(p.every,1);
 play(p,120,.005,5,30);assert.equal(p.every,1);
 const q=makePace();play(q,120,.0105,10);assert.equal(q.every,2);
 const gaps=play(q,60,.0105,10,12);assert.ok(rate(late(gaps))>58,`${rate(late(gaps))} on the slow screen`);
}
console.log('Even frame pacing on fast screens, retries, hitches and a change of screen passed.');
