import {normalizeActivities} from './activities.mjs';
import {defaultSyncRange,checkRange,loadGarminSummaries,upsertActivities,listStoredActivities,listAnalyticsActivities,compareRunningPeriods,readLatestReport,attachStoredRpe} from './cloud.mjs';
import {makeAiAnalysis} from './ai.mjs';
import {collectRpe,parseGarminRpe} from './rpe.mjs';
import {summarizeGarminFitDownload} from './fit-coverage.mjs';
import {analyseGarminFitZipWithSdk} from './passanalys-fit-sdk.mjs';
import {researchCoverageOnly,researchCompareAgainstReference} from './passanalys-fit-research.mjs';
const HOST='https://personal.connectapi.garmin.com';
const DAY=86400000;
// The standard Worker passes no research SDK and does not expose /research/fit-segments.
// Only the separate research entrypoint injects the official FIT SDK.
export function createWorker(upstream=fetch,researchSdk=null){
 let cachedToken=null;
 async function token(env,renew=false){
  if(!renew&&cachedToken?.key===env.GARMIN_API_KEY&&cachedToken.expires>Date.now())return cachedToken.token;
  const r=await upstream(HOST+'/personalapitoken-service/personal-api/personal-api-key/token',{method:'POST',headers:{Authorization:'ApiKey '+env.GARMIN_API_KEY,Accept:'*/*'},signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error('garmin_auth');
  const accessToken=(await r.text()).trim();let expires;
  try{
   const payload=accessToken.split('.')[1];const data=JSON.parse(atob(payload.replace(/-/g,'+').replace(/_/g,'/')));
   expires=Number(data.exp)*1000;if(!Number.isFinite(expires)||expires<=Date.now())throw Error();
  }catch{throw Error('garmin_token_format')}
  cachedToken={key:env.GARMIN_API_KEY,token:accessToken,expires:Math.min(expires-60000,Date.now()+82800000)};
  return accessToken;
 }
 async function garminPage(env,start,limit,since,until){
  let access=await token(env);
  const query=new URLSearchParams({start:String(start),limit:String(limit),startDate:since,endDate:until,sortOrder:'desc',sortBy:'startLocal',excludeChildren:'true'});
  const request=()=>upstream(HOST+'/activitylist-service/activities/search/activities?'+query,{headers:{Authorization:'Bearer '+access,Accept:'application/json'},signal:AbortSignal.timeout(15000)});
  let r=await request();if(r.status===401){access=await token(env,true);r=await request()}
  if(r.status===429)throw Error('garmin_rate');
  if(!r.ok)throw Error('garmin_fetch');
  const data=await r.json();if(!Array.isArray(data))throw Error('garmin_fetch');
  return data;
 }
 async function garminDetail(env,id){
  if(!/^[1-9]\d{0,24}$/.test(String(id)))throw Error('invalid_activity');
  let access=await token(env);
  const path=HOST+'/activity-service/activity/'+id;
  const request=()=>upstream(path,{headers:{Authorization:'Bearer '+access,Accept:'application/json'},signal:AbortSignal.timeout(15000)});
  let r=await request();
  if(r.status===401){access=await token(env,true);r=await request()}
  if(r.status===429)throw Error('garmin_rate');
  if(!r.ok)throw Error('garmin_fetch');
  const data=await r.json();
  if(!data||typeof data!=='object'||Array.isArray(data))throw Error('garmin_fetch');
  return data;
 }
 /**
  * Temporary read-only research route, disabled by default.
  * Downloads a Garmin ZIP into bounded memory and returns only aggregate
  * FIT message/metric counts. No FIT bytes, GPS, names, IDs or secrets leave.
  */
 async function downloadGarminFitZip(env,id){
  const url=HOST+'/download-service/files/activity/'+id;
  let access=await token(env);
  const request=()=>upstream(url,{headers:{
   Authorization:'Bearer '+access,Accept:'*/*'
  },signal:AbortSignal.timeout(20000)});
  let response=await request();
  if(response.status===401){access=await token(env,true);response=await request();}
  if(response.status!==200)return {downloadHttpStatus:response.status,available:false};
  const maxBytes=8*1024*1024;
  const contentLength=Number(response.headers.get('Content-Length'));
  if(Number.isFinite(contentLength)&&contentLength>maxBytes)return {downloadHttpStatus:200,available:false,reason:'oversized'};
  if(!response.body)return {downloadHttpStatus:200,available:false,reason:'empty'};
  const reader=response.body.getReader();
  const parts=[];let total=0;
  try{
   while(true){
    const chunk=await reader.read();
    if(chunk.done)break;
    total+=chunk.value.byteLength;
    if(total>maxBytes){await reader.cancel();return {downloadHttpStatus:200,available:false,reason:'oversized'}}
    parts.push(chunk.value);
   }
  }finally{reader.releaseLock()}
  const bytes=new Uint8Array(total);let at=0;
  for(const part of parts){bytes.set(part,at);at+=part.byteLength}
  return {downloadHttpStatus:200,available:true,bytes};
 }
 async function garminFitCoverage(env,id){
  const result=await downloadGarminFitZip(env,id);
  if(!result.available)return result;
  try{
   return {downloadHttpStatus:200,available:true,...await summarizeGarminFitDownload(result.bytes)};
  }catch{
   return {downloadHttpStatus:200,available:false,reason:'unsupported_or_invalid_fit'};
  }
 }
 async function garminFitSegments(env,id){
  // Research only. The raw ZIP and all decoded FIT messages remain in memory.
  if(!researchSdk)return {available:false,reason:'research_sdk_missing'};
  const result=await downloadGarminFitZip(env,id);
  if(!result.available)return result;
  try{
   const analysis=await analyseGarminFitZipWithSdk(result.bytes,researchSdk);
   return {downloadHttpStatus:200,available:true,...researchCoverageOnly(analysis)};
  }catch{
   return {downloadHttpStatus:200,available:false,reason:'unsupported_or_invalid_fit'};
  }
 }
 async function garminFitMetricValidation(env,id,reference){
  // Separate, opt-in and read-only; reference values never persist or log.
  if(!researchSdk)return {available:false,reason:'research_sdk_missing'};
  const result=await downloadGarminFitZip(env,id);
  if(!result.available)return result;
  let analysis;
  try{
   analysis=await analyseGarminFitZipWithSdk(result.bytes,researchSdk);
  }catch{
   return {downloadHttpStatus:200,available:false,reason:'unsupported_or_invalid_fit'};
  }
  return {downloadHttpStatus:200,available:true,
   ...researchCompareAgainstReference(analysis,reference)};
 }
 async function getGarmin(env,range){
  return loadGarminSummaries((start,limit,from,to)=>garminPage(env,start,limit,from,to),range);
 }
 async function sync(env,range=defaultSyncRange()){
  if(!env.DB)throw Error('missing_database');
  if(!env.GARMIN_API_KEY)throw Error('garmin_auth');
  checkRange(range.startDate,range.endDate,31);
  const {activities,truncated}=await getGarmin(env,range);
  // Skriv aktiviteter idempotent innan en eventuell AI-analys görs.
  const stored=await upsertActivities(env.DB,activities);
  await env.DB.prepare('INSERT INTO sync_runs(checked_at,from_date,until_date,processed,new_activities,was_truncated) VALUES(?,?,?,?,?,?)')
   .bind(new Date().toISOString(),range.startDate,range.endDate,stored.processed,stored.newCount,truncated?1:0).run();
  // RPE is optional: never fail a saved Garmin activity because detail data is absent.
  let rpeSync={checked:0,found:0,missing:0,failed:0};
  try{
   rpeSync=await collectRpe(env.DB,id=>garminDetail(env,id),{fromDate:range.startDate,untilDate:range.endDate});
  }catch{
   console.warn('Vinterpuls: RPE-detaljer kunde inte uppdateras; aktiviteterna är sparade');
  }
  let reportCreated=false;
  const newRuns=activities.filter(a=>a.activityType==='running'&&stored.newIds.includes(a.id));
  if(newRuns.length>0&&env.AI_ANALYSIS_ENABLED==='true'&&env.OPENAI_API_KEY&&env.OPENAI_MODEL){
   try{
    const earliest=new Date(Date.now()-58*DAY).toISOString().slice(0,10);
    const history=await listAnalyticsActivities(env.DB,earliest);
    const metrics=compareRunningPeriods(history);
    const newLatest=newRuns[0];
    const latestRun={date:newLatest.date,distanceKm:newLatest.distanceKm,durationMinutes:newLatest.durationMinutes,averageHeartRate:newLatest.averageHeartRate??null};
    const analysis=await makeAiAnalysis(env,{...metrics,latestRun},upstream);
    if(analysis){
     await env.DB.prepare('INSERT OR IGNORE INTO analysis_reports(created_at,latest_activity_id,activity_count,analysis_text) VALUES(?,?,?,?)')
      .bind(new Date().toISOString(),newLatest.id,history.length,analysis).run();
     reportCreated=true;
    }
   }catch{
    // Garmin-historiken bevaras även om AI-tjänsten misslyckas.
    console.warn('Vinterpuls: AI-analys misslyckades, Garmin-synk sparad');
   }
  }
  return {processed:stored.processed,newCount:stored.newCount,truncated,fromDate:range.startDate,untilDate:range.endDate,reportCreated,rpeSync};
 }
 return {
  async fetch(request,env){
   const origin=request.headers.get('Origin');
   const allowed=env.ALLOWED_ORIGIN||'https://gangermark.github.io';
   const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Vary':'Origin','X-Content-Type-Options':'nosniff',...(origin===allowed?{'Access-Control-Allow-Origin':allowed}:{})};
   const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers});
   if(origin&&origin!==allowed)return reply({error:'Origin not allowed'},403);
   if(request.method==='OPTIONS')return new Response(null,{status:204,headers:{...headers,'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Authorization','Access-Control-Max-Age':'600'}});
   const url=new URL(request.url);
   if(url.pathname==='/status'&&request.method==='GET')return reply({service:'vinterpuls-garmin',configured:!!env.GARMIN_API_KEY&&!!env.APP_ACCESS_TOKEN,historyEnabled:!!env.DB});
   const endpoint=(url.pathname==='/activities'&&request.method==='GET')||(url.pathname==='/history'&&request.method==='GET')||(url.pathname==='/analytics'&&request.method==='GET')||(url.pathname==='/sync'&&request.method==='POST')||(url.pathname==='/rpe/probe'&&request.method==='GET')||(url.pathname==='/rpe/activity'&&request.method==='GET')||(url.pathname==='/research/fit-coverage'&&request.method==='GET')||(researchSdk&&url.pathname==='/research/fit-segments'&&request.method==='GET')||(researchSdk&&url.pathname==='/research/fit-metrics-verify'&&request.method==='POST')||(url.pathname==='/rpe/backfill'&&request.method==='POST');
   if(!endpoint)return reply({error:'Not found'},404);
   if(!env.GARMIN_API_KEY||!env.APP_ACCESS_TOKEN||env.APP_ACCESS_TOKEN.length<16)return reply({error:'Anslutningen är inte färdigkonfigurerad.'},503);
   const supplied=request.headers.get('Authorization')||'';
   const hash=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
   const [a,b]=await Promise.all([hash(supplied),hash('Bearer '+env.APP_ACCESS_TOKEN)]);
   let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];
   if(diff)return reply({error:'Anslutningskoden är felaktig.'},401);
   try{
    if(url.pathname==='/activities'){
     const now=new Date();
     const endDate=now.toLocaleDateString('sv-SE',{timeZone:'Europe/Stockholm'});
     const since=new Date(now.getTime()-30*DAY).toLocaleDateString('sv-SE',{timeZone:'Europe/Stockholm'});
     const {activities,truncated}=await getGarmin(env,{startDate:since,endDate,maxPages:5});
     return reply({activities:await attachStoredRpe(env.DB,activities),fromDate:since,untilDate:endDate,truncated,checkedAt:new Date().toISOString()});
    }
    if(!env.DB)return reply({error:'Molndatabasen är ännu inte konfigurerad.'},503);
    if(url.pathname==='/history'){
     const limit=Math.min(200,Math.max(1,Number(url.searchParams.get('limit'))||50));
     return reply({activities:await listStoredActivities(env.DB,limit)});
    }
    if(url.pathname==='/analytics'){
     const earliest=new Date(Date.now()-58*DAY).toISOString().slice(0,10);
     const items=await listAnalyticsActivities(env.DB,earliest);
     const metrics=compareRunningPeriods(items);
     const report=await readLatestReport(env.DB);
     const recentRpe=items.filter(a=>a.activityType==='running'&&a.date>=metrics.range.recentStart&&a.date<=metrics.range.end&&Number.isFinite(a.perceivedExertion)&&a.perceivedExertion>=1&&a.perceivedExertion<=10).slice(0,12)
     .map(a=>({date:a.date,name:a.name,perceivedExertion:a.perceivedExertion}));
    return reply({metrics,recentRpe,latestReport:report,checkedAt:new Date().toISOString()});
    }
    if(url.pathname==='/rpe/activity'){
     const id=url.searchParams.get('activityId')||'';
     if(!/^[1-9]\d{0,24}$/.test(id))return reply({error:'Ogiltigt Garmin-ID.'},400);
     // Explicit user request: bypass D1 freshness and read the activity from Garmin.
     const value=parseGarminRpe(await garminDetail(env,id));
     if(value!==null){
      // A new activity may not yet be in D1 (next 30-minute cron); update only if present.
      await env.DB.prepare('UPDATE activities SET rpe=COALESCE(rpe,?),rpe_checked_at=? WHERE garmin_id=?')
       .bind(value,new Date().toISOString(),id).run();
     }
     // Never return or log raw Garmin details or a secret.
     return reply({perceivedExertion:value});
    }
    if(url.pathname==='/research/fit-coverage'){
     if(env.FIT_PROBE_ENABLED!=='true')return reply({error:'Not found'},404);
     const id=url.searchParams.get('activityId')??'';
     if(!/^[1-9]\d{0,24}$/.test(id))return reply({error:'Ogiltigt Garmin-ID.'},400);
     const known=await env.DB.prepare('SELECT garmin_id FROM activities WHERE garmin_id=?').bind(id).first();
     if(!known)return reply({error:'Aktiviteten finns inte i träningsarkivet.'},404);
     return reply(await garminFitCoverage(env,id));
    }
    if(url.pathname==='/research/fit-segments'){
     // Separate entrypoint + explicit flag + existing auth/Origin/D1 checks.
     if(!researchSdk||env.FIT_SEGMENT_PROBE_ENABLED!=='true')return reply({error:'Not found'},404);
     const id=url.searchParams.get('activityId')??'';
     if(!/^[1-9]\d{0,24}$/.test(id))return reply({error:'Ogiltigt Garmin-ID.'},400);
     const known=await env.DB.prepare('SELECT garmin_id FROM activities WHERE garmin_id=?').bind(id).first();
     if(!known)return reply({error:'Aktiviteten finns inte i träningsarkivet.'},404);
     return reply(await garminFitSegments(env,id));
    }
    if(url.pathname==='/research/fit-metrics-verify'){
     // No endpoint on the ordinary Worker; two explicit research gates.
     if(!researchSdk||env.FIT_METRIC_VALIDATION_ENABLED!=='true')
      return reply({error:'Not found'},404);
     if(origin!==allowed)return reply({error:'Origin required'},403);
     const id=url.searchParams.get('activityId')??'';
     if(url.searchParams.getAll('activityId').length!==1||!/^[1-9]\d{0,24}$/.test(id))
      return reply({error:'Ogiltigt Garmin-ID.'},400);
     const type=request.headers.get('Content-Type')||'';
     if(!type.toLowerCase().startsWith('application/json'))
      return reply({error:'JSON required'},415);
     const length=Number(request.headers.get('Content-Length'));
     if(!Number.isSafeInteger(length)||length<1||length>2048)
      return reply({error:'Limited JSON payload required'},413);
     let expected;
     try{
      const payload=await request.json();
      expected=payload?.intervals;
      if(!Array.isArray(expected)||expected.length<1||expected.length>20)
       return reply({error:'Ogiltiga referensintervaller.'},400);
     }catch{
      return reply({error:'Ogiltig JSON.'},400);
     }
     const known=await env.DB.prepare('SELECT garmin_id FROM activities WHERE garmin_id=?').bind(id).first();
     if(!known)return reply({error:'Aktiviteten finns inte i träningsarkivet.'},404);
     try{
      return reply(await garminFitMetricValidation(env,id,expected));
     }catch(e){
      if(e instanceof TypeError)return reply({error:'Ogiltiga referensvärden.'},400);
      throw e;
     }
    }
    if(url.pathname==='/rpe/probe'){
     const id=url.searchParams.get('activityId')||'';
     if(!/^[1-9]\d{0,24}$/.test(id))return reply({error:'Ange ett giltigt activityId.'},400);
     const existing=await env.DB.prepare('SELECT garmin_id FROM activities WHERE garmin_id=?').bind(id).first();
     if(!existing)return reply({error:'Aktiviteten finns inte i träningsarkivet.'},404);
     const rpe=parseGarminRpe(await garminDetail(env,id));
     // Do not return or log raw Garmin details, including GPS or personal identifiers.
     return reply({available:rpe!==null,perceivedExertion:rpe});
    }
    if(url.pathname==='/rpe/backfill'){
     const today=defaultSyncRange().endDate;
     const from=url.searchParams.get('startDate');
     const until=url.searchParams.get('endDate');
     if(!from||!until)throw Error('invalid_range');
     const range=checkRange(from,until,366);
     if(range.endDate>today)throw Error('invalid_range');
     const rawLimit=Number(url.searchParams.get('limit')||10);
     if(!Number.isInteger(rawLimit)||rawLimit<1||rawLimit>10)throw Error('invalid_range');
     return reply(await collectRpe(env.DB,id=>garminDetail(env,id),{
      fromDate:range.startDate,untilDate:range.endDate,limit:rawLimit
     }));
    }
    // Manuell historisk backfill; begränsas till 30 kalenderdagar per anrop.
    const from=url.searchParams.get('startDate');
    const until=url.searchParams.get('endDate');
    const range=from&&until?checkRange(from,until,31):defaultSyncRange();
    if(range.endDate>defaultSyncRange().endDate)throw Error('invalid_range');
    return reply(await sync(env,range));
   }catch(e){
    if(e.message==='invalid_range')return reply({error:'Ange startDate och endDate som giltiga datum inom samma 30-dagarsperiod, inte i framtiden.'},400);
    if(e.message==='garmin_rate')return reply({error:'Garmin ber oss vänta. Försök igen senare.'},429);
    if(e.message==='missing_database')return reply({error:'Molndatabasen är ännu inte konfigurerad.'},503);
    return reply({error:e.message==='garmin_auth'?'Garmin-nyckeln kunde inte användas. Kontrollera giltighetstiden i Garmin Connect.':'Garmin- eller molndatabastjänsten kunde inte nås. Försök igen senare.'},502);
   }
  },
  scheduled(_event,env,ctx){
   if(!env.DB||!env.GARMIN_API_KEY)return;
   ctx.waitUntil(sync(env).catch(()=>console.warn('Vinterpuls: schemalagd Garmin-synk misslyckades')));
  }
 };
}
export default createWorker();
