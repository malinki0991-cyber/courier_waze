import crypto from 'node:crypto';
import fs from 'node:fs';
import type { WebSocket } from 'ws';
import type {
  BuildingDamageMark,
  MapBiomeId,
  PhysicsPropKind,
  PhysicsPropState,
  PlaceableObjectType,
  PlacedWorldObject,
  PlayerLoadout,
  PlayerStance,
  PrimaryWeaponId,
  SecondaryWeaponId,
  SoilType,
  TerrainModification,
  WeaponSlot,
} from '../src/game/types.ts';
import {
  CHARACTER_CLASSES,
  characterFingerprint,
  computeCharacterStats,
  mapBackpackToLegacy,
  mapCamoToLegacyUniform,
  mapHelmetToLegacy,
  mapLegacyToHelmet,
  mapLegacyUniformToCamo,
  mapVestToLegacy,
  sanitizeCharacterCustomization,
  type CamoPatternId,
  type CharacterCustomization,
  type EyewearStyleId,
  type FacialDetailId,
  type SkinToneId,
} from '../src/shared/character.ts';
import {
  groundHeightAt,
  MAP_BUILDING_FOOTPRINTS,
  type BuildingFootprint,
} from '../src/game/terrain.ts';
import {
  CLIENT_PROTOCOL_VERSION,
  MULTIPLAYER_MODES,
  SERVER_WEAPON_SPECS,
  type CapturePointNetState,
  type ChatMessagePayload,
  type ClientWsMessage,
  type CreateRoomPayload,
  type LobbyPlayerState,
  type MultiplayerModeId,
  type OnlineDirectoryPlayer,
  type RemoteAnimMode,
  type RemotePlayerTransform,
  type RoomFlyingObjectState,
  type RoomSnapshot,
  type ServerListItem,
  type ServerWsMessage,
  type TeamId,
} from '../src/shared/multiplayer.ts';

const VALID_MAPS = new Set<MapBiomeId>([
  'forest_frontier',
  'river_kpp',
  'rural_village',
  'ruined_city',
  'alpine_base',
  'industrial_zone',
  'mountain_ridge',
  'farmlands',
  'coastal_port',
  'abandoned_airfield',
  'rail_station',
]);

const VALID_MODES = new Set<MultiplayerModeId>([
  'tdm',
  'domination',
  'ffa',
  'coop_defense',
  'coop_patrol',
]);

const VALID_STANCES = new Set<PlayerStance>(['stand', 'crouch', 'prone']);
const VALID_ANIMS = new Set<RemoteAnimMode>(['idle', 'walk', 'run', 'crouch', 'downed']);
const VALID_SLOTS = new Set<WeaponSlot>(['rifle', 'pistol', 'tablet', 'shovel', 'builder']);
const VALID_PLACEABLE_TYPES = new Set<PlaceableObjectType>([
  'street_light',
  'portable_lamp',
  'tent',
  'crate',
  'table',
  'chair',
  'bench',
  'container',
  'cover_sandbags',
  'generator',
  'radio_station',
  'watchtower_shelter',
  'campfire',
]);
const VALID_SOILS = new Set<SoilType>(['dirt', 'sand', 'snow', 'mud']);
const VALID_PROP_KINDS = new Set<PhysicsPropKind>([
  'fuel_can',
  'ammo_case',
  'portable_radio',
  'tool_box',
  'lantern_prop',
]);

const DEFAULT_LOADOUT: PlayerLoadout = {
  name: 'Штатный штурмовик',
  primary: 'ak12m',
  secondary: 'pya',
  optic: 'holo',
  uniform: 'woodland',
  helmet: 'pasgt',
  vest: 'light_rig',
  backpack: 'assault_25l',
  gadget: 'recon_drone',
  character: { ...CHARACTER_CLASSES.assault.defaultCharacter },
};

const PROFILE_STORE_PATH = '/tmp/frontline-character-profiles.json';

export interface StoredPlayerProfile {
  callsign: string;
  level: number;
  unlockedItems: string[];
  activeLoadout: PlayerLoadout;
  savedPresets: PlayerLoadout[];
  updatedAt: number;
}

const RECONNECT_GRACE_MS = 25_000;
const RESPAWN_DELAY_MS = 4_000;
const SPAWN_INVULN_MS = 2_200;
const PICKUP_RESPAWN_MS = 22_000;

interface ServerPlayer {
  id: string;
  reconnectToken: string;
  ws: WebSocket | null;
  callsign: string;
  level: number;
  unlockedItems: string[];
  loadout: PlayerLoadout;
  roomId: string | null;
  team: TeamId;
  ready: boolean;
  ping: number;
  connected: boolean;
  disconnectedAt: number | null;
  kills: number;
  deaths: number;
  score: number;
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  alive: boolean;
  respawnAt: number | null;
  spawnProtectedUntil: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  stance: PlayerStance;
  animMode: RemoteAnimMode;
  weaponSlot: WeaponSlot;
  flashlightOn: boolean;
  lastStateAt: number;
  lastShotAt: number;
  voiceMuted: boolean;
  voiceSpeaking: boolean;
  msgWindowStart: number;
  msgCount: number;
}

interface ServerBot {
  id: string;
  callsign: string;
  team: TeamId;
  loadout: PlayerLoadout;
  variantSeed: number;
  kills: number;
  deaths: number;
  score: number;
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  alive: boolean;
  respawnAt: number | null;
  spawnProtectedUntil: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  stance: PlayerStance;
  animMode: RemoteAnimMode;
  weaponSlot: WeaponSlot;
  flashlightOn: boolean;
  patrolAnchorX: number;
  patrolAnchorZ: number;
  goalX: number;
  goalZ: number;
  strafeSign: number;
  strafeSwitchAt: number;
  nextFireAt: number;
  targetId: string | null;
  lastPosX?: number;
  lastPosZ?: number;
  stuckTimer?: number;
}

type ServerWeatherKind = 'clear' | 'mist' | 'overcast' | 'rain' | 'storm';

interface ServerRoom {
  id: string;
  name: string;
  hostId: string;
  mapId: MapBiomeId;
  mode: MultiplayerModeId;
  maxPlayers: number;
  isPublic: boolean;
  inviteOnly: boolean;
  inviteCode: string;
  passwordHash: string | null;
  passwordSalt: string | null;
  status: 'lobby' | 'in_game';
  createdAt: number;
  matchStartedAt: number | null;
  matchTimeRemaining: number;
  teamScores: { alpha: number; bravo: number };
  capturePoints: CapturePointNetState[];
  playerIds: string[];
  bots: ServerBot[];
  coopWave: number;
  lastScoreSyncAt: number;
  doors: Record<string, boolean>;
  worldToggles: Record<string, boolean>;
  collectedPickups: Map<string, number>;
  placedObjects: PlacedWorldObject[];
  terrainMods: TerrainModification[];
  buildingDamages: BuildingDamageMark[];
  damagedProps: Map<string, number>;
  destroyedProps: Set<string>;
  collectedWrecks: Set<string>;
  physicsProps: Map<string, PhysicsPropState>;
  flyingStates: Map<string, RoomFlyingObjectState>;
  worldTimeOfDay: number;
  worldWeather: ServerWeatherKind;
  worldWetness: number;
  nextWeatherSwitchAt: number;
  nextEnvSyncAt: number;
  lastTickAt: number;
}

const DEFAULT_FLYING_INITIAL_HP: Record<string, number> = {
  'fly-geran-1': 100,
  'fly-geran-2': 100,
  'fly-recon-1': 85,
  'fly-cargo-1': 120,
};

function createDefaultFlyingStatesMap(): Map<string, RoomFlyingObjectState> {
  const map = new Map<string, RoomFlyingObjectState>();
  for (const [id, hp] of Object.entries(DEFAULT_FLYING_INITIAL_HP)) {
    map.set(id, { id, state: 'patrol', hp, x: 0, y: 24, z: 0 });
  }
  return map;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function sanitizeText(raw: unknown, maxLen: number, fallback = ''): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[\u0000-\u001F\u007F<>]/g, '').trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, maxLen);
}

const WEAPON_UNLOCK_LEVELS: Record<string, number> = {
  'primary:ak12m': 1,
  'primary:val': 2,
  'primary:pkp': 4,
  'primary:svd': 3,
  'secondary:pya': 1,
  'secondary:aps': 2,
  'optic:iron': 1,
  'optic:holo': 1,
  'optic:acog': 2,
  'optic:thermal': 5,
  'gadget:recon_drone': 1,
  'gadget:rangefinder': 1,
  'gadget:field_medkit': 2,
  'gadget:fpv_drone': 3,
};

function sanitizeLoadout(
  raw: unknown,
  playerLevel = 1,
  unlockedItems: string[] = []
): { loadout: PlayerLoadout; adjusted: boolean } {
  if (!raw || typeof raw !== 'object') {
    return {
      loadout: { ...DEFAULT_LOADOUT, character: { ...CHARACTER_CLASSES.assault.defaultCharacter } },
      adjusted: true,
    };
  }
  const obj = raw as Record<string, unknown>;
  const level = clamp(Math.round(Number(playerLevel) || 1), 1, 25);
  const unlockedSet = new Set(unlockedItems);

  const canUse = (prefix: string, id: string): boolean => {
    const req = WEAPON_UNLOCK_LEVELS[`${prefix}:${id}`];
    if (req === undefined) return false;
    return level >= req || unlockedSet.has(`${prefix}:${id}`);
  };

  let adjusted = false;
  const pickWeapon = <T extends string>(prefix: string, candidate: unknown, fallback: T): T => {
    const s = String(candidate ?? '');
    if (canUse(prefix, s)) return s as T;
    if (s && s !== fallback) adjusted = true;
    return fallback;
  };

  const rawChar = obj.character;
  const fallbackFromLegacy = {
    ...CHARACTER_CLASSES.assault.defaultCharacter,
    camoPattern: mapLegacyUniformToCamo(
      (['woodland', 'urban', 'arctic', 'spetsnaz', 'desert'].includes(String(obj.uniform))
        ? obj.uniform
        : 'woodland') as PlayerLoadout['uniform']
    ),
    ...mapLegacyToHelmet(
      (['pasgt', 'fast_nvg', 'altyn', 'boonie'].includes(String(obj.helmet))
        ? obj.helmet
        : 'pasgt') as PlayerLoadout['helmet']
    ),
    vest: (['light_rig', 'plate_6b45', 'heavy_jugg'].includes(String(obj.vest))
      ? obj.vest
      : 'light_rig') as PlayerLoadout['vest'],
    backpack: (['assault_25l', 'medic_bag', 'radio_pack', 'ammo_carrier'].includes(String(obj.backpack))
      ? obj.backpack
      : 'assault_25l') as PlayerLoadout['backpack'],
  };

  const sanitizedChar = sanitizeCharacterCustomization(rawChar ?? fallbackFromLegacy, level, unlockedItems);
  if (rawChar && typeof rawChar === 'object') {
    const rawFingerprint = characterFingerprint({
      ...sanitizedChar,
      ...(rawChar as Record<string, unknown>),
    } as typeof sanitizedChar);
    if (rawFingerprint !== characterFingerprint(sanitizedChar)) {
      adjusted = true;
    }
  }

  const sanitized: PlayerLoadout = {
    name: sanitizeText(obj.name, 32, DEFAULT_LOADOUT.name),
    primary: pickWeapon('primary', obj.primary, DEFAULT_LOADOUT.primary),
    secondary: pickWeapon('secondary', obj.secondary, DEFAULT_LOADOUT.secondary),
    optic: pickWeapon('optic', obj.optic, DEFAULT_LOADOUT.optic),
    uniform: mapCamoToLegacyUniform(sanitizedChar.camoPattern),
    helmet: mapHelmetToLegacy(sanitizedChar.helmet, sanitizedChar.headwear),
    vest: mapVestToLegacy(sanitizedChar.vest),
    backpack: mapBackpackToLegacy(sanitizedChar.backpack),
    gadget: pickWeapon('gadget', obj.gadget, DEFAULT_LOADOUT.gadget),
    character: sanitizedChar,
  };

  return { loadout: sanitized, adjusted };
}

function hashPassword(password: string): { hash: string; salt: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 32).toString('hex');
  return { hash, salt };
}

function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  const candidate = crypto.scryptSync(password, salt, 32);
  const expected = Buffer.from(expectedHash, 'hex');
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

function getArmorForLoadout(loadout: PlayerLoadout): number {
  if (loadout.character) {
    return computeCharacterStats(loadout.character).armor;
  }
  const vestArmor =
    loadout.vest === 'heavy_jugg' ? 115 : loadout.vest === 'plate_6b45' ? 70 : 35;
  const helmetArmor =
    loadout.helmet === 'altyn'
      ? 32
      : loadout.helmet === 'fast_nvg'
      ? 15
      : loadout.helmet === 'pasgt'
      ? 12
      : 0;
  return vestArmor + helmetArmor;
}

function getSpawnPoint(
  mode: MultiplayerModeId,
  team: TeamId,
  slotIndex: number
): { x: number; y: number; z: number; yaw: number } {
  const spreadAngle = ((slotIndex % 6) - 2.5) * 0.45;
  if (mode === 'ffa') {
    const ringAngle = (slotIndex * 1.15) % (Math.PI * 2);
    const radius = 58 + (slotIndex % 3) * 16;
    const x = Math.cos(ringAngle) * radius;
    const z = Math.sin(ringAngle) * radius;
    return { x, y: 1.5, z, yaw: Math.atan2(x, z) };
  }
  if (mode === 'coop_defense' || mode === 'coop_patrol') {
    const x = -10 + (slotIndex % 4) * 6;
    const z = -76 + Math.floor(slotIndex / 4) * 5;
    return { x, y: 1.5, z, yaw: Math.PI };
  }
  if (team === 'alpha') {
    const x = -18 + Math.sin(spreadAngle) * 20;
    const z = -92 + Math.cos(spreadAngle) * 8;
    return { x, y: 1.5, z, yaw: Math.PI };
  }
  const x = 18 + Math.sin(spreadAngle) * 20;
  const z = 92 - Math.cos(spreadAngle) * 8;
  return { x, y: 1.5, z, yaw: 0 };
}

function buildCapturePoints(mode: MultiplayerModeId): CapturePointNetState[] {
  if (mode !== 'domination') return [];
  return [
    { id: 'cp-a', label: 'Рубеж А (Юг)', x: -12, z: -32, radius: 14, owner: 'neutral', progress: 0 },
    { id: 'cp-b', label: 'Рубеж Б (Центр)', x: 6, z: 4, radius: 15, owner: 'neutral', progress: 0 },
    { id: 'cp-c', label: 'Рубеж В (Север)', x: -6, z: 48, radius: 14, owner: 'neutral', progress: 0 },
  ];
}

const BOT_CALLSIGNS_ALPHA = [
  'Грач',
  'Стриж',
  'Кобальт',
  'Кедр',
  'Соболь',
  'Вектор',
];

const BOT_CALLSIGNS_BRAVO = [
  'Коршун',
  'Скиф',
  'Волк',
  'Рысь',
  'Булат',
  'Гром',
  'Тайга',
  'Бастион',
  'Вихрь',
];

function buildBotLoadout(seed: number, team: TeamId, mode: MultiplayerModeId): PlayerLoadout {
  const primaries: PrimaryWeaponId[] = ['ak12m', 'val', 'pkp', 'svd'];
  const primary = primaries[seed % primaries.length];
  const helmets: PlayerLoadout['helmet'][] = ['pasgt', 'fast_nvg', 'altyn', 'boonie'];
  const vests: PlayerLoadout['vest'][] = ['light_rig', 'plate_6b45', 'heavy_jugg'];
  const camos: CamoPatternId[] =
    team === 'alpha'
      ? ['emr_flora', 'olive_drab', 'multicam']
      : ['ranger_green', 'urban_gray', 'desert_tan'];
  const baseChar: CharacterCustomization = {
    ...CHARACTER_CLASSES[primary === 'svd' ? 'sniper' : primary === 'pkp' ? 'engineer' : 'assault']
      .defaultCharacter,
  };
  const helmetPick = helmets[(seed + (team === 'bravo' ? 1 : 0)) % helmets.length];
  const vestPick = vests[(seed + (primary === 'pkp' ? 2 : 0)) % vests.length];
  const camoPick = camos[seed % camos.length];
  const skinTones: SkinToneId[] = ['fair', 'olive', 'tan', 'bronze'];
  const eyewearList: EyewearStyleId[] = ['none', 'goggles_clear', 'goggles_smoke', 'ballistic_glasses'];
  const faceDetails: FacialDetailId[] = ['clean', 'stubble', 'beard', 'camo_paint'];

  const char: CharacterCustomization = {
    ...baseChar,
    skinTone: skinTones[seed % skinTones.length],
    camoPattern: camoPick,
    eyewear: eyewearList[(seed + 1) % eyewearList.length],
    facialDetail: faceDetails[seed % faceDetails.length],
    helmet: mapLegacyToHelmet(helmetPick).helmet,
    headwear: mapLegacyToHelmet(helmetPick).headwear,
    vest: vestPick,
    backpack: primary === 'pkp' ? 'ammo_carrier' : 'assault_25l',
  };

  return {
    name: mode.startsWith('coop') && team === 'bravo' ? 'Штурмовик противника' : 'Боец ИИ',
    primary,
    secondary: seed % 2 === 0 ? 'pya' : 'aps',
    optic: primary === 'svd' ? 'acog' : seed % 3 === 0 ? 'holo' : 'iron',
    uniform: mapCamoToLegacyUniform(camoPick),
    helmet: helmetPick,
    vest: vestPick,
    backpack: primary === 'pkp' ? 'ammo_carrier' : 'assault_25l',
    gadget: 'recon_drone',
    character: char,
  };
}

function pushOutFromFootprints(
  x: number,
  z: number,
  radius: number,
  footprints: BuildingFootprint[]
): { x: number; z: number } {
  let rx = clamp(x, -152, 152);
  let rz = clamp(z, -152, 152);
  for (let i = 0; i < footprints.length; i++) {
    const b = footprints[i];
    const hw = b.w * 0.5 + radius + 0.6;
    const hd = b.d * 0.5 + radius + 0.6;
    const dx = rx - b.x;
    const dz = rz - b.z;
    if (Math.abs(dx) < hw && Math.abs(dz) < hd) {
      const overlapX = hw - Math.abs(dx);
      const overlapZ = hd - Math.abs(dz);
      if (overlapX < overlapZ) {
        rx += dx >= 0 ? overlapX : -overlapX;
      } else {
        rz += dz >= 0 ? overlapZ : -overlapZ;
      }
    }
  }
  return { x: rx, z: rz };
}

function segmentBlockedByBuildings(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  footprints: BuildingFootprint[]
): boolean {
  const dx = bx - ax;
  const dz = bz - az;
  const dist = Math.hypot(dx, dz);
  if (dist < 1) return false;
  const steps = Math.min(28, Math.max(4, Math.ceil(dist / 3.5)));
  for (let s = 1; s < steps; s++) {
    const t = s / steps;
    const px = ax + dx * t;
    const pz = az + dz * t;
    for (let i = 0; i < footprints.length; i++) {
      const b = footprints[i];
      if (b.ruined) continue;
      if (Math.abs(px - b.x) < b.w * 0.45 && Math.abs(pz - b.z) < b.d * 0.45) {
        return true;
      }
    }
  }
  return false;
}

export class RoomManager {
  private players = new Map<string, ServerPlayer>();
  private tokenToPlayerId = new Map<string, string>();
  private socketToPlayerId = new Map<WebSocket, string>();
  private rooms = new Map<string, ServerRoom>();
  private inviteCodeToRoomId = new Map<string, string>();
  private savedProfiles = new Map<string, StoredPlayerProfile>();
  private simInterval: ReturnType<typeof setInterval>;

  constructor() {
    this.loadProfilesFromDisk();
    this.simInterval = setInterval(() => this.tick(), 50);
  }

  private loadProfilesFromDisk(): void {
    try {
      if (!fs.existsSync(PROFILE_STORE_PATH)) return;
      const raw = JSON.parse(fs.readFileSync(PROFILE_STORE_PATH, 'utf8')) as Record<
        string,
        StoredPlayerProfile
      >;
      if (raw && typeof raw === 'object') {
        for (const [key, val] of Object.entries(raw)) {
          if (val && typeof val === 'object') {
            this.savedProfiles.set(key, val);
          }
        }
      }
    } catch {
      // ignore corrupted or absent disk cache
    }
  }

  private persistProfilesToDisk(): void {
    try {
      const obj: Record<string, StoredPlayerProfile> = {};
      for (const [k, v] of this.savedProfiles.entries()) {
        obj[k] = v;
      }
      fs.writeFileSync(PROFILE_STORE_PATH, JSON.stringify(obj), 'utf8');
    } catch {
      // ignore fs errors
    }
  }

  public getProfile(callsignRaw: string): StoredPlayerProfile | null {
    const key = sanitizeText(callsignRaw, 24).toLowerCase();
    if (!key) return null;
    return this.savedProfiles.get(key) ?? null;
  }

  public saveProfile(payload: {
    callsign: string;
    level?: number;
    unlockedItems?: string[];
    activeLoadout: unknown;
    savedPresets?: unknown[];
  }): { profile: StoredPlayerProfile; adjusted: boolean } {
    const callsign = sanitizeText(payload.callsign, 24, 'Боец-1');
    const key = callsign.toLowerCase();
    const level = clamp(Math.round(Number(payload.level) || 1), 1, 25);
    const unlockedItems = Array.isArray(payload.unlockedItems)
      ? payload.unlockedItems.filter((x): x is string => typeof x === 'string').slice(0, 128)
      : [];

    const { loadout: activeLoadout, adjusted } = sanitizeLoadout(
      payload.activeLoadout,
      level,
      unlockedItems
    );

    const savedPresets: PlayerLoadout[] = Array.isArray(payload.savedPresets)
      ? payload.savedPresets
          .slice(0, 4)
          .map((p) => sanitizeLoadout(p, level, unlockedItems).loadout)
      : [activeLoadout];

    const profile: StoredPlayerProfile = {
      callsign,
      level,
      unlockedItems,
      activeLoadout,
      savedPresets,
      updatedAt: Date.now(),
    };

    this.savedProfiles.set(key, profile);
    this.persistProfilesToDisk();

    // Update any connected player with matching callsign
    for (const p of this.players.values()) {
      if (p.callsign.toLowerCase() === key) {
        p.level = level;
        p.unlockedItems = unlockedItems;
        p.loadout = activeLoadout;
        p.maxArmor = getArmorForLoadout(activeLoadout);
        if (p.roomId) {
          const room = this.rooms.get(p.roomId);
          if (room) this.broadcastRoomUpdate(room);
        }
      }
    }

    return { profile, adjusted };
  }

  public dispose(): void {
    clearInterval(this.simInterval);
  }

  public getStats(): { rooms: number; players: number } {
    let connectedCount = 0;
    for (const p of this.players.values()) {
      if (p.connected) connectedCount++;
    }
    return { rooms: this.rooms.size, players: connectedCount };
  }

  public listServers(searchQuery?: string, modeFilter?: string): ServerListItem[] {
    const q = (searchQuery ?? '').trim().toLowerCase();
    const list: ServerListItem[] = [];
    for (const room of this.rooms.values()) {
      if (!room.isPublic && !q) continue;
      if (modeFilter && modeFilter !== 'all' && room.mode !== modeFilter) continue;
      const host = this.players.get(room.hostId);
      const item: ServerListItem = {
        id: room.id,
        name: room.name,
        hostName: host?.callsign ?? 'Командир',
        mapId: room.mapId,
        mode: room.mode,
        playerCount: room.playerIds.length,
        maxPlayers: room.maxPlayers,
        status: room.status,
        hasPassword: room.passwordHash !== null,
        isPublic: room.isPublic,
        inviteOnly: room.inviteOnly,
        createdAt: room.createdAt,
      };
      if (q) {
        const matches =
          item.name.toLowerCase().includes(q) ||
          item.hostName.toLowerCase().includes(q) ||
          item.id.toLowerCase().includes(q);
        if (!matches) continue;
        // Private servers are hidden from unsearched general browsing unless searched or invite code used
        if (!room.isPublic && item.name.toLowerCase() !== q) continue;
      }
      list.push(item);
    }
    list.sort((a, b) => b.createdAt - a.createdAt);
    return list;
  }

  public resolveInviteCode(codeRaw: string): ServerListItem | null {
    const code = sanitizeText(codeRaw, 16).toUpperCase();
    if (!code) return null;
    const roomId = this.inviteCodeToRoomId.get(code);
    if (!roomId) return null;
    const room = this.rooms.get(roomId);
    if (!room) return null;
    const host = this.players.get(room.hostId);
    return {
      id: room.id,
      name: room.name,
      hostName: host?.callsign ?? 'Командир',
      mapId: room.mapId,
      mode: room.mode,
      playerCount: room.playerIds.length,
      maxPlayers: room.maxPlayers,
      status: room.status,
      hasPassword: room.passwordHash !== null,
      isPublic: room.isPublic,
      inviteOnly: room.inviteOnly,
      createdAt: room.createdAt,
    };
  }

  public getOnlineDirectory(): OnlineDirectoryPlayer[] {
    const out: OnlineDirectoryPlayer[] = [];
    for (const p of this.players.values()) {
      if (!p.connected) continue;
      out.push({
        id: p.id,
        callsign: p.callsign,
        inRoom: p.roomId !== null,
      });
    }
    return out;
  }

  public handleConnection(ws: WebSocket): void {
    ws.on('message', (data) => {
      let msg: ClientWsMessage;
      try {
        const text = typeof data === 'string' ? data : data.toString('utf8');
        if (text.length > 24_576) return;
        msg = JSON.parse(text) as ClientWsMessage;
      } catch {
        this.sendToSocket(ws, {
          type: 'error',
          code: 'BAD_JSON',
          message: 'Некорректный формат сетевого пакета.',
        });
        return;
      }

      if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;
      this.handleMessage(ws, msg);
    });

    ws.on('close', () => {
      const playerId = this.socketToPlayerId.get(ws);
      if (!playerId) return;
      this.socketToPlayerId.delete(ws);
      const player = this.players.get(playerId);
      if (!player || player.ws !== ws) return;

      player.ws = null;
      player.connected = false;
      player.disconnectedAt = Date.now();
      player.voiceSpeaking = false;

      if (player.roomId) {
        const room = this.rooms.get(player.roomId);
        if (room) {
          this.broadcastRoomUpdate(room);
        }
      }
      this.broadcastDirectory();
    });
  }

  private handleMessage(ws: WebSocket, msg: ClientWsMessage): void {
    if (msg.type === 'auth') {
      this.handleAuth(ws, msg);
      return;
    }

    const playerId = this.socketToPlayerId.get(ws);
    if (!playerId) {
      this.sendToSocket(ws, {
        type: 'error',
        code: 'UNAUTHENTICATED',
        message: 'Требуется авторизация сессии.',
      });
      return;
    }
    const player = this.players.get(playerId);
    if (!player) return;

    // Rate limiting: max 120 messages per 1000ms
    const now = Date.now();
    if (now - player.msgWindowStart > 1000) {
      player.msgWindowStart = now;
      player.msgCount = 0;
    }
    player.msgCount++;
    if (player.msgCount > 120) {
      return;
    }

    switch (msg.type) {
      case 'ping': {
        if (typeof msg.rtt === 'number' && Number.isFinite(msg.rtt)) {
          player.ping = clamp(Math.round(msg.rtt), 1, 999);
        }
        this.sendToPlayer(player, { type: 'pong', t: msg.t, serverTime: now });
        break;
      }
      case 'create_room':
        this.handleCreateRoom(player, msg.payload);
        break;
      case 'join_room':
        this.handleJoinRoom(player, msg);
        break;
      case 'leave_room':
        this.removePlayerFromRoom(player, 'Вы покинули сервер.');
        break;
      case 'set_ready':
        this.handleSetReady(player, Boolean(msg.ready));
        break;
      case 'set_team':
        this.handleSetTeam(player, msg.team);
        break;
      case 'update_loadout': {
        if (typeof msg.playerLevel === 'number') {
          player.level = clamp(Math.round(msg.playerLevel), 1, 25);
        }
        if (Array.isArray(msg.unlockedItems)) {
          player.unlockedItems = msg.unlockedItems
            .filter((x): x is string => typeof x === 'string')
            .slice(0, 128);
        }
        const validated = sanitizeLoadout(msg.loadout, player.level, player.unlockedItems);
        player.loadout = validated.loadout;
        player.maxArmor = getArmorForLoadout(player.loadout);
        if (player.alive) {
          player.armor = Math.min(player.armor, player.maxArmor);
        }
        this.sendToPlayer(player, {
          type: 'loadout_validated',
          loadout: player.loadout,
          adjusted: validated.adjusted,
        });
        if (player.roomId) {
          const room = this.rooms.get(player.roomId);
          if (room) this.broadcastRoomUpdate(room);
        }
        break;
      }
      case 'start_match':
        this.handleStartMatch(player);
        break;
      case 'return_to_lobby':
        this.handleReturnToLobby(player);
        break;
      case 'kick_player':
        this.handleKickPlayer(player, msg.targetId);
        break;
      case 'player_state':
        this.handlePlayerState(player, msg);
        break;
      case 'player_fire':
        this.handlePlayerFire(player, msg);
        break;
      case 'hit_claim':
        this.handleHitClaim(player, msg);
        break;
      case 'door_toggle':
        this.handleDoorToggle(player, msg.doorId);
        break;
      case 'pickup_collect':
        this.handlePickupCollect(player, msg.pickupId);
        break;
      case 'chat_send':
        this.handleChatSend(player, msg.text, msg.channel);
        break;
      case 'friend_invite':
        this.handleFriendInvite(player, msg.targetPlayerId);
        break;
      case 'voice_state':
        this.handleVoiceState(player, Boolean(msg.muted), Boolean(msg.speaking));
        break;
      case 'webrtc_signal':
        this.handleWebRtcSignal(player, msg);
        break;
      case 'env_place_object':
        this.handleEnvPlaceObject(player, msg.obj);
        break;
      case 'env_move_object':
        this.handleEnvMoveObject(player, msg);
        break;
      case 'env_remove_object':
        this.handleEnvRemoveObject(player, msg.id);
        break;
      case 'env_toggle_power':
        this.handleEnvTogglePower(player, msg.id, Boolean(msg.poweredOn));
        break;
      case 'env_terrain_mod':
        this.handleEnvTerrainMod(player, msg.mod);
        break;
      case 'env_building_damage':
        this.handleEnvBuildingDamage(player, msg.mark);
        break;
      case 'env_prop_damaged':
        this.handleEnvPropDamaged(player, msg.propId, msg.hpRatio);
        break;
      case 'env_prop_destroyed':
        this.handleEnvPropDestroyed(player, msg.propId);
        break;
      case 'world_interact_toggle':
        this.handleWorldInteractToggle(player, msg.interactId, Boolean(msg.state));
        break;
      case 'class_ability_used':
        this.handleClassAbilityUsed(player, msg);
        break;
      case 'env_physics_prop_update':
        this.handleEnvPhysicsProp(player, msg.prop);
        break;
      case 'env_flying_hit':
        this.handleEnvFlyingHit(player, msg);
        break;
      case 'env_flying_collect':
        this.handleEnvFlyingCollect(player, msg.wreckId);
        break;
      case 'env_reset_world':
        this.handleEnvResetWorld(player);
        break;
    }
  }

  private handleAuth(
    ws: WebSocket,
    msg: Extract<ClientWsMessage, { type: 'auth' }>
  ): void {
    if (msg.protocolVersion !== CLIENT_PROTOCOL_VERSION) {
      this.sendToSocket(ws, {
        type: 'error',
        code: 'VERSION_MISMATCH',
        message: `Несовместимая версия клиента (${msg.protocolVersion}). Требуется ${CLIENT_PROTOCOL_VERSION}.`,
      });
      return;
    }

    const callsign = sanitizeText(msg.callsign, 20, `Боец-${crypto.randomInt(100, 999)}`);
    const level = clamp(Math.round(Number(msg.playerLevel) || 1), 1, 25);
    const unlockedItems = Array.isArray(msg.unlockedItems)
      ? msg.unlockedItems.filter((x): x is string => typeof x === 'string').slice(0, 128)
      : [];
    const { loadout, adjusted } = sanitizeLoadout(msg.loadout, level, unlockedItems);

    // Check if reconnecting with existing token
    if (msg.reconnectToken) {
      const existingId = this.tokenToPlayerId.get(msg.reconnectToken);
      const existing = existingId ? this.players.get(existingId) : undefined;
      if (existing) {
        if (existing.ws && existing.ws !== ws) {
          this.socketToPlayerId.delete(existing.ws);
          try {
            existing.ws.close(1000, 'Replaced by reconnected session');
          } catch {
            // ignore
          }
        }
        existing.ws = ws;
        existing.connected = true;
        existing.disconnectedAt = null;
        existing.callsign = callsign;
        existing.level = level;
        existing.unlockedItems = unlockedItems;
        existing.loadout = loadout;
        existing.maxArmor = getArmorForLoadout(loadout);
        this.socketToPlayerId.set(ws, existing.id);

        this.sendToPlayer(existing, {
          type: 'welcome',
          playerId: existing.id,
          reconnectToken: existing.reconnectToken,
          protocolVersion: CLIENT_PROTOCOL_VERSION,
          onlinePlayers: this.getOnlineDirectory(),
        });
        this.sendToPlayer(existing, {
          type: 'loadout_validated',
          loadout: existing.loadout,
          adjusted,
        });

        if (existing.roomId) {
          const room = this.rooms.get(existing.roomId);
          if (room) {
            this.sendToPlayer(existing, {
              type: 'room_joined',
              room: this.serializeRoom(room),
              yourPlayerId: existing.id,
            });
            if (room.status === 'in_game') {
              this.sendToPlayer(existing, {
                type: 'match_started',
                room: this.serializeRoom(room),
                spawn: { x: existing.x, y: existing.y, z: existing.z, yaw: existing.yaw },
              });
            }
            this.broadcastRoomUpdate(room);
          } else {
            existing.roomId = null;
          }
        }
        this.broadcastDirectory();
        return;
      }
    }

    // Create fresh player session
    const id = `pl-${crypto.randomBytes(6).toString('hex')}`;
    const reconnectToken = crypto.randomBytes(24).toString('hex');
    const player: ServerPlayer = {
      id,
      reconnectToken,
      ws,
      callsign,
      level,
      unlockedItems,
      loadout,
      roomId: null,
      team: 'alpha',
      ready: false,
      ping: 24,
      connected: true,
      disconnectedAt: null,
      kills: 0,
      deaths: 0,
      score: 0,
      hp: 100,
      maxHp: 100,
      armor: getArmorForLoadout(loadout),
      maxArmor: getArmorForLoadout(loadout),
      alive: true,
      respawnAt: null,
      spawnProtectedUntil: 0,
      x: 0,
      y: 1.5,
      z: -80,
      yaw: 0,
      pitch: 0,
      stance: 'stand',
      animMode: 'idle',
      weaponSlot: 'rifle',
      flashlightOn: false,
      lastStateAt: Date.now(),
      lastShotAt: 0,
      voiceMuted: false,
      voiceSpeaking: false,
      msgWindowStart: Date.now(),
      msgCount: 0,
    };

    this.players.set(id, player);
    this.tokenToPlayerId.set(reconnectToken, id);
    this.socketToPlayerId.set(ws, id);

    this.sendToPlayer(player, {
      type: 'welcome',
      playerId: id,
      reconnectToken,
      protocolVersion: CLIENT_PROTOCOL_VERSION,
      onlinePlayers: this.getOnlineDirectory(),
    });
    this.sendToPlayer(player, {
      type: 'loadout_validated',
      loadout: player.loadout,
      adjusted,
    });
    this.broadcastDirectory();
  }

  private handleCreateRoom(player: ServerPlayer, payload: CreateRoomPayload): void {
    if (!payload || typeof payload !== 'object') return;
    if (player.roomId) {
      this.removePlayerFromRoom(player);
    }

    const name = sanitizeText(payload.name, 42, `Сервер ${player.callsign}`);
    const mapId: MapBiomeId = VALID_MAPS.has(payload.mapId) ? payload.mapId : 'forest_frontier';
    const mode: MultiplayerModeId = VALID_MODES.has(payload.mode) ? payload.mode : 'tdm';
    const maxPlayers = clamp(Math.round(Number(payload.maxPlayers) || 10), 2, 16);
    const isPublic = Boolean(payload.isPublic);
    const inviteOnly = Boolean(payload.inviteOnly);
    const callsign = sanitizeText(payload.callsign, 20, player.callsign);
    player.callsign = callsign;
    player.loadout = sanitizeLoadout(payload.loadout, player.level, player.unlockedItems).loadout;

    let passwordHash: string | null = null;
    let passwordSalt: string | null = null;
    const rawPass = typeof payload.password === 'string' ? payload.password.trim() : '';
    if (rawPass.length > 0) {
      const hashed = hashPassword(rawPass.slice(0, 64));
      passwordHash = hashed.hash;
      passwordSalt = hashed.salt;
    }

    const roomId = `srv-${crypto.randomBytes(4).toString('hex')}`;
    let inviteCode = crypto.randomBytes(3).toString('hex').toUpperCase();
    while (this.inviteCodeToRoomId.has(inviteCode)) {
      inviteCode = crypto.randomBytes(3).toString('hex').toUpperCase();
    }

    const modeMeta = MULTIPLAYER_MODES.find((m) => m.id === mode) ?? MULTIPLAYER_MODES[0];

    const room: ServerRoom = {
      id: roomId,
      name,
      hostId: player.id,
      mapId,
      mode,
      maxPlayers,
      isPublic,
      inviteOnly,
      inviteCode,
      passwordHash,
      passwordSalt,
      status: 'lobby',
      createdAt: Date.now(),
      matchStartedAt: null,
      matchTimeRemaining: modeMeta.durationSec,
      teamScores: { alpha: 0, bravo: 0 },
      capturePoints: buildCapturePoints(mode),
      playerIds: [player.id],
      bots: [],
      coopWave: 1,
      lastScoreSyncAt: 0,
      doors: {},
      worldToggles: {},
      collectedPickups: new Map(),
      placedObjects: [],
      terrainMods: [],
      buildingDamages: [],
      damagedProps: new Map(),
      destroyedProps: new Set(),
      collectedWrecks: new Set(),
      physicsProps: new Map(),
      flyingStates: createDefaultFlyingStatesMap(),
      worldTimeOfDay: 11.2,
      worldWeather: 'clear',
      worldWetness: 0,
      nextWeatherSwitchAt: Date.now() + 55_000,
      nextEnvSyncAt: Date.now() + 2_000,
      lastTickAt: Date.now(),
    };

    player.roomId = room.id;
    player.team = 'alpha';
    player.ready = true;
    player.kills = 0;
    player.deaths = 0;
    player.score = 0;

    this.rooms.set(room.id, room);
    this.inviteCodeToRoomId.set(inviteCode, room.id);

    this.sendToPlayer(player, {
      type: 'room_joined',
      room: this.serializeRoom(room),
      yourPlayerId: player.id,
    });
    this.broadcastDirectory();
  }

  private handleJoinRoom(
    player: ServerPlayer,
    msg: Extract<ClientWsMessage, { type: 'join_room' }>
  ): void {
    const room = this.rooms.get(msg.roomId);
    if (!room) {
      this.sendToPlayer(player, {
        type: 'error',
        code: 'ROOM_NOT_FOUND',
        message: 'Сервер не найден или уже закрыт.',
      });
      return;
    }

    if (room.playerIds.includes(player.id)) {
      this.sendToPlayer(player, {
        type: 'room_joined',
        room: this.serializeRoom(room),
        yourPlayerId: player.id,
      });
      return;
    }

    if (room.playerIds.length >= room.maxPlayers) {
      this.sendToPlayer(player, {
        type: 'error',
        code: 'ROOM_FULL',
        message: `Сервер заполнен (${room.playerIds.length}/${room.maxPlayers}).`,
      });
      return;
    }

    const providedCode = sanitizeText(msg.inviteCode, 16).toUpperCase();
    const codeMatches = providedCode.length > 0 && providedCode === room.inviteCode;

    if (room.inviteOnly && !codeMatches) {
      this.sendToPlayer(player, {
        type: 'error',
        code: 'INVITE_REQUIRED',
        message: 'Доступ на этот сервер открыт только по коду приглашения.',
      });
      return;
    }

    if (room.passwordHash && room.passwordSalt && !codeMatches) {
      const candidatePass = typeof msg.password === 'string' ? msg.password.trim() : '';
      if (!candidatePass || !verifyPassword(candidatePass, room.passwordSalt, room.passwordHash)) {
        this.sendToPlayer(player, {
          type: 'error',
          code: 'WRONG_PASSWORD',
          message: 'Неверный пароль сервера.',
        });
        return;
      }
    }

    if (player.roomId) {
      this.removePlayerFromRoom(player);
    }

    player.callsign = sanitizeText(msg.callsign, 20, player.callsign);
    player.loadout = sanitizeLoadout(msg.loadout, player.level, player.unlockedItems).loadout;
    player.roomId = room.id;
    player.ready = room.status === 'in_game';
    player.kills = 0;
    player.deaths = 0;
    player.score = 0;

    // Balance teams if team-based mode
    const modeMeta = MULTIPLAYER_MODES.find((m) => m.id === room.mode);
    if (modeMeta?.teamBased) {
      let alphaCount = 0;
      let bravoCount = 0;
      for (const pid of room.playerIds) {
        const m = this.players.get(pid);
        if (m?.team === 'bravo') bravoCount++;
        else alphaCount++;
      }
      player.team = alphaCount <= bravoCount ? 'alpha' : 'bravo';
    } else {
      player.team = 'alpha';
    }

    room.playerIds.push(player.id);

    const snapshot = this.serializeRoom(room);
    this.sendToPlayer(player, {
      type: 'room_joined',
      room: snapshot,
      yourPlayerId: player.id,
    });

    if (room.status === 'in_game') {
      if (room.mode === 'tdm' || room.mode === 'domination') {
        // Retire one bot from the joining player's team if total team size exceeds 4
        const teamHumans = room.playerIds.filter((pid) => this.players.get(pid)?.team === player.team).length;
        const teamBots = room.bots.filter((b) => b.team === player.team);
        if (teamHumans + teamBots.length > 4 && teamBots.length > 0) {
          const removeId = teamBots[teamBots.length - 1].id;
          room.bots = room.bots.filter((b) => b.id !== removeId);
        }
      } else if (room.mode === 'ffa') {
        if (room.playerIds.length + room.bots.length > 6 && room.bots.length > 0) {
          room.bots.pop();
        }
      }
      const spawn = getSpawnPoint(room.mode, player.team, room.playerIds.length - 1);
      this.resetPlayerCombatState(player, spawn);
      this.sendToPlayer(player, {
        type: 'match_started',
        room: this.serializeRoom(room),
        spawn,
      });
    }

    this.broadcastSystemChat(room, `${player.callsign} подключился к серверу.`);
    this.broadcastRoomUpdate(room);
    this.broadcastDirectory();
  }

  private removePlayerFromRoom(player: ServerPlayer, reason?: string): void {
    const roomId = player.roomId;
    if (!roomId) {
      if (reason) this.sendToPlayer(player, { type: 'room_left', reason });
      return;
    }

    player.roomId = null;
    player.ready = false;
    player.voiceSpeaking = false;

    const room = this.rooms.get(roomId);
    if (!room) {
      this.sendToPlayer(player, { type: 'room_left', reason });
      return;
    }

    room.playerIds = room.playerIds.filter((id) => id !== player.id);
    this.sendToPlayer(player, { type: 'room_left', reason });

    if (room.playerIds.length === 0) {
      this.inviteCodeToRoomId.delete(room.inviteCode);
      this.rooms.delete(room.id);
    } else {
      if (room.hostId === player.id) {
        const nextHostId =
          room.playerIds.find((id) => this.players.get(id)?.connected) ?? room.playerIds[0];
        room.hostId = nextHostId;
        const nextHost = this.players.get(nextHostId);
        if (nextHost) {
          nextHost.ready = true;
          this.broadcastSystemChat(room, `Новый командир сервера: ${nextHost.callsign}.`);
        }
      }
      this.broadcastSystemChat(room, `${player.callsign} покинул сервер.`);
      this.broadcastRoomUpdate(room);
    }
    this.broadcastDirectory();
  }

  private handleSetReady(player: ServerPlayer, ready: boolean): void {
    if (!player.roomId) return;
    const room = this.rooms.get(player.roomId);
    if (!room || room.status !== 'lobby') return;
    player.ready = ready;
    this.broadcastRoomUpdate(room);
  }

  private handleSetTeam(player: ServerPlayer, team: TeamId): void {
    if (!player.roomId) return;
    if (team !== 'alpha' && team !== 'bravo') return;
    const room = this.rooms.get(player.roomId);
    if (!room || room.status !== 'lobby') return;
    const modeMeta = MULTIPLAYER_MODES.find((m) => m.id === room.mode);
    if (!modeMeta?.teamBased) {
      player.team = 'alpha';
    } else {
      player.team = team;
    }
    this.broadcastRoomUpdate(room);
  }

  private handleStartMatch(player: ServerPlayer): void {
    if (!player.roomId) return;
    const room = this.rooms.get(player.roomId);
    if (!room) return;
    if (room.hostId !== player.id) {
      this.sendToPlayer(player, {
        type: 'error',
        code: 'HOST_ONLY',
        message: 'Только создатель сервера может запустить матч.',
      });
      return;
    }

    const modeMeta = MULTIPLAYER_MODES.find((m) => m.id === room.mode) ?? MULTIPLAYER_MODES[0];
    room.status = 'in_game';
    room.matchStartedAt = Date.now();
    room.matchTimeRemaining = modeMeta.durationSec;
    room.teamScores = { alpha: 0, bravo: 0 };
    room.capturePoints = buildCapturePoints(room.mode);
    room.coopWave = 1;
    room.lastScoreSyncAt = Date.now();
    room.doors = {};
    room.worldToggles = {};
    room.collectedPickups.clear();
    room.damagedProps.clear();
    room.worldTimeOfDay = 10.5;
    room.worldWeather = 'clear';
    room.worldWetness = 0;
    room.nextWeatherSwitchAt = Date.now() + 45_000;
    room.nextEnvSyncAt = Date.now() + 2_000;
    room.flyingStates = createDefaultFlyingStatesMap();
    this.populateRoomBots(room);

    const roomSnapshot = this.serializeRoom(room);
    room.playerIds.forEach((pid, idx) => {
      const p = this.players.get(pid);
      if (!p) return;
      p.kills = 0;
      p.deaths = 0;
      p.score = 0;
      const spawn = getSpawnPoint(room.mode, p.team, idx);
      this.resetPlayerCombatState(p, spawn);
      this.sendToPlayer(p, {
        type: 'match_started',
        room: roomSnapshot,
        spawn,
      });
    });
    this.broadcastRoomUpdate(room);
  }

  private handleReturnToLobby(player: ServerPlayer): void {
    if (!player.roomId) return;
    const room = this.rooms.get(player.roomId);
    if (!room || room.hostId !== player.id) return;
    room.status = 'lobby';
    room.matchStartedAt = null;
    room.bots = [];
    this.broadcastRoomUpdate(room);
  }

  private handleKickPlayer(player: ServerPlayer, targetId: string): void {
    if (!player.roomId) return;
    const room = this.rooms.get(player.roomId);
    if (!room || room.hostId !== player.id || targetId === player.id) return;
    const target = this.players.get(targetId);
    if (!target || target.roomId !== room.id) return;
    this.removePlayerFromRoom(target, 'Вы были исключены командиром сервера.');
  }

  private resetPlayerCombatState(
    player: ServerPlayer,
    spawn: { x: number; y: number; z: number; yaw: number }
  ): void {
    player.hp = 100;
    player.maxHp = 100;
    player.maxArmor = getArmorForLoadout(player.loadout);
    player.armor = player.maxArmor;
    player.alive = true;
    player.respawnAt = null;
    player.spawnProtectedUntil = Date.now() + SPAWN_INVULN_MS;
    player.x = spawn.x;
    player.y = spawn.y;
    player.z = spawn.z;
    player.yaw = spawn.yaw;
    player.pitch = 0;
    player.stance = 'stand';
    player.animMode = 'idle';
    player.lastStateAt = Date.now();
  }

  private handlePlayerState(
    player: ServerPlayer,
    msg: Extract<ClientWsMessage, { type: 'player_state' }>
  ): void {
    if (!player.roomId || !player.alive) return;
    const room = this.rooms.get(player.roomId);
    if (!room || room.status !== 'in_game') return;

    const now = Date.now();
    const dtSec = Math.max(0.016, Math.min(0.5, (now - player.lastStateAt) / 1000));
    const nx = clamp(Number(msg.x) || 0, -160, 160);
    const ny = clamp(Number(msg.y) || 0, -8, 95);
    const nz = clamp(Number(msg.z) || 0, -160, 160);

    // Server speed sanity check (permits vehicles & helicopters up to ~44 m/s, blocks teleport exploits)
    const dist = Math.hypot(nx - player.x, nz - player.z);
    if (dist <= 48 * dtSec + 4.5) {
      player.x = nx;
      player.y = ny;
      player.z = nz;
    }

    player.yaw = Number.isFinite(msg.yaw) ? msg.yaw : player.yaw;
    player.pitch = clamp(Number(msg.pitch) || 0, -1.55, 1.55);
    player.stance = VALID_STANCES.has(msg.stance) ? msg.stance : 'stand';
    player.animMode = VALID_ANIMS.has(msg.animMode) ? msg.animMode : 'idle';
    player.weaponSlot = VALID_SLOTS.has(msg.weaponSlot) ? msg.weaponSlot : 'rifle';
    player.flashlightOn = Boolean(msg.flashlightOn);
    player.lastStateAt = now;
  }

  private handlePlayerFire(
    player: ServerPlayer,
    msg: Extract<ClientWsMessage, { type: 'player_fire' }>
  ): void {
    if (!player.roomId || !player.alive) return;
    const room = this.rooms.get(player.roomId);
    if (!room || room.status !== 'in_game') return;

    const spec = SERVER_WEAPON_SPECS[msg.weaponId as PrimaryWeaponId | SecondaryWeaponId];
    if (!spec) return;

    const ox = clamp(Number(msg.ox) || player.x, -165, 165);
    const oy = clamp(Number(msg.oy) || player.y + 1.5, -8, 100);
    const oz = clamp(Number(msg.oz) || player.z, -165, 165);
    const dx = Number(msg.dx) || 0;
    const dy = Number(msg.dy) || 0;
    const dz = Number(msg.dz) || -1;
    const len = Math.hypot(dx, dy, dz) || 1;

    this.broadcastToRoomExcept(room, player.id, {
      type: 'player_fired',
      playerId: player.id,
      ox,
      oy,
      oz,
      dx: dx / len,
      dy: dy / len,
      dz: dz / len,
      weaponId: msg.weaponId,
    });
  }

  private handleHitClaim(
    attacker: ServerPlayer,
    msg: Extract<ClientWsMessage, { type: 'hit_claim' }>
  ): void {
    if (!attacker.roomId || !attacker.alive) return;
    const room = this.rooms.get(attacker.roomId);
    if (!room || room.status !== 'in_game') return;

    const victim = this.findRoomCombatant(room, msg.targetPlayerId);
    if (!victim || victim.id === attacker.id || !victim.alive) {
      return;
    }

    const modeMeta = MULTIPLAYER_MODES.find((m) => m.id === room.mode);
    if (room.mode !== 'ffa' && victim.team === attacker.team) {
      return; // No friendly fire on same team (also blocks Co-op alpha-vs-alpha)
    }

    const now = Date.now();
    if (now < victim.spawnProtectedUntil) return;

    const spec = SERVER_WEAPON_SPECS[msg.weaponId as PrimaryWeaponId | SecondaryWeaponId];
    if (!spec) return;

    // Rate-limit shots according to authoritative weapon RPM
    if (now - attacker.lastShotAt < spec.minIntervalMs * 0.72) return;
    attacker.lastShotAt = now;

    // Range verification against authoritative server positions
    const dist = Math.hypot(victim.x - attacker.x, victim.y - attacker.y, victim.z - attacker.z);
    if (dist > spec.range + 12) return;

    const rawDamage = spec.damage * (msg.isHeadshot ? spec.headshotMult : 1.0);
    this.applyDamageToCombatant(
      room,
      attacker,
      victim,
      rawDamage,
      Boolean(msg.isHeadshot),
      msg.weaponId,
      modeMeta?.isCoop ?? false
    );
  }

  private findRoomCombatant(room: ServerRoom, id: string): (ServerPlayer | ServerBot) | undefined {
    const hp = this.players.get(id);
    if (hp && hp.roomId === room.id) return hp;
    return room.bots.find((b) => b.id === id);
  }

  private applyDamageToCombatant(
    room: ServerRoom,
    attacker: ServerPlayer | ServerBot,
    victim: ServerPlayer | ServerBot,
    rawDamage: number,
    isHeadshot: boolean,
    weaponId: string,
    isCoop: boolean
  ): void {
    const now = Date.now();
    let hpDmg = rawDamage;
    if (victim.armor > 0) {
      const absorbed = Math.min(victim.armor, rawDamage * 0.55);
      victim.armor = Math.max(0, victim.armor - absorbed);
      hpDmg = Math.max(2, rawDamage - absorbed);
    }

    victim.hp = Math.max(0, Math.round(victim.hp - hpDmg));

    this.broadcastToRoom(room, {
      type: 'player_damaged',
      targetId: victim.id,
      attackerId: attacker.id,
      hp: victim.hp,
      armor: Math.round(victim.armor),
      damage: Math.round(hpDmg),
      isHeadshot,
      sourceX: attacker.x,
      sourceZ: attacker.z,
    });

    if (victim.hp <= 0) {
      victim.alive = false;
      victim.deaths += 1;
      const isBotVictim = victim.id.startsWith('bot-');
      victim.respawnAt =
        room.mode === 'coop_defense' && isBotVictim && victim.team === 'bravo'
          ? null
          : now + RESPAWN_DELAY_MS;
      attacker.kills += 1;
      attacker.score += isHeadshot ? 125 : 100;

      if (room.mode === 'tdm') {
        room.teamScores[attacker.team] += 1;
      } else if (room.mode === 'domination') {
        room.teamScores[attacker.team] += 5;
      } else if (isCoop && victim.team === 'bravo') {
        room.teamScores.alpha += 15;
      }

      this.broadcastToRoom(room, {
        type: 'player_killed',
        victimId: victim.id,
        victimCallsign: victim.callsign,
        victimTeam: victim.team,
        attackerId: attacker.id,
        attackerCallsign: attacker.callsign,
        attackerTeam: attacker.team,
        weaponId,
        isHeadshot,
        respawnDelaySec: RESPAWN_DELAY_MS / 1000,
      });

      this.checkWinConditions(room);
      if (now - room.lastScoreSyncAt > 800) {
        room.lastScoreSyncAt = now;
        this.broadcastRoomUpdate(room);
      }
    }
  }

  private handleDoorToggle(player: ServerPlayer, doorIdRaw: string): void {
    if (!player.roomId || !player.alive) return;
    const room = this.rooms.get(player.roomId);
    if (!room || room.status !== 'in_game') return;
    const doorId = sanitizeText(doorIdRaw, 64);
    if (!doorId) return;

    const nextOpen = !Boolean(room.doors[doorId]);
    room.doors[doorId] = nextOpen;
    this.broadcastToRoom(room, {
      type: 'door_updated',
      doorId,
      isOpen: nextOpen,
      byCallsign: player.callsign,
    });
  }

  private handlePickupCollect(player: ServerPlayer, pickupIdRaw: string): void {
    if (!player.roomId || !player.alive) return;
    const room = this.rooms.get(player.roomId);
    if (!room || room.status !== 'in_game') return;
    const pickupId = sanitizeText(pickupIdRaw, 64);
    if (!pickupId || room.collectedPickups.has(pickupId)) return;

    room.collectedPickups.set(pickupId, Date.now() + PICKUP_RESPAWN_MS);
    if (pickupId.includes('med')) {
      player.hp = Math.min(player.maxHp, player.hp + 45);
      player.armor = Math.min(player.maxArmor, player.armor + 25);
    }

    this.broadcastToRoom(room, {
      type: 'pickup_updated',
      pickupId,
      collected: true,
      byCallsign: player.callsign,
    });
  }

  private handleEnvPlaceObject(player: ServerPlayer, raw: PlacedWorldObject): void {
    if (!player.roomId || !player.alive || !raw || typeof raw !== 'object') return;
    const room = this.rooms.get(player.roomId);
    if (!room || room.status !== 'in_game') return;
    if (!VALID_PLACEABLE_TYPES.has(raw.type)) return;
    const id = sanitizeText(raw.id, 48);
    if (!id) return;
    const obj: PlacedWorldObject = {
      id,
      type: raw.type,
      x: Number(clamp(Number(raw.x) || 0, -162, 162).toFixed(2)),
      y: Number(clamp(Number(raw.y) || 0, -12, 48).toFixed(2)),
      z: Number(clamp(Number(raw.z) || 0, -162, 162).toFixed(2)),
      yaw: Number((Number(raw.yaw) || 0).toFixed(3)),
      poweredOn: Boolean(raw.poweredOn),
      ownerId: player.id,
      ownerCallsign: player.callsign,
    };
    const idx = room.placedObjects.findIndex((o) => o.id === obj.id);
    if (idx >= 0) {
      room.placedObjects[idx] = obj;
    } else {
      if (room.placedObjects.length >= 60) room.placedObjects.shift();
      room.placedObjects.push(obj);
    }
    this.broadcastToRoom(room, {
      type: 'env_object_placed',
      obj,
      byCallsign: player.callsign,
    });
  }

  private handleEnvMoveObject(
    player: ServerPlayer,
    msg: Extract<ClientWsMessage, { type: 'env_move_object' }>
  ): void {
    if (!player.roomId || !player.alive) return;
    const room = this.rooms.get(player.roomId);
    if (!room || room.status !== 'in_game') return;
    const id = sanitizeText(msg.id, 48);
    const target = room.placedObjects.find((o) => o.id === id);
    if (!target) return;
    target.x = Number(clamp(Number(msg.x) || 0, -162, 162).toFixed(2));
    target.y = Number(clamp(Number(msg.y) || 0, -12, 48).toFixed(2));
    target.z = Number(clamp(Number(msg.z) || 0, -162, 162).toFixed(2));
    target.yaw = Number((Number(msg.yaw) || 0).toFixed(3));
    this.broadcastToRoom(room, {
      type: 'env_object_moved',
      id,
      x: target.x,
      y: target.y,
      z: target.z,
      yaw: target.yaw,
      byCallsign: player.callsign,
    });
  }

  private handleEnvRemoveObject(player: ServerPlayer, rawId: string): void {
    if (!player.roomId || !player.alive) return;
    const room = this.rooms.get(player.roomId);
    if (!room || room.status !== 'in_game') return;
    const id = sanitizeText(rawId, 48);
    const idx = room.placedObjects.findIndex((o) => o.id === id);
    if (idx < 0) return;
    room.placedObjects.splice(idx, 1);
    this.broadcastToRoom(room, {
      type: 'env_object_removed',
      id,
      byCallsign: player.callsign,
    });
  }

  private handleEnvTogglePower(player: ServerPlayer, rawId: string, poweredOn: boolean): void {
    if (!player.roomId || !player.alive) return;
    const room = this.rooms.get(player.roomId);
    if (!room || room.status !== 'in_game') return;
    const id = sanitizeText(rawId, 48);
    const target = room.placedObjects.find((o) => o.id === id);
    if (!target) return;
    target.poweredOn = poweredOn;
    this.broadcastToRoom(room, {
      type: 'env_power_toggled',
      id,
      poweredOn,
      byCallsign: player.callsign,
    });
  }

  private handleEnvTerrainMod(player: ServerPlayer, raw: TerrainModification): void {
    if (!player.roomId || !player.alive || !raw || typeof raw !== 'object') return;
    const room = this.rooms.get(player.roomId);
    if (!room || room.status !== 'in_game') return;
    const id = sanitizeText(raw.id, 48);
    if (!id) return;
    const op =
      raw.op === 'dig' || raw.op === 'fill' || raw.op === 'crater' || raw.op === 'paint'
        ? raw.op
        : 'dig';
    const soil: SoilType = VALID_SOILS.has(raw.soil) ? raw.soil : 'dirt';
    const mod: TerrainModification = {
      id,
      op,
      x: Number(clamp(Number(raw.x) || 0, -162, 162).toFixed(2)),
      z: Number(clamp(Number(raw.z) || 0, -162, 162).toFixed(2)),
      radius: Number(clamp(Number(raw.radius) || 1.5, 0.7, 5.5).toFixed(2)),
      depth: Number(clamp(Number(raw.depth) || 0.4, 0, 1.8).toFixed(2)),
      soil,
      scorch: typeof raw.scorch === 'number' ? Number(clamp(raw.scorch, 0, 1).toFixed(2)) : undefined,
    };
    if (room.terrainMods.some((existing) => existing.id === id)) return;
    if (room.terrainMods.length >= 100) room.terrainMods.shift();
    room.terrainMods.push(mod);
    this.broadcastToRoomExcept(room, player.id, {
      type: 'env_terrain_modded',
      mod,
      byCallsign: player.callsign,
    });
  }

  private handleEnvBuildingDamage(player: ServerPlayer, raw: BuildingDamageMark): void {
    if (!player.roomId || !raw || typeof raw !== 'object') return;
    const room = this.rooms.get(player.roomId);
    if (!room || room.status !== 'in_game') return;
    const id = sanitizeText(raw.id, 48);
    if (!id) return;
    const mark: BuildingDamageMark = {
      id,
      x: Number(clamp(Number(raw.x) || 0, -162, 162).toFixed(2)),
      y: Number(clamp(Number(raw.y) || 0, -8, 42).toFixed(2)),
      z: Number(clamp(Number(raw.z) || 0, -162, 162).toFixed(2)),
      nx: Number(clamp(Number(raw.nx) || 0, -1, 1).toFixed(2)),
      ny: Number(clamp(Number(raw.ny) || 0, -1, 1).toFixed(2)),
      nz: Number(clamp(Number(raw.nz) || 1, -1, 1).toFixed(2)),
      radius: Number(clamp(Number(raw.radius) || 1.4, 0.5, 3.8).toFixed(2)),
      intensity: Number(clamp(Number(raw.intensity) || 0.85, 0.2, 1).toFixed(2)),
    };
    if (room.buildingDamages.some((existing) => existing.id === id)) return;
    if (room.buildingDamages.length >= 60) room.buildingDamages.shift();
    room.buildingDamages.push(mark);
    this.broadcastToRoomExcept(room, player.id, {
      type: 'env_building_damaged',
      mark,
    });
  }

  private handleEnvPropDamaged(player: ServerPlayer, rawPropId: string, rawRatio: number): void {
    if (!player.roomId) return;
    const room = this.rooms.get(player.roomId);
    if (!room || room.status !== 'in_game') return;
    const propId = sanitizeText(rawPropId, 64);
    if (!propId || room.destroyedProps.has(propId)) return;
    const hpRatio = Number(clamp(Number(rawRatio) || 0.5, 0.05, 0.99).toFixed(2));
    if (room.damagedProps.size < 160) room.damagedProps.set(propId, hpRatio);
    this.broadcastToRoomExcept(room, player.id, {
      type: 'env_prop_damaged_sync',
      propId,
      hpRatio,
    });
  }

  private handleEnvPropDestroyed(player: ServerPlayer, rawPropId: string): void {
    if (!player.roomId) return;
    const room = this.rooms.get(player.roomId);
    if (!room || room.status !== 'in_game') return;
    const propId = sanitizeText(rawPropId, 64);
    if (!propId || room.destroyedProps.has(propId)) return;
    room.damagedProps.delete(propId);
    if (room.destroyedProps.size < 120) room.destroyedProps.add(propId);
    this.broadcastToRoomExcept(room, player.id, {
      type: 'env_prop_destroyed_sync',
      propId,
    });
  }

  private handleWorldInteractToggle(
    player: ServerPlayer,
    rawInteractId: string,
    state: boolean
  ): void {
    if (!player.roomId || !player.alive) return;
    const room = this.rooms.get(player.roomId);
    if (!room || room.status !== 'in_game') return;
    const interactId = sanitizeText(rawInteractId, 64);
    if (!interactId) return;
    room.worldToggles[interactId] = state;
    this.broadcastToRoom(room, {
      type: 'world_interact_updated',
      interactId,
      state,
      byCallsign: player.callsign,
    });
  }

  private handleClassAbilityUsed(
    player: ServerPlayer,
    msg: Extract<ClientWsMessage, { type: 'class_ability_used' }>
  ): void {
    if (!player.roomId || !player.alive) return;
    const room = this.rooms.get(player.roomId);
    if (!room || room.status !== 'in_game') return;
    const classId = sanitizeText(msg.classId, 24, 'assault');
    const ax = Number(clamp(Number(msg.x) || player.x, -165, 165).toFixed(2));
    const ay = Number(clamp(Number(msg.y) || player.y, -10, 80).toFixed(2));
    const az = Number(clamp(Number(msg.z) || player.z, -165, 165).toFixed(2));

    // Apply authoritative team heal / armor aura in team & coop modes
    if (room.mode !== 'ffa' && (classId === 'medic' || classId === 'support' || classId === 'commander')) {
      for (const pid of room.playerIds) {
        const ally = this.players.get(pid);
        if (!ally || !ally.alive || ally.team !== player.team) continue;
        if (Math.hypot(ally.x - ax, ally.z - az) <= 18) {
          if (classId === 'medic') {
            ally.hp = Math.min(ally.maxHp, ally.hp + 38);
          } else if (classId === 'support') {
            ally.armor = Math.min(ally.maxArmor + 20, ally.armor + 22);
          } else {
            ally.hp = Math.min(ally.maxHp, ally.hp + 15);
          }
        }
      }
    }

    this.broadcastToRoom(room, {
      type: 'class_ability_synced',
      playerId: player.id,
      callsign: player.callsign,
      team: player.team,
      classId,
      x: ax,
      y: ay,
      z: az,
    });
  }

  private handleEnvPhysicsProp(player: ServerPlayer, raw: PhysicsPropState): void {
    if (!player.roomId || !raw || typeof raw !== 'object') return;
    const room = this.rooms.get(player.roomId);
    if (!room || room.status !== 'in_game') return;
    const id = sanitizeText(raw.id, 48);
    if (!id || !VALID_PROP_KINDS.has(raw.kind)) return;
    const prop: PhysicsPropState = {
      id,
      kind: raw.kind,
      x: Number(clamp(Number(raw.x) || 0, -162, 162).toFixed(2)),
      y: Number(clamp(Number(raw.y) || 0, -12, 48).toFixed(2)),
      z: Number(clamp(Number(raw.z) || 0, -162, 162).toFixed(2)),
      vx: Number(clamp(Number(raw.vx) || 0, -35, 35).toFixed(2)),
      vy: Number(clamp(Number(raw.vy) || 0, -35, 35).toFixed(2)),
      vz: Number(clamp(Number(raw.vz) || 0, -35, 35).toFixed(2)),
      yaw: Number((Number(raw.yaw) || 0).toFixed(2)),
      lit: typeof raw.lit === 'boolean' ? raw.lit : undefined,
    };
    room.physicsProps.set(id, prop);
    this.broadcastToRoomExcept(room, player.id, {
      type: 'env_physics_prop_synced',
      prop,
    });
  }

  private handleEnvFlyingHit(
    player: ServerPlayer,
    msg: Extract<ClientWsMessage, { type: 'env_flying_hit' }>
  ): void {
    if (!player.roomId) return;
    const room = this.rooms.get(player.roomId);
    if (!room || room.status !== 'in_game') return;
    const flyingId = sanitizeText(msg.flyingId, 48);
    if (!flyingId) return;
    const dmg = clamp(Number(msg.damage) || 25, 1, 200);
    const maxHp = DEFAULT_FLYING_INITIAL_HP[flyingId] ?? 100;
    const prev = room.flyingStates.get(flyingId) ?? {
      id: flyingId,
      state: 'patrol' as const,
      hp: maxHp,
      x: 0,
      y: 24,
      z: 0,
    };
    if (prev.state === 'collected' || prev.state === 'crashed') return;

    const nextHp = Math.max(0, prev.hp - dmg);
    const nextState: RoomFlyingObjectState['state'] =
      nextHp <= 0
        ? 'falling'
        : nextHp < maxHp * 0.72 || prev.state === 'damaged'
        ? 'damaged'
        : 'patrol';
    const nx = Number(clamp(Number(msg.impactX) || 0, -165, 165).toFixed(2));
    const ny = Number(clamp(Number(msg.impactY) || 0, -10, 90).toFixed(2));
    const nz = Number(clamp(Number(msg.impactZ) || 0, -165, 165).toFixed(2));

    room.flyingStates.set(flyingId, {
      id: flyingId,
      state: nextState,
      hp: nextHp,
      x: nx,
      y: ny,
      z: nz,
    });

    this.broadcastToRoom(room, {
      type: 'env_flying_synced',
      flyingId,
      state: nextState,
      hp: nextHp,
      x: nx,
      y: ny,
      z: nz,
      byCallsign: player.callsign,
    });
  }

  private handleEnvFlyingCollect(player: ServerPlayer, rawWreckId: string): void {
    if (!player.roomId) return;
    const room = this.rooms.get(player.roomId);
    if (!room || room.status !== 'in_game') return;
    const wreckId = sanitizeText(rawWreckId, 64);
    if (!wreckId || room.collectedWrecks.has(wreckId)) return;
    if (room.collectedWrecks.size < 60) room.collectedWrecks.add(wreckId);
    const existing = room.flyingStates.get(wreckId);
    if (existing) {
      existing.state = 'collected';
      existing.hp = 0;
    }
    player.score += 40;
    this.broadcastToRoom(room, {
      type: 'env_flying_collected',
      wreckId,
      byCallsign: player.callsign,
    });
  }

  private handleEnvResetWorld(player: ServerPlayer): void {
    if (!player.roomId) return;
    const room = this.rooms.get(player.roomId);
    if (!room) return;
    if (room.hostId !== player.id) return;
    room.placedObjects = [];
    room.terrainMods = [];
    room.buildingDamages = [];
    room.damagedProps.clear();
    room.destroyedProps.clear();
    room.worldToggles = {};
    room.collectedWrecks.clear();
    room.physicsProps.clear();
    room.flyingStates = createDefaultFlyingStatesMap();
    this.broadcastToRoom(room, {
      type: 'env_world_reset',
      byCallsign: player.callsign,
    });
  }

  private handleChatSend(
    player: ServerPlayer,
    textRaw: string,
    channel: 'all' | 'team'
  ): void {
    if (!player.roomId) return;
    const room = this.rooms.get(player.roomId);
    if (!room) return;
    const text = sanitizeText(textRaw, 220);
    if (!text) return;

    const safeChannel = channel === 'team' ? 'team' : 'all';
    const message: ChatMessagePayload = {
      id: `chat-${crypto.randomBytes(4).toString('hex')}`,
      senderId: player.id,
      senderCallsign: player.callsign,
      team: player.team,
      channel: safeChannel,
      text,
      timestamp: Date.now(),
    };

    for (const pid of room.playerIds) {
      const target = this.players.get(pid);
      if (!target) continue;
      if (safeChannel === 'team' && target.team !== player.team) continue;
      this.sendToPlayer(target, { type: 'chat_message', message });
    }
  }

  private handleFriendInvite(player: ServerPlayer, targetPlayerId: string): void {
    if (!player.roomId) return;
    const room = this.rooms.get(player.roomId);
    if (!room) return;
    const target = this.players.get(targetPlayerId);
    if (!target || !target.connected || target.id === player.id) {
      this.sendToPlayer(player, {
        type: 'error',
        code: 'INVITE_UNAVAILABLE',
        message: 'Игрок сейчас не в сети.',
      });
      return;
    }

    this.sendToPlayer(target, {
      type: 'friend_invite_received',
      invite: {
        id: `inv-${crypto.randomBytes(4).toString('hex')}`,
        fromCallsign: player.callsign,
        roomId: room.id,
        roomName: room.name,
        mapId: room.mapId,
        mode: room.mode,
        inviteCode: room.inviteCode,
        timestamp: Date.now(),
      },
    });
  }

  private handleVoiceState(player: ServerPlayer, muted: boolean, speaking: boolean): void {
    player.voiceMuted = muted;
    player.voiceSpeaking = !muted && speaking;
    if (player.roomId) {
      const room = this.rooms.get(player.roomId);
      if (room) this.broadcastRoomUpdate(room);
    }
  }

  private handleWebRtcSignal(
    sender: ServerPlayer,
    msg: Extract<ClientWsMessage, { type: 'webrtc_signal' }>
  ): void {
    if (!sender.roomId) return;
    const room = this.rooms.get(sender.roomId);
    if (!room || !room.playerIds.includes(msg.toPlayerId)) return;
    const target = this.players.get(msg.toPlayerId);
    if (!target || !target.connected) return;

    this.sendToPlayer(target, {
      type: 'webrtc_signal',
      fromPlayerId: sender.id,
      signalType: msg.signalType,
      payload: msg.payload,
    });
  }

  private populateRoomBots(room: ServerRoom): void {
    room.bots = [];
    const footprints = MAP_BUILDING_FOOTPRINTS[room.mapId] ?? [];
    const spawnBot = (
      idx: number,
      team: TeamId,
      callsign: string,
      x: number,
      z: number,
      yaw: number,
      patrolX = x,
      patrolZ = z
    ): ServerBot => {
      const seed = (idx * 7919 + Math.floor(Math.random() * 500)) & 0xffff;
      const safe = pushOutFromFootprints(x, z, 0.7, footprints);
      const y = groundHeightAt(safe.x, safe.z, room.mapId);
      const loadout = buildBotLoadout(seed, team, room.mode);
      const maxArmor = getArmorForLoadout(loadout);
      const isHeavyCoop = room.mode === 'coop_defense' && team === 'bravo';
      return {
        id: `bot-${room.mode}-${idx}-${crypto.randomBytes(2).toString('hex')}`,
        callsign,
        team,
        loadout,
        variantSeed: seed,
        kills: 0,
        deaths: 0,
        score: 0,
        hp: isHeavyCoop ? 95 + Math.min(40, room.coopWave * 8) : 100,
        maxHp: isHeavyCoop ? 95 + Math.min(40, room.coopWave * 8) : 100,
        armor: maxArmor,
        maxArmor,
        alive: true,
        respawnAt: null,
        spawnProtectedUntil: Date.now() + 1200,
        x: safe.x,
        y,
        z: safe.z,
        yaw,
        pitch: 0,
        stance: 'stand',
        animMode: 'idle',
        weaponSlot: 'rifle',
        flashlightOn: false,
        patrolAnchorX: patrolX,
        patrolAnchorZ: patrolZ,
        goalX: patrolX,
        goalZ: patrolZ,
        strafeSign: idx % 2 === 0 ? 1 : -1,
        strafeSwitchAt: Date.now() + 1800 + (idx % 4) * 500,
        nextFireAt: Date.now() + 1400 + idx * 180,
        targetId: null,
      };
    };

    if (room.mode === 'coop_defense') {
      const waveCount = Math.min(10, 5 + room.coopWave);
      for (let i = 0; i < waveCount; i++) {
        const angle = ((i / Math.max(1, waveCount - 1)) - 0.5) * 1.9;
        const bx = Math.sin(angle) * 44;
        const bz = 54 + Math.cos(angle) * 28;
        room.bots.push(
          spawnBot(
            i,
            'bravo',
            `${BOT_CALLSIGNS_BRAVO[i % BOT_CALLSIGNS_BRAVO.length]}-${room.coopWave}.${i + 1}`,
            bx,
            bz,
            Math.PI,
            0,
            -38
          )
        );
      }
      if (room.playerIds.length <= 1) {
        room.bots.push(spawnBot(90, 'alpha', 'Грач (Прикрытие)', -9, -68, 0, -9, -56));
      }
    } else if (room.mode === 'coop_patrol') {
      const patrolAnchors = [
        { x: -24, z: -12 },
        { x: 24, z: 18 },
        { x: -12, z: 54 },
        { x: 22, z: 62 },
        { x: -34, z: 32 },
        { x: 8, z: -24 },
        { x: 0, z: 76 },
      ];
      patrolAnchors.forEach((anc, i) => {
        room.bots.push(
          spawnBot(
            i,
            'bravo',
            `${BOT_CALLSIGNS_BRAVO[i % BOT_CALLSIGNS_BRAVO.length]}-${i + 1}`,
            anc.x + ((i % 2) * 8 - 4),
            anc.z + (((i + 1) % 2) * 8 - 4),
            i * 0.9,
            anc.x,
            anc.z
          )
        );
      });
      if (room.playerIds.length <= 1) {
        room.bots.push(spawnBot(91, 'alpha', 'Кедр (Ведомый)', -8, -70, 0, -6, -48));
      }
    } else if (room.mode === 'tdm' || room.mode === 'domination') {
      const alphaHumans = room.playerIds.filter((pid) => this.players.get(pid)?.team === 'alpha').length;
      const bravoHumans = room.playerIds.filter((pid) => this.players.get(pid)?.team === 'bravo').length;
      const alphaBots = Math.max(0, 4 - alphaHumans);
      const bravoBots = Math.max(0, 4 - bravoHumans);
      for (let i = 0; i < alphaBots; i++) {
        const sp = getSpawnPoint(room.mode, 'alpha', alphaHumans + i);
        room.bots.push(
          spawnBot(i, 'alpha', BOT_CALLSIGNS_ALPHA[i % BOT_CALLSIGNS_ALPHA.length], sp.x, sp.z, sp.yaw, 0, 0)
        );
      }
      for (let i = 0; i < bravoBots; i++) {
        const sp = getSpawnPoint(room.mode, 'bravo', bravoHumans + i);
        room.bots.push(
          spawnBot(20 + i, 'bravo', BOT_CALLSIGNS_BRAVO[i % BOT_CALLSIGNS_BRAVO.length], sp.x, sp.z, sp.yaw, 0, 0)
        );
      }
    } else if (room.mode === 'ffa') {
      const botCount = Math.max(0, 6 - room.playerIds.length);
      for (let i = 0; i < botCount; i++) {
        const sp = getSpawnPoint('ffa', 'alpha', room.playerIds.length + i);
        room.bots.push(
          spawnBot(i, 'bravo', BOT_CALLSIGNS_BRAVO[i % BOT_CALLSIGNS_BRAVO.length], sp.x, sp.z, sp.yaw, sp.x * 0.4, sp.z * 0.4)
        );
      }
    }
  }

  private spawnCoopDefenseNextWave(room: ServerRoom): void {
    room.coopWave += 1;
    room.teamScores.alpha += 25;
    const wave = room.coopWave;
    const waveCount = Math.min(11, 5 + wave);
    const footprints = MAP_BUILDING_FOOTPRINTS[room.mapId] ?? [];
    const bravoBots: ServerBot[] = [];
    for (let i = 0; i < waveCount; i++) {
      const angle = ((i / Math.max(1, waveCount - 1)) - 0.5) * 2.1;
      const rawX = Math.sin(angle) * 48;
      const rawZ = 56 + Math.cos(angle) * 32;
      const safe = pushOutFromFootprints(rawX, rawZ, 0.7, footprints);
      const seed = (wave * 3571 + i * 7919) & 0xffff;
      const loadout = buildBotLoadout(seed, 'bravo', room.mode);
      const maxArmor = getArmorForLoadout(loadout);
      const maxHp = 95 + Math.min(45, wave * 8);
      bravoBots.push({
        id: `bot-coop_defense-w${wave}-${i}-${crypto.randomBytes(2).toString('hex')}`,
        callsign: `${BOT_CALLSIGNS_BRAVO[(i + wave) % BOT_CALLSIGNS_BRAVO.length]}-${wave}.${i + 1}`,
        team: 'bravo',
        loadout,
        variantSeed: seed,
        kills: 0,
        deaths: 0,
        score: 0,
        hp: maxHp,
        maxHp,
        armor: maxArmor,
        maxArmor,
        alive: true,
        respawnAt: null,
        spawnProtectedUntil: Date.now() + 1200,
        x: safe.x,
        y: groundHeightAt(safe.x, safe.z, room.mapId),
        z: safe.z,
        yaw: Math.PI,
        pitch: 0,
        stance: 'stand',
        animMode: 'run',
        weaponSlot: 'rifle',
        flashlightOn: false,
        patrolAnchorX: 0,
        patrolAnchorZ: -38,
        goalX: 0,
        goalZ: -38,
        strafeSign: i % 2 === 0 ? 1 : -1,
        strafeSwitchAt: Date.now() + 2000,
        nextFireAt: Date.now() + 1800 + i * 160,
        targetId: null,
      });
    }
    // Keep any existing alpha wingman bots, replace bravo wave bots
    room.bots = [...room.bots.filter((b) => b.team === 'alpha'), ...bravoBots];
    this.broadcastSystemChat(
      room,
      `Волна ${wave}: противник выдвигается с северного сектора (+25 очков команде).`
    );
    this.broadcastRoomUpdate(room);
    this.checkWinConditions(room);
  }

  private stepRoomBots(room: ServerRoom, dt: number, now: number): void {
    if (room.bots.length === 0) return;
    const footprints = MAP_BUILDING_FOOTPRINTS[room.mapId] ?? [];
    const modeMeta = MULTIPLAYER_MODES.find((m) => m.id === room.mode);
    const isCoop = Boolean(modeMeta?.isCoop);

    // Check Co-op Defense wave clear
    if (room.mode === 'coop_defense') {
      const aliveHostiles = room.bots.some((b) => b.team === 'bravo' && b.alive);
      if (!aliveHostiles) {
        this.spawnCoopDefenseNextWave(room);
      }
    }

    // Build flat combatant list for target acquisition
    const combatants: Array<ServerPlayer | ServerBot> = [];
    for (const pid of room.playerIds) {
      const p = this.players.get(pid);
      if (p && p.alive) combatants.push(p);
    }
    for (const b of room.bots) {
      if (b.alive) combatants.push(b);
    }

    for (let i = 0; i < room.bots.length; i++) {
      const bot = room.bots[i];
      if (!bot.alive) {
        if (bot.respawnAt !== null && now >= bot.respawnAt) {
          const sp =
            room.mode === 'coop_patrol'
              ? {
                  x: bot.patrolAnchorX + (Math.random() - 0.5) * 14,
                  y: 1.5,
                  z: bot.patrolAnchorZ + (Math.random() - 0.5) * 14,
                  yaw: Math.random() * Math.PI * 2,
                }
              : getSpawnPoint(room.mode, bot.team, i + Math.floor(Math.random() * 5));
          const safe = pushOutFromFootprints(sp.x, sp.z, 0.7, footprints);
          bot.x = safe.x;
          bot.z = safe.z;
          bot.y = groundHeightAt(safe.x, safe.z, room.mapId);
          bot.yaw = sp.yaw;
          bot.hp = bot.maxHp;
          bot.armor = bot.maxArmor;
          bot.alive = true;
          bot.respawnAt = null;
          bot.spawnProtectedUntil = now + 1500;
          bot.animMode = 'idle';
          this.broadcastToRoom(room, {
            type: 'player_respawned',
            playerId: bot.id,
            x: bot.x,
            y: bot.y,
            z: bot.z,
            yaw: bot.yaw,
            hp: bot.hp,
            armor: bot.armor,
          });
        }
        continue;
      }

      // Find nearest hostile combatant
      let nearestTarget: (ServerPlayer | ServerBot) | null = null;
      let nearestDist = Infinity;
      let nearestClear = false;
      for (let c = 0; c < combatants.length; c++) {
        const cand = combatants[c];
        if (cand.id === bot.id) continue;
        if (room.mode !== 'ffa' && cand.team === bot.team) continue;
        const d = Math.hypot(cand.x - bot.x, cand.z - bot.z);
        if (d < nearestDist) {
          const blocked = d > 6 && segmentBlockedByBuildings(bot.x, bot.z, cand.x, cand.z, footprints);
          if (!blocked || !nearestTarget) {
            nearestDist = d;
            nearestTarget = cand;
            nearestClear = !blocked;
          }
        }
      }

      // If current nearest is blocked, scan once for a clear visible target within 65m
      if (nearestTarget && !nearestClear) {
        let bestVisDist = Infinity;
        for (let c = 0; c < combatants.length; c++) {
          const cand = combatants[c];
          if (cand.id === bot.id) continue;
          if (room.mode !== 'ffa' && cand.team === bot.team) continue;
          const d = Math.hypot(cand.x - bot.x, cand.z - bot.z);
          if (d < 68 && d < bestVisDist && !segmentBlockedByBuildings(bot.x, bot.z, cand.x, cand.z, footprints)) {
            bestVisDist = d;
            nearestTarget = cand;
            nearestDist = d;
            nearestClear = true;
          }
        }
      }

      if (now >= bot.strafeSwitchAt) {
        bot.strafeSign *= -1;
        bot.strafeSwitchAt = now + 1400 + Math.random() * 1900;
      }

      let desiredMoveX = 0;
      let desiredMoveZ = 0;
      let targetYaw = bot.yaw;
      let targetPitch = 0;
      let moveSpeed = 3.2;

      const engaged =
        nearestTarget !== null &&
        (nearestDist < (room.mode === 'coop_patrol' ? 54 : 82) || nearestClear);

      if (engaged && nearestTarget) {
        const dx = nearestTarget.x - bot.x;
        const dz = nearestTarget.z - bot.z;
        const len = Math.hypot(dx, dz) || 1;
        targetYaw = Math.atan2(-dx, -dz);
        targetPitch = clamp(Math.atan2((nearestTarget.y + 1.35) - (bot.y + 1.45), len), -0.65, 0.65);

        const idealDist = bot.loadout.primary === 'svd' ? 34 : 21;
        if (!nearestClear || len > idealDist + 8) {
          desiredMoveX = dx / len;
          desiredMoveZ = dz / len;
          moveSpeed = len > 36 ? 4.9 : 3.5;
          // Add slight lateral weave while advancing
          desiredMoveX += (-dz / len) * 0.25 * bot.strafeSign;
          desiredMoveZ += (dx / len) * 0.25 * bot.strafeSign;
        } else if (len < 10) {
          desiredMoveX = -dx / len + (-dz / len) * 0.55 * bot.strafeSign;
          desiredMoveZ = -dz / len + (dx / len) * 0.55 * bot.strafeSign;
          moveSpeed = 3.1;
        } else {
          // Strafe at engagement range
          desiredMoveX = (-dz / len) * bot.strafeSign;
          desiredMoveZ = (dx / len) * bot.strafeSign;
          moveSpeed = 2.6;
        }

        // Fire burst at target if line of fire is clear & within weapon envelope
        const spec = SERVER_WEAPON_SPECS[bot.loadout.primary];
        if (
          nearestClear &&
          len <= Math.min(76, spec.range * 0.38) &&
          now >= bot.nextFireAt &&
          now >= nearestTarget.spawnProtectedUntil
        ) {
          const shotInterval =
            bot.loadout.primary === 'svd'
              ? 1350 + Math.random() * 650
              : 420 + Math.random() * 520;
          bot.nextFireAt = now + shotInterval;

          const ox = bot.x + Math.sin(targetYaw) * -0.45;
          const oy = bot.y + 1.42;
          const oz = bot.z + Math.cos(targetYaw) * -0.45;

          const hitProb = clamp(0.42 - (len / 90) * 0.24, 0.12, 0.44);
          const didHit = Math.random() < hitProb;
          const scatter = didHit ? 0.022 : 0.085;
          const aimX = nearestTarget.x - ox + (Math.random() - 0.5) * len * scatter;
          const aimY = (nearestTarget.y + (didHit ? 1.28 : 1.55)) - oy + (Math.random() - 0.5) * len * scatter * 0.6;
          const aimZ = nearestTarget.z - oz + (Math.random() - 0.5) * len * scatter;
          const aimLen = Math.hypot(aimX, aimY, aimZ) || 1;

          this.broadcastToRoom(room, {
            type: 'player_fired',
            playerId: bot.id,
            ox,
            oy,
            oz,
            dx: aimX / aimLen,
            dy: aimY / aimLen,
            dz: aimZ / aimLen,
            weaponId: bot.loadout.primary,
          });

          if (didHit) {
            const isHs = Math.random() < 0.14;
            const rawDamage = spec.damage * 0.52 * (isHs ? 1.45 : 1.0);
            this.applyDamageToCombatant(
              room,
              bot,
              nearestTarget,
              rawDamage,
              isHs,
              bot.loadout.primary,
              isCoop
            );
          }
        }
      } else {
        // Patrol or play objective
        if (room.mode === 'domination' && room.capturePoints.length > 0) {
          let bestCp = room.capturePoints[0];
          let bestScore = Infinity;
          for (const cp of room.capturePoints) {
            if (cp.owner === bot.team) continue;
            const d = Math.hypot(cp.x - bot.x, cp.z - bot.z);
            if (d < bestScore) {
              bestScore = d;
              bestCp = cp;
            }
          }
          bot.goalX = bestCp.x + Math.sin(i * 1.7) * 5;
          bot.goalZ = bestCp.z + Math.cos(i * 1.7) * 5;
        } else if (room.mode === 'coop_defense' && bot.team === 'bravo') {
          // Advance toward center / nearest alpha player
          const alphaHuman = combatants.find((c) => c.team === 'alpha');
          bot.goalX = alphaHuman ? alphaHuman.x : 0;
          bot.goalZ = alphaHuman ? alphaHuman.z : -45;
        } else if (Math.hypot(bot.goalX - bot.x, bot.goalZ - bot.z) < 4) {
          bot.goalX = bot.patrolAnchorX + (Math.random() - 0.5) * 28;
          bot.goalZ = bot.patrolAnchorZ + (Math.random() - 0.5) * 28;
        }

        const gx = bot.goalX - bot.x;
        const gz = bot.goalZ - bot.z;
        const gLen = Math.hypot(gx, gz);
        if (gLen > 1.8) {
          desiredMoveX = gx / gLen;
          desiredMoveZ = gz / gLen;
          targetYaw = Math.atan2(-desiredMoveX, -desiredMoveZ);
          moveSpeed = room.mode === 'coop_defense' ? 4.3 : 3.4;
        }
      }

      const moveMag = Math.hypot(desiredMoveX, desiredMoveZ);
      if (moveMag > 0.05) {
        const nx = bot.x + (desiredMoveX / moveMag) * moveSpeed * dt;
        const nz = bot.z + (desiredMoveZ / moveMag) * moveSpeed * dt;
        const resolved = pushOutFromFootprints(nx, nz, 0.55, footprints);
        const movedStep = Math.hypot(resolved.x - bot.x, resolved.z - bot.z);
        if (movedStep < moveSpeed * dt * 0.25) {
          bot.stuckTimer = (bot.stuckTimer ?? 0) + dt;
          if (bot.stuckTimer > 0.75) {
            bot.strafeSign *= -1;
            const perpX = -(desiredMoveZ / moveMag) * bot.strafeSign;
            const perpZ = (desiredMoveX / moveMag) * bot.strafeSign;
            const sidestep = pushOutFromFootprints(
              bot.x + perpX * moveSpeed * dt * 1.4,
              bot.z + perpZ * moveSpeed * dt * 1.4,
              0.55,
              footprints
            );
            bot.x = sidestep.x;
            bot.z = sidestep.z;
            bot.goalX = bot.x + perpX * 14;
            bot.goalZ = bot.z + perpZ * 14;
            bot.stuckTimer = 0;
          }
        } else {
          bot.stuckTimer = 0;
          bot.x = resolved.x;
          bot.z = resolved.z;
        }
        bot.y = groundHeightAt(bot.x, bot.z, room.mapId);
        bot.animMode = moveSpeed >= 4.2 ? 'run' : 'walk';
      } else {
        bot.stuckTimer = 0;
        bot.animMode = 'idle';
      }

      let diffYaw = targetYaw - bot.yaw;
      while (diffYaw > Math.PI) diffYaw -= Math.PI * 2;
      while (diffYaw < -Math.PI) diffYaw += Math.PI * 2;
      bot.yaw += diffYaw * Math.min(1, dt * 8.5);
      bot.pitch = bot.pitch + (targetPitch - bot.pitch) * Math.min(1, dt * 8);
    }
  }

  private checkWinConditions(room: ServerRoom): void {
    if (room.status !== 'in_game') return;
    const modeMeta = MULTIPLAYER_MODES.find((m) => m.id === room.mode);
    if (!modeMeta) return;

    if (room.mode === 'tdm' || room.mode === 'domination') {
      if (room.teamScores.alpha >= modeMeta.scoreLimit) {
        this.finishMatch(room, 'alpha', 'Отряд «Альфа» достиг лимита очков!');
      } else if (room.teamScores.bravo >= modeMeta.scoreLimit) {
        this.finishMatch(room, 'bravo', 'Отряд «Браво» достиг лимита очков!');
      }
    } else if (room.mode === 'coop_defense' || room.mode === 'coop_patrol') {
      if (room.teamScores.alpha >= modeMeta.scoreLimit) {
        this.finishMatch(room, 'alpha', `Совместная задача выполнена (${Math.round(room.teamScores.alpha)} очков)!`);
      }
    } else if (room.mode === 'ffa') {
      for (const pid of room.playerIds) {
        const p = this.players.get(pid);
        if (p && p.kills >= modeMeta.scoreLimit) {
          this.finishMatch(room, p.callsign, `${p.callsign} первым набрал ${p.kills} фрагов!`);
          return;
        }
      }
      for (const b of room.bots) {
        if (b.kills >= modeMeta.scoreLimit) {
          this.finishMatch(room, b.callsign, `${b.callsign} первым набрал ${b.kills} фрагов!`);
          return;
        }
      }
    }
  }

  private finishMatch(room: ServerRoom, winnerTeam: TeamId | 'draw' | string, reason: string): void {
    if (room.status !== 'in_game') return;
    const finalSnapshot = this.serializeRoom(room);
    room.status = 'lobby';
    room.matchStartedAt = null;
    room.bots = [];
    for (const pid of room.playerIds) {
      const p = this.players.get(pid);
      if (p && p.id !== room.hostId) {
        p.ready = false;
      }
    }
    this.broadcastToRoom(room, {
      type: 'match_ended',
      winnerTeam,
      reason,
      room: finalSnapshot,
    });
  }

  private tick(): void {
    const now = Date.now();

    // Expire disconnected players beyond grace window
    for (const player of this.players.values()) {
      if (!player.connected && player.disconnectedAt !== null) {
        if (now - player.disconnectedAt > RECONNECT_GRACE_MS) {
          this.removePlayerFromRoom(player);
          this.tokenToPlayerId.delete(player.reconnectToken);
          this.players.delete(player.id);
        }
      }
    }

    // Step active matches at 20Hz
    for (const room of this.rooms.values()) {
      const dt = Math.min(0.25, Math.max(0.01, (now - room.lastTickAt) / 1000));
      room.lastTickAt = now;

      if (room.status !== 'in_game') continue;

      room.matchTimeRemaining = Math.max(0, room.matchTimeRemaining - dt);

      // Step server-authoritative bots
      this.stepRoomBots(room, dt, now);

      // Respawn players whose timer expired
      room.playerIds.forEach((pid, idx) => {
        const p = this.players.get(pid);
        if (!p) return;
        if (!p.alive && p.respawnAt !== null && now >= p.respawnAt) {
          const spawn = getSpawnPoint(room.mode, p.team, idx + Math.floor(Math.random() * 5));
          this.resetPlayerCombatState(p, spawn);
          this.broadcastToRoom(room, {
            type: 'player_respawned',
            playerId: p.id,
            x: spawn.x,
            y: spawn.y,
            z: spawn.z,
            yaw: spawn.yaw,
            hp: p.hp,
            armor: p.armor,
          });
        }
      });

      // Respawn pickups
      for (const [pickupId, respawnAt] of room.collectedPickups.entries()) {
        if (now >= respawnAt) {
          room.collectedPickups.delete(pickupId);
          this.broadcastToRoom(room, {
            type: 'pickup_updated',
            pickupId,
            collected: false,
          });
        }
      }

      // Authoritative capture points in Domination mode (humans + bots)
      if (room.mode === 'domination') {
        for (const cp of room.capturePoints) {
          let alphaIn = 0;
          let bravoIn = 0;
          for (const pid of room.playerIds) {
            const p = this.players.get(pid);
            if (!p || !p.alive) continue;
            if (Math.hypot(p.x - cp.x, p.z - cp.z) <= cp.radius) {
              if (p.team === 'alpha') alphaIn++;
              else bravoIn++;
            }
          }
          for (const b of room.bots) {
            if (!b.alive) continue;
            if (Math.hypot(b.x - cp.x, b.z - cp.z) <= cp.radius) {
              if (b.team === 'alpha') alphaIn++;
              else bravoIn++;
            }
          }
          if (alphaIn > bravoIn) {
            cp.progress = clamp(cp.progress + (alphaIn - bravoIn) * 24 * dt, -100, 100);
          } else if (bravoIn > alphaIn) {
            cp.progress = clamp(cp.progress - (bravoIn - alphaIn) * 24 * dt, -100, 100);
          }
          if (cp.progress >= 100) cp.owner = 'alpha';
          else if (cp.progress <= -100) cp.owner = 'bravo';
          else if (Math.abs(cp.progress) < 20) cp.owner = 'neutral';

          if (cp.owner === 'alpha') room.teamScores.alpha += 2.2 * dt;
          else if (cp.owner === 'bravo') room.teamScores.bravo += 2.2 * dt;
        }
        this.checkWinConditions(room);
      }

      if (room.matchTimeRemaining <= 0) {
        if (room.mode === 'tdm' || room.mode === 'domination') {
          const a = Math.round(room.teamScores.alpha);
          const b = Math.round(room.teamScores.bravo);
          const winner = a > b ? 'alpha' : b > a ? 'bravo' : 'draw';
          this.finishMatch(
            room,
            winner,
            winner === 'draw'
              ? `Время вышло — ничья (${a}:${b}).`
              : `Время вышло! Победа ${winner === 'alpha' ? '«Альфа»' : '«Браво»'} (${a}:${b}).`
          );
        } else {
          this.finishMatch(
            room,
            room.teamScores.alpha >= 100 ? 'alpha' : 'draw',
            room.mode.startsWith('coop')
              ? `Операция завершена · Счёт отряда: ${Math.round(room.teamScores.alpha)}`
              : 'Время операции истекло.'
          );
        }
        continue;
      }

      // Advance dynamic world time-of-day, weather, and ground wetness on server
      room.worldTimeOfDay = (room.worldTimeOfDay + dt * 0.025) % 24;
      const isRaining = room.worldWeather === 'rain' || room.worldWeather === 'storm';
      room.worldWetness = clamp(
        room.worldWetness + (isRaining ? dt * 0.025 : -dt * 0.008),
        0,
        1
      );
      let weatherChanged = false;
      let thunderPulse = false;
      if (now >= room.nextWeatherSwitchAt) {
        const seq: ServerWeatherKind[] = ['clear', 'mist', 'overcast', 'rain', 'storm', 'overcast', 'clear'];
        const curIdx = seq.indexOf(room.worldWeather);
        const step = Math.random() < 0.72 ? 1 : 2;
        room.worldWeather = seq[(Math.max(0, curIdx) + step) % seq.length];
        room.nextWeatherSwitchAt = now + 50_000 + Math.random() * 45_000;
        weatherChanged = true;
      }
      if (room.worldWeather === 'storm' && Math.random() < dt * 0.06) {
        thunderPulse = true;
      }
      if (weatherChanged || thunderPulse || now >= room.nextEnvSyncAt) {
        room.nextEnvSyncAt = now + 2_500;
        this.broadcastToRoom(room, {
          type: 'world_env_state',
          timeOfDay: Number(room.worldTimeOfDay.toFixed(2)),
          weather: room.worldWeather,
          wetness: Number(room.worldWetness.toFixed(2)),
          thunderPulse: thunderPulse || undefined,
        });
      }

      // Broadcast world snapshot (human players + server bots) with quantized coordinates
      const q2 = (n: number): number => Math.round(n * 100) / 100;
      const humanTransforms: RemotePlayerTransform[] = room.playerIds
        .map((pid) => this.players.get(pid))
        .filter((p): p is ServerPlayer => Boolean(p))
        .map((p) => ({
          id: p.id,
          callsign: p.callsign,
          team: p.team,
          isBot: false,
          x: q2(p.x),
          y: q2(p.y),
          z: q2(p.z),
          yaw: q2(p.yaw),
          pitch: q2(p.pitch),
          stance: p.stance,
          animMode: p.animMode,
          weaponSlot: p.weaponSlot,
          flashlightOn: p.flashlightOn,
          hp: p.hp,
          maxHp: p.maxHp,
          alive: p.alive,
          loadout: p.loadout,
        }));

      const botTransforms: RemotePlayerTransform[] = room.bots.map((b) => ({
        id: b.id,
        callsign: b.callsign,
        team: b.team,
        isBot: true,
        variantSeed: b.variantSeed,
        x: q2(b.x),
        y: q2(b.y),
        z: q2(b.z),
        yaw: q2(b.yaw),
        pitch: q2(b.pitch),
        stance: b.stance,
        animMode: b.animMode,
        weaponSlot: b.weaponSlot,
        flashlightOn: b.flashlightOn,
        hp: b.hp,
        maxHp: b.maxHp,
        alive: b.alive,
        loadout: b.loadout,
      }));

      this.broadcastToRoom(room, {
        type: 'world_snapshot',
        t: now,
        players: [...humanTransforms, ...botTransforms],
        teamScores: {
          alpha: Math.round(room.teamScores.alpha),
          bravo: Math.round(room.teamScores.bravo),
        },
        matchTimeRemaining: Math.ceil(room.matchTimeRemaining),
        capturePoints: room.capturePoints,
      });
    }
  }

  private serializeRoom(room: ServerRoom): RoomSnapshot {
    const host = this.players.get(room.hostId);
    const humanPlayers: LobbyPlayerState[] = room.playerIds
      .map((pid) => this.players.get(pid))
      .filter((p): p is ServerPlayer => Boolean(p))
      .map((p) => ({
        id: p.id,
        callsign: p.callsign,
        team: p.team,
        ready: p.ready,
        isHost: p.id === room.hostId,
        isBot: false,
        connected: p.connected,
        ping: p.ping,
        loadout: p.loadout,
        kills: p.kills,
        deaths: p.deaths,
        score: p.score,
        hp: p.hp,
        maxHp: p.maxHp,
        armor: Math.round(p.armor),
        alive: p.alive,
        voiceMuted: p.voiceMuted,
        voiceSpeaking: p.voiceSpeaking,
      }));

    const botPlayers: LobbyPlayerState[] =
      room.status === 'in_game'
        ? room.bots.map((b) => ({
            id: b.id,
            callsign: b.callsign,
            team: b.team,
            ready: true,
            isHost: false,
            isBot: true,
            connected: true,
            ping: 0,
            loadout: b.loadout,
            kills: b.kills,
            deaths: b.deaths,
            score: b.score,
            hp: b.hp,
            maxHp: b.maxHp,
            armor: Math.round(b.armor),
            alive: b.alive,
            voiceMuted: true,
            voiceSpeaking: false,
          }))
        : [];

    const players = [...humanPlayers, ...botPlayers];

    return {
      id: room.id,
      name: room.name,
      hostId: room.hostId,
      hostName: host?.callsign ?? 'Командир',
      mapId: room.mapId,
      mode: room.mode,
      maxPlayers: room.maxPlayers,
      isPublic: room.isPublic,
      hasPassword: room.passwordHash !== null,
      inviteOnly: room.inviteOnly,
      inviteCode: room.inviteCode,
      status: room.status,
      matchStartedAt: room.matchStartedAt,
      matchTimeRemaining: Math.ceil(room.matchTimeRemaining),
      teamScores: {
        alpha: Math.round(room.teamScores.alpha),
        bravo: Math.round(room.teamScores.bravo),
      },
      capturePoints: room.capturePoints,
      players,
      doors: { ...room.doors },
      collectedPickups: Array.from(room.collectedPickups.keys()),
      placedObjects: room.placedObjects.slice(-40),
      terrainMods: room.terrainMods.slice(-50),
      buildingDamages: room.buildingDamages.slice(-30),
      destroyedProps: Array.from(room.destroyedProps).slice(-60),
      collectedWrecks: Array.from(room.collectedWrecks).slice(-40),
      physicsProps: Array.from(room.physicsProps.values()).slice(-25),
      flyingStates: Array.from(room.flyingStates.values()),
      worldEnv: {
        timeOfDay: Number(room.worldTimeOfDay.toFixed(2)),
        weather: room.worldWeather,
        wetness: Number(room.worldWetness.toFixed(2)),
      },
      worldToggles: { ...room.worldToggles },
      damagedProps: Object.fromEntries(room.damagedProps.entries()),
    };
  }

  private broadcastSystemChat(room: ServerRoom, text: string): void {
    this.broadcastToRoom(room, {
      type: 'chat_message',
      message: {
        id: `sys-${crypto.randomBytes(4).toString('hex')}`,
        senderId: 'system',
        senderCallsign: 'ШТАБ',
        team: 'alpha',
        channel: 'all',
        text,
        timestamp: Date.now(),
      },
    });
  }

  private broadcastRoomUpdate(room: ServerRoom): void {
    this.broadcastToRoom(room, {
      type: 'room_updated',
      room: this.serializeRoom(room),
    });
  }

  private broadcastDirectory(): void {
    const dir = this.getOnlineDirectory();
    for (const p of this.players.values()) {
      if (p.connected) {
        this.sendToPlayer(p, { type: 'online_players', players: dir });
      }
    }
  }

  private broadcastToRoom(room: ServerRoom, msg: ServerWsMessage): void {
    const encoded = JSON.stringify(msg);
    for (const pid of room.playerIds) {
      const p = this.players.get(pid);
      if (p?.ws && p.ws.readyState === p.ws.OPEN) {
        p.ws.send(encoded);
      }
    }
  }

  private broadcastToRoomExcept(room: ServerRoom, excludeId: string, msg: ServerWsMessage): void {
    const encoded = JSON.stringify(msg);
    for (const pid of room.playerIds) {
      if (pid === excludeId) continue;
      const p = this.players.get(pid);
      if (p?.ws && p.ws.readyState === p.ws.OPEN) {
        p.ws.send(encoded);
      }
    }
  }

  private sendToPlayer(player: ServerPlayer, msg: ServerWsMessage): void {
    if (player.ws && player.ws.readyState === player.ws.OPEN) {
      player.ws.send(JSON.stringify(msg));
    }
  }

  private sendToSocket(ws: WebSocket, msg: ServerWsMessage): void {
    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }
}
