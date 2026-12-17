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
