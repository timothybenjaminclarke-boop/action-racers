// Pure helpers for Dreadnought Run (no DOM / three.js, so unit-testable).
// All timing runs off the shared race clock so online players see the same doors and walls.

export const wrap01 = (u) => ((u % 1) + 1) % 1;

export function du(a, b) {
  let d = wrap01(a) - wrap01(b);
  if (d > 0.5) d -= 1;
  if (d < -0.5) d += 1;
  return d;
}

export function inZone(zone, u) {
  const span = wrap01(zone.end - zone.start);
  let d = wrap01(wrap01(u) - zone.start);
  if (d > 1 - 1e-9) d = 0;
  if (d > span) return -1;
  return span > 0 ? d / span : 0;
}

function cycleTime(period, offset, time) {
  return wrap01((time - (offset || 0)) / period) * period;
}

// ---------------------------------------------------------------------------------------------
// Blast doors: { u, splitIdx, side, period, openFor, warnFor, offset }
// Timeline per cycle: open (last warnFor seconds of it = countdown lights), closing, shut,
// opening. Door move time is DOOR_MOVE seconds each way.

export const DOOR_MOVE = 0.45;

export function doorState(d, time) {
  const tc = cycleTime(d.period, d.offset, time);
  const shutEnd = d.period - DOOR_MOVE;
  if (tc < d.openFor) {
    const toClose = d.openFor - tc;
    return { phase: toClose <= d.warnFor ? 'warn' : 'open', amount: 0, secsToClose: toClose, secsToOpen: 0 };
  }
  if (tc < d.openFor + DOOR_MOVE) {
    const k = (tc - d.openFor) / DOOR_MOVE;
    return { phase: 'closing', amount: k, secsToClose: 0, secsToOpen: d.period - tc };
  }
  if (tc < shutEnd) return { phase: 'shut', amount: 1, secsToClose: 0, secsToOpen: d.period - tc };
  const k = (tc - shutEnd) / DOOR_MOVE;
  return { phase: 'opening', amount: 1 - k, secsToClose: 0, secsToOpen: d.period - tc };
}

/** The door stops cars once it is at least half shut. */
export function doorBlocks(d, time) {
  return doorState(d, time).amount >= 0.5;
}

/** Will the door be passable at `time + eta` with `margin` seconds to spare? */
export function doorOpenOnArrival(d, time, eta, margin = 0.4) {
  const s = doorState(d, time + eta);
  return s.amount < 0.5 && (s.phase === 'opening' || s.secsToClose > margin);
}

/** True when a car moving prevU -> u passed the door line this frame (forward only). */
export function crossesLine(lineU, prevU, u) {
  const a = du(prevU, lineU);
  const b = du(u, lineU);
  return a < 0 && b >= 0 && b - a < 0.02;
}

// ---------------------------------------------------------------------------------------------
// Closing trench walls: { start, end, period, offset, openFor, warnFor, closedFor, closedHalf }
// Both side walls slide in together, narrowing the road to +-closedHalf.

export const WALL_MOVE = 0.6;

export function wallState(w, time) {
  const tc = cycleTime(w.period, w.offset, time);
  const t1 = w.openFor;
  const t2 = t1 + WALL_MOVE;
  const t3 = t2 + w.closedFor;
  const t4 = t3 + WALL_MOVE;
  if (tc < t1) return { phase: t1 - tc <= w.warnFor ? 'warn' : 'open', amount: 0, secsToClose: t1 - tc };
  if (tc < t2) return { phase: 'closing', amount: (tc - t1) / WALL_MOVE, secsToClose: 0 };
  if (tc < t3) return { phase: 'closed', amount: 1, secsToClose: 0 };
  if (tc < t4) return { phase: 'opening', amount: 1 - (tc - t3) / WALL_MOVE, secsToClose: 0 };
  return { phase: 'open', amount: 0, secsToClose: w.period - tc + t1 };
}

/** Half-width of road left between the walls at this moment. */
export function wallHalfWidth(w, time, halfW) {
  const a = wallState(w, time).amount;
  return halfW + (w.closedHalf - halfW) * a;
}
