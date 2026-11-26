import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SpatialAudioEngine } from './audio';
import { applySoldierRigLOD } from './characterBuilder';
import { detectMobileDevice, RenderProfile, resolveRenderProfile } from './graphicsProfile';
import type {
  CapturePointNetState,
  ChatMessagePayload,
  KillFeedEntry,
  RemoteAnimMode,
  RemotePlayerTransform,
  RoomSnapshot,
  TeamId,
} from '../shared/multiplayer';
import { MultiplayerClient } from './multiplayer';
import {
  BACKPACKS,
  DEFAULT_LOADOUT,
  GADGETS,
  HELMETS,
  MAPS_CATALOG,
  OPTICS,
  PRIMARY_WEAPONS,
  SECONDARY_WEAPONS,
  SQUAD_TEMPLATES,
  UNIFORMS,
  VEHICLES_CATALOG,
  VehicleSpec,
  VESTS,
} from './catalog';
import { buildDynamicOpMission, MISSIONS } from './missions';
import {
  animateSoldierRig,
  buildMapEnvironment,
  createDroneModel,
  createFirstPersonRig,
  createHelicopterModel,
  createSkyDome,
  createSoldierRig,
  createSteelTargetMesh,
  createVehicleModel,
  CullableWorldChunk,
  disposeObject3D,
  DroneModel,
  FirstPersonRig,
  HelicopterModel,
  SoldierGearVisuals,
  SoldierRig,
  SoldierRoleId,
  VehicleModel,
} from './models';
import { characterFingerprint, computeCharacterStats } from '../shared/character';
import { findTacticalCoverPoint, NavGrid, NavPoint } from './pathfinding';
import {
  createSoldierRagdoll,
  DynamicDebris,
  resolveSphereWorld,
  SoldierRagdoll,
  stepSoldierRagdoll,
  syncRagdollToRig,
} from './physics';
import { InteractiveWorldManager } from './interactiveWorld';
import { ExplosionVfxObjectPool } from './particlePool';
import { getPlaceableMeta, SOIL_LABELS } from './interactiveModels';
import {
  createTerrainMesh,
  distanceToRiver,
  getTerrainModifications,
  getZoneNameAt,
  groundHeightAt,
  hasHarborWater,
  hasRiverOnMap,
  isForestBeltAt,
  PLAYABLE_BOUNDS,
  resolveCharacterCollisions,
  roadCenterX,
  setActiveMapId,
  surfaceTypeAt,
  walkableHeightAt,
  WorldCollisionData,
} from './terrain';
import { createGameTextures, GameTextureSet } from './textures';
import {
  ActiveChoicePrompt,
  CameraMode,
  DroneTargetBox,
  FireMode,
  GameModeId,
  GameSettings,
  HudSnapshot,
  LaunchRequest,
  MapBiomeId,
  MapMarker,
  MissionDefinition,
  ObjectiveState,
  PlaceableObjectType,
  PlayerLoadout,
  PlayerStance,
  RadioMessage,
  SaveProgress,
  SoilType,
  SquadBehaviorType,
  SquadClassId,
  SquadCommandType,
  SquadMemberProfile,
  SquadMemberState,
  TimeOfDayMode,
  VehicleKind,
  WeaponSlot,
  WeatherMode,
} from './types';

interface BulletTracer {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  fromAlly: boolean;
  damage: number;
}

interface ShellCasing {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
}

interface ThrownGrenade {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  fuse: number;
}

interface SquadActor {
  id: string;
  roleId: SoldierRoleId;
  classId: SquadClassId;
  behavior: SquadBehaviorType;
  level: number;
  accuracyBonus: number;
  speedBonus: number;
  callsign: string;
  role: string;
  rig: SoldierRig;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  yaw: number;
  hp: number;
  maxHp: number;
  state: SquadMemberState;
  downedTimer: number;
  fireCooldown: number;
  muzzleTimer: number;
  phase: number;
  formationOffset: THREE.Vector2;
  targetCover: { x: number; z: number } | null;
  path: NavPoint[];
  pathIndex: number;
  repathTimer: number;
  lastGoalX: number;
  lastGoalZ: number;
  scanYaw: number;
  reloadTimer: number;
  shotsFired: number;
}

interface EnemyActor {
  id: string;
  archetype: 'patrol' | 'assault' | 'marksman';
  rig: SoldierRig;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  yaw: number;
  hp: number;
  maxHp: number;
  alerted: boolean;
  alertTimer: number;
  spottedTimer: number;
  fireCooldown: number;
  burstLeft: number;
  burstsFired: number;
  reloadTimer: number;
  muzzleTimer: number;
  flinchTimer: number;
  coverTimer: number;
  coverSpot: { x: number; z: number } | null;
  flankSide: number;
  phase: number;
  patrolAnchor: THREE.Vector3;
  patrolTarget: THREE.Vector3;
  path: NavPoint[];
  pathIndex: number;
  repathTimer: number;
  scanYaw: number;
  dead: boolean;
  deathTimer: number;
  ragdoll: SoldierRagdoll | null;
}

interface AllyPatrolActor {
  id: string;
  callsign: string;
  rig: SoldierRig;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  yaw: number;
  hp: number;
  maxHp: number;
  phase: number;
  fireCooldown: number;
  muzzleTimer: number;
  targetX: number;
  targetZ: number;
  path: NavPoint[];
  pathIndex: number;
  repathTimer: number;
  dead: boolean;
  deathTimer: number;
  ragdoll: SoldierRagdoll | null;
}

interface VehicleActor {
  id: string;
  kind: VehicleKind;
  spec: VehicleSpec;
  model: VehicleModel;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  yaw: number;
  pitch: number;
  roll: number;
  speed: number;
  steerAngle: number;
  hp: number;
  maxHp: number;
  turretYaw: number;
  fireCooldown: number;
  isConvoy?: boolean;
}

interface RescueSurvivorActor {
  id: string;
  name: string;
  rig: SoldierRig;
  pos: THREE.Vector3;
  rescued: boolean;
}

interface SteelTargetActor {
  id: string;
  root: THREE.Group;
  plate: THREE.Mesh;
  pos: THREE.Vector3;
  downTimer: number;
}

interface CapturePointActor {
  id: string;
  label: string;
  x: number;
  z: number;
  radius: number;
  progress: number;
  captured: boolean;
}

interface EnemyDroneActor {
  id: string;
  isFpv: boolean;
  model: DroneModel;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  hp: number;
  orbitAngle: number;
  orbitCenter: THREE.Vector3;
  spottedTimer: number;
  dead: boolean;
}

interface PickupItem {
  id: string;
  type: 'ammo' | 'medkit' | 'intel' | 'side_intel';
  mesh: THREE.Group;
  pos: THREE.Vector3;
  collected: boolean;
}

interface EwZoneRuntime {
  id: string;
  x: number;
  z: number;
  radius: number;
  label: string;
  disabled: boolean;
}

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _v4 = new THREE.Vector3();
const _proj = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _warmTint = new THREE.Color(0xffb56b);
const _raycaster = new THREE.Raycaster();
const _aiPositionsPool: THREE.Vector3[] = [];
const _motionScratch = { turnRate: 0, strafeRatio: 0, hitFlinch: 0, recoil: 0 };

function lerpAngle(current: number, target: number, lambda: number, dt: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * (1 - Math.exp(-lambda * dt));
}

function lerpAngleLinear(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function fillActorMotion(
  prevYaw: number,
  nextYaw: number,
  vx: number,
  vz: number,
  dt: number,
  hitFlinch: number,
  recoil: number
) {
  let dYaw = nextYaw - prevYaw;
  while (dYaw > Math.PI) dYaw -= Math.PI * 2;
  while (dYaw < -Math.PI) dYaw += Math.PI * 2;
  _motionScratch.turnRate = dYaw / Math.max(0.008, dt);
  const spd = Math.hypot(vx, vz);
  if (spd > 0.35) {
    const rightX = Math.cos(nextYaw);
    const rightZ = -Math.sin(nextYaw);
    _motionScratch.strafeRatio = THREE.MathUtils.clamp((vx * rightX + vz * rightZ) / spd, -1, 1);
  } else {
    _motionScratch.strafeRatio = 0;
  }
  _motionScratch.hitFlinch = hitFlinch;
  _motionScratch.recoil = recoil;
  return _motionScratch;
}

export interface OperationCompletionStats {
  mode: GameModeId;
  mapId: MapBiomeId;
  missionIndex: number;
  title: string;
  time: number;
  kills: number;
  headshots: number;
  dronesDestroyed: number;
  jammersDisabled: number;
  vehiclesDrivenMeters: number;
  survivorsRescued: number;
  xpBonus: number;
  sideObjectiveDone: boolean;
  choiceMade: { choiceId: string; optionId: string; label: string } | null;
}

interface RemoteSnapshotSample {
  t: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  stance: PlayerStance;
  animMode: RemoteAnimMode;
}

interface RemotePlayerActor {
  id: string;
  callsign: string;
  team: TeamId;
  isBot: boolean;
  variantSeed: number;
  rig: SoldierRig;
  nameSprite: THREE.Sprite;
  pos: THREE.Vector3;
  targetPos: THREE.Vector3;
  yaw: number;
  targetYaw: number;
  pitch: number;
  targetPitch: number;
  stance: PlayerStance;
  animMode: RemoteAnimMode;
  weaponSlot: WeaponSlot;
  alive: boolean;
  hp: number;
  maxHp: number;
  phase: number;
  muzzleTimer: number;
  hitFlinchTimer: number;
  loadoutKey: string;
  snapshots: RemoteSnapshotSample[];
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onMissionComplete: (stats: OperationCompletionStats) => void;
  onMissionFailed: (reason: string, partialStats?: OperationCompletionStats) => void;
  onToggleCommandMenu: () => void;
  onToggleMapMenu: () => void;
  onTogglePauseMenu: () => void;
  onToggleChat?: () => void;
  onToggleVoiceMute?: () => void;
}

export class FrontlineEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private settings: GameSettings;
  private audio: SpatialAudioEngine;

  private isSoftwareGl: boolean;
  private isMobile: boolean;
  private renderProfile: RenderProfile;
  private renderer!: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private textures!: GameTextureSet;
  private terrainMesh: THREE.Mesh | null = null;
  private worldGroup: THREE.Group | null = null;
  private currentMapId: MapBiomeId = 'forest_frontier';
  private loadedEwKey = '';
  private collisions!: WorldCollisionData;
  private occTargets: THREE.Object3D[] = [];
  private occTargetOccluderLen = -1;
  private initialBoxMaxY: number[] = [];
  private initialCylinderRad: number[] = [];
  private navGrid!: NavGrid;
  private jammerNodes!: Map<string, THREE.Group>;
  private windUniforms!: {
    uTime: { value: number };
    uWind: { value: number };
    uInteractors: { value: THREE.Vector4[] };
  };
  private foliageRustleCooldown = 0;
  private evacFlarePos!: THREE.Vector3;
  private lodObjects: THREE.LOD[] = [];
  private cullableChunks: CullableWorldChunk[] = [];
  private readonly dustMaxCount = 320;
  private readonly rainMaxCount = 1800;
  private readonly snowMaxCount = 1600;
  private touchMoveX = 0;
  private touchMoveY = 0;
  private touchSprint = false;

  private skyDome!: {
    mesh: THREE.Mesh;
    uniforms: {
      uTopColor: { value: THREE.Color };
      uHorizonColor: { value: THREE.Color };
      uSunColor: { value: THREE.Color };
      uSunDir: { value: THREE.Vector3 };
      uTime: { value: number };
      uCloudCover: { value: number };
    };
  };
  private keyLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private flashlight!: THREE.SpotLight;
  private flashlightOn = false;
  private nvgActive = false;
  private baseHemiIntensity = 0.78;
  private rainPoints!: THREE.Points;
  private snowPoints!: THREE.Points;
  private dustPoints!: THREE.Points;
  private wreckPositions: THREE.Vector3[] = [];
  private baseKeyLightIntensity = 1.9;
  private baseTopColor = new THREE.Color(0x3a4d57);
  private baseHorizonColor = new THREE.Color(0x6d7c7e);
  private baseSunColor = new THREE.Color(0xffe1b8);
  private baseFogColor = new THREE.Color(0x6d7c7e);

  private fpRig!: FirstPersonRig;
  private reconDroneModel!: DroneModel;
  private fpvDroneModel!: DroneModel;
  private heliModel!: HelicopterModel;
  private rescueSurvivors: RescueSurvivorActor[] = [];
  private vehicles: VehicleActor[] = [];
  private activeVehicle: VehicleActor | null = null;
  private allyPatrols: AllyPatrolActor[] = [];
  private steelTargets: SteelTargetActor[] = [];
  private capturePoints: CapturePointActor[] = [];

  private squad: SquadActor[] = [];
  private enemies: EnemyActor[] = [];
  private enemyDrones: EnemyDroneActor[] = [];
  private pickups: PickupItem[] = [];
  private ewZones: EwZoneRuntime[] = [];
  private tracers: BulletTracer[] = [];
  private casings: ShellCasing[] = [];
  private grenades: ThrownGrenade[] = [];
  private debris: DynamicDebris[] = [];
  private vfxPools!: ExplosionVfxObjectPool;
  private scorches: THREE.Mesh[] = [];
  private footprints: THREE.Mesh[] = [];
  private lastFootprintPos = new THREE.Vector3(999, 999, 999);
  private footprintStepRight = false;

  private tracerGeo = new THREE.BoxGeometry(0.05, 0.05, 0.95);
  private allyTracerMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.4, 1.9, 0.85),
    toneMapped: false,
  });
  private enemyTracerMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.5, 0.65, 0.35),
    toneMapped: false,
  });
  private casingGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.032, 6);
  private casingMat = new THREE.MeshStandardMaterial({
    color: 0xd4af37,
    roughness: 0.3,
    metalness: 0.9,
  });
  private grenadeGeo = new THREE.SphereGeometry(0.065, 8, 8);
  private grenadeMat = new THREE.MeshStandardMaterial({ color: 0x3b4931, roughness: 0.6 });
  private woodShardGeo = new THREE.BoxGeometry(0.32, 0.06, 0.14);
  private woodShardMat = new THREE.MeshStandardMaterial({ color: 0x6b4e31, roughness: 0.85 });
  private metalShardGeo = new THREE.BoxGeometry(0.24, 0.05, 0.18);
  private metalShardMat = new THREE.MeshStandardMaterial({
    color: 0x383c40,
    roughness: 0.48,
    metalness: 0.72,
  });
  private glassShardGeo = new THREE.BoxGeometry(0.18, 0.18, 0.025);
  private glassShardMat = new THREE.MeshStandardMaterial({
    color: 0xaad8ea,
    roughness: 0.1,
    metalness: 0.3,
    transparent: true,
    opacity: 0.7,
  });
  private footprintGeo = new THREE.PlaneGeometry(0.24, 0.42);
  private footprintMat!: THREE.MeshBasicMaterial;

  private mission: MissionDefinition = MISSIONS[0];
  private gameMode: GameModeId = 'campaign';
  private activeWeather: WeatherMode = 'mist';
  private activeTimeOfDay: TimeOfDayMode = 'dawn';
  private activeLoadout: PlayerLoadout = { ...DEFAULT_LOADOUT };
  private squadRoster: SquadMemberProfile[] = SQUAD_TEMPLATES.map((m) => ({ ...m }));
  private activeSquadIds: string[] = ['voron', 'sokol', 'molot', 'iskra', 'dok'];
  private stageIndex = 0;
  private stageHoldTimer = 0;
  private missionTimer = 0;
  private missionEnded = false;
  private paused = false;
  private inputBlocked = false;

  private playerPos = new THREE.Vector3(-12, 2, -158);
  private playerVel = new THREE.Vector3();
  private playerYaw = 0;
  private playerPitch = 0;
  private onGround = true;
  private stance: PlayerStance = 'stand';
  private eyeHeight = 1.68;
  private hp = 100;
  private maxHp = 100;
  private armor = 47;
  private maxArmor = 47;
  private stamina = 100;

  private weaponSlot: WeaponSlot = 'rifle';
  private fireMode: FireMode = 'auto';
  private rifleMag = 30;
  private rifleReserve = 180;
  private pistolMag = 18;
  private pistolReserve = 72;
  private grenadeCount = 2;
  private medkitCount = 2;
  private grenadeThrowTimer = 0;
  private medkitAnimTimer = 0;
  private inspectTimer = 0;
  private readonly inspectDuration = 1.45;
  private isReloading = false;
  private reloadTimer = 0;
  private reloadTotalTime = 1.45;
  private reloadBoltDone = false;
  private isSprinting = false;
  private fireCooldown = 0;
  private boltKick = 0;
  private isAiming = false;
  private mouseDownLeft = false;
  private singleShotLocked = false;
  private recoilPitch = 0;
  private recoilYaw = 0;
  private swayX = 0;
  private swayY = 0;
  private stridePhase = 0;
  private lastStepPhase = 0;
  private muzzleFlashTimer = 0;
  private hitMarkerTimer = 0;
  private headshotMarker = false;
  private damageFlashTimer = 0;
  private damageDirectionAngle: number | null = null;
  private shakeIntensity = 0;
  private cameraRoll = 0;

  private cameraMode: CameraMode = 'fps';
  private droneBattery = 100;
  private reconDronePos = new THREE.Vector3();
  private reconDroneVel = new THREE.Vector3();
  private reconDroneYaw = 0;
  private reconDronePitch = -0.35;
  private reconDroneZoom = 1;
  private droneCriticalLossTimer = 0;

  private fpvDronePos = new THREE.Vector3();
  private fpvDroneYaw = 0;
  private fpvDronePitch = -0.15;
  private fpvCooldown = 0;
  private readonly fpvMaxCooldown = 20;

  private squadCommand: SquadCommandType = 'follow';
  private squadWaypoint: { x: number; z: number } | null = null;

  private radioLog: RadioMessage[] = [];
  private kills = 0;
  private headshots = 0;
  private dronesDestroyed = 0;
  private jammersDisabled = 0;
  private vehiclesDrivenMeters = 0;
  private survivorsRescued = 0;
  private xpEarnedSession = 0;
  private sideObjectiveDone = false;
  private choiceMade: { choiceId: string; optionId: string; label: string } | null = null;
  private activeChoice: ActiveChoicePrompt | null = null;
  private choiceTriggered = false;
  private activeEventBanner: string | null = null;
  private eventBannerTimer = 0;
  private randomEventTimer = 28;
  private survivalWave = 0;
  private modeScore = 0;
  private convoyHp: number | null = null;
  private convoyProgress: number | null = null;
  private convoyVehicle: VehicleActor | null = null;
  private convoyAmbushStage = 0;
  private baseHp: number | null = null;
  private defenseWave = 0;
  private defenseWaveDelay = 0;
  private freeroamSpawnTimer = 14;
  private trainingTargetsHit = 0;

  private interactProgress = 0;
  private interactTargetLabel: string | null = null;
  private ewSignalDisconnectedCooldown = 0;
  private artilleryTimer = 11;
  private evacSmokeTimer = 0;
  private wreckSmokeTimer = 0;
  private lightningTimer = 8;
  private lightningFlash = 0;
  private squadCalloutCooldown = 0;
  private dokHealCooldown = 0;
  private heliApproachProgress = 0;
  private lastZoneReported = '';

  private keys = new Set<string>();
  private pointerLocked = false;
  private draggingLook = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  private frameId = 0;
  private lastTime = performance.now();
  private elapsed = 0;
  private hudEmitAccum = 0;
  private disposed = false;

  // Online Multiplayer State
  private isMultiplayer = false;
  private mpClient: MultiplayerClient | null = null;
  private mpUnsub: (() => void) | null = null;
  private mpRoom: RoomSnapshot | null = null;
  private mpPlayerId: string | null = null;
  private mpTeam: TeamId = 'alpha';
  private mpAlive = true;
  private mpRespawnTimer = 0;
  private mpTeamScores = { alpha: 0, bravo: 0 };
  private mpTimeRemaining = 600;
  private mpCapturePoints: CapturePointNetState[] = [];
  private mpKillfeed: KillFeedEntry[] = [];
  private mpChatMessages: ChatMessagePayload[] = [];
  private mpSyncAccum = 0;
  private mpServerClockOffsetMs: number | null = null;
  private remotePlayers = new Map<string, RemotePlayerActor>();
  private interactiveWorld!: InteractiveWorldManager;

  constructor(
    container: HTMLElement,
    settings: GameSettings,
    callbacks: EngineCallbacks
  ) {
    this.container = container;
    this.settings = { ...settings };
    this.callbacks = callbacks;
    this.audio = new SpatialAudioEngine(this.settings);
    this.isSoftwareGl = this.detectSoftwareWebGL();
    this.isMobile = detectMobileDevice();
    this.renderProfile = resolveRenderProfile(
      this.settings.graphicsQuality,
      this.isSoftwareGl,
      this.isMobile
    );

    this.initThreeScene();
    this.bindInput();
  }

  private detectSoftwareWebGL(): boolean {
    try {
      const probeCanvas = document.createElement('canvas');
      const gl = probeCanvas.getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      return true;
    }
  }

  private initThreeScene(): void {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    const profile = this.renderProfile;

    this.renderer = new THREE.WebGLRenderer({
      antialias: profile.antialias,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, profile.dprCap)
    );
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = profile.shadowsEnabled;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
    this.container.appendChild(canvas);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x526166);
    this.scene.fog = new THREE.FogExp2(0x526166, 0.0085);

    this.camera = new THREE.PerspectiveCamera(this.settings.fov, width / height, 0.06, 540);
    this.scene.add(this.camera);

    this.skyDome = createSkyDome();
    this.scene.add(this.skyDome.mesh);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.hemiLight = new THREE.HemisphereLight(0x9cb3bd, 0x2d3324, 0.78);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xffebd2, 1.9);
    this.keyLight.position.set(60, 85, 35);
    this.keyLight.castShadow = profile.shadowsEnabled;
    this.keyLight.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
    this.keyLight.shadow.camera.near = 10;
    this.keyLight.shadow.camera.far = 230;
    const d = profile.shadowFrustumHalf;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.025;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    this.flashlight = new THREE.SpotLight(0xfff4d6, 0, 58, Math.PI / 5.2, 0.42, 1.3);
    this.flashlight.position.set(0.14, -0.08, -0.2);
    this.flashlight.target.position.set(0, -0.2, -16);
    this.camera.add(this.flashlight);
    this.camera.add(this.flashlight.target);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createGameTextures(maxAniso);

    this.footprintGeo.rotateX(-Math.PI / 2);
    this.footprintMat = new THREE.MeshBasicMaterial({
      map: this.textures.bootPrint,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });

    this.loadMapGeometry('forest_frontier', MISSIONS[0].ewZones);

    this.fpRig = createFirstPersonRig(this.textures, this.activeLoadout);
    this.camera.add(this.fpRig.root);

    this.reconDroneModel = createDroneModel(false, false);
    this.reconDroneModel.root.visible = false;
    this.scene.add(this.reconDroneModel.root);

    this.fpvDroneModel = createDroneModel(false, true);
    this.fpvDroneModel.root.visible = false;
    this.scene.add(this.fpvDroneModel.root);

    this.heliModel = createHelicopterModel(this.textures);
    this.heliModel.root.visible = false;
    this.scene.add(this.heliModel.root);

    const dustPos = new Float32Array(this.dustMaxCount * 3);
    for (let i = 0; i < this.dustMaxCount; i++) {
      dustPos[i * 3] = (Math.random() - 0.5) * 40;
      dustPos[i * 3 + 1] = Math.random() * 8;
      dustPos[i * 3 + 2] = (Math.random() - 0.5) * 40;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    dustGeo.setDrawRange(
      0,
      Math.max(40, Math.min(this.dustMaxCount, Math.round(220 * profile.weatherParticleScale)))
    );
    this.dustPoints = new THREE.Points(
      dustGeo,
      new THREE.PointsMaterial({
        map: this.textures.dustMote,
        color: 0xd6ded0,
        size: 0.14,
        transparent: true,
        opacity: 0.38,
        alphaTest: 0.01,
        depthWrite: false,
      })
    );
    this.scene.add(this.dustPoints);

    const rainPos = new Float32Array(this.rainMaxCount * 3);
    for (let i = 0; i < this.rainMaxCount; i++) {
      rainPos[i * 3] = (Math.random() - 0.5) * 34;
      rainPos[i * 3 + 1] = Math.random() * 18;
      rainPos[i * 3 + 2] = (Math.random() - 0.5) * 34;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
    rainGeo.setDrawRange(
      0,
      Math.max(200, Math.min(this.rainMaxCount, Math.round(1350 * profile.weatherParticleScale)))
    );
    this.rainPoints = new THREE.Points(
      rainGeo,
      new THREE.PointsMaterial({
        map: this.textures.rainStreak,
        color: 0xb6cad4,
        size: 0.32,
        transparent: true,
        opacity: 0.56,
        alphaTest: 0.01,
        depthWrite: false,
      })
    );
    this.scene.add(this.rainPoints);

    const snowPos = new Float32Array(this.snowMaxCount * 3);
    for (let i = 0; i < this.snowMaxCount; i++) {
      snowPos[i * 3] = (Math.random() - 0.5) * 36;
      snowPos[i * 3 + 1] = Math.random() * 18;
      snowPos[i * 3 + 2] = (Math.random() - 0.5) * 36;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
    snowGeo.setDrawRange(
      0,
      Math.max(200, Math.min(this.snowMaxCount, Math.round(1200 * profile.weatherParticleScale)))
    );
    this.snowPoints = new THREE.Points(
      snowGeo,
      new THREE.PointsMaterial({
        map: this.textures.snowFlake,
        color: 0xf0f6ff,
        size: 0.24,
        transparent: true,
        opacity: 0.78,
        alphaTest: 0.01,
        depthWrite: false,
      })
    );
    this.snowPoints.visible = false;
    this.scene.add(this.snowPoints);

    this.configurePostProcessing(width, height);

    this.vfxPools = new ExplosionVfxObjectPool(this.scene, this.textures, this.isSoftwareGl);

    this.interactiveWorld = new InteractiveWorldManager(
      this.scene,
      this.textures,
      this.audio,
      {
        onExplosion: (pos, radius, damage) => {
          this.triggerExplosion(pos, radius, damage, true, false);
        },
        onSpawnSmoke: (pos, color, scale, life) => {
          this.vfxPools.spawnSmoke(
            pos.x,
            pos.y,
            pos.z,
            (Math.random() - 0.5) * 0.9,
            1.4 + Math.random() * 0.8,
            (Math.random() - 0.5) * 0.9,
            color,
            scale * 0.65,
            scale * 2.1,
            life,
            0.72,
            0.15,
            0
          );
        },
        onSpawnSpark: (pos, count) => {
          for (let s = 0; s < count; s++) {
            const ang = Math.random() * Math.PI * 2;
            const spd = 3 + Math.random() * 6;
            this.vfxPools.spawnSpark(
              pos.x,
              pos.y,
              pos.z,
              Math.cos(ang) * spd,
              2.5 + Math.random() * 4.5,
              Math.sin(ang) * spd,
              0xffc966,
              0.32,
              0.25 + Math.random() * 0.2,
              0.95
            );
          }
        },
        onPushRadio: (sender, role, text, priority = 'normal') => {
          this.pushRadio(sender, role, text, priority);
        },
        onGrantSalvageReward: (kind) => {
          const pMag = PRIMARY_WEAPONS[this.activeLoadout.primary].magSize;
          this.rifleReserve += pMag * 2;
          this.grenadeCount = Math.min(5, this.grenadeCount + 1);
          this.xpEarnedSession += kind === 'cargo_glider' ? 95 : 70;
          this.pushRadio(
            'Искра',
            'Трофеи',
            'Собраны модули сбитого аппарата: пополнены боеприпасы и опыт!',
            'command'
          );
        },
        onSyncPlacedObject: (obj) => this.mpClient?.sendEnvPlaceObject(obj),
        onSyncMovedObject: (id, x, y, z, yaw) => this.mpClient?.sendEnvMoveObject(id, x, y, z, yaw),
        onSyncRemovedObject: (id) => this.mpClient?.sendEnvRemoveObject(id),
        onSyncTogglePower: (id, poweredOn) => this.mpClient?.sendEnvTogglePower(id, poweredOn),
        onSyncTerrainMod: (mod) => this.mpClient?.sendEnvTerrainMod(mod),
        onSyncBuildingDamage: (mark) => this.mpClient?.sendEnvBuildingDamage(mark),
        onSyncPhysicsProp: (prop) => this.mpClient?.sendEnvPhysicsPropUpdate(prop),
        onSyncFlyingHit: (id, dmg, pos) => this.mpClient?.sendEnvFlyingHit(id, dmg, pos.x, pos.y, pos.z),
        onSyncFlyingCollect: (id) => this.mpClient?.sendEnvFlyingCollect(id),
      },
      this.isSoftwareGl
    );
    this.interactiveWorld.setShadowCastingAllowed(this.renderProfile.shadowsEnabled);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  private getOccTargets(): THREE.Object3D[] {
    const occluderLen = this.collisions?.occluders.length ?? 0;
    if (this.occTargetOccluderLen !== occluderLen) {
      this.occTargets = this.terrainMesh
        ? [this.terrainMesh, ...this.collisions.occluders]
        : [...this.collisions.occluders];
      this.occTargetOccluderLen = occluderLen;
    }
    return this.occTargets;
  }

  private loadMapGeometry(
    mapId: MapBiomeId,
    ewZonesOverride?: { id: string; x: number; z: number }[]
  ): void {
    if (this.terrainMesh) {
      this.scene.remove(this.terrainMesh);
      this.terrainMesh.geometry.dispose();
      (this.terrainMesh.material as THREE.Material).dispose();
      this.terrainMesh = null;
    }
    if (this.worldGroup) {
      this.scene.remove(this.worldGroup);
      disposeObject3D(this.worldGroup);
      this.worldGroup = null;
    }

    this.currentMapId = mapId;
    this.loadedEwKey = (ewZonesOverride ?? []).map((z) => `${z.id}@${z.x},${z.z}`).join('|');
    setActiveMapId(mapId);

    const profile = this.renderProfile;
    this.terrainMesh = createTerrainMesh(
      this.textures,
      profile.terrainSegments,
      mapId,
      profile.terrainDetailTier
    );
    this.scene.add(this.terrainMesh);

    const env = buildMapEnvironment(
      mapId,
      this.scene,
      this.textures,
      this.settings.graphicsQuality,
      this.isSoftwareGl,
      ewZonesOverride,
      profile
    );
    this.worldGroup = env.worldGroup;
    this.collisions = env.collisions;
    this.occTargetOccluderLen = -1;
    this.getOccTargets();
    this.initialBoxMaxY = this.collisions.boxes.map((b) => b.maxY);
    this.initialCylinderRad = this.collisions.cylinders.map((c) => c.radius);
    if (this.navGrid) {
      this.navGrid.rebuild(this.collisions, mapId);
    } else {
      this.navGrid = new NavGrid(this.collisions, mapId);
    }
    this.jammerNodes = env.jammerNodes;
    this.windUniforms = env.windUniforms;
    this.evacFlarePos = env.evacFlarePos;
    this.wreckPositions = env.wreckPositions;
    this.lodObjects = env.lodObjects;
    this.cullableChunks = env.cullableChunks;
  }

  private configurePostProcessing(width: number, height: number): void {
    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
      this.bloomPass = null;
    }

    if (!this.renderProfile.useBloom) {
      return;
    }

    const composer = new EffectComposer(this.renderer);
    composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.renderProfile.dprCap));
    composer.setSize(width, height);

    const renderPass = new RenderPass(this.scene, this.camera);
    composer.addPass(renderPass);

    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      this.renderProfile.quality === 'ultra' ? 0.44 : 0.36,
      0.55,
      0.76
    );
    composer.addPass(bloomPass);
    this.bloomPass = bloomPass;

    const outputPass = new OutputPass();
    composer.addPass(outputPass);

    this.composer = composer;
  }

  private resetWorldInteractables(): void {
    for (let i = 0; i < this.collisions.boxes.length; i++) {
      this.collisions.boxes[i].maxY = this.initialBoxMaxY[i];
    }
    for (let i = 0; i < this.collisions.cylinders.length; i++) {
      this.collisions.cylinders[i].radius = this.initialCylinderRad[i];
    }
    for (let i = 0; i < this.collisions.destructibles.length; i++) {
      const d = this.collisions.destructibles[i];
      d.destroyed = false;
      d.hp = d.maxHp;
      d.mesh.visible = true;
    }
    for (let i = 0; i < this.collisions.doors.length; i++) {
      const door = this.collisions.doors[i];
      door.isOpen = false;
      door.currentYaw = door.closedYaw;
      door.pivot.rotation.y = door.closedYaw;
    }
    this.navGrid.rebuild(this.collisions, this.currentMapId);
  }

  public startMission(missionIndex: number, save?: SaveProgress): void {
    const clampedIdx = Math.max(0, Math.min(MISSIONS.length - 1, missionIndex));
    const m = MISSIONS[clampedIdx];
    this.startOperation(
      {
        mode: 'campaign',
        mapId: m.mapId,
        missionIndex: clampedIdx,
        weather: m.weather,
        timeOfDay: m.timeOfDay,
      },
      save
    );
  }

  public startOperation(req: LaunchRequest, save?: SaveProgress, preserveMultiplayer = false): void {
    if (!preserveMultiplayer) {
      this.cleanupMultiplayerBindings();
      this.isMultiplayer = false;
    }
    if (save) {
      this.activeLoadout = { ...save.activeLoadout };
      this.squadRoster = save.squadRoster.map((s) => ({ ...s }));
      this.activeSquadIds = [...save.activeSquadIds];
    }

    this.gameMode = req.mode;
    if (req.mode === 'campaign') {
      const clampedIdx = Math.max(0, Math.min(MISSIONS.length - 1, req.missionIndex));
      this.mission = MISSIONS[clampedIdx];
    } else {
      this.mission = buildDynamicOpMission(req.mode, req.mapId, req.weather, req.timeOfDay);
    }

    this.activeWeather = req.weather ?? this.mission.weather;
    this.activeTimeOfDay = req.timeOfDay ?? this.mission.timeOfDay;
    this.stageIndex = 0;
    this.stageHoldTimer = 0;
    this.missionTimer = 0;
    this.missionEnded = false;
    this.paused = false;

    this.clearDynamicEntities();
    const wantedEwKey = this.mission.ewZones.map((z) => `${z.id}@${z.x},${z.z}`).join('|');
    if (this.mission.mapId !== this.currentMapId || wantedEwKey !== this.loadedEwKey) {
      this.loadMapGeometry(this.mission.mapId, this.mission.ewZones);
    } else {
      this.resetWorldInteractables();
    }

    // Rebuild first-person viewmodel to reflect activeLoadout (weapon, optic, uniform)
    this.camera.remove(this.fpRig.root);
    disposeObject3D(this.fpRig.root);
    this.fpRig = createFirstPersonRig(this.textures, this.activeLoadout);
    this.camera.add(this.fpRig.root);

    this.playerPos.set(
      this.mission.startX,
      walkableHeightAt(this.mission.startX, this.mission.startZ, 50, this.collisions).y,
      this.mission.startZ
    );
    this.lastFootprintPos.copy(this.playerPos);
    this.playerVel.set(0, 0, 0);
    this.playerYaw = this.mission.startYaw;
    this.playerPitch = 0;
    this.stance = 'stand';
    this.eyeHeight = 1.68;
    this.hp = 100;
    this.maxHp = 100;

    const primarySpec = PRIMARY_WEAPONS[this.activeLoadout.primary];
    const secondarySpec = SECONDARY_WEAPONS[this.activeLoadout.secondary];
    const vestSpec = VESTS[this.activeLoadout.vest];
    const helmetSpec = HELMETS[this.activeLoadout.helmet];
    const packSpec = BACKPACKS[this.activeLoadout.backpack];
    const charStats = this.activeLoadout.character
      ? computeCharacterStats(this.activeLoadout.character)
      : null;

    this.maxArmor = charStats ? charStats.armor : vestSpec.maxArmor + helmetSpec.armorBonus;
    this.armor = this.maxArmor;
    this.stamina = 100;
    this.lastZoneReported = getZoneNameAt(this.playerPos.x, this.playerPos.z, this.mission.mapId);

    this.weaponSlot = 'rifle';
    this.fireMode = primarySpec.id === 'svd' ? 'single' : 'auto';
    const extraMags = charStats ? Math.max(packSpec.extraMags, charStats.extraMags) : packSpec.extraMags;
    const extraMedkits = charStats ? Math.max(packSpec.extraMedkits, charStats.extraMedkits) : packSpec.extraMedkits;
    this.rifleMag = primarySpec.magSize;
    this.rifleReserve = primarySpec.reserve + extraMags * primarySpec.magSize;
    this.pistolMag = secondarySpec.magSize;
    this.pistolReserve = secondarySpec.reserve + extraMags * secondarySpec.magSize;
    this.grenadeCount = 2 + packSpec.extraGrenades;
    this.medkitCount = 2 + extraMedkits;
    this.grenadeThrowTimer = 0;
    this.medkitAnimTimer = 0;
    this.inspectTimer = 0;
    this.isReloading = false;
    this.reloadTimer = 0;
    this.reloadBoltDone = false;
    this.isSprinting = false;
    this.isAiming = false;
    this.flashlightOn = this.activeTimeOfDay === 'night';
    this.nvgActive = false;
    this.flashlight.intensity = this.flashlightOn ? 8.5 : 0;
    this.damageDirectionAngle = null;
    this.shakeIntensity = 0;
    this.cameraRoll = 0;
    this.lightningTimer = 7 + Math.random() * 6;
    this.lightningFlash = 0;
    this.squadCalloutCooldown = 0;
    this.dokHealCooldown = 0;
    this.heliApproachProgress = 0;

    this.cameraMode = 'fps';
    this.activeVehicle = null;
    this.droneBattery = 100;
    this.fpvCooldown = 0;
    this.droneCriticalLossTimer = 0;
    this.reconDroneModel.root.visible = false;
    this.fpvDroneModel.root.visible = false;
    this.heliModel.root.visible = false;
    this.fpRig.root.visible = true;
    this.fpRig.rifleGroup.visible = true;
    this.fpRig.pistolGroup.visible = false;
    this.fpRig.tabletGroup.visible = false;
    this.fpRig.shovelGroup.visible = false;
    this.fpRig.builderGroup.visible = false;
    this.fpRig.grenadeGroup.visible = false;
    this.fpRig.medkitGroup.visible = false;
    this.fpRig.rifleMag.position.set(0, 0, 0);
    this.fpRig.rifleMag.rotation.set(0, 0, 0);

    this.squadCommand = 'follow';
    this.squadWaypoint = null;
    this.radioLog = [];
    this.kills = 0;
    this.headshots = 0;
    this.dronesDestroyed = 0;
    this.jammersDisabled = 0;
    this.vehiclesDrivenMeters = 0;
    this.survivorsRescued = 0;
    this.xpEarnedSession = 0;
    this.sideObjectiveDone = false;
    this.choiceMade = null;
    this.activeChoice = null;
    this.choiceTriggered = false;
    this.activeEventBanner = null;
    this.eventBannerTimer = 0;
    this.randomEventTimer = 26;
    this.survivalWave = 0;
    this.modeScore = 0;
    this.convoyHp = null;
    this.convoyProgress = null;
    this.convoyVehicle = null;
    this.convoyAmbushStage = 0;
    this.baseHp = null;
    this.defenseWave = 0;
    this.defenseWaveDelay = 0;
    this.freeroamSpawnTimer = 14;
    this.trainingTargetsHit = 0;

    this.applyWeatherPreset();

    this.jammerNodes.forEach((node) => {
      node.visible = false;
    });
    this.ewZones = this.mission.ewZones.map((ez) => {
      const node = this.jammerNodes.get(ez.id);
      if (node) {
        node.visible = true;
        const beacon = node.getObjectByName('beacon') as THREE.Mesh | undefined;
        if (beacon) (beacon.material as THREE.MeshBasicMaterial).color.setHex(0xff3b30);
        const ring = node.getObjectByName('waveRing') as THREE.Mesh | undefined;
        if (ring) ring.visible = true;
      }
      return { ...ez, disabled: false };
    });

    this.spawnMissionPickups();
    if (!this.isMultiplayer) {
      if (this.gameMode === 'campaign' && this.mission.mapId === 'ruined_city') {
        this.spawnSurvivorNpc('kedr-2', 'Кедр-2', -32, 24);
      }
      this.spawnVehiclesForMap();
      this.spawnSquad();
      this.setupGameModeEntities();
      this.activateStage(0);
    } else {
      this.spawnVehiclesForMap();
    }

    this.interactiveWorld.initForMap(
      this.mission.mapId,
      this.isMultiplayer,
      this.collisions,
      this.navGrid,
      this.terrainMesh,
      this.isMultiplayer && this.mpRoom
        ? {
            placedObjects: this.mpRoom.placedObjects,
            terrainMods: this.mpRoom.terrainMods,
            buildingDamages: this.mpRoom.buildingDamages,
            destroyedProps: this.mpRoom.destroyedProps,
            collectedWrecks: this.mpRoom.collectedWrecks,
            physicsProps: this.mpRoom.physicsProps,
            flyingStates: this.mpRoom.flyingStates,
          }
        : undefined
    );

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    if (!this.frameId) {
      this.lastTime = performance.now();
      this.tick();
    }
  }

  public startMultiplayerMatch(
    room: RoomSnapshot,
    yourPlayerId: string,
    spawn: { x: number; y: number; z: number; yaw: number },
    save: SaveProgress,
    client: MultiplayerClient
  ): void {
    this.cleanupMultiplayerBindings();
    this.isMultiplayer = true;
    this.mpClient = client;
    this.mpRoom = room;
    this.mpPlayerId = yourPlayerId;
    const me = room.players.find((p) => p.id === yourPlayerId);
    this.mpTeam = me?.team ?? 'alpha';
    this.mpAlive = true;
    this.mpRespawnTimer = 0;
    this.mpTeamScores = { ...room.teamScores };
    this.mpTimeRemaining = room.matchTimeRemaining;
    this.mpCapturePoints = room.capturePoints.map((c) => ({ ...c }));
    this.mpKillfeed = [];
    this.mpChatMessages = [];
    this.mpSyncAccum = 0;
    this.mpServerClockOffsetMs = null;

    const mapMeta = MAPS_CATALOG.find((m) => m.id === room.mapId) ?? MAPS_CATALOG[0];
    const mappedMode: GameModeId =
      room.mode === 'coop_defense'
        ? 'defense'
        : room.mode === 'coop_patrol'
        ? 'freeroam'
        : 'freeroam';

    this.startOperation(
      {
        mode: mappedMode,
        mapId: room.mapId,
        missionIndex: 99,
        weather: mapMeta.defaultWeather,
        timeOfDay: mapMeta.defaultTime,
      },
      save,
      true
    );

    const groundY = walkableHeightAt(spawn.x, spawn.z, 50, this.collisions).y;
    this.playerPos.set(spawn.x, groundY, spawn.z);
    this.playerYaw = spawn.yaw;
    this.playerPitch = 0;

    // Apply initial door & pickup state
    Object.entries(room.doors).forEach(([doorId, isOpen]) => {
      this.applyNetworkDoorState(doorId, isOpen);
    });
    room.collectedPickups.forEach((pid) => {
      this.applyNetworkPickupState(pid, true);
    });

    this.pushRadio(
      'ШТАБ',
      'Онлайн',
      `Сервер «${room.name}» · Режим: ${room.mode.toUpperCase()} · [T] Чат · [K] Микрофон · [Tab] Таблица`,
      'command'
    );

    this.mpUnsub = client.subscribe({
      onRoomUpdated: (updated) => {
        this.mpRoom = updated;
        const myEntry = updated.players.find((p) => p.id === this.mpPlayerId);
        if (myEntry) this.mpTeam = myEntry.team;
      },
      onWorldSnapshot: (snap) => {
        this.mpTeamScores = snap.teamScores;
        this.mpTimeRemaining = snap.matchTimeRemaining;
        this.mpCapturePoints = snap.capturePoints;
        const measuredOffset = snap.t - performance.now();
        if (this.mpServerClockOffsetMs === null) {
          this.mpServerClockOffsetMs = measuredOffset;
        } else {
          this.mpServerClockOffsetMs += (measuredOffset - this.mpServerClockOffsetMs) * 0.14;
        }
        this.syncRemotePlayersFromSnapshot(snap.players, snap.t);
      },
      onPlayerFired: (ev) => {
        if (ev.playerId === this.mpPlayerId) return;
        const rp = this.remotePlayers.get(ev.playerId);
        const origin = new THREE.Vector3(ev.ox, ev.oy, ev.oz);
        const dir = new THREE.Vector3(ev.dx, ev.dy, ev.dz).normalize();
        const isFriendly =
          this.mpRoom?.mode !== 'ffa' && rp?.team === this.mpTeam;
        this.spawnTracer(origin, dir, 155, isFriendly, 0);
        this.audio.playGunshot(ev.weaponId, origin, 0.96);
        if (rp) {
          rp.muzzleTimer = 0.055;
          rp.rig.muzzleFlash.visible = true;
        }
      },
      onPlayerDamaged: (ev) => {
        if (ev.targetId === this.mpPlayerId) {
          this.hp = Math.max(0, ev.hp);
          this.armor = Math.max(0, ev.armor);
          this.damageFlashTimer = 0.42;
          const worldAngle = Math.atan2(
            ev.sourceX - this.playerPos.x,
            ev.sourceZ - this.playerPos.z
          );
          this.damageDirectionAngle = worldAngle + this.playerYaw;
        } else {
          const rp = this.remotePlayers.get(ev.targetId);
          if (rp) {
            rp.hp = Math.max(0, ev.hp);
            rp.hitFlinchTimer = 0.24;
          }
        }
      },
      onPlayerKilled: (ev) => {
        this.mpKillfeed.unshift({
          id: `kf-${Date.now()}-${Math.random()}`,
          attackerCallsign: ev.attackerCallsign,
          attackerTeam: ev.attackerTeam,
          victimCallsign: ev.victimCallsign,
          victimTeam: ev.victimTeam,
          weaponId: ev.weaponId,
          isHeadshot: ev.isHeadshot,
          timestamp: Date.now(),
        });
        if (this.mpKillfeed.length > 6) this.mpKillfeed.length = 6;

        if (ev.attackerId === this.mpPlayerId) {
          this.kills += 1;
          if (ev.isHeadshot) this.headshots += 1;
          this.xpEarnedSession += ev.isHeadshot ? 125 : 100;
        }
        if (ev.victimId === this.mpPlayerId) {
          this.mpAlive = false;
          this.mpRespawnTimer = ev.respawnDelaySec;
          this.hp = 0;
          this.isAiming = false;
          if (this.activeVehicle) this.exitVehicle();
          this.cameraMode = 'fps';
          this.pushRadio('ШТАБ', 'Статус', `Вы выбыли (${ev.attackerCallsign}). Возрождение через ${ev.respawnDelaySec}с.`, 'alert');
        } else {
          this.pushRadio(
            ev.attackerCallsign,
            ev.isHeadshot ? 'В голову' : 'Ликвидация',
            `Нейтрализован ${ev.victimCallsign}`,
            'event'
          );
        }
      },
      onPlayerRespawned: (ev) => {
        if (ev.playerId === this.mpPlayerId) {
          const gy = walkableHeightAt(ev.x, ev.z, 50, this.collisions).y;
          this.playerPos.set(ev.x, gy, ev.z);
          this.playerVel.set(0, 0, 0);
          this.playerYaw = ev.yaw;
          this.playerPitch = 0;
          this.hp = ev.hp;
          this.armor = ev.armor;
          this.mpAlive = true;
          this.mpRespawnTimer = 0;
          const pSpec = PRIMARY_WEAPONS[this.activeLoadout.primary];
          const sSpec = SECONDARY_WEAPONS[this.activeLoadout.secondary];
          this.rifleMag = pSpec.magSize;
          this.rifleReserve = pSpec.reserve;
          this.pistolMag = sSpec.magSize;
          this.pistolReserve = sSpec.reserve;
          this.pushRadio('ШТАБ', 'Возрождение', 'Вы вернулись в бой!', 'command');
        } else {
          const rp = this.remotePlayers.get(ev.playerId);
          if (rp) {
            rp.alive = true;
            rp.hp = ev.hp;
            const gy = walkableHeightAt(ev.x, ev.z, 50, this.collisions).y;
            rp.pos.set(ev.x, gy, ev.z);
            rp.targetPos.copy(rp.pos);
            rp.snapshots.length = 0;
            const tNow =
              this.mpServerClockOffsetMs !== null
                ? performance.now() + this.mpServerClockOffsetMs
                : Date.now();
            rp.snapshots.push({
              t: tNow,
              x: rp.pos.x,
              y: rp.pos.y,
              z: rp.pos.z,
              yaw: ev.yaw + Math.PI,
              pitch: 0,
              stance: 'stand',
              animMode: 'idle',
            });
          }
        }
      },
      onDoorUpdated: (ev) => {
        this.applyNetworkDoorState(ev.doorId, ev.isOpen);
      },
      onPickupUpdated: (ev) => {
        this.applyNetworkPickupState(ev.pickupId, ev.collected);
      },
      onChatMessage: (msg) => {
        this.mpChatMessages = [...this.mpChatMessages.slice(-29), msg];
        this.pushRadio(msg.senderCallsign, msg.channel === 'team' ? 'Отряд' : 'Общий', msg.text, 'normal');
      },
      onMatchEnded: (res) => {
        this.missionEnded = true;
        this.audio.updateVehicleAudio(null, 0);
        if (document.pointerLockElement) document.exitPointerLock();
        this.callbacks.onMissionComplete({
          ...this.buildCompletionStats(150),
          title: `${room.name} — ${res.reason}`,
        });
      },
      onEnvObjectPlaced: (ev) => {
        this.interactiveWorld.spawnPlacedObjectLocal(ev.obj, this.collisions, this.navGrid);
      },
      onEnvObjectMoved: (ev) => {
        this.interactiveWorld.movePlacedObjectLocal(
          ev.id,
          ev.x,
          ev.y,
          ev.z,
          ev.yaw,
          this.collisions,
          this.navGrid
        );
      },
      onEnvObjectRemoved: (ev) => {
        this.interactiveWorld.removePlacedObjectLocal(ev.id, this.collisions, this.navGrid);
      },
      onEnvPowerToggled: (ev) => {
        this.interactiveWorld.setPlacedObjectPowerLocal(ev.id, ev.poweredOn);
      },
      onEnvTerrainModded: (ev) => {
        this.interactiveWorld.applyRemoteTerrainMod(ev.mod, this.terrainMesh);
      },
      onEnvBuildingDamaged: (ev) => {
        this.interactiveWorld.addBuildingDamageDecalLocal(ev.mark);
      },
      onEnvPropDestroyedSync: (ev) => {
        this.interactiveWorld.markDestructibleDestroyedLocal(
          ev.propId,
          this.collisions,
          this.navGrid
        );
      },
      onEnvPhysicsPropSynced: (ev) => {
        this.interactiveWorld.upsertPhysicsPropLocal(ev.prop);
      },
      onEnvFlyingSynced: (ev) => {
        this.interactiveWorld.syncRemoteFlyingState(
          ev.flyingId,
          ev.state,
          ev.hp,
          ev.x,
          ev.y,
          ev.z
        );
      },
      onEnvFlyingCollected: (ev) => {
        this.interactiveWorld.collectWreckageById(ev.wreckId);
      },
      onEnvWorldReset: () => {
        this.interactiveWorld.resetPersistentWorld(
          this.collisions,
          this.navGrid,
          this.terrainMesh
        );
      },
    });
  }

  private cleanupMultiplayerBindings(): void {
    this.mpUnsub?.();
    this.mpUnsub = null;
    this.mpClient = null;
    this.remotePlayers.forEach((rp) => {
      this.scene.remove(rp.rig.root);
      this.scene.remove(rp.nameSprite);
      disposeObject3D(rp.rig.root);
      rp.nameSprite.material.map?.dispose();
      rp.nameSprite.material.dispose();
    });
    this.remotePlayers.clear();
  }

  private createCallsignSprite(callsign: string, isAlly: boolean): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 56;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = 'rgba(10, 15, 12, 0.78)';
      ctx.fillRect(10, 8, 236, 40);
      ctx.strokeStyle = isAlly ? '#6fcf97' : '#eb5757';
      ctx.lineWidth = 2;
      ctx.strokeRect(10, 8, 236, 40);
      ctx.fillStyle = isAlly ? '#e8f5ec' : '#ffd2d2';
      ctx.font = 'bold 21px "Public Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(callsign.slice(0, 16), 128, 29);
    }
    const tex = new THREE.CanvasTexture(canvas);
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthTest: true,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(1.65, 0.36, 1);
    return sprite;
  }

  private syncRemotePlayersFromSnapshot(list: RemotePlayerTransform[], snapTime: number): void {
    const seen = new Set<string>();
    const isFfa = this.mpRoom?.mode === 'ffa';

    for (const p of list) {
      if (p.id === this.mpPlayerId) continue;
      seen.add(p.id);
      const isAlly = isFfa ? false : p.team === this.mpTeam;
      const charKey = p.loadout.character ? characterFingerprint(p.loadout.character) : '';
      const seed = p.variantSeed ?? 0;
      const loadoutKey = `${p.loadout.uniform}:${p.loadout.helmet}:${p.loadout.vest}:${p.loadout.primary}:${p.loadout.optic}:${charKey}:${isAlly}:${seed}`;
      let actor = this.remotePlayers.get(p.id);
      if (!actor || actor.loadoutKey !== loadoutKey) {
        if (actor) {
          this.scene.remove(actor.rig.root);
          this.scene.remove(actor.nameSprite);
          disposeObject3D(actor.rig.root);
          actor.nameSprite.material.map?.dispose();
          actor.nameSprite.material.dispose();
        }
        const uniformSpec = UNIFORMS[p.loadout.uniform] ?? UNIFORMS.woodland;
        const accent = isAlly ? 0x58984c : 0x99352f;
        const roleId: SoldierRoleId =
          p.loadout.primary === 'svd'
            ? 'marksman'
            : p.isBot
            ? 'patrol'
            : 'assault';
        const rig = createSoldierRig(isAlly, uniformSpec.shirtColor, accent, this.textures, roleId, {
          helmet: p.loadout.helmet,
          vest: p.loadout.vest,
          backpack: p.loadout.backpack,
          weapon: p.loadout.primary,
          optic: p.loadout.optic,
          character: p.loadout.character,
          mapId: this.mission.mapId,
          variantSeed: seed,
        });
        const label = p.isBot ? `${p.callsign} [ИИ]` : p.callsign;
        const nameSprite = this.createCallsignSprite(label, isAlly);
        rig.root.position.set(p.x, p.y, p.z);
        nameSprite.position.set(p.x, p.y + 2.15, p.z);
        this.scene.add(rig.root);
        this.scene.add(nameSprite);
        actor = {
          id: p.id,
          callsign: p.callsign,
          team: p.team,
          isBot: Boolean(p.isBot),
          variantSeed: seed,
          rig,
          nameSprite,
          pos: new THREE.Vector3(p.x, p.y, p.z),
          targetPos: new THREE.Vector3(p.x, p.y, p.z),
          yaw: p.yaw + Math.PI,
          targetYaw: p.yaw + Math.PI,
          pitch: p.pitch,
          targetPitch: p.pitch,
          stance: p.stance,
          animMode: p.animMode,
          weaponSlot: p.weaponSlot,
          alive: p.alive,
          hp: p.hp,
          maxHp: p.maxHp,
          phase: Math.random() * 6,
          muzzleTimer: 0,
          hitFlinchTimer: 0,
          loadoutKey,
          snapshots: [
            {
              t: snapTime,
              x: p.x,
              y: p.y,
              z: p.z,
              yaw: p.yaw + Math.PI,
              pitch: p.pitch,
              stance: p.stance,
              animMode: p.animMode,
            },
          ],
        };
        this.remotePlayers.set(p.id, actor);
        continue;
      }

      const teleportDistSq =
        (p.x - actor.targetPos.x) * (p.x - actor.targetPos.x) +
        (p.z - actor.targetPos.z) * (p.z - actor.targetPos.z);
      const respawnedFromDead = !actor.alive && p.alive;
      if (teleportDistSq > 14 * 14 || respawnedFromDead) {
        actor.snapshots.length = 0;
        actor.pos.set(p.x, p.y, p.z);
        actor.yaw = p.yaw + Math.PI;
        actor.pitch = p.pitch;
      }

      actor.callsign = p.callsign;
      actor.team = p.team;
      actor.isBot = Boolean(p.isBot);
      actor.targetPos.set(p.x, p.y, p.z);
      actor.targetYaw = p.yaw + Math.PI;
      actor.targetPitch = p.pitch;
      actor.stance = p.stance;
      actor.animMode = p.animMode;
      actor.weaponSlot = p.weaponSlot;
      actor.alive = p.alive;
      actor.hp = p.hp;
      actor.maxHp = p.maxHp;

      actor.snapshots.push({
        t: snapTime,
        x: p.x,
        y: p.y,
        z: p.z,
        yaw: p.yaw + Math.PI,
        pitch: p.pitch,
        stance: p.stance,
        animMode: p.animMode,
      });
      if (actor.snapshots.length > 16) {
        actor.snapshots.shift();
      }
    }

    for (const [id, rp] of this.remotePlayers.entries()) {
      if (!seen.has(id)) {
        this.scene.remove(rp.rig.root);
        this.scene.remove(rp.nameSprite);
        disposeObject3D(rp.rig.root);
        rp.nameSprite.material.map?.dispose();
        rp.nameSprite.material.dispose();
        this.remotePlayers.delete(id);
      }
    }
  }

  private updateRemotePlayers(dt: number): void {
    const detailDistSq = this.renderProfile.charLodDetailDist * this.renderProfile.charLodDetailDist;
    const shadowDistSq = this.renderProfile.charLodShadowDist * this.renderProfile.charLodShadowDist;
    const interpDelayMs = 95;
    const renderServerTime =
      this.mpServerClockOffsetMs !== null
        ? performance.now() + this.mpServerClockOffsetMs - interpDelayMs
        : null;

    this.remotePlayers.forEach((rp) => {
      if (rp.muzzleTimer > 0) {
        rp.muzzleTimer -= dt;
        if (rp.muzzleTimer <= 0) rp.rig.muzzleFlash.visible = false;
      }
      if (rp.hitFlinchTimer > 0) {
        rp.hitFlinchTimer = Math.max(0, rp.hitFlinchTimer - dt);
      }

      const prevX = rp.pos.x;
      const prevZ = rp.pos.z;
      const prevYaw = rp.yaw;

      let goalX = rp.targetPos.x;
      let goalY = rp.targetPos.y;
      let goalZ = rp.targetPos.z;
      let goalYaw = rp.targetYaw;
      let goalPitch = rp.targetPitch;
      let sampledAnim = rp.animMode;
      let sampledStance = rp.stance;

      const buf = rp.snapshots;
      if (renderServerTime !== null && buf.length >= 2 && rp.alive) {
        // Prune samples older than 1200ms while keeping at least 2 samples
        while (buf.length > 2 && buf[1].t <= renderServerTime) {
          buf.shift();
        }
        const s0 = buf[0];
        const s1 = buf[1];
        if (renderServerTime >= s0.t && renderServerTime <= s1.t) {
          const span = Math.max(1, s1.t - s0.t);
          const alpha = THREE.MathUtils.clamp((renderServerTime - s0.t) / span, 0, 1);
          goalX = s0.x + (s1.x - s0.x) * alpha;
          goalY = s0.y + (s1.y - s0.y) * alpha;
          goalZ = s0.z + (s1.z - s0.z) * alpha;
          goalYaw = lerpAngleLinear(s0.yaw, s1.yaw, alpha);
          goalPitch = s0.pitch + (s1.pitch - s0.pitch) * alpha;
          sampledAnim = alpha < 0.5 ? s0.animMode : s1.animMode;
          sampledStance = alpha < 0.5 ? s0.stance : s1.stance;
        } else if (renderServerTime > buf[buf.length - 1].t) {
          // Bounded linear dead-reckoning for brief jitter (< 140ms)
          const last = buf[buf.length - 1];
          const prev = buf[buf.length - 2];
          const spanSec = Math.max(0.02, (last.t - prev.t) / 1000);
          const leadSec = Math.min(0.14, (renderServerTime - last.t) / 1000);
          const estVx = THREE.MathUtils.clamp((last.x - prev.x) / spanSec, -12, 12);
          const estVz = THREE.MathUtils.clamp((last.z - prev.z) / spanSec, -12, 12);
          goalX = last.x + estVx * leadSec;
          goalY = last.y;
          goalZ = last.z + estVz * leadSec;
          goalYaw = last.yaw;
          goalPitch = last.pitch;
          sampledAnim = last.animMode;
          sampledStance = last.stance;
        }
      }

      _v3.set(goalX, goalY, goalZ);
      rp.pos.lerp(_v3, Math.min(1, dt * 24));
      rp.yaw = lerpAngle(rp.yaw, goalYaw, 20, dt);
      rp.pitch = THREE.MathUtils.damp(rp.pitch, goalPitch, 18, dt);

      rp.rig.root.position.copy(rp.pos);
      rp.rig.root.rotation.y = rp.yaw;

      const dSq = rp.pos.distanceToSquared(this.playerPos);
      applySoldierRigLOD(rp.rig, dSq, detailDistSq, shadowDistSq);

      const vx = (rp.pos.x - prevX) / Math.max(0.001, dt);
      const vz = (rp.pos.z - prevZ) / Math.max(0.001, dt);
      const moveDist = Math.hypot(vx, vz);
      if (sampledAnim === 'run' || moveDist > 4.2) rp.phase += dt * 11;
      else if (sampledAnim === 'walk' || moveDist > 0.45) rp.phase += dt * 7;

      const mode = !rp.alive ? 'downed' : sampledAnim;
      const motion = fillActorMotion(
        prevYaw,
        rp.yaw,
        vx,
        vz,
        dt,
        rp.hitFlinchTimer > 0 ? rp.hitFlinchTimer / 0.24 : 0,
        rp.muzzleTimer > 0 ? 1 : 0
      );
      animateSoldierRig(rp.rig, mode, rp.phase, rp.pitch, dt, 0, motion);

      rp.nameSprite.visible = rp.alive && dSq < 42 * 42;
      rp.nameSprite.position.set(
        rp.pos.x,
        rp.pos.y + (sampledStance === 'crouch' ? 1.72 : 2.15),
        rp.pos.z
      );
    });
  }

  private applyNetworkDoorState(doorId: string, isOpen: boolean): void {
    const door = this.collisions.doors.find((d) => d.id === doorId);
    if (!door || door.isOpen === isOpen) return;
    door.isOpen = isOpen;
    const box = this.collisions.boxes[door.colliderIndex];
    if (door.isOpen) {
      this.navGrid.markBox(box, 0);
      box.maxY = -100;
    } else {
      box.maxY = this.initialBoxMaxY[door.colliderIndex];
      this.navGrid.markBox(box, 1);
    }
    this.audio.playDoorToggle(door.hingePos);
  }

  private applyNetworkPickupState(pickupId: string, collected: boolean): void {
    const p = this.pickups.find((pk) => pk.id === pickupId);
    if (!p) return;
    p.collected = collected;
    if (collected) {
      this.scene.remove(p.mesh);
    } else if (!p.mesh.parent) {
      this.scene.add(p.mesh);
    }
  }

  private clearDynamicEntities(): void {
    this.squad.forEach((s) => this.scene.remove(s.rig.root));
    this.enemies.forEach((e) => this.scene.remove(e.rig.root));
    this.allyPatrols.forEach((a) => this.scene.remove(a.rig.root));
    this.vehicles.forEach((v) => this.scene.remove(v.model.root));
    this.rescueSurvivors.forEach((sv) => this.scene.remove(sv.rig.root));
    this.steelTargets.forEach((st) => this.scene.remove(st.root));
    this.enemyDrones.forEach((d) => this.scene.remove(d.model.root));
    this.pickups.forEach((p) => this.scene.remove(p.mesh));
    this.tracers.forEach((t) => this.scene.remove(t.mesh));
    this.casings.forEach((c) => this.scene.remove(c.mesh));
    this.grenades.forEach((g) => this.scene.remove(g.mesh));
    this.debris.forEach((db) => this.scene.remove(db.mesh));
    this.vfxPools?.releaseAll();
    this.scorches.forEach((sc) => {
      this.scene.remove(sc);
      sc.geometry.dispose();
    });
    this.footprints.forEach((fp) => this.scene.remove(fp));
    this.remotePlayers.forEach((rp) => {
      this.scene.remove(rp.rig.root);
      this.scene.remove(rp.nameSprite);
      disposeObject3D(rp.rig.root);
      rp.nameSprite.material.map?.dispose();
      rp.nameSprite.material.dispose();
    });
    this.remotePlayers.clear();

    this.squad = [];
    this.enemies = [];
    this.allyPatrols = [];
    this.vehicles = [];
    this.activeVehicle = null;
    this.rescueSurvivors = [];
    this.steelTargets = [];
    this.capturePoints = [];
    this.convoyVehicle = null;
    this.enemyDrones = [];
    this.pickups = [];
    this.tracers = [];
    this.casings = [];
    this.grenades = [];
    this.debris = [];
    this.scorches = [];
    this.footprints = [];
    this.interactiveWorld?.clearAll(this.terrainMesh);
  }

  private applyWeatherPreset(): void {
    const w = this.activeWeather;
    const isNight = this.activeTimeOfDay === 'night';
    if (w === 'clear') {
      this.baseTopColor.setHex(isNight ? 0x0b121c : 0x2c5678);
      this.baseHorizonColor.setHex(isNight ? 0x162230 : 0x8aa2b0);
      this.baseSunColor.setHex(isNight ? 0xa2b8d4 : 0xfff0cc);
      this.baseFogColor.setHex(isNight ? 0x121c26 : 0x8096a3);
      this.scene.fog = new THREE.FogExp2(this.baseFogColor.getHex(), isNight ? 0.0085 : 0.0046);
      this.skyDome.uniforms.uCloudCover.value = 0.16;
      this.keyLight.color.setHex(isNight ? 0x8ba8cc : 0xfff1d4);
      this.keyLight.intensity = isNight ? 0.42 : 2.15;
      this.baseHemiIntensity = isNight ? 0.34 : 0.9;
      this.windUniforms.uWind.value = 0.65;
    } else if (w === 'mist') {
      this.baseTopColor.setHex(isNight ? 0x0c131a : 0x3a525e);
      this.baseHorizonColor.setHex(isNight ? 0x18232c : 0x7a8a88);
      this.baseSunColor.setHex(isNight ? 0x8fa6bd : 0xffe3ba);
      this.baseFogColor.setHex(isNight ? 0x162028 : 0x768684);
      this.scene.fog = new THREE.FogExp2(this.baseFogColor.getHex(), isNight ? 0.0095 : 0.0068);
      this.skyDome.uniforms.uCloudCover.value = 0.34;
      this.keyLight.color.setHex(isNight ? 0x869fb8 : 0xffe4bc);
      this.keyLight.intensity = isNight ? 0.36 : 2.08;
      this.baseHemiIntensity = isNight ? 0.3 : 0.78;
      this.windUniforms.uWind.value = 0.95;
    } else if (w === 'overcast') {
      this.baseTopColor.setHex(isNight ? 0x0b1014 : 0x414c52);
      this.baseHorizonColor.setHex(isNight ? 0x151d24 : 0x636e73);
      this.baseSunColor.setHex(isNight ? 0x7f93a6 : 0xeaf0f2);
      this.baseFogColor.setHex(isNight ? 0x141b21 : 0x636e73);
      this.scene.fog = new THREE.FogExp2(this.baseFogColor.getHex(), 0.0078);
      this.skyDome.uniforms.uCloudCover.value = 0.62;
      this.keyLight.color.setHex(isNight ? 0x7b91a8 : 0xeaf0f2);
      this.keyLight.intensity = isNight ? 0.34 : 1.68;
      this.baseHemiIntensity = isNight ? 0.3 : 0.86;
      this.windUniforms.uWind.value = 1.25;
    } else if (w === 'rain') {
      this.baseTopColor.setHex(isNight ? 0x090e12 : 0x283136);
      this.baseHorizonColor.setHex(isNight ? 0x121920 : 0x465156);
      this.baseSunColor.setHex(isNight ? 0x6a7e91 : 0xc8d8e0);
      this.baseFogColor.setHex(isNight ? 0x11181e : 0x465156);
      this.scene.fog = new THREE.FogExp2(this.baseFogColor.getHex(), 0.0102);
      this.skyDome.uniforms.uCloudCover.value = 0.78;
      this.keyLight.color.setHex(isNight ? 0x6a8096 : 0xc8d8e0);
      this.keyLight.intensity = isNight ? 0.28 : 1.3;
      this.baseHemiIntensity = isNight ? 0.26 : 0.72;
      this.windUniforms.uWind.value = 1.7;
    } else if (w === 'snow') {
      this.baseTopColor.setHex(isNight ? 0x111924 : 0x4a5966);
      this.baseHorizonColor.setHex(isNight ? 0x223040 : 0x8898a6);
      this.baseSunColor.setHex(isNight ? 0x99b3cc : 0xdce8f2);
      this.baseFogColor.setHex(isNight ? 0x1d2836 : 0x7d8d99);
      this.scene.fog = new THREE.FogExp2(this.baseFogColor.getHex(), 0.0085);
      this.skyDome.uniforms.uCloudCover.value = 0.72;
      this.keyLight.color.setHex(isNight ? 0x8fa8c4 : 0xdce8f2);
      this.keyLight.intensity = isNight ? 0.44 : 1.55;
      this.baseHemiIntensity = isNight ? 0.36 : 0.92;
      this.windUniforms.uWind.value = 1.45;
    } else {
      // storm
      this.baseTopColor.setHex(isNight ? 0x080b0e : 0x1f252b);
      this.baseHorizonColor.setHex(isNight ? 0x11171d : 0x373f45);
      this.baseSunColor.setHex(isNight ? 0x5c6d7d : 0xb4c2cc);
      this.baseFogColor.setHex(isNight ? 0x10161c : 0x373f45);
      this.scene.fog = new THREE.FogExp2(this.baseFogColor.getHex(), 0.012);
      this.skyDome.uniforms.uCloudCover.value = 0.9;
      this.keyLight.color.setHex(isNight ? 0x607388 : 0xb4c2cc);
      this.keyLight.intensity = isNight ? 0.24 : 1.1;
      this.baseHemiIntensity = isNight ? 0.24 : 0.66;
      this.windUniforms.uWind.value = 2.1;
    }
    this.skyDome.uniforms.uTopColor.value.copy(this.baseTopColor);
    this.skyDome.uniforms.uHorizonColor.value.copy(this.baseHorizonColor);
    this.skyDome.uniforms.uSunColor.value.copy(this.baseSunColor);
    this.baseKeyLightIntensity = this.keyLight.intensity;
    this.hemiLight.intensity = this.nvgActive ? Math.max(0.95, this.baseHemiIntensity * 2.1) : this.baseHemiIntensity;
    this.renderer.toneMappingExposure = this.nvgActive ? 1.72 : 1.12;
  }

  private updateTimeOfDay(dt: number): void {
    const p = Math.min(1, this.missionTimer / 360);
    const tod = this.activeTimeOfDay;
    let elev = 0.36;
    let azim = 0.45;
    let warmth = 0;

    if (tod === 'dawn') {
      elev = 0.16 + p * 0.28;
      azim = 0.6 - p * 0.35;
      warmth = Math.max(0, 1 - p * 1.4);
    } else if (tod === 'day') {
      elev = 0.56 - p * 0.1;
      azim = 0.32 - p * 0.3;
      warmth = p * 0.15;
    } else if (tod === 'dusk') {
      elev = Math.max(0.11, 0.28 - p * 0.16);
      azim = -0.45 - p * 0.3;
      warmth = 0.45 + p * 0.45;
    } else {
      // night
      elev = 0.24;
      azim = -0.6;
      warmth = 0;
    }

    _v1.set(Math.sin(azim), elev, -Math.cos(azim)).normalize();
    this.skyDome.uniforms.uSunDir.value.copy(_v1);

    this.skyDome.uniforms.uHorizonColor.value.copy(this.baseHorizonColor).lerp(_warmTint, warmth * 0.25);
    this.skyDome.uniforms.uSunColor.value.copy(this.baseSunColor).lerp(_warmTint, warmth * 0.35);
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(this.baseFogColor).lerp(_warmTint, warmth * 0.16);
    }

    const frustumHalf = this.renderProfile.shadowFrustumHalf;
    const shadowRes = Math.max(256, this.renderProfile.shadowMapSize);
    const texelStep = (frustumHalf * 2) / shadowRes;
    const snapX = Math.round(this.playerPos.x / texelStep) * texelStep;
    const snapZ = Math.round(this.playerPos.z / texelStep) * texelStep;
    const snapY = Math.round(this.playerPos.y * 2) * 0.5;
    const sunShadowY = Math.max(0.24, _v1.y) * 110;
    this.keyLight.position.set(
      snapX + _v1.x * 85,
      snapY + sunShadowY,
      snapZ + _v1.z * 85
    );
    this.keyLight.target.position.set(snapX, snapY, snapZ);
    this.keyLight.target.updateMatrixWorld();

    if (this.activeWeather === 'storm') {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningTimer = 10 + Math.random() * 14;
        this.lightningFlash = 0.28;
        this.audio.playThunder();
      }
      if (this.lightningFlash > 0) {
        this.lightningFlash = Math.max(0, this.lightningFlash - dt);
        const pulse = this.lightningFlash > 0.14 ? 2.6 : 0.8;
        this.keyLight.intensity = this.baseKeyLightIntensity + pulse;
      } else {
        this.keyLight.intensity = this.baseKeyLightIntensity;
      }
    }
  }

  private spawnSquad(): void {
    const offsets = [
      new THREE.Vector2(-3.4, -2.6),
      new THREE.Vector2(3.4, -2.6),
      new THREE.Vector2(-5.6, -5.2),
      new THREE.Vector2(5.6, -5.2),
      new THREE.Vector2(0, -6.0),
    ];

    const selectedProfiles: SquadMemberProfile[] = this.activeSquadIds
      .slice(0, 5)
      .map((id) => this.squadRoster.find((r) => r.id === id) ?? SQUAD_TEMPLATES.find((t) => t.id === id))
      .filter((x): x is SquadMemberProfile => Boolean(x));

    const finalRoster =
      selectedProfiles.length >= 5 ? selectedProfiles : SQUAD_TEMPLATES.slice(0, 5);

    finalRoster.forEach((member, idx) => {
      const roleId = member.id as SoldierRoleId;
      const gear: SoldierGearVisuals = {
        helmet: member.helmet,
        vest: member.vest,
        backpack: member.backpack,
        weapon: member.weapon,
      };
      const rig = createSoldierRig(true, member.color, member.gearAccent, this.textures, roleId, gear);
      const sx = this.playerPos.x + offsets[idx].x;
      const sz = this.playerPos.z + offsets[idx].y;
      const sy = walkableHeightAt(sx, sz, 40, this.collisions).y;
      rig.root.position.set(sx, sy, sz);
      this.scene.add(rig.root);

      const maxHp = 130 + member.maxHpBonus + (member.level - 1) * 8;
      this.squad.push({
        id: member.id,
        roleId,
        classId: member.classId,
        behavior: member.behavior,
        level: member.level,
        accuracyBonus: member.accuracyBonus + (member.level - 1) * 0.02,
        speedBonus: member.speedBonus,
        callsign: member.callsign,
        role: member.roleTitle,
        rig,
        pos: new THREE.Vector3(sx, sy, sz),
        vel: new THREE.Vector3(),
        yaw: this.playerYaw,
        hp: maxHp,
        maxHp,
        state: 'FOLLOW',
        downedTimer: 0,
        fireCooldown: 0,
        muzzleTimer: 0,
        phase: Math.random() * 6,
        formationOffset: offsets[idx],
        targetCover: null,
        path: [],
        pathIndex: 0,
        repathTimer: idx * 0.12,
        lastGoalX: sx,
        lastGoalZ: sz,
        scanYaw: 0,
        reloadTimer: 0,
        shotsFired: 0,
      });
    });
  }

  private spawnPickupAt(
    id: string,
    type: 'ammo' | 'medkit' | 'intel' | 'side_intel',
    x: number,
    z: number
  ): void {
    const g = new THREE.Group();
    const gy = walkableHeightAt(x, z, 40, this.collisions).y;
    g.position.set(x, gy, z);

    const boxColor =
      type === 'ammo'
        ? 0x4b573b
        : type === 'medkit'
        ? 0x8f332e
        : type === 'side_intel'
        ? 0x6b532b
        : 0x3b6378;
    const crate = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.36, 0.46),
      new THREE.MeshStandardMaterial({ color: boxColor, roughness: 0.65, metalness: 0.2 })
    );
    crate.position.y = 0.18;
    crate.castShadow = true;
    g.add(crate);

    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.7, 0.07, 0.2),
      new THREE.MeshBasicMaterial({
        color:
          type === 'ammo'
            ? 0xd9a441
            : type === 'medkit'
            ? 0xf2f2f2
            : type === 'side_intel'
            ? 0xf2c94c
            : 0x56ccf2,
      })
    );
    stripe.position.y = 0.37;
    g.add(stripe);

    this.scene.add(g);
    this.pickups.push({
      id,
      type,
      mesh: g,
      pos: new THREE.Vector3(x, gy, z),
      collected: false,
    });
  }

  private spawnMissionPickups(): void {
    this.mission.pickups.forEach((p) => {
      this.spawnPickupAt(p.id, p.type, p.x, p.z);
    });
    if (this.gameMode === 'campaign' && this.mission.sideObjective) {
      this.spawnPickupAt(
        this.mission.sideObjective.id,
        'side_intel',
        this.mission.sideObjective.x,
        this.mission.sideObjective.z
      );
    }
  }

  private spawnSurvivorNpc(id: string, name: string, x: number, z: number): void {
    const rig = createSoldierRig(true, 0x44503c, 0x736c4f, this.textures, 'sokol', {
      mapId: this.mission.mapId,
      variantSeed: id.charCodeAt(0) * 193 + Math.round(Math.abs(x + z) * 17),
    });
    const y = walkableHeightAt(x, z, 10, this.collisions).y;
    rig.root.position.set(x, y, z);
    animateSoldierRig(rig, 'crouch', 0, 0);
    this.scene.add(rig.root);
    this.rescueSurvivors.push({
      id,
      name,
      rig,
      pos: new THREE.Vector3(x, y, z),
      rescued: false,
    });
  }

  private spawnVehicleAt(kind: VehicleKind, x: number, z: number, yaw = 0, isConvoy = false): VehicleActor {
    const spec = VEHICLES_CATALOG[kind];
    const model = createVehicleModel(kind, this.textures);
    const y = walkableHeightAt(x, z, 30, this.collisions).y;
    model.root.position.set(x, y, z);
    model.root.rotation.y = yaw;
    this.scene.add(model.root);
    const maxHp = isConvoy ? 1000 : spec.maxHp;
    const actor: VehicleActor = {
      id: `veh-${kind}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      kind,
      spec,
      model,
      pos: new THREE.Vector3(x, y, z),
      vel: new THREE.Vector3(),
      yaw,
      pitch: 0,
      roll: 0,
      speed: 0,
      steerAngle: 0,
      hp: maxHp,
      maxHp,
      turretYaw: 0,
      fireCooldown: 0,
      isConvoy,
    };
    this.vehicles.push(actor);
    return actor;
  }

  private spawnVehiclesForMap(): void {
    const mapEntry = MAPS_CATALOG.find((m) => m.id === this.mission.mapId);
    const vehicleKinds: VehicleKind[] =
      this.gameMode === 'training'
        ? ['atv', 'civilian', 'suv', 'truck', 'apc', 'heli']
        : mapEntry?.vehicles ?? ['suv'];

    const spawnOffsets =
      this.gameMode === 'training'
        ? [
            { dx: -14, dz: 10 },
            { dx: -6, dz: 10 },
            { dx: 4, dz: 10 },
            { dx: 14, dz: 10 },
            { dx: 24, dz: 10 },
            { dx: 36, dz: 16 },
          ]
        : [
            { dx: 9, dz: 6 },
            { dx: -9, dz: 10 },
            { dx: 16, dz: 28 },
          ];

    vehicleKinds.forEach((kind, i) => {
      const off = spawnOffsets[i % spawnOffsets.length];
      let vx = THREE.MathUtils.clamp(
        this.playerPos.x + off.dx,
        PLAYABLE_BOUNDS.minX + 18,
        PLAYABLE_BOUNDS.maxX - 18
      );
      let vz = THREE.MathUtils.clamp(
        this.playerPos.z + off.dz,
        PLAYABLE_BOUNDS.minZ + 18,
        PLAYABLE_BOUNDS.maxZ - 18
      );
      if (kind === 'heli' && (this.mission.mapId === 'alpine_base' || this.mission.mapId === 'abandoned_airfield')) {
        vx = this.mission.mapId === 'abandoned_airfield' ? 8 : 22;
        vz = this.mission.mapId === 'abandoned_airfield' ? -60 : -72;
      }
      this.spawnVehicleAt(kind, vx, vz, 0, false);
    });
  }

  private spawnAllyPatrols(count: number, centerX: number, centerZ: number, targetX: number, targetZ: number): void {
    for (let i = 0; i < count; i++) {
      const sx = centerX + (i - count * 0.5) * 3.5;
      const sz = centerZ + (i % 2) * 2.5;
      const sy = walkableHeightAt(sx, sz, 30, this.collisions).y;
      const rig = createSoldierRig(true, 0x3b4933, 0x5d684a, this.textures, i % 2 === 0 ? 'molot' : 'voron', {
        mapId: this.mission.mapId,
        variantSeed: i * 5011 + Math.round(Math.abs(centerX * 13 + centerZ * 7)),
      });
      rig.root.position.set(sx, sy, sz);
      this.scene.add(rig.root);
      this.allyPatrols.push({
        id: `ally-${Date.now()}-${i}`,
        callsign: `Союзник-${i + 1}`,
        rig,
        pos: new THREE.Vector3(sx, sy, sz),
        vel: new THREE.Vector3(),
        yaw: 0,
        hp: 120,
        maxHp: 120,
        phase: Math.random() * 6,
        fireCooldown: 0.5,
        muzzleTimer: 0,
        targetX: targetX + (Math.random() - 0.5) * 14,
        targetZ: targetZ + (Math.random() - 0.5) * 14,
        path: [],
        pathIndex: 0,
        repathTimer: i * 0.2,
        dead: false,
        deathTimer: 0,
        ragdoll: null,
      });
    }
  }

  private setupGameModeEntities(): void {
    const mode = this.gameMode;
    if (mode === 'freeroam') {
      this.spawnAllyPatrols(3, this.playerPos.x + 12, this.playerPos.z + 18, 0, 12);
      this.spawnEnemyWave({ count: 6, centerX: -18, centerZ: -12, spread: 34, includeDrone: true });
      this.spawnEnemyWave({ count: 6, centerX: 16, centerZ: 46, spread: 36, includeMarksman: true });
    } else if (mode === 'skirmish') {
      this.capturePoints = [
        { id: 'cp-a', label: 'Рубеж А (Юг)', x: -12, z: -26, radius: 14, progress: 0, captured: false },
        { id: 'cp-b', label: 'Рубеж Б (Центр)', x: 8, z: 18, radius: 14, progress: 0, captured: false },
        { id: 'cp-c', label: 'Рубеж В (Север)', x: -4, z: 66, radius: 14, progress: 0, captured: false },
      ];
      this.spawnAllyPatrols(4, this.playerPos.x + 8, this.playerPos.z + 14, -12, -26);
      this.spawnEnemyWave({ count: 6, centerX: -12, centerZ: -26, spread: 24 });
      this.spawnEnemyWave({ count: 6, centerX: 8, centerZ: 18, spread: 24, includeDrone: true });
      this.spawnEnemyWave({ count: 6, centerX: -4, centerZ: 66, spread: 26, includeMarksman: true });
    } else if (mode === 'defense') {
      this.baseHp = 1000;
      this.defenseWave = 1;
      this.defenseWaveDelay = 2;
      this.spawnAllyPatrols(3, 0, 14, 0, 26);
      this.spawnEnemyWave({ count: 5, centerX: 0, centerZ: 68, spread: 32, includeDrone: true });
    } else if (mode === 'convoy_escort') {
      const startZ = -86;
      const startX = roadCenterX(startZ, this.mission.mapId);
      this.convoyVehicle = this.spawnVehicleAt('truck', startX, startZ, 0, true);
      this.convoyHp = 1000;
      this.convoyProgress = 0;
      this.convoyAmbushStage = 0;
      this.spawnEnemyWave({ count: 5, centerX: roadCenterX(-30, this.mission.mapId), centerZ: -30, spread: 26 });
    } else if (mode === 'search_rescue') {
      this.spawnSurvivorNpc('surv-1', 'Специалист «Альфа»', -28, -22);
      this.spawnSurvivorNpc('surv-2', 'Штурман «Бета»', 28, 16);
      this.spawnSurvivorNpc('surv-3', 'Инженер «Гамма»', -18, 56);
      this.spawnEnemyWave({ count: 6, centerX: -24, centerZ: -16, spread: 26 });
      this.spawnEnemyWave({ count: 6, centerX: 22, centerZ: 22, spread: 28, includeDrone: true });
    } else if (mode === 'survival') {
      this.survivalWave = 1;
      this.modeScore = 0;
      this.spawnEnemyWave({ count: 5, centerX: 0, centerZ: 24, spread: 42 });
    } else if (mode === 'training') {
      const targetCoords = [
        { x: -16, z: -68 },
        { x: -10, z: -60 },
        { x: -4, z: -52 },
        { x: 4, z: -52 },
        { x: 10, z: -60 },
        { x: 16, z: -68 },
      ];
      targetCoords.forEach((tc, idx) => {
        const st = createSteelTargetMesh();
        const ty = walkableHeightAt(tc.x, tc.z, 20, this.collisions).y;
        st.root.position.set(tc.x, ty, tc.z);
        this.scene.add(st.root);
        this.steelTargets.push({
          id: `target-${idx}`,
          root: st.root,
          plate: st.plate,
          pos: new THREE.Vector3(tc.x, ty, tc.z),
          downTimer: 0,
        });
      });
    }
  }

  private activateStage(idx: number): void {
    this.stageIndex = idx;
    this.stageHoldTimer = 0;
    const stage = this.mission.stages[idx];
    if (!stage) return;

    if (this.gameMode === 'campaign') {
      stage.radioOnStart.forEach((msg, i) => {
        this.pushRadio(msg.sender, msg.role, msg.text, i === 0 ? 'command' : 'normal');
      });

      if (stage.spawnWave) {
        this.spawnEnemyWave(stage.spawnWave);
      }

      if (
        this.mission.choicePoint &&
        !this.choiceTriggered &&
        this.mission.choicePoint.triggerStageIndex === idx
      ) {
        this.choiceTriggered = true;
        this.activeChoice = this.mission.choicePoint.choice;
        this.pushRadio(
          this.activeChoice.speaker,
          'Выбор тактики',
          `${this.activeChoice.prompt} [F7] / [F8]`,
          'command'
        );
      }
    } else if (this.gameMode === 'multi_stage') {
      stage.radioOnStart.forEach((msg, i) => {
        this.pushRadio(msg.sender, msg.role, msg.text, i === 0 ? 'command' : 'normal');
      });
      if (stage.spawnWave) {
        this.spawnEnemyWave(stage.spawnWave);
      }
    } else if (idx === 0) {
      this.pushRadio('Ворон', 'Командир', `Начинаем режим: ${this.mission.title}. Всем подразделениям к бою!`, 'command');
    }
  }

  public resolveChoice(choiceId: string, optionId: string, label: string): void {
    this.choiceMade = { choiceId, optionId, label };
    this.activeChoice = null;
    this.pushRadio('Ворон', 'Командир', `Приказ принят: ${label}.`, 'command');
    const stage = this.mission.stages[this.stageIndex];
    const tx = stage?.targetX ?? this.playerPos.x;
    const tz = stage?.targetZ ?? this.playerPos.z + 30;

    if (optionId === 'artillery_strike') {
      const ty = walkableHeightAt(tx, tz, 40, this.collisions).y;
      this.triggerExplosion(new THREE.Vector3(tx, ty + 0.5, tz), 15, 95, false);
      this.triggerExplosion(new THREE.Vector3(tx + 8, ty + 0.5, tz - 6), 12, 85, false);
      this.enemies.forEach((e) => {
        if (!e.dead && Math.hypot(e.pos.x - tx, e.pos.z - tz) < 42) {
          e.hp *= 0.52;
        }
      });
      this.spawnEnemyWave({ count: 2, centerX: tx, centerZ: tz + 16, spread: 16, includeFpv: true });
    } else if (optionId === 'recon_flank') {
      this.rifleReserve += 90;
      this.grenadeCount = Math.min(5, this.grenadeCount + 2);
      this.spawnAllyPatrols(2, this.playerPos.x - 10, this.playerPos.z + 6, tx, tz);
    } else if (optionId === 'blackout_plant') {
      this.enemyDrones.forEach((d) => {
        if (!d.dead && !d.isFpv) {
          d.dead = true;
          this.scene.remove(d.model.root);
        }
      });
      this.xpEarnedSession += 90;
    } else if (optionId === 'hack_gateway') {
      this.droneBattery = 100;
      this.fpvCooldown = 0;
      this.enemies.forEach((e) => {
        if (!e.dead) e.spottedTimer = Math.max(e.spottedTimer, 22);
      });
    } else if (optionId === 'save_spotter') {
      this.hp = Math.min(this.maxHp, this.hp + 40);
      this.squad.forEach((s) => {
        if (s.state !== 'DOWNED') s.hp = s.maxHp;
      });
      this.spawnAllyPatrols(2, this.playerPos.x + 8, this.playerPos.z + 4, tx, tz);
    } else if (optionId === 'crush_mortar') {
      this.armor = this.maxArmor;
      this.xpEarnedSession += 150;
      const ty = walkableHeightAt(tx, tz, 40, this.collisions).y;
      this.triggerExplosion(new THREE.Vector3(tx, ty + 0.5, tz), 14, 110, false);
    } else {
      this.xpEarnedSession += 60;
    }
  }

  private buildCompletionStats(xpBonus = 0): OperationCompletionStats {
    return {
      mode: this.gameMode,
      mapId: this.mission.mapId,
      missionIndex: this.mission.index,
      title: this.mission.title,
      time: this.missionTimer,
      kills: this.kills,
      headshots: this.headshots,
      dronesDestroyed: this.dronesDestroyed,
      jammersDisabled: this.jammersDisabled,
      vehiclesDrivenMeters: Math.round(this.vehiclesDrivenMeters),
      survivorsRescued: this.survivorsRescued,
      xpBonus: this.xpEarnedSession + xpBonus,
      sideObjectiveDone: this.sideObjectiveDone,
      choiceMade: this.choiceMade,
    };
  }

  private completeOperation(xpBonus = 0): void {
    if (this.missionEnded) return;
    this.missionEnded = true;
    this.audio.updateVehicleAudio(null, 0);
    if (document.pointerLockElement) document.exitPointerLock();
    this.callbacks.onMissionComplete(this.buildCompletionStats(xpBonus));
  }

  private enterVehicle(v: VehicleActor): void {
    if (v.hp <= 0 || this.missionEnded) return;
    this.activeVehicle = v;
    this.cameraMode = 'vehicle';
    this.isAiming = false;
    this.isReloading = false;
    this.fpRig.root.visible = false;
    this.reconDroneModel.root.visible = false;
    this.fpvDroneModel.root.visible = false;
    this.playerYaw = v.yaw + Math.PI;
    this.playerPitch = v.spec.isAircraft ? 0.14 : 0.08;
    this.pushRadio(
      'Ворон',
      'Командир',
      `${v.spec.name}: управление [W/A/S/D]${v.spec.isAircraft ? ', [Пробел]/[Ctrl] — высота' : ''}${v.spec.hasTurret ? ', [ЛКМ] — автопушка 30мм' : ''}. Выход — [E].`,
      'command'
    );
  }

  private exitVehicle(): void {
    const v = this.activeVehicle;
    if (!v) return;
    const sideOffset = v.kind === 'heli' ? 3.8 : 2.7;
    const ex = v.pos.x - Math.cos(v.yaw) * sideOffset;
    const ez = v.pos.z + Math.sin(v.yaw) * sideOffset;
    this.playerPos.set(ex, walkableHeightAt(ex, ez, v.pos.y + 4, this.collisions).y, ez);
    resolveCharacterCollisions(this.playerPos, 0.56, this.collisions);
    this.playerVel.set(0, 0, 0);
    this.activeVehicle = null;
    this.cameraMode = 'fps';
    this.fpRig.root.visible = true;
    this.audio.updateVehicleAudio(null, 0);
    this.audio.playToggleClick();
  }

  private fireVehicleAutocannon(): void {
    const v = this.activeVehicle;
    if (!v || !v.spec.hasTurret || v.fireCooldown > 0) return;
    v.fireCooldown = 0.24;
    this.audio.playAutocannon(v.pos);
    this.shakeIntensity = Math.min(1.0, this.shakeIntensity + 0.22);

    if (v.model.muzzlePoint) {
      v.model.muzzlePoint.getWorldPosition(_v2);
    } else {
      _v2.copy(v.pos).add(new THREE.Vector3(0, 2.3, 0));
    }
    this.camera.getWorldDirection(_v1).normalize();

    this.spawnTracer(_v2, _v1, 185, true, 90);
    _raycaster.set(this.camera.position, _v1);
    _raycaster.far = 240;

    let hitPos: THREE.Vector3 | null = null;
    let bestD = Infinity;

    const flyingHit = this.interactiveWorld.tryHitFlyingObject(_raycaster, 95);
    if (flyingHit.hit && flyingHit.actor) {
      this.hitMarkerTimer = 0.16;
      this.headshotMarker = false;
      this.audio.playHitMarker(false);
      if (flyingHit.downed) {
        this.dronesDestroyed++;
        this.xpEarnedSession += 45;
      }
      return;
    }

    for (let i = 0; i < this.enemyDrones.length; i++) {
      const ed = this.enemyDrones[i];
      if (ed.dead) continue;
      const hits = _raycaster.intersectObject(ed.model.root, true);
      if (hits.length > 0 && hits[0].distance < bestD) {
        bestD = hits[0].distance;
        hitPos = hits[0].point.clone();
      }
    }
    for (let i = 0; i < this.enemies.length; i++) {
      const en = this.enemies[i];
      if (en.dead) continue;
      const hits = _raycaster.intersectObjects(en.rig.hitMeshes, false);
      if (hits.length > 0 && hits[0].distance < bestD) {
        bestD = hits[0].distance;
        hitPos = hits[0].point.clone();
      }
    }
    const wallHits = _raycaster.intersectObjects(this.getOccTargets(), false);
    if (wallHits.length > 0 && wallHits[0].distance < bestD) {
      hitPos = wallHits[0].point.clone();
    }

    if (hitPos) {
      this.triggerExplosion(hitPos, 5.2, 85, false);
      this.hitMarkerTimer = 0.16;
    }
  }

  private spawnEnemyWave(
    wave: NonNullable<MissionDefinition['stages'][number]['spawnWave']>
  ): void {
    const diffMult =
      this.settings.difficulty === 'recruit'
        ? 0.78
        : this.settings.difficulty === 'veteran'
        ? 1.32
        : 1.0;

    for (let i = 0; i < wave.count; i++) {
      const angle = (i / wave.count) * Math.PI * 2 + Math.random() * 0.6;
      const dist = 6 + Math.random() * wave.spread;
      const ex = THREE.MathUtils.clamp(
        wave.centerX + Math.cos(angle) * dist,
        PLAYABLE_BOUNDS.minX + 10,
        PLAYABLE_BOUNDS.maxX - 10
      );
      const ez = THREE.MathUtils.clamp(
        wave.centerZ + Math.sin(angle) * dist,
        PLAYABLE_BOUNDS.minZ + 10,
        PLAYABLE_BOUNDS.maxZ - 10
      );
      const ey = walkableHeightAt(ex, ez, 40, this.collisions).y;

      const archetype: EnemyActor['archetype'] =
        wave.includeMarksman && i === 0
          ? 'marksman'
          : i % 2 === 0
          ? 'assault'
          : 'patrol';
      const variantSeed = Math.floor(Math.random() * 1000000) + i * 7919 + Math.round(Math.abs(ex + ez) * 11);
      const rig = createSoldierRig(false, 0x4a4035, 0x5b3a34, this.textures, archetype, {
        mapId: this.mission.mapId,
        variantSeed,
      });
      rig.root.position.set(ex, ey, ez);
      this.scene.add(rig.root);

      const maxHp = Math.round((archetype === 'assault' ? 115 : 90) * diffMult);
      this.enemies.push({
        id: `en-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        archetype,
        rig,
        pos: new THREE.Vector3(ex, ey, ez),
        vel: new THREE.Vector3(),
        yaw: Math.random() * Math.PI * 2,
        hp: maxHp,
        maxHp,
        alerted: false,
        alertTimer: 0,
        spottedTimer: 0,
        fireCooldown: 0.7 + Math.random() * 1.1,
        burstLeft: 0,
        burstsFired: 0,
        reloadTimer: 0,
        muzzleTimer: 0,
        flinchTimer: 0,
        coverTimer: 0,
        coverSpot: null,
        flankSide: i % 3 === 0 ? -1 : i % 3 === 1 ? 1 : 0,
        phase: Math.random() * 6,
        patrolAnchor: new THREE.Vector3(ex, ey, ez),
        patrolTarget: new THREE.Vector3(
          ex + (Math.random() - 0.5) * 22,
          ey,
          ez + (Math.random() - 0.5) * 22
        ),
        path: [],
        pathIndex: 0,
        repathTimer: Math.random() * 0.5,
        scanYaw: 0,
        dead: false,
        deathTimer: 0,
        ragdoll: null,
      });
    }

    if (wave.includeDrone) {
      const dModel = createDroneModel(true, false);
      const dx = wave.centerX;
      const dz = wave.centerZ;
      const dy = groundHeightAt(dx, dz) + 19;
      dModel.root.position.set(dx, dy, dz);
      this.scene.add(dModel.root);
      this.enemyDrones.push({
        id: `edrone-${Date.now()}-${Math.random()}`,
        isFpv: false,
        model: dModel,
        pos: new THREE.Vector3(dx, dy, dz),
        vel: new THREE.Vector3(),
        hp: 45,
        orbitAngle: Math.random() * Math.PI * 2,
        orbitCenter: new THREE.Vector3(dx, dy, dz),
        spottedTimer: 0,
        dead: false,
      });
    }

    if (wave.includeFpv) {
      const fModel = createDroneModel(true, true);
      const fx = wave.centerX + (Math.random() - 0.5) * 20;
      const fz = wave.centerZ + 18;
      const fy = groundHeightAt(fx, fz) + 14;
      fModel.root.position.set(fx, fy, fz);
      this.scene.add(fModel.root);
      this.enemyDrones.push({
        id: `efpv-${Date.now()}-${Math.random()}`,
        isFpv: true,
        model: fModel,
        pos: new THREE.Vector3(fx, fy, fz),
        vel: new THREE.Vector3(),
        hp: 32,
        orbitAngle: 0,
        orbitCenter: new THREE.Vector3(fx, fy, fz),
        spottedTimer: 4,
        dead: false,
      });
      this.pushRadio(
        'Искра',
        'Оператор БПЛА',
        'ВНИМАНИЕ! В воздухе вражеский ударный FPV-дрон! Сбивайте на подлёте!',
        'alert'
      );
    }
  }

  public pushRadio(
    sender: string,
    role: string,
    text: string,
    priority: RadioMessage['priority'] = 'normal'
  ): void {
    const ew = this.computeEwInterference(this.playerPos).ew;
    const corrupted = ew > 0.55;
    let finalText = text;
    if (corrupted) {
      finalText = text
        .split(' ')
        .map((w, idx) => (idx % 4 === 2 ? '[ПОМЕХА]' : w))
        .join(' ');
    }
    this.radioLog = [
      {
        id: `${Date.now()}-${Math.random()}`,
        sender,
        role,
        text: finalText,
        timestamp: this.missionTimer,
        priority,
        corrupted,
      },
      ...this.radioLog.slice(0, 6),
    ];
    this.audio.playRadioSquelch(corrupted);
  }

  public setSquadCommand(cmd: SquadCommandType, customPoint?: { x: number; z: number }): void {
    this.squadCommand = cmd;
    if (cmd === 'move_to_point') {
      if (customPoint) {
        this.squadWaypoint = { x: customPoint.x, z: customPoint.z };
      } else {
        _v1.set(0, 0, -1).applyEuler(new THREE.Euler(this.playerPitch, this.playerYaw, 0, 'YXZ'));
        _raycaster.set(this.camera.position, _v1);
        const hits = this.terrainMesh ? _raycaster.intersectObject(this.terrainMesh, false) : [];
        if (hits.length > 0 && hits[0].distance < 110) {
          this.squadWaypoint = { x: hits[0].point.x, z: hits[0].point.z };
        } else {
          this.squadWaypoint = {
            x: this.playerPos.x + _v1.x * 24,
            z: this.playerPos.z + _v1.z * 24,
          };
        }
      }
      this.pushRadio(
        'Ворон',
        'Командир',
        'Принято! Отряд выдвигается к указанной тактической точке.',
        'command'
      );
    } else if (cmd === 'follow') {
      this.squadWaypoint = null;
      this.pushRadio('Ворон', 'Командир', 'Понял, следуем за вами в боевом порядке.', 'command');
    } else if (cmd === 'hold') {
      this.pushRadio('Молот', 'Штурмовик', 'Принято, занимаем укрытия и держим сектор.', 'command');
    } else if (cmd === 'regroup') {
      this.squadWaypoint = null;
      this.pushRadio('Ворон', 'Командир', 'Всему отряду — плотный сбор вокруг командира!', 'command');
    } else if (cmd === 'return_to_player') {
      this.squadWaypoint = null;
      this.pushRadio('Сокол', 'Разведчик', 'Возвращаемся к вам, прикрывайте отход!', 'command');
    } else if (cmd === 'report') {
      const aliveEnemies = this.enemies.filter((e) => !e.dead).length;
      const downedCount = this.squad.filter((s) => s.state === 'DOWNED').length;
      const activeDrones = this.enemyDrones.filter((d) => !d.dead).length;
      this.pushRadio(
        'Ворон',
        'Командир',
        `Доклад: в строю ${5 - downedCount}/5. В секторе целей: ${aliveEnemies}, дронов противника: ${activeDrones}.`,
        'command'
      );
    }
  }

  public toggleReconDrone(): void {
    if (this.missionEnded || this.paused) return;
    if (this.cameraMode === 'recon_drone') {
      this.cameraMode = 'fps';
      this.reconDroneModel.root.visible = false;
      this.fpRig.root.visible = true;
      this.pushRadio('Искра', 'Оператор БПЛА', 'Разведдрон возвращён, батарея на подзарядке.');
      return;
    }

    if (this.droneBattery < 12) {
      this.pushRadio('Искра', 'Оператор БПЛА', 'Батарея разведдрона критически разряжена.', 'alert');
      return;
    }

    const ew = this.computeEwInterference(this.playerPos).ew;
    if (ew > 0.85) {
      this.pushRadio(
        'Искра',
        'Оператор БПЛА',
        'Запуск невозможен — зона плотного подавления РЭБ! Отключите или покиньте зону.',
        'alert'
      );
      return;
    }

    this.cameraMode = 'recon_drone';
    this.reconDronePos.set(this.playerPos.x, this.playerPos.y + 8, this.playerPos.z);
    this.reconDroneVel.set(0, 0, 0);
    this.reconDroneYaw = this.playerYaw;
    this.reconDronePitch = -0.38;
    this.reconDroneZoom = 1;
    this.droneCriticalLossTimer = 0;
    this.reconDroneModel.root.visible = true;
    this.fpRig.root.visible = false;
    this.pushRadio(
      'Искра',
      'Оператор БПЛА',
      'Разведдрон в воздухе. [ЛКМ] — поставить метку отряду, [ПКМ] — зум.'
    );
  }

  public launchFpvDrone(): void {
    if (this.missionEnded || this.paused) return;
    if (this.fpvCooldown > 0) {
      this.pushRadio(
        'Искра',
        'Оператор БПЛА',
        `FPV-борт ещё готовится к запуску (${Math.ceil(this.fpvCooldown)}с).`
      );
      return;
    }
    this.cameraMode = 'fpv_drone';
    this.fpvDronePos.set(this.playerPos.x, this.playerPos.y + 3.2, this.playerPos.z);
    this.fpvDroneYaw = this.playerYaw;
    this.fpvDronePitch = Math.max(-0.3, Math.min(0.2, this.playerPitch));
    this.fpvDroneModel.root.visible = true;
    this.reconDroneModel.root.visible = false;
    this.fpRig.root.visible = false;
    this.pushRadio('Искра', 'Оператор БПЛА', 'Ударный FPV-дрон запущен! Наводите на цель [ЛКМ — подрыв].');
  }

  private detonateFpvDrone(): void {
    const pos = this.fpvDronePos.clone();
    this.triggerExplosion(pos, 12.0, 175, true);
    this.fpvDroneModel.root.visible = false;
    this.fpvCooldown = this.fpvMaxCooldown;
    this.cameraMode = 'fps';
    this.fpRig.root.visible = true;
  }

  private throwGrenade(): void {
    if (this.cameraMode !== 'fps' || this.grenadeCount <= 0 || this.grenadeThrowTimer > 0) return;
    this.grenadeCount--;
    this.grenadeThrowTimer = 0.45;
    this.isAiming = false;
    this.fpRig.grenadeGroup.visible = true;

    _v1.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const origin = this.camera.position.clone().addScaledVector(_v1, 0.7);
    const mesh = new THREE.Mesh(this.grenadeGeo, this.grenadeMat);
    mesh.position.copy(origin);
    this.scene.add(mesh);

    this.grenades.push({
      mesh,
      pos: origin,
      vel: _v1.clone().multiplyScalar(17.5).add(new THREE.Vector3(0, 4.2, 0)),
      fuse: 2.1,
    });
    this.audio.playPickup();
  }

  private useMedkit(): void {
    if (this.medkitCount <= 0 || this.hp >= this.maxHp) return;
    this.medkitCount--;
    const healAmt = this.activeLoadout.gadget === 'field_medkit' ? 85 : 55;
    this.hp = Math.min(this.maxHp, this.hp + healAmt);
    this.medkitAnimTimer = 0.9;
    this.isAiming = false;
    this.fpRig.medkitGroup.visible = true;
    this.audio.playPickup();
    this.pushRadio('Док', 'Медик', `Перевязка выполнена (+${healAmt} HP), боец в норме.`);
  }

  private spawnDebrisBurst(
    pos: THREE.Vector3,
    kind: 'wood' | 'metal' | 'glass',
    count: number
  ): void {
    const geo =
      kind === 'wood'
        ? this.woodShardGeo
        : kind === 'glass'
        ? this.glassShardGeo
        : this.metalShardGeo;
    const mat =
      kind === 'wood'
        ? this.woodShardMat
        : kind === 'glass'
        ? this.glassShardMat
        : this.metalShardMat;
    for (let i = 0; i < count; i++) {
      if (this.debris.length > 72) {
        const old = this.debris.shift()!;
        this.scene.remove(old.mesh);
      }
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = kind !== 'glass';
      const p = pos
        .clone()
        .add(new THREE.Vector3((Math.random() - 0.5) * 0.45, 0.25, (Math.random() - 0.5) * 0.45));
      mesh.position.copy(p);
      this.scene.add(mesh);
      const ang = Math.random() * Math.PI * 2;
      const spd = (kind === 'glass' ? 2.2 : 3.2) + Math.random() * 5.8;
      this.debris.push({
        mesh,
        pos: p,
        vel: new THREE.Vector3(
          Math.cos(ang) * spd,
          (kind === 'glass' ? 2.2 : 4.2) + Math.random() * 4.2,
          Math.sin(ang) * spd
        ),
        rotVel: new THREE.Vector3(
          (Math.random() - 0.5) * 16,
          (Math.random() - 0.5) * 16,
          (Math.random() - 0.5) * 16
        ),
        radius: 0.14,
        life: 0,
        maxLife: 4.5 + Math.random() * 2.0,
      });
    }
  }

  private damageDestructible(dIdx: number, dmg: number): void {
    const d = this.collisions.destructibles[dIdx];
    if (!d || d.destroyed) return;
    d.hp -= dmg;
    if (d.kind === 'barrel') {
      this.audio.playMetalHit(d.pos);
    }

    if (d.hp <= 0) {
      d.destroyed = true;
      d.mesh.visible = false;
      this.interactiveWorld.recordDestructibleDestroyed(d.id);
      if (this.isMultiplayer && this.mpClient) {
        this.mpClient.sendEnvPropDestroyed(d.id);
      }

      if (d.kind === 'crate') {
        if (d.colliderIndex !== undefined) {
          this.navGrid.markBox(this.collisions.boxes[d.colliderIndex], 0);
          this.collisions.boxes[d.colliderIndex].maxY = -100;
        }
        this.audio.playWoodBreak(d.pos);
        this.spawnDebrisBurst(d.pos, 'wood', 9);
        const dropType = dIdx % 2 === 0 ? 'ammo' : 'medkit';
        this.spawnPickupAt(`drop-${d.id}-${Date.now()}`, dropType, d.pos.x, d.pos.z);
      } else if (d.kind === 'barricade') {
        if (d.colliderIndex !== undefined) {
          this.navGrid.markBox(this.collisions.boxes[d.colliderIndex], 0);
          this.collisions.boxes[d.colliderIndex].maxY = -100;
        }
        this.audio.playWoodBreak(d.pos);
        this.spawnDebrisBurst(d.pos, 'wood', 11);
      } else if (d.kind === 'glass') {
        this.audio.playGlassBreak(d.pos);
        this.spawnDebrisBurst(d.pos, 'glass', 12);
      } else if (d.kind === 'barrel') {
        for (let i = 0; i < this.collisions.cylinders.length; i++) {
          const cy = this.collisions.cylinders[i];
          if (Math.hypot(cy.x - d.pos.x, cy.z - d.pos.z) < 0.25) {
            cy.radius = 0;
            break;
          }
        }
        this.spawnDebrisBurst(d.pos, 'metal', 7);
        this.triggerExplosion(d.pos.clone(), 9.2, 130, true);
      }
    }
  }

  private triggerExplosion(
    pos: THREE.Vector3,
    radius: number,
    damage: number,
    canDisableEw = false,
    syncCraterToNet = true
  ): void {
    this.audio.playExplosion(pos, false);
    this.interactiveWorld.spawnExplosionCraterAndMarks(
      pos,
      radius,
      this.collisions,
      this.terrainMesh,
      this.isMultiplayer && syncCraterToNet
    );

    const playerDist = this.playerPos.distanceTo(pos);
    if (playerDist < 52) {
      const trauma = Math.pow(1 - playerDist / 52, 1.45) * (radius / 10);
      this.shakeIntensity = Math.min(1.4, this.shakeIntensity + trauma * 0.92);
    }

    const gy = walkableHeightAt(pos.x, pos.z, pos.y + 1, this.collisions).y;
    const scorch = this.interactiveWorld.createGroundBlastDecalMesh(
      pos.x,
      gy,
      pos.z,
      radius * 0.94,
      0.94
    );
    this.scene.add(scorch);
    this.scorches.push(scorch);
    if (this.scorches.length > 36) {
      const old = this.scorches.shift()!;
      this.scene.remove(old);
      old.geometry.dispose();
    }

    this.vfxPools.spawnExplosionBurst(pos, gy, radius);

    // Radial damage to enemies with blast vector impulse for ragdolls
    this.enemies.forEach((e) => {
      if (e.dead) return;
      const d = e.pos.distanceTo(pos);
      if (d < radius) {
        const blastDir = e.pos.clone().sub(pos).normalize();
        blastDir.y += 0.45;
        blastDir.normalize();
        this.damageEnemy(e, damage * (1 - d / radius), true, blastDir, false);
      }
    });

    // Chain-react destructibles (crates shatter, nearby barrels explode)
    for (let i = 0; i < this.collisions.destructibles.length; i++) {
      const prop = this.collisions.destructibles[i];
      if (prop.destroyed) continue;
      const d = prop.pos.distanceTo(pos);
      if (d < radius * 1.05) {
        this.damageDestructible(i, damage * (1 - d / (radius * 1.05)));
      }
    }

    this.enemyDrones.forEach((ed) => {
      if (ed.dead) return;
      if (ed.pos.distanceTo(pos) < radius) {
        ed.hp = 0;
        ed.dead = true;
        this.scene.remove(ed.model.root);
        this.dronesDestroyed++;
      }
    });

    if (canDisableEw) {
      this.ewZones.forEach((ez) => {
        if (!ez.disabled && Math.hypot(ez.x - pos.x, ez.z - pos.z) < radius * 0.85) {
          this.disableJammer(ez);
        }
      });
    }

    if (playerDist < radius * 0.75) {
      this.applyPlayerDamage(damage * 0.55 * (1 - playerDist / (radius * 0.75)), pos);
    }
  }

  private disableJammer(ez: EwZoneRuntime): void {
    if (ez.disabled) return;
    ez.disabled = true;
    this.jammersDisabled++;
    this.xpEarnedSession += 45;
    if (this.gameMode === 'survival') this.modeScore += 200;
    const node = this.jammerNodes.get(ez.id);
    if (node) {
      const beacon = node.getObjectByName('beacon') as THREE.Mesh | undefined;
      if (beacon) (beacon.material as THREE.MeshBasicMaterial).color.setHex(0x3a3a3a);
      const ring = node.getObjectByName('waveRing') as THREE.Mesh | undefined;
      if (ring) ring.visible = false;
    }
    this.pushRadio(
      'Искра',
      'Оператор БПЛА',
      `Станция «${ez.label}» отключена! Помехи в секторе сняты.`,
      'command'
    );
    this.audio.playPickup();
  }

  public setSettings(next: GameSettings): void {
    const prevQual = this.settings.graphicsQuality;
    this.settings = { ...next };
    this.audio.updateSettings(this.settings);
    this.camera.fov = this.settings.fov;
    this.camera.updateProjectionMatrix();

    if (prevQual !== next.graphicsQuality) {
      this.renderProfile = resolveRenderProfile(
        next.graphicsQuality,
        this.isSoftwareGl,
        this.isMobile
      );
      const profile = this.renderProfile;
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, profile.dprCap));
      this.renderer.shadowMap.enabled = profile.shadowsEnabled;
      this.keyLight.castShadow = profile.shadowsEnabled;
      if (
        this.keyLight.shadow.mapSize.x !== profile.shadowMapSize ||
        this.keyLight.shadow.mapSize.y !== profile.shadowMapSize
      ) {
        this.keyLight.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
        this.keyLight.shadow.map?.dispose();
        this.keyLight.shadow.map = null;
      }
      const d = profile.shadowFrustumHalf;
      this.keyLight.shadow.camera.left = -d;
      this.keyLight.shadow.camera.right = d;
      this.keyLight.shadow.camera.top = d;
      this.keyLight.shadow.camera.bottom = -d;
      this.keyLight.shadow.camera.updateProjectionMatrix();
      this.interactiveWorld?.setShadowCastingAllowed(profile.shadowsEnabled);

      const terrainDetailUniform = (
        this.terrainMesh?.material as THREE.MeshStandardMaterial | undefined
      )?.userData?.terrainDetailUniform as { value: number } | undefined;
      if (terrainDetailUniform) {
        terrainDetailUniform.value = profile.terrainDetailTier;
      }

      this.dustPoints.geometry.setDrawRange(
        0,
        Math.max(40, Math.min(this.dustMaxCount, Math.round(220 * profile.weatherParticleScale)))
      );
      this.rainPoints.geometry.setDrawRange(
        0,
        Math.max(200, Math.min(this.rainMaxCount, Math.round(1350 * profile.weatherParticleScale)))
      );
      this.snowPoints.geometry.setDrawRange(
        0,
        Math.max(200, Math.min(this.snowMaxCount, Math.round(1200 * profile.weatherParticleScale)))
      );

      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      this.configurePostProcessing(w, h);
    } else {
      this.renderer.shadowMap.enabled = this.renderProfile.shadowsEnabled;
      this.keyLight.castShadow = this.renderProfile.shadowsEnabled;
      this.interactiveWorld?.setShadowCastingAllowed(this.renderProfile.shadowsEnabled);
    }
  }

  public setTouchMoveInput(x: number, y: number, sprint = false): void {
    this.touchMoveX = THREE.MathUtils.clamp(x, -1, 1);
    this.touchMoveY = THREE.MathUtils.clamp(y, -1, 1);
    this.touchSprint = sprint;
  }

  public applyTouchLook(dx: number, dy: number): void {
    if (this.paused || this.inputBlocked || this.missionEnded) return;
    const sens = 0.0032 * this.settings.mouseSensitivity * (this.isAiming ? 0.55 : 1);
    this.applyLookDelta(dx * sens, dy * sens);
  }

  public triggerTouchFire(pressed: boolean): void {
    if (this.paused || this.inputBlocked || this.missionEnded) return;
    this.audio.init();
    this.mouseDownLeft = pressed;
    if (pressed) {
      if (this.cameraMode === 'fpv_drone') {
        this.detonateFpvDrone();
      } else if (this.cameraMode === 'recon_drone') {
        this.pingFromReconDrone();
      } else if (this.cameraMode === 'vehicle') {
        this.fireVehicleAutocannon();
      } else if (this.cameraMode === 'fps') {
        this.tryFireWeapon();
      }
    }
  }

  public setTouchAim(aiming: boolean): void {
    this.isAiming = aiming;
  }

  public triggerTouchReload(): void {
    if (!this.paused && !this.inputBlocked && !this.missionEnded) this.startReload();
  }

  public triggerTouchJump(): void {
    if (this.paused || this.inputBlocked || this.missionEnded) return;
    if (this.cameraMode === 'fps' && this.onGround) {
      if (this.stance !== 'stand') this.stance = 'stand';
      else {
        this.playerVel.y = 6.4;
        this.onGround = false;
      }
    }
  }

  public switchWeaponSlot(slot: WeaponSlot): void {
    if (this.paused || this.inputBlocked || this.missionEnded) return;
    if (this.cameraMode === 'fps') {
      this.switchWeapon(slot);
    }
  }

  public triggerTouchAction(
    action:
      | 'interact_down'
      | 'interact_up'
      | 'crouch'
      | 'medkit'
      | 'grenade'
      | 'cycle_weapon'
      | 'recon_drone'
      | 'fpv_drone'
  ): void {
    if (this.paused || this.inputBlocked || this.missionEnded) return;
    this.audio.init();
    if (action === 'interact_down') {
      if (this.cameraMode === 'vehicle') {
        this.exitVehicle();
        this.keys.delete('KeyE');
      } else {
        this.keys.add('KeyE');
      }
    } else if (action === 'interact_up') {
      this.keys.delete('KeyE');
    } else if (action === 'crouch' && this.cameraMode === 'fps') {
      this.stance = this.stance === 'crouch' ? 'stand' : 'crouch';
    } else if (action === 'medkit') {
      this.useMedkit();
    } else if (action === 'grenade') {
      this.throwGrenade();
    } else if (action === 'cycle_weapon' && this.cameraMode === 'fps') {
      const order: WeaponSlot[] = ['rifle', 'pistol', 'tablet', 'shovel', 'builder'];
      const curIdx = order.indexOf(this.weaponSlot);
      const nextSlot = order[(curIdx + 1) % order.length];
      this.switchWeapon(nextSlot);
    } else if (action === 'recon_drone' && this.cameraMode !== 'vehicle') {
      this.toggleReconDrone();
    } else if (action === 'fpv_drone' && this.cameraMode !== 'vehicle') {
      this.launchFpvDrone();
    }
  }

  public selectShovelSoil(soil: SoilType): void {
    this.interactiveWorld.selectShovelSoil(soil);
    this.audio.playToggleClick();
  }

  public selectBuildItem(type: PlaceableObjectType): void {
    this.interactiveWorld.selectBuildItem(type);
    this.audio.playToggleClick();
  }

  public rotateBuildItem(deg = 22.5): void {
    this.interactiveWorld.rotateBuildPreview(deg);
    this.audio.playToggleClick();
  }

  public resetPersistentWorld(): void {
    this.interactiveWorld.resetPersistentWorld(
      this.collisions,
      this.navGrid,
      this.terrainMesh
    );
    if (this.isMultiplayer && this.mpClient) {
      this.mpClient.sendEnvResetWorld();
    }
    this.pushRadio(
      'ШТАБ',
      'Инженеры',
      'Постройки, воронки и изменения ландшафта на секторе сброшены.',
      'command'
    );
  }

  public setPaused(p: boolean): void {
    this.paused = p;
    if (p) {
      this.keys.clear();
      this.mouseDownLeft = false;
      this.isAiming = false;
      if (document.pointerLockElement) {
        document.exitPointerLock();
      }
    }
  }

  public setInputBlocked(blocked: boolean): void {
    this.inputBlocked = blocked;
    if (blocked) {
      this.keys.clear();
      this.mouseDownLeft = false;
      this.isAiming = false;
      if (document.pointerLockElement) {
        document.exitPointerLock();
      }
    }
  }

  public requestPointerLock(): void {
    this.audio.init();
    if (!this.paused && !this.inputBlocked && !this.missionEnded && document.pointerLockElement !== this.renderer.domElement) {
      try {
        this.renderer.domElement.requestPointerLock();
      } catch {
        // Fallback drag look works cleanly
      }
    }
  }

  public resize(): void {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    if (this.composer) {
      this.composer.setSize(width, height);
    }
    if (this.bloomPass) {
      this.bloomPass.setSize(width, height);
    }
  }

  private bindInput(): void {
    const onKeyDown = (e: KeyboardEvent) => {
      const targetEl = e.target as HTMLElement | null;
      const isTyping =
        targetEl instanceof HTMLInputElement || targetEl instanceof HTMLTextAreaElement;
      if (isTyping) {
        if (e.code === 'Escape') {
          if (!this.missionEnded) this.callbacks.onTogglePauseMenu();
        }
        return;
      }

      if (e.code === 'Tab') {
        e.preventDefault();
        if (!this.missionEnded) this.callbacks.onToggleCommandMenu();
        return;
      }
      if (e.code === 'KeyM') {
        e.preventDefault();
        if (!this.missionEnded) this.callbacks.onToggleMapMenu();
        return;
      }
      if (e.code === 'Escape') {
        if (!this.missionEnded) this.callbacks.onTogglePauseMenu();
        return;
      }

      if (this.paused || this.inputBlocked || this.missionEnded) return;
      if (this.isMultiplayer) {
        if (e.code === 'KeyT') {
          e.preventDefault();
          this.callbacks.onToggleChat?.();
          return;
        }
        if (e.code === 'KeyK') {
          e.preventDefault();
          this.callbacks.onToggleVoiceMute?.();
          return;
        }
        if (!this.mpAlive) return;
      }
      this.audio.init();
      this.keys.add(e.code);

      if (e.code === 'KeyL') {
        this.flashlightOn = !this.flashlightOn;
        this.flashlight.intensity = this.flashlightOn ? 8.5 : 0;
        this.audio.playToggleClick();
        return;
      }
      if (e.code === 'KeyN') {
        this.nvgActive = !this.nvgActive;
        this.hemiLight.intensity = this.nvgActive
          ? Math.max(0.95, this.baseHemiIntensity * 2.1)
          : this.baseHemiIntensity;
        this.renderer.toneMappingExposure = this.nvgActive ? 1.72 : 1.12;
        this.audio.playToggleClick();
        return;
      }
      if (e.code === 'F7' && this.activeChoice) {
        this.resolveChoice(
          this.activeChoice.id,
          this.activeChoice.optionA.id,
          this.activeChoice.optionA.label
        );
        return;
      }
      if (e.code === 'F8' && this.activeChoice) {
        this.resolveChoice(
          this.activeChoice.id,
          this.activeChoice.optionB.id,
          this.activeChoice.optionB.label
        );
        return;
      }
      if (e.code === 'KeyE' && this.cameraMode === 'vehicle') {
        this.exitVehicle();
        this.keys.delete('KeyE');
        return;
      }

      if (e.code === 'Digit1' && this.cameraMode === 'fps') this.switchWeapon('rifle');
      else if (e.code === 'Digit2' && this.cameraMode === 'fps') this.switchWeapon('pistol');
      else if (e.code === 'Digit3' && this.cameraMode === 'fps') this.switchWeapon('tablet');
      else if (e.code === 'Digit4' && this.cameraMode === 'fps') this.switchWeapon('shovel');
      else if (e.code === 'Digit5' && this.cameraMode === 'fps') this.switchWeapon('builder');
      else if (e.code === 'KeyX' && this.cameraMode === 'fps') {
        if (this.weaponSlot === 'shovel') {
          const soil = this.interactiveWorld.cycleShovelSoil();
          this.audio.playToggleClick();
          this.pushRadio('Инженер', 'Лопата', `Выбран грунт: ${SOIL_LABELS[soil]}`);
        } else if (this.weaponSlot === 'builder') {
          this.interactiveWorld.cycleBuildItem(1);
          this.audio.playToggleClick();
        }
      } else if (e.code === 'KeyB' && this.cameraMode === 'fps') {
        if (this.weaponSlot === 'shovel') {
          const rad = this.interactiveWorld.toggleShovelRadius();
          this.audio.playToggleClick();
          this.pushRadio('Инженер', 'Лопата', `Радиус выемки грунта: ${rad.toFixed(1)} м`);
        } else if (this.activeLoadout.primary !== 'svd') {
          this.fireMode = this.fireMode === 'auto' ? 'single' : 'auto';
          this.audio.playReload();
        }
      } else if (e.code === 'KeyF' && this.cameraMode === 'fps') {
        this.interactiveWorld.grabOrMoveNearestObject(
          this.playerPos,
          this.collisions,
          this.navGrid
        );
      } else if ((e.code === 'KeyU' || e.code === 'Delete') && this.cameraMode === 'fps') {
        this.interactiveWorld.removeNearestPlacedObject(
          this.playerPos,
          this.collisions,
          this.navGrid
        );
      } else if (e.code === 'KeyV') this.throwGrenade();
      else if (e.code === 'KeyH') this.useMedkit();
      else if (e.code === 'KeyR') {
        if (
          this.cameraMode === 'fps' &&
          (this.weaponSlot === 'builder' || this.interactiveWorld.carryingPlacedId)
        ) {
          this.interactiveWorld.rotateBuildPreview(22.5);
          this.audio.playToggleClick();
        } else {
          this.startReload();
        }
      } else if (e.code === 'KeyI') this.startInspect();
      else if (e.code === 'KeyQ' && this.cameraMode !== 'vehicle') this.toggleReconDrone();
      else if (e.code === 'KeyG' && this.cameraMode !== 'vehicle') this.launchFpvDrone();
      else if ((e.code === 'KeyC' || e.code === 'ControlLeft') && this.cameraMode === 'fps') {
        this.stance = this.stance === 'crouch' ? 'stand' : 'crouch';
      } else if (e.code === 'KeyZ' && this.cameraMode === 'fps') {
        this.stance = this.stance === 'prone' ? 'stand' : 'prone';
      } else if (e.code === 'Space' && this.cameraMode === 'fps' && this.onGround) {
        if (this.stance !== 'stand') {
          this.stance = 'stand';
        } else {
          this.playerVel.y = 6.4;
          this.onGround = false;
        }
      } else if (e.code === 'Space' && this.cameraMode === 'fpv_drone') {
        this.detonateFpvDrone();
      } else if (e.code === 'F1') this.setSquadCommand('follow');
      else if (e.code === 'F2') this.setSquadCommand('hold');
      else if (e.code === 'F3') this.setSquadCommand('regroup');
      else if (e.code === 'F4') this.setSquadCommand('move_to_point');
      else if (e.code === 'F5') this.setSquadCommand('report');
      else if (e.code === 'F6') this.setSquadCommand('return_to_player');
    };

    const onKeyUp = (e: KeyboardEvent) => {
      this.keys.delete(e.code);
    };

    const onMouseMove = (e: MouseEvent) => {
      if (this.paused || this.inputBlocked || this.missionEnded) return;
      const sens = 0.0021 * this.settings.mouseSensitivity * (this.isAiming ? 0.55 : 1);
      if (this.pointerLocked) {
        this.applyLookDelta(e.movementX * sens, e.movementY * sens);
      } else if (this.draggingLook) {
        const dx = e.clientX - this.lastPointerX;
        const dy = e.clientY - this.lastPointerY;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
        this.applyLookDelta(dx * sens * 1.4, dy * sens * 1.4);
      }
    };

    const onMouseDown = (e: MouseEvent) => {
      if (this.paused || this.inputBlocked || this.missionEnded) return;
      if (e.target !== this.renderer.domElement) return;
      this.audio.init();
      if (e.button === 0) {
        this.mouseDownLeft = true;
        this.singleShotLocked = false;
        this.draggingLook = true;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
        if (!this.pointerLocked) this.requestPointerLock();

        if (this.cameraMode === 'fpv_drone') {
          this.detonateFpvDrone();
        } else if (this.cameraMode === 'recon_drone') {
          this.pingFromReconDrone();
        } else if (this.cameraMode === 'vehicle') {
          this.fireVehicleAutocannon();
        } else if (this.cameraMode === 'fps') {
          if (
            this.interactiveWorld.carryingPhysicsPropId ||
            this.interactiveWorld.carryingPlacedId ||
            this.weaponSlot === 'builder'
          ) {
            this.interactiveWorld.placeOrDropObject(
              this.camera,
              this.playerPos,
              this.terrainMesh,
              this.collisions,
              this.navGrid
            );
          } else if (this.weaponSlot === 'shovel') {
            this.interactiveWorld.useShovel(
              'dig',
              this.camera,
              this.terrainMesh,
              this.collisions
            );
          } else {
            this.tryFireWeapon();
            this.singleShotLocked = true;
          }
        }
      } else if (e.button === 2) {
        if (this.cameraMode === 'recon_drone') {
          this.reconDroneZoom = this.reconDroneZoom === 1 ? 2.5 : 1;
        } else if (this.cameraMode === 'fps') {
          if (this.weaponSlot === 'shovel') {
            this.interactiveWorld.useShovel(
              'fill',
              this.camera,
              this.terrainMesh,
              this.collisions
            );
          } else if (
            this.weaponSlot === 'builder' ||
            this.interactiveWorld.carryingPlacedId
          ) {
            this.interactiveWorld.rotateBuildPreview(45);
            this.audio.playToggleClick();
          } else {
            this.isAiming = true;
          }
        }
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (this.paused || this.inputBlocked || this.missionEnded) return;
      if (this.cameraMode === 'fps' && this.weaponSlot === 'builder') {
        if (e.shiftKey) {
          this.interactiveWorld.rotateBuildPreview(e.deltaY > 0 ? 22.5 : -22.5);
        } else {
          this.interactiveWorld.cycleBuildItem(e.deltaY > 0 ? 1 : -1);
        }
        this.audio.playToggleClick();
      }
    };

    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 0) {
        this.mouseDownLeft = false;
        this.singleShotLocked = false;
        this.draggingLook = false;
      } else if (e.button === 2) {
        this.isAiming = false;
      }
    };

    const onPointerLockChange = () => {
      this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    };

    const onContextMenu = (e: MouseEvent) => {
      if (e.target === this.renderer.domElement) e.preventDefault();
    };

    const onResize = () => this.resize();

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('wheel', onWheel, { passive: true });
    document.addEventListener('pointerlockchange', onPointerLockChange);
    window.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('resize', onResize);

    this.cleanupListeners = () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('wheel', onWheel);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      window.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('resize', onResize);
    };
  }

  private cleanupListeners: () => void = () => {};

  private pingFromReconDrone(): void {
    if (!this.terrainMesh) return;
    _v1.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    _raycaster.set(this.camera.position, _v1);
    const hits = _raycaster.intersectObject(this.terrainMesh, false);
    if (hits.length > 0) {
      this.setSquadCommand('move_to_point', {
        x: hits[0].point.x,
        z: hits[0].point.z,
      });
    }
  }

  private applyLookDelta(dx: number, dy: number): void {
    if (this.cameraMode === 'fps') {
      this.playerYaw -= dx;
      this.playerPitch = THREE.MathUtils.clamp(this.playerPitch - dy, -1.35, 1.35);
      this.swayX = THREE.MathUtils.clamp(this.swayX - dx * 2.4, -0.04, 0.04);
      this.swayY = THREE.MathUtils.clamp(this.swayY + dy * 2.4, -0.04, 0.04);
    } else if (this.cameraMode === 'vehicle') {
      this.playerYaw -= dx;
      this.playerPitch = THREE.MathUtils.clamp(this.playerPitch - dy, -0.5, 0.55);
    } else if (this.cameraMode === 'recon_drone') {
      this.reconDroneYaw -= dx;
      this.reconDronePitch = THREE.MathUtils.clamp(this.reconDronePitch - dy, -1.45, 0.15);
    } else if (this.cameraMode === 'fpv_drone') {
      this.fpvDroneYaw -= dx * 1.15;
      this.fpvDronePitch = THREE.MathUtils.clamp(this.fpvDronePitch - dy * 1.15, -1.1, 0.85);
    }
  }

  private switchWeapon(slot: WeaponSlot): void {
    if (this.weaponSlot === slot || this.cameraMode === 'vehicle') return;
    this.weaponSlot = slot;
    this.isReloading = false;
    this.isAiming = false;
    this.inspectTimer = 0;
    this.fpRig.rifleMag.position.set(0, 0, 0);
    this.fpRig.rifleMag.rotation.set(0, 0, 0);
    this.fpRig.rifleGroup.visible = slot === 'rifle';
    this.fpRig.pistolGroup.visible = slot === 'pistol';
    this.fpRig.tabletGroup.visible = slot === 'tablet';
    this.fpRig.shovelGroup.visible = slot === 'shovel';
    this.fpRig.builderGroup.visible = slot === 'builder';
    if (slot === 'tablet' && this.cameraMode === 'fps') {
      this.toggleReconDrone();
    }
  }

  private startInspect(): void {
    if (
      this.cameraMode !== 'fps' ||
      this.weaponSlot === 'tablet' ||
      this.weaponSlot === 'shovel' ||
      this.weaponSlot === 'builder' ||
      this.isReloading ||
      this.isAiming ||
      this.grenadeThrowTimer > 0 ||
      this.medkitAnimTimer > 0 ||
      this.inspectTimer > 0
    ) {
      return;
    }
    this.inspectTimer = this.inspectDuration;
    this.audio.playWeaponInspect();
  }

  private startReload(): void {
    if (
      this.isReloading ||
      this.weaponSlot === 'tablet' ||
      this.weaponSlot === 'shovel' ||
      this.weaponSlot === 'builder'
    ) {
      return;
    }
    const isRifle = this.weaponSlot === 'rifle';
    const primarySpec = PRIMARY_WEAPONS[this.activeLoadout.primary];
    const secondarySpec = SECONDARY_WEAPONS[this.activeLoadout.secondary];
    const mag = isRifle ? this.rifleMag : this.pistolMag;
    const maxMag = isRifle ? primarySpec.magSize : secondarySpec.magSize;
    const reserve = isRifle ? this.rifleReserve : this.pistolReserve;
    if (mag >= maxMag || reserve <= 0) return;

    this.isReloading = true;
    this.inspectTimer = 0;
    this.reloadTotalTime = isRifle ? (primarySpec.id === 'pkp' ? 2.15 : 1.45) : 1.1;
    this.reloadTimer = this.reloadTotalTime;
    this.reloadBoltDone = false;
    this.isAiming = false;
    this.audio.playReload();
  }

  private tryFireWeapon(): void {
    if (
      (this.isMultiplayer && !this.mpAlive) ||
      this.cameraMode !== 'fps' ||
      this.weaponSlot === 'tablet' ||
      this.weaponSlot === 'shovel' ||
      this.weaponSlot === 'builder' ||
      this.isReloading ||
      this.grenadeThrowTimer > 0 ||
      this.medkitAnimTimer > 0
    ) {
      return;
    }
    if (this.fireCooldown > 0) return;
    this.inspectTimer = 0;

    const isRifle = this.weaponSlot === 'rifle';
    const primarySpec = PRIMARY_WEAPONS[this.activeLoadout.primary];
    const secondarySpec = SECONDARY_WEAPONS[this.activeLoadout.secondary];
    const weaponDmg = isRifle ? primarySpec.damage : secondarySpec.damage;
    const weaponRange = isRifle ? primarySpec.range : 140;

    if (isRifle) {
      if (this.rifleMag <= 0) {
        this.startReload();
        return;
      }
      this.rifleMag--;
      const autoCooldown = 60 / primarySpec.rpm;
      this.fireCooldown = this.fireMode === 'auto' ? autoCooldown : Math.max(0.16, autoCooldown);
    } else {
      if (this.pistolMag <= 0) {
        this.startReload();
        return;
      }
      this.pistolMag--;
      this.fireCooldown = 60 / secondarySpec.rpm;
    }

    this.audio.playGunshot(
      isRifle ? primarySpec.id : secondarySpec.id,
      undefined,
      0.95 + Math.random() * 0.1
    );
    this.muzzleFlashTimer = 0.045;
    this.boltKick = 1.0;
    this.fpRig.muzzleFlash.visible = !(isRifle && primarySpec.suppressed);
    this.fpRig.muzzleFlash.rotation.z = Math.random() * Math.PI;
    this.fpRig.muzzleLight.intensity = isRifle && primarySpec.suppressed ? 1.1 : 3.8;

    this.ejectCasing();

    const gadgetRecoilMult = this.activeLoadout.gadget === 'rangefinder' ? 0.82 : 1.0;
    const recoilMult = (this.isAiming ? 0.52 : 1.0) * gadgetRecoilMult;
    const baseRecoil = isRifle ? primarySpec.recoil : secondarySpec.recoil;
    this.recoilPitch += baseRecoil * recoilMult;
    this.recoilYaw += (Math.random() - 0.5) * (baseRecoil * 0.65) * recoilMult;

    const alertDist = isRifle && primarySpec.suppressed ? 18 : 62;
    this.enemies.forEach((e) => {
      if (!e.dead && e.pos.distanceTo(this.playerPos) < alertDist) {
        e.alerted = true;
        e.alertTimer = 15;
      }
    });

    const baseSpread = isRifle ? primarySpec.spread : secondarySpec.spread;
    const spread =
      baseSpread *
      (this.isAiming ? 0.25 : 1.18) *
      (this.stance === 'prone' ? 0.55 : 1) *
      gadgetRecoilMult;
    _v1
      .set((Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread, -1)
      .normalize()
      .applyQuaternion(this.camera.quaternion);

    _v2.copy(this.camera.position).addScaledVector(_v1, 0.72);
    _v2.y -= 0.06;
    this.spawnTracer(_v2, _v1, 155, true, weaponDmg);

    if (this.isMultiplayer && this.mpClient) {
      this.mpClient.sendPlayerFire({
        ox: _v2.x,
        oy: _v2.y,
        oz: _v2.z,
        dx: _v1.x,
        dy: _v1.y,
        dz: _v1.z,
        weaponId: isRifle ? primarySpec.id : secondarySpec.id,
        slot: this.weaponSlot,
      });
    }

    _raycaster.set(this.camera.position, _v1);
    _raycaster.far = weaponRange;

    // 1. Check enemy drones
    for (let i = 0; i < this.enemyDrones.length; i++) {
      const ed = this.enemyDrones[i];
      if (ed.dead) continue;
      const hits = _raycaster.intersectObject(ed.model.root, true);
      if (hits.length > 0) {
        ed.hp -= weaponDmg;
        this.hitMarkerTimer = 0.16;
        this.headshotMarker = false;
        this.audio.playHitMarker(false);
        if (ed.hp <= 0) {
          ed.dead = true;
          this.triggerExplosion(ed.pos.clone(), 4.5, 35, false);
          this.scene.remove(ed.model.root);
          this.dronesDestroyed++;
          this.xpEarnedSession += 28;
          if (this.gameMode === 'survival') this.modeScore += 160;
          this.pushRadio('Сокол', 'Разведчик', 'Вражеский БПЛА сбит!');
        }
        return;
      }
    }

    // 1b. Check interactive flying objects (Geran, Recon Wing, Cargo Glider)
    const flyingHit = this.interactiveWorld.tryHitFlyingObject(_raycaster, weaponDmg);
    if (flyingHit.hit) {
      this.hitMarkerTimer = 0.18;
      this.headshotMarker = false;
      this.audio.playHitMarker(false);
      if (flyingHit.downed) {
        this.dronesDestroyed++;
        this.xpEarnedSession += 45;
      }
      return;
    }

    // 2. Check enemy soldiers
    let bestEnemy: EnemyActor | null = null;
    let bestDist = Infinity;
    let isHeadshot = false;

    for (let i = 0; i < this.enemies.length; i++) {
      const en = this.enemies[i];
      if (en.dead) continue;
      const hits = _raycaster.intersectObjects(en.rig.hitMeshes, false);
      if (hits.length > 0 && hits[0].distance < bestDist) {
        bestDist = hits[0].distance;
        bestEnemy = en;
        isHeadshot = hits[0].object === en.rig.headMesh;
      }
    }

    // 3. Check destructible barrels & crates
    let bestDestIdx = -1;
    let bestDestDist = Infinity;
    for (let i = 0; i < this.collisions.destructibles.length; i++) {
      const d = this.collisions.destructibles[i];
      if (d.destroyed) continue;
      const hits = _raycaster.intersectObject(d.mesh, true);
      if (hits.length > 0 && hits[0].distance < bestDestDist) {
        bestDestDist = hits[0].distance;
        bestDestIdx = i;
      }
    }

    // 4. Check training range steel targets
    let bestTarget: SteelTargetActor | null = null;
    let bestTargetDist = Infinity;
    for (let i = 0; i < this.steelTargets.length; i++) {
      const st = this.steelTargets[i];
      if (st.downTimer > 0) continue;
      const hits = _raycaster.intersectObject(st.plate, false);
      if (hits.length > 0 && hits[0].distance < bestTargetDist) {
        bestTargetDist = hits[0].distance;
        bestTarget = st;
      }
    }

    // 2.5 Check remote multiplayer players & server bots
    let bestRemote: RemotePlayerActor | null = null;
    let bestRemoteDist = Infinity;
    let remoteHeadshot = false;
    if (this.isMultiplayer) {
      const isFfa = this.mpRoom?.mode === 'ffa';
      this.remotePlayers.forEach((rp) => {
        if (!rp.alive) return;
        if (!isFfa && rp.team === this.mpTeam) return;
        const hits = _raycaster.intersectObjects(rp.rig.hitMeshes, false);
        if (hits.length > 0 && hits[0].distance < bestRemoteDist) {
          bestRemoteDist = hits[0].distance;
          bestRemote = rp;
          remoteHeadshot = hits[0].object === rp.rig.headMesh;
        }
      });
    }

    const wallHits = _raycaster.intersectObjects(this.getOccTargets(), false);
    const nearestWallDist = wallHits.length > 0 ? wallHits[0].distance : Infinity;

    if (bestRemote && bestRemoteDist < nearestWallDist && bestRemoteDist < bestDist) {
      this.hitMarkerTimer = 0.18;
      this.headshotMarker = remoteHeadshot;
      this.audio.playHitMarker(remoteHeadshot);
      this.mpClient?.sendHitClaim(
        (bestRemote as RemotePlayerActor).id,
        remoteHeadshot,
        isRifle ? primarySpec.id : secondarySpec.id
      );
      return;
    }

    if (bestTarget && bestTargetDist < nearestWallDist && bestTargetDist < bestDist) {
      bestTarget.downTimer = 2.8;
      this.trainingTargetsHit++;
      this.modeScore += 50;
      this.hitMarkerTimer = 0.16;
      this.headshotMarker = false;
      this.audio.playMetalHit(bestTarget.pos);
      this.audio.playHitMarker(false);
      return;
    }

    if (bestDestIdx >= 0 && bestDestDist <= nearestWallDist + 0.08 && bestDestDist < bestDist) {
      const dmg = Math.round(weaponDmg * 0.8);
      const kind = this.collisions.destructibles[bestDestIdx].kind;
      this.damageDestructible(bestDestIdx, dmg);
      this.hitMarkerTimer = 0.12;
      this.headshotMarker = false;
      if (kind !== 'glass') {
        this.audio.playBulletImpact(this.collisions.destructibles[bestDestIdx].pos);
      }
      return;
    }

    if (bestEnemy && bestDist < nearestWallDist) {
      const dmg = weaponDmg * (isHeadshot ? 2.2 : 1.0);
      this.damageEnemy(bestEnemy, dmg, true, _v1.clone(), isHeadshot);
      this.hitMarkerTimer = 0.18;
      this.headshotMarker = isHeadshot;
      this.audio.playHitMarker(isHeadshot);
    } else if (this.interactiveWorld.tryBulletHitPhysicsProp(_raycaster, _v1)) {
      this.hitMarkerTimer = 0.1;
      this.headshotMarker = false;
    } else if (wallHits.length > 0 && wallHits[0].distance < weaponRange) {
      const pt = wallHits[0].point;
      this.audio.playBulletImpact(pt);
      this.vfxPools.spawnSmoke(pt.x, pt.y, pt.z, 0, 0.9, 0, 0xc9bfa8, 0.3, 0.95, 0.4, 0.58, 0.1, 0);
      this.vfxPools.spawnSpark(
        pt.x,
        pt.y,
        pt.z,
        (Math.random() - 0.5) * 4,
        2 + Math.random() * 2,
        (Math.random() - 0.5) * 4,
        0xffc966,
        0.35,
        0.16,
        0.9
      );
    }
  }

  private ejectCasing(): void {
    const mesh = new THREE.Mesh(this.casingGeo, this.casingMat);
    _v3.set(0.14, -0.1, -0.22).applyMatrix4(this.camera.matrixWorld);
    mesh.position.copy(_v3);

    _right.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
    const vel = _right
      .clone()
      .multiplyScalar(2.4 + Math.random() * 1.1)
      .add(new THREE.Vector3(0, 1.8 + Math.random() * 0.6, 0));

    this.scene.add(mesh);
    this.casings.push({
      mesh,
      vel,
      rotVel: new THREE.Vector3(12, 18, 9),
      life: 1.2,
    });
  }

  private damageEnemy(
    enemy: EnemyActor,
    dmg: number,
    byPlayer: boolean,
    hitDir?: THREE.Vector3,
    isHeadshot = false
  ): void {
    if (enemy.dead) return;
    enemy.hp -= dmg;
    enemy.alerted = true;
    enemy.alertTimer = 18;
    enemy.flinchTimer = 0.28;

    // Alert nearby enemy fireteam members within 18m when taking fire
    for (let i = 0; i < this.enemies.length; i++) {
      const peer = this.enemies[i];
      if (!peer.dead && peer !== enemy && peer.pos.distanceToSquared(enemy.pos) < 324) {
        peer.alerted = true;
        peer.alertTimer = Math.max(peer.alertTimer, 14);
      }
    }

    this.vfxPools.spawnSmoke(
      enemy.pos.x,
      enemy.pos.y + 1.2,
      enemy.pos.z,
      0,
      0.7,
      0,
      0x802b24,
      0.4,
      1.1,
      0.45,
      0.72,
      0.1,
      0
    );

    if (enemy.hp <= 0) {
      enemy.dead = true;
      enemy.deathTimer = 0;
      enemy.rig.muzzleFlash.visible = false;
      const impulse = hitDir
        ? hitDir.clone().multiplyScalar(isHeadshot ? 7.5 : 5.2).add(new THREE.Vector3(0, 1.4, 0))
        : new THREE.Vector3((Math.random() - 0.5) * 3, 1.2, (Math.random() - 0.5) * 3);
      enemy.ragdoll = createSoldierRagdoll(enemy.pos, enemy.yaw, impulse, isHeadshot);
      if (byPlayer) {
        this.kills++;
        if (isHeadshot) this.headshots++;
        this.xpEarnedSession += isHeadshot ? 28 : 18;
        if (this.gameMode === 'survival') this.modeScore += isHeadshot ? 150 : 100;
      }
    }
  }

  private spawnTracer(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    speed: number,
    fromAlly: boolean,
    damage: number
  ): void {
    const mesh = new THREE.Mesh(
      this.tracerGeo,
      fromAlly ? this.allyTracerMat : this.enemyTracerMat
    );
    mesh.position.copy(origin);
    _v4.copy(origin).add(dir);
    mesh.lookAt(_v4);
    this.scene.add(mesh);

    this.tracers.push({
      mesh,
      pos: origin.clone(),
      vel: dir.clone().multiplyScalar(speed),
      life: 0.85,
      fromAlly,
      damage,
    });
  }

  private applyPlayerDamage(amount: number, sourcePos?: THREE.Vector3): void {
    if (this.missionEnded) return;
    const helmetSpec = HELMETS[this.activeLoadout.helmet];
    let hpDmg = amount;
    if (this.armor > 0) {
      const absorbRatio = Math.min(0.75, 0.56 + helmetSpec.headshotResist * 0.22);
      const absorbed = Math.min(this.armor, amount * absorbRatio);
      this.armor = Math.max(0, this.armor - absorbed);
      hpDmg = Math.max(1, amount - absorbed);
    }
    this.hp = Math.max(0, this.hp - hpDmg);
    this.damageFlashTimer = 0.42;
    if (sourcePos) {
      const worldAngle = Math.atan2(
        sourcePos.x - this.playerPos.x,
        sourcePos.z - this.playerPos.z
      );
      this.damageDirectionAngle = worldAngle + this.playerYaw;
    }
    if (this.hp <= 0) {
      if (this.isMultiplayer) {
        this.hp = 1;
        return;
      }
      this.missionEnded = true;
      this.audio.updateVehicleAudio(null, 0);
      if (document.pointerLockElement) document.exitPointerLock();
      this.callbacks.onMissionFailed(
        'Боец получил смертельные ранения в ходе операции.',
        this.buildCompletionStats(0)
      );
    }
  }

  private computeEwInterference(pos: THREE.Vector3): { ew: number; signal: number } {
    let maxEw = 0;
    for (let i = 0; i < this.ewZones.length; i++) {
      const ez = this.ewZones[i];
      if (ez.disabled) continue;
      const dist = Math.hypot(pos.x - ez.x, pos.z - ez.z);
      if (dist < ez.radius) {
        const factor = 1 - dist / ez.radius;
        maxEw = Math.max(maxEw, THREE.MathUtils.clamp(factor * 1.18, 0, 1));
      }
    }
    let distAtten = 0;
    if (this.cameraMode === 'recon_drone') {
      const d = pos.distanceTo(this.playerPos);
      if (d > 85) distAtten = THREE.MathUtils.clamp((d - 85) / 80, 0, 0.55);
    }
    const charSignal = this.activeLoadout.character
      ? computeCharacterStats(this.activeLoadout.character).signalBonus / 100
      : 0;
    const packBoost = Math.max(BACKPACKS[this.activeLoadout.backpack].signalBoost, charSignal);
    const droneOp = this.squad.find((s) => s.classId === 'drone_op' && s.state !== 'DOWNED');
    const squadBoost = droneOp ? 0.1 + droneOp.level * 0.015 : 0;
    const combinedEw = THREE.MathUtils.clamp(maxEw + distAtten - packBoost - squadBoost, 0, 1);
    const signal = Math.round((1 - combinedEw) * 100);
    return { ew: combinedEw, signal };
  }

  private tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    if ((!this.paused || this.isMultiplayer) && !this.missionEnded) {
      this.elapsed += dt;
      this.missionTimer += dt;
      this.updateSimulation(dt);
    }

    for (let i = 0; i < this.lodObjects.length; i++) {
      this.lodObjects[i].update(this.camera);
    }

    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.055) {
      this.hudEmitAccum = 0;
      this.emitHudSnapshot();
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private updateSimulation(dt: number): void {
    this.windUniforms.uTime.value = this.elapsed;
    const interactors = this.windUniforms.uInteractors?.value;
    if (interactors && interactors.length > 0) {
      let slot = 0;
      const focusPos = this.activeVehicle ? this.activeVehicle.pos : this.playerPos;
      interactors[slot++].set(focusPos.x, focusPos.y, focusPos.z, this.activeVehicle ? 2.25 : 1.45);
      for (let i = 0; i < this.squad.length && slot < interactors.length; i++) {
        const s = this.squad[i];
        if (s.state !== 'DOWNED') {
          interactors[slot++].set(s.pos.x, s.pos.y, s.pos.z, 1.15);
        }
      }
      if (this.isMultiplayer) {
        this.remotePlayers.forEach((rp) => {
          if (slot < interactors.length && rp.alive) {
            const dx = rp.pos.x - focusPos.x;
            const dz = rp.pos.z - focusPos.z;
            if (dx * dx + dz * dz < 45 * 45) {
              interactors[slot++].set(rp.pos.x, rp.pos.y, rp.pos.z, 1.15);
            }
          }
        });
      }
      for (let i = 0; i < this.enemies.length && slot < interactors.length; i++) {
        const e = this.enemies[i];
        if (!e.dead) {
          const dx = e.pos.x - focusPos.x;
          const dz = e.pos.z - focusPos.z;
          if (dx * dx + dz * dz < 45 * 45) {
            interactors[slot++].set(e.pos.x, e.pos.y, e.pos.z, 1.1);
          }
        }
      }
      for (let i = 0; i < this.vehicles.length && slot < interactors.length; i++) {
        const v = this.vehicles[i];
        if (v !== this.activeVehicle) {
          const dx = v.pos.x - focusPos.x;
          const dz = v.pos.z - focusPos.z;
          if (dx * dx + dz * dz < 48 * 48) {
            interactors[slot++].set(v.pos.x, v.pos.y, v.pos.z, 2.35);
          }
        }
      }
      while (slot < interactors.length) {
        interactors[slot++].set(0, 0, 0, 0);
      }
    }
    this.skyDome.uniforms.uTime.value = this.elapsed;
    this.skyDome.mesh.position.copy(this.camera.position);

    const camX = this.camera.position.x;
    const camZ = this.camera.position.z;
    for (let i = 0; i < this.cullableChunks.length; i++) {
      const ch = this.cullableChunks[i];
      const dx = ch.cx - camX;
      const dz = ch.cz - camZ;
      ch.obj.visible = dx * dx + dz * dz <= ch.maxDist * ch.maxDist;
    }

    this.updateWeatherParticles(dt);
    this.updateTimeOfDay(dt);

    // Smooth interactive door swing animation
    for (let i = 0; i < this.collisions.doors.length; i++) {
      const door = this.collisions.doors[i];
      const target = door.isOpen ? door.openYaw : door.closedYaw;
      if (Math.abs(door.currentYaw - target) > 0.005) {
        door.currentYaw = THREE.MathUtils.damp(door.currentYaw, target, 8, dt);
        door.pivot.rotation.y = door.currentYaw;
      }
    }

    // Smoking wrecked BTR plumes
    this.wreckSmokeTimer -= dt;
    if (this.wreckSmokeTimer <= 0) {
      this.wreckSmokeTimer = 0.28;
      for (let i = 0; i < this.wreckPositions.length; i++) {
        const wp = this.wreckPositions[i];
        if (wp.distanceTo(this.camera.position) < 135) {
          this.vfxPools.spawnSmoke(
            wp.x + (Math.random() - 0.5) * 0.7,
            wp.y + 0.2,
            wp.z + (Math.random() - 0.5) * 0.7,
            this.windUniforms.uWind.value * 0.65,
            2.2 + Math.random() * 0.9,
            0.3,
            0x262624,
            0.95,
            4.8,
            3.6,
            0.52,
            0.12,
            0
          );
        }
      }
    }

    // Extraction helicopter sequence during Alpine Base / Multi-Stage final stage
    const heliActive =
      (this.mission.mapId === 'alpine_base' || this.gameMode === 'multi_stage') &&
      this.stageIndex === 2;
    this.heliModel.root.visible = heliActive;
    if (heliActive) {
      this.heliApproachProgress = Math.min(1, this.stageHoldTimer / 22);
      const t = THREE.MathUtils.smoothstep(this.heliApproachProgress, 0, 1);
      const startX = -55;
      const startY = this.evacFlarePos.y + 38;
      const startZ = 130;
      const targetY = this.evacFlarePos.y + 4.3 + Math.sin(this.elapsed * 1.4) * 0.35;
      this.heliModel.root.position.set(
        THREE.MathUtils.lerp(startX, this.evacFlarePos.x, t),
        THREE.MathUtils.lerp(startY, targetY, t),
        THREE.MathUtils.lerp(startZ, this.evacFlarePos.z, t)
      );
      this.heliModel.root.rotation.set(
        (1 - t) * 0.16 + Math.sin(this.elapsed * 0.9) * 0.025,
        Math.PI * 0.85,
        (1 - t) * -0.14 + Math.cos(this.elapsed * 1.1) * 0.03
      );
      this.heliModel.mainRotor.rotation.y += dt * 26;
      this.heliModel.tailRotor.rotation.x += dt * 38;
      if (this.heliApproachProgress > 0.65 && Math.random() < dt * 7) {
        const ang = Math.random() * Math.PI * 2;
        this.vfxPools.spawnSmoke(
          this.evacFlarePos.x + Math.cos(ang) * 3.2,
          this.evacFlarePos.y + 0.35,
          this.evacFlarePos.z + Math.sin(ang) * 3.2,
          Math.cos(ang) * 4.5,
          0.85,
          Math.sin(ang) * 4.5,
          0xdce4eb,
          1.2,
          3.4,
          1.1,
          0.36,
          0.4,
          0
        );
      }
    }

    this.artilleryTimer -= dt;
    if (this.artilleryTimer <= 0) {
      this.artilleryTimer = 14 + Math.random() * 14;
      _v1.set(
        this.playerPos.x + (Math.random() - 0.5) * 140,
        this.playerPos.y + 8,
        this.playerPos.z + 45 + Math.random() * 55
      );
      this.audio.playExplosion(_v1, true);
    }

    this.evacSmokeTimer -= dt;
    if (this.evacSmokeTimer <= 0 && this.mission.mapId === 'alpine_base') {
      this.evacSmokeTimer = 0.25;
      this.vfxPools.spawnSmoke(
        this.evacFlarePos.x + (Math.random() - 0.5) * 0.8,
        this.evacFlarePos.y + 0.4,
        this.evacFlarePos.z + (Math.random() - 0.5) * 0.8,
        0.45,
        2.2,
        0.2,
        0x45c468,
        0.8,
        4.5,
        3.2,
        0.65,
        0.1,
        0
      );
    }

    this.ewZones.forEach((ez) => {
      if (!ez.disabled) {
        const node = this.jammerNodes.get(ez.id);
        const beacon = node?.getObjectByName('beacon');
        if (beacon) beacon.scale.setScalar(0.85 + Math.sin(this.elapsed * 8) * 0.25);
        const ring = node?.getObjectByName('waveRing') as THREE.Mesh | undefined;
        if (ring) {
          const cycle = (this.elapsed * 0.85) % 1;
          ring.scale.setScalar(1 + cycle * 4.5);
          (ring.material as THREE.MeshBasicMaterial).opacity = (1 - cycle) * 0.55;
        }
      }
    });

    if (this.fireCooldown > 0) this.fireCooldown -= dt;
    if (this.fpvCooldown > 0) this.fpvCooldown = Math.max(0, this.fpvCooldown - dt);
    if (this.hitMarkerTimer > 0) this.hitMarkerTimer = Math.max(0, this.hitMarkerTimer - dt);
    if (this.damageFlashTimer > 0) {
      this.damageFlashTimer = Math.max(0, this.damageFlashTimer - dt);
      if (this.damageFlashTimer <= 0) this.damageDirectionAngle = null;
    }
    if (this.ewSignalDisconnectedCooldown > 0) this.ewSignalDisconnectedCooldown -= dt;
    if (this.squadCalloutCooldown > 0) this.squadCalloutCooldown -= dt;
    if (this.dokHealCooldown > 0) this.dokHealCooldown -= dt;

    if (this.grenadeThrowTimer > 0) {
      this.grenadeThrowTimer -= dt;
      if (this.grenadeThrowTimer <= 0) {
        this.fpRig.grenadeGroup.visible = false;
      }
    }

    if (this.medkitAnimTimer > 0) {
      this.medkitAnimTimer -= dt;
      if (this.medkitAnimTimer <= 0) {
        this.fpRig.medkitGroup.visible = false;
      }
    }

    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
      if (this.muzzleFlashTimer <= 0) {
        this.fpRig.muzzleFlash.visible = false;
        this.fpRig.muzzleLight.intensity = 0;
      }
    }

    if (this.eventBannerTimer > 0) {
      this.eventBannerTimer -= dt;
      if (this.eventBannerTimer <= 0) {
        this.activeEventBanner = null;
      }
    }

    if (this.isReloading) {
      this.reloadTimer -= dt;
      const prog = 1 - Math.max(0, this.reloadTimer) / this.reloadTotalTime;
      if (!this.reloadBoltDone && prog > 0.84) {
        this.reloadBoltDone = true;
        this.boltKick = 0.72;
      }
      if (this.reloadTimer <= 0) {
        this.isReloading = false;
        this.fpRig.rifleMag.position.set(0, 0, 0);
        this.fpRig.rifleMag.rotation.set(0, 0, 0);
        if (this.weaponSlot === 'rifle') {
          const maxMag = PRIMARY_WEAPONS[this.activeLoadout.primary].magSize;
          const need = maxMag - this.rifleMag;
          const take = Math.min(need, this.rifleReserve);
          this.rifleMag += take;
          this.rifleReserve -= take;
        } else if (this.weaponSlot === 'pistol') {
          const maxMag = SECONDARY_WEAPONS[this.activeLoadout.secondary].magSize;
          const need = maxMag - this.pistolMag;
          const take = Math.min(need, this.pistolReserve);
          this.pistolMag += take;
          this.pistolReserve -= take;
        }
      }
    }

    const autoRifle = this.weaponSlot === 'rifle' && this.fireMode === 'auto';
    const autoPistol =
      this.weaponSlot === 'pistol' && SECONDARY_WEAPONS[this.activeLoadout.secondary].auto;
    if (this.mouseDownLeft && this.cameraMode === 'fps' && (autoRifle || autoPistol)) {
      this.tryFireWeapon();
    }

    if (this.isMultiplayer && !this.mpAlive) {
      this.mpRespawnTimer = Math.max(0, this.mpRespawnTimer - dt);
      this.playerVel.set(0, 0, 0);
    } else if (this.cameraMode === 'fps') {
      this.updatePlayerMovement(dt);
      this.updateFirstPersonViewmodel(dt);
      this.droneBattery = Math.min(100, this.droneBattery + dt * 7.5);
    } else if (this.cameraMode === 'vehicle') {
      this.updateVehicle(dt);
      this.droneBattery = Math.min(100, this.droneBattery + dt * 6.5);
    } else if (this.cameraMode === 'recon_drone') {
      this.updateReconDrone(dt);
    } else if (this.cameraMode === 'fpv_drone') {
      this.updateFpvDrone(dt);
    }

    if (this.gameMode === 'training') {
      this.droneBattery = 100;
      this.fpvCooldown = Math.min(this.fpvCooldown, 3);
    }

    if (this.isMultiplayer) {
      this.updateRemotePlayers(dt);
      this.mpSyncAccum += dt;
      if (this.mpSyncAccum >= 0.05 && this.mpClient && this.mpAlive) {
        this.mpSyncAccum = 0;
        const speed = Math.hypot(this.playerVel.x, this.playerVel.z);
        const animMode: RemoteAnimMode =
          this.stance === 'crouch' || this.stance === 'prone'
            ? 'crouch'
            : speed > 4.6
            ? 'run'
            : speed > 0.45
            ? 'walk'
            : 'idle';
        this.mpClient.sendPlayerState({
          x: this.playerPos.x,
          y: this.playerPos.y,
          z: this.playerPos.z,
          yaw: this.playerYaw,
          pitch: this.playerPitch,
          stance: this.stance,
          animMode,
          weaponSlot: this.weaponSlot,
          flashlightOn: this.flashlightOn,
        });
      }
    }

    const runSingleplayerAI = !this.isMultiplayer;
    if (runSingleplayerAI) {
      this.updateSquadAI(dt);
      this.updateAllyPatrols(dt);
      this.updateEnemyAI(dt);
      this.resolveActorPairSeparation();
      this.updateEnemyDrones(dt);
    }
    this.updateTracers(dt);
    this.updateCasings(dt);
    this.updateGrenades(dt);
    this.updateDebris(dt);
    this.vfxPools.update(
      dt,
      this.collisions,
      walkableHeightAt,
      this.renderer.domElement.clientHeight || window.innerHeight || 900
    );
    this.updateLivingWorld(dt);
    this.updateSteelTargets(dt);
    this.interactiveWorld.update(
      dt,
      this.elapsed,
      this.camera,
      this.playerPos,
      this.collisions,
      this.terrainMesh
    );
    this.interactiveWorld.updateBuildPreview(
      this.cameraMode === 'fps' &&
        (this.weaponSlot === 'builder' || Boolean(this.interactiveWorld.carryingPlacedId)),
      this.camera,
      this.playerPos,
      this.terrainMesh,
      this.collisions
    );
    this.updateInteractions(dt);
    if (!this.isMultiplayer) {
      if (this.gameMode === 'campaign' || this.gameMode === 'multi_stage') {
        this.updateMissionStages(dt);
      }
      this.updateModeLogic(dt);
    }

    const camPos = this.camera.position;
    _forward.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const activeEw = this.computeEwInterference(
      this.cameraMode === 'recon_drone'
        ? this.reconDronePos
        : this.cameraMode === 'fpv_drone'
        ? this.fpvDronePos
        : this.playerPos
    ).ew;
    const rainInt =
      this.activeWeather === 'storm' ? 1.0 : this.activeWeather === 'rain' ? 0.72 : 0;
    const nearestED = this.findNearestEnemyDrone();
    const riverDist = hasRiverOnMap(this.mission.mapId)
      ? distanceToRiver(this.playerPos.x, this.playerPos.z, this.mission.mapId)
      : 999;
    const riverProx = riverDist < 24 ? 1 - riverDist / 24 : 0;

    this.audio.updateListenerAndEnvironment(
      camPos,
      _forward,
      _up,
      this.windUniforms.uWind.value * 0.5,
      rainInt,
      isForestBeltAt(this.playerPos.x, this.playerPos.z, this.mission.mapId),
      activeEw,
      this.cameraMode === 'recon_drone' || this.cameraMode === 'fpv_drone',
      this.cameraMode === 'recon_drone' ? this.reconDroneVel.length() : 12,
      nearestED,
      heliActive ? this.heliModel.root.position : null,
      this.elapsed,
      riverProx,
      this.activeTimeOfDay === 'night'
    );

    if (this.cameraMode === 'vehicle' && this.activeVehicle) {
      const maxSpd = Math.max(1, this.activeVehicle.spec.maxSpeed);
      this.audio.updateVehicleAudio(
        this.activeVehicle.kind,
        Math.abs(this.activeVehicle.speed) / maxSpd
      );
    } else {
      this.audio.updateVehicleAudio(null, 0);
    }
    const inCombat = this.enemies.some((e) => !e.dead && e.alerted);
    this.audio.updateMusic(inCombat, false);
  }

  private resolveActorPairSeparation(): void {
    const actors: THREE.Vector3[] = [];
    if (this.cameraMode === 'fps') {
      actors.push(this.playerPos);
    }
    for (let i = 0; i < this.squad.length; i++) {
      if (this.squad[i].state !== 'DOWNED') actors.push(this.squad[i].pos);
    }
    for (let i = 0; i < this.enemies.length; i++) {
      if (!this.enemies[i].dead) actors.push(this.enemies[i].pos);
    }

    const minDist = 0.86;
    const minDistSq = minDist * minDist;
    for (let i = 0; i < actors.length; i++) {
      for (let j = i + 1; j < actors.length; j++) {
        const a = actors[i];
        const b = actors[j];
        if (Math.abs(a.y - b.y) > 1.7) continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < minDistSq && dSq > 0.0001) {
          const d = Math.sqrt(dSq);
          const overlap = (minDist - d) * 0.5;
          const nx = dx / d;
          const nz = dz / d;
          if (i === 0 && this.cameraMode === 'fps') {
            a.x -= nx * overlap * 0.4;
            a.z -= nz * overlap * 0.4;
            b.x += nx * overlap * 1.6;
            b.z += nz * overlap * 1.6;
          } else {
            a.x -= nx * overlap;
            a.z -= nz * overlap;
            b.x += nx * overlap;
            b.z += nz * overlap;
          }
        }
      }
    }
  }

  private updateWeatherParticles(dt: number): void {
    const center = this.camera.position;
    const pScale = this.renderProfile.weatherParticleScale;
    const dustAttr = this.dustPoints.geometry.attributes.position as THREE.BufferAttribute;
    const dustActive = Math.min(dustAttr.count, Math.max(40, Math.round(220 * pScale)));
    this.dustPoints.geometry.setDrawRange(0, dustActive);
    for (let i = 0; i < dustActive; i++) {
      let x = dustAttr.getX(i) + dt * 0.4;
      let y = dustAttr.getY(i) + Math.sin(this.elapsed + i) * dt * 0.15;
      let z = dustAttr.getZ(i);
      if (x - center.x > 20) x -= 40;
      if (x - center.x < -20) x += 40;
      if (z - center.z > 20) z -= 40;
      if (z - center.z < -20) z += 40;
      if (y < center.y - 2) y = center.y + 6;
      if (y > center.y + 7) y = center.y - 1;
      dustAttr.setXYZ(i, x, y, z);
    }
    dustAttr.needsUpdate = true;

    const showRain =
      this.settings.rainEnabled &&
      (this.activeWeather === 'rain' || this.activeWeather === 'storm');
    this.rainPoints.visible = showRain;
    if (showRain) {
      const rainAttr = this.rainPoints.geometry.attributes.position as THREE.BufferAttribute;
      const rainActive = Math.min(rainAttr.count, Math.max(200, Math.round(1350 * pScale)));
      this.rainPoints.geometry.setDrawRange(0, rainActive);
      const fallSpeed = this.activeWeather === 'storm' ? 24 : 18;
      for (let i = 0; i < rainActive; i++) {
        let x = rainAttr.getX(i) - dt * 2.5;
        let y = rainAttr.getY(i) - dt * fallSpeed;
        let z = rainAttr.getZ(i);
        if (y < center.y - 3) y = center.y + 15;
        if (x - center.x > 17) x -= 34;
        if (x - center.x < -17) x += 34;
        if (z - center.z > 17) z -= 34;
        if (z - center.z < -17) z += 34;
        rainAttr.setXYZ(i, x, y, z);
      }
      rainAttr.needsUpdate = true;
    }

    const showSnow = this.settings.rainEnabled && this.activeWeather === 'snow';
    this.snowPoints.visible = showSnow;
    if (showSnow) {
      const snowAttr = this.snowPoints.geometry.attributes.position as THREE.BufferAttribute;
      const snowActive = Math.min(snowAttr.count, Math.max(200, Math.round(1200 * pScale)));
      this.snowPoints.geometry.setDrawRange(0, snowActive);
      for (let i = 0; i < snowActive; i++) {
        let x = snowAttr.getX(i) + Math.sin(this.elapsed * 0.9 + i * 0.37) * dt * 1.15 - dt * 0.6;
        let y = snowAttr.getY(i) - dt * (2.6 + (i % 5) * 0.25);
        let z = snowAttr.getZ(i) + Math.cos(this.elapsed * 0.7 + i * 0.51) * dt * 0.85;
        if (y < center.y - 3) y = center.y + 15;
        if (x - center.x > 18) x -= 36;
        if (x - center.x < -18) x += 36;
        if (z - center.z > 18) z -= 36;
        if (z - center.z < -18) z += 36;
        snowAttr.setXYZ(i, x, y, z);
      }
      snowAttr.needsUpdate = true;
    }
  }

  private updatePlayerMovement(dt: number): void {
    const keyFwd =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const keySide =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    const moveFwd = THREE.MathUtils.clamp(keyFwd + this.touchMoveY, -1, 1);
    const moveSide = THREE.MathUtils.clamp(keySide + this.touchMoveX, -1, 1);

    const wantsSprint =
      (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchSprint) &&
      moveFwd > 0.25 &&
      !this.isAiming &&
      this.stance === 'stand' &&
      this.stamina > 5;
    this.isSprinting = wantsSprint;

    if (wantsSprint) {
      this.stamina = Math.max(0, this.stamina - dt * 18);
    } else {
      this.stamina = Math.min(100, this.stamina + dt * 14);
    }

    const vestPenalty = VESTS[this.activeLoadout.vest].movePenalty;
    const charMobility = this.activeLoadout.character
      ? computeCharacterStats(this.activeLoadout.character).mobilityPct / 100
      : 1 - vestPenalty;
    const baseSpeed =
      (this.stance === 'prone'
        ? 2.1
        : this.stance === 'crouch'
        ? 3.3
        : wantsSprint
        ? 8.3
        : this.isAiming
        ? 3.4
        : 5.5) * charMobility;

    _forward.set(-Math.sin(this.playerYaw), 0, -Math.cos(this.playerYaw));
    _right.set(Math.cos(this.playerYaw), 0, -Math.sin(this.playerYaw));

    _v1.set(0, 0, 0).addScaledVector(_forward, moveFwd).addScaledVector(_right, moveSide);
    if (_v1.lengthSq() > 0) _v1.normalize();

    this.playerVel.x = THREE.MathUtils.damp(this.playerVel.x, _v1.x * baseSpeed, 12, dt);
    this.playerVel.z = THREE.MathUtils.damp(this.playerVel.z, _v1.z * baseSpeed, 12, dt);
    this.playerVel.y -= 18.5 * dt;

    this.playerPos.x += this.playerVel.x * dt;
    this.playerPos.y += this.playerVel.y * dt;
    this.playerPos.z += this.playerVel.z * dt;

    // 0.56 collision radius completely prevents viewmodel / camera clipping into walls
    resolveCharacterCollisions(this.playerPos, 0.56, this.collisions);

    const floor = walkableHeightAt(this.playerPos.x, this.playerPos.z, this.playerPos.y, this.collisions);
    if (this.playerPos.y <= floor.y + 0.04) {
      this.playerPos.y = floor.y;
      this.playerVel.y = 0;
      this.onGround = true;
    }

    const targetEye = this.stance === 'prone' ? 0.45 : this.stance === 'crouch' ? 1.05 : 1.68;
    this.eyeHeight = THREE.MathUtils.damp(this.eyeHeight, targetEye, 11, dt);

    const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    this.foliageRustleCooldown = Math.max(0, this.foliageRustleCooldown - dt);
    let bobY = 0;
    if (horizSpeed > 0.6 && this.onGround) {
      const rate = wantsSprint ? 12.5 : 8.5;
      this.stridePhase += dt * rate;
      bobY = Math.sin(this.stridePhase * 2) * (wantsSprint ? 0.045 : 0.025);
      const surf = surfaceTypeAt(this.playerPos.x, this.playerPos.z, floor.surface, this.mission.mapId);
      if (
        horizSpeed > 1.25 &&
        (surf === 'forest' || surf === 'grass') &&
        this.foliageRustleCooldown <= 0
      ) {
        this.foliageRustleCooldown = wantsSprint ? 0.34 : 0.52;
        this.audio.playFoliageRustle(Math.min(1, horizSpeed / 7.5));
      }
      if (Math.floor(this.stridePhase / Math.PI) !== Math.floor(this.lastStepPhase / Math.PI)) {
        this.audio.playFootstep(surf, wantsSprint);

        if (
          !floor.surface &&
          (surf === 'snow' ||
            surf === 'dirt' ||
            surf === 'sand' ||
            surf === 'mud' ||
            surf === 'forest' ||
            surf === 'grass' ||
            surf === 'rubble') &&
          this.playerPos.distanceTo(this.lastFootprintPos) > 0.72
        ) {
          this.lastFootprintPos.copy(this.playerPos);
          this.footprintStepRight = !this.footprintStepRight;
          const sideSign = this.footprintStepRight ? 1 : -1;
          const fp = new THREE.Mesh(this.footprintGeo, this.footprintMat);
          fp.position.set(
            this.playerPos.x + Math.cos(this.playerYaw) * 0.14 * sideSign,
            floor.y + 0.028,
            this.playerPos.z - Math.sin(this.playerYaw) * 0.14 * sideSign
          );
          fp.rotation.y = this.playerYaw;
          this.scene.add(fp);
          this.footprints.push(fp);
          if (this.footprints.length > 72) {
            const oldFp = this.footprints.shift()!;
            this.scene.remove(oldFp);
          }
        }
      }
      this.lastStepPhase = this.stridePhase;
    }

    this.recoilPitch = THREE.MathUtils.damp(this.recoilPitch, 0, 11, dt);
    this.recoilYaw = THREE.MathUtils.damp(this.recoilYaw, 0, 11, dt);
    this.shakeIntensity = THREE.MathUtils.damp(this.shakeIntensity, 0, 5.5, dt);
    this.cameraRoll = THREE.MathUtils.damp(this.cameraRoll, -moveSide * 0.018, 10, dt);

    const shakeMag = this.shakeIntensity * this.shakeIntensity * 0.045;
    const shakePitch = Math.sin(this.elapsed * 47) * shakeMag;
    const shakeYaw = Math.cos(this.elapsed * 41) * shakeMag;
    const shakeRoll = Math.sin(this.elapsed * 53) * shakeMag * 1.4;

    this.camera.position.set(
      this.playerPos.x,
      this.playerPos.y + this.eyeHeight + bobY,
      this.playerPos.z
    );
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.playerYaw + this.recoilYaw + shakeYaw;
    this.camera.rotation.x = THREE.MathUtils.clamp(
      this.playerPitch + this.recoilPitch + shakePitch,
      -1.45,
      1.45
    );
    this.camera.rotation.z = this.cameraRoll + shakeRoll;

    const opticFov = OPTICS[this.activeLoadout.optic].adsFov;
    const targetFov =
      this.isAiming && this.weaponSlot !== 'tablet'
        ? Math.min(this.settings.fov * 0.85, opticFov)
        : this.settings.fov;
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 14, dt);
      this.camera.updateProjectionMatrix();
    }
  }

  private updateFirstPersonViewmodel(dt: number): void {
    this.swayX = THREE.MathUtils.damp(this.swayX, 0, 9, dt);
    this.swayY = THREE.MathUtils.damp(this.swayY, 0, 9, dt);
    this.boltKick = THREE.MathUtils.damp(this.boltKick, 0, 26, dt);

    this.fpRig.rifleBolt.position.z = -0.26 + this.boltKick * 0.065;
    this.fpRig.pistolSlide.position.z = -0.34 + this.boltKick * 0.045;
    this.fpRig.laserBeam.visible = this.weaponSlot === 'rifle' && this.isAiming && !this.isReloading;

    if (this.interactiveWorld.shovelSwingTimer > 0) {
      this.interactiveWorld.shovelSwingTimer = Math.max(
        0,
        this.interactiveWorld.shovelSwingTimer - dt
      );
    }

    // Medkit bandaging swing animation
    if (this.medkitAnimTimer > 0) {
      this.fpRig.medkitGroup.position.y = Math.sin((this.medkitAnimTimer / 0.9) * Math.PI) * 0.14;
      this.fpRig.medkitGroup.rotation.z = -0.25 + Math.cos(this.elapsed * 14) * 0.12;
      this.fpRig.rifleGroup.visible = false;
      this.fpRig.pistolGroup.visible = false;
      this.fpRig.shovelGroup.visible = false;
      this.fpRig.builderGroup.visible = false;
    } else {
      this.fpRig.rifleGroup.visible = this.weaponSlot === 'rifle';
      this.fpRig.pistolGroup.visible = this.weaponSlot === 'pistol';
      this.fpRig.shovelGroup.visible = this.weaponSlot === 'shovel';
      this.fpRig.builderGroup.visible = this.weaponSlot === 'builder';
    }

    if (this.isReloading && this.weaponSlot === 'rifle') {
      const prog = 1 - Math.max(0, this.reloadTimer) / this.reloadTotalTime;
      if (prog < 0.2) {
        const k = prog / 0.2;
        this.fpRig.rifleMag.position.y = -0.22 * k;
        this.fpRig.rifleMag.rotation.x = 0.2 * k;
      } else if (prog < 0.72) {
        this.fpRig.rifleMag.position.y = -0.22;
        this.fpRig.rifleMag.rotation.x = 0.2;
      } else {
        const k = 1 - Math.min(1, (prog - 0.72) / 0.14);
        this.fpRig.rifleMag.position.y = -0.22 * k;
        this.fpRig.rifleMag.rotation.x = 0.2 * k;
      }
    } else {
      this.fpRig.rifleMag.position.y = THREE.MathUtils.damp(this.fpRig.rifleMag.position.y, 0, 14, dt);
      this.fpRig.rifleMag.rotation.x = THREE.MathUtils.damp(this.fpRig.rifleMag.rotation.x, 0, 14, dt);
    }

    const activeGroup =
      this.weaponSlot === 'rifle'
        ? this.fpRig.rifleGroup
        : this.weaponSlot === 'pistol'
        ? this.fpRig.pistolGroup
        : this.weaponSlot === 'shovel'
        ? this.fpRig.shovelGroup
        : this.weaponSlot === 'builder'
        ? this.fpRig.builderGroup
        : this.fpRig.tabletGroup;

    if (this.inspectTimer > 0) {
      this.inspectTimer = Math.max(0, this.inspectTimer - dt);
    }
    const inspectBlend =
      this.inspectTimer > 0
        ? Math.sin((1 - this.inspectTimer / this.inspectDuration) * Math.PI)
        : 0;
    const digSwing =
      this.weaponSlot === 'shovel' && this.interactiveWorld.shovelSwingTimer > 0
        ? Math.sin((this.interactiveWorld.shovelSwingTimer / 0.34) * Math.PI)
        : 0;

    const isUtilitySlot =
      this.weaponSlot === 'tablet' || this.weaponSlot === 'shovel' || this.weaponSlot === 'builder';
    const sprintingPose = this.isSprinting && !this.isReloading && !isUtilitySlot;
    const baseX =
      (this.isAiming
        ? 0
        : this.weaponSlot === 'tablet'
        ? 0
        : this.weaponSlot === 'shovel'
        ? 0.24 - digSwing * 0.14
        : this.weaponSlot === 'builder'
        ? 0.22
        : sprintingPose
        ? 0.14
        : 0.21) -
      inspectBlend * 0.08;
    const baseY =
      (this.isAiming
        ? this.weaponSlot === 'rifle'
          ? -0.072
          : -0.045
        : this.weaponSlot === 'tablet'
        ? -0.06
        : this.weaponSlot === 'shovel'
        ? -0.24 - digSwing * 0.16
        : this.weaponSlot === 'builder'
        ? -0.18
        : sprintingPose
        ? -0.275
        : -0.215) +
      inspectBlend * 0.055;
    const baseZ = (this.isAiming ? 0.02 : -0.08) + inspectBlend * 0.07 - digSwing * 0.26;

    const reloadDip = this.isReloading
      ? Math.sin((this.reloadTimer / this.reloadTotalTime) * Math.PI) * 0.14
      : 0;
    const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    const walkBobX = horizSpeed > 0.5 ? Math.cos(this.stridePhase) * (sprintingPose ? 0.02 : 0.01) : 0;
    const walkBobY = horizSpeed > 0.5 ? Math.abs(Math.sin(this.stridePhase)) * (sprintingPose ? 0.022 : 0.012) : 0;

    activeGroup.position.x = THREE.MathUtils.damp(
      activeGroup.position.x,
      baseX + this.swayX + walkBobX,
      15,
      dt
    );
    activeGroup.position.y = THREE.MathUtils.damp(
      activeGroup.position.y,
      baseY + this.swayY - walkBobY - reloadDip,
      15,
      dt
    );
    activeGroup.position.z = THREE.MathUtils.damp(
      activeGroup.position.z,
      baseZ + this.recoilPitch * 0.9,
      16,
      dt
    );
    activeGroup.rotation.x = THREE.MathUtils.damp(
      activeGroup.rotation.x,
      this.recoilPitch * 1.5 -
        (this.isReloading ? 0.32 : sprintingPose ? 0.26 : 0) +
        inspectBlend * 0.14 -
        digSwing * 0.85,
      14,
      dt
    );
    activeGroup.rotation.y = THREE.MathUtils.damp(
      activeGroup.rotation.y,
      (sprintingPose ? 0.42 : this.isReloading ? 0.22 : 0) - inspectBlend * 0.52 + digSwing * 0.35,
      12,
      dt
    );
    activeGroup.rotation.z = THREE.MathUtils.damp(
      activeGroup.rotation.z,
      (sprintingPose ? 0.16 : 0) + inspectBlend * 0.28 + digSwing * 0.22,
      12,
      dt
    );
  }

  private updateReconDrone(dt: number): void {
    this.droneBattery = Math.max(0, this.droneBattery - dt * 4.0);
    if (this.droneBattery <= 0.5) {
      this.pushRadio('Искра', 'Оператор БПЛА', 'Батарея дрона на нуле — возврат на исходную.', 'alert');
      this.toggleReconDrone();
      return;
    }

    const { ew } = this.computeEwInterference(this.reconDronePos);
    if (ew > 0.85) {
      this.droneCriticalLossTimer += dt;
      if (this.droneCriticalLossTimer > 1.25) {
        this.ewSignalDisconnectedCooldown = 3.2;
        this.pushRadio(
          'Искра',
          'Оператор БПЛА',
          'ПОТЕРЯ ВИДЕОКАНАЛА БПЛА! Дрон подавлен станцией РЭБ!',
          'alert'
        );
        this.cameraMode = 'fps';
        this.reconDroneModel.root.visible = false;
        this.fpRig.root.visible = true;
        return;
      }
    } else {
      this.droneCriticalLossTimer = Math.max(0, this.droneCriticalLossTimer - dt * 2);
    }

    const moveFwd = (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0);
    const moveSide = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);
    const moveUp = (this.keys.has('Space') ? 1 : 0) - (this.keys.has('ControlLeft') ? 1 : 0);

    _forward.set(-Math.sin(this.reconDroneYaw), 0, -Math.cos(this.reconDroneYaw));
    _right.set(Math.cos(this.reconDroneYaw), 0, -Math.sin(this.reconDroneYaw));

    _v1.set(0, 0, 0).addScaledVector(_forward, moveFwd).addScaledVector(_right, moveSide);
    if (_v1.lengthSq() > 0) _v1.normalize();

    this.reconDroneVel.x = THREE.MathUtils.damp(this.reconDroneVel.x, _v1.x * 19, 6, dt);
    this.reconDroneVel.z = THREE.MathUtils.damp(this.reconDroneVel.z, _v1.z * 19, 6, dt);
    this.reconDroneVel.y = THREE.MathUtils.damp(this.reconDroneVel.y, moveUp * 11, 6, dt);

    this.reconDronePos.addScaledVector(this.reconDroneVel, dt);
    this.reconDronePos.x = THREE.MathUtils.clamp(this.reconDronePos.x, PLAYABLE_BOUNDS.minX, PLAYABLE_BOUNDS.maxX);
    this.reconDronePos.z = THREE.MathUtils.clamp(this.reconDronePos.z, PLAYABLE_BOUNDS.minZ, PLAYABLE_BOUNDS.maxZ);

    const floorY = groundHeightAt(this.reconDronePos.x, this.reconDronePos.z) + 2.2;
    this.reconDronePos.y = THREE.MathUtils.clamp(this.reconDronePos.y, floorY, floorY + 55);

    this.reconDroneModel.root.position.copy(this.reconDronePos);
    this.reconDroneModel.root.rotation.y = this.reconDroneYaw;
    this.reconDroneModel.rotors.forEach((r) => (r.rotation.y += dt * 44));

    this.camera.position.copy(this.reconDronePos);
    this.camera.position.y -= 0.15;
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.reconDroneYaw;
    this.camera.rotation.x = this.reconDronePitch;
    this.camera.rotation.z = 0;

    const targetFov = this.settings.fov / this.reconDroneZoom;
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 12, dt);
      this.camera.updateProjectionMatrix();
    }

    let newlySpotted = 0;
    this.enemies.forEach((e) => {
      if (!e.dead && e.pos.distanceTo(this.reconDronePos) < 88) {
        if (e.spottedTimer <= 0) newlySpotted++;
        e.spottedTimer = 12;
      }
    });
    this.enemyDrones.forEach((ed) => {
      if (!ed.dead && ed.pos.distanceTo(this.reconDronePos) < 95) {
        ed.spottedTimer = 12;
      }
    });
    if (newlySpotted > 0) {
      this.pushRadio('Сокол', 'Разведчик', `Разведдрон вскрыл цели (${newlySpotted}) — метки переданы.`);
    }
  }

  private updateFpvDrone(dt: number): void {
    const { ew } = this.computeEwInterference(this.fpvDronePos);
    if (ew > 0.92) {
      this.detonateFpvDrone();
      return;
    }

    const throttle = this.keys.has('KeyW') ? 34 : this.keys.has('KeyS') ? 15 : 24;
    _v1.set(0, 0, -1).applyEuler(new THREE.Euler(this.fpvDronePitch, this.fpvDroneYaw, 0, 'YXZ'));
    this.fpvDronePos.addScaledVector(_v1, throttle * dt);

    this.fpvDroneModel.root.position.copy(this.fpvDronePos);
    this.fpvDroneModel.root.rotation.set(this.fpvDronePitch, this.fpvDroneYaw, 0, 'YXZ');
    this.fpvDroneModel.rotors.forEach((r) => (r.rotation.y += dt * 55));

    this.camera.position.copy(this.fpvDronePos);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.fpvDroneYaw;
    this.camera.rotation.x = this.fpvDronePitch;
    this.camera.rotation.z = 0;

    if (this.camera.fov !== this.settings.fov + 12) {
      this.camera.fov = this.settings.fov + 12;
      this.camera.updateProjectionMatrix();
    }

    const gy = walkableHeightAt(this.fpvDronePos.x, this.fpvDronePos.z, this.fpvDronePos.y, this.collisions).y;
    if (this.fpvDronePos.y <= gy + 0.35) {
      this.detonateFpvDrone();
      return;
    }
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.dead && e.pos.distanceTo(this.fpvDronePos) < 1.9) {
        this.detonateFpvDrone();
        return;
      }
    }
  }

  private isProbeBlocked(px: number, pz: number, py: number): boolean {
    if (!this.navGrid.isWorldWalkable(px, pz)) return true;
    for (let i = 0; i < this.collisions.cylinders.length; i++) {
      const c = this.collisions.cylinders[i];
      const dx = px - c.x;
      const dz = pz - c.z;
      const r = c.radius + 0.52;
      if (dx * dx + dz * dz < r * r) return true;
    }
    for (let i = 0; i < this.collisions.boxes.length; i++) {
      const b = this.collisions.boxes[i];
      if (b.maxY <= py + 0.35 || (b.minY ?? -10) >= py + 1.65) continue;
      if (px >= b.minX - 0.45 && px <= b.maxX + 0.45 && pz >= b.minZ - 0.45 && pz <= b.maxZ + 0.45) {
        return true;
      }
    }
    return false;
  }

  private steerViaNavPath(
    actorPos: THREE.Vector3,
    actorVel: THREE.Vector3,
    destX: number,
    destZ: number,
    path: NavPoint[],
    pathIndex: number,
    repathTimer: number,
    maxSpeed: number,
    dt: number,
    actorIndex: number,
    avoidActors: THREE.Vector3[]
  ): { path: NavPoint[]; pathIndex: number; repathTimer: number; stepX: number; stepZ: number } {
    let nextTimer = repathTimer - dt;
    let nextPath = path;
    let nextIdx = pathIndex;

    const directDist = Math.hypot(destX - actorPos.x, destZ - actorPos.z);
    if (nextTimer <= 0 || nextPath.length === 0) {
      nextTimer = 0.55 + Math.random() * 0.2;
      if (directDist > 2.2) {
        nextPath = this.navGrid.findPath(actorPos.x, actorPos.z, destX, destZ);
        nextIdx = 0;
      } else {
        nextPath = [{ x: destX, z: destZ }];
        nextIdx = 0;
      }
    }

    let wpX = destX;
    let wpZ = destZ;
    if (nextPath.length > 0) {
      while (nextIdx < nextPath.length - 1) {
        const w = nextPath[nextIdx];
        if (Math.hypot(w.x - actorPos.x, w.z - actorPos.z) < 1.6) {
          nextIdx++;
        } else {
          break;
        }
      }
      const curWp = nextPath[Math.min(nextIdx, nextPath.length - 1)];
      wpX = curWp.x;
      wpZ = curWp.z;
    }

    const dx = wpX - actorPos.x;
    const dz = wpZ - actorPos.z;
    const dist = Math.hypot(dx, dz);

    let desiredVx = 0;
    let desiredVz = 0;
    if (dist > 0.75) {
      const spd = Math.min(maxSpeed, Math.max(1.8, directDist * 1.9));
      let dirX = dx / dist;
      let dirZ = dz / dist;

      // Multi-whisker local obstacle feelers (center + left/right +/-35 deg & +/-68 deg)
      const probeNear = 1.35;
      const probeFar = 2.35;
      const centerBlocked =
        this.isProbeBlocked(actorPos.x + dirX * probeNear, actorPos.z + dirZ * probeNear, actorPos.y) ||
        (dist > 2.5 && this.isProbeBlocked(actorPos.x + dirX * probeFar, actorPos.z + dirZ * probeFar, actorPos.y));

      if (centerBlocked) {
        const baseAng = Math.atan2(dirZ, dirX);
        const testAngles = [0.58, -0.58, 1.15, -1.15, 1.65, -1.65];
        const sideBias = actorIndex % 2 === 0 ? 1 : -1;
        for (let k = 0; k < testAngles.length; k++) {
          const a = baseAng + testAngles[k] * sideBias;
          const tx = Math.cos(a);
          const tz = Math.sin(a);
          if (!this.isProbeBlocked(actorPos.x + tx * probeNear, actorPos.z + tz * probeNear, actorPos.y)) {
            dirX = tx;
            dirZ = tz;
            break;
          }
        }
        nextTimer = Math.min(nextTimer, 0.14);
      }

      desiredVx = dirX * spd;
      desiredVz = dirZ * spd;
    }

    // Local separation steering so squadmates / enemies never stack or block each other
    for (let a = 0; a < avoidActors.length; a++) {
      if (a === actorIndex) continue;
      const other = avoidActors[a];
      const sx = actorPos.x - other.x;
      const sz = actorPos.z - other.z;
      const sdSq = sx * sx + sz * sz;
      if (sdSq < 2.89 && sdSq > 0.001) {
        const sd = Math.sqrt(sdSq);
        const push = (1.7 - sd) * 2.8;
        desiredVx += (sx / sd) * push;
        desiredVz += (sz / sd) * push;
      }
    }

    const prevX = actorPos.x;
    const prevZ = actorPos.z;
    actorVel.x = THREE.MathUtils.damp(actorVel.x, desiredVx, 8, dt);
    actorVel.z = THREE.MathUtils.damp(actorVel.z, desiredVz, 8, dt);
    actorPos.x += actorVel.x * dt;
    actorPos.z += actorVel.z * dt;
    resolveCharacterCollisions(actorPos, 0.45, this.collisions);

    // Anti-stuck lateral nudge if blocked against corner/trunk
    if (dist > 1.4 && Math.hypot(actorPos.x - prevX, actorPos.z - prevZ) < maxSpeed * dt * 0.14) {
      const side = actorIndex % 2 === 0 ? 1 : -1;
      const perpX = -(dz / Math.max(0.1, dist)) * side;
      const perpZ = (dx / Math.max(0.1, dist)) * side;
      actorPos.x += perpX * maxSpeed * dt * 0.65;
      actorPos.z += perpZ * maxSpeed * dt * 0.65;
      resolveCharacterCollisions(actorPos, 0.45, this.collisions);
      nextTimer = Math.min(nextTimer, 0.08);
    }

    return {
      path: nextPath,
      pathIndex: nextIdx,
      repathTimer: nextTimer,
      stepX: dx,
      stepZ: dz,
    };
  }

  private updateSquadAI(dt: number): void {
    const liveEnemies: EnemyActor[] = [];
    for (let i = 0; i < this.enemies.length; i++) {
      if (!this.enemies[i].dead) liveEnemies.push(this.enemies[i]);
    }
    let downedAlly: SquadActor | undefined;
    _aiPositionsPool.length = 0;
    for (let i = 0; i < this.squad.length; i++) {
      const s = this.squad[i];
      if (!downedAlly && s.state === 'DOWNED') downedAlly = s;
      _aiPositionsPool.push(s.pos);
    }
    const detailDistSq = this.renderProfile.charLodDetailDist * this.renderProfile.charLodDetailDist;
    const shadowDistSq = this.renderProfile.charLodShadowDist * this.renderProfile.charLodShadowDist;

    const curZone = getZoneNameAt(this.playerPos.x, this.playerPos.z, this.mission.mapId);
    if (curZone !== this.lastZoneReported) {
      this.lastZoneReported = curZone;
      if (liveEnemies.length === 0 && Math.random() < 0.75) {
        this.pushRadio('Ворон', 'Командир', `Входим в сектор «${curZone}». Держать строй.`);
      }
    }

    for (let idx = 0; idx < this.squad.length; idx++) {
      const ally = this.squad[idx];
      applySoldierRigLOD(ally.rig, ally.pos.distanceToSquared(this.playerPos), detailDistSq, shadowDistSq);

      if (ally.muzzleTimer > 0) {
        ally.muzzleTimer -= dt;
        if (ally.muzzleTimer <= 0) ally.rig.muzzleFlash.visible = false;
      }

      if (ally.state === 'DOWNED') {
        ally.downedTimer -= dt;
        ally.rig.muzzleFlash.visible = false;
        animateSoldierRig(ally.rig, 'downed', this.elapsed, 0, dt, 0);
        if (ally.downedTimer <= 0) {
          ally.state = 'FOLLOW';
          ally.hp = 85;
          this.pushRadio(ally.callsign, ally.role, 'Вернулся в строй, продолжаю бой!');
        }
        continue;
      }

      if (ally.fireCooldown > 0) ally.fireCooldown -= dt;
      if (ally.reloadTimer > 0) ally.reloadTimer -= dt;

      // Medic runs via A* pathfinding to revive downed ally, or heals wounded player
      if (ally.classId === 'medic' && downedAlly && downedAlly.id !== ally.id) {
        ally.state = 'REVIVING';
        const d = Math.hypot(downedAlly.pos.x - ally.pos.x, downedAlly.pos.z - ally.pos.z);
        if (d > 2.2) {
          const navRes = this.steerViaNavPath(
            ally.pos,
            ally.vel,
            downedAlly.pos.x,
            downedAlly.pos.z,
            ally.path,
            ally.pathIndex,
            ally.repathTimer,
            6.2 + ally.speedBonus * 0.6,
            dt,
            idx,
            _aiPositionsPool
          );
          ally.path = navRes.path;
          ally.pathIndex = navRes.pathIndex;
          ally.repathTimer = navRes.repathTimer;
          ally.pos.y = walkableHeightAt(ally.pos.x, ally.pos.z, ally.pos.y, this.collisions).y;
          ally.rig.root.position.copy(ally.pos);
          const prevYaw = ally.yaw;
          ally.yaw = lerpAngle(ally.yaw, Math.atan2(ally.vel.x, ally.vel.z), 10, dt);
          ally.rig.root.rotation.y = ally.yaw;
          ally.phase += dt * 11;
          const motion = fillActorMotion(prevYaw, ally.yaw, ally.vel.x, ally.vel.z, dt, 0, 0);
          animateSoldierRig(ally.rig, 'run', ally.phase, 0, dt, 0, motion);
          continue;
        } else {
          const prevYaw = ally.yaw;
          ally.yaw = lerpAngle(
            ally.yaw,
            Math.atan2(downedAlly.pos.x - ally.pos.x, downedAlly.pos.z - ally.pos.z),
            10,
            dt
          );
          ally.rig.root.rotation.y = ally.yaw;
          ally.phase += dt * 4.5;
          downedAlly.downedTimer = Math.max(0, downedAlly.downedTimer - dt * 2.6);
          const motion = fillActorMotion(prevYaw, ally.yaw, 0, 0, dt, 0, 0);
          animateSoldierRig(ally.rig, 'interact', ally.phase, 0, dt, 0, motion);
          continue;
        }
      }
      if (
        ally.classId === 'medic' &&
        this.dokHealCooldown <= 0 &&
        this.hp < 50 &&
        ally.pos.distanceToSquared(this.playerPos) < 36.0
      ) {
        this.hp = Math.min(this.maxHp, this.hp + 32);
        this.dokHealCooldown = 17;
        this.audio.playPickup();
        this.pushRadio(ally.callsign, ally.role, 'Подлатал тебя, командир! Держим строй.');
      }

      let nearestEnemy: EnemyActor | null = null;
      let nearestDist = 66;
      for (let i = 0; i < liveEnemies.length; i++) {
        const d = liveEnemies[i].pos.distanceTo(ally.pos);
        if (d < nearestDist) {
          nearestDist = d;
          nearestEnemy = liveEnemies[i];
        }
      }

      let nearestDrone: EnemyDroneActor | null = null;
      if (!nearestEnemy) {
        let bestDroneDist = 60;
        for (let i = 0; i < this.enemyDrones.length; i++) {
          const ed = this.enemyDrones[i];
          if (ed.dead) continue;
          const d = ed.pos.distanceTo(ally.pos);
          if (d < bestDroneDist) {
            bestDroneDist = d;
            nearestDrone = ed;
          }
        }
      }

      if (nearestEnemy && this.squadCalloutCooldown <= 0 && Math.random() < 0.015) {
        this.squadCalloutCooldown = 16;
        nearestEnemy.spottedTimer = Math.max(nearestEnemy.spottedTimer, 8);
        const deg =
          ((Math.round(
            (Math.atan2(nearestEnemy.pos.x - this.playerPos.x, -(nearestEnemy.pos.z - this.playerPos.z)) * 180) /
              Math.PI
          ) %
            360) +
            360) %
          360;
        const dirs = ['север', 'северо-восток', 'восток', 'юго-восток', 'юг', 'юго-запад', 'запад', 'северо-запад'];
        const dirWord = dirs[Math.round(deg / 45) % 8];
        this.pushRadio(
          ally.callsign,
          ally.role,
          `Контакт! Противник на ${dirWord} (${Math.round(nearestDist)} м)!`
        );
      }

      let destX = ally.pos.x;
      let destZ = ally.pos.z;
      let maxSpeed = 5.0 + ally.speedBonus * 0.7;

      if (this.squadCommand === 'hold') {
        destX = ally.pos.x;
        destZ = ally.pos.z;
      } else if (this.squadCommand === 'move_to_point' && this.squadWaypoint) {
        const ang = (idx / this.squad.length) * Math.PI * 2;
        destX = this.squadWaypoint.x + Math.cos(ang) * 3.4;
        destZ = this.squadWaypoint.z + Math.sin(ang) * 3.4;
        maxSpeed = 5.8 + ally.speedBonus * 0.7;
      } else if (this.squadCommand === 'regroup') {
        const ang = (idx / this.squad.length) * Math.PI * 2;
        destX = this.playerPos.x + Math.cos(ang) * 2.8;
        destZ = this.playerPos.z + Math.sin(ang) * 2.8;
        maxSpeed = 6.4 + ally.speedBonus * 0.7;
      } else {
        const cos = Math.cos(this.playerYaw);
        const sin = Math.sin(this.playerYaw);
        const ox = ally.formationOffset.x * cos - ally.formationOffset.y * sin;
        const oz = ally.formationOffset.x * sin + ally.formationOffset.y * cos;
        const scoutLead = (ally.behavior === 'recon' || ally.classId === 'scout') && !nearestEnemy ? 7.5 : 0;
        const roamX = !nearestEnemy ? Math.sin(this.elapsed * 0.28 + idx * 1.9) * 1.4 : 0;
        const roamZ = !nearestEnemy ? Math.cos(this.elapsed * 0.24 + idx * 2.3) * 1.4 : 0;
        destX = this.playerPos.x + ox - Math.sin(this.playerYaw) * scoutLead + roamX;
        destZ = this.playerPos.z + oz - Math.cos(this.playerYaw) * scoutLead + roamZ;
        maxSpeed = (this.squadCommand === 'return_to_player' ? 6.8 : 5.6) + ally.speedBonus * 0.7;
      }

      // Tactical combat cover selection away from threat vector
      if (
        (nearestEnemy || nearestDrone) &&
        this.squadCommand !== 'return_to_player' &&
        this.squadCommand !== 'regroup'
      ) {
        ally.state = 'COMBAT';
        const threatPos = nearestEnemy ? nearestEnemy.pos : nearestDrone!.pos;
        if (
          !ally.targetCover ||
          Math.hypot(ally.pos.x - ally.targetCover.x, ally.pos.z - ally.targetCover.z) > 15
        ) {
          ally.targetCover = findTacticalCoverPoint(
            ally.pos,
            threatPos,
            this.collisions.covers,
            this.navGrid,
            20,
            idx - 2
          );
        }
        const coverHpThreshold =
          ally.behavior === 'defensive' ? 120 : ally.behavior === 'aggressive' ? 55 : 85;
        if (ally.targetCover && (this.squadCommand === 'hold' || ally.hp < coverHpThreshold)) {
          destX = ally.targetCover.x;
          destZ = ally.targetCover.z;
          ally.state = 'COVER';
        } else if (ally.behavior === 'aggressive' && nearestEnemy && nearestDist > 16) {
          destX = THREE.MathUtils.lerp(ally.pos.x, nearestEnemy.pos.x, 0.35);
          destZ = THREE.MathUtils.lerp(ally.pos.z, nearestEnemy.pos.z, 0.35);
        }
      } else {
        ally.targetCover = null;
        ally.state =
          this.squadCommand === 'hold'
            ? 'HOLD'
            : this.squadCommand === 'move_to_point'
            ? 'MOVE'
            : 'FOLLOW';
      }

      const distToDest = Math.hypot(destX - ally.pos.x, destZ - ally.pos.z);
      if (distToDest > 1.35) {
        const navRes = this.steerViaNavPath(
          ally.pos,
          ally.vel,
          destX,
          destZ,
          ally.path,
          ally.pathIndex,
          ally.repathTimer,
          maxSpeed,
          dt,
          idx,
          _aiPositionsPool
        );
        ally.path = navRes.path;
        ally.pathIndex = navRes.pathIndex;
        ally.repathTimer = navRes.repathTimer;
      } else {
        ally.vel.x = THREE.MathUtils.damp(ally.vel.x, 0, 10, dt);
        ally.vel.z = THREE.MathUtils.damp(ally.vel.z, 0, 10, dt);
      }

      ally.pos.y = walkableHeightAt(ally.pos.x, ally.pos.z, ally.pos.y, this.collisions).y;
      ally.rig.root.position.copy(ally.pos);

      let aimPitch = 0;
      let targetYaw = ally.yaw;
      if (nearestEnemy) {
        targetYaw = Math.atan2(nearestEnemy.pos.x - ally.pos.x, nearestEnemy.pos.z - ally.pos.z);
        ally.scanYaw = 0;
        if (ally.reloadTimer <= 0 && ally.fireCooldown <= 0 && nearestDist < (ally.classId === 'sniper' ? 76 : 58)) {
          ally.fireCooldown =
            ally.classId === 'heavy' || ally.classId === 'assault'
              ? 0.26 + Math.random() * 0.24
              : ally.classId === 'sniper'
              ? 0.72 + Math.random() * 0.35
              : 0.44 + Math.random() * 0.4;
          _v1.set(ally.pos.x, ally.pos.y + 1.35, ally.pos.z);
          _v2.set(nearestEnemy.pos.x - _v1.x, nearestEnemy.pos.y + 1.15 - _v1.y, nearestEnemy.pos.z - _v1.z);
          const rayLen = _v2.length();
          _v2.normalize();

          _raycaster.set(_v1, _v2);
          _raycaster.far = rayLen;
          const occ = _raycaster.intersectObjects(this.getOccTargets(), false);
          if (occ.length === 0) {
            _v2.x += (Math.random() - 0.5) * 0.065;
            _v2.y += (Math.random() - 0.5) * 0.04;
            _v2.z += (Math.random() - 0.5) * 0.065;
            _v2.normalize();

            const dmg =
              ally.classId === 'sniper'
                ? 34
                : ally.classId === 'heavy'
                ? 22
                : 18;
            this.spawnTracer(_v1, _v2, 120, true, dmg);
            ally.rig.muzzleFlash.visible = true;
            ally.muzzleTimer = 0.05;
            ally.shotsFired++;
            if (ally.shotsFired >= (ally.classId === 'heavy' ? 12 : 7)) {
              ally.shotsFired = 0;
              ally.reloadTimer = 1.45;
            }
            this.audio.playGunshot(false, _v1, 1.05);
            const hitChance =
              (ally.classId === 'sniper' ? 0.56 : 0.42) + ally.accuracyBonus;
            if (Math.random() < hitChance) {
              this.damageEnemy(nearestEnemy, dmg, false, _v2, false);
            }
          }
        }
      } else if (nearestDrone) {
        const ddx = nearestDrone.pos.x - ally.pos.x;
        const ddz = nearestDrone.pos.z - ally.pos.z;
        targetYaw = Math.atan2(ddx, ddz);
        aimPitch = -0.55;
        ally.scanYaw = 0;
        if (ally.reloadTimer <= 0 && ally.fireCooldown <= 0) {
          ally.fireCooldown = 0.52 + Math.random() * 0.35;
          _v1.set(ally.pos.x, ally.pos.y + 1.45, ally.pos.z);
          _v2.copy(nearestDrone.pos).sub(_v1).normalize();
          this.spawnTracer(_v1, _v2, 125, true, 15);
          ally.rig.muzzleFlash.visible = true;
          ally.muzzleTimer = 0.05;
          this.audio.playGunshot(false, _v1, 1.1);
          if (Math.random() < 0.3) {
            nearestDrone.hp -= 16;
            if (nearestDrone.hp <= 0) {
              nearestDrone.dead = true;
              this.triggerExplosion(nearestDrone.pos.clone(), 4.2, 30, false);
              this.scene.remove(nearestDrone.model.root);
              this.dronesDestroyed++;
              this.pushRadio(ally.callsign, ally.role, 'Вражеский БПЛА сбит огнём отряда!');
            }
          }
        }
      } else if (Math.hypot(ally.vel.x, ally.vel.z) > 0.7) {
        targetYaw = Math.atan2(ally.vel.x, ally.vel.z);
        ally.scanYaw = Math.sin(this.elapsed * 0.9 + ally.phase) * 0.32;
      } else {
        // Stationary perimeter scan look-around
        ally.scanYaw = Math.sin(this.elapsed * 0.75 + ally.phase) * 0.58;
      }

      const prevYaw = ally.yaw;
      ally.yaw = lerpAngle(ally.yaw, targetYaw, 10, dt);
      ally.rig.root.rotation.y = ally.yaw;
      const moveSpeed = Math.hypot(ally.vel.x, ally.vel.z);
      ally.phase += dt * (moveSpeed > 4.6 ? 11 : moveSpeed > 0.55 ? 7 : 2.6);
      const animMode =
        moveSpeed > 4.6
          ? 'run'
          : moveSpeed > 0.55
          ? 'walk'
          : ally.reloadTimer > 0
          ? 'reload'
          : ally.state === 'COMBAT' || ally.state === 'COVER'
          ? 'crouch'
          : 'idle';
      const motion = fillActorMotion(prevYaw, ally.yaw, ally.vel.x, ally.vel.z, dt, 0, ally.muzzleTimer > 0 ? 1 : 0);
      animateSoldierRig(ally.rig, animMode, ally.phase, aimPitch, dt, ally.scanYaw, motion);
    }
  }

  private updateEnemyAI(dt: number): void {
    const diffFireScale =
      this.settings.difficulty === 'recruit' ? 1.45 : this.settings.difficulty === 'veteran' ? 0.72 : 1.0;
    const diffDmgScale =
      this.settings.difficulty === 'recruit' ? 0.65 : this.settings.difficulty === 'veteran' ? 1.3 : 1.0;

    _aiPositionsPool.length = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      _aiPositionsPool.push(this.enemies[i].pos);
    }

    const detailDistSq = this.renderProfile.charLodDetailDist * this.renderProfile.charLodDetailDist;
    const shadowDistSq = this.renderProfile.charLodShadowDist * this.renderProfile.charLodShadowDist;
    const maxUpdateDistSq = this.renderProfile.maxActorUpdateDist * this.renderProfile.maxActorUpdateDist;
    const losBucket = Math.floor(this.elapsed * 8) & 3;
    const occTargets = this.getOccTargets();

    const charStealth = this.activeLoadout.character
      ? computeCharacterStats(this.activeLoadout.character).stealthPct / 100
      : UNIFORMS[this.activeLoadout.uniform].stealthBonus;
    const stealthFactor = 1 - Math.max(UNIFORMS[this.activeLoadout.uniform].stealthBonus, charStealth);
    const detectRange =
      (this.stance === 'prone' ? 28 : 54) *
      stealthFactor *
      (this.activeTimeOfDay === 'night' ? 0.84 : 1.0);

    let droneSpottedPlayer = false;
    for (let d = 0; d < this.enemyDrones.length; d++) {
      const ed = this.enemyDrones[d];
      if (!ed.dead && !ed.isFpv && ed.pos.distanceToSquared(this.playerPos) < 44 * 44) {
        droneSpottedPlayer = true;
        break;
      }
    }

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const en = this.enemies[i];
      if (en.muzzleTimer > 0) {
        en.muzzleTimer -= dt;
        if (en.muzzleTimer <= 0) en.rig.muzzleFlash.visible = false;
      }
      if (en.flinchTimer > 0) en.flinchTimer -= dt;

      if (en.dead) {
        en.deathTimer += dt;
        if (en.ragdoll && en.ragdoll.active) {
          stepSoldierRagdoll(en.ragdoll, dt, this.collisions);
          syncRagdollToRig(en.ragdoll, en.rig);
        } else if (!en.ragdoll) {
          animateSoldierRig(en.rig, 'downed', 0, 0, dt, 0);
        }
        if (en.deathTimer > 9) {
          this.scene.remove(en.rig.root);
          this.enemies.splice(i, 1);
        }
        continue;
      }

      if (en.spottedTimer > 0) en.spottedTimer = Math.max(0, en.spottedTimer - dt);
      if (en.fireCooldown > 0) en.fireCooldown -= dt;
      if (en.reloadTimer > 0) en.reloadTimer -= dt;

      const distToPlayerSq = en.pos.distanceToSquared(this.playerPos);
      applySoldierRigLOD(en.rig, distToPlayerSq, detailDistSq, shadowDistSq);

      if (!en.alerted && distToPlayerSq > maxUpdateDistSq && this.gameMode !== 'defense') {
        continue;
      }

      const distToPlayer = Math.sqrt(distToPlayerSq);
      if (distToPlayer < detectRange && (distToPlayer < 26 || (i & 3) === losBucket)) {
        _v1.set(en.pos.x, en.pos.y + 1.45, en.pos.z);
        _v2.set(
          this.playerPos.x - _v1.x,
          this.playerPos.y + this.eyeHeight * 0.85 - _v1.y,
          this.playerPos.z - _v1.z
        );
        const l = _v2.length();
        _v2.normalize();
        _raycaster.set(_v1, _v2);
        _raycaster.far = l;
        const occ = _raycaster.intersectObjects(occTargets, false);
        if (occ.length === 0) {
          en.alerted = true;
          en.alertTimer = 16;
          // Coordinate fireteam alertness when target is spotted
          for (let p = 0; p < this.enemies.length; p++) {
            const peer = this.enemies[p];
            if (!peer.dead && peer !== en && peer.pos.distanceToSquared(en.pos) < 324) {
              peer.alerted = true;
              peer.alertTimer = Math.max(peer.alertTimer, 13);
            }
          }
        }
      }

      if (droneSpottedPlayer && distToPlayer < 72) {
        en.alerted = true;
        en.alertTimer = 10;
      }

      if (en.alertTimer > 0) {
        en.alertTimer -= dt;
        if (en.alertTimer <= 0) en.alerted = false;
      }

      let targetPos = this.playerPos;
      let targetIsPlayer = true;
      let targetSquad: SquadActor | null = null;
      let bestDist = distToPlayer;

      this.squad.forEach((al) => {
        if (al.state === 'DOWNED') return;
        const d = al.pos.distanceTo(en.pos);
        if (d < bestDist * 0.88) {
          bestDist = d;
          targetPos = al.pos;
          targetIsPlayer = false;
          targetSquad = al;
        }
      });

      let targetYaw = en.yaw;
      let isCrouchingBehindCover = false;
      let desiredDestX = en.pos.x;
      let desiredDestZ = en.pos.z;
      let maxSpeed = 3.2;
      let wantsMove = false;

      // Grenade evasion
      let evadingGrenade = false;
      for (let g = 0; g < this.grenades.length; g++) {
        const gd = en.pos.distanceTo(this.grenades[g].pos);
        if (gd < 9.5) {
          const ax = en.pos.x - this.grenades[g].pos.x;
          const az = en.pos.z - this.grenades[g].pos.z;
          const alen = Math.max(0.1, Math.hypot(ax, az));
          desiredDestX = en.pos.x + (ax / alen) * 9;
          desiredDestZ = en.pos.z + (az / alen) * 9;
          maxSpeed = 5.6;
          wantsMove = true;
          targetYaw = Math.atan2(ax, az);
          en.alerted = true;
          en.alertTimer = 15;
          evadingGrenade = true;
          break;
        }
      }

      if (!evadingGrenade && !en.alerted) {
        if (this.gameMode === 'defense') {
          desiredDestX = 0;
          desiredDestZ = 8;
          maxSpeed = 2.8;
          wantsMove = true;
          targetYaw = Math.atan2(desiredDestX - en.pos.x, desiredDestZ - en.pos.z);
        } else {
          const pdx = en.patrolTarget.x - en.pos.x;
          const pdz = en.patrolTarget.z - en.pos.z;
          const pdist = Math.hypot(pdx, pdz);
          if (pdist < 2.0) {
            en.patrolTarget.set(
              THREE.MathUtils.clamp(en.patrolAnchor.x + (Math.random() - 0.5) * 24, PLAYABLE_BOUNDS.minX + 8, PLAYABLE_BOUNDS.maxX - 8),
              0,
              THREE.MathUtils.clamp(en.patrolAnchor.z + (Math.random() - 0.5) * 24, PLAYABLE_BOUNDS.minZ + 8, PLAYABLE_BOUNDS.maxZ - 8)
            );
          } else {
            desiredDestX = en.patrolTarget.x;
            desiredDestZ = en.patrolTarget.z;
            maxSpeed = 2.2;
            wantsMove = true;
            targetYaw = Math.atan2(pdx, pdz);
          }
        }
        en.scanYaw = Math.sin(this.elapsed * 0.7 + en.phase) * 0.52;
      } else if (!evadingGrenade) {
        const tdx = targetPos.x - en.pos.x;
        const tdz = targetPos.z - en.pos.z;
        const tdist = Math.max(0.1, Math.hypot(tdx, tdz));
        targetYaw = Math.atan2(tdx, tdz);
        en.scanYaw = 0;

        if (!en.coverSpot && (en.hp < en.maxHp * 0.88 || en.reloadTimer > 0)) {
          const candCover = findTacticalCoverPoint(
            en.pos,
            targetPos,
            this.collisions.covers,
            this.navGrid,
            22,
            en.flankSide * 1.4
          );
          if (candCover) {
            let spotFree = true;
            for (let p = 0; p < this.enemies.length; p++) {
              const peer = this.enemies[p];
              if (peer !== en && !peer.dead && peer.pos.distanceToSquared(en.pos) < 300) {
                if (Math.hypot(peer.pos.x - candCover.x, peer.pos.z - candCover.z) < 2.1) {
                  spotFree = false;
                  break;
                }
              }
            }
            if (spotFree) en.coverSpot = candCover;
          }
        }

        if (en.coverSpot) {
          const cd = Math.hypot(en.coverSpot.x - en.pos.x, en.coverSpot.z - en.pos.z);
          if (cd > 1.4) {
            desiredDestX = en.coverSpot.x;
            desiredDestZ = en.coverSpot.z;
            maxSpeed = 4.6;
            wantsMove = true;
          } else {
            en.coverTimer += dt;
            isCrouchingBehindCover = en.reloadTimer > 0 || en.coverTimer % 3.4 < 1.35;
          }
        } else {
          const preferredRange =
            en.archetype === 'marksman' ? 42 : en.archetype === 'assault' ? 16 : 25;
          const fwdX = tdx / tdist;
          const fwdZ = tdz / tdist;
          if (tdist > preferredRange + 4) {
            const flankOffset =
              en.archetype === 'assault'
                ? en.flankSide * 7.5 + Math.sin(this.elapsed * 0.45 + i) * 2.5
                : en.flankSide * 3.8;
            desiredDestX = en.pos.x + fwdX * 8 - fwdZ * flankOffset;
            desiredDestZ = en.pos.z + fwdZ * 8 + fwdX * flankOffset;
            maxSpeed = en.archetype === 'assault' ? 4.6 : 3.4;
            wantsMove = true;
          } else if (tdist < preferredRange - 8 || (en.archetype === 'marksman' && tdist < 17)) {
            desiredDestX = en.pos.x - fwdX * 8 - fwdZ * en.flankSide * 3.2;
            desiredDestZ = en.pos.z - fwdZ * 8 + fwdX * en.flankSide * 3.2;
            maxSpeed = 3.3;
            wantsMove = true;
          }
        }

        if (en.reloadTimer <= 0 && !isCrouchingBehindCover && en.fireCooldown <= 0 && tdist < 68) {
          if (en.burstLeft <= 0) {
            en.burstLeft = en.archetype === 'marksman' ? 1 : 3;
            en.burstsFired++;
          }
          en.burstLeft--;
          if (en.burstLeft === 0 && en.burstsFired >= (en.archetype === 'marksman' ? 4 : 3)) {
            en.burstsFired = 0;
            en.reloadTimer = 1.65;
          }
          en.fireCooldown =
            en.burstLeft > 0
              ? 0.14
              : (en.archetype === 'marksman' ? 1.85 : 1.05 + Math.random() * 0.7) * diffFireScale;

          _v1.set(en.pos.x, en.pos.y + 1.38, en.pos.z);
          _v2.set(
            targetPos.x,
            targetPos.y + (targetIsPlayer ? this.eyeHeight * 0.8 : 1.2),
            targetPos.z
          );
          _v3.copy(_v2).sub(_v1);
          const rayLen = _v3.length();
          _v3.normalize();

          _raycaster.set(_v1, _v3);
          _raycaster.far = rayLen;
          const occHit = _raycaster.intersectObjects(occTargets, false);
          if (occHit.length === 0) {
            const spread = en.archetype === 'marksman' ? 0.04 : 0.095;
            _v3.x += (Math.random() - 0.5) * spread;
            _v3.y += (Math.random() - 0.5) * spread * 0.6;
            _v3.z += (Math.random() - 0.5) * spread;
            _v3.normalize();

            this.spawnTracer(_v1, _v3, 110, false, 11 * diffDmgScale);
            en.rig.muzzleFlash.visible = true;
            en.muzzleTimer = 0.05;
            this.audio.playGunshot(false, _v1, 0.88);

            const stanceCoverFactor =
              targetIsPlayer && this.stance === 'prone'
                ? 0.42
                : targetIsPlayer && this.stance === 'crouch'
                ? 0.68
                : 1.0;
            const hitProb = Math.max(0.08, (0.4 - tdist * 0.0045) * stanceCoverFactor);
            if (Math.random() < hitProb) {
              if (targetIsPlayer) {
                this.applyPlayerDamage(
                  (en.archetype === 'marksman' ? 16 : 9) * diffDmgScale,
                  en.pos
                );
              } else if (targetSquad) {
                (targetSquad as SquadActor).hp -= 12 * diffDmgScale;
                if ((targetSquad as SquadActor).hp <= 0) {
                  (targetSquad as SquadActor).hp = 0;
                  (targetSquad as SquadActor).state = 'DOWNED';
                  (targetSquad as SquadActor).downedTimer = 14;
                  this.pushRadio(
                    (targetSquad as SquadActor).callsign,
                    (targetSquad as SquadActor).role,
                    'Я ранен! Вышел из строя, нужно прикрытие!',
                    'alert'
                  );
                }
              }
            }
          }
        }
      }

      if (wantsMove) {
        const navRes = this.steerViaNavPath(
          en.pos,
          en.vel,
          desiredDestX,
          desiredDestZ,
          en.path,
          en.pathIndex,
          en.repathTimer,
          maxSpeed,
          dt,
          i,
          _aiPositionsPool
        );
        en.path = navRes.path;
        en.pathIndex = navRes.pathIndex;
        en.repathTimer = navRes.repathTimer;
      } else {
        en.vel.x = THREE.MathUtils.damp(en.vel.x, 0, 10, dt);
        en.vel.z = THREE.MathUtils.damp(en.vel.z, 0, 10, dt);
      }

      en.pos.y = walkableHeightAt(en.pos.x, en.pos.z, en.pos.y, this.collisions).y;
      en.rig.root.position.copy(en.pos);
      const prevYaw = en.yaw;
      en.yaw = lerpAngle(en.yaw, targetYaw, 9, dt);
      en.rig.root.rotation.y = en.yaw;

      const spd = Math.hypot(en.vel.x, en.vel.z);
      en.phase += dt * (spd > 3.5 ? 10 : spd > 0.4 ? 6.5 : 2.6);
      const animMode =
        spd > 3.6
          ? 'run'
          : spd > 0.4
          ? 'walk'
          : en.reloadTimer > 0
          ? 'reload'
          : isCrouchingBehindCover || en.flinchTimer > 0
          ? 'crouch'
          : 'idle';
      const motion = fillActorMotion(
        prevYaw,
        en.yaw,
        en.vel.x,
        en.vel.z,
        dt,
        en.flinchTimer > 0 ? 1 : 0,
        en.muzzleTimer > 0 ? 1 : 0
      );
      animateSoldierRig(
        en.rig,
        animMode,
        en.phase,
        en.flinchTimer > 0 ? -0.35 : 0,
        dt,
        en.scanYaw,
        motion
      );
    }
  }

  private updateEnemyDrones(dt: number): void {
    for (let i = this.enemyDrones.length - 1; i >= 0; i--) {
      const ed = this.enemyDrones[i];
      if (ed.dead) continue;
      if (ed.spottedTimer > 0) ed.spottedTimer = Math.max(0, ed.spottedTimer - dt);

      ed.model.rotors.forEach((r) => (r.rotation.y += dt * 45));

      if (!ed.isFpv) {
        ed.orbitAngle += dt * 0.45;
        const tx = ed.orbitCenter.x + Math.cos(ed.orbitAngle) * 24;
        const tz = ed.orbitCenter.z + Math.sin(ed.orbitAngle) * 24;
        const ty = groundHeightAt(tx, tz) + 19;
        ed.pos.set(tx, ty, tz);
        ed.model.root.position.copy(ed.pos);
        ed.model.root.rotation.y = -ed.orbitAngle;
      } else {
        _v1.copy(this.playerPos).add(new THREE.Vector3(0, 1.2, 0)).sub(ed.pos);
        const dist = _v1.length();
        if (dist < 2.2) {
          ed.dead = true;
          this.scene.remove(ed.model.root);
          this.triggerExplosion(ed.pos.clone(), 8.5, 42, false);
          this.pushRadio('Сокол', 'Разведчик', 'Удар вражеского FPV-дрона рядом!', 'alert');
          continue;
        }
        _v1.normalize();
        const speed = dist < 24 ? 15.5 : 10.5;
        ed.pos.addScaledVector(_v1, speed * dt);
        const minGy = groundHeightAt(ed.pos.x, ed.pos.z) + 0.8;
        if (ed.pos.y < minGy) ed.pos.y = minGy;
        ed.model.root.position.copy(ed.pos);
        ed.model.root.lookAt(this.playerPos.x, this.playerPos.y + 1.2, this.playerPos.z);
      }
    }
  }

  private findNearestEnemyDrone(): { pos: THREE.Vector3; isFpv: boolean; distance: number } | null {
    let best: { pos: THREE.Vector3; isFpv: boolean; distance: number } | null = null;
    for (let i = 0; i < this.enemyDrones.length; i++) {
      const ed = this.enemyDrones[i];
      if (ed.dead) continue;
      const d = ed.pos.distanceTo(this.playerPos);
      if (!best || d < best.distance) {
        best = { pos: ed.pos, isFpv: ed.isFpv, distance: d };
      }
    }
    return best;
  }

  private updateTracers(dt: number): void {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.life -= dt;
      tr.pos.addScaledVector(tr.vel, dt);
      tr.mesh.position.copy(tr.pos);
      const gy = walkableHeightAt(tr.pos.x, tr.pos.z, tr.pos.y + 0.4, this.collisions).y;
      if (tr.life <= 0 || tr.pos.y <= gy) {
        if (tr.pos.y <= gy) {
          this.vfxPools.spawnSmoke(
            tr.pos.x,
            gy + 0.15,
            tr.pos.z,
            0,
            0.9,
            0,
            0x9b927d,
            0.35,
            0.95,
            0.4,
            0.45,
            0.1,
            0
          );
        }
        this.scene.remove(tr.mesh);
        this.tracers.splice(i, 1);
      }
    }
  }

  private updateCasings(dt: number): void {
    for (let i = this.casings.length - 1; i >= 0; i--) {
      const c = this.casings[i];
      c.life -= dt;
      c.vel.y -= 9.8 * dt;
      c.mesh.position.addScaledVector(c.vel, dt);
      c.mesh.rotation.x += c.rotVel.x * dt;
      c.mesh.rotation.y += c.rotVel.y * dt;
      const gy = walkableHeightAt(c.mesh.position.x, c.mesh.position.z, c.mesh.position.y + 0.3, this.collisions).y;
      if (c.mesh.position.y < gy + 0.02) {
        c.mesh.position.y = gy + 0.02;
        c.vel.multiplyScalar(0.25);
        c.vel.y = Math.abs(c.vel.y) * 0.4;
      }
      if (c.life <= 0) {
        this.scene.remove(c.mesh);
        this.casings.splice(i, 1);
      }
    }
  }

  private updateGrenades(dt: number): void {
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i];
      g.fuse -= dt;
      g.vel.y -= 15.5 * dt;
      g.pos.addScaledVector(g.vel, dt);
      resolveSphereWorld(g.pos, g.vel, 0.08, 0.42, this.collisions);
      g.mesh.position.copy(g.pos);
      g.mesh.rotation.x += dt * 7;
      if (g.fuse <= 0) {
        this.scene.remove(g.mesh);
        this.grenades.splice(i, 1);
        this.triggerExplosion(g.pos, 10.5, 145, true);
      }
    }
  }

  private updateDebris(dt: number): void {
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const db = this.debris[i];
      db.life += dt;
      if (db.life >= db.maxLife) {
        this.scene.remove(db.mesh);
        this.debris.splice(i, 1);
        continue;
      }
      db.vel.y -= 16.5 * dt;
      db.pos.addScaledVector(db.vel, dt);
      const hit = resolveSphereWorld(db.pos, db.vel, db.radius, 0.34, this.collisions);
      if (hit && db.vel.lengthSq() < 0.4) {
        db.rotVel.multiplyScalar(0.75);
      }
      db.mesh.position.copy(db.pos);
      db.mesh.rotation.x += db.rotVel.x * dt;
      db.mesh.rotation.y += db.rotVel.y * dt;
      db.mesh.rotation.z += db.rotVel.z * dt;
    }
  }

  private updateVehicle(dt: number): void {
    const v = this.activeVehicle;
    if (!v || v.hp <= 0) {
      if (v) this.exitVehicle();
      return;
    }
    if (v.fireCooldown > 0) v.fireCooldown -= dt;

    const fwdInput =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const turnInput =
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0) -
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0);

    const prevX = v.pos.x;
    const prevZ = v.pos.z;

    if (v.spec.isAircraft) {
      const climbInput =
        (this.keys.has('Space') ? 1 : 0) -
        (this.keys.has('ControlLeft') || this.keys.has('KeyC') ? 1 : 0);

      const targetSpeed =
        fwdInput > 0
          ? v.spec.maxSpeed
          : fwdInput < 0
          ? -v.spec.reverseSpeed
          : 0;
      v.speed = THREE.MathUtils.damp(v.speed, targetSpeed, 3.2, dt);
      v.yaw += turnInput * v.spec.turnSpeed * dt;
      this.playerYaw += turnInput * v.spec.turnSpeed * dt;

      const fx = Math.sin(v.yaw);
      const fz = Math.cos(v.yaw);
      v.pos.x += fx * v.speed * dt;
      v.pos.z += fz * v.speed * dt;
      v.pos.x = THREE.MathUtils.clamp(v.pos.x, PLAYABLE_BOUNDS.minX + 10, PLAYABLE_BOUNDS.maxX - 10);
      v.pos.z = THREE.MathUtils.clamp(v.pos.z, PLAYABLE_BOUNDS.minZ + 10, PLAYABLE_BOUNDS.maxZ - 10);

      const groundY = walkableHeightAt(v.pos.x, v.pos.z, v.pos.y + 4, this.collisions).y;
      v.vel.y = THREE.MathUtils.damp(v.vel.y, climbInput * 12, 5, dt);
      v.pos.y = THREE.MathUtils.clamp(v.pos.y + v.vel.y * dt, groundY + 0.15, groundY + 68);

      v.pitch = THREE.MathUtils.damp(v.pitch, (v.speed / v.spec.maxSpeed) * 0.2, 5, dt);
      v.roll = THREE.MathUtils.damp(v.roll, -turnInput * 0.22, 5, dt);

      if (v.model.mainRotor) v.model.mainRotor.rotation.y += dt * 28;
      if (v.model.tailRotor) v.model.tailRotor.rotation.x += dt * 40;
    } else {
      const targetSpeed =
        fwdInput > 0
          ? v.spec.maxSpeed
          : fwdInput < 0
          ? -v.spec.reverseSpeed
          : 0;
      const accelRate = fwdInput !== 0 ? v.spec.accel * 0.28 : 3.4;
      v.speed = THREE.MathUtils.damp(v.speed, targetSpeed, accelRate, dt);

      const speedFactor = THREE.MathUtils.clamp(Math.abs(v.speed) / 4.5, 0, 1);
      const dirSign = v.speed >= -0.2 ? 1 : -1;
      const deltaYaw = turnInput * v.spec.turnSpeed * speedFactor * dirSign * dt;
      v.yaw += deltaYaw;
      this.playerYaw += deltaYaw;

      const fx = Math.sin(v.yaw);
      const fz = Math.cos(v.yaw);
      v.pos.x += fx * v.speed * dt;
      v.pos.z += fz * v.speed * dt;

      resolveCharacterCollisions(v.pos, v.kind === 'atv' ? 1.0 : 1.75, this.collisions);
      v.pos.x = THREE.MathUtils.clamp(v.pos.x, PLAYABLE_BOUNDS.minX + 6, PLAYABLE_BOUNDS.maxX - 6);
      v.pos.z = THREE.MathUtils.clamp(v.pos.z, PLAYABLE_BOUNDS.minZ + 6, PLAYABLE_BOUNDS.maxZ - 6);

      const floor = walkableHeightAt(v.pos.x, v.pos.z, v.pos.y + 3, this.collisions);
      v.pos.y = THREE.MathUtils.damp(v.pos.y, floor.y, 16, dt);

      const aheadY = walkableHeightAt(v.pos.x + fx * 1.5, v.pos.z + fz * 1.5, v.pos.y + 3, this.collisions).y;
      const behindY = walkableHeightAt(v.pos.x - fx * 1.5, v.pos.z - fz * 1.5, v.pos.y + 3, this.collisions).y;
      v.pitch = THREE.MathUtils.damp(v.pitch, Math.atan2(behindY - aheadY, 3.0), 8, dt);
      v.roll = THREE.MathUtils.damp(v.roll, -turnInput * speedFactor * 0.08, 8, dt);

      // Spin wheels & steer front wheels
      const wheelRot = (v.speed * dt) / (v.kind === 'apc' ? 0.54 : v.kind === 'atv' ? 0.34 : 0.45);
      v.model.wheels.forEach((w) => {
        w.rotation.x += wheelRot;
      });
      v.steerAngle = THREE.MathUtils.damp(v.steerAngle, turnInput * 0.42, 10, dt);
      v.model.frontWheels.forEach((fw) => {
        fw.rotation.y = v.steerAngle;
      });

      // Aim APC turret toward player look direction
      if (v.model.turretPivot) {
        const desiredTurretLocalYaw = this.playerYaw + Math.PI - v.yaw;
        v.turretYaw = lerpAngle(v.turretYaw, desiredTurretLocalYaw, 10, dt);
        v.model.turretPivot.rotation.y = v.turretYaw;
      }

      // Ram enemies with fast vehicle
      if (Math.abs(v.speed) > 6.5) {
        const hitRadius = v.kind === 'atv' ? 1.5 : 2.3;
        for (let i = 0; i < this.enemies.length; i++) {
          const en = this.enemies[i];
          if (!en.dead && en.pos.distanceTo(v.pos) < hitRadius) {
            this.damageEnemy(en, 140, true, new THREE.Vector3(fx, 0.25, fz), false);
            this.hitMarkerTimer = 0.14;
          }
        }
      }
    }

    const movedDist = Math.hypot(v.pos.x - prevX, v.pos.z - prevZ);
    this.vehiclesDrivenMeters += movedDist;

    v.model.root.position.copy(v.pos);
    v.model.root.rotation.order = 'YXZ';
    v.model.root.rotation.y = v.yaw;
    v.model.root.rotation.x = v.pitch;
    v.model.root.rotation.z = v.roll;

    this.playerPos.copy(v.pos);

    // Third-person chase camera behind look direction
    const camDist = v.kind === 'heli' ? 13.5 : v.kind === 'apc' || v.kind === 'truck' ? 9.5 : v.kind === 'atv' ? 5.8 : 7.5;
    const camHeight = v.kind === 'heli' ? 4.4 : v.kind === 'atv' ? 2.4 : 3.2;
    _forward.set(-Math.sin(this.playerYaw), 0, -Math.cos(this.playerYaw)).normalize();
    const pitchLift = Math.sin(this.playerPitch) * camDist * 0.65;
    const camX = v.pos.x - _forward.x * camDist;
    const camZ = v.pos.z - _forward.z * camDist;
    const minCamFloor = walkableHeightAt(camX, camZ, v.pos.y + 8, this.collisions).y + 1.0;
    const camY = Math.max(minCamFloor, v.pos.y + camHeight + pitchLift);

    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(v.pos.x + _forward.x * 5, v.pos.y + 1.7, v.pos.z + _forward.z * 5);

    if (Math.abs(this.camera.fov - this.settings.fov) > 0.2) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, this.settings.fov, 10, dt);
      this.camera.updateProjectionMatrix();
    }
  }

  private updateAllyPatrols(dt: number): void {
    const liveEnemies: EnemyActor[] = [];
    for (let i = 0; i < this.enemies.length; i++) {
      if (!this.enemies[i].dead) liveEnemies.push(this.enemies[i]);
    }
    _aiPositionsPool.length = 0;
    for (let i = 0; i < this.allyPatrols.length; i++) {
      if (!this.allyPatrols[i].dead) _aiPositionsPool.push(this.allyPatrols[i].pos);
    }
    const detailDistSq = this.renderProfile.charLodDetailDist * this.renderProfile.charLodDetailDist;
    const shadowDistSq = this.renderProfile.charLodShadowDist * this.renderProfile.charLodShadowDist;
    const occTargets = this.getOccTargets();

    for (let i = this.allyPatrols.length - 1; i >= 0; i--) {
      const al = this.allyPatrols[i];
      if (al.muzzleTimer > 0) {
        al.muzzleTimer -= dt;
        if (al.muzzleTimer <= 0) al.rig.muzzleFlash.visible = false;
      }
      if (al.dead) {
        al.deathTimer += dt;
        if (al.ragdoll && al.ragdoll.active) {
          stepSoldierRagdoll(al.ragdoll, dt, this.collisions);
          syncRagdollToRig(al.ragdoll, al.rig);
        }
        if (al.deathTimer > 9) {
          this.scene.remove(al.rig.root);
          this.allyPatrols.splice(i, 1);
        }
        continue;
      }

      applySoldierRigLOD(al.rig, al.pos.distanceToSquared(this.playerPos), detailDistSq, shadowDistSq);

      if (al.fireCooldown > 0) al.fireCooldown -= dt;

      if (this.gameMode === 'skirmish') {
        const nextCp = this.capturePoints.find((cp) => !cp.captured);
        if (nextCp) {
          al.targetX = nextCp.x + ((i % 3) - 1) * 4;
          al.targetZ = nextCp.z + (i % 2) * 3;
        }
      }

      let nearestEnemy: EnemyActor | null = null;
      let nearestDist = 58;
      for (let eIdx = 0; eIdx < liveEnemies.length; eIdx++) {
        const d = liveEnemies[eIdx].pos.distanceTo(al.pos);
        if (d < nearestDist) {
          nearestDist = d;
          nearestEnemy = liveEnemies[eIdx];
        }
      }

      const distGoal = Math.hypot(al.targetX - al.pos.x, al.targetZ - al.pos.z);
      if (distGoal > 3.5 && (!nearestEnemy || nearestDist > 24)) {
        const navRes = this.steerViaNavPath(
          al.pos,
          al.vel,
          al.targetX,
          al.targetZ,
          al.path,
          al.pathIndex,
          al.repathTimer,
          4.4,
          dt,
          i,
          _aiPositionsPool
        );
        al.path = navRes.path;
        al.pathIndex = navRes.pathIndex;
        al.repathTimer = navRes.repathTimer;
      } else {
        al.vel.x = THREE.MathUtils.damp(al.vel.x, 0, 10, dt);
        al.vel.z = THREE.MathUtils.damp(al.vel.z, 0, 10, dt);
      }

      al.pos.y = walkableHeightAt(al.pos.x, al.pos.z, al.pos.y, this.collisions).y;
      al.rig.root.position.copy(al.pos);

      let targetYaw = al.yaw;
      if (nearestEnemy) {
        targetYaw = Math.atan2(nearestEnemy.pos.x - al.pos.x, nearestEnemy.pos.z - al.pos.z);
        if (al.fireCooldown <= 0) {
          al.fireCooldown = 0.52 + Math.random() * 0.45;
          _v1.set(al.pos.x, al.pos.y + 1.35, al.pos.z);
          _v2.set(nearestEnemy.pos.x - _v1.x, nearestEnemy.pos.y + 1.15 - _v1.y, nearestEnemy.pos.z - _v1.z);
          const rayLen = _v2.length();
          _v2.normalize();
          _raycaster.set(_v1, _v2);
          _raycaster.far = rayLen;
          if (_raycaster.intersectObjects(occTargets, false).length === 0) {
            this.spawnTracer(_v1, _v2, 118, true, 16);
            al.rig.muzzleFlash.visible = true;
            al.muzzleTimer = 0.05;
            this.audio.playGunshot(false, _v1, 1.0);
            if (Math.random() < 0.38) {
              this.damageEnemy(nearestEnemy, 16, false, _v2, false);
            }
          }
        }
      } else if (Math.hypot(al.vel.x, al.vel.z) > 0.5) {
        targetYaw = Math.atan2(al.vel.x, al.vel.z);
      }

      const prevYaw = al.yaw;
      al.yaw = lerpAngle(al.yaw, targetYaw, 9, dt);
      al.rig.root.rotation.y = al.yaw;
      const spd = Math.hypot(al.vel.x, al.vel.z);
      al.phase += dt * (spd > 3.6 ? 10 : spd > 0.4 ? 6.5 : 2.5);
      const motion = fillActorMotion(prevYaw, al.yaw, al.vel.x, al.vel.z, dt, 0, al.muzzleTimer > 0 ? 1 : 0);
      animateSoldierRig(
        al.rig,
        spd > 3.6 ? 'run' : spd > 0.4 ? 'walk' : 'idle',
        al.phase,
        0,
        dt,
        0,
        motion
      );
    }
  }

  private updateLivingWorld(dt: number): void {
    if (this.gameMode === 'training') return;

    this.randomEventTimer -= dt;
    if (this.randomEventTimer <= 0) {
      this.randomEventTimer = 28 + Math.random() * 14;
      const roll = Math.floor(Math.random() * 5);
      if (roll === 0) {
        const dropX = THREE.MathUtils.clamp(
          this.playerPos.x + (Math.random() - 0.5) * 28,
          PLAYABLE_BOUNDS.minX + 16,
          PLAYABLE_BOUNDS.maxX - 16
        );
        const dropZ = THREE.MathUtils.clamp(
          this.playerPos.z + 18 + Math.random() * 16,
          PLAYABLE_BOUNDS.minZ + 16,
          PLAYABLE_BOUNDS.maxZ - 16
        );
        this.spawnPickupAt(`supply-${Date.now()}`, Math.random() < 0.5 ? 'ammo' : 'medkit', dropX, dropZ);
        this.activeEventBanner = 'Сброшен контейнер снабжения союзной авиации';
        this.eventBannerTimer = 6.5;
        this.pushRadio('Борт-07', 'Авиация', 'Сброс контейнера боеприпасов в вашем квадрате!', 'event');
      } else if (roll === 1 && this.enemies.filter((e) => !e.dead).length < 16) {
        const fx = THREE.MathUtils.clamp(
          this.playerPos.x + (Math.random() > 0.5 ? 42 : -42),
          PLAYABLE_BOUNDS.minX + 12,
          PLAYABLE_BOUNDS.maxX - 12
        );
        const fz = THREE.MathUtils.clamp(
          this.playerPos.z + 32,
          PLAYABLE_BOUNDS.minZ + 12,
          PLAYABLE_BOUNDS.maxZ - 12
        );
        this.spawnEnemyWave({ count: 3, centerX: fx, centerZ: fz, spread: 16 });
        this.activeEventBanner = 'Разведка: обнаружен фланговый патруль противника';
        this.eventBannerTimer = 6.0;
        this.pushRadio('Сокол', 'Разведчик', 'С фланга выдвинулся свежий дозор противника!', 'alert');
      } else if (roll === 2 && this.enemyDrones.filter((d) => !d.dead).length < 3) {
        const fx = THREE.MathUtils.clamp(this.playerPos.x + (Math.random() - 0.5) * 35, -80, 80);
        const fz = THREE.MathUtils.clamp(this.playerPos.z + 45, -90, 90);
        this.spawnEnemyWave({ count: 0, centerX: fx, centerZ: fz, spread: 8, includeFpv: true });
        this.activeEventBanner = 'Внимание: воздушная тревога FPV-дронов';
        this.eventBannerTimer = 5.5;
      } else if (roll === 3 && !this.isMultiplayer) {
        if (this.interactiveWorld.spawnOverflightEvent(this.playerPos)) {
          this.activeEventBanner = 'Радар: зафиксирован пролёт БПЛА «Герань»';
          this.eventBannerTimer = 5.5;
        }
      } else if (this.gameMode === 'freeroam' || this.gameMode === 'survival') {
        const weathers: WeatherMode[] = ['clear', 'mist', 'overcast', 'rain', 'storm'];
        this.activeWeather = weathers[Math.floor(Math.random() * weathers.length)];
        this.applyWeatherPreset();
        this.activeEventBanner = 'Изменение погодных условий в секторе';
        this.eventBannerTimer = 5.0;
      }
    }
  }

  private updateSteelTargets(dt: number): void {
    for (let i = 0; i < this.steelTargets.length; i++) {
      const st = this.steelTargets[i];
      if (st.downTimer > 0) {
        st.downTimer = Math.max(0, st.downTimer - dt);
        st.plate.rotation.x = THREE.MathUtils.damp(st.plate.rotation.x, -Math.PI * 0.44, 14, dt);
      } else {
        st.plate.rotation.x = THREE.MathUtils.damp(st.plate.rotation.x, 0, 9, dt);
      }
    }
  }

  private updateModeLogic(dt: number): void {
    const mode = this.gameMode;
    if (mode === 'campaign' || mode === 'multi_stage') return;

    const liveEnemies = this.enemies.filter((e) => !e.dead);

    if (mode === 'freeroam') {
      this.freeroamSpawnTimer -= dt;
      if (this.freeroamSpawnTimer <= 0 && liveEnemies.length < 10) {
        this.freeroamSpawnTimer = 22;
        const rx = (Math.random() - 0.5) * 90;
        const rz = THREE.MathUtils.clamp(this.playerPos.z + (Math.random() > 0.5 ? 48 : -48), -90, 90);
        this.spawnEnemyWave({ count: 4, centerX: rx, centerZ: rz, spread: 26, includeDrone: Math.random() < 0.4 });
      }
    } else if (mode === 'skirmish') {
      let capturedCount = 0;
      for (let i = 0; i < this.capturePoints.length; i++) {
        const cp = this.capturePoints[i];
        if (cp.captured) {
          capturedCount++;
          continue;
        }
        let allyPresence = Math.hypot(this.playerPos.x - cp.x, this.playerPos.z - cp.z) <= cp.radius ? 2 : 0;
        this.squad.forEach((s) => {
          if (s.state !== 'DOWNED' && Math.hypot(s.pos.x - cp.x, s.pos.z - cp.z) <= cp.radius) allyPresence++;
        });
        this.allyPatrols.forEach((a) => {
          if (!a.dead && Math.hypot(a.pos.x - cp.x, a.pos.z - cp.z) <= cp.radius) allyPresence++;
        });
        const enemyPresence = liveEnemies.filter(
          (e) => Math.hypot(e.pos.x - cp.x, e.pos.z - cp.z) <= cp.radius
        ).length;

        if (allyPresence > enemyPresence) {
          cp.progress = Math.min(100, cp.progress + dt * 11 * (allyPresence - enemyPresence));
          if (cp.progress >= 100) {
            cp.captured = true;
            capturedCount++;
            this.xpEarnedSession += 140;
            this.modeScore += 250;
            this.pushRadio('Ворон', 'Командир', `${cp.label} захвачен! Переходим к следующему рубежу!`, 'command');
          }
        }
      }

      if (this.allyPatrols.filter((a) => !a.dead).length < 2) {
        this.spawnAllyPatrols(2, this.playerPos.x - 10, this.playerPos.z - 12, 0, 18);
      }

      if (capturedCount >= this.capturePoints.length) {
        this.completeOperation(350);
      }
    } else if (mode === 'defense') {
      if (this.baseHp === null) return;
      const nearBase = liveEnemies.filter((e) => Math.hypot(e.pos.x, e.pos.z - 8) < 15).length;
      if (nearBase > 0) {
        this.baseHp = Math.max(0, this.baseHp - nearBase * 8.5 * dt);
        if (this.baseHp <= 0) {
          this.missionEnded = true;
          this.audio.updateVehicleAudio(null, 0);
          if (document.pointerLockElement) document.exitPointerLock();
          this.callbacks.onMissionFailed(
            'Командный узел базы уничтожен силами противника.',
            this.buildCompletionStats(0)
          );
          return;
        }
      }

      if (liveEnemies.length === 0) {
        if (this.defenseWave >= 5) {
          this.completeOperation(450);
          return;
        }
        this.defenseWaveDelay -= dt;
        if (this.defenseWaveDelay <= 0) {
          this.defenseWave++;
          this.defenseWaveDelay = 6;
          this.xpEarnedSession += 95;
          const cnt = 5 + this.defenseWave * 2;
          this.spawnEnemyWave({
            count: cnt,
            centerX: (Math.random() - 0.5) * 32,
            centerZ: 68,
            spread: 36,
            includeMarksman: this.defenseWave >= 2,
            includeDrone: this.defenseWave >= 2,
            includeFpv: this.defenseWave >= 3,
          });
          this.activeEventBanner = `Волна штурма ${this.defenseWave}/5 на подходе!`;
          this.eventBannerTimer = 5.0;
          this.pushRadio('Ворон', 'Командир', `Внимание! Идёт ${this.defenseWave}-я волна атаки! Всем на рубеж!`, 'alert');
        }
      }
    } else if (mode === 'convoy_escort') {
      const cv = this.convoyVehicle;
      if (!cv || this.convoyHp === null) return;

      const nearbyEnemies = liveEnemies.filter((e) => e.pos.distanceTo(cv.pos) < 24);
      if (nearbyEnemies.length > 0) {
        this.convoyHp = Math.max(0, this.convoyHp - nearbyEnemies.length * 9 * dt);
        cv.hp = this.convoyHp;
        if (this.convoyHp <= 0) {
          this.missionEnded = true;
          this.audio.updateVehicleAudio(null, 0);
          if (document.pointerLockElement) document.exitPointerLock();
          this.callbacks.onMissionFailed(
            'Бронегрузовик колонны уничтожен в засаде.',
            this.buildCompletionStats(0)
          );
          return;
        }
      }

      // Advance along road if clear of direct frontal blockers
      const blocked = nearbyEnemies.length > 1;
      const moveSpeed = blocked ? 1.1 : 5.4;
      const nextZ = Math.min(86, cv.pos.z + moveSpeed * dt);
      const nextX = roadCenterX(nextZ, this.mission.mapId);
      const dx = nextX - cv.pos.x;
      const dz = nextZ - cv.pos.z;
      cv.yaw = Math.atan2(dx, Math.max(0.01, dz));
      cv.pos.set(nextX, walkableHeightAt(nextX, nextZ, 30, this.collisions).y, nextZ);
      cv.model.root.position.copy(cv.pos);
      cv.model.root.rotation.y = cv.yaw;
      cv.model.wheels.forEach((w) => {
        w.rotation.x += (moveSpeed * dt) / 0.48;
      });

      this.convoyProgress = Math.round(((cv.pos.z + 86) / 172) * 100);
      if (this.convoyProgress >= 35 && this.convoyAmbushStage === 0) {
        this.convoyAmbushStage = 1;
        this.spawnEnemyWave({ count: 6, centerX: roadCenterX(18, this.mission.mapId), centerZ: 18, spread: 28, includeDrone: true });
        this.pushRadio('Сокол', 'Разведчик', 'Засада на трассе перед конвоем! Расчищаем дорогу!', 'alert');
      } else if (this.convoyProgress >= 72 && this.convoyAmbushStage === 1) {
        this.convoyAmbushStage = 2;
        this.spawnEnemyWave({ count: 7, centerX: roadCenterX(62, this.mission.mapId), centerZ: 62, spread: 28, includeMarksman: true, includeFpv: true });
        this.pushRadio('Ворон', 'Командир', 'Вторая засада перед выходом! Прикройте грузовик!', 'alert');
      }

      if (cv.pos.z >= 84) {
        this.completeOperation(420);
      }
    } else if (mode === 'survival') {
      if (liveEnemies.length === 0) {
        this.survivalWave++;
        this.modeScore += 220;
        this.xpEarnedSession += 85;
        const cnt = 4 + Math.min(10, this.survivalWave * 2);
        this.spawnEnemyWave({
          count: cnt,
          centerX: (Math.random() - 0.5) * 44,
          centerZ: Math.random() > 0.5 ? 58 : -48,
          spread: 36,
          includeMarksman: this.survivalWave >= 2,
          includeDrone: this.survivalWave >= 2,
          includeFpv: this.survivalWave >= 3,
        });
        if (this.survivalWave % 2 === 0) {
          this.spawnPickupAt(`surv-drop-${this.survivalWave}`, 'ammo', this.playerPos.x + 5, this.playerPos.z + 5);
          this.spawnPickupAt(`surv-med-${this.survivalWave}`, 'medkit', this.playerPos.x - 5, this.playerPos.z + 5);
        }
        this.activeEventBanner = `Выживание: Волна ${this.survivalWave}`;
        this.eventBannerTimer = 5.0;
        this.pushRadio('Ворон', 'Командир', `Волна ${this.survivalWave}! Сброшены боеприпасы, держим оборону.`, 'command');
      }
    }
  }

  private updateInteractions(dt: number): void {
    this.interactTargetLabel = null;
    if (this.cameraMode !== 'fps') {
      this.interactProgress = 0;
      return;
    }

    const ePressed = this.keys.has('KeyE');

    // Interactive Doors in Rural Village & Command Bunker
    for (let i = 0; i < this.collisions.doors.length; i++) {
      const door = this.collisions.doors[i];
      if (door.hingePos.distanceTo(this.playerPos) < 2.9) {
        this.interactTargetLabel = door.isOpen ? '[E] Закрыть дверь' : '[E] Открыть дверь';
        if (ePressed) {
          door.isOpen = !door.isOpen;
          const box = this.collisions.boxes[door.colliderIndex];
          if (door.isOpen) {
            this.navGrid.markBox(box, 0);
            box.maxY = -100;
          } else {
            box.maxY = this.initialBoxMaxY[door.colliderIndex];
            this.navGrid.markBox(box, 1);
          }
          this.audio.playDoorToggle(door.hingePos);
          if (this.isMultiplayer && this.mpClient) {
            this.mpClient.sendDoorToggle(door.id);
          }
          this.keys.delete('KeyE');
        }
        return;
      }
    }

    for (let i = 0; i < this.pickups.length; i++) {
      const p = this.pickups[i];
      if (p.collected) continue;
      if (p.pos.distanceTo(this.playerPos) < 2.8) {
        const label =
          p.type === 'ammo'
            ? '[E] Пополнить боеприпасы и гранаты'
            : p.type === 'medkit'
            ? '[E] Пополнить аптечки и подлечиться'
            : p.type === 'side_intel'
            ? '[E] Выполнить доп. задачу: забрать носитель'
            : '[E] Забрать разведданные';
        this.interactTargetLabel = label;
        if (ePressed) {
          p.collected = true;
          this.scene.remove(p.mesh);
          this.audio.playPickup();
          if (this.isMultiplayer && this.mpClient) {
            this.mpClient.sendPickupCollect(p.id);
          }
          if (p.type === 'ammo') {
            const pMag = PRIMARY_WEAPONS[this.activeLoadout.primary].magSize;
            const sMag = SECONDARY_WEAPONS[this.activeLoadout.secondary].magSize;
            this.rifleReserve += pMag * 3;
            this.pistolReserve += sMag * 2;
            this.grenadeCount = Math.min(5, this.grenadeCount + 1);
            this.pushRadio('Молот', 'Штурмовик', 'Боекомплект и гранаты пополнены.');
          } else if (p.type === 'medkit') {
            this.hp = Math.min(this.maxHp, this.hp + 45);
            this.armor = Math.min(this.maxArmor, this.armor + 25);
            this.medkitCount = Math.min(5, this.medkitCount + 1);
            this.pushRadio('Док', 'Медик', 'Медпакет применён, броня и аптечки пополнены.');
          } else if (p.type === 'side_intel') {
            this.sideObjectiveDone = true;
            const bonus = this.mission.sideObjective?.xpBonus ?? 120;
            this.xpEarnedSession += bonus;
            this.pushRadio('Ворон', 'Командир', `Доп. задача выполнена! (+${bonus} XP)`, 'command');
          } else {
            this.pushRadio('Ворон', 'Командир', 'Планшет с данными противника получен!');
          }
          this.keys.delete('KeyE');
        }
        return;
      }
    }

    for (let i = 0; i < this.ewZones.length; i++) {
      const ez = this.ewZones[i];
      if (ez.disabled) continue;
      if (Math.hypot(this.playerPos.x - ez.x, this.playerPos.z - ez.z) < 4.5) {
        const hasSapper = this.squad.some((s) => s.classId === 'sapper' && s.state !== 'DOWNED');
        this.interactTargetLabel = `[E] Удерживайте — отключить «${ez.label}»`;
        if (ePressed) {
          this.interactProgress += dt / (hasSapper ? 0.9 : 1.4);
          if (this.interactProgress >= 1) {
            this.interactProgress = 0;
            this.disableJammer(ez);
            this.keys.delete('KeyE');
          }
        } else {
          this.interactProgress = Math.max(0, this.interactProgress - dt * 2);
        }
        return;
      }
    }

    for (let i = 0; i < this.rescueSurvivors.length; i++) {
      const sv = this.rescueSurvivors[i];
      if (!sv.rescued && sv.pos.distanceTo(this.playerPos) < 3.6) {
        this.interactTargetLabel = `[E] Эвакуировать: ${sv.name}`;
        if (ePressed) {
          sv.rescued = true;
          this.survivorsRescued++;
          this.xpEarnedSession += 65;
          animateSoldierRig(sv.rig, 'idle', 0, 0);
          this.audio.playPickup();
          this.pushRadio(sv.name, 'Специалист', 'Спасибо, парни! Иду к точке сбора с вашим отрядом!');
          this.keys.delete('KeyE');
        }
        return;
      }
    }

    if (
      this.convoyVehicle &&
      this.convoyHp !== null &&
      this.convoyHp < this.convoyVehicle.maxHp &&
      this.convoyVehicle.pos.distanceTo(this.playerPos) < 4.8
    ) {
      this.interactTargetLabel = '[E] Удерживайте — ремонт конвоя';
      if (ePressed) {
        const hasSapper = this.squad.some((s) => s.classId === 'sapper' && s.state !== 'DOWNED');
        this.interactProgress += dt / (hasSapper ? 0.9 : 1.4);
        if (this.interactProgress >= 1) {
          this.interactProgress = 0;
          this.convoyHp = Math.min(this.convoyVehicle.maxHp, this.convoyHp + 280);
          this.convoyVehicle.hp = this.convoyHp;
          this.audio.playPickup();
          this.pushRadio('Шмель', 'Техник', 'Полевой ремонт конвоя завершён!', 'command');
          this.keys.delete('KeyE');
        }
      } else {
        this.interactProgress = Math.max(0, this.interactProgress - dt * 2);
      }
      return;
    }

    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      if (v.isConvoy || v.hp <= 0) continue;
      if (v.pos.distanceTo(this.playerPos) < (v.kind === 'heli' ? 5.2 : 4.2)) {
        this.interactTargetLabel = `[E] Сесть за руль: ${v.spec.shortName}`;
        if (ePressed) {
          this.keys.delete('KeyE');
          this.enterVehicle(v);
        }
        return;
      }
    }

    for (let i = 0; i < this.squad.length; i++) {
      const ally = this.squad[i];
      if (ally.state === 'DOWNED' && ally.pos.distanceTo(this.playerPos) < 3.0) {
        this.interactTargetLabel = `[E] Поднять бойца: ${ally.callsign}`;
        if (ePressed) {
          ally.state = 'FOLLOW';
          ally.hp = Math.round(ally.maxHp * 0.7);
          this.audio.playPickup();
          this.pushRadio(ally.callsign, ally.role, 'Вытащил! Спасибо, командир!');
          this.keys.delete('KeyE');
        }
        return;
      }
    }

    // Interactive crashed flying objects (salvage telemetry / loot)
    const nearWreck = this.interactiveWorld.findNearestCollectibleWreck(this.playerPos, 3.8);
    if (nearWreck) {
      this.interactTargetLabel = `[E] Забрать блок и трофеи: ${nearWreck.callsign}`;
      if (ePressed) {
        this.interactiveWorld.collectWreckage(nearWreck, this.isMultiplayer);
        this.keys.delete('KeyE');
      }
      return;
    }

    // Interactive placed lights / camp generators / campfire / lantern props
    const nearPowerObj = this.interactiveWorld.findNearestPlacedObject(this.playerPos, 3.6, true);
    const nearAnyObj = nearPowerObj ?? this.interactiveWorld.findNearestPlacedObject(this.playerPos, 3.8, false);
    const nearPhysProp = this.interactiveWorld.findNearestPhysicsProp(this.playerPos, 2.7);
    if (nearPowerObj) {
      const meta = getPlaceableMeta(nearPowerObj.data.type);
      this.interactTargetLabel = `[E] ${nearPowerObj.data.poweredOn ? 'Выключить' : 'Включить'} ${meta.shortLabel} · [F] Переместить · [U] Убрать`;
      if (ePressed) {
        this.interactiveWorld.toggleNearestLightOrDevice(this.playerPos);
        this.keys.delete('KeyE');
      }
      return;
    }
    if (nearPhysProp) {
      this.interactTargetLabel =
        nearPhysProp.state.kind === 'lantern_prop'
          ? `[E] ${nearPhysProp.state.lit ? 'Потушить' : 'Зажечь'} ${nearPhysProp.label} · [F] Взять в руки`
          : `[F] Поднять предмет: ${nearPhysProp.label}`;
      if (ePressed && nearPhysProp.state.kind === 'lantern_prop') {
        this.interactiveWorld.toggleNearestLightOrDevice(this.playerPos);
        this.keys.delete('KeyE');
      }
      return;
    }
    if (nearAnyObj) {
      const meta = getPlaceableMeta(nearAnyObj.data.type);
      this.interactTargetLabel = `${meta.shortLabel}: [F] Переместить · [U] Разобрать`;
      return;
    }

    const canExtractNow =
      this.gameMode === 'freeroam' ||
      this.gameMode === 'training' ||
      (this.gameMode === 'survival' && this.survivalWave >= 2) ||
      (this.gameMode === 'search_rescue' &&
        this.rescueSurvivors.length > 0 &&
        this.rescueSurvivors.every((sv) => sv.rescued));
    if (canExtractNow) {
      const exDist = Math.hypot(this.playerPos.x - 0, this.playerPos.z - 88);
      if (exDist < 8) {
        this.interactTargetLabel = '[E] Завершить выход и эвакуироваться';
        if (ePressed) {
          this.keys.delete('KeyE');
          this.completeOperation(this.gameMode === 'survival' ? this.survivalWave * 50 : 120);
        }
        return;
      }
    }

    this.interactProgress = 0;
  }

  private updateMissionStages(dt: number): void {
    const stage = this.mission.stages[this.stageIndex];
    if (!stage) return;

    let completed = false;
    const dist = Math.hypot(this.playerPos.x - stage.targetX, this.playerPos.z - stage.targetZ);

    if (stage.type === 'reach') {
      if (dist <= stage.radius) completed = true;
    } else if (stage.type === 'clear_zone') {
      const remaining = this.enemies.filter(
        (e) =>
          !e.dead &&
          Math.hypot(e.pos.x - stage.targetX, e.pos.z - stage.targetZ) <= stage.radius + 18
      ).length;
      if (remaining === 0) completed = true;
    } else if (stage.type === 'disable_jammer') {
      const jammerDone = this.ewZones.every(
        (ez) => Math.hypot(ez.x - stage.targetX, ez.z - stage.targetZ) > 10 || ez.disabled
      );
      if (jammerDone) completed = true;
    } else if (stage.type === 'rescue') {
      if (this.rescueSurvivors.length > 0) {
        if (this.rescueSurvivors.every((sv) => sv.rescued)) completed = true;
      } else {
        const intel = this.pickups.find((p) => p.type === 'intel');
        if (!intel || intel.collected) completed = true;
      }
    } else if (stage.type === 'hold_evac') {
      if (dist <= stage.radius) {
        this.stageHoldTimer += dt;
        if (
          Math.floor(this.stageHoldTimer) === 12 &&
          this.enemies.filter((e) => !e.dead).length < 4
        ) {
          this.spawnEnemyWave({
            count: 4,
            centerX: 0,
            centerZ: 62,
            spread: 26,
            includeFpv: true,
          });
        }
        if (this.stageHoldTimer >= (stage.holdDuration ?? 30)) {
          completed = true;
        }
      }
    }

    if (completed) {
      if (this.stageIndex + 1 < this.mission.stages.length) {
        this.activateStage(this.stageIndex + 1);
      } else {
        this.completeOperation(this.mission.xpReward);
      }
    }
  }

  private computeDroneTargets(): DroneTargetBox[] {
    if (this.cameraMode !== 'recon_drone' && this.cameraMode !== 'fpv_drone') return [];
    const results: DroneTargetBox[] = [];
    const camPos = this.camera.position;

    const projectTarget = (
      id: string,
      worldPos: THREE.Vector3,
      kind: DroneTargetBox['kind'],
      label: string
    ) => {
      const d = worldPos.distanceTo(camPos);
      if (d > 110) return;
      _proj.copy(worldPos).project(this.camera);
      if (_proj.z > 1 || _proj.z < -1) return;
      const sx = (_proj.x + 1) * 0.5;
      const sy = (1 - _proj.y) * 0.5;
      if (sx < 0.05 || sx > 0.95 || sy < 0.05 || sy > 0.95) return;
      results.push({ id, screenX: sx, screenY: sy, distance: Math.round(d), kind, label });
    };

    this.enemies.forEach((e) => {
      if (!e.dead) {
        _v4.copy(e.pos).add(new THREE.Vector3(0, 1.3, 0));
        projectTarget(e.id, _v4, 'enemy', e.archetype === 'marksman' ? 'СНАЙПЕР' : 'ПЕХОТА');
      }
    });
    this.enemyDrones.forEach((ed) => {
      if (!ed.dead) projectTarget(ed.id, ed.pos, 'drone', ed.isFpv ? 'FPV-УГРОЗА' : 'БПЛА');
    });
    this.ewZones.forEach((ez) => {
      if (!ez.disabled) {
        _v4.set(ez.x, groundHeightAt(ez.x, ez.z) + 3.5, ez.z);
        projectTarget(ez.id, _v4, 'ew', 'РЭБ');
      }
    });
    this.vehicles.forEach((v) => {
      if (v !== this.activeVehicle && v.hp > 0) {
        _v4.copy(v.pos).add(new THREE.Vector3(0, 1.5, 0));
        projectTarget(v.id, _v4, 'vehicle', v.spec.shortName.toUpperCase());
      }
    });

    return results.slice(0, 12);
  }

  private emitHudSnapshot(): void {
    const activeEwPos =
      this.cameraMode === 'recon_drone'
        ? this.reconDronePos
        : this.cameraMode === 'fpv_drone'
        ? this.fpvDronePos
        : this.playerPos;
    const { ew: ewInt, signal: sigStrength } = this.computeEwInterference(activeEwPos);

    let objectives: ObjectiveState[] = [];
    if (this.isMultiplayer && this.mpRoom) {
      if (this.mpRoom.mode === 'domination') {
        objectives = this.mpCapturePoints.map((cp) => ({
          id: cp.id,
          title: cp.label,
          description:
            cp.owner === 'alpha'
              ? 'Контроль: «Альфа»'
              : cp.owner === 'bravo'
              ? 'Контроль: «Браво»'
              : 'Спорный рубеж',
          completed: cp.owner === this.mpTeam,
          progressText: `${Math.round(Math.abs(cp.progress))}%`,
          targetX: cp.x,
          targetZ: cp.z,
        }));
      } else {
        objectives = [
          {
            id: 'mp-obj',
            title: this.mpRoom.name,
            description:
              this.mpRoom.mode === 'ffa'
                ? 'Устраните соперников. Первый до 20 фрагов побеждает.'
                : this.mpRoom.mode === 'tdm'
                ? 'Командный бой до 25 очков. Координируйтесь с отрядом.'
                : 'Совместная операция отряда на секторе.',
            completed: false,
            progressText:
              this.mpRoom.mode === 'ffa'
                ? `Фраги: ${this.kills}`
                : `${this.mpTeamScores.alpha}:${this.mpTeamScores.bravo}`,
            targetX: 0,
            targetZ: 0,
          },
        ];
      }
    } else if (this.gameMode === 'campaign' || this.gameMode === 'multi_stage') {
      objectives = this.mission.stages.map((st, idx) => {
        let progressText: string | undefined;
        if (idx === this.stageIndex) {
          if (st.type === 'clear_zone') {
            const left = this.enemies.filter(
              (e) =>
                !e.dead &&
                Math.hypot(e.pos.x - st.targetX, e.pos.z - st.targetZ) <= st.radius + 18
            ).length;
            progressText = `Целей: ${left}`;
          } else if (st.type === 'hold_evac') {
            const rem = Math.max(0, Math.ceil((st.holdDuration ?? 30) - this.stageHoldTimer));
            progressText = `${rem}с`;
          } else {
            const d = Math.round(Math.hypot(this.playerPos.x - st.targetX, this.playerPos.z - st.targetZ));
            progressText = `${d} м`;
          }
        }
        return {
          id: st.id,
          title: st.title,
          description: st.description,
          completed: idx < this.stageIndex,
          progressText,
          targetX: st.targetX,
          targetZ: st.targetZ,
        };
      });
      if (this.gameMode === 'campaign' && this.mission.sideObjective) {
        const so = this.mission.sideObjective;
        objectives.push({
          id: so.id,
          title: so.title,
          description: so.description,
          completed: this.sideObjectiveDone,
          optional: true,
          progressText: this.sideObjectiveDone
            ? 'Готово'
            : `${Math.round(Math.hypot(this.playerPos.x - so.x, this.playerPos.z - so.z))} м`,
          targetX: so.x,
          targetZ: so.z,
        });
      }
    } else if (this.gameMode === 'skirmish') {
      objectives = this.capturePoints.map((cp) => ({
        id: cp.id,
        title: cp.label,
        description: 'Удерживайте рубеж до 100% контроля.',
        completed: cp.captured,
        progressText: cp.captured ? 'Занят' : `${Math.round(cp.progress)}%`,
        targetX: cp.x,
        targetZ: cp.z,
      }));
    } else if (this.gameMode === 'defense') {
      objectives = [
        {
          id: 'def-hold',
          title: `Оборона базы · Волна ${Math.max(1, this.defenseWave)}/5`,
          description: 'Не допускайте врагов к командному узлу.',
          completed: false,
          progressText: `Прочность: ${Math.round(this.baseHp ?? 0)}`,
          targetX: 0,
          targetZ: 8,
        },
      ];
    } else if (this.gameMode === 'convoy_escort') {
      objectives = [
        {
          id: 'convoy-escort',
          title: 'Сопровождение колонны до выхода',
          description: 'Расчищайте засады и ремонтируйте грузовик [E].',
          completed: (this.convoyProgress ?? 0) >= 100,
          progressText: `${this.convoyProgress ?? 0}%`,
          targetX: 0,
          targetZ: 86,
        },
      ];
    } else if (this.gameMode === 'search_rescue') {
      const rescued = this.rescueSurvivors.filter((s) => s.rescued).length;
      const allSaved = rescued >= this.rescueSurvivors.length && this.rescueSurvivors.length > 0;
      objectives = [
        ...this.rescueSurvivors.map((sv) => ({
          id: sv.id,
          title: `Найти: ${sv.name}`,
          description: 'Подойдите к специалисту и нажмите [E].',
          completed: sv.rescued,
          progressText: sv.rescued ? 'Спасён' : `${Math.round(sv.pos.distanceTo(this.playerPos))} м`,
          targetX: sv.pos.x,
          targetZ: sv.pos.z,
        })),
        {
          id: 'sr-evac',
          title: 'Выйти к точке эвакуации [E]',
          description: 'После спасения всех бойцов вернитесь на северную LZ.',
          completed: false,
          progressText: allSaved
            ? `${Math.round(Math.hypot(this.playerPos.x, this.playerPos.z - 88))} м`
            : `${rescued}/${this.rescueSurvivors.length}`,
          targetX: 0,
          targetZ: 88,
        },
      ];
    } else if (this.gameMode === 'survival') {
      objectives = [
        {
          id: 'surv-wave',
          title: `Выживание · Волна ${this.survivalWave}`,
          description: 'Уничтожайте волны. С 2-й волны открыта эвакуация [E] на севере.',
          completed: false,
          progressText: `Очки: ${this.modeScore}`,
          targetX: 0,
          targetZ: 88,
        },
      ];
    } else if (this.gameMode === 'training') {
      objectives = [
        {
          id: 'trn-range',
          title: 'Стрельбище: поразить стальные мишени',
          description: 'Проверьте оружие и оптику на падающих ростовых мишенях.',
          completed: this.trainingTargetsHit >= 6,
          progressText: `${this.trainingTargetsHit}/6`,
          targetX: 0,
          targetZ: -60,
        },
        {
          id: 'trn-veh',
          title: 'Испытание техники и БПЛА ([Q]/[G]/[E])',
          description: 'Осмотрите автопарк и вертолёт Ми-8, затем выходите к точке LZ [E].',
          completed: this.vehiclesDrivenMeters >= 80,
          progressText: `${Math.round(this.vehiclesDrivenMeters)} м`,
          targetX: 0,
          targetZ: 88,
        },
      ];
    } else {
      objectives = [
        {
          id: 'free-patrol',
          title: 'Свободный патруль сектора',
          description: 'Исследуйте постройки, технику и выходите к LZ [E] по готовности.',
          completed: false,
          progressText: `${Math.round(Math.hypot(this.playerPos.x, this.playerPos.z - 88))} м`,
          targetX: 0,
          targetZ: 88,
        },
      ];
    }

    const markers: MapMarker[] = [];
    if (this.isMultiplayer) {
      const isFfa = this.mpRoom?.mode === 'ffa';
      this.remotePlayers.forEach((rp) => {
        if (!rp.alive) return;
        const isAlly = isFfa ? false : rp.team === this.mpTeam;
        if (isAlly || rp.pos.distanceTo(this.playerPos) < 36) {
          markers.push({
            id: rp.id,
            type: isAlly ? 'mp_ally' : 'mp_enemy',
            x: rp.pos.x,
            z: rp.pos.z,
            label: rp.callsign,
          });
        }
      });
    }
    this.squad.forEach((s) => {
      markers.push({ id: s.id, type: 'squad', x: s.pos.x, z: s.pos.z, label: s.callsign });
    });
    this.allyPatrols.forEach((a) => {
      if (!a.dead) markers.push({ id: a.id, type: 'ally_patrol', x: a.pos.x, z: a.pos.z, label: a.callsign });
    });
    this.rescueSurvivors.forEach((sv) => {
      if (!sv.rescued) markers.push({ id: sv.id, type: 'survivor', x: sv.pos.x, z: sv.pos.z, label: sv.name });
    });
    this.vehicles.forEach((v) => {
      if (v.hp <= 0) return;
      if (v.isConvoy) {
        markers.push({ id: v.id, type: 'convoy', x: v.pos.x, z: v.pos.z, label: 'Конвой' });
      } else if (v !== this.activeVehicle) {
        markers.push({ id: v.id, type: 'vehicle', x: v.pos.x, z: v.pos.z, label: v.spec.shortName });
      }
    });
    this.enemies.forEach((e) => {
      if (!e.dead && (e.spottedTimer > 0 || e.pos.distanceTo(this.playerPos) < 28)) {
        markers.push({
          id: e.id,
          type: 'enemy',
          x: e.pos.x,
          z: e.pos.z,
          spotted: e.spottedTimer > 0,
        });
      }
    });
    this.ewZones.forEach((ez) => {
      if (!ez.disabled) {
        markers.push({
          id: ez.id,
          type: 'ew_zone',
          x: ez.x,
          z: ez.z,
          radius: ez.radius,
          label: ez.label,
        });
      }
    });
    this.pickups.forEach((p) => {
      if (!p.collected) {
        markers.push({
          id: p.id,
          type: p.type === 'side_intel' ? 'event' : 'pickup',
          x: p.pos.x,
          z: p.pos.z,
        });
      }
    });
    if (this.cameraMode === 'recon_drone') {
      markers.push({
        id: 'ally-drone',
        type: 'drone_ally',
        x: this.reconDronePos.x,
        z: this.reconDronePos.z,
      });
    }
    this.enemyDrones.forEach((ed) => {
      if (!ed.dead && (ed.spottedTimer > 0 || ed.pos.distanceTo(this.playerPos) < 48)) {
        markers.push({ id: ed.id, type: 'drone_enemy', x: ed.pos.x, z: ed.pos.z });
      }
    });

    const flyingStatuses = this.interactiveWorld.getFlyingObjectStatuses(this.playerPos);
    flyingStatuses.forEach((fo) => {
      markers.push({
        id: fo.id,
        type: fo.state === 'crashed' ? 'wreckage' : 'flying_object',
        x: fo.x,
        z: fo.z,
        label: fo.callsign,
      });
    });
    this.interactiveWorld.placedObjects.forEach((po) => {
      markers.push({
        id: po.data.id,
        type: 'camp_object',
        x: po.data.x,
        z: po.data.z,
      });
    });
    const terrainMods = getTerrainModifications();
    terrainMods.forEach((tm) => {
      if (tm.op === 'crater') {
        markers.push({
          id: tm.id,
          type: 'crater',
          x: tm.x,
          z: tm.z,
          radius: tm.radius,
        });
      }
    });

    const primaryObj = objectives.find((o) => !o.completed && !o.optional) ?? objectives[0];
    if (primaryObj) {
      markers.push({
        id: 'cur-obj',
        type: 'objective',
        x: primaryObj.targetX,
        z: primaryObj.targetZ,
        label: primaryObj.title,
      });
    }
    if (this.squadWaypoint) {
      markers.push({
        id: 'sq-wp',
        type: 'waypoint',
        x: this.squadWaypoint.x,
        z: this.squadWaypoint.z,
      });
    }

    const nearestEd = this.findNearestEnemyDrone();
    const enemyDroneAlert = Boolean(nearestEd && nearestEd.distance < 60);
    const enemyFpvAlert = Boolean(nearestEd && nearestEd.isFpv && nearestEd.distance < 55);

    const ewAlertText =
      this.ewSignalDisconnectedCooldown > 0
        ? 'ПОТЕРЯ ВИДЕОКАНАЛА БПЛА — РЭБ ПОДАВЛЕНИЕ'
        : ewInt > 0.35
        ? 'ЗОНА РАДИОПОМЕХ РЭБ — ИСКАЖЕНИЕ КАНАЛА'
        : null;

    const isRifle = this.weaponSlot === 'rifle';
    const primarySpec = PRIMARY_WEAPONS[this.activeLoadout.primary];
    const secondarySpec = SECONDARY_WEAPONS[this.activeLoadout.secondary];
    const opticSpec = OPTICS[this.activeLoadout.optic];
    const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);

    const activeDroneDist =
      this.cameraMode === 'recon_drone'
        ? Math.round(this.reconDronePos.distanceTo(this.playerPos))
        : this.cameraMode === 'fpv_drone'
        ? Math.round(this.fpvDronePos.distanceTo(this.playerPos))
        : 0;

    this.callbacks.onHudUpdate({
      hp: Math.round(this.hp),
      maxHp: this.maxHp,
      armor: Math.round(this.armor),
      maxArmor: this.maxArmor,
      stamina: Math.round(this.stamina),
      stance: this.stance,
      weaponSlot: this.weaponSlot,
      primaryWeaponName: primarySpec.name,
      secondaryWeaponName: secondarySpec.name,
      opticName: opticSpec.name,
      fireMode: this.fireMode,
      magAmmo: isRifle ? this.rifleMag : this.weaponSlot === 'pistol' ? this.pistolMag : 0,
      maxMagAmmo: isRifle ? primarySpec.magSize : secondarySpec.magSize,
      reserveAmmo: isRifle ? this.rifleReserve : this.weaponSlot === 'pistol' ? this.pistolReserve : 0,
      grenades: this.grenadeCount,
      medkits: this.medkitCount,
      isReloading: this.isReloading,
      isAiming: this.isAiming,
      flashlightOn: this.flashlightOn,
      nvgActive: this.nvgActive,
      cameraMode: this.cameraMode,
      vehicleKind: this.activeVehicle ? this.activeVehicle.kind : null,
      vehicleName: this.activeVehicle ? this.activeVehicle.spec.name : null,
      vehicleSpeedKmh: this.activeVehicle ? Math.round(Math.abs(this.activeVehicle.speed) * 3.6) : 0,
      vehicleHp: this.activeVehicle ? Math.round(this.activeVehicle.hp) : 0,
      vehicleMaxHp: this.activeVehicle ? this.activeVehicle.maxHp : 0,
      vehicleHasTurret: Boolean(this.activeVehicle?.spec.hasTurret),
      droneBattery: Math.round(this.droneBattery),
      droneActive: this.cameraMode === 'recon_drone' || this.cameraMode === 'fpv_drone',
      droneAltitude: Math.round(
        this.cameraMode === 'recon_drone'
          ? this.reconDronePos.y - groundHeightAt(this.reconDronePos.x, this.reconDronePos.z)
          : this.cameraMode === 'fpv_drone'
          ? this.fpvDronePos.y - groundHeightAt(this.fpvDronePos.x, this.fpvDronePos.z)
          : 0
      ),
      droneDistance: activeDroneDist,
      droneZoom: this.reconDroneZoom,
      droneTargets: this.computeDroneTargets(),
      fpvCooldown: Math.ceil(this.fpvCooldown),
      fpvMaxCooldown: this.fpvMaxCooldown,
      signalStrength: sigStrength,
      ewInterference: ewInt,
      ewAlertText,
      enemyDroneAlert,
      enemyFpvAlert,
      crosshairSpread:
        (this.isAiming ? 2 : 8) + horizSpeed * 1.4 + this.recoilPitch * 140,
      hitMarkerTimer: this.hitMarkerTimer,
      headshotMarker: this.headshotMarker,
      damageFlashTimer: this.damageFlashTimer,
      damageDirectionAngle: this.damageDirectionAngle,
      interactPrompt: this.interactTargetLabel,
      interactProgress: this.interactProgress,
      playerX: this.playerPos.x,
      playerY: this.playerPos.y,
      playerZ: this.playerPos.z,
      playerYaw: this.playerYaw,
      mapId: this.mission.mapId,
      gameMode: this.gameMode,
      weather: this.activeWeather,
      timeOfDay: this.activeTimeOfDay,
      zoneName: getZoneNameAt(this.playerPos.x, this.playerPos.z, this.mission.mapId),
      missionIndex: this.mission.index,
      missionTitle: `${this.mission.code} · ${this.mission.title}`,
      missionTimer: this.missionTimer,
      survivalWave: this.survivalWave,
      modeScore: this.modeScore,
      convoyHp: this.convoyHp !== null ? Math.round(this.convoyHp) : null,
      convoyProgress: this.convoyProgress,
      baseHp: this.baseHp !== null ? Math.round(this.baseHp) : null,
      activeEventBanner: this.activeEventBanner,
      activeChoice: this.activeChoice,
      objectives,
      squad: this.squad.map((s) => ({
        id: s.id,
        callsign: s.callsign,
        role: s.role,
        classId: s.classId,
        level: s.level,
        hp: Math.round(s.hp),
        maxHp: s.maxHp,
        state: s.state,
        distanceToPlayer: Math.round(s.pos.distanceTo(this.playerPos)),
        downedTimer: Math.ceil(s.downedTimer),
        x: s.pos.x,
        z: s.pos.z,
      })),
      squadCommand: this.squadCommand,
      squadWaypoint: this.squadWaypoint,
      markers,
      radioLog: this.radioLog,
      kills: this.kills,
      headshots: this.headshots,
      dronesDestroyed: this.dronesDestroyed,
      jammersDisabled: this.jammersDisabled,
      xpEarnedSession: this.xpEarnedSession,
      pointerLocked: this.pointerLocked,
      isMultiplayer: this.isMultiplayer,
      mpMode: this.mpRoom?.mode,
      mpRoomName: this.mpRoom?.name,
      mpTeam: this.mpTeam,
      mpAlive: this.mpAlive,
      mpRespawnTimer: Math.ceil(this.mpRespawnTimer),
      mpTeamScores: this.mpTeamScores,
      mpTimeRemaining: this.mpTimeRemaining,
      mpCapturePoints: this.mpCapturePoints,
      mpPlayers: this.mpRoom?.players ?? [],
      mpKillfeed: this.mpKillfeed,
      mpChatMessages: this.mpChatMessages,
      shovelSoil: this.interactiveWorld.shovelSoil,
      shovelRadius: this.interactiveWorld.shovelRadius,
      buildItem: this.interactiveWorld.getSelectedBuildType(),
      buildRotationDeg: Math.round((this.interactiveWorld.buildRotation * 180) / Math.PI) % 360,
      buildValid: this.interactiveWorld.buildValid,
      carryingItemLabel: this.interactiveWorld.getCarryingLabel(),
      flyingObjects: flyingStatuses,
      placedObjectsCount: this.interactiveWorld.placedObjects.length,
      cratersCount: terrainMods.filter((t) => t.op === 'crater').length,
      terrainEditsCount: terrainMods.length,
    });
  }

  public dispose(): void {
    this.disposed = true;
    this.cleanupMultiplayerBindings();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.cleanupListeners();
    this.audio.dispose();
    this.clearDynamicEntities();
    this.interactiveWorld?.dispose();
    this.vfxPools?.dispose();
    if (this.terrainMesh) {
      this.scene.remove(this.terrainMesh);
      this.terrainMesh.geometry.dispose();
      (this.terrainMesh.material as THREE.Material).dispose();
      this.terrainMesh = null;
    }
    if (this.worldGroup) {
      this.scene.remove(this.worldGroup);
      disposeObject3D(this.worldGroup);
      this.worldGroup = null;
    }
    this.tracerGeo.dispose();
    this.allyTracerMat.dispose();
    this.enemyTracerMat.dispose();
    this.casingGeo.dispose();
    this.casingMat.dispose();
    this.grenadeGeo.dispose();
    this.grenadeMat.dispose();
    this.woodShardGeo.dispose();
    this.woodShardMat.dispose();
    this.metalShardGeo.dispose();
    this.metalShardMat.dispose();
    this.glassShardGeo.dispose();
    this.glassShardMat.dispose();
    this.footprintGeo.dispose();
    this.footprintMat.dispose();
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock();
    }
    this.composer?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
