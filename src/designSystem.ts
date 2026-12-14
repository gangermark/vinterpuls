/** Gemensam visuell semantik. Planering/registrering ändras inte här. */
export type SessionCategory='quality'|'easy'|'long'|'strength'|'recovery'|'rest'|'spinning';
export type SessionLike={type:string;id:string;title?:string;dayOfWeek?:number;distanceOptionsKm?:number[];hillIntervals?:unknown};
export const sessionCategoryLabels:Record<SessionCategory,string>={
 quality:'Kvalitet',easy:'Lugn distans',long:'Långpass',strength:'Styrka',
 recovery:'Återhämtning',rest:'Vila',spinning:'Spinning'
};
export function sessionCategory(s:SessionLike,activityType?:string):SessionCategory{
 if(activityType==='spinning'||s.type==='spinning')return 'spinning';
 if(s.type==='rest')return 'rest';
 if(s.type==='stronglifts'||s.type==='runningStrength')return 'strength';
 if(s.type!=='running')return 'easy';
 if(s.distanceOptionsKm?.length||/återhämtning/i.test(s.title??'')||s.id.endsWith('-d5-recovery')||/^p\d+-d1$/.test(s.id))return 'recovery';
 if(s.dayOfWeek===6||/långpass|kungsbackaloppet|göteborgsvarvet/i.test(s.title??''))return 'long';
 if(s.hillIntervals||s.id.endsWith('-d1')||/^p\d+-d3$/.test(s.id)||/tröskel|intervall|kontrolltest|tempo/i.test(s.title??''))return 'quality';
 return 'easy';
}
/** Endast antal schemalagda pass, inte antal genomförda aktiviteter. */
export function plannedWeekBalance(sessions:SessionLike[]){
 return sessions.reduce((result,s)=>{
  if(s.type==='running')result.running++;
  else if(s.type==='stronglifts'||s.type==='runningStrength')result.strength++;
  else if(s.type==='rest')result.rest++;
  return result;
 },{running:0,strength:0,rest:0});
}
