// Pure timing helpers that make powerup hits and launches feel smooth instead of abrupt
// (no three.js / DOM, so unit-testable). All operate on plain racer objects.

export const SPIN_TURNS = 2;          // a spin-out is exactly two full turns, so it ends facing forward
export const HIT_BOUNCE_SEC = 0.42;    // the car pops up and lands when hit
export const HIT_BOUNCE_HEIGHT = 1.15;
export const LAUNCH_SEC = 0.32;        // boosts ramp the car up to speed over this time
export const HIT_SPEED_KEEP = 0.72;    // a hit knocks off ~28% speed at once; the rest bleeds off smoothly

export const easeOutCubic = (t) => 1 - (1 - t) ** 3;
export const easeOutBack = (t) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
};
export const easeInBack = (t) => {
  const c1 = 1.70158;
  return (c1 + 1) * t * t * t - c1 * t * t;
};

/** Start a spin-out: eased two-turn spin, a little bounce, and an immediate partial speed loss. */
export function startSpinOut(r, duration) {
  r.spinTimer = Math.max(r.spinTimer || 0, duration);
  r.spinDuration = r.spinTimer;
  r.spinLeftPrev = r.spinTimer;
  r.spinAngle = 0;
  r.hitBounceTimer = HIT_BOUNCE_SEC;
  r.speed = (r.speed || 0) * HIT_SPEED_KEEP;
}

/** Start a launch: speed rises smoothly toward target over LAUNCH_SEC (never lowers it). */
export function startLaunch(r, targetSpeed) {
  r.launchTarget = Math.max(r.launchTarget || 0, targetSpeed);
  r.launchTimer = LAUNCH_SEC;
}

/** Advance spin, hit bounce and launch for one frame. */
export function advanceImpactFeel(r, dt) {
  if (r.spinTimer > 0) {
    // Hazards elsewhere may set spinTimer directly: a timer that grew means a fresh spin started
    if (!(r.spinDuration > 0) || r.spinTimer > (r.spinLeftPrev || 0) + 1e-6) r.spinDuration = r.spinTimer;
    r.spinTimer = Math.max(0, r.spinTimer - dt);
    r.spinLeftPrev = r.spinTimer;
    const dur = r.spinDuration;
    const p = Math.min(1, 1 - r.spinTimer / dur);
    // Fast at first, easing to a stop exactly two turns later (no snap back to straight)
    r.spinAngle = Math.PI * 2 * SPIN_TURNS * easeOutCubic(p);
    if (r.spinTimer <= 0) { r.spinAngle = 0; r.spinDuration = 0; }
  }
  if (r.hitBounceTimer > 0) {
    r.hitBounceTimer = Math.max(0, r.hitBounceTimer - dt);
    const q = 1 - r.hitBounceTimer / HIT_BOUNCE_SEC;
    r.hitLift = Math.sin(Math.PI * q) * HIT_BOUNCE_HEIGHT;
  } else {
    r.hitLift = 0;
  }
  if (r.launchTimer > 0) {
    r.launchTimer = Math.max(0, r.launchTimer - dt);
    if ((r.speed || 0) < r.launchTarget) {
      r.speed += (r.launchTarget - r.speed) * (1 - Math.exp(-dt * 14));
    }
    if (r.launchTimer <= 0) r.launchTarget = 0;
  }
}

/** Move a 0..1 visibility value toward on/off at `rate` per second. */
export function approach01(v, on, rate, dt) {
  const target = on ? 1 : 0;
  if (v < target) return Math.min(target, v + rate * dt);
  return Math.max(target, v - rate * dt);
}

/**
 * Exhaust flames burst out when boosting and shrink away when not (instead of always burning).
 * Returns { visible, rad, len } for the flame cones; r.flameAmt eases 0..1.
 */
export function exhaustFlame(r, boosting, dt) {
  const target = boosting ? 1 : 0;
  const rate = boosting ? 9 : 5; // pop out fast, die down a little slower
  r.flameAmt = approach01(r.flameAmt || 0, target === 1, rate, dt);
  const a = r.flameAmt;
  if (a <= 0.01) return { visible: false, rad: 0.001, len: 0.001 };
  const e = boosting ? easeOutBack(a) : a * a;
  const flicker = 0.85 + Math.random() * 0.3;
  return { visible: true, rad: Math.max(0.001, 1.35 * e), len: Math.max(0.001, 2.5 * e * flicker) };
}
