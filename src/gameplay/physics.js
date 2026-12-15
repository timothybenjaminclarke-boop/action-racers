import * as THREE from 'three';
import { PALETTE, TOTAL_LAPS, SHORTCUT_WIDTH, DRIFT_TIER1_TIME, DRIFT_TIER2_TIME, DRIFT_TIER3_TIME } from '../config/constants.js';
import {
  state,
  allHumansFinished,
  isLocallySimulated,
  isIntroMode,
  isTimeTrial,
  isLocal2P,
  isOnline2P,
  getLocalPrimaryRacer,
  isLocalHumanRacer,
  isAnyHumanRacer,
  addCameraShake,
} from '../state/gameState.js';
import { sound } from '../audio/ComicSoundEngine.js';
import {
  worldUp,
  smoothstep01,
  sampleTrack,
  sampleDirectedTrack,
  sampleShortcutFrame,
  sampleJumpDeckFrame,
  getRoadDeckInfo,
  getHalfPipeProfile,
  getCoursePhysics,
  makeTrackQuaternion,
  isInRoadGap,
} from '../track/trackEngine.js';
import { FREE_JUMP, freeJumpTime, launchUpSpeed, du as lapDu } from '../utils/foundryMath.js';
import { spawnComicBubble, spawnKirbyParticle } from '../fx/fxSystem.js';
import { laySkidMarks, SKID_MARK_SPACING } from '../fx/skidMarks.js';
import { advanceImpactFeel, approach01, easeOutBack, exhaustFlame } from '../utils/impactFeel.js';
import { updateThermals, applyThermalToRacer } from '../track/thermals.js';
import { updateMaelstrom, getMaelstromInfo, applyVortexPull, applyFunnelBands } from '../track/maelstrom.js';
import { updateFoundry, applyFoundryToRacer, getFoundryAiTarget } from '../track/foundry.js';
import { updateDreadnought, applyDreadnoughtToRacer, getDreadnoughtAiTarget } from '../track/dreadnought.js';
import { updateRooftops, applyRooftopsToRacer } from '../track/rooftops.js';
import { gradeEffects, climbBleed, funnelHold } from '../utils/maelstromMath.js';
import { nextCombo, beatBonus } from '../utils/beatMath.js';
import { updateMonorail, applyMonorailToRacer, isNearMonorail } from '../track/monorail.js';
import { applyStormToRacer } from '../track/storm.js';
import { updateBlackHoleVisual } from '../track/blackHole.js';
import {
  updateDrawbridge,
  applyDrawbridgeToRacer,
  drawbridgeBlocksLeftDeck,
  takeDrawbridgeWarning,
  isLocalPlayerApproachingBridge,
} from '../track/drawbridge.js';
import {
  computePortalWarpProgressBonus,
  isForwardSegmentBoundaryCrossing,
  shouldPumpHalfPipe,
  applyDtFriction,
  isInsideVoidPit,
  didCrossFinishLine,
  carMass,
  separationShares,
  sideImpulse,
  rearEndTransfer,
  contactTier,
  inTetheredFlight,
} from '../utils/physicsMath.js';
import {
  setCaption,
  showCallout,
  showItemToast,
  updateDirectionHUD,
  announceSR,
  ordinal,
  formatTime,
} from '../ui/hud.js';
import {
  snapCameraToPlayer,
  snapCameraToP2,
  snapCameraToShortcut,
  triggerWarpFlash,
} from './camera.js';
import { spinOutRacer, activatePowerup } from './powerups.js';
import { sendOnlineMsg } from '../net/onlineMultiplayer.js';

let _showFinishScreen = null;
let _getActiveDifficultyScale = () => 1.0;
export function bindPhysicsHooks({ showFinishScreen, getActiveDifficultyScale }) {
  _showFinishScreen = showFinishScreen;
  _getActiveDifficultyScale = getActiveDifficultyScale;
}

export function startRacerRiftFlip(r, newDir) {
  if (r.dir === newDir || r.riftFlipTimer > 0) return;
  r.riftFlipDuration = isAnyHumanRacer(r) ? 1.45 : 1.05;
  r.riftFlipTimer = r.riftFlipDuration;
  r.riftFlipTargetDir = newDir;
  r.riftFlipOrbitAngle = 0;
  r.lapCooldown = 3.2;

  // Clear any active drift cleanly on THIS racer only
  r.isDrifting = false;
  r.driftTier = 0;
  r.driftCharge = 0;
  r.driftSlip = 0;

  if (r === getLocalPrimaryRacer()) {
    sound.playRiftFlip();
    if (newDir === -1) {
      showCallout('⚡ REVERSE LAP!', 1.6);
      showItemToast('⚡ TRACK REVERSED!', '#ff00a8', 2.8);
      setCaption('RIFT FLIP', 'REVERSE LAP!', 3.2);
      announceSR('Track reversed for lap 2.');
    } else {
      showCallout('⚡ FORWARD LAP!', 1.6);
      showItemToast('⚡ FINAL LAP — FORWARD!', '#00e5ff', 2.8);
      setCaption('FINAL LAP', 'FORWARD RESTORED!', 3.2);
      announceSR('Final lap. Forward direction.');
    }
  } else {
    spawnComicBubble('RIFT FLIP!', r.worldPos, 'action', 0.9);
  }
}

export function updateRacerRiftFlip(r, dt) {
  if (r.riftFlipTimer <= 0) return false;
  r.riftFlipTimer -= dt;
  const progress = THREE.MathUtils.clamp(1 - (r.riftFlipTimer / r.riftFlipDuration), 0, 1);
  // Cubic smoothstep ease for silky 0 -> 180 deg spin & camera orbit!
  const eased = progress * progress * (3 - 2 * progress);
  r.riftFlipOrbitAngle = eased * Math.PI;

  // Gently coast this car through the 180° rift pivot right at the Start/Finish gate
  r.speed = THREE.MathUtils.lerp(r.speed, 14, Math.min(1, dt * 4));
  r.relYaw = THREE.MathUtils.lerp(r.relYaw, 0, Math.min(1, dt * 6));
  updateRacerTransform(r, dt);

  if (Math.random() < (isLocalHumanRacer(r) ? 0.7 : 0.35)) {
    spawnKirbyParticle(
      r.worldPos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 4, 1.5, (Math.random() - 0.5) * 4)),
      new THREE.Vector3(0, 4, 0),
      r.riftFlipTargetDir === -1 ? 'crimson' : 'krackle'
    );
  }

  if (r.riftFlipTimer <= 0) {
    r.riftFlipTimer = 0;
    r.riftFlipOrbitAngle = 0;
    r.dir = r.riftFlipTargetDir;
    // Place just inside the new direction's side of the Start/Finish line so u never double-wraps!
    r.u = r.dir === -1 ? 0.996 : 0.004;
    r.relYaw = 0;
    r.latVel = 0;
    r.speed = 40; // Smooth rolling launch in the new direction!
    r.lapCooldown = 2.6;
    updateRacerTransform(r, dt);

    if (r === getLocalPrimaryRacer()) {
      state.trackDir = r.dir;
      updateDirectionHUD(r.dir);
      state.boostPadMeshes.forEach((pm) => {
        pm.rotation.y = state.trackDir === 1 ? Math.PI : 0;
      });
      state.camHeadingYaw = 0;
      snapCameraToPlayer();
    } else if (isLocal2P() && r === state.racers[1]) {
      snapCameraToP2();
    }
  }
  return true;
}

export function getSortedRacers() {
  return [...state.racers].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalProgress - a.totalProgress;
  });
}

// Scan all track decks (splits, lower overpasses/underpasses, skinny shortcut, and upper jump decks!)
// Supports BOTH upright AND upside-down gravity frames via airUp!
export function findLandingDeckAt(pos, hintU, allowShortcut = true, allowJumpDecks = true, airUp = worldUp) {
  let bestHit = null;
  let bestAbsDy = Infinity;
  let minFloorH = Infinity;
  const segLen = state.TRACK_LENGTH / state.TRACK_SAMPLES;
  const maxAlong = Math.max(7.5, segLen * 1.45);

  function testTrackIndex(idx) {
    const i = ((idx % state.TRACK_SAMPLES) + state.TRACK_SAMPLES) % state.TRACK_SAMPLES;
    const f = state.trackFrames[i];
    // Only land on decks whose driving surface faces the same gravity side as the car!
    const upAlign = f.up.dot(airUp);
    if (upAlign < 0.25) return;

    const dx = pos.x - f.pos.x;
    const dyWorld = pos.y - f.pos.y;
    const dz = pos.z - f.pos.z;
    const horizSq = dx * dx + dz * dz;
    if (horizSq > 2600) return; // > 51m away horizontally

    const u = i / state.TRACK_SAMPLES;
    const info = getRoadDeckInfo(u);
    const decks = info.isSplit && info.rightDeck ? [info.leftDeck, info.rightDeck] : [info.leftDeck];

    // Track lowest valid deck along airUp so rescue never catches you while a lower path is still below!
    const baseH = f.pos.dot(airUp);
    for (const dk of decks) {
      const deckH = baseH + dk.elev * upAlign;
      if (deckH < minFloorH) minFloorH = deckH;
    }

    const along = dx * f.tan.x + dyWorld * f.tan.y + dz * f.tan.z;
    if (Math.abs(along) > maxAlong) return;
    const lat = dx * f.right.x + dyWorld * f.right.y + dz * f.right.z;
    const relY = dx * f.up.x + dyWorld * f.up.y + dz * f.up.z;

    for (const dk of decks) {
      if (lat >= dk.min - 0.75 && lat <= dk.max + 0.75) {
        const hpElev = info.isSplit ? 0 : getHalfPipeProfile(u, lat).elev;
        const dy = relY - (dk.elev + hpElev);
        if (dy <= 2.1 && dy >= -3.8) {
          let refinedU = ((u + along / state.TRACK_LENGTH) % 1 + 1) % 1;
          if (state.currentCourse && state.currentCourse.segments && state.currentCourse.segments.length > 1) {
            const numSegs = state.currentCourse.segments.length;
            const segSize = state.TRACK_SAMPLES / numSegs;
            const segIdx = Math.floor(i / segSize);
            refinedU = THREE.MathUtils.clamp(u + along / state.TRACK_LENGTH, segIdx / numSegs + 0.002, (segIdx + 1) / numSegs - 0.003);
          }
          if (isInsideVoidPit(refinedU, lat, state.courseFeatures.voidPits)) continue;
          // No landing on road that isn't there (jump gaps): you fall through
          const deckSide = info.isSplit && info.rightDeck ? (dk === info.leftDeck ? -1 : 1) : 0;
          if (isInRoadGap(state.currentCourse, refinedU, deckSide)) continue;
          const absDy = Math.abs(dy);
          if (absDy < bestAbsDy) {
            bestAbsDy = absDy;
            bestHit = {
              kind: 'main',
              u: refinedU,
              // Keep the whole car (half-width ~1.55 m) inside the rails, not just its centre
              lat: THREE.MathUtils.clamp(lat, dk.min + 1.7, dk.max - 1.7),
              elev: dk.elev,
              frame: f
            };
          }
        }
      }
    }
  }

  // 1. Fine local scan near current u (catches split-to-split drops cleanly!)
  const centerIdx = Math.floor((((hintU % 1) + 1) % 1) * state.TRACK_SAMPLES);
  for (let off = -26; off <= 26; off++) {
    testTrackIndex(centerIdx + off);
  }

  // 2. Full-course scan (catches dropping from a high overpass onto an underpass road below!)
  for (let i = 0; i < state.TRACK_SAMPLES; i += 2) {
    testTrackIndex(i);
  }
  if (bestHit) {
    const hitIdx = Math.floor(bestHit.u * state.TRACK_SAMPLES);
    for (let off = -2; off <= 2; off++) testTrackIndex(hitIdx + off);
  }

  // 3. Also check landing directly onto ANY skinny shortcut / side-road track!
  if (allowShortcut && state.shortcutTracks.length) {
    for (const scT of state.shortcutTracks) {
      const scHalfW = (scT.width || SHORTCUT_WIDTH) * 0.5;
      const scSegLen = scT.length / (scT.frames.length - 1);
      for (let i = 0; i < scT.frames.length; i++) {
        const sf = scT.frames[i];
        if (sf.up.dot(airUp) < 0.25) continue;
        const dx = pos.x - sf.pos.x;
        const dyWorld = pos.y - sf.pos.y;
        const dz = pos.z - sf.pos.z;
        if (dx * dx + dz * dz > 400) continue;
        const sfH = sf.pos.dot(airUp);
        if (sfH < minFloorH) minFloorH = sfH;
        const along = dx * sf.tan.x + dyWorld * sf.tan.y + dz * sf.tan.z;
        if (Math.abs(along) > Math.max(5.5, scSegLen * 1.5)) continue;
        const lat = dx * sf.right.x + dyWorld * sf.right.y + dz * sf.right.z;
        const relY = dx * sf.up.x + dyWorld * sf.up.y + dz * sf.up.z;
        if (Math.abs(lat) <= scHalfW + 0.65 && relY <= 1.85 && relY >= -3.4) {
          const absDy = Math.abs(relY);
          if (absDy < bestAbsDy) {
            bestAbsDy = absDy;
            const scU = THREE.MathUtils.clamp((i / (scT.frames.length - 1)) + along / scT.length, 0.01, 0.99);
            bestHit = {
              kind: 'shortcut',
              shortcutIdx: scT.idx,
              scU,
              scLat: THREE.MathUtils.clamp(lat, -scHalfW + 0.35, scHalfW - 0.35),
              frame: sf
            };
          }
        }
      }
    }
  }

  // 4. Also check landing directly onto any Elevated Upper Shorter Jump Deck (Themyscira)!
  if (allowJumpDecks && state.courseFeatures.jumpDecks && state.courseFeatures.jumpDecks.length) {
    for (const jd of state.courseFeatures.jumpDecks) {
      const jdHalfW = jd.width * 0.5;
      const jdSegLen = jd.length / (jd.frames.length - 1);
      for (let i = 0; i < jd.frames.length; i++) {
        const jf = jd.frames[i];
        if (jf.up.dot(airUp) < 0.25) continue;
        const dx = pos.x - jf.pos.x;
        const dyWorld = pos.y - jf.pos.y;
        const dz = pos.z - jf.pos.z;
        if (dx * dx + dz * dz > 625) continue;
        const along = dx * jf.tan.x + dyWorld * jf.tan.y + dz * jf.tan.z;
        if (Math.abs(along) > Math.max(6.0, jdSegLen * 1.5)) continue;
        const lat = dx * jf.right.x + dyWorld * jf.right.y + dz * jf.right.z;
        const relY = dx * jf.up.x + dyWorld * jf.up.y + dz * jf.up.z;
        if (Math.abs(lat) <= jdHalfW + 0.9 && relY <= 2.4 && relY >= -3.8) {
          const absDy = Math.abs(relY);
          if (absDy < bestAbsDy) {
            bestAbsDy = absDy;
            const jdU = THREE.MathUtils.clamp((i / (jd.frames.length - 1)) + along / jd.length, 0.01, 0.96);
            bestHit = {
              kind: 'jumpDeck',
              deckIdx: jd.idx,
              jdU,
              jdLat: THREE.MathUtils.clamp(lat, -jdHalfW + 0.5, jdHalfW - 0.5),
              frame: jf
            };
          }
        }
      }
    }
  }

  return { hit: bestHit, minFloorY: minFloorH, minFloorH };
}

// Drive off a jump lip into free flight under real gravity (crossover jumps: Foundry, Asteroid
// Slalom ring jumps, Rooftops hops, Dreadnought). The car keeps its own speed; the upward kick is
// set so a car at FREE_JUMP.designSpeed lands just past the gap. Faster cars fly further, slower
// ones drop into the gap and get rescued. Returns true if the car is now airborne.
export function launchFreeJump(r, J) {
  const def = J.def;
  const L = state.TRACK_LENGTH || 2400;
  const gapLen = (((def.gapEnd - def.gapStart) % 1) + 1) % 1 * L;
  const T = freeJumpTime(gapLen);
  const f = sampleDirectedTrack(r.u, 1);
  const g = getCoursePhysics(state.currentCourse, r.u, r).gravity || 35;
  const speed = Math.max(0, r.speed);
  triggerAirborne(r, false, false, false);
  if (r.recoveryState !== 'airborne') return false;
  const airUp = r.airUp;
  // Height of the road where a design-speed car touches down, relative to the lip
  const landU = ((def.gapEnd + FREE_JUMP.landPastGapM / L) % 1 + 1) % 1;
  const dh = sampleTrack(landU).pos.clone().sub(f.pos).dot(airUp);
  const fwd = f.tan.clone().multiplyScalar(Math.cos(r.relYaw || 0)).addScaledVector(f.right, Math.sin(r.relYaw || 0));
  fwd.addScaledVector(airUp, -fwd.dot(airUp)).normalize();
  r.fallPos.copy(r.worldPos).addScaledVector(airUp, 0.25);
  r.fallVel.copy(fwd).multiplyScalar(speed).addScaledVector(airUp, launchUpSpeed(dh, T, g));
  r.freeJumpLat = r.lat || 0;
  r.freeJumpDist = 0;
  r.freeJumpTan = null;
  r.crestCooldown = 0.55;
  if (isLocalHumanRacer(r)) setCaption('AIRBORNE!', 'LAND STRAIGHT', 1.6);
  return true;
}

// Launch into Real Gravity Airborne Flight (respects upright AND upside-down gravity frames!)
export function triggerAirborne(r, fromShortcut = false, fromCrest = false, fromRamp = false) {
  if (r.recoveryState !== 'none' || r.phantomTimer > 0) return;
  const dir = r.dir || 1;
  const f = (r.activeJumpDeckIdx >= 0 && state.courseFeatures.jumpDecks[r.activeJumpDeckIdx])
    ? sampleJumpDeckFrame(r.activeJumpDeckIdx, r.jdU)
    : (fromShortcut && state.shortcutTracks.length
      ? sampleShortcutFrame(r.scU, r.scDir || dir, r.activeShortcutIdx || 0)
      : sampleDirectedTrack(r.u, dir));
  const carForward = f.tan.clone().multiplyScalar(Math.cos(r.relYaw || 0))
    .addScaledVector(f.right, Math.sin(r.relYaw || 0)).normalize();
  const airUp = f.up.clone().normalize();
  if (!r.airUp) r.airUp = new THREE.Vector3(0, 1, 0);
  r.airUp.copy(airUp);

  r.onShortcut = false;
  r.activeJumpDeckIdx = -1;
  r.grappleActive = false;
  r.activeGrappleAnchor = null;
  r.recoveryState = 'airborne';
  if (r.visual?.root) r.visual.root.visible = true;
  r.airTime = 0;
  r.airOriginY = r.worldPos.y;
  r.airOriginH = r.worldPos.dot(airUp);
  r.airOriginU = r.u;
  r.airWasShortcut = fromShortcut;
  r.fallPos.copy(r.worldPos);
  if (fromCrest || fromRamp) {
    r.fallPos.addScaledVector(airUp, fromRamp ? 1.8 : 0.45);
    const launchSpd = fromCrest ? Math.min(86, Math.max(28, r.speed)) : Math.max(28, r.speed);
    r.fallVel.copy(carForward).multiplyScalar(launchSpd);
    r.fallVel.addScaledVector(airUp, 1.4);
    r.crestCooldown = 0.55;
    if (isLocalHumanRacer(r) && fromCrest && !fromRamp) {
      sound.playHop();
      spawnComicBubble('AIRTIME!', r.worldPos, 'boost', 1.15);
      setCaption('AIRTIME!', 'BIG AIR!', 2.0);
    }
  } else {
    r.fallVel.copy(carForward).multiplyScalar(Math.max(22, r.speed));
    // Slight natural crest/hop lift along local airUp so driving fast off an upper path arcs cleanly onto lower decks
    const upComp = r.fallVel.dot(airUp);
    const targetLift = Math.max(upComp, 0) + (r.hopTimer > 0 ? 8.0 : 2.6);
    r.fallVel.addScaledVector(airUp, targetLift - upComp);
  }
  r.isDrifting = false;
  r.driftTier = 0;
  r.driftCharge = 0;
  r.driftSlip = 0;
  r.isBoosting = false;
}

// Respawn tuning: how far a stopped respawned car must sit from a boost pad, and its nitro level
const RESPAWN_PAD_U_CLEAR = 0.016;   // along-track distance (pads trigger within 0.006)
const RESPAWN_PAD_LAT_CLEAR = 7.5;   // sideways distance from the pad centre
const RESPAWN_EDGE_MARGIN = 2.5;     // keep the car this far inside the deck edge
const RESPAWN_NITRO = () => (isIntroMode() ? 65 : 40); // same as the race-start nitro in resetRace

function findBoostPadNear(u, lat) {
  for (const pad of state.boostPads || []) {
    if (typeof pad.u !== 'number') continue;
    let du = Math.abs(u - pad.u);
    if (du > 0.5) du = 1 - du;
    if (du < RESPAWN_PAD_U_CLEAR && Math.abs(lat - pad.lat) < RESPAWN_PAD_LAT_CLEAR) return pad;
  }
  return null;
}

// Trigger Superhero Rescue Beacon ONLY after falling past all possible lower road decks!
export function beginFallToRescue(r) {
  const dir = r.dir || 1;
  let islandRange = null; // segmented courses: the rescue must stay on this island
  r.recoveryState = 'falling';
  r.recoveryTimer = 0.45;

  if (r.airWasShortcut && state.shortcutTracks[r.activeShortcutIdx || 0]) {
    const scDef = state.shortcutTracks[r.activeShortcutIdx || 0].def;
    r.rescueTargetU = dir === 1 ? scDef.entryU : scDef.exitU;
  } else if (state.currentCourse && state.currentCourse.segments && state.currentCourse.segments.length > 1) {
    // Clamp rescue cleanly inside the SAME floating space island (never drag across space to previous island!)
    const numSegs = state.currentCourse.segments.length;
    const segIdx = Math.floor((((r.airOriginU % 1) + 1) % 1) * numSegs) % numSegs;
    const segMin = segIdx / numSegs + 0.006;
    const segMax = (segIdx + 1) / numSegs - 0.012;
    r.rescueTargetU = THREE.MathUtils.clamp(r.airOriginU - 0.010 * dir, segMin, segMax);
    islandRange = [segMin, segMax];
  } else {
    r.rescueTargetU = ((r.airOriginU - 0.012 * dir) % 1 + 1) % 1;
  }
  // Dropped into a jump gap: the rescue drone carries you across to the far side (the fall and
  // rescue are the time penalty), so you never have to re-attempt the jump from a standstill
  const fellFromJump = r.freeJumpIdx >= 0 && state.courseFeatures.foundry?.jumps[r.freeJumpIdx];
  if (fellFromJump) {
    const L = state.TRACK_LENGTH || 2400;
    const target = ((fellFromJump.def.gapEnd + 8 / L) % 1 + 1) % 1;
    r.rescueSkipAheadU = Math.max(0.0001, lapDu(target, r.rescueTargetU));
    r.rescueTargetU = target;
  }
  // Never drop a rescued car onto a split's fork while the decks are still separating: that point
  // sits right on the opening chasm, so a car placed there (often centred) falls straight back in.
  // Move the target onto the fully-separated part of the deck on the side the car was on.
  if (!r.airWasShortcut && !(state.currentCourse && state.currentCourse.segments)) {
    for (const sp of (state.currentCourse?.splits || [])) {
      const span = sp.end - sp.start;
      const rampU = span * 0.22;
      const tU = r.rescueTargetU;
      let safeU = null;
      if (dir === 1 && tU >= sp.start - 0.004 && tU < sp.start + rampU) safeU = sp.start + span * 0.26;
      if (dir === -1 && tU <= sp.end + 0.004 && tU > sp.end - rampU) safeU = sp.end - span * 0.26;
      if (safeU !== null) {
        r.rescueSkipAheadU = (safeU - tU) * dir;
        r.rescueTargetU = safeU;
        break;
      }
    }
  }
  // Fell at the same spot twice within 30 s? Don't put them back on that split again: respawn on the
  // main road just past it, so a player can never get stuck in a fall -> rescue -> fall loop.
  const nowT = state.raceElapsed || 0;
  let du = Math.abs((r.u || 0) - (r.lastFallU ?? -9));
  if (du > 0.5) du = 1 - du;
  const repeatFall = du < 0.04 && nowT - (r.lastFallTime ?? -999) < 30;
  r.lastFallU = r.u;
  r.lastFallTime = nowT;
  if (repeatFall && !r.airWasShortcut && !(state.currentCourse && state.currentCourse.segments)) {
    for (const sp of (state.currentCourse?.splits || [])) {
      const tU = r.rescueTargetU;
      if (tU >= sp.start - 0.004 && tU <= sp.end + 0.004) {
        const pastU = dir === 1 ? sp.end + 0.008 : sp.start - 0.008;
        const skip = (pastU - tU) * dir;
        if (skip > 0 && skip < 0.2) {
          r.rescueSkipAheadU = (r.rescueSkipAheadU || 0) + skip;
          r.rescueTargetU = ((pastU % 1) + 1) % 1;
        }
        break;
      }
    }
  }
  const tInfo = getRoadDeckInfo(r.rescueTargetU);
  // Never respawn onto a closed drawbridge fork: use the quay road side instead
  const bridgeClosed = drawbridgeBlocksLeftDeck(r.rescueTargetU);
  if (tInfo.isSplit && tInfo.rightDeck) {
    r.rescueTargetLat = (r.lat >= 0 || bridgeClosed) ? tInfo.rightDeck.center : tInfo.leftDeck.center;
  } else if (bridgeClosed) {
    r.rescueTargetLat = 4;
  } else {
    r.rescueTargetLat = 0;
  }
  // Respawning from a standstill on top of a boost pad would launch the car instantly: slide the
  // drop point sideways off the pad (staying on the same deck), or back up behind it if it can't fit.
  for (let attempt = 0; attempt < 3; attempt++) {
    const pad = findBoostPadNear(r.rescueTargetU, r.rescueTargetLat);
    if (!pad) break;
    const info = getRoadDeckInfo(r.rescueTargetU);
    const deck = (info.isSplit && info.rightDeck && r.rescueTargetLat > 0) ? info.rightDeck : info.leftDeck;
    const lo = deck.min + RESPAWN_EDGE_MARGIN;
    const hi = deck.max - RESPAWN_EDGE_MARGIN;
    const options = [pad.lat - RESPAWN_PAD_LAT_CLEAR, pad.lat + RESPAWN_PAD_LAT_CLEAR]
      .map((lat) => THREE.MathUtils.clamp(lat, lo, hi))
      .filter((lat) => Math.abs(lat - pad.lat) >= RESPAWN_PAD_LAT_CLEAR - 0.01)
      .sort((a, b) => Math.abs(a - deck.center) - Math.abs(b - deck.center));
    if (options.length) {
      r.rescueTargetLat = options[0];
    } else {
      r.rescueTargetU = ((pad.u - RESPAWN_PAD_U_CLEAR * dir) % 1 + 1) % 1;
    }
  }
  // Backing off a pad must never carry the rescue across a portal onto another island
  if (islandRange) {
    r.rescueTargetU = THREE.MathUtils.clamp(r.rescueTargetU, islandRange[0], islandRange[1]);
  }

  const tf = sampleTrack(r.rescueTargetU);
  const tInfoFinal = getRoadDeckInfo(r.rescueTargetU);
  const tElev = (tInfoFinal.isSplit && r.rescueTargetLat > 0 && tInfoFinal.rightDeck) ? tInfoFinal.rightDeck.elev : tInfoFinal.leftDeck.elev;
  r.rescueTargetPos.copy(tf.pos)
    .addScaledVector(tf.right, r.rescueTargetLat)
    .addScaledVector(tf.up, 0.25 + tElev);

  if (isLocalHumanRacer(r)) {
    sound.playFall();
    addCameraShake(r, 0.45);
    spawnComicBubble('WHOAAA!', r.worldPos, 'impact', 1.25);
    setCaption('OFF TRACK!', 'RESCUE INBOUND', 2.4);
    announceSR('Off track. Rescue inbound.');
  }
}

export function updateFallAndRecovery(r, dt, ctrl = null) {
  const dir = r.dir || 1;

  if (r.jumpDeckCooldown > 0) r.jumpDeckCooldown = Math.max(0, r.jumpDeckCooldown - dt);

  if (r.recoveryState === 'airborne') {
    r.airTime += dt;
    if (r.invulnTimer > 0) r.invulnTimer = Math.max(0, r.invulnTimer - dt);
    if (r.visual?.root) r.visual.root.visible = true;
    if (r.glideTimer > 0) r.glideTimer = Math.max(0, r.glideTimer - dt);
    if (r.microStunTimer > 0) r.microStunTimer = Math.max(0, r.microStunTimer - dt);

    const airPhys = getCoursePhysics(state.currentCourse, r.u, r);
    const isGliding = r.glideTimer > 0;
    const airUp = (r.airUp && r.airUp.lengthSq() > 0.5) ? r.airUp : worldUp;
    if (r.visual.gliderWings) r.visual.gliderWings.visible = isGliding;

    // Apply gravity along -airUp so upside-down segments fall naturally AWAY from the inverted deck!
    r.fallVel.addScaledVector(airUp, -(airPhys.gravity || 35) * dt);
    if (isGliding) {
      const vUp = r.fallVel.dot(airUp);
      if (vUp < -4.6) r.fallVel.addScaledVector(airUp, -4.6 - vUp);
      // Maintain smooth forward glider cruise in the plane perpendicular to airUp!
      const vUpNow = r.fallVel.dot(airUp);
      const vHoriz = r.fallVel.clone().addScaledVector(airUp, -vUpNow);
      const curH = vHoriz.length();
      if (curH > 0.5 && curH < 60) {
        const sc = Math.min(60, curH + 18 * dt) / curH;
        vHoriz.multiplyScalar(sc);
        r.fallVel.copy(vHoriz).addScaledVector(airUp, vUpNow);
      }
    }

    // Sky-Spire High-Altitude Crosswinds nudge airborne cars gently
    if (state.courseFeatures.windZones.length) {
      for (const wz of state.courseFeatures.windZones) {
        if (r.u >= wz.start && r.u <= wz.end && Math.abs(wz.currentForce) > 0.1) {
          const wf = sampleTrack(r.u);
          r.fallVel.addScaledVector(wf.right, wz.currentForce * 0.65 * dt);
          break;
        }
      }
    }

    // Mid-air steering around airUp (consistent screen left/right for P1 & P2 even when upside-down!)
    if (ctrl && isLocalHumanRacer(r) && !r.finished && state.gameState === 'racing') {
      const airSteer = (ctrl.right ? 1 : 0) - (ctrl.left ? 1 : 0);
      if (Math.abs(airSteer) > 0.01) {
        const ang = -airSteer * 0.65 * (airPhys.airSteerMult || 1.0) * dt;
        r.fallVel.applyAxisAngle(airUp, ang);
      }
    }

    // Free jumps: the flight turns with the road underneath (as the car would on the ground), so
    // a jump over a bend lands on the road; on top of that the player steers, and AI aims for its lane
    if (r.freeJumpIdx >= 0) {
      const L = state.TRACK_LENGTH || 2400;
      const vUpNow = r.fallVel.dot(airUp);
      const vH = r.fallVel.clone().addScaledVector(airUp, -vUpNow);
      const spdH = vH.length();
      r.freeJumpDist = (r.freeJumpDist || 0) + spdH * dt;
      const tNow = sampleTrack(r.airOriginU + r.freeJumpDist / L).tan.clone();
      tNow.addScaledVector(airUp, -tNow.dot(airUp));
      if (tNow.lengthSq() > 1e-6) {
        tNow.normalize();
        if (r.freeJumpTan) {
          const turn = Math.atan2(new THREE.Vector3().crossVectors(r.freeJumpTan, tNow).dot(airUp), r.freeJumpTan.dot(tNow));
          r.fallVel.applyAxisAngle(airUp, turn);
        }
        r.freeJumpTan = tNow;
      }
      if (!isLocalHumanRacer(r) && spdH > 1) {
        const ft = sampleTrack(r.airOriginU + (r.freeJumpDist + Math.max(14, spdH * 0.45)) / L);
        const aim = ft.pos.clone().addScaledVector(ft.right, r.freeJumpLat || 0).sub(r.fallPos);
        aim.addScaledVector(airUp, -aim.dot(airUp));
        const cur = r.fallVel.clone().addScaledVector(airUp, -r.fallVel.dot(airUp));
        if (aim.lengthSq() > 1 && cur.lengthSq() > 1) {
          aim.normalize();
          cur.normalize();
          const ang = Math.atan2(new THREE.Vector3().crossVectors(cur, aim).dot(airUp), cur.dot(aim));
          const maxTurn = 0.5 * dt;
          r.fallVel.applyAxisAngle(airUp, THREE.MathUtils.clamp(ang, -maxTurn, maxTurn));
        }
      }
    }

    const prevFallPos = r.fallPos.clone();
    r.fallPos.addScaledVector(r.fallVel, dt);
    r.worldPos.copy(r.fallPos);
    r.visual.root.position.copy(r.fallPos);

    // Keep car aligned with airUp and pitched smoothly along its gravity trajectory
    const vUpCur = r.fallVel.dot(airUp);
    const vHorizVec = r.fallVel.clone().addScaledVector(airUp, -vUpCur);
    const horizSpd = vHorizVec.length();
    if (horizSpd > 0.5) {
      const fwd = vHorizVec.clone()
        .addScaledVector(airUp, THREE.MathUtils.clamp(vUpCur * 0.35, -horizSpd * 0.45, horizSpd * 0.35))
        .normalize();
      const right = new THREE.Vector3().crossVectors(fwd, airUp).normalize();
      const up = new THREE.Vector3().crossVectors(right, fwd).normalize();
      const q = makeTrackQuaternion({ tan: fwd, right, up });
      r.visual.root.quaternion.slerp(q, Math.min(1, dt * 10));
    }

    // Swept landing check (midpoint + endpoint) so fast falls NEVER tunnel through a solid road deck!
    const allowSc = isAnyHumanRacer(r) && (!r.airWasShortcut || r.airTime > 0.35);
    const allowJd = r.jumpDeckCooldown <= 0;
    const midFallPos = prevFallPos.clone().lerp(r.fallPos, 0.5);
    let scan = findLandingDeckAt(midFallPos, r.u, allowSc, allowJd, airUp);
    if (!scan.hit) {
      const endScan = findLandingDeckAt(r.fallPos, r.u, allowSc, allowJd, airUp);
      scan = {
        hit: endScan.hit,
        minFloorH: Math.min(scan.minFloorH, endScan.minFloorH),
        minFloorY: Math.min(scan.minFloorH, endScan.minFloorH)
      };
    }
    // Off a jump you can only come down on the road around the jump (not on another part of the
    // lap far below, which would be a shortcut or a big setback): anything else is a fall
    if (scan.hit && r.freeJumpIdx >= 0 && scan.hit.kind === 'main' && Math.abs(lapDu(scan.hit.u, r.airOriginU)) > 0.12) {
      scan.hit = null;
    }
    const vyLimit = (scan.hit && scan.hit.kind === 'jumpDeck') ? 6.0 : 3.5;
    const velIntoDeck = scan.hit ? r.fallVel.dot(scan.hit.frame.up) : r.fallVel.dot(airUp);
    if (r.airTime > 0.16 && velIntoDeck <= vyLimit && scan.hit) {
      const hit = scan.hit;
      const dropDist = (Number.isFinite(r.airOriginH) ? r.airOriginH : r.airOriginY) - r.fallPos.dot(airUp);
      const landedAirTime = r.airTime;
      const wasGlide = r.glideTimer > 0;
      r.recoveryState = 'none';
      r.airTime = 0;
      r.glideTimer = 0;
      r.airUsedGlide = false;
      if (r.visual.gliderWings) r.visual.gliderWings.visible = false;
      r.crestCooldown = 0.42;

      const hDir = r.fallVel.clone().addScaledVector(hit.frame.up, -r.fallVel.dot(hit.frame.up));
      const hSpeed = Math.max(24, hDir.length());
      if (hSpeed > 0.01) hDir.normalize();

      if (hit.kind === 'jumpDeck') {
        r.onShortcut = false;
        r.activeJumpDeckIdx = hit.deckIdx;
        r.jdU = hit.jdU;
        r.jdLat = hit.jdLat;
        const jf = sampleJumpDeckFrame(hit.deckIdx, r.jdU);
        r.relYaw = THREE.MathUtils.clamp(Math.atan2(hDir.dot(jf.right), Math.max(0.15, hDir.dot(jf.tan))), -0.65, 0.65);
        r.speed = Math.min(96 * (r.stats?.topSpeedMult || 1), Math.max(54, hSpeed));
        if (isLocalHumanRacer(r)) {
          sound.playHop();
          spawnComicBubble('UPPER DECK!', r.worldPos, 'boost', 1.15);
          setCaption('UPPER DECK', 'SHORTCUT LANE!', 2.0);
        }
      } else if (hit.kind === 'shortcut') {
        r.onShortcut = true;
        r.activeShortcutIdx = hit.shortcutIdx || 0;
        r.activeJumpDeckIdx = -1;
        r.scU = hit.scU;
        r.scLat = hit.scLat;
        r.scDir = dir;
        const sfDir = sampleShortcutFrame(r.scU, r.scDir, r.activeShortcutIdx);
        r.relYaw = THREE.MathUtils.clamp(Math.atan2(hDir.dot(sfDir.right), Math.max(0.15, hDir.dot(sfDir.tan))), -0.75, 0.75);
        r.speed = Math.min(82 * (r.stats?.topSpeedMult || 1), hSpeed);
      } else {
        r.onShortcut = false;
        r.activeJumpDeckIdx = -1;
        r.u = hit.u;
        r.lat = hit.lat;
        r.deckElev = hit.elev;
        const fDir = sampleDirectedTrack(r.u, dir);
        r.relYaw = THREE.MathUtils.clamp(Math.atan2(hDir.dot(fDir.right), Math.max(0.15, hDir.dot(fDir.tan))), -0.85, 0.85);
        r.speed = Math.min(96 * (r.stats?.topSpeedMult || 1), hSpeed);
        r.latVel = r.speed * Math.sin(r.relYaw) * dir;

        // Keep totalProgress honest after landing on another branch or lower deck!
        let deltaU = (hit.u - r.airOriginU) * dir;
        if (deltaU > 0.5) deltaU -= 1;
        if (deltaU < -0.5) deltaU += 1;
        if (Math.abs(deltaU) < 0.18) {
          r.totalProgress += deltaU;
        } else {
          const finU = (state.currentCourse && state.currentCourse.finishU) ? state.currentCourse.finishU : 0;
          const lapFrac = dir === 1 ? ((hit.u - finU + 1) % 1) : ((finU - hit.u + 1) % 1);
          r.totalProgress = Math.max(0, (r.lap - 1) + lapFrac);
        }
      }

      // Landing bonuses for Glide touchdown and Sky-Spire Big Air Stunts!
      if (wasGlide) {
        r.miniTurboTimer = Math.max(r.miniTurboTimer, 0.9);
        r.speed = Math.max(r.speed, 74 * (r.stats?.topSpeedMult || 1));
        if (isLocalHumanRacer(r)) {
          sound.playBoostBlast(true);
          spawnComicBubble('GLIDE LANDING!', r.worldPos, 'boost', 1.15);
        }
      } else if (state.currentCourse?.updrafts && landedAirTime > 0.55) {
        r.miniTurboTimer = Math.max(r.miniTurboTimer, 1.35);
        r.nitro = Math.min(100, r.nitro + 25);
        if (isLocalHumanRacer(r)) {
          sound.playBoostBlast(true);
          spawnComicBubble('SKY STUNT! +25%', r.worldPos, 'boost', 1.2);
          setCaption('SKY STUNT!', '+25% NITRO', 2.0);
        }
      } else if (isLocalHumanRacer(r)) {
        sound.playHop();
        addCameraShake(r, dropDist > 5 ? 0.34 : 0.22);
        const label = dropDist > 6 ? 'SUPER DROP!' : 'LANDED!';
        spawnComicBubble(label, r.worldPos, 'boost', 1.12);
        if (dropDist > 5) {
          setCaption('STUNT DROP', 'CLEAN LANDING!', 2.0);
        }
      }
      updateRacerTransform(r, dt);
      return true;
    }

    // Only engage Superhero Rescue once the car has genuinely fallen BELOW every possible lower track!
    const originH = Number.isFinite(r.airOriginH) ? r.airOriginH : r.airOriginY;
    const floorRef = Number.isFinite(scan.minFloorH) ? Math.min(scan.minFloorH, originH) : originH;
    const maxAirT = (isGliding || r.airUsedGlide || airPhys.gravity < 20) ? 5.6 : (r.freeJumpIdx >= 0 ? 3.6 : 2.2);
    if (r.fallPos.dot(airUp) < floorRef - 18 || r.airTime > maxAirT) {
      r.glideTimer = 0;
      r.airUsedGlide = false;
      if (r.visual.gliderWings) r.visual.gliderWings.visible = false;
      beginFallToRescue(r);
    }
    return true;
  }

  if (r.recoveryState === 'falling') {
    const airUp = (r.airUp && r.airUp.lengthSq() > 0.5) ? r.airUp : worldUp;
    r.recoveryTimer -= dt;
    r.fallVel.addScaledVector(airUp, -58 * dt);
    r.fallPos.addScaledVector(r.fallVel, dt);

    r.worldPos.copy(r.fallPos);
    r.visual.root.position.copy(r.fallPos);
    r.visual.root.rotation.x += dt * 1.9;
    r.visual.root.rotation.z += dt * 1.4;

    if (r.recoveryTimer <= 0) {
      r.recoveryState = 'rescuing';
      r.recoveryTimer = 1.15;
      r.rescueStartPos.copy(r.fallPos);
      if (isLocalHumanRacer(r)) {
        sound.playRescue();
        spawnComicBubble('SAVED!', r.fallPos.clone().addScaledVector(airUp, 4), 'boost', 1.2);
        setCaption('RESCUE', 'BACK TO TRACK', 1.8);
      }
    }
    return true;
  }

  if (r.recoveryState === 'rescuing') {
    r.recoveryTimer -= dt;
    const t = THREE.MathUtils.clamp(1 - (r.recoveryTimer / 1.15), 0, 1);
    const smooth = t * t * (3 - 2 * t);
    const tf = sampleDirectedTrack(r.rescueTargetU, dir);

    const arcPos = new THREE.Vector3().lerpVectors(r.rescueStartPos, r.rescueTargetPos, smooth);
    // Arc cleanly on the driving side (+tf.up) so upside-down rescues NEVER pass through the solid road deck!
    arcPos.addScaledVector(tf.up, Math.sin(smooth * Math.PI) * 14.5);

    r.worldPos.copy(arcPos);
    r.visual.root.position.copy(arcPos);
    r.visual.root.quaternion.slerp(makeTrackQuaternion(tf), Math.min(1, dt * 8));

    const drone = (isLocal2P() && r === state.racers[1])
      ? state.rescueDroneP2
      : (r === getLocalPrimaryRacer() ? state.rescueDrone : null);
    if (drone) {
      drone.group.visible = true;
      drone.group.position.copy(arcPos).addScaledVector(tf.up, 7.2);
      drone.group.quaternion.copy(makeTrackQuaternion(tf));
      drone.halo.rotation.z += dt * 6;
    }

    if (r.recoveryTimer <= 0) {
      r.recoveryState = 'none';
      r.glideTimer = 0;
      r.airUsedGlide = false;
      if (r.visual?.gliderWings) r.visual.gliderWings.visible = false;
      // Keep totalProgress honest on rescue rollback and prevent false lap double-counts!
      let backDelta = (r.rescueTargetU - r.airOriginU) * dir;
      if (backDelta > 0.5) backDelta -= 1;
      if (backDelta < -0.5) backDelta += 1;
      if (backDelta < 0 && backDelta > -0.15) {
        r.totalProgress = Math.max(-0.02, r.totalProgress + backDelta);
      }
      // Rescue moved forward past a split fork: keep race progress in step with the new position
      if (r.rescueSkipAheadU > 0 && backDelta > 0 && backDelta < 0.1) {
        r.totalProgress += backDelta;
      }
      r.rescueSkipAheadU = 0;
      r.lapCooldown = Math.max(r.lapCooldown || 0, 1.5);
      r.u = r.rescueTargetU;
      r.lat = r.rescueTargetLat;
      r.relYaw = 0;
      r.latVel = 0;
      r.rescueAssistTimer = 3.0; // brief lane-keeping on split decks right after a rescue
      // Respawn from a standstill with nitro back at its race-start level and no carried-over boost
      r.speed = 0;
      r.nitro = RESPAWN_NITRO(r);
      r.isBoosting = false;
      r.padBoostTimer = 0;
      r.miniTurboTimer = 0;
      r.isDrifting = false;
      r.driftCharge = 0;
      r.driftTier = 0;
      r.driftSlip = 0;
      r.invulnTimer = 1.6;
      if (isLocalHumanRacer(r)) {
        if (isLocal2P() && r === state.racers[1]) {
          if (state.rescueDroneP2) state.rescueDroneP2.group.visible = false;
          if (state.courseFeatures.grappleBeamMeshP2) state.courseFeatures.grappleBeamMeshP2.visible = false;
        } else if (r === getLocalPrimaryRacer()) {
          if (state.rescueDrone) state.rescueDrone.group.visible = false;
          if (state.courseFeatures.grappleBeamMesh) state.courseFeatures.grappleBeamMesh.visible = false;
        }
        spawnComicBubble('BACK IN ACTION!', r.rescueTargetPos, 'action', 1.0);
      }
      updateRacerTransform(r, dt);
    }
    return true;
  }
  return false;
}

// Sample any Elevated Upper Shorter Jump Deck (Themyscira Sky-Arena!)

// Shared Racer Helpers (Single Source of Truth for Ability Charge & Status FX!)
export function canChargeAbility(r) {
  return Boolean(r.abilityType) && r.superOverdriveTimer <= 0 && (r.glideTimer || 0) <= 0;
}

// Nitro flames only burn while boosting: they burst out with a little overshoot and die down after
export function applyExhaustFlames(r, boosting, dt) {
  const f = exhaustFlame(r, boosting, dt);
  r.visual.flameCones.forEach((fc) => {
    fc.visible = f.visible;
    fc.scale.set(f.rad, f.rad, f.len);
  });
}

const _shardVel = new THREE.Vector3();
export function syncRacerStatusVisuals(r, dt) {
  const superActive = r.superOverdriveTimer > 0;
  const shieldOn = r.shieldTimer > 0 || r.phantomTimer > 0 || r.magnetTimer > 0 || superActive;
  // Bubbles pop in with a little overshoot and shrink away instead of blinking on/off
  r.shieldVis = approach01(r.shieldVis || 0, shieldOn, shieldOn ? 4.5 : 6, dt);
  const shieldScale = shieldOn ? easeOutBack(r.shieldVis) : r.shieldVis * r.shieldVis;
  r.visual.shieldMesh.scale.setScalar(Math.max(0.001, shieldScale));
  if (r.shieldVis > 0.001) {
    r.visual.shieldMesh.visible = true;
    r.visual.shieldMesh.material.color.setHex(
      superActive ? PALETTE.cyan : (r.phantomTimer > 0 ? 0xff00a8 : (r.magnetTimer > 0 ? 0x00e5ff : PALETTE.yellow))
    );
    r.visual.shieldMesh.rotation.y += dt * (superActive ? 7.5 : 3.8);
    if (superActive) r.visual.shieldMesh.rotation.x += dt * 4.5;
  } else {
    r.visual.shieldMesh.visible = false;
  }
  if (r.visual.spinCore) {
    const sp = superActive ? 9.5 : 3.0;
    r.visual.spinCore.rotation.z += dt * sp;
    r.visual.spinCore.rotation.y += dt * (sp * 0.72);
  }
  const frozen = r.frozenTimer > 0;
  const wasIce = (r.iceVis || 0) > 0.5 && !frozen && r.wasFrozen;
  r.wasFrozen = frozen;
  r.iceVis = frozen ? approach01(r.iceVis || 0, true, 5, dt) : 0;
  r.visual.iceBlockMesh.visible = frozen;
  if (frozen) {
    r.visual.iceBlockMesh.scale.setScalar(Math.max(0.001, easeOutBack(r.iceVis)));
  } else if (wasIce) {
    // Thaw: shatter into icy shards instead of vanishing
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      _shardVel.set(Math.cos(a) * 7, 4 + Math.random() * 4, Math.sin(a) * 7);
      spawnKirbyParticle(r.worldPos, _shardVel, 'krackle');
    }
    if (isLocalHumanRacer(r)) sound.playIceShatter();
  }
  if (r.visual.dizzyRing) {
    const showDizzy = r.spinTimer > 0 || r.magnetSlowTimer > 0 || (r.microStunTimer || 0) > 0;
    r.visual.dizzyRing.visible = showDizzy;
    if (showDizzy) r.visual.dizzyRing.rotation.y += dt * 7.5;
  }
  if (r.visual.gliderWings) r.visual.gliderWings.visible = (r.glideTimer || 0) > 0 || ((r.airLift || 0) > 0.5 && !(r.foundryJumpIdx >= 0));
}

// Driving on an Elevated Upper Shorter Golden Sky-Bridge (supports Player 1, Player 2 & AI!)
export function updateJumpDeckDriving(r, dt, ctrl = null) {
  if (r.activeJumpDeckIdx < 0 || !state.courseFeatures.jumpDecks[r.activeJumpDeckIdx]) return false;
  const jd = state.courseFeatures.jumpDecks[r.activeJumpDeckIdx];
  const st = r.stats || { topSpeedMult: 1, accelMult: 1, steerMult: 1, nitroBurnMult: 1, boostMult: 1 };
  const effBoost = 1 + ((st.boostMult || 1) - 1) * 0.45;

  if (r.padBoostTimer > 0) r.padBoostTimer = Math.max(0, r.padBoostTimer - dt);
  if (r.miniTurboTimer > 0) r.miniTurboTimer = Math.max(0, r.miniTurboTimer - dt);
  if (r.padCooldown > 0) r.padCooldown = Math.max(0, r.padCooldown - dt);
  if (r.featureCooldown > 0) r.featureCooldown = Math.max(0, r.featureCooldown - dt);
  if (r.itemCooldown > 0) r.itemCooldown = Math.max(0, r.itemCooldown - dt);
  if (r.bumpCooldown > 0) r.bumpCooldown = Math.max(0, r.bumpCooldown - dt);
  if (r.lapCooldown > 0) r.lapCooldown = Math.max(0, r.lapCooldown - dt);
  if (r.crestCooldown > 0) r.crestCooldown = Math.max(0, r.crestCooldown - dt);
  if (r.jumpDeckCooldown > 0) r.jumpDeckCooldown = Math.max(0, r.jumpDeckCooldown - dt);
  if (r.shieldTimer > 0) r.shieldTimer = Math.max(0, r.shieldTimer - dt);
  if (r.frozenTimer > 0) r.frozenTimer = Math.max(0, r.frozenTimer - dt);
  if (r.phantomTimer > 0) r.phantomTimer = Math.max(0, r.phantomTimer - dt);
  if (r.magnetTimer > 0) r.magnetTimer = Math.max(0, r.magnetTimer - dt);
  if (r.magnetSlowTimer > 0) r.magnetSlowTimer = Math.max(0, r.magnetSlowTimer - dt);
  if (r.driftZoneCooldown > 0) r.driftZoneCooldown = Math.max(0, r.driftZoneCooldown - dt);
  if (r.blackHoleWarnTimer > 0) r.blackHoleWarnTimer = Math.max(0, r.blackHoleWarnTimer - dt);
  if (r.superOverdriveTimer > 0) {
    r.superOverdriveTimer = Math.max(0, r.superOverdriveTimer - dt);
  } else if (canChargeAbility(r)) {
    r.superCharge = Math.min(100, (r.superCharge || 0) + (r.isDrifting ? 10.0 : 5.5) * dt);
  }
  if (r.microStunTimer > 0) r.microStunTimer = Math.max(0, r.microStunTimer - dt);
  advanceImpactFeel(r, dt);
  if (r.hopTimer > 0) {
    r.hopTimer = Math.max(0, r.hopTimer - dt);
    r.hopHeight = Math.sin((1 - r.hopTimer / 0.21) * Math.PI) * 0.72;
  } else {
    r.hopHeight = 0;
  }

  const superActive = r.superOverdriveTimer > 0;
  const slowFactor = superActive ? 1.0 : (r.spinTimer > 0 ? 0.22 : (r.microStunTimer > 0 ? 0.78 : (r.frozenTimer > 0 ? 0.28 : (r.magnetSlowTimer > 0 ? 0.48 : 1.0))));

  if (ctrl && isLocalHumanRacer(r) && !r.finished && state.gameState === 'racing' && r.phantomTimer <= 0) {
    const locked = r.spinTimer > 0;
    const accelInput = locked ? 0 : ((ctrl.up ? 1 : 0) - (ctrl.down ? 1 : 0));
    const steerInput = locked ? 0 : ((ctrl.right ? 1 : 0) - (ctrl.left ? 1 : 0));
    const NITRO_RATE = 26;
    const wantsNitro = !locked && !ctrl.drift && ctrl.nitro && r.nitro > 3 && r.speed > 14;
    r.isBoosting = wantsNitro;
    r.brakeInput = accelInput < 0 && r.speed > 4;
    if (r.isBoosting) r.nitro = Math.max(0, r.nitro - NITRO_RATE * st.nitroBurnMult * dt);

    const boosting = r.isBoosting || r.padBoostTimer > 0 || r.miniTurboTimer > 0 || superActive;
    const topSpeed = (superActive ? 88 * effBoost : (boosting ? 80 * effBoost : 58)) * st.topSpeedMult * slowFactor;
    if (accelInput > 0 || boosting) r.speed += (superActive ? 78 * effBoost : (boosting ? 70 : 34)) * st.accelMult * slowFactor * dt;
    else if (accelInput < 0) r.speed -= 42 * dt;
    else r.speed -= r.speed * 0.65 * dt;
    if (r.speed > topSpeed) r.speed = THREE.MathUtils.lerp(r.speed, topSpeed, Math.min(1, dt * 4.5));
    r.speed = THREE.MathUtils.clamp(r.speed, 12, superActive ? 156 : Math.min(156, 86 * st.topSpeedMult * effBoost));

    // Full drift + mini-turbo support seamlessly on the twisting upper road!
    const canDriftJd = !locked && !r.isBoosting && r.frozenTimer <= 0 && ctrl.drift && r.speed > 22;
    if (canDriftJd) {
      if (!r.isDrifting && Math.abs(steerInput) > 0.08) {
        r.isDrifting = true;
        r.driftDir = Math.sign(steerInput);
        r.driftCharge = 0;
        r.driftTier = 0;
      }
      if (r.isDrifting) {
        const carving = (steerInput * r.driftDir) > 0.1;
        r.driftCharge += (carving ? 1.55 : 0.95) * (st.driftChargeMult || 1) * dt;
        r.nitro = Math.min(100, r.nitro + NITRO_RATE * dt);
        if (r.driftCharge >= DRIFT_TIER3_TIME) r.driftTier = 3;
        else if (r.driftCharge >= DRIFT_TIER2_TIME) r.driftTier = 2;
        else if (r.driftCharge >= DRIFT_TIER1_TIME) r.driftTier = 1;
        r.driftSlip = THREE.MathUtils.lerp(r.driftSlip, r.driftDir * 0.32 + steerInput * 0.12, Math.min(1, dt * 8.5));
      }
    } else {
      if (r.isDrifting && r.driftTier > 0 && r.speed > 24) {
        const durs = [0, 0.95, 1.55, 2.25];
        r.miniTurboTimer = Math.max(r.miniTurboTimer, durs[r.driftTier]);
        sound.playBoostBlast(r.driftTier === 1);
      }
      r.isDrifting = false;
      r.driftDir = 0;
      r.driftCharge = 0;
      r.driftTier = 0;
      r.driftSlip = THREE.MathUtils.lerp(r.driftSlip, 0, Math.min(1, dt * 11));
    }

    r.steerAngle = THREE.MathUtils.lerp(r.steerAngle, steerInput, Math.min(1, dt * 11));
    const jf = sampleJumpDeckFrame(r.activeJumpDeckIdx, r.jdU);
    const turnR = r.isDrifting ? (r.driftDir * 0.74 + steerInput * 0.78) : (steerInput * 1.24);
    r.relYaw += turnR * st.steerMult * dt;
    const cosY = Math.cos(r.relYaw);
    const sinY = Math.sin(r.relYaw);
    const ds = r.speed * cosY * dt;
    const dLat = r.speed * sinY * dt;
    r.relYaw -= jf.curvature * ds;
    r.relYaw = THREE.MathUtils.clamp(r.relYaw, -0.95, 0.95);
    r.jdLat += dLat;
    r.jdU += ds / jd.length;
  } else {
    // AI (or Phantom Warp autopilot) drives smoothly along the twisting upper shorter track
    const diffScale = _getActiveDifficultyScale();
    const targetSpd = (r.phantomTimer > 0 ? 86 * st.topSpeedMult : (r.aiBaseSpeed || 54) * diffScale * (0.65 + st.topSpeedMult * 0.35)) * slowFactor;
    r.speed = THREE.MathUtils.lerp(r.speed, targetSpd, Math.min(1, dt * 3));
    r.jdLat = THREE.MathUtils.lerp(r.jdLat, 0, Math.min(1, dt * 4));
    r.relYaw = 0;
    r.jdU += (r.speed * dt) / jd.length;
  }

  // Guardrails keep cars cleanly inside the twisting upper road (no abrupt drop-offs!)
  const jdHalfW = jd.width * 0.5 - 1.5;
  if (r.jdLat < -jdHalfW) {
    r.jdLat = -jdHalfW;
    if (r.relYaw < 0) r.relYaw = Math.min(0.10, -r.relYaw * 0.25);
    r.speed = applyDtFriction(r.speed, 0.95, dt);
  } else if (r.jdLat > jdHalfW) {
    r.jdLat = jdHalfW;
    if (r.relYaw > 0) r.relYaw = -Math.min(0.10, r.relYaw * 0.25);
    r.speed = applyDtFriction(r.speed, 0.95, dt);
  }

  // Sync approximate main-track u & totalProgress smoothly while crossing the shorter upper track!
  const prevApproxU = r.u;
  const mappedU = THREE.MathUtils.lerp(jd.entryU, jd.exitU, THREE.MathUtils.clamp(r.jdU, 0, 1));
  let dProg = mappedU - prevApproxU;
  if (dProg < -0.5) dProg += 1;
  if (dProg > 0 && dProg < 0.25) r.totalProgress += dProg;
  r.u = mappedU;

  const jfNow = sampleJumpDeckFrame(r.activeJumpDeckIdx, Math.min(1, r.jdU));
  const hoverY = (st.hoverHeight || 0) > 0 ? (st.hoverHeight + Math.sin(state.totalTime * 5.2 + (isLocalHumanRacer(r) ? 0 : 2)) * 0.14) : 0;
  const pos = jfNow.pos.clone()
    .addScaledVector(jfNow.right, r.jdLat)
    .addScaledVector(jfNow.up, 0.12 + hoverY + (r.hopHeight || 0));
  r.worldPos.copy(pos);
  r.visual.root.position.copy(pos);
  const trackQuat = makeTrackQuaternion(jfNow);
  const yawQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -(r.relYaw || 0) - (r.driftSlip || 0) + (r.spinAngle || 0));
  r.visual.root.quaternion.copy(trackQuat).multiply(yawQuat);

  r.visual.wheels.forEach((w) => { w.rotation.x += r.speed * dt * 2.3; });
  r.visual.frontWheelPivots.forEach((p) => { p.rotation.y = -r.steerAngle * 0.45; });
  const boosting = r.isBoosting || r.padBoostTimer > 0 || r.miniTurboTimer > 0 || r.phantomTimer > 0 || superActive;
  applyExhaustFlames(r, boosting, dt);
  r.visual.driftSparks.forEach((sp) => { sp.visible = r.isDrifting && r.driftTier > 0; });
  syncRacerStatusVisuals(r, dt);

  // Seamless flush merge back onto the main lower track — ZERO portal jump or airborne pop!
  if (r.jdU >= 0.985) {
    r.activeJumpDeckIdx = -1;
    r.jumpDeckCooldown = 0.95;
    r.u = jd.exitU;
    r.lat = THREE.MathUtils.clamp(r.jdLat, -(state.TRACK_WIDTH * 0.5 - 2.2), state.TRACK_WIDTH * 0.5 - 2.2);
    r.deckElev = 0;
    r.relYaw = THREE.MathUtils.clamp(r.relYaw * 0.5, -0.35, 0.35);
    updateRacerTransform(r, dt);
  }
  return true;
}

// Sample ANY Skinnier Shortcut / Side-Road Track (supports Phantom Portal AND Wormhole Multi-Side-Roads!)

// Dazzling Comic Screen-Edge Warp Flash (for Issue #3 Shortcut Portals & Issue #5 Space Portals!)


// Issue #5 Multi-Street Space Portal Teleporter: triggers cleanly at the departure portal curtain & de-stacks cars!
export function handleSegmentPortalWarp(r, prevU) {
  if (!state.currentCourse || !state.currentCourse.segments || state.currentCourse.segments.length <= 1) return false;
  const numSegs = state.currentCourse.segments.length;
  const prevWrapped = ((prevU % 1) + 1) % 1;
  const currWrapped = ((r.u % 1) + 1) % 1;
  const prevSeg = Math.floor(prevWrapped * numSegs) % numSegs;
  const segBoundary = (prevSeg + 1) / numSegs;
  const portalPlaneU = segBoundary - (1.8 / state.TRACK_SAMPLES);

  const currSeg = Math.floor(currWrapped * numSegs) % numSegs;
  const crossedBoundary = isForwardSegmentBoundaryCrossing(prevSeg, currSeg, numSegs, r.speed);
  if (r.speed < 0 && currSeg !== prevSeg) {
    r.u = prevSeg / numSegs + 0.004;
    r.speed = Math.max(0, r.speed);
    return false;
  }
  const crossedPortalPlane = prevWrapped < portalPlaneU && currWrapped >= portalPlaneU && (currWrapped - prevWrapped) < 0.12;
  if (!crossedBoundary && !crossedPortalPlane) return false;

  const newSeg = (prevSeg + 1) % numSegs;
  // Preserve exact overshoot past the portal plane so trailing cars NEVER stack on top of leaders!
  let overshoot = crossedPortalPlane
    ? Math.max(0, currWrapped - portalPlaneU)
    : Math.max(0, currWrapped - (newSeg / numSegs));
  overshoot = Math.min(overshoot, 0.015);

  // Determine which Choice Portal (LEFT vs RIGHT) the racer drove into!
  const choseRight = r.lat >= 0;
  const prevLatOffset = THREE.MathUtils.clamp((Math.abs(r.lat) - 7.35) * 0.45, -2.8, 2.8);

  // Snap cleanly past the arrival portal arch & curtain so camera never starts behind the portal!
  let destU = (newSeg / numSegs) + 0.011 + overshoot;
  const nextInfo = getRoadDeckInfo(destU);
  const aheadSplitInfo = getRoadDeckInfo(Math.min((newSeg + 1) / numSegs - 0.006, destU + 0.045));
  if (!isAnyHumanRacer(r)) r.aiSplitChoice = choseRight ? 1 : -1;

  let destLat;
  let destElev = 0;
  if (nextInfo.isSplit && nextInfo.rightDeck) {
    const targetDk = choseRight ? nextInfo.rightDeck : nextInfo.leftDeck;
    destLat = THREE.MathUtils.clamp(targetDk.center + prevLatOffset, targetDk.min + 2.6, targetDk.max - 2.6);
    destElev = targetDk.elev;
    if (!isAnyHumanRacer(r)) r.aiTargetLat = targetDk.center;
  } else if (aheadSplitInfo.isSplit && aheadSplitInfo.rightDeck) {
    // Emerge cleanly INSIDE the full-width arrival portal aligned with the chosen branch!
    destLat = THREE.MathUtils.clamp((choseRight ? 7.2 : -7.2) + prevLatOffset, -11.2, 11.2);
    destElev = 0;
    if (!isAnyHumanRacer(r)) r.aiTargetLat = choseRight ? aheadSplitInfo.rightDeck.center : aheadSplitInfo.leftDeck.center;
  } else {
    destLat = THREE.MathUtils.clamp((choseRight ? 4.5 : -4.5) + prevLatOffset, -10.8, 10.8);
    destElev = 0;
    if (!isAnyHumanRacer(r)) r.aiTargetLat = destLat;
  }

  // De-stack against any racer that JUST emerged from this arrival portal so solid cars NEVER spawn inside each other!
  const minSepU = 9.5 / Math.max(400, state.TRACK_LENGTH);
  for (let attempt = 0; attempt < 3; attempt++) {
    let blocked = false;
    for (const other of state.racers) {
      if (other === r || other.recoveryState !== 'none') continue;
      const oSeg = Math.floor((((other.u % 1) + 1) % 1) * numSegs) % numSegs;
      if (oSeg !== newSeg) continue;
      if (Math.abs(other.u - destU) < minSepU && Math.abs(other.lat - destLat) < 4.6) {
        blocked = true;
        // Shift sideways inside the chosen side if room, otherwise stagger slightly in u
        const sideMin = choseRight ? 2.4 : -11.2;
        const sideMax = choseRight ? 11.2 : -2.4;
        const altLat = other.lat >= destLat ? destLat - 4.8 : destLat + 4.8;
        if (altLat >= sideMin && altLat <= sideMax) {
          destLat = altLat;
        } else {
          destU = Math.min((newSeg + 1) / numSegs - 0.02, other.u + minSepU);
        }
      }
    }
    if (!blocked) break;
  }

  const warpProgressBonus = Math.max(0.004, computePortalWarpProgressBonus(currWrapped, destU));
  r.u = destU;
  r.prevU = destU;
  r.lat = destLat;
  r.prevLat = destLat;
  r.deckElev = destElev;
  r.totalProgress += warpProgressBonus;

  r.relYaw = 0;
  r.latVel = 0;
  r.isDrifting = false;
  r.driftTier = 0;
  r.driftCharge = 0;
  r.driftSlip = 0;
  r.speed = Math.max(r.speed, 54);
  updateRacerTransform(r, 0.016);
  if (r.prevWorldPos) r.prevWorldPos.copy(r.worldPos);

  if (isLocalHumanRacer(r)) {
    const flashColor = choseRight ? 'rgba(255, 234, 0, 0.72)' : 'rgba(0, 229, 255, 0.78)';
    if (r === getLocalPrimaryRacer()) triggerWarpFlash(flashColor, 'rgba(255, 0, 168, 0.92)');
    sound.playWarp();
    if (r === state.racers[1] && isLocal2P()) state.cameraShakeP2 = Math.max(state.cameraShakeP2, 0.28);
    else addCameraShake(r, 0.28);
    const secPair = state.currentCourse.sectorNames && state.currentCourse.sectorNames[newSeg];
    const secLabel = secPair ? secPair[choseRight ? 1 : 0] : `SECTOR ${newSeg + 1}`;
    const wasInv = Boolean(state.currentCourse.invertedSegments && state.currentCourse.invertedSegments.includes(prevSeg));
    const nowInv = Boolean(state.currentCourse.invertedSegments && state.currentCourse.invertedSegments.includes(newSeg));
    if (nowInv && !wasInv) {
      spawnComicBubble('UPSIDE DOWN!!', r.worldPos, 'action', 1.25);
      if (r === getLocalPrimaryRacer()) {
        showItemToast('✦ UPSIDE DOWN!', '#ff00a8', 2.2);
        setCaption('GRAVITY FLIP', `UPSIDE DOWN: ${secLabel}`, 2.4);
      }
    } else if (wasInv && !nowInv) {
      spawnComicBubble('RIGHT-SIDE UP!', r.worldPos, 'boost', 1.2);
      if (r === getLocalPrimaryRacer()) {
        showItemToast('✦ GRAVITY NORMAL!', '#00e5ff', 2.0);
        setCaption('GRAVITY NORMAL', secLabel, 2.2);
      }
    } else {
      spawnComicBubble('HYPER-WARP!', r.worldPos, 'boost', 1.18);
      if (r === getLocalPrimaryRacer()) {
        showItemToast(`✦ ${secLabel}`, choseRight ? '#ffea00' : '#00e5ff', 2.0);
        setCaption('WARP', secLabel, 2.2);
      }
    }
    if (isLocal2P() && r === state.racers[1]) snapCameraToP2();
    else if (r === getLocalPrimaryRacer()) snapCameraToPlayer();
  } else {
    spawnComicBubble('WARP!', r.worldPos, 'action', 0.8);
  }
  return true;
}

// Shortcut Entry: supports Phantom Portal Shortcuts AND Wormhole Flush Skinnier Side-Road Shortcuts for P1 & P2!
export function checkShortcutEntry(r) {
  if (!isLocalHumanRacer(r) || !state.currentCourse || !state.shortcutTracks.length) return false;
  if (r.onShortcut || r.shortcutCooldown > 0 || r.recoveryState !== 'none') return false;
  const dir = r.dir || 1;
  const halfW = state.TRACK_WIDTH * 0.5;

  for (const scTrack of state.shortcutTracks) {
    const sc = scTrack.def;
    if (scTrack.mode === 'portal') {
      const pLat = sc.portalLat !== undefined ? sc.portalLat : 7.5;
      const startU = dir === 1 ? sc.entryU : sc.exitU;
      let du = Math.abs(r.u - startU);
      if (du > 0.5) du = 1 - du;
      if (du < 0.0028 && Math.abs(r.lat - pLat) < 4.0 && r.speed > 10) {
        r.onShortcut = true;
        r.activeShortcutIdx = scTrack.idx;
        r.scDir = dir;
        r.scU = dir === 1 ? 0.04 : 0.96;
        r.scLat = 0;
        r.relYaw = 0;
        r.isDrifting = false;
        r.driftTier = 0;
        r.driftCharge = 0;
        r.driftSlip = 0;
        r.speed = Math.max(r.speed, 56);

        const fUndir = sampleShortcutFrame(r.scU, 1, scTrack.idx);
        const fDir = sampleShortcutFrame(r.scU, r.scDir, scTrack.idx);
        r.worldPos.copy(fUndir.pos).addScaledVector(fUndir.up, 0.14);
        r.visual.root.position.copy(r.worldPos);
        r.visual.root.quaternion.copy(makeTrackQuaternion(fDir));

        triggerWarpFlash('rgba(0, 230, 118, 0.78)', 'rgba(0, 229, 255, 0.88)');
        sound.playWarp();
        spawnComicBubble('WARP SHORTCUT!', r.worldPos, 'action', 1.2);
        showItemToast('★ SHORTCUT!', '#00e676', 2.0);
        setCaption('SHORTCUT', 'HIT THE BOOST PADS', 2.2);
        snapCameraToShortcut(r);
        return true;
      }
    } else if (scTrack.mode === 'sideroad' && dir === 1) {
      // Seamless flush off-ramp onto the Skinnier Side Road with Gift Boxes!
      const side = sc.side || 1;
      const relU = ((r.u - sc.entryU + 1.5) % 1) - 0.5;
      if (relU > -0.013 && relU < 0.013 && (r.lat * side) > (halfW - 2.6) && r.speed > 10) {
        r.onShortcut = true;
        r.activeShortcutIdx = scTrack.idx;
        r.scDir = 1;
        r.scEntryU = r.u;
        r.scU = THREE.MathUtils.clamp((relU + 0.013) * 2.5, 0.015, 0.08);
        r.scLat = -side * 1.6;
        r.relYaw = THREE.MathUtils.clamp(r.relYaw * 0.45, -0.35, 0.35);
        r.isDrifting = false;
        r.driftTier = 0;
        r.driftCharge = 0;
        r.driftSlip = 0;
        r.speed = Math.max(r.speed, 54);

        sound.playHop();
        spawnComicBubble('SIDE ROAD!', r.worldPos, 'action', 1.15);
        showItemToast('★ SIDE ROAD!', '#00e676', 2.0);
        setCaption('SIDE ROAD', 'GRAB BONUS ITEMS', 2.2);
        return true;
      }
    }
  }
  return false;
}

// Natural Manual Driving on ANY Skinny Shortcut / Side-Road (supports P1 & P2!)
export function updateShortcutDriving(r, dt, ctrl) {
  if (!r.onShortcut || !state.shortcutTracks.length) return false;
  const scTrack = state.shortcutTracks[r.activeShortcutIdx || 0] || state.shortcutTracks[0];
  const scLen = scTrack.length || 1;
  const scHalfW = (scTrack.width || SHORTCUT_WIDTH) * 0.5;

  if (r.padBoostTimer > 0) r.padBoostTimer = Math.max(0, r.padBoostTimer - dt);
  if (r.miniTurboTimer > 0) r.miniTurboTimer = Math.max(0, r.miniTurboTimer - dt);
  if (r.padCooldown > 0) r.padCooldown = Math.max(0, r.padCooldown - dt);
  if (r.featureCooldown > 0) r.featureCooldown = Math.max(0, r.featureCooldown - dt);
  if (r.itemCooldown > 0) r.itemCooldown = Math.max(0, r.itemCooldown - dt);
  if (r.bumpCooldown > 0) r.bumpCooldown = Math.max(0, r.bumpCooldown - dt);
  if (r.lapCooldown > 0) r.lapCooldown = Math.max(0, r.lapCooldown - dt);
  if (r.crestCooldown > 0) r.crestCooldown = Math.max(0, r.crestCooldown - dt);
  if (r.jumpDeckCooldown > 0) r.jumpDeckCooldown = Math.max(0, r.jumpDeckCooldown - dt);
  if (r.shieldTimer > 0) r.shieldTimer = Math.max(0, r.shieldTimer - dt);
  if (r.frozenTimer > 0) r.frozenTimer = Math.max(0, r.frozenTimer - dt);
  if (r.phantomTimer > 0) r.phantomTimer = Math.max(0, r.phantomTimer - dt);
  if (r.magnetTimer > 0) r.magnetTimer = Math.max(0, r.magnetTimer - dt);
  if (r.magnetSlowTimer > 0) r.magnetSlowTimer = Math.max(0, r.magnetSlowTimer - dt);
  if (r.driftZoneCooldown > 0) r.driftZoneCooldown = Math.max(0, r.driftZoneCooldown - dt);
  if (r.blackHoleWarnTimer > 0) r.blackHoleWarnTimer = Math.max(0, r.blackHoleWarnTimer - dt);
  if (r.superOverdriveTimer > 0) {
    r.superOverdriveTimer = Math.max(0, r.superOverdriveTimer - dt);
  } else if (canChargeAbility(r)) {
    r.superCharge = Math.min(100, (r.superCharge || 0) + (r.isDrifting ? 10.0 : 5.5) * dt);
  }
  if (r.microStunTimer > 0) r.microStunTimer = Math.max(0, r.microStunTimer - dt);
  advanceImpactFeel(r, dt);
  if (r.hopTimer > 0) {
    r.hopTimer = Math.max(0, r.hopTimer - dt);
    r.hopHeight = Math.sin((1 - r.hopTimer / 0.21) * Math.PI) * 0.72;
  } else {
    r.hopHeight = 0;
  }

  const controlLocked = r.spinTimer > 0;
  const accelInput = controlLocked ? 0 : ((ctrl.up ? 1 : 0) - (ctrl.down ? 1 : 0));
  const steerInput = controlLocked ? 0 : ((ctrl.right ? 1 : 0) - (ctrl.left ? 1 : 0));
  const st = r.stats || { topSpeedMult: 1, accelMult: 1, steerMult: 1, driftChargeMult: 1, nitroBurnMult: 1 };

  // Sequential Nitro works cleanly on the skinny shortcut too!
  const NITRO_RATE = 26;
  const wantsNitro = !controlLocked && r.phantomTimer <= 0 && !r.isDrifting && !ctrl.drift && ctrl.nitro && r.nitro > 3 && r.speed > 14;
  r.isBoosting = wantsNitro;
  r.brakeInput = accelInput < 0 && r.speed > 4;
  if (r.isBoosting) r.nitro = Math.max(0, r.nitro - NITRO_RATE * st.nitroBurnMult * dt);

  const superActive = r.superOverdriveTimer > 0;
  const boosting = r.isBoosting || r.padBoostTimer > 0 || r.miniTurboTimer > 0 || r.phantomTimer > 0 || superActive;
  const slowFactor = superActive ? 1.0 : (r.spinTimer > 0 ? 0.22 : (r.microStunTimer > 0 ? 0.78 : (r.frozenTimer > 0 ? 0.28 : (r.magnetSlowTimer > 0 ? 0.48 : 1.0))));
  const effBoost = 1 + ((st.boostMult || 1) - 1) * 0.45;
  const topSpeed = (superActive ? 88 * effBoost : (r.phantomTimer > 0 ? 86 : (boosting ? 80 * effBoost : 58))) * st.topSpeedMult * slowFactor;
  if (accelInput > 0 || boosting) r.speed += (boosting ? 74 : 34) * st.accelMult * slowFactor * dt;
  else if (accelInput < 0) r.speed -= 42 * dt;
  else r.speed -= r.speed * 0.72 * dt;
  if (r.speed > topSpeed) r.speed = THREE.MathUtils.lerp(r.speed, topSpeed, Math.min(1, dt * 4.5));
  r.speed = THREE.MathUtils.clamp(r.speed, 8, superActive ? 156 : Math.min(156, 86 * st.topSpeedMult * effBoost));

  // Check Speed-Up Chevron Pads along THIS skinny shortcut track!
  if (r.padCooldown <= 0 && scTrack.boostPads) {
    for (const sp of scTrack.boostPads) {
      if (Math.abs(r.scU - sp.scU) < 0.055 && Math.abs(r.scLat - sp.lat) < 3.4) {
        r.padBoostTimer = 1.25;
        r.padCooldown = 0.55;
        r.nitro = Math.min(100, r.nitro + 22);
        if (canChargeAbility(r)) {
          r.superCharge = Math.min(100, (r.superCharge || 0) + 10);
        }
        r.speed = Math.max(r.speed, 80 * st.topSpeedMult);
        if (isLocalHumanRacer(r)) {
          sound.playBoostBlast(true);
          addCameraShake(r, 0.3);
          spawnComicBubble(Math.random() > 0.5 ? 'ZOOM!' : 'WHOOSH!', r.worldPos, 'boost', 1.05);
        }
        break;
      }
    }
  }

  r.steerAngle = THREE.MathUtils.lerp(r.steerAngle, steerInput, Math.min(1, dt * 11));
  const fDir = sampleShortcutFrame(r.scU, r.scDir, scTrack.idx);
  const fUndir = sampleShortcutFrame(r.scU, 1, scTrack.idx);

  if (r.phantomTimer > 0) {
    r.scLat = THREE.MathUtils.lerp(r.scLat, 0, Math.min(1, dt * 5));
    r.relYaw = THREE.MathUtils.lerp(r.relYaw, 0, Math.min(1, dt * 8));
    r.scU += ((r.speed * dt) / scLen) * r.scDir;
  } else {
    r.relYaw += steerInput * 1.24 * st.steerMult * dt;
    const cosY = Math.cos(r.relYaw);
    const sinY = Math.sin(r.relYaw);
    const ds = r.speed * cosY * dt;
    const dLat = (r.speed * sinY * dt) * r.scDir;

    r.relYaw -= fDir.curvature * ds;
    r.relYaw = THREE.MathUtils.clamp(r.relYaw, -1.05, 1.05);

    r.scLat += dLat;
    r.scU += (ds / scLen) * r.scDir;
  }

  // Place rocket-car visually on the skinny road deck (including hoverHeight, spinCore & status visuals!)
  const scHover = (st.hoverHeight || 0) > 0 ? (st.hoverHeight + Math.sin(state.totalTime * 5.2) * 0.14) : 0;
  const pos = fUndir.pos.clone()
    .addScaledVector(fUndir.right, r.scLat)
    .addScaledVector(fUndir.up, 0.14 + scHover + (r.hopHeight || 0));
  r.worldPos.copy(pos);
  r.visual.root.position.copy(pos);
  const trackQuat = makeTrackQuaternion(fDir);
  const yawQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -(r.relYaw || 0) + (r.spinAngle || 0));
  r.visual.root.quaternion.copy(trackQuat).multiply(yawQuat);
  syncRacerStatusVisuals(r, dt);

  r.visual.wheels.forEach((w) => { w.rotation.x += r.speed * dt * 2.3; });
  r.visual.frontWheelPivots.forEach((p) => { p.rotation.y = -r.steerAngle * 0.45; });
  applyExhaustFlames(r, boosting, dt);

  if (boosting && Math.random() < 0.7) {
    spawnKirbyParticle(pos.clone().add(new THREE.Vector3(0, 0.5, 0)), fDir.tan.clone().multiplyScalar(-12), superActive ? 'crimson' : 'yellow');
  }

  // Open unguarded skinny cliff edges -> real gravity airborne drop!
  if (Math.abs(r.scLat) > scHalfW + 0.55) {
    triggerAirborne(r, true, false);
    return true;
  }

  // Reached end of Shortcut -> either Portal Warp Out (Phantom) OR Seamless Flush Merge (Wormhole Side Roads!)
  const reachedExit = (r.scDir === 1 && r.scU >= 0.985) || (r.scDir === -1 && r.scU <= 0.015);
  if (reachedExit) {
    const sc = scTrack.def;
    r.onShortcut = false;
    r.shortcutCooldown = scTrack.mode === 'sideroad' ? 0.45 : 1.6;
    const baseExitU = r.scDir === 1 ? sc.exitU : sc.entryU;
    const exitFinalU = ((baseExitU + 0.008 * r.scDir) % 1 + 1) % 1;
    const skippedU = (scTrack.mode === 'sideroad' && Number.isFinite(r.scEntryU))
      ? (((exitFinalU - r.scEntryU) * r.scDir + 1) % 1)
      : Math.abs(sc.exitU - sc.entryU);
    r.u = exitFinalU;
    r.totalProgress += skippedU;

    if (scTrack.mode === 'portal') {
      r.lat = sc.portalLat !== undefined ? sc.portalLat : 7.5;
      r.relYaw = 0;
      updateRacerTransform(r, dt);
      triggerWarpFlash('rgba(0, 229, 255, 0.78)', 'rgba(0, 230, 118, 0.88)');
      sound.playWarp();
      spawnComicBubble('WARP OUT!', r.worldPos, 'boost', 1.15);
      if (isLocal2P() && r === state.racers[1]) snapCameraToP2(); else if (r === getLocalPrimaryRacer()) snapCameraToPlayer();
    } else {
      const side = sc.side || 1;
      r.lat = side * (state.TRACK_WIDTH * 0.5 - 3.6);
      r.relYaw = -side * 0.14;
      r.miniTurboTimer = Math.max(r.miniTurboTimer, 0.75);
      updateRacerTransform(r, dt);
      sound.playBoostBlast(true);
      spawnComicBubble('SHORTCUT MERGE!', r.worldPos, 'boost', 1.15);
    }
  }
  return true;
}

export function updateRacerTransform(r, dt) {
  if (r.recoveryState !== 'none' || r.onShortcut || r.activeJumpDeckIdx >= 0) return;
  const dir = r.dir || 1;
  const fUndir = sampleTrack(r.u);
  const fDir = sampleDirectedTrack(r.u, dir);
  const info = getRoadDeckInfo(r.u);
  let targetElev = info.leftDeck.elev;
  if (info.isSplit && r.lat > 0 && info.rightDeck) targetElev = info.rightDeck.elev;
  const drawnLat = r.lat + (r.visLat || 0) + (r.bumpVisLat || 0);
  const pipe = info.isSplit ? { elev: 0, bankAngle: 0, wallFrac: 0 } : getHalfPipeProfile(r.u, drawnLat);
  targetElev += pipe.elev;
  // Lock flush to the road surface on smooth ramps so fast cars NEVER sink through or float above the deck!
  const elevDelta = Math.abs(targetElev - (r.deckElev || 0));
  r.deckElev = (elevDelta > 1.25 && Math.abs(r.lat) < 2.2)
    ? THREE.MathUtils.lerp(r.deckElev || 0, targetElev, Math.min(1, dt * 22))
    : targetElev;

  const hoverH = (r.stats && r.stats.hoverHeight > 0)
    ? (r.stats.hoverHeight + Math.sin(state.totalTime * 5.2 + (isLocalHumanRacer(r) ? 0 : 1.7)) * 0.14)
    : 0;
  const pos = fUndir.pos.clone()
    .addScaledVector(fUndir.right, r.lat + (r.visLat || 0) + (r.bumpVisLat || 0))
    .addScaledVector(fUndir.tan, r.bumpVisAlong || 0)
    .addScaledVector(fUndir.up, 0.08 + r.deckElev + hoverH + (r.hopHeight || 0) + (r.airLift || 0) + (r.hitLift || 0));
  r.worldPos.copy(pos);
  // Bump offsets spring back to zero (~0.12 s), so contact looks like a shove, not a teleport
  if (r.bumpVisLat || r.bumpVisAlong) {
    const k = Math.exp(-dt * 16);
    r.bumpVisLat = Math.abs((r.bumpVisLat || 0) * k) < 0.002 ? 0 : (r.bumpVisLat || 0) * k;
    r.bumpVisAlong = Math.abs((r.bumpVisAlong || 0) * k) < 0.002 ? 0 : (r.bumpVisAlong || 0) * k;
  }

  const trackQuat = makeTrackQuaternion(fDir);
  const pipeBankRoll = -(pipe.bankAngle || 0) * dir;
  const pipeQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), pipeBankRoll);
  const stunJolt = (r.microStunTimer || 0) > 0 ? Math.sin(state.totalTime * 55) * 0.28 : 0;
  // Add smooth per-racer riftFlipOrbitAngle (0 -> PI) ONLY on the car currently spinning through the Rift!
  const visualYaw = -(r.relYaw || 0) - (r.driftSlip || 0) + (r.spinAngle || 0) + stunJolt + (r.riftFlipTimer > 0 ? r.riftFlipOrbitAngle : 0);
  const yawQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), visualYaw);
  const rollAmt = (r.steerAngle * 0.08) + ((r.driftSlip || 0) * 0.25);
  const rollQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), rollAmt);

  r.visual.root.position.copy(pos);
  r.visual.root.quaternion.copy(trackQuat).multiply(pipeQuat).multiply(yawQuat).multiply(rollQuat);
  // Updraft Canyon: pitch the nose along the flight arc (up on the climb, down on the descent)
  if (r.airPitch) r.visual.root.quaternion.multiply(_airPitchQuat.setFromAxisAngle(_xAxis, -r.airPitch));
  if (r.visual.gliderWings) r.visual.gliderWings.visible = (r.glideTimer || 0) > 0 || ((r.airLift || 0) > 0.5 && !(r.foundryJumpIdx >= 0));

  if (r.phantomTimer > 0) {
    r.visual.root.visible = true;
  } else if (r.invulnTimer > 0) {
    r.invulnTimer = Math.max(0, r.invulnTimer - dt);
    r.visual.root.visible = Math.floor(r.invulnTimer * 14) % 2 === 0;
    if (r.invulnTimer <= 0) r.visual.root.visible = true;
  }

  const wheelSpin = r.speed * dt * 2.2;
  r.visual.wheels.forEach((w) => { w.rotation.x += wheelSpin; });
  r.visual.frontWheelPivots.forEach((p) => { p.rotation.y = -r.steerAngle * 0.45; });

  const boosting = r.isBoosting || r.padBoostTimer > 0 || r.miniTurboTimer > 0 || r.phantomTimer > 0 || r.superOverdriveTimer > 0;
  applyExhaustFlames(r, boosting, dt);

  const showSparks = r.isDrifting && r.driftTier > 0;
  if (showSparks) {
    const tierColors = [PALETTE.cyan, PALETTE.yellow, PALETTE.crimson];
    r.visual.sparkMat.color.setHex(tierColors[Math.min(2, r.driftTier - 1)]);
    const sScale = (0.95 + r.driftTier * 0.5) * (0.85 + Math.random() * 0.32);
    r.visual.driftSparks.forEach((sp) => {
      sp.visible = true;
      sp.scale.set(sScale, sScale, sScale * 1.4);
      sp.rotation.z += dt * 18;
    });
  } else {
    r.visual.driftSparks.forEach((sp) => { sp.visible = false; });
  }

  // Tyre skid marks while drifting on the deck (one pair every SKID_MARK_SPACING units of travel)
  const grounded = (r.hopHeight || 0) < 0.25 && !((r.stats && r.stats.hoverHeight) > 0);
  if (r.isDrifting && grounded && r.speed > 18) {
    r.skidAccum = (r.skidAccum || 0) + r.speed * dt;
    if (r.skidAccum > SKID_MARK_SPACING) {
      r.skidAccum = 0;
      laySkidMarks(r, Math.min(1, (r.driftTier || 0) / 3));
    }
  } else {
    r.skidAccum = 0;
  }

  // Brake lights flare bright when the driver brakes
  if (r.visual.taillightMat) {
    const braking = Boolean(r.brakeInput);
    if (r.visual.brakeLit !== braking) {
      r.visual.brakeLit = braking;
      r.visual.taillightMat.color.setHex(braking ? 0xff5a7a : PALETTE.crimson);
    }
  }

  // Nitro exhaust trail behind rival cars (not your own: from the chase camera it would hide your car)
  if (boosting && !isLocalHumanRacer(r) && Math.random() < 0.4) {
    const back = fDir.tan.clone().multiplyScalar(-1);
    const trailPos = pos.clone().addScaledVector(back, 2.1).addScaledVector(fUndir.up, 0.55);
    spawnKirbyParticle(trailPos, back.multiplyScalar(9 + Math.random() * 5), 'krackle');
  }

  syncRacerStatusVisuals(r, dt);
}

export function checkBoostPads(r) {
  if (r.padCooldown > 0 || r.recoveryState !== 'none' || r.activeJumpDeckIdx >= 0) return;
  if ((r.airLift || 0) > 1.5) return; // flying over pads on an updraft
  const st = r.stats || { topSpeedMult: 1, boostMult: 1 };
  const dims = getCarCollisionDims(r);
  const isSeg = Boolean(state.currentCourse && state.currentCourse.segments && state.currentCourse.segments.length > 1);
  const numSegs = isSeg ? state.currentCourse.segments.length : 1;
  const rSeg = isSeg ? Math.floor((((r.u % 1) + 1) % 1) * numSegs) % numSegs : -1;
  for (const pad of state.boostPads) {
    if (isSeg) {
      const pSeg = Math.floor((((pad.u % 1) + 1) % 1) * numSegs) % numSegs;
      if (pSeg !== rSeg) continue;
    }
    let du = Math.abs(r.u - pad.u);
    if (!isSeg && du > 0.5) du = 1 - du;
    if (du < 0.006 && Math.abs(r.lat - pad.lat) < dims.halfW + 2.4) {
      r.padBoostTimer = 1.2;
      r.padCooldown = 0.42;
      r.nitro = Math.min(100, r.nitro + 22);
      if (canChargeAbility(r)) {
        r.superCharge = Math.min(100, (r.superCharge || 0) + 10);
      }
      const effB = 1 + ((st.boostMult || 1) - 1) * 0.45;
      r.speed = Math.max(r.speed, Math.min(156, 76 * st.topSpeedMult * effB));

      // Midnight Carnival: on-beat pad hits boost harder and chain into combos
      const beat = state.currentCourse && state.currentCourse.beat;
      if (beat) {
        // Contact registers a little before the pad centre; judge the beat at the centre crossing
        let toCentre = (pad.u - r.u) * (r.dir || 1);
        if (toCentre < -0.5) toCentre += 1;
        if (toCentre > 0.5) toCentre -= 1;
        const hitTime = state.raceElapsed + Math.max(0, toCentre * state.TRACK_LENGTH) / Math.max(10, Math.abs(r.speed));
        r.beatCombo = nextCombo(r.beatCombo || 0, r.lastBeatHit ?? -99, hitTime, beat);
        if (r.beatCombo > 0) {
          r.lastBeatHit = hitTime;
          const bonus = beatBonus(r.beatCombo);
          r.padBoostTimer += bonus.boostSec;
          r.nitro = Math.min(100, r.nitro + bonus.nitro);
          r.speed = Math.min(156, r.speed * bonus.speedMult);
          if (isLocalHumanRacer(r)) {
            sound.playBoostBlast(false);
            sound.playDriftTier(Math.min(3, r.beatCombo));
            addCameraShake(r, 0.4);
            spawnComicBubble(r.beatCombo > 1 ? `COMBO x${r.beatCombo}!` : 'ON BEAT!', r.worldPos, 'boost', 1.0 + Math.min(r.beatCombo, 4) * 0.05);
            setCaption('ON THE BEAT', r.beatCombo > 1 ? `COMBO x${r.beatCombo}` : 'BIGGER BOOST', 1.6);
          }
          break;
        }
      }

      if (isLocalHumanRacer(r)) {
        sound.playBoostBlast(true);
        addCameraShake(r, 0.32);
        const word = Math.random() > 0.5 ? 'ZOOM!' : 'WHOOSH!';
        spawnComicBubble(word, r.worldPos, 'boost', 1.05);
        setCaption('BOOST!', beat ? 'HIT THE NEXT ONE ON THE BEAT' : 'MAX THRUST', 2.0);
      } else {
        spawnComicBubble('ZOOM!', r.worldPos, 'boost', 0.85);
      }
      break;
    }
  }
}

export function updatePlayerPhysics(dt, ctrlKeys) {
  const primary = getLocalPrimaryRacer();
  if (primary) updateHumanRacerPhysics(primary, ctrlKeys, dt);
}

export function updateHumanRacerPhysics(r, ctrl, dt) {
  const isPrimaryLocal = r === getLocalPrimaryRacer();

  // Defensive NaN guards so state.player state can never corrupt or freeze
  if (!Number.isFinite(r.u)) r.u = 0;
  if (!Number.isFinite(r.lat)) r.lat = 0;
  if (!Number.isFinite(r.speed)) r.speed = 0;
  if (!Number.isFinite(r.latVel)) r.latVel = 0;
  if (!Number.isFinite(r.relYaw)) r.relYaw = 0;

  // Save pre-step state for swept anti-tunneling collision checks!
  r.prevU = r.u;
  r.prevLat = r.lat;
  if (r.prevWorldPos) r.prevWorldPos.copy(r.worldPos);

  if (updateRacerRiftFlip(r, dt)) return;
  if (updateFallAndRecovery(r, dt, ctrl)) return;
  if (updateJumpDeckDriving(r, dt, ctrl)) return;
  if (updateShortcutDriving(r, dt, ctrl)) return;
  const dir = r.dir || 1;
  if (r.lapCooldown > 0) r.lapCooldown = Math.max(0, r.lapCooldown - dt);
  if (r.crestCooldown > 0) r.crestCooldown = Math.max(0, r.crestCooldown - dt);
  if (r.jumpDeckCooldown > 0) r.jumpDeckCooldown = Math.max(0, r.jumpDeckCooldown - dt);

  // Status timers
  if (r.padBoostTimer > 0) r.padBoostTimer = Math.max(0, r.padBoostTimer - dt);
  if (r.miniTurboTimer > 0) r.miniTurboTimer = Math.max(0, r.miniTurboTimer - dt);
  if (r.padCooldown > 0) r.padCooldown = Math.max(0, r.padCooldown - dt);
  if (r.bumpCooldown > 0) r.bumpCooldown = Math.max(0, r.bumpCooldown - dt);
  if (r.itemCooldown > 0) r.itemCooldown = Math.max(0, r.itemCooldown - dt);
  if (r.shortcutCooldown > 0) r.shortcutCooldown = Math.max(0, r.shortcutCooldown - dt);
  if (r.shieldTimer > 0) r.shieldTimer = Math.max(0, r.shieldTimer - dt);
  if (r.frozenTimer > 0) r.frozenTimer = Math.max(0, r.frozenTimer - dt);
  if (r.phantomTimer > 0) r.phantomTimer = Math.max(0, r.phantomTimer - dt);
  if (r.magnetTimer > 0) r.magnetTimer = Math.max(0, r.magnetTimer - dt);
  if (r.magnetSlowTimer > 0) r.magnetSlowTimer = Math.max(0, r.magnetSlowTimer - dt);
  if (r.driftZoneCooldown > 0) r.driftZoneCooldown = Math.max(0, r.driftZoneCooldown - dt);
  if (r.blackHoleWarnTimer > 0) r.blackHoleWarnTimer = Math.max(0, r.blackHoleWarnTimer - dt);
  if (r.superOverdriveTimer > 0) {
    r.superOverdriveTimer = Math.max(0, r.superOverdriveTimer - dt);
  } else if (canChargeAbility(r)) {
    r.superCharge = Math.min(100, (r.superCharge || 0) + (r.isDrifting ? 10.0 : 5.5) * dt);
  }
  if (r.glideTimer > 0) r.glideTimer = Math.max(0, r.glideTimer - dt);
  if (r.microStunTimer > 0) r.microStunTimer = Math.max(0, r.microStunTimer - dt);
  if (r.grappleCooldown > 0) r.grappleCooldown = Math.max(0, r.grappleCooldown - dt);
  if (r.halfPipePumpTimer > 0) r.halfPipePumpTimer = Math.max(0, r.halfPipePumpTimer - dt);
  if (r.solarChargeTimer > 0) r.solarChargeTimer = Math.max(0, r.solarChargeTimer - dt);
  if (r.apexDriftBonusTimer > 0) r.apexDriftBonusTimer = Math.max(0, r.apexDriftBonusTimer - dt);

  advanceImpactFeel(r, dt);

  if (r.hopTimer > 0) {
    r.hopTimer = Math.max(0, r.hopTimer - dt);
    const hopFrac = 1 - (r.hopTimer / 0.21);
    r.hopHeight = Math.sin(hopFrac * Math.PI) * 0.72;
  } else {
    r.hopHeight = 0;
  }

  // PHANTOM WARP AUTOPILOT MODE (Invincible, Intangibles, Flies over Chasms!)
  if (r.phantomTimer > 0) {
    r.grappleActive = false;
    r.activeGrappleAnchor = null;
    const warpSpd = Math.min(126, 86 * (r.stats?.topSpeedMult || 1));
    r.speed = THREE.MathUtils.lerp(r.speed, warpSpd, Math.min(1, dt * 6));
    r.relYaw = THREE.MathUtils.lerp(r.relYaw, 0, Math.min(1, dt * 8));
    const info = getRoadDeckInfo(r.u);
    const targetLat = (info.isSplit && info.rightDeck)
      ? (r.lat >= 0 ? info.rightDeck.center : info.leftDeck.center)
      : 0;
    r.lat = THREE.MathUtils.lerp(r.lat, targetLat, Math.min(1, dt * 5));
    const ds = r.speed * dt;
    const du = (ds / state.TRACK_LENGTH) * dir;
    const prevU = r.u;
    r.u = ((r.u + du) % 1 + 1) % 1;
    r.totalProgress += ds / state.TRACK_LENGTH;
    handleSegmentPortalWarp(r, prevU);
    handlePlayerLapCrossing(r, prevU, ds);
    if (Math.random() < 0.8) {
      spawnKirbyParticle(r.worldPos.clone().add(new THREE.Vector3(0, 0.8, 0)), new THREE.Vector3(0, 2, 0), 'crimson');
    }
    updateRacerTransform(r, dt);
    return;
  }

  const phys = getCoursePhysics(state.currentCourse, r.u, r);
  const controlLocked = r.spinTimer > 0;
  const accelInput = controlLocked ? 0 : ((ctrl.up ? 1 : 0) - (ctrl.down ? 1 : 0));
  const steerInput = controlLocked ? 0 : ((ctrl.right ? 1 : 0) - (ctrl.left ? 1 : 0));

  const st = r.stats || { topSpeedMult: 1, accelMult: 1, steerMult: 1, driftChargeMult: 1, nitroBurnMult: 1 };

  // Event Horizon Black Hole Universal Time-Dilation Feedback Banner
  if (phys.zoneTag === 'TIME DILATION' && r.blackHoleWarnTimer <= 0) {
    r.blackHoleWarnTimer = 4.5;
    spawnComicBubble('TIME DILATION!', r.worldPos, 'action', 1.15);
    if (isPrimaryLocal) setCaption('TIME DILATION', 'EVERYONE SLOWED!', 2.2);
  }

  // =====================================================================
  // SEQUENTIAL 1:1 DRIFT-TO-NITRO SYSTEM (NEVER SIMULTANEOUS!)
  // =====================================================================
  const NITRO_RATE = 26;

  // Nitro can ONLY fire when NOT drifting!
  const wantsNitro = !controlLocked && !r.isDrifting && !ctrl.drift && ctrl.nitro && r.nitro > 3 && r.speed > 14;
  if (wantsNitro && !r.isBoosting) {
    sound.playBoostBlast(false);
    addCameraShake(r, 0.36);
    if (state.boostBubbleCooldown <= 0) {
      const word = Math.random() > 0.5 ? 'WHOOSH!' : 'ZOOM!';
      spawnComicBubble(word, r.worldPos, 'boost', 1.12);
      state.boostBubbleCooldown = 1.3;
    }
    if (isPrimaryLocal) setCaption('NITRO!', 'FULL THRUST', 2.0);
  }
  r.isBoosting = wantsNitro;
  r.brakeInput = accelInput < 0 && r.speed > 4;
  if (r.isBoosting) {
    r.nitro = Math.max(0, r.nitro - NITRO_RATE * st.nitroBurnMult * phys.nitroBurnMult * dt);
  }

  const superActive = r.superOverdriveTimer > 0;
  const boosting = r.isBoosting || r.padBoostTimer > 0 || r.miniTurboTimer > 0 || superActive;
  const slowFactor = superActive
    ? 1.0
    : (r.spinTimer > 0
      ? 0.22
      : (r.microStunTimer > 0
        ? 0.78
        : (r.frozenTimer > 0 ? 0.28 : (r.magnetSlowTimer > 0 ? 0.48 : 1.0))));
  const effBoost = 1 + ((st.boostMult || 1) - 1) * 0.45;
  const grappleNoSlow = r.grappleActive ? 58 : 52;
  let topSpeed = (superActive ? (88 * effBoost) : (boosting ? (80 * effBoost) : (r.isDrifting ? grappleNoSlow : 56)))
    * st.topSpeedMult * phys.baseSpeedMult * slowFactor + (r.trackBoostBonus || 0);
  // Maelstrom: real grade physics (gravity along the road; climbs shrink the cap, descents raise it)
  const maelInfo = getMaelstromInfo(r);
  const maelGrade = maelInfo ? maelInfo.grade : 0;
  if (maelInfo) {
    const ge = gradeEffects(maelInfo.def, maelGrade);
    topSpeed = topSpeed * ge.topSpeedMult + ge.topSpeedAdd;
    if (r.superOverdriveTimer <= 0) r.speed += ge.accel * dt;
  }
  const speedBeforeThrottle = r.speed;
  const accelRate = (superActive ? (78 * effBoost) : (boosting ? (68 * effBoost) : 32)) * st.accelMult * slowFactor;
  r.trackBoostBonus = Math.max(0, (r.trackBoostBonus || 0) - 24 * dt);
  const flying = inTetheredFlight(r);
  if (flying) r.brakeInput = false;

  if (flying) {
    // In the air: momentum only (see inTetheredFlight)
  } else if (accelInput > 0 || boosting) {
    r.speed += accelRate * dt;
  } else if (accelInput < 0) {
    r.speed -= 42 * dt;
  } else {
    r.speed -= r.speed * 0.78 * dt;
  }
  if (!flying && r.speed > topSpeed) {
    // On the Maelstrom climb, carried speed bleeds off physically instead of snapping to the cap
    if (maelInfo && maelGrade > 0.04) {
      r.speed = speedBeforeThrottle > topSpeed ? climbBleed(maelInfo.def, speedBeforeThrottle, topSpeed, dt) : topSpeed;
    } else {
      r.speed = THREE.MathUtils.lerp(r.speed, topSpeed, Math.min(1, dt * 4.5));
    }
  }
  const maxCap = superActive ? 156 : Math.min(156, 86 * st.topSpeedMult * effBoost * Math.max(1.0, phys.baseSpeedMult));
  r.speed = THREE.MathUtils.clamp(r.speed, -14, maxCap);

  // Drift can ONLY run when NOT actively firing Nitro (strictly sequential!)
  const canHoldDrift = !controlLocked && !r.isBoosting && r.frozenTimer <= 0 && ctrl.drift && r.speed > 22 && (r.airLift || 0) < 0.5;
  const f = sampleDirectedTrack(r.u, dir);
  const deckInfoPre = getRoadDeckInfo(r.u);
  const pipe = deckInfoPre.isSplit ? { depth: 0, elev: 0, slope: 0, bankAngle: 0, wallFrac: 0 } : getHalfPipeProfile(r.u, r.lat);
  r.halfPipeWall = pipe.wallFrac;

  // Check Asteroid Slalom Planetary Gravity-Assist Drift Apex!
  let planetAssistSide = 0;
  if (state.currentCourse?.hasPlanetGravityApex && state.courseFeatures.driftZones.length) {
    for (const dz of state.courseFeatures.driftZones) {
      if (r.u >= dz.start && r.u <= dz.end) {
        planetAssistSide = dz.side;
        break;
      }
    }
  }

  // Check Gotham Bat-Grapple Apex Anchor!
  let activeGrapple = null;
  if (state.courseFeatures.grappleAnchors.length) {
    for (const ga of state.courseFeatures.grappleAnchors) {
      if (r.u >= ga.start && r.u <= ga.end) {
        activeGrapple = ga;
        break;
      }
    }
  }

  if (canHoldDrift) {
    if (!r.isDrifting && Math.abs(steerInput) > 0.08) {
      r.isDrifting = true;
      r.driftDir = Math.sign(steerInput);
      r.driftCharge = 0;
      r.driftTier = 0;
      if (state.driftBubbleCooldown <= 0) {
        spawnComicBubble('SKREEE!', r.worldPos, 'drift', 0.94);
        state.driftBubbleCooldown = 1.6;
      }
    }
    if (r.isDrifting) {
      const carvingIntoTurn = (steerInput * r.driftDir) > 0.1;
      const pipeWallBonus = pipe.wallFrac > 0.42 ? 1.55 : 1.0;
      const planetBonus = planetAssistSide !== 0 ? 1.45 : 1.0;
      const chargeRate = (carvingIntoTurn ? 1.55 : 0.95) * st.driftChargeMult * phys.driftChargeMult * pipeWallBonus * planetBonus;
      r.driftCharge += chargeRate * dt;

      // EXACT 1:1 equal time drifting -> equal time Nitro refill (amplified by Half-Pipe walls!)
      r.nitro = Math.min(100, r.nitro + NITRO_RATE * (pipe.wallFrac > 0.5 ? 1.25 : 1.0) * dt);

      const prevTier = r.driftTier;
      if (r.driftCharge >= DRIFT_TIER3_TIME) r.driftTier = 3;
      else if (r.driftCharge >= DRIFT_TIER2_TIME) r.driftTier = 2;
      else if (r.driftCharge >= DRIFT_TIER1_TIME) r.driftTier = 1;

      if (r.driftTier > prevTier) {
        sound.playDriftTier(r.driftTier);
        if (r.driftTier === 3) {
          spawnComicBubble(pipe.wallFrac > 0.45 ? 'HALF-PIPE MAX!' : 'MAX DRIFT!', r.worldPos, 'action', 0.98);
        }
      }

      const targetSlip = ((r.driftDir * 0.34) + (steerInput * 0.12)) * phys.driftSlipMult;
      r.driftSlip = THREE.MathUtils.lerp(r.driftSlip, targetSlip, Math.min(1, dt * (phys.iceSlide ? 5.6 : 8.5)));
    }
  } else {
    if (r.isDrifting && r.driftTier > 0 && r.speed > 24) {
      const tiers = [
        null,
        { dur: 0.95, spd: 68, word: 'ZOOM!', style: 'boost', cap: 'MINI-TURBO' },
        { dur: 1.55, spd: 75, word: 'SUPER ZOOM!', style: 'action', cap: 'SUPER TURBO!' },
        { dur: 2.25, spd: 83, word: 'ULTRA KRAK!', style: 'impact', cap: 'ULTRA TURBO!!' }
      ];
      const mt = tiers[r.driftTier];
      const bonusDur = (r.grappleActive || planetAssistSide !== 0) ? 0.45 : 0;
      r.miniTurboTimer = Math.max(r.miniTurboTimer, mt.dur + bonusDur);
      r.speed = Math.max(r.speed, mt.spd * st.topSpeedMult);
      sound.playBoostBlast(r.driftTier === 1);
      addCameraShake(r, 0.22 + r.driftTier * 0.13);
      const customWord = r.grappleActive ? 'GRAPPLE WHIP!' : (planetAssistSide !== 0 ? 'ORBIT SLING!' : mt.word);
      spawnComicBubble(customWord, r.worldPos, mt.style, 0.96 + r.driftTier * 0.12);
      setCaption(mt.cap, 'PRESS [SHIFT] FOR NITRO', 2.0);
    }
    r.isDrifting = false;
    r.driftDir = 0;
    r.driftCharge = 0;
    r.driftTier = 0;
    r.driftSlip = THREE.MathUtils.lerp(r.driftSlip, 0, Math.min(1, dt * (phys.iceSlide ? 7.2 : 11)));
  }

  // Gotham Bat-Grapple Engagement State
  const wasGrappling = r.grappleActive;
  r.grappleActive = Boolean(activeGrapple && r.isDrifting);
  r.activeGrappleAnchor = r.grappleActive ? activeGrapple : null;
  if (r.grappleActive && !wasGrappling && r.grappleCooldown <= 0) {
    r.grappleCooldown = 1.6;
    sound.playHop();
    spawnComicBubble('BAT-GRAPPLE!', r.worldPos, 'action', 1.08);
    setCaption('GRAPPLE LOCK', 'RELEASE DRIFT TO SLINGSHOT', 2.0);
  }

  // =====================================================================
  // TRUE MANUAL STEERING (SUPPORTS FORWARD +1, REVERSED -1 & TRACK FORCES!)
  // =====================================================================
  r.steerAngle = THREE.MathUtils.lerp(r.steerAngle, steerInput, Math.min(1, dt * 11));

  const speedTurnScale = Math.min(1, Math.abs(r.speed) / 16);
  const revSign = r.speed >= -0.5 ? 1 : -1;
  const grappleTurnMult = r.grappleActive ? 1.45 : 1.0;
  const planetTurnMult = (r.isDrifting && planetAssistSide !== 0) ? 1.35 : 1.0;
  const turnRate = (r.isDrifting
    ? (r.driftDir * 0.74 + steerInput * 0.78) * speedTurnScale * grappleTurnMult * planetTurnMult
    : steerInput * 1.24 * speedTurnScale * revSign) * st.steerMult * phys.steerMult;

  r.relYaw += turnRate * dt;

  // Gotham Bat-Grapple pulls car cleanly toward inside apex pylon!
  if (r.grappleActive && activeGrapple) {
    r.lat += activeGrapple.side * 6.5 * dt;
  }
  // Asteroid Slalom Planetary Gravity-Assist pulls drifting car gently toward planet apex!
  if (r.isDrifting && planetAssistSide !== 0) {
    r.lat += planetAssistSide * 5.2 * dt;
  }

  const cosYaw = Math.cos(r.relYaw);
  const sinYaw = Math.sin(r.relYaw);
  const ds = r.speed * cosYaw * dt;
  // r.lat is stored in undirected track frame; moving in +dirRight = dir * fUndir.right
  const dLat = (r.speed * sinYaw * dt) * dir;

  r.relYaw -= f.curvature * ds;
  // Maelstrom: the banked funnel carries you round the turn (the pull then drags you inward)
  if (maelInfo && maelInfo.funnelP >= 0) r.relYaw += f.curvature * ds * funnelHold(maelInfo.def, r.u);
  r.relYaw = THREE.MathUtils.clamp(r.relYaw, -1.15, 1.15);

  // Just rescued onto a split branch and not steering: gently hold the middle of that branch so
  // the car follows the branch's curve instead of drifting off into the chasm
  if ((r.rescueAssistTimer || 0) > 0) {
    r.rescueAssistTimer -= dt;
    const deckNow = getRoadDeckInfo(r.u);
    if (deckNow.isSplit && deckNow.rightDeck && Math.abs(steerInput) < 0.15 && !r.isDrifting) {
      const deck = r.lat >= (deckNow.leftDeck.max + deckNow.rightDeck.min) * 0.5 ? deckNow.rightDeck : deckNow.leftDeck;
      const wantYaw = dir * THREE.MathUtils.clamp((deck.center - r.lat) * 0.09, -0.3, 0.3);
      r.relYaw = THREE.MathUtils.lerp(r.relYaw, wantYaw, Math.min(1, dt * 5));
    }
  }

  r.latVel = r.speed * sinYaw * dir;
  r.lat += dLat;

  // FORTRESS OF SOLITUDE: GLACIER SNOWBOARD HALF-PIPE CARVING & GRAVITY-FEED PUMP!
  if (pipe.depth > 0.05) {
    const pipePull = -Math.sin(pipe.bankAngle) * 24.0;
    r.lat += pipePull * dt;
    const elevDrop = (r.prevPipeElev || 0) - pipe.elev;
    if (shouldPumpHalfPipe(r.prevPipeElev || 0, pipe.elev, dt, r.speed)) {
      // Carving DOWN from high snowy half-pipe wall converts height into forward pump speed!
      r.speed = Math.min(maxCap, r.speed + elevDrop * 7.5);
      r.nitro = Math.min(100, r.nitro + elevDrop * 3.2);
      r.halfPipePumpTimer = 0.45;
    }
    r.prevPipeElev = pipe.elev;
  } else {
    r.prevPipeElev = 0;
  }

  // ATLANTIS HYDRO-TUBE: CONTINUOUS FLOWING WATER CURRENTS (Edge-Safe Taper so it NEVER traps you in a corner!)
  if (state.courseFeatures.riptideZones.length && r.superOverdriveTimer <= 0) {
    for (const rz of state.courseFeatures.riptideZones) {
      if (r.u >= rz.start && r.u <= rz.end) {
        const rawPush = rz.dir * rz.strength * (0.78 + 0.22 * Math.sin(state.totalTime * 2.1 + r.u * 18));
        const pushingTowardWall = Math.sign(rawPush) === Math.sign(r.lat);
        const edgeFade = pushingTowardWall ? (1 - smoothstep01((Math.abs(r.lat) - 4.8) / 5.2)) : 1.0;
        const wavePush = rawPush * edgeFade;
        r.lat += wavePush * dt;
        // Surfing diagonally WITH the water current grants a smooth Hydro-Surf Nitro bonus!
        if (Math.sign(r.latVel) === Math.sign(rawPush) && Math.abs(r.latVel) > 5.0) {
          r.trackBoostBonus = Math.max(r.trackBoostBonus || 0, 10);
          r.nitro = Math.min(100, r.nitro + 16 * dt);
        }
        break;
      }
    }
  }

  // SKY-SPIRE: GENTLE HIGH-ALTITUDE CANYON CROSSWINDS (Edge-Safe Taper so it NEVER pins you against a corner!)
  if (state.courseFeatures.windZones.length && r.superOverdriveTimer <= 0) {
    for (const wz of state.courseFeatures.windZones) {
      if (r.u >= wz.start && r.u <= wz.end) {
        const pushingTowardWall = Math.sign(wz.currentForce) === Math.sign(r.lat);
        const edgeFade = pushingTowardWall ? (1 - smoothstep01((Math.abs(r.lat) - 4.8) / 5.2)) : 1.0;
        r.lat += wz.currentForce * edgeFade * dt;
        break;
      }
    }
  }

  // MAELSTROM: the whirlpool drags you toward the drain lip; the high line pays, the lip bleeds speed
  if (maelInfo && maelInfo.funnelP >= 0) {
    applyVortexPull(r, dt);
    if (r.isDrifting) r.driftCharge += 0.35 * dt; // drifting round the spiral charges faster
    applyFunnelBands(r, getMaelstromInfo(r), dt, (rr) => {
      if (isLocalHumanRacer(rr)) {
        sound.playImpact(0.35);
        spawnComicBubble('DRAIN LIP!', rr.worldPos, 'impact', 0.8);
      }
    });
  } else if (r.maelBand) {
    r.maelBand = 'none';
  }

  // THEMYSCIRA SEAMLESS TWISTING UPPER TRACK ENTRY (Flush alignment, ZERO jump or portal physics change!)
  if (state.courseFeatures.jumpDecks.length && r.jumpDeckCooldown <= 0 && dir === 1) {
    for (const jd of state.courseFeatures.jumpDecks) {
      const relU = ((r.u - jd.entryU + 1.5) % 1) - 0.5;
      if (relU > -0.004 && relU < 0.008 && Math.abs(r.lat) < jd.width * 0.46 && r.speed > 14) {
        r.activeJumpDeckIdx = jd.idx;
        r.jdU = THREE.MathUtils.clamp((relU + 0.004) * 3.0, 0.015, 0.05);
        r.jdLat = THREE.MathUtils.clamp(r.lat, -(jd.width * 0.42), jd.width * 0.42);
        r.relYaw = THREE.MathUtils.clamp(r.relYaw * 0.6, -0.45, 0.45);
        return;
      }
    }
  }

  // Check Cosmic Side-Flush Shortcut Entry BEFORE cliff edge check!
  if (checkShortcutEntry(r)) return;

  // =====================================================================
  // REAL CREST AIRTIME PHYSICS!
  // =====================================================================
  if (state.currentCourse && state.currentCourse.allowCrestAirtime && f.up.y > 0.65 && r.crestCooldown <= 0 && r.speed > 44 && f.vertCurv < -0.0045) {
    const crestAccel = r.speed * r.speed * (-f.vertCurv);
    if (crestAccel > 38) {
      triggerAirborne(r, false, true);
      return;
    }
  }

  // =====================================================================
  // SPLIT-TRACK DECKS, SOLID PORTAL DIVIDERS & EXACT-WIDTH GUARDRAILS
  // =====================================================================
  const deckInfo = getRoadDeckInfo(r.u);
  const carDims = getCarCollisionDims(r);
  const carHalfW = carDims.halfW + 0.15;

  deflectPortalDividers(r, carHalfW);

  function handleRailBounce(edgeLat, sideSign) {
    r.lat = edgeLat;
    const intoWall = (r.relYaw * dir) * sideSign > 0;
    const impactForce = Math.abs(r.latVel) / 14;
    if (intoWall) {
      r.relYaw = -sideSign * dir * Math.min(0.10, Math.abs(r.relYaw) * 0.2);
    }
    r.speed = applyDtFriction(r.speed, r.shieldTimer > 0 ? 0.99 : phys.railBounceMult, dt);
    if (r.bumpCooldown <= 0 && impactForce > 0.55) {
      r.bumpCooldown = 0.75;
      addCameraShake(r, 0.35);
      sound.playImpact(0.55);
      // Only a real smack gets a bubble (small): light wall touches stay quiet so the view stays clear
      if (impactForce > 1.1) spawnComicBubble('SCRAPE!', r.worldPos, 'impact', 0.62);
    }
  }

  if (deckInfo.isSplit && deckInfo.rightDeck) {
    const ld = deckInfo.leftDeck;
    const rd = deckInfo.rightDeck;

    if (deckInfo.hasGap && r.lat > (ld.max + 0.55) && r.lat < (rd.min - 0.55)) {
      triggerAirborne(r, false);
      return;
    }
    if (r.lat < ld.min + carHalfW) {
      if (ld.hasLeftRail) handleRailBounce(ld.min + carHalfW, -1);
      else if (r.lat < ld.min - 0.55) { triggerAirborne(r, false); return; }
    }
    if (r.lat > rd.max - carHalfW) {
      if (rd.hasRightRail) handleRailBounce(rd.max - carHalfW, 1);
      else if (r.lat > rd.max + 0.55) { triggerAirborne(r, false); return; }
    }
  } else {
    const dk = deckInfo.leftDeck;
    if (r.lat < dk.min + carHalfW) {
      if (dk.hasLeftRail) handleRailBounce(dk.min + carHalfW, -1);
      else if (r.lat < dk.min - 0.55) { triggerAirborne(r, false); return; }
    } else if (r.lat > dk.max - carHalfW) {
      if (dk.hasRightRail) handleRailBounce(dk.max - carHalfW, 1);
      else if (r.lat > dk.max + 0.55) { triggerAirborne(r, false); return; }
    }
  }

  // Advance along track spline in THIS racer's active direction (r.dir: +1 or -1)
  const du = (ds / state.TRACK_LENGTH) * dir;
  const prevU = r.u;
  r.u = ((r.u + du) % 1 + 1) % 1;
  r.totalProgress += ds / state.TRACK_LENGTH;

  const warped = handleSegmentPortalWarp(r, prevU);
  handlePlayerLapCrossing(r, prevU, ds);
  if (warped) return;
  checkBoostPads(r);

  const carForward = f.tan.clone().multiplyScalar(cosYaw).addScaledVector(f.right, sinYaw);
  const carRight = f.right.clone().multiplyScalar(cosYaw).addScaledVector(f.tan, -sinYaw);

  if (boosting) {
    // Exhaust used to spawn 2 particles EVERY frame (240/s at 120 FPS) aimed straight back at the chase
    // camera, burying the player's own car. Now time-based (~36/s at any frame rate) and splayed outward.
    const backDir = carForward.clone().multiplyScalar(-6);
    const exhaustBase = r.worldPos.clone()
      .addScaledVector(carForward, -3.1)
      .addScaledVector(f.up, 0.72);
    const colors = ['krackle', 'yellow', 'crimson'];
    for (let k = 0; k < 2; k++) {
      if (Math.random() > Math.min(1, dt * 18)) continue;
      const sideDir = backDir.clone().addScaledVector(carRight, (k === 0 ? -1 : 1) * 3.5);
      const jitter = new THREE.Vector3(
        (Math.random() - 0.5) * 2.0,
        (Math.random() - 0.5) * 1.0,
        (Math.random() - 0.5) * 2.0
      );
      spawnKirbyParticle(
        exhaustBase.clone().addScaledVector(carRight, (k === 0 ? -0.6 : 0.6)).add(jitter.clone().multiplyScalar(0.35)),
        sideDir.add(jitter.multiplyScalar(2.2)),
        colors[Math.floor(Math.random() * colors.length)]
      );
    }
  } else if (r.isDrifting && Math.random() < Math.min(1, dt * 45)) {
    const rearPos = r.worldPos.clone()
      .addScaledVector(carForward, -1.8)
      .addScaledVector(carRight, (Math.random() > 0.5 ? 1.15 : -1.15))
      .addScaledVector(f.up, 0.25);
    const sparkKind = r.driftTier === 3 ? 'crimson' : (r.driftTier === 2 ? 'yellow' : (r.driftTier === 1 ? 'krackle' : 'smoke'));
    spawnKirbyParticle(
      rearPos,
      f.up.clone().multiplyScalar(2.4).addScaledVector(carForward, -5),
      sparkKind
    );
  }

  // Speed Force Escalating Lightning Aura around the Car (intensifies from Flow x1 -> x5!)
  if (r.lightningChain > 0 && Math.random() < (0.28 + r.lightningChain * 0.16)) {
    const sparkCount = r.lightningChain >= 4 ? 2 : 1;
    for (let k = 0; k < sparkCount; k++) {
      const sideOff = (Math.random() - 0.5) * (2.6 + r.lightningChain * 0.4);
      const sparkPos = r.worldPos.clone()
        .addScaledVector(carRight, sideOff)
        .addScaledVector(carForward, -0.6 - Math.random() * 2.2)
        .addScaledVector(f.up, 0.5 + Math.random() * 1.1);
      const sparkVel = carForward.clone().multiplyScalar(-9 - r.lightningChain * 2.2)
        .addScaledVector(f.up, 1.5 + Math.random() * 2.5);
      spawnKirbyParticle(sparkPos, sparkVel, (r.lightningChain >= 3 && Math.random() > 0.45) ? 'krackle' : 'yellow');
    }
  }

  updateRacerTransform(r, dt);
}

// Shared finish-line crossing helper supporting custom course.finishU (fixes Galactic Warpway finishing at a real Checkered Finish Line!)

// Update Interactive Signature Track Features (Atlantis Currents, Themyscira Jump Ramps, Apokolips Geysers, Speed Force Gates!)
const _airPitchQuat = new THREE.Quaternion();
const _xAxis = new THREE.Vector3(1, 0, 0);

const THERMAL_EVENTS = {
  onEnter(r) {
    if (isLocalHumanRacer(r)) {
      sound.playHop();
      sound.playBoostBlast(true);
      spawnComicBubble('UPDRAFT!', r.worldPos, 'boost', 1.0);
    }
  },
  onRing(r, got, total) {
    if (isLocalHumanRacer(r)) {
      sound.playDriftTier(Math.min(3, got));
      spawnComicBubble(`RING ${got}/${total}`, r.worldPos, 'action', 0.85);
    }
  },
  onPerfect(r) {
    if (isLocalHumanRacer(r)) {
      sound.playBoostBlast(false);
      spawnComicBubble('PERFECT GLIDE!', r.worldPos, 'boost', 1.15);
      setCaption('PERFECT GLIDE', 'ALL RINGS • NITRO REFILL', 2.0);
    }
  },
};

export function updateCourseFeatures(dt, time) {
  // 0a. Updraft Canyon wind columns + rings
  updateThermals(dt, time);
  updateMaelstrom(dt);
  updateFoundry(dt);
  updateDreadnought(dt);
  updateRooftops(dt);

  // 0b. Monorail Junction train (horn + caption on departure for players near the straight)
  if (updateMonorail(dt, time) && state.racers.some((r) => isNearMonorail(r))) {
    sound.playTone(311.1, 0.55, 'sawtooth', 0.07);
    sound.playTone(370, 0.55, 'sawtooth', 0.07);
    setCaption('MONORAIL', 'TRAIN DEPARTING • LEFT LANE ◄', 2.2);
  }

  // 0. Clocktower Harbour drawbridge cycle (bells + caption for players heading toward it)
  updateDrawbridge(dt, time);
  if (takeDrawbridgeWarning() && state.racers.some((r) => isLocalPlayerApproachingBridge(r))) {
    sound.playTone(1318.5, 0.32, 'triangle', 0.12);
    sound.playTone(1568, 0.32, 'triangle', 0.12, 0.22);
    sound.playTone(1318.5, 0.32, 'triangle', 0.12, 0.6);
    sound.playTone(1568, 0.32, 'triangle', 0.12, 0.82);
    setCaption('DRAWBRIDGE', 'LIFTING — KEEP RIGHT ►', 2.4);
  }
  // 1. Animate Apokolips Erupting Lava Geysers & check hazards
  for (const gz of state.courseFeatures.geysers) {
    const cyc = ((time * 0.55 + gz.phase) % 4.0);
    // 0..1.8 calm, 1.8..2.6 telegraph pulse, 2.6..3.6 ERUPTING!, 3.6..4.0 subside
    if (cyc >= 2.6 && cyc < 3.65) {
      gz.active = true;
      const grow = Math.min(1, (cyc - 2.6) / 0.22);
      gz.col.visible = true;
      gz.col.scale.set(1, grow, 1);
      gz.ringMat.color.setHex(PALETTE.yellow);
      const s = 1.15 + Math.sin(time * 24) * 0.15;
      gz.ring.scale.set(s, s, 1);
    } else if (cyc >= 1.8 && cyc < 2.6) {
      gz.active = false;
      gz.col.visible = false;
      gz.ringMat.color.setHex(0xff5722);
      const s = 1.0 + Math.sin(time * 18) * 0.22;
      gz.ring.scale.set(s, s, 1);
    } else {
      gz.active = false;
      gz.col.visible = false;
      gz.ringMat.color.setHex(0x882200);
      gz.ring.scale.set(0.85, 0.85, 1);
    }
  }

  // 1B. Animate Event Horizon Black Holes (accretion disk swirl + gravitational lensing pulse!)
  for (const bh of state.courseFeatures.blackHoles) updateBlackHoleVisual(bh.visual, dt);

  // 1C. Animate Star-Fleet Clash Orbital Turbolaser Strikes (Telegraph -> Blazing Strike -> Cooldown!)
  for (const os of state.courseFeatures.orbitalStrikes) {
    const cyc = ((time * 0.68 + os.phase) % 4.4);
    if (cyc >= 2.85 && cyc < 3.68) {
      if (!os.active && state.gameState === 'racing') {
        const pDu = Math.min(Math.abs((getLocalPrimaryRacer()?.u || 0) - os.u), 1 - Math.abs((getLocalPrimaryRacer()?.u || 0) - os.u));
        if (pDu < 0.09) sound.playLaserStrike();
      }
      os.active = true;
      os.telegraphing = false;
      os.sight.visible = false;
      os.beam.visible = true;
      const bw = 0.88 + Math.sin(time * 42) * 0.18;
      os.beam.scale.set(bw, 1, bw);
      os.ringMat.color.setHex(PALETTE.yellow);
      os.ring.scale.set(1.22, 1.22, 1);
    } else if (cyc >= 1.65 && cyc < 2.85) {
      os.active = false;
      os.telegraphing = true;
      os.sight.visible = true;
      os.beam.visible = false;
      os.ringMat.color.setHex(os.color || PALETTE.crimson);
      const s = 0.92 + Math.sin(time * 22) * 0.24;
      os.ring.scale.set(s, s, 1);
    } else {
      os.active = false;
      os.telegraphing = false;
      os.sight.visible = false;
      os.beam.visible = false;
      os.ringMat.color.setHex(0x442233);
      os.ring.scale.set(0.72, 0.72, 1);
    }
  }

  // 1D. Animate Star-Fleet Sweeping Plasma Battle-Drones (with respawn after shield smash!)
  for (const bs of state.courseFeatures.battleSweeps) {
    if (bs.respawnTimer > 0) {
      bs.respawnTimer = Math.max(0, bs.respawnTimer - dt);
      bs.group.visible = bs.respawnTimer <= 0;
      continue;
    }
    bs.group.visible = true;
    bs.lat = Math.sin(time * bs.speed + bs.phase) * bs.amp;
    bs.group.position.copy(bs.frame.pos)
      .addScaledVector(bs.frame.right, bs.lat)
      .addScaledVector(bs.frame.up, 1.85 + Math.sin(time * 5 + bs.phase) * 0.28);
    bs.drone.rotation.y += dt * 4.5;
    bs.shield.rotation.z -= dt * 5.2;
  }

  // 1F. Animate Metropolis Sweeping Solar Searchlights
  for (const sb of state.courseFeatures.solarBeams) {
    sb.lat = (sb.center || 0) + Math.sin(time * sb.speed + sb.phase) * sb.amp;
    sb.group.position.copy(sb.frame.pos)
      .addScaledVector(sb.frame.right, sb.lat)
      .addScaledVector(sb.frame.up, 0.2 + (sb.elev || 0));
  }

  // 1G. Animate Gotham Bat-Grapple Dynamic Tether Beam (supports both P1 & P2!)
  if (state.courseFeatures.grappleBeamMesh) {
    const renderGrapple = (racer, beam) => {
      if (!beam || !racer) return;
      if (racer.grappleActive && racer.activeGrappleAnchor) {
        const pA = racer.worldPos.clone().add(new THREE.Vector3(0, 1.3, 0));
        const pB = racer.activeGrappleAnchor.pylonTopPos;
        const dist = Math.max(0.5, pA.distanceTo(pB));
        beam.visible = true;
        beam.position.copy(pA).lerp(pB, 0.5);
        beam.scale.set(1, 1, dist);
        beam.lookAt(pB);
      } else {
        beam.visible = false;
      }
    };
    renderGrapple(state.racers[0], state.courseFeatures.grappleBeamMesh);
    renderGrapple(state.racers[1], state.courseFeatures.grappleBeamMeshP2);
  }


  // 1I. Animate Sky-Spire Crosswind Streaks & Thermal Updraft Rings
  for (const wz of state.courseFeatures.windZones) {
    const gustWave = 0.55 + 0.45 * Math.sin(time * 1.35 + (wz.phase || 0));
    wz.currentForce = wz.dirSign * wz.strength * gustWave;
    for (const st of wz.streaks) {
      const slide = (((time * 2.1 + st.phase) % 1) * 2 - 1) * 13 * wz.dirSign;
      st.mesh.position.copy(st.frame.pos).addScaledVector(st.frame.right, slide).addScaledVector(st.frame.up, st.h);
    }
  }
  for (const ud of state.courseFeatures.updrafts) {
    ud.rings.forEach((ring, ri) => {
      ring.position.y = ((time * 4.5 + ri * 2.4) % 7.2);
      ring.rotation.z += dt * 3.5;
    });
  }

  // 1J. Animate Phantom Zone Dimensional Void Pit Vortex Rings
  for (const pit of state.courseFeatures.voidPits) {
    pit.rings.forEach((vRing, ri) => {
      vRing.rotation.z += dt * (ri % 2 === 0 ? 2.8 : -3.4);
    });
  }

  // 1K. Animate Watchtower Glowing Rising UP-ARROW Glide Launch Patches
  for (const gp of state.courseFeatures.glideLaunchPads) {
    gp.arrows.forEach((a) => {
      const cycle = ((time * 1.55 + a.idx * 0.333) % 1);
      a.mesh.position.y = 1.2 + cycle * 6.4;
      const fade = Math.sin(cycle * Math.PI);
      a.mat.opacity = 0.22 + fade * 0.78;
      const sc = 0.88 + fade * 0.24;
      a.mesh.scale.set(sc, sc, 1);
    });
  }

  // 1L. Animate Asteroid Slalom Rolling Micro-Asteroids
  for (const ra of state.courseFeatures.rollingAsteroids) {
    if (ra.respawnTimer > 0) {
      ra.respawnTimer = Math.max(0, ra.respawnTimer - dt);
      ra.group.visible = ra.respawnTimer <= 0;
      continue;
    }
    ra.group.visible = true;
    ra.lat = Math.sin(time * ra.speed + ra.phase) * ra.amp;
    ra.group.position.copy(ra.frame.pos).addScaledVector(ra.frame.right, ra.lat).addScaledVector(ra.frame.up, 2.2);
    ra.rock.rotation.x += dt * 3.2;
    ra.rock.rotation.z -= dt * 2.6;
  }

  // 1E. Animate Overhead Starfighter Squadrons, Escort Corvettes & Capital Ship Crossfire Volleys!
  for (const bf of state.courseFeatures.battleFighters) {
    const ang = time * bf.speed + bf.phase;
    const bob = bf.bobAmp || 14;
    const x = bf.cx + Math.cos(ang) * bf.rx;
    const z = bf.cz + Math.sin(ang) * bf.rz;
    const y = bf.cy + Math.sin(ang * 2) * bob;
    const nx = bf.cx + Math.cos(ang + 0.08 * Math.sign(bf.speed)) * bf.rx;
    const nz = bf.cz + Math.sin(ang + 0.08 * Math.sign(bf.speed)) * bf.rz;
    const ny = bf.cy + Math.sin((ang + 0.08 * Math.sign(bf.speed)) * 2) * bob;
    bf.group.position.set(x, y, z);
    bf.group.lookAt(nx, ny, nz);
  }
  for (const bl of state.courseFeatures.battleLasers) {
    const frac = ((time * bl.speed + bl.phase) % 1 + 1) % 1;
    bl.mesh.position.lerpVectors(bl.start, bl.end, frac);
  }

  // Check feature interactions for every active racer
  for (const r of state.racers) {
    if (r.featureCooldown > 0) r.featureCooldown = Math.max(0, r.featureCooldown - dt);
    if (r.rockCooldown > 0) r.rockCooldown = Math.max(0, r.rockCooldown - dt);
    if (r.lightningTimer > 0) {
      r.lightningTimer = Math.max(0, r.lightningTimer - dt);
      if (r.lightningTimer <= 0) r.lightningChain = 0;
    }
    // New track features only act on cars this client simulates (snapshot copies get their
    // glide height etc. from the network, and must not be tugged by local effects)
    const simulatedHere = isLocallySimulated(r);

    // Updraft Canyon: catch vents, ride the arc, collect rings
    if (simulatedHere) applyThermalToRacer(r, THERMAL_EVENTS);

    // Crossfire Foundry: jumps, landings, pistons, conveyors, slag
    if (simulatedHere) applyFoundryToRacer(r, dt, launchFreeJump);

    // Dreadnought Run: blast doors, mag-rails, closing trench walls
    if (simulatedHere) applyDreadnoughtToRacer(r);

    // Metropolis Rooftops: Nitro ring on the big jump, billboards
    if (simulatedHere) applyRooftopsToRacer(r);

    // Storm Coast: slick storm puddles / dawn boost puddles (per car's own lap)
    if (simulatedHere) applyStormToRacer(r, (rr) => {
      if (isLocalHumanRacer(rr)) {
        sound.playBoostBlast(true);
        spawnComicBubble('SUNBURST!', rr.worldPos, 'boost', 0.9);
      }
    });

    // Monorail Junction: slipstream tow under / behind the train
    if (simulatedHere) applyMonorailToRacer(r, dt, (rr, zone) => {
      if (isLocalHumanRacer(rr)) {
        sound.playBoostBlast(true);
        spawnComicBubble(zone === 'under' ? 'UNDER THE TRAIN!' : 'SLIPSTREAM!', rr.worldPos, 'boost', 1.0);
      }
    });

    if (r.recoveryState !== 'none' || r.onShortcut || r.activeJumpDeckIdx >= 0) continue;

    // Clocktower Harbour: bollards funnel cars off the closed bridge lane
    if (simulatedHere) applyDrawbridgeToRacer(r, dt, (pushed) => {
      if (isLocalHumanRacer(pushed)) {
        spawnComicBubble('BRIDGE UP!', pushed.worldPos, 'impact', 0.9);
        sound.playTone(196, 0.12, 'square', 0.08);
      }
    });

    // Atlantis Slipstream Water Currents (tightened trigger so you pass right through the ring!)
    if (r.featureCooldown <= 0 && state.courseFeatures.currents.length) {
      for (const wc of state.courseFeatures.currents) {
        let du = Math.abs(r.u - wc.u);
        if (du > 0.5) du = 1 - du;
        if (du < 0.0032 && Math.abs(r.lat - wc.lat) < 3.8) {
          r.featureCooldown = 0.55;
          r.padBoostTimer = Math.max(r.padBoostTimer, 1.35);
          r.nitro = Math.min(100, r.nitro + 24);
          const effB = 1 + (((r.stats?.boostMult) || 1) - 1) * 0.45;
          r.speed = Math.max(r.speed, Math.min(124, 80 * (r.stats?.topSpeedMult || 1) * effB));
          if (isLocalHumanRacer(r)) {
            sound.playBoostBlast(true);
            spawnComicBubble('HYDRO SURGE!', r.worldPos, 'boost', 1.05);
          }
          break;
        }
      }
    }

    // Apokolips Erupting Magma Geysers
    if (r.featureCooldown <= 0 && state.courseFeatures.geysers.length) {
      for (const gz of state.courseFeatures.geysers) {
        if (!gz.active) continue;
        let du = Math.abs(r.u - gz.u);
        if (du > 0.5) du = 1 - du;
        if (du < 0.0045 && Math.abs(r.lat - gz.lat) < 3.4) {
          r.featureCooldown = 1.4;
          spinOutRacer(r, 'MAGMA BLAST!', 1.5);
          break;
        }
      }
    }

    // Speed Force Chained Lightning Gates (x1 -> x5 Flow! Escalating speed + car & HUD lightning FX!)
    if (r.featureCooldown <= 0 && state.courseFeatures.lightningGates.length) {
      const maxChain = state.currentCourse?.maxLightningChain || 3;
      for (const lg of state.courseFeatures.lightningGates) {
        let du = Math.abs(r.u - lg.u);
        if (du > 0.5) du = 1 - du;
        if (du < 0.0034 && Math.abs(r.lat - lg.lat) < 4.6) {
          r.featureCooldown = 0.45;
          r.lightningChain = Math.min(maxChain, (r.lightningChain || 0) + 1);
          r.lightningTimer = maxChain >= 5 ? 6.2 : 4.2;
          const chainBoost = 76 + r.lightningChain * 5.2;
          r.padBoostTimer = Math.max(r.padBoostTimer, 1.2 + r.lightningChain * 0.2);
          r.nitro = Math.min(100, r.nitro + 16 + r.lightningChain * 5);
          const effB = 1 + (((r.stats?.boostMult) || 1) - 1) * 0.45;
          r.speed = Math.max(r.speed, Math.min(156, chainBoost * (r.stats?.topSpeedMult || 1) * effB));
          if (isLocalHumanRacer(r)) {
            sound.playDriftTier(Math.min(3, r.lightningChain));
            spawnComicBubble(`SPEED FORCE x${r.lightningChain}!`, r.worldPos, 'action', 1.05 + r.lightningChain * 0.06);
          }
          break;
        }
      }
    }

    // Speed Force Lightning Wake Drafting (driving behind a fast rival drafts their electric wake!)
    if (state.currentCourse?.hasLightningWake && isAnyHumanRacer(r)) {
      for (const other of state.racers) {
        if (other === r || other.recoveryState !== 'none') continue;
        let ahead = (other.u - r.u) * (r.dir || 1);
        if (ahead < -0.5) ahead += 1;
        if (ahead > 0.003 && ahead < 0.022 && Math.abs(other.lat - r.lat) < 4.2) {
          r.trackBoostBonus = Math.max(r.trackBoostBonus || 0, 11);
          r.nitro = Math.min(100, r.nitro + 16 * dt);
          if (Math.random() < 0.35) {
            spawnKirbyParticle(r.worldPos.clone().add(new THREE.Vector3(0, 1.0, 0)), new THREE.Vector3(0, 2, 0), 'yellow');
          }
          break;
        }
      }
    }

    // Asteroid Slalom Planet-Apex Drift Bonus (drifting through planet slalom bends refills Nitro + Super Charge!)
    if (isLocalHumanRacer(r) && r.isDrifting && r.driftZoneCooldown <= 0 && state.courseFeatures.driftZones.length) {
      for (const dz of state.courseFeatures.driftZones) {
        if (r.u >= dz.start && r.u <= dz.end) {
          r.driftZoneCooldown = 2.6;
          r.apexDriftBonusTimer = 2.0;
          r.nitro = Math.min(100, r.nitro + 16);
          if (canChargeAbility(r)) {
            r.superCharge = Math.min(100, (r.superCharge || 0) + 10);
          }
          r.speed = Math.min(138, r.speed + 6);
          sound.playDriftTier(2);
          spawnComicBubble('ORBITAL APEX!', r.worldPos, 'boost', 1.08);
          setCaption(dz.label, 'APEX DRIFT +16% NITRO', 2.0);
          break;
        }
      }
    }

    // Star-Fleet Clash Active Orbital Turbolaser Strikes (dodgeable single-lane blasts!)
    if (r.featureCooldown <= 0 && state.courseFeatures.orbitalStrikes.length) {
      for (const os of state.courseFeatures.orbitalStrikes) {
        if (!os.active) continue;
        let du = Math.abs(r.u - os.u);
        if (du > 0.5) du = 1 - du;
        if (du < 0.0044 && Math.abs(r.lat - os.lat) < 3.4) {
          r.featureCooldown = 1.45;
          spinOutRacer(r, 'ORBITAL HIT!', 1.5);
          break;
        }
      }
    }

    // Star-Fleet Clash Sweeping Plasma Battle-Drones (SMASHABLE WITH SHIELD!)
    if (r.featureCooldown <= 0 && state.courseFeatures.battleSweeps.length) {
      for (const bs of state.courseFeatures.battleSweeps) {
        if (bs.respawnTimer > 0) continue;
        let du = Math.abs(r.u - bs.u);
        if (du > 0.5) du = 1 - du;
        if (du < 0.0044 && Math.abs(r.lat - bs.lat) < 3.3) {
          r.featureCooldown = 0.85;
          if (r.shieldTimer > 0 || r.superOverdriveTimer > 0) {
            bs.respawnTimer = 6.5;
            bs.group.visible = false;
            r.padBoostTimer = Math.max(r.padBoostTimer, 1.4);
            r.nitro = Math.min(100, r.nitro + 28);
            r.speed = Math.max(r.speed, 86 * (r.stats?.topSpeedMult || 1));
            if (isLocalHumanRacer(r)) {
              sound.playBoostBlast(false);
              addCameraShake(r, 0.42);
              spawnComicBubble('DRONE SMASH!!', r.worldPos, 'action', 1.25);
              setCaption('DRONE SMASH', '+28% NITRO + BOOST', 2.0);
            }
          } else {
            r.featureCooldown = 1.45;
            spinOutRacer(r, 'DRONE HIT!', 1.45);
          }
          break;
        }
      }
    }

    // METROPOLIS: SWEEPING SOLAR SEARCHLIGHT BEAMS (Continuous Nitro + Ability + Speed!)
    if (state.courseFeatures.solarBeams.length) {
      for (const sb of state.courseFeatures.solarBeams) {
        let du = Math.abs(r.u - sb.u);
        if (du > 0.5) du = 1 - du;
        if (du < 0.0075 && Math.abs(r.lat - sb.lat) < 4.8) {
          r.solarChargeTimer = 0.35;
          r.nitro = Math.min(100, r.nitro + 34 * dt);
          if (canChargeAbility(r)) {
            r.superCharge = Math.min(100, (r.superCharge || 0) + 12 * dt);
          }
          r.trackBoostBonus = Math.max(r.trackBoostBonus || 0, 11);
          if (isLocalHumanRacer(r) && r.featureCooldown <= 0) {
            r.featureCooldown = 1.6;
            sound.playTone(740, 0.09, 'triangle', 0.10);
            spawnComicBubble('SOLAR CHARGE!', r.worldPos, 'boost', 1.02);
          }
          break;
        }
      }
    }

    // FORTRESS: KRYPTONITE TROUGH FISSURES (Punishes cutting the flat bottom — carve high on half-pipe walls!)
    if (state.courseFeatures.kryptoniteFissures.length && r.shieldTimer <= 0 && r.superOverdriveTimer <= 0) {
      for (const kf of state.courseFeatures.kryptoniteFissures) {
        let du = Math.abs(r.u - kf.u);
        if (du > 0.5) du = 1 - du;
        // Same footprint as the pool you can see (a circle of kf.radius), plus a little car width
        const alongM = du * (state.TRACK_LENGTH || 2500);
        if (Math.hypot(alongM, r.lat - kf.lat) < (kf.radius || 4.2) + 1.0) {
          r.nitro = Math.max(0, r.nitro - 16 * dt);
          r.speed = Math.max(24, r.speed * (1 - 0.85 * dt));
          if (isLocalHumanRacer(r) && r.featureCooldown <= 0) {
            r.featureCooldown = 1.8;
            spawnComicBubble('KRYPTONITE!', r.worldPos, 'impact', 0.98);
            setCaption('KRYPTONITE', 'STAY ON HIGH WALLS', 2.0);
          }
          break;
        }
      }
    }

    // SKY-SPIRE: THERMAL UPDRAFT VENTS (Launches car upward for Sky Stunt airtime!)
    if (r.featureCooldown <= 0 && state.courseFeatures.updrafts.length) {
      for (const ud of state.courseFeatures.updrafts) {
        let du = Math.abs(r.u - ud.u);
        if (du > 0.5) du = 1 - du;
        // Triggers a little before the visible vent on purpose: launching later lands cars past the safe zone
        if (du < 0.0045 && Math.abs(r.lat - ud.lat) < 4.5 && r.speed > 26) {
          r.featureCooldown = 1.4;
          r.padBoostTimer = Math.max(r.padBoostTimer, 1.0);
          // Fly straight down the road: a car still mid lane-change (from the split just before)
          // used to be flung sideways off the course
          r.relYaw = 0;
          r.latVel = 0;
          r.driftSlip = 0;
          triggerAirborne(r, false, false, true);
          const uUp = (r.airUp && r.airUp.lengthSq() > 0.5) ? r.airUp : worldUp;
          const uV = r.fallVel.dot(uUp);
          if (uV < 16.5) r.fallVel.addScaledVector(uUp, 16.5 - uV);
          if (isLocalHumanRacer(r)) {
            sound.playHop();
            sound.playBoostBlast(true);
            spawnComicBubble('UPDRAFT!!', r.worldPos, 'boost', 1.18);
            setCaption('UPDRAFT', 'LAND CLEAN FOR +25% NITRO', 2.0);
          }
          break;
        }
      }
    }

    // PHANTOM ZONE: OPEN DIMENSIONAL VOID PITS (Steer cleanly around or hop over — driving in drops into the void!)
    if (state.courseFeatures.voidPits.length && r.hopHeight <= 0.16 && r.phantomTimer <= 0 && r.superOverdriveTimer <= 0) {
      for (const pit of state.courseFeatures.voidPits) {
        let du = Math.abs(r.u - pit.u);
        if (du > 0.5) du = 1 - du;
        if (du < pit.halfU * 0.88 && Math.abs(r.lat - pit.lat) < pit.halfW - 0.55) {
          triggerAirborne(r, false);
          const pUp = (r.airUp && r.airUp.lengthSq() > 0.5) ? r.airUp : worldUp;
          const pV = r.fallVel.dot(pUp);
          r.fallVel.addScaledVector(pUp, -4.5 - pV);
          if (isLocalHumanRacer(r)) {
            sound.playImpact(0.5);
            spawnComicBubble('VOID PIT!!', r.worldPos, 'impact', 1.18);
            setCaption('VOID PIT', 'DODGE THE PITS', 2.0);
          }
          break;
        }
      }
    }

    // WATCHTOWER: ANIMATED UP-ARROW JUMP & GLIDE LAUNCH PATCHES!
    if (r.featureCooldown <= 0 && state.courseFeatures.glideLaunchPads.length) {
      for (const gp of state.courseFeatures.glideLaunchPads) {
        let du = Math.abs(r.u - gp.u);
        if (du > 0.5) du = 1 - du;
        if (du < 0.0052 && Math.abs(r.lat - gp.lat) < 4.6 && r.speed > 18) {
          r.featureCooldown = 1.35;
          r.glideTimer = 2.05;
          r.airUsedGlide = true;
          r.padBoostTimer = Math.max(r.padBoostTimer, 0.9);
          triggerAirborne(r, false, false, true);
          const gUp = (r.airUp && r.airUp.lengthSq() > 0.5) ? r.airUp : worldUp;
          const gV = r.fallVel.dot(gUp);
          if (gV < 11.2) r.fallVel.addScaledVector(gUp, 11.2 - gV);
          if (isLocalHumanRacer(r)) {
            sound.playHop();
            sound.playBoostBlast(true);
            spawnComicBubble('GLIDE LAUNCH!', r.worldPos, 'boost', 1.18);
            setCaption('GLIDE', 'STEER MID-AIR', 2.0);
          }
          break;
        }
      }
    }

    // ASTEROID SLALOM: ROLLING MICRO-ASTEROIDS (Bump or Boost-Smash!)
    if ((r.rockCooldown || 0) <= 0 && state.courseFeatures.rollingAsteroids.length) {
      for (const ra of state.courseFeatures.rollingAsteroids) {
        if (ra.respawnTimer > 0) continue;
        let du = Math.abs(r.u - ra.u);
        if (du > 0.5) du = 1 - du;
        if (du < 0.0045 && Math.abs(r.lat - ra.lat) < 3.4) {
          if (r.isBoosting || r.shieldTimer > 0 || r.superOverdriveTimer > 0) {
            ra.respawnTimer = 5.5;
            ra.group.visible = false;
            r.rockCooldown = 0.65;
            r.nitro = Math.min(100, r.nitro + 16);
            if (isLocalHumanRacer(r)) {
              sound.playImpact(0.5);
              spawnComicBubble('ROCK SMASH!', r.worldPos, 'boost', 1.1);
            }
          } else {
            r.rockCooldown = 1.1;
            r.speed = Math.max(22, r.speed * 0.68);
            r.lat += (r.lat >= ra.lat ? 1 : -1) * 3.0;
            if (isLocalHumanRacer(r)) {
              addCameraShake(r, 0.36);
              sound.playImpact(0.7);
              spawnComicBubble('ASTEROID BUMP!', r.worldPos, 'impact', 1.05);
            }
          }
          break;
        }
      }
    }
  }
}

export function handlePlayerLapCrossing(r, prevU, ds) {
  if (r.lapCooldown > 0) return;
  const dir = r.dir || 1;
  if (!didCrossFinishLine(prevU, r.u, dir, ds, state.currentCourse && typeof state.currentCourse.finishU === 'number' ? state.currentCourse.finishU : 0)) return;

  const completedLaps = Math.floor(r.totalProgress + 0.08);
  if (isIntroMode()) {
    if (state.intro && state.intro.stepIdx >= 5 && !r.finished) {
      state.intro.finished = true;
      r.finished = true;
      r.finishTime = state.raceElapsed;
      spawnComicBubble('READY TO RACE!', r.worldPos, 'action', 1.35);
      _showFinishScreen?.();
    } else if (completedLaps >= r.lap) {
      r.lap = completedLaps + 1;
      r.lapCooldown = 2.6;
      sound.playTone(659.25, 0.14, 'triangle', 0.14);
    }
    return;
  }
  if (completedLaps >= TOTAL_LAPS && !r.finished) {
    if (isTimeTrial() && r === getLocalPrimaryRacer()) {
      const splitTime = Math.max(0.01, state.raceElapsed - state.ttLapStart);
      state.ttLapStart = state.raceElapsed;
      state.ttLapTimes.push(splitTime);
    }
    r.finished = true;
    r.finishTime = state.raceElapsed;
    spawnComicBubble(isTimeTrial() ? 'FINISH!' : 'SUPER!', r.worldPos, 'action', 1.35);
    if (isOnline2P()) {
      sendOnlineMsg({ type: 'event', kind: 'finish', racerIdx: state.racers.indexOf(r), finishTime: state.raceElapsed });
    }
    if (isLocal2P() || isOnline2P()) {
      if (allHumansFinished()) {
        _showFinishScreen?.();
      } else {
        if (state.splitFinishGraceTimer <= 0) state.splitFinishGraceTimer = 10.0;
        const who = `PLAYER ${state.racers.indexOf(r) + 1}`;
        const placeNow = getSortedRacers().findIndex((x) => x === r) + 1;
        showCallout(`${who} FINISHED ${ordinal(placeNow)}!`, 2.0);
        sound.playHeroicFanfare();
      }
    } else {
      _showFinishScreen?.();
    }
  } else if (completedLaps >= r.lap && r.lap < TOTAL_LAPS) {
    let ttSplitStr = '';
    if (isTimeTrial() && r === getLocalPrimaryRacer()) {
      const splitTime = Math.max(0.01, state.raceElapsed - state.ttLapStart);
      state.ttLapStart = state.raceElapsed;
      state.ttLapTimes.push(splitTime);
      ttSplitStr = ` • ${formatTime(splitTime)}`;
    }
    r.lap = completedLaps + 1;
    r.lapCooldown = 2.6;
    sound.playTone(659.25, 0.15, 'square', 0.16);
    sound.playTone(880, 0.25, 'square', 0.18, 0.12);

    if (state.currentCourse && state.currentCourse.hasRiftFlip) {
      if (r.lap === 2) {
        startRacerRiftFlip(r, -1);
        return;
      } else if (r.lap === 3) {
        startRacerRiftFlip(r, 1);
        return;
      }
    }

    const tag = isLocal2P() ? (r === state.racers[0] ? 'P1 ' : 'P2 ') : '';
    if (r.lap === TOTAL_LAPS) {
      showCallout(`${tag}FINAL LAP!${ttSplitStr}`, 1.25);
      if (r === getLocalPrimaryRacer()) {
        setCaption('FINAL LAP', ttSplitStr ? `LAP 2 SPLIT${ttSplitStr}` : '1 LAP TO GO!', 3.2);
      }
      announceSR(`${tag}Final lap.`);
    } else {
      showCallout(`${tag}LAP ${r.lap}/${TOTAL_LAPS}${ttSplitStr}`, 1.05);
      if (ttSplitStr && r === getLocalPrimaryRacer()) {
        setCaption(`LAP ${r.lap - 1} SPLIT`, formatTime(state.ttLapTimes[state.ttLapTimes.length - 1]), 2.6);
      }
      announceSR(`${tag}Lap ${r.lap} of ${TOTAL_LAPS}.`);
    }
  }
}

export function updateAIRacer(r, dt) {
  // AI-driven cars (incl. the player's car on the post-finish cool-down lap) never hold the brake
  r.brakeInput = false;
  // Save pre-step state for swept anti-tunneling collision checks!
  r.prevU = r.u;
  r.prevLat = r.lat;
  if (r.prevWorldPos) r.prevWorldPos.copy(r.worldPos);

  if (updateRacerRiftFlip(r, dt)) return;
  if (updateFallAndRecovery(r, dt)) return;
  if (updateJumpDeckDriving(r, dt)) return;
  if (r.onShortcut) r.onShortcut = false;

  // Defensive guards so state.racers (including state.player on victory cool-down lap!) NEVER go NaN
  if (!Number.isFinite(r.u)) r.u = 0;
  if (!Number.isFinite(r.lat)) r.lat = 0;
  if (!Number.isFinite(r.speed)) r.speed = 42;
  if (!Number.isFinite(r.latVel)) r.latVel = 0;
  if (r.invulnTimer <= 0) r.visual.root.visible = true;

  const dir = r.dir || 1;
  if (r.lapCooldown > 0) r.lapCooldown = Math.max(0, r.lapCooldown - dt);
  if (r.crestCooldown > 0) r.crestCooldown = Math.max(0, r.crestCooldown - dt);
  if (r.jumpDeckCooldown > 0) r.jumpDeckCooldown = Math.max(0, r.jumpDeckCooldown - dt);
  if (r.padBoostTimer > 0) r.padBoostTimer = Math.max(0, r.padBoostTimer - dt);
  if (r.miniTurboTimer > 0) r.miniTurboTimer = Math.max(0, r.miniTurboTimer - dt);
  if (r.padCooldown > 0) r.padCooldown = Math.max(0, r.padCooldown - dt);
  if (r.bumpCooldown > 0) r.bumpCooldown = Math.max(0, r.bumpCooldown - dt);
  if (r.itemCooldown > 0) r.itemCooldown = Math.max(0, r.itemCooldown - dt);
  if (r.shieldTimer > 0) r.shieldTimer = Math.max(0, r.shieldTimer - dt);
  if (r.frozenTimer > 0) r.frozenTimer = Math.max(0, r.frozenTimer - dt);
  if (r.phantomTimer > 0) r.phantomTimer = Math.max(0, r.phantomTimer - dt);
  if (r.magnetTimer > 0) r.magnetTimer = Math.max(0, r.magnetTimer - dt);
  if (r.magnetSlowTimer > 0) r.magnetSlowTimer = Math.max(0, r.magnetSlowTimer - dt);
  if (r.driftZoneCooldown > 0) r.driftZoneCooldown = Math.max(0, r.driftZoneCooldown - dt);
  if (r.blackHoleWarnTimer > 0) r.blackHoleWarnTimer = Math.max(0, r.blackHoleWarnTimer - dt);
  if (r.superOverdriveTimer > 0) {
    r.superOverdriveTimer = Math.max(0, r.superOverdriveTimer - dt);
  } else if (r.abilityType) {
    r.superCharge = Math.min(100, (r.superCharge || 0) + (r.isDrifting ? 10.0 : 5.5) * dt);
  }
  if (r.microStunTimer > 0) r.microStunTimer = Math.max(0, r.microStunTimer - dt);
  if (r.aiSplitHold > 0) r.aiSplitHold = Math.max(0, r.aiSplitHold - dt);
  if (r.glideTimer > 0) r.glideTimer = Math.max(0, r.glideTimer - dt);
  if (r.glideTimer <= 0 && r.visual?.gliderWings) r.visual.gliderWings.visible = false;
  if (r.grappleActive) { r.grappleActive = false; r.activeGrappleAnchor = null; }

  advanceImpactFeel(r, dt);

  if (r.heldPowerup && state.gameState === 'racing' && !r.finished) {
    r.aiPowerupTimer -= dt;
    if (r.aiPowerupTimer <= 0) activatePowerup(r);
  }

  const leadHumanProg = Math.max(state.racers[0]?.totalProgress || 0, isAnyHumanRacer(state.racers[1]) ? (state.racers[1]?.totalProgress || 0) : 0);
  const gapToPlayer = (Number.isFinite(leadHumanProg) && Number.isFinite(r.totalProgress))
    ? (leadHumanProg - r.totalProgress)
    : 0;
  const diffScale = _getActiveDifficultyScale();
  const carSpd = r.stats ? r.stats.topSpeedMult : 1.0;
  const skillBonus = (r.aiSkill || 0.92) * 0.06;
  const rubberBand = THREE.MathUtils.clamp(gapToPlayer * 14, -4.0, 7.5 * diffScale);

  const f = sampleDirectedTrack(r.u, dir);
  const cornerSlow = Math.abs(f.curvature) * (130 / Math.max(0.85, r.stats ? r.stats.steerMult : 1.0));
  const boosting = r.padBoostTimer > 0 || r.miniTurboTimer > 0 || r.phantomTimer > 0 || r.superOverdriveTimer > 0;
  // Black Hole Universal Time-Dilation Slowdown applies equally to ALL AI state.racers!
  let timeDilationMult = 1.0;
  if (state.currentCourse && state.currentCourse.timeDilationZones) {
    const wU = ((r.u % 1) + 1) % 1;
    for (const tz of state.currentCourse.timeDilationZones) {
      if (wU >= tz.start && wU <= tz.end) { timeDilationMult = tz.speedMult || 0.66; break; }
    }
  }
  const maxHumanChain = Math.max(state.racers[0]?.lightningChain || 0, isAnyHumanRacer(state.racers[1]) ? (state.racers[1]?.lightningChain || 0) : 0);
  const speedForceDilation = (state.currentCourse?.maxLightningChain && maxHumanChain >= 3 && !isAnyHumanRacer(r)) ? 0.92 : 1.0;
  const statusScale = (r.superOverdriveTimer > 0
    ? 1.0
    : (r.spinTimer > 0
      ? 0.18
      : (r.microStunTimer > 0
        ? 0.78
        : (r.frozenTimer > 0 ? 0.22 : (r.magnetSlowTimer > 0 ? 0.42 : 1.0))))) * speedForceDilation * timeDilationMult;
  const baseRaceSpeed = (r.aiBaseSpeed || 54.0) * diffScale * (0.62 + carSpd * 0.38) * (1 + skillBonus);
  const targetSpeed = (boosting ? (76 * carSpd * Math.min(1.12, diffScale)) : (baseRaceSpeed + rubberBand - Math.min(7.5, cornerSlow))) * statusScale;

  // Maelstrom: AI feels the same grade, and rides the high line / avoids the drain lip
  const aiMael = getMaelstromInfo(r);
  let aiTarget = targetSpeed;
  if (aiMael) {
    const ge = gradeEffects(aiMael.def, aiMael.grade);
    aiTarget = aiTarget * ge.topSpeedMult + ge.topSpeedAdd * 0.8;
    if (aiMael.band === 'high') aiTarget += aiMael.def.highLineBonus * 0.6;
    else if (aiMael.band === 'drain') aiTarget *= 0.8;
  }
  aiTarget += (r.trackBoostBonus || 0) * 0.7;
  r.trackBoostBonus = Math.max(0, (r.trackBoostBonus || 0) - 24 * dt);
  if (!inTetheredFlight(r)) {
    r.speed = THREE.MathUtils.lerp(r.speed, aiTarget, Math.min(1, dt * (statusScale < 0.8 ? 7.5 : 2.8 * (r.stats?.accelMult || 1))));
  }

  const aheadU = ((r.u + 0.055 * dir) % 1 + 1) % 1;
  const aheadInfo = getRoadDeckInfo(aheadU);
  const nowInfo = getRoadDeckInfo(r.u);

  if (aheadInfo.isSplit && aheadInfo.rightDeck) {
    const chosenDeck = r.aiSplitChoice < 0 ? aheadInfo.leftDeck : aheadInfo.rightDeck;
    r.aiTargetLat = THREE.MathUtils.clamp(chosenDeck.center, chosenDeck.min + 2.4, chosenDeck.max - 2.4);
  } else if (nowInfo.isSplit && nowInfo.rightDeck) {
    const chosenDeck = r.lat >= 0 ? nowInfo.rightDeck : nowInfo.leftDeck;
    r.aiTargetLat = THREE.MathUtils.clamp(chosenDeck.center, chosenDeck.min + 2.4, chosenDeck.max - 2.4);
  } else {
    r.aiLaneTimer -= dt;
    if (r.aiLaneTimer <= 0) {
      r.aiLaneTimer = 1.1 + Math.random() * 1.4;
      if (!((r.aiSplitHold || 0) > 0)) r.aiSplitChoice = Math.random() > 0.5 ? 1 : -1;
      r.aiTargetLat = (r.aiLanePref || 0) + (Math.random() - 0.5) * 4.5;
      for (const pad of state.boostPads) {
        let ahead = (pad.u - r.u) * dir;
        if (ahead < 0) ahead += 1;
        if (ahead > 0.005 && ahead < 0.05) {
          r.aiTargetLat = pad.lat;
          break;
        }
      }
    }
    // Continuous per-frame hazard avoidance (void pits, geysers, fissures, strikes, drones, asteroids, traps)
    {
      for (const pit of state.courseFeatures.voidPits) {
        let ahead = (pit.u - r.u) * dir;
        if (ahead < 0) ahead += 1;
        if (ahead > 0.003 && ahead < 0.05 && Math.abs(r.aiTargetLat - pit.lat) < pit.halfW + 1.8) {
          r.aiTargetLat = pit.lat >= 0 ? -9.5 : 9.5;
          break;
        }
      }
      // Steer cleanly around active Apokolips magma geysers ahead!
      for (const gz of state.courseFeatures.geysers) {
        let ahead = (gz.u - r.u) * dir;
        if (ahead < 0) ahead += 1;
        if (ahead > 0.004 && ahead < 0.045 && Math.abs(r.aiTargetLat - gz.lat) < 4.8) {
          r.aiTargetLat = gz.lat >= 0 ? -7.5 : 7.5;
          break;
        }
      }
      // Steer cleanly around Star-Fleet Orbital Strikes & Sweeping Plasma Drones!
      for (const os of state.courseFeatures.orbitalStrikes) {
        let ahead = (os.u - r.u) * dir;
        if (ahead < 0) ahead += 1;
        if ((os.active || os.telegraphing) && ahead > 0.004 && ahead < 0.05 && Math.abs(r.aiTargetLat - os.lat) < 5.0) {
          r.aiTargetLat = os.lat >= 0 ? -7.8 : 7.8;
          break;
        }
      }
      for (const bs of state.courseFeatures.battleSweeps) {
        let ahead = (bs.u - r.u) * dir;
        if (ahead < 0) ahead += 1;
        if (ahead > 0.003 && ahead < 0.04 && Math.abs(r.aiTargetLat - bs.lat) < 4.6) {
          r.aiTargetLat = bs.lat >= 0 ? -8.5 : 8.5;
          break;
        }
      }
      for (const kf of state.courseFeatures.kryptoniteFissures) {
        let ahead = (kf.u - r.u) * dir;
        if (ahead < 0) ahead += 1;
        if (ahead > 0.003 && ahead < 0.045 && Math.abs(r.aiTargetLat - (kf.lat || 0)) < 4.4) {
          r.aiTargetLat = (kf.lat || 0) >= 0 ? -7.8 : 7.8;
          break;
        }
      }
      for (const tr of state.activeTraps) {
        let ahead = (tr.u - r.u) * dir;
        if (ahead < 0) ahead += 1;
        if (ahead > 0.003 && ahead < 0.04 && Math.abs(r.aiTargetLat - tr.lat) < 3.6) {
          r.aiTargetLat = tr.lat >= 0 ? -7.5 : 7.5;
          break;
        }
      }
    }
  }

  // Maelstrom funnel: each AI picks a line per lap (skilled drivers favour the high line)
  if (aiMael && aiMael.funnelP >= 0) {
    if (r.aiMaelLap !== r.lap) {
      r.aiMaelLap = r.lap;
      r.aiMaelHigh = Math.random() < 0.3 + ((r.aiSkill || 0.92) - 0.85) * 3;
    }
    const line = r.aiMaelHigh ? 11.5 : 1.5; // the pull drags AI ~2-3 m inward of its aim
    r.aiTargetLat = -aiMael.inward * line + Math.sin((r.u + (r.aiLanePref || 0)) * 90) * 1.2;
  }

  // Crossfire Foundry: safe piston side, off the slag, lined up for the ramps
  {
    const ft = getFoundryAiTarget(r);
    if (ft !== null) r.aiTargetLat = ft;
    const dtl = getDreadnoughtAiTarget(r);
    if (dtl !== null) r.aiTargetLat = dtl;
  }

  // Allow AI state.racers to seamlessly take Themyscira twisting upper tracks when aligned!
  if (state.courseFeatures.jumpDecks.length && r.jumpDeckCooldown <= 0 && dir === 1 && !isAnyHumanRacer(r)) {
    for (const jd of state.courseFeatures.jumpDecks) {
      const relU = ((r.u - jd.entryU + 1.5) % 1) - 0.5;
      if (relU > -0.003 && relU < 0.007 && Math.abs(r.lat) < jd.width * 0.42) {
        r.activeJumpDeckIdx = jd.idx;
        r.jdU = 0.025;
        r.jdLat = THREE.MathUtils.clamp(r.lat, -(jd.width * 0.38), jd.width * 0.38);
        return;
      }
    }
  }

  const latDiff = r.aiTargetLat - r.lat;
  r.steerAngle = THREE.MathUtils.clamp(latDiff * 0.16 * dir, -1, 1);
  const steerGain = (aheadInfo.isSplit || nowInfo.isSplit) ? 4.2 : 2.8;
  r.latVel = THREE.MathUtils.lerp(r.latVel, latDiff * steerGain, Math.min(1, dt * 5.8));
  r.lat += r.latVel * dt;
  if (aiMael && aiMael.funnelP >= 0) applyVortexPull(r, dt, 0.85);

  const aiHalfW = getCarCollisionDims(r).halfW + 0.15;
  deflectPortalDividers(r, aiHalfW);

  if (nowInfo.isSplit && nowInfo.rightDeck) {
    const dk = r.lat >= 0 ? nowInfo.rightDeck : nowInfo.leftDeck;
    if (r.phantomTimer <= 0 && (r.lat < dk.min - 1.6 || r.lat > dk.max + 1.6)) {
      triggerAirborne(r, false);
      return;
    }
    r.lat = THREE.MathUtils.clamp(r.lat, dk.min + aiHalfW, dk.max - aiHalfW);
  } else {
    r.lat = THREE.MathUtils.clamp(r.lat, -(state.TRACK_WIDTH * 0.5 - aiHalfW), state.TRACK_WIDTH * 0.5 - aiHalfW);
  }

  r.relYaw = THREE.MathUtils.clamp(Math.atan2(r.latVel * dir, Math.max(16, r.speed)), -0.35, 0.35);
  r.driftSlip = THREE.MathUtils.lerp(r.driftSlip, f.bank * 0.5, Math.min(1, dt * 5));

  const ds = r.speed * dt;
  const du = (ds / state.TRACK_LENGTH) * dir;
  const prevU = r.u;
  r.u = ((r.u + du) % 1 + 1) % 1;
  r.totalProgress += ds / state.TRACK_LENGTH;

  const aiWarped = handleSegmentPortalWarp(r, prevU);
  const crossed = didCrossFinishLine(prevU, r.u, dir, ds, state.currentCourse && typeof state.currentCourse.finishU === 'number' ? state.currentCourse.finishU : 0);
  if (crossed && r.lapCooldown <= 0) {
    const completed = Math.floor(r.totalProgress + 0.08);
    if (completed >= TOTAL_LAPS && !r.finished) {
      r.finished = true;
      r.finishTime = state.raceElapsed;
    } else if (completed >= r.lap && r.lap < TOTAL_LAPS) {
      r.lap = completed + 1;
      r.lapCooldown = 2.6;
      // Each AI rival reverses ONLY when IT crosses the Start/Finish line!
      if (state.currentCourse && state.currentCourse.hasRiftFlip) {
        if (r.lap === 2) {
          startRacerRiftFlip(r, -1);
          return;
        } else if (r.lap === 3) {
          startRacerRiftFlip(r, 1);
          return;
        }
      }
    }
  }
  if (aiWarped) return;

  checkBoostPads(r);
  updateRacerTransform(r, dt);
}

// Exact scaled physical bounding extents per vehicle chassis (wings, wide tires, nose & thrusters included!)
export function getCarCollisionDims(r) {
  if (r && r.collisionDims) return r.collisionDims;
  const sc = r.stats?.scale || 1.0;
  const bb = r.visual?.bodyBounds || { halfW: 1.55, frontLen: 3.65, rearLen: 2.95, height: 1.9 };
  const halfW = bb.halfW * sc;
  const frontLen = bb.frontLen * sc;
  const rearLen = bb.rearLen * sc;
  return {
    halfW,
    frontLen,
    rearLen,
    halfLen: (frontLen + rearLen) * 0.5,
    centerZ: (frontLen - rearLen) * 0.5,
    height: bb.height * sc
  };
}

// Solid center-divider deflection between twin choice portals so cars NEVER pass through solid portal pylons!
export function deflectPortalDividers(r, carHalfW) {
  if (!state.portalDividers.length || r.phantomTimer > 0) return;
  for (const div of state.portalDividers) {
    let du = Math.abs(r.u - div.u);
    if (du > 0.5) du = 1 - du;
    if (du < div.halfU) {
      const minClear = div.halfW + carHalfW;
      const dLat = r.lat - div.lat;
      if (Math.abs(dLat) < minClear) {
        const side = dLat >= 0 ? 1 : -1;
        r.lat = div.lat + side * minClear;
        r.latVel = side * Math.max(Math.abs(r.latVel || 0) * 0.5, 9.5);
        if (!isAnyHumanRacer(r)) r.aiTargetLat = side * 7.2;
        r.speed = Math.max(18, r.speed * 0.86);
        if (isLocalHumanRacer(r) && r.bumpCooldown <= 0) {
          r.bumpCooldown = 0.55;
          addCameraShake(r, 0.35);
          sound.playImpact(0.6);
          spawnComicBubble('CLANG!', r.worldPos, 'impact', 0.92);
        }
      }
    }
  }
}

// Rigid-Body Physical Car-to-Car Collisions (Exact Per-Body 2D OBB + Swept Anti-Tunneling + Wall Spillover!)
// Runs during Racing AND Menu/Finish Cutscenes so solid car bodies NEVER clip or pass through one another!
export function resolveCarCollisions(isCutscene = false) {
  const isSegmented = Boolean(state.currentCourse && state.currentCourse.segments && state.currentCourse.segments.length > 1);
  const numSegs = isSegmented ? state.currentCourse.segments.length : 1;

  function clampLatToRoad(r) {
    const hwCar = getCarCollisionDims(r).halfW + 0.15;
    if (r.onShortcut) {
      const scT = state.shortcutTracks[r.activeShortcutIdx || 0];
      const scHw = ((scT && scT.width) || SHORTCUT_WIDTH) * 0.5 - hwCar;
      const old = r.scLat;
      r.scLat = THREE.MathUtils.clamp(r.scLat, -scHw, scHw);
      return r.scLat - old;
    }
    if (r.activeJumpDeckIdx >= 0 && state.courseFeatures.jumpDecks[r.activeJumpDeckIdx]) {
      const jdHw = state.courseFeatures.jumpDecks[r.activeJumpDeckIdx].width * 0.5 - hwCar;
      const old = r.jdLat;
      r.jdLat = THREE.MathUtils.clamp(r.jdLat, -jdHw, jdHw);
      return r.jdLat - old;
    }
    const info = getRoadDeckInfo(r.u);
    const old = r.lat;
    if (info.isSplit && info.rightDeck) {
      const wasRight = (r.prevLat !== undefined ? r.prevLat : r.lat) >= 0;
      const dk = wasRight ? info.rightDeck : info.leftDeck;
      const lo = dk.hasLeftRail ? (dk.min + hwCar) : -Infinity;
      const hi = dk.hasRightRail ? (dk.max - hwCar) : Infinity;
      r.lat = THREE.MathUtils.clamp(r.lat, lo, hi);
    } else {
      const hw = state.TRACK_WIDTH * 0.5 - hwCar;
      const lo = info.leftDeck.hasLeftRail ? -hw : -Infinity;
      const hi = info.leftDeck.hasRightRail ? hw : Infinity;
      r.lat = THREE.MathUtils.clamp(r.lat, lo, hi);
    }
    return r.lat - old;
  }

  function clampSegUDelta(r, deltaU) {
    const prevU = r.u;
    if (!isSegmented) {
      r.u = ((r.u + deltaU) % 1 + 1) % 1;
      if (!isCutscene && state.gameState === 'racing' && deltaU * (r.dir || 1) > 0 && isLocalHumanRacer(r)) {
        handlePlayerLapCrossing(r, prevU, Math.abs(deltaU) * state.TRACK_LENGTH);
      }
      return 0;
    }
    const sIdx = Math.floor((((r.u % 1) + 1) % 1) * numSegs) % numSegs;
    const lo = sIdx / numSegs + 0.002;
    const hi = (sIdx + 1) / numSegs - 0.003;
    const desired = r.u + deltaU;
    const clamped = THREE.MathUtils.clamp(desired, lo, hi);
    r.u = clamped;
    const actualDelta = clamped - prevU;
    if (!isCutscene && state.gameState === 'racing' && actualDelta * (r.dir || 1) > 0 && isLocalHumanRacer(r)) {
      handlePlayerLapCrossing(r, prevU, Math.abs(actualDelta) * state.TRACK_LENGTH);
    }
    return clamped - desired; // Non-zero if clamped against a portal segment edge!
  }

  function getWorldObbCenter(r, dims, f) {
    const dir = r.dir || 1;
    const yaw = (r.relYaw || 0) + (r.driftSlip || 0);
    const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
    const fwdTan = dir * cosY;
    const fwdRight = dir * sinY;
    // Use the PHYSICS position: worldPos also carries the visual-only bump/fall offsets, and
    // measuring overlap from those made later passes push the cars apart again (~3x too far)
    return r.worldPos.clone()
      .addScaledVector(f.right, -((r.bumpVisLat || 0) + (r.visLat || 0)))
      .addScaledVector(f.tan, -(r.bumpVisAlong || 0))
      .addScaledVector(f.tan, dims.centerZ * fwdTan)
      .addScaledVector(f.right, dims.centerZ * fwdRight);
  }

  // 4 solver passes + clamp spillover guarantee even 4-car wall crushes NEVER overlap!
  for (let pass = 0; pass < 4; pass++) {
    for (let i = 0; i < state.racers.length; i++) {
      for (let j = i + 1; j < state.racers.length; j++) {
        const a = state.racers[i];
        const b = state.racers[j];
        if (
          a.recoveryState !== 'none' || b.recoveryState !== 'none' ||
          a.phantomTimer > 0 || b.phantomTimer > 0 ||
          a.onShortcut !== b.onShortcut ||
          (a.onShortcut && a.activeShortcutIdx !== b.activeShortcutIdx) ||
          a.activeJumpDeckIdx !== b.activeJumpDeckIdx
        ) continue;

        // Never collide cars on different floating portal segments
        if (isSegmented && !a.onShortcut && a.activeJumpDeckIdx < 0) {
          const segA = Math.floor((((a.u % 1) + 1) % 1) * numSegs) % numSegs;
          const segB = Math.floor((((b.u % 1) + 1) % 1) * numSegs) % numSegs;
          if (segA !== segB) continue;
        }

        const dimA = getCarCollisionDims(a);
        const dimB = getCarCollisionDims(b);

        // Compute exact yaw-projected half-extents in the road (tan, right) plane (2D OBB projection!)
        const yawA = (a.relYaw || 0) + (a.driftSlip || 0);
        const yawB = (b.relYaw || 0) + (b.driftSlip || 0);
        const cA = Math.abs(Math.cos(yawA)), sA = Math.abs(Math.sin(yawA));
        const cB = Math.abs(Math.cos(yawB)), sB = Math.abs(Math.sin(yawB));
        const halfAlongA = dimA.halfLen * cA + dimA.halfW * sA;
        const halfLatA = dimA.halfW * cA + dimA.halfLen * sA;
        const halfAlongB = dimB.halfLen * cB + dimB.halfW * sB;
        const halfLatB = dimB.halfW * cB + dimB.halfLen * sB;

        const pairAlong = halfAlongA + halfAlongB + 0.14;
        const pairLat = halfLatA + halfLatB + 0.10;

        // Quick broad-phase check (generous enough to catch swept tunneling!)
        const broadR = pairAlong + pairLat + 10;
        if (a.worldPos.distanceToSquared(b.worldPos) > broadR * broadR) continue;

        const f = a.activeJumpDeckIdx >= 0 && state.courseFeatures.jumpDecks[a.activeJumpDeckIdx]
          ? sampleJumpDeckFrame(a.activeJumpDeckIdx, a.jdU)
          : (a.onShortcut && state.shortcutTracks.length
            ? sampleShortcutFrame(a.scU, 1, a.activeShortcutIdx || 0)
            : sampleTrack(a.u));

        const cPosA = getWorldObbCenter(a, dimA, f);
        const cPosB = getWorldObbCenter(b, dimB, f);
        const dx = cPosA.x - cPosB.x;
        const dy = cPosA.y - cPosB.y;
        const dz = cPosA.z - cPosB.z;

        const dUp = dx * f.up.x + dy * f.up.y + dz * f.up.z;
        if (Math.abs(dUp) > (dimA.height + dimB.height) * 0.72) continue;

        const dAlong = dx * f.tan.x + dy * f.tan.y + dz * f.tan.z;
        const dLat = dx * f.right.x + dy * f.right.y + dz * f.right.z;

        // Swept anti-tunneling check on pass 0: detect if a faster car jumped straight through a slower car in 1 frame!
        let sweptTunnel = false;
        let preAlongSign = dAlong >= 0 ? 1 : -1;
        if (pass === 0 && Math.abs(dLat) < pairLat && a.prevWorldPos && b.prevWorldPos && a.prevWorldPos.lengthSq() > 0 && b.prevWorldPos.lengthSq() > 0) {
          const pdx = a.prevWorldPos.x - b.prevWorldPos.x;
          const pdy = a.prevWorldPos.y - b.prevWorldPos.y;
          const pdz = a.prevWorldPos.z - b.prevWorldPos.z;
          const prevDAlong = pdx * f.tan.x + pdy * f.tan.y + pdz * f.tan.z;
          const prevDLat = pdx * f.right.x + pdy * f.right.y + pdz * f.right.z;
          // A real swap of front/back (not floating-point noise around zero for side-by-side cars)
          if (Math.abs(prevDLat) < pairLat * 1.15 && Math.abs(prevDAlong) < 28 && Math.abs(prevDAlong) > 0.3 && Math.abs(dAlong) > 0.05 && prevDAlong * dAlong < 0) {
            sweptTunnel = true;
            preAlongSign = prevDAlong >= 0 ? 1 : -1;
          }
        }

        if (sweptTunnel || (Math.abs(dAlong) < pairAlong && Math.abs(dLat) < pairLat)) {
          const penAlong = sweptTunnel ? (pairAlong + Math.abs(dAlong)) : (pairAlong - Math.abs(dAlong));
          const penLat = pairLat - Math.abs(dLat);

          // Heavy brawlers (Gotham Wedge, Omega War-Rig, Titan Vanguard) physically push lighter cars harder!
          const aLocked = a.riftFlipTimer > 0 || (isCutscene && state.menuStep === 'car' && isAnyHumanRacer(a));
          const bLocked = b.riftFlipTimer > 0 || (isCutscene && state.menuStep === 'car' && isAnyHumanRacer(b));
          // Contact mass by driving class: bruisers shove, drifters / speedsters get knocked about
          const massA = carMass(a.driveClass, a.stats?.weight);
          const massB = carMass(b.driveClass, b.stats?.weight);
          const [shareA, shareB] = separationShares(massA, massB);
          const wA = aLocked ? 0.0 : (bLocked ? 1.0 : shareA);
          const wB = bLocked ? 0.0 : (aLocked ? 1.0 : shareB);
          const latBeforeA = a.lat;
          const latBeforeB = b.lat;
          const uBeforeA = a.u;
          const uBeforeB = b.u;
          let contactStrength = 0;

          const latSign = Math.abs(dLat) > 0.01 ? (dLat >= 0 ? 1 : -1) : (a.lat >= b.lat ? 1 : -1);
          const alongSign = sweptTunnel ? preAlongSign : (dAlong >= 0 ? 1 : -1);

          if (!sweptTunnel && (penLat <= penAlong || aLocked || bLocked)) {
            // SIDE-TO-SIDE FENDER BUMP (with wall-clamp spillover so cars pinned against rails NEVER overlap!)
            const pushLat = penLat + 0.10;
            const dA = latSign * pushLat * wA;
            const dB = -latSign * pushLat * wB;
            if (a.onShortcut) {
              a.scLat += dA;
              b.scLat += dB;
              const errA = clampLatToRoad(a);
              const errB = clampLatToRoad(b);
              if (Math.abs(errA) > 0.001 && !bLocked) { b.scLat += errA; clampLatToRoad(b); }
              if (Math.abs(errB) > 0.001 && !aLocked) { a.scLat += errB; clampLatToRoad(a); }
            } else if (a.activeJumpDeckIdx >= 0) {
              a.jdLat += dA;
              b.jdLat += dB;
              const errA = clampLatToRoad(a);
              const errB = clampLatToRoad(b);
              if (Math.abs(errA) > 0.001 && !bLocked) { b.jdLat += errA; clampLatToRoad(b); }
              if (Math.abs(errB) > 0.001 && !aLocked) { a.jdLat += errB; clampLatToRoad(a); }
            } else {
              a.lat += dA;
              b.lat += dB;
              const errA = clampLatToRoad(a);
              const errB = clampLatToRoad(b);
              if (Math.abs(errA) > 0.001 && !bLocked) { b.lat += errA; clampLatToRoad(b); }
              if (Math.abs(errB) > 0.001 && !aLocked) { a.lat += errB; clampLatToRoad(a); }
            }
            // Impulse from how hard they closed sideways (a sits on the +latSign side of b)
            const closing = Math.max(0, -((a.latVel || 0) - (b.latVel || 0)) * latSign);
            contactStrength = Math.max(contactStrength, closing);
            if (pass === 0) {
              const [kA, kB] = sideImpulse(aLocked ? 1e6 : massA, bLocked ? 1e6 : massB, closing);
              // Humans steer by heading, so the shove becomes a small yaw nudge away from the hit;
              // AI cars take it as lateral velocity and re-aim a little wide
              const nudge = (r, k, sgn) => {
                if (isAnyHumanRacer(r)) {
                  r.relYaw = THREE.MathUtils.clamp((r.relYaw || 0) + sgn * (r.dir || 1) * (k / Math.max(20, Math.abs(r.speed) || 20)), -0.6, 0.6);
                } else {
                  r.latVel = (r.latVel || 0) + sgn * k;
                  r.aiTargetLat = r.lat + sgn * Math.min(3, 0.9 + k * 0.25);
                }
              };
              nudge(a, kA, latSign);
              nudge(b, kB, -latSign);
              // A hard side hit scrubs a little speed, mostly from the lighter car
              const scrub = Math.min(0.06, closing * 0.004);
              a.speed *= 1 - scrub * wA;
              b.speed *= 1 - scrub * wB;
            }
          } else {
            // NOSE-TO-TAIL / HEAD-ON BUMPER COLLISION (with portal-segment clamp spillover!)
            const pushDist = penAlong + 0.12;
            const activeLen = a.activeJumpDeckIdx >= 0 && state.courseFeatures.jumpDecks[a.activeJumpDeckIdx]
              ? (state.courseFeatures.jumpDecks[a.activeJumpDeckIdx].length || 1)
              : (a.onShortcut ? ((state.shortcutTracks[a.activeShortcutIdx || 0] && state.shortcutTracks[a.activeShortcutIdx || 0].length) || 1) : state.TRACK_LENGTH);
            const dU = pushDist / activeLen;
            if (a.activeJumpDeckIdx >= 0) {
              a.jdU = THREE.MathUtils.clamp(a.jdU + alongSign * dU * wA, 0.01, 0.98);
              b.jdU = THREE.MathUtils.clamp(b.jdU - alongSign * dU * wB, 0.01, 0.98);
            } else if (a.onShortcut) {
              a.scU = THREE.MathUtils.clamp(a.scU + alongSign * dU * wA, 0.01, 0.99);
              b.scU = THREE.MathUtils.clamp(b.scU - alongSign * dU * wB, 0.01, 0.99);
            } else {
              const errUA = clampSegUDelta(a, alongSign * dU * wA);
              const errUB = clampSegUDelta(b, -alongSign * dU * wB);
              if (Math.abs(errUA) > 1e-6 && !bLocked) clampSegUDelta(b, errUA);
              if (Math.abs(errUB) > 1e-6 && !aLocked) clampSegUDelta(a, errUB);
            }

            // Elastic bumper momentum transfer + slight side deflection so cars never lock bumpers!
            const sameDir = (a.dir || 1) === (b.dir || 1);
            if (sameDir) {
              const dir = a.dir || 1;
              const aIsFront = (alongSign * dir) >= 0;
              const front = aIsFront ? a : b;
              const rear = aIsFront ? b : a;
              if (rear.speed > front.speed && pass === 0) {
                contactStrength = Math.max(contactStrength, rear.speed - front.speed);
                const frontMax = Math.min(126, 86 * (front.stats?.topSpeedMult || 1) * (1 + (((front.stats?.boostMult) || 1) - 1) * 0.45));
                const mFront = front === a ? massA : massB;
                const mRear = rear === a ? massA : massB;
                const [fs, rs] = rearEndTransfer(front.speed, rear.speed, mFront, mRear);
                front.speed = Math.min(frontMax, fs);
                rear.speed = Math.max(12, rs);
              }
            } else {
              // Head-on clash (e.g., Reverse Lap crossover): bounce cleanly apart sideways!
              const sideKick = latSign * 1.65;
              if (!a.onShortcut && a.activeJumpDeckIdx < 0) {
                a.lat += sideKick * wA;
                b.lat -= sideKick * wB;
                clampLatToRoad(a);
                clampLatToRoad(b);
              }
              contactStrength = Math.max(contactStrength, Math.abs(a.speed) + Math.abs(b.speed));
              a.speed *= 1 - 0.3 * wA;
              b.speed *= 1 - 0.3 * wB;
            }
            if (!a.onShortcut && a.activeJumpDeckIdx < 0) {
              a.lat += latSign * 0.45 * wA;
              b.lat -= latSign * 0.45 * wB;
              clampLatToRoad(a);
              clampLatToRoad(b);
            }
          }

          // The physics snaps cars apart; the car bodies glide apart instead (offset that springs back)
          if (!a.onShortcut && a.activeJumpDeckIdx < 0) {
            const L = state.TRACK_LENGTH || 2400;
            const wrapD = (x) => (x > 0.5 ? x - 1 : (x < -0.5 ? x + 1 : x));
            a.bumpVisLat = THREE.MathUtils.clamp((a.bumpVisLat || 0) - (a.lat - latBeforeA), -2.5, 2.5);
            b.bumpVisLat = THREE.MathUtils.clamp((b.bumpVisLat || 0) - (b.lat - latBeforeB), -2.5, 2.5);
            a.bumpVisAlong = THREE.MathUtils.clamp((a.bumpVisAlong || 0) - wrapD(a.u - uBeforeA) * L, -2.5, 2.5);
            b.bumpVisAlong = THREE.MathUtils.clamp((b.bumpVisAlong || 0) - wrapD(b.u - uBeforeB) * L, -2.5, 2.5);
          }

          // Immediately sync visual meshes so cars are visibly solid on this exact frame!
          if (a.activeJumpDeckIdx >= 0 && state.courseFeatures.jumpDecks[a.activeJumpDeckIdx]) {
            const jfA = sampleJumpDeckFrame(a.activeJumpDeckIdx, Math.min(1, a.jdU));
            const jfB = sampleJumpDeckFrame(b.activeJumpDeckIdx, Math.min(1, b.jdU));
            a.worldPos.copy(jfA.pos).addScaledVector(jfA.right, a.jdLat).addScaledVector(jfA.up, 0.12 + (a.stats?.hoverHeight || 0));
            b.worldPos.copy(jfB.pos).addScaledVector(jfB.right, b.jdLat).addScaledVector(jfB.up, 0.12 + (b.stats?.hoverHeight || 0));
            a.visual.root.position.copy(a.worldPos);
            b.visual.root.position.copy(b.worldPos);
          } else if (a.onShortcut && state.shortcutTracks.length) {
            const sfA = sampleShortcutFrame(a.scU, 1, a.activeShortcutIdx || 0);
            const sfB = sampleShortcutFrame(b.scU, 1, b.activeShortcutIdx || 0);
            a.worldPos.copy(sfA.pos).addScaledVector(sfA.right, a.scLat).addScaledVector(sfA.up, 0.14 + (a.stats?.hoverHeight || 0));
            b.worldPos.copy(sfB.pos).addScaledVector(sfB.right, b.scLat).addScaledVector(sfB.up, 0.14 + (b.stats?.hoverHeight || 0));
            a.visual.root.position.copy(a.worldPos);
            b.visual.root.position.copy(b.worldPos);
          } else {
            updateRacerTransform(a, 0.001);
            updateRacerTransform(b, 0.001);
          }

          // Comic FX, sparks & shield knockouts (on first pass only!)
          if (pass === 0 && a.bumpCooldown <= 0 && b.bumpCooldown <= 0) {
            // Effects scale with how hard the hit was: a rub is quiet, only a real smash shouts
            const tier = contactTier(contactStrength);
            a.bumpCooldown = tier === 'rub' ? 0.3 : 0.65;
            b.bumpCooldown = a.bumpCooldown;
            const mid = a.worldPos.clone().lerp(b.worldPos, 0.5);

            if (!isCutscene && (isAnyHumanRacer(a) || isAnyHumanRacer(b))) {
              if (a.shieldTimer > 0 && b.shieldTimer <= 0) {
                spinOutRacer(b, 'BOOM!!');
              } else if (b.shieldTimer > 0 && a.shieldTimer <= 0) {
                spinOutRacer(a, 'BOOM!!');
              }
              if (isLocalHumanRacer(a) || isLocalHumanRacer(b)) {
                const me = isLocalHumanRacer(a) ? a : b;
                const them = me === a ? b : a;
                const heavierThem = carMass(them.driveClass, them.stats?.weight) > carMass(me.driveClass, me.stats?.weight) * 1.3;
                if (tier === 'rub') {
                  addCameraShake(me, 0.08);
                  sound.playImpact(0.18);
                } else if (tier === 'bump') {
                  addCameraShake(me, heavierThem ? 0.35 : 0.22);
                  sound.playImpact(0.5);
                  spawnComicBubble(heavierThem ? 'OOF!' : 'BUMP!', mid, 'impact', 0.8);
                } else {
                  addCameraShake(me, heavierThem ? 0.8 : 0.6);
                  sound.playImpact(0.95);
                  const words = ['KRAK-OOM!', 'POW!', 'BAM!', 'WHAM!'];
                  spawnComicBubble(words[Math.floor(Math.random() * words.length)], mid, 'impact', 1.2);
                  setCaption('CRASH!', heavierThem ? 'BRUISER HIT!' : 'HEAVY HIT!', 1.6);
                }
              }
            }

            // Visual spark burst aligned to local f.up (so sparks erupt cleanly off upside-down roads too!)
            const sparkCount = isCutscene ? 3 : (tier === 'rub' ? 2 : (tier === 'bump' ? 5 : 9));
            for (let s = 0; s < sparkCount; s++) {
              const sparkVel = new THREE.Vector3(
                (Math.random() - 0.5) * 20,
                (Math.random() - 0.5) * 8,
                (Math.random() - 0.5) * 20
              ).addScaledVector(f.up, 5 + Math.random() * 8);
              spawnKirbyParticle(
                mid.clone().addScaledVector(f.up, 1.0),
                sparkVel,
                s % 2 === 0 ? 'yellow' : 'crimson'
              );
            }
          }
        }
      }
    }
  }
}

