/** Valfri AI-analys. Endast korta, aggregerade aktivitetsvärden skickas vidare – aldrig FIT/GPS. */
export async function makeAiAnalysis(env,metrics,upstream=fetch){
 if(env.AI_ANALYSIS_ENABLED!=='true'||!env.OPENAI_API_KEY||!env.OPENAI_MODEL)return null;
 const content=[
  {role:'system',content:'Du är en saklig svensk träningsanalytiker. Beskriv uppmätta förändringar utan att diagnosticera sjukdom, skada eller tillskriva förbättring till löpekonomi. Skriv kort (max 180 ord). Dra inte slutsatser om pulsdrift eller tröskel utan tidsserier. Säg att terräng, väder, intensitet och RPE kan påverka. Ge ingen automatisk belastningsökning.'},
  {role:'user',content:'Beskriv först det senast synkroniserade löppasset utifrån distans, tid och eventuell puls. Jämför därefter senaste fyra veckorna med föregående fyra utifrån Garmin-summeringar. Jämför inte med ett specifikt planerat pass eftersom planmatchning inte ingår. Ingen personlig identitet, GPS-data eller RPE ingår. Alla slutsatser ska skilja fakta från tolkning: '+JSON.stringify(metrics)}
 ];
 return requestAnalysis(env,content,upstream);
}

async function requestAnalysis(env,content,upstream){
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

export function passAiEnabled(env){
 return env.AI_PASS_ANALYSIS_ENABLED==='true'&&!!env.OPENAI_API_KEY&&!!env.OPENAI_MODEL&&!!env.PASS_AI_QUOTA;
}

const categories=['intervals','threshold','halfMarathon','long','easy','recovery','race','unknown'];
const confidence=['explicit','suggested','uncertain'];
const numeric=(n,min,max)=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max;

export function passAiInput(body){
 if(body?.consent!==true||!Array.isArray(body.comparable)||body.comparable.length>2)return null;
 const summary=item=>{
  if(!numeric(item?.distanceKm,0.01,1000)||!numeric(item.durationMinutes,0.1,10000)||
     !categories.includes(item.category)||!confidence.includes(item.confidence))return null;
  const {distanceKm,durationMinutes,averageHeartRate,perceivedExertion,category,confidence:matchConfidence}=item;
  if((averageHeartRate!=null&&!numeric(averageHeartRate,1,250))||
     (perceivedExertion!=null&&!numeric(perceivedExertion,1,10)))return null;
  return {distanceKm,durationMinutes,paceSecondsPerKm:Math.round(durationMinutes*60/distanceKm),
   averageHeartRate:averageHeartRate??null,perceivedExertion:perceivedExertion??null,category,matchConfidence};
 };
 const selected=summary(body.selected);
 const comparable=body.comparable.map(summary);
 if(!selected||comparable.some(item=>!item||item.category!==selected.category||item.matchConfidence==='uncertain')||
    (selected.matchConfidence==='uncertain'&&comparable.length))return null;
 return {goal:{event:'Göteborgsvarvet',date:'2027-05-22',distanceKm:21.0975,underMinutes:120,targetPaceSecondsPerKm:341},selected,comparable};
}

export async function makePassAiAnalysis(env,metrics,upstream=fetch){
 if(!passAiEnabled(env))return null;
 return requestAnalysis(env,[
  {role:'system',content:'Skriv på svenska i högst 160 ord. Besvara tre frågor: vad visar valt pass, vad visar jämförelsen om likvärdiga pass finns, och vad säger det om målet under två timmar på Göteborgsvarvet? All tid, fart, puls och RPE gäller hela passet. Presentera inte värdena som arbetsintervaller eller tävlingsfart. En planmatchning kan vara ett automatiskt förslag. Skilj observation från tolkning, nämn saknat underlag och undvik tidsprognoser eller löften. Föreslå ingen automatisk belastningsökning och ge ingen medicinsk bedömning.'},
  {role:'user',content:JSON.stringify(metrics)},
 ],upstream);
}

export async function readPassAiInput(request){
 const reader=request.body?.getReader();
 if(!reader)return null;
 const decoder=new TextDecoder();
 let size=0,text='';
 try{
  for(;;){
   const {done,value}=await reader.read();
   if(done)break;
   size+=value.byteLength;
   if(size>4096){await reader.cancel();return null;}
   text+=decoder.decode(value,{stream:true});
  }
  return passAiInput(JSON.parse(text+decoder.decode()));
 }catch{return null;}
 finally{reader.releaseLock();}
}
