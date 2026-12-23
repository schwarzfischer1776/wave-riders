import assert from 'node:assert/strict';
import {readFileSync,readdirSync,mkdtempSync,rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Ride} from './dist/ride.js';
import {coastDefaults,realisticDefaults,coastOptions,coastScale,lookOptions,lensOf,waveParameters} from './dist/settings.js';
import {axis,shore,lipReach,breakAt,spent,hollowness,surfHeight,surfFace,lipThrow,curlX,curlY,washout} from './dist/water.js';

// A look selects the wave and brings its own chase camera. Handling, course
// and swell carry over both ways, and a saved profile keeps its look.
const tuned=coastOptions({...coastDefaults,angle:85,crowd:40,amplitudeM:1.9,hitZoom:133,camZoom:130});
const there=lookOptions(tuned,1,lensOf(realisticDefaults)),back=lookOptions(there,0,lensOf(tuned));
assert.deepEqual(back,tuned);assert.ok(!('realistic' in back));
assert.deepEqual([there.realistic,there.angle,there.crowd,there.amplitudeM,there.hitZoom],[1,85,40,1.9,133]);
assert.deepEqual(lensOf(there),lensOf(realisticDefaults));
assert.equal(coastOptions(JSON.parse(JSON.stringify(there))).realistic,1);
for(const options of [coastDefaults,coastOptions()])assert.deepEqual([...waveParameters(options).slice(28)],[0,0,0,0]);

// The wall rises without a step or a dip from the trough to the crest and
// runs out behind it, on the open shoulder and inside a hollow section.
for(const hollow of [0,.2,.5,.8,1]){
 let last=surfFace(-12,hollow),top=0;
 for(let d=-12;d<=24;d+=.01){
   const h=surfFace(d,hollow);
   assert.ok(Math.abs(surfFace(d+1e-7,hollow)-h)<1e-3,'Step at '+d);
   // The shoulder tops out at 4.8, just past the edge of the course at 4.
   if(d>.4&&d<4.7)assert.ok(h>=last-1e-9,'Dip at '+d);
   top=Math.max(top,h);last=h;
 }
 assert.ok(top>.92&&top<1.01&&surfFace(24,hollow)===0&&surfFace(-12,hollow)===0);
 // The lip grows out of the face, clears an apex and falls to the trough.
 assert.equal(curlX(0),4.4);assert.equal(curlY(0,hollow),surfFace(4.4,hollow));
 assert.ok(Math.abs(curlY(1-1e-9,hollow)-curlY(1,hollow))<1e-6&&Math.abs(curlX(1-1e-9)-curlX(1))<1e-6);
 assert.ok(Math.abs(curlY(2,hollow))<1e-9&&curlX(2)<0);
 for(let p=1.1;p<1.9;p+=.1){
   const bend=curlY(p+.05,hollow)-2*curlY(p,hollow)+curlY(p-.05,hollow);
   assert.ok(bend<0&&Math.abs(bend+2*.0025*curlY(1,hollow))<1e-9,'Not a free fall');
 }
}

// Physics and pictures sample one wave: crest height, lip and a spent bore.
const course=coastScale(realisticDefaults),{bands,sharpness,frequency,rate,height}=course;
let tallest=0,bore=0,open=0,tubes=0;
for(let s=0;s<1200;s+=2)for(const t of [0,7.3,31]){
 const face=surfHeight(s,t,bands)*height,crest=shore(axis(s,t)+5.1,s,t,sharpness,frequency,height,rate,bands);
 assert.ok(Number.isFinite(crest)&&face>2&&face<15);
 assert.equal(lipReach(s,t,bands),curlX(lipThrow(s,t,bands)));
 assert.ok(hollowness(s,t,bands)<=breakAt(s,t)&&lipThrow(s,t,bands)<=2);
 tallest=Math.max(tallest,face);
 if(breakAt(s,t)>.95&&spent(s,t,bands)<.05)tubes++;
 if(breakAt(s,t)<.05)open++;
}
assert.ok(tallest>8.5&&tubes>200&&open>100);
const classic=coastScale(coastDefaults).bands;
assert.notEqual(shore(axis(80,0)+4,80,0,1,1,1.25,1,bands),shore(axis(80,0)+4,80,0,1,1,1.25,1,classic));

// Hold the pocket at different frame rates. The board stays on the water,
// passes through barrels and scores exactly as on the classic course.
for(const hz of [60,120,144]){
 const r=new Ride(false,()=>{},4,coastOptions({...realisticDefaults,crowd:0,particles:100}));
 assert.ok(r.x>r.coast.left&&r.x<r.center()+4*r.coast.lateral);
 let tube=0;
 for(let i=0;i<hz*24;i++){
   const want=Math.max(-.6,Math.min(.6,(1.6-(r.x-r.center())/r.coast.lateral)*.35));
   r.tick(1/hz,{up:true,right:r.heading<want-.04,left:r.heading>want+.04});
   for(const key of ['x','y','d','speed','points','gLoad'])assert.ok(Number.isFinite(r[key]),key);
   assert.ok(r.y>r.surface(r.x,r.d,r.t)-1.5,'Sank below the wave');
   if(r.tube)tube+=1/hz;
 }
 assert.ok(!r.over&&r.distance>900&&r.barrels>0&&tube>1&&r.points>500);
}

// The realistic modules load without a page. The standalone edition holds
// every module of the game, each one after those it imports.
const root=fileURLToPath(new URL('.',import.meta.url)),sources=readdirSync(join(root,'dist')).filter(f=>f.endsWith('.js')&&f!=='three.module.js');
for(const f of sources)if(f.startsWith('hd'))await import('./dist/'+f);
const folder=mkdtempSync(join(tmpdir(),'wave-riders-'));
try{
 const page=join(folder,'game.html');execFileSync(process.execPath,[join(root,'offline.mjs'),page]);
 const built=readFileSync(page,'utf8'),place=name=>built.indexOf('lib["'+name+'"]=(()=>{');
 for(const f of sources){
   const name=f.slice(0,-3);assert.ok(place(name)>0,name+' is missing from the standalone edition');
   for(const [,used] of readFileSync(join(root,'dist',f),'utf8').matchAll(/^import .+? from ['"]\.\/(.+?)\.js['"]/gm))
     assert.ok(place(used)<place(name)&&place(used)>0,name+' loads before '+used);
 }
 assert.ok(!/^\s*(import|export) /m.test(built.slice(place('settings'))),'An import or export was not translated');
}finally{rmSync(folder,{recursive:true})}
console.log('Realistic wave, shared settings, frame rates and standalone modules passed.');
