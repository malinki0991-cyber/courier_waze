import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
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
  powerlineCenterX,
  riverCenterZ,
  roadCenterX,
  WorldCollisionData,
} from './terrain';
import {
  BackpackId,
  GraphicsQuality,
  HelmetId,
  MapBiomeId,
  OpticId,
  PlayerLoadout,
  PrimaryWeaponId,
  VehicleKind,
  VestId,
} from './types';
import { RenderProfile, resolveRenderProfile } from './graphicsProfile';
import { buildDetailedSoldierRig } from './characterBuilder';
import {
  CHARACTER_CLASSES,
  type BackpackStyleId,
  type BalaclavaStyleId,
  type BodyBuildId,
  type BootsStyleId,
  type CamoPatternId,
  type CharacterCustomization,
  type ChestRigStyleId,
  type EyewearStyleId,
  type FaceTypeId,
  type FacialDetailId,
  type GearColorSchemeId,
  type GlovesStyleId,
  type HairColorId,
  type HairStyleId,
  type HeadsetStyleId,
  type HeadwearStyleId,
  type HelmetStyleId,
  type KneePadsStyleId,
  type PantsStyleId,
  type PouchStyleId,
  type SkinToneId,
  type TopStyleId,
  type VestStyleId,
  mapLegacyToHelmet,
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
  mapId?: MapBiomeId;
  variantSeed?: number;
}

export interface SoldierRigMotion {
  turnRate?: number;
  strafeRatio?: number;
  hitFlinch?: number;
  recoil?: number;
  slopePitch?: number;
  slopeRoll?: number;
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
  lodDetails?: THREE.Object3D[];
  shadowMeshes?: THREE.Mesh[];
  lastLodDetail?: boolean;
  lastLodShadow?: boolean;
}

function hashSeed(n: number): number {
  let x = (n | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

function pickFrom<T>(arr: readonly T[], seedVal: number, salt: number): T {
  const idx = Math.floor(hashSeed(seedVal * 131 + salt * 977) * arr.length) % arr.length;
  return arr[idx];
}

function generateBotCustomization(
  isAlly: boolean,
  roleId: SoldierRoleId,
  mapId: MapBiomeId | undefined,
  seed: number,
  gear?: SoldierGearVisuals
): { customization: CharacterCustomization; weapon: PrimaryWeaponId; optic: OpticId } {
  const isSnow = mapId === 'alpine_base' || mapId === 'mountain_ridge';
  const isUrban =
    mapId === 'ruined_city' ||
    mapId === 'industrial_zone' ||
    mapId === 'abandoned_airfield' ||
    mapId === 'coastal_port' ||
    mapId === 'rail_station';

  const faces: readonly FaceTypeId[] = ['slavic_stern', 'tactical_scar', 'veteran_jaw', 'sharp_recon'];
  const skins: readonly SkinToneId[] = ['fair', 'olive', 'tan', 'bronze'];
  const hairs: readonly HairStyleId[] = ['buzz', 'crew', 'undercut', 'swept', 'bald'];
  const hairColors: readonly HairColorId[] = ['black', 'dark_brown', 'chestnut', 'blond', 'ash_gray', 'red_brown'];
  const facialDetails: readonly FacialDetailId[] = isAlly
    ? ['clean', 'stubble', 'beard', 'camo_paint']
    : ['clean', 'stubble', 'beard', 'stubble', 'camo_paint'];
  const builds: readonly BodyBuildId[] =
    roleId === 'assault' || roleId === 'granit'
      ? ['standard', 'athletic']
      : roleId === 'marksman' || roleId === 'sokol'
      ? ['lean', 'standard']
      : ['lean', 'standard', 'athletic'];

  const allyCamos: readonly CamoPatternId[] = isSnow
    ? ['arctic_snow', 'multicam', 'ranger_green']
    : isUrban
    ? ['emr_flora', 'ranger_green', 'multicam']
    : ['emr_flora', 'olive_drab', 'multicam', 'ranger_green'];

  const enemyCamos: readonly CamoPatternId[] = isSnow
    ? ['arctic_snow', 'urban_gray', 'spetsnaz_black']
    : isUrban
    ? ['urban_gray', 'spetsnaz_black', 'olive_drab', 'desert_tan']
    : ['urban_gray', 'olive_drab', 'spetsnaz_black', 'desert_tan', 'multicam'];

  const camoPattern = pickFrom(isAlly ? allyCamos : enemyCamos, seed, 1);

  const gearScheme: GearColorSchemeId =
    camoPattern === 'arctic_snow'
      ? pickFrom(['arctic_white', 'obsidian', 'ranger'] as const, seed, 2)
      : isAlly
      ? pickFrom(['ranger', 'flora', 'coyote'] as const, seed, 2)
      : pickFrom(['obsidian', 'coyote', 'ranger'] as const, seed, 2);

  const tops: readonly TopStyleId[] = isSnow
    ? ['hooded_anorak', 'field_jacket', 'combat_shirt']
    : ['combat_shirt', 'field_jacket', 'hooded_anorak', 'tactical_tshirt'];
  const pantsOpts: readonly PantsStyleId[] =
    roleId === 'assault'
      ? ['heavy_assault', 'crye_kneepad', 'bdu_cargo']
      : ['bdu_cargo', 'crye_kneepad', 'light_recon'];

  const helmetRoll = hashSeed(seed * 73 + 19);
  let helmet: HelmetStyleId = 'none';
  let headwear: HeadwearStyleId = 'none';
  if (gear?.helmet) {
    const mapped = mapLegacyToHelmet(gear.helmet);
    helmet = mapped.helmet;
    headwear = mapped.headwear;
  } else if (roleId === 'assault') {
    helmet = pickFrom(['pasgt_6b47', 'mich_tac', 'fast_nvg', 'altyn'] as const, seed, 3);
  } else if (roleId === 'marksman') {
    if (helmetRoll < 0.45) helmet = pickFrom(['mich_tac', 'fast_nvg'] as const, seed, 3);
    else headwear = pickFrom(['boonie', 'patrol_cap'] as const, seed, 4);
  } else {
    if (helmetRoll < 0.56) helmet = pickFrom(['pasgt_6b47', 'mich_tac', 'fast_nvg'] as const, seed, 3);
    else if (helmetRoll < 0.9) headwear = pickFrom(['patrol_cap', 'boonie'] as const, seed, 4);
  }

  const balaclavas: readonly BalaclavaStyleId[] = isSnow
    ? ['half_mask', 'full_balaclava', 'shemagh', 'none']
    : ['none', 'half_mask', 'shemagh', 'full_balaclava', 'none'];
  const balaclava = helmet === 'altyn' ? 'none' : pickFrom(balaclavas, seed, 5);

  const eyewearOpts: readonly EyewearStyleId[] =
    helmet === 'altyn'
      ? ['none']
      : ['none', 'goggles_smoke', 'ballistic_glasses', 'goggles_clear', 'none'];
  const eyewear = pickFrom(eyewearOpts, seed, 6);

  const vests: readonly VestStyleId[] =
    roleId === 'assault'
      ? ['plate_6b45', 'heavy_jugg', 'slick_carrier']
      : roleId === 'marksman'
      ? ['light_rig', 'slick_carrier', 'none']
      : ['light_rig', 'plate_6b45', 'slick_carrier'];
  const vest: VestStyleId = gear?.vest ?? pickFrom(vests, seed, 7);

  const chestRigs: readonly ChestRigStyleId[] = ['none', 'd3cr_rig', 'bandolier'];
  const chestRig = pickFrom(chestRigs, seed, 8);

  const backpacks: readonly BackpackStyleId[] =
    roleId === 'assault'
      ? ['none', 'assault_25l', 'ammo_carrier', 'hydropack']
      : roleId === 'marksman'
      ? ['none', 'hydropack', 'radio_pack']
      : ['none', 'assault_25l', 'hydropack', 'none'];
  const backpack: BackpackStyleId = gear?.backpack ?? pickFrom(backpacks, seed, 9);

  const pouchesOpts: readonly PouchStyleId[] = ['triple_mag', 'ifak_side', 'dump_gp', 'leg_holster_rig', 'none'];
  const glovesOpts: readonly GlovesStyleId[] = ['tactical_full', 'fingerless', 'armored_knuckle', 'light_nomex', 'none'];
  const bootsOpts: readonly BootsStyleId[] = isSnow
    ? ['alpine_high', 'combat_leather']
    : ['combat_leather', 'assault_light', 'desert_suede'];
  const headsets: readonly HeadsetStyleId[] =
    helmet === 'fast_nvg' || helmet === 'mich_tac'
      ? ['comtac_overear', 'squad_headset', 'none']
      : ['none', 'throat_mic', 'squad_headset'];
  const kneeOpts: readonly KneePadsStyleId[] = ['none', 'hardshell_x', 'alta_pro'];

  const weapon: PrimaryWeaponId =
    gear?.weapon ??
    (roleId === 'marksman' || roleId === 'yastreb'
      ? pickFrom(['svd', 'val'] as const, seed, 10)
      : roleId === 'assault'
      ? pickFrom(['ak12m', 'pkp', 'ak12m'] as const, seed, 10)
      : pickFrom(['ak12m', 'val', 'ak12m'] as const, seed, 10));

  const optic: OpticId =
    gear?.optic ??
    (roleId === 'marksman' ? 'acog' : pickFrom(['iron', 'holo', 'iron', 'acog'] as const, seed, 11));

  return {
    customization: {
      classId: roleId === 'marksman' ? 'sniper' : roleId === 'assault' ? 'assault' : 'scout',
      bodyBuild: pickFrom(builds, seed, 12),
      faceType: pickFrom(faces, seed, 13),
      skinTone: pickFrom(skins, seed, 14),
      facialDetail: pickFrom(facialDetails, seed, 15),
      hairStyle: pickFrom(hairs, seed, 16),
      hairColor: pickFrom(hairColors, seed, 17),
      camoPattern,
      gearScheme,
      top: pickFrom(tops, seed, 18),
      pants: pickFrom(pantsOpts, seed, 19),
      gloves: pickFrom(glovesOpts, seed, 20),
      boots: pickFrom(bootsOpts, seed, 21),
      headwear,
      helmet,
      balaclava,
      eyewear,
      headset: pickFrom(headsets, seed, 22),
      vest,
      chestRig,
      backpack,
      pouches: pickFrom(pouchesOpts, seed, 23),
      radio: pickFrom(['none', 'shoulder_ptt', 'prc152_whip'] as const, seed, 24),
      kneePads: pickFrom(kneeOpts, seed, 25),
      accessory: pickFrom(['none', 'tactical_watch', 'morale_patch', 'carabiner_kit'] as const, seed, 26),
    },
    weapon,
    optic,
  };
}

export function disposeObject3D(root: THREE.Object3D): void {
  const customDispose = root.userData?.disposeCustomRig as (() => void) | undefined;
  if (typeof customDispose === 'function') {
    customDispose();
    return;
  }
  root.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (m.geometry && !m.geometry.userData?.sharedResource) {
      m.geometry.dispose();
    }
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
  let effectiveWeapon: PrimaryWeaponId =
    gear?.weapon ??
    (roleId === 'granit'
      ? 'pkp'
      : roleId === 'yastreb' || roleId === 'marksman'
      ? 'svd'
      : roleId === 'sokol' || roleId === 'iskra'
      ? 'val'
      : 'ak12m');
  let effectiveOptic: OpticId = gear?.optic ?? 'holo';

  let customization: CharacterCustomization;
  if (gear?.character) {
    customization = gear.character;
  } else if (gear?.variantSeed !== undefined || !isAlly) {
    const seed =
      gear?.variantSeed ??
      Math.floor(Math.random() * 100000) + roleId.charCodeAt(0) * 37;
    const generated = generateBotCustomization(isAlly, roleId, gear?.mapId, seed, gear);
    customization = generated.customization;
    effectiveWeapon = gear?.weapon ?? generated.weapon;
    effectiveOptic = gear?.optic ?? generated.optic;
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
      helmet: mappedHelmet ? mappedHelmet.helmet : baseTemplate.helmet,
      headwear: mappedHelmet ? mappedHelmet.headwear : baseTemplate.headwear,
      vest: gear?.vest ?? baseTemplate.vest,
      backpack: gear?.backpack ?? baseTemplate.backpack,
    };
  }

  const built = buildDetailedSoldierRig({
    customization,
    weapon: effectiveWeapon,
    optic: effectiveOptic,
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
    lodDetails: built.lodDetails,
    shadowMeshes: built.shadowMeshes,
  };
}

export function animateSoldierRig(
  rig: SoldierRig,
  mode: 'idle' | 'walk' | 'run' | 'crouch' | 'downed' | 'reload' | 'interact',
  phase: number,
  aimPitch = 0,
  dt = 0.016,
  scanYaw = 0,
  motion?: SoldierRigMotion
): void {
  if (mode === 'downed') {
    rig.root.rotation.x = THREE.MathUtils.damp(rig.root.rotation.x, -Math.PI * 0.47, 8, dt);
    rig.torso.position.y = THREE.MathUtils.damp(rig.torso.position.y, 0.26, 8, dt);
    rig.torso.rotation.y = THREE.MathUtils.damp(rig.torso.rotation.y, 0, 8, dt);
    rig.torso.rotation.z = THREE.MathUtils.damp(rig.torso.rotation.z, 0.14, 6, dt);
    rig.leftLeg.rotation.x = THREE.MathUtils.damp(rig.leftLeg.rotation.x, 0.28, 7, dt);
    rig.rightLeg.rotation.x = THREE.MathUtils.damp(rig.rightLeg.rotation.x, -0.18, 7, dt);
    rig.leftLeg.rotation.z = THREE.MathUtils.damp(rig.leftLeg.rotation.z, 0.08, 7, dt);
    rig.rightLeg.rotation.z = THREE.MathUtils.damp(rig.rightLeg.rotation.z, -0.08, 7, dt);
    rig.leftKnee.rotation.x = THREE.MathUtils.damp(rig.leftKnee.rotation.x, 0.35, 7, dt);
    rig.rightKnee.rotation.x = THREE.MathUtils.damp(rig.rightKnee.rotation.x, 0.55, 7, dt);
    rig.leftArm.rotation.x = THREE.MathUtils.damp(rig.leftArm.rotation.x, -0.45, 7, dt);
    rig.rightArm.rotation.x = THREE.MathUtils.damp(rig.rightArm.rotation.x, -0.25, 7, dt);
    rig.leftElbow.rotation.x = THREE.MathUtils.damp(rig.leftElbow.rotation.x, 0.3, 7, dt);
    rig.rightElbow.rotation.x = THREE.MathUtils.damp(rig.rightElbow.rotation.x, 0.2, 7, dt);
    return;
  }

  const slopePitch = THREE.MathUtils.clamp(motion?.slopePitch ?? 0, -0.26, 0.26);
  const slopeRoll = THREE.MathUtils.clamp(motion?.slopeRoll ?? 0, -0.22, 0.22);
  rig.root.rotation.x = THREE.MathUtils.damp(rig.root.rotation.x, slopePitch, 9, dt);
  rig.root.rotation.z = THREE.MathUtils.damp(rig.root.rotation.z, slopeRoll, 9, dt);

  const turnRate = motion?.turnRate ?? 0;
  const strafeRatio = motion?.strafeRatio ?? 0;
  const hitFlinch = motion?.hitFlinch ?? 0;
  const recoil = motion?.recoil ?? 0;

  const turnTwist = THREE.MathUtils.clamp(turnRate * 0.14, -0.32, 0.32);
  const turnBank = THREE.MathUtils.clamp(-turnRate * 0.055 + strafeRatio * -0.075, -0.14, 0.14);

  if (mode === 'crouch' || mode === 'interact') {
    const breath = Math.sin(phase * 0.85) * 0.008;
    const isInteract = mode === 'interact';
    rig.torso.position.y = THREE.MathUtils.damp(rig.torso.position.y, (isInteract ? 0.52 : 0.56) + breath, 10, dt);
    rig.torso.rotation.x = THREE.MathUtils.damp(rig.torso.rotation.x, isInteract ? 0.34 : 0.16 - hitFlinch * 0.22, 10, dt);
    rig.torso.rotation.y = THREE.MathUtils.damp(rig.torso.rotation.y, turnTwist + scanYaw * 0.28 + (hitFlinch > 0 ? 0.24 : 0), 9, dt);
    rig.torso.rotation.z = THREE.MathUtils.damp(rig.torso.rotation.z, 0.05 + turnBank, 8, dt);
    rig.leftLeg.rotation.x = THREE.MathUtils.damp(rig.leftLeg.rotation.x, -0.95, 10, dt);
    rig.leftLeg.rotation.z = THREE.MathUtils.damp(rig.leftLeg.rotation.z, 0.06, 10, dt);
    rig.leftKnee.rotation.x = THREE.MathUtils.damp(rig.leftKnee.rotation.x, 1.35, 10, dt);
    rig.rightLeg.rotation.x = THREE.MathUtils.damp(rig.rightLeg.rotation.x, 0.35, 10, dt);
    rig.rightLeg.rotation.z = THREE.MathUtils.damp(rig.rightLeg.rotation.z, -0.06, 10, dt);
    rig.rightKnee.rotation.x = THREE.MathUtils.damp(rig.rightKnee.rotation.x, 0.9, 10, dt);
  } else {
    const isMoving = mode === 'walk' || mode === 'run';
    const isRun = mode === 'run';
    const bob = isRun
      ? Math.abs(Math.sin(phase)) * 0.062
      : mode === 'walk'
      ? Math.abs(Math.sin(phase)) * 0.028
      : Math.sin(phase * 0.65) * 0.009;
    rig.torso.position.y = THREE.MathUtils.damp(rig.torso.position.y, 0.9 + bob, 12, dt);

    const forwardLean = isRun ? 0.16 : mode === 'walk' ? 0.045 : mode === 'reload' ? 0.07 : 0.02;
    rig.torso.rotation.x = THREE.MathUtils.damp(
      rig.torso.rotation.x,
      forwardLean - hitFlinch * 0.25,
      10,
      dt
    );

    const gaitTwist = isMoving ? Math.sin(phase) * (isRun ? 0.095 : 0.052) : scanYaw * 0.32;
    rig.torso.rotation.y = THREE.MathUtils.damp(
      rig.torso.rotation.y,
      gaitTwist + turnTwist + (hitFlinch > 0 ? 0.22 : 0),
      10,
      dt
    );

    const gaitSway = isMoving
      ? Math.sin(phase) * (isRun ? 0.048 : 0.028)
      : Math.sin(phase * 0.32) * 0.016;
    rig.torso.rotation.z = THREE.MathUtils.damp(rig.torso.rotation.z, gaitSway + turnBank, 10, dt);

    const forwardWeight = 1 - Math.abs(strafeRatio) * 0.42;
    const swing = isRun
      ? Math.sin(phase) * 0.78 * forwardWeight
      : mode === 'walk'
      ? Math.sin(phase) * 0.46 * forwardWeight
      : Math.sin(phase * 0.35) * 0.025 + Math.abs(turnRate) * 0.06 * Math.sin(phase * 2.2);
    rig.leftLeg.rotation.x = THREE.MathUtils.damp(rig.leftLeg.rotation.x, swing, 14, dt);
    rig.rightLeg.rotation.x = THREE.MathUtils.damp(rig.rightLeg.rotation.x, -swing, 14, dt);

    const lateralStep = isMoving
      ? Math.sin(phase) * strafeRatio * 0.26
      : 0;
    rig.leftLeg.rotation.z = THREE.MathUtils.damp(rig.leftLeg.rotation.z, 0.03 + lateralStep, 12, dt);
    rig.rightLeg.rotation.z = THREE.MathUtils.damp(rig.rightLeg.rotation.z, -0.03 - lateralStep, 12, dt);

    const kneeBendL = isRun
      ? Math.max(0.08, Math.sin(phase + 0.6) * 0.88)
      : mode === 'walk'
      ? Math.max(0.05, Math.sin(phase + 0.5) * 0.48)
      : 0.05;
    const kneeBendR = isRun
      ? Math.max(0.08, Math.sin(phase + Math.PI + 0.6) * 0.88)
      : mode === 'walk'
      ? Math.max(0.05, Math.sin(phase + Math.PI + 0.5) * 0.48)
      : 0.05;
    rig.leftKnee.rotation.x = THREE.MathUtils.damp(rig.leftKnee.rotation.x, kneeBendL, 14, dt);
    rig.rightKnee.rotation.x = THREE.MathUtils.damp(rig.rightKnee.rotation.x, kneeBendR, 14, dt);
  }

  if (mode === 'reload') {
    const reloadWave = Math.sin(phase * 2.4);
    rig.rightArm.rotation.x = THREE.MathUtils.damp(rig.rightArm.rotation.x, 0.12, 12, dt);
    rig.rightArm.rotation.y = THREE.MathUtils.damp(rig.rightArm.rotation.y, 0.22, 10, dt);
    rig.rightElbow.rotation.x = THREE.MathUtils.damp(rig.rightElbow.rotation.x, -0.35, 10, dt);
    rig.leftArm.rotation.x = THREE.MathUtils.damp(rig.leftArm.rotation.x, -0.35 + reloadWave * 0.34, 14, dt);
    rig.leftArm.rotation.y = THREE.MathUtils.damp(rig.leftArm.rotation.y, -0.25, 12, dt);
    rig.leftElbow.rotation.x = THREE.MathUtils.damp(rig.leftElbow.rotation.x, -0.78 + reloadWave * 0.28, 14, dt);
    rig.head.rotation.x = THREE.MathUtils.damp(rig.head.rotation.x, 0.22, 10, dt);
    rig.head.rotation.y = THREE.MathUtils.damp(rig.head.rotation.y, -0.14, 8, dt);
    return;
  }

  if (mode === 'interact') {
    const workPulse = Math.sin(phase * 3.0) * 0.14;
    rig.rightArm.rotation.x = THREE.MathUtils.damp(rig.rightArm.rotation.x, -0.52 + workPulse, 12, dt);
    rig.leftArm.rotation.x = THREE.MathUtils.damp(rig.leftArm.rotation.x, -0.46 - workPulse, 12, dt);
    rig.rightArm.rotation.y = THREE.MathUtils.damp(rig.rightArm.rotation.y, 0.16, 10, dt);
    rig.leftArm.rotation.y = THREE.MathUtils.damp(rig.leftArm.rotation.y, -0.16, 10, dt);
    rig.rightElbow.rotation.x = THREE.MathUtils.damp(rig.rightElbow.rotation.x, -0.35, 10, dt);
    rig.leftElbow.rotation.x = THREE.MathUtils.damp(rig.leftElbow.rotation.x, -0.35, 10, dt);
    rig.head.rotation.x = THREE.MathUtils.damp(rig.head.rotation.x, 0.28, 10, dt);
    rig.head.rotation.y = THREE.MathUtils.damp(rig.head.rotation.y, scanYaw * 0.4, 8, dt);
    return;
  }

  const runSwingArm = mode === 'run' ? Math.sin(phase) * 0.12 : 0;
  const targetArmX = aimPitch * 0.65 + (mode === 'run' ? 0.32 : 0) - recoil * 0.22 + hitFlinch * 0.25;
  rig.rightArm.rotation.x = THREE.MathUtils.damp(rig.rightArm.rotation.x, targetArmX + runSwingArm, 12, dt);
  rig.leftArm.rotation.x = THREE.MathUtils.damp(rig.leftArm.rotation.x, targetArmX * 0.92 - runSwingArm, 12, dt);
  rig.rightArm.rotation.y = THREE.MathUtils.damp(rig.rightArm.rotation.y, turnTwist * 0.25, 10, dt);
  rig.leftArm.rotation.y = THREE.MathUtils.damp(rig.leftArm.rotation.y, turnTwist * 0.25, 10, dt);
  rig.rightElbow.rotation.x = THREE.MathUtils.damp(
    rig.rightElbow.rotation.x,
    (mode === 'run' ? -0.3 : 0) - recoil * 0.18,
    10,
    dt
  );
  rig.leftElbow.rotation.x = THREE.MathUtils.damp(
    rig.leftElbow.rotation.x,
    mode === 'run' ? -0.22 : 0,
    10,
    dt
  );
  rig.head.rotation.x = THREE.MathUtils.damp(rig.head.rotation.x, aimPitch * 0.55 - hitFlinch * 0.25, 12, dt);
  rig.head.rotation.y = THREE.MathUtils.damp(rig.head.rotation.y, scanYaw * 0.72 + turnTwist * 0.45, 7, dt);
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

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const prepared = parts.map((p) => {
    const g = p.index ? p.toNonIndexed() : p.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      const count = g.attributes.position.count;
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
    }
    p.dispose();
    return g;
  });
  const merged = mergeGeometries(prepared, false);
  for (let i = 0; i < prepared.length; i++) prepared[i].dispose();
  if (!merged) return new THREE.BoxGeometry(0.1, 0.1, 0.1);
  merged.computeBoundingSphere();
  return merged;
}

function warpRadialBoughs(
  geo: THREE.BufferGeometry,
  lobes: number,
  amp: number,
  phase = 0
): THREE.BufferGeometry {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r > 0.05) {
      const ang = Math.atan2(z, x);
      const wave = 1 + Math.sin(ang * lobes + phase + y * 1.4) * amp + Math.cos(ang * (lobes + 2) - y * 0.9) * (amp * 0.45);
      pos.setX(i, x * wave);
      pos.setZ(i, z * wave);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

function buildCurvedGrassTuftGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const bladeCount = 7;
  const segs = 3;
  let vertOffset = 0;

  for (let b = 0; b < bladeCount; b++) {
    const yaw = (b / bladeCount) * Math.PI * 2 + (b % 2) * 0.41;
    const radOff = 0.04 + (b % 3) * 0.045;
    const ox = Math.cos(yaw) * radOff;
    const oz = Math.sin(yaw) * radOff;
    const leanOut = 0.14 + (b % 4) * 0.065;
    const h = 0.56 + (b % 3) * 0.19 + (b % 2) * 0.08;
    const baseWidth = 0.044;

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

function buildBushSprayGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // 10 radial overlapping leafy branch cards at staggered inclinations for lush 3D volume from all angles
  for (let i = 0; i < 10; i++) {
    const yaw = (i / 10) * Math.PI * 2 + (i % 2) * 0.28;
    const tilt = 0.32 + (i % 3) * 0.24;
    const w = 1.15 + (i % 3) * 0.25;
    const h = 1.05 + (i % 2) * 0.28;
    const card = new THREE.PlaneGeometry(w, h);
    card.translate(0, h * 0.45, 0);
    card.rotateX(tilt);
    card.rotateY(yaw);
    card.translate(Math.cos(yaw) * 0.22, -0.04 + (i % 2) * 0.14, Math.sin(yaw) * 0.22);
    parts.push(card);
  }
  // 2 crossed overhead cap cards so top-down angles feel dense & natural
  for (let c = 0; c < 2; c++) {
    const cap = new THREE.PlaneGeometry(1.35, 1.35);
    cap.rotateX(Math.PI * 0.38);
    cap.rotateY(c * Math.PI * 0.5 + 0.4);
    cap.translate(0, 0.72, 0);
    parts.push(cap);
  }
  return mergeParts(parts);
}

function buildFernGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const yaw = (i / 6) * Math.PI * 2 + (i % 2) * 0.18;
    const frond = new THREE.PlaneGeometry(0.46, 0.92, 1, 2);
    const pos = frond.attributes.position as THREE.BufferAttribute;
    for (let v = 0; v < pos.count; v++) {
      const py = pos.getY(v) + 0.46; // 0..0.92
      const t = py / 0.92;
      pos.setY(v, Math.sin(t * 1.18) * 0.65);
      pos.setZ(v, t * t * 0.55);
    }
    frond.computeVertexNormals();
    frond.rotateY(yaw);
    parts.push(frond);
  }
  return mergeParts(parts);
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

export interface CullableWorldChunk {
  obj: THREE.Object3D;
  cx: number;
  cz: number;
  maxDist: number;
}

export function buildMapEnvironment(
  mapId: MapBiomeId,
  scene: THREE.Scene,
  textures: GameTextureSet,
  quality: GraphicsQuality,
  isSoftwareGl: boolean,
  ewZonesOverride?: { id: string; x: number; z: number }[],
  profileOverride?: RenderProfile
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
  cullableChunks: CullableWorldChunk[];
} {
  const profile = profileOverride ?? resolveRenderProfile(quality, isSoftwareGl);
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
    windows: [],
    containers: [],
    wallLights: [],
  };
  const lodObjects: THREE.LOD[] = [];
  const cullableChunks: CullableWorldChunk[] = [];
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
    // Painted white runway center dashes, threshold bars & concrete aircraft revetment aprons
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
    // Dispersion taxiways & earth-bermed revetments beside hangars
    for (const [rx, rz] of [[-18, -24], [-18, 24], [18, 18]]) {
      const tw = new THREE.Mesh(new THREE.BoxGeometry(14, 0.08, 9), asphaltMat);
      tw.position.set(rx, groundHeightAt(rx, rz, mapId) + 0.03, rz);
      tw.receiveShadow = true;
      worldGroup.add(tw);
    }
  }

  if (mapId === 'ruined_city') {
    // Cross-boulevard intersecting main avenue at z = 4
    const crossRoad = new THREE.Mesh(new THREE.BoxGeometry(96, 0.14, 8.2), asphaltMat);
    crossRoad.position.set(0, groundHeightAt(0, 4, mapId) + 0.05, 4);
    crossRoad.receiveShadow = true;
    worldGroup.add(crossRoad);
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
    // Timber mooring bollards along quay & pier
    const bollardGeo = new THREE.CylinderGeometry(0.22, 0.26, 0.75, 8);
    for (const [bx, bz] of [[-24, 81], [-12, 81], [12, 81], [24, 81], [-5.8, 92], [5.8, 92], [-5.8, 105], [5.8, 105]]) {
      const bol = new THREE.Mesh(bollardGeo, steelMat);
      bol.position.set(bx, bz > 82 ? 1.65 : 1.48, bz);
      bol.castShadow = true;
      worldGroup.add(bol);
    }
  }

  if (mapId === 'rail_station') {
    // Crushed stone gravel ballast embankments + elevated station passenger platform
    for (const trackX of [6, 13]) {
      const ballast = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.24, 248), gravelMat);
      ballast.position.set(trackX, 1.02, 0);
      ballast.receiveShadow = true;
      worldGroup.add(ballast);
    }
    const platform = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.7, 46), concreteMat);
    platform.position.set(-1.5, 1.35, -8);
    platform.castShadow = true;
    platform.receiveShadow = true;
    worldGroup.add(platform);
    collisions.floors.push({
      minX: -4.9,
      maxX: 1.9,
      minZ: -31,
      maxZ: 15,
      yStart: 1.7,
      yEnd: 1.7,
      surface: 'concrete',
    });

    const tieGeo = new THREE.BoxGeometry(2.4, 0.12, 0.28);
    const tieMatrices: THREE.Matrix4[] = [];
    const tmpDummy = new THREE.Object3D();
    for (const trackX of [6, 13]) {
      for (let rz = -124; rz <= 124; rz += 2.2) {
        const gy = groundHeightAt(trackX, rz, mapId);
        tmpDummy.position.set(trackX, gy + 0.08, rz);
        tmpDummy.rotation.set(0, 0, 0);
        tmpDummy.scale.set(1, 1, 1);
        tmpDummy.updateMatrix();
        tieMatrices.push(tmpDummy.matrix.clone());
      }
      for (const railOff of [-0.75, 0.75]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.16, 250), steelMat);
        rail.position.set(trackX + railOff, 1.2, 0);
        worldGroup.add(rail);
      }
    }
    const tieInst = new THREE.InstancedMesh(tieGeo, woodMat, tieMatrices.length);
    for (let i = 0; i < tieMatrices.length; i++) tieInst.setMatrixAt(i, tieMatrices[i]);
    tieInst.instanceMatrix.needsUpdate = true;
    tieInst.computeBoundingSphere();
    worldGroup.add(tieInst);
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
    const isBrook = mapId === 'forest_frontier';
    const streamPts: THREE.Vector3[] = [];
    for (let x = -175; x <= 175; x += 10) {
      streamPts.push(
        new THREE.Vector3(
          x,
          mapId === 'river_kpp' ? -0.45 : isBrook ? -0.32 : -0.35,
          riverCenterZ(x, mapId)
        )
      );
    }
    const streamCurve = new THREE.CatmullRomCurve3(streamPts);
    const streamGeo = new THREE.TubeGeometry(
      streamCurve,
      64,
      mapId === 'river_kpp' ? 4.3 : isBrook ? 2.1 : 3.1,
      6,
      false
    );
    streamGeo.scale(1, 0.12, 1);
    const streamMat = new THREE.MeshStandardMaterial({
      color: isBrook ? 0x26433e : 0x253e43,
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
    streamMesh.position.y = isBrook ? -0.24 : -0.32;
    worldGroup.add(streamMesh);

    // Main Road Bridge
    const bridgeZ = riverCenterZ(roadCenterX(0, mapId), mapId);
    const bridgeX = roadCenterX(bridgeZ, mapId);
    const bridgeY =
      Math.max(groundHeightAt(bridgeX, bridgeZ - 6.5, mapId), groundHeightAt(bridgeX, bridgeZ + 6.5, mapId)) +
      0.16;
    const bridgeSpan = isBrook ? 9.8 : 14.4;
    const bridgeGroup = new THREE.Group();
    bridgeGroup.position.set(bridgeX, bridgeY, bridgeZ);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.36, bridgeSpan), woodMat);
    deck.castShadow = true;
    deck.receiveShadow = true;
    bridgeGroup.add(deck);

    if (isBrook) {
      // Timber log pilings, stringer beams & rural post-and-rail guardrails
      for (const sx of [-3.35, 3.35]) {
        const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, bridgeSpan), woodMat);
        topRail.position.set(sx, 0.95, 0);
        topRail.castShadow = true;
        const midRail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, bridgeSpan), woodMat);
        midRail.position.set(sx, 0.52, 0);
        bridgeGroup.add(topRail, midRail);
        collisions.occluders.push(topRail);
        for (const pz of [-bridgeSpan * 0.44, -bridgeSpan * 0.15, bridgeSpan * 0.15, bridgeSpan * 0.44]) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 2.2, 6), woodMat);
          post.position.set(sx, 0.08, pz);
          post.castShadow = true;
          bridgeGroup.add(post);
        }
      }
      for (const bx of [-2.4, 0, 2.4]) {
        const stringer = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, bridgeSpan + 0.6), woodMat);
        stringer.position.set(bx, -0.32, 0);
        bridgeGroup.add(stringer);
      }
    } else {
      const railL = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.92, bridgeSpan), concreteMat);
      railL.position.set(-3.4, 0.55, 0);
      const railR = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.92, bridgeSpan), concreteMat);
      railR.position.set(3.4, 0.55, 0);
      bridgeGroup.add(railL, railR);
      collisions.occluders.push(railL, railR);
    }

    worldGroup.add(bridgeGroup);
    collisions.floors.push({
      minX: bridgeX - 3.3,
      maxX: bridgeX + 3.3,
      minZ: bridgeZ - bridgeSpan * 0.5,
      maxZ: bridgeZ + bridgeSpan * 0.5,
      yStart: bridgeY + 0.18,
      yEnd: bridgeY + 0.18,
      surface: 'wood',
    });

    if (isBrook) {
      // Western Ravine Fallen-Log Footbridge at x = -22 + Eastern Stony Ford stepping rocks at x = 26.5
      const fbX = -22;
      const fbZ = riverCenterZ(fbX, mapId);
      const fbY =
        Math.max(groundHeightAt(fbX, fbZ - 4.2, mapId), groundHeightAt(fbX, fbZ + 4.2, mapId)) + 0.1;
      const fbDeck = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 8.2, 8), woodMat);
      fbDeck.rotation.x = Math.PI / 2;
      fbDeck.scale.set(1.6, 1.0, 0.55);
      fbDeck.position.set(fbX, fbY, fbZ);
      fbDeck.castShadow = true;
      fbDeck.receiveShadow = true;
      worldGroup.add(fbDeck);
      collisions.floors.push({
        minX: fbX - 0.85,
        maxX: fbX + 0.85,
        minZ: fbZ - 4.1,
        maxZ: fbZ + 4.1,
        yStart: fbY + 0.24,
        yEnd: fbY + 0.24,
        surface: 'wood',
      });

      const fordCenterZ = riverCenterZ(26.5, mapId);
      for (let r = 0; r < 10; r++) {
        const fx = 23 + seeded(r * 17 + 3) * 7.5;
        const fz = fordCenterZ + (seeded(r * 23 + 5) - 0.5) * 4.2;
        const fy = groundHeightAt(fx, fz, mapId);
        const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.45 + seeded(r * 7) * 0.35, 0), rockMat);
        stone.position.set(fx, fy + 0.08, fz);
        stone.scale.set(1.3, 0.45, 1.1);
        worldGroup.add(stone);
      }
    }

    if (mapId === 'river_kpp' || mapId === 'rural_village') {
      const wbX = mapId === 'river_kpp' ? -16 : -24;
      const wbZ = riverCenterZ(wbX, mapId);
      const wbSpan = mapId === 'river_kpp' ? 13.5 : 9.8;
      const wbWidth = mapId === 'river_kpp' ? 3.4 : 2.5;
      const wbY = Math.max(groundHeightAt(wbX, wbZ - 5.5, mapId), groundHeightAt(wbX, wbZ + 5.5, mapId)) + 0.12;
      const wbGroup = new THREE.Group();
      wbGroup.position.set(wbX, wbY, wbZ);
      const wbDeck = new THREE.Mesh(new THREE.BoxGeometry(wbWidth, 0.3, wbSpan), woodMat);
      wbDeck.castShadow = true;
      wbDeck.receiveShadow = true;
      wbGroup.add(wbDeck);
      for (const sx of [-(wbWidth * 0.5 - 0.15), wbWidth * 0.5 - 0.15]) {
        const postF = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.95, wbSpan), woodMat);
        postF.position.set(sx, 0.52, 0);
        wbGroup.add(postF);
      }
      worldGroup.add(wbGroup);
      collisions.floors.push({
        minX: wbX - wbWidth * 0.46,
        maxX: wbX + wbWidth * 0.46,
        minZ: wbZ - wbSpan * 0.5,
        maxZ: wbZ + wbSpan * 0.5,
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

  // --- 2. FOREST BELTS, SECTOR-CHUNKED MULTI-SPECIES TREES, FALLEN LOGS & REACTIVE FOLIAGE ---
  type TreeSpecies = 'pine' | 'spruce' | 'birch' | 'oak' | 'damaged';
  interface PlacedTree {
    x: number;
    z: number;
    scale: number;
    species: TreeSpecies;
    dryTone: boolean;
    seedIdx: number;
  }
  const treePositions: PlacedTree[] = [];
  const baseTreeTarget =
    mapId === 'forest_frontier'
      ? 920
      : mapId === 'farmlands' || mapId === 'rural_village' || mapId === 'river_kpp'
      ? 620
      : mapId === 'ruined_city' || mapId === 'abandoned_airfield' || mapId === 'coastal_port'
      ? 230
      : 540;
  const treeTarget = Math.max(80, Math.round(baseTreeTarget * profile.foliageDensityScale));

  let attempt = 0;
  while (treePositions.length < treeTarget && attempt < 11500) {
    attempt++;
    const rx = (seeded(attempt * 3 + 1) - 0.5) * 314;
    const rz = (seeded(attempt * 3 + 2) - 0.5) * 314;

    if (distanceToRoad(rx, rz, mapId) < 8.6) continue;
    if (distanceToSideTrack(rx, rz, mapId) < 4.4) continue;
    if (distanceToRiver(rx, rz, mapId) < (mapId === 'forest_frontier' ? 4.8 : 6.8)) continue;
    if (getPondProximityAt(rx, rz, mapId).normDist < 1.24) continue;
    if (hasHarborWater(mapId) && rz > 76) continue;
    if (nearBuilding(rx, rz, 5.4)) continue;
    if (mapId === 'forest_frontier') {
      if (Math.hypot(rx + 12, rz + 112) < 10) continue; // player spawn clearing
      if (Math.abs(rx - powerlineCenterX(rz, mapId)) < 9.5) continue; // clear ЛЭП corridor
      if (rx > 10 && rx < 36 && rz > -14 && rz < 24) continue; // farm courtyard
    }
    if (mapId === 'alpine_base' && rz > -36 && rz < 92 && Math.abs(rx) < 52) continue;
    if (mapId === 'ruined_city' && rz > -85 && rz < 92 && Math.abs(rx) < 50) continue;
    if (mapId === 'industrial_zone' && rz > -70 && rz < 86 && Math.abs(rx) < 50) continue;
    if (mapId === 'abandoned_airfield' && rz > -115 && rz < 115 && Math.abs(rx) < 54) continue;
    if (mapId === 'coastal_port' && rz > -60 && Math.abs(rx) < 56) continue;
    if (mapId === 'rail_station' && rx > -8 && rx < 36 && Math.abs(rz) < 105) continue;

    const belt = getForestBeltInfoAt(rx, rz, mapId);
    const acceptChance =
      mapId === 'forest_frontier'
        ? belt.intensity > 0.14
          ? belt.intensity * 0.94 + 0.06
          : 0.035 // sparse natural solitary oaks/pines in open fields
        : mapId === 'farmlands' || mapId === 'rural_village'
        ? belt.intensity * 0.96 + 0.04
        : belt.intensity * 0.82 + (Math.abs(rx) > 54 ? 0.14 : 0.02);

    if (seeded(attempt * 7 + 19) > acceptChance) continue;

    const spRand = seeded(attempt * 11 + 5);
    let species: TreeSpecies;
    if (isSnowMap) {
      species = spRand < 0.08 ? 'damaged' : spRand > 0.34 ? 'spruce' : 'pine';
    } else if (belt.intensity <= 0.14) {
      // Solitary field edge oaks & birches
      species = spRand < 0.55 ? 'oak' : spRand < 0.88 ? 'birch' : 'pine';
    } else if (belt.style === 'conifer') {
      species =
        spRand < 0.08 ? 'damaged' : spRand < 0.48 ? 'pine' : spRand < 0.86 ? 'spruce' : spRand < 0.94 ? 'oak' : 'birch';
    } else if (belt.style === 'birch') {
      species = spRand < 0.07 ? 'damaged' : spRand < 0.66 ? 'birch' : spRand < 0.86 ? 'oak' : 'pine';
    } else if (belt.style === 'dry') {
      species = spRand < 0.24 ? 'damaged' : spRand < 0.62 ? 'birch' : 'pine';
    } else {
      species =
        spRand < 0.08 ? 'damaged' : spRand < 0.36 ? 'pine' : spRand < 0.58 ? 'spruce' : spRand < 0.8 ? 'birch' : 'oak';
    }

    treePositions.push({
      x: rx,
      z: rz,
      scale: 0.68 + seeded(attempt * 5 + 3) * 1.12,
      species,
      dryTone: belt.style === 'dry' || seeded(attempt * 13 + 9) < 0.14,
      seedIdx: treePositions.length,
    });
  }

  // Gnarled 5-rib exposed buttress roots (no flat cone!)
  const rootParts: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(0.32, 0.52, 0.82, 7).translate(0, 0.36, 0)];
  for (let r = 0; r < 5; r++) {
    const ra = (r / 5) * Math.PI * 2 + 0.2;
    const rib = new THREE.CylinderGeometry(0.06, 0.16, 1.05, 5);
    rib.rotateZ(1.08);
    rib.rotateY(ra);
    rib.translate(Math.cos(ra) * 0.42, 0.14, Math.sin(ra) * 0.42);
    rootParts.push(rib);
  }
  const rootFlareGeo = mergeParts(rootParts);

  // Scots Pine composite bare lower trunk + upper fork boughs + uneven tufted canopy
  const pineTrunkParts: THREE.BufferGeometry[] = [
    new THREE.CylinderGeometry(0.17, 0.38, 7.6, 7).translate(0, 3.8, 0),
  ];
  for (let b = 0; b < 3; b++) {
    const ba = (b / 3) * Math.PI * 2 + 0.5;
    const limb = new THREE.CylinderGeometry(0.06, 0.12, 2.3, 5);
    limb.rotateZ(-0.78);
    limb.rotateY(ba);
    limb.translate(Math.cos(ba) * 0.72, 6.2 + b * 0.45, Math.sin(ba) * 0.72);
    pineTrunkParts.push(limb);
  }
  const pineTrunkGeo = mergeParts(pineTrunkParts);

  const pineCrownParts: THREE.BufferGeometry[] = [];
  const pinePadSpecs: [number, number, number, number, number][] = [
    [0, 8.2, 0, 2.25, 1.1],
    [1.15, 7.3, 0.55, 1.65, 0.88],
    [-1.05, 7.7, -0.65, 1.75, 0.92],
    [0.35, 6.6, -1.1, 1.45, 0.82],
  ];
  for (let p = 0; p < pinePadSpecs.length; p++) {
    const [px, py, pz, pr, sy] = pinePadSpecs[p];
    const tuft = warpRadialBoughs(new THREE.DodecahedronGeometry(pr, 1), 5, 0.22, p * 1.4);
    tuft.scale(1.15, sy * 0.62, 1.05);
    tuft.translate(px, py, pz);
    pineCrownParts.push(tuft);
  }
  const pineCrownGeo = mergeParts(pineCrownParts);

  // Norway Spruce multi-tiered irregular sagging skirted boughs
  const trunkGeo = new THREE.CylinderGeometry(0.12, 0.42, 8.6, 7).translate(0, 4.3, 0);
  const spruceBodyParts: THREE.BufferGeometry[] = [];
  const tierSpecs: [number, number, number][] = [
    [2.75, 2.8, 3.1],
    [2.32, 2.7, 4.65],
    [1.88, 2.55, 6.2],
    [1.45, 2.4, 7.65],
  ];
  for (let t = 0; t < tierSpecs.length; t++) {
    const [rad, ht, ty] = tierSpecs[t];
    const cone = warpRadialBoughs(new THREE.ConeGeometry(rad, ht, 10, 2), 6, 0.24, t * 0.9);
    cone.translate(0, ty, 0);
    spruceBodyParts.push(cone);
  }
  const spruceBodyGeo = mergeParts(spruceBodyParts);
  const spruceTopGeo = warpRadialBoughs(
    new THREE.ConeGeometry(1.02, 2.8, 8).translate(0, 9.25, 0),
    5,
    0.2,
    2.1
  );

  // Silver Birch curved forked twin-stem + dappled outer leaf sprays
  const birchStem1 = new THREE.CylinderGeometry(0.08, 0.28, 7.1, 7).translate(0, 3.55, 0);
  const birchStem2 = new THREE.CylinderGeometry(0.05, 0.14, 4.2, 6);
  birchStem2.rotateZ(-0.34);
  birchStem2.translate(0.55, 4.75, 0.15);
  const birchStem3 = new THREE.CylinderGeometry(0.04, 0.11, 3.1, 5);
  birchStem3.rotateZ(0.38);
  birchStem3.rotateY(1.2);
  birchStem3.translate(-0.42, 5.1, -0.35);
  const birchTrunkGeo = mergeParts([birchStem1, birchStem2, birchStem3]);

  const birchCrownParts: THREE.BufferGeometry[] = [];
  const birchClusterPos: [number, number, number, number][] = [
    [0, 6.9, 0, 1.55],
    [0.95, 5.9, 0.35, 1.25],
    [-0.85, 6.1, -0.4, 1.2],
    [0.25, 7.6, -0.5, 1.1],
    [-0.45, 5.1, 0.65, 1.0],
  ];
  for (let c = 0; c < birchClusterPos.length; c++) {
    const [bx, by, bz, br] = birchClusterPos[c];
    const cl = warpRadialBoughs(new THREE.IcosahedronGeometry(br, 1), 4, 0.22, c * 1.1);
    cl.scale(1.05, 0.88, 1.05);
    cl.translate(bx, by, bz);
    birchCrownParts.push(cl);
  }
  const birchCrownGeo = mergeParts(birchCrownParts);

  // Broadleaf Oak gnarled branching trunk + spreading canopy
  const oakStem = new THREE.CylinderGeometry(0.28, 0.56, 4.6, 8).translate(0, 2.3, 0);
  const oakLimbs: THREE.BufferGeometry[] = [oakStem];
  for (let l = 0; l < 4; l++) {
    const la = (l / 4) * Math.PI * 2 + 0.35;
    const limb = new THREE.CylinderGeometry(0.11, 0.22, 3.2, 6);
    limb.rotateZ(-0.68);
    limb.rotateY(la);
    limb.translate(Math.cos(la) * 0.95, 4.4 + (l % 2) * 0.4, Math.sin(la) * 0.95);
    oakLimbs.push(limb);
  }
  const oakTrunkGeo = mergeParts(oakLimbs);

  const oakCrownParts: THREE.BufferGeometry[] = [];
  const oakSpecs: [number, number, number, number][] = [
    [0, 6.6, 0, 2.45],
    [1.65, 5.7, 0.6, 1.85],
    [-1.55, 5.85, -0.55, 1.9],
    [0.45, 5.5, -1.6, 1.75],
    [-0.5, 6.1, 1.55, 1.7],
  ];
  for (let c = 0; c < oakSpecs.length; c++) {
    const [ox, oy, oz, orad] = oakSpecs[c];
    const lobe = warpRadialBoughs(new THREE.DodecahedronGeometry(orad, 1), 5, 0.24, c * 1.7);
    lobe.scale(1.12, 0.78, 1.08);
    lobe.translate(ox, oy, oz);
    oakCrownParts.push(lobe);
  }
  const oakCrownGeo = mergeParts(oakCrownParts);

  // Dead / Splintered Snag with broken branch stubs
  const dmgMain = new THREE.CylinderGeometry(0.18, 0.44, 3.8, 6).translate(0, 1.9, 0);
  const dmgStub1 = new THREE.CylinderGeometry(0.05, 0.12, 1.4, 5);
  dmgStub1.rotateZ(-0.82);
  dmgStub1.translate(0.5, 2.75, 0.12);
  const dmgStub2 = new THREE.CylinderGeometry(0.04, 0.1, 1.1, 5);
  dmgStub2.rotateZ(0.75);
  dmgStub2.rotateY(1.1);
  dmgStub2.translate(-0.38, 2.15, -0.25);
  const damagedTrunkGeo = mergeParts([dmgMain, dmgStub1, dmgStub2]);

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
  const oakTrunkMat = new THREE.MeshStandardMaterial({
    map: textures.oakBark,
    normalMap: textures.barkNormal,
    roughness: 0.94,
    metalness: 0.02,
  });

  const foliageMat = new THREE.MeshStandardMaterial({
    map: textures.foliage,
    color: isSnowMap ? 0x6f857a : 0xffffff,
    roughness: 0.86,
    metalness: 0.02,
  });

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
    map: textures.leafCluster,
    alphaTest: 0.34,
    side: THREE.DoubleSide,
    color: isSnowMap ? 0x6b7c70 : 0xffffff,
    roughness: 0.86,
    metalness: 0.02,
  });
  injectReactiveSway(bushMaterial, 1.25, 0.72);

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  // Group trees into 3x3 spatial sectors with ZERO dummy 0.001 instances
  const TREE_GRID = 3;
  const TREE_CELL = 110;
  interface TreeSectorBucket {
    pines: PlacedTree[];
    spruces: PlacedTree[];
    birches: PlacedTree[];
    oaks: PlacedTree[];
    damaged: PlacedTree[];
    roots: PlacedTree[];
  }
  const treeSectors = new Map<string, TreeSectorBucket>();
  for (let i = 0; i < treePositions.length; i++) {
    const t = treePositions[i];
    const gx = Math.max(0, Math.min(TREE_GRID - 1, Math.floor((t.x + 165) / TREE_CELL)));
    const gz = Math.max(0, Math.min(TREE_GRID - 1, Math.floor((t.z + 165) / TREE_CELL)));
    const key = `${gx},${gz}`;
    let bucket = treeSectors.get(key);
    if (!bucket) {
      bucket = { pines: [], spruces: [], birches: [], oaks: [], damaged: [], roots: [] };
      treeSectors.set(key, bucket);
    }
    bucket.roots.push(t);
    if (t.species === 'damaged') bucket.damaged.push(t);
    else if (t.species === 'birch') bucket.birches.push(t);
    else if (t.species === 'oak') bucket.oaks.push(t);
    else if (t.species === 'spruce') bucket.spruces.push(t);
    else bucket.pines.push(t);

    if (Math.abs(t.x) < 152 && Math.abs(t.z) < 152) {
      collisions.cylinders.push({ x: t.x, z: t.z, radius: (t.species === 'oak' ? 0.56 : 0.42) * t.scale });
      if (i % 4 === 0) collisions.covers.push({ x: t.x, z: t.z, radius: 1.65 });
    }
  }

  const finalizeInst = (inst: THREE.InstancedMesh, castShadow: boolean, receiveShadow = false) => {
    inst.castShadow = castShadow;
    inst.receiveShadow = receiveShadow;
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    worldGroup.add(inst);
  };

  treeSectors.forEach((bucket) => {
    if (bucket.roots.length > 0) {
      const rootInst = new THREE.InstancedMesh(rootFlareGeo, trunkMat, bucket.roots.length);
      for (let i = 0; i < bucket.roots.length; i++) {
        const t = bucket.roots[i];
        const k = t.seedIdx;
        const gy = groundHeightAt(t.x, t.z, mapId);
        const ry = seeded(k * 13) * Math.PI * 2;
        const sy = t.scale * (0.86 + seeded(k * 17) * 0.34);
        dummy.position.set(t.x, gy - 0.14, t.z);
        dummy.rotation.set(
          t.species === 'damaged' ? (seeded(k * 5) - 0.5) * 0.16 : (seeded(k * 3) - 0.5) * 0.05,
          ry,
          t.species === 'damaged' ? (seeded(k * 7) - 0.5) * 0.16 : (seeded(k * 9) - 0.5) * 0.05
        );
        dummy.scale.set(t.scale, sy, t.scale);
        dummy.updateMatrix();
        rootInst.setMatrixAt(i, dummy.matrix);
      }
      finalizeInst(rootInst, false, true);
    }

    if (bucket.damaged.length > 0) {
      const dmgInst = new THREE.InstancedMesh(damagedTrunkGeo, trunkMat, bucket.damaged.length);
      for (let i = 0; i < bucket.damaged.length; i++) {
        const t = bucket.damaged[i];
        const k = t.seedIdx;
        const gy = groundHeightAt(t.x, t.z, mapId);
        dummy.position.set(t.x, gy - 0.14, t.z);
        dummy.rotation.set((seeded(k * 5) - 0.5) * 0.18, seeded(k * 13) * Math.PI * 2, (seeded(k * 7) - 0.5) * 0.18);
        dummy.scale.set(t.scale * 0.92, t.scale * (0.65 + seeded(k * 29) * 0.55), t.scale * 0.92);
        dummy.updateMatrix();
        dmgInst.setMatrixAt(i, dummy.matrix);
        tint.setHSL(0.07, 0.15, 0.24 + seeded(k * 23) * 0.12);
        dmgInst.setColorAt(i, tint);
      }
      finalizeInst(dmgInst, profile.shadowsEnabled);
    }

    if (bucket.birches.length > 0) {
      const bTrunk = new THREE.InstancedMesh(birchTrunkGeo, birchTrunkMat, bucket.birches.length);
      const bCrown = new THREE.InstancedMesh(birchCrownGeo, foliageMat, bucket.birches.length);
      for (let i = 0; i < bucket.birches.length; i++) {
        const t = bucket.birches[i];
        const k = t.seedIdx;
        const gy = groundHeightAt(t.x, t.z, mapId);
        const ry = seeded(k * 13) * Math.PI * 2;
        const sy = t.scale * (0.86 + seeded(k * 17) * 0.34);
        dummy.position.set(t.x, gy - 0.14, t.z);
        dummy.rotation.set((seeded(k * 3) - 0.5) * 0.07, ry, (seeded(k * 5) - 0.5) * 0.07);
        dummy.scale.set(t.scale, sy, t.scale);
        dummy.updateMatrix();
        bTrunk.setMatrixAt(i, dummy.matrix);
        bCrown.setMatrixAt(i, dummy.matrix);

        if (t.dryTone) tint.setHSL(0.11 + seeded(k * 19) * 0.04, 0.48, 0.4 + seeded(k * 23) * 0.16);
        else tint.setHSL(0.24 + seeded(k * 19) * 0.05, 0.38, 0.38 + seeded(k * 23) * 0.2);
        bCrown.setColorAt(i, tint);
      }
      finalizeInst(bTrunk, profile.shadowsEnabled);
      finalizeInst(bCrown, profile.shadowsEnabled);
    }

    if (bucket.oaks.length > 0) {
      const oTrunk = new THREE.InstancedMesh(oakTrunkGeo, oakTrunkMat, bucket.oaks.length);
      const oCrown = new THREE.InstancedMesh(oakCrownGeo, foliageMat, bucket.oaks.length);
      for (let i = 0; i < bucket.oaks.length; i++) {
        const t = bucket.oaks[i];
        const k = t.seedIdx;
        const gy = groundHeightAt(t.x, t.z, mapId);
        const ry = seeded(k * 13) * Math.PI * 2;
        const sy = t.scale * (0.88 + seeded(k * 17) * 0.28);
        dummy.position.set(t.x, gy - 0.14, t.z);
        dummy.rotation.set((seeded(k * 3) - 0.5) * 0.05, ry, (seeded(k * 5) - 0.5) * 0.05);
        dummy.scale.set(t.scale * 1.06, sy, t.scale * 1.06);
        dummy.updateMatrix();
        oTrunk.setMatrixAt(i, dummy.matrix);
        oCrown.setMatrixAt(i, dummy.matrix);

        if (t.dryTone) tint.setHSL(0.09 + seeded(k * 19) * 0.04, 0.42, 0.34 + seeded(k * 23) * 0.14);
        else tint.setHSL(0.27 + seeded(k * 19) * 0.05, 0.34, 0.28 + seeded(k * 23) * 0.18);
        oCrown.setColorAt(i, tint);
      }
      finalizeInst(oTrunk, profile.shadowsEnabled, true);
      finalizeInst(oCrown, profile.shadowsEnabled);
    }

    if (bucket.pines.length > 0) {
      const pTrunk = new THREE.InstancedMesh(pineTrunkGeo, trunkMat, bucket.pines.length);
      const pCrown = new THREE.InstancedMesh(pineCrownGeo, foliageMat, bucket.pines.length);
      for (let i = 0; i < bucket.pines.length; i++) {
        const t = bucket.pines[i];
        const k = t.seedIdx;
        const gy = groundHeightAt(t.x, t.z, mapId);
        const ry = seeded(k * 13) * Math.PI * 2;
        const sy = t.scale * (0.9 + seeded(k * 17) * 0.36);
        dummy.position.set(t.x, gy - 0.14, t.z);
        dummy.rotation.set((seeded(k * 3) - 0.5) * 0.06, ry, (seeded(k * 5) - 0.5) * 0.06);
        dummy.scale.set(t.scale * 0.96, sy, t.scale * 0.96);
        dummy.updateMatrix();
        pTrunk.setMatrixAt(i, dummy.matrix);
        pCrown.setMatrixAt(i, dummy.matrix);

        if (t.dryTone && !isSnowMap) {
          tint.setHSL(0.17 + seeded(k * 19) * 0.04, 0.28, 0.28 + seeded(k * 23) * 0.14);
        } else {
          tint.setHSL(0.27 + seeded(k * 19) * 0.04, isSnowMap ? 0.18 : 0.3, 0.28 + seeded(k * 23) * 0.16);
        }
        pCrown.setColorAt(i, tint);
      }
      finalizeInst(pTrunk, profile.shadowsEnabled, true);
      finalizeInst(pCrown, profile.shadowsEnabled);
    }

    if (bucket.spruces.length > 0) {
      const sTrunk = new THREE.InstancedMesh(trunkGeo, trunkMat, bucket.spruces.length);
      const sBody = new THREE.InstancedMesh(spruceBodyGeo, foliageMat, bucket.spruces.length);
      const sTop = new THREE.InstancedMesh(spruceTopGeo, foliageMat, bucket.spruces.length);
      const sSnow = isSnowMap
        ? new THREE.InstancedMesh(spruceTopGeo, snowCapMat, bucket.spruces.length)
        : null;
      for (let i = 0; i < bucket.spruces.length; i++) {
        const t = bucket.spruces[i];
        const k = t.seedIdx;
        const gy = groundHeightAt(t.x, t.z, mapId);
        const ry = seeded(k * 13) * Math.PI * 2;
        const sy = t.scale * (0.86 + seeded(k * 17) * 0.34);
        dummy.position.set(t.x, gy - 0.14, t.z);
        dummy.rotation.set((seeded(k * 3) - 0.5) * 0.04, ry, (seeded(k * 5) - 0.5) * 0.04);
        dummy.scale.set(t.scale, sy, t.scale);
        dummy.updateMatrix();
        sTrunk.setMatrixAt(i, dummy.matrix);
        sBody.setMatrixAt(i, dummy.matrix);
        sTop.setMatrixAt(i, dummy.matrix);
        if (sSnow) {
          dummy.position.set(t.x, gy + 0.06, t.z);
          dummy.scale.set(t.scale * 1.04, sy * 0.92, t.scale * 1.04);
          dummy.updateMatrix();
          sSnow.setMatrixAt(i, dummy.matrix);
        }
        if (t.dryTone && !isSnowMap) {
          tint.setHSL(0.18 + seeded(k * 19) * 0.05, 0.26, 0.25 + seeded(k * 23) * 0.12);
        } else {
          tint.setHSL(0.28 + seeded(k * 19) * 0.05, isSnowMap ? 0.18 : 0.32, 0.24 + seeded(k * 23) * 0.16);
        }
        sBody.setColorAt(i, tint);
        sTop.setColorAt(i, tint);
      }
      finalizeInst(sTrunk, profile.shadowsEnabled, true);
      finalizeInst(sBody, profile.shadowsEnabled);
      finalizeInst(sTop, false);
      if (sSnow) finalizeInst(sSnow, false);
    }
  });

  // Forest-floor fallen leaves & pine needles carpet patches under trees & belts
  if (!isSnowMap) {
    const litterTarget = Math.max(40, Math.round((mapId === 'forest_frontier' ? 280 : 150) * profile.foliageDensityScale));
    const litterMats: THREE.Matrix4[] = [];
    for (let i = 0; i < litterTarget; i++) {
      const lx = (seeded(i * 181 + 3) - 0.5) * 260;
      const lz = (seeded(i * 191 + 7) - 0.5) * 260;
      const belt = getForestBeltInfoAt(lx, lz, mapId);
      if (
        belt.intensity < 0.2 ||
        distanceToRoad(lx, lz, mapId) < 5.5 ||
        distanceToSideTrack(lx, lz, mapId) < 2.6 ||
        distanceToRiver(lx, lz, mapId) < 4.5 ||
        getPondProximityAt(lx, lz, mapId).normDist < 1.1
      ) {
        continue;
      }
      const gy = groundHeightAt(lx, lz, mapId);
      dummy.position.set(lx, gy + 0.035, lz);
      dummy.rotation.set(0, seeded(i * 53) * Math.PI * 2, 0);
      const ls = 1.1 + seeded(i * 59) * 1.45;
      dummy.scale.set(ls, 1, ls);
      dummy.updateMatrix();
      litterMats.push(dummy.matrix.clone());
    }
    if (litterMats.length > 0) {
      const litterGeo = new THREE.PlaneGeometry(3.4, 3.4);
      litterGeo.rotateX(-Math.PI / 2);
      const litterMat = new THREE.MeshStandardMaterial({
        map: textures.leafLitter,
        transparent: true,
        alphaTest: 0.06,
        depthWrite: false,
        roughness: 0.96,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      });
      const litterInst = new THREE.InstancedMesh(litterGeo, litterMat, litterMats.length);
      for (let i = 0; i < litterMats.length; i++) litterInst.setMatrixAt(i, litterMats[i]);
      finalizeInst(litterInst, false, true);
      cullableChunks.push({ obj: litterInst, cx: 0, cz: 0, maxDist: profile.bushDrawDist + 145 });
    }
  }

  // Fallen mossy logs with broken branch stubs & stumps inside forest belts (instanced!)
  if (
    mapId === 'forest_frontier' ||
    mapId === 'rural_village' ||
    mapId === 'farmlands' ||
    mapId === 'river_kpp' ||
    mapId === 'rail_station' ||
    mapId === 'mountain_ridge' ||
    mapId === 'coastal_port'
  ) {
    const logMatrices: THREE.Matrix4[] = [];
    const stumpMatrices: THREE.Matrix4[] = [];
    for (let i = 0; i < 84 && logMatrices.length < 34; i++) {
      const lx = (seeded(i * 97 + 1) - 0.5) * 240;
      const lz = (seeded(i * 101 + 3) - 0.5) * 240;
      const belt = getForestBeltInfoAt(lx, lz, mapId);
      if (belt.intensity < 0.16) continue;
      if (
        distanceToRoad(lx, lz, mapId) < 7.5 ||
        distanceToSideTrack(lx, lz, mapId) < 4.5 ||
        distanceToRiver(lx, lz, mapId) < 5.5 ||
        getPondProximityAt(lx, lz, mapId).normDist < 1.25 ||
        nearBuilding(lx, lz, 4.5)
      ) {
        continue;
      }
      const ly = groundHeightAt(lx, lz, mapId);
      const rot = seeded(i * 103) * Math.PI;
      dummy.position.set(lx, ly + 0.2, lz);
      dummy.rotation.set(Math.PI / 2, 0, rot);
      const ls = 0.88 + seeded(i * 19) * 0.42;
      dummy.scale.set(1, ls, 1);
      dummy.updateMatrix();
      logMatrices.push(dummy.matrix.clone());
      collisions.covers.push({ x: lx, z: lz, radius: 1.55 });

      // Matching weathered tree stump next to every other fallen log
      if (i % 2 === 0) {
        const sx = lx + Math.cos(rot) * 2.8;
        const sz = lz + Math.sin(rot) * 2.8;
        const sy = groundHeightAt(sx, sz, mapId);
        dummy.position.set(sx, sy + 0.34, sz);
        dummy.rotation.set((seeded(i * 11) - 0.5) * 0.1, rot, (seeded(i * 13) - 0.5) * 0.1);
        dummy.scale.set(1, 0.8 + seeded(i * 17) * 0.5, 1);
        dummy.updateMatrix();
        stumpMatrices.push(dummy.matrix.clone());
      }
    }
    if (logMatrices.length > 0) {
      const logMain = new THREE.CylinderGeometry(0.22, 0.32, 4.8, 7);
      const logBranch = new THREE.CylinderGeometry(0.06, 0.12, 1.3, 5);
      logBranch.rotateZ(0.72);
      logBranch.translate(0.35, 0.9, 0.08);
      const logGeo = mergeParts([logMain, logBranch]);
      const logInst = new THREE.InstancedMesh(logGeo, trunkMat, logMatrices.length);
      for (let i = 0; i < logMatrices.length; i++) logInst.setMatrixAt(i, logMatrices[i]);
      finalizeInst(logInst, profile.shadowsEnabled, true);
    }
    if (stumpMatrices.length > 0) {
      const stumpGeo = new THREE.CylinderGeometry(0.34, 0.46, 0.78, 7);
      const stumpInst = new THREE.InstancedMesh(stumpGeo, trunkMat, stumpMatrices.length);
      for (let i = 0; i < stumpMatrices.length; i++) stumpInst.setMatrixAt(i, stumpMatrices[i]);
      finalizeInst(stumpInst, profile.shadowsEnabled, true);
    }
  }

  // Scattered dry branches / twigs on forest-belt floors (exact count, zero dummy instances)
  const twigTarget = Math.max(40, Math.round(310 * profile.foliageDensityScale));
  const twigMatrices: THREE.Matrix4[] = [];
  for (let i = 0; i < twigTarget; i++) {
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
      continue;
    }
    const gy = groundHeightAt(tx, tz, mapId);
    dummy.position.set(tx, gy + 0.04, tz);
    dummy.rotation.set(0.05, seeded(i * 37) * Math.PI * 2, (seeded(i * 41) - 0.5) * 0.12);
    const s = 0.65 + seeded(i * 43) * 1.1;
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    twigMatrices.push(dummy.matrix.clone());
  }
  if (twigMatrices.length > 0) {
    const twigGeo = new THREE.CylinderGeometry(0.025, 0.055, 1.35, 5);
    twigGeo.rotateZ(Math.PI / 2);
    const twigInst = new THREE.InstancedMesh(twigGeo, trunkMat, twigMatrices.length);
    for (let i = 0; i < twigMatrices.length; i++) twigInst.setMatrixAt(i, twigMatrices[i]);
    finalizeInst(twigInst, false);
    cullableChunks.push({ obj: twigInst, cx: 0, cz: 0, maxDist: profile.bushDrawDist + 140 });
  }

  // Pass-through reactive dense multi-plane undergrowth bushes (4x4 spatial sector chunks)
  const bushTarget = isSnowMap
    ? 110
    : Math.max(90, Math.round((mapId === 'forest_frontier' ? 620 : 480) * profile.foliageDensityScale));
  const bushGeo = buildBushSprayGeometry();
  const SECTOR_GRID = 4;
  const SECTOR_SIZE = 72;
  const bushBuckets = new Map<string, { mat: THREE.Matrix4; col: THREE.Color }[]>();

  for (let i = 0; i < bushTarget; i++) {
    const bx = (seeded(i * 29 + 3) - 0.5) * 270;
    const bz = (seeded(i * 31 + 7) - 0.5) * 270;
    const belt = getForestBeltInfoAt(bx, bz, mapId);
    const pondProx = getPondProximityAt(bx, bz, mapId).normDist;
    const riverDist = distanceToRiver(bx, bz, mapId);
    const roadDist = distanceToRoad(bx, bz, mapId);
    // Concentrate lush undergrowth along forest-edge borders, stream banks, ditches & hedgerows
    const edgeChance =
      belt.intensity > 0.1 && belt.intensity < 0.7
        ? 0.96
        : belt.intensity >= 0.7
        ? 0.72
        : pondProx < 1.6 || (riverDist < 9 && riverDist > 3.6)
        ? 0.9
        : roadDist > 5.8 && roadDist < 9.5
        ? 0.65
        : 0.2;
    if (
      seeded(i * 61 + 13) > edgeChance ||
      roadDist < 5.6 ||
      distanceToSideTrack(bx, bz, mapId) < 3.0 ||
      riverDist < (mapId === 'forest_frontier' ? 3.5 : 4.5) ||
      pondProx < 1.06 ||
      nearBuilding(bx, bz, 3.4) ||
      (mapId === 'alpine_base' && bz > -34 && bz < 86 && Math.abs(bx) < 46)
    ) {
      continue;
    }
    const gy = groundHeightAt(bx, bz, mapId);
    dummy.position.set(bx, gy - 0.04, bz);
    dummy.rotation.set(0, seeded(i * 37) * Math.PI * 2, 0);
    dummy.scale.set(
      0.78 + seeded(i * 41) * 1.1,
      0.66 + seeded(i * 43) * 0.78,
      0.78 + seeded(i * 47) * 1.1
    );
    dummy.updateMatrix();
    const col = new THREE.Color();
    if (belt.style === 'dry' && !isSnowMap) {
      col.setHSL(0.11 + seeded(i * 53) * 0.05, 0.36, 0.36 + seeded(i * 59) * 0.18);
    } else {
      col.setHSL(0.24 + seeded(i * 53) * 0.06, isSnowMap ? 0.14 : 0.34, 0.36 + seeded(i * 59) * 0.22);
    }
    const sx = Math.max(0, Math.min(SECTOR_GRID - 1, Math.floor((bx + 144) / SECTOR_SIZE)));
    const sz = Math.max(0, Math.min(SECTOR_GRID - 1, Math.floor((bz + 144) / SECTOR_SIZE)));
    const key = `${sx},${sz}`;
    let list = bushBuckets.get(key);
    if (!list) {
      list = [];
      bushBuckets.set(key, list);
    }
    list.push({ mat: dummy.matrix.clone(), col });
  }
  bushBuckets.forEach((items, key) => {
    const [sx, sz] = key.split(',').map(Number);
    const bInst = new THREE.InstancedMesh(bushGeo, bushMaterial, items.length);
    for (let i = 0; i < items.length; i++) {
      bInst.setMatrixAt(i, items[i].mat);
      bInst.setColorAt(i, items[i].col);
    }
    finalizeInst(bInst, false);
    cullableChunks.push({
      obj: bInst,
      cx: -144 + (sx + 0.5) * SECTOR_SIZE,
      cz: -144 + (sz + 0.5) * SECTOR_SIZE,
      maxDist: profile.bushDrawDist + 52,
    });
  });

  // Shaded Woodland Ferns inside forest belts & ravines
  if (!isSnowMap) {
    const fernTarget = Math.max(40, Math.round((mapId === 'forest_frontier' ? 320 : 140) * profile.foliageDensityScale));
    const fernBuckets = new Map<string, { mat: THREE.Matrix4; col: THREE.Color }[]>();
    const fernGeo = buildFernGeometry();
    for (let i = 0; i < fernTarget; i++) {
      const fx = (seeded(i * 193 + 9) - 0.5) * 260;
      const fz = (seeded(i * 197 + 13) - 0.5) * 260;
      const belt = getForestBeltInfoAt(fx, fz, mapId);
      const riverDist = distanceToRiver(fx, fz, mapId);
      if (
        (belt.intensity < 0.24 && !(riverDist > 3.6 && riverDist < 9.5)) ||
        distanceToRoad(fx, fz, mapId) < 5.5 ||
        distanceToSideTrack(fx, fz, mapId) < 2.6 ||
        riverDist < 3.4 ||
        getPondProximityAt(fx, fz, mapId).normDist < 1.1 ||
        nearBuilding(fx, fz, 2.8)
      ) {
        continue;
      }
      const gy = groundHeightAt(fx, fz, mapId);
      dummy.position.set(fx, gy - 0.03, fz);
      dummy.rotation.set(0, seeded(i * 41) * Math.PI * 2, 0);
      const fs = 0.72 + seeded(i * 43) * 0.75;
      dummy.scale.set(fs, fs, fs);
      dummy.updateMatrix();
      const col = new THREE.Color().setHSL(0.25 + seeded(i * 61) * 0.05, 0.42, 0.34 + seeded(i * 67) * 0.16);
      const sx = Math.max(0, Math.min(SECTOR_GRID - 1, Math.floor((fx + 144) / SECTOR_SIZE)));
      const sz = Math.max(0, Math.min(SECTOR_GRID - 1, Math.floor((fz + 144) / SECTOR_SIZE)));
      const key = `${sx},${sz}`;
      let list = fernBuckets.get(key);
      if (!list) {
        list = [];
        fernBuckets.set(key, list);
      }
      list.push({ mat: dummy.matrix.clone(), col });
    }
    fernBuckets.forEach((items, key) => {
      const [sx, sz] = key.split(',').map(Number);
      const fInst = new THREE.InstancedMesh(fernGeo, bushMaterial, items.length);
      for (let i = 0; i < items.length; i++) {
        fInst.setMatrixAt(i, items[i].mat);
        fInst.setColorAt(i, items[i].col);
      }
      finalizeInst(fInst, false);
      cullableChunks.push({
        obj: fInst,
        cx: -144 + (sx + 0.5) * SECTOR_SIZE,
        cz: -144 + (sz + 0.5) * SECTOR_SIZE,
        maxDist: profile.grassDrawDist + 48,
      });
    });
  }

  // Shoreline reeds / cattails around ponds and river banks (exact count)
  if (ponds.length > 0 || hasRiverOnMap(mapId)) {
    const reedTarget = Math.max(60, Math.round(240 * profile.foliageDensityScale));
    const reedItems: { mat: THREE.Matrix4; col: THREE.Color }[] = [];
    for (let i = 0; i < reedTarget; i++) {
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
        const bankOff = mapId === 'forest_frontier' ? 2.1 + seeded(i * 83) * 1.4 : 3.3 + seeded(i * 83) * 1.9;
        rz = riverCenterZ(rx, mapId) + side * bankOff;
        valid = distanceToRoad(rx, rz, mapId) > 5.8 && !(mapId === 'forest_frontier' && rx > 22 && rx < 31);
      }
      if (!valid) continue;
      const gy = groundHeightAt(rx, rz, mapId);
      dummy.position.set(rx, gy - 0.04, rz);
      dummy.rotation.set(
        (seeded(i * 3) - 0.5) * 0.14,
        seeded(i * 5) * Math.PI * 2,
        (seeded(i * 7) - 0.5) * 0.14
      );
      const s = 0.72 + seeded(i * 11) * 0.72;
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      const col = new THREE.Color().setHSL(0.18 + seeded(i * 29) * 0.07, 0.34, 0.32 + seeded(i * 31) * 0.14);
      reedItems.push({ mat: dummy.matrix.clone(), col });
    }
    if (reedItems.length > 0) {
      const reedGeo = new THREE.CylinderGeometry(0.018, 0.04, 1.35, 5);
      reedGeo.translate(0, 0.65, 0);
      const reedMat = new THREE.MeshStandardMaterial({
        color: 0x5c6e3b,
        roughness: 0.85,
        metalness: 0.02,
      });
      injectReactiveSway(reedMat, 1.35, 0.58);
      const reedInst = new THREE.InstancedMesh(reedGeo, reedMat, reedItems.length);
      for (let i = 0; i < reedItems.length; i++) {
        reedInst.setMatrixAt(i, reedItems[i].mat);
        reedInst.setColorAt(i, reedItems[i].col);
      }
      finalizeInst(reedInst, false);
    }
  }

  // Localized drifting ground mist in dense forest belts & pond basins (exact count)
  if (!isSnowMap && (ponds.length > 0 || mapId === 'forest_frontier' || mapId === 'rural_village' || mapId === 'farmlands' || mapId === 'river_kpp')) {
    const mistMax = quality === 'low' ? 14 : 26;
    const mistMats: THREE.Matrix4[] = [];
    for (let i = 0; i < ponds.length && mistMats.length < mistMax; i++) {
      const p = ponds[i];
      dummy.position.set(p.x, p.waterY + 0.38, p.z);
      dummy.rotation.set(0, seeded(i * 41) * Math.PI, 0);
      dummy.scale.set(p.rx * 0.16, 1, p.rz * 0.16);
      dummy.updateMatrix();
      mistMats.push(dummy.matrix.clone());
    }
    for (let a = 0; a < 120 && mistMats.length < mistMax; a++) {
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
      mistMats.push(dummy.matrix.clone());
    }
    if (mistMats.length > 0) {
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
      const mistInst = new THREE.InstancedMesh(mistGeo, mistMat, mistMats.length);
      for (let i = 0; i < mistMats.length; i++) mistInst.setMatrixAt(i, mistMats[i]);
      finalizeInst(mistInst, false);
    }
  }

  const smallRockTarget = Math.max(48, Math.round(240 * profile.foliageDensityScale));
  const smallRockMats: THREE.Matrix4[] = [];
  for (let i = 0; i < smallRockTarget; i++) {
    const rx = (seeded(i * 107 + 11) - 0.5) * 250;
    const rz = (seeded(i * 109 + 13) - 0.5) * 250;
    if (
      distanceToRoad(rx, rz, mapId) < 5.2 ||
      distanceToSideTrack(rx, rz, mapId) < 2.8 ||
      nearBuilding(rx, rz, 3.5)
    ) {
      continue;
    }
    const gy = groundHeightAt(rx, rz, mapId);
    dummy.position.set(rx, gy + 0.08, rz);
    dummy.rotation.set(seeded(i * 3), seeded(i * 5), seeded(i * 7));
    dummy.scale.set(0.7 + seeded(i * 11) * 1.4, 0.45 + seeded(i * 13) * 0.8, 0.7 + seeded(i * 17) * 1.4);
    dummy.updateMatrix();
    smallRockMats.push(dummy.matrix.clone());
  }
  if (smallRockMats.length > 0) {
    const smallRockGeo = new THREE.DodecahedronGeometry(0.45, 0);
    const smallRockInst = new THREE.InstancedMesh(smallRockGeo, rockMat, smallRockMats.length);
    for (let i = 0; i < smallRockMats.length; i++) smallRockInst.setMatrixAt(i, smallRockMats[i]);
    finalizeInst(smallRockInst, false, true);
  }

  // --- 3. WIND + ACTOR-REACTIVE CURVED 3D TALL GRASS + WILDFLOWERS (4x4 SECTOR CHUNKED) ---
  const grassTarget = isSnowMap
    ? 140
    : Math.max(950, Math.round((mapId === 'forest_frontier' ? 8800 : 7800) * profile.foliageDensityScale));
  const tuftGeo = buildCurvedGrassTuftGeometry();

  const grassMaterial = new THREE.MeshStandardMaterial({
    map: textures.grassBlade,
    color: isSnowMap ? 0x626c5a : 0x7b8f48,
    roughness: 0.84,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const grassFadeStart = Math.max(40, profile.grassDrawDist - 30);
  const grassFadeEnd = profile.grassDrawDist;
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
        float swayHeight = clamp(position.y / 0.88, 0.0, 1.0);
        vec4 wp = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float playerDist = length(wp.xz - uInteractors[0].xz);
        float distFade = 1.0 - smoothstep(${grassFadeStart.toFixed(1)}, ${grassFadeEnd.toFixed(1)}, playerDist);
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

  const grassBuckets = new Map<string, { mat: THREE.Matrix4; col: THREE.Color }[]>();
  const flowerBuckets = new Map<string, { mat: THREE.Matrix4; col: THREE.Color }[]>();
  for (let i = 0; i < grassTarget; i++) {
    const gx = (seeded(i * 61 + 5) - 0.5) * 270;
    const gz = (seeded(i * 67 + 9) - 0.5) * 270;
    const belt = getForestBeltInfoAt(gx, gz, mapId);
    const pondProx = getPondProximityAt(gx, gz, mapId).normDist;
    const roadDist = distanceToRoad(gx, gz, mapId);
    const isTransitionEdge = belt.intensity > 0.06 && belt.intensity < 0.62;
    const inSunlitMeadow = belt.intensity < 0.18;
    const suppressedShade = mapId === 'forest_frontier' && belt.intensity > 0.74;
    const densityPass =
      !suppressedShade &&
      (isTransitionEdge ||
        pondProx < 1.75 ||
        (roadDist > 4.6 && roadDist < 7.8) ||
        seeded(i * 89 + 1) < (inSunlitMeadow ? 0.84 : mapId === 'farmlands' ? 0.58 : 0.68));

    if (
      isSnowMap ||
      !densityPass ||
      roadDist < 4.5 ||
      distanceToSideTrack(gx, gz, mapId) < 2.1 ||
      distanceToRiver(gx, gz, mapId) < (mapId === 'forest_frontier' ? 2.7 : 4.3) ||
      pondProx < 0.98 ||
      nearBuilding(gx, gz, 2.5) ||
      (mapId === 'ruined_city' && Math.abs(gx) < 44 && gz > -76 && gz < 84) ||
      (mapId === 'industrial_zone' && Math.abs(gx) < 46 && gz > -68 && gz < 82) ||
      (mapId === 'abandoned_airfield' && Math.abs(gx) < 46 && gz > -98 && gz < 98) ||
      (mapId === 'coastal_port' && Math.abs(gx) < 50 && gz > -56 && gz < 84) ||
      (mapId === 'rail_station' && gx > -8 && gx < 30 && Math.abs(gz) < 92)
    ) {
      continue;
    }
    const gy = groundHeightAt(gx, gz, mapId);
    dummy.position.set(gx, gy - 0.03, gz);
    dummy.rotation.set(0, seeded(i * 71) * Math.PI * 2, 0);
    const tallBonus = isTransitionEdge || pondProx < 1.5 || (inSunlitMeadow && Math.sin(gx * 0.08 + gz * 0.09) > 0.2) ? 0.42 : 0;
    const s = 0.78 + tallBonus + seeded(i * 73) * 0.92;
    dummy.scale.set(s * 0.95, s, s * 0.95);
    dummy.updateMatrix();
    const col = new THREE.Color();
    if (belt.style === 'dry' || (inSunlitMeadow && seeded(i * 97) > 0.64) || (mapId === 'farmlands' && seeded(i * 97) > 0.45)) {
      col.setHSL(0.14 + seeded(i * 79) * 0.06, 0.42, 0.38 + seeded(i * 83) * 0.2);
    } else {
      col.setHSL(0.22 + seeded(i * 79) * 0.06, 0.38, 0.34 + seeded(i * 83) * 0.22);
    }
    const sx = Math.max(0, Math.min(SECTOR_GRID - 1, Math.floor((gx + 144) / SECTOR_SIZE)));
    const sz = Math.max(0, Math.min(SECTOR_GRID - 1, Math.floor((gz + 144) / SECTOR_SIZE)));
    const key = `${sx},${sz}`;
    let list = grassBuckets.get(key);
    if (!list) {
      list = [];
      grassBuckets.set(key, list);
    }
    list.push({ mat: dummy.matrix.clone(), col });

    // Occasional meadow wildflowers / tall rye seedheads in sunlit open meadows
    if (inSunlitMeadow && i % 11 === 0) {
      dummy.position.set(gx, gy + 0.56 * s, gz);
      dummy.scale.set(0.85, 0.85, 0.85);
      dummy.updateMatrix();
      const fCol = new THREE.Color();
      const flPick = i % 3;
      if (flPick === 0) fCol.setHex(0xdcb854); // goldenrod / dandelion
      else if (flPick === 1) fCol.setHex(0xdedbd0); // wild yarrow / chamomile
      else fCol.setHex(0x6d82bf); // meadow cornflower
      let fList = flowerBuckets.get(key);
      if (!fList) {
        fList = [];
        flowerBuckets.set(key, fList);
      }
      fList.push({ mat: dummy.matrix.clone(), col: fCol });
    }
  }
  grassBuckets.forEach((items, key) => {
    const [sx, sz] = key.split(',').map(Number);
    const gInst = new THREE.InstancedMesh(tuftGeo, grassMaterial, items.length);
    for (let i = 0; i < items.length; i++) {
      gInst.setMatrixAt(i, items[i].mat);
      gInst.setColorAt(i, items[i].col);
    }
    finalizeInst(gInst, false, quality !== 'low');
    cullableChunks.push({
      obj: gInst,
      cx: -144 + (sx + 0.5) * SECTOR_SIZE,
      cz: -144 + (sz + 0.5) * SECTOR_SIZE,
      maxDist: profile.grassDrawDist + 52,
    });
  });

  if (flowerBuckets.size > 0) {
    const flowerGeo = new THREE.OctahedronGeometry(0.095, 0);
    const flowerMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78 });
    injectReactiveSway(flowerMat, 0.9, 0.45);
    flowerBuckets.forEach((items, key) => {
      const [sx, sz] = key.split(',').map(Number);
      const flInst = new THREE.InstancedMesh(flowerGeo, flowerMat, items.length);
      for (let i = 0; i < items.length; i++) {
        flInst.setMatrixAt(i, items[i].mat);
        flInst.setColorAt(i, items[i].col);
      }
      finalizeInst(flInst, false);
      cullableChunks.push({
        obj: flInst,
        cx: -144 + (sx + 0.5) * SECTOR_SIZE,
        cz: -144 + (sz + 0.5) * SECTOR_SIZE,
        maxDist: Math.min(95, profile.grassDrawDist),
      });
    });
  }

  // --- 4. UTILITY POLES, HIGH-VOLTAGE ЛЭП PYLONS, CATENARY WIRES & HDR STREETLAMPS ---
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x3b2f24, roughness: 0.9 });
  const warmLampMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.6, 2.0, 1.15),
    toneMapped: false,
  });

  const appendCatenarySpan = (
    segments: THREE.Vector3[],
    a: THREE.Vector3,
    b: THREE.Vector3,
    sag: number,
    steps = 7
  ) => {
    let prev = a;
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const p = new THREE.Vector3(
        THREE.MathUtils.lerp(a.x, b.x, t),
        THREE.MathUtils.lerp(a.y, b.y, t) - Math.sin(t * Math.PI) * sag,
        THREE.MathUtils.lerp(a.z, b.z, t)
      );
      segments.push(prev, p);
      prev = p;
    }
  };

  const poleCoords: { px: number; py: number; z: number }[] = [];
  for (let z = -125; z <= 125; z += 32) {
    const px = roadCenterX(z, mapId) + (mapId === 'ruined_city' ? 7.2 : 5.8);
    const py = groundHeightAt(px, z, mapId);
    poleCoords.push({ px, py, z });
  }
  const catenarySegments: THREE.Vector3[] = [];
  if (poleCoords.length > 0) {
    const pInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.11, 0.16, 7.2, 6), poleMat, poleCoords.length);
    const cInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.8, 0.12, 0.12), poleMat, poleCoords.length);
    const hasLamps =
      mapId === 'ruined_city' ||
      mapId === 'alpine_base' ||
      mapId === 'industrial_zone' ||
      mapId === 'coastal_port' ||
      mapId === 'abandoned_airfield' ||
      mapId === 'rail_station';
    const lInst = hasLamps
      ? new THREE.InstancedMesh(new THREE.BoxGeometry(0.45, 0.14, 0.26), warmLampMat, poleCoords.length)
      : null;

    for (let i = 0; i < poleCoords.length; i++) {
      const { px, py, z } = poleCoords[i];
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.position.set(px, py + 3.6, z);
      dummy.updateMatrix();
      pInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(px, py + 6.7, z);
      dummy.updateMatrix();
      cInst.setMatrixAt(i, dummy.matrix);

      if (lInst) {
        dummy.position.set(px - 0.7, py + 6.55, z);
        dummy.updateMatrix();
        lInst.setMatrixAt(i, dummy.matrix);
      }

      if (i > 0) {
        const prev = poleCoords[i - 1];
        for (const offX of [-0.72, 0.72]) {
          appendCatenarySpan(
            catenarySegments,
            new THREE.Vector3(prev.px + offX, prev.py + 6.78, prev.z),
            new THREE.Vector3(px + offX, py + 6.78, z),
            0.55,
            6
          );
        }
      }
    }
    finalizeInst(pInst, profile.shadowsEnabled);
    finalizeInst(cInst, false);
    if (lInst) finalizeInst(lInst, false);
  }

  // Dedicated High-Voltage ЛЭП Portal Pylons & 3-Phase Sagging Transmission Lines on forest_frontier
  if (mapId === 'forest_frontier') {
    const pylonCoords: { x: number; y: number; z: number }[] = [];
    for (let pz = -132; pz <= 132; pz += 44) {
      const px = powerlineCenterX(pz, mapId);
      const py = groundHeightAt(px, pz, mapId);
      pylonCoords.push({ x: px, y: py, z: pz });
    }
    const legGeo = new THREE.CylinderGeometry(0.14, 0.24, 13.8, 6);
    const armGeo = new THREE.BoxGeometry(7.2, 0.24, 0.24);
    const braceGeo = new THREE.BoxGeometry(3.2, 0.14, 0.14);
    const insGeo = new THREE.CylinderGeometry(0.12, 0.16, 0.9, 6);
    const footingGeo = new THREE.BoxGeometry(0.85, 0.9, 0.85);

    const ceramicMat = new THREE.MeshStandardMaterial({ color: 0xaab4b8, roughness: 0.32, metalness: 0.1 });
    const legsInst = new THREE.InstancedMesh(legGeo, steelMat, pylonCoords.length * 2);
    const footInst = new THREE.InstancedMesh(footingGeo, concreteMat, pylonCoords.length * 2);
    const armInst = new THREE.InstancedMesh(armGeo, steelMat, pylonCoords.length);
    const braceInst = new THREE.InstancedMesh(braceGeo, steelMat, pylonCoords.length * 2);
    const insInst = new THREE.InstancedMesh(insGeo, ceramicMat, pylonCoords.length * 3);

    pylonCoords.forEach((p, idx) => {
      for (let s = 0; s < 2; s++) {
        const side = s === 0 ? -1 : 1;
        dummy.rotation.set(0, 0, side * 0.085);
        dummy.scale.set(1, 1, 1);
        dummy.position.set(p.x + side * 1.45, p.y + 6.9, p.z);
        dummy.updateMatrix();
        legsInst.setMatrixAt(idx * 2 + s, dummy.matrix);

        dummy.rotation.set(0, 0, 0);
        dummy.position.set(p.x + side * 2.05, p.y + 0.35, p.z);
        dummy.updateMatrix();
        footInst.setMatrixAt(idx * 2 + s, dummy.matrix);

        collisions.cylinders.push({ x: p.x + side * 2.05, z: p.z, radius: 0.55 });

        dummy.rotation.set(0, 0, side * 0.52);
        dummy.position.set(p.x, p.y + 8.6, p.z);
        dummy.updateMatrix();
        braceInst.setMatrixAt(idx * 2 + s, dummy.matrix);
      }

      dummy.rotation.set(0, 0, 0);
      dummy.position.set(p.x, p.y + 13.4, p.z);
      dummy.updateMatrix();
      armInst.setMatrixAt(idx, dummy.matrix);

      for (let c = 0; c < 3; c++) {
        const cx = p.x + (c - 1) * 3.1;
        dummy.position.set(cx, p.y + 12.85, p.z);
        dummy.updateMatrix();
        insInst.setMatrixAt(idx * 3 + c, dummy.matrix);
      }

      if (idx > 0) {
        const prev = pylonCoords[idx - 1];
        for (const phaseX of [-3.1, 0, 3.1]) {
          appendCatenarySpan(
            catenarySegments,
            new THREE.Vector3(prev.x + phaseX, prev.y + 12.4, prev.z),
            new THREE.Vector3(p.x + phaseX, p.y + 12.4, p.z),
            2.1,
            10
          );
        }
      }
    });

    finalizeInst(legsInst, profile.shadowsEnabled, true);
    finalizeInst(footInst, false, true);
    finalizeInst(armInst, profile.shadowsEnabled);
    finalizeInst(braceInst, false);
    finalizeInst(insInst, false);
  }

  if (catenarySegments.length > 1) {
    const wireGeo = new THREE.BufferGeometry().setFromPoints(catenarySegments);
    worldGroup.add(new THREE.LineSegments(wireGeo, new THREE.LineBasicMaterial({ color: 0x1e2226 })));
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

    // Abandoned Farmstead Yard: Covered Well, Firewood Stack, Hay Bales & Split-Rail Farm Fencing
    const wellX = 20;
    const wellZ = 9;
    const wellY = groundHeightAt(wellX, wellZ, mapId);
    const wellGrp = new THREE.Group();
    wellGrp.position.set(wellX, wellY, wellZ);
    const wellRing = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.9, 0.92, 10), brickMat);
    wellRing.position.y = 0.46;
    wellRing.castShadow = true;
    const wellP1 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.5, 0.14), woodMat);
    wellP1.position.set(-0.7, 1.4, 0);
    const wellP2 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.5, 0.14), woodMat);
    wellP2.position.set(0.7, 1.4, 0);
    const wellRoof1 = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.12, 1.15), roofMat);
    wellRoof1.position.set(0, 2.25, 0.36);
    wellRoof1.rotation.x = 0.45;
    const wellRoof2 = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.12, 1.15), roofMat);
    wellRoof2.position.set(0, 2.25, -0.36);
    wellRoof2.rotation.x = -0.45;
    wellGrp.add(wellRing, wellP1, wellP2, wellRoof1, wellRoof2);
    worldGroup.add(wellGrp);
    collisions.cylinders.push({ x: wellX, z: wellZ, radius: 0.95 });
    collisions.covers.push({ x: wellX, z: wellZ, radius: 1.8 });

    // Instanced Split-Rail Farm Yard Fence around abandoned barn & outpost (with tactical gaps)
    const fenceSegments: [number, number, number, number][] = [
      [19, -12, 34, -12],
      [35, -11, 35, 16],
      [18, 22, 34, 22],
      [17, -11, 17, 1],
    ];
    const fencePosts: THREE.Matrix4[] = [];
    const fenceRails: THREE.Matrix4[] = [];
    fenceSegments.forEach(([x1, z1, x2, z2]) => {
      const len = Math.hypot(x2 - x1, z2 - z1);
      const ang = Math.atan2(x2 - x1, z2 - z1);
      const count = Math.max(2, Math.floor(len / 2.6));
      for (let k = 0; k < count; k++) {
        const px = THREE.MathUtils.lerp(x1, x2, k / count);
        const pz = THREE.MathUtils.lerp(z1, z2, k / count);
        const py = groundHeightAt(px, pz, mapId);
        dummy.position.set(px, py + 0.58, pz);
        dummy.rotation.set(0, ang, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        fencePosts.push(dummy.matrix.clone());

        if (k < count - 1) {
          const nx = THREE.MathUtils.lerp(x1, x2, (k + 0.5) / count);
          const nz = THREE.MathUtils.lerp(z1, z2, (k + 0.5) / count);
          const ny = groundHeightAt(nx, nz, mapId);
          for (const ry of [0.42, 0.88]) {
            dummy.position.set(nx, ny + ry, nz);
            dummy.rotation.set(0, ang, 0);
            dummy.scale.set(1, 1, len / count / 2.5);
            dummy.updateMatrix();
            fenceRails.push(dummy.matrix.clone());
          }
        }
      }
      collisions.covers.push({ x: (x1 + x2) * 0.5, z: (z1 + z2) * 0.5, radius: 1.8 });
    });
    if (fencePosts.length > 0) {
      const fpInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.08, 0.1, 1.25, 5), woodMat, fencePosts.length);
      for (let i = 0; i < fencePosts.length; i++) fpInst.setMatrixAt(i, fencePosts[i]);
      finalizeInst(fpInst, profile.shadowsEnabled);
    }
    if (fenceRails.length > 0) {
      const frInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, 0.11, 2.55), woodMat, fenceRails.length);
      for (let i = 0; i < fenceRails.length; i++) frInst.setMatrixAt(i, fenceRails[i]);
      finalizeInst(frInst, profile.shadowsEnabled);
    }

    // Weathered haystacks near the barn
    const hayMat = new THREE.MeshStandardMaterial({ color: 0xa68942, roughness: 0.94 });
    [
      [33.5, 4],
      [34.5, 8],
      [21, -8],
    ].forEach(([hx, hz], idx) => {
      const hy = groundHeightAt(hx, hz, mapId);
      const bale = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.9, 1.35, 10), hayMat);
      bale.rotation.z = Math.PI / 2;
      bale.rotation.y = idx * 0.7;
      bale.position.set(hx, hy + 0.85, hz);
      bale.castShadow = true;
      worldGroup.add(bale);
      collisions.cylinders.push({ x: hx, z: hz, radius: 0.98 });
      collisions.covers.push({ x: hx, z: hz, radius: 1.6 });
    });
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
    addDestructibleCrate(24, -1);
    addDestructibleBarrel(18, 24);
    addDestructibleBarrel(31, 1);
    addDestructibleBarricade(4, -22, 0.2);
    addDestructibleBarricade(18, 8, -0.35);
  } else if (mapId === 'river_kpp') {
    // Concrete KPP Guardhouse Booth + Lifting Barrier Gate Arm + Anti-Tank Blocks
    const kppX = roadCenterX(28, mapId) - 4.2;
    const kppZ = 28;
    const kppY = groundHeightAt(kppX, kppZ, mapId);
    const booth = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.8, 2.4), concreteMat);
    booth.position.set(kppX, kppY + 1.4, kppZ);
    booth.castShadow = true;
    const boothRoof = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.22, 3.0), steelMat);
    boothRoof.position.set(kppX, kppY + 2.9, kppZ);
    const armPost = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 1.4, 8), steelMat);
    armPost.position.set(kppX + 1.6, kppY + 0.7, kppZ);
    const barMat = new THREE.MeshStandardMaterial({ color: 0xc2382b, roughness: 0.5 });
    const barArm = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.14, 0.14), barMat);
    barArm.position.set(kppX + 4.3, kppY + 1.25, kppZ);
    barArm.rotation.z = 0.22;
    worldGroup.add(booth, boothRoof, armPost, barArm);
    collisions.occluders.push(booth);
    collisions.boxes.push({ minX: kppX - 1.3, maxX: kppX + 1.3, minZ: kppZ - 1.2, maxZ: kppZ + 1.2, maxY: kppY + 2.9 });
    collisions.covers.push({ x: kppX, z: kppZ, radius: 2.2 });

    [
      [-8, -56],
      [6, -42],
      [-10, -24],
      [14, -20],
      [-2, 26],
      [25, 27],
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
    // Timber revetment beams along south trench earthwork
    for (const tx of [-16, -10, -4]) {
      const tz = -16 + Math.sin(tx * 0.22) * 1.8;
      const revet = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.4, 0.25), woodMat);
      revet.position.set(tx, groundHeightAt(tx, tz, mapId) + 0.3, tz + 1.2);
      worldGroup.add(revet);
    }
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
    // Village Stone Wells, Instanced Split-Rail Courtyard Fences & Haystacks
    for (const [wx, wz] of [[-12, -26], [14, 24]]) {
      const wy = groundHeightAt(wx, wz, mapId);
      const wBase = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.88, 0.9, 10), brickMat);
      wBase.position.set(wx, wy + 0.45, wz);
      wBase.castShadow = true;
      const wCap = new THREE.Mesh(new THREE.ConeGeometry(1.15, 0.75, 4), roofMat);
      wCap.position.set(wx, wy + 2.05, wz);
      wCap.rotation.y = Math.PI / 4;
      const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.4, 0.12), woodMat);
      p1.position.set(wx - 0.65, wy + 1.2, wz);
      const p2 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.4, 0.12), woodMat);
      p2.position.set(wx + 0.65, wy + 1.2, wz);
      worldGroup.add(wBase, wCap, p1, p2);
      collisions.cylinders.push({ x: wx, z: wz, radius: 0.92 });
      collisions.covers.push({ x: wx, z: wz, radius: 1.7 });
    }
    const vFenceSegs: [number, number, number, number][] = [
      [-28, -40, -14, -40],
      [-28, -28, -28, -40],
      [14, -18, 30, -18],
      [30, -18, 30, -4],
      [-24, 10, -8, 10],
      [16, 26, 32, 26],
      [-34, -12, -34, 8],
    ];
    const vPosts: THREE.Matrix4[] = [];
    const vRails: THREE.Matrix4[] = [];
    vFenceSegs.forEach(([x1, z1, x2, z2]) => {
      const len = Math.hypot(x2 - x1, z2 - z1);
      const ang = Math.atan2(x2 - x1, z2 - z1);
      const cnt = Math.max(2, Math.floor(len / 2.6));
      for (let k = 0; k < cnt; k++) {
        const px = THREE.MathUtils.lerp(x1, x2, k / cnt);
        const pz = THREE.MathUtils.lerp(z1, z2, k / cnt);
        dummy.position.set(px, groundHeightAt(px, pz, mapId) + 0.55, pz);
        dummy.rotation.set(0, ang, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        vPosts.push(dummy.matrix.clone());
        if (k < cnt - 1) {
          const nx = THREE.MathUtils.lerp(x1, x2, (k + 0.5) / cnt);
          const nz = THREE.MathUtils.lerp(z1, z2, (k + 0.5) / cnt);
          const ny = groundHeightAt(nx, nz, mapId);
          for (const ry of [0.4, 0.85]) {
            dummy.position.set(nx, ny + ry, nz);
            dummy.scale.set(1, 1, len / cnt / 2.5);
            dummy.updateMatrix();
            vRails.push(dummy.matrix.clone());
          }
        }
      }
      collisions.covers.push({ x: (x1 + x2) * 0.5, z: (z1 + z2) * 0.5, radius: 1.8 });
    });
    if (vPosts.length > 0) {
      const vpInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.08, 0.1, 1.2, 5), woodMat, vPosts.length);
      for (let i = 0; i < vPosts.length; i++) vpInst.setMatrixAt(i, vPosts[i]);
      finalizeInst(vpInst, profile.shadowsEnabled);
    }
    if (vRails.length > 0) {
      const vrInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.08, 0.1, 2.55), woodMat, vRails.length);
      for (let i = 0; i < vRails.length; i++) vrInst.setMatrixAt(i, vRails[i]);
      finalizeInst(vrInst, profile.shadowsEnabled);
    }
    const vHayMat = new THREE.MeshStandardMaterial({ color: 0xa68942, roughness: 0.94 });
    for (const [hx, hz] of [[-32, -8], [-34, -4], [20, 42]]) {
      const bale = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.9, 1.35, 10), vHayMat);
      bale.rotation.z = Math.PI / 2;
      bale.position.set(hx, groundHeightAt(hx, hz, mapId) + 0.85, hz);
      bale.castShadow = true;
      worldGroup.add(bale);
      collisions.cylinders.push({ x: hx, z: hz, radius: 1.0 });
    }
    addSandbagEmplacement(14, -26, 0.2, 4.0);
    addSandbagEmplacement(-6, 26, -0.15, 4.0);
    addDestructibleBarricade(2, -4, 0.1);
    addDestructibleBarricade(8, 32, -0.2);
    addDestructibleCrate(14, -14);
    addDestructibleCrate(-10, 28);
    addDestructibleBarrel(18, -22);
    addDestructibleBarrel(-18, 34);
  } else if (mapId === 'ruined_city') {
    // Cross-street concrete rubble piles, wrecked sedan husks & collapsed streetlight poles
    const wreckMat = new THREE.MeshStandardMaterial({ color: 0x3b4046, map: textures.rustedMetal, roughness: 0.72, metalness: 0.45 });
    for (const [cx, cz, ry] of [[-12, 4, 0.3], [14, -40, -0.5], [-16, 48, 0.85]]) {
      const gy = groundHeightAt(cx, cz, mapId);
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.85, 4.2), wreckMat);
      body.position.set(cx, gy + 0.55, cz);
      body.rotation.y = ry;
      body.castShadow = true;
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.65, 2.0), wreckMat);
      cabin.position.set(cx, gy + 1.25, cz);
      cabin.rotation.y = ry;
      worldGroup.add(body, cabin);
      collisions.boxes.push({ minX: cx - 1.6, maxX: cx + 1.6, minZ: cz - 1.9, maxZ: cz + 1.9, maxY: gy + 1.6 });
      collisions.covers.push({ x: cx, z: cz, radius: 2.3 });
    }
    // Instanced concrete rubble mounds near buildings & intersections
    const rubGeo = new THREE.DodecahedronGeometry(0.95, 0);
    const rubList: [number, number][] = [
      [-14, -46], [16, -24], [-22, 16], [16, 46], [-12, 58], [26, -8], [-28, -12], [8, 22],
    ];
    const rubInst = new THREE.InstancedMesh(rubGeo, concreteMat, rubList.length);
    rubList.forEach(([rx, rz], i) => {
      dummy.position.set(rx, groundHeightAt(rx, rz, mapId) + 0.42, rz);
      dummy.rotation.set(seeded(i * 3), seeded(i * 7), 0);
      dummy.scale.set(1.6, 0.65, 1.3);
      dummy.updateMatrix();
      rubInst.setMatrixAt(i, dummy.matrix);
      collisions.cylinders.push({ x: rx, z: rz, radius: 1.35 });
      collisions.covers.push({ x: rx, z: rz, radius: 1.9 });
    });
    finalizeInst(rubInst, profile.shadowsEnabled, true);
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
    // Smokestacks, steel water tower, cylindrical tank farm & overhead pipe gantries
    for (const [sx, sz] of [[38, -26], [-38, 34]]) {
      const gy = groundHeightAt(sx, sz, mapId);
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.75, 18, 12), brickMat);
      stack.position.set(sx, gy + 9, sz);
      stack.castShadow = true;
      worldGroup.add(stack);
      collisions.cylinders.push({ x: sx, z: sz, radius: 1.8 });
    }
    // Water / Cooling Tower at (-38, -28)
    const wtY = groundHeightAt(-38, -28, mapId);
    const wtTank = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.2, 4.5, 12), steelMat);
    wtTank.position.set(-38, wtY + 10.5, -28);
    wtTank.castShadow = true;
    const wtLegGeo = new THREE.CylinderGeometry(0.18, 0.24, 9.2, 6);
    for (const [lx, lz] of [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5]]) {
      const leg = new THREE.Mesh(wtLegGeo, steelMat);
      leg.position.set(-38 + lx, wtY + 4.5, -28 + lz);
      worldGroup.add(leg);
    }
    worldGroup.add(wtTank);
    collisions.cylinders.push({ x: -38, z: -28, radius: 2.3 });
    // Industrial fuel tank battery near eastern factory (36, 14)
    for (let t = 0; t < 2; t++) {
      const tx = 34 + t * 5.2;
      const tz = 14;
      const ty = groundHeightAt(tx, tz, mapId);
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.9, 5.4, 12), metalSheetMat);
      tank.position.set(tx, ty + 2.7, tz);
      tank.castShadow = true;
      worldGroup.add(tank);
      collisions.cylinders.push({ x: tx, z: tz, radius: 2.0 });
      collisions.covers.push({ x: tx, z: tz, radius: 2.6 });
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
    // Jagged craggy boulders along cliff flanks + timber rockfall barriers & stone sangars
    const cragGeo = new THREE.DodecahedronGeometry(2.6, 0);
    const cragInst = new THREE.InstancedMesh(cragGeo, rockMat, 28);
    for (let i = 0; i < 28; i++) {
      const rx = (i % 2 === 0 ? -1 : 1) * (24 + seeded(i * 19) * 34);
      const rz = -98 + i * 7.2;
      const ry = groundHeightAt(rx, rz, mapId);
      const s = (2.1 + seeded(i * 7) * 2.3) / 2.6;
      dummy.position.set(rx, ry + 1.2, rz);
      dummy.rotation.set(seeded(i * 3), seeded(i * 5), 0);
      dummy.scale.set(1.25 * s, 1.55 * s, 1.1 * s);
      dummy.updateMatrix();
      cragInst.setMatrixAt(i, dummy.matrix);
      collisions.cylinders.push({ x: rx, z: rz, radius: 2.3 });
      collisions.covers.push({ x: rx, z: rz, radius: 2.8 });
    }
    finalizeInst(cragInst, profile.shadowsEnabled, true);
    // Steel road guardrails flanking switchback drop-offs
    for (let gz = -72; gz <= 72; gz += 18) {
      const gx = roadCenterX(gz, mapId) + (gz % 36 === 0 ? -4.4 : 4.4);
      const gy = groundHeightAt(gx, gz, mapId);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.72, 9.5), steelMat);
      rail.position.set(gx, gy + 0.55, gz);
      rail.castShadow = true;
      worldGroup.add(rail);
      collisions.covers.push({ x: gx, z: gz, radius: 1.8 });
    }
    addSandbagEmplacement(-10, -24, 0.3, 4.6);
    addSandbagEmplacement(8, 28, -0.25, 4.6);
    addSandbagEmplacement(0, 68, 0, 5.0);
    addDestructibleCrate(-8, -8);
    addDestructibleBarrel(12, 32);
    addDestructibleBarricade(2, 16, 0.15);
  } else if (mapId === 'farmlands') {
    // Twin Grain Silos + Golden Hay Bales + Pasture Paddock Fences + Rusted Tractor Wreck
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
    // Tractor / combine chassis beside north barn
    const trY = groundHeightAt(13, 35, mapId);
    const trBody = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.35, 3.4), new THREE.MeshStandardMaterial({ color: 0x3b6340, map: textures.rustedMetal, roughness: 0.68 }));
    trBody.position.set(13, trY + 1.05, 35);
    trBody.castShadow = true;
    const trCab = new THREE.Mesh(new THREE.BoxGeometry(1.65, 1.1, 1.5), steelMat);
    trCab.position.set(13, trY + 2.2, 34.4);
    worldGroup.add(trBody, trCab);
    collisions.boxes.push({ minX: 11.7, maxX: 14.3, minZ: 33.1, maxZ: 36.9, maxY: trY + 2.7 });
    collisions.covers.push({ x: 13, z: 35, radius: 2.2 });

    // Instanced field paddock rail fence
    const pFenceMats: THREE.Matrix4[] = [];
    for (const [x1, z1, x2, z2] of [[-29, -32, -13, -32], [11, -40, 29, -40], [11, 48, 31, 48]]) {
      const cnt = 6;
      for (let k = 0; k < cnt; k++) {
        const px = THREE.MathUtils.lerp(x1, x2, k / (cnt - 1));
        const pz = THREE.MathUtils.lerp(z1, z2, k / (cnt - 1));
        dummy.position.set(px, groundHeightAt(px, pz, mapId) + 0.52, pz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        pFenceMats.push(dummy.matrix.clone());
      }
      const cx = (x1 + x2) * 0.5;
      const cz = (z1 + z2) * 0.5;
      const beam = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(x2 - x1), 0.12, 0.14), woodMat);
      beam.position.set(cx, groundHeightAt(cx, cz, mapId) + 0.82, cz);
      worldGroup.add(beam);
    }
    if (pFenceMats.length > 0) {
      const pfInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.08, 0.1, 1.15, 5), woodMat, pFenceMats.length);
      for (let i = 0; i < pFenceMats.length; i++) pfInst.setMatrixAt(i, pFenceMats[i]);
      finalizeInst(pfInst, profile.shadowsEnabled);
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
    // Shipping Containers + Twin Yellow Port Cranes + Lighthouse Rotating Beacon
    const contColors = [0x8b3328, 0x2a516c, 0x3b5239, 0x6b5632];
    const contSpecs: [number, number, number, number][] = [
      [-14, -12, 0, 0],
      [-14, -4, 0, 1],
      [12, -6, 0.15, 2],
      [12, 6, 0, 3],
      [-12, 14, Math.PI / 2, 1],
      [14, 24, 0, 0],
      [4, 34, Math.PI / 2, 2],
      [-4, 58, 0.1, 3],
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
    const craneMat = new THREE.MeshStandardMaterial({ color: 0xc2922c, roughness: 0.48, metalness: 0.55 });
    for (const [cx, cz] of [[-18, 72], [18, 72]]) {
      const craneY = groundHeightAt(cx, cz, mapId);
      const craneTower = new THREE.Mesh(new THREE.BoxGeometry(1.8, 12, 1.8), craneMat);
      craneTower.position.set(cx, craneY + 6, cz);
      const craneBoom = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.0, 22), craneMat);
      craneBoom.position.set(cx, craneY + 12, cz + 6);
      worldGroup.add(craneTower, craneBoom);
      collisions.boxes.push({ minX: cx - 1, maxX: cx + 1, minZ: cz - 1, maxZ: cz + 1, maxY: craneY + 8 });
    }
    // Wooden cargo pallet stacks beside pier approach
    for (const [px, pz] of [[-8, 66], [8, 68]]) {
      const py = groundHeightAt(px, pz, mapId);
      const pal = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.4, 2.2), woodMat);
      pal.position.set(px, py + 0.7, pz);
      pal.castShadow = true;
      worldGroup.add(pal);
      collisions.boxes.push({ minX: px - 1.1, maxX: px + 1.1, minZ: pz - 1.1, maxZ: pz + 1.1, maxY: py + 1.4 });
    }
    addSandbagEmplacement(4, -22, 0.2, 4.4);
    addDestructibleBarrel(8, 16);
    addDestructibleCrate(-6, 36);
    addDestructibleBarricade(0, 56, 0);
  } else if (mapId === 'abandoned_airfield') {
    // Fuel depot cylindrical tanks, concrete aircraft revetment blast walls & radar antenna mast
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
    // Concrete revetment blast berms protecting dispersion pads
    for (const [bx, bz] of [[-18, -8], [18, -42], [18, 38]]) {
      const by = groundHeightAt(bx, bz, mapId);
      const berm = new THREE.Mesh(new THREE.BoxGeometry(8.5, 2.1, 1.2), concreteMat);
      berm.position.set(bx, by + 1.05, bz);
      berm.castShadow = true;
      worldGroup.add(berm);
      collisions.occluders.push(berm);
      collisions.boxes.push({ minX: bx - 4.3, maxX: bx + 4.3, minZ: bz - 0.65, maxZ: bz + 0.65, maxY: by + 2.1 });
      collisions.covers.push({ x: bx, z: bz + 1.3, radius: 2.2 });
    }
    addSandbagEmplacement(-12, -8, 0.3, 4.8);
    addSandbagEmplacement(12, 12, -0.3, 4.8);
    addDestructibleBarrel(20, 48);
    addDestructibleCrate(-18, 18);
    addDestructibleBarricade(0, -18, 0);
  } else if (mapId === 'rail_station') {
    // Freight boxcars + Tanker cisterns along second track + Signal Gantry Bridge
    const trainMat = new THREE.MeshStandardMaterial({
      color: 0x3f4e3c,
      map: textures.rustedMetal,
      roughness: 0.65,
      metalness: 0.45,
    });
    const tankTrainMat = new THREE.MeshStandardMaterial({
      color: 0x52392d,
      map: textures.rustedMetal,
      roughness: 0.6,
      metalness: 0.5,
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
    // Tanker cistern cars on second track (x = 13)
    [-34, -14, 34].forEach((tz) => {
      const cis = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.35, 10.2, 12), tankTrainMat);
      cis.rotation.x = Math.PI / 2;
      cis.position.set(13, 2.7, tz);
      cis.castShadow = true;
      worldGroup.add(cis);
      collisions.occluders.push(cis);
      collisions.boxes.push({ minX: 11.5, maxX: 14.5, minZ: tz - 5.1, maxZ: tz + 5.1, maxY: 4.1 });
    });
    // Steel Signal Gantry Bridge spanning tracks at z = 2
    const gantryL = new THREE.Mesh(new THREE.BoxGeometry(0.4, 6.2, 0.4), steelMat);
    gantryL.position.set(3.2, 4.1, 2);
    const gantryR = new THREE.Mesh(new THREE.BoxGeometry(0.4, 6.2, 0.4), steelMat);
    gantryR.position.set(15.8, 4.1, 2);
    const gantryTop = new THREE.Mesh(new THREE.BoxGeometry(13.2, 0.65, 0.7), steelMat);
    gantryTop.position.set(9.5, 7.1, 2);
    const sigLamp = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.1, 0.3), toneMapped: false }));
    sigLamp.position.set(9.5, 6.6, 2);
    worldGroup.add(gantryL, gantryR, gantryTop, sigLamp);

    addSandbagEmplacement(-16, -24, 0.2, 4.4);
    addSandbagEmplacement(-8, 30, -0.2, 4.4);
    addDestructibleBarrel(18, 12);
    addDestructibleCrate(-18, 14);
    addDestructibleBarricade(-12, 6, 0.15);
  } else {
    // alpine_base: Radar Dome & Heated Pipe Manifold beside Hangars + Floodlight Beacons
    const domeY = groundHeightAt(-20, 62, mapId);
    const radBase = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.5, 3.0, 10), concreteMat);
    radBase.position.set(-20, domeY + 1.5, 62);
    const radSphere = new THREE.Mesh(new THREE.SphereGeometry(2.4, 14, 10), plasterMat);
    radSphere.position.set(-20, domeY + 4.4, 62);
    worldGroup.add(radBase, radSphere);
    collisions.cylinders.push({ x: -20, z: 62, radius: 2.6 });

    for (const [fx, fz] of [[-18, 18], [18, 18], [-18, 42], [18, 42]]) {
      const fy = groundHeightAt(fx, fz, mapId);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 7.5, 6), steelMat);
      pole.position.set(fx, fy + 3.75, fz);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.35, 0.35), warmLampMat);
      lamp.position.set(fx, fy + 7.5, fz);
      worldGroup.add(pole, lamp);
    }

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

  // --- 6B. EXTRA MAP LANDMARKS ---
  if (mapId === 'rural_village') {
    // Village wooden well & rural timber bus shelter
    const wy = groundHeightAt(8, 2, mapId);
    const wellRing = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 0.95, 10), brickMat);
    wellRing.position.set(8, wy + 0.48, 2);
    wellRing.castShadow = true;
    const wellPostL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.8, 0.14), woodMat);
    wellPostL.position.set(7.1, wy + 1.5, 2);
    const wellPostR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.8, 0.14), woodMat);
    wellPostR.position.set(8.9, wy + 1.5, 2);
    const wellRoof = new THREE.Mesh(new THREE.ConeGeometry(1.45, 0.95, 4), roofMat);
    wellRoof.rotation.y = Math.PI / 4;
    wellRoof.position.set(8, wy + 2.7, 2);
    worldGroup.add(wellRing, wellPostL, wellPostR, wellRoof);
    collisions.cylinders.push({ x: 8, z: 2, radius: 1.05 });

    const by = groundHeightAt(-8, -22, mapId);
    const busBack = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.2, 3.6), brickMat);
    busBack.position.set(-8, by + 1.1, -22);
    const busRoof = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.16, 3.8), metalSheetMat);
    busRoof.position.set(-7.3, by + 2.25, -22);
    const busBench = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.48, 2.8), woodMat);
    busBench.position.set(-7.6, by + 0.25, -22);
    worldGroup.add(busBack, busRoof, busBench);
    collisions.boxes.push({ minX: -8.2, maxX: -7.0, minZ: -23.8, maxZ: -20.2, maxY: by + 2.3 });
  } else if (mapId === 'industrial_zone') {
    const ty = groundHeightAt(-14, -18, mapId);
    const txBase = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.1, 2.2), steelMat);
    txBase.position.set(-14, ty + 1.05, -18);
    txBase.castShadow = true;
    worldGroup.add(txBase);
    for (const bx of [-14.8, -14, -13.2]) {
      const bush = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.65, 6), concreteMat);
      bush.position.set(bx, ty + 2.4, -18);
      worldGroup.add(bush);
    }
    collisions.boxes.push({ minX: -15.7, maxX: -12.3, minZ: -19.2, maxZ: -16.8, maxY: ty + 2.6 });
    collisions.covers.push({ x: -14, z: -15.4, radius: 1.8 });
  } else if (mapId === 'rail_station') {
    const wy = groundHeightAt(1.5, 44, mapId);
    const colBase = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 3.8, 8), steelMat);
    colBase.position.set(1.5, wy + 1.9, 44);
    const colArm = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 2.1, 6), steelMat);
    colArm.rotation.z = Math.PI / 2;
    colArm.position.set(2.4, wy + 3.6, 44);
    worldGroup.add(colBase, colArm);
    collisions.cylinders.push({ x: 1.5, z: 44, radius: 0.5 });
  }

  // --- 7. INTERACTIVE DOORS, GATES, WINDOWS, CONTAINERS & LIGHTS ---
  const doorMat = new THREE.MeshStandardMaterial({
    color: 0x4b3828,
    map: textures.wood,
    normalMap: textures.woodNormal,
    roughness: 0.72,
  });

  const addDoor = (
    hingeX: number,
    hingeY: number,
    hingeZ: number,
    width: number,
    height: number,
    steel = false,
    label?: string,
    rotY = 0
  ) => {
    const pivot = new THREE.Group();
    pivot.position.set(hingeX, hingeY, hingeZ);
    pivot.rotation.y = rotY;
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

    const cosR = Math.cos(rotY);
    const sinR = Math.sin(rotY);
    const endX = hingeX + width * cosR;
    const endZ = hingeZ - width * sinR;
    const colliderIndex = collisions.boxes.length;
    collisions.boxes.push({
      minX: Math.min(hingeX, endX) - 0.18,
      maxX: Math.max(hingeX, endX) + 0.18,
      minZ: Math.min(hingeZ, endZ) - 0.18,
      maxZ: Math.max(hingeZ, endZ) + 0.18,
      minY: hingeY,
      maxY: hingeY + height,
    });

    collisions.doors.push({
      id: `door-${collisions.doors.length}`,
      pivot,
      doorMesh: dMesh,
      hingePos: new THREE.Vector3((hingeX + endX) * 0.5, hingeY + 1.0, (hingeZ + endZ) * 0.5),
      closedYaw: rotY,
      openYaw: rotY + Math.PI * 0.52,
      currentYaw: rotY,
      isOpen: false,
      colliderIndex,
      label,
    });
  };

  // Interactive Yard Gates (ворота) and Wickets (калитки)
  const addYardGateWithPosts = (cx: number, cz: number, width: number, isWicket: boolean, steel = false, rotY = 0) => {
    const gy = groundHeightAt(cx, cz, mapId);
    const h = isWicket ? 1.35 : 2.15;
    const cosR = Math.cos(rotY);
    const sinR = Math.sin(rotY);
    for (const side of [-1, 1]) {
      const px = cx + side * (width * 0.5 + 0.16) * cosR;
      const pz = cz - side * (width * 0.5 + 0.16) * sinR;
      const post = new THREE.Mesh(
        new THREE.BoxGeometry(0.26, h + 0.2, 0.26),
        steel ? steelMat : woodMat
      );
      post.position.set(px, gy + (h + 0.2) * 0.5, pz);
      post.castShadow = true;
      worldGroup.add(post);
      collisions.cylinders.push({ x: px, z: pz, radius: 0.22 });
    }
    const hingeX = cx - width * 0.5 * cosR;
    const hingeZ = cz + width * 0.5 * sinR;
    addDoor(hingeX, gy, hingeZ, width, h, steel, isWicket ? 'Калитка' : 'Ворота', rotY);
  };

  if (mapId === 'rural_village') {
    addYardGateWithPosts(-14, -27, 2.8, false, false, 0);
    addYardGateWithPosts(15, -6, 1.35, true, false, 0);
    addYardGateWithPosts(-10, 21, 1.35, true, false, 0);
    addYardGateWithPosts(16, 40, 2.8, false, false, 0);
  } else if (mapId === 'farmlands') {
    addYardGateWithPosts(-11, -32, 3.2, false, false, 0);
    addYardGateWithPosts(12, 48, 3.2, false, false, 0);
  } else if (mapId === 'alpine_base' || mapId === 'industrial_zone') {
    addYardGateWithPosts(0, -26, 3.8, false, true, 0);
    addYardGateWithPosts(-18, -21, 1.35, true, true, Math.PI * 0.5);
  } else if (mapId === 'forest_frontier') {
    addYardGateWithPosts(12, 24, 1.4, true, false, 0);
  }

  const addSearchableContainer = (
    x: number,
    y: number,
    z: number,
    kind: 'locker' | 'cabinet' | 'ammo_crate' | 'med_cabinet',
    lootType: 'ammo' | 'medkit' | 'armor' | 'grenade',
    rotY = 0
  ) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    const doorPivot = new THREE.Group();

    if (kind === 'locker') {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.85, 0.58), steelMat);
      body.position.y = 0.925;
      body.castShadow = true;
      doorPivot.position.set(-0.41, 0.925, 0.3);
      const d = new THREE.Mesh(new THREE.BoxGeometry(0.82, 1.78, 0.05), metalSheetMat);
      d.position.set(0.41, 0, 0);
      doorPivot.add(d);
      g.add(body, doorPivot);
    } else if (kind === 'med_cabinet') {
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(0.64, 0.78, 0.28),
        new THREE.MeshStandardMaterial({ color: 0xd8dfd6, roughness: 0.55 })
      );
      body.position.y = 1.35;
      const cross = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.08, 0.04),
        new THREE.MeshStandardMaterial({ color: 0xb52b2b, roughness: 0.45 })
      );
      cross.position.set(0.32, 0, 0.16);
      const crossV = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.24, 0.04),
        new THREE.MeshStandardMaterial({ color: 0xb52b2b, roughness: 0.45 })
      );
      crossV.position.set(0.32, 0, 0.16);
      doorPivot.position.set(-0.32, 1.35, 0.15);
      doorPivot.add(cross, crossV);
      g.add(body, doorPivot);
    } else if (kind === 'ammo_crate') {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.46, 0.54), crateMat);
      body.position.y = 0.23;
      body.castShadow = true;
      doorPivot.position.set(0, 0.46, -0.26);
      const lid = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.07, 0.56), crateMat);
      lid.position.set(0, 0.035, 0.26);
      doorPivot.add(lid);
      g.add(body, doorPivot);
    } else {
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.45, 0.52), doorMat);
      body.position.y = 0.725;
      body.castShadow = true;
      doorPivot.position.set(-0.48, 0.725, 0.27);
      const d = new THREE.Mesh(new THREE.BoxGeometry(0.94, 1.38, 0.05), woodMat);
      d.position.set(0.48, 0, 0);
      doorPivot.add(d);
      g.add(body, doorPivot);
    }

    worldGroup.add(g);
    const label =
      kind === 'locker'
        ? 'Металлический шкаф'
        : kind === 'med_cabinet'
        ? 'Настенная аптечка'
        : kind === 'ammo_crate'
        ? 'Ящик снабжения'
        : 'Деревянный шкаф';
    collisions.containers.push({
      id: `cont-${collisions.containers.length}`,
      kind,
      mesh: g,
      doorPivot,
      pos: new THREE.Vector3(x, y + 0.9, z),
      searched: false,
      lootType,
      label,
    });
  };

  const addWallLightSwitch = (
    parentGroup: THREE.Group,
    cx: number,
    gy: number,
    cz: number,
    swLocal: THREE.Vector3,
    lampLocal: THREE.Vector3,
    radius = 12,
    color = 0xffd28e,
    label = 'Освещение помещения'
  ) => {
    const swMat = new THREE.MeshStandardMaterial({
      color: 0x2f3532,
      emissive: 0x356942,
      emissiveIntensity: 0.7,
      roughness: 0.5,
    });
    const swMesh = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.24, 0.08), swMat);
    swMesh.position.copy(swLocal);
    parentGroup.add(swMesh);

    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xfff0cc,
      emissive: color,
      emissiveIntensity: 1.5,
      roughness: 0.35,
    });
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.34, 0.14, 10), steelMat);
    shade.position.copy(lampLocal);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), bulbMat);
    bulb.position.set(lampLocal.x, lampLocal.y - 0.07, lampLocal.z);
    parentGroup.add(shade, bulb);

    collisions.wallLights.push({
      id: `wlight-${collisions.wallLights.length}`,
      switchMesh: swMesh,
      emissiveMats: [bulbMat, swMat],
      pos: new THREE.Vector3(cx + swLocal.x, gy + swLocal.y, cz + swLocal.z),
      lightPos: new THREE.Vector3(cx + lampLocal.x, gy + lampLocal.y - 0.18, cz + lampLocal.z),
      isOn: true,
      radius,
      color,
      label,
    });
  };

  const addOpenableCasementWindow = (
    parentGroup: THREE.Group,
    wx: number,
    wy: number,
    wz: number,
    worldBaseX: number,
    worldBaseY: number,
    worldBaseZ: number,
    width: number,
    height: number
  ) => {
    const fTop = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, width + 0.12), woodMat);
    fTop.position.set(wx, wy + height * 0.5, wz);
    const fBot = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, width + 0.12), woodMat);
    fBot.position.set(wx, wy - height * 0.5, wz);
    parentGroup.add(fTop, fBot);

    const pivot = new THREE.Group();
    pivot.position.set(wx, wy, wz - width * 0.5);
    const sashFrame = new THREE.Mesh(new THREE.BoxGeometry(0.08, height - 0.04, 0.06), woodMat);
    sashFrame.position.set(0, 0, width * 0.5);
    const glassMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.035, height - 0.08, width - 0.08),
      windowGlassMat
    );
    glassMesh.position.set(0, 0, width * 0.5);
    pivot.add(sashFrame, glassMesh);
    parentGroup.add(pivot);

    const winIndex = collisions.windows.length;
    collisions.windows.push({
      id: `win-${winIndex}`,
      pivot,
      glassMesh,
      hingePos: new THREE.Vector3(worldBaseX + wx, worldBaseY + wy, worldBaseZ + wz),
      closedYaw: 0,
      openYaw: wx < 0 ? -Math.PI * 0.46 : Math.PI * 0.46,
      currentYaw: 0,
      isOpen: false,
      broken: false,
    });

    collisions.destructibles.push({
      id: `glass-${collisions.destructibles.length}`,
      kind: 'glass',
      mesh: glassMesh,
      pos: new THREE.Vector3(worldBaseX + wx, worldBaseY + wy, worldBaseZ + wz),
      hp: 12,
      maxHp: 12,
      radius: Math.max(width, height) * 0.5,
      destroyed: false,
      colliderIndex: winIndex,
    });
  };

  /**
   * Punches real rectangular window bays into an X/Z wall instead of fake pasted black decals.
   */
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
    winH = 1.15,
    openable = false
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

    if (openable) {
      addOpenableCasementWindow(
        g,
        sideX,
        baseY + winBottom + winH * 0.5,
        0,
        cx,
        gy,
        cz,
        winW - 0.08,
        winH - 0.08
      );
    } else {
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
    }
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
      addWallLightSwitch(
        g,
        cx,
        gy,
        cz,
        new THREE.Vector3(-w * 0.44, 1.4, d * 0.38),
        new THREE.Vector3(0, wallH - 0.3, 0),
        15,
        0xfff2d2,
        'Свет в ангаре'
      );
      addSearchableContainer(cx + w * 0.34, gy + 0.34, cz - 1.5, 'ammo_crate', 'ammo', -Math.PI * 0.5);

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
      addWallLightSwitch(
        g,
        cx,
        gy,
        cz,
        new THREE.Vector3(1.45, baseY + 1.35, d * 0.44),
        new THREE.Vector3(0, baseY + bH - 0.2, 0),
        11,
        0xffdf9e,
        'Свет бункера'
      );
      addSearchableContainer(cx + w * 0.32, gy + baseY, cz - d * 0.25, 'locker', 'armor', -Math.PI * 0.5);
      addSearchableContainer(cx - w * 0.3, gy + baseY, cz + d * 0.2, 'med_cabinet', 'medkit', Math.PI * 0.5);

      collisions.occluders.push(backW, leftW, rightW, fL, fR);
      worldGroup.add(g);

      addDoor(cx - 1.0, gy + baseY, cz + d * 0.5, 2.0, 2.5, true, 'Бронедверь');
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

    addWallWithWindowBayAt(g, cx, gy, cz, baseY, -w * 0.5, d, floorH, t, wallMat, 1.65, 1.2, !ruined);
    addWallWithWindowBayAt(g, cx, gy, cz, baseY, w * 0.5, d, floorH, t, wallMat, 1.65, 1.2, !ruined);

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

      addWallLightSwitch(
        g,
        cx,
        gy,
        cz,
        new THREE.Vector3(doorW * 0.5 + 0.45, baseY + 1.35, d * 0.5 - 0.25),
        new THREE.Vector3(0, baseY + floorH - 0.25, 0),
        11,
        0xffe4ad,
        'Свет в доме'
      );
      addSearchableContainer(
        cx + w * 0.33,
        gy + baseY,
        cz - d * 0.32,
        isStation ? 'locker' : 'cabinet',
        isStation ? 'armor' : 'ammo',
        0
      );
      if (seeded(cx * 17 + cz * 31) > 0.35) {
        addSearchableContainer(
          cx - w * 0.34,
          gy + baseY,
          cz + d * 0.28,
          seeded(cx + cz) > 0.5 ? 'med_cabinet' : 'ammo_crate',
          seeded(cx + cz) > 0.5 ? 'medkit' : 'grenade',
          Math.PI * 0.5
        );
      }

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
    cullableChunks,
  };
}
