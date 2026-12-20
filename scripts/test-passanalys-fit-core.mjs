import assert from 'node:assert/strict';
import { analyseDecodedFit, phaseFromIntensity } from '../worker/passanalys-fit-core.mjs';
import { analyseFitBytesWithSdk } from '../worker/passanalys-fit-sdk.mjs';
import { researchCoverageOnly } from '../worker/passanalys-fit-research.mjs';

const lap=(intensity, i, speed=2.7)=>({wktStepIndex:i, intensity,
  totalDistance:1000, totalTimerTime:360, enhancedAvgSpeed:speed, avgHeartRate:140+i,
  avgPower:233, avgCadence:85, startTime:new Date('2026-01-01T10:00:00Z'),
  positionLat:123456, positionLong:334455});
assert.equal(phaseFromIntensity('Warm_Up'),'uppvarmning');
assert.equal(phaseFromIntensity('RECOVERY'),'vila');
assert.equal(phaseFromIntensity(0),'arbete');
assert.equal(phaseFromIntensity('unknown'),null);

const messages={
  workoutStepMesgs:[
    {messageIndex:0,intensity:'warmup'},
    {messageIndex:1,intensity:'active'},
    {messageIndex:2,intensity:'rest'},
    {messageIndex:3,intensity:'cooldown'},
  ],
  lapMesgs:[lap(null,0),lap(null,1),lap(null,2),lap(null,1),lap(null,3)],
  recordMesgs:[{heartRate:140,enhancedSpeed:3.1,cadence:84,power:200,distance:250,positionLat:1234},
    {heartRate:141,speed:3.2,distance:260,positionLong:2345}],
};
const measured=analyseDecodedFit(messages);
assert.equal(measured.coverage.varvMedStegkoppling,5);
assert.deepEqual(measured.segments.map(x=>x.phase),
  ['uppvarmning','arbete','vila','arbete','nedjogg']);
assert.equal(measured.summary.arbete,2);
assert.equal(measured.summary.arbeteSnittTempoSekPerKm,360);
assert.equal(measured.summary.arbeteSnittPuls,141);
assert.equal(measured.summary.arbeteTempoVariationProcent,0);
assert.equal(measured.segments[0].averagePower,233); // NOT the workout index
assert.equal(measured.segments[0].paceSource,'fit_timer_distans');
assert.equal(measured.coverage.kanaler.fart,2);
assert.ok(!JSON.stringify(measured).includes('position'));
assert.ok(!JSON.stringify(measured).includes('2026-01-01'));

// The future research response exposes counts only, never per-lap values.
const redacted=researchCoverageOnly({...measured, activityId:'PRIVATE-ID', token:'PRIVATE-TOKEN',
  segments:[{positionLat:123456,averageHeartRate:190,paceSecondsPerKm:220,timestamp:'PRIVATE-TIME'}]});
assert.equal(redacted.classifiedLaps.work,2);
assert.equal(redacted.recordChannelCoverage.heartRate,2);
for (const secret of ['PRIVATE-ID','PRIVATE-TOKEN','PRIVATE-TIME','positionLat','averageHeartRate','paceSecondsPerKm','123456']) {
  assert.ok(!JSON.stringify(redacted).includes(secret), 'unexpected private field '+secret);
}

// Workout steps without wktStepIndex must NOT produce fabricated work intervals.
const noLinks=analyseDecodedFit({
  workoutStepMesgs:messages.workoutStepMesgs,
  lapMesgs:[{totalDistance:1000,totalTimerTime:300,avgPower:200,avgHeartRate:160}],
  recordMesgs:[],
});
assert.equal(noLinks.status,'delvis_verifierad');
assert.equal(noLinks.summary.arbete,0);
assert.equal(noLinks.summary.oklassificerade,1);
assert.ok(noLinks.limitations.some(x=>x.includes('wktStepIndex')));

// Pace must use elapsed *timer* time, not elapsed time including pauses.
const fallback=analyseDecodedFit({lapMesgs:[{intensity:'interval',enhancedAvgSpeed:4,avgHeartRate:150,
  totalElapsedTime:500}]});
assert.equal(fallback.segments[0].paceSecondsPerKm,250);
assert.equal(fallback.segments[0].paceSource,'fit_medel_fart');
assert.equal(fallback.segments[0].classificationSource,'saknas');
assert.equal(fallback.segments[0].phase,'oklassificerad');

// Ordinary 'active' laps do not prove a work interval took place.
const ordinaryLongRun=analyseDecodedFit({lapMesgs:[{intensity:'active',totalDistance:1000,totalTimerTime:300,avgHeartRate:150}],recordMesgs:[]});
assert.equal(ordinaryLongRun.summary.arbete,0);
assert.equal(ordinaryLongRun.summary.oklassificerade,1);
assert.equal(ordinaryLongRun.segments[0].phase,'oklassificerad');

// Garmin may mark all ordinary auto-laps as 'interval'. Without linked workout
// steps, no lap is proven to be an actual work interval.
const autoLapLongRun=analyseDecodedFit({
  workoutStepMesgs:[],
  lapMesgs:Array.from({length:15},()=>({
    intensity:'interval',totalDistance:1000,totalTimerTime:300,avgHeartRate:150
  })),
  recordMesgs:[]
});
assert.equal(autoLapLongRun.coverage.varvMedStegkoppling,0);
assert.equal(autoLapLongRun.summary.arbete,0);
assert.equal(autoLapLongRun.summary.oklassificerade,15);
assert.ok(autoLapLongRun.segments.every(s=>s.classificationSource==='saknas'));
assert.equal(researchCoverageOnly(autoLapLongRun).hasUnclassifiedLaps,true);

// No order-based workout index assumptions.
const missingIndex=analyseDecodedFit({workoutStepMesgs:[{intensity:'rest'}],
  lapMesgs:[{wktStepIndex:0,totalDistance:200,totalTimerTime:90}]});
assert.equal(missingIndex.coverage.varvMedStegkoppling,0);
assert.equal(missingIndex.summary.oklassificerade,1);
assert.ok(missingIndex.limitations.some(x=>x.includes('messageIndex')));

// Explicit but conflicting fields are displayed as unknown.
const conflict=analyseDecodedFit({workoutStepMesgs:[{messageIndex:1,intensity:'active'}],
  lapMesgs:[{wktStepIndex:1,intensity:'rest',totalDistance:500,totalTimerTime:150}]});
assert.equal(conflict.segments[0].phase,'oklassificerad');
assert.equal(conflict.segments[0].classificationSource,'motstridiga_fit_falt');
assert.ok(conflict.limitations.some(x=>x.includes('motstridiga')));

// Work pace is aggregated by timer/dist, rather than a lap-unweighted mean.
const differentLengths=analyseDecodedFit({workoutStepMesgs:[{messageIndex:1,intensity:'interval'}],
  lapMesgs:[{wktStepIndex:1,totalTimerTime:300,totalDistance:1000,avgHeartRate:120},
    {wktStepIndex:1,totalTimerTime:100,totalDistance:250,avgHeartRate:160}]});
assert.equal(differentLengths.summary.arbeteSnittTempoSekPerKm,320);
assert.equal(differentLengths.summary.arbeteTempoKalla,'summerad_timer_distans');
assert.equal(differentLengths.summary.arbeteSnittPuls,130);

// Unknown workout index does not cause a made-up step mapping.
const unknownStep=analyseDecodedFit({workoutStepMesgs:[{messageIndex:0,intensity:'active'}],
  lapMesgs:[{wktStepIndex:99,totalTimerTime:200,totalDistance:500}]});
assert.equal(unknownStep.segments[0].phase,'oklassificerad');

// SDK is injectable, checks integrity and propagates only a sanitized summary.
const bytes=new Uint8Array(20);
class FakeDecoder {
  constructor(stream){this.stream=stream;}
  isFIT(){return true;}
  checkIntegrity(){return true;}
  read(){return {messages,errors:[]};}
}
const sdk={Stream:{fromByteArray: b=>b},Decoder:FakeDecoder};
const decoded=analyseFitBytesWithSdk(bytes,sdk);
assert.equal(decoded.summary.arbete,2);
assert.throws(()=>analyseFitBytesWithSdk(bytes,{Stream:sdk.Stream,Decoder:class extends FakeDecoder {checkIntegrity(){return false;}}}), /integritet/);
assert.throws(()=>analyseFitBytesWithSdk(new Uint8Array(17*1024*1024),sdk),/storlek/);
console.log('Passanalys 1.1: syntetiska FIT SDK-/segmenttester OK');
