import * as THREE from 'three';
import { state } from '../state/gameState.js';
import { worldGroup } from '../rendering/scene.js';
import { sampleTrack, makeTrackQuaternion } from './trackEngine.js';
import { beatPhase, beatSeconds } from '../utils/beatMath.js';

// =====================================================================================
// MIDNIGHT CARNIVAL: everything pulses on the shared beat grid
// - beat lights (bulbs on arches, booths, the Ferris wheel) flash on each beat and decay
// - every boost pad gets an approach ring that shrinks onto the pad exactly on the beat
// - Ferris wheel and carousel turn; fireworks burst every 8 beats
// =====================================================================================

const APPROACH_MAX = 2.6; // ring starts this many times the pad radius, one beat before
const PAD_RING_R = 3.4;

/** Call at the start of every course load (before track/decor build). */
export function resetCarnival(course) {
  state.courseFeatures.carnival = course && course.beat
    ? {
      beat: course.beat,
      lightMats: new Map(),
      approachRings: [],
      wheel: null,
      carousel: null,
      fireworks: [],
      lastBeatIdx: -1,
      fireworkCursor: 0,
    }
    : null;
}

/** Shared bulb material for a colour; it flashes with the beat. Null when not on a beat course. */
export function beatLightMat(hex) {
  const C = state.courseFeatures.carnival;
  if (!C) return new THREE.MeshBasicMaterial({ color: hex });
  if (!C.lightMats.has(hex)) {
    const peak = new THREE.Color(hex);
    const base = peak.clone().multiplyScalar(0.28);
    const mat = new THREE.MeshBasicMaterial({ color: base.clone() });
    C.lightMats.set(hex, { mat, base, peak });
  }
  return C.lightMats.get(hex).mat;
}

export function registerCarnivalRide(kind, data) {
  const C = state.courseFeatures.carnival;
  if (C) C[kind] = data;
}

/** Approach rings around every boost pad (built once per load). */
export function buildCarnivalPadRings(course) {
  const C = state.courseFeatures.carnival;
  if (!C) return;
  const geo = new THREE.TorusGeometry(PAD_RING_R, 0.22, 6, 36);
  geo.rotateX(Math.PI / 2);
  for (const pad of course.boostPads || []) {
    const f = sampleTrack(pad.u);
    const mat = new THREE.MeshBasicMaterial({ color: 0xff4fa0, transparent: true, opacity: 0.9, depthWrite: false });
    const ring = new THREE.Mesh(geo, mat);
    ring.position.copy(f.pos).addScaledVector(f.right, pad.lat).addScaledVector(f.up, 0.3);
    ring.quaternion.copy(makeTrackQuaternion(f));
    worldGroup.add(ring);
    C.approachRings.push({ ring, mat });
  }

  // Firework pool (4 bursts)
  for (let k = 0; k < 4; k++) {
    const COUNT = 70;
    const positions = new Float32Array(COUNT * 3);
    const geoP = new THREE.BufferGeometry();
    geoP.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const matP = new THREE.PointsMaterial({ size: 3.2, color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, fog: false });
    const pts = new THREE.Points(geoP, matP);
    pts.frustumCulled = false;
    worldGroup.add(pts);
    C.fireworks.push({ pts, positions, vel: new Float32Array(COUNT * 3), age: 99, life: 1.9, count: COUNT });
  }
}

const FIREWORK_COLORS = [0xff4fa0, 0xffd54f, 0x00e5ff, 0x76ff03, 0xff6e40];

function launchFirework(C, idx) {
  const fw = C.fireworks[C.fireworkCursor % C.fireworks.length];
  C.fireworkCursor++;
  const [cx, cz] = state.currentCourse?.infieldCenter || [0, 0];
  const ang = idx * 2.399;
  const r = 140 + (idx * 53) % 160;
  const ox = cx + Math.cos(ang) * r;
  const oz = cz + Math.sin(ang) * r;
  const oy = 120 + (idx * 37) % 60;
  for (let i = 0; i < fw.count; i++) {
    // Even-ish sphere directions
    const t = (i + 0.5) / fw.count;
    const inc = Math.acos(1 - 2 * t);
    const az = i * 2.399963;
    const sp = 26 + (i % 5) * 3;
    fw.positions[i * 3] = ox;
    fw.positions[i * 3 + 1] = oy;
    fw.positions[i * 3 + 2] = oz;
    fw.vel[i * 3] = Math.sin(inc) * Math.cos(az) * sp;
    fw.vel[i * 3 + 1] = Math.cos(inc) * sp;
    fw.vel[i * 3 + 2] = Math.sin(inc) * Math.sin(az) * sp;
  }
  fw.pts.material.color.setHex(FIREWORK_COLORS[idx % FIREWORK_COLORS.length]);
  fw.age = 0;
  fw.pts.geometry.attributes.position.needsUpdate = true;
}

/** Per-frame animation. t = race clock while racing, ambient clock otherwise. */
export function updateCarnival(dt, t) {
  const C = state.courseFeatures.carnival;
  if (!C) return;
  const bpm = C.beat.bpm;
  const phase = beatPhase(t, bpm);
  const flash = Math.pow(1 - phase, 2.6);

  for (const { mat, base, peak } of C.lightMats.values()) {
    mat.color.copy(base).lerp(peak, flash);
  }

  // Approach rings shrink onto the pad exactly on the beat, then snap back out
  const s = 1 + (APPROACH_MAX - 1) * (1 - phase);
  const onBeatGlow = phase > 0.82 || phase < 0.08;
  for (const ar of C.approachRings) {
    ar.ring.scale.set(s, 1, s);
    ar.mat.color.setHex(onBeatGlow ? 0xffd54f : 0xff4fa0);
    ar.mat.opacity = 0.35 + 0.6 * (1 - phase);
  }

  if (C.wheel) {
    C.wheel.pivot.rotation.z += dt * 0.12;
    for (const cab of C.wheel.cabins) cab.rotation.z = -C.wheel.pivot.rotation.z;
  }
  if (C.carousel) {
    C.carousel.pivot.rotation.y += dt * 0.5;
    C.carousel.horses.forEach((h, k) => {
      h.position.y = h.userData.baseY + Math.sin(t * 3 + k * 1.3) * 0.6;
    });
  }

  // Fireworks every 8 beats (2 bars)
  const beatIdx = Math.floor(t / beatSeconds(bpm));
  if (beatIdx !== C.lastBeatIdx) {
    if (beatIdx % 8 === 0 && beatIdx > 0) launchFirework(C, beatIdx / 8);
    C.lastBeatIdx = beatIdx;
  }
  for (const fw of C.fireworks) {
    if (fw.age >= fw.life) {
      if (fw.pts.material.opacity !== 0) fw.pts.material.opacity = 0;
      continue;
    }
    fw.age += dt;
    const drag = Math.max(0, 1 - 1.4 * dt);
    for (let i = 0; i < fw.count; i++) {
      fw.vel[i * 3] *= drag;
      fw.vel[i * 3 + 1] = fw.vel[i * 3 + 1] * drag - 9 * dt;
      fw.vel[i * 3 + 2] *= drag;
      fw.positions[i * 3] += fw.vel[i * 3] * dt;
      fw.positions[i * 3 + 1] += fw.vel[i * 3 + 1] * dt;
      fw.positions[i * 3 + 2] += fw.vel[i * 3 + 2] * dt;
    }
    fw.pts.geometry.attributes.position.needsUpdate = true;
    fw.pts.material.opacity = Math.max(0, 1 - fw.age / fw.life);
  }
}

/** HUD helper: current beat phase (0 = on the beat) for a pulsing bar. */
export function getCarnivalBeatPhase() {
  const C = state.courseFeatures.carnival;
  if (!C) return null;
  return beatPhase(state.raceElapsed, C.beat.bpm);
}
