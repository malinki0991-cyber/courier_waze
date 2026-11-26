import * as THREE from 'three';
import { SurfaceType } from './audio';
import { GameTextureSet } from './textures';
import { MapBiomeId, SoilType, TerrainModification } from './types';

export const PLAYABLE_BOUNDS = {
  minX: -160,
  maxX: 160,
  minZ: -160,
  maxZ: 160,
};

let activeMapId: MapBiomeId = 'forest_frontier';
let activeTerrainMods: TerrainModification[] = [];

export function setActiveMapId(mapId: MapBiomeId): void {
  activeMapId = mapId;
}

export function getActiveMapId(): MapBiomeId {
  return activeMapId;
}

export function getTerrainModifications(): TerrainModification[] {
  return activeTerrainMods;
}

export function clearTerrainModifications(terrainMesh?: THREE.Mesh, mapId: MapBiomeId = activeMapId): void {
  activeTerrainMods = [];
  if (terrainMesh) {
    refreshTerrainMeshRegion(terrainMesh, 0, 0, 300, mapId);
  }
}

export function setTerrainModifications(
  mods: TerrainModification[],
  terrainMesh?: THREE.Mesh,
  mapId: MapBiomeId = activeMapId
): void {
  activeTerrainMods = mods.slice(-160);
  if (terrainMesh) {
    refreshTerrainMeshRegion(terrainMesh, 0, 0, 300, mapId);
  }
}

export function applyTerrainModificationToMesh(
  mod: TerrainModification,
  terrainMesh?: THREE.Mesh,
  mapId: MapBiomeId = activeMapId
): void {
  const existingIdx = activeTerrainMods.findIndex((m) => m.id === mod.id);
  if (existingIdx >= 0) {
    activeTerrainMods[existingIdx] = mod;
  } else {
    activeTerrainMods.push(mod);
    if (activeTerrainMods.length > 160) {
      activeTerrainMods.shift();
    }
  }
  if (terrainMesh) {
    refreshTerrainMeshRegion(terrainMesh, mod.x, mod.z, mod.radius + 4.5, mapId);
  }
}

export interface BoxCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY?: number;
  maxY: number;
  tag?: string;
}

export interface CylinderCollider {
  x: number;
  z: number;
  radius: number;
}

export interface FloorSurface {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  yStart: number;
  yEnd: number;
  rampAxis?: 'x' | 'z';
  surface?: SurfaceType;
}

export interface CoverSpot {
  x: number;
  z: number;
  radius: number;
}

export interface DestructibleProp {
  id: string;
  kind: 'barrel' | 'crate' | 'barricade' | 'glass';
  mesh: THREE.Object3D;
  pos: THREE.Vector3;
  hp: number;
  maxHp: number;
  radius: number;
  destroyed: boolean;
  colliderIndex?: number;
}

export interface InteractiveDoor {
  id: string;
  pivot: THREE.Group;
  doorMesh: THREE.Mesh;
  hingePos: THREE.Vector3;
  closedYaw: number;
  openYaw: number;
  currentYaw: number;
  isOpen: boolean;
  colliderIndex: number;
}

export interface BuildingFootprint {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
  floors: number;
  kind:
    | 'house'
    | 'city_ruin'
    | 'hangar'
    | 'bunker'
    | 'bunker_log'
    | 'factory'
    | 'barn'
    | 'station'
    | 'lighthouse'
    | 'control_tower';
  ruined: boolean;
  hasCellar?: boolean;
}

export interface WorldCollisionData {
  boxes: BoxCollider[];
  cylinders: CylinderCollider[];
  floors: FloorSurface[];
  covers: CoverSpot[];
  occluders: THREE.Object3D[];
  destructibles: DestructibleProp[];
  doors: InteractiveDoor[];
}

export const MAP_BUILDING_FOOTPRINTS: Record<MapBiomeId, BuildingFootprint[]> = {
  forest_frontier: [
    { id: 'f-dugout', x: -6, z: -44, w: 6.4, d: 5.4, floors: 1, kind: 'bunker_log', ruined: false },
    { id: 'f-outpost', x: 12, z: 18, w: 7.4, d: 6.2, floors: 1, kind: 'house', ruined: false },
    { id: 'f-bunker', x: -20, z: 12, w: 6.2, d: 5.2, floors: 1, kind: 'bunker_log', ruined: false },
    { id: 'f-cache', x: -36, z: -12, w: 6.2, d: 5.4, floors: 1, kind: 'bunker_log', ruined: false },
  ],
  river_kpp: [
    { id: 'kpp-south', x: -34, z: -32, w: 7.6, d: 6.4, floors: 1, kind: 'house', ruined: false },
    { id: 'kpp-post', x: 26, z: 42, w: 6.8, d: 5.8, floors: 1, kind: 'bunker', ruined: false },
    { id: 'kpp-barn', x: -18, z: 54, w: 8.6, d: 6.8, floors: 1, kind: 'barn', ruined: false },
  ],
  rural_village: [
    { id: 'v-house-1', x: -22, z: -34, w: 8.4, d: 7.0, floors: 1, kind: 'house', ruined: false, hasCellar: true },
    { id: 'v-house-2', x: 22, z: -12, w: 8.8, d: 7.4, floors: 1, kind: 'house', ruined: false },
    { id: 'v-house-3', x: -16, z: 16, w: 7.8, d: 6.4, floors: 1, kind: 'house', ruined: false },
    { id: 'v-house-4', x: 24, z: 34, w: 8.0, d: 6.6, floors: 1, kind: 'house', ruined: false },
    { id: 'v-house-5', x: -4, z: 58, w: 8.4, d: 7.0, floors: 1, kind: 'house', ruined: false },
    { id: 'v-barn-w', x: -42, z: -4, w: 10.0, d: 12.0, floors: 1, kind: 'barn', ruined: false },
    { id: 'v-house-e', x: 40, z: 8, w: 7.6, d: 6.4, floors: 1, kind: 'house', ruined: false },
    { id: 'v-house-n', x: 26, z: 68, w: 8.0, d: 6.6, floors: 1, kind: 'house', ruined: false },
  ],
  ruined_city: [
    { id: 'c-ruin-1', x: -20, z: -48, w: 11.2, d: 8.4, floors: 2, kind: 'city_ruin', ruined: true },
    { id: 'c-ruin-2', x: 22, z: -30, w: 11.0, d: 8.4, floors: 3, kind: 'city_ruin', ruined: true },
    { id: 'c-ruin-3', x: -32, z: 24, w: 12.2, d: 9.2, floors: 3, kind: 'city_ruin', ruined: true },
    { id: 'c-ruin-4', x: 22, z: 52, w: 11.4, d: 8.6, floors: 2, kind: 'city_ruin', ruined: true },
    { id: 'c-ruin-5', x: -18, z: 66, w: 9.8, d: 7.8, floors: 2, kind: 'city_ruin', ruined: true },
    { id: 'c-ruin-6', x: 32, z: -16, w: 10.6, d: 8.2, floors: 2, kind: 'city_ruin', ruined: true },
  ],
  alpine_base: [
    { id: 'a-gatehouse', x: -18, z: -28, w: 6.4, d: 5.4, floors: 1, kind: 'bunker', ruined: false },
    { id: 'a-hangar-w', x: -32, z: 28, w: 13.5, d: 18.0, floors: 1, kind: 'hangar', ruined: false },
    { id: 'a-hangar-e', x: 32, z: 28, w: 13.5, d: 18.0, floors: 1, kind: 'hangar', ruined: false },
    { id: 'a-bunker-hq', x: 0, z: 66, w: 12.0, d: 8.0, floors: 1, kind: 'bunker', ruined: false, hasCellar: true },
  ],
  industrial_zone: [
    { id: 'i-office', x: -26, z: -48, w: 9.2, d: 7.4, floors: 2, kind: 'city_ruin', ruined: true },
    { id: 'i-factory-e', x: 26, z: -18, w: 15.0, d: 18.0, floors: 1, kind: 'factory', ruined: false },
    { id: 'i-factory-w', x: -24, z: 26, w: 16.0, d: 20.0, floors: 1, kind: 'factory', ruined: false },
    { id: 'i-substation', x: 24, z: 42, w: 7.6, d: 6.4, floors: 1, kind: 'bunker', ruined: false },
    { id: 'i-warehouse', x: 0, z: 68, w: 14.0, d: 12.0, floors: 1, kind: 'hangar', ruined: false },
  ],
  mountain_ridge: [
    { id: 'm-bunker-low', x: -22, z: -42, w: 7.4, d: 6.2, floors: 1, kind: 'bunker', ruined: false },
    { id: 'm-outpost', x: -20, z: 0, w: 8.2, d: 6.8, floors: 1, kind: 'house', ruined: false, hasCellar: true },
    { id: 'm-bunker-hi', x: 18, z: 36, w: 8.8, d: 7.2, floors: 1, kind: 'bunker', ruined: false, hasCellar: true },
    { id: 'm-gate', x: 0, z: 82, w: 7.4, d: 6.0, floors: 1, kind: 'bunker_log', ruined: false },
  ],
  farmlands: [
    { id: 'fm-farmhouse', x: 20, z: -32, w: 8.8, d: 7.4, floors: 1, kind: 'house', ruined: false, hasCellar: true },
    { id: 'fm-barn-s', x: -22, z: -20, w: 11.0, d: 14.0, floors: 1, kind: 'barn', ruined: false },
    { id: 'fm-barn-n', x: 24, z: 38, w: 11.0, d: 14.0, floors: 1, kind: 'barn', ruined: false },
    { id: 'fm-shed', x: -18, z: 46, w: 7.8, d: 6.4, floors: 1, kind: 'house', ruined: false },
  ],
  coastal_port: [
    { id: 'cp-office', x: -22, z: -42, w: 9.2, d: 7.4, floors: 2, kind: 'city_ruin', ruined: true },
    { id: 'cp-customs', x: 24, z: -28, w: 8.0, d: 6.6, floors: 1, kind: 'bunker', ruined: false },
    { id: 'cp-lighthouse', x: -34, z: 42, w: 6.8, d: 6.8, floors: 2, kind: 'lighthouse', ruined: false },
    { id: 'cp-warehouse', x: 28, z: 48, w: 15.0, d: 18.0, floors: 1, kind: 'factory', ruined: false },
  ],
  abandoned_airfield: [
    { id: 'af-hangar-1', x: -32, z: -24, w: 14.0, d: 18.0, floors: 1, kind: 'hangar', ruined: false },
    { id: 'af-tower', x: 26, z: -26, w: 8.4, d: 8.4, floors: 2, kind: 'control_tower', ruined: false },
    { id: 'af-hangar-2', x: -32, z: 24, w: 14.0, d: 18.0, floors: 1, kind: 'hangar', ruined: false },
    { id: 'af-hangar-3', x: 32, z: 18, w: 14.0, d: 18.0, floors: 1, kind: 'hangar', ruined: false },
    { id: 'af-depot', x: 0, z: 74, w: 10.0, d: 8.0, floors: 1, kind: 'bunker', ruined: false },
  ],
  rail_station: [
    { id: 'rs-station', x: -28, z: -8, w: 10.4, d: 16.0, floors: 1, kind: 'station', ruined: false, hasCellar: true },
    { id: 'rs-depot', x: 28, z: -38, w: 12.0, d: 14.0, floors: 1, kind: 'factory', ruined: false },
    { id: 'rs-signal', x: -20, z: 54, w: 7.4, d: 6.2, floors: 1, kind: 'bunker', ruined: false },
    { id: 'rs-freight', x: 26, z: 54, w: 10.0, d: 12.0, floors: 1, kind: 'hangar', ruined: false },
  ],
};

export function getBuildingFootprints(mapId: MapBiomeId = activeMapId): BuildingFootprint[] {
  return MAP_BUILDING_FOOTPRINTS[mapId];
}

export function hasRiverOnMap(mapId: MapBiomeId = activeMapId): boolean {
  return mapId === 'river_kpp' || mapId === 'rural_village';
}

export function hasHarborWater(mapId: MapBiomeId = activeMapId): boolean {
  return mapId === 'coastal_port';
}

export function isSnowBiome(mapId: MapBiomeId = activeMapId): boolean {
  return mapId === 'alpine_base' || mapId === 'mountain_ridge';
}

export function roadCenterX(z: number, mapId: MapBiomeId = activeMapId): number {
  if (mapId === 'forest_frontier') {
    return 6 + Math.sin(z * 0.025) * 14 + Math.cos(z * 0.014) * 5;
  }
  if (mapId === 'river_kpp') {
    return 14 + Math.sin(z * 0.024) * 10;
  }
  if (mapId === 'rural_village') {
    return 4 + Math.sin(z * 0.026) * 8;
  }
  if (mapId === 'ruined_city' || mapId === 'abandoned_airfield') {
    return 0;
  }
  if (mapId === 'industrial_zone') {
    return Math.sin(z * 0.018) * 5;
  }
  if (mapId === 'mountain_ridge') {
    return Math.sin(z * 0.038) * 20;
  }
  if (mapId === 'farmlands') {
    return -2 + Math.sin(z * 0.022) * 11;
  }
  if (mapId === 'coastal_port') {
    return -4 + Math.sin(z * 0.015) * 6;
  }
  if (mapId === 'rail_station') {
    return -12 + Math.sin(z * 0.014) * 3;
  }
  return Math.sin(z * 0.012) * 3.5;
}

export function distanceToRoad(x: number, z: number, mapId: MapBiomeId = activeMapId): number {
  return Math.abs(x - roadCenterX(z, mapId));
}

export function riverCenterZ(x: number, mapId: MapBiomeId = activeMapId): number {
  if (mapId === 'river_kpp') {
    return 8 + Math.sin(x * 0.032) * 5.2 + Math.cos(x * 0.015) * 2.5;
  }
  if (mapId === 'rural_village') {
    return -58 + Math.sin(x * 0.028) * 4.5;
  }
  return -9999;
}

export function distanceToRiver(x: number, z: number, mapId: MapBiomeId = activeMapId): number {
  if (!hasRiverOnMap(mapId)) return 9999;
  return Math.abs(z - riverCenterZ(x, mapId));
}

export type ForestBeltStyle = 'conifer' | 'birch' | 'mixed' | 'dry';

export interface ForestBeltDef {
  cx: number;
  cz: number;
  rx: number;
  rz: number;
  angle: number;
  style: ForestBeltStyle;
  density: number;
}

export interface PondDef {
  x: number;
  z: number;
  rx: number;
  rz: number;
  waterY: number;
}

export const FOREST_BELTS_BY_MAP: Partial<Record<MapBiomeId, ForestBeltDef[]>> = {
  forest_frontier: [
    { cx: -52, cz: -46, rx: 38, rz: 48, angle: 0.18, style: 'conifer', density: 1.0 },
    { cx: 48, cz: -38, rx: 34, rz: 46, angle: -0.22, style: 'mixed', density: 0.95 },
    { cx: -48, cz: 54, rx: 42, rz: 44, angle: -0.15, style: 'birch', density: 0.9 },
    { cx: 52, cz: 46, rx: 38, rz: 50, angle: 0.25, style: 'conifer', density: 1.0 },
    { cx: 4, cz: 96, rx: 56, rz: 28, angle: 0.08, style: 'mixed', density: 0.85 },
    { cx: -4, cz: -102, rx: 48, rz: 24, angle: -0.12, style: 'dry', density: 0.72 },
  ],
  river_kpp: [
    { cx: -56, cz: -44, rx: 28, rz: 44, angle: 0.24, style: 'conifer', density: 0.9 },
    { cx: 58, cz: -34, rx: 26, rz: 42, angle: -0.18, style: 'dry', density: 0.82 },
    { cx: -54, cz: 42, rx: 28, rz: 46, angle: -0.2, style: 'birch', density: 0.88 },
    { cx: 64, cz: 56, rx: 24, rz: 40, angle: 0.15, style: 'mixed', density: 0.85 },
  ],
  rural_village: [
    { cx: -56, cz: -42, rx: 24, rz: 52, angle: 0.1, style: 'birch', density: 0.9 },
    { cx: 58, cz: -28, rx: 22, rz: 46, angle: -0.14, style: 'mixed', density: 0.86 },
    { cx: -58, cz: 46, rx: 24, rz: 42, angle: -0.18, style: 'conifer', density: 0.92 },
    { cx: 56, cz: 52, rx: 24, rz: 44, angle: 0.2, style: 'birch', density: 0.84 },
    { cx: 0, cz: -96, rx: 58, rz: 18, angle: 0.04, style: 'dry', density: 0.76 },
  ],
  farmlands: [
    // Distinct agricultural windbreak shelterbelts framing sown fields
    { cx: -44, cz: -26, rx: 11, rz: 66, angle: 0.06, style: 'birch', density: 1.0 },
    { cx: 44, cz: 18, rx: 11, rz: 68, angle: -0.05, style: 'mixed', density: 1.0 },
    { cx: -6, cz: 82, rx: 54, rz: 12, angle: 0.12, style: 'dry', density: 0.92 },
    { cx: 8, cz: -76, rx: 52, rz: 11, angle: -0.08, style: 'conifer', density: 0.94 },
    { cx: -78, cz: 38, rx: 22, rz: 52, angle: 0.18, style: 'conifer', density: 0.88 },
    { cx: 78, cz: -44, rx: 20, rz: 50, angle: -0.15, style: 'birch', density: 0.85 },
  ],
  ruined_city: [
    { cx: -72, cz: -20, rx: 22, rz: 66, angle: 0.08, style: 'dry', density: 0.72 },
    { cx: 74, cz: 18, rx: 22, rz: 66, angle: -0.1, style: 'mixed', density: 0.74 },
  ],
  industrial_zone: [
    { cx: -74, cz: -14, rx: 22, rz: 64, angle: 0.12, style: 'dry', density: 0.75 },
    { cx: 76, cz: 22, rx: 22, rz: 62, angle: -0.08, style: 'birch', density: 0.78 },
  ],
  rail_station: [
    { cx: -66, cz: 10, rx: 24, rz: 74, angle: 0.05, style: 'birch', density: 0.82 },
    { cx: 68, cz: -12, rx: 22, rz: 72, angle: -0.06, style: 'conifer', density: 0.82 },
  ],
  abandoned_airfield: [
    { cx: -78, cz: 0, rx: 20, rz: 82, angle: 0.04, style: 'dry', density: 0.75 },
    { cx: 78, cz: 0, rx: 20, rz: 82, angle: -0.04, style: 'mixed', density: 0.75 },
  ],
};

export const PONDS_BY_MAP: Partial<Record<MapBiomeId, PondDef[]>> = {
  forest_frontier: [
    { x: 36, z: -24, rx: 10.5, rz: 8.5, waterY: -0.36 },
    { x: -48, z: 42, rx: 9.0, rz: 10.5, waterY: -0.36 },
  ],
  rural_village: [
    { x: -42, z: 42, rx: 10.5, rz: 8.8, waterY: -0.38 },
    { x: 46, z: -36, rx: 8.6, rz: 9.6, waterY: -0.38 },
  ],
  farmlands: [
    { x: -38, z: 16, rx: 12.0, rz: 9.2, waterY: -0.35 },
    { x: 44, z: -52, rx: 9.5, rz: 8.4, waterY: -0.35 },
  ],
  river_kpp: [
    { x: -44, z: 26, rx: 8.5, rz: 7.5, waterY: -0.4 },
  ],
};

export function getPondsForMap(mapId: MapBiomeId = activeMapId): PondDef[] {
  return PONDS_BY_MAP[mapId] ?? [];
}

export function getPondProximityAt(
  x: number,
  z: number,
  mapId: MapBiomeId = activeMapId
): { normDist: number; pond: PondDef | null } {
  const ponds = PONDS_BY_MAP[mapId];
  if (!ponds || ponds.length === 0) return { normDist: 99, pond: null };
  let bestNorm = 99;
  let bestPond: PondDef | null = null;
  for (let i = 0; i < ponds.length; i++) {
    const p = ponds[i];
    const nx = (x - p.x) / p.rx;
    const nz = (z - p.z) / p.rz;
    const nd = Math.sqrt(nx * nx + nz * nz);
    if (nd < bestNorm) {
      bestNorm = nd;
      bestPond = p;
    }
  }
  return { normDist: bestNorm, pond: bestPond };
}

export function getForestBeltInfoAt(
  x: number,
  z: number,
  mapId: MapBiomeId = activeMapId
): { intensity: number; style: ForestBeltStyle } {
  const belts = FOREST_BELTS_BY_MAP[mapId];
  let best = 0;
  let style: ForestBeltStyle = isSnowBiome(mapId) ? 'conifer' : 'mixed';
  if (belts) {
    for (let i = 0; i < belts.length; i++) {
      const b = belts[i];
      const dx = x - b.cx;
      const dz = z - b.cz;
      const c = Math.cos(b.angle);
      const s = Math.sin(b.angle);
      const lx = dx * c + dz * s;
      const lz = -dx * s + dz * c;
      // Organic wavy boundary warp so belts never look like sterile ellipses
      const warp = Math.sin(x * 0.08 + i * 1.7) * 0.14 + Math.cos(z * 0.075 - i * 1.1) * 0.12;
      const nd = Math.sqrt((lx / b.rx) * (lx / b.rx) + (lz / b.rz) * (lz / b.rz)) + warp * 0.5;
      if (nd < 1.15) {
        const val = THREE.MathUtils.clamp(1.15 - nd, 0, 1) * b.density;
        if (val > best) {
          best = val;
          style = b.style;
        }
      }
    }
  }
  const perim = Math.max(Math.abs(x), Math.abs(z));
  if (perim > 98) {
    const pVal = THREE.MathUtils.clamp((perim - 98) / 26, 0, 0.9);
    if (pVal > best) {
      best = pVal;
      style = isSnowBiome(mapId) ? 'conifer' : 'mixed';
    }
  }
  return { intensity: THREE.MathUtils.clamp(best, 0, 1), style };
}

export function isForestBeltAt(x: number, z: number, mapId: MapBiomeId = activeMapId): boolean {
  if (mapId === 'forest_frontier' && Math.abs(x - roadCenterX(z, mapId)) > 8) return true;
  return getForestBeltInfoAt(x, z, mapId).intensity > 0.25;
}

export function distanceToSideTrack(x: number, z: number, mapId: MapBiomeId = activeMapId): number {
  if (mapId === 'forest_frontier') {
    // Western branch track from main road (-12..40) toward bunker & dugout
    if (x < 12 && x > -46) {
      const trackZ = -18 + Math.sin(x * 0.07) * 8 + (x + 12) * 0.22;
      return Math.abs(z - trackZ);
    }
  } else if (mapId === 'rural_village') {
    if (Math.abs(x) < 48) {
      const trackZ = 18 + Math.sin(x * 0.06) * 5.5;
      return Math.abs(z - trackZ);
    }
  } else if (mapId === 'farmlands') {
    if (Math.abs(x) < 52) {
      const trackZ = -8 + Math.cos(x * 0.05) * 6.0;
      return Math.abs(z - trackZ);
    }
  } else if (mapId === 'river_kpp') {
    if (x < 22 && x > -48) {
      const trackZ = -34 + Math.sin(x * 0.08) * 4.5;
      return Math.abs(z - trackZ);
    }
  }
  return 9999;
}

const CRATERS_BY_MAP: Partial<Record<MapBiomeId, { x: number; z: number; r: number; d: number }[]>> = {
  river_kpp: [
    { x: -12, z: -72, r: 4.8, d: 1.05 },
    { x: 4, z: -56, r: 5.5, d: 1.2 },
    { x: -4, z: -38, r: 4.5, d: 0.95 },
    { x: 10, z: -26, r: 4.8, d: 1.05 },
    { x: -18, z: -24, r: 4.2, d: 0.9 },
  ],
  ruined_city: [
    { x: -8, z: -64, r: 4.4, d: 0.9 },
    { x: 6, z: -12, r: 4.2, d: 0.85 },
    { x: -6, z: 34, r: 4.6, d: 0.95 },
  ],
  alpine_base: [
    { x: -14, z: -74, r: 4.5, d: 0.85 },
    { x: 18, z: -58, r: 4.8, d: 0.9 },
  ],
  abandoned_airfield: [
    { x: 14, z: -48, r: 4.6, d: 0.85 },
    { x: -12, z: 42, r: 4.2, d: 0.8 },
  ],
};

export function groundHeightAt(x: number, z: number, mapId: MapBiomeId = activeMapId): number {
  let h = 0;

  if (mapId === 'forest_frontier') {
    h =
      Math.sin(x * 0.026) * Math.cos(z * 0.022) * 2.2 +
      Math.sin(x * 0.06 + 0.8) * Math.sin(z * 0.052) * 0.75 +
      Math.cos((x - z) * 0.015) * 1.1;

    // Front-line zig-zag trench
    if (z > -92 && z < -58 && x > -34 && x < 24) {
      const trenchLine = Math.abs(z - (-76 + Math.sin(x * 0.16) * 3.8));
      if (trenchLine < 2.3) {
        h -= (1 - trenchLine / 2.3) * 1.2;
      }
    }
    // Secondary eastern flanking trench / communications ditch
    if (z > -56 && z < -34 && x > 14 && x < 42) {
      const flankLine = Math.abs(z - (-45 + Math.cos(x * 0.19) * 2.6));
      if (flankLine < 2.0) {
        h -= (1 - flankLine / 2.0) * 1.05;
      }
    }
  } else if (mapId === 'river_kpp') {
    h =
      Math.sin(x * 0.022) * Math.cos(z * 0.018) * 1.9 +
      Math.sin(x * 0.05) * Math.sin(z * 0.045) * 0.65;
    if (z > 24 && z < 84 && x > -36 && x < 44) {
      const padBlend = Math.min(1, Math.min(z - 24, 84 - z) / 10);
      h = THREE.MathUtils.lerp(h, 1.35, padBlend * 0.85);
    }
    // Defensive riverbank earthwork ditch south of bridge
    if (z > -22 && z < -10 && x > -24 && x < 8) {
      const dTrench = Math.abs(z - (-16 + Math.sin(x * 0.22) * 1.8));
      if (dTrench < 1.8) h -= (1 - dTrench / 1.8) * 0.92;
    }
  } else if (mapId === 'rural_village') {
    h =
      Math.sin(x * 0.02) * Math.cos(z * 0.02) * 1.5 +
      Math.sin(x * 0.05) * Math.sin(z * 0.048) * 0.45;
    if (z > -44 && z < 78 && Math.abs(x) < 50) {
      const vBlend =
        Math.min(1, Math.min(z + 44, 78 - z) / 10) *
        Math.min(1, (50 - Math.abs(x)) / 10);
      h = THREE.MathUtils.lerp(h, 0.85, vBlend * 0.86);
    }
  } else if (mapId === 'ruined_city') {
    h =
      Math.sin(x * 0.018) * Math.cos(z * 0.018) * 1.1 +
      Math.sin(x * 0.045) * Math.sin(z * 0.04) * 0.35;
    if (z > -82 && z < 92 && Math.abs(x) < 52) {
      const cityBlend =
        Math.min(1, Math.min(z + 82, 92 - z) / 10) *
        Math.min(1, (52 - Math.abs(x)) / 10);
      h = THREE.MathUtils.lerp(h, 1.2, cityBlend * 0.94);
    }
  } else if (mapId === 'industrial_zone') {
    h = Math.sin(x * 0.02) * Math.cos(z * 0.02) * 1.3 + Math.sin(x * 0.05) * 0.35;
    if (z > -74 && z < 88 && Math.abs(x) < 54) {
      const indBlend =
        Math.min(1, Math.min(z + 74, 88 - z) / 10) *
        Math.min(1, (54 - Math.abs(x)) / 10);
      h = THREE.MathUtils.lerp(h, 1.1, indBlend * 0.92);
    }
  } else if (mapId === 'mountain_ridge') {
    // Rising ridge toward the north + canyon walls on flanks
    const northClimb = THREE.MathUtils.clamp((z + 115) / 210, 0, 1) * 9.0;
    const ridgeNoise =
      Math.sin(x * 0.026) * Math.cos(z * 0.024) * 2.8 +
      Math.cos((x + z) * 0.019) * 1.6;
    const cliffFlanks = Math.abs(x) > 46 ? Math.pow((Math.abs(x) - 46) / 18, 1.35) * 4.8 : 0;
    h = northClimb + ridgeNoise + cliffFlanks;
  } else if (mapId === 'farmlands') {
    h =
      Math.sin(x * 0.018) * Math.cos(z * 0.016) * 2.1 +
      Math.sin(x * 0.045) * Math.sin(z * 0.04) * 0.45;
    // Roadside irrigation / drainage ditch along field belt
    if (Math.abs(z) < 62) {
      const ditchDist = Math.abs(x - (-34 + Math.sin(z * 0.04) * 2.2));
      if (ditchDist < 1.9) {
        h -= (1 - ditchDist / 1.9) * 0.72;
      }
    }
  } else if (mapId === 'coastal_port') {
    h = Math.sin(x * 0.02) * Math.cos(z * 0.02) * 1.15;
    if (z > -60 && z < 80 && Math.abs(x) < 58) {
      const dockBlend =
        Math.min(1, Math.min(z + 60, 80 - z) / 10) *
        Math.min(1, (58 - Math.abs(x)) / 10);
      h = THREE.MathUtils.lerp(h, 1.1, dockBlend * 0.92);
    }
    if (z > 82) {
      const seaSlope = THREE.MathUtils.clamp((z - 82) / 14, 0, 1);
      h = THREE.MathUtils.lerp(h, -2.4, seaSlope);
    }
  } else if (mapId === 'abandoned_airfield') {
    h = Math.sin(x * 0.022) * Math.cos(z * 0.022) * 1.8;
    if (z > -115 && z < 115 && Math.abs(x) < 56) {
      const afBlend =
        Math.min(1, Math.min(z + 115, 115 - z) / 12) *
        Math.min(1, (56 - Math.abs(x)) / 10);
      h = THREE.MathUtils.lerp(h, 1.0, afBlend * 0.96);
    }
  } else if (mapId === 'rail_station') {
    h = Math.sin(x * 0.02) * Math.cos(z * 0.02) * 1.4;
    if (z > -90 && z < 96 && Math.abs(x) < 54) {
      const rsBlend =
        Math.min(1, Math.min(z + 90, 96 - z) / 10) *
        Math.min(1, (54 - Math.abs(x)) / 10);
      h = THREE.MathUtils.lerp(h, 1.05, rsBlend * 0.94);
    }
  } else {
    // alpine_base
    h =
      Math.sin(x * 0.024) * Math.cos(z * 0.022) * 2.5 +
      Math.cos((x + z) * 0.016) * 1.4;
    if (Math.abs(x) > 58) {
      h += Math.pow((Math.abs(x) - 58) / 22, 1.4) * 4.5;
    }
    if (z > -36 && z < 90 && Math.abs(x) < 52) {
      const baseBlend =
        Math.min(1, Math.min(z + 36, 90 - z) / 10) *
        Math.min(1, (52 - Math.abs(x)) / 10);
      h = THREE.MathUtils.lerp(h, 1.65, baseBlend * 0.95);
    }
  }

  // Natural micro-relief hummocks & hollows inside forest belts
  const belt = getForestBeltInfoAt(x, z, mapId);
  if (belt.intensity > 0.05) {
    const mound =
      Math.sin(x * 0.21 + z * 0.14) * 0.34 +
      Math.cos(x * 0.13 - z * 0.26) * 0.24;
    h += mound * belt.intensity;
  }

  // Outer perimeter mountain rim (except northern ocean horizon on coastal_port)
  const dx = Math.max(0, Math.abs(x) - 142);
  const dz = mapId === 'coastal_port' && z > 0 ? 0 : Math.max(0, Math.abs(z) - 142);
  const rim = Math.max(dx, dz);
  if (rim > 0) {
    const rimMult = isSnowBiome(mapId) ? 6.8 : 4.4;
    h += Math.pow(rim / 18, 1.42) * rimMult;
  }

  if (hasRiverOnMap(mapId)) {
    const rivDist = distanceToRiver(x, z, mapId);
    const width = mapId === 'river_kpp' ? 7.6 : 5.6;
    if (rivDist < width) {
      const t = Math.max(0, 1 - rivDist / width);
      h = THREE.MathUtils.lerp(h, mapId === 'river_kpp' ? -1.35 : -0.9, t * 0.92);
    }
  }

  // Natural sunken pond basins
  const pondSample = getPondProximityAt(x, z, mapId);
  if (pondSample.pond && pondSample.normDist < 1.32) {
    const t = Math.max(0, 1 - pondSample.normDist / 1.32);
    const smoothT = t * t * (3 - 2 * t);
    h = THREE.MathUtils.lerp(h, pondSample.pond.waterY - 0.78, smoothT);
  }

  const rd = distanceToRoad(x, z, mapId);
  if (rd < 7.2 && !(mapId === 'coastal_port' && z > 80)) {
    const roadBlend = Math.max(0, 1 - rd / 7.2);
    const roadBase =
      mapId === 'ruined_city'
        ? 1.2
        : mapId === 'abandoned_airfield'
        ? 1.0
        : mapId === 'industrial_zone' || mapId === 'coastal_port'
        ? 1.1
        : mapId === 'rail_station'
        ? 1.05
        : mapId === 'alpine_base'
        ? (z > -32 ? 1.65 : 0.8 + (z + 110) * 0.01)
        : mapId === 'mountain_ridge'
        ? THREE.MathUtils.clamp((z + 115) / 210, 0, 1) * 9.0 + 0.4
        : Math.sin(z * 0.014) * 0.95 + 0.55;
    h = THREE.MathUtils.lerp(h, roadBase, roadBlend * 0.9);
  }

  const trackD = distanceToSideTrack(x, z, mapId);
  if (trackD < 3.4) {
    const tb = 1 - trackD / 3.4;
    h -= tb * 0.09; // gentle tire-rut flattening
  }

  const bfps = MAP_BUILDING_FOOTPRINTS[mapId];
  for (let i = 0; i < bfps.length; i++) {
    const b = bfps[i];
    const padX = b.w * 0.5 + 2.4;
    const padZ = b.d * 0.5 + 2.4;
    const adx = Math.abs(x - b.x);
    const adz = Math.abs(z - b.z);
    if (adx < padX && adz < padZ) {
      const bx = Math.min(1, (padX - adx) / 2.2);
      const bz = Math.min(1, (padZ - adz) / 2.2);
      const targetPadY =
        mapId === 'ruined_city'
          ? 1.2
          : mapId === 'alpine_base'
          ? 1.65
          : mapId === 'industrial_zone' || mapId === 'coastal_port'
          ? 1.1
          : mapId === 'abandoned_airfield'
          ? 1.0
          : mapId === 'rail_station'
          ? 1.05
          : mapId === 'mountain_ridge'
          ? THREE.MathUtils.clamp((b.z + 115) / 210, 0, 1) * 9.0 + 0.4
          : 0.85;
      h = THREE.MathUtils.lerp(h, targetPadY, bx * bz * 0.96);
    }
  }

  const craters = CRATERS_BY_MAP[mapId];
  if (craters) {
    for (let i = 0; i < craters.length; i++) {
      const c = craters[i];
      const d = Math.hypot(x - c.x, z - c.z);
      if (d < c.r) {
        const n = d / c.r;
        if (n < 0.72) {
          h -= (1 - n / 0.72) * c.d;
        } else {
          h += Math.sin(((n - 0.72) / 0.28) * Math.PI) * 0.28;
        }
      }
    }
  }

  if (activeTerrainMods.length > 0) {
    let delta = 0;
    for (let i = 0; i < activeTerrainMods.length; i++) {
      const m = activeTerrainMods[i];
      const dx = x - m.x;
      const dz = z - m.z;
      const outer = m.op === 'crater' ? m.radius * 1.32 : m.radius * 1.15;
      if (Math.abs(dx) > outer || Math.abs(dz) > outer) continue;
      const dist = Math.hypot(dx, dz);
      if (dist > outer) continue;

      if (m.op === 'crater') {
        const innerR = m.radius * 0.88;
        if (dist <= innerR) {
          const t = 1 - dist / innerR;
          delta -= m.depth * (t * t * (3 - 2 * t));
        } else {
          const rimT = 1 - Math.abs(dist - m.radius * 1.06) / (m.radius * 0.26);
          if (rimT > 0) {
            delta += m.depth * 0.24 * rimT * rimT;
          }
        }
      } else if (m.op === 'dig') {
        const t = 1 - dist / outer;
        delta -= m.depth * (t * t * (3 - 2 * t));
      } else if (m.op === 'fill') {
        const t = 1 - dist / outer;
        delta += m.depth * (t * t * (3 - 2 * t));
      }
    }
    h += THREE.MathUtils.clamp(delta, -2.6, 2.4);
  }

  return h;
}

export function walkableHeightAt(
  x: number,
  z: number,
  currentY: number,
  collisions?: WorldCollisionData,
  mapId: MapBiomeId = activeMapId
): { y: number; surface: SurfaceType | null } {
  let bestY = groundHeightAt(x, z, mapId);
  let surf: SurfaceType | null = null;

  if (!collisions) return { y: bestY, surface: null };

  for (let i = 0; i < collisions.floors.length; i++) {
    const f = collisions.floors[i];
    if (x < f.minX || x > f.maxX || z < f.minZ || z > f.maxZ) continue;
    let fy = f.yStart;
    if (f.rampAxis === 'x') {
      const t = (x - f.minX) / Math.max(0.01, f.maxX - f.minX);
      fy = THREE.MathUtils.lerp(f.yStart, f.yEnd, THREE.MathUtils.clamp(t, 0, 1));
    } else if (f.rampAxis === 'z') {
      const t = (z - f.minZ) / Math.max(0.01, f.maxZ - f.minZ);
      fy = THREE.MathUtils.lerp(f.yStart, f.yEnd, THREE.MathUtils.clamp(t, 0, 1));
    }
    if (fy <= currentY + 0.85 && fy > bestY) {
      bestY = fy;
      surf = f.surface ?? null;
    }
  }

  return { y: bestY, surface: surf };
}

export function getZoneNameAt(x: number, z: number, mapId: MapBiomeId = activeMapId): string {
  switch (mapId) {
    case 'forest_frontier':
      if (z < -56) return 'Передовая полоса окопов';
      if (z < 5) return 'Густой хвойный массив';
      if (z < 55) return 'Лесной кордон · Узел РЭБ';
      return 'Северная опушка';
    case 'river_kpp':
      if (hasRiverOnMap(mapId) && distanceToRiver(x, z, mapId) < 7) return 'Речная переправа';
      if (z < -5) return 'Кратерное поле';
      if (z < 30) return 'Прибрежная полоса';
      return 'Контрольно-пропускной пункт';
    case 'rural_village':
      if (hasRiverOnMap(mapId) && distanceToRiver(x, z, mapId) < 6) return 'Зареченский ручей и мост';
      if (z < -35) return 'Подходы к хутору';
      return 'Хутор Заречье · Дворы';
    case 'ruined_city':
      if (Math.abs(x) < 10) return 'Центральный проспект руин';
      return 'Разрушенный городской квартал';
    case 'industrial_zone':
      if (x > 8 && z < 10) return 'Восточный сборочный цех';
      if (x < -8 && z > 0) return 'Главный машинный цех';
      if (z > 48) return 'Складской терминал «Вектор»';
      return 'Промзона · Внутренний двор';
    case 'mountain_ridge':
      if (z < -25) return 'Нижний склон перевала';
      if (z < 30) return 'Горный серпантин';
      if (z > 62) return 'Верхний заслон хребта';
      return 'Укрепрайон перевала «Гранит»';
    case 'farmlands':
      if (z < -10) return 'Южный амбар и усадьба';
      if (z > 25) return 'Силосные башни и мехдвор';
      return 'Совхозные поля и сады';
    case 'coastal_port':
      if (z > 65) return 'Причальная линия моря';
      if (x < -16 && z > 20) return 'Пирс и береговой маяк';
      if (Math.abs(x) < 22 && z > -20 && z < 35) return 'Контейнерный терминал';
      return 'Морской порт «Восток»';
    case 'abandoned_airfield':
      if (Math.abs(x) < 13) return 'Взлётно-посадочная полоса';
      if (x > 16 && z < -10) return 'Вышка КДП и топливный склад';
      return 'Авиационные ангары';
    case 'rail_station':
      if (x > 0 && x < 18) return 'Магистральные ж/д пути';
      if (x < -10 && Math.abs(z) < 24) return 'Здание ж/д вокзала';
      return 'Сортировочный узел станции';
    default:
      if (z < -30) return 'Снежный перевал · Подступы';
      if (Math.hypot(x, z - 28) < 16) return 'Вертолётная площадка эвакуации';
      if (z > 55) return 'Командный бункер базы';
      return 'Заснеженная горная база';
  }
}

export function surfaceTypeAt(
  x: number,
  z: number,
  override?: SurfaceType | null,
  mapId: MapBiomeId = activeMapId
): SurfaceType {
  if (override) return override;
  for (let i = activeTerrainMods.length - 1; i >= 0; i--) {
    const m = activeTerrainMods[i];
    const r = m.radius * 0.95;
    if (Math.abs(x - m.x) <= r && Math.abs(z - m.z) <= r) {
      if ((x - m.x) * (x - m.x) + (z - m.z) * (z - m.z) <= r * r) {
        return m.soil;
      }
    }
  }
  if (hasRiverOnMap(mapId) && distanceToRiver(x, z, mapId) < 4.2 && groundHeightAt(x, z, mapId) < -0.22) {
    return 'water';
  }
  const pond = getPondProximityAt(x, z, mapId);
  if (pond.pond && pond.normDist < 0.92 && groundHeightAt(x, z, mapId) < pond.pond.waterY + 0.04) {
    return 'water';
  }
  if (pond.pond && pond.normDist < 1.28) {
    return 'mud';
  }
  if (hasHarborWater(mapId) && z > 84) {
    return 'water';
  }
  if (mapId === 'alpine_base') {
    if (z > -32 && z < 84 && Math.abs(x) < 46 && distanceToRoad(x, z, mapId) < 14) {
      return 'concrete';
    }
    return 'snow';
  }
  if (mapId === 'mountain_ridge') {
    return distanceToRoad(x, z, mapId) < 5.2 ? 'rubble' : 'snow';
  }
  if (
    mapId === 'ruined_city' ||
    mapId === 'industrial_zone' ||
    mapId === 'coastal_port' ||
    mapId === 'abandoned_airfield' ||
    mapId === 'rail_station'
  ) {
    if (Math.abs(x) < 48 && z > -86 && z < 96) return 'concrete';
    if (isForestBeltAt(x, z, mapId)) return 'forest';
    return 'rubble';
  }
  if (distanceToRoad(x, z, mapId) < 5.2 || distanceToSideTrack(x, z, mapId) < 2.2) return 'dirt';
  if (isForestBeltAt(x, z, mapId)) return 'forest';
  if (mapId === 'rural_village' && z > -42 && z < 75 && Math.abs(x) < 44) return 'rubble';
  return 'grass';
}

export function createTerrainMesh(
  textures: GameTextureSet,
  segments: number,
  mapId: MapBiomeId = activeMapId
): THREE.Mesh {
  const size = 540;
  const geo = new THREE.PlaneGeometry(size, size, segments, segments);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const surfMix = new Float32Array(pos.count * 4);
  const extraMix = new Float32Array(pos.count * 4);

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aSurfaceMix', new THREE.BufferAttribute(surfMix, 4));
  geo.setAttribute('aExtraMix', new THREE.BufferAttribute(extraMix, 4));

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: textures.terrainDetail,
    normalMap: textures.terrainNormal,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughnessMap: textures.terrainRoughness,
    roughness: 0.9,
    metalness: 0.03,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSnowMap = { value: textures.snow };
    shader.uniforms.uGravelMap = { value: textures.gravel };
    shader.uniforms.uAsphaltMap = { value: textures.asphalt };
    shader.uniforms.uSandMap = { value: textures.sand };
    shader.uniforms.uMudMap = { value: textures.mud };

    shader.vertexShader =
      `attribute vec4 aSurfaceMix;\nattribute vec4 aExtraMix;\nvarying vec2 vWorldXZ;\nvarying vec4 vSurfMix;\nvarying vec4 vExtraMix;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\nvec4 wPos = modelMatrix * vec4(transformed, 1.0);\nvWorldXZ = wPos.xz;\nvSurfMix = aSurfaceMix;\nvExtraMix = aExtraMix;`
      );

    shader.fragmentShader =
      `uniform sampler2D uSnowMap;\nuniform sampler2D uGravelMap;\nuniform sampler2D uAsphaltMap;\nuniform sampler2D uSandMap;\nuniform sampler2D uMudMap;\nvarying vec2 vWorldXZ;\nvarying vec4 vSurfMix;\nvarying vec4 vExtraMix;\n` +
      `float hashTerrain(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\n` +
      `vec2 hashTerrain2(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }\n` +
      `float noiseTerrain(vec2 p){\n  vec2 i = floor(p); vec2 f = fract(p); f = f*f*(3.0-2.0*f);\n  return mix(mix(hashTerrain(i), hashTerrain(i+vec2(1.0,0.0)), f.x), mix(hashTerrain(i+vec2(0.0,1.0)), hashTerrain(i+vec2(1.0,1.0)), f.x), f.y);\n}\n` +
      `vec2 voronoiTerrainCrack(vec2 p){\n  vec2 n = floor(p); vec2 f = fract(p); float md1 = 8.0; float md2 = 8.0;\n  for(int j=-1;j<=1;j++){ for(int i=-1;i<=1;i++){ vec2 g = vec2(float(i), float(j)); vec2 r = g + hashTerrain2(n+g) - f; float d = dot(r,r); if(d<md1){md2=md1;md1=d;}else if(d<md2){md2=d;} } }\n  float d1 = sqrt(md1); float d2 = sqrt(md2); return vec2(d1, d2 - d1);\n}\n` +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
          #ifdef USE_MAP
            mat2 rotA = mat2(0.802, -0.597, 0.597, 0.802);
            mat2 rotB = mat2(0.942, 0.335, -0.335, 0.942);
            vec2 uvA = (rotA * vWorldXZ) * 0.21;
            vec2 uvB = (rotB * vWorldXZ) * 0.058;
            float blendN = noiseTerrain(vWorldXZ * 0.075);

            vec4 texA = texture2D(map, uvA);
            vec4 texB = texture2D(map, uvB);
            vec4 soilSample = mix(texA, texB, blendN);

            vec4 snowSample = mix(texture2D(uSnowMap, uvA * 0.9), texture2D(uSnowMap, uvB * 1.1), blendN);
            vec4 gravelSample = texture2D(uGravelMap, vWorldXZ * 0.22);
            vec4 asphaltSample = texture2D(uAsphaltMap, vWorldXZ * 0.18);
            vec4 sandSample = texture2D(uSandMap, vWorldXZ * 0.24);
            vec4 mudSample = texture2D(uMudMap, vWorldXZ * 0.24);

            vec4 finalTex = mix(soilSample, gravelSample, clamp(vSurfMix.x, 0.0, 1.0));
            finalTex = mix(finalTex, asphaltSample, clamp(vSurfMix.z, 0.0, 1.0));
            finalTex = mix(finalTex, snowSample, clamp(vSurfMix.w, 0.0, 1.0));
            finalTex = mix(finalTex, sandSample, clamp(vExtraMix.x, 0.0, 1.0));
            finalTex = mix(finalTex, mudSample, clamp(vExtraMix.y, 0.0, 1.0));

            float macroMod = 0.9 + noiseTerrain(vWorldXZ * 0.14) * 0.2;
            diffuseColor *= vec4(finalTex.rgb * macroMod, 1.0);
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.68, 0.62, 0.56), clamp(vSurfMix.y * 0.6, 0.0, 0.6));

            // Procedural blast scorch, ash speckles, and fractured spall aggregate inside craters
            float scorchAmt = clamp(vExtraMix.z, 0.0, 1.0);
            if (scorchAmt > 0.015) {
              float sootDetail = noiseTerrain(vWorldXZ * 1.85);
              float fineGrit = noiseTerrain(vWorldXZ * 6.4);
              vec2 tVor = voronoiTerrainCrack(vWorldXZ * 2.1);
              float tCrack = (1.0 - smoothstep(0.02, 0.11, tVor.y)) * smoothstep(0.18, 0.65, scorchAmt);
              float tSpall = smoothstep(0.42, 0.75, tVor.x + (fineGrit - 0.5) * 0.3) * smoothstep(0.32, 0.85, scorchAmt);
              float pavedWeight = clamp(vSurfMix.z + vSurfMix.x * 0.45, 0.0, 1.0);

              vec3 charCol = mix(vec3(0.04, 0.034, 0.03), vec3(0.12, 0.095, 0.075), sootDetail * 0.65);
              vec3 ashCol = vec3(0.24, 0.225, 0.21);
              vec3 spallAgg = mix(vec3(0.27, 0.24, 0.20), vec3(0.38, 0.36, 0.33), pavedWeight);

              vec3 blastCol = mix(charCol, ashCol, smoothstep(0.62, 0.92, fineGrit) * 0.5);
              blastCol = mix(blastCol, spallAgg, tSpall * (0.35 + pavedWeight * 0.55));
              blastCol = mix(blastCol, vec3(0.018, 0.016, 0.014), tCrack * 0.88);

              float scorchMix = clamp(scorchAmt * (0.72 + 0.28 * sootDetail), 0.0, 0.95);
              diffuseColor.rgb = mix(diffuseColor.rgb, blastCol, scorchMix);
            }
          #endif
          `
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `
          #include <roughnessmap_fragment>
          roughnessFactor = clamp(mix(roughnessFactor, 0.98, clamp(vExtraMix.z * 0.9, 0.0, 0.9)), 0.1, 1.0);
          `
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
          #ifdef USE_NORMALMAP_OBJECTSPACE
            normal = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
            #ifdef FLIP_SIDED
              normal = - normal;
            #endif
            #ifdef DOUBLE_SIDED
              normal = normal * faceDirection;
            #endif
            normal = normalize( normalMatrix * normal );
          #elif defined( USE_NORMALMAP_TANGENTSPACE )
            mat2 rotNA = mat2(0.802, -0.597, 0.597, 0.802);
            vec2 uvNA = (rotNA * vWorldXZ) * 0.21;
            vec3 mapN = texture2D( normalMap, uvNA ).xyz * 2.0 - 1.0;
            mapN.xy *= normalScale * (1.0 - vSurfMix.w * 0.45);
            if (vExtraMix.z > 0.05) {
              float cN1 = noiseTerrain(vWorldXZ * 3.8);
              float cN2 = noiseTerrain(vWorldXZ * 3.8 + vec2(0.15, 0.0));
              float cN3 = noiseTerrain(vWorldXZ * 3.8 + vec2(0.0, 0.15));
              mapN.x += (cN2 - cN1) * vExtraMix.z * 2.6;
              mapN.y += (cN3 - cN1) * vExtraMix.z * 2.6;
            }
            normal = normalize( tbn * mapN );
          #endif
          `
        );
  };

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'terrain';
  refreshTerrainMeshRegion(mesh, 0, 0, 300, mapId);
  return mesh;
}

const _cForest = new THREE.Color(0x28361f);
const _cMoss = new THREE.Color(0x3a4826);
const _cField = new THREE.Color(0x4b5632);
const _cFarmland = new THREE.Color(0x5b5832);
const _cVillage = new THREE.Color(0x4c483a);
const _cCity = new THREE.Color(0x3a3d40);
const _cIndustry = new THREE.Color(0x3b3834);
const _cDirt = new THREE.Color(0x5c4c37);
const _cMud = new THREE.Color(0x352e23);
const _cAsphalt = new THREE.Color(0x2c3034);
const _cSnow = new THREE.Color(0xdbe4ec);
const _cRock = new THREE.Color(0x4a4d52);
const _cSand = new THREE.Color(0xc2ae82);
const _cTmp = new THREE.Color();

function sampleTerrainVertexMod(
  x: number,
  z: number,
  colorOut: THREE.Color,
  mix: { roadW: number; mudW: number; concW: number; snowW: number; sandW: number; wetMudW: number; scorchW: number; trackW: number }
): void {
  if (activeTerrainMods.length === 0) return;
  for (let i = 0; i < activeTerrainMods.length; i++) {
    const m = activeTerrainMods[i];
    const r = m.op === 'crater' ? m.radius * 1.25 : m.radius * 1.12;
    if (Math.abs(x - m.x) > r || Math.abs(z - m.z) > r) continue;
    const dist = Math.hypot(x - m.x, z - m.z);
    if (dist > r) continue;
    const w = THREE.MathUtils.clamp(1 - dist / r, 0, 1);
    const smoothW = w * w * (3 - 2 * w);

    const applySoil = (soil: SoilType, weight: number) => {
      if (soil === 'sand') {
        mix.sandW = Math.max(mix.sandW, weight);
        mix.snowW *= 1 - weight * 0.9;
        mix.concW *= 1 - weight * 0.7;
        mix.wetMudW *= 1 - weight * 0.8;
        colorOut.lerp(_cSand, weight * 0.92);
      } else if (soil === 'snow') {
        mix.snowW = Math.max(mix.snowW, weight);
        mix.sandW *= 1 - weight * 0.85;
        mix.wetMudW *= 1 - weight * 0.85;
        mix.concW *= 1 - weight * 0.8;
        colorOut.lerp(_cSnow, weight * 0.92);
      } else if (soil === 'mud') {
        mix.wetMudW = Math.max(mix.wetMudW, weight);
        mix.mudW = Math.max(mix.mudW, weight * 0.8);
        mix.snowW *= 1 - weight * 0.9;
        mix.sandW *= 1 - weight * 0.8;
        colorOut.lerp(_cMud, weight * 0.9);
      } else {
        // dirt
        mix.roadW = Math.max(mix.roadW, weight * 0.85);
        mix.snowW *= 1 - weight * 0.9;
        mix.sandW *= 1 - weight * 0.75;
        mix.wetMudW *= 1 - weight * 0.75;
        colorOut.lerp(_cDirt, weight * 0.88);
      }
    };

    applySoil(m.soil, smoothW);
    mix.trackW = Math.max(mix.trackW, smoothW);
    if (m.op === 'crater' || (m.scorch ?? 0) > 0) {
      const sw = m.scorch ?? 0.92;
      mix.scorchW = Math.max(mix.scorchW, smoothW * sw);
    }
  }
}

export function refreshTerrainMeshRegion(
  mesh: THREE.Mesh,
  cx: number,
  cz: number,
  radius: number,
  mapId: MapBiomeId = activeMapId
): void {
  const geo = mesh.geometry as THREE.BufferGeometry;
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colorAttr = geo.attributes.color as THREE.BufferAttribute;
  const surfAttr = geo.attributes.aSurfaceMix as THREE.BufferAttribute;
  const extraAttr = geo.attributes.aExtraMix as THREE.BufferAttribute;
  if (!pos || !colorAttr || !surfAttr || !extraAttr) return;

  const fullRefresh = radius >= 260;
  const maxD = radius + 3.5;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    if (!fullRefresh && (Math.abs(x - cx) > maxD || Math.abs(z - cz) > maxD)) continue;

    const y = groundHeightAt(x, z, mapId);
    pos.setY(i, y);

    const rd = distanceToRoad(x, z, mapId);
    const rv = distanceToRiver(x, z, mapId);

    const mix = {
      roadW: 0,
      mudW: 0,
      concW: 0,
      snowW: 0,
      sandW: 0,
      wetMudW: 0,
      scorchW: 0,
      trackW: 0,
    };

    if (mapId === 'forest_frontier') {
      _cTmp.copy(_cForest).lerp(_cMoss, 0.5 + 0.5 * Math.sin(x * 0.05 + z * 0.04));
    } else if (mapId === 'river_kpp') {
      _cTmp.copy(_cField);
      if (z > 24 && z < 84 && Math.abs(x) < 42) {
        mix.concW = 0.65;
        _cTmp.lerp(_cCity, 0.6);
      }
    } else if (mapId === 'rural_village') {
      _cTmp.copy(z > -44 && z < 78 && Math.abs(x) < 48 ? _cVillage : _cField);
    } else if (mapId === 'ruined_city') {
      _cTmp.copy(Math.abs(x) < 52 && z > -80 && z < 90 ? _cCity : _cField);
      if (Math.abs(x) < 46 && z > -76 && z < 86) mix.concW = 0.72;
    } else if (mapId === 'industrial_zone') {
      _cTmp.copy(Math.abs(x) < 54 && z > -74 && z < 88 ? _cIndustry : _cField);
      if (Math.abs(x) < 48 && z > -68 && z < 82) mix.concW = 0.65;
    } else if (mapId === 'farmlands') {
      const furrow = 0.5 + 0.5 * Math.sin(x * 0.55);
      _cTmp.copy(_cFarmland).lerp(_cField, furrow * 0.45);
      if (Math.abs(x) < 35 && Math.abs(z) < 52 && Math.sin(z * 0.08) > 0.1) {
        mix.roadW = 0.35;
      }
    } else if (mapId === 'coastal_port') {
      _cTmp.copy(z > 76 ? _cSand : Math.abs(x) < 56 && z > -64 && z < 78 ? _cCity : _cField);
      if (z > 76) mix.sandW = 0.65;
      if (Math.abs(x) < 52 && z > -58 && z < 78) mix.concW = 0.78;
    } else if (mapId === 'abandoned_airfield') {
      _cTmp.copy(Math.abs(x) < 54 && z > -112 && z < 112 ? _cCity : _cField);
      if (Math.abs(x) < 20 && z > -112 && z < 112) {
        mix.concW = 0.92;
        _cTmp.copy(_cAsphalt);
      } else if (Math.abs(x) < 50 && z > -88 && z < 88) {
        mix.concW = 0.58;
      }
    } else if (mapId === 'rail_station') {
      _cTmp.copy(Math.abs(x) < 52 && z > -86 && z < 94 ? _cCity : _cField);
      if (x > 0 && x < 18 && z > -118 && z < 118) {
        mix.roadW = 0.9;
        _cTmp.lerp(_cIndustry, 0.75);
      } else if (Math.abs(x) < 44 && z > -64 && z < 76) {
        mix.concW = 0.64;
      }
    } else if (mapId === 'mountain_ridge') {
      const snowBlend = THREE.MathUtils.clamp((y - 2.2) / 5.5, 0.2, 0.9);
      _cTmp.copy(_cRock).lerp(_cSnow, snowBlend);
      mix.snowW = snowBlend * 0.85;
    } else {
      _cTmp.copy(_cSnow);
      mix.snowW = 0.92;
      if (Math.abs(x) > 65 || Math.abs(z) > 115) {
        const slopeMix = THREE.MathUtils.clamp((y - 3.2) * 0.12, 0, 0.75);
        _cTmp.lerp(_cRock, slopeMix);
        mix.snowW = 1 - slopeMix;
      }
      if (z > -34 && z < 86 && Math.abs(x) < 46) {
        const tarmac =
          Math.min(1, (46 - Math.abs(x)) / 10) * Math.min(1, Math.min(z + 34, 86 - z) / 8);
        mix.concW = Math.max(mix.concW, tarmac * 0.75);
        _cTmp.lerp(_cCity, tarmac * 0.68);
        mix.snowW *= 1 - tarmac * 0.78;
      }
    }

    if (hasRiverOnMap(mapId) && rv < 8.0) {
      mix.mudW = Math.max(0, 1 - rv / 8.0);
      _cTmp.lerp(_cMud, mix.mudW * 0.88);
    }

    // Pond shorelines & muddy banks
    const pondS = getPondProximityAt(x, z, mapId);
    if (pondS.pond && pondS.normDist < 1.35) {
      const bankW = THREE.MathUtils.clamp((1.35 - pondS.normDist) / 0.55, 0, 1);
      mix.mudW = Math.max(mix.mudW, bankW * 0.92);
      mix.wetMudW = Math.max(mix.wetMudW, bankW * 0.72);
      _cTmp.lerp(_cMud, bankW * 0.85);
    }

    // Forest belt leaf/needle litter transition
    const beltInfo = getForestBeltInfoAt(x, z, mapId);
    if (beltInfo.intensity > 0.05 && !isSnowBiome(mapId)) {
      const litterColor = beltInfo.style === 'dry' ? _cDirt : beltInfo.style === 'birch' ? _cMoss : _cForest;
      _cTmp.lerp(litterColor, beltInfo.intensity * 0.65);
      mix.mudW = Math.max(mix.mudW, beltInfo.intensity * 0.25);
    }

    // Secondary dirt country track surface blend
    const stDist = distanceToSideTrack(x, z, mapId);
    if (stDist < 3.0) {
      const stm = 1 - stDist / 3.0;
      mix.roadW = Math.max(mix.roadW, stm * 0.82);
      _cTmp.lerp(_cDirt, stm * 0.85);
    }

    if (rd < 6.4 && !(mapId === 'coastal_port' && z > 78)) {
      const rm = Math.max(0, 1 - rd / 6.4);
      if (
        mapId === 'ruined_city' ||
        mapId === 'alpine_base' ||
        mapId === 'industrial_zone' ||
        mapId === 'coastal_port' ||
        mapId === 'abandoned_airfield' ||
        mapId === 'rail_station' ||
        (mapId === 'river_kpp' && z > 18)
      ) {
        mix.concW = Math.max(mix.concW, rm * 0.95);
        _cTmp.lerp(_cAsphalt, rm * 0.9);
        mix.snowW *= 1 - rm * 0.85;
      } else {
        mix.roadW = Math.max(mix.roadW, rm * 0.95);
        _cTmp.lerp(_cDirt, rm * 0.9);
        mix.snowW *= 1 - rm * 0.75;
      }
    }

    sampleTerrainVertexMod(x, z, _cTmp, mix);

    const noise =
      (Math.sin(x * 0.16) + Math.cos(z * 0.19) + Math.sin((x - z) * 0.37) * 0.5) * 0.042;
    colorAttr.setXYZ(
      i,
      THREE.MathUtils.clamp(_cTmp.r + noise, 0, 1),
      THREE.MathUtils.clamp(_cTmp.g + noise, 0, 1),
      THREE.MathUtils.clamp(_cTmp.b + noise, 0, 1)
    );
    surfAttr.setXYZW(i, mix.roadW, mix.mudW, mix.concW, mix.snowW);
    extraAttr.setXYZW(i, mix.sandW, mix.wetMudW, mix.scorchW, mix.trackW);
  }

  pos.needsUpdate = true;
  colorAttr.needsUpdate = true;
  surfAttr.needsUpdate = true;
  extraAttr.needsUpdate = true;
  geo.computeVertexNormals();
}

export function resolveCharacterCollisions(
  pos: THREE.Vector3,
  radius: number,
  collisions: WorldCollisionData
): void {
  pos.x = THREE.MathUtils.clamp(pos.x, PLAYABLE_BOUNDS.minX, PLAYABLE_BOUNDS.maxX);
  pos.z = THREE.MathUtils.clamp(pos.z, PLAYABLE_BOUNDS.minZ, PLAYABLE_BOUNDS.maxZ);
  if (hasHarborWater() && pos.z > 83 && Math.abs(pos.x) > 10) {
    pos.z = 83;
  }

  for (let i = 0; i < collisions.cylinders.length; i++) {
    const c = collisions.cylinders[i];
    if (c.radius <= 0.01) continue;
    const dx = pos.x - c.x;
    const dz = pos.z - c.z;
    const minDist = radius + c.radius;
    const distSq = dx * dx + dz * dz;
    if (distSq < minDist * minDist && distSq > 1e-6) {
      const d = Math.sqrt(distSq);
      const push = (minDist - d) / d;
      pos.x += dx * push;
      pos.z += dz * push;
    }
  }

  for (let i = 0; i < collisions.boxes.length; i++) {
    const b = collisions.boxes[i];
    if (b.maxY <= -99) continue;
    const minY = b.minY ?? -10;
    if (pos.y > b.maxY - 0.15 || pos.y + 1.55 < minY) continue;
    const closestX = THREE.MathUtils.clamp(pos.x, b.minX, b.maxX);
    const closestZ = THREE.MathUtils.clamp(pos.z, b.minZ, b.maxZ);
    const dx = pos.x - closestX;
    const dz = pos.z - closestZ;
    const distSq = dx * dx + dz * dz;
    if (distSq < radius * radius) {
      if (distSq > 1e-6) {
        const d = Math.sqrt(distSq);
        const push = (radius - d) / d;
        pos.x += dx * push;
        pos.z += dz * push;
      } else {
        const left = Math.abs(pos.x - b.minX);
        const right = Math.abs(b.maxX - pos.x);
        const back = Math.abs(pos.z - b.minZ);
        const front = Math.abs(b.maxZ - pos.z);
        const m = Math.min(left, right, back, front);
        if (m === left) pos.x = b.minX - radius;
        else if (m === right) pos.x = b.maxX + radius;
        else if (m === back) pos.z = b.minZ - radius;
        else pos.z = b.maxZ + radius;
      }
    }
  }
}
