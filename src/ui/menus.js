import { TOTAL_LAPS, PALETTE } from '../config/constants.js';
import { COURSES, GRAND_PRIXS, GP_POINTS_BY_RANK } from '../data/courses.js';
import { CAR_SCHEMES } from '../data/vehicles.js';
import {
  state,
  isIntroMode,
  isTimeTrial,
  isLocal2P,
  isOnline2P,
  getLocalPrimaryRacer,
  isAnyHumanRacer,
} from '../state/gameState.js';
import { saveTTGhostIfRecord } from '../gameplay/ttGhost.js';
import { dom } from './dom.js';
import { sound } from '../audio/ComicSoundEngine.js';
import {
  saveProgress,
  completeIntroTrack,
  isGpUnlocked,
  isCarTierUnlocked,
  isCarUnlocked,
  getCarUnlockReason,
  getSuperCarForCup,
  recordCarWin,
  recordTimeTrial,
  isCourseUnlocked,
  getGpUnlockReason,
  getCourseUnlockReason,
  getNextUnlockedCourseIdx,
  markInstructionsSeen,
} from '../utils/progression.js';
import { INTRO_STEPS } from '../gameplay/introTutorial.js';
import { applyCarLivery } from '../vehicles/vehicleBuilder.js';
import { clearTransientRaceFX } from '../fx/fxSystem.js';
import {
  announceSR,
  ordinal,
  formatTime,
  updateDirectionHUD,
  updateGpHUD,
  updatePowerupHUD,
} from './hud.js';
import { sendOnlineMsg, sendOnlineLobbyState } from '../net/onlineMultiplayer.js';
import { cancelFlyover } from '../story/flyover.js';
import { DRIVE_CLASSES, ABILITY_VERBS, LEAGUE_SLOTS, pipsFromStats, starsForTier } from '../utils/carClass.js';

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

// Which racer indices are people right now, and which car each one picked
function humanCarAssignments() {
  if (state.mpMode === 'online2p' && (state.online.role === 'host' || state.online.role === 'guest')) {
    const mySeat = state.online.role === 'guest' ? Math.max(1, state.online.seat || 1) : 0;
    const seats = new Set(state.online.humanSeats || [0]);
    seats.add(mySeat);
    return [...seats].sort((a, b) => a - b).map((seat) => {
      let carIdx;
      if (seat === 0) carIdx = state.selectedCarIdx;
      else if (seat === mySeat) carIdx = state.selectedCarIdxP2;
      else carIdx = state.online.seatCars?.[seat] ?? (seat % CAR_SCHEMES.length);
      return { seat, scheme: CAR_SCHEMES[carIdx] || CAR_SCHEMES[seat % CAR_SCHEMES.length] };
    });
  }
  if (isLocal2P()) {
    return [
      { seat: 0, scheme: CAR_SCHEMES[state.selectedCarIdx] || CAR_SCHEMES[0] },
      { seat: 1, scheme: CAR_SCHEMES[state.selectedCarIdxP2] || CAR_SCHEMES[1] },
    ];
  }
  return [{ seat: 0, scheme: CAR_SCHEMES[state.selectedCarIdx] || CAR_SCHEMES[0] }];
}

export function assignRivalCarsForEvent() {
  const humans = humanCarAssignments();
  const multi = humans.length > 1 || state.mpMode !== '1p';
  for (const h of humans) {
    applyCarLivery(state.racers[h.seat], h.scheme, !multi && h.seat === 0);
    if (multi) state.racers[h.seat].name = `${h.scheme.name} (P${h.seat + 1})`;
  }
  const playerScheme = humans[0].scheme;
  const humanSeats = new Set(humans.map((h) => h.seat));

  let targetTier = playerScheme.tier;
  if (state.gpSession.active) {
    targetTier = Math.max(GRAND_PRIXS[state.gpSession.gpIdx].aiCarTier, Math.min(3, playerScheme.tier));
  }
  const takenIds = new Set(humans.map((h) => h.scheme.id));

  let pool = CAR_SCHEMES.filter((s) => s.tier === targetTier && !takenIds.has(s.id));
  if (pool.length < state.racers.length - humanSeats.size) {
    // Not enough cars in this class for every rival: top up from the rest of the roster (no duplicates)
    const extra = CAR_SCHEMES.filter((s) => !takenIds.has(s.id) && !pool.includes(s));
    pool = pool.concat(extra);
  }

  let k = 0;
  for (let i = 0; i < state.racers.length; i++) {
    if (humanSeats.has(i)) continue;
    const pick = pool[k % pool.length] || CAR_SCHEMES[i % CAR_SCHEMES.length];
    k++;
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

// The Intro Track is a 1P onboarding gate. Online invitees and local 2P couch sessions skip it and get
// the starter progression (first Cup + starter car) so a friend is never shown an all-locked menu.
// One padlock logo for everything locked; hovering or focusing the tile reveals how to unlock it
const LOCK_SVG = '<svg class="lock-logo" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10V7a5 5 0 0 1 10 0v3" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><rect x="4" y="10" width="16" height="11" rx="2.5" fill="currentColor"/><circle cx="12" cy="15.2" r="1.7" fill="#0b1230"/></svg>';
function lockedTileHtml(hint, caption = '') {
  const cap = caption ? `<span class="lock-caption">${caption}</span>` : '';
  return `<span class="lock-face">${LOCK_SVG}${cap}</span><span class="lock-hint">${hint}</span>`;
}
// Locked tiles stay focusable (aria-disabled, not disabled) so hover and keyboard focus can show the hint
function markLocked(btn, label, hint, caption = '') {
  btn.classList.add('lock-tile');
  btn.setAttribute('aria-disabled', 'true');
  btn.setAttribute('aria-label', `${label}, locked. ${hint}`);
  btn.title = hint;
  btn.innerHTML = lockedTileHtml(hint, caption);
}

function gateProgress() {
  if (state.mpMode !== '1p' && !state.progress.introCompleted) {
    return { ...state.progress, introCompleted: true };
  }
  return state.progress;
}

export function syncIntroGateUI() {
  const needsIntro = !state.progress.introCompleted && !state.adminMode && state.mpMode === '1p';
  if (dom.introRequiredBannerEl) {
    dom.introRequiredBannerEl.hidden = !needsIntro;
  }
  if (dom.btnToCarSelectEl) {
    // Online: host or join a room before heading to the garage
    const needsRoom = state.mpMode === 'online2p' && !state.online.role;
    dom.btnToCarSelectEl.disabled = needsIntro || needsRoom;
    dom.btnToCarSelectEl.title = needsRoom ? 'Host or join a room first' : '';
  }
}

// Tiny top-down outline of a course's layout (from its control points) for the Cup cards
const _outlineCache = new Map();
function getCourseOutlineSvg(course) {
  if (!course) return '';
  if (_outlineCache.has(course.id)) return _outlineCache.get(course.id);
  // Looping courses use controlPoints; floating-island courses (space) use disconnected segments
  const isSegmented = Array.isArray(course.segments) && course.segments.length > 0;
  const runs = isSegmented ? course.segments : [course.controlPoints || []];
  const all = runs.flat().map((p) => [p.x, p.z]);
  if (all.length < 3) return '';
  const xs = all.map((p) => p[0]);
  const zs = all.map((p) => p[1]);
  const minX = Math.min(...xs);
  const minZ = Math.min(...zs);
  const span = Math.max(Math.max(...xs) - minX, Math.max(...zs) - minZ, 1);
  const pad = 4;
  const size = 40;
  const k = (size - pad * 2) / span;
  const px = (x) => (pad + (x - minX) * k).toFixed(1);
  const pz = (z) => (pad + (z - minZ) * k).toFixed(1);
  const shapes = runs.map((run) => {
    const pts = run.map((p) => `${px(p.x)},${pz(p.z)}`).join(' ');
    return isSegmented ? `<polyline points="${pts}" />` : `<polygon points="${pts}" />`;
  }).join('');
  const first = runs[0][0];
  const svg = `<svg class="gp-track-map" viewBox="0 0 ${size} ${size}">${shapes}<circle cx="${px(first.x)}" cy="${pz(first.z)}" r="2.4" /></svg>`;
  _outlineCache.set(course.id, svg);
  return svg;
}

export function renderGpPicker() {
  const prevFocusId = document.activeElement?.dataset?.gpIdx;
  syncIntroGateUI();
  dom.gpPickerEl.innerHTML = '';

  GRAND_PRIXS.forEach((gp, idx) => {
    const unlocked = isGpUnlocked(gateProgress(), idx, state.adminMode);
    const won = state.progress.wonGps.includes(gp.id);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'gp-card' + (won ? ' won' : '') + (!unlocked ? ' locked' : '');
    btn.dataset.gpIdx = String(idx);
    btn.setAttribute('aria-pressed', String(unlocked && idx === state.selectedGpIdx));

    const trackNames = gp.courseIndices.map((ci) => COURSES[ci].shortName).join(' • ');
    const statusText = !unlocked
      ? (!gateProgress().introCompleted && idx === 0 ? '🔒 COMPLETE INTRO' : '🔒 LOCKED')
      : (won ? '★ CHAMPION' : gp.difficultyLabel);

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
      <span class="gp-track-maps" aria-hidden="true">${gp.courseIndices.map((ci) => getCourseOutlineSvg(COURSES[ci])).join('')}</span>
      <span class="gp-track-list">${trackNames}</span>
    `;

    if (!unlocked) markLocked(btn, `Cup ${gp.num}`, getGpUnlockReason(gateProgress(), GRAND_PRIXS, idx));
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
    if (restore && restore.getAttribute('aria-disabled') !== 'true') restore.focus();
  }
}

export function renderCoursePicker() {
  const prevFocusIdx = document.activeElement?.dataset?.courseIdx;
  syncIntroGateUI();
  dom.coursePickerEl.innerHTML = '';

  COURSES.forEach((c, idx) => {
    const unlocked = isCourseUnlocked(gateProgress(), GRAND_PRIXS, idx, state.adminMode);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'course-btn' + (!unlocked ? ' locked' : '');
    btn.dataset.courseIdx = String(idx);
    btn.setAttribute('aria-pressed', String(idx === state.currentCourseIdx));
    const pb = state.progress.bestTimes?.[c.id];
    const pbTag = (state.raceMode === 'tt' && unlocked)
      ? (pb
        ? `<span class="course-btn-pb">★ ${formatTime(pb.total)}</span>`
        : '<span class="course-btn-pb empty">NO RECORD</span>')
      : '';
    btn.innerHTML = `
      <span class="course-btn-text">
        <span class="course-btn-issue">${c.issueLabel}</span>
        <span class="course-btn-name">${c.shortName}</span>
        ${pbTag}
      </span>
      <span class="course-btn-map" aria-hidden="true">${getCourseOutlineSvg(c)}</span>
    `;
    if (!unlocked) markLocked(btn, c.issueLabel, getCourseUnlockReason(gateProgress(), GRAND_PRIXS, idx));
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
    if (restore && restore.getAttribute('aria-disabled') !== 'true') restore.focus();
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

const titleCaseCup = (name) => String(name).toLowerCase().replace(/\b\w/g, (ch) => ch.toUpperCase());

// League tabs: one league per Grand Prix, stepping up in power; the last tab is the ultimate car
export function renderCarTierTabs() {
  const prog = gateProgress();
  const buttons = dom.carTierTabsEl.querySelectorAll('button[data-league]');
  buttons.forEach((btn) => {
    const t = Number(btn.dataset.league);
    const gp = GRAND_PRIXS[t];
    if (gp) btn.textContent = `L${t + 1} · ${titleCaseCup(gp.name).replace(' Cup', '').toUpperCase()}`;
    const open = t === 4
      ? CAR_SCHEMES.some((sc) => sc.tier === 4 && isCarUnlocked(prog, CAR_SCHEMES, sc, state.adminMode))
      : state.adminMode || (prog.introCompleted && isCarTierUnlocked(prog, t, false));
    btn.setAttribute('aria-pressed', String(t === state.selectedLeagueTab));
    btn.classList.toggle('locked', !open);
    btn.title = open ? '' : (t === 4
      ? 'Win all 4 cups and a race with every other car'
      : (t === 0 ? 'Finish the intro track' : `Win the ${titleCaseCup(GRAND_PRIXS[t - 1].name)} to open`));
  });
}

// One line under the tabs saying what this league is and how its cars unlock
function leagueNoteText(t) {
  const prog = gateProgress();
  if (t === 4) {
    const fin = CAR_SCHEMES.find((sc) => sc.tier === 4);
    if (!fin) return '';
    return isCarUnlocked(prog, CAR_SCHEMES, fin, state.adminMode)
      ? `★ ${fin.name} unlocked: the ultimate car.`
      : `★ The ultimate car. ${getCarUnlockReason(prog, CAR_SCHEMES, fin)}.`;
  }
  const gp = GRAND_PRIXS[t];
  const cup = gp ? titleCaseCup(gp.name) : `League ${t + 1}`;
  const head = `League ${t + 1} · ${cup} cars`;
  if (!state.adminMode && !(prog.introCompleted && isCarTierUnlocked(prog, t, false))) {
    return `${head} — ${t === 0 ? 'finish the intro track' : `win the ${titleCaseCup(GRAND_PRIXS[t - 1].name)}`} to open this league.`;
  }
  const sup = CAR_SCHEMES.find((sc) => sc.tier === t && sc.unlockGpId);
  if (sup && !state.adminMode && !prog.wonGps.includes(sup.unlockGpId)) {
    return `${head} — win the ${cup} to unlock ${sup.name}${t < 3 ? ` and open League ${t + 2}` : ''}.`;
  }
  return `${head} — all unlocked.`;
}

export function syncP2GarageTabsUI() {
  const showTabs = isLocal2P();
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
  const noteEl = document.getElementById('garage-league-note');
  if (noteEl) noteEl.textContent = leagueNoteText(state.selectedLeagueTab);
  dom.carPickerEl.classList.toggle('league-grid', state.selectedLeagueTab < 4);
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

  // Cars of the chosen league, in a fixed type order: All-Rounder, Bruiser, Drifter, Super-Powered
  const leagueCars = CAR_SCHEMES
    .map((scheme, idx) => ({ scheme, idx }))
    .filter(({ scheme }) => scheme.tier === state.selectedLeagueTab)
    .sort((a, b) => LEAGUE_SLOTS.indexOf(a.scheme.driveClass) - LEAGUE_SLOTS.indexOf(b.scheme.driveClass));
  leagueCars.forEach(({ scheme, idx }) => {
    const unlocked = isCarUnlocked(gateProgress(), CAR_SCHEMES, scheme, state.adminMode);
    const won = Boolean(state.progress.wonCars[scheme.id]);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'car-card' + (scheme.isSuperCar ? ' super-card' : '') + (!unlocked ? ' locked' : '');
    btn.dataset.carIdx = String(idx);
    btn.setAttribute('aria-pressed', String(unlocked && idx === activeIdx));
    // Local 2P: also mark the other player's pick so both choices are visible
    if (isLocal2P() && unlocked) {
      const otherIdx = state.garageActiveSlot === 1 ? state.selectedCarIdx : state.selectedCarIdxP2;
      if (idx === otherIdx && idx !== activeIdx) {
        btn.classList.add('p2-pick');
        btn.dataset.otherPlayer = state.garageActiveSlot === 1 ? 'P1' : 'P2';
      }
    }

    const sw = scheme.swatches || [
      `#${scheme.livery.body.toString(16).padStart(6, '0')}`,
      `#${scheme.livery.accent.toString(16).padStart(6, '0')}`,
      `#${scheme.livery.neon.toString(16).padStart(6, '0')}`,
    ];
    const lockTag = '';
    const wonBadge = won ? '<span class="car-won-badge">★ WON</span>' : '';
    const cls = DRIVE_CLASSES[scheme.driveClass] || DRIVE_CLASSES.allround;
    const pips = pipsFromStats(scheme.stats);
    const abTag = scheme.abilityType
      ? `<span class="car-ability-tag">${scheme.abilityIcon || '✦'} Q: ${ABILITY_VERBS[scheme.abilityType] || scheme.abilityName || 'Special'}</span>`
      : '';

    btn.innerHTML = `
      <span class="car-swatch" aria-hidden="true">
        <span style="background:${sw[0]}"></span>
        <span style="background:${sw[1]}"></span>
        <span style="background:${sw[2]}"></span>
      </span>
      <span class="car-card-name">${scheme.name}${wonBadge}</span>
      <span class="car-card-meta">
        <span class="car-stars" aria-label="${starsForTier(scheme.tier)} star car">${'★'.repeat(starsForTier(scheme.tier))}</span>
        <span class="car-class-chip" title="${cls.desc}">${cls.icon} ${cls.label}</span>
      </span>
      <span class="car-card-role">${cls.desc}</span>
      ${abTag}
      ${lockTag}
      <span class="stat-rows">
        <span class="stat-row"><span>SPEED</span><span class="stat-pips">${makePips(pips.spd)}</span></span>
        <span class="stat-row"><span>ACCEL</span><span class="stat-pips">${makePips(pips.acc)}</span></span>
        <span class="stat-row"><span>HANDLE</span><span class="stat-pips">${makePips(pips.hnd)}</span></span>
        <span class="stat-row"><span>DRIFT</span><span class="stat-pips">${makePips(pips.drf)}</span></span>
      </span>
    `;

    if (!unlocked) {
      const reason = getCarUnlockReason(gateProgress(), CAR_SCHEMES, scheme);
      markLocked(btn, scheme.name, reason, `${cls.icon} ${cls.label}`);
    }
    btn.addEventListener('click', () => {
      if (!unlocked) return;
      selectPlayerCarScheme(idx, true);
    });
    dom.carPickerEl.appendChild(btn);
  });

  // Keep the chosen car in view now that the list can scroll
  const chosen = dom.carPickerEl.querySelector('button[aria-pressed="true"]');
  if (chosen) dom.carPickerEl.scrollTop = Math.max(0, chosen.offsetTop - dom.carPickerEl.offsetTop - 8);

  if (prevCarIdx !== undefined) {
    const restore = dom.carPickerEl.querySelector(`button[data-car-idx="${prevCarIdx}"]`);
    if (restore && restore.getAttribute('aria-disabled') !== 'true') restore.focus();
  }
}

export function selectPlayerCarScheme(idx, playChime = false, slotOverride = null) {
  const scheme = CAR_SCHEMES[idx];
  if (!scheme) return;
  const p2IsHuman = isLocal2P() || state.mpMode === 'online2p';
  const slot = slotOverride !== null ? slotOverride : state.garageActiveSlot;
  if (slot === 1) {
    state.selectedCarIdxP2 = idx;
    const mineIdx = (state.mpMode === 'online2p' && state.online.role === 'guest') ? Math.max(1, state.online.seat || 1) : 1;
    applyCarLivery(state.racers[mineIdx], scheme, false);
    state.racers[mineIdx].name = `${scheme.name} (P${mineIdx + 1})`;
    if (isOnline2P() && state.online.role === 'guest') {
      sendOnlineMsg({ type: 'myCar', carIdx: idx });
    }
  } else {
    state.selectedCarIdx = idx;
    applyCarLivery(state.racers[0], scheme, !p2IsHuman);
    if (p2IsHuman) state.racers[0].name = `${scheme.name} (P1)`;
    if (dom.adminCarSelectEl) dom.adminCarSelectEl.value = String(idx);
    if (isOnline2P() && state.online.role === 'host') {
      sendOnlineLobbyState();
      hooks.broadcastRoster?.();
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
  syncIntroGateUI();
  if (!dom.btnStartEl) return;
  if (state.mpMode === 'online2p') {
    if (!state.online.connected) {
      dom.btnStartEl.textContent = state.online.role === 'host' ? 'WAITING FOR PLAYERS...' : 'JOIN A ROOM FIRST';
      dom.btnStartEl.disabled = true;
    } else if (state.online.role === 'guest') {
      dom.btnStartEl.textContent = 'WAIT FOR HOST...';
      dom.btnStartEl.disabled = true;
    } else {
      dom.btnStartEl.textContent = `START • ${(state.online.humanSeats || [0]).length} PLAYERS ►`;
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
  const mySlotRacer = (state.mpMode === 'online2p' && state.online.role === 'guest')
    ? state.racers[Math.max(1, state.online.seat || 1)]
    : state.racers[1];
  const showRacer = (state.garageActiveSlot === 1 && mySlotRacer) ? mySlotRacer : state.racers[0];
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
    state.selectedLeagueTab = preferredTierTab !== null ? preferredTierTab : (CAR_SCHEMES[currentIdx]?.tier || 0);
    renderCarPicker();
    updateStartButtonLabel();
    document.getElementById('car-step-title')?.focus();
  } else {
    document.getElementById('btn-welcome-continue')?.focus();
  }
  syncOverlayInert();
}

export function openMainMenu(step = 'map', preferredTierTab = null) {
  cancelFlyover();
  dom.hudEl?.classList.remove('flyover-hud');
  const wasIntro = Boolean(state.isIntroMode || state.currentCourse?.isIntro);
  state.gameState = 'menu';
  state.isIntroMode = false;
  state.intro = null;
  state.gpSession.active = false;
  state.splitFinishGraceTimer = 0;
  state.localSoloRacerIdx = 0;
  state.trackDir = 1;
  sound.stopMusic();
  clearTransientRaceFX();
  hooks.clearAllInputs?.();

  if (wasIntro) {
    // Loading the intro never changes currentCourseIdx, so this restores the track picked before it
    hooks.loadCourse?.(state.currentCourseIdx || 0);
  }

  // Clear transient race/airborne/shortcut/reverse-lap states so cars never stay stuck off-track in Garage
  for (const r of state.racers) {
    r.dir = 1;
    r.brakeInput = false;
    r.airLift = 0;
    r.airPitch = 0;
    r.thermalIdx = -1;
    // The garage doesn't run per-frame car visuals, so switch lit brake lights off here directly
    if (r.visual?.taillightMat && r.visual.brakeLit) {
      r.visual.brakeLit = false;
      r.visual.taillightMat.color.setHex(PALETTE.crimson);
    }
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
    r.spinDuration = 0; r.spinLeftPrev = 0; r.hitBounceTimer = 0; r.hitLift = 0; r.launchTimer = 0; r.launchTarget = 0;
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
  dom.hudEl.classList.remove('split-mode', 'intro-mode', 'intro-focus-nitro', 'intro-focus-cubes');
  if (dom.introCoachEl) dom.introCoachEl.hidden = true;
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
  const primaryCarIdx = primary === state.racers[0] ? state.selectedCarIdx : state.selectedCarIdxP2;
  const primaryCarScheme = CAR_SCHEMES[primaryCarIdx] || CAR_SCHEMES[0];

  const kickerEl = document.getElementById('finish-kicker');
  const titleEl = document.getElementById('finish-title');
  const subEl = document.getElementById('finish-sub');
  const tbody = document.getElementById('results-body');
  const playAgainBtn = document.getElementById('btn-play-again');

  const unlockMessages = [];
  let progressDirty = false;
  if (primaryRank === 1 && !isIntroMode() && !isTimeTrial() && !state.adminMode && !state.sessionTaintedByAdmin) {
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
      // Estimate the gap from the winner's real average lap time (was a hard-coded 18s/lap guess)
      const lapSecs = (primary.finishTime || state.raceElapsed) / Math.max(1, TOTAL_LAPS);
      const gap = Math.max(0.1, (primary.totalProgress - r.totalProgress) * lapSecs);
      return `+${gap.toFixed(2)}s`;
    }
    return 'DNF';
  };

  if (isIntroMode()) {
    if (headCol1) headCol1.textContent = 'STEP';
    if (headCol2) headCol2.textContent = 'SKILL';
    if (timeColTh) timeColTh.textContent = 'STATUS';
    const firstGp = GRAND_PRIXS[0];
    const firstCar = CAR_SCHEMES[0];
    dom.finishGpLogoEl.hidden = false;
    dom.finishGpLogoEl.style.background = firstGp.logoBg || '#090d1e';
    dom.finishGpLogoEl.innerHTML = firstGp.logoSvg;
    dom.thPtsEl.hidden = true;
    dom.thTotalEl.hidden = true;

    const newlyUnlocked = completeIntroTrack(state.progress, {
      adminMode: state.adminMode,
      sessionTaintedByAdmin: state.sessionTaintedByAdmin,
    });
    if (newlyUnlocked) {
      progressDirty = true;
      markInstructionsSeen();
      unlockMessages.push(`★ UNLOCKED: ${firstGp.name} + ${firstCar.name}!`);
    } else {
      unlockMessages.push(`✓ TRAINING COMPLETE — ${firstGp.name} & ${firstCar.name} READY!`);
    }

    kickerEl.textContent = 'INTRO TRACK COMPLETE';
    titleEl.textContent = 'READY TO RACE!';
    subEl.textContent = `ALL 5 SKILLS MASTERED • ${formatTime(primary.finishTime || state.raceElapsed)}`;

    INTRO_STEPS.forEach((step) => {
      const tr = document.createElement('tr');
      tr.className = 'is-player';
      appendCell(tr, String(step.num));
      appendCell(tr, step.title, true);
      appendCell(tr, '✓ MASTERED');
      tbody.appendChild(tr);
    });

    dom.btnNextCourseEl.textContent = `PLAY ${firstGp.name} ►`;
    dom.btnNextCourseEl.dataset.action = 'start-first-gp';
    playAgainBtn.hidden = true;
  } else if (isTimeTrial()) {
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
    const ghostSaved = saveTTGhostIfRecord(ttRes.isNewTotal && ttRes.saved, totalTime);

    kickerEl.textContent = `TIME TRIAL • ${state.currentCourse.shortName}`;
    titleEl.textContent = formatTime(totalTime);
    if (state.adminMode || state.sessionTaintedByAdmin) {
      subEl.textContent = `${primaryCarScheme.name} • BEST LAP ${formatTime(bestLapTime)} • ADMIN RUN`;
    } else if (ttRes.isNewTotal) {
      const impStr = ttRes.deltaTotal !== null ? ` (${ttRes.deltaTotal.toFixed(2)}s FASTER!)` : '';
      subEl.textContent = `★ NEW TRACK RECORD!${impStr}${ghostSaved ? ' • GHOST SAVED' : ''}`;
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
        const cupSuper = getSuperCarForCup(CAR_SCHEMES, gp.id);
        if (!alreadyWon && cupSuper) unlockMessages.push(`NEW SUPER CAR: ${cupSuper.name}!`);
        const finalCar = CAR_SCHEMES.find((s) => s.tier === 4);
        if (!alreadyWon && finalCar && isCarUnlocked(state.progress, CAR_SCHEMES, finalCar, false)) {
          unlockMessages.push(`ULTIMATE CAR UNLOCKED: ${finalCar.name}!`);
        }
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
  if (isIntroMode() || primaryRank === 1) sound.playHeroicFanfare();
  else sound.playTone(440, 0.25, 'triangle', 0.14);
  announceSR(
    isIntroMode()
      ? 'Intro track complete! Justice Cup and Krypton Comet unlocked.'
      : `Race complete. You finished ${ordinal(primaryRank)}.`
  );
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
    points: Object.fromEntries(state.racers.map((r) => [r.id, 0])),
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

// Cheat buttons (full nitro, lap 3, win, quick race) would desync online races, so disable them there
export function syncAdminBar() {
  const online = state.mpMode === 'online2p';
  for (const id of ['admin-race-btn', 'admin-full-q', 'admin-full-nitro', 'admin-lap3', 'admin-win']) {
    const btn = document.getElementById(id);
    if (!btn) continue;
    btn.disabled = online;
    btn.title = online ? 'Not available in online rooms (admin unlocks still apply)' : '';
  }
  if (dom.adminCarSelectEl) dom.adminCarSelectEl.disabled = online;
  if (dom.adminTrackSelectEl) dom.adminTrackSelectEl.disabled = online;
}

export function setAdminMode(enabled) {
  // Online, admin mode only unlocks tracks and cars; the in-race cheat buttons stay off (see syncAdminBar)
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
  syncAdminBar();
  renderGpPicker();
  renderCoursePicker();
  renderCarPicker();
  updateStartButtonLabel();
}

let helpOpener = null;
export function openInstructionsDialog(_isFirstVisit = false) {
  if (!dom.instructionsDialog) return;
  hooks.clearAllInputs?.();
  markInstructionsSeen();
  if (!dom.instructionsDialog.open) {
    // Remember what opened it so focus can go back there when the dialog closes
    helpOpener = document.activeElement instanceof HTMLElement && document.activeElement !== document.body
      ? document.activeElement : null;
    dom.instructionsDialog.showModal();
  }
}

export function setupInstructionsDialogLifecycle() {
  if (!dom.instructionsDialog) return;
  // Reset returnValue on close per modern-web-guidance `dialog` rule
  dom.instructionsDialog.addEventListener('close', () => {
    dom.instructionsDialog.returnValue = '';
    // Return focus to the button that opened help (or the corner HELP button) instead of <body>
    const back = (helpOpener && helpOpener.isConnected && helpOpener.offsetParent !== null)
      ? helpOpener : document.getElementById('btn-instructions');
    helpOpener = null;
    if (back && back.offsetParent !== null) back.focus();
  });
  // Keep Tab inside the dialog
  dom.instructionsDialog.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const items = [...dom.instructionsDialog.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')]
      .filter((el) => !el.disabled && el.offsetParent !== null);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && (document.activeElement === first || !dom.instructionsDialog.contains(document.activeElement))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (document.activeElement === last || !dom.instructionsDialog.contains(document.activeElement))) {
      e.preventDefault();
      first.focus();
    }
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
