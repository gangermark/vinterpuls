/** Väljer nästa träningsaktivitet enligt det effektiva datumet efter eventuella passflyttningar. */
export function nextTrainingSession<T extends {date:string;type:string;archived?:boolean}>(sessions:T[],today:string):T|undefined{
 return sessions.filter(s=>!s.archived&&s.type!=='rest'&&s.date>today)
  .sort((a,b)=>a.date.localeCompare(b.date))[0];
}
export type WeekStatus='upcoming'|'current'|'finished';
/** Skiljer kommande veckor från avslutade utan att tolka frånvaro av logg som ett misslyckande. */
export function programWeekStatus(start:string,end:string,today:string):WeekStatus{
 return today<start?'upcoming':today>end?'finished':'current';
}
export function displayedWeekRange(first:number,total:number,visible=6):string{
 const start=Math.min(Math.max(1,first),Math.max(1,total));
 return `V${start}–V${Math.min(total,start+visible-1)} av ${total}`;
}
