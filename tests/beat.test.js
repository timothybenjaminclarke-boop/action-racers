import { describe, it, expect } from 'vitest';
import { beatSeconds, beatPhase, beatOffset, isOnBeat, nextCombo, beatBonus } from '../src/utils/beatMath.js';
import { COURSES, GRAND_PRIXS } from '../src/data/courses.js';

const carnival = COURSES.find((c) => c.id === 'carnival');
const beat = carnival.beat;
const B = beatSeconds(beat.bpm);

describe('Midnight Carnival beat sync', () => {
  it('replaces Atlantis in the same slot and cup', () => {
    expect(COURSES.find((c) => c.id === 'atlantis')).toBeUndefined();
    expect(COURSES.indexOf(carnival)).toBe(6);
    expect(GRAND_PRIXS[0].courseIndices).toContain(6);
  });

  it('measures phase and signed offset from the nearest beat', () => {
    expect(beatPhase(0, beat.bpm)).toBeCloseTo(0);
    expect(beatPhase(B * 3.25, beat.bpm)).toBeCloseTo(0.25);
    expect(beatOffset(B * 5 + 0.05, beat.bpm)).toBeCloseTo(0.05);
    expect(beatOffset(B * 5 - 0.05, beat.bpm)).toBeCloseTo(-0.05);
  });

  it('accepts hits inside the window, early or late, and rejects the off-beat', () => {
    expect(isOnBeat(B * 7 + beat.windowSec * 0.9, beat)).toBe(true);
    expect(isOnBeat(B * 7 - beat.windowSec * 0.9, beat)).toBe(true);
    expect(isOnBeat(B * 7.5, beat)).toBe(false);
    // The window is a skill check, not a coin flip: well under half of each beat
    expect((beat.windowSec * 2) / B).toBeLessThan(0.5);
  });

  it('chains on-beat hits into a combo and resets on a miss or a long gap', () => {
    let combo = nextCombo(0, -10, B * 2, beat);
    expect(combo).toBe(1);
    combo = nextCombo(combo, B * 2, B * 3, beat);
    expect(combo).toBe(2);
    // On-beat again, but after more than the combo gap: a fresh chain of 1
    const lateOnBeat = B * 3 + B * Math.ceil(beat.comboGapSec / B + 1);
    expect(nextCombo(combo, B * 3, lateOnBeat, beat)).toBe(1);
    expect(nextCombo(combo, B * 3, B * 4.5, beat)).toBe(0);
  });

  it('gives bigger bonuses for longer combos, capped, and nothing off-beat', () => {
    expect(beatBonus(0).nitro).toBe(0);
    expect(beatBonus(2).nitro).toBeGreaterThan(beatBonus(1).nitro);
    expect(beatBonus(9)).toEqual(beatBonus(4));
  });

  it('spaces the midway chains about one beat apart at boosted speed', () => {
    const pads = carnival.boostPads.slice(0, 3).map((p) => p.u);
    // ~2.49 km track, boosted speed ~76 m/s: one beat of travel in track fraction
    const oneBeatU = (76 * B) / 2490;
    for (let k = 1; k < pads.length; k++) {
      expect(Math.abs(pads[k] - pads[k - 1] - oneBeatU)).toBeLessThan(0.002);
    }
  });
});
