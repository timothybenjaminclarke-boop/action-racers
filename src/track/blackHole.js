// Event Horizon singularity: a true-black core, a white-hot swirling accretion disk,
// a camera-facing photon ring (gravitational lensing look), a soft gravity glow and
// matter streams spiralling inward. Everything is additive and unlit, so it reads
// clearly against the dark sky. The disk stays inside 2.25 x coreRadius so it
// never touches the road that spirals around it (~96m out).
import * as THREE from 'three';

function canvasTex(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Disk texture is planar (RingGeometry UVs), so a centred radial gradient maps onto the ring
function makeDiskTexture(innerFrac) {
  return canvasTex(512, (g, s) => {
    const h = s / 2;
    const grad = g.createRadialGradient(h, h, h * innerFrac, h, h, h);
    grad.addColorStop(0, 'rgba(255,236,190,0.8)');
    grad.addColorStop(0.08, 'rgba(255,200,110,0.78)');
    grad.addColorStop(0.25, 'rgba(255,140,40,0.72)');
    grad.addColorStop(0.5, 'rgba(240,70,40,0.7)');
    grad.addColorStop(0.75, 'rgba(150,40,170,0.35)');
    grad.addColorStop(1, 'rgba(60,10,90,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, s, s);
    // Spiral streaks so the rotation is visible
    g.globalCompositeOperation = 'lighter';
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let k = 0; k < 140; k++) {
      const r = h * (innerFrac + rnd() * (0.95 - innerFrac));
      const a0 = rnd() * Math.PI * 2;
      const len = 0.4 + rnd() * 1.1;
      const near = 1 - (r / h - innerFrac) / (1 - innerFrac);
      g.strokeStyle = `rgba(255,${180 + Math.round(70 * near)},${120 + Math.round(120 * near)},${0.10 + near * 0.35})`;
      g.lineWidth = 1 + rnd() * 3 * near + 0.5;
      g.beginPath();
      g.arc(h, h, r, a0, a0 + len);
      g.stroke();
    }
  });
}

function makeRingSpriteTexture() {
  return canvasTex(256, (g, s) => {
    const h = s / 2;
    const grad = g.createRadialGradient(h, h, 0, h, h, h);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.72, 'rgba(0,0,0,0)');
    grad.addColorStop(0.8, 'rgba(255,190,90,0.55)');
    grad.addColorStop(0.845, 'rgba(255,255,235,1)');
    grad.addColorStop(0.88, 'rgba(255,170,60,0.75)');
    grad.addColorStop(0.95, 'rgba(200,60,160,0.2)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, s, s);
  });
}

function makeGlowTexture() {
  return canvasTex(256, (g, s) => {
    const h = s / 2;
    const grad = g.createRadialGradient(h, h, 0, h, h, h);
    grad.addColorStop(0, 'rgba(255,150,60,0.55)');
    grad.addColorStop(0.35, 'rgba(200,60,140,0.22)');
    grad.addColorStop(0.7, 'rgba(90,30,160,0.08)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, s, s);
  });
}

const STREAM_COUNT = 360;

export function buildBlackHoleVisual(position, coreRadius = 34) {
  const R = coreRadius * 0.72; // event horizon radius
  const diskInner = R * 1.25;
  const diskOuter = coreRadius * 2.2;
  const group = new THREE.Group();
  group.position.copy(position);

  // True-black core; renders before the additive layers so it hides the disk behind it
  const core = new THREE.Mesh(
    new THREE.SphereGeometry(R, 40, 28),
    new THREE.MeshBasicMaterial({ color: 0x000000, fog: false })
  );
  core.renderOrder = 1;
  group.add(core);

  const additive = (map, opacity = 1) => new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });

  // Accretion disk: two counter-layered disks spinning at different rates for depth
  const tilt = new THREE.Group();
  tilt.rotation.set(0.1, 0, 0.16);
  const diskTex = makeDiskTexture(diskInner / diskOuter);
  const diskGeo = new THREE.RingGeometry(diskInner, diskOuter, 128, 1);
  const diskA = new THREE.Mesh(diskGeo, additive(diskTex, 0.85));
  diskA.rotation.x = -Math.PI / 2;
  const diskB = new THREE.Mesh(diskGeo, additive(diskTex, 0.35));
  diskB.rotation.x = -Math.PI / 2;
  diskB.scale.setScalar(0.92);
  diskA.renderOrder = 2;
  diskB.renderOrder = 2;
  tilt.add(diskA, diskB);
  group.add(tilt);

  // Photon ring + lensed halo: sprites always face the camera, like light bent around the hole
  const ringMat = new THREE.SpriteMaterial({
    map: makeRingSpriteTexture(),
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    fog: false,
  });
  const photonRing = new THREE.Sprite(ringMat);
  photonRing.scale.setScalar(R * 2 / 0.8);
  photonRing.renderOrder = 3;
  group.add(photonRing);

  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: makeGlowTexture(),
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    opacity: 0.6,
    fog: false,
  }));
  glow.scale.setScalar(diskOuter * 3.2);
  glow.renderOrder = 0;
  group.add(glow);

  // Matter streams spiralling into the horizon
  const positions = new Float32Array(STREAM_COUNT * 3);
  const colors = new Float32Array(STREAM_COUNT * 3);
  const seeds = [];
  for (let i = 0; i < STREAM_COUNT; i++) {
    seeds.push({ t: Math.random(), a: Math.random() * Math.PI * 2, y: (Math.random() - 0.5) * 3 });
  }
  const streamGeo = new THREE.BufferGeometry();
  streamGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  streamGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const dotTex = canvasTex(64, (g, sz) => {
    const grad = g.createRadialGradient(sz / 2, sz / 2, 0, sz / 2, sz / 2, sz / 2);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.4, 'rgba(255,255,255,0.6)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, sz, sz);
  });
  const streams = new THREE.Points(streamGeo, new THREE.PointsMaterial({
    map: dotTex,
    fog: false,
    size: 2.2,
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  streams.frustumCulled = false;
  streams.renderOrder = 2;
  tilt.add(streams);

  const visual = {
    group, core, diskA, diskB, photonRing, glow, streams, seeds, R, diskInner, diskOuter, time: 0,
  };
  updateBlackHoleVisual(visual, 0);
  return visual;
}

const _hot = new THREE.Color(0xfff3c4);
const _cool = new THREE.Color(0xb02cff);
const _c = new THREE.Color();

export function updateBlackHoleVisual(v, dt) {
  if (!v) return;
  v.time += dt;
  // Inner matter orbits faster (Keplerian feel): inner disk layer spins quicker
  v.diskA.rotation.z -= dt * 0.55;
  v.diskB.rotation.z -= dt * 0.9;
  const pulse = 1 + Math.sin(v.time * 1.7) * 0.03;
  v.photonRing.scale.setScalar((v.R * 2 / 0.8) * pulse);
  v.glow.material.opacity = 0.55 + Math.sin(v.time * 0.9) * 0.08;

  const pos = v.streams.geometry.attributes.position.array;
  const col = v.streams.geometry.attributes.color.array;
  const span = v.diskOuter * 1.05 - v.R;
  for (let i = 0; i < v.seeds.length; i++) {
    const s = v.seeds[i];
    s.t += dt * (0.05 + 0.25 * s.t * s.t); // accelerates as it falls in
    if (s.t >= 1) { s.t = 0; s.a = Math.random() * Math.PI * 2; }
    const r = v.diskOuter * 1.05 - span * s.t;
    const ang = s.a + s.t * 7.5;
    pos[i * 3] = Math.cos(ang) * r;
    pos[i * 3 + 1] = s.y * (1 - s.t);
    pos[i * 3 + 2] = Math.sin(ang) * r;
    _c.copy(_cool).lerp(_hot, s.t);
    const fade = Math.min(1, s.t * 6) * (1 - Math.max(0, s.t - 0.92) / 0.08);
    col[i * 3] = _c.r * fade;
    col[i * 3 + 1] = _c.g * fade;
    col[i * 3 + 2] = _c.b * fade;
  }
  v.streams.geometry.attributes.position.needsUpdate = true;
  v.streams.geometry.attributes.color.needsUpdate = true;
}
