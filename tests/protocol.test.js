import { describe, it, expect } from 'vitest';
import {
  generateRoomCode,
  sanitizeRoomCode,
  packRacerState,
  validateRemoteSnapshot,
  isSenderAuthorizedForRacer,
  validateOnlineEnvelope,
  validateIntInRange,
} from '../src/utils/protocol.js';
import { PROTOCOL_VERSION } from '../src/config/constants.js';

describe('WebRTC / PeerJS Protocol Security & Serialization', () => {
  const sampleRacer = {
    u: 0.4215,
    lat: -3.25,
    speed: 78.4,
    relYaw: 0.12,
    driftSlip: -0.25,
    steerAngle: 0.4,
    deckElev: 4.5,
    lap: 2,
    totalProgress: 1.4215,
    dir: 1,
    recoveryState: 'none',
    onShortcut: false,
    activeShortcutIdx: 0,
    scU: 0,
    scLat: 0,
    activeJumpDeckIdx: -1,
    jdU: 0,
    jdLat: 0,
    hopHeight: 0.5,
    shieldTimer: 2.1,
    frozenTimer: 0,
    spinTimer: 0,
    phantomTimer: 0,
    superOverdriveTimer: 1.5,
    glideTimer: 0,
    isDrifting: true,
    isBoosting: true,
    inHalfPipe: false,
    grappleActive: false,
    finished: false,
    gliderActive: false,
    finishTime: 0,
    worldPos: { x: 120.5, y: 14.2, z: -88.7 },
  };

  it('round-trips a valid racer snapshot cleanly', () => {
    const packed = packRacerState(sampleRacer);
    expect(Array.isArray(packed)).toBe(true);
    expect(packed.length).toBe(31);

    const parsed = validateRemoteSnapshot(packed);
    expect(parsed).not.toBeNull();
    expect(parsed.u).toBeCloseTo(0.4215, 4);
    expect(parsed.lat).toBeCloseTo(-3.25, 2);
    expect(parsed.lap).toBe(2);
    expect(parsed.flags & 1).toBe(1); // isDrifting
    expect(parsed.flags & 2).toBe(2); // isBoosting
    expect(parsed.wx).toBeCloseTo(120.5, 2);
    expect(parsed.lift).toBe(0);
  });

  it('carries the Updraft Canyon glide height and pitch, and still accepts 29-field snapshots', () => {
    const packed = packRacerState({ ...sampleRacer, airLift: 12.345, airPitch: 0.3 });
    const parsed = validateRemoteSnapshot(packed);
    expect(parsed.lift).toBeCloseTo(12.35, 2);
    expect(parsed.pitch).toBeCloseTo(0.3, 3);
    const legacy = validateRemoteSnapshot(packed.slice(0, 29));
    expect(legacy).not.toBeNull();
    expect(legacy.lift).toBe(0);
    expect(validateRemoteSnapshot(packed.slice(0, 30))).toBeNull();
  });

  it('rejects non-array objects spoofing .length >= 29 (prevents render-loop TypeError crash)', () => {
    expect(validateRemoteSnapshot({ length: 29 })).toBeNull();
    expect(validateRemoteSnapshot('a'.repeat(30))).toBeNull();
    expect(validateRemoteSnapshot(null)).toBeNull();
    expect(validateRemoteSnapshot([1, 2, 3])).toBeNull();
    expect(validateRemoteSnapshot(new Array(30).fill(0))).toBeNull();
  });

  it('rejects NaN, Infinity, and non-numeric snapshot slots', () => {
    const packed = packRacerState(sampleRacer);
    const withNaN = [...packed];
    withNaN[0] = Number.NaN;
    expect(validateRemoteSnapshot(withNaN)).toBeNull();

    const withInf = [...packed];
    withInf[27] = Number.POSITIVE_INFINITY;
    expect(validateRemoteSnapshot(withInf)).toBeNull();

    const withStr = [...packed];
    withStr[1] = 'evil';
    expect(validateRemoteSnapshot(withStr)).toBeNull();
  });

  it('clamps out-of-bounds shortcut/jumpDeck indices and positions safely', () => {
    const packed = packRacerState(sampleRacer);
    packed[1] = 9999; // lat
    packed[11] = 99;  // scCode
    packed[14] = 99;  // jdCode
    const parsed = validateRemoteSnapshot(packed, { maxShortcuts: 1, maxJumpDecks: 2 });
    expect(parsed.lat).toBe(40);
    expect(parsed.scCode).toBe(-1);
    expect(parsed.jdCode).toBe(-1);
  });

  it('enforces role-based racer ownership (prevents Guest spoofing Host/AI events)', () => {
    // Host only accepts a guest's events for that guest's own seat
    expect(isSenderAuthorizedForRacer('host', 1, { senderSeat: 1 })).toBe(true);
    expect(isSenderAuthorizedForRacer('host', 4, { senderSeat: 4 })).toBe(true);
    expect(isSenderAuthorizedForRacer('host', 0, { senderSeat: 1 })).toBe(false);
    expect(isSenderAuthorizedForRacer('host', 2, { senderSeat: 1 })).toBe(false);
    expect(isSenderAuthorizedForRacer('host', 0, { senderSeat: 0 })).toBe(false);

    // A guest accepts host-relayed events for every car except its own
    expect(isSenderAuthorizedForRacer('guest', 0, { mySeat: 3 })).toBe(true);
    expect(isSenderAuthorizedForRacer('guest', 5, { mySeat: 3 })).toBe(true);
    expect(isSenderAuthorizedForRacer('guest', 3, { mySeat: 3 })).toBe(false);
    expect(isSenderAuthorizedForRacer('guest', 6, { mySeat: 3 })).toBe(false);
    expect(isSenderAuthorizedForRacer('none', 0)).toBe(false);
  });

  it('validates envelopes, integer bounds, and room code generation', () => {
    expect(validateOnlineEnvelope({ type: 'state', v: PROTOCOL_VERSION })).not.toBeNull();
    expect(validateOnlineEnvelope({ type: 'state', v: 999 })).toBeNull();
    expect(validateOnlineEnvelope(['not', 'an', 'object'])).toBeNull();

    expect(validateIntInRange(3, 0, 15)).toBe(true);
    expect(validateIntInRange(16, 0, 15)).toBe(false);
    expect(validateIntInRange(1.5, 0, 15)).toBe(false);
    expect(validateIntInRange(Number.NaN, 0, 15)).toBe(false);

    const code = generateRoomCode(6);
    expect(code).toMatch(/^[A-Z2-9]{6}$/);
    expect(sanitizeRoomCode('ab-c!123456')).toBe('ABC12345');
  });
});
