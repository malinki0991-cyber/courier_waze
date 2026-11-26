import {
  BuildingDamageMark,
  MapBiomeId,
  PhysicsPropState,
  PlacedWorldObject,
  TerrainModification,
} from './types';

export interface PersistentWorldState {
  version: 1;
  mapId: MapBiomeId;
  placedObjects: PlacedWorldObject[];
  terrainMods: TerrainModification[];
  buildingDamages: BuildingDamageMark[];
  destroyedPropIds: string[];
  collectedWreckIds: string[];
  physicsProps: PhysicsPropState[];
}

const STORAGE_PREFIX = 'frontline_world_state_v1_';

export function loadSavedWorldState(mapId: MapBiomeId): PersistentWorldState {
  const empty: PersistentWorldState = {
    version: 1,
    mapId,
    placedObjects: [],
    terrainMods: [],
    buildingDamages: [],
    destroyedPropIds: [],
    collectedWreckIds: [],
    physicsProps: [],
  };

  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${mapId}`);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<PersistentWorldState>;
    if (!parsed || typeof parsed !== 'object') return empty;
    return {
      version: 1,
      mapId,
      placedObjects: Array.isArray(parsed.placedObjects) ? parsed.placedObjects.slice(0, 80) : [],
      terrainMods: Array.isArray(parsed.terrainMods) ? parsed.terrainMods.slice(0, 140) : [],
      buildingDamages: Array.isArray(parsed.buildingDamages) ? parsed.buildingDamages.slice(0, 90) : [],
      destroyedPropIds: Array.isArray(parsed.destroyedPropIds)
        ? parsed.destroyedPropIds.slice(0, 120)
        : [],
      collectedWreckIds: Array.isArray(parsed.collectedWreckIds)
        ? parsed.collectedWreckIds.slice(0, 60)
        : [],
      physicsProps: Array.isArray(parsed.physicsProps) ? parsed.physicsProps.slice(0, 40) : [],
    };
  } catch {
    return empty;
  }
}

export function saveWorldState(state: PersistentWorldState): void {
  try {
    const trimmed: PersistentWorldState = {
      version: 1,
      mapId: state.mapId,
      placedObjects: state.placedObjects.slice(-80),
      terrainMods: state.terrainMods.slice(-140),
      buildingDamages: state.buildingDamages.slice(-90),
      destroyedPropIds: state.destroyedPropIds.slice(-120),
      collectedWreckIds: state.collectedWreckIds.slice(-60),
      physicsProps: state.physicsProps.slice(-40),
    };
    localStorage.setItem(`${STORAGE_PREFIX}${state.mapId}`, JSON.stringify(trimmed));
  } catch {
    // ignore storage quota failures
  }
}

export function clearSavedWorldState(mapId: MapBiomeId): void {
  try {
    localStorage.removeItem(`${STORAGE_PREFIX}${mapId}`);
  } catch {
    // ignore
  }
}
