import * as THREE from 'three';
import { state, isLocal2P } from '../state/gameState.js';
import { scene, renderer, disposeObject3D, camera, cameraP2 } from '../rendering/scene.js';
import {
  getComicBubbleTexture,
  kirbyTexCyan,
  kirbyTexYellow,
  kirbyTexCrimson,
  smokeTex,
} from '../rendering/textures.js';
import { updateSkidMarks, clearSkidMarks } from './skidMarks.js';

// =========================================================================
// POOLED 3D ACTION SOUND BUBBLES (11 reusable sprites -> 0 per-spawn allocs)
// =========================================================================
const BUBBLE_POOL_SIZE = 11;
const bubblePool = [];
const activeBubbles = [];

function initBubblePool() {
  if (bubblePool.length > 0) return;
  for (let i = 0; i < BUBBLE_POOL_SIZE; i++) {
    const mat = new THREE.SpriteMaterial({
      map: null,
      transparent: true,
      depthTest: false,
    });
    mat.userData.shared = true;
    const sprite = new THREE.Sprite(mat);
    sprite.visible = false;
    sprite.renderOrder = 20;
    scene.add(sprite);
    bubblePool.push({
      sprite,
      active: false,
      age: 0,
      life: 0.92,
      baseScaleX: 7.4,
      baseScaleY: 3.7,
      vy: 4.5,
    });
  }
}

const _bubbleSide = new THREE.Vector3();
const _bubbleUp = new THREE.Vector3();
let _bubbleFlip = 1;

export function spawnComicBubble(word, worldPos, style = 'action', scale = 1.0) {
  initBubblePool();
  let slot = bubblePool.find((b) => !b.active);
  if (!slot) {
    slot = activeBubbles.shift();
  }
  const tex = getComicBubbleTexture(word, style);
  slot.sprite.material.map = tex;
  slot.sprite.material.opacity = 1;
  slot.sprite.material.needsUpdate = true;
  slot.sprite.position.set(
    worldPos.x + (Math.random() - 0.5) * 2.2,
    worldPos.y + 3.6 + Math.random() * 1.1,
    worldPos.z + (Math.random() - 0.5) * 1.5
  );

  // Bubbles spawned right in front of a chase camera (i.e. on your own car) used to fill the middle
  // of the screen and hide the road. Shrink them, lift them, and push them to one side of the view.
  let sizeMult = 1;
  // cameraP2 only tracks P2 in split-screen; elsewhere it's parked at a stale spot, so ignore it
  const activeCams = isLocal2P() ? [camera, cameraP2] : [camera];
  const nearCam = activeCams.reduce((best, cam) => {
    const d = cam.position.distanceTo(slot.sprite.position);
    return d < best.d ? { cam, d } : best;
  }, { cam: null, d: Infinity });
  if (nearCam.cam && nearCam.d < 30) {
    const closeness = 1 - nearCam.d / 30;
    sizeMult = THREE.MathUtils.lerp(0.72, 0.42, closeness);
    _bubbleSide.setFromMatrixColumn(nearCam.cam.matrixWorld, 0);
    _bubbleUp.setFromMatrixColumn(nearCam.cam.matrixWorld, 1);
    _bubbleFlip = -_bubbleFlip;
    slot.sprite.position
      .addScaledVector(_bubbleSide, _bubbleFlip * (3.2 + closeness * 2.5))
      .addScaledVector(_bubbleUp, 1.6 + closeness * 1.8);
  }

  slot.sprite.visible = true;
  slot.active = true;
  slot.age = 0;
  slot.life = sizeMult < 1 ? 0.8 : 0.92;
  slot.baseScaleX = 7.4 * scale * sizeMult;
  slot.baseScaleY = 3.7 * scale * sizeMult;
  slot.vy = 4.5;
  activeBubbles.push(slot);
}

// =========================================================================
// POOLED THREE.POINTS KIRBY KRACKLE PARTICLES (4 draw calls total, 0 churn!)
// =========================================================================
const MAX_PER_BUCKET = 64;

function createParticleBucket(tex) {
  const positions = new Float32Array(MAX_PER_BUCKET * 3);
  const sizes = new Float32Array(MAX_PER_BUCKET);
  const alphas = new Float32Array(MAX_PER_BUCKET);

  const geo = new THREE.BufferGeometry();
  geo.userData.shared = true;
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: tex },
      uScale: { value: 360.0 },
      uMaxPt: { value: 128.0 },
    },
    vertexShader: `
      attribute float aSize;
      attribute float aAlpha;
      varying float vAlpha;
      uniform float uScale;
      uniform float uMaxPt;
      void main() {
        vAlpha = aAlpha;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = (aAlpha > 0.001 && mvPos.z < -0.5) ? clamp(aSize * (uScale / -mvPos.z), 2.0, uMaxPt) : 0.0;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      varying float vAlpha;
      void main() {
        if (vAlpha <= 0.001) discard;
        vec4 c = texture2D(uMap, gl_PointCoord);
        if (c.a * vAlpha < 0.02) discard;
        gl_FragColor = vec4(c.rgb, c.a * vAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
  });
  mat.userData.shared = true;

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 12;
  scene.add(points);

  const slots = Array.from({ length: MAX_PER_BUCKET }, () => ({
    active: false,
    vx: 0, vy: 0, vz: 0,
    age: 0,
    life: 0.42,
    startSize: 1.4,
  }));

  return { points, geo, mat, positions, sizes, alphas, slots, cursor: 0, activeCount: 0 };
}

let particleBuckets = null;
function getParticleBuckets() {
  if (!particleBuckets) {
    particleBuckets = {
      krackle: createParticleBucket(kirbyTexCyan),
      yellow: createParticleBucket(kirbyTexYellow),
      crimson: createParticleBucket(kirbyTexCrimson),
      smoke: createParticleBucket(smokeTex),
    };
  }
  return particleBuckets;
}

export function spawnKirbyParticle(pos, vel, kind = 'krackle') {
  const buckets = getParticleBuckets();
  const bucket = buckets[kind] || buckets.krackle;
  const idx = bucket.cursor;
  bucket.cursor = (bucket.cursor + 1) % MAX_PER_BUCKET;

  const slot = bucket.slots[idx];
  if (!slot.active) bucket.activeCount++;
  slot.active = true;
  slot.vx = vel.x;
  slot.vy = vel.y;
  slot.vz = vel.z;
  slot.age = 0;
  slot.life = kind === 'smoke' ? 0.36 : 0.42;
  slot.startSize = kind === 'smoke' ? (0.9 + Math.random() * 0.7) : (1.1 + Math.random() * 1.1);

  const p3 = idx * 3;
  bucket.positions[p3] = pos.x;
  bucket.positions[p3 + 1] = pos.y;
  bucket.positions[p3 + 2] = pos.z;
  bucket.sizes[idx] = slot.startSize;
  bucket.alphas[idx] = 1;
}

export function updateFX(dt) {
  updateSkidMarks(dt);
  // Update pooled 3D Action Sound Bubbles
  for (let i = activeBubbles.length - 1; i >= 0; i--) {
    const b = activeBubbles[i];
    b.age += dt;
    const t = b.age / b.life;
    if (t >= 1) {
      b.active = false;
      b.sprite.visible = false;
      activeBubbles.splice(i, 1);
      continue;
    }
    let pop;
    if (t < 0.16) pop = THREE.MathUtils.lerp(0.15, 1.18, t / 0.16);
    else if (t < 0.28) pop = THREE.MathUtils.lerp(1.18, 1.0, (t - 0.16) / 0.12);
    else if (t > 0.76) pop = THREE.MathUtils.lerp(1.0, 0.05, (t - 0.76) / 0.24);
    else pop = 1.0;

    b.sprite.scale.set(b.baseScaleX * pop, b.baseScaleY * pop, 1);
    b.sprite.position.y += b.vy * dt * (1 - t * 0.65);
    b.sprite.material.opacity = t > 0.78 ? (1 - (t - 0.78) / 0.22) : 1;
  }

  // Update pooled THREE.Points particle buckets (DPR-aware point sizing!)
  if (!particleBuckets) return;
  const dpr = renderer.getPixelRatio ? renderer.getPixelRatio() : 1;
  const scaleFactor = Math.min(state.viewportH, 1080) * 0.55 * dpr;
  const maxPt = 96.0 * dpr;
  for (const key of Object.keys(particleBuckets)) {
    const b = particleBuckets[key];
    if (b.activeCount <= 0) continue;
    b.mat.uniforms.uScale.value = scaleFactor;
    b.mat.uniforms.uMaxPt.value = maxPt;
    for (let i = 0; i < MAX_PER_BUCKET; i++) {
      const s = b.slots[i];
      if (!s.active) continue;
      s.age += dt;
      const t = s.age / s.life;
      if (t >= 1) {
        s.active = false;
        b.alphas[i] = 0;
        b.sizes[i] = 0;
        b.activeCount--;
        continue;
      }
      const p3 = i * 3;
      b.positions[p3] += s.vx * dt;
      b.positions[p3 + 1] += s.vy * dt;
      b.positions[p3 + 2] += s.vz * dt;
      b.sizes[i] = s.startSize * (1 - t * 0.55);
      b.alphas[i] = 1 - t;
    }
    b.geo.attributes.position.needsUpdate = true;
    b.geo.attributes.aSize.needsUpdate = true;
    b.geo.attributes.aAlpha.needsUpdate = true;
  }
}

export function clearTransientRaceFX() {
  clearSkidMarks();
  for (let i = state.activeTraps.length - 1; i >= 0; i--) {
    const tr = state.activeTraps[i];
    scene.remove(tr.mesh);
    disposeObject3D(tr.mesh);
  }
  state.activeTraps.length = 0;

  for (let i = state.activePowerFX.length - 1; i >= 0; i--) {
    const fx = state.activePowerFX[i];
    if (fx.mesh) { scene.remove(fx.mesh); disposeObject3D(fx.mesh); }
    if (fx.extraMesh) { scene.remove(fx.extraMesh); disposeObject3D(fx.extraMesh); }
  }
  state.activePowerFX.length = 0;

  for (let i = activeBubbles.length - 1; i >= 0; i--) {
    activeBubbles[i].active = false;
    activeBubbles[i].sprite.visible = false;
  }
  activeBubbles.length = 0;

  if (particleBuckets) {
    for (const key of Object.keys(particleBuckets)) {
      const b = particleBuckets[key];
      for (let i = 0; i < MAX_PER_BUCKET; i++) {
        b.slots[i].active = false;
        b.alphas[i] = 0;
        b.sizes[i] = 0;
      }
      b.activeCount = 0;
      b.geo.attributes.aSize.needsUpdate = true;
      b.geo.attributes.aAlpha.needsUpdate = true;
    }
  }
}

// =========================================================================
// HEROIC ACTION SPEED LINES (2D OVERLAY CANVAS — DPR-scaled, precomputed trig, dirty-cleared)
// =========================================================================
const speedCanvas = document.getElementById('speedlines-canvas');
const speedCtx = speedCanvas.getContext('2d');
let speedCanvasDirty = false;

const speedLines = Array.from({ length: 44 }, (_, i) => {
  const angle = (i / 44) * Math.PI * 2 + (Math.random() - 0.5) * 0.08;
  return {
    cos: Math.cos(angle),
    sin: Math.sin(angle),
    len: 0.14 + Math.random() * 0.22,
    width: 2 + Math.random() * 4.2,
    color: i % 3 === 0 ? '#ffea00' : (i % 7 === 0 ? '#00e5ff' : '#fff4d6'),
    phase: Math.random() * 10,
  };
});

export function resizeSpeedLinesCanvas(w, h) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  speedCanvas.width = Math.max(1, Math.floor(w * dpr));
  speedCanvas.height = Math.max(1, Math.floor(h * dpr));
  speedCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  speedCanvasDirty = false;
}

export function drawSpeedLines(intensity, time, flowChain = 0) {
  const w = state.viewportW;
  const h = state.viewportH;
  const effIntensity = state.prefersReducedMotion
    ? 0
    : Math.max(intensity, flowChain > 0 ? (0.18 + flowChain * 0.16) : 0);

  if (effIntensity <= 0.04) {
    if (speedCanvasDirty) {
      speedCtx.clearRect(0, 0, w, h);
      speedCanvasDirty = false;
    }
    return;
  }

  speedCtx.clearRect(0, 0, w, h);
  speedCanvasDirty = true;

  const cx = w * 0.5;
  const cy = h * 0.5;
  const maxR = Math.hypot(cx, cy) * 1.05;

  speedCtx.save();
  speedCtx.translate(cx, cy);
  speedCtx.globalAlpha = Math.min(0.85, effIntensity * 0.78);
  const widthScale = 1 + flowChain * 0.12;
  const freq = 12 + flowChain * 2.5;

  for (const line of speedLines) {
    const wave = 0.65 + 0.35 * Math.sin(time * freq + line.phase);
    const innerR = maxR * (1 - line.len * effIntensity * wave);
    speedCtx.strokeStyle = flowChain >= 3 ? (line.phase > 5 ? '#ffea00' : '#00e5ff') : line.color;
    speedCtx.lineWidth = line.width * widthScale;
    speedCtx.beginPath();
    speedCtx.moveTo(line.cos * innerR, line.sin * innerR);
    speedCtx.lineTo(line.cos * maxR, line.sin * maxR);
    speedCtx.stroke();
  }

  if (flowChain > 0) {
    const arcCount = 3 + flowChain * 3;
    speedCtx.globalAlpha = Math.min(0.88, 0.25 + flowChain * 0.13);
    speedCtx.lineWidth = 1.6 + flowChain * 0.55;
    for (let a = 0; a < arcCount; a++) {
      const seed = Math.floor(time * 16) + a * 17;
      const baseAng = ((a / arcCount) * Math.PI * 2) + Math.sin(seed * 1.37) * 0.25;
      const rOuter = maxR * 0.98;
      const rInner = maxR * (0.86 - flowChain * 0.032);
      speedCtx.strokeStyle = a % 2 === 0 ? '#ffea00' : '#00e5ff';
      speedCtx.beginPath();
      const steps = 4;
      for (let s = 0; s <= steps; s++) {
        const frac = s / steps;
        const r = rOuter + (rInner - rOuter) * frac;
        const jag = s === 0 || s === steps ? 0 : (Math.sin(seed * 3.1 + s * 7.3) * (0.045 + flowChain * 0.008));
        const px = Math.cos(baseAng + jag) * r;
        const py = Math.sin(baseAng + jag) * r;
        if (s === 0) speedCtx.moveTo(px, py);
        else speedCtx.lineTo(px, py);
      }
      speedCtx.stroke();
    }
  }
  speedCtx.restore();
}
