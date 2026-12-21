import {PassAiPanel} from './PassAiPanel';
import {useMemo,useState} from 'react';
import {readConnection} from './garminConnection';
import {archiveRuns,comparable,compareRuns,matchRuns,passCategories,secondsPerKm,type AnalysedRun,type ArchiveRun,type PassCategory} from './passAnalysis';

type Props={sessions:Parameters<typeof matchRuns>[1];entries:Parameters<typeof matchRuns>[2]};
const number=(n:number)=>n.toLocaleString('sv-SE',{maximumFractionDigits:2});
const signed=(n:number)=>n.toLocaleString('sv-SE',{signDisplay:'exceptZero',maximumFractionDigits:1});
const date=(value:string)=>new Date(value+'T12:00:00Z').toLocaleDateString('sv-SE',{day:'numeric',month:'short',year:'numeric'});
const pace=(seconds:number)=>Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')+' min/km';
const optional=(n:number|undefined,unit:string)=>n===undefined?'Saknas':number(n)+' '+unit;

function RunDetails({item,label}:{item:AnalysedRun;label:string}){
 const {run,plan}=item;
 return <div className="pass-analysis-run">
  <h4>{label} · {date(run.date)}</h4>
  <p>{run.name}{plan&&<small>Planerat pass: {plan.title}</small>}</p>
  <dl>
   <div><dt>Distans</dt><dd>{number(run.distanceKm)} km</dd></div>
   <div><dt>Tempo, hela passet</dt><dd>{pace(secondsPerKm(run))}</dd></div>
   <div><dt>Snittpuls, hela passet</dt><dd>{optional(run.averageHeartRate,'slag/min')}</dd></div>
   <div><dt>RPE, hela passet</dt><dd>{optional(run.perceivedExertion,'/ 10')}</dd></div>
  </dl>
  <small>{item.reason}</small>
 </div>;
}

function Comparison({current,previous}:{current:AnalysedRun;previous:AnalysedRun}){
 const difference=compareRuns(current,previous);
 if(!difference)return null;
 const {pace:paceChange,heart,rpe}=difference;
 const interval=current.profile.interval;
 const suggested=[current,previous].some(item=>item.confidence==='suggested');
 const tolerance=current.profile.category==='race'?'5':'15';
 return <article className="pass-analysis-comparison">
  <h3>{current.plan?.title??current.run.name}</h3>
  <p>{interval?'Samma planerade arbetsdos och vila inom kategorin.'
   :'Samma planerade typ och upplägg, med genomförd distans inom '+tolerance+' % av det tidigare passet.'}
   {suggested&&' Minst en planmatchning är ett automatiskt förslag.'}</p>
  <div className="pass-analysis-pair"><RunDetails item={current} label="Senare"/><RunDetails item={previous} label="Tidigare"/></div>
  <p><strong>Förändring för hela passet</strong><br/>
   Tempo {signed(paceChange??0)} sek/km · Snittpuls {heart===null?'saknas':signed(heart)+' slag/min'} · RPE {rpe===null?'saknas':signed(rpe)}
  </p>
  <p className="muted">{interval
   ?'Underlaget visar passens helhet. Fart och puls under arbetsintervallerna kan inte bedömas utan varvdata.'
   : paceChange!==null&&paceChange<0&&heart!==null&&heart<=3&&rpe!==null&&rpe<=0
    ?'Det senare passet gick snabbare vid liknande eller lägre puls och samma eller lägre RPE. Det kan tyda på bättre uthållighet under liknande förhållanden.'
    : 'Skillnaderna i tempo, puls och RPE behöver tolkas tillsammans. Underlaget räcker inte för att avgöra om prestationen har förbättrats.'}
   {' Terräng, kupering, väder och dagsform kan påverka jämförelsen.'}</p>
 </article>;
}

export function PassAnalysisPanel({sessions,entries}:Props){
 const [runs,setRuns]=useState<ArchiveRun[]|null>(null);
 const [category,setCategory]=useState<PassCategory>('long');
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const [limited,setLimited]=useState(false);
 const [aiAvailable,setAiAvailable]=useState(false);
 const analysed=useMemo(()=>runs?matchRuns(runs,sessions,entries):[],[runs,sessions,entries]);
 const selected=analysed.filter(item=>item.profile.category===category);
 const comparisons=selected.flatMap((current,index)=>{
  const previous=selected.slice(index+1).find(item=>comparable(current,item));
  return previous?[{current,previous}]:[];
 }).slice(0,3);
 const comparedIds=new Set(comparisons.flatMap(({current,previous})=>[current.run.id,previous.run.id]));
 const unpaired=selected.filter(item=>!comparedIds.has(item.run.id));
 const uncertain=selected.filter(item=>item.confidence==='uncertain');
 async function load(){
  const connection=readConnection();
  if(!connection){setMessage('Koppla Garmin under Idag för att läsa molnhistoriken.');return;}
  setBusy(true);
  setAiAvailable(false);
  setMessage('');
  try{
   const response=await fetch(connection.url+'/history?limit=200',{
    headers:{Authorization:'Bearer '+connection.code},cache:'no-store',credentials:'omit',
    redirect:'error',signal:AbortSignal.timeout(25000),
   });
   if(response.status===401){setMessage('Kontrollera anslutningskoden under Garmin-inställningar.');return;}
   if(!response.ok)throw Error();
   const data=await response.json();
   const history=archiveRuns(data?.activities);
   setRuns(history);
   setAiAvailable(data.passAiEnabled===true);
   setLimited(data.activities.length>=200);
  }catch{setMessage('Garmin-historiken kunde inte hämtas. Försök igen.');}
  finally{setBusy(false);}
 }
 return <section className="cloud-analysis pass-analysis" aria-labelledby="pass-analysis-title">
  <h2 id="pass-analysis-title">Passanalys</h2>
  <p>Jämför likvärdiga löppass från Garmin med hjälp av din träningsplan.</p>
  <button type="button" className="cloud-analysis-fetch" disabled={busy} onClick={()=>void load()}>
   {busy?'Hämtar Garmin-pass…':runs?'Uppdatera passanalys':'Hämta Garmin-pass'}
  </button>
  <p role="status">{message}</p>
  {runs&&<>
   {aiAvailable&&analysed.length>0&&<PassAiPanel runs={analysed}/>}
   <label className="pass-analysis-category">Passkategori
    <select value={category} onChange={event=>setCategory(event.target.value as PassCategory)}>
     {Object.entries(passCategories).map(([id,name])=><option key={id} value={id}>{name}</option>)}
    </select>
   </label>
   {limited&&<p className="muted">Analysen omfattar arkivets 200 senaste aktiviteter.</p>}
   {category==='long'&&<p className="muted">{selected.length} långpass eller möjliga långpass hittade i Garmin-arkivet. Endast säkert matchade pass används för jämförelser.</p>}
   {comparisons.length===0&&<p role="status">Inga tillräckligt jämförbara pass hittades. Befintliga pass visas nedan när de kan identifieras, även om matchningen är osäker.</p>}
   {comparisons.map(({current,previous})=><Comparison key={current.run.id} current={current} previous={previous}/>)}
   {category==='long'&&unpaired.length>0&&<section aria-label="Övriga långpass" className="pass-analysis-remaining">
    <h3>Övriga långpass och kandidater ({unpaired.length})</h3>
    <p className="muted">Dessa pass finns i Garmin-arkivet men saknar en tillräckligt säker jämförelse. Ett pass på minst 10 km kan vara en långpasskandidat, inte automatiskt ett planerat långpass.</p>
    <div className="pass-analysis-remaining-grid">{unpaired.slice(0,12).map(item=><RunDetails key={item.run.id} item={item} label={item.confidence==='uncertain'?'Möjligt långpass':'Långpass utan jämförelse'}/>)}</div>
    {unpaired.length>12&&<p className="muted">Visar de 12 senaste av {unpaired.length} pass utan jämförelse.</p>}
   </section>}
   {uncertain.length>0&&category!=='long'&&<details className="secondary-section">
    <summary>Osäkra eller omatchade pass ({uncertain.length})</summary>
    <ul>{uncertain.map(item=><li key={item.run.id}>{date(item.run.date)} · {item.run.name}. {item.reason}</li>)}</ul>
   </details>}
  </>}
 </section>;
}
