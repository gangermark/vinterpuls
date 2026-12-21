import assert from 'node:assert/strict';
import isolated from '../worker/research/isolated-entry.mjs';
import {makeLabConfig, LAB_NAME, PROD_NAME} from './fit-lab-config.mjs';

// No real Garmin, Cloudflare, personal data or secrets required.
const base={name:PROD_NAME,main:'index.mjs',compatibility_date:'2026-11-04'};
const id='11111111-2222-4333-8444-555555555555';
const cfg=makeLabConfig(base,id);
assert.equal(cfg.name,LAB_NAME);
assert.notEqual(cfg.name,PROD_NAME);
assert.equal(cfg.main,'../research/isolated-entry.mjs');
assert.deepEqual(cfg.triggers.crons,[]);
assert.equal(cfg.d1_databases[0].database_id,id);
assert.equal(cfg.vars.AI_ANALYSIS_ENABLED,'false');
assert.equal(cfg.vars.FIT_SEGMENT_PROBE_ENABLED,'true');
assert.equal(cfg.vars.FIT_METRIC_VALIDATION_ENABLED,'true');
assert.throws(()=>makeLabConfig({...base,name:LAB_NAME},id));
assert.throws(()=>makeLabConfig({...base,main:'research/entry.mjs'},id));
assert.throws(()=>makeLabConfig(base,'invalid'));

assert.equal(typeof isolated.fetch,'function');
assert.equal(typeof isolated.scheduled,'undefined');
let dbCalls=0;
const env={
  ALLOWED_ORIGIN:'https://gangermark.github.io',
  DB:{prepare(){dbCalls++;throw Error('D1 must not be accessed by excluded routes')}},
  GARMIN_API_KEY:'synthetic-key',
  APP_ACCESS_TOKEN:'synthetic-research-access-token-at-least-16-chars',
  FIT_SEGMENT_PROBE_ENABLED:'true',
  FIT_METRIC_VALIDATION_ENABLED:'true'
};
for(const [path,method] of [
  ['/sync','POST'], ['/rpe/backfill','POST'], ['/rpe/activity','GET'],
  ['/rpe/probe','GET'], ['/history','GET'], ['/activities','GET'],
  ['/analytics','GET'], ['/research/fit-coverage','GET'],
  ['/research/fit-metrics-verify','GET'], ['/research/fit-segments','POST'],
  ['/arbitrary','GET'], ['/status','POST']
]){
  const request=new Request('https://vinterpuls-fit-research.test'+path,{method});
  const response=await isolated.fetch(request,env);
  assert.equal(response.status,404,path+' '+method+' must be denied');
}
assert.equal(dbCalls,0);

// Public health is deliberately no more informative than existing /status.
const status=await isolated.fetch(
  new Request('https://vinterpuls-fit-research.test/status'),env);
assert.equal(status.status,200);
const health=await status.json();
assert.equal(health.service,'vinterpuls-garmin');
assert.equal(dbCalls,0);

// Included routes retain original token/Origin/flag checks.
const req=new Request(
  'https://vinterpuls-fit-research.test/research/fit-segments?activityId=invalid',
  {headers:{Origin:'https://gangermark.github.io'}}
);
assert.equal((await isolated.fetch(req,env)).status,401);
assert.equal(dbCalls,0);
const badOrigin=new Request(
  'https://vinterpuls-fit-research.test/research/fit-segments?activityId=invalid',
  {headers:{Origin:'https://attacker.example',Authorization:'Bearer '+env.APP_ACCESS_TOKEN}}
);
assert.equal((await isolated.fetch(badOrigin,env)).status,403);
assert.equal(dbCalls,0);

console.log('PASS: independent Worker name, zero Cron, allowed routes only, no write APIs');
