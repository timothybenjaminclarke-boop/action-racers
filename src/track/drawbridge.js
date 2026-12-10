import * as THREE from 'three';
import { PALETTE } from '../config/constants.js';
import { state, isLocalHumanRacer, isAnyHumanRacer } from '../state/gameState.js';
import { worldGroup, attachInkOutline, toonMat } from '../rendering/scene.js';
import { createDrawbridgeClockTexture } from '../rendering/textures.js';
import { getRoadDeckInfo, sampleTrack, makeTrackQuaternion } from './trackEngine.js';
import {
  bridgeCycleTime,
  bridgeCycleIndex,
  bollardAmount,
  isEntryBlocked,
  bridgePhase,
  secondsUntilClose,
  secondsUntilOpen,
  funnelMinLat,
} from '../utils/drawbridgeTiming.js';

// =====================================================================================
// CLOCKTOWER HARBOUR DRAWBRIDGE
// A timed bascule bridge on the left (high) fork of the canal split. When the clocktower runs
// out of green: amber lights + bells, then striped bollards rise diagonally across the left lane
// and funnel traffic onto the low quay road. The bridge leaves only lift once nobody is on them,
// so a car can never be caught on a rising leaf. Everything keys off the shared race clock.
// =====================================================================================

// Bollard line ends well right of centre so funnelled cars land in the middle of the quay road,
// not hugging the open inner edge between the two forks
const DIVIDER_LAT = 4.5;
const SPLIT_EDGE_CLEARANCE = 5.0;
const LEAF_MAX_ANGLE = 1.2; // ~69 degrees
const _q = new THREE.Quaternion();

let _clockTexCache = null;

function deckAt(u, side) {
  const info = getRoadDeckInfo(u);
  if (info.isSplit && info.rightDeck) return side < 0 ? info.leftDeck : info.rightDeck;
  return info.leftDeck;
}

function framePoint(u, lat, lift = 0) {
  const f = sampleTrack(u);
  const elev = deckAt(u, lat).elev;
  return f.pos.clone().addScaledVector(f.right, lat).addScaledVector(f.up, elev + lift);
}

export function buildDrawbridge(course) {
  state.courseFeatures.drawbridge = null;
  const db = course.drawbridge;
  if (!db) return;
  const halfW = course.width * 0.5;

  const stripeYellow = toonMat(PALETTE.yellow);
  const stripeInk = toonMat(0x05070f);
  const redLampMat = new THREE.MeshBasicMaterial({ color: PALETTE.crimson });
  const ironMat = toonMat(0x232331);
  const brickMat = toonMat(0x8a4b3a);
  const stoneMat = toonMat(0xcfc4b3);
  const warmMat = new THREE.MeshBasicMaterial({ color: 0xffc46b });

  // --- Pop-up bollards: diagonal funnel line, then a short divider before the fork ----------
  const bollards = [];
  const bollardLampMats = [];
  const makeBollard = (u, lat) => {
    const f = sampleTrack(u);
    const g = new THREE.Group();
    g.position.copy(framePoint(u, lat));
    g.quaternion.copy(makeTrackQuaternion(f));
    const inner = new THREE.Group();
    for (let k = 0; k < 4; k++) {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.6, 10), k % 2 === 0 ? stripeYellow : stripeInk);
      band.position.y = 0.3 + k * 0.6;
      inner.add(band);
    }
    const lampMat = redLampMat.clone();
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.45, 8, 6), lampMat);
    lamp.position.y = 2.65;
    inner.add(lamp);
    inner.scale.set(1, 0.02, 1);
    inner.visible = false;
    g.add(inner);
    worldGroup.add(g);
    bollards.push(inner);
    bollardLampMats.push(lampMat);
  };
  const FUNNEL_COUNT = 9;
  for (let k = 0; k <= FUNNEL_COUNT; k++) {
    const u = db.funnelStartU + (db.armU - db.funnelStartU) * (k / FUNNEL_COUNT);
    makeBollard(u, funnelMinLat(db, u, halfW, DIVIDER_LAT) - 1.4);
  }
  const sp = course.splits[db.splitIdx];
  for (let k = 1; k <= 3; k++) {
    makeBollard(db.armU + (sp.start - db.armU) * (k / 3.2), DIVIDER_LAT - 1.4);
  }

  // --- Overhead signal gantry before the funnel: green / amber / red over the bridge lane ----
  const signalU = db.funnelStartU - 0.008;
  const lamps = {};
  {
    const f = sampleTrack(signalU);
    const g = new THREE.Group();
    g.position.copy(f.pos);
    g.quaternion.copy(makeTrackQuaternion(f));
    [-1, 1].forEach((side) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(1.0, 13, 1.0), ironMat);
      post.position.set(side * (halfW + 1.6), 6.5, 0);
      attachInkOutline(post, 0.12);
      g.add(post);
    });
    const beam = new THREE.Mesh(new THREE.BoxGeometry(course.width + 4.2, 1.4, 1.2), ironMat);
    beam.position.set(0, 12.6, 0);
    attachInkOutline(beam, 0.12);
    g.add(beam);
    // Signal head over the LEFT (bridge) lane. Local +x is the left side of the road.
    const head = new THREE.Mesh(new THREE.BoxGeometry(3.4, 8.6, 1.6), stripeInk);
    head.position.set(halfW * 0.5, 8.0, 0);
    g.add(head);
    [['red', PALETTE.crimson, 2.7], ['amber', 0xffb300, 0], ['green', 0x00e676, -2.7]].forEach(([key, color, dy]) => {
      const mat = new THREE.MeshBasicMaterial({ color });
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(1.15, 12, 8), mat);
      lamp.position.set(halfW * 0.5, 8.0 + dy, -0.9);
      g.add(lamp);
      lamps[key] = { mat, on: new THREE.Color(color), off: new THREE.Color(color).multiplyScalar(0.16) };
    });
    worldGroup.add(g);
  }

  // --- Bascule bridge leaves over the canal gap (plus stone piers with lamps) ----------------
  const leaves = [];
  const h0 = db.gapU - db.gapHalfU;
  const h1 = db.gapU + db.gapHalfU;
  const p0 = framePoint(h0, deckAt(h0, -1).center);
  const p1 = framePoint(h1, deckAt(h1, -1).center);
  const leafLen = p0.distanceTo(p1) * 0.5 + 0.4;
  [[h0, 1], [h1, -1]].forEach(([hu, towardMid]) => {
    const f = sampleTrack(hu);
    const dk = deckAt(hu, -1);
    const deckW = dk.max - dk.min;
    const pivot = new THREE.Group();
    pivot.position.copy(f.pos).addScaledVector(f.right, dk.center).addScaledVector(f.up, dk.elev);
    // Aim the leaf along the chord toward the gap centre so both halves meet cleanly
    const target = framePoint(db.gapU, deckAt(db.gapU, -1).center);
    const fwd = target.clone().sub(pivot.position).normalize();
    const right = new THREE.Vector3().crossVectors(fwd, f.up).normalize();
    const up = new THREE.Vector3().crossVectors(right, fwd).normalize();
    pivot.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right.clone().negate(), up, fwd));
    const deck = new THREE.Mesh(new THREE.BoxGeometry(deckW, 2.0, leafLen), toonMat(0x4a3f4f));
    deck.position.set(0, -1.0, leafLen * 0.5);
    attachInkOutline(deck, 0.14);
    const top = new THREE.Mesh(new THREE.BoxGeometry(deckW - 1.2, 0.12, leafLen - 0.8), toonMat(0x2a2530));
    top.position.set(0, 0.04, leafLen * 0.5);
    const centerLine = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.14, leafLen * 0.8), warmMat);
    centerLine.position.set(0, 0.1, leafLen * 0.5);
    pivot.add(deck, top, centerLine);
    [-1, 1].forEach((side) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.3, leafLen), ironMat);
      rail.position.set(side * (deckW * 0.5 - 0.2), 0.65, leafLen * 0.5);
      pivot.add(rail);
    });
    worldGroup.add(pivot);
    leaves.push({ pivot, baseQuat: pivot.quaternion.clone(), right: right.clone(), towardMid });

    // Stone piers on both sides of the hinge, down to the water, with warm lamps on top
    [dk.min - 1.6, dk.max + 1.6].forEach((lat) => {
      const pierTop = f.pos.clone().addScaledVector(f.right, lat).addScaledVector(f.up, dk.elev);
      const height = pierTop.y - 4 + 12;
      const pier = new THREE.Mesh(new THREE.BoxGeometry(3.6, height, 3.6), stoneMat);
      pier.position.set(pierTop.x, 4 + height * 0.5, pierTop.z);
      attachInkOutline(pier, 0.2);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(1.0, 10, 8), warmMat);
      lamp.position.set(pierTop.x, 4 + height + 1.0, pierTop.z);
      worldGroup.add(pier, lamp);
    });
  });

  // --- Clocktower beside the approach, face toward oncoming traffic --------------------------
  let hand = null;
  {
    const fu = db.funnelStartU - 0.02;
    const f = sampleTrack(fu);
    const base = f.pos.clone().addScaledVector(f.right, -(halfW + 34));
    const towerH = 74;
    const g = new THREE.Group();
    g.position.set(base.x, 4, base.z);
    // Square the tower to the road so the clock face sits flush on its front wall
    const towardFlat = f.tan.clone().setY(0).normalize().negate();
    g.rotation.y = Math.atan2(towardFlat.x, towardFlat.z);
    const body = new THREE.Mesh(new THREE.BoxGeometry(16, towerH, 16), brickMat);
    body.position.y = towerH * 0.5;
    attachInkOutline(body, 0.4);
    const cornice = new THREE.Mesh(new THREE.BoxGeometry(19, 2.4, 19), stoneMat);
    cornice.position.y = towerH;
    const spire = new THREE.Mesh(new THREE.ConeGeometry(11, 20, 4), toonMat(0x2f5d50));
    spire.position.y = towerH + 11;
    spire.rotation.y = Math.PI / 4;
    attachInkOutline(spire, 0.3);
    g.add(body, cornice, spire);
    worldGroup.add(g);

    if (!_clockTexCache) {
      _clockTexCache = createDrawbridgeClockTexture(db);
      _clockTexCache.userData = { shared: true };
    }
    const faceY = 4 + towerH - 16;
    const facePos = new THREE.Vector3(base.x, faceY, base.z);
    // Face the oncoming cars: offset toward them (against the direction of travel)
    const toward = f.tan.clone().setY(0).normalize().negate();
    facePos.addScaledVector(toward, 8.2);
    const face = new THREE.Mesh(new THREE.CircleGeometry(9.5, 40), new THREE.MeshBasicMaterial({ map: _clockTexCache }));
    face.position.copy(facePos);
    face.lookAt(facePos.clone().add(toward));
    const rim = new THREE.Mesh(new THREE.TorusGeometry(9.7, 0.6, 8, 40), stoneMat);
    rim.position.copy(facePos);
    rim.quaternion.copy(face.quaternion);
    const handPivot = new THREE.Group();
    handPivot.position.copy(facePos).addScaledVector(toward, 0.15);
    handPivot.quaternion.copy(face.quaternion);
    // Spin group in the face's own plane, so rotation.z is a clean clock sweep
    const handSpin = new THREE.Group();
    const handMesh = new THREE.Mesh(new THREE.BoxGeometry(0.9, 7.6, 0.3), stripeInk);
    handMesh.position.y = 3.4;
    const hub = new THREE.Mesh(new THREE.CircleGeometry(1.2, 16), stripeInk);
    handSpin.add(handMesh, hub);
    handPivot.add(handSpin);
    worldGroup.add(face, rim, handPivot);
    hand = handSpin;
  }

  state.courseFeatures.drawbridge = {
    def: db,
    halfW,
    bollards,
    bollardLampMats,
    lamps,
    leaves,
    hand,
    leafAmount: 0,
    leafRaiseStart: null,
    raiseCycle: -1,
    lastTime: -Infinity,
    lastPhase: 'open',
    bellCycle: -1,
    exempt: new Set(),
  };
}

// Counts every car that is exempt from the bollards (from the funnel start), so the leaves never
// lift under a car that's still on its way to the gap
function isOnBridgeStretch(db, r) {
  return r.lat < 0 && r.u >= db.funnelStartU && r.u <= db.gapU + db.gapHalfU + 0.003;
}

/** Animate the bridge and steer AI. Call once per frame with the shared race clock. */
export function updateDrawbridge(dt, time) {
  const B = state.courseFeatures.drawbridge;
  if (!B) return;
  const db = B.def;
  if (time < B.lastTime) {
    // Race restarted: reset per-race runtime state
    B.leafAmount = 0;
    B.leafRaiseStart = null;
    B.raiseCycle = -1;
    B.bellCycle = -1;
    B.exempt.clear();
    B.lastPhase = 'open';
  }
  B.lastTime = time;
  const tc = bridgeCycleTime(db, time);
  const cycle = bridgeCycleIndex(db, time);
  const phase = bridgePhase(db, tc);
  const bAmt = bollardAmount(db, tc);
  const blocked = isEntryBlocked(db, tc);

  // Exempt cars already committed to the bridge lane when the bollards come up (no teleporting)
  if (blocked && !B.wasBlocked) {
    B.exempt.clear();
    for (const r of state.racers) {
      const minLat = funnelMinLat(db, r.u, B.halfW, DIVIDER_LAT);
      if (minLat !== -Infinity && r.lat < minLat - 0.5) B.exempt.add(r);
      if (r.u > db.gateEndU && r.u < db.gapU + db.gapHalfU + 0.003 && r.lat < 0) B.exempt.add(r);
    }
  }
  if (!blocked) B.exempt.clear();
  B.wasBlocked = blocked;

  // Bollards rise/fall; their red tops blink while up
  const blink = (Math.floor(time * 3) % 2) === 0;
  B.bollards.forEach((b, k) => {
    b.visible = bAmt > 0.02;
    b.scale.y = Math.max(0.02, bAmt);
    B.bollardLampMats[k].color.setHex(blink ? PALETTE.crimson : 0x5a0a14);
  });

  // Signal gantry
  const setLamp = (key, on) => B.lamps[key].mat.color.copy(on ? B.lamps[key].on : B.lamps[key].off);
  setLamp('green', phase === 'open');
  setLamp('amber', phase === 'warning' && blink);
  setLamp('red', phase === 'closing' || phase === 'closed' || phase === 'opening');

  // Clock hand sweeps once per cycle (clockwise from 12)
  if (B.hand) B.hand.rotation.z = -(tc / db.period) * Math.PI * 2;

  // Bridge leaves: lift only when nobody is on the bridge stretch
  const latestStart = db.leavesDownAt - db.leafMoveDur;
  if (tc >= db.leavesUpAt && tc < latestStart && B.raiseCycle !== cycle && B.leafRaiseStart === null) {
    const occupied = state.racers.some((r) => r.recoveryState === 'none' && isOnBridgeStretch(db, r));
    if (!occupied) {
      B.leafRaiseStart = tc;
      B.raiseCycle = cycle;
    }
  }
  let leafTarget = 0;
  if (B.leafRaiseStart !== null) {
    if (tc >= B.leafRaiseStart && tc < db.leavesDownAt) {
      leafTarget = Math.min(1, (tc - B.leafRaiseStart) / db.leafMoveDur);
    } else if (tc >= db.leavesDownAt && tc < db.leavesDownAt + db.leafMoveDur) {
      leafTarget = 1 - (tc - db.leavesDownAt) / db.leafMoveDur;
    } else {
      leafTarget = 0;
      if (tc >= db.leavesDownAt + db.leafMoveDur || tc < B.leafRaiseStart) B.leafRaiseStart = null;
    }
  }
  B.leafAmount = leafTarget;
  const eased = leafTarget * leafTarget * (3 - 2 * leafTarget);
  for (const leaf of B.leaves) {
    _q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -eased * LEAF_MAX_ANGLE);
    leaf.pivot.quaternion.copy(leaf.baseQuat).multiply(_q);
  }

  // Warning bell + caption for local players approaching the fork
  if (phase === 'warning' && B.bellCycle !== cycle) {
    B.bellCycle = cycle;
    B.bellPending = true;
  }
  B.lastPhase = phase;

  // AI: while there's comfortably time to cross, most rivals go for the boost-pad bridge;
  // once the warning starts, nobody new chooses it
  if (phase === 'open' && secondsUntilClose(db, tc) > 3) {
    for (const r of state.racers) {
      if (isAnyHumanRacer(r)) continue;
      const approaching = r.u > db.funnelStartU - 0.07 && r.u < db.funnelStartU;
      if (approaching && r.dbChoiceCycle !== cycle) {
        r.dbChoiceCycle = cycle;
        r.aiSplitChoice = Math.random() < 0.7 ? -1 : 1;
        r.aiSplitHold = 4; // keep this choice; the generic lane shuffle must not undo it
      }
    }
  }
  if (phase !== 'open') {
    for (const r of state.racers) {
      if (isAnyHumanRacer(r) || B.exempt.has(r)) continue;
      if (r.u > db.funnelStartU - 0.07 && r.u < db.gateEndU) {
        r.aiSplitChoice = 1;
        if (r.u < db.gateEndU) r.aiTargetLat = Math.max(r.aiTargetLat || 0, DIVIDER_LAT + 3);
      }
    }
  }
}

/**
 * Per-racer: keep cars out of the bridge lane while the bollards are up (a soft funnel that
 * scrubs a little speed, never a dead stop). Returns true if the car was pushed this frame.
 */
export function applyDrawbridgeToRacer(r, dt, onFirstPush) {
  const B = state.courseFeatures.drawbridge;
  if (!B || (r.dir || 1) !== 1) return false;
  const db = B.def;
  const tc = bridgeCycleTime(db, state.raceElapsed);
  if (!isEntryBlocked(db, tc) || B.exempt.has(r)) return false;
  let minLat = funnelMinLat(db, r.u, B.halfW, DIVIDER_LAT);
  if (minLat === -Infinity) return false;
  const info = getRoadDeckInfo(r.u);
  if (info.isSplit && info.rightDeck) minLat = Math.max(minLat, info.rightDeck.min + SPLIT_EDGE_CLEARANCE);
  if (r.lat >= minLat) return false;
  const penetration = minLat - r.lat;
  r.lat = minLat;
  if ((r.latVel || 0) < 0) r.latVel = 0;
  // Like sliding along a wall: straighten the car so it isn't left pointing into the barrier
  // (otherwise it would steer straight into the fork gap the moment the guide ends)
  if ((r.relYaw || 0) < 0) r.relYaw = 0;
  // Only a real shove costs speed; resting against the guide line is free
  r.speed *= 1 - Math.min(0.05, penetration * 0.02);
  if (onFirstPush && r.dbPushCycle !== bridgeCycleIndex(db, state.raceElapsed)) {
    r.dbPushCycle = bridgeCycleIndex(db, state.raceElapsed);
    onFirstPush(r);
  }
  return true;
}

/** True while the bridge fork is closed, so a rescue must not land a car on it. */
export function drawbridgeBlocksLeftDeck(u) {
  const B = state.courseFeatures.drawbridge;
  if (!B) return false;
  const db = B.def;
  const sp = state.currentCourse?.splits?.[db.splitIdx];
  if (!sp) return false;
  const w = ((u % 1) + 1) % 1;
  if (w < db.funnelStartU || w > sp.end) return false;
  const tc = bridgeCycleTime(db, state.raceElapsed);
  return bollardAmount(db, tc) > 0 || B.leafAmount > 0 || bridgePhase(db, tc) === 'warning';
}

/** Pops a pending once-per-cycle warning (bells/caption) for the caller to present. */
export function takeDrawbridgeWarning() {
  const B = state.courseFeatures.drawbridge;
  if (!B || !B.bellPending) return false;
  B.bellPending = false;
  return true;
}

/** HUD pill info for the current race clock. */
export function getDrawbridgeHud() {
  const B = state.courseFeatures.drawbridge;
  if (!B) return null;
  const db = B.def;
  const tc = bridgeCycleTime(db, state.raceElapsed);
  const phase = bridgePhase(db, tc);
  // Bar = share of the whole open window left (reopen -> wrap -> close), always within 0..1
  const openWindow = db.period - (db.armUpAt + db.armMoveDur) + db.armDownAt;
  const frac = Math.max(0, Math.min(1, secondsUntilClose(db, tc) / openWindow));
  if (phase === 'open') {
    return { val: `BRIDGE OPEN ${Math.ceil(secondsUntilClose(db, tc))}s`, hot: true, warn: false, frac };
  }
  if (phase === 'warning') {
    return { val: 'BRIDGE LIFTING!', hot: false, warn: true, frac };
  }
  return { val: `QUAY ROAD • ${Math.ceil(secondsUntilOpen(db, tc))}s`, hot: false, warn: true, frac: 0 };
}

export function isLocalPlayerApproachingBridge(r) {
  const B = state.courseFeatures.drawbridge;
  if (!B || !isLocalHumanRacer(r)) return false;
  const db = B.def;
  return r.u > db.funnelStartU - 0.16 && r.u < db.gateEndU;
}
