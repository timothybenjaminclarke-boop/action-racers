// Pure helpers for Updraft Canyon thermals (no DOM / three.js, so unit-testable).
// A lifted car stays tethered to the track: its height is a smooth arc over DISTANCE travelled,
// so rings placed on that arc line up at any speed and the car can never leave the road.

/** Forward progress (0..1) through a thermal's arc for a car at track position u. -1 if outside. */
export function thermalProgress(th, u) {
  let d = u - th.u;
  if (d < -0.5) d += 1;
  if (d > 0.5) d -= 1;
  if (d < 0 || d > th.spanU) return -1;
  return d / th.spanU;
}

/** Height above the road at a given arc progress (0..1): a smooth sine hump peaking at th.height. */
export function thermalHeight(th, frac) {
  if (frac <= 0 || frac >= 1) return 0;
  return th.height * Math.sin(Math.PI * frac);
}

/** Ring positions for a thermal: [{ u, lat, h, idx }] in track space. */
export function thermalRings(th) {
  return (th.rings || []).map(([frac, lat], idx) => ({
    idx,
    u: ((th.u + frac * th.spanU) % 1 + 1) % 1,
    lat,
    h: thermalHeight(th, frac),
  }));
}

/** True if a car moving from prevU to u crossed the thermal's entry line inside its catch width. */
export function entersThermal(th, prevU, u, lat) {
  if (Math.abs(lat - th.lat) > th.halfW) return false;
  let a = prevU - th.u;
  let b = u - th.u;
  if (a > 0.5) a -= 1;
  if (a < -0.5) a += 1;
  if (b > 0.5) b -= 1;
  if (b < -0.5) b += 1;
  return a < 0 && b >= 0 && b - a < 0.02;
}

/** True if a lifted car crossed a ring this frame close enough to count as flying through it. */
export function passesRing(ring, prevU, u, lat, height, latTol = 3.4, hTol = 3.6) {
  let a = prevU - ring.u;
  let b = u - ring.u;
  if (a > 0.5) a -= 1;
  if (a < -0.5) a += 1;
  if (b > 0.5) b -= 1;
  if (b < -0.5) b += 1;
  if (!(a < 0 && b >= 0 && b - a < 0.02)) return false;
  return Math.abs(lat - ring.lat) <= latTol && Math.abs(height - ring.h) <= hTol;
}
