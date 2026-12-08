// Pure helpers for the Monorail Junction train (no DOM / three.js, so unit-testable).
// The timetable runs on the shared race clock, so Online 2P host and guest see the same train.

/** Seconds since the most recent departure, or -1 before the first train. */
export function timeSinceDeparture(mono, t) {
  const since = t - mono.firstDeparture;
  if (since < 0) return -1;
  return since % mono.period;
}

/** Seconds until the next departure. */
export function secondsUntilDeparture(mono, t) {
  if (t < mono.firstDeparture) return mono.firstDeparture - t;
  return mono.period - ((t - mono.firstDeparture) % mono.period);
}

/**
 * Train position along the straight, as track fractions, or null when no train is out.
 * The nose leaves the station at startU; the train is gone once its tail enters the tunnel at endU.
 */
export function trainSpan(mono, t, trackLen) {
  const since = timeSinceDeparture(mono, t);
  if (since < 0) return null;
  const noseU = mono.startU + (since * mono.speed) / trackLen;
  const tailU = noseU - mono.trainLen / trackLen;
  if (tailU > mono.endU) return null;
  return { noseU, tailU };
}

/**
 * Where a car is relative to the train: 'under' (beneath it), 'wake' (just behind it) or null.
 * Only counts inside the beam lane and on the straight.
 */
export function slipstreamZone(mono, t, trackLen, u, lat) {
  if (Math.abs(lat - mono.beamLat) > mono.laneHalfW) return null;
  if (u < mono.startU || u > mono.endU) return null;
  const span = trainSpan(mono, t, trackLen);
  if (!span) return null;
  if (u >= span.tailU && u <= Math.min(span.noseU, mono.endU)) return 'under';
  if (u >= span.tailU - mono.wakeLen / trackLen && u < span.tailU) return 'wake';
  return null;
}
