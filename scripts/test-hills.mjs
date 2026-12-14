import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const p=JSON.parse(readFileSync('src/program.json','utf8'));
const hash=s=>{let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)>>>0;}return h.toString(16)};
assert.equal(hash(JSON.stringify(p.weeks.slice(0,4))),'357c2e31','Vecka 1–4 ska inte ändras');
const hills=[[2,6,90,'5:13','5:00–5:13','6–7','165–178',9],[6,6,120,'5:20','5:13–5:27','7','168–180',12],[9,5,180,'5:25','5:13–5:43','7–8','170–180',15]];
for(const [week,reps,seconds,pace,range,rpe,hr,effective] of hills){
 const s=p.weeks[week-1].sessions.find(s=>s.id==='w'+String(week).padStart(2,'0')+'-d1');
 assert(s);const h=s.hillIntervals;assert(h);
 assert.equal(h.week,week);assert.equal(h.repetitions,reps);assert.equal(h.workSeconds,seconds);assert.equal(h.recoverySeconds,seconds);assert.equal(h.recoveryCount,reps-1);
 assert.equal(h.targetPace,pace);assert.equal(h.paceRange,range);assert.equal(h.rpe,rpe);assert.equal(h.heartRateRange,hr);assert.equal(h.effectiveMinutes,effective);
 assert.equal(h.repetitions*h.workSeconds/60,effective);assert.equal(h.recommendedIncline,'3,5');assert.equal(h.inclineRange,'3–5');
 assert(s.instructions.includes(pace+' min/km'));assert(s.spinningAlternative.instructions.includes(reps+' × '+seconds+' sekunder'));assert.equal(s.spinningAlternative.countsAsRunningKm,false);
 if(week>=5)assert.equal(s.dayOfWeek,3);
}
assert.equal(hash(JSON.stringify(p.weeks[5].sessions.find(s=>s.id==='w06-d1').hillIntervals)),'d967fa34','Backpass vecka 6 oförändrat');
assert.equal(hash(JSON.stringify(p.weeks[8].sessions.find(s=>s.id==='w09-d1').hillIntervals)),'3bc5980f','Backpass vecka 9 oförändrat');
assert.equal(hash(JSON.stringify(p.weeks[11].sessions.find(s=>s.id==='w12-d1').instructions)),'ef50d08d','Kontrolltest vecka 12 oförändrat');
const expectedQuality=['3 × 8 minuter tröskel','Backintervaller 6 × 2 min','3 × 10 minuter tröskel','20 minuter sammanhängande tempo','Backintervaller 5 × 3 min','2 × 15 minuter tröskel','3 × 10–12 minuter tröskel','5 km kontrolltest'];
const expectedLong=[13,14,15,11,14,15,16,12];
const expectedFriday=[6,6,4,4,4,4,4,4];
const expectedKm=[32,31,29,22,26,29,30,24];
const thresholds={5:['3 × 8','5:15–5:25','24 min'],7:['3 × 10','5:20–5:30','30 min'],10:['2 × 15','5:20–5:30','30 min'],11:['3 × 10','5:20–5:30','30 min']};
for(const [i,w] of p.weeks.slice(4).entries()){
 const day=w.sessions, quality=day.find(s=>s.id==='w'+String(w.week).padStart(2,'0')+'-d1');
 const recovery=day.find(s=>s.id.endsWith('-d5-recovery')),leg=day.find(s=>s.type==='runningStrength');
 const tue=day.find(s=>s.dayOfWeek===2),thu=day.find(s=>s.dayOfWeek===4),fri=day.find(s=>s.id.endsWith('-d3'));
 const long=day.find(s=>s.dayOfWeek===6),sun=day.find(s=>s.dayOfWeek===7);
 assert.equal(day.length,8);assert.equal(new Set(day.map(s=>s.id)).size,8);
 assert.deepEqual(day.map(s=>s.dayOfWeek),[1,1,2,3,4,5,6,7]);
 assert.equal(quality.title,expectedQuality[i]);assert.equal(quality.dayOfWeek,3);
 assert.equal(recovery.plannedDistanceKm,4);assert.equal(recovery.spinningAlternative.durationMinutes,30);if(w.week>=7){assert.equal(recovery.archived,true);assert.equal(leg.title,'Benstyrka');assert.equal(leg.instructions,'');assert.equal(tue.title,'Styrka');assert.equal(thu.title,'Styrka');assert.equal(tue.instructions,'');assert.equal(thu.instructions,'');assert.equal(fri.title,'Återhämtningslöpning');assert.deepEqual(fri.distanceOptionsKm,[4,5,6]);assert.equal(fri.spinningAlternative.durationMinutes,30);assert(fri.instructions.includes('RPE 2–3'));}
 assert.equal(leg.dayOfWeek,1);assert.equal(leg.loggingMode,'checkbox'); // Historically logged entries remain importable; UI hides checkbox.
 if(w.week<7)assert(tue.title.includes('KB Power & Strength')&&tue.title.includes('24 min'));assert.equal(tue.loggingMode,'none');
 if(w.week<7)assert(thu.title.includes('KB Upper Body & Core')&&thu.title.includes('20 min'));assert.equal(thu.loggingMode,'none');
 assert.equal(fri.dayOfWeek,5);assert.equal(fri.plannedDistanceKm,expectedFriday[i]);
 assert.equal(long.plannedDistanceKm,expectedLong[i]);assert(long.instructions.includes('RPE 3–4'));
 assert.equal(sun.type,'rest');assert.equal(w.plannedRunningKm,expectedKm[i]);
 assert.equal(w.plannedRunningKm,day.filter(s=>s.type==='running'&&!s.archived).reduce((n,s)=>n+s.plannedDistanceKm,0));
 assert(quality.spinningAlternative&&quality.spinningAlternative.countsAsRunningKm===false);
 assert(quality.date>recovery.date&&quality.date<fri.date);
 if(thresholds[w.week])for(const phrase of thresholds[w.week])assert(quality.instructions.includes(phrase));
 if(thresholds[w.week]){assert(quality.instructions.includes('5:14 min/km'));assert(quality.instructions.includes('173 bpm'));assert(quality.instructions.includes('Pulsen är endast ett sekundärt riktvärde.'));}
}
assert(p.weeks[10].sessions.find(s=>s.id==='w11-d1').instructions.includes('3 × 10 minuter'));
for(const week of [5,10]){const fri=p.weeks[week-1].sessions.find(s=>s.id.endsWith('-d3'));assert(fri.segments.some(seg=>seg.kind==='strides'&&seg.label.includes('4 × 20')), 'Stegringslopp saknas vecka '+week);if(week>=7)assert(fri.segments.find(seg=>seg.kind==='strides').optional===true);assert(fri.spinningAlternative.instructions&&!fri.spinningAlternative.instructions.includes('stegring'),'Stegringar ska utgå vid spinning');}
for(const week of [6,9]){const long=p.weeks[week-1].sessions.find(s=>s.dayOfWeek===6);assert.deepEqual(long.segments.map(seg=>seg.distanceKm),[11,3]);assert(long.instructions.includes('frivillig'));assert(long.segments[0].pace.includes('6:45–7:10'));assert(long.segments[1].pace.includes('6:10–6:25'));}

assert(p.weeks[7].lighterWeek&&p.weeks[7].sessions.find(s=>s.id==='w08-d1').instructions.includes('RPE 5–6'));
console.log('PASS: veckor 1–4 oförändrade; onsdagskvalitet och övrigt schema veckor 5–12; backpass/test/långpass; distanser och spinning.');
