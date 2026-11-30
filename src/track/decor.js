import * as THREE from 'three';
import { PALETTE, SHORTCUT_WIDTH } from '../config/constants.js';
import { state } from '../state/gameState.js';
import { makeSeededRand } from '../utils/rng.js';
import {
  worldGroup,
  attachInkOutline,
  toonMat,
} from '../rendering/scene.js';
import { getBuildingTextures } from '../rendering/textures.js';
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

export function buildAsteroidsDecor(_course) {
  const rand = makeSeededRand(2042);
  const cyanNeon = new THREE.MeshBasicMaterial({ color: PALETTE.cyan });
  const goldNeon = new THREE.MeshBasicMaterial({ color: PALETTE.yellow });
  const emeraldNeon = new THREE.MeshBasicMaterial({ color: PALETTE.emerald });
  const crimsonNeon = new THREE.MeshBasicMaterial({ color: PALETTE.crimson });

  // 4 COLOSSAL SLALOM LANDMARK PLANETS positioned right inside each rhythmic snake drift bend!
  const planets = [
    { x: 55,   y: 52, z: -185, r: 44, col: 0x1565c0, em: 0x082a5c, ringCol: cyanNeon,    ringR: 68, tilt: 0.38 }, // Cobalt Ringed Gas Giant
    { x: 345,  y: 48, z: -25,  r: 38, col: 0xd84315, em: 0x5c1406, ringCol: goldNeon,    ringR: 58, tilt: -0.32 }, // Crimson Volcanic Mars-World
    { x: 165,  y: 42, z: 335,  r: 34, col: 0x00897b, em: 0x003d33, ringCol: emeraldNeon, ringR: 52, tilt: 0.44 }, // Emerald Krypton Moon
    { x: -145, y: 50, z: 355,  r: 32, col: 0xffb300, em: 0x664000, ringCol: crimsonNeon, ringR: 46, tilt: -0.36 } // Golden Helios Dwarf Planet
  ];
  planets.forEach((pl) => {
    // Double-check clearance so even planetary rings never clip the asteroid road!
    const minClear = minDistToCurrentTrack(pl.x, pl.z);
    const safeRingR = Math.min(pl.ringR, Math.max(pl.r + 6, minClear - 18));
    const safeR = Math.min(pl.r, Math.max(16, safeRingR - 14));
    const pivot = new THREE.Group();
    pivot.position.set(pl.x, pl.y, pl.z);
    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(safeR, 22, 16),
      toonMat(pl.col, { emissive: pl.em, emissiveIntensity: 0.45 })
    );
    attachInkOutline(sphere, 1.3);
    const ring1 = new THREE.Mesh(new THREE.TorusGeometry(safeRingR, 3.2, 8, 36), pl.ringCol);
    ring1.rotation.x = Math.PI * 0.44;
    ring1.rotation.y = pl.tilt;
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(safeRingR * 0.86, 1.4, 6, 32), goldNeon);
    ring2.rotation.x = Math.PI * 0.44;
    ring2.rotation.y = pl.tilt;
    pivot.add(sphere, ring1, ring2);
    worldGroup.add(pivot);
    state.animatedGlobes.push(pivot);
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
    if (planets.some((pl) => Math.hypot(x - pl.x, z - pl.z) < pl.ringR + rad + 12)) continue;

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
  const tubeWallMat = new THREE.MeshBasicMaterial({
    color: 0x7b1fa2,
    transparent: true,
    opacity: 0.13,
    side: THREE.DoubleSide,
    depthWrite: false
  });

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
    if (!nearSc && i % 20 === 0) {
      const shell = new THREE.Mesh(
        new THREE.CylinderGeometry(ringR + 0.8, ringR + 0.8, 36, 18, 1, true),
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

