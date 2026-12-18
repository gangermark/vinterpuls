import assert from 'node:assert/strict';
import {createWorker} from '../worker/index.mjs';

// Synthetic test data only. No Cloudflare, Garmin credentials, real IDs or GPS.
const activityId='987654321';
const appToken='synthetic-research-token-32-characters';
const origin='https://gangermark.github.io';
const claims={exp:Math.floor(Date.now()/1000)+3600};
const jwt='e30.'+Buffer.from(JSON.stringify(claims)).toString('base64url')+'.dummy';

const fit=new Uint8Array([14,16,0,0,0,0,0,0,46,70,73,84,0,0,0,0]);
function storedZip(data) {
  const name=new TextEncoder().encode('test.fit');
  const l=new Uint8Array(30+name.length),ld=new DataView(l.buffer);
  ld.setUint32(0,0x04034b50,true);ld.setUint16(4,20,true);
  ld.setUint32(18,data.length,true);ld.setUint32(22,data.length,true);
  ld.setUint16(26,name.length,true);l.set(name,30);
  const c=new Uint8Array(46+name.length),cd=new DataView(c.buffer);
  cd.setUint32(0,0x02014b50,true);cd.setUint16(4,20,true);cd.setUint16(6,20,true);
  cd.setUint32(20,data.length,true);cd.setUint32(24,data.length,true);
  cd.setUint16(28,name.length,true);c.set(name,46);
  const e=new Uint8Array(22),ed=new DataView(e.buffer);
  ed.setUint32(0,0x06054b50,true);ed.setUint16(8,1,true);ed.setUint16(10,1,true);
  ed.setUint32(12,c.length,true);ed.setUint32(16,l.length+data.length,true);
  const out=new Uint8Array(l.length+data.length+c.length+e.length);
  let p=0;for(const x of [l,data,c,e]){out.set(x,p);p+=x.length;}
  return out;
}
const zipped=storedZip(fit);

const sdk={
  Stream:{fromByteArray:x=>x},
  Decoder:class{
    isFIT(){return true;}
    checkIntegrity(){return true;}
    read(){return {errors:[],messages:{
      workoutStepMesgs:[{messageIndex:0,intensity:'warmup'},{messageIndex:1,intensity:'active'},
        {messageIndex:2,intensity:'rest'},{messageIndex:3,intensity:'cooldown'}],
      lapMesgs:[0,1,2,3].map((n)=>({
        wktStepIndex:n,avgHeartRate:140+n,totalTimerTime:300,totalDistance:900,
        enhancedAvgSpeed:3,avgPower:240,positionLat:123456,
        timestamp:'PRIVATE-TIME'
      })),
      recordMesgs:[{heartRate:140,speed:3,cadence:85,power:240,distance:250,positionLong:234567}]
    }};}
  }
};
let garminCalls=0,dbReads=0,dbWrites=0;
const upstream=async url=>{
  garminCalls++;
  if(url.includes('personal-api-key/token'))return new Response(jwt);
  if(url.includes('/download-service/files/activity/')){
    assert(url.endsWith('/'+activityId));
    return new Response(zipped,{status:200,headers:{'Content-Type':'application/zip'}});
  }
  throw Error('Unexpected upstream route');
};
const db={prepare(sql){
  if(!sql.startsWith('SELECT garmin_id FROM activities WHERE garmin_id=?')){
    dbWrites++;throw Error('D1 mutation forbidden in research');
  }
  dbReads++;return {bind:id=>({first:async()=>id===activityId?{garmin_id:id}:null})};
}};
const env={GARMIN_API_KEY:'synthetic-secret',APP_ACCESS_TOKEN:appToken,DB:db,
  ALLOWED_ORIGIN:origin,FIT_SEGMENT_PROBE_ENABLED:'true'};
const worker=createWorker(upstream,sdk);
const url=id=>'/research/fit-segments?activityId='+id;
const req=(path,auth=appToken,site=origin)=>new Request('https://vinterpuls.test'+path,{
  headers:{Authorization:'Bearer '+auth,Origin:site}
});

// A plain production Worker cannot expose the research route even with the flag enabled.
assert.equal((await createWorker(upstream).fetch(req(url(activityId)),env)).status,404);
assert.equal(garminCalls,0);
assert.equal(dbReads,0);
assert.equal((await worker.fetch(req(url(activityId)),{...env,FIT_SEGMENT_PROBE_ENABLED:'false'})).status,404);
assert.equal((await worker.fetch(req(url(activityId),'invalid'),env)).status,401);
assert.equal((await worker.fetch(req(url(activityId),appToken,'https://evil.test'),env)).status,403);
assert.equal((await worker.fetch(req(url('invalid')),env)).status,400);
assert.equal((await worker.fetch(req(url('999999999')),env)).status,404);
assert.equal(garminCalls,0);

const response=await worker.fetch(req(url(activityId)),env);
assert.equal(response.status,200);
const body=await response.json();
assert.equal(body.available,true);
assert.equal(body.downloadHttpStatus,200);
assert.deepEqual(body.classifiedLaps,{warmup:1,work:1,recovery:1,cooldown:1,unknown:0});
assert.equal(body.lapsLinkedToWorkoutStep,4);
assert.equal(body.recordChannelCoverage.heartRate,1);
assert.ok(garminCalls>0);
assert.equal(dbWrites,0);
assert.ok(dbReads>0);
const serial=JSON.stringify(body);
for(const value of [activityId,appToken,'synthetic-secret','positionLat','positionLong',
  'PRIVATE-TIME','avgHeartRate','paceSecondsPerKm','123456','234567']){
  assert(!serial.includes(value),'Research response contains private value: '+value);
}
assert.equal((await worker.fetch(req(url(activityId)),{...env,FIT_SEGMENT_PROBE_ENABLED:'false'})).status,404);
console.log('PASS: researcher-only route disabled by default, authenticated, D1 read-only, anonymous coverage');
