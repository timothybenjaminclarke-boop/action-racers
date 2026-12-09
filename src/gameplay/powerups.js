import * as THREE from 'three';
import { PALETTE } from '../config/constants.js';
import { POWERUPS } from '../data/powerups.js';
import {
  state,
  isIntroMode,
  isOnline2P,
  getLocalPrimaryRacer,
  isLocalHumanRacer,
  isAnyHumanRacer,
  addCameraShake,
} from '../state/gameState.js';
import { notifyIntroPowerupUsed } from './introTutorial.js';
import {
  scene,
  worldGroup,
  attachInkOutline,
  toonMat,
  disposeObject3D,
} from '../rendering/scene.js';
import { itemCubeTex } from '../rendering/textures.js';
import { sound } from '../audio/ComicSoundEngine.js';
import {
  worldUp,
  sampleTrack,
  sampleDirectedTrack,
  sampleShortcutFrame,
  getRoadDeckInfo,
  getHalfPipeProfile,
  makeTrackQuaternion,
} from '../track/trackEngine.js';
import { spawnComicBubble, spawnKirbyParticle } from '../fx/fxSystem.js';
import { updatePowerupHUD, showItemToast, setCaption, announceSR } from '../ui/hud.js';
import { sendOnlineMsg } from '../net/onlineMultiplayer.js';
import { startSpinOut, startLaunch, easeOutBack, easeInBack, easeOutCubic } from '../utils/impactFeel.js';

let _triggerAirborne = null;
let _getSortedRacers = null;
export function bindPowerupHooks({ triggerAirborne, getSortedRacers }) {
  _triggerAirborne = triggerAirborne;
  _getSortedRacers = getSortedRacers;
}

const UNIT_OCTA_GEO = new THREE.OctahedronGeometry(0.92, 0);
UNIT_OCTA_GEO.userData.shared = true;

const BOX_POP_SEC = 0.38;
const BOX_GROW_SEC = 0.45;

export function buildItemBoxes(course) {
  state.itemBoxes.length = 0;
  const boxGeo = new THREE.BoxGeometry(2.2, 2.2, 2.2);
  const boxMat = new THREE.MeshBasicMaterial({ map: itemCubeTex });
  const ringGeo = new THREE.TorusGeometry(1.75, 0.14, 6, 20);
  const ringMat = new THREE.MeshBasicMaterial({ color: PALETTE.yellow });

  course.itemRows.forEach((u, rIdx) => {
    const f = sampleTrack(u);
    const info = getRoadDeckInfo(u, course);
    const placements = [];
    if (info.isSplit && info.rightDeck) {
      placements.push(
        { lat: info.leftDeck.center - 2.2, elev: info.leftDeck.elev },
        { lat: info.leftDeck.center + 2.2, elev: info.leftDeck.elev },
        { lat: info.rightDeck.center - 2.2, elev: info.rightDeck.elev },
        { lat: info.rightDeck.center + 2.2, elev: info.rightDeck.elev }
      );
    } else {
      [-7.2, 0, 7.2].forEach((lat) => {
        const hpElev = getHalfPipeProfile(u, lat, course).elev;
        placements.push({ lat, elev: info.leftDeck.elev + hpElev });
      });
    }

    placements.forEach((pl, lIdx) => {
      const pivot = new THREE.Group();
      // Raise basePos to 2.48 along f.up & align quaternion to road frame so ? cubes stay upright & NEVER clip the deck!
      const basePos = f.pos.clone()
        .addScaledVector(f.right, pl.lat)
        .addScaledVector(f.up, 2.48 + pl.elev);
      pivot.position.copy(basePos);
      pivot.quaternion.copy(makeTrackQuaternion(f));

      const cube = new THREE.Mesh(boxGeo, boxMat);
      attachInkOutline(cube, 0.14);
      const ring = new THREE.Mesh(ringGeo, ringMat.clone());
      ring.material.transparent = true;
      ring.rotation.x = Math.PI * 0.42;
      pivot.add(cube, ring);
      worldGroup.add(pivot);

      const boxSegIdx = (course.segments && course.segments.length > 1)
        ? Math.floor((((u % 1) + 1) % 1) * course.segments.length) % course.segments.length
        : -1;
      state.itemBoxes.push({
        u,
        segIdx: boxSegIdx,
        lat: pl.lat,
        shortcutIdx: -1,
        scU: 0,
        basePos,
        up: f.up.clone(),
        pivot,
        cube,
        ring,
        phase: rIdx * 1.4 + lIdx * 0.9,
        respawnTimer: 0
      });
    });
  });

  // Also stock EVERY Skinnier Side-Road Shortcut (e.g. Wormhole Corkscrew!) with bonus glowing ? Gift Boxes!
  state.shortcutTracks.forEach((scTrack) => {
    const giftFracs = (scTrack.def && scTrack.def.giftBoxes) ? scTrack.def.giftBoxes : [];
    giftFracs.forEach((gbT, gIdx) => {
      const sf = sampleShortcutFrame(gbT, 1, scTrack.idx);
      const latOff = (gIdx % 2 === 0 ? -1.4 : 1.4);
      const pivot = new THREE.Group();
      const basePos = sf.pos.clone()
        .addScaledVector(sf.right, latOff)
        .addScaledVector(sf.up, 2.48);
      pivot.position.copy(basePos);
      pivot.quaternion.copy(makeTrackQuaternion(sf));

      const cube = new THREE.Mesh(boxGeo, boxMat);
      attachInkOutline(cube, 0.14);
      const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: PALETTE.emerald, transparent: true }));
      ring.rotation.x = Math.PI * 0.42;
      pivot.add(cube, ring);
      worldGroup.add(pivot);

      state.itemBoxes.push({
        u: -1,
        segIdx: -1,
        lat: latOff,
        shortcutIdx: scTrack.idx,
        scU: gbT,
        basePos,
        up: sf.up.clone(),
        pivot,
        cube,
        ring,
        phase: scTrack.idx * 2.1 + gIdx * 1.3,
        respawnTimer: 0
      });
    });
  });
}

// True Mario Kart Rank-Based Potency: Better position = weaker/defensive items; behind = stronger comeback powers!
export function pickWeightedPowerup(racer) {
  if (isIntroMode()) {
    // Solo-friendly celebratory powerups so firing [E] on the Intro Track feels awesome!
    const introPool = ['SOLAR_SURGE', 'SONIC_BOOM'];
    const chosenId = introPool[Math.floor(Math.random() * introPool.length)];
    const base = POWERUPS.find((p) => p.id === chosenId) || POWERUPS[0];
    return { ...base, grantedRank: 2 };
  }
  const sorted = _getSortedRacers();
  const rank = sorted.findIndex((x) => x.id === racer.id) + 1;
  // Bucket by how far back you are in the field, so the same rules work for any number of cars
  const field = Math.max(2, sorted.length);
  const back = (rank - 1) / (field - 1); // 0 = leader, 1 = last
  const bucket = rank === 1 ? 1 : (back <= 0.4 ? 2 : (back <= 0.75 ? 3 : 4));
  let pool;
  if (bucket === 1) {
    // 1ST PLACE: Defensive / modest items only (no heavy attacks or mega warps!)
    pool = ['KRYPTONITE', 'KRYPTONITE', 'KRYPTONITE', 'SONIC_BOOM', 'SOLAR_SURGE'];
  } else if (bucket === 2) {
    // FRONT-RUNNERS: Balanced tactical duel items
    pool = ['HEAT_VISION', 'HEAT_VISION', 'ICE_BREATH', 'SUPER_MAGNET', 'KRYPTONITE', 'SONIC_BOOM', 'SOLAR_SURGE'];
  } else if (bucket === 3) {
    // MID-PACK: Strong offensive & speed comeback items
    pool = ['HEAT_VISION', 'METEOR_BARRAGE', 'METEOR_BARRAGE', 'SUPER_MAGNET', 'ICE_BREATH', 'SOLAR_SURGE', 'PHANTOM_WARP'];
  } else {
    // BACK OF THE FIELD: Maximum potency comeback arsenal!
    pool = ['PHANTOM_WARP', 'PHANTOM_WARP', 'METEOR_BARRAGE', 'METEOR_BARRAGE', 'SOLAR_SURGE', 'SUPER_MAGNET'];
  }
  const chosenId = pool[Math.floor(Math.random() * pool.length)];
  const base = POWERUPS.find((p) => p.id === chosenId) || POWERUPS[0];
  return { ...base, grantedRank: rank };
}



export function findTargetAhead(attacker, maxAhead = 0.16) {
  let best = null;
  let bestDiff = maxAhead;
  const aDir = attacker.dir || 1;
  for (const other of state.racers) {
    if (other === attacker) continue;
    let diff = (other.u - attacker.u) * aDir;
    if (diff < 0) diff += 1;
    if (diff > 0.001 && diff < bestDiff) {
      bestDiff = diff;
      best = other;
    }
  }
  return best;
}

const _sparkVel = new THREE.Vector3();
export function spinOutRacer(victim, bubbleWord = 'KRAK-OOM!', duration = 1.95) {
  if (victim.invulnTimer > 0 || victim.recoveryState !== 'none') return;
  if (victim.shieldTimer > 0 || victim.phantomTimer > 0 || victim.superOverdriveTimer > 0) {
    spawnComicBubble('BLOCKED!', victim.worldPos, 'boost', 0.95);
    return;
  }
  // Eased two-turn spin + a hop; part of the speed goes at once, the rest bleeds off smoothly
  startSpinOut(victim, duration);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    _sparkVel.set(Math.cos(a) * 8, 3 + Math.random() * 5, Math.sin(a) * 8);
    spawnKirbyParticle(victim.worldPos, _sparkVel, 'yellow');
  }
  victim.isDrifting = false;
  victim.driftTier = 0;
  victim.driftCharge = 0;
  spawnComicBubble(bubbleWord, victim.worldPos, 'impact', 1.3);
  if (isLocalHumanRacer(victim)) {
    addCameraShake(victim, 0.72);
    sound.playImpact(0.95);
    setCaption('HIT!', 'SPUN OUT!', 2.4);
  }
}

// Where a mine lands: on the road a little behind the dropper, on the dropper's lane
function computeTrapSpot(dropper, backMetres = null) {
  const dDir = dropper.dir || 1;
  const backFrac = backMetres !== null ? backMetres / Math.max(400, state.TRACK_LENGTH || 2400) : 0.0065;
  const isSeg = Boolean(state.currentCourse && state.currentCourse.segments && state.currentCourse.segments.length > 1);
  const numSegs = isSeg ? state.currentCourse.segments.length : 1;
  let backU = ((dropper.u - backFrac * dDir) % 1 + 1) % 1;
  let segIdx = -1;
  if (isSeg) {
    segIdx = Math.floor((((dropper.u % 1) + 1) % 1) * numSegs) % numSegs;
    backU = THREE.MathUtils.clamp(dropper.u - backFrac * dDir, segIdx / numSegs + 0.004, (segIdx + 1) / numSegs - 0.004);
  }
  const bf = sampleTrack(backU);
  const bInfo = getRoadDeckInfo(backU);
  let trapLat = dropper.lat;
  let bElev = bInfo.leftDeck.elev;
  if (bInfo.isSplit && bInfo.rightDeck) {
    const dk = trapLat >= 0 ? bInfo.rightDeck : bInfo.leftDeck;
    trapLat = THREE.MathUtils.clamp(trapLat, dk.min + 1.8, dk.max - 1.8);
    bElev = dk.elev;
  } else {
    trapLat = THREE.MathUtils.clamp(trapLat, -(state.TRACK_WIDTH * 0.5 - 1.8), state.TRACK_WIDTH * 0.5 - 1.8);
    bElev += getHalfPipeProfile(backU, trapLat).elev;
  }
  // Sit flush ON the road surface (y=0.06 along bf.up) so crystals NEVER stab through the bottom of the road!
  const pos = bf.pos.clone()
    .addScaledVector(bf.right, trapLat)
    .addScaledVector(bf.up, 0.06 + bElev);
  return { u: backU, segIdx, lat: trapLat, pos, quat: makeTrackQuaternion(bf), up: bf.up.clone() };
}

const TRAP_FORM_TIME = 0.55;
const TRAP_DROP_TIME = 0.36;
const _trapV = new THREE.Vector3();
const _trapV2 = new THREE.Vector3();

/** Mine's spot on the dropper's back bumper while it forms. */
function trapRearAnchor(dropper, out) {
  const dims = dropper.collisionDims || { halfLen: 3.25 };
  const q = dropper.visual?.root?.quaternion;
  _trapV.set(0, 0, -1);
  if (q) _trapV.applyQuaternion(q);
  _trapV2.set(0, 1, 0);
  if (q) _trapV2.applyQuaternion(q);
  return out.copy(dropper.worldPos).addScaledVector(_trapV, dims.halfLen + 2.7).addScaledVector(_trapV2, 1.1);
}

export function spawnKryptoniteTrap(dropper) {
  const group = new THREE.Group();
  trapRearAnchor(dropper, group.position);
  if (dropper.visual?.root) group.quaternion.copy(dropper.visual.root.quaternion);

  const crystalPivot = new THREE.Group();
  group.add(crystalPivot);

  const crystalMat = toonMat(PALETTE.emerald, {
    emissive: 0x00c853,
    emissiveIntensity: 0.65
  });
  const shards = [
    { p: [0, 1.38, 0], s: [0.95, 1.42, 0.95], r: [0.08, 0.2, 0.05] },
    { p: [-0.72, 0.92, 0.28], s: [0.64, 0.95, 0.64], r: [0.22, 0.4, 0.28] },
    { p: [0.72, 0.96, -0.24], s: [0.64, 1.0, 0.64], r: [-0.20, 0.1, -0.28] }
  ];
  shards.forEach((sh) => {
    const m = new THREE.Mesh(UNIT_OCTA_GEO, crystalMat);
    m.position.set(...sh.p);
    m.scale.set(...sh.s);
    m.rotation.set(...sh.r);
    attachInkOutline(m, 0.11);
    crystalPivot.add(m);
  });

  // Glowing emerald pulsing hazard ring flush on the road surface!
  const dangerRing = new THREE.Mesh(
    new THREE.TorusGeometry(2.35, 0.16, 6, 20),
    new THREE.MeshBasicMaterial({ color: PALETTE.emerald })
  );
  dangerRing.rotation.x = Math.PI / 2;
  dangerRing.position.y = 0.16;
  dangerRing.visible = false; // only once it has landed
  group.add(dangerRing);

  // Cap active traps so rapid drops cannot accumulate unbounded meshes
  while (state.activeTraps.length >= 12) {
    const oldest = state.activeTraps.shift();
    if (oldest?.mesh) {
      scene.remove(oldest.mesh);
      disposeObject3D(oldest.mesh);
    }
  }

  scene.add(group);
  state.activeTraps.push({
    // Not on the road yet: u/lat are set when it drops (NaN keeps AI avoidance and hits away)
    u: NaN,
    segIdx: -1,
    lat: NaN,
    up: worldUp.clone(),
    mesh: group,
    crystalPivot,
    ring: dangerRing,
    crystalMat,
    owner: dropper,
    ownerId: dropper.id,
    phase: 'forming',
    phaseT: 0,
    armTimer: 0.3,
    life: 32,
    age: 0,
    crystalBaseY: crystalPivot ? crystalPivot.position.y : 0,
  });
  crystalPivot.scale.setScalar(0.001);
}

// Expanded 1.35s Sustained Tracking Heat Vision Laser Beam!
export function spawnLaserBeamFX(attacker, target, fallbackEndPos) {
  // Twin eye-beams (a red sheath around a hot yellow core each), moved as one group
  const beam = new THREE.Group();
  const sheathMat = new THREE.MeshBasicMaterial({ color: PALETTE.crimson, transparent: true, opacity: 0.95 });
  const coreMat = new THREE.MeshBasicMaterial({ color: PALETTE.yellow, transparent: true, opacity: 0.98 });
  for (const x of [-0.42, 0.42]) {
    const sheath = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 1, 8).rotateX(Math.PI / 2), sheathMat);
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 1, 6).rotateX(Math.PI / 2), coreMat);
    sheath.position.x = x;
    core.position.x = x;
    beam.add(sheath, core);
  }
  beam.material = sheathMat; // the update loop fades this
  scene.add(beam);
  // Charge flash at the eyes just before the beams fire
  const flash = new THREE.Mesh(
    new THREE.SphereGeometry(1, 12, 8),
    new THREE.MeshBasicMaterial({ color: 0xfff59d, transparent: true, opacity: 0.9, depthWrite: false })
  );
  flash.position.copy(attacker.worldPos);
  scene.add(flash);
  state.activePowerFX.push({ mesh: flash, owner: attacker, kind: 'chargeFlash', age: 0, life: 0.22 });

  // Scorching impact halo sphere on target
  const impactOrb = new THREE.Mesh(
    new THREE.SphereGeometry(2.4, 10, 8),
    new THREE.MeshBasicMaterial({ color: PALETTE.yellow, transparent: true, opacity: 0.78 })
  );
  scene.add(impactOrb);

  state.activePowerFX.push({
    mesh: beam,
    extraMesh: impactOrb,
    attacker,
    target,
    fallbackEnd: fallbackEndPos,
    kind: 'trackingBeam',
    age: 0,
    life: 1.35
  });
}

// Expanded Triple Concentric Comic Shockwave Rings (baked XZ plane so group quaternion aligns to any road!)
export function spawnShockwaveFX(owner, colorHex = PALETTE.cyan, delay = 0) {
  const ringGeo = new THREE.TorusGeometry(2.4, 0.48, 8, 28);
  ringGeo.rotateX(Math.PI / 2);
  const ring = new THREE.Mesh(
    ringGeo,
    new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.95 })
  );
  ring.visible = delay <= 0;
  scene.add(ring);
  state.activePowerFX.push({
    mesh: ring,
    owner,
    kind: 'ring',
    delay,
    age: 0,
    life: 1.05
  });
}

// Expanded 1.5s Swirling Arctic Frost Cone tracking the caster!
export function spawnFrostConeFX(owner) {
  const coneGeo = new THREE.ConeGeometry(5.2, 28, 14, 1, true);
  coneGeo.rotateX(-Math.PI / 2);
  coneGeo.translate(0, 0, 14);
  const cone = new THREE.Mesh(
    coneGeo,
    new THREE.MeshBasicMaterial({
      color: PALETTE.cyan,
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide
    })
  );
  scene.add(cone);
  state.activePowerFX.push({ mesh: cone, owner, kind: 'trackingCone', age: 0, life: 1.5 });
}

const _fxV = new THREE.Vector3();
const _fxV2 = new THREE.Vector3();

export function spawnStarburstFX(owner) {
  const g = new THREE.Group();
  for (let k = 0; k < 12; k++) {
    const ray = new THREE.Mesh(
      new THREE.PlaneGeometry(0.7, k % 2 ? 4.2 : 6.5).rotateX(-Math.PI / 2).translate(0, 0, k % 2 ? 4.4 : 5.6),
      new THREE.MeshBasicMaterial({ color: k % 2 ? 0xffd54f : 0xfff59d, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })
    );
    ray.rotation.y = (k / 12) * Math.PI * 2;
    g.add(ray);
  }
  g.position.copy(owner.worldPos);
  scene.add(g);
  state.activePowerFX.push({ mesh: g, owner, kind: 'starburst', age: 0, life: 0.75 });
}

export function spawnDomeFX(owner, radius = 32, color = PALETTE.cyan) {
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(1, 28, 16, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })
  );
  dome.position.copy(owner.worldPos);
  scene.add(dome);
  state.activePowerFX.push({ mesh: dome, owner, kind: 'dome', radius, age: 0, life: 0.7 });
}

function spawnGhostFX(r) {
  const dims = r.collisionDims || { halfW: 1.7, halfLen: 3.2 };
  const ghost = new THREE.Mesh(
    new THREE.BoxGeometry(dims.halfW * 1.8, 1.4, dims.halfLen * 1.9),
    new THREE.MeshBasicMaterial({ color: 0xff00a8, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending })
  );
  ghost.position.copy(r.worldPos).add(_fxV.set(0, 0.9, 0));
  if (r.visual?.root) ghost.quaternion.copy(r.visual.root.quaternion);
  scene.add(ghost);
  state.activePowerFX.push({ mesh: ghost, kind: 'ghost', age: 0, life: 0.35 });
}

// New: 3D Flaming Comic Meteor falling from sky onto target's path!
export function spawnMeteorFX(targetRacer, delaySec, offsetU, attacker = null) {
  const group = new THREE.Group();
  const rock = new THREE.Mesh(
    new THREE.DodecahedronGeometry(2.3, 0),
    toonMat(PALETTE.crimson, { emissive: 0xaa2200, emissiveIntensity: 0.65 })
  );
  attachInkOutline(rock, 0.16);
  const glow = new THREE.Mesh(
    new THREE.SphereGeometry(2.8, 10, 8),
    new THREE.MeshBasicMaterial({ color: PALETTE.yellow, transparent: true, opacity: 0.5 })
  );
  group.add(rock, glow);
  group.visible = false;
  scene.add(group);

  // Ground target warning reticle ring (baked XZ plane so quaternion aligns cleanly to inverted/banked roads!)
  const retGeo = new THREE.TorusGeometry(4.2, 0.28, 6, 22);
  retGeo.rotateX(Math.PI / 2);
  const reticle = new THREE.Mesh(
    retGeo,
    new THREE.MeshBasicMaterial({ color: PALETTE.crimson, transparent: true, opacity: 0.85 })
  );
  reticle.visible = false;
  scene.add(reticle);

  state.activePowerFX.push({
    mesh: group,
    extraMesh: reticle,
    target: targetRacer,
    attacker,
    lockedPos: null,
    offsetU,
    kind: 'meteor',
    delay: delaySec,
    age: 0,
    life: 1.35,
    impacted: false
  });
}

// New: Super Magnet Electromagnetic Arc Tether between caster and drained rival!
const MAGNET_SEGS = 10;
export function spawnMagnetArcFX(owner, target) {
  // A jagged lightning arc: short segments re-jittered every frame
  const arc = new THREE.Group();
  arc.material = new THREE.MeshBasicMaterial({ color: 0xffd54f, transparent: true, opacity: 0.95 });
  const segGeo = new THREE.CylinderGeometry(0.12, 0.12, 1, 5).rotateX(Math.PI / 2);
  for (let k = 0; k < MAGNET_SEGS; k++) arc.add(new THREE.Mesh(segGeo, arc.material));
  scene.add(arc);
  state.activePowerFX.push({
    mesh: arc,
    attacker: owner,
    target,
    kind: 'magnetArc',
    age: 0,
    life: 2.8
  });
}

export function activatePowerup(r, fromRemote = false) {
  if (!r.heldPowerup || r.rouletteTimer > 0) return;
  const power = r.heldPowerup;
  if (!fromRemote && isOnline2P() && isLocalHumanRacer(r)) {
    sendOnlineMsg({ type: 'event', kind: 'powerup', racerIdx: state.racers.indexOf(r), powerId: power.id });
  }
  const sortedNow = _getSortedRacers();
  const rank = sortedNow.findIndex((x) => x.id === r.id) + 1;
  // Potency scales with how far back you are: leader 0.65x (modest) up to last place 1.25x (strong comeback)
  const fieldSize = Math.max(2, sortedNow.length);
  const potency = 0.65 + 0.6 * Math.min(1, Math.max(0, (rank - 1) / (fieldSize - 1)));
  r.heldPowerup = null;
  const f = sampleDirectedTrack(r.u, r.dir || 1);
  const carForward = f.tan.clone().multiplyScalar(Math.cos(r.relYaw || 0))
    .addScaledVector(f.right, Math.sin(r.relYaw || 0)).normalize();

  const st = r.stats || { topSpeedMult: 1, boostMult: 1 };
  const tierScale = st.topSpeedMult * (1 + ((st.boostMult || 1) - 1) * 0.5);
  if (power.id === 'HEAT_VISION') {
    const target = findTargetAhead(r, 0.30);
    const fallback = r.worldPos.clone().addScaledVector(carForward, 65).addScaledVector(f.up, 1.2);
    spawnLaserBeamFX(r, target, fallback);
    if (isLocalHumanRacer(r)) {
      sound.playLaser();
      addCameraShake(r, 0.35);
      showItemToast(target ? `⚡ ZAPPED ${target.name}!` : '⚡ HEAT VISION!', '#ff1744', 2.4);
      setCaption('HEAT VISION', target ? `HIT ${target.name}!` : 'LASER FIRED!', 2.6);
    }
    if (target) {
      spinOutRacer(target, 'ZAP!!', 1.9 * potency);
    } else if (isLocalHumanRacer(r)) {
      spawnComicBubble('ZAP!!', fallback, 'impact', 1.15);
    }
  } else if (power.id === 'KRYPTONITE') {
    spawnKryptoniteTrap(r);
    if (isLocalHumanRacer(r)) {
      sound.playTone(320, 0.16, 'triangle', 0.12);
      spawnComicBubble('TRAP SET!', r.worldPos, 'action', 0.95);
      showItemToast('♦ MINE DROPPED!', '#00e676', 2.2);
      setCaption('MINE SET', 'TRAP BEHIND YOU', 2.4);
    }
  } else if (power.id === 'SONIC_BOOM') {
    const shieldDur = rank === 1 ? 2.5 : (3.4 + (rank - 1) * 0.6);
    const boostDur = rank === 1 ? 1.0 : (1.5 + (rank - 1) * 0.4);
    r.shieldTimer = Math.max(r.shieldTimer, shieldDur);
    r.miniTurboTimer = Math.max(r.miniTurboTimer, boostDur);
    startLaunch(r, (rank === 1 ? 68 : 78) * tierScale); // ramps up over ~0.3s
    spawnShockwaveFX(r, PALETTE.cyan, 0);
    spawnShockwaveFX(r, PALETTE.yellow, 0.24);
    if (rank >= 2) spawnShockwaveFX(r, PALETTE.crimson, 0.48);
    spawnDomeFX(r, 32, PALETTE.cyan);
    if (isLocalHumanRacer(r)) {
      sound.playShockwave();
      addCameraShake(r, 0.5);
      spawnComicBubble('KABOOM!', r.worldPos, 'boost', 1.3);
      showItemToast(`◎ SONIC SHIELD (${shieldDur.toFixed(1)}s)`, '#00e5ff', 2.4);
      setCaption('SONIC SHIELD', 'SHIELD + SHOCKWAVE!', 2.8);
    }
    for (const other of state.racers) {
      if (other === r) continue;
      if (other.worldPos.distanceTo(r.worldPos) < 32) {
        spinOutRacer(other, 'BOOM!!', 2.0);
      }
    }
  } else if (power.id === 'ICE_BREATH') {
    spawnFrostConeFX(r);
    let frozenCount = 0;
    const freezeDur = 2.6 + (rank - 1) * 0.5;
    for (const other of state.racers) {
      if (other === r) continue;
      let diff = (other.u - r.u) * (r.dir || 1);
      if (diff < 0) diff += 1;
      const closeEnough = (diff > 0.0005 && diff < 0.22) || other.worldPos.distanceTo(r.worldPos) < 36;
      if (closeEnough && other.shieldTimer <= 0 && other.phantomTimer <= 0 && other.superOverdriveTimer <= 0) {
        other.frozenTimer = Math.max(other.frozenTimer, freezeDur);
        other.speed *= 0.8; // the freeze slow factor bleeds the rest off smoothly
        frozenCount++;
        spawnComicBubble('FROZEN!', other.worldPos, 'boost', 1.25);
        if (isLocalHumanRacer(other)) {
          sound.playFreeze();
          setCaption('FROZEN!', `ICED FOR ${freezeDur.toFixed(1)}s`, 2.4);
        }
      }
    }
    if (isLocalHumanRacer(r)) {
      sound.playFreeze();
      spawnComicBubble('FREEZE!', r.worldPos, 'boost', 1.18);
      showItemToast(frozenCount > 0 ? `❄ FROZE ${frozenCount} RIVAL${frozenCount > 1 ? 'S' : ''}!` : '❄ ARCTIC BREATH!', '#64f5ff', 2.4);
      setCaption('ARCTIC BREATH', 'FREEZE WAVE!', 2.6);
    }
  } else if (power.id === 'SOLAR_SURGE') {
    // Scales clearly by position: 1st gets a modest Mini Solar Boost; 4th gets a massive Ultra Solar Surge!
    const nitroGain = rank === 1 ? 25 : (rank === 2 ? 45 : (rank === 3 ? 65 : 85));
    const dur = rank === 1 ? 1.35 : (rank === 2 ? 2.1 : (rank === 3 ? 2.8 : 3.4));
    const spd = rank === 1 ? 70 : (rank === 2 ? 78 : 85);
    r.nitro = Math.min(100, r.nitro + nitroGain);
    r.miniTurboTimer = Math.max(r.miniTurboTimer, dur);
    if (rank >= 3) r.shieldTimer = Math.max(r.shieldTimer, 2.0);
    startLaunch(r, spd * tierScale);
    spawnStarburstFX(r);
    spawnShockwaveFX(r, PALETTE.yellow, 0);
    if (rank >= 2) spawnShockwaveFX(r, PALETTE.yellow, 0.35);
    if (isLocalHumanRacer(r)) {
      sound.playBoostBlast(rank === 1);
      addCameraShake(r, 0.38);
      spawnComicBubble(rank === 1 ? 'SOLAR POP!' : 'UP & AWAY!', r.worldPos, 'action', 1.28);
      showItemToast(`★ SOLAR SURGE (+${nitroGain}% NITRO)`, '#ffea00', 2.4);
      setCaption('SOLAR SURGE', `BOOST + ${nitroGain}% NITRO`, 2.6);
    }
  } else if (power.id === 'PHANTOM_WARP') {
    const dur = rank >= 4 ? 3.2 : 2.5;
    r.phantomTimer = dur;
    r.shieldTimer = Math.max(r.shieldTimer, dur + 0.3);
    startLaunch(r, 85 * tierScale);
    r.isDrifting = false;
    r.driftTier = 0;
    spawnShockwaveFX(r, 0xff00a8, 0);
    spawnShockwaveFX(r, PALETTE.cyan, 0.28);
    if (isLocalHumanRacer(r)) {
      sound.playRiftFlip();
      addCameraShake(r, 0.38);
      spawnComicBubble('PHANTOM WARP!', r.worldPos, 'boost', 1.28);
      showItemToast(`◈ PHANTOM WARP (${dur.toFixed(1)}s)`, '#ff00a8', 2.6);
      setCaption('PHANTOM WARP', 'INVINCIBLE AUTOPILOT', 2.8);
    }
  } else if (power.id === 'SUPER_MAGNET') {
    const magDur = 2.6 + (rank - 1) * 0.45;
    r.magnetTimer = magDur;
    r.nitro = Math.min(100, r.nitro + 25 + rank * 8);
    r.miniTurboTimer = Math.max(r.miniTurboTimer, 2.0);
    spawnShockwaveFX(r, 0xffab00, 0);
    let latched = 0;
    for (const other of state.racers) {
      if (other === r) continue;
      if (other.worldPos.distanceTo(r.worldPos) < 95 || rank >= 4) {
        if (other.shieldTimer > 0 || other.phantomTimer > 0 || other.superOverdriveTimer > 0) {
          spawnComicBubble('BLOCKED!', other.worldPos, 'boost', 0.95);
          continue;
        }
        spawnMagnetArcFX(r, other);
        // Persistent magnetSlowTimer GUARANTEES visible rival slowdown for the whole tether!
        other.magnetSlowTimer = Math.max(other.magnetSlowTimer || 0, magDur);
        other.speed *= 0.85; // slowFactor handles the rest smoothly
        latched++;
        spawnComicBubble('SPEED DRAINED!', other.worldPos, 'drift', 1.12);
      }
    }
    if (isLocalHumanRacer(r)) {
      sound.playMagnet();
      spawnComicBubble('MAGNETIZED!', r.worldPos, 'action', 1.2);
      showItemToast(latched > 0 ? `Ω DRAINED ${latched} RIVAL${latched > 1 ? 'S' : ''}!` : 'Ω SUPER MAGNET!', '#ffab00', 2.6);
      setCaption('SUPER MAGNET', 'DRAINING RIVAL SPEED!', 2.8);
    }
  } else if (power.id === 'METEOR_BARRAGE') {
    const sorted = _getSortedRacers();
    const leader = sorted[0] === r ? (sorted[1] || r) : sorted[0];
    const count = rank >= 4 ? 3 : 2;
    for (let m = 0; m < count; m++) {
      spawnMeteorFX(leader, m * 0.48, 0); // Homes directly onto target's actual position!
    }
    if (isLocalHumanRacer(r)) {
      sound.playMeteor();
      addCameraShake(r, 0.4);
      spawnComicBubble('METEORS!!', r.worldPos, 'impact', 1.22);
      showItemToast(`☄ METEORS ON ${leader.name}!`, '#ff5722', 2.6);
      setCaption('METEOR BARRAGE', `TARGET: ${leader.name}`, 2.8);
    }
  }

  if (isLocalHumanRacer(r)) {
    if (isIntroMode()) notifyIntroPowerupUsed(state.intro);
    updatePowerupHUD();
  }
}

// Brief 0.35s Laser Blink Micro-Stun (mild brief jolt — never a harsh spinout!)
export function microStunRacer(victim, bubbleWord = 'BLINK ZAP!', duration = 0.35) {
  if (victim.invulnTimer > 0 || victim.recoveryState !== 'none') return;
  if (victim.shieldTimer > 0 || victim.phantomTimer > 0 || victim.superOverdriveTimer > 0) {
    spawnComicBubble('BLOCKED!', victim.worldPos, 'boost', 0.9);
    return;
  }
  victim.microStunTimer = Math.max(victim.microStunTimer || 0, duration);
  victim.speed = Math.min(victim.speed, Math.max(26, victim.speed * 0.78));
  spawnComicBubble(bubbleWord, victim.worldPos, 'impact', 0.96);
  if (isLocalHumanRacer(victim)) {
    addCameraShake(victim, 0.32);
    sound.playImpact(0.5);
    setCaption('ZAPPED!', 'BRIEF STUN', 1.2);
  }
}

// TIER APEX & FINAL SUPER CAR SPECIAL ABILITIES [Q] / [;] (Balanced Small Tactical Perks!)
export function activateSuperAbility(r, fromRemote = false) {
  if (!r || !r.abilityType || r.riftFlipTimer > 0 || (!fromRemote && r.superCharge < 100)) return;
  if (!fromRemote && (r.superOverdriveTimer > 0 || r.glideTimer > 0)) return;
  if (r.abilityType === 'boost_hop' && r.phantomTimer > 0) return;
  const canUseInState = fromRemote || r.recoveryState === 'none' || (r.abilityType === 'boost_hop' && r.recoveryState === 'airborne');
  if (!canUseInState) return;
  if (!fromRemote && isOnline2P() && isLocalHumanRacer(r)) {
    sendOnlineMsg({ type: 'event', kind: 'ability', racerIdx: state.racers.indexOf(r) });
  }

  const kind = r.abilityType;
  r.superCharge = 0;

  if (kind === 'nitro_refill') {
    // TIER 0 BEST (CENTRAL STREAK): Clean tactical +55% Nitro refill!
    r.nitro = Math.min(100, r.nitro + 55);
    spawnShockwaveFX(r, PALETTE.yellow, 0);
    if (isLocalHumanRacer(r)) {
      sound.playTone(740, 0.14, 'triangle', 0.14);
      spawnComicBubble('NITRO +55%!', r.worldPos, 'boost', 1.15);
      showItemToast('⚡ +55% NITRO', '#ffea00', 2.0);
      announceSR('Nitro Refill.');
    }
  } else if (kind === 'boost_hop') {
    // TIER 1 BEST (LANTERN PRISM): Clean tactical spring jump + short 1.3s mini-glide!
    r.glideTimer = r.abilityDuration || 1.3;
    r.airUsedGlide = true;
    if (r.recoveryState === 'none') {
      _triggerAirborne(r, r.onShortcut, false, true);
    }
    const hopUp = (r.airUp && r.airUp.lengthSq() > 0.5) ? r.airUp : worldUp;
    const curUpV = r.fallVel.dot(hopUp);
    if (curUpV < 11.2) r.fallVel.addScaledVector(hopUp, 11.2 - curUpV);
    spawnShockwaveFX(r, PALETTE.emerald, 0);
    if (isLocalHumanRacer(r)) {
      sound.playHop();
      spawnComicBubble('TACTICAL HOP!', r.worldPos, 'action', 1.15);
      showItemToast('⟰ TACTICAL JUMP!', '#00e676', 1.8);
      announceSR('Tactical Jump.');
    }
  } else if (kind === 'auto_item') {
    // TIER 2 BEST (ORBITAL PHANTOM): Automatically drops a ready superhero powerup into your item slot!
    const pool = POWERUPS.filter((p) => p.id !== 'PHANTOM_WARP');
    const chosen = pool[Math.floor(Math.random() * pool.length)] || POWERUPS[0];
    r.heldPowerup = chosen;
    r.rouletteTimer = 0;
    spawnShockwaveFX(r, 0xff00a8, 0);
    if (isLocalHumanRacer(r)) {
      sound.playItemLock();
      updatePowerupHUD();
      spawnComicBubble(`ITEM: ${chosen.icon}`, r.worldPos, 'action', 1.18);
      showItemToast(`★ GOT ${chosen.name}! [E]`, chosen.color, 2.2);
      announceSR(`Got ${chosen.name}.`);
    }
  } else if (kind === 'laser_eye') {
    // TIER 3 BEST (TITAN VANGUARD): Quick universal 0.35s laser micro-stun pulse on all rivals!
    for (const other of state.racers) {
      if (other === r) continue;
      spawnLaserBeamFX(r, other, other.worldPos.clone());
      microStunRacer(other, 'LASER BLINK!', 0.35);
    }
    if (isLocalHumanRacer(r)) {
      sound.playLaserStrike();
      addCameraShake(r, 0.3);
      spawnComicBubble('LASER BLINK!', r.worldPos, 'impact', 1.18);
      showItemToast('◉ LASER BLINK — RIVALS STUNNED!', '#ff5252', 2.0);
      announceSR('Laser Blink.');
    }
  } else if (kind === 'hyper_phase') {
    // TIER 4 SUPER CAR (HYPERION PRIME): Balanced 2.2s Shielded Surge!
    r.superOverdriveTimer = r.abilityDuration || 2.2;
    r.shieldTimer = Math.max(r.shieldTimer, 2.4);
    r.frozenTimer = 0;
    r.spinTimer = 0;
    r.spinAngle = 0;
    r.spinDuration = 0; r.spinLeftPrev = 0;
    r.microStunTimer = 0;
    r.magnetSlowTimer = 0;
    r.nitro = Math.min(100, r.nitro + 30);
    r.miniTurboTimer = Math.max(r.miniTurboTimer, 2.2);

    spawnShockwaveFX(r, PALETTE.yellow, 0);
    spawnShockwaveFX(r, PALETTE.cyan, 0.14);

    for (const other of state.racers) {
      if (other === r) continue;
      if (other.worldPos.distanceTo(r.worldPos) < 26) {
        microStunRacer(other, 'PHASE BUMP!', 0.65);
      }
    }

    if (isLocalHumanRacer(r)) {
      sound.playSuperOverdrive();
      addCameraShake(r, 0.36);
      spawnComicBubble('HYPER-PHASE!', r.worldPos, 'action', 1.25);
      showItemToast('✦ HYPER-PHASE!', '#ffea00', 2.0);
      announceSR('Hyper-Phase.');
    }
  }
}

export function updatePowerupWorld(dt, time) {
  const isSegCourse = Boolean(state.currentCourse && state.currentCourse.segments && state.currentCourse.segments.length > 1);
  const segCount = isSegCourse ? state.currentCourse.segments.length : 1;

  function didSweepNearU(prevU, currU, targetU, halfSpanU) {
    let dCurr = Math.abs(currU - targetU);
    if (!isSegCourse && dCurr > 0.5) dCurr = 1 - dCurr;
    if (dCurr <= halfSpanU) return true;
    if (!Number.isFinite(prevU)) return false;
    let step = currU - prevU;
    if (!isSegCourse) {
      if (step > 0.5) step -= 1;
      if (step < -0.5) step += 1;
    }
    if (Math.abs(step) > 0.08) return false;
    const midU = ((prevU + step * 0.5) % 1 + 1) % 1;
    let dMid = Math.abs(midU - targetU);
    if (!isSegCourse && dMid > 0.5) dMid = 1 - dMid;
    return dMid <= halfSpanU + Math.abs(step) * 0.5;
  }

  // Animate floating Comic Item Cubes & check pickups (with exact car dims + swept check!)
  for (const box of state.itemBoxes) {
    // Picked up: spin up fast, swell, then shrink away while the ring flies outward
    if (box.popTimer > 0) {
      box.popTimer = Math.max(0, box.popTimer - dt);
      const p = 1 - box.popTimer / BOX_POP_SEC;
      box.cube.rotation.y += dt * (14 + 26 * p);
      box.cube.rotation.x += dt * 9;
      const sc = p < 0.3 ? 1 + 0.45 * easeOutBack(p / 0.3) : (1 + 0.45) * (1 - easeInBack((p - 0.3) / 0.7));
      box.cube.scale.setScalar(Math.max(0.001, sc));
      box.ring.scale.setScalar(1 + p * 2.4);
      box.ring.material.opacity = 1 - p;
      if (box.popTimer <= 0) {
        box.pivot.visible = false;
        box.cube.scale.setScalar(1);
        box.ring.scale.setScalar(1);
        box.ring.material.opacity = 1;
      }
    }
    if (box.respawnTimer > 0) {
      box.respawnTimer -= dt;
      if (box.respawnTimer <= 0) {
        box.pivot.visible = true;
        box.growTimer = BOX_GROW_SEC;
      }
      continue;
    }
    // Respawn: grow back in with a little bounce instead of blinking into existence
    if (box.growTimer > 0) {
      box.growTimer = Math.max(0, box.growTimer - dt);
      const g = easeOutBack(1 - box.growTimer / BOX_GROW_SEC);
      box.cube.scale.setScalar(Math.max(0.001, g));
      box.ring.scale.setScalar(Math.max(0.001, g));
    }
    box.cube.rotation.y = time * 1.9 + box.phase;
    box.cube.rotation.x = Math.sin(time * 2.1 + box.phase) * 0.45;
    box.ring.rotation.z = -time * 2.6 + box.phase;
    box.pivot.position.copy(box.basePos).addScaledVector(box.up, Math.sin(time * 3.2 + box.phase) * 0.22);

    // Check pickup by any racer (supports both main road AND Wormhole skinny side-road gift boxes!)
    for (const r of state.racers) {
      if (r.itemCooldown > 0 || r.recoveryState !== 'none' || r.activeJumpDeckIdx >= 0) continue;
      if ((r.airLift || 0) > 1.5) continue; // flying over the cubes on an updraft
      const dims = r.collisionDims || { halfW: 1.72, halfLen: 3.25 };
      let hitBox = false;
      if (box.shortcutIdx >= 0) {
        if (!r.onShortcut || r.activeShortcutIdx !== box.shortcutIdx) continue;
        if (Math.abs(r.scU - box.scU) < 0.05 && Math.abs(r.scLat - box.lat) < dims.halfW + 1.35) hitBox = true;
      } else {
        if (r.onShortcut) continue;
        if (isSegCourse && box.segIdx >= 0) {
          const rSeg = Math.floor((((r.u % 1) + 1) % 1) * segCount) % segCount;
          if (rSeg !== box.segIdx) continue;
        }
        const halfSpanU = Math.max(0.0045, (dims.halfLen + 1.45) / Math.max(400, state.TRACK_LENGTH));
        if (didSweepNearU(r.prevU, r.u, box.u, halfSpanU) && Math.abs(r.lat - box.lat) < dims.halfW + 1.25) hitBox = true;
      }
      if (hitBox) {
        box.respawnTimer = isIntroMode() ? 2.5 : 5.5;
        box.popTimer = BOX_POP_SEC; // spin-and-pop, then hide
        box.growTimer = 0;
        r.itemCooldown = 0.6;
        if (isLocalHumanRacer(r)) {
          sound.playItemPickup();
          addCameraShake(r, 0.12);
        }

        // Burst of golden pickup sparkles aligned with box.up (never into upside-down road deck!)
        for (let k = 0; k < 7; k++) {
          const pVel = new THREE.Vector3((Math.random() - 0.5) * 16, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 16)
            .addScaledVector(box.up, 4 + Math.random() * 8);
          spawnKirbyParticle(
            box.basePos.clone(),
            pVel,
            k % 2 === 0 ? 'yellow' : 'krackle'
          );
        }

        if (isOnline2P() && isLocalHumanRacer(r)) {
          const bIdx = state.itemBoxes.indexOf(box);
          if (bIdx >= 0) sendOnlineMsg({ type: 'event', kind: 'itemBox', boxIdx: bIdx });
        }

        if (!r.heldPowerup && r.rouletteTimer <= 0) {
          if (isLocalHumanRacer(r)) {
            r.rouletteTimer = isIntroMode() ? 0.65 : 1.15;
            r.rouletteTick = 0;
            spawnComicBubble('POWER UP!', r.worldPos, 'action', 1.0);
            sound.playItemTick();
            updatePowerupHUD();
          } else if (!isAnyHumanRacer(r)) {
            r.heldPowerup = pickWeightedPowerup(r);
            r.aiPowerupTimer = 1.8 + Math.random() * 2.8;
          }
        }
        break;
      }
    }
  }

  // Local Human Item Roulette Spin (supports P1, P2 Split-Screen & Online Guest!)
  for (const hr of [state.racers[0], state.racers[1]]) {
    if (!isLocalHumanRacer(hr)) continue;
    if (hr.rouletteTimer > 0) {
      hr.rouletteTimer -= dt;
      hr.rouletteTick -= dt;
      if (hr.rouletteTick <= 0) {
        hr.rouletteTick = 0.085;
        hr.rouletteDisplayIdx = (hr.rouletteDisplayIdx + 1) % POWERUPS.length;
        sound.playItemTick();
        updatePowerupHUD();
      }
      if (hr.rouletteTimer <= 0) {
        hr.heldPowerup = pickWeightedPowerup(hr);
        sound.playItemLock();
        updatePowerupHUD();
        if (hr === getLocalPrimaryRacer()) {
          setCaption('ITEM READY', `${hr.heldPowerup.name} [E]`, 2.8);
          announceSR(`${hr.heldPowerup.name} ready.`);
        }
      }
    }
  }

  // Phantom Warp: leave a trail of fading magenta afterimages
  for (const pr of state.racers) {
    if ((pr.phantomTimer || 0) > 0) {
      pr.ghostTimer = (pr.ghostTimer || 0) - dt;
      if (pr.ghostTimer <= 0) {
        pr.ghostTimer = 0.07;
        spawnGhostFX(pr);
      }
    }
  }

  // Update dropped Kryptonite Mines (spin local crystalPivot so road quaternion NEVER corrupts on upside-down/banked tracks!)
  for (let i = state.activeTraps.length - 1; i >= 0; i--) {
    const trap = state.activeTraps[i];
    trap.age = (trap.age || 0) + dt;
    if (trap.phase === 'forming') {
      // 1) The crystal grows on the dropper's back bumper, sparkles streaming in to it
      trap.phaseT += dt;
      const k = Math.min(1, trap.phaseT / TRAP_FORM_TIME);
      const owner = trap.owner;
      if (owner?.worldPos) {
        trapRearAnchor(owner, trap.mesh.position);
        if (owner.visual?.root) trap.mesh.quaternion.copy(owner.visual.root.quaternion);
      }
      trap.crystalPivot.scale.setScalar(Math.max(0.001, easeOutBack(k) * 0.55));
      trap.crystalPivot.rotation.y += dt * 6;
      trap.crystalMat.emissiveIntensity = 0.65 + Math.sin(trap.age * 30) * 0.35;
      if (Math.random() < 0.7) {
        _trapV.set((Math.random() - 0.5), Math.random() * 0.6, (Math.random() - 0.5)).normalize().multiplyScalar(3.2);
        _trapV2.copy(trap.mesh.position).add(_trapV);
        spawnKirbyParticle(_trapV2, _trapV.clone().multiplyScalar(-4.5), 'krackle');
      }
      if (k >= 1 || !owner || owner.recoveryState !== 'none') {
        // 2) Break off and drop to the road behind the car
        // Land right below where it breaks off (just behind the bumper)
        const dims = owner?.collisionDims || { halfLen: 3.25 };
        const spot = computeTrapSpot(owner || { u: 0, lat: 0, dir: 1 }, dims.halfLen + 3.2);
        trap.u = spot.u;
        trap.segIdx = spot.segIdx;
        trap.lat = spot.lat;
        trap.up = spot.up;
        trap.dropFrom = trap.mesh.position.clone();
        trap.dropFromQuat = trap.mesh.quaternion.clone();
        trap.dropTo = spot.pos;
        trap.dropToQuat = spot.quat;
        trap.phase = 'dropping';
        trap.phaseT = 0;
      }
      continue;
    }
    if (trap.phase === 'dropping') {
      trap.phaseT += dt;
      const k = Math.min(1, trap.phaseT / TRAP_DROP_TIME);
      const fall = k * k; // accelerates down
      trap.mesh.position.lerpVectors(trap.dropFrom, trap.dropTo, fall).addScaledVector(trap.up, Math.sin(k * Math.PI) * 1.1);
      trap.mesh.quaternion.slerpQuaternions(trap.dropFromQuat, trap.dropToQuat, easeOutCubic(k));
      trap.crystalPivot.scale.setScalar(0.55 + 0.45 * easeOutCubic(k));
      trap.crystalPivot.rotation.y += dt * 9;
      if (k >= 1) {
        // Slam: burst + ring ping, then it settles and arms
        trap.phase = 'armed';
        trap.landT = 0;
        trap.ring.visible = true;
        for (let q = 0; q < 12; q++) {
          const a = (q / 12) * Math.PI * 2;
          const v = new THREE.Vector3(Math.cos(a) * 9, 0, Math.sin(a) * 9).addScaledVector(trap.up, 3 + Math.random() * 3);
          spawnKirbyParticle(trap.mesh.position.clone().addScaledVector(trap.up, 0.4), v, q % 3 ? 'krackle' : 'smoke');
        }
        if (trap.owner && isLocalHumanRacer(trap.owner)) sound.playTone(196, 0.12, 'triangle', 0.1);
      }
      continue;
    }
    trap.life -= dt;
    if (trap.armTimer > 0) trap.armTimer -= dt;
    trap.landT = (trap.landT || 0) + dt;
    // Landed: a squash-and-settle on impact; shrinks away when it expires
    const settle = trap.landT < 0.3 ? 1 + Math.sin((trap.landT / 0.3) * Math.PI) * 0.18 : 1;
    const expire = trap.life < 0.35 ? Math.max(0, trap.life / 0.35) : 1;
    trap.mesh.scale.set(expire, Math.max(0.001, expire / settle), expire);
    if (trap.crystalPivot) {
      trap.crystalPivot.rotation.y += dt * 1.8;
      trap.crystalPivot.position.y = trap.crystalBaseY;
    }
    if (trap.landT < 0.45) {
      const ping = 1 + (trap.landT / 0.45) * 1.6;
      trap.ring.scale.set(ping, ping, 1);
      trap.ring.material.opacity = 1;
    }
    if (trap.ring && trap.landT >= 0.45) {
      const pulse = 1 + Math.sin(time * 8) * 0.14;
      trap.ring.scale.set(pulse, pulse, 1);
    }

    let detonated = trap.life <= 0;
    if (!detonated && trap.armTimer <= 0) {
      for (const r of state.racers) {
        if (r.phantomTimer > 0 || r.onShortcut || r.activeJumpDeckIdx >= 0 || r.recoveryState !== 'none') continue;
        if (isSegCourse && trap.segIdx >= 0) {
          const rSeg = Math.floor((((r.u % 1) + 1) % 1) * segCount) % segCount;
          if (rSeg !== trap.segIdx) continue;
        }
        const dims = r.collisionDims || { halfW: 1.72, halfLen: 3.25 };
        const halfSpanU = Math.max(0.0045, (dims.halfLen + 1.45) / Math.max(400, state.TRACK_LENGTH));
        if (didSweepNearU(r.prevU, r.u, trap.u, halfSpanU) && Math.abs(r.lat - trap.lat) < dims.halfW + 1.35) {
          spinOutRacer(r, 'KRYPT-OOF!');
          const tUp = trap.up || worldUp;
          spawnShockwaveFX({ worldPos: trap.mesh.position.clone(), u: trap.u, dir: 1 }, PALETTE.emerald, 0);
          if (isLocalHumanRacer(r)) sound.playPop();
          for (let k = 0; k < 10; k++) {
            const pVel = new THREE.Vector3((Math.random() - 0.5) * 20, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 20)
              .addScaledVector(tUp, 4 + Math.random() * 10);
            spawnKirbyParticle(
              trap.mesh.position.clone().addScaledVector(tUp, 1.0),
              pVel,
              'krackle'
            );
          }
          detonated = true;
          break;
        }
      }
    }
    if (detonated) {
      scene.remove(trap.mesh);
      disposeObject3D(trap.mesh);
      state.activeTraps.splice(i, 1);
    }
  }

  // Update expanded, longer 3D Powerup Animations (aligned to local track f.up so FX NEVER clip upside-down roads!)
  for (let i = state.activePowerFX.length - 1; i >= 0; i--) {
    const fx = state.activePowerFX[i];
    if (fx.delay && fx.delay > 0) {
      fx.delay -= dt;
      if (fx.delay <= 0) {
        fx.mesh.visible = true;
        if (fx.extraMesh) fx.extraMesh.visible = true;
      }
      continue;
    }
    fx.age += dt;
    const t = fx.age / fx.life;
    if (t >= 1) {
      scene.remove(fx.mesh);
      disposeObject3D(fx.mesh);
      if (fx.extraMesh) {
        scene.remove(fx.extraMesh);
        disposeObject3D(fx.extraMesh);
      }
      state.activePowerFX.splice(i, 1);
      continue;
    }
    if (fx.kind === 'ring') {
      if (fx.owner) {
        const rf = Number.isFinite(fx.owner.u) ? sampleDirectedTrack(fx.owner.u, fx.owner.dir || 1) : null;
        const rUp = rf ? rf.up : (fx.up || worldUp);
        fx.mesh.position.copy(fx.owner.worldPos).addScaledVector(rUp, 1.1);
        if (rf) fx.mesh.quaternion.copy(makeTrackQuaternion(rf));
      }
      // Bursts out fast and decelerates; fade lingers a beat, then goes
      const s = 1 + easeOutCubic(t) * 11.5;
      fx.mesh.scale.set(s, 1, s);
      fx.mesh.material.opacity = (1 - t * t) * 0.92;
    } else if (fx.kind === 'trackingBeam') {
      const f = sampleDirectedTrack(fx.attacker.u, fx.attacker.dir || 1);
      const startPos = fx.attacker.worldPos.clone().addScaledVector(f.up, 1.3);
      const tf = fx.target ? sampleDirectedTrack(fx.target.u, fx.target.dir || 1) : null;
      const endPos = fx.target
        ? fx.target.worldPos.clone().addScaledVector(tf ? tf.up : f.up, 1.1)
        : fx.fallbackEnd;
      const fullDist = Math.max(2, startPos.distanceTo(endPos));
      // Beam shoots out from the attacker over ~0.12s, then thins out at the end
      const reach = easeOutCubic(Math.min(1, fx.age / 0.12));
      const dist = Math.max(0.5, fullDist * reach);
      const tipPos = startPos.clone().lerp(endPos, reach);
      fx.mesh.position.copy(startPos).lerp(tipPos, 0.5);
      fx.mesh.lookAt(endPos);
      const thin = t > 0.7 ? 1 - easeOutCubic((t - 0.7) / 0.3) : 1;
      const pulse = thin * (0.85 + Math.sin(time * 42) * 0.25);
      fx.mesh.scale.set(pulse, pulse, dist);
      fx.mesh.material.opacity = Math.min(1, (1 - t) * 1.4);
      // Scorch embers spray off the impact point while the beam is on target
      if (reach > 0.95 && t < 0.75 && Math.random() < 0.8) {
        _fxV.set((Math.random() - 0.5) * 10, 3 + Math.random() * 6, (Math.random() - 0.5) * 10);
        spawnKirbyParticle(endPos, _fxV, Math.random() < 0.5 ? 'yellow' : 'crimson');
      }
      if (fx.extraMesh) {
        fx.extraMesh.visible = reach > 0.95; // impact flare only once the beam arrives
        fx.extraMesh.position.copy(endPos);
        const os = (1.1 + Math.sin(time * 36) * 0.35) * (1 - t * 0.5);
        fx.extraMesh.scale.set(os, os, os);
        fx.extraMesh.material.opacity = (1 - t) * 0.85;
      }
    } else if (fx.kind === 'trackingCone') {
      const f = sampleDirectedTrack(fx.owner.u, fx.owner.dir || 1);
      const carForward = f.tan.clone().multiplyScalar(Math.cos(fx.owner.relYaw || 0))
        .addScaledVector(f.right, Math.sin(fx.owner.relYaw || 0)).normalize();
      fx.mesh.position.copy(fx.owner.worldPos).addScaledVector(f.up, 1.25);
      fx.mesh.lookAt(fx.mesh.position.clone().addScaledVector(carForward, 24));
      fx.mesh.rotateZ(fx.age * 4.5);
      if (t < 0.85) {
        for (let k = 0; k < 3; k++) {
          _fxV.copy(carForward).multiplyScalar(34 + Math.random() * 14)
            .add(_fxV2.set((Math.random() - 0.5) * 9, (Math.random() - 0.3) * 5, (Math.random() - 0.5) * 9));
          spawnKirbyParticle(fx.mesh.position, _fxV, 'krackle');
        }
      }
      const s = 0.85 + Math.sin(t * Math.PI) * 0.45;
      fx.mesh.scale.set(s, s, 1);
      fx.mesh.material.opacity = Math.sin(t * Math.PI) * 0.56;
    } else if (fx.kind === 'chargeFlash') {
      if (fx.owner) {
        const ff = sampleDirectedTrack(fx.owner.u, fx.owner.dir || 1);
        fx.mesh.position.copy(fx.owner.worldPos).addScaledVector(ff.up, 1.5).addScaledVector(ff.tan, 1.6);
      }
      const k = Math.sin(t * Math.PI);
      fx.mesh.scale.setScalar(0.4 + k * 1.4);
      fx.mesh.material.opacity = k * 0.95;
    } else if (fx.kind === 'starburst') {
      // Solar Surge: a ring of sun rays that flares out and spins
      if (fx.owner) {
        const ff = sampleDirectedTrack(fx.owner.u, fx.owner.dir || 1);
        fx.mesh.position.copy(fx.owner.worldPos).addScaledVector(ff.up, 1.2);
        fx.mesh.quaternion.copy(makeTrackQuaternion(ff));
      }
      fx.mesh.rotation.y += dt * 2.5;
      const grow = 0.6 + easeOutCubic(t) * 2.4;
      fx.mesh.scale.set(grow, 1, grow);
      fx.mesh.children.forEach((c) => { c.material.opacity = (1 - t) * 0.9; });
      if (fx.owner && Math.random() < 0.7) {
        spawnKirbyParticle(fx.owner.worldPos, _fxV.set((Math.random() - 0.5) * 4, 2 + Math.random() * 3, (Math.random() - 0.5) * 4), 'yellow');
      }
    } else if (fx.kind === 'dome') {
      // Sonic Shield: a sound-wave dome expanding out to the knock-out radius
      if (fx.owner) fx.mesh.position.copy(fx.owner.worldPos);
      const rad = 2 + easeOutCubic(t) * (fx.radius || 32);
      fx.mesh.scale.setScalar(rad);
      fx.mesh.material.opacity = (1 - t) * 0.32;
    } else if (fx.kind === 'ghost') {
      // Phantom Warp afterimage: stays where it was left and fades
      fx.mesh.material.opacity = (1 - t) * 0.45;
      fx.mesh.scale.setScalar(1 + t * 0.15);
    } else if (fx.kind === 'magnetArc') {
      const fA = sampleDirectedTrack(fx.attacker.u, fx.attacker.dir || 1);
      const fB = sampleDirectedTrack(fx.target.u, fx.target.dir || 1);
      const a = fx.attacker.worldPos.clone().addScaledVector(fA.up, 1.4);
      const b = fx.target.worldPos.clone().addScaledVector(fB.up, 1.4);
      const dist = a.distanceTo(b);
      fx.mesh.visible = dist < 72;
      if (fx.mesh.visible) {
        // Re-jitter the bolt each frame (ends pinned), bowed up a little like a magnetic field line
        const pts = [];
        for (let k = 0; k <= MAGNET_SEGS; k++) {
          const q = k / MAGNET_SEGS;
          const p = a.clone().lerp(b, q).addScaledVector(fA.up, Math.sin(q * Math.PI) * dist * 0.12);
          if (k > 0 && k < MAGNET_SEGS) p.add(_fxV.set((Math.random() - 0.5) * 1.6, (Math.random() - 0.5) * 1.6, (Math.random() - 0.5) * 1.6));
          pts.push(p);
        }
        fx.mesh.children.forEach((seg, k) => {
          const p0 = pts[k];
          const p1 = pts[k + 1];
          seg.position.copy(p0).lerp(p1, 0.5);
          seg.lookAt(p1);
          const th = 0.8 + Math.random() * 0.8;
          seg.scale.set(th, th, Math.max(0.1, p0.distanceTo(p1)));
        });
        fx.mesh.position.set(0, 0, 0);
        fx.mesh.quaternion.identity();
        fx.mesh.material.opacity = Math.min(1, t / 0.12) * (1 - t * t) * 0.95;
        // Speed sparks pulled from the rival back to the caster
        if (Math.random() < 0.6) {
          _fxV.copy(a).sub(b).multiplyScalar(1.6);
          spawnKirbyParticle(b, _fxV, 'yellow');
        }
      }
    } else if (fx.kind === 'meteor') {
      // Homing meteor descends along target's local tf.up (never flies through the solid road deck upside-down!)
      const tf = sampleDirectedTrack(fx.target.u, fx.target.dir || 1);
      const landPos = fx.target.worldPos.clone();
      if (fx.extraMesh) {
        fx.extraMesh.position.copy(landPos).addScaledVector(tf.up, 0.4);
        fx.extraMesh.quaternion.copy(makeTrackQuaternion(tf));
        const rp = 1 + Math.sin(time * 22) * 0.22;
        fx.extraMesh.scale.set(rp, 1, rp);
      }
      if (t < 0.68) {
        const ft = t / 0.68;
        const height = THREE.MathUtils.lerp(68, 1.8, ft * ft);
        fx.mesh.position.copy(landPos)
          .addScaledVector(tf.up, height)
          .addScaledVector(tf.right, (1 - ft) * 14)
          .addScaledVector(tf.tan, (1 - ft) * -10);
        fx.mesh.rotation.x += dt * 8;
        fx.mesh.rotation.y += dt * 6;
        if (Math.random() < 0.65) {
          spawnKirbyParticle(fx.mesh.position.clone(), tf.up.clone().multiplyScalar(6), 'crimson');
        }
        if (Math.random() < 0.5) spawnKirbyParticle(fx.mesh.position.clone(), tf.up.clone().multiplyScalar(3), 'smoke');
      } else {
        if (!fx.impacted) {
          fx.impacted = true;
          sound.playImpact(0.95);
          const impactOwner = { worldPos: landPos, u: fx.target.u, dir: fx.target.dir || 1 };
          spawnShockwaveFX(impactOwner, PALETTE.crimson, 0);
          spawnShockwaveFX(impactOwner, PALETTE.yellow, 0.14);
          spawnComicBubble('METEOR SMASH!', landPos, 'impact', 1.32);
          for (const r of state.racers) {
            if (r.recoveryState !== 'none' || r.invulnTimer > 0) continue;
            if (r.worldPos.distanceTo(landPos) < 16) {
              spinOutRacer(r, 'KRAK-OOM!', 2.1);
            }
          }
        }
        const bt = (t - 0.68) / 0.32;
        // When the meteor lands on a local player, the chase camera sits right behind the blast:
        // keep that explosion small and brief so it no longer fills the whole screen.
        const onLocalPlayer = isLocalHumanRacer(fx.target);
        const bs = 1 + bt * (onLocalPlayer ? 1.3 : 3.8);
        fx.mesh.position.copy(landPos);
        fx.mesh.scale.set(bs, bs, bs);
        fx.mesh.visible = bt < (onLocalPlayer ? 0.45 : 0.88);
        if (fx.extraMesh) fx.extraMesh.visible = false;
      }
    }
  }
}

