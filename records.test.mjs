import assert from 'node:assert/strict';
import {createRecords} from './dist/records.js';

const data=new Map([['wr.best.Coast','42']]);
let writes=0,readable=true,writable=true;
const storage={
 getItem(key){
   if(!readable)throw new Error('Read blocked');
   return data.get(key)??null;
 },
 setItem(key,value){
   writes++;
   if(!writable)throw new Error('Quota exceeded');
   data.set(key,value);
 }
};
const {best,record}=createRecords(()=>storage);
assert.equal(best('Coast'),42);
assert.equal(best('High Seas'),0);
for(const points of [-3,0,42.4,NaN,Infinity])assert.equal(record('Coast',points),true);
assert.equal(writes,0);
assert.equal(record('High Seas',30.5),true);
assert.equal(data.get('wr.best.High Seas'),'31');
assert.equal(best('Coast'),42);

// Check for a newer record from another tab even if best() wasn't called again.
data.set('wr.best.Coast','80');
assert.equal(record('Coast',70),true);
assert.equal(writes,1);
assert.equal(best('Coast'),80);

writable=false;
assert.equal(record('Coast',96),false);
assert.equal(best('Coast'),96);
assert.equal(record('Coast',96),true);
assert.equal(record('Coast',85),true);
assert.equal(writes,2);
assert.equal(data.get('wr.best.Coast'),'80');
assert.equal(best('High Seas'),31);

// Reading can fail even when writing is possible. Preserve the unseen best.
writable=true;
readable=false;
data.set('wr.best.Coast','120');
assert.equal(best('Coast'),96);
assert.equal(record('Coast',101),false);
assert.equal(best('Coast'),101);
assert.equal(writes,2);
readable=true;
assert.equal(best('Coast'),120);
assert.equal(record('Coast',123),true);
assert.equal(createRecords(()=>storage).best('Coast'),123);

const blocked=createRecords(()=>{throw new Error('Storage disabled')});
assert.equal(blocked.record('Coast',23.8),false);
assert.equal(blocked.record('Coast',12),true);
assert.equal(blocked.best('Coast'),24);
assert.equal(blocked.best('High Seas'),0);
for(const invalid of ['-2','NaN','Infinity','5.5','garbage']){
 data.set('wr.best.High Seas',invalid);
 assert.equal(createRecords(()=>storage).best('High Seas'),0);
}
console.log('Personal bests and session fallback passed.');
