import React,{useEffect,useState,useRef} from 'react';
import{createRoot}from'react-dom/client';
import{ArrowUpRight,ArrowLeft,ArrowRight,Check,CalendarDays,ChartNoAxesCombined,Activity,Bike,Dumbbell,Footprints,Leaf,Zap,Moon,Mountain,Download,Upload,X,Flag}from'lucide-react';
import program from './program.json';
import future from './futureProgram.json';
import {SegmentDetails,type TrainingSegment} from './SegmentDetails';
import {sessionCategory,sessionCategoryLabels,plannedWeekBalance,type SessionCategory} from './designSystem';
import{readEntries,writeEntries,readSchedule,writeSchedule,readPlannedDistances,writePlannedDistances,programId,type Entry}from'./store';
import './style.css';
import {summarizeWeek,entriesBetween,performedDate} from './summary';
import {DeviceStatus} from './DeviceStatus';
import {GarminPanel} from './GarminPanel';
import {fetchGarminRpe} from './garminRpe';
import {CloudAnalysisPanel} from './CloudAnalysisPanel';
import {PassAnalysisPanel} from './PassAnalysisPanel';
import {scheduledSessions,validateSchedule,validDate,validateFridayDistances} from './schedule';
import {nextTrainingSession,programWeekStatus,displayedWeekRange} from './uxPhase1';
import {parseRoute,routeFor,recentWeekIndices,phaseProgress,type View} from './uxPhase4';
import {validateImport} from './importLog';
import{TcxImport}from'./TcxImport';
import {possibleDuplicates,backupSnapshot,backupStatus} from './trainingAssist';
import {HillDetails,type HillIntervals} from './HillDetails';
type Session={id:string;date:string;dayOfWeek:number;timeOfDay:string;loggingMode:string;type:string;title:string;instructions:string;plannedDistanceKm?:number;distanceIsEstimate?:boolean;spinningAlternative?:{type:string;durationMinutes:number;instructions:string;loggingMode:string;countsAsRunningKm:boolean};hillIntervals?:HillIntervals;segments?:TrainingSegment[];optional?:boolean;archived?:boolean;distanceOptionsKm?:number[];durationMinutes?:number};
const allWeeks:any[]=[...program.weeks,...future.weeks];
const weekStart=(w:any):string=>w.startDate??w.sessions[0].date;
const weekEnd=(w:any)=>w.endDate??w.sessions[w.sessions.length-1].date;
const all:Session[]=allWeeks.flatMap(w=>w.sessions);const days=['Mån','Tis','Ons','Tor','Fre','Lör','Sön'];
const localDate=()=>new Date().toLocaleDateString('sv-SE');
const dateLabel=(s:string)=>new Date(s+'T12:00:00').toLocaleDateString('sv-SE',{day:'numeric',month:'short'});
const Icon=({type,size=24,category}:{type:string;size?:number;category?:SessionCategory})=>{const kind=category??(type==='running'?'easy':type==='spinning'?'spinning':type==='rest'?'rest':'strength');return kind==='quality'?<Zap size={size}/>:kind==='long'?<Mountain size={size}/>:kind==='strength'?<Dumbbell size={size}/>:kind==='recovery'?<Leaf size={size}/>:kind==='rest'?<Moon size={size}/>:kind==='spinning'?<Bike size={size}/>:<Footprints size={size}/>;};
function App(){const[pendingEntry,setPendingEntry]=useState<Entry|null>(null);const[backupCopy,setBackupCopy]=useState(()=>{try{return localStorage.getItem('vinterpuls-backup-snapshot')||''}catch{return ''}});const formRef=useRef<HTMLFormElement>(null);
const passDialogRef=useRef<HTMLDialogElement>(null);
const [editRpeBusy,setEditRpeBusy]=useState(false);
const [editRpeMessage,setEditRpeMessage]=useState('');
const editRpeRequest=useRef(0);
const passTrigger=useRef<HTMLElement|null>(null);
const backupRef=useRef<HTMLDetailsElement>(null);
const [showBackup,setShowBackup]=useState(false);const today=localDate();const current=allWeeks.findIndex(w=>today>=weekStart(w)&&today<=weekEnd(w));
const initialRoute=parseRoute(window.location.hash,allWeeks.length);
const[week,setWeekState]=useState(initialRoute?.weekIndex??Math.max(0,current));
const[view,setViewState]=useState<View>(initialRoute?.view??'today');
const[showAllWeeks,setShowAllWeeks]=useState(false);
const[formError,setFormError]=useState('');
const[moveError,setMoveError]=useState('');
const moveDialogRef=useRef<HTMLDialogElement>(null);
const duplicateDialogRef=useRef<HTMLDialogElement>(null);
const moveTriggerRef=useRef<HTMLElement|null>(null);
function navigate(target:View,targetWeek=week){
 const safe=Math.min(allWeeks.length-1,Math.max(0,targetWeek));
 const route=routeFor(target,safe);
 if(window.location.hash!==route)window.history.pushState(null,'',route);
 setViewState(target);setWeekState(safe);
}
function setView(target:View){navigate(target)}
function setWeek(index:number){navigate(view,index)}
useEffect(()=>{
 const onBack=()=>{const route=parseRoute(window.location.hash,allWeeks.length);if(!route)return;
 setViewState(route.view);if(route.weekIndex!==undefined)setWeekState(route.weekIndex);
 setSelected(null);setMoving(null);setPendingEntry(null);
 };
 if(!parseRoute(window.location.hash,allWeeks.length)){
  window.history.replaceState(null,'',routeFor('today',Math.max(0,current)));
 }
 window.addEventListener('popstate',onBack);window.addEventListener('hashchange',onBack);
 return()=>{window.removeEventListener('popstate',onBack);window.removeEventListener('hashchange',onBack)};
},[]);const[entries,setEntries]=useState<Entry[]>([]);const[ready,setReady]=useState(false);const[selected,setSelected]=useState<Session|null>(null);const[activity,setActivity]=useState<'running'|'spinning'>('running');const[error,setError]=useState('');const[notice,setNotice]=useState('');const[install,setInstall]=useState<any>(null);const[backup,setBackup]=useState(()=>{try{return localStorage.getItem('vinterpuls-last-backup')||''}catch{return ''}});const[performed,setPerformed]=useState(today);const[schedule,setSchedule]=useState<Record<string,string>>({});const[plannedDistances,setPlannedDistances]=useState<Record<string,number>>({});const[moving,setMoving]=useState<Session|null>(null);const[moveDate,setMoveDate]=useState(today);
const chartRef=useRef<HTMLDivElement>(null);const[chartFirstWeek,setChartFirstWeek]=useState(1);
useEffect(()=>{Promise.all([readEntries(),readSchedule(),readPlannedDistances()]).then(([e,p,distances])=>{setEntries(e);setSchedule(p);setPlannedDistances(distances);setReady(true)}).catch(e=>setError(e instanceof Error?e.message:'Lokal lagring kunde inte öppnas. Försök ladda om sidan.'));const h=(e:Event)=>{e.preventDefault();setInstall(e)};window.addEventListener('beforeinstallprompt',h);return()=>window.removeEventListener('beforeinstallprompt',h)},[]);
const logs=entries.filter(e=>e.programId===programId);const endurance=logs.filter(e=>e.activityType!=='runningStrength');const km=endurance.reduce((a,e)=>a+(e.activityType==='running'?(e.distanceKm||0):0),0);const minutes=endurance.reduce((a,e)=>a+(e.durationMinutes||0),0);const w=allWeeks[week];const weekLogs=entriesBetween(logs,all,weekStart(w),weekEnd(w));const planned=scheduledSessions(all,schedule).filter(s=>!('archived' in s&&s.archived)&&(s.type!=='stronglifts'||s.title.startsWith('KB ')||s.title==='Styrka')&&(s.type!=='runningStrength'||s.title==='Benstyrka'||Number(s.id.slice(1,3))>=5)).map(s=>({...s,plannedDistanceKm:plannedDistances[s.id]??s.plannedDistanceKm}));const weekSessions=planned.filter(s=>s.date>=weekStart(w)&&s.date<=weekEnd(w));const phase=phaseProgress(week,allWeeks.length);const weekBalance=plannedWeekBalance(weekSessions);const outside=planned.filter(s=>s.date<program.startDate||s.date>future.endDate);const plannedRuns=weekSessions.filter(s=>s.loggingMode==='full');const getLog=(s:Session)=>logs.find(e=>e.sessionId===s.id);
async function changeFridayDistance(s:Session,km:number){if(![4,5,6].includes(km)||!/^(w(?:0[7-9]|1[0-2])-d3)$/.test(s.id))return;try{await writePlannedDistances({[s.id]:km},{[s.id]:all.find(x=>x.id===s.id)!.date});setPlannedDistances(old=>({...old,[s.id]:km}));setSelected(old=>old?.id===s.id?{...old,plannedDistanceKm:km}:old);setNotice('Fredagens planerade distans är uppdaterad.')}catch{setError('Kunde inte spara planerad distans.')}}
async function save(e:Entry,confirmed=false){if(!confirmed&&e.activityType!=='runningStrength'&&possibleDuplicates({date:e.performedDate??today,...e},logs,all,e.sessionId).length){setPendingEntry(e);return}try{await writeEntries([e]);setEntries(old=>[...old.filter(x=>!(x.programId===programId&&x.sessionId===e.sessionId)),e]);setSelected(null);setPendingEntry(null);setFormError('');setNotice('Passet är sparat på den här enheten.')}catch{setFormError('Passet kunde inte sparas. Kontrollera lagringen och försök igen.')}}
async function importGarmin(entry:Entry){if(entries.some(e=>e.programId===programId&&(e.sessionId===entry.sessionId||e.garminActivityId===entry.garminActivityId)))throw Error();await writeEntries([entry]);setEntries(old=>[...old,entry])}
async function remove(s:Session){try{await writeEntries([],s.id);setEntries(old=>old.filter(e=>!(e.programId===programId&&e.sessionId===s.id)));setSelected(null)}catch{setError('Ändringen kunde inte sparas.')}}
function move(s:Session){moveTriggerRef.current=document.activeElement instanceof HTMLElement?document.activeElement:null;setMoveError('');setMoving(s);setMoveDate(schedule[s.id]??s.date)}
async function saveMove(date:string){if(!moving||!validDate(date)){setMoveError('Välj ett giltigt kalenderdatum.');return}try{await writeSchedule({[moving.id]:date});setSchedule(old=>({...old,[moving.id]:date}));setMoving(null);setNotice('Passets planerade datum är ändrat. Registrerad träning behåller sitt träningsdatum.')}catch{setMoveError('Datumet kunde inte sparas. Kontrollera lagringen och försök igen.')}}
async function retrieveSavedRpe(s:Session){
 const current=entries.find(e=>e.programId===programId&&e.sessionId===s.id);
 if(!current?.garminActivityId)return;
 const requestId=++editRpeRequest.current;
 setEditRpeBusy(true);setEditRpeMessage('');
 try{
  const value=await fetchGarminRpe(current.garminActivityId);
  if(editRpeRequest.current!==requestId||!formRef.current)return;
  if(value===null){setEditRpeMessage('Garmin Connect saknar fortfarande RPE för passet.');return}
  const effort=formRef.current.elements.namedItem('effort');
  if(!(effort instanceof HTMLInputElement))throw Error('Kunde inte hitta RPE-fältet.');
  if(effort.value.trim()){
   setEditRpeMessage('RPE-fältet innehåller redan ett värde. Det har inte skrivits över.');
   return;
  }
  effort.value=String(value);
  setEditRpeMessage('RPE '+value+'/10 hämtat. Tryck Spara genomfört pass för att behålla det.');
 }catch(e){if(editRpeRequest.current===requestId)setEditRpeMessage(e instanceof Error?e.message:'RPE gick inte att hämta.');}
 finally{if(editRpeRequest.current===requestId)setEditRpeBusy(false)}
}
function open(s:Session){editRpeRequest.current++;setEditRpeBusy(false);setEditRpeMessage('');s={...s,date:schedule[s.id]??s.date};if(s.loggingMode==='none'||s.type==='runningStrength')return;setFormError('');setActivity(getLog(s)?.activityType==='spinning'?'spinning':'running');setPerformed(getLog(s)?.performedDate??(getLog(s)?all.find(x=>x.id===s.id)!.date:today));passTrigger.current=document.activeElement instanceof HTMLElement?document.activeElement:null;setSelected(s)}
// Native showModal ger riktig modal fokusisolering, tangentbordsnavigering och Escape.
useEffect(()=>{
 const dialog=passDialogRef.current;
 if(selected&&!pendingEntry&&!moving){
  if(dialog&&!dialog.open){dialog.showModal();dialog.querySelector<HTMLElement>('.close')?.focus();}
 }else if(dialog?.open)dialog.close();
 if(!selected&&!pendingEntry)passTrigger.current?.focus();
},[selected,pendingEntry,moving]);
useEffect(()=>{
 const dialog=moveDialogRef.current;
 if(moving){if(dialog&&!dialog.open){dialog.showModal();dialog.querySelector<HTMLElement>('.close')?.focus();}}
 else{if(dialog?.open)dialog.close();moveTriggerRef.current?.focus();}
},[moving]);
useEffect(()=>{
 const dialog=duplicateDialogRef.current;
 if(pendingEntry){if(dialog&&!dialog.open){dialog.showModal();dialog.querySelector<HTMLElement>('button')?.focus();}}
 else if(dialog?.open)dialog.close();
},[pendingEntry]);
useEffect(()=>{window.scrollTo(0,0)},[view,week]);
useEffect(()=>{
 if(view==='log'&&showBackup){
  const section=backupRef.current;
  if(section){
   section.open=true;
   section.querySelector('summary')?.focus();
  }
  setShowBackup(false);
 }
},[view,showBackup]);
async function exportLog(preferShare=false){try{const file=new File([JSON.stringify({schemaVersion:1,programId,entries:logs,schedule,plannedDistances},null,2)],'vinterpuls-logg-'+today+'.json',{type:'application/json'});
let shared=false;if(preferShare&&navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file],title:'Vinterpuls – säkerhetskopia'});shared=true}catch(e){if(e instanceof DOMException&&e.name==='AbortError')return}}
if(shared){setNotice('Säkerhetskopian har delats. Välj Spara i Filer för att behålla den på telefonen.')}else{const url=URL.createObjectURL(file);const a=document.createElement('a');a.href=url;a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);setNotice('Säkerhetskopian har exporterats. Behåll JSON-filen på en trygg plats.')}
const snapshot=backupSnapshot(logs,schedule,plannedDistances);setBackupCopy(snapshot);const stamp=new Date().toISOString();setBackup(stamp);try{localStorage.setItem('vinterpuls-backup-snapshot',snapshot);localStorage.setItem('vinterpuls-last-backup',stamp)}catch{}}catch{setError('Säkerhetskopian kunde inte skapas. Försök igen.')}}
async function importLog(file?:File){if(!file)return;try{const data=JSON.parse(await file.text());const clean=validateImport(data);const importedSchedule=validateSchedule(data.schedule,all);const importedDistances=validateFridayDistances(data.plannedDistances);validateImport({schemaVersion:1,programId,entries:[...entries.filter(e=>e.programId===programId&&!clean.some(n=>n.sessionId===e.sessionId)),...clean]});await writeEntries(clean,undefined,importedSchedule);await writePlannedDistances(importedDistances,Object.fromEntries(all.map(s=>[s.id,s.date])));setPlannedDistances(old=>({...old,...importedDistances}));setSchedule(old=>({...old,...importedSchedule}));setEntries(old=>[...old.filter(e=>!clean.some(n=>n.sessionId===e.sessionId&&n.programId===e.programId)),...clean]);setNotice(`${clean.length} pass importerade. Befintliga pass med samma id har uppdaterats.`)}catch{setError('Filen kunde inte importeras. Välj en giltig Vinterpuls-export.')}}
const backupState=backupStatus(logs,schedule,backupCopy,backup,Date.now(),plannedDistances);
const totals=summarizeWeek(weekLogs);
const daySessions=planned.filter(s=>s.date===today);
const nextSession=nextTrainingSession(planned,today);
const weeklyDistance=allWeeks.map(p=>({week:p.week,start:weekStart(p),end:weekEnd(p),km:logs.filter(e=>e.activityType==='running'&&entriesBetween([e],all,weekStart(p),weekEnd(p)).length>0).reduce((a,e)=>a+(e.distanceKm||0),0)}));
const maxWeeklyKm=Math.max(35,...weeklyDistance.map(p=>p.km));
function updateChartPosition(){const scroller=chartRef.current;const first=scroller?.querySelector<HTMLElement>('.barcol');if(!scroller||!first)return;const gap=parseFloat(getComputedStyle(scroller).gap)||0;const step=first.getBoundingClientRect().width+gap;if(step>0)setChartFirstWeek(Math.max(1,Math.min(allWeeks.length,Math.round(scroller.scrollLeft/step)+1)))}
function jumpToCurrentWeek(){const scroller=chartRef.current;if(!scroller||current<0)return;const target=scroller.querySelector<HTMLElement>('[data-week="'+(current+1)+'"]');if(!target)return;const left=target.getBoundingClientRect().left-scroller.getBoundingClientRect().left+scroller.scrollLeft-(scroller.clientWidth-target.clientWidth)/2;scroller.scrollTo({left:Math.max(0,left),behavior:'smooth'});}
const visibleLogs=[...endurance].sort((a,b)=>performedDate(b,all).localeCompare(performedDate(a,all)));
const latestWeekIndices=recentWeekIndices(allWeeks.length,current<0?(today<program.startDate?0:allWeeks.length-1):current);
const displayedWeekIndices=showAllWeeks?allWeeks.map((_,i)=>i):latestWeekIndices;
const plannedRunningKm=plannedRuns.reduce((sum,session)=>sum+(session.plannedDistanceKm??0),0);
const daysUntilRace=Math.max(0,Math.ceil((Date.parse(future.raceDate+'T12:00:00Z')-Date.parse(today+'T12:00:00Z'))/86400000));
function logRow(e:Entry){
 const s=all.find(s=>s.id===e.sessionId)!;
 const date=performedDate(e,all);
 const plannedDate=schedule[s.id]??s.date;
 return <button className="logrow" data-session-category={sessionCategory(s,e.activityType)} key={e.sessionId} onClick={()=>open(s)}>
  <span className="session-icon" data-session-category={sessionCategory(s,e.activityType)} aria-hidden="true"><Icon type={e.activityType} category={sessionCategory(s,e.activityType)}/></span>
  <span><strong>{e.activityType==='spinning'?'Spinning i stället för löpning':s.title}</strong>
   <small className="log-category-label">{sessionCategoryLabels[sessionCategory(s,e.activityType)]} · Genomfört</small><small>{dateLabel(date)}{date!==plannedDate&&<> · Planerat {dateLabel(plannedDate)}</>}</small></span>
  <span className="log-values">
   {e.activityType==='running'&&typeof e.distanceKm==='number'&&<span>{e.distanceKm.toLocaleString('sv-SE')} km löpning</span>}
   {e.activityType==='spinning'&&<span>0 km löpning</span>}
   {typeof e.durationMinutes==='number'&&<span>{e.durationMinutes.toLocaleString('sv-SE')} min</span>}
  </span>
  <ArrowUpRight size={17}/>
 </button>;
}
return <div className="app"><aside><a className="brand" href="#" onClick={e=>{e.preventDefault();setView('plan')}}><span className="brandmark"><Activity size={23}/></span>vinterpuls<span className="dot">.</span></a><div className="season">DIN TRÄNING · 2026 / 27</div><nav>{[['today','Idag',Activity],['plan','Veckoplan',CalendarDays],['log','Träningslogg',Footprints],['stats','Statistik',ChartNoAxesCombined]].map(([id,title,I]:any)=><button key={id} className={view===id?'nav active':'nav'} onClick={()=>setView(id)}><I size={19}/>{title}{view===id&&<span className="navdot"/>}</button>)}</nav><div className="sidebar-bottom"><div className="smallcaps">MOT GÖTEBORGSVARVET</div><strong>29 veckor. En riktning.</strong><p>2 nov 2026 – 22 maj 2027</p><div className="mini-track"><span style={{width:`${Math.max(0,current+1)/allWeeks.length*100}%`}}/></div><span className="muted">{current<0?(today<program.startDate?'Programmet börjar 2 november':'Programmet är avslutat'):`Programvecka ${current+1} av ${allWeeks.length}`}</span></div><button className="install" onClick={()=>{if(install)install.prompt();else setNotice('Installera på iPhone: öppna i Safari, tryck på Dela och välj Lägg till på hemskärmen. I andra webbläsare: välj Installera app i menyn.')}}><Download size={16}/> Installera appen</button></aside>
<main><DeviceStatus/><header><span className="breadcrumb">Min träning <span>/</span> {view==='plan'?'Veckoplan':view==='today'?'Idag':view==='log'?'Träningslogg':'Statistik'}</span><span className="local"><span/> Sparas på din enhet</span></header>{error&&<div role="alert" className="message error">{error}<button onClick={()=>setError('')} aria-label="Stäng felmeddelande"><X size={16}/></button></div>}{notice&&<div role="status" className="message">{notice}<button onClick={()=>setNotice('')} aria-label="Stäng meddelande"><X size={16}/></button></div>}
<div className={'heading heading-'+view}><div><div className="eyebrow">TRÄNINGSPLAN · NOVEMBER — MAJ</div><h1>{view==='plan'?'Veckoplan':view==='today'?'Ditt pass idag.':view==='log'?'Träningslogg':'Se din utveckling.'}</h1>{(view==='today'||view==='stats')&&<p>{view==='today'?'Ett pass, ett steg framåt.':'En överblick av din genomförda träning.'}</p>}</div> {view!=='plan'&&view!=='log'&&<div className="program-badge"><Flag size={17}/><span>MOT GÖTEBORGSVARVET 2027</span></div>}</div>
{ready&&backupState.due&&view!=='log'&&view!=='plan'&&<section className="backup-reminder"><div><strong>Dags att säkerhetskopiera</strong><p>{backup?'Det finns ändringar som inte ingår i din senaste export.':'Din träning sparas bara på den här enheten.'}</p></div><button onClick={()=>{setShowBackup(true);setView('log')}}>Till säkerhetskopia</button></section>}
{view==='plan'&&<>
<div className="weekbar"><div><h2>Programvecka {week+1} · {w.phase==='halvmaraton'?'Halvmaraton':w.phase==='skidsemester'?'Skidsemester':w.phase?'Övergång':'Vinterbas'} <span>{dateLabel(weekStart(w))} – {dateLabel(weekEnd(w))}</span></h2>{current<0&&<p className="muted">Programperiod 2 nov 2026 – 22 maj 2027</p>}</div><div className="weekcontrols"><button aria-label="Föregående vecka" disabled={week===0} onClick={()=>setWeek(week-1)}><ArrowLeft size={18}/></button><select aria-label="Välj vecka" value={week} onChange={e=>setWeek(+e.target.value)}>{allWeeks.map((_,i)=><option value={i} key={i}>V{i+1} · {i<12?'Vinterbas':i<17?'Övergång':'Halvmaraton'}</option>)}</select><button aria-label="Nästa vecka" disabled={week===allWeeks.length-1} onClick={()=>setWeek(week+1)}><ArrowRight size={18}/></button></div></div>
<section className="phase-progress" aria-label="Programprogression">
 <div><strong>Fas {phase.phaseIndex} av 3 · {phase.name}</strong><span>Fasvecka {phase.phaseWeek} av {phase.phaseTotal} · Programvecka {phase.programWeek} av {phase.total}</span></div>
 <progress value={phase.programWeek} max={phase.total} aria-label="Avklarad del av träningsprogrammets kalender"/>
</section>
<dl className="week-totals" aria-label="Veckoöversikt">
 <div><dt>Planerad löpdistans</dt><dd>{plannedRunningKm.toLocaleString('sv-SE')} km</dd></div>
 <div><dt>Genomförd löpdistans</dt><dd>{totals.runningKm.toLocaleString('sv-SE')} km</dd></div>
 <div><dt>Registrerad träningstid</dt><dd>{totals.totalMinutes.toLocaleString('sv-SE')} min</dd><small>Löpning och spinning</small></div>
 <div className="week-balance"><dt>Planerad styrka och vila</dt><dd>{weekBalance.strength} styrkepass · {weekBalance.rest} vilodagar</dd><small>Planerat, inte registrerad träningstid</small></div>
</dl>
<details className="context-help"><summary>Så läser du planen · RPE, vila och spinning</summary>
<p>RPE är upplevd ansträngning på en skala 1–10. RPE 2–3 betyder mycket lugnt, RPE 6–7 kontrollerat ansträngande.</p>
<p>Spinning kan ersätta ett löppass. Då räknas tiden, men ingen löpdistans. Styrka och vila är planerade aktiviteter; styrkan följs separat i Garmin.</p></details>
<div className="sessions">{weekSessions.map(s=><SessionCard key={s.id} s={s} log={getLog(s)} open={open} move={move} ready={ready} today={today} onDistanceChange={changeFridayDistance}/>)}</div>{!weekSessions.length&&<p className="empty">Inga pass planerade den här veckan.</p>}{outside.length>0&&<details className="outside-plan"><summary>Pass utanför programperioden ({outside.length})</summary><div className="sessions">{outside.map(s=><SessionCard key={s.id} s={s} log={getLog(s)} open={open} move={move} ready={ready} today={today} onDistanceChange={changeFridayDistance}/>)}</div></details>}<div className="footnote"><Bike size={18}/><p>Vädret bestämmer inte. <span>Alla löppass har ett spinningalternativ.</span></p><span className="legend" aria-label="Aktiviteter i veckoplanen"><span><Footprints size={16}/> Löpning</span><span><Dumbbell size={16}/> Planerad styrka</span><span><Moon size={16}/> Vila</span></span></div>
<details className="race-goals">
 <summary>Mot Göteborgsvarvet · {daysUntilRace} dagar kvar</summary>
 <p>22 maj 2027 · 21,0975 km · mål under 2 timmar</p>
 <div className="race-goal-list">{future.milestones.map(m=><div className="race-goal" key={m.id}><strong>{m.name}</strong><span>{m.date??'Datum väljs separat'} · {m.distanceKm.toLocaleString('sv-SE')} km · Planerat</span><small>{m.description}</small></div>)}</div>
</details>
{ready&&backupState.due&&<section className="backup-reminder"><strong>Dags att säkerhetskopiera</strong><button onClick={()=>{setShowBackup(true);setView('log')}}>Till säkerhetskopia</button></section>}
</>}
{view==='today'&&<section className="today-view">
 {current>=0&&<div className="phase-current"><span>{phaseProgress(current,allWeeks.length).name}</span> · Programvecka {current+1} av {allWeeks.length} <button type="button" onClick={()=>navigate('plan',current)}>Visa veckan</button></div>}
 {daySessions.length?daySessions.map(s=><SessionCard key={s.id} prominent s={s} log={getLog(s)} open={open} move={move} ready={ready} today={today} onDistanceChange={changeFridayDistance}/>):<div className="empty"><CalendarDays size={40}/><h2>Inga pass planerade idag.</h2><p>Du kan återhämta dig idag. Nästa planerade aktivitet visas nedan.</p></div>}
 {nextSession?<section className="next-session" aria-label="Nästa träningspass">
  <span className="smallcaps">NÄSTA TRÄNINGSPASS</span>
  <div className="next-session-main"><div><span className="next-category">{sessionCategoryLabels[sessionCategory(nextSession)]} · Planerat</span><strong>{nextSession.title}</strong><p>{new Date(nextSession.date+'T12:00:00').toLocaleDateString('sv-SE',{weekday:'long',day:'numeric',month:'long'})} · {nextSession.plannedDistanceKm?nextSession.plannedDistanceKm.toLocaleString('sv-SE')+' km planerad löpdistans':nextSession.type==='runningStrength'||nextSession.type==='stronglifts'?'Styrka':'Planerat pass'}</p></div>
  <button onClick={()=>{const index=allWeeks.findIndex(w=>nextSession.date>=weekStart(w)&&nextSession.date<=weekEnd(w));navigate('plan',index>=0?index:week)}} aria-label={'Visa '+nextSession.title+' i veckoplanen'}>Visa i veckoplanen <ArrowRight size={17}/></button></div>
 </section>:<p className="next-session-end">Inga fler träningspass schemalagda i programmet.</p>}
 </section>}
{view==='stats'&&<><div className="stat-grid">{[[km.toLocaleString('sv-SE')+' km','Genomförd löpdistans'],[Math.round(minutes)+' min','Registrerad träningstid (löpning och spinning)'],[endurance.length+' pass','Genomförda konditionspass']].map(([v,l])=><div className="stat" key={l}><span>{l}</span><strong>{v}</strong></div>)}</div><p className="stat-scope">Statistiken visar registrerad löpning och spinning. Planerad styrka och vila följs i veckoplanen, inte som genomförd konditionsträning.</p>
<details className="context-help"><summary>Hur räknas löpkilometer och träningstid?</summary><p>Löpdistans räknas från genomförda löppass. Spinning ger alltid 0 km löpning, men minuterna ingår i registrerad träningstid. Planerade styrkepass och vilodagar räknas inte som registrerade aktiviteter.</p></details><section className="chart"><h2>Löpning per programvecka <span>Genomförd löpdistans · km</span></h2>
  <div className="chart-context"><span>{current>=0?'Aktuell programvecka: '+(current+1)+' · '+dateLabel(weekStart(allWeeks[current]))+'–'+dateLabel(weekEnd(allWeeks[current])):today<program.startDate?'Programmet har inte startat':'Programperioden är avslutad'}</span>{current>=0&&<button type="button" onClick={jumpToCurrentWeek}>Visa aktuell vecka</button>}</div>
  <div className="bars" ref={chartRef} onScroll={updateChartPosition} aria-label="Faktisk löpdistans per programvecka, svep sidledes för fler veckor" tabIndex={0}>{weeklyDistance.map(p=>{const status=programWeekStatus(p.start,p.end,today);const isCurrent=status==='current';const upcoming=status==='upcoming';const n=p.km;return <div className={'barcol'+(isCurrent?' current-week':'')+(upcoming?' upcoming-week':'')} data-week={p.week} key={p.week} aria-current={isCurrent?'date':undefined}>
    <span className="bar-value" title={upcoming?'Programvecka '+p.week+' är inte påbörjad':n.toLocaleString('sv-SE',{maximumFractionDigits:2})+' km'} aria-label={upcoming?'Programvecka '+p.week+': inte påbörjad':'Programvecka '+p.week+': '+n.toLocaleString('sv-SE',{minimumFractionDigits:1,maximumFractionDigits:1})+' kilometer'}>{upcoming?'–':n===0?'0':n.toLocaleString('sv-SE',{minimumFractionDigits:1,maximumFractionDigits:1})+'k'}</span>
    <div className="barspace"><div style={{height:(n/maxWeeklyKm*100)+'%'}}/></div><small>V{p.week}</small>{isCurrent&&<small className="current-week-label">Nu</small>}
  </div>})}</div>
  <p className="chart-scroll-tip" aria-live="polite">{displayedWeekRange(chartFirstWeek,allWeeks.length)} · Svep åt sidan för fler veckor</p>
  <p className="muted chart-legend">– = ännu inte påbörjad vecka. 0 = inga registrerade löpkilometer. Spinning räknas som 0 km löpning.</p>
 </section><p className="muted">Veckorna följer faktiskt träningsdatum. {logs.filter(e=>performedDate(e,all)<program.startDate||performedDate(e,all)>future.endDate).length} pass utanför programperioden ingår i totalsummorna ovan.</p><section className="chart"><h2>Registrerad träningstid per vecka</h2><p className="muted">Registrerad tid för löpning och spinning. Senaste sex programveckorna visas först.</p>
<div className="table-scroll" tabIndex={0} role="region" aria-label="Veckovis registrerad träningshistorik"><table><thead><tr><th scope="col">Programvecka</th><th scope="col">Löpning</th><th scope="col">Spinning</th><th scope="col">Totalt</th></tr></thead><tbody>{displayedWeekIndices.map(i=>{const p=allWeeks[i];const t=summarizeWeek(logs.filter(e=>entriesBetween([e],all,weekStart(p),weekEnd(p)).length>0));return <tr key={p.week}><th scope="row">V{p.week} · {phaseProgress(i,allWeeks.length).name}</th><td>{t.runningMinutes.toLocaleString('sv-SE')} min</td><td>{t.spinningMinutes.toLocaleString('sv-SE')} min</td><td>{t.totalMinutes.toLocaleString('sv-SE')} min</td></tr>})}</tbody></table></div>
<button type="button" className="secondary-button history-toggle" aria-expanded={showAllWeeks} onClick={()=>setShowAllWeeks(old=>!old)}>{showAllWeeks?'Visa senaste sex programveckorna':'Visa alla '+allWeeks.length+' programveckor'}</button>
</section><PassAnalysisPanel sessions={planned} entries={logs}/><CloudAnalysisPanel/></>}
{view==='log'&&<>
 <section className="log-history" aria-labelledby="history-title">
  <h2 id="history-title">Senaste registrerade pass</h2>
  <p className="muted">{visibleLogs.length} registrerade konditionspass</p>
  {visibleLogs.length?<div className="log-list">{visibleLogs.slice(0,5).map(logRow)}</div>:
<div className="empty"><Footprints size={38}/><h2>Här börjar din träningshistorik.</h2><p>Registrera ett löppass eller ett spinningpass.</p><button className="primary" onClick={()=>setView('plan')}>Till veckoplanen <ArrowRight size={17}/></button></div>}
  {visibleLogs.length>5&&<details className="secondary-section">
   <summary>Äldre pass ({visibleLogs.length-5})</summary>
   <div className="log-list">{visibleLogs.slice(5).map(logRow)}</div>
  </details>}
 </section>
 {ready&&backupState.due&&<div role="status" className="log-backup-warning">
  <strong>Dags att säkerhetskopiera</strong>
  <p>{backup?'Det finns ändringar som inte ingår i din senaste export.':'Din träning sparas bara på den här enheten.'}</p>
 </div>}
 <details className="secondary-section" ref={backupRef}>
  <summary>Säkerhetskopia, export och import</summary>
<p className="context-intro">Träningsloggen lagras på den här enheten. En exporterad JSON-fil gör det möjligt att återställa eller flytta dina pass. Kontrollera själv att filen sparats.</p>
  <section className="backup-card"><h2>Säkerhetskopia på telefonen</h2><p>{backup?'Senast exporterad '+new Date(backup).toLocaleString('sv-SE'):'Ingen säkerhetskopia exporterad på den här enheten.'}</p><p className={backupState.changed?'backup-changed':'muted'}>{backupState.changed?'Det finns pass eller planeringsändringar som inte ingår i en kontrollerad export.':backupCopy?'Inga ändringar sedan senaste exporten.':'Spara en kopia av träningsloggen och dina flyttade pass.'}</p><button className="primary wide" disabled={!ready} onClick={()=>exportLog(true)}><Download/> Spara säkerhetskopia</button><p>Välj Spara i Filer när telefonens delningsmeny visas och kontrollera att JSON-filen finns där. Exportdatum visar när filen skapades; appen kan inte kontrollera att du behållit den. En påminnelse visas efter en vecka om något har ändrats. Garmin-anslutningskoden ingår inte i kopian.</p></section><div className="log-tools"><div><button disabled={!ready} onClick={()=>exportLog()}><Download size={16}/> Exportera</button><label className="filebtn"><Upload size={16}/> Importera<input disabled={!ready} type="file" accept="application/json,.json" onChange={e=>{importLog(e.target.files?.[0]);e.target.value=''}}/></label></div></div><section className="migration"><h2>Flytta din träningslogg</h2><p>Öppna den gamla Vinterpuls-adressen i webbläsaren där du har loggat dina pass. Välj Träningslogg → Exportera. Välj sedan Importera här och öppna JSON-filen. Kontrollera antal pass, löpkilometer och träningstid. Spara exportfilen som säkerhetskopia.</p><p>Upprepa på andra enheter om de har egna loggar. Import uppdaterar pass med samma id; exportera här före import om du redan har nya registreringar. Den gamla appens data finns kvar.</p></section>
 </details>
 <details className="secondary-section">
  <summary>Garmin – hämta och matcha aktiviteter</summary>
  <GarminPanel schedule={schedule} entries={logs} onImport={importGarmin} ready={ready}/>
 </details>
</>}
{view==='today'&&<GarminPanel schedule={schedule} entries={logs} onImport={importGarmin} ready={ready}/>}
<footer><button className="mobile-install" onClick={()=>{if(install)install.prompt();else setNotice('På iPhone: öppna i Safari, välj Dela och Lägg till på hemskärmen. I andra webbläsare: välj Installera app i menyn.')}}><Download size={14}/> Installera</button><span>vinterpuls<span className="dot">.</span></span><span>Din plan. Ditt tempo.</span></footer></main>
{pendingEntry&&<div className="modal-backdrop"><dialog ref={duplicateDialogRef} aria-modal="true" aria-labelledby="duplicate-title" onCancel={e=>{e.preventDefault();setPendingEntry(null)}}><h2 id="duplicate-title">Passet kan redan vara registrerat</h2><p>Du har en annan registrering samma dag, med samma aktivitet och liknande tid{pendingEntry.activityType==='running'?' och distans':''}.</p><ul>{possibleDuplicates({date:pendingEntry.performedDate??today,...pendingEntry},logs,all,pendingEntry.sessionId).map(e=><li key={e.sessionId}>{all.find(s=>s.id===e.sessionId)?.title} · {e.durationMinutes} min{e.activityType==='running'?` · ${e.distanceKm} km`:''}</li>)}</ul><p>Befintliga registreringar behålls. Spara bara om det är ett separat pass.</p><button className="primary wide" onClick={()=>setPendingEntry(null)}>Tillbaka och kontrollera</button><button className="remove" onClick={()=>void save(pendingEntry,true)}>Det är ett annat pass – spara ändå</button></dialog></div>}
{moving&&<div className="modal-backdrop" onClick={e=>{if(e.target===e.currentTarget)setMoving(null)}}><dialog ref={moveDialogRef} aria-modal="true" aria-labelledby="move-title" onCancel={e=>{e.preventDefault();setMoving(null)}}><button className="close" aria-label="Stäng datumval" onClick={()=>setMoving(null)}><X/></button><h2 id="move-title">Flytta {moving.title}</h2><p>Ursprungligt datum: {dateLabel(all.find(s=>s.id===moving.id)!.date)}. Detta flyttar planeringen och påverkar inte sparade träningsloggar.</p><form onInvalid={()=>setMoveError('Välj ett giltigt datum innan du sparar.')} onSubmit={e=>{e.preventDefault();void saveMove(moveDate)}}><label>Nytt planerat datum<input aria-label="Nytt planerat datum" type="date" required value={moveDate} onChange={e=>setMoveDate(e.target.value)}/></label>{moveError&&<p className="inline-error" role="alert">{moveError}</p>}<button className="primary wide" disabled={!ready||!validDate(moveDate)}>Spara nytt datum</button></form><button className="remove" onClick={()=>saveMove(all.find(s=>s.id===moving.id)!.date)}>Återställ ursprungligt datum</button></dialog></div>}
{selected&&<div style={pendingEntry?{display:"none"}:undefined} className="modal-backdrop" onClick={e=>{if(e.target===e.currentTarget)setSelected(null)}}><dialog ref={passDialogRef} aria-modal="true" aria-labelledby="modal-title"
 onCancel={e=>{e.preventDefault();setSelected(null)}}><button className="close" aria-label="Stäng pass" onClick={()=>setSelected(null)}><X/></button><div className="eyebrow">Programvecka {Number(selected.id.slice(1,3))} · {dateLabel(selected.date)} · {days[(new Date(selected.date+'T12:00:00').getDay()+6)%7]}</div><h2 id="modal-title">{selected.title}</h2><SessionInstructions session={selected}/>
<details className="secondary-section registration" key={selected.id} open={!!getLog(selected)}>
<summary>{getLog(selected)?'Redigera registrering':'Registrera genomfört pass'}</summary>
{selected.distanceOptionsKm&&<label className="friday-distance-control">Planerad löpdistans på fredag <select value={selected.plannedDistanceKm} disabled={!ready} onChange={e=>void changeFridayDistance(selected,Number(e.target.value))}>{selected.distanceOptionsKm.map(k=><option key={k} value={k}>{k} km</option>)}</select></label>}<label className="performed-field">Träningsdatum<input type="date" aria-label="Träningsdatum" required max={today} value={performed} onChange={e=>setPerformed(e.target.value)}/></label><p className="muted">Planerat {dateLabel(selected.date)}. Summeringen följer träningsdatumet.</p>{selected.loggingMode==='full'?<><div className="switch"><button aria-pressed={activity==='running'} className={activity==='running'?'chosen':''} onClick={()=>setActivity('running')}><Footprints size={17}/> Löpning</button><button aria-pressed={activity==='spinning'} className={activity==='spinning'?'chosen':''} onClick={()=>setActivity('spinning')}><Bike size={17}/> Spinning i stället</button></div>{activity==='spinning'&&<p className="spin-note">Spinning ersätter löppasset i träningsloggen och räknas som 0 km löpning.</p>}<form ref={formRef} onInput={()=>setFormError('')} onInvalid={e=>{
 const details=(e.target as HTMLElement).closest('details.extra-fields');
 if(details instanceof HTMLDetailsElement)details.open=true;
 setFormError((e.target as HTMLInputElement).name==='distance'?'Ange din faktiskt genomförda löpdistans.':'Fyll i giltig träningstid och eventuella övriga fält.');
 }} key={selected.id+activity} onSubmit={e=>{e.preventDefault();if(!validDate(performed)||performed>today){setFormError('Välj ett giltigt träningsdatum som inte ligger i framtiden.');return}setFormError('');const f=new FormData(e.currentTarget);void save({sessionId:selected.id,programId,completed:true,performedDate:performed,...(getLog(selected)?.garminActivityId?{garminActivityId:getLog(selected)!.garminActivityId}:{}),activityType:activity,...(activity==='running'?{distanceKm:Number(f.get('distance'))}:{}),durationMinutes:Number(f.get('duration')),...(f.get('heart')?{averageHeartRate:Number(f.get('heart'))}:{}),...(f.get('effort')?{perceivedExertion:Number(f.get('effort'))}:{}),notes:String(f.get('notes')||'')})}}><div className="formgrid">{activity==='running'&&<label>Genomförd löpdistans (km)<input name="distance" type="number" inputMode="decimal" step="0.01" min="0.01" max="1000" required defaultValue={getLog(selected)?.activityType==='running'?getLog(selected)?.distanceKm:undefined} placeholder={`Planerat ca ${selected.plannedDistanceKm}`}/></label>}<label>Registrerad träningstid (min)<input name="duration" type="number" inputMode="decimal" step="0.1" min="0.1" max="10000" required defaultValue={getLog(selected)?.activityType===activity?getLog(selected)?.durationMinutes:undefined} placeholder="Genomförd tid"/></label></div><details className="extra-fields"><summary>Fler uppgifter och TCX-import</summary><div className="formgrid"><label>Snittpuls <span>valfritt</span><input name="heart" type="number" inputMode="numeric" min="1" max="250" defaultValue={getLog(selected)?.averageHeartRate}/></label><label>Ansträngning 1–10 <span>valfritt</span><input name="effort" type="number" inputMode="decimal" step="0.5" min="1" max="10" defaultValue={getLog(selected)?.perceivedExertion}/></label></div>
{getLog(selected)?.garminActivityId&&getLog(selected)?.perceivedExertion===undefined&&
 <div className="rpe-restore"><button type="button" disabled={editRpeBusy} onClick={()=>void retrieveSavedRpe(selected)}>{editRpeBusy?'Hämtar RPE…':'Hämta RPE från Garmin'}</button>
 <p role="status" className="muted">{editRpeMessage}</p></div>}<label>Anteckning <span>valfritt</span><textarea name="notes" maxLength={4000} rows={2} defaultValue={getLog(selected)?.notes}/></label>{activity==='running'&&<TcxImport date={selected.date} onApply={summary=>{const form=formRef.current;if(!form)return;for(const [name,value]of Object.entries({distance:summary.distanceKm,duration:summary.durationMinutes,heart:summary.averageHeartRate??''})){const field=form.elements.namedItem(name);if(field instanceof HTMLInputElement)field.value=String(value)}}}/>}</details>{formError&&<p className="inline-error" role="alert">{formError}</p>}{(!performed||performed>today)&&<p className="inline-hint">Träningsdatumet måste vara idag eller tidigare.</p>}<button className="primary wide" disabled={!ready||!performed||performed>today}><Check size={18}/> Spara genomfört pass</button></form></>:<button className="primary wide" disabled={!ready||!performed||performed>today} onClick={()=>save({sessionId:selected.id,programId,completed:true,performedDate:performed,activityType:'runningStrength'})}><Check size={18}/> Markera som genomfört</button>}{getLog(selected)&&<button className="remove" onClick={()=>remove(selected)}>Ta bort registreringen</button>}</details></dialog></div>}
</div>}
function SessionInstructions({session}:{session:Session}){
 const hill=session.hillIntervals;
 const segments=session.segments?.map(segment=>segment.kind==='easy'&&session.distanceOptionsKm
  ?{...segment,distanceKm:session.plannedDistanceKm}:segment);
 const structured=segments&&segments.length>1?segments:null;
 const spin=session.spinningAlternative;
 const guidanceStart=session.instructions.indexOf(' Spring kontrollerat med jämn ansträngning.');
 const overview=guidanceStart>=0?session.instructions.slice(0,guidanceStart):session.instructions;
 return <>
  {session.plannedDistanceKm!==undefined&&<p className="pass-dose">Planerad löpdistans: {session.distanceIsEstimate?'ca ':''}{session.plannedDistanceKm.toLocaleString('sv-SE')} km</p>}
  {hill?<div className="pass-overview">
   <p><strong>{hill.repetitions} × {hill.workSeconds} sek · RPE {hill.rpe}/10</strong></p>
   <p>Måltempo {hill.targetPace} min/km · Lutning {hill.inclineRange} %</p>
   <p>{hill.warmup} · {hill.recoverySeconds} sek aktiv vila mellan intervallerna · {hill.cooldown}</p>
   <p>Styr efter upplevd ansträngning. Puls är ett sekundärt riktvärde.</p>
  </div>:<p className="instructions">{overview}</p>}
  {(hill||structured||guidanceStart>=0)&&<details className="secondary-section">
   <summary>Fulla instruktioner och segment</summary>
   {hill&&<><p className="instructions">{session.instructions}</p><HillDetails hill={hill}/></>}
   {structured&&<SegmentDetails segments={structured}/>}
   {!hill&&guidanceStart>=0&&<p className="instructions">{session.instructions.slice(guidanceStart).trim()}</p>}
  </details>}
  {!hill&&!structured&&segments?.length===1&&<SegmentDetails segments={segments}/>}
  {spin&&<details className="secondary-section">
   <summary>Spinning som alternativ · {spin.durationMinutes} min</summary>
   <p>Spinning ersätter löppasset och räknas som 0 km löpning.</p>
   <p className="instructions">{spin.instructions}</p>
  </details>}
 </>;
}
function SessionCard({s,log,open,move,ready,today,onDistanceChange,prominent=false}:{move:(s:Session)=>void;ready:boolean;prominent?:boolean;s:Session;log?:Entry;open:(s:Session)=>void;today:string;onDistanceChange:(s:Session,km:number)=>void}){return <article data-session-category={sessionCategory(s,log?.activityType)} className={`session ${s.type} ${log?'completed':''} ${prominent?'prominent':''}`}><div className="day"><strong>{new Date(s.date+'T12:00:00').toLocaleDateString('sv-SE',{weekday:'short'})}</strong><span>{dateLabel(s.date)}</span>{today===s.date&&<small>IDAG</small>}</div><span className="session-icon" aria-hidden="true"><Icon type={log?.activityType||s.type} category={sessionCategory(s,log?.activityType)}/></span><div className="session-body"><div className="session-tags"><span className="category-label">{sessionCategoryLabels[sessionCategory(s,log?.activityType)]}</span><small>· {s.timeOfDay==='lunch'?'Lunch':s.timeOfDay==='afterWork'?'Efter jobbet':s.type==='rest'?'Hela dagen':'Valfri tid'}</small></div><h3>{log?.activityType==='spinning'?'Spinning':s.title}{log&&<span className="done-badge"><Check size={12}/> Genomfört</span>}</h3>{s.hillIntervals?<p className="hill-preview">Vecka {s.hillIntervals.week} · <strong>Måltempo {s.hillIntervals.targetPace} min/km</strong> · RPE {s.hillIntervals.rpe}/10</p>:<p>{s.type==='stronglifts'?(s.title==='Styrka'?'':'Registreras i Garmin'):s.type==='runningStrength'?(s.title==='Benstyrka'?'':'Löpspecifik benstyrka · följs i Garmin'):s.type==='rest'?'Ladda om inför en ny vecka.':s.id.endsWith('-d1')?'Uppvärmning och nedjogg ingår':s.distanceOptionsKm?'RPE 2–3 · Mycket lugnt':s.id.endsWith('-d5-recovery')?'Ca 4 km · RPE 2–3':'Lugnt samtalstempo'}</p>}</div><div className="session-end">
 {s.type==='running'&&<div className="session-dose">
  <strong>{s.plannedDistanceKm?.toLocaleString('sv-SE')} km</strong><small>Planerad löpdistans</small>
  {log?.activityType==='running'&&<small>Genomförd löpdistans: {log.distanceKm?.toLocaleString('sv-SE')} km</small>}
  {log?.activityType==='spinning'&&<small>Spinning ersatte löpningen · 0 km löpning · {log.durationMinutes} min</small>}
 </div>}
 {(s.loggingMode==='none'||s.type==='runningStrength')
  ?<span className="info-label">{s.type==='rest'?'Planerad vila':s.type==='runningStrength'||s.type==='stronglifts'?'Planerad styrka · följs i Garmin':'Endast planering'}</span>
  :<button className="primary session-open" onClick={()=>open(s)} aria-label={`${log?'Redigera':prominent?'Registrera':'Öppna'} ${s.title}`}>{log?'Redigera pass':prominent?'Registrera pass':'Öppna pass'}</button>}
</div>
<div className="session-planning">
 <button className="move-date" disabled={!ready} onClick={()=>move(s)} aria-label={`Flytta datum för ${s.title}`}>Flytta datum</button>
 {s.distanceOptionsKm&&<label className="friday-distance-inline">Fredagsdistans
  <select aria-label={`Välj fredagsdistans vecka ${Number(s.id.slice(1,3))}`} value={s.plannedDistanceKm} disabled={!ready} onChange={e=>void onDistanceChange(s,Number(e.target.value))}>
   {s.distanceOptionsKm.map(k=><option key={k} value={k}>{k} km</option>)}
  </select>
 </label>}
</div></article>}
createRoot(document.getElementById('root')!).render(<App/>);
