import {
  CLIENT_PROTOCOL_VERSION,
  type ChatMessagePayload,
  type ClientWsMessage,
  type CreateRoomPayload,
  type FriendInviteNotification,
  type OnlineDirectoryPlayer,
  type RemoteAnimMode,
  type RoomSnapshot,
  type ServerListItem,
  type ServerWsMessage,
  type TeamId,
} from '../shared/multiplayer';
import {
  BuildingDamageMark,
  PhysicsPropState,
  PlacedWorldObject,
  PlayerLoadout,
  PlayerStance,
  PrimaryWeaponId,
  SecondaryWeaponId,
  TerrainModification,
  WeaponSlot,
} from './types';

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

export interface MatchResultBanner {
  winnerTeam: TeamId | 'draw' | string;
  reason: string;
  room: RoomSnapshot;
}

export interface MultiplayerEvents {
  onStatusChange: (status: ConnectionStatus, pingMs: number) => void;
  onWelcome: (playerId: string, onlinePlayers: OnlineDirectoryPlayer[]) => void;
  onOnlinePlayers: (players: OnlineDirectoryPlayer[]) => void;
  onError: (code: string, message: string) => void;
  onRoomJoined: (room: RoomSnapshot, yourPlayerId: string) => void;
  onRoomUpdated: (room: RoomSnapshot) => void;
  onRoomLeft: (reason?: string) => void;
  onMatchStarted: (room: RoomSnapshot, spawn: { x: number; y: number; z: number; yaw: number }) => void;
  onMatchEnded: (result: MatchResultBanner) => void;
  onWorldSnapshot: (msg: Extract<ServerWsMessage, { type: 'world_snapshot' }>) => void;
  onPlayerFired: (msg: Extract<ServerWsMessage, { type: 'player_fired' }>) => void;
  onPlayerDamaged: (msg: Extract<ServerWsMessage, { type: 'player_damaged' }>) => void;
  onPlayerKilled: (msg: Extract<ServerWsMessage, { type: 'player_killed' }>) => void;
  onPlayerRespawned: (msg: Extract<ServerWsMessage, { type: 'player_respawned' }>) => void;
  onDoorUpdated: (msg: Extract<ServerWsMessage, { type: 'door_updated' }>) => void;
  onPickupUpdated: (msg: Extract<ServerWsMessage, { type: 'pickup_updated' }>) => void;
  onEnvObjectPlaced: (msg: Extract<ServerWsMessage, { type: 'env_object_placed' }>) => void;
  onEnvObjectMoved: (msg: Extract<ServerWsMessage, { type: 'env_object_moved' }>) => void;
  onEnvObjectRemoved: (msg: Extract<ServerWsMessage, { type: 'env_object_removed' }>) => void;
  onEnvPowerToggled: (msg: Extract<ServerWsMessage, { type: 'env_power_toggled' }>) => void;
  onEnvTerrainModded: (msg: Extract<ServerWsMessage, { type: 'env_terrain_modded' }>) => void;
  onEnvBuildingDamaged: (msg: Extract<ServerWsMessage, { type: 'env_building_damaged' }>) => void;
  onEnvPropDamagedSync: (msg: Extract<ServerWsMessage, { type: 'env_prop_damaged_sync' }>) => void;
  onEnvPropDestroyedSync: (msg: Extract<ServerWsMessage, { type: 'env_prop_destroyed_sync' }>) => void;
  onWorldInteractUpdated: (msg: Extract<ServerWsMessage, { type: 'world_interact_updated' }>) => void;
  onClassAbilitySynced: (msg: Extract<ServerWsMessage, { type: 'class_ability_synced' }>) => void;
  onWorldEnvState: (msg: Extract<ServerWsMessage, { type: 'world_env_state' }>) => void;
  onEnvPhysicsPropSynced: (msg: Extract<ServerWsMessage, { type: 'env_physics_prop_synced' }>) => void;
  onEnvFlyingSynced: (msg: Extract<ServerWsMessage, { type: 'env_flying_synced' }>) => void;
  onEnvFlyingCollected: (msg: Extract<ServerWsMessage, { type: 'env_flying_collected' }>) => void;
  onEnvWorldReset: (msg: Extract<ServerWsMessage, { type: 'env_world_reset' }>) => void;
  onChatMessage: (msg: ChatMessagePayload) => void;
  onFriendInvite: (invite: FriendInviteNotification) => void;
  onWebRtcSignal: (msg: Extract<ServerWsMessage, { type: 'webrtc_signal' }>) => void;
}

export async function fetchServerList(query = '', mode = 'all'): Promise<ServerListItem[]> {
  const params = new URLSearchParams();
  if (query.trim()) params.set('q', query.trim());
  if (mode && mode !== 'all') params.set('mode', mode);
  const qs = params.toString();
  const res = await fetch(`/api/servers${qs ? `?${qs}` : ''}`);
  if (!res.ok) {
    throw new Error('Не удалось получить список серверов');
  }
  const data = (await res.json()) as { servers: ServerListItem[] };
  return data.servers ?? [];
}

export async function resolveServerInviteCode(code: string): Promise<ServerListItem> {
  const res = await fetch('/api/servers/resolve-code', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  });
  const data = (await res.json()) as { server?: ServerListItem; error?: string };
  if (!res.ok || !data.server) {
    throw new Error(data.error ?? 'Код приглашения не найден');
  }
  return data.server;
}

export async function syncCharacterProfileToServer(payload: {
  callsign: string;
  level: number;
  unlockedItems: string[];
  activeLoadout: PlayerLoadout;
  savedPresets: PlayerLoadout[];
}): Promise<{ activeLoadout: PlayerLoadout; adjusted: boolean } | null> {
  try {
    const res = await fetch('/api/profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      profile?: { activeLoadout: PlayerLoadout };
      adjusted?: boolean;
    };
    if (!data.profile) return null;
    return {
      activeLoadout: data.profile.activeLoadout,
      adjusted: Boolean(data.adjusted),
    };
  } catch {
    return null;
  }
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private reconnectToken: string | null = null;
  private playerId: string | null = null;
  private status: ConnectionStatus = 'disconnected';
  private pingMs = 24;
  private reconnectAttempts = 0;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private intentionalClose = false;
  private listeners = new Set<Partial<MultiplayerEvents>>();
  private callsign = 'Беркут-1';
  private loadout: PlayerLoadout | null = null;
  private playerLevel = 1;
  private unlockedItems: string[] = [];

  public subscribe(events: Partial<MultiplayerEvents>): () => void {
    this.listeners.add(events);
    return () => {
      this.listeners.delete(events);
    };
  }

  public getStatus(): ConnectionStatus {
    return this.status;
  }

  public getPlayerId(): string | null {
    return this.playerId;
  }

  public getPing(): number {
    return this.pingMs;
  }

  public updateIdentity(
    callsign: string,
    loadout: PlayerLoadout,
    playerLevel = this.playerLevel,
    unlockedItems = this.unlockedItems
  ): void {
    this.callsign = callsign;
    this.loadout = loadout;
    this.playerLevel = playerLevel;
    this.unlockedItems = unlockedItems;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.send({
        type: 'update_loadout',
        loadout,
        playerLevel: this.playerLevel,
        unlockedItems: this.unlockedItems,
      });
    }
  }

  public connect(
    callsign: string,
    loadout: PlayerLoadout,
    playerLevel = 1,
    unlockedItems: string[] = []
  ): void {
    this.callsign = callsign;
    this.loadout = loadout;
    this.playerLevel = playerLevel;
    this.unlockedItems = unlockedItems;
    this.intentionalClose = false;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    this.openSocket(false);
  }

  public disconnect(): void {
    this.intentionalClose = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close(1000, 'Client disconnect');
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.setStatus('disconnected');
  }

  private openSocket(isReconnect: boolean): void {
    this.setStatus(isReconnect ? 'reconnecting' : 'connecting');
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws/multiplayer`;
    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    ws.onopen = () => {
      this.reconnectAttempts = 0;
      if (this.loadout) {
        this.send({
          type: 'auth',
          protocolVersion: CLIENT_PROTOCOL_VERSION,
          callsign: this.callsign,
          loadout: this.loadout,
          playerLevel: this.playerLevel,
          unlockedItems: this.unlockedItems,
          reconnectToken: this.reconnectToken ?? undefined,
        });
      }
      if (this.pingTimer !== null) window.clearInterval(this.pingTimer);
      this.pingTimer = window.setInterval(() => {
        if (this.ws?.readyState === WebSocket.OPEN) {
          this.send({ type: 'ping', t: performance.now(), rtt: this.pingMs });
        }
      }, 4000);
    };

    ws.onmessage = (ev) => {
      let msg: ServerWsMessage;
      try {
        msg = JSON.parse(String(ev.data)) as ServerWsMessage;
      } catch {
        return;
      }
      this.dispatch(msg);
    };

    ws.onclose = () => {
      if (this.pingTimer !== null) {
        window.clearInterval(this.pingTimer);
        this.pingTimer = null;
      }
      if (this.ws === ws) {
        this.ws = null;
      }
      if (this.intentionalClose) {
        this.setStatus('disconnected');
        return;
      }
      this.setStatus('reconnecting');
      const delay = Math.min(8000, 750 * Math.pow(1.6, this.reconnectAttempts));
      this.reconnectAttempts += 1;
      if (this.reconnectTimer !== null) window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = window.setTimeout(() => {
        if (!this.intentionalClose) this.openSocket(true);
      }, delay);
    };

    ws.onerror = () => {
      // onclose handles reconnect
    };
  }

  private setStatus(next: ConnectionStatus): void {
    this.status = next;
    this.listeners.forEach((l) => l.onStatusChange?.(next, this.pingMs));
  }

  private send(msg: ClientWsMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  private dispatch(msg: ServerWsMessage): void {
    switch (msg.type) {
      case 'welcome':
        this.playerId = msg.playerId;
        this.reconnectToken = msg.reconnectToken;
        this.setStatus('connected');
        this.listeners.forEach((l) => l.onWelcome?.(msg.playerId, msg.onlinePlayers));
        break;
      case 'online_players':
        this.listeners.forEach((l) => l.onOnlinePlayers?.(msg.players));
        break;
      case 'pong': {
        const rtt = Math.max(1, Math.round(performance.now() - msg.t));
        this.pingMs = rtt;
        this.listeners.forEach((l) => l.onStatusChange?.(this.status, this.pingMs));
        break;
      }
      case 'error':
        this.listeners.forEach((l) => l.onError?.(msg.code, msg.message));
        break;
      case 'loadout_validated':
        this.loadout = msg.loadout;
        break;
      case 'room_joined':
        this.playerId = msg.yourPlayerId;
        this.listeners.forEach((l) => l.onRoomJoined?.(msg.room, msg.yourPlayerId));
        break;
      case 'room_updated':
        this.listeners.forEach((l) => l.onRoomUpdated?.(msg.room));
        break;
      case 'room_left':
        this.listeners.forEach((l) => l.onRoomLeft?.(msg.reason));
        break;
      case 'match_started':
        this.listeners.forEach((l) => l.onMatchStarted?.(msg.room, msg.spawn));
        break;
      case 'match_ended':
        this.listeners.forEach((l) =>
          l.onMatchEnded?.({
            winnerTeam: msg.winnerTeam,
            reason: msg.reason,
            room: msg.room,
          })
        );
        break;
      case 'world_snapshot':
        this.listeners.forEach((l) => l.onWorldSnapshot?.(msg));
        break;
      case 'player_fired':
        this.listeners.forEach((l) => l.onPlayerFired?.(msg));
        break;
      case 'player_damaged':
        this.listeners.forEach((l) => l.onPlayerDamaged?.(msg));
        break;
      case 'player_killed':
        this.listeners.forEach((l) => l.onPlayerKilled?.(msg));
        break;
      case 'player_respawned':
        this.listeners.forEach((l) => l.onPlayerRespawned?.(msg));
        break;
      case 'door_updated':
        this.listeners.forEach((l) => l.onDoorUpdated?.(msg));
        break;
      case 'pickup_updated':
        this.listeners.forEach((l) => l.onPickupUpdated?.(msg));
        break;
      case 'chat_message':
        this.listeners.forEach((l) => l.onChatMessage?.(msg.message));
        break;
      case 'friend_invite_received':
        this.listeners.forEach((l) => l.onFriendInvite?.(msg.invite));
        break;
      case 'webrtc_signal':
        this.listeners.forEach((l) => l.onWebRtcSignal?.(msg));
        break;
      case 'env_object_placed':
        this.listeners.forEach((l) => l.onEnvObjectPlaced?.(msg));
        break;
      case 'env_object_moved':
        this.listeners.forEach((l) => l.onEnvObjectMoved?.(msg));
        break;
      case 'env_object_removed':
        this.listeners.forEach((l) => l.onEnvObjectRemoved?.(msg));
        break;
      case 'env_power_toggled':
        this.listeners.forEach((l) => l.onEnvPowerToggled?.(msg));
        break;
      case 'env_terrain_modded':
        this.listeners.forEach((l) => l.onEnvTerrainModded?.(msg));
        break;
      case 'env_building_damaged':
        this.listeners.forEach((l) => l.onEnvBuildingDamaged?.(msg));
        break;
      case 'env_prop_damaged_sync':
        this.listeners.forEach((l) => l.onEnvPropDamagedSync?.(msg));
        break;
      case 'env_prop_destroyed_sync':
        this.listeners.forEach((l) => l.onEnvPropDestroyedSync?.(msg));
        break;
      case 'world_interact_updated':
        this.listeners.forEach((l) => l.onWorldInteractUpdated?.(msg));
        break;
      case 'class_ability_synced':
        this.listeners.forEach((l) => l.onClassAbilitySynced?.(msg));
        break;
      case 'world_env_state':
        this.listeners.forEach((l) => l.onWorldEnvState?.(msg));
        break;
      case 'env_physics_prop_synced':
        this.listeners.forEach((l) => l.onEnvPhysicsPropSynced?.(msg));
        break;
      case 'env_flying_synced':
        this.listeners.forEach((l) => l.onEnvFlyingSynced?.(msg));
        break;
      case 'env_flying_collected':
        this.listeners.forEach((l) => l.onEnvFlyingCollected?.(msg));
        break;
      case 'env_world_reset':
        this.listeners.forEach((l) => l.onEnvWorldReset?.(msg));
        break;
    }
  }

  public createRoom(payload: CreateRoomPayload): void {
    this.send({ type: 'create_room', payload });
  }

  public joinRoom(
    roomId: string,
    options: { password?: string; inviteCode?: string; callsign: string; loadout: PlayerLoadout }
  ): void {
    this.send({
      type: 'join_room',
      roomId,
      password: options.password,
      inviteCode: options.inviteCode,
      callsign: options.callsign,
      loadout: options.loadout,
    });
  }

  public leaveRoom(): void {
    this.send({ type: 'leave_room' });
  }

  public setReady(ready: boolean): void {
    this.send({ type: 'set_ready', ready });
  }

  public setTeam(team: TeamId): void {
    this.send({ type: 'set_team', team });
  }

  public startMatch(): void {
    this.send({ type: 'start_match' });
  }

  public returnToLobby(): void {
    this.send({ type: 'return_to_lobby' });
  }

  public kickPlayer(targetId: string): void {
    this.send({ type: 'kick_player', targetId });
  }

  public sendFriendInvite(targetPlayerId: string): void {
    this.send({ type: 'friend_invite', targetPlayerId });
  }

  public sendPlayerState(state: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    stance: PlayerStance;
    animMode: RemoteAnimMode;
    weaponSlot: WeaponSlot;
    flashlightOn: boolean;
  }): void {
    this.send({ type: 'player_state', ...state });
  }

  public sendPlayerFire(fire: {
    ox: number;
    oy: number;
    oz: number;
    dx: number;
    dy: number;
    dz: number;
    weaponId: PrimaryWeaponId | SecondaryWeaponId;
    slot: WeaponSlot;
  }): void {
    this.send({ type: 'player_fire', ...fire });
  }

  public sendHitClaim(
    targetPlayerId: string,
    isHeadshot: boolean,
    weaponId: PrimaryWeaponId | SecondaryWeaponId
  ): void {
    this.send({ type: 'hit_claim', targetPlayerId, isHeadshot, weaponId });
  }

  public sendDoorToggle(doorId: string): void {
    this.send({ type: 'door_toggle', doorId });
  }

  public sendPickupCollect(pickupId: string): void {
    this.send({ type: 'pickup_collect', pickupId });
  }

  public sendChat(text: string, channel: 'all' | 'team' = 'all'): void {
    this.send({ type: 'chat_send', text, channel });
  }

  public sendVoiceState(muted: boolean, speaking: boolean): void {
    this.send({ type: 'voice_state', muted, speaking });
  }

  public sendWebRtcSignal(
    toPlayerId: string,
    signalType: 'offer' | 'answer' | 'ice',
    payload: unknown
  ): void {
    this.send({ type: 'webrtc_signal', toPlayerId, signalType, payload });
  }

  public sendEnvPlaceObject(obj: PlacedWorldObject): void {
    this.send({ type: 'env_place_object', obj });
  }

  public sendEnvMoveObject(id: string, x: number, y: number, z: number, yaw: number): void {
    this.send({ type: 'env_move_object', id, x, y, z, yaw });
  }

  public sendEnvRemoveObject(id: string): void {
    this.send({ type: 'env_remove_object', id });
  }

  public sendEnvTogglePower(id: string, poweredOn: boolean): void {
    this.send({ type: 'env_toggle_power', id, poweredOn });
  }

  public sendEnvTerrainMod(mod: TerrainModification): void {
    this.send({ type: 'env_terrain_mod', mod });
  }

  public sendEnvBuildingDamage(mark: BuildingDamageMark): void {
    this.send({ type: 'env_building_damage', mark });
  }

  public sendEnvPropDamaged(propId: string, hpRatio: number): void {
    this.send({ type: 'env_prop_damaged', propId, hpRatio: Number(hpRatio.toFixed(2)) });
  }

  public sendEnvPropDestroyed(propId: string): void {
    this.send({ type: 'env_prop_destroyed', propId });
  }

  public sendWorldInteractToggle(interactId: string, state: boolean): void {
    this.send({ type: 'world_interact_toggle', interactId, state });
  }

  public sendClassAbilityUsed(classId: string, x: number, y: number, z: number): void {
    this.send({
      type: 'class_ability_used',
      classId,
      x: Number(x.toFixed(2)),
      y: Number(y.toFixed(2)),
      z: Number(z.toFixed(2)),
    });
  }

  public sendEnvPhysicsPropUpdate(prop: PhysicsPropState): void {
    this.send({ type: 'env_physics_prop_update', prop });
  }

  public sendEnvFlyingHit(
    flyingId: string,
    damage: number,
    impactX: number,
    impactY: number,
    impactZ: number
  ): void {
    this.send({ type: 'env_flying_hit', flyingId, damage, impactX, impactY, impactZ });
  }

  public sendEnvFlyingCollect(wreckId: string): void {
    this.send({ type: 'env_flying_collect', wreckId });
  }

  public sendEnvResetWorld(): void {
    this.send({ type: 'env_reset_world' });
  }
}

export class VoiceChatManager {
  private client: MultiplayerClient;
  private localStream: MediaStream | null = null;
  private peers = new Map<string, RTCPeerConnection>();
  private audioElements = new Map<string, HTMLAudioElement>();
  private enabled = false;
  private muted = true;
  private speaking = false;
  private analyser: AnalyserNode | null = null;
  private audioCtx: AudioContext | null = null;
  private meterTimer: number | null = null;
  private unsub: (() => void) | null = null;

  constructor(client: MultiplayerClient) {
    this.client = client;
    this.unsub = this.client.subscribe({
      onWebRtcSignal: (msg) => {
        void this.handleSignal(msg.fromPlayerId, msg.signalType, msg.payload);
      },
    });
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public isSpeaking(): boolean {
    return this.speaking;
  }

  public async enableMic(): Promise<{ ok: boolean; error?: string }> {
    if (this.enabled && this.localStream) {
      this.setMuted(false);
      return { ok: true };
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      return { ok: false, error: 'Браузер не поддерживает микрофон WebRTC.' };
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      this.localStream = stream;
      this.enabled = true;
      this.muted = false;
      stream.getAudioTracks().forEach((t) => {
        t.enabled = true;
      });
      this.startSpeakingMonitor(stream);
      this.client.sendVoiceState(false, false);

      // Attach tracks to existing peers
      for (const [peerId, pc] of this.peers.entries()) {
        const senders = pc.getSenders();
        stream.getTracks().forEach((track) => {
          if (!senders.some((s) => s.track === track)) {
            pc.addTrack(track, stream);
          }
        });
        void this.createAndSendOffer(peerId, pc);
      }

      return { ok: true };
    } catch {
      return { ok: false, error: 'Нет доступа к микрофону или устройство не найдено.' };
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.localStream) {
      this.localStream.getAudioTracks().forEach((t) => {
        t.enabled = !muted;
      });
    }
    if (muted) this.speaking = false;
    this.client.sendVoiceState(this.muted, this.speaking);
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public syncRoomPeers(peerIds: string[], myId: string | null): void {
    if (!myId) return;
    const wanted = new Set(peerIds.filter((id) => id !== myId));

    // Close removed peers
    for (const peerId of Array.from(this.peers.keys())) {
      if (!wanted.has(peerId)) {
        this.closePeer(peerId);
      }
    }

    // Connect to new peers (only if voice is enabled or to receive audio cleanly)
    for (const peerId of wanted) {
      if (!this.peers.has(peerId)) {
        const pc = this.createPeer(peerId);
        // Deterministic initiator avoids glare
        if (myId < peerId) {
          void this.createAndSendOffer(peerId, pc);
        }
      }
    }
  }

  public stopAll(): void {
    for (const peerId of Array.from(this.peers.keys())) {
      this.closePeer(peerId);
    }
    if (this.meterTimer !== null) {
      window.clearInterval(this.meterTimer);
      this.meterTimer = null;
    }
    if (this.audioCtx) {
      void this.audioCtx.close();
      this.audioCtx = null;
      this.analyser = null;
    }
    if (this.localStream) {
      this.localStream.getTracks().forEach((t) => t.stop());
      this.localStream = null;
    }
    this.enabled = false;
    this.muted = true;
    this.speaking = false;
    this.client.sendVoiceState(true, false);
  }

  public dispose(): void {
    this.stopAll();
    this.unsub?.();
    this.unsub = null;
  }

  private startSpeakingMonitor(stream: MediaStream): void {
    try {
      const ctx = new AudioContext();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      this.audioCtx = ctx;
      this.analyser = analyser;

      const buf = new Uint8Array(analyser.frequencyBinCount);
      if (this.meterTimer !== null) window.clearInterval(this.meterTimer);
      this.meterTimer = window.setInterval(() => {
        if (!this.analyser || this.muted) {
          if (this.speaking) {
            this.speaking = false;
            this.client.sendVoiceState(this.muted, false);
          }
          return;
        }
        this.analyser.getByteFrequencyData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) sum += buf[i];
        const avg = sum / buf.length;
        const nextSpeaking = avg > 14;
        if (nextSpeaking !== this.speaking) {
          this.speaking = nextSpeaking;
          this.client.sendVoiceState(this.muted, this.speaking);
        }
      }, 160);
    } catch {
      // Optional speaking meter
    }
  }

  private createPeer(peerId: string): RTCPeerConnection {
    const pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
    });
    this.peers.set(peerId, pc);

    if (this.localStream) {
      const stream = this.localStream;
      stream.getTracks().forEach((t) => pc.addTrack(t, stream));
    }

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        this.client.sendWebRtcSignal(peerId, 'ice', ev.candidate.toJSON());
      }
    };

    pc.ontrack = (ev) => {
      let el = this.audioElements.get(peerId);
      if (!el) {
        el = document.createElement('audio');
        el.autoplay = true;
        el.setAttribute('playsinline', 'true');
        el.style.display = 'none';
        document.body.appendChild(el);
        this.audioElements.set(peerId, el);
      }
      el.srcObject = ev.streams[0] ?? new MediaStream([ev.track]);
      void el.play().catch(() => {});
    };

    return pc;
  }

  private async createAndSendOffer(peerId: string, pc: RTCPeerConnection): Promise<void> {
    try {
      const offer = await pc.createOffer({ offerToReceiveAudio: true });
      await pc.setLocalDescription(offer);
      this.client.sendWebRtcSignal(peerId, 'offer', pc.localDescription);
    } catch {
      // Ignore transient signaling errors
    }
  }

  private async handleSignal(
    fromId: string,
    signalType: 'offer' | 'answer' | 'ice',
    payload: unknown
  ): Promise<void> {
    let pc = this.peers.get(fromId);
    if (!pc) {
      pc = this.createPeer(fromId);
    }

    try {
      if (signalType === 'offer') {
        await pc.setRemoteDescription(new RTCSessionDescription(payload as RTCSessionDescriptionInit));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        this.client.sendWebRtcSignal(fromId, 'answer', pc.localDescription);
      } else if (signalType === 'answer') {
        await pc.setRemoteDescription(new RTCSessionDescription(payload as RTCSessionDescriptionInit));
      } else if (signalType === 'ice' && payload) {
        await pc.addIceCandidate(new RTCIceCandidate(payload as RTCIceCandidateInit));
      }
    } catch {
      // Ignore malformed/out-of-order signaling packets
    }
  }

  private closePeer(peerId: string): void {
    const pc = this.peers.get(peerId);
    if (pc) {
      pc.close();
      this.peers.delete(peerId);
    }
    const el = this.audioElements.get(peerId);
    if (el) {
      el.srcObject = null;
      el.remove();
      this.audioElements.delete(peerId);
    }
  }
}
