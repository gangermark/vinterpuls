/** Valfri AI-analys. Endast korta, aggregerade aktivitetsvärden skickas vidare – aldrig FIT/GPS. */
export async function makeAiAnalysis(env,metrics,upstream=fetch){
 if(env.AI_ANALYSIS_ENABLED!=='true'||!env.OPENAI_API_KEY||!env.OPENAI_MODEL)return null;
 const content=[
  {role:'system',content:'Du är en saklig svensk träningsanalytiker. Beskriv uppmätta förändringar utan att diagnosticera sjukdom, skada eller tillskriva förbättring till löpekonomi. Skriv kort (max 180 ord). Dra inte slutsatser om pulsdrift eller tröskel utan tidsserier. Säg att terräng, väder, intensitet och RPE kan påverka. Ge ingen automatisk belastningsökning.'},
  {role:'user',content:'Beskriv först det senast synkroniserade löppasset utifrån distans, tid och eventuell puls. Jämför därefter senaste fyra veckorna med föregående fyra utifrån Garmin-summeringar. Jämför inte med ett specifikt planerat pass eftersom planmatchning inte ingår. Ingen personlig identitet, GPS-data eller RPE ingår. Alla slutsatser ska skilja fakta från tolkning: '+JSON.stringify(metrics)}
 ];
 const response=await upstream('https://api.openai.com/v1/responses',{
  method:'POST',headers:{Authorization:'Bearer '+env.OPENAI_API_KEY,'Content-Type':'application/json'},
  body:JSON.stringify({model:env.OPENAI_MODEL,store:false,input:content,max_output_tokens:600}),
  signal:AbortSignal.timeout(25000)
 });
 if(!response.ok)throw Error('ai_request_failed');
 const json=await response.json();
 const text=(json.output??[]).flatMap(o=>o.content??[]).filter(o=>o.type==='output_text').map(o=>o.text).join('\n').trim();
 if(!text||text.length>4000)throw Error('ai_response_invalid');
 return text;
}
