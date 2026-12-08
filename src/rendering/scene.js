import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { PALETTE } from '../config/constants.js';
import { state, isLocal2P } from '../state/gameState.js';
import { TOON_GRADIENT, getThemeTextures } from './textures.js';

export const canvas = document.getElementById('game-canvas');

const initW = Math.max(1, window.innerWidth);
const initH = Math.max(1, window.innerHeight);

let _renderer;
try {
  _renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
} catch (err) {
  const notice = document.createElement('div');
  notice.setAttribute('role', 'alert');
  notice.style.cssText = 'position:fixed;inset:0;z-index:9999;display:grid;place-items:center;background:#090d1e;color:#fff;font:700 18px/1.5 system-ui,sans-serif;padding:24px;text-align:center;';
  notice.textContent = 'Action Racers requires WebGL to run. Please enable hardware acceleration or use a WebGL-capable browser.';
  document.body.appendChild(notice);
  throw err;
}
export const renderer = _renderer;
const initDpr = Math.min(window.devicePixelRatio || 1, 1.75);
renderer.setPixelRatio(initDpr);
renderer.setSize(initW, initH);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;

export const scene = new THREE.Scene();
scene.background = new THREE.Color(PALETTE.midnight);
scene.fog = new THREE.FogExp2(PALETTE.midnight, 0.00145);

export const camera = new THREE.PerspectiveCamera(66, initW / initH, 0.5, 1600);
export const cameraP2 = new THREE.PerspectiveCamera(66, (initW * 0.5) / initH, 0.5, 1600);
// Per-player render layers: layer 1 is drawn only by P1's camera, layer 2 only by P2's (split-screen).
// Everything else stays on layer 0, which both cameras draw.
export const P1_ONLY_LAYER = 1;
export const P2_ONLY_LAYER = 2;
camera.layers.enable(P1_ONLY_LAYER);
cameraP2.layers.enable(P2_ONLY_LAYER);

/**
 * Custom render pass supporting BOTH 1P single-viewport and 2P split-screen
 * inside the multisampled EffectComposer so 1P retains MSAA and 2P retains UnrealBloomPass + OutputPass.
 */
class SplitAwareRenderPass extends Pass {
  constructor(targetScene, cam1, cam2) {
    super();
    this.scene = targetScene;
    this.cam1 = cam1;
    this.cam2 = cam2;
    this.needsSwap = false;
  }

  render(glRenderer, _writeBuffer, readBuffer) {
    const prevAutoClear = glRenderer.autoClear;
    const prevScissorTest = glRenderer.getScissorTest();
    glRenderer.autoClear = false;
    glRenderer.setRenderTarget(this.renderToScreen ? null : readBuffer);

    const w = state.viewportW;
    const h = state.viewportH;
    const split = isLocal2P() && state.gameState !== 'menu';

    if (split) {
      const halfW = Math.floor(w * 0.5);
      glRenderer.setScissorTest(true);
      glRenderer.setViewport(0, 0, w, h);
      glRenderer.setScissor(0, 0, w, h);
      glRenderer.clear(true, true, true);

      // Left half: Player 1
      glRenderer.setViewport(0, 0, halfW, h);
      glRenderer.setScissor(0, 0, halfW, h);
      glRenderer.render(this.scene, this.cam1);

      // Right half: Player 2
      glRenderer.setViewport(halfW, 0, w - halfW, h);
      glRenderer.setScissor(halfW, 0, w - halfW, h);
      glRenderer.render(this.scene, this.cam2);

      glRenderer.setScissorTest(prevScissorTest);
      glRenderer.setViewport(0, 0, w, h);
      glRenderer.setScissor(0, 0, w, h);
    } else {
      glRenderer.setScissorTest(false);
      glRenderer.setViewport(0, 0, w, h);
      glRenderer.clear(true, true, true);
      glRenderer.render(this.scene, this.cam1);
      glRenderer.setScissorTest(prevScissorTest);
    }

    glRenderer.autoClear = prevAutoClear;
  }
}

// Multisampled WebGL2 render target (constructed at logical size; composer.setPixelRatio scales backing store once)
const renderTarget = new THREE.WebGLRenderTarget(
  Math.max(1, window.innerWidth),
  Math.max(1, window.innerHeight),
  {
    type: THREE.HalfFloatType,
    samples: renderer.capabilities.isWebGL2 ? 4 : 0,
  }
);

export const composer = new EffectComposer(renderer, renderTarget);
composer.addPass(new SplitAwareRenderPass(scene, camera, cameraP2));

// Half-res bloom keeps neon glow crisp while cutting fill-rate cost ~4x on HiDPI displays
export const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(Math.max(1, Math.floor(window.innerWidth * 0.5)), Math.max(1, Math.floor(window.innerHeight * 0.5))),
  0.42,
  0.38,
  0.74
);
const _origBloomSetSize = bloomPass.setSize.bind(bloomPass);
bloomPass.setSize = (w, h) => _origBloomSetSize(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5)));
composer.addPass(bloomPass);
composer.addPass(new OutputPass());
composer.setPixelRatio(initDpr);
composer.setSize(initW, initH);

// Primary Neon + Midnight Comic Lighting (including upward under-fill so upside-down tracks & cars stay bright!)
export const hemiLight = new THREE.HemisphereLight(0x8beeff, 0x3e326e, 1.1);
scene.add(hemiLight);

export const keyLight = new THREE.DirectionalLight(0xfff4d6, 1.55);
keyLight.position.set(160, 260, 120);
scene.add(keyLight);

export const underKeyLight = new THREE.DirectionalLight(0xdff2ff, 1.35);
underKeyLight.position.set(-140, -260, -100);
scene.add(underKeyLight);

export const underRimLight = new THREE.DirectionalLight(0x80f0ff, 0.65);
underRimLight.position.set(140, -140, 180);
scene.add(underRimLight);

export const neonRimCyan = new THREE.DirectionalLight(PALETTE.cyan, 0.85);
neonRimCyan.position.set(-220, 120, -180);
scene.add(neonRimCyan);

export const neonRimCrimson = new THREE.DirectionalLight(PALETTE.crimson, 0.55);
neonRimCrimson.position.set(60, 80, -240);
scene.add(neonRimCrimson);

// Shared Inverted-Hull Ink Outline Material
export const INK_OUTLINE_MAT = new THREE.MeshBasicMaterial({
  color: PALETTE.ink,
  side: THREE.BackSide,
});
INK_OUTLINE_MAT.userData.shared = true;

export function attachInkOutline(mesh, thickness = 0.08, customScale = null) {
  const outline = new THREE.Mesh(mesh.geometry, INK_OUTLINE_MAT);
  if (Array.isArray(customScale)) {
    outline.scale.set(customScale[0], customScale[1], customScale[2]);
  } else if (customScale) {
    outline.scale.copy(customScale);
  } else {
    mesh.geometry.computeBoundingBox();
    const size = new THREE.Vector3();
    mesh.geometry.boundingBox.getSize(size);
    const sx = size.x > 0.001 ? 1 + (thickness * 2) / size.x : 1.04;
    const sy = size.y > 0.001 ? 1 + (thickness * 2) / size.y : 1.04;
    const sz = size.z > 0.001 ? 1 + (thickness * 2) / size.z : 1.04;
    outline.scale.set(sx, sy, sz);
  }
  outline.userData.isOutline = true;
  mesh.add(outline);
  return outline;
}

export function createNormalInflatedGeometry(srcGeo, offset) {
  const geo = srcGeo.clone();
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(
      i,
      pos.getX(i) + norm.getX(i) * offset,
      pos.getY(i) + norm.getY(i) * offset,
      pos.getZ(i) + norm.getZ(i) * offset
    );
  }
  pos.needsUpdate = true;
  return geo;
}

export function toonMat(color, opts = {}) {
  return new THREE.MeshToonMaterial({
    color,
    gradientMap: TOON_GRADIENT,
    ...opts,
  });
}

// Persistent Sky Dome & Abyss Ground Plane
const skyGeo = new THREE.SphereGeometry(1250, 32, 20);
export const skyMat = new THREE.MeshBasicMaterial({
  map: getThemeTextures('metropolis').sky,
  side: THREE.BackSide,
  fog: false,
});
skyMat.userData.shared = true;
export const skyDome = new THREE.Mesh(skyGeo, skyMat);
scene.add(skyDome);

const abyssGeo = new THREE.PlaneGeometry(3600, 3600);
export const abyssMat = new THREE.MeshBasicMaterial({ color: 0x050816 });
abyssMat.userData.shared = true;
export const abyssPlane = new THREE.Mesh(abyssGeo, abyssMat);
abyssPlane.rotation.x = -Math.PI / 2;
abyssPlane.position.y = -48;
scene.add(abyssPlane);

export const worldGroup = new THREE.Group();
scene.add(worldGroup);

/**
 * Deduplicated, shared-safe GPU disposal helper:
 * - Never disposes Three.js internal Sprite geometry or shared materials/geometries/textures.
 * - Automatically disposes unshared textures (`map`, `emissiveMap`, `alphaMap`) to prevent VRAM leaks.
 */
export function disposeObject3D(obj) {
  if (!obj) return;
  const disposedGeos = new Set();
  const disposedMats = new Set();
  const disposedTex = new Set();

  const disposeMat = (m) => {
    if (!m || disposedMats.has(m) || m.userData?.shared) return;
    disposedMats.add(m);
    for (const key of ['map', 'emissiveMap', 'alphaMap']) {
      const tex = m[key];
      if (tex && !tex.userData?.shared && !disposedTex.has(tex)) {
        disposedTex.add(tex);
        tex.dispose();
      }
    }
    m.dispose();
  };

  obj.traverse((child) => {
    if (child.isInstancedMesh) {
      child.dispose();
    }
    if (child.geometry && !child.isSprite && !child.geometry.userData?.shared && !disposedGeos.has(child.geometry)) {
      disposedGeos.add(child.geometry);
      child.geometry.dispose();
    }
    if (child.material) {
      if (Array.isArray(child.material)) child.material.forEach(disposeMat);
      else disposeMat(child.material);
    }
  });
}
