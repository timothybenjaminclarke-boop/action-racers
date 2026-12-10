import * as THREE from 'three';
import { state, getLocalPrimaryRacer, isLocal2P } from '../state/gameState.js';
import { worldGroup, scene, camera, cameraP2, renderer, skyMat, P1_ONLY_LAYER, P2_ONLY_LAYER } from '../rendering/scene.js';
import { getPuddleTexture, getStormSky, getOceanTexture } from '../rendering/textures.js';
import { sampleTrack, makeTrackQuaternion } from './trackEngine.js';
import { weatherForLap, onPuddle, puddleBoostSec } from '../utils/stormMath.js';

// =====================================================================================
// STORM COAST WEATHER
// Puddle effects follow EACH car's own lap (lap 1 clear, lap 2 storm, lap 3 dawn), so every
// racer is treated fairly. Puddle decals and rain are drawn per local player (render layers), so
// in split-screen each player sees the puddles and rain of THEIR lap. The sky, fog and lightning
// are shared, so they follow the local player who is furthest ahead.
// =====================================================================================

const LOOKS = {
  clear: { fog: new THREE.Color(0x6b4a5a), density: 0.0006, exposure: 1.08 },
  storm: { fog: new THREE.Color(0x29313b), density: 0.0016, exposure: 0.92 },
  dawn: { fog: new THREE.Color(0xc99aa8), density: 0.0009, exposure: 1.04 },
};
const RAIN_COUNT = 1400;
const RAIN_BOX = { x: 140, y: 70, z: 140 };

export function buildStorm(course) {
  state.courseFeatures.storm = null;
  if (!course.puddles) return;
  const L = state.TRACK_LENGTH || 2400;

  // Puddle decals: one storm version and one dawn version per puddle, toggled with the weather
  const puddles = course.puddles.map((p) => {
    const f = sampleTrack(p.u);
    const make = (kind) => {
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(p.halfW * 2, p.halfLen * 2),
        new THREE.MeshBasicMaterial({
          map: getPuddleTexture(kind), transparent: true, depthWrite: false,
          polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
        })
      );
      mesh.rotation.set(-Math.PI / 2, 0, Math.PI); // chevrons point in the direction of travel
      const g = new THREE.Group();
      g.position.copy(f.pos).addScaledVector(f.right, p.lat).addScaledVector(f.up, 0.1);
      g.quaternion.copy(makeTrackQuaternion(f));
      mesh.layers.disableAll();
      g.add(mesh);
      worldGroup.add(g);
      return mesh;
    };
    return { def: p, stormMesh: make('storm'), dawnMesh: make('dawn') };
  });

  // Rain: short streaks in a box that follows each local player's camera (on that player's layer)
  const makeRain = (layer, cam) => {
    const pos = new Float32Array(RAIN_COUNT * 6);
    for (let i = 0; i < RAIN_COUNT; i++) {
      const x = (Math.random() - 0.5) * RAIN_BOX.x;
      const y = Math.random() * RAIN_BOX.y;
      const z = (Math.random() - 0.5) * RAIN_BOX.z;
      pos.set([x, y, z, x + 0.5, y + 2.2, z], i * 6);
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.LineBasicMaterial({ color: 0xbcd6ee, transparent: true, opacity: 0, depthWrite: false });
    const obj = new THREE.LineSegments(rainGeo, mat);
    obj.frustumCulled = false;
    obj.layers.set(layer);
    worldGroup.add(obj);
    return { obj, mat, pos, cam };
  };
  const rains = [makeRain(P1_ONLY_LAYER, camera), makeRain(P2_ONLY_LAYER, cameraP2)];

  // Lightning bolt (re-shaped on each strike)
  const boltGeo = new THREE.BufferGeometry();
  boltGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(14 * 3), 3));
  const bolt = new THREE.Line(boltGeo, new THREE.LineBasicMaterial({ color: 0xf5fbff, transparent: true, opacity: 0, fog: false }));
  bolt.frustumCulled = false;
  worldGroup.add(bolt);

  state.courseFeatures.storm = {
    puddles,
    rains,
    bolt,
    weather: null,
    blend: 1,
    fromLook: null,
    toLook: null,
    flash: 0,
    nextStrike: 3,
    thunderAt: -1,
    trackLen: L,
    pendingCaption: null,
  };
  applyWeatherNow('clear');
}

function applyWeatherNow(kind) {
  const W = state.courseFeatures.storm;
  if (!W) return;
  W.weather = kind;
  const look = LOOKS[kind];
  if (scene.fog) {
    scene.fog.color.copy(look.fog);
    scene.fog.density = look.density;
  }
  if (scene.background && scene.background.isColor) scene.background.copy(look.fog);
  skyMat.map = getStormSky(kind);
  skyMat.needsUpdate = true;
  renderer.toneMappingExposure = look.exposure;
  W.baseExposure = look.exposure;
  W.blend = 1;
  setPuddleLayers(W, kind, kind);
}

// Show each puddle decal to exactly the local players whose own lap makes it active
function setPuddleLayers(W, w1, w2) {
  const key = `${w1}|${w2}`;
  if (W.puddleKey === key) return;
  W.puddleKey = key;
  for (const pd of W.puddles) {
    for (const [mesh, kind] of [[pd.stormMesh, 'storm'], [pd.dawnMesh, 'dawn']]) {
      mesh.layers.disableAll();
      if (w1 === kind) mesh.layers.enable(P1_ONLY_LAYER);
      if (w2 === kind) mesh.layers.enable(P2_ONLY_LAYER);
    }
  }
}

/** Per-frame visuals. Returns 'thunder' when a thunderclap should play this frame. */
export function updateStorm(dt, time) {
  const W = state.courseFeatures.storm;
  if (!W) return null;
  let event = null;

  // Each local player's own weather (clear in menus). P2 only exists in local split-screen.
  const primary = getLocalPrimaryRacer();
  const racing = state.gameState === 'racing' || state.gameState === 'finished';
  const p2 = isLocal2P() ? state.racers[1] : null;
  const w1 = racing && primary ? weatherForLap(primary.lap || 1) : 'clear';
  const w2 = racing && p2 ? weatherForLap(p2.lap || 1) : w1;
  setPuddleLayers(W, w1, w2);
  // Shared sky/fog/lightning follow whichever local player is furthest ahead
  const leadLap = Math.max(primary?.lap || 1, p2?.lap || 1);
  const want = racing && primary ? weatherForLap(leadLap) : 'clear';
  if (want !== W.weather) {
    // Smooth 2.5s blend of fog/exposure; swap sky + puddles at the start of the blend
    const prev = LOOKS[W.weather] || LOOKS.clear;
    W.fromLook = { fog: prev.fog.clone(), density: prev.density, exposure: prev.exposure };
    W.toLook = LOOKS[want];
    W.blend = 0;
    W.weather = want;
    skyMat.map = getStormSky(want);
    skyMat.needsUpdate = true;
    if (racing) {
      W.pendingCaption = want === 'storm'
        ? ['STORM ROLLING IN', 'PUDDLES = LONGER DRIFTS']
        : (want === 'dawn' ? ['DAWN BREAKS', 'GOLD PUDDLES = BOOST'] : null);
    }
    if (want === 'storm') W.nextStrike = time + 1.2;
  }
  if (W.blend < 1 && W.fromLook && W.toLook) {
    W.blend = Math.min(1, W.blend + dt / 2.5);
    const k = W.blend * W.blend * (3 - 2 * W.blend);
    if (scene.fog) {
      scene.fog.color.copy(W.fromLook.fog).lerp(W.toLook.fog, k);
      scene.fog.density = W.fromLook.density + (W.toLook.density - W.fromLook.density) * k;
      if (scene.background && scene.background.isColor) scene.background.copy(scene.fog.color);
    }
    W.baseExposure = W.fromLook.exposure + (W.toLook.exposure - W.fromLook.exposure) * k;
  }

  // Lightning: a bright flash, a jagged bolt far off, thunder a moment later
  const storming = W.weather === 'storm';
  if (storming && time >= W.nextStrike) {
    W.nextStrike = time + 3.5 + Math.random() * 5;
    W.flash = 1;
    const c = camera.position;
    const ang = Math.random() * Math.PI * 2;
    const dist = 260 + Math.random() * 260;
    let x = c.x + Math.cos(ang) * dist;
    let y = c.y + 160;
    let z = c.z + Math.sin(ang) * dist;
    const arr = W.bolt.geometry.attributes.position.array;
    for (let i = 0; i < 14; i++) {
      arr[i * 3] = x;
      arr[i * 3 + 1] = y;
      arr[i * 3 + 2] = z;
      x += (Math.random() - 0.5) * 18;
      y -= 13;
      z += (Math.random() - 0.5) * 18;
    }
    W.bolt.geometry.attributes.position.needsUpdate = true;
    W.thunderAt = time + 0.5 + Math.random() * 0.6;
  }
  if (W.thunderAt > 0 && time >= W.thunderAt) {
    W.thunderAt = -1;
    event = 'thunder';
  }
  W.flash = Math.max(0, W.flash - dt * 4);
  W.bolt.material.opacity = W.flash > 0.5 ? 1 : W.flash * 2;
  renderer.toneMappingExposure = (W.baseExposure ?? 1.08) + W.flash * 1.1;

  // Rain follows each local player's camera and fades in for THAT player's storm lap
  W.rains.forEach((rn, k) => {
    const playerStorm = k === 0 ? w1 === 'storm' : (Boolean(p2) && w2 === 'storm');
    const target = playerStorm ? 0.55 : 0;
    rn.mat.opacity += (target - rn.mat.opacity) * Math.min(1, dt * 1.5);
    rn.obj.visible = rn.mat.opacity > 0.02;
    if (!rn.obj.visible) return;
    rn.obj.position.set(rn.cam.position.x, rn.cam.position.y - RAIN_BOX.y * 0.5, rn.cam.position.z);
    const arr = rn.pos;
    const fall = 70 * dt;
    for (let i = 0; i < RAIN_COUNT; i++) {
      const o = i * 6;
      arr[o + 1] -= fall;
      arr[o + 4] -= fall;
      arr[o] -= fall * 0.2;
      arr[o + 3] -= fall * 0.2;
      if (arr[o + 1] < 0) {
        const x = (Math.random() - 0.5) * RAIN_BOX.x;
        const z = (Math.random() - 0.5) * RAIN_BOX.z;
        arr.set([x, RAIN_BOX.y, z, x + 0.5, RAIN_BOX.y + 2.2, z], o);
      }
    }
    rn.obj.geometry.attributes.position.needsUpdate = true;
  });

  // Gentle ocean swell
  const ocean = getOceanTexture();
  ocean.offset.x += dt * 0.004;
  ocean.offset.y += dt * 0.002;
  return event;
}

/** Pop a pending weather-change caption [kicker, text] for the caller to show. */
export function takeStormCaption() {
  const W = state.courseFeatures.storm;
  if (!W || !W.pendingCaption) return null;
  const c = W.pendingCaption;
  W.pendingCaption = null;
  return c;
}

/** Per-racer puddle effects using that racer's own lap. onBoost(r) fires on a dawn boost. */
export function applyStormToRacer(r, onBoost) {
  const W = state.courseFeatures.storm;
  if (!W) {
    r.puddleTimer = 0;
    return;
  }
  r.puddleTimer = 0;
  if (r.recoveryState !== 'none') return;
  const weather = weatherForLap(r.lap || 1);
  if (weather === 'clear') return;
  const L = state.TRACK_LENGTH || W.trackLen;
  for (let i = 0; i < W.puddles.length; i++) {
    const p = W.puddles[i].def;
    if (!onPuddle(p, r.u, r.lat, L)) continue;
    if (weather === 'storm') {
      r.puddleTimer = 0.1;
    } else {
      const key = `${r.lap}-${i}`;
      if (r.puddleBoostKey !== key) {
        r.puddleBoostKey = key;
        r.padBoostTimer = Math.max(r.padBoostTimer || 0, puddleBoostSec(weather));
        r.nitro = Math.min(100, (r.nitro || 0) + 8);
        onBoost?.(r);
      }
    }
    break;
  }
}

/** HUD pill info for a racer's own weather. */
export function getStormHud(r) {
  if (!state.courseFeatures.storm || !r) return null;
  const w = weatherForLap(r.lap || 1);
  if (w === 'storm') return { val: r.puddleTimer > 0 ? 'SLICK! DRIFT IT' : 'STORM • PUDDLES SLICK', hot: r.puddleTimer > 0, warn: r.puddleTimer <= 0 };
  if (w === 'dawn') return { val: 'DAWN • GOLD PUDDLES BOOST', hot: true, warn: false };
  return { val: 'CLEAR SKIES', hot: false, warn: false };
}
