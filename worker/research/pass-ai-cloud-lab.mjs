import {createWorker,PassAiQuota} from '../index.mjs';
import {passAiEnabled} from '../ai.mjs';

export {PassAiQuota};

const worker=createWorker();
const activities=[
 {id:'101',date:'2026-12-05',name:'Syntetiskt långpass A',activityType:'running',distanceKm:13,durationMinutes:83,averageHeartRate:145,perceivedExertion:3},
 {id:'102',date:'2026-11-28',name:'Syntetiskt långpass B',activityType:'running',distanceKm:12,durationMinutes:80,averageHeartRate:147,perceivedExertion:4},
];
const syntheticHistory={
 prepare(sql){
  if(!sql.startsWith('SELECT garmin_id AS id'))throw Error('Only synthetic history is available');
  return {bind(limit){return {all:async()=>({results:activities.slice(0,limit)})};}};
 },
};
const methods=new Map([['/history','GET'],['/ai/pass-analysis','POST']]);
const hidden=()=>new Response(null,{status:404,headers:{'Cache-Control':'no-store'}});

export default {
 async fetch(request,env){
  const path=new URL(request.url).pathname;
  if(path==='/status'&&request.method==='GET'){
   return Response.json({
    service:'vinterpuls-pass-ai-research',
    syntheticHistory:true,
    authConfigured:typeof env.APP_ACCESS_TOKEN==='string'&&env.APP_ACCESS_TOKEN.length>=16,
    aiEnabled:passAiEnabled(env),
    quotaConfigured:!!env.PASS_AI_QUOTA,
   },{headers:{'Cache-Control':'no-store'}});
  }
  if(!methods.has(path)||(request.method!==methods.get(path)&&request.method!=='OPTIONS'))return hidden();
  // Satisfy the shared Worker’s connection check. The lab has no Garmin
  // credential and cannot call Garmin routes or access a real database.
  return worker.fetch(request,{...env,GARMIN_API_KEY:'synthetic-history-only',DB:syntheticHistory,AI_ANALYSIS_ENABLED:'false'});
 },
};
