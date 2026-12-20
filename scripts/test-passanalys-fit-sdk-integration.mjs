/**
 * Isolated integration with Garmin's real @garmin/fitsdk.
 * Only synthetic FIT generated in memory. No real Garmin data, secrets,
 * coordinates, storage, network calls or production Worker access.
 */
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { analyseFitBytesWithSdk, analyseGarminFitZipWithSdk } from '../worker/passanalys-fit-sdk.mjs';

const sdkPath = process.env.FIT_SDK_MODULE;
if (!sdkPath || !path.isAbsolute(sdkPath)) throw new Error('FIT_SDK_MODULE måste peka på isolerad officiell SDK');
const sdk=await import(pathToFileURL(sdkPath).href);
assert.equal(typeof sdk.Decoder, 'function');
assert.equal(typeof sdk.Encoder, 'function');
assert.equal(typeof sdk.Stream.fromByteArray, 'function');
const {Profile,Encoder}=sdk;
const when=new Date('2024-01-01T10:00:00Z');

function generateFit({structured,lapIntensity='active'}) {
  const encoder=new Encoder();
  encoder.onMesg(Profile.MesgNum.FILE_ID,{
    type:'activity',manufacturer:'development',product:1,timeCreated:when,
  });
  const steps=[
    {intensity:'warmup',durationValue:120000},
    {intensity:'active',durationValue:300000},
    {intensity:'rest',durationValue:90000},
    {intensity:'cooldown',durationValue:150000}
  ];
  if(structured)steps.forEach((s,i)=>encoder.onMesg(Profile.MesgNum.WORKOUT_STEP,{
    messageIndex:i,durationType:'time',...s
  }));
  const items=structured?[120,300,90,150]:[300];
  items.forEach((seconds,i)=>{
    encoder.onMesg(Profile.MesgNum.LAP,{
      messageIndex:i,startTime:when,timestamp:when,
      totalTimerTime:seconds,totalDistance:seconds*3,
      avgHeartRate:135+i*5,avgCadence:86,avgPower:220+i,
      enhancedAvgSpeed:3,intensity:lapIntensity,
      ...(structured?{wktStepIndex:i}:{})
    });
    encoder.onMesg(Profile.MesgNum.RECORD,{
      timestamp:when,heartRate:135+i*5,distance:seconds*3,
      enhancedSpeed:3,cadence:86,power:220+i,
      positionLat:123456,positionLong:234567
    });
  });
  return encoder.close();
}
function storedZip(fit) {
  const filename=new TextEncoder().encode('activity.fit');
  const header=new Uint8Array(30+filename.length);
  const local=new DataView(header.buffer);
  local.setUint32(0,0x04034b50,true);local.setUint16(4,20,true);
  local.setUint32(18,fit.length,true);local.setUint32(22,fit.length,true);
  local.setUint16(26,filename.length,true);header.set(filename,30);
  const central=new Uint8Array(46+filename.length);
  const cd=new DataView(central.buffer);
  cd.setUint32(0,0x02014b50,true);cd.setUint16(4,20,true);cd.setUint16(6,20,true);
  cd.setUint32(20,fit.length,true);cd.setUint32(24,fit.length,true);
  cd.setUint16(28,filename.length,true);central.set(filename,46);
  const footer=new Uint8Array(22),eocd=new DataView(footer.buffer);
  eocd.setUint32(0,0x06054b50,true);eocd.setUint16(8,1,true);eocd.setUint16(10,1,true);
  eocd.setUint32(12,central.length,true);eocd.setUint32(16,header.length+fit.length,true);
  const zip=new Uint8Array(header.length+fit.length+central.length+footer.length);
  let i=0;for(const chunk of [header,fit,central,footer]){zip.set(chunk,i);i+=chunk.length}
  return zip;
}
const fit=generateFit({structured:true});
const results=analyseFitBytesWithSdk(fit,sdk);
assert.equal(results.dataSource,'garmin_fit_sdk');
assert.equal(results.coverage.varv,4);
assert.equal(results.coverage.traningssteg,4);
assert.equal(results.coverage.varvMedStegkoppling,4);
assert.deepEqual(results.segments.map(x=>x.phase),['uppvarmning','arbete','vila','nedjogg']);
assert.ok(Math.abs(results.segments[1].paceSecondsPerKm-333.3)<1);
assert.equal(results.summary.arbete,1);
assert.equal(results.summary.vila,1);
assert.equal(results.summary.uppvarmning,1);
assert.equal(results.summary.nedjogg,1);
assert.equal(results.summary.arbeteTempoKalla,'summerad_timer_distans');
assert.equal(results.coverage.kanaler.puls,4);
assert.equal(results.coverage.kanaler.fart,4);
assert.equal(results.coverage.kanaler.effekt,4);
assert.equal(results.coverage.kanaler.distans,4);
const serialized=JSON.stringify(results);
assert.ok(!serialized.includes('positionLat')&&!serialized.includes('positionLong'));
assert.ok(!serialized.includes('2024-01-01'));
assert.ok(!serialized.includes('123456')&&!serialized.includes('234567'));
const zipResult=await analyseGarminFitZipWithSdk(storedZip(fit),sdk);
assert.deepEqual(zipResult,results);
const ordinary=analyseFitBytesWithSdk(generateFit({structured:false}),sdk);
assert.equal(ordinary.coverage.traningssteg,0);
assert.equal(ordinary.summary.arbete,0);
assert.equal(ordinary.summary.oklassificerade,1);
const ordinaryWithIntervalAutoLap=analyseFitBytesWithSdk(
  generateFit({structured:false,lapIntensity:'interval'}),sdk);
assert.equal(ordinaryWithIntervalAutoLap.coverage.traningssteg,0);
assert.equal(ordinaryWithIntervalAutoLap.summary.arbete,0);
assert.equal(ordinaryWithIntervalAutoLap.summary.oklassificerade,1);
const corrupted=Uint8Array.from(fit);corrupted[corrupted.length-3]^=0x40;
assert.throws(()=>analyseFitBytesWithSdk(corrupted,sdk),/integritet/);
assert.throws(()=>analyseFitBytesWithSdk(new Uint8Array(12),sdk),/storlek/);
console.log('Passanalys 1.1: officiell Garmin FIT SDK, ZIP, CRC och intervaller OK');
