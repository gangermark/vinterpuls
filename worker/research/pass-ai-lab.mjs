// Local test only. All provider responses are simulated, and only loopback
// URLs are accepted even if this entrypoint is uploaded accidentally.
import {createWorker,PassAiQuota} from '../index.mjs';
export {PassAiQuota};

const worker=createWorker(async (url,options)=>{
 if(url!=='https://api.openai.com/v1/responses')throw Error('Unexpected non-simulated request');
 const body=JSON.parse(options.body);
 const metrics=JSON.parse(body.input[1].content);
 await new Promise(resolve=>setTimeout(resolve,30));
 if(metrics.selected.perceivedExertion===1)throw new DOMException('Synthetic timeout','TimeoutError');
 return Response.json({output:[{content:[{type:'output_text',text:'Syntetisk analys.'}]}]});
});
const activity={id:'101',date:'2026-12-05',name:'Syntetiskt löppass',activityType:'running',distanceKm:13,durationMinutes:83};
const envForTest=env=>({...env,GARMIN_API_KEY:'synthetic-garmin-secret',APP_ACCESS_TOKEN:'synthetic-pass-test-code',
 OPENAI_API_KEY:'synthetic-openai-key',OPENAI_MODEL:'test-model',AI_PASS_ANALYSIS_ENABLED:'true',AI_ANALYSIS_ENABLED:'false',
 DB:{prepare(){return {bind(){return {all:async()=>({results:[activity]})};}};}},
});
export default {
 async fetch(request,env){
  const url=new URL(request.url);
  if(!['127.0.0.1','localhost'].includes(url.hostname)||
     !['/history','/ai/pass-analysis'].includes(url.pathname))return new Response(null,{status:404});
  return worker.fetch(request,envForTest(env));
 }
};
