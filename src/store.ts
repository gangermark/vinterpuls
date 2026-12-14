export type Entry={sessionId:string;programId:string;completed:true;performedDate?:string;garminActivityId?:string;activityType:'running'|'spinning'|'runningStrength';distanceKm?:number;durationMinutes?:number;averageHeartRate?:number;perceivedExertion?:number;notes?:string};
export const programId='vinter-2026-12v';
let connection:Promise<IDBDatabase>;
function db(){return connection??=new Promise((resolve,reject)=>{const req=indexedDB.open('vinterpuls',2);req.onupgradeneeded=()=>{for(const name of ['entries','schedule'])if(!req.result.objectStoreNames.contains(name))req.result.createObjectStore(name,{keyPath:'key'})};req.onblocked=()=>reject(new Error('Stäng andra öppna Vinterpuls-flikar och öppna appen igen för att uppdatera den lokala lagringen.'));req.onsuccess=()=>{req.result.onversionchange=()=>req.result.close();resolve(req.result)};req.onerror=()=>reject(req.error)})}
export async function readEntries():Promise<Entry[]>{const d=await db();return new Promise((resolve,reject)=>{const r=d.transaction('entries').objectStore('entries').getAll();r.onsuccess=()=>resolve(r.result.map(({key,...entry})=>entry));r.onerror=()=>reject(r.error)})}
export async function writeEntries(entries:Entry[],removeId?:string,schedule?:Record<string,string>){const d=await db();return new Promise<void>((resolve,reject)=>{const tx=d.transaction(schedule?['entries','schedule']:['entries'],'readwrite');const s=tx.objectStore('entries');if(removeId)s.delete(programId+':'+removeId);if(schedule){const plan=tx.objectStore('schedule');Object.entries(schedule).forEach(([sessionId,date])=>{const key=programId+':'+sessionId;const req=plan.get(key);req.onsuccess=()=>plan.put({...req.result,key,sessionId,date,programId})})}entries.forEach(e=>s.put({...e,key:e.programId+':'+e.sessionId}));tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error)})}

export async function readSchedule():Promise<Record<string,string>>{const d=await db();return new Promise((resolve,reject)=>{const r=d.transaction('schedule').objectStore('schedule').getAll();r.onsuccess=()=>resolve(Object.fromEntries(r.result.filter(x=>x.programId===programId).map(x=>[x.sessionId,x.date])));r.onerror=()=>reject(r.error)})}
export async function writeSchedule(schedule:Record<string,string>){await writeEntries([],undefined,schedule)}

/** Sparar anpassat fredagsmål i samma planeringsdatabas som flyttade datum. */
export async function readPlannedDistances():Promise<Record<string,number>>{
 const d=await db();return new Promise((resolve,reject)=>{const r=d.transaction('schedule').objectStore('schedule').getAll();
  r.onsuccess=()=>resolve(Object.fromEntries(r.result.filter(x=>x.programId===programId&&[4,5,6].includes(x.plannedDistanceKm)).map(x=>[x.sessionId,x.plannedDistanceKm])));
  r.onerror=()=>reject(r.error);
 });
}
export async function writePlannedDistances(values:Record<string,number>,originalDates:Record<string,string>):Promise<void>{
 for(const [id,km]of Object.entries(values))if(!/^w(?:0[7-9]|1[0-2])-d3$/.test(id)||![4,5,6].includes(km)||!originalDates[id])throw Error('Ogiltig planerad fredagsdistans');
 const d=await db();return new Promise((resolve,reject)=>{const tx=d.transaction('schedule','readwrite');const store=tx.objectStore('schedule');
 for(const [sessionId,plannedDistanceKm]of Object.entries(values)){const key=programId+':'+sessionId;const r=store.get(key);r.onsuccess=()=>store.put({...r.result,key,sessionId,programId,date:r.result?.date??originalDates[sessionId],plannedDistanceKm});}
 tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);
 });
}
