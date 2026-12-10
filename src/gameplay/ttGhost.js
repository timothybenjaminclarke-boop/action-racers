// Time-trial ghost: records your run, saves it when it sets a new track record, and replays the
// record holder as a see-through car in the next time trial on that course, with a live gap.
import * as THREE from 'three';
import { state, isTimeTrial, getLocalPrimaryRacer } from '../state/gameState.js';
import { scene, disposeObject3D, INK_OUTLINE_MAT } from '../rendering/scene.js';
import { createVehicleMesh } from '../vehicles/vehicleBuilder.js';
import { CAR_SCHEMES } from '../data/vehicles.js';
import {
  createRecording,
  addSample,
  sampleCount,
  poseAt,
  gapSeconds,
  toStored,
  fromStored,
  ghostStorageKey,
} from '../utils/ghostMath.js';

let recording = null;
let ghost = null; // { rec, root, mats }

function loadGhost(courseId) {
  try {
    const raw = localStorage.getItem(ghostStorageKey(courseId));
    return raw ? fromStored(raw, courseId) : null;
  } catch {
    return null;
  }
}

function makeGhostCar(carId) {
  const scheme = CAR_SCHEMES.find((c) => c.id === carId) || CAR_SCHEMES[0];
  const visual = createVehicleMesh(scheme);
  const root = visual.root;
  if (root.parent) root.parent.remove(root);
  const mats = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    // Hide ink outlines and status props; make the body a glowing see-through silhouette
    if (o.material === INK_OUTLINE_MAT || o === visual.shieldMesh || o === visual.iceBlockMesh || o === visual.dizzyRing) {
      o.visible = false;
      return;
    }
    const m = o.material.clone();
    m.transparent = true;
    m.opacity = 0.38;
    m.depthWrite = false;
    if (m.emissive) {
      m.emissive = new THREE.Color(0x66e6ff);
      m.emissiveIntensity = 0.5;
    }
    o.material = m;
    o.renderOrder = 2;
    mats.push(m);
  });
  visual.gliderWings && (visual.gliderWings.visible = false);
  for (const f of visual.flameCones || []) f.visible = false;
  scene.add(root);
  return { root, mats };
}

export function clearTTGhost() {
  if (ghost) {
    scene.remove(ghost.root);
    disposeObject3D(ghost.root);
  }
  ghost = null;
  recording = null;
}

/** Call when a race is (re)started. Sets up recording + the record ghost in time trials. */
export function startTTGhost() {
  clearTTGhost();
  if (!isTimeTrial() || !state.currentCourse) return;
  const primary = getLocalPrimaryRacer();
  recording = createRecording(state.currentCourse.id, primary?.schemeId || 'comet');
  const rec = loadGhost(state.currentCourse.id);
  if (rec) {
    ghost = { rec, ...makeGhostCar(rec.carId) };
    ghost.root.visible = false;
  }
}

/** Per frame while a time trial is running. */
export function updateTTGhost() {
  if (!isTimeTrial()) return;
  const primary = getLocalPrimaryRacer();
  const t = state.raceElapsed || 0;
  if (recording && primary && state.gameState === 'racing' && !primary.finished) {
    addSample(recording, t, primary.visual.root.position, primary.visual.root.quaternion, primary.totalProgress || 0);
  }
  if (ghost) {
    const pose = poseAt(ghost.rec, t);
    if (!pose) return;
    ghost.root.visible = state.gameState === 'racing' || state.gameState === 'countdown' || state.gameState === 'finished';
    ghost.root.position.set(pose.x, pose.y, pose.z);
    ghost.root.quaternion.set(pose.qx, pose.qy, pose.qz, pose.qw);
    // Fade out once the ghost has crossed the line; shimmer slightly so it reads as a ghost
    const fade = pose.done ? Math.max(0, 1 - (t - ghost.rec.t[ghost.rec.t.length - 1]) / 1.5) : 1;
    const shimmer = 0.32 + Math.sin(t * 6) * 0.05;
    for (const m of ghost.mats) m.opacity = shimmer * fade;
    // Close to the camera it would block the view: thin it out when it overlaps your car
    if (primary) {
      const d = primary.visual.root.position.distanceTo(ghost.root.position);
      if (d < 6) for (const m of ghost.mats) m.opacity *= Math.max(0.25, d / 6);
    }
  }
}

/** Seconds behind (+) or ahead (-) of the record ghost right now, or null. */
export function getTTGhostGap() {
  if (!ghost || !isTimeTrial()) return null;
  const primary = getLocalPrimaryRacer();
  if (!primary) return null;
  return gapSeconds(ghost.rec, state.raceElapsed || 0, primary.totalProgress || 0);
}

export function hasTTGhost() {
  return Boolean(ghost);
}

/** At the finish: keep the run as the new ghost if it set the track record. */
export function saveTTGhostIfRecord(isNewRecord, totalTime) {
  const primary = getLocalPrimaryRacer();
  if (!recording || !primary) return false;
  addSample(recording, totalTime, primary.visual.root.position, primary.visual.root.quaternion, primary.totalProgress || 0, true);
  if (!isNewRecord || sampleCount(recording) < 2) return false;
  try {
    localStorage.setItem(ghostStorageKey(recording.courseId), toStored(recording, totalTime));
    return true;
  } catch {
    return false; // storage full / blocked: the run still counts, just no ghost
  }
}
