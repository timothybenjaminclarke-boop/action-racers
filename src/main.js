import * as THREE from 'three';
import { updateBlackHoleVisual } from './track/blackHole.js';
import { buildAmbience, updateAmbience, clearAmbienceFlash } from './fx/ambience.js';
import { startFlyover, updateFlyover, skipFlyover, isFlyoverActive, cancelFlyover } from './story/flyover.js';
import { HOP_DURATION } from './config/constants.js';
import { COURSES, GRAND_PRIXS, INTRO_COURSE } from './data/courses.js';
import { CAR_SCHEMES, RACER_DEFS } from './data/vehicles.js';
import {
  state,
  isIntroMode,
  isTimeTrial,
  isLocal2P,
  isOnline2P,
  onlineSeat,
  onlineHumanSeats,
  getLocalPrimaryRacer,
  isLocalHumanRacer,
  addCameraShake,
} from './state/gameState.js';
import { dom } from './ui/dom.js';
import { sound } from './audio/ComicSoundEngine.js';
import {
  canvas,
  renderer,
  scene,
  composer,
  bloomPass,
  skyMat,
  abyssMat,
  worldGroup,
  disposeObject3D,
  camera,
  cameraP2,
} from './rendering/scene.js';
import { getThemeTextures, boostPadTexture } from './rendering/textures.js';
import {
  worldUp,
  smoothstep01,
  buildTrackGeometry,
  buildBoostPads,
} from './track/trackEngine.js';
import { buildCourseFeatures } from './track/courseFeatures.js';
import {
  rebuildTrackClearanceCache,
  buildMetropolisSkyline,
  buildFortressDecor,
  buildPhantomDecor,
  buildSkyscraperDecor,
  buildSpaceDecor,
  buildGothamDecor,
  buildAtlantisDecor,
  buildThemysciraDecor,
  buildApokolipsDecor,
  buildSpeedForceDecor,
  buildOaDecor,
  buildWatchtowerDecor,
  buildHarbourDecor,
  buildCanyonDecor,
  buildCarnivalDecor,
  buildRetroDecor,
  buildStormDecor,
  buildBlackHoleDecor,
  buildAsteroidsDecor,
  buildWormholeDecor,
  buildStarBattleDecor,
} from './track/decor.js';
import {
  createVehicleMesh,
  createRescueDroneMesh,
  computeCarCollisionDims,
  applyCarLivery,
} from './vehicles/vehicleBuilder.js';
import {
  spawnComicBubble,
  updateFX,
  clearTransientRaceFX,
  resizeSpeedLinesCanvas,
  drawSpeedLines,
} from './fx/fxSystem.js';
import {
  buildItemBoxes,
  activatePowerup,
  activateSuperAbility,
  updatePowerupWorld,
  spinOutRacer,
  microStunRacer,
  bindPowerupHooks,
} from './gameplay/powerups.js';
import {
  getSortedRacers,
  triggerAirborne,
  updateRacerTransform,
  updatePlayerPhysics,
  updateHumanRacerPhysics,
  updateCourseFeatures,
  updateAIRacer,
  applyExhaustFlames,
  resolveCarCollisions,
  bindPhysicsHooks,
} from './gameplay/physics.js';
import {
  updateCameraAspects,
  snapCameraToPlayer,
  updateCamera,
} from './gameplay/camera.js';
import { rebuildMinimapBounds } from './ui/minimap.js';
import {
  announceSR,
  ordinal,
  setCaption,
  showCallout,
  updateDirectionHUD,
  updateGpHUD,
  syncMuteUI,
  toggleMute,
  toggleMusic,
  toggleAllAudio,
  updatePowerupHUD,
  updateHUD,
  resetHudCache,
} from './ui/hud.js';
import {
  INTRO_STEPS,
  createIntroState,
  stepIntroTutorial,
} from './gameplay/introTutorial.js';
import {
  getActiveDifficultyScale,
  assignRivalCarsForEvent,
  syncOverlayInert,
  renderGpPicker,
  renderCoursePicker,
  setRaceMode,
  syncP2GarageTabsUI,
  renderCarPicker,
  renderCarTierTabs,
  selectPlayerCarScheme,
  updateStartButtonLabel,
  positionGarageShowroom,
  setMenuStep,
  openMainMenu,
  showFinishScreen,
  startGrandPrix,
  populateAdminControls,
  setAdminMode,
  syncAdminBar,
  openInstructionsDialog,
  setupInstructionsDialogLifecycle,
  bindMenuHooks,
} from './ui/menus.js';
import {
  sendOnlineMsg,
  sendOnlineStartRace,
  applyRemoteRacerSnapshot,
  leaveOnlineRoom,
  hostOnlineRoom,
  joinOnlineRoom,
  setMultiplayerMode,
  tickOnlineNetworkSend,
  bindOnlineHooks,
  broadcastRoster,
} from './net/onlineMultiplayer.js';
import { createInputController } from './utils/inputState.js';
import { resetCarnival, buildCarnivalPadRings, updateCarnival } from './track/carnival.js';
import { funnelBank } from './utils/maelstromMath.js';
import { buildMaelstromDecor, getMaelstromEnginePitch, updateMaelstrom } from './track/maelstrom.js';
import { buildFoundryDecor, updateFoundry } from './track/foundry.js';
import { updateDreadnought } from './track/dreadnought.js';
import { updateRooftops } from './track/rooftops.js';
import { updateDrawbridge } from './track/drawbridge.js';
import { startTTGhost, updateTTGhost } from './gameplay/ttGhost.js';
import { updateStorm, takeStormCaption } from './track/storm.js';
import { sanitizeRoomCode } from './utils/protocol.js';
import { getNextUnlockedCourseIdx } from './utils/progression.js';

// =========================================================================
// 1. INITIALIZE RACERS, RESCUE DRONES & INPUT CONTROLLER
// =========================================================================
const inputCtrl = createInputController(isLocal2P);
const { keys, keysP2 } = inputCtrl;

function clearAllInputs() {
  inputCtrl.clearAll();
  for (const prev of state.gpPrevButtons) {
    prev.item = false;
    prev.ability = false;
    prev.hop = false;
  }
}

state.racers = RACER_DEFS.map((def, idx) => {
  const initScheme = CAR_SCHEMES[idx % CAR_SCHEMES.length];
  const visual = createVehicleMesh(initScheme);
  visual.root.scale.setScalar(initScheme.stats?.scale || 1.0);
  scene.add(visual.root);
  return {
    ...def,
    visual,
    schemeId: initScheme.id,
    isSuperCar: Boolean(initScheme.isSuperCar),
    abilityType: initScheme.abilityType || null,
    abilityIcon: initScheme.abilityIcon || '✦',
    abilityName: initScheme.abilityName || 'SPECIAL',
    abilityDuration: initScheme.abilityDuration || 3.6,
    livery: { ...initScheme.livery },
    mapColor: initScheme.mapColor,
    stats: { ...initScheme.stats },
    collisionDims: computeCarCollisionDims(visual.bodyBounds, initScheme.stats?.scale || 1.0),
    u: def.startU,
    lat: def.startLat,
    latVel: 0,
    relYaw: 0,
    deckElev: 0,
    speed: 0,
    steerAngle: 0,
    driftSlip: 0,
    isDrifting: false,
    driftDir: 0,
    driftCharge: 0,
    driftTier: 0,
    hopTimer: 0,
    hopHeight: 0,
    miniTurboTimer: 0,
    nitro: 40,
    isBoosting: false,
    padBoostTimer: 0,
    heldPowerup: null,
    rouletteTimer: 0,
    rouletteTick: 0,
    rouletteDisplayIdx: 0,
    shieldTimer: 0,
    frozenTimer: 0,
    spinTimer: 0,
    spinAngle: 0,
    phantomTimer: 0,
    magnetTimer: 0,
    magnetSlowTimer: 0,
    onShortcut: false,
    activeShortcutIdx: 0,
    scU: 0,
    scLat: 0,
    scDir: 1,
    activeJumpDeckIdx: -1,
    jdU: 0,
    jdLat: 0,
    jumpDeckCooldown: 0,
    shortcutCooldown: 0,
    itemCooldown: 0,
    superCharge: 100,
    superOverdriveTimer: 0,
    glideTimer: 0,
    gliderActive: false,
    microStunTimer: 0,
    halfPipeWall: 0,
    halfPipePumpTimer: 0,
    solarChargeTimer: 0,
    apexDriftBonusTimer: 0,
    prevPipeElev: 0,
    grappleActive: false,
    grappleAnchorPos: null,
    grappleCooldown: 0,
    trackBoostBonus: 0,
    driftZoneCooldown: 0,
    blackHoleWarnTimer: 0,
    aiPowerupTimer: 2.5 + Math.random() * 3,
    aiSplitChoice: idx % 2 === 0 ? -1 : 1,
    recoveryState: 'none',
    recoveryTimer: 0,
    airTime: 0,
    airOriginY: 0,
    airOriginH: 0,
    airUp: new THREE.Vector3(0, 1, 0),
    airOriginU: 0,
    airWasShortcut: false,
    prevU: def.startU,
    prevLat: def.startLat,
    prevWorldPos: new THREE.Vector3(),
    crestCooldown: 0,
    featureCooldown: 0,
    lightningChain: 0,
    lightningTimer: 0,
    fallPos: new THREE.Vector3(),
    fallVel: new THREE.Vector3(),
    rescueStartPos: new THREE.Vector3(),
    rescueTargetPos: new THREE.Vector3(),
    rescueTargetU: 0,
    rescueTargetLat: 0,
    dir: 1,
    riftFlipTimer: 0,
    riftFlipDuration: 1.45,
    riftFlipTargetDir: 1,
    riftFlipOrbitAngle: 0,
    lapCooldown: 0,
    invulnTimer: 0,
    lap: 1,
    totalProgress: def.startU - 1,
    finished: false,
    finishTime: 0,
    bumpCooldown: 0,
    padCooldown: 0,
    aiLaneTimer: 1 + Math.random() * 2,
    aiTargetLat: def.startLat,
    worldPos: new THREE.Vector3(),
  };
});
state.player = state.racers[0];
state.rescueDrone = createRescueDroneMesh();
state.rescueDroneP2 = createRescueDroneMesh();

// =========================================================================
// 2. MULTI-COURSE LOADER & RACE LIFECYCLE
// =========================================================================
function loadCourse(courseOrIndex) {
  let course;
  if (courseOrIndex === 'intro' || courseOrIndex === INTRO_COURSE) {
    course = INTRO_COURSE;
  } else {
    state.currentCourseIdx = ((courseOrIndex % COURSES.length) + COURSES.length) % COURSES.length;
    course = COURSES[state.currentCourseIdx];
  }
  state.currentCourse = course;
  state.TRACK_WIDTH = course.width;
  state.TRACK_SAMPLES = course.samples;

  clearTransientRaceFX();
  disposeObject3D(worldGroup);
  worldGroup.clear();
  state.animatedGlobes.length = 0;
  state.searchlights.length = 0;
  state.animatedPortals.length = 0;
  state.portalDividers.length = 0;

  // Per-course lighting: daylight tracks tone the neon glow down so bright scenes don't glare white
  const look = course.look || {};
  bloomPass.strength = look.bloomStrength ?? 0.42;
  bloomPass.threshold = look.bloomThreshold ?? 0.74;
  renderer.toneMappingExposure = look.exposure ?? 1.08;

  const themeTex = getThemeTextures(course.theme || 'metropolis');
  skyMat.map = themeTex.sky;
  skyMat.needsUpdate = true;
  // Safe defaults so a course missing these never renders a white sky or a pure-black ground
  scene.background = new THREE.Color(course.fogColor ?? 0x0a0d24);
  scene.fog = new THREE.FogExp2(course.fogColor ?? 0x0a0d24, course.fogDensity ?? 0.0005);
  abyssMat.color.setHex(course.abyssColor ?? 0x101633);
  state.trackDir = 1;
  updateDirectionHUD(1);

  if (dom.gameCanvas) {
    dom.gameCanvas.setAttribute('aria-label', `3D ${course.name} comic arcade racing track`);
  }

  state.trackFrames = [];
  const rawPts = [];
  const rawTans = [];
  const segRanges = [];

  if (course.segments && course.segments.length > 1) {
    const numSegs = course.segments.length;
    const segSize = Math.floor(state.TRACK_SAMPLES / numSegs);
    state.TRACK_SAMPLES = segSize * numSegs;
    let totalL = 0;
    course.segments.forEach((segPts, sIdx) => {
      const segCurve = new THREE.CatmullRomCurve3(segPts, false, 'catmullrom', 0.5);
      totalL += segCurve.getLength();
      const start = sIdx * segSize;
      const end = start + segSize - 1;
      for (let k = 0; k < segSize; k++) {
        const localT = k / (segSize - 1);
        rawPts.push(segCurve.getPointAt(localT));
        rawTans.push(segCurve.getTangentAt(localT).normalize());
        segRanges.push([start, end]);
      }
    });
    state.TRACK_LENGTH = totalL;
  } else {
    const curve = new THREE.CatmullRomCurve3(course.controlPoints, true, 'catmullrom', 0.5);
    state.TRACK_LENGTH = curve.getLength();
    for (let i = 0; i < state.TRACK_SAMPLES; i++) {
      const u = i / state.TRACK_SAMPLES;
      rawPts.push(curve.getPointAt(u));
      rawTans.push(curve.getTangentAt(u).normalize());
    }
  }

  const isSegmented = Boolean(course.segments && course.segments.length > 1);
  const N = state.TRACK_SAMPLES;
  const neighborIdx = (idx, off) => {
    if (isSegmented) {
      const [s0, s1] = segRanges[idx];
      return THREE.MathUtils.clamp(idx + off, s0, s1);
    }
    return (idx + off + N) % N;
  };
  const segLen = state.TRACK_LENGTH / N;

  if (course.useParallelTransport) {
    const ptUps = [];
    const ptRights = [];
    const t0 = rawTans[0];
    const r0 = new THREE.Vector3().crossVectors(t0, worldUp).normalize();
    const u0 = new THREE.Vector3().crossVectors(r0, t0).normalize();
    ptUps.push(u0.clone());
    ptRights.push(r0.clone());

    for (let i = 1; i < N; i++) {
      const prevT = rawTans[i - 1];
      const currT = rawTans[i];
      const axis = new THREE.Vector3().crossVectors(prevT, currT);
      const axisLen = axis.length();
      let nextUp = ptUps[i - 1].clone();
      if (axisLen > 1e-6) {
        axis.divideScalar(axisLen);
        const ang = Math.acos(THREE.MathUtils.clamp(prevT.dot(currT), -1, 1));
        nextUp.applyAxisAngle(axis, ang);
      }
      const levelW = smoothstep01((0.48 - Math.abs(currT.y)) / 0.28) * smoothstep01((nextUp.y - 0.35) / 0.45) * 0.14;
      if (levelW > 0.001) {
        const flatRight = new THREE.Vector3().crossVectors(currT, worldUp).normalize();
        const flatUp = new THREE.Vector3().crossVectors(flatRight, currT).normalize();
        nextUp.lerp(flatUp, levelW).normalize();
      }
      const nextRight = new THREE.Vector3().crossVectors(currT, nextUp).normalize();
      nextUp = new THREE.Vector3().crossVectors(nextRight, currT).normalize();
      ptUps.push(nextUp);
      ptRights.push(nextRight);
    }

    const lastUp = ptUps[N - 1];
    const seamRoll = Math.atan2(lastUp.dot(r0), lastUp.dot(u0));
    if (Math.abs(seamRoll) > 1e-4) {
      const blendLen = Math.min(32, Math.floor(N / 6));
      for (let k = 0; k < blendLen; k++) {
        const idx = N - blendLen + k;
        const frac = smoothstep01((k + 1) / blendLen);
        const corr = -seamRoll * frac;
        ptUps[idx].applyAxisAngle(rawTans[idx], corr).normalize();
        ptRights[idx].crossVectors(rawTans[idx], ptUps[idx]).normalize();
        ptUps[idx].crossVectors(ptRights[idx], rawTans[idx]).normalize();
      }
    }

    const rawCurv = new Float32Array(N);
    const rawVertCurv = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const tPrev = rawTans[neighborIdx(i, -1)];
      const tNext = rawTans[neighborIdx(i, 1)];
      const dTan = new THREE.Vector3().subVectors(tNext, tPrev);
      rawCurv[i] = dTan.dot(ptRights[i]) / (2 * segLen);
      rawVertCurv[i] = dTan.dot(ptUps[i]) / (2 * segLen);
    }
    for (let i = 0; i < N; i++) {
      let sumC = 0;
      let sumV = 0;
      for (let k = -2; k <= 2; k++) {
        sumC += rawCurv[neighborIdx(i, k)];
        sumV += rawVertCurv[neighborIdx(i, k)];
      }
      const curv = sumC / 5;
      const vertCurv = sumV / 5;
      const bankWeight = smoothstep01((ptUps[i].y - 0.55) / 0.35);
      const bank = bankWeight * THREE.MathUtils.clamp(curv * 14, -0.22, 0.22);
      const cosB = Math.cos(bank);
      const sinB = Math.sin(bank);
      const right = new THREE.Vector3().addScaledVector(ptRights[i], cosB).addScaledVector(ptUps[i], sinB).normalize();
      const up = new THREE.Vector3().addScaledVector(ptUps[i], cosB).addScaledVector(ptRights[i], -sinB).normalize();
      state.trackFrames.push({ pos: rawPts[i], tan: rawTans[i], right, up, bank, curvature: curv, vertCurv });
    }
  } else {
    const rawBanks = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const prev = rawTans[neighborIdx(i, -2)];
      const next = rawTans[neighborIdx(i, 2)];
      const crossY = prev.z * next.x - prev.x * next.z;
      rawBanks[i] = THREE.MathUtils.clamp(crossY * 1.75, -0.25, 0.25);
    }

    const smoothBanks = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      let sumB = 0;
      for (let k = -6; k <= 6; k++) sumB += rawBanks[neighborIdx(i, k)];
      smoothBanks[i] = sumB / 13;
    }

    for (let i = 0; i < N; i++) {
      const pos = rawPts[i];
      const tan = rawTans[i];
      const rightFlat = new THREE.Vector3().crossVectors(tan, worldUp).normalize();
      const upFlat = new THREE.Vector3().crossVectors(rightFlat, tan).normalize();
      const baseBank = smoothBanks[i];
      let twistAngle = 0;
      if (course.corkscrewTwistZones) {
        const uNow = i / N;
        for (const tw of course.corkscrewTwistZones) {
          if (uNow >= tw.start && uNow <= tw.end) {
            const frac = (uNow - tw.start) / (tw.end - tw.start);
            twistAngle += (tw.turns || 1) * Math.PI * 2 * smoothstep01(frac);
          }
        }
      }
      let invertRoll = 0;
      if (course.invertedSegments && course.segments && course.segments.length > 1) {
        const segIdx = Math.floor((i / N) * course.segments.length);
        if (course.invertedSegments.includes(segIdx)) invertRoll = Math.PI;
      }
      let bank = invertRoll ? -baseBank : baseBank;
      // Maelstrom: lean the road into the whirlpool (inner edge down), steeper the deeper you go
      if (course.maelstrom) {
        const extra = funnelBank(course.maelstrom, i / N);
        if (extra > 0) {
          const c = course.maelstrom.center;
          const inward = rightFlat.x * (c.x - pos.x) + rightFlat.z * (c.z - pos.z);
          bank -= Math.sign(inward) * extra;
        }
      }
      const totalRoll = bank + twistAngle + invertRoll;
      const cosB = Math.cos(totalRoll);
      const sinB = Math.sin(totalRoll);
      const right = new THREE.Vector3().addScaledVector(rightFlat, cosB).addScaledVector(upFlat, sinB).normalize();
      const up = new THREE.Vector3().addScaledVector(upFlat, cosB).addScaledVector(rightFlat, -sinB).normalize();
      state.trackFrames.push({ pos, tan, right, up, bank, curvature: 0, vertCurv: 0 });
    }
    const finalRawCurv = new Float32Array(N);
    const finalRawVert = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const tPrev = rawTans[neighborIdx(i, -1)];
      const tNext = rawTans[neighborIdx(i, 1)];
      const dTan = new THREE.Vector3().subVectors(tNext, tPrev);
      finalRawCurv[i] = dTan.dot(state.trackFrames[i].right) / (2 * segLen);
      finalRawVert[i] = dTan.dot(state.trackFrames[i].up) / (2 * segLen);
    }
    for (let i = 0; i < N; i++) {
      let sumC = 0;
      let sumV = 0;
      for (let k = -2; k <= 2; k++) {
        sumC += finalRawCurv[neighborIdx(i, k)];
        sumV += finalRawVert[neighborIdx(i, k)];
      }
      state.trackFrames[i].curvature = sumC / 5;
      state.trackFrames[i].vertCurv = sumV / 5;
    }
  }

  resetCarnival(course);
  buildTrackGeometry(course);
  buildCourseFeatures(course);
  buildBoostPads(course);
  buildItemBoxes(course);
  buildCarnivalPadRings(course);

  // Precompute flat clearance array ONCE before decor placement (eliminates ~250k allocations/load!)
  rebuildTrackClearanceCache();

  const decorBuilders = {
    metropolis: () => buildMetropolisSkyline(),
    fortress: () => buildFortressDecor(course),
    phantom: () => buildPhantomDecor(course),
    skyscraper: () => buildSkyscraperDecor(course),
    space: () => buildSpaceDecor(course),
    gotham: () => buildGothamDecor(course),
    atlantis: () => buildAtlantisDecor(course),
    apokolips: () => buildApokolipsDecor(course), // retired track (archive/retired-tracks.js)
    speedforce: () => buildSpeedForceDecor(course),
    oa: () => buildOaDecor(course),
    watchtower: () => buildWatchtowerDecor(course), // retired track (archive/retired-tracks.js)
    harbour: () => buildHarbourDecor(course),
    canyon: () => buildCanyonDecor(course),
    carnival: () => buildCarnivalDecor(course),
    retro: () => buildRetroDecor(course),
    storm: () => buildStormDecor(course),
    themyscira: () => buildThemysciraDecor(course), // retired track (archive/retired-tracks.js)
    blackhole: () => buildBlackHoleDecor(course),
    asteroids: () => buildAsteroidsDecor(course),
    wormhole: () => buildWormholeDecor(course),
    starbattle: () => buildStarBattleDecor(course),
    maelstrom: () => buildMaelstromDecor(course),
    foundry: () => buildFoundryDecor(course),
  };
  (decorBuilders[course.theme] || decorBuilders.metropolis)();
  buildAmbience(course.theme, camera.position);

  // Pre-render static minimap cache once per course load
  rebuildMinimapBounds();

  if (dom.minimapTitleEl) dom.minimapTitleEl.textContent = course.mapTitle;
  if (!course.isIntro && dom.adminTrackSelectEl) dom.adminTrackSelectEl.value = String(state.currentCourseIdx);
  updateStartButtonLabel();
  if (!course.isIntro) renderCoursePicker();
}

function startIntroTrack() {
  if (state.mpMode !== '1p') {
    setMultiplayerMode('1p');
  }
  state.gpSession.active = false;
  state.isIntroMode = true;
  state.intro = createIntroState();
  state.sessionTaintedByAdmin = state.adminMode;
  state.lastFinishOrder = null;
  // Keep the player's chosen car (first-timers are already on the starter car)
  loadCourse(INTRO_COURSE);
  resetRace(false);
}

function resetRace(useCarryoverGrid = false) {
  cancelFlyover();
  dom.hudEl.classList.remove('flyover-hud');
  clearAllInputs();
  if (document.activeElement && typeof document.activeElement.blur === 'function') {
    document.activeElement.blur();
  }
  state.localSoloRacerIdx = 0;
  state.driftBubbleCooldown = 0;
  state.boostBubbleCooldown = 0;
  state.ttLapStart = 0;
  state.ttLapTimes = [];
  startTTGhost(); // record this run; replay the track-record ghost in time trials
  // Clear stale remote snapshots so Host rematches NEVER read previous race finish flags!
  state.online.remoteTargets = {};
  resetHudCache();

  const finishU = (state.currentCourse && state.currentCourse.finishU) ? state.currentCourse.finishU : 0;
  const isPortalCourse = Boolean(state.currentCourse && state.currentCourse.segments && state.currentCourse.segments.length > 1);
  const wrapU = (v) => ((v % 1) + 1) % 1;
  // Staggered two-wide grid, one slot per car (six cars = three rows)
  const gridOffsets = state.racers.map((_, k) => -0.006 - 0.005 * k);
  const gridLats = state.racers.map((_, k) => (k % 2 === 0 ? -4.2 : 4.2));
  const gridSlots = gridOffsets.map((off, idx) => ({
    u: isPortalCourse ? Math.max(0.015, finishU + off) : wrapU(finishU + off),
    lat: gridLats[idx],
    prog: off,
  }));
  const order = (useCarryoverGrid && Array.isArray(state.lastFinishOrder) && state.lastFinishOrder.length === state.racers.length)
    ? state.lastFinishOrder
    : state.racers.map((r) => r.id);
  let playerGridSlot = 1;
  const primary = getLocalPrimaryRacer();

  assignRivalCarsForEvent();
  updateGpHUD();

  const ttMode = isTimeTrial();
  const introMode = isIntroMode();
  const soloMode = ttMode || introMode;
  if (introMode) {
    state.intro = createIntroState();
  }
  state.racers.forEach((r) => {
    const slotIdx = Math.max(0, Math.min(state.racers.length - 1, order.indexOf(r.id)));
    const slot = gridSlots[slotIdx];
    if (r === primary) playerGridSlot = slotIdx + 1;

    r.u = soloMode ? gridSlots[0].u : slot.u;
    r.lat = soloMode ? 0 : slot.lat;
    r.latVel = 0;
    r.relYaw = 0;
    r.deckElev = 0;
    r.speed = 0;
    r.steerAngle = 0;
    r.driftSlip = 0;
    r.isDrifting = false;
    r.driftDir = 0;
    r.driftCharge = 0;
    r.driftTier = 0;
    r.hopTimer = 0;
    r.hopHeight = 0;
    r.miniTurboTimer = 0;
    r.nitro = introMode ? 65 : 40;
    r.isBoosting = false;
    r.brakeInput = false;
    r.airLift = 0;
    r.airPitch = 0;
    r.thermalIdx = -1;
    r.beatCombo = 0;
    r.lastBeatHit = -99;
    r.inSlipstream = false;
    r.puddleTimer = 0;
    r.puddleBoostKey = null;
    r.padBoostTimer = 0;
    r.heldPowerup = null;
    r.rouletteTimer = 0;
    r.rouletteTick = 0;
    r.shieldTimer = 0;
    r.frozenTimer = 0;
    r.spinTimer = 0;
    r.spinAngle = 0;
    r.spinDuration = 0; r.spinLeftPrev = 0; r.hitBounceTimer = 0; r.hitLift = 0; r.launchTimer = 0; r.launchTarget = 0;
    r.phantomTimer = 0;
    r.magnetTimer = 0;
    r.magnetSlowTimer = 0;
    r.onShortcut = false;
    r.activeShortcutIdx = 0;
    r.scU = 0;
    r.scLat = 0;
    r.scDir = 1;
    r.activeJumpDeckIdx = -1;
    r.jdU = 0;
    r.jdLat = 0;
    r.jumpDeckCooldown = 0;
    r.shortcutCooldown = 0;
    r.itemCooldown = 0;
    r.superCharge = 100;
    r.superOverdriveTimer = 0;
    r.glideTimer = 0;
    r.gliderActive = false;
    r.airUsedGlide = false;
    r.microStunTimer = 0;
    r.halfPipeWall = 0;
    r.halfPipePumpTimer = 0;
    r.solarChargeTimer = 0;
    r.apexDriftBonusTimer = 0;
    r.prevPipeElev = 0;
    r.grappleActive = false;
    r.activeGrappleAnchor = null;
    r.grappleAnchorPos = null;
    r.grappleCooldown = 0;
    r.trackBoostBonus = 0;
    r.driftZoneCooldown = 0;
    r.blackHoleWarnTimer = 0;
    r.aiPowerupTimer = 2.5 + Math.random() * 3;
    r.recoveryState = 'none';
    r.recoveryTimer = 0;
    r.airTime = 0;
    r.airOriginY = 0;
    r.airOriginH = 0;
    if (r.airUp) r.airUp.set(0, 1, 0);
    else r.airUp = new THREE.Vector3(0, 1, 0);
    r.airOriginU = slot.u;
    r.airWasShortcut = false;
    r.prevU = slot.u;
    r.prevLat = slot.lat;
    r.crestCooldown = 0;
    r.featureCooldown = 0;
    r.lightningChain = 0;
    r.lightningTimer = 0;
    r.dir = 1;
    r.riftFlipTimer = 0;
    r.riftFlipTargetDir = 1;
    r.riftFlipOrbitAngle = 0;
    r.lapCooldown = 0;
    r.invulnTimer = 0;
    r.lap = 1;
    r.totalProgress = (soloMode && r !== primary) ? -99 : (soloMode ? gridSlots[0].prog : slot.prog);
    r.finished = soloMode && r !== primary;
    r.finishTime = 0;
    r.bumpCooldown = 0;
    r.padCooldown = 0;
    r.aiTargetLat = slot.lat;
    r.visual.root.visible = !soloMode || r === primary;
    if (r.visual.gliderWings) r.visual.gliderWings.visible = false;
    if (r.visual.shieldMesh) r.visual.shieldMesh.visible = false;
    if (r.visual.iceBlockMesh) r.visual.iceBlockMesh.visible = false;
    if (r.visual.dizzyRing) r.visual.dizzyRing.visible = false;
    updateRacerTransform(r, 0.016);
  });

  if (state.rescueDrone) state.rescueDrone.group.visible = false;
  if (state.rescueDroneP2) state.rescueDroneP2.group.visible = false;
  if (state.courseFeatures.grappleBeamMesh) state.courseFeatures.grappleBeamMesh.visible = false;
  if (state.courseFeatures.grappleBeamMeshP2) state.courseFeatures.grappleBeamMeshP2.visible = false;

  // Reset hazard respawn timers & item boxes cleanly (item boxes hidden in solo Time Trial)
  state.courseFeatures.battleSweeps.forEach((bs) => { bs.respawnTimer = 0; if (bs.group) bs.group.visible = true; });
  state.courseFeatures.rollingAsteroids.forEach((ra) => { ra.respawnTimer = 0; if (ra.group) ra.group.visible = true; });
  state.itemBoxes.forEach((b) => {
    b.respawnTimer = ttMode ? 99999 : 0;
    if (b.pivot) b.pivot.visible = !ttMode;
  });
  clearTransientRaceFX();
  updatePowerupHUD();

  state.raceElapsed = 0;
  state.splitFinishGraceTimer = 0;
  state.cameraShake = 0;
  state.cameraShakeP2 = 0;
  state.countdownTimer = introMode ? 2.1 : 3.2;
  state.lastCountdownInt = introMode ? 3 : 4;
  state.lastAnnouncedPlace = playerGridSlot;
  state.calloutHideTimer = 0;
  dom.centerCalloutEl.classList.remove('visible');

  state.gameState = 'countdown';
  dom.startOverlay.hidden = true;
  dom.startOverlay.classList.remove('showroom-mode');
  dom.pauseOverlay.hidden = true;
  dom.finishOverlay.hidden = true;
  if (dom.cornerToolsEl) dom.cornerToolsEl.hidden = true;
  dom.hudEl.classList.remove('hidden');
  dom.hudEl.classList.toggle('split-mode', isLocal2P());
  dom.hudEl.classList.toggle('intro-mode', introMode);
  // Players who finished the intro know the controls: drop the permanent key hints for a cleaner HUD
  dom.hudEl.classList.toggle('hide-key-hints', Boolean(state.progress.introCompleted) && !introMode);
  if (dom.introCoachEl) dom.introCoachEl.hidden = !introMode;
  if (dom.splitDividerEl) dom.splitDividerEl.hidden = !isLocal2P();
  if (dom.onlineHudBadgeEl) {
    dom.onlineHudBadgeEl.hidden = !isOnline2P();
    if (isOnline2P()) {
      dom.onlineHudBadgeEl.textContent = `🌐 ${state.online.roomCode} • P${onlineSeat() + 1} • ${onlineHumanSeats().length} PLAYERS`;
    }
  }
  syncOverlayInert();
  updateCameraAspects();

  state.trackDir = 1;
  state.boostPadMeshes.forEach((pm) => { pm.rotation.y = Math.PI; });
  updateDirectionHUD(1);
  dom.itemToastEl.classList.remove('visible');
  state.itemToastTimer = 0;
  // The intro track is metropolis-themed, so it gets the Metropolis theme instead of the last track's
  // Beat-sync courses (Midnight Carnival) schedule their music on the race clock
  sound.startMusic(introMode ? 0 : state.currentCourseIdx, { raceClockSync: Boolean(state.currentCourse.beat) && !introMode });

  setCaption(
    introMode
      ? 'INTRO TRACK • 1/5'
      : (ttMode
        ? `TIME TRIAL • ${state.currentCourse.shortName}`
        : (state.gpSession.active ? `${GRAND_PRIXS[state.gpSession.gpIdx].name} • ${state.gpSession.raceIdx + 1}/4` : state.currentCourse.coverTitle)),
    introMode
      ? 'HOLD [W] OR [↑] TO DRIVE FORWARD!'
      : (ttMode ? 'BEAT YOUR BEST TIME!' : (state.currentCourse.mechanicHint || state.currentCourse.coverSub || 'GET READY!')),
    4.2
  );
  announceSR(
    introMode
      ? 'Intro track. Step 1 of 5: Hold W or Up Arrow to drive forward.'
      : (ttMode ? `Time trial on ${state.currentCourse.coverTitle}.` : `${state.currentCourse.coverTitle}. Starting ${ordinal(playerGridSlot)}.`)
  );
  snapCameraToPlayer();

  // Pre-race flyover (every race, skippable). Not on the intro track or online, where players would
  // drift out of sync. The countdown is held until the flyover ends or is skipped.
  if (!introMode && !isOnline2P()) {
    state.gameState = 'flyover';
    dom.hudEl.classList.add('flyover-hud');
    const gpLine = state.gpSession.active
      ? `${GRAND_PRIXS[state.gpSession.gpIdx].name} · RACE ${state.gpSession.raceIdx + 1}/4`
      : (ttMode ? 'TIME TRIAL' : '');
    startFlyover(state.currentCourse, {
      gpLine,
      onDone: () => {
        dom.hudEl.classList.remove('flyover-hud');
        if (state.gameState !== 'flyover') return; // left the race meanwhile
        state.gameState = 'countdown';
        snapCameraToPlayer();
      },
    });
  }
}

let _pauseFrameRendered = false;
function setPaused(paused) {
  if (paused && isOnline2P()) {
    setCaption('ONLINE MATCH', 'NO PAUSING IN ONLINE RACES', 2.0);
    return;
  }
  if (paused && state.gameState === 'racing') {
    state.gameState = 'paused';
    _pauseFrameRendered = false;
    clearAmbienceFlash(); // don't freeze the paused frame mid-lightning
    clearAllInputs();
    dom.pauseOverlay.hidden = false;
    // Help + audio now live inside the pause menu, so the corner bar stays hidden (it used to
    // overlap the place/speed badges)
    if (dom.cornerToolsEl) dom.cornerToolsEl.hidden = true;
    syncOverlayInert();
    document.getElementById('btn-resume')?.focus();
  } else if (!paused && state.gameState === 'paused') {
    state.gameState = 'racing';
    dom.pauseOverlay.hidden = true;
    if (dom.cornerToolsEl) dom.cornerToolsEl.hidden = true;
    syncOverlayInert();
  }
}

// =========================================================================
// 3. WIRE INTER-MODULE HOOKS
// =========================================================================
bindPowerupHooks({ triggerAirborne, getSortedRacers });
bindPhysicsHooks({
  showFinishScreen: () => showFinishScreen(getSortedRacers),
  getActiveDifficultyScale,
});
bindMenuHooks({
  broadcastRoster,
  loadCourse,
  resetRace,
  clearAllInputs,
  updateCameraAspects,
  setMultiplayerMode,
});
bindOnlineHooks({
  applyCarLivery,
  loadCourse,
  renderGpPicker,
  renderCoursePicker,
  renderCarPicker,
  renderCarTierTabs,
  syncP2GarageTabsUI,
  updateStartButtonLabel,
  assignRivalCarsForEvent,
  resetRace,
  openMainMenu,
  activatePowerup,
  activateSuperAbility,
  spinOutRacer,
  microStunRacer,
  showFinishScreen: () => showFinishScreen(getSortedRacers),
  setAdminMode,
  syncAdminBar,
  applyExhaustFlames,
  syncDerivedKeys: inputCtrl.syncDerivedKeys,
});

// =========================================================================
// 4. GAMEPADS, HOP & KEYBOARD / UI EVENT HANDLERS
// =========================================================================
function triggerHumanHop(r) {
  if (!r || r.recoveryState !== 'none' || r.riftFlipTimer > 0 || r.spinTimer > 0 || r.frozenTimer > 0) return;
  if (r.hopTimer <= 0 && r.speed > 18) {
    r.hopTimer = HOP_DURATION;
    if (isLocalHumanRacer(r)) sound.playHop();
    // Fortress of Solitude Half-Pipe Lip Boost reward when hopping off a high snowy wall!
    if ((r.halfPipeWall || 0) > 0.72 && r.speed > 32 && (r.featureCooldown || 0) <= 0) {
      r.featureCooldown = 0.85;
      r.padBoostTimer = Math.max(r.padBoostTimer || 0, 1.05);
      r.nitro = Math.min(100, (r.nitro || 0) + 18);
      r.halfPipePumpTimer = 0.65;
      r.speed = Math.max(r.speed, 76 * (r.stats?.topSpeedMult || 1));
      if (isLocalHumanRacer(r)) {
        sound.playBoostBlast(true);
        addCameraShake(r, 0.32);
        spawnComicBubble('PIPE LIP BOOST!', r.worldPos, 'boost', 1.12);
        setCaption('HALF-PIPE AIR', 'LIP BOOST +18% NITRO!', 2.0);
      }
    }
  }
}

function pollGamepadControls(padIdx, baseKeys, racer) {
  const rawPads = navigator.getGamepads ? navigator.getGamepads() : [];
  const connected = [];
  for (let i = 0; i < rawPads.length; i++) {
    if (rawPads[i] && rawPads[i].connected) connected.push(rawPads[i]);
  }
  const gp = connected[padIdx];
  if (!gp) return baseKeys;

  const axX = Math.abs(gp.axes[0] || 0) > 0.18 ? gp.axes[0] : 0;
  const btn = (idx) => Boolean(gp.buttons[idx] && (gp.buttons[idx].pressed || gp.buttons[idx].value > 0.35));
  // Non-overlapping standard gamepad bindings (matches original layout)
  const gas = btn(7) || btn(0) || btn(12);
  const brake = btn(6) || btn(13);
  const drift = btn(5) || btn(1);
  const nitro = btn(2);
  const itemNow = btn(3);
  const abilNow = btn(4);

  const prev = state.gpPrevButtons[padIdx] || (state.gpPrevButtons[padIdx] = { item: false, ability: false, hop: false });
  if (state.gameState === 'racing' && racer && !racer.finished) {
    if (itemNow && !prev.item && racer.heldPowerup) activatePowerup(racer);
    if (abilNow && !prev.ability && racer.abilityType) activateSuperAbility(racer);
    if (drift && !prev.hop) triggerHumanHop(racer);
  }
  prev.item = itemNow;
  prev.ability = abilNow;
  prev.hop = drift;

  return {
    up: baseKeys.up || gas,
    down: baseKeys.down || brake,
    left: baseKeys.left || axX < -0.18 || btn(14),
    right: baseKeys.right || axX > 0.18 || btn(15),
    drift: baseKeys.drift || drift,
    nitro: baseKeys.nitro || nitro,
  };
}

// Clear stuck inputs on blur, visibilitychange, and gamepad disconnect
window.addEventListener('blur', clearAllInputs);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    clearAllInputs();
    if (state.gameState === 'racing' && !isOnline2P()) {
      setPaused(true);
    }
  }
});
window.addEventListener('gamepaddisconnected', () => {
  for (const prev of state.gpPrevButtons) {
    prev.item = false;
    prev.ability = false;
    prev.hop = false;
  }
});

// UI Button Bindings
const advanceFromWelcome = () => {
  if (state.gameState !== 'menu' || state.menuStep !== 'welcome') return;
  sound.init();
  sound.playTone(659.25, 0.1, 'triangle', 0.13);
  if (!state.progress.introCompleted && !state.adminMode) {
    startIntroTrack();
    return;
  }
  setMenuStep('map');
};

document.getElementById('btn-welcome-continue')?.addEventListener('click', (e) => {
  e.stopPropagation();
  advanceFromWelcome();
});
dom.stepWelcomeEl?.addEventListener('click', (e) => {
  if (e.target.closest('#welcome-title')) return;
  advanceFromWelcome();
});

// 5x click on title toggles Admin Mode (blocked in Online 2P)
let logoClickCount = 0;
let logoClickTimer = null;
document.getElementById('welcome-title')?.addEventListener('click', (e) => {
  e.stopPropagation();
  logoClickCount++;
  if (logoClickTimer) clearTimeout(logoClickTimer);
  if (logoClickCount >= 5) {
    logoClickCount = 0;
    setAdminMode(!state.adminMode);
  } else {
    logoClickTimer = setTimeout(() => { logoClickCount = 0; }, 1200);
  }
});

dom.tabModeGpEl?.addEventListener('click', () => { sound.init(); setRaceMode('gp'); });
dom.tabModeSingleEl?.addEventListener('click', () => { sound.init(); setRaceMode('single'); });
dom.tabModeTtEl?.addEventListener('click', () => { sound.init(); setRaceMode('tt'); });

dom.tabMp1pEl?.addEventListener('click', () => { sound.init(); setMultiplayerMode('1p'); });
dom.tabMpLocal2pEl?.addEventListener('click', () => { sound.init(); setMultiplayerMode('local2p'); });
dom.tabMpOnline2pEl?.addEventListener('click', () => { sound.init(); setMultiplayerMode('online2p'); });

dom.btnOnlineHostEl?.addEventListener('click', () => { sound.init(); hostOnlineRoom(); });
dom.btnOnlineJoinEl?.addEventListener('click', () => {
  sound.init();
  joinOnlineRoom(dom.onlineRoomInputEl?.value || '');
});
dom.onlineRoomInputEl?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    sound.init();
    joinOnlineRoom(dom.onlineRoomInputEl.value || '');
  }
});
dom.btnOnlineLeaveEl?.addEventListener('click', () => { sound.init(); leaveOnlineRoom(false); });

let copyInviteTimer = null;
dom.btnCopyInviteEl?.addEventListener('click', () => {
  if (!state.online.roomCode) return;
  const isFileProto = window.location.protocol === 'file:';
  const shareText = isFileProto
    ? state.online.roomCode
    : `${window.location.origin}${window.location.pathname}?room=${state.online.roomCode}`;
  const showCopied = () => {
    dom.btnCopyInviteEl.textContent = isFileProto ? '✓ CODE COPIED!' : '✓ COPIED!';
    if (copyInviteTimer) clearTimeout(copyInviteTimer);
    copyInviteTimer = setTimeout(() => {
      dom.btnCopyInviteEl.textContent = '📋 COPY LINK';
      copyInviteTimer = null;
    }, 1800);
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(shareText).then(showCopied).catch(() => {
      window.prompt(isFileProto ? 'Copy room code:' : 'Copy invite link:', shareText);
    });
  } else {
    window.prompt(isFileProto ? 'Copy room code:' : 'Copy invite link:', shareText);
  }
});

document.getElementById('btn-map-back')?.addEventListener('click', () => { sound.init(); setMenuStep('welcome'); });
document.getElementById('btn-to-car-select')?.addEventListener('click', () => {
  sound.init();
  sound.playTone(620, 0.08, 'triangle', 0.11);
  setMenuStep('car');
});
document.getElementById('btn-car-back')?.addEventListener('click', () => { sound.init(); setMenuStep('map'); });

dom.carTierTabsEl?.querySelectorAll('button[data-league]').forEach((btn) => {
  btn.addEventListener('click', () => {
    sound.init();
    state.selectedLeagueTab = Number(btn.dataset.league);
    renderCarPicker();
  });
});

dom.p2GarageTabsEl?.querySelectorAll('button[data-slot]').forEach((btn) => {
  btn.addEventListener('click', () => {
    if (btn.disabled) return;
    sound.init();
    state.garageActiveSlot = Number(btn.dataset.slot);
    positionGarageShowroom();
    const activeIdx = state.garageActiveSlot === 1 ? state.selectedCarIdxP2 : state.selectedCarIdx;
    state.selectedLeagueTab = CAR_SCHEMES[activeIdx]?.tier || 0; // show the league of that player's car
    renderCarPicker();
  });
});

dom.btnStartEl?.addEventListener('click', () => {
  if (dom.btnStartEl.disabled) return;
  sound.init();
  if (state.mpMode === 'online2p' && (!state.online.connected || state.online.role !== 'host')) return;
  state.isIntroMode = false;
  state.intro = null;
  if (state.raceMode === 'gp') {
    startGrandPrix(state.selectedGpIdx);
  } else {
    state.gpSession.active = false;
    state.sessionTaintedByAdmin = state.adminMode;
    state.lastFinishOrder = null;
    resetRace(false);
  }
  if (isOnline2P() && state.online.role === 'host') sendOnlineStartRace(false);
});

dom.btnLaunchIntroEl?.addEventListener('click', () => {
  sound.init();
  startIntroTrack();
});

const launchIntroFromHelp = () => {
  sound.init();
  dom.instructionsDialog?.close();
  startIntroTrack();
};
dom.btnHelpIntroEl?.addEventListener('click', () => {
  // Opened from pause mid-race: starting the intro would throw the race away, so confirm first
  if (state.gameState === 'paused' && !dom.btnHelpIntroEl.classList.contains('confirm-armed')) {
    dom.btnHelpIntroEl.classList.add('confirm-armed');
    const label = dom.btnHelpIntroEl.textContent;
    dom.btnHelpIntroEl.textContent = 'LEAVE RACE? CLICK AGAIN';
    setTimeout(() => { dom.btnHelpIntroEl.classList.remove('confirm-armed'); dom.btnHelpIntroEl.textContent = label; }, 3000);
    return;
  }
  dom.btnHelpIntroEl.classList.remove('confirm-armed');
  dom.btnHelpIntroEl.textContent = 'INTRO TRACK';
  launchIntroFromHelp();
});

dom.btnInstructions?.addEventListener('click', () => { sound.init(); openInstructionsDialog(false); });
dom.btnStartMute?.addEventListener('click', toggleAllAudio);
dom.btnMute?.addEventListener('click', (e) => { toggleMute(); e.currentTarget.blur(); });
dom.btnMusic?.addEventListener('click', (e) => { toggleMusic(); e.currentTarget.blur(); });
document.getElementById('btn-pause')?.addEventListener('click', (e) => { setPaused(state.gameState !== 'paused'); e.currentTarget.blur(); });
document.getElementById('btn-resume')?.addEventListener('click', () => setPaused(false));

const triggerSafeRestart = () => {
  if (isOnline2P() && state.online.role === 'guest') {
    setCaption('HOST CONTROLS', 'ONLY HOST CAN RESTART', 2.0);
    return;
  }
  resetRace(false);
  if (isOnline2P() && state.online.role === 'host') sendOnlineStartRace(false);
};
document.getElementById('btn-pause-restart')?.addEventListener('click', triggerSafeRestart);
document.getElementById('btn-pause-help')?.addEventListener('click', () => { sound.init(); openInstructionsDialog(false); });

const triggerReturnToMenu = () => {
  if (isOnline2P()) sendOnlineMsg({ type: 'returnToMenu' });
  openMainMenu('map');
};
// Quitting mid-race throws the race (or whole Grand Prix) away: ask for a second click first
function confirmSecondClick(btn, prompt, action) {
  if (!btn) return;
  const label = btn.textContent;
  let armed = false;
  let timer = null;
  btn.addEventListener('click', () => {
    if (!armed) {
      armed = true;
      btn.textContent = prompt;
      btn.classList.add('confirm-armed');
      timer = setTimeout(() => { armed = false; btn.textContent = label; btn.classList.remove('confirm-armed'); }, 3000);
      return;
    }
    clearTimeout(timer);
    armed = false;
    btn.textContent = label;
    btn.classList.remove('confirm-armed');
    action();
  });
}
confirmSecondClick(document.getElementById('btn-pause-menu'), 'QUIT RACE? CLICK AGAIN', triggerReturnToMenu);
document.getElementById('btn-finish-menu')?.addEventListener('click', triggerReturnToMenu);

document.getElementById('btn-play-again')?.addEventListener('click', () => {
  if (isOnline2P() && state.online.role === 'guest') return;
  resetRace(false);
  if (isOnline2P() && state.online.role === 'host') sendOnlineStartRace(false);
});

dom.btnNextCourseEl?.addEventListener('click', () => {
  if (isOnline2P() && state.online.role === 'guest') return;
  const action = dom.btnNextCourseEl.dataset.action;
  if (action === 'start-first-gp') {
    state.isIntroMode = false;
    state.intro = null;
    state.raceMode = 'gp';
    state.selectedGpIdx = 0;
    startGrandPrix(0);
  } else if (action === 'next-gp-race') {
    state.gpSession.raceIdx += 1;
    const gp = GRAND_PRIXS[state.gpSession.gpIdx];
    loadCourse(gp.courseIndices[state.gpSession.raceIdx]);
    resetRace(true);
    if (isOnline2P() && state.online.role === 'host') sendOnlineStartRace(true);
  } else if (action === 'next-gp') {
    const nextGp = Number(dom.btnNextCourseEl.dataset.gpIdx) || 0;
    state.selectedGpIdx = nextGp;
    startGrandPrix(nextGp);
    if (isOnline2P() && state.online.role === 'host') sendOnlineStartRace(false);
  } else if (action === 'replay-gp') {
    startGrandPrix(state.gpSession.gpIdx);
    if (isOnline2P() && state.online.role === 'host') sendOnlineStartRace(false);
  } else if (action === 'open-super-garage') {
    if (isOnline2P()) sendOnlineMsg({ type: 'returnToMenu' });
    openMainMenu('car', 4);
  } else {
    const nextIdx = getNextUnlockedCourseIdx(state.progress, COURSES, GRAND_PRIXS, state.currentCourseIdx, state.adminMode);
    loadCourse(nextIdx);
    resetRace(false);
    if (isOnline2P() && state.online.role === 'host') sendOnlineStartRace(false);
  }
});

// HUD Powerup & Special button clicks route to getLocalPrimaryRacer() (works for Online Guest!)
dom.powerupSlotEl?.addEventListener('click', (e) => {
  e.currentTarget.blur();
  if (state.gameState !== 'racing') return;
  const primary = getLocalPrimaryRacer();
  if (primary && !primary.finished && primary.heldPowerup) activatePowerup(primary);
});
dom.superAbilityBtnEl?.addEventListener('click', (e) => {
  e.currentTarget.blur();
  if (state.gameState !== 'racing') return;
  const primary = getLocalPrimaryRacer();
  if (primary && !primary.finished && primary.abilityType) activateSuperAbility(primary);
});

// Admin Toolbar Bindings (blur controls immediately so keyboard driving stays active!)
dom.adminTrackSelectEl?.addEventListener('change', (e) => {
  e.currentTarget.blur();
});
document.getElementById('admin-race-btn')?.addEventListener('click', (e) => {
  e.currentTarget.blur();
  if (!state.adminMode || state.mpMode === 'online2p') return;
  state.isIntroMode = false;
  state.intro = null;
  loadCourse(Number(dom.adminTrackSelectEl.value) || 0);
  state.gpSession.active = false;
  resetRace(false);
});
dom.adminCarSelectEl?.addEventListener('change', (e) => {
  e.currentTarget.blur();
  if (!state.adminMode || state.mpMode === 'online2p') return;
  selectPlayerCarScheme(Number(dom.adminCarSelectEl.value) || 0, true, 0);
});
document.getElementById('admin-full-q')?.addEventListener('click', (e) => {
  e.currentTarget.blur();
  if (!state.adminMode || state.mpMode === 'online2p') return;
  const r = getLocalPrimaryRacer();
  if (r) r.superCharge = 100;
});
document.getElementById('admin-full-nitro')?.addEventListener('click', (e) => {
  e.currentTarget.blur();
  if (!state.adminMode || state.mpMode === 'online2p') return;
  const r = getLocalPrimaryRacer();
  if (r) r.nitro = 100;
});
document.getElementById('admin-lap3')?.addEventListener('click', (e) => {
  e.currentTarget.blur();
  if (!state.adminMode || state.mpMode === 'online2p' || state.gameState !== 'racing') return;
  const r = getLocalPrimaryRacer();
  if (r) { r.lap = 3; r.totalProgress = Math.max(r.totalProgress, 2.85); }
});
document.getElementById('admin-win')?.addEventListener('click', (e) => {
  e.currentTarget.blur();
  if (!state.adminMode || state.mpMode === 'online2p' || state.gameState !== 'racing') return;
  const r = getLocalPrimaryRacer();
  if (r) { r.lap = 3; r.totalProgress = 3.5; r.finished = true; r.finishTime = state.raceElapsed; }
  showFinishScreen(getSortedRacers);
});
document.getElementById('admin-exit')?.addEventListener('click', (e) => {
  e.currentTarget.blur();
  setAdminMode(false);
});

setupInstructionsDialogLifecycle();

// Global Keyboard Handler (with Welcome-screen focus guard, Focus Trap, & Set-based 2P controls!)
window.addEventListener('keydown', (e) => {
  const code = e.code;

  // Any key skips the pre-race flyover (modifier keys alone don't)
  if (isFlyoverActive() && !['ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight'].includes(code)) {
    e.preventDefault();
    skipFlyover();
    return;
  }

  // Toggle Admin Mode via Ctrl+Shift+A / Alt+Shift+A
  if ((e.ctrlKey || e.altKey) && e.shiftKey && code === 'KeyA') {
    e.preventDefault();
    setAdminMode(!state.adminMode);
    return;
  }

  // Focus trap inside custom overlays (pause / finish)
  if (code === 'Tab') {
    const activeModal = !dom.pauseOverlay.hidden ? dom.pauseOverlay
      : (!dom.finishOverlay.hidden ? dom.finishOverlay : null);
    if (activeModal) {
      const focusables = Array.from(activeModal.querySelectorAll('button:not(:disabled), [tabindex="0"]'))
        .filter((el) => !el.hidden && el.offsetParent !== null);
      if (focusables.length > 0) {
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
      return;
    }
  }

  // Ignore game shortcuts while typing in inputs/selects or while instructions dialog is open
  if (dom.instructionsDialog && dom.instructionsDialog.open) return;
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

  // Welcome screen press-any-key: DO NOT hijack browser shortcuts or focus inside #corner-tools / #admin-bar!
  if (state.gameState === 'menu' && state.menuStep === 'welcome') {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (document.activeElement?.closest('#corner-tools, #admin-bar')) return;
    const ignored = new Set(['Tab', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight', 'Escape']);
    if (!ignored.has(code)) {
      e.preventDefault();
      advanceFromWelcome();
    }
    return;
  }

  if (code === 'Escape') {
    if (state.gameState === 'racing') { setPaused(true); return; }
    if (state.gameState === 'paused') { setPaused(false); return; }
    // Escape goes back one step in the menus
    if (state.gameState === 'menu' && state.menuStep === 'map') { document.getElementById('btn-map-back')?.click(); return; }
    if (state.gameState === 'menu' && state.menuStep === 'car') { document.getElementById('btn-car-back')?.click(); return; }
  }

  // Prevent browser scroll/button-click on driving keys during racing/countdown (NOT during pause!)
  if (state.gameState === 'racing' || state.gameState === 'countdown') {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Enter'].includes(code)) {
      e.preventDefault();
    }
  }

  const wasDown = inputCtrl.pressedCodes.has(code);
  inputCtrl.handleKeyDown(code);

  if (code === 'KeyP' && (state.gameState === 'racing' || state.gameState === 'paused')) {
    setPaused(state.gameState !== 'paused');
    return;
  }
  if (code === 'KeyM') { toggleMute(); return; }
  if (code === 'KeyN') { toggleMusic(); return; }

  if (state.gameState === 'racing' && !wasDown) {
    const primary = getLocalPrimaryRacer();
    if (code === 'Space' && primary && !primary.finished) triggerHumanHop(primary);
    if (code === 'KeyE' && primary && !primary.finished && primary.heldPowerup) activatePowerup(primary);
    if (code === 'KeyQ' && primary && !primary.finished && primary.abilityType) activateSuperAbility(primary);

    if (isLocal2P() && state.racers[1] && !state.racers[1].finished) {
      if (code === 'ShiftRight' || code === 'Slash') triggerHumanHop(state.racers[1]);
      if (code === 'KeyL' && state.racers[1].heldPowerup) activatePowerup(state.racers[1]);
      if (code === 'Semicolon' && state.racers[1].abilityType) activateSuperAbility(state.racers[1]);
    }
  }
});

window.addEventListener('keyup', (e) => {
  inputCtrl.handleKeyUp(e.code);
});

// =========================================================================
// 5. RESIZE HANDLER & MAIN ANIMATION LOOP
// =========================================================================
function handleResize() {
  const w = Math.max(1, window.innerWidth);
  const h = Math.max(1, window.innerHeight);
  const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
  state.viewportW = w;
  state.viewportH = h;

  renderer.setPixelRatio(dpr);
  renderer.setSize(w, h);
  composer.setPixelRatio(dpr);
  composer.setSize(w, h);
  resizeSpeedLinesCanvas(w, h);
  updateCameraAspects();
  _pauseFrameRendered = false;
}
window.addEventListener('resize', handleResize);
if (canvas) {
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    handleResize();
  });
}

// Initial Boot
handleResize();
loadCourse(0);
assignRivalCarsForEvent();
syncMuteUI();
populateAdminControls();
openMainMenu('welcome');

// URL Query Params (?admin=1 and ?room=CODE)
const initUrlParams = new URLSearchParams(window.location.search);
if (initUrlParams.get('admin') === '1') {
  setAdminMode(true);
}
const inviteCode = sanitizeRoomCode(initUrlParams.get('room') || '');
if (inviteCode) {
  setMenuStep('map');
  setMultiplayerMode('online2p');
  if (dom.onlineRoomInputEl) dom.onlineRoomInputEl.value = inviteCode;
  state.online.autoJoinTimerId = setTimeout(() => {
    state.online.autoJoinTimerId = null;
    if (state.mpMode === 'online2p' && state.online.role === 'none') {
      joinOnlineRoom(inviteCode);
    }
  }, 150);
}

const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);

  // Stop 60 FPS scene animation & bloom rendering while paused!
  if (state.gameState === 'paused') {
    sound.updateContinuous(0, false, false, false);
    if (!_pauseFrameRendered) {
      composer.render();
      _pauseFrameRendered = true;
    }
    return;
  }

  state.totalTime += dt;

  // Animate ambient world props (boost pad chevron scroll, globes, portals, searchlights, water)
  const animTime = state.gameState === 'racing' ? state.raceElapsed : state.totalTime;
  boostPadTexture.offset.y -= dt * 1.45;

  if (state.driftBubbleCooldown > 0) state.driftBubbleCooldown = Math.max(0, state.driftBubbleCooldown - dt);
  if (state.boostBubbleCooldown > 0) state.boostBubbleCooldown = Math.max(0, state.boostBubbleCooldown - dt);

  for (const g of state.animatedGlobes) g.rotation.y += dt * 0.45;
  updateTTGhost();
  updateCarnival(dt, animTime);
  // Storm Coast weather follows the local player's lap (clear in menus)
  if (updateStorm(dt, animTime) === 'thunder') {
    sound.playTone(48, 1.2, 'sawtooth', 0.11);
    sound.playTone(36, 1.6, 'triangle', 0.13, 0.08);
  }
  const stormCaption = takeStormCaption();
  if (stormCaption) setCaption(stormCaption[0], stormCaption[1], 2.6);
  for (const sl of state.searchlights) {
    const target = sl.pivot || sl.mesh;
    if (target) target.rotation.z = Math.sin(animTime * (sl.speed || 0.7) + (sl.phase || 0)) * 0.42;
  }
  for (const p of state.animatedPortals) {
    p.rotation.z += dt * (p.userData.spinSpeed || 2.1);
  }
  for (const wt of state.courseFeatures.waterTextures) {
    wt.tex.offset.y -= dt * 1.45;
    wt.tex.offset.x -= dt * 0.38 * wt.dir;
  }
  // Animate ambient spectacle outside racing (during racing, updateCourseFeatures handles these once!)
  if (state.gameState !== 'racing') {
    for (const bh of state.courseFeatures.blackHoles) updateBlackHoleVisual(bh.visual, dt);
    updateMaelstrom(dt);
    updateFoundry(dt);
    updateDreadnought(dt);
    updateRooftops(dt);
    if (state.courseFeatures.drawbridge) updateDrawbridge(dt, state.totalTime || 0); // lamps/leaves before the race too
    for (const gp of state.courseFeatures.glideLaunchPads) {
      gp.arrows.forEach((a) => {
        const cycle = ((animTime * 1.55 + a.idx * 0.333) % 1);
        a.mesh.position.y = 1.2 + cycle * 6.4;
        const fade = Math.sin(cycle * Math.PI);
        a.mat.opacity = 0.22 + fade * 0.78;
        const sc = 0.88 + fade * 0.24;
        a.mesh.scale.set(sc, sc, 1);
      });
    }
    for (const bf of state.courseFeatures.battleFighters) {
      const ang = animTime * bf.speed + bf.phase;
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
      const frac = ((animTime * bl.speed + bl.phase) % 1 + 1) % 1;
      bl.mesh.position.lerpVectors(bl.start, bl.end, frac);
    }
  }

  if (state.gameState === 'menu') {
    if (state.menuStep === 'car') {
      // Hold showcase car centered cleanly for the 3D Garage turntable
      for (const r of state.racers) {
        updateRacerTransform(r, dt);
      }
    } else {
      // Gentle attract-mode cruise on Welcome & Event Select screens
      const isSeg = Boolean(state.currentCourse?.segments && state.currentCourse.segments.length > 1);
      const cruiseDu = (24 / Math.max(100, state.TRACK_LENGTH)) * dt;
      for (const r of state.racers) {
        r.speed = 24;
        if (!isSeg) r.u = (r.u + cruiseDu) % 1;
        updateRacerTransform(r, dt);
      }
      resolveCarCollisions(true);
    }
    updateCamera(dt, state.totalTime);
    drawSpeedLines(0, state.totalTime, 0);
    sound.updateContinuous(0, false, false, false);
  } else if (state.gameState === 'flyover') {
    updateFlyover(dt, isLocal2P());
    for (const r of state.racers) updateRacerTransform(r, dt);
    drawSpeedLines(0, state.totalTime, 0);
    sound.updateContinuous(0.08, false, false, true, getLocalPrimaryRacer()?.stats?.enginePitch || 1.0);
  } else if (state.gameState === 'countdown') {
    state.countdownTimer -= dt;
    const secLeft = Math.ceil(state.countdownTimer);
    if (secLeft !== state.lastCountdownInt && secLeft >= 1 && secLeft <= 3) {
      state.lastCountdownInt = secLeft;
      showCallout(String(secLeft), 0.72);
      sound.playTone(440, 0.14, 'triangle', 0.14);
      announceSR(String(secLeft));
    }
    if (state.countdownTimer <= 0) {
      state.gameState = 'racing';
      showCallout('GO!!', 0.85);
      sound.playTone(880, 0.28, 'triangle', 0.18);
      announceSR('Go!');
    }
    for (const r of state.racers) updateRacerTransform(r, dt);
    updateCamera(dt, state.totalTime);
    updateHUD(dt, getSortedRacers);
    drawSpeedLines(0, state.totalTime, 0);
    sound.updateContinuous(0.12, false, false, true, getLocalPrimaryRacer()?.stats?.enginePitch || 1.0);
  } else if (state.gameState === 'racing') {
    state.raceElapsed += dt;

    // Split-Screen / Online 2P grace timer after first human crosses finish line
    if ((isLocal2P() || isOnline2P()) && state.splitFinishGraceTimer > 0) {
      state.splitFinishGraceTimer -= dt;
      if (state.splitFinishGraceTimer <= 0) {
        showFinishScreen(getSortedRacers);
      }
    }

    // Only step physics if still racing (prevents same-frame double finish!)
    if (state.gameState === 'racing') {
      if (isOnline2P()) {
        // Online room (up to 6 people): drive my own car; everyone else's car follows network
        // snapshots. The host also runs the AI for every empty seat.
        const mySeat = onlineSeat();
        const me = state.racers[mySeat];
        const myCtrl = pollGamepadControls(0, keys, me);
        if (me.finished) updateAIRacer(me, dt);
        else updateHumanRacerPhysics(me, myCtrl, dt);
        const humans = onlineHumanSeats();
        for (let i = 0; i < state.racers.length; i++) {
          if (i === mySeat) continue;
          const r = state.racers[i];
          const snap = state.online.remoteTargets[i];
          if (state.online.role === 'host' && !humans.includes(i)) {
            updateAIRacer(r, dt);
          } else if (snap) {
            applyRemoteRacerSnapshot(r, snap, dt);
          } else {
            updateRacerTransform(r, dt);
          }
        }
        tickOnlineNetworkSend(dt);
      } else if (isLocal2P()) {
        const p1Ctrl = pollGamepadControls(0, keys, state.racers[0]);
        const p2Ctrl = pollGamepadControls(1, keysP2, state.racers[1]);
        if (state.racers[0].finished) updateAIRacer(state.racers[0], dt);
        else updateHumanRacerPhysics(state.racers[0], p1Ctrl, dt);
        if (state.racers[1].finished) updateAIRacer(state.racers[1], dt);
        else updateHumanRacerPhysics(state.racers[1], p2Ctrl, dt);
        for (let i = 2; i < state.racers.length; i++) updateAIRacer(state.racers[i], dt);
      } else {
        // 1P Solo (or solo Time Trial / solo Intro Track with no AI rivals)
        const primary = getLocalPrimaryRacer();
        const p1Ctrl = pollGamepadControls(0, keys, primary);
        updatePlayerPhysics(dt, p1Ctrl);
        if (isIntroMode() && state.intro && !primary.finished) {
          const introEv = stepIntroTutorial(state.intro, primary, p1Ctrl, dt);
          if (introEv.completedStepIdx >= 0) {
            const doneStep = INTRO_STEPS[introEv.completedStepIdx];
            sound.playTone(784, 0.14, 'triangle', 0.15);
            sound.playTone(1046.5, 0.22, 'triangle', 0.16, 0.09);
            showCallout(doneStep.doneCallout, 1.0);
            spawnComicBubble(doneStep.doneCallout, primary.worldPos, 'boost', 1.15);
          }
          if (introEv.enteredStepIdx === 1) {
            announceSR('Step 2 of 5: Steer left and right using A and D or Left and Right arrows.');
          } else if (introEv.enteredStepIdx === 2) {
            primary.nitro = Math.max(primary.nitro, 80);
            announceSR('Step 3 of 5: Hold Shift for a Nitro Boost.');
          } else if (introEv.enteredStepIdx === 3) {
            for (const b of state.itemBoxes) {
              b.respawnTimer = 0;
              if (b.pivot) b.pivot.visible = true;
            }
            announceSR('Step 4 of 5: Drive through a question-mark gift cube, then press E to use your powerup.');
          } else if (introEv.enteredStepIdx === 4) {
            announceSR('Step 5 of 5: Hold Space while steering to drift, then release for a Mini-Turbo.');
          }
          if (introEv.allSkillsCompleted) {
            sound.playHeroicFanfare(); // coach panel already shows "CROSS THE FINISH LINE!" (no centre burst over the car)
            announceSR('All 5 skills complete! Cross the finish line to unlock Justice Cup and Krypton Comet.');
          }
          if (introEv.autoFinish && !primary.finished) {
            primary.finished = true;
            primary.finishTime = state.raceElapsed;
            showFinishScreen(getSortedRacers);
          }
        }
        if (!isTimeTrial() && !isIntroMode()) {
          for (const r of state.racers) {
            if (r !== primary) updateAIRacer(r, dt);
          }
        }
      }

      // Use synced raceElapsed for course hazards so Online 2P hazards stay in phase!
      updateCourseFeatures(dt, state.raceElapsed);
      if (!isTimeTrial() && !isIntroMode()) resolveCarCollisions(false);
      updatePowerupWorld(dt, state.raceElapsed);
      updateFX(dt);
      updateCamera(dt, state.totalTime);
      updateHUD(dt, getSortedRacers);

      const primary = getLocalPrimaryRacer();
      const speedIntensity = isLocal2P()
        ? 0
        : THREE.MathUtils.clamp((primary.speed - 56) / 55, 0, 1);
      drawSpeedLines(speedIntensity, state.totalTime, isLocal2P() ? 0 : (primary.lightningChain || 0));

      const isBoost = primary.isBoosting || primary.padBoostTimer > 0 || primary.miniTurboTimer > 0 || primary.superOverdriveTimer > 0;
      sound.updateContinuous(
        primary.speed / 82,
        primary.isDrifting,
        isBoost,
        true,
        (primary.stats?.enginePitch || 1.0) * getMaelstromEnginePitch(primary)
      );
    }
  } else if (state.gameState === 'finished') {
    // Cool-down victory lap (AI drives active cars smoothly, FX finish draining cleanly)
    const primary = getLocalPrimaryRacer();
    for (const r of state.racers) {
      if ((isTimeTrial() || isIntroMode()) && r !== primary) continue;
      updateAIRacer(r, dt);
    }
    if (!isTimeTrial() && !isIntroMode()) resolveCarCollisions(true);
    updateFX(dt);
    updateCamera(dt, state.totalTime);
    drawSpeedLines(0, state.totalTime, 0);
    sound.updateContinuous(0, false, false, false);
  }

  updateAmbience(dt, camera, isLocal2P() ? cameraP2 : null);
  // Single unified multisampled EffectComposer render pass handles BOTH 1P (MSAA + Bloom) & Local 2P (Bloom + OutputPass)!
  composer.render();
}

// Click / tap anywhere also skips the flyover
window.addEventListener('pointerdown', () => { if (isFlyoverActive()) skipFlyover(); });

animate();
