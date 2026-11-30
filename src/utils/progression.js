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
  const defaults = {
    unlockedGpMax: 0,
    unlockedCarTierMax: 0,
    wonGps: [],
    wonCars: {},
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
    if (parsed.wonCars && typeof parsed.wonCars === 'object' && !Array.isArray(parsed.wonCars)) {
      for (const [carId, flag] of Object.entries(parsed.wonCars)) {
        if (validCarIds.has(carId) && flag) wonCars[carId] = true;
      }
    }

    const maxGpIndex = Math.max(0, grandPrixs.length - 1);
    return {
      unlockedGpMax: Math.max(0, Math.min(maxGpIndex, Number(parsed.unlockedGpMax) || 0)),
      unlockedCarTierMax: Math.max(0, Math.min(4, Number(parsed.unlockedCarTierMax) || 0)),
      wonGps,
      wonCars,
    };
  } catch {
    return defaults;
  }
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
  return gpIdx <= progress.unlockedGpMax;
}

export function isCarTierUnlocked(progress, tier, adminMode = false) {
  if (adminMode) return true;
  return tier <= progress.unlockedCarTierMax;
}

function getSchemeSlot(scheme) {
  return scheme.tierSlot !== undefined ? scheme.tierSlot : (scheme.tierPos || 0);
}

export function isCarUnlocked(progress, carSchemes, scheme, adminMode = false) {
  if (adminMode) return true;
  if (scheme.tier === 4) return progress.wonGps.length >= 4;
  if (!isCarTierUnlocked(progress, scheme.tier, false)) return false;
  const slot = getSchemeSlot(scheme);
  if (slot === 0) return true;
  const tierCars = getTierCars(carSchemes, scheme.tier);
  const prevCar = tierCars.find((s) => getSchemeSlot(s) === slot - 1);
  return prevCar ? Boolean(progress.wonCars[prevCar.id]) : true;
}

export function getCarUnlockReason(progress, carSchemes, scheme) {
  if (scheme.tier === 4) {
    return `WIN ALL 4 CUPS (${progress.wonGps.length}/4)`;
  }
  if (!isCarTierUnlocked(progress, scheme.tier, false)) {
    const cupReq =
      scheme.tier === 1 ? 'JUSTICE CUP'
        : scheme.tier === 2 ? 'TITAN CUP'
          : 'COSMIC CUP';
    return `WIN ${cupReq} TO UNLOCK`;
  }
  const slot = getSchemeSlot(scheme);
  if (slot > 0) {
    const tierCars = getTierCars(carSchemes, scheme.tier);
    const prevCar = tierCars.find((s) => getSchemeSlot(s) === slot - 1);
    return prevCar ? `WIN A RACE WITH ${prevCar.name.toUpperCase()}` : 'LOCKED';
  }
  return '';
}

export function recordCarWin(progress, carSchemes, carId, { adminMode = false, sessionTaintedByAdmin = false } = {}) {
  if (adminMode || sessionTaintedByAdmin) return null;
  if (progress.wonCars[carId]) return null;
  const scheme = carSchemes.find((s) => s.id === carId);
  if (!scheme) return null;
  progress.wonCars[carId] = true;
  const slot = getSchemeSlot(scheme);
  const tierCars = getTierCars(carSchemes, scheme.tier);
  const nextCar = tierCars.find((s) => getSchemeSlot(s) === slot + 1);
  if (nextCar && isCarUnlocked(progress, carSchemes, nextCar, false)) {
    return `NEW VEHICLE UNLOCKED: ${nextCar.name.toUpperCase()}!`;
  }
  return null;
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
