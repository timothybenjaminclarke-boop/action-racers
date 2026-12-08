import * as THREE from 'three';
import { state, isIntroMode, isTimeTrial, getLocalPrimaryRacer, isAnyHumanRacer } from '../state/gameState.js';
import { dom } from './dom.js';
import { sampleTrack, getRoadDeckInfo } from '../track/trackEngine.js';

const minimapCtx = dom.minimapCanvas.getContext('2d');
const staticCanvas = document.createElement('canvas');
const staticCtx = staticCanvas.getContext('2d');

const MAP_LOGICAL_W = 280;
const MAP_LOGICAL_H = 210;
let _scale = 1;
let _offX = 0;
let _offZ = 0;
let _dpr = 1;

function syncMinimapBackingSize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const bw = Math.floor(MAP_LOGICAL_W * dpr);
  const bh = Math.floor(MAP_LOGICAL_H * dpr);
  if (_dpr !== dpr || dom.minimapCanvas.width !== bw || dom.minimapCanvas.height !== bh) {
    _dpr = dpr;
    dom.minimapCanvas.width = bw;
    dom.minimapCanvas.height = bh;
    staticCanvas.width = bw;
    staticCanvas.height = bh;
    return true;
  }
  return false;
}

export function rebuildMinimapBounds() {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (const f of state.trackFrames) {
    if (f.pos.x < minX) minX = f.pos.x;
    if (f.pos.x > maxX) maxX = f.pos.x;
    if (f.pos.z < minZ) minZ = f.pos.z;
    if (f.pos.z > maxZ) maxZ = f.pos.z;
  }
  for (const scT of state.shortcutTracks) {
    for (const f of scT.frames) {
      if (f.pos.x < minX) minX = f.pos.x;
      if (f.pos.x > maxX) maxX = f.pos.x;
      if (f.pos.z < minZ) minZ = f.pos.z;
      if (f.pos.z > maxZ) maxZ = f.pos.z;
    }
  }
  for (const jd of state.courseFeatures.jumpDecks) {
    for (const f of jd.frames) {
      if (f.pos.x < minX) minX = f.pos.x;
      if (f.pos.x > maxX) maxX = f.pos.x;
      if (f.pos.z < minZ) minZ = f.pos.z;
      if (f.pos.z > maxZ) maxZ = f.pos.z;
    }
  }

  state.mapBounds = { minX: minX - 28, maxX: maxX + 28, minZ: minZ - 28, maxZ: maxZ + 28 };
  const pad = 18;
  const spanX = Math.max(1e-3, state.mapBounds.maxX - state.mapBounds.minX);
  const spanZ = Math.max(1e-3, state.mapBounds.maxZ - state.mapBounds.minZ);
  _scale = Math.min((MAP_LOGICAL_W - pad * 2) / spanX, (MAP_LOGICAL_H - pad * 2) / spanZ);
  _offX = (MAP_LOGICAL_W - spanX * _scale) * 0.5;
  _offZ = (MAP_LOGICAL_H - spanZ * _scale) * 0.5;

  renderStaticMinimapCache();
}

function toMapX(x) {
  return _offX + (x - state.mapBounds.minX) * _scale;
}

function toMapY(z) {
  return _offZ + (z - state.mapBounds.minZ) * _scale;
}

/**
 * Pre-renders the entire static track spline, splits, shortcuts, portals, black holes,
 * jump decks, and finish line ONCE per course load onto an offscreen canvas.
 * Eliminates 60 FPS spline re-stroking and ~380 Vector3 allocations/frame.
 */
export function renderStaticMinimapCache() {
  syncMinimapBackingSize();
  const ctx = staticCtx;
  ctx.setTransform(_dpr, 0, 0, _dpr, 0, 0);
  ctx.clearRect(0, 0, MAP_LOGICAL_W, MAP_LOGICAL_H);
  if (!state.trackFrames.length) return;

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const course = state.currentCourse;
  const isSeg = Boolean(course && course.segments && course.segments.length > 1);
  const numSegs = isSeg ? course.segments.length : 1;
  const segSize = state.TRACK_SAMPLES / numSegs;

  // Main track outline & center stroke
  for (let pass = 0; pass < 2; pass++) {
    ctx.lineWidth = pass === 0 ? 11 : 6;
    ctx.strokeStyle = pass === 0 ? '#05070f' : (isSeg ? '#00e5ff' : '#fff4d6');
    for (let s = 0; s < numSegs; s++) {
      const startI = Math.floor(s * segSize);
      const endI = Math.floor((s + 1) * segSize);
      ctx.beginPath();
      for (let i = startI; i < endI; i += 2) {
        const p = state.trackFrames[i].pos;
        const mx = toMapX(p.x);
        const my = toMapY(p.z);
        if (i === startI) ctx.moveTo(mx, my);
        else ctx.lineTo(mx, my);
      }
      if (!isSeg) ctx.closePath();
      ctx.stroke();
    }
  }

  // Split-track twin deck markers
  if (course && course.splits && course.splits.length) {
    const tmpP = new THREE.Vector3();
    ctx.save();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = '#ffea00';
    course.splits.forEach((sp) => {
      for (const side of [-1, 1]) {
        ctx.beginPath();
        let started = false;
        for (let k = 0; k <= 18; k++) {
          const u = THREE.MathUtils.lerp(sp.start, sp.end, k / 18);
          const f = sampleTrack(u);
          const info = getRoadDeckInfo(u, course);
          const dk = side < 0 ? info.leftDeck : (info.rightDeck || info.leftDeck);
          tmpP.copy(f.pos).addScaledVector(f.right, dk.center);
          const sx = toMapX(tmpP.x);
          const sy = toMapY(tmpP.z);
          if (!started) { ctx.moveTo(sx, sy); started = true; }
          else ctx.lineTo(sx, sy);
        }
        ctx.stroke();
      }
    });
    ctx.restore();
  }

  // Portal shortcuts (Phantom Zone)
  if (state.shortcutTracks && state.shortcutTracks.length) {
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = '#00e676';
    state.shortcutTracks.forEach((scT) => {
      ctx.beginPath();
      for (let k = 0; k < scT.frames.length; k += 2) {
        const p = scT.frames[k].pos;
        const sx = toMapX(p.x);
        const sy = toMapY(p.z);
        if (k === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.stroke();
    });
    ctx.restore();
  }

  // Black Hole Singularity markers (single clean draw — fixed duplicate copy-paste!)
  if (state.courseFeatures.blackHoles && state.courseFeatures.blackHoles.length) {
    state.courseFeatures.blackHoles.forEach((bh) => {
      const bx = toMapX(bh.worldPos.x);
      const by = toMapY(bh.worldPos.z);
      ctx.beginPath();
      ctx.arc(bx, by, 7.5, 0, Math.PI * 2);
      ctx.fillStyle = '#05070f';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#ffab00';
      ctx.stroke();
    });
  }

  // Elevated Upper Shorter Jump Decks (bright gold dashed)
  if (state.courseFeatures.jumpDecks && state.courseFeatures.jumpDecks.length) {
    ctx.save();
    ctx.setLineDash([5, 3]);
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = '#ffea00';
    state.courseFeatures.jumpDecks.forEach((jd) => {
      ctx.beginPath();
      for (let k = 0; k < jd.frames.length; k += 2) {
        const p = jd.frames[k].pos;
        const jx = toMapX(p.x);
        const jy = toMapY(p.z);
        if (k === 0) ctx.moveTo(jx, jy);
        else ctx.lineTo(jx, jy);
      }
      ctx.stroke();
    });
    ctx.restore();
  }

  // Start / Finish line marker
  const finU = (course && typeof course.finishU === 'number') ? course.finishU : 0;
  const fStart = sampleTrack(finU);
  const fx = toMapX(fStart.pos.x);
  const fy = toMapY(fStart.pos.z);
  ctx.fillStyle = '#ff1744';
  ctx.strokeStyle = '#05070f';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(fx, fy, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

export function drawMinimap() {
  if (syncMinimapBackingSize()) {
    renderStaticMinimapCache();
  }
  minimapCtx.setTransform(1, 0, 0, 1, 0, 0);
  minimapCtx.clearRect(0, 0, dom.minimapCanvas.width, dom.minimapCanvas.height);
  minimapCtx.drawImage(staticCanvas, 0, 0);

  minimapCtx.setTransform(_dpr, 0, 0, _dpr, 0, 0);
  const primary = getLocalPrimaryRacer();

  // Draw AI rivals first, then secondary human, then local primary human on top
  const ordered = [...state.racers].sort((a, b) => {
    const pa = a === primary ? 2 : (isAnyHumanRacer(a) ? 1 : 0);
    const pb = b === primary ? 2 : (isAnyHumanRacer(b) ? 1 : 0);
    return pa - pb;
  });

  for (const r of ordered) {
    if ((isTimeTrial() || isIntroMode()) && r !== primary) continue;
    const rx = toMapX(r.worldPos.x);
    const ry = toMapY(r.worldPos.z);
    const isPrim = r === primary;
    const isHum = isAnyHumanRacer(r);
    const rad = isPrim ? 8 : (isHum ? 7 : 5.5);

    minimapCtx.beginPath();
    minimapCtx.arc(rx, ry, rad, 0, Math.PI * 2);
    minimapCtx.fillStyle = isPrim ? '#ffea00' : (isHum ? '#00e5ff' : (r.mapColor || '#ff1744'));
    minimapCtx.fill();
    minimapCtx.lineWidth = isHum ? 2.6 : 2;
    minimapCtx.strokeStyle = '#05070f';
    minimapCtx.stroke();
  }
}
