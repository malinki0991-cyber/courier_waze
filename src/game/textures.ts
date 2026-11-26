import * as THREE from 'three';

export interface GameTextureSet {
  terrainDetail: THREE.CanvasTexture;
  terrainNormal: THREE.CanvasTexture;
  terrainRoughness: THREE.CanvasTexture;
  snow: THREE.CanvasTexture;
  snowNormal: THREE.CanvasTexture;
  sand: THREE.CanvasTexture;
  sandNormal: THREE.CanvasTexture;
  mud: THREE.CanvasTexture;
  mudNormal: THREE.CanvasTexture;
  gravel: THREE.CanvasTexture;
  gravelNormal: THREE.CanvasTexture;
  bark: THREE.CanvasTexture;
  barkNormal: THREE.CanvasTexture;
  birchBark: THREE.CanvasTexture;
  oakBark: THREE.CanvasTexture;
  foliage: THREE.CanvasTexture;
  leafCluster: THREE.CanvasTexture;
  leafLitter: THREE.CanvasTexture;
  grassBlade: THREE.CanvasTexture;
  concrete: THREE.CanvasTexture;
  concreteNormal: THREE.CanvasTexture;
  asphalt: THREE.CanvasTexture;
  asphaltNormal: THREE.CanvasTexture;
  brick: THREE.CanvasTexture;
  brickNormal: THREE.CanvasTexture;
  plaster: THREE.CanvasTexture;
  plasterNormal: THREE.CanvasTexture;
  roofShingle: THREE.CanvasTexture;
  roofNormal: THREE.CanvasTexture;
  wood: THREE.CanvasTexture;
  woodNormal: THREE.CanvasTexture;
  rustedMetal: THREE.CanvasTexture;
  metalNormal: THREE.CanvasTexture;
  glassPane: THREE.CanvasTexture;
  sandbag: THREE.CanvasTexture;
  camo: THREE.CanvasTexture;
  enemyCamo: THREE.CanvasTexture;
  smoke: THREE.CanvasTexture;
  spark: THREE.CanvasTexture;
  rainStreak: THREE.CanvasTexture;
  snowFlake: THREE.CanvasTexture;
  dustMote: THREE.CanvasTexture;
  bootPrint: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  scorch: THREE.CanvasTexture;
  uavPanel: THREE.CanvasTexture;
  uavDesert: THREE.CanvasTexture;
  mistPuff: THREE.CanvasTexture;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
  srgb = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.max(1, Math.min(8, anisotropy));
  tex.needsUpdate = true;
  return tex;
}

/**
 * Converts a grayscale height canvas into a tangent-space RGB normal map using a Sobel kernel.
 */
function heightToNormalTexture(
  heightCanvas: HTMLCanvasElement,
  strength: number,
  anisotropy: number,
  repeatX: number,
  repeatY: number
): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d')!;
  const srcData = srcCtx.getImageData(0, 0, w, h).data;

  const [nCanvas, nCtx] = makeCanvas(w, h);
  const outImg = nCtx.createImageData(w, h);
  const out = outImg.data;

  const sample = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return srcData[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dX = tr + 2 * r + br - (tl + 2 * l + bl);
      const dY = bl + 2 * b + br - (tl + 2 * t + tr);

      let nx = -dX * strength;
      let ny = -dY * strength;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;

      const idx = (y * w + x) * 4;
      out[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      out[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      out[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }

  nCtx.putImageData(outImg, 0, 0);
  return finalizeTexture(nCanvas, anisotropy, repeatX, repeatY, false);
}

export function createGameTextures(maxAnisotropy: number): GameTextureSet {
  // 1. Multi-layered soil, humus, pebbles & organic micro-detail + Normal + Roughness
  const [tCanvas, tCtx] = makeCanvas(512, 512);
  const [thCanvas, thCtx] = makeCanvas(512, 512);
  const [trCanvas, trCtx] = makeCanvas(512, 512);

  tCtx.fillStyle = '#7e8373';
  tCtx.fillRect(0, 0, 512, 512);
  thCtx.fillStyle = '#808080';
  thCtx.fillRect(0, 0, 512, 512);
  trCtx.fillStyle = '#dedede';
  trCtx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 320; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 10 + Math.random() * 36;
    const shade = 96 + Math.floor(Math.random() * 52);
    tCtx.fillStyle = `rgba(${shade}, ${shade + 4}, ${shade - 10}, 0.28)`;
    tCtx.beginPath();
    tCtx.arc(x, y, r, 0, Math.PI * 2);
    tCtx.fill();

    const hv = 88 + Math.floor(Math.random() * 78);
    thCtx.fillStyle = `rgba(${hv}, ${hv}, ${hv}, 0.28)`;
    thCtx.beginPath();
    thCtx.arc(x, y, r * 0.9, 0, Math.PI * 2);
    thCtx.fill();

    const rv = 188 + Math.floor(Math.random() * 56);
    trCtx.fillStyle = `rgba(${rv}, ${rv}, ${rv}, 0.24)`;
    trCtx.beginPath();
    trCtx.arc(x, y, r, 0, Math.PI * 2);
    trCtx.fill();
  }

  for (let i = 0; i < 16000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const w = 1.4 + Math.random() * 3.0;
    const h = 1.4 + Math.random() * 3.0;
    const v = 90 + Math.floor(Math.random() * 90);
    tCtx.fillStyle = `rgba(${v},${v + 3},${v - 12},0.52)`;
    tCtx.fillRect(x, y, w, h);

    const hv = 65 + Math.floor(Math.random() * 145);
    thCtx.fillStyle = `rgba(${hv},${hv},${hv},0.48)`;
    thCtx.fillRect(x, y, w, h);
  }

  for (let i = 0; i < 520; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 1.3 + Math.random() * 2.8;
    tCtx.fillStyle = Math.random() > 0.4 ? 'rgba(132,128,120,0.52)' : 'rgba(68,58,44,0.52)';
    tCtx.beginPath();
    tCtx.arc(x, y, r, 0, Math.PI * 2);
    tCtx.fill();
    thCtx.fillStyle = '#dcdcdc';
    thCtx.beginPath();
    thCtx.arc(x, y, r, 0, Math.PI * 2);
    thCtx.fill();
  }

  const terrainDetail = finalizeTexture(tCanvas, maxAnisotropy, 1, 1, true);
  const terrainNormal = heightToNormalTexture(thCanvas, 2.3, maxAnisotropy, 1, 1);
  const terrainRoughness = finalizeTexture(trCanvas, maxAnisotropy, 1, 1, false);

  // 1b. Alpine Wind-Swept Snow + Normal
  const [snCanvas, snCtx] = makeCanvas(512, 512);
  const [snhCanvas, snhCtx] = makeCanvas(512, 512);
  snCtx.fillStyle = '#d9e3eb';
  snCtx.fillRect(0, 0, 512, 512);
  snhCtx.fillStyle = '#808080';
  snhCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 180; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const rw = 26 + Math.random() * 75;
    const rh = 10 + Math.random() * 24;
    const shade = 208 + Math.floor(Math.random() * 40);
    snCtx.fillStyle = `rgba(${shade - 8}, ${shade}, ${Math.min(255, shade + 10)}, 0.34)`;
    snCtx.beginPath();
    snCtx.ellipse(x, y, rw, rh, 0.22, 0, Math.PI * 2);
    snCtx.fill();
    const hv = 105 + Math.floor(Math.random() * 50);
    snhCtx.fillStyle = `rgba(${hv},${hv},${hv},0.3)`;
    snhCtx.beginPath();
    snhCtx.ellipse(x, y, rw, rh, 0.22, 0, Math.PI * 2);
    snhCtx.fill();
  }
  for (let i = 0; i < 6500; i++) {
    const v = 225 + Math.floor(Math.random() * 30);
    snCtx.fillStyle = `rgba(${v - 4},${v},${v},0.45)`;
    snCtx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  const snow = finalizeTexture(snCanvas, maxAnisotropy, 1, 1, true);
  const snowNormal = heightToNormalTexture(snhCanvas, 1.4, maxAnisotropy, 1, 1);

  // 1c. Crushed Road Gravel + Normal
  const [grCanvas, grCtx] = makeCanvas(512, 512);
  const [grhCanvas, grhCtx] = makeCanvas(512, 512);
  grCtx.fillStyle = '#5e5648';
  grCtx.fillRect(0, 0, 512, 512);
  grhCtx.fillStyle = '#7a7a7a';
  grhCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 5500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 1.2 + Math.random() * 3.8;
    const v = 64 + Math.floor(Math.random() * 76);
    grCtx.fillStyle = `rgb(${v + 8}, ${v + 2}, ${v - 6})`;
    grCtx.beginPath();
    grCtx.arc(x, y, r, 0, Math.PI * 2);
    grCtx.fill();
    const hv = 80 + Math.floor(Math.random() * 140);
    grhCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    grhCtx.beginPath();
    grhCtx.arc(x, y, r, 0, Math.PI * 2);
    grhCtx.fill();
  }
  const gravel = finalizeTexture(grCanvas, maxAnisotropy, 4, 16, true);
  const gravelNormal = heightToNormalTexture(grhCanvas, 2.4, maxAnisotropy, 4, 16);

  // 2. Furrowed Pine Bark + Normal
  const [bCanvas, bCtx] = makeCanvas(256, 512);
  const [bhCanvas, bhCtx] = makeCanvas(256, 512);
  bCtx.fillStyle = '#473629';
  bCtx.fillRect(0, 0, 256, 512);
  bhCtx.fillStyle = '#7c7c7c';
  bhCtx.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 1100; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 512;
    const w = 2 + Math.random() * 6;
    const h = 16 + Math.random() * 66;
    const dark = Math.random() > 0.42;
    bCtx.fillStyle = dark ? '#2b1e14' : '#634c3a';
    bCtx.fillRect(x, y, w, h);
    bhCtx.fillStyle = dark ? '#343434' : '#d6d6d6';
    bhCtx.fillRect(x, y, w, h);
  }
  for (let i = 0; i < 160; i++) {
    bCtx.fillStyle = 'rgba(68, 92, 50, 0.36)';
    bCtx.fillRect(Math.random() * 256, Math.random() * 512, 3 + Math.random() * 5, 6 + Math.random() * 14);
  }
  const bark = finalizeTexture(bCanvas, maxAnisotropy, 2, 3, true);
  const barkNormal = heightToNormalTexture(bhCanvas, 2.5, maxAnisotropy, 2, 3);

  // 2b. Birch Bark (creamy white with dark horizontal lenticels, peeling fissures & dark base cracks)
  const [biCanvas, biCtx] = makeCanvas(256, 512);
  biCtx.fillStyle = '#d4cec2';
  biCtx.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 42; i++) {
    biCtx.fillStyle = i % 2 === 0 ? 'rgba(182, 174, 158, 0.28)' : 'rgba(232, 228, 218, 0.25)';
    biCtx.fillRect(0, Math.random() * 512, 256, 6 + Math.random() * 18);
  }
  for (let i = 0; i < 310; i++) {
    biCtx.fillStyle = Math.random() > 0.28 ? '#272522' : '#7b746a';
    biCtx.fillRect(
      Math.random() * 256,
      Math.random() * 512,
      8 + Math.random() * 34,
      1.6 + Math.random() * 4.5
    );
  }
  // Dark rough base bark collar at bottom of texture
  const biBaseGrad = biCtx.createLinearGradient(0, 512, 0, 390);
  biBaseGrad.addColorStop(0, 'rgba(32, 28, 24, 0.92)');
  biBaseGrad.addColorStop(1, 'rgba(32, 28, 24, 0)');
  biCtx.fillStyle = biBaseGrad;
  biCtx.fillRect(0, 390, 256, 122);
  const birchBark = finalizeTexture(biCanvas, maxAnisotropy, 1, 2, true);

  // 2c. Deeply Fissured Oak / Alder Bark
  const [okCanvas, okCtx] = makeCanvas(256, 512);
  okCtx.fillStyle = '#3c342b';
  okCtx.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 950; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 512;
    const w = 2 + Math.random() * 5;
    const h = 22 + Math.random() * 72;
    okCtx.fillStyle = Math.random() > 0.48 ? '#231d17' : '#53493d';
    okCtx.fillRect(x, y, w, h);
  }
  for (let i = 0; i < 180; i++) {
    okCtx.fillStyle = 'rgba(78, 96, 60, 0.34)';
    okCtx.beginPath();
    okCtx.ellipse(Math.random() * 256, Math.random() * 512, 4 + Math.random() * 8, 8 + Math.random() * 14, 0, 0, Math.PI * 2);
    okCtx.fill();
  }
  const oakBark = finalizeTexture(okCanvas, maxAnisotropy, 2, 3, true);

  // 3. Rich Multi-Tone Layered Leaf & Needle Foliage Texture
  const [fCanvas, fCtx] = makeCanvas(256, 256);
  fCtx.fillStyle = '#24361b';
  fCtx.fillRect(0, 0, 256, 256);
  const fPalette = ['#142010', '#1f3317', '#2f4b23', '#42622e', '#567638', '#2a401f'];
  for (let i = 0; i < 3400; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const ang = Math.random() * Math.PI * 2;
    fCtx.save();
    fCtx.translate(x, y);
    fCtx.rotate(ang);
    fCtx.fillStyle = fPalette[i % fPalette.length];
    fCtx.beginPath();
    fCtx.ellipse(0, 0, 5.5, 2.3, 0, 0, Math.PI * 2);
    fCtx.fill();
    fCtx.restore();
  }
  const foliage = finalizeTexture(fCanvas, maxAnisotropy, 2, 2, true);

  // 3a. Alpha-Cutout Organic Leafy Branch & Bush Spray Texture (for volumetric bushes, oaks & birches)
  const [lcCanvas, lcCtx] = makeCanvas(256, 256);
  lcCtx.clearRect(0, 0, 256, 256);
  // Subtle dark woody twigs radiating from bottom-center
  lcCtx.strokeStyle = '#3a2c1e';
  lcCtx.lineWidth = 4;
  lcCtx.beginPath();
  lcCtx.moveTo(128, 250);
  lcCtx.quadraticCurveTo(124, 175, 118, 95);
  lcCtx.moveTo(126, 200);
  lcCtx.quadraticCurveTo(86, 155, 58, 108);
  lcCtx.moveTo(128, 185);
  lcCtx.quadraticCurveTo(172, 145, 202, 102);
  lcCtx.stroke();

  const leafColors = ['#29401d', '#3a5729', '#4c6d33', '#5f823d', '#223618', '#6b8c42'];
  for (let i = 0; i < 240; i++) {
    // Cluster leaves cleanly inside a natural rounded spray silhouette
    const t = Math.random();
    const ang = (Math.random() - 0.5) * Math.PI * 1.45 - Math.PI * 0.5;
    const dist = 16 + Math.pow(t, 0.7) * 96;
    const lx = 128 + Math.cos(ang) * dist * 1.04;
    const ly = 152 + Math.sin(ang) * dist * 0.92;
    if (lx < 8 || lx > 248 || ly < 8 || ly > 246) continue;
    const lAng = ang + (Math.random() - 0.5) * 1.4;
    const rw = 8 + Math.random() * 8;
    const rh = 4.2 + Math.random() * 4;
    lcCtx.save();
    lcCtx.translate(lx, ly);
    lcCtx.rotate(lAng);
    lcCtx.fillStyle = leafColors[i % leafColors.length];
    lcCtx.beginPath();
    lcCtx.ellipse(0, 0, rw, rh, 0, 0, Math.PI * 2);
    lcCtx.fill();
    lcCtx.restore();
  }
  const leafCluster = finalizeTexture(lcCanvas, maxAnisotropy, 1, 1, true);
  leafCluster.wrapS = THREE.ClampToEdgeWrapping;
  leafCluster.wrapT = THREE.ClampToEdgeWrapping;

  // 3b2. Forest Floor Fallen Leaves & Pine Needles Litter Decal
  const [llCanvas, llCtx] = makeCanvas(256, 256);
  llCtx.clearRect(0, 0, 256, 256);
  const litterBase = llCtx.createRadialGradient(128, 128, 12, 128, 128, 122);
  litterBase.addColorStop(0, 'rgba(54, 42, 26, 0.86)');
  litterBase.addColorStop(0.55, 'rgba(66, 52, 32, 0.58)');
  litterBase.addColorStop(1, 'rgba(66, 52, 32, 0)');
  llCtx.fillStyle = litterBase;
  llCtx.fillRect(0, 0, 256, 256);
  const needlePalette = ['#5e4527', '#7b582e', '#926b36', '#463520', '#6d5c32', '#3a2b1a'];
  for (let i = 0; i < 900; i++) {
    const r = Math.sqrt(Math.random()) * 112;
    const a = Math.random() * Math.PI * 2;
    const x = 128 + Math.cos(a) * r;
    const y = 128 + Math.sin(a) * r;
    llCtx.save();
    llCtx.translate(x, y);
    llCtx.rotate(Math.random() * Math.PI * 2);
    llCtx.fillStyle = needlePalette[i % needlePalette.length];
    if (i % 3 === 0) {
      llCtx.beginPath();
      llCtx.ellipse(0, 0, 3.6, 1.8, 0, 0, Math.PI * 2);
      llCtx.fill();
    } else {
      llCtx.fillRect(-4, -0.7, 8, 1.4);
    }
    llCtx.restore();
  }
  const leafLitter = finalizeTexture(llCanvas, maxAnisotropy, 1, 1, true);
  leafLitter.wrapS = THREE.ClampToEdgeWrapping;
  leafLitter.wrapT = THREE.ClampToEdgeWrapping;

  // 3b. Grass blade gradient texture
  const [gbCanvas, gbCtx] = makeCanvas(64, 128);
  const gbGrad = gbCtx.createLinearGradient(0, 128, 0, 0);
  gbGrad.addColorStop(0, '#364422');
  gbGrad.addColorStop(0.55, '#596d34');
  gbGrad.addColorStop(1, '#849a4c');
  gbCtx.fillStyle = gbGrad;
  gbCtx.fillRect(0, 0, 64, 128);
  for (let i = 0; i < 45; i++) {
    gbCtx.fillStyle = i % 2 === 0 ? 'rgba(20,28,12,0.22)' : 'rgba(165,185,105,0.18)';
    gbCtx.fillRect(Math.random() * 64, 0, 1.5, 128);
  }
  const grassBlade = finalizeTexture(gbCanvas, maxAnisotropy, 1, 1, true);
  grassBlade.wrapS = THREE.ClampToEdgeWrapping;
  grassBlade.wrapT = THREE.ClampToEdgeWrapping;

  // 4. Weathered Concrete + Normal
  const [cCanvas, cCtx] = makeCanvas(512, 512);
  const [chCanvas, chCtx] = makeCanvas(512, 512);
  cCtx.fillStyle = '#70726c';
  cCtx.fillRect(0, 0, 512, 512);
  chCtx.fillStyle = '#808080';
  chCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 13000; i++) {
    const v = 84 + Math.floor(Math.random() * 58);
    cCtx.fillStyle = `rgb(${v},${v + 1},${v - 2})`;
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    cCtx.fillRect(x, y, 2, 2);
    const hv = 92 + Math.floor(Math.random() * 76);
    chCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    chCtx.fillRect(x, y, 2, 2);
  }
  cCtx.fillStyle = 'rgba(28,30,26,0.34)';
  cCtx.fillRect(0, 253, 512, 5);
  cCtx.fillRect(253, 0, 4, 512);
  chCtx.fillStyle = '#202020';
  chCtx.fillRect(0, 253, 512, 5);
  chCtx.fillRect(253, 0, 4, 512);
  for (let i = 0; i < 18; i++) {
    const sx = Math.random() * 512;
    const grad = cCtx.createLinearGradient(sx, 0, sx, 180 + Math.random() * 200);
    grad.addColorStop(0, 'rgba(30,32,26,0.35)');
    grad.addColorStop(1, 'rgba(30,32,26,0)');
    cCtx.fillStyle = grad;
    cCtx.fillRect(sx, 0, 6 + Math.random() * 14, 380);
  }
  const concrete = finalizeTexture(cCanvas, maxAnisotropy, 2, 2, true);
  const concreteNormal = heightToNormalTexture(chCanvas, 2.1, maxAnisotropy, 2, 2);

  // 4b. Cracked Urban Asphalt + Normal
  const [aCanvas, aCtx] = makeCanvas(512, 512);
  const [ahCanvas, ahCtx] = makeCanvas(512, 512);
  aCtx.fillStyle = '#333638';
  aCtx.fillRect(0, 0, 512, 512);
  ahCtx.fillStyle = '#808080';
  ahCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 16000; i++) {
    const v = 36 + Math.floor(Math.random() * 44);
    aCtx.fillStyle = `rgb(${v},${v + 1},${v + 2})`;
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    aCtx.fillRect(x, y, 2, 2);
    const hv = 75 + Math.floor(Math.random() * 110);
    ahCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    ahCtx.fillRect(x, y, 2, 2);
  }
  aCtx.strokeStyle = 'rgba(18,19,20,0.68)';
  ahCtx.strokeStyle = '#242424';
  for (let c = 0; c < 12; c++) {
    let cx = Math.random() * 512;
    let cy = Math.random() * 512;
    aCtx.lineWidth = 1.5;
    ahCtx.lineWidth = 2;
    aCtx.beginPath();
    ahCtx.beginPath();
    aCtx.moveTo(cx, cy);
    ahCtx.moveTo(cx, cy);
    for (let s = 0; s < 8; s++) {
      cx += (Math.random() - 0.5) * 44;
      cy += (Math.random() - 0.5) * 44;
      aCtx.lineTo(cx, cy);
      ahCtx.lineTo(cx, cy);
    }
    aCtx.stroke();
    ahCtx.stroke();
  }
  const asphalt = finalizeTexture(aCanvas, maxAnisotropy, 3, 14, true);
  const asphaltNormal = heightToNormalTexture(ahCanvas, 2.0, maxAnisotropy, 3, 14);

  // 5. Detailed Brick Masonry + Normal
  const [brCanvas, brCtx] = makeCanvas(512, 512);
  const [brhCanvas, brhCtx] = makeCanvas(512, 512);
  brCtx.fillStyle = '#5c544d';
  brCtx.fillRect(0, 0, 512, 512);
  brhCtx.fillStyle = '#323232';
  brhCtx.fillRect(0, 0, 512, 512);
  const rows = 16;
  const cols = 8;
  const bh = 512 / rows;
  const bw = 512 / cols;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (bw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const shade = 84 + Math.floor(Math.random() * 44);
      const soot = Math.random() > 0.78 ? -26 : 0;
      brCtx.fillStyle = `rgb(${shade + 28 + soot},${shade + soot},${shade - 12 + soot})`;
      brCtx.fillRect(c * bw + offset + 3, r * bh + 3, bw - 6, bh - 6);
      const bVal = 175 + Math.floor(Math.random() * 45);
      brhCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
      brhCtx.fillRect(c * bw + offset + 3, r * bh + 3, bw - 6, bh - 6);
    }
  }
  const brick = finalizeTexture(brCanvas, maxAnisotropy, 2, 2, true);
  const brickNormal = heightToNormalTexture(brhCanvas, 2.6, maxAnisotropy, 2, 2);

  // 5b. Interior Peeling Wall Plaster + Normal
  const [plCanvas, plCtx] = makeCanvas(256, 256);
  const [plhCanvas, plhCtx] = makeCanvas(256, 256);
  plCtx.fillStyle = '#8b887b';
  plCtx.fillRect(0, 0, 256, 256);
  plhCtx.fillStyle = '#909090';
  plhCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 42; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const r = 8 + Math.random() * 22;
    plCtx.fillStyle = Math.random() > 0.5 ? 'rgba(98, 92, 82, 0.35)' : 'rgba(160, 156, 144, 0.25)';
    plCtx.beginPath();
    plCtx.arc(x, y, r, 0, Math.PI * 2);
    plCtx.fill();
    plhCtx.fillStyle = 'rgba(55,55,55,0.4)';
    plhCtx.beginPath();
    plhCtx.arc(x, y, r * 0.85, 0, Math.PI * 2);
    plhCtx.fill();
  }
  const plaster = finalizeTexture(plCanvas, maxAnisotropy, 2, 2, true);
  const plasterNormal = heightToNormalTexture(plhCanvas, 1.8, maxAnisotropy, 2, 2);

  // 5c. Slate Roof Shingles + Normal
  const [rfCanvas, rfCtx] = makeCanvas(256, 256);
  const [rfhCanvas, rfhCtx] = makeCanvas(256, 256);
  rfCtx.fillStyle = '#402c25';
  rfCtx.fillRect(0, 0, 256, 256);
  rfhCtx.fillStyle = '#555555';
  rfhCtx.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 10; r++) {
    const ry = r * 25.6;
    const off = (r % 2) * 16;
    for (let c = -1; c < 9; c++) {
      const shade = 52 + Math.floor(Math.random() * 28);
      rfCtx.fillStyle = `rgb(${shade + 18}, ${shade}, ${shade - 8})`;
      rfCtx.fillRect(c * 32 + off + 1, ry + 1, 30, 24);
      const hv = 140 + Math.floor(Math.random() * 60);
      rfhCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
      rfhCtx.fillRect(c * 32 + off + 1, ry + 1, 30, 23);
    }
  }
  const roofShingle = finalizeTexture(rfCanvas, maxAnisotropy, 3, 2, true);
  const roofNormal = heightToNormalTexture(rfhCanvas, 2.4, maxAnisotropy, 3, 2);

  // 6. Timber Wood Planks + Normal
  const [wCanvas, wCtx] = makeCanvas(256, 256);
  const [whCanvas, whCtx] = makeCanvas(256, 256);
  wCtx.fillStyle = '#5c4632';
  wCtx.fillRect(0, 0, 256, 256);
  whCtx.fillStyle = '#858585';
  whCtx.fillRect(0, 0, 256, 256);
  for (let p = 0; p < 8; p++) {
    const y = p * 32;
    const tone = 68 + Math.floor(Math.random() * 34);
    wCtx.fillStyle = `rgb(${tone + 20},${tone + 2},${tone - 14})`;
    wCtx.fillRect(0, y + 1, 256, 30);
    wCtx.fillStyle = 'rgba(20,12,8,0.52)';
    wCtx.fillRect(0, y, 256, 2);
    whCtx.fillStyle = '#242424';
    whCtx.fillRect(0, y, 256, 2);
    for (let g = 0; g < 18; g++) {
      const gy = y + 3 + Math.random() * 25;
      wCtx.fillStyle = 'rgba(30,18,10,0.24)';
      wCtx.fillRect(0, gy, 256, 1);
      whCtx.fillStyle = '#686868';
      whCtx.fillRect(0, gy, 256, 1);
    }
  }
  const wood = finalizeTexture(wCanvas, maxAnisotropy, 2, 2, true);
  const woodNormal = heightToNormalTexture(whCanvas, 2.0, maxAnisotropy, 2, 2);

  // 7. Rusted & Corrugated Military Armor Steel + Normal
  const [mCanvas, mCtx] = makeCanvas(256, 256);
  const [mhCanvas, mhCtx] = makeCanvas(256, 256);
  mCtx.fillStyle = '#384033';
  mCtx.fillRect(0, 0, 256, 256);
  mhCtx.fillStyle = '#808080';
  mhCtx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 16) {
    mCtx.fillStyle = 'rgba(0,0,0,0.16)';
    mCtx.fillRect(x, 0, 5, 256);
    mhCtx.fillStyle = '#b8b8b8';
    mhCtx.fillRect(x + 5, 0, 8, 256);
  }
  for (let i = 0; i < 2400; i++) {
    const r = Math.random();
    mCtx.fillStyle =
      r > 0.74
        ? 'rgba(122,64,32,0.4)'
        : r > 0.36
        ? 'rgba(22,24,20,0.28)'
        : 'rgba(85,95,82,0.2)';
    const rx = Math.random() * 256;
    const ry = Math.random() * 256;
    const rw = 3 + Math.random() * 9;
    const rh = 2 + Math.random() * 7;
    mCtx.fillRect(rx, ry, rw, rh);
    if (r > 0.74) {
      mhCtx.fillStyle = '#555555';
      mhCtx.fillRect(rx, ry, rw, rh);
    }
  }
  const rustedMetal = finalizeTexture(mCanvas, maxAnisotropy, 2, 2, true);
  const metalNormal = heightToNormalTexture(mhCanvas, 2.0, maxAnisotropy, 2, 2);

  // 7b. Window Glass Pane (dusty edges + subtle diagonal reflection sheen)
  const [glCanvas, glCtx] = makeCanvas(128, 128);
  const glGrad = glCtx.createLinearGradient(0, 0, 128, 128);
  glGrad.addColorStop(0, 'rgba(148, 184, 198, 0.38)');
  glGrad.addColorStop(0.45, 'rgba(198, 224, 232, 0.52)');
  glGrad.addColorStop(0.55, 'rgba(120, 152, 165, 0.25)');
  glGrad.addColorStop(1, 'rgba(135, 165, 178, 0.42)');
  glCtx.fillStyle = glGrad;
  glCtx.fillRect(0, 0, 128, 128);
  glCtx.strokeStyle = 'rgba(220, 238, 245, 0.48)';
  glCtx.lineWidth = 4;
  glCtx.strokeRect(2, 2, 124, 124);
  const glassPane = finalizeTexture(glCanvas, 1, 1, 1, true);
  glassPane.wrapS = THREE.ClampToEdgeWrapping;
  glassPane.wrapT = THREE.ClampToEdgeWrapping;

  // 8. Sandbag Weave
  const [sbCanvas, sbCtx] = makeCanvas(128, 128);
  sbCtx.fillStyle = '#8b7e63';
  sbCtx.fillRect(0, 0, 128, 128);
  sbCtx.strokeStyle = 'rgba(65,56,42,0.42)';
  for (let i = 0; i < 128; i += 4) {
    sbCtx.beginPath();
    sbCtx.moveTo(i, 0);
    sbCtx.lineTo(i, 128);
    sbCtx.moveTo(0, i);
    sbCtx.lineTo(128, i);
    sbCtx.stroke();
  }
  const sandbag = finalizeTexture(sbCanvas, maxAnisotropy, 2, 1, true);

  // 9a. Digital / Woodland Tactical Camo (Allies)
  const [caCanvas, caCtx] = makeCanvas(256, 256);
  caCtx.fillStyle = '#3c4635';
  caCtx.fillRect(0, 0, 256, 256);
  const camoColors = ['#262e21', '#4e5940', '#605a44', '#1d221a'];
  for (let i = 0; i < 240; i++) {
    caCtx.fillStyle = camoColors[i % camoColors.length];
    caCtx.fillRect(
      Math.random() * 256,
      Math.random() * 256,
      6 + Math.random() * 18,
      4 + Math.random() * 12
    );
  }
  const camo = finalizeTexture(caCanvas, maxAnisotropy, 1, 1, true);

  // 9b. Enemy Dark Arid / Slate Camo
  const [ecCanvas, ecCtx] = makeCanvas(256, 256);
  ecCtx.fillStyle = '#3d3731';
  ecCtx.fillRect(0, 0, 256, 256);
  const ecColors = ['#292420', '#50463d', '#343638', '#1e1b18'];
  for (let i = 0; i < 240; i++) {
    ecCtx.fillStyle = ecColors[i % ecColors.length];
    ecCtx.fillRect(
      Math.random() * 256,
      Math.random() * 256,
      6 + Math.random() * 18,
      4 + Math.random() * 12
    );
  }
  const enemyCamo = finalizeTexture(ecCanvas, maxAnisotropy, 1, 1, true);

  // 10. Soft Volumetric Smoke Sprite
  const [smCanvas, smCtx] = makeCanvas(128, 128);
  const smGrad = smCtx.createRadialGradient(64, 64, 6, 64, 64, 62);
  smGrad.addColorStop(0, 'rgba(235,235,228,0.92)');
  smGrad.addColorStop(0.45, 'rgba(145,145,140,0.5)');
  smGrad.addColorStop(1, 'rgba(60,60,60,0)');
  smCtx.fillStyle = smGrad;
  smCtx.fillRect(0, 0, 128, 128);
  const smoke = finalizeTexture(smCanvas, 1, 1, 1, true);
  smoke.wrapS = THREE.ClampToEdgeWrapping;
  smoke.wrapT = THREE.ClampToEdgeWrapping;

  // 10b. Bright Explosion Fireball / Spark Sprite
  const [spCanvas, spCtx] = makeCanvas(128, 128);
  const spGrad = spCtx.createRadialGradient(64, 64, 2, 64, 64, 60);
  spGrad.addColorStop(0, 'rgba(255,250,220,1)');
  spGrad.addColorStop(0.28, 'rgba(255,180,70,0.92)');
  spGrad.addColorStop(0.65, 'rgba(220,75,20,0.45)');
  spGrad.addColorStop(1, 'rgba(120,20,0,0)');
  spCtx.fillStyle = spGrad;
  spCtx.fillRect(0, 0, 128, 128);
  const spark = finalizeTexture(spCanvas, 1, 1, 1, true);
  spark.wrapS = THREE.ClampToEdgeWrapping;
  spark.wrapT = THREE.ClampToEdgeWrapping;

  // 10c. Rain Streak Particle Sprite (thin vertical teardrop streak — eliminates white square particles)
  const [rsCanvas, rsCtx] = makeCanvas(16, 128);
  const rsGrad = rsCtx.createLinearGradient(8, 0, 8, 128);
  rsGrad.addColorStop(0, 'rgba(200,222,235,0)');
  rsGrad.addColorStop(0.35, 'rgba(215,232,245,0.65)');
  rsGrad.addColorStop(0.85, 'rgba(235,245,255,0.95)');
  rsGrad.addColorStop(1, 'rgba(235,245,255,0)');
  rsCtx.fillStyle = rsGrad;
  rsCtx.beginPath();
  rsCtx.ellipse(8, 64, 2.2, 58, 0, 0, Math.PI * 2);
  rsCtx.fill();
  const rainStreak = finalizeTexture(rsCanvas, 1, 1, 1, true);
  rainStreak.wrapS = THREE.ClampToEdgeWrapping;
  rainStreak.wrapT = THREE.ClampToEdgeWrapping;

  // 10d. Snowflake Particle Sprite
  const [sfCanvas, sfCtx] = makeCanvas(64, 64);
  const sfGrad = sfCtx.createRadialGradient(32, 32, 1, 32, 32, 28);
  sfGrad.addColorStop(0, 'rgba(255,255,255,0.98)');
  sfGrad.addColorStop(0.38, 'rgba(232,242,255,0.72)');
  sfGrad.addColorStop(1, 'rgba(220,235,255,0)');
  sfCtx.fillStyle = sfGrad;
  sfCtx.fillRect(0, 0, 64, 64);
  const snowFlake = finalizeTexture(sfCanvas, 1, 1, 1, true);
  snowFlake.wrapS = THREE.ClampToEdgeWrapping;
  snowFlake.wrapT = THREE.ClampToEdgeWrapping;

  // 10e. Soft Radial Dust / Ember Mote Sprite
  const [dmCanvas, dmCtx] = makeCanvas(64, 64);
  const dmGrad = dmCtx.createRadialGradient(32, 32, 1, 32, 32, 30);
  dmGrad.addColorStop(0, 'rgba(245,242,230,0.85)');
  dmGrad.addColorStop(0.45, 'rgba(220,218,204,0.38)');
  dmGrad.addColorStop(1, 'rgba(200,200,190,0)');
  dmCtx.fillStyle = dmGrad;
  dmCtx.fillRect(0, 0, 64, 64);
  const dustMote = finalizeTexture(dmCanvas, 1, 1, 1, true);
  dustMote.wrapS = THREE.ClampToEdgeWrapping;
  dustMote.wrapT = THREE.ClampToEdgeWrapping;

  // 10f. Boot Tread Footprint Decal
  const [bpCanvas, bpCtx] = makeCanvas(64, 128);
  bpCtx.fillStyle = 'rgba(18,16,14,0.58)';
  // Forefoot sole
  bpCtx.beginPath();
  bpCtx.ellipse(32, 42, 15, 28, 0, 0, Math.PI * 2);
  bpCtx.fill();
  // Heel block
  bpCtx.beginPath();
  bpCtx.ellipse(32, 96, 13, 18, 0, 0, Math.PI * 2);
  bpCtx.fill();
  // Tread grooves
  bpCtx.clearRect(16, 30, 32, 3);
  bpCtx.clearRect(16, 44, 32, 3);
  bpCtx.clearRect(16, 58, 32, 3);
  bpCtx.clearRect(18, 92, 28, 3);
  const bootPrint = finalizeTexture(bpCanvas, 1, 1, 1, true);
  bootPrint.wrapS = THREE.ClampToEdgeWrapping;
  bootPrint.wrapT = THREE.ClampToEdgeWrapping;

  // 11. Contact Shadow
  const [csCanvas, csCtx] = makeCanvas(128, 128);
  const csGrad = csCtx.createRadialGradient(64, 64, 4, 64, 64, 60);
  csGrad.addColorStop(0, 'rgba(0,0,0,0.68)');
  csGrad.addColorStop(0.6, 'rgba(0,0,0,0.28)');
  csGrad.addColorStop(1, 'rgba(0,0,0,0)');
  csCtx.fillStyle = csGrad;
  csCtx.fillRect(0, 0, 128, 128);
  const contactShadow = finalizeTexture(csCanvas, 1, 1, 1, true);
  contactShadow.wrapS = THREE.ClampToEdgeWrapping;
  contactShadow.wrapT = THREE.ClampToEdgeWrapping;

  // 12. Scorch Mark Crater Decal
  const [scCanvas, scCtx] = makeCanvas(128, 128);
  const scGrad = scCtx.createRadialGradient(64, 64, 8, 64, 64, 58);
  scGrad.addColorStop(0, 'rgba(10,8,7,0.95)');
  scGrad.addColorStop(0.45, 'rgba(32,24,18,0.72)');
  scGrad.addColorStop(1, 'rgba(20,18,16,0)');
  scCtx.fillStyle = scGrad;
  scCtx.fillRect(0, 0, 128, 128);
  const scorch = finalizeTexture(scCanvas, 1, 1, 1, true);
  scorch.wrapS = THREE.ClampToEdgeWrapping;
  scorch.wrapT = THREE.ClampToEdgeWrapping;

  // 12b. Wind-rippled Sand & Normal Map
  const [saCanvas, saCtx] = makeCanvas(512, 512);
  const [saHeight, saHCtx] = makeCanvas(512, 512);
  saCtx.fillStyle = '#c8b489';
  saCtx.fillRect(0, 0, 512, 512);
  saHCtx.fillStyle = '#808080';
  saHCtx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 3) {
    const wave = Math.sin(y * 0.14) * 14 + Math.cos(y * 0.07) * 6;
    saCtx.fillStyle = wave > 0 ? 'rgba(235,218,180,0.16)' : 'rgba(145,122,82,0.16)';
    saCtx.fillRect(0, y, 512, 2);
    const hv = Math.round(128 + wave * 1.9);
    saHCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    saHCtx.fillRect(0, y, 512, 2);
  }
  for (let i = 0; i < 6500; i++) {
    const sx = Math.random() * 512;
    const sy = Math.random() * 512;
    saCtx.fillStyle = Math.random() > 0.5 ? 'rgba(244,230,196,0.32)' : 'rgba(130,110,76,0.28)';
    saCtx.fillRect(sx, sy, 2, 2);
    const g = 100 + Math.floor(Math.random() * 60);
    saHCtx.fillStyle = `rgb(${g},${g},${g})`;
    saHCtx.fillRect(sx, sy, 2, 2);
  }
  const sand = finalizeTexture(saCanvas, maxAnisotropy, 26, 26, true);
  const sandNormal = heightToNormalTexture(saHeight, 2.2, maxAnisotropy, 26, 26);

  // 12c. Wet Mud / Churn Soil & Normal Map
  const [muCanvas, muCtx] = makeCanvas(512, 512);
  const [muHeight, muHCtx] = makeCanvas(512, 512);
  muCtx.fillStyle = '#3b2e22';
  muCtx.fillRect(0, 0, 512, 512);
  muHCtx.fillStyle = '#808080';
  muHCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 3800; i++) {
    const mx = Math.random() * 512;
    const my = Math.random() * 512;
    const r = 2 + Math.random() * 7;
    const puddle = Math.random() > 0.86;
    muCtx.fillStyle = puddle
      ? 'rgba(28,23,18,0.55)'
      : Math.random() > 0.5
      ? 'rgba(72,56,40,0.42)'
      : 'rgba(42,32,23,0.48)';
    muCtx.beginPath();
    muCtx.ellipse(mx, my, r * 1.4, r, Math.random() * Math.PI, 0, Math.PI * 2);
    muCtx.fill();
    const hv = puddle ? 76 : Math.random() > 0.5 ? 168 : 96;
    muHCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    muHCtx.beginPath();
    muHCtx.arc(mx, my, r, 0, Math.PI * 2);
    muHCtx.fill();
  }
  const mud = finalizeTexture(muCanvas, maxAnisotropy, 24, 24, true);
  const mudNormal = heightToNormalTexture(muHeight, 3.0, maxAnisotropy, 24, 24);

  // 13a. Stylized UAV Composite Panel & Rivets (Dark Tactical Slate)
  const [uCanvas, uCtx] = makeCanvas(256, 256);
  uCtx.fillStyle = '#2d3236';
  uCtx.fillRect(0, 0, 256, 256);
  for (let py = 0; py < 256; py += 64) {
    for (let px = 0; px < 256; px += 64) {
      const tone = 42 + ((px * 3 + py * 5) % 14);
      uCtx.fillStyle = `rgb(${tone},${tone + 4},${tone + 8})`;
      uCtx.fillRect(px + 1, py + 1, 62, 62);
      uCtx.strokeStyle = 'rgba(12,14,16,0.75)';
      uCtx.lineWidth = 2;
      uCtx.strokeRect(px + 1, py + 1, 62, 62);
      uCtx.fillStyle = 'rgba(130,140,148,0.4)';
      for (const rx of [px + 6, px + 58]) {
        for (const ry of [py + 6, py + 58]) {
          uCtx.fillRect(rx, ry, 2, 2);
        }
      }
    }
  }
  // Tactical warning stripe band
  uCtx.fillStyle = 'rgba(166, 66, 44, 0.72)';
  uCtx.fillRect(0, 114, 256, 14);
  uCtx.fillStyle = 'rgba(210, 185, 110, 0.45)';
  for (let sx = 0; sx < 256; sx += 28) {
    uCtx.fillRect(sx, 114, 10, 14);
  }
  for (let i = 0; i < 900; i++) {
    uCtx.fillStyle = Math.random() > 0.5 ? 'rgba(18,20,22,0.22)' : 'rgba(95,102,108,0.16)';
    uCtx.fillRect(Math.random() * 256, Math.random() * 256, 2 + Math.random() * 6, 1.5);
  }
  const uavPanel = finalizeTexture(uCanvas, maxAnisotropy, 1, 1, true);

  // 13b. Stylized UAV Arid / Ochre Camo Variant
  const [udCanvas, udCtx] = makeCanvas(256, 256);
  udCtx.fillStyle = '#9e8b67';
  udCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 65; i++) {
    udCtx.fillStyle = i % 2 === 0 ? 'rgba(124,104,70,0.46)' : 'rgba(176,158,120,0.38)';
    udCtx.beginPath();
    udCtx.ellipse(
      Math.random() * 256,
      Math.random() * 256,
      16 + Math.random() * 34,
      10 + Math.random() * 22,
      Math.random() * Math.PI,
      0,
      Math.PI * 2
    );
    udCtx.fill();
  }
  udCtx.strokeStyle = 'rgba(48,40,28,0.48)';
  udCtx.lineWidth = 2;
  for (let g = 0; g < 256; g += 64) {
    udCtx.strokeRect(g + 1, 1, 62, 254);
    udCtx.strokeRect(1, g + 1, 254, 62);
  }
  const uavDesert = finalizeTexture(udCanvas, maxAnisotropy, 1, 1, true);

  // 14. Soft Forest Ground Mist / Low Haze Sprite
  const [msCanvas, msCtx] = makeCanvas(128, 128);
  const msGrad = msCtx.createRadialGradient(64, 64, 8, 64, 64, 62);
  msGrad.addColorStop(0, 'rgba(218, 228, 226, 0.34)');
  msGrad.addColorStop(0.5, 'rgba(195, 210, 212, 0.16)');
  msGrad.addColorStop(1, 'rgba(180, 198, 202, 0)');
  msCtx.fillStyle = msGrad;
  msCtx.fillRect(0, 0, 128, 128);
  const mistPuff = finalizeTexture(msCanvas, 1, 1, 1, true);
  mistPuff.wrapS = THREE.ClampToEdgeWrapping;
  mistPuff.wrapT = THREE.ClampToEdgeWrapping;

  return {
    terrainDetail,
    terrainNormal,
    terrainRoughness,
    snow,
    snowNormal,
    sand,
    sandNormal,
    mud,
    mudNormal,
    gravel,
    gravelNormal,
    bark,
    barkNormal,
    birchBark,
    oakBark,
    foliage,
    leafCluster,
    leafLitter,
    grassBlade,
    concrete,
    concreteNormal,
    asphalt,
    asphaltNormal,
    brick,
    brickNormal,
    plaster,
    plasterNormal,
    roofShingle,
    roofNormal,
    wood,
    woodNormal,
    rustedMetal,
    metalNormal,
    glassPane,
    sandbag,
    camo,
    enemyCamo,
    smoke,
    spark,
    rainStreak,
    snowFlake,
    dustMote,
    bootPrint,
    contactShadow,
    scorch,
    uavPanel,
    uavDesert,
    mistPuff,
  };
}
