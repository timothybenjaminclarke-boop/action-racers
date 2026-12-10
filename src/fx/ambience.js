// Per-track ambient atmosphere: a cloud of particles that always surrounds the camera
// (world-space, wrapped around the camera so it has real parallax as you drive), plus
// lightning flashes on stormy tracks. One cheap Points draw call per track.
import * as THREE from 'three';
import { scene, hemiLight, P1_ONLY_LAYER, P2_ONLY_LAYER } from '../rendering/scene.js';

// size: point size, box: half-extent around the camera, vel: base velocity, jitter: random
// velocity spread, colors: palette, flicker: twinkle speed (0 = steady)
const PRESETS = {
  fortress: { count: 700, size: 0.9, box: [70, 40, 70], vel: [1.5, -5, 0.6], jitter: [1.2, 1.2, 1.2], colors: [0xffffff, 0xd6f4ff], opacity: 0.85 },
  apokolips: { count: 420, size: 0.8, box: [70, 40, 70], vel: [0.4, 4.2, 0.3], jitter: [1.8, 1.6, 1.8], colors: [0xff6d00, 0xffab00, 0xff3d00], flicker: 9, opacity: 0.95 },
  canyon: { count: 260, size: 0.7, box: [80, 30, 80], vel: [2.2, 0.3, 1.1], jitter: [1, 0.6, 1], colors: [0xffd7a8, 0xffb070], opacity: 0.55 },
  carnival: { count: 320, size: 0.75, box: [70, 40, 70], vel: [0.4, -2.2, 0.3], jitter: [1.5, 0.8, 1.5], colors: [0xff00a8, 0x00e5ff, 0xffea00, 0x76ff03], flicker: 5, opacity: 0.9 },
  speedforce: { count: 300, size: 0.7, box: [60, 25, 60], vel: [0, 0.6, 0], jitter: [2.5, 1.5, 2.5], colors: [0xffea00, 0xfff59d, 0xff9100], flicker: 16, opacity: 0.95 },
  skyscraper: { count: 260, size: 0.55, box: [90, 40, 90], vel: [14, 0.2, 4], jitter: [3, 0.4, 2], colors: [0xffffff, 0xcfe8ff], opacity: 0.45 },
  gotham: { lightning: true }, // point 'rain' read as snow, so Gotham gets lightning only
  storm: { lightning: true },
  harbour: { count: 220, size: 0.6, box: [80, 30, 80], vel: [0.6, 0.15, 0.3], jitter: [0.4, 0.2, 0.4], colors: [0xffe0a3, 0xfff4d6], flicker: 2, opacity: 0.6 },
  space: { count: 320, size: 0.55, box: [100, 60, 100], vel: [0, 0, 0], jitter: [0.6, 0.6, 0.6], colors: [0xffffff, 0x9be7ff, 0xff9bf2], flicker: 3, opacity: 0.8 },
  asteroids: { count: 320, size: 0.55, box: [100, 60, 100], vel: [0, 0, 0], jitter: [0.8, 0.8, 0.8], colors: [0xffffff, 0xc7b7ff], flicker: 3, opacity: 0.75 },
  starbattle: { count: 260, size: 0.6, box: [100, 60, 100], vel: [0, 0, 0], jitter: [1, 1, 1], colors: [0xffffff, 0xff8a80], flicker: 4, opacity: 0.75 },
  foundry: { count: 460, size: 0.75, box: [70, 40, 70], vel: [0.6, 3.6, 0.4], jitter: [1.8, 1.6, 1.8], colors: [0xff6d00, 0xffab00, 0x9e9e9e, 0x616161], flicker: 8, opacity: 0.9 },
  maelstrom: { count: 360, size: 0.6, box: [90, 50, 90], vel: [0, -1.6, 0], jitter: [2.2, 0.8, 2.2], colors: [0xffffff, 0x7ff5e6, 0x00e5ff], flicker: 4, opacity: 0.8 },
  blackhole: { count: 300, size: 0.55, box: [100, 60, 100], vel: [0, 0, 0], jitter: [0.6, 0.6, 0.6], colors: [0xffd180, 0xffffff], flicker: 3, opacity: 0.7 },
};

let current = null;
const _cam = new THREE.Vector3();

function makeDotTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.55)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}
let dotTex = null;

function disposeCloud(cloud) {
  if (!cloud) return;
  scene.remove(cloud.points);
  cloud.points.geometry.dispose();
  cloud.points.material.dispose();
}

export function disposeAmbience() {
  if (!current) return;
  disposeCloud(current.clouds[0]);
  disposeCloud(current.clouds[1]);
  if (current.baseHemi !== undefined) hemiLight.intensity = current.baseHemi;
  current = null;
}

// One cloud per viewport: P1's cloud wraps around P1's camera on the P1-only layer, and in
// split-screen P2 gets its own cloud on the P2-only layer, so each player sees particles around them
function makeCloud(p, cameraPos, layer) {
  dotTex = dotTex || makeDotTexture();
  const n = p.count;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const base = new Float32Array(n * 3);
  const vel = new Float32Array(n * 3);
  const phase = new Float32Array(n);
  const tmp = new THREE.Color();
  const c0 = cameraPos || new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    for (let a = 0; a < 3; a++) {
      pos[i * 3 + a] = [c0.x, c0.y, c0.z][a] + (Math.random() * 2 - 1) * p.box[a];
      vel[i * 3 + a] = p.vel[a] + (Math.random() * 2 - 1) * p.jitter[a];
    }
    tmp.setHex(p.colors[i % p.colors.length]);
    base[i * 3] = tmp.r; base[i * 3 + 1] = tmp.g; base[i * 3 + 2] = tmp.b;
    phase[i] = Math.random() * Math.PI * 2;
  }
  col.set(base);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({
    size: p.size * 1.7,
    map: dotTex,
    vertexColors: true,
    transparent: true,
    opacity: p.opacity ?? 0.8,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 11;
  points.layers.set(layer);
  scene.add(points);
  return { points, base, vel, phase };
}

export function buildAmbience(theme, cameraPos) {
  disposeAmbience();
  const p = PRESETS[theme];
  if (!p) return;
  current = { preset: p, time: 0, nextBolt: 4 + Math.random() * 6, flash: 0, baseHemi: hemiLight.intensity, clouds: [null, null] };
  if (p.count) current.clouds[0] = makeCloud(p, cameraPos, P1_ONLY_LAYER);
}

const wrap = (v, c, h) => c + ((((v - c + h) % (2 * h)) + 2 * h) % (2 * h)) - h;

function updateCloud(cloud, p, dt, cam) {
  cam.getWorldPosition(_cam);
  const pos = cloud.points.geometry.attributes.position.array;
  const col = cloud.points.geometry.attributes.color.array;
  const { vel, base, phase } = cloud;
  const [hx, hy, hz] = p.box;
  const fl = p.flicker || 0;
  for (let i = 0; i < pos.length / 3; i++) {
    const k = i * 3;
    pos[k] = wrap(pos[k] + vel[k] * dt, _cam.x, hx);
    pos[k + 1] = wrap(pos[k + 1] + vel[k + 1] * dt, _cam.y, hy);
    pos[k + 2] = wrap(pos[k + 2] + vel[k + 2] * dt, _cam.z, hz);
    if (fl) {
      const tw = 0.55 + 0.45 * Math.sin(current.time * fl + phase[i]);
      col[k] = base[k] * tw; col[k + 1] = base[k + 1] * tw; col[k + 2] = base[k + 2] * tw;
    }
  }
  cloud.points.geometry.attributes.position.needsUpdate = true;
  if (fl) cloud.points.geometry.attributes.color.needsUpdate = true;
}

/** End any lightning flash at once (used when pausing, so the frozen frame isn't flash-bright). */
export function clearAmbienceFlash() {
  if (!current) return;
  current.flash = 0;
  if (current.baseHemi !== undefined) hemiLight.intensity = current.baseHemi;
}

/** cameraP2 is passed only in local split-screen. */
export function updateAmbience(dt, camera, cameraP2 = null) {
  if (!current || !camera) return;
  const p = current.preset;
  current.time += dt;

  if (current.clouds[0]) updateCloud(current.clouds[0], p, dt, camera);
  if (p.count) {
    if (cameraP2 && !current.clouds[1]) current.clouds[1] = makeCloud(p, cameraP2.position, P2_ONLY_LAYER);
    if (current.clouds[1]) {
      current.clouds[1].points.visible = Boolean(cameraP2);
      if (cameraP2) updateCloud(current.clouds[1], p, dt, cameraP2);
    }
  }

  // Lightning: a double flash every few seconds lights the whole scene for a beat
  if (p.lightning) {
    current.nextBolt -= dt;
    if (current.nextBolt <= 0) {
      current.flash = 0.42;
      current.nextBolt = 5 + Math.random() * 9;
    }
    if (current.flash > 0) {
      current.flash = Math.max(0, current.flash - dt);
      const t = 0.42 - current.flash; // 0..0.42
      const pulse = Math.max(0, 1 - Math.abs(t - 0.04) / 0.05) + 0.7 * Math.max(0, 1 - Math.abs(t - 0.2) / 0.08);
      hemiLight.intensity = current.baseHemi * (1 + pulse * 1.8);
    } else {
      hemiLight.intensity = current.baseHemi;
    }
  }
}
