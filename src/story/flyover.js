// Pre-race track flyover (Mario Kart style): three quick camera shots of the course with a comic
// title card, played before every race and skippable with any key, click or gamepad button.
// Shots are built from the track spline, so every course gets one with no hand animation;
// courses can name their own signature shots with `course.flyoverShots`.
import * as THREE from 'three';
import { state } from '../state/gameState.js';
import { camera, cameraP2, renderer, scene } from '../rendering/scene.js';
import { sampleTrack } from '../track/trackEngine.js';
import { flyoverShotPlan, easeInOut } from '../utils/flyoverMath.js';

const _pos = new THREE.Vector3();
const _look = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const WORLD_UP = new THREE.Vector3(0, 1, 0);

let fly = null;

// Interpolated (not nearest-sample) frames: the camera glides instead of stepping 4 m at a time
function frameAt(u) {
  return sampleTrack((((u % 1) + 1) % 1));
}

const _smPos = new THREE.Vector3();
const _smLook = new THREE.Vector3();
const _smUp = new THREE.Vector3(0, 1, 0);

/** Where the camera is and what it looks at for one shot at progress t (0..1). */
function shotPose(shot, t, outPos, outLook) {
  const L = Math.max(400, state.TRACK_LENGTH);
  const halfW = (state.TRACK_WIDTH || 28) * 0.5;
  const e = easeInOut(t);
  if (shot.kind === 'crane') {
    // Start low in front of the grid looking back at it, rise up and over to a high wide view
    const f = frameAt(shot.u);
    _a.copy(f.pos).addScaledVector(f.tan, 38).addScaledVector(WORLD_UP, 5);
    _b.copy(f.pos).addScaledVector(f.tan, 6).addScaledVector(f.right, halfW + 22).addScaledVector(WORLD_UP, 30);
    outPos.lerpVectors(_a, _b, e);
    outLook.copy(f.pos).addScaledVector(f.tan, -14 * e);
    return WORLD_UP;
  }
  if (shot.kind === 'side') {
    // Track alongside the road from the outside, a little above it
    const u = shot.u + (shot.span ?? 140 / L) * e;
    const f = frameAt(u);
    const side = shot.side || 1;
    outPos.copy(f.pos).addScaledVector(f.right, side * (halfW + 24)).addScaledVector(WORLD_UP, 13);
    outLook.copy(frameAt(u + 30 / L).pos).addScaledVector(WORLD_UP, 2);
    return WORLD_UP;
  }
  if (shot.kind === 'orbit' && shot.center) {
    // Circle a landmark (e.g. the black hole), looking at it
    const ang = (shot.startAng || 0) + e * (shot.sweep || 1.1);
    const r = shot.radius || 170;
    outPos.set(shot.center.x + Math.cos(ang) * r, shot.center.y + (shot.height || 60), shot.center.z + Math.sin(ang) * r);
    outLook.set(shot.center.x, shot.center.y, shot.center.z);
    return WORLD_UP;
  }
  // 'chase' (default): ride the track like a drone, low over the road, looking ahead
  const u = shot.u + (shot.span ?? 180 / L) * e;
  const f = frameAt(u);
  outPos.copy(f.pos).addScaledVector(f.up, 8).addScaledVector(f.tan, -6);
  const ahead = frameAt(u + 45 / L);
  outLook.copy(ahead.pos).addScaledVector(ahead.up, 2);
  return f.up;
}

function setCamera(cam, pos, look, up) {
  cam.position.copy(pos);
  cam.up.copy(up);
  cam.lookAt(look);
  cam.updateMatrixWorld();
}

function cardEl() {
  return document.getElementById('flyover-card');
}

function fillCard(course, gpLine) {
  const el = cardEl();
  if (!el) return;
  el.querySelector('.fly-issue').textContent = course.issueLabel || '';
  el.querySelector('.fly-title').textContent = course.coverTitle || course.shortName || '';
  el.querySelector('.fly-mech').textContent = [course.mechanicLabel, course.mechanicHint].filter(Boolean).join('  ·  ');
  el.querySelector('.fly-gp').textContent = gpLine || '';
  el.hidden = false;
  el.classList.remove('leaving');
  el.classList.add('entering');
}

/** Start a flyover for the loaded course. onDone runs once, after the last shot or a skip. */
export function startFlyover(course, { gpLine = '', onDone } = {}) {
  const shots = flyoverShotPlan(course, state);
  fly = { course, shots, shotIdx: 0, t: 0, onDone, done: false, skipArmed: false, lastPad: true, fresh: true };
  fillCard(course, gpLine);
  // Compile every material for the new course now, so the first shot doesn't hitch
  try { renderer.compile(scene, camera); } catch { /* compile is only a warm-up */ }
  document.body.classList.add('flyover-active');
  // Ignore the key / click that started the race; skipping arms a moment later
  setTimeout(() => { if (fly) fly.skipArmed = true; }, 350);
}

/** Drop any running flyover without starting the countdown (race reset / back to menu). */
export function cancelFlyover() {
  if (!fly) return;
  fly.onDone = null;
  finish();
  const el = cardEl();
  if (el) el.hidden = true;
}

export function isFlyoverActive() {
  return Boolean(fly && !fly.done);
}

export function skipFlyover() {
  if (!fly || fly.done || !fly.skipArmed) return false;
  finish();
  return true;
}

function finish() {
  if (!fly || fly.done) return;
  fly.done = true;
  const el = cardEl();
  if (el) {
    el.classList.remove('entering');
    el.classList.add('leaving');
    setTimeout(() => { if (!fly || fly.done) el.hidden = true; }, 260);
  }
  document.body.classList.remove('flyover-active');
  const cb = fly.onDone;
  fly = null;
  cb?.();
}

function anyPadButtonDown() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const p of pads) {
    if (p && p.buttons && p.buttons.some((b) => b && b.pressed)) return true;
  }
  return false;
}

/** Advance the flyover one frame and drive the camera(s). */
export function updateFlyover(dt, splitScreen = false) {
  if (!fly || fly.done) return;
  // Gamepad skip (edge-triggered so a held button from the menu doesn't skip instantly)
  const padDown = anyPadButtonDown();
  if (padDown && !fly.lastPad && fly.skipArmed) { finish(); return; }
  fly.lastPad = padDown;

  // A long frame (tab switch, first-frame shader work) must not make the shot lurch forward
  const step = Math.min(dt, 1 / 30);
  const shot = fly.shots[fly.shotIdx];
  fly.t += step / shot.dur;
  if (fly.t >= 1) {
    fly.shotIdx++;
    fly.t = 0;
    fly.fresh = true;
    if (fly.shotIdx >= fly.shots.length) { finish(); return; }
    const el = cardEl();
    if (el) { el.classList.remove('cut'); void el.offsetWidth; el.classList.add('cut'); }
  }
  const cur = fly.shots[fly.shotIdx];
  const up = shotPose(cur, Math.min(1, fly.t), _pos, _look);
  // Within a shot, ease the camera toward its pose (removes any residual jitter); cut cleanly between shots
  if (fly.fresh) {
    _smPos.copy(_pos);
    _smLook.copy(_look);
    _smUp.copy(up);
    fly.fresh = false;
  } else {
    const k = 1 - Math.exp(-step * 14);
    _smPos.lerp(_pos, k);
    _smLook.lerp(_look, k);
    _smUp.lerp(up, 1 - Math.exp(-step * 6)).normalize();
  }
  setCamera(camera, _smPos, _smLook, _smUp);
  if (splitScreen) setCamera(cameraP2, _smPos, _smLook, _smUp);
}
