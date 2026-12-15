// =====================================================================================
// METROPOLIS ROOFTOPS (Justice Cup race 1, reworks Metropolis Midnight)
// The street loop stays easy. A fork lets you climb a parking-garage ramp onto the rooftops:
// jump the alleys between buildings (lane-only crossover jumps from foundry.js, real gravity:
// too slow and you drop into the alley), fly the big tower-to-tower jump through a Nitro ring,
// smash through billboards (a small slowdown), and ride the solar beams, which only sweep the
// rooftops. The rooftop lane then drops down a skyscraper face back to the street.
// =====================================================================================
import * as THREE from 'three';
import { state, isAnyHumanRacer, isLocalHumanRacer } from '../state/gameState.js';
import { worldGroup, toonMat, attachInkOutline } from '../rendering/scene.js';
import { sampleTrack, makeTrackQuaternion, getRoadDeckInfo, getCoursePhysics } from './trackEngine.js';
import { sound } from '../audio/ComicSoundEngine.js';
import { spawnComicBubble, spawnKirbyParticle } from '../fx/fxSystem.js';
import { wrap01, inZone } from '../utils/rooftopsMath.js';
import { FREE_JUMP, freeJumpTime, launchUpSpeed, flightHeight } from '../utils/foundryMath.js';

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const RING_R = 4.6; // fly within this of the ring's centre to collect it
const BILLBOARD_RESPAWN = 5;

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

function makeWindowTexture() {
  return canvasTex(128, 256, (g, w, h) => {
    g.fillStyle = '#141a33';
    g.fillRect(0, 0, w, h);
    let seed = 9;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let y = 8; y < h; y += 20) {
      for (let x = 8; x < w; x += 20) {
        const lit = rnd();
        g.fillStyle = lit > 0.55 ? (lit > 0.85 ? '#fff59d' : '#ffd54f') : '#232b4f';
        g.fillRect(x, y, 11, 13);
      }
    }
  });
}

const ADS = [
  ['#ff1744', '#ffea00', 'ZAP!', 'COLA'],
  ['#00e5ff', '#ffffff', 'DAILY', 'PLANET'],
  ['#ffea00', '#ff1744', 'MEGA', 'BURGER'],
];

function makeAdTexture(k) {
  const [bg, fg, a, b] = ADS[k % ADS.length];
  return canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#000';
    g.lineWidth = 10;
    g.strokeRect(5, 5, w - 10, h - 10);
    g.fillStyle = fg;
    g.font = 'bold 50px sans-serif';
    g.textAlign = 'center';
    g.fillText(a, w / 2, 58);
    g.font = 'bold 36px sans-serif';
    g.fillText(b, w / 2, 104);
  });
}

function deckFor(u, side) {
  const info = getRoadDeckInfo(u);
  if (!info.isSplit || !info.rightDeck) return null;
  return side < 0 ? info.leftDeck : info.rightDeck;
}

/** World point on the rooftop deck at track position u, lateral offset lat. */
function roofPoint(u, lat, out = new THREE.Vector3()) {
  const f = sampleTrack(u);
  const info = getRoadDeckInfo(u);
  const elev = info.isSplit ? (lat < 0 ? info.leftDeck.elev : info.rightDeck.elev) : 0;
  return out.copy(f.pos).addScaledVector(f.right, lat).addScaledVector(f.up, elev);
}

export function buildRooftops(course) {
  state.courseFeatures.rooftops = null;
  const R0 = course.rooftops;
  if (!R0) return;
  const sp = course.splits[R0.splitIdx];
  const side = R0.side;
  const RT = { def: R0, billboards: [], shards: [], time: 0 };
  const winTex = makeWindowTexture();
  const buildingMat = new THREE.MeshLambertMaterial({ map: winTex });
  const roofMat = toonMat(0x2a3150);
  const concrete = toonMat(0x6b7088);

  // --- Buildings under the rooftop lane (gaps left at the alleys) ---
  const N = state.trackFrames.length;
  const hopGaps = (course.crossoverJumps || []).filter((j) => j.side === side);
  const inAlley = (u) => hopGaps.some((j) => inZone({ start: j.gapStart - 0.002, end: j.gapEnd + 0.002 }, u) >= 0);
  const flatStart = sp.start + (sp.end - sp.start) * 0.22;
  const flatEnd = sp.start + (sp.end - sp.start) * 0.78;
  const blockStep = 7;
  for (let i = Math.floor(flatStart * N); i < Math.floor(flatEnd * N); i += blockStep) {
    const uA = i / N;
    const uB = Math.min(flatEnd, (i + blockStep) / N);
    if (inAlley(uA) || inAlley(uB) || inAlley((uA + uB) / 2)) continue;
    const deck = deckFor((uA + uB) / 2, side);
    if (!deck) continue;
    const f = sampleTrack((uA + uB) / 2);
    const len = f.pos.distanceTo(sampleTrack(uB).pos) * 2 - 1.2;
    const width = deck.max - deck.min + 3;
    const height = 46;
    const b = new THREE.Mesh(new THREE.BoxGeometry(width, height, Math.max(4, len)), buildingMat);
    const top = roofPoint((uA + uB) / 2, (deck.min + deck.max) / 2);
    b.position.copy(top).addScaledVector(f.up, -height / 2 - 1.6);
    b.quaternion.copy(makeTrackQuaternion(f));
    worldGroup.add(b);
    attachInkOutline(b, 0.2);
    // Water tower on every third roof
    if ((i / blockStep) % 3 === 0) {
      const tw = new THREE.Group();
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 3.4, 12), roofMat);
      tank.position.y = 6.2;
      const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 4.6, 6), concrete);
      legs.position.y = 2.3;
      tw.add(tank, legs);
      tw.position.copy(roofPoint((uA + uB) / 2, side * 26.5 - side * 0.5)).addScaledVector(f.up, -0.5);
      tw.quaternion.copy(makeTrackQuaternion(f));
      worldGroup.add(tw);
    }
  }

  // --- Parking-garage columns under the climb, a lit skyscraper face beside the drop ---
  const climbEnd = flatStart;
  for (let k = 0; k < 6; k++) {
    const u = sp.start + (climbEnd - sp.start) * ((k + 0.5) / 6);
    const deck = deckFor(u, side);
    if (!deck) continue;
    const f = sampleTrack(u);
    for (const lat of [deck.min + 1.5, deck.max - 1.5]) {
      const top = roofPoint(u, lat);
      const h = top.y - (f.pos.y - 30);
      const col = new THREE.Mesh(new THREE.BoxGeometry(1.4, h, 1.4), concrete);
      col.position.copy(top).add(_v.set(0, -h / 2 - 0.6, 0));
      worldGroup.add(col);
    }
  }
  {
    const u = (flatEnd + sp.end) / 2;
    const f = sampleTrack(u);
    const tower = new THREE.Mesh(new THREE.BoxGeometry(18, 120, 60), buildingMat);
    tower.position.copy(f.pos).addScaledVector(f.right, side * 40).addScaledVector(f.up, 20);
    tower.quaternion.copy(makeTrackQuaternion(f));
    worldGroup.add(tower);
    attachInkOutline(tower, 0.3);
  }

  const cLat = (u) => {
    const d = deckFor(u, side);
    return d ? (d.min + d.max) / 2 : side * 15.75;
  };

  // --- Nitro ring over the big tower-to-tower jump ---
  // Hung on the flight path of a car going FREE_JUMP.designSpeed, halfway through its flight
  // (the apex when the two roofs are level), over the middle of the lane.
  const ringJump = (course.crossoverJumps || []).find((j) => j.ring);
  if (ringJump) {
    const L = state.TRACK_LENGTH || 1642;
    const gapLen = wrap01(ringJump.gapEnd - ringJump.gapStart) * L;
    const T = freeJumpTime(gapLen);
    const g = getCoursePhysics(course, ringJump.gapStart).gravity || 35;
    const fLip = sampleTrack(ringJump.gapStart);
    const landU = wrap01(ringJump.gapEnd + FREE_JUMP.landPastGapM / L);
    const dh = _v.copy(sampleTrack(landU).pos).sub(fLip.pos).dot(fLip.up);
    const vUp = launchUpSpeed(dh, T, g);
    const t = T * 0.5;
    const ringU = wrap01(ringJump.gapStart + (FREE_JUMP.designSpeed * t) / L);
    const fR = sampleTrack(ringU);
    const rise = _v.copy(fR.pos).sub(fLip.pos).dot(fLip.up);
    const centre = cLat(ringU);
    const pos = roofPoint(ringU, centre).addScaledVector(fR.up, flightHeight(vUp, g, t) - rise + 0.25 + 0.9);
    const group = new THREE.Group();
    group.position.copy(pos);
    group.quaternion.copy(makeTrackQuaternion(fR));
    const gold = new THREE.MeshBasicMaterial({ color: 0xffd54f });
    const glow = new THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide });
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(RING_R + 0.4, 0.45, 10, 40), gold);
    const inner = new THREE.Mesh(new THREE.TorusGeometry(RING_R - 0.4, 0.16, 6, 40), new THREE.MeshBasicMaterial({ color: 0x00e5ff }));
    const film = new THREE.Mesh(new THREE.CircleGeometry(RING_R - 0.4, 32), glow);
    group.add(hoop, inner, film);
    attachInkOutline(hoop, 0.1);
    worldGroup.add(group);
    // Thin cables up to a crane arm on the far tower, so it isn't floating
    const craneTop = pos.clone().addScaledVector(fR.up, 16);
    const wireLen = 16 - (RING_R + 0.85);
    const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, wireLen, 5), toonMat(0x39415f));
    wire.position.copy(pos).addScaledVector(fR.up, RING_R + 0.85 + wireLen / 2);
    wire.quaternion.copy(group.quaternion);
    worldGroup.add(wire);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 30), toonMat(0xffb300));
    arm.position.copy(craneTop).addScaledVector(fR.tan, 10);
    arm.quaternion.copy(group.quaternion);
    worldGroup.add(arm);
    attachInkOutline(arm, 0.12);
    RT.ring = { def: ringJump, pos, fwd: fR.tan.clone(), group, film, pulse: 0 };
  }

  // --- Billboards across the rooftop lane ---
  R0.billboards.forEach((u, k) => {
    const deck = deckFor(u, side);
    const f = sampleTrack(u);
    const w = deck ? deck.max - deck.min : 20;
    const g = new THREE.Group();
    g.position.copy(roofPoint(u, deck ? (deck.min + deck.max) / 2 : side * 15.75));
    g.quaternion.copy(makeTrackQuaternion(f));
    const frame = toonMat(0x2b2f45);
    const panelMat = new THREE.MeshBasicMaterial({ map: makeAdTexture(k), side: THREE.DoubleSide });
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(w - 1, 6.5), panelMat);
    panel.position.y = 5.2;
    panel.rotation.y = Math.PI; // front face toward oncoming drivers (text reads correctly)
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.6, 9, 0.6), frame);
    legL.position.set(-(w / 2 - 0.3), 4.5, -0.3);
    const legR = legL.clone();
    legR.position.x = w / 2 - 0.3;
    g.add(panel, legL, legR);
    worldGroup.add(g);
    RT.billboards.push({ u, k, g, panel, panelMat, w, brokenAt: -99 });
  });

  // --- Police helicopter circling the rooftops with a searchlight ---
  const heli = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(2.4, 14, 10), toonMat(0x22283f));
  body.scale.set(1, 0.8, 1.6);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 6), toonMat(0x22283f));
  tail.position.z = -5;
  RT.rotor = new THREE.Mesh(new THREE.BoxGeometry(11, 0.12, 0.5), toonMat(0x9aa3c0));
  RT.rotor.position.y = 2.1;
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.6, 7, 40, 16, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xfff59d, transparent: true, opacity: 0.14, depthWrite: false, side: THREE.DoubleSide })
  );
  beam.position.y = -20;
  beam.rotation.x = 0.25;
  heli.add(body, tail, RT.rotor, beam);
  attachInkOutline(body, 0.12);
  worldGroup.add(heli);
  RT.heli = heli;
  RT.heliCentre = roofPoint((flatStart + flatEnd) / 2, side * 15.75).add(_v.set(0, 34, 0));

  state.courseFeatures.rooftops = RT;
  updateRooftops(0);
}

/** Animate helicopter, billboards and shards. */
export function updateRooftops(dt) {
  const RT = state.courseFeatures.rooftops;
  if (!RT) return;
  RT.time += dt;
  const a = RT.time * 0.35;
  RT.heli.position.copy(RT.heliCentre).add(_v.set(Math.cos(a) * 55, Math.sin(RT.time * 0.9) * 2, Math.sin(a) * 55));
  RT.heli.lookAt(_v2.copy(RT.heliCentre).add(_v.set(Math.cos(a + 0.1) * 55, 0, Math.sin(a + 0.1) * 55)));
  RT.rotor.rotation.y += dt * 28;
  if (RT.ring) {
    RT.ring.pulse = Math.max(0, RT.ring.pulse - dt * 2);
    const sc = 1 + Math.sin(RT.time * 3) * 0.04 + RT.ring.pulse * 0.35;
    RT.ring.group.scale.set(sc, sc, sc);
    RT.ring.group.rotateZ(dt * 0.6);
    RT.ring.film.material.opacity = 0.3 + RT.ring.pulse * 0.5;
  }
  const t = raceClock();
  for (const b of RT.billboards) {
    const since = t - b.brokenAt;
    const broken = since >= 0 && since < BILLBOARD_RESPAWN;
    b.panel.visible = !broken || since > BILLBOARD_RESPAWN - 0.4;
    const grow = broken && since > BILLBOARD_RESPAWN - 0.4 ? (since - (BILLBOARD_RESPAWN - 0.4)) / 0.4 : 1;
    b.panel.scale.set(1, Math.max(0.01, grow), 1);
  }
  for (let k = RT.shards.length - 1; k >= 0; k--) {
    const s = RT.shards[k];
    s.life -= dt;
    s.vel.y -= 30 * dt;
    s.mesh.position.addScaledVector(s.vel, dt);
    s.mesh.rotation.x += s.spin * dt;
    s.mesh.rotation.y += s.spin * 0.7 * dt;
    if (s.life <= 0) {
      worldGroup.remove(s.mesh);
      s.mesh.geometry.dispose();
      RT.shards.splice(k, 1);
    }
  }
}

function smashBillboard(RT, b, r) {
  b.brokenAt = raceClock();
  const f = sampleTrack(b.u);
  for (let k = 0; k < 14; k++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.2 + Math.random() * 1.6, 1 + Math.random()), b.panelMat);
    m.position.copy(b.g.position).addScaledVector(f.right, (Math.random() - 0.5) * b.w * 0.8).add(_v.set(0, 3 + Math.random() * 4, 0));
    worldGroup.add(m);
    const vel = f.tan.clone().multiplyScalar(14 + Math.random() * 12).add(_v.set((Math.random() - 0.5) * 12, 6 + Math.random() * 8, (Math.random() - 0.5) * 12));
    RT.shards.push({ mesh: m, vel, life: 1.6, spin: (Math.random() - 0.5) * 14 });
  }
  if (isAnyHumanRacer(r)) spawnComicBubble('SMASH!', r.worldPos, 'impact', 1.15);
  if (isLocalHumanRacer(r)) sound.playImpact(0.7);
}

/** Lane-aware Rooftops logic for one car (only cars this client simulates). */
export function applyRooftopsToRacer(r) {
  const RT = state.courseFeatures.rooftops;
  if (!RT || (r.dir || 1) !== 1) return;
  const R0 = RT.def;
  const t = raceClock();
  const prevU = r.prevU !== undefined ? r.prevU : r.u;
  const onRoof = (r.lat || 0) * R0.side > 0 && getRoadDeckInfo(r.u).isSplit;

  // Nitro ring: fly through it on the big jump
  if (RT.ring && r.recoveryState === 'airborne' && r.freeJumpIdx >= 0) {
    const F = state.courseFeatures.foundry;
    const J = F && F.jumps[r.freeJumpIdx];
    if (J && J.def === RT.ring.def) {
      const rel = _v.copy(r.fallPos).sub(RT.ring.pos);
      const sNow = rel.dot(RT.ring.fwd);
      const sPrev = r.ringPrevS;
      r.ringPrevS = sNow;
      if (sPrev !== undefined && sPrev < 0 && sNow >= 0) {
        const miss = rel.addScaledVector(RT.ring.fwd, -sNow).length();
        if (miss <= RING_R) {
          RT.ring.pulse = 1;
          r.nitro = Math.min(100, (r.nitro || 0) + 35);
          r.padBoostTimer = Math.max(r.padBoostTimer || 0, 1.2);
          r.ringHitAt = t;
          if (isAnyHumanRacer(r)) spawnComicBubble(miss < RING_R * 0.4 ? 'BULLSEYE! +35%' : 'RING! +35%', r.fallPos, 'boost', 1.2);
          if (isLocalHumanRacer(r)) sound.playBoostBlast(true);
          for (let k = 0; k < 12; k++) {
            const a2 = (k / 12) * Math.PI * 2;
            spawnKirbyParticle(RT.ring.pos, _v2.set(Math.cos(a2) * 8, Math.sin(a2) * 8, 0), 'yellow');
          }
        }
      }
      return;
    }
  }
  r.ringPrevS = undefined;
  if (r.recoveryState !== 'none') return;

  // Billboards: smash through on the rooftop lane
  if (onRoof && (r.airLift || 0) < 2) {
    for (const b of RT.billboards) {
      const a = ((prevU - b.u + 1.5) % 1) - 0.5;
      const c = ((r.u - b.u + 1.5) % 1) - 0.5;
      if (a < 0 && c >= 0 && c - a < 0.02) {
        const since = t - b.brokenAt;
        if (!(since >= 0 && since < BILLBOARD_RESPAWN)) {
          r.speed *= 0.86; // only an intact billboard slows you
          smashBillboard(RT, b, r);
        }
      }
    }
  }
}

/** HUD pill for the primary racer. */
export function getRooftopsHud(r) {
  const RT = state.courseFeatures.rooftops;
  if (!RT || !r) return null;
  const R0 = RT.def;
  const sp = state.currentCourse.splits[R0.splitIdx];
  if ((r.ringHitAt ?? -99) > raceClock() - 1.5) return { val: 'RING! +35% NITRO', hot: true, warn: false };
  if (RT.ring && r.freeJumpIdx >= 0 && r.recoveryState === 'airborne') return { val: 'AIM FOR THE RING!', hot: true, warn: false };
  if (RT.ring && (r.lat || 0) * R0.side > 0) {
    const toLip = wrap01(RT.ring.def.gapStart - r.u);
    if (toLip < 0.03) return { val: 'BIG JUMP • FULL SPEED!', hot: true, warn: false };
  }
  const ahead = wrap01(sp.start - r.u);
  if (ahead < 0.05) return { val: R0.side < 0 ? '◄ ROOFTOPS • STREET ►' : '◄ STREET • ROOFTOPS ►', hot: true, warn: false };
  if (inZone(sp, r.u) >= 0) {
    const onRoof = (r.lat || 0) * R0.side > 0;
    return { val: onRoof ? 'ROOFTOPS • RIDE THE BEAMS' : 'STREET • SAFE ROUTE', hot: onRoof, warn: false };
  }
  return { val: r.solarChargeTimer > 0 ? 'SOLAR CHARGE!' : 'NIGHT STREETS', hot: r.solarChargeTimer > 0, warn: false };
}
