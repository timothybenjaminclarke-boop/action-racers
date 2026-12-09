import * as THREE from 'three';

function createThreeStepToonGradient() {
  const data = new Uint8Array([
    72, 72, 72, 255,
    168, 168, 168, 255,
    255, 255, 255, 255
  ]);
  const tex = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}
export const TOON_GRADIENT = createThreeStepToonGradient();

// Helper: draw newsprint grain speckles
let _grainPatternCache = null;
function getGrainCanvas() {
  if (_grainPatternCache) return _grainPatternCache;
  const gc = document.createElement('canvas');
  gc.width = 64;
  gc.height = 64;
  const gctx = gc.getContext('2d');
  for (let i = 0; i < 110; i++) {
    const x = Math.random() * 64;
    const y = Math.random() * 64;
    const v = Math.random() > 0.5 ? 255 : 0;
    gctx.fillStyle = `rgba(${v},${v},${v},1)`;
    gctx.fillRect(x, y, 2, 2);
  }
  _grainPatternCache = gc;
  return gc;
}

export function addNewsprintGrain(ctx, w, h, alpha = 0.06) {
  ctx.save();
  ctx.globalAlpha = alpha;
  const pat = ctx.createPattern(getGrainCanvas(), 'repeat');
  if (pat) {
    ctx.fillStyle = pat;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();
}

export function createRoadTexture() {
  const w = 512, h = 512;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');

  // Deep midnight asphalt base
  ctx.fillStyle = '#111834';
  ctx.fillRect(0, 0, w, h);

  // Subtle darker lane wear bands
  ctx.fillStyle = '#0c1228';
  ctx.fillRect(108, 0, 120, h);
  ctx.fillRect(284, 0, 120, h);

  // Visible Ben-Day halftone dots along road shoulders & subtle surface
  const dotSpacing = 12;
  for (let y = 0; y < h; y += dotSpacing) {
    const rowShift = ((y / dotSpacing) % 2) * (dotSpacing * 0.5);
    for (let x = 0; x < w; x += dotSpacing) {
      const nx = Math.abs((x / w) - 0.5) * 2; // 0 at center, 1 at edges
      // Shoulder neon-cyan halftone gradient
      if (nx > 0.62) {
        const r = 1.4 + (nx - 0.62) * 5.2;
        ctx.fillStyle = 'rgba(0, 229, 255, 0.34)';
        ctx.beginPath();
        ctx.arc(x + rowShift, y, r, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Subtle comic newsprint halftone dots across asphalt
        ctx.fillStyle = 'rgba(255, 244, 214, 0.08)';
        ctx.beginPath();
        ctx.arc(x + rowShift, y, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Outer crimson/cyan comic curbing
  ctx.fillStyle = '#05070f';
  ctx.fillRect(0, 0, 34, h);
  ctx.fillRect(w - 34, 0, 34, h);

  for (let y = 0; y < h; y += 64) {
    ctx.fillStyle = (y / 64) % 2 === 0 ? '#ff1744' : '#ffea00';
    ctx.fillRect(6, y, 18, 56);
    ctx.fillRect(w - 24, y, 18, 56);
  }

  // Neon cyan inner lane borders with ink trim
  ctx.fillStyle = '#05070f';
  ctx.fillRect(34, 0, 14, h);
  ctx.fillRect(w - 48, 0, 14, h);
  ctx.fillStyle = '#00e5ff';
  ctx.fillRect(37, 0, 8, h);
  ctx.fillRect(w - 45, 0, 8, h);

  // Center sun-burst yellow dashed highway stripe with heavy black comic outline
  for (let y = 24; y < h; y += 128) {
    ctx.fillStyle = '#05070f';
    ctx.fillRect(w / 2 - 11, y - 4, 22, 76);
    ctx.fillStyle = '#ffea00';
    ctx.fillRect(w / 2 - 6, y, 12, 68);
  }

  // Horizontal highway expansion ink seams
  ctx.fillStyle = 'rgba(5, 7, 15, 0.65)';
  ctx.fillRect(34, 0, w - 68, 5);
  ctx.fillRect(34, h / 2, w - 68, 4);

  addNewsprintGrain(ctx, w, h, 0.05);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 56);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Metropolis at Midnight Sky Dome texture with massive Ben-Day halftone gradient & stylized moon
export function createSkyTexture() {
  const w = 1024, h = 512;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');

  // Deep midnight ink to vibrant neon comic horizon gradient
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, '#050816');
  grad.addColorStop(0.32, '#090d1e');
  grad.addColorStop(0.50, '#131d47');
  grad.addColorStop(0.60, '#2c1045');
  grad.addColorStop(0.67, '#68113f');
  grad.addColorStop(0.73, '#006e8a');
  grad.addColorStop(0.84, '#090d1e');
  grad.addColorStop(1.0, '#05070f');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Large stylized comic Ben-Day halftone dot bands in the mid-sky
  const step = 14;
  for (let y = 135; y < 380; y += step) {
    const t = (y - 135) / (380 - 135);
    const radius = Math.sin(t * Math.PI) * 4.4;
    if (radius < 0.8) continue;
    const shift = ((y / step) % 2) * (step * 0.5);
    ctx.fillStyle = y > 265 ? 'rgba(0, 229, 255, 0.22)' : 'rgba(255, 23, 68, 0.20)';
    for (let x = 0; x < w; x += step) {
      ctx.beginPath();
      ctx.arc(x + shift, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Stylized comic-book stars & 4-point sparkles
  for (let i = 0; i < 160; i++) {
    const x = Math.random() * w;
    const y = Math.random() * (h * 0.52);
    const s = Math.random() * 2.2 + 0.8;
    ctx.fillStyle = i % 5 === 0 ? '#00e5ff' : (i % 7 === 0 ? '#ffea00' : '#fff4d6');
    ctx.beginPath();
    ctx.arc(x, y, s, 0, Math.PI * 2);
    ctx.fill();
    if (i % 14 === 0) {
      ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x - 7, y); ctx.lineTo(x + 7, y);
      ctx.moveTo(x, y - 7); ctx.lineTo(x, y + 7);
      ctx.stroke();
    }
  }

  // Dramatic giant Golden Age comic moon with ink outline & halftone craters
  const mx = w * 0.24, my = h * 0.29, mr = 46;
  ctx.save();
  const moonGlow = ctx.createRadialGradient(mx, my, mr * 0.6, mx, my, mr * 2.3);
  moonGlow.addColorStop(0, 'rgba(255, 244, 214, 0.45)');
  moonGlow.addColorStop(0.5, 'rgba(0, 229, 255, 0.16)');
  moonGlow.addColorStop(1, 'rgba(0, 229, 255, 0)');
  ctx.fillStyle = moonGlow;
  ctx.beginPath();
  ctx.arc(mx, my, mr * 2.3, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#fff4d6';
  ctx.strokeStyle = '#05070f';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(mx, my, mr, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Halftone crescent shading on moon
  ctx.clip();
  ctx.fillStyle = 'rgba(255, 234, 0, 0.45)';
  for (let y = my - mr; y <= my + mr; y += 8) {
    for (let x = mx - mr; x <= mx + mr; x += 8) {
      if ((x - (mx - 12)) > 0) {
        ctx.beginPath();
        ctx.arc(x, y, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();

  addNewsprintGrain(ctx, w, h, 0.04);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Art Deco skyscraper facade textures with Ben-Day halftone shadows & glowing windows
export function createBuildingTextures() {
  const themes = [
    { base: '#121b3d', shadow: '#090e24', winA: '#ffea00', winB: '#fff4d6', trim: '#00e5ff' },
    { base: '#191438', shadow: '#0b0820', winA: '#00e5ff', winB: '#fff4d6', trim: '#ff1744' },
    { base: '#10223b', shadow: '#071122', winA: '#ffea00', winB: '#ff5277', trim: '#ffea00' },
    { base: '#1e1330', shadow: '#0d0718', winA: '#fff4d6', winB: '#00e5ff', trim: '#ffea00' }
  ];

  return themes.map((th) => {
    const w = 256, h = 512;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');

    ctx.fillStyle = th.base;
    ctx.fillRect(0, 0, w, h);

    // Diagonal comic Ben-Day halftone shadow across half the facade
    ctx.fillStyle = th.shadow;
    for (let y = 0; y < h; y += 10) {
      for (let x = 0; x < w; x += 10) {
        if (x > w * 0.48 - (y * 0.14)) {
          ctx.beginPath();
          ctx.arc(x + ((y / 10) % 2) * 5, y, 3.1, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Art Deco vertical ink fluting ribs
    ctx.fillStyle = '#05070f';
    for (let x = 0; x < w; x += 64) {
      ctx.fillRect(x, 0, 7, h);
    }
    ctx.fillRect(w - 7, 0, 7, h);

    // Illuminated Art Deco window slots
    const cols = 8;
    const rows = 20;
    const padX = 12, padY = 12;
    const cellW = (w - padX * 2) / cols;
    const cellH = (h - padY * 2) / rows;
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        const wx = padX + col * cellW + 4;
        const wy = padY + r * cellH + 4;
        const ww = cellW - 8;
        const wh = cellH - 8;
        const lit = Math.random();
        ctx.fillStyle = '#05070f';
        ctx.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);
        if (lit > 0.36) {
          ctx.fillStyle = lit > 0.72 ? th.winA : th.winB;
        } else {
          ctx.fillStyle = '#0d1530';
        }
        ctx.fillRect(wx, wy, ww, wh);
      }
    }

    // Art Deco neon horizontal cornice bands
    ctx.fillStyle = '#05070f';
    ctx.fillRect(0, 0, w, 14);
    ctx.fillRect(0, h / 2 - 7, w, 14);
    ctx.fillStyle = th.trim;
    ctx.fillRect(0, 3, w, 7);
    ctx.fillRect(0, h / 2 - 3, w, 6);

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  });
}

// Glowing yellow-and-red chevron boost pad texture
export function createBoostPadTexture() {
  const w = 256, h = 512;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#090d1e';
  ctx.fillRect(0, 0, w, h);

  // Thick comic ink frame
  ctx.strokeStyle = '#05070f';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, w - 14, h - 14);

  // Repeating forward-pointing yellow & crimson chevrons
  for (let i = -1; i < 6; i++) {
    const y = i * 96;
    // Crimson outer chevron
    ctx.fillStyle = '#ff1744';
    ctx.strokeStyle = '#05070f';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(24, y + 84);
    ctx.lineTo(w / 2, y + 18);
    ctx.lineTo(w - 24, y + 84);
    ctx.lineTo(w - 24, y + 124);
    ctx.lineTo(w / 2, y + 58);
    ctx.lineTo(24, y + 124);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Sun-burst yellow inner chevron highlight
    ctx.fillStyle = '#ffea00';
    ctx.beginPath();
    ctx.moveTo(46, y + 84);
    ctx.lineTo(w / 2, y + 36);
    ctx.lineTo(w - 46, y + 84);
    ctx.lineTo(w - 46, y + 104);
    ctx.lineTo(w / 2, y + 56);
    ctx.lineTo(46, y + 104);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Start/Finish Comic Banner Texture (supports custom course title)
export function createStartBannerTexture(titleText = 'METROPOLIS GRAND PRIX') {
  const w = 1024, h = 256;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#ffea00';
  ctx.fillRect(0, 0, w, h);

  // Checkered strips top & bottom
  const sq = 32;
  for (let x = 0; x < w; x += sq) {
    const odd = (x / sq) % 2 === 0;
    ctx.fillStyle = odd ? '#05070f' : '#fff4d6';
    ctx.fillRect(x, 0, sq, 34);
    ctx.fillStyle = odd ? '#fff4d6' : '#05070f';
    ctx.fillRect(x, h - 34, sq, 34);
  }

  // Halftone dots behind banner text
  ctx.fillStyle = 'rgba(255, 23, 68, 0.22)';
  for (let y = 40; y < h - 40; y += 12) {
    for (let x = 0; x < w; x += 12) {
      ctx.beginPath();
      ctx.arc(x + ((y / 12) % 2) * 6, y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Thick comic ink borders
  ctx.strokeStyle = '#05070f';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 34, w - 10, h - 68);

  // Bold comic title
  const fSize = titleText.length > 22 ? 84 : 102;
  ctx.font = `italic 900 ${fSize}px Impact, "Arial Black", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 16;
  ctx.strokeStyle = '#05070f';
  ctx.strokeText(titleText, w / 2 + 6, h / 2 + 6);
  ctx.fillStyle = '#ff1744';
  ctx.fillText(titleText, w / 2, h / 2);
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#05070f';
  ctx.strokeText(titleText, w / 2, h / 2);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Course 2 Fortress of Solitude Crystalline Road Texture (with halftone ice reflections & hazard curbs)
export function createFortressRoadTexture() {
  const w = 512, h = 512;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#0d1e3e';
  ctx.fillRect(0, 0, w, h);

  // Crystalline icy lane bands
  ctx.fillStyle = '#132a54';
  ctx.fillRect(92, 0, 140, h);
  ctx.fillRect(280, 0, 140, h);

  // Ben-Day halftone diamond reflections across crystalline highway
  const step = 12;
  for (let y = 0; y < h; y += step) {
    const shift = ((y / step) % 2) * 6;
    for (let x = 0; x < w; x += step) {
      const nx = Math.abs((x / w) - 0.5) * 2;
      if (nx > 0.56) {
        ctx.fillStyle = 'rgba(0, 229, 255, 0.42)';
        ctx.beginPath();
        ctx.arc(x + shift, y, 1.8 + (nx - 0.56) * 4.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = 'rgba(130, 240, 255, 0.14)';
        ctx.beginPath();
        ctx.arc(x + shift, y, 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Bold comic yellow/black hazard edge curbing (clear visual warning near drop-offs!)
  ctx.fillStyle = '#05070f';
  ctx.fillRect(0, 0, 36, h);
  ctx.fillRect(w - 36, 0, 36, h);
  for (let y = 0; y < h; y += 48) {
    ctx.fillStyle = (y / 48) % 2 === 0 ? '#ffea00' : '#ff1744';
    ctx.fillRect(5, y, 22, 36);
    ctx.fillRect(w - 27, y, 22, 36);
  }

  // Glowing cyan inner edge strip
  ctx.fillStyle = '#00e5ff';
  ctx.fillRect(36, 0, 9, h);
  ctx.fillRect(w - 45, 0, 9, h);

  // Bold comic center line
  for (let y = 20; y < h; y += 128) {
    ctx.fillStyle = '#05070f';
    ctx.fillRect(w / 2 - 11, y - 4, 22, 74);
    ctx.fillStyle = '#fff4d6';
    ctx.fillRect(w / 2 - 6, y, 12, 66);
  }

  // Crystalline geometric ink seams
  ctx.strokeStyle = 'rgba(5, 7, 15, 0.6)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(36, 128); ctx.lineTo(w - 36, 128);
  ctx.moveTo(36, 384); ctx.lineTo(w - 36, 384);
  ctx.stroke();

  addNewsprintGrain(ctx, w, h, 0.045);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 86);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Course 2 Fortress of Solitude Sky Dome (Arctic Aurora + Red Sun of Krypton + Ben-Day Halftones)
export function createFortressSkyTexture() {
  const w = 1024, h = 512;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, '#040819');
  grad.addColorStop(0.28, '#081433');
  grad.addColorStop(0.46, '#0a2b4f');
  grad.addColorStop(0.58, '#00566b');
  grad.addColorStop(0.67, '#29104a');
  grad.addColorStop(0.75, '#072a2a');
  grad.addColorStop(1.0, '#040812');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Sweeping comic-book Neon Aurora Borealis ribbons!
  const auroraColors = ['rgba(0, 229, 255, 0.34)', 'rgba(0, 230, 118, 0.28)', 'rgba(255, 23, 68, 0.22)'];
  auroraColors.forEach((col, ai) => {
    ctx.save();
    ctx.strokeStyle = col;
    ctx.lineWidth = 28 - ai * 4;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 24) {
      const y = 145 + ai * 26 + Math.sin((x / w) * Math.PI * 4 + ai * 1.4) * 32;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
  });

  // Comic Ben-Day halftone gradient bands across sky
  const step = 14;
  for (let y = 120; y < 380; y += step) {
    const t = (y - 120) / 260;
    const r = Math.sin(t * Math.PI) * 4.2;
    if (r < 0.8) continue;
    const shift = ((y / step) % 2) * 7;
    ctx.fillStyle = y > 260 ? 'rgba(0, 230, 118, 0.22)' : 'rgba(0, 229, 255, 0.22)';
    for (let x = 0; x < w; x += step) {
      ctx.beginPath();
      ctx.arc(x + shift, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Comic stars
  for (let i = 0; i < 180; i++) {
    const x = Math.random() * w;
    const y = Math.random() * (h * 0.54);
    ctx.fillStyle = i % 4 === 0 ? '#00e5ff' : (i % 6 === 0 ? '#ffea00' : '#fff4d6');
    ctx.beginPath();
    ctx.arc(x, y, Math.random() * 2.1 + 0.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // Giant Silver-Age Crimson Sun of Krypton with heavy black ink outline & golden ring!
  const sx = w * 0.72, sy = h * 0.31, sr = 54;
  ctx.save();
  const sunGlow = ctx.createRadialGradient(sx, sy, sr * 0.5, sx, sy, sr * 2.4);
  sunGlow.addColorStop(0, 'rgba(255, 23, 68, 0.55)');
  sunGlow.addColorStop(0.5, 'rgba(255, 234, 0, 0.2)');
  sunGlow.addColorStop(1, 'rgba(255, 23, 68, 0)');
  ctx.fillStyle = sunGlow;
  ctx.beginPath();
  ctx.arc(sx, sy, sr * 2.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ff1744';
  ctx.strokeStyle = '#05070f';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(sx, sy, sr, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Halftone shading inside Krypton sun
  ctx.clip();
  ctx.fillStyle = 'rgba(255, 234, 0, 0.52)';
  for (let y = sy - sr; y <= sy + sr; y += 9) {
    for (let x = sx - sr; x <= sx + sr; x += 9) {
      if (y < sy + 12) {
        ctx.beginPath();
        ctx.arc(x, y, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();

  // Stylized Comic Ring around the planet
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(-0.24);
  ctx.strokeStyle = '#05070f';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.ellipse(0, 0, sr * 1.9, sr * 0.34, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#ffea00';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.ellipse(0, 0, sr * 1.9, sr * 0.34, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  addNewsprintGrain(ctx, w, h, 0.04);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Comic Split-Track Fork Arrow Sign Texture ("◄ SPLIT TRACK ►")
export function createSplitSignTexture() {
  const w = 512, h = 256;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#ffea00';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#05070f';
  ctx.lineWidth = 16;
  ctx.strokeRect(8, 8, w - 16, h - 16);

  // Halftone accents
  ctx.fillStyle = 'rgba(255, 23, 68, 0.25)';
  for (let y = 24; y < h - 24; y += 14) {
    for (let x = 24; x < w - 24; x += 14) {
      ctx.beginPath();
      ctx.arc(x + ((y / 14) % 2) * 7, y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.font = 'italic 900 72px Impact, "Arial Black", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 12;
  ctx.strokeStyle = '#05070f';
  ctx.strokeText('◄ SPLIT ►', w / 2 + 4, 98);
  ctx.fillStyle = '#ff1744';
  ctx.fillText('◄ SPLIT ►', w / 2, 94);
  ctx.lineWidth = 4;
  ctx.strokeText('◄ SPLIT ►', w / 2, 94);

  ctx.font = '900 44px Impact, "Arial Black", sans-serif';
  ctx.fillStyle = '#05070f';
  ctx.fillText('PICK A LANE!', w / 2, 186);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Procedural Kirby Krackle energy orb texture (black ink core + bright neon ring + micro ink dots)
export function createKirbyKrackleTexture(colorHex) {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s; c.height = s;
  const ctx = c.getContext('2d');
  const cx = s / 2, cy = s / 2;

  // Outer glowing neon halo
  const g = ctx.createRadialGradient(cx, cy, 18, cx, cy, 60);
  g.addColorStop(0, colorHex);
  g.addColorStop(0.55, colorHex);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, 60, 0, Math.PI * 2);
  ctx.fill();

  // Solid Kirby black ink central orb
  ctx.fillStyle = '#05070f';
  ctx.beginPath();
  ctx.arc(cx, cy, 24, 0, Math.PI * 2);
  ctx.fill();

  // Satellite Kirby Krackle black ink dots orbiting core
  const dots = [
    [24, -18, 9], [-26, -12, 7], [16, 26, 8],
    [-18, 22, 10], [0, -32, 6], [30, 8, 6], [-28, 6, 5]
  ];
  for (const [dx, dy, r] of dots) {
    ctx.fillStyle = '#05070f';
    ctx.beginPath();
    ctx.arc(cx + dx, cy + dy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Procedural Comic Starburst Onomatopoeia Sprite Texture Cache
const BUBBLE_CACHE_MAX = 24;
export const bubbleTextureCache = new Map();
export function getComicBubbleTexture(word, style = 'action') {
  const key = `${word}_${style}`;
  if (bubbleTextureCache.has(key)) {
    const hit = bubbleTextureCache.get(key);
    bubbleTextureCache.delete(key);
    bubbleTextureCache.set(key, hit);
    return hit;
  }

  const w = 512, h = 256;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  const cx = w / 2, cy = h / 2;

  const styles = {
    action: { bg: '#ffea00', bg2: '#ff9100', text: '#ff1744', dots: 'rgba(255,23,68,0.28)' },
    boost:  { bg: '#00e5ff', bg2: '#ffea00', text: '#ff1744', dots: 'rgba(5,7,15,0.20)' },
    impact: { bg: '#ff1744', bg2: '#ffea00', text: '#ffea00', dots: 'rgba(5,7,15,0.25)' },
    drift:  { bg: '#fff4d6', bg2: '#ffea00', text: '#ff1744', dots: 'rgba(0,229,255,0.34)' }
  };
  const st = styles[style] || styles.action;

  // Jagged comic starburst polygon
  const spikes = 16;
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const angle = (i / (spikes * 2)) * Math.PI * 2;
    const isOuter = i % 2 === 0;
    const rx = isOuter ? 236 : 168;
    const ry = isOuter ? 114 : 74;
    const jitter = isOuter ? ((i * 37) % 15) - 7 : 0;
    const x = cx + Math.cos(angle) * (rx + jitter);
    const y = cy + Math.sin(angle) * (ry + jitter * 0.5);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();

  const grad = ctx.createRadialGradient(cx, cy, 18, cx, cy, 220);
  grad.addColorStop(0, st.bg);
  grad.addColorStop(1, st.bg2);
  ctx.fillStyle = grad;
  ctx.fill();

  // Halftone dots inside starburst
  ctx.save();
  ctx.clip();
  ctx.fillStyle = st.dots;
  for (let y = 16; y < h; y += 11) {
    for (let x = 16; x < w; x += 11) {
      ctx.beginPath();
      ctx.arc(x + ((y / 11) % 2) * 5, y, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  // Heavy black comic ink outline on starburst
  ctx.lineWidth = 11;
  ctx.lineJoin = 'miter';
  ctx.strokeStyle = '#05070f';
  ctx.stroke();
  ctx.restore();

  // Bold comic block letters with heavy drop-shadow
  ctx.save();
  ctx.translate(cx, cy + 4);
  ctx.rotate(-0.06);
  const fontSize = word.length > 7 ? 74 : 88;
  ctx.font = `italic 900 ${fontSize}px Impact, "Arial Black", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Hard comic drop shadow
  ctx.fillStyle = '#05070f';
  ctx.fillText(word, 7, 8);

  // Thick black ink stroke
  ctx.lineWidth = 14;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#05070f';
  ctx.strokeText(word, 0, 0);

  // Main vibrant fill
  ctx.fillStyle = st.text;
  ctx.fillText(word, 0, 0);

  // Crisp cream top specular highlight
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#fff4d6';
  ctx.strokeText(word, -1.5, -1.5);
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.shared = true;
  if (bubbleTextureCache.size >= BUBBLE_CACHE_MAX) {
    const oldestKey = bubbleTextureCache.keys().next().value;
    const oldestTex = bubbleTextureCache.get(oldestKey);
    bubbleTextureCache.delete(oldestKey);
    if (oldestTex) oldestTex.dispose();
  }
  bubbleTextureCache.set(key, tex);
  return tex;
}


export function createSkylineSkyTexture() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0.0, '#070b24');
  g.addColorStop(0.32, '#11225c');
  g.addColorStop(0.55, '#1b3e82');
  g.addColorStop(0.73, '#d9385a');
  g.addColorStop(0.86, '#ff9d2e');
  g.addColorStop(1.0, '#120b24');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1024, 512);

  // Golden Age Ben-Day comic sky halftone dots
  ctx.fillStyle = 'rgba(255, 234, 0, 0.16)';
  for (let y = 180; y < 440; y += 14) {
    const rad = 1.2 + Math.sin(((y - 180) / 260) * Math.PI) * 2.6;
    for (let x = (y % 28 === 0 ? 0 : 7); x < 1024; x += 14) {
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Dramatic golden sun-burst on the skyline horizon
  const sunX = 760, sunY = 330;
  const sg = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 130);
  sg.addColorStop(0, 'rgba(255, 248, 200, 0.95)');
  sg.addColorStop(0.38, 'rgba(255, 210, 40, 0.6)');
  sg.addColorStop(1, 'rgba(255, 23, 68, 0)');
  ctx.fillStyle = sg;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 130, 0, Math.PI * 2);
  ctx.fill();

  // Comic stars in upper zenith
  ctx.fillStyle = '#fff4d6';
  for (let i = 0; i < 120; i++) {
    const sx = (i * 197.3) % 1024;
    const sy = (i * 83.7) % 210;
    ctx.fillRect(sx, sy, (i % 3) + 1.5, (i % 3) + 1.5);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSkylineRoadTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#151c38';
  ctx.fillRect(0, 0, 512, 512);

  // Visible Ben-Day halftone texture across asphalt
  ctx.fillStyle = 'rgba(0, 229, 255, 0.13)';
  for (let y = 0; y < 512; y += 16) {
    for (let x = (y % 32 === 0 ? 0 : 8); x < 512; x += 16) {
      ctx.beginPath();
      ctx.arc(x, y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Bold Art Deco golden-yellow outer shoulder lines + ink borders
  ctx.fillStyle = '#05070f';
  ctx.fillRect(0, 0, 28, 512);
  ctx.fillRect(484, 0, 28, 512);
  ctx.fillStyle = '#ffea00';
  ctx.fillRect(28, 0, 14, 512);
  ctx.fillRect(470, 0, 14, 512);
  ctx.fillStyle = '#00e5ff';
  ctx.fillRect(50, 0, 6, 512);
  ctx.fillRect(456, 0, 6, 512);

  // Center racing dashes
  ctx.fillStyle = '#ff1744';
  for (let y = 18; y < 512; y += 84) {
    ctx.fillRect(249, y, 14, 46);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 56);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Issue #5 Outer Space Sky, Cosmic Star-Road & Portal Label Procedural Textures
export function createSpaceSkyTexture() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0.0, '#02030d');
  g.addColorStop(0.38, '#080c28');
  g.addColorStop(0.65, '#190a3b');
  g.addColorStop(0.85, '#071430');
  g.addColorStop(1.0, '#020208');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1024, 512);

  // Vibrant Kirby Cosmic Nebula clouds
  const nebulae = [
    { x: 240, y: 195, r: 190, c0: 'rgba(0, 229, 255, 0.34)', c1: 'rgba(0, 229, 255, 0)' },
    { x: 640, y: 240, r: 220, c0: 'rgba(255, 0, 168, 0.32)', c1: 'rgba(255, 0, 168, 0)' },
    { x: 860, y: 165, r: 155, c0: 'rgba(255, 234, 0, 0.25)', c1: 'rgba(255, 234, 0, 0)' }
  ];
  nebulae.forEach((n) => {
    const ng = ctx.createRadialGradient(n.x, n.y, 12, n.x, n.y, n.r);
    ng.addColorStop(0, n.c0);
    ng.addColorStop(1, n.c1);
    ctx.fillStyle = ng;
    ctx.beginPath();
    ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
    ctx.fill();
  });

  // Ben-Day cosmic halftone stardust band
  ctx.fillStyle = 'rgba(0, 229, 255, 0.16)';
  for (let y = 120; y < 380; y += 16) {
    for (let x = (y % 32 === 0 ? 0 : 8); x < 1024; x += 16) {
      ctx.beginPath();
      ctx.arc(x, y, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Crisp starfield & comic 4-point star flares
  for (let i = 0; i < 360; i++) {
    const sx = (i * 211.7) % 1024;
    const sy = (i * 97.3) % 512;
    const sz = (i % 7 === 0) ? 3.2 : ((i % 3 === 0) ? 2.0 : 1.2);
    ctx.fillStyle = i % 9 === 0 ? '#ffea00' : (i % 5 === 0 ? '#00e5ff' : '#fff4d6');
    ctx.fillRect(sx, sy, sz, sz);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSpaceRoadTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0c1029';
  ctx.fillRect(0, 0, 512, 512);

  // Cosmic Ben-Day halftone grid dots
  ctx.fillStyle = 'rgba(255, 0, 168, 0.15)';
  for (let y = 0; y < 512; y += 16) {
    for (let x = (y % 32 === 0 ? 0 : 8); x < 512; x += 16) {
      ctx.beginPath();
      ctx.arc(x, y, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Ink border + glowing Cyan/Gold star-highway edge rails
  ctx.fillStyle = '#05070f';
  ctx.fillRect(0, 0, 26, 512);
  ctx.fillRect(486, 0, 26, 512);
  ctx.fillStyle = '#00e5ff';
  ctx.fillRect(26, 0, 14, 512);
  ctx.fillRect(472, 0, 14, 512);
  ctx.fillStyle = '#ffea00';
  ctx.fillRect(48, 0, 6, 512);
  ctx.fillRect(458, 0, 6, 512);

  // Center cosmic dashes
  ctx.fillStyle = '#ff00a8';
  for (let y = 18; y < 512; y += 84) {
    ctx.fillRect(249, y, 14, 46);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 14);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createPortalLabelTexture(text, bgHex = '#00e5ff', fgHex = '#05070f') {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = '#05070f';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, 498, 114);
  ctx.font = '900 44px Impact, "Arial Black", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = fgHex;
  ctx.fillText(text, 256, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Parameterized Comic Halftone Sky & Road Texture Factory for all 7 New Superhero Themes!
export function createThemedSkyTexture(stops, dotColor, glowSpec, starColor = '#fff4d6') {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  stops.forEach(([pos, col]) => g.addColorStop(pos, col));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1024, 512);

  if (glowSpec) {
    const rg = ctx.createRadialGradient(glowSpec.x, glowSpec.y, 12, glowSpec.x, glowSpec.y, glowSpec.r);
    rg.addColorStop(0, glowSpec.c0 || glowSpec.core || glowSpec.color || 'rgba(255,255,255,0.5)');
    rg.addColorStop(0.45, glowSpec.c1 || glowSpec.color || 'rgba(255,255,255,0.2)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(glowSpec.x, glowSpec.y, glowSpec.r, 0, Math.PI * 2);
    ctx.fill();
    if (glowSpec.core && glowSpec.coreR) {
      ctx.fillStyle = glowSpec.core;
      ctx.beginPath();
      ctx.arc(glowSpec.x, glowSpec.y, glowSpec.coreR, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.fillStyle = dotColor;
  for (let y = 140; y < 410; y += 16) {
    const rad = 1.2 + Math.sin(((y - 140) / 270) * Math.PI) * 2.5;
    for (let x = (y % 32 === 0 ? 0 : 8); x < 1024; x += 16) {
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.fillStyle = starColor;
  for (let i = 0; i < 180; i++) {
    const sx = (i * 197.3) % 1024;
    const sy = (i * 89.1) % 240;
    const sz = (i % 6 === 0) ? 2.8 : 1.5;
    ctx.fillRect(sx, sy, sz, sz);
  }

  addNewsprintGrain(ctx, 1024, 512, 0.04);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createThemedRoadTexture(baseHex, dotRgba, edgeHex, innerHex, dashHex, repeatT = 72) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 512);

  ctx.fillStyle = dotRgba;
  for (let y = 0; y < 512; y += 16) {
    for (let x = (y % 32 === 0 ? 0 : 8); x < 512; x += 16) {
      ctx.beginPath();
      ctx.arc(x, y, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.fillStyle = '#05070f';
  ctx.fillRect(0, 0, 26, 512);
  ctx.fillRect(486, 0, 26, 512);
  ctx.fillStyle = edgeHex;
  ctx.fillRect(26, 0, 14, 512);
  ctx.fillRect(472, 0, 14, 512);
  ctx.fillStyle = innerHex;
  ctx.fillRect(48, 0, 6, 512);
  ctx.fillRect(458, 0, 6, 512);

  ctx.fillStyle = dashHex;
  for (let y = 18; y < 512; y += 84) {
    ctx.fillRect(249, y, 14, 46);
  }

  addNewsprintGrain(ctx, 512, 512, 0.04);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, repeatT);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Checkered Finish Line Strip Texture
export function createCheckeredStripTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d');
  const sq = 32;
  for (let y = 0; y < 128; y += sq) {
    for (let x = 0; x < 512; x += sq) {
      ctx.fillStyle = ((x / sq + y / sq) % 2 === 0) ? '#fff4d6' : '#05070f';
      ctx.fillRect(x, y, sq, sq);
    }
  }
  ctx.strokeStyle = '#ffea00';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 504, 120);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Sky & Road Texture Map (all 12 Superhero Themes!)

export function createItemCubeTexture() {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = s; c.height = s;
  const ctx = c.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, s, s);
  grad.addColorStop(0, '#ffea00');
  grad.addColorStop(0.5, '#00e5ff');
  grad.addColorStop(1, '#ff1744');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, s, s);

  // Halftone dots
  ctx.fillStyle = 'rgba(5, 7, 15, 0.22)';
  for (let y = 12; y < s; y += 16) {
    for (let x = 12; x < s; x += 16) {
      ctx.beginPath();
      ctx.arc(x + ((y / 16) % 2) * 8, y, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Heavy comic border
  ctx.strokeStyle = '#05070f';
  ctx.lineWidth = 22;
  ctx.strokeRect(11, 11, s - 22, s - 22);

  // Bold comic "?" superhero emblem
  ctx.font = 'italic 900 165px Impact, "Arial Black", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#05070f';
  ctx.fillText('?', s / 2 + 8, s / 2 + 12);
  ctx.lineWidth = 16;
  ctx.strokeStyle = '#05070f';
  ctx.strokeText('?', s / 2, s / 2 + 4);
  ctx.fillStyle = '#fff4d6';
  ctx.fillText('?', s / 2, s / 2 + 4);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Course 3 Phantom Zone Nexus Road Texture (Kirby-tech violet/obsidian + magenta/emerald circuits)
export function createPhantomRoadTexture() {
  const w = 512, h = 512;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#130829';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#1c0d3d';
  ctx.fillRect(88, 0, 146, h);
  ctx.fillRect(278, 0, 146, h);

  // Ben-Day cosmic magenta & emerald halftone dots
  const step = 12;
  for (let y = 0; y < h; y += step) {
    const shift = ((y / step) % 2) * 6;
    for (let x = 0; x < w; x += step) {
      const nx = Math.abs((x / w) - 0.5) * 2;
      if (nx > 0.54) {
        ctx.fillStyle = 'rgba(255, 0, 168, 0.42)';
        ctx.beginPath();
        ctx.arc(x + shift, y, 1.8 + (nx - 0.54) * 4.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = 'rgba(0, 230, 118, 0.16)';
        ctx.beginPath();
        ctx.arc(x + shift, y, 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Kirby-tech geometric edge curbing (black ink + neon emerald & gold blocks)
  ctx.fillStyle = '#05070f';
  ctx.fillRect(0, 0, 36, h);
  ctx.fillRect(w - 36, 0, 36, h);
  for (let y = 0; y < h; y += 48) {
    ctx.fillStyle = (y / 48) % 2 === 0 ? '#ff00a8' : '#00e676';
    ctx.fillRect(5, y, 22, 36);
    ctx.fillRect(w - 27, y, 22, 36);
  }

  ctx.fillStyle = '#ffea00';
  ctx.fillRect(36, 0, 8, h);
  ctx.fillRect(w - 44, 0, 8, h);

  // Glowing Kirby-tech diamond center chevrons
  for (let y = 32; y < h; y += 128) {
    ctx.fillStyle = '#05070f';
    ctx.beginPath();
    ctx.moveTo(w / 2, y - 22);
    ctx.lineTo(w / 2 + 18, y + 18);
    ctx.lineTo(w / 2, y + 54);
    ctx.lineTo(w / 2 - 18, y + 18);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#00e676';
    ctx.beginPath();
    ctx.moveTo(w / 2, y - 12);
    ctx.lineTo(w / 2 + 11, y + 18);
    ctx.lineTo(w / 2, y + 44);
    ctx.lineTo(w / 2 - 11, y + 18);
    ctx.closePath();
    ctx.fill();
  }

  addNewsprintGrain(ctx, w, h, 0.05);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 102);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Course 3 Phantom Zone Sky Dome (Kirby Cosmic Vortex + Halftone Nebula + Dimensional Rings)
export function createPhantomSkyTexture() {
  const w = 1024, h = 512;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, '#070214');
  grad.addColorStop(0.30, '#160636');
  grad.addColorStop(0.50, '#360854');
  grad.addColorStop(0.63, '#6e055a');
  grad.addColorStop(0.72, '#09453d');
  grad.addColorStop(0.84, '#0c0424');
  grad.addColorStop(1.0, '#04010c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Swirling Phantom Zone dimensional ribbons
  const waves = [
    { col: 'rgba(255, 0, 168, 0.32)', y0: 140, amp: 36, lw: 24 },
    { col: 'rgba(0, 230, 118, 0.25)', y0: 185, amp: 28, lw: 18 },
    { col: 'rgba(255, 234, 0, 0.22)', y0: 230, amp: 22, lw: 12 }
  ];
  waves.forEach((wv, idx) => {
    ctx.strokeStyle = wv.col;
    ctx.lineWidth = wv.lw;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 20) {
      const y = wv.y0 + Math.sin((x / w) * Math.PI * 6 + idx * 1.9) * wv.amp;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  });

  // Comic Ben-Day Halftone bands
  const step = 14;
  for (let y = 110; y < 385; y += step) {
    const t = (y - 110) / 275;
    const r = Math.sin(t * Math.PI) * 4.5;
    if (r < 0.8) continue;
    const shift = ((y / step) % 2) * 7;
    ctx.fillStyle = y > 250 ? 'rgba(0, 230, 118, 0.22)' : 'rgba(255, 0, 168, 0.24)';
    for (let x = 0; x < w; x += step) {
      ctx.beginPath();
      ctx.arc(x + shift, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Giant Phantom Zone Dimensional Eye / Vortex Portal in sky!
  const vx = w * 0.42, vy = h * 0.29;
  for (let ring = 5; ring >= 1; ring--) {
    ctx.beginPath();
    ctx.arc(vx, vy, ring * 18, 0, Math.PI * 2);
    ctx.fillStyle = ring % 2 === 0 ? '#ff00a8' : (ring === 1 ? '#ffea00' : '#0b041c');
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#05070f';
    ctx.stroke();
  }

  // Kirby Krackle cosmic star clusters
  for (let i = 0; i < 190; i++) {
    const x = Math.random() * w;
    const y = Math.random() * (h * 0.56);
    ctx.fillStyle = i % 3 === 0 ? '#ff00a8' : (i % 5 === 0 ? '#00e676' : '#ffea00');
    ctx.beginPath();
    ctx.arc(x, y, Math.random() * 2.4 + 0.8, 0, Math.PI * 2);
    ctx.fill();
  }

  addNewsprintGrain(ctx, w, h, 0.045);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}



export function markShared(tex) {
  if (tex) tex.userData.shared = true;
  return tex;
}
markShared(TOON_GRADIENT);

const THEME_FACTORIES = {
  metropolis: () => ({ sky: createSkyTexture(), road: createRoadTexture() }),
  fortress: () => ({ sky: createFortressSkyTexture(), road: createFortressRoadTexture() }),
  phantom: () => ({ sky: createPhantomSkyTexture(), road: createPhantomRoadTexture() }),
  skyscraper: () => ({ sky: createSkylineSkyTexture(), road: createSkylineRoadTexture() }),
  space: () => ({ sky: createSpaceSkyTexture(), road: createSpaceRoadTexture() }),
  foundry: () => ({
    sky: createThemedSkyTexture([[0,'#0b0303'],[0.4,'#2a0a06'],[0.75,'#6b1a08'],[1,'#ff6d00']], 'rgba(255,109,0,0.08)', { x: 300, y: 330, r: 220, color: 'rgba(255,120,0,0.5)', core: '#ffd180', coreR: 34 }, '#ffcc80'),
    road: createThemedRoadTexture('#1e1714', 'rgba(255,145,0,0.08)', '#ff6d00', '#ffd54f', '#ffcc80', 80),
  }),
  maelstrom: () => ({
    sky: createThemedSkyTexture([[0,'#010a10'],[0.35,'#03303d'],[0.7,'#0a6f7a'],[1,'#7ff5e6']], 'rgba(127,245,230,0.08)', { x: 512, y: 300, r: 300, color: 'rgba(160,255,240,0.45)', core: '#ffffff', coreR: 40 }, '#d9fff8'),
    road: createThemedRoadTexture('#062a33', 'rgba(127,245,230,0.09)', '#00e5ff', '#ffd54f', '#b2fff4', 80),
  }),
  gotham: () => ({
    sky: createThemedSkyTexture([[0,'#04060d'],[0.4,'#0d1428'],[0.75,'#1d243b'],[1,'#2c2b3d']], 'rgba(255,213,79,0.06)', { x: 760, y: 155, r: 160, color: 'rgba(255,234,0,0.45)', core: '#ffea00', coreR: 38 }),
    road: createThemedRoadTexture('#151926', 'rgba(255,213,79,0.06)', '#ffea00', '#ffab00', '#cfd8dc', 76),
  }),
  atlantis: () => ({
    sky: createThemedSkyTexture([[0,'#011627'],[0.35,'#04395e'],[0.7,'#0077b6'],[1,'#00b4d8']], 'rgba(0,229,255,0.08)', { x: 480, y: 110, r: 240, color: 'rgba(100,255,218,0.45)', core: '#e0f7fa', coreR: 54 }),
    road: createThemedRoadTexture('#062a3d', 'rgba(100,255,218,0.09)', '#00e5ff', '#ffea00', '#64ffda', 78),
  }),
  themyscira: () => ({
    sky: createThemedSkyTexture([[0,'#1c3f8a'],[0.35,'#2f78c4'],[0.72,'#f6b756'],[1,'#ffdf91']], 'rgba(255,244,214,0.08)', { x: 260, y: 170, r: 220, color: 'rgba(255,234,0,0.55)', core: '#fff9c4', coreR: 56 }),
    road: createThemedRoadTexture('#2f2a38', 'rgba(255,215,64,0.09)', '#ffd740', '#ff1744', '#fff4d6', 76),
  }),
  apokolips: () => ({
    sky: createThemedSkyTexture([[0,'#100308'],[0.38,'#3a0808'],[0.72,'#8e1b0e'],[1,'#ff5722']], 'rgba(255,87,34,0.09)', { x: 640, y: 210, r: 230, color: 'rgba(255,87,34,0.65)', core: '#ffea00', coreR: 48 }),
    road: createThemedRoadTexture('#1c0d0f', 'rgba(255,87,34,0.1)', '#ff5722', '#ffea00', '#ff8a65', 80),
  }),
  speedforce: () => ({
    sky: createThemedSkyTexture([[0,'#210505'],[0.38,'#6a0808'],[0.72,'#d50000'],[1,'#ffea00']], 'rgba(255,234,0,0.12)', { x: 512, y: 165, r: 260, color: 'rgba(255,234,0,0.65)', core: '#ffffff', coreR: 44 }),
    road: createThemedRoadTexture('#26070a', 'rgba(255,234,0,0.12)', '#ffea00', '#ff1744', '#fff59d', 82),
  }),
  oa: () => ({
    sky: createThemedSkyTexture([[0,'#02120a'],[0.38,'#06361f'],[0.72,'#00894a'],[1,'#69f0ae']], 'rgba(0,230,118,0.1)', { x: 512, y: 150, r: 240, color: 'rgba(0,230,118,0.65)', core: '#b9f6ca', coreR: 52 }),
    road: createThemedRoadTexture('#092418', 'rgba(0,230,118,0.1)', '#00e676', '#ffea00', '#b9f6ca', 80),
  }),
  watchtower: () => ({
    sky: createThemedSkyTexture([[0,'#030612'],[0.35,'#0b193d'],[0.68,'#1565c0'],[1,'#00e5ff']], 'rgba(0,229,255,0.09)', { x: 520, y: 240, r: 280, color: 'rgba(0,229,255,0.55)', core: '#e1f5fe', coreR: 72 }),
    road: createThemedRoadTexture('#141e36', 'rgba(0,229,255,0.09)', '#00e5ff', '#ffea00', '#fff4d6', 84),
  }),
  storm: () => ({
    sky: createStormSkyTexture('clear'),
    // Coastal tarmac: weathered grey with white and amber lines
    road: createThemedRoadTexture('#2b3038', 'rgba(255,255,255,0.05)', '#fff4d6', '#ffb300', '#fff4d6', 78),
  }),
  retro: () => ({
    // Sunny retro-future afternoon: clear blue fading to a warm peach horizon, bright white sun
    sky: createThemedSkyTexture([[0,'#2f9fd8'],[0.4,'#6cc6ec'],[0.72,'#b9e6f5'],[0.9,'#ffe3c9'],[1,'#ffd1a8']], 'rgba(255,255,255,0.10)', { x: 820, y: 210, r: 240, color: 'rgba(255,250,220,0.7)', core: '#ffffff', coreR: 46 }, 'rgba(255,255,255,0)'),
    // Clean space-age roadway: slate with teal and tangerine lines
    road: createThemedRoadTexture('#3b4152', 'rgba(255,255,255,0.05)', '#26c6da', '#ff8a3d', '#fff4d6', 80),
  }),
  carnival: () => ({
    // Fairground night: deep navy into violet with a magenta glow low on the horizon from the lights
    sky: createThemedSkyTexture([[0,'#05061a'],[0.35,'#14104a'],[0.65,'#3a1460'],[0.86,'#8a1f6e'],[1,'#ff4fa0']], 'rgba(255,79,160,0.07)', { x: 512, y: 360, r: 280, color: 'rgba(255,79,160,0.35)', core: 'rgba(0,0,0,0)', coreR: 0 }, '#fff4d6'),
    // Painted boardwalk: warm planks with candy-pink and gold edge lines
    road: createThemedRoadTexture('#2c1f2a', 'rgba(255,214,79,0.07)', '#ff4fa0', '#ffd54f', '#fff4d6', 76),
  }),
  canyon: () => ({
    // Desert sunset: deep plum overhead into burnt orange, a big low sun over the rim
    sky: createThemedSkyTexture([[0,'#1d0f2e'],[0.3,'#4a1d3d'],[0.58,'#a8402f'],[0.8,'#f08a3c'],[1,'#ffd27a']], 'rgba(255,170,90,0.07)', { x: 700, y: 290, r: 300, color: 'rgba(255,150,60,0.6)', core: '#ffe3a1', coreR: 66 }, '#ffe9c4'),
    // Sun-baked road with sandstone-red edges
    road: createThemedRoadTexture('#3a2a26', 'rgba(255,190,120,0.08)', '#e0592a', '#ffd27a', '#fff0d6', 78),
  }),
  harbour: () => ({
    // Dusk over the water: indigo overhead fading through violet into a warm amber horizon, low sun
    sky: createThemedSkyTexture([[0,'#0b0b2a'],[0.32,'#2a1b4f'],[0.6,'#7a2e5c'],[0.82,'#e8664a'],[1,'#ffc46b']], 'rgba(255,196,107,0.07)', { x: 300, y: 300, r: 260, color: 'rgba(255,140,60,0.55)', core: '#ffd28a', coreR: 58 }, '#ffe9c4'),
    // Warm cobbled quay asphalt with brass edge lines
    road: createThemedRoadTexture('#2a2530', 'rgba(255,196,107,0.07)', '#ffb300', '#00e5ff', '#ffe0a3', 78),
  }),
  blackhole: () => ({
    sky: createThemedSkyTexture([[0,'#020107'],[0.38,'#120424'],[0.72,'#3c0b3a'],[1,'#ff6d00']], 'rgba(255,171,0,0.10)', { x: 760, y: 170, r: 200, color: 'rgba(255,145,0,0.45)', core: '#ffe2b8', coreR: 16 }),
    road: createThemedRoadTexture('#0d0618', 'rgba(255,171,0,0.11)', '#ffab00', '#d500f9', '#ffe57f', 82),
  }),
  asteroids: () => ({
    sky: createThemedSkyTexture([[0,'#040212'],[0.35,'#190a38'],[0.68,'#3a1463'],[1,'#00b8d4']], 'rgba(0,229,255,0.10)', { x: 740, y: 145, r: 220, color: 'rgba(255,0,168,0.48)', core: '#fff59d', coreR: 42 }),
    road: createThemedRoadTexture('#171329', 'rgba(0,229,255,0.10)', '#00e5ff', '#ffab00', '#fff4d6', 82),
  }),
  wormhole: () => ({
    sky: createThemedSkyTexture([[0,'#040118'],[0.36,'#1a0542'],[0.70,'#006064'],[1,'#00e5ff']], 'rgba(255,0,168,0.11)', { x: 512, y: 165, r: 260, color: 'rgba(0,229,255,0.62)', core: '#ff80ab', coreR: 46 }),
    road: createThemedRoadTexture('#100a28', 'rgba(255,0,168,0.11)', '#ff00a8', '#00e5ff', '#ffea00', 84),
  }),
  starbattle: () => ({
    sky: createThemedSkyTexture([[0,'#03030c'],[0.35,'#140724'],[0.68,'#380a1c'],[1,'#ff1744']], 'rgba(255,23,68,0.10)', { x: 280, y: 150, r: 240, color: 'rgba(255,23,68,0.52)', core: '#ffea00', coreR: 38 }),
    road: createThemedRoadTexture('#161b2e', 'rgba(255,23,68,0.10)', '#ff1744', '#00e5ff', '#ffea00', 84),
  }),
};

const themeCache = new Map();
const THEME_CACHE_MAX = 3;

export function getThemeTextures(themeName) {
  const key = THEME_FACTORIES[themeName] ? themeName : 'metropolis';
  if (themeCache.has(key)) {
    const entry = themeCache.get(key);
    themeCache.delete(key);
    themeCache.set(key, entry);
    return entry;
  }
  const entry = THEME_FACTORIES[key]();
  markShared(entry.sky);
  markShared(entry.road);
  if (themeCache.size >= THEME_CACHE_MAX) {
    const oldestKey = themeCache.keys().next().value;
    const oldest = themeCache.get(oldestKey);
    themeCache.delete(oldestKey);
    if (oldest) {
      oldest.sky?.dispose();
      oldest.road?.dispose();
    }
  }
  themeCache.set(key, entry);
  return entry;
}

export const checkeredStripTex = markShared(createCheckeredStripTexture());
export const portalLabelLeftTex = markShared(createPortalLabelTexture('◄ NEBULA PORTAL', '#00e5ff', '#05070f'));
export const portalLabelRightTex = markShared(createPortalLabelTexture('ASTEROID PORTAL ►', '#ffea00', '#05070f'));
export const portalLabelWarpATex = markShared(createPortalLabelTexture('◄ WORMHOLE WAY', '#ff00a8', '#fff4d6'));
export const portalLabelWarpBTex = markShared(createPortalLabelTexture('HYPERLANE ►', '#00e676', '#05070f'));
export const portalLabelSuperATex = markShared(createPortalLabelTexture('◄ SUPERNOVA RUN', '#00e5ff', '#05070f'));
export const portalLabelSuperBTex = markShared(createPortalLabelTexture('SUPERNOVA RUN ►', '#ffea00', '#05070f'));
export const portalLabelHomeTex = markShared(createPortalLabelTexture('★ HOMEGATE WARP ★', '#ffea00', '#05070f'));
export const portalLabelShortcutTex = markShared(createPortalLabelTexture('★ SHORTCUT PORTAL ★', '#00e676', '#05070f'));
export const splitSignTex = markShared(createSplitSignTexture());
export const boostPadTexture = markShared(createBoostPadTexture());
export const itemCubeTex = markShared(createItemCubeTexture());

export const kirbyTexCyan = markShared(createKirbyKrackleTexture('#00e5ff'));
export const kirbyTexYellow = markShared(createKirbyKrackleTexture('#ffea00'));
export const kirbyTexCrimson = markShared(createKirbyKrackleTexture('#ff1744'));
export const smokeTex = markShared(createKirbyKrackleTexture('#fff4d6'));

let _bldgTexturesCache = null;
export function getBuildingTextures() {
  if (!_bldgTexturesCache) {
    _bldgTexturesCache = createBuildingTextures().map(markShared);
  }
  return _bldgTexturesCache;
}

// Cached flowing water textures (+1 forward, -1 reverse) eliminate Atlantis per-load VRAM leak!
const waterTextureCache = new Map();
function createFlowingWaterTexture(dir) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgba(0, 175, 225, 0.24)';
  ctx.fillRect(0, 0, 256, 256);
  // Diagonal continuous wave-crest & foam streaks indicating gentle cross-flow direction!
  for (let y = -256; y < 512; y += 28) {
    ctx.strokeStyle = 'rgba(130, 250, 255, 0.62)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    for (let x = 0; x <= 256; x += 16) {
      const wy = y + x * 0.45 * dir + Math.sin((x / 256) * Math.PI * 4) * 6;
      if (x === 0) ctx.moveTo(x, wy);
      else ctx.lineTo(x, wy);
    }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(220, 255, 255, 0.42)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let x = 0; x <= 256; x += 16) {
      const wy = y + 10 + x * 0.45 * dir + Math.cos((x / 256) * Math.PI * 4) * 5;
      if (x === 0) ctx.moveTo(x, wy);
      else ctx.lineTo(x, wy);
    }
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.5, 14);
  return tex;
}

export function getFlowingWaterTexture(dir) {
  const key = dir >= 0 ? 1 : -1;
  if (!waterTextureCache.has(key)) {
    waterTextureCache.set(key, markShared(createFlowingWaterTexture(key)));
  }
  return waterTextureCache.get(key);
}

// Clocktower Harbour drawbridge clock face: arcs show the bridge cycle (green = bridge open,
// amber = warning, red = closed). A separate hand mesh sweeps once per cycle.
export function createDrawbridgeClockTexture(timing) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  const cx = 256;
  const cy = 256;
  ctx.fillStyle = '#05070f';
  ctx.beginPath();
  ctx.arc(cx, cy, 252, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff4d6';
  ctx.beginPath();
  ctx.arc(cx, cy, 236, 0, Math.PI * 2);
  ctx.fill();

  const toAng = (t) => -Math.PI / 2 + (t / timing.period) * Math.PI * 2;
  const closedEnd = timing.armUpAt + timing.armMoveDur;
  const arcs = [
    [closedEnd, timing.period + timing.warnAt, '#00c853'],
    [timing.warnAt, timing.armDownAt, '#ffb300'],
    [timing.armDownAt, closedEnd, '#ff1744'],
  ];
  ctx.lineWidth = 46;
  for (const [a0, a1, col] of arcs) {
    ctx.strokeStyle = col;
    ctx.beginPath();
    ctx.arc(cx, cy, 196, toAng(a0), toAng(a1));
    ctx.stroke();
  }

  // Hour ticks
  ctx.strokeStyle = '#05070f';
  ctx.lineWidth = 8;
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 140, cy + Math.sin(a) * 140);
    ctx.lineTo(cx + Math.cos(a) * 168, cy + Math.sin(a) * 168);
    ctx.stroke();
  }

  ctx.fillStyle = '#05070f';
  ctx.font = 'bold 44px Bangers, Impact, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('BRIDGE', cx, cy - 62);
  ctx.font = 'bold 30px Bangers, Impact, sans-serif';
  ctx.fillText('GREEN = OPEN', cx, cy + 70);

  addNewsprintGrain(ctx, 512, 512, 0.03);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Gently rippling harbour water (tiled), shared across loads
let _harbourWaterTex = null;
export function getHarbourWaterTexture() {
  if (_harbourWaterTex) return _harbourWaterTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#0b3442');
  g.addColorStop(1, '#082a38');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  // Short warm/cool reflection dashes like lamplight on water
  for (let i = 0; i < 90; i++) {
    const x = (i * 73.7) % 256;
    const y = (i * 41.3) % 256;
    const w = 10 + (i % 5) * 6;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255,196,107,0.35)' : 'rgba(120,220,255,0.18)';
    ctx.fillRect(x, y, w, 2);
  }
  _harbourWaterTex = new THREE.CanvasTexture(c);
  _harbourWaterTex.wrapS = THREE.RepeatWrapping;
  _harbourWaterTex.wrapT = THREE.RepeatWrapping;
  _harbourWaterTex.repeat.set(40, 40);
  _harbourWaterTex.colorSpace = THREE.SRGBColorSpace;
  return markShared(_harbourWaterTex);
}

// Updraft column texture: soft vertical wind streaks that scroll upward (shared across loads)
let _thermalStreakTex = null;
export function getThermalStreakTexture() {
  if (_thermalStreakTex) return _thermalStreakTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 128, 256);
  for (let i = 0; i < 26; i++) {
    const x = (i * 37.3) % 128;
    const y = (i * 71.7) % 256;
    const len = 30 + (i % 4) * 18;
    const g = ctx.createLinearGradient(0, y, 0, y + len);
    g.addColorStop(0, 'rgba(255,236,200,0)');
    g.addColorStop(0.5, i % 3 === 0 ? 'rgba(255,214,140,0.85)' : 'rgba(255,248,230,0.6)');
    g.addColorStop(1, 'rgba(255,236,200,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, 3 + (i % 2) * 2, len);
  }
  _thermalStreakTex = new THREE.CanvasTexture(c);
  _thermalStreakTex.wrapS = THREE.RepeatWrapping;
  _thermalStreakTex.wrapT = THREE.RepeatWrapping;
  _thermalStreakTex.repeat.set(3, 1);
  _thermalStreakTex.colorSpace = THREE.SRGBColorSpace;
  return markShared(_thermalStreakTex);
}

// Layered sandstone strata for Updraft Canyon rock (horizontal bands, weathered streaks)
let _strataTex = null;
export function getCanyonStrataTexture() {
  if (_strataTex) return _strataTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d');
  const bands = ['#b44a2a', '#d06a37', '#e39a5c', '#9a3c24', '#c95d31', '#e8b07a', '#a8452a', '#d47a40'];
  let y = 0;
  let k = 0;
  while (y < 256) {
    const h = 10 + ((k * 37) % 26);
    ctx.fillStyle = bands[k % bands.length];
    ctx.fillRect(0, y, 128, h);
    ctx.fillStyle = 'rgba(40,12,8,0.35)';
    ctx.fillRect(0, y + h - 2, 128, 2);
    y += h;
    k++;
  }
  // Vertical weathering streaks
  for (let i = 0; i < 18; i++) {
    const x = (i * 29.7) % 128;
    ctx.fillStyle = i % 2 ? 'rgba(60,20,10,0.12)' : 'rgba(255,220,170,0.10)';
    ctx.fillRect(x, 0, 2 + (i % 3), 256);
  }
  addNewsprintGrain(ctx, 128, 256, 0.05);
  _strataTex = new THREE.CanvasTexture(c);
  _strataTex.wrapS = THREE.RepeatWrapping;
  _strataTex.wrapT = THREE.RepeatWrapping;
  _strataTex.colorSpace = THREE.SRGBColorSpace;
  return markShared(_strataTex);
}

// Candy stripes for carnival tents and the carousel canopy (cached per colour pair)
const _stripeCache = new Map();
export function getCarnivalStripeTexture(colA = '#ff1744', colB = '#fff4d6', stripes = 12) {
  const key = `${colA}|${colB}|${stripes}`;
  if (_stripeCache.has(key)) return _stripeCache.get(key);
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d');
  const w = 256 / stripes;
  for (let k = 0; k < stripes; k++) {
    ctx.fillStyle = k % 2 === 0 ? colA : colB;
    ctx.fillRect(k * w, 0, w + 1, 64);
  }
  addNewsprintGrain(ctx, 256, 64, 0.04);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  markShared(tex);
  _stripeCache.set(key, tex);
  return tex;
}

// Storm Coast skies, one per weather (lap 1 clear evening, lap 2 storm, lap 3 dawn)
export function createStormSkyTexture(kind) {
  if (kind === 'storm') {
    return createThemedSkyTexture([[0,'#0b0f17'],[0.35,'#1b2430'],[0.65,'#2e3a48'],[1,'#4a5866']], 'rgba(160,190,220,0.06)', null, 'rgba(0,0,0,0)');
  }
  if (kind === 'dawn') {
    return createThemedSkyTexture([[0,'#2b2f6b'],[0.35,'#7b5ea7'],[0.62,'#e98aa4'],[0.84,'#ffc9a3'],[1,'#fff1c9']], 'rgba(255,220,200,0.07)', { x: 260, y: 330, r: 260, color: 'rgba(255,200,170,0.6)', core: '#fff6dc', coreR: 50 }, 'rgba(255,255,255,0.35)');
  }
  return createThemedSkyTexture([[0,'#2a3b6b'],[0.35,'#5c6fa0'],[0.62,'#d98b5f'],[0.84,'#f6b25c'],[1,'#ffd98a']], 'rgba(255,214,140,0.07)', { x: 760, y: 300, r: 270, color: 'rgba(255,170,80,0.6)', core: '#ffe3a1', coreR: 60 }, 'rgba(255,255,255,0)');
}

const _stormSkies = {};
export function getStormSky(kind) {
  if (!_stormSkies[kind]) _stormSkies[kind] = markShared(createStormSkyTexture(kind));
  return _stormSkies[kind];
}

// Puddle decals: kind 'storm' = dark reflective water with a bright outline, 'dawn' = golden boost strip
const _puddleTex = {};
export function getPuddleTexture(kind) {
  if (_puddleTex[kind]) return _puddleTex[kind];
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(128, 128, 120, 120, 0, 0, Math.PI * 2);
  ctx.clip();
  if (kind === 'dawn') {
    const g = ctx.createRadialGradient(128, 128, 10, 128, 128, 128);
    g.addColorStop(0, '#fff3b0');
    g.addColorStop(0.7, '#ffc84a');
    g.addColorStop(1, '#ff8f2a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = 'rgba(5,7,15,0.55)';
    for (let k = 0; k < 3; k++) {
      const y = 70 + k * 50;
      ctx.beginPath();
      ctx.moveTo(78, y + 28);
      ctx.lineTo(128, y);
      ctx.lineTo(178, y + 28);
      ctx.lineTo(178, y + 44);
      ctx.lineTo(128, y + 16);
      ctx.lineTo(78, y + 44);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    const g = ctx.createRadialGradient(110, 100, 8, 128, 128, 128);
    g.addColorStop(0, '#5d7f9e');
    g.addColorStop(0.55, '#24384d');
    g.addColorStop(1, '#14202e');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(200,230,255,0.35)';
    ctx.lineWidth = 3;
    for (let k = 0; k < 4; k++) {
      ctx.beginPath();
      ctx.ellipse(118 + k * 6, 128 - k * 4, 26 + k * 22, 18 + k * 16, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(70, 84, 60, 4);
    ctx.fillRect(140, 150, 40, 3);
  }
  ctx.restore();
  // Bright outline so the hazard reads clearly at speed
  ctx.strokeStyle = kind === 'dawn' ? '#fff4d6' : '#cfeaff';
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.ellipse(128, 128, 118, 118, 0, 0, Math.PI * 2);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  _puddleTex[kind] = markShared(tex);
  return _puddleTex[kind];
}

// Open-ocean water with whitecaps (tiled, shared)
let _oceanTex = null;
export function getOceanTexture() {
  if (_oceanTex) return _oceanTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#11455e');
  g.addColorStop(1, '#0d3a52');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 70; i++) {
    const x = (i * 61.3) % 256;
    const y = (i * 29.7) % 256;
    ctx.fillStyle = i % 4 === 0 ? 'rgba(255,255,255,0.55)' : 'rgba(150,210,235,0.25)';
    ctx.fillRect(x, y, 8 + (i % 5) * 5, 2);
  }
  _oceanTex = new THREE.CanvasTexture(c);
  _oceanTex.wrapS = THREE.RepeatWrapping;
  _oceanTex.wrapT = THREE.RepeatWrapping;
  _oceanTex.repeat.set(36, 36);
  _oceanTex.colorSpace = THREE.SRGBColorSpace;
  return markShared(_oceanTex);
}
