import { describe, it, expect } from 'vitest';
import {
  createRecording,
  addSample,
  sampleCount,
  poseAt,
  gapSeconds,
  toStored,
  fromStored,
  ghostStorageKey,
} from '../src/utils/ghostMath.js';

const q = { x: 0, y: 0, z: 0, w: 1 };
function straightRun(seconds, speed = 50, lapLen = 2500) {
  const rec = createRecording('maelstrom', 'comet');
  for (let t = 0; t <= seconds + 1e-9; t += 1 / 60) {
    addSample(rec, t, { x: speed * t, y: 0, z: 0 }, q, (speed * t) / lapLen);
  }
  return rec;
}

describe('time-trial ghost recording', () => {
  it('samples at ~10 Hz no matter the frame rate', () => {
    const rec = straightRun(10);
    expect(sampleCount(rec)).toBeGreaterThanOrEqual(100);
    expect(sampleCount(rec)).toBeLessThanOrEqual(102);
  });

  it('replays the path smoothly between samples', () => {
    const rec = straightRun(10);
    const p = poseAt(rec, 3.05);
    expect(p.x).toBeCloseTo(152.5, 0);
    expect(p.qw).toBeCloseTo(1);
    expect(p.done).toBe(false);
    expect(poseAt(rec, 99).done).toBe(true);
  });

  it('reports the gap: behind is positive, ahead is negative', () => {
    const rec = straightRun(20, 50);
    // You have covered what the ghost covered at t=10, but it is now t=11: 1 s behind
    expect(gapSeconds(rec, 11, (50 * 10) / 2500)).toBeCloseTo(1, 1);
    // You are where the ghost will be at t=12, and it is t=11: 1 s ahead
    expect(gapSeconds(rec, 11, (50 * 12) / 2500)).toBeCloseTo(-1, 1);
  });

  it('round-trips through storage and rejects other courses or corrupt data', () => {
    const rec = straightRun(5);
    const json = toStored(rec, 5);
    const back = fromStored(json, 'maelstrom');
    expect(back).not.toBeNull();
    expect(back.total).toBe(5);
    expect(sampleCount(back)).toBe(sampleCount(rec));
    expect(fromStored(json, 'foundry')).toBeNull();
    expect(fromStored('{not json', 'maelstrom')).toBeNull();
    expect(fromStored(JSON.stringify({ ...JSON.parse(json), p: [1, 2] }), 'maelstrom')).toBeNull();
    expect(ghostStorageKey('maelstrom')).toContain('maelstrom');
  });

  it('a 3-lap race stays small enough for browser storage', () => {
    const rec = straightRun(150);
    expect(toStored(rec, 150).length).toBeLessThan(120000);
  });
});
