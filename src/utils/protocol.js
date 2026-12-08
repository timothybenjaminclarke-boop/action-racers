import { PROTOCOL_VERSION } from '../config/constants.js';

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(length = 6, cryptoObj = globalThis.crypto) {
  let code = '';
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    const buf = new Uint8Array(length);
    cryptoObj.getRandomValues(buf);
    for (let i = 0; i < length; i++) {
      code += ROOM_ALPHABET[buf[i] % ROOM_ALPHABET.length];
    }
    return code;
  }
  for (let i = 0; i < length; i++) {
    code += ROOM_ALPHABET[Math.floor(Math.random() * ROOM_ALPHABET.length)];
  }
  return code;
}

export function sanitizeRoomCode(raw) {
  if (typeof raw !== 'string') return '';
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

export function packRacerState(r) {
  const recCode =
    r.recoveryState === 'airborne' ? 1
      : r.recoveryState === 'falling' ? 2
        : r.recoveryState === 'rescuing' ? 3 : 0;
  const flags =
    (r.isDrifting ? 1 : 0) |
    (r.isBoosting ? 2 : 0) |
    ((r.halfPipeWall > 0.1 || r.inHalfPipe) ? 4 : 0) |
    (r.grappleActive ? 8 : 0) |
    (r.finished ? 16 : 0) |
    ((r.glideTimer > 0 || r.gliderActive) ? 32 : 0);
  const wx = Number.isFinite(r.worldPos?.x) ? +r.worldPos.x.toFixed(2) : 0;
  const wy = Number.isFinite(r.worldPos?.y) ? +r.worldPos.y.toFixed(2) : 0;
  const wz = Number.isFinite(r.worldPos?.z) ? +r.worldPos.z.toFixed(2) : 0;
  return [
    +r.u.toFixed(5),
    +r.lat.toFixed(2),
    +r.speed.toFixed(1),
    +r.relYaw.toFixed(3),
    +r.driftSlip.toFixed(3),
    +r.steerAngle.toFixed(3),
    +r.deckElev.toFixed(2),
    r.lap,
    +r.totalProgress.toFixed(4),
    r.dir,
    recCode,
    r.onShortcut ? r.activeShortcutIdx : -1,
    +(r.scU || 0).toFixed(4),
    +(r.scLat || 0).toFixed(2),
    r.activeJumpDeckIdx,
    +(r.jdU || 0).toFixed(4),
    +(r.jdLat || 0).toFixed(2),
    +(r.hopHeight || 0).toFixed(2),
    +(r.shieldTimer || 0).toFixed(2),
    +(r.frozenTimer || 0).toFixed(2),
    +(r.spinTimer || 0).toFixed(2),
    +(r.phantomTimer || 0).toFixed(2),
    +(r.superOverdriveTimer || 0).toFixed(2),
    +(r.glideTimer || 0).toFixed(2),
    flags,
    +(r.finishTime || 0).toFixed(3),
    wx, wy, wz,
    // Updraft Canyon glide (height above the road, nose pitch) so the other player sees it exactly
    +(r.airLift || 0).toFixed(2),
    +(r.airPitch || 0).toFixed(3),
  ];
}

function clampFinite(val, min, max, fallback = 0) {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  if (val < min) return min;
  if (val > max) return max;
  return val;
}

/**
 * Validates and sanitizes an untrusted PeerJS racer snapshot array.
 * Prevents prototype/non-array destructuring crashes and NaN propagation into sampleTrack().
 */
export function validateRemoteSnapshot(snap, { maxShortcuts = 4, maxJumpDecks = 4 } = {}) {
  // 31 fields (29 accepted from older builds; glide fields then default to 0)
  if (!Array.isArray(snap) || (snap.length !== 29 && snap.length !== 31)) return null;
  for (let i = 0; i < snap.length; i++) {
    if (typeof snap[i] !== 'number' || !Number.isFinite(snap[i])) return null;
  }
  const uRaw = snap[0];
  const u = ((uRaw % 1) + 1) % 1;
  const lat = clampFinite(snap[1], -40, 40, 0);
  const spd = clampFinite(snap[2], -50, 220, 0);
  const yaw = clampFinite(snap[3], -Math.PI, Math.PI, 0);
  const slip = clampFinite(snap[4], -2, 2, 0);
  const steer = clampFinite(snap[5], -2, 2, 0);
  const elev = clampFinite(snap[6], -120, 200, 0);
  const lap = Math.max(1, Math.min(20, Math.floor(snap[7])));
  const prog = clampFinite(snap[8], -1, 25, 0);
  const dir = snap[9] < 0 ? -1 : 1;
  const recCode = Math.max(0, Math.min(3, Math.floor(snap[10])));
  const scCodeRaw = Math.floor(snap[11]);
  const scCode = scCodeRaw >= 0 && scCodeRaw < maxShortcuts ? scCodeRaw : -1;
  const scU = clampFinite(snap[12], 0, 1, 0);
  const scLat = clampFinite(snap[13], -20, 20, 0);
  const jdCodeRaw = Math.floor(snap[14]);
  const jdCode = jdCodeRaw >= 0 && jdCodeRaw < maxJumpDecks ? jdCodeRaw : -1;
  const jdU = clampFinite(snap[15], 0, 1, 0);
  const jdLat = clampFinite(snap[16], -20, 20, 0);
  const hopH = clampFinite(snap[17], 0, 30, 0);
  const shT = clampFinite(snap[18], 0, 30, 0);
  const frT = clampFinite(snap[19], 0, 20, 0);
  const spT = clampFinite(snap[20], 0, 20, 0);
  const phT = clampFinite(snap[21], 0, 30, 0);
  const suT = clampFinite(snap[22], 0, 30, 0);
  const glT = clampFinite(snap[23], 0, 20, 0);
  const flags = Math.floor(snap[24]) & 0x3f;
  const finT = clampFinite(snap[25], 0, 36000, 0);
  const wx = clampFinite(snap[26], -10000, 10000, 0);
  const wy = clampFinite(snap[27], -10000, 10000, 0);
  const wz = clampFinite(snap[28], -10000, 10000, 0);
  const lift = snap.length > 29 ? clampFinite(snap[29], 0, 30, 0) : 0;
  const pitch = snap.length > 29 ? clampFinite(snap[30], -1.5, 1.5, 0) : 0;

  return {
    u, lat, spd, yaw, slip, steer, elev, lap, prog, dir, recCode,
    scCode, scU, scLat, jdCode, jdU, jdLat, hopH,
    shT, frT, spT, phT, suT, glT, flags, finT, wx, wy, wz, lift, pitch,
  };
}

/**
 * Enforces role-based ownership so a Guest cannot spoof Host/AI racer events
 * and a Host cannot spoof Guest's own car input events.
 */
/**
 * Seat-based ownership so nobody can spoof another player's car events (rooms of up to 6).
 * - Host receiving from a guest: only that guest's own seat.
 * - Guest receiving from the host (host's own events, AI events, or relayed guest events):
 *   any car except the guest's own.
 */
export function isSenderAuthorizedForRacer(receiverRole, racerIdx, { senderSeat = 1, mySeat = 1, maxRacers = 6 } = {}) {
  if (!Number.isInteger(racerIdx) || racerIdx < 0 || racerIdx >= maxRacers) return false;
  if (receiverRole === 'host') return racerIdx === senderSeat && racerIdx !== 0;
  if (receiverRole === 'guest') return racerIdx !== mySeat;
  return false;
}

export function validateIntInRange(val, min, max) {
  return typeof val === 'number' && Number.isInteger(val) && val >= min && val <= max;
}

export function validateOnlineEnvelope(msg) {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return null;
  if (typeof msg.type !== 'string' || msg.type.length > 32) return null;
  if (msg.v !== undefined && msg.v !== PROTOCOL_VERSION) return null;
  return msg;
}
