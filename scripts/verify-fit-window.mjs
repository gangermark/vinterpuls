import {pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';

const endpoint='https://vinterpuls-garmin.gustav-angermark.workers.dev/research/fit-coverage';
const roles=['work','rest','warmup','cooldown','unknown'];
const channels=['heartRate','speed','cadence','power','distance'];
const counts=['laps','records','workoutSteps','lapsWithStepIndex','lapsWithHeartRate','lapsWithSpeed','lapsWithPower','lapsWithPaceFromDistanceAndTime'];
const pickCounts=(source,keys)=>Object.fromEntries(keys.map(key=>{
 const value=source?.[key];
 if(!Number.isSafeInteger(value)||value<0)throw Error('Oväntat format i FIT-rapporten.');
 return [key,value];
}));

export function anonymousReport(data){
 if(!Number.isInteger(data?.downloadHttpStatus)||typeof data.available!=='boolean')throw Error('Oväntat format i FIT-rapporten.');
 const report={downloadHttpStatus:data.downloadHttpStatus,available:data.available};
 if(!data.available){
  if(['oversized','empty','unsupported_or_invalid_fit'].includes(data.reason))report.reason=data.reason;
  return report;
 }
 Object.assign(report,pickCounts(data,counts));
 report.lapRoles=pickCounts(data.lapRoles,roles);
 report.recordChannels=pickCounts(data.recordChannels,channels);
 if(Object.values(report.lapRoles).reduce((a,b)=>a+b,0)!==report.laps||
    Object.values(report.recordChannels).some(n=>n>report.records)||
    counts.filter(k=>k.startsWith('lapsWith')).some(k=>report[k]>report.laps))
  throw Error('FIT-rapportens delsummeringar stämmer inte.');
 return report;
}

export async function verifyFitWindow({mode,token,ids=[],fetcher=fetch,pause=delay,emit=console.log}){
 if(!['smoke','passes','closed'].includes(mode))throw Error('Använd smoke, passes eller closed.');
 if(!token||token.length<16)throw Error('Anslutningskod saknas.');
 if(mode==='passes'&&(ids.length!==2||new Set(ids).size!==2||ids.some(id=>!/^[1-9]\d{0,24}$/.test(id))))
  throw Error('Ange två olika giltiga Garmin-ID:n lokalt.');
 const call=async id=>{
  try{
   return await fetcher(endpoint+'?activityId='+encodeURIComponent(id),{
    headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(60000),
   });
  }catch{throw Error('Workern kunde inte nås.');}
 };
 const smoke=await call('invalid');
 await smoke.body?.cancel();
 emit({control:mode==='closed'?'stängd':'ogiltigt ID',http:smoke.status});
 if(smoke.status!==(mode==='closed'?404:400))throw Error('Oväntad status för kontrollanropet.');
 if(mode!=='passes')return;
 for(const [index,id] of ids.entries()){
  const label=index===0?'intervallpass':'långpass';
  const response=await call(id);
  if(!response.ok){await response.body?.cancel();emit({pass:label,http:response.status});throw Error('FIT-endpointen avvisade anropet.');}
  let data;
  try{data=await response.json();}catch{throw Error('Workern gav inget giltigt JSON-svar.');}
  const report=anonymousReport(data);
  emit({pass:label,http:response.status,...report});
  if(!report.available)throw Error('FIT-data kunde inte verifieras för provpasset.');
  if(index===0)await pause(4000);
 }
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 verifyFitWindow({
  mode:process.argv[2],token:process.env.VINTERPULS_ACCESS_TOKEN,
  ids:[process.env.FIT_INTERVAL_ID,process.env.FIT_LONG_RUN_ID].filter(Boolean),
 }).catch(error=>{console.error(error.message);process.exitCode=1;});
}
