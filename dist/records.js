// Keep the highest score seen on this page even if storage becomes unavailable.
export function createRecords(getStorage=()=>localStorage){
 const scores=new Map();
 const key=track=>'wr.best.'+track;
 function refresh(track){
   try{
     const storage=getStorage();
     const saved=Number(storage.getItem(key(track)));
     if(Number.isSafeInteger(saved)&&saved>(scores.get(track)??0))scores.set(track,saved);
     return storage;
   }catch{return null}
 }
 function best(track){
   refresh(track);
   return scores.get(track)??0;
 }
 function record(track,points){
   const score=Math.round(points);
   if(!Number.isSafeInteger(score)||score<=0)return true;
   const storage=refresh(track);
   if(score<=(scores.get(track)??0))return true;
   scores.set(track,score);
   // A failed read could hide a higher score. Never overwrite it blindly.
   if(!storage)return false;
   try{storage.setItem(key(track),String(score));return true}
   catch{return false}
 }
 return {best,record};
}
