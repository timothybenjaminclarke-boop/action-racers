import * as THREE from 'three';
import { inGap as inJumpGap, onSlag } from '../utils/foundryMath.js';
import { PALETTE, SHORTCUT_WIDTH } from '../config/constants.js';
import { state } from '../state/gameState.js';
import {
  worldGroup,
  INK_OUTLINE_MAT,
  attachInkOutline,
  createNormalInflatedGeometry,
  toonMat,
} from '../rendering/scene.js';
import {
  getThemeTextures,
  checkeredStripTex,
  portalLabelLeftTex,
  portalLabelRightTex,
  portalLabelWarpATex,
  portalLabelWarpBTex,
  portalLabelSuperATex,
  portalLabelSuperBTex,
  portalLabelHomeTex,
  portalLabelShortcutTex,
  splitSignTex,
  boostPadTexture,
  createStartBannerTexture,
  getCarnivalStripeTexture,
} from '../rendering/textures.js';
import { beatLightMat } from './carnival.js';

export const worldUp = new THREE.Vector3(0, 1, 0);
export const boostPadMat = new THREE.MeshBasicMaterial({
  map: boostPadTexture,
  side: THREE.DoubleSide,
  polygonOffset: true,
  polygonOffsetFactor: -2,
  polygonOffsetUnits: -2,
});
boostPadMat.userData.shared = true;

export function smoothstep01(x) {
  const t = THREE.MathUtils.clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
}

// Clocktower Harbour: the canal gap on the drawbridge (left) fork is spanned by animated bridge
// leaves instead of static road, so the road mesh, rails and stripes skip it.
export function isInDrawbridgeGap(course, u) {
  const db = course && course.drawbridge;
  if (!db) return false;
  const w = ((u % 1) + 1) % 1;
  return w >= db.gapU - db.gapHalfU && w <= db.gapU + db.gapHalfU;
}

// Road missing: crossover-jump gaps (Foundry, Dreadnought) and lane-only gaps (Rooftops alleys
// and the grind cable). side 0 = the whole road; -1 / +1 = that fork lane only.
export function isInRoadGap(course, u, side = 0) {
  const js = course && course.crossoverJumps;
  if (js) {
    for (const j of js) {
      if ((j.side || 0) === side && inJumpGap(j, u)) return true;
    }
  }
  const rt = course && course.rooftops;
  if (rt && side === rt.side) {
    const w = ((u % 1) + 1) % 1;
    if (w >= rt.cable.start && w <= rt.cable.end) return true;
  }
  return false;
}

// Returns exact deck geometry / guardrails / split chasm info at any normalized track u
export function getRoadDeckInfo(u, course = state.currentCourse) {
  const wrapped = ((u % 1) + 1) % 1;
  const halfW = course.width * 0.5;

  let inOpenDrop = false;
  let dropBackedBySplit = false;
  for (const z of course.openDropZones) {
    if (wrapped >= z.start && wrapped <= z.end) {
      inOpenDrop = true;
      dropBackedBySplit = (course.splits || []).some((sp) => sp.start < z.end && sp.end > z.start);
      break;
    }
  }
  // A drop zone that exists for a split only opens its outer edges once the decks have actually
  // separated. Before that (the lead-in and ramp) the outer guardrails stay, so cars carried wide
  // by a corner are no longer dropped off an un-signposted edge right before the fork.
  const SPLIT_OUTER_OPEN_AT = 0.6;

  const openLeftForShortcut = false;
  const openRightForShortcut = false;

  // Check if inside a Splitting-Track Fork zone
  for (const sp of course.splits) {
    if (wrapped >= sp.start && wrapped <= sp.end) {
      const span = sp.end - sp.start;
      const localT = (wrapped - sp.start) / span;
      let s;
      if (localT < 0.22) s = smoothstep01(localT / 0.22);
      else if (localT > 0.78) s = smoothstep01((1 - localT) / 0.22);
      else s = 1.0;

      if (s > 0.04) {
        const gapHalf = s * sp.maxGap;
        const outer = halfW + s * sp.extraOut;
        const outerOpen = inOpenDrop && (!dropBackedBySplit || s >= SPLIT_OUTER_OPEN_AT);
        return {
          isSplit: true,
          splitFactor: s,
          hasGap: gapHalf > 0.65,
          leftDeck: {
            min: -outer,
            max: -gapHalf,
            center: (-outer - gapHalf) * 0.5,
            elev: s * sp.leftElev,
            hasLeftRail: !outerOpen,
            hasRightRail: false // inner chasm edge is ALWAYS open!
          },
          rightDeck: {
            min: gapHalf,
            max: outer,
            center: (gapHalf + outer) * 0.5,
            elev: s * sp.rightElev,
            hasLeftRail: false, // inner chasm edge is ALWAYS open!
            hasRightRail: !outerOpen
          }
        };
      }
    }
  }

  return {
    isSplit: false,
    splitFactor: 0,
    hasGap: false,
    leftDeck: {
      min: -halfW,
      max: halfW,
      center: 0,
      elev: 0,
      hasLeftRail: !(inOpenDrop && !dropBackedBySplit) && !openLeftForShortcut,
      hasRightRail: !(inOpenDrop && !dropBackedBySplit) && !openRightForShortcut
    },
    rightDeck: null
  };
}

// Concave Snowboard Half-Pipe Profile (Fortress of Solitude Glacier Half-Pipe!)
export function getHalfPipeProfile(u, lat, course = state.currentCourse) {
  if (!course || !course.halfPipeZones || !course.halfPipeZones.length) {
    return { depth: 0, elev: 0, slope: 0, bankAngle: 0, wallFrac: 0 };
  }
  const wrapped = ((u % 1) + 1) % 1;
  let depth = 0;
  for (const z of course.halfPipeZones) {
    if (wrapped >= z.start && wrapped <= z.end) {
      const span = Math.max(0.001, z.end - z.start);
      const localT = (wrapped - z.start) / span;
      let blend = 1.0;
      if (localT < 0.14) blend = smoothstep01(localT / 0.14);
      else if (localT > 0.86) blend = smoothstep01((1 - localT) / 0.14);
      depth = Math.max(depth, (z.depth || 5.5) * blend);
    }
  }
  if (depth < 0.02) {
    return { depth: 0, elev: 0, slope: 0, bankAngle: 0, wallFrac: 0 };
  }
  const halfW = (course.width || state.TRACK_WIDTH) * 0.5;
  const norm = THREE.MathUtils.clamp(lat / halfW, -1, 1);
  const elev = depth * norm * norm;
  const slope = (2 * depth * norm) / halfW;
  const bankAngle = Math.atan(slope);
  return { depth, elev, slope, bankAngle, wallFrac: Math.abs(norm) };
}

// Per-Course & Per-Zone Dynamic Surface Physics Profile (makes every track feel genuinely distinct!)
export function getCoursePhysics(course, u, r = null) {
  const p = (course && course.physics) || {};
  const out = {
    steerMult: p.steerMult || 1.0,
    driftSlipMult: p.driftSlipMult || 1.0,
    driftChargeMult: p.driftChargeMult || 1.0,
    baseSpeedMult: p.baseSpeedMult || 1.0,
    nitroBurnMult: p.nitroBurnMult || 1.0,
    gravity: p.gravity || 35,
    railBounceMult: p.railBounceMult || 0.93,
    railKick: p.railKick || 0,
    airSteerMult: p.airSteerMult || 1.0,
    iceSlide: Boolean(p.iceSlide),
    zoneTag: ''
  };
  if (!course) return out;
  const wrapped = ((u % 1) + 1) % 1;

  // Galactic Warpway: Portal #1 flips upside down (Street 1), Portal #2 restores right-side up!
  if (course.invertedSegments && course.segments && course.segments.length > 1) {
    const numSegs = course.segments.length;
    const segIdx = Math.floor(wrapped * numSegs) % numSegs;
    out.zoneTag = course.invertedSegments.includes(segIdx) ? 'UPSIDE DOWN' : 'UPRIGHT';
  }

  // Event Horizon Black Hole: Universal Time-Dilation Slowdown (affects state.player & AI equally!)
  if (course.timeDilationZones) {
    for (const tz of course.timeDilationZones) {
      if (wrapped >= tz.start && wrapped <= tz.end) {
        out.baseSpeedMult *= (tz.speedMult || 0.66);
        out.zoneTag = 'TIME DILATION';
        break;
      }
    }
  }

  // Speed Force Ring: Escalating x1..x5 Speed Force Flow raises base top speed!
  if (r && r.lightningChain > 0 && course.maxLightningChain) {
    out.baseSpeedMult *= (1 + r.lightningChain * 0.06);
  }

  // Storm Coast: standing in a storm puddle (flag set per frame by the storm module)
  if (r && (r.puddleTimer || 0) > 0) {
    out.driftChargeMult *= 1.8;
    out.driftSlipMult *= 1.35;
    out.steerMult *= 0.86;
    out.zoneTag = 'PUDDLE';
  }

  // Crossfire Foundry: slag on the outside of the corners has almost no grip
  if (r && course.slagStrips && (r.airLift || 0) < 0.5) {
    for (const sl of course.slagStrips) {
      if (onSlag(sl, wrapped, r.lat || 0, (course.width || 28) / 2)) {
        out.steerMult *= 0.5;
        out.driftSlipMult *= 1.5;
        out.zoneTag = 'SLAG';
        break;
      }
    }
  }

  // Dreadnought Run: zero-G engine bay (low grip, long drifts)
  const zg = course.dreadnought && course.dreadnought.zeroG;
  if (zg && wrapped >= zg.start && wrapped <= zg.end) {
    out.steerMult *= 0.6;
    out.driftSlipMult *= 1.7;
    out.driftChargeMult *= 1.35;
    out.iceSlide = true;
    out.zoneTag = 'ZERO-G';
  }

  // Crossfire Foundry: almost no steering while flying a crossover jump
  if (r && r.foundryJumpIdx >= 0) out.steerMult *= 0.35;

  // Glide Override (Watchtower Up-Arrow Glide Pads & Lantern Prism Tactical Hop)
  if (r && (r.glideTimer || 0) > 0) {
    out.gravity = 9.2;
    out.airSteerMult = 2.05;
  }

  return out;
}

export function sampleTrack(u) {
  const wrapped = ((u % 1) + 1) % 1;
  const fIdx = wrapped * state.TRACK_SAMPLES;
  let i0 = Math.floor(fIdx) % state.TRACK_SAMPLES;
  let i1 = (i0 + 1) % state.TRACK_SAMPLES;
  const t = fIdx - Math.floor(fIdx);

  // For multi-street portal courses (Issue #5 Space), NEVER interpolate across a portal discontinuity!
  // Extrapolate smoothly past the final sample instead of freezing cars in place before the warp plane!
  if (state.currentCourse && state.currentCourse.segments && state.currentCourse.segments.length > 1) {
    const segSize = state.TRACK_SAMPLES / state.currentCourse.segments.length;
    const segIdx = Math.floor(i0 / segSize);
    const segEnd = (segIdx + 1) * segSize - 1;
    if (i0 >= segEnd) {
      const fEnd = state.trackFrames[segEnd];
      const extraS = t * (state.TRACK_LENGTH / state.TRACK_SAMPLES);
      return {
        pos: fEnd.pos.clone().addScaledVector(fEnd.tan, extraS),
        tan: fEnd.tan.clone(),
        right: fEnd.right.clone(),
        up: fEnd.up.clone(),
        bank: fEnd.bank,
        curvature: fEnd.curvature,
        vertCurv: fEnd.vertCurv || 0
      };
    }
  }

  const f0 = state.trackFrames[i0];
  const f1 = state.trackFrames[i1];
  const pos = new THREE.Vector3().lerpVectors(f0.pos, f1.pos, t);
  const tan = new THREE.Vector3().lerpVectors(f0.tan, f1.tan, t).normalize();
  const right = new THREE.Vector3().lerpVectors(f0.right, f1.right, t).normalize();
  const up = new THREE.Vector3().crossVectors(right, tan).normalize();
  const bank = THREE.MathUtils.lerp(f0.bank, f1.bank, t);
  const curvature = THREE.MathUtils.lerp(f0.curvature, f1.curvature, t);
  const vertCurv = THREE.MathUtils.lerp(f0.vertCurv || 0, f1.vertCurv || 0, t);
  return { pos, tan, right, up, bank, curvature, vertCurv };
}

// Right-handed track orientation quaternion: local +X = left (-right), +Y = up, +Z = forward (tan)
const _tmpMat4 = new THREE.Matrix4();
const _tmpLeft = new THREE.Vector3();

export function makeTrackQuaternion(f, outQuat = null) {
  _tmpLeft.copy(f.right).negate();
  _tmpMat4.makeBasis(_tmpLeft, f.up, f.tan);
  if (outQuat) return outQuat.setFromRotationMatrix(_tmpMat4);
  return new THREE.Quaternion().setFromRotationMatrix(_tmpMat4);
}

// Directed track sample supporting Forward (+1) and Phantom Rift Reversed (-1) racing!
export function sampleDirectedTrack(u, dir = state.trackDir) {
  const f = sampleTrack(u);
  if (dir >= 0) return f;
  return {
    pos: f.pos,
    tan: f.tan.clone().negate(),
    right: f.right.clone().negate(),
    up: f.up,
    bank: -f.bank,
    curvature: -f.curvature,
    vertCurv: f.vertCurv
  };
}

// Glowing Comic Dimensional Portal Gate Builder (open-bottom arch flush on y=0 — ZERO road or car clipping!)
export function createPortalGateMesh(primaryHex, accentHex, labelTex = null, radius = 5.2) {
  const group = new THREE.Group();
  const archBaseY = 0.35;

  // Heavy comic-inked open-bottom outer portal arch resting cleanly on the road deck
  const outerArch = new THREE.Mesh(
    new THREE.TorusGeometry(radius, 0.72, 8, 28, Math.PI),
    toonMat(primaryHex, { emissive: primaryHex, emissiveIntensity: 0.45 })
  );
  outerArch.position.y = archBaseY;
  attachInkOutline(outerArch, 0.16);
  group.add(outerArch);

  // Grounded emitter plinths anchoring both arch legs cleanly onto the road surface (y >= 0!)
  const plinthGeo = new THREE.BoxGeometry(1.45, 1.35, 1.65);
  const plinthMat = toonMat(0x1b2444);
  [-radius, radius].forEach((px) => {
    const plinth = new THREE.Mesh(plinthGeo, plinthMat);
    plinth.position.set(px, 0.675, 0);
    attachInkOutline(plinth, 0.12);
    group.add(plinth);
  });

  // Inner neon accent arch hugging inside the outer ring
  const innerArch = new THREE.Mesh(
    new THREE.TorusGeometry(Math.max(1.2, radius - 0.85), 0.28, 6, 24, Math.PI),
    new THREE.MeshBasicMaterial({ color: accentHex })
  );
  innerArch.position.y = archBaseY;
  group.add(innerArch);

  // Spinning energy vortex halo mounted HIGH at the arch crown (100% clear of road & cars!)
  const crownR = Math.min(2.0, Math.max(1.05, radius * 0.24));
  const spinRing = new THREE.Mesh(
    new THREE.TorusGeometry(crownR, 0.22, 6, 20),
    new THREE.MeshBasicMaterial({ color: accentHex })
  );
  spinRing.position.y = archBaseY + radius + 0.15;
  const notchGeo = new THREE.OctahedronGeometry(0.46, 0);
  const notchMat = new THREE.MeshBasicMaterial({ color: PALETTE.yellow });
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2;
    const n = new THREE.Mesh(notchGeo, notchMat);
    n.position.set(Math.cos(a) * crownR, Math.sin(a) * crownR, 0);
    spinRing.add(n);
  }
  group.add(spinRing);
  state.animatedPortals.push(spinRing);

  // Translucent shimmering semicircular energy portal curtain flush with road surface
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(Math.max(1.0, radius - 0.72), 24, 0, Math.PI),
    new THREE.MeshBasicMaterial({
      color: primaryHex,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false
    })
  );
  disc.position.y = archBaseY;
  group.add(disc);

  // Floating comic destination banner above the portal crown (zero posts or barriers!)
  if (labelTex) {
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(Math.max(8.8, Math.min(18.0, radius * 1.9)), 2.8, 0.45),
      [
        toonMat(PALETTE.ink), toonMat(PALETTE.ink),
        toonMat(primaryHex), toonMat(primaryHex),
        new THREE.MeshBasicMaterial({ map: labelTex }),
        new THREE.MeshBasicMaterial({ map: labelTex })
      ]
    );
    sign.position.y = archBaseY + radius + crownR + 2.0;
    attachInkOutline(sign, 0.12);
    group.add(sign);
  }

  return group;
}

// Build Track Ribbon (supports Twin Split Decks, Open Drop-Offs, Overpasses, Portal Shortcuts & Multi-Street Space!)
export function buildTrackGeometry(course) {
  const halfW = course.width * 0.5;
  const deckDepth = 2.5;
  const numSegs = course.segments ? course.segments.length : 1;
  const segSize = state.TRACK_SAMPLES / numSegs;
  const themeTex = getThemeTextures(course.theme || 'metropolis');
  const roadTex = themeTex.road;
  const roadMat = toonMat(0xffffff, { map: roadTex });
  const underColorMap = {
    space: 0x11183d, phantom: 0x1e0b42, fortress: 0x0e244a, skyscraper: 0x1e2b58,
    gotham: 0x12131d, atlantis: 0x06324d, apokolips: 0x2b0a0a,
    speedforce: 0x3b0712, themyscira: 0x383447, oa: 0x053d22, harbour: 0x2c2433, canyon: 0x4a2a20, carnival: 0x2a1a33, retro: 0x7a8aa0, storm: 0x3a3d45,
    blackhole: 0x1a0b33, asteroids: 0x262b40, wormhole: 0x2a094f, starbattle: 0x1c253b, maelstrom: 0x06303a, foundry: 0x2a1410
  };
  const underMat = toonMat(underColorMap[course.theme] || 0x162044);

  const roadPos = [], roadNorm = [], roadUV = [], roadIdx = [];
  const underPos = [], underNorm = [], underIdx = [];
  let rVert = 0;
  let uVert = 0;

  function pushDeckSegment(i0, i1, d0, d1) {
    const f0 = state.trackFrames[i0 % state.TRACK_SAMPLES];
    const f1 = state.trackFrames[i1 % state.TRACK_SAMPLES];
    const v0 = i0 / state.TRACK_SAMPLES;
    const v1 = i1 / state.TRACK_SAMPLES;

    const p0 = getHalfPipeProfile(v0, halfW, course);
    const p1 = getHalfPipeProfile(v1, halfW, course);
    const isPipe = (p0.depth > 0.02 || p1.depth > 0.02) && (d0.max - d0.min) > halfW * 1.5;

    if (isPipe) {
      // True Concave U-Shaped Snowboard Half-Pipe Cross-Section (8 curved slices!)
      const SLICES = 8;
      const top0 = [], top1 = [], bot0 = [], bot1 = [];
      const nrm0 = [], nrm1 = [];
      for (let s = 0; s <= SLICES; s++) {
        const frac = s / SLICES;
        const lat0 = THREE.MathUtils.lerp(d0.min, d0.max, frac);
        const lat1 = THREE.MathUtils.lerp(d1.min, d1.max, frac);
        const hp0 = getHalfPipeProfile(v0, lat0, course);
        const hp1 = getHalfPipeProfile(v1, lat1, course);
        const pt0 = f0.pos.clone().addScaledVector(f0.right, lat0).addScaledVector(f0.up, d0.elev + hp0.elev);
        const pt1 = f1.pos.clone().addScaledVector(f1.right, lat1).addScaledVector(f1.up, d1.elev + hp1.elev);
        const nm0 = f0.up.clone().addScaledVector(f0.right, -hp0.slope).normalize();
        const nm1 = f1.up.clone().addScaledVector(f1.right, -hp1.slope).normalize();
        top0.push(pt0);
        top1.push(pt1);
        bot0.push(pt0.clone().addScaledVector(f0.up, -deckDepth));
        bot1.push(pt1.clone().addScaledVector(f1.up, -deckDepth));
        nrm0.push(nm0);
        nrm1.push(nm1);
      }

      for (let s = 0; s < SLICES; s++) {
        const uL = s / SLICES;
        const uR = (s + 1) / SLICES;
        roadPos.push(
          top0[s].x, top0[s].y, top0[s].z, top0[s + 1].x, top0[s + 1].y, top0[s + 1].z,
          top1[s].x, top1[s].y, top1[s].z, top1[s + 1].x, top1[s + 1].y, top1[s + 1].z
        );
        roadNorm.push(
          nrm0[s].x, nrm0[s].y, nrm0[s].z, nrm0[s + 1].x, nrm0[s + 1].y, nrm0[s + 1].z,
          nrm1[s].x, nrm1[s].y, nrm1[s].z, nrm1[s + 1].x, nrm1[s + 1].y, nrm1[s + 1].z
        );
        roadUV.push(uL, v0, uR, v0, uL, v1, uR, v1);
        roadIdx.push(rVert, rVert + 1, rVert + 2, rVert + 1, rVert + 3, rVert + 2);
        rVert += 4;

        // Curved bottom shell
        underPos.push(
          bot0[s].x, bot0[s].y, bot0[s].z, bot0[s + 1].x, bot0[s + 1].y, bot0[s + 1].z,
          bot1[s].x, bot1[s].y, bot1[s].z, bot1[s + 1].x, bot1[s + 1].y, bot1[s + 1].z
        );
        underNorm.push(
          -nrm0[s].x, -nrm0[s].y, -nrm0[s].z, -nrm0[s + 1].x, -nrm0[s + 1].y, -nrm0[s + 1].z,
          -nrm1[s].x, -nrm1[s].y, -nrm1[s].z, -nrm1[s + 1].x, -nrm1[s + 1].y, -nrm1[s + 1].z
        );
        underIdx.push(uVert, uVert + 2, uVert + 1, uVert + 1, uVert + 2, uVert + 3);
        uVert += 4;
      }

      // Outer left & right side walls of curved half-pipe deck
      const lt0 = top0[0], lb0 = bot0[0], lt1 = top1[0], lb1 = bot1[0];
      const rt0 = top0[SLICES], rb0 = bot0[SLICES], rt1 = top1[SLICES], rb1 = bot1[SLICES];
      underPos.push(
        lt0.x, lt0.y, lt0.z, lb0.x, lb0.y, lb0.z, lt1.x, lt1.y, lt1.z, lb1.x, lb1.y, lb1.z,
        rt0.x, rt0.y, rt0.z, rb0.x, rb0.y, rb0.z, rt1.x, rt1.y, rt1.z, rb1.x, rb1.y, rb1.z
      );
      underNorm.push(
        -f0.right.x, -f0.right.y, -f0.right.z, -f0.right.x, -f0.right.y, -f0.right.z,
        -f1.right.x, -f1.right.y, -f1.right.z, -f1.right.x, -f1.right.y, -f1.right.z,
        f0.right.x, f0.right.y, f0.right.z, f0.right.x, f0.right.y, f0.right.z,
        f1.right.x, f1.right.y, f1.right.z, f1.right.x, f1.right.y, f1.right.z
      );
      underIdx.push(
        uVert, uVert + 2, uVert + 1, uVert + 1, uVert + 2, uVert + 3,
        uVert + 4, uVert + 5, uVert + 6, uVert + 5, uVert + 7, uVert + 6
      );
      uVert += 8;
      return;
    }

    const lt0 = f0.pos.clone().addScaledVector(f0.right, d0.min).addScaledVector(f0.up, d0.elev);
    const rt0 = f0.pos.clone().addScaledVector(f0.right, d0.max).addScaledVector(f0.up, d0.elev);
    const lt1 = f1.pos.clone().addScaledVector(f1.right, d1.min).addScaledVector(f1.up, d1.elev);
    const rt1 = f1.pos.clone().addScaledVector(f1.right, d1.max).addScaledVector(f1.up, d1.elev);

    const lb0 = lt0.clone().addScaledVector(f0.up, -deckDepth);
    const rb0 = rt0.clone().addScaledVector(f0.up, -deckDepth);
    const lb1 = lt1.clone().addScaledVector(f1.up, -deckDepth);
    const rb1 = rt1.clone().addScaledVector(f1.up, -deckDepth);

    // Top road surface in 4 strips across the width: one big quad (2 triangles) sagged up to 0.6 m
    // away from the smooth surface cars drive on wherever the road rolls (corkscrews, banking)
    const STRIPS = 4;
    for (let k = 0; k < STRIPS; k++) {
      const a = k / STRIPS;
      const b = (k + 1) / STRIPS;
      const p00 = lt0.clone().lerp(rt0, a);
      const p01 = lt0.clone().lerp(rt0, b);
      const p10 = lt1.clone().lerp(rt1, a);
      const p11 = lt1.clone().lerp(rt1, b);
      roadPos.push(
        p00.x, p00.y, p00.z, p01.x, p01.y, p01.z,
        p10.x, p10.y, p10.z, p11.x, p11.y, p11.z
      );
      roadNorm.push(
        f0.up.x, f0.up.y, f0.up.z, f0.up.x, f0.up.y, f0.up.z,
        f1.up.x, f1.up.y, f1.up.z, f1.up.x, f1.up.y, f1.up.z
      );
      roadUV.push(a, v0, b, v0, a, v1, b, v1);
      roadIdx.push(rVert, rVert + 1, rVert + 2, rVert + 1, rVert + 3, rVert + 2);
      rVert += 4;
    }

    // Under-deck box (left, bottom, right)
    underPos.push(
      lt0.x, lt0.y, lt0.z, lb0.x, lb0.y, lb0.z, rb0.x, rb0.y, rb0.z, rt0.x, rt0.y, rt0.z,
      lt1.x, lt1.y, lt1.z, lb1.x, lb1.y, lb1.z, rb1.x, rb1.y, rb1.z, rt1.x, rt1.y, rt1.z
    );
    underNorm.push(
      -f0.right.x, -f0.right.y, -f0.right.z, -f0.up.x, -f0.up.y, -f0.up.z,
      -f0.up.x, -f0.up.y, -f0.up.z, f0.right.x, f0.right.y, f0.right.z,
      -f1.right.x, -f1.right.y, -f1.right.z, -f1.up.x, -f1.up.y, -f1.up.z,
      -f1.up.x, -f1.up.y, -f1.up.z, f1.right.x, f1.right.y, f1.right.z
    );
    const a = uVert, b = uVert + 4;
    underIdx.push(
      a, b, a + 1, a + 1, b, b + 1,
      a + 1, b + 1, a + 2, a + 2, b + 1, b + 2,
      a + 2, b + 2, a + 3, a + 3, b + 2, b + 3
    );
    uVert += 8;
  }

  for (let i = 0; i < state.TRACK_SAMPLES; i++) {
    // On multi-street portal courses (Issue #5 Space), NEVER connect road across a portal jump!
    if (numSegs > 1 && (i + 1) % segSize === 0) continue;

    const info0 = getRoadDeckInfo(i / state.TRACK_SAMPLES, course);
    const info1 = getRoadDeckInfo(((i + 1) % state.TRACK_SAMPLES) / state.TRACK_SAMPLES, course);

    if (info0.isSplit || info1.isSplit) {
      const l0 = info0.isSplit ? info0.leftDeck : { min: -halfW, max: 0, elev: 0 };
      const l1 = info1.isSplit ? info1.leftDeck : { min: -halfW, max: 0, elev: 0 };
      const r0 = info0.isSplit ? info0.rightDeck : { min: 0, max: halfW, elev: 0 };
      const r1 = info1.isSplit ? info1.rightDeck : { min: 0, max: halfW, elev: 0 };
      // Leave the canal gap open on the drawbridge fork; the bridge leaves fill it
      const inGap = isInDrawbridgeGap(course, i / state.TRACK_SAMPLES) && isInDrawbridgeGap(course, (i + 1) / state.TRACK_SAMPLES);
      const uA = i / state.TRACK_SAMPLES;
      const uB = ((i + 1) % state.TRACK_SAMPLES) / state.TRACK_SAMPLES;
      const laneGapL = isInRoadGap(course, uA, -1) && isInRoadGap(course, uB, -1);
      const laneGapR = isInRoadGap(course, uA, 1) && isInRoadGap(course, uB, 1);
      if (!inGap && !laneGapL) pushDeckSegment(i, i + 1, l0, l1);
      if (!laneGapR) pushDeckSegment(i, i + 1, r0, r1);
    } else if (!(isInRoadGap(course, i / state.TRACK_SAMPLES) && isInRoadGap(course, ((i + 1) % state.TRACK_SAMPLES) / state.TRACK_SAMPLES))) {
      pushDeckSegment(i, i + 1, info0.leftDeck, info1.leftDeck);
    }
  }

  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadPos, 3));
  roadGeo.setAttribute('normal', new THREE.Float32BufferAttribute(roadNorm, 3));
  roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUV, 2));
  roadGeo.setIndex(roadIdx);
  worldGroup.add(new THREE.Mesh(roadGeo, roadMat));

  const underGeo = new THREE.BufferGeometry();
  underGeo.setAttribute('position', new THREE.Float32BufferAttribute(underPos, 3));
  underGeo.setAttribute('normal', new THREE.Float32BufferAttribute(underNorm, 3));
  underGeo.setIndex(underIdx);
  underGeo.computeVertexNormals();
  worldGroup.add(new THREE.Mesh(underGeo, underMat));
  worldGroup.add(new THREE.Mesh(createNormalInflatedGeometry(underGeo, 0.3), INK_OUTLINE_MAT));

  // Guardrails ONLY along protected (non-open-drop) stretches so open cliffs are visibly clear!
  [-1, 1].forEach((side) => {
    const neonColor = course.halfPipeZones ? 0x80f8ff : (side === -1 ? PALETTE.cyan : PALETTE.crimson);
    const railMat = toonMat(course.halfPipeZones ? 0xd8f6ff : (side === -1 ? 0x1d2b5c : 0x2a1847));
    const neonMat = new THREE.MeshBasicMaterial({ color: neonColor });

    let runPts = [];
    let neonPts = [];

    function flushRailRun() {
      if (runPts.length < 3) {
        runPts = [];
        neonPts = [];
        return;
      }
      const isClosed = runPts.length >= state.TRACK_SAMPLES;
      const railCurve = new THREE.CatmullRomCurve3(runPts, isClosed);
      const segs = Math.max(8, runPts.length);
      const railGeo = new THREE.TubeGeometry(railCurve, segs, 0.44, 6, isClosed);
      worldGroup.add(new THREE.Mesh(railGeo, railMat));
      worldGroup.add(new THREE.Mesh(createNormalInflatedGeometry(railGeo, 0.16), INK_OUTLINE_MAT));

      const neonCurve = new THREE.CatmullRomCurve3(neonPts, isClosed);
      const neonGeo = new THREE.TubeGeometry(neonCurve, segs, 0.18, 5, isClosed);
      worldGroup.add(new THREE.Mesh(neonGeo, neonMat));
      runPts = [];
      neonPts = [];
    }

    // Close the 1-segment guardrail gap at u=0 on non-segmented courses with openDropZones
    let startIdx = 0;
    let allHaveRail = true;
    if (numSegs === 1) {
      for (let k = 0; k < state.TRACK_SAMPLES; k++) {
        const infoK = getRoadDeckInfo(k / state.TRACK_SAMPLES, course);
        const uK = k / state.TRACK_SAMPLES;
        // Same test the rail loop uses, so a run never breaks at u=0 when the opening is elsewhere
        const hr = (side === -1 ? infoK.leftDeck.hasLeftRail : (infoK.rightDeck ? infoK.rightDeck.hasRightRail : infoK.leftDeck.hasRightRail))
          && !(side === -1 && infoK.isSplit && isInDrawbridgeGap(course, uK))
          && !isInRoadGap(course, uK)
          && !(infoK.isSplit && isInRoadGap(course, uK, side));
        if (!hr) { allHaveRail = false; startIdx = (k + 1) % state.TRACK_SAMPLES; break; }
      }
    } else {
      allHaveRail = false;
    }
    const totalIter = (numSegs === 1 && !allHaveRail) ? state.TRACK_SAMPLES + 1 : state.TRACK_SAMPLES;
    for (let step = 0; step < totalIter; step++) {
      const i = (startIdx + step) % state.TRACK_SAMPLES;
      if (numSegs > 1 && i % segSize === 0) flushRailRun();
      const uHere = i / state.TRACK_SAMPLES;
      const info = getRoadDeckInfo(uHere, course);
      const hasRail = (side === -1 ? info.leftDeck.hasLeftRail : (info.rightDeck ? info.rightDeck.hasRightRail : info.leftDeck.hasRightRail))
        && !(side === -1 && info.isSplit && isInDrawbridgeGap(course, uHere))
        && !isInRoadGap(course, uHere)
        && !(info.isSplit && isInRoadGap(course, uHere, side));
      if (hasRail) {
        const f = state.trackFrames[i];
        const latEdge = side === -1 ? info.leftDeck.min - 0.45 : (info.rightDeck ? info.rightDeck.max : info.leftDeck.max) + 0.45;
        const pipeEdge = info.isSplit ? 0 : getHalfPipeProfile(uHere, side * halfW, course).elev;
        const elev = (side === -1 ? info.leftDeck.elev : (info.rightDeck ? info.rightDeck.elev : info.leftDeck.elev)) + pipeEdge;
        const base = f.pos.clone().addScaledVector(f.right, latEdge).addScaledVector(f.up, elev);
        runPts.push(base.clone().addScaledVector(f.up, 0.72));
        neonPts.push(base.clone().addScaledVector(f.up, 1.36));
      } else {
        flushRailRun();
      }
      if (numSegs > 1 && (i + 1) % segSize === 0) flushRailRun();
    }
    flushRailRun();
  });

  buildOpenEdgeHazardStripes(course);

  // PURE FLOATING Split-Track Arrow Signs high overhead — ZERO vertical bars, posts, or physical barriers!
  course.splits.forEach((sp) => {
    if (course.segments) return; // Space streets already have dedicated Choice Portal Gates!
    const signU = ((sp.start - 0.010) % 1 + 1) % 1;
    const sf = sampleTrack(signU);
    const signGroup = new THREE.Group();
    signGroup.position.copy(sf.pos).addScaledVector(sf.up, 14.2);
    signGroup.quaternion.copy(makeTrackQuaternion(sf));

    const board = new THREE.Mesh(
      new THREE.BoxGeometry(11.5, 4.6, 0.7),
      [
        toonMat(PALETTE.ink), toonMat(PALETTE.ink),
        toonMat(PALETTE.yellow), toonMat(PALETTE.yellow),
        new THREE.MeshBasicMaterial({ map: splitSignTex }),
        new THREE.MeshBasicMaterial({ map: splitSignTex })
      ]
    );
    attachInkOutline(board, 0.16);
    // Subtle floating neon holo-border underneath — zero physical collision!
    const holoStrip = new THREE.Mesh(
      new THREE.BoxGeometry(11.8, 0.28, 0.9),
      new THREE.MeshBasicMaterial({ color: PALETTE.cyan })
    );
    holoStrip.position.y = -2.55;
    signGroup.add(board, holoStrip);
    worldGroup.add(signGroup);
  });

  // Helper: never place heavy arches/bars anywhere near a split fork entrance or exit!
  function isNearAnySplit(u) {
    for (const sp of course.splits) {
      if (u >= sp.start - 0.032 && u <= sp.end + 0.032) return true;
    }
    return false;
  }

  // Helper: keep periodic neon arches clear of hydro-tunnels, jump ramps/decks, shortcut portals, lightning gates & vertical loops!
  function isNearCourseFeature(u, f) {
    if (f && f.up.y < 0.72) return true;
    if (course.crossoverJumps) {
      for (const j of course.crossoverJumps) {
        if (u >= j.takeoffU - 0.02 && u <= j.landU + 0.03) return true;
        // ...and the road passing underneath the gap
        if (f) {
          const g = sampleTrack((j.gapStart + j.gapEnd) / 2).pos;
          if (Math.hypot(f.pos.x - g.x, f.pos.z - g.z) < 45) return true;
        }
      }
    }
    if (course.hydroTunnels) {
      for (const tun of course.hydroTunnels) {
        if (u >= tun.start - 0.015 && u <= tun.end + 0.015) return true;
      }
    }
    if (course.jumpDecks) {
      for (const jd of course.jumpDecks) {
        if (u >= jd.entryU - 0.025 && u <= jd.exitU + 0.025) return true;
      }
    }
    if (course.shortcut) {
      for (const pu of [course.shortcut.entryU, course.shortcut.exitU]) {
        let du = Math.abs(u - pu);
        if (du > 0.5) du = 1 - du;
        if (du < 0.020) return true;
      }
    }
    if (course.lightningGates) {
      for (const lg of course.lightningGates) {
        let du = Math.abs(u - lg.u);
        if (du > 0.5) du = 1 - du;
        if (du < 0.012) return true;
      }
    }
    if (course.corkscrewTwistZones) {
      for (const tw of course.corkscrewTwistZones) {
        if (u >= tw.start - 0.015 && u <= tw.end + 0.015) return true;
      }
    }
    // Monorail Junction: no arches under the elevated train beam
    if (course.monorail && u >= course.monorail.startU - 0.02 && u <= course.monorail.endU + 0.02) return true;
    // Updraft Canyon: keep arches (and their rock) well clear of every flight arc
    if (course.thermals) {
      for (const th of course.thermals) {
        let d = u - th.u;
        if (d < -0.5) d += 1;
        if (d > 0.5) d -= 1;
        if (d >= -0.02 && d <= th.spanU + 0.02) return true;
      }
    }
    if (course.orbitalStrikes) {
      for (const os of course.orbitalStrikes) {
        let du = Math.abs(u - os.u);
        if (du > 0.5) du = 1 - du;
        if (du < 0.015) return true;
      }
    }
    if (course.battleSweeps) {
      for (const bs of course.battleSweeps) {
        let du = Math.abs(u - bs.u);
        if (du > 0.5) du = 1 - du;
        if (du < 0.015) return true;
      }
    }
    return false;
  }

  // Support Pylons (skipping any spot with a lower track directly beneath an overpass!) & Theme Arches
  const pylonGeo = new THREE.BoxGeometry(3.4, 118, 3.4);
  const pylonMat = toonMat(
    course.theme === 'phantom' ? 0x240b4d : (course.theme === 'fortress' ? 0x102a54 : 0x141d3c)
  );
  const archRingMat = toonMat(
    course.theme === 'phantom' ? 0x311066 : (course.theme === 'fortress' ? 0x174475 : 0x1f2d5e)
  );
  const neonYellowMat = new THREE.MeshBasicMaterial({ color: PALETTE.yellow });
  const neonCyanMat = new THREE.MeshBasicMaterial({ color: PALETTE.cyan });
  const neonMagentaMat = new THREE.MeshBasicMaterial({ color: 0xff00a8 });
  const neonEmeraldMat = new THREE.MeshBasicMaterial({ color: PALETTE.emerald });

  function hasLowerTrackBeneath(sampleIdx, worldPt) {
    for (let j = 0; j < state.TRACK_SAMPLES; j += 4) {
      let diff = Math.abs(j - sampleIdx);
      if (diff > state.TRACK_SAMPLES * 0.5) diff = state.TRACK_SAMPLES - diff;
      if (diff < 22) continue;
      const other = state.trackFrames[j].pos;
      if (other.y < worldPt.y - 4 && Math.hypot(other.x - worldPt.x, other.z - worldPt.z) < 34) {
        return true;
      }
    }
    return false;
  }

  for (let i = 0; i < state.TRACK_SAMPLES; i += 16) {
    const uNow = i / state.TRACK_SAMPLES;
    const f = state.trackFrames[i];
    const info = getRoadDeckInfo(uNow, course);

    // Space/Oa/Watchtower/GP4 float freely; never put concrete pillars under vertical loops!
    // On a slope a flat-topped pylon's top corner would poke up through the road: sink it by that much
    const slopeDrop = 2.4 * Math.abs(f.tan.y) / Math.max(0.2, Math.hypot(f.tan.x, f.tan.z)) + 0.3;
    const skipPylons = ['space', 'oa', 'watchtower', 'blackhole', 'asteroids', 'wormhole', 'starbattle', 'maelstrom', 'foundry'].includes(course.theme) || f.up.y < 0.72;
    if (!skipPylons && !hasLowerTrackBeneath(i, f.pos)) {
      if (info.isSplit) {
        [info.leftDeck, info.rightDeck].forEach((dk) => {
          const p = new THREE.Mesh(pylonGeo, pylonMat);
          p.position.copy(f.pos).addScaledVector(f.right, dk.center).add(new THREE.Vector3(0, -60 - slopeDrop + dk.elev, 0));
          p.lookAt(p.position.clone().add(new THREE.Vector3(f.tan.x, 0, f.tan.z))); // stay vertical
          attachInkOutline(p, 0.22);
          worldGroup.add(p);
        });
      } else {
        const pylon = new THREE.Mesh(pylonGeo, pylonMat);
        pylon.position.copy(f.pos).add(new THREE.Vector3(0, -60 - slopeDrop, 0));
        pylon.lookAt(pylon.position.clone().add(new THREE.Vector3(f.tan.x, 0, f.tan.z))); // stay vertical
        attachInkOutline(pylon, 0.22);
        worldGroup.add(pylon);
      }
    }

    // Periodic Neon Arches ONLY on clean non-split, non-feature stretches (NEVER blocking splits, ramps, tunnels, portals, wormhole rings, or loops!)
    if (course.theme !== 'space' && course.theme !== 'wormhole' && course.theme !== 'maelstrom' && i % 32 === 0 && i !== 0 && !info.isSplit && !isNearAnySplit(uNow) && !isNearCourseFeature(uNow, f)) {
      const archGroup = new THREE.Group();
      archGroup.position.copy(f.pos);
      archGroup.quaternion.copy(makeTrackQuaternion(f));

      if (course.theme === 'phantom') {
        // Giant Cosmic Dimensional Ring Portal Archway!
        const ringPortal = new THREE.Mesh(
          new THREE.TorusGeometry(halfW + 1.8, 0.85, 8, 28, Math.PI),
          toonMat(0x280c57)
        );
        ringPortal.position.set(0, 1.0, 0);
        attachInkOutline(ringPortal, 0.16, [1.02, 1.02, 1.25]);
        archGroup.add(ringPortal);

        const innerGlow = new THREE.Mesh(
          new THREE.TorusGeometry(halfW + 0.7, 0.34, 6, 28, Math.PI),
          i % 64 === 0 ? neonMagentaMat : neonEmeraldMat
        );
        innerGlow.position.set(0, 1.0, 0);
        archGroup.add(innerGlow);
      } else if (course.theme === 'fortress') {
        const shardGeo = new THREE.ConeGeometry(1.7, 15.5, 5);
        [-1, 1].forEach((side) => {
          const shard = new THREE.Mesh(shardGeo, toonMat(PALETTE.cyan, { emissive: 0x005577, emissiveIntensity: 0.45 }));
          shard.position.set(side * (halfW + 1.8), 7.2, 0);
          shard.rotation.z = side * 0.24;
          attachInkOutline(shard, 0.16);
          archGroup.add(shard);
        });
        const crystalBeam = new THREE.Mesh(
          new THREE.OctahedronGeometry(2.2, 0),
          new THREE.MeshBasicMaterial({ color: PALETTE.yellow })
        );
        crystalBeam.position.set(0, 14.5, 0);
        crystalBeam.scale.set(1.8, 0.9, 0.9);
        attachInkOutline(crystalBeam, 0.14);
        archGroup.add(crystalBeam);
      } else if (course.theme === 'storm') {
        // Old stone gateposts with a lintel and a swinging storm lantern
        const stone = toonMat(0xb8b2a6);
        [-1, 1].forEach((side) => {
          const pillar = new THREE.Mesh(new THREE.BoxGeometry(2.2, 11.5, 2.2), stone);
          pillar.position.set(side * (halfW + 1.6), 5.75, 0);
          attachInkOutline(pillar, 0.14);
          archGroup.add(pillar);
        });
        const lintel = new THREE.Mesh(new THREE.BoxGeometry(course.width + 5.4, 1.6, 2.4), stone);
        lintel.position.set(0, 12.2, 0);
        attachInkOutline(lintel, 0.14);
        const lantern = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.6, 1.1), new THREE.MeshBasicMaterial({ color: 0xffc46b }));
        lantern.position.set(0, 10.4, 0);
        archGroup.add(lintel, lantern);
        // Finish the gate: dark cap stones, a painted sign board on both faces and a lantern glow
        const capMat = toonMat(0x6d6a73);
        [-1, 1].forEach((side) => {
          const cap = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.8, 2.8), capMat);
          cap.position.set(side * (halfW + 1.6), 13.4, 0);
          attachInkOutline(cap, 0.1);
          archGroup.add(cap);
        });
        const boardMat = new THREE.MeshBasicMaterial({ map: getStormSignTexture() });
        [1, -1].forEach((face) => {
          const board = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(18, course.width * 0.62), 2.1), boardMat);
          board.position.set(0, 12.2, face * 1.22);
          if (face < 0) board.rotation.y = Math.PI;
          archGroup.add(board);
        });
        const glow = new THREE.Mesh(new THREE.SphereGeometry(1.6, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffb74d, transparent: true, opacity: 0.35, depthWrite: false }));
        glow.position.set(0, 10.4, 0);
        archGroup.add(glow);
      } else if (course.theme === 'retro') {
        // Space-age parabolic arch: white sweep with a teal racing stripe and tangerine tips
        const whiteMat = toonMat(0xf5f7fa);
        const tealMat = toonMat(0x26c6da);
        const span = halfW + 2.2;
        const sweep = new THREE.Mesh(new THREE.TorusGeometry(span, 0.75, 8, 30, Math.PI), whiteMat);
        sweep.position.set(0, 0.2, 0);
        sweep.scale.set(1, 0.85, 1);
        attachInkOutline(sweep, 0.12);
        const stripe = new THREE.Mesh(new THREE.TorusGeometry(span, 0.3, 6, 30, Math.PI), tealMat);
        stripe.position.set(0, 0.2, 0.62);
        stripe.scale.set(1, 0.85, 1);
        archGroup.add(sweep, stripe);
        [-1, 1].forEach((side) => {
          const tip = new THREE.Mesh(new THREE.SphereGeometry(1.1, 12, 8), toonMat(0xff8a3d));
          tip.position.set(side * span, 0.6, 0);
          archGroup.add(tip);
        });
      } else if (course.theme === 'carnival') {
        // Candy-striped poles strung with bulbs that flash on the beat
        const poleMat = toonMat(0xffffff, { map: getCarnivalStripeTexture('#ff1744', '#fff4d6', 6) });
        [-1, 1].forEach((side) => {
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.5, 12.5, 10), poleMat);
          pole.position.set(side * (halfW + 1.1), 6.2, 0);
          attachInkOutline(pole, 0.1);
          archGroup.add(pole);
          const topper = new THREE.Mesh(new THREE.SphereGeometry(0.9, 10, 8), beatLightMat(0xffd54f));
          topper.position.set(side * (halfW + 1.1), 12.8, 0);
          archGroup.add(topper);
        });
        const colors = [0xff4fa0, 0xffd54f, 0x00e5ff, 0x76ff03];
        const span = halfW + 1.1;
        for (let k = 0; k <= 12; k++) {
          const x = -span + (2 * span * k) / 12;
          const sag = (1 - (x / span) ** 2) * 2.6;
          const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.55, 8, 6), beatLightMat(colors[k % colors.length]));
          bulb.position.set(x, 12.2 - sag, 0);
          archGroup.add(bulb);
        }
      } else if (course.theme === 'canyon') {
        // Natural sandstone arch: a weathered rock bow over the road, banded in reds and ochres
        const rockMats = [toonMat(0xb5532f), toonMat(0xd9783f), toonMat(0x8f3f26)];
        const archR = halfW + 4.5;
        for (let k = 0; k < 3; k++) {
          const band = new THREE.Mesh(new THREE.TorusGeometry(archR - k * 1.3, 1.6 - k * 0.25, 7, 26, Math.PI), rockMats[k]);
          band.position.set(0, 0.5, k * 0.9 - 0.9);
          band.scale.set(1, 0.72 + k * 0.04, 1.3);
          attachInkOutline(band, 0.12);
          archGroup.add(band);
        }
        [-1, 1].forEach((side) => {
          const foot = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.6, 4, 7), rockMats[2]);
          foot.position.set(side * (archR - 0.6), 1.5, 0);
          archGroup.add(foot);
        });
      } else if (course.theme === 'harbour') {
        // Wrought-iron quay arch strung with warm lanterns
        const ironMat = toonMat(0x232331);
        const lanternMat = new THREE.MeshBasicMaterial({ color: 0xffc46b });
        [-1, 1].forEach((side) => {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.6, 12.5, 8), ironMat);
          post.position.set(side * (halfW + 1.1), 6.2, 0);
          attachInkOutline(post, 0.12);
          archGroup.add(post);
        });
        const span = new THREE.Mesh(new THREE.TorusGeometry(halfW + 1.1, 0.4, 6, 24, Math.PI), ironMat);
        span.position.set(0, 12.2, 0);
        span.scale.set(1, 0.22, 1);
        attachInkOutline(span, 0.12);
        archGroup.add(span);
        for (let k = 0; k < 7; k++) {
          const t = (k + 0.5) / 7;
          const x = (t - 0.5) * 2 * (halfW + 1.1);
          const sag = Math.sqrt(Math.max(0, 1 - (x / (halfW + 1.1)) ** 2)) * (halfW + 1.1) * 0.22;
          const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.75, 8, 6), lanternMat);
          lantern.position.set(x, 12.2 + sag - 1.4, 0);
          archGroup.add(lantern);
        }
      } else {
        const postGeo = new THREE.BoxGeometry(1.1, 12.5, 1.4);
        [-1, 1].forEach((side) => {
          const post = new THREE.Mesh(postGeo, archRingMat);
          post.position.set(side * (halfW + 1.1), 6.2, 0);
          attachInkOutline(post, 0.14);
          archGroup.add(post);

          const lamp = new THREE.Mesh(
            new THREE.BoxGeometry(0.45, 9.5, 0.45),
            i % 64 === 0 ? neonCyanMat : neonYellowMat
          );
          lamp.position.set(side * (halfW + 0.52), 6.2, 0);
          archGroup.add(lamp);
        });
        const beam = new THREE.Mesh(
          new THREE.BoxGeometry(course.width + 3.6, 1.3, 1.5),
          archRingMat
        );
        beam.position.set(0, 12.4, 0);
        attachInkOutline(beam, 0.14);
        archGroup.add(beam);

        const topNeon = new THREE.Mesh(
          new THREE.BoxGeometry(course.width + 1.4, 0.35, 0.45),
          i % 64 === 0 ? neonYellowMat : neonCyanMat
        );
        topNeon.position.set(0, 11.75, 0);
        archGroup.add(topNeon);
      }
      worldGroup.add(archGroup);
    }
  }

  // Build SPACE CHOICE PORTAL GATES at every floating street boundary on Issue #5!
  if (course.segments && course.segments.length > 1) {
    const segCount = course.segments.length;
    for (let sIdx = 0; sIdx < segCount; sIdx++) {
      const endIdx = (sIdx + 1) * segSize - 2;
      const startIdx = sIdx * segSize + 1;
      const endU = endIdx / state.TRACK_SAMPLES;
      const startU = startIdx / state.TRACK_SAMPLES;
      const fEnd = state.trackFrames[endIdx];
      const fStart = state.trackFrames[startIdx];
      const endInfo = getRoadDeckInfo(endU, course);
      const startInfo = getRoadDeckInfo(startU, course);

      // DEPARTURE CHOICE PORTAL(S) at the end of this floating cosmic street!
      if (sIdx === segCount - 1) {
        // Street 3 -> Full-width Homegate Lap Warp back to Street 0 (legs flush at highway outer edges!)
        const gate = createPortalGateMesh(PALETTE.yellow, PALETTE.cyan, portalLabelHomeTex, halfW - 0.8);
        gate.position.copy(fEnd.pos);
        gate.quaternion.copy(makeTrackQuaternion(fEnd));
        worldGroup.add(gate);
      } else if (endInfo.isSplit && endInfo.rightDeck) {
        // Split cosmic streets: EACH floating branch ends in a glowing full-deck Warp Portal!
        const lblL = sIdx === 1 ? portalLabelWarpATex : (sIdx === 2 ? portalLabelSuperATex : portalLabelLeftTex);
        const lblR = sIdx === 1 ? portalLabelWarpBTex : (sIdx === 2 ? portalLabelSuperBTex : portalLabelRightTex);
        const colL = sIdx === 1 ? 0xff00a8 : PALETTE.cyan;
        const colR = sIdx === 1 ? PALETTE.emerald : PALETTE.yellow;
        [
          { dk: endInfo.leftDeck, col: colL, acc: PALETTE.cyan, lbl: lblL },
          { dk: endInfo.rightDeck, col: colR, acc: PALETTE.yellow, lbl: lblR }
        ].forEach(({ dk, col, acc, lbl }) => {
          const dkHalfW = (dk.max - dk.min) * 0.5;
          const gate = createPortalGateMesh(col, acc, lbl, Math.max(5.8, dkHalfW - 0.8));
          gate.position.copy(fEnd.pos).addScaledVector(fEnd.right, dk.center).addScaledVector(fEnd.up, dk.elev);
          gate.quaternion.copy(makeTrackQuaternion(fEnd));
          worldGroup.add(gate);
        });
      } else {
        // Merged street end -> TWIN SIDE-BY-SIDE CHOICE PORTALS spanning full highway width with collidable center divider!
        const lblL = sIdx === 1 ? portalLabelWarpATex : (sIdx === 2 ? portalLabelSuperATex : portalLabelLeftTex);
        const lblR = sIdx === 1 ? portalLabelWarpBTex : (sIdx === 2 ? portalLabelSuperBTex : portalLabelRightTex);
        const colL = sIdx === 1 ? 0xff00a8 : PALETTE.cyan;
        const colR = sIdx === 1 ? PALETTE.emerald : PALETTE.yellow;
        const twinR = (halfW - 1.5) * 0.5; // ~6.25m -> outer legs at ±13.6 (at road edge), inner legs at ±1.1!
        const twinLat = twinR + 1.1;       // ±7.35m

        const leftGate = createPortalGateMesh(colL, PALETTE.yellow, lblL, twinR);
        leftGate.position.copy(fEnd.pos).addScaledVector(fEnd.right, -twinLat);
        leftGate.quaternion.copy(makeTrackQuaternion(fEnd));
        worldGroup.add(leftGate);

        const rightGate = createPortalGateMesh(colR, 0xff00a8, lblR, twinR);
        rightGate.position.copy(fEnd.pos).addScaledVector(fEnd.right, twinLat);
        rightGate.quaternion.copy(makeTrackQuaternion(fEnd));
        worldGroup.add(rightGate);

        // Register solid center divider pylon so cars deflect cleanly into either portal instead of clipping through!
        state.portalDividers.push({ u: endU, lat: 0, halfW: 1.55, halfU: 0.0022 });
      }

      // ARRIVAL PORTAL RINGS at the start of this floating cosmic street!
      if (startInfo.isSplit && startInfo.rightDeck) {
        [
          { dk: startInfo.leftDeck, col: PALETTE.cyan, acc: PALETTE.yellow },
          { dk: startInfo.rightDeck, col: PALETTE.yellow, acc: 0xff00a8 }
        ].forEach(({ dk, col, acc }) => {
          const dkHalfW = (dk.max - dk.min) * 0.5;
          const arr = createPortalGateMesh(col, acc, null, Math.max(5.8, dkHalfW - 0.8));
          arr.position.copy(fStart.pos).addScaledVector(fStart.right, dk.center).addScaledVector(fStart.up, dk.elev);
          arr.quaternion.copy(makeTrackQuaternion(fStart));
          worldGroup.add(arr);
        });
      } else {
        // Full-width arrival portal arch spanning road edges (cars ALWAYS emerge cleanly inside!)
        if (sIdx > 0 || (course.finishU && course.finishU > 0.02)) {
          const arr = createPortalGateMesh(sIdx === 0 ? PALETTE.yellow : PALETTE.cyan, PALETTE.cyan, null, halfW - 0.9);
          arr.position.copy(fStart.pos);
          arr.quaternion.copy(makeTrackQuaternion(fStart));
          worldGroup.add(arr);
        }
      }
    }
  }

  // Build SHORTCUT TRACKS (supports Issue #3 Portal Shortcut AND Issue #15 Wormhole Multi-Side-Road Shortcuts!)
  state.shortcutTracks = [];
  const allShortcutDefs = [];
  if (course.shortcut) allShortcutDefs.push({ ...course.shortcut, mode: 'portal' });
  if (course.shortcuts && course.shortcuts.length) {
    course.shortcuts.forEach((sc) => allShortcutDefs.push({ mode: 'sideroad', ...sc }));
  }

  if (allShortcutDefs.length) {
    const edgeStripMats = new THREE.MeshBasicMaterial({ color: PALETTE.emerald });
    const goldStripMat = new THREE.MeshBasicMaterial({ color: PALETTE.yellow });

    allShortcutDefs.forEach((sc, scNum) => {
      const scW = sc.width || SHORTCUT_WIDTH;
      const scHalfW = scW * 0.5;
      const fA = sampleTrack(sc.entryU);
      const fB = sampleTrack(sc.exitU);
      let scCurve;

      if (sc.mode === 'portal') {
        const pLat = sc.portalLat !== undefined ? sc.portalLat : 7.5;
        const scOffset = sc.offset !== undefined ? sc.offset : 34;
        // Place Glowing Dimensional Shortcut Portal Gates on Main Highway at BOTH ends!
        [
          { frame: fA, lat: pLat },
          { frame: fB, lat: pLat }
        ].forEach(({ frame, lat }) => {
          const gate = createPortalGateMesh(PALETTE.emerald, PALETTE.cyan, portalLabelShortcutTex, 4.9);
          gate.position.copy(frame.pos).addScaledVector(frame.right, lat);
          gate.quaternion.copy(makeTrackQuaternion(frame));
          worldGroup.add(gate);
        });
        const pA = fA.pos.clone().addScaledVector(fA.right, halfW + scOffset).addScaledVector(fA.up, 3.0);
        const pB = fB.pos.clone().addScaledVector(fB.right, halfW + scOffset).addScaledVector(fB.up, 3.0);
        const pMid = pA.clone().lerp(pB, 0.5).add(new THREE.Vector3(0, 4.0, 0));
        scCurve = new THREE.QuadraticBezierCurve3(pA, pMid, pB);
      } else {
        // Flush Skinnier Side-Road Shortcut branching seamlessly off the side of the main highway!
        const side = sc.side || 1;
        const pA = fA.pos.clone().addScaledVector(fA.right, side * (halfW + scHalfW * 0.55));
        const pB = fB.pos.clone().addScaledVector(fB.right, side * (halfW + scHalfW * 0.55));
        const fMid = sampleTrack((sc.entryU + sc.exitU) * 0.5);
        const pMid = pA.clone().lerp(pB, 0.5);
        const toMid = pMid.clone().sub(fMid.pos);
        const latProj = toMid.dot(fMid.right);
        const minClearLat = halfW + scHalfW + 14.5;
        if (latProj * side < minClearLat) {
          pMid.addScaledVector(fMid.right, side * (minClearLat - latProj * side));
        }
        pMid.y += 1.0;
        scCurve = new THREE.QuadraticBezierCurve3(pA, pMid, pB);

        // Pure Floating Overhead Comic Side-Road Sign at the off-ramp (ZERO vertical posts!)
        const signG = new THREE.Group();
        signG.position.copy(fA.pos).addScaledVector(fA.right, side * (halfW + 2.5)).addScaledVector(fA.up, 10.5);
        signG.quaternion.copy(makeTrackQuaternion(fA));
        const board = new THREE.Mesh(
          new THREE.BoxGeometry(10.2, 2.7, 0.5),
          [
            toonMat(PALETTE.ink), toonMat(PALETTE.ink),
            toonMat(PALETTE.emerald), toonMat(PALETTE.emerald),
            new THREE.MeshBasicMaterial({ map: portalLabelShortcutTex }),
            new THREE.MeshBasicMaterial({ map: portalLabelShortcutTex })
          ]
        );
        attachInkOutline(board, 0.12);
        signG.add(board);
        worldGroup.add(signG);

        // Glowing Entry Arch Halo framing the skinny side road entrance!
        const entryHalo = new THREE.Group();
        entryHalo.position.copy(pA);
        entryHalo.quaternion.copy(makeTrackQuaternion(fA));
        const arc = new THREE.Mesh(new THREE.TorusGeometry(scHalfW + 0.8, 0.35, 6, 20, Math.PI), edgeStripMats);
        arc.position.y = 0.5;
        entryHalo.add(arc);
        worldGroup.add(entryHalo);
      }

      const scLen = scCurve.getLength();
      const SC_SAMPLES = sc.mode === 'portal' ? 72 : 56;
      const scDepth = 1.9;
      const frames = [];
      const scPos = [], scNorm = [], scUV = [], scIdx = [];
      const scuPos = [], scuNorm = [], scuIdx = [];

      const rawScPts = [], rawScTans = [];
      for (let i = 0; i <= SC_SAMPLES; i++) {
        const t = i / SC_SAMPLES;
        rawScPts.push(scCurve.getPointAt(t));
        rawScTans.push(scCurve.getTangentAt(t).normalize());
      }
      const scSegLen = scLen / SC_SAMPLES;
      for (let i = 0; i <= SC_SAMPLES; i++) {
        const tFrac = i / SC_SAMPLES;
        const pos = rawScPts[i];
        const tan = rawScTans[i];
        let right = new THREE.Vector3().crossVectors(tan, worldUp).normalize();
        let up = new THREE.Vector3().crossVectors(right, tan).normalize();
        if (sc.mode === 'sideroad') {
          // Blend bank smoothly into the main road frame at entry & exit for a seamless zero-step ramp!
          if (tFrac < 0.14) {
            const w = smoothstep01(1 - tFrac / 0.14);
            up.lerp(fA.up, w).normalize();
            right.crossVectors(tan, up).normalize();
            up.crossVectors(right, tan).normalize();
          } else if (tFrac > 0.86) {
            const w = smoothstep01((tFrac - 0.86) / 0.14);
            up.lerp(fB.up, w).normalize();
            right.crossVectors(tan, up).normalize();
            up.crossVectors(right, tan).normalize();
          }
        }
        const tPrev = rawScTans[Math.max(0, i - 1)];
        const tNext = rawScTans[Math.min(SC_SAMPLES, i + 1)];
        const curv = new THREE.Vector3().subVectors(tNext, tPrev).dot(right) / (2 * scSegLen);
        frames.push({ pos, tan, right, up, curvature: curv });

        const lt = pos.clone().addScaledVector(right, -scHalfW);
        const rt = pos.clone().addScaledVector(right, scHalfW);
        const lb = lt.clone().addScaledVector(up, -scDepth);
        const rb = rt.clone().addScaledVector(up, -scDepth);

        scPos.push(lt.x, lt.y, lt.z, rt.x, rt.y, rt.z);
        scNorm.push(up.x, up.y, up.z, up.x, up.y, up.z);
        scUV.push(0, (i / SC_SAMPLES) * 0.24, 1, (i / SC_SAMPLES) * 0.24);

        scuPos.push(lt.x, lt.y, lt.z, lb.x, lb.y, lb.z, rb.x, rb.y, rb.z, rt.x, rt.y, rt.z);
        scuNorm.push(
          -right.x, -right.y, -right.z, -up.x, -up.y, -up.z,
          -up.x, -up.y, -up.z, right.x, right.y, right.z
        );

        if (i < SC_SAMPLES) {
          const r0 = i * 2, r1 = (i + 1) * 2;
          scIdx.push(r0, r0 + 1, r1, r0 + 1, r1 + 1, r1);
          const u0 = i * 4, u1 = (i + 1) * 4;
          scuIdx.push(
            u0, u1, u0 + 1, u0 + 1, u1, u1 + 1,
            u0 + 1, u1 + 1, u0 + 2, u0 + 2, u1 + 1, u1 + 2,
            u0 + 2, u1 + 2, u0 + 3, u0 + 3, u1 + 2, u1 + 3
          );
        }
      }

      const scRoadGeo = new THREE.BufferGeometry();
      scRoadGeo.setAttribute('position', new THREE.Float32BufferAttribute(scPos, 3));
      scRoadGeo.setAttribute('normal', new THREE.Float32BufferAttribute(scNorm, 3));
      scRoadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(scUV, 2));
      scRoadGeo.setIndex(scIdx);
      worldGroup.add(new THREE.Mesh(scRoadGeo, roadMat));

      [-scHalfW + 0.22, scHalfW - 0.22].forEach((edgeLat, ei) => {
        const edgePts = frames.map((sf) => sf.pos.clone().addScaledVector(sf.right, edgeLat).addScaledVector(sf.up, 0.14));
        const edgeCurve = new THREE.CatmullRomCurve3(edgePts);
        const edgeMesh = new THREE.Mesh(
          new THREE.TubeGeometry(edgeCurve, 40, 0.24, 5, false),
          (sc.mode === 'sideroad' && ei === 1) ? goldStripMat : edgeStripMats
        );
        worldGroup.add(edgeMesh);
      });

      const scUnderGeo = new THREE.BufferGeometry();
      scUnderGeo.setAttribute('position', new THREE.Float32BufferAttribute(scuPos, 3));
      scUnderGeo.setAttribute('normal', new THREE.Float32BufferAttribute(scuNorm, 3));
      scUnderGeo.setIndex(scuIdx);
      scUnderGeo.computeVertexNormals();
      worldGroup.add(new THREE.Mesh(scUnderGeo, toonMat(sc.mode === 'sideroad' ? 0x00c853 : PALETTE.emerald)));
      worldGroup.add(new THREE.Mesh(createNormalInflatedGeometry(scUnderGeo, 0.24), INK_OUTLINE_MAT));

      if (sc.mode === 'portal') {
        [frames[0], frames[frames.length - 1]].forEach((sfEnd) => {
          const scGate = createPortalGateMesh(PALETTE.cyan, PALETTE.emerald, null, 5.4);
          scGate.position.copy(sfEnd.pos);
          scGate.quaternion.copy(makeTrackQuaternion(sfEnd));
          worldGroup.add(scGate);
        });
      }

      state.shortcutTracks.push({
        idx: scNum,
        def: sc,
        mode: sc.mode,
        width: scW,
        length: scLen,
        frames,
        boostPads: []
      });
    });
  }

  // Grand Start / Finish Checkered Comic Gantry at course.finishU (0 by default; 0.095 on Galactic Warpway!)
  const finishU = course.finishU || 0;
  const sf = sampleTrack(finishU);
  const gantry = new THREE.Group();
  gantry.position.copy(sf.pos);
  gantry.quaternion.copy(makeTrackQuaternion(sf));

  const towerGeo = new THREE.BoxGeometry(2.8, 17.5, 2.8);
  const towerMat = toonMat(course.theme === 'fortress' || course.theme === 'atlantis' ? PALETTE.cyan : (course.theme === 'oa' ? PALETTE.emerald : PALETTE.crimson));
  [-1, 1].forEach((side) => {
    const t = new THREE.Mesh(towerGeo, towerMat);
    t.position.set(side * (halfW + 1.9), 8.5, 0);
    attachInkOutline(t, 0.18);
    gantry.add(t);

    const cap = new THREE.Mesh(new THREE.ConeGeometry(2.0, 4.8, 4), toonMat(PALETTE.yellow));
    cap.position.set(side * (halfW + 1.9), 19.2, 0);
    cap.rotation.y = Math.PI / 4;
    attachInkOutline(cap, 0.15);
    gantry.add(cap);
  });

  if (state.currentBannerTex) {
    state.currentBannerTex.dispose();
    state.currentBannerTex = null;
  }
  const bannerTex = createStartBannerTexture(course.bannerTitle);
  state.currentBannerTex = bannerTex;
  const bannerBox = new THREE.Mesh(
    new THREE.BoxGeometry(course.width + 4.8, 4.8, 1.2),
    [
      toonMat(PALETTE.ink), toonMat(PALETTE.ink),
      toonMat(PALETTE.yellow), toonMat(PALETTE.yellow),
      new THREE.MeshBasicMaterial({ map: bannerTex }),
      new THREE.MeshBasicMaterial({ map: bannerTex })
    ]
  );
  bannerBox.position.set(0, 14.2, 0);
  attachInkOutline(bannerBox, 0.18);
  gantry.add(bannerBox);

  const startStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(course.width - 1.2, 4.6),
    new THREE.MeshBasicMaterial({ map: checkeredStripTex, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
  );
  startStrip.rotation.x = -Math.PI / 2;
  startStrip.position.set(0, 0.11, 0);
  gantry.add(startStrip);

  worldGroup.add(gantry);
}

// Build Signature Interactive Course Features (Hydro-Tubes, Currents, Jump Ramps, Lava Geysers, Lightning Gates, Hard-Light Bridges!)


export function sampleJumpDeckFrame(deckIdx, t) {
  const jd = state.courseFeatures.jumpDecks[deckIdx];
  if (!jd || !jd.frames || jd.frames.length < 2) return sampleDirectedTrack(0, 1);
  const clamped = THREE.MathUtils.clamp(t, 0, 1);
  const maxI = jd.frames.length - 1;
  const fIdx = clamped * maxI;
  const i0 = Math.min(maxI - 1, Math.floor(fIdx));
  const i1 = i0 + 1;
  const frac = fIdx - i0;
  const a = jd.frames[i0];
  const b = jd.frames[i1];
  const pos = new THREE.Vector3().lerpVectors(a.pos, b.pos, frac);
  const tan = new THREE.Vector3().lerpVectors(a.tan, b.tan, frac).normalize();
  const right = new THREE.Vector3().lerpVectors(a.right, b.right, frac).normalize();
  const up = new THREE.Vector3().crossVectors(right, tan).normalize();
  const curvature = THREE.MathUtils.lerp(a.curvature, b.curvature, frac);
  return { pos, tan, right, up, curvature };
}

export function sampleShortcutFrame(t, dir = 1, scIdx = 0) {
  const scTrack = state.shortcutTracks[scIdx] || state.shortcutTracks[0];
  const frames = scTrack ? scTrack.frames : [];
  if (!frames || frames.length < 2) return sampleDirectedTrack(0, dir);
  const clamped = THREE.MathUtils.clamp(t, 0, 1);
  const maxI = frames.length - 1;
  const fIdx = clamped * maxI;
  const i0 = Math.min(maxI - 1, Math.floor(fIdx));
  const i1 = i0 + 1;
  const frac = fIdx - i0;
  const a = frames[i0];
  const b = frames[i1];
  const pos = new THREE.Vector3().lerpVectors(a.pos, b.pos, frac);
  const tan = new THREE.Vector3().lerpVectors(a.tan, b.tan, frac).normalize();
  const right = new THREE.Vector3().lerpVectors(a.right, b.right, frac).normalize();
  const up = new THREE.Vector3().crossVectors(right, tan).normalize();
  const curvature = THREE.MathUtils.lerp(a.curvature, b.curvature, frac);
  if (dir < 0) {
    return { pos, tan: tan.negate(), right: right.negate(), up, curvature: -curvature };
  }
  return { pos, tan, right, up, curvature };
}


/** Road surface height (along f.up) at track position u, lateral lat: split deck + half-pipe. */
export function roadSurfaceElev(course, u, lat) {
  const info = getRoadDeckInfo(u, course);
  if (info.isSplit && info.rightDeck) return lat >= 0 ? info.rightDeck.elev : info.leftDeck.elev;
  return info.leftDeck.elev + getHalfPipeProfile(u, lat, course).elev;
}

/**
 * A decal that follows the road: banking, crests, split-deck height and half-pipe curve.
 * Built in world space as a grid (rect) or polar fan (disc). UV: u across (road-left -> right),
 * v along (back -> front), matching the old flat plane decals.
 */
export function buildRoadDecalGeometry(course, u, lat, halfLenM, halfW, lift, { rows = 10, cols = 4, disc = false } = {}) {
  const L = Math.max(200, state.TRACK_LENGTH || 2400);
  const pos = [];
  const uv = [];
  const idx = [];
  const at = (along, across) => {
    const uu = (((u + along / L) % 1) + 1) % 1;
    const f = sampleTrack(uu);
    const la = lat + across;
    const h = roadSurfaceElev(course, uu, la) + lift;
    return f.pos.clone().addScaledVector(f.right, la).addScaledVector(f.up, h);
  };
  if (disc) {
    const rings = rows;
    const segs = Math.max(12, cols * 4);
    const c = at(0, 0);
    pos.push(c.x, c.y, c.z);
    uv.push(0.5, 0.5);
    for (let ri = 1; ri <= rings; ri++) {
      const rr = ri / rings;
      for (let si = 0; si < segs; si++) {
        const a = (si / segs) * Math.PI * 2;
        const p = at(Math.sin(a) * halfLenM * rr, Math.cos(a) * halfW * rr);
        pos.push(p.x, p.y, p.z);
        uv.push(0.5 + Math.cos(a) * 0.5 * rr, 0.5 + Math.sin(a) * 0.5 * rr);
      }
    }
    for (let si = 0; si < segs; si++) idx.push(0, 1 + si, 1 + ((si + 1) % segs));
    for (let ri = 1; ri < rings; ri++) {
      const a0 = 1 + (ri - 1) * segs;
      const a1 = 1 + ri * segs;
      for (let si = 0; si < segs; si++) {
        const s1 = (si + 1) % segs;
        idx.push(a0 + si, a1 + si, a1 + s1, a0 + si, a1 + s1, a0 + s1);
      }
    }
  } else {
    for (let r = 0; r <= rows; r++) {
      const along = -halfLenM + (2 * halfLenM * r) / rows;
      for (let c = 0; c <= cols; c++) {
        const across = -halfW + (2 * halfW * c) / cols;
        const p = at(along, across);
        pos.push(p.x, p.y, p.z);
        uv.push(c / cols, r / rows);
      }
    }
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const a = r * (cols + 1) + c;
        const b = a + cols + 1;
        idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

export function buildBoostPads(course) {
  state.boostPads = course.boostPads.map((p) => ({ ...p }));
  state.boostPadMeshes.length = 0;
  const sharedRimMat = new THREE.MeshBasicMaterial({
    color: PALETTE.yellow, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  });
  state.boostPads.forEach((pad) => {
    // Pads follow the road surface (crests, dips, banking, half-pipes) instead of a rigid plane
    const padMesh = new THREE.Mesh(buildRoadDecalGeometry(course, pad.u, pad.lat, 6.75, 2.8, 0.07, { rows: 12, cols: 4 }), boostPadMat);
    padMesh.renderOrder = 1;
    worldGroup.add(padMesh);
    for (const side of [-1, 1]) {
      const rim = new THREE.Mesh(buildRoadDecalGeometry(course, pad.u, pad.lat + side * 2.9, 6.75, 0.17, 0.1, { rows: 12, cols: 1 }), sharedRimMat);
      rim.renderOrder = 1;
      worldGroup.add(rim);
    }
  });

  // Also place glowing Speed-Up Chevron Pads directly along ALL skinny shortcut tracks!
  state.shortcutTracks.forEach((scTrack) => {
    scTrack.boostPads = [];
    const padFracs = scTrack.mode === 'portal' ? [0.20, 0.50, 0.80] : [0.16, 0.84];
    padFracs.forEach((scT) => {
      const sf = sampleShortcutFrame(scT, 1, scTrack.idx);
      scTrack.boostPads.push({ scU: scT, lat: 0 });

      const scPadGroup = new THREE.Group();
      scPadGroup.position.copy(sf.pos).addScaledVector(sf.up, 0.16);
      scPadGroup.quaternion.copy(makeTrackQuaternion(sf));

      const padMesh = new THREE.Mesh(new THREE.PlaneGeometry(5.0, 12.5), boostPadMat);
      padMesh.rotation.order = 'YXZ';
      padMesh.rotation.y = Math.PI;
      padMesh.rotation.x = -Math.PI / 2;
      scPadGroup.add(padMesh);
      state.boostPadMeshes.push(padMesh);

      const sideRailGeo = new THREE.BoxGeometry(0.3, 0.24, 12.5);
      const sideRailMat = new THREE.MeshBasicMaterial({ color: PALETTE.emerald });
      [-2.65, 2.65].forEach((rx) => {
        const sr = new THREE.Mesh(sideRailGeo, sideRailMat);
        sr.position.set(rx, 0.1, 0);
        scPadGroup.add(sr);
      });

      worldGroup.add(scPadGroup);
    });
  });
}


// =========================================================================
// HAZARD STRIPES ALONG OPEN (UNGUARDED) ROAD EDGES
// Yellow/black chevron ribbons painted on the deck wherever an edge has no guardrail
// (open drop zones, split outer edges, and inner chasm edges) so drop-offs read at speed.
// =========================================================================
let _hazardStripeTex = null;
function getHazardStripeTexture() {
  if (_hazardStripeTex) return _hazardStripeTex;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#ffea00';
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#05070f';
  for (let k = -64; k < 128; k += 32) {
    g.beginPath();
    g.moveTo(k, 64);
    g.lineTo(k + 16, 64);
    g.lineTo(k + 16 + 64, 0);
    g.lineTo(k + 64, 0);
    g.closePath();
    g.fill();
  }
  _hazardStripeTex = new THREE.CanvasTexture(c);
  _hazardStripeTex.wrapS = THREE.RepeatWrapping;
  _hazardStripeTex.wrapT = THREE.RepeatWrapping;
  _hazardStripeTex.colorSpace = THREE.SRGBColorSpace;
  _hazardStripeTex.userData = { shared: true };
  return _hazardStripeTex;
}

function buildOpenEdgeHazardStripes(course) {
  const N = state.TRACK_SAMPLES;
  if (!N || !state.trackFrames || !state.trackFrames.length) return;
  const STRIPE_W = 1.1;
  const halfW = course.width * 0.5;
  const mat = new THREE.MeshBasicMaterial({
    map: getHazardStripeTexture(),
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });

  // Each edge kind yields {edge, inward, elev} at a sample, or null when the edge is guarded/absent
  const edgeKinds = [
    (info) => (!info.leftDeck.hasLeftRail
      ? { edge: info.leftDeck.min, inward: 1, elev: info.leftDeck.elev } : null),
    (info) => {
      const d = info.rightDeck || info.leftDeck;
      return !d.hasRightRail ? { edge: d.max, inward: -1, elev: d.elev } : null;
    },
    (info) => (info.isSplit && info.hasGap ? { edge: info.leftDeck.max, inward: -1, elev: info.leftDeck.elev } : null),
    (info) => (info.isSplit && info.hasGap && info.rightDeck ? { edge: info.rightDeck.min, inward: 1, elev: info.rightDeck.elev } : null),
  ];

  const infos = [];
  for (let i = 0; i < N; i++) infos.push(getRoadDeckInfo(i / N, course));

  edgeKinds.forEach((kindFn) => {
    let pos = [];
    let uv = [];
    let runLen = 0;
    let prevCenter = null;

    const flush = () => {
      const verts = pos.length / 6;
      if (verts >= 3) {
        const idx = [];
        for (let k = 0; k < verts - 1; k++) {
          const a = k * 2;
          idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        geo.setIndex(idx);
        const m = new THREE.Mesh(geo, mat);
        m.renderOrder = 1;
        worldGroup.add(m);
      }
      pos = [];
      uv = [];
      runLen = 0;
      prevCenter = null;
    };

    for (let i = 0; i < N; i++) {
      const e = kindFn(infos[i]);
      if (e && e.edge < 0 && infos[i].isSplit && isInDrawbridgeGap(course, i / N)) { flush(); continue; }
      if (e && infos[i].isSplit && isInRoadGap(course, i / N, e.edge < 0 ? -1 : 1)) { flush(); continue; }
      if (!e) { flush(); continue; }
      const f = state.trackFrames[i];
      const innerLat = e.edge + e.inward * STRIPE_W;
      const pipeOuter = infos[i].isSplit ? 0 : getHalfPipeProfile(i / N, THREE.MathUtils.clamp(e.edge, -halfW, halfW), course).elev;
      const pipeInner = infos[i].isSplit ? 0 : getHalfPipeProfile(i / N, THREE.MathUtils.clamp(innerLat, -halfW, halfW), course).elev;
      const outer = f.pos.clone().addScaledVector(f.right, e.edge).addScaledVector(f.up, e.elev + pipeOuter + 0.09);
      const inner = f.pos.clone().addScaledVector(f.right, innerLat).addScaledVector(f.up, e.elev + pipeInner + 0.09);
      const center = outer.clone().add(inner).multiplyScalar(0.5);
      if (prevCenter) {
        const step = center.distanceTo(prevCenter);
        if (step > 30) { flush(); } else { runLen += step; }
      }
      prevCenter = center;
      pos.push(outer.x, outer.y, outer.z, inner.x, inner.y, inner.z);
      const v = runLen / (STRIPE_W * 2.2);
      uv.push(v, 0, v, 1);
    }
    flush();
  });
}

// Painted wooden sign for the Storm Coast gateposts (cached: one texture for every gate)
let _stormSignTex = null;
function getStormSignTexture() {
  if (_stormSignTex) return _stormSignTex;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#3b2a20';
  g.fillRect(0, 0, 512, 64);
  g.strokeStyle = 'rgba(0,0,0,0.35)';
  for (let y = 12; y < 64; y += 14) { g.beginPath(); g.moveTo(0, y); g.lineTo(512, y); g.stroke(); }
  g.strokeStyle = '#ffc46b';
  g.lineWidth = 4;
  g.strokeRect(4, 4, 504, 56);
  g.fillStyle = '#ffe0a3';
  g.font = 'bold 34px Impact, "Arial Black", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('\u26A1  STORM COAST  \u26A1', 256, 34);
  _stormSignTex = new THREE.CanvasTexture(c);
  _stormSignTex.colorSpace = THREE.SRGBColorSpace;
  _stormSignTex.userData.shared = true;
  return _stormSignTex;
}
