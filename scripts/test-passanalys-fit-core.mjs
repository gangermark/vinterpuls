import assert from 'node:assert/strict';
import { analyseDecodedFit, phaseFromIntensity } from '../worker/passanalys-fit-core.mjs';
import { analyseFitBytesWithSdk } from '../worker/passanalys-fit-sdk.mjs';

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
const fallback=analyseDecodedFit({lapMesgs:[{intensity:'active',enhancedAvgSpeed:4,avgHeartRate:150,
  totalElapsedTime:500}]});
assert.equal(fallback.segments[0].paceSecondsPerKm,250);
assert.equal(fallback.segments[0].paceSource,'fit_medel_fart');
assert.equal(fallback.segments[0].classificationSource,'fit_lap_intensity');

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
