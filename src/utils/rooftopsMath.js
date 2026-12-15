// Pure helpers for Metropolis Rooftops (no DOM / three.js, so unit-testable).

export const wrap01 = (u) => ((u % 1) + 1) % 1;

export function inZone(zone, u) {
  const span = wrap01(zone.end - zone.start);
  let d = wrap01(wrap01(u) - zone.start);
  if (d > 1 - 1e-9) d = 0;
  if (d > span) return -1;
  return span > 0 ? d / span : 0;
}
