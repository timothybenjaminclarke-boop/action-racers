// =====================================================================================
// MAELSTROM: the star-sea whirlpool (Cosmic Cup, replaces Galactic Warpway)
// The road spirals ~2.25 turns down a tightening, banked funnel. A sideways pull drags cars
// toward the inner "drain lip" (slow, churning); the outer "high line" rides the bank for a
// speed bonus and holds the only boost pads. At the bottom you slingshot out under the
// whirlpool and climb a ~20% wall where real grade physics bleed your speed.
// Gameplay math lives in utils/maelstromMath.js (unit-tested); this file wires it to racers
// and builds the scenery.
// =====================================================================================
import * as THREE from 'three';
import { state, getLocalPrimaryRacer } from '../state/gameState.js';
import { worldGroup, toonMat, skyDome } from '../rendering/scene.js';
import { sampleTrack, makeTrackQuaternion } from './trackEngine.js';
import {
  wrap01,
  zoneProgress,
  vortexPullSpeed,
  funnelBand,
} from '../utils/maelstromMath.js';

const DEBRIS_COUNT = 170;
// Funnel surface profile (radius, y): always below the spiral road at every radius
const FUNNEL_PROFILE = [[6, -44], [30, -40], [60, -24], [90, 10], [120, 44], [140, 52]];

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

// Diagonal streaks in lathe UV space read as spiral arms once wrapped around the funnel
function makeSwirlTexture() {
  return canvasTex(512, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    g.lineCap = 'round';
    for (let k = 0; k < 90; k++) {
      const x0 = rnd() * w;
      const y0 = rnd() * h;
      const len = 60 + rnd() * 220;
      const white = rnd() < 0.25;
      g.strokeStyle = white ? `rgba(230,255,252,${0.25 + rnd() * 0.35})` : `rgba(${20 + rnd() * 60},${200 + rnd() * 55},${210 + rnd() * 45},${0.12 + rnd() * 0.3})`;
      g.lineWidth = 2 + rnd() * (white ? 4 : 10);
      for (const dx of [-w, 0, w]) {
        g.beginPath();
        g.moveTo(x0 + dx, y0);
        g.lineTo(x0 + dx + len * 0.9, y0 + len * 0.45);
        g.stroke();
      }
    }
  });
}

// Inner drain lip: churning foam with arrows pointing into the funnel (across the strip)
function makeDrainTexture() {
  return canvasTex(128, 256, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, 'rgba(0,229,255,0.05)');
    grad.addColorStop(0.6, 'rgba(120,255,240,0.45)');
    grad.addColorStop(1, 'rgba(255,255,255,0.85)');
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,255,255,0.9)';
    g.lineWidth = 6;
    for (let y = 32; y < h; y += 64) {
      g.beginPath();
      g.moveTo(30, y - 18);
      g.lineTo(80, y);
      g.lineTo(30, y + 18);
      g.stroke();
    }
  });
}

// Outer high line: gold chevrons pointing forward along the road
function makeHighLineTexture() {
  return canvasTex(128, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,224,130,0.7)';
    g.lineWidth = 10;
    for (let y = 40; y < h; y += 128) {
      g.beginPath();
      g.moveTo(20, y + 34);
      g.lineTo(w / 2, y);
      g.lineTo(w - 20, y + 34);
      g.stroke();
    }
  });
}

function glowTexture(inner, outer) {
  return canvasTex(256, 256, (g, w) => {
    const h = w / 2;
    const grad = g.createRadialGradient(h, h, 0, h, h, h);
    grad.addColorStop(0, inner);
    grad.addColorStop(0.25, outer);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, w, w);
  });
}

/** Build a flat ribbon on the road between two lateral offsets (per-sample, inward-aware). */
function buildLaneRibbon(M, startU, endU, latFn, tex, vRepeatPerM) {
  const frames = state.trackFrames;
  const N = frames.length;
  const i0 = Math.floor(startU * N);
  const i1 = Math.floor(endU * N);
  const pos = [];
  const uv = [];
  const idx = [];
  let dist = 0;
  for (let i = i0; i <= i1; i++) {
    const f = frames[i % N];
    if (i > i0) dist += f.pos.distanceTo(frames[(i - 1) % N].pos);
    const [a, b] = latFn(M.inward[i % N]);
    for (const lat of [a, b]) {
      pos.push(
        f.pos.x + f.right.x * lat + f.up.x * 0.08,
        f.pos.y + f.right.y * lat + f.up.y * 0.08,
        f.pos.z + f.right.z * lat + f.up.z * 0.08
      );
    }
    const v = dist * vRepeatPerM;
    uv.push(0, v, 1, v);
    if (i > i0) {
      const k = (i - i0) * 2;
      idx.push(k - 2, k - 1, k, k - 1, k + 1, k);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const mat = new THREE.MeshBasicMaterial({
    map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  const mesh = new THREE.Mesh(geo, mat);
  worldGroup.add(mesh);
  return mesh;
}

/** Half rings arching over the road (tunnel under the whirlpool, climb gates). */
function buildArches(us, color, radius) {
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85 });
  return us.map((u) => {
    const f = sampleTrack(u);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.55, 6, 28, Math.PI), mat);
    ring.position.copy(f.pos).addScaledVector(f.up, 0.2);
    ring.quaternion.copy(makeTrackQuaternion(f));
    worldGroup.add(ring);
    return ring;
  });
}

export function buildMaelstrom(course) {
  state.courseFeatures.maelstrom = null;
  skyDome.rotation.y = 0;
  if (!course.maelstrom) return;
  const m = course.maelstrom;
  const frames = state.trackFrames;
  const N = frames.length;

  // Per-sample: which lat side faces the funnel centre, and the road grade (rise / run)
  const inward = new Int8Array(N);
  const grade = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const f = frames[i];
    const d = f.right.x * (m.center.x - f.pos.x) + f.right.z * (m.center.z - f.pos.z);
    inward[i] = d >= 0 ? 1 : -1;
    grade[i] = f.tan.y / Math.max(0.05, Math.hypot(f.tan.x, f.tan.z));
  }
  const M = { def: m, inward, grade, N, time: 0, skySpin: 0 };
  const halfW = course.width / 2;

  // Lane ribbons: drain lip (inner edge) and the gold high line (outer edge)
  M.drainTex = makeDrainTexture();
  M.highTex = makeHighLineTexture();
  M.drainMesh = buildLaneRibbon(M, m.funnel.start + 0.004, m.funnel.end, (s) => {
    const a = s * (halfW - m.drainWidth);
    return s > 0 ? [a, s * (halfW - 0.4)] : [s * (halfW - 0.4), a];
  }, M.drainTex, 1 / 14);
  M.highMesh = buildLaneRibbon(M, m.funnel.start + 0.004, m.funnel.end, (s) => {
    const a = -s * (halfW - m.highLineWidth);
    const b = -s * (halfW - 0.6);
    return a < b ? [a, b] : [b, a];
  }, M.highTex, 1 / 18);

  // The whirlpool surface (translucent, below the whole spiral) + its swirl
  M.swirlTex = makeSwirlTexture();
  M.swirlTex.repeat.set(3, 2);
  const lathe = new THREE.LatheGeometry(FUNNEL_PROFILE.map(([r, y]) => new THREE.Vector2(r, y)), 72);
  M.funnel = new THREE.Mesh(lathe, new THREE.MeshBasicMaterial({
    map: M.swirlTex, color: 0x6ff3e6, transparent: true, opacity: 0.85, depthWrite: false,
    side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  }));
  M.funnel.position.set(m.center.x, 0, m.center.z);
  worldGroup.add(M.funnel);
  const under = new THREE.Mesh(lathe, new THREE.MeshBasicMaterial({
    color: 0x021820, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide,
  }));
  under.position.copy(M.funnel.position).add(new THREE.Vector3(0, -2.5, 0));
  worldGroup.add(under);

  // The eye: white-hot core, a big soft glow and a light column up the open centre
  const coreY = FUNNEL_PROFILE[0][1] + 2;
  const core = new THREE.Mesh(new THREE.SphereGeometry(9, 24, 16), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  core.position.set(m.center.x, coreY, m.center.z);
  worldGroup.add(core);
  M.glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture('rgba(255,255,255,1)', 'rgba(120,255,240,0.55)'),
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  M.glow.scale.set(120, 120, 1);
  M.glow.position.copy(core.position);
  worldGroup.add(M.glow);
  M.column = new THREE.Mesh(new THREE.CylinderGeometry(5, 11, 190, 20, 1, true), new THREE.MeshBasicMaterial({
    color: 0x9ffcf0, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  }));
  M.column.position.set(m.center.x, coreY + 95, m.center.z);
  worldGroup.add(M.column);

  // Debris spiralling down the funnel just above its surface (always beneath the road)
  const debrisMat = toonMat(0x8fe9e0);
  M.debris = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), debrisMat, DEBRIS_COUNT);
  M.debrisData = [];
  for (let k = 0; k < DEBRIS_COUNT; k++) {
    M.debrisData.push({
      r: 30 + Math.random() * 110,
      a: Math.random() * Math.PI * 2,
      lift: 2 + Math.random() * 5,
      size: 0.8 + Math.random() * 2.4,
      spin: Math.random() * 6,
    });
  }
  worldGroup.add(M.debris);
  M._obj = new THREE.Object3D();
  // Exit tunnel samples: debris near the road where it passes under the funnel is hidden
  M.tunnelPts = [];
  for (let u = m.funnel.end - 0.01; u <= m.climb.start + 0.02; u += 0.002) M.tunnelPts.push(sampleTrack(u).pos.clone());

  // Tunnel arches under the whirlpool, amber gates up the climb
  M.tunnelArches = buildArches([0.672, 0.679, 0.686], 0x00e5ff, 16.5);
  const cs = m.climb.start;
  const ce = m.climb.end;
  M.climbArches = buildArches([0, 1, 2, 3].map((k) => cs + (ce - cs) * (0.12 + k * 0.24)), 0xffb300, 17);

  state.courseFeatures.maelstrom = M;
  updateDebris(M, 0);
}

// Funnel surface height at radius r (linear between profile points)
function funnelY(r) {
  const P = FUNNEL_PROFILE;
  if (r <= P[0][0]) return P[0][1];
  for (let k = 1; k < P.length; k++) {
    if (r <= P[k][0]) {
      const t = (r - P[k - 1][0]) / (P[k][0] - P[k - 1][0]);
      return P[k - 1][1] + (P[k][1] - P[k - 1][1]) * t;
    }
  }
  return P[P.length - 1][1];
}

function updateDebris(M, dt) {
  const c = M.def.center;
  for (let k = 0; k < DEBRIS_COUNT; k++) {
    const d = M.debrisData[k];
    d.a += dt * 0.42 * (70 / Math.max(25, d.r));
    d.r -= dt * (2.2 + 60 / Math.max(25, d.r));
    if (d.r < 22) {
      d.r = 135 + Math.random() * 8;
      d.a = Math.random() * Math.PI * 2;
    }
    d.spin += dt * 1.5;
    M._obj.position.set(c.x + Math.cos(d.a) * d.r, funnelY(d.r) + d.lift, c.z + Math.sin(d.a) * d.r);
    M._obj.rotation.set(d.spin, d.spin * 0.7, 0);
    let nearRoad = false;
    for (const p of M.tunnelPts) {
      if (Math.abs(p.y - M._obj.position.y) < 14 && Math.hypot(p.x - M._obj.position.x, p.z - M._obj.position.z) < 22) { nearRoad = true; break; }
    }
    M._obj.scale.setScalar(nearRoad ? 0.0001 : d.size);
    M._obj.updateMatrix();
    M.debris.setMatrixAt(k, M._obj.matrix);
  }
  M.debris.instanceMatrix.needsUpdate = true;
}

/** Animate the whirlpool (runs in menus/flyover and during the race). */
export function updateMaelstrom(dt) {
  const M = state.courseFeatures.maelstrom;
  if (!M) return;
  M.time += dt;
  M.funnel.rotation.y -= dt * 0.22;
  M.swirlTex.offset.y -= dt * 0.05;
  M.drainTex.offset.y -= dt * 0.9;
  M.highTex.offset.y -= dt * 1.4;
  const pulse = 1 + Math.sin(M.time * 2.4) * 0.08;
  M.glow.scale.set(120 * pulse, 120 * pulse, 1);
  M.column.material.opacity = 0.18 + Math.sin(M.time * 1.7) * 0.05;
  for (const a of M.climbArches) a.material.opacity = 0.55 + 0.4 * Math.max(0, Math.sin(M.time * 5));
  updateDebris(M, dt);
  // The sky turns with the water: slowly on the rim, faster the deeper the local player is
  const p = getLocalPrimaryRacer();
  const depth = p ? Math.max(0, zoneProgress(M.def.funnel, p.u)) : 0;
  M.skySpin = THREE.MathUtils.lerp(M.skySpin, 0.008 + depth * 0.07, Math.min(1, dt * 1.5));
  skyDome.rotation.y -= dt * M.skySpin;
}

/** Where a racer is relative to the whirlpool. null when not on the Maelstrom. */
export function getMaelstromInfo(r) {
  const M = state.courseFeatures.maelstrom;
  if (!M || !r) return null;
  const u = wrap01(r.u || 0);
  const i = Math.min(M.N - 1, Math.floor(u * M.N));
  const dir = r.dir || 1;
  const funnelP = zoneProgress(M.def.funnel, u);
  const climbP = zoneProgress(M.def.climb, u);
  const inward = M.inward[i];
  const band = funnelP >= 0 ? funnelBand(M.def, r.lat || 0, inward, state.TRACK_WIDTH / 2) : 'none';
  return { def: M.def, funnelP, climbP, inward, grade: M.grade[i] * dir, band, pull: vortexPullSpeed(M.def, u) };
}

/** Sideways pull toward the funnel's inner edge. Returns the info used (or null). */
export function applyVortexPull(r, dt, scale = 1) {
  const info = getMaelstromInfo(r);
  if (!info || info.pull <= 0 || r.superOverdriveTimer > 0) return info;
  const halfW = state.TRACK_WIDTH / 2;
  const inside = (r.lat || 0) * info.inward;
  const wallFade = 1 - Math.min(1, Math.max(0, (inside - (halfW - 3.6)) / 1.6));
  r.lat += info.inward * info.pull * scale * wallFade * dt;
  return info;
}

/** Lane effects in the funnel for a human driver: high-line bonus, drain-lip drag. */
export function applyFunnelBands(r, info, dt, onDrain) {
  if (!info || info.funnelP < 0) {
    r.maelBand = 'none';
    return;
  }
  const prev = r.maelBand;
  r.maelBand = info.band;
  const onWall = Math.abs(r.lat || 0) > state.TRACK_WIDTH / 2 - 2.4;
  if (info.band === 'high' && !onWall) {
    r.trackBoostBonus = Math.max(r.trackBoostBonus || 0, info.def.highLineBonus * (0.5 + 0.5 * info.funnelP));
  } else if (info.band === 'drain' && r.superOverdriveTimer <= 0) {
    r.speed -= r.speed * info.def.drainDrag * dt;
    r.trackBoostBonus = 0;
    if (prev !== 'drain') onDrain?.(r);
  }
}

/** HUD pill for the primary racer. */
export function getMaelstromHud(r) {
  const info = getMaelstromInfo(r);
  if (!info) return null;
  if (info.funnelP >= 0) {
    if (info.band === 'drain') return { val: 'DRAIN LIP! STEER OUT', hot: false, warn: true };
    if (info.band === 'high') return { val: 'HIGH LINE ▲ FAST', hot: true, warn: false };
    return { val: info.inward > 0 ? 'PULLING ► HOLD LEFT' : '◄ PULLING HOLD RIGHT', hot: false, warn: false };
  }
  if (info.climbP >= 0) return { val: 'THE CLIMB • BOOST NOW!', hot: true, warn: false };
  return { val: 'CALM WATERS', hot: false, warn: false };
}

/** Engine note drops as you sink into the whirlpool and rises again on the climb. */
export function getMaelstromEnginePitch(r) {
  const info = getMaelstromInfo(r);
  if (!info) return 1;
  if (info.funnelP >= 0) return 1 - 0.16 * info.funnelP;
  if (info.climbP >= 0) return 0.86 + 0.26 * info.climbP;
  return 1;
}

/** Scenery not tied to gameplay: distant star-sea moons. */
export function buildMaelstromDecor(course) {
  const moonMat = toonMat(0x9adfe0);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0x7ff5e6, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false });
  const moons = [
    [-620, 210, -480, 70], [700, 260, 120, 95], [180, 180, 820, 55], [-760, 150, 520, 45],
  ];
  for (const [x, y, z, rad] of moons) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.add(new THREE.Mesh(new THREE.SphereGeometry(rad, 28, 18), moonMat));
    const ring = new THREE.Mesh(new THREE.RingGeometry(rad * 1.35, rad * 1.9, 48), ringMat);
    ring.rotation.x = Math.PI / 2.4;
    g.add(ring);
    worldGroup.add(g);
  }
  return course;
}
