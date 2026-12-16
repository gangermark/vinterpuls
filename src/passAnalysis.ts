import {sessionCategory} from './designSystem';
import {suggestSessions} from './trainingAssist';
import type {Entry} from './store';

export const passCategories={
 intervals:'Intervaller', threshold:'Tröskel', halfMarathon:'Halvmaratonspecifikt',
 long:'Långpass', easy:'Lugn distans', recovery:'Återhämtning',
 race:'Kontrolltest/tävling', unknown:'Okategoriserat',
} as const;
export type PassCategory=keyof typeof passCategories;
type Plan={
 id:string; date:string; type:string; title:string; instructions:string; loggingMode:string;
 plannedDistanceKm?:number; dayOfWeek?:number; distanceOptionsKm?:number[]; archived?:boolean;
 hillIntervals?:{repetitions:number;workSeconds:number;recoverySeconds:number};
 segments?:Array<{kind:string;label:string;rpe?:string;recovery?:string;pace?:string}>;
};
export type ArchiveRun={
 id:string; date:string; name:string; activityType:'running'; distanceKm:number; durationMinutes:number;
 averageHeartRate?:number; perceivedExertion?:number;
};
type Profile={category:PassCategory; structure:string; interval:boolean; mixed:boolean};
export type AnalysedRun={run:ArchiveRun; plan?:Plan; profile:Profile; confidence:'explicit'|'suggested'|'uncertain'; reason:string};

export function archiveRuns(input:unknown):ArchiveRun[]{
 if(!Array.isArray(input))throw Error('Garmin-historiken saknas');
 return input.flatMap((row):ArchiveRun[]=>{
  if(row?.activityType!=='running'||typeof row.id!=='string'||!/^[1-9]\d{0,24}$/.test(row.id)||
     typeof row.name!=='string'||typeof row.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(row.date)||
     !Number.isFinite(Date.parse(row.date+'T12:00:00Z'))||
     !Number.isFinite(row.distanceKm)||row.distanceKm<=0||!Number.isFinite(row.durationMinutes)||row.durationMinutes<=0)return [];
  return [{id:row.id,date:row.date,name:row.name,activityType:'running',distanceKm:row.distanceKm,
   durationMinutes:row.durationMinutes,
   averageHeartRate:Number.isFinite(row.averageHeartRate)&&row.averageHeartRate>0&&row.averageHeartRate<=250?row.averageHeartRate:undefined,
   perceivedExertion:Number.isFinite(row.perceivedExertion)&&row.perceivedExertion>=1&&row.perceivedExertion<=10?row.perceivedExertion:undefined}];
 });
}

function repetitions(text:string){
 const match=text.match(/(\d+)\s*[×x]\s*(\d+(?:[,.]\d+)?)\s*(sek|s\b|min|km|m\b)/i);
 if(!match)return '';
 const [,count,amount,unit]=match;
 const value=Number(amount.replace(',','.'));
 return unit==='km'||unit==='m'
  ? count+'×'+(unit==='km'?value*1000:value)+'m'
  : count+'×'+(unit.startsWith('min')?value*60:value)+'s';
}

export function classifyPlan(plan:Plan):Profile{
 const title=plan.title.toLowerCase();
 const instructions=plan.instructions.toLowerCase();
 const baseline=sessionCategory(plan);
 const segments=plan.segments??[];
 const work=segments.filter(s=>['work','hm'].includes(s.kind));
 const workText=work.map(s=>s.label).join(' ');
 const mixed=segments.some(s=>!['easy','warmup','cooldown','recovery'].includes(s.kind))||
  /progressiv|fartökning|stegring|snabb avslutning|fartinslag/.test(title+' '+instructions);
 const profile=(category:PassCategory,structure:string,interval=false):Profile=>({category,structure,interval,mixed});
 if(/kontrolltest|tävling|kungsbackaloppet|göteborgsvarvet/.test(title))return profile('race',title);
 if(baseline==='long'&&!work.some(s=>s.kind==='work'))return profile('long',mixed?(segments.some(s=>s.kind==='hm')?'fartinslag i halvmaratonfart':segments.some(s=>s.kind==='steady')?'stadig fartökning':segments.some(s=>s.kind==='strides')?'stegringar':''): 'lugnt');
 if(plan.hillIntervals){
  const h=plan.hillIntervals;
  return profile('intervals',`backe ${h.repetitions}×${h.workSeconds}s/vila ${h.recoverySeconds}s`,true);
 }
 const recipe=repetitions(workText)||repetitions(title)||repetitions(instructions);
 const variable=/\d+\s*[×x]\s*\d+\s*[–-]\s*\d+/.test(title);
 const quality=work.length>0||baseline==='quality'&&!/lugn distans/.test(title);
 if(quality){
  const category=work.some(s=>s.kind==='hm')||/halvmaratonfart|hm-fart/.test(title)?'halfMarathon'
   :/tröskel/.test(title+' '+workText)?'threshold':'intervals';
  const rest=segments.filter(s=>s.kind==='recovery').map(s=>s.label).join(' ').match(/(\d+)\s*(min|sek)/)
   ?? instructions.match(/(?:aktiv vila|vila):\s*(\d+)\s*(min|sek)/)
   ?? instructions.match(/(\d+)\s*(min|sek)\s*(?:joggvila|lugn jogg mellan)/);
  const restSeconds=rest?Number(rest[1])*(rest[2]==='min'?60:1):null;
  const structure=recipe&&!variable&&restSeconds!==null&&!/fartlek/.test(title)?recipe+'/vila '+restSeconds+'s':'';
  return profile(category,structure,true);
 }
 if(baseline==='recovery')return profile('recovery',mixed?'fartinslag':'mycket lugnt');
 return profile('easy',mixed?(segments.some(s=>s.kind==='hm')?'fartinslag i halvmaratonfart':segments.some(s=>s.kind==='steady')?'stadig fartökning':segments.some(s=>s.kind==='strides')?'stegringar':''): 'lugnt');
}

function uncertainProfile(run:ArchiveRun):Profile{
 const name=run.name.toLowerCase();
 // These are candidates, not verified planned long runs; do not compare until matched.
 const qualityOrRace=/intervall|tröskel|backe|tempo|fartlek|test|tävling|lopp|race|halvmaratonfart|hm-fart/.test(name);
 const category=/kontrolltest|tävling|göteborgsvarvet|kungsbackaloppet|race/.test(name)?'race'
  :/backintervall|intervall/.test(name)?'intervals':/tröskel/.test(name)?'threshold'
  :/halvmaratonfart|hm-fart/.test(name)?'halfMarathon':/långpass/.test(name)?'long'
  :/återhämtning/.test(name)?'recovery':/lugn distans/.test(name)?'easy'
  :run.distanceKm>=10&&!qualityOrRace?'long':'unknown';
 return {category,structure:'',interval:['intervals','threshold','halfMarathon'].includes(category),mixed:false};
}

export function matchRuns(runs:ArchiveRun[],sessions:Plan[],entries:Entry[]):AnalysedRun[]{
 const plans=sessions.filter(s=>s.type==='running'&&s.loggingMode==='full'&&!s.archived);
 const planById=new Map(plans.map(plan=>[plan.id,plan]));
 const seen=new Set<string>();
 const unique=runs.filter(run=>{if(seen.has(run.id))return false;seen.add(run.id);return true;});
 const linked=new Map<string,Entry[]>();
 for(const entry of entries){
  if(entry.garminActivityId)linked.set(entry.garminActivityId,[...(linked.get(entry.garminActivityId)??[]),entry]);
 }
 const claimed=new Set(entries.filter(e=>e.garminActivityId||e.activityType!=='running').map(e=>e.sessionId));
 const candidates=new Map<string,Plan[]>();
 const claimCounts=new Map<string,number>();
 const manual=entries.filter(e=>!e.garminActivityId&&e.activityType==='running');
 const manualSessions=new Set(manual.map(e=>e.sessionId));
 const compatibleManual=(run:ArchiveRun,plan:Plan)=>manual.some(e=>
  e.sessionId===plan.id&&(e.performedDate??plan.date)===run.date&&
  (e.distanceKm===undefined||Math.abs(e.distanceKm-run.distanceKm)<=Math.max(.5,e.distanceKm*.15))&&
  (e.durationMinutes===undefined||Math.abs(e.durationMinutes-run.durationMinutes)<=Math.max(4,e.durationMinutes*.15))
 );
 for(const run of unique){
  if(linked.has(run.id))continue;
  const options=suggestSessions(run,plans,[]).filter(({session,days})=>{
   const distance=session.plannedDistanceKm;
   return days<=1&&!claimed.has(session.id)&&(!manualSessions.has(session.id)||compatibleManual(run,session))&&
    typeof distance==='number'&&distance>0&&Math.abs(run.distanceKm-distance)/distance<=(days===0?.25:.15);
  });
  const closest=options.filter(option=>option.days===options[0]?.days).map(option=>option.session);
  candidates.set(run.id,closest);
  for(const plan of closest)claimCounts.set(plan.id,(claimCounts.get(plan.id)??0)+1);
 }
 return unique.map((run):AnalysedRun=>{
  const explicit=linked.get(run.id);
  if(explicit?.length===1&&explicit[0].activityType==='running'){
   const plan=planById.get(explicit[0].sessionId);
   if(plan&&entries.filter(e=>e.sessionId===plan.id&&e.garminActivityId).length===1)
    return {run,plan,profile:classifyPlan(plan),confidence:'explicit',reason:'Kopplat via Garmin-ID i träningsloggen.'};
  }
  const options=candidates.get(run.id)??[];
  if(!explicit&&options.length===1&&claimCounts.get(options[0].id)===1){
   const plan=options[0];
   return {run,plan,profile:classifyPlan(plan),confidence:'suggested',reason:'Planförslag utifrån datum och distans, inklusive flyttade pass.'};
  }
  const profile=uncertainProfile(run);
  const reason=explicit||options.length?'Planmatchningen är tvetydig.'
   :profile.category==='long'?'Möjligt långpass utifrån Garmin-distansen eller namnet. Inte verifierat mot träningsplanen.'
   :'Ingen tillräckligt säker planmatchning.';
  return {run,profile,confidence:'uncertain',reason};
 }).sort((a,b)=>b.run.date.localeCompare(a.run.date)||b.run.id.localeCompare(a.run.id));
}

export function comparable(a:AnalysedRun,b:AnalysedRun):boolean{
 if(a.run.id===b.run.id||a.run.date<=b.run.date||a.confidence==='uncertain'||b.confidence==='uncertain')return false;
 const x=a.profile,y=b.profile;
 if(x.category!==y.category||!x.structure||x.structure!==y.structure||x.category==='unknown')return false;
 if(x.interval)return true;
 return Math.abs(a.run.distanceKm-b.run.distanceKm)/b.run.distanceKm<=(x.category==='race'?.05:.15);
}

export const secondsPerKm=(run:ArchiveRun)=>Math.round(run.durationMinutes*60/run.distanceKm);
export function compareRuns(current:AnalysedRun,previous:AnalysedRun){
 if(!comparable(current,previous))return null;
 const a=current.run,b=previous.run;
 const delta=(x?:number,y?:number)=>x===undefined||y===undefined?null:Number((x-y).toFixed(1));
 return {
  pace:delta(secondsPerKm(a),secondsPerKm(b)),
  heart:delta(a.averageHeartRate,b.averageHeartRate),
  rpe:delta(a.perceivedExertion,b.perceivedExertion),
 };
}
