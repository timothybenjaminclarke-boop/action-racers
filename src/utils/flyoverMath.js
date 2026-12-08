// Pure shot planning for the pre-race flyover (no three.js / DOM, so it is unit-testable).

export const easeInOut = (t) => t * t * (3 - 2 * t);

const wrap01 = (u) => ((u % 1) + 1) % 1;

/**
 * Signature moments for a course, most interesting first. Hand-picked `course.flyoverShots` win;
 * otherwise they come from the course's own features (black hole, drawbridge, monorail, updrafts,
 * corkscrews, splits).
 */
export function signatureShots(course) {
  if (Array.isArray(course.flyoverShots) && course.flyoverShots.length) {
    return course.flyoverShots.map((s) => ({ ...s, u: s.u !== undefined ? wrap01(s.u) : s.u }));
  }
  const out = [];
  const bh = course.spiralBlackHole;
  if (bh) {
    out.push({ kind: 'orbit', center: { x: bh.x, y: bh.y, z: bh.z }, radius: (bh.coreRadius || 34) * 5.2, height: 46, sweep: 1.3 });
  }
  if (course.drawbridge) out.push({ kind: 'side', u: wrap01(course.drawbridge.gapU - 0.035), side: 1 });
  if (course.monorail) out.push({ kind: 'side', u: wrap01(course.monorail.startU + 0.02), side: 1 });
  if (course.thermals && course.thermals.length) out.push({ kind: 'side', u: wrap01(course.thermals[0].u - 0.012), side: -1 });
  if (course.corkscrewTwistZones && course.corkscrewTwistZones.length) {
    out.push({ kind: 'chase', u: wrap01(course.corkscrewTwistZones[0].start + 0.01) });
  }
  if (course.splits && course.splits.length) out.push({ kind: 'chase', u: wrap01(course.splits[0].start - 0.012) });
  if (course.halfPipeZones && course.halfPipeZones.length) {
    out.push({ kind: 'side', u: wrap01(course.halfPipeZones[0].start + 0.01), side: 1 });
  }
  // Signature hazards: show one from the middle of the lap (more variety than the first one)
  const hazardKeys = ['solarBeams', 'grappleAnchors', 'lavaGeysers', 'lightningGates', 'windZones', 'driftZones', 'orbitalStrikes', 'kryptoniteFissures'];
  hazardKeys.forEach((k, n) => {
    const list = course[k];
    if (!Array.isArray(list) || !list.length) return;
    const item = list[Math.floor(list.length / 2)];
    const u = item.u ?? item.start;
    if (typeof u === 'number') out.push({ kind: n % 2 ? 'side' : 'chase', u: wrap01(u - 0.01), side: n % 4 < 2 ? 1 : -1 });
  });
  return out;
}

/** Crane over the grid, then two signature shots (fallbacks fill in mid-lap views). ~7.4 s total. */
export function flyoverShotPlan(course) {
  const startU = wrap01(course.finishU || 0);
  const plan = [{ kind: 'crane', u: startU, dur: 2.6 }];
  const sig = signatureShots(course);
  const fallbacks = [{ kind: 'chase', u: wrap01(startU + 0.3) }, { kind: 'side', u: wrap01(startU + 0.62), side: -1 }];
  for (const s of [...sig, ...fallbacks]) {
    if (plan.length >= 3) break;
    // Skip a second shot of nearly the same stretch of road
    if (s.u !== undefined && plan.some((p) => p.kind !== 'crane' && p.u !== undefined && Math.min(Math.abs(p.u - s.u), 1 - Math.abs(p.u - s.u)) < 0.06)) continue;
    plan.push({ dur: 2.4, ...s });
  }
  return plan;
}
