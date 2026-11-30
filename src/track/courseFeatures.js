import * as THREE from 'three';
import { PALETTE } from '../config/constants.js';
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
  getFlowingWaterTexture,
} from '../rendering/textures.js';
import {
  worldUp,
  getRoadDeckInfo,
  sampleTrack,
  makeTrackQuaternion,
} from './trackEngine.js';

export function buildCourseFeatures(course) {
  state.courseFeatures.currents.length = 0;
  if (!state.courseFeatures.jumpRamps) state.courseFeatures.jumpRamps = [];
  state.courseFeatures.jumpRamps.length = 0;
  state.courseFeatures.geysers.length = 0;
  state.courseFeatures.lightningGates.length = 0;
  state.courseFeatures.blackHoles.length = 0;
  state.courseFeatures.driftZones.length = 0;
  state.courseFeatures.orbitalStrikes.length = 0;
  state.courseFeatures.battleSweeps.length = 0;
  state.courseFeatures.battleFighters.length = 0;
  state.courseFeatures.battleLasers.length = 0;
  state.courseFeatures.solarBeams.length = 0;
  state.courseFeatures.kryptoniteFissures.length = 0;
  state.courseFeatures.grappleAnchors.length = 0;
  state.courseFeatures.grappleBeamMesh = null;
  state.courseFeatures.grappleBeamMeshP2 = null;
  state.courseFeatures.riptideZones.length = 0;
  state.courseFeatures.windZones.length = 0;
  state.courseFeatures.updrafts.length = 0;
  state.courseFeatures.voidPits.length = 0;
  state.courseFeatures.rollingAsteroids.length = 0;
  state.courseFeatures.glideLaunchPads.length = 0;
  state.courseFeatures.waterTextures.length = 0;
  const halfW = course.width * 0.5;

  // 1. ATLANTIS TRANSPARENT GLASS HYDRO-TUBE TUNNELS (Merged Glass Canopy + Instanced Ribs!)
  if (course.hydroTunnels) {
    const glassMat = new THREE.MeshBasicMaterial({
      color: 0x64f5ff,
      transparent: true,
      opacity: 0.18,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const ribMat = toonMat(0x00b4d8, { emissive: 0x006080, emissiveIntensity: 0.4 });
    const glowMat = new THREE.MeshBasicMaterial({ color: PALETTE.cyan });
    const ribGeo = new THREE.TorusGeometry(halfW + 1.4, 0.7, 6, 22, Math.PI);
    const trimGeo = new THREE.TorusGeometry(halfW + 0.65, 0.25, 5, 22, Math.PI);
    const totalRibs = course.hydroTunnels.length * 23;
    const ribInst = new THREE.InstancedMesh(ribGeo, ribMat, totalRibs);
    const trimInst = new THREE.InstancedMesh(trimGeo, glowMat, totalRibs);
    const dummy = new THREE.Object3D();
    let ribIdx = 0;

    const glassR = halfW + 1.1;
    const arcSegs = 14;
    course.hydroTunnels.forEach((tun) => {
      const steps = 44;
      const gPos = [];
      const gIdx = [];
      for (let k = 0; k <= steps; k++) {
        const u = THREE.MathUtils.lerp(tun.start, tun.end, k / steps);
        const f = sampleTrack(u);
        if (k % 2 === 0 && ribIdx < totalRibs) {
          dummy.position.copy(f.pos).addScaledVector(f.up, 0.5);
          dummy.quaternion.copy(makeTrackQuaternion(f));
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          ribInst.setMatrixAt(ribIdx, dummy.matrix);
          trimInst.setMatrixAt(ribIdx, dummy.matrix);
          ribIdx++;
        }
        for (let a = 0; a <= arcSegs; a++) {
          const ang = (a / arcSegs) * Math.PI;
          const rx = Math.cos(ang) * glassR;
          const ry = Math.sin(ang) * glassR + 0.5;
          const vx = f.pos.x + f.right.x * rx + f.up.x * ry;
          const vy = f.pos.y + f.right.y * rx + f.up.y * ry;
          const vz = f.pos.z + f.right.z * rx + f.up.z * ry;
          gPos.push(vx, vy, vz);
        }
        if (k < steps) {
          const row0 = k * (arcSegs + 1);
          const row1 = (k + 1) * (arcSegs + 1);
          for (let a = 0; a < arcSegs; a++) {
            gIdx.push(row0 + a, row1 + a, row0 + a + 1);
            gIdx.push(row0 + a + 1, row1 + a, row1 + a + 1);
          }
        }
      }
      const canopyGeo = new THREE.BufferGeometry();
      canopyGeo.setAttribute('position', new THREE.Float32BufferAttribute(gPos, 3));
      canopyGeo.setIndex(gIdx);
      canopyGeo.computeVertexNormals();
      worldGroup.add(new THREE.Mesh(canopyGeo, glassMat));
    });
    ribInst.count = ribIdx;
    trimInst.count = ribIdx;
    ribInst.instanceMatrix.needsUpdate = true;
    trimInst.instanceMatrix.needsUpdate = true;
    worldGroup.add(ribInst);
    worldGroup.add(trimInst);
  }

  // 2. ATLANTIS SLIPSTREAM WATER CURRENT RINGS
  if (course.waterCurrents) {
    course.waterCurrents.forEach((wc, idx) => {
      const f = sampleTrack(wc.u);
      const g = new THREE.Group();
      g.position.copy(f.pos).addScaledVector(f.right, wc.lat).addScaledVector(f.up, 3.8);
      g.quaternion.copy(makeTrackQuaternion(f));

      const outer = new THREE.Mesh(
        new THREE.TorusGeometry(4.4, 0.42, 8, 24),
        new THREE.MeshBasicMaterial({ color: PALETTE.cyan })
      );
      const inner = new THREE.Mesh(
        new THREE.TorusGeometry(3.4, 0.22, 6, 20),
        new THREE.MeshBasicMaterial({ color: 0x64ffda })
      );
      g.add(outer, inner);
      worldGroup.add(g);
      state.animatedPortals.push(inner);
      state.courseFeatures.currents.push({ u: wc.u, lat: wc.lat, group: g, idx });
    });
  }

  // 3. THEMYSCIRA SEAMLESS TWISTING UPPER SHORTER TRACKS (Flush Entry & Exit Aligned Directly With Main Road!)
  state.courseFeatures.jumpDecks.length = 0;
  if (course.jumpDecks) {
    const marbleTopMat = toonMat(0xfff4d6, { map: getThemeTextures(course.theme || 'themyscira').road });
    const goldUnderMat = toonMat(PALETTE.yellow, { emissive: 0x885c00, emissiveIntensity: 0.32 });
    const goldRailMat = toonMat(0xc89200, { emissive: 0x664400, emissiveIntensity: 0.25 });
    const cyanEdgeMat = new THREE.MeshBasicMaterial({ color: PALETTE.cyan });
    const goldGateMat = new THREE.MeshBasicMaterial({ color: PALETTE.yellow });

    course.jumpDecks.forEach((jd, dIdx) => {
      const fA = sampleTrack(jd.entryU);
      const fB = sampleTrack(jd.exitU);
      const elev = jd.elev || 11.5;
      const jdW = jd.width || 15.5;
      const jdHalfW = jdW * 0.5;
      const twistAmp = jd.twistAmp || 18;
      const twistSign = jd.twistSign || 1;

      // Build a smooth flush-entry -> elevated twisting S-curve -> flush-exit spline!
      const chordDir = new THREE.Vector3().subVectors(fB.pos, fA.pos);
      const chordLen = Math.max(10, chordDir.length());
      const chordFwd = chordDir.clone().normalize();
      const chordRight = new THREE.Vector3().crossVectors(chordFwd, worldUp).normalize();
      const ctrlPts = [];
      const N_CTRL = 12;
      for (let k = 0; k <= N_CTRL; k++) {
        const t = k / N_CTRL;
        let p;
        if (k === 0) {
          p = fA.pos.clone();
        } else if (k === 1) {
          // Tangent-aligned smooth upward ramp directly out of main track!
          p = fA.pos.clone().addScaledVector(fA.tan, chordLen * 0.085).addScaledVector(worldUp, elev * 0.34);
        } else if (k === N_CTRL) {
          p = fB.pos.clone();
        } else if (k === N_CTRL - 1) {
          // Tangent-aligned smooth downward merge flush onto main track!
          p = fB.pos.clone().addScaledVector(fB.tan, -chordLen * 0.085).addScaledVector(worldUp, elev * 0.34);
        } else {
          const elevBlend = Math.pow(Math.sin(t * Math.PI), 0.72);
          const twistEnv = Math.pow(Math.sin(t * Math.PI), 1.35);
          const twistOffset = Math.sin(t * Math.PI * 2) * twistAmp * twistSign * twistEnv;
          p = new THREE.Vector3().lerpVectors(fA.pos, fB.pos, t)
            .addScaledVector(worldUp, elev * elevBlend + 1.2 * twistEnv)
            .addScaledVector(chordRight, twistOffset);
        }
        ctrlPts.push(p);
      }

      const jdCurve = new THREE.CatmullRomCurve3(ctrlPts, false, 'centripetal', 0.5);
      const jdLen = jdCurve.getLength();
      const JD_SAMPLES = 64;
      const jdDepth = 1.6;

      const frames = [];
      const jdPos = [], jdNorm = [], jdUV = [], jdIdx = [];
      const jduPos = [], jduNorm = [], jduIdx = [];
      const rawP = [], rawT = [];
      for (let i = 0; i <= JD_SAMPLES; i++) {
        const t = i / JD_SAMPLES;
        rawP.push(jdCurve.getPointAt(t));
        rawT.push(jdCurve.getTangentAt(t).normalize());
      }
      const segL = jdLen / JD_SAMPLES;
      for (let i = 0; i <= JD_SAMPLES; i++) {
        const pos = rawP[i];
        const tan = rawT[i];
        const right = new THREE.Vector3().crossVectors(tan, worldUp).normalize();
        const up = new THREE.Vector3().crossVectors(right, tan).normalize();
        const tPrev = rawT[Math.max(0, i - 1)];
        const tNext = rawT[Math.min(JD_SAMPLES, i + 1)];
        const curv = new THREE.Vector3().subVectors(tNext, tPrev).dot(right) / (2 * segL);
        frames.push({ pos, tan, right, up, curvature: curv });

        const lt = pos.clone().addScaledVector(right, -jdHalfW);
        const rt = pos.clone().addScaledVector(right, jdHalfW);
        const lb = lt.clone().addScaledVector(up, -jdDepth);
        const rb = rt.clone().addScaledVector(up, -jdDepth);

        jdPos.push(lt.x, lt.y, lt.z, rt.x, rt.y, rt.z);
        jdNorm.push(up.x, up.y, up.z, up.x, up.y, up.z);
        jdUV.push(0, (i / JD_SAMPLES) * 0.35, 1, (i / JD_SAMPLES) * 0.35);

        jduPos.push(lt.x, lt.y, lt.z, lb.x, lb.y, lb.z, rb.x, rb.y, rb.z, rt.x, rt.y, rt.z);
        jduNorm.push(-right.x, -right.y, -right.z, -up.x, -up.y, -up.z, -up.x, -up.y, -up.z, right.x, right.y, right.z);

        if (i < JD_SAMPLES) {
          const r0 = i * 2, r1 = (i + 1) * 2;
          jdIdx.push(r0, r0 + 1, r1, r0 + 1, r1 + 1, r1);
          const u0 = i * 4, u1 = (i + 1) * 4;
          jduIdx.push(
            u0, u1, u0 + 1, u0 + 1, u1, u1 + 1,
            u0 + 1, u1 + 1, u0 + 2, u0 + 2, u1 + 1, u1 + 2,
            u0 + 2, u1 + 2, u0 + 3, u0 + 3, u1 + 2, u1 + 3
          );
        }
      }

      const topGeo = new THREE.BufferGeometry();
      topGeo.setAttribute('position', new THREE.Float32BufferAttribute(jdPos, 3));
      topGeo.setAttribute('normal', new THREE.Float32BufferAttribute(jdNorm, 3));
      topGeo.setAttribute('uv', new THREE.Float32BufferAttribute(jdUV, 2));
      topGeo.setIndex(jdIdx);
      worldGroup.add(new THREE.Mesh(topGeo, marbleTopMat));

      const underGeo = new THREE.BufferGeometry();
      underGeo.setAttribute('position', new THREE.Float32BufferAttribute(jduPos, 3));
      underGeo.setAttribute('normal', new THREE.Float32BufferAttribute(jduNorm, 3));
      underGeo.setIndex(jduIdx);
      underGeo.computeVertexNormals();
      worldGroup.add(new THREE.Mesh(underGeo, goldUnderMat));
      worldGroup.add(new THREE.Mesh(createNormalInflatedGeometry(underGeo, 0.22), INK_OUTLINE_MAT));

      // Protective golden guardrails & neon strips along the elevated twisting sky-road (skip flush tips)
      const railFrames = frames.slice(3, frames.length - 3);
      [-jdHalfW + 0.35, jdHalfW - 0.35].forEach((eLat) => {
        const pts = railFrames.map((fr) => fr.pos.clone().addScaledVector(fr.right, eLat).addScaledVector(fr.up, 0.72));
        const curve = new THREE.CatmullRomCurve3(pts);
        worldGroup.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.38, 6, false), goldRailMat));
        const glowPts = railFrames.map((fr) => fr.pos.clone().addScaledVector(fr.right, eLat).addScaledVector(fr.up, 1.12));
        worldGroup.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(glowPts), 48, 0.18, 5, false), cyanEdgeMat));
      });

      // Glowing Golden Archways framing flush entry & exit of the Upper Twisting Shortcut!
      [frames[2], frames[frames.length - 3]].forEach((fr) => {
        const archG = new THREE.Group();
        archG.position.copy(fr.pos);
        archG.quaternion.copy(makeTrackQuaternion(fr));
        const arc = new THREE.Mesh(new THREE.TorusGeometry(jdHalfW + 0.6, 0.42, 6, 20, Math.PI), goldGateMat);
        arc.position.y = 0.5;
        archG.add(arc);
        worldGroup.add(archG);
      });

      state.courseFeatures.jumpDecks.push({
        idx: dIdx,
        entryU: jd.entryU,
        exitU: jd.exitU,
        width: jdW,
        length: jdLen,
        frames
      });
    });
  }

  if (course.jumpRamps) {
    const rampGoldMat = toonMat(PALETTE.yellow, { emissive: 0x996500, emissiveIntensity: 0.45 });
    const trimCyan = new THREE.MeshBasicMaterial({ color: PALETTE.cyan });
    course.jumpRamps.forEach((rmp) => {
      const f = sampleTrack(rmp.u);
      const g = new THREE.Group();
      g.position.copy(f.pos).addScaledVector(f.right, rmp.lat);
      g.quaternion.copy(makeTrackQuaternion(f));

      // Sleek centered Golden Launch Ramp (width 11m so players can hit the jump OR weave beside it to take the lower speed-up chain!)
      const rampShape = new THREE.Shape();
      rampShape.moveTo(0, 0);
      rampShape.lineTo(14, 0);
      rampShape.lineTo(14, 3.8);
      rampShape.closePath();
      const rampGeo = new THREE.ExtrudeGeometry(rampShape, { depth: 11, bevelEnabled: false });
      rampGeo.rotateY(-Math.PI / 2);
      rampGeo.translate(5.5, 0, -7);
      const mesh = new THREE.Mesh(rampGeo, rampGoldMat);
      attachInkOutline(mesh, 0.14);
      g.add(mesh);

      // Glowing cyan lip strip at ramp launch crest
      const lip = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.45, 0.7), trimCyan);
      lip.position.set(0, 3.85, 6.8);
      g.add(lip);

      worldGroup.add(g);
      state.courseFeatures.jumpRamps.push({ ...rmp, group: g });
    });
  }

  // 4. APOKOLIPS ERUPTING MAGMA GEYSERS
  if (course.lavaGeysers) {
    course.lavaGeysers.forEach((gz) => {
      const f = sampleTrack(gz.u);
      const g = new THREE.Group();
      g.position.copy(f.pos).addScaledVector(f.right, gz.lat);
      g.quaternion.copy(makeTrackQuaternion(f));

      // Ground hazard ring (pulses bright orange/yellow during telegraph!)
      const ringMat = new THREE.MeshBasicMaterial({ color: 0xff5722, transparent: true, opacity: 0.85 });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(3.5, 0.35, 6, 20), ringMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.25;
      g.add(ring);

      // Rising volcanic magma column!
      const colGeo = new THREE.CylinderGeometry(2.1, 2.8, 16, 10);
      colGeo.translate(0, 8, 0);
      const colMat = new THREE.MeshBasicMaterial({ color: 0xff3d00, transparent: true, opacity: 0.9 });
      const col = new THREE.Mesh(colGeo, colMat);
      const coreGeo = new THREE.CylinderGeometry(1.1, 1.5, 16, 8);
      coreGeo.translate(0, 8, 0);
      const core = new THREE.Mesh(coreGeo, new THREE.MeshBasicMaterial({ color: PALETTE.yellow }));
      col.add(core);
      col.scale.set(1, 0.02, 1);
      col.visible = false;
      g.add(col);

      worldGroup.add(g);
      state.courseFeatures.geysers.push({ u: gz.u, lat: gz.lat, phase: gz.phase, ring, ringMat, col, active: false });
    });
  }

  // 5. SPEED FORCE CHAINED LIGHTNING GATES (supports split-deck elevations!)
  if (course.lightningGates) {
    const boltGoldMat = new THREE.MeshBasicMaterial({ color: PALETTE.yellow });
    const boltRedMat = toonMat(PALETTE.crimson, { emissive: 0xaa0011, emissiveIntensity: 0.5 });
    course.lightningGates.forEach((lg, idx) => {
      const f = sampleTrack(lg.u);
      const info = getRoadDeckInfo(lg.u, course);
      const elev = (info.isSplit && lg.lat > 0 && info.rightDeck) ? info.rightDeck.elev : info.leftDeck.elev;
      const g = new THREE.Group();
      g.position.copy(f.pos).addScaledVector(f.right, lg.lat).addScaledVector(f.up, elev);
      g.quaternion.copy(makeTrackQuaternion(f));

      const arch = new THREE.Mesh(new THREE.TorusGeometry(4.8, 0.45, 6, 20, Math.PI), boltRedMat);
      arch.position.y = 0.6;
      attachInkOutline(arch, 0.12);
      const innerArc = new THREE.Mesh(new THREE.TorusGeometry(4.1, 0.22, 6, 20, Math.PI), boltGoldMat);
      innerArc.position.y = 0.6;
      const field = new THREE.Mesh(
        new THREE.CircleGeometry(4.0, 18, 0, Math.PI),
        new THREE.MeshBasicMaterial({ color: PALETTE.yellow, transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false })
      );
      field.position.y = 0.6;
      g.add(arch, innerArc, field);
      worldGroup.add(g);
      state.courseFeatures.lightningGates.push({ u: lg.u, lat: lg.lat, idx, group: g });
    });
  }

  // 6. OA LANTERN HARD-LIGHT GLOWING EMERALD ENERGY CONSTRUCT OVERLAYS
  if (course.hardLightZones) {
    const hlMat = new THREE.MeshBasicMaterial({ color: PALETTE.emerald, transparent: true, opacity: 0.45 });
    course.hardLightZones.forEach((hz) => {
      for (let k = 0; k <= 16; k++) {
        const u = THREE.MathUtils.lerp(hz.start, hz.end, k / 16);
        const f = sampleTrack(u);
        const info = getRoadDeckInfo(u, course);
        const decks = info.isSplit && info.rightDeck ? [info.leftDeck, info.rightDeck] : [info.leftDeck];
        decks.forEach((dk) => {
          const holoRing = new THREE.Mesh(new THREE.TorusGeometry((dk.max - dk.min) * 0.5 + 1.2, 0.26, 6, 20), hlMat);
          holoRing.position.copy(f.pos).addScaledVector(f.right, dk.center).addScaledVector(f.up, dk.elev + 0.5);
          holoRing.quaternion.copy(makeTrackQuaternion(f));
          worldGroup.add(holoRing);
        });
      }
    });
  }

  // 7. EVENT HORIZON COLOSSAL SPIRAL BLACK HOLE SINGULARITY & TIME-DILATION FIELD!
  if (course.spiralBlackHole) {
    const sbh = course.spiralBlackHole;
    const group = new THREE.Group();
    group.position.set(sbh.x, sbh.y, sbh.z);
    const coreR = sbh.coreRadius || 34;

    const core = new THREE.Mesh(
      new THREE.SphereGeometry(coreR * 0.72, 26, 20),
      new THREE.MeshBasicMaterial({ color: 0x020106 })
    );
    const rimShell = new THREE.Mesh(
      new THREE.SphereGeometry(coreR * 0.80, 22, 16),
      new THREE.MeshBasicMaterial({ color: 0xffab00, transparent: true, opacity: 0.36, side: THREE.BackSide })
    );
    const diskPivot = new THREE.Group();
    diskPivot.rotation.z = 0.24;
    diskPivot.rotation.x = 0.16;
    const accInner = new THREE.Mesh(
      new THREE.TorusGeometry(coreR * 1.12, 2.8, 8, 42),
      new THREE.MeshBasicMaterial({ color: 0xffea00 })
    );
    accInner.rotation.x = Math.PI / 2;
    const accMid = new THREE.Mesh(
      new THREE.TorusGeometry(coreR * 1.38, 2.0, 8, 42),
      new THREE.MeshBasicMaterial({ color: 0xff5722 })
    );
    accMid.rotation.x = Math.PI / 2;
    const accOuter = new THREE.Mesh(
      new THREE.TorusGeometry(coreR * 1.62, 1.1, 6, 42),
      new THREE.MeshBasicMaterial({ color: 0xa855f7, transparent: true, opacity: 0.82 })
    );
    accOuter.rotation.x = Math.PI / 2;
    diskPivot.add(accInner, accMid, accOuter);

    const lensRing = new THREE.Mesh(
      new THREE.TorusGeometry(coreR * 1.16, 1.35, 8, 40),
      new THREE.MeshBasicMaterial({ color: 0xffab00, transparent: true, opacity: 0.76 })
    );
    const lensHalo = new THREE.Mesh(
      new THREE.TorusGeometry(coreR * 1.34, 0.75, 6, 40),
      new THREE.MeshBasicMaterial({ color: PALETTE.cyan, transparent: true, opacity: 0.56 })
    );
    lensHalo.rotation.y = Math.PI / 2;

    group.add(core, rimShell, diskPivot, lensRing, lensHalo);
    worldGroup.add(group);
    state.courseFeatures.blackHoles.push({
      worldPos: group.position.clone(),
      pullStrength: 0,
      group,
      diskPivot,
      lensRing,
      lensHalo
    });
  }

  if (course.timeDilationZones) {
    const tdArchMat = new THREE.MeshBasicMaterial({ color: 0xa855f7, transparent: true, opacity: 0.65 });
    const tdGlowMat = new THREE.MeshBasicMaterial({ color: PALETTE.cyan, transparent: true, opacity: 0.42 });
    const tdFieldMat = new THREE.MeshBasicMaterial({ color: 0x7c3aed, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false });
    course.timeDilationZones.forEach((tz) => {
      const steps = 12;
      for (let k = 0; k <= steps; k++) {
        const u = THREE.MathUtils.lerp(tz.start, tz.end, k / steps);
        const f = sampleTrack(u);
        const g = new THREE.Group();
        g.position.copy(f.pos);
        g.quaternion.copy(makeTrackQuaternion(f));
        const arch = new THREE.Mesh(new THREE.TorusGeometry(halfW + 1.5, 0.36, 6, 24, Math.PI), k % 2 === 0 ? tdArchMat : tdGlowMat);
        arch.position.y = 0.5;
        g.add(arch);
        if (k === 0 || k === steps) {
          const curtain = new THREE.Mesh(new THREE.CircleGeometry(halfW + 1.2, 20, 0, Math.PI), tdFieldMat);
          curtain.position.y = 0.5;
          g.add(curtain);
        }
        worldGroup.add(g);
      }
    });
  }

  // 8. ASTEROID SLALOM PLANET-APEX DRIFT BONUS BEACONS
  if (course.driftZones) {
    const buoyMat = new THREE.MeshBasicMaterial({ color: PALETTE.cyan });
    const goldTipMat = new THREE.MeshBasicMaterial({ color: PALETTE.yellow });
    course.driftZones.forEach((dz) => {
      for (let k = 0; k <= 5; k++) {
        const u = THREE.MathUtils.lerp(dz.start, dz.end, k / 5);
        const f = sampleTrack(u);
        const g = new THREE.Group();
        g.position.copy(f.pos).addScaledVector(f.right, dz.side * (halfW - 0.8)).addScaledVector(f.up, 2.2);
        g.quaternion.copy(makeTrackQuaternion(f));
        const pylon = new THREE.Mesh(new THREE.OctahedronGeometry(0.95, 0), k % 2 === 0 ? buoyMat : goldTipMat);
        pylon.scale.set(0.8, 1.8, 0.8);
        attachInkOutline(pylon, 0.1);
        const halo = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.14, 6, 16), k % 2 === 0 ? goldTipMat : buoyMat);
        halo.rotation.x = Math.PI / 2;
        g.add(pylon, halo);
        worldGroup.add(g);
        state.animatedGlobes.push(g);
      }
      state.courseFeatures.driftZones.push({ ...dz });
    });
  }

  // 9. STAR-FLEET CLASH TELEGRAPHED ORBITAL TURBOLASER STRIKES (Dodgeable Single-Lane Beams!)
  if (course.orbitalStrikes) {
    course.orbitalStrikes.forEach((os) => {
      const f = sampleTrack(os.u);
      const g = new THREE.Group();
      g.position.copy(f.pos).addScaledVector(f.right, os.lat);
      g.quaternion.copy(makeTrackQuaternion(f));

      const colHex = os.color || PALETTE.crimson;
      const ringMat = new THREE.MeshBasicMaterial({ color: colHex, transparent: true, opacity: 0.9 });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(3.6, 0.36, 6, 22), ringMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.25;
      g.add(ring);

      // Thin targeting sightline laser (visible during telegraph phase!)
      const sightGeo = new THREE.CylinderGeometry(0.22, 0.22, 95, 6);
      sightGeo.translate(0, 47.5, 0);
      const sight = new THREE.Mesh(sightGeo, new THREE.MeshBasicMaterial({ color: PALETTE.yellow, transparent: true, opacity: 0.65 }));
      sight.visible = false;
      g.add(sight);

      // Massive blazing Orbital Cannon Blast Column (visible during active strike!)
      const beamGeo = new THREE.CylinderGeometry(2.6, 3.1, 110, 12);
      beamGeo.translate(0, 55, 0);
      const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: colHex, transparent: true, opacity: 0.92 }));
      const coreGeo = new THREE.CylinderGeometry(1.3, 1.5, 110, 8);
      coreGeo.translate(0, 55, 0);
      beam.add(new THREE.Mesh(coreGeo, new THREE.MeshBasicMaterial({ color: PALETTE.yellow })));
      beam.visible = false;
      g.add(beam);

      worldGroup.add(g);
      state.courseFeatures.orbitalStrikes.push({
        u: os.u,
        lat: os.lat,
        phase: os.phase,
        color: colHex,
        ring,
        ringMat,
        sight,
        beam,
        active: false,
        telegraphing: false
      });
    });
  }

  // 10. STAR-FLEET CLASH SWEEPING PLASMA BATTLE-DRONES (Dodgeable Cross-Track Hazards!)
  if (course.battleSweeps) {
    course.battleSweeps.forEach((bs) => {
      const f = sampleTrack(bs.u);
      const g = new THREE.Group();
      g.position.copy(f.pos).addScaledVector(f.up, 1.8);
      g.quaternion.copy(makeTrackQuaternion(f));

      const drone = new THREE.Mesh(
        new THREE.OctahedronGeometry(2.0, 0),
        toonMat(PALETTE.crimson, { emissive: 0xaa0011, emissiveIntensity: 0.6 })
      );
      attachInkOutline(drone, 0.16);
      const shield = new THREE.Mesh(
        new THREE.TorusGeometry(2.7, 0.24, 6, 20),
        new THREE.MeshBasicMaterial({ color: PALETTE.yellow })
      );
      shield.rotation.x = Math.PI / 2;
      const groundHalo = new THREE.Mesh(
        new THREE.TorusGeometry(2.8, 0.22, 6, 20),
        new THREE.MeshBasicMaterial({ color: PALETTE.crimson, transparent: true, opacity: 0.78 })
      );
      groundHalo.rotation.x = Math.PI / 2;
      groundHalo.position.y = -1.55;
      g.add(drone, shield, groundHalo);
      worldGroup.add(g);

      state.courseFeatures.battleSweeps.push({
        u: bs.u,
        speed: bs.speed || 1.6,
        amp: bs.amp || 9.2,
        phase: bs.phase || 0,
        lat: 0,
        respawnTimer: 0,
        frame: f,
        group: g,
        drone,
        shield
      });
    });
  }

  // 11. METROPOLIS SWEEPING SOLAR SEARCHLIGHT BEAMS
  if (course.solarBeams) {
    const poolMat = new THREE.MeshBasicMaterial({ color: PALETTE.yellow, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false });
    const rimMat = new THREE.MeshBasicMaterial({ color: 0xfff59d });
    const shaftMat = new THREE.MeshBasicMaterial({ color: PALETTE.yellow, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false });
    course.solarBeams.forEach((sb) => {
      const f = sampleTrack(sb.u);
      const g = new THREE.Group();
      g.position.copy(f.pos).addScaledVector(f.up, 0.2);
      g.quaternion.copy(makeTrackQuaternion(f));

      const pool = new THREE.Mesh(new THREE.CircleGeometry(4.4, 24), poolMat);
      pool.rotation.x = -Math.PI / 2;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(4.4, 0.25, 6, 24), rimMat);
      rim.rotation.x = Math.PI / 2;
      const shaftGeo = new THREE.CylinderGeometry(1.4, 4.3, 46, 12, 1, true);
      shaftGeo.translate(0, 23, 0);
      const shaft = new THREE.Mesh(shaftGeo, shaftMat);
      shaft.rotation.z = 0.28;
      g.add(pool, rim, shaft);
      worldGroup.add(g);

      state.courseFeatures.solarBeams.push({
        u: sb.u,
        speed: sb.speed || 1.15,
        amp: sb.amp || 8.8,
        phase: sb.phase || 0,
        lat: 0,
        frame: f,
        group: g
      });
    });
  }

  // 12. FORTRESS KRYPTONITE TROUGH FISSURES (Incentivizes carving high up the glacier half-pipe walls!)
  if (course.kryptoniteFissures) {
    const fisMat = new THREE.MeshBasicMaterial({ color: PALETTE.emerald, transparent: true, opacity: 0.72, side: THREE.DoubleSide });
    const shardMat = toonMat(PALETTE.emerald, { emissive: 0x00c853, emissiveIntensity: 0.7 });
    course.kryptoniteFissures.forEach((kf) => {
      const f = sampleTrack(kf.u);
      const g = new THREE.Group();
      g.position.copy(f.pos).addScaledVector(f.right, kf.lat).addScaledVector(f.up, 0.16);
      g.quaternion.copy(makeTrackQuaternion(f));

      const r = kf.radius || 4.2;
      const pool = new THREE.Mesh(new THREE.CircleGeometry(r, 18), fisMat);
      pool.rotation.x = -Math.PI / 2;
      pool.position.y = 0.42;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.24, 6, 20), new THREE.MeshBasicMaterial({ color: 0xb9f6ca }));
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.48;
      g.add(pool, ring);
      for (let s = 0; s < 3; s++) {
        const ang = (s / 3) * Math.PI * 2;
        const cr = new THREE.Mesh(new THREE.OctahedronGeometry(0.65, 0), shardMat);
        cr.position.set(Math.cos(ang) * (r * 0.55), 0.4, Math.sin(ang) * (r * 0.55));
        cr.scale.set(0.8, 1.4, 0.8);
        g.add(cr);
      }
      worldGroup.add(g);
      state.courseFeatures.kryptoniteFissures.push({ u: kf.u, lat: kf.lat, radius: r, group: g, ring });
    });
  }

  // 13. GOTHAM BAT-GRAPPLE APEX ANCHORS + DYNAMIC GOLDEN TETHER LINE
  if (course.grappleAnchors) {
    const pylonMat = toonMat(0x161824);
    const batGoldMat = new THREE.MeshBasicMaterial({ color: PALETTE.yellow });
    const arcMat = new THREE.MeshBasicMaterial({ color: 0xffca28, transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false });
    course.grappleAnchors.forEach((ga) => {
      const midU = (ga.start + ga.end) * 0.5;
      const f = sampleTrack(midU);
      const pylonPos = f.pos.clone().addScaledVector(f.right, ga.side * (halfW + 2.4)).addScaledVector(f.up, 0);
      const g = new THREE.Group();
      g.position.copy(pylonPos);
      g.quaternion.copy(makeTrackQuaternion(f));

      const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.4, 15, 8), pylonMat);
      tower.position.y = 7.5;
      attachInkOutline(tower, 0.14);
      const beacon = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.28, 6, 20), batGoldMat);
      beacon.position.y = 14.5;
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(1.1, 0), batGoldMat);
      core.position.y = 14.5;
      g.add(tower, beacon, core);
      worldGroup.add(g);
      state.animatedGlobes.push(beacon);

      // Luminous road zone markers showing where to initiate Bat-Grapple Drift!
      for (let k = 0; k <= 5; k++) {
        const uMk = THREE.MathUtils.lerp(ga.start, ga.end, k / 5);
        const fm = sampleTrack(uMk);
        const strip = new THREE.Mesh(new THREE.PlaneGeometry(5.5, 4.0), arcMat);
        strip.position.copy(fm.pos).addScaledVector(fm.right, ga.side * (halfW - 3.6)).addScaledVector(fm.up, 0.18);
        strip.quaternion.copy(makeTrackQuaternion(fm));
        strip.rotateX(-Math.PI / 2);
        worldGroup.add(strip);
      }

      state.courseFeatures.grappleAnchors.push({
        ...ga,
        pylonTopPos: pylonPos.clone().addScaledVector(f.up, 14.2),
        beacon
      });
    });

    // Dynamic Bat-Grapple energy tether beams for BOTH P1 & P2 / Online Guest!
    const beamGeo = new THREE.CylinderGeometry(0.18, 0.18, 1, 6);
    beamGeo.rotateX(Math.PI / 2);
    const beamMat = new THREE.MeshBasicMaterial({ color: PALETTE.yellow, transparent: true, opacity: 0.92 });
    const beamMesh = new THREE.Mesh(beamGeo, beamMat);
    beamMesh.visible = false;
    worldGroup.add(beamMesh);
    state.courseFeatures.grappleBeamMesh = beamMesh;

    const beamMeshP2 = new THREE.Mesh(beamGeo, beamMat);
    beamMeshP2.visible = false;
    worldGroup.add(beamMeshP2);
    state.courseFeatures.grappleBeamMeshP2 = beamMeshP2;
  }

  // 14. ATLANTIS CONTINUOUS FLOWING WATER CURRENT RIBBONS INSIDE HYDRO-TUNNELS
  if (course.hydroTunnels) {
course.hydroTunnels.forEach((tun) => {
      if (!tun.riptideDir) return;
      const tex = getFlowingWaterTexture(tun.riptideDir);
      const waterMat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const steps = 48;
      const wPos = [], wUV = [], wIdx = [];
      const waterHalfW = halfW - 1.2;
      for (let k = 0; k <= steps; k++) {
        const frac = k / steps;
        const u = THREE.MathUtils.lerp(tun.start, tun.end, frac);
        const f = sampleTrack(u);
        const lt = f.pos.clone().addScaledVector(f.right, -waterHalfW).addScaledVector(f.up, 0.22);
        const rt = f.pos.clone().addScaledVector(f.right, waterHalfW).addScaledVector(f.up, 0.22);
        wPos.push(lt.x, lt.y, lt.z, rt.x, rt.y, rt.z);
        wUV.push(0, frac, 1, frac);
        if (k < steps) {
          const r0 = k * 2, r1 = (k + 1) * 2;
          wIdx.push(r0, r0 + 1, r1, r0 + 1, r1 + 1, r1);
        }
      }
      const waterGeo = new THREE.BufferGeometry();
      waterGeo.setAttribute('position', new THREE.Float32BufferAttribute(wPos, 3));
      waterGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wUV, 2));
      waterGeo.setIndex(wIdx);
      worldGroup.add(new THREE.Mesh(waterGeo, waterMat));
      if (!state.courseFeatures.waterTextures.some((w) => w.tex === tex)) {
        state.courseFeatures.waterTextures.push({ tex, dir: tun.riptideDir });
      }
      state.courseFeatures.riptideZones.push({
        start: tun.start,
        end: tun.end,
        dir: tun.riptideDir,
        strength: tun.strength || 3.8
      });
    });
  }

  // 15. SKY-SPIRE CANYON CROSSWINDS & THERMAL UPDRAFT VENTS
  if (course.windZones) {
    const windMat = new THREE.MeshBasicMaterial({ color: 0xc8f6ff, transparent: true, opacity: 0.45 });
    course.windZones.forEach((wz) => {
      const streaks = [];
      for (let k = 0; k < 10; k++) {
        const u = THREE.MathUtils.lerp(wz.start, wz.end, k / 9);
        const f = sampleTrack(u);
        const st = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.16, 0.22), windMat);
        st.position.copy(f.pos).addScaledVector(f.up, 2.2 + (k % 3) * 1.4);
        st.quaternion.copy(makeTrackQuaternion(f));
        worldGroup.add(st);
        streaks.push({ mesh: st, frame: f, h: 2.2 + (k % 3) * 1.4, phase: k * 0.65 });
      }
      state.courseFeatures.windZones.push({ ...wz, currentForce: 0, streaks });
    });
  }
  if (course.updrafts) {
    const upMat = new THREE.MeshBasicMaterial({ color: PALETTE.cyan, transparent: true, opacity: 0.78 });
    const upGoldMat = new THREE.MeshBasicMaterial({ color: PALETTE.yellow, transparent: true, opacity: 0.72 });
    course.updrafts.forEach((ud) => {
      const f = sampleTrack(ud.u);
      const g = new THREE.Group();
      g.position.copy(f.pos).addScaledVector(f.right, ud.lat).addScaledVector(f.up, 0.25);
      g.quaternion.copy(makeTrackQuaternion(f));
      const rings = [];
      for (let r = 0; r < 3; r++) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(4.2 - r * 0.5, 0.24, 6, 22), r === 1 ? upGoldMat : upMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.y = r * 2.4;
        g.add(ring);
        rings.push(ring);
      }
      worldGroup.add(g);
      state.courseFeatures.updrafts.push({ u: ud.u, lat: ud.lat, group: g, rings });
    });
  }

  // 16. PHANTOM ZONE DIMENSIONAL VOID PITS (Recessed Dark Abyss Cutouts with Glowing Crystal Curbs & Vortex Rings!)
  if (course.voidPits) {
    const voidAbyssMat = new THREE.MeshBasicMaterial({ color: 0x04010c });
    const curbMat = toonMat(0x2a0f4a, { emissive: 0x5b189a, emissiveIntensity: 0.55 });
    const neonCyan = new THREE.MeshBasicMaterial({ color: PALETTE.cyan });
    const neonMag = new THREE.MeshBasicMaterial({ color: 0xff00a8 });
    const crystalMat = toonMat(0x00e5ff, { emissive: 0x0088cc, emissiveIntensity: 0.65 });
    course.voidPits.forEach((pit) => {
      const f = sampleTrack(pit.u);
      const g = new THREE.Group();
      g.position.copy(f.pos).addScaledVector(f.right, pit.lat).addScaledVector(f.up, 0.14);
      g.quaternion.copy(makeTrackQuaternion(f));

      const pitW = pit.halfW * 2;
      const pitL = Math.max(16, pit.halfU * 2 * state.TRACK_LENGTH);
      // Deep abyssal void opening
      const abyss = new THREE.Mesh(new THREE.PlaneGeometry(pitW - 0.6, pitL - 0.6), voidAbyssMat);
      abyss.rotation.x = -Math.PI / 2;
      abyss.position.y = 0.06;
      g.add(abyss);

      // Beveled glowing crystalline curbs framing all 4 sides of the pit!
      const curbT = 0.72;
      const curbH = 0.42;
      const sideL = new THREE.Mesh(new THREE.BoxGeometry(curbT, curbH, pitL + curbT), curbMat);
      sideL.position.set(-pitW * 0.5, curbH * 0.5, 0);
      const sideR = sideL.clone();
      sideR.position.x = pitW * 0.5;
      const endF = new THREE.Mesh(new THREE.BoxGeometry(pitW + curbT, curbH, curbT), curbMat);
      endF.position.set(0, curbH * 0.5, pitL * 0.5);
      const endB = endF.clone();
      endB.position.z = -pitL * 0.5;
      g.add(sideL, sideR, endF, endB);

      // Bright neon warning strips atop the pit frame
      const stripL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, pitL + 0.5), neonCyan);
      stripL.position.set(-pitW * 0.5, curbH + 0.08, 0);
      const stripR = stripL.clone();
      stripR.position.x = pitW * 0.5;
      const stripF = new THREE.Mesh(new THREE.BoxGeometry(pitW + 0.5, 0.18, 0.24), neonMag);
      stripF.position.set(0, curbH + 0.08, pitL * 0.5);
      const stripB = stripF.clone();
      stripB.position.z = -pitL * 0.5;
      g.add(stripL, stripR, stripF, stripB);

      // 4 Glowing Corner Crystal Pylons framing the pit edges cleanly
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
        const cr = new THREE.Mesh(new THREE.OctahedronGeometry(0.68, 0), crystalMat);
        cr.scale.set(0.75, 1.8, 0.75);
        cr.position.set(sx * (pitW * 0.5 + 0.2), 1.15, sz * (pitL * 0.5 + 0.2));
        attachInkOutline(cr, 0.1);
        g.add(cr);
      });

      // Swirling dimensional vortex rings floating inside the void pit!
      const rings = [];
      for (let r = 0; r < 3; r++) {
        const rad = Math.min(pitW, pitL) * (0.42 - r * 0.1);
        const vRing = new THREE.Mesh(
          new THREE.TorusGeometry(Math.max(1.2, rad), 0.18, 6, 20),
          r % 2 === 0 ? neonMag : neonCyan
        );
        vRing.rotation.x = Math.PI / 2;
        vRing.position.y = 0.22 - r * 0.16;
        g.add(vRing);
        rings.push(vRing);
      }

      worldGroup.add(g);
      state.courseFeatures.voidPits.push({
        u: pit.u,
        lat: pit.lat,
        halfU: pit.halfU,
        halfW: pit.halfW,
        group: g,
        rings
      });
    });
  }

  // 17. OA LANTERN CITADEL 20-TURN EMERALD SKI-SLALOM GATE FLAGS
  if (course.slalomGates) {
    const poleMat = toonMat(0x0b4a26, { emissive: 0x006633, emissiveIntensity: 0.45 });
    const flagGreen = new THREE.MeshBasicMaterial({ color: PALETTE.emerald, transparent: true, opacity: 0.85, side: THREE.DoubleSide });
    const flagGold = new THREE.MeshBasicMaterial({ color: PALETTE.yellow, transparent: true, opacity: 0.85, side: THREE.DoubleSide });
    const tipMat = new THREE.MeshBasicMaterial({ color: 0xb9f6ca });
    let lastGateI = -24;
    let gateCount = 0;
    for (let i = 18; i < state.TRACK_SAMPLES - 18; i++) {
      const curv = state.trackFrames[i].curvature;
      const absC = Math.abs(curv);
      if (
        absC > 0.0055 &&
        absC >= Math.abs(state.trackFrames[i - 1].curvature) &&
        absC >= Math.abs(state.trackFrames[i + 1].curvature) &&
        (i - lastGateI) >= 18
      ) {
        lastGateI = i;
        gateCount++;
        const f = state.trackFrames[i];
        const insideSide = curv > 0 ? 1 : -1;
        const g = new THREE.Group();
        g.position.copy(f.pos).addScaledVector(f.right, insideSide * (halfW + 1.4));
        g.quaternion.copy(makeTrackQuaternion(f));

        // Dual ski-slalom gate poles + bright angled holographic banner flag!
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 11.5, 6), poleMat);
        pole.position.y = 5.75;
        const tip = new THREE.Mesh(new THREE.OctahedronGeometry(0.85, 0), tipMat);
        tip.position.y = 11.9;
        const flag = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.8), gateCount % 2 === 0 ? flagGreen : flagGold);
        flag.position.set(-insideSide * 2.2, 8.6, 0);
        g.add(pole, tip, flag);
        worldGroup.add(g);
      }
    }
  }

  // 18. WATCHTOWER ANIMATED UP-ARROW JUMP & GLIDE LAUNCH PATCHES
  if (course.glideLaunchPads) {
    const padBaseMat = new THREE.MeshBasicMaterial({ color: 0x00d4ff, transparent: true, opacity: 0.48, side: THREE.DoubleSide, depthWrite: false });
    const padTrimMat = new THREE.MeshBasicMaterial({ color: PALETTE.yellow });
    const arrowShape = new THREE.Shape();
    arrowShape.moveTo(0, 1.55);
    arrowShape.lineTo(1.85, -0.35);
    arrowShape.lineTo(0.85, -0.35);
    arrowShape.lineTo(0.85, -1.25);
    arrowShape.lineTo(-0.85, -1.25);
    arrowShape.lineTo(-0.85, -0.35);
    arrowShape.lineTo(-1.85, -0.35);
    arrowShape.closePath();
    const arrowGeo = new THREE.ExtrudeGeometry(arrowShape, { depth: 0.28, bevelEnabled: false });
    arrowGeo.translate(0, 0, -0.14);

    course.glideLaunchPads.forEach((gp) => {
      const f = sampleTrack(gp.u);
      const g = new THREE.Group();
      g.position.copy(f.pos).addScaledVector(f.right, gp.lat).addScaledVector(f.up, 0.18);
      g.quaternion.copy(makeTrackQuaternion(f));

      // Sleek glowing launch patch on the orbital deck
      const patch = new THREE.Mesh(new THREE.PlaneGeometry(8.8, 15.0), padBaseMat);
      patch.rotation.x = -Math.PI / 2;
      g.add(patch);
      [-4.5, 4.5].forEach((rx) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.28, 15.0), padTrimMat);
        rail.position.set(rx, 0.14, 0);
        g.add(rail);
      });

      // 3 Stacked Glowing 3D UP-ARROW Chevrons that continuously float & animate upward!
      const arrows = [];
      for (let a = 0; a < 3; a++) {
        const aMat = new THREE.MeshBasicMaterial({
          color: a === 1 ? PALETTE.yellow : PALETTE.cyan,
          transparent: true,
          opacity: 0.88
        });
        const aMesh = new THREE.Mesh(arrowGeo, aMat);
        aMesh.position.set(0, 1.6 + a * 2.2, 0);
        g.add(aMesh);
        arrows.push({ mesh: aMesh, mat: aMat, idx: a });
      }

      worldGroup.add(g);
      state.courseFeatures.glideLaunchPads.push({ u: gp.u, lat: gp.lat, group: g, arrows });
    });
  }

  // 19. ASTEROID SLALOM ROLLING MICRO-ASTEROIDS
  if (course.rollingAsteroids) {
    const rockMat = toonMat(0x5d6478, { emissive: 0x1a1e2e, emissiveIntensity: 0.3 });
    const glowRim = new THREE.MeshBasicMaterial({ color: 0xffab00, transparent: true, opacity: 0.72 });
    course.rollingAsteroids.forEach((ra) => {
      const f = sampleTrack(ra.u);
      const g = new THREE.Group();
      g.position.copy(f.pos).addScaledVector(f.up, 2.2);
      g.quaternion.copy(makeTrackQuaternion(f));
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(2.35, 0), rockMat);
      attachInkOutline(rock, 0.16);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.18, 6, 16), glowRim);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = -1.9;
      g.add(rock, ring);
      worldGroup.add(g);
      state.courseFeatures.rollingAsteroids.push({
        u: ra.u,
        speed: ra.speed || 1.45,
        amp: ra.amp || 9.2,
        phase: ra.phase || 0,
        lat: 0,
        respawnTimer: 0,
        frame: f,
        group: g,
        rock
      });
    });
  }
}

