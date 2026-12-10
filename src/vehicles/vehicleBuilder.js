import * as THREE from 'three';
import { PALETTE } from '../config/constants.js';
import {
  scene,
  attachInkOutline,
  toonMat,
  disposeObject3D,
} from '../rendering/scene.js';

export function createVehicleMesh(scheme) {
  const livery = scheme.livery;
  const bodyType = scheme.bodyType || 'comet';
  const root = new THREE.Group();
  const bodyMat = toonMat(livery.body, bodyType === 'lantern' ? { transparent: true, opacity: 0.86, emissive: 0x008844, emissiveIntensity: 0.5 } : {});
  const accentMat = toonMat(livery.accent);
  const chromeMat = toonMat(PALETTE.cream);
  const darkMat = toonMat(0x161c2e);
  const trimNeonMat = new THREE.MeshBasicMaterial({ color: livery.neon });
  const headlightMat = new THREE.MeshBasicMaterial({ color: PALETTE.yellow });
  const taillightMat = new THREE.MeshBasicMaterial({ color: PALETTE.crimson });
  const canopyMat = toonMat(livery.canopy || 0x5ef2ff, {
    transparent: true,
    opacity: 0.8,
    emissive: livery.canopyEmissive || 0x006688,
    emissiveIntensity: 0.45
  });

  const flameCones = [];
  const flameOuterMat = new THREE.MeshBasicMaterial({ color: livery.neon, transparent: true, opacity: 0.92 });
  const flameCoreMat = new THREE.MeshBasicMaterial({ color: PALETTE.yellow });
  const exhaustMat = toonMat(0x283254);

  function addThruster(x, y, z, rad = 0.28, len = 1.6) {
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.85, rad * 1.15, 0.72, 10), exhaustMat);
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position.set(x, y, z);
    attachInkOutline(nozzle, 0.06);
    root.add(nozzle);

    const ring = new THREE.Mesh(new THREE.TorusGeometry(rad * 0.9, 0.05, 6, 12), taillightMat);
    ring.position.set(x, y, z - 0.34);
    root.add(ring);

    const flamePivot = new THREE.Group();
    flamePivot.position.set(x, y, z - 0.36);
    const fGeo = new THREE.ConeGeometry(rad, len, 8);
    fGeo.rotateX(-Math.PI / 2);
    fGeo.translate(0, 0, -len * 0.5);
    const fOuter = new THREE.Mesh(fGeo, flameOuterMat);
    const fCore = new THREE.Mesh(fGeo, flameCoreMat);
    fCore.scale.set(0.55, 0.55, 0.65);
    flamePivot.add(fOuter, fCore);
    root.add(flamePivot);
    flameCones.push(flamePivot);
  }

  const wheels = [];
  const frontWheelPivots = [];
  const tireMat = toonMat(0x131624);
  const rimMat = new THREE.MeshBasicMaterial({ color: livery.neon });

  function addWheels(coords, isHoverRing = false) {
    coords.forEach((wc) => {
      const pivot = new THREE.Group();
      pivot.position.set(wc.x, wc.y, wc.z);
      const wGroup = new THREE.Group();
      if (isHoverRing) {
        // Glowing floating Hard-Light Lantern energy rings sized so outer radius === wc.r (flush on y=0!)
        const tubeR = 0.12;
        const ringR = Math.max(0.24, (wc.r || 0.48) - tubeR);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(ringR, tubeR, 8, 18), rimMat);
        ring.rotation.y = Math.PI / 2;
        const hub = new THREE.Mesh(new THREE.OctahedronGeometry(0.20, 0), new THREE.MeshBasicMaterial({ color: PALETTE.yellow }));
        wGroup.add(ring, hub);
      } else {
        const tGeo = new THREE.CylinderGeometry(wc.r || 0.46, wc.r || 0.46, wc.w || 0.40, 14);
        tGeo.rotateZ(Math.PI / 2);
        const rGeo = new THREE.CylinderGeometry((wc.r || 0.46) * 0.54, (wc.r || 0.46) * 0.54, (wc.w || 0.40) + 0.03, 10);
        rGeo.rotateZ(Math.PI / 2);
        const tire = new THREE.Mesh(tGeo, tireMat);
        attachInkOutline(tire, 0.06);
        const rim = new THREE.Mesh(rGeo, rimMat);
        wGroup.add(tire, rim);
      }
      pivot.add(wGroup);
      root.add(pivot);
      wheels.push(wGroup);
      if (wc.front) frontWheelPivots.push(pivot);
    });
  }

  // ---- BUILD DISTINCT 3D CHASSIS SILHOUETTE PER CAR ----
  let spinCore = null;
  if (bodyType === 'valkyrie') {
    // #10 NOVA VALKYRIE: Cosmic Star-Hawk Interceptor with Forward Canards & Starburst Reactor!
    const fuselage = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.68, 5.4), bodyMat);
    fuselage.position.set(0, 0.72, 0.1);
    attachInkOutline(fuselage, 0.08);
    root.add(fuselage);

    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.86, 2.0, 6), accentMat);
    nose.rotation.x = Math.PI / 2;
    nose.scale.set(1.05, 1.0, 0.48);
    nose.position.set(0, 0.68, 3.65);
    attachInkOutline(nose, 0.07);
    root.add(nose);

    [-1, 1].forEach((side) => {
      const canard = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.14, 1.1), accentMat);
      canard.position.set(side * 1.15, 0.68, 2.25);
      canard.rotation.y = side * -0.45;
      attachInkOutline(canard, 0.05);
      root.add(canard);

      const wing = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.16, 2.4), bodyMat);
      wing.position.set(side * 1.65, 1.18, -0.95);
      wing.rotation.z = side * 0.24;
      wing.rotation.y = side * -0.32;
      attachInkOutline(wing, 0.065);
      root.add(wing);

      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, 2.5), trimNeonMat);
      tip.position.set(side * 2.42, 1.38, -1.25);
      tip.rotation.y = side * -0.32;
      root.add(tip);
    });

    const cockpit = new THREE.Mesh(new THREE.SphereGeometry(0.84, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), canopyMat);
    cockpit.scale.set(0.88, 0.72, 1.75);
    cockpit.position.set(0, 1.02, 0.15);
    attachInkOutline(cockpit, 0.06);
    root.add(cockpit);

    const starCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), trimNeonMat);
    starCore.position.set(0, 1.25, -1.75);
    root.add(starCore);
    spinCore = starCore;

    addThruster(0, 0.78, -2.75, 0.34, 2.2);
    addThruster(-0.88, 0.72, -2.55, 0.24, 1.8);
    addThruster(0.88, 0.72, -2.55, 0.24, 1.8);
    addWheels([
      { x: -1.24, y: 0.46, z: 1.75, r: 0.46, front: true },
      { x:  1.24, y: 0.46, z: 1.75, r: 0.46, front: true },
      { x: -1.32, y: 0.52, z: -1.55, r: 0.52, front: false },
      { x:  1.32, y: 0.52, z: -1.55, r: 0.52, front: false }
    ], true);
  } else if (bodyType === 'reaper') {
    // #11 VOID REAPER: Split-Fork Dark-Matter Singularity Prototype with Spinning Mini Black Hole Core!
    const rearBody = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.68, 2.8), bodyMat);
    rearBody.position.set(0, 0.68, -1.05);
    attachInkOutline(rearBody, 0.08);
    root.add(rearBody);

    // Twin Forward Prong Forks framing a Spinning Singularity Core!
    [-1.02, 1.02].forEach((px) => {
      const prong = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.56, 3.65), bodyMat);
      prong.position.set(px, 0.66, 1.55);
      attachInkOutline(prong, 0.07);
      root.add(prong);

      const blade = new THREE.Mesh(new THREE.ConeGeometry(0.36, 1.35, 4), accentMat);
      blade.rotation.x = Math.PI / 2;
      blade.position.set(px, 0.64, 3.95);
      attachInkOutline(blade, 0.05);
      root.add(blade);

      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 3.6), trimNeonMat);
      strip.position.set(px, 0.98, 1.55);
      root.add(strip);
    });

    // Floating Spinning Mini Black Hole + Accretion Ring right between the front forks!
    const bhCore = new THREE.Group();
    bhCore.position.set(0, 0.72, 1.75);
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.44, 12, 10), new THREE.MeshBasicMaterial({ color: 0x030108 }));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.10, 6, 20), trimNeonMat);
    ring.rotation.x = Math.PI * 0.35;
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.07, 6, 18), new THREE.MeshBasicMaterial({ color: PALETTE.yellow }));
    ring2.rotation.y = Math.PI * 0.4;
    bhCore.add(orb, ring, ring2);
    root.add(bhCore);
    spinCore = bhCore;

    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.84, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), canopyMat);
    canopy.scale.set(0.92, 0.68, 1.55);
    canopy.position.set(0, 1.0, -0.75);
    attachInkOutline(canopy, 0.06);
    root.add(canopy);

    addThruster(0, 0.76, -2.75, 0.36, 2.15);
    addThruster(-0.85, 0.68, -2.6, 0.25, 1.75);
    addThruster(0.85, 0.68, -2.6, 0.25, 1.75);
    addWheels([
      { x: -1.36, y: 0.46, z: 1.75, r: 0.46, w: 0.38, front: true },
      { x:  1.36, y: 0.46, z: 1.75, r: 0.46, w: 0.38, front: true },
      { x: -1.42, y: 0.52, z: -1.55, r: 0.52, w: 0.48, front: false },
      { x:  1.42, y: 0.52, z: -1.55, r: 0.52, w: 0.48, front: false }
    ]);
  } else if (bodyType === 'vanguard') {
    // #12 TITAN VANGUARD: Armored Galactic Dreadnought Space-Cruiser Juggernaut!
    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.75, 1.02, 5.5), bodyMat);
    hull.position.set(0, 0.88, -0.05);
    attachInkOutline(hull, 0.095);
    root.add(hull);

    const prow = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.72, 1.45), accentMat);
    prow.position.set(0, 0.76, 3.15);
    attachInkOutline(prow, 0.08);
    root.add(prow);

    const reactor = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.22, 12), trimNeonMat);
    reactor.rotation.x = Math.PI / 2;
    reactor.position.set(0, 0.78, 3.88);
    root.add(reactor);

    const bridge = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.68, 2.05), canopyMat);
    bridge.position.set(0, 1.66, -0.55);
    attachInkOutline(bridge, 0.075);
    root.add(bridge);

    // Twin Dorsal Space-Cruiser Turret Pods
    [-1.18, 1.18].forEach((sx) => {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.52, 2.5), accentMat);
      pod.position.set(sx, 1.45, -1.0);
      attachInkOutline(pod, 0.065);
      root.add(pod);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 1.85, 8), trimNeonMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(sx, 1.48, 0.95);
      root.add(barrel);
    });

    addThruster(-0.92, 0.82, -3.0, 0.32, 2.1);
    addThruster(-0.34, 0.82, -3.0, 0.30, 2.0);
    addThruster( 0.34, 0.82, -3.0, 0.30, 2.0);
    addThruster( 0.92, 0.82, -3.0, 0.32, 2.1);
    addWheels([
      { x: -1.64, y: 0.54, z:  1.75, r: 0.54, w: 0.52, front: true },
      { x:  1.64, y: 0.54, z:  1.75, r: 0.54, w: 0.52, front: true },
      { x: -1.68, y: 0.56, z: -0.25, r: 0.56, w: 0.54, front: false },
      { x:  1.68, y: 0.56, z: -0.25, r: 0.56, w: 0.54, front: false },
      { x: -1.68, y: 0.58, z: -1.85, r: 0.58, w: 0.56, front: false },
      { x:  1.68, y: 0.58, z: -1.85, r: 0.58, w: 0.56, front: false }
    ]);
  } else if (bodyType === 'hyperion') {
    // #13 HYPERION PRIME (FINAL UNLOCKABLE SUPER CAR!): Prismatic Golden Celestial Hyper-Racer!
    const fuselage = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.66, 5.65), bodyMat);
    fuselage.position.set(0, 0.72, 0.12);
    attachInkOutline(fuselage, 0.085);
    root.add(fuselage);

    // Bake rotation into nose geometry BEFORE non-uniform scale so nose points dead-straight forward!
    const noseGeo = new THREE.ConeGeometry(0.92, 2.2, 4);
    noseGeo.rotateY(Math.PI / 4);
    noseGeo.rotateX(Math.PI / 2);
    const nose = new THREE.Mesh(noseGeo, accentMat);
    nose.scale.set(1.15, 0.44, 1.0);
    nose.position.set(0, 0.68, 3.85);
    attachInkOutline(nose, 0.075);
    root.add(nose);

    const prismCanopy = new THREE.Mesh(new THREE.SphereGeometry(0.88, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), canopyMat);
    prismCanopy.scale.set(0.92, 0.76, 1.85);
    prismCanopy.position.set(0, 1.02, 0.1);
    attachInkOutline(prismCanopy, 0.06);
    root.add(prismCanopy);

    // Swept Golden-Cyan Celestial Halo Wings (mounted cleanly above rear hover rings!)
    [-1, 1].forEach((side) => {
      const wingMain = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.15, 2.35), bodyMat);
      wingMain.position.set(side * 1.75, 1.18, -0.85);
      wingMain.rotation.z = side * 0.24;
      wingMain.rotation.y = side * -0.35;
      attachInkOutline(wingMain, 0.065);
      root.add(wingMain);

      const energyEdge = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.17, 0.32), trimNeonMat);
      energyEdge.position.set(side * 1.85, 1.32, -1.85);
      energyEdge.rotation.z = side * 0.26;
      energyEdge.rotation.y = side * -0.35;
      root.add(energyEdge);

      const crestFin = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.35, 1.9), accentMat);
      crestFin.position.set(side * 1.22, 1.56, -1.75);
      crestFin.rotation.z = side * -0.38;
      attachInkOutline(crestFin, 0.055);
      root.add(crestFin);
    });

    // Orbiting Celestial Cosmic Halo Ring perched cleanly ABOVE rear fuselage (zero body/road clipping!)
    const haloPivot = new THREE.Group();
    haloPivot.position.set(0, 1.92, -1.75);
    const haloOuter = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.11, 8, 28), trimNeonMat);
    const haloInner = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.08, 6, 24), new THREE.MeshBasicMaterial({ color: 0xff00a8 }));
    haloInner.rotation.x = Math.PI * 0.35;
    const starJewel = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), new THREE.MeshBasicMaterial({ color: PALETTE.yellow }));
    haloPivot.add(haloOuter, haloInner, starJewel);
    root.add(haloPivot);
    spinCore = haloPivot;

    addThruster(-0.92, 0.74, -2.85, 0.28, 2.2);
    addThruster(-0.32, 0.84, -2.95, 0.32, 2.5);
    addThruster( 0.32, 0.84, -2.95, 0.32, 2.5);
    addThruster( 0.92, 0.74, -2.85, 0.28, 2.2);
    addWheels([
      { x: -1.34, y: 0.50, z: 1.85, r: 0.50, front: true },
      { x:  1.34, y: 0.50, z: 1.85, r: 0.50, front: true },
      { x: -1.42, y: 0.54, z: -1.55, r: 0.54, front: false },
      { x:  1.42, y: 0.54, z: -1.55, r: 0.54, front: false }
    ], true);
  } else if (bodyType === 'gotham') {
    // #02 GOTHAM INTERCEPTOR: Wide low-slung armored Bat-wedge with jagged twin bat-wings!
    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.72, 5.15), bodyMat);
    hull.position.set(0, 0.66, -0.05);
    attachInkOutline(hull, 0.09);
    root.add(hull);

    const prow = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.52, 1.85), accentMat);
    prow.position.set(0, 0.58, 2.75);
    attachInkOutline(prow, 0.08);
    root.add(prow);

    // Armored front fenders flanking intake
    [-1.08, 1.08].forEach((sx) => {
      const fender = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.64, 2.1), bodyMat);
      fender.position.set(sx, 0.66, 2.15);
      attachInkOutline(fender, 0.07);
      root.add(fender);

      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.16, 0.16), headlightMat);
      hl.position.set(sx, 0.72, 3.22);
      root.add(hl);
    });

    // Angular armored canopy
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.56, 2.1), canopyMat);
    canopy.position.set(0, 1.18, -0.2);
    attachInkOutline(canopy, 0.07);
    root.add(canopy);

    // Jagged Bat-Wing Twin Tailfins
    const batFin = new THREE.Shape();
    batFin.moveTo(0, 0);
    batFin.lineTo(2.5, 0);
    batFin.lineTo(2.9, 1.55);
    batFin.lineTo(1.9, 1.05);
    batFin.lineTo(1.3, 1.35);
    batFin.lineTo(0.2, 0.45);
    batFin.closePath();
    const batGeo = new THREE.ExtrudeGeometry(batFin, { depth: 0.16, bevelEnabled: false });
    batGeo.rotateY(Math.PI / 2);
    [-1, 1].forEach((side) => {
      const fin = new THREE.Mesh(batGeo, bodyMat);
      fin.position.set(side * 1.24 - 0.08, 0.75, -0.35);
      fin.rotation.z = side * -0.26;
      attachInkOutline(fin, 0.07);
      root.add(fin);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 4.7), trimNeonMat);
      trim.position.set(side * 1.32, 1.05, 0.05);
      root.add(trim);
    });

    addThruster(0, 0.72, -2.8, 0.42, 1.9);
    addThruster(-0.82, 0.65, -2.65, 0.24, 1.3);
    addThruster(0.82, 0.65, -2.65, 0.24, 1.3);
    addWheels([
      { x: -1.56, y: 0.48, z: 1.65, r: 0.48, w: 0.44, front: true },
      { x:  1.56, y: 0.48, z: 1.65, r: 0.48, w: 0.44, front: true },
      { x: -1.66, y: 0.56, z: -1.5, r: 0.56, w: 0.62, front: false },
      { x:  1.66, y: 0.56, z: -1.5, r: 0.56, w: 0.62, front: false }
    ]);
  } else if (bodyType === 'streak') {
    // #03 CENTRAL STREAK: Ultra-narrow Open-Wheel F1 Speedster with exposed front wing & lightning pods!
    const spine = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.62, 5.2), bodyMat);
    spine.position.set(0, 0.62, 0.1);
    attachInkOutline(spine, 0.075);
    root.add(spine);

    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.55, 2.1, 6), bodyMat);
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, 0.56, 3.45);
    attachInkOutline(nose, 0.07);
    root.add(nose);

    // Wide F1 Front Wing + Endplates
    const fWing = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.14, 0.75), accentMat);
    fWing.position.set(0, 0.34, 3.4);
    attachInkOutline(fWing, 0.05);
    root.add(fWing);

    // Sculpted Lightning Sidepods
    [-0.9, 0.9].forEach((sx) => {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.52, 2.3), bodyMat);
      pod.position.set(sx, 0.58, -0.35);
      attachInkOutline(pod, 0.06);
      root.add(pod);
      const bolt = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 2.5), trimNeonMat);
      bolt.position.set(sx * 1.42, 0.66, -0.35);
      root.add(bolt);
    });

    // Sleek Halo Cockpit + Tall Rear F1 Wing
    const helm = new THREE.Mesh(new THREE.SphereGeometry(0.52, 12, 10), accentMat);
    helm.position.set(0, 1.06, -0.2);
    attachInkOutline(helm, 0.05);
    root.add(helm);

    const rearWing = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.18, 0.85), accentMat);
    rearWing.position.set(0, 1.52, -2.28);
    attachInkOutline(rearWing, 0.06);
    root.add(rearWing);
    [-1.18, 1.18].forEach((wx) => {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.85, 0.95), trimNeonMat);
      plate.position.set(wx, 1.25, -2.28);
      root.add(plate);
    });

    addThruster(0, 0.65, -2.65, 0.32, 1.75);
    addWheels([
      { x: -1.26, y: 0.44, z: 1.95, r: 0.44, w: 0.36, front: true },
      { x:  1.26, y: 0.44, z: 1.95, r: 0.44, w: 0.36, front: true },
      { x: -1.32, y: 0.50, z: -1.55, r: 0.50, w: 0.52, front: false },
      { x:  1.32, y: 0.50, z: -1.55, r: 0.50, w: 0.52, front: false }
    ]);
  } else if (bodyType === 'trident') {
    // #04 TRIDENT HYDRO-JET: Twin-Pontoon Catamaran with towering dorsal shark-fin!
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.54, 3.6), bodyMat);
    bridge.position.set(0, 0.72, -0.35);
    attachInkOutline(bridge, 0.08);
    root.add(bridge);

    // Twin Forward Catamaran Pontoons!
    [-1.05, 1.05].forEach((px) => {
      const hull = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.66, 5.2), bodyMat);
      hull.position.set(px, 0.62, 0.45);
      attachInkOutline(hull, 0.075);
      root.add(hull);

      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.45, 6), accentMat);
      tip.rotation.x = Math.PI / 2;
      tip.position.set(px, 0.62, 3.65);
      attachInkOutline(tip, 0.06);
      root.add(tip);

      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 5.0), trimNeonMat);
      strip.position.set(px, 0.99, 0.45);
      root.add(strip);
    });

    // Bubble Hydro-Canopy + Towering Central Shark Fin!
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.82, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), canopyMat);
    dome.scale.set(0.95, 0.85, 1.55);
    dome.position.set(0, 0.96, 0.05);
    attachInkOutline(dome, 0.06);
    root.add(dome);

    const shark = new THREE.Shape();
    shark.moveTo(0, 0);
    shark.lineTo(2.4, 0);
    shark.lineTo(2.7, 1.65);
    shark.lineTo(1.1, 1.2);
    shark.lineTo(0, 0.3);
    shark.closePath();
    const sharkGeo = new THREE.ExtrudeGeometry(shark, { depth: 0.18, bevelEnabled: false });
    sharkGeo.rotateY(Math.PI / 2);
    const dorsal = new THREE.Mesh(sharkGeo, accentMat);
    dorsal.position.set(-0.09, 0.95, -0.3);
    attachInkOutline(dorsal, 0.07);
    root.add(dorsal);

    addThruster(0, 0.74, -2.4, 0.30, 1.8);
    addThruster(-1.05, 0.62, -2.3, 0.24, 1.5);
    addThruster(1.05, 0.62, -2.3, 0.24, 1.5);
    addWheels([
      { x: -1.42, y: 0.44, z: 1.8, r: 0.44, w: 0.34, front: true },
      { x:  1.42, y: 0.44, z: 1.8, r: 0.44, w: 0.34, front: true },
      { x: -1.42, y: 0.48, z: -1.45, r: 0.48, w: 0.42, front: false },
      { x:  1.42, y: 0.48, z: -1.45, r: 0.48, w: 0.42, front: false }
    ]);
  } else if (bodyType === 'chariot') {
    // #05 AMAZON CHARIOT: Golden-Winged GT Coupe with Swept Eagle Spoiler & Lance Nose!
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.74, 4.9), bodyMat);
    body.position.set(0, 0.68, 0);
    attachInkOutline(body, 0.085);
    root.add(body);

    const lanceGeo = new THREE.ConeGeometry(0.95, 2.1, 4);
    lanceGeo.rotateY(Math.PI / 4);
    lanceGeo.rotateX(Math.PI / 2);
    const lance = new THREE.Mesh(lanceGeo, accentMat);
    lance.scale.set(1.2, 0.48, 1.0);
    lance.position.set(0, 0.64, 3.35);
    attachInkOutline(lance, 0.07);
    root.add(lance);

    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.92, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52), canopyMat);
    canopy.scale.set(0.92, 0.78, 1.55);
    canopy.position.set(0, 1.0, -0.05);
    attachInkOutline(canopy, 0.06);
    root.add(canopy);

    // Sweeping Golden Spread-Eagle Side Wings!
    [-1, 1].forEach((side) => {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.16, 1.65), accentMat);
      wing.position.set(side * 1.48, 1.18, -1.55);
      wing.rotation.z = side * 0.34;
      wing.rotation.y = side * -0.25;
      attachInkOutline(wing, 0.065);
      root.add(wing);

      const plume = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.12, 0.35), trimNeonMat);
      plume.position.set(side * 1.58, 1.38, -2.15);
      plume.rotation.z = side * 0.38;
      root.add(plume);
    });

    addThruster(-0.56, 0.68, -2.65, 0.30, 1.75);
    addThruster(0.56, 0.68, -2.65, 0.30, 1.75);
    addWheels([
      { x: -1.30, y: 0.46, z: 1.58, r: 0.46, w: 0.40, front: true },
      { x:  1.30, y: 0.46, z: 1.58, r: 0.46, w: 0.40, front: true },
      { x: -1.34, y: 0.50, z: -1.48, r: 0.50, w: 0.46, front: false },
      { x:  1.34, y: 0.50, z: -1.48, r: 0.50, w: 0.46, front: false }
    ]);
  } else if (bodyType === 'lantern') {
    // #06 LANTERN CONSTRUCT: Faceted Translucent Emerald Prism + Floating Spinning Ring-Wheels!
    const prism = new THREE.Mesh(new THREE.OctahedronGeometry(1.45, 0), bodyMat);
    prism.scale.set(0.88, 0.55, 2.35);
    prism.position.set(0, 0.88, 0.15);
    attachInkOutline(prism, 0.085);
    root.add(prism);

    // Glowing Central Lantern Reactor Core
    const coreRing = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.14, 8, 20), trimNeonMat);
    coreRing.rotation.x = Math.PI / 2;
    coreRing.position.set(0, 1.35, -0.2);
    root.add(coreRing);

    // Floating Hard-Light Side Blades positioned cleanly ABOVE the hover ring-wheels!
    [-1, 1].forEach((side) => {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.34, 4.4), trimNeonMat);
      blade.position.set(side * 1.54, 1.26, -0.1);
      root.add(blade);
    });

    addThruster(0, 0.88, -2.85, 0.36, 2.1);
    addWheels([
      { x: -1.32, y: 0.52, z: 1.65, r: 0.52, front: true },
      { x:  1.32, y: 0.52, z: 1.65, r: 0.52, front: true },
      { x: -1.38, y: 0.56, z: -1.55, r: 0.56, front: false },
      { x:  1.38, y: 0.56, z: -1.55, r: 0.56, front: false }
    ], true);
  } else if (bodyType === 'solarnova') {
    // #07 SOLAR NOVA: Elongated Triple-Thruster Needle Dragster with Golden Solar-Sail Wings!
    const fuse = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.88, 5.8, 8), bodyMat);
    fuse.rotation.x = Math.PI / 2;
    fuse.scale.set(1.15, 1.0, 0.68);
    fuse.position.set(0, 0.68, 0.35);
    attachInkOutline(fuse, 0.08);
    root.add(fuse);

    const needle = new THREE.Mesh(new THREE.ConeGeometry(0.46, 1.8, 8), accentMat);
    needle.rotation.x = Math.PI / 2;
    needle.position.set(0, 0.66, 4.05);
    attachInkOutline(needle, 0.06);
    root.add(needle);

    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.76, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), canopyMat);
    canopy.scale.set(0.85, 0.72, 1.75);
    canopy.position.set(0, 0.98, -0.35);
    attachInkOutline(canopy, 0.06);
    root.add(canopy);

    // Sweeping Golden Solar-Sail Side Wings mounted cleanly ABOVE the rear dragster tires!
    [-1, 1].forEach((side) => {
      const sail = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.14, 2.2), accentMat);
      sail.position.set(side * 1.48, 1.24, -1.15);
      sail.rotation.y = side * -0.45;
      attachInkOutline(sail, 0.06);
      root.add(sail);
      const edge = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.16, 0.24), trimNeonMat);
      edge.position.set(side * 1.48, 1.26, -2.05);
      edge.rotation.y = side * -0.45;
      root.add(edge);
    });

    addThruster(0, 0.84, -2.75, 0.36, 2.25);
    addThruster(-0.85, 0.64, -2.6, 0.28, 1.9);
    addThruster(0.85, 0.64, -2.6, 0.28, 1.9);
    addWheels([
      { x: -1.10, y: 0.42, z: 2.15, r: 0.42, w: 0.32, front: true },
      { x:  1.10, y: 0.42, z: 2.15, r: 0.42, w: 0.32, front: true },
      { x: -1.38, y: 0.58, z: -1.65, r: 0.58, w: 0.58, front: false },
      { x:  1.38, y: 0.58, z: -1.65, r: 0.58, w: 0.58, front: false }
    ]);
  } else if (bodyType === 'omega') {
    // #08 OMEGA JUGGERNAUT: Massive 6-Wheeled Obsidian Apokolips War-Rig with Glowing Magma Engine!
    const rig = new THREE.Mesh(new THREE.BoxGeometry(2.65, 1.12, 5.45), bodyMat);
    rig.position.set(0, 0.92, -0.05);
    attachInkOutline(rig, 0.095);
    root.add(rig);

    // Armored Bull-Bar Plow on Front!
    const plow = new THREE.Mesh(new THREE.BoxGeometry(2.95, 0.72, 0.65), accentMat);
    plow.position.set(0, 0.62, 2.95);
    plow.rotation.x = 0.28;
    attachInkOutline(plow, 0.08);
    root.add(plow);

    // Glowing Exposed Magma Engine Core on Hood!
    const core = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.48, 1.7), trimNeonMat);
    core.position.set(0, 1.54, 1.25);
    root.add(core);

    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.68, 1.95), canopyMat);
    cab.position.set(0, 1.72, -0.65);
    attachInkOutline(cab, 0.075);
    root.add(cab);

    // Towering Twin Vertical Exhaust Stacks!
    [-1.35, 1.35].forEach((sx) => {
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 1.9, 8), darkMat);
      stack.position.set(sx, 1.75, -1.65);
      attachInkOutline(stack, 0.06);
      root.add(stack);
      const glow = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.06, 6, 12), trimNeonMat);
      glow.rotation.x = Math.PI / 2;
      glow.position.set(sx, 2.68, -1.65);
      root.add(glow);
    });

    addThruster(-0.78, 0.85, -2.95, 0.36, 2.0);
    addThruster(0.78, 0.85, -2.95, 0.36, 2.0);
    // 6 MASSIVE HEAVY TIRES positioned cleanly outside armored hull!
    addWheels([
      { x: -1.60, y: 0.56, z:  1.75, r: 0.56, w: 0.54, front: true },
      { x:  1.60, y: 0.56, z:  1.75, r: 0.56, w: 0.54, front: true },
      { x: -1.64, y: 0.58, z: -0.25, r: 0.58, w: 0.56, front: false },
      { x:  1.64, y: 0.58, z: -0.25, r: 0.58, w: 0.56, front: false },
      { x: -1.64, y: 0.60, z: -1.85, r: 0.60, w: 0.58, front: false },
      { x:  1.64, y: 0.60, z: -1.85, r: 0.60, w: 0.58, front: false }
    ]);
  } else if (bodyType === 'watchtower') {
    // #09 WATCHTOWER PHANTOM: Split-Wing Cyber-Stealth Orbital Starfighter!
    const fuselage = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.64, 5.5), bodyMat);
    fuselage.position.set(0, 0.72, 0.15);
    attachInkOutline(fuselage, 0.08);
    root.add(fuselage);

    // Twin Forward-Swept Stealth Delta Blades raised cleanly ABOVE the hover rings!
    [-1, 1].forEach((side) => {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.22, 3.8), bodyMat);
      blade.position.set(side * 1.42, 1.14, 0.15);
      blade.rotation.y = side * 0.26;
      attachInkOutline(blade, 0.07);
      root.add(blade);

      const plasmaEdge = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.24, 3.9), trimNeonMat);
      plasmaEdge.position.set(side * 2.02, 1.16, 0.15);
      plasmaEdge.rotation.y = side * 0.26;
      root.add(plasmaEdge);

      const tailV = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.35, 1.8), accentMat);
      tailV.position.set(side * 1.15, 1.42, -1.75);
      tailV.rotation.z = side * -0.42;
      attachInkOutline(tailV, 0.06);
      root.add(tailV);
    });

    const cockpit = new THREE.Mesh(new THREE.SphereGeometry(0.84, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), canopyMat);
    cockpit.scale.set(0.88, 0.70, 1.85);
    cockpit.position.set(0, 1.0, 0.3);
    attachInkOutline(cockpit, 0.06);
    root.add(cockpit);

    addThruster(0, 0.76, -2.75, 0.34, 2.2);
    addThruster(-0.92, 0.72, -2.55, 0.24, 1.8);
    addThruster(0.92, 0.72, -2.55, 0.24, 1.8);
    addWheels([
      { x: -1.25, y: 0.46, z: 1.85, r: 0.46, front: true },
      { x:  1.25, y: 0.46, z: 1.85, r: 0.46, front: true },
      { x: -1.35, y: 0.52, z: -1.55, r: 0.52, front: false },
      { x:  1.35, y: 0.52, z: -1.55, r: 0.52, front: false }
    ], true);
  } else if (bodyType === 'sparkrunner') {
    // SPARK RUNNER (League 1 Super): compact hot-rod wedge with a glowing nitro tank on its back
    // and a lightning-bolt spoiler; the tank is what its Q "refill nitro" visibly draws from
    const tub = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.62, 4.5), bodyMat);
    tub.position.set(0, 0.62, 0.1);
    attachInkOutline(tub, 0.08);
    root.add(tub);

    const wedge = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.4, 1.6), accentMat);
    wedge.position.set(0, 0.62, 2.6);
    wedge.rotation.x = 0.22;
    attachInkOutline(wedge, 0.07);
    root.add(wedge);

    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.78, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), canopyMat);
    canopy.scale.set(0.95, 0.7, 1.35);
    canopy.position.set(0, 0.92, 0.45);
    attachInkOutline(canopy, 0.06);
    root.add(canopy);

    // Big glowing nitro tank strapped across the back
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.9, 14), trimNeonMat);
    tank.rotation.z = Math.PI / 2;
    tank.position.set(0, 1.18, -1.2);
    root.add(tank);
    [-0.7, 0, 0.7].forEach((bx) => {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.07, 6, 14), darkMat);
      band.rotation.y = Math.PI / 2;
      band.position.set(bx, 1.18, -1.2);
      root.add(band);
    });

    // Lightning-bolt spoiler
    const bolt = new THREE.Shape();
    bolt.moveTo(0, 0);
    bolt.lineTo(0.55, 0.0);
    bolt.lineTo(0.25, 0.45);
    bolt.lineTo(0.7, 0.45);
    bolt.lineTo(-0.1, 1.25);
    bolt.lineTo(0.12, 0.62);
    bolt.lineTo(-0.3, 0.62);
    bolt.closePath();
    const boltGeo = new THREE.ExtrudeGeometry(bolt, { depth: 0.12, bevelEnabled: false });
    [-0.82, 0.82].forEach((sx) => {
      const b = new THREE.Mesh(boltGeo, accentMat);
      b.rotation.y = Math.PI / 2;
      b.position.set(sx, 0.9, -1.95);
      attachInkOutline(b, 0.05);
      root.add(b);
    });
    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.14, 0.7), accentMat);
    spoiler.position.set(0, 2.05, -2.15);
    attachInkOutline(spoiler, 0.05);
    root.add(spoiler);

    [-1, 1].forEach((side) => {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 4.1), trimNeonMat);
      stripe.position.set(side * 1.0, 0.86, 0.15);
      root.add(stripe);
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.12), headlightMat);
      hl.position.set(side * 0.62, 0.66, 3.32);
      root.add(hl);
    });

    addThruster(-0.45, 0.6, -2.42, 0.26, 1.7);
    addThruster(0.45, 0.6, -2.42, 0.26, 1.7);
    addWheels([
      { x: -1.2, y: 0.42, z: 1.6, r: 0.42, w: 0.36, front: true },
      { x:  1.2, y: 0.42, z: 1.6, r: 0.42, w: 0.36, front: true },
      { x: -1.28, y: 0.52, z: -1.4, r: 0.52, w: 0.5, front: false },
      { x:  1.28, y: 0.52, z: -1.4, r: 0.52, w: 0.5, front: false }
    ]);
  } else if (bodyType === 'ironclad') {
    // IRONCLAD HAULER (League 2 Bruiser): tall armoured off-roader with a roll cage, a front ram
    // and oversized chunky tyres
    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.95, 4.8), bodyMat);
    hull.position.set(0, 1.12, 0);
    attachInkOutline(hull, 0.09);
    root.add(hull);

    const ram = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.5, 0.5), accentMat);
    ram.position.set(0, 0.82, 2.65);
    attachInkOutline(ram, 0.07);
    root.add(ram);
    [-0.85, 0, 0.85].forEach((rx) => {
      const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.5, 4), chromeMat);
      tooth.rotation.x = Math.PI / 2;
      tooth.position.set(rx, 0.82, 3.05);
      root.add(tooth);
    });

    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.7, 2.0), canopyMat);
    cab.position.set(0, 1.92, -0.15);
    attachInkOutline(cab, 0.07);
    root.add(cab);

    // Roll cage bars over the cab
    const barGeo = new THREE.CylinderGeometry(0.07, 0.07, 1, 6);
    [[-1.0, -1.15], [1.0, -1.15], [-1.0, 0.85], [1.0, 0.85]].forEach(([bx, bz]) => {
      const post = new THREE.Mesh(barGeo, darkMat);
      post.scale.y = 1.05;
      post.position.set(bx, 2.05, bz);
      root.add(post);
    });
    [-1.15, 0.85].forEach((bz) => {
      const cross = new THREE.Mesh(barGeo, darkMat);
      cross.rotation.z = Math.PI / 2;
      cross.scale.y = 2.0;
      cross.position.set(0, 2.56, bz);
      root.add(cross);
    });
    const lightBar = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.16, 0.2), headlightMat);
    lightBar.position.set(0, 2.62, 0.85);
    root.add(lightBar);

    [-1, 1].forEach((side) => {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.5, 3.6), accentMat);
      plate.position.set(side * 1.3, 1.15, -0.1);
      attachInkOutline(plate, 0.05);
      root.add(plate);
      const neon = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 3.4), trimNeonMat);
      neon.position.set(side * 1.4, 1.45, -0.1);
      root.add(neon);
    });

    addThruster(-0.7, 1.0, -2.55, 0.32, 1.7);
    addThruster(0.7, 1.0, -2.55, 0.32, 1.7);
    addWheels([
      { x: -1.55, y: 0.66, z: 1.6, r: 0.66, w: 0.6, front: true },
      { x:  1.55, y: 0.66, z: 1.6, r: 0.66, w: 0.6, front: true },
      { x: -1.6, y: 0.7, z: -1.45, r: 0.7, w: 0.66, front: false },
      { x:  1.6, y: 0.7, z: -1.45, r: 0.7, w: 0.66, front: false }
    ]);
  } else if (bodyType === 'manta') {
    // RIPTIDE MANTA (League 3 Drifter): flat manta-ray hover wing with curled wingtips, twin tail
    // fins and glowing gill stripes; floats on hover rings
    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, 3.1);
    wingShape.quadraticCurveTo(1.2, 2.4, 2.6, 0.4);
    wingShape.quadraticCurveTo(2.9, -0.2, 2.3, -0.5);
    wingShape.quadraticCurveTo(1.2, -0.9, 0.7, -2.4);
    wingShape.lineTo(-0.7, -2.4);
    wingShape.quadraticCurveTo(-1.2, -0.9, -2.3, -0.5);
    wingShape.quadraticCurveTo(-2.9, -0.2, -2.6, 0.4);
    wingShape.quadraticCurveTo(-1.2, 2.4, 0, 3.1);
    const wingGeo = new THREE.ExtrudeGeometry(wingShape, { depth: 0.28, bevelEnabled: true, bevelSize: 0.1, bevelThickness: 0.08, bevelSegments: 2 });
    wingGeo.rotateX(-Math.PI / 2);
    const wing = new THREE.Mesh(wingGeo, bodyMat);
    wing.position.set(0, 0.78, 0);
    attachInkOutline(wing, 0.07);
    root.add(wing);

    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.75, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), canopyMat);
    dome.scale.set(0.95, 0.7, 1.6);
    dome.position.set(0, 1.1, 0.5);
    attachInkOutline(dome, 0.06);
    root.add(dome);

    [-1, 1].forEach((side) => {
      for (let g = 0; g < 3; g++) {
        const gill = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.06, 0.12), trimNeonMat);
        gill.position.set(side * (1.05 + g * 0.12), 1.12, 0.6 - g * 0.42);
        gill.rotation.y = side * 0.5;
        root.add(gill);
      }
      const tipCurl = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.09, 6, 12, Math.PI), accentMat);
      tipCurl.position.set(side * 2.55, 1.05, 0.15);
      tipCurl.rotation.y = Math.PI / 2;
      root.add(tipCurl);
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.85, 1.0), accentMat);
      fin.position.set(side * 0.55, 1.4, -1.9);
      fin.rotation.z = side * -0.3;
      attachInkOutline(fin, 0.05);
      root.add(fin);
    });

    addThruster(0, 0.82, -2.55, 0.3, 2.0);
    addWheels([
      { x: -1.3, y: 0.44, z: 1.5, r: 0.44, front: true },
      { x:  1.3, y: 0.44, z: 1.5, r: 0.44, front: true },
      { x: -1.15, y: 0.48, z: -1.5, r: 0.48, front: false },
      { x:  1.15, y: 0.48, z: -1.5, r: 0.48, front: false }
    ], true);
  } else if (bodyType === 'colossus') {
    // COLOSSUS CRAWLER (League 4 Bruiser): cosmic siege crawler on twin armoured tread pods with a
    // turret-style command dome and a glowing reactor ring
    const deck = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.85, 5.0), bodyMat);
    deck.position.set(0, 1.05, 0);
    attachInkOutline(deck, 0.09);
    root.add(deck);

    [-1, 1].forEach((side) => {
      const tread = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.95, 5.3), darkMat);
      tread.position.set(side * 1.45, 0.62, 0);
      attachInkOutline(tread, 0.08);
      root.add(tread);
      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.2, 5.4), accentMat);
      guard.position.set(side * 1.45, 1.18, 0);
      attachInkOutline(guard, 0.05);
      root.add(guard);
      const neon = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 5.0), trimNeonMat);
      neon.position.set(side * 1.9, 0.8, 0);
      root.add(neon);
    });

    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.95, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), canopyMat);
    dome.scale.set(1, 0.75, 1.2);
    dome.position.set(0, 1.48, -0.2);
    attachInkOutline(dome, 0.07);
    root.add(dome);

    const reactor = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.14, 8, 20), trimNeonMat);
    reactor.rotation.x = Math.PI / 2;
    reactor.position.set(0, 1.55, -1.85);
    root.add(reactor);
    const reactorCore = new THREE.Mesh(new THREE.IcosahedronGeometry(0.34, 0), trimNeonMat);
    reactorCore.position.set(0, 1.62, -1.85);
    root.add(reactorCore);
    spinCore = reactorCore;

    const prow = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.55, 0.9), accentMat);
    prow.position.set(0, 0.95, 2.75);
    prow.rotation.x = -0.35;
    attachInkOutline(prow, 0.07);
    root.add(prow);
    [-0.6, 0.6].forEach((hx) => {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.14, 0.12), headlightMat);
      hl.position.set(hx, 1.08, 3.2);
      root.add(hl);
    });

    addThruster(-0.55, 1.0, -2.7, 0.34, 1.9);
    addThruster(0.55, 1.0, -2.7, 0.34, 1.9);
    // Road wheels inside the tread pods (they spin with speed)
    addWheels([
      { x: -1.45, y: 0.5, z: 1.9, r: 0.5, w: 0.86, front: true },
      { x:  1.45, y: 0.5, z: 1.9, r: 0.5, w: 0.86, front: true },
      { x: -1.45, y: 0.5, z: 0, r: 0.5, w: 0.86, front: false },
      { x:  1.45, y: 0.5, z: 0, r: 0.5, w: 0.86, front: false },
      { x: -1.45, y: 0.5, z: -1.9, r: 0.5, w: 0.86, front: false },
      { x:  1.45, y: 0.5, z: -1.9, r: 0.5, w: 0.86, front: false }
    ]);
  } else {
    // #01 KRYPTON COMET: Iconic 1950s Retro-Futuristic Finned Rocket Coupe!
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.76, 4.9), bodyMat);
    chassis.position.set(0, 0.68, 0);
    attachInkOutline(chassis, 0.085);
    root.add(chassis);

    const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 1.05, 1.45, 8), bodyMat);
    nose.rotation.x = Math.PI / 2;
    nose.scale.set(1.02, 1.0, 0.42);
    nose.position.set(0, 0.62, 3.05);
    attachInkOutline(nose, 0.075);
    root.add(nose);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.08, 3.2), accentMat);
    stripe.position.set(0, 1.08, 1.15);
    attachInkOutline(stripe, 0.04);
    root.add(stripe);

    const bumper = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.28, 0.34), chromeMat);
    bumper.position.set(0, 0.42, 2.55);
    attachInkOutline(bumper, 0.06);
    root.add(bumper);

    [-0.78, 0.78].forEach((hx) => {
      const hl = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), headlightMat);
      hl.position.set(hx, 0.76, 2.52);
      attachInkOutline(hl, 0.05);
      root.add(hl);
    });

    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.95, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52), canopyMat);
    canopy.scale.set(0.92, 0.72, 1.45);
    canopy.position.set(0, 0.98, -0.15);
    attachInkOutline(canopy, 0.06);
    root.add(canopy);

    const finShape = new THREE.Shape();
    finShape.moveTo(0, 0);
    finShape.lineTo(2.35, 0);
    finShape.lineTo(2.75, 1.32);
    finShape.lineTo(1.75, 1.15);
    finShape.lineTo(0.25, 0.38);
    finShape.closePath();
    const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.16, bevelEnabled: false });
    finGeo.rotateY(Math.PI / 2);

    [-1, 1].forEach((side) => {
      const fin = new THREE.Mesh(finGeo, accentMat);
      fin.position.set(side * 1.02 - 0.08, 0.72, -0.35);
      fin.rotation.z = side * -0.18;
      attachInkOutline(fin, 0.065);
      root.add(fin);

      const sideNeon = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.13, 4.4), trimNeonMat);
      sideNeon.position.set(side * 1.12, 1.02, 0.05);
      root.add(sideNeon);
    });

    addThruster(-0.52, 0.68, -2.62, 0.28, 1.6);
    addThruster(0.52, 0.68, -2.62, 0.28, 1.6);
    addWheels([
      { x: -1.30, y: 0.46, z: 1.55, r: 0.46, w: 0.38, front: true },
      { x:  1.30, y: 0.46, z: 1.55, r: 0.46, w: 0.38, front: true },
      { x: -1.34, y: 0.48, z: -1.45, r: 0.48, w: 0.42, front: false },
      { x:  1.34, y: 0.48, z: -1.45, r: 0.48, w: 0.42, front: false }
    ]);
  }

  // Compute exact physical collision extents from solid chassis + wings + wheels (excluding translucent exhaust flames!)
  root.updateMatrixWorld(true);
  const flameSet = new Set(flameCones);
  const bodyBox = new THREE.Box3();
  root.traverse((obj) => {
    if (!obj.isMesh) return;
    let p = obj;
    while (p && p !== root) {
      if (flameSet.has(p)) return;
      p = p.parent;
    }
    bodyBox.expandByObject(obj);
  });
  const bodyBounds = {
    halfW: Math.max(1.45, Math.max(Math.abs(bodyBox.min.x), Math.abs(bodyBox.max.x))),
    frontLen: Math.max(3.2, bodyBox.max.z),
    rearLen: Math.max(2.6, Math.abs(bodyBox.min.z)),
    height: Math.max(1.8, bodyBox.max.y)
  };

  // Mario Kart Rear-Tire Mini-Turbo Spark Cones (Cyan -> Yellow -> Ultra Crimson!)
  const driftSparks = [];
  const sparkMat = new THREE.MeshBasicMaterial({ color: PALETTE.cyan, transparent: true, opacity: 0.92 });
  [-1.3, 1.3].forEach((sx) => {
    const sparkGroup = new THREE.Group();
    sparkGroup.position.set(sx, 0.34, -1.72);
    const s1 = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), sparkMat);
    s1.scale.set(0.7, 0.7, 1.9);
    const s2 = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), sparkMat);
    s2.position.set(0, 0.22, -0.35);
    sparkGroup.add(s1, s2);
    sparkGroup.visible = false;
    root.add(sparkGroup);
    driftSparks.push(sparkGroup);
  });

  // Superhero Powerup 3D Status Visuals
  const shieldMesh = new THREE.Mesh(
    new THREE.IcosahedronGeometry(3.15, 1),
    new THREE.MeshBasicMaterial({ color: PALETTE.yellow, transparent: true, opacity: 0.28, wireframe: true })
  );
  shieldMesh.position.set(0, 1.55, 0.15);
  shieldMesh.visible = false;
  root.add(shieldMesh);

  const iceBlockMesh = new THREE.Mesh(
    new THREE.BoxGeometry(Math.max(3.6, bodyBounds.halfW * 2.08), 2.7, Math.max(6.8, bodyBounds.frontLen + bodyBounds.rearLen + 0.3)),
    toonMat(PALETTE.cyan, { transparent: true, opacity: 0.68, emissive: 0x00aacc, emissiveIntensity: 0.55 })
  );
  iceBlockMesh.position.set(0, 1.48, (bodyBounds.frontLen - bodyBounds.rearLen) * 0.5);
  attachInkOutline(iceBlockMesh, 0.12);
  iceBlockMesh.visible = false;
  root.add(iceBlockMesh);

  const dizzyRing = new THREE.Group();
  dizzyRing.position.set(0, 3.1, 0);
  const starGeo = new THREE.OctahedronGeometry(0.45, 0);
  const starMat = new THREE.MeshBasicMaterial({ color: PALETTE.yellow });
  for (let s = 0; s < 4; s++) {
    const ang = (s / 4) * Math.PI * 2;
    const st = new THREE.Mesh(starGeo, starMat);
    st.position.set(Math.cos(ang) * 1.75, 0, Math.sin(ang) * 1.75);
    attachInkOutline(st, 0.08);
    dizzyRing.add(st);
  }
  dizzyRing.visible = false;
  root.add(dizzyRing);

  // Deployable Hard-Light Glider Wings (pops out during Lantern Prism Glide [Q] & Zero-G glides!)
  const gliderWings = new THREE.Group();
  const wingMat = new THREE.MeshBasicMaterial({
    color: scheme.livery?.neon || PALETTE.emerald,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide
  });
  const wingEdgeMat = new THREE.MeshBasicMaterial({ color: PALETTE.yellow });
  [-1, 1].forEach((side) => {
    const wMesh = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.14, 2.0), wingMat);
    wMesh.position.set(side * 2.55, 1.35, -0.35);
    wMesh.rotation.z = side * 0.12;
    wMesh.rotation.y = side * -0.22;
    const wEdge = new THREE.Mesh(new THREE.BoxGeometry(3.45, 0.18, 0.22), wingEdgeMat);
    wEdge.position.set(0, 0, 0.95);
    wMesh.add(wEdge);
    gliderWings.add(wMesh);
  });
  gliderWings.visible = false;
  root.add(gliderWings);

  return {
    root,
    flameCones,
    wheels,
    frontWheelPivots,
    driftSparks,
    sparkMat,
    shieldMesh,
    iceBlockMesh,
    dizzyRing,
    gliderWings,
    bodyMat,
    accentMat,
    trimNeonMat,
    taillightMat,
    rimMat,
    flameOuterMat,
    spinCore,
    bodyBounds
  };
}

// 3D Superhero Comic Rescue Beacon + Tractor Beam (swoops in when you fall off a cliff!)
export function createRescueDroneMesh() {
  const group = new THREE.Group();
  const saucer = new THREE.Mesh(
    new THREE.CylinderGeometry(1.4, 2.2, 0.9, 10),
    toonMat(PALETTE.crimson)
  );
  attachInkOutline(saucer, 0.12);
  group.add(saucer);

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(1.15, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.5),
    toonMat(PALETTE.yellow)
  );
  dome.position.y = 0.45;
  attachInkOutline(dome, 0.09);
  group.add(dome);

  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(2.55, 0.18, 6, 20),
    new THREE.MeshBasicMaterial({ color: PALETTE.cyan })
  );
  halo.rotation.x = Math.PI / 2;
  group.add(halo);

  // Glowing Tractor Rescue Beam Cone pointing down at the rescued car!
  const beamGeo = new THREE.ConeGeometry(2.9, 9.0, 12, 1, true);
  beamGeo.translate(0, -4.7, 0);
  const beam = new THREE.Mesh(
    beamGeo,
    new THREE.MeshBasicMaterial({
      color: PALETTE.cyan,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false
    })
  );
  group.add(beam);

  group.visible = false;
  scene.add(group);
  return { group, halo };
}

export function computeCarCollisionDims(bodyBounds, scale = 1.0) {
  const bb = bodyBounds || { halfW: 1.55, frontLen: 3.65, rearLen: 2.95, height: 1.9 };
  const s = scale || 1.0;
  const halfW = bb.halfW * s;
  const frontLen = bb.frontLen * s;
  const rearLen = bb.rearLen * s;
  const halfLen = (frontLen + rearLen) * 0.5;
  return {
    halfW,
    frontLen,
    rearLen,
    halfLen,
    halfL: halfLen,
    centerZ: (frontLen - rearLen) * 0.5,
    height: bb.height * s,
  };
}

export function applyCarLivery(racer, scheme, isPlayerLabel = false) {
  racer.name = isPlayerLabel ? `${scheme.name} (YOU)` : scheme.name;
  racer.isSuperCar = Boolean(scheme.isSuperCar);
  racer.abilityType = scheme.abilityType || null;
  racer.abilityIcon = scheme.abilityIcon || '✦';
  racer.abilityName = scheme.abilityName || 'SPECIAL';
  racer.abilityDuration = scheme.abilityDuration || 3.6;
  racer.livery = { ...scheme.livery };
  racer.mapColor = scheme.mapColor;
  racer.stats = { ...scheme.stats };
  racer.driveClass = scheme.driveClass || 'allround';

  // Skip expensive GPU dispose + 40-mesh rebuild when switching to the same chassis!
  if (racer.visual && racer.visual.root && racer.schemeId === scheme.id) {
    racer.collisionDims = computeCarCollisionDims(racer.visual.bodyBounds, scheme.stats?.scale || 1.0);
    return;
  }

  racer.schemeId = scheme.id;
  const pos = racer.visual?.root ? racer.visual.root.position.clone() : new THREE.Vector3();
  const quat = racer.visual?.root ? racer.visual.root.quaternion.clone() : new THREE.Quaternion();
  if (racer.visual && racer.visual.root) {
    scene.remove(racer.visual.root);
    disposeObject3D(racer.visual.root);
  }
  racer.visual = createVehicleMesh(scheme);
  racer.visual.root.scale.setScalar(scheme.stats?.scale || 1.0);
  racer.visual.root.position.copy(pos);
  racer.visual.root.quaternion.copy(quat);
  racer.collisionDims = computeCarCollisionDims(racer.visual.bodyBounds, scheme.stats?.scale || 1.0);
  scene.add(racer.visual.root);
}
