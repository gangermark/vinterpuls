import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const original=JSON.parse(readFileSync('src/program.json','utf8'));
const future=JSON.parse(readFileSync('src/futureProgram.json','utf8'));
const weeks=[...original.weeks,...future.weeks];
const sessions=weeks.flatMap(w=>w.sessions);
assert.equal(original.weeks.length,12);
assert.equal(future.weeks.length,17);
assert.equal(weeks.length,29);
assert.equal(future.weeks[0].startDate,'2027-01-25');
assert.equal(future.weeks[4].endDate,'2027-02-28');
assert.equal(future.weeks[5].startDate,'2027-03-01');
assert.equal(future.raceDate,'2027-05-22');
assert.equal(new Set(sessions.map(s=>s.id)).size,sessions.length,'Unika stabila pass-ID:n');
assert.equal(sessions.filter(s=>s.id.startsWith('p')).length,future.weeks.reduce((sum,w)=>sum+w.sessions.length,0));
for(const w of weeks){
 const from=w.startDate??w.sessions[0].date;
 const to=w.endDate??w.sessions[w.sessions.length-1].date;
 assert(w.sessions.every(s=>s.date>=from&&s.date<=to));
 assert.equal(w.plannedRunningKm,w.sessions.filter(s=>s.type==='running'&&!s.archived).reduce((n,s)=>n+s.plannedDistanceKm,0));
}
for(const w of future.weeks){
 assert(w.sessions.filter(s=>s.type==='running').every(s=>s.spinningAlternative?.countsAsRunningKm===false));
 assert(w.plannedRunningKm<=45,'Veckovolym över 45 km vecka '+w.week);
}
for(const w of future.weeks.filter(w=>w.phase==='halvmaraton')){
 assert(w.sessions.some(s=>s.dayOfWeek===3&&s.loggingMode==='full'));
 assert(w.sessions.some(s=>s.dayOfWeek===6));
 assert(w.sessions.some(s=>s.dayOfWeek===7&&s.type==='rest'));
 assert(w.sessions.some(s=>s.dayOfWeek===1&&s.type==='running'));
 assert(w.sessions.some(s=>s.dayOfWeek===5&&s.type==='running'));
}
const skiDateStart='2027-02-13',skiDateEnd='2027-02-20';
assert(!sessions.some(s=>s.date>=skiDateStart&&s.date<=skiDateEnd&&s.loggingMode==='full'),'Skidsemestern ska sakna planerad löpning/spinning');
const week8=future.weeks.find(w=>w.phase==='halvmaraton'&&w.phaseWeek===8);
assert(week8);
const kba=week8.sessions.find(s=>s.date==='2027-04-24');
assert(kba&&kba.title.includes('Kungsbackaloppet')&&kba.plannedDistanceKm===10.5);
assert(!week8.sessions.some(s=>s.dayOfWeek===6&&s.title==='Långpass'));
const final=future.weeks.at(-1),varvet=final.sessions.find(s=>s.date==='2027-05-22');
assert(varvet&&varvet.plannedDistanceKm===21.0975&&varvet.title.includes('Göteborgsvarvet'));
assert.equal(future.milestones.find(m=>m.id==='digital-varvetmilen-2027').status,'planned');
assert.equal(future.milestones.find(m=>m.id==='digital-varvetmilen-2027').date,null);
assert.equal(future.milestones.find(m=>m.id==='kungsbackaloppet-2027').status,'planned');
assert.equal(future.milestones.find(m=>m.id==='goteborgsvarvet-2027').priority,'A');
const peaks=future.weeks.filter(w=>w.phase==='halvmaraton').map(w=>w.plannedRunningKm);
assert(peaks.some(km=>km>=40&&km<=45));
for(const w of future.weeks){for(const s of w.sessions){if(s.segments){for(const segment of s.segments){assert(segment.kind&&segment.label);if(segment.distanceKm!==undefined)assert(segment.distanceKm>0)}}}}
console.log('PASS: 29 veckor, planerat skiduppehåll, 12 veckor halvmaraton, löpvolym, tävlingar, spinning, segment och unika ID:n.');
