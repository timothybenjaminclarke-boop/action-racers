import { describe, it, expect } from 'vitest';
import {
  loadProgress,
  saveProgress,
  completeIntroTrack,
  isCarUnlocked,
  recordCarWin,
  recordTimeTrial,
  isGpUnlocked,
  getCarUnlockReason,
  getSuperCarForCup,
} from '../src/utils/progression.js';
import { COURSES, GRAND_PRIXS } from '../src/data/courses.js';
import { CAR_SCHEMES } from '../src/data/vehicles.js';

function makeMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  };
}

describe('Progression Persistence, Intro Unlock Gate, League Unlocks & Privacy-Mode Safety', () => {
  it('safely handles corrupt JSON, strict privacy SecurityError, and unknown IDs', () => {
    const badStorage = makeMemoryStorage({ actionRacersProgress_v2: '{not-valid-json' });
    const def = loadProgress(COURSES, GRAND_PRIXS, CAR_SCHEMES, badStorage);
    expect(def).toEqual({
      introCompleted: false,
      unlockedGpMax: 0,
      unlockedCarTierMax: 0,
      wonGps: [],
      wonCars: {},
      bestTimes: {},
    });

    // Simulate Safari "Block All Cookies" throwing SecurityError
    const throwingStorage = {
      getItem() { throw new Error('SecurityError'); },
      setItem() { throw new Error('SecurityError'); },
    };
    expect(loadProgress(COURSES, GRAND_PRIXS, CAR_SCHEMES, throwingStorage)).toEqual(def);
    expect(saveProgress(def, { storage: throwingStorage })).toBe(false);

    const firstCarId = CAR_SCHEMES[0].id;
    const dirtyStorage = makeMemoryStorage({
      actionRacersProgress_v2: JSON.stringify({
        unlockedGpMax: 99,
        unlockedCarTierMax: -5,
        wonGps: ['justice', 'justice', 'bogus_cup'],
        wonCars: { [firstCarId]: true, bogus_car: true },
      }),
    });
    const clean = loadProgress(COURSES, GRAND_PRIXS, CAR_SCHEMES, dirtyStorage);
    expect(clean.introCompleted).toBe(true);
    expect(clean.unlockedGpMax).toBe(GRAND_PRIXS.length - 1);
    expect(clean.unlockedCarTierMax).toBe(0);
    expect(clean.wonGps).toEqual(['justice']);
    expect(clean.wonCars).toEqual({ [firstCarId]: true });
  });

  it('gates the first league behind the intro, then unlocks leagues by cups and super cars by their own cup', () => {
    const storage = makeMemoryStorage();
    const prog = loadProgress(COURSES, GRAND_PRIXS, CAR_SCHEMES, storage);
    const league = (t) => CAR_SCHEMES.filter((c) => c.tier === t);
    const basics0 = league(0).filter((c) => !c.unlockGpId);
    const super0 = league(0).find((c) => c.unlockGpId);
    const basics1 = league(1).filter((c) => !c.unlockGpId);
    const finalCar = CAR_SCHEMES.find((c) => c.tier === 4);

    // Fresh player: everything locked until the intro is done; admin bypasses
    expect(prog.introCompleted).toBe(false);
    expect(isGpUnlocked(prog, 0, false)).toBe(false);
    expect(isCarUnlocked(prog, CAR_SCHEMES, basics0[0], false)).toBe(false);
    expect(isGpUnlocked(prog, 0, true)).toBe(true);
    expect(isCarUnlocked(prog, CAR_SCHEMES, basics0[0], true)).toBe(true);

    // Admin-tainted session cannot complete intro
    expect(completeIntroTrack(prog, { sessionTaintedByAdmin: true })).toBe(false);
    expect(prog.introCompleted).toBe(false);

    // Intro done: League 1's three basic cars open; its Super car and League 2 stay locked
    expect(completeIntroTrack(prog)).toBe(true);
    expect(isGpUnlocked(prog, 0, false)).toBe(true);
    expect(isGpUnlocked(prog, 1, false)).toBe(false);
    expect(basics0).toHaveLength(3);
    for (const c of basics0) expect(isCarUnlocked(prog, CAR_SCHEMES, c, false)).toBe(true);
    expect(isCarUnlocked(prog, CAR_SCHEMES, super0, false)).toBe(false);
    expect(getCarUnlockReason(prog, CAR_SCHEMES, super0)).toContain('Justice Cup');
    for (const c of basics1) expect(isCarUnlocked(prog, CAR_SCHEMES, c, false)).toBe(false);

    // Race wins no longer unlock cars (only the ultimate car counts them)
    expect(recordCarWin(prog, CAR_SCHEMES, basics0[0].id, { sessionTaintedByAdmin: true })).toBeNull();
    expect(saveProgress(prog, { sessionTaintedByAdmin: true, storage })).toBe(false);
    expect(recordCarWin(prog, CAR_SCHEMES, basics0[0].id)).toBeNull();
    expect(prog.wonCars[basics0[0].id]).toBe(true);

    // Winning the Justice Cup: League 1 Super + League 2 basics
    prog.wonGps.push('justice');
    prog.unlockedGpMax = 1;
    prog.unlockedCarTierMax = 1;
    expect(isCarUnlocked(prog, CAR_SCHEMES, super0, false)).toBe(true);
    for (const c of basics1) expect(isCarUnlocked(prog, CAR_SCHEMES, c, false)).toBe(true);
    expect(isCarUnlocked(prog, CAR_SCHEMES, league(1).find((c) => c.unlockGpId), false)).toBe(false);
    expect(getSuperCarForCup(CAR_SCHEMES, 'justice')).toBe(super0);

    // Ultimate car: all 4 cups AND a win with every other car
    prog.wonGps = ['justice', 'titan', 'cosmic', 'infinity'];
    prog.unlockedCarTierMax = 4;
    expect(isCarUnlocked(prog, CAR_SCHEMES, finalCar, false)).toBe(false);
    expect(getCarUnlockReason(prog, CAR_SCHEMES, finalCar)).toContain('every other car');
    const others = CAR_SCHEMES.filter((c) => c.id !== finalCar.id);
    others.slice(0, -1).forEach((c) => { prog.wonCars[c.id] = true; });
    expect(isCarUnlocked(prog, CAR_SCHEMES, finalCar, false)).toBe(false);
    const msg = recordCarWin(prog, CAR_SCHEMES, others[others.length - 1].id);
    expect(msg).toContain(finalCar.name.toUpperCase());
    expect(isCarUnlocked(prog, CAR_SCHEMES, finalCar, false)).toBe(true);

    // Saving and reloading keeps it
    expect(saveProgress(prog, { storage })).toBe(true);
    const reloaded = loadProgress(COURSES, GRAND_PRIXS, CAR_SCHEMES, storage);
    expect(reloaded.introCompleted).toBe(true);
    expect(isCarUnlocked(reloaded, CAR_SCHEMES, finalCar, false)).toBe(true);
  });

  it('migrates legacy v2 saves (unlockedGp, unlockedCarTier, array wonCars) without losing unlocks', () => {
    const legacyStorage = makeMemoryStorage({
      actionRacersProgress_v2: JSON.stringify({
        unlockedGp: 2,
        unlockedCarTier: 2,
        wonGps: ['justice', 'titan'],
        wonCars: ['comet', 'gotham', 'streak', 'bogus_car'],
      }),
    });
    const migrated = loadProgress(COURSES, GRAND_PRIXS, CAR_SCHEMES, legacyStorage);
    expect(migrated.introCompleted).toBe(true);
    expect(migrated.unlockedGpMax).toBe(2);
    expect(migrated.unlockedCarTierMax).toBe(2);
    expect(migrated.wonGps).toEqual(['justice', 'titan']);
    expect(migrated.wonCars).toEqual({ comet: true, gotham: true, streak: true });
    expect(isCarUnlocked(migrated, CAR_SCHEMES, CAR_SCHEMES[1], false)).toBe(true);
    expect(isCarUnlocked(migrated, CAR_SCHEMES, CAR_SCHEMES[2], false)).toBe(true);
    expect(isCarUnlocked(migrated, CAR_SCHEMES, CAR_SCHEMES[3], false)).toBe(true);
  });

  it('records, validates, and protects Time Trial personal bests per unlocked map', () => {
    const storage = makeMemoryStorage();
    const prog = loadProgress(COURSES, GRAND_PRIXS, CAR_SCHEMES, storage);
    const courseId = COURSES[0].id;
    const carId = CAR_SCHEMES[0].id;

    // Admin-tainted run should never overwrite real records
    const adminRes = recordTimeTrial(prog, COURSES, CAR_SCHEMES, courseId, 60.5, 19.8, carId, { adminMode: true });
    expect(adminRes.saved).toBe(false);
    expect(prog.bestTimes[courseId]).toBeUndefined();

    // First clean Time Trial sets total + best lap
    const first = recordTimeTrial(prog, COURSES, CAR_SCHEMES, courseId, 75.25, 24.4, carId);
    expect(first.saved).toBe(true);
    expect(first.isNewTotal).toBe(true);
    expect(first.isNewLap).toBe(true);
    expect(prog.bestTimes[courseId]).toEqual({ total: 75.25, bestLap: 24.4, carId });

    // Slower total with faster lap updates ONLY bestLap
    const second = recordTimeTrial(prog, COURSES, CAR_SCHEMES, courseId, 77.0, 23.9, carId);
    expect(second.saved).toBe(true);
    expect(second.isNewTotal).toBe(false);
    expect(second.isNewLap).toBe(true);
    expect(prog.bestTimes[courseId].total).toBe(75.25);
    expect(prog.bestTimes[courseId].bestLap).toBe(23.9);

    // Persists and reloads cleanly while rejecting bogus courses / NaN times
    expect(saveProgress(prog, { storage })).toBe(true);
    const reloaded = loadProgress(COURSES, GRAND_PRIXS, CAR_SCHEMES, storage);
    expect(reloaded.bestTimes[courseId]).toEqual({ total: 75.25, bestLap: 23.9, carId });
  });
});
