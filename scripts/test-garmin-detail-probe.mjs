import assert from 'node:assert/strict';
import {summarizeLaps,summarizeSeries,summarizeWorkouts,pickRecentActivities} from './garmin-detail-probe.mjs';

const series={
 metricDescriptors:[
  {metricsIndex:0,key:'directTimestamp'},
  {metricsIndex:1,key:'directHeartRate'},
  {metricsIndex:2,key:'directSpeed'},
  {metricsIndex:3,key:'directLatitude'},
  {metricsIndex:4,key:'directRunCadence'},
  {metricsIndex:5,key:'directPower'}
 ],
 activityDetailMetrics:[
  {metrics:[10000,160,2.7,57.4,178,260],privateGps:{lat:57.4}},
  {metrics:[11000,165,2.8,57.5,179,264],privateGps:{lat:57.5}},
  {metrics:[12000,null,2.6,57.6,null,null],privateGps:{lat:57.6}}
 ],
 ownerDisplayName:'DO-NOT-OUTPUT',address:'DO-NOT-OUTPUT'
};
const coverage=summarizeSeries(series);
assert.deepEqual(coverage,{
 sampleCount:3,descriptorCount:6,
 channels:{time:3,heartRate:2,speed:3,pace:0,cadence:2,power:2}
});
assert(!JSON.stringify(coverage).includes('57.4'));
assert(!JSON.stringify(coverage).includes('DO-NOT-OUTPUT'));

const laps={
 lapDTOs:[
  {distance:1000,duration:320,averageHR:165,averageSpeed:3.1,averageRunCadence:181,intensityType:'ACTIVE',startLatitude:57.6},
  {distance:200,duration:120,averageHR:128,averageSpeed:1.6,intensityType:'RECOVERY',ownerDisplayName:'DO-NOT-OUTPUT'}
 ]
};
const summary=summarizeLaps(laps);
assert.deepEqual(summary,{count:2,coverage:{distance:2,duration:2,heartRate:2,speed:2,cadence:1,power:0,stepLabel:2}});
assert.equal(summarizeLaps([]).count,0);
assert(!JSON.stringify(summary).includes('57.6'));
assert(!JSON.stringify(summary).includes('DO-NOT-OUTPUT'));

assert.deepEqual(summarizeWorkouts([{steps:[{stepName:'DO-NOT-OUTPUT'},{stepName:'DO-NOT-OUTPUT'}]}]),{workoutCount:1,topLevelSteps:2});
assert.deepEqual(summarizeWorkouts({workouts:[]}),{workoutCount:0,topLevelSteps:0});
assert.deepEqual(pickRecentActivities([
 {activityId:101,activityName:'Tröskelpass',distance:9500,activityType:{typeKey:'running'}},
 {activityId:102,activityName:'Löpning',distance:16000,activityType:{typeKey:'running'}},
 {activityId:103,activityName:'Kettlebell',distance:20000,activityType:{typeKey:'strength_training'}}
]),[{kind:'interval',id:101},{kind:'long',id:102}]);
assert.deepEqual(pickRecentActivities([{activityId:102,activityName:'Löpning',distance:9000,activityType:{typeKey:'running'}}]),[]);
console.log('PASS: säker Garmin 1.1 dataverifiering, täckning av varv/tidsserier och anonymiserad rapport.');
