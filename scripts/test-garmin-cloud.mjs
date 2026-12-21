import {mock} from 'node:test';
import assert from 'node:assert/strict';
import {validDate,checkRange,defaultSyncRange,compareRunningPeriods,upsertActivities} from '../worker/cloud.mjs';
import {makeAiAnalysis} from '../worker/ai.mjs';
import {parseD1List,generateConfig} from '../worker/prepare-cloud.mjs';
import {splitDateRange} from '../worker/backfill.mjs';
import {createWorker,PassAiQuota} from '../worker/index.mjs';
import {parseGarminRpe,collectRpe} from '../worker/rpe.mjs';

assert.equal(parseGarminRpe({summaryDTO:{directWorkoutRpe:80}}),8);
assert.equal(parseGarminRpe({summaryDTO:{directWorkoutRpe:75}}),7.5);
assert.equal(parseGarminRpe({summaryDTO:{directWorkoutRpe:0}}),null);
assert.equal(parseGarminRpe({summaryDTO:{directWorkoutRpe:null}}),null);
assert.equal(parseGarminRpe({summaryDTO:{directWorkoutRpe:'80'}}),null);
assert.equal(parseGarminRpe({summaryDTO:{directWorkoutRpe:250}}),null);
assert.equal(parseGarminRpe({summaryDTO:{directWorkoutRpe:90},activityName:'private data'}),9);
const testUuid='eae63845-9f48-4f4f-884a-e2bfd0399248';
const list=parseD1List(JSON.stringify([{name:'another',uuid:'f7834740-6391-475c-b2d8-c47a79f54a67'},{name:'vinterpuls-training',uuid:testUuid}]));
assert.equal(list.length,2);
const config=generateConfig({name:'vinterpuls-garmin',main:'index.mjs',compatibility_date:'2026-11-04',workers_dev:true,vars:{ALLOWED_ORIGIN:'https://gangermark.github.io'}},list);
assert.equal(config.keep_vars,true);
assert.equal(config.d1_databases[0].database_id,testUuid);
assert.equal(config.d1_databases[0].binding,'DB');
assert.deepEqual(config.triggers.crons,['*/30 * * * *']);
assert.equal(config.vars.AI_ANALYSIS_ENABLED,'false');
assert.throws(()=>generateConfig({name:'other-worker',main:'index.mjs'},list),/Fel Worker/);
assert.throws(()=>generateConfig({name:'vinterpuls-garmin',main:'index.mjs'},[]),/D1-databas/);
assert.throws(()=>generateConfig({name:'vinterpuls-garmin',main:'index.mjs',kv_namespaces:[{binding:'OLD'}]},list),/befintliga bindningar/);
console.log('PASS: säker Wrangler-konfiguration, D1-uppslag, AI av och driftsättningsskydd.');

assert.equal(validDate('2026-12-15'),true);
assert.deepEqual(splitDateRange('2026-12-01','2026-12-31'),[{startDate:'2026-12-01',endDate:'2026-12-29'},{startDate:'2026-12-30',endDate:'2026-12-31'}]);
assert.throws(()=>splitDateRange('2026-02-30','2026-03-01'));

for(const value of ['not-a-date','2026-02-30','2026-14-01',null])assert.equal(validDate(value),false);
assert.throws(()=>checkRange('2026-01-01','2026-05-01',31));
assert.deepEqual(checkRange('2026-12-01','2026-12-20'),{startDate:'2026-12-01',endDate:'2026-12-20'});
assert(defaultSyncRange().startDate<defaultSyncRange().endDate);
const runs=[{date:'2026-10-25',activityType:'running',distanceKm:10,durationMinutes:65,averageHeartRate:150},
{date:'2026-12-05',activityType:'running',distanceKm:10,durationMinutes:62,averageHeartRate:145},
{date:'2026-12-10',activityType:'spinning',durationMinutes:30}];
const metrics=compareRunningPeriods(runs,new Date('2026-12-15T12:00:00Z'));
assert.equal(metrics.recent.runs,1);assert.equal(metrics.previous.runs,1);
assert.equal(metrics.recent.paceSecPerKm,372);assert.equal(metrics.volumeChangePercent,0);
assert(metrics.interpretation.includes('inte avgöras'));
const boundaryDates=['2026-10-20','2026-10-21','2026-11-17','2026-11-18','2026-12-15','2026-12-16'];
const boundaryRuns=boundaryDates.map(date=>({date,activityType:'running',distanceKm:5,durationMinutes:30}));
const boundary=compareRunningPeriods(boundaryRuns,new Date('2026-12-14T23:30:00Z'));
assert.deepEqual(boundary.range,{previousStart:'2026-10-21',previousEnd:'2026-11-17',recentStart:'2026-11-18',end:'2026-12-15'});
assert.equal(boundary.recent.runs,2);
assert.equal(boundary.previous.runs,2);
assert.equal(boundary.recent.minutes,60);
assert.equal(boundary.recent.km,10);
class MemoryD1{
 constructor(){this.activities=new Map();this.syncs=[];this.reports=[];}
 prepare(sql){
  const db=this;
  function command(args){
   return {
    async all(){
     if(sql.includes('SELECT garmin_id,rpe FROM activities WHERE garmin_id IN ('))return {results:args.filter(id=>db.activities.has(id)).map(id=>({garmin_id:id,rpe:db.activities.get(id).rpe??null}))};
     if(sql.includes('WHERE garmin_id IN ('))return {results:args.filter(id=>db.activities.has(id)).map(garmin_id=>({garmin_id}))};
     if(sql.includes('AND (rpe_checked_at IS NULL OR rpe_checked_at<?)')){
      const [from,to,before,limit]=args;
      const rows=[...db.activities.values()].filter(x=>x.activity_date>=from&&x.activity_date<=to&&(!x.rpe_checked_at||x.rpe_checked_at<before));
      rows.sort((a,b)=>(!b.rpe_checked_at)-(!a.rpe_checked_at)||b.activity_date.localeCompare(a.activity_date));
      return {results:rows.slice(0,limit).map(x=>({garmin_id:x.garmin_id}))};
     }
     if(sql.includes('SELECT garmin_id AS id')){
      const limit=args.at(-1);
      let rows=[...db.activities.values()].map(x=>({id:x.garmin_id,date:x.activity_date,activityType:x.activity_type,name:x.title,distanceKm:x.distance_km,durationMinutes:x.duration_minutes,averageHeartRate:x.average_hr,perceivedExertion:x.rpe??null}));
      if(sql.includes('WHERE activity_date>=?'))rows=rows.filter(x=>x.date>=args[0]);
      rows.sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id));
      return {results:rows.slice(0,limit)};
     }
     throw Error('Unhandled SELECT '+sql);
    },
    async run(){
     if(sql.startsWith('INSERT INTO activities')){
      const [garmin_id,activity_date,activity_type,title,distance_km,duration_minutes,average_hr,last_seen_at]=args;
      db.activities.set(garmin_id,{...db.activities.get(garmin_id),garmin_id,activity_date,activity_type,title,distance_km,duration_minutes,average_hr,last_seen_at});return {success:true};
     }
     if(sql.startsWith('UPDATE activities SET rpe=COALESCE')){
      const [rpe,checkedAt,id]=args;
      const old=db.activities.get(id);
      if(old)db.activities.set(id,{...old,rpe:rpe??old.rpe??null,rpe_checked_at:checkedAt});
      return {success:true};
     }
     if(sql.startsWith('INSERT INTO sync_runs')){db.syncs.push(args);return {success:true}}
     if(sql.startsWith('INSERT OR IGNORE INTO analysis_reports')){db.reports.push(args);return {success:true}}
     throw Error('Unhandled INSERT '+sql);
    },
    async first(){
     if(sql.startsWith('SELECT garmin_id FROM activities WHERE garmin_id=?')){
      const row=db.activities.get(args[0]);
      return row?{garmin_id:row.garmin_id}:null;
     }
     if(sql.startsWith('SELECT id, created_at')){
      const latest=db.reports.at(-1);
      return latest?{id:db.reports.length,createdAt:latest[0],text:latest[3],activityCount:latest[2]}:null;
     }
     throw Error('Unhandled FIRST '+sql);
    }
   };
  }
  return {bind(...args){return command(args)},first(){return command([]).first()}};
 }
 async batch(statements){return Promise.all(statements.map(x=>x.run()))}
}
const DB=new MemoryD1();
const examples=[
 {activityId:101,activityName:'Distans',startTimeLocal:'2026-12-14 08:00:00',activityType:{typeKey:'running'},duration:3600,distance:10000,averageHR:150,startLatitude:57.5},
 {activityId:102,activityName:'Spinning',startTimeLocal:'2026-12-13 08:00:00',activityType:{typeKey:'indoor_cycling'},duration:1800,distance:20000},
 {activityId:103,activityName:'Styrka',startTimeLocal:'2026-12-12 08:00:00',activityType:{typeKey:'strength_training'},duration:1800}
];
mock.timers.enable({apis:['Date'],now:new Date('2026-12-15T12:00:00Z')});
const jwt='e30.'+Buffer.from(JSON.stringify({exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')+'.test';
let garminCalls=0,detailCalls=0,aiCalls=0;
const upstream=async (url,options)=>{
 if(url.includes('personal-api-key/token'))return new Response(jwt);
 if(url.includes('activitylist-service/activities/search/activities')){garminCalls++;assert.equal(options.headers.Authorization,'Bearer '+jwt);return Response.json(examples)}
 if(url.includes('/activity-service/activity/')){
  detailCalls++;
  const id=url.split('/').at(-1);
  if(id==='101')return Response.json({summaryDTO:{directWorkoutRpe:80},sensitiveGPS:{latitude:57.5}});
  if(id==='102')return Response.json({summaryDTO:{directWorkoutRpe:null},sensitiveGPS:{longitude:12}});
  if(id==='104')return Response.json({summaryDTO:{directWorkoutRpe:30},sensitiveGPS:{latitude:57.6}});
  return new Response('Not found',{status:404});
 }
 if(url.includes('api.openai.com')){aiCalls++;return Response.json({output:[{content:[{type:'output_text',text:'Löpvolymen är oförändrad. Jämför samma terräng och intensitet.'}]}]})}
 throw Error('Unknown URL '+url);
};
const env={GARMIN_API_KEY:'test-private-key',APP_ACCESS_TOKEN:'test-private-access-secret',ALLOWED_ORIGIN:'https://gangermark.github.io',DB};
const worker=createWorker(upstream);
const request=(path='/history',method='GET',token=env.APP_ACCESS_TOKEN)=>new Request('https://vinterpuls.example'+path,{method,headers:{Origin:env.ALLOWED_ORIGIN,Authorization:'Bearer '+token}});
assert.equal((await worker.fetch(request('/history','GET','wrong'),env)).status,401,'Historik får inte exponeras utan anslutningskod');
assert.equal((await worker.fetch(request('/analytics','GET','wrong'),env)).status,401);
assert.equal((await worker.fetch(request('/sync','POST','wrong'),env)).status,401);
assert.equal((await worker.fetch(request('/sync?startDate=2026-01-01&endDate=2026-06-01','POST'),env)).status,400);
assert.equal((await worker.fetch(request('/sync?startDate=2050-01-01&endDate=2050-01-10','POST'),env)).status,400);
let background;worker.scheduled(null,env,{waitUntil:p=>{background=p}});await background;
assert.equal(DB.activities.size,2,'Endast löpning/spinning lagras');
assert.equal(DB.syncs.length,1);assert.equal(DB.syncs[0][4],2);
assert.equal(DB.activities.get('101').rpe,8,'RPE ska konverteras från 80 till 8');
assert.equal(DB.activities.get('102').rpe,null,'Saknat RPE ska förbli null');
assert(!JSON.stringify([...DB.activities.values()]).includes('sensitiveGPS'),'Garmin-detaljer ska aldrig lagras');
assert(!JSON.stringify([...DB.activities.values()]).includes('startLatitude'),'GPS ska inte lagras');
const historyResponse=await worker.fetch(request('/history?limit=1'),env);
assert.equal(historyResponse.status,200);
const history=(await historyResponse.json()).activities;
assert.equal(history.length,1);assert.equal(history[0].id,'101');
assert.equal(history[0].perceivedExertion,8);
const legacyResponse=await worker.fetch(request('/activities'),env);
assert.equal(legacyResponse.status,200);
const legacy=(await legacyResponse.json()).activities;
assert.equal(legacy.find(a=>a.id==='101').perceivedExertion,8,'RPE ska följa med befintlig PWA-import');
assert.equal(legacy.find(a=>a.id==='102').perceivedExertion,undefined,'Saknat RPE ska inte bli 0');
const probe=await worker.fetch(request('/rpe/probe?activityId=101'),env);
assert.equal(probe.status,200);
assert.deepEqual(await probe.json(),{available:true,perceivedExertion:8});
assert.equal((await worker.fetch(request('/rpe/probe?activityId=101','GET','wrong'),env)).status,401);
assert.equal((await worker.fetch(request('/rpe/probe?activityId=999'),env)).status,404);
const manual=await worker.fetch(request('/rpe/backfill?startDate=2026-01-01&endDate=2026-12-15&limit=5','POST'),env);
assert.equal(manual.status,200);
assert.equal((await manual.json()).checked,0,'Nyss kontrollerade pass ska inte hämtas igen omedelbart');
const analyticsResponse=await worker.fetch(request('/analytics'),env);
assert.equal(analyticsResponse.status,200);
const analytics=await analyticsResponse.json();
assert.equal(analytics.metrics.recent.runs,1);assert.equal(analytics.latestReport,null);
assert.equal(analytics.metrics.recent.averageRpe,8);
assert.equal(analytics.metrics.recent.rpeCoverage,1);
assert.equal(analytics.recentRpe.length,1);
assert.equal(analytics.recentRpe[0].perceivedExertion,8);
assert(!JSON.stringify(analytics).includes('sensitiveGPS'),'Analysen får inte exponera Garmin-detaljer');
assert.equal(analytics.metrics.previous.averageRpe,null);
worker.scheduled(null,env,{waitUntil:p=>{background=p}});await background;
assert.equal(DB.activities.size,2);assert.equal(DB.syncs[1][4],0,'Samma Garmin-ID ska inte dupliceras');
const syncResponse=await worker.fetch(request('/sync?startDate=2026-12-01&endDate=2026-12-15','POST'),env);
assert.equal(syncResponse.status,200);assert.equal((await syncResponse.json()).newCount,0);
assert.equal(garminCalls,4);
// A newly recorded activity may be visible in Garmin before the next 30-minute D1 sync.
const beforeCount=DB.activities.size;
const freshRpe=await worker.fetch(request('/rpe/activity?activityId=104'),env);
assert.equal(freshRpe.status,200);
assert.deepEqual(await freshRpe.json(),{perceivedExertion:3});
assert.equal(DB.activities.size,beforeCount,'En ny Garmin-aktivitet får inte skrivas till D1 av ett RPE-uppslag');
assert.equal((await worker.fetch(request('/rpe/activity?activityId=104','GET','wrong'),env)).status,401);
assert.equal((await worker.fetch(request('/rpe/activity?activityId=bad'),env)).status,400);
const missingRpe=await worker.fetch(request('/rpe/activity?activityId=102'),env);
assert.equal(missingRpe.status,200);
assert.deepEqual(await missingRpe.json(),{perceivedExertion:null});
assert.equal(DB.activities.get('102').rpe,null);
const prior=DB.activities.get('101');
const existingRpe=await worker.fetch(request('/rpe/activity?activityId=101'),env);
assert.equal(existingRpe.status,200);
assert.deepEqual(await existingRpe.json(),{perceivedExertion:8});
assert.equal(DB.activities.get('101').rpe,8);
assert.equal(DB.activities.get('101').distance_km,prior.distance_km,'Distans får inte ändras');
assert.equal(DB.activities.get('101').average_hr,prior.average_hr,'Puls får inte ändras');
assert.equal(DB.activities.size,beforeCount);
assert.equal(detailCalls,6,'Endast explicit begärda detaljanrop tillkommer');

assert.equal(aiCalls,0,'AI är opt-in och får inte anropas som standard');
const ai=await makeAiAnalysis({...env,AI_ANALYSIS_ENABLED:'true',OPENAI_API_KEY:'test-openai-key',OPENAI_MODEL:'test-model'},metrics,upstream);
assert(ai?.includes('Löpvolymen'));assert.equal(aiCalls,1);
assert.equal(await makeAiAnalysis(env,metrics,upstream),null);

const aiDb=new MemoryD1();
const aiEnv={...env,DB:aiDb,AI_ANALYSIS_ENABLED:'true',OPENAI_API_KEY:'test-openai-key',OPENAI_MODEL:'test-model'};
const aiWorker=createWorker(upstream);let aiBackground;
aiWorker.scheduled(null,aiEnv,{waitUntil:p=>{aiBackground=p}});
await aiBackground;
assert.equal(aiDb.reports.length,1,'AI-rapport ska bara skapas för nya löppass när samtycke aktiverats');
assert.equal((await (await aiWorker.fetch(request('/analytics'),aiEnv)).json()).latestReport.text.includes('Löpvolymen'),true);
aiWorker.scheduled(null,aiEnv,{waitUntil:p=>{aiBackground=p}});
await aiBackground;
assert.equal(aiDb.reports.length,1,'Synkad dubblett får inte generera ny AI-rapport');

const noDB=await worker.fetch(request(),{...env,DB:undefined});
assert.equal(noDB.status,503,'Legacy Worker ska vara intakt även utan D1');
console.log('PASS: Garmin cloud – API-autentisering, cron, D1 upsert/dubbletter, begränsad historik, AI-opt-in, säkerhetskontroller och summeringar.');

mock.timers.reset();
const quotaValues=new Map();
let queue=Promise.resolve();
const quotaState={storage:{
 transaction(fn){
  const next=queue.then(()=>fn({get:async k=>quotaValues.get(k),put:async(k,v)=>quotaValues.set(k,v)}));
  queue=next.catch(()=>{});
  return next;
 },
}};
let quota=new PassAiQuota(quotaState);
const PASS_AI_QUOTA={idFromName:name=>{assert.equal(name,'pass-analysis-total');return name;},get:()=>({
 fetch:(url,options)=>quota.fetch(new Request(url,options)),
})};
let passRequests=0;
const passWorker=createWorker(async (url,options)=>{
 assert.equal(url,'https://api.openai.com/v1/responses');
 const payload=JSON.parse(options.body);
 assert.equal(payload.store,false);
 const metrics=JSON.parse(payload.input[1].content);
 assert.equal(metrics.goal.underMinutes,120);
 assert.equal(metrics.selected.paceSecondsPerKm,360);
 assert([1,4].includes(metrics.selected.perceivedExertion));
 assert.equal(metrics.comparable.length,1);
 for(const privateValue of ['private-run-id','private-note','private-date','private-gps'])assert(!options.body.includes(privateValue));
 passRequests++;
 if(metrics.selected.perceivedExertion===1)throw new DOMException('Synthetic timeout','TimeoutError');
 return Response.json({output:[{content:[{type:'output_text',text:'En försiktig bedömning.'}]}]});
});
const selected={distanceKm:10,durationMinutes:60,averageHeartRate:150,perceivedExertion:4,category:'long',confidence:'explicit',id:'private-run-id',note:'private-note',date:'private-date',gps:'private-gps'};
const body={consent:true,selected,comparable:[{...selected,durationMinutes:61,confidence:'suggested'}]};
const passRequest=(data=body,token=env.APP_ACCESS_TOKEN)=>new Request('https://vinterpuls.example/ai/pass-analysis',{
 method:'POST',headers:{Origin:env.ALLOWED_ORIGIN,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(data)
});
const enabled={...env,AI_PASS_ANALYSIS_ENABLED:'true',AI_ANALYSIS_ENABLED:'false',OPENAI_API_KEY:'synthetic-openai-key',OPENAI_MODEL:'test-model',PASS_AI_QUOTA};
assert.equal((await passWorker.fetch(passRequest(),{...enabled,AI_PASS_ANALYSIS_ENABLED:undefined})).status,404);
assert.equal((await passWorker.fetch(passRequest(body,'wrong'),enabled)).status,401);
assert.equal((await passWorker.fetch(passRequest({...body,consent:false}),enabled)).status,400);
assert.equal((await passWorker.fetch(passRequest({...body,selected:{...selected,distanceKm:0}}),enabled)).status,400);
assert.equal((await passWorker.fetch(passRequest({...body,note:'x'.repeat(5000)}),enabled)).status,400);
assert.equal(passRequests,0);
const onDemand=await passWorker.fetch(passRequest(),{...enabled,DB:undefined});
assert.equal(onDemand.status,200);
assert.equal((await onDemand.json()).analysis,'En försiktig bedömning.');
assert.equal(passRequests,1);
console.log('PASS: AI för valt pass är av som standard och kräver autentisering, samtycke och begränsat underlag.');
assert.equal((await passWorker.fetch(passRequest(),{...enabled,PASS_AI_QUOTA:undefined})).status,404);
const brokenQuota={idFromName:()=>0,get:()=>({fetch:async()=>new Response(null,{status:500})})};
assert.equal((await passWorker.fetch(passRequest(),{...enabled,PASS_AI_QUOTA:brokenQuota})).status,503);
assert.equal(passRequests,1);
const timeout=await passWorker.fetch(passRequest({...body,selected:{...selected,perceivedExertion:1}}),enabled);
assert.equal(timeout.status,502);
assert.equal(quotaValues.get('used'),2,'Timeout consumes its reservation');
quota=new PassAiQuota(quotaState);
const burst=await Promise.all(Array.from({length:10},()=>passWorker.fetch(passRequest(),enabled)));
assert.equal(burst.filter(r=>r.status===200).length,3);
assert.equal(burst.filter(r=>r.status===429).length,7);
assert.equal(passRequests,5);
assert.equal(quotaValues.get('used'),5);
console.log('PASS: fem försök totalt efter timeout, återskapad objektinstans och samtidiga anrop.');
