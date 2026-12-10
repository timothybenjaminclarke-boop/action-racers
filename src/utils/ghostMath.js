// Pure helpers for the time-trial ghost (no DOM / three.js, so unit-testable).
// A recording is { v, courseId, carId, total, hz, t:[], p:[] } where every sample i holds
// time t[i] and 8 packed numbers in p: x, y, z, qx, qy, qz, qw, progress (laps, float).

export const GHOST_VERSION = 1;
export const GHOST_HZ = 10;
const STRIDE = 8;

export function createRecording(courseId, carId) {
  return { v: GHOST_VERSION, courseId, carId, total: 0, hz: GHOST_HZ, t: [], p: [], lastT: -Infinity };
}

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

/** Add a sample if enough time has passed since the last one (or if forced, e.g. at the finish). */
export function addSample(rec, t, pos, quat, progress, force = false) {
  if (!force && t - rec.lastT < 1 / rec.hz - 1e-6) return false;
  rec.lastT = t;
  rec.t.push(r2(t));
  rec.p.push(r2(pos.x), r2(pos.y), r2(pos.z), r4(quat.x), r4(quat.y), r4(quat.z), r4(quat.w), r4(progress));
  return true;
}

export function sampleCount(rec) {
  return rec ? rec.t.length : 0;
}

/** Index i such that t[i] <= time < t[i+1] (clamped), by binary search. */
export function findSegment(rec, time) {
  const t = rec.t;
  if (time <= t[0]) return 0;
  if (time >= t[t.length - 1]) return t.length - 1;
  let lo = 0;
  let hi = t.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (t[mid] <= time) lo = mid;
    else hi = mid;
  }
  return lo;
}

/**
 * Ghost pose at a race time: { x, y, z, qx, qy, qz, qw, progress, done } with linear position and
 * normalised-lerp rotation (close enough to slerp at 10 Hz, and it never flips the long way round).
 */
export function poseAt(rec, time) {
  const n = sampleCount(rec);
  if (!n) return null;
  const i = findSegment(rec, time);
  const j = Math.min(n - 1, i + 1);
  const t0 = rec.t[i];
  const t1 = rec.t[j];
  const k = j === i || t1 <= t0 ? 0 : Math.min(1, Math.max(0, (time - t0) / (t1 - t0)));
  const a = i * STRIDE;
  const b = j * STRIDE;
  const P = rec.p;
  const lerp = (o) => P[a + o] + (P[b + o] - P[a + o]) * k;
  // Keep quaternions on the same hemisphere before blending
  const dot = P[a + 3] * P[b + 3] + P[a + 4] * P[b + 4] + P[a + 5] * P[b + 5] + P[a + 6] * P[b + 6];
  const s = dot < 0 ? -1 : 1;
  let qx = P[a + 3] + (s * P[b + 3] - P[a + 3]) * k;
  let qy = P[a + 4] + (s * P[b + 4] - P[a + 4]) * k;
  let qz = P[a + 5] + (s * P[b + 5] - P[a + 5]) * k;
  let qw = P[a + 6] + (s * P[b + 6] - P[a + 6]) * k;
  const len = Math.hypot(qx, qy, qz, qw) || 1;
  qx /= len;
  qy /= len;
  qz /= len;
  qw /= len;
  return { x: lerp(0), y: lerp(1), z: lerp(2), qx, qy, qz, qw, progress: lerp(7), done: time >= rec.t[n - 1] };
}

/**
 * Time gap to the ghost: positive = you are BEHIND by that many seconds (the ghost reached your
 * current progress that long ago); negative = you are ahead. null if there is nothing to compare.
 */
export function gapSeconds(rec, time, progress) {
  const n = sampleCount(rec);
  if (n < 2) return null;
  const P = rec.p;
  const prog = (i) => P[i * STRIDE + 7];
  if (progress <= prog(0)) return null;
  // First sample where the ghost had reached this progress (progress only increases)
  let lo = 0;
  let hi = n - 1;
  if (progress > prog(hi)) return time - rec.t[hi];
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (prog(mid) < progress) lo = mid;
    else hi = mid;
  }
  const p0 = prog(lo);
  const p1 = prog(hi);
  const k = p1 > p0 ? (progress - p0) / (p1 - p0) : 0;
  const ghostTime = rec.t[lo] + (rec.t[hi] - rec.t[lo]) * k;
  return time - ghostTime;
}

/** Serialise for storage (drops the recorder-only field). */
export function toStored(rec, total) {
  return JSON.stringify({ v: rec.v, courseId: rec.courseId, carId: rec.carId, total, hz: rec.hz, t: rec.t, p: rec.p });
}

/** Parse + validate a stored ghost; null if missing or corrupt. */
export function fromStored(json, courseId) {
  try {
    const g = JSON.parse(json);
    if (!g || g.v !== GHOST_VERSION || g.courseId !== courseId) return null;
    if (!Array.isArray(g.t) || !Array.isArray(g.p) || g.t.length < 2 || g.p.length !== g.t.length * STRIDE) return null;
    if (!g.p.every(Number.isFinite) || !g.t.every(Number.isFinite)) return null;
    return g;
  } catch {
    return null;
  }
}

export const ghostStorageKey = (courseId) => `actionRacersGhost_v${GHOST_VERSION}:${courseId}`;
