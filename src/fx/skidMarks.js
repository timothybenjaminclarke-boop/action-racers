import * as THREE from 'three';
import { scene } from '../rendering/scene.js';

// Pooled tyre skid marks laid while drifting: one InstancedMesh (1 draw call), ring buffer of quads
// that fade out over their lifetime. Marks are placed just above the deck at each rear wheel.
const MARK_LIFE = 3.2;
const MARK_LEN = 1.15;
const MARK_W = 0.42;
// Travel between mark pairs. Sized with MAX_MARKS so the ring outlasts MARK_LIFE with all 4 racers
// drifting at ~65 units/s: 4 cars * 2 marks * (65 / 1.3) * 3.2s = 1280. If it ever fills faster,
// laySkidMarks skips new marks rather than overwriting ones that haven't started fading.
export const SKID_MARK_SPACING = 1.3;
const MAX_MARKS = 1344;

let mesh = null;
let cursor = 0;
const ages = new Float32Array(MAX_MARKS).fill(Infinity);
const baseMatrices = new Array(MAX_MARKS);
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _off = new THREE.Vector3();
const _up = new THREE.Vector3();
const _zeroScale = new THREE.Matrix4().makeScale(0, 0, 0);
const _fadeScale = new THREE.Matrix4();

function ensureMesh() {
  if (mesh) return;
  const geo = new THREE.PlaneGeometry(MARK_W, MARK_LEN);
  geo.rotateX(-Math.PI / 2);
  geo.userData.shared = true;
  const mat = new THREE.MeshBasicMaterial({
    color: 0x05070f,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  mat.userData.shared = true;
  mesh = new THREE.InstancedMesh(geo, mat, MAX_MARKS);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  for (let i = 0; i < MAX_MARKS; i++) {
    mesh.setMatrixAt(i, _zeroScale);
    baseMatrices[i] = new THREE.Matrix4();
  }
  mesh.instanceMatrix.needsUpdate = true;
  scene.add(mesh);
}

/** Lay one pair of marks under the rear wheels of a racer's visual root. */
export function laySkidMarks(r, intensity = 1) {
  if (!r || !r.visual || !r.visual.root) return;
  ensureMesh();
  const root = r.visual.root;
  root.updateMatrixWorld();
  root.getWorldQuaternion(_q);
  _up.set(0, 1, 0).applyQuaternion(_q);
  // Ring full of still-fresh marks: drop this pair instead of yanking visible marks away
  const nextAge = ages[cursor];
  if (nextAge !== Infinity && nextAge < MARK_LIFE * 0.6) return;
  for (const side of [-1, 1]) {
    _off.set(side * 1.05, 0.06, -1.25);
    _p.copy(_off).applyMatrix4(root.matrixWorld);
    _p.addScaledVector(_up, -(r.hopHeight || 0));
    _s.set(1, 1, 0.75 + intensity * 0.5);
    baseMatrices[cursor].compose(_p, _q, _s);
    mesh.setMatrixAt(cursor, baseMatrices[cursor]);
    ages[cursor] = 0;
    cursor = (cursor + 1) % MAX_MARKS;
  }
  mesh.instanceMatrix.needsUpdate = true;
}

/** Age marks; shrink their width as they fade so the single shared material can stay opaque-ish. */
export function updateSkidMarks(dt) {
  if (!mesh) return;
  let dirty = false;
  for (let i = 0; i < MAX_MARKS; i++) {
    if (ages[i] === Infinity) continue;
    ages[i] += dt;
    if (ages[i] >= MARK_LIFE) {
      ages[i] = Infinity;
      mesh.setMatrixAt(i, _zeroScale);
      dirty = true;
      continue;
    }
    const t = ages[i] / MARK_LIFE;
    if (t > 0.6) {
      // Shrink the mark's width in its local space as it fades out
      const k = 1 - (t - 0.6) / 0.4;
      _m.copy(baseMatrices[i]).multiply(_fadeScale.makeScale(k, 1, 1));
      mesh.setMatrixAt(i, _m);
      dirty = true;
    }
  }
  if (dirty) mesh.instanceMatrix.needsUpdate = true;
}

export function clearSkidMarks() {
  if (!mesh) return;
  for (let i = 0; i < MAX_MARKS; i++) {
    ages[i] = Infinity;
    mesh.setMatrixAt(i, _zeroScale);
  }
  mesh.instanceMatrix.needsUpdate = true;
}
