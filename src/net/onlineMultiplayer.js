import { Peer } from 'peerjs';
import * as THREE from 'three';
import { PEER_PREFIX, PROTOCOL_VERSION, TOTAL_LAPS, SPIN_RATE } from '../config/constants.js';
import { COURSES, GRAND_PRIXS } from '../data/courses.js';
import { CAR_SCHEMES } from '../data/vehicles.js';
import { POWERUPS } from '../data/powerups.js';
import { state, isOnline2P } from '../state/gameState.js';
import { dom } from '../ui/dom.js';
import { sound } from '../audio/ComicSoundEngine.js';
import {
  generateRoomCode,
  sanitizeRoomCode,
  packRacerState,
  validateRemoteSnapshot,
  validateOnlineEnvelope,
  validateIntInRange,
  isSenderAuthorizedForRacer,
} from '../utils/protocol.js';
import {
  sampleDirectedTrack,
  sampleShortcutFrame,
  sampleJumpDeckFrame,
  getRoadDeckInfo,
  getHalfPipeProfile,
  makeTrackQuaternion,
} from '../track/trackEngine.js';
import { setCaption, showCallout, updateGpHUD, updatePowerupHUD } from '../ui/hud.js';
import { updateCameraAspects } from '../gameplay/camera.js';

let hooks = {};
export function bindOnlineHooks(h) {
  hooks = h;
}

const _tmpQ = new THREE.Quaternion();
const _tmpPipeQ = new THREE.Quaternion();
const _tmpYawQ = new THREE.Quaternion();
const _tmpRollQ = new THREE.Quaternion();
const _AXIS_X = new THREE.Vector3(1, 0, 0);
const _AXIS_Y = new THREE.Vector3(0, 1, 0);
const _AXIS_Z = new THREE.Vector3(0, 0, 1);

export function setOnlineStatus(msg, isConnected = false) {
  if (!dom.onlineStatusPillEl) return;
  dom.onlineStatusPillEl.textContent = msg;
  dom.onlineStatusPillEl.className = isConnected ? 'online-status-pill connected' : 'online-status-pill';
}

export function sendOnlineMsg(payload) {
  const conn = state.online.conn;
  if (!conn || !conn.open) return;
  try {
    conn.send({ v: PROTOCOL_VERSION, raceSeq: state.online.raceSeq, ...payload });
  } catch {
    // Channel closed mid-send; close listener handles teardown
  }
}

export function sendOnlineStateSnapshot(payload) {
  const ch = (state.online.stateConn && state.online.stateConn.open)
    ? state.online.stateConn
    : state.online.conn;
  if (!ch || !ch.open) return;
  try {
    ch.send({ v: PROTOCOL_VERSION, raceSeq: state.online.raceSeq, ...payload });
  } catch {
    // Unreliable snapshot drop is harmless
  }
}

export function sendOnlineLobbyState() {
  if (!isOnline2P() || state.online.role !== 'host') return;
  sendOnlineMsg({
    type: 'lobbyState',
    raceMode: state.raceMode,
    gpIdx: state.selectedGpIdx,
    courseIdx: state.currentCourseIdx,
    p1CarIdx: state.selectedCarIdx,
  });
}

const PEER_ICE_CONFIG = {
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun.cloudflare.com:3478' },
    ],
  },
};

export function sendOnlineStartRace(useCarryoverGrid = false) {
  if (!isOnline2P() || state.online.role !== 'host') return;
  state.online.raceSeq += 1;
  sendOnlineMsg({
    type: 'startRace',
    raceSeq: state.online.raceSeq,
    useCarryoverGrid: Boolean(useCarryoverGrid),
    raceMode: state.raceMode,
    gpActive: state.gpSession.active,
    gpIdx: state.gpSession.gpIdx,
    raceIdx: state.gpSession.raceIdx,
    gpPoints: { ...state.gpSession.points },
    lastFinishOrder: (useCarryoverGrid && Array.isArray(state.lastFinishOrder)) ? [...state.lastFinishOrder] : null,
    courseIdx: state.currentCourseIdx,
    p1CarIdx: state.selectedCarIdx,
    p2CarIdx: state.selectedCarIdxP2,
  });
}

function handleRemoteHumanFinish(r) {
  if (state.gameState !== 'racing') return;
  if (r !== state.racers[0] && r !== state.racers[1]) return;
  const bothDone = Boolean(state.racers[0]?.finished && state.racers[1]?.finished);
  if (bothDone) {
    hooks.showFinishScreen?.();
  } else if (state.splitFinishGraceTimer <= 0) {
    state.splitFinishGraceTimer = 10.0;
    showCallout(`${r.name} FINISHED! 10s!`, 1.4);
  }
}

export function applyRemoteRacerSnapshot(r, rawSnap, dt) {
  const s = validateRemoteSnapshot(rawSnap, {
    maxShortcuts: state.shortcutTracks.length,
    maxJumpDecks: state.courseFeatures.jumpDecks.length,
  });
  if (!s || !r) return;

  r.prevU = r.u;
  r.prevLat = r.lat;
  if (r.prevWorldPos) r.prevWorldPos.copy(r.worldPos);

  let du = s.u - r.u;
  const isSeg = Boolean(state.currentCourse && state.currentCourse.segments && state.currentCourse.segments.length > 1);
  if (!isSeg) {
    if (du > 0.5) du -= 1;
    if (du < -0.5) du += 1;
  }
  const lerpK = Math.min(1, dt * 18);
  if (Math.abs(du) > 0.14) r.u = s.u;
  else r.u = ((r.u + du * lerpK) % 1 + 1) % 1;

  r.lat = THREE.MathUtils.lerp(r.lat, s.lat, lerpK);
  r.speed = THREE.MathUtils.lerp(r.speed, s.spd, lerpK);
  r.relYaw = THREE.MathUtils.lerp(r.relYaw, s.yaw, lerpK);
  r.driftSlip = THREE.MathUtils.lerp(r.driftSlip, s.slip, lerpK);
  r.steerAngle = THREE.MathUtils.lerp(r.steerAngle, s.steer, lerpK);
  r.deckElev = THREE.MathUtils.lerp(r.deckElev, s.elev, lerpK);
  r.lap = s.lap;
  r.totalProgress = Math.max(r.totalProgress, s.prog);
  r.dir = s.dir;
  r.recoveryState = s.recCode === 1 ? 'airborne' : s.recCode === 2 ? 'falling' : s.recCode === 3 ? 'rescuing' : 'none';
  r.onShortcut = s.scCode >= 0;
  r.activeShortcutIdx = Math.max(0, s.scCode);
  r.scU = s.scU;
  r.scLat = s.scLat;
  r.activeJumpDeckIdx = s.jdCode;
  r.jdU = s.jdU;
  r.jdLat = s.jdLat;
  r.hopHeight = s.hopH;
  r.airLift = s.lift;
  r.airPitch = s.pitch;
  r.shieldTimer = s.shT;
  r.frozenTimer = s.frT;
  r.spinTimer = s.spT;
  r.phantomTimer = s.phT;
  r.superOverdriveTimer = s.suT;
  r.glideTimer = s.glT;
  r.isDrifting = Boolean(s.flags & 1);
  r.isBoosting = Boolean(s.flags & 2);
  r.halfPipeWall = (s.flags & 4) ? 1 : 0;
  r.grappleActive = Boolean(s.flags & 8);
  r.gliderActive = Boolean(s.flags & 32);

  // Sync AI & remote finish states cleanly so Guest & Host podiums + GP points match!
  if ((s.flags & 16) && !r.finished && s.prog >= TOTAL_LAPS - 0.65) {
    r.finished = true;
    r.finishTime = s.finT > 0 ? Math.min(s.finT, state.raceElapsed + 15) : state.raceElapsed;
    handleRemoteHumanFinish(r);
  }

  if (s.spT > 0) r.spinAngle += dt * SPIN_RATE;
  else r.spinAngle = 0;

  if (r.visual && r.visual.shieldMesh) {
    r.visual.shieldMesh.visible = s.shT > 0 || s.phT > 0 || s.suT > 0;
  }
  if (r.visual && r.visual.iceBlockMesh) r.visual.iceBlockMesh.visible = s.frT > 0;
  if (r.visual && r.visual.dizzyRing) {
    r.visual.dizzyRing.visible = s.spT > 0;
    if (s.spT > 0) r.visual.dizzyRing.rotation.y += dt * 7.5;
  }
  if (r.visual && r.visual.gliderWings) r.visual.gliderWings.visible = s.glT > 0 || r.gliderActive;
  if (r.visual && r.visual.wheels) {
    for (const w of r.visual.wheels) w.rotation.x += s.spd * dt * 2.3;
  }
  if (r.visual && r.visual.flameCones) {
    const fLen = r.isBoosting ? 1.85 : (s.spd > 20 ? 0.65 : 0.08);
    const fRad = r.isBoosting ? 1.25 : 0.78;
    r.visual.flameCones.forEach((fl) => fl.scale.set(fRad, fRad, fLen));
  }

  if (r.recoveryState !== 'none') {
    r.worldPos.set(s.wx, s.wy, s.wz);
    r.visual.root.position.copy(r.worldPos);
  } else if (r.activeJumpDeckIdx >= 0 && state.courseFeatures.jumpDecks[r.activeJumpDeckIdx]) {
    const jf = sampleJumpDeckFrame(r.activeJumpDeckIdx, r.jdU);
    r.worldPos.copy(jf.pos).addScaledVector(jf.right, r.jdLat).addScaledVector(jf.up, 0.25 + r.hopHeight);
    r.visual.root.position.copy(r.worldPos);
    r.visual.root.quaternion.copy(makeTrackQuaternion(jf, _tmpQ));
  } else if (r.onShortcut && state.shortcutTracks[r.activeShortcutIdx]) {
    const sf = sampleShortcutFrame(r.scU, r.dir || 1, r.activeShortcutIdx);
    r.worldPos.copy(sf.pos).addScaledVector(sf.right, r.scLat).addScaledVector(sf.up, 0.25 + r.hopHeight);
    r.visual.root.position.copy(r.worldPos);
    r.visual.root.quaternion.copy(makeTrackQuaternion(sf, _tmpQ));
  } else {
    const fDir = sampleDirectedTrack(r.u, r.dir);
    const info = getRoadDeckInfo(r.u, state.currentCourse);
    const hp = info.isSplit ? { elev: 0, bankAngle: 0 } : getHalfPipeProfile(r.u, r.lat, state.currentCourse);
    // r.deckElev already includes half-pipe elevation — do not double-add hp.elev!
    r.worldPos.copy(fDir.pos)
      .addScaledVector(fDir.right, r.lat * r.dir)
      .addScaledVector(fDir.up, r.deckElev + 0.1 + r.hopHeight + (r.airLift || 0));
    r.visual.root.position.copy(r.worldPos);
    makeTrackQuaternion(fDir, _tmpQ);
    if (hp.bankAngle) {
      _tmpPipeQ.setFromAxisAngle(_AXIS_Z, -hp.bankAngle * r.dir);
      _tmpQ.multiply(_tmpPipeQ);
    }
    _tmpYawQ.setFromAxisAngle(_AXIS_Y, -(r.relYaw + r.driftSlip * 0.42) + r.spinAngle);
    _tmpRollQ.setFromAxisAngle(_AXIS_Z, -r.steerAngle * 0.14);
    r.visual.root.quaternion.copy(_tmpQ).multiply(_tmpYawQ).multiply(_tmpRollQ);
    if (r.airPitch) {
      _tmpRollQ.setFromAxisAngle(_AXIS_X, -r.airPitch);
      r.visual.root.quaternion.multiply(_tmpRollQ);
    }
    if (r.visual.gliderWings) r.visual.gliderWings.visible = (r.airLift || 0) > 0.5 || (r.glideTimer || 0) > 0;
  }
}

function isEventRateLimited(key, minIntervalMs) {
  const now = performance.now();
  const prev = state.online.lastEventTimes[key] || 0;
  if (now - prev < minIntervalMs) return true;
  state.online.lastEventTimes[key] = now;
  return false;
}

export function handleOnlineData(rawMsg) {
  const msg = validateOnlineEnvelope(rawMsg);
  if (!msg) return;

  if (msg.type === 'lobbyState' && state.online.role === 'guest') {
    if (state.gameState !== 'menu') return;
    if (isEventRateLimited('lobbyState', 100)) return;
    if (msg.raceMode === 'gp' || msg.raceMode === 'single') {
      state.raceMode = msg.raceMode;
      if (dom.tabModeGpEl) dom.tabModeGpEl.setAttribute('aria-pressed', String(msg.raceMode === 'gp'));
      if (dom.tabModeSingleEl) dom.tabModeSingleEl.setAttribute('aria-pressed', String(msg.raceMode === 'single'));
      if (dom.tabModeTtEl) dom.tabModeTtEl.setAttribute('aria-pressed', 'false');
      if (dom.gpPickerEl) dom.gpPickerEl.hidden = msg.raceMode !== 'gp';
      if (dom.coursePickerEl) dom.coursePickerEl.hidden = msg.raceMode !== 'single';
    }
    if (validateIntInRange(msg.gpIdx, 0, GRAND_PRIXS.length - 1)) state.selectedGpIdx = msg.gpIdx;
    if (validateIntInRange(msg.p1CarIdx, 0, CAR_SCHEMES.length - 1) && msg.p1CarIdx !== state.selectedCarIdx) {
      state.selectedCarIdx = msg.p1CarIdx;
      hooks.applyCarLivery?.(state.racers[0], CAR_SCHEMES[state.selectedCarIdx]);
    }
    if (
      validateIntInRange(msg.courseIdx, 0, COURSES.length - 1) &&
      msg.courseIdx !== state.currentCourseIdx &&
      !isEventRateLimited('lobbyCourse', 350)
    ) {
      hooks.loadCourse?.(msg.courseIdx);
    }
    hooks.renderGpPicker?.();
    hooks.renderCoursePicker?.();
    hooks.syncP2GarageTabsUI?.();
    hooks.updateStartButtonLabel?.();
    return;
  }

  if (msg.type === 'p2Car' && state.online.role === 'host') {
    if (state.gameState !== 'menu') return;
    if (isEventRateLimited('p2Car', 150)) return;
    if (validateIntInRange(msg.carIdx, 0, CAR_SCHEMES.length - 1) && msg.carIdx !== state.selectedCarIdxP2) {
      state.selectedCarIdxP2 = msg.carIdx;
      hooks.applyCarLivery?.(state.racers[1], CAR_SCHEMES[state.selectedCarIdxP2]);
      hooks.syncP2GarageTabsUI?.();
    }
    return;
  }

  if (msg.type === 'startRace' && state.online.role === 'guest') {
    if (!validateIntInRange(msg.courseIdx, 0, COURSES.length - 1)) return;
    if (typeof msg.raceSeq !== 'number' || !Number.isInteger(msg.raceSeq) || msg.raceSeq <= state.online.raceSeq) return;
    if (isEventRateLimited('startRace', 1000)) return;
    state.online.raceSeq = msg.raceSeq;
    state.raceMode = (msg.raceMode === 'single') ? 'single' : 'gp';
    state.gpSession.active = Boolean(msg.gpActive);
    if (validateIntInRange(msg.gpIdx, 0, GRAND_PRIXS.length - 1)) {
      state.gpSession.gpIdx = msg.gpIdx;
      state.selectedGpIdx = msg.gpIdx;
    }
    if (validateIntInRange(msg.raceIdx, 0, 3)) state.gpSession.raceIdx = msg.raceIdx;
    if (msg.gpPoints && typeof msg.gpPoints === 'object') {
      for (const k of ['player', 'rival1', 'rival2', 'rival3']) {
        const v = msg.gpPoints[k];
        if (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 500) {
          state.gpSession.points[k] = Math.floor(v);
        }
      }
    }
    if (Array.isArray(msg.lastFinishOrder) && msg.lastFinishOrder.length === 4) {
      const validIds = new Set(['player', 'rival1', 'rival2', 'rival3']);
      if (
        msg.lastFinishOrder.every((id) => validIds.has(id)) &&
        new Set(msg.lastFinishOrder).size === 4
      ) {
        state.lastFinishOrder = [...msg.lastFinishOrder];
      }
    } else {
      state.lastFinishOrder = null;
    }
    if (validateIntInRange(msg.p1CarIdx, 0, CAR_SCHEMES.length - 1)) state.selectedCarIdx = msg.p1CarIdx;
    if (validateIntInRange(msg.p2CarIdx, 0, CAR_SCHEMES.length - 1)) state.selectedCarIdxP2 = msg.p2CarIdx;

    if (msg.courseIdx !== state.currentCourseIdx) hooks.loadCourse?.(msg.courseIdx);
    hooks.assignRivalCarsForEvent?.();
    updateGpHUD();
    state.online.remoteTargets = {};
    hooks.resetRace?.(Boolean(msg.useCarryoverGrid && state.lastFinishOrder));
    return;
  }

  if (msg.type === 'returnToMenu') {
    if (state.gameState === 'menu') return;
    // During an active race/countdown, only the Host may pull the Guest back to the lobby
    if ((state.gameState === 'racing' || state.gameState === 'countdown') && state.online.role !== 'guest') return;
    hooks.openMainMenu?.('map');
    setOnlineStatus(
      state.online.role === 'guest' ? 'HOST RETURNED TO LOBBY' : 'P2 RETURNED TO LOBBY',
      true
    );
    return;
  }

  // Strictly enforce raceSeq epoch on all gameplay packets
  if (msg.raceSeq !== state.online.raceSeq) return;

  if (msg.type === 'state') {
    const snapBounds = {
      maxShortcuts: state.shortcutTracks.length,
      maxJumpDecks: state.courseFeatures.jumpDecks.length,
    };
    if (state.online.role === 'host') {
      if (validateRemoteSnapshot(msg.p2, snapBounds)) state.online.remoteTargets.rival1 = msg.p2;
    } else if (state.online.role === 'guest') {
      if (validateRemoteSnapshot(msg.p1, snapBounds)) state.online.remoteTargets.player = msg.p1;
      if (validateRemoteSnapshot(msg.ai2, snapBounds)) state.online.remoteTargets.rival2 = msg.ai2;
      if (validateRemoteSnapshot(msg.ai3, snapBounds)) state.online.remoteTargets.rival3 = msg.ai3;
      if (
        typeof msg.raceElapsed === 'number' &&
        Number.isFinite(msg.raceElapsed) &&
        msg.raceElapsed >= 0 &&
        msg.raceElapsed <= 36000
      ) {
        const delta = Math.abs(state.raceElapsed - msg.raceElapsed);
        if (delta > 0.15 && delta <= 30) {
          state.raceElapsed = THREE.MathUtils.lerp(state.raceElapsed, msg.raceElapsed, 0.35);
        }
      }
    }
    return;
  }

  if (msg.type === 'event') {
    if (state.gameState !== 'racing' || state.online.raceSeq <= 0) return;
    const kind = msg.kind;
    if (kind === 'itemBox') {
      if (!validateIntInRange(msg.boxIdx, 0, state.itemBoxes.length - 1)) return;
      if (isEventRateLimited('itemBox_any', 500) || isEventRateLimited(`box_${msg.boxIdx}`, 1500)) return;
      const box = state.itemBoxes[msg.boxIdx];
      if (box && box.respawnTimer <= 0) {
        box.respawnTimer = 4.6;
        if (box.pivot) box.pivot.visible = false;
      }
      return;
    }

    if (!isSenderAuthorizedForRacer(state.online.role, msg.racerIdx)) return;
    const r = state.racers[msg.racerIdx];
    if (!r) return;

    if (kind === 'powerup') {
      if (isEventRateLimited(`pu_${msg.racerIdx}`, 1500)) return;
      const pDef = POWERUPS.find((p) => p.id === msg.powerId);
      if (!pDef) return;
      r.rouletteTimer = 0;
      r.heldPowerup = pDef;
      hooks.activatePowerup?.(r, true);
    } else if (kind === 'ability') {
      if (isEventRateLimited(`ab_${msg.racerIdx}`, 7500)) return;
      if (!r.abilityType) return;
      hooks.activateSuperAbility?.(r, true);
    } else if (kind === 'finish') {
      if (!r.finished) {
        if (r.totalProgress < TOTAL_LAPS - 0.65) return;
        const ft = (typeof msg.finishTime === 'number' && Number.isFinite(msg.finishTime) && msg.finishTime > 1 && msg.finishTime <= 36000)
          ? Math.min(msg.finishTime, state.raceElapsed + 15)
          : state.raceElapsed;
        r.finished = true;
        r.finishTime = ft;
      }
      handleRemoteHumanFinish(r);
    }
  }
}

export function clearAutoJoinTimer() {
  if (state.online.autoJoinTimerId) {
    clearTimeout(state.online.autoJoinTimerId);
    state.online.autoJoinTimerId = null;
  }
}

export function leaveOnlineRoom(silent = false) {
  clearAutoJoinTimer();
  if (state.online.connectTimeoutId) {
    clearTimeout(state.online.connectTimeoutId);
    state.online.connectTimeoutId = null;
  }
  const prevConn = state.online.conn;
  const prevStateConn = state.online.stateConn;
  const prevPeer = state.online.peer;
  state.online.conn = null;
  state.online.stateConn = null;
  state.online.peer = null;
  state.online.role = 'none';
  state.online.roomCode = '';
  state.online.connected = false;
  state.online.raceSeq = 0;
  state.online.remoteTargets = {};
  state.online.lastEventTimes = {};

  try { if (prevConn) prevConn.close(); } catch { /* already closed */ }
  try { if (prevStateConn) prevStateConn.close(); } catch { /* already closed */ }
  try { if (prevPeer) prevPeer.destroy(); } catch { /* already destroyed */ }

  document.body.classList.remove('online-active');
  if (dom.onlineRoomShareRowEl) dom.onlineRoomShareRowEl.hidden = true;
  if (dom.btnOnlineLeaveEl) dom.btnOnlineLeaveEl.hidden = true;
  if (dom.onlineHudBadgeEl) dom.onlineHudBadgeEl.hidden = true;
  if (!silent) setOnlineStatus('HOST OR ENTER A CODE TO PLAY ONLINE', false);
  hooks.updateStartButtonLabel?.();
}

function wireControlConn(conn, role) {
  state.online.conn = conn;
  state.online.role = role;

  conn.on('open', () => {
    if (state.online.conn !== conn) return;
    if (state.online.connectTimeoutId) {
      clearTimeout(state.online.connectTimeoutId);
      state.online.connectTimeoutId = null;
    }
    state.online.connected = true;
    document.body.classList.add('online-active');
    if (dom.btnOnlineLeaveEl) dom.btnOnlineLeaveEl.hidden = false;
    setOnlineStatus(
      role === 'host'
        ? `P2 JOINED ROOM ${state.online.roomCode}! READY TO RACE`
        : `CONNECTED TO ROOM ${state.online.roomCode}! PICK YOUR CAR`,
      true
    );
    sound.init();
    sound.playTone(784, 0.14, 'triangle', 0.12);
    if (role === 'host') {
      sendOnlineLobbyState();
    } else {
      // Open unreliable fast 'state' channel ONLY after reliable 'ctrl' is open (eliminates handshake race!)
      if (state.online.peer && !state.online.stateConn) {
        const sc = state.online.peer.connect(PEER_PREFIX + state.online.roomCode, { label: 'state', reliable: false });
        wireStateConn(sc);
      }
      sendOnlineMsg({ type: 'p2Car', carIdx: state.selectedCarIdxP2 });
    }
    hooks.updateStartButtonLabel?.();
    hooks.syncP2GarageTabsUI?.();
    updatePowerupHUD();
  });

  conn.on('data', (data) => {
    if (state.online.conn !== conn) return;
    handleOnlineData(data);
  });

  conn.on('close', () => {
    if (state.online.conn !== conn) return;
    const prevRole = state.online.role;
    const prevStateConn = state.online.stateConn;
    state.online.connected = false;
    state.online.conn = null;
    state.online.stateConn = null;
    state.online.remoteTargets = {};
    state.online.lastEventTimes = {};
    try { if (prevStateConn) prevStateConn.close(); } catch { /* already closed */ }

    document.body.classList.remove('online-active');
    if (dom.onlineHudBadgeEl) dom.onlineHudBadgeEl.hidden = true;

    if (state.gameState === 'racing' || state.gameState === 'countdown') {
      if (prevRole === 'guest') {
        // Keep Guest racing their own car (racers[1]) seamlessly in 1P solo fallback!
        state.localSoloRacerIdx = 1;
        setCaption('CONNECTION LOST', 'HOST DISCONNECTED — CONTINUING SOLO!', 4.0);
        leaveOnlineRoom(true);
        setMultiplayerMode('1p');
        if (state.racers[1]?.finished) hooks.showFinishScreen?.();
      } else {
        setCaption('P2 DISCONNECTED', 'AI TOOK OVER P2 CAR!', 4.0);
        leaveOnlineRoom(true);
        setMultiplayerMode('1p');
      }
    } else if (state.gameState === 'finished') {
      if (dom.btnNextCourseEl) dom.btnNextCourseEl.disabled = false;
      const playAgainBtn = document.getElementById('btn-play-again');
      if (playAgainBtn) playAgainBtn.disabled = false;
      if (prevRole === 'guest') {
        leaveOnlineRoom(true);
        setMultiplayerMode('1p');
      }
      setOnlineStatus('OPPONENT DISCONNECTED', false);
    } else {
      if (prevRole === 'guest') {
        leaveOnlineRoom(true);
        hooks.syncP2GarageTabsUI?.();
      }
      setOnlineStatus('OPPONENT DISCONNECTED', false);
    }
    hooks.updateStartButtonLabel?.();
  });

  conn.on('error', () => {
    if (state.online.conn !== conn) return;
    setOnlineStatus('CONNECTION ERROR — RETRY', false);
  });
}

function wireStateConn(conn) {
  state.online.stateConn = conn;
  conn.on('data', (data) => {
    if (state.online.stateConn !== conn) return;
    // Restrict unreliable channel strictly to 30Hz state snapshots (never control/events!)
    if (!data || data.type !== 'state') return;
    handleOnlineData(data);
  });
  conn.on('close', () => {
    if (state.online.stateConn === conn) state.online.stateConn = null;
  });
  conn.on('error', () => {
    if (state.online.stateConn === conn) state.online.stateConn = null;
  });
}

export function hostOnlineRoom(retryCount = 0) {
  clearAutoJoinTimer();
  if (state.adminMode) hooks.setAdminMode?.(false);
  leaveOnlineRoom(true);
  const code = generateRoomCode(6);
  state.online.roomCode = code;
  state.online.role = 'host';
  setOnlineStatus(`CREATING ROOM ${code}...`, false);
  if (dom.onlineRoomCodeEl) dom.onlineRoomCodeEl.textContent = code;
  if (dom.onlineRoomShareRowEl) dom.onlineRoomShareRowEl.hidden = false;
  if (dom.btnOnlineLeaveEl) dom.btnOnlineLeaveEl.hidden = false;

  const peer = new Peer(PEER_PREFIX + code, PEER_ICE_CONFIG);
  state.online.peer = peer;

  peer.on('open', () => {
    if (state.online.peer !== peer) return;
    setOnlineStatus(`ROOM ${code} OPEN — WAITING FOR P2...`, false);
    hooks.updateStartButtonLabel?.();
  });

  peer.on('connection', (incoming) => {
    if (state.online.peer !== peer) { incoming.close(); return; }
    if (incoming.label === 'state') {
      // Only accept 'state' channel from the authenticated connected peer!
      if (state.online.stateConn || !state.online.conn || incoming.peer !== state.online.conn.peer) {
        incoming.close();
        return;
      }
      wireStateConn(incoming);
      return;
    }
    if (state.online.conn) {
      incoming.close();
      return;
    }
    wireControlConn(incoming, 'host');
    // Release stalled incoming ctrl handshake after 12s so Host isn't permanently locked out
    state.online.connectTimeoutId = setTimeout(() => {
      if (state.online.conn === incoming && !state.online.connected) {
        state.online.conn = null;
        try { incoming.close(); } catch { /* already closed */ }
        setOnlineStatus(`ROOM ${code} OPEN — WAITING FOR P2...`, false);
      }
    }, 12000);
  });

  peer.on('disconnected', () => {
    if (state.online.peer !== peer) return;
    if (!state.online.connected) {
      setOnlineStatus('SIGNALING LOST — RECONNECTING...', false);
      try {
        peer.reconnect();
      } catch {
        leaveOnlineRoom(true);
        setOnlineStatus('ROOM CLOSED — NETWORK LOST', false);
      }
    }
  });

  peer.on('error', (err) => {
    if (state.online.peer !== peer) return;
    if (err && err.type === 'unavailable-id' && retryCount < 3) {
      hostOnlineRoom(retryCount + 1);
      return;
    }
    leaveOnlineRoom(true);
    setOnlineStatus(`HOST ERROR: ${(err && err.type) || 'NETWORK'}`, false);
  });
}

export function joinOnlineRoom(rawCode) {
  clearAutoJoinTimer();
  const code = sanitizeRoomCode(rawCode);
  if (code.length < 4) {
    setOnlineStatus('ENTER A VALID ROOM CODE', false);
    return;
  }
  if (state.adminMode) hooks.setAdminMode?.(false);
  leaveOnlineRoom(true);
  state.online.roomCode = code;
  state.online.role = 'guest';
  setOnlineStatus(`JOINING ROOM ${code}...`, false);
  if (dom.btnOnlineLeaveEl) dom.btnOnlineLeaveEl.hidden = false;

  const peer = new Peer(PEER_ICE_CONFIG);
  state.online.peer = peer;

  state.online.connectTimeoutId = setTimeout(() => {
    if (state.online.peer === peer && !state.online.connected) {
      leaveOnlineRoom(true);
      setOnlineStatus('TIMED OUT — CHECK CODE OR FIREWALL', false);
    }
  }, 12000);

  peer.on('open', () => {
    if (state.online.peer !== peer) return;
    const ctrlConn = peer.connect(PEER_PREFIX + code, { label: 'ctrl', reliable: true });
    wireControlConn(ctrlConn, 'guest');
  });

  peer.on('error', (err) => {
    if (state.online.peer !== peer) return;
    leaveOnlineRoom(true);
    setOnlineStatus(`JOIN ERROR: ${(err && err.type) || 'ROOM NOT FOUND'}`, false);
  });
}

export function setMultiplayerMode(mode) {
  clearAutoJoinTimer();
  if (mode === 'online2p' && state.adminMode) {
    hooks.setAdminMode?.(false);
  }
  if (mode !== 'online2p' && state.online.peer) {
    leaveOnlineRoom(true);
  }
  state.mpMode = mode;
  if (mode !== '1p' && state.raceMode === 'tt') {
    state.raceMode = 'single';
    if (dom.tabModeGpEl) dom.tabModeGpEl.setAttribute('aria-pressed', 'false');
    if (dom.tabModeSingleEl) dom.tabModeSingleEl.setAttribute('aria-pressed', 'true');
    if (dom.tabModeTtEl) dom.tabModeTtEl.setAttribute('aria-pressed', 'false');
    hooks.renderCoursePicker?.();
  }
  state.garageActiveSlot = (mode === 'online2p' && state.online.role === 'guest') ? 1 : 0;
  if (dom.tabMp1pEl) dom.tabMp1pEl.setAttribute('aria-pressed', String(mode === '1p'));
  if (dom.tabMpLocal2pEl) dom.tabMpLocal2pEl.setAttribute('aria-pressed', String(mode === 'local2p'));
  if (dom.tabMpOnline2pEl) dom.tabMpOnline2pEl.setAttribute('aria-pressed', String(mode === 'online2p'));
  if (dom.onlineLobbyBoxEl) dom.onlineLobbyBoxEl.hidden = (mode !== 'online2p');
  hooks.assignRivalCarsForEvent?.();
  hooks.syncDerivedKeys?.();
  hooks.syncP2GarageTabsUI?.();
  // Unlocks depend on mode (2P modes skip the 1P intro gate), so redraw the pickers
  if (state.gameState === 'menu') {
    hooks.renderGpPicker?.();
    hooks.renderCoursePicker?.();
    hooks.renderCarTierTabs?.();
    hooks.renderCarPicker?.();
  }
  hooks.updateStartButtonLabel?.();
  updateCameraAspects();
}

export function tickOnlineNetworkSend(dt) {
  if (!isOnline2P()) return;
  state.online.sendAccum += dt;
  if (state.online.sendAccum < 0.033) return;
  state.online.sendAccum = 0;

  if (state.online.role === 'host') {
    sendOnlineStateSnapshot({
      type: 'state',
      raceElapsed: +state.raceElapsed.toFixed(3),
      p1: packRacerState(state.racers[0]),
      ai2: packRacerState(state.racers[2]),
      ai3: packRacerState(state.racers[3]),
    });
  } else if (state.online.role === 'guest') {
    sendOnlineStateSnapshot({
      type: 'state',
      p2: packRacerState(state.racers[1]),
    });
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => leaveOnlineRoom(true));
}
