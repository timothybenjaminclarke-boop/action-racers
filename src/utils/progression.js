import { STORAGE_KEY, SEEN_INSTRUCTIONS_KEY } from '../config/constants.js';

export function hasSeenInstructions(storage) {
  try {
    const store = storage ?? globalThis.localStorage;
    return store.getItem(SEEN_INSTRUCTIONS_KEY) === '1';
  } catch {
    return false;
  }
}

export function markInstructionsSeen(storage) {
  try {
    const store = storage ?? globalThis.localStorage;
    store.setItem(SEEN_INSTRUCTIONS_KEY, '1');
  } catch {
    // Storage unavailable (e.g. strict private browsing)
  }
}

export function loadProgress(courses, grandPrixs, carSchemes, storage) {
  const validGpIds = new Set(grandPrixs.map((g) => g.id));
  const validCarIds = new Set(carSchemes.map((c) => c.id));
  const validCourseIds = new Set(courses.map((c) => c.id));
  const defaults = {
    introCompleted: false,
    unlockedGpMax: 0,
    unlockedCarTierMax: 0,
    wonGps: [],
    wonCars: {},
    bestTimes: {},
  };
  try {
    const store = storage ?? globalThis.localStorage;
    const raw = store.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return defaults;

    const wonGps = Array.isArray(parsed.wonGps)
      ? [...new Set(parsed.wonGps.filter((id) => typeof id === 'string' && validGpIds.has(id)))]
      : [];

    const wonCars = {};
    if (Array.isArray(parsed.wonCars)) {
      // Backwards compatibility with legacy v2 saves that stored wonCars as an array of car IDs
      for (const carId of parsed.wonCars) {
        if (typeof carId === 'string' && validCarIds.has(carId)) wonCars[carId] = true;
      }
    } else if (parsed.wonCars && typeof parsed.wonCars === 'object') {
      for (const [carId, flag] of Object.entries(parsed.wonCars)) {
        if (validCarIds.has(carId) && flag) wonCars[carId] = true;
      }
    }

    const bestTimes = {};
    if (parsed.bestTimes && typeof parsed.bestTimes === 'object' && !Array.isArray(parsed.bestTimes)) {
      for (const [courseId, entry] of Object.entries(parsed.bestTimes)) {
        if (!validCourseIds.has(courseId) || !entry || typeof entry !== 'object') continue;
        const total = Number(entry.total);
        const bestLap = Number(entry.bestLap);
        if (!Number.isFinite(total) || total <= 1 || total > 36000) continue;
        const safeLap = (Number.isFinite(bestLap) && bestLap > 0.5 && bestLap <= total) ? bestLap : total;
        const carId = (typeof entry.carId === 'string' && validCarIds.has(entry.carId)) ? entry.carId : carSchemes[0].id;
        bestTimes[courseId] = {
          total: +total.toFixed(3),
          bestLap: +safeLap.toFixed(3),
          carId,
        };
      }
    }

    const maxGpIndex = Math.max(0, grandPrixs.length - 1);
    const rawGp = parsed.unlockedGpMax !== undefined ? parsed.unlockedGpMax : parsed.unlockedGp;
    const rawTier = parsed.unlockedCarTierMax !== undefined ? parsed.unlockedCarTierMax : parsed.unlockedCarTier;
    let unlockedGpMax = Math.max(0, Math.min(maxGpIndex, Number(rawGp) || 0));
    let unlockedCarTierMax = Math.max(0, Math.min(4, Number(rawTier) || 0));
    if (wonGps.includes('cosmic')) {
      unlockedGpMax = Math.max(unlockedGpMax, Math.min(3, maxGpIndex));
      unlockedCarTierMax = Math.max(unlockedCarTierMax, 3);
    }
    if (grandPrixs.length > 0 && grandPrixs.every((g) => wonGps.includes(g.id))) {
      unlockedCarTierMax = 4;
    }

    const hasLegacyProgress =
      wonGps.length > 0 ||
      Object.keys(wonCars).length > 0 ||
      Object.keys(bestTimes).length > 0 ||
      unlockedGpMax > 0 ||
      unlockedCarTierMax > 0;
    const introCompleted = typeof parsed.introCompleted === 'boolean'
      ? parsed.introCompleted
      : hasLegacyProgress;

    return {
      introCompleted,
      unlockedGpMax,
      unlockedCarTierMax,
      wonGps,
      wonCars,
      bestTimes,
    };
  } catch {
    return defaults;
  }
}

export function completeIntroTrack(progress, { adminMode = false, sessionTaintedByAdmin = false } = {}) {
  if (adminMode || sessionTaintedByAdmin) return false;
  if (progress.introCompleted) return false;
  progress.introCompleted = true;
  progress.unlockedGpMax = Math.max(0, Number(progress.unlockedGpMax) || 0);
  progress.unlockedCarTierMax = Math.max(0, Number(progress.unlockedCarTierMax) || 0);
  return true;
}

export function saveProgress(progress, { adminMode = false, sessionTaintedByAdmin = false, storage } = {}) {
  if (adminMode || sessionTaintedByAdmin) return false;
  try {
    const store = storage ?? globalThis.localStorage;
    store.setItem(STORAGE_KEY, JSON.stringify(progress));
    return true;
  } catch {
    return false;
  }
}

export function getTierCars(carSchemes, tier) {
  return carSchemes.filter((s) => s.tier === tier);
}

export function countWonCarsInTier(progress, carSchemes, tier) {
  return getTierCars(carSchemes, tier).filter((s) => Boolean(progress.wonCars[s.id])).length;
}

export function isGpUnlocked(progress, gpIdx, adminMode = false) {
  if (adminMode) return true;
  if (!progress.introCompleted) return false;
  return gpIdx <= progress.unlockedGpMax;
}

const titleCase = (str) => String(str).toLowerCase().replace(/\b\w/g, (ch) => ch.toUpperCase());

/** Plain-language hint shown when hovering a locked cup. */
export function getGpUnlockReason(progress, grandPrixs, gpIdx) {
  if (!progress.introCompleted) return 'Finish the intro track to unlock';
  const prev = grandPrixs[gpIdx - 1];
  return prev ? `Win the ${titleCase(prev.name)} to unlock` : 'Locked';
}

/** Plain-language hint shown when hovering a locked track (tracks unlock with their cup). */
export function getCourseUnlockReason(progress, grandPrixs, courseIdx) {
  const g = grandPrixs.findIndex((gp) => gp.courseIndices.includes(courseIdx));
  if (g < 0) return 'Locked';
  if (!progress.introCompleted) return 'Finish the intro track to unlock';
  const prev = grandPrixs[g - 1];
  return prev ? `Win the ${titleCase(prev.name)} to unlock` : 'Locked';
}

export function isCarTierUnlocked(progress, tier, adminMode = false) {
  if (adminMode) return true;
  if (!progress.introCompleted) return false;
  return tier <= progress.unlockedCarTierMax;
}

const CUP_NAMES = { justice: 'Justice Cup', titan: 'Titan Cup', cosmic: 'Cosmic Cup', infinity: 'Infinity Cup' };
const TIER_GATE_CUP = ['', 'justice', 'titan', 'cosmic']; // the cup that opens each league
const cupName = (id) => CUP_NAMES[id] || 'the previous cup';

function allOtherCarsWon(progress, carSchemes, scheme) {
  return carSchemes.every((s) => s.id === scheme.id || Boolean(progress.wonCars[s.id]));
}

/**
 * Leagues: winning the previous cup opens a league's All-Rounder, Bruiser and Drifter; winning that
 * league's own cup unlocks its Super-Powered car. The final super car needs all 4 cups plus a race
 * win with every other car.
 */
export function isCarUnlocked(progress, carSchemes, scheme, adminMode = false) {
  if (adminMode) return true;
  if (!progress.introCompleted) return false;
  if (scheme.tier === 4) return progress.wonGps.length >= 4 && allOtherCarsWon(progress, carSchemes, scheme);
  if (!isCarTierUnlocked(progress, scheme.tier, false)) return false;
  if (scheme.unlockGpId) return progress.wonGps.includes(scheme.unlockGpId);
  return true;
}

export function getCarUnlockReason(progress, carSchemes, scheme) {
  if (!progress.introCompleted) return 'Finish the intro track to unlock';
  if (scheme.tier === 4) {
    const others = carSchemes.filter((s) => s.id !== scheme.id);
    const won = others.filter((s) => progress.wonCars[s.id]).length;
    return `Win all 4 cups (${progress.wonGps.length}/4) and a race with every other car (${won}/${others.length})`;
  }
  if (!isCarTierUnlocked(progress, scheme.tier, false)) {
    return `Win the ${cupName(TIER_GATE_CUP[scheme.tier])} to open League ${scheme.tier + 1}`;
  }
  if (scheme.unlockGpId && !progress.wonGps.includes(scheme.unlockGpId)) {
    return `Win the ${cupName(scheme.unlockGpId)} to unlock this Super car`;
  }
  return '';
}

export function recordCarWin(progress, carSchemes, carId, { adminMode = false, sessionTaintedByAdmin = false } = {}) {
  if (adminMode || sessionTaintedByAdmin) return null;
  if (progress.wonCars[carId]) return null;
  const scheme = carSchemes.find((s) => s.id === carId);
  if (!scheme) return null;
  const finalCar = carSchemes.find((s) => s.tier === 4);
  const finalWasLocked = finalCar ? !isCarUnlocked(progress, carSchemes, finalCar, false) : false;
  progress.wonCars[carId] = true;
  if (finalCar && finalWasLocked && isCarUnlocked(progress, carSchemes, finalCar, false)) {
    return `ULTIMATE CAR UNLOCKED: ${finalCar.name.toUpperCase()}!`;
  }
  return null;
}

/** Super car that winning this cup unlocks (or null). */
export function getSuperCarForCup(carSchemes, gpId) {
  return carSchemes.find((s) => s.unlockGpId === gpId) || null;
}

export function recordTimeTrial(
  progress,
  courses,
  carSchemes,
  courseId,
  totalTime,
  bestLap,
  carId,
  { adminMode = false, sessionTaintedByAdmin = false } = {}
) {
  if (!progress.bestTimes || typeof progress.bestTimes !== 'object') progress.bestTimes = {};
  const validCourse = courses.some((c) => c.id === courseId);
  const safeTotal = Number.isFinite(totalTime) && totalTime > 1 && totalTime <= 36000 ? +totalTime.toFixed(3) : null;
  if (!validCourse || safeTotal === null) {
    return { isNewTotal: false, isNewLap: false, prevTotal: null, prevBestLap: null, deltaTotal: null, saved: false };
  }
  const safeLap = (Number.isFinite(bestLap) && bestLap > 0.5 && bestLap <= safeTotal) ? +bestLap.toFixed(3) : safeTotal;
  const safeCar = carSchemes.some((c) => c.id === carId) ? carId : carSchemes[0].id;

  const prev = progress.bestTimes[courseId] || null;
  const prevTotal = prev ? prev.total : null;
  const prevBestLap = prev ? prev.bestLap : null;
  const deltaTotal = prevTotal !== null ? +(safeTotal - prevTotal).toFixed(3) : null;
  const isNewTotal = prevTotal === null || safeTotal < prevTotal;
  const isNewLap = prevBestLap === null || safeLap < prevBestLap;

  if (adminMode || sessionTaintedByAdmin) {
    return { isNewTotal: false, isNewLap: false, prevTotal, prevBestLap, deltaTotal, saved: false };
  }
  if (isNewTotal || isNewLap) {
    progress.bestTimes[courseId] = {
      total: isNewTotal ? safeTotal : prevTotal,
      bestLap: isNewLap ? safeLap : prevBestLap,
      carId: isNewTotal ? safeCar : (prev?.carId || safeCar),
    };
    return { isNewTotal, isNewLap, prevTotal, prevBestLap, deltaTotal, saved: true };
  }
  return { isNewTotal: false, isNewLap: false, prevTotal, prevBestLap, deltaTotal, saved: false };
}

export function isCourseUnlocked(progress, grandPrixs, courseIdx, adminMode = false) {
  if (adminMode) return true;
  for (let g = 0; g < grandPrixs.length; g++) {
    if (grandPrixs[g].courseIndices.includes(courseIdx)) {
      return isGpUnlocked(progress, g, false);
    }
  }
  return true;
}

export function getNextUnlockedCourseIdx(progress, courses, grandPrixs, fromIdx, adminMode = false) {
  for (let step = 1; step <= courses.length; step++) {
    const idx = (fromIdx + step) % courses.length;
    if (isCourseUnlocked(progress, grandPrixs, idx, adminMode)) return idx;
  }
  return 0;
}
