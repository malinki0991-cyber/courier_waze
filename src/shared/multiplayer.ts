import type {
  BuildingDamageMark,
  FlyingObjectStateCode,
  MapBiomeId,
  PhysicsPropState,
  PlacedWorldObject,
  PlayerLoadout,
  PlayerStance,
  PrimaryWeaponId,
  SecondaryWeaponId,
  TerrainModification,
  WeaponSlot,
} from '../game/types.ts';

export const CLIENT_PROTOCOL_VERSION = '1.0.0';
export const SERVER_PORT = 3000;

export type MultiplayerModeId =
  | 'tdm'
  | 'domination'
  | 'ffa'
  | 'coop_defense'
  | 'coop_patrol';

export type TeamId = 'alpha' | 'bravo';
export type RoomStatus = 'lobby' | 'in_game';
export type RemoteAnimMode = 'idle' | 'walk' | 'run' | 'crouch' | 'downed';

export interface MultiplayerModeMeta {
  id: MultiplayerModeId;
  name: string;
  shortLabel: string;
  teamBased: boolean;
  isCoop: boolean;
  scoreLimit: number;
  durationSec: number;
  description: string;
}

export const MULTIPLAYER_MODES: MultiplayerModeMeta[] = [
  {
    id: 'tdm',
    name: 'Командный бой (Альфа / Браво)',
    shortLabel: 'Командный бой',
    teamBased: true,
    isCoop: false,
    scoreLimit: 25,
    durationSec: 600,
    description: 'Схватка двух отрядов. Побеждает команда, первой набравшая 25 очков или лидирующая по таймеру.',
  },
  {
    id: 'domination',
    name: 'Захват рубежей (PvP)',
    shortLabel: 'Захват точек',
    teamBased: true,
    isCoop: false,
    scoreLimit: 300,
    durationSec: 600,
    description: 'Контролируйте 3 тактических рубежа карты и удерживайте позиции для набора командных очков.',
  },
  {
    id: 'ffa',
    name: 'Каждый сам за себя',
    shortLabel: 'Свободный бой',
    teamBased: false,
    isCoop: false,
    scoreLimit: 20,
    durationSec: 480,
    description: 'Любой боец — противник. Быстрые возрождения и проверка личного мастерства.',
  },
  {
    id: 'coop_defense',
    name: 'Совместная оборона',
    shortLabel: 'Кооп: Оборона',
    teamBased: false,
    isCoop: true,
    scoreLimit: 300,
    durationSec: 600,
    description: 'Единый отряд игроков удерживает сектор от волн противника и координирует огонь.',
  },
  {
    id: 'coop_patrol',
    name: 'Совместный патруль',
    shortLabel: 'Кооп: Патруль',
    teamBased: false,
    isCoop: true,
    scoreLimit: 500,
    durationSec: 900,
    description: 'Свободное совместное исследование карты, использование техники и отработка тактики.',
  },
];

// Authoritative server-side weapon validation specs
export const SERVER_WEAPON_SPECS: Record<
  PrimaryWeaponId | SecondaryWeaponId,
  { damage: number; minIntervalMs: number; range: number; headshotMult: number }
> = {
  ak12m: { damage: 34, minIntervalMs: 75, range: 245, headshotMult: 2.1 },
  val: { damage: 39, minIntervalMs: 68, range: 195, headshotMult: 2.1 },
  pkp: { damage: 42, minIntervalMs: 85, range: 275, headshotMult: 2.0 },
  svd: { damage: 88, minIntervalMs: 310, range: 350, headshotMult: 2.2 },
  pya: { damage: 25, minIntervalMs: 130, range: 140, headshotMult: 1.9 },
  aps: { damage: 21, minIntervalMs: 78, range: 120, headshotMult: 1.9 },
};

export interface ServerListItem {
  id: string;
  name: string;
  hostName: string;
  mapId: MapBiomeId;
  mode: MultiplayerModeId;
  playerCount: number;
  maxPlayers: number;
  status: RoomStatus;
  hasPassword: boolean;
  isPublic: boolean;
  inviteOnly: boolean;
  createdAt: number;
}

export interface LobbyPlayerState {
  id: string;
  callsign: string;
  team: TeamId;
  ready: boolean;
  isHost: boolean;
  isBot?: boolean;
  connected: boolean;
  ping: number;
  loadout: PlayerLoadout;
  kills: number;
  deaths: number;
  score: number;
  hp: number;
  maxHp: number;
  armor: number;
  alive: boolean;
  voiceMuted: boolean;
  voiceSpeaking: boolean;
}

export interface CapturePointNetState {
  id: string;
  label: string;
  x: number;
  z: number;
  radius: number;
  owner: TeamId | 'neutral';
  progress: number; // -100 (bravo) .. +100 (alpha)
}

export interface RoomFlyingObjectState {
  id: string;
  state: FlyingObjectStateCode;
  hp: number;
  x: number;
  y: number;
  z: number;
}

export interface RoomSnapshot {
  id: string;
  name: string;
  hostId: string;
  hostName: string;
  mapId: MapBiomeId;
  mode: MultiplayerModeId;
  maxPlayers: number;
  isPublic: boolean;
  hasPassword: boolean;
  inviteOnly: boolean;
  inviteCode: string;
  status: RoomStatus;
  matchStartedAt: number | null;
  matchTimeRemaining: number;
  teamScores: { alpha: number; bravo: number };
  capturePoints: CapturePointNetState[];
  players: LobbyPlayerState[];
  doors: Record<string, boolean>;
  collectedPickups: string[];
  placedObjects?: PlacedWorldObject[];
  terrainMods?: TerrainModification[];
  buildingDamages?: BuildingDamageMark[];
  destroyedProps?: string[];
  collectedWrecks?: string[];
  physicsProps?: PhysicsPropState[];
  flyingStates?: RoomFlyingObjectState[];
  worldEnv?: {
    timeOfDay: number;
    weather: 'clear' | 'mist' | 'overcast' | 'rain' | 'storm';
    wetness: number;
  };
  worldToggles?: Record<string, boolean>;
  damagedProps?: Record<string, number>;
}

export interface RemotePlayerTransform {
  id: string;
  callsign: string;
  team: TeamId;
  isBot?: boolean;
  variantSeed?: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  stance: PlayerStance;
  animMode: RemoteAnimMode;
  weaponSlot: WeaponSlot;
  flashlightOn: boolean;
  hp: number;
  maxHp: number;
  alive: boolean;
  loadout: PlayerLoadout;
}

export interface ChatMessagePayload {
  id: string;
  senderId: string;
  senderCallsign: string;
  team: TeamId;
  channel: 'all' | 'team';
  text: string;
  timestamp: number;
}

export interface KillFeedEntry {
  id: string;
  attackerCallsign: string;
  attackerTeam: TeamId;
  victimCallsign: string;
  victimTeam: TeamId;
  weaponId: string;
  isHeadshot: boolean;
  timestamp: number;
}

export interface FriendInviteNotification {
  id: string;
  fromCallsign: string;
  roomId: string;
  roomName: string;
  mapId: MapBiomeId;
  mode: MultiplayerModeId;
  inviteCode: string;
  timestamp: number;
}

export interface OnlineDirectoryPlayer {
  id: string;
  callsign: string;
  inRoom: boolean;
}

export interface CreateRoomPayload {
  name: string;
  password?: string;
  mapId: MapBiomeId;
  mode: MultiplayerModeId;
  maxPlayers: number;
  isPublic: boolean;
  inviteOnly: boolean;
  callsign: string;
  loadout: PlayerLoadout;
}

export type ClientWsMessage =
  | {
      type: 'auth';
      protocolVersion: string;
      callsign: string;
      loadout: PlayerLoadout;
      playerLevel?: number;
      unlockedItems?: string[];
      reconnectToken?: string;
    }
  | { type: 'create_room'; payload: CreateRoomPayload }
  | {
      type: 'join_room';
      roomId: string;
      password?: string;
      inviteCode?: string;
      callsign: string;
      loadout: PlayerLoadout;
    }
  | { type: 'leave_room' }
  | { type: 'set_ready'; ready: boolean }
  | { type: 'set_team'; team: TeamId }
  | {
      type: 'update_loadout';
      loadout: PlayerLoadout;
      playerLevel?: number;
      unlockedItems?: string[];
    }
  | { type: 'start_match' }
  | { type: 'return_to_lobby' }
  | { type: 'kick_player'; targetId: string }
  | {
      type: 'player_state';
      x: number;
      y: number;
      z: number;
      yaw: number;
      pitch: number;
      stance: PlayerStance;
      animMode: RemoteAnimMode;
      weaponSlot: WeaponSlot;
      flashlightOn: boolean;
    }
  | {
      type: 'player_fire';
      ox: number;
      oy: number;
      oz: number;
      dx: number;
      dy: number;
      dz: number;
      weaponId: PrimaryWeaponId | SecondaryWeaponId;
      slot: WeaponSlot;
    }
  | {
      type: 'hit_claim';
      targetPlayerId: string;
      isHeadshot: boolean;
      weaponId: PrimaryWeaponId | SecondaryWeaponId;
    }
  | { type: 'door_toggle'; doorId: string }
  | { type: 'pickup_collect'; pickupId: string }
  | { type: 'chat_send'; text: string; channel: 'all' | 'team' }
  | { type: 'friend_invite'; targetPlayerId: string }
  | { type: 'voice_state'; muted: boolean; speaking: boolean }
  | {
      type: 'webrtc_signal';
      toPlayerId: string;
      signalType: 'offer' | 'answer' | 'ice';
      payload: unknown;
    }
  | { type: 'env_place_object'; obj: PlacedWorldObject }
  | { type: 'env_move_object'; id: string; x: number; y: number; z: number; yaw: number }
  | { type: 'env_remove_object'; id: string }
  | { type: 'env_toggle_power'; id: string; poweredOn: boolean }
  | { type: 'env_terrain_mod'; mod: TerrainModification }
  | { type: 'env_building_damage'; mark: BuildingDamageMark }
  | { type: 'env_prop_damaged'; propId: string; hpRatio: number }
  | { type: 'env_prop_destroyed'; propId: string }
  | { type: 'world_interact_toggle'; interactId: string; state: boolean }
  | { type: 'class_ability_used'; classId: string; x: number; y: number; z: number }
  | { type: 'env_physics_prop_update'; prop: PhysicsPropState }
  | {
      type: 'env_flying_hit';
      flyingId: string;
      damage: number;
      impactX: number;
      impactY: number;
      impactZ: number;
    }
  | { type: 'env_flying_collect'; wreckId: string }
  | { type: 'env_reset_world' }
  | { type: 'ping'; t: number; rtt?: number };

export type ServerWsMessage =
  | {
      type: 'welcome';
      playerId: string;
      reconnectToken: string;
      protocolVersion: string;
      onlinePlayers: OnlineDirectoryPlayer[];
    }
  | { type: 'online_players'; players: OnlineDirectoryPlayer[] }
  | { type: 'loadout_validated'; loadout: PlayerLoadout; adjusted: boolean }
  | { type: 'error'; code: string; message: string }
  | { type: 'room_joined'; room: RoomSnapshot; yourPlayerId: string }
  | { type: 'room_updated'; room: RoomSnapshot }
  | { type: 'room_left'; reason?: string }
  | {
      type: 'match_started';
      room: RoomSnapshot;
      spawn: { x: number; y: number; z: number; yaw: number };
    }
  | {
      type: 'match_ended';
      winnerTeam: TeamId | 'draw' | string;
      reason: string;
      room: RoomSnapshot;
    }
  | {
      type: 'world_snapshot';
      t: number;
      players: RemotePlayerTransform[];
      teamScores: { alpha: number; bravo: number };
      matchTimeRemaining: number;
      capturePoints: CapturePointNetState[];
    }
  | {
      type: 'player_fired';
      playerId: string;
      ox: number;
      oy: number;
      oz: number;
      dx: number;
      dy: number;
      dz: number;
      weaponId: PrimaryWeaponId | SecondaryWeaponId;
    }
  | {
      type: 'player_damaged';
      targetId: string;
      attackerId: string;
      hp: number;
      armor: number;
      damage: number;
      isHeadshot: boolean;
      sourceX: number;
      sourceZ: number;
    }
  | {
      type: 'player_killed';
      victimId: string;
      victimCallsign: string;
      victimTeam: TeamId;
      attackerId: string;
      attackerCallsign: string;
      attackerTeam: TeamId;
      weaponId: string;
      isHeadshot: boolean;
      respawnDelaySec: number;
    }
  | {
      type: 'player_respawned';
      playerId: string;
      x: number;
      y: number;
      z: number;
      yaw: number;
      hp: number;
      armor: number;
    }
  | { type: 'door_updated'; doorId: string; isOpen: boolean; byCallsign: string }
  | { type: 'pickup_updated'; pickupId: string; collected: boolean; byCallsign?: string }
  | { type: 'chat_message'; message: ChatMessagePayload }
  | { type: 'friend_invite_received'; invite: FriendInviteNotification }
  | {
      type: 'webrtc_signal';
      fromPlayerId: string;
      signalType: 'offer' | 'answer' | 'ice';
      payload: unknown;
    }
  | { type: 'env_object_placed'; obj: PlacedWorldObject; byCallsign: string }
  | {
      type: 'env_object_moved';
      id: string;
      x: number;
      y: number;
      z: number;
      yaw: number;
      byCallsign: string;
    }
  | { type: 'env_object_removed'; id: string; byCallsign: string }
  | { type: 'env_power_toggled'; id: string; poweredOn: boolean; byCallsign: string }
  | { type: 'env_terrain_modded'; mod: TerrainModification; byCallsign: string }
  | { type: 'env_building_damaged'; mark: BuildingDamageMark }
  | { type: 'env_prop_damaged_sync'; propId: string; hpRatio: number }
  | { type: 'env_prop_destroyed_sync'; propId: string }
  | { type: 'world_interact_updated'; interactId: string; state: boolean; byCallsign: string }
  | {
      type: 'class_ability_synced';
      playerId: string;
      callsign: string;
      team: TeamId;
      classId: string;
      x: number;
      y: number;
      z: number;
    }
  | {
      type: 'world_env_state';
      timeOfDay: number;
      weather: 'clear' | 'mist' | 'overcast' | 'rain' | 'storm';
      wetness: number;
      thunderPulse?: boolean;
    }
  | { type: 'env_physics_prop_synced'; prop: PhysicsPropState }
  | {
      type: 'env_flying_synced';
      flyingId: string;
      state: FlyingObjectStateCode;
      hp: number;
      x: number;
      y: number;
      z: number;
      byCallsign?: string;
    }
  | { type: 'env_flying_collected'; wreckId: string; byCallsign: string }
  | { type: 'env_world_reset'; byCallsign: string }
  | { type: 'pong'; t: number; serverTime: number };
