import {normalizeActivities} from './activities.mjs';
import {defaultSyncRange,checkRange,loadGarminSummaries,upsertActivities,listStoredActivities,listAnalyticsActivities,compareRunningPeriods,readLatestReport,attachStoredRpe} from './cloud.mjs';
import {makeAiAnalysis} from './ai.mjs';
import {collectRpe,parseGarminRpe} from './rpe.mjs';
import {coverGarminPayloads} from './garmin-coverage.mjs';
const HOST='https://personal.connectapi.garmin.com';
const DAY=86400000;
export function createWorker(upstream=fetch){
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
  * Research only. Uses the Worker-bound Personal API credential,
  * never sends identifiers, workout content or raw metrics to the browser.
  * Called only after enabled flag, APP_ACCESS_TOKEN auth and D1 existence check.
  */
 async function garminCoverage(env,id){
  const paths={
   activity:'/activity-service/activity/'+id,
   laps:'/activity-service/activity/'+id+'/laps',
   splits:'/activity-service/activity/'+id+'/splits',
   series:'/activity-service/activity/'+id+'/details?maxChartSize=2000&maxPolylineSize=0',
   workouts:'/activity-service/activity/'+id+'/workouts',
  };
  const lookup=async path=>{
   let access=await token(env);
   const request=()=>upstream(HOST+path,{
    headers:{Authorization:'Bearer '+access,Accept:'application/json'},
    signal:AbortSignal.timeout(15000)
   });
   let response=await request();
   if(response.status===401){access=await token(env,true);response=await request();}
   if(response.status!==200)return {status:response.status,data:null};
   const length=Number(response.headers.get('Content-Length'));
   if(Number.isFinite(length)&&length>8000000)return {status:413,data:null};
   if(!String(response.headers.get('Content-Type')??'').toLowerCase().includes('json'))return {status:response.status,data:null};
   // Limit read even when the server omits Content-Length.
   const body=await response.text();
   if(body.length>8000000)return {status:413,data:null};
   try{return {status:response.status,data:JSON.parse(body)}}
   catch{return {status:response.status,data:null}}
  };
  const payloads={};
  // Sequential requests reduce transient Garmin rate pressure.
  for(const [kind,path] of Object.entries(paths)){
   try{payloads[kind]=await lookup(path)}
   catch{payloads[kind]={status:0,data:null}}
   if(payloads[kind].status===429)break;
  }
  return coverGarminPayloads(payloads);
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
   const endpoint=(url.pathname==='/activities'&&request.method==='GET')||(url.pathname==='/history'&&request.method==='GET')||(url.pathname==='/analytics'&&request.method==='GET')||(url.pathname==='/sync'&&request.method==='POST')||(url.pathname==='/rpe/probe'&&request.method==='GET')||(url.pathname==='/rpe/activity'&&request.method==='GET')||(url.pathname==='/research/garmin-coverage'&&request.method==='GET')||(url.pathname==='/rpe/backfill'&&request.method==='POST');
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
    if(url.pathname==='/research/garmin-coverage'){
     // Disabled by default and intended for a short, explicit research window only.
     if(env.GARMIN_DETAIL_PROBE_ENABLED!=='true')return reply({error:'Not found'},404);
     const id=url.searchParams.get('activityId')??'';
     if(!/^[1-9]\d{0,24}$/.test(id))return reply({error:'Ogiltigt Garmin-ID.'},400);
     const found=await env.DB.prepare('SELECT garmin_id FROM activities WHERE garmin_id=?').bind(id).first();
     if(!found)return reply({error:'Aktiviteten finns inte i träningsarkivet.'},404);
     // No D1 writes, no OpenAI calls, no identifying data in the returned report.
     return reply(await garminCoverage(env,id));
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
