import * as THREE from 'three';
import { COURSES, GRAND_PRIXS } from '../data/courses.js';
import { CAR_SCHEMES } from '../data/vehicles.js';
import { loadProgress } from '../utils/progression.js';

export const REDUCED_MOTION_QUERY =
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : { matches: false, addEventListener() {} };

export const state = {
  // Motion preference
  prefersReducedMotion: Boolean(REDUCED_MOTION_QUERY.matches),

  // Viewport cache (updated only on resize)
  viewportW: typeof window !== 'undefined' ? window.innerWidth : 1280,
  viewportH: typeof window !== 'undefined' ? window.innerHeight : 720,

  // Track state
  TRACK_WIDTH: 28,
  TRACK_SAMPLES: 420,
  TRACK_LENGTH: 1500,
  trackFrames: [],
  shortcutTracks: [],
  animatedPortals: [],
  portalDividers: [],
  boostPads: [],
  boostPadMeshes: [],
  animatedGlobes: [],
  searchlights: [],
  currentCourseIdx: 0,
  currentCourse: COURSES[0],
  trackDir: 1,
  currentBannerTex: null,

  courseFeatures: {
    currents: [],
    jumpRamps: [],
    jumpDecks: [],
    geysers: [],
    lightningGates: [],
    blackHoles: [],
    driftZones: [],
    orbitalStrikes: [],
    battleSweeps: [],
    battleFighters: [],
    battleLasers: [],
    solarBeams: [],
    kryptoniteFissures: [],
    grappleAnchors: [],
    grappleBeamMesh: null,
    grappleBeamMeshP2: null,
    riptideZones: [],
    waterTextures: [],
    windZones: [],
    updrafts: [],
    voidPits: [],
    glideLaunchPads: [],
    rollingAsteroids: [],
    drawbridge: null,
    thermals: [],
    monorail: null,
    storm: null,
  },

  // Racers & selections
  racers: [],
  player: null,
  selectedCarIdx: 0,
  selectedCarIdxP2: 1,
  garageActiveSlot: 0,
  localSoloRacerIdx: 0,

  // Powerups & FX runtime lists
  itemBoxes: [],
  activeTraps: [],
  activePowerFX: [],
  itemToastTimer: 0,

  // Game & Menu state
  gameState: 'menu', // 'menu' | 'countdown' | 'racing' | 'paused' | 'finished'
  menuStep: 'welcome', // 'welcome' | 'map' | 'car'
  countdownTimer: 0,
  lastCountdownInt: 4,
  raceElapsed: 0,
  totalTime: 0,
  cameraShake: 0,
  cameraShakeP2: 0,
  captionResetTimer: 0,
  calloutHideTimer: 0,
  driftBubbleCooldown: 0,
  boostBubbleCooldown: 0,
  lastAnnouncedPlace: 0,
  lastFinishOrder: null,
  splitFinishGraceTimer: 0,

  // Progression & Grand Prix
  adminMode: false,
  sessionTaintedByAdmin: false,
  progress: loadProgress(COURSES, GRAND_PRIXS, CAR_SCHEMES),
  raceMode: 'gp', // 'gp' | 'single' | 'tt'
  isIntroMode: false,
  intro: null,
  selectedGpIdx: 0,
  selectedCarTierTab: 0,
  ttLapStart: 0,
  ttLapTimes: [],
  gpSession: {
    active: false,
    gpIdx: 0,
    raceIdx: 0,
    points: { player: 0, rival1: 0, rival2: 0, rival3: 0, rival4: 0, rival5: 0 },
  },

  // Multiplayer state
  mpMode: '1p', // '1p' | 'local2p' | 'online2p'
  gpPrevButtons: [
    { item: false, ability: false, hop: false },
    { item: false, ability: false, hop: false },
  ],
  online: {
    peer: null,
    conn: null,       // Reliable ordered control channel ('ctrl')
    stateConn: null,  // Unreliable fast 30Hz state channel ('state')
    role: 'none',     // 'none' | 'host' | 'guest'
    roomCode: '',
    connected: false,
    raceSeq: 0,
    sendAccum: 0,
    remoteTargets: {},
    connectTimeoutId: null,
    autoJoinTimerId: null,
    lastEventTimes: {},
  },

  // Camera state
  camPosCurrent: new THREE.Vector3(0, 26, 98),
  camLookCurrent: new THREE.Vector3(0, 12, 0),
  camUpCurrent: new THREE.Vector3(0, 1, 0),
  camHeadingYaw: 0,
  camP2State: {
    pos: new THREE.Vector3(0, 26, 98),
    look: new THREE.Vector3(0, 12, 0),
    up: new THREE.Vector3(0, 1, 0),
    headingYaw: 0,
  },

  // Rescue drones (1 per possible human slot so both P1 and P2 get visual rescue drones)
  rescueDrone: null,
  rescueDroneP2: null,

  // Minimap bounds
  mapBounds: { minX: -200, maxX: 300, minZ: -300, maxZ: 300 },
};

if (REDUCED_MOTION_QUERY && typeof REDUCED_MOTION_QUERY.addEventListener === 'function') {
  REDUCED_MOTION_QUERY.addEventListener('change', (e) => {
    state.prefersReducedMotion = e.matches;
  });
}

export function isIntroMode() {
  return Boolean(state.isIntroMode);
}

export function isTimeTrial() {
  return state.raceMode === 'tt' && !state.isIntroMode;
}

export function isLocal2P() {
  return state.mpMode === 'local2p';
}

export function isOnline2P() {
  return state.mpMode === 'online2p' && state.online.connected;
}

export function getLocalPrimaryRacer() {
  if (state.mpMode === 'online2p' && state.online.role === 'guest') {
    return state.racers[1];
  }
  if (state.mpMode === '1p' && state.localSoloRacerIdx === 1 && state.racers[1]) {
    return state.racers[1];
  }
  return state.racers[0];
}

export function isLocalHumanRacer(r) {
  if (!r) return false;
  if (state.mpMode === 'local2p') return r === state.racers[0] || r === state.racers[1];
  if (state.mpMode === 'online2p') {
    if (state.online.role === 'guest') return r === state.racers[1];
    return r === state.racers[0];
  }
  return r === getLocalPrimaryRacer();
}

/**
 * True if THIS client simulates the racer. In Online 2P the host simulates its own car and the AI;
 * the guest simulates only its own car, and every other car is a copy driven by network snapshots.
 * Track effects that change a car (tows, funnels, glides, puddles) must only run on these.
 */
export function isLocallySimulated(r) {
  if (!r) return false;
  if (!isOnline2P()) return true;
  if (isLocalHumanRacer(r)) return true;
  return state.online.role === 'host' && r !== state.racers[1];
}

export function isAnyHumanRacer(r) {
  if (!r) return false;
  if (state.mpMode === 'local2p' || isOnline2P()) {
    return r === state.racers[0] || r === state.racers[1];
  }
  return r === getLocalPrimaryRacer();
}

export function addCameraShake(r, amt) {
  if (!r) return;
  if (isLocal2P()) {
    if (r === state.racers[0]) state.cameraShake = Math.max(state.cameraShake, amt);
    else if (r === state.racers[1]) state.cameraShakeP2 = Math.max(state.cameraShakeP2, amt);
  } else if (r === getLocalPrimaryRacer()) {
    state.cameraShake = Math.max(state.cameraShake, amt);
  }
}
