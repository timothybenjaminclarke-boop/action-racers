import * as THREE from 'three';
import { PALETTE } from '../config/constants.js';
import { state, isAnyHumanRacer } from '../state/gameState.js';
import { worldGroup, attachInkOutline } from '../rendering/scene.js';
import { getThermalStreakTexture } from '../rendering/textures.js';
import { sampleTrack, makeTrackQuaternion } from './trackEngine.js';
import {
  thermalProgress,
  thermalHeight,
  thermalRings,
  entersThermal,
  passesRing,
} from '../utils/thermalMath.js';

// =====================================================================================
// UPDRAFT CANYON THERMALS
// Drive into a glowing vent and the car rides a smooth arc into the air and back down. The car
// stays tethered to the track the whole time (height is a function of distance along the road),
// so it can never fly off the course. Steer through the gold rings on the arc for nitro.
// =====================================================================================

const RING_RADIUS = 3.6;
const CAR_CENTER_LIFT = 1.0;

export function buildThermals(course) {
  state.courseFeatures.thermals = [];
  if (!course.thermals || !course.thermals.length) return;
  const streakTex = getThermalStreakTexture();
  const ventMat = new THREE.MeshBasicMaterial({ color: PALETTE.yellow });
  const ventGlowMat = new THREE.MeshBasicMaterial({ color: 0xffb74d, transparent: true, opacity: 0.35, depthWrite: false });
  const columnMat = new THREE.MeshBasicMaterial({
    map: streakTex, transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide,
  });
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffd54f });
  const ringInnerMat = new THREE.MeshBasicMaterial({ color: 0xffe082, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide });

  course.thermals.forEach((th, ti) => {
    const f = sampleTrack(th.u);
    const q = makeTrackQuaternion(f);

    // Vent on the road + a translucent column of rising wind streaks
    const vent = new THREE.Group();
    vent.position.copy(f.pos).addScaledVector(f.right, th.lat).addScaledVector(f.up, 0.12);
    vent.quaternion.copy(q);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(th.halfW, 0.35, 6, 32), ventMat);
    ring.rotation.x = Math.PI / 2;
    const glow = new THREE.Mesh(new THREE.CircleGeometry(th.halfW - 0.3, 32), ventGlowMat);
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = 0.02;
    const column = new THREE.Mesh(new THREE.CylinderGeometry(th.halfW * 0.85, th.halfW * 1.05, 26, 24, 1, true), columnMat);
    column.position.y = 13;
    vent.add(ring, glow, column);
    worldGroup.add(vent);

    // Gold rings floating on the flight arc, facing the direction of travel
    const rings = thermalRings(th).map((rd) => {
      const rf = sampleTrack(rd.u);
      const g = new THREE.Group();
      g.position.copy(rf.pos).addScaledVector(rf.right, rd.lat).addScaledVector(rf.up, rd.h + CAR_CENTER_LIFT);
      g.quaternion.copy(makeTrackQuaternion(rf));
      const torus = new THREE.Mesh(new THREE.TorusGeometry(RING_RADIUS, 0.42, 8, 28), ringMat);
      attachInkOutline(torus, 0.08);
      const disc = new THREE.Mesh(new THREE.CircleGeometry(RING_RADIUS - 0.3, 24), ringInnerMat);
      g.add(torus, disc);
      worldGroup.add(g);
      return { ...rd, group: g, pulse: 0 };
    });

    state.courseFeatures.thermals.push({ def: th, idx: ti, vent, column, rings });
  });
}

/** Ambient animation: wind streaks scroll up, rings bob and pulse when someone flies through. */
export function updateThermals(dt, time) {
  const list = state.courseFeatures.thermals;
  if (!list || !list.length) return;
  const tex = getThermalStreakTexture();
  tex.offset.y -= dt * 0.9;
  for (const t of list) {
    for (const ring of t.rings) {
      ring.pulse = Math.max(0, ring.pulse - dt * 2.2);
      const s = 1 + Math.sin(time * 2.4 + ring.idx) * 0.04 + ring.pulse * 0.45;
      ring.group.scale.set(s, s, s);
    }
  }
}

function endLift(r) {
  r.thermalIdx = -1;
  r.airLift = 0;
  r.airPitch = 0;
}

/**
 * Per-racer thermal logic. events: { onEnter(r), onRing(r, count, total), onPerfect(r) }.
 */
export function applyThermalToRacer(r, events = {}) {
  const list = state.courseFeatures.thermals;
  // Only ever clear a lift the thermals started (Crossfire Foundry jumps use airLift too)
  if (!list || !list.length) {
    if (r.thermalIdx >= 0) endLift(r);
    return;
  }
  if (r.recoveryState !== 'none' || r.onShortcut || r.activeJumpDeckIdx >= 0 || (r.dir || 1) !== 1) {
    if (r.thermalIdx >= 0) endLift(r);
    return;
  }

  const prevU = r.prevU !== undefined ? r.prevU : r.u;

  if (r.thermalIdx >= 0) {
    const t = list[r.thermalIdx];
    const frac = thermalProgress(t.def, r.u);
    if (frac < 0) {
      endLift(r);
      return;
    }
    r.airLift = thermalHeight(t.def, frac);
    // Nose follows the arc: up on the climb, down on the descent
    const spanLen = t.def.spanU * (state.TRACK_LENGTH || 2500);
    r.airPitch = Math.atan((t.def.height * Math.PI / spanLen) * Math.cos(Math.PI * frac)) * 0.8;

    for (const ring of t.rings) {
      if (r.thermalRings & (1 << ring.idx)) continue;
      if (passesRing(ring, prevU, r.u, r.lat, r.airLift)) {
        r.thermalRings |= 1 << ring.idx;
        ring.pulse = 1;
        r.nitro = Math.min(100, (r.nitro || 0) + 15);
        r.padBoostTimer = Math.max(r.padBoostTimer || 0, 0.6);
        const got = countBits(r.thermalRings);
        events.onRing?.(r, got, t.rings.length);
        if (got === t.rings.length) {
          r.nitro = Math.min(100, r.nitro + 20);
          r.padBoostTimer = Math.max(r.padBoostTimer, 1.2);
          events.onPerfect?.(r);
        }
      }
    }

    // AI: aim for the next ring (better drivers line it up more precisely)
    if (!isAnyHumanRacer(r)) {
      const next = t.rings.find((ring) => !(r.thermalRings & (1 << ring.idx)) && thermalProgress(t.def, ring.u) > frac);
      if (next) {
        const sloppiness = (1 - (r.aiSkill || 0.8)) * 14;
        if (r.thermalAimRing !== next.idx) {
          r.thermalAimRing = next.idx;
          r.thermalAimOffset = (Math.random() - 0.5) * sloppiness;
        }
        r.aiTargetLat = next.lat + (r.thermalAimOffset || 0);
      }
    }
    return;
  }

  // Not lifted: catch a vent as you drive over it
  if ((r.speed || 0) < 18) return;
  for (const t of list) {
    if (entersThermal(t.def, prevU, r.u, r.lat)) {
      r.thermalIdx = t.idx;
      r.thermalRings = 0;
      r.thermalAimRing = -1;
      r.isDrifting = false;
      r.driftCharge = 0;
      r.driftTier = 0;
      r.airLift = 0;
      events.onEnter?.(r);
      break;
    }
  }
}

function countBits(n) {
  let c = 0;
  let v = n;
  while (v) {
    c += v & 1;
    v >>= 1;
  }
  return c;
}

/** HUD pill info for a racer. */
export function getThermalHud(r) {
  const list = state.courseFeatures.thermals;
  if (!list || !list.length || !r) return null;
  if (r.thermalIdx >= 0 && list[r.thermalIdx]) {
    const t = list[r.thermalIdx];
    const frac = Math.max(0, thermalProgress(t.def, r.u));
    return { val: `RINGS ${countBits(r.thermalRings || 0)}/${t.rings.length}`, hot: true, frac };
  }
  return { val: 'RIDE THE WIND', hot: false, frac: -1 };
}
