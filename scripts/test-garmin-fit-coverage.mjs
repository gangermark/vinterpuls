import assert from 'node:assert/strict';
import {deflateRawSync} from 'node:zlib';
import {summarizeGarminFitDownload,summarizeFitMessages} from '../worker/fit-coverage.mjs';
import {createWorker} from '../worker/index.mjs';

const le16=n=>[n&255,(n>>8)&255];
const le32=n=>[n&255,(n>>8)&255,(n>>16)&255,(n>>24)&255];
const msgDef=(local,globalNo,fields)=>[
 0x40|local,0,0,...le16(globalNo),fields.length,
 ...fields.flatMap(([n,size,type])=>[n,size,type])
];
const msg=(local,data)=>[local,...data];
function buildSyntheticFit({withStepIndex=true,enhancedSpeed=true}={}){
 const lapFields=[
  ...(withStepIndex?[[71,2,132]]:[]), // wkt_step_index
  [15,1,2], // avg_heart_rate
  enhancedSpeed?[110,4,134]:[13,2,132], // enhanced_avg_speed OR avg_speed
  [19,2,132], // avg_power; must not be interpreted as workout step index
 ];
 const lap=(step,hr,speed,power)=>[
  ...(withStepIndex?le16(step):[]),
  hr,
  ...(enhancedSpeed?le32(speed):le16(speed)),
  ...le16(power)
 ];
 const body=new Uint8Array([
  ...msgDef(0,19,lapFields),
  ...msg(0,lap(0,156,2450,270)),
  ...msg(0,lap(1,142,2200,240)),
  ...msgDef(1,20,[[3,1,2],[6,2,132],[4,1,2],[7,2,132],[5,4,134]]),
  ...msg(1,[166,100,0,89,250,0,10,0,0,0]),
  ...msg(1,[168,102,0,90,255,255,20,0,0,0]),
  ...msgDef(2,27,[[0,2,132]]),
  ...msg(2,[1,0]),
  ...msgDef(3,18,[[0,2,132]]),
  ...msg(3,[1,0])
 ]);
 const header=new Uint8Array([14,0x20,0,0,...le32(body.length),46,70,73,84,0,0]);
 return new Uint8Array([...header,...body,0,0]);
}
function buildZip(fit,compressed=false){
 const name=new TextEncoder().encode('private_AcTiViTy.fit');
 const packed=compressed?new Uint8Array(deflateRawSync(fit)):fit;
 const method=compressed?8:0;
 const local=new Uint8Array([
  ...le32(0x04034b50),...le16(20),...le16(0),...le16(method),
  ...le16(0),...le16(0),...le32(0),...le32(packed.length),...le32(fit.length),
  ...le16(name.length),...le16(0),...name,...packed
 ]);
 const central=new Uint8Array([
  ...le32(0x02014b50),...le16(20),...le16(20),...le16(0),...le16(method),
  ...le16(0),...le16(0),...le32(0),...le32(packed.length),...le32(fit.length),
  ...le16(name.length),...le16(0),...le16(0),...le16(0),...le16(0),
  ...le32(0),...le32(0),...name
 ]);
 const end=new Uint8Array([
  ...le32(0x06054b50),...le16(0),...le16(0),...le16(1),...le16(1),
  ...le32(central.length),...le32(local.length),...le16(0)
 ]);
 return new Uint8Array([...local,...central,...end]);
}
const fit=buildSyntheticFit();
const coverage=summarizeFitMessages(fit);
assert.deepEqual(coverage,{
 format:'FIT',laps:2,records:2,workoutSteps:1,sessions:1,
 lapsWithStepIndex:2,lapsWithHeartRate:2,lapsWithSpeed:2,lapsWithPower:2,
 recordChannels:{heartRate:2,speed:2,cadence:2,power:1,distance:2},
 hasDetailedRecords:true,hasWorkoutLinkedLaps:true
});
// Regression: avg_power (field 19) cannot falsely claim wkt_step_index (field 71).
const unlinked=summarizeFitMessages(buildSyntheticFit({withStepIndex:false,enhancedSpeed:false}));
assert.equal(unlinked.lapsWithStepIndex,0);
assert.equal(unlinked.lapsWithPower,2);
assert.equal(unlinked.hasWorkoutLinkedLaps,false);
assert.equal(unlinked.lapsWithSpeed,2,'Legacy avg_speed field 13 must still be detected');
assert.equal(coverage.lapsWithSpeed,2,'Enhanced speed field 110 must be detected');
assert.deepEqual(await summarizeGarminFitDownload(buildZip(fit)),coverage);
assert.deepEqual(await summarizeGarminFitDownload(buildZip(fit,true)),coverage);
await assert.rejects(()=>summarizeGarminFitDownload(new Uint8Array([1,2,3])),/fit_probe_zip_size/);
assert.throws(()=>summarizeFitMessages(new Uint8Array(30)),/fit_probe_fit_header/);
assert(!JSON.stringify(coverage).includes('private'));
const id='25370901842';
const jwt='e30.'+Buffer.from(JSON.stringify({exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')+'.test';
let upstreamCalls=0,dbWrites=0,downloadCalls=0;
const upstream=async (url,options)=>{
 upstreamCalls++;
 if(url.includes('personal-api-key/token'))return new Response(jwt);
 if(url.includes('/download-service/files/activity/')){
  downloadCalls++;
  assert(url.endsWith(id));
  assert.equal(options.headers.Authorization,'Bearer '+jwt);
  return new Response(buildZip(fit,true),{headers:{'Content-Type':'application/x-zip-compressed'}});
 }
 throw Error('Unexpected upstream route');
};
const db={
 prepare(sql){
  assert(sql.startsWith('SELECT garmin_id FROM activities WHERE garmin_id=?'),'Only database reads allowed');
  return {bind(value){return {async first(){return value===id?{garmin_id:value}:null}}}};
 },
 batch(){dbWrites++;throw Error('Database mutation forbidden')}
};
const env={GARMIN_API_KEY:'synthetic-secret',APP_ACCESS_TOKEN:'1234567890123456-test',DB:db,ALLOWED_ORIGIN:'https://gangermark.github.io'};
const worker=createWorker(upstream);
const request=(path,auth=env.APP_ACCESS_TOKEN,origin=env.ALLOWED_ORIGIN)=>new Request('https://vinterpuls.test'+path,{
 headers:{Origin:origin,Authorization:'Bearer '+auth},method:'GET'
});
const route='/research/fit-coverage?activityId='+id;
assert.equal((await worker.fetch(request(route),env)).status,404);
assert.equal(upstreamCalls,0);
const on={...env,FIT_PROBE_ENABLED:'true'};
assert.equal((await worker.fetch(request(route,'bad'),on)).status,401);
assert.equal((await worker.fetch(request(route,env.APP_ACCESS_TOKEN,'https://evil.test'),on)).status,403);
assert.equal((await worker.fetch(request('/research/fit-coverage?activityId=invalid'),on)).status,400);
assert.equal((await worker.fetch(request('/research/fit-coverage?activityId=99999'),on)).status,404);
assert.equal(upstreamCalls,0);
const resp=await worker.fetch(request(route),on);
assert.equal(resp.status,200);
const body=await resp.json();
assert.equal(body.available,true);
assert.equal(body.downloadHttpStatus,200);
assert.equal(body.records,2);
assert.equal(body.workoutSteps,1);
assert.equal(body.hasWorkoutLinkedLaps,true);
assert.equal(downloadCalls,1);
assert.equal(dbWrites,0);
const exposed=JSON.stringify(body);
for(const value of [id,'private_AcTiViTy','synthetic-secret','1234567890123456-test','latitude','longitude']){
 assert(!exposed.includes(value),'Output must exclude private data: '+value);
}
console.log('PASS: bounded FIT ZIP download (stored+deflate), FIT message coverage, read-only authorized worker endpoint, disabled-by-default and no raw data disclosure.');
