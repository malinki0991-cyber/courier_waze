import * as THREE from 'three';
import { SpatialAudioEngine } from './audio';
import {
  BuiltFlyingObjectRig,
  BuiltPlaceableRig,
  createBuildGhostPreview,
  createFlyingObjectModel,
  createPhysicsPropMesh,
  createPlaceableObjectMesh,
  getPlaceableMeta,
  PLACEABLE_CATALOG,
  SOIL_LABELS,
} from './interactiveModels';
import { disposeObject3D } from './models';
import { NavGrid } from './pathfinding';
import { resolveSphereWorld } from './physics';
import {
  applyTerrainModificationToMesh,
  BoxCollider,
  clearTerrainModifications,
  getTerrainModifications,
  groundHeightAt,
  PLAYABLE_BOUNDS,
  setTerrainModifications,
  walkableHeightAt,
  WorldCollisionData,
} from './terrain';
import { GameTextureSet } from './textures';
import {
  BuildingDamageMark,
  FlyingObjectKind,
  FlyingObjectStateCode,
  FlyingObjectStatus,
  FlyingObjectVariant,
  MapBiomeId,
  PhysicsPropKind,
  PhysicsPropState,
  PlaceableObjectType,
  PlacedWorldObject,
  SoilType,
  TerrainModification,
} from './types';
import {
  clearSavedWorldState,
  loadSavedWorldState,
  saveWorldState,
} from './worldPersistence';
import {
  BlastDecalMaterialHandle,
  createBlastDamageDecalMaterial,
  createBlastDecalGeometry,
  deterministicMarkSeed,
  PersistentExplosionVfxManager,
} from './explosionDamageVfx';

export interface FlyingObjectActor {
  id: string;
  callsign: string;
  kind: FlyingObjectKind;
  variant: FlyingObjectVariant;
  state: FlyingObjectStateCode;
  rig: BuiltFlyingObjectRig;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  hp: number;
  maxHp: number;
  orbitCenter: THREE.Vector2;
  orbitRadius: number;
  orbitAngle: number;
  orbitSpeed: number;
  cruiseAlt: number;
  spinVel: THREE.Vector3;
  buzzCooldown: number;
  smokeCooldown: number;
  sparkCooldown: number;
  collected: boolean;
  beacon?: THREE.Mesh;
}

export interface PlacedObjectRuntime {
  data: PlacedWorldObject;
  rig: BuiltPlaceableRig;
  colliderIndex?: number;
}

export interface PhysicsPropRuntime {
  state: PhysicsPropState;
  mesh: THREE.Group;
  radius: number;
  isMetal: boolean;
  label: string;
  light?: THREE.PointLight;
}

export interface InteractiveWorldCallbacks {
  onExplosion: (pos: THREE.Vector3, radius: number, damage: number) => void;
  onSpawnSmoke: (pos: THREE.Vector3, color: number, scale: number, life: number) => void;
  onSpawnSpark: (pos: THREE.Vector3, count: number) => void;
  onPushRadio: (sender: string, role: string, text: string, priority?: 'normal' | 'alert' | 'command' | 'event') => void;
  onGrantSalvageReward: (kind: FlyingObjectKind) => void;
  onSyncPlacedObject?: (obj: PlacedWorldObject) => void;
  onSyncMovedObject?: (id: string, x: number, y: number, z: number, yaw: number) => void;
  onSyncRemovedObject?: (id: string) => void;
  onSyncTogglePower?: (id: string, poweredOn: boolean) => void;
  onSyncTerrainMod?: (mod: TerrainModification) => void;
  onSyncBuildingDamage?: (mark: BuildingDamageMark) => void;
  onSyncPhysicsProp?: (prop: PhysicsPropState) => void;
  onSyncFlyingHit?: (id: string, dmg: number, pos: THREE.Vector3) => void;
  onSyncFlyingCollect?: (id: string) => void;
}

const _ray = new THREE.Raycaster();
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

const SOIL_ORDER: SoilType[] = ['dirt', 'sand', 'snow', 'mud'];

export class InteractiveWorldManager {
  private scene: THREE.Scene;
  private textures: GameTextureSet;
  private audio: SpatialAudioEngine;
  private cb: InteractiveWorldCallbacks;

  public placedObjects: PlacedObjectRuntime[] = [];
  public flyingObjects: FlyingObjectActor[] = [];
  public physicsProps: PhysicsPropRuntime[] = [];
  public buildingDamageMarks: BuildingDamageMark[] = [];
  private buildingDamageMeshes: THREE.Mesh[] = [];
  private blastDecalMat: BlastDecalMaterialHandle;
  private explosionVfx: PersistentExplosionVfxManager;
  private currentElapsed = 0;
  private latestCollisions: WorldCollisionData | null = null;

  private destroyedPropIds = new Set<string>();
  private collectedWreckIds = new Set<string>();
  private isMultiplayer = false;
  private mapId: MapBiomeId = 'forest_frontier';

  // Shovel & Builder states
  public shovelSoil: SoilType = 'dirt';
  public shovelRadius = 1.65;
  public shovelSwingTimer = 0;
  public buildIndex = 0;
  public buildRotation = 0;
  public buildValid = true;
  private ghostPreview: {
    type: PlaceableObjectType;
    root: THREE.Group;
    setValid: (v: boolean) => void;
  } | null = null;

  public carryingPlacedId: string | null = null;
  public carryingPhysicsPropId: string | null = null;

  private activeShadowCastEnabled = true;

  constructor(
    scene: THREE.Scene,
    textures: GameTextureSet,
    audio: SpatialAudioEngine,
    cb: InteractiveWorldCallbacks,
    isSoftwareGl = false
  ) {
    this.scene = scene;
    this.textures = textures;
    this.audio = audio;
    this.cb = cb;
    this.blastDecalMat = createBlastDamageDecalMaterial();
    this.explosionVfx = new PersistentExplosionVfxManager(scene, isSoftwareGl);
  }

  public setShadowCastingAllowed(allowed: boolean): void {
    this.activeShadowCastEnabled = allowed;
  }

  public getSelectedBuildType(): PlaceableObjectType {
    return PLACEABLE_CATALOG[this.buildIndex % PLACEABLE_CATALOG.length].type;
  }

  public cycleBuildItem(delta = 1): void {
    const len = PLACEABLE_CATALOG.length;
    this.buildIndex = ((this.buildIndex + delta) % len + len) % len;
    this.rebuildGhostIfNeeded();
  }

  public selectBuildItem(type: PlaceableObjectType): void {
    const idx = PLACEABLE_CATALOG.findIndex((i) => i.type === type);
    if (idx >= 0) {
      this.buildIndex = idx;
      this.rebuildGhostIfNeeded();
    }
  }

  public rotateBuildPreview(deltaDeg = 22.5): void {
    this.buildRotation = (this.buildRotation + (deltaDeg * Math.PI) / 180) % (Math.PI * 2);
  }

  public cycleShovelSoil(): SoilType {
    const idx = SOIL_ORDER.indexOf(this.shovelSoil);
    this.shovelSoil = SOIL_ORDER[(idx + 1) % SOIL_ORDER.length];
    return this.shovelSoil;
  }

  public selectShovelSoil(soil: SoilType): void {
    this.shovelSoil = soil;
  }

  public toggleShovelRadius(): number {
    this.shovelRadius = this.shovelRadius < 1.9 ? 2.4 : 1.35;
    return this.shovelRadius;
  }

  public getCarryingLabel(): string | null {
    if (this.carryingPlacedId) {
      const p = this.placedObjects.find((o) => o.data.id === this.carryingPlacedId);
      return p ? `${getPlaceableMeta(p.data.type).shortLabel} (перенос)` : 'Объект';
    }
    if (this.carryingPhysicsPropId) {
      const pp = this.physicsProps.find((p) => p.state.id === this.carryingPhysicsPropId);
      return pp ? `${pp.label} (в руках)` : 'Предмет';
    }
    return null;
  }

  public clearAll(terrainMesh?: THREE.Mesh | null): void {
    this.carryingPlacedId = null;
    this.carryingPhysicsPropId = null;

    if (this.ghostPreview) {
      this.scene.remove(this.ghostPreview.root);
      disposeObject3D(this.ghostPreview.root);
      this.ghostPreview = null;
    }

    for (const po of this.placedObjects) {
      this.scene.remove(po.rig.root);
      disposeObject3D(po.rig.root);
    }
    this.placedObjects = [];

    for (const fo of this.flyingObjects) {
      this.scene.remove(fo.rig.root);
      disposeObject3D(fo.rig.root);
    }
    this.flyingObjects = [];

    for (const pp of this.physicsProps) {
      this.scene.remove(pp.mesh);
      disposeObject3D(pp.mesh);
    }
    this.physicsProps = [];

    for (const bm of this.buildingDamageMeshes) {
      this.scene.remove(bm);
      bm.geometry.dispose();
    }
    this.buildingDamageMeshes = [];
    this.buildingDamageMarks = [];
    this.explosionVfx.clearAll();

    this.destroyedPropIds.clear();
    this.collectedWreckIds.clear();
    clearTerrainModifications(terrainMesh ?? undefined, this.mapId);
  }

  public dispose(): void {
    this.clearAll();
    this.blastDecalMat.dispose();
    this.explosionVfx.dispose();
  }

  public initForMap(
    mapId: MapBiomeId,
    isMultiplayer: boolean,
    collisions: WorldCollisionData,
    navGrid: NavGrid,
    terrainMesh?: THREE.Mesh | null,
    remoteSnapshot?: {
      placedObjects?: PlacedWorldObject[];
      terrainMods?: TerrainModification[];
      buildingDamages?: BuildingDamageMark[];
      destroyedProps?: string[];
      collectedWrecks?: string[];
      physicsProps?: PhysicsPropState[];
      flyingStates?: {
        id: string;
        state: FlyingObjectStateCode;
        hp: number;
        x: number;
        y: number;
        z: number;
      }[];
    }
  ): void {
    this.clearAll(terrainMesh);
    this.mapId = mapId;
    this.isMultiplayer = isMultiplayer;
    this.latestCollisions = collisions;

    const saved = !isMultiplayer ? loadSavedWorldState(mapId) : null;
    const mods = isMultiplayer ? remoteSnapshot?.terrainMods ?? [] : saved?.terrainMods ?? [];
    if (mods.length > 0) {
      setTerrainModifications(mods, terrainMesh ?? undefined, mapId);
      this.explosionVfx.hydrateSavedCraters(mods, mapId);
    }

    const placed = isMultiplayer
      ? remoteSnapshot?.placedObjects ?? []
      : saved?.placedObjects ?? [];
    for (const obj of placed) {
      this.spawnPlacedObjectLocal(obj, collisions, navGrid);
    }

    const damages = isMultiplayer
      ? remoteSnapshot?.buildingDamages ?? []
      : saved?.buildingDamages ?? [];
    for (const dm of damages) {
      this.addBuildingDamageDecalLocal(dm, false);
    }

    const destroyedList = isMultiplayer
      ? remoteSnapshot?.destroyedProps ?? []
      : saved?.destroyedPropIds ?? [];
    for (const pid of destroyedList) {
      this.markDestructibleDestroyedLocal(pid, collisions, navGrid);
    }

    const wrecks = isMultiplayer
      ? remoteSnapshot?.collectedWrecks ?? []
      : saved?.collectedWreckIds ?? [];
    wrecks.forEach((w) => this.collectedWreckIds.add(w));

    // Default interactive physics props around base/camp + saved positions
    this.spawnDefaultPhysicsProps(
      isMultiplayer ? remoteSnapshot?.physicsProps : saved?.physicsProps
    );

    // Spawn arcade stylized flying objects ("Герань", recon wings, cargo gliders)
    this.spawnInitialFlyingObjects(remoteSnapshot?.flyingStates);
  }

  public persistLocalState(): void {
    if (this.isMultiplayer) return;
    saveWorldState({
      version: 1,
      mapId: this.mapId,
      placedObjects: this.placedObjects.map((p) => p.data),
      terrainMods: getTerrainModifications(),
      buildingDamages: this.buildingDamageMarks,
      destroyedPropIds: Array.from(this.destroyedPropIds),
      collectedWreckIds: Array.from(this.collectedWreckIds),
      physicsProps: this.physicsProps.map((p) => p.state),
    });
  }

  public resetPersistentWorld(
    collisions: WorldCollisionData,
    navGrid: NavGrid,
    terrainMesh?: THREE.Mesh | null
  ): void {
    clearSavedWorldState(this.mapId);
    this.clearAll(terrainMesh);
    this.navRebuild(collisions, navGrid);
    this.spawnDefaultPhysicsProps();
    this.spawnInitialFlyingObjects();
  }

  private navRebuild(collisions: WorldCollisionData, navGrid: NavGrid): void {
    navGrid.rebuild(collisions, this.mapId);
  }

  public recordDestructibleDestroyed(propId: string): void {
    this.destroyedPropIds.add(propId);
    this.persistLocalState();
  }

  public markDestructibleDestroyedLocal(
    propId: string,
    collisions: WorldCollisionData,
    navGrid: NavGrid
  ): void {
    this.destroyedPropIds.add(propId);
    const d = collisions.destructibles.find((item) => item.id === propId);
    if (!d || d.destroyed) return;
    d.destroyed = true;
    d.mesh.visible = false;
    if (d.colliderIndex !== undefined && collisions.boxes[d.colliderIndex]) {
      navGrid.markBox(collisions.boxes[d.colliderIndex], 0);
      collisions.boxes[d.colliderIndex].maxY = -100;
    }
    if (d.kind === 'barrel') {
      for (let i = 0; i < collisions.cylinders.length; i++) {
        const cy = collisions.cylinders[i];
        if (Math.hypot(cy.x - d.pos.x, cy.z - d.pos.z) < 0.25) {
          cy.radius = 0;
          break;
        }
      }
    }
  }

  public spawnExplosionCraterAndMarks(
    pos: THREE.Vector3,
    radius: number,
    collisions: WorldCollisionData,
    terrainMesh?: THREE.Mesh | null,
    syncToNet = true
  ): void {
    // 1. Permanent terrain crater depression + rim + scorch shader blend
    const craterRadius = THREE.MathUtils.clamp(radius * 0.42, 1.4, 4.4);
    const craterDepth = THREE.MathUtils.clamp(radius * 0.085, 0.32, 1.05);
    const mod: TerrainModification = {
      id: `cr-${Date.now().toString(36)}-${Math.floor(Math.random() * 999)}`,
      op: 'crater',
      x: Number(pos.x.toFixed(2)),
      z: Number(pos.z.toFixed(2)),
      radius: Number(craterRadius.toFixed(2)),
      depth: Number(craterDepth.toFixed(2)),
      soil: this.mapId === 'alpine_base' || this.mapId === 'mountain_ridge' ? 'snow' : 'dirt',
      scorch: 0.96,
    };
    applyTerrainModificationToMesh(mod, terrainMesh ?? undefined, this.mapId);
    if (syncToNet) this.cb.onSyncTerrainMod?.(mod);

    // Register persistent dust wisps, post-blast dust plume & 3D spall chips around crater
    this.explosionVfx.addCraterDamageSite(pos, craterRadius, this.mapId, true);

    // 2. Persistent shader blast burn/spall marks on nearby walls, pillars, roofs, floors & hard coverings
    this.latestCollisions = collisions;
    if (collisions.occluders.length > 0) {
      const origin = _vB.set(pos.x, pos.y + 0.35, pos.z);
      const dirs: [number, number, number][] = [
        [1, 0.12, 0],
        [-1, 0.12, 0],
        [0, 0.12, 1],
        [0, 0.12, -1],
        [0.707, 0.18, 0.707],
        [-0.707, 0.18, 0.707],
        [0.707, 0.18, -0.707],
        [-0.707, 0.18, -0.707],
        [0, -1, 0],
      ];
      const placedSpots: { x: number; y: number; z: number }[] = [];
      for (let d = 0; d < dirs.length; d++) {
        _vA.set(dirs[d][0], dirs[d][1], dirs[d][2]).normalize();
        _ray.set(origin, _vA);
        _ray.far = d === 8 ? 3.2 : Math.min(8.8, radius * 0.92);
        const hits = _ray.intersectObjects(collisions.occluders, false);
        const hit = hits[0];
        const face = hit?.face;
        if (hit && face) {
          // Avoid duplicate overlapping decals from adjacent cardinal/diagonal rays on flat walls
          let tooClose = false;
          for (let p = 0; p < placedSpots.length; p++) {
            const ps = placedSpots[p];
            if (Math.hypot(hit.point.x - ps.x, hit.point.y - ps.y, hit.point.z - ps.z) < 0.95) {
              tooClose = true;
              break;
            }
          }
          if (tooClose) continue;
          placedSpots.push({ x: hit.point.x, y: hit.point.y, z: hit.point.z });

          const n = face.normal.clone().transformDirection(hit.object.matrixWorld).normalize();
          const mark: BuildingDamageMark = {
            id: `bd-${Date.now().toString(36)}-${d}-${Math.floor(Math.random() * 99)}`,
            x: Number(hit.point.x.toFixed(2)),
            y: Number(hit.point.y.toFixed(2)),
            z: Number(hit.point.z.toFixed(2)),
            nx: Number(n.x.toFixed(2)),
            ny: Number(n.y.toFixed(2)),
            nz: Number(n.z.toFixed(2)),
            radius: Number(THREE.MathUtils.clamp(radius * 0.25, 0.95, 2.95).toFixed(2)),
            intensity: 0.94,
          };
          this.addBuildingDamageDecalLocal(mark, true);
          if (syncToNet) this.cb.onSyncBuildingDamage?.(mark);
        }
      }
    }

    // 3. Impulse nearby physics props
    for (const pp of this.physicsProps) {
      const dist = Math.hypot(pp.state.x - pos.x, pp.state.z - pos.z);
      if (dist < radius * 1.1 && this.carryingPhysicsPropId !== pp.state.id) {
        const strength = (1 - dist / (radius * 1.1)) * 12;
        const dx = (pp.state.x - pos.x) / Math.max(0.2, dist);
        const dz = (pp.state.z - pos.z) / Math.max(0.2, dist);
        pp.state.vx += dx * strength;
        pp.state.vy += 4.5 + strength * 0.45;
        pp.state.vz += dz * strength;
        if (syncToNet) this.cb.onSyncPhysicsProp?.(pp.state);
      }
    }

    this.persistLocalState();
  }

  public addBuildingDamageDecalLocal(mark: BuildingDamageMark, isFreshExplosion = true): void {
    if (this.buildingDamageMarks.some((m) => m.id === mark.id)) return;
    if (this.buildingDamageMarks.length >= 90) {
      this.buildingDamageMarks.shift();
      const oldMesh = this.buildingDamageMeshes.shift();
      if (oldMesh) {
        this.scene.remove(oldMesh);
        oldMesh.geometry.dispose();
      }
    }
    this.buildingDamageMarks.push(mark);

    const seed = deterministicMarkSeed(mark);
    const spawnTime = isFreshExplosion ? this.currentElapsed : -100;
    const surfaceKind = Math.abs(mark.ny) > 0.65 ? 1.0 : 0.0;
    const geo = createBlastDecalGeometry(
      mark.radius * 1.95,
      seed,
      spawnTime,
      mark.intensity,
      surfaceKind
    );
    const mesh = new THREE.Mesh(geo, this.blastDecalMat.material);
    _vA.set(mark.nx, mark.ny, mark.nz).normalize();
    mesh.position.set(
      mark.x + _vA.x * 0.032,
      mark.y + _vA.y * 0.032,
      mark.z + _vA.z * 0.032
    );
    _vB.copy(mesh.position).add(_vA);
    mesh.lookAt(_vB);
    this.scene.add(mesh);
    this.buildingDamageMeshes.push(mesh);

    // Attach persistent dust wisps & wall/surface spall chips
    this.explosionVfx.addWallOrSurfaceDamageSite(
      mark,
      this.mapId,
      this.latestCollisions,
      isFreshExplosion
    );
  }

  public createGroundBlastDecalMesh(
    x: number,
    y: number,
    z: number,
    size: number,
    intensity = 0.92
  ): THREE.Mesh {
    const seed = deterministicMarkSeed({ x, y, z, radius: size });
    const geo = createBlastDecalGeometry(size, seed, this.currentElapsed, intensity, 1.0);
    const mesh = new THREE.Mesh(geo, this.blastDecalMat.material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = seed * Math.PI * 2;
    mesh.position.set(x, y + 0.038, z);
    return mesh;
  }

  public applyRemoteTerrainMod(
    mod: TerrainModification,
    terrainMesh?: THREE.Mesh | null
  ): void {
    applyTerrainModificationToMesh(mod, terrainMesh ?? undefined, this.mapId);
    if (mod.op === 'crater') {
      _vA.set(mod.x, groundHeightAt(mod.x, mod.z, this.mapId), mod.z);
      this.explosionVfx.addCraterDamageSite(_vA, mod.radius, this.mapId, true);
    }
  }

  // ==================== SHOVEL INTERACTION ====================

  public useShovel(
    mode: 'dig' | 'fill',
    camera: THREE.Camera,
    terrainMesh: THREE.Mesh | null,
    collisions: WorldCollisionData
  ): boolean {
    if (!terrainMesh) return false;
    _vA.set(0, 0, -1).applyQuaternion(camera.quaternion);
    _ray.set(camera.position, _vA);
    _ray.far = 5.4;
    const hits = _ray.intersectObject(terrainMesh, false);
    if (hits.length === 0) return false;

    const pt = hits[0].point;
    this.shovelSwingTimer = 0.34;
    this.audio.playDigSoil(this.shovelSoil, pt);

    const mod: TerrainModification = {
      id: `sh-${Date.now().toString(36)}-${Math.floor(Math.random() * 999)}`,
      op: mode,
      x: Number(THREE.MathUtils.clamp(pt.x, PLAYABLE_BOUNDS.minX + 3, PLAYABLE_BOUNDS.maxX - 3).toFixed(2)),
      z: Number(THREE.MathUtils.clamp(pt.z, PLAYABLE_BOUNDS.minZ + 3, PLAYABLE_BOUNDS.maxZ - 3).toFixed(2)),
      radius: Number(this.shovelRadius.toFixed(2)),
      depth: mode === 'dig' ? 0.44 : 0.34,
      soil: this.shovelSoil,
    };

    applyTerrainModificationToMesh(mod, terrainMesh, this.mapId);
    this.cb.onSpawnSmoke(
      new THREE.Vector3(pt.x, pt.y + 0.15, pt.z),
      this.shovelSoil === 'snow'
        ? 0xe8f2ff
        : this.shovelSoil === 'sand'
        ? 0xd6c294
        : 0x5c4a35,
      1.2,
      0.55
    );

    // Reseat placed objects / physics props whose terrain moved under them
    for (const po of this.placedObjects) {
      if (Math.hypot(po.data.x - pt.x, po.data.z - pt.z) < mod.radius + 1.5) {
        const ny = walkableHeightAt(po.data.x, po.data.z, po.data.y + 2, collisions, this.mapId).y;
        po.data.y = ny;
        po.rig.root.position.y = ny;
      }
    }
    for (const pp of this.physicsProps) {
      if (Math.hypot(pp.state.x - pt.x, pp.state.z - pt.z) < mod.radius + 1.2) {
        const ny = walkableHeightAt(pp.state.x, pp.state.z, pp.state.y + 2, collisions, this.mapId).y;
        pp.state.y = ny;
        pp.mesh.position.y = ny;
      }
    }

    this.cb.onSyncTerrainMod?.(mod);
    this.persistLocalState();
    return true;
  }

  // ==================== BUILDER & PLACEMENT SYSTEM ====================

  private rebuildGhostIfNeeded(): void {
    const wanted = this.getSelectedBuildType();
    if (this.ghostPreview && this.ghostPreview.type === wanted) return;
    if (this.ghostPreview) {
      this.scene.remove(this.ghostPreview.root);
      disposeObject3D(this.ghostPreview.root);
      this.ghostPreview = null;
    }
    const created = createBuildGhostPreview(wanted, this.textures);
    created.root.visible = false;
    this.scene.add(created.root);
    this.ghostPreview = { type: wanted, ...created };
  }

  public updateBuildPreview(
    active: boolean,
    camera: THREE.Camera,
    playerPos: THREE.Vector3,
    terrainMesh: THREE.Mesh | null,
    collisions: WorldCollisionData
  ): { x: number; y: number; z: number; valid: boolean } | null {
    if (!active) {
      if (this.ghostPreview) this.ghostPreview.root.visible = false;
      return null;
    }

    // If carrying an existing placed object, preview its type
    const carryingObj = this.carryingPlacedId
      ? this.placedObjects.find((p) => p.data.id === this.carryingPlacedId)
      : undefined;
    if (carryingObj && this.ghostPreview?.type !== carryingObj.data.type) {
      this.selectBuildItem(carryingObj.data.type);
    }

    this.rebuildGhostIfNeeded();
    if (!this.ghostPreview || !terrainMesh) return null;

    _vA.set(0, 0, -1).applyQuaternion(camera.quaternion);
    _ray.set(camera.position, _vA);
    _ray.far = 11.5;
    const hits = _ray.intersectObject(terrainMesh, false);

    let px: number;
    let pz: number;
    if (hits.length > 0) {
      px = hits[0].point.x;
      pz = hits[0].point.z;
    } else {
      const flatFwd = new THREE.Vector3(_vA.x, 0, _vA.z);
      if (flatFwd.lengthSq() < 0.01) flatFwd.set(0, 0, -1);
      flatFwd.normalize();
      px = playerPos.x + flatFwd.x * 4.5;
      pz = playerPos.z + flatFwd.z * 4.5;
    }

    px = THREE.MathUtils.clamp(px, PLAYABLE_BOUNDS.minX + 3, PLAYABLE_BOUNDS.maxX - 3);
    pz = THREE.MathUtils.clamp(pz, PLAYABLE_BOUNDS.minZ + 3, PLAYABLE_BOUNDS.maxZ - 3);
    const py = walkableHeightAt(px, pz, playerPos.y + 4, collisions, this.mapId).y;

    const meta = getPlaceableMeta(this.ghostPreview.type);
    const distFromPlayer = Math.hypot(px - playerPos.x, pz - playerPos.z);
    const tooClose = meta.blocksMovement && distFromPlayer < Math.max(meta.halfW, meta.halfD) + 0.85;
    const valid = !tooClose && distFromPlayer <= 12.5;
    this.buildValid = valid;

    this.ghostPreview.root.visible = true;
    this.ghostPreview.root.position.set(px, py, pz);
    this.ghostPreview.root.rotation.y = this.buildRotation;
    this.ghostPreview.setValid(valid);
    return { x: px, y: py, z: pz, valid };
  }

  public placeOrDropObject(
    camera: THREE.Camera,
    playerPos: THREE.Vector3,
    terrainMesh: THREE.Mesh | null,
    collisions: WorldCollisionData,
    navGrid: NavGrid
  ): boolean {
    if (this.carryingPhysicsPropId) {
      const pp = this.physicsProps.find((p) => p.state.id === this.carryingPhysicsPropId);
      if (pp) {
        _vA.set(0, 0, -1).applyQuaternion(camera.quaternion);
        pp.state.vx = _vA.x * 5.2;
        pp.state.vy = 2.4 + _vA.y * 3.0;
        pp.state.vz = _vA.z * 5.2;
        this.carryingPhysicsPropId = null;
        this.audio.playPlaceObject(pp.mesh.position);
        this.cb.onSyncPhysicsProp?.(pp.state);
        this.persistLocalState();
        return true;
      }
      this.carryingPhysicsPropId = null;
    }

    const preview = this.updateBuildPreview(true, camera, playerPos, terrainMesh, collisions);
    if (!preview || !preview.valid) return false;

    if (this.carryingPlacedId) {
      const target = this.placedObjects.find((p) => p.data.id === this.carryingPlacedId);
      this.carryingPlacedId = null;
      if (target) {
        this.movePlacedObjectLocal(
          target.data.id,
          preview.x,
          preview.y,
          preview.z,
          this.buildRotation,
          collisions,
          navGrid
        );
        this.audio.playPlaceObject(target.rig.root.position);
        this.cb.onSyncMovedObject?.(
          target.data.id,
          preview.x,
          preview.y,
          preview.z,
          this.buildRotation
        );
        this.persistLocalState();
        return true;
      }
    }

    const type = this.getSelectedBuildType();
    const meta = getPlaceableMeta(type);
    const obj: PlacedWorldObject = {
      id: `obj-${Date.now().toString(36)}-${Math.floor(Math.random() * 999)}`,
      type,
      x: Number(preview.x.toFixed(2)),
      y: Number(preview.y.toFixed(2)),
      z: Number(preview.z.toFixed(2)),
      yaw: Number(this.buildRotation.toFixed(3)),
      poweredOn: meta.defaultPoweredOn,
    };

    const placed = this.spawnPlacedObjectLocal(obj, collisions, navGrid);
    this.audio.playPlaceObject(placed.rig.root.position);
    this.cb.onSyncPlacedObject?.(obj);
    this.persistLocalState();
    return true;
  }

  public spawnPlacedObjectLocal(
    obj: PlacedWorldObject,
    collisions: WorldCollisionData,
    navGrid: NavGrid
  ): PlacedObjectRuntime {
    const existing = this.placedObjects.find((p) => p.data.id === obj.id);
    if (existing) {
      this.movePlacedObjectLocal(obj.id, obj.x, obj.y, obj.z, obj.yaw, collisions, navGrid);
      this.setPlacedObjectPowerLocal(obj.id, obj.poweredOn);
      return existing;
    }

    const rig = createPlaceableObjectMesh(obj.type, this.textures, obj.poweredOn, true);
    rig.root.position.set(obj.x, obj.y, obj.z);
    rig.root.rotation.y = obj.yaw;
    this.scene.add(rig.root);

    let colliderIndex: number | undefined;
    if (rig.meta.blocksMovement) {
      const cos = Math.abs(Math.cos(obj.yaw));
      const sin = Math.abs(Math.sin(obj.yaw));
      const rx = rig.meta.halfW * cos + rig.meta.halfD * sin;
      const rz = rig.meta.halfW * sin + rig.meta.halfD * cos;
      const box: BoxCollider = {
        minX: obj.x - rx,
        maxX: obj.x + rx,
        minZ: obj.z - rz,
        maxZ: obj.z + rz,
        minY: obj.y - 0.5,
        maxY: obj.y + rig.meta.height,
        tag: `placed:${obj.id}`,
      };
      colliderIndex = collisions.boxes.length;
      collisions.boxes.push(box);
      navGrid.markBox(box, 1);
    }

    const runtime: PlacedObjectRuntime = { data: { ...obj }, rig, colliderIndex };
    this.placedObjects.push(runtime);
    return runtime;
  }

  public movePlacedObjectLocal(
    id: string,
    x: number,
    y: number,
    z: number,
    yaw: number,
    collisions: WorldCollisionData,
    navGrid: NavGrid
  ): void {
    const item = this.placedObjects.find((p) => p.data.id === id);
    if (!item) return;
    item.data.x = Number(x.toFixed(2));
    item.data.y = Number(y.toFixed(2));
    item.data.z = Number(z.toFixed(2));
    item.data.yaw = Number(yaw.toFixed(3));
    item.rig.root.position.set(item.data.x, item.data.y, item.data.z);
    item.rig.root.rotation.y = item.data.yaw;

    if (item.colliderIndex !== undefined && collisions.boxes[item.colliderIndex]) {
      const oldBox = collisions.boxes[item.colliderIndex];
      navGrid.markBox(oldBox, 0);
      const cos = Math.abs(Math.cos(yaw));
      const sin = Math.abs(Math.sin(yaw));
      const rx = item.rig.meta.halfW * cos + item.rig.meta.halfD * sin;
      const rz = item.rig.meta.halfW * sin + item.rig.meta.halfD * cos;
      oldBox.minX = x - rx;
      oldBox.maxX = x + rx;
      oldBox.minZ = z - rz;
      oldBox.maxZ = z + rz;
      oldBox.minY = y - 0.5;
      oldBox.maxY = y + item.rig.meta.height;
      navGrid.markBox(oldBox, 1);
    }
  }

  public removePlacedObjectLocal(
    id: string,
    collisions: WorldCollisionData,
    navGrid: NavGrid
  ): boolean {
    const idx = this.placedObjects.findIndex((p) => p.data.id === id);
    if (idx < 0) return false;
    const item = this.placedObjects[idx];
    if (item.colliderIndex !== undefined && collisions.boxes[item.colliderIndex]) {
      const box = collisions.boxes[item.colliderIndex];
      navGrid.markBox(box, 0);
      box.maxY = -100;
    }
    this.scene.remove(item.rig.root);
    disposeObject3D(item.rig.root);
    this.placedObjects.splice(idx, 1);
    if (this.carryingPlacedId === id) this.carryingPlacedId = null;
    return true;
  }

  public setPlacedObjectPowerLocal(id: string, poweredOn: boolean): void {
    const item = this.placedObjects.find((p) => p.data.id === id);
    if (!item) return;
    item.data.poweredOn = poweredOn;
    item.rig.bulbMeshes.forEach((m, i) => {
      const mat = m.material as THREE.MeshStandardMaterial;
      mat.emissive.setHex(poweredOn ? item.rig.emissiveColors[i] : 0x000000);
      mat.emissiveIntensity = poweredOn ? 2.4 : 0;
    });
    if (item.rig.haloSprite) {
      item.rig.haloSprite.visible = poweredOn;
      item.rig.haloSprite.material.opacity = poweredOn ? 0.65 : 0;
    }
    if (item.rig.flameGroup) {
      item.rig.flameGroup.visible = poweredOn;
    }
    if (item.rig.light && item.rig.meta.lightIntensity) {
      item.rig.light.intensity = poweredOn ? item.rig.meta.lightIntensity : 0;
      if (!poweredOn) item.rig.light.castShadow = false;
    }
  }

  public findNearestPlacedObject(
    pos: THREE.Vector3,
    maxDist = 3.6,
    powerOnly = false
  ): PlacedObjectRuntime | null {
    let best: PlacedObjectRuntime | null = null;
    let bestD = maxDist;
    for (const po of this.placedObjects) {
      if (po.data.id === this.carryingPlacedId) continue;
      if (powerOnly && !po.rig.meta.canTogglePower) continue;
      const d = Math.hypot(po.data.x - pos.x, po.data.z - pos.z);
      if (d < bestD) {
        bestD = d;
        best = po;
      }
    }
    return best;
  }

  public toggleNearestLightOrDevice(pos: THREE.Vector3): boolean {
    const target = this.findNearestPlacedObject(pos, 3.6, true);
    if (target) {
      const next = !target.data.poweredOn;
      this.setPlacedObjectPowerLocal(target.data.id, next);
      this.audio.playSwitchLight(next, target.rig.root.position);
      this.cb.onSyncTogglePower?.(target.data.id, next);
      this.persistLocalState();
      return true;
    }
    // Also allow toggling nearby lantern physics prop
    const nearProp = this.findNearestPhysicsProp(pos, 2.8);
    if (nearProp && nearProp.state.kind === 'lantern_prop') {
      const next = !nearProp.state.lit;
      nearProp.state.lit = next;
      if (nearProp.light) nearProp.light.intensity = next ? 9.5 : 0;
      nearProp.mesh.traverse((child) => {
        if (child instanceof THREE.Mesh && child.material instanceof THREE.MeshStandardMaterial) {
          if (child.material.color.getHex() === 0xfff0c2) {
            child.material.emissive.setHex(next ? 0xffbb55 : 0x000000);
            child.material.emissiveIntensity = next ? 2.2 : 0;
          }
        }
      });
      this.audio.playSwitchLight(next, nearProp.mesh.position);
      this.cb.onSyncPhysicsProp?.(nearProp.state);
      this.persistLocalState();
      return true;
    }
    return false;
  }

  public grabOrMoveNearestObject(
    playerPos: THREE.Vector3,
    collisions: WorldCollisionData,
    navGrid: NavGrid
  ): boolean {
    if (this.carryingPlacedId) {
      this.carryingPlacedId = null;
      return true;
    }
    if (this.carryingPhysicsPropId) {
      this.carryingPhysicsPropId = null;
      this.persistLocalState();
      return true;
    }

    // Prefer nearby physics prop first, else nearby placed object
    const prop = this.findNearestPhysicsProp(playerPos, 2.8);
    if (prop) {
      this.carryingPhysicsPropId = prop.state.id;
      this.audio.playPickup();
      return true;
    }

    const placed = this.findNearestPlacedObject(playerPos, 4.2, false);
    if (placed) {
      this.carryingPlacedId = placed.data.id;
      this.selectBuildItem(placed.data.type);
      this.buildRotation = placed.data.yaw;
      if (placed.colliderIndex !== undefined && collisions.boxes[placed.colliderIndex]) {
        navGrid.markBox(collisions.boxes[placed.colliderIndex], 0);
        collisions.boxes[placed.colliderIndex].maxY = -100;
      }
      this.audio.playPickup();
      return true;
    }
    return false;
  }

  public removeNearestPlacedObject(
    playerPos: THREE.Vector3,
    collisions: WorldCollisionData,
    navGrid: NavGrid
  ): boolean {
    const target = this.findNearestPlacedObject(playerPos, 4.5, false);
    if (!target) return false;
    const id = target.data.id;
    this.removePlacedObjectLocal(id, collisions, navGrid);
    this.audio.playWoodBreak(playerPos);
    this.cb.onSyncRemovedObject?.(id);
    this.persistLocalState();
    return true;
  }

  // ==================== PHYSICS PROPS ====================

  private spawnDefaultPhysicsProps(savedProps?: PhysicsPropState[]): void {
    const defaults: PhysicsPropState[] = [
      { id: 'pp-fuel-1', kind: 'fuel_can', x: -7, y: 0, z: -48, vx: 0, vy: 0, vz: 0, yaw: 0.4 },
      { id: 'pp-ammo-1', kind: 'ammo_case', x: -10, y: 0, z: -50, vx: 0, vy: 0, vz: 0, yaw: -0.3 },
      { id: 'pp-radio-1', kind: 'portable_radio', x: -5, y: 0, z: -51, vx: 0, vy: 0, vz: 0, yaw: 0.9 },
      { id: 'pp-tool-1', kind: 'tool_box', x: 6, y: 0, z: -42, vx: 0, vy: 0, vz: 0, yaw: 0.1 },
      { id: 'pp-lantern-1', kind: 'lantern_prop', x: -8, y: 0, z: -46, vx: 0, vy: 0, vz: 0, yaw: 0, lit: true },
      { id: 'pp-lantern-2', kind: 'lantern_prop', x: 10, y: 0, z: 14, vx: 0, vy: 0, vz: 0, yaw: 0.7, lit: true },
    ];
    const source = savedProps && savedProps.length > 0 ? savedProps : defaults;
    for (const s of source) {
      this.upsertPhysicsPropLocal(s);
    }
  }

  public upsertPhysicsPropLocal(state: PhysicsPropState): void {
    const existing = this.physicsProps.find((p) => p.state.id === state.id);
    if (existing) {
      existing.state = { ...state };
      existing.mesh.position.set(state.x, state.y, state.z);
      existing.mesh.rotation.y = state.yaw;
      if (existing.light && typeof state.lit === 'boolean') {
        existing.light.intensity = state.lit ? 9.5 : 0;
      }
      return;
    }
    const built = createPhysicsPropMesh(state.kind, this.textures, Boolean(state.lit));
    const gy = state.y > 0.01 ? state.y : groundHeightAt(state.x, state.z, this.mapId);
    built.root.position.set(state.x, gy, state.z);
    built.root.rotation.y = state.yaw;
    this.scene.add(built.root);
    this.physicsProps.push({
      state: { ...state, y: gy },
      mesh: built.root,
      radius: built.radius,
      isMetal: built.isMetal,
      label: built.label,
      light: built.light,
    });
  }

  public findNearestPhysicsProp(pos: THREE.Vector3, maxDist = 2.6): PhysicsPropRuntime | null {
    let best: PhysicsPropRuntime | null = null;
    let bestD = maxDist;
    for (const pp of this.physicsProps) {
      if (pp.state.id === this.carryingPhysicsPropId) continue;
      const d = Math.hypot(pp.state.x - pos.x, pp.state.z - pos.z);
      if (d < bestD) {
        bestD = d;
        best = pp;
      }
    }
    return best;
  }

  public tryBulletHitPhysicsProp(raycaster: THREE.Raycaster, impulseDir: THREE.Vector3): boolean {
    let best: PhysicsPropRuntime | null = null;
    let bestDist = Infinity;
    for (const pp of this.physicsProps) {
      const hits = raycaster.intersectObject(pp.mesh, true);
      if (hits.length > 0 && hits[0].distance < bestDist) {
        bestDist = hits[0].distance;
        best = pp;
      }
    }
    if (!best) return false;
    best.state.vx += impulseDir.x * 6.5;
    best.state.vy += 3.2;
    best.state.vz += impulseDir.z * 6.5;
    this.audio.playPropImpact(best.isMetal, best.mesh.position);
    this.cb.onSpawnSpark(best.mesh.position.clone().add(new THREE.Vector3(0, 0.2, 0)), 5);
    this.cb.onSyncPhysicsProp?.(best.state);
    this.persistLocalState();
    return true;
  }

  // ==================== INTERACTIVE FLYING OBJECTS (ARCADE UAVs) ====================

  private spawnInitialFlyingObjects(
    remoteStates?: {
      id: string;
      state: FlyingObjectStateCode;
      hp: number;
      x: number;
      y: number;
      z: number;
    }[]
  ): void {
    const specs: {
      id: string;
      callsign: string;
      kind: FlyingObjectKind;
      variant: FlyingObjectVariant;
      cx: number;
      cz: number;
      rad: number;
      alt: number;
      spd: number;
      hp: number;
    }[] = [
      {
        id: 'fly-geran-1',
        callsign: 'Герань-01',
        kind: 'geran',
        variant: 'night_slate',
        cx: -14,
        cz: -8,
        rad: 44,
        alt: 24,
        spd: 0.34,
        hp: 100,
      },
      {
        id: 'fly-geran-2',
        callsign: 'Герань-02',
        kind: 'geran',
        variant: 'desert_ochre',
        cx: 22,
        cz: 36,
        rad: 50,
        alt: 28,
        spd: -0.31,
        hp: 100,
      },
      {
        id: 'fly-recon-1',
        callsign: 'Стриж-Р4',
        kind: 'recon_wing',
        variant: 'olive_tactical',
        cx: 4,
        cz: 16,
        rad: 58,
        alt: 32,
        spd: 0.28,
        hp: 85,
      },
      {
        id: 'fly-cargo-1',
        callsign: 'Коршун-Г2',
        kind: 'cargo_glider',
        variant: 'olive_tactical',
        cx: -26,
        cz: 42,
        rad: 40,
        alt: 21,
        spd: 0.24,
        hp: 120,
      },
    ];

    for (let i = 0; i < specs.length; i++) {
      const sp = specs[i];
      const rig = createFlyingObjectModel(sp.kind, this.textures, sp.variant);
      const alreadyCollected = this.collectedWreckIds.has(sp.id);
      const remote = remoteStates?.find((r) => r.id === sp.id);

      const angle = i * 1.45;
      let x = sp.cx + Math.cos(angle) * sp.rad;
      let z = sp.cz + Math.sin(angle) * sp.rad;
      const gy = groundHeightAt(x, z, this.mapId);
      let y = alreadyCollected ? gy : gy + sp.alt;
      let initState: FlyingObjectStateCode = alreadyCollected ? 'collected' : 'patrol';
      let initHp = alreadyCollected ? 0 : sp.hp;

      if (remote && !alreadyCollected) {
        initHp = remote.hp;
        if (remote.state === 'falling' || remote.state === 'crashed') {
          initState = 'crashed';
          x = remote.x;
          z = remote.z;
          y = groundHeightAt(x, z, this.mapId) + 0.25;
        } else if (remote.state === 'damaged') {
          initState = 'damaged';
        } else if (remote.state === 'collected') {
          initState = 'collected';
          this.collectedWreckIds.add(sp.id);
        }
      }

      rig.damageOverlay.visible =
        initState === 'damaged' || initState === 'crashed';
      rig.root.position.set(x, y, z);
      rig.root.visible = initState !== 'collected';
      this.scene.add(rig.root);

      this.flyingObjects.push({
        id: sp.id,
        callsign: sp.callsign,
        kind: sp.kind,
        variant: sp.variant,
        state: initState,
        rig,
        pos: new THREE.Vector3(x, y, z),
        vel: new THREE.Vector3(),
        hp: initHp,
        maxHp: sp.hp,
        orbitCenter: new THREE.Vector2(sp.cx, sp.cz),
        orbitRadius: sp.rad,
        orbitAngle: angle,
        orbitSpeed: sp.spd,
        cruiseAlt: sp.alt,
        spinVel: new THREE.Vector3(),
        buzzCooldown: Math.random() * 0.4,
        smokeCooldown: 0,
        sparkCooldown: 0,
        collected: initState === 'collected',
      });
    }
  }

  public spawnOverflightEvent(playerPos?: THREE.Vector3): boolean {
    const active = this.flyingObjects.filter((f) => f.state === 'patrol' || f.state === 'damaged');
    if (active.length >= 6) return false;

    const seq = this.flyingObjects.length + 1;
    const variant: FlyingObjectVariant =
      seq % 3 === 0 ? 'desert_ochre' : seq % 2 === 0 ? 'olive_tactical' : 'night_slate';
    const cx = playerPos ? THREE.MathUtils.clamp(playerPos.x * 0.4, -45, 45) : 0;
    const cz = playerPos ? THREE.MathUtils.clamp(playerPos.z * 0.4, -45, 45) : 0;
    const rad = 46 + (seq % 3) * 10;
    const alt = 23 + (seq % 3) * 4;
    const angle = Math.random() * Math.PI * 2;
    const x = cx + Math.cos(angle) * rad;
    const z = cz + Math.sin(angle) * rad;
    const y = groundHeightAt(x, z, this.mapId) + alt;
    const callsign = `Герань-0${seq + 2}`;

    const rig = createFlyingObjectModel('geran', this.textures, variant);
    rig.root.position.set(x, y, z);
    this.scene.add(rig.root);

    this.flyingObjects.push({
      id: `fly-geran-dyn-${Date.now().toString(36)}-${seq}`,
      callsign,
      kind: 'geran',
      variant,
      state: 'patrol',
      rig,
      pos: new THREE.Vector3(x, y, z),
      vel: new THREE.Vector3(),
      hp: 100,
      maxHp: 100,
      orbitCenter: new THREE.Vector2(cx, cz),
      orbitRadius: rad,
      orbitAngle: angle,
      orbitSpeed: seq % 2 === 0 ? 0.35 : -0.35,
      cruiseAlt: alt,
      spinVel: new THREE.Vector3(),
      buzzCooldown: 0.2,
      smokeCooldown: 0,
      sparkCooldown: 0,
      collected: false,
    });

    this.cb.onPushRadio(
      'ПВО',
      'Наблюдение',
      `Замечен пролёт беспилотника «${callsign}» над сектором!`,
      'event'
    );
    return true;
  }

  public tryHitFlyingObject(
    raycaster: THREE.Raycaster,
    damage: number
  ): { hit: boolean; downed: boolean; actor?: FlyingObjectActor } {
    for (const fo of this.flyingObjects) {
      if (fo.state === 'crashed' || fo.state === 'collected') continue;
      const hits = raycaster.intersectObject(fo.rig.root, true);
      if (hits.length === 0) continue;

      this.applyFlyingDamageLocal(fo, damage, hits[0].point);
      this.cb.onSyncFlyingHit?.(fo.id, damage, hits[0].point);
      return { hit: true, downed: fo.state === 'falling', actor: fo };
    }
    return { hit: false, downed: false };
  }

  public applyFlyingDamageLocal(
    fo: FlyingObjectActor,
    damage: number,
    impactPos?: THREE.Vector3
  ): void {
    if (fo.state === 'crashed' || fo.state === 'collected') return;
    fo.hp = Math.max(0, fo.hp - damage);
    this.audio.playMetalHit(impactPos ?? fo.pos);
    this.cb.onSpawnSpark(impactPos ?? fo.pos, 9);

    if (fo.hp <= 0 && fo.state !== 'falling') {
      fo.state = 'falling';
      fo.rig.damageOverlay.visible = true;
      const tangentX = -Math.sin(fo.orbitAngle) * fo.orbitSpeed * fo.orbitRadius;
      const tangentZ = Math.cos(fo.orbitAngle) * fo.orbitSpeed * fo.orbitRadius;
      fo.vel.set(tangentX * 0.85, -3.5, tangentZ * 0.85);
      fo.spinVel.set(2.8, 1.9, 3.6);
      this.cb.onPushRadio(
        'Сокол',
        'ПВО',
        `Воздушный объект «${fo.callsign}» подбит и падает!`,
        'event'
      );
    } else if (fo.hp < fo.maxHp * 0.72 && fo.state === 'patrol') {
      fo.state = 'damaged';
      fo.rig.damageOverlay.visible = true;
    }
  }

  public syncRemoteFlyingState(
    flyingId: string,
    state: FlyingObjectStateCode,
    hp: number,
    x: number,
    y: number,
    z: number
  ): void {
    const fo = this.flyingObjects.find((f) => f.id === flyingId);
    if (!fo || fo.state === 'crashed' || fo.state === 'collected') return;
    fo.hp = hp;
    if (state === 'falling' && fo.state !== 'falling') {
      fo.state = 'falling';
      fo.rig.damageOverlay.visible = true;
      fo.pos.set(x, y, z);
      fo.vel.set((Math.random() - 0.5) * 8, -4, (Math.random() - 0.5) * 8);
      fo.spinVel.set(2.5, 2.0, 3.2);
    } else if (state === 'damaged' && fo.state === 'patrol') {
      fo.state = 'damaged';
      fo.rig.damageOverlay.visible = true;
    }
  }

  public findNearestCollectibleWreck(pos: THREE.Vector3, maxDist = 3.4): FlyingObjectActor | null {
    let best: FlyingObjectActor | null = null;
    let bestD = maxDist;
    for (const fo of this.flyingObjects) {
      if (fo.state !== 'crashed' || fo.collected) continue;
      const d = Math.hypot(fo.pos.x - pos.x, fo.pos.z - pos.z);
      if (d < bestD) {
        bestD = d;
        best = fo;
      }
    }
    return best;
  }

  public collectWreckage(fo: FlyingObjectActor, syncToNet = true): void {
    if (fo.collected) return;
    fo.collected = true;
    fo.state = 'collected';
    fo.rig.root.visible = false;
    this.collectedWreckIds.add(fo.id);
    this.audio.playPickup();
    this.cb.onGrantSalvageReward(fo.kind);
    if (syncToNet) this.cb.onSyncFlyingCollect?.(fo.id);
    this.persistLocalState();
  }

  public collectWreckageById(id: string): void {
    this.collectedWreckIds.add(id);
    const fo = this.flyingObjects.find((f) => f.id === id);
    if (fo) {
      fo.collected = true;
      fo.state = 'collected';
      fo.rig.root.visible = false;
    }
  }

  public getFlyingObjectStatuses(playerPos: THREE.Vector3): FlyingObjectStatus[] {
    return this.flyingObjects
      .filter((fo) => fo.state !== 'collected')
      .map((fo) => {
        const gy = groundHeightAt(fo.pos.x, fo.pos.z, this.mapId);
        const dx = fo.pos.x - playerPos.x;
        const dz = fo.pos.z - playerPos.z;
        const deg = ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
        const spd =
          fo.state === 'crashed'
            ? 0
            : fo.state === 'falling'
            ? Math.round(fo.vel.length() * 3.6)
            : Math.round(Math.abs(fo.orbitSpeed * fo.orbitRadius) * 3.6);
        return {
          id: fo.id,
          callsign: fo.callsign,
          kind: fo.kind,
          variant: fo.variant,
          state: fo.state,
          hp: Math.round(fo.hp),
          maxHp: fo.maxHp,
          altitude: Math.max(0, Math.round(fo.pos.y - gy)),
          speedKmh: spd,
          distance: Math.round(Math.hypot(dx, dz)),
          bearingDeg: Math.round(deg),
          x: fo.pos.x,
          z: fo.pos.z,
        };
      });
  }

  // ==================== PER-FRAME UPDATE ====================

  public update(
    dt: number,
    elapsed: number,
    camera: THREE.Camera,
    playerPos: THREE.Vector3,
    collisions: WorldCollisionData,
    terrainMesh: THREE.Mesh | null
  ): void {
    this.currentElapsed = elapsed;
    this.latestCollisions = collisions;
    this.blastDecalMat.uTime.value = elapsed;
    this.explosionVfx.update(
      elapsed,
      typeof window !== 'undefined' ? window.innerHeight : 900
    );

    // 1. Update carried physics prop position in front of camera
    if (this.carryingPhysicsPropId) {
      const pp = this.physicsProps.find((p) => p.state.id === this.carryingPhysicsPropId);
      if (pp) {
        _vA.set(0, 0, -1).applyQuaternion(camera.quaternion);
        const targetPos = camera.position.clone().addScaledVector(_vA, 1.35);
        targetPos.y -= 0.22;
        const gy = groundHeightAt(targetPos.x, targetPos.z, this.mapId) + 0.1;
        if (targetPos.y < gy) targetPos.y = gy;
        pp.state.x = Number(targetPos.x.toFixed(2));
        pp.state.y = Number(targetPos.y.toFixed(2));
        pp.state.z = Number(targetPos.z.toFixed(2));
        pp.state.vx = 0;
        pp.state.vy = 0;
        pp.state.vz = 0;
        pp.mesh.position.copy(targetPos);
        pp.mesh.rotation.y = camera.rotation.y;
      } else {
        this.carryingPhysicsPropId = null;
      }
    }

    // 2. Step physics props gravity, bounce & player bump
    for (const pp of this.physicsProps) {
      if (pp.state.id === this.carryingPhysicsPropId) continue;

      // Player gentle kick/nudge collision
      const pdx = pp.state.x - playerPos.x;
      const pdz = pp.state.z - playerPos.z;
      const pDist = Math.hypot(pdx, pdz);
      if (pDist < pp.radius + 0.56 && pDist > 0.01 && Math.abs(pp.state.y - playerPos.y) < 1.2) {
        pp.state.vx += (pdx / pDist) * 2.8 * dt * 12;
        pp.state.vz += (pdz / pDist) * 2.8 * dt * 12;
      }

      const gy = walkableHeightAt(pp.state.x, pp.state.z, pp.state.y + 0.5, collisions, this.mapId).y;
      const airborne = pp.state.y > gy + 0.03 || pp.state.vy > 0.05;
      const moving = airborne || Math.abs(pp.state.vx) > 0.03 || Math.abs(pp.state.vz) > 0.03;

      if (moving) {
        pp.state.vy -= 16.5 * dt;
        _vA.set(
          pp.state.x + pp.state.vx * dt,
          pp.state.y + pp.state.vy * dt,
          pp.state.z + pp.state.vz * dt
        );
        _vB.set(pp.state.vx, pp.state.vy, pp.state.vz);
        const bounced = resolveSphereWorld(_vA, _vB, pp.radius * 0.8, 0.36, collisions);
        pp.state.x = THREE.MathUtils.clamp(_vA.x, PLAYABLE_BOUNDS.minX + 2, PLAYABLE_BOUNDS.maxX - 2);
        pp.state.y = _vA.y;
        pp.state.z = THREE.MathUtils.clamp(_vA.z, PLAYABLE_BOUNDS.minZ + 2, PLAYABLE_BOUNDS.maxZ - 2);
        pp.state.vx = _vB.x * 0.92;
        pp.state.vy = _vB.y;
        pp.state.vz = _vB.z * 0.92;
        if (bounced && _vB.length() > 2.2) {
          this.audio.playPropImpact(pp.isMetal, pp.mesh.position);
        }
        if (pp.state.y <= gy + 0.02) {
          pp.state.y = gy;
          if (Math.abs(pp.state.vy) < 1.1) {
            pp.state.vy = 0;
            pp.state.vx *= 0.8;
            pp.state.vz *= 0.8;
          }
        }
        pp.mesh.position.set(pp.state.x, pp.state.y, pp.state.z);
      }
    }

    // 3. Animate placed campfires & budget dynamic shadow casting to nearest 2 active powered lights
    const shadowCandidates: { distSq: number; light: THREE.PointLight }[] = [];
    for (const po of this.placedObjects) {
      if (po.rig.flameGroup && po.data.poweredOn) {
        po.rig.flameGroup.scale.y = 0.85 + Math.sin(elapsed * 11 + po.data.x) * 0.22;
        po.rig.flameGroup.rotation.y += dt * 1.4;
        if (po.rig.light && po.rig.meta.lightIntensity) {
          po.rig.light.intensity =
            po.rig.meta.lightIntensity * (0.88 + Math.sin(elapsed * 13 + po.data.z) * 0.14);
        }
      }
      if (po.rig.light) {
        po.rig.light.castShadow = false;
        if (po.data.poweredOn && this.activeShadowCastEnabled) {
          const dx = po.data.x - camera.position.x;
          const dz = po.data.z - camera.position.z;
          const dSq = dx * dx + dz * dz;
          if (dSq < 45 * 45) {
            shadowCandidates.push({ distSq: dSq, light: po.rig.light });
          }
        }
      }
    }
    if (shadowCandidates.length > 0) {
      shadowCandidates.sort((a, b) => a.distSq - b.distSq);
      for (let i = 0; i < Math.min(2, shadowCandidates.length); i++) {
        shadowCandidates[i].light.castShadow = true;
      }
    }

    // 4. Update interactive flying objects (patrol, damaged smoke, physical crash fall, wreckage beacon)
    for (const fo of this.flyingObjects) {
      if (fo.state === 'collected') continue;

      const strobePulse =
        fo.state === 'damaged'
          ? Math.sin(elapsed * 22 + fo.orbitAngle) > 0.2
          : Math.sin(elapsed * 4.5 + fo.orbitAngle) > 0.55;
      fo.rig.tailStrobe.visible = fo.state !== 'crashed' && strobePulse;
      fo.rig.damageOverlay.visible =
        fo.state === 'damaged' || fo.state === 'falling' || fo.state === 'crashed';
      fo.rig.exhaustGlow.visible = fo.state === 'patrol' || fo.state === 'damaged';

      if (fo.state === 'patrol' || fo.state === 'damaged') {
        fo.orbitAngle += dt * fo.orbitSpeed * (fo.state === 'damaged' ? 0.82 : 1.0);
        const nx = fo.orbitCenter.x + Math.cos(fo.orbitAngle) * fo.orbitRadius;
        const nz = fo.orbitCenter.y + Math.sin(fo.orbitAngle) * fo.orbitRadius;
        const ny =
          groundHeightAt(nx, nz, this.mapId) +
          fo.cruiseAlt +
          Math.sin(elapsed * 1.3 + fo.orbitAngle) * 1.1;

        const lookX = fo.orbitCenter.x + Math.cos(fo.orbitAngle + (fo.orbitSpeed > 0 ? 0.08 : -0.08)) * fo.orbitRadius;
        const lookZ = fo.orbitCenter.y + Math.sin(fo.orbitAngle + (fo.orbitSpeed > 0 ? 0.08 : -0.08)) * fo.orbitRadius;

        fo.pos.set(nx, ny, nz);
        fo.rig.root.position.copy(fo.pos);
        fo.rig.root.lookAt(lookX, ny, lookZ);
        const bank = fo.orbitSpeed > 0 ? -0.26 : 0.26;
        fo.rig.root.rotateZ(bank);
        fo.rig.elevonL.rotation.x = bank * 0.45 + Math.sin(elapsed * 2.4) * 0.08;
        fo.rig.elevonR.rotation.x = -bank * 0.45 - Math.sin(elapsed * 2.4) * 0.08;

        const emberScale =
          fo.state === 'damaged'
            ? 0.65 + Math.random() * 0.75
            : 0.9 + Math.sin(elapsed * 28 + fo.orbitAngle) * 0.2;
        fo.rig.exhaustGlow.scale.setScalar(emberScale);

        if (fo.state === 'damaged') {
          fo.rig.root.rotateZ(Math.sin(elapsed * 9) * 0.16);
          fo.rig.root.rotateX(Math.cos(elapsed * 7) * 0.06);
        }
        fo.rig.propeller.rotation.z += dt * (fo.state === 'damaged' ? 32 : 56);

        fo.buzzCooldown -= dt;
        const pDist = fo.pos.distanceTo(playerPos);
        if (fo.buzzCooldown <= 0 && pDist < 95) {
          fo.buzzCooldown = 0.27;
          this.audio.playFlyingBuzzPulse(fo.pos, fo.state, fo.kind);
        }

        if (fo.state === 'damaged') {
          fo.smokeCooldown -= dt;
          if (fo.smokeCooldown <= 0) {
            fo.smokeCooldown = 0.085;
            fo.rig.smokeAnchor.getWorldPosition(_vA);
            this.cb.onSpawnSmoke(_vA, 0x3b3b38, 1.5, 1.45);
          }
          fo.sparkCooldown -= dt;
          if (fo.sparkCooldown <= 0 && pDist < 120) {
            fo.sparkCooldown = 0.36 + Math.random() * 0.32;
            fo.rig.smokeAnchor.getWorldPosition(_vA);
            this.cb.onSpawnSpark(_vA, 3);
          }
        }
      } else if (fo.state === 'falling') {
        fo.vel.y -= 11.5 * dt;
        fo.pos.addScaledVector(fo.vel, dt);
        fo.rig.root.position.copy(fo.pos);
        fo.rig.root.rotation.x += fo.spinVel.x * dt;
        fo.rig.root.rotation.y += fo.spinVel.y * dt;
        fo.rig.root.rotation.z += fo.spinVel.z * dt;
        fo.rig.propeller.rotation.z += dt * 16;

        fo.buzzCooldown -= dt;
        if (fo.buzzCooldown <= 0) {
          fo.buzzCooldown = 0.28;
          this.audio.playFlyingBuzzPulse(fo.pos, 'falling', fo.kind);
        }

        fo.smokeCooldown -= dt;
        if (fo.smokeCooldown <= 0) {
          fo.smokeCooldown = 0.05;
          this.cb.onSpawnSmoke(fo.pos, 0x2a2623, 1.95, 1.7);
        }
        fo.sparkCooldown -= dt;
        if (fo.sparkCooldown <= 0) {
          fo.sparkCooldown = 0.14;
          this.cb.onSpawnSpark(fo.pos, 4);
        }

        const gy = walkableHeightAt(fo.pos.x, fo.pos.z, fo.pos.y + 1, collisions, this.mapId).y;
        if (fo.pos.y <= gy + 0.35) {
          fo.pos.y = gy + 0.25;
          fo.state = 'crashed';
          fo.rig.root.position.copy(fo.pos);
          fo.rig.root.rotation.set(0.18, fo.rig.root.rotation.y, -0.24);
          this.cb.onExplosion(fo.pos.clone(), 9.5, 110);
          this.cb.onPushRadio(
            'Ворон',
            'Командир',
            `«${fo.callsign}» упал на грунт! Можно осмотреть и забрать блок телеметрии [E].`,
            'command'
          );
        }
      } else if (fo.state === 'crashed') {
        fo.smokeCooldown -= dt;
        if (fo.smokeCooldown <= 0 && fo.pos.distanceTo(playerPos) < 95) {
          fo.smokeCooldown = 0.48;
          this.cb.onSpawnSmoke(fo.pos.clone().add(new THREE.Vector3(0, 0.35, 0)), 0x353432, 1.35, 1.8);
        }
      }
    }
  }

  public getSoilLabel(): string {
    return SOIL_LABELS[this.shovelSoil];
  }
}

export { _up };
