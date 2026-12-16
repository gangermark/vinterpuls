import {normalizeActivities} from './activities.mjs';
const DAY=86400000;
export const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T12:00:00Z'))&&new Date(d+'T12:00:00Z').toISOString().slice(0,10)===d;
export function defaultSyncRange(now=new Date()){
 const today=now.toLocaleDateString('sv-SE',{timeZone:'Europe/Stockholm'});
 const start=new Date(now.getTime()-7*DAY).toLocaleDateString('sv-SE',{timeZone:'Europe/Stockholm'});
 return {startDate:start,endDate:today};
}
export function checkRange(startDate,endDate,maxDays=31){
 if(!validDate(startDate)||!validDate(endDate)||endDate<startDate)throw Error('invalid_range');
 const length=(Date.parse(endDate+'T12:00:00Z')-Date.parse(startDate+'T12:00:00Z'))/DAY;
 if(length>=maxDays)throw Error('invalid_range');
 return {startDate,endDate};
}
export async function loadGarminSummaries(fetchPage,{startDate,endDate,maxPages=5}){
 checkRange(startDate,endDate,91);
 const all=[];let truncated=false;
 for(let page=0;page<maxPages;page++){
  const rows=await fetchPage(page*100,100,startDate,endDate);
  if(!Array.isArray(rows))throw Error('garmin_fetch');
  all.push(...rows);
  if(rows.length<100)break;
  if(page===maxPages-1)truncated=true;
 }
 return {activities:normalizeActivities(all),truncated};
}
const UPSERT=`INSERT INTO activities(garmin_id,activity_date,activity_type,title,distance_km,duration_minutes,average_hr,last_seen_at)
 VALUES(?,?,?,?,?,?,?,?)
 ON CONFLICT(garmin_id) DO UPDATE SET activity_date=excluded.activity_date,
 activity_type=excluded.activity_type,title=excluded.title,distance_km=excluded.distance_km,
 duration_minutes=excluded.duration_minutes,average_hr=excluded.average_hr,last_seen_at=excluded.last_seen_at`;
/** Idempotent import: Garmin-ID är primärnyckel; inga GPS-spår eller FIT-filer lagras. */
export async function upsertActivities(db,activities,now=new Date().toISOString()){
 if(!db)throw Error('missing_database');
 const existing=new Set();
 for(let offset=0;offset<activities.length;offset+=80){
  const group=activities.slice(offset,offset+80);
  if(!group.length)continue;
  const placeholders=group.map(()=>'?').join(',');
  const known=await db.prepare(`SELECT garmin_id FROM activities WHERE garmin_id IN (${placeholders})`).bind(...group.map(a=>a.id)).all();
  for(const entry of known.results??[])existing.add(String(entry.garmin_id));
 }
 for(let offset=0;offset<activities.length;offset+=40){
  const statements=activities.slice(offset,offset+40).map(a=>db.prepare(UPSERT).bind(
   a.id,a.date,a.activityType,a.name,a.activityType==='running'?a.distanceKm:null,a.durationMinutes,
   a.averageHeartRate??null,now
  ));
  if(statements.length)await db.batch(statements);
 }
 return {processed:activities.length,newCount:activities.filter(a=>!existing.has(a.id)).length,newIds:activities.filter(a=>!existing.has(a.id)).map(a=>a.id)};
}
/** Attach D1-verified RPE to the legacy latest-activities response, without raw details. */
export async function attachStoredRpe(db,activities){
 if(!db||!activities.length)return activities;
 const lookup=new Map();
 for(let offset=0;offset<activities.length;offset+=60){
  const chunk=activities.slice(offset,offset+60);
  const placeholders=chunk.map(()=>'?').join(',');
  const rows=await db.prepare(`SELECT garmin_id,rpe FROM activities WHERE garmin_id IN (${placeholders})`)
   .bind(...chunk.map(a=>a.id)).all();
  for(const row of rows.results??[])if(typeof row.rpe==='number'&&Number.isFinite(row.rpe)&&row.rpe>=1&&row.rpe<=10)lookup.set(String(row.garmin_id),row.rpe);
 }
 return activities.map(a=>lookup.has(a.id)?{...a,perceivedExertion:lookup.get(a.id)}:a);
}
export async function listStoredActivities(db,limit=50){
 if(!db)throw Error('missing_database');
 const safeLimit=Math.max(1,Math.min(200,Number(limit)||50));
 const result=await db.prepare('SELECT garmin_id AS id, activity_date AS date, activity_type AS activityType, title AS name, distance_km AS distanceKm, duration_minutes AS durationMinutes, average_hr AS averageHeartRate, rpe AS perceivedExertion FROM activities ORDER BY activity_date DESC, garmin_id DESC LIMIT ?').bind(safeLimit).all();
 return (result.results??[]).map(row=>({...row,averageHeartRate:row.averageHeartRate??undefined,distanceKm:row.distanceKm??undefined,perceivedExertion:row.perceivedExertion??undefined}));
}
export async function listAnalyticsActivities(db,fromDate,limit=1000){
 const result=await db.prepare('SELECT garmin_id AS id, activity_date AS date, activity_type AS activityType, title AS name, distance_km AS distanceKm, duration_minutes AS durationMinutes, average_hr AS averageHeartRate, rpe AS perceivedExertion FROM activities WHERE activity_date>=? ORDER BY activity_date DESC, garmin_id DESC LIMIT ?').bind(fromDate,Math.min(2000,limit)).all();
 return result.results??[];
}
export function compareRunningPeriods(activities,today=new Date()){
 const end=defaultSyncRange(today).endDate;
 const endMs=Date.parse(end+'T12:00:00Z');
 const daysAgo=days=>new Date(endMs-days*DAY).toISOString().slice(0,10);
 const recentStart=daysAgo(27);
 const previousStart=daysAgo(55);
 const previousEnd=daysAgo(28);
 const describe=rows=>{
  const runs=rows.filter(a=>a.activityType==='running'&&Number.isFinite(a.distanceKm)&&a.distanceKm>0&&Number.isFinite(a.durationMinutes)&&a.durationMinutes>0);
  const km=runs.reduce((n,a)=>n+a.distanceKm,0);
  const minutes=runs.reduce((n,a)=>n+a.durationMinutes,0);
  const hrRuns=runs.filter(a=>Number.isFinite(a.averageHeartRate)&&a.averageHeartRate>0);
  const rpeRuns=runs.filter(a=>Number.isFinite(a.perceivedExertion)&&a.perceivedExertion>=1&&a.perceivedExertion<=10);
  const hrMinutes=hrRuns.reduce((n,a)=>n+a.durationMinutes,0);
  return {runs:runs.length,km:Number(km.toFixed(2)),minutes:Number(minutes.toFixed(1)),
   paceSecPerKm:km?Math.round(minutes*60/km):null,
   averageHeartRate:hrMinutes?Math.round(hrRuns.reduce((n,a)=>n+a.averageHeartRate*a.durationMinutes,0)/hrMinutes):null,
   heartRateCoverage:hrRuns.length,
   averageRpe:rpeRuns.length?Number((rpeRuns.reduce((n,a)=>n+a.perceivedExertion,0)/rpeRuns.length).toFixed(1)):null,
   rpeCoverage:rpeRuns.length,
   longRuns:runs.filter(a=>a.distanceKm>=12).length};
 };
 const recent=describe(activities.filter(a=>a.date>=recentStart&&a.date<=end));
 const previous=describe(activities.filter(a=>a.date>=previousStart&&a.date<=previousEnd));
 const percentChange=previous.km?Math.round((recent.km/previous.km-1)*100):null;
 return {recent,previous,range:{recentStart,previousStart,previousEnd,end},volumeChangePercent:percentChange,
  interpretation:'Beskrivande värden. Olika terräng, väder, intensitet och passammansättning kan förklara skillnader. Pulsdrift, löpekonomi och tröskelförändring kan inte avgöras från dessa summeringar.'};
}
export async function readLatestReport(db){
 const r=await db.prepare('SELECT id, created_at AS createdAt, analysis_text AS text, activity_count AS activityCount FROM analysis_reports ORDER BY created_at DESC LIMIT 1').first();
 return r??null;
}
