import * as THREE from 'three';
import type {
  CharacterCustomization,
  StudioAnimationId,
} from '../shared/character';
import { enforceSlotCompatibility } from '../shared/character';
import type { OpticId, PrimaryWeaponId } from './types';
import { createCharacterTextureBundle } from './characterTextures';

export interface DetailedSoldierOptions {
  customization: CharacterCustomization;
  weapon?: PrimaryWeaponId;
  optic?: OpticId;
  isAlly?: boolean;
  teamAccentHex?: number;
  withAnimationMixer?: boolean;
}

export interface StudioAnimationController {
  mixer: THREE.AnimationMixer;
  play: (animId: StudioAnimationId, fadeSec?: number) => void;
  update: (dt: number) => void;
  dispose: () => void;
}

export interface BuiltSoldierRig {
  root: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftLeg: THREE.Group;
  leftKnee: THREE.Group;
  rightLeg: THREE.Group;
  rightKnee: THREE.Group;
  leftArm: THREE.Group;
  leftElbow: THREE.Group;
  rightArm: THREE.Group;
  rightElbow: THREE.Group;
  muzzlePoint: THREE.Object3D;
  muzzleFlash: THREE.Mesh;
  hitMeshes: THREE.Mesh[];
  headMesh: THREE.Mesh;
  lodDetails: THREE.Object3D[];
  shadowMeshes: THREE.Mesh[];
  studioAnim?: StudioAnimationController;
  disposeResources: () => void;
}

const headGeoCache = new Map<string, THREE.BufferGeometry>();
const torsoGeoCache = new Map<string, THREE.BufferGeometry>();
const limbGeoCache = new Map<string, THREE.BufferGeometry>();
let sharedBootGeos: { upper: THREE.BufferGeometry; sole: THREE.BufferGeometry } | null = null;
let sharedPalmGeo: THREE.BufferGeometry | null = null;
const fingerCapsuleCache = new Map<string, THREE.BufferGeometry>();

export function applySoldierRigLOD(
  rig: { lodDetails?: THREE.Object3D[]; shadowMeshes?: THREE.Mesh[]; lastLodDetail?: boolean; lastLodShadow?: boolean },
  distSq: number,
  detailDistSq: number,
  shadowDistSq: number
): void {
  const showDetail = distSq <= detailDistSq;
  if (rig.lodDetails && rig.lastLodDetail !== showDetail) {
    rig.lastLodDetail = showDetail;
    for (let i = 0; i < rig.lodDetails.length; i++) {
      rig.lodDetails[i].visible = showDetail;
    }
  }
  const castSh = shadowDistSq > 0 && distSq <= shadowDistSq;
  if (rig.shadowMeshes && rig.lastLodShadow !== castSh) {
    rig.lastLodShadow = castSh;
    for (let i = 0; i < rig.shadowMeshes.length; i++) {
      rig.shadowMeshes[i].castShadow = castSh;
    }
  }
}

function sculptHumanHeadGeometry(faceType: CharacterCustomization['faceType']): THREE.BufferGeometry {
  const cached = headGeoCache.get(faceType);
  if (cached) return cached;

  const geo = new THREE.SphereGeometry(0.114, 24, 18);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();

  const jawWidth = faceType === 'veteran_jaw' ? 0.92 : faceType === 'sharp_recon' ? 0.78 : 0.85;
  const cheekScale = faceType === 'sharp_recon' ? 0.94 : 1.0;

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // Elongate head slightly vertically (cranium height) and front-to-back
    v.y *= 1.18;
    v.z *= 1.07;

    // Taper lower jaw & sculpt chin (+Z is front)
    if (v.y < 0.01) {
      const t = Math.min(1, -v.y / 0.13);
      v.x *= 1 - t * (1 - jawWidth * 0.72);
      if (v.z > 0) {
        // Project chin subtly forward, pull under-chin inward
        v.z += (1 - t) * 0.016 - t * 0.014;
      } else {
        // Taper back of neck/occiput
        v.z *= 1 - t * 0.25;
      }
    }

    // Cheekbone & brow ridge shaping (+Z front)
    if (v.z > 0.02) {
      // Brow ridge around y = 0.032..0.055
      if (v.y > 0.024 && v.y < 0.062 && Math.abs(v.x) < 0.075) {
        v.z += 0.008 * (1 - Math.abs(v.y - 0.042) / 0.022);
      }
      // Subtle eye-socket indentation around y = 0.006..0.026
      if (v.y > 0.004 && v.y < 0.026 && Math.abs(v.x) > 0.016 && Math.abs(v.x) < 0.058) {
        v.z -= 0.006;
      }
      // Cheekbone contour
      if (v.y > -0.035 && v.y < 0.005 && Math.abs(v.x) > 0.035) {
        v.x *= cheekScale;
        v.z += 0.006;
      }
    }

    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  geo.userData.sharedResource = true;
  headGeoCache.set(faceType, geo);
  return geo;
}

function sculptTorsoGeometry(
  widthScale: number,
  depthScale: number,
  topStyle: CharacterCustomization['top']
): THREE.BufferGeometry {
  const key = `${widthScale.toFixed(2)}:${depthScale.toFixed(2)}:${topStyle}`;
  const cached = torsoGeoCache.get(key);
  if (cached) return cached;

  const bulk = topStyle === 'hooded_anorak' ? 1.07 : topStyle === 'field_jacket' ? 1.04 : topStyle === 'tactical_tshirt' ? 0.97 : 1.0;
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.01, 0.0),
    new THREE.Vector2(0.155 * widthScale * bulk, 0.02),
    new THREE.Vector2(0.152 * widthScale * bulk, 0.11),
    new THREE.Vector2(0.148 * widthScale * bulk, 0.21), // tapered waist/obliques
    new THREE.Vector2(0.178 * widthScale * bulk, 0.34), // ribcage
    new THREE.Vector2(0.198 * widthScale * bulk, 0.45), // upper chest / lats
    new THREE.Vector2(0.172 * widthScale * bulk, 0.52), // shoulder slope
    new THREE.Vector2(0.088 * bulk, 0.56),              // collar base
    new THREE.Vector2(0.01, 0.565),
  ];
  const geo = new THREE.LatheGeometry(pts, 16);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // Oval torso cross-section (wider X than Z)
    v.z *= 0.68 * depthScale;
    v.x *= 1.08;

    // Pectoral chest fullness on front (+Z)
    if (v.y > 0.27 && v.y < 0.49 && v.z > 0.02) {
      const hFrac = Math.sin(((v.y - 0.27) / 0.22) * Math.PI);
      const xFrac = Math.max(0, 1 - Math.abs(v.x) / 0.19);
      v.z += hFrac * xFrac * 0.024;
    }

    // Spine groove in back (-Z)
    if (v.z < -0.04 && Math.abs(v.x) < 0.045 && v.y > 0.12 && v.y < 0.48) {
      v.z += 0.012 * (1 - Math.abs(v.x) / 0.045);
    }

    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  geo.userData.sharedResource = true;
  torsoGeoCache.set(key, geo);
  return geo;
}

function makeLatheLimb(radii: [number, number][], segs = 12): THREE.BufferGeometry {
  const key = `${segs}:${radii.map(([r, y]) => `${r.toFixed(3)},${y.toFixed(2)}`).join('|')}`;
  const cached = limbGeoCache.get(key);
  if (cached) return cached;

  const pts = radii.map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(pts, segs);
  geo.computeVertexNormals();
  geo.userData.sharedResource = true;
  limbGeoCache.set(key, geo);
  return geo;
}

function makeBootGeometry(): { upper: THREE.BufferGeometry; sole: THREE.BufferGeometry } {
  if (sharedBootGeos) return sharedBootGeos;

  // Sole profile in XY then extruded along Y (after rotation)
  const soleShape = new THREE.Shape();
  soleShape.moveTo(-0.056, -0.075);
  soleShape.lineTo(0.056, -0.075);
  soleShape.quadraticCurveTo(0.064, 0.04, 0.054, 0.155);
  soleShape.quadraticCurveTo(0, 0.185, -0.054, 0.155);
  soleShape.quadraticCurveTo(-0.064, 0.04, -0.056, -0.075);

  const sole = new THREE.ExtrudeGeometry(soleShape, {
    depth: 0.032,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: 0.005,
    bevelThickness: 0.005,
  });
  sole.rotateX(Math.PI / 2);
  sole.userData.sharedResource = true;

  const upperShape = new THREE.Shape();
  upperShape.moveTo(-0.05, -0.068);
  upperShape.lineTo(0.05, -0.068);
  upperShape.quadraticCurveTo(0.056, 0.04, 0.046, 0.145);
  upperShape.quadraticCurveTo(0, 0.172, -0.046, 0.145);
  upperShape.quadraticCurveTo(-0.056, 0.04, -0.05, -0.068);

  const upper = new THREE.ExtrudeGeometry(upperShape, {
    depth: 0.078,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: 0.008,
    bevelThickness: 0.012,
  });
  upper.rotateX(Math.PI / 2);
  upper.userData.sharedResource = true;

  sharedBootGeos = { upper, sole };
  return sharedBootGeos;
}

function makeBeveledPlateGeometry(w: number, h: number, d: number, bevel = 0.01): THREE.BufferGeometry {
  const hw = w * 0.5 - bevel;
  const hh = h * 0.5 - bevel;
  const shape = new THREE.Shape();
  shape.moveTo(-hw * 0.78, hh);
  shape.lineTo(hw * 0.78, hh);
  shape.lineTo(hw, hh * 0.45);
  shape.lineTo(hw * 0.96, -hh);
  shape.lineTo(-hw * 0.96, -hh);
  shape.lineTo(-hw, hh * 0.45);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.006, d - bevel * 2),
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: bevel,
    bevelThickness: bevel,
  });
  geo.center();
  return geo;
}

function makeCurvedBrimGeometry(innerR: number, outerR: number, arc = Math.PI * 0.78): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const start = -arc * 0.5;
  const end = arc * 0.5;
  shape.absarc(0, 0, outerR, start, end, false);
  shape.absarc(0, 0, innerR, end, start, true);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.008,
    bevelEnabled: true,
    bevelSegments: 1,
    bevelSize: 0.002,
    bevelThickness: 0.002,
  });
  geo.rotateX(Math.PI / 2);
  return geo;
}

function getCachedFingerCapsule(r: number, len: number): THREE.BufferGeometry {
  const key = `${r.toFixed(4)}:${len.toFixed(4)}`;
  let g = fingerCapsuleCache.get(key);
  if (!g) {
    g = new THREE.CapsuleGeometry(r, len, 3, 5);
    g.userData.sharedResource = true;
    fingerCapsuleCache.set(key, g);
  }
  return g;
}

function buildArticulatedHand(
  side: -1 | 1,
  skinMat: THREE.Material,
  gloveMat: THREE.Material,
  knuckleMat: THREE.Material,
  glovesStyle: CharacterCustomization['gloves'],
  fingerCurl = 0.95,
  lodDetails?: THREE.Object3D[]
): THREE.Group {
  const hand = new THREE.Group();
  const hasGloves = glovesStyle !== 'none';
  const fingerless = glovesStyle === 'fingerless';
  const palmMat = hasGloves ? gloveMat : skinMat;
  const fingerTipMat = !hasGloves || fingerless ? skinMat : gloveMat;

  // Sculpted beveled palm (cached shared geometry)
  if (!sharedPalmGeo) {
    const palmShape = new THREE.Shape();
    palmShape.moveTo(-0.032, -0.042);
    palmShape.lineTo(0.032, -0.042);
    palmShape.lineTo(0.035, 0.032);
    palmShape.lineTo(-0.035, 0.032);
    palmShape.closePath();
    sharedPalmGeo = new THREE.ExtrudeGeometry(palmShape, {
      depth: 0.022,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.005,
      bevelThickness: 0.005,
    });
    sharedPalmGeo.center();
    sharedPalmGeo.rotateX(Math.PI / 2);
    sharedPalmGeo.userData.sharedResource = true;
  }

  const palm = new THREE.Mesh(sharedPalmGeo, palmMat);
  hand.add(palm);

  const fingerGroup = new THREE.Group();
  if (glovesStyle === 'armored_knuckle' || glovesStyle === 'tactical_full') {
    const knuckle = new THREE.Mesh(
      new THREE.BoxGeometry(0.068, 0.015, 0.022),
      knuckleMat
    );
    knuckle.position.set(0, 0.014, 0.022);
    fingerGroup.add(knuckle);
  }

  // Four articulated fingers (proximal + distal phalanx)
  const fingerLens = [0.034, 0.038, 0.036, 0.029];
  for (let i = 0; i < 4; i++) {
    const fx = (-0.024 + i * 0.016) * -side;
    const proxLen = fingerLens[i];
    const proxGeo = getCachedFingerCapsule(0.0062, proxLen * 0.55);
    const prox = new THREE.Mesh(proxGeo, hasGloves ? gloveMat : skinMat);
    prox.position.set(fx, -0.005, 0.048);
    prox.rotation.x = Math.PI / 2 - fingerCurl * 0.48;
    fingerGroup.add(prox);

    const distGeo = getCachedFingerCapsule(0.0054, proxLen * 0.45);
    const dist = new THREE.Mesh(distGeo, fingerTipMat);
    dist.position.set(fx, -0.019 * fingerCurl, 0.066);
    dist.rotation.x = Math.PI / 2 - fingerCurl * 1.08;
    fingerGroup.add(dist);
  }

  // Articulated thumb
  const thumbGeo = getCachedFingerCapsule(0.0072, 0.028);
  const thumb = new THREE.Mesh(thumbGeo, fingerTipMat);
  thumb.position.set(-side * 0.038, -0.004, 0.026);
  thumb.rotation.set(Math.PI / 2 - 0.55, 0, side * 0.45);
  fingerGroup.add(thumb);

  hand.add(fingerGroup);
  if (lodDetails) lodDetails.push(fingerGroup);

  return hand;
}

function buildWeaponMesh(
  weaponId: PrimaryWeaponId,
  opticId: OpticId,
  gunMetal: THREE.Material,
  polymerMat: THREE.Material,
  darkMat: THREE.Material
): { rifleGroup: THREE.Group; barrelLen: number } {
  const isSvd = weaponId === 'svd';
  const isPkp = weaponId === 'pkp';
  const isVal = weaponId === 'val';

  const rifleGroup = new THREE.Group();

  const recLen = isSvd ? 0.52 : isPkp ? 0.48 : 0.44;
  const receiver = new THREE.Mesh(
    new THREE.BoxGeometry(isPkp ? 0.066 : 0.052, isPkp ? 0.098 : 0.084, recLen),
    gunMetal
  );
  receiver.castShadow = true;
  rifleGroup.add(receiver);

  // Pistol grip
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.095, 0.042), polymerMat);
  grip.position.set(0, -0.068, -0.1);
  grip.rotation.x = 0.28;
  rifleGroup.add(grip);

  // Stock
  const stockMat = isSvd ? new THREE.MeshStandardMaterial({ color: 0x5c3e28, roughness: 0.7 }) : polymerMat;
  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.096, 0.22), stockMat);
  stock.position.set(0, -0.012, -recLen * 0.5 - 0.09);
  rifleGroup.add(stock);

  // Handguard
  const handguard = new THREE.Mesh(
    new THREE.BoxGeometry(isPkp ? 0.064 : 0.054, 0.062, isSvd ? 0.28 : 0.24),
    isSvd ? stockMat : polymerMat
  );
  handguard.position.set(0, 0.006, recLen * 0.35 + 0.06);
  rifleGroup.add(handguard);

  // Barrel & muzzle / suppressor
  const barrelLen = isSvd ? 0.56 : isPkp ? 0.48 : isVal ? 0.38 : 0.36;
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(isVal ? 0.023 : 0.013, isVal ? 0.023 : 0.013, barrelLen, 10),
    gunMetal
  );
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.016, recLen * 0.5 + barrelLen * 0.5 - 0.02);
  rifleGroup.add(barrel);

  const muzzle = new THREE.Mesh(
    new THREE.CylinderGeometry(isVal ? 0.025 : 0.018, isVal ? 0.025 : 0.018, isVal ? 0.22 : 0.11, 10),
    darkMat
  );
  muzzle.rotation.x = Math.PI / 2;
  muzzle.position.set(0, 0.016, recLen * 0.5 + barrelLen + (isVal ? 0.06 : 0.02));
  rifleGroup.add(muzzle);

  // Magazine or ammo box
  const mag = new THREE.Mesh(
    isPkp
      ? new THREE.BoxGeometry(0.115, 0.13, 0.145)
      : new THREE.BoxGeometry(0.034, isSvd ? 0.11 : 0.165, 0.062),
    isPkp ? new THREE.MeshStandardMaterial({ color: 0x3b4534, roughness: 0.65, metalness: 0.25 }) : polymerMat
  );
  mag.position.set(0, -0.095, 0.075);
  mag.rotation.x = isPkp ? 0 : 0.22;
  rifleGroup.add(mag);

  // Optic attachment
  if (opticId !== 'iron') {
    const lensMat = new THREE.MeshStandardMaterial({
      color: opticId === 'thermal' ? 0x1e4a4e : 0x203b48,
      emissive: opticId === 'thermal' ? 0x0f3b38 : 0x0b222a,
      emissiveIntensity: 0.55,
      roughness: 0.1,
      metalness: 0.75,
    });
    if (opticId === 'holo') {
      const hood = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.044, 0.088), darkMat);
      hood.position.set(0, 0.062, 0.02);
      const lens = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.026, 0.012), lensMat);
      lens.position.set(0, 0.064, 0.02);
      rifleGroup.add(hood, lens);
    } else {
      const tubeLen = opticId === 'thermal' ? 0.19 : 0.22;
      const scope = new THREE.Mesh(
        new THREE.CylinderGeometry(0.022, 0.024, tubeLen, 12),
        darkMat
      );
      scope.rotation.x = Math.PI / 2;
      scope.position.set(0, 0.064, 0.02);
      const frontLens = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.01, 10), lensMat);
      frontLens.rotation.x = Math.PI / 2;
      frontLens.position.set(0, 0.064, 0.02 + tubeLen * 0.5);
      rifleGroup.add(scope, frontLens);
    }
  }

  return { rifleGroup, barrelLen };
}

function createStudioAnimationClips(rig: {
  root: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftLeg: THREE.Group;
  leftKnee: THREE.Group;
  rightLeg: THREE.Group;
  rightKnee: THREE.Group;
  leftArm: THREE.Group;
  leftElbow: THREE.Group;
  rightArm: THREE.Group;
  rightElbow: THREE.Group;
}): Record<StudioAnimationId, THREE.AnimationClip> {
  const qTrack = (nodeName: string, times: number[], eulers: [number, number, number][]) => {
    const vals: number[] = [];
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    for (const [rx, ry, rz] of eulers) {
      e.set(rx, ry, rz, 'XYZ');
      q.setFromEuler(e);
      vals.push(q.x, q.y, q.z, q.w);
    }
    return new THREE.QuaternionKeyframeTrack(`${nodeName}.quaternion`, times, vals);
  };

  const pTrack = (nodeName: string, times: number[], positions: [number, number, number][]) => {
    const vals: number[] = [];
    for (const [x, y, z] of positions) {
      vals.push(x, y, z);
    }
    return new THREE.VectorKeyframeTrack(`${nodeName}.position`, times, vals);
  };

  // 1. Tactical Stance (ready weapon pose with subtle breathing + scan)
  const stance = new THREE.AnimationClip('stance', 3.2, [
    pTrack('torso', [0, 1.6, 3.2], [[0, 0.9, 0], [0, 0.914, 0], [0, 0.9, 0]]),
    qTrack('torso', [0, 1.6, 3.2], [[0.04, -0.06, 0], [0.06, -0.04, 0], [0.04, -0.06, 0]]),
    qTrack('head', [0, 0.9, 1.9, 3.2], [[0.02, 0.06, 0], [0.0, 0.14, 0], [0.03, -0.06, 0], [0.02, 0.06, 0]]),
    qTrack('leftLeg', [0, 3.2], [[0.08, 0, 0.05], [0.08, 0, 0.05]]),
    qTrack('leftKnee', [0, 3.2], [[0.08, 0, 0], [0.08, 0, 0]]),
    qTrack('rightLeg', [0, 3.2], [[-0.08, 0, -0.05], [-0.08, 0, -0.05]]),
    qTrack('rightKnee', [0, 3.2], [[0.14, 0, 0], [0.14, 0, 0]]),
    qTrack('leftArm', [0, 1.6, 3.2], [[0.02, 0, 0], [-0.02, 0, 0], [0.02, 0, 0]]),
    qTrack('rightArm', [0, 1.6, 3.2], [[0.02, 0, 0], [-0.02, 0, 0], [0.02, 0, 0]]),
    qTrack('leftElbow', [0, 3.2], [[0, 0, 0], [0, 0, 0]]),
    qTrack('rightElbow', [0, 3.2], [[0, 0, 0], [0, 0, 0]]),
    qTrack('root', [0, 3.2], [[0, 0, 0], [0, 0, 0]]),
  ]);

  // 2. Relaxed Idle (low-ready relaxed weapon, gentle weight shift)
  const idle = new THREE.AnimationClip('idle', 4.0, [
    pTrack('torso', [0, 2.0, 4.0], [[0, 0.9, 0], [0, 0.912, 0], [0, 0.9, 0]]),
    qTrack('torso', [0, 2.0, 4.0], [[0.01, 0.04, 0.02], [0.02, -0.04, -0.02], [0.01, 0.04, 0.02]]),
    qTrack('head', [0, 1.2, 2.6, 4.0], [[-0.02, -0.05, 0], [0.02, 0.16, 0], [-0.01, -0.14, 0], [-0.02, -0.05, 0]]),
    qTrack('leftArm', [0, 2.0, 4.0], [[0.24, 0, 0.04], [0.27, 0, 0.04], [0.24, 0, 0.04]]),
    qTrack('rightArm', [0, 2.0, 4.0], [[0.26, 0, -0.04], [0.29, 0, -0.04], [0.26, 0, -0.04]]),
    qTrack('leftElbow', [0, 4.0], [[0.18, 0, 0], [0.18, 0, 0]]),
    qTrack('rightElbow', [0, 4.0], [[0.22, 0, 0], [0.22, 0, 0]]),
    qTrack('leftLeg', [0, 4.0], [[0.02, 0, 0.04], [0.02, 0, 0.04]]),
    qTrack('rightLeg', [0, 4.0], [[-0.02, 0, -0.04], [-0.02, 0, -0.04]]),
    qTrack('leftKnee', [0, 4.0], [[0.04, 0, 0], [0.04, 0, 0]]),
    qTrack('rightKnee', [0, 4.0], [[0.06, 0, 0], [0.06, 0, 0]]),
    qTrack('root', [0, 4.0], [[0, 0, 0], [0, 0, 0]]),
  ]);

  // 3. Tactical Walk cycle
  const walk = new THREE.AnimationClip('walk', 1.2, [
    pTrack('torso', [0, 0.3, 0.6, 0.9, 1.2], [
      [0, 0.89, 0],
      [0, 0.92, 0],
      [0, 0.89, 0],
      [0, 0.92, 0],
      [0, 0.89, 0],
    ]),
    qTrack('torso', [0, 0.3, 0.6, 0.9, 1.2], [
      [0.05, 0.05, 0.02],
      [0.06, 0, 0],
      [0.05, -0.05, -0.02],
      [0.06, 0, 0],
      [0.05, 0.05, 0.02],
    ]),
    qTrack('head', [0, 0.6, 1.2], [[0.02, -0.04, 0], [0.02, 0.04, 0], [0.02, -0.04, 0]]),
    qTrack('leftLeg', [0, 0.3, 0.6, 0.9, 1.2], [
      [-0.42, 0, 0],
      [0.04, 0, 0],
      [0.42, 0, 0],
      [0.08, 0, 0],
      [-0.42, 0, 0],
    ]),
    qTrack('rightLeg', [0, 0.3, 0.6, 0.9, 1.2], [
      [0.42, 0, 0],
      [0.08, 0, 0],
      [-0.42, 0, 0],
      [0.04, 0, 0],
      [0.42, 0, 0],
    ]),
    qTrack('leftKnee', [0, 0.3, 0.6, 0.9, 1.2], [
      [0.14, 0, 0],
      [0.52, 0, 0],
      [0.12, 0, 0],
      [0.18, 0, 0],
      [0.14, 0, 0],
    ]),
    qTrack('rightKnee', [0, 0.3, 0.6, 0.9, 1.2], [
      [0.12, 0, 0],
      [0.18, 0, 0],
      [0.14, 0, 0],
      [0.52, 0, 0],
      [0.12, 0, 0],
    ]),
    qTrack('leftArm', [0, 0.6, 1.2], [[0.08, 0, 0], [0.14, 0, 0], [0.08, 0, 0]]),
    qTrack('rightArm', [0, 0.6, 1.2], [[0.14, 0, 0], [0.08, 0, 0], [0.14, 0, 0]]),
    qTrack('leftElbow', [0, 1.2], [[0.04, 0, 0], [0.04, 0, 0]]),
    qTrack('rightElbow', [0, 1.2], [[0.04, 0, 0], [0.04, 0, 0]]),
    qTrack('root', [0, 1.2], [[0, 0, 0], [0, 0, 0]]),
  ]);

  // 4. Sprint / Run cycle
  const run = new THREE.AnimationClip('run', 0.76, [
    pTrack('torso', [0, 0.19, 0.38, 0.57, 0.76], [
      [0, 0.87, 0],
      [0, 0.935, 0],
      [0, 0.87, 0],
      [0, 0.935, 0],
      [0, 0.87, 0],
    ]),
    qTrack('torso', [0, 0.19, 0.38, 0.57, 0.76], [
      [0.18, 0.08, 0.03],
      [0.2, 0, 0],
      [0.18, -0.08, -0.03],
      [0.2, 0, 0],
      [0.18, 0.08, 0.03],
    ]),
    qTrack('head', [0, 0.38, 0.76], [[-0.08, -0.06, 0], [-0.08, 0.06, 0], [-0.08, -0.06, 0]]),
    qTrack('leftLeg', [0, 0.19, 0.38, 0.57, 0.76], [
      [-0.75, 0, 0],
      [0.06, 0, 0],
      [0.72, 0, 0],
      [0.18, 0, 0],
      [-0.75, 0, 0],
    ]),
    qTrack('rightLeg', [0, 0.19, 0.38, 0.57, 0.76], [
      [0.72, 0, 0],
      [0.18, 0, 0],
      [-0.75, 0, 0],
      [0.06, 0, 0],
      [0.72, 0, 0],
    ]),
    qTrack('leftKnee', [0, 0.19, 0.38, 0.57, 0.76], [
      [0.22, 0, 0],
      [0.95, 0, 0],
      [0.25, 0, 0],
      [0.35, 0, 0],
      [0.22, 0, 0],
    ]),
    qTrack('rightKnee', [0, 0.19, 0.38, 0.57, 0.76], [
      [0.25, 0, 0],
      [0.35, 0, 0],
      [0.22, 0, 0],
      [0.95, 0, 0],
      [0.25, 0, 0],
    ]),
    qTrack('leftArm', [0, 0.38, 0.76], [[0.24, 0, 0], [0.34, 0, 0], [0.24, 0, 0]]),
    qTrack('rightArm', [0, 0.38, 0.76], [[0.34, 0, 0], [0.24, 0, 0], [0.34, 0, 0]]),
    qTrack('leftElbow', [0, 0.76], [[-0.18, 0, 0], [-0.18, 0, 0]]),
    qTrack('rightElbow', [0, 0.76], [[-0.2, 0, 0], [-0.2, 0, 0]]),
    qTrack('root', [0, 0.76], [[0, 0, 0], [0, 0, 0]]),
  ]);

  // 5. Tactical Crouch Aiming
  const crouch = new THREE.AnimationClip('crouch', 2.4, [
    pTrack('torso', [0, 1.2, 2.4], [[0, 0.57, 0], [0, 0.582, 0], [0, 0.57, 0]]),
    qTrack('torso', [0, 1.2, 2.4], [[0.14, -0.05, 0], [0.16, -0.03, 0], [0.14, -0.05, 0]]),
    qTrack('head', [0, 1.2, 2.4], [[-0.08, 0.08, 0], [-0.06, -0.08, 0], [-0.08, 0.08, 0]]),
    qTrack('leftLeg', [0, 2.4], [[-0.95, 0, 0.08], [-0.95, 0, 0.08]]),
    qTrack('leftKnee', [0, 2.4], [[1.32, 0, 0], [1.32, 0, 0]]),
    qTrack('rightLeg', [0, 2.4], [[0.32, 0, -0.08], [0.32, 0, -0.08]]),
    qTrack('rightKnee', [0, 2.4], [[0.88, 0, 0], [0.88, 0, 0]]),
    qTrack('leftArm', [0, 2.4], [[-0.08, 0, 0], [-0.08, 0, 0]]),
    qTrack('rightArm', [0, 2.4], [[-0.08, 0, 0], [-0.08, 0, 0]]),
    qTrack('leftElbow', [0, 2.4], [[0, 0, 0], [0, 0, 0]]),
    qTrack('rightElbow', [0, 2.4], [[0, 0, 0], [0, 0, 0]]),
    qTrack('root', [0, 2.4], [[0, 0, 0], [0, 0, 0]]),
  ]);

  // 6. 360 Turntable Inspection Turn
  const turn = new THREE.AnimationClip('turn', 6.0, [
    pTrack('torso', [0, 3.0, 6.0], [[0, 0.9, 0], [0, 0.912, 0], [0, 0.9, 0]]),
    qTrack('torso', [0, 6.0], [[0.03, 0, 0], [0.03, 0, 0]]),
    qTrack('head', [0, 3.0, 6.0], [[0, 0, 0], [0.02, 0.12, 0], [0, 0, 0]]),
    qTrack('leftLeg', [0, 6.0], [[0.04, 0, 0.03], [0.04, 0, 0.03]]),
    qTrack('rightLeg', [0, 6.0], [[-0.04, 0, -0.03], [-0.04, 0, -0.03]]),
    qTrack('leftKnee', [0, 6.0], [[0.05, 0, 0], [0.05, 0, 0]]),
    qTrack('rightKnee', [0, 6.0], [[0.06, 0, 0], [0.06, 0, 0]]),
    qTrack('leftArm', [0, 6.0], [[0.18, 0, 0], [0.18, 0, 0]]),
    qTrack('rightArm', [0, 6.0], [[0.2, 0, 0], [0.2, 0, 0]]),
    qTrack('leftElbow', [0, 6.0], [[0.1, 0, 0], [0.1, 0, 0]]),
    qTrack('rightElbow', [0, 6.0], [[0.1, 0, 0], [0.1, 0, 0]]),
    qTrack('root', [0, 1.5, 3.0, 4.5, 6.0], [
      [0, 0, 0],
      [0, Math.PI * 0.5, 0],
      [0, Math.PI, 0],
      [0, -Math.PI * 0.5, 0],
      [0, 0, 0],
    ]),
  ]);

  // 7. Weapon / Radio / Gear Interaction Check
  const interact = new THREE.AnimationClip('interact', 2.8, [
    pTrack('torso', [0, 1.4, 2.8], [[0, 0.9, 0], [0, 0.908, 0], [0, 0.9, 0]]),
    qTrack('torso', [0, 0.8, 1.8, 2.8], [
      [0.04, 0, 0],
      [0.07, 0.14, 0.03],
      [0.06, -0.1, -0.02],
      [0.04, 0, 0],
    ]),
    qTrack('head', [0, 0.8, 1.8, 2.8], [
      [0.02, 0, 0],
      [0.14, -0.35, -0.06],
      [0.08, 0.24, 0.04],
      [0.02, 0, 0],
    ]),
    qTrack('leftArm', [0, 0.8, 1.8, 2.8], [
      [0.12, 0, 0],
      [-0.58, -0.25, 0.15],
      [-0.25, 0.1, 0.05],
      [0.12, 0, 0],
    ]),
    qTrack('leftElbow', [0, 0.8, 1.8, 2.8], [
      [0.05, 0, 0],
      [-0.65, 0.15, 0],
      [-0.2, 0, 0],
      [0.05, 0, 0],
    ]),
    qTrack('rightArm', [0, 0.8, 1.8, 2.8], [
      [0.12, 0, 0],
      [0.28, 0.12, -0.08],
      [-0.12, -0.15, 0],
      [0.12, 0, 0],
    ]),
    qTrack('rightElbow', [0, 0.8, 1.8, 2.8], [
      [0.05, 0, 0],
      [0.18, 0, 0],
      [-0.15, 0, 0],
      [0.05, 0, 0],
    ]),
    qTrack('leftLeg', [0, 2.8], [[0.04, 0, 0.03], [0.04, 0, 0.03]]),
    qTrack('rightLeg', [0, 2.8], [[-0.04, 0, -0.03], [-0.04, 0, -0.03]]),
    qTrack('leftKnee', [0, 2.8], [[0.06, 0, 0], [0.06, 0, 0]]),
    qTrack('rightKnee', [0, 2.8], [[0.08, 0, 0], [0.08, 0, 0]]),
    qTrack('root', [0, 2.8], [[0, 0, 0], [0, 0, 0]]),
  ]);

  // Note: unused rig parameter retained for signature clarity
  void rig;
  return { stance, idle, walk, run, crouch, turn, interact };
}

export function buildDetailedSoldierRig(options: DetailedSoldierOptions): BuiltSoldierRig {
  const c = enforceSlotCompatibility(options.customization);
  const weaponId: PrimaryWeaponId = options.weapon ?? 'ak12m';
  const opticId: OpticId = options.optic ?? 'holo';
  const isAlly = options.isAlly ?? true;

  const texBundle = createCharacterTextureBundle({
    camoPattern: c.camoPattern,
    gearScheme: c.gearScheme,
    faceType: c.faceType,
    skinTone: c.skinTone,
    facialDetail: c.facialDetail,
    hairColor: c.hairColor,
  });

  // Body build scaling
  const widthScale = c.bodyBuild === 'athletic' ? 1.08 : c.bodyBuild === 'lean' ? 0.93 : 1.0;
  const depthScale = c.bodyBuild === 'athletic' ? 1.08 : c.bodyBuild === 'lean' ? 0.92 : 1.0;
  const limbScale = c.bodyBuild === 'athletic' ? 1.08 : c.bodyBuild === 'lean' ? 0.91 : 1.0;

  // PBR Materials
  const uniformMat = new THREE.MeshStandardMaterial({
    map: texBundle.camoMap,
    normalMap: texBundle.fabricNormal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.84,
    metalness: 0.04,
  });

  const shirtUnderMat = new THREE.MeshStandardMaterial({
    color: c.camoPattern === 'arctic_snow' ? 0x9aa4a9 : c.camoPattern === 'desert_tan' ? 0x6f6249 : 0x30362b,
    normalMap: texBundle.fabricNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.88,
    metalness: 0.02,
  });

  const gearMat = new THREE.MeshStandardMaterial({
    color: texBundle.gearColorHex,
    normalMap: texBundle.corduraNormal,
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughness: 0.68,
    metalness: 0.14,
  });

  const gearAccentMat = new THREE.MeshStandardMaterial({
    color: texBundle.gearAccentHex,
    normalMap: texBundle.corduraNormal,
    normalScale: new THREE.Vector2(0.6, 0.6),
    roughness: 0.74,
    metalness: 0.16,
  });

  const darkPolymerMat = new THREE.MeshStandardMaterial({
    color: 0x191c1f,
    roughness: 0.56,
    metalness: 0.22,
  });

  const gunMetalMat = new THREE.MeshStandardMaterial({
    color: 0x1e2226,
    roughness: 0.28,
    metalness: 0.86,
  });

  const skinMat = new THREE.MeshStandardMaterial({
    color: texBundle.skinColorHex,
    roughness: 0.66,
    metalness: 0.02,
  });

  const faceMat = new THREE.MeshStandardMaterial({
    map: texBundle.faceMap,
    roughness: 0.62,
    metalness: 0.03,
  });

  const hairMat = new THREE.MeshStandardMaterial({
    color: texBundle.hairColorHex,
    roughness: 0.88,
    metalness: 0.04,
  });

  const bootMat = new THREE.MeshStandardMaterial({
    color:
      c.boots === 'desert_suede'
        ? 0x8a7454
        : c.boots === 'alpine_high'
        ? 0x2a2520
        : 0x17181a,
    roughness: c.boots === 'desert_suede' ? 0.88 : 0.64,
    metalness: 0.08,
  });

  const gloveMat = new THREE.MeshStandardMaterial({
    color: c.gloves === 'light_nomex' ? texBundle.gearColorHex : 0x1b1d1f,
    roughness: 0.68,
    metalness: 0.14,
  });

  const root = new THREE.Group();
  root.name = 'root';
  const hitMeshes: THREE.Mesh[] = [];
  const lodDetails: THREE.Object3D[] = [];
  const shadowMeshes: THREE.Mesh[] = [];

  // ── LEGS & BOOTS ───────────────────────────────────────────────
  const { upper: bootUpperGeo, sole: bootSoleGeo } = makeBootGeometry();
  const pantsBulk = c.pants === 'heavy_assault' ? 1.12 : c.pants === 'light_recon' ? 0.94 : 1.02;
  const thighGeo = makeLatheLimb(
    [
      [0.056 * limbScale * pantsBulk, -0.43],
      [0.068 * limbScale * pantsBulk, -0.28],
      [0.085 * limbScale * pantsBulk, -0.1],
      [0.092 * limbScale * pantsBulk, 0.01],
    ],
    14
  );
  const shinGeo = makeLatheLimb(
    [
      [0.048 * limbScale * pantsBulk, -0.37],
      [0.058 * limbScale * pantsBulk, -0.24],
      [0.069 * limbScale * pantsBulk, -0.11],
      [0.062 * limbScale * pantsBulk, 0.01],
    ],
    14
  );

  const buildLeg = (side: -1 | 1): { leg: THREE.Group; knee: THREE.Group } => {
    const leg = new THREE.Group();
    leg.name = side < 0 ? 'leftLeg' : 'rightLeg';
    leg.position.set(side * 0.112 * widthScale, 0.88, 0);

    const thigh = new THREE.Mesh(thighGeo, uniformMat);
    thigh.castShadow = true;
    thigh.receiveShadow = true;
    leg.add(thigh);
    hitMeshes.push(thigh);
    shadowMeshes.push(thigh);

    // Cargo pocket details on BDU / Crye / Heavy pants
    if (c.pants === 'bdu_cargo' || c.pants === 'crye_kneepad' || c.pants === 'heavy_assault') {
      const cargoPocket = new THREE.Mesh(
        makeBeveledPlateGeometry(0.036, 0.15, 0.11, 0.008),
        uniformMat
      );
      cargoPocket.position.set(side * 0.082 * limbScale * pantsBulk, -0.23, 0.008);
      leg.add(cargoPocket);
      lodDetails.push(cargoPocket);
    }

    if (c.pants === 'heavy_assault') {
      const thighPlate = new THREE.Mesh(
        makeBeveledPlateGeometry(0.11, 0.19, 0.032, 0.008),
        gearAccentMat
      );
      thighPlate.position.set(side * 0.03, -0.21, 0.072 * limbScale * pantsBulk);
      thighPlate.rotation.y = side * 0.35;
      leg.add(thighPlate);
      lodDetails.push(thighPlate);
    }

    // Leg holster & thigh pouch rig (on right leg)
    if (side > 0 && c.pouches === 'leg_holster_rig') {
      const holsterPlate = new THREE.Mesh(
        makeBeveledPlateGeometry(0.048, 0.18, 0.125, 0.008),
        gearAccentMat
      );
      holsterPlate.position.set(0.092 * limbScale * pantsBulk, -0.21, 0.015);
      const pistolGrip = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.075, 0.045), darkPolymerMat);
      pistolGrip.position.set(0.105 * limbScale * pantsBulk, -0.14, -0.02);
      pistolGrip.rotation.x = -0.35;
      const strap = new THREE.Mesh(
        new THREE.TorusGeometry(0.084 * limbScale * pantsBulk, 0.008, 6, 16),
        darkPolymerMat
      );
      strap.rotation.x = Math.PI / 2;
      strap.position.set(0, -0.22, 0);
      leg.add(holsterPlate, pistolGrip, strap);
      lodDetails.push(holsterPlate, pistolGrip, strap);
    }

    const knee = new THREE.Group();
    knee.name = side < 0 ? 'leftKnee' : 'rightKnee';
    knee.position.set(0, -0.43, 0);
    leg.add(knee);

    // Knee pads (explicit kneePads slot OR integrated crye insert)
    if (c.kneePads !== 'none' || c.pants === 'crye_kneepad') {
      const isHard = c.kneePads === 'hardshell_x';
      const padCap = new THREE.Mesh(
        makeBeveledPlateGeometry(isHard ? 0.105 : 0.092, isHard ? 0.115 : 0.095, 0.036, 0.012),
        isHard ? darkPolymerMat : gearMat
      );
      padCap.position.set(0, 0.004, 0.062 * limbScale * pantsBulk);
      knee.add(padCap);

      if (c.kneePads !== 'none') {
        const kneeStrap = new THREE.Mesh(
          new THREE.TorusGeometry(0.062 * limbScale * pantsBulk, 0.007, 6, 14),
          darkPolymerMat
        );
        kneeStrap.rotation.x = Math.PI / 2;
        kneeStrap.position.set(0, -0.015, 0);
        knee.add(kneeStrap);
        lodDetails.push(kneeStrap);
      }
    }

    const shin = new THREE.Mesh(shinGeo, uniformMat);
    shin.castShadow = true;
    shin.receiveShadow = true;
    knee.add(shin);
    hitMeshes.push(shin);
    shadowMeshes.push(shin);

    // Boot assembly (sole + contoured upper + high collar)
    const bootY = c.boots === 'alpine_high' ? -0.35 : -0.365;
    const bootUpper = new THREE.Mesh(bootUpperGeo, bootMat);
    bootUpper.position.set(0, bootY + 0.03, 0.02);
    const bootSole = new THREE.Mesh(bootSoleGeo, darkPolymerMat);
    bootSole.position.set(0, bootY - 0.055, 0.02);
    const bootCollar = new THREE.Mesh(
      new THREE.CylinderGeometry(
        0.058 * limbScale,
        0.054 * limbScale,
        c.boots === 'assault_light' ? 0.075 : 0.125,
        10
      ),
      bootMat
    );
    bootCollar.position.set(0, bootY + 0.052, 0.0);
    knee.add(bootUpper, bootSole, bootCollar);
    lodDetails.push(bootCollar);

    return { leg, knee };
  };

  const builtL = buildLeg(-1);
  const builtR = buildLeg(1);
  const leftLeg = builtL.leg;
  const leftKnee = builtL.knee;
  const rightLeg = builtR.leg;
  const rightKnee = builtR.knee;
  root.add(leftLeg, rightLeg);

  // ── TORSO & PELVIS ─────────────────────────────────────────────
  const torso = new THREE.Group();
  torso.name = 'torso';
  torso.position.set(0, 0.9, 0);
  root.add(torso);

  const pelvis = new THREE.Mesh(
    new THREE.CylinderGeometry(0.162 * widthScale, 0.148 * widthScale, 0.16, 14),
    uniformMat
  );
  pelvis.scale.set(1.06, 1, 0.68 * depthScale);
  pelvis.position.set(0, 0.03, 0);
  pelvis.castShadow = true;
  torso.add(pelvis);

  // Tactical duty belt
  const belt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.168 * widthScale, 0.168 * widthScale, 0.055, 16),
    darkPolymerMat
  );
  belt.scale.set(1.08, 1, 0.72 * depthScale);
  belt.position.set(0, 0.078, 0);
  torso.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.048, 0.025), gunMetalMat);
  buckle.position.set(0, 0.078, 0.124 * depthScale);
  torso.add(buckle);

  const torsoMat = c.top === 'combat_shirt' || c.top === 'tactical_tshirt' ? shirtUnderMat : uniformMat;
  const chestGeo = sculptTorsoGeometry(widthScale, depthScale, c.top);
  const chest = new THREE.Mesh(chestGeo, torsoMat);
  chest.position.set(0, 0.03, 0);
  chest.castShadow = true;
  chest.receiveShadow = true;
  torso.add(chest);
  hitMeshes.push(chest);

  // Collar / Hood & Shoulder Seam details based on Top Style
  const topThickness =
    c.top === 'hooded_anorak' ? 0.016 : c.top === 'field_jacket' ? 0.01 : 0.002;
  if (c.top === 'field_jacket' || c.top === 'combat_shirt') {
    const collar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.088, 0.102, 0.065, 14, 1, true),
      uniformMat
    );
    collar.position.set(0, 0.585, 0);
    torso.add(collar);
  } else if (c.top === 'hooded_anorak') {
    const hoodRoll = new THREE.Mesh(
      new THREE.TorusGeometry(0.115, 0.042, 10, 16, Math.PI * 1.45),
      uniformMat
    );
    hoodRoll.rotation.set(Math.PI * 0.42, 0, Math.PI * 0.78);
    hoodRoll.position.set(0, 0.56, -0.055);
    torso.add(hoodRoll);
  }

  // Folded jacket chest pockets when vest isn't covering chest
  if (c.vest === 'none' && (c.top === 'field_jacket' || c.top === 'hooded_anorak')) {
    for (const sx of [-1, 1]) {
      const pocket = new THREE.Mesh(
        makeBeveledPlateGeometry(0.085, 0.105, 0.018, 0.004),
        uniformMat
      );
      pocket.position.set(sx * 0.092 * widthScale, 0.39, 0.142 * depthScale + topThickness);
      torso.add(pocket);
      lodDetails.push(pocket);
    }
  }

  // Anatomical Neck
  const neckGeo = makeLatheLimb(
    [
      [0.064, 0],
      [0.056, 0.055],
      [0.058, 0.115],
    ],
    14
  );
  const neckMesh = new THREE.Mesh(neckGeo, skinMat);
  neckMesh.position.set(0, 0.56, 0.005);
  neckMesh.castShadow = true;
  torso.add(neckMesh);

  // ── VEST / PLATE CARRIER (Anti-clipping Z calculation) ─────────
  const chestFrontZ = (0.145 * depthScale) + topThickness;
  const chestBackZ = -(0.135 * depthScale) - topThickness;
  let vestFrontSurfaceZ = chestFrontZ;
  let vestBackSurfaceZ = chestBackZ;

  if (c.vest !== 'none') {
    const vestW =
      c.vest === 'heavy_jugg'
        ? 0.41 * widthScale
        : c.vest === 'plate_6b45'
        ? 0.37 * widthScale
        : 0.33 * widthScale;
    const vestH = c.vest === 'slick_carrier' ? 0.31 : c.vest === 'heavy_jugg' ? 0.39 : 0.35;
    const plateDepth = c.vest === 'heavy_jugg' ? 0.056 : c.vest === 'plate_6b45' ? 0.044 : 0.032;

    const frontPlate = new THREE.Mesh(
      makeBeveledPlateGeometry(vestW * 0.84, vestH, plateDepth, 0.012),
      gearMat
    );
    frontPlate.position.set(0, 0.38, chestFrontZ + plateDepth * 0.35);
    frontPlate.castShadow = true;
    torso.add(frontPlate);
    hitMeshes.push(frontPlate);

    const rearPlate = new THREE.Mesh(
      makeBeveledPlateGeometry(vestW * 0.84, vestH, plateDepth, 0.012),
      gearMat
    );
    rearPlate.position.set(0, 0.385, chestBackZ - plateDepth * 0.35);
    rearPlate.castShadow = true;
    torso.add(rearPlate);
    hitMeshes.push(rearPlate);

    // Shoulder straps connecting front & rear plates
    for (const sx of [-1, 1]) {
      const strap = new THREE.Mesh(
        new THREE.BoxGeometry(0.068, 0.032, (chestFrontZ - chestBackZ) + plateDepth * 1.15),
        gearAccentMat
      );
      strap.position.set(sx * 0.115 * widthScale, 0.562, 0.005);
      torso.add(strap);
    }

    // Side cummerbund wrapping around torso
    const cummerbund = new THREE.Mesh(
      new THREE.CylinderGeometry(
        0.192 * widthScale,
        0.186 * widthScale,
        c.vest === 'heavy_jugg' ? 0.21 : 0.145,
        16,
        1,
        true
      ),
      gearAccentMat
    );
    cummerbund.scale.set(1.06, 1, 0.78 * depthScale);
    cummerbund.position.set(0, 0.285, 0);
    torso.add(cummerbund);

    // MOLLE webbing bars on front carrier
    if (c.vest !== 'slick_carrier') {
      for (let row = 0; row < 3; row++) {
        const molle = new THREE.Mesh(
          new THREE.BoxGeometry(vestW * 0.68, 0.014, 0.008),
          gearAccentMat
        );
        molle.position.set(0, 0.28 + row * 0.055, chestFrontZ + plateDepth * 0.82);
        torso.add(molle);
      }
    }

    // Heavy Juggernaut / 6B45 collar & groin flap
    if (c.vest === 'heavy_jugg' || c.vest === 'plate_6b45') {
      const groinFlap = new THREE.Mesh(
        makeBeveledPlateGeometry(0.18, 0.13, 0.026, 0.008),
        gearMat
      );
      groinFlap.position.set(0, 0.145, chestFrontZ + plateDepth * 0.3);
      torso.add(groinFlap);
    }
    if (c.vest === 'heavy_jugg') {
      const armoredCollar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.118, 0.142, 0.085, 14, 1, true, -Math.PI * 0.85, Math.PI * 1.7),
        gearMat
      );
      armoredCollar.position.set(0, 0.575, 0);
      torso.add(armoredCollar);
    }

    vestFrontSurfaceZ = chestFrontZ + plateDepth * 0.85;
    vestBackSurfaceZ = chestBackZ - plateDepth * 0.85;
  }

  // ── CHEST RIG & POUCHES (Stacked cleanly in front of vestFrontSurfaceZ) ──
  if (c.chestRig !== 'none') {
    const rigZ = vestFrontSurfaceZ + 0.028;
    if (c.chestRig === 'd3cr_rig') {
      const panel = new THREE.Mesh(
        makeBeveledPlateGeometry(0.27, 0.145, 0.036, 0.008),
        gearAccentMat
      );
      panel.position.set(0, 0.31, rigZ);
      torso.add(panel);
      for (let m = -1.5; m <= 1.5; m += 1) {
        const cell = new THREE.Mesh(
          makeBeveledPlateGeometry(0.052, 0.125, 0.034, 0.005),
          gearMat
        );
        cell.position.set(m * 0.062, 0.305, rigZ + 0.02);
        torso.add(cell);
      }
    } else if (c.chestRig === 'bandolier') {
      for (let side = -1; side <= 1; side += 2) {
        const boxPouch = new THREE.Mesh(
          makeBeveledPlateGeometry(0.115, 0.13, 0.055, 0.008),
          gearMat
        );
        boxPouch.position.set(side * 0.088, 0.30, rigZ + 0.015);
        torso.add(boxPouch);
      }
    } else if (c.chestRig === 'medic_pouch_rig') {
      const medPanel = new THREE.Mesh(
        makeBeveledPlateGeometry(0.24, 0.14, 0.045, 0.008),
        gearMat
      );
      medPanel.position.set(0, 0.32, rigZ + 0.01);
      const crossMat = new THREE.MeshStandardMaterial({ color: 0xc93a3a, roughness: 0.55 });
      const cv = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.068, 0.01), crossMat);
      cv.position.set(0, 0.32, rigZ + 0.036);
      const ch = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.022, 0.01), crossMat);
      ch.position.set(0, 0.32, rigZ + 0.036);
      torso.add(medPanel, cv, ch);
    }
    vestFrontSurfaceZ = rigZ + 0.032;
  }

  // Waist / Front Pouches
  if (c.pouches === 'triple_mag') {
    for (let p = -1; p <= 1; p++) {
      const magPouch = new THREE.Mesh(
        makeBeveledPlateGeometry(0.062, 0.125, 0.042, 0.006),
        gearAccentMat
      );
      magPouch.position.set(p * 0.072, 0.24, vestFrontSurfaceZ + 0.016);
      torso.add(magPouch);
    }
  } else if (c.pouches === 'ifak_side') {
    const ifak = new THREE.Mesh(
      makeBeveledPlateGeometry(0.095, 0.125, 0.068, 0.008),
      gearMat
    );
    ifak.position.set(-0.19 * widthScale, 0.11, -0.02);
    const pullTab = new THREE.Mesh(
      new THREE.BoxGeometry(0.022, 0.04, 0.015),
      new THREE.MeshStandardMaterial({ color: 0xd13636, roughness: 0.6 })
    );
    pullTab.position.set(-0.22 * widthScale, 0.14, -0.02);
    torso.add(ifak, pullTab);
  } else if (c.pouches === 'dump_gp') {
    const dump = new THREE.Mesh(
      makeBeveledPlateGeometry(0.11, 0.15, 0.058, 0.008),
      gearAccentMat
    );
    dump.position.set(-0.13 * widthScale, 0.06, vestBackSurfaceZ + 0.015);
    torso.add(dump);
  }

  // ── BACKPACKS (Stacked cleanly behind vestBackSurfaceZ) ────────
  if (c.backpack !== 'none') {
    const packZ = vestBackSurfaceZ;
    if (c.backpack === 'hydropack') {
      const hydro = new THREE.Mesh(
        makeBeveledPlateGeometry(0.18, 0.32, 0.065, 0.012),
        gearMat
      );
      hydro.position.set(0, 0.4, packZ - 0.035);
      hydro.castShadow = true;
      torso.add(hydro);
    } else if (c.backpack === 'assault_25l') {
      const mainBag = new THREE.Mesh(
        makeBeveledPlateGeometry(0.28, 0.39, 0.13, 0.018),
        gearMat
      );
      mainBag.position.set(0, 0.38, packZ - 0.068);
      mainBag.castShadow = true;
      const subPocket = new THREE.Mesh(
        makeBeveledPlateGeometry(0.22, 0.19, 0.055, 0.012),
        gearAccentMat
      );
      subPocket.position.set(0, 0.31, packZ - 0.14);
      torso.add(mainBag, subPocket);
    } else if (c.backpack === 'medic_bag') {
      const medBag = new THREE.Mesh(
        makeBeveledPlateGeometry(0.3, 0.4, 0.145, 0.018),
        gearMat
      );
      medBag.position.set(0, 0.38, packZ - 0.075);
      medBag.castShadow = true;
      const crossMat = new THREE.MeshStandardMaterial({ color: 0xc83737, roughness: 0.6 });
      const cv = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.13, 0.015), crossMat);
      cv.position.set(0, 0.4, packZ - 0.152);
      const ch = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.036, 0.015), crossMat);
      ch.position.set(0, 0.4, packZ - 0.152);
      torso.add(medBag, cv, ch);
    } else if (c.backpack === 'radio_pack') {
      const casePack = new THREE.Mesh(
        makeBeveledPlateGeometry(0.29, 0.38, 0.15, 0.014),
        darkPolymerMat
      );
      casePack.position.set(0, 0.39, packZ - 0.078);
      casePack.castShadow = true;
      torso.add(casePack);
      for (const ax of [-0.11, 0.11]) {
        const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.008, 0.48, 8), gunMetalMat);
        ant.position.set(ax, 0.78, packZ - 0.08);
        torso.add(ant);
      }
    } else if (c.backpack === 'ammo_carrier') {
      const frame = new THREE.Mesh(
        makeBeveledPlateGeometry(0.32, 0.42, 0.17, 0.014),
        gearAccentMat
      );
      frame.position.set(0, 0.39, packZ - 0.088);
      frame.castShadow = true;
      const topCan = new THREE.Mesh(
        new THREE.CylinderGeometry(0.048, 0.048, 0.28, 12),
        gearMat
      );
      topCan.rotation.z = Math.PI / 2;
      topCan.position.set(0, 0.59, packZ - 0.088);
      torso.add(frame, topCan);
    }
  }

  // ── RADIO / PTT & CHEST ACCESSORIES ────────────────────────────
  if (c.radio === 'shoulder_ptt') {
    const ptt = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.056, 0.025), darkPolymerMat);
    ptt.position.set(-0.115 * widthScale, 0.50, vestFrontSurfaceZ + 0.008);
    torso.add(ptt);
    lodDetails.push(ptt);
  } else if (c.radio === 'prc152_whip') {
    const radioBody = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.145, 0.036), darkPolymerMat);
    radioBody.position.set(0.145 * widthScale, 0.38, vestFrontSurfaceZ + 0.01);
    const whip = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.006, 0.34, 6), gunMetalMat);
    whip.position.set(0.155 * widthScale, 0.61, vestFrontSurfaceZ);
    whip.rotation.z = -0.15;
    torso.add(radioBody, whip);
    lodDetails.push(radioBody, whip);
  }

  if (c.accessory === 'carabiner_kit') {
    const carabiner = new THREE.Mesh(
      new THREE.TorusGeometry(0.022, 0.0045, 6, 12),
      new THREE.MeshStandardMaterial({ color: 0xc79538, roughness: 0.32, metalness: 0.85 })
    );
    carabiner.position.set(0.08 * widthScale, 0.44, vestFrontSurfaceZ + 0.018);
    torso.add(carabiner);
    lodDetails.push(carabiner);
  }

  // ── HEAD, FACE, HAIR, HEADWEAR, HELMET, BALACLAVA, EYEWEAR, HEADSET ──
  const head = new THREE.Group();
  head.name = 'head';
  head.position.set(0, 0.65, 0);
  torso.add(head);

  const headGeo = sculptHumanHeadGeometry(c.faceType);
  const headMesh = new THREE.Mesh(headGeo, faceMat);
  // Align Three.js sphere u=0.5 with +Z forward face
  headMesh.rotation.y = -Math.PI * 0.5;
  headMesh.position.set(0, 0.118, 0.006);
  headMesh.castShadow = true;
  head.add(headMesh);
  hitMeshes.push(headMesh);
  shadowMeshes.push(headMesh);

  // Anatomical nose bridge & ears (hidden cleanly when covered by full balaclava / Altyn / over-ear headset)
  if (c.balaclava !== 'full_balaclava' && c.helmet !== 'altyn') {
    const noseBridge = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.036, 0.02), skinMat);
    noseBridge.position.set(0, 0.12, 0.12);
    noseBridge.rotation.x = -0.22;
    const noseTip = new THREE.Mesh(new THREE.SphereGeometry(0.013, 8, 6), skinMat);
    noseTip.scale.set(1.05, 0.85, 1.12);
    noseTip.position.set(0, 0.105, 0.128);
    head.add(noseBridge, noseTip);

    if (c.headset !== 'comtac_overear' && c.headset !== 'squad_headset') {
      for (const side of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), skinMat);
        ear.scale.set(0.42, 1.12, 0.72);
        ear.rotation.z = side * -0.14;
        ear.position.set(side * 0.112, 0.116, -0.002);
        head.add(ear);
      }
    }
  }

  // 3D Beard Volume when facialDetail === 'beard' and not hidden by full balaclava
  if (c.facialDetail === 'beard' && c.balaclava !== 'full_balaclava') {
    const beardGeo = new THREE.SphereGeometry(0.112, 16, 12, 0, Math.PI * 2, Math.PI * 0.56, Math.PI * 0.42);
    const beard = new THREE.Mesh(beardGeo, hairMat);
    beard.scale.set(0.86, 1.1, 0.98);
    beard.position.set(0, 0.095, 0.024);
    head.add(beard);
  }

  // Balaclava / Shemagh (layered over lower face / head without clipping nose)
  if (c.balaclava === 'half_mask') {
    const mask = new THREE.Mesh(
      new THREE.CylinderGeometry(0.108, 0.098, 0.125, 18),
      gearAccentMat
    );
    mask.scale.set(0.96, 1, 1.06);
    mask.position.set(0, 0.056, 0.015);
    head.add(mask);
  } else if (c.balaclava === 'full_balaclava') {
    const hood = new THREE.Mesh(
      new THREE.SphereGeometry(0.121, 20, 16),
      gearAccentMat
    );
    hood.scale.set(0.96, 1.16, 1.04);
    hood.position.set(0, 0.118, 0.004);
    head.add(hood);
    // Recessed eye viewport cut-out framing the eyes/skin
    const eyeSlit = new THREE.Mesh(
      new THREE.BoxGeometry(0.105, 0.032, 0.025),
      faceMat
    );
    eyeSlit.position.set(0, 0.132, 0.114);
    head.add(eyeSlit);
  } else if (c.balaclava === 'shemagh') {
    const wrap1 = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.034, 10, 18), gearMat);
    wrap1.rotation.x = Math.PI * 0.45;
    wrap1.position.set(0, 0.025, 0.012);
    const wrap2 = new THREE.Mesh(new THREE.TorusGeometry(0.092, 0.026, 10, 18), gearAccentMat);
    wrap2.rotation.set(Math.PI * 0.48, 0.12, 0.18);
    wrap2.position.set(0, 0.055, 0.016);
    head.add(wrap1, wrap2);
  }

  // Hair (automatically trimmed or hidden under helmet/headwear so zero clipping occurs)
  const hasHeadCover = c.helmet !== 'none' || c.headwear !== 'none' || c.balaclava === 'full_balaclava';
  if (c.hairStyle !== 'bald' && c.balaclava !== 'full_balaclava') {
    if (hasHeadCover) {
      // Short nape & side temple hairline visible under helmet/cap
      const nape = new THREE.Mesh(
        new THREE.CylinderGeometry(0.116, 0.112, 0.05, 16, 1, true, Math.PI * 0.3, Math.PI * 1.4),
        hairMat
      );
      nape.position.set(0, 0.12, -0.006);
      head.add(nape);
    } else {
      const capGeo = new THREE.SphereGeometry(0.12, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56);
      const hairCap = new THREE.Mesh(capGeo, hairMat);
      hairCap.scale.set(0.99, 1.08, 1.07);
      hairCap.position.set(0, 0.132, 0.002);
      head.add(hairCap);

      if (c.hairStyle === 'crew' || c.hairStyle === 'undercut' || c.hairStyle === 'swept') {
        const topVol = new THREE.Mesh(
          new THREE.BoxGeometry(
            c.hairStyle === 'crew' ? 0.135 : 0.125,
            c.hairStyle === 'undercut' ? 0.052 : 0.036,
            0.165
          ),
          hairMat
        );
        topVol.position.set(0, 0.232, c.hairStyle === 'swept' ? -0.01 : 0.014);
        topVol.rotation.x = c.hairStyle === 'swept' ? -0.18 : 0.08;
        head.add(topVol);
      }
    }
  }

  // Helmet OR Soft Headwear (mutually exclusive via enforceSlotCompatibility)
  const helmetRadius =
    c.helmet === 'altyn'
      ? 0.156
      : c.helmet === 'pasgt_6b47'
      ? 0.146
      : 0.141;

  if (c.helmet !== 'none') {
    const helmetMat = new THREE.MeshStandardMaterial({
      color: c.helmet === 'altyn' ? 0x3b4439 : texBundle.gearColorHex,
      roughness: c.helmet === 'altyn' ? 0.42 : 0.58,
      metalness: c.helmet === 'altyn' ? 0.45 : 0.18,
    });

    const domeArc = c.helmet === 'fast_nvg' ? Math.PI * 0.56 : Math.PI * 0.64;
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(helmetRadius, 22, 16, 0, Math.PI * 2, 0, domeArc),
      helmetMat
    );
    dome.scale.set(0.98, 1.05, 1.06);
    dome.position.set(0, 0.142, 0.0);
    dome.castShadow = true;
    head.add(dome);
    hitMeshes.push(dome);
    shadowMeshes.push(dome);

    // Side ARC rails on FAST / MICH
    if (c.helmet === 'fast_nvg' || c.helmet === 'mich_tac') {
      for (const side of [-1, 1]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.024, 0.145), darkPolymerMat);
        rail.position.set(side * (helmetRadius - 0.002), 0.152, 0.012);
        head.add(rail);
        lodDetails.push(rail);
      }
    }

    // NVG Shroud on front brow
    const shroud = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.052, 0.024), gunMetalMat);
    shroud.position.set(0, 0.205, helmetRadius * 1.01);
    head.add(shroud);
    lodDetails.push(shroud);

    // Dual NVG arm if fast_nvg (and not overridden by panoramic GPNVG)
    if (c.helmet === 'fast_nvg' && c.eyewear !== 'nvg_gpnvg') {
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.022, 0.035), gunMetalMat);
      bridge.position.set(0, 0.222, helmetRadius + 0.024);
      head.add(bridge);
      for (const sx of [-0.032, 0.032]) {
        const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.078, 10), gunMetalMat);
        tube.rotation.x = Math.PI / 2;
        tube.position.set(sx, 0.222, helmetRadius + 0.05);
        head.add(tube);
      }
    }

    // Altyn titanium drop visor
    if (c.helmet === 'altyn') {
      const visorFrame = new THREE.Mesh(
        new THREE.CylinderGeometry(helmetRadius + 0.008, helmetRadius + 0.006, 0.125, 18, 1, true, -Math.PI * 0.45, Math.PI * 0.9),
        helmetMat
      );
      visorFrame.position.set(0, 0.125, 0.008);
      const slitGlass = new THREE.Mesh(
        new THREE.BoxGeometry(0.19, 0.042, 0.024),
        new THREE.MeshStandardMaterial({
          color: 0x1e2c33,
          roughness: 0.12,
          metalness: 0.85,
          transparent: true,
          opacity: 0.78,
        })
      );
      slitGlass.position.set(0, 0.135, helmetRadius + 0.002);
      head.add(visorFrame, slitGlass);
    }

    // Helmet IR Strobe accessory on crown
    if (c.accessory === 'ir_strobe') {
      const strobe = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.018, 0.052), darkPolymerMat);
      strobe.position.set(0, 0.295, -0.02);
      const led = new THREE.Mesh(
        new THREE.BoxGeometry(0.014, 0.008, 0.014),
        new THREE.MeshStandardMaterial({ color: 0x35c96b, emissive: 0x24b85b, emissiveIntensity: 1.5 })
      );
      led.position.set(0, 0.305, -0.02);
      head.add(strobe, led);
    }
  } else if (c.headwear !== 'none') {
    if (c.headwear === 'patrol_cap') {
      const crown = new THREE.Mesh(
        new THREE.CylinderGeometry(0.118, 0.126, 0.092, 18),
        uniformMat
      );
      crown.position.set(0, 0.2, 0.004);
      const brim = new THREE.Mesh(makeCurvedBrimGeometry(0.095, 0.185, Math.PI * 0.72), uniformMat);
      brim.position.set(0, 0.165, 0.03);
      brim.rotation.y = Math.PI * 0.5;
      head.add(crown, brim);
      hitMeshes.push(crown);
    } else if (c.headwear === 'boonie') {
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.128, 0.095, 18), uniformMat);
      crown.position.set(0, 0.2, 0.004);
      const fullBrim = new THREE.Mesh(
        new THREE.CylinderGeometry(0.13, 0.225, 0.022, 22, 1, true),
        uniformMat
      );
      fullBrim.position.set(0, 0.155, 0.004);
      head.add(crown, fullBrim);
      hitMeshes.push(crown);
    } else if (c.headwear === 'beret') {
      const beretMat = new THREE.MeshStandardMaterial({
        color: 0x234c6b,
        roughness: 0.82,
      });
      const beret = new THREE.Mesh(new THREE.SphereGeometry(0.136, 18, 12), beretMat);
      beret.scale.set(1.06, 0.56, 1.12);
      beret.position.set(0.022, 0.222, 0.005);
      beret.rotation.z = -0.24;
      const flash = new THREE.Mesh(
        new THREE.BoxGeometry(0.024, 0.028, 0.008),
        new THREE.MeshStandardMaterial({ color: 0xd9b24a, metalness: 0.75, roughness: 0.3 })
      );
      flash.position.set(-0.042, 0.205, 0.126);
      head.add(beret, flash);
      hitMeshes.push(beret);
    }
  }

  // Headset (fits around ears & flares cleanly outside helmet/crown)
  if (c.headset === 'comtac_overear' || c.headset === 'squad_headset') {
    const earOffsetX = c.helmet === 'pasgt_6b47' ? 0.148 : 0.128;
    for (const side of [-1, 1]) {
      const cup = new THREE.Mesh(
        new THREE.CylinderGeometry(0.042, 0.042, 0.036, 14),
        c.headset === 'comtac_overear' ? gearMat : darkPolymerMat
      );
      cup.rotation.z = Math.PI / 2;
      cup.position.set(side * earOffsetX, 0.115, 0);
      head.add(cup);
    }
    const micBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.12, 6), gunMetalMat);
    micBoom.rotation.x = Math.PI / 2;
    micBoom.rotation.z = 0.45;
    micBoom.position.set(-earOffsetX + 0.04, 0.082, 0.068);
    head.add(micBoom);
  } else if (c.headset === 'throat_mic') {
    const collarMic = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.008, 6, 16), darkPolymerMat);
    collarMic.rotation.x = Math.PI / 2;
    collarMic.position.set(0, -0.02, 0.005);
    head.add(collarMic);
  }

  // Eyewear / Goggles / GPNVG
  if (c.eyewear !== 'none') {
    if (c.eyewear === 'nvg_gpnvg') {
      const mountY = c.helmet !== 'none' ? 0.165 : 0.148;
      const mountZ = c.helmet !== 'none' ? helmetRadius + 0.045 : 0.155;
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.024, 0.035), darkPolymerMat);
      bridge.position.set(0, mountY + 0.02, mountZ - 0.015);
      head.add(bridge);
      const lensGlow = new THREE.MeshStandardMaterial({
        color: 0x164a38,
        emissive: 0x2de07d,
        emissiveIntensity: 0.75,
        roughness: 0.1,
        metalness: 0.6,
      });
      for (const tx of [-0.056, -0.02, 0.02, 0.056]) {
        const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.015, 0.072, 10), darkPolymerMat);
        tube.rotation.x = Math.PI / 2;
        tube.position.set(tx, mountY, mountZ + 0.012);
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.008, 10), lensGlow);
        cap.rotation.x = Math.PI / 2;
        cap.position.set(tx, mountY, mountZ + 0.048);
        head.add(tube, cap);
      }
    } else {
      const isSmoke = c.eyewear === 'goggles_smoke' || c.eyewear === 'ballistic_glasses';
      const lensMat = new THREE.MeshStandardMaterial({
        color: isSmoke ? 0x161b20 : 0x8ea9b5,
        roughness: 0.08,
        metalness: 0.72,
        transparent: true,
        opacity: isSmoke ? 0.85 : 0.45,
      });
      const frame = new THREE.Mesh(
        new THREE.BoxGeometry(0.145, c.eyewear === 'ballistic_glasses' ? 0.036 : 0.054, 0.036),
        darkPolymerMat
      );
      frame.position.set(0, 0.134, 0.118);
      const lens = new THREE.Mesh(
        new THREE.BoxGeometry(0.132, c.eyewear === 'ballistic_glasses' ? 0.028 : 0.042, 0.014),
        lensMat
      );
      lens.position.set(0, 0.134, 0.133);
      head.add(frame, lens);
    }
  }

  // ── ARMS, SLEEVES, GLOVES, WATCH & RIFLE ──────────────────────
  const upperArmGeo = makeLatheLimb(
    [
      [0.046 * limbScale, -0.22],
      [0.054 * limbScale, -0.11],
      [0.062 * limbScale, -0.02],
      [0.056 * limbScale, 0.02],
    ],
    12
  );
  const forearmGeo = makeLatheLimb(
    [
      [0.034 * limbScale, 0.0],
      [0.042 * limbScale, -0.09],
      [0.048 * limbScale, -0.19],
      [0.044 * limbScale, -0.23],
    ],
    12
  );

  const upperSleeveMat = uniformMat;
  const forearmMat = c.top === 'tactical_tshirt' ? skinMat : uniformMat;

  const leftArm = new THREE.Group();
  leftArm.name = 'leftArm';
  leftArm.position.set(-0.228 * widthScale, 0.525, 0);

  const lDeltoid = new THREE.Mesh(
    new THREE.SphereGeometry(0.062 * limbScale, 12, 10),
    c.vest === 'heavy_jugg' ? gearMat : upperSleeveMat
  );
  lDeltoid.scale.set(0.95, 1.15, 1.0);
  leftArm.add(lDeltoid);

  const lUpper = new THREE.Mesh(upperArmGeo, upperSleeveMat);
  lUpper.position.set(0, 0, 0.02);
  lUpper.rotation.x = -0.34;
  lUpper.castShadow = true;
  leftArm.add(lUpper);
  shadowMeshes.push(lUpper);

  // Team IFF Armband
  const iffMat = new THREE.MeshStandardMaterial({
    color: options.teamAccentHex ?? (isAlly ? 0x58984c : 0x99352f),
    roughness: 0.65,
  });
  const lBand = new THREE.Mesh(new THREE.CylinderGeometry(0.06 * limbScale, 0.06 * limbScale, 0.055, 10), iffMat);
  lBand.position.set(0, -0.09, 0.048);
  lBand.rotation.x = -0.34;
  leftArm.add(lBand);

  const leftElbow = new THREE.Group();
  leftElbow.name = 'leftElbow';
  leftElbow.position.set(0.01, -0.21, 0.082);
  const lForearm = new THREE.Mesh(forearmGeo, forearmMat);
  lForearm.position.set(0.045, 0, 0.11);
  lForearm.rotation.x = Math.PI / 2 - 0.3;
  lForearm.castShadow = true;
  leftElbow.add(lForearm);
  shadowMeshes.push(lForearm);

  const lHand = buildArticulatedHand(-1, skinMat, gloveMat, darkPolymerMat, c.gloves, 1.0, lodDetails);
  lHand.position.set(0.068, 0.015, 0.256);
  lHand.rotation.set(0.08, 0.32, 0.24);
  leftElbow.add(lHand);

  // Tactical sleeve cuff trim (hidden when t-shirt)
  if (c.top !== 'tactical_tshirt') {
    const lCuff = new THREE.Mesh(
      new THREE.CylinderGeometry(0.038 * limbScale, 0.038 * limbScale, 0.028, 10),
      gearAccentMat
    );
    lCuff.rotation.x = Math.PI / 2 - 0.3;
    lCuff.position.set(0.062, 0.008, 0.195);
    leftElbow.add(lCuff);
    lodDetails.push(lCuff);
  }

  if (c.accessory === 'tactical_watch') {
    const watch = new THREE.Mesh(
      new THREE.BoxGeometry(0.048, 0.022, 0.042),
      new THREE.MeshStandardMaterial({
        color: 0x131618,
        emissive: 0x2be06c,
        emissiveIntensity: 0.9,
      })
    );
    watch.position.set(0.072, 0.025, 0.195);
    leftElbow.add(watch);
    lodDetails.push(watch);
  }

  leftArm.add(leftElbow);
  torso.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.name = 'rightArm';
  rightArm.position.set(0.228 * widthScale, 0.525, 0);

  const rDeltoid = new THREE.Mesh(
    new THREE.SphereGeometry(0.062 * limbScale, 10, 8),
    c.vest === 'heavy_jugg' ? gearMat : upperSleeveMat
  );
  rDeltoid.scale.set(0.95, 1.15, 1.0);
  rightArm.add(rDeltoid);

  if (c.accessory === 'morale_patch') {
    const patch = new THREE.Mesh(
      new THREE.BoxGeometry(0.012, 0.055, 0.042),
      new THREE.MeshStandardMaterial({ color: 0xd9a441, roughness: 0.55 })
    );
    patch.position.set(0.062 * limbScale, -0.055, 0.02);
    rightArm.add(patch);
    lodDetails.push(patch);
  }

  const rUpper = new THREE.Mesh(upperArmGeo, upperSleeveMat);
  rUpper.position.set(0, 0, 0.025);
  rUpper.rotation.x = -0.38;
  rUpper.castShadow = true;
  rightArm.add(rUpper);
  shadowMeshes.push(rUpper);

  const rightElbow = new THREE.Group();
  rightElbow.name = 'rightElbow';
  rightElbow.position.set(-0.01, -0.21, 0.088);
  const rForearm = new THREE.Mesh(forearmGeo, forearmMat);
  rForearm.position.set(-0.036, 0, 0.105);
  rForearm.rotation.x = Math.PI / 2 - 0.34;
  rForearm.castShadow = true;
  rightElbow.add(rForearm);
  shadowMeshes.push(rForearm);

  const rHand = buildArticulatedHand(1, skinMat, gloveMat, darkPolymerMat, c.gloves, 1.1, lodDetails);
  rHand.position.set(-0.072, 0.012, 0.22);
  rightElbow.add(rHand);

  if (c.top !== 'tactical_tshirt') {
    const rCuff = new THREE.Mesh(
      new THREE.CylinderGeometry(0.038 * limbScale, 0.038 * limbScale, 0.028, 10),
      gearAccentMat
    );
    rCuff.rotation.x = Math.PI / 2 - 0.34;
    rCuff.position.set(-0.056, 0.006, 0.175);
    rightElbow.add(rCuff);
    lodDetails.push(rCuff);
  }

  // Diagonal tactical sling strap across torso
  const slingStrap = new THREE.Mesh(
    new THREE.BoxGeometry(0.032, 0.44, 0.014),
    darkPolymerMat
  );
  slingStrap.position.set(0.01 * widthScale, 0.36, vestFrontSurfaceZ + 0.022);
  slingStrap.rotation.z = -0.62;
  torso.add(slingStrap);
  lodDetails.push(slingStrap);

  // Rifle in hands
  const { rifleGroup, barrelLen } = buildWeaponMesh(
    weaponId,
    opticId,
    gunMetalMat,
    darkPolymerMat,
    gearAccentMat
  );
  rifleGroup.position.set(-0.082, 0.024, 0.3);
  rightElbow.add(rifleGroup);

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(-0.082, 0.04, 0.58 + barrelLen);
  rightElbow.add(muzzlePoint);

  const muzzleFlash = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.14, 0),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.4, 1.5, 0.45),
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
  );
  muzzleFlash.position.copy(muzzlePoint.position);
  muzzleFlash.visible = false;
  rightElbow.add(muzzleFlash);

  rightArm.add(rightElbow);
  torso.add(rightArm);

  let studioAnim: StudioAnimationController | undefined;
  if (options.withAnimationMixer) {
    const mixer = new THREE.AnimationMixer(root);
    const clips = createStudioAnimationClips({
      root,
      torso,
      head,
      leftLeg,
      leftKnee,
      rightLeg,
      rightKnee,
      leftArm,
      leftElbow,
      rightArm,
      rightElbow,
    });
    const actions: Record<StudioAnimationId, THREE.AnimationAction> = {
      stance: mixer.clipAction(clips.stance),
      idle: mixer.clipAction(clips.idle),
      walk: mixer.clipAction(clips.walk),
      run: mixer.clipAction(clips.run),
      crouch: mixer.clipAction(clips.crouch),
      turn: mixer.clipAction(clips.turn),
      interact: mixer.clipAction(clips.interact),
    };
    let activeAction = actions.stance;
    activeAction.play();

    studioAnim = {
      mixer,
      play: (animId, fadeSec = 0.25) => {
        const next = actions[animId];
        if (!next || next === activeAction) return;
        next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play();
        activeAction.crossFadeTo(next, fadeSec, true);
        activeAction = next;
      },
      update: (dt) => {
        mixer.update(dt);
      },
      dispose: () => {
        mixer.stopAllAction();
      },
    };
  }

  const disposeResources = () => {
    studioAnim?.dispose();
    texBundle.dispose();
    root.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.geometry && !m.geometry.userData?.sharedResource) m.geometry.dispose();
      if (m.material) {
        if (Array.isArray(m.material)) {
          m.material.forEach((mat) => {
            if (!mat.userData?.sharedResource) mat.dispose();
          });
        } else if (!m.material.userData?.sharedResource) {
          m.material.dispose();
        }
      }
    });
  };

  return {
    root,
    torso,
    head,
    leftLeg,
    leftKnee,
    rightLeg,
    rightKnee,
    leftArm,
    leftElbow,
    rightArm,
    rightElbow,
    muzzlePoint,
    muzzleFlash,
    hitMeshes,
    headMesh,
    lodDetails,
    shadowMeshes,
    studioAnim,
    disposeResources,
  };
}
