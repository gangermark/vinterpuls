export type View='today'|'plan'|'log'|'stats';
const views:View[]=['today','plan','log','stats'];
export function routeFor(view:View,weekIndex:number):string{
 return view==='plan'?`#plan/${weekIndex+1}`:`#${view}`;
}
/** Fragmentnavigering behåller GitHub Pages/PWA-vägen intakt. */
export function parseRoute(hash:string,totalWeeks:number):{view:View;weekIndex?:number}|null{
 const match=/^#(today|plan|log|stats)(?:\/(\d{1,2}))?$/.exec(hash);
 if(!match)return null;
 const view=match[1] as View;
 if(!views.includes(view)||match[2]&&view!=='plan')return null;
 const n=match[2]?Number(match[2]):null;
 if(n!==null&&(!Number.isInteger(n)||n<1||n>totalWeeks))return null;
 return {view,...(n!==null?{weekIndex:n-1}:{})};
}
/** Visa max sex relevanta programveckor, avsluta vid aktuell/nyss avslutad vecka. */
export function recentWeekIndices(total:number,focus:number,count=6):number[]{
 if(total<=0||count<=0)return [];
 const end=Math.min(total-1,Math.max(0,focus));
 return Array.from({length:Math.min(count,end+1)},(_,i)=>end-Math.min(count,end+1)+i+1);
}
export function phaseLabel(index:number):string{
 return index<12?'Vinterbas':index<17?'Övergång':index<29?'Halvmaraton':'Programmet avslutat';
}
export function phaseProgress(index:number,total=29):{name:string;phaseIndex:number;phaseWeek:number;phaseTotal:number;programWeek:number;total:number}{
 const safe=Math.min(Math.max(0,index),Math.max(0,total-1));
 const phaseIndex=safe<12?1:safe<17?2:3;
 return {name:phaseLabel(safe),phaseIndex,phaseWeek:safe-(phaseIndex===1?0:phaseIndex===2?12:17)+1,phaseTotal:phaseIndex===1?12:phaseIndex===2?5:12,programWeek:safe+1,total};
}
