import * as THREE from 'three';
import { PALETTE, SHORTCUT_WIDTH } from '../config/constants.js';
import { state } from '../state/gameState.js';
import { makeSeededRand } from '../utils/rng.js';
import {
  worldGroup,
  attachInkOutline,
  toonMat,
} from '../rendering/scene.js';
import { getBuildingTextures, getHarbourWaterTexture, getCanyonStrataTexture, getCarnivalStripeTexture, getOceanTexture } from '../rendering/textures.js';
import { beatLightMat, registerCarnivalRide } from './carnival.js';
import {
  getRoadDeckInfo,
  sampleTrack,
  makeTrackQuaternion,
} from './trackEngine.js';

// Precomputed flat [x, z, extra, ...] track clearance cache rebuilt once per loadCourse()
let _clearanceSamples = new Float32Array(0);

export function rebuildTrackClearanceCache() {
  const pts = [];
  const halfW = state.TRACK_WIDTH * 0.5;
  for (let i = 0; i < state.TRACK_SAMPLES; i += 2) {
    const p = state.trackFrames[i].pos;
    const info = getRoadDeckInfo(i / state.TRACK_SAMPLES);
    const extra = (info.isSplit && info.rightDeck)
      ? Math.max(0, Math.max(Math.abs(info.leftDeck.min), Math.abs(info.rightDeck.max)) - halfW)
      : 0;
    pts.push(p.x, p.z, extra);
  }
  if (state.shortcutTracks && state.shortcutTracks.length) {
    for (const scT of state.shortcutTracks) {
      for (let i = 0; i < scT.frames.length; i += 2) {
        const p = scT.frames[i].pos;
        pts.push(p.x, p.z, 0);
      }
    }
  }
  if (state.courseFeatures && state.courseFeatures.jumpDecks && state.courseFeatures.jumpDecks.length) {
    for (const jd of state.courseFeatures.jumpDecks) {
      for (let i = 0; i < jd.frames.length; i += 2) {
        const p = jd.frames[i].pos;
        pts.push(p.x, p.z, 0);
      }
    }
  }
  _clearanceSamples = Float32Array.from(pts);
}

export function minDistToCurrentTrack(x, z) {
  let minD = Infinity;
  const arr = _clearanceSamples;
  for (let i = 0; i < arr.length; i += 3) {
    const dx = x - arr[i];
    const dz = z - arr[i + 1];
    const d = Math.hypot(dx, dz) - arr[i + 2];
    if (d < minD) minD = d;
  }
  return minD;
}

export function buildMetropolisSkyline() {
  const bldgTextures = getBuildingTextures();
  const sharedBldgMats = bldgTextures.map((tex) => toonMat(0xffffff, { map: tex }));
  const neonMats = [
    new THREE.MeshBasicMaterial({ color: PALETTE.cyan }),
    new THREE.MeshBasicMaterial({ color: PALETTE.crimson }),
    new THREE.MeshBasicMaterial({ color: PALETTE.yellow })
  ];

  const rand = makeSeededRand(1954);

  // Iconic "Daily Globe" Art Deco Landmark Towers!
  const globeSites = [
    { x: -64, z: -70, h: 118, r: 16 },
    { x: 145, z: -30, h: 132, r: 18 }
  ];

  globeSites.forEach((site, idx) => {
    const tower = new THREE.Group();
    tower.position.set(site.x, -54, site.z);

    const tiers = [
      { w: 34, h: site.h * 0.48, y: site.h * 0.24 },
      { w: 25, h: site.h * 0.34, y: site.h * 0.65 },
      { w: 16, h: site.h * 0.22, y: site.h * 0.92 }
    ];
    tiers.forEach((t, ti) => {
      const geo = new THREE.BoxGeometry(t.w, t.h, t.w);
      const tex = bldgTextures[(idx + ti) % bldgTextures.length];
      const mesh = new THREE.Mesh(geo, toonMat(0xffffff, { map: tex }));
      mesh.position.y = t.y;
      attachInkOutline(mesh, 0.45);
      tower.add(mesh);

      const band = new THREE.Mesh(
        new THREE.BoxGeometry(t.w + 0.8, 1.4, t.w + 0.8),
        neonMats[(idx + ti) % neonMats.length]
      );
      band.position.y = t.y + t.h * 0.5 - 1.2;
      tower.add(band);
    });

    const globeY = site.h * 1.03 + site.r + 4;
    const ped = new THREE.Mesh(
      new THREE.CylinderGeometry(3.2, 6.2, 10, 8),
      toonMat(PALETTE.yellow)
    );
    ped.position.y = globeY - site.r - 3;
    attachInkOutline(ped, 0.25);
    tower.add(ped);

    const globePivot = new THREE.Group();
    globePivot.position.y = globeY;

    const globeMesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(site.r, 2),
      toonMat(PALETTE.yellow, { emissive: 0xaa6c00, emissiveIntensity: 0.45 })
    );
    attachInkOutline(globeMesh, 0.65);
    globePivot.add(globeMesh);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(site.r * 1.42, 1.35, 8, 36),
      new THREE.MeshBasicMaterial({ color: idx === 0 ? PALETTE.cyan : PALETTE.crimson })
    );
    ring.rotation.x = Math.PI * 0.36;
    ring.rotation.y = 0.4;
    attachInkOutline(ring, 0.35, [1.03, 1.03, 1.28]);
    globePivot.add(ring);

    tower.add(globePivot);
    state.animatedGlobes.push(globePivot);
    worldGroup.add(tower);
  });

  let placed = 0;
  let attempts = 0;
  while (placed < 58 && attempts < 750) {
    attempts++;
    const x = (rand() - 0.38) * 940;
    const z = (rand() - 0.48) * 940;
    const w = 18 + rand() * 24;
    const d = 18 + rand() * 24;
    const clearance = Math.max(w, d) * 0.72 + state.TRACK_WIDTH * 0.7 + 14;

    if (minDistToCurrentTrack(x, z) < clearance) continue;
    if (globeSites.some((g) => Math.hypot(x - g.x, z - g.z) < 55)) continue;

    const h = 65 + rand() * 145;
    const bGroup = new THREE.Group();
    bGroup.position.set(x, -54, z);

    const texIdx = Math.floor(rand() * bldgTextures.length);
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      sharedBldgMats[texIdx]
    );
    body.position.y = h * 0.5;
    attachInkOutline(body, 0.42);
    bGroup.add(body);

    const crownH = 14 + rand() * 26;
    const crown = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.64, crownH, d * 0.64),
      sharedBldgMats[texIdx]
    );
    crown.position.y = h + crownH * 0.5;
    attachInkOutline(crown, 0.35);
    bGroup.add(crown);

    const nMat = neonMats[placed % neonMats.length];
    const neonBand = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.68, 1.4, d * 0.68),
      nMat
    );
    neonBand.position.y = h + crownH - 1.5;
    bGroup.add(neonBand);

    if (rand() > 0.35) {
      const spireH = 18 + rand() * 28;
      const spire = new THREE.Mesh(
        new THREE.ConeGeometry(w * 0.14, spireH, 4),
        toonMat(PALETTE.cyan)
      );
      spire.position.y = h + crownH + spireH * 0.5;
      spire.rotation.y = Math.PI / 4;
      attachInkOutline(spire, 0.24);
      bGroup.add(spire);
    }

    if (placed % 9 === 0) {
      const beamPivot = new THREE.Group();
      beamPivot.position.y = h + crownH;
      const beamGeo = new THREE.ConeGeometry(16, 220, 12, 1, true);
      beamGeo.translate(0, 110, 0);
      const beamMat = new THREE.MeshBasicMaterial({
        color: placed % 18 === 0 ? PALETTE.cyan : PALETTE.yellow,
        transparent: true,
        opacity: 0.09,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      });
      beamPivot.add(new THREE.Mesh(beamGeo, beamMat));
      bGroup.add(beamPivot);
      state.searchlights.push({ pivot: beamPivot, phase: rand() * Math.PI * 2 });
    }

    worldGroup.add(bGroup);
    placed++;
  }
}

export function buildFortressDecor(course) {
  let seed = 1938; // Action Comics #1 year!
  function rand() {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  }

  const iceMats = [
    toonMat(0x52e5ff, { emissive: 0x004866, emissiveIntensity: 0.35 }),
    toonMat(0x1f62b8, { emissive: 0x071f4a, emissiveIntensity: 0.35 }),
    toonMat(0xdbfaff, { emissive: 0x165e78, emissiveIntensity: 0.28 })
  ];
  const kryptoniteMat = toonMat(PALETTE.emerald, { emissive: 0x00a846, emissiveIntensity: 0.6 });
  const goldCrestMat = toonMat(PALETTE.yellow, { emissive: 0xaa6600, emissiveIntensity: 0.45 });

  // 1. Glowing Emerald Kryptonite Crystal Pillars rising beneath both Split-Track Chasms!
  course.splits.forEach((sp) => {
    for (let k = 0; k < 7; k++) {
      const u = THREE.MathUtils.lerp(sp.start + 0.02, sp.end - 0.02, k / 6);
      const f = sampleTrack(u);
      const cluster = new THREE.Group();
      cluster.position.copy(f.pos).add(new THREE.Vector3(0, -32, 0));

      for (let j = 0; j < 3; j++) {
        const h = 24 + rand() * 14;
        const r = 2.6 + rand() * 2.2;
        const shard = new THREE.Mesh(new THREE.CylinderGeometry(0.4, r, h, 6), kryptoniteMat);
        shard.position.set((j - 1) * 3.0, h * 0.4, (rand() - 0.5) * 4);
        shard.rotation.z = (j - 1) * 0.22;
        attachInkOutline(shard, 0.25);
        cluster.add(shard);
      }
      worldGroup.add(cluster);
    }
  });

  // 2. Heroic Fortress Citadel Monuments with Spinning Golden Kryptonian Diamond Crests!
  const citadelSites = [
    { x: 245, z: -140, h: 125 },
    { x: 180, z: 185, h: 138 },
    { x: -110, z: -40, h: 112 }
  ];
  citadelSites.forEach((site, idx) => {
    const citadel = new THREE.Group();
    citadel.position.set(site.x, -56, site.z);

    // Cluster of towering Fortress crystals
    for (let s = 0; s < 5; s++) {
      const ang = (s / 5) * Math.PI * 2;
      const dist = s === 0 ? 0 : 16;
      const sh = s === 0 ? site.h : site.h * (0.55 + rand() * 0.3);
      const sr = s === 0 ? 11 : 7.5;
      const spire = new THREE.Mesh(
        new THREE.CylinderGeometry(1.4, sr, sh, 6),
        iceMats[(idx + s) % iceMats.length]
      );
      spire.position.set(Math.cos(ang) * dist, sh * 0.5, Math.sin(ang) * dist);
      spire.rotation.z = Math.cos(ang) * 0.14;
      spire.rotation.x = Math.sin(ang) * 0.14;
      attachInkOutline(spire, 0.52);
      citadel.add(spire);
    }

    // Giant Spinning Golden Kryptonian Diamond Emblem hovering above the Fortress!
    const crestPivot = new THREE.Group();
    crestPivot.position.y = site.h + 26;
    const diamond = new THREE.Mesh(new THREE.OctahedronGeometry(16, 0), goldCrestMat);
    diamond.scale.set(1.15, 1.35, 0.45);
    attachInkOutline(diamond, 0.65);
    crestPivot.add(diamond);

    const crimsonCore = new THREE.Mesh(
      new THREE.OctahedronGeometry(9.5, 0),
      new THREE.MeshBasicMaterial({ color: PALETTE.crimson })
    );
    crimsonCore.scale.set(1.1, 1.25, 0.52);
    crestPivot.add(crimsonCore);

    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(23, 1.4, 8, 32),
      new THREE.MeshBasicMaterial({ color: PALETTE.cyan })
    );
    halo.rotation.x = Math.PI * 0.4;
    crestPivot.add(halo);

    citadel.add(crestPivot);
    state.animatedGlobes.push(crestPivot);
    worldGroup.add(citadel);
  });

  // 3. 75 Towering Cel-Shaded Arctic Ice Spires & Floating Comic Monoliths encircling the valley
  let placed = 0;
  let attempts = 0;
  while (placed < 75 && attempts < 1100) {
    attempts++;
    const x = (rand() - 0.32) * 1450;
    const z = (rand() - 0.46) * 1450;
    const rad = 7 + rand() * 14;
    const clearance = rad + 42;
    if (minDistToCurrentTrack(x, z) < clearance) continue;
    if (citadelSites.some((c) => Math.hypot(x - c.x, z - c.z) < 65)) continue;

    const h = 75 + rand() * 165;
    const spireGroup = new THREE.Group();
    spireGroup.position.set(x, -56, z);

    const mat = placed % 7 === 0 ? kryptoniteMat : iceMats[placed % iceMats.length];
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(1.2, rad, h, 6), mat);
    spire.position.y = h * 0.5;
    spire.rotation.z = (rand() - 0.5) * 0.32;
    spire.rotation.x = (rand() - 0.5) * 0.32;
    attachInkOutline(spire, 0.48);
    spireGroup.add(spire);

    // Glowing neon comic ring collar on select crystal spires
    if (placed % 4 === 0) {
      const collar = new THREE.Mesh(
        new THREE.TorusGeometry(rad * 0.9, 0.8, 6, 18),
        new THREE.MeshBasicMaterial({ color: placed % 8 === 0 ? PALETTE.yellow : PALETTE.cyan })
      );
      collar.rotation.x = Math.PI / 2;
      collar.position.y = h * 0.72;
      spireGroup.add(collar);
    }

    // Aurora spotlight beams
    if (placed % 12 === 0) {
      const beamPivot = new THREE.Group();
      beamPivot.position.y = h;
      const beamGeo = new THREE.ConeGeometry(18, 260, 10, 1, true);
      beamGeo.translate(0, 130, 0);
      beamPivot.add(new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({
        color: placed % 24 === 0 ? PALETTE.emerald : PALETTE.cyan,
        transparent: true,
        opacity: 0.085,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })));
      spireGroup.add(beamPivot);
      state.searchlights.push({ pivot: beamPivot, phase: rand() * Math.PI * 2 });
    }

    worldGroup.add(spireGroup);
    placed++;
  }
}

// Course 3 Decor: Jack Kirby Cosmic / Brainiac Phantom Zone Nexus!
export function buildPhantomDecor(_course) {
  let seed = 1971; // Fourth World Kirby era!
  function rand() {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  }

  const violetMat = toonMat(0x3a1478, { emissive: 0x1a063d, emissiveIntensity: 0.45 });
  const obsidianMat = toonMat(0x1b0b38, { emissive: 0x0e0421, emissiveIntensity: 0.35 });
  const magentaNeon = new THREE.MeshBasicMaterial({ color: 0xff00a8 });
  const emeraldNeon = new THREE.MeshBasicMaterial({ color: PALETTE.emerald });
  const goldNeon = new THREE.MeshBasicMaterial({ color: PALETTE.yellow });

  // 1. Giant Spinning Cosmic Nexus Gyroscope Rings hovering in the central Phantom Void!
  const nexusSites = [
    { x: 240, y: 120, z: -155, r: 34 },
    { x: -165, y: 85, z: 35, r: 28 },
    { x: 185, y: 98, z: 225, r: 30 }
  ];
  nexusSites.forEach((ns, idx) => {
    const pivot = new THREE.Group();
    pivot.position.set(ns.x, ns.y, ns.z);

    const core = new THREE.Mesh(
      new THREE.OctahedronGeometry(ns.r * 0.42, 0),
      toonMat(idx % 2 === 0 ? PALETTE.yellow : 0xff00a8, { emissive: 0x660044, emissiveIntensity: 0.5 })
    );
    attachInkOutline(core, 0.65);
    pivot.add(core);

    const r1 = new THREE.Mesh(
      new THREE.TorusGeometry(ns.r, 1.8, 8, 32),
      idx % 2 === 0 ? magentaNeon : emeraldNeon
    );
    attachInkOutline(r1, 0.38, [1.02, 1.02, 1.3]);
    pivot.add(r1);

    const r2 = new THREE.Mesh(
      new THREE.TorusGeometry(ns.r * 0.72, 1.4, 8, 28),
      goldNeon
    );
    r2.rotation.x = Math.PI * 0.5;
    r2.rotation.y = 0.6;
    pivot.add(r2);

    state.animatedGlobes.push(pivot);
    worldGroup.add(pivot);
  });

  // 2. Floating Inverted Cosmic Pyramids & Brainiac Bio-Tech Obelisks!
  let placed = 0;
  let attempts = 0;
  while (placed < 72 && attempts < 1100) {
    attempts++;
    const x = (rand() - 0.38) * 1550;
    const z = (rand() - 0.48) * 1550;
    const rad = 8 + rand() * 14;
    if (minDistToCurrentTrack(x, z) < rad + 44) continue;

    const h = 65 + rand() * 155;
    const g = new THREE.Group();
    const isFloating = placed % 3 === 0;
    g.position.set(x, isFloating ? (25 + rand() * 90) : -64, z);

    if (isFloating) {
      // Floating inverted Jack Kirby Cosmic Pyramid!
      const pyr = new THREE.Mesh(
        new THREE.ConeGeometry(rad * 1.15, rad * 2.2, 4),
        placed % 6 === 0 ? violetMat : obsidianMat
      );
      pyr.rotation.x = Math.PI;
      pyr.rotation.y = rand() * Math.PI;
      attachInkOutline(pyr, 0.55);
      g.add(pyr);

      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(rad * 1.35, 0.9, 6, 20),
        placed % 2 === 0 ? magentaNeon : emeraldNeon
      );
      halo.rotation.x = Math.PI / 2;
      halo.position.y = rad * 0.35;
      g.add(halo);
      state.animatedGlobes.push(g);
    } else {
      // Towering Octagonal Brainiac Citadel Monolith
      const tower = new THREE.Mesh(
        new THREE.CylinderGeometry(rad * 0.55, rad, h, 8),
        placed % 2 === 0 ? violetMat : obsidianMat
      );
      tower.position.y = h * 0.5;
      attachInkOutline(tower, 0.5);
      g.add(tower);

      // Glowing neon Kirby-tech rings wrapping the monolith
      for (let k = 0; k < 2; k++) {
        const band = new THREE.Mesh(
          new THREE.TorusGeometry(rad * (0.85 - k * 0.18), 0.9, 6, 16),
          (placed + k) % 3 === 0 ? magentaNeon : ((placed + k) % 3 === 1 ? emeraldNeon : goldNeon)
        );
        band.rotation.x = Math.PI / 2;
        band.position.y = h * (0.48 + k * 0.34);
        g.add(band);
      }

      if (placed % 10 === 0) {
        const beamPivot = new THREE.Group();
        beamPivot.position.y = h;
        const beamGeo = new THREE.ConeGeometry(18, 280, 10, 1, true);
        beamGeo.translate(0, 140, 0);
        beamPivot.add(new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({
          color: placed % 20 === 0 ? 0xff00a8 : PALETTE.emerald,
          transparent: true,
          opacity: 0.09,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending
        })));
        g.add(beamPivot);
        state.searchlights.push({ pivot: beamPivot, phase: rand() * Math.PI * 2 });
      }
    }

    worldGroup.add(g);
    placed++;
  }
}

// Issue #4 Skyscraper Canyon & Central Corkscrew Mega-Spire Builder!
export function buildSkyscraperDecor(course) {
  const bldgTextures = getBuildingTextures();
  const sharedBldgMats = bldgTextures.map((tex) => toonMat(0xffffff, { map: tex }));
  const goldMat = toonMat(PALETTE.yellow, { emissive: 0x664400, emissiveIntensity: 0.4 });
  const cyanNeon = new THREE.MeshBasicMaterial({ color: PALETTE.cyan });
  const goldNeon = new THREE.MeshBasicMaterial({ color: PALETTE.yellow });
  const crimsonNeon = new THREE.MeshBasicMaterial({ color: PALETTE.crimson });
  const neonMats = [cyanNeon, goldNeon, crimsonNeon];

  // 1. COLOSSAL CENTRAL "DAILY PLANET MEGA-SPIRE" RIGHT INSIDE THE 2.5-LOOP CORKSCREW!
  if (course.corkscrewCenter) {
    const { x: cx, z: cz } = course.corkscrewCenter;
    const spireGroup = new THREE.Group();
    spireGroup.position.set(cx, -68, cz);

    const baseMat = toonMat(0xffffff, { map: bldgTextures[0] });
    const midMat = toonMat(0xffffff, { map: bldgTextures[1] });
    const topMat = toonMat(0xffffff, { map: bldgTextures[2] });

    // Tier 1 (Massive Art Deco Base: y=-68..105 -> height 173, width 74 — generous 37m clearance to corkscrew!)
    const t1 = new THREE.Mesh(new THREE.BoxGeometry(74, 173, 74), baseMat);
    t1.position.y = 86.5;
    attachInkOutline(t1, 0.75);
    spireGroup.add(t1);

    // Tier 2 (Stepped Mid Tower: y=105..195 -> height 90, width 56)
    const t2 = new THREE.Mesh(new THREE.BoxGeometry(56, 90, 56), midMat);
    t2.position.y = 173 + 45;
    attachInkOutline(t2, 0.65);
    spireGroup.add(t2);

    // Tier 3 (Golden Art Deco Crown: y=195..252 -> height 57, width 36)
    const t3 = new THREE.Mesh(new THREE.BoxGeometry(36, 57, 36), topMat);
    t3.position.y = 263 + 28.5;
    attachInkOutline(t3, 0.55);
    spireGroup.add(t3);

    // Glowing Neon Art Deco Architectural Bands visible as you spiral UP the corkscrew!
    [105, 148, 192, 232, 265, 315].forEach((bandY, bi) => {
      const bw = bandY < 175 ? 76.4 : (bandY < 265 ? 58.2 : 38.2);
      const band = new THREE.Mesh(
        new THREE.BoxGeometry(bw, 2.2, bw),
        bi % 3 === 0 ? goldNeon : (bi % 3 === 1 ? cyanNeon : crimsonNeon)
      );
      band.position.y = bandY;
      spireGroup.add(band);
    });

    // Colossal Spinning Golden Daily Planet Globe at the Summit (y = 278 world!)
    const globePivot = new THREE.Group();
    globePivot.position.y = 342;
    const globe = new THREE.Mesh(new THREE.SphereGeometry(22, 18, 14), goldMat);
    attachInkOutline(globe, 0.65);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(32, 2.2, 8, 28), cyanNeon);
    ring.rotation.x = Math.PI * 0.36;
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(37, 1.3, 6, 28), crimsonNeon);
    ring2.rotation.x = -Math.PI * 0.34;
    globePivot.add(globe, ring, ring2);
    spireGroup.add(globePivot);
    state.animatedGlobes.push(globePivot);

    // Twin Sky-Sweeping Comic Searchlights from the Mega-Spire Crown
    [-18, 18].forEach((sx, si) => {
      const beamPivot = new THREE.Group();
      beamPivot.position.set(sx, 322, 0);
      const beamGeo = new THREE.ConeGeometry(24, 340, 10, 1, true);
      beamGeo.translate(0, 170, 0);
      beamPivot.add(new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({
        color: si === 0 ? PALETTE.yellow : PALETTE.cyan,
        transparent: true,
        opacity: 0.09,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })));
      spireGroup.add(beamPivot);
      state.searchlights.push({ pivot: beamPivot, phase: si * 2.1 });
    });

    worldGroup.add(spireGroup);
  }

  // 2. DENSE HIGH-ALTITUDE ART DECO SKYSCRAPER CANYON (78+ Soaring Towers!)
  let seed = 1938;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  let placed = 0;
  let attempts = 0;
  while (placed < 78 && attempts < 700) {
    attempts++;
    const x = (rand() - 0.5) * 1180 + 40;
    const z = (rand() - 0.5) * 1050 + 20;
    // Keep clear of central corkscrew mega-spire AND all track decks/splits
    if (course.corkscrewCenter && Math.hypot(x - course.corkscrewCenter.x, z - course.corkscrewCenter.z) < 152) continue;
    const w = 24 + rand() * 34;
    const d = 24 + rand() * 34;
    if (minDistToCurrentTrack(x, z) < Math.max(w, d) * 0.72 + 30) continue;
    const h = 145 + rand() * 195; // Towering skyscrapers soaring up to y = +270!
    const bGroup = new THREE.Group();
    bGroup.position.set(x, -68, z);

    const texMat = sharedBldgMats[placed % sharedBldgMats.length];
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), texMat);
    body.position.y = h * 0.5;
    attachInkOutline(body, 0.55);
    bGroup.add(body);

    // Stepped Art Deco Upper Crown
    const ch = 22 + rand() * 34;
    const crown = new THREE.Mesh(new THREE.BoxGeometry(w * 0.66, ch, d * 0.66), texMat);
    crown.position.y = h + ch * 0.5;
    attachInkOutline(crown, 0.45);
    bGroup.add(crown);

    // Neon Rooftop Band & Spire
    const nMat = neonMats[placed % neonMats.length];
    const band = new THREE.Mesh(new THREE.BoxGeometry(w + 1.4, 2.0, d + 1.4), nMat);
    band.position.y = h - 4;
    bGroup.add(band);

    if (placed % 4 === 0) {
      // Golden Metropolis Mini-Globe on Rooftop!
      const gp = new THREE.Group();
      gp.position.y = h + ch + 11;
      const gl = new THREE.Mesh(new THREE.SphereGeometry(8.5, 12, 10), goldMat);
      attachInkOutline(gl, 0.35);
      const gr = new THREE.Mesh(new THREE.TorusGeometry(12.5, 1.0, 6, 18), cyanNeon);
      gr.rotation.x = Math.PI * 0.38;
      gp.add(gl, gr);
      bGroup.add(gp);
      state.animatedGlobes.push(gp);
    } else {
      // Art Deco Needle Spire
      const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 2.8, 36, 6), goldMat);
      spire.position.y = h + ch + 18;
      attachInkOutline(spire, 0.25);
      bGroup.add(spire);
    }

    if (placed % 12 === 0) {
      const beamPivot = new THREE.Group();
      beamPivot.position.y = h + ch;
      const beamGeo = new THREE.ConeGeometry(16, 280, 10, 1, true);
      beamGeo.translate(0, 140, 0);
      beamPivot.add(new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({
        color: placed % 24 === 0 ? PALETTE.yellow : PALETTE.cyan,
        transparent: true,
        opacity: 0.08,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })));
      bGroup.add(beamPivot);
      state.searchlights.push({ pivot: beamPivot, phase: rand() * Math.PI * 2 });
    }

    worldGroup.add(bGroup);
    placed++;
  }
}

// Issue #5 Outer Space Ambiance: Ringed Krypton Planet, Orbital Space Rings & Floating Cel-Shaded Asteroids!
export function buildSpaceDecor(_course) {
  const cyanNeon = new THREE.MeshBasicMaterial({ color: PALETTE.cyan });
  const goldNeon = new THREE.MeshBasicMaterial({ color: PALETTE.yellow });
  const magentaNeon = new THREE.MeshBasicMaterial({ color: 0xff00a8 });
  const emeraldNeon = new THREE.MeshBasicMaterial({ color: PALETTE.emerald });

  // 1. GIANT COMIC RINGED PLANET FLOATING IN THE COSMIC CENTER!
  const planetPivot = new THREE.Group();
  planetPivot.position.set(110, 145, 20);
  const planet = new THREE.Mesh(
    new THREE.SphereGeometry(78, 22, 16),
    toonMat(0x2d1878, { emissive: 0x160a44, emissiveIntensity: 0.45 })
  );
  attachInkOutline(planet, 1.8);
  const pRing1 = new THREE.Mesh(new THREE.TorusGeometry(118, 5.5, 8, 42), cyanNeon);
  pRing1.rotation.x = Math.PI * 0.42;
  pRing1.rotation.y = 0.28;
  const pRing2 = new THREE.Mesh(new THREE.TorusGeometry(136, 3.2, 6, 42), goldNeon);
  pRing2.rotation.x = Math.PI * 0.42;
  pRing2.rotation.y = 0.28;
  planetPivot.add(planet, pRing1, pRing2);
  worldGroup.add(planetPivot);
  state.animatedGlobes.push(planetPivot);

  // 2. SECOND CRIMSON GAS GIANT OVER THE WESTERN WORMHOLE CANYON!
  const moonPivot = new THREE.Group();
  moonPivot.position.set(-515, 208, -45);
  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(54, 18, 14),
    toonMat(PALETTE.crimson, { emissive: 0x55081a, emissiveIntensity: 0.4 })
  );
  attachInkOutline(moon, 1.4);
  const mRing = new THREE.Mesh(new THREE.TorusGeometry(82, 3.6, 6, 34), magentaNeon);
  mRing.rotation.x = Math.PI * 0.35;
  moonPivot.add(moon, mRing);
  worldGroup.add(moonPivot);
  state.animatedGlobes.push(moonPivot);

  // 3. GOLDEN ORBITAL SPACE STATION RINGS FRAMING THE FLOATING STREETS (oriented along road & spinning cleanly around Z!)
  [
    { u: 0.14, r: 34, mat: cyanNeon },
    { u: 0.38, r: 52, mat: goldNeon },
    { u: 0.62, r: 52, mat: magentaNeon },
    { u: 0.86, r: 42, mat: emeraldNeon }
  ].forEach((st) => {
    const f = sampleTrack(st.u);
    const ringG = new THREE.Group();
    ringG.position.copy(f.pos).addScaledVector(f.up, 2.0);
    ringG.quaternion.copy(makeTrackQuaternion(f));
    const spinner = new THREE.Group();
    const outer = new THREE.Mesh(new THREE.TorusGeometry(st.r, 1.8, 8, 32), toonMat(0x1f2d5e));
    attachInkOutline(outer, 0.35);
    const glow = new THREE.Mesh(new THREE.TorusGeometry(st.r - 2.1, 0.75, 6, 32), st.mat);
    spinner.add(outer, glow);
    ringG.add(spinner);
    worldGroup.add(ringG);
    state.animatedPortals.push(spinner);
  });

  // 4. FLOATING CEL-SHADED ASTEROID FIELD & COSMIC STAR-CRYSTALS (75 drifting rocks!)
  let seed = 2001;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const rockMats = [
    toonMat(0x2c3357),
    toonMat(0x3f2461),
    toonMat(0x1d405c)
  ];
  let placed = 0, attempts = 0;
  while (placed < 75 && attempts < 600) {
    attempts++;
    const x = (rand() - 0.5) * 1250 + 40;
    const y = -10 + rand() * 235;
    const z = (rand() - 0.5) * 1150 + 60;
    const rad = 5 + rand() * 14;
    if (minDistToCurrentTrack(x, z) < rad + 36) continue;
    const ast = new THREE.Mesh(
      new THREE.DodecahedronGeometry(rad, 0),
      rockMats[placed % rockMats.length]
    );
    ast.position.set(x, y, z);
    ast.scale.set(0.8 + rand() * 0.6, 0.7 + rand() * 0.6, 0.8 + rand() * 0.6);
    ast.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    attachInkOutline(ast, 0.38);
    if (placed % 6 === 0) {
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(rad * 1.45, 0.55, 6, 16),
        placed % 12 === 0 ? cyanNeon : goldNeon
      );
      halo.rotation.x = Math.PI / 2;
      ast.add(halo);
    }
    worldGroup.add(ast);
    if (placed % 3 === 0) state.animatedGlobes.push(ast);
    placed++;
  }
}

// ==================== 7 NEW SUPERHERO DECOR BUILDERS ====================


export function buildGothamDecor(_course) {
  const rand = makeSeededRand(1939);
  const stoneMat = toonMat(0x1a1c28);
  const darkMat = toonMat(0x10111a);
  const amberNeon = new THREE.MeshBasicMaterial({ color: 0xffca28 });
  const orangeNeon = new THREE.MeshBasicMaterial({ color: 0xff6d00 });

  // Giant Bat-Signal Searchlight Tower shining into the Gotham night!
  const sigTower = new THREE.Group();
  sigTower.position.set(175, -54, -180);
  const base = new THREE.Mesh(new THREE.BoxGeometry(36, 155, 36), stoneMat);
  base.position.y = 77.5;
  attachInkOutline(base, 0.55);
  const beamPivot = new THREE.Group();
  beamPivot.position.y = 158;
  const beamGeo = new THREE.ConeGeometry(44, 420, 16, 1, true);
  beamGeo.translate(0, 210, 0);
  beamPivot.add(new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({
    color: 0xffea00, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending
  })));
  // Glowing circular Bat-Signal disc high in the clouds!
  const disc = new THREE.Mesh(new THREE.CircleGeometry(32, 24), new THREE.MeshBasicMaterial({ color: 0xffea00, side: THREE.DoubleSide }));
  disc.position.set(0, 320, 0);
  disc.rotation.x = Math.PI * 0.42;
  const emblem = new THREE.Mesh(new THREE.BoxGeometry(34, 12, 1), new THREE.MeshBasicMaterial({ color: 0x05070f }));
  emblem.position.set(0, 319, 1);
  emblem.rotation.x = Math.PI * 0.42;
  beamPivot.add(disc, emblem);
  sigTower.add(base, beamPivot);
  state.searchlights.push({ pivot: beamPivot, phase: 0.5 });
  worldGroup.add(sigTower);

  // Gothic Spired Cathedrals & Gargoyle Towers
  let placed = 0, attempts = 0;
  while (placed < 64 && attempts < 700) {
    attempts++;
    const x = (rand() - 0.36) * 1200;
    const z = (rand() - 0.48) * 1200;
    const w = 18 + rand() * 24;
    if (minDistToCurrentTrack(x, z) < w * 0.8 + 34) continue;
    const h = 85 + rand() * 175;
    const g = new THREE.Group();
    g.position.set(x, -60, z);
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), placed % 2 === 0 ? stoneMat : darkMat);
    body.position.y = h * 0.5;
    attachInkOutline(body, 0.45);
    g.add(body);
    const spire = new THREE.Mesh(new THREE.ConeGeometry(w * 0.52, 42 + rand() * 34, 4), darkMat);
    spire.position.y = h + 24;
    spire.rotation.y = Math.PI / 4;
    attachInkOutline(spire, 0.32);
    g.add(spire);
    const band = new THREE.Mesh(new THREE.BoxGeometry(w + 1, 2.0, w + 1), placed % 3 === 0 ? amberNeon : orangeNeon);
    band.position.y = h - 8;
    g.add(band);
    worldGroup.add(g);
    placed++;
  }
}

export function buildAtlantisDecor(_course) {
  const rand = makeSeededRand(1941);
  const goldMat = toonMat(PALETTE.yellow, { emissive: 0x885500, emissiveIntensity: 0.35 });
  const tealMat = toonMat(0x00838f, { emissive: 0x004d57, emissiveIntensity: 0.4 });
  const coralMat = toonMat(0xff4081, { emissive: 0x880e4f, emissiveIntensity: 0.35 });
  const cyanNeon = new THREE.MeshBasicMaterial({ color: PALETTE.cyan });

  // Towering Atlantean Golden Bio-Dome Palaces
  [
    { x: 185, z: -135, r: 38 },
    { x: 140, z: 195, r: 34 },
    { x: -115, z: -35, r: 28 }
  ].forEach((site) => {
    const g = new THREE.Group();
    g.position.set(site.x, -56, site.z);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(site.r * 0.85, site.r, 86, 12), tealMat);
    base.position.y = 43;
    attachInkOutline(base, 0.55);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(site.r * 0.9, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), new THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.42 }));
    dome.position.y = 86;
    const trident = new THREE.Mesh(new THREE.ConeGeometry(4.5, 42, 6), goldMat);
    trident.position.y = 112;
    attachInkOutline(trident, 0.35);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(site.r * 1.15, 1.5, 8, 28), cyanNeon);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 86;
    g.add(base, dome, trident, ring);
    state.animatedGlobes.push(ring);
    worldGroup.add(g);
  });

  // Glowing Coral Spires & Rising Underwater Bubbles
  let placed = 0, attempts = 0;
  while (placed < 68 && attempts < 700) {
    attempts++;
    const x = (rand() - 0.38) * 1300;
    const z = (rand() - 0.45) * 1300;
    const rad = 6 + rand() * 13;
    if (minDistToCurrentTrack(x, z) < rad + 38) continue;
    const h = 55 + rand() * 145;
    const g = new THREE.Group();
    g.position.set(x, -62, z);
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(1.5, rad, h, 7), placed % 3 === 0 ? coralMat : tealMat);
    spire.position.y = h * 0.5;
    attachInkOutline(spire, 0.42);
    g.add(spire);
    if (placed % 4 === 0) {
      const orb = new THREE.Mesh(new THREE.SphereGeometry(rad * 0.55, 10, 8), cyanNeon);
      orb.position.y = h + 14 + rand() * 35;
      g.add(orb);
    }
    worldGroup.add(g);
    placed++;
  }
}

export function buildThemysciraDecor(_course) {
  const rand = makeSeededRand(1942);
  const marbleMat = toonMat(0xfff4d6);
  const goldMat = toonMat(PALETTE.yellow, { emissive: 0x885c00, emissiveIntensity: 0.35 });
  const azureNeon = new THREE.MeshBasicMaterial({ color: PALETTE.cyan });

  // Giant Floating Golden Colosseum Temple & Winged Monument
  [{ x: 165, z: 35, r: 46 }, { x: -45, z: -165, r: 34 }].forEach((s) => {
    const g = new THREE.Group();
    g.position.set(s.x, -45, s.z);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(s.r, s.r * 1.1, 78, 16), marbleMat);
    drum.position.y = 39;
    attachInkOutline(drum, 0.55);
    const crown = new THREE.Mesh(new THREE.TorusGeometry(s.r * 0.96, 3.2, 8, 28), goldMat);
    crown.rotation.x = Math.PI / 2;
    crown.position.y = 80;
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(14, 0), goldMat);
    star.position.y = 104;
    attachInkOutline(star, 0.5);
    g.add(drum, crown, star);
    state.animatedGlobes.push(star);
    worldGroup.add(g);
  });

  // Classical Marble Columns & Golden Torches
  let placed = 0, attempts = 0;
  while (placed < 64 && attempts < 700) {
    attempts++;
    const x = (rand() - 0.38) * 1280;
    const z = (rand() - 0.46) * 1280;
    const rad = 5 + rand() * 8;
    if (minDistToCurrentTrack(x, z) < rad + 36) continue;
    const h = 70 + rand() * 140;
    const g = new THREE.Group();
    g.position.set(x, -58, z);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad * 1.15, h, 10), marbleMat);
    col.position.y = h * 0.5;
    attachInkOutline(col, 0.38);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(rad * 2.8, 5.5, rad * 2.8), goldMat);
    cap.position.y = h + 2.5;
    attachInkOutline(cap, 0.3);
    g.add(col, cap);
    if (placed % 5 === 0) {
      const halo = new THREE.Mesh(new THREE.TorusGeometry(rad * 1.8, 0.9, 6, 18), azureNeon);
      halo.rotation.x = Math.PI / 2;
      halo.position.y = h + 14;
      g.add(halo);
    }
    worldGroup.add(g);
    placed++;
  }
}

export function buildApokolipsDecor(_course) {
  const rand = makeSeededRand(1970);
  const obsidianMat = toonMat(0x1b1014);
  const magmaNeon = new THREE.MeshBasicMaterial({ color: 0xff3d00 });
  const goldNeon = new THREE.MeshBasicMaterial({ color: PALETTE.yellow });

  // Central Volcano Core right inside the 1.75-turn Magma Helix (-175, 225)!
  const volc = new THREE.Group();
  volc.position.set(-175, -65, 225);
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(28, 52, 165, 8), obsidianMat);
  cone.position.y = 82.5;
  attachInkOutline(cone, 0.75);
  const lavaPool = new THREE.Mesh(new THREE.CircleGeometry(27, 16), magmaNeon);
  lavaPool.rotation.x = -Math.PI / 2;
  lavaPool.position.y = 166;
  const omegaRing = new THREE.Mesh(new THREE.TorusGeometry(34, 2.4, 8, 24), magmaNeon);
  omegaRing.position.y = 186;
  volc.add(cone, lavaPool, omegaRing);
  state.animatedGlobes.push(omegaRing);
  worldGroup.add(volc);

  // Jagged Obsidian Fire-Pit Towers
  let placed = 0, attempts = 0;
  while (placed < 64 && attempts < 750) {
    attempts++;
    const x = (rand() - 0.38) * 1300;
    const z = (rand() - 0.45) * 1300;
    const rad = 8 + rand() * 14;
    if (Math.hypot(x + 175, z - 225) < 138) continue;
    if (minDistToCurrentTrack(x, z) < rad + 40) continue;
    const h = 70 + rand() * 160;
    const g = new THREE.Group();
    g.position.set(x, -64, z);
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.4, rad, h, 6), obsidianMat);
    tower.position.y = h * 0.5;
    attachInkOutline(tower, 0.5);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(rad * 0.55, 26, 6), placed % 3 === 0 ? goldNeon : magmaNeon);
    flame.position.y = h + 13;
    g.add(tower, flame);
    worldGroup.add(g);
    placed++;
  }
}

export function buildSpeedForceDecor(_course) {
  const rand = makeSeededRand(1956);
  const redMat = toonMat(PALETTE.crimson, { emissive: 0x660011, emissiveIntensity: 0.45 });
  const goldNeon = new THREE.MeshBasicMaterial({ color: PALETTE.yellow });
  const whiteNeon = new THREE.MeshBasicMaterial({ color: PALETTE.cream });

  // Colossal Spinning Tachyon Gyro Rings floating in Speed Force hyperspace!
  [
    { x: 190, y: 115, z: -120, r: 44 },
    { x: 110, y: 95, z: 220, r: 38 },
    { x: -165, y: 105, z: 155, r: 34 }
  ].forEach((s) => {
    const g = new THREE.Group();
    g.position.set(s.x, s.y, s.z);
    const r1 = new THREE.Mesh(new THREE.TorusGeometry(s.r, 2.2, 8, 32), goldNeon);
    const r2 = new THREE.Mesh(new THREE.TorusGeometry(s.r * 0.72, 1.5, 6, 28), redMat);
    r2.rotation.x = Math.PI * 0.45;
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(s.r * 0.25, 0), whiteNeon);
    g.add(r1, r2, core);
    state.animatedGlobes.push(g);
    worldGroup.add(g);
  });

  // Crackling Golden Lightning Monoliths
  let placed = 0, attempts = 0;
  while (placed < 62 && attempts < 680) {
    attempts++;
    const x = (rand() - 0.36) * 1300;
    const z = (rand() - 0.46) * 1300;
    const rad = 5 + rand() * 10;
    if (minDistToCurrentTrack(x, z) < rad + 38) continue;
    const h = 80 + rand() * 165;
    const g = new THREE.Group();
    g.position.set(x, -60, z);
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(rad * 1.4, h, rad * 1.4), redMat);
    pylon.position.y = h * 0.5;
    pylon.rotation.z = (rand() - 0.5) * 0.22;
    attachInkOutline(pylon, 0.42);
    const bolt = new THREE.Mesh(new THREE.BoxGeometry(rad * 0.45, h * 0.9, rad * 1.7), goldNeon);
    bolt.position.y = h * 0.55;
    g.add(pylon, bolt);
    worldGroup.add(g);
    placed++;
  }
}

export function buildOaDecor(_course) {
  const rand = makeSeededRand(1959);
  const emeraldMat = toonMat(PALETTE.emerald, { emissive: 0x008844, emissiveIntensity: 0.55 });
  const darkGreenMat = toonMat(0x06381f);
  const limeNeon = new THREE.MeshBasicMaterial({ color: 0x69f0ae });

  // Colossal Central Power Battery of Oa!
  const bat = new THREE.Group();
  bat.position.set(175, -40, 40);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(24, 34, 90, 12), darkGreenMat);
  base.position.y = 45;
  attachInkOutline(base, 0.6);
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(28, 28, 52, 16), emeraldMat);
  lantern.position.y = 116;
  attachInkOutline(lantern, 0.65);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(18, 28, 34, 12), darkGreenMat);
  top.position.y = 158;
  attachInkOutline(top, 0.55);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(42, 2.5, 8, 32), limeNeon);
  ring.position.y = 116;
  ring.rotation.x = Math.PI * 0.35;
  bat.add(base, lantern, top, ring);
  state.animatedGlobes.push(ring);
  worldGroup.add(bat);

  // Floating Hard-Light Emerald Geometric Constructs
  let placed = 0, attempts = 0;
  while (placed < 64 && attempts < 680) {
    attempts++;
    const x = (rand() - 0.36) * 1300;
    const z = (rand() - 0.46) * 1300;
    const rad = 7 + rand() * 13;
    if (minDistToCurrentTrack(x, z) < rad + 42) continue;
    const g = new THREE.Group();
    g.position.set(x, -10 + rand() * 175, z);
    const shape = placed % 2 === 0
      ? new THREE.OctahedronGeometry(rad, 0)
      : new THREE.TorusGeometry(rad, rad * 0.22, 6, 18);
    const mesh = new THREE.Mesh(shape, placed % 3 === 0 ? limeNeon : emeraldMat);
    attachInkOutline(mesh, 0.38);
    g.add(mesh);
    worldGroup.add(g);
    if (placed % 2 === 0) state.animatedGlobes.push(g);
    placed++;
  }
}

export function buildWatchtowerDecor(_course) {
  const rand = makeSeededRand(1960);
  const steelMat = toonMat(0x28385e);
  const cyanNeon = new THREE.MeshBasicMaterial({ color: PALETTE.cyan });
  const goldNeon = new THREE.MeshBasicMaterial({ color: PALETTE.yellow });

  // Giant Glowing Blue Earth Curved Beneath the Orbital Watchtower!
  const earth = new THREE.Group();
  earth.position.set(160, -245, 20);
  const sphere = new THREE.Mesh(
    new THREE.SphereGeometry(210, 26, 20),
    toonMat(0x0d47a1, { emissive: 0x062b66, emissiveIntensity: 0.45 })
  );
  const atmo = new THREE.Mesh(
    new THREE.SphereGeometry(218, 24, 18),
    new THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.16, side: THREE.BackSide })
  );
  earth.add(sphere, atmo);
  state.animatedGlobes.push(earth);
  worldGroup.add(earth);

  // Watchtower Central Orbital Spire & Solar Arrays
  const hub = new THREE.Group();
  hub.position.set(205, 55, -145);
  const core = new THREE.Mesh(new THREE.CylinderGeometry(18, 22, 130, 12), steelMat);
  attachInkOutline(core, 0.55);
  const ring1 = new THREE.Mesh(new THREE.TorusGeometry(46, 3.0, 8, 32), cyanNeon);
  ring1.rotation.x = Math.PI / 2;
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(32, 2.0, 8, 24), goldNeon);
  ring2.rotation.x = Math.PI / 2;
  ring2.position.y = 35;
  hub.add(core, ring1, ring2);
  state.animatedGlobes.push(hub);
  worldGroup.add(hub);

  // Floating Orbital Solar Panels & Defense Satellites
  let placed = 0, attempts = 0;
  while (placed < 56 && attempts < 650) {
    attempts++;
    const x = (rand() - 0.36) * 1300;
    const z = (rand() - 0.46) * 1300;
    const y = 10 + rand() * 195;
    if (minDistToCurrentTrack(x, z) < 54) continue;
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const panel = new THREE.Mesh(new THREE.BoxGeometry(28, 1.8, 11), steelMat);
    attachInkOutline(panel, 0.25);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(26, 2.1, 2.2), placed % 2 === 0 ? cyanNeon : goldNeon);
    g.add(panel, strip);
    g.rotation.set(rand() * 0.5, rand() * Math.PI, rand() * 0.5);
    worldGroup.add(g);
    if (placed % 3 === 0) state.animatedGlobes.push(g);
    placed++;
  }
}

// ==================== GRAND PRIX 4: INFINITY CUP DECOR BUILDERS ====================
export function buildBlackHoleDecor(_course) {
  const rand = makeSeededRand(2041);
  const goldNeon = new THREE.MeshBasicMaterial({ color: 0xffab00 });
  const violetNeon = new THREE.MeshBasicMaterial({ color: 0xa855f7 });
  const cyanNeon = new THREE.MeshBasicMaterial({ color: PALETTE.cyan });
  const shardMats = [
    toonMat(0x22143d, { emissive: 0x100724, emissiveIntensity: 0.4 }),
    toonMat(0x3b184a, { emissive: 0x240a2e, emissiveIntensity: 0.45 }),
    toonMat(0x1b2240)
  ];

  // Distant Colossal Background Quasar / Gravitational Lens Ring towering over the horizon
  const quasar = new THREE.Group();
  quasar.position.set(170, 210, 45);
  const qCore = new THREE.Mesh(new THREE.SphereGeometry(42, 18, 14), new THREE.MeshBasicMaterial({ color: 0x020106 }));
  const qDisk = new THREE.Mesh(new THREE.TorusGeometry(74, 4.5, 8, 36), goldNeon);
  qDisk.rotation.x = Math.PI * 0.44;
  const qLens = new THREE.Mesh(new THREE.TorusGeometry(62, 2.4, 6, 36), violetNeon);
  const qJet = new THREE.Mesh(
    new THREE.CylinderGeometry(3.5, 14, 340, 10, 1, true),
    new THREE.MeshBasicMaterial({ color: PALETTE.cyan, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })
  );
  quasar.add(qCore, qDisk, qLens, qJet);
  worldGroup.add(quasar);
  state.animatedGlobes.push(quasar);

  // Shattered Space-Time Monoliths & Orbiting Accretion Shards (strictly clear of all split decks!)
  let placed = 0, attempts = 0;
  while (placed < 74 && attempts < 750) {
    attempts++;
    const x = (rand() - 0.35) * 1450;
    const y = -20 + rand() * 215;
    const z = (rand() - 0.45) * 1400;
    const rad = 5 + rand() * 14;
    if (minDistToCurrentTrack(x, z) < rad + 42) continue;
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const rock = new THREE.Mesh(new THREE.OctahedronGeometry(rad, 0), shardMats[placed % shardMats.length]);
    rock.scale.set(0.7 + rand() * 0.7, 1.0 + rand() * 0.9, 0.7 + rand() * 0.7);
    attachInkOutline(rock, 0.38);
    g.add(rock);
    if (placed % 4 === 0) {
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(rad * 1.45, 0.55, 6, 18),
        placed % 8 === 0 ? goldNeon : (placed % 12 === 0 ? cyanNeon : violetNeon)
      );
      halo.rotation.x = Math.PI * 0.42;
      g.add(halo);
    }
    worldGroup.add(g);
    if (placed % 2 === 0) state.animatedGlobes.push(g);
    placed++;
  }
}

export function buildAsteroidsDecor(course) {
  const rand = makeSeededRand(2042);
  const cyanNeon = new THREE.MeshBasicMaterial({ color: PALETTE.cyan });
  const goldNeon = new THREE.MeshBasicMaterial({ color: PALETTE.yellow });
  const emeraldNeon = new THREE.MeshBasicMaterial({ color: PALETTE.emerald });
  const crimsonNeon = new THREE.MeshBasicMaterial({ color: PALETTE.crimson });
  const ringNeon = { cyan: cyanNeon, gold: goldNeon, emerald: emeraldNeon, crimson: crimsonNeon };

  // Ring-road planets: each small planet sits in the middle of the ring the road runs on.
  // The ring is drawn as glowing bands and neon hoops in the ring's (slightly tilted) plane, so the
  // stretch of road on it reads as one lane of the ring.
  const halfW = course.width * 0.5;
  const planets = (course.ringPlanets || []).map((pl) => {
    // Ring plane through the arc of road: fit y = y0 + a*dx + b*dz to the road on this ring
    const N = state.TRACK_SAMPLES;
    let sxx = 0, sxz = 0, szz = 0, sxy = 0, szy = 0, sy = 0, n = 0, rho = 0;
    const i0 = Math.floor(pl.arc.start * N);
    const i1 = Math.ceil(pl.arc.end * N);
    for (let i = i0; i <= i1; i++) {
      const p = state.trackFrames[((i % N) + N) % N].pos;
      const dx = p.x - pl.x, dz = p.z - pl.z;
      sxx += dx * dx; sxz += dx * dz; szz += dz * dz;
      sy += p.y; n++;
      rho += Math.hypot(dx, dz);
    }
    const yMean = sy / n;
    for (let i = i0; i <= i1; i++) {
      const p = state.trackFrames[((i % N) + N) % N].pos;
      const dx = p.x - pl.x, dz = p.z - pl.z;
      sxy += dx * (p.y - yMean); szy += dz * (p.y - yMean);
    }
    const det = sxx * szz - sxz * sxz;
    const a = Math.abs(det) > 1e-6 ? (sxy * szz - szy * sxz) / det : 0;
    const b = Math.abs(det) > 1e-6 ? (szy * sxx - sxy * sxz) / det : 0;
    rho /= n;
    // Plane height at the planet centre (mean offsets of the arc points cancel out only roughly)
    let mx = 0, mz = 0;
    for (let i = i0; i <= i1; i++) {
      const p = state.trackFrames[((i % N) + N) % N].pos;
      mx += p.x - pl.x; mz += p.z - pl.z;
    }
    const yC = yMean - a * (mx / n) - b * (mz / n);
    return { ...pl, a, b, rho, yC };
  });

  const bandTex = (() => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 8;
    const g = c.getContext('2d');
    for (let x = 0; x < 256; x++) {
      const t = x / 255;
      const stripe = 0.55 + 0.45 * Math.sin(t * Math.PI * 9) * Math.sin(t * Math.PI * 23 + 1.1);
      const edge = Math.min(1, t * 6, (1 - t) * 6);
      g.fillStyle = `rgba(255,255,255,${(0.18 + 0.5 * stripe) * edge})`;
      g.fillRect(x, 0, 1, 8);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  })();
  // RingGeometry UVs are planar; remap so u runs across the band (radial stripes)
  function bandGeometry(rIn, rOut) {
    const geo = new THREE.RingGeometry(rIn, rOut, 96, 1);
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    for (let k = 0; k < pos.count; k++) {
      const r = Math.hypot(pos.getX(k), pos.getY(k));
      uv.setXY(k, (r - rIn) / (rOut - rIn), 0.5);
    }
    return geo;
  }

  const up = new THREE.Vector3(0, 0, 1);
  planets.forEach((pl) => {
    const pivot = new THREE.Group();
    pivot.position.set(pl.x, pl.yC, pl.z);
    worldGroup.add(pivot);

    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(pl.r, 24, 18),
      toonMat(pl.col, { emissive: pl.em, emissiveIntensity: 0.45 })
    );
    attachInkOutline(sphere, 1.0);
    const spinner = new THREE.Group();
    spinner.add(sphere);
    // A couple of craters/moons so the spin reads
    for (let k = 0; k < 3; k++) {
      const moon = new THREE.Mesh(new THREE.SphereGeometry(pl.r * (0.1 + 0.05 * k), 10, 8), toonMat(0xd7d2e8));
      const ang = k * 2.1 + pl.r;
      moon.position.set(Math.cos(ang) * pl.r * 0.97, (k - 1) * pl.r * 0.45, Math.sin(ang) * pl.r * 0.97);
      spinner.add(moon);
    }
    pivot.add(spinner);
    state.animatedGlobes.push(spinner);

    // Ring plane: normal of y = a*x + b*z
    const normal = new THREE.Vector3(-pl.a, 1, -pl.b).normalize();
    const ringG = new THREE.Group();
    ringG.quaternion.setFromUnitVectors(up, normal);
    pivot.add(ringG);
    const neon = ringNeon[pl.ring] || cyanNeon;
    const bandMat = new THREE.MeshBasicMaterial({
      map: bandTex, color: neon.color, transparent: true, opacity: 0.55, side: THREE.DoubleSide,
      depthWrite: false, blending: THREE.AdditiveBlending
    });
    // World angle (atan2(z, x) round the planet) <-> RingGeometry angle: the plane's quaternion maps
    // local +Y to world -Z, so local angle = -world angle. A world range [w0, w0 + len]:
    const ringPart = (rIn, rOut, w0, len, mat, segs = 64) => new THREE.Mesh(
      new THREE.RingGeometry(rIn, rOut, segs, 1, -(w0 + len), len), mat
    );
    const angOf = (u) => {
      const p = sampleTrack(u).pos;
      return Math.atan2(p.z - pl.z, p.x - pl.x);
    };
    const roadAng0 = angOf(pl.arc.start);
    const roadAng1 = angOf(pl.arc.end);
    let roadSweep = (roadAng1 - roadAng0) * pl.side;
    while (roadSweep <= 0) roadSweep += Math.PI * 2;
    const roadW0 = pl.side > 0 ? roadAng0 : roadAng1; // road part as an increasing world-angle range
    const roadIn = pl.rho - halfW;
    const roadOut = pl.rho + halfW;

    // Inside the road the ring is clear of every other road: bands + hoops all the way round
    const innerIn = pl.r + 7;
    const innerOut = roadIn - 9;
    if (innerOut > innerIn + 4) {
      ringG.add(new THREE.Mesh(bandGeometry(innerIn, innerOut), bandMat));
      ringG.add(new THREE.Mesh(new THREE.TorusGeometry(innerIn, 0.5, 6, 96), goldNeon));
      ringG.add(new THREE.Mesh(new THREE.TorusGeometry(innerOut, 0.9, 6, 96), neon));
    }
    // Outside the road: only behind the road on the outer planets (that side faces open space;
    // anywhere else the band would cut through the link roads or a neighbour's ring road)
    if (pl.side > 0) {
      const trim = 0.1;
      const outerBand = ringPart(roadOut + 7, roadOut + 22, roadW0 + trim, roadSweep - trim * 2, bandMat, 72);
      // ringPart has planar UVs: remap across the band like bandGeometry
      const pos = outerBand.geometry.attributes.position;
      const uv = outerBand.geometry.attributes.uv;
      for (let k = 0; k < pos.count; k++) {
        uv.setXY(k, (Math.hypot(pos.getX(k), pos.getY(k)) - (roadOut + 7)) / 15, 0.5);
      }
      ringG.add(outerBand);
      const hoopArc = new THREE.TorusGeometry(roadOut + 7, 0.9, 6, 72, roadSweep - trim * 2);
      const hoop = new THREE.Mesh(hoopArc, neon);
      // TorusGeometry arcs start at local angle 0 and run anticlockwise: rotate to the road range
      hoop.rotation.z = -(roadW0 + roadSweep - trim);
      ringG.add(hoop);
    }
    // Faint ghost of the lane where the ring carries on past the road, kept well away from where
    // the link roads peel off (they leave the ring tangentially, so they stay close for a while)
    const ghostMat = new THREE.MeshBasicMaterial({ color: neon.color, transparent: true, opacity: 0.13, side: THREE.DoubleSide, depthWrite: false });
    const free = Math.PI * 2 - roadSweep;
    const pad = 0.8;
    if (free > pad * 2 + 0.3) {
      ringG.add(ringPart(roadIn + 1, roadOut - 1, roadW0 + roadSweep + pad, free - pad * 2, ghostMat));
    }
  });

  // Dense Asteroid Belt Rocks & Glowing Crystal Meteors flanking the entire slalom belt!
  const rockMats = [
    toonMat(0x3a3f5c),
    toonMat(0x52404d),
    toonMat(0x28475c),
    toonMat(0x4a3b2c)
  ];
  let placed = 0, attempts = 0;
  while (placed < 92 && attempts < 950) {
    attempts++;
    const x = (rand() - 0.36) * 1400;
    const y = -20 + rand() * 195;
    const z = (rand() - 0.44) * 1350;
    const rad = 4.5 + rand() * 13;
    if (minDistToCurrentTrack(x, z) < rad + 30) continue;
    if (planets.some((pl) => Math.hypot(x - pl.x, z - pl.z) < pl.rho + halfW + 30 + rad)) continue;

    const ast = new THREE.Mesh(new THREE.DodecahedronGeometry(rad, 0), rockMats[placed % rockMats.length]);
    ast.position.set(x, y, z);
    ast.scale.set(0.75 + rand() * 0.7, 0.65 + rand() * 0.6, 0.75 + rand() * 0.7);
    ast.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    attachInkOutline(ast, 0.35);
    if (placed % 7 === 0) {
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(rad * 0.48, 0), placed % 14 === 0 ? cyanNeon : goldNeon);
      crystal.position.y = rad * 0.85;
      ast.add(crystal);
    }
    worldGroup.add(ast);
    if (placed % 3 === 0) state.animatedGlobes.push(ast);
    placed++;
  }
}

export function buildWormholeDecor(course) {
  const rand = makeSeededRand(2043);
  const magentaMat = new THREE.MeshBasicMaterial({ color: 0xff00a8 });
  const cyanMat = new THREE.MeshBasicMaterial({ color: PALETTE.cyan });
  const emeraldMat = new THREE.MeshBasicMaterial({ color: PALETTE.emerald });
  const goldMat = new THREE.MeshBasicMaterial({ color: PALETTE.yellow });
  // Swirling plasma tunnel wall: diagonal energy streaks on an inside-facing tube that scrolls
  // past you (replaces the old flat translucent shells that read as purple discs)
  const plasmaCanvas = document.createElement('canvas');
  plasmaCanvas.width = 256;
  plasmaCanvas.height = 256;
  const pg = plasmaCanvas.getContext('2d');
  const bgGrad = pg.createLinearGradient(0, 0, 256, 0);
  bgGrad.addColorStop(0, 'rgba(90,20,150,0.35)');
  bgGrad.addColorStop(0.5, 'rgba(0,140,170,0.22)');
  bgGrad.addColorStop(1, 'rgba(90,20,150,0.35)');
  pg.fillStyle = bgGrad;
  pg.fillRect(0, 0, 256, 256);
  pg.globalCompositeOperation = 'lighter';
  const streakCols = ['255,0,168', '0,229,255', '255,234,0', '180,120,255'];
  for (let k = 0; k < 26; k++) {
    const x = rand() * 256;
    const w = 0.8 + rand() * 2.4;
    pg.strokeStyle = `rgba(${streakCols[k % streakCols.length]},${0.2 + rand() * 0.4})`;
    pg.lineWidth = w;
    pg.beginPath();
    // Diagonal so the scroll reads as a spiral around you
    for (let dx = -256; dx <= 256; dx += 256) {
      pg.moveTo(x + dx, 0);
      pg.lineTo(x + dx + 256, 256);
    }
    pg.stroke();
  }
  const plasmaTex = new THREE.CanvasTexture(plasmaCanvas);
  plasmaTex.colorSpace = THREE.SRGBColorSpace;
  plasmaTex.wrapS = THREE.RepeatWrapping;
  plasmaTex.wrapT = THREE.RepeatWrapping;
  plasmaTex.repeat.set(3, 1);
  state.courseFeatures.waterTextures.push({ tex: plasmaTex, dir: 1 });
  const tubeWallMat = new THREE.MeshBasicMaterial({
    map: plasmaTex,
    transparent: true,
    opacity: 0.3,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const shellSpacing = (state.TRACK_LENGTH / state.TRACK_SAMPLES) * 10;
  const WALL_R = 30.8; // one radius for every tunnel-wall piece, so joints line up

  // Continuous Luminous Wormhole Energy Ribs encircling the corkscrewing track!
  // Dynamically chooses a cavern radius near side-road shortcuts so ZERO ribs ever clip a road or side road!
  const ribMats = [magentaMat, cyanMat, emeraldMat, goldMat];
  const halfW = course.width * 0.5;
  function isWormholeRingClear(ringCenter, f, rTest, tubeR) {
    for (let a = 0; a < 32; a++) {
      const theta = (a / 32) * Math.PI * 2;
      const pt = ringCenter.clone()
        .addScaledVector(f.right, Math.cos(theta) * rTest)
        .addScaledVector(f.up, Math.sin(theta) * rTest);
      for (let m = 0; m < state.TRACK_SAMPLES; m += 2) {
        const mf = state.trackFrames[m];
        const dx = pt.x - mf.pos.x, dy = pt.y - mf.pos.y, dz = pt.z - mf.pos.z;
        if (dx * dx + dy * dy + dz * dz > 58 * 58) continue;
        const infoM = getRoadDeckInfo(m / state.TRACK_SAMPLES, course);
        const roadOuter = (infoM.isSplit && infoM.rightDeck)
          ? Math.max(Math.abs(infoM.leftDeck.min), Math.abs(infoM.rightDeck.max))
          : halfW;
        const along = Math.abs(dx * mf.tan.x + dy * mf.tan.y + dz * mf.tan.z);
        const lat = Math.abs(dx * mf.right.x + dy * mf.right.y + dz * mf.right.z);
        const upD = dx * mf.up.x + dy * mf.up.y + dz * mf.up.z;
        if (along < 4.5 && lat < roadOuter + tubeR + 2.5 && upD > -4.5 && upD < 8.5) return false;
      }
      for (const scT of state.shortcutTracks) {
        const scHalfW = (scT.width || SHORTCUT_WIDTH) * 0.5;
        for (let k = 0; k < scT.frames.length; k++) {
          const sf = scT.frames[k];
          const dx = pt.x - sf.pos.x, dy = pt.y - sf.pos.y, dz = pt.z - sf.pos.z;
          if (dx * dx + dy * dy + dz * dz > 28 * 28) continue;
          const along = Math.abs(dx * sf.tan.x + dy * sf.tan.y + dz * sf.tan.z);
          const lat = Math.abs(dx * sf.right.x + dy * sf.right.y + dz * sf.right.z);
          const upD = dx * sf.up.x + dy * sf.up.y + dz * sf.up.z;
          if (along < 4.5 && lat < scHalfW + tubeR + 2.8 && upD > -3.5 && upD < 8.5) return false;
        }
      }
    }
    return true;
  }
  for (let i = 0; i < state.TRACK_SAMPLES; i += 10) {
    const uNow = i / state.TRACK_SAMPLES;
    const f = state.trackFrames[i];
    let nearSc = false;
    if (!nearSc && course.splits) {
      for (const sp of course.splits) {
        if (uNow >= sp.start - 0.02 && uNow <= sp.end + 0.02) { nearSc = true; break; }
      }
    }
    const ringCenter = f.pos.clone().addScaledVector(f.up, 6.0);
    const tubeR = nearSc ? 0.65 : 0.52;
    const candidates = nearSc ? [76, 98, 122] : [30, 42];
    let ringR = 0;
    for (const cand of candidates) {
      if (isWormholeRingClear(ringCenter, f, cand, tubeR)) {
        ringR = cand;
        break;
      }
    }
    if (ringR <= 0) continue; // Open wormhole chamber at tight side-road bend!
    const ringG = new THREE.Group();
    ringG.position.copy(ringCenter);
    ringG.quaternion.copy(makeTrackQuaternion(f));

    const rib = new THREE.Mesh(
      new THREE.TorusGeometry(ringR, tubeR, 6, 28),
      ribMats[(i / 10) % ribMats.length]
    );
    ringG.add(rib);

    // Translucent swirling plasma membrane shell inside corkscrew sections!
    if (!nearSc && ringR <= 30) {
      const shell = new THREE.Mesh(
        new THREE.CylinderGeometry(WALL_R, WALL_R, shellSpacing, 24, 1, true),
        tubeWallMat
      );
      shell.rotation.x = Math.PI / 2;
      ringG.add(shell);
    }
    worldGroup.add(ringG);
    if (i % 30 === 0) state.animatedPortals.push(rib);
  }

  // Floating Quantum Spacetime Prisms & Energy Orbs outside the wormhole tunnel
  let placed = 0, attempts = 0;
  while (placed < 64 && attempts < 700) {
    attempts++;
    const x = (rand() - 0.36) * 1450;
    const y = -15 + rand() * 200;
    const z = (rand() - 0.48) * 1450;
    const rad = 5 + rand() * 11;
    if (minDistToCurrentTrack(x, z) < rad + 42) continue;
    const prism = new THREE.Mesh(
      new THREE.OctahedronGeometry(rad, 0),
      toonMat(placed % 2 === 0 ? 0x6a1b9a : 0x00838f, { emissive: placed % 2 === 0 ? 0x4a0072 : 0x004d57, emissiveIntensity: 0.55 })
    );
    prism.position.set(x, y, z);
    prism.scale.set(0.7, 1.6, 0.7);
    attachInkOutline(prism, 0.34);
    worldGroup.add(prism);
    state.animatedGlobes.push(prism);
    placed++;
  }
}

export function buildStarBattleDecor(_course) {
  const rand = makeSeededRand(2044);
  const hullBlue = toonMat(0x243b6b, { emissive: 0x0b1633, emissiveIntensity: 0.35 });
  const hullCrimson = toonMat(0x5c1424, { emissive: 0x2e0610, emissiveIntensity: 0.38 });
  const steelMat = toonMat(0x3a445e);
  const cyanNeon = new THREE.MeshBasicMaterial({ color: PALETTE.cyan });
  const crimsonNeon = new THREE.MeshBasicMaterial({ color: PALETTE.crimson });
  const goldNeon = new THREE.MeshBasicMaterial({ color: PALETTE.yellow });

  // 1. 4 TOWERING CEL-SHADED CAPITAL STAR-CRUISERS & ALIEN DREADNOUGHTS FLANKING THE BATTLEFIELD!
  const ships = [
    { x: -165, y: 125, z: -185, rotY:  0.55, isAllied: true,  sc: 1.15 },
    { x:  615, y: 140, z: -155, rotY: -1.25, isAllied: false, sc: 1.25 },
    { x:  495, y: 118, z:  355, rotY: -2.40, isAllied: true,  sc: 1.10 },
    { x: -345, y: 105, z:  355, rotY:  0.95, isAllied: false, sc: 1.15 }
  ];
  ships.forEach((sh) => {
    const shipG = new THREE.Group();
    shipG.position.set(sh.x, sh.y, sh.z);
    shipG.rotation.y = sh.rotY;
    shipG.scale.setScalar(sh.sc);

    const mainMat = sh.isAllied ? hullBlue : hullCrimson;
    const glowMat = sh.isAllied ? cyanNeon : crimsonNeon;

    // Massive Capital Cruiser Hull + Armored Command Bridge Tower + Thruster Array
    const hull = new THREE.Mesh(new THREE.BoxGeometry(36, 16, 118), mainMat);
    attachInkOutline(hull, 0.85);
    const prow = new THREE.Mesh(new THREE.ConeGeometry(24, 46, 4), mainMat);
    prow.rotation.x = Math.PI / 2;
    prow.rotation.z = Math.PI / 4;
    prow.scale.set(1.05, 1.0, 0.48);
    prow.position.z = 80;
    attachInkOutline(prow, 0.75);
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(18, 22, 26), steelMat);
    bridge.position.set(0, 17, -24);
    attachInkOutline(bridge, 0.55);
    const bridgeVisor = new THREE.Mesh(new THREE.BoxGeometry(19.5, 4.2, 6), goldNeon);
    bridgeVisor.position.set(0, 22, -13);
    const wingL = new THREE.Mesh(new THREE.BoxGeometry(34, 4.5, 42), mainMat);
    wingL.position.set(-32, 0, -14);
    attachInkOutline(wingL, 0.55);
    const wingR = wingL.clone();
    wingR.position.x = 32;
    shipG.add(hull, prow, bridge, bridgeVisor, wingL, wingR);

    // Glowing Engine Cones & Side Broadside Turret Strips
    [-12, 0, 12].forEach((ex) => {
      const eng = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 5.5, 8, 10), glowMat);
      eng.rotation.x = Math.PI / 2;
      eng.position.set(ex, 0, -62);
      shipG.add(eng);
    });
    [-18.8, 18.8].forEach((sx) => {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.2, 92), glowMat);
      strip.position.set(sx, 2, 4);
      shipG.add(strip);
    });

    worldGroup.add(shipG);
  });

  // 2. MASSIVE ANIMATED STARFIGHTER SQUADRONS & CLOSE FLANKING FLYBY WINGS (34 Animated Ships Flying Around You!)
  const emeraldNeon = new THREE.MeshBasicMaterial({ color: PALETTE.emerald });
  for (let k = 0; k < 30; k++) {
    const fG = new THREE.Group();
    const allied = k % 2 === 0;
    const isCloseWing = k >= 14;
    const sc = isCloseWing ? (0.85 + (k % 3) * 0.22) : (1.05 + (k % 3) * 0.2);
    const body = new THREE.Mesh(new THREE.ConeGeometry(2.1 * sc, 11.5 * sc, 5), allied ? hullBlue : hullCrimson);
    body.rotation.x = Math.PI / 2;
    attachInkOutline(body, 0.16);
    const wings = new THREE.Mesh(new THREE.BoxGeometry(12.2 * sc, 0.72 * sc, 3.6 * sc), allied ? cyanNeon : crimsonNeon);
    wings.position.z = -1.2 * sc;
    const engineGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.95 * sc, 0.45 * sc, 3.2 * sc, 6), allied ? goldNeon : emeraldNeon);
    engineGlow.rotation.x = Math.PI / 2;
    engineGlow.position.z = -6.2 * sc;
    fG.add(body, wings, engineGlow);
    worldGroup.add(fG);

    if (isCloseWing) {
      // Track-hugging low-altitude flanking flyby squadrons swooping right over & beside the highway!
      const trackIdx = Math.floor(((k - 14) / 16) * state.TRACK_SAMPLES);
      const tf = state.trackFrames[trackIdx];
      state.courseFeatures.battleFighters.push({
        group: fG,
        cx: tf.pos.x + (k % 2 === 0 ? 46 : -46),
        cy: tf.pos.y + 24 + (k % 4) * 14,
        cz: tf.pos.z + (k % 3 === 0 ? 40 : -40),
        rx: 95 + (k % 4) * 32,
        rz: 90 + (k % 3) * 35,
        bobAmp: 12 + (k % 3) * 5,
        speed: (allied ? 0.78 : -0.84) * (0.85 + (k % 4) * 0.12),
        phase: k * 0.52
      });
    } else {
      state.courseFeatures.battleFighters.push({
        group: fG,
        cx: (k % 3 === 0 ? 110 : (k % 3 === 1 ? 260 : -40)),
        cy: 108 + (k % 5) * 14,
        cz: (k % 2 === 0 ? -40 : 165),
        rx: 140 + (k % 4) * 48,
        rz: 135 + (k % 4) * 38,
        bobAmp: 16,
        speed: (allied ? 0.56 : -0.64) * (0.82 + (k % 3) * 0.14),
        phase: k * 0.47
      });
    }
  }

  // 2B. 4 ANIMATED CRUISING ESCORT CORVETTES / FRIGATES GLIDING DYNAMICALLY AROUND THE TRACK!
  for (let c = 0; c < 4; c++) {
    const corvG = new THREE.Group();
    const allied = c % 2 === 0;
    const mainM = allied ? hullBlue : hullCrimson;
    const glowM = allied ? cyanNeon : crimsonNeon;
    const hull = new THREE.Mesh(new THREE.BoxGeometry(11, 5.5, 36), mainM);
    attachInkOutline(hull, 0.35);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(7.2, 16, 4), mainM);
    nose.rotation.x = Math.PI / 2;
    nose.rotation.z = Math.PI / 4;
    nose.scale.set(1.0, 1.0, 0.52);
    nose.position.z = 25;
    const finL = new THREE.Mesh(new THREE.BoxGeometry(14, 1.8, 12), glowM);
    finL.position.set(0, 0, -6);
    const thr = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.2, 5, 8), goldNeon);
    thr.rotation.x = Math.PI / 2;
    thr.position.z = -19.5;
    corvG.add(hull, nose, finL, thr);
    worldGroup.add(corvG);
    state.courseFeatures.battleFighters.push({
      group: corvG,
      cx: c < 2 ? 180 : 40,
      cy: 86 + c * 16,
      cz: c % 2 === 0 ? -25 : 190,
      rx: 260 + c * 42,
      rz: 230 + c * 36,
      bobAmp: 9,
      speed: (allied ? 0.24 : -0.26),
      phase: c * 1.57
    });
  }

  // 3. INTENSIFIED CAPITAL SHIP CROSSFIRE TURBOLASER VOLLEYS STREAKING ACROSS THE SKY (28 Volleys!)
  const boltColors = [cyanNeon, crimsonNeon, goldNeon, emeraldNeon];
  for (let b = 0; b < 28; b++) {
    const fromShip = ships[b % ships.length];
    const toShip = ships[(b + 1 + (b % 2)) % ships.length];
    const p0 = new THREE.Vector3(fromShip.x, fromShip.y + ((b % 5) - 2) * 10, fromShip.z);
    const p1 = new THREE.Vector3(toShip.x, toShip.y + (((b + 2) % 5) - 2) * 12, toShip.z);
    const boltGeo = new THREE.CylinderGeometry(0.85, 0.85, 34, 6);
    boltGeo.rotateX(Math.PI / 2);
    const bolt = new THREE.Mesh(boltGeo, boltColors[b % boltColors.length]);
    bolt.position.copy(p0);
    bolt.lookAt(p1);
    worldGroup.add(bolt);
    state.courseFeatures.battleLasers.push({
      mesh: bolt,
      start: p0,
      end: p1,
      speed: 0.48 + (b % 5) * 0.14,
      phase: b * 0.17
    });
  }

  // 4. Drifting Battle Debris & Escort Corvettes far outside the highway!
  let placed = 0, attempts = 0;
  while (placed < 52 && attempts < 650) {
    attempts++;
    const x = (rand() - 0.38) * 1400;
    const y = -15 + rand() * 195;
    const z = (rand() - 0.45) * 1350;
    const rad = 5 + rand() * 10;
    if (minDistToCurrentTrack(x, z) < rad + 42) continue;
    if (ships.some((s) => Math.hypot(x - s.x, z - s.z) < 95)) continue;
    const debris = new THREE.Mesh(new THREE.BoxGeometry(rad * 1.4, rad * 0.45, rad * 2.2), steelMat);
    debris.position.set(x, y, z);
    debris.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    attachInkOutline(debris, 0.28);
    worldGroup.add(debris);
    if (placed % 2 === 0) state.animatedGlobes.push(debris);
    placed++;
  }
}


// =========================================================================
// CLOCKTOWER HARBOUR: dusk harbour water, warehouses, container yard, cranes,
// a lighthouse with a sweeping beam, moored sailboats, quay lamps and a skyline
// =========================================================================
export function buildHarbourDecor(_course) {
  const rand = makeSeededRand(1887);
  const WATER_Y = 4;

  // Harbour water sheet under the whole course
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(6000, 6000),
    new THREE.MeshBasicMaterial({ map: getHarbourWaterTexture(), fog: true })
  );
  water.rotation.x = -Math.PI / 2;
  water.position.y = WATER_Y;
  water.renderOrder = -1;
  worldGroup.add(water);

  const bldgTextures = getBuildingTextures();
  const brickMats = [0xffd2a8, 0xd9e3ff, 0xffe8c2].map((tint, k) => toonMat(tint, { map: bldgTextures[k % bldgTextures.length] }));
  const roofMat = toonMat(0x3a2b3f);
  const warmLampMat = new THREE.MeshBasicMaterial({ color: 0xffc46b });
  const redLightMat = new THREE.MeshBasicMaterial({ color: PALETTE.crimson });
  const ironMat = toonMat(0x232331);

  const isClear = (x, z, r) => minDistToCurrentTrack(x, z) > r;

  // Brick warehouses with lit windows on piers
  let placed = 0;
  let attempts = 0;
  while (placed < 28 && attempts < 900) {
    attempts++;
    const x = -420 + rand() * 1250;
    const z = -760 + rand() * 1500;
    const w = 26 + rand() * 26;
    const d = 20 + rand() * 18;
    const h = 16 + rand() * 26;
    if (!isClear(x, z, Math.max(w, d) * 0.7 + 22)) continue;
    const g = new THREE.Group();
    g.position.set(x, WATER_Y, z);
    g.rotation.y = rand() * Math.PI;
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), brickMats[placed % brickMats.length]);
    body.position.y = h * 0.5;
    attachInkOutline(body, 0.4);
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.01, d * 0.62, 7, 4, 1), roofMat);
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(w / d, 1, 1);
    roof.position.y = h + 3.5;
    g.add(body, roof);
    worldGroup.add(g);
    placed++;
  }

  // Container yard: colourful stacks in tidy rows
  const containerColors = [0xd84315, 0x1565c0, 0xf9a825, 0x00897b, 0x6a1b9a, 0xc62828];
  const containerMats = containerColors.map((c) => toonMat(c));
  const containerGeo = new THREE.BoxGeometry(6, 5.6, 14);
  placed = 0;
  attempts = 0;
  while (placed < 22 && attempts < 600) {
    attempts++;
    const x = -320 + rand() * 900;
    const z = 180 + rand() * 520;
    if (!isClear(x, z, 30)) continue;
    const stack = 1 + Math.floor(rand() * 3);
    const rowYaw = rand() > 0.5 ? 0 : Math.PI / 2;
    for (let k = 0; k < stack; k++) {
      const box = new THREE.Mesh(containerGeo, containerMats[(placed + k) % containerMats.length]);
      box.position.set(x, WATER_Y + 2.8 + k * 5.7, z);
      box.rotation.y = rowYaw;
      attachInkOutline(box, 0.18);
      worldGroup.add(box);
    }
    placed++;
  }

  // Dock cranes with blinking red tip lights
  placed = 0;
  attempts = 0;
  while (placed < 4 && attempts < 300) {
    attempts++;
    const x = -300 + rand() * 1000;
    const z = -700 + rand() * 1400;
    if (!isClear(x, z, 46)) continue;
    const g = new THREE.Group();
    g.position.set(x, WATER_Y, z);
    g.rotation.y = rand() * Math.PI * 2;
    [-6, 6].forEach((side) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(1.6, 52, 1.6), ironMat);
      leg.position.set(side, 26, 0);
      g.add(leg);
    });
    const top = new THREE.Mesh(new THREE.BoxGeometry(15, 3, 3), toonMat(0xf57c00));
    top.position.y = 52;
    const boom = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.2, 48), toonMat(0xf57c00));
    boom.position.set(0, 54, 14);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(1.4, 8, 6), redLightMat);
    tip.position.set(0, 56, 38);
    attachInkOutline(top, 0.2);
    attachInkOutline(boom, 0.2);
    g.add(top, boom, tip);
    worldGroup.add(g);
    placed++;
  }

  // Lighthouse on the far point with a slowly sweeping beam
  const lighthouseSpots = [[700, -620], [760, -520], [640, -700], [820, -420]];
  const lhSpot = lighthouseSpots.find(([x, z]) => isClear(x, z, 40)) || lighthouseSpots[0];
  {
    const g = new THREE.Group();
    g.position.set(lhSpot[0], WATER_Y, lhSpot[1]);
    const rock = new THREE.Mesh(new THREE.CylinderGeometry(22, 28, 8, 9), toonMat(0x3b3f4d));
    rock.position.y = 2;
    g.add(rock);
    for (let k = 0; k < 5; k++) {
      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(7.2 - k * 0.6, 7.8 - k * 0.6, 12, 14),
        toonMat(k % 2 === 0 ? 0xfff4d6 : PALETTE.crimson)
      );
      band.position.y = 12 + k * 12;
      attachInkOutline(band, 0.3);
      g.add(band);
    }
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(4.6, 14, 10), warmLampMat);
    lamp.position.y = 72;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(6.5, 7, 12), roofMat);
    cap.position.y = 79;
    g.add(lamp, cap);
    const beamPivot = new THREE.Group();
    beamPivot.position.y = 72;
    const beamGeo = new THREE.ConeGeometry(16, 300, 20, 1, true);
    beamGeo.translate(0, -150, 0);
    beamGeo.rotateZ(Math.PI / 2);
    const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({
      color: 0xffe0a3, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide,
    }));
    beamPivot.add(beam);
    g.add(beamPivot);
    state.animatedGlobes.push(beamPivot);
    worldGroup.add(g);
  }

  // Moored sailboats bobbing in the basin
  const hullMats = [toonMat(0xfff4d6), toonMat(0x1e3a5f), toonMat(0x8d2a2a)];
  const sailMat = new THREE.MeshBasicMaterial({ color: 0xfff4d6, side: THREE.DoubleSide });
  placed = 0;
  attempts = 0;
  while (placed < 18 && attempts < 800) {
    attempts++;
    const x = -380 + rand() * 1200;
    const z = -760 + rand() * 1500;
    if (!isClear(x, z, 28)) continue;
    const g = new THREE.Group();
    g.position.set(x, WATER_Y, z);
    g.rotation.y = rand() * Math.PI * 2;
    const hull = new THREE.Mesh(new THREE.BoxGeometry(4, 2.4, 12), hullMats[placed % hullMats.length]);
    hull.position.y = 0.9;
    attachInkOutline(hull, 0.15);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.25, 16, 6), ironMat);
    mast.position.y = 9;
    const sail = new THREE.Mesh(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 2.4, -0.4), new THREE.Vector3(0, 16, -0.4), new THREE.Vector3(0, 2.4, -6.5),
    ]), sailMat);
    sail.geometry.setIndex([0, 1, 2]);
    g.add(hull, mast, sail);
    worldGroup.add(g);
    placed++;
  }

  // Quay lamp posts along the road edges (skip split stretches so they never block forks)
  const halfW = state.TRACK_WIDTH * 0.5;
  const postGeo = new THREE.CylinderGeometry(0.35, 0.45, 9, 6);
  const globeGeo = new THREE.SphereGeometry(1.05, 10, 8);
  for (let i = 0; i < state.TRACK_SAMPLES; i += 20) {
    const u = i / state.TRACK_SAMPLES;
    const info = getRoadDeckInfo(u);
    if (info.isSplit) continue;
    const f = state.trackFrames[i];
    if (f.up.y < 0.8) continue;
    const side = (i / 20) % 2 === 0 ? -1 : 1;
    const base = f.pos.clone().addScaledVector(f.right, side * (halfW + 3.2));
    const post = new THREE.Mesh(postGeo, ironMat);
    post.position.copy(base).add(new THREE.Vector3(0, 4.5, 0));
    const globe = new THREE.Mesh(globeGeo, warmLampMat);
    globe.position.copy(base).add(new THREE.Vector3(0, 9.6, 0));
    worldGroup.add(post, globe);
  }

  // Distant waterfront skyline ring
  for (let k = 0; k < 36; k++) {
    const ang = (k / 36) * Math.PI * 2 + rand() * 0.08;
    const rad = 1150 + rand() * 260;
    const x = 260 + Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad;
    const w = 40 + rand() * 60;
    const h = 40 + rand() * 120;
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, w * 0.8), brickMats[k % brickMats.length]);
    b.position.set(x, WATER_Y + h * 0.5, z);
    b.lookAt(260, WATER_Y + h * 0.5, 0);
    worldGroup.add(b);
  }
}

// =========================================================================
// UPDRAFT CANYON: sunset desert floor, banded mesas, hoodoo spires, gorge walls,
// saguaro cacti and a ring of distant buttes
// =========================================================================
export function buildCanyonDecor(_course) {
  const rand = makeSeededRand(2203);
  const FLOOR_Y = 4;
  // Strata-textured rock in a few warm tints (texture carries the banding)
  const strata = getCanyonStrataTexture();
  const bandColors = [0xffffff, 0xffd9c2, 0xe8b8a0, 0xfff0dc, 0xd9a088];
  const bandMats = bandColors.map((c) => toonMat(c, { map: strata }));
  const isClear = (x, z, r) => minDistToCurrentTrack(x, z) > r;

  // Sand floor
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), toonMat(0xc27a45));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = FLOOR_Y;
  worldGroup.add(floor);

  // Banded mesas (tiered flat-topped buttes)
  let placed = 0;
  let attempts = 0;
  while (placed < 11 && attempts < 900) {
    attempts++;
    const x = -900 + rand() * 1500;
    const z = -800 + rand() * 1600;
    const r = 34 + rand() * 50;
    if (!isClear(x, z, r + 34)) continue;
    const g = new THREE.Group();
    g.position.set(x, FLOOR_Y, z);
    const tiers = 3 + Math.floor(rand() * 3);
    let y = 0;
    for (let k = 0; k < tiers; k++) {
      const h = 14 + rand() * 18;
      const rr = r * (1 - k * 0.07);
      const tier = new THREE.Mesh(new THREE.CylinderGeometry(rr * 0.96, rr, h, 9), bandMats[(placed + k) % bandMats.length]);
      tier.position.y = y + h * 0.5;
      tier.rotation.y = rand() * Math.PI;
      attachInkOutline(tier, 0.5);
      g.add(tier);
      y += h;
    }
    worldGroup.add(g);
    placed++;
  }

  // Hoodoo spires (stacked rock with a cap stone)
  placed = 0;
  attempts = 0;
  while (placed < 46 && attempts < 1200) {
    attempts++;
    const x = -800 + rand() * 1300;
    const z = -700 + rand() * 1400;
    if (!isClear(x, z, 24)) continue;
    const g = new THREE.Group();
    g.position.set(x, FLOOR_Y, z);
    const segs = 3 + Math.floor(rand() * 3);
    let y = 0;
    for (let k = 0; k < segs; k++) {
      const h = 6 + rand() * 7;
      const rad = 2.2 + rand() * 2.4 - k * 0.25;
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.8, rad, h, 7), bandMats[(k + placed) % bandMats.length]);
      seg.position.y = y + h * 0.5;
      g.add(seg);
      y += h;
    }
    const cap = new THREE.Mesh(new THREE.SphereGeometry(3.4, 8, 6), bandMats[2]);
    cap.scale.set(1.2, 0.55, 1.2);
    cap.position.y = y + 1;
    attachInkOutline(cap, 0.2);
    g.add(cap);
    worldGroup.add(g);
    placed++;
  }

  // Gorge walls: rock slabs lining stretches of the road (instanced for speed)
  const halfW = state.TRACK_WIDTH * 0.5;
  const wallGeo = new THREE.BoxGeometry(1, 1, 1);
  const wallSpots = [];
  for (let i = 0; i < state.TRACK_SAMPLES; i += 5) {
    const zone = Math.floor((i / state.TRACK_SAMPLES) * 8);
    if (zone % 2 === 1) continue; // alternate open desert and walled gorge
    const f = state.trackFrames[i];
    if (f.up.y < 0.8) continue;
    [-1, 1].forEach((side) => {
      const off = halfW + 16 + rand() * 10;
      const p = f.pos.clone().addScaledVector(f.right, side * off);
      if (!isClear(p.x, p.z, halfW + 10)) return;
      const h = (f.pos.y - FLOOR_Y) + 14 + rand() * 30;
      wallSpots.push({ x: p.x, z: p.z, h, w: 12 + rand() * 10, d: 12 + rand() * 10, yaw: Math.atan2(f.tan.x, f.tan.z) + (rand() - 0.5) * 0.5, m: Math.floor(rand() * bandMats.length) });
    });
  }
  bandMats.forEach((mat, mi) => {
    const spots = wallSpots.filter((w) => w.m === mi);
    if (!spots.length) return;
    const inst = new THREE.InstancedMesh(wallGeo, mat, spots.length);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    spots.forEach((w, k) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), w.yaw);
      m4.compose(new THREE.Vector3(w.x, FLOOR_Y + w.h * 0.5, w.z), q, new THREE.Vector3(w.w, w.h, w.d));
      inst.setMatrixAt(k, m4);
    });
    inst.instanceMatrix.needsUpdate = true;
    worldGroup.add(inst);
  });

  // Saguaro cacti
  const cactusMat = toonMat(0x3f7d4a);
  placed = 0;
  attempts = 0;
  while (placed < 40 && attempts < 900) {
    attempts++;
    const x = -800 + rand() * 1300;
    const z = -700 + rand() * 1400;
    if (!isClear(x, z, 16)) continue;
    const g = new THREE.Group();
    g.position.set(x, FLOOR_Y, z);
    const h = 9 + rand() * 7;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.0, h, 8), cactusMat);
    trunk.position.y = h * 0.5;
    attachInkOutline(trunk, 0.12);
    g.add(trunk);
    [-1, 1].forEach((side) => {
      if (rand() < 0.3) return;
      const armY = h * (0.4 + rand() * 0.25);
      const out = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 2.4, 6), cactusMat);
      out.rotation.z = Math.PI / 2;
      out.position.set(side * 1.6, armY, 0);
      const upArm = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.6, 3.6, 6), cactusMat);
      upArm.position.set(side * 2.7, armY + 1.6, 0);
      g.add(out, upArm);
    });
    g.rotation.y = rand() * Math.PI;
    worldGroup.add(g);
    placed++;
  }

  // Distant buttes on the horizon
  for (let k = 0; k < 28; k++) {
    const ang = (k / 28) * Math.PI * 2 + rand() * 0.1;
    const rad = 1050 + rand() * 150;
    const w = 60 + rand() * 110;
    const h = 50 + rand() * 120;
    const b = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.85, w, h, 7), bandMats[k % bandMats.length]);
    b.position.set(-150 + Math.cos(ang) * rad, FLOOR_Y + h * 0.5, 80 + Math.sin(ang) * rad);
    worldGroup.add(b);
  }
}

// =========================================================================
// MIDNIGHT CARNIVAL: Ferris wheel, carousel, striped tents, midway booths and a
// roller coaster. Bulbs use shared beat-light materials that flash on the beat.
// =========================================================================
export function buildCarnivalDecor(course) {
  const rand = makeSeededRand(3141);
  const GROUND_Y = 10;
  const isClear = (x, z, r) => minDistToCurrentTrack(x, z) > r;
  const bulbColors = [0xff4fa0, 0xffd54f, 0x00e5ff, 0x76ff03];
  const bulbGeo = new THREE.SphereGeometry(0.75, 8, 6);
  const whiteMat = toonMat(0xfff4d6);
  const steelMat = toonMat(0x3a3f5c);
  const findSpot = (cands, r) => cands.find(([x, z]) => isClear(x, z, r));

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), toonMat(0x1b1630));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = GROUND_Y;
  worldGroup.add(ground);

  // ---- Ferris wheel in the infield, facing the midway ----
  {
    const [cx0, cz0] = course.infieldCenter || [0, 0];
    const spot = findSpot([[cx0, cz0], [cx0 + 30, cz0], [cx0 - 30, cz0 + 20], [cx0, cz0 - 40]], 52) || [cx0, cz0];
    const R = 44;
    const hubY = GROUND_Y + R + 10;
    const g = new THREE.Group();
    g.position.set(spot[0], 0, spot[1]);
    g.rotation.y = Math.PI / 2;
    [-1, 1].forEach((side) => {
      [-1, 1].forEach((lean) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(1.6, hubY - GROUND_Y + 4, 1.6), steelMat);
        leg.position.set(lean * 14, GROUND_Y + (hubY - GROUND_Y) / 2, side * 5);
        leg.rotation.z = lean * -0.28;
        g.add(leg);
      });
    });
    const pivot = new THREE.Group();
    pivot.position.y = hubY;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R, 0.9, 8, 64), whiteMat);
    attachInkOutline(rim, 0.15);
    pivot.add(rim);
    const SPOKES = 16;
    const cabins = [];
    for (let k = 0; k < SPOKES; k++) {
      const a = (k / SPOKES) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.5, R, 0.5), steelMat);
      spoke.position.set(Math.cos(a) * R * 0.5, Math.sin(a) * R * 0.5, 0);
      spoke.rotation.z = a - Math.PI / 2;
      pivot.add(spoke);
      // Rim bulbs
      for (let b = 0; b < 3; b++) {
        const ab = a + (b / 3) * (Math.PI * 2 / SPOKES);
        const bulb = new THREE.Mesh(bulbGeo, beatLightMat(bulbColors[(k + b) % bulbColors.length]));
        bulb.position.set(Math.cos(ab) * (R + 1.4), Math.sin(ab) * (R + 1.4), 0);
        pivot.add(bulb);
      }
      // Hanging cabin (counter-rotated so it stays upright)
      const cabPivot = new THREE.Group();
      cabPivot.position.set(Math.cos(a) * R, Math.sin(a) * R, 0);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3.6, 3.6), toonMat(bulbColors[k % bulbColors.length]));
      cab.position.y = -3;
      attachInkOutline(cab, 0.1);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(3.2, 1.8, 4), whiteMat);
      roof.position.y = -0.4;
      roof.rotation.y = Math.PI / 4;
      cabPivot.add(cab, roof);
      pivot.add(cabPivot);
      cabins.push(cabPivot);
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 6, 16), beatLightMat(0xffd54f));
    hub.rotation.x = Math.PI / 2;
    pivot.add(hub);
    g.add(pivot);
    worldGroup.add(g);
    registerCarnivalRide('wheel', { pivot, cabins });
  }

  // ---- Carousel with a candy-striped canopy and bobbing horses ----
  {
    const [cx0, cz0] = course.infieldCenter || [0, 0];
    const spot = findSpot([[cx0 + 120, cz0 - 150], [cx0 - 60, cz0 - 170], [cx0 + 90, cz0 + 170], [cx0 - 90, cz0 + 150], [cx0 + 150, cz0 + 40]], 34);
    if (spot) {
      const g = new THREE.Group();
      g.position.set(spot[0], GROUND_Y, spot[1]);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(18, 19, 2, 32), toonMat(0x8a1f6e));
      base.position.y = 1;
      const pivot = new THREE.Group();
      const canopy = new THREE.Mesh(
        new THREE.ConeGeometry(21, 9, 24, 1, true),
        toonMat(0xffffff, { map: getCarnivalStripeTexture('#ff1744', '#fff4d6', 16) })
      );
      canopy.position.y = 17;
      attachInkOutline(canopy, 0.3);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 13, 10), toonMat(0xffd54f));
      pole.position.y = 7.5;
      pivot.add(canopy, pole);
      const horses = [];
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 11, 6), toonMat(0xffd54f));
        rod.position.set(Math.cos(a) * 13, 7.5, Math.sin(a) * 13);
        const horse = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.4, 4.2), toonMat([0xfff4d6, 0x00e5ff, 0xff4fa0][k % 3]));
        horse.position.set(Math.cos(a) * 13, 5, Math.sin(a) * 13);
        horse.rotation.y = -a;
        horse.userData.baseY = 5;
        attachInkOutline(horse, 0.08);
        pivot.add(rod, horse);
        horses.push(horse);
        const bulb = new THREE.Mesh(bulbGeo, beatLightMat(bulbColors[k % bulbColors.length]));
        bulb.position.set(Math.cos(a) * 20.5, 12.6, Math.sin(a) * 20.5);
        pivot.add(bulb);
      }
      g.add(base, pivot);
      worldGroup.add(g);
      registerCarnivalRide('carousel', { pivot, horses });
    }
  }

  // ---- Striped tents with pennants ----
  const tentPairs = [['#ff1744', '#fff4d6'], ['#2962ff', '#fff4d6'], ['#ffd54f', '#8a1f6e'], ['#00c853', '#fff4d6']];
  let placed = 0;
  let attempts = 0;
  while (placed < 14 && attempts < 900) {
    attempts++;
    const x = -400 + rand() * 1000;
    const z = -600 + rand() * 1300;
    const r = 8 + rand() * 7;
    if (!isClear(x, z, r + 16)) continue;
    const g = new THREE.Group();
    g.position.set(x, GROUND_Y, z);
    const [a, b] = tentPairs[placed % tentPairs.length];
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 6, 16, 1, true), toonMat(0xffffff, { map: getCarnivalStripeTexture(a, b, 12) }));
    wall.position.y = 3;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(r * 1.1, r * 0.9, 16), toonMat(0xffffff, { map: getCarnivalStripeTexture(a, b, 12) }));
    roof.position.y = 6 + r * 0.45;
    attachInkOutline(roof, 0.2);
    const flag = new THREE.Mesh(new THREE.ConeGeometry(0.9, 2.4, 3), beatLightMat(bulbColors[placed % bulbColors.length]));
    flag.position.y = 6 + r * 0.9 + 1.4;
    flag.rotation.z = Math.PI / 2;
    g.add(wall, roof, flag);
    worldGroup.add(g);
    placed++;
  }

  // ---- Game booths lining the midway (start straight) with bulb rows ----
  const halfW = state.TRACK_WIDTH * 0.5;
  for (let i = Math.floor(state.TRACK_SAMPLES * 0.015); i < state.TRACK_SAMPLES * 0.17; i += 7) {
    const f = state.trackFrames[i];
    [-1, 1].forEach((side) => {
      const p = f.pos.clone().addScaledVector(f.right, side * (halfW + 12));
      if (!isClear(p.x, p.z, halfW + 6)) return;
      const g = new THREE.Group();
      g.position.set(p.x, GROUND_Y, p.z);
      g.rotation.y = Math.atan2(f.tan.x, f.tan.z);
      const booth = new THREE.Mesh(new THREE.BoxGeometry(8, (f.pos.y - GROUND_Y) + 4, 6), toonMat([0x8a1f6e, 0x2962ff, 0x00897b][i % 3]));
      booth.position.y = ((f.pos.y - GROUND_Y) + 4) / 2;
      attachInkOutline(booth, 0.12);
      const awning = new THREE.Mesh(new THREE.BoxGeometry(9, 0.6, 7), toonMat(0xffffff, { map: getCarnivalStripeTexture('#ff1744', '#fff4d6', 8) }));
      awning.position.y = (f.pos.y - GROUND_Y) + 4.4;
      g.add(booth, awning);
      for (let b = 0; b < 4; b++) {
        const bulb = new THREE.Mesh(bulbGeo, beatLightMat(bulbColors[(b + i) % bulbColors.length]));
        bulb.position.set(-3.3 + b * 2.2, (f.pos.y - GROUND_Y) + 5.2, 3.6 * -side);
        g.add(bulb);
      }
      worldGroup.add(g);
    });
  }

  // ---- Wooden-style roller coaster loop in the background ----
  {
    const spot = findSpot([[-330, 40], [-320, -260], [520, 320], [-300, 300], [560, -420]], 150);
    if (spot) {
      const pts = [];
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        const h = 22 + Math.sin(a * 2) * 16 + Math.sin(a * 3 + 1) * 8 + 16;
        pts.push(new THREE.Vector3(spot[0] + Math.cos(a) * 110, GROUND_Y + h, spot[1] + Math.sin(a) * 60));
      }
      const curve = new THREE.CatmullRomCurve3(pts, true);
      const railMat = toonMat(0xff4fa0);
      const rail = new THREE.Mesh(new THREE.TubeGeometry(curve, 160, 0.9, 6, true), railMat);
      attachInkOutline(rail, 0.12);
      worldGroup.add(rail);
      for (let k = 0; k < 48; k++) {
        const p = curve.getPointAt(k / 48);
        const h = p.y - GROUND_Y;
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.9, h, 0.9), steelMat);
        post.position.set(p.x, GROUND_Y + h / 2, p.z);
        worldGroup.add(post);
        if (k % 3 === 0) {
          const bulb = new THREE.Mesh(bulbGeo, beatLightMat(bulbColors[k % bulbColors.length]));
          bulb.position.copy(p).add(new THREE.Vector3(0, 1.4, 0));
          worldGroup.add(bulb);
        }
      }
    }
  }
}

// =========================================================================
// MONORAIL JUNCTION: sunny retro-future city. Saucer-top towers, boomerang-roof
// pavilions, glass domes, a rocket fountain, palms, and a background monorail loop.
// =========================================================================
export function buildRetroDecor(_course) {
  const rand = makeSeededRand(1962);
  const GROUND_Y = 10;
  const isClear = (x, z, r) => minDistToCurrentTrack(x, z) > r;
  const white = toonMat(0xf5f7fa);
  const teal = toonMat(0x26c6da);
  const tangerine = toonMat(0xff8a3d);
  const pastels = [0x9be7c4, 0xffb4a2, 0xfff1a8, 0xa8d8ff, 0xd7b8ff].map((c) => toonMat(c));
  const glass = new THREE.MeshBasicMaterial({ color: 0x9ff3ff, transparent: true, opacity: 0.35, depthWrite: false });

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), toonMat(0x9fae9a));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = GROUND_Y;
  worldGroup.add(ground);

  // Saucer-top observation towers
  let placed = 0;
  let attempts = 0;
  while (placed < 9 && attempts < 800) {
    attempts++;
    const x = -500 + rand() * 1100;
    const z = -600 + rand() * 1250;
    const discR = 13 + rand() * 9;
    if (!isClear(x, z, discR + 18)) continue;
    const h = 45 + rand() * 55;
    const g = new THREE.Group();
    g.position.set(x, GROUND_Y, z);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 3.4, h, 14), white);
    stem.position.y = h / 2;
    attachInkOutline(stem, 0.25);
    const under = new THREE.Mesh(new THREE.CylinderGeometry(discR, discR * 0.55, 4, 28), teal);
    under.position.y = h;
    const top = new THREE.Mesh(new THREE.CylinderGeometry(discR * 0.7, discR, 2.4, 28), white);
    top.position.y = h + 3.2;
    attachInkOutline(top, 0.3);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(discR * 0.45, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), glass);
    dome.position.y = h + 4.4;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(discR + 0.4, 0.5, 6, 32), tangerine);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = h + 1.6;
    g.add(stem, under, top, dome, rim);
    worldGroup.add(g);
    placed++;
  }

  // Boomerang-roof pavilions
  placed = 0;
  attempts = 0;
  while (placed < 22 && attempts < 1000) {
    attempts++;
    const x = -500 + rand() * 1100;
    const z = -600 + rand() * 1250;
    const w = 18 + rand() * 20;
    const d = 12 + rand() * 10;
    if (!isClear(x, z, Math.max(w, d) * 0.6 + 16)) continue;
    const g = new THREE.Group();
    g.position.set(x, GROUND_Y, z);
    g.rotation.y = rand() * Math.PI;
    const h = 7 + rand() * 6;
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), pastels[placed % pastels.length]);
    body.position.y = h / 2;
    attachInkOutline(body, 0.2);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(w * 0.9, h * 0.35, d + 0.2), glass);
    strip.position.y = h * 0.55;
    [-1, 1].forEach((side) => {
      const roof = new THREE.Mesh(new THREE.BoxGeometry(w * 0.58, 0.8, d + 3), white);
      roof.position.set(side * w * 0.26, h + 1.6, 0);
      roof.rotation.z = side * 0.22;
      attachInkOutline(roof, 0.12);
      g.add(roof);
    });
    g.add(body, strip);
    worldGroup.add(g);
    placed++;
  }

  // Glass domes
  placed = 0;
  attempts = 0;
  while (placed < 4 && attempts < 400) {
    attempts++;
    const x = -500 + rand() * 1100;
    const z = -600 + rand() * 1250;
    const r = 18 + rand() * 12;
    if (!isClear(x, z, r + 14)) continue;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 2, 32), white);
    base.position.set(x, GROUND_Y + 1, z);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), glass);
    dome.position.set(x, GROUND_Y + 2, z);
    const ribs = new THREE.Mesh(new THREE.SphereGeometry(r + 0.1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.35 }));
    ribs.position.copy(dome.position);
    worldGroup.add(base, dome, ribs);
    placed++;
  }

  // Rocket fountain in a plaza
  {
    const spots = [[150, 40], [100, -100], [220, 150], [0, 120]];
    const spot = spots.find(([x, z]) => isClear(x, z, 30));
    if (spot) {
      const g = new THREE.Group();
      g.position.set(spot[0], GROUND_Y, spot[1]);
      const pool = new THREE.Mesh(new THREE.CylinderGeometry(16, 17, 1.2, 32), toonMat(0x4dd0e1));
      pool.position.y = 0.6;
      const body = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 4, 26, 16), white);
      body.position.y = 15;
      attachInkOutline(body, 0.25);
      const nose = new THREE.Mesh(new THREE.ConeGeometry(3.2, 9, 16), tangerine);
      nose.position.y = 32.5;
      g.add(pool, body, nose);
      for (let k = 0; k < 3; k++) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.8, 9, 6), teal);
        const a = (k / 3) * Math.PI * 2;
        fin.position.set(Math.cos(a) * 4.5, 5.5, Math.sin(a) * 4.5);
        fin.rotation.y = -a;
        g.add(fin);
      }
      worldGroup.add(g);
    }
  }

  // Retro palms
  const trunkMat = toonMat(0xb07a4f);
  const frondMat = toonMat(0x2fbf71);
  placed = 0;
  attempts = 0;
  while (placed < 26 && attempts < 900) {
    attempts++;
    const x = -500 + rand() * 1100;
    const z = -600 + rand() * 1250;
    if (!isClear(x, z, 14)) continue;
    const h = 12 + rand() * 8;
    const g = new THREE.Group();
    g.position.set(x, GROUND_Y, z);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.8, h, 7), trunkMat);
    trunk.position.y = h / 2;
    trunk.rotation.z = (rand() - 0.5) * 0.2;
    g.add(trunk);
    for (let k = 0; k < 6; k++) {
      const frond = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.2, 7), frondMat);
      const a = (k / 6) * Math.PI * 2;
      frond.position.set(Math.cos(a) * 3, h - 0.6, Math.sin(a) * 3);
      frond.rotation.y = -a + Math.PI / 2;
      frond.rotation.x = 0.35;
      g.add(frond);
    }
    worldGroup.add(g);
    placed++;
  }

  // Background monorail loop with its own little train (animated by the monorail module)
  {
    const spots = [[-420, 40], [700, 100], [-380, -380], [650, -500], [-400, 600]];
    const spot = spots.find(([x, z]) => isClear(x, z, 170));
    if (spot) {
      const R = 140;
      const y = GROUND_Y + 22;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(R, 1.2, 8, 96), white);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(spot[0], y, spot[1]);
      worldGroup.add(ring);
      for (let k = 0; k < 18; k++) {
        const a = (k / 18) * Math.PI * 2;
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 1.2, 22, 8), white);
        post.position.set(spot[0] + Math.cos(a) * R, GROUND_Y + 11, spot[1] + Math.sin(a) * R);
        worldGroup.add(post);
      }
      const pivot = new THREE.Group();
      pivot.position.set(spot[0], y + 2.2, spot[1]);
      for (let k = 0; k < 3; k++) {
        const car = new THREE.Mesh(new THREE.CapsuleGeometry(2.2, 8, 6, 12), k === 0 ? tangerine : white);
        const a = -k * 0.085;
        car.position.set(Math.cos(a) * R, 0, Math.sin(a) * R);
        // Capsule axis (local +y) along the ring's tangent
        car.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-Math.sin(a), 0, Math.cos(a)));
        attachInkOutline(car, 0.12);
        pivot.add(car);
      }
      worldGroup.add(pivot);
      state.animatedGlobes.push(pivot);
    }
  }

  // Pastel skyline on the horizon
  for (let k = 0; k < 30; k++) {
    const ang = (k / 30) * Math.PI * 2 + rand() * 0.1;
    const rad = 1100 + rand() * 150;
    const w = 30 + rand() * 50;
    const h = 60 + rand() * 140;
    const b = new THREE.Mesh(new THREE.CapsuleGeometry(w * 0.5, h, 4, 10), pastels[k % pastels.length]);
    b.position.set(150 + Math.cos(ang) * rad, GROUND_Y + h * 0.5, 80 + Math.sin(ang) * rad);
    worldGroup.add(b);
  }
}

// =========================================================================
// STORM COAST: grassy headland ending in a sheer cliff, open ocean with sea stacks
// and surf, windswept pines, a cliff-top chapel, standing stones and fence posts
// =========================================================================
export function buildStormDecor(course) {
  const rand = makeSeededRand(1703);
  const LAND_Y = 20;
  const SEA_Y = 2;
  const coastX = course.coastX || 500;
  const isClear = (x, z, r) => minDistToCurrentTrack(x, z) > r;
  const rockMat = toonMat(0x6d6a73);
  const darkRock = toonMat(0x4a4852);
  const grassMat = toonMat(0x4f7a4a);
  const stoneMat = toonMat(0xb8b2a6);
  const pineMat = toonMat(0x2d5a3d);
  const trunkMat = toonMat(0x5a4032);

  // Ocean everywhere below; land plateau only on the landward side of the coast
  const ocean = new THREE.Mesh(new THREE.PlaneGeometry(7000, 7000), new THREE.MeshBasicMaterial({ map: getOceanTexture() }));
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.y = SEA_Y;
  worldGroup.add(ocean);
  const landW = coastX + 2500;
  const land = new THREE.Mesh(new THREE.PlaneGeometry(landW, 6000), grassMat);
  land.rotation.x = -Math.PI / 2;
  land.position.set(coastX - landW / 2, LAND_Y, 0);
  worldGroup.add(land);

  // Cliff face along the coast (instanced rock slabs with jagged heights)
  const slabGeo = new THREE.BoxGeometry(1, 1, 1);
  const slabs = [];
  for (let z = -1400; z <= 1400; z += 14) {
    const w = 10 + rand() * 10;
    const h = (LAND_Y - SEA_Y) + 2 + rand() * 5;
    slabs.push({ x: coastX + (rand() - 0.5) * 6, z, w, h, d: 14 + rand() * 4, yaw: (rand() - 0.5) * 0.4 });
  }
  [rockMat, darkRock].forEach((mat, mi) => {
    const mine = slabs.filter((_, k) => k % 2 === mi);
    const inst = new THREE.InstancedMesh(slabGeo, mat, mine.length);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    mine.forEach((sl, k) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), sl.yaw);
      m4.compose(new THREE.Vector3(sl.x, SEA_Y + sl.h / 2, sl.z), q, new THREE.Vector3(sl.w, sl.h, sl.d));
      inst.setMatrixAt(k, m4);
    });
    inst.instanceMatrix.needsUpdate = true;
    worldGroup.add(inst);
  });

  // Surf line at the cliff foot
  const foamMat = new THREE.MeshBasicMaterial({ color: 0xf2fbff, transparent: true, opacity: 0.7 });
  const foam = new THREE.Mesh(new THREE.PlaneGeometry(10, 2800), foamMat);
  foam.rotation.x = -Math.PI / 2;
  foam.position.set(coastX + 12, SEA_Y + 0.2, 0);
  worldGroup.add(foam);

  // Sea stacks out in the water
  for (let k = 0; k < 9; k++) {
    const x = coastX + 70 + rand() * 500;
    const z = -900 + rand() * 1800;
    const r = 8 + rand() * 14;
    const h = 20 + rand() * 45;
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.7, r, h, 7), k % 2 ? rockMat : darkRock);
    stack.position.set(x, SEA_Y + h / 2, z);
    stack.rotation.y = rand() * Math.PI;
    attachInkOutline(stack, 0.35);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.72, r * 0.7, 1.5, 7), grassMat);
    top.position.set(x, SEA_Y + h + 0.6, z);
    worldGroup.add(stack, top);
  }

  // Windswept pines on the headland (all leaning inland, away from the sea)
  let placed = 0;
  let attempts = 0;
  while (placed < 55 && attempts < 1400) {
    attempts++;
    const x = -900 + rand() * (coastX + 850);
    const z = -800 + rand() * 1600;
    if (x > coastX - 12 || !isClear(x, z, 16)) continue;
    const h = 9 + rand() * 9;
    const g = new THREE.Group();
    g.position.set(x, LAND_Y, z);
    g.rotation.z = 0.18 + rand() * 0.12; // lean away from the ocean (+x)
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.6, h, 6), trunkMat);
    trunk.position.y = h / 2;
    g.add(trunk);
    for (let k = 0; k < 3; k++) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(3.4 - k * 0.8, 4.5, 7), pineMat);
      cone.position.set(-0.6 * k, h * 0.55 + k * 2.6, 0);
      g.add(cone);
    }
    worldGroup.add(g);
    placed++;
  }

  // Cliff-top chapel with a warm window glow
  {
    const spots = [[280, 600], [150, 640], [330, 520], [-200, 560], [100, -480]];
    const spot = spots.find(([x, z]) => x < coastX - 20 && isClear(x, z, 26));
    if (spot) {
      const g = new THREE.Group();
      g.position.set(spot[0], LAND_Y, spot[1]);
      g.rotation.y = rand() * Math.PI;
      const nave = new THREE.Mesh(new THREE.BoxGeometry(10, 8, 18), stoneMat);
      nave.position.y = 4;
      attachInkOutline(nave, 0.2);
      const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 7.6, 6, 4, 1), darkRock);
      roof.rotation.y = Math.PI / 4;
      roof.scale.set(1, 1, 1.75);
      roof.position.y = 11;
      const tower = new THREE.Mesh(new THREE.BoxGeometry(5, 18, 5), stoneMat);
      tower.position.set(0, 9, -11);
      attachInkOutline(tower, 0.2);
      const spire = new THREE.Mesh(new THREE.ConeGeometry(3.6, 7, 4), darkRock);
      spire.position.set(0, 21.5, -11);
      spire.rotation.y = Math.PI / 4;
      const glow = new THREE.Mesh(new THREE.BoxGeometry(10.2, 2.4, 1.2), new THREE.MeshBasicMaterial({ color: 0xffc46b }));
      glow.position.set(0, 4.5, 3);
      g.add(nave, roof, tower, spire, glow);
      worldGroup.add(g);
    }
  }

  // Standing stones on the moor
  placed = 0;
  attempts = 0;
  while (placed < 14 && attempts < 600) {
    attempts++;
    const x = -800 + rand() * 700;
    const z = -600 + rand() * 1300;
    if (!isClear(x, z, 14)) continue;
    const stone = new THREE.Mesh(new THREE.BoxGeometry(2.2, 6 + rand() * 5, 1.3), stoneMat);
    stone.position.set(x, LAND_Y + 3.5, z);
    stone.rotation.set((rand() - 0.5) * 0.15, rand() * Math.PI, (rand() - 0.5) * 0.15);
    attachInkOutline(stone, 0.12);
    worldGroup.add(stone);
    placed++;
  }

  // Weathered fence posts along both road edges
  const halfW = state.TRACK_WIDTH * 0.5;
  const postGeo = new THREE.BoxGeometry(0.5, 2.2, 0.5);
  const postMat = toonMat(0x7a5c45);
  const postSpots = [];
  for (let i = 0; i < state.TRACK_SAMPLES; i += 3) {
    const f = state.trackFrames[i];
    [-1, 1].forEach((side) => {
      const p = f.pos.clone().addScaledVector(f.right, side * (halfW + 2.4));
      postSpots.push(p);
    });
  }
  const postInst = new THREE.InstancedMesh(postGeo, postMat, postSpots.length);
  const pm = new THREE.Matrix4();
  postSpots.forEach((p, k) => {
    pm.makeTranslation(p.x, p.y + 1.1, p.z);
    postInst.setMatrixAt(k, pm);
  });
  postInst.instanceMatrix.needsUpdate = true;
  worldGroup.add(postInst);
}
