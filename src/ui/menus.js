import { STORAGE_KEY } from '../config/constants.js';
import { COURSES, GRAND_PRIXS, GP_POINTS_BY_RANK } from '../data/courses.js';
import { CAR_SCHEMES } from '../data/vehicles.js';
import {
  state,
  isTimeTrial,
  isLocal2P,
  isOnline2P,
  getLocalPrimaryRacer,
  isAnyHumanRacer,
} from '../state/gameState.js';
import { dom } from './dom.js';
import { sound } from '../audio/ComicSoundEngine.js';
import {
  saveProgress,
  isGpUnlocked,
  isCarTierUnlocked,
  isCarUnlocked,
  getCarUnlockReason,
  recordCarWin,
  recordTimeTrial,
  isCourseUnlocked,
  getNextUnlockedCourseIdx,
  markInstructionsSeen,
} from '../utils/progression.js';
import { applyCarLivery } from '../vehicles/vehicleBuilder.js';
import { clearTransientRaceFX } from '../fx/fxSystem.js';
import {
  announceSR,
  ordinal,
  formatTime,
  setCaption,
  updateDirectionHUD,
  updateGpHUD,
  updatePowerupHUD,
} from './hud.js';
import { sendOnlineMsg, sendOnlineLobbyState } from '../net/onlineMultiplayer.js';

let hooks = {};
export function bindMenuHooks(h) {
  hooks = h;
}

export function getActiveDifficultyScale() {
  if (state.gpSession.active) {
    return GRAND_PRIXS[state.gpSession.gpIdx].aiSpeedScale;
  }
  const gpOwner = GRAND_PRIXS.find((g) => g.courseIndices.includes(state.currentCourseIdx));
  return gpOwner ? gpOwner.aiSpeedScale : 1.0;
}

export function assignRivalCarsForEvent() {
  const p2IsHuman = isLocal2P() || state.mpMode === 'online2p';
  const playerScheme = CAR_SCHEMES[state.selectedCarIdx] || CAR_SCHEMES[0];
  applyCarLivery(state.racers[0], playerScheme, !p2IsHuman);
  if (p2IsHuman) state.racers[0].name = `${playerScheme.name} (P1)`;

  const p2Scheme = p2IsHuman ? (CAR_SCHEMES[state.selectedCarIdxP2] || CAR_SCHEMES[1]) : null;
  if (p2Scheme) {
    applyCarLivery(state.racers[1], p2Scheme, false);
    state.racers[1].name = `${p2Scheme.name} (P2)`;
  }

  let targetTier = playerScheme.tier;
  if (state.gpSession.active) {
    targetTier = Math.max(GRAND_PRIXS[state.gpSession.gpIdx].aiCarTier, Math.min(3, playerScheme.tier));
  }
  const takenIds = new Set([playerScheme.id]);
  if (p2Scheme) takenIds.add(p2Scheme.id);

  let pool = CAR_SCHEMES.filter((s) => s.tier === targetTier && !takenIds.has(s.id));
  if (pool.length < 3) {
    const extra = CAR_SCHEMES.filter((s) => !takenIds.has(s.id) && !pool.includes(s));
    pool = pool.concat(extra);
  }

  const startIdx = p2IsHuman ? 2 : 1;
  for (let i = startIdx; i < state.racers.length; i++) {
    const pick = pool[(i - startIdx) % pool.length] || CAR_SCHEMES[i % CAR_SCHEMES.length];
    applyCarLivery(state.racers[i], pick);
  }
}

/**
 * Manages background `inert` state when custom overlays (`start`, `pause`, `finish`) open/close.
 */
export function syncOverlayInert() {
  const startOpen = !dom.startOverlay.hidden;
  const pauseOpen = !dom.pauseOverlay.hidden;
  const finishOpen = !dom.finishOverlay.hidden;
  const anyOverlay = startOpen || pauseOpen || finishOpen;

  dom.hudEl.inert = anyOverlay;
  // Keep corner tools reachable during start menu, inert during pause/finish modals
  if (dom.cornerToolsEl) dom.cornerToolsEl.inert = pauseOpen || finishOpen;
  if (dom.adminBarEl) dom.adminBarEl.inert = pauseOpen || finishOpen;
}

export function renderGpPicker() {
  const prevFocusId = document.activeElement?.dataset?.gpIdx;
  dom.gpPickerEl.innerHTML = '';

  GRAND_PRIXS.forEach((gp, idx) => {
    const unlocked = isGpUnlocked(state.progress, idx, state.adminMode);
    const won = state.progress.wonGps.includes(gp.id);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'gp-card' + (won ? ' won' : '') + (!unlocked ? ' locked' : '');
    btn.dataset.gpIdx = String(idx);
    btn.setAttribute('aria-pressed', String(idx === state.selectedGpIdx));
    btn.disabled = !unlocked;

    const trackNames = gp.courseIndices.map((ci) => COURSES[ci].shortName).join(' • ');
    const statusText = !unlocked ? '🔒 LOCKED' : (won ? '★ CHAMPION' : gp.difficultyLabel);

    // Valid phrasing content (<span>s) inside <button>
    btn.innerHTML = `
      <span class="gp-card-head">
        <span class="gp-logo-box" style="background:${gp.logoBg}">${gp.logoSvg}</span>
        <span class="gp-card-title-wrap">
          <span class="gp-card-num">CUP ${gp.num}</span>
          <span class="gp-card-name">${gp.name}</span>
          <span class="gp-card-status">${statusText}</span>
        </span>
      </span>
      <span class="gp-track-list">${trackNames}</span>
    `;

    btn.addEventListener('click', () => {
      if (!unlocked) return;
      sound.init();
      sound.playTone(587.33, 0.08, 'triangle', 0.11);
      state.selectedGpIdx = idx;
      const firstCourse = gp.courseIndices[0];
      if (firstCourse !== state.currentCourseIdx) hooks.loadCourse?.(firstCourse);
      renderGpPicker();
      sendOnlineLobbyState();
      updateStartButtonLabel();
    });
    dom.gpPickerEl.appendChild(btn);
  });

  if (prevFocusId !== undefined) {
    const restore = dom.gpPickerEl.querySelector(`button[data-gp-idx="${prevFocusId}"]`);
    if (restore && !restore.disabled) restore.focus();
  }
}

export function renderCoursePicker() {
  const prevFocusIdx = document.activeElement?.dataset?.courseIdx;
  dom.coursePickerEl.innerHTML = '';

  COURSES.forEach((c, idx) => {
    const unlocked = isCourseUnlocked(state.progress, GRAND_PRIXS, idx, state.adminMode);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'course-btn' + (!unlocked ? ' locked' : '');
    btn.dataset.courseIdx = String(idx);
    btn.setAttribute('aria-pressed', String(idx === state.currentCourseIdx));
    btn.disabled = !unlocked;
    const pb = state.progress.bestTimes?.[c.id];
    const pbTag = (state.raceMode === 'tt' && unlocked)
      ? (pb
        ? `<span class="course-btn-pb">★ ${formatTime(pb.total)}</span>`
        : '<span class="course-btn-pb empty">NO RECORD</span>')
      : '';
    btn.innerHTML = `
      <span class="course-btn-issue">${c.issueLabel}</span>
      <span class="course-btn-name">${unlocked ? c.shortName : '🔒 LOCKED'}</span>
      ${pbTag}
    `;
    btn.addEventListener('click', () => {
      if (!unlocked) return;
      sound.init();
      sound.playTone(620, 0.08, 'triangle', 0.1);
      hooks.loadCourse?.(idx);
      sendOnlineLobbyState();
      updateStartButtonLabel();
    });
    dom.coursePickerEl.appendChild(btn);
  });

  if (prevFocusIdx !== undefined) {
    const restore = dom.coursePickerEl.querySelector(`button[data-course-idx="${prevFocusIdx}"]`);
    if (restore && !restore.disabled) restore.focus();
  }
}

export function setRaceMode(mode) {
  state.raceMode = mode;
  if (mode === 'tt' && state.mpMode !== '1p') {
    hooks.setMultiplayerMode?.('1p');
  }
  dom.tabModeGpEl.setAttribute('aria-pressed', String(mode === 'gp'));
  dom.tabModeSingleEl.setAttribute('aria-pressed', String(mode === 'single'));
  if (dom.tabModeTtEl) dom.tabModeTtEl.setAttribute('aria-pressed', String(mode === 'tt'));
  dom.gpPickerEl.hidden = mode !== 'gp';
  dom.coursePickerEl.hidden = mode === 'gp';
  if (mode === 'gp') {
    const gp = GRAND_PRIXS[state.selectedGpIdx];
    if (gp && !gp.courseIndices.includes(state.currentCourseIdx)) {
      hooks.loadCourse?.(gp.courseIndices[0]);
    }
    renderGpPicker();
  } else {
    renderCoursePicker();
  }
  updateStartButtonLabel();
  if (mode !== 'tt') sendOnlineLobbyState();
}

export function renderCarTierTabs() {
  const buttons = dom.carTierTabsEl.querySelectorAll('button[data-tier]');
  buttons.forEach((btn) => {
    const t = Number(btn.dataset.tier);
    const unlocked = isCarTierUnlocked(state.progress, t, state.adminMode)
      && (t < 4 || state.adminMode || state.progress.wonGps.length >= 4);
    btn.setAttribute('aria-pressed', String(t === state.selectedCarTierTab));
    btn.classList.toggle('locked', !unlocked);
  });
}

export function syncP2GarageTabsUI() {
  const showTabs = isLocal2P() || state.mpMode === 'online2p';
  if (!dom.p2GarageTabsEl) return;
  dom.p2GarageTabsEl.hidden = !showTabs;
  if (!showTabs) return;
  const p1Name = (CAR_SCHEMES[state.selectedCarIdx] || CAR_SCHEMES[0]).name;
  const p2Name = (CAR_SCHEMES[state.selectedCarIdxP2] || CAR_SCHEMES[1]).name;
  const b0 = dom.p2GarageTabsEl.querySelector('button[data-slot="0"]');
  const b1 = dom.p2GarageTabsEl.querySelector('button[data-slot="1"]');
  const guestOnline = state.mpMode === 'online2p' && state.online.role === 'guest';
  const hostOnline = state.mpMode === 'online2p' && state.online.role === 'host';
  if (b0) {
    b0.textContent = `P1: ${p1Name}`;
    b0.setAttribute('aria-pressed', String(state.garageActiveSlot === 0));
    b0.disabled = guestOnline;
  }
  if (b1) {
    b1.textContent = `P2: ${p2Name}`;
    b1.setAttribute('aria-pressed', String(state.garageActiveSlot === 1));
    b1.disabled = hostOnline;
  }
}

export function renderCarPicker() {
  const prevCarIdx = document.activeElement?.dataset?.carIdx;
  renderCarTierTabs();
  syncP2GarageTabsUI();
  dom.carPickerEl.innerHTML = '';

  const activeIdx = state.garageActiveSlot === 1 ? state.selectedCarIdxP2 : state.selectedCarIdx;
  const makePips = (val) => {
    let html = '';
    for (let p = 1; p <= 6; p++) {
      html += `<span class="stat-pip${p <= val ? ' filled' : ''}"></span>`;
    }
    return html;
  };

  CAR_SCHEMES.forEach((scheme, idx) => {
    if (scheme.tier !== state.selectedCarTierTab) return;
    const unlocked = isCarUnlocked(state.progress, CAR_SCHEMES, scheme, state.adminMode);
    const won = Boolean(state.progress.wonCars[scheme.id]);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'car-card' + (scheme.isSuperCar ? ' super-card' : '') + (!unlocked ? ' locked' : '');
    btn.dataset.carIdx = String(idx);
    btn.setAttribute('aria-pressed', String(unlocked && idx === activeIdx));
    btn.disabled = !unlocked;

    const sw = scheme.swatches || [
      `#${scheme.livery.body.toString(16).padStart(6, '0')}`,
      `#${scheme.livery.accent.toString(16).padStart(6, '0')}`,
      `#${scheme.livery.neon.toString(16).padStart(6, '0')}`,
    ];
    const lockTag = !unlocked
      ? `<span class="car-lock-tag">🔒 ${getCarUnlockReason(state.progress, CAR_SCHEMES, scheme)}</span>`
      : '';
    const wonBadge = won ? '<span class="car-won-badge">★ WON</span>' : '';
    const abTag = scheme.abilityType
      ? `<span class="car-ability-tag">${scheme.abilityIcon || '✦'} ${scheme.abilityName || 'SPECIAL'}${scheme.abilityDesc ? `: ${scheme.abilityDesc}` : ''}</span>`
      : '';

    btn.innerHTML = `
      <span class="car-swatch" aria-hidden="true">
        <span style="background:${sw[0]}"></span>
        <span style="background:${sw[1]}"></span>
        <span style="background:${sw[2]}"></span>
      </span>
      <span class="car-card-name">${scheme.name}${wonBadge}</span>
      ${scheme.role ? `<span class="car-card-role">${scheme.role}</span>` : ''}
      ${abTag}
      ${lockTag}
      <span class="stat-rows">
        <span class="stat-row"><span>SPEED</span><span class="stat-pips">${makePips(scheme.pips.spd)}</span></span>
        <span class="stat-row"><span>ACCEL</span><span class="stat-pips">${makePips(scheme.pips.acc)}</span></span>
        <span class="stat-row"><span>HANDLE</span><span class="stat-pips">${makePips(scheme.pips.hnd)}</span></span>
        <span class="stat-row"><span>DRIFT</span><span class="stat-pips">${makePips(scheme.pips.drf)}</span></span>
      </span>
    `;

    btn.addEventListener('click', () => {
      if (!unlocked) return;
      selectPlayerCarScheme(idx, true);
    });
    dom.carPickerEl.appendChild(btn);
  });

  if (prevCarIdx !== undefined) {
    const restore = dom.carPickerEl.querySelector(`button[data-car-idx="${prevCarIdx}"]`);
    if (restore && !restore.disabled) restore.focus();
  }
}

export function selectPlayerCarScheme(idx, playChime = false, slotOverride = null) {
  const scheme = CAR_SCHEMES[idx];
  if (!scheme) return;
  const p2IsHuman = isLocal2P() || state.mpMode === 'online2p';
  const slot = slotOverride !== null ? slotOverride : state.garageActiveSlot;
  if (slot === 1) {
    state.selectedCarIdxP2 = idx;
    if (state.garageActiveSlot === 1) state.selectedCarTierTab = scheme.tier;
    applyCarLivery(state.racers[1], scheme, false);
    state.racers[1].name = `${scheme.name} (P2)`;
    if (isOnline2P() && state.online.role === 'guest') {
      sendOnlineMsg({ type: 'p2Car', carIdx: idx });
    }
  } else {
    state.selectedCarIdx = idx;
    if (state.garageActiveSlot === 0 || slotOverride === 0) state.selectedCarTierTab = scheme.tier;
    applyCarLivery(state.racers[0], scheme, !p2IsHuman);
    if (p2IsHuman) state.racers[0].name = `${scheme.name} (P1)`;
    if (dom.adminCarSelectEl) dom.adminCarSelectEl.value = String(idx);
    if (isOnline2P() && state.online.role === 'host') {
      sendOnlineLobbyState();
    }
  }
  assignRivalCarsForEvent();
  updatePowerupHUD();
  if (playChime) {
    sound.init();
    sound.playTone(660, 0.09, 'triangle', 0.11);
  }
  renderCarPicker();
}

export function updateStartButtonLabel() {
  if (!dom.btnStartEl) return;
  if (state.mpMode === 'online2p') {
    if (!state.online.connected) {
      dom.btnStartEl.textContent = state.online.role === 'host' ? 'WAIT FOR P2...' : 'JOIN A ROOM FIRST';
      dom.btnStartEl.disabled = true;
    } else if (state.online.role === 'guest') {
      dom.btnStartEl.textContent = 'WAIT FOR HOST...';
      dom.btnStartEl.disabled = true;
    } else {
      dom.btnStartEl.textContent = 'START ONLINE ►';
      dom.btnStartEl.disabled = false;
    }
    return;
  }
  dom.btnStartEl.disabled = false;
  if (isLocal2P()) {
    dom.btnStartEl.textContent = state.raceMode === 'gp' ? 'START 2P CUP!' : 'START 2P RACE!';
    return;
  }
  if (state.raceMode === 'tt') {
    dom.btnStartEl.textContent = 'START TIME TRIAL!';
  } else if (state.raceMode === 'gp') {
    const gp = GRAND_PRIXS[state.selectedGpIdx];
    dom.btnStartEl.textContent = `PLAY ${gp ? gp.name : 'GRAND PRIX'}!`;
  } else {
    dom.btnStartEl.textContent = 'RACE!';
  }
}

export function positionGarageShowroom() {
  const showRacer = (state.garageActiveSlot === 1 && state.racers[1]) ? state.racers[1] : state.racers[0];
  const baseU = (state.currentCourse && state.currentCourse.finishU) ? state.currentCourse.finishU : 0.012;
  if (showRacer) {
    showRacer.u = baseU;
    showRacer.lat = 0;
    showRacer.relYaw = 0;
    showRacer.steerAngle = 0;
    showRacer.driftSlip = 0;
    showRacer.speed = 0;
  }
  let rivalOffset = 1;
  for (const r of state.racers) {
    if (r === showRacer) continue;
    r.u = (baseU + rivalOffset * 0.09) % 1;
    r.lat = rivalOffset % 2 === 0 ? -4.5 : 4.5;
    r.speed = 0;
    rivalOffset++;
  }
}

export function setMenuStep(step, preferredTierTab = null) {
  state.menuStep = step;
  dom.stepWelcomeEl.hidden = step !== 'welcome';
  dom.stepMapEl.hidden = step !== 'map';
  dom.stepCarEl.hidden = step !== 'car';
  dom.startOverlay.classList.toggle('showroom-mode', step === 'car');
  dom.startOverlay.setAttribute(
    'aria-labelledby',
    step === 'map' ? 'cover-title' : step === 'car' ? 'car-step-title' : 'welcome-title'
  );

  if (step === 'map') {
    setRaceMode(state.raceMode);
    document.getElementById('cover-title')?.focus();
  } else if (step === 'car') {
    state.garageActiveSlot = (state.mpMode === 'online2p' && state.online.role === 'guest') ? 1 : 0;
    assignRivalCarsForEvent();
    positionGarageShowroom();
    const currentIdx = state.garageActiveSlot === 1 ? state.selectedCarIdxP2 : state.selectedCarIdx;
    state.selectedCarTierTab = preferredTierTab !== null
      ? preferredTierTab
      : (CAR_SCHEMES[currentIdx]?.tier || 0);
    renderCarPicker();
    updateStartButtonLabel();
    document.getElementById('car-step-title')?.focus();
  } else {
    document.getElementById('btn-welcome-continue')?.focus();
  }
  syncOverlayInert();
}

export function openMainMenu(step = 'map', preferredTierTab = null) {
  state.gameState = 'menu';
  state.gpSession.active = false;
  state.splitFinishGraceTimer = 0;
  state.localSoloRacerIdx = 0;
  state.trackDir = 1;
  sound.stopMusic();
  clearTransientRaceFX();
  hooks.clearAllInputs?.();

  // Clear transient race/airborne/shortcut/reverse-lap states so cars never stay stuck off-track in Garage
  for (const r of state.racers) {
    r.dir = 1;
    r.riftFlipTimer = 0;
    r.riftFlipOrbitAngle = 0;
    r.recoveryState = 'none';
    r.recoveryTimer = 0;
    r.onShortcut = false;
    r.activeJumpDeckIdx = -1;
    r.grappleActive = false;
    r.activeGrappleAnchor = null;
    r.glideTimer = 0;
    r.gliderActive = false;
    r.shieldTimer = 0;
    r.frozenTimer = 0;
    r.spinTimer = 0;
    r.spinAngle = 0;
    r.phantomTimer = 0;
    r.superOverdriveTimer = 0;
    r.hopTimer = 0;
    r.hopHeight = 0;
    if (r.visual) {
      r.visual.root.visible = true;
      if (r.visual.gliderWings) r.visual.gliderWings.visible = false;
      if (r.visual.shieldMesh) r.visual.shieldMesh.visible = false;
      if (r.visual.iceBlockMesh) r.visual.iceBlockMesh.visible = false;
      if (r.visual.dizzyRing) r.visual.dizzyRing.visible = false;
    }
  }
  if (state.rescueDrone) state.rescueDrone.group.visible = false;
  if (state.rescueDroneP2) state.rescueDroneP2.group.visible = false;
  if (state.courseFeatures.grappleBeamMesh) state.courseFeatures.grappleBeamMesh.visible = false;
  if (state.courseFeatures.grappleBeamMeshP2) state.courseFeatures.grappleBeamMeshP2.visible = false;
  state.boostPadMeshes.forEach((pm) => { pm.rotation.y = Math.PI; });
  updateDirectionHUD(1);
  updateGpHUD();

  dom.hudEl.classList.add('hidden');
  dom.hudEl.classList.remove('split-mode');
  if (dom.splitDividerEl) dom.splitDividerEl.hidden = true;
  if (dom.onlineHudBadgeEl) dom.onlineHudBadgeEl.hidden = true;
  dom.pauseOverlay.hidden = true;
  dom.finishOverlay.hidden = true;
  dom.startOverlay.hidden = false;
  if (dom.cornerToolsEl) dom.cornerToolsEl.hidden = false;
  setMenuStep(step, preferredTierTab);
  hooks.updateCameraAspects?.();
}

export function showFinishScreen(getSortedRacersFn) {
  // Re-entrancy guard prevents double-awarding GP points if grace timer and finish line coincide!
  if (state.gameState === 'finished') return;
  state.gameState = 'finished';
  state.splitFinishGraceTimer = 0;
  sound.stopMusic();
  clearTransientRaceFX();

  const sorted = getSortedRacersFn();
  state.lastFinishOrder = sorted.map((r) => r.id);

  // Use local primary racer (P2 for Online Guest, P1 for Host/1P/Local 2P)
  const primary = getLocalPrimaryRacer();
  const primaryRank = sorted.indexOf(primary) + 1;
  const primaryCarIdx = primary === state.racers[1] ? state.selectedCarIdxP2 : state.selectedCarIdx;
  const primaryCarScheme = CAR_SCHEMES[primaryCarIdx] || CAR_SCHEMES[0];

  const kickerEl = document.getElementById('finish-kicker');
  const titleEl = document.getElementById('finish-title');
  const subEl = document.getElementById('finish-sub');
  const tbody = document.getElementById('results-body');
  const playAgainBtn = document.getElementById('btn-play-again');

  const unlockMessages = [];
  let progressDirty = false;
  if (primaryRank === 1 && !isTimeTrial() && !state.adminMode && !state.sessionTaintedByAdmin) {
    const hadCarWin = Boolean(state.progress.wonCars[primaryCarScheme.id]);
    const carMsg = recordCarWin(state.progress, CAR_SCHEMES, primaryCarScheme.id, {
      adminMode: state.adminMode,
      sessionTaintedByAdmin: state.sessionTaintedByAdmin,
    });
    if (!hadCarWin && state.progress.wonCars[primaryCarScheme.id]) progressDirty = true;
    if (carMsg) unlockMessages.push(carMsg);
  }

  // Safely build table rows using textContent (zero innerHTML XSS sink!)
  tbody.innerHTML = '';
  const appendCell = (tr, text, strong = false) => {
    const td = document.createElement('td');
    if (strong) {
      const s = document.createElement('strong');
      s.textContent = text;
      td.appendChild(s);
    } else {
      td.textContent = text;
    }
    tr.appendChild(td);
  };

  const headCol1 = document.querySelector('#results-head-row th:nth-child(1)');
  const headCol2 = document.querySelector('#results-head-row th:nth-child(2)');
  const timeColTh = document.querySelector('#results-head-row th:nth-child(3)');
  const formatRacerGapOrTime = (r) => {
    if (r.finished) return formatTime(r.finishTime);
    if (primary.finished) {
      const gap = Math.max(0.1, (primary.totalProgress - r.totalProgress) * 18);
      return `+${gap.toFixed(2)}s`;
    }
    return 'DNF';
  };

  if (isTimeTrial()) {
    if (headCol1) headCol1.textContent = 'LAP';
    if (headCol2) headCol2.textContent = 'SPLIT';
    if (timeColTh) timeColTh.textContent = 'NOTE';
    dom.finishGpLogoEl.hidden = true;
    dom.thPtsEl.hidden = true;
    dom.thTotalEl.hidden = true;

    const totalTime = primary.finishTime > 0 ? primary.finishTime : state.raceElapsed;
    const splits = state.ttLapTimes.length > 0 ? [...state.ttLapTimes] : [totalTime];
    const bestLapTime = Math.min(...splits);
    const bestLapIdx = splits.indexOf(bestLapTime);

    const ttRes = recordTimeTrial(
      state.progress,
      COURSES,
      CAR_SCHEMES,
      state.currentCourse.id,
      totalTime,
      bestLapTime,
      primaryCarScheme.id,
      { adminMode: state.adminMode, sessionTaintedByAdmin: state.sessionTaintedByAdmin }
    );
    if (ttRes.saved) progressDirty = true;

    kickerEl.textContent = `TIME TRIAL • ${state.currentCourse.shortName}`;
    titleEl.textContent = formatTime(totalTime);
    if (state.adminMode || state.sessionTaintedByAdmin) {
      subEl.textContent = `${primaryCarScheme.name} • BEST LAP ${formatTime(bestLapTime)} • ADMIN RUN`;
    } else if (ttRes.isNewTotal) {
      const impStr = ttRes.deltaTotal !== null ? ` (${ttRes.deltaTotal.toFixed(2)}s FASTER!)` : '';
      subEl.textContent = `★ NEW TRACK RECORD!${impStr}`;
      unlockMessages.push(`★ NEW PERSONAL BEST ON ${state.currentCourse.shortName}: ${formatTime(totalTime)}!`);
    } else if (ttRes.isNewLap) {
      subEl.textContent = `★ NEW BEST LAP: ${formatTime(bestLapTime)} • PB ${formatTime(ttRes.prevTotal)}`;
      unlockMessages.push(`★ NEW BEST LAP: ${formatTime(bestLapTime)}!`);
    } else {
      const diff = ttRes.deltaTotal !== null ? ` (+${ttRes.deltaTotal.toFixed(2)}s vs PB)` : '';
      subEl.textContent = `PB: ${formatTime(ttRes.prevTotal)}${diff}`;
    }

    splits.forEach((lapSec, idx) => {
      const tr = document.createElement('tr');
      if (idx === bestLapIdx) tr.className = 'is-player';
      appendCell(tr, `LAP ${idx + 1}`);
      appendCell(tr, formatTime(lapSec), idx === bestLapIdx);
      appendCell(tr, idx === bestLapIdx ? '★ BEST LAP' : '');
      tbody.appendChild(tr);
    });

    const nextIdx = getNextUnlockedCourseIdx(state.progress, COURSES, GRAND_PRIXS, state.currentCourseIdx, state.adminMode);
    dom.btnNextCourseEl.textContent = `NEXT: ${COURSES[nextIdx].shortName} ►`;
    dom.btnNextCourseEl.dataset.action = 'next-single';
    playAgainBtn.hidden = false;
  } else if (state.gpSession.active) {
    if (headCol1) headCol1.textContent = 'POS';
    if (headCol2) headCol2.textContent = 'RACER';
    const gp = GRAND_PRIXS[state.gpSession.gpIdx];
    const racePtsMap = {};
    sorted.forEach((r, idx) => {
      const pts = GP_POINTS_BY_RANK[idx] || 1;
      racePtsMap[r.id] = pts;
      state.gpSession.points[r.id] = (state.gpSession.points[r.id] || 0) + pts;
    });

    const isCupOver = state.gpSession.raceIdx >= 3;
    const cupSorted = [...state.racers].sort((a, b) => {
      const diff = (state.gpSession.points[b.id] || 0) - (state.gpSession.points[a.id] || 0);
      return diff !== 0 ? diff : (sorted.indexOf(a) - sorted.indexOf(b));
    });
    const cupRank = cupSorted.indexOf(primary) + 1;

    dom.finishGpLogoEl.hidden = false;
    dom.finishGpLogoEl.style.background = gp.logoBg || '#090d1e';
    dom.finishGpLogoEl.innerHTML = gp.logoSvg;
    dom.thPtsEl.hidden = false;
    dom.thTotalEl.hidden = false;

    if (isCupOver) {
      if (timeColTh) timeColTh.textContent = 'R4';
      kickerEl.textContent = `${gp.name} COMPLETE`;
      titleEl.textContent = cupRank === 1 ? '★ CUP CHAMPION! ★' : `${ordinal(cupRank)} IN CUP!`;
      subEl.textContent = `TOTAL: ${state.gpSession.points[primary.id] || 0} PTS`;

      if (cupRank === 1 && !state.adminMode && !state.sessionTaintedByAdmin) {
        // Also award car win for winning the Grand Prix Cup overall
        const hadCarWin = Boolean(state.progress.wonCars[primaryCarScheme.id]);
        const carMsg = recordCarWin(state.progress, CAR_SCHEMES, primaryCarScheme.id, {
          adminMode: state.adminMode,
          sessionTaintedByAdmin: state.sessionTaintedByAdmin,
        });
        if (!hadCarWin && state.progress.wonCars[primaryCarScheme.id]) progressDirty = true;
        if (carMsg) unlockMessages.push(carMsg);

        const alreadyWon = state.progress.wonGps.includes(gp.id);
        if (!alreadyWon) {
          state.progress.wonGps.push(gp.id);
          progressDirty = true;
        }
        if (gp.unlocksGp !== null && gp.unlocksGp > state.progress.unlockedGpMax) {
          state.progress.unlockedGpMax = gp.unlocksGp;
          progressDirty = true;
        }
        if (gp.unlocksCarTier !== null && gp.unlocksCarTier > state.progress.unlockedCarTierMax) {
          state.progress.unlockedCarTierMax = gp.unlocksCarTier;
          progressDirty = true;
        }
        if (GRAND_PRIXS.every((g) => state.progress.wonGps.includes(g.id)) && state.progress.unlockedCarTierMax < 4) {
          state.progress.unlockedCarTierMax = 4;
          progressDirty = true;
        }
        if (!alreadyWon && gp.unlockText) unlockMessages.push(gp.unlockText);
      }

      cupSorted.forEach((r, idx) => {
        const tr = document.createElement('tr');
        if (r === state.racers[0]) tr.className = 'is-player';
        else if (r === state.racers[1] && isAnyHumanRacer(r)) tr.className = 'is-player2';
        const rPos = sorted.indexOf(r) + 1;
        appendCell(tr, ordinal(idx + 1));
        appendCell(tr, r.name);
        appendCell(tr, ordinal(rPos));
        appendCell(tr, `+${racePtsMap[r.id]}`);
        appendCell(tr, String(state.gpSession.points[r.id] || 0), true);
        tbody.appendChild(tr);
      });

      const nextGpIdx = gp.unlocksGp;
      if (cupRank === 1 && nextGpIdx !== null && isGpUnlocked(state.progress, nextGpIdx, state.adminMode)) {
        dom.btnNextCourseEl.textContent = `${GRAND_PRIXS[nextGpIdx].name} ►`;
        dom.btnNextCourseEl.dataset.action = 'next-gp';
        dom.btnNextCourseEl.dataset.gpIdx = String(nextGpIdx);
      } else if (cupRank === 1 && nextGpIdx === null && state.progress.wonGps.length >= GRAND_PRIXS.length && !state.adminMode) {
        dom.btnNextCourseEl.textContent = '★ SUPER GARAGE ►';
        dom.btnNextCourseEl.dataset.action = 'open-super-garage';
      } else {
        dom.btnNextCourseEl.textContent = 'REPLAY CUP ►';
        dom.btnNextCourseEl.dataset.action = 'replay-gp';
      }
      playAgainBtn.hidden = true;
    } else {
      if (timeColTh) timeColTh.textContent = 'TIME';
      kickerEl.textContent = `${gp.name} • RACE ${state.gpSession.raceIdx + 1}/4`;
      titleEl.textContent = primaryRank === 1 ? '1ST PLACE!' : `${ordinal(primaryRank)} PLACE`;
      subEl.textContent = state.currentCourse.name;

      sorted.forEach((r, idx) => {
        const tr = document.createElement('tr');
        if (r === state.racers[0]) tr.className = 'is-player';
        else if (r === state.racers[1] && isAnyHumanRacer(r)) tr.className = 'is-player2';
        appendCell(tr, ordinal(idx + 1));
        appendCell(tr, r.name);
        appendCell(tr, formatRacerGapOrTime(r));
        appendCell(tr, `+${racePtsMap[r.id]}`);
        appendCell(tr, String(state.gpSession.points[r.id] || 0), true);
        tbody.appendChild(tr);
      });

      const nextCourse = COURSES[gp.courseIndices[state.gpSession.raceIdx + 1]];
      dom.btnNextCourseEl.textContent = `NEXT: ${nextCourse.shortName} ►`;
      dom.btnNextCourseEl.dataset.action = 'next-gp-race';
      // Hide REPLAY during Grand Prix so players cannot re-farm GP points for the same race
      playAgainBtn.hidden = true;
    }
  } else {
    if (headCol1) headCol1.textContent = 'POS';
    if (headCol2) headCol2.textContent = 'RACER';
    if (timeColTh) timeColTh.textContent = 'TIME';
    dom.finishGpLogoEl.hidden = true;
    dom.thPtsEl.hidden = true;
    dom.thTotalEl.hidden = true;
    kickerEl.textContent = 'SINGLE RACE COMPLETE';
    titleEl.textContent = primaryRank === 1 ? '1ST PLACE!' : `${ordinal(primaryRank)} PLACE`;
    subEl.textContent = primary.finished
      ? `${state.currentCourse.name} • ${formatTime(primary.finishTime)}`
      : `${state.currentCourse.name} • DNF`;

    sorted.forEach((r, idx) => {
      const tr = document.createElement('tr');
      if (r === state.racers[0]) tr.className = 'is-player';
      else if (r === state.racers[1] && isAnyHumanRacer(r)) tr.className = 'is-player2';
      appendCell(tr, ordinal(idx + 1));
      appendCell(tr, r.name);
      appendCell(tr, formatRacerGapOrTime(r));
      tbody.appendChild(tr);
    });

    const nextIdx = getNextUnlockedCourseIdx(state.progress, COURSES, GRAND_PRIXS, state.currentCourseIdx, state.adminMode);
    dom.btnNextCourseEl.textContent = `NEXT: ${COURSES[nextIdx].shortName} ►`;
    dom.btnNextCourseEl.dataset.action = 'next-single';
    playAgainBtn.hidden = false;
  }

  // Persist progress whenever ANY win or unlock occurred (including final car of a tier!)
  if (progressDirty) {
    saveProgress(state.progress, {
      adminMode: state.adminMode,
      sessionTaintedByAdmin: state.sessionTaintedByAdmin,
    });
  }
  if (unlockMessages.length > 0) {
    dom.unlockBannerEl.hidden = false;
    dom.unlockBannerEl.textContent = unlockMessages.join(' • ');
  } else {
    dom.unlockBannerEl.hidden = true;
  }

  // Disable host-only buttons for Online 2P Guests and move focus to enabled MENU button
  const isOnlineGuest = isOnline2P() && state.online.role === 'guest';
  dom.btnNextCourseEl.disabled = isOnlineGuest;
  playAgainBtn.disabled = isOnlineGuest;
  if (isOnlineGuest) {
    dom.btnNextCourseEl.textContent = 'WAIT FOR HOST...';
  }

  dom.finishOverlay.hidden = false;
  syncOverlayInert();
  if (primaryRank === 1) sound.playHeroicFanfare();
  else sound.playTone(440, 0.25, 'triangle', 0.14);
  announceSR(`Race complete. You finished ${ordinal(primaryRank)}.`);
  if (isOnlineGuest) document.getElementById('btn-finish-menu')?.focus();
  else dom.btnNextCourseEl.focus();
}

export function startGrandPrix(gpIdx) {
  const gp = GRAND_PRIXS[gpIdx];
  if (!gp) return;
  state.gpSession = {
    active: true,
    gpIdx,
    raceIdx: 0,
    points: { player: 0, rival1: 0, rival2: 0, rival3: 0 },
  };
  state.sessionTaintedByAdmin = state.adminMode;
  state.lastFinishOrder = null;
  hooks.loadCourse?.(gp.courseIndices[0]);
  assignRivalCarsForEvent();
  updateGpHUD();
  hooks.resetRace?.(false);
}

export function populateAdminControls() {
  if (!dom.adminTrackSelectEl || !dom.adminCarSelectEl) return;
  dom.adminTrackSelectEl.innerHTML = '';
  COURSES.forEach((c, idx) => {
    const opt = document.createElement('option');
    opt.value = String(idx);
    opt.textContent = `${idx + 1}. ${c.shortName}`;
    dom.adminTrackSelectEl.appendChild(opt);
  });
  dom.adminTrackSelectEl.value = String(state.currentCourseIdx);

  dom.adminCarSelectEl.innerHTML = '';
  CAR_SCHEMES.forEach((s, idx) => {
    const opt = document.createElement('option');
    opt.value = String(idx);
    opt.textContent = `${s.name} (T${s.tier + 1})`;
    dom.adminCarSelectEl.appendChild(opt);
  });
  dom.adminCarSelectEl.value = String(state.selectedCarIdx);
}

export function setAdminMode(enabled) {
  // Block Admin Mode in Online 2P to prevent live WebRTC cheating / desync!
  if (enabled && state.mpMode === 'online2p') {
    setCaption('ADMIN BLOCKED', 'DISABLED IN ONLINE 2P', 2.4);
    return;
  }
  state.adminMode = enabled;
  if (enabled) {
    state.sessionTaintedByAdmin = true;
    populateAdminControls();
  } else {
    // Validate & reset BOTH P1 and P2 car selections if they chose a locked vehicle during Admin Mode
    const p1Scheme = CAR_SCHEMES[state.selectedCarIdx];
    if (!p1Scheme || !isCarUnlocked(state.progress, CAR_SCHEMES, p1Scheme, false)) {
      selectPlayerCarScheme(0, false, 0);
    }
    const p2Scheme = CAR_SCHEMES[state.selectedCarIdxP2];
    if (!p2Scheme || !isCarUnlocked(state.progress, CAR_SCHEMES, p2Scheme, false)) {
      selectPlayerCarScheme(0, false, 1);
    }
    if (!isGpUnlocked(state.progress, state.selectedGpIdx, false)) {
      state.selectedGpIdx = 0;
    }
    if (!isCourseUnlocked(state.progress, GRAND_PRIXS, state.currentCourseIdx, false)) {
      if (state.gameState !== 'menu') openMainMenu('map');
      hooks.loadCourse?.(0);
    }
  }
  if (dom.adminBarEl) dom.adminBarEl.hidden = !enabled;
  renderGpPicker();
  renderCoursePicker();
  renderCarPicker();
  updateStartButtonLabel();
}

export function openInstructionsDialog(_isFirstVisit = false) {
  if (!dom.instructionsDialog) return;
  hooks.clearAllInputs?.();
  markInstructionsSeen();
  if (!dom.instructionsDialog.open) {
    dom.instructionsDialog.showModal();
  }
}

export function setupInstructionsDialogLifecycle() {
  if (!dom.instructionsDialog) return;
  // Reset returnValue on close per modern-web-guidance `dialog` rule
  dom.instructionsDialog.addEventListener('close', () => {
    dom.instructionsDialog.returnValue = '';
    resetSaveArmed = false;
    const resetBtn = document.getElementById('btn-reset-save');
    if (resetBtn) resetBtn.textContent = 'RESET SAVE';
  });

  // Fallback for browsers without native `closedby="any"` (Safari)
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const isOutside = (e, dlg) => {
      const r = dlg.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    dom.instructionsDialog.addEventListener('pointerdown', (e) => {
      pressedOutside = isOutside(e, dom.instructionsDialog);
    });
    dom.instructionsDialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && isOutside(e, dom.instructionsDialog)) {
        dom.instructionsDialog.close();
      }
    });
  }
}

let resetSaveArmed = false;
let resetSaveTimer = null;

export function handleResetSaveClick(btn) {
  if (!resetSaveArmed) {
    resetSaveArmed = true;
    btn.textContent = 'CONFIRM RESET?';
    if (resetSaveTimer) clearTimeout(resetSaveTimer);
    resetSaveTimer = setTimeout(() => {
      resetSaveArmed = false;
      btn.textContent = 'RESET SAVE';
    }, 4000);
    return;
  }
  resetSaveArmed = false;
  if (resetSaveTimer) clearTimeout(resetSaveTimer);
  btn.textContent = 'RESET SAVE';

  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
  state.progress = { unlockedGpMax: 0, unlockedCarTierMax: 0, wonGps: [], wonCars: {}, bestTimes: {} };
  state.selectedGpIdx = 0;
  state.selectedCarTierTab = 0;
  selectPlayerCarScheme(0, false, 0);
  selectPlayerCarScheme(0, false, 1);
  if (state.currentCourseIdx !== 0) hooks.loadCourse?.(0);
  renderGpPicker();
  renderCoursePicker();
  renderCarPicker();
  updatePowerupHUD();
  announceSR('Saved progress reset to defaults.');
}
