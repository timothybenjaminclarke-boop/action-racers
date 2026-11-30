import * as THREE from 'three';
import { state, isLocal2P, getLocalPrimaryRacer } from '../state/gameState.js';
import { dom } from '../ui/dom.js';
import { camera, cameraP2 } from '../rendering/scene.js';
import {
  worldUp,
  sampleDirectedTrack,
  sampleShortcutFrame,
  sampleJumpDeckFrame,
} from '../track/trackEngine.js';

// Module-level scratch vectors avoid ~20 Vector3 allocations/frame in updateChaseCameraFor
const _idealPos = new THREE.Vector3();
const _idealLook = new THREE.Vector3();
const _targetUp = new THREE.Vector3();
const _shakeVec = new THREE.Vector3();
const _camDir = new THREE.Vector3();
const _camSide = new THREE.Vector3();
const _upFlat = new THREE.Vector3();

let _warpFlashTimer = null;

export function triggerWarpFlash(
  primaryRgba = 'rgba(0, 229, 255, 0.78)',
  outerRgba = 'rgba(255, 0, 168, 0.92)'
) {
  if (!dom.warpFlashEl || state.prefersReducedMotion) return;
  dom.warpFlashEl.style.background = `radial-gradient(circle, ${primaryRgba} 0%, ${outerRgba} 55%, rgba(255, 234, 0, 0.4) 100%)`;
  dom.warpFlashEl.style.opacity = '0.92';
  if (_warpFlashTimer) clearTimeout(_warpFlashTimer);
  _warpFlashTimer = setTimeout(() => {
    dom.warpFlashEl.style.opacity = '0';
    _warpFlashTimer = null;
  }, 160);
}

export function updateCameraAspects() {
  const w = state.viewportW;
  const h = Math.max(1, state.viewportH);
  if (isLocal2P() && state.gameState !== 'menu') {
    const halfW = Math.floor(w * 0.5);
    camera.aspect = halfW / h;
    cameraP2.aspect = (w - halfW) / h;
    camera.updateProjectionMatrix();
    cameraP2.updateProjectionMatrix();
  } else {
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
}

export function snapCameraForRacer(r, posVec, lookVec, upVec, camObj) {
  if (!r) return;
  const f = sampleDirectedTrack(r.u, r.dir);
  const camDist = 14.5;
  const camH = 6.0;
  posVec.copy(r.worldPos).addScaledVector(f.tan, -camDist).addScaledVector(f.up, camH);
  lookVec.copy(r.worldPos).addScaledVector(f.tan, 18).addScaledVector(f.up, 2.0);
  upVec.copy(f.up);
  camObj.position.copy(posVec);
  camObj.up.copy(upVec);
  camObj.lookAt(lookVec);
}

export function snapCameraToPlayer() {
  const primary = getLocalPrimaryRacer();
  snapCameraForRacer(primary, state.camPosCurrent, state.camLookCurrent, state.camUpCurrent, camera);
  if (isLocal2P() && state.racers[1]) {
    snapCameraForRacer(state.racers[1], state.camP2State.pos, state.camP2State.look, state.camP2State.up, cameraP2);
  }
}

export function snapCameraToP2() {
  if (state.racers[1]) {
    snapCameraForRacer(state.racers[1], state.camP2State.pos, state.camP2State.look, state.camP2State.up, cameraP2);
  }
}

/**
 * Parameterized by racer `r` so P2 entering a shortcut snaps ONLY P2's camera
 * (never hijacking P1's camera in Local 2P or snapping Online Guest onto Host).
 */
export function snapCameraToShortcut(r) {
  if (!r) return;
  const isP2Local = isLocal2P() && r === state.racers[1];
  const isPrimary = !isP2Local && r === getLocalPrimaryRacer();
  if (!isP2Local && !isPrimary) return;

  const sf = sampleShortcutFrame(r.scU, r.scDir || 1, r.activeShortcutIdx);
  const posVec = isP2Local ? state.camP2State.pos : state.camPosCurrent;
  const lookVec = isP2Local ? state.camP2State.look : state.camLookCurrent;
  const upVec = isP2Local ? state.camP2State.up : state.camUpCurrent;
  const camObj = isP2Local ? cameraP2 : camera;

  posVec.copy(r.worldPos).addScaledVector(sf.tan, -13.5).addScaledVector(sf.up, 5.4);
  lookVec.copy(r.worldPos).addScaledVector(sf.tan, 20).addScaledVector(sf.up, 1.8);
  upVec.copy(sf.up);
  camObj.position.copy(posVec);
  camObj.up.copy(upVec);
  camObj.lookAt(lookVec);
}

function updateFovIfChanged(camObj, targetFov, dt) {
  const nextFov = THREE.MathUtils.lerp(camObj.fov, targetFov, Math.min(1, dt * 6));
  if (Math.abs(nextFov - camObj.fov) > 0.01) {
    camObj.fov = nextFov;
    camObj.updateProjectionMatrix();
  }
}

export function updateChaseCameraFor(r, posVec, lookVec, upVec, camObj, dt, isP2 = false) {
  if (!r) return;
  const curShake = isP2 ? state.cameraShakeP2 : state.cameraShake;
  const nextShake = Math.max(0, curShake - dt * 2.2);
  if (isP2) state.cameraShakeP2 = nextShake;
  else state.cameraShake = nextShake;

  if (r.recoveryState === 'airborne' || r.recoveryState === 'falling' || r.recoveryState === 'rescuing') {
    const f = sampleDirectedTrack(r.u, r.dir);
    _idealPos.copy(r.worldPos).addScaledVector(f.tan, -18).addScaledVector(worldUp, 9.5);
    _idealLook.copy(r.worldPos).addScaledVector(f.tan, 8).addScaledVector(worldUp, 1.2);
    posVec.lerp(_idealPos, Math.min(1, dt * 6.5));
    lookVec.lerp(_idealLook, Math.min(1, dt * 9));
    upVec.lerp(worldUp, Math.min(1, dt * 5)).normalize();
    camObj.position.copy(posVec);
    camObj.up.copy(upVec);
    camObj.lookAt(lookVec);
    updateFovIfChanged(camObj, 70, dt);
    return;
  }

  const boosting = r.isBoosting || r.padBoostTimer > 0 || r.miniTurboTimer > 0 || r.superOverdriveTimer > 0;
  let f;
  if (r.activeJumpDeckIdx >= 0 && state.courseFeatures.jumpDecks[r.activeJumpDeckIdx]) {
    f = sampleJumpDeckFrame(r.activeJumpDeckIdx, r.jdU);
  } else if (r.onShortcut && state.shortcutTracks.length) {
    f = sampleShortcutFrame(r.scU, r.scDir || 1, r.activeShortcutIdx);
  } else {
    f = sampleDirectedTrack(r.u, r.dir);
  }

  // Twist camera smoothly around 360° vertical loops & wormhole corkscrews
  const isLoopOrTwist = Math.abs(f.up.y) < 0.86 || (state.currentCourse && state.currentCourse.corkscrewTwistZones);
  _targetUp.copy(isLoopOrTwist ? f.up : worldUp);
  if (!isLoopOrTwist) _targetUp.lerp(f.up, 0.35).normalize();

  const camDist = boosting ? 12.6 : 14.2;
  const camHeight = boosting ? 5.2 : 5.8;

  _camDir.copy(f.tan);
  _camSide.copy(f.right);
  const lateralBias = r.steerAngle * 2.2 + r.driftSlip * 4.5;

  _idealPos.copy(r.worldPos)
    .addScaledVector(_camDir, -camDist)
    .addScaledVector(_targetUp, camHeight)
    .addScaledVector(_camSide, lateralBias * 0.45);

  _idealLook.copy(r.worldPos)
    .addScaledVector(_camDir, 20)
    .addScaledVector(_targetUp, 2.0)
    .addScaledVector(_camSide, lateralBias * 0.25);

  const followLerp = Math.min(1, dt * (isLoopOrTwist ? 11.0 : 8.5));
  posVec.lerp(_idealPos, followLerp);
  lookVec.lerp(_idealLook, Math.min(1, dt * 12));
  upVec.lerp(_targetUp, Math.min(1, dt * 7.5)).normalize();

  if (nextShake > 0.01 && !state.prefersReducedMotion) {
    const s = nextShake * 0.85;
    _shakeVec.set((Math.random() - 0.5) * s, (Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
    camObj.position.copy(posVec).add(_shakeVec);
  } else {
    camObj.position.copy(posVec);
  }
  camObj.up.copy(upVec);
  camObj.lookAt(lookVec);

  const speedFrac = Math.min(1.5, Math.max(0, r.speed / 105));
  const targetFov = 64 + speedFrac * 10 + (boosting ? 6 : 0) + (r.superOverdriveTimer > 0 ? 5 : 0);
  updateFovIfChanged(camObj, targetFov, dt);
}

export function updateCamera(dt, elapsed) {
  const primary = getLocalPrimaryRacer();
  if (state.gameState === 'menu') {
    const showcaseRacer = (isLocal2P() && state.garageActiveSlot === 1 && state.racers[1])
      ? state.racers[1]
      : primary;
    if (!showcaseRacer) return;

    if (state.menuStep === 'car') {
      // Close-up heroic 3D Garage turntable camera
      const orbitAng = state.prefersReducedMotion ? 0.55 : elapsed * 0.42;
      const rDist = 11.2;
      _idealPos.set(
        showcaseRacer.worldPos.x + Math.sin(orbitAng) * rDist,
        showcaseRacer.worldPos.y + 4.4,
        showcaseRacer.worldPos.z + Math.cos(orbitAng) * rDist
      );
      _idealLook.set(showcaseRacer.worldPos.x, showcaseRacer.worldPos.y + 1.4, showcaseRacer.worldPos.z);
      state.camPosCurrent.lerp(_idealPos, Math.min(1, dt * 6));
      state.camLookCurrent.lerp(_idealLook, Math.min(1, dt * 8));
      state.camUpCurrent.lerp(worldUp, Math.min(1, dt * 6)).normalize();
      camera.position.copy(state.camPosCurrent);
      camera.up.copy(state.camUpCurrent);
      camera.lookAt(state.camLookCurrent);
      updateFovIfChanged(camera, 52, dt);
      return;
    }

    // Sweeping comic title/map orbital camera around the starting grid
    const f = sampleDirectedTrack(0.0, 1);
    const ang = state.prefersReducedMotion ? 0.45 : elapsed * 0.24;
    const rad = 26;
    _upFlat.copy(f.pos).addScaledVector(f.tan, 4);
    _idealPos.set(
      _upFlat.x + Math.sin(ang) * rad,
      _upFlat.y + 11.5 + Math.sin(ang * 0.7) * 2.5,
      _upFlat.z + Math.cos(ang) * rad
    );
    state.camPosCurrent.lerp(_idealPos, Math.min(1, dt * 4));
    state.camLookCurrent.lerp(_upFlat, Math.min(1, dt * 5));
    state.camUpCurrent.lerp(worldUp, Math.min(1, dt * 5)).normalize();
    camera.position.copy(state.camPosCurrent);
    camera.up.copy(state.camUpCurrent);
    camera.lookAt(state.camLookCurrent);
    updateFovIfChanged(camera, 62, dt);
    return;
  }

  updateChaseCameraFor(primary, state.camPosCurrent, state.camLookCurrent, state.camUpCurrent, camera, dt, false);
  if (isLocal2P() && state.racers[1]) {
    updateChaseCameraFor(
      state.racers[1],
      state.camP2State.pos,
      state.camP2State.look,
      state.camP2State.up,
      cameraP2,
      dt,
      true
    );
  }
}
