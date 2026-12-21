import assert from 'node:assert/strict';

const base=new URL(process.env.PASS_AI_LAB_URL??'http://127.0.0.1:8791');
assert(['127.0.0.1','localhost'].includes(base.hostname),'Endast det lokala labbet får testas.');
const headers={Authorization:'Bearer synthetic-pass-test-code','Content-Type':'application/json'};
const request=(rpe=4)=>fetch(new URL('/ai/pass-analysis',base),{
 method:'POST',headers,redirect:'error',signal:AbortSignal.timeout(15000),
 body:JSON.stringify({consent:true,selected:{distanceKm:13,durationMinutes:83,category:'long',confidence:'explicit',perceivedExertion:rpe},comparable:[]}),
});
if(process.argv[2]==='--after-restart'){
 assert.equal((await request()).status,429);
 console.log('PASS: lokal försöksgräns finns kvar efter omstart.');
}else{
 const history=await fetch(new URL('/history',base),{headers,redirect:'error'});
 assert.equal(history.status,200);
 assert.equal((await history.json()).passAiEnabled,true);
 assert.equal((await request(1)).status,502,'Simulerad timeout');
 const statuses=await Promise.all(Array.from({length:12},async()=>(await request()).status));
 assert.equal(statuses.filter(status=>status===200).length,4);
 assert.equal(statuses.filter(status=>status===429).length,8);
 assert.equal((await request()).status,429);
 console.log('PASS: simulerad timeout och fyra svar, åtta samtidiga anrop avvisade av den lokala Durable Object-räknaren.');
}
