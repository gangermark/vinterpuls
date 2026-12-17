/**
 * Restricted in-memory capability report for a *single* Garmin activity.
 * No activity identity, GPS, raw records, workout content or time-series values
 * may leave this module. This module has no storage or network access.
 */
const rows=v=>Array.isArray(v)?v:[];
const validPositive=v=>typeof v==='number'&&Number.isFinite(v)&&v>0;
const presence=(value,key)=>validPositive(value?.[key])?1:0;

export function coverLaps(input){
 const laps=rows(Array.isArray(input)?input:input?.lapDTOs??input?.laps);
 const coverage={distance:0,duration:0,heartRate:0,speed:0,cadence:0,power:0,hasStepType:0};
 for(const lap of laps){
  coverage.distance+=presence(lap,'distance');
  coverage.duration+=validPositive(lap?.duration??lap?.totalTimerTime??lap?.elapsedDuration)?1:0;
  coverage.heartRate+=validPositive(lap?.averageHR??lap?.averageHeartRate)?1:0;
  coverage.speed+=presence(lap,'averageSpeed');
  coverage.cadence+=validPositive(lap?.averageRunCadence??lap?.averageRunningCadence??lap?.averageCadence)?1:0;
  coverage.power+=validPositive(lap?.averagePower??lap?.avgPower)?1:0;
  coverage.hasStepType+=typeof(lap?.intensityType??lap?.lapType??lap?.stepType)==='string'?1:0;
 }
 return {count:laps.length,coverage};
}

export function coverSeries(input){
 const descriptors=rows(input?.metricDescriptors);
 const samples=rows(input?.activityDetailMetrics);
 const channels={time:0,heartRate:0,speed:0,pace:0,cadence:0,power:0};
 for(const descriptor of descriptors){
  const key=String(descriptor?.key??descriptor?.metricKey??descriptor?.name??descriptor?.metricType??'').toLowerCase();
  const index=Number(descriptor?.metricsIndex);
  if(!Number.isInteger(index)||index<0||index>100)continue;
  const channel=/timestamp|elapsedtime/.test(key)?'time'
   :/heartrate/.test(key)?'heartRate'
   :/cadence|stepfrequency/.test(key)?'cadence'
   :/speed/.test(key)?'speed'
   :/pace/.test(key)?'pace'
   :/power/.test(key)?'power':null;
  if(!channel)continue;
  const count=samples.filter(row=>Number.isFinite(row?.metrics?.[index])).length;
  channels[channel]=Math.max(channels[channel],count);
 }
 return {sampleCount:samples.length,descriptorCount:descriptors.length,channels};
}

export function coverWorkouts(input){
 const workouts=rows(Array.isArray(input)?input:input?.workouts);
 return {count:workouts.length,steps:workouts.reduce((n,w)=>n+rows(w?.steps??w?.workoutSteps).length,0)};
}

export function coverSummary(input){
 const summary=input?.summaryDTO;
 return {
  available:!!summary,
  hasDistance:validPositive(summary?.distance),
  hasDuration:validPositive(summary?.duration),
  hasHeartRate:validPositive(summary?.averageHR),
  hasRpe:validPositive(summary?.directWorkoutRpe),
  summaryGroups:rows(input?.splitSummaries).length,
 };
}

/** A response has fixed categories and strictly numeric/boolean output. */
export function coverGarminPayloads(payloads){
 const status=payload=>Number.isInteger(payload?.status)?payload.status:0;
 return {
  version:1,
  activity:{http:status(payloads.activity),...coverSummary(payloads.activity?.data)},
  laps:{http:status(payloads.laps),...coverLaps(payloads.laps?.data)},
  splits:{http:status(payloads.splits),...coverLaps(payloads.splits?.data)},
  series:{http:status(payloads.series),...coverSeries(payloads.series?.data)},
  workouts:{http:status(payloads.workouts),...coverWorkouts(payloads.workouts?.data)},
  note:'Varvantal och metrik-täckning bevisar inte att varv är arbets-/vilaintervaller.',
 };
}
