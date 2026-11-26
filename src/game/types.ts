import type {
  CapturePointNetState,
  ChatMessagePayload,
  KillFeedEntry,
  LobbyPlayerState,
  MultiplayerModeId,
  TeamId,
} from '../shared/multiplayer';
import type { CharacterCustomization } from '../shared/character';

export type DifficultyLevel = 'recruit' | 'soldier' | 'veteran';
export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';
export type WeatherMode = 'clear' | 'mist' | 'rain' | 'overcast' | 'storm' | 'snow';
export type TimeOfDayMode = 'dawn' | 'day' | 'dusk' | 'night';

export type MapBiomeId =
  | 'forest_frontier'
  | 'river_kpp'
  | 'rural_village'
  | 'ruined_city'
  | 'alpine_base'
  | 'industrial_zone'
  | 'mountain_ridge'
  | 'farmlands'
  | 'coastal_port'
  | 'abandoned_airfield'
  | 'rail_station';

export type GameModeId =
  | 'campaign'
  | 'freeroam'
  | 'multi_stage'
  | 'skirmish'
  | 'defense'
  | 'convoy_escort'
  | 'search_rescue'
  | 'survival'
  | 'training';

export type PrimaryWeaponId = 'ak12m' | 'val' | 'pkp' | 'svd';
export type SecondaryWeaponId = 'pya' | 'aps';
export type OpticId = 'iron' | 'holo' | 'acog' | 'thermal';
export type UniformId = 'woodland' | 'urban' | 'arctic' | 'spetsnaz' | 'desert';
export type HelmetId = 'pasgt' | 'fast_nvg' | 'altyn' | 'boonie';
export type VestId = 'light_rig' | 'plate_6b45' | 'heavy_jugg';
export type BackpackId = 'assault_25l' | 'medic_bag' | 'radio_pack' | 'ammo_carrier';
export type GadgetId = 'recon_drone' | 'fpv_drone' | 'rangefinder' | 'field_medkit';

export type VehicleKind = 'suv' | 'truck' | 'apc' | 'civilian' | 'atv' | 'heli';

export type PlayerStance = 'stand' | 'crouch' | 'prone';
export type WeaponSlot = 'rifle' | 'pistol' | 'tablet' | 'shovel' | 'builder';
export type FireMode = 'auto' | 'single';

export type SoilType = 'dirt' | 'sand' | 'snow' | 'mud';

export type PlaceableObjectType =
  | 'street_light'
  | 'portable_lamp'
  | 'tent'
  | 'crate'
  | 'table'
  | 'chair'
  | 'bench'
  | 'container'
  | 'cover_sandbags'
  | 'generator'
  | 'radio_station'
  | 'watchtower_shelter'
  | 'campfire';

export type FlyingObjectKind = 'geran' | 'recon_wing' | 'cargo_glider';
export type FlyingObjectVariant = 'night_slate' | 'desert_ochre' | 'olive_tactical';
export type FlyingObjectStateCode = 'patrol' | 'damaged' | 'falling' | 'crashed' | 'collected';

export interface FlyingObjectStatus {
  id: string;
  callsign: string;
  kind: FlyingObjectKind;
  variant?: FlyingObjectVariant;
  state: FlyingObjectStateCode;
  hp: number;
  maxHp: number;
  altitude: number;
  speedKmh: number;
  distance: number;
  bearingDeg: number;
  x: number;
  z: number;
}

export type PhysicsPropKind =
  | 'fuel_can'
  | 'ammo_case'
  | 'portable_radio'
  | 'tool_box'
  | 'lantern_prop';

export interface PlacedWorldObject {
  id: string;
  type: PlaceableObjectType;
  x: number;
  y: number;
  z: number;
  yaw: number;
  poweredOn: boolean;
  ownerId?: string;
  ownerCallsign?: string;
}

export interface TerrainModification {
  id: string;
  op: 'dig' | 'fill' | 'crater' | 'paint';
  x: number;
  z: number;
  radius: number;
  depth: number;
  soil: SoilType;
  scorch?: number;
}

export interface BuildingDamageMark {
  id: string;
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  radius: number;
  intensity: number;
}

export interface PhysicsPropState {
  id: string;
  kind: PhysicsPropKind;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  lit?: boolean;
}

export type SquadCommandType =
  | 'follow'
  | 'hold'
  | 'regroup'
  | 'move_to_point'
  | 'report'
  | 'return_to_player';

export type SquadClassId =
  | 'commander'
  | 'scout'
  | 'assault'
  | 'drone_op'
  | 'medic'
  | 'heavy'
  | 'sapper'
  | 'sniper';

export type SquadBehaviorType = 'aggressive' | 'tactical' | 'defensive' | 'recon';

export type SquadMemberState =
  | 'FOLLOW'
  | 'HOLD'
  | 'MOVE'
  | 'COMBAT'
  | 'COVER'
  | 'REVIVING'
  | 'DOWNED';

export interface PlayerLoadout {
  name: string;
  primary: PrimaryWeaponId;
  secondary: SecondaryWeaponId;
  optic: OpticId;
  uniform: UniformId;
  helmet: HelmetId;
  vest: VestId;
  backpack: BackpackId;
  gadget: GadgetId;
  character?: CharacterCustomization;
}

export interface SquadMemberProfile {
  id: string;
  callsign: string;
  classId: SquadClassId;
  roleTitle: string;
  behavior: SquadBehaviorType;
  level: number;
  xp: number;
  maxHpBonus: number;
  accuracyBonus: number;
  speedBonus: number;
  color: number;
  gearAccent: number;
  helmet: HelmetId;
  vest: VestId;
  backpack: BackpackId;
  weapon: PrimaryWeaponId;
}

export interface SquadMemberStatus {
  id: string;
  callsign: string;
  role: string;
  classId: SquadClassId;
  level: number;
  hp: number;
  maxHp: number;
  state: SquadMemberState;
  distanceToPlayer: number;
  downedTimer: number;
  x: number;
  z: number;
}

export interface RadioMessage {
  id: string;
  sender: string;
  role: string;
  text: string;
  timestamp: number;
  priority?: 'normal' | 'alert' | 'command' | 'event';
  corrupted?: boolean;
}

export interface ObjectiveState {
  id: string;
  title: string;
  description: string;
  completed: boolean;
  optional?: boolean;
  progressText?: string;
  targetX: number;
  targetZ: number;
}

export interface MapMarker {
  id: string;
  type:
    | 'squad'
    | 'ally_patrol'
    | 'enemy'
    | 'drone_ally'
    | 'drone_enemy'
    | 'ew_zone'
    | 'pickup'
    | 'objective'
    | 'waypoint'
    | 'survivor'
    | 'vehicle'
    | 'convoy'
    | 'event'
    | 'mp_ally'
    | 'mp_enemy'
    | 'flying_object'
    | 'wreckage'
    | 'camp_object'
    | 'crater';
  x: number;
  z: number;
  label?: string;
  radius?: number;
  spotted?: boolean;
}

export interface DroneTargetBox {
  id: string;
  screenX: number;
  screenY: number;
  distance: number;
  kind: 'enemy' | 'drone' | 'ew' | 'vehicle';
  label: string;
}

export interface GameSettings {
  difficulty: DifficultyLevel;
  graphicsQuality: GraphicsQuality;
  mouseSensitivity: number;
  fov: number;
  masterVolume: number;
  sfxVolume: number;
  ambientVolume: number;
  uiVolume: number;
  radioVolume: number;
  musicVolume: number;
  rainEnabled: boolean;
  dynamicWeather: boolean;
  dynamicTimeOfDay: boolean;
}

export interface PlayerCareerStats {
  totalKills: number;
  headshots: number;
  dronesDestroyed: number;
  jammersDisabled: number;
  missionsCompleted: number;
  modesPlayed: number;
  vehiclesDrivenMeters: number;
  survivorsRescued: number;
  playTimeSeconds: number;
  matchesPlayed: number;
  matchesWon: number;
  shotsFired: number;
  shotsHit: number;
}

export interface MatchHistoryEntry {
  id: string;
  date: string;
  title: string;
  mode: GameModeId | MultiplayerModeId;
  mapId: MapBiomeId;
  classId: string;
  outcome: 'win' | 'loss';
  kills: number;
  headshots: number;
  accuracyPct: number;
  durationSec: number;
  xpEarned: number;
}

export interface JournalEntry {
  id: string;
  date: string;
  title: string;
  mode: GameModeId;
  mapId: MapBiomeId;
  outcome: 'win' | 'loss';
  summary: string;
  choiceMade?: string;
}

export interface SaveProgress {
  xp: number;
  level: number;
  highestUnlockedMission: number;
  completedMissions: number[];
  lastMissionIndex: number;
  selectedClassId: string;
  unlockedItems: string[];
  activeLoadout: PlayerLoadout;
  savedPresets: PlayerLoadout[];
  activeSquadIds: string[];
  squadRoster: SquadMemberProfile[];
  achievements: string[];
  stats: PlayerCareerStats;
  journal: JournalEntry[];
  matchHistory: MatchHistoryEntry[];
  campaignChoices: Record<string, string>;
  settings: GameSettings;
}

export type CameraMode = 'fps' | 'recon_drone' | 'fpv_drone' | 'vehicle';

export interface ActiveChoicePrompt {
  id: string;
  speaker: string;
  prompt: string;
  optionA: { id: string; label: string; effectText: string };
  optionB: { id: string; label: string; effectText: string };
}

export interface LaunchRequest {
  mode: GameModeId;
  mapId: MapBiomeId;
  missionIndex: number;
  weather?: WeatherMode;
  timeOfDay?: TimeOfDayMode;
}

export interface HudSnapshot {
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  stamina: number;
  stance: PlayerStance;
  weaponSlot: WeaponSlot;
  primaryWeaponName: string;
  secondaryWeaponName: string;
  opticName: string;
  fireMode: FireMode;
  magAmmo: number;
  maxMagAmmo: number;
  reserveAmmo: number;
  grenades: number;
  medkits: number;
  isReloading: boolean;
  isAiming: boolean;
  flashlightOn: boolean;
  nvgActive: boolean;
  cameraMode: CameraMode;
  thirdPersonView: boolean;
  indoorAcoustic: boolean;
  groundWetness: number;
  classId: string;
  className: string;
  classAbilityName: string;
  classAbilityCooldown: number;
  classAbilityMaxCooldown: number;
  classAbilityActiveTimer: number;
  vehicleKind: VehicleKind | null;
  vehicleName: string | null;
  vehicleSpeedKmh: number;
  vehicleHp: number;
  vehicleMaxHp: number;
  vehicleHasTurret: boolean;
  droneBattery: number;
  droneActive: boolean;
  droneAltitude: number;
  droneDistance: number;
  droneZoom: number;
  droneTargets: DroneTargetBox[];
  fpvCooldown: number;
  fpvMaxCooldown: number;
  signalStrength: number;
  ewInterference: number;
  ewAlertText: string | null;
  enemyDroneAlert: boolean;
  enemyFpvAlert: boolean;
  crosshairSpread: number;
  hitMarkerTimer: number;
  headshotMarker: boolean;
  damageFlashTimer: number;
  damageDirectionAngle: number | null;
  interactPrompt: string | null;
  interactProgress: number;
  playerX: number;
  playerY: number;
  playerZ: number;
  playerYaw: number;
  mapId: MapBiomeId;
  gameMode: GameModeId;
  weather: WeatherMode;
  timeOfDay: TimeOfDayMode;
  zoneName: string;
  missionIndex: number;
  missionTitle: string;
  missionTimer: number;
  survivalWave: number;
  modeScore: number;
  convoyHp: number | null;
  convoyProgress: number | null;
  baseHp: number | null;
  activeEventBanner: string | null;
  activeChoice: ActiveChoicePrompt | null;
  objectives: ObjectiveState[];
  squad: SquadMemberStatus[];
  squadCommand: SquadCommandType;
  squadWaypoint: { x: number; z: number } | null;
  markers: MapMarker[];
  radioLog: RadioMessage[];
  kills: number;
  headshots: number;
  dronesDestroyed: number;
  jammersDisabled: number;
  xpEarnedSession: number;
  pointerLocked: boolean;
  isMultiplayer?: boolean;
  mpMode?: MultiplayerModeId;
  mpRoomName?: string;
  mpTeam?: TeamId;
  mpAlive?: boolean;
  mpRespawnTimer?: number;
  mpTeamScores?: { alpha: number; bravo: number };
  mpTimeRemaining?: number;
  mpCapturePoints?: CapturePointNetState[];
  mpPlayers?: LobbyPlayerState[];
  mpKillfeed?: KillFeedEntry[];
  mpChatMessages?: ChatMessagePayload[];
  shovelSoil: SoilType;
  shovelRadius: number;
  buildItem: PlaceableObjectType;
  buildRotationDeg: number;
  buildValid: boolean;
  carryingItemLabel: string | null;
  flyingObjects: FlyingObjectStatus[];
  placedObjectsCount: number;
  cratersCount: number;
  terrainEditsCount: number;
}

export interface MissionStage {
  id: string;
  title: string;
  description: string;
  type: 'reach' | 'clear_zone' | 'disable_jammer' | 'rescue' | 'hold_evac';
  targetX: number;
  targetZ: number;
  radius: number;
  requiredCount?: number;
  holdDuration?: number;
  radioOnStart: { sender: string; role: string; text: string }[];
  spawnWave?: {
    count: number;
    centerX: number;
    centerZ: number;
    spread: number;
    includeMarksman?: boolean;
    includeDrone?: boolean;
    includeFpv?: boolean;
  };
}

export interface MissionChoicePoint {
  triggerStageIndex: number;
  choice: ActiveChoicePrompt;
}

export interface MissionDefinition {
  index: number;
  code: string;
  mapId: MapBiomeId;
  title: string;
  subtitle: string;
  briefing: string;
  zoneLabel: string;
  weather: WeatherMode;
  timeOfDay: TimeOfDayMode;
  startX: number;
  startZ: number;
  startYaw: number;
  xpReward: number;
  ewZones: { id: string; x: number; z: number; radius: number; label: string }[];
  pickups: { id: string; type: 'ammo' | 'medkit' | 'intel'; x: number; z: number }[];
  sideObjective?: {
    id: string;
    title: string;
    description: string;
    x: number;
    z: number;
    xpBonus: number;
  };
  choicePoint?: MissionChoicePoint;
  stages: MissionStage[];
}
