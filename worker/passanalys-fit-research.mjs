/**
 * Narrow, anonymous research projection. For a future authorized server-side
 * FIT check only. No raw/summarized health measurements leave this projection.
 * Does not fetch, log, store, or change any activity.
 */
export function researchCoverageOnly(analysis) {
  if (!analysis || typeof analysis !== 'object' || analysis.schemaVersion !== 1)
    throw new TypeError('Ogiltigt FIT-analysresultat');
  const count = v => Number.isSafeInteger(v) && v >= 0 && v <= 100000 ? v : 0;
  const c=analysis.coverage??{},s=analysis.summary??{},k=c.kanaler??{};
  return {
    schemaVersion:1,
    format:'FIT',
    laps:count(c.varv),records:count(c.matpunkter),workoutSteps:count(c.traningssteg),
    lapsLinkedToWorkoutStep:count(c.varvMedStegkoppling),
    classifiedLaps:{warmup:count(s.uppvarmning),work:count(s.arbete),
      recovery:count(s.vila),cooldown:count(s.nedjogg),unknown:count(s.oklassificerade)},
    recordChannelCoverage:{heartRate:count(k.puls),speed:count(k.fart),
      cadence:count(k.kadens),power:count(k.effekt),distance:count(k.distans)},
    hasUnclassifiedLaps:count(s.oklassificerade)>0,
  };
}


/**
 * Temporary research-only numerical validation against user-supplied Garmin
 * Connect reference intervals. Reference values are supplied in an
 * authenticated POST request and kept in memory only. Neither reference
 * numbers nor decoded FIT values are returned, logged or persisted:
 * only bounded, rounded differences and the pass/fail decision leave.
 *
 * The comparison is positional after selecting only explicitly step-linked
 * 'arbete' laps. Missing data or ambiguous segment mapping MUST fail closed.
 */
export function researchCompareAgainstReference(analysis, reference) {
  if (!analysis || analysis.schemaVersion !== 1 || !Array.isArray(analysis.segments))
    throw new TypeError('Ogiltigt FIT-analysresultat');
  if (!Array.isArray(reference) || reference.length < 1 || reference.length > 20)
    throw new TypeError('Ange 1–20 referensintervaller');
  const valid = value => typeof value === 'number' && Number.isFinite(value);
  for (const row of reference) {
    if (!row || typeof row !== 'object' || Array.isArray(row) ||
        !valid(row.paceSecondsPerKm) || row.paceSecondsPerKm < 120 || row.paceSecondsPerKm > 1200 ||
        !valid(row.averageHeartRate) || row.averageHeartRate < 30 || row.averageHeartRate > 230 ||
        !valid(row.timerSeconds) || row.timerSeconds < 30 || row.timerSeconds > 7200)
      throw new TypeError('Ogiltiga referensvärden');
  }
  const work = analysis.segments.filter(segment => segment.phase === 'arbete');
  const stepsVerified = work.every(segment => segment.classificationSource === 'fit_workout_step');
  if (work.length !== reference.length || !stepsVerified)
    return {schemaVersion:1, status:'not_verifiable', expectedCount:reference.length,
      measuredCount:work.length, verifiedStepLinks:stepsVerified};
  const tolerance = {paceSecondsPerKm:3,averageHeartRate:1,timerSeconds:1.5};
  const difference = (measured,expected,decimals=1) =>
    valid(measured) ? Number((measured-expected).toFixed(decimals)) : null;
  const intervals = work.map((segment,index) => {
    const expected=reference[index];
    const paceDeltaSeconds=difference(segment.paceSecondsPerKm,expected.paceSecondsPerKm);
    const heartRateDeltaBpm=difference(segment.averageHeartRate,expected.averageHeartRate,0);
    const timerDeltaSeconds=difference(segment.timerSeconds,expected.timerSeconds);
    const withinTolerance=paceDeltaSeconds!==null && heartRateDeltaBpm!==null &&
      timerDeltaSeconds!==null &&
      Math.abs(paceDeltaSeconds)<=tolerance.paceSecondsPerKm &&
      Math.abs(heartRateDeltaBpm)<=tolerance.averageHeartRate &&
      Math.abs(timerDeltaSeconds)<=tolerance.timerSeconds;
    return {
      interval:index+1,paceDeltaSeconds,heartRateDeltaBpm,timerDeltaSeconds,withinTolerance
    };
  });
  return {schemaVersion:1,status:'compared',allWithinTolerance:intervals.every(x=>x.withinTolerance),
    tolerances:tolerance,intervals};
}
