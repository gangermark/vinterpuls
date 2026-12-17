#!/usr/bin/env node
/**
 * Read-only research probe for Passanalys 1.1.
 * Requires GARMIN_API_KEY in this process's environment.
 * Never writes a file, prints activity IDs, names, routes, raw Garmin JSON,
 * bearer tokens or coordinates. Does not call Cloudflare D1/OpenAI.
 *
 * node scripts/garmin-detail-probe.mjs --recent
 * node scripts/garmin-detail-probe.mjs --id 123456789 --id 123456790
 */
import {pathToFileURL} from 'node:url';

const HOST='https://personal.connectapi.garmin.com';
const idPattern=/^[1-9]\d{0,24}$/;
const DAY=86400000;
const positive=v=>typeof v==='number'&&Number.isFinite(v)&&v>0;
const arr=value=>Array.isArray(value)?value:[];

function metricKey(descriptor){
 if(typeof descriptor==='string')return descriptor.toLowerCase();
 if(!descriptor||typeof descriptor!=='object')return '';
 return String(descriptor.key??descriptor.metricKey??descriptor.name??descriptor.metricType??'').toLowerCase();
}
const channelFor=key=>{
 if(/^(direct)?timestamp$|elapsedtime|timestamp/.test(key))return 'time';
 if(/heartrate|\bhr\b/.test(key))return 'heartRate';
 if(/cadence|stepfrequency/.test(key))return 'cadence';
 if(/^(direct)?speed$|enhancedspeed|average(speed)?/.test(key))return 'speed';
 if(/^(direct)?power$|runningpower/.test(key))return 'power';
 if(/pace/.test(key))return 'pace';
 return null;
};

/** Aggregate coverage only. No raw detail samples or coordinate data are retained. */
export function summarizeSeries(body){
 const descriptors=arr(body?.metricDescriptors);
 const samples=arr(body?.activityDetailMetrics);
 const channels={time:0,heartRate:0,speed:0,pace:0,cadence:0,power:0};
 for(const descriptor of descriptors){
  const key=metricKey(descriptor);
  const channel=channelFor(key);
  const index=Number(descriptor?.metricsIndex);
  if(!channel||!Number.isInteger(index)||index<0||index>100)continue;
  channels[channel]=Math.max(channels[channel],samples.reduce((n,row)=>n+(typeof row?.metrics?.[index]==='number'&&Number.isFinite(row.metrics[index])?1:0),0));
 }
 return {sampleCount:samples.length,descriptorCount:descriptors.length,channels};
}

export function summarizeLaps(body){
 const laps=arr(Array.isArray(body)?body:body?.lapDTOs??body?.laps);
 const coverage={distance:0,duration:0,heartRate:0,speed:0,cadence:0,power:0,stepLabel:0};
 for(const lap of laps){
  if(positive(lap?.distance))coverage.distance++;
  if(positive(lap?.duration??lap?.totalTimerTime??lap?.elapsedDuration))coverage.duration++;
  if(positive(lap?.averageHR??lap?.averageHeartRate))coverage.heartRate++;
  if(positive(lap?.averageSpeed))coverage.speed++;
  if(positive(lap?.averageRunCadence??lap?.averageRunningCadence??lap?.averageCadence))coverage.cadence++;
  if(positive(lap?.averagePower??lap?.avgPower))coverage.power++;
  if(typeof (lap?.intensityType??lap?.lapType??lap?.stepType)==='string')coverage.stepLabel++;
 }
 return {count:laps.length,coverage};
}

export function summarizeWorkouts(body){
 const workouts=arr(Array.isArray(body)?body:body?.workouts);
 let stepCount=0;
 for(const workout of workouts)stepCount+=arr(workout?.steps??workout?.workoutSteps).length;
 return {workoutCount:workouts.length,topLevelSteps:stepCount};
}

export function pickRecentActivities(list){
 const running=arr(list).filter(a=>/running|trail_running|treadmill_running/.test(String(a?.activityType?.typeKey??''))&&idPattern.test(String(a?.activityId??'')));
 const interval=running.find(a=>/intervall|tröskel|threshold|interval|fartlek|backe|tempo/i.test(String(a.activityName??'')));
 const long=running.find(a=>a.activityId!==interval?.activityId&&(/långpass|long run/i.test(String(a.activityName??''))||Number(a?.distance)>=12000));
 return [{kind:'interval',id:interval?.activityId},{kind:'long',id:long?.activityId}].filter(a=>a.id!==undefined);
}

function parseArgs(argv){
 const ids=[];let recent=false;
 for(let i=0;i<argv.length;i++){
  const arg=argv[i];
  if(arg==='--recent')recent=true;
  else if(arg==='--id'&&argv[i+1]&&idPattern.test(argv[i+1]))ids.push(argv[++i]);
  else throw Error('usage');
 }
 if(!recent&&!ids.length)recent=true;
 if(ids.length>3)throw Error('usage');
 return {recent,ids};
}

async function token(apiKey){
 const response=await fetch(HOST+'/personalapitoken-service/personal-api/personal-api-key/token',{
  method:'POST',headers:{Authorization:'ApiKey '+apiKey,Accept:'*/*'},signal:AbortSignal.timeout(15000)
 });
 if(!response.ok)throw Error('Garmin token endpoint HTTP '+response.status);
 const value=(await response.text()).trim();
 if(!value||value.length>10000||!value.includes('.'))throw Error('Invalid Garmin token response');
 return value;
}

async function requestJson(path,bearer){
 const response=await fetch(HOST+path,{
  method:'GET',headers:{Authorization:'Bearer '+bearer,Accept:'application/json'},signal:AbortSignal.timeout(20000)
 });
 if(!response.ok)return {http:response.status,data:null};
 const type=response.headers.get('content-type')||'';
 if(!type.includes('json'))return {http:response.status,data:null};
 const length=Number(response.headers.get('content-length'));
 if(Number.isFinite(length)&&length>8000000)return {http:413,data:null};
 const body=await response.text(); // ephemeral, never logged or written
 if(body.length>8000000)return {http:413,data:null};
 try{return {http:response.status,data:JSON.parse(body)}}
 catch{return {http:response.status,data:null}}
}

async function run(){
 const {recent,ids}=parseArgs(process.argv.slice(2));
 const key=process.env.GARMIN_API_KEY;
 if(!key){console.error('GARMIN_API_KEY saknas i den lokala miljön. Nyckeln ska aldrig klistras in i kod eller loggar.');process.exitCode=2;return}
 const bearer=await token(key);
 let choices=ids.map(id=>({kind:'explicit',id}));
 if(recent){
  const from=new Date(Date.now()-120*DAY).toISOString().slice(0,10);
  const to=new Date().toISOString().slice(0,10);
  const query=new URLSearchParams({start:'0',limit:'100',startDate:from,endDate:to,sortBy:'startLocal',sortOrder:'desc'});
  const recentResponse=await requestJson('/activitylist-service/activities/search/activities?'+query,bearer);
  if(recentResponse.http!==200||!Array.isArray(recentResponse.data))throw Error('List activities HTTP '+recentResponse.http);
  choices.push(...pickRecentActivities(recentResponse.data));
 }
 const seen=new Set();choices=choices.filter(x=>{if(seen.has(String(x.id)))return false;seen.add(String(x.id));return true}).slice(0,3);
 const output={probe:'Passanalys 1.1 – skrivskyddad Garmin-verifiering',tested:choices.length,activities:[],note:'splitSummaries är aggregerade summeringar, inte individuella arbetsvarv. Status 404/403 kan betyda att API-nyckeln saknar åtkomst.'};
 for(const choice of choices){
  const base='/activity-service/activity/'+String(choice.id);
  const [detail,laps,splits,series,workouts]=await Promise.all([
   requestJson(base,bearer),
   requestJson(base+'/laps',bearer),
   requestJson(base+'/splits',bearer),
   requestJson(base+'/details?maxChartSize=2000&maxPolylineSize=0',bearer),
   requestJson(base+'/workouts',bearer)
  ]);
  const summary=detail.data?.summaryDTO;
  const report={
   kind:choice.kind,
   activity:{http:detail.http,hasDistance:positive(summary?.distance),hasDuration:positive(summary?.duration),hasHeartRate:positive(summary?.averageHR),hasRpe:positive(summary?.directWorkoutRpe),summaryGroups:arr(detail.data?.splitSummaries).length},
   laps:{http:laps.http,...summarizeLaps(laps.data)},
   splits:{http:splits.http,...summarizeLaps(splits.data)},
   series:{http:series.http,...summarizeSeries(series.data)},
   workouts:{http:workouts.http,...summarizeWorkouts(workouts.data)},
  };
  output.activities.push(report);
 }
 console.log(JSON.stringify(output,null,2));
 if(choices.length<2)console.error('Färre än två pass hittades. Använd --id för ett känt intervallpass och ett långpass.');
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 run().catch(error=>{
  // Never echo raw upstream bodies or secret-containing request objects.
  console.error(error instanceof Error&&/^(usage)$/.test(error.message)?
   'Använd --recent eller upp till tre --id följt av ett numeriskt Garmin-ID.':
   'Garmin-verifieringen misslyckades. Kontrollera lokal nyckel och Garmin-åtkomst.');
  process.exitCode=1;
 });
}
