import * as THREE from 'three';
import { state, isLocal2P, getLocalPrimaryRacer } from '../state/gameState.js';
import { dom } from '../ui/dom.js';
import { camera, cameraP2 } from '../rendering/scene.js';
import {
  worldUp,
  sampleTrack,
  sampleDirectedTrack,
  sampleShortcutFrame,
  sampleJumpDeckFrame,
} from '../track/trackEngine.js';

// Module-level scratch vectors avoid per-frame allocations in updateChaseCameraFor
const _idealPos = new THREE.Vector3();
const _idealLook = new THREE.Vector3();
const _targetUp = new THREE.Vector3();
const _shakeVec = new THREE.Vector3();
const _camDir = new THREE.Vector3();
const _camSide = new THREE.Vector3();
const _rotAxis = new THREE.Vector3();
const _hFwd = new THREE.Vector3();
const _camOffset = new THREE.Vector3();

let _warpFlashTimer = null;

function slerpUpVector(upVec, targetUp, fallbackAxis, rate) {
  const cosA = THREE.MathUtils.clamp(upVec.dot(targetUp), -1, 1);
  const ang = Math.acos(cosA);
  if (ang > 1e-4) {
    _rotAxis.crossVectors(upVec, targetUp);
    if (_rotAxis.lengthSq() > 1e-8) _rotAxis.normalize();
    else _rotAxis.copy(fallbackAxis);
    upVec.applyAxisAngle(_rotAxis, ang * rate).normalize();
  }
}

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
  const f = sampleDirectedTrack(r.u, r.dir || 1);
  const yaw = r.relYaw || 0;
  _camDir.copy(f.tan).multiplyScalar(Math.cos(yaw)).addScaledVector(f.right, Math.sin(yaw)).normalize();
  posVec.copy(r.worldPos).addScaledVector(_camDir, -12.5).addScaledVector(f.up, 5.2);
  lookVec.copy(r.worldPos).addScaledVector(_camDir, 16).addScaledVector(f.up, 1.5);
  upVec.copy(f.up);
  camObj.up.copy(upVec);
  camObj.position.copy(posVec);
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
  camObj.up.copy(upVec);
  camObj.position.copy(posVec);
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
  const pDir = r.dir || 1;

  // Phantom Zone 180-degree Rift Flip orbital camera turn
  if (r.riftFlipTimer > 0) {
    const f = sampleDirectedTrack(r.u, pDir);
    const ang = r.riftFlipOrbitAngle || 0;
    _camDir.copy(f.tan).multiplyScalar(Math.cos(ang))
      .addScaledVector(f.right, -Math.sin(ang)).normalize();
    posVec.copy(r.worldPos).addScaledVector(_camDir, -13.5).addScaledVector(f.up, 5.8);
    lookVec.copy(r.worldPos).addScaledVector(_camDir, 15).addScaledVector(f.up, 1.7);
    camObj.up.copy(upVec);
    camObj.position.copy(posVec);
    camObj.lookAt(lookVec);
    return;
  }

  // Distinct airborne / falling / rescuing camera behaviors (aligned to road gravity via airUp)
  if (r.recoveryState === 'airborne') {
    const airUp = (r.airUp && r.airUp.lengthSq() > 0.5) ? r.airUp : worldUp;
    _hFwd.copy(r.fallVel).addScaledVector(airUp, -r.fallVel.dot(airUp));
    if (_hFwd.lengthSq() > 0.25) _hFwd.normalize();
    else _hFwd.copy(sampleDirectedTrack(r.u, pDir).tan);
    // Keep car dead-center in frame throughout steep climbs, glides, and sharp mid-air turns!
    _idealPos.copy(r.worldPos).addScaledVector(_hFwd, -14.5).addScaledVector(airUp, 4.6);
    _idealLook.copy(r.worldPos).addScaledVector(_hFwd, 6.5).addScaledVector(airUp, 0.4);
    posVec.lerp(_idealPos, Math.min(1, dt * 14.0));
    // Hard lag radius clamp guarantees the flying car can NEVER outrun the camera off-screen
    _camOffset.subVectors(posVec, _idealPos);
    const lagDist = _camOffset.length();
    if (lagDist > 5.0) {
      posVec.copy(_idealPos).addScaledVector(_camOffset, 5.0 / lagDist);
    }
    lookVec.lerp(_idealLook, Math.min(1, dt * 18.0));
    slerpUpVector(upVec, airUp, _hFwd, Math.min(1, dt * 11.0));
    camObj.up.copy(upVec);
    camObj.position.copy(posVec);
    camObj.lookAt(lookVec);
    updateFovIfChanged(camObj, 70, dt);
    return;
  }
  if (r.recoveryState === 'falling') {
    const airUp = (r.airUp && r.airUp.lengthSq() > 0.5) ? r.airUp : worldUp;
    _hFwd.copy(r.fallVel).addScaledVector(airUp, -r.fallVel.dot(airUp));
    if (_hFwd.lengthSq() > 0.25) _hFwd.normalize();
    else _hFwd.copy(sampleDirectedTrack(r.u, pDir).tan);
    _idealPos.copy(r.worldPos).addScaledVector(_hFwd, -15.0).addScaledVector(airUp, 7.0);
    posVec.lerp(_idealPos, Math.min(1, dt * 6.5));
    lookVec.lerp(r.worldPos, Math.min(1, dt * 12));
    slerpUpVector(upVec, airUp, _hFwd, Math.min(1, dt * 8.5));
    camObj.up.copy(upVec);
    camObj.position.copy(posVec);
    camObj.lookAt(lookVec);
    return;
  }
  if (r.recoveryState === 'rescuing') {
    const tf = sampleDirectedTrack(r.rescueTargetU, pDir);
    _idealPos.copy(r.worldPos).addScaledVector(tf.tan, -16).addScaledVector(tf.up, 7.5);
    posVec.lerp(_idealPos, Math.min(1, dt * 6));
    lookVec.lerp(r.worldPos, Math.min(1, dt * 9));
    slerpUpVector(upVec, tf.up, tf.tan, Math.min(1, dt * 8.5));
    camObj.up.copy(upVec);
    camObj.position.copy(posVec);
    camObj.lookAt(lookVec);
    return;
  }

  // Elevated jump decks & portal shortcuts
  if (r.activeJumpDeckIdx >= 0 && state.courseFeatures.jumpDecks[r.activeJumpDeckIdx]) {
    const jf = sampleJumpDeckFrame(r.activeJumpDeckIdx, r.jdU);
    _camDir.copy(jf.tan).multiplyScalar(Math.cos(r.relYaw || 0))
      .addScaledVector(jf.right, Math.sin(r.relYaw || 0)).normalize();
    _idealPos.copy(r.worldPos).addScaledVector(_camDir, -12.8).addScaledVector(jf.up, 5.2);
    _idealLook.copy(r.worldPos).addScaledVector(_camDir, 18).addScaledVector(jf.up, 1.5);
    posVec.lerp(_idealPos, Math.min(1, dt * 10));
    lookVec.lerp(_idealLook, Math.min(1, dt * 12));
    slerpUpVector(upVec, worldUp, jf.tan, Math.min(1, dt * 8));
    camObj.up.copy(upVec);
    camObj.position.copy(posVec);
    const jdBoost = r.isBoosting || r.padBoostTimer > 0 || r.miniTurboTimer > 0 || r.superOverdriveTimer > 0;
    updateFovIfChanged(camObj, jdBoost ? 79 : 68, dt);
    camObj.lookAt(lookVec);
    return;
  }
  if (r.onShortcut && state.shortcutTracks.length) {
    const sf = sampleShortcutFrame(r.scU, r.scDir || 1, r.activeShortcutIdx || 0);
    _camDir.copy(sf.tan).multiplyScalar(Math.cos(r.relYaw || 0))
      .addScaledVector(sf.right, Math.sin(r.relYaw || 0)).normalize();
    _idealPos.copy(r.worldPos).addScaledVector(_camDir, -12.8).addScaledVector(sf.up, 4.9);
    _idealLook.copy(r.worldPos).addScaledVector(_camDir, 18).addScaledVector(sf.up, 1.5);
    posVec.lerp(_idealPos, Math.min(1, dt * 10));
    lookVec.lerp(_idealLook, Math.min(1, dt * 12));
    slerpUpVector(upVec, worldUp, sf.tan, Math.min(1, dt * 8));
    camObj.up.copy(upVec);
    camObj.position.copy(posVec);
    const scBoost = r.isBoosting || r.padBoostTimer > 0 || r.miniTurboTimer > 0 || r.superOverdriveTimer > 0;
    updateFovIfChanged(camObj, scBoost ? 79 : 69, dt);
    camObj.lookAt(lookVec);
    return;
  }

  // Main track chase camera — ALWAYS offset along road surface normal `f.up` so loops/inversions never put the road between camera and car!
  const f = sampleDirectedTrack(r.u, pDir);
  const boosting = r.isBoosting || r.padBoostTimer > 0 || r.miniTurboTimer > 0 || r.phantomTimer > 0 || r.superOverdriveTimer > 0;
  const isCorkscrew = Boolean(state.currentCourse?.corkscrewTwistZones?.length);
  const isInvertedOrLoop = f.up.y < 0.2 || Boolean(state.currentCourse?.useParallelTransport && f.up.y < 0.85);

  const distBack = boosting ? 14.0 : 12.0;
  const heightUp = boosting ? 4.7 : 5.3;

  let yawNow = isP2 ? state.camP2State.headingYaw : state.camHeadingYaw;
  yawNow = THREE.MathUtils.lerp(yawNow, r.relYaw || 0, Math.min(1, dt * 6.5));
  if (isP2) state.camP2State.headingYaw = yawNow;
  else state.camHeadingYaw = yawNow;

  _camDir.copy(f.tan).multiplyScalar(Math.cos(yawNow)).addScaledVector(f.right, Math.sin(yawNow)).normalize();
  _camSide.copy(f.right).multiplyScalar(Math.cos(yawNow)).addScaledVector(f.tan, -Math.sin(yawNow)).normalize();

  _idealPos.copy(r.worldPos)
    .addScaledVector(_camDir, -distBack)
    .addScaledVector(f.up, heightUp)
    .addScaledVector(_camSide, -(r.driftSlip || 0) * 2.8);

  _idealLook.copy(r.worldPos)
    .addScaledVector(_camDir, 17)
    .addScaledVector(f.up, 1.7);

  const posFollow = (isCorkscrew || isInvertedOrLoop) ? 14.0 : 10.5;
  posVec.lerp(_idealPos, Math.min(1, dt * posFollow));

  // Hard lag clamp so high-speed surges / gravity flips never let the car drift off-screen
  _camOffset.subVectors(posVec, _idealPos);
  const chaseLag = _camOffset.length();
  if (chaseLag > 7.0) {
    posVec.copy(_idealPos).addScaledVector(_camOffset, 7.0 / chaseLag);
  }

  // Hard road-surface clearance clamp: camera ALWAYS stays strictly on the driving side (+f.up) of the road!
  const aboveAtCar = _camOffset.subVectors(posVec, r.worldPos).dot(f.up);
  if (aboveAtCar < 2.8) {
    posVec.addScaledVector(f.up, 2.8 - aboveAtCar);
  }
  const isSeg = Boolean(state.currentCourse?.segments && state.currentCourse.segments.length > 1);
  const backDu = (distBack / Math.max(200, state.TRACK_LENGTH)) * pDir;
  const backU = ((r.u - backDu) % 1 + 1) % 1;
  const sameSeg = !isSeg || (
    Math.floor((((r.u % 1) + 1) % 1) * state.currentCourse.segments.length) ===
    Math.floor(backU * state.currentCourse.segments.length)
  );
  if (sameSeg) {
    const fBack = sampleDirectedTrack(backU, pDir);
    if (fBack.up.dot(f.up) > 0.35) {
      const aboveBack = _camOffset.subVectors(posVec, fBack.pos).dot(fBack.up) - (r.deckElev || 0);
      if (aboveBack < 2.4) {
        posVec.addScaledVector(fBack.up, 2.4 - aboveBack);
      }
    }
  }

  lookVec.lerp(_idealLook, Math.min(1, dt * 13));

  // Rotate camera up via axis-angle slerp (never linear lerp through zero!) so 360° loops & corkscrews stay upright relative to road
  _targetUp.copy((isCorkscrew || isInvertedOrLoop) ? f.up : worldUp);
  slerpUpVector(upVec, _targetUp, f.tan, Math.min(1, dt * (isCorkscrew || isInvertedOrLoop ? 13.5 : 9.5)));

  camObj.up.copy(upVec);
  camObj.position.copy(posVec);

  let shakeVal = isP2 ? state.cameraShakeP2 : state.cameraShake;
  if (shakeVal > 0.005) {
    const shakeAmp = shakeVal * (state.prefersReducedMotion ? 0.18 : 1.0);
    _shakeVec.set(
      (Math.random() - 0.5) * 1.4 * shakeAmp,
      (Math.random() - 0.5) * 1.2 * shakeAmp,
      (Math.random() - 0.5) * 1.4 * shakeAmp
    );
    camObj.position.add(_shakeVec);
    shakeVal = Math.max(0, shakeVal - dt * 2.6);
    if (isP2) state.cameraShakeP2 = shakeVal;
    else state.cameraShake = shakeVal;
  }

  const targetFov = boosting ? 80 : (64 + Math.max(0, r.speed / 56) * 7);
  updateFovIfChanged(camObj, targetFov, dt);
  camObj.lookAt(lookVec);
}

export function updateCamera(dt, elapsed) {
  const primary = getLocalPrimaryRacer();
  if (state.gameState === 'menu') {
    slerpUpVector(state.camUpCurrent, worldUp, _camDir.set(0, 0, 1), Math.min(1, dt * 8));
    camera.up.copy(state.camUpCurrent);

    if (state.menuStep === 'car') {
      // Heroic 3D Garage showroom turntable framed ABOVE the bottom-docked garage cards!
      const mySlotRacer = (state.mpMode === 'online2p' && state.online.role === 'guest')
        ? state.racers[Math.max(1, state.online.seat || 1)]
        : state.racers[1];
      const showcaseRacer = (state.garageActiveSlot === 1 && mySlotRacer) ? mySlotRacer : primary;
      if (!showcaseRacer) return;
      // Gentle sway across the car's front three-quarter view instead of a full 360 orbit: the camera
      // stays over the road (never inside roadside scenery that hid the car on some tracks), sits
      // further back, and aims below the car so it is framed in the open area ABOVE the garage panel.
      const swaySpeed = state.prefersReducedMotion ? 0 : 0.32;
      const angle = 0.55 * Math.sin(elapsed * swaySpeed) + 0.35;
      const sc = showcaseRacer.stats?.scale || 1.0;
      const orbitR = 10.5 * Math.max(1.0, sc * 1.06);
      const f = sampleTrack(showcaseRacer.u);
      _camOffset.set(0, 0, 0)
        .addScaledVector(f.tan, Math.cos(angle) * orbitR)
        .addScaledVector(f.right, Math.sin(angle) * orbitR)
        .addScaledVector(f.up, 3.4 * Math.max(1.0, sc));
      _idealPos.copy(showcaseRacer.worldPos).add(_camOffset);
      _idealLook.copy(showcaseRacer.worldPos).addScaledVector(f.up, -1.25 * Math.max(1.0, sc));
      state.camPosCurrent.lerp(_idealPos, Math.min(1, dt * 7));
      state.camLookCurrent.lerp(_idealLook, Math.min(1, dt * 8));
      camera.position.copy(state.camPosCurrent);
      camera.lookAt(state.camLookCurrent);
      updateFovIfChanged(camera, 48, dt);
      return;
    }

    // Sweeping comic title/map orbital camera along the track
    const angle = state.prefersReducedMotion ? 0.45 : elapsed * 0.14;
    const focus = sampleTrack((elapsed * 0.025) % 1);
    _idealPos.set(
      focus.pos.x + Math.cos(angle) * 44,
      focus.pos.y + 22 + Math.sin(elapsed * 0.4) * 4,
      focus.pos.z + Math.sin(angle) * 44
    );
    _idealLook.set(focus.pos.x, focus.pos.y + 4, focus.pos.z);
    state.camPosCurrent.lerp(_idealPos, Math.min(1, dt * 4));
    state.camLookCurrent.lerp(_idealLook, Math.min(1, dt * 5));
    camera.position.copy(state.camPosCurrent);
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
