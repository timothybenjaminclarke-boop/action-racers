import * as THREE from 'three';
import { state, isAnyHumanRacer, isLocalHumanRacer } from '../state/gameState.js';
import { worldGroup, attachInkOutline, toonMat } from '../rendering/scene.js';
import { sampleTrack, makeTrackQuaternion } from './trackEngine.js';
import { trainSpan, slipstreamZone, secondsUntilDeparture, timeSinceDeparture } from '../utils/monorailMath.js';

// =====================================================================================
// MONORAIL JUNCTION: catch the train
// A monorail leaves the station on a timetable (shared race clock) and runs on an elevated beam
// above the left lanes of the start straight. Under it or in its wake you get towed like a
// boost pad and your nitro refills. The train is always overhead, so nothing can be hit.
// =====================================================================================

const GROUND_Y = 10;
const CAR_COUNT = 3;

function beamPoint(mono, u, lift = 0) {
  const f = sampleTrack(u);
  return f.pos.clone().addScaledVector(f.right, mono.beamLat).addScaledVector(f.up, mono.height + lift);
}

function makeBoardTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return { canvas: c, ctx: c.getContext('2d'), tex, lastText: '' };
}

function drawBoard(board, title, line, color) {
  const key = `${title}|${line}|${color}`;
  if (board.lastText === key) return;
  board.lastText = key;
  const { ctx } = board;
  ctx.fillStyle = '#05070f';
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = '#ff8a3d';
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 500, 148);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#26c6da';
  ctx.font = 'bold 40px Bangers, Impact, sans-serif';
  ctx.fillText(title, 256, 58);
  ctx.fillStyle = color;
  ctx.font = 'bold 60px Bangers, Impact, sans-serif';
  ctx.fillText(line, 256, 126);
  board.tex.needsUpdate = true;
}

export function buildMonorail(course) {
  state.courseFeatures.monorail = null;
  const mono = course.monorail;
  if (!mono) return;
  const halfW = course.width * 0.5;
  const white = toonMat(0xf5f7fa);
  const teal = toonMat(0x26c6da);
  const tangerine = toonMat(0xff8a3d);
  const dark = toonMat(0x1b2333);

  // --- Elevated beam along the straight ---
  const beamPts = [];
  const beamEndU = mono.endU + 0.002 + 10 / (state.TRACK_LENGTH || 2500); // ends inside the tunnel
  for (let u = mono.startU - 0.008; u <= beamEndU; u += 0.002) beamPts.push(beamPoint(mono, u, -1.2));
  const beamCurve = new THREE.CatmullRomCurve3(beamPts);
  const beam = new THREE.Mesh(new THREE.TubeGeometry(beamCurve, beamPts.length * 2, 1.3, 8, false), white);
  attachInkOutline(beam, 0.12);
  const stripePts = beamPts.map((p, k) => {
    const u = mono.startU - 0.008 + k * 0.002;
    const f = sampleTrack(u);
    return p.clone().addScaledVector(f.right, -1.15);
  });
  const stripe = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(stripePts), beamPts.length * 2, 0.35, 6, false), teal);
  worldGroup.add(beam, stripe);

  // --- T-shaped pylons standing off the road edge ---
  for (let u = mono.startU; u <= mono.endU; u += 0.012) {
    const f = sampleTrack(u);
    const foot = f.pos.clone().addScaledVector(f.right, -(halfW + 3.5));
    const top = beamPoint(mono, u, -2.4);
    const postH = top.y - GROUND_Y;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.3, postH, 10), white);
    post.position.set(foot.x, GROUND_Y + postH / 2, foot.z);
    attachInkOutline(post, 0.12);
    const armStart = new THREE.Vector3(foot.x, top.y, foot.z);
    const armLen = armStart.distanceTo(top);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, armLen + 1), tangerine);
    arm.position.copy(armStart).lerp(top, 0.5);
    arm.lookAt(top);
    worldGroup.add(post, arm);
  }

  // --- Station (train emerges here) and tunnel portal (train disappears here) ---
  const makePortal = (u, isStation) => {
    const f = sampleTrack(u);
    const g = new THREE.Group();
    g.position.copy(beamPoint(mono, u, -mono.height));
    g.quaternion.copy(makeTrackQuaternion(f));
    // Elevated over the road (cars drive underneath). The bottom stays well above the chase camera
    // (~5.9 m over the road, ~6.6 m mid-hop) so the camera never ends up inside the building.
    const w = 16;
    const bottom = mono.height - 1.5;
    const h = 12;
    // Tunnel is deeper than one 19.3 m train car, so a car never pokes out of its back face
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, isStation ? 26 : 22), isStation ? white : dark);
    body.position.set(0, bottom + h / 2, isStation ? -13 : 11);
    attachInkOutline(body, 0.2);
    const underside = new THREE.Mesh(new THREE.BoxGeometry(w + 0.2, 0.5, isStation ? 26.2 : 22.2), teal);
    underside.position.set(0, bottom - 0.2, isStation ? -13 : 11);
    g.add(underside);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 8, 1.2, isStation ? 30 : 26), tangerine);
    roof.position.set(0, bottom + h + 0.6, isStation ? -13 : 11);
    roof.rotation.x = isStation ? 0.08 : 0;
    attachInkOutline(roof, 0.12);
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(8, 7, 0.4), new THREE.MeshBasicMaterial({ color: 0x05070f }));
    mouth.position.set(0, mono.height + 2.4, isStation ? 0.1 : -0.1);
    g.add(body, roof, mouth);
    worldGroup.add(g);
  };
  makePortal(mono.startU - 0.002, true);
  makePortal(mono.endU + 0.002, false);

  // --- Departures board on a gantry before the straight ---
  const board = makeBoardTexture();
  {
    const bu = (mono.startU - 0.035 + 1) % 1;
    const f = sampleTrack(bu);
    const g = new THREE.Group();
    g.position.copy(f.pos);
    g.quaternion.copy(makeTrackQuaternion(f));
    [-1, 1].forEach((side) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(1, 14, 1), white);
      post.position.set(side * (halfW + 1.6), 7, 0);
      g.add(post);
    });
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(18, 5.6), new THREE.MeshBasicMaterial({ map: board.tex }));
    panel.position.set(halfW * 0.4, 11.4, -0.6);
    panel.rotation.y = Math.PI; // face oncoming cars (local -z)
    const frame = new THREE.Mesh(new THREE.BoxGeometry(course.width + 4.4, 1.2, 1.2), tangerine);
    frame.position.set(0, 14.2, 0);
    g.add(panel, frame);
    worldGroup.add(g);
  }

  // --- The train: three capsule cars with window strips, nose headlight, tail light ---
  const cars = [];
  const carLen = mono.trainLen / CAR_COUNT;
  for (let k = 0; k < CAR_COUNT; k++) {
    const g = new THREE.Group();
    const inner = new THREE.Group();
    inner.rotation.x = Math.PI / 2; // capsule axis (y) -> along track (z)
    const shell = new THREE.Mesh(new THREE.CapsuleGeometry(2.4, carLen - 5.6, 6, 16), k === 0 ? tangerine : white);
    attachInkOutline(shell, 0.12);
    const windows = new THREE.Mesh(new THREE.CapsuleGeometry(2.45, carLen - 7.5, 4, 16), new THREE.MeshBasicMaterial({ color: 0x9ff3ff }));
    windows.scale.set(1, 1, 0.45);
    windows.position.z = -0.3;
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.5, carLen - 6, 16, 1, true), teal);
    belt.scale.set(1, 1, 1);
    belt.position.z = 0.9;
    belt.scale.z = 0.2;
    inner.add(shell, windows, belt);
    g.add(inner);
    if (k === 0) {
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.9, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffe0 }));
      lamp.position.set(0, 0.6, carLen / 2 - 0.4);
      g.add(lamp);
    }
    if (k === CAR_COUNT - 1) {
      const tail = new THREE.Mesh(new THREE.SphereGeometry(0.7, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff1744 }));
      tail.position.set(0, 0.6, -carLen / 2 + 0.4);
      g.add(tail);
    }
    g.visible = false;
    worldGroup.add(g);
    cars.push(g);
  }

  state.courseFeatures.monorail = { def: mono, cars, carLen, board, lastDepartIdx: -1, wasOut: false };
}

/** Per-frame: move the train, update the board, sound the horn. Returns true on a departure. */
export function updateMonorail(dt, time) {
  const M = state.courseFeatures.monorail;
  if (!M) return false;
  const mono = M.def;
  const L = state.TRACK_LENGTH || 2300;
  const span = trainSpan(mono, time, L);

  M.cars.forEach((car, k) => {
    if (!span) {
      car.visible = false;
      return;
    }
    const centerU = span.noseU - ((k + 0.5) * M.carLen) / L;
    // Hidden inside the station before emerging, and inside the tunnel after the portal
    // Emerge from the station mouth / disappear into the tunnel mouth: a car shows while any part of
    // it is outside (the half still inside is hidden by the building itself)
    const halfCarU = (M.carLen * 0.5) / L;
    if (centerU < mono.startU - 0.002 - halfCarU || centerU > mono.endU + 0.002 + halfCarU) {
      car.visible = false;
      return;
    }
    const f = sampleTrack(centerU);
    car.visible = true;
    car.position.copy(f.pos).addScaledVector(f.right, mono.beamLat).addScaledVector(f.up, mono.height + 1.4);
    car.quaternion.copy(makeTrackQuaternion(f));
  });

  // Departures board
  if (span) {
    drawBoard(M.board, 'MONORAIL', 'ON THE LINE ►', '#76ff03');
  } else {
    const s = Math.ceil(secondsUntilDeparture(mono, time));
    drawBoard(M.board, 'NEXT TRAIN', s <= 2 ? `DEPARTING ${s}` : `${s} SEC`, s <= 2 ? '#ffd54f' : '#fff4d6');
  }

  // One departure event per train
  const since = timeSinceDeparture(mono, time);
  const departIdx = since < 0 ? -1 : Math.floor((time - mono.firstDeparture) / mono.period);
  if (time < (M.lastTime ?? 0)) M.lastDepartIdx = -1; // race restarted
  M.lastTime = time;
  if (departIdx >= 0 && departIdx !== M.lastDepartIdx) {
    M.lastDepartIdx = departIdx;
    return true;
  }
  return false;
}

/** Is a local player near enough to the straight to care about a departure? */
export function isNearMonorail(r) {
  const M = state.courseFeatures.monorail;
  if (!M || !isLocalHumanRacer(r)) return false;
  const mono = M.def;
  return r.u > (mono.startU - 0.15 + 1) % 1 || r.u < mono.endU;
}

/** Per-racer slipstream tow and AI lane choice. onEnter(r) fires when a car first catches it. */
export function applyMonorailToRacer(r, dt, onEnter) {
  const M = state.courseFeatures.monorail;
  if (!M) return;
  const mono = M.def;
  const L = state.TRACK_LENGTH || 2300;
  if (r.recoveryState !== 'none' || (r.dir || 1) !== 1) {
    r.inSlipstream = false;
    return;
  }
  const zone = slipstreamZone(mono, state.raceElapsed, L, r.u, r.lat);
  if (zone) {
    // Tow like a boost pad (raises top speed), plus a steady nitro refill
    r.padBoostTimer = Math.max(r.padBoostTimer || 0, zone === 'under' ? 0.35 : 0.25);
    r.nitro = Math.min(100, (r.nitro || 0) + (zone === 'under' ? 14 : 10) * dt);
    if (!r.inSlipstream) onEnter?.(r, zone);
    r.inSlipstream = true;
  } else {
    r.inSlipstream = false;
  }

  // AI: head for the beam lane while a train is out (or about to leave) on the straight
  if (!isAnyHumanRacer(r)) {
    const span = trainSpan(mono, state.raceElapsed, L);
    const onStraight = r.u > mono.startU - 0.01 && r.u < mono.endU;
    const leavingSoon = secondsUntilDeparture(mono, state.raceElapsed) < 2 && (r.u > (mono.startU - 0.05 + 1) % 1 || r.u < mono.endU);
    if ((span && onStraight) || leavingSoon) r.aiTargetLat = mono.beamLat + (r.aiLanePref || 0) * 0.3;
  }
}

/** HUD pill info. */
export function getMonorailHud(r) {
  const M = state.courseFeatures.monorail;
  if (!M || !r) return null;
  const mono = M.def;
  if (r.inSlipstream) return { val: 'SLIPSTREAM!', hot: true, warn: false };
  const span = trainSpan(mono, state.raceElapsed, state.TRACK_LENGTH || 2300);
  if (span) return { val: 'TRAIN ON THE LINE', hot: false, warn: true };
  return { val: `NEXT TRAIN ${Math.ceil(secondsUntilDeparture(mono, state.raceElapsed))}s`, hot: false, warn: false };
}
