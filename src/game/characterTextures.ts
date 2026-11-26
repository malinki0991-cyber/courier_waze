import * as THREE from 'three';
import type {
  CamoPatternId,
  FaceTypeId,
  FacialDetailId,
  GearColorSchemeId,
  HairColorId,
  SkinToneId,
} from '../shared/character';

export interface CharacterTextureBundle {
  camoMap: THREE.CanvasTexture;
  fabricNormal: THREE.CanvasTexture;
  corduraNormal: THREE.CanvasTexture;
  faceMap: THREE.CanvasTexture;
  skinColorHex: number;
  gearColorHex: number;
  gearAccentHex: number;
  hairColorHex: number;
  dispose: () => void;
}

const CAMO_PALETTES: Record<CamoPatternId, [string, string, string, string]> = {
  emr_flora: ['#42523a', '#2c3926', '#616d47', '#1f261b'],
  olive_drab: ['#4e563c', '#454c35', '#5a6345', '#393f2b'],
  ranger_green: ['#454f41', '#3b4437', '#535d4e', '#2e352a'],
  multicam: ['#7d7353', '#5a6042', '#9b8d69', '#493c2b'],
  urban_gray: ['#545b61', '#383e43', '#737b80', '#23272b'],
  desert_tan: ['#9d8b69', '#827150', '#b7a581', '#65563b'],
  arctic_snow: ['#cfd6da', '#aeb8be', '#e2e7ea', '#7b858b'],
  spetsnaz_black: ['#1e2225', '#15181b', '#2b3136', '#101214'],
};

const GEAR_PALETTES: Record<GearColorSchemeId, { main: number; accent: number }> = {
  ranger: { main: 0x454e3c, accent: 0x2c3326 },
  coyote: { main: 0x7b694c, accent: 0x4b3f2d },
  obsidian: { main: 0x22262a, accent: 0x141719 },
  flora: { main: 0x354330, accent: 0x232d1f },
  arctic_white: { main: 0xb7c0c5, accent: 0x6f797f },
};

const SKIN_PALETTES: Record<SkinToneId, { base: string; shade: string; blush: string; hex: number }> = {
  fair: { base: '#d9b195', shade: '#b98d70', blush: '#cf9581', hex: 0xd4ab8e },
  olive: { base: '#c59978', shade: '#9e7456', blush: '#b87f67', hex: 0xc39776 },
  tan: { base: '#ae7d5b', shade: '#875c40', blush: '#9e674d', hex: 0xab7c5b },
  bronze: { base: '#875a3e', shade: '#643f28', blush: '#7b4933', hex: 0x885b3f },
};

const HAIR_HEX: Record<HairColorId, { css: string; hex: number }> = {
  black: { css: '#1a1b1e', hex: 0x1a1b1e },
  dark_brown: { css: '#35271d', hex: 0x35271d },
  chestnut: { css: '#5c3c27', hex: 0x5c3c27 },
  blond: { css: '#ad9164', hex: 0xad9164 },
  ash_gray: { css: '#82878a', hex: 0x82878a },
  red_brown: { css: '#7c4127', hex: 0x7c4127 },
};

// Deterministic PRNG so camo/face patterns stay consistent across rebuilds & multiplayer clients
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function heightCanvasToNormal(
  heightCanvas: HTMLCanvasElement,
  strength: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const src = heightCanvas.getContext('2d')!.getImageData(0, 0, w, h).data;
  const [outCanvas, outCtx] = makeCanvas(w, h);
  const img = outCtx.createImageData(w, h);
  const out = img.data;

  const sample = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255;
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
  outCtx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(outCanvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}

function buildSharedFabricNormals(): {
  ripstop: THREE.CanvasTexture;
  cordura: THREE.CanvasTexture;
} {
  // Ripstop woven cross-hatch
  const [rc, rCtx] = makeCanvas(128, 128);
  rCtx.fillStyle = '#808080';
  rCtx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 2) {
    for (let x = 0; x < 128; x += 2) {
      const weave = ((x + y) % 4 === 0 ? 14 : -10) + ((x % 16 === 0 || y % 16 === 0) ? 24 : 0);
      const v = Math.max(20, Math.min(240, 128 + weave));
      rCtx.fillStyle = `rgb(${v},${v},${v})`;
      rCtx.fillRect(x, y, 2, 2);
    }
  }
  const ripstop = heightCanvasToNormal(rc, 1.5, 4, 4);

  // Heavy Cordura ballistic nylon weave
  const [cc, cCtx] = makeCanvas(128, 128);
  cCtx.fillStyle = '#7e7e7e';
  cCtx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 4) {
    for (let x = 0; x < 128; x += 4) {
      const v = ((x / 4 + y / 4) % 2 === 0) ? 168 : 92;
      cCtx.fillStyle = `rgb(${v},${v},${v})`;
      cCtx.fillRect(x, y, 3, 3);
    }
  }
  const cordura = heightCanvasToNormal(cc, 2.0, 3, 3);
  return { ripstop, cordura };
}

let cachedSharedNormals: { ripstop: THREE.CanvasTexture; cordura: THREE.CanvasTexture } | null = null;
function getSharedNormals() {
  if (!cachedSharedNormals) {
    cachedSharedNormals = buildSharedFabricNormals();
  }
  return cachedSharedNormals;
}

function createCamoTexture(camo: CamoPatternId): THREE.CanvasTexture {
  const palette = CAMO_PALETTES[camo] ?? CAMO_PALETTES.emr_flora;
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = palette[0];
  ctx.fillRect(0, 0, 256, 256);

  const rand = mulberry32(camo.split('').reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 17));
  const isDigital = camo === 'emr_flora' || camo === 'urban_gray';
  const isSolid = camo === 'olive_drab' || camo === 'ranger_green' || camo === 'spetsnaz_black';

  if (isDigital) {
    for (let i = 0; i < 420; i++) {
      const col = palette[1 + Math.floor(rand() * 3)];
      ctx.fillStyle = col;
      const x = Math.floor(rand() * 64) * 4;
      const y = Math.floor(rand() * 64) * 4;
      const w = (1 + Math.floor(rand() * 4)) * 4;
      const h = (1 + Math.floor(rand() * 3)) * 4;
      ctx.fillRect(x, y, w, h);
    }
  } else if (!isSolid) {
    for (let i = 0; i < 150; i++) {
      ctx.fillStyle = palette[1 + Math.floor(rand() * 3)];
      const x = rand() * 256;
      const y = rand() * 256;
      const rx = 8 + rand() * 24;
      const ry = 5 + rand() * 14;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Subtle organic fabric mottling for solid tactical colors
    for (let i = 0; i < 120; i++) {
      ctx.fillStyle = i % 2 === 0 ? palette[1] : palette[2];
      ctx.globalAlpha = 0.22;
      ctx.beginPath();
      ctx.arc(rand() * 256, rand() * 256, 8 + rand() * 20, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // Fine ripstop weave thread grid
  ctx.strokeStyle = 'rgba(0,0,0,0.09)';
  ctx.lineWidth = 1;
  for (let g = 0; g < 256; g += 16) {
    ctx.beginPath();
    ctx.moveTo(g, 0);
    ctx.lineTo(g, 256);
    ctx.moveTo(0, g);
    ctx.lineTo(256, g);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates an anatomical 512x512 face texture aligned to Three.js SphereGeometry UV mapping:
 * front-facing +Z on our head corresponds to u=0.25 or rotated so u=0.5 is directly forward.
 * In characterBuilder we rotate headMesh by rotation.y = -Math.PI / 2 so u=0.5 faces +Z!
 */
function createFaceTexture(
  faceType: FaceTypeId,
  skinTone: SkinToneId,
  facialDetail: FacialDetailId,
  hairColor: HairColorId
): THREE.CanvasTexture {
  const skin = SKIN_PALETTES[skinTone] ?? SKIN_PALETTES.olive;
  const hair = HAIR_HEX[hairColor] ?? HAIR_HEX.dark_brown;
  const [c, ctx] = makeCanvas(512, 512);

  // Base skin fill
  ctx.fillStyle = skin.base;
  ctx.fillRect(0, 0, 512, 512);

  const cx = 256; // front center (+Z after -PI/2 Y rotation)
  // Soft neck / jaw ambient occlusion
  const jawShade = ctx.createLinearGradient(0, 310, 0, 512);
  jawShade.addColorStop(0, 'rgba(0,0,0,0)');
  jawShade.addColorStop(0.5, 'rgba(55,30,18,0.18)');
  jawShade.addColorStop(1, 'rgba(25,14,10,0.42)');
  ctx.fillStyle = jawShade;
  ctx.fillRect(0, 310, 512, 202);

  // Forehead / temple soft depth
  const browGrad = ctx.createRadialGradient(cx, 195, 25, cx, 205, 130);
  browGrad.addColorStop(0, 'rgba(255,235,215,0.12)');
  browGrad.addColorStop(1, 'rgba(40,20,10,0.14)');
  ctx.fillStyle = browGrad;
  ctx.fillRect(90, 90, 332, 260);

  // Cheekbone warm subsurface blush & hollow contour
  for (const dir of [-1, 1]) {
    const ch = ctx.createRadialGradient(cx + dir * 44, 286, 4, cx + dir * 44, 286, 36);
    ch.addColorStop(0, skin.blush);
    ch.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = ch;
    ctx.beginPath();
    ctx.arc(cx + dir * 44, 286, 36, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Under-eye & socket shadow
    const sock = ctx.createRadialGradient(cx + dir * 31, 240, 5, cx + dir * 31, 242, 28);
    sock.addColorStop(0, 'rgba(45,24,14,0.28)');
    sock.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sock;
    ctx.beginPath();
    ctx.ellipse(cx + dir * 31, 242, 26, 17, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Nose bridge highlight & nostrils shadow
  const noseGrad = ctx.createLinearGradient(cx - 10, 232, cx + 10, 232);
  noseGrad.addColorStop(0, 'rgba(60,32,18,0.12)');
  noseGrad.addColorStop(0.5, 'rgba(255,235,220,0.18)');
  noseGrad.addColorStop(1, 'rgba(60,32,18,0.12)');
  ctx.fillStyle = noseGrad;
  ctx.fillRect(cx - 10, 232, 20, 62);

  ctx.fillStyle = 'rgba(42,20,12,0.55)';
  ctx.beginPath();
  ctx.ellipse(cx - 7, 297, 4.5, 3, 0.25, 0, Math.PI * 2);
  ctx.ellipse(cx + 7, 297, 4.5, 3, -0.25, 0, Math.PI * 2);
  ctx.fill();

  // Eyes (sclera + iris + pupil + upper lash line)
  const eyeY = 238;
  const eyeSpread = faceType === 'sharp_recon' ? 32 : 30;
  const irisCol =
    faceType === 'sharp_recon' ? '#3d6370' : faceType === 'veteran_jaw' ? '#4a5d3b' : '#4a3525';

  for (const dir of [-1, 1]) {
    const ex = cx + dir * eyeSpread;
    // Sclera
    ctx.fillStyle = '#ebe8e1';
    ctx.beginPath();
    ctx.ellipse(ex, eyeY, 12.5, 6.2, dir * -0.05, 0, Math.PI * 2);
    ctx.fill();

    // Iris
    ctx.fillStyle = irisCol;
    ctx.beginPath();
    ctx.arc(ex, eyeY, 5.2, 0, Math.PI * 2);
    ctx.fill();

    // Pupil + specular catchlight
    ctx.fillStyle = '#0f1012';
    ctx.beginPath();
    ctx.arc(ex, eyeY, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - 1.5, eyeY - 1.5, 1.1, 0, Math.PI * 2);
    ctx.fill();

    // Upper eyelid crease
    ctx.strokeStyle = 'rgba(30,18,12,0.82)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(ex, eyeY - 1.2, 13, 6.5, dir * -0.05, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();

    // Eyebrow
    ctx.strokeStyle = hair.css;
    ctx.lineWidth = faceType === 'veteran_jaw' ? 5.6 : 4.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ex - dir * 13, eyeY - 12);
    ctx.quadraticCurveTo(ex, eyeY - 16, ex + dir * 13, eyeY - 11);
    ctx.stroke();
  }

  // Lips / mouth
  ctx.fillStyle = 'rgba(130, 74, 62, 0.72)';
  ctx.beginPath();
  ctx.moveTo(cx - 19, 330);
  ctx.quadraticCurveTo(cx, 324, cx + 19, 330);
  ctx.quadraticCurveTo(cx, 338, cx - 19, 330);
  ctx.fill();
  ctx.strokeStyle = 'rgba(55,25,18,0.6)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(cx - 18, 330);
  ctx.quadraticCurveTo(cx, 332, cx + 18, 330);
  ctx.stroke();

  // Face type accents (scar or deep creases)
  if (faceType === 'tactical_scar') {
    ctx.strokeStyle = '#9c584e';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(cx + 18, 212);
    ctx.lineTo(cx + 39, 272);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(245,210,195,0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx + 20, 213);
    ctx.lineTo(cx + 41, 273);
    ctx.stroke();
  } else if (faceType === 'veteran_jaw') {
    ctx.strokeStyle = 'rgba(55,30,18,0.34)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - 32, 304);
    ctx.quadraticCurveTo(cx - 34, 334, cx - 22, 355);
    ctx.moveTo(cx + 32, 304);
    ctx.quadraticCurveTo(cx + 34, 334, cx + 22, 355);
    ctx.stroke();
  }

  // Facial details (stubble, beard, camo paint)
  const rand = mulberry32(4219);
  if (facialDetail === 'stubble' || facialDetail === 'beard') {
    const isFullBeard = facialDetail === 'beard';
    ctx.fillStyle = hair.css;
    ctx.globalAlpha = isFullBeard ? 0.85 : 0.34;
    ctx.beginPath();
    ctx.moveTo(cx - 72, 290);
    ctx.quadraticCurveTo(cx - 64, 388, cx, 396);
    ctx.quadraticCurveTo(cx + 64, 388, cx + 72, 290);
    ctx.lineTo(cx + 48, 326);
    ctx.quadraticCurveTo(cx, 314, cx - 48, 326);
    ctx.closePath();
    ctx.fill();

    // Mustache
    ctx.beginPath();
    ctx.ellipse(cx, 321, 24, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Fine hair speckle
    ctx.globalAlpha = isFullBeard ? 0.45 : 0.38;
    for (let i = 0; i < (isFullBeard ? 900 : 500); i++) {
      const px = cx - 64 + rand() * 128;
      const py = 296 + rand() * 94;
      ctx.fillRect(px, py, 1.5, 2.2);
    }
    ctx.globalAlpha = 1;
  } else if (facialDetail === 'camo_paint') {
    ctx.fillStyle = 'rgba(34, 46, 28, 0.78)';
    ctx.beginPath();
    ctx.moveTo(cx - 78, 250);
    ctx.lineTo(cx - 18, 272);
    ctx.lineTo(cx - 24, 294);
    ctx.lineTo(cx - 82, 274);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(26, 30, 22, 0.72)';
    ctx.beginPath();
    ctx.moveTo(cx + 18, 260);
    ctx.lineTo(cx + 80, 246);
    ctx.lineTo(cx + 84, 272);
    ctx.lineTo(cx + 22, 282);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(72, 82, 48, 0.65)';
    ctx.fillRect(cx - 32, 182, 64, 18);
  }

  // Subtle side hairline shadow at nape/temples
  ctx.fillStyle = hair.css;
  ctx.globalAlpha = 0.25;
  ctx.fillRect(0, 0, 128, 185);
  ctx.fillRect(384, 0, 128, 185);
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createCharacterTextureBundle(params: {
  camoPattern: CamoPatternId;
  gearScheme: GearColorSchemeId;
  faceType: FaceTypeId;
  skinTone: SkinToneId;
  facialDetail: FacialDetailId;
  hairColor: HairColorId;
}): CharacterTextureBundle {
  const normals = getSharedNormals();
  const camoMap = createCamoTexture(params.camoPattern);
  const faceMap = createFaceTexture(
    params.faceType,
    params.skinTone,
    params.facialDetail,
    params.hairColor
  );
  const gearPalette = GEAR_PALETTES[params.gearScheme] ?? GEAR_PALETTES.ranger;
  const skinPalette = SKIN_PALETTES[params.skinTone] ?? SKIN_PALETTES.olive;
  const hairPalette = HAIR_HEX[params.hairColor] ?? HAIR_HEX.dark_brown;

  return {
    camoMap,
    fabricNormal: normals.ripstop,
    corduraNormal: normals.cordura,
    faceMap,
    skinColorHex: skinPalette.hex,
    gearColorHex: gearPalette.main,
    gearAccentHex: gearPalette.accent,
    hairColorHex: hairPalette.hex,
    dispose: () => {
      camoMap.dispose();
      faceMap.dispose();
    },
  };
}
