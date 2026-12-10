// =====================================================================================
// DREADNOUGHT RUN (Infinity Cup, replaces Star-Fleet Clash)
// Same start as Star-Fleet Clash, then the road dives into a capital ship:
//  - two forks with a BLAST DOOR across the express corridor (mag-rails: faster). The door
//    cycles on the race clock with countdown lights; hit it shut and you bounce to a stop.
//    The service lane is always open.
//  - CLOSING TRENCH WALLS squeeze the road to single file for a few seconds.
//  - a ZERO-G engine bay: low grip, long drifts (physics in trackEngine.getCoursePhysics).
//  - a hangar with turret sweeps, then an ESCAPE JUMP out through the hull breach
//    (the generic crossoverJumps system from foundry.js).
// The ship takes more damage every lap: sparks and smoke on lap 2, missing hull plates and
// flickering lights on lap 3.
// =====================================================================================
import * as THREE from 'three';
import { state, getLocalPrimaryRacer, isLocalHumanRacer, isAnyHumanRacer } from '../state/gameState.js';
import { worldGroup, toonMat, attachInkOutline } from '../rendering/scene.js';
import { sampleTrack, makeTrackQuaternion, getRoadDeckInfo } from './trackEngine.js';
import { sound } from '../audio/ComicSoundEngine.js';
import { spawnComicBubble, spawnKirbyParticle } from '../fx/fxSystem.js';
import {
  wrap01,
  du,
  inZone,
  doorState,
  doorBlocks,
  doorOpenOnArrival,
  crossesLine,
  wallState,
  wallHalfWidth,
} from '../utils/dreadnoughtMath.js';

const HULL_H = 15;
const HANGAR_H = 26;
const SEG_SAMPLES = 6;
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();

function raceClock() {
  return state.gameState === 'racing' || state.gameState === 'finished' ? (state.raceElapsed || 0) : (state.totalTime || 0);
}

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// Hull wall: dark plating with a window band (transparent) so the fleet battle shows through
function makeWallTexture() {
  return canvasTex(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#232a3f';
    g.fillRect(0, 0, w, h * 0.42);
    g.fillRect(0, h * 0.72, w, h * 0.28);
    g.fillStyle = '#2f3853';
    for (let x = 0; x < w; x += 64) g.fillRect(x + 4, 6, 56, h * 0.42 - 12);
    g.fillStyle = '#ff1744';
    g.fillRect(0, h * 0.42, w, 5);
    g.fillRect(0, h * 0.72 - 5, w, 5);
    g.fillStyle = '#3a445e';
    for (let x = 0; x < w; x += 64) g.fillRect(x, h * 0.42, 6, h * 0.3); // window mullions
  });
}

function makeCeilingTexture() {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#1b2033';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#2e3654';
    g.lineWidth = 4;
    g.strokeRect(4, 4, w - 8, h - 8);
    g.beginPath();
    g.moveTo(w / 2, 0);
    g.lineTo(w / 2, h);
    g.stroke();
  });
}

function makeDoorTexture() {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#4a5570';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffab00';
    for (let k = -w; k < w * 2; k += 48) {
      g.beginPath();
      g.moveTo(k, h * 0.78);
      g.lineTo(k + 24, h * 0.78);
      g.lineTo(k + 24 + 40, h);
      g.lineTo(k + 40, h);
      g.fill();
    }
    g.fillStyle = '#2c3346';
    g.fillRect(w / 2 - 3, 0, 6, h);
    g.font = 'bold 42px sans-serif';
    g.fillStyle = '#ff1744';
    g.textAlign = 'center';
    g.fillText('BLAST', w / 2, h * 0.38);
    g.fillText('DOOR', w / 2, h * 0.58);
  });
}

function makeRailTexture() {
  return canvasTex(128, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = 'rgba(0,229,255,0.85)';
    g.fillRect(18, 0, 8, h);
    g.fillRect(w - 26, 0, 8, h);
    g.strokeStyle = 'rgba(128,248,255,0.8)';
    g.lineWidth = 6;
    for (let y = 30; y < h; y += 128) {
      g.beginPath();
      g.moveTo(36, y + 30);
      g.lineTo(w / 2, y);
      g.lineTo(w - 36, y + 30);
      g.stroke();
    }
  });
}

function deckBounds(u) {
  const info = getRoadDeckInfo(u);
  const right = info.rightDeck || info.leftDeck;
  return { left: info.leftDeck.min, right: right.max, info };
}

/** Lateral extent of one side's deck in a fork (side -1 left deck, +1 right deck). */
function forkDeck(u, side) {
  const info = getRoadDeckInfo(u);
  if (!info.isSplit || !info.rightDeck) return null;
  return side < 0 ? info.leftDeck : info.rightDeck;
}

function ribbon(u0, u1, latFn, rise, mat, vPerM) {
  const frames = state.trackFrames;
  const N = frames.length;
  const i0 = Math.floor(wrap01(u0) * N);
  const count = Math.max(1, Math.round(wrap01(u1 - u0) * N));
  const pos = [];
  const uv = [];
  const idx = [];
  let dist = 0;
  for (let k = 0; k <= count; k++) {
    const i = (i0 + k) % N;
    const f = frames[i];
    if (k > 0) dist += f.pos.distanceTo(frames[(i0 + k - 1) % N].pos);
    const [a, b] = latFn(i / N);
    const h = typeof rise === 'function' ? rise(i / N) : rise;
    for (const lat of [a, b]) {
      _v.copy(f.pos).addScaledVector(f.right, lat).addScaledVector(f.up, h);
      pos.push(_v.x, _v.y, _v.z);
    }
    uv.push(0, dist * vPerM, 1, dist * vPerM);
    if (k > 0) {
      const q = k * 2;
      idx.push(q - 2, q - 1, q, q - 1, q + 1, q);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const mesh = new THREE.Mesh(geo, mat);
  worldGroup.add(mesh);
  return mesh;
}

/** One hull segment: left wall, right wall and a ceiling panel between samples i0..i1. */
function buildHullSegment(i0, i1, wallMat, ceilMat, heightAt, padAt) {
  const frames = state.trackFrames;
  const N = frames.length;
  const wallPos = [];
  const wallUv = [];
  const wallIdx = [];
  const ceilPos = [];
  const ceilUv = [];
  const ceilIdx = [];
  let dist = 0;
  for (let i = i0; i <= i1; i++) {
    const f = frames[i % N];
    if (i > i0) dist += f.pos.distanceTo(frames[(i - 1) % N].pos);
    const u = (i % N) / N;
    const { left, right } = deckBounds(u);
    const H = heightAt(u);
    const pad = padAt(u);
    const L0 = _v.copy(f.pos).addScaledVector(f.right, left - pad).clone();
    const R0 = _v2.copy(f.pos).addScaledVector(f.right, right + pad).clone();
    const L1 = L0.clone().addScaledVector(f.up, H);
    const R1 = R0.clone().addScaledVector(f.up, H);
    const v = dist / 14;
    wallPos.push(L0.x, L0.y, L0.z, L1.x, L1.y, L1.z, R0.x, R0.y, R0.z, R1.x, R1.y, R1.z);
    wallUv.push(v, 0, v, 1, v, 0, v, 1);
    ceilPos.push(L1.x, L1.y, L1.z, R1.x, R1.y, R1.z);
    ceilUv.push(0, dist / 10, (right - left) / 10, dist / 10);
    if (i > i0) {
      const a = (i - i0) * 4;
      const b = a - 4;
      wallIdx.push(b, b + 1, a, b + 1, a + 1, a, b + 2, a + 2, b + 3, b + 3, a + 2, a + 3);
      const c = (i - i0) * 2;
      ceilIdx.push(c - 2, c, c - 1, c - 1, c, c + 1);
    }
  }
  const wallGeo = new THREE.BufferGeometry();
  wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wallPos, 3));
  wallGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wallUv, 2));
  wallGeo.setIndex(wallIdx);
  wallGeo.computeVertexNormals();
  const ceilGeo = new THREE.BufferGeometry();
  ceilGeo.setAttribute('position', new THREE.Float32BufferAttribute(ceilPos, 3));
  ceilGeo.setAttribute('uv', new THREE.Float32BufferAttribute(ceilUv, 2));
  ceilGeo.setIndex(ceilIdx);
  ceilGeo.computeVertexNormals();
  const wall = new THREE.Mesh(wallGeo, wallMat);
  const ceil = new THREE.Mesh(ceilGeo, ceilMat);
  worldGroup.add(wall, ceil);
  return { wall, ceil };
}

function buildFighter(mat, glow) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.ConeGeometry(2.2, 10, 4), mat);
  body.rotation.x = Math.PI / 2;
  const wings = new THREE.Mesh(new THREE.BoxGeometry(12, 0.5, 3.4), mat);
  wings.position.z = -1.5;
  const eng = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 1.2, 8), glow);
  eng.rotation.x = Math.PI / 2;
  eng.position.z = -5.2;
  g.add(body, wings, eng);
  attachInkOutline(body, 0.12);
  return g;
}

export function buildDreadnought(course) {
  state.courseFeatures.dreadnought = null;
  const D0 = course.dreadnought;
  if (!D0) return;
  const halfW = course.width / 2;
  const N = state.trackFrames.length;
  const D = { def: D0, doors: [], walls: [], segments: [], sparkPoints: [], time: 0, lastWarn: [], shownLap: 1 };

  // --- Hull shell (segments so lap-3 damage can tear plates away) ---
  const wallTex = makeWallTexture();
  const ceilTex = makeCeilingTexture();
  D.wallMat = new THREE.MeshLambertMaterial({ map: wallTex, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide });
  D.ceilMat = new THREE.MeshLambertMaterial({ map: ceilTex, side: THREE.DoubleSide });
  // Bays blend in over ~25 m so walls and ceiling flare out instead of stepping
  const EDGE = 0.01;
  const bayBlend = (zone, u) => {
    const span = wrap01(zone.end - zone.start);
    const d = wrap01(u - (zone.start - EDGE));
    if (d > span + 2 * EDGE) return 0;
    const k = Math.min(d / EDGE, (span + 2 * EDGE - d) / EDGE, 1);
    return k * k * (3 - 2 * k);
  };
  const heightAt = (u) => HULL_H + (HANGAR_H - HULL_H) * bayBlend(D0.hangar, u);
  // Wider bays so parked fighters and reactor columns sit inside the hull, off the road
  const padAt = (u) => 2.5 + 10.5 * bayBlend(D0.hangar, u) + 6.5 * bayBlend(D0.zeroG, u);
  D.padAt = padAt;
  const i0 = Math.floor(D0.hull.start * N);
  const i1 = Math.floor(D0.hull.end * N);
  let seg = 0;
  for (let i = i0; i < i1; i += SEG_SAMPLES) {
    const s = buildHullSegment(i, Math.min(i1, i + SEG_SAMPLES), D.wallMat, D.ceilMat, heightAt, padAt);
    // Deterministic pattern of plates that are blown away on lap 3 (never over the doors)
    const u = i / N;
    const nearDoor = D0.doors.some((d) => Math.abs(du(u, d.u)) < 0.02);
    s.breaks = !nearDoor && (seg * 7919) % 10 < 3;
    D.segments.push(s);
    D.sparkPoints.push(u + (SEG_SAMPLES / N) * 0.5);
    seg++;
  }

  // Red alert light strip along the ceiling
  D.alertMat = new THREE.MeshBasicMaterial({ color: 0xff1744, transparent: true, opacity: 0.9, side: THREE.DoubleSide });
  ribbon(D0.hull.start, D0.hull.end, () => [-0.35, 0.35], (u) => heightAt(u) - 0.3, D.alertMat, 1 / 20);

  // --- Blast doors + mag-rails on the express corridor ---
  const doorTex = makeDoorTexture();
  D.railTex = makeRailTexture();
  const railMat = new THREE.MeshBasicMaterial({ map: D.railTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  D0.doors.forEach((d, k) => {
    const deck = forkDeck(d.u, d.side);
    const f = sampleTrack(d.u);
    const w = deck ? deck.max - deck.min : halfW;
    const centre = deck ? (deck.max + deck.min) / 2 : 0;
    const g = new THREE.Group();
    g.position.copy(f.pos).addScaledVector(f.right, centre);
    g.quaternion.copy(makeTrackQuaternion(f));
    worldGroup.add(g);
    // Frame
    const frameMat = toonMat(0x2c3346);
    const top = new THREE.Mesh(new THREE.BoxGeometry(w + 4, 2.4, 3), frameMat);
    top.position.y = 11.2;
    const postL = new THREE.Mesh(new THREE.BoxGeometry(2, 12.4, 3), frameMat);
    postL.position.set(-(w / 2 + 1), 6.2, 0);
    const postR = postL.clone();
    postR.position.x = w / 2 + 1;
    g.add(top, postL, postR);
    attachInkOutline(top, 0.15);
    // One heavy slab that rises out of a floor slot to shut (and sinks away when open)
    const leafMat = new THREE.MeshLambertMaterial({ map: doorTex });
    const slab = new THREE.Mesh(new THREE.BoxGeometry(w, 10, 1.4), leafMat);
    attachInkOutline(slab, 0.12);
    const slot = new THREE.Mesh(new THREE.PlaneGeometry(w, 1.6), new THREE.MeshBasicMaterial({ color: 0x111522 }));
    slot.rotation.x = -Math.PI / 2;
    slot.position.y = 0.11;
    g.add(slab, slot);
    // Countdown lamps: 3 lamps that go out one by one in the warning window
    const lamps = [0, 1, 2].map((n) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.75, 12, 8), new THREE.MeshBasicMaterial({ color: 0x00e676 }));
      m.position.set((n - 1) * 2.4, 13.2, 1.2);
      g.add(m);
      return m;
    });
    // Mag-rails on the express lane, door -> end of fork
    const sp = course.splits[d.splitIdx];
    ribbon(d.u + 0.002, sp.end - 0.012, (u) => {
      const dk = forkDeck(u, d.side);
      const c = dk ? (dk.min + dk.max) / 2 : 0;
      return [c - 3.2, c + 3.2];
    }, 0.09, railMat, 1 / 12);
    D.doors.push({ def: d, k, g, slab, w, lamps });
    D.lastWarn.push(-1);
  });

  // --- Closing trench walls: panels along both edges that slide inward ---
  D0.trenchWalls.forEach((tw) => {
    const panels = [];
    const panelMat = toonMat(0x4a5673);
    const stripeMat = new THREE.MeshBasicMaterial({ color: 0xffab00 });
    const L = state.TRACK_LENGTH || 2500;
    const len = wrap01(tw.end - tw.start) * L;
    const count = Math.max(2, Math.round(len / 12));
    for (let n = 0; n < count; n++) {
      const u = wrap01(tw.start + (n + 0.5) * wrap01(tw.end - tw.start) / count);
      for (const side of [-1, 1]) {
        const g = new THREE.Group();
        // Unit-wide slab, stretched every frame to fill from the moving wall face out to the hull
        // Panels overlap so the wall reads as one surface on the curve; no ink outline (it would be
        // stretched with the slab into thick black blocks)
        const slab = new THREE.Mesh(new THREE.BoxGeometry(1, 7, len / count + 0.8), panelMat);
        const band = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.9, len / count + 0.8), stripeMat);
        band.position.y = 3.1;
        g.add(slab, band);
        worldGroup.add(g);
        panels.push({ g, u, side });
      }
    }
    // Warning chevrons on the floor where the walls will be
    D.walls.push({ def: tw, panels, squeezeCycle: -1 });
  });

  // --- Hangar: parked fighters along both sides ---
  const fMat = toonMat(0x7d8bb0);
  const fGlow = new THREE.MeshBasicMaterial({ color: 0x00e5ff });
  for (let n = 0; n < 10; n++) {
    const u = D0.hangar.start + (n + 0.5) * wrap01(D0.hangar.end - D0.hangar.start) / 10;
    const f = sampleTrack(u);
    const side = n % 2 ? 1 : -1;
    const fighter = buildFighter(fMat, fGlow);
    fighter.position.copy(f.pos).addScaledVector(f.right, side * (halfW + 1.2 + 6)).addScaledVector(f.up, 1.5);
    fighter.quaternion.copy(makeTrackQuaternion(f));
    fighter.rotateY(side * 1.3);
    worldGroup.add(fighter);
  }

  // --- Zero-G engine bay: glowing reactor columns + drifting debris ---
  D.reactorMats = [];
  for (let n = 0; n < 6; n++) {
    const u = D0.zeroG.start + (n + 0.5) * wrap01(D0.zeroG.end - D0.zeroG.start) / 6;
    const f = sampleTrack(u);
    const side = n % 2 ? 1 : -1;
    const mat = new THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.85 });
    const core = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, HULL_H - 1, 16), mat);
    core.position.copy(f.pos).addScaledVector(f.right, side * (halfW + 5.5)).addScaledVector(f.up, (HULL_H - 1) / 2);
    worldGroup.add(core);
    D.reactorMats.push(mat);
  }
  D.floaters = [];
  const floatMat = toonMat(0x9aa6c8);
  for (let n = 0; n < 24; n++) {
    const u = D0.zeroG.start + Math.random() * wrap01(D0.zeroG.end - D0.zeroG.start);
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.8 + Math.random(), 0.6 + Math.random(), 0.8 + Math.random()), floatMat);
    D.floaters.push({ m, u, lat: (Math.random() - 0.5) * course.width * 0.9, h: 6 + Math.random() * 6, ph: Math.random() * 6 });
    worldGroup.add(m);
  }

  state.courseFeatures.dreadnought = D;
  updateDreadnought(0);
}

/** Animate doors, walls, alert lights and lap damage (menus/flyover and during the race). */
export function updateDreadnought(dt) {
  const D = state.courseFeatures.dreadnought;
  if (!D) return;
  D.time += dt;
  const t = raceClock();
  const halfW = state.TRACK_WIDTH / 2;
  const primary = getLocalPrimaryRacer();
  const racing = state.gameState === 'racing';

  for (const door of D.doors) {
    const st = doorState(door.def, t);
    // amount 0 = sunk below the road (hidden), 1 = fully up
    door.slab.position.set(0, -5.6 + st.amount * 10.6, 0);
    door.slab.visible = st.amount > 0.01;
    // Lamps: all green while open, go red one by one during the countdown, all red when shut
    const lit = st.phase === 'open' ? 0 : (st.phase === 'warn' ? 3 - Math.ceil((st.secsToClose / door.def.warnFor) * 3) : 3);
    door.lamps.forEach((l, n) => l.material.color.setHex(n < lit ? 0xff1744 : (st.phase === 'opening' ? 0xffab00 : 0x00e676)));
    // Klaxon when a countdown starts and a local player is heading for this fork
    const cycle = Math.floor((t - (door.def.offset || 0)) / door.def.period);
    if (st.phase === 'warn' && D.lastWarn[door.k] !== cycle) {
      D.lastWarn[door.k] = cycle;
      if (racing && primary && wrap01(door.def.u - primary.u) < 0.08) {
        sound.playTone(587, 0.18, 'square', 0.07);
        sound.playTone(440, 0.18, 'square', 0.07, 0.22);
      }
    }
  }

  for (const W of D.walls) {
    const half = wallHalfWidth(W.def, t, halfW);
    const st = wallState(W.def, t);
    for (const p of W.panels) {
      const f = sampleTrack(p.u);
      p.g.position.copy(f.pos).addScaledVector(f.right, p.side * (half + 0.3)).addScaledVector(f.up, 3.5);
      p.g.quaternion.copy(makeTrackQuaternion(f));
      const w = Math.max(0.3, halfW + 2.5 - (half + 0.3)); // never past the hull wall
      for (const c of p.g.children) {
        c.scale.x = w;
        c.position.x = -p.side * w / 2; // local +x is road-left, so outward is -side
      }
      p.g.children[1].material.color.setHex(st.phase === 'warn' && Math.sin(D.time * 18) > 0 ? 0xff1744 : 0xffab00);
    }
  }

  D.railTex.offset.y -= dt * 1.6;
  for (const m of D.reactorMats) m.opacity = 0.65 + 0.3 * Math.sin(D.time * 3 + m.id);
  for (const fl of D.floaters) {
    const f = sampleTrack(fl.u);
    fl.m.position.copy(f.pos).addScaledVector(f.right, fl.lat).addScaledVector(f.up, fl.h + Math.sin(D.time * 0.8 + fl.ph) * 1.5);
    fl.m.rotation.set(D.time * 0.3 + fl.ph, D.time * 0.2, 0);
  }

  // --- Lap damage (follows the local player's lap) ---
  const lap = primary && (racing || state.gameState === 'finished') ? primary.lap || 1 : 1;
  const alertPulse = 0.5 + 0.5 * Math.sin(D.time * 6);
  let flicker = 1;
  if (lap >= 3) flicker = Math.random() < 0.08 ? 0.2 : 1;
  D.alertMat.opacity = (0.35 + 0.6 * alertPulse) * flicker;
  D.wallMat.color.setScalar(lap >= 3 ? 0.75 * flicker + 0.15 : 1);
  if (lap !== D.shownLap) {
    D.shownLap = lap;
    for (const s of D.segments) s.ceil.visible = !(lap >= 3 && s.breaks);
  }
  if (lap >= 2 && primary) {
    // Sparks and smoke from the hull near the player
    const rate = lap >= 3 ? 0.9 : 0.45;
    if (Math.random() < rate) {
      const near = D.sparkPoints.filter((u) => Math.abs(du(u, primary.u)) < 0.04);
      if (near.length) {
        const u = near[Math.floor(Math.random() * near.length)];
        const f = sampleTrack(u);
        const side = Math.random() < 0.5 ? -1 : 1;
        _v.copy(f.pos).addScaledVector(f.right, side * (halfW + 1)).addScaledVector(f.up, HULL_H - 1.5);
        _v2.set((Math.random() - 0.5) * 6, -2 - Math.random() * 4, (Math.random() - 0.5) * 6);
        spawnKirbyParticle(_v, _v2, Math.random() < 0.6 ? 'yellow' : 'smoke');
      }
    }
  }
}

/**
 * Per-racer Dreadnought logic (cars this client simulates): blast doors, mag-rails, walls.
 */
export function applyDreadnoughtToRacer(r) {
  const D = state.courseFeatures.dreadnought;
  if (!D || r.recoveryState !== 'none' || (r.dir || 1) !== 1) return;
  const t = raceClock();
  const halfW = state.TRACK_WIDTH / 2;
  const prevU = r.prevU !== undefined ? r.prevU : r.u;

  for (const door of D.doors) {
    const d = door.def;
    const onDoorSide = (r.lat || 0) * d.side > 0;
    const info = getRoadDeckInfo(d.u);
    if (!info.isSplit || !onDoorSide) continue;
    if (crossesLine(d.u, prevU, r.u) && doorBlocks(d, t)) {
      // CLANG: bounce back off the shut door
      r.u = wrap01(d.u - 0.0015);
      r.speed = -Math.min(10, Math.abs(r.speed) * 0.15);
      r.relYaw = 0;
      r.padBoostTimer = 0;
      r.miniTurboTimer = 0;
      r.trackBoostBonus = 0;
      if (isAnyHumanRacer(r)) spawnComicBubble('CLANG!', r.worldPos, 'impact', 1.2);
      if (isLocalHumanRacer(r)) sound.playImpact(1.0);
      continue;
    }
    // Mag-rails: the express corridor past the door is faster
    const sp = state.currentCourse.splits[d.splitIdx];
    if (inZone({ start: d.u, end: sp.end - 0.01 }, r.u) >= 0) {
      r.trackBoostBonus = Math.max(r.trackBoostBonus || 0, d.railBonus || 10);
    }
  }

  for (const W of D.walls) {
    if (inZone(W.def, r.u) < 0) continue;
    const half = wallHalfWidth(W.def, t, halfW);
    if (half >= halfW - 0.05) continue;
    const limit = half - 1.6;
    if (Math.abs(r.lat) > limit) {
      const pen = Math.abs(r.lat) - limit;
      r.lat = Math.sign(r.lat) * limit;
      if ((r.latVel || 0) * Math.sign(r.lat) > 0) r.latVel = 0;
      // Slide along the wall: straighten the car so resting against it is free, a real shove costs
      if ((r.relYaw || 0) * Math.sign(r.lat) * (r.dir || 1) > 0) r.relYaw = 0;
      r.speed *= 1 - Math.min(0.05, pen * 0.02);
      const cyc = Math.floor((t - (W.def.offset || 0)) / W.def.period);
      if (pen > 0.6 && r.wallSqueezeCycle !== cyc) {
        r.wallSqueezeCycle = cyc;
        if (isAnyHumanRacer(r)) spawnComicBubble('SQUEEZE!', r.worldPos, 'impact', 0.9);
        if (isLocalHumanRacer(r)) sound.playImpact(0.5);
      }
    }
  }
}

/**
 * AI: choose the express corridor only if its door will be open on arrival; squeeze into the
 * middle before the walls close. Returns a target lat or null; may set r.aiSplitChoice.
 */
export function getDreadnoughtAiTarget(r) {
  const D = state.courseFeatures.dreadnought;
  if (!D) return null;
  const t = raceClock();
  const L = state.TRACK_LENGTH || 2500;
  const halfW = state.TRACK_WIDTH / 2;
  for (const door of D.doors) {
    const d = door.def;
    const sp = state.currentCourse.splits[d.splitIdx];
    const ahead = wrap01(d.u - r.u);
    // Decide while approaching the fork (lanes can't be swapped once the decks separate)
    if (ahead < 0.08 && inZone(sp, r.u) < 0) {
      const eta = (ahead * L) / Math.max(20, r.speed || 40);
      const go = doorOpenOnArrival(d, t, eta, 0.5);
      r.aiSplitChoice = go ? d.side : -d.side;
    }
  }
  for (const W of D.walls) {
    const ahead = wrap01(W.def.start - r.u);
    const inside = inZone(W.def, r.u) >= 0;
    if (ahead < 0.03 || inside) {
      const eta = inside ? 0 : (ahead * L) / Math.max(20, r.speed || 40);
      const st = wallState(W.def, t + eta);
      if (st.amount > 0 || st.phase === 'warn') {
        const half = W.def.closedHalf - 1.7;
        return THREE.MathUtils.clamp(r.aiTargetLat || 0, -half, half);
      }
    }
  }
  if (inZone(D.def.zeroG, r.u) >= 0) return THREE.MathUtils.clamp(r.aiTargetLat || 0, -halfW + 5, halfW - 5);
  return null;
}

/** HUD pill for the primary racer. */
export function getDreadnoughtHud(r) {
  const D = state.courseFeatures.dreadnought;
  if (!D || !r) return null;
  const t = raceClock();
  if (inZone(D.def.zeroG, r.u) >= 0) return { val: 'ZERO-G • SMALL INPUTS', hot: false, warn: true };
  for (const door of D.doors) {
    const d = door.def;
    const sp = state.currentCourse.splits[d.splitIdx];
    const ahead = wrap01(d.u - r.u);
    if (ahead < 0.08 && ahead > 0 && (ahead < 0.06 || inZone(sp, r.u) >= 0)) {
      const st = doorState(d, t);
      const lane = d.side < 0 ? '◄ EXPRESS' : 'EXPRESS ►';
      if (st.phase === 'open') return { val: `${lane} OPEN ${Math.ceil(st.secsToClose)}s`, hot: true, warn: false };
      if (st.phase === 'warn') return { val: `DOOR CLOSING ${Math.ceil(st.secsToClose)}…`, hot: false, warn: true };
      return { val: `DOOR SHUT • ${d.side < 0 ? 'SERVICE LANE ►' : '◄ SERVICE LANE'}`, hot: false, warn: true };
    }
  }
  for (const W of D.walls) {
    const ahead = wrap01(W.def.start - r.u);
    if (inZone(W.def, r.u) >= 0 || ahead < 0.04) {
      const st = wallState(W.def, t);
      if (st.phase === 'closed' || st.phase === 'closing') return { val: 'SINGLE FILE!', hot: false, warn: true };
      if (st.phase === 'warn') return { val: 'WALLS CLOSING!', hot: false, warn: true };
      return { val: 'TRENCH • WALLS OPEN', hot: true, warn: false };
    }
  }
  if (inZone(D.def.zeroG, r.u) >= 0) return { val: 'ZERO-G • SMALL INPUTS', hot: false, warn: true };
  const lap = r.lap || 1;
  return { val: lap >= 3 ? 'HULL FAILING!' : (lap === 2 ? 'HULL BREACHED' : 'RED ALERT'), hot: false, warn: lap >= 2 };
}
