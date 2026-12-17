import assert from 'node:assert/strict';
import {coverGarminPayloads} from '../worker/garmin-coverage.mjs';
import {createWorker} from '../worker/index.mjs';

const id='123456789';
const jwt='e30.'+Buffer.from(JSON.stringify({exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')+'.test';
let upstreamCalls=0,detailCalls=0,dbWrites=0;
const upstream=async (url,options)=>{
 upstreamCalls++;
 if(url.includes('personal-api-key/token'))return new Response(jwt);
 if(!url.includes('/activity-service/activity/'+id))throw Error('Unexpected URL');
 assert.equal(options.headers.Authorization,'Bearer '+jwt);
 detailCalls++;
 if(url.includes('/laps'))return Response.json({lapDTOs:[
  {duration:480,distance:1200,averageHR:160,averageSpeed:2.5,intensityType:'ACTIVE',startLatitude:57.5},
  {duration:130,distance:200,averageHR:134,averageSpeed:1.55,intensityType:'REST',startLatitude:57.6},
 ]});
 if(url.includes('/splits'))return new Response('Not found',{status:404});
 if(url.includes('/details'))return Response.json({
  metricDescriptors:[{key:'directHeartRate',metricsIndex:1},{key:'directSpeed',metricsIndex:2},{key:'directLatitude',metricsIndex:3}],
  activityDetailMetrics:[{metrics:[10000,160,2.4,57.5]},{metrics:[11000,165,2.5,57.6]}],
  ownerDisplayName:'SECRET_PERSON'
 });
 if(url.includes('/workouts'))return Response.json([{steps:[{stepName:'SECRET_STEP'},{stepName:'SECRET_STEP'}]}]);
 return Response.json({summaryDTO:{distance:10000,duration:3600,averageHR:140,directWorkoutRpe:70},splitSummaries:[{type:'AGGREGATE'}],activityName:'SECRET_NAME',secretGps:{lat:57.5}});
};
const d1={
 prepare(query){
  assert(query.startsWith('SELECT garmin_id FROM activities WHERE garmin_id=?'),'Only D1 reads are permitted');
  return {bind(value){
   return {async first(){return value===id?{garmin_id:value}:null}};
  }};
 },
 batch(){dbWrites++;throw Error('D1 mutation forbidden')}
};
const env={GARMIN_API_KEY:'synthetic-local-test',APP_ACCESS_TOKEN:'1234567890123456-test',DB:d1,ALLOWED_ORIGIN:'https://gangermark.github.io'};
const worker=createWorker(upstream);
const request=(path,token=env.APP_ACCESS_TOKEN,origin=env.ALLOWED_ORIGIN)=>new Request('https://vinterpuls.example'+path,{method:'GET',headers:{Origin:origin,Authorization:'Bearer '+token}});
const path='/research/garmin-coverage?activityId='+id;

assert.equal((await worker.fetch(request(path),env)).status,404,'The research endpoint must default to disabled');
assert.equal(upstreamCalls,0,'Disabled endpoints must make no Garmin requests');
const enabled={...env,GARMIN_DETAIL_PROBE_ENABLED:'true'};
assert.equal((await worker.fetch(request(path,'wrong'),enabled)).status,401,'Missing authorization must be rejected');
assert.equal((await worker.fetch(request(path,env.APP_ACCESS_TOKEN,'https://evil.example'),enabled)).status,403,'Unexpected origin must be rejected');
assert.equal((await worker.fetch(request('/research/garmin-coverage?activityId=1abc'),enabled)).status,400);
assert.equal((await worker.fetch(request('/research/garmin-coverage?activityId=999999'),enabled)).status,404);
assert.equal(upstreamCalls,0,'Unauthorized, invalid and unknown IDs must not trigger Garmin');
const response=await worker.fetch(request(path),enabled);
assert.equal(response.status,200);
const report=await response.json();
assert.equal(report.version,1);
assert.deepEqual(report.laps,{http:200,count:2,coverage:{distance:2,duration:2,heartRate:2,speed:2,cadence:0,power:0,hasStepType:2}});
assert.equal(report.splits.http,404);
assert.equal(report.activity.summaryGroups,1);
assert.deepEqual(report.series.channels,{time:0,heartRate:2,speed:2,pace:0,cadence:0,power:0});
assert.equal(report.workouts.steps,2);
assert.equal(detailCalls,5);
assert.equal(dbWrites,0);
for(const value of [id,'SECRET_PERSON','SECRET_NAME','SECRET_STEP','startLatitude','57.5','57.6','synthetic-local-test','1234567890123456-test','AGGREGATE']){
 assert(!JSON.stringify(report).includes(value),'Sensitive data must not appear in reports: '+value);
}
assert.equal(coverGarminPayloads({}).activity.http,0,'Malformed Garmin responses must not crash the summarizer');
console.log('PASS: opt-in Garmin coverage read probe, D1 existence check, disabled-default, auth, safe aggregation, no private data or D1 writes.');
