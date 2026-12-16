import {useState} from 'react';
type Period={runs:number;km:number;minutes:number;paceSecPerKm:number|null;averageHeartRate:number|null;heartRateCoverage:number;averageRpe?:number|null;rpeCoverage?:number;longRuns:number};
type Analysis={recent:Period;previous:Period;range:{recentStart:string;previousStart:string;previousEnd?:string;end:string};volumeChangePercent:number|null;interpretation:string};
type Report={id:number;createdAt:string;text:string;activityCount:number};
type Result={metrics:Analysis;recentRpe?:Array<{date:string;name:string;perceivedExertion:number}>;latestReport:Report|null;checkedAt:string};
const storageKey='vinterpuls-garmin-connection';
const pace=(seconds:number|null)=>seconds===null?'Saknas':Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')+' min/km';
const formatDate=(date:string)=>new Date(date+'T12:00:00Z').toLocaleDateString('sv-SE',{timeZone:'Europe/Stockholm',day:'numeric',month:'short',year:'numeric'});
const previousEnd=(range:Analysis['range'])=>range.previousEnd??new Date(Date.parse(range.recentStart+'T12:00:00Z')-86400000).toISOString().slice(0,10);
const minutes=(value:number)=>value.toLocaleString('sv-SE',{maximumFractionDigits:1})+' min löpning';
function readConnection():{url:string;code:string}|null{
 try{
  const c=JSON.parse(localStorage.getItem(storageKey)||'null');
  if(typeof c?.url!=='string'||typeof c?.code!=='string'||c.code.length<16)return null;
  const u=new URL(c.url);
  if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash)return null;
  return {url:u.origin,code:c.code};
 }catch{return null}
}
export function CloudAnalysisPanel(){
 const [result,setResult]=useState<Result|null>(null);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 async function load(){
  const connection=readConnection();
  if(!connection){setMessage('Koppla först Garmin under Idag och ange din anslutningskod.');return}
  setBusy(true);setMessage('');
  try{
   const r=await fetch(connection.url+'/analytics',{headers:{Authorization:'Bearer '+connection.code},cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(25000)});
   if(r.status===503){setMessage('Molnanalysen är inte aktiverad i Cloudflare ännu. Den vanliga Garmin-importen fungerar fortfarande.');return}
   if(r.status===401){setMessage('Anslutningskoden behöver kontrolleras under Garmin-inställningar.');return}
   if(!r.ok)throw Error();
   const data=await r.json() as Result;
   if(!data?.metrics?.recent||!data?.metrics?.previous||typeof data.metrics.range?.recentStart!=='string'||typeof data.metrics.range?.previousStart!=='string'||typeof data.metrics.range?.end!=='string'||typeof data.metrics.interpretation!=='string'||!Number.isFinite(Date.parse(data.metrics.range.recentStart+'T12:00:00Z')))throw Error();
   setResult(data);
  }catch{setMessage('Kunde inte läsa molnanalysen. Kontrollera anslutningen och försök igen.')}
  finally{setBusy(false)}
 }
 return <section className="cloud-analysis" aria-label="Garmin molnanalys">
  <h2>Garmin – molnhistorik och utveckling</h2>
  <p className="muted">Jämför löpningens senaste fyra veckor med föregående fyra. Resultaten kommer från molnarkivet när Cloudflare D1 har aktiverats. Registreringarna i Vinterpuls ändras inte.</p>
  <button type="button" className="cloud-analysis-fetch" disabled={busy} onClick={()=>void load()}>{busy?'Hämtar analys…':result?'Uppdatera analys':'Visa Garmin-analys'}</button>
  {message&&<p role="status" className="muted">{message}</p>}
  {result&&<div className="cloud-analysis-results">
   <div className="cloud-analysis-grid">
    <div><small>Senaste 4 veckorna</small><span>{formatDate(result.metrics.range.recentStart)} – {formatDate(result.metrics.range.end)}</span><strong>{result.metrics.recent.km.toLocaleString('sv-SE')} km</strong><span>{result.metrics.recent.runs} löppass · {result.metrics.recent.longRuns} långpass (minst 12 km)</span><span>{minutes(result.metrics.recent.minutes)}</span></div>
    <div><small>Föregående 4 veckorna</small><span>{formatDate(result.metrics.range.previousStart)} – {formatDate(previousEnd(result.metrics.range))}</span><strong>{result.metrics.previous.km.toLocaleString('sv-SE')} km</strong><span>{result.metrics.previous.runs} löppass</span><span>{minutes(result.metrics.previous.minutes)}</span></div>
    <div><small>Genomsnittsfart, senaste perioden</small><strong>{pace(result.metrics.recent.paceSecPerKm)}</strong><span>Beräknad från total löpdistans och tid</span></div>
    <div><small>Snittpuls, senaste perioden</small><strong>{result.metrics.recent.averageHeartRate??'–'}{result.metrics.recent.averageHeartRate?' bpm':''}</strong><span>{result.metrics.recent.heartRateCoverage} pass med pulsdata</span></div>
    <div><small>Upplevd ansträngning (RPE), senaste perioden</small><strong>{typeof result.metrics.recent.averageRpe==='number'?result.metrics.recent.averageRpe.toLocaleString('sv-SE')+' / 10':'Saknas'}</strong><span>{result.metrics.recent.rpeCoverage??0} av {result.metrics.recent.runs} löppass med RPE från Garmin</span></div>
   </div>
   {result.metrics.volumeChangePercent!==null&&<p>Förändring i löpdistans: {result.metrics.volumeChangePercent.toLocaleString('sv-SE',{signDisplay:'exceptZero'})} %</p>}
   {!!result.recentRpe?.length&&<details className="secondary-section"><summary>Visa RPE per löppass</summary><ul className="garmin-rpe-list">{result.recentRpe.map((run,i)=><li key={run.date+'-'+i}><span>{formatDate(run.date)} · {run.name}</span><strong>RPE {run.perceivedExertion.toLocaleString('sv-SE')} / 10</strong></li>)}</ul></details>}
   <p className="cloud-analysis-caution">{result.metrics.interpretation}</p>
   {result.latestReport&&<details className="secondary-section"><summary>Senaste AI-sammanfattningen · {new Date(result.latestReport.createdAt).toLocaleDateString('sv-SE')}</summary>
    <p className="cloud-report">{result.latestReport.text}</p>
    <p className="muted">AI-analysen bygger endast på Garmin-summeringar. Den kan innehålla fel och ersätter inte återhämtningsbedömning med RPE.</p>
   </details>}
   {!result.latestReport&&<p className="muted">Ingen AI-rapport finns ännu. Automatisk AI-analys kräver separat aktivering och en privat OpenAI API-nyckel i Cloudflare.</p>}
  </div>}
 </section>;
}
