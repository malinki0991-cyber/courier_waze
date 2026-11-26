import * as THREE from 'three';
import { HELMETS, PRIMARY_WEAPONS, UNIFORMS, VESTS } from './catalog';
import { MISSIONS } from './missions';
import { GameTextureSet } from './textures';
import {
  distanceToRiver,
  distanceToRoad,
  distanceToSideTrack,
  getBuildingFootprints,
  getForestBeltInfoAt,
  getPondProximityAt,
  getPondsForMap,
  groundHeightAt,
  hasHarborWater,
  hasRiverOnMap,
  isSnowBiome,
  PLAYABLE_BOUNDS,
  riverCenterZ,
  roadCenterX,
  WorldCollisionData,
} from './terrain';
import {
  BackpackId,
  HelmetId,
  MapBiomeId,
  OpticId,
  PlayerLoadout,
  PrimaryWeaponId,
  VehicleKind,
  VestId,
} from './types';
import { buildDetailedSoldierRig } from './characterBuilder';
import {
  CHARACTER_CLASSES,
  type CharacterCustomization,
  mapLegacyToHelmet,
  mapLegacyUniformToCamo,
} from '../shared/character';

export type SoldierRoleId =
  | 'voron'
  | 'sokol'
  | 'molot'
  | 'iskra'
  | 'dok'
  | 'granit'
  | 'shmel'
  | 'yastreb'
  | 'marksman'
  | 'assault'
  | 'patrol';

export interface SoldierGearVisuals {
  helmet?: HelmetId;
  vest?: VestId;
  backpack?: BackpackId;
  weapon?: PrimaryWeaponId;
  optic?: OpticId;
  character?: CharacterCustomization;
}

export interface SoldierRig {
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
}

export function disposeObject3D(root: THREE.Object3D): void {
  const customDispose = root.userData?.disposeCustomRig as (() => void) | undefined;
  if (typeof customDispose === 'function') {
    customDispose();
    return;
  }
  root.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (m.geometry) {
      m.geometry.dispose();
    }
    if (m.material) {
      if (Array.isArray(m.material)) {
        m.material.forEach((mat) => mat.dispose());
      } else {
        m.material.dispose();
      }
    }
  });
}

export function createSoldierRig(
  isAlly: boolean,
  uniformColor: number,
  accentColor: number,
  textures: GameTextureSet,
  roleId: SoldierRoleId = isAlly ? 'voron' : 'patrol',
  gear?: SoldierGearVisuals
): SoldierRig {
  void textures;
  void uniformColor;
  const effectiveWeapon: PrimaryWeaponId =
    gear?.weapon ??
    (roleId === 'granit'
      ? 'pkp'
      : roleId === 'yastreb' || roleId === 'marksman'
      ? 'svd'
      : roleId === 'sokol' || roleId === 'iskra'
      ? 'val'
      : 'ak12m');

  let customization: CharacterCustomization;
  if (gear?.character) {
    customization = gear.character;
  } else {
    const baseTemplate =
      roleId === 'dok'
        ? CHARACTER_CLASSES.medic.defaultCharacter
        : roleId === 'sokol'
        ? CHARACTER_CLASSES.scout.defaultCharacter
        : roleId === 'granit' || roleId === 'molot'
        ? CHARACTER_CLASSES.engineer.defaultCharacter
        : roleId === 'iskra'
        ? CHARACTER_CLASSES.drone_op.defaultCharacter
        : roleId === 'yastreb' || roleId === 'marksman'
        ? CHARACTER_CLASSES.sniper.defaultCharacter
        : roleId === 'voron'
        ? CHARACTER_CLASSES.commander.defaultCharacter
        : CHARACTER_CLASSES.assault.defaultCharacter;

    const mappedHelmet = gear?.helmet ? mapLegacyToHelmet(gear.helmet) : null;
    customization = {
      ...baseTemplate,
      camoPattern: isAlly ? baseTemplate.camoPattern : 'urban_gray',
      gearScheme: isAlly ? baseTemplate.gearScheme : 'obsidian',
      balaclava: !isAlly ? 'half_mask' : baseTemplate.balaclava,
      helmet: mappedHelmet ? mappedHelmet.helmet : baseTemplate.helmet,
      headwear: mappedHelmet ? mappedHelmet.headwear : baseTemplate.headwear,
      vest: gear?.vest ?? baseTemplate.vest,
      backpack: gear?.backpack ?? baseTemplate.backpack,
    };
  }

  const built = buildDetailedSoldierRig({
    customization,
    weapon: effectiveWeapon,
    optic: gear?.optic ?? 'holo',
    isAlly,
    teamAccentHex: accentColor || (isAlly ? 0x58984c : 0x99352f),
    withAnimationMixer: false,
  });

  built.root.userData.disposeCustomRig = built.disposeResources;

  return {
    root: built.root,
    torso: built.torso,
    head: built.head,
    leftLeg: built.leftLeg,
    leftKnee: built.leftKnee,
    rightLeg: built.rightLeg,
    rightKnee: built.rightKnee,
    leftArm: built.leftArm,
    leftElbow: built.leftElbow,
    rightArm: built.rightArm,
    rightElbow: built.rightElbow,
    muzzlePoint: built.muzzlePoint,
    muzzleFlash: built.muzzleFlash,
    hitMeshes: built.hitMeshes,
    headMesh: built.headMesh,
  };
}

export function animateSoldierRig(
  rig: SoldierRig,
  mode: 'idle' | 'walk' | 'run' | 'crouch' | 'downed',
  phase: number,
  aimPitch = 0,
  dt = 0.016,
  scanYaw = 0
): void {
  if (mode === 'downed') {
    rig.root.rotation.x = THREE.MathUtils.damp(rig.root.rotation.x, -Math.PI * 0.47, 8, dt);
    rig.torso.position.y = THREE.MathUtils.damp(rig.torso.position.y, 0.26, 8, dt);
    rig.torso.rotation.z = THREE.MathUtils.damp(rig.torso.rotation.z, 0.14, 6, dt);
    rig.leftLeg.rotation.x = THREE.MathUtils.damp(rig.leftLeg.rotation.x, 0.28, 7, dt);
    rig.rightLeg.rotation.x = THREE.MathUtils.damp(rig.rightLeg.rotation.x, -0.18, 7, dt);
    rig.leftKnee.rotation.x = THREE.MathUtils.damp(rig.leftKnee.rotation.x, 0.35, 7, dt);
    rig.rightKnee.rotation.x = THREE.MathUtils.damp(rig.rightKnee.rotation.x, 0.55, 7, dt);
    rig.leftArm.rotation.x = THREE.MathUtils.damp(rig.leftArm.rotation.x, -0.45, 7, dt);
    rig.rightArm.rotation.x = THREE.MathUtils.damp(rig.rightArm.rotation.x, -0.25, 7, dt);
    rig.leftElbow.rotation.x = THREE.MathUtils.damp(rig.leftElbow.rotation.x, 0.3, 7, dt);
    rig.rightElbow.rotation.x = THREE.MathUtils.damp(rig.rightElbow.rotation.x, 0.2, 7, dt);
    return;
  }

  rig.root.rotation.x = THREE.MathUtils.damp(rig.root.rotation.x, 0, 10, dt);

  if (mode === 'crouch') {
    rig.torso.position.y = THREE.MathUtils.damp(rig.torso.position.y, 0.56, 10, dt);
    rig.torso.rotation.x = THREE.MathUtils.damp(rig.torso.rotation.x, 0.16, 10, dt);
    rig.torso.rotation.z = THREE.MathUtils.damp(rig.torso.rotation.z, 0.06, 8, dt);
    rig.leftLeg.rotation.x = THREE.MathUtils.damp(rig.leftLeg.rotation.x, -0.95, 10, dt);
    rig.leftKnee.rotation.x = THREE.MathUtils.damp(rig.leftKnee.rotation.x, 1.35, 10, dt);
    rig.rightLeg.rotation.x = THREE.MathUtils.damp(rig.rightLeg.rotation.x, 0.35, 10, dt);
    rig.rightKnee.rotation.x = THREE.MathUtils.damp(rig.rightKnee.rotation.x, 0.9, 10, dt);
  } else {
    const bob =
      mode === 'run'
        ? Math.abs(Math.sin(phase)) * 0.058
        : mode === 'walk'
        ? Math.abs(Math.sin(phase)) * 0.026
        : Math.sin(phase * 0.7) * 0.008;
    rig.torso.position.y = THREE.MathUtils.damp(rig.torso.position.y, 0.9 + bob, 12, dt);
    rig.torso.rotation.x = THREE.MathUtils.damp(
      rig.torso.rotation.x,
      mode === 'run' ? 0.14 : 0.03,
      10,
      dt
    );
    rig.torso.rotation.z = THREE.MathUtils.damp(
      rig.torso.rotation.z,
      mode === 'walk' || mode === 'run' ? Math.sin(phase) * 0.04 : 0,
      10,
      dt
    );
    const swing =
      mode === 'run'
        ? Math.sin(phase) * 0.78
        : mode === 'walk'
        ? Math.sin(phase) * 0.46
        : Math.sin(phase * 0.35) * 0.02;
    rig.leftLeg.rotation.x = THREE.MathUtils.damp(rig.leftLeg.rotation.x, swing, 14, dt);
    rig.rightLeg.rotation.x = THREE.MathUtils.damp(rig.rightLeg.rotation.x, -swing, 14, dt);

    const kneeBendL =
      mode === 'run'
        ? Math.max(0.08, Math.sin(phase + 0.6) * 0.85)
        : mode === 'walk'
        ? Math.max(0.05, Math.sin(phase + 0.5) * 0.48)
        : 0.05;
    const kneeBendR =
      mode === 'run'
        ? Math.max(0.08, Math.sin(phase + Math.PI + 0.6) * 0.85)
        : mode === 'walk'
        ? Math.max(0.05, Math.sin(phase + Math.PI + 0.5) * 0.48)
        : 0.05;
    rig.leftKnee.rotation.x = THREE.MathUtils.damp(rig.leftKnee.rotation.x, kneeBendL, 14, dt);
    rig.rightKnee.rotation.x = THREE.MathUtils.damp(rig.rightKnee.rotation.x, kneeBendR, 14, dt);
  }

  const targetArmX = aimPitch * 0.65 + (mode === 'run' ? 0.28 : 0);
  rig.rightArm.rotation.x = THREE.MathUtils.damp(rig.rightArm.rotation.x, targetArmX, 12, dt);
  rig.leftArm.rotation.x = THREE.MathUtils.damp(rig.leftArm.rotation.x, targetArmX * 0.92, 12, dt);
  rig.rightElbow.rotation.x = THREE.MathUtils.damp(
    rig.rightElbow.rotation.x,
    mode === 'run' ? -0.25 : 0,
    10,
    dt
  );
  rig.leftElbow.rotation.x = THREE.MathUtils.damp(
    rig.leftElbow.rotation.x,
    mode === 'run' ? -0.2 : 0,
    10,
    dt
  );
  rig.head.rotation.x = THREE.MathUtils.damp(rig.head.rotation.x, aimPitch * 0.55, 12, dt);
  rig.head.rotation.y = THREE.MathUtils.damp(rig.head.rotation.y, scanYaw, 6, dt);
}

export interface FirstPersonRig {
  root: THREE.Group;
  rifleGroup: THREE.Group;
  rifleBolt: THREE.Mesh;
  rifleMag: THREE.Group;
  laserBeam: THREE.Mesh;
  pistolGroup: THREE.Group;
  pistolSlide: THREE.Mesh;
  tabletGroup: THREE.Group;
  shovelGroup: THREE.Group;
  builderGroup: THREE.Group;
  grenadeGroup: THREE.Group;
  medkitGroup: THREE.Group;
  muzzleFlash: THREE.Group;
  muzzleLight: THREE.PointLight;
}

export function createFirstPersonRig(
  textures: GameTextureSet,
  loadout?: PlayerLoadout
): FirstPersonRig {
  const root = new THREE.Group();
  root.scale.setScalar(0.56);

  const uniformKey = loadout?.uniform ?? 'woodland';
  const primaryId = loadout?.primary ?? 'ak12m';
  const opticId = loadout?.optic ?? 'holo';
  const secondaryId = loadout?.secondary ?? 'pya';
  const char = loadout?.character;
  const isTshirt = char?.top === 'tactical_tshirt';
  const noGloves = char?.gloves === 'none';

  const skinColors: Record<string, number> = {
    fair: 0xd4ab8e,
    olive: 0xc39776,
    tan: 0xab7c5b,
    bronze: 0x885b3f,
  };
  const skinHex = skinColors[char?.skinTone ?? 'olive'] ?? 0xc39776;

  const sleeveMat = new THREE.MeshStandardMaterial({
    color: isTshirt ? new THREE.Color(skinHex) : new THREE.Color(UNIFORMS[uniformKey].sleeveColor),
    map: isTshirt ? undefined : textures.camo,
    roughness: isTshirt ? 0.68 : 0.85,
  });
  const cuffMat = new THREE.MeshStandardMaterial({
    color: isTshirt ? skinHex : 0x262c22,
    roughness: 0.82,
  });
  const gloveMat = new THREE.MeshStandardMaterial({
    color: noGloves
      ? skinHex
      : char?.gloves === 'light_nomex'
      ? 0x5c5540
      : 0x191b18,
    roughness: noGloves ? 0.68 : 0.65,
    metalness: noGloves ? 0.02 : 0.16,
  });
  const knuckleMat = new THREE.MeshStandardMaterial({
    color: noGloves ? skinHex : 0x2a2d28,
    roughness: 0.45,
    metalness: noGloves ? 0.02 : 0.45,
  });
  const gunSteel = new THREE.MeshStandardMaterial({
    color: 0x1e2226,
    roughness: 0.22,
    metalness: 0.92,
  });
  const gunAnodized = new THREE.MeshStandardMaterial({
    color: 0x2f3430,
    roughness: 0.36,
    metalness: 0.72,
  });
  const polymerMat = new THREE.MeshStandardMaterial({
    color: 0x222621,
    roughness: 0.64,
    metalness: 0.12,
  });
  const tanAccent = new THREE.MeshStandardMaterial({
    color: 0x675e49,
    roughness: 0.58,
    metalness: 0.2,
  });
  const opticGlass = new THREE.MeshStandardMaterial({
    color: 0x2c687d,
    emissive: 0x154032,
    emissiveIntensity: 0.55,
    roughness: 0.06,
    metalness: 0.35,
    transparent: true,
    opacity: 0.48,
  });

  // Helper: Articulated gloved hand with knuckles & segmented fingers
  const buildGlovedHand = (palmW: number, fingerCurl: number): THREE.Group => {
    const hg = new THREE.Group();
    const palm = new THREE.Mesh(new THREE.BoxGeometry(palmW, 0.064, 0.088), gloveMat);
    const knuckleBar = new THREE.Mesh(new THREE.BoxGeometry(palmW + 0.004, 0.022, 0.028), knuckleMat);
    knuckleBar.position.set(0, 0.024, -0.022);
    hg.add(palm, knuckleBar);
    for (let f = 0; f < 4; f++) {
      const fx = -palmW * 0.36 + f * (palmW * 0.24);
      const prox = new THREE.Mesh(new THREE.CylinderGeometry(0.0075, 0.0085, 0.036, 6), gloveMat);
      prox.position.set(fx, 0.014, -0.05);
      prox.rotation.x = fingerCurl;
      const dist = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.0072, 0.03, 6), gloveMat);
      dist.position.set(fx, 0.004, -0.072);
      dist.rotation.x = fingerCurl * 1.45;
      hg.add(prox, dist);
    }
    const thumb = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.009, 0.044, 6), gloveMat);
    thumb.position.set(palmW * 0.46, 0.018, -0.03);
    thumb.rotation.set(0.7, 0, -0.45);
    hg.add(thumb);
    return hg;
  };

  // 1. TACTICAL ASSAULT RIFLE (AK-12M Beveled Frame + Articulated Hands + HDR Holo Reticle)
  const rifleGroup = new THREE.Group();

  const lSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.049, 0.42, 10), sleeveMat);
  lSleeve.position.set(-0.2, -0.15, -0.2);
  lSleeve.rotation.set(Math.PI / 2 + 0.3, 0, -0.45);
  const lCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.04, 10), cuffMat);
  lCuff.position.set(-0.088, -0.09, -0.35);
  lCuff.rotation.set(Math.PI / 2 + 0.3, 0, -0.45);
  const watch = new THREE.Mesh(
    new THREE.BoxGeometry(0.042, 0.016, 0.048),
    new THREE.MeshStandardMaterial({
      color: 0x111417,
      emissive: 0x2ee070,
      emissiveIntensity: 1.4,
    })
  );
  watch.position.set(-0.086, -0.075, -0.35);
  const lHand = buildGlovedHand(0.066, 1.08);
  lHand.position.set(-0.016, -0.068, -0.44);
  lHand.rotation.z = 0.24;

  const rSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.049, 0.38, 10), sleeveMat);
  rSleeve.position.set(0.15, -0.16, -0.06);
  rSleeve.rotation.set(Math.PI / 2 + 0.25, 0, 0.22);
  const rHand = buildGlovedHand(0.064, 1.15);
  rHand.position.set(0.008, -0.09, -0.195);

  // Beveled ExtrudeGeometry Receiver Body
  const recShape = new THREE.Shape();
  recShape.moveTo(-0.026, -0.03);
  recShape.lineTo(0.026, -0.03);
  recShape.lineTo(0.024, 0.026);
  recShape.lineTo(-0.024, 0.026);
  recShape.closePath();
  const recGeo = new THREE.ExtrudeGeometry(recShape, {
    depth: 0.33,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.003,
    bevelThickness: 0.004,
  });
  const lowerRec = new THREE.Mesh(recGeo, gunSteel);
  lowerRec.position.set(0, -0.026, -0.415);

  const upperRec = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.034, 0.33), gunAnodized);
  upperRec.position.set(0, 0.012, -0.25);

  // Segmented Picatinny Top Rail slots
  const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.01, 0.46), gunSteel);
  topRail.position.set(0, 0.032, -0.32);
  for (let s = 0; s < 12; s++) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.005, 0.014), gunAnodized);
    rib.position.set(0, 0.039, -0.12 - s * 0.036);
    rifleGroup.add(rib);
  }

  const rifleBolt = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.022, 0.085), gunSteel);
  rifleBolt.position.set(0.028, 0.005, -0.26);

  const isVal = primaryId === 'val';
  const isPkp = primaryId === 'pkp';
  const isSvd = primaryId === 'svd';

  const handguardMat = isSvd
    ? new THREE.MeshStandardMaterial({ map: textures.wood, color: 0x6f4b30, roughness: 0.72 })
    : polymerMat;
  const handguard = new THREE.Mesh(
    new THREE.BoxGeometry(isPkp ? 0.068 : 0.056, isPkp ? 0.072 : 0.066, isSvd ? 0.34 : 0.26),
    handguardMat
  );
  handguard.position.set(0, -0.012, isSvd ? -0.52 : -0.48);
  for (let v = 0; v < 4; v++) {
    const slot = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.018, 0.028), gunSteel);
    slot.position.set(0, -0.004, -0.4 - v * 0.052);
    rifleGroup.add(slot);
  }
  const foregrip = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.014, 0.09, 8), tanAccent);
  foregrip.position.set(0, -0.075, -0.46);
  if (isPkp) {
    // Carry handle & top feed cover ribs for PKP Pecheneg
    const pkpCarry = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.045, 0.12), gunSteel);
    pkpCarry.position.set(-0.025, 0.052, -0.44);
    rifleGroup.add(pkpCarry);
  }
  const peqBox = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.03, 0.085), tanAccent);
  peqBox.position.set(0.042, 0.002, -0.52);

  const laserBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.002, 0.002, 18, 6),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.8, 0.25, 0.2),
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
  );
  laserBeam.rotation.x = Math.PI / 2;
  laserBeam.position.set(0.042, 0.002, -9.56);
  laserBeam.visible = false;

  const gasTube = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.24, 8), gunSteel);
  gasTube.rotation.x = Math.PI / 2;
  gasTube.position.set(0, 0.014, -0.49);

  const barrelLen = isSvd ? 0.54 : isPkp ? 0.44 : 0.34;
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(isVal ? 0.025 : 0.012, isVal ? 0.025 : 0.013, barrelLen, 10),
    gunSteel
  );
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, -0.01, -0.51 - barrelLen * 0.5);
  const frontSight = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.036, 0.025), gunSteel);
  frontSight.position.set(0, 0.018, isSvd ? -0.92 : -0.74);
  const compensator = new THREE.Mesh(
    new THREE.CylinderGeometry(isVal ? 0.027 : 0.021, isVal ? 0.027 : 0.019, isVal ? 0.24 : 0.12, 10),
    gunAnodized
  );
  compensator.rotation.x = Math.PI / 2;
  compensator.position.set(0, -0.01, isSvd ? -1.04 : isPkp ? -0.96 : -0.87);

  const pistolGrip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.11, 0.052), polymerMat);
  pistolGrip.position.set(0, -0.09, -0.17);
  pistolGrip.rotation.x = -0.3;
  const stockTube = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.2, 8), gunSteel);
  stockTube.rotation.x = Math.PI / 2;
  stockTube.position.set(0, -0.015, -0.02);

  const rifleMag = new THREE.Group();
  if (isPkp) {
    const boxMag = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.13, 0.14), gunAnodized);
    boxMag.position.set(0, -0.1, -0.32);
    rifleMag.add(boxMag);
  } else {
    const magMat = isVal ? polymerMat : tanAccent;
    const magUpper = new THREE.Mesh(new THREE.BoxGeometry(0.034, isSvd ? 0.08 : 0.11, 0.068), magMat);
    magUpper.position.set(0, isSvd ? -0.08 : -0.1, -0.32);
    magUpper.rotation.x = isVal ? 0.06 : 0.15;
    const magLower = new THREE.Mesh(new THREE.BoxGeometry(0.033, isSvd ? 0.05 : 0.11, 0.064), magMat);
    magLower.position.set(0, isSvd ? -0.13 : -0.19, -0.34);
    magLower.rotation.x = isVal ? 0.12 : 0.34;
    rifleMag.add(magUpper, magLower);
  }

  // Optic mount matching selected OpticId ('iron' | 'holo' | 'acog' | 'thermal')
  const opticMount = new THREE.Group();
  if (opticId === 'holo') {
    const holoBase = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.018, 0.085), gunSteel);
    holoBase.position.set(0, 0.044, -0.26);
    const holoHoodL = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.042, 0.075), gunAnodized);
    holoHoodL.position.set(-0.02, 0.072, -0.26);
    const holoHoodR = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.042, 0.075), gunAnodized);
    holoHoodR.position.set(0.02, 0.072, -0.26);
    const holoTop = new THREE.Mesh(new THREE.BoxGeometry(0.047, 0.007, 0.075), gunAnodized);
    holoTop.position.set(0, 0.094, -0.26);
    const opticLens = new THREE.Mesh(new THREE.PlaneGeometry(0.034, 0.036), opticGlass);
    opticLens.position.set(0, 0.072, -0.24);
    const reticleRing = new THREE.Mesh(
      new THREE.RingGeometry(0.0085, 0.0102, 20),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(2.9, 0.35, 0.25),
        side: THREE.DoubleSide,
        toneMapped: false,
      })
    );
    reticleRing.position.set(0, 0.072, -0.26);
    const reticleDot = new THREE.Mesh(
      new THREE.SphereGeometry(0.0018, 6, 6),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 0.45, 0.35), toneMapped: false })
    );
    reticleDot.position.set(0, 0.072, -0.26);
    opticMount.add(holoBase, holoHoodL, holoHoodR, holoTop, opticLens, reticleRing, reticleDot);
  } else if (opticId === 'acog' || opticId === 'thermal') {
    const scopeBase = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.022, 0.14), gunSteel);
    scopeBase.position.set(0, 0.046, -0.26);
    const scopeBody = new THREE.Mesh(
      opticId === 'thermal'
        ? new THREE.BoxGeometry(0.056, 0.054, 0.2)
        : new THREE.CylinderGeometry(0.022, 0.026, 0.19, 12),
      opticId === 'thermal' ? polymerMat : gunAnodized
    );
    if (opticId === 'acog') scopeBody.rotation.x = Math.PI / 2;
    scopeBody.position.set(0, 0.076, -0.26);
    const ocLens = new THREE.Mesh(new THREE.CircleGeometry(0.018, 12), opticGlass);
    ocLens.position.set(0, 0.076, -0.16);
    const retColor =
      opticId === 'thermal' ? new THREE.Color(0.6, 3.0, 2.8) : new THREE.Color(3.0, 0.7, 0.25);
    const reticleDot = new THREE.Mesh(
      new THREE.SphereGeometry(0.002, 6, 6),
      new THREE.MeshBasicMaterial({ color: retColor, toneMapped: false })
    );
    reticleDot.position.set(0, 0.076, -0.158);
    opticMount.add(scopeBase, scopeBody, ocLens, reticleDot);
  } else {
    // Iron rear aperture
    const rearBase = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.024, 0.03), gunSteel);
    rearBase.position.set(0, 0.052, -0.16);
    opticMount.add(rearBase);
  }

  rifleGroup.add(
    lSleeve,
    lCuff,
    watch,
    lHand,
    rSleeve,
    rHand,
    lowerRec,
    upperRec,
    topRail,
    rifleBolt,
    handguard,
    foregrip,
    peqBox,
    laserBeam,
    gasTube,
    barrel,
    frontSight,
    compensator,
    pistolGrip,
    stockTube,
    rifleMag,
    opticMount
  );
  rifleGroup.position.set(0.21, -0.215, -0.08);
  root.add(rifleGroup);

  // 2. TACTICAL PISTOL (ПЯ / АПС)
  const pistolGroup = new THREE.Group();
  const pArm = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.044, 0.36, 10), sleeveMat);
  pArm.position.set(0.08, -0.14, -0.12);
  pArm.rotation.set(Math.PI / 2 + 0.22, 0, 0.18);
  const pHand = buildGlovedHand(0.062, 1.15);
  pHand.position.set(0, -0.062, -0.26);
  const pFrame = new THREE.Mesh(
    new THREE.BoxGeometry(0.032, 0.024, secondaryId === 'aps' ? 0.23 : 0.19),
    polymerMat
  );
  pFrame.position.set(0, -0.018, -0.34);
  const pLight = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.065, 8), gunSteel);
  pLight.rotation.x = Math.PI / 2;
  pLight.position.set(0, -0.038, -0.4);
  const pistolSlide = new THREE.Mesh(
    new THREE.BoxGeometry(0.036, 0.038, secondaryId === 'aps' ? 0.25 : 0.215),
    gunSteel
  );
  pistolSlide.position.set(0, 0.008, -0.34);
  const pSightFront = new THREE.Mesh(
    new THREE.BoxGeometry(0.006, 0.01, 0.008),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 2.8, 1.0), toneMapped: false })
  );
  pSightFront.position.set(0, 0.031, -0.435);
  const pGrip = new THREE.Mesh(
    new THREE.BoxGeometry(0.033, secondaryId === 'aps' ? 0.14 : 0.11, 0.052),
    polymerMat
  );
  pGrip.position.set(0, -0.065, -0.26);
  pGrip.rotation.x = -0.24;
  pistolGroup.add(pArm, pHand, pFrame, pLight, pistolSlide, pSightFront, pGrip);
  pistolGroup.position.set(0.2, -0.2, -0.1);
  pistolGroup.visible = false;
  root.add(pistolGroup);

  // 3. TACTICAL DRONE TABLET
  const tabletGroup = new THREE.Group();
  const tArmL = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.076, 0.34), sleeveMat);
  tArmL.position.set(-0.19, -0.16, -0.14);
  tArmL.rotation.set(0.3, -0.3, 0);
  const tArmR = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.076, 0.34), sleeveMat);
  tArmR.position.set(0.19, -0.16, -0.14);
  tArmR.rotation.set(0.3, 0.3, 0);
  const tBody = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.024), polymerMat);
  tBody.position.set(0, -0.05, -0.34);
  tBody.rotation.x = -0.45;
  const tAntL = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.006, 0.12, 6), gunSteel);
  tAntL.position.set(-0.11, 0.05, -0.38);
  const tAntR = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.006, 0.12, 6), gunSteel);
  tAntR.position.set(0.11, 0.05, -0.38);

  const screenCanv = document.createElement('canvas');
  screenCanv.width = 256;
  screenCanv.height = 160;
  const sCtx = screenCanv.getContext('2d')!;
  sCtx.fillStyle = '#0d2619';
  sCtx.fillRect(0, 0, 256, 160);
  sCtx.strokeStyle = 'rgba(110, 230, 150, 0.4)';
  for (let gx = 0; gx < 256; gx += 32) {
    sCtx.beginPath();
    sCtx.moveTo(gx, 0);
    sCtx.lineTo(gx, 160);
    sCtx.stroke();
  }
  for (let gy = 0; gy < 160; gy += 32) {
    sCtx.beginPath();
    sCtx.moveTo(0, gy);
    sCtx.lineTo(256, gy);
    sCtx.stroke();
  }
  sCtx.beginPath();
  sCtx.arc(128, 80, 48, 0, Math.PI * 2);
  sCtx.stroke();
  const screenTex = new THREE.CanvasTexture(screenCanv);
  screenTex.colorSpace = THREE.SRGBColorSpace;
  const tScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.23, 0.135),
    new THREE.MeshBasicMaterial({ map: screenTex })
  );
  tScreen.position.set(0, -0.044, -0.326);
  tScreen.rotation.x = -0.45;
  tabletGroup.add(tArmL, tArmR, tBody, tAntL, tAntR, tScreen);
  tabletGroup.position.set(0, -0.08, -0.05);
  tabletGroup.visible = false;
  root.add(tabletGroup);

  // 4. FRAG GRENADE VIEWMODEL
  const grenadeGroup = new THREE.Group();
  const gArm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.3), sleeveMat);
  gArm.position.set(0.14, -0.15, -0.16);
  const gBody = new THREE.Mesh(
    new THREE.SphereGeometry(0.044, 12, 10),
    new THREE.MeshStandardMaterial({ color: 0x3b4931, roughness: 0.58, metalness: 0.35 })
  );
  gBody.position.set(0.12, -0.08, -0.32);
  const gFuse = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.032, 8), gunSteel);
  gFuse.position.set(0.12, -0.03, -0.32);
  grenadeGroup.add(gArm, gBody, gFuse);
  grenadeGroup.visible = false;
  root.add(grenadeGroup);

  // 5. FIRST-PERSON MEDKIT BANDAGE VIEWMODEL
  const medkitGroup = new THREE.Group();
  const mArm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.3), sleeveMat);
  mArm.position.set(-0.14, -0.15, -0.16);
  const mPouch = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.09, 0.06),
    new THREE.MeshStandardMaterial({ color: 0x7c2d2a, roughness: 0.65 })
  );
  mPouch.position.set(-0.08, -0.09, -0.34);
  const mCross = new THREE.Mesh(
    new THREE.BoxGeometry(0.05, 0.05, 0.01),
    new THREE.MeshBasicMaterial({ color: 0xf4f4f2 })
  );
  mCross.position.set(-0.08, -0.09, -0.305);
  medkitGroup.add(mArm, mPouch, mCross);
  medkitGroup.visible = false;
  root.add(medkitGroup);

  // Multi-plane Star Muzzle Flash (HDR for Bloom!)
  const muzzleFlash = new THREE.Group();
  const flashMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(3.2, 2.0, 0.65),
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  for (let i = 0; i < 3; i++) {
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.085), flashMat);
    plane.rotation.z = (i * Math.PI) / 3;
    muzzleFlash.add(plane);
  }
  muzzleFlash.position.set(0.21, -0.22, -1.03);
  muzzleFlash.visible = false;
  root.add(muzzleFlash);

  const muzzleLight = new THREE.PointLight(0xffb454, 0, 14, 2);
  muzzleLight.position.set(0.21, -0.2, -1.0);
  root.add(muzzleLight);

  // 3B. TACTICAL SAPPER SHOVEL VIEWMODEL
  const shovelGroup = new THREE.Group();
  const sArmL = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, 0.38, 10), sleeveMat);
  sArmL.position.set(-0.2, -0.15, -0.18);
  sArmL.rotation.set(Math.PI / 2 + 0.25, 0, -0.35);
  const sArmR = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, 0.36, 10), sleeveMat);
  sArmR.position.set(0.16, -0.17, -0.1);
  sArmR.rotation.set(Math.PI / 2 + 0.2, 0, 0.24);
  const sHandL = buildGlovedHand(0.064, 1.15);
  sHandL.position.set(-0.04, -0.06, -0.34);
  const sHandR = buildGlovedHand(0.064, 1.18);
  sHandR.position.set(0.04, -0.12, -0.2);

  const shaftMat = new THREE.MeshStandardMaterial({
    map: textures.wood,
    color: 0x6f4f32,
    roughness: 0.72,
  });
  const shovelAssembly = new THREE.Group();
  const sShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.019, 0.78, 10), shaftMat);
  sShaft.rotation.x = Math.PI / 2 - 0.16;
  sShaft.position.set(0, -0.04, -0.44);
  const sCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.021, 0.11, 10), gunAnodized);
  sCollar.rotation.x = Math.PI / 2 - 0.16;
  sCollar.position.set(0, -0.01, -0.68);
  const sRivet1 = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.048, 6), gunSteel);
  sRivet1.rotation.z = Math.PI / 2;
  sRivet1.position.set(0, -0.01, -0.66);
  const sHandleBar = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.022, 0.022), polymerMat);
  sHandleBar.position.set(0, -0.095, -0.08);
  const sHandleArmL = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.018, 0.06), gunSteel);
  sHandleArmL.position.set(-0.045, -0.088, -0.105);
  const sHandleArmR = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.018, 0.06), gunSteel);
  sHandleArmR.position.set(0.045, -0.088, -0.105);

  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(-0.095, 0.11);
  bladeShape.lineTo(0.095, 0.11);
  bladeShape.lineTo(0.088, -0.06);
  bladeShape.lineTo(0.0, -0.175);
  bladeShape.lineTo(-0.088, -0.06);
  bladeShape.closePath();
  const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
    depth: 0.008,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.002,
    bevelThickness: 0.002,
  });
  const sBladeMat = new THREE.MeshStandardMaterial({
    color: 0x3b4145,
    map: textures.rustedMetal,
    roughness: 0.42,
    metalness: 0.82,
  });
  const sBlade = new THREE.Mesh(bladeGeo, sBladeMat);
  sBlade.position.set(0, 0.025, -0.82);
  sBlade.rotation.x = Math.PI / 2 - 0.12;
  const sBladeRib = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.022, 0.14), gunSteel);
  sBladeRib.position.set(0, 0.028, -0.78);
  sBladeRib.rotation.x = -0.12;
  shovelAssembly.add(sShaft, sCollar, sRivet1, sHandleBar, sHandleArmL, sHandleArmR, sBlade, sBladeRib);
  shovelGroup.add(sArmL, sArmR, sHandL, sHandR, shovelAssembly);
  shovelGroup.position.set(0.18, -0.16, -0.04);
  shovelGroup.visible = false;
  root.add(shovelGroup);

  // 3C. ENGINEERING CONSTRUCTOR / LASER DESIGNATOR VIEWMODEL
  const builderGroup = new THREE.Group();
  const bArmL = new THREE.Mesh(new THREE.BoxGeometry(0.074, 0.074, 0.34), sleeveMat);
  bArmL.position.set(-0.18, -0.16, -0.14);
  bArmL.rotation.set(0.28, -0.28, 0);
  const bHandR = buildGlovedHand(0.062, 1.15);
  bHandR.position.set(0.16, -0.11, -0.22);
  const bChassis = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.045), tanAccent);
  bChassis.position.set(0.02, -0.05, -0.34);
  bChassis.rotation.x = -0.38;
  const bScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.17, 0.095),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 1.35, 0.8), toneMapped: false })
  );
  bScreen.position.set(0.02, -0.042, -0.315);
  bScreen.rotation.x = -0.38;
  const bEmitter = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, 0.09, 10), gunSteel);
  bEmitter.rotation.x = Math.PI / 2;
  bEmitter.position.set(0.11, -0.01, -0.39);
  const bEmitterGlow = new THREE.Mesh(
    new THREE.SphereGeometry(0.012, 8, 8),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 2.4, 1.2), toneMapped: false })
  );
  bEmitterGlow.position.set(0.11, -0.01, -0.435);
  builderGroup.add(bArmL, bHandR, bChassis, bScreen, bEmitter, bEmitterGlow);
  builderGroup.position.set(0.02, -0.08, -0.05);
  builderGroup.visible = false;
  root.add(builderGroup);

  return {
    root,
    rifleGroup,
    rifleBolt,
    rifleMag,
    laserBeam,
    pistolGroup,
    pistolSlide,
    tabletGroup,
    shovelGroup,
    builderGroup,
    grenadeGroup,
    medkitGroup,
    muzzleFlash,
    muzzleLight,
  };
}

export interface DroneModel {
  root: THREE.Group;
  rotors: THREE.Mesh[];
}

export function createDroneModel(isEnemy: boolean, isFpv: boolean): DroneModel {
  const root = new THREE.Group();
  const bodyColor = isEnemy ? (isFpv ? 0x452020 : 0x2a2f33) : 0x2c382f;
  const chassisMat = new THREE.MeshStandardMaterial({
    color: bodyColor,
    roughness: 0.42,
    metalness: 0.6,
  });
  const rotorMat = new THREE.MeshStandardMaterial({
    color: 0x151718,
    roughness: 0.35,
    metalness: 0.72,
    transparent: true,
    opacity: 0.82,
  });

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.11, 0.42), chassisMat);
  body.castShadow = true;
  root.add(body);

  const battery = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.09, 0.25),
    new THREE.MeshStandardMaterial({ color: 0x1e2226, roughness: 0.6 })
  );
  battery.position.y = 0.09;
  root.add(battery);

  if (isFpv) {
    const warhead = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.045, 0.28, 10),
      new THREE.MeshStandardMaterial({ color: 0x3b482f, roughness: 0.55, metalness: 0.4 })
    );
    warhead.rotation.x = Math.PI / 2;
    warhead.position.set(0, -0.09, 0.05);
    root.add(warhead);
  } else {
    const cameraPod = new THREE.Mesh(
      new THREE.SphereGeometry(0.075, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0x101417, roughness: 0.18, metalness: 0.85 })
    );
    cameraPod.position.set(0, -0.07, 0.17);
    root.add(cameraPod);
  }

  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.038, 8, 8),
    new THREE.MeshBasicMaterial({
      color: isEnemy ? new THREE.Color(2.8, 0.35, 0.25) : new THREE.Color(0.35, 2.6, 0.85),
      toneMapped: false,
    })
  );
  beacon.position.set(0, 0.14, -0.12);
  root.add(beacon);

  const rotors: THREE.Mesh[] = [];
  const armOffsets = [
    [-0.3, 0.02, -0.3],
    [0.3, 0.02, -0.3],
    [-0.3, 0.02, 0.3],
    [0.3, 0.02, 0.3],
  ];

  armOffsets.forEach(([ax, ay, az]) => {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.036, 0.45), chassisMat);
    arm.position.set(ax * 0.5, ay, az * 0.5);
    arm.lookAt(ax, ay, az);
    root.add(arm);

    const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.052, 8), chassisMat);
    motor.position.set(ax, ay + 0.02, az);
    root.add(motor);

    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.008, 0.038), rotorMat);
    blade.position.set(ax, ay + 0.058, az);
    root.add(blade);
    rotors.push(blade);
  });

  return { root, rotors };
}

export interface HelicopterModel {
  root: THREE.Group;
  mainRotor: THREE.Group;
  tailRotor: THREE.Group;
}

export function createHelicopterModel(textures: GameTextureSet): HelicopterModel {
  const root = new THREE.Group();

  const hullMat = new THREE.MeshStandardMaterial({
    color: 0x3b4436,
    map: textures.camo,
    roughness: 0.62,
    metalness: 0.32,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x202426,
    roughness: 0.38,
    metalness: 0.8,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x16242b,
    roughness: 0.1,
    metalness: 0.75,
  });

  const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.25, 6.2, 10), hullMat);
  fuselage.rotation.x = Math.PI / 2;
  fuselage.scale.set(1.05, 1.0, 0.96);
  fuselage.position.y = 1.65;
  fuselage.castShadow = true;
  root.add(fuselage);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(1.32, 10, 8), glassMat);
  nose.scale.set(1.0, 0.9, 1.35);
  nose.position.set(0, 1.55, 3.1);
  root.add(nose);

  const cowling = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.78, 3.6), hullMat);
  cowling.position.set(0, 2.85, 0.3);
  cowling.castShadow = true;
  root.add(cowling);

  const tailBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.62, 6.4, 8), hullMat);
  tailBoom.rotation.x = Math.PI / 2;
  tailBoom.position.set(0, 2.05, -5.6);
  tailBoom.castShadow = true;
  root.add(tailBoom);

  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.4, 0.95), hullMat);
  fin.position.set(0, 2.75, -8.5);
  fin.rotation.x = -0.32;
  root.add(fin);

  for (const side of [-1.25, 1.25]) {
    const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 4.8, 8), metalMat);
    skid.rotation.x = Math.PI / 2;
    skid.position.set(side, 0.15, 0.4);
    root.add(skid);
    for (const sz of [-1.1, 1.8]) {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.2, 6), metalMat);
      strut.position.set(side * 0.85, 0.7, sz);
      strut.rotation.z = side > 0 ? -0.35 : 0.35;
      root.add(strut);
    }
  }

  const mainRotor = new THREE.Group();
  mainRotor.position.set(0, 3.45, 0.35);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 0.45, 8), metalMat);
  mainRotor.add(hub);
  for (let b = 0; b < 4; b++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.035, 0.32), metalMat);
    blade.rotation.y = (b * Math.PI) / 2;
    blade.position.y = 0.12;
    mainRotor.add(blade);
  }
  root.add(mainRotor);

  const tailRotor = new THREE.Group();
  tailRotor.position.set(0.25, 3.15, -8.65);
  for (let b = 0; b < 3; b++) {
    const tBlade = new THREE.Mesh(new THREE.BoxGeometry(0.03, 1.55, 0.14), metalMat);
    tBlade.rotation.x = (b * Math.PI) / 3;
    tailRotor.add(tBlade);
  }
  root.add(tailRotor);

  const strobe = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 8, 8),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 0.7, 0.25), toneMapped: false })
  );
  strobe.position.set(0, 3.45, -8.6);
  root.add(strobe);

  return { root, mainRotor, tailRotor };
}

export interface VehicleModel {
  root: THREE.Group;
  wheels: THREE.Object3D[];
  frontWheels: THREE.Object3D[];
  turretPivot: THREE.Group | null;
  muzzlePoint: THREE.Object3D | null;
  mainRotor: THREE.Group | null;
  tailRotor: THREE.Group | null;
  headlightL: THREE.Mesh;
  headlightR: THREE.Mesh;
  hitMeshes: THREE.Mesh[];
}

export function createVehicleModel(kind: VehicleKind, textures: GameTextureSet): VehicleModel {
  if (kind === 'heli') {
    const heli = createHelicopterModel(textures);
    const hlMat = new THREE.MeshBasicMaterial({ color: 0xffe6b0 });
    const hlL = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), hlMat);
    hlL.position.set(-0.5, 1.15, 4.1);
    const hlR = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), hlMat);
    hlR.position.set(0.5, 1.15, 4.1);
    heli.root.add(hlL, hlR);
    const hitMeshes: THREE.Mesh[] = [];
    heli.root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) hitMeshes.push(o as THREE.Mesh);
    });
    return {
      root: heli.root,
      wheels: [],
      frontWheels: [],
      turretPivot: null,
      muzzlePoint: null,
      mainRotor: heli.mainRotor,
      tailRotor: heli.tailRotor,
      headlightL: hlL,
      headlightR: hlR,
      hitMeshes,
    };
  }

  const root = new THREE.Group();
  const wheels: THREE.Object3D[] = [];
  const frontWheels: THREE.Object3D[] = [];
  const hitMeshes: THREE.Mesh[] = [];

  const paintColor =
    kind === 'civilian'
      ? 0x5c6870
      : kind === 'atv'
      ? 0x454f3c
      : kind === 'apc'
      ? 0x3b4437
      : 0x3f4938;

  const hullMat = new THREE.MeshStandardMaterial({
    color: paintColor,
    map: kind === 'civilian' ? undefined : textures.camo,
    roughness: 0.56,
    metalness: 0.35,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x202426, roughness: 0.6, metalness: 0.5 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x161816, roughness: 0.9, metalness: 0.06 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x1e323c,
    roughness: 0.1,
    metalness: 0.72,
    transparent: true,
    opacity: 0.8,
  });
  const woodMat = new THREE.MeshStandardMaterial({ map: textures.wood, roughness: 0.85 });
  const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.2, 1.6), toneMapped: false });

  const makeWheel = (wx: number, wy: number, wz: number, r: number, w: number, isFront: boolean) => {
    const steerGroup = new THREE.Group();
    steerGroup.position.set(wx, wy, wz);
    const spinGroup = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 14), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.52, r * 0.52, w + 0.03, 10), trimMat);
    hub.rotation.z = Math.PI / 2;
    spinGroup.add(tire, hub);
    steerGroup.add(spinGroup);
    root.add(steerGroup);
    wheels.push(spinGroup);
    if (isFront) frontWheels.push(steerGroup);
  };

  let turretPivot: THREE.Group | null = null;
  let muzzlePoint: THREE.Object3D | null = null;
  let hlY = 0.95;
  let hlX = 0.78;
  let hlZ = 2.2;

  if (kind === 'atv') {
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.36, 1.85), hullMat);
    chassis.position.set(0, 0.62, 0);
    chassis.castShadow = true;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.16, 0.78), trimMat);
    seat.position.set(0, 0.86, -0.18);
    const handlePost = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.52, 6), trimMat);
    handlePost.position.set(0, 1.0, 0.52);
    handlePost.rotation.x = -0.3;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.04, 0.04), trimMat);
    bar.position.set(0, 1.22, 0.45);
    const rackF = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.06, 0.44), trimMat);
    rackF.position.set(0, 0.84, 0.74);
    const rackR = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.06, 0.48), trimMat);
    rackR.position.set(0, 0.84, -0.78);
    root.add(chassis, seat, handlePost, bar, rackF, rackR);
    hitMeshes.push(chassis);

    makeWheel(-0.56, 0.34, 0.72, 0.34, 0.24, true);
    makeWheel(0.56, 0.34, 0.72, 0.34, 0.24, true);
    makeWheel(-0.56, 0.34, -0.72, 0.34, 0.24, false);
    makeWheel(0.56, 0.34, -0.72, 0.34, 0.24, false);
    hlY = 0.78;
    hlX = 0.26;
    hlZ = 0.94;
  } else if (kind === 'apc') {
    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.65, 1.15, 6.2), hullMat);
    hull.position.set(0, 1.08, 0);
    hull.castShadow = true;
    const slopedNose = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.72, 1.25), hullMat);
    slopedNose.position.set(0, 1.05, 3.05);
    slopedNose.rotation.x = 0.45;
    const upper = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.52, 4.7), hullMat);
    upper.position.set(0, 1.82, -0.2);
    upper.castShadow = true;
    root.add(hull, slopedNose, upper);
    hitMeshes.push(hull, upper);

    turretPivot = new THREE.Group();
    turretPivot.position.set(0, 2.15, 0.7);
    const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.78, 0.58, 8), hullMat);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.08, 2.35, 8), trimMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.08, 1.45);
    muzzlePoint = new THREE.Object3D();
    muzzlePoint.position.set(0, 0.08, 2.65);
    turretPivot.add(turret, barrel, muzzlePoint);
    root.add(turretPivot);

    for (const wz of [2.15, 0.72, -0.72, -2.15]) {
      const isF = wz > 0;
      makeWheel(-1.32, 0.54, wz, 0.54, 0.36, isF);
      makeWheel(1.32, 0.54, wz, 0.54, 0.36, isF);
    }
    hlY = 1.18;
    hlX = 0.95;
    hlZ = 3.55;
  } else if (kind === 'truck') {
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.42, 6.2), trimMat);
    chassis.position.set(0, 0.78, 0);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.38, 1.95), hullMat);
    cab.position.set(0, 1.62, 1.85);
    cab.castShadow = true;
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.55, 0.08), glassMat);
    windshield.position.set(0, 1.86, 2.83);
    const bed = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.25, 3.65), woodMat);
    bed.position.set(0, 1.58, -1.15);
    bed.castShadow = true;
    const tarp = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 3.6, 10, 1, false, 0, Math.PI), hullMat);
    tarp.rotation.z = Math.PI / 2;
    tarp.rotation.y = Math.PI / 2;
    tarp.scale.set(1, 0.65, 1);
    tarp.position.set(0, 2.2, -1.15);
    root.add(chassis, cab, windshield, bed, tarp);
    hitMeshes.push(cab, bed);

    makeWheel(-1.1, 0.48, 2.0, 0.48, 0.32, true);
    makeWheel(1.1, 0.48, 2.0, 0.48, 0.32, true);
    makeWheel(-1.1, 0.48, -0.5, 0.48, 0.34, false);
    makeWheel(1.1, 0.48, -0.5, 0.48, 0.34, false);
    makeWheel(-1.1, 0.48, -2.0, 0.48, 0.34, false);
    makeWheel(1.1, 0.48, -2.0, 0.48, 0.34, false);
    hlY = 1.05;
    hlX = 0.84;
    hlZ = 2.85;
  } else {
    // 'suv' or 'civilian'
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.85, 4.35), hullMat);
    body.position.set(0, 0.92, 0);
    body.castShadow = true;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.72, 2.35), hullMat);
    cabin.position.set(0, 1.66, -0.25);
    cabin.castShadow = true;
    const wind = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.5, 0.1), glassMat);
    wind.position.set(0, 1.65, 0.92);
    wind.rotation.x = -0.22;
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.28, 0.25), trimMat);
    bumper.position.set(0, 0.64, 2.22);
    root.add(body, cabin, wind, bumper);
    if (kind === 'suv') {
      const hatch = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.42, 0.16, 10), trimMat);
      hatch.position.set(0, 2.08, -0.2);
      root.add(hatch);
    } else {
      const rack = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.08, 1.6), trimMat);
      rack.position.set(0, 2.06, -0.35);
      root.add(rack);
    }
    hitMeshes.push(body, cabin);

    makeWheel(-1.02, 0.44, 1.38, 0.44, 0.3, true);
    makeWheel(1.02, 0.44, 1.38, 0.44, 0.3, true);
    makeWheel(-1.02, 0.44, -1.38, 0.44, 0.3, false);
    makeWheel(1.02, 0.44, -1.38, 0.44, 0.3, false);
    hlY = 0.95;
    hlX = 0.74;
    hlZ = 2.2;
  }

  const headlightL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.06), lampMat);
  headlightL.position.set(-hlX, hlY, hlZ);
  const headlightR = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.06), lampMat);
  headlightR.position.set(hlX, hlY, hlZ);
  root.add(headlightL, headlightR);

  return {
    root,
    wheels,
    frontWheels,
    turretPivot,
    muzzlePoint,
    mainRotor: null,
    tailRotor: null,
    headlightL,
    headlightR,
    hitMeshes,
  };
}

export function createSteelTargetMesh(): { root: THREE.Group; plate: THREE.Mesh } {
  const root = new THREE.Group();
  const post = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.7, 0.14),
    new THREE.MeshStandardMaterial({ color: 0x2d3236, metalness: 0.7, roughness: 0.45 })
  );
  post.position.y = 0.35;
  const plate = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.95, 0.06),
    new THREE.MeshStandardMaterial({ color: 0x3b667d, roughness: 0.35, metalness: 0.6 })
  );
  plate.position.y = 1.05;
  plate.castShadow = true;
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.1, 0.16, 16),
    new THREE.MeshBasicMaterial({ color: 0xffd25a, side: THREE.DoubleSide })
  );
  ring.position.set(0, 1.15, 0.04);
  plate.add(ring);
  root.add(post, plate);
  return { root, plate };
}

export function createSkyDome(): {
  mesh: THREE.Mesh;
  uniforms: {
    uTopColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uTime: { value: number };
    uCloudCover: { value: number };
  };
} {
  const uniforms = {
    uTopColor: { value: new THREE.Color(0x2d3c47) },
    uHorizonColor: { value: new THREE.Color(0x6d7c7e) },
    uSunColor: { value: new THREE.Color(0xffe1b8) },
    uSunDir: { value: new THREE.Vector3(0.5, 0.45, 0.3).normalize() },
    uTime: { value: 0 },
    uCloudCover: { value: 0.56 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      uniform float uTime;
      uniform float uCloudCover;
      varying vec3 vWorldDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.05;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vWorldDir);
        float h = clamp(d.y * 1.4, 0.0, 1.0);
        vec3 col = mix(uHorizonColor, uTopColor, pow(h, 0.65));

        vec3 sDir = normalize(uSunDir);
        float sunAmt = max(dot(d, sDir), 0.0);
        col += uSunColor * pow(sunAmt, 10.0) * 0.42;
        col += uSunColor * pow(sunAmt, 160.0) * 1.1;

        if (d.y > 0.01) {
          vec2 cloudUv = (d.xz / (d.y + 0.16)) * 1.15 + vec2(uTime * 0.014, uTime * 0.006);
          float c = fbm(cloudUv);
          float detail = fbm(cloudUv * 2.7 - vec2(uTime * 0.009, 0.0));
          float density = smoothstep(1.0 - uCloudCover, 0.92, c * 0.72 + detail * 0.28);
          float horizonFade = smoothstep(0.01, 0.24, d.y);
          vec3 cloudBright = mix(uHorizonColor * 1.18, uSunColor * 0.98, pow(sunAmt, 4.0) * 0.55);
          vec3 cloudShadow = mix(uTopColor * 0.72, uHorizonColor * 0.75, 0.5);
          vec3 cloudCol = mix(cloudShadow, cloudBright, smoothstep(0.25, 0.85, detail));
          col = mix(col, cloudCol, density * horizonFade * 0.82);
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(480, 28, 18), mat);
  return { mesh, uniforms };
}

function buildCurvedGrassTuftGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const bladeCount = 5;
  const segs = 3;
  let vertOffset = 0;

  for (let b = 0; b < bladeCount; b++) {
    const yaw = (b / bladeCount) * Math.PI * 2 + (b % 2) * 0.35;
    const ox = Math.cos(yaw) * 0.07;
    const oz = Math.sin(yaw) * 0.07;
    const leanOut = 0.16 + (b % 3) * 0.06;
    const h = 0.68 + (b % 3) * 0.16;
    const baseWidth = 0.048;

    const rightX = -Math.sin(yaw);
    const rightZ = Math.cos(yaw);
    const fwdX = Math.cos(yaw);
    const fwdZ = Math.sin(yaw);

    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const w = baseWidth * (1 - t * 0.92);
      const curve = t * t * leanOut;
      const cy = t * h;
      const cx = ox + fwdX * curve;
      const cz = oz + fwdZ * curve;

      positions.push(cx - rightX * w, cy, cz - rightZ * w);
      positions.push(cx + rightX * w, cy, cz + rightZ * w);

      const nx = fwdX * 0.35;
      const ny = 0.92;
      const nz = fwdZ * 0.35;
      normals.push(nx, ny, nz, nx, ny, nz);
      uvs.push(0, t, 1, t);
    }

    for (let s = 0; s < segs; s++) {
      const i0 = vertOffset + s * 2;
      indices.push(i0, i0 + 1, i0 + 2);
      indices.push(i0 + 1, i0 + 3, i0 + 2);
    }
    vertOffset += (segs + 1) * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds a continuous terrain-conforming road ribbon mesh following roadCenterX(z, mapId).
 */
function buildRoadRibbonGeometry(mapId: MapBiomeId, width: number, zMin: number, zMax: number, stepZ = 3): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const zVals: number[] = [];
  for (let z = zMin; z <= zMax; z += stepZ) {
    zVals.push(z);
  }
  if (zVals[zVals.length - 1] < zMax) zVals.push(zMax);

  const hw = width * 0.5;
  let distAcc = 0;

  for (let i = 0; i < zVals.length; i++) {
    const z = zVals[i];
    const cx = roadCenterX(z, mapId);
    const nextZ = zVals[Math.min(zVals.length - 1, i + 1)];
    const prevZ = zVals[Math.max(0, i - 1)];
    const dx = roadCenterX(nextZ, mapId) - roadCenterX(prevZ, mapId);
    const dz = Math.max(0.01, nextZ - prevZ);
    const len = Math.hypot(dx, dz);
    const rightX = dz / len;
    const rightZ = -dx / len;

    const lx = cx - rightX * hw;
    const lz = z - rightZ * hw;
    const rx = cx + rightX * hw;
    const rz = z + rightZ * hw;

    const ly = groundHeightAt(lx, lz, mapId) + 0.055;
    const ry = groundHeightAt(rx, rz, mapId) + 0.055;

    positions.push(lx, ly, lz, rx, ry, rz);
    if (i > 0) distAcc += Math.hypot(cx - roadCenterX(zVals[i - 1], mapId), z - zVals[i - 1]);
    uvs.push(0, distAcc * 0.09, 1, distAcc * 0.09);

    if (i < zVals.length - 1) {
      const i0 = i * 2;
      indices.push(i0, i0 + 2, i0 + 1);
      indices.push(i0 + 1, i0 + 2, i0 + 3);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

export function buildMapEnvironment(
  mapId: MapBiomeId,
  scene: THREE.Scene,
  textures: GameTextureSet,
  quality: 'low' | 'medium' | 'high',
  isSoftwareGl: boolean,
  ewZonesOverride?: { id: string; x: number; z: number }[]
): {
  worldGroup: THREE.Group;
  collisions: WorldCollisionData;
  grassMaterial: THREE.MeshStandardMaterial;
  jammerNodes: Map<string, THREE.Group>;
  evacFlarePos: THREE.Vector3;
  wreckPositions: THREE.Vector3[];
  windUniforms: {
    uTime: { value: number };
    uWind: { value: number };
    uInteractors: { value: THREE.Vector4[] };
  };
  lodObjects: THREE.LOD[];
} {
  const worldGroup = new THREE.Group();
  worldGroup.name = `world-${mapId}`;
  scene.add(worldGroup);

  const collisions: WorldCollisionData = {
    boxes: [],
    cylinders: [],
    floors: [],
    covers: [],
    occluders: [],
    destructibles: [],
    doors: [],
  };
  const lodObjects: THREE.LOD[] = [];
  const isSnowMap = isSnowBiome(mapId);

  const seeded = (n: number) => {
    const s = Math.sin((n + mapId.length * 13) * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
  };

  // Shared PBR Materials
  const concreteMat = new THREE.MeshStandardMaterial({
    map: textures.concrete,
    normalMap: textures.concreteNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.86,
    metalness: 0.06,
  });
  const asphaltMat = new THREE.MeshStandardMaterial({
    map: textures.asphalt,
    normalMap: textures.asphaltNormal,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughness: 0.82,
    metalness: 0.05,
  });
  const gravelMat = new THREE.MeshStandardMaterial({
    map: textures.gravel,
    normalMap: textures.gravelNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.92,
    metalness: 0.02,
  });
  const brickMat = new THREE.MeshStandardMaterial({
    map: textures.brick,
    normalMap: textures.brickNormal,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughness: 0.9,
    metalness: 0.03,
  });
  const plasterMat = new THREE.MeshStandardMaterial({
    map: textures.plaster,
    normalMap: textures.plasterNormal,
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughness: 0.88,
    metalness: 0.02,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    map: textures.wood,
    normalMap: textures.woodNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.85,
    metalness: 0.04,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    map: textures.roofShingle,
    normalMap: textures.roofNormal,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughness: 0.82,
    metalness: 0.06,
  });
  const metalSheetMat = new THREE.MeshStandardMaterial({
    color: 0x485249,
    map: textures.rustedMetal,
    normalMap: textures.metalNormal,
    roughness: 0.54,
    metalness: 0.65,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x353c42,
    normalMap: textures.metalNormal,
    roughness: 0.38,
    metalness: 0.84,
  });
  const barrelMat = new THREE.MeshStandardMaterial({
    color: 0x8f2b22,
    map: textures.rustedMetal,
    normalMap: textures.metalNormal,
    roughness: 0.52,
    metalness: 0.55,
  });
  const windowGlassMat = new THREE.MeshStandardMaterial({
    map: textures.glassPane,
    color: 0x9ec4d4,
    roughness: 0.08,
    metalness: 0.25,
    transparent: true,
    opacity: 0.58,
    side: THREE.DoubleSide,
  });
  const snowCapMat = new THREE.MeshStandardMaterial({
    map: textures.snow,
    normalMap: textures.snowNormal,
    roughness: 0.82,
    metalness: 0.02,
  });
  const rockMat = new THREE.MeshStandardMaterial({
    color: isSnowMap ? 0x52575e : 0x5c5e58,
    map: textures.concrete,
    normalMap: textures.concreteNormal,
    roughness: 0.92,
  });

  const footprints = getBuildingFootprints(mapId);
  const nearBuilding = (px: number, pz: number, margin = 4.2) => {
    for (let i = 0; i < footprints.length; i++) {
      const bf = footprints[i];
      if (Math.abs(px - bf.x) < bf.w * 0.5 + margin && Math.abs(pz - bf.z) < bf.d * 0.5 + margin) {
        return true;
      }
    }
    return false;
  };

  // --- 1. CONTINUOUS CURVED ROAD RIBBON, HARBOR SEA, RUNWAY & RAIL TRACKS ---
  const roadWidth =
    mapId === 'ruined_city'
      ? 11.0
      : mapId === 'abandoned_airfield'
      ? 18.0
      : mapId === 'alpine_base' || mapId === 'industrial_zone' || mapId === 'coastal_port'
      ? 8.5
      : 7.0;
  const roadMaxZ = mapId === 'coastal_port' ? 80 : 155;
  const roadGeo = buildRoadRibbonGeometry(mapId, roadWidth, -155, roadMaxZ, 3);
  const roadMat =
    mapId === 'ruined_city' ||
    mapId === 'alpine_base' ||
    mapId === 'river_kpp' ||
    mapId === 'industrial_zone' ||
    mapId === 'coastal_port' ||
    mapId === 'abandoned_airfield' ||
    mapId === 'rail_station'
      ? asphaltMat
      : gravelMat;
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  worldGroup.add(roadMesh);

  if (mapId === 'abandoned_airfield') {
    // Painted white runway center dashes & threshold bars
    const stripeMat = new THREE.MeshBasicMaterial({ color: 0xd9dce0 });
    for (let rz = -110; rz <= 110; rz += 12) {
      const dash = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.04, 5.5), stripeMat);
      dash.position.set(0, groundHeightAt(0, rz, mapId) + 0.08, rz);
      worldGroup.add(dash);
    }
    for (const tz of [-108, 108]) {
      for (let tx = -7; tx <= 7; tx += 2.8) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.04, 6.5), stripeMat);
        bar.position.set(tx, groundHeightAt(tx, tz, mapId) + 0.08, tz);
        worldGroup.add(bar);
      }
    }
  }

  if (hasHarborWater(mapId)) {
    const seaMat = new THREE.MeshStandardMaterial({
      color: 0x163847,
      roughness: 0.12,
      metalness: 0.78,
      transparent: true,
      opacity: 0.92,
    });
    const seaMesh = new THREE.Mesh(new THREE.PlaneGeometry(520, 190), seaMat);
    seaMesh.rotation.x = -Math.PI / 2;
    seaMesh.position.set(0, -0.45, 175);
    worldGroup.add(seaMesh);

    // Concrete port quay edge & central wooden/concrete pier extending to z=108
    const quay = new THREE.Mesh(new THREE.BoxGeometry(140, 2.2, 4.0), concreteMat);
    quay.position.set(0, 0.4, 82);
    quay.receiveShadow = true;
    worldGroup.add(quay);

    const pier = new THREE.Mesh(new THREE.BoxGeometry(14, 0.55, 28), concreteMat);
    pier.position.set(0, 1.05, 96);
    pier.castShadow = true;
    pier.receiveShadow = true;
    worldGroup.add(pier);
    collisions.floors.push({
      minX: -7,
      maxX: 7,
      minZ: 82,
      maxZ: 110,
      yStart: 1.32,
      yEnd: 1.32,
      surface: 'concrete',
    });
  }

  if (mapId === 'rail_station') {
    // Twin parallel railroad tracks at x = 6 and x = 13
    const tieMat = woodMat;
    const railMat = steelMat;
    for (const trackX of [6, 13]) {
      for (let rz = -124; rz <= 124; rz += 2.2) {
        const gy = groundHeightAt(trackX, rz, mapId);
        const tie = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.12, 0.28), tieMat);
        tie.position.set(trackX, gy + 0.06, rz);
        worldGroup.add(tie);
      }
      for (const railOff of [-0.75, 0.75]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.16, 250), railMat);
        rail.position.set(trackX + railOff, 1.18, 0);
        worldGroup.add(rail);
      }
    }
  }

  const uInteractors: THREE.Vector4[] = [];
  for (let i = 0; i < 8; i++) {
    uInteractors.push(new THREE.Vector4(9999, 0, 9999, 0));
  }
  const windUniforms = {
    uTime: { value: 0 },
    uWind: { value: 1.0 },
    uInteractors: { value: uInteractors },
  };

  if (hasRiverOnMap(mapId)) {
    const streamPts: THREE.Vector3[] = [];
    for (let x = -175; x <= 175; x += 10) {
      streamPts.push(new THREE.Vector3(x, mapId === 'river_kpp' ? -0.45 : -0.35, riverCenterZ(x, mapId)));
    }
    const streamCurve = new THREE.CatmullRomCurve3(streamPts);
    const streamGeo = new THREE.TubeGeometry(streamCurve, 64, mapId === 'river_kpp' ? 4.3 : 3.1, 6, false);
    streamGeo.scale(1, 0.12, 1);
    const streamMat = new THREE.MeshStandardMaterial({
      color: 0x253e43,
      roughness: 0.08,
      metalness: 0.72,
      transparent: true,
      opacity: 0.9,
    });
    streamMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = windUniforms.uTime;
      shader.vertexShader =
        `varying vec3 vWaterPos;\n` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>\nvWaterPos = position;`
        );
      shader.fragmentShader =
        `uniform float uTime;\nvarying vec3 vWaterPos;\n` +
        shader.fragmentShader.replace(
          '#include <roughnessmap_fragment>',
          `
          #include <roughnessmap_fragment>
          float ripple = sin(vWaterPos.x * 2.2 - uTime * 3.2 + sin(vWaterPos.z * 3.0)) * 0.5 + 0.5;
          diffuseColor.rgb += vec3(0.06, 0.09, 0.11) * ripple;
          `
        );
    };
    const streamMesh = new THREE.Mesh(streamGeo, streamMat);
    streamMesh.position.y = -0.32;
    worldGroup.add(streamMesh);

    // Main Road Bridge
    const bridgeZ = riverCenterZ(roadCenterX(0, mapId), mapId);
    const bridgeX = roadCenterX(bridgeZ, mapId);
    const bridgeY = Math.max(groundHeightAt(bridgeX, bridgeZ - 7, mapId), groundHeightAt(bridgeX, bridgeZ + 7, mapId)) + 0.14;
    const bridgeGroup = new THREE.Group();
    bridgeGroup.position.set(bridgeX, bridgeY, bridgeZ);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.38, 14.4), woodMat);
    deck.castShadow = true;
    deck.receiveShadow = true;
    const railL = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.92, 14.4), concreteMat);
    railL.position.set(-3.4, 0.55, 0);
    const railR = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.92, 14.4), concreteMat);
    railR.position.set(3.4, 0.55, 0);
    bridgeGroup.add(deck, railL, railR);
    worldGroup.add(bridgeGroup);
    collisions.occluders.push(railL, railR);
    collisions.floors.push({
      minX: bridgeX - 3.3,
      maxX: bridgeX + 3.3,
      minZ: bridgeZ - 7.2,
      maxZ: bridgeZ + 7.2,
      yStart: bridgeY + 0.19,
      yEnd: bridgeY + 0.19,
      surface: 'wood',
    });

    if (mapId === 'river_kpp') {
      const wbX = -16;
      const wbZ = riverCenterZ(wbX, mapId);
      const wbY = Math.max(groundHeightAt(wbX, wbZ - 7, mapId), groundHeightAt(wbX, wbZ + 7, mapId)) + 0.12;
      const wbGroup = new THREE.Group();
      wbGroup.position.set(wbX, wbY, wbZ);
      const wbDeck = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.3, 13.5), woodMat);
      wbDeck.castShadow = true;
      wbDeck.receiveShadow = true;
      wbGroup.add(wbDeck);
      for (const sx of [-1.55, 1.55]) {
        const postF = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.0, 13.5), woodMat);
        postF.position.set(sx, 0.55, 0);
        wbGroup.add(postF);
      }
      worldGroup.add(wbGroup);
      collisions.floors.push({
        minX: wbX - 1.6,
        maxX: wbX + 1.6,
        minZ: wbZ - 6.75,
        maxZ: wbZ + 6.75,
        yStart: wbY + 0.15,
        yEnd: wbY + 0.15,
        surface: 'wood',
      });
    }
  }

  // --- 1B. NATURAL PONDS & SHORELINE WATER ---
  const ponds = getPondsForMap(mapId);
  if (ponds.length > 0) {
    const pondMat = new THREE.MeshStandardMaterial({
      color: 0x223b38,
      roughness: 0.1,
      metalness: 0.74,
      transparent: true,
      opacity: 0.88,
    });
    pondMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = windUniforms.uTime;
      shader.vertexShader =
        `varying vec3 vPondPos;\n` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>\nvPondPos = position;`
        );
      shader.fragmentShader =
        `uniform float uTime;\nvarying vec3 vPondPos;\n` +
        shader.fragmentShader.replace(
          '#include <roughnessmap_fragment>',
          `
          #include <roughnessmap_fragment>
          float wRipple = sin(vPondPos.x * 8.0 + uTime * 2.1) * cos(vPondPos.y * 8.0 - uTime * 1.6) * 0.5 + 0.5;
          diffuseColor.rgb += vec3(0.035, 0.055, 0.055) * wRipple;
          `
        );
    };
    const pondGeo = new THREE.CircleGeometry(1, 28);
    pondGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < ponds.length; i++) {
      const p = ponds[i];
      const pondMesh = new THREE.Mesh(pondGeo, pondMat);
      pondMesh.position.set(p.x, p.waterY, p.z);
      pondMesh.scale.set(p.rx * 1.04, 1, p.rz * 1.04);
      pondMesh.receiveShadow = true;
      worldGroup.add(pondMesh);
    }
  }

  // --- 2. FOREST BELTS, MULTI-SPECIES TREES, DAMAGED TRUNKS, FALLEN LOGS & REACTIVE FOLIAGE ---
  type TreeSpecies = 'pine' | 'spruce' | 'birch' | 'damaged';
  const treePositions: {
    x: number;
    z: number;
    scale: number;
    species: TreeSpecies;
    dryTone: boolean;
  }[] = [];
  const treeTarget =
    mapId === 'forest_frontier'
      ? quality === 'low' ? 460 : quality === 'medium' ? 680 : 900
      : mapId === 'farmlands' || mapId === 'rural_village' || mapId === 'river_kpp'
      ? quality === 'low' ? 320 : quality === 'medium' ? 500 : 660
      : mapId === 'ruined_city' || mapId === 'abandoned_airfield' || mapId === 'coastal_port'
      ? quality === 'low' ? 160 : 240
      : quality === 'low' ? 280 : quality === 'medium' ? 440 : 580;

  let attempt = 0;
  while (treePositions.length < treeTarget && attempt < 9600) {
    attempt++;
    const rx = (seeded(attempt * 3 + 1) - 0.5) * 314;
    const rz = (seeded(attempt * 3 + 2) - 0.5) * 314;

    if (distanceToRoad(rx, rz, mapId) < 8.8) continue;
    if (distanceToSideTrack(rx, rz, mapId) < 4.5) continue;
    if (distanceToRiver(rx, rz, mapId) < 6.8) continue;
    if (getPondProximityAt(rx, rz, mapId).normDist < 1.28) continue;
    if (hasHarborWater(mapId) && rz > 76) continue;
    if (nearBuilding(rx, rz, 5.2)) continue;
    if (mapId === 'forest_frontier' && Math.hypot(rx + 12, rz + 112) < 10) continue;
    if (mapId === 'alpine_base' && rz > -36 && rz < 92 && Math.abs(rx) < 52) continue;
    if (mapId === 'ruined_city' && rz > -85 && rz < 92 && Math.abs(rx) < 50) continue;
    if (mapId === 'industrial_zone' && rz > -70 && rz < 86 && Math.abs(rx) < 50) continue;
    if (mapId === 'abandoned_airfield' && rz > -115 && rz < 115 && Math.abs(rx) < 54) continue;
    if (mapId === 'coastal_port' && rz > -60 && Math.abs(rx) < 56) continue;
    if (mapId === 'rail_station' && rx > -8 && rx < 36 && Math.abs(rz) < 105) continue;

    const belt = getForestBeltInfoAt(rx, rz, mapId);
    const acceptChance =
      mapId === 'forest_frontier'
        ? belt.intensity * 0.85 + 0.25
        : mapId === 'farmlands' || mapId === 'rural_village'
        ? belt.intensity * 0.96 + 0.04
        : belt.intensity * 0.82 + (Math.abs(rx) > 54 ? 0.14 : 0.02);

    if (seeded(attempt * 7 + 19) > acceptChance) continue;

    const spRand = seeded(attempt * 11 + 5);
    let species: TreeSpecies;
    if (isSnowMap) {
      species = spRand < 0.08 ? 'damaged' : spRand > 0.34 ? 'spruce' : 'pine';
    } else if (belt.style === 'conifer') {
      species = spRand < 0.09 ? 'damaged' : spRand < 0.56 ? 'pine' : spRand < 0.9 ? 'spruce' : 'birch';
    } else if (belt.style === 'birch') {
      species = spRand < 0.08 ? 'damaged' : spRand < 0.74 ? 'birch' : 'pine';
    } else if (belt.style === 'dry') {
      species = spRand < 0.26 ? 'damaged' : spRand < 0.68 ? 'birch' : 'pine';
    } else {
      species = spRand < 0.1 ? 'damaged' : spRand < 0.44 ? 'pine' : spRand < 0.7 ? 'spruce' : 'birch';
    }

    treePositions.push({
      x: rx,
      z: rz,
      scale: 0.74 + seeded(attempt * 5 + 3) * 0.96,
      species,
      dryTone: belt.style === 'dry' || seeded(attempt * 13 + 9) < 0.16,
    });
  }

  const trunkGeo = new THREE.CylinderGeometry(0.14, 0.44, 6.2, 8);
  trunkGeo.translate(0, 3.0, 0);
  const rootFlareGeo = new THREE.ConeGeometry(0.72, 1.05, 7);
  rootFlareGeo.translate(0, 0.48, 0);
  const damagedTrunkGeo = new THREE.CylinderGeometry(0.22, 0.46, 3.3, 7);
  damagedTrunkGeo.translate(0, 1.6, 0);

  const trunkMat = new THREE.MeshStandardMaterial({
    map: textures.bark,
    normalMap: textures.barkNormal,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughness: 0.92,
    metalness: 0.02,
  });
  const birchTrunkMat = new THREE.MeshStandardMaterial({
    map: textures.birchBark,
    normalMap: textures.barkNormal,
    roughness: 0.82,
    metalness: 0.02,
  });

  const spruceLowerGeo = new THREE.ConeGeometry(2.75, 4.5, 9);
  spruceLowerGeo.translate(0, 4.4, 0);
  const spruceMidGeo = new THREE.ConeGeometry(2.02, 3.9, 9);
  spruceMidGeo.translate(0, 6.9, 0);
  const spruceTopGeo = new THREE.ConeGeometry(1.24, 3.15, 8);
  spruceTopGeo.translate(0, 9.15, 0);
  const birchCrownGeo = new THREE.DodecahedronGeometry(1.68, 1);
  birchCrownGeo.translate(0, 6.1, 0);
  const birchSubCrownGeo = new THREE.DodecahedronGeometry(1.18, 1);
  birchSubCrownGeo.translate(0.9, 5.4, 0.45);

  const foliageMat = new THREE.MeshStandardMaterial({
    map: textures.foliage,
    color: isSnowMap ? 0x6f857a : 0xffffff,
    roughness: 0.86,
    metalness: 0.02,
  });

  // Reactive vegetation shader helper (shared by grass, pass-through bushes, and shoreline reeds)
  const injectReactiveSway = (mat: THREE.MeshStandardMaterial, heightNorm: number, pushScale: number) => {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = windUniforms.uTime;
      shader.uniforms.uWind = windUniforms.uWind;
      shader.uniforms.uInteractors = windUniforms.uInteractors;
      shader.vertexShader =
        `uniform float uTime;\nuniform float uWind;\nuniform vec4 uInteractors[8];\n` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
          #include <begin_vertex>
          float swayH = clamp(position.y / ${heightNorm.toFixed(2)}, 0.0, 1.0);
          vec4 wp = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float wave = sin(uTime * 2.15 + wp.x * 0.24 + wp.z * 0.19) * 0.16 * uWind;
          float gust = cos(uTime * 1.18 + wp.x * 0.09 - wp.z * 0.07) * 0.08 * uWind;
          float bendW = swayH * swayH;
          transformed.x += (wave + gust) * bendW;
          transformed.z += (wave * 0.55) * bendW;

          for (int i = 0; i < 8; i++) {
            vec4 act = uInteractors[i];
            if (act.w > 0.05) {
              vec2 d = wp.xz - act.xz;
              float distSq = dot(d, d);
              float rad = act.w;
              if (distSq < rad * rad && abs(wp.y - act.y) < 2.6) {
                float dist = sqrt(max(distSq, 0.0004));
                float push = (1.0 - dist / rad);
                push = push * push * ${pushScale.toFixed(2)} * swayH;
                transformed.xz += (d / dist) * push;
                transformed.y -= push * 0.34;
              }
            }
          }
          `
        );
    };
  };

  const bushMaterial = new THREE.MeshStandardMaterial({
    map: textures.foliage,
    color: isSnowMap ? 0x6b7c70 : 0xffffff,
    roughness: 0.88,
    metalness: 0.02,
  });
  injectReactiveSway(bushMaterial, 1.25, 0.72);

  const tCount = Math.max(1, treePositions.length);
  const pineTrunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, tCount);
  const rootFlareInst = new THREE.InstancedMesh(rootFlareGeo, trunkMat, tCount);
  const damagedTrunkInst = new THREE.InstancedMesh(damagedTrunkGeo, trunkMat, tCount);
  const birchTrunkInst = new THREE.InstancedMesh(trunkGeo, birchTrunkMat, tCount);
  const lowerInst = new THREE.InstancedMesh(spruceLowerGeo, foliageMat, tCount);
  const midInst = new THREE.InstancedMesh(spruceMidGeo, foliageMat, tCount);
  const topInst = new THREE.InstancedMesh(spruceTopGeo, foliageMat, tCount);
  const broadInst = new THREE.InstancedMesh(birchCrownGeo, foliageMat, tCount);
  const broadSubInst = new THREE.InstancedMesh(birchSubCrownGeo, foliageMat, tCount);
  const snowCrownInst = isSnowMap
    ? new THREE.InstancedMesh(spruceTopGeo, snowCapMat, tCount)
    : null;

  pineTrunkInst.castShadow = !isSoftwareGl;
  pineTrunkInst.receiveShadow = true;
  birchTrunkInst.castShadow = !isSoftwareGl;
  damagedTrunkInst.castShadow = !isSoftwareGl;
  lowerInst.castShadow = !isSoftwareGl;
  midInst.castShadow = !isSoftwareGl;
  broadInst.castShadow = !isSoftwareGl;

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  for (let i = 0; i < treePositions.length; i++) {
    const t = treePositions[i];
    const gy = groundHeightAt(t.x, t.z, mapId);
    const ry = seeded(i * 13) * Math.PI * 2;
    const sy = t.scale * (0.86 + seeded(i * 17) * 0.34);

    if (t.species === 'damaged') {
      dummy.position.set(t.x, gy - 0.14, t.z);
      dummy.rotation.set((seeded(i * 5) - 0.5) * 0.16, ry, (seeded(i * 7) - 0.5) * 0.16);
      dummy.scale.set(t.scale * 0.92, t.scale * (0.65 + seeded(i * 29) * 0.55), t.scale * 0.92);
      dummy.updateMatrix();
      damagedTrunkInst.setMatrixAt(i, dummy.matrix);
      rootFlareInst.setMatrixAt(i, dummy.matrix);
      tint.setHSL(0.07, 0.15, 0.24 + seeded(i * 23) * 0.12);
      damagedTrunkInst.setColorAt(i, tint);

      dummy.scale.setScalar(0.001);
      dummy.updateMatrix();
      pineTrunkInst.setMatrixAt(i, dummy.matrix);
      birchTrunkInst.setMatrixAt(i, dummy.matrix);
      lowerInst.setMatrixAt(i, dummy.matrix);
      midInst.setMatrixAt(i, dummy.matrix);
      topInst.setMatrixAt(i, dummy.matrix);
      broadInst.setMatrixAt(i, dummy.matrix);
      broadSubInst.setMatrixAt(i, dummy.matrix);
      snowCrownInst?.setMatrixAt(i, dummy.matrix);
    } else if (t.species === 'birch') {
      dummy.position.set(t.x, gy - 0.15, t.z);
      dummy.rotation.set(0, ry, 0);
      dummy.scale.set(t.scale, sy, t.scale);
      dummy.updateMatrix();
      birchTrunkInst.setMatrixAt(i, dummy.matrix);
      rootFlareInst.setMatrixAt(i, dummy.matrix);

      dummy.scale.set(t.scale * 1.48, sy * 1.28, t.scale * 1.48);
      dummy.updateMatrix();
      broadInst.setMatrixAt(i, dummy.matrix);
      dummy.rotation.y = ry + 1.1;
      dummy.scale.set(t.scale * 1.28, sy * 1.14, t.scale * 1.28);
      dummy.updateMatrix();
      broadSubInst.setMatrixAt(i, dummy.matrix);

      dummy.scale.setScalar(0.001);
      dummy.updateMatrix();
      pineTrunkInst.setMatrixAt(i, dummy.matrix);
      damagedTrunkInst.setMatrixAt(i, dummy.matrix);
      lowerInst.setMatrixAt(i, dummy.matrix);
      midInst.setMatrixAt(i, dummy.matrix);
      topInst.setMatrixAt(i, dummy.matrix);
      snowCrownInst?.setMatrixAt(i, dummy.matrix);

      if (t.dryTone) {
        tint.setHSL(0.1 + seeded(i * 19) * 0.05, 0.44, 0.38 + seeded(i * 23) * 0.16);
      } else {
        tint.setHSL(0.24 + seeded(i * 19) * 0.06, 0.36, 0.36 + seeded(i * 23) * 0.22);
      }
    } else {
      dummy.position.set(t.x, gy - 0.15, t.z);
      dummy.rotation.set(0, ry, 0);
      dummy.scale.set(t.scale, sy, t.scale);
      dummy.updateMatrix();
      pineTrunkInst.setMatrixAt(i, dummy.matrix);
      rootFlareInst.setMatrixAt(i, dummy.matrix);
      lowerInst.setMatrixAt(i, dummy.matrix);
      midInst.setMatrixAt(i, dummy.matrix);
      if (t.species === 'spruce') {
        topInst.setMatrixAt(i, dummy.matrix);
        if (snowCrownInst) {
          dummy.position.set(t.x, gy + 0.05, t.z);
          dummy.scale.set(t.scale * 1.04, sy * 0.92, t.scale * 1.04);
          dummy.updateMatrix();
          snowCrownInst.setMatrixAt(i, dummy.matrix);
        }
      } else {
        dummy.scale.setScalar(0.001);
        dummy.updateMatrix();
        topInst.setMatrixAt(i, dummy.matrix);
        snowCrownInst?.setMatrixAt(i, dummy.matrix);
      }
      dummy.scale.setScalar(0.001);
      dummy.updateMatrix();
      birchTrunkInst.setMatrixAt(i, dummy.matrix);
      damagedTrunkInst.setMatrixAt(i, dummy.matrix);
      broadInst.setMatrixAt(i, dummy.matrix);
      broadSubInst.setMatrixAt(i, dummy.matrix);

      if (t.dryTone && !isSnowMap) {
        tint.setHSL(0.18 + seeded(i * 19) * 0.05, 0.26, 0.28 + seeded(i * 23) * 0.14);
      } else {
        tint.setHSL(0.26 + seeded(i * 19) * 0.05, isSnowMap ? 0.18 : 0.28, 0.3 + seeded(i * 23) * 0.18);
      }
    }

    lowerInst.setColorAt(i, tint);
    midInst.setColorAt(i, tint);
    topInst.setColorAt(i, tint);
    broadInst.setColorAt(i, tint);
    broadSubInst.setColorAt(i, tint);

    if (Math.abs(t.x) < 152 && Math.abs(t.z) < 152) {
      collisions.cylinders.push({ x: t.x, z: t.z, radius: 0.44 * t.scale });
      if (i % 4 === 0) collisions.covers.push({ x: t.x, z: t.z, radius: 1.6 });
    }
  }

  const instList: THREE.InstancedMesh[] = [
    pineTrunkInst,
    rootFlareInst,
    damagedTrunkInst,
    birchTrunkInst,
    lowerInst,
    midInst,
    topInst,
    broadInst,
    broadSubInst,
  ];
  if (snowCrownInst) instList.push(snowCrownInst);

  instList.forEach((inst) => {
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    worldGroup.add(inst);
  });

  // Fallen mossy logs & uprooted stumps inside forest belts across wooded maps
  if (
    mapId === 'forest_frontier' ||
    mapId === 'rural_village' ||
    mapId === 'farmlands' ||
    mapId === 'river_kpp' ||
    mapId === 'rail_station'
  ) {
    let logsPlaced = 0;
    for (let i = 0; i < 64 && logsPlaced < 24; i++) {
      const lx = (seeded(i * 97 + 1) - 0.5) * 230;
      const lz = (seeded(i * 101 + 3) - 0.5) * 230;
      const belt = getForestBeltInfoAt(lx, lz, mapId);
      if (belt.intensity < 0.2) continue;
      if (
        distanceToRoad(lx, lz, mapId) < 7.5 ||
        distanceToSideTrack(lx, lz, mapId) < 4.5 ||
        distanceToRiver(lx, lz, mapId) < 5.5 ||
        getPondProximityAt(lx, lz, mapId).normDist < 1.25 ||
        nearBuilding(lx, lz, 4)
      ) {
        continue;
      }
      const ly = groundHeightAt(lx, lz, mapId);
      const log = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.3, 4.2 + seeded(i * 19) * 1.4, 7),
        trunkMat
      );
      log.rotation.set(Math.PI / 2, 0, seeded(i * 103) * Math.PI);
      log.position.set(lx, ly + 0.19, lz);
      log.castShadow = !isSoftwareGl;
      log.receiveShadow = true;
      worldGroup.add(log);
      collisions.covers.push({ x: lx, z: lz, radius: 1.5 });
      logsPlaced++;
    }
  }

  // Scattered dry branches / twigs on forest-belt floors (no collision)
  const twigCount = quality === 'low' ? 140 : 280;
  const twigGeo = new THREE.CylinderGeometry(0.025, 0.055, 1.35, 5);
  twigGeo.rotateZ(Math.PI / 2);
  const twigInst = new THREE.InstancedMesh(twigGeo, trunkMat, twigCount);
  for (let i = 0; i < twigCount; i++) {
    const tx = (seeded(i * 149 + 17) - 0.5) * 260;
    const tz = (seeded(i * 151 + 23) - 0.5) * 260;
    const belt = getForestBeltInfoAt(tx, tz, mapId);
    if (
      belt.intensity < 0.14 ||
      distanceToRoad(tx, tz, mapId) < 6.5 ||
      distanceToSideTrack(tx, tz, mapId) < 3.5 ||
      getPondProximityAt(tx, tz, mapId).normDist < 1.15 ||
      nearBuilding(tx, tz, 3.0)
    ) {
      dummy.scale.setScalar(0.001);
    } else {
      const gy = groundHeightAt(tx, tz, mapId);
      dummy.position.set(tx, gy + 0.04, tz);
      dummy.rotation.set(0.05, seeded(i * 37) * Math.PI * 2, (seeded(i * 41) - 0.5) * 0.12);
      const s = 0.65 + seeded(i * 43) * 1.1;
      dummy.scale.set(s, s, s);
    }
    dummy.updateMatrix();
    twigInst.setMatrixAt(i, dummy.matrix);
  }
  twigInst.instanceMatrix.needsUpdate = true;
  twigInst.computeBoundingSphere();
  worldGroup.add(twigInst);

  // Pass-through reactive undergrowth bushes (ZERO colliders so players/bots walk smoothly through)
  const bushCount = isSnowMap ? 110 : quality === 'low' ? 240 : quality === 'medium' ? 380 : 520;
  const bushGeo = new THREE.DodecahedronGeometry(0.88, 1);
  bushGeo.translate(0, 0.42, 0);
  const bushInst = new THREE.InstancedMesh(bushGeo, bushMaterial, bushCount);
  for (let i = 0; i < bushCount; i++) {
    const bx = (seeded(i * 29 + 3) - 0.5) * 270;
    const bz = (seeded(i * 31 + 7) - 0.5) * 270;
    const belt = getForestBeltInfoAt(bx, bz, mapId);
    const pondProx = getPondProximityAt(bx, bz, mapId).normDist;
    const edgeChance = belt.intensity > 0.1 ? 0.92 : pondProx < 1.6 ? 0.88 : 0.25;
    if (
      seeded(i * 61 + 13) > edgeChance ||
      distanceToRoad(bx, bz, mapId) < 6.4 ||
      distanceToSideTrack(bx, bz, mapId) < 3.2 ||
      distanceToRiver(bx, bz, mapId) < 4.5 ||
      pondProx < 1.08 ||
      nearBuilding(bx, bz, 3.4) ||
      (mapId === 'alpine_base' && bz > -34 && bz < 86 && Math.abs(bx) < 46)
    ) {
      dummy.scale.setScalar(0.001);
    } else {
      const gy = groundHeightAt(bx, bz, mapId);
      dummy.position.set(bx, gy - 0.05, bz);
      dummy.rotation.set(0, seeded(i * 37) * Math.PI * 2, 0);
      dummy.scale.set(
        0.78 + seeded(i * 41) * 0.95,
        0.62 + seeded(i * 43) * 0.62,
        0.78 + seeded(i * 47) * 0.95
      );
    }
    dummy.updateMatrix();
    bushInst.setMatrixAt(i, dummy.matrix);
    if (belt.style === 'dry' && !isSnowMap) {
      tint.setHSL(0.11 + seeded(i * 53) * 0.05, 0.36, 0.31 + seeded(i * 59) * 0.16);
    } else {
      tint.setHSL(
        0.24 + seeded(i * 53) * 0.06,
        isSnowMap ? 0.14 : 0.34,
        0.29 + seeded(i * 59) * 0.18
      );
    }
    bushInst.setColorAt(i, tint);
  }
  bushInst.instanceMatrix.needsUpdate = true;
  if (bushInst.instanceColor) bushInst.instanceColor.needsUpdate = true;
  bushInst.computeBoundingSphere();
  worldGroup.add(bushInst);

  // Shoreline reeds / cattails around ponds and river banks
  if (ponds.length > 0 || hasRiverOnMap(mapId)) {
    const reedGeo = new THREE.CylinderGeometry(0.018, 0.04, 1.35, 5);
    reedGeo.translate(0, 0.65, 0);
    const reedMat = new THREE.MeshStandardMaterial({
      color: 0x5c6e3b,
      roughness: 0.85,
      metalness: 0.02,
    });
    injectReactiveSway(reedMat, 1.35, 0.58);
    const reedCount = quality === 'low' ? 120 : 240;
    const reedInst = new THREE.InstancedMesh(reedGeo, reedMat, reedCount);
    for (let i = 0; i < reedCount; i++) {
      let rx = 0;
      let rz = 0;
      let valid = false;
      if (ponds.length > 0 && (i % 3 !== 0 || !hasRiverOnMap(mapId))) {
        const pond = ponds[i % ponds.length];
        const ang = seeded(i * 71) * Math.PI * 2;
        const radScale = 0.94 + seeded(i * 73) * 0.24;
        rx = pond.x + Math.cos(ang) * pond.rx * radScale;
        rz = pond.z + Math.sin(ang) * pond.rz * radScale;
        valid = distanceToRoad(rx, rz, mapId) > 5.2;
      } else if (hasRiverOnMap(mapId)) {
        rx = (seeded(i * 79) - 0.5) * 240;
        const side = i % 2 === 0 ? 1 : -1;
        rz = riverCenterZ(rx, mapId) + side * (3.3 + seeded(i * 83) * 1.9);
        valid = distanceToRoad(rx, rz, mapId) > 5.8;
      }
      if (!valid) {
        dummy.scale.setScalar(0.001);
      } else {
        const gy = groundHeightAt(rx, rz, mapId);
        dummy.position.set(rx, gy - 0.04, rz);
        dummy.rotation.set(
          (seeded(i * 3) - 0.5) * 0.14,
          seeded(i * 5) * Math.PI * 2,
          (seeded(i * 7) - 0.5) * 0.14
        );
        const s = 0.72 + seeded(i * 11) * 0.72;
        dummy.scale.set(s, s, s);
      }
      dummy.updateMatrix();
      reedInst.setMatrixAt(i, dummy.matrix);
      tint.setHSL(0.18 + seeded(i * 29) * 0.07, 0.34, 0.32 + seeded(i * 31) * 0.14);
      reedInst.setColorAt(i, tint);
    }
    reedInst.instanceMatrix.needsUpdate = true;
    if (reedInst.instanceColor) reedInst.instanceColor.needsUpdate = true;
    reedInst.computeBoundingSphere();
    worldGroup.add(reedInst);
  }

  // Localized drifting ground mist in dense forest belts & pond basins
  if (!isSnowMap && (ponds.length > 0 || mapId === 'forest_frontier' || mapId === 'rural_village' || mapId === 'farmlands' || mapId === 'river_kpp')) {
    const mistCount = quality === 'low' ? 14 : 26;
    const mistGeo = new THREE.PlaneGeometry(14, 14);
    mistGeo.rotateX(-Math.PI / 2);
    const mistMat = new THREE.MeshBasicMaterial({
      map: textures.mistPuff,
      color: 0xcfdad8,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    mistMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = windUniforms.uTime;
      shader.uniforms.uWind = windUniforms.uWind;
      shader.vertexShader =
        `uniform float uTime;\nuniform float uWind;\n` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
          #include <begin_vertex>
          vec4 mp = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          transformed.x += sin(uTime * 0.22 + mp.z * 0.08) * 1.4 * uWind;
          transformed.z += cos(uTime * 0.18 + mp.x * 0.08) * 1.1;
          `
        );
    };
    const mistInst = new THREE.InstancedMesh(mistGeo, mistMat, mistCount);
    let mistIdx = 0;
    for (let i = 0; i < ponds.length && mistIdx < mistCount; i++) {
      const p = ponds[i];
      dummy.position.set(p.x, p.waterY + 0.38, p.z);
      dummy.rotation.set(0, seeded(i * 41) * Math.PI, 0);
      dummy.scale.set(p.rx * 0.16, 1, p.rz * 0.16);
      dummy.updateMatrix();
      mistInst.setMatrixAt(mistIdx++, dummy.matrix);
    }
    for (let a = 0; a < 120 && mistIdx < mistCount; a++) {
      const mx = (seeded(a * 173 + 7) - 0.5) * 230;
      const mz = (seeded(a * 179 + 11) - 0.5) * 230;
      const belt = getForestBeltInfoAt(mx, mz, mapId);
      if (belt.intensity < 0.42 || distanceToRoad(mx, mz, mapId) < 8) continue;
      const my = groundHeightAt(mx, mz, mapId) + 0.52;
      dummy.position.set(mx, my, mz);
      dummy.rotation.set(0, seeded(a * 19) * Math.PI, 0);
      const ms = 0.85 + seeded(a * 23) * 0.85;
      dummy.scale.set(ms, 1, ms);
      dummy.updateMatrix();
      mistInst.setMatrixAt(mistIdx++, dummy.matrix);
    }
    while (mistIdx < mistCount) {
      dummy.scale.setScalar(0.001);
      dummy.updateMatrix();
      mistInst.setMatrixAt(mistIdx++, dummy.matrix);
    }
    mistInst.instanceMatrix.needsUpdate = true;
    mistInst.computeBoundingSphere();
    worldGroup.add(mistInst);
  }

  const smallRockCount = quality === 'low' ? 120 : 240;
  const smallRockGeo = new THREE.DodecahedronGeometry(0.45, 0);
  const smallRockInst = new THREE.InstancedMesh(smallRockGeo, rockMat, smallRockCount);
  for (let i = 0; i < smallRockCount; i++) {
    const rx = (seeded(i * 107 + 11) - 0.5) * 250;
    const rz = (seeded(i * 109 + 13) - 0.5) * 250;
    if (
      distanceToRoad(rx, rz, mapId) < 5.2 ||
      distanceToSideTrack(rx, rz, mapId) < 2.8 ||
      nearBuilding(rx, rz, 3.5)
    ) {
      dummy.scale.setScalar(0.001);
    } else {
      const gy = groundHeightAt(rx, rz, mapId);
      dummy.position.set(rx, gy + 0.08, rz);
      dummy.rotation.set(seeded(i * 3), seeded(i * 5), seeded(i * 7));
      dummy.scale.set(0.7 + seeded(i * 11) * 1.4, 0.45 + seeded(i * 13) * 0.8, 0.7 + seeded(i * 17) * 1.4);
    }
    dummy.updateMatrix();
    smallRockInst.setMatrixAt(i, dummy.matrix);
  }
  smallRockInst.instanceMatrix.needsUpdate = true;
  smallRockInst.computeBoundingSphere();
  worldGroup.add(smallRockInst);

  // --- 3. WIND + ACTOR-REACTIVE CURVED 3D GRASS ---
  const grassCount = isSnowMap
    ? 140
    : quality === 'low' ? 2800 : quality === 'medium' ? 5600 : 9000;
  const tuftGeo = buildCurvedGrassTuftGeometry();

  const grassMaterial = new THREE.MeshStandardMaterial({
    map: textures.grassBlade,
    color: isSnowMap ? 0x626c5a : 0x738646,
    roughness: 0.84,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  grassMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = windUniforms.uTime;
    shader.uniforms.uWind = windUniforms.uWind;
    shader.uniforms.uInteractors = windUniforms.uInteractors;
    shader.vertexShader =
      `uniform float uTime;\nuniform float uWind;\nuniform vec4 uInteractors[8];\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        float swayHeight = clamp(position.y / 0.84, 0.0, 1.0);
        vec4 wp = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float playerDist = length(wp.xz - uInteractors[0].xz);
        float distFade = 1.0 - smoothstep(92.0, 136.0, playerDist);
        transformed *= distFade;
        float wave = sin(uTime * 2.25 + wp.x * 0.25 + wp.z * 0.18) * 0.18 * uWind;
        float gust = cos(uTime * 1.2 + wp.x * 0.09) * 0.09 * uWind;
        transformed.x += (wave + gust) * swayHeight * swayHeight;
        transformed.z += (wave * 0.55) * swayHeight * swayHeight;

        for (int i = 0; i < 8; i++) {
          vec4 act = uInteractors[i];
          if (act.w > 0.05) {
            vec2 d = wp.xz - act.xz;
            float distSq = dot(d, d);
            float rad = act.w;
            if (distSq < rad * rad && abs(wp.y - act.y) < 2.6) {
              float dist = sqrt(max(distSq, 0.0004));
              float push = (1.0 - dist / rad);
              push = push * push * 0.65 * swayHeight;
              transformed.xz += (d / dist) * push;
              transformed.y -= push * 0.42;
            }
          }
        }
        `
      );
  };

  const grassInst = new THREE.InstancedMesh(tuftGeo, grassMaterial, grassCount);
  grassInst.receiveShadow = true;
  for (let i = 0; i < grassCount; i++) {
    const gx = (seeded(i * 61 + 5) - 0.5) * 270;
    const gz = (seeded(i * 67 + 9) - 0.5) * 270;
    const belt = getForestBeltInfoAt(gx, gz, mapId);
    const pondProx = getPondProximityAt(gx, gz, mapId).normDist;
    const isTransitionEdge = belt.intensity > 0.06 && belt.intensity < 0.72;
    const densityPass =
      isTransitionEdge || pondProx < 1.75 || seeded(i * 89 + 1) < (mapId === 'farmlands' ? 0.58 : 0.74);

    if (
      isSnowMap ||
      !densityPass ||
      distanceToRoad(gx, gz, mapId) < 4.7 ||
      distanceToSideTrack(gx, gz, mapId) < 2.2 ||
      distanceToRiver(gx, gz, mapId) < 4.3 ||
      pondProx < 0.98 ||
      nearBuilding(gx, gz, 2.5) ||
      (mapId === 'ruined_city' && Math.abs(gx) < 44 && gz > -76 && gz < 84)
    ) {
      dummy.scale.setScalar(0.001);
    } else {
      const gy = groundHeightAt(gx, gz, mapId);
      dummy.position.set(gx, gy - 0.03, gz);
      dummy.rotation.set(0, seeded(i * 71) * Math.PI * 2, 0);
      const tallBonus = isTransitionEdge || pondProx < 1.5 ? 0.34 : 0;
      const s = 0.74 + tallBonus + seeded(i * 73) * 0.85;
      dummy.scale.set(s * 0.95, s, s * 0.95);
    }
    dummy.updateMatrix();
    grassInst.setMatrixAt(i, dummy.matrix);
    if (belt.style === 'dry' || (mapId === 'farmlands' && seeded(i * 97) > 0.45)) {
      tint.setHSL(0.13 + seeded(i * 79) * 0.07, 0.42, 0.38 + seeded(i * 83) * 0.2);
    } else {
      tint.setHSL(0.22 + seeded(i * 79) * 0.06, 0.38, 0.33 + seeded(i * 83) * 0.22);
    }
    grassInst.setColorAt(i, tint);
  }
  grassInst.instanceMatrix.needsUpdate = true;
  if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
  grassInst.computeBoundingSphere();
  worldGroup.add(grassInst);

  // --- 4. UTILITY POLES & HDR STREETLAMPS ---
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x3b2f24, roughness: 0.9 });
  const cablePts: THREE.Vector3[] = [];
  const warmLampMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.6, 2.0, 1.15),
    toneMapped: false,
  });

  for (let z = -125; z <= 125; z += 32) {
    const px = roadCenterX(z, mapId) + (mapId === 'ruined_city' ? 7.2 : 5.6);
    const py = groundHeightAt(px, z, mapId);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 7.2, 6), poleMat);
    pole.position.set(px, py + 3.6, z);
    pole.castShadow = true;
    const cross = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.12, 0.12), poleMat);
    cross.position.set(px, py + 6.7, z);
    worldGroup.add(pole, cross);
    cablePts.push(new THREE.Vector3(px, py + 6.7, z));

    if (
      mapId === 'ruined_city' ||
      mapId === 'alpine_base' ||
      mapId === 'industrial_zone' ||
      mapId === 'coastal_port' ||
      mapId === 'abandoned_airfield' ||
      mapId === 'rail_station'
    ) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.14, 0.26), warmLampMat);
      lamp.position.set(px - 0.7, py + 6.55, z);
      worldGroup.add(lamp);
    }
  }
  if (cablePts.length > 1) {
    const wireGeo = new THREE.BufferGeometry().setFromPoints(cablePts);
    worldGroup.add(new THREE.Line(wireGeo, new THREE.LineBasicMaterial({ color: 0x1e2022 })));
  }

  // --- 5. DESTRUCTIBLE PROPS (BARRELS, CRATES, WOOD BARRICADES, WINDOW GLASS) ---
  const crateMat = new THREE.MeshStandardMaterial({
    map: textures.wood,
    normalMap: textures.woodNormal,
    roughness: 0.78,
    metalness: 0.08,
  });

  const addDestructibleBarrel = (x: number, z: number, baseOffsetY = 0) => {
    const gy = groundHeightAt(x, z, mapId) + baseOffsetY;
    const g = new THREE.Group();
    g.position.set(x, gy, z);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.96, 12), barrelMat);
    body.position.y = 0.48;
    body.castShadow = true;
    body.receiveShadow = true;
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.355, 0.355, 0.14, 12),
      new THREE.MeshStandardMaterial({ color: 0xd9a441, roughness: 0.5 })
    );
    band.position.y = 0.48;
    g.add(body, band);
    worldGroup.add(g);
    collisions.occluders.push(body);
    collisions.cylinders.push({ x, z, radius: 0.42 });
    collisions.destructibles.push({
      id: `barrel-${collisions.destructibles.length}`,
      kind: 'barrel',
      mesh: g,
      pos: new THREE.Vector3(x, gy + 0.48, z),
      hp: 45,
      maxHp: 45,
      radius: 0.55,
      destroyed: false,
    });
  };

  const addDestructibleCrate = (x: number, z: number, scale = 1) => {
    const gy = groundHeightAt(x, z, mapId);
    const g = new THREE.Group();
    g.position.set(x, gy, z);
    const w = 1.15 * scale;
    const h = 0.92 * scale;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), crateMat);
    mesh.position.y = h * 0.5;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
    worldGroup.add(g);
    const boxIdx = collisions.boxes.length;
    collisions.boxes.push({
      minX: x - w * 0.5,
      maxX: x + w * 0.5,
      minZ: z - w * 0.5,
      maxZ: z + w * 0.5,
      maxY: gy + h,
    });
    collisions.occluders.push(mesh);
    collisions.destructibles.push({
      id: `crate-${collisions.destructibles.length}`,
      kind: 'crate',
      mesh: g,
      pos: new THREE.Vector3(x, gy + h * 0.5, z),
      hp: 50,
      maxHp: 50,
      radius: 0.72 * scale,
      destroyed: false,
      colliderIndex: boxIdx,
    });
  };

  const addDestructibleBarricade = (x: number, z: number, rotY = 0) => {
    const gy = groundHeightAt(x, z, mapId);
    const g = new THREE.Group();
    g.position.set(x, gy, z);
    g.rotation.y = rotY;
    for (let p = 0; p < 3; p++) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.24, 0.14), crateMat);
      plank.position.y = 0.28 + p * 0.34;
      plank.castShadow = true;
      g.add(plank);
    }
    for (const sx of [-1.05, 1.05]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.2, 0.22), crateMat);
      post.position.set(sx, 0.6, 0);
      post.castShadow = true;
      g.add(post);
    }
    worldGroup.add(g);

    const hw = Math.abs(Math.cos(rotY)) * 1.3 + Math.abs(Math.sin(rotY)) * 0.2;
    const hd = Math.abs(Math.sin(rotY)) * 1.3 + Math.abs(Math.cos(rotY)) * 0.2;
    const boxIdx = collisions.boxes.length;
    collisions.boxes.push({
      minX: x - hw,
      maxX: x + hw,
      minZ: z - hd,
      maxZ: z + hd,
      maxY: gy + 1.2,
    });
    collisions.covers.push({ x, z, radius: 1.6 });
    collisions.destructibles.push({
      id: `barricade-${collisions.destructibles.length}`,
      kind: 'barricade',
      mesh: g,
      pos: new THREE.Vector3(x, gy + 0.6, z),
      hp: 65,
      maxHp: 65,
      radius: 1.2,
      destroyed: false,
      colliderIndex: boxIdx,
    });
  };

  const addBreakableWindow = (
    parentGroup: THREE.Group,
    wx: number,
    wy: number,
    wz: number,
    worldBaseX: number,
    worldBaseY: number,
    worldBaseZ: number,
    width: number,
    height: number,
    alongX: boolean
  ) => {
    const frameThick = 0.08;
    const frameGeo = alongX
      ? new THREE.BoxGeometry(width + 0.12, height + 0.12, 0.18)
      : new THREE.BoxGeometry(0.18, height + 0.12, width + 0.12);
    // Mullion bars (top/bot/left/right) around clear center
    const fTop = new THREE.Mesh(
      alongX ? new THREE.BoxGeometry(width + 0.12, frameThick, 0.18) : new THREE.BoxGeometry(0.18, frameThick, width + 0.12),
      woodMat
    );
    fTop.position.set(wx, wy + height * 0.5, wz);
    const fBot = new THREE.Mesh(
      alongX ? new THREE.BoxGeometry(width + 0.12, frameThick, 0.22) : new THREE.BoxGeometry(0.22, frameThick, width + 0.12),
      woodMat
    );
    fBot.position.set(wx, wy - height * 0.5, wz);
    const fCross = new THREE.Mesh(
      alongX ? new THREE.BoxGeometry(0.05, height, 0.08) : new THREE.BoxGeometry(0.08, height, 0.05),
      woodMat
    );
    fCross.position.set(wx, wy, wz);
    parentGroup.add(fTop, fBot, fCross);
    void frameGeo;

    const glassMesh = new THREE.Mesh(
      alongX ? new THREE.BoxGeometry(width, height, 0.035) : new THREE.BoxGeometry(0.035, height, width),
      windowGlassMat
    );
    glassMesh.position.set(wx, wy, wz);
    parentGroup.add(glassMesh);

    collisions.destructibles.push({
      id: `glass-${collisions.destructibles.length}`,
      kind: 'glass',
      mesh: glassMesh,
      pos: new THREE.Vector3(worldBaseX + wx, worldBaseY + wy, worldBaseZ + wz),
      hp: 12,
      maxHp: 12,
      radius: Math.max(width, height) * 0.5,
      destroyed: false,
    });
  };

  // --- 6. SANDBAGS, HEDGEHOGS & BIOME PROPS ---
  const sandbagMat = new THREE.MeshStandardMaterial({
    map: textures.sandbag,
    roughness: 0.9,
    metalness: 0.02,
  });

  const addSandbagEmplacement = (x: number, z: number, rotY: number, width = 4.2) => {
    const g = new THREE.Group();
    const gy = groundHeightAt(x, z, mapId);
    g.position.set(x, gy, z);
    g.rotation.y = rotY;
    for (let row = 0; row < 3; row++) {
      const bag = new THREE.Mesh(new THREE.BoxGeometry(width, 0.34, 0.78), sandbagMat);
      bag.position.set(0, 0.17 + row * 0.32, 0);
      bag.castShadow = true;
      bag.receiveShadow = true;
      g.add(bag);
      collisions.occluders.push(bag);
    }
    worldGroup.add(g);
    const hw = Math.abs(Math.cos(rotY)) * (width * 0.5) + Math.abs(Math.sin(rotY)) * 0.45;
    const hd = Math.abs(Math.sin(rotY)) * (width * 0.5) + Math.abs(Math.cos(rotY)) * 0.45;
    collisions.boxes.push({
      minX: x - hw,
      maxX: x + hw,
      minZ: z - hd,
      maxZ: z + hd,
      maxY: gy + 1.05,
    });
    collisions.covers.push({ x, z, radius: 2.0 });
  };

  const addCzechHedgehog = (x: number, z: number) => {
    const g = new THREE.Group();
    const gy = groundHeightAt(x, z, mapId);
    g.position.set(x, gy + 0.55, z);
    for (let i = 0; i < 3; i++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.55, 0.14), steelMat);
      bar.rotation.set(i === 0 ? 0.7 : -0.7, i * 1.05, 0.65);
      bar.castShadow = true;
      g.add(bar);
    }
    worldGroup.add(g);
    collisions.cylinders.push({ x, z, radius: 0.85 });
  };

  // Abandoned ruined farm sheds / field outbuildings on rural/forest maps
  const addRuinedShed = (sx: number, sz: number, rotY = 0) => {
    const gy = groundHeightAt(sx, sz, mapId);
    const g = new THREE.Group();
    g.position.set(sx, gy, sz);
    g.rotation.y = rotY;
    const w = 4.6;
    const d = 3.8;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 0.22, d + 0.3), concreteMat);
    slab.position.y = 0.11;
    slab.receiveShadow = true;
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(w, 2.45, 0.26), brickMat);
    backWall.position.set(0, 1.32, -d * 0.5);
    backWall.castShadow = true;
    backWall.receiveShadow = true;
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.26, 2.1, d), woodMat);
    leftWall.position.set(-w * 0.5, 1.15, 0);
    leftWall.castShadow = true;
    const rightBroken = new THREE.Mesh(new THREE.BoxGeometry(0.26, 1.35, d * 0.65), brickMat);
    rightBroken.position.set(w * 0.5, 0.78, -d * 0.16);
    rightBroken.castShadow = true;
    const roofBeam = new THREE.Mesh(new THREE.BoxGeometry(w + 0.35, 0.16, d * 0.62), roofMat);
    roofBeam.position.set(-0.2, 2.52, -d * 0.18);
    roofBeam.rotation.z = -0.14;
    roofBeam.castShadow = true;
    g.add(slab, backWall, leftWall, rightBroken, roofBeam);
    worldGroup.add(g);
    collisions.occluders.push(backWall, leftWall, rightBroken);
    const hw = Math.abs(Math.cos(rotY)) * (w * 0.5) + Math.abs(Math.sin(rotY)) * (d * 0.5);
    const hd = Math.abs(Math.sin(rotY)) * (w * 0.5) + Math.abs(Math.cos(rotY)) * (d * 0.5);
    collisions.boxes.push({ minX: sx - hw, maxX: sx + hw, minZ: sz - hd, maxZ: sz + hd, maxY: gy + 2.5 });
    collisions.covers.push({ x: sx, z: sz + d * 0.5 + 1.2, radius: 1.8 });
  };

  if (mapId === 'forest_frontier') {
    addRuinedShed(24, -46, 0.25);
    addRuinedShed(-28, 34, -0.4);
  } else if (mapId === 'farmlands') {
    addRuinedShed(-28, 62, 0.18);
    addRuinedShed(30, -56, -0.32);
  } else if (mapId === 'rural_village') {
    addRuinedShed(-36, -64, 0.3);
    addRuinedShed(38, 44, -0.22);
  }

  if (mapId === 'forest_frontier') {
    [-18, -8, 2, 12].forEach((tx, idx) => {
      const tz = -74 + idx * 1.4;
      const beam = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.45, 0.25), woodMat);
      beam.position.set(tx, groundHeightAt(tx, tz, mapId) + 0.35, tz);
      beam.castShadow = true;
      worldGroup.add(beam);
      addSandbagEmplacement(tx, tz + 2.4, 0.12 * idx, 3.6);
    });
    addDestructibleCrate(-10, -104);
    addDestructibleCrate(4, -38);
    addDestructibleCrate(18, 12);
    addDestructibleBarrel(18, 24);
    addDestructibleBarricade(4, -22, 0.2);
    addDestructibleBarricade(18, 8, -0.35);
  } else if (mapId === 'river_kpp') {
    [
      [-8, -56],
      [6, -42],
      [-10, -24],
      [14, -20],
    ].forEach(([rx, rz], idx) => {
      const gy = groundHeightAt(rx, rz, mapId);
      const block = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.25, 0.85), concreteMat);
      block.position.set(rx, gy + 0.6, rz);
      block.rotation.y = idx * 0.35;
      block.castShadow = true;
      worldGroup.add(block);
      collisions.occluders.push(block);
      collisions.boxes.push({ minX: rx - 1.5, maxX: rx + 1.5, minZ: rz - 0.6, maxZ: rz + 0.6, maxY: gy + 1.3 });
      collisions.covers.push({ x: rx, z: rz, radius: 2.0 });
    });
    addSandbagEmplacement(14, 34, 0.15, 4.6);
    addSandbagEmplacement(22, 46, -0.2, 4.2);
    addSandbagEmplacement(-6, 48, 0.1, 4.4);
    addCzechHedgehog(10, 26);
    addCzechHedgehog(19, 27);
    addDestructibleBarrel(18, 38);
    addDestructibleBarrel(26, 48);
    addDestructibleCrate(12, 36);
    addDestructibleBarricade(20, 28, 0.15);
  } else if (mapId === 'rural_village') {
    addSandbagEmplacement(14, -26, 0.2, 4.0);
    addSandbagEmplacement(-6, 26, -0.15, 4.0);
    addDestructibleBarricade(2, -4, 0.1);
    addDestructibleBarricade(8, 32, -0.2);
    addDestructibleCrate(14, -14);
    addDestructibleCrate(-10, 28);
    addDestructibleBarrel(18, -22);
    addDestructibleBarrel(-18, 34);
  } else if (mapId === 'ruined_city') {
    addSandbagEmplacement(-8, -26, 0.35, 4.6);
    addSandbagEmplacement(10, -14, -0.25, 4.4);
    addSandbagEmplacement(-6, 38, 0.15, 4.8);
    addCzechHedgehog(-6, -54);
    addCzechHedgehog(7, -54);
    addDestructibleBarricade(-4, -36, 0.12);
    addDestructibleBarricade(6, 12, -0.2);
    addDestructibleBarrel(-12, -42);
    addDestructibleBarrel(14, 18);
    addDestructibleBarrel(-14, 48);
    addDestructibleCrate(-6, -20);
    addDestructibleCrate(10, 38);
  } else if (mapId === 'industrial_zone') {
    // Smokestacks, overhead steel pipe bridge, crates & explosive barrels
    for (const [sx, sz] of [[38, -26], [-38, 34]]) {
      const gy = groundHeightAt(sx, sz, mapId);
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.75, 18, 12), brickMat);
      stack.position.set(sx, gy + 9, sz);
      stack.castShadow = true;
      worldGroup.add(stack);
      collisions.cylinders.push({ x: sx, z: sz, radius: 1.8 });
    }
    const pipeGantry = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 36, 10), steelMat);
    pipeGantry.rotation.z = Math.PI / 2;
    pipeGantry.position.set(0, 7.2, 4);
    worldGroup.add(pipeGantry);
    addSandbagEmplacement(8, -16, 0.25, 4.5);
    addSandbagEmplacement(-6, 34, -0.2, 4.6);
    addDestructibleBarrel(14, -18);
    addDestructibleBarrel(-12, 22);
    addDestructibleBarrel(4, 52);
    addDestructibleCrate(10, 4);
    addDestructibleCrate(-10, 46);
    addDestructibleBarricade(-4, -8, 0.18);
  } else if (mapId === 'mountain_ridge') {
    // Jagged craggy boulders along cliff flanks
    for (let i = 0; i < 24; i++) {
      const rx = (i % 2 === 0 ? -1 : 1) * (24 + seeded(i * 19) * 32);
      const rz = -95 + i * 8.2;
      const ry = groundHeightAt(rx, rz, mapId);
      const crag = new THREE.Mesh(new THREE.DodecahedronGeometry(2.2 + seeded(i * 7) * 2.2, 0), rockMat);
      crag.position.set(rx, ry + 1.2, rz);
      crag.scale.set(1.2, 1.5, 1.1);
      crag.castShadow = true;
      worldGroup.add(crag);
      collisions.cylinders.push({ x: rx, z: rz, radius: 2.3 });
      collisions.covers.push({ x: rx, z: rz, radius: 2.8 });
    }
    addSandbagEmplacement(-10, -24, 0.3, 4.6);
    addSandbagEmplacement(8, 28, -0.25, 4.6);
    addSandbagEmplacement(0, 68, 0, 5.0);
    addDestructibleCrate(-8, -8);
    addDestructibleBarrel(12, 32);
    addDestructibleBarricade(2, 16, 0.15);
  } else if (mapId === 'farmlands') {
    // Grain silos + golden hay bales + wooden fences
    const hayMat = new THREE.MeshStandardMaterial({ color: 0xb69648, roughness: 0.92 });
    for (const [sx, sz] of [[32, 30], [36, 30]]) {
      const gy = groundHeightAt(sx, sz, mapId);
      const silo = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 8.5, 14), metalSheetMat);
      silo.position.set(sx, gy + 4.25, sz);
      silo.castShadow = true;
      const dome = new THREE.Mesh(new THREE.SphereGeometry(2.1, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), steelMat);
      dome.position.set(sx, gy + 8.5, sz);
      worldGroup.add(silo, dome);
      collisions.cylinders.push({ x: sx, z: sz, radius: 2.2 });
    }
    [
      [-10, -40],
      [8, -12],
      [-14, 12],
      [12, 20],
      [-6, 62],
    ].forEach(([hx, hz], idx) => {
      const hy = groundHeightAt(hx, hz, mapId);
      const bale = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 1.5, 12), hayMat);
      bale.rotation.z = Math.PI / 2;
      bale.rotation.y = idx * 0.5;
      bale.position.set(hx, hy + 0.92, hz);
      bale.castShadow = true;
      worldGroup.add(bale);
      collisions.cylinders.push({ x: hx, z: hz, radius: 1.1 });
      collisions.covers.push({ x: hx, z: hz, radius: 1.8 });
    });
    addDestructibleBarricade(-4, -26, 0.2);
    addDestructibleBarricade(10, 32, -0.2);
    addDestructibleCrate(-12, -16);
    addDestructibleBarrel(16, 36);
  } else if (mapId === 'coastal_port') {
    // Colorful cargo shipping containers & tall yellow port crane
    const contColors = [0x8b3328, 0x2a516c, 0x3b5239, 0x6b5632];
    const contSpecs: [number, number, number, number][] = [
      [-14, -12, 0, 0],
      [-14, -4, 0, 1],
      [12, -6, 0.15, 2],
      [12, 6, 0, 3],
      [-12, 14, Math.PI / 2, 1],
      [14, 24, 0, 0],
      [4, 34, Math.PI / 2, 2],
    ];
    contSpecs.forEach(([cx, cz, ry, ci]) => {
      const gy = groundHeightAt(cx, cz, mapId);
      const cMat = new THREE.MeshStandardMaterial({
        color: contColors[ci],
        map: textures.rustedMetal,
        roughness: 0.62,
        metalness: 0.45,
      });
      const cont = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.7, 6.2), cMat);
      cont.position.set(cx, gy + 1.35, cz);
      cont.rotation.y = ry;
      cont.castShadow = true;
      cont.receiveShadow = true;
      worldGroup.add(cont);
      collisions.occluders.push(cont);
      const hw = Math.abs(Math.cos(ry)) * 1.35 + Math.abs(Math.sin(ry)) * 3.15;
      const hd = Math.abs(Math.sin(ry)) * 1.35 + Math.abs(Math.cos(ry)) * 3.15;
      collisions.boxes.push({ minX: cx - hw, maxX: cx + hw, minZ: cz - hd, maxZ: cz + hd, maxY: gy + 2.7 });
      collisions.covers.push({ x: cx - hw - 1.0, z: cz, radius: 1.8 }, { x: cx + hw + 1.0, z: cz, radius: 1.8 });
    });
    // Yellow Port Gantry Crane
    const craneMat = new THREE.MeshStandardMaterial({ color: 0xc2922c, roughness: 0.48, metalness: 0.55 });
    const craneY = groundHeightAt(-18, 72, mapId);
    const craneTower = new THREE.Mesh(new THREE.BoxGeometry(1.8, 12, 1.8), craneMat);
    craneTower.position.set(-18, craneY + 6, 72);
    const craneBoom = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.0, 22), craneMat);
    craneBoom.position.set(-18, craneY + 12, 78);
    worldGroup.add(craneTower, craneBoom);
    collisions.boxes.push({ minX: -19, maxX: -17, minZ: 71, maxZ: 73, maxY: craneY + 8 });

    addSandbagEmplacement(4, -22, 0.2, 4.4);
    addDestructibleBarrel(8, 16);
    addDestructibleCrate(-6, 36);
    addDestructibleBarricade(0, 56, 0);
  } else if (mapId === 'abandoned_airfield') {
    // Fuel depot cylindrical tanks & radar dish
    for (let t = 0; t < 3; t++) {
      const tx = 28;
      const tz = 48 + t * 7;
      const gy = groundHeightAt(tx, tz, mapId);
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.8, 5.2, 14), metalSheetMat);
      tank.rotation.z = Math.PI / 2;
      tank.position.set(tx, gy + 1.9, tz);
      tank.castShadow = true;
      worldGroup.add(tank);
      collisions.boxes.push({ minX: tx - 2.6, maxX: tx + 2.6, minZ: tz - 1.8, maxZ: tz + 1.8, maxY: gy + 3.6 });
    }
    addSandbagEmplacement(-12, -8, 0.3, 4.8);
    addSandbagEmplacement(12, 12, -0.3, 4.8);
    addDestructibleBarrel(20, 48);
    addDestructibleCrate(-18, 18);
    addDestructibleBarricade(0, -18, 0);
  } else if (mapId === 'rail_station') {
    // Freight boxcars & locomotive along x = 6 and x = 13
    const trainMat = new THREE.MeshStandardMaterial({
      color: 0x3f4e3c,
      map: textures.rustedMetal,
      roughness: 0.65,
      metalness: 0.45,
    });
    const loco = new THREE.Mesh(new THREE.BoxGeometry(3.1, 3.6, 11.5), steelMat);
    loco.position.set(6, 3.0, 26);
    loco.castShadow = true;
    worldGroup.add(loco);
    collisions.occluders.push(loco);
    collisions.boxes.push({ minX: 4.4, maxX: 7.6, minZ: 20, maxZ: 32, maxY: 4.8 });

    [-22, -6, 10].forEach((bz) => {
      const car = new THREE.Mesh(new THREE.BoxGeometry(3.0, 3.1, 11.0), trainMat);
      car.position.set(6, 2.75, bz);
      car.castShadow = true;
      worldGroup.add(car);
      collisions.occluders.push(car);
      collisions.boxes.push({ minX: 4.5, maxX: 7.5, minZ: bz - 5.5, maxZ: bz + 5.5, maxY: 4.3 });
      collisions.covers.push({ x: 3.0, z: bz, radius: 1.8 }, { x: 9.0, z: bz, radius: 1.8 });
    });

    addSandbagEmplacement(-16, -24, 0.2, 4.4);
    addSandbagEmplacement(-8, 30, -0.2, 4.4);
    addDestructibleBarrel(18, 12);
    addDestructibleCrate(-18, 14);
    addDestructibleBarricade(-12, 6, 0.15);
  } else {
    // alpine_base
    addSandbagEmplacement(-12, -16, 0.28, 4.8);
    addSandbagEmplacement(14, -16, -0.28, 4.8);
    addSandbagEmplacement(0, 14, 0, 5.2);
    addSandbagEmplacement(0, 44, 0, 5.0);
    addCzechHedgehog(-8, -36);
    addCzechHedgehog(8, -36);
    addDestructibleBarrel(-22, 20);
    addDestructibleBarrel(24, 24);
    addDestructibleBarrel(28, -20);
    addDestructibleCrate(-20, 28);
    addDestructibleCrate(20, 32);
    addDestructibleBarricade(0, -18, 0);
  }

  // --- 7. INTERACTIVE DOORS + COMPOSITE MULTI-PART ARCHITECTURE ---
  const doorMat = new THREE.MeshStandardMaterial({
    color: 0x4b3828,
    map: textures.wood,
    normalMap: textures.woodNormal,
    roughness: 0.72,
  });

  const addDoor = (hingeX: number, hingeY: number, hingeZ: number, width: number, height: number, steel = false) => {
    const pivot = new THREE.Group();
    pivot.position.set(hingeX, hingeY, hingeZ);
    const dMesh = new THREE.Mesh(
      new THREE.BoxGeometry(width, height, 0.12),
      steel ? steelMat : doorMat
    );
    dMesh.position.set(width * 0.5, height * 0.5, 0);
    dMesh.castShadow = true;
    dMesh.receiveShadow = true;
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.18), metalSheetMat);
    handle.position.set(width * 0.85, height * 0.48, 0);
    pivot.add(dMesh, handle);
    worldGroup.add(pivot);
    collisions.occluders.push(dMesh);

    const colliderIndex = collisions.boxes.length;
    collisions.boxes.push({
      minX: hingeX,
      maxX: hingeX + width,
      minZ: hingeZ - 0.18,
      maxZ: hingeZ + 0.18,
      minY: hingeY,
      maxY: hingeY + height,
    });

    collisions.doors.push({
      id: `door-${collisions.doors.length}`,
      pivot,
      doorMesh: dMesh,
      hingePos: new THREE.Vector3(hingeX + width * 0.5, hingeY + 1.0, hingeZ),
      closedYaw: 0,
      openYaw: Math.PI * 0.52,
      currentYaw: 0,
      isOpen: false,
      colliderIndex,
    });
  };

  /**
   * Punches real rectangular window bays into an X/Z wall instead of fake pasted black decals.
   */
  const addWallWithWindowBay = (
    g: THREE.Group,
    cx: number,
    gy: number,
    cz: number,
    sideX: number,
    wallLen: number,
    wallH: number,
    wallThick: number,
    wallMat: THREE.Material,
    winW = 1.5,
    winH = 1.15
  ) => {
    const winBottom = 1.25;
    const winTop = winBottom + winH;
    const pillarLen = Math.max(0.6, (wallLen - winW) * 0.5);

    const bot = new THREE.Mesh(new THREE.BoxGeometry(wallThick, winBottom, wallLen), wallMat);
    bot.position.set(sideX, 0.3 + winBottom * 0.5, 0);
    bot.castShadow = true;
    bot.receiveShadow = true;
    const topH = Math.max(0.4, wallH - winTop);
    const top = new THREE.Mesh(new THREE.BoxGeometry(wallThick, topH, wallLen), wallMat);
    top.position.set(sideX, 0.3 + winTop + topH * 0.5, 0);
    top.castShadow = true;
    const p1 = new THREE.Mesh(new THREE.BoxGeometry(wallThick, winH, pillarLen), wallMat);
    p1.position.set(sideX, 0.3 + winBottom + winH * 0.5, -wallLen * 0.5 + pillarLen * 0.5);
    p1.castShadow = true;
    const p2 = new THREE.Mesh(new THREE.BoxGeometry(wallThick, winH, pillarLen), wallMat);
    p2.position.set(sideX, 0.3 + winBottom + winH * 0.5, wallLen * 0.5 - pillarLen * 0.5);
    p2.castShadow = true;

    g.add(bot, top, p1, p2);
    collisions.occluders.push(bot, top, p1, p2);

    addBreakableWindow(
      g,
      sideX,
      0.3 + winBottom + winH * 0.5,
      0,
      cx,
      gy,
      cz,
      winW - 0.08,
      winH - 0.08,
      false
    );
  };

  const addWallWithWindowBayAt = (
    g: THREE.Group,
    cx: number,
    gy: number,
    cz: number,
    baseY: number,
    sideX: number,
    wallLen: number,
    wallH: number,
    wallThick: number,
    wallMat: THREE.Material,
    winW = 1.5,
    winH = 1.15
  ) => {
    const winBottom = 1.25;
    const winTop = winBottom + winH;
    const pillarLen = Math.max(0.6, (wallLen - winW) * 0.5);

    const bot = new THREE.Mesh(new THREE.BoxGeometry(wallThick, winBottom, wallLen), wallMat);
    bot.position.set(sideX, baseY + winBottom * 0.5, 0);
    bot.castShadow = true;
    bot.receiveShadow = true;
    const topH = Math.max(0.4, wallH - winTop);
    const top = new THREE.Mesh(new THREE.BoxGeometry(wallThick, topH, wallLen), wallMat);
    top.position.set(sideX, baseY + winTop + topH * 0.5, 0);
    top.castShadow = true;
    const p1 = new THREE.Mesh(new THREE.BoxGeometry(wallThick, winH, pillarLen), wallMat);
    p1.position.set(sideX, baseY + winBottom + winH * 0.5, -wallLen * 0.5 + pillarLen * 0.5);
    p1.castShadow = true;
    const p2 = new THREE.Mesh(new THREE.BoxGeometry(wallThick, winH, pillarLen), wallMat);
    p2.position.set(sideX, baseY + winBottom + winH * 0.5, wallLen * 0.5 - pillarLen * 0.5);
    p2.castShadow = true;

    g.add(bot, top, p1, p2);
    collisions.occluders.push(bot, top, p1, p2);

    addBreakableWindow(
      g,
      sideX,
      baseY + winBottom + winH * 0.5,
      0,
      cx,
      gy,
      cz,
      winW - 0.08,
      winH - 0.08,
      false
    );
  };

  footprints.forEach((bf) => {
    const { x: cx, z: cz, w, d, floors, kind, ruined, hasCellar } = bf;
    const floorH = 3.35;
    const totalH = floors * floorH;
    const g = new THREE.Group();
    const gy = groundHeightAt(cx, cz, mapId);
    g.position.set(cx, gy, cz);

    const slab = new THREE.Mesh(new THREE.BoxGeometry(w + 0.7, 0.34, d + 0.7), concreteMat);
    slab.position.y = 0.17;
    slab.receiveShadow = true;
    g.add(slab);
    collisions.floors.push({
      minX: cx - w * 0.5,
      maxX: cx + w * 0.5,
      minZ: cz - d * 0.5,
      maxZ: cz + d * 0.5,
      yStart: gy + 0.34,
      yEnd: gy + 0.34,
      surface: 'concrete',
    });

    if (kind === 'bunker_log') {
      const bH = 2.6;
      const t = 0.45;
      const backW = new THREE.Mesh(new THREE.BoxGeometry(w, bH, t), woodMat);
      backW.position.set(0, bH * 0.5 + 0.3, -d * 0.5);
      const leftW = new THREE.Mesh(new THREE.BoxGeometry(t, bH, d), woodMat);
      leftW.position.set(-w * 0.5, bH * 0.5 + 0.3, 0);
      const rightW = new THREE.Mesh(new THREE.BoxGeometry(t, bH, d), woodMat);
      rightW.position.set(w * 0.5, bH * 0.5 + 0.3, 0);
      const segW = (w - 2.0) * 0.5;
      const fL = new THREE.Mesh(new THREE.BoxGeometry(segW, bH, t), woodMat);
      fL.position.set(-w * 0.5 + segW * 0.5, bH * 0.5 + 0.3, d * 0.5);
      const fR = new THREE.Mesh(new THREE.BoxGeometry(segW, bH, t), woodMat);
      fR.position.set(w * 0.5 - segW * 0.5, bH * 0.5 + 0.3, d * 0.5);

      const roofLogs = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, 0.48, d + 0.8), trunkMat);
      roofLogs.position.set(0, bH + 0.48, 0);
      roofLogs.castShadow = true;
      const topBerm = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.32, d + 0.4), sandbagMat);
      topBerm.position.set(0, bH + 0.82, 0);

      const table = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.78, 0.85), woodMat);
      table.position.set(0, 0.72, -0.4);
      g.add(backW, leftW, rightW, fL, fR, roofLogs, topBerm, table);
      collisions.occluders.push(backW, leftW, rightW, fL, fR);
      worldGroup.add(g);

      collisions.boxes.push(
        { minX: cx - w * 0.5, maxX: cx + w * 0.5, minZ: cz - d * 0.5 - 0.3, maxZ: cz - d * 0.5 + 0.3, maxY: gy + bH },
        { minX: cx - w * 0.5 - 0.3, maxX: cx - w * 0.5 + 0.3, minZ: cz - d * 0.5, maxZ: cz + d * 0.5, maxY: gy + bH },
        { minX: cx + w * 0.5 - 0.3, maxX: cx + w * 0.5 + 0.3, minZ: cz - d * 0.5, maxZ: cz + d * 0.5, maxY: gy + bH },
        { minX: cx - w * 0.5, maxX: cx - 1.0, minZ: cz + d * 0.5 - 0.3, maxZ: cz + d * 0.5 + 0.3, maxY: gy + bH },
        { minX: cx + 1.0, maxX: cx + w * 0.5, minZ: cz + d * 0.5 - 0.3, maxZ: cz + d * 0.5 + 0.3, maxY: gy + bH }
      );
      collisions.covers.push(
        { x: cx - w * 0.5 - 1.4, z: cz, radius: 1.8 },
        { x: cx + w * 0.5 + 1.4, z: cz, radius: 1.8 }
      );
      return;
    }

    if (kind === 'hangar') {
      const wallT = 0.36;
      const wallH = 4.8;
      const leftW = new THREE.Mesh(new THREE.BoxGeometry(wallT, wallH, d), metalSheetMat);
      leftW.position.set(-w * 0.5, wallH * 0.5 + 0.3, 0);
      leftW.castShadow = true;
      leftW.receiveShadow = true;
      const rightW = new THREE.Mesh(new THREE.BoxGeometry(wallT, wallH, d), metalSheetMat);
      rightW.position.set(w * 0.5, wallH * 0.5 + 0.3, 0);
      rightW.castShadow = true;
      rightW.receiveShadow = true;

      const archGeo = new THREE.CylinderGeometry(w * 0.52, w * 0.52, d + 0.4, 14, 1, false, 0, Math.PI);
      archGeo.rotateZ(Math.PI / 2);
      archGeo.rotateY(Math.PI / 2);
      const roof = new THREE.Mesh(archGeo, metalSheetMat);
      roof.scale.set(1, 0.42, 1);
      roof.position.set(0, wallH + 0.3, 0);
      roof.castShadow = true;
      g.add(leftW, rightW, roof);
      collisions.occluders.push(leftW, rightW);

      if (isSnowMap) {
        const snowRoof = new THREE.Mesh(archGeo, snowCapMat);
        snowRoof.scale.set(1.01, 0.43, 1.0);
        snowRoof.position.set(0, wallH + 0.42, 0);
        g.add(snowRoof);
      }

      for (let tz = -d * 0.4; tz <= d * 0.4; tz += d * 0.4) {
        const truss = new THREE.Mesh(new THREE.BoxGeometry(w - 0.4, 0.22, 0.24), steelMat);
        truss.position.set(0, wallH + 0.2, tz);
        g.add(truss);
      }

      const bench = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.9, 4.2), woodMat);
      bench.position.set(-w * 0.35, 0.78, -2.5);
      g.add(bench);

      worldGroup.add(g);
      collisions.boxes.push(
        { minX: cx - w * 0.5 - 0.25, maxX: cx - w * 0.5 + 0.25, minZ: cz - d * 0.5, maxZ: cz + d * 0.5, maxY: gy + wallH },
        { minX: cx + w * 0.5 - 0.25, maxX: cx + w * 0.5 + 0.25, minZ: cz - d * 0.5, maxZ: cz + d * 0.5, maxY: gy + wallH }
      );
      collisions.covers.push(
        { x: cx - w * 0.35, z: cz + 2, radius: 2 },
        { x: cx + w * 0.35, z: cz - 2, radius: 2 },
        { x: cx, z: cz - d * 0.5 - 1.5, radius: 2.2 }
      );
      return;
    }

    if (kind === 'factory') {
      const wallH = 6.2;
      const t = 0.42;
      addWallWithWindowBayAt(g, cx, gy, cz, 0.3, -w * 0.5, d, wallH, t, brickMat, 2.8, 1.8);
      addWallWithWindowBayAt(g, cx, gy, cz, 0.3, w * 0.5, d, wallH, t, brickMat, 2.8, 1.8);

      const bayW = 4.4;
      const wingW = (w - bayW) * 0.5;
      for (const zEnd of [-d * 0.5, d * 0.5]) {
        const wL = new THREE.Mesh(new THREE.BoxGeometry(wingW, wallH, t), brickMat);
        wL.position.set(-w * 0.5 + wingW * 0.5, wallH * 0.5 + 0.3, zEnd);
        wL.castShadow = true;
        const wR = new THREE.Mesh(new THREE.BoxGeometry(wingW, wallH, t), brickMat);
        wR.position.set(w * 0.5 - wingW * 0.5, wallH * 0.5 + 0.3, zEnd);
        wR.castShadow = true;
        const lint = new THREE.Mesh(new THREE.BoxGeometry(bayW + 0.4, 2.2, t), metalSheetMat);
        lint.position.set(0, wallH - 0.8, zEnd);
        g.add(wL, wR, lint);
        collisions.occluders.push(wL, wR, lint);
      }

      const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, 0.36, d + 0.8), metalSheetMat);
      roof.position.set(0, wallH + 0.48, 0);
      roof.castShadow = true;
      g.add(roof);

      // Interior steel machinery + walkable elevated catwalk balcony (+3.2m)
      const machine = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.2, 4.4), steelMat);
      machine.position.set(w * 0.22, 1.4, -2.0);
      machine.castShadow = true;
      g.add(machine);
      collisions.boxes.push({
        minX: cx + w * 0.22 - 1.4,
        maxX: cx + w * 0.22 + 1.4,
        minZ: cz - 4.2,
        maxZ: cz + 0.2,
        maxY: gy + 2.5,
      });

      const catW = 2.4;
      const catY = 3.2;
      const catwalk = new THREE.Mesh(new THREE.BoxGeometry(catW, 0.22, d - 2.0), steelMat);
      catwalk.position.set(-w * 0.5 + catW * 0.5 + 0.35, catY, 0);
      catwalk.castShadow = true;
      const catRail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.9, d - 2.0), steelMat);
      catRail.position.set(-w * 0.5 + catW + 0.25, catY + 0.5, 0);
      g.add(catwalk, catRail);
      collisions.floors.push({
        minX: cx - w * 0.5 + 0.3,
        maxX: cx - w * 0.5 + catW + 0.4,
        minZ: cz - d * 0.5 + 1.0,
        maxZ: cz + d * 0.5 - 1.0,
        yStart: gy + catY + 0.11,
        yEnd: gy + catY + 0.11,
        surface: 'concrete',
      });

      // Steel stairs up to catwalk along inside front-left
      const stairRampLen = 5.4;
      for (let st = 0; st < 10; st++) {
        const frac = (st + 0.5) / 10;
        const step = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.2, stairRampLen / 10 + 0.04), steelMat);
        step.position.set(-w * 0.5 + catW + 0.95, THREE.MathUtils.lerp(0.34, catY + 0.08, frac), THREE.MathUtils.lerp(d * 0.35, -d * 0.1, frac));
        g.add(step);
      }
      collisions.floors.push({
        minX: cx - w * 0.5 + catW + 0.2,
        maxX: cx - w * 0.5 + catW + 1.7,
        minZ: cz - d * 0.1,
        maxZ: cz + d * 0.35,
        yStart: gy + catY + 0.11,
        yEnd: gy + 0.34,
        rampAxis: 'z',
        surface: 'concrete',
      });

      worldGroup.add(g);
      collisions.boxes.push(
        { minX: cx - w * 0.5 - 0.3, maxX: cx - w * 0.5 + 0.3, minZ: cz - d * 0.5, maxZ: cz + d * 0.5, maxY: gy + wallH },
        { minX: cx + w * 0.5 - 0.3, maxX: cx + w * 0.5 + 0.3, minZ: cz - d * 0.5, maxZ: cz + d * 0.5, maxY: gy + wallH },
        { minX: cx - w * 0.5, maxX: cx - bayW * 0.5, minZ: cz - d * 0.5 - 0.3, maxZ: cz - d * 0.5 + 0.3, maxY: gy + wallH },
        { minX: cx + bayW * 0.5, maxX: cx + w * 0.5, minZ: cz - d * 0.5 - 0.3, maxZ: cz - d * 0.5 + 0.3, maxY: gy + wallH },
        { minX: cx - w * 0.5, maxX: cx - bayW * 0.5, minZ: cz + d * 0.5 - 0.3, maxZ: cz + d * 0.5 + 0.3, maxY: gy + wallH },
        { minX: cx + bayW * 0.5, maxX: cx + w * 0.5, minZ: cz + d * 0.5 - 0.3, maxZ: cz + d * 0.5 + 0.3, maxY: gy + wallH }
      );
      collisions.covers.push(
        { x: cx - w * 0.5 - 1.5, z: cz, radius: 2.2 },
        { x: cx + w * 0.5 + 1.5, z: cz, radius: 2.2 }
      );
      return;
    }

    if (kind === 'barn') {
      const wallH = 4.6;
      const t = 0.32;
      const leftW = new THREE.Mesh(new THREE.BoxGeometry(t, wallH, d), woodMat);
      leftW.position.set(-w * 0.5, wallH * 0.5 + 0.3, 0);
      leftW.castShadow = true;
      const rightW = new THREE.Mesh(new THREE.BoxGeometry(t, wallH, d), woodMat);
      rightW.position.set(w * 0.5, wallH * 0.5 + 0.3, 0);
      rightW.castShadow = true;
      const doorW = 3.4;
      const wing = (w - doorW) * 0.5;
      for (const zEnd of [-d * 0.5, d * 0.5]) {
        const pL = new THREE.Mesh(new THREE.BoxGeometry(wing, wallH, t), woodMat);
        pL.position.set(-w * 0.5 + wing * 0.5, wallH * 0.5 + 0.3, zEnd);
        pL.castShadow = true;
        const pR = new THREE.Mesh(new THREE.BoxGeometry(wing, wallH, t), woodMat);
        pR.position.set(w * 0.5 - wing * 0.5, wallH * 0.5 + 0.3, zEnd);
        pR.castShadow = true;
        const top = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.2, 1.3, t), woodMat);
        top.position.set(0, wallH - 0.35, zEnd);
        g.add(pL, pR, top);
        collisions.occluders.push(pL, pR, top);
      }

      // Gable roof
      const ridgeH = 2.5;
      const slopeLen = Math.hypot(w * 0.54, ridgeH) + 0.5;
      const slopeAng = Math.atan2(ridgeH, w * 0.52);
      for (const side of [-1, 1]) {
        const rp = new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.16, d + 0.8), roofMat);
        rp.position.set(side * w * 0.28, wallH + 0.3 + ridgeH * 0.48, 0);
        rp.rotation.z = -side * slopeAng;
        rp.castShadow = true;
        g.add(rp);
      }

      // Interior hayloft deck (+2.75m) at north half + wooden ramp
      const loftY = 2.75;
      const loft = new THREE.Mesh(new THREE.BoxGeometry(w - 0.6, 0.22, d * 0.42), woodMat);
      loft.position.set(0, loftY, -d * 0.26);
      loft.castShadow = true;
      const hay = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.9, 1.4), sandbagMat);
      hay.position.set(-w * 0.25, loftY + 0.55, -d * 0.3);
      g.add(loft, hay);
      collisions.floors.push({
        minX: cx - w * 0.5 + 0.3,
        maxX: cx + w * 0.5 - 0.3,
        minZ: cz - d * 0.47,
        maxZ: cz - d * 0.05,
        yStart: gy + loftY + 0.11,
        yEnd: gy + loftY + 0.11,
        surface: 'wood',
      });
      const ramp = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.18, 4.4), woodMat);
      ramp.position.set(w * 0.28, (loftY + 0.34) * 0.5, d * 0.1);
      ramp.rotation.x = Math.atan2(loftY - 0.34, 4.1);
      g.add(ramp);
      collisions.floors.push({
        minX: cx + w * 0.28 - 0.8,
        maxX: cx + w * 0.28 + 0.8,
        minZ: cz - d * 0.05,
        maxZ: cz + d * 0.28,
        yStart: gy + loftY + 0.11,
        yEnd: gy + 0.34,
        rampAxis: 'z',
        surface: 'wood',
      });

      worldGroup.add(g);
      collisions.occluders.push(leftW, rightW);
      collisions.boxes.push(
        { minX: cx - w * 0.5 - 0.25, maxX: cx - w * 0.5 + 0.25, minZ: cz - d * 0.5, maxZ: cz + d * 0.5, maxY: gy + wallH },
        { minX: cx + w * 0.5 - 0.25, maxX: cx + w * 0.5 + 0.25, minZ: cz - d * 0.5, maxZ: cz + d * 0.5, maxY: gy + wallH },
        { minX: cx - w * 0.5, maxX: cx - doorW * 0.5, minZ: cz - d * 0.5 - 0.25, maxZ: cz - d * 0.5 + 0.25, maxY: gy + wallH },
        { minX: cx + doorW * 0.5, maxX: cx + w * 0.5, minZ: cz - d * 0.5 - 0.25, maxZ: cz - d * 0.5 + 0.25, maxY: gy + wallH },
        { minX: cx - w * 0.5, maxX: cx - doorW * 0.5, minZ: cz + d * 0.5 - 0.25, maxZ: cz + d * 0.5 + 0.25, maxY: gy + wallH },
        { minX: cx + doorW * 0.5, maxX: cx + w * 0.5, minZ: cz + d * 0.5 - 0.25, maxZ: cz + d * 0.5 + 0.25, maxY: gy + wallH }
      );
      return;
    }

    if (kind === 'lighthouse') {
      const towerH = 6.2;
      const baseWalls = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.0, towerH, 12, 1, true), plasterMat);
      baseWalls.position.y = towerH * 0.5 + 0.3;
      baseWalls.castShadow = true;
      const redBand = new THREE.Mesh(new THREE.CylinderGeometry(2.66, 2.74, 1.4, 12), barrelMat);
      redBand.position.y = 4.2;
      const gallery = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 2.7, 0.35, 14), concreteMat);
      gallery.position.y = towerH + 0.35;
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(3.15, 3.15, 0.9, 14, 1, true), steelMat);
      rail.position.y = towerH + 0.95;
      const lantern = new THREE.Mesh(
        new THREE.CylinderGeometry(1.15, 1.15, 1.35, 10),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.2, 1.1), toneMapped: false })
      );
      lantern.position.y = towerH + 1.4;
      const dome = new THREE.Mesh(new THREE.ConeGeometry(1.5, 1.1, 10), roofMat);
      dome.position.y = towerH + 2.55;
      g.add(baseWalls, redBand, gallery, rail, lantern, dome);

      // Exterior walkable staircase to observation gallery
      const stairX = w * 0.5 + 0.6;
      for (let st = 0; st < 16; st++) {
        const frac = (st + 0.5) / 16;
        const step = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.22, d / 16 + 0.08), concreteMat);
        step.position.set(stairX, THREE.MathUtils.lerp(0.34, towerH + 0.45, frac), THREE.MathUtils.lerp(d * 0.5, -d * 0.5, frac));
        g.add(step);
      }
      collisions.floors.push(
        {
          minX: cx + w * 0.5,
          maxX: cx + w * 0.5 + 1.35,
          minZ: cz - d * 0.5,
          maxZ: cz + d * 0.5,
          yStart: gy + towerH + 0.52,
          yEnd: gy + 0.34,
          rampAxis: 'z',
          surface: 'concrete',
        },
        {
          minX: cx - 3.1,
          maxX: cx + 3.1,
          minZ: cz - 3.1,
          maxZ: cz + 3.1,
          yStart: gy + towerH + 0.52,
          yEnd: gy + towerH + 0.52,
          surface: 'concrete',
        }
      );

      worldGroup.add(g);
      collisions.cylinders.push({ x: cx, z: cz, radius: 2.75 });
      collisions.covers.push({ x: cx - 3.6, z: cz, radius: 2.2 }, { x: cx + 3.6, z: cz, radius: 2.2 });
      return;
    }

    if (kind === 'control_tower') {
      const t = 0.36;
      const gH = 3.5;
      const cH = 3.2;
      const backW = new THREE.Mesh(new THREE.BoxGeometry(w, gH, t), concreteMat);
      backW.position.set(0, gH * 0.5 + 0.3, -d * 0.5);
      const leftW = new THREE.Mesh(new THREE.BoxGeometry(t, gH, d), concreteMat);
      leftW.position.set(-w * 0.5, gH * 0.5 + 0.3, 0);
      const rightW = new THREE.Mesh(new THREE.BoxGeometry(t, gH, d), concreteMat);
      rightW.position.set(w * 0.5, gH * 0.5 + 0.3, 0);
      const segW = (w - 2.0) * 0.5;
      const fL = new THREE.Mesh(new THREE.BoxGeometry(segW, gH, t), concreteMat);
      fL.position.set(-w * 0.5 + segW * 0.5, gH * 0.5 + 0.3, d * 0.5);
      const fR = new THREE.Mesh(new THREE.BoxGeometry(segW, gH, t), concreteMat);
      fR.position.set(w * 0.5 - segW * 0.5, gH * 0.5 + 0.3, d * 0.5);

      const deck2Y = gH + 0.34;
      const deck2 = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, 0.28, d + 0.8), concreteMat);
      deck2.position.set(0, deck2Y, 0);
      deck2.castShadow = true;
      const cabRoof = new THREE.Mesh(new THREE.BoxGeometry(w + 1.4, 0.3, d + 1.4), steelMat);
      cabRoof.position.set(0, deck2Y + cH + 0.2, 0);
      cabRoof.castShadow = true;

      // Upper cab glass & corner pillars + glowing ATC console
      for (const sx of [-w * 0.5, w * 0.5]) {
        for (const sz of [-d * 0.5, d * 0.5]) {
          const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.45, cH, 0.45), steelMat);
          pillar.position.set(sx, deck2Y + cH * 0.5, sz);
          g.add(pillar);
        }
      }
      addBreakableWindow(g, 0, deck2Y + 1.65, d * 0.5 + 0.1, cx, gy, cz, w - 1.2, 1.8, true);
      addBreakableWindow(g, 0, deck2Y + 1.65, -d * 0.5 - 0.1, cx, gy, cz, w - 1.2, 1.8, true);
      const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.0, 0.8), steelMat);
      consoleBox.position.set(0, deck2Y + 0.65, 1.2);
      const radarDish = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.45, 0.25), steelMat);
      radarDish.position.set(0, deck2Y + cH + 1.2, 0);
      g.add(backW, leftW, rightW, fL, fR, deck2, cabRoof, consoleBox, radarDish);

      // Exterior side stair ramp to upper ATC deck
      for (let st = 0; st < 12; st++) {
        const frac = (st + 0.5) / 12;
        const step = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.22, d / 12 + 0.06), concreteMat);
        step.position.set(w * 0.5 + 0.9, THREE.MathUtils.lerp(0.34, deck2Y + 0.14, frac), THREE.MathUtils.lerp(d * 0.45, -d * 0.45, frac));
        g.add(step);
      }
      collisions.floors.push(
        {
          minX: cx - w * 0.5 - 0.3,
          maxX: cx + w * 0.5 + 0.3,
          minZ: cz - d * 0.5 - 0.3,
          maxZ: cz + d * 0.5 + 0.3,
          yStart: gy + deck2Y + 0.14,
          yEnd: gy + deck2Y + 0.14,
          surface: 'concrete',
        },
        {
          minX: cx + w * 0.5 + 0.15,
          maxX: cx + w * 0.5 + 1.65,
          minZ: cz - d * 0.45,
          maxZ: cz + d * 0.45,
          yStart: gy + deck2Y + 0.14,
          yEnd: gy + 0.34,
          rampAxis: 'z',
          surface: 'concrete',
        }
      );

      worldGroup.add(g);
      collisions.occluders.push(backW, leftW, rightW, fL, fR, deck2);
      addDoor(cx - 1.0, gy + 0.34, cz + d * 0.5, 2.0, 2.5, true);
      collisions.boxes.push(
        { minX: cx - w * 0.5, maxX: cx + w * 0.5, minZ: cz - d * 0.5 - 0.25, maxZ: cz - d * 0.5 + 0.25, minY: gy, maxY: gy + gH },
        { minX: cx - w * 0.5 - 0.25, maxX: cx - w * 0.5 + 0.25, minZ: cz - d * 0.5, maxZ: cz + d * 0.5, minY: gy, maxY: gy + gH },
        { minX: cx + w * 0.5 - 0.25, maxX: cx + w * 0.5 + 0.25, minZ: cz - d * 0.5, maxZ: cz + d * 0.5, minY: gy, maxY: gy + gH },
        { minX: cx - w * 0.5, maxX: cx - 1.0, minZ: cz + d * 0.5 - 0.25, maxZ: cz + d * 0.5 + 0.25, minY: gy, maxY: gy + gH },
        { minX: cx + 1.0, maxX: cx + w * 0.5, minZ: cz + d * 0.5 - 0.25, maxZ: cz + d * 0.5 + 0.25, minY: gy, maxY: gy + gH }
      );
      return;
    }

    // Optional stone cellar / lower bunker vault for flagged houses, bunkers & station
    let baseY = 0.34;
    if (hasCellar) {
      const cellarH = 2.05;
      const ct = 0.42;
      const cBack = new THREE.Mesh(new THREE.BoxGeometry(w, cellarH, ct), concreteMat);
      cBack.position.set(0, cellarH * 0.5 + 0.3, -d * 0.5);
      const cLeft = new THREE.Mesh(new THREE.BoxGeometry(ct, cellarH, d), concreteMat);
      cLeft.position.set(-w * 0.5, cellarH * 0.5 + 0.3, 0);
      const cRight = new THREE.Mesh(new THREE.BoxGeometry(ct, cellarH, d), concreteMat);
      cRight.position.set(w * 0.5, cellarH * 0.5 + 0.3, 0);
      const cFrontR = new THREE.Mesh(new THREE.BoxGeometry(w - 2.1, cellarH, ct), concreteMat);
      cFrontR.position.set(1.05, cellarH * 0.5 + 0.3, d * 0.5);
      const upperDeck = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.28, d + 0.5), concreteMat);
      upperDeck.position.set(0, cellarH + 0.32, 0);
      upperDeck.castShadow = true;
      upperDeck.receiveShadow = true;

      // Cellar interior crate & warm lamp bulb
      const cCrate = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.85, 0.9), woodMat);
      cCrate.position.set(w * 0.22, 0.76, -d * 0.22);
      const cBulb = new THREE.Mesh(
        new THREE.SphereGeometry(0.12, 8, 8),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.8, 0.9), toneMapped: false })
      );
      cBulb.position.set(0, cellarH + 0.08, 0);
      g.add(cBack, cLeft, cRight, cFrontR, upperDeck, cCrate, cBulb);
      collisions.occluders.push(cBack, cLeft, cRight, cFrontR, upperDeck);

      baseY = cellarH + 0.46;
      collisions.floors.push({
        minX: cx - w * 0.5,
        maxX: cx + w * 0.5,
        minZ: cz - d * 0.5,
        maxZ: cz + d * 0.5,
        yStart: gy + baseY,
        yEnd: gy + baseY,
        surface: 'concrete',
      });

      // Exterior front-right ramp stairs up to main floor entrance porch
      const stairX = w * 0.32;
      for (let st = 0; st < 8; st++) {
        const frac = (st + 0.5) / 8;
        const step = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.24, 0.38), concreteMat);
        step.position.set(stairX, THREE.MathUtils.lerp(0.2, baseY - 0.1, frac), d * 0.5 + 2.8 - frac * 2.5);
        g.add(step);
      }
      const porchDeck = new THREE.Mesh(new THREE.BoxGeometry(w * 0.7, 0.24, 1.15), concreteMat);
      porchDeck.position.set(0, baseY - 0.12, d * 0.5 + 0.65);
      g.add(porchDeck);
      collisions.floors.push(
        {
          minX: cx - w * 0.35,
          maxX: cx + w * 0.35,
          minZ: cz + d * 0.5,
          maxZ: cz + d * 0.5 + 1.25,
          yStart: gy + baseY,
          yEnd: gy + baseY,
          surface: 'concrete',
        },
        {
          minX: cx + stairX - 0.8,
          maxX: cx + stairX + 0.8,
          minZ: cz + d * 0.5 + 0.3,
          maxZ: cz + d * 0.5 + 2.9,
          yStart: gy + baseY,
          yEnd: gy + 0.2,
          rampAxis: 'z',
          surface: 'concrete',
        }
      );

      collisions.boxes.push(
        { minX: cx - w * 0.5, maxX: cx + w * 0.5, minZ: cz - d * 0.5 - 0.25, maxZ: cz - d * 0.5 + 0.25, minY: gy, maxY: gy + cellarH + 0.3 },
        { minX: cx - w * 0.5 - 0.25, maxX: cx - w * 0.5 + 0.25, minZ: cz - d * 0.5, maxZ: cz + d * 0.5, minY: gy, maxY: gy + cellarH + 0.3 },
        { minX: cx + w * 0.5 - 0.25, maxX: cx + w * 0.5 + 0.25, minZ: cz - d * 0.5, maxZ: cz + d * 0.5, minY: gy, maxY: gy + cellarH + 0.3 },
        { minX: cx - w * 0.5 + 2.1, maxX: cx + w * 0.5, minZ: cz + d * 0.5 - 0.25, maxZ: cz + d * 0.5 + 0.25, minY: gy, maxY: gy + cellarH + 0.3 }
      );
    }

    if (kind === 'bunker') {
      const bH = 3.2;
      const t = 0.48;
      const backW = new THREE.Mesh(new THREE.BoxGeometry(w, bH, t), concreteMat);
      backW.position.set(0, baseY + bH * 0.5, -d * 0.5);
      const leftW = new THREE.Mesh(new THREE.BoxGeometry(t, bH, d), concreteMat);
      leftW.position.set(-w * 0.5, baseY + bH * 0.5, 0);
      const rightW = new THREE.Mesh(new THREE.BoxGeometry(t, bH, d), concreteMat);
      rightW.position.set(w * 0.5, baseY + bH * 0.5, 0);
      const segW = (w - 2.2) * 0.5;
      const fL = new THREE.Mesh(new THREE.BoxGeometry(segW, bH, t), concreteMat);
      fL.position.set(-w * 0.5 + segW * 0.5, baseY + bH * 0.5, d * 0.5);
      const fR = new THREE.Mesh(new THREE.BoxGeometry(segW, bH, t), concreteMat);
      fR.position.set(w * 0.5 - segW * 0.5, baseY + bH * 0.5, d * 0.5);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.9, 0.55, d + 0.9), concreteMat);
      roof.position.set(0, baseY + bH + 0.25, 0);
      roof.castShadow = true;

      const mapTable = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.85, 1.4), metalSheetMat);
      mapTable.position.set(0, baseY + 0.42, -0.4);
      const radarRack = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.05, 0.7), steelMat);
      radarRack.position.set(-w * 0.32, baseY + 1.02, -d * 0.32);
      const radarScreen = new THREE.Mesh(
        new THREE.PlaneGeometry(0.68, 0.42),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 2.2, 0.9), toneMapped: false })
      );
      radarScreen.position.set(-w * 0.32, baseY + 1.25, -d * 0.32 + 0.36);
      g.add(backW, leftW, rightW, fL, fR, roof, mapTable, radarRack, radarScreen);
      if (isSnowMap) {
        const snowTop = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, 0.22, d + 0.8), snowCapMat);
        snowTop.position.set(0, baseY + bH + 0.62, 0);
        g.add(snowTop);
      }
      collisions.occluders.push(backW, leftW, rightW, fL, fR);
      worldGroup.add(g);

      addDoor(cx - 1.0, gy + baseY, cz + d * 0.5, 2.0, 2.5, true);
      collisions.boxes.push(
        { minX: cx - w * 0.5, maxX: cx + w * 0.5, minZ: cz - d * 0.5 - 0.35, maxZ: cz - d * 0.5 + 0.35, minY: gy + baseY, maxY: gy + baseY + bH },
        { minX: cx - w * 0.5 - 0.35, maxX: cx - w * 0.5 + 0.35, minZ: cz - d * 0.5, maxZ: cz + d * 0.5, minY: gy + baseY, maxY: gy + baseY + bH },
        { minX: cx + w * 0.5 - 0.35, maxX: cx + w * 0.5 + 0.35, minZ: cz - d * 0.5, maxZ: cz + d * 0.5, minY: gy + baseY, maxY: gy + baseY + bH },
        { minX: cx - w * 0.5, maxX: cx - 1.05, minZ: cz + d * 0.5 - 0.35, maxZ: cz + d * 0.5 + 0.35, minY: gy + baseY, maxY: gy + baseY + bH },
        { minX: cx + 1.05, maxX: cx + w * 0.5, minZ: cz + d * 0.5 - 0.35, maxZ: cz + d * 0.5 + 0.35, minY: gy + baseY, maxY: gy + baseY + bH }
      );
      return;
    }

    // --- HOUSE, STATION OR MULTI-STORY CITY RUIN ---
    const isStation = kind === 'station';
    const wallMat = ruined || isStation ? brickMat : plasterMat;
    const t = 0.38;

    const backH = ruined ? totalH * 0.78 : floorH;
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(w, backH, t), wallMat);
    backWall.position.set(0, baseY + backH * 0.5, -d * 0.5);
    backWall.castShadow = true;
    backWall.receiveShadow = true;
    g.add(backWall);
    collisions.occluders.push(backWall);

    const lH = ruined ? totalH * 0.88 : floorH;
    const rH = ruined ? totalH * 0.68 : floorH;

    addWallWithWindowBayAt(g, cx, gy, cz, baseY, -w * 0.5, d, floorH, t, wallMat, 1.65, 1.2);
    addWallWithWindowBayAt(g, cx, gy, cz, baseY, w * 0.5, d, floorH, t, wallMat, 1.65, 1.2);

    if (ruined && floors >= 2) {
      const upLeft = new THREE.Mesh(new THREE.BoxGeometry(t, Math.max(0.5, lH - floorH), d), wallMat);
      upLeft.position.set(-w * 0.5, baseY + floorH + Math.max(0.5, lH - floorH) * 0.5, 0);
      upLeft.castShadow = true;
      const upRight = new THREE.Mesh(new THREE.BoxGeometry(t, Math.max(0.5, rH - floorH), d), wallMat);
      upRight.position.set(w * 0.5, baseY + floorH + Math.max(0.5, rH - floorH) * 0.5, 0);
      upRight.castShadow = true;
      g.add(upLeft, upRight);
      collisions.occluders.push(upLeft, upRight);
    }

    const doorW = 1.95;
    const segW = (w - doorW) * 0.5;
    const fLeft = new THREE.Mesh(new THREE.BoxGeometry(segW, totalH * (ruined ? 0.8 : 1), t), wallMat);
    fLeft.position.set(-w * 0.5 + segW * 0.5, baseY + (totalH * (ruined ? 0.8 : 1)) * 0.5, d * 0.5);
    fLeft.castShadow = true;
    const fRight = new THREE.Mesh(new THREE.BoxGeometry(segW, totalH * (ruined ? 0.7 : 1), t), wallMat);
    fRight.position.set(w * 0.5 - segW * 0.5, baseY + (totalH * (ruined ? 0.7 : 1)) * 0.5, d * 0.5);
    fRight.castShadow = true;
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.2, 0.75, t), wallMat);
    lintel.position.set(0, baseY + floorH - 0.38, d * 0.5);
    g.add(fLeft, fRight, lintel);
    collisions.occluders.push(fLeft, fRight, lintel);

    if (!ruined) {
      if (!hasCellar) {
        const porch = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.22, 1.3), concreteMat);
        porch.position.set(0, 0.11, d * 0.5 + 0.85);
        g.add(porch);
      }

      if (isStation) {
        // East railway platform canopy & ticket counter + wooden waiting benches
        const canopy = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.16, d), metalSheetMat);
        canopy.position.set(w * 0.5 + 1.9, baseY + 2.8, 0);
        canopy.castShadow = true;
        g.add(canopy);
        for (const pz of [-d * 0.4, 0, d * 0.4]) {
          const col = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 2.8, 6), steelMat);
          col.position.set(w * 0.5 + 3.4, baseY + 1.4, pz);
          g.add(col);
        }
        const counter = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.05, 4.4), woodMat);
        counter.position.set(-w * 0.25, baseY + 0.52, -1.2);
        const bench = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.55, 3.2), woodMat);
        bench.position.set(w * 0.22, baseY + 0.28, 1.6);
        g.add(counter, bench);
      } else {
        const divSeg = (d - 2.1) * 0.5;
        const divBack = new THREE.Mesh(new THREE.BoxGeometry(0.2, floorH - 0.1, divSeg), plasterMat);
        divBack.position.set(-w * 0.12, baseY + floorH * 0.5, -d * 0.5 + divSeg * 0.5);
        g.add(divBack);

        const tableTop = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 0.9), woodMat);
        tableTop.position.set(0.2, baseY + 0.68, -0.3);
        tableTop.castShadow = true;
        g.add(tableTop);
        for (const lx of [-0.62, 0.62]) {
          for (const lz of [-0.36, 0.36]) {
            const tLeg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.66, 0.08), woodMat);
            tLeg.position.set(0.2 + lx, baseY + 0.34, -0.3 + lz);
            g.add(tLeg);
          }
        }

        const bedFrame = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.28, 0.95), woodMat);
        bedFrame.position.set(-w * 0.26, baseY + 0.16, -d * 0.24);
        const mattress = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.18, 0.88), sandbagMat);
        mattress.position.set(-w * 0.26, baseY + 0.38, -d * 0.24);
        g.add(bedFrame, mattress);
      }

      const ridgeH = 2.25;
      const gableShape = new THREE.Shape();
      gableShape.moveTo(-w * 0.52, 0);
      gableShape.lineTo(w * 0.52, 0);
      gableShape.lineTo(0, ridgeH);
      gableShape.closePath();
      const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: d + 0.3, bevelEnabled: false });
      gableGeo.translate(0, 0, -(d + 0.3) * 0.5);
      const gableCore = new THREE.Mesh(gableGeo, woodMat);
      gableCore.position.y = baseY + floorH;
      gableCore.castShadow = true;
      g.add(gableCore);

      const slopeLen = Math.hypot(w * 0.54, ridgeH) + 0.55;
      const slopeAng = Math.atan2(ridgeH, w * 0.52);
      for (const side of [-1, 1]) {
        const roofPlane = new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.16, d + 0.95), roofMat);
        roofPlane.position.set(side * (w * 0.28), baseY + floorH + ridgeH * 0.48, 0);
        roofPlane.rotation.z = -side * slopeAng;
        roofPlane.castShadow = true;
        roofPlane.receiveShadow = true;
        g.add(roofPlane);
      }

      const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.72, 1.85, 0.72), brickMat);
      chimney.position.set(w * 0.2, baseY + floorH + 1.55, -d * 0.15);
      chimney.castShadow = true;
      g.add(chimney);

      addDoor(cx - doorW * 0.5, gy + baseY, cz + d * 0.5, doorW, 2.4, isStation);
    } else {
      const secondY = baseY + floorH;
      const deckW = w - 2.6;
      const secondDeck = new THREE.Mesh(new THREE.BoxGeometry(deckW, 0.28, d - 0.6), concreteMat);
      secondDeck.position.set(1.0, secondY, 0);
      secondDeck.castShadow = true;
      secondDeck.receiveShadow = true;
      g.add(secondDeck);
      collisions.occluders.push(secondDeck);

      collisions.floors.push({
        minX: cx + 1.0 - deckW * 0.5,
        maxX: cx + 1.0 + deckW * 0.5,
        minZ: cz - d * 0.5 + 0.3,
        maxZ: cz + d * 0.5 - 0.3,
        yStart: gy + secondY + 0.14,
        yEnd: gy + secondY + 0.14,
        surface: 'concrete',
      });

      const balcony = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.22, 1.45), concreteMat);
      balcony.position.set(1.2, secondY, d * 0.5 + 0.75);
      balcony.castShadow = true;
      const balRail = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.88, 0.08), steelMat);
      balRail.position.set(1.2, secondY + 0.52, d * 0.5 + 1.42);
      g.add(balcony, balRail);

      const rampLen = d * 0.72;
      const stepCount = 12;
      for (let st = 0; st < stepCount; st++) {
        const frac = (st + 0.5) / stepCount;
        const stepY = THREE.MathUtils.lerp(baseY, secondY + 0.1, frac);
        const stepZ = THREE.MathUtils.lerp(rampLen * 0.5, -rampLen * 0.5, frac);
        const stepMesh = new THREE.Mesh(
          new THREE.BoxGeometry(1.75, 0.26, rampLen / stepCount + 0.06),
          concreteMat
        );
        stepMesh.position.set(-w * 0.5 + 1.15, stepY - 0.12, stepZ);
        stepMesh.castShadow = true;
        stepMesh.receiveShadow = true;
        g.add(stepMesh);
      }
      collisions.floors.push({
        minX: cx - w * 0.5 + 0.3,
        maxX: cx - w * 0.5 + 2.0,
        minZ: cz - rampLen * 0.5,
        maxZ: cz + rampLen * 0.5,
        yStart: gy + secondY + 0.14,
        yEnd: gy + baseY,
        rampAxis: 'z',
        surface: 'concrete',
      });

      if (floors >= 3) {
        const thirdBalcony = new THREE.Mesh(new THREE.BoxGeometry(w * 0.65, 0.26, d * 0.45), concreteMat);
        thirdBalcony.position.set(-w * 0.14, baseY + floorH * 2, -d * 0.22);
        thirdBalcony.castShadow = true;
        g.add(thirdBalcony);
        for (let rb = 0; rb < 4; rb++) {
          const rebar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.3, 5), steelMat);
          rebar.rotation.z = Math.PI / 2 - 0.18;
          rebar.position.set(w * 0.18 + 0.4, baseY + floorH * 2 - 0.05, -d * 0.32 + rb * 0.7);
          g.add(rebar);
        }
      }

      const rubble = new THREE.Mesh(new THREE.DodecahedronGeometry(1.15, 0), brickMat);
      rubble.position.set(w * 0.26, 0.5, -d * 0.18);
      rubble.scale.set(1.5, 0.6, 1.1);
      g.add(rubble);
    }

    worldGroup.add(g);

    collisions.boxes.push(
      { minX: cx - w * 0.5, maxX: cx + w * 0.5, minZ: cz - d * 0.5 - 0.3, maxZ: cz - d * 0.5 + 0.3, minY: gy + baseY, maxY: gy + baseY + backH },
      { minX: cx - w * 0.5 - 0.3, maxX: cx - w * 0.5 + 0.3, minZ: cz - d * 0.5, maxZ: cz + d * 0.5, minY: gy + baseY, maxY: gy + baseY + lH },
      { minX: cx + w * 0.5 - 0.3, maxX: cx + w * 0.5 + 0.3, minZ: cz - d * 0.5, maxZ: cz + d * 0.5, minY: gy + baseY, maxY: gy + baseY + rH },
      { minX: cx - w * 0.5, maxX: cx - doorW * 0.5, minZ: cz + d * 0.5 - 0.3, maxZ: cz + d * 0.5 + 0.3, minY: gy + baseY, maxY: gy + baseY + totalH },
      { minX: cx + doorW * 0.5, maxX: cx + w * 0.5, minZ: cz + d * 0.5 - 0.3, maxZ: cz + d * 0.5 + 0.3, minY: gy + baseY, maxY: gy + baseY + totalH }
    );
    collisions.covers.push(
      { x: cx - w * 0.5 - 1.5, z: cz, radius: 2 },
      { x: cx + w * 0.5 + 1.5, z: cz, radius: 2 },
      { x: cx, z: cz + d * 0.5 + 1.5, radius: 2 }
    );
  });

  // --- 8. PERIMETER WALLS & WATCHTOWERS (ALPINE BASE & KPP) ---
  const buildWatchtowerLOD = (wx: number, wz: number) => {
    const gy = groundHeightAt(wx, wz, mapId);
    const lod = new THREE.LOD();
    lod.position.set(wx, gy, wz);

    const hi = new THREE.Group();
    for (const sx of [-1.2, 1.2]) {
      for (const sz of [-1.2, 1.2]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.22, 4.2, 0.22), woodMat);
        leg.position.set(sx, 2.1, sz);
        leg.castShadow = true;
        hi.add(leg);
      }
    }
    const plat = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.24, 3.2), woodMat);
    plat.position.y = 4.2;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.5, 1.4, 4), roofMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 6.9;
    const guardRail = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.9, 0.16), steelMat);
    guardRail.position.set(0, 4.75, 1.52);
    hi.add(plat, roof, guardRail);

    if (mapId === 'alpine_base') {
      const lamp = new THREE.Mesh(
        new THREE.BoxGeometry(0.45, 0.26, 0.26),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(2.8, 2.4, 1.6), toneMapped: false })
      );
      lamp.position.set(0, 5.7, 1.5);
      hi.add(lamp);
    }

    const lo = new THREE.Mesh(new THREE.BoxGeometry(2.8, 6.2, 2.8), woodMat);
    lo.position.y = 3.1;

    lod.addLevel(hi, 0);
    lod.addLevel(lo, 95);
    worldGroup.add(lod);
    lodObjects.push(lod);

    collisions.boxes.push({
      minX: wx - 1.4,
      maxX: wx + 1.4,
      minZ: wz - 1.4,
      maxZ: wz + 1.4,
      maxY: gy + 4.2,
    });
  };

  if (mapId === 'alpine_base') {
    const perimeterSegments = [
      { x: -24, z: -26, w: 30, d: 1.0 },
      { x: 24, z: -26, w: 30, d: 1.0 },
      { x: -46, z: 32, w: 1.0, d: 112 },
      { x: 46, z: 32, w: 1.0, d: 112 },
    ];
    perimeterSegments.forEach((seg) => {
      const gy = groundHeightAt(seg.x, seg.z, mapId);
      const wall = new THREE.Mesh(new THREE.BoxGeometry(seg.w, 3.2, seg.d), concreteMat);
      wall.position.set(seg.x, gy + 1.6, seg.z);
      wall.castShadow = true;
      wall.receiveShadow = true;
      worldGroup.add(wall);
      collisions.occluders.push(wall);
      collisions.boxes.push({
        minX: seg.x - seg.w * 0.5,
        maxX: seg.x + seg.w * 0.5,
        minZ: seg.z - seg.d * 0.5,
        maxZ: seg.z + seg.d * 0.5,
        maxY: gy + 3.2,
      });
    });
    buildWatchtowerLOD(-36, -22);
    buildWatchtowerLOD(36, -24);
  } else if (mapId === 'river_kpp') {
    buildWatchtowerLOD(34, 42);
  }

  // --- 9. ABANDONED MILITARY VEHICLES (WITH LOD) ---
  const armorMat = new THREE.MeshStandardMaterial({
    map: textures.rustedMetal,
    normalMap: textures.metalNormal,
    roughness: 0.58,
    metalness: 0.54,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x181a18,
    roughness: 0.9,
    metalness: 0.05,
  });

  const wreckPositions: THREE.Vector3[] = [];
  const buildBtr = (vx: number, vz: number, rotY: number, smoking: boolean) => {
    const gy = groundHeightAt(vx, vz, mapId);
    const lod = new THREE.LOD();
    lod.position.set(vx, gy, vz);
    lod.rotation.y = rotY;

    const hi = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.15, 6.2), armorMat);
    hull.position.y = 1.05;
    hull.castShadow = true;
    hull.receiveShadow = true;
    hi.add(hull);
    collisions.occluders.push(hull);

    const upper = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.55, 4.6), armorMat);
    upper.position.set(0, 1.8, -0.2);
    upper.castShadow = true;
    const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.7, 0.55, 8), armorMat);
    turret.position.set(0, 2.25, 0.7);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 2.2, 8), armorMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 2.28, 2.1);
    hi.add(upper, turret, barrel);

    for (const side of [-1.25, 1.25]) {
      for (const wz of [-2.1, -0.7, 0.7, 2.1]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.36, 12), tireMat);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(side, 0.52, wz);
        wheel.castShadow = true;
        hi.add(wheel);
      }
    }

    const lo = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.9, 6.2), armorMat);
    lo.position.y = 1.05;
    lod.addLevel(hi, 0);
    lod.addLevel(lo, 110);
    worldGroup.add(lod);
    lodObjects.push(lod);

    if (smoking) wreckPositions.push(new THREE.Vector3(vx, gy + 1.8, vz));
    collisions.boxes.push({ minX: vx - 2.6, maxX: vx + 2.6, minZ: vz - 2.8, maxZ: vz + 2.8, maxY: gy + 2.4 });
    collisions.covers.push({ x: vx - 3.2, z: vz, radius: 2.5 }, { x: vx + 3.2, z: vz, radius: 2.5 });
  };

  const buildTruck = (vx: number, vz: number, rotY: number) => {
    const g = new THREE.Group();
    const gy = groundHeightAt(vx, vz, mapId);
    g.position.set(vx, gy, vz);
    g.rotation.y = rotY;
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.4, 2.0), armorMat);
    cab.position.set(0, 1.2, 1.6);
    cab.castShadow = true;
    const bed = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.3, 3.4), woodMat);
    bed.position.set(0, 1.25, -1.2);
    bed.castShadow = true;
    g.add(cab, bed);
    collisions.occluders.push(cab, bed);
    for (const sx of [-1.05, 1.05]) {
      for (const sz of [-2.1, -0.5, 1.6]) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.32, 10), tireMat);
        w.rotation.z = Math.PI / 2;
        w.position.set(sx, 0.46, sz);
        g.add(w);
      }
    }
    worldGroup.add(g);
    collisions.boxes.push({ minX: vx - 2.2, maxX: vx + 2.2, minZ: vz - 2.8, maxZ: vz + 2.8, maxY: gy + 2.2 });
  };

  if (mapId === 'forest_frontier') {
    buildTruck(2, -14, 0.32);
  } else if (mapId === 'river_kpp') {
    buildBtr(12, 56, -0.25, true);
    buildTruck(-8, -14, 0.4);
  } else if (mapId === 'rural_village') {
    buildTruck(4, 18, 0.3);
  } else if (mapId === 'ruined_city') {
    buildBtr(14, 14, 0.55, true);
    buildTruck(-8, 44, -0.65);
  } else if (mapId === 'abandoned_airfield') {
    buildTruck(-14, -44, 0.2);
    // Derelict military cargo plane parked on tarmac
    const plane = new THREE.Group();
    const py = groundHeightAt(-14, 54, mapId);
    plane.position.set(-14, py, 54);
    plane.rotation.y = 0.28;
    const fuse = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.3, 14.5, 12), metalSheetMat);
    fuse.rotation.x = Math.PI / 2;
    fuse.position.y = 2.0;
    fuse.castShadow = true;
    const wing = new THREE.Mesh(new THREE.BoxGeometry(17.0, 0.28, 3.2), metalSheetMat);
    wing.position.set(0, 2.5, 0.4);
    wing.castShadow = true;
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.32, 3.2, 2.4), metalSheetMat);
    tail.position.set(0, 3.6, -6.2);
    plane.add(fuse, wing, tail);
    worldGroup.add(plane);
    collisions.boxes.push({ minX: -17.5, maxX: -10.5, minZ: 47, maxZ: 61, maxY: py + 3.6 });
  } else if (mapId === 'coastal_port') {
    buildTruck(6, 4, -0.35);
    // Moored naval patrol boat beside the pier
    const boat = new THREE.Group();
    boat.position.set(13, -0.1, 98);
    const hull = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.8, 13.5), steelMat);
    hull.position.y = 0.7;
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.1, 3.8), plasterMat);
    bridge.position.set(0, 2.5, -1.2);
    boat.add(hull, bridge);
    worldGroup.add(boat);
  } else {
    buildBtr(-14, 48, 0.15, true);
    buildTruck(22, -8, -0.45);
  }

  // --- 10. EW JAMMER TOWERS FOR ACTIVE MAP ---
  const jammerNodes = new Map<string, THREE.Group>();
  const ewList = ewZonesOverride ?? MISSIONS.find((m) => m.mapId === mapId)?.ewZones ?? [];
  ewList.forEach((jc) => {
    const g = new THREE.Group();
    const gy = groundHeightAt(jc.x, jc.z, mapId);
    g.position.set(jc.x, gy, jc.z);

    const base = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.7, 1.8), concreteMat);
    base.position.y = 0.35;
    base.castShadow = true;
    const cabinet = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.4, 0.9), armorMat);
    cabinet.position.y = 1.4;
    cabinet.castShadow = true;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 5.4, 8), steelMat);
    mast.position.y = 4.3;
    mast.castShadow = true;
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.1, 0.35, 10), steelMat);
    dish.rotation.x = Math.PI / 3;
    dish.position.set(0, 6.0, 0.25);

    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 8, 8),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.9, 0.35, 0.28), toneMapped: false })
    );
    beacon.position.y = 7.1;
    beacon.name = 'beacon';

    const waveRing = new THREE.Mesh(
      new THREE.RingGeometry(1.4, 1.65, 32),
      new THREE.MeshBasicMaterial({
        color: 0xff4d3b,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    waveRing.rotation.x = -Math.PI / 2;
    waveRing.position.y = 5.8;
    waveRing.name = 'waveRing';

    g.add(base, cabinet, mast, dish, beacon, waveRing);
    worldGroup.add(g);
    jammerNodes.set(jc.id, g);
  });

  // --- 11. EVAC HELIPAD TARMAC & FLARE (ALPINE BASE) ---
  const evacPos =
    mapId === 'alpine_base'
      ? new THREE.Vector3(0, groundHeightAt(0, 28, mapId), 28)
      : new THREE.Vector3(0, groundHeightAt(0, 80, mapId), 80);

  if (mapId === 'alpine_base') {
    const padTarmac = new THREE.Mesh(new THREE.CylinderGeometry(10.0, 10.0, 0.16, 28), asphaltMat);
    padTarmac.position.set(evacPos.x, evacPos.y + 0.05, evacPos.z);
    padTarmac.receiveShadow = true;
    const padRing = new THREE.Mesh(
      new THREE.RingGeometry(8.2, 8.85, 32),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.1, 1.5, 0.45), side: THREE.DoubleSide, toneMapped: false })
    );
    padRing.rotation.x = -Math.PI / 2;
    padRing.position.set(evacPos.x, evacPos.y + 0.15, evacPos.z);
    const padH1 = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 0.04, 5.2),
      new THREE.MeshBasicMaterial({ color: 0xe6c35c })
    );
    padH1.position.set(evacPos.x - 1.6, evacPos.y + 0.15, evacPos.z);
    const padH2 = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 0.04, 5.2),
      new THREE.MeshBasicMaterial({ color: 0xe6c35c })
    );
    padH2.position.set(evacPos.x + 1.6, evacPos.y + 0.15, evacPos.z);
    const padH3 = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 0.04, 0.9),
      new THREE.MeshBasicMaterial({ color: 0xe6c35c })
    );
    padH3.position.set(evacPos.x, evacPos.y + 0.15, evacPos.z);

    const flareCan = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.14, 0.45, 8),
      new THREE.MeshStandardMaterial({ color: 0x3b8c4c, emissive: 0x1d682a, emissiveIntensity: 1.4 })
    );
    flareCan.position.set(evacPos.x, evacPos.y + 0.3, evacPos.z);
    worldGroup.add(padTarmac, padRing, padH1, padH2, padH3, flareCan);
  }

  return {
    worldGroup,
    collisions,
    grassMaterial,
    jammerNodes,
    evacFlarePos: evacPos,
    wreckPositions,
    windUniforms,
    lodObjects,
  };
}
