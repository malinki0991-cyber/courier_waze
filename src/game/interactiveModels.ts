import * as THREE from 'three';
import { GameTextureSet } from './textures';
import {
  FlyingObjectKind,
  FlyingObjectVariant,
  PhysicsPropKind,
  PlaceableObjectType,
  SoilType,
} from './types';

export interface PlaceableCatalogItem {
  type: PlaceableObjectType;
  label: string;
  shortLabel: string;
  category: 'light' | 'camp' | 'cover' | 'tech';
  halfW: number;
  halfD: number;
  height: number;
  blocksMovement: boolean;
  canTogglePower: boolean;
  defaultPoweredOn: boolean;
  lightColor?: number;
  lightIntensity?: number;
  lightDistance?: number;
  lightOffset?: [number, number, number];
}

export const PLACEABLE_CATALOG: PlaceableCatalogItem[] = [
  {
    type: 'street_light',
    label: 'Фонарный столб',
    shortLabel: 'Фонарь',
    category: 'light',
    halfW: 0.35,
    halfD: 0.35,
    height: 4.8,
    blocksMovement: true,
    canTogglePower: true,
    defaultPoweredOn: true,
    lightColor: 0xffd596,
    lightIntensity: 18,
    lightDistance: 32,
    lightOffset: [0, 4.35, 0.85],
  },
  {
    type: 'portable_lamp',
    label: 'Переносная прожектор-лампа',
    shortLabel: 'Лампа',
    category: 'light',
    halfW: 0.45,
    halfD: 0.45,
    height: 1.9,
    blocksMovement: false,
    canTogglePower: true,
    defaultPoweredOn: true,
    lightColor: 0xe6f2ff,
    lightIntensity: 14,
    lightDistance: 26,
    lightOffset: [0, 1.78, 0.18],
  },
  {
    type: 'tent',
    label: 'Армейская палатка',
    shortLabel: 'Палатка',
    category: 'camp',
    halfW: 2.1,
    halfD: 2.5,
    height: 2.6,
    blocksMovement: true,
    canTogglePower: true,
    defaultPoweredOn: true,
    lightColor: 0xffb86c,
    lightIntensity: 8.5,
    lightDistance: 13,
    lightOffset: [0, 2.05, 0],
  },
  {
    type: 'crate',
    label: 'Грузовой ящик',
    shortLabel: 'Ящик',
    category: 'camp',
    halfW: 0.65,
    halfD: 0.55,
    height: 0.85,
    blocksMovement: true,
    canTogglePower: false,
    defaultPoweredOn: false,
  },
  {
    type: 'table',
    label: 'Штабной стол',
    shortLabel: 'Стол',
    category: 'camp',
    halfW: 0.95,
    halfD: 0.55,
    height: 0.82,
    blocksMovement: true,
    canTogglePower: false,
    defaultPoweredOn: false,
  },
  {
    type: 'chair',
    label: 'Полевой стул',
    shortLabel: 'Стул',
    category: 'camp',
    halfW: 0.34,
    halfD: 0.34,
    height: 0.88,
    blocksMovement: false,
    canTogglePower: false,
    defaultPoweredOn: false,
  },
  {
    type: 'bench',
    label: 'Лагерная скамейка',
    shortLabel: 'Скамейка',
    category: 'camp',
    halfW: 1.05,
    halfD: 0.4,
    height: 0.85,
    blocksMovement: true,
    canTogglePower: false,
    defaultPoweredOn: false,
  },
  {
    type: 'container',
    label: 'Стальной контейнер',
    shortLabel: 'Контейнер',
    category: 'cover',
    halfW: 1.3,
    halfD: 2.9,
    height: 2.55,
    blocksMovement: true,
    canTogglePower: false,
    defaultPoweredOn: false,
  },
  {
    type: 'cover_sandbags',
    label: 'Укрытие из мешков с песком',
    shortLabel: 'Укрытие',
    category: 'cover',
    halfW: 1.65,
    halfD: 0.52,
    height: 1.18,
    blocksMovement: true,
    canTogglePower: false,
    defaultPoweredOn: false,
  },
  {
    type: 'generator',
    label: 'Дизель-генератор',
    shortLabel: 'Генератор',
    category: 'tech',
    halfW: 0.72,
    halfD: 0.52,
    height: 0.98,
    blocksMovement: true,
    canTogglePower: true,
    defaultPoweredOn: true,
    lightColor: 0x7effa2,
    lightIntensity: 2.2,
    lightDistance: 6,
    lightOffset: [0.35, 0.75, 0],
  },
  {
    type: 'radio_station',
    label: 'Полевая радиостанция',
    shortLabel: 'Радиостанция',
    category: 'tech',
    halfW: 0.65,
    halfD: 0.45,
    height: 3.1,
    blocksMovement: true,
    canTogglePower: true,
    defaultPoweredOn: true,
    lightColor: 0x4be0ff,
    lightIntensity: 2.8,
    lightDistance: 7.5,
    lightOffset: [0, 1.08, 0.25],
  },
  {
    type: 'watchtower_shelter',
    label: 'Наблюдательный пост',
    shortLabel: 'Сооружение',
    category: 'cover',
    halfW: 1.55,
    halfD: 1.55,
    height: 3.8,
    blocksMovement: true,
    canTogglePower: true,
    defaultPoweredOn: true,
    lightColor: 0xffcf87,
    lightIntensity: 11,
    lightDistance: 16,
    lightOffset: [0, 3.18, 0],
  },
  {
    type: 'campfire',
    label: 'Походный костёр',
    shortLabel: 'Костёр',
    category: 'light',
    halfW: 0.68,
    halfD: 0.68,
    height: 0.65,
    blocksMovement: false,
    canTogglePower: true,
    defaultPoweredOn: true,
    lightColor: 0xff8232,
    lightIntensity: 15,
    lightDistance: 20,
    lightOffset: [0, 0.65, 0],
  },
];

export const SOIL_LABELS: Record<SoilType, string> = {
  dirt: 'Земля',
  sand: 'Песок',
  snow: 'Снег',
  mud: 'Грязь',
};

export function getPlaceableMeta(type: PlaceableObjectType): PlaceableCatalogItem {
  return PLACEABLE_CATALOG.find((item) => item.type === type) ?? PLACEABLE_CATALOG[0];
}

export interface BuiltPlaceableRig {
  root: THREE.Group;
  bulbMeshes: THREE.Mesh[];
  emissiveColors: number[];
  haloSprite?: THREE.Sprite;
  flameGroup?: THREE.Group;
  light?: THREE.PointLight;
  meta: PlaceableCatalogItem;
}

export function createPlaceableObjectMesh(
  type: PlaceableObjectType,
  textures: GameTextureSet,
  poweredOn: boolean,
  withLight = true
): BuiltPlaceableRig {
  const meta = getPlaceableMeta(type);
  const root = new THREE.Group();
  const bulbMeshes: THREE.Mesh[] = [];
  const emissiveColors: number[] = [];
  let haloSprite: THREE.Sprite | undefined;
  let flameGroup: THREE.Group | undefined;

  const steelDark = new THREE.MeshStandardMaterial({
    color: 0x2a2f34,
    map: textures.rustedMetal,
    roughness: 0.45,
    metalness: 0.78,
  });
  const oliveMetal = new THREE.MeshStandardMaterial({
    color: 0x3b4834,
    map: textures.rustedMetal,
    roughness: 0.56,
    metalness: 0.45,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0x8f6b47,
    map: textures.wood,
    normalMap: textures.woodNormal,
    roughness: 0.78,
  });
  const canvasOlive = new THREE.MeshStandardMaterial({
    color: 0x4d5a3e,
    map: textures.sandbag,
    roughness: 0.9,
    side: THREE.DoubleSide,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x7b7e78,
    map: textures.concrete,
    roughness: 0.88,
  });

  const registerBulb = (mesh: THREE.Mesh, onHex: number) => {
    bulbMeshes.push(mesh);
    emissiveColors.push(onHex);
    const mat = mesh.material as THREE.MeshStandardMaterial;
    mat.emissive.setHex(poweredOn ? onHex : 0x000000);
    mat.emissiveIntensity = poweredOn ? 2.4 : 0;
  };

  if (type === 'street_light') {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 0.55, 10), concreteMat);
    base.position.y = 0.275;
    base.castShadow = true;
    const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.08, 10), steelDark);
    flange.position.y = 0.59;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.1, 3.9, 10), steelDark);
    pole.position.y = 2.55;
    pole.castShadow = true;
    const jBox = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.28, 0.14), oliveMetal);
    jBox.position.set(0, 1.45, 0.1);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 1.05, 8), steelDark);
    arm.rotation.x = Math.PI / 2 - 0.22;
    arm.position.set(0, 4.46, 0.44);
    const hood = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.11, 0.52), steelDark);
    hood.position.set(0, 4.55, 0.86);
    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xfff0cf,
      roughness: 0.2,
    });
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.36), bulbMat);
    bulb.position.set(0, 4.48, 0.86);
    registerBulb(bulb, 0xffd28a);
    root.add(base, flange, pole, jBox, arm, hood, bulb);
  } else if (type === 'portable_lamp') {
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.14, 8), steelDark);
    hub.position.y = 0.72;
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3;
      const leg = new THREE.Mesh(
        new THREE.CylinderGeometry(0.02, 0.022, 0.86, 6),
        new THREE.MeshStandardMaterial({ color: 0xc29327, roughness: 0.45, metalness: 0.5 })
      );
      leg.position.set(Math.sin(a) * 0.24, 0.36, Math.cos(a) * 0.24);
      leg.rotation.set(Math.cos(a) * 0.52, 0, -Math.sin(a) * 0.52);
      root.add(leg);
    }
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.032, 0.96, 8), steelDark);
    mast.position.y = 1.22;
    const battery = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.18), oliveMetal);
    battery.position.set(0, 0.82, -0.02);
    const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.06, 0.08), steelDark);
    yoke.position.set(0, 1.72, 0.02);
    const head = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.24, 0.15),
      new THREE.MeshStandardMaterial({ color: 0xd49d28, roughness: 0.42, metalness: 0.55 })
    );
    head.position.set(0, 1.82, 0.06);
    const lensMat = new THREE.MeshStandardMaterial({ color: 0xf4faff, roughness: 0.15 });
    const lens = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.18, 0.03), lensMat);
    lens.position.set(0, 1.82, 0.14);
    registerBulb(lens, 0xdfefff);
    root.add(hub, mast, battery, yoke, head, lens);
  } else if (type === 'tent') {
    // Groundsheet
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(4.0, 0.06, 4.8),
      new THREE.MeshStandardMaterial({ color: 0x2b3126, roughness: 0.92 })
    );
    floor.position.y = 0.03;
    // Frame poles
    const corners: [number, number][] = [
      [-1.9, -2.3],
      [1.9, -2.3],
      [-1.9, 2.3],
      [1.9, 2.3],
    ];
    for (const [cx, cz] of corners) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.45, 6), steelDark);
      post.position.set(cx, 0.725, cz);
      root.add(post);
    }
    const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 4.75, 8), steelDark);
    ridge.rotation.x = Math.PI / 2;
    ridge.position.set(0, 2.45, 0);
    // Side walls
    const wallL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.4, 4.7), canvasOlive);
    wallL.position.set(-1.92, 0.72, 0);
    const wallR = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.4, 4.7), canvasOlive);
    wallR.position.set(1.92, 0.72, 0);
    const wallBack = new THREE.Mesh(new THREE.BoxGeometry(3.88, 1.42, 0.06), canvasOlive);
    wallBack.position.set(0, 0.72, -2.32);
    // Pitched roof slopes
    const roofL = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.06, 4.92), canvasOlive);
    roofL.position.set(-0.98, 1.93, 0);
    roofL.rotation.z = 0.5;
    roofL.castShadow = true;
    const roofR = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.06, 4.92), canvasOlive);
    roofR.position.set(0.98, 1.93, 0);
    roofR.rotation.z = -0.5;
    roofR.castShadow = true;
    // Interior cot + hanging lantern
    const cot = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.34, 1.95), oliveMetal);
    cot.position.set(-1.15, 0.22, -0.5);
    const lantern = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.11, 0.22, 8),
      new THREE.MeshStandardMaterial({ color: 0xffdfaa, roughness: 0.2 })
    );
    lantern.position.set(0, 2.15, 0);
    registerBulb(lantern, 0xffaa55);
    root.add(floor, ridge, wallL, wallR, wallBack, roofL, roofR, cot, lantern);
  } else if (type === 'crate') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.82, 1.02), woodMat);
    body.position.y = 0.41;
    body.castShadow = true;
    body.receiveShadow = true;
    const lid = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.08, 1.08), woodMat);
    lid.position.y = 0.83;
    root.add(body, lid);
    for (const sx of [-0.58, 0.58]) {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.86, 1.09), steelDark);
      strap.position.set(sx, 0.44, 0);
      root.add(strap);
    }
    const latch = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.06), steelDark);
    latch.position.set(0, 0.72, 0.54);
    root.add(latch);
  } else if (type === 'table') {
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.08, 1.02), woodMat);
    top.position.y = 0.78;
    top.castShadow = true;
    const trim = new THREE.Mesh(new THREE.BoxGeometry(1.89, 0.04, 1.06), steelDark);
    trim.position.y = 0.76;
    root.add(top, trim);
    for (const lx of [-0.78, 0.78]) {
      for (const lz of [-0.42, 0.42]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.76, 6), steelDark);
        leg.position.set(lx, 0.38, lz);
        root.add(leg);
      }
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.84), steelDark);
      brace.position.set(lx, 0.25, 0);
      root.add(brace);
    }
    const mapSheet = new THREE.Mesh(
      new THREE.PlaneGeometry(0.75, 0.52),
      new THREE.MeshStandardMaterial({ color: 0xd5c9a8, roughness: 0.9 })
    );
    mapSheet.rotation.x = -Math.PI / 2;
    mapSheet.rotation.z = 0.15;
    mapSheet.position.set(-0.15, 0.825, 0.02);
    root.add(mapSheet);
  } else if (type === 'chair') {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.05, 0.5), woodMat);
    seat.position.y = 0.46;
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.38, 0.05), woodMat);
    back.position.set(0, 0.74, -0.22);
    back.rotation.x = -0.12;
    root.add(seat, back);
    for (const lx of [-0.22, 0.22]) {
      const fLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.46, 6), steelDark);
      fLeg.position.set(lx, 0.23, 0.2);
      const bLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.88, 6), steelDark);
      bLeg.position.set(lx, 0.44, -0.21);
      root.add(fLeg, bLeg);
    }
  } else if (type === 'bench') {
    for (const px of [-0.88, 0.88]) {
      const legA = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.44, 0.62), steelDark);
      legA.position.set(px, 0.22, 0);
      const postB = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.46, 0.07), steelDark);
      postB.position.set(px, 0.65, -0.26);
      root.add(legA, postB);
    }
    for (const sz of [-0.14, 0.04, 0.22]) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.045, 0.14), woodMat);
      slat.position.set(0, 0.45, sz);
      root.add(slat);
    }
    for (const by of [0.64, 0.81]) {
      const bSlat = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.12, 0.045), woodMat);
      bSlat.position.set(0, by, -0.22);
      root.add(bSlat);
    }
  } else if (type === 'container') {
    const hullMat = new THREE.MeshStandardMaterial({
      color: 0x3b5346,
      map: textures.rustedMetal,
      normalMap: textures.metalNormal,
      roughness: 0.64,
      metalness: 0.58,
    });
    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.48, 2.48, 5.75), hullMat);
    hull.position.y = 1.24;
    hull.castShadow = true;
    hull.receiveShadow = true;
    root.add(hull);
    for (let r = -2.4; r <= 2.4; r += 0.48) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(2.56, 2.34, 0.1), hullMat);
      rib.position.set(0, 1.24, r);
      root.add(rib);
    }
    for (const rx of [-0.55, 0.55]) {
      const lockBar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.32, 6), steelDark);
      lockBar.position.set(rx, 1.24, 2.9);
      root.add(lockBar);
    }
  } else if (type === 'cover_sandbags') {
    const bagMat = new THREE.MeshStandardMaterial({
      color: 0xb19c72,
      map: textures.sandbag,
      roughness: 0.94,
    });
    for (let row = 0; row < 4; row++) {
      const count = row % 2 === 0 ? 5 : 4;
      for (let i = 0; i < count; i++) {
        const bag = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.24, 0.46), bagMat);
        const offsetX = (i - (count - 1) * 0.5) * 0.62;
        bag.position.set(offsetX, 0.12 + row * 0.23, (row % 2) * 0.04 - 0.02);
        bag.rotation.y = (Math.sin(row * 7 + i) * 0.05);
        bag.castShadow = true;
        root.add(bag);
      }
    }
    for (const sx of [-1.25, 0, 1.25]) {
      const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.15, 6), woodMat);
      stake.position.set(sx, 0.58, -0.26);
      root.add(stake);
    }
  } else if (type === 'generator') {
    const skids = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.08, 0.96), steelDark);
    skids.position.y = 0.04;
    const engine = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.56, 0.72), oliveMetal);
    engine.position.y = 0.38;
    engine.castShadow = true;
    const tank = new THREE.Mesh(
      new THREE.BoxGeometry(0.84, 0.18, 0.62),
      new THREE.MeshStandardMaterial({ color: 0x7b3326, roughness: 0.52, metalness: 0.4 })
    );
    tank.position.set(-0.08, 0.76, 0);
    const muffler = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.46, 8), steelDark);
    muffler.position.set(0.42, 0.82, -0.2);
    const frameTop = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.05, 0.92), steelDark);
    frameTop.position.y = 0.92;
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, 0.46), steelDark);
    panel.position.set(0.55, 0.52, 0);
    const led = new THREE.Mesh(
      new THREE.SphereGeometry(0.036, 8, 8),
      new THREE.MeshStandardMaterial({ color: 0x45ff82, roughness: 0.2 })
    );
    led.position.set(0.58, 0.6, 0.12);
    registerBulb(led, 0x3ef77a);
    root.add(skids, engine, tank, muffler, frameTop, panel, led);
  } else if (type === 'radio_station') {
    const desk = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.76, 0.72), oliveMetal);
    desk.position.y = 0.38;
    desk.castShadow = true;
    const unit = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.42, 0.52), steelDark);
    unit.position.set(0, 0.97, -0.04);
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.38, 0.18),
      new THREE.MeshStandardMaterial({ color: 0x2cc8f0, roughness: 0.2 })
    );
    screen.position.set(-0.14, 1.0, 0.225);
    registerBulb(screen, 0x34d4ff);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.036, 2.2, 8), steelDark);
    mast.position.set(0.42, 2.0, -0.18);
    const crossBar = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.025, 0.025), steelDark);
    crossBar.position.set(0.42, 2.92, -0.18);
    root.add(desk, unit, screen, mast, crossBar);
  } else if (type === 'watchtower_shelter') {
    for (const px of [-1.35, 1.35]) {
      for (const pz of [-1.35, 1.35]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 3.65, 8), woodMat);
        post.position.set(px, 1.825, pz);
        post.castShadow = true;
        root.add(post);
      }
    }
    const deck = new THREE.Mesh(new THREE.BoxGeometry(2.96, 0.14, 2.96), woodMat);
    deck.position.y = 1.65;
    deck.castShadow = true;
    deck.receiveShadow = true;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(3.26, 0.12, 3.26), oliveMetal);
    roof.position.y = 3.62;
    roof.rotation.x = 0.06;
    roof.castShadow = true;
    // Waist parapet
    const pF = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.88, 0.14), woodMat);
    pF.position.set(0, 2.15, 1.38);
    const pB = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.88, 0.14), woodMat);
    pB.position.set(0, 2.15, -1.38);
    const pL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.88, 2.68), woodMat);
    pL.position.set(-1.38, 2.15, 0);
    const pR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.88, 2.68), woodMat);
    pR.position.set(1.38, 2.15, 0);
    // Ladder on back-right
    for (let r = 0; r < 6; r++) {
      const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.56, 6), steelDark);
      rung.rotation.z = Math.PI / 2;
      rung.position.set(0, 0.28 + r * 0.26, -1.52);
      root.add(rung);
    }
    const lamp = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xffe4b3, roughness: 0.2 })
    );
    lamp.position.set(0, 3.45, 0);
    registerBulb(lamp, 0xffca7a);
    root.add(deck, roof, pF, pB, pL, pR, lamp);
  } else if (type === 'campfire') {
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI * 2) / 10;
      const stone = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.14 + (i % 3) * 0.025, 0),
        concreteMat
      );
      stone.position.set(Math.cos(a) * 0.52, 0.09, Math.sin(a) * 0.52);
      root.add(stone);
    }
    for (let i = 0; i < 4; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.85, 7), woodMat);
      log.position.set(0, 0.14, 0);
      log.rotation.set(Math.PI / 2 - 0.3, (i * Math.PI) / 4, 0);
      root.add(log);
    }
    const emberBed = new THREE.Mesh(
      new THREE.CylinderGeometry(0.38, 0.42, 0.07, 12),
      new THREE.MeshStandardMaterial({ color: 0x3b1709, roughness: 0.8 })
    );
    emberBed.position.y = 0.04;
    registerBulb(emberBed, 0xff5412);
    root.add(emberBed);

    flameGroup = new THREE.Group();
    const flameMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.6, 1.05, 0.25),
      transparent: true,
      opacity: 0.88,
      toneMapped: false,
    });
    for (let f = 0; f < 3; f++) {
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(0.14 - f * 0.025, 0.45 - f * 0.06, 7),
        flameMat
      );
      cone.position.set((f - 1) * 0.07, 0.28 + f * 0.04, (f % 2 === 0 ? 1 : -1) * 0.04);
      flameGroup.add(cone);
    }
    flameGroup.visible = poweredOn;
    root.add(flameGroup);
  }

  if (meta.lightColor && meta.lightOffset) {
    const haloMat = new THREE.SpriteMaterial({
      map: textures.spark,
      color: meta.lightColor,
      transparent: true,
      opacity: poweredOn ? 0.65 : 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    haloSprite = new THREE.Sprite(haloMat);
    haloSprite.position.set(meta.lightOffset[0], meta.lightOffset[1], meta.lightOffset[2]);
    haloSprite.scale.setScalar(type === 'street_light' || type === 'portable_lamp' ? 1.4 : 0.85);
    haloSprite.visible = poweredOn;
    root.add(haloSprite);
  }

  let light: THREE.PointLight | undefined;
  if (withLight && meta.lightColor && meta.lightIntensity && meta.lightDistance && meta.lightOffset) {
    light = new THREE.PointLight(
      meta.lightColor,
      poweredOn ? meta.lightIntensity : 0,
      meta.lightDistance,
      1.6
    );
    light.position.set(meta.lightOffset[0], meta.lightOffset[1], meta.lightOffset[2]);
    light.castShadow = false; // Dynamically budgeted by engine to nearest 2 active powered lights
    light.shadow.mapSize.set(512, 512);
    light.shadow.bias = -0.002;
    root.add(light);
  }

  return {
    root,
    bulbMeshes,
    emissiveColors,
    haloSprite,
    flameGroup,
    light,
    meta,
  };
}

export function createBuildGhostPreview(
  type: PlaceableObjectType,
  textures: GameTextureSet
): { root: THREE.Group; setValid: (valid: boolean) => void } {
  const built = createPlaceableObjectMesh(type, textures, false, false);
  const ghostMat = new THREE.MeshBasicMaterial({
    color: 0x56f28d,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    wireframe: false,
  });
  built.root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.material = ghostMat;
      obj.castShadow = false;
      obj.receiveShadow = false;
    } else if (obj instanceof THREE.Sprite) {
      obj.visible = false;
    }
  });
  return {
    root: built.root,
    setValid: (valid: boolean) => {
      ghostMat.color.setHex(valid ? 0x56f28d : 0xeb5757);
    },
  };
}

export interface BuiltFlyingObjectRig {
  root: THREE.Group;
  propeller: THREE.Group;
  smokeAnchor: THREE.Object3D;
  navLightL: THREE.Mesh;
  navLightR: THREE.Mesh;
  tailStrobe: THREE.Mesh;
  elevonL: THREE.Mesh;
  elevonR: THREE.Mesh;
  exhaustGlow: THREE.Mesh;
  damageOverlay: THREE.Group;
}

export function createFlyingObjectModel(
  kind: FlyingObjectKind,
  textures: GameTextureSet,
  variant: FlyingObjectVariant = 'night_slate'
): BuiltFlyingObjectRig {
  const root = new THREE.Group();
  const liveryMap =
    variant === 'desert_ochre'
      ? textures.uavDesert
      : kind === 'geran' || variant === 'night_slate'
      ? textures.uavPanel
      : textures.rustedMetal;

  const fuselageColor =
    kind === 'geran'
      ? variant === 'desert_ochre'
        ? 0xd6c7a8
        : variant === 'olive_tactical'
        ? 0x626b55
        : 0xffffff
      : kind === 'recon_wing'
      ? 0x6c777e
      : 0x6d735c;

  const hullMat = new THREE.MeshStandardMaterial({
    color: fuselageColor,
    map: liveryMap,
    normalMap: textures.metalNormal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.44,
    metalness: 0.46,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color:
      kind === 'geran'
        ? variant === 'desert_ochre'
          ? 0x9b4528
          : 0xa43426
        : 0x262b2e,
    roughness: 0.48,
    metalness: 0.36,
  });
  const propMat = new THREE.MeshStandardMaterial({
    color: 0x141618,
    roughness: 0.36,
    metalness: 0.72,
  });
  const glassCamMat = new THREE.MeshStandardMaterial({
    color: 0x16242b,
    roughness: 0.12,
    metalness: 0.8,
  });

  const damageOverlay = new THREE.Group();
  damageOverlay.visible = false;
  const charMat = new THREE.MeshStandardMaterial({
    color: 0x161412,
    roughness: 0.94,
    metalness: 0.1,
    transparent: true,
    opacity: 0.88,
  });

  let elevonL: THREE.Mesh;
  let elevonR: THREE.Mesh;
  let wingSpanHalf = 1.5;
  let wingTipZ = 0.9;

  if (kind === 'geran') {
    // Detailed stylized arcade delta-wing UAV ("Герань")
    wingSpanHalf = 1.68;
    wingTipZ = 1.05;

    // Contoured tapered central body + dorsal spine rib + ventral scoop
    const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.23, 2.85, 12), hullMat);
    fuselage.rotation.x = Math.PI / 2;
    fuselage.scale.set(1.18, 1, 0.84);
    fuselage.castShadow = true;

    const dorsalRib = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 2.05), trimMat);
    dorsalRib.position.set(0, 0.17, 0.08);

    const bellyScoop = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.16, 0.78), propMat);
    bellyScoop.position.set(0, -0.17, 0.42);

    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.175, 0.78, 12), trimMat);
    nose.rotation.x = -Math.PI / 2;
    nose.scale.set(1.06, 1, 0.88);
    nose.position.z = -1.78;

    // Pitot probe & optic sensor dome
    const pitot = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.34, 6), propMat);
    pitot.rotation.x = -Math.PI / 2;
    pitot.position.set(0, 0.02, -2.28);
    const bellyOptic = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), glassCamMat);
    bellyOptic.position.set(0, -0.13, -1.05);

    // Swept cropped delta wing with beveled edge
    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, -1.42);
    wingShape.lineTo(1.66, 0.88);
    wingShape.lineTo(1.66, 1.28);
    wingShape.lineTo(0.24, 1.28);
    wingShape.lineTo(0, 0.92);
    wingShape.lineTo(-0.24, 1.28);
    wingShape.lineTo(-1.66, 1.28);
    wingShape.lineTo(-1.66, 0.88);
    wingShape.closePath();

    const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
      depth: 0.06,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.018,
      bevelThickness: 0.014,
    });
    const wing = new THREE.Mesh(wingGeo, hullMat);
    wing.rotation.x = Math.PI / 2;
    wing.position.y = 0.02;
    wing.castShadow = true;

    // Canted vertical wingtip stabilizers (upper + lower strake)
    for (const sx of [-1.64, 1.64]) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.48, 0.52), trimMat);
      fin.position.set(sx, 0.16, 1.06);
      fin.rotation.z = sx < 0 ? 0.16 : -0.16;
      const lowerFin = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.2, 0.42), hullMat);
      lowerFin.position.set(sx, -0.12, 1.08);
      lowerFin.rotation.z = sx < 0 ? -0.16 : 0.16;
      root.add(fin, lowerFin);
    }

    // Animated twin elevon control surfaces
    elevonL = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.032, 0.18), trimMat);
    elevonL.position.set(-0.92, 0.0, 1.32);
    elevonR = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.032, 0.18), trimMat);
    elevonR.position.set(0.92, 0.0, 1.32);

    // Engine cowl + side exhaust stacks
    const engineCowling = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.48, 12), propMat);
    engineCowling.rotation.x = Math.PI / 2;
    engineCowling.position.z = 1.48;
    const exhaustPipeL = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.042, 0.24, 8), propMat);
    exhaustPipeL.rotation.x = Math.PI / 2;
    exhaustPipeL.position.set(-0.18, -0.05, 1.56);
    const exhaustPipeR = exhaustPipeL.clone();
    exhaustPipeR.position.x = 0.18;

    // Charred scorch patches visible when damaged/falling
    const scorchWing = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.085, 0.65), charMat);
    scorchWing.position.set(0.55, 0.03, 0.45);
    scorchWing.rotation.y = 0.3;
    const scorchTail = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.72, 10), charMat);
    scorchTail.rotation.x = Math.PI / 2;
    scorchTail.position.set(0, 0.03, 1.12);
    damageOverlay.add(scorchWing, scorchTail);

    root.add(
      fuselage,
      dorsalRib,
      bellyScoop,
      nose,
      pitot,
      bellyOptic,
      wing,
      elevonL,
      elevonR,
      engineCowling,
      exhaustPipeL,
      exhaustPipeR
    );
  } else if (kind === 'recon_wing') {
    wingSpanHalf = 1.72;
    wingTipZ = 0.2;
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 1.95, 10), hullMat);
    pod.rotation.x = Math.PI / 2;
    const noseCam = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), glassCamMat);
    noseCam.position.set(0, -0.06, -0.94);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(3.48, 0.055, 0.66), hullMat);
    wing.position.set(0, 0.06, 0.05);
    const vTailL = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.48, 0.38), trimMat);
    vTailL.position.set(-0.36, 0.24, 0.96);
    vTailL.rotation.z = 0.46;
    const vTailR = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.48, 0.38), trimMat);
    vTailR.position.set(0.36, 0.24, 0.96);
    vTailR.rotation.z = -0.46;
    elevonL = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.03, 0.15), trimMat);
    elevonL.position.set(-1.0, 0.06, 0.4);
    elevonR = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.03, 0.15), trimMat);
    elevonR.position.set(1.0, 0.06, 0.4);
    const scorchPod = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.22, 0.9), charMat);
    scorchPod.position.set(0, 0.06, 0.3);
    damageOverlay.add(scorchPod);
    root.add(pod, noseCam, wing, vTailL, vTailR, elevonL, elevonR);
  } else {
    // cargo_glider
    wingSpanHalf = 1.96;
    wingTipZ = -0.15;
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.5, 2.58), hullMat);
    const cargoPod = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.34, 1.32), trimMat);
    cargoPod.position.set(0, -0.36, -0.1);
    const mainWing = new THREE.Mesh(new THREE.BoxGeometry(3.96, 0.08, 0.74), hullMat);
    mainWing.position.set(0, 0.28, -0.15);
    const tailH = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.055, 0.4), hullMat);
    tailH.position.set(0, 0.18, 1.24);
    const tailV = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.56, 0.44), trimMat);
    tailV.position.set(0, 0.44, 1.22);
    elevonL = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.035, 0.16), trimMat);
    elevonL.position.set(-1.15, 0.28, 0.24);
    elevonR = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.035, 0.16), trimMat);
    elevonR.position.set(1.15, 0.28, 0.24);
    const scorchWing = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.12, 0.8), charMat);
    scorchWing.position.set(-0.6, 0.3, -0.15);
    damageOverlay.add(scorchWing);
    root.add(body, cargoPod, mainWing, tailH, tailV, elevonL, elevonR);
  }

  root.add(damageOverlay);

  // Rear pusher propeller & exhaust glow ember
  const propeller = new THREE.Group();
  const blade1 = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.085, 0.024), propMat);
  const blade2 = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.98, 0.024), propMat);
  const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.18, 8), trimMat);
  spinner.rotation.x = Math.PI / 2;
  spinner.position.z = 0.09;
  propeller.add(blade1, blade2, spinner);
  propeller.position.set(0, 0, kind === 'geran' ? 1.75 : 1.35);
  root.add(propeller);

  const exhaustGlow = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 8, 8),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.8, 1.15, 0.32),
      transparent: true,
      opacity: 0.85,
      toneMapped: false,
    })
  );
  exhaustGlow.position.set(0, -0.02, kind === 'geran' ? 1.72 : 1.3);
  root.add(exhaustGlow);

  const navLightL = new THREE.Mesh(
    new THREE.SphereGeometry(0.065, 6, 6),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(2.8, 0.35, 0.25), toneMapped: false })
  );
  navLightL.position.set(-wingSpanHalf, 0.06, wingTipZ);
  const navLightR = new THREE.Mesh(
    new THREE.SphereGeometry(0.065, 6, 6),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 2.8, 0.65), toneMapped: false })
  );
  navLightR.position.set(wingSpanHalf, 0.06, wingTipZ);
  const tailStrobe = new THREE.Mesh(
    new THREE.SphereGeometry(0.07, 6, 6),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(3.0, 1.85, 0.35), toneMapped: false })
  );
  tailStrobe.position.set(0, 0.28, kind === 'geran' ? 1.36 : 1.18);
  root.add(navLightL, navLightR, tailStrobe);

  const smokeAnchor = new THREE.Object3D();
  smokeAnchor.position.set(0, 0.1, kind === 'geran' ? 1.45 : 1.25);
  root.add(smokeAnchor);

  return {
    root,
    propeller,
    smokeAnchor,
    navLightL,
    navLightR,
    tailStrobe,
    elevonL,
    elevonR,
    exhaustGlow,
    damageOverlay,
  };
}

export function createPhysicsPropMesh(
  kind: PhysicsPropKind,
  textures: GameTextureSet,
  lit = false
): { root: THREE.Group; radius: number; isMetal: boolean; light?: THREE.PointLight; label: string } {
  const root = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x353b40,
    map: textures.rustedMetal,
    roughness: 0.48,
    metalness: 0.72,
  });

  if (kind === 'fuel_can') {
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.44, 0.18),
      new THREE.MeshStandardMaterial({ color: 0x9b2f24, roughness: 0.55, metalness: 0.28 })
    );
    body.position.y = 0.22;
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.06), steelMat);
    handle.position.set(-0.04, 0.46, 0);
    const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.09, 8), steelMat);
    spout.position.set(0.1, 0.47, 0);
    root.add(body, handle, spout);
    return { root, radius: 0.28, isMetal: true, label: 'Канистра' };
  }

  if (kind === 'ammo_case') {
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.26, 0.26),
      new THREE.MeshStandardMaterial({ color: 0x3e4b34, map: textures.rustedMetal, roughness: 0.55 })
    );
    box.position.y = 0.13;
    const latch = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.04), steelMat);
    latch.position.set(0, 0.17, 0.14);
    root.add(box, latch);
    return { root, radius: 0.28, isMetal: true, label: 'Боеукладка' };
  }

  if (kind === 'portable_radio') {
    const chassis = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.22, 0.18),
      new THREE.MeshStandardMaterial({ color: 0x2b332d, roughness: 0.62, metalness: 0.35 })
    );
    chassis.position.y = 0.11;
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, 0.42, 6), steelMat);
    ant.position.set(0.11, 0.4, 0);
    const dial = new THREE.Mesh(
      new THREE.PlaneGeometry(0.14, 0.07),
      new THREE.MeshBasicMaterial({ color: 0x45d8ff })
    );
    dial.position.set(-0.04, 0.14, 0.092);
    root.add(chassis, ant, dial);
    return { root, radius: 0.26, isMetal: true, label: 'Полевая рация' };
  }

  if (kind === 'tool_box') {
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(0.48, 0.24, 0.24),
      new THREE.MeshStandardMaterial({ color: 0xb04829, roughness: 0.52, metalness: 0.45 })
    );
    base.position.y = 0.12;
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 0.04), steelMat);
    handle.position.y = 0.27;
    root.add(base, handle);
    return { root, radius: 0.3, isMetal: true, label: 'Инструменты' };
  }

  // lantern_prop
  const lanternBase = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 0.09, 8), steelMat);
  lanternBase.position.y = 0.045;
  const glass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.09, 0.22, 10),
    new THREE.MeshStandardMaterial({
      color: 0xfff0c2,
      emissive: lit ? 0xffbb55 : 0x000000,
      emissiveIntensity: lit ? 2.2 : 0,
      roughness: 0.2,
    })
  );
  glass.position.y = 0.2;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.09, 8), steelMat);
  cap.position.y = 0.35;
  const light = new THREE.PointLight(0xffcb78, lit ? 9.5 : 0, 14, 1.7);
  light.position.y = 0.22;
  root.add(lanternBase, glass, cap, light);
  return { root, radius: 0.22, isMetal: true, light, label: 'Полевой фонарь' };
}
