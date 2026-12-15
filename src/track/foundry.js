// =====================================================================================
// CROSSFIRE FOUNDRY (Titan Cup, replaces Apokolips Forge)
// A braided trefoil: the road crosses itself three times. At each crossing the upper strand
// jumps a gap over the lower road (tethered arc: you can't fly off). Steering in the air is
// weak, so line up before the ramp: land straight for a boost, land crooked and you skid.
// Crusher pistons slam alternate halves of the 2nd and 3rd landings. Conveyor floors push you
// sideways; slag on the outside of the corners has almost no grip.
// Gameplay math lives in utils/foundryMath.js (unit-tested).
// The jump system is generic: any course with crossoverJumps gets it (Dreadnought Run's escape).
// =====================================================================================
import * as THREE from 'three';
import { state, getLocalPrimaryRacer, isLocalHumanRacer, isAnyHumanRacer } from '../state/gameState.js';
import { worldGroup, toonMat, attachInkOutline } from '../rendering/scene.js';
import { sampleTrack, makeTrackQuaternion, getRoadDeckInfo } from './trackEngine.js';
import { minDistToCurrentTrack } from './decor.js';
import { makeSeededRand } from '../utils/rng.js';
import { sound } from '../audio/ComicSoundEngine.js';
import { spawnComicBubble, spawnKirbyParticle } from '../fx/fxSystem.js';
import { spinOutRacer } from '../gameplay/powerups.js';
import {
  wrap01,
  du,
  inZone,
  jumpProgress,
  jumpHeight,
  jumpSlope,
  crossesTakeoff,
  landingGrade,
  pistonPhase,
  crushes,
  safeSideForWindow,
  conveyorPush,
  onSlag,
} from '../utils/foundryMath.js';

const PISTON_REST = 10; // block bottom height above the road when raised
const _v = new THREE.Vector3();

function canvasTex(w, h, draw, repeat = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeLavaTexture() {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#ff3d00';
    g.fillRect(0, 0, w, h);
    let seed = 5;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let k = 0; k < 70; k++) {
      g.fillStyle = rnd() < 0.5 ? 'rgba(255,214,0,0.55)' : 'rgba(120,20,0,0.5)';
      g.beginPath();
      g.ellipse(rnd() * w, rnd() * h, 6 + rnd() * 26, 3 + rnd() * 10, rnd() * 3, 0, Math.PI * 2);
      g.fill();
    }
  });
}

function makeConveyorTexture() {
  // Arrows point along +U (across the road); the material scrolls them sideways
  return canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = '#2b2622';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#3c342e';
    for (let y = 0; y < h; y += 16) g.fillRect(0, y, w, 7);
    g.strokeStyle = 'rgba(255,171,0,0.9)';
    g.lineWidth = 9;
    for (let x = 30; x < w; x += 128) {
      g.beginPath();
      g.moveTo(x, 20);
      g.lineTo(x + 40, h / 2);
      g.lineTo(x, h - 20);
      g.stroke();
    }
  });
}

function makeSlagTexture() {
  return canvasTex(128, 256, (g, w, h) => {
    g.fillStyle = '#3a1608';
    g.fillRect(0, 0, w, h);
    let seed = 17;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    g.strokeStyle = 'rgba(255,120,0,0.9)';
    for (let k = 0; k < 26; k++) {
      g.lineWidth = 1 + rnd() * 3;
      g.beginPath();
      let x = rnd() * w;
      let y = rnd() * h;
      g.moveTo(x, y);
      for (let s = 0; s < 4; s++) {
        x += (rnd() - 0.5) * 50;
        y += (rnd() - 0.5) * 50;
        g.lineTo(x, y);
      }
      g.stroke();
    }
  });
}

function makeStripeTexture(a = '#ffab00', b = '#151515') {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = b;
    g.fillRect(0, 0, w, h);
    g.fillStyle = a;
    for (let k = -w; k < w * 2; k += 40) {
      g.beginPath();
      g.moveTo(k, 0);
      g.lineTo(k + 20, 0);
      g.lineTo(k + 20 + h, h);
      g.lineTo(k + h, h);
      g.fill();
    }
  });
}

function makeArrowTexture() {
  return canvasTex(128, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,214,0,0.85)';
    g.lineWidth = 10;
    for (let y = 40; y < h; y += 128) {
      g.beginPath();
      g.moveTo(22, y + 34);
      g.lineTo(w / 2, y);
      g.lineTo(w - 22, y + 34);
      g.stroke();
    }
  });
}

/** Ribbon lying on the road (or offset from it) between two lateral offsets. */
function buildRibbon(u0, u1, latA, latB, rise, mat, vPerM) {
  const frames = state.trackFrames;
  const N = frames.length;
  const i0 = Math.floor(wrap01(u0) * N);
  let count = Math.round(wrap01(u1 - u0) * N);
  if (count < 1) count = 1;
  const pos = [];
  const uv = [];
  const idx = [];
  let dist = 0;
  for (let k = 0; k <= count; k++) {
    const f = frames[(i0 + k) % N];
    if (k > 0) dist += f.pos.distanceTo(frames[(i0 + k - 1) % N].pos);
    for (const lat of [latA, latB]) {
      _v.copy(f.pos).addScaledVector(f.right, lat).addScaledVector(f.up, typeof rise === 'function' ? rise((i0 + k) / N) : rise);
      pos.push(_v.x, _v.y, _v.z);
    }
    uv.push(0, dist * vPerM, 1, dist * vPerM);
    if (k > 0) {
      const a = k * 2;
      idx.push(a - 2, a - 1, a, a - 1, a + 1, a);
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

/** u of the OTHER strand that passes under/over plan point (x, z), away from `avoidU`. */
function strandUBelow(x, z, avoidU) {
  const frames = state.trackFrames;
  const N = frames.length;
  let best = -1;
  let bestD = Infinity;
  for (let i = 0; i < N; i++) {
    const u = i / N;
    if (Math.abs(du(u, avoidU)) < 0.06) continue;
    const p = frames[i].pos;
    const d = Math.hypot(p.x - x, p.z - z);
    if (d < bestD) {
      bestD = d;
      best = u;
    }
  }
  return best;
}

function decalMat(map, opts = {}) {
  return new THREE.MeshBasicMaterial({
    map, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, ...opts,
  });
}

export function buildFoundry(course) {
  state.courseFeatures.foundry = null;
  if (!course.crossoverJumps) return;
  const halfW = course.width / 2;
  const F = { jumps: [], pistons: [], textures: [], lastSlam: [] };

  F.lavaTex = makeLavaTexture();
  F.lavaTex.repeat.set(1, 1);
  const lavaMat = new THREE.MeshBasicMaterial({ map: F.lavaTex, color: 0xffffff, side: THREE.DoubleSide });
  const stripeTex = makeStripeTexture();
  stripeTex.repeat.set(6, 1);
  const stripeMat = new THREE.MeshBasicMaterial({ map: stripeTex });
  F.arrowTex = makeArrowTexture();

  course.crossoverJumps.forEach((j, idx) => {
    // Which part of the road this jump uses: the whole width, or one fork lane (Rooftops alleys)
    const span = (u) => {
      if (!j.side) return { centre: 0, width: course.width, elev: 0 };
      const info = getRoadDeckInfo(u);
      const dk = info.isSplit && info.rightDeck ? (j.side < 0 ? info.leftDeck : info.rightDeck) : info.leftDeck;
      return { centre: (dk.min + dk.max) / 2, width: dk.max - dk.min, elev: dk.elev };
    };
    // Hazard-striped lips where the road ends and resumes
    const lipAt = (u, tilt) => {
      const f = sampleTrack(u);
      const sp = span(u);
      const lip = new THREE.Mesh(new THREE.BoxGeometry(sp.width, 0.7, 2.6), stripeMat);
      lip.position.copy(f.pos).addScaledVector(f.right, sp.centre).addScaledVector(f.up, 0.1 + sp.elev);
      lip.quaternion.copy(makeTrackQuaternion(f));
      lip.rotateX(tilt);
      worldGroup.add(lip);
      attachInkOutline(lip, 0.12);
    };
    lipAt(j.gapStart - 0.0005, -0.12);
    lipAt(j.gapEnd + 0.0005, 0.12);
    const kf = sampleTrack(j.takeoffU);
    const ks = span(j.takeoffU);
    // Launch plate: flush hazard stripes the car drives over (the lift itself starts here)
    const plateTex = makeStripeTexture(course.theme === 'foundry' ? '#ffab00' : '#00e5ff', '#151515');
    plateTex.repeat.set(5, 1);
    const kicker = new THREE.Mesh(new THREE.PlaneGeometry(ks.width - 1, 6), decalMat(plateTex));
    kicker.rotation.x = -Math.PI / 2;
    const kg = new THREE.Group();
    kg.position.copy(kf.pos).addScaledVector(kf.right, ks.centre).addScaledVector(kf.up, 0.09 + ks.elev);
    kg.quaternion.copy(makeTrackQuaternion(kf));
    kg.add(kicker);
    worldGroup.add(kg);

    // "Line it up" chevrons down the middle of the lane before the ramp
    buildRibbon(j.takeoffU - (j.side ? 0.015 : 0.022), j.takeoffU - 0.002, ks.centre - 3, ks.centre + 3, (u) => 0.08 + span(u).elev,
      decalMat(F.arrowTex, { blending: THREE.AdditiveBlending }), 1 / 16);

    // Molten river running alongside the lower road under this jump (Foundry skin only)
    let lowerU = -1;
    if (course.theme === 'foundry') {
      const mid = sampleTrack((j.gapStart + j.gapEnd) / 2);
      lowerU = strandUBelow(mid.pos.x, mid.pos.z, (j.gapStart + j.gapEnd) / 2);
      for (const side of [-1, 1]) {
        buildRibbon(lowerU - 0.035, lowerU + 0.035, side * (halfW + 3), side * (halfW + 16), -3.5, lavaMat, 1 / 30);
      }
    }
    F.jumps.push({ def: j, idx, lowerU });
  });

  // Crusher pistons on gantries
  const frameMat = toonMat(0x3b3532);
  const blockMat = toonMat(0x6d5f57);
  (course.pistons || []).forEach((p, idx) => {
    const midU = wrap01(p.start + wrap01(p.end - p.start) / 2);
    const f = sampleTrack(midU);
    const len = wrap01(p.end - p.start) * (state.TRACK_LENGTH || 2400);
    const g = new THREE.Group();
    g.position.copy(f.pos);
    g.quaternion.copy(makeTrackQuaternion(f));
    worldGroup.add(g);
    // Local frame: +x = left of road (makeTrackQuaternion uses -right), +y up, +z forward
    const lx = -p.side * (halfW / 2 - 0.3);
    const beam = new THREE.Mesh(new THREE.BoxGeometry(halfW + 3, 2.2, 4), frameMat);
    beam.position.set(lx, PISTON_REST + 9, 0);
    const postOuter = new THREE.Mesh(new THREE.BoxGeometry(2, PISTON_REST + 10, 2), frameMat);
    postOuter.position.set(-p.side * (halfW + 1.6), (PISTON_REST + 10) / 2, 0);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 1, 10), toonMat(0xb0a49a));
    const block = new THREE.Mesh(new THREE.BoxGeometry(halfW + 0.2, 5, Math.min(len, 34)), blockMat);
    const plateMat = new THREE.MeshBasicMaterial({ color: 0x331000 });
    const plate = new THREE.Mesh(new THREE.BoxGeometry(halfW - 1.2, 0.4, Math.min(len, 34) + 0.2), plateMat);
    plate.position.y = -2.6;
    block.add(plate);
    const warnMat = decalMat(makeStripeTexture('#ff3d00', '#1a0a05'), { opacity: 0.25 });
    warnMat.map.repeat.set(3, 6);
    const warn = new THREE.Mesh(new THREE.PlaneGeometry(halfW - 1.4, Math.min(len, 34)), warnMat);
    warn.rotation.x = -Math.PI / 2;
    warn.position.set(lx, 0.12, 0);
    g.add(beam, postOuter, rod, block, warn);
    attachInkOutline(block, 0.2);
    attachInkOutline(beam, 0.15);
    F.pistons.push({ def: p, idx, g, block, rod, plateMat, warnMat, lx });
    F.lastSlam.push(-1);
  });

  // Conveyor belts (full road width, arrows scroll sideways)
  F.conveyors = (course.conveyors || []).map((c) => {
    const tex = makeConveyorTexture();
    tex.repeat.set(2 * Math.sign(c.dir || 1), 1); // mirrored for belts pushing left
    const mesh = buildRibbon(c.start, c.end, -halfW + 0.3, halfW - 0.3, 0.07, decalMat(tex), 1 / 7);
    return { def: c, tex, mesh };
  });

  // Slag strips on the outside of the corners
  F.slagTex = makeSlagTexture();
  F.slagMats = (course.slagStrips || []).map((sl) => {
    const mat = decalMat(F.slagTex, { color: 0xffffff });
    const a = sl.side * (halfW - sl.width);
    const b = sl.side * (halfW - 0.3);
    buildRibbon(sl.start, sl.end, Math.min(a, b), Math.max(a, b), 0.07, mat, 1 / 10);
    return mat;
  });

  // Lava lake in the middle of the knot
  if (course.theme === 'foundry') {
    const lake = new THREE.Mesh(new THREE.CircleGeometry(70, 48), lavaMat);
    lake.rotation.x = -Math.PI / 2;
    lake.position.set(0, 3, 0);
    worldGroup.add(lake);
    F.lake = lake;
  }

  F.time = 0;
  state.courseFeatures.foundry = F;
}

/** Forge scenery: chimneys, furnaces and a hot glow, kept clear of the road. */
export function buildFoundryDecor() {
  const rand = makeSeededRand(1971);
  const brick = toonMat(0x3a2420);
  const steel = toonMat(0x4b4540);
  const glow = new THREE.MeshBasicMaterial({ color: 0xff6d00 });
  let placed = 0;
  let attempts = 0;
  while (placed < 46 && attempts < 900) {
    attempts++;
    const x = (rand() - 0.5) * 1400;
    const z = (rand() - 0.5) * 1400;
    const rad = 7 + rand() * 10;
    if (Math.hypot(x, z) < 90) continue; // the lava lake
    if (minDistToCurrentTrack(x, z) < rad + 34) continue;
    const g = new THREE.Group();
    g.position.set(x, -20, z);
    if (placed % 3 === 0) {
      // Furnace: squat block with a glowing mouth
      const h = 30 + rand() * 30;
      const body = new THREE.Mesh(new THREE.BoxGeometry(rad * 2.4, h, rad * 2.4), brick);
      body.position.y = h / 2;
      const mouth = new THREE.Mesh(new THREE.PlaneGeometry(rad * 1.4, h * 0.3), glow);
      mouth.position.set(0, h * 0.3, rad * 1.21);
      g.add(body, mouth);
      attachInkOutline(body, 0.4);
    } else {
      // Chimney stack with a hot rim
      const h = 90 + rand() * 120;
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.55, rad * 0.8, h, 10), placed % 2 ? brick : steel);
      stack.position.y = h / 2;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(rad * 0.58, 0.9, 6, 16), glow);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = h;
      g.add(stack, rim);
      attachInkOutline(stack, 0.4);
    }
    g.rotation.y = rand() * Math.PI;
    worldGroup.add(g);
    placed++;
  }
}

function raceClock() {
  return state.gameState === 'racing' || state.gameState === 'finished' ? (state.raceElapsed || 0) : (state.totalTime || 0);
}

/** Animate pistons, belts and lava (menus/flyover and during the race). */
export function updateFoundry(dt) {
  const F = state.courseFeatures.foundry;
  if (!F) return;
  F.time += dt;
  const t = raceClock();
  F.lavaTex.offset.y -= dt * 0.06;
  F.lavaTex.offset.x += dt * 0.02;
  F.arrowTex.offset.y -= dt * 1.2;
  for (const c of F.conveyors) c.tex.offset.x -= dt * 0.55 * c.def.dir;
  const slagPulse = 0.75 + 0.25 * Math.sin(F.time * 3.1);
  for (const m of F.slagMats) m.color.setScalar(slagPulse);

  const primary = getLocalPrimaryRacer();
  F.pistons.forEach((P, k) => {
    const ph = pistonPhase(P.def, t);
    const bottom = PISTON_REST * (1 - ph.drop) + 0.3;
    P.block.position.set(P.lx, bottom + 2.5, 0);
    const rodLen = Math.max(0.5, PISTON_REST + 9 - (bottom + 5));
    P.rod.scale.y = rodLen;
    P.rod.position.set(P.lx, bottom + 5 + rodLen / 2, 0);
    const hot = ph.phase === 'warn' ? 0.35 + 0.65 * ph.t : (ph.phase === 'slam' ? 1 : (ph.phase === 'rise' ? 1 - ph.t : 0.1));
    P.plateMat.color.setRGB(0.2 + 0.8 * hot, 0.06 + 0.3 * hot, 0);
    P.warnMat.opacity = ph.phase === 'warn' ? 0.35 + 0.5 * Math.abs(Math.sin(F.time * 14)) : (ph.phase === 'slam' ? 0.9 : 0.2);
    // Hammer thump for a local player nearby
    const cycle = Math.floor((t - (P.def.offset || 0)) / P.def.period);
    if (ph.phase === 'slam' && F.lastSlam[k] !== cycle) {
      F.lastSlam[k] = cycle;
      if (primary && state.gameState === 'racing' && Math.abs(du(primary.u, P.def.start)) < 0.07) {
        sound.playImpact(0.45);
        sound.playTone(70, 0.25, 'square', 0.08);
      }
    }
  });
}

function endJump(r) {
  r.foundryJumpIdx = -1;
  r.airLift = 0;
  r.airPitch = 0;
}

/**
 * Per-racer Foundry logic (only for cars this client simulates): jumps, landings, pistons,
 * conveyors, slag. Runs once per frame after the car moved.
 */
export function applyFoundryToRacer(r, dt) {
  const F = state.courseFeatures.foundry;
  const course = state.currentCourse;
  if (!F) {
    if (r.foundryJumpIdx >= 0) endJump(r);
    return;
  }
  if (r.foundryJumpIdx === undefined) r.foundryJumpIdx = -1;
  if (r.recoveryState !== 'none' || (r.dir || 1) !== 1) {
    if (r.foundryJumpIdx >= 0) endJump(r);
    return;
  }
  const halfW = course.width / 2;
  const prevU = r.prevU !== undefined ? r.prevU : r.u;

  // --- Jumps ---
  if (r.foundryJumpIdx >= 0) {
    const J = F.jumps[r.foundryJumpIdx];
    const p = jumpProgress(J.def, r.u);
    if (p < 0 || p >= 0.995) {
      let grade = landingGrade(isAnyHumanRacer(r) ? r.relYaw : (r.relYaw || 0) * 0.5);
      if (grade === 'clean' && r.speed < (r.jumpStartSpeed || 0) * 0.88) grade = 'ok'; // scraped a wall on the way over
      endJump(r);
      onLanding(r, grade);
    } else {
      r.airLift = jumpHeight(J.def, p);
      const spanLen = wrap01(J.def.landU - J.def.takeoffU) * (state.TRACK_LENGTH || 2400);
      r.airPitch = Math.atan(jumpSlope(J.def, p, spanLen)) * 0.8;
      // Momentum carries you over the gap: the physics step leaves speed alone while you fly
      // (see inTetheredFlight), so braking can no longer park a car in mid-air.
      r.speed = Math.max(r.speed, 30);
    }
  } else {
    for (const J of F.jumps) {
      if (J.def.side && (r.lat || 0) * J.def.side <= 0) continue; // lane-only hop (Rooftops)
      if (crossesTakeoff(J.def, prevU, r.u)) {
        r.foundryJumpIdx = J.idx;
        r.jumpStartSpeed = Math.max(30, r.speed);
        r.isDrifting = false;
        r.driftCharge = 0;
        r.driftTier = 0;
        r.airLift = 0;
        r.speed = Math.max(r.speed, 30);
        if (isLocalHumanRacer(r)) sound.playHop();
        break;
      }
    }
  }

  const grounded = (r.airLift || 0) < 0.5;

  // --- Pistons ---
  if (grounded && (r.featureCooldown || 0) <= 0) {
    const t = raceClock();
    for (const P of F.pistons) {
      if (crushes(P.def, t, r.u, r.lat)) {
        r.featureCooldown = 1.2;
        spinOutRacer(r, 'CRUNCH!', 1.5);
        break;
      }
    }
  }

  // --- Conveyors ---
  if (grounded && r.superOverdriveTimer <= 0) {
    for (const c of F.conveyors) {
      const push = conveyorPush(c.def, r.u, r.lat, halfW);
      if (push) {
        r.lat += push * dt;
        break;
      }
    }
  }

  // --- Slag (grip loss lives in getCoursePhysics; here: drag + sizzle) ---
  if (grounded && course.slagStrips) {
    for (const sl of course.slagStrips) {
      if (onSlag(sl, r.u, r.lat, halfW)) {
        r.speed -= r.speed * 0.45 * dt;
        r.trackBoostBonus = 0;
        if (Math.random() < 0.3) {
          _v.set((Math.random() - 0.5) * 4, 3 + Math.random() * 3, (Math.random() - 0.5) * 4);
          spawnKirbyParticle(r.worldPos, _v, 'crimson');
        }
        break;
      }
    }
  }
}

function onLanding(r, grade) {
  const human = isAnyHumanRacer(r);
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2;
    _v.set(Math.cos(a) * 9, 2 + Math.random() * 4, Math.sin(a) * 9);
    spawnKirbyParticle(r.worldPos, _v, 'yellow');
  }
  if (grade === 'clean') {
    r.padBoostTimer = Math.max(r.padBoostTimer || 0, 0.7);
    r.nitro = Math.min(100, (r.nitro || 0) + 10);
    if (human) {
      spawnComicBubble('CLEAN LANDING!', r.worldPos, 'boost', 1.0);
      if (isLocalHumanRacer(r)) sound.playBoostBlast(true);
    }
  } else if (grade === 'skid') {
    r.speed *= 0.72;
    r.microStunTimer = Math.max(r.microStunTimer || 0, 0.55);
    r.relYaw = (r.relYaw || 0) * 0.4;
    if (human) {
      spawnComicBubble('SKID!', r.worldPos, 'impact', 0.95);
      if (isLocalHumanRacer(r)) sound.playImpact(0.6);
    }
  } else if (isLocalHumanRacer(r)) {
    sound.playImpact(0.3);
  }
}

/**
 * AI lane override for the Foundry: pick the safe piston side before a guarded landing, keep
 * off the slag. Returns a target lat or null.
 */
export function getFoundryAiTarget(r) {
  const F = state.courseFeatures.foundry;
  if (!F) return null;
  const course = state.currentCourse;
  const halfW = course.width / 2;
  const L = state.TRACK_LENGTH || 2400;
  // Guarded landing ahead (or underneath while airborne)
  const groups = new Map();
  for (const P of F.pistons) {
    const key = P.def.start;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(P.def);
  }
  for (const [start, list] of groups) {
    const ahead = wrap01(start - r.u);
    if (ahead < 0.07 || inZone(list[0], r.u) >= 0) {
      const v = Math.max(20, r.speed || 40);
      const eta = inZone(list[0], r.u) >= 0 ? 0 : (ahead * L) / v;
      const under = (wrap01(list[0].end - list[0].start) * L) / v;
      // Weaker drivers sometimes misjudge the timing (decided once per landing per lap)
      const key = `${r.lap}-${start}`;
      if (r.foundryGambleKey !== key) {
        r.foundryGambleKey = key;
        r.foundryGamble = Math.random() < (1 - (r.aiSkill || 0.92)) * 2.2 ? (Math.random() < 0.5 ? -1 : 1) : 0;
      }
      const side = r.foundryGamble || safeSideForWindow(list, raceClock() + eta, raceClock() + eta + under);
      return side * (halfW * 0.5);
    }
  }
  // Slag ahead / underneath: stay inside of it
  for (const sl of course.slagStrips || []) {
    const ahead = wrap01(sl.start - r.u);
    if (ahead < 0.025 || inZone(sl, r.u) >= 0) {
      const limit = halfW - sl.width - 2.2;
      if ((r.aiTargetLat || 0) * sl.side > limit) return sl.side * limit;
      return null;
    }
  }
  // Line up straight and central before a ramp
  for (const J of F.jumps) {
    if (J.def.side) continue; // lane-only hops: just stay on your lane
    const ahead = wrap01(J.def.takeoffU - r.u);
    if (ahead < 0.02) return THREE.MathUtils.clamp(r.lat || 0, -5, 5);
  }
  return null;
}

/** HUD pill for the primary racer. */
export function getFoundryHud(r) {
  const F = state.courseFeatures.foundry;
  if (!F || !r) return null;
  const course = state.currentCourse;
  // Pistons ahead (in the air or already under them): advise the side that stays clear the whole way
  {
    const L = state.TRACK_LENGTH || 2400;
    const v = Math.max(20, r.speed || 40);
    for (const P of F.pistons) {
      const ahead = wrap01(P.def.start - r.u);
      const inside = inZone(P.def, r.u) >= 0;
      if (!inside && !(r.foundryJumpIdx >= 0 && ahead < 0.06)) continue;
      const list = F.pistons.filter((Q) => Q.def.start === P.def.start).map((Q) => Q.def);
      const arrive = raceClock() + (inside ? 0 : (ahead * L) / v);
      const leave = raceClock() + (wrap01(P.def.end - r.u) * L) / v;
      const side = safeSideForWindow(list, arrive, leave);
      return { val: side < 0 ? '◄ LAND LEFT • PISTONS' : 'LAND RIGHT ► • PISTONS', hot: false, warn: true };
    }
  }
  if (r.foundryJumpIdx >= 0) return { val: 'AIRBORNE • LAND STRAIGHT', hot: true, warn: false };
  if (getCoursePhysicsTag(r) === 'SLAG') return { val: 'SLAG! NO GRIP', hot: false, warn: true };
  for (const c of F.conveyors) {
    if (inZone(c.def, r.u) >= 0) return { val: c.def.dir > 0 ? 'CONVEYOR ► PUSHING' : '◄ CONVEYOR PUSHING', hot: false, warn: false };
  }
  for (const J of F.jumps) {
    if (wrap01(J.def.takeoffU - r.u) < 0.03) return { val: 'RAMP AHEAD • LINE UP', hot: true, warn: false };
  }
  return { val: course.mechanicHint ? 'CROSSFIRE JUMPS' : '', hot: false, warn: false };
}

function getCoursePhysicsTag(r) {
  const course = state.currentCourse;
  for (const sl of course.slagStrips || []) {
    if (onSlag(sl, r.u, r.lat, course.width / 2)) return 'SLAG';
  }
  return '';
}
