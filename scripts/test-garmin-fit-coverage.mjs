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
 const body=new Uint8Array([
  ...msgDef(0,19,[[19,2,132],...(withStepIndex?[[71,2,132]]:[]),[15,1,2],enhancedSpeed?[110,4,134]:[13,2,132],[23,1,0],[8,4,134],[9,4,134]]),
  ...[
   [0,2],[1,5],[2,4],[3,3],[4,0],[5,5],[6,5],[7,4],[65535,0]
  ].flatMap(([index,intensity])=>msg(0,[...le16(9),...(withStepIndex?le16(index):[]),156,...(enhancedSpeed?le32(3000):le16(3000)),intensity,...le32(120000),...le32(36000)])),
  ...msgDef(1,20,[[253,4,134],[3,1,2],[6,2,132],[4,1,2],[7,2,132],[5,4,134]]),
  ...msg(1,[...le32(1000),166,100,0,89,250,0,10,0,0,0]),
  ...msg(0x80|0x20|9,[168,102,0,90,255,255,20,0,0,0]),
  ...msgDef(2,27,[[254,2,132],[1,1,0],[7,1,0]]),
  ...[[0,0,2],[1,0,5],[2,0,4],[3,0,3],[4,0,0],[5,6,5],[6,0,5],[6,0,4],[7,0,5]]
   .flatMap(([index,duration,intensity])=>msg(2,[...le16(index),duration,intensity])),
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
 format:'FIT',laps:9,records:2,workoutSteps:9,sessions:1,
 lapsWithStepIndex:8,lapsWithHeartRate:9,lapsWithSpeed:9,lapsWithPower:9,lapsWithPaceFromDistanceAndTime:9,
 lapRoles:{work:1,rest:1,warmup:1,cooldown:1,unknown:5},
 recordChannels:{heartRate:2,speed:2,cadence:2,power:1,distance:2},
 hasDetailedRecords:true,hasWorkoutLinkedLaps:true
});
const unlinked=summarizeFitMessages(buildSyntheticFit({withStepIndex:false,enhancedSpeed:false}));
assert.equal(unlinked.lapsWithStepIndex,0,'Lap power is not a workout step index');
assert.equal(unlinked.lapsWithPower,9);
assert.equal(unlinked.lapsWithSpeed,9,'Legacy lap speed remains supported');
assert.equal(unlinked.hasWorkoutLinkedLaps,false);
assert.equal(unlinked.lapRoles.unknown,9);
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
assert.equal(body.workoutSteps,9);
assert.deepEqual(body.lapRoles,coverage.lapRoles);
assert.equal(body.hasWorkoutLinkedLaps,true);
assert.equal(downloadCalls,1);
assert.equal(dbWrites,0);
const exposed=JSON.stringify(body);
for(const value of [id,'private_AcTiViTy','synthetic-secret','1234567890123456-test','latitude','longitude']){
 assert(!exposed.includes(value),'Output must exclude private data: '+value);
}
console.log('PASS: bounded FIT ZIP download (stored+deflate), FIT message coverage, read-only authorized worker endpoint, disabled-by-default and no raw data disclosure.');

const {verifyFitWindow}=await import('./verify-fit-window.mjs');
const output=[];
let requests=0;
await verifyFitWindow({mode:'passes',token:'synthetic-pass-test-code',ids:['101','102'],
 pause:async ms=>assert.equal(ms,4000),emit:item=>output.push(item),fetcher:async()=>{
  if(requests++===0)return new Response(null,{status:400});
  return Response.json({downloadHttpStatus:200,available:true,...coverage,private:'must-not-print'});
 }});
assert.equal(requests,3);
assert.equal(output[1].lapRoles.work,1);
assert(!JSON.stringify(output).includes('must-not-print'));
await assert.rejects(()=>verifyFitWindow({mode:'passes',token:'synthetic-pass-test-code',ids:['101','102'],
 emit:()=>{},fetcher:async()=>new Response(null,{status:404})}),/Oväntad status/);
await verifyFitWindow({mode:'closed',token:'synthetic-pass-test-code',emit:()=>{},
 fetcher:async()=>new Response(null,{status:404})});
console.log('PASS: FIT-testklientens 400/404-grindar, anonymisering och paus.');
