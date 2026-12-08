// Pure beat helpers for Midnight Carnival (no DOM / three.js, so unit-testable).
// The beat grid runs on the shared race clock, so it is fair, works with music muted, and
// stays in phase for Online 2P.

export function beatSeconds(bpm) {
  return 60 / bpm;
}

/** Position inside the current beat, in [0, 1). 0 = exactly on the beat. */
export function beatPhase(t, bpm) {
  const b = beatSeconds(bpm);
  return (((t / b) % 1) + 1) % 1;
}

/** Signed seconds from the nearest beat (negative = early, positive = late). */
export function beatOffset(t, bpm) {
  const b = beatSeconds(bpm);
  const ph = beatPhase(t, bpm);
  return ph <= 0.5 ? ph * b : (ph - 1) * b;
}

/** True when t is within the beat's timing window. */
export function isOnBeat(t, beat) {
  return Math.abs(beatOffset(t, beat.bpm)) <= beat.windowSec;
}

/** Combo after a pad hit: on-beat within the gap extends the chain, anything else resets it. */
export function nextCombo(prevCombo, lastHitTime, t, beat) {
  if (!isOnBeat(t, beat)) return 0;
  if (prevCombo > 0 && t - lastHitTime <= beat.comboGapSec) return prevCombo + 1;
  return 1;
}

/** Extra boost for an on-beat hit at a given combo (0 = off-beat, no extra). */
export function beatBonus(combo) {
  if (combo <= 0) return { boostSec: 0, nitro: 0, speedMult: 1 };
  const c = Math.min(combo, 4);
  return { boostSec: 0.4 + 0.15 * c, nitro: 10 + 4 * c, speedMult: 1.06 + 0.02 * c };
}
