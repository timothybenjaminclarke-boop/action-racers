/**
 * Pure gameplay physics math helpers (unit-testable with zero Three.js/DOM state).
 */

/**
 * Computes exact wrapped forward u distance skipped during a segment portal warp
 * so totalProgress never undercounts (fixing the Galactic Warpway 4th-lap bug).
 */
export function computePortalWarpProgressBonus(currWrapped, destU) {
  let skippedU = destU - currWrapped;
  if (skippedU < -0.5) skippedU += 1;
  if (skippedU > 0 && skippedU < 0.12) return skippedU;
  return 0;
}

/**
 * Guards against backward travel past a Galactic Warpway arrival portal warping
 * the racer forward onto the next street.
 */
export function isForwardSegmentBoundaryCrossing(prevSeg, currSeg, numSegs, speed) {
  if (speed <= 0) return false;
  return currSeg === (prevSeg + 1) % numSegs;
}

/**
 * Frame-rate independent Fortress Half-Pipe pump check (rate in m/s rather than per-frame delta).
 * Equivalent to the original 0.04m/frame at 60Hz (= 2.4 m/s), now consistent at 60/120/144/240Hz.
 */
export function shouldPumpHalfPipe(prevElev, currElev, dt, speed) {
  if (speed <= 26 || dt <= 1e-5) return false;
  const descentRate = (prevElev - currElev) / dt;
  return descentRate > 2.4;
}

/**
 * Converts a 60Hz per-frame damping multiplier (e.g. 0.93 or 0.95) into a dt-independent multiplier.
 */
export function applyDtFriction(value, multAt60Hz, dt) {
  return value * Math.pow(multAt60Hz, Math.max(0, dt) * 60);
}

/**
 * Returns true if a normalized track coordinate (u, lat) lies inside any Void Pit opening.
 */
export function isInsideVoidPit(u, lat, voidPits, marginU = 0.94, marginLat = 0.3) {
  if (!voidPits || !voidPits.length) return false;
  const wrapped = ((u % 1) + 1) % 1;
  for (const pit of voidPits) {
    let du = Math.abs(wrapped - pit.u);
    if (du > 0.5) du = 1 - du;
    if (du < pit.halfU * marginU && Math.abs(lat - pit.lat) < pit.halfW - marginLat) {
      return true;
    }
  }
  return false;
}

export function didCrossFinishLine(prevU, currU, dir, ds, finishU = 0) {
  if (ds <= 0) return false;
  const eps = 1e-6;
  if (finishU < eps) {
    return dir >= 0 ? (prevU > 0.85 && currU < 0.15) : (prevU < 0.15 && currU > 0.85);
  }
  if (dir >= 0) {
    return prevU < finishU && currU >= finishU && (currU - prevU) < 0.2;
  }
  return prevU > finishU && currU <= finishU && (prevU - currU) < 0.2;
}

// ---------------------------------------------------------------------------------------------
// Car-to-car contact (weighted by driving class)

/** Contact mass per driving class: bruisers shove, drifters / speedsters get knocked about. */
export const CLASS_MASS = { heavy: 1.9, super: 1.15, allround: 1.0, speed: 0.75, drift: 0.7 };

/** Effective contact mass: the class sets the band, the car's own weight nudges it within. */
export function carMass(driveClass, weight = 1) {
  const base = CLASS_MASS[driveClass] ?? 1.0;
  const w = Number.isFinite(weight) ? weight : 1;
  return base * (0.8 + 0.2 * Math.min(2.6, Math.max(0.5, w)));
}

/** Share of a separation each car takes (lighter car moves more). Returns [shareA, shareB]. */
export function separationShares(massA, massB) {
  const ia = 1 / massA;
  const ib = 1 / massB;
  return [ia / (ia + ib), ib / (ia + ib)];
}

/**
 * Sideways impulse for a fender bump. closing = how fast the cars approach each other sideways
 * (m/s, >= 0). Returns the lateral velocity change for each car (pushing them apart).
 */
export function sideImpulse(massA, massB, closing, restitution = 0.35, minKick = 1.6) {
  const [sa, sb] = separationShares(massA, massB);
  const J = (1 + restitution) * Math.max(0, closing) + minKick * 2;
  return [J * sa, J * sb];
}

/**
 * Nose-to-tail: the faster rear car hands speed to the front car in proportion to mass.
 * Returns [newFrontSpeed, newRearSpeed].
 */
export function rearEndTransfer(frontSpeed, rearSpeed, frontMass, rearMass, efficiency = 0.6) {
  if (rearSpeed <= frontSpeed) return [frontSpeed, rearSpeed];
  const dv = rearSpeed - frontSpeed;
  const total = frontMass + rearMass;
  return [frontSpeed + dv * efficiency * (rearMass / total), rearSpeed - dv * efficiency * (frontMass / total)];
}

/** How the bump should feel: 'rub' (quiet), 'bump' (small), 'smash' (big). */
export function contactTier(strength) {
  if (strength < 5) return 'rub';
  if (strength < 13) return 'bump';
  return 'smash';
}

/**
 * A car riding a tethered arc (crossover jumps, updrafts) is in the air: no throttle, brake or
 * coast drag until it lands. It keeps the speed it took off with, so the arc plays out as a real
 * ballistic flight and the car can't be stopped or slowed in mid-air.
 */
export function inTetheredFlight(r) {
  return (r.foundryJumpIdx ?? -1) >= 0 || ((r.thermalIdx ?? -1) >= 0 && (r.airLift || 0) > 0.5);
}
