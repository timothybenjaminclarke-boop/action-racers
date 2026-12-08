// Pure helpers for Storm Coast weather (no DOM / three.js, so unit-testable).

/** Weather for a racer on a given lap: 1 = clear, 2 = storm, 3+ = dawn. */
export function weatherForLap(lap) {
  if (lap <= 1) return 'clear';
  if (lap === 2) return 'storm';
  return 'dawn';
}

/** True if a car at (u, lat) is on the puddle. trackLen converts the puddle's metres into u. */
export function onPuddle(p, u, lat, trackLen) {
  let du = Math.abs(u - p.u);
  if (du > 0.5) du = 1 - du;
  const halfU = p.halfLen / trackLen;
  if (du > halfU) return false;
  // Elliptical footprint so the outline drawn on the road is exactly what counts
  const nu = du / halfU;
  const nl = (lat - p.lat) / p.halfW;
  return nu * nu + nl * nl <= 1;
}

/** Physics multipliers while standing in a puddle for a given weather. Null when no effect. */
export function puddleGrip(weather) {
  if (weather !== 'storm') return null;
  return { driftChargeMult: 1.8, driftSlipMult: 1.35, steerMult: 0.86 };
}

/** Dawn puddles are boost strips: seconds of pad-style boost they give. */
export function puddleBoostSec(weather) {
  return weather === 'dawn' ? 0.9 : 0;
}
