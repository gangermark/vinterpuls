/**
 * Passanalys 1.1 — deterministic research-only analysis of messages already
 * decoded by Garmin FIT SDK. No file IO, logging, GPS fields, identifiers,
 * storage or network effects. Not wired to the Worker or the PWA.
 */
const finite = value => typeof value === 'number' && Number.isFinite(value);
const positive = value => finite(value) && value > 0;
const rounded = (value, places = 1) => Number(value.toFixed(places));
const readNumber = (item, ...keys) => {
  for (const key of keys) if (finite(item?.[key])) return item[key];
  return null;
};
const safeMean = values => values.length ? values.reduce((a,b) => a+b, 0) / values.length : null;
const asArray = (messages, name) => Array.isArray(messages?.[name]) ? messages[name] : [];

// FIT Intensity enum: 0=active, 1=rest, 2=warmup, 3=cooldown,
// 4=recovery, 5=interval. Unknown values MUST remain unclassified.
export function phaseFromIntensity(value) {
  const map = { active:'arbete', interval:'arbete', rest:'vila', recovery:'vila',
    warmup:'uppvarmning', cooldown:'nedjogg', 0:'arbete', 1:'vila',
    2:'uppvarmning', 3:'nedjogg', 4:'vila', 5:'arbete' };
  if (value === undefined || value === null) return null;
  return map[String(value).replace(/[\s_-]/g, '').toLowerCase()] ?? null;
}

function lapExplicitPhase(intensity) {
  // Unstructured runs may label every auto-lap 'active' OR 'interval'.
  // Neither lap intensity alone verifies a workout work step: require a
  // linked WorkoutStep for 'arbete', even when lap.intensity='interval'.
  // Explicit lap rest/warmup/cooldown remain useful when available.
  const normalized=String(intensity ?? '').replace(/[\s_-]/g, '').toLowerCase();
  if (['active','0','interval','5'].includes(normalized)) return null;
  return phaseFromIntensity(intensity);
}

function workoutStepLookup(steps) {
  const indexed = new Map();
  for (let i=0;i<steps.length;i++) {
    // Array position is not evidence of an actual FIT message index.
    const index = steps[i]?.messageIndex;
    if (Number.isSafeInteger(index) && index>=0 && !indexed.has(index)) indexed.set(index, steps[i]);
  }
  return indexed;
}

/**
 * Privacy-preserving summary. Inputs are in-memory SDK messages (e.g.
 * lapMesgs, recordMesgs, workoutStepMesgs). The return value deliberately
 * omits timestamp, startTime, GPS, speed/distance time-series and activity IDs.
 *
 * Pace is computed from timer seconds and metres, or FIT enhancedAvgSpeed /
 * avgSpeed (m/s). Elapsed time is never substituted for timer time.
 */
export function analyseDecodedFit(messages) {
  if (!messages || typeof messages !== 'object') throw new TypeError('FIT-meddelanden saknas');
  const laps = asArray(messages, 'lapMesgs');
  const records = asArray(messages, 'recordMesgs');
  const steps = asArray(messages, 'workoutStepMesgs');
  if (laps.length > 20000 || records.length > 100000 || steps.length > 2000)
    throw new RangeError('För många FIT-meddelanden');
  const stepIndex = workoutStepLookup(steps);
  let linkedLaps=0;
  let conflictingLaps=0;
  const segments = laps.map((lap, i) => {
    const explicitStepIndex = readNumber(lap, 'wktStepIndex');
    const step = Number.isSafeInteger(explicitStepIndex) && explicitStepIndex >= 0
      ? stepIndex.get(explicitStepIndex) : undefined;
    const stepPhase = step ? phaseFromIntensity(step.intensity) : null;
    const lapPhase = lapExplicitPhase(lap.intensity);
    if (step) linkedLaps++;
    // Conflicting explicit fields must not silently become 'verified'.
    const conflict = Boolean(stepPhase && lapPhase && stepPhase !== lapPhase);
    if (conflict) conflictingLaps++;
    const phase = conflict ? 'oklassificerad' : (stepPhase ?? lapPhase ?? 'oklassificerad');
    const classificationSource = conflict ? 'motstridiga_fit_falt' : stepPhase ? 'fit_workout_step'
      : lapPhase ? 'fit_lap_intensity' : 'saknas';
    const distanceMeters = readNumber(lap, 'totalDistance');
    const timerSeconds = readNumber(lap, 'totalTimerTime');
    const speed = readNumber(lap, 'enhancedAvgSpeed', 'avgSpeed');
    const pace = positive(distanceMeters) && positive(timerSeconds)
      ? timerSeconds * 1000 / distanceMeters
      : positive(speed) ? 1000/speed : null;
    const hr = readNumber(lap, 'avgHeartRate');
    const power = readNumber(lap, 'avgPower');
    const cadence = readNumber(lap, 'avgRunningCadence', 'avgCadence');
    return {
      varv:i+1, phase, classificationSource,
      timerSeconds: positive(timerSeconds) ? rounded(timerSeconds, 1) : null,
      distanceMeters: positive(distanceMeters) ? rounded(distanceMeters, 1) : null,
      paceSecondsPerKm: positive(pace) ? rounded(pace, 1) : null,
      averageHeartRate: positive(hr) ? rounded(hr, 0) : null,
      averageCadence: positive(cadence) ? rounded(cadence, 1) : null,
      averagePower: positive(power) ? rounded(power, 0) : null,
      paceSource: positive(distanceMeters) && positive(timerSeconds) ? 'fit_timer_distans'
        : positive(speed) ? 'fit_medel_fart' : 'saknas',
    };
  });
  const work = segments.filter(s=>s.phase==='arbete');
  const validWorkPace = work.map(s=>s.paceSecondsPerKm).filter(positive);
  const validWorkHr = work.map(s=>s.averageHeartRate).filter(positive);
  // Prefer distance-weighted pace for complete timed segments; otherwise
  // only provide a lap-average when every classified interval has pace.
  const completeTimedWork = work.length > 0 && work.every(s => positive(s.timerSeconds) && positive(s.distanceMeters));
  const totalWorkTime = work.reduce((sum,s) => sum + (s.timerSeconds ?? 0), 0);
  const totalWorkDistance = work.reduce((sum,s) => sum + (s.distanceMeters ?? 0), 0);
  const paceMean = work.length > 0 && validWorkPace.length === work.length
    ? completeTimedWork ? (totalWorkTime * 1000 / totalWorkDistance) : safeMean(validWorkPace)
    : null;
  const paceStdDev = paceMean !== null && validWorkPace.length>=2
    ? Math.sqrt(safeMean(validWorkPace.map(v=>(v-paceMean)**2))) : null;
  const count = field => records.reduce((n,r)=>n+(finite(r?.[field])?1:0),0);
  const speedCount = records.reduce((n,r)=>n+(
    finite(r?.enhancedSpeed)||finite(r?.speed)?1:0),0);
  const channelCount = {
    puls:count('heartRate'), fart:speedCount, kadens:count('cadence'),
    effekt:count('power'), distans:count('distance'),
  };
  const unknown = segments.filter(s=>s.phase==='oklassificerad').length;
  const limitations = [];
  if (steps.length && !linkedLaps) limitations.push('Workout-steg finns, men inget varv har verifierad wktStepIndex-koppling.');
  if (steps.length && stepIndex.size===0) limitations.push('Workout-steg saknar explicit messageIndex och kan inte matchas säkert.');
  if (conflictingLaps) limitations.push(conflictingLaps + ' varv har motstridiga FIT-intensitetsfält.');
  if (unknown) limitations.push(unknown + ' varv saknar verifierad arbets-/viloklassificering.');
  if (validWorkPace.length !== work.length) limitations.push('Fart saknas för något klassificerat arbetsvarv.');
  if (!records.length) limitations.push('FIT saknar detaljerade Record-mätpunkter.');
  // HR drift requires verified comparability of pace, duration and terrain;
  // a raw first-vs-last heart-rate delta is NOT presented as aerobic drift.
  return {
    schemaVersion:1, status:unknown ? 'delvis_verifierad' : segments.length ? 'klassificerad' : 'otillracklig_data',
    dataSource:'garmin_fit_sdk',
    coverage:{varv:laps.length,matpunkter:records.length,traningssteg:steps.length,
      varvMedStegkoppling:linkedLaps, kanaler:channelCount},
    summary:{arbete:work.length, vila:segments.filter(s=>s.phase==='vila').length,
      uppvarmning:segments.filter(s=>s.phase==='uppvarmning').length,
      nedjogg:segments.filter(s=>s.phase==='nedjogg').length,
      oklassificerade:unknown,
      arbeteSnittTempoSekPerKm:paceMean===null?null:rounded(paceMean,1),
      arbeteTempoKalla:paceMean===null?'saknas':completeTimedWork?'summerad_timer_distans':'varvsmedel',
      arbeteTempoVariationProcent:paceStdDev===null||!positive(paceMean)?null:rounded(paceStdDev/paceMean*100,1),
      arbeteSnittPuls:validWorkHr.length===work.length&&work.length>0?rounded(
        work.every(s=>positive(s.timerSeconds))
          ? work.reduce((sum,s)=>sum+s.averageHeartRate*s.timerSeconds,0)/totalWorkTime
          : safeMean(validWorkHr),0):null,
    },
    segments, limitations,
    // No false conclusions based only on available metrics.
    interpretation:'Beskrivande FIT-mätning, inte automatisk bedömning av kvalitet, pulsdrift eller träningsrespons.'
  };
}
