// Pure layout math for Asteroid Slalom (no DOM / three.js, so unit-testable).
//
// The lap snakes round eight small planets set on an octagon. The road runs ON each planet's
// ring: round the outside of the four outer planets (about 170°, planet on your right) and round
// the inside of the four inner ones (about 80°, planet on your left), so it weaves like a snake.
// Each ring is tilted a little, so the road climbs and dips as it goes round.
// Neighbouring rings are joined by short straight cross-tangents. Seven of them are jumps: the
// road ends, you fly the gap and land on the next planet's ring (each ring sits at its own
// height, so some jumps climb and some drop). The eighth, into the first planet, is the
// start/finish bridge.
//
// Positions are { x, y, z } in metres. u values are fractions of the lap measured along the
// dense centre line (it is fed to a Catmull-Rom spline, which follows it to within a metre).
// Turn direction s: +1 = angle increasing in the x-z plane (atan2(z, x)), -1 = decreasing.

export const RING_LAYOUT = {
  roadRadius: 90, // ring-road centre line radius around each planet
  tangentLen: 90, // length of the straight link between neighbouring rings
  stepM: 16, // spacing of the generated centre-line points
  jumpRunM: 10, // road from the end of a ring to the take-off line (and landing line to next ring)
  jumpLipM: 10, // road left after take-off before the gap (and after the gap before landing)
  jumpHeight: 5.5,
  planets: [
    // outer: the road wraps the far side; inner: it hugs the side facing the middle of the lap
    { name: 'COBALT', outer: true, y: 40, tilt: 5, tiltPhase: 0.6, r: 32, col: 0x1565c0, em: 0x082a5c, ring: 'cyan' },
    { name: 'CRIMSON', outer: false, y: 50, tilt: 3, tiltPhase: 2.1, r: 27, col: 0xd84315, em: 0x5c1406, ring: 'gold' },
    { name: 'EMERALD', outer: true, y: 38, tilt: 6, tiltPhase: 3.9, r: 34, col: 0x00897b, em: 0x003d33, ring: 'emerald' },
    { name: 'GOLDEN', outer: false, y: 48, tilt: 3, tiltPhase: 5.2, r: 26, col: 0xffb300, em: 0x664000, ring: 'crimson' },
    { name: 'VIOLET', outer: true, y: 36, tilt: 5, tiltPhase: 1.4, r: 31, col: 0x7b1fa2, em: 0x33004d, ring: 'cyan' },
    { name: 'GLACIER', outer: false, y: 47, tilt: 3, tiltPhase: 4.4, r: 28, col: 0x4fc3f7, em: 0x0d3c55, ring: 'gold' },
    { name: 'RUST', outer: true, y: 37, tilt: 6, tiltPhase: 2.8, r: 30, col: 0x8d4b2a, em: 0x3a1a0a, ring: 'emerald' },
    { name: 'NEBULA', outer: false, y: 49, tilt: 3, tiltPhase: 0.2, r: 27, col: 0xec407a, em: 0x5c0f2c, ring: 'crimson' },
  ],
};

/** Radius of the circle the planet centres sit on, so neighbours' cross-tangents are tangentLen long. */
export function ringCircleRadius(L = RING_LAYOUT) {
  const D = Math.sqrt(L.tangentLen * L.tangentLen + 4 * L.roadRadius * L.roadRadius);
  return D / (2 * Math.sin(Math.PI / L.planets.length));
}

const TAU = Math.PI * 2;
const smooth = (t) => t * t * (3 - 2 * t);

/** Height of ring i's road at polar angle theta round its planet. */
function ringY(pl, theta) {
  return pl.y + pl.tilt * Math.sin(theta - pl.tiltPhase);
}

/**
 * Internal (crossing) tangent from circle A to circle B, both radius rho, travelled with turn
 * direction sA on A (+1 = anticlockwise seen from above, -1 = clockwise) and -sA on B.
 * Returns the tangent points and the travel direction (all in the x/z plane).
 */
export function crossTangent(ca, cb, rho, sA) {
  const dx = cb.x - ca.x;
  const dz = cb.z - ca.z;
  const D = Math.hypot(dx, dz);
  const base = Math.atan2(dz, dx);
  const alpha = Math.acos((2 * rho) / D);
  const len = Math.sqrt(D * D - 4 * rho * rho);
  for (const sgn of [1, -1]) {
    const a = base + sgn * alpha;
    const ta = { x: ca.x + rho * Math.cos(a), z: ca.z + rho * Math.sin(a) };
    const dir = { x: -Math.sin(a) * sA, z: Math.cos(a) * sA };
    const tb = { x: ta.x + dir.x * len, z: ta.z + dir.z * len };
    if (Math.abs(Math.hypot(tb.x - cb.x, tb.z - cb.z) - rho) < 1e-6 && dir.x * dx + dir.z * dz > 0) {
      return { ta, tb, dir, len, angA: a, angB: Math.atan2(tb.z - cb.z, tb.x - cb.x) };
    }
  }
  throw new Error('no cross tangent');
}

/**
 * Build the whole lap. Returns { points, planets, arcs, jumps, length }:
 *  points  dense centre line, starting at the middle of the start/finish bridge
 *  planets [{ ...def, x, y, z, s, arc: { start, end } }]  (s: turn direction on its ring)
 *  jumps   [{ takeoffU, landU, height, gapStart, gapEnd }]
 */
export function buildRingLayout(L = RING_LAYOUT) {
  const n = L.planets.length;
  const rho = L.roadRadius;
  const R = ringCircleRadius(L);
  // Planet i at angle i/n of a turn; the lap visits them in order (angle increasing)
  const planets = L.planets.map((def, i) => {
    const ang = (i / n) * TAU;
    return { ...def, x: R * Math.cos(ang), y: def.y, z: R * Math.sin(ang), s: def.outer ? 1 : -1 };
  });
  const tangents = planets.map((pa, i) => crossTangent(pa, planets[(i + 1) % n], rho, pa.s));

  // Lay the course out as pieces: tangent (i-1 -> i), then arc round planet i
  const pieces = [];
  for (let i = 0; i < n; i++) {
    const tIn = tangents[(i + n - 1) % n];
    const tOut = tangents[i];
    const pl = planets[i];
    let a0 = tIn.angB;
    let a1 = tOut.angA;
    // sweep in the planet's turn direction
    let sweep = (a1 - a0) * pl.s;
    while (sweep <= 0) sweep += TAU;
    while (sweep > TAU) sweep -= TAU;
    pieces.push({ kind: 'tangent', from: (i + n - 1) % n, to: i, t: tIn });
    pieces.push({ kind: 'arc', planet: i, a0, sweep, len: sweep * rho });
  }
  // Start in the middle of the link into planet 0 (the start/finish bridge, never a jump)
  const raw = [];
  const pushPt = (x, y, z, tag) => raw.push({ x, y, z, tag });
  const tangentPoint = (t, k, yA, yB) => {
    const f = k / t.len;
    // Height change is eased so the take-off and landing runs stay level with their rings
    return { x: t.ta.x + t.dir.x * t.len * f, y: yA + (yB - yA) * smooth(f), z: t.ta.z + t.dir.z * t.len * f };
  };
  const order = pieces;
  const first = order[0]; // link from the last planet into planet 0
  const yOf = (pi, ang) => ringY(planets[pi], ang);
  const tangentY = (pc) => [yOf(pc.from, pc.t.angA), yOf(pc.to, pc.t.angB)];

  // second half of the start bridge
  {
    const [yA, yB] = tangentY(first);
    const steps = Math.max(2, Math.round(first.t.len / L.stepM));
    for (let k = Math.ceil(steps / 2); k < steps; k++) {
      const p = tangentPoint(first.t, (k / steps) * first.t.len, yA, yB);
      pushPt(p.x, p.y, p.z, 'bridge');
    }
  }
  const tangentMarks = []; // [index in raw where tangent begins, piece]
  for (let k = 1; k < order.length; k++) {
    const pc = order[k];
    if (pc.kind === 'arc') {
      const pl = planets[pc.planet];
      const steps = Math.max(3, Math.round(pc.len / L.stepM));
      const startIdx = raw.length;
      for (let m = 0; m < steps; m++) {
        const a = pc.a0 + pl.s * pc.sweep * (m / steps);
        pushPt(pl.x + rho * Math.cos(a), ringY(pl, a), pl.z + rho * Math.sin(a), `arc${pc.planet}`);
      }
      pc.rawStart = startIdx;
    } else {
      const [yA, yB] = tangentY(pc);
      const steps = Math.max(2, Math.round(pc.t.len / L.stepM));
      tangentMarks.push({ idx: raw.length, pc });
      for (let m = 0; m < steps; m++) {
        const p = tangentPoint(pc.t, (m / steps) * pc.t.len, yA, yB);
        pushPt(p.x, p.y, p.z, `tan${pc.to}`);
      }
    }
  }
  // first half of the start bridge closes the loop
  {
    const [yA, yB] = tangentY(first);
    const steps = Math.max(2, Math.round(first.t.len / L.stepM));
    for (let k = 0; k < Math.ceil(steps / 2); k++) {
      const p = tangentPoint(first.t, (k / steps) * first.t.len, yA, yB);
      pushPt(p.x, p.y, p.z, 'bridge');
    }
  }

  // Cumulative distance along the closed polyline -> u
  const cum = [0];
  for (let k = 1; k <= raw.length; k++) {
    const a = raw[k - 1];
    const b = raw[k % raw.length];
    cum.push(cum[k - 1] + Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z));
  }
  const length = cum[raw.length];
  const uAt = (idx) => cum[idx] / length;

  planets.forEach((pl, i) => {
    const pc = order.find((q) => q.kind === 'arc' && q.planet === i);
    const startU = uAt(pc.rawStart);
    pl.arc = { start: startU, end: startU + pc.len / length };
  });

  const jumps = tangentMarks.map(({ idx, pc }) => {
    const t0 = uAt(idx);
    const span = pc.t.len / length;
    const run = L.jumpRunM / length;
    const lip = L.jumpLipM / length;
    const takeoffU = t0 + run;
    const landU = t0 + span - run;
    return {
      takeoffU: +takeoffU.toFixed(4),
      landU: +landU.toFixed(4),
      height: L.jumpHeight,
      gapStart: +(takeoffU + lip).toFixed(4),
      gapEnd: +(landU - lip).toFixed(4),
      from: pc.from,
      to: pc.to,
    };
  });

  return { points: raw.map(({ x, y, z }) => ({ x, y, z })), planets, jumps, length, tangentLength: tangents[0].len };
}
