import {useState} from 'react';
import {readConnection} from './garminConnection';
import {comparable,passCategories,secondsPerKm,type AnalysedRun} from './passAnalysis';

function summary({run,profile,confidence}:AnalysedRun){
 return {distanceKm:run.distanceKm,durationMinutes:run.durationMinutes,
  averageHeartRate:run.averageHeartRate??null,perceivedExertion:run.perceivedExertion??null,
  category:profile.category,confidence};
}
function label(item:AnalysedRun){
 return item.run.date+' · '+item.run.name;
}
export function PassAiPanel({runs}:{runs:AnalysedRun[]}){
 const [id,setId]=useState('');
 const [result,setResult]=useState('');
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const selected=runs.find(item=>item.run.id===id);
 const previous=selected?runs.filter(item=>comparable(selected,item)).slice(0,2):[];
 async function analyse(){
  if(!selected||busy)return;
  const connection=readConnection();
  if(!connection){setMessage('Koppla Garmin för att begära en analys.');return;}
  setBusy(true);setResult('');setMessage('Hämtar AI-analys…');
  try{
   const response=await fetch(connection.url+'/ai/pass-analysis',{
    method:'POST',headers:{Authorization:'Bearer '+connection.code,'Content-Type':'application/json'},
    body:JSON.stringify({consent:true,selected:summary(selected),comparable:previous.map(summary)}),
    redirect:'error',cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(30000),
   });
   if(response.status===429){setMessage('Gränsen på fem AI-försök är nådd.');return;}
   if(!response.ok)throw Error();
   const data=await response.json();
   if(typeof data?.analysis!=='string'||!data.analysis.trim())throw Error();
   setResult(data.analysis);
   setMessage('AI-analysen är klar.');
  }catch{setMessage('AI-analysen kunde inte hämtas. Försök igen.');}
  finally{setBusy(false);}
 }
 return <section className="secondary-section" aria-labelledby="pass-ai-title">
  <h3 id="pass-ai-title">AI-analys inför Göteborgsvarvet</h3>
  <p>Mål under två timmar · cirka 5:41 min/km</p>
  <label className="pass-analysis-category">Välj löppass
   <select value={id} disabled={busy} onChange={event=>{setId(event.target.value);setResult('');setMessage('');}}>
    <option value="">Välj ett pass</option>
    {runs.map(item=><option key={item.run.id} value={item.run.id}>{label(item)}</option>)}
   </select>
  </label>
  {selected&&<>
   <p>Underlag som skickas till OpenAI för det valda passet och upp till två likvärdiga tidigare pass:</p>
   <ul>{[selected,...previous].map(item=><li key={item.run.id}>
    {item===selected?'Valt pass':'Tidigare pass'} · {passCategories[item.profile.category]} · {item.confidence==='suggested'?'Automatiskt planförslag':item.confidence==='explicit'?'Kopplat till plan':'Osäker planmatchning'} · {item.run.distanceKm.toLocaleString('sv-SE')} km · {item.run.durationMinutes.toLocaleString('sv-SE')} min · {secondsPerKm(item.run)} sek/km · puls {item.run.averageHeartRate??'saknas'} · RPE {item.run.perceivedExertion??'saknas'}
   </li>)}</ul>
   <button type="button" className="cloud-analysis-fetch" disabled={busy} onClick={()=>void analyse()}>Skicka underlaget till OpenAI och analysera</button>
  </>}
  <p role="status">{message}</p>
  {result&&<div className="cloud-report">{result}</div>}
 </section>;
}
