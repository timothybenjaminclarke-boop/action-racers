import { TOTAL_LAPS, DRIFT_TIER1_TIME, DRIFT_TIER2_TIME, DRIFT_TIER3_TIME, SPEED_TO_MPH } from '../config/constants.js';
import { GRAND_PRIXS } from '../data/courses.js';
import { POWERUPS } from '../data/powerups.js';
import { state, isIntroMode, isTimeTrial, isLocal2P, getLocalPrimaryRacer } from '../state/gameState.js';
import { INTRO_STEPS, getIntroPromptState } from '../gameplay/introTutorial.js';
import { dom } from './dom.js';
import { sound } from '../audio/ComicSoundEngine.js';
import { getHalfPipeProfile, getCoursePhysics } from '../track/trackEngine.js';
import { getDrawbridgeHud } from '../track/drawbridge.js';
import { getThermalHud } from '../track/thermals.js';
import { getMaelstromHud } from '../track/maelstrom.js';
import { getFoundryHud } from '../track/foundry.js';
import { getDreadnoughtHud } from '../track/dreadnought.js';
import { getRooftopsHud } from '../track/rooftops.js';
import { getTTGhostGap, hasTTGhost } from '../gameplay/ttGhost.js';
import { getCarnivalBeatPhase } from '../track/carnival.js';
import { getMonorailHud } from '../track/monorail.js';
import { getStormHud } from '../track/storm.js';
import { drawMinimap } from './minimap.js';

// Debounced SR announcer (60-80ms delay avoids VoiceOver/NVDA coalescing)
let _srTimerId = null;
export function announceSR(msg) {
  if (!dom.srAnnouncer) return;
  if (_srTimerId) clearTimeout(_srTimerId);
  dom.srAnnouncer.textContent = '';
  _srTimerId = setTimeout(() => {
    dom.srAnnouncer.textContent = msg;
    _srTimerId = null;
  }, 75);
}

export function ordinal(n) {
  if (n === 1) return '1ST';
  if (n === 2) return '2ND';
  if (n === 3) return '3RD';
  return `${n}TH`;
}

export function formatTime(sec) {
  const totalCs = Math.round(Math.max(0, Number.isFinite(sec) ? sec : 0) * 100);
  const mins = Math.floor(totalCs / 6000);
  const secs = Math.floor((totalCs % 6000) / 100);
  const cs = totalCs % 100;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

export function setCaption(kicker, text, duration = 4.0) {
  dom.captionKickerEl.textContent = kicker;
  dom.captionTextEl.textContent = text;
  state.captionResetTimer = duration;
}

export function showCallout(text, duration = 0.95) {
  dom.calloutTextEl.textContent = text;
  dom.centerCalloutEl.classList.add('visible');
  state.calloutHideTimer = duration;
}

export function showItemToast(text, bgColor = '#ffea00', duration = 2.8) {
  dom.itemToastEl.textContent = text;
  dom.itemToastEl.style.background = bgColor;
  dom.itemToastEl.classList.add('visible');
  state.itemToastTimer = duration;
}

export function updateDirectionHUD(dir = state.trackDir) {
  state.trackDir = dir;
  // Only worth showing when the track runs backwards; "FORWARD" on every race was just noise
  dom.hudDirEl.hidden = dir !== -1;
  if (dir === -1) {
    dom.hudDirEl.textContent = '◄ REVERSED';
    dom.hudDirEl.classList.add('reversed');
  } else {
    dom.hudDirEl.textContent = '► FORWARD';
    dom.hudDirEl.classList.remove('reversed');
  }
}

export function updateGpHUD() {
  if (state.gpSession.active) {
    const gp = GRAND_PRIXS[state.gpSession.gpIdx];
    dom.hudGpEl.hidden = false;
    dom.hudGpEl.textContent = `${gp.name} • ${state.gpSession.raceIdx + 1}/4`;
  } else if (isTimeTrial() && state.currentCourse) {
    const pb = state.progress.bestTimes?.[state.currentCourse.id];
    dom.hudGpEl.hidden = false;
    dom.hudGpEl.textContent = pb ? `⏱ PB ${formatTime(pb.total)}` : '⏱ TIME TRIAL';
  } else {
    dom.hudGpEl.hidden = true;
  }
}

export function syncMuteUI() {
  dom.btnMute.textContent = sound.muted ? 'SOUND FX: OFF' : 'SOUND FX: ON';
  dom.btnMute.setAttribute('aria-pressed', String(!sound.muted));
  dom.btnMusic.textContent = sound.musicMuted ? 'MUSIC: OFF' : 'MUSIC: ON';
  dom.btnMusic.setAttribute('aria-pressed', String(!sound.musicMuted));
  const bothMuted = sound.muted && sound.musicMuted;
  dom.btnStartMute.textContent = bothMuted ? 'AUDIO: OFF' : 'AUDIO: ON';
}

export function toggleMute() {
  sound.init();
  sound.setMuted(!sound.muted);
  syncMuteUI();
  announceSR(sound.muted ? 'Sound effects muted' : 'Sound effects unmuted');
}

export function toggleMusic() {
  sound.init();
  sound.setMusicMuted(!sound.musicMuted);
  syncMuteUI();
  announceSR(sound.musicMuted ? 'Background music muted' : 'Background music unmuted');
}

export function toggleAllAudio() {
  sound.init();
  const nextMuted = !(sound.muted && sound.musicMuted);
  sound.setMuted(nextMuted);
  sound.setMusicMuted(nextMuted);
  syncMuteUI();
  announceSR(nextMuted ? 'All audio muted' : 'All audio unmuted');
}

export function updatePowerupHUD() {
  function syncSlot(r, slotEl, iconEl, kickerEl, nameEl, keyEl, keyHint) {
    if (!r || !slotEl) return;
    if (r.heldPowerup) {
      // Pop the slot once when an item locks in (restart the animation if it's already there)
      if (!slotEl.classList.contains('has-item')) {
        slotEl.classList.remove('item-pop');
        void slotEl.offsetWidth;
        slotEl.classList.add('item-pop');
      }
      slotEl.classList.add('has-item');
      slotEl.classList.remove('rolling');
      slotEl.style.borderColor = r.heldPowerup.color;
      iconEl.textContent = r.heldPowerup.icon;
      iconEl.style.background = r.heldPowerup.color;
      iconEl.style.color = '#05070f';
      kickerEl.textContent = 'READY!';
      nameEl.textContent = r.heldPowerup.name;
      keyEl.textContent = keyHint;
    } else if (r.rouletteTimer > 0) {
      const disp = POWERUPS[(r.rouletteDisplayIdx || 0) % POWERUPS.length] || POWERUPS[0];
      slotEl.classList.add('rolling');
      slotEl.classList.remove('has-item');
      slotEl.style.borderColor = disp.color || '#ffea00';
      iconEl.textContent = disp.icon || '⚡';
      iconEl.style.background = disp.color || '#ffea00';
      iconEl.style.color = '#05070f';
      kickerEl.textContent = 'ROLLING...';
      nameEl.textContent = disp.name || '???';
      keyEl.textContent = 'HOLD ON!';
    } else {
      slotEl.classList.remove('has-item', 'rolling');
      slotEl.style.borderColor = '';
      iconEl.textContent = '?';
      iconEl.style.background = '#ffea00';
      iconEl.style.color = '#05070f';
      kickerEl.textContent = 'ITEM';
      nameEl.textContent = 'EMPTY';
      keyEl.textContent = `HIT ? CUBES • ${keyHint.split(' ')[0]}`;
    }
  }
  const prim = getLocalPrimaryRacer();
  if (dom.powerupSlotEl) {
    dom.powerupSlotEl.hidden = isTimeTrial() && !prim?.heldPowerup && !(prim?.rouletteTimer > 0);
  }
  syncSlot(
    prim,
    dom.powerupSlotEl, dom.powerupIconEl, dom.powerupKickerEl, dom.powerupNameEl, dom.powerupKeyEl,
    '[E] USE'
  );
  if (isLocal2P() && state.racers[1]) {
    syncSlot(
      state.racers[1],
      dom.p2PowerupSlotEl, dom.p2PowerupIconEl, dom.p2PowerupKickerEl, dom.p2PowerupNameEl, dom.p2PowerupKeyEl,
      '[L] USE'
    );
  }
}

// Dirty-checked HUD cache prevents 60Hz DOM/layout thrashing on unchanged values
const hudCache = {};
function setText(key, el, val) {
  if (!el || hudCache[key] === val) return;
  hudCache[key] = val;
  el.textContent = val;
}
function setClass(key, el, val) {
  if (!el || hudCache[key] === val) return;
  hudCache[key] = val;
  el.className = val;
}
function setScaleX(key, el, ratio) {
  if (!el) return;
  const clamped = Math.max(0, Math.min(1, ratio));
  const rounded = Math.round(clamped * 200) / 200;
  if (hudCache[key] === rounded) return;
  hudCache[key] = rounded;
  el.style.transform = `scaleX(${rounded})`;
}

export function resetHudCache() {
  for (const k of Object.keys(hudCache)) delete hudCache[k];
}

function updatePlayerTelemetryHUD(prefix, r, rank, els, specialKeyLabel) {
  const mph = Math.round(Math.max(0, r.speed * SPEED_TO_MPH));
  setText(`${prefix}_place`, els.placeEl, isTimeTrial() ? 'TT' : ordinal(rank));
  setText(`${prefix}_speed`, els.speedEl, String(mph));

  // Drift tier pill + compositor scaleX bar
  if (r.isDrifting && r.driftCharge > 0.08) {
    const tier = r.driftCharge >= DRIFT_TIER3_TIME ? 3
      : r.driftCharge >= DRIFT_TIER2_TIME ? 2
        : r.driftCharge >= DRIFT_TIER1_TIME ? 1 : 0;
    const pct = Math.min(1, r.driftCharge / DRIFT_TIER3_TIME);
    const tierClass = tier === 3 ? 'drift-tier-pill active tier-3'
      : tier === 2 ? 'drift-tier-pill active tier-2'
        : tier === 1 ? 'drift-tier-pill active tier-1'
          : 'drift-tier-pill active';
    const tierTxt = tier === 3 ? '★ ULTRA TURBO!'
      : tier === 2 ? '⚡ SUPER TURBO'
        : tier === 1 ? 'MINI-TURBO'
          : 'CHARGING DRIFT';
    setClass(`${prefix}_driftCls`, els.driftPillEl, tierClass);
    setText(`${prefix}_driftLbl`, els.driftLabelEl, tierTxt);
    setScaleX(`${prefix}_driftBar`, els.driftFillEl, pct);
  } else {
    setClass(`${prefix}_driftCls`, els.driftPillEl, 'drift-tier-pill');
  }

  // Nitro segments (authentic lit-red / lit-yellow / lit-boost classes from hud.css!)
  const lit = Math.round(r.nitro / 10);
  const boostingNow = r.isBoosting || r.padBoostTimer > 0 || r.miniTurboTimer > 0;
  const nitroNow = Math.round(r.nitro);
  if (hudCache[`${prefix}_nitroVal`] !== nitroNow) {
    hudCache[`${prefix}_nitroVal`] = nitroNow;
    els.nitroSegmentsEl.setAttribute('aria-valuenow', String(nitroNow));
  }
  const segKey = `${lit}_${boostingNow ? 1 : 0}`;
  if (hudCache[`${prefix}_segs`] !== segKey) {
    hudCache[`${prefix}_segs`] = segKey;
    for (let i = 0; i < els.nitroSegNodes.length; i++) {
      const seg = els.nitroSegNodes[i];
      if (i < lit) {
        seg.className = boostingNow
          ? 'nitro-seg lit-boost'
          : (i >= 6 ? 'nitro-seg lit-yellow' : 'nitro-seg lit-red');
      } else {
        seg.className = 'nitro-seg';
      }
    }
  }

  // Nitro status label (fixed P2 bug: both P1 and P2 exclude isDrifting from .ready!)
  const statusText = boostingNow ? 'BOOST!!'
    : r.isDrifting ? 'CHARGING'
      : (r.nitro >= 15 ? 'READY!' : 'DRIFT');
  const statusCls = (!r.isDrifting && (boostingNow || r.nitro >= 15))
    ? 'nitro-status ready'
    : 'nitro-status';
  setText(`${prefix}_nitroTxt`, els.nitroStatusEl, statusText);
  setClass(`${prefix}_nitroCls`, els.nitroStatusEl, statusCls);

  // Special [Q] / [;] ability button
  if (r.abilityType && els.superBtnEl) {
    if (els.superBtnEl.hidden) els.superBtnEl.hidden = false;
    setText(`${prefix}_supIcon`, els.superIconEl, r.abilityIcon || '✦');
    setText(`${prefix}_supName`, els.superNameEl, r.abilityName || 'SPECIAL');
    const active = r.superOverdriveTimer > 0;
    const ready = r.superCharge >= 100 && !active;
    const chargeFrac = active ? 1 : Math.min(1, r.superCharge / 100);
    setScaleX(`${prefix}_supFill`, els.superFillEl, chargeFrac);
    const kickTxt = active
      ? `ACTIVE! ${r.superOverdriveTimer.toFixed(1)}s`
      : (ready ? `READY! [${specialKeyLabel}]` : `${Math.floor(r.superCharge)}%`);
    setText(`${prefix}_supKick`, els.superKickerEl, kickTxt);
    const btnCls = active
      ? 'super-ability-btn active'
      : (ready ? 'super-ability-btn ready' : 'super-ability-btn');
    setClass(`${prefix}_supCls`, els.superBtnEl, btnCls);
  } else if (els.superBtnEl && !els.superBtnEl.hidden) {
    els.superBtnEl.hidden = true;
  }
}

export function updateIntroCoachHUD(primary) {
  const active = isIntroMode() && Boolean(state.intro);
  if (dom.hudEl) {
    dom.hudEl.classList.toggle('intro-mode', active);
    const stepIdx = active ? state.intro.stepIdx : -1;
    dom.hudEl.classList.toggle('intro-focus-nitro', active && stepIdx === 2);
    dom.hudEl.classList.toggle('intro-focus-cubes', active && stepIdx === 3);
  }
  if (!dom.introCoachEl) return;
  // Hide the coach once the intro is finished so it never sits on top of the results card
  if (!active || state.intro.finished) {
    if (!dom.introCoachEl.hidden) dom.introCoachEl.hidden = true;
    return;
  }
  if (dom.introCoachEl.hidden) dom.introCoachEl.hidden = false;

  const prompt = getIntroPromptState(state.intro, primary);
  if (!prompt) return;

  dom.introCoachEl.classList.toggle('all-done', prompt.allDone);
  setText('intro_badge', dom.introCoachBadgeEl, prompt.badge);
  setText('intro_title', dom.introCoachTitleEl, prompt.title);
  setText('intro_hint', dom.introCoachHintEl, prompt.hint);
  setScaleX('intro_fill', dom.introCoachFillEl, prompt.progress);

  dom.introPipNodes.forEach((pip, i) => {
    const step = INTRO_STEPS[i];
    if (!step) return;
    const isDone = Boolean(state.intro.completedSteps[i]);
    const isCurrent = state.intro.stepIdx === i;
    const cls = isDone ? 'intro-pip done' : (isCurrent ? 'intro-pip active' : 'intro-pip');
    setClass(`intro_pip_cls_${i}`, pip, cls);
    setText(`intro_pip_txt_${i}`, pip, isDone ? `✓ ${step.shortLabel}` : `${step.num} ${step.shortLabel}`);
  });
}

let _ghostHudT = 0;
function updateGhostGapHUD(dt) {
  if (!isTimeTrial() || !state.currentCourse || !hasTTGhost()) return;
  _ghostHudT -= dt;
  if (_ghostHudT > 0) return;
  _ghostHudT = 0.2;
  const pb = state.progress.bestTimes?.[state.currentCourse.id];
  const gap = getTTGhostGap();
  const gapStr = gap === null ? '' : ` • GHOST ${gap > 0 ? '+' : '−'}${Math.abs(gap).toFixed(2)}s`;
  dom.hudGpEl.hidden = false;
  dom.hudGpEl.textContent = `${pb ? `⏱ PB ${formatTime(pb.total)}` : '⏱ TIME TRIAL'}${gapStr}`;
  dom.hudGpEl.classList.toggle('ghost-ahead', gap !== null && gap < 0);
}

export function updateHUD(dt, getSortedRacersFn) {
  updateGhostGapHUD(dt);
  const primary = getLocalPrimaryRacer();
  if (!primary) return;

  updateIntroCoachHUD(primary);

  const sorted = getSortedRacersFn();
  const primaryRank = sorted.indexOf(primary) + 1;
  const split = isLocal2P();

  setText('lap', dom.hudLapEl, `LAP ${Math.min(primary.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`);
  setText('timer', dom.hudTimerEl, formatTime(state.raceElapsed));

  if (split) {
    setText('p1_tag', dom.p1SplitTagEl, `P1 • LAP ${Math.min(state.racers[0].lap, TOTAL_LAPS)}/${TOTAL_LAPS}`);
  }

  updatePlayerTelemetryHUD('p1', primary, primaryRank, {
    placeEl: dom.hudPlaceEl,
    speedEl: dom.hudSpeedEl,
    driftPillEl: dom.driftTierPillEl,
    driftLabelEl: dom.driftTierLabelEl,
    driftFillEl: dom.driftMeterFillEl,
    nitroSegmentsEl: dom.nitroSegmentsEl,
    nitroSegNodes: dom.nitroSegNodes,
    nitroStatusEl: dom.nitroStatusEl,
    superBtnEl: dom.superAbilityBtnEl,
    superIconEl: dom.superAbilityIconEl,
    superNameEl: dom.superAbilityNameEl,
    superFillEl: dom.superAbilityFillEl,
    superKickerEl: dom.superAbilityKickerEl,
  }, 'Q');

  if (split && state.racers[1]) {
    const p2 = state.racers[1];
    const p2Rank = sorted.indexOf(p2) + 1;
    setText('p2_tag', dom.p2SplitTagEl, `P2 • LAP ${Math.min(p2.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`);
    updatePlayerTelemetryHUD('p2', p2, p2Rank, {
      placeEl: dom.p2HudPlaceEl,
      speedEl: dom.p2HudSpeedEl,
      driftPillEl: dom.p2DriftTierPillEl,
      driftLabelEl: dom.p2DriftTierLabelEl,
      driftFillEl: dom.p2DriftMeterFillEl,
      nitroSegmentsEl: dom.p2NitroSegmentsEl,
      nitroSegNodes: dom.p2NitroSegNodes,
      nitroStatusEl: dom.p2NitroStatusEl,
      superBtnEl: dom.p2SuperAbilityBtnEl,
      superIconEl: dom.p2SuperAbilityIconEl,
      superNameEl: dom.p2SuperAbilityNameEl,
      superFillEl: dom.p2SuperAbilityFillEl,
      superKickerEl: dom.p2SuperAbilityKickerEl,
    }, ';');
  }

  // Announce position changes to screen readers
  if (state.gameState === 'racing' && primaryRank !== state.lastAnnouncedPlace) {
    state.lastAnnouncedPlace = primaryRank;
    announceSR(`${ordinal(primaryRank)} place`);
  }

  // Caption & callout timers
  if (state.captionResetTimer > 0) {
    state.captionResetTimer -= dt;
    if (state.captionResetTimer <= 0 && state.gameState === 'racing') {
      dom.captionKickerEl.textContent = state.currentCourse.issueLabel;
      dom.captionTextEl.textContent = state.currentCourse.name;
    }
  }
  if (state.calloutHideTimer > 0) {
    state.calloutHideTimer -= dt;
    if (state.calloutHideTimer <= 0) {
      dom.centerCalloutEl.classList.remove('visible');
    }
  }
  if (state.itemToastTimer > 0) {
    state.itemToastTimer -= dt;
    if (state.itemToastTimer <= 0) {
      dom.itemToastEl.classList.remove('visible');
    }
  }

  // Signature Track Mechanic HUD (fixed: reads `primary`, not hardcoded `player`, and skips when hidden in split/intro mode!)
  if (!split && !isIntroMode() && state.currentCourse && dom.trackMechPillEl) {
    const c = state.currentCourse;
    const physNow = getCoursePhysics(c, primary.u, primary);
    let label = '';
    let val = '';
    let hot = false;
    let warn = false;
    let barFrac = -1;

    if (c.id === 'metropolis') {
      label = '🏙 ROOFTOPS';
      const rh = getRooftopsHud(primary);
      val = rh ? rh.val : 'NIGHT STREETS';
      hot = Boolean(rh && rh.hot);
      warn = Boolean(rh && rh.warn);
    } else if (c.id === 'fortress') {
      label = '❄ ICE HALF-PIPE';
      const hp = getHalfPipeProfile(primary.u, primary.lat, c);
      val = hp.elev > 0.6 ? `WALL ${Math.round(hp.elev * 14)}%` : (primary.halfPipePumpTimer > 0 ? 'PUMP BOOST!' : 'RIDE WALLS');
      hot = primary.halfPipePumpTimer > 0 || hp.elev > 1.2;
      barFrac = Math.min(1, hp.elev / 4.2);
    } else if (c.id === 'phantom') {
      label = '◈ RIFT PHASE';
      val = primary.dir < 0 ? 'REVERSED!' : 'FORWARD';
      hot = primary.dir < 0;
    } else if (c.id === 'skyscraper') {
      label = '💨 CANYON WIND';
      let activeWind = 0;
      for (const wz of state.courseFeatures.windZones) {
        if (primary.u >= wz.start && primary.u <= wz.end) { activeWind = wz.currentForce || wz.dirSign || 0; break; }
      }
      val = Math.abs(activeWind) > 0.4 ? (activeWind > 0 ? 'CROSSWIND ►' : '◄ CROSSWIND') : 'CLEAR AIR';
      warn = Math.abs(activeWind) > 0.4;
    } else if (c.id === 'space') {
      label = '🌀 GRAVITY';
      const inverted = physNow.zoneTag === 'UPSIDE DOWN';
      val = inverted ? 'UPSIDE DOWN' : 'UPRIGHT';
      warn = inverted;
      hot = !inverted;
    } else if (c.id === 'maelstrom') {
      label = '🌀 VORTEX';
      const mh = getMaelstromHud(primary);
      val = mh ? mh.val : 'CALM WATERS';
      hot = Boolean(mh && mh.hot);
      warn = Boolean(mh && mh.warn);
    } else if (c.id === 'gotham') {
      label = '🦇 BAT-GRAPPLE';
      val = primary.grappleActive ? 'SWINGING!' : 'DRIFT CORNERS';
      hot = primary.grappleActive;
    } else if (c.id === 'atlantis') {
      label = '🌊 HYDRO-TUBE';
      let inRiptide = false;
      for (const rz of state.courseFeatures.riptideZones) {
        if (primary.u >= rz.start && primary.u <= rz.end) { inRiptide = true; break; }
      }
      val = inRiptide ? 'RIPTIDE!' : 'SLIPSTREAM';
      hot = inRiptide;
    } else if (c.id === 'themyscira') {
      label = '▲ SKY-ARENA';
      val = primary.activeJumpDeckIdx >= 0 ? 'UPPER DECK!' : 'HIT RAMPS';
      hot = primary.activeJumpDeckIdx >= 0;
    } else if (c.id === 'foundry') {
      label = '⚙ FOUNDRY';
      const fh = getFoundryHud(primary);
      val = fh ? fh.val : 'CROSSFIRE JUMPS';
      hot = Boolean(fh && fh.hot);
      warn = Boolean(fh && fh.warn);
    } else if (c.id === 'speedforce') {
      label = '⚡ FLOW CHAIN';
      const ch = primary.lightningChain || 0;
      val = ch > 0 ? `x${ch} SPEED!` : 'HIT GATES';
      hot = ch >= 2;
      barFrac = Math.min(1, ch / 5);
    } else if (c.id === 'oa') {
      label = '💚 HARD-LIGHT';
      val = primary.isDrifting ? 'CONSTRUCT CHARGE' : 'LOOP TRACK';
      hot = primary.isDrifting;
    } else if (c.id === 'storm') {
      label = '⛈ WEATHER';
      const sh = getStormHud(primary);
      if (sh) {
        val = sh.val;
        hot = sh.hot;
        warn = sh.warn;
      }
    } else if (c.id === 'monorail') {
      label = '🚝 MONORAIL';
      const mh = getMonorailHud(primary);
      if (mh) {
        val = mh.val;
        hot = mh.hot;
        warn = mh.warn;
      }
    } else if (c.id === 'carnival') {
      label = '🎡 ON THE BEAT';
      const ph = getCarnivalBeatPhase();
      const combo = primary.beatCombo || 0;
      const recent = state.raceElapsed - (primary.lastBeatHit ?? -99) < 2.5;
      val = combo > 1 && recent ? `COMBO x${combo}!` : (combo === 1 && recent ? 'ON BEAT!' : 'HIT PADS ON THE BEAT');
      hot = combo > 0 && recent;
      if (ph !== null) barFrac = 1 - ph;
    } else if (c.id === 'canyon') {
      label = '🌪 UPDRAFTS';
      const th = getThermalHud(primary);
      if (th) {
        val = th.val;
        hot = th.hot;
        barFrac = th.frac;
      }
    } else if (c.id === 'harbour') {
      label = '🕰 DRAWBRIDGE';
      const bh = getDrawbridgeHud();
      if (bh) {
        val = bh.val;
        hot = bh.hot;
        warn = bh.warn;
        barFrac = bh.frac;
      }
    } else if (c.id === 'blackhole') {
      label = '🕳 SINGULARITY';
      const dilated = physNow.zoneTag === 'TIME DILATION';
      val = dilated ? 'TIME DILATION' : 'GRAVITY WELL';
      warn = dilated;
    } else if (c.id === 'asteroids') {
      label = '☄ RING RUN';
      const rampAhead = (c.crossoverJumps || []).some((j) => {
        const ahead = (((j.takeoffU - primary.u) % 1) + 1) % 1;
        return ahead < 0.022;
      });
      if (primary.freeJumpIdx >= 0) {
        val = 'AIRBORNE • LAND STRAIGHT';
        hot = true;
      } else if (rampAhead) {
        val = 'JUMP AHEAD • LINE UP';
        hot = true;
      } else {
        val = primary.apexDriftBonusTimer > 0 ? 'SLALOM BOOST!' : 'DRIFT THE PLANETS';
        hot = primary.apexDriftBonusTimer > 0;
      }
    } else if (c.id === 'wormhole') {
      label = '🌀 CORKSCREW';
      val = '360° GRAVITY';
      hot = primary.isBoosting;
    } else if (c.id === 'dreadnought') {
      label = '🚨 DREADNOUGHT';
      const dh = getDreadnoughtHud(primary);
      val = dh ? dh.val : 'RED ALERT';
      hot = Boolean(dh && dh.hot);
      warn = Boolean(dh && dh.warn);
    }

    setText('tm_lbl', dom.trackMechLabelEl, label);
    setText('tm_val', dom.trackMechValEl, val);
    setClass(
      'tm_cls',
      dom.trackMechPillEl,
      warn ? 'track-mech-pill warn' : (hot ? 'track-mech-pill boost' : 'track-mech-pill')
    );
    if (barFrac >= 0) {
      if (dom.trackMechBarEl.hidden) dom.trackMechBarEl.hidden = false;
      setScaleX('tm_bar', dom.trackMechFillEl, barFrac);
    } else if (!dom.trackMechBarEl.hidden) {
      dom.trackMechBarEl.hidden = true;
    }
  }

  drawMinimap();
}
