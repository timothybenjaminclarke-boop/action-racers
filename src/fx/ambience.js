// Per-track ambient atmosphere: a cloud of particles that always surrounds the camera
// (world-space, wrapped around the camera so it has real parallax as you drive), plus
// lightning flashes on stormy tracks. One cheap Points draw call per track.
import * as THREE from 'three';
import { scene, hemiLight } from '../rendering/scene.js';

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

export function disposeAmbience() {
  if (!current) return;
  if (current.points) {
    scene.remove(current.points);
    current.points.geometry.dispose();
    current.points.material.dispose();
  }
  if (current.baseHemi !== undefined) hemiLight.intensity = current.baseHemi;
  current = null;
}

export function buildAmbience(theme, cameraPos) {
  disposeAmbience();
  const p = PRESETS[theme];
  if (!p) return;
  current = { preset: p, time: 0, nextBolt: 4 + Math.random() * 6, flash: 0, baseHemi: hemiLight.intensity };
  if (!p.count) return;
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
  scene.add(points);
  Object.assign(current, { points, base, vel, phase });
}

const wrap = (v, c, h) => c + ((((v - c + h) % (2 * h)) + 2 * h) % (2 * h)) - h;

export function updateAmbience(dt, camera) {
  if (!current || !camera) return;
  const p = current.preset;
  current.time += dt;
  camera.getWorldPosition(_cam);

  if (current.points) {
    const pos = current.points.geometry.attributes.position.array;
    const col = current.points.geometry.attributes.color.array;
    const { vel, base, phase } = current;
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
    current.points.geometry.attributes.position.needsUpdate = true;
    if (fl) current.points.geometry.attributes.color.needsUpdate = true;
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
