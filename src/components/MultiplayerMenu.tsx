import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Crown,
  KeyRound,
  Lock,
  Mic,
  MicOff,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  Shield,
  UserPlus,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import { MAPS_CATALOG, PRIMARY_WEAPONS } from '../game/catalog';
import {
  type ConnectionStatus,
  fetchServerList,
  MultiplayerClient,
  resolveServerInviteCode,
  VoiceChatManager,
} from '../game/multiplayer';
import { MapBiomeId, PlayerLoadout } from '../game/types';
import {
  type ChatMessagePayload,
  type FriendInviteNotification,
  MULTIPLAYER_MODES,
  type MultiplayerModeId,
  type OnlineDirectoryPlayer,
  type RoomSnapshot,
  type ServerListItem,
  type TeamId,
} from '../shared/multiplayer';

interface MultiplayerMenuProps {
  client: MultiplayerClient;
  voice: VoiceChatManager;
  callsign: string;
  loadout: PlayerLoadout;
  room: RoomSnapshot | null;
  myPlayerId: string | null;
  connectionStatus: ConnectionStatus;
  pingMs: number;
  onlinePlayers: OnlineDirectoryPlayer[];
  lobbyChat: ChatMessagePayload[];
  incomingInvite: FriendInviteNotification | null;
  errorBanner: string | null;
  onCallsignChange: (next: string) => void;
  onDismissError: () => void;
  onDismissInvite: () => void;
  onBackToMainMenu: () => void;
}

export const MultiplayerMenu: React.FC<MultiplayerMenuProps> = ({
  client,
  voice,
  callsign,
  loadout,
  room,
  myPlayerId,
  connectionStatus,
  pingMs,
  onlinePlayers,
  lobbyChat,
  incomingInvite,
  errorBanner,
  onCallsignChange,
  onDismissError,
  onDismissInvite,
  onBackToMainMenu,
}) => {
  const [servers, setServers] = useState<ServerListItem[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [modeFilter, setModeFilter] = useState<string>('all');

  // Create Server Modal state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [srvName, setSrvName] = useState(`Операция «${callsign}»`);
  const [srvPassword, setSrvPassword] = useState('');
  const [srvMap, setSrvMap] = useState<MapBiomeId>('forest_frontier');
  const [srvMode, setSrvMode] = useState<MultiplayerModeId>('tdm');
  const [srvMaxPlayers, setSrvMaxPlayers] = useState<number>(10);
  const [srvPublic, setSrvPublic] = useState<boolean>(true);
  const [srvInviteOnly, setSrvInviteOnly] = useState<boolean>(false);

  // Password Join Modal
  const [passwordTarget, setPasswordTarget] = useState<ServerListItem | null>(null);
  const [joinPassword, setJoinPassword] = useState('');
  const [joiningId, setJoiningId] = useState<string | null>(null);

  // Invite code input
  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [codeFeedback, setCodeFeedback] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Chat & Voice in Lobby
  const [chatText, setChatText] = useState('');
  const [voiceMuted, setVoiceMuted] = useState<boolean>(() => voice.isMuted());
  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(() => voice.isEnabled());
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [invitedIds, setInvitedIds] = useState<Set<string>>(new Set());

  const loadServers = useCallback(async () => {
    setLoadingList(true);
    setListError(null);
    try {
      const list = await fetchServerList(searchQuery, modeFilter);
      setServers(list);
    } catch (err) {
      setListError(err instanceof Error ? err.message : 'Ошибка загрузки серверов');
    } finally {
      setLoadingList(false);
    }
  }, [searchQuery, modeFilter]);

  useEffect(() => {
    if (room) return;
    void loadServers();
    const t = window.setInterval(() => {
      void loadServers();
    }, 6000);
    return () => window.clearInterval(t);
  }, [room, loadServers]);

  useEffect(() => {
    if (room) {
      setJoiningId(null);
      setPasswordTarget(null);
      setShowCreateModal(false);
    }
  }, [room]);

  const handleToggleMic = async () => {
    setVoiceError(null);
    if (!voice.isEnabled()) {
      const res = await voice.enableMic();
      if (!res.ok) {
        setVoiceError(res.error ?? 'Не удалось включить микрофон');
        return;
      }
      setVoiceEnabled(true);
      setVoiceMuted(false);
    } else {
      const nextMuted = voice.toggleMute();
      setVoiceMuted(nextMuted);
    }
  };

  const handleCreateServer = (e: React.FormEvent) => {
    e.preventDefault();
    if (connectionStatus !== 'connected') return;
    client.createRoom({
      name: srvName.trim() || `Сервер ${callsign}`,
      password: srvPassword.trim() || undefined,
      mapId: srvMap,
      mode: srvMode,
      maxPlayers: srvMaxPlayers,
      isPublic: srvPublic,
      inviteOnly: srvInviteOnly,
      callsign,
      loadout,
    });
  };

  const handleAttemptJoin = (item: ServerListItem) => {
    if (item.playerCount >= item.maxPlayers) {
      setListError(`Сервер «${item.name}» заполнен (${item.playerCount}/${item.maxPlayers}).`);
      return;
    }
    if (item.hasPassword) {
      setJoinPassword('');
      setPasswordTarget(item);
      return;
    }
    setJoiningId(item.id);
    client.joinRoom(item.id, { callsign, loadout });
  };

  const handleSubmitPasswordJoin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordTarget) return;
    setJoiningId(passwordTarget.id);
    client.joinRoom(passwordTarget.id, {
      password: joinPassword,
      callsign,
      loadout,
    });
  };

  const handleJoinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setCodeFeedback(null);
    const code = inviteCodeInput.trim().toUpperCase();
    if (!code) return;
    try {
      const item = await resolveServerInviteCode(code);
      if (item.playerCount >= item.maxPlayers) {
        setCodeFeedback(`Сервер «${item.name}» заполнен.`);
        return;
      }
      setJoiningId(item.id);
      client.joinRoom(item.id, { inviteCode: code, callsign, loadout });
    } catch (err) {
      setCodeFeedback(err instanceof Error ? err.message : 'Код не найден');
    }
  };

  const handleAcceptInvite = () => {
    if (!incomingInvite) return;
    client.joinRoom(incomingInvite.roomId, {
      inviteCode: incomingInvite.inviteCode,
      callsign,
      loadout,
    });
    onDismissInvite();
  };

  const handleCopyInviteCode = () => {
    if (!room) return;
    void navigator.clipboard?.writeText(room.inviteCode);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = chatText.trim();
    if (!trimmed) return;
    client.sendChat(trimmed, 'all');
    setChatText('');
  };

  const statusText =
    connectionStatus === 'connected'
      ? `В сети · ${pingMs} мс`
      : connectionStatus === 'connecting'
      ? 'Подключение...'
      : connectionStatus === 'reconnecting'
      ? 'Переподключение...'
      : 'Нет связи';

  return (
    <div className="flex h-full w-full max-w-6xl flex-col gap-3 sm:gap-4">
      {/* Top Multiplayer Identity & Connection Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border border-white/15 bg-[#0c120e]/95 px-4 py-3 sm:px-5 sm:py-3.5">
        <div className="flex items-center gap-3 sm:gap-4 min-w-0">
          <button
            onClick={() => {
              if (room) client.leaveRoom();
              onBackToMainMenu();
            }}
            className="flex items-center gap-1.5 border border-white/15 bg-[#121914] px-3 py-2 text-xs font-medium text-[#cfd6cc] hover:border-white/30 hover:text-white transition-colors cursor-pointer shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Штаб</span>
          </button>
          <div className="min-w-0">
            <div className="font-display text-lg sm:text-xl font-bold tracking-wider text-white truncate">
              СЕТЕВОЙ КОМАНДНЫЙ ЦЕНТР
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono-tabular text-[11px] text-[#9aa596]">
              <span className="flex items-center gap-1.5">
                <Wifi
                  className={`h-3.5 w-3.5 ${
                    connectionStatus === 'connected'
                      ? 'text-[#7be495]'
                      : connectionStatus === 'disconnected'
                      ? 'text-[#eb5757]'
                      : 'text-[#d9a441]'
                  }`}
                />
                <span>{statusText}</span>
              </span>
              <span className="text-white/25">·</span>
              <span>Игроков в сети: {onlinePlayers.length}</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3 w-full lg:w-auto">
          <div className="flex items-center gap-2 border border-white/15 bg-[#121914] px-3 py-1.5 flex-1 sm:flex-none">
            <span className="text-[11px] text-[#9aa596] shrink-0">Позывной:</span>
            <input
              type="text"
              maxLength={20}
              value={callsign}
              onChange={(e) => onCallsignChange(e.target.value)}
              disabled={Boolean(room)}
              className="w-full sm:w-32 bg-transparent font-mono-tabular text-xs font-semibold text-white outline-none disabled:text-[#8d9689]"
            />
          </div>

          {!room && (
            <form onSubmit={handleJoinByCode} className="flex items-center gap-1.5 flex-1 sm:flex-none">
              <input
                type="text"
                maxLength={10}
                value={inviteCodeInput}
                onChange={(e) => setInviteCodeInput(e.target.value.toUpperCase())}
                placeholder="КОД КОМНАТЫ"
                className="min-w-0 flex-1 sm:w-32 border border-white/15 bg-[#121914] px-3 py-2 font-mono-tabular text-xs text-white placeholder-[#687366] outline-none focus:border-[#7be495]"
              />
              <button
                type="submit"
                disabled={connectionStatus !== 'connected'}
                className="border border-[#d9a441]/50 bg-[#231d11] px-3 py-2 text-xs font-semibold text-[#f2c94c] hover:bg-[#312817] disabled:opacity-45 cursor-pointer whitespace-nowrap shrink-0"
              >
                По коду
              </button>
            </form>
          )}
        </div>
      </div>

      {/* Error / Code / Invite Banners */}
      {(errorBanner || listError || codeFeedback || voiceError) && (
        <div className="flex items-center justify-between border border-red-500/45 bg-[#2a1212]/95 px-4 py-2.5 text-xs text-red-200">
          <span>{errorBanner || listError || codeFeedback || voiceError}</span>
          <button
            onClick={() => {
              onDismissError();
              setListError(null);
              setCodeFeedback(null);
              setVoiceError(null);
            }}
            className="ml-4 text-red-200 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {incomingInvite && !room && (
        <div className="flex flex-wrap items-center justify-between gap-3 border border-[#7be495]/55 bg-[#132217]/95 px-4 py-3 text-xs">
          <div>
            <span className="font-semibold text-[#7be495]">
              Приглашение от {incomingInvite.fromCallsign}:{' '}
            </span>
            <span className="text-white">
              сервер «{incomingInvite.roomName}» ·{' '}
              {MAPS_CATALOG.find((m) => m.id === incomingInvite.mapId)?.name ?? incomingInvite.mapId}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleAcceptInvite}
              className="bg-[#436541] px-3.5 py-1.5 font-semibold text-white hover:bg-[#527a4f] cursor-pointer"
            >
              Присоединиться
            </button>
            <button
              onClick={onDismissInvite}
              className="border border-white/15 px-3 py-1.5 text-[#cfd6cc] hover:bg-white/10 cursor-pointer"
            >
              Скрыть
            </button>
          </div>
        </div>
      )}

      {/* VIEW A: SERVER BROWSER */}
      {!room && (
        <div className="flex flex-1 min-h-0 flex-col gap-4 border border-white/15 bg-[#0c120e]/95 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <div className="relative flex-1 sm:flex-none">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#7f8a7d]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Поиск по названию или хосту..."
                  className="w-full sm:w-56 border border-white/15 bg-[#121914] py-2 pl-8 pr-3 text-xs text-white placeholder-[#6d786b] outline-none focus:border-[#7be495]"
                />
              </div>

              <select
                value={modeFilter}
                onChange={(e) => setModeFilter(e.target.value)}
                className="border border-white/15 bg-[#121914] px-3 py-2 text-xs text-white outline-none focus:border-[#7be495]"
              >
                <option value="all">Все режимы</option>
                {MULTIPLAYER_MODES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.shortLabel}
                  </option>
                ))}
              </select>

              <button
                onClick={() => void loadServers()}
                disabled={loadingList}
                className="flex items-center gap-1.5 border border-white/15 bg-[#121914] px-3 py-2 text-xs text-[#cfd6cc] hover:border-white/30 hover:text-white cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingList ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Обновить</span>
              </button>
            </div>

            <button
              onClick={() => setShowCreateModal(true)}
              disabled={connectionStatus !== 'connected'}
              className="flex w-full sm:w-auto items-center justify-center gap-2 bg-[#436541] border border-[#7be495]/50 px-5 py-2.5 text-xs font-semibold tracking-wider text-white hover:bg-[#527a4f] disabled:opacity-45 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              <span>СОЗДАТЬ СЕРВЕР</span>
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto">
            {servers.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <Shield className="h-10 w-10 text-[#3c4a3f]" />
                <div className="mt-3 text-sm font-semibold text-white">
                  Активных открытых серверов пока нет
                </div>
                <p className="mt-1 max-w-md text-xs text-[#9aa596]">
                  Создайте собственный сервер, выберите любую из 11 карт и пригласите друзей по коду
                  комнаты.
                </p>
                <button
                  onClick={() => setShowCreateModal(true)}
                  disabled={connectionStatus !== 'connected'}
                  className="mt-4 flex items-center gap-2 bg-[#436541] border border-[#7be495]/45 px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#527a4f] cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span>Создать первый сервер</span>
                </button>
              </div>
            ) : (
              <>
                {/* Desktop Table View */}
                <div className="hidden md:block">
                  <div className="grid grid-cols-12 border-b border-white/10 pb-2 text-[11px] font-semibold tracking-wider text-[#8d9689] px-3">
                    <div className="col-span-3">СЕРВЕР</div>
                    <div className="col-span-2">СОЗДАТЕЛЬ</div>
                    <div className="col-span-2">КАРТА</div>
                    <div className="col-span-2">РЕЖИМ</div>
                    <div className="col-span-1 text-center">ИГРОКИ</div>
                    <div className="col-span-2 text-right">СТАТУС / ВХОД</div>
                  </div>
                  <div className="divide-y divide-white/8">
                    {servers.map((srv) => {
                      const mapMeta = MAPS_CATALOG.find((m) => m.id === srv.mapId);
                      const modeMeta = MULTIPLAYER_MODES.find((m) => m.id === srv.mode);
                      const full = srv.playerCount >= srv.maxPlayers;
                      return (
                        <div
                          key={srv.id}
                          className="grid grid-cols-12 items-center px-3 py-3 text-xs hover:bg-[#141c17] transition-colors"
                        >
                          <div className="col-span-3 pr-2">
                            <div className="flex items-center gap-1.5 font-semibold text-white truncate">
                              {srv.hasPassword && <Lock className="h-3.5 w-3.5 shrink-0 text-[#d9a441]" />}
                              <span className="truncate">{srv.name}</span>
                            </div>
                            <div className="text-[10px] text-[#8d9689]">
                              {srv.inviteOnly
                                ? 'По приглашению'
                                : srv.hasPassword
                                ? 'Закрытый (пароль)'
                                : 'Открытый'}
                            </div>
                          </div>
                          <div className="col-span-2 text-[#cfd6cc] truncate">{srv.hostName}</div>
                          <div className="col-span-2 text-[#cfd6cc] truncate">
                            {mapMeta?.name ?? srv.mapId}
                          </div>
                          <div className="col-span-2 text-[#d9a441] truncate">
                            {modeMeta?.shortLabel ?? srv.mode}
                          </div>
                          <div className="col-span-1 text-center font-mono-tabular font-semibold text-white">
                            {srv.playerCount}/{srv.maxPlayers}
                          </div>
                          <div className="col-span-2 flex items-center justify-end gap-2">
                            <span
                              className={`font-mono-tabular text-[11px] ${
                                srv.status === 'in_game' ? 'text-[#f2c94c]' : 'text-[#7be495]'
                              }`}
                            >
                              {srv.status === 'in_game' ? 'В бою' : 'Лобби'}
                            </span>
                            <button
                              onClick={() => handleAttemptJoin(srv)}
                              disabled={full || joiningId === srv.id || connectionStatus !== 'connected'}
                              className={`px-3 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                                full
                                  ? 'border border-white/10 bg-[#171c19] text-[#6d766b] cursor-not-allowed'
                                  : 'bg-[#436541] text-white hover:bg-[#527a4f] cursor-pointer'
                              }`}
                            >
                              {joiningId === srv.id ? 'Вход...' : full ? 'Заполнен' : 'ВОЙТИ'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Mobile Card List View */}
                <div className="flex flex-col gap-2.5 md:hidden">
                  {servers.map((srv) => {
                    const mapMeta = MAPS_CATALOG.find((m) => m.id === srv.mapId);
                    const modeMeta = MULTIPLAYER_MODES.find((m) => m.id === srv.mode);
                    const full = srv.playerCount >= srv.maxPlayers;
                    return (
                      <div
                        key={srv.id}
                        className="flex flex-col gap-2 border border-white/12 bg-[#121914] p-3.5 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 font-semibold text-white">
                              {srv.hasPassword && <Lock className="h-3.5 w-3.5 shrink-0 text-[#d9a441]" />}
                              <span className="truncate">{srv.name}</span>
                            </div>
                            <div className="text-[11px] text-[#8d9689]">
                              Хост: {srv.hostName} · {mapMeta?.name ?? srv.mapId}
                            </div>
                          </div>
                          <span
                            className={`font-mono-tabular text-[11px] shrink-0 ${
                              srv.status === 'in_game' ? 'text-[#f2c94c]' : 'text-[#7be495]'
                            }`}
                          >
                            {srv.status === 'in_game' ? 'В бою' : 'Лобби'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between border-t border-white/8 pt-2">
                          <div className="font-mono-tabular text-[11px] text-[#d9a441]">
                            {modeMeta?.shortLabel ?? srv.mode} ·{' '}
                            <span className="text-white">
                              {srv.playerCount}/{srv.maxPlayers}
                            </span>
                          </div>
                          <button
                            onClick={() => handleAttemptJoin(srv)}
                            disabled={full || joiningId === srv.id || connectionStatus !== 'connected'}
                            className={`px-3.5 py-1.5 text-[11px] font-semibold ${
                              full
                                ? 'border border-white/10 bg-[#171c19] text-[#6d766b] cursor-not-allowed'
                                : 'bg-[#436541] text-white hover:bg-[#527a4f] cursor-pointer'
                            }`}
                          >
                            {joiningId === srv.id ? 'Вход...' : full ? 'Заполнен' : 'ПОДКЛЮЧИТЬСЯ'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* VIEW B: PRE-GAME TEAM SELECTION & LOBBY */}
      {room && (
        <div className="grid flex-1 grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left 7 cols: Room Header, Team Selection & Roster */}
          <div className="flex flex-col justify-between border border-white/15 bg-[#0c120e]/95 p-4 sm:p-5 lg:col-span-7">
            <div>
              {(() => {
                const mapMeta = MAPS_CATALOG.find((m) => m.id === room.mapId);
                const modeMeta = MULTIPLAYER_MODES.find((m) => m.id === room.mode);
                const isHost = room.hostId === myPlayerId;
                const me = room.players.find((p) => p.id === myPlayerId);
                const alphaPlayers = room.players.filter((p) => p.team === 'alpha');
                const bravoPlayers = room.players.filter((p) => p.team === 'bravo');

                const renderPlayerRow = (p: (typeof room.players)[number]) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between border border-white/10 bg-[#121914] px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`h-2.5 w-2.5 shrink-0 ${
                          modeMeta?.teamBased
                            ? p.team === 'alpha'
                              ? 'bg-[#6fcf97]'
                              : 'bg-[#eb5757]'
                            : 'bg-[#56ccf2]'
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 font-semibold text-white">
                          <span className="truncate">{p.callsign}</span>
                          {p.isHost && <Crown className="h-3.5 w-3.5 shrink-0 text-[#f2c94c]" />}
                          {p.id === myPlayerId && (
                            <span className="text-[10px] text-[#7be495]">(Вы)</span>
                          )}
                          {p.voiceSpeaking && <Mic className="h-3 w-3 shrink-0 text-[#7be495]" />}
                        </div>
                        <div className="text-[10px] text-[#8d9689] truncate">
                          {PRIMARY_WEAPONS[p.loadout.primary].name}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 font-mono-tabular shrink-0">
                      <span className="text-[11px] text-[#8d9689]">{p.ping} мс</span>
                      <span
                        className={`text-[11px] font-semibold ${
                          !p.connected
                            ? 'text-[#eb5757]'
                            : p.ready
                            ? 'text-[#7be495]'
                            : 'text-[#d9a441]'
                        }`}
                      >
                        {!p.connected ? 'Связь...' : p.ready ? 'ГОТОВ' : 'Ожидание'}
                      </span>
                      {isHost && p.id !== myPlayerId && (
                        <button
                          onClick={() => client.kickPlayer(p.id)}
                          title="Исключить"
                          className="border border-red-500/35 px-2 py-0.5 text-[10px] text-red-200 hover:bg-red-950/50 cursor-pointer"
                        >
                          Кик
                        </button>
                      )}
                    </div>
                  </div>
                );

                return (
                  <>
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-4">
                      <div>
                        <div className="font-mono-tabular text-xs text-[#d9a441]">
                          {modeMeta?.name ?? room.mode} ·{' '}
                          {room.status === 'in_game' ? 'ИДЁТ МАТЧ' : 'ПОДГОТОВКА В ЛОББИ'}
                        </div>
                        <h2 className="mt-0.5 font-display text-2xl sm:text-3xl font-bold text-white">
                          {room.name}
                        </h2>
                        <div className="mt-1 text-xs text-[#9aa596]">
                          Карта: <span className="text-white">{mapMeta?.name ?? room.mapId}</span> ·{' '}
                          {mapMeta?.subtitle} · Игроков: {room.players.length}/{room.maxPlayers}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <div className="border border-[#d9a441]/45 bg-[#1b170e] px-3 py-1.5 font-mono-tabular text-xs">
                          <span className="text-[#9aa596]">Код: </span>
                          <span className="font-bold text-[#f2c94c]">{room.inviteCode}</span>
                        </div>
                        <button
                          onClick={handleCopyInviteCode}
                          className="flex items-center gap-1.5 border border-white/15 bg-[#121914] px-3 py-1.5 text-xs text-white hover:bg-[#1e2721] cursor-pointer"
                        >
                          {copiedCode ? (
                            <Check className="h-3.5 w-3.5 text-[#7be495]" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          <span>{copiedCode ? 'Скопировано' : 'Копировать'}</span>
                        </button>
                      </div>
                    </div>

                    {/* Team Selector & Ready / Voice Controls */}
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => void handleToggleMic()}
                          className={`flex items-center gap-1.5 border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                            voiceEnabled && !voiceMuted
                              ? 'border-[#7be495]/65 bg-[#18291d] text-[#7be495]'
                              : 'border-white/15 bg-[#121914] text-[#cfd6cc]'
                          }`}
                        >
                          {voiceEnabled && !voiceMuted ? (
                            <Mic className="h-3.5 w-3.5" />
                          ) : (
                            <MicOff className="h-3.5 w-3.5" />
                          )}
                          <span>
                            {!voiceEnabled
                              ? 'Вкл. микрофон'
                              : voiceMuted
                              ? 'Микрофон выкл.'
                              : 'Голос активен'}
                          </span>
                        </button>

                        <button
                          onClick={() => client.setReady(!me?.ready)}
                          className={`border px-4 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                            me?.ready
                              ? 'border-[#7be495] bg-[#203828] text-white'
                              : 'border-[#d9a441]/60 bg-[#272011] text-[#f2c94c]'
                          }`}
                        >
                          {me?.ready ? 'Готов к бою' : 'Подтвердить готовность'}
                        </button>
                      </div>

                      <span className="font-mono-tabular text-xs text-[#9aa596]">
                        Готовы: {room.players.filter((p) => p.ready).length}/{room.players.length}
                      </span>
                    </div>

                    {/* Team Columns OR Single Roster */}
                    {modeMeta?.teamBased ? (
                      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                        {(
                          [
                            ['alpha', 'ОТРЯД «АЛЬФА»', alphaPlayers, true],
                            ['bravo', 'ОТРЯД «БРАВО»', bravoPlayers, false],
                          ] as [TeamId, string, typeof room.players, boolean][]
                        ).map(([tm, label, teamPlayers, isAlpha]) => {
                          const isMine = me?.team === tm;
                          return (
                            <div
                              key={tm}
                              className={`flex flex-col border p-3 ${
                                isMine
                                  ? isAlpha
                                    ? 'border-[#7be495]/65 bg-[#111e16]'
                                    : 'border-[#eb5757]/65 bg-[#1f1212]'
                                  : 'border-white/10 bg-[#101612]'
                              }`}
                            >
                              <div className="mb-2.5 flex items-center justify-between border-b border-white/10 pb-2">
                                <div className="flex items-center gap-2">
                                  <span
                                    className={`font-display text-base font-bold tracking-wide ${
                                      isAlpha ? 'text-[#7be495]' : 'text-[#eb5757]'
                                    }`}
                                  >
                                    {label}
                                  </span>
                                  <span className="font-mono-tabular text-xs text-[#8d9689]">
                                    ({teamPlayers.length})
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => client.setTeam(tm)}
                                  disabled={isMine}
                                  className={`border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                    isMine
                                      ? isAlpha
                                        ? 'border-[#7be495]/50 bg-[#1a2e20] text-[#7be495] cursor-default'
                                        : 'border-[#eb5757]/50 bg-[#2d1717] text-[#ffb8b8] cursor-default'
                                      : 'border-white/15 bg-[#151c17] text-white hover:border-white/35 cursor-pointer'
                                  }`}
                                >
                                  {isMine ? 'Ваша команда' : 'Выбрать'}
                                </button>
                              </div>
                              <div className="flex max-h-52 flex-col gap-1.5 overflow-y-auto pr-0.5">
                                {teamPlayers.length === 0 ? (
                                  <div className="py-4 text-center text-[11px] text-[#7f8a7d]">
                                    Нет игроков в отряде
                                  </div>
                                ) : (
                                  teamPlayers.map(renderPlayerRow)
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="mt-4">
                        <div className="mb-2 flex items-center justify-between text-xs text-[#9aa596]">
                          <span className="flex items-center gap-1.5 font-semibold text-white">
                            <Users className="h-4 w-4 text-[#7be495]" />
                            БОЙЦЫ В КОМНАТЕ ({room.players.length}/{room.maxPlayers})
                          </span>
                          <span className="text-[11px] text-[#8d9689]">{modeMeta?.description}</span>
                        </div>
                        <div className="flex max-h-60 flex-col gap-1.5 overflow-y-auto pr-1">
                          {room.players.map(renderPlayerRow)}
                        </div>
                      </div>
                    )}

                    {/* Footer Host / Leave Actions */}
                    <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
                      <button
                        onClick={() => {
                          voice.stopAll();
                          setVoiceEnabled(false);
                          client.leaveRoom();
                        }}
                        className="border border-red-500/35 bg-[#241313] px-4 py-2.5 text-xs font-medium text-red-200 hover:bg-[#331a1a] cursor-pointer"
                      >
                        Покинуть сервер
                      </button>

                      {isHost ? (
                        <button
                          onClick={() => client.startMatch()}
                          className="flex items-center gap-2 bg-[#436541] border border-[#7be495]/50 px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#527a4f] transition-colors cursor-pointer"
                        >
                          <Play className="h-4 w-4" />
                          <span>НАЧАТЬ МАТЧ</span>
                        </button>
                      ) : (
                        <div className="text-xs text-[#9aa596]">
                          Ожидание запуска матча командиром ({room.hostName})...
                        </div>
                      )}
                    </div>
                  </>
                );
              })()}
            </div>
          </div>

          {/* Right 5 cols: Invite Friends + Lobby Chat */}
          <div className="flex flex-col gap-4 lg:col-span-5">
            {/* Invite Online Friends */}
            <div className="border border-white/15 bg-[#0c120e]/95 p-4">
              <div className="mb-2 flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-white">
                  <UserPlus className="h-4 w-4 text-[#d9a441]" />
                  ПРИГЛАСИТЬ ДРУЗЕЙ ОНЛАЙН
                </span>
                <span className="font-mono-tabular text-[11px] text-[#8d9689]">
                  В сети: {onlinePlayers.filter((op) => op.id !== myPlayerId).length}
                </span>
              </div>
              <div className="flex max-h-32 flex-col gap-1.5 overflow-y-auto pr-1">
                {onlinePlayers.filter((op) => op.id !== myPlayerId).length === 0 ? (
                  <div className="py-3 text-xs text-[#8d9689]">
                    Других игроков в сети сейчас нет — отправьте другу код комнаты{' '}
                    <span className="font-mono-tabular text-[#f2c94c]">{room.inviteCode}</span>.
                  </div>
                ) : (
                  onlinePlayers
                    .filter((op) => op.id !== myPlayerId)
                    .map((op) => {
                      const alreadyInRoom = room.players.some((rp) => rp.id === op.id);
                      const wasInvited = invitedIds.has(op.id);
                      return (
                        <div
                          key={op.id}
                          className="flex items-center justify-between border border-white/8 bg-[#121814] px-3 py-1.5 text-xs"
                        >
                          <span className="text-white truncate pr-2">{op.callsign}</span>
                          {alreadyInRoom ? (
                            <span className="text-[11px] text-[#7be495] shrink-0">В комнате</span>
                          ) : (
                            <button
                              onClick={() => {
                                client.sendFriendInvite(op.id);
                                setInvitedIds((prev) => new Set(prev).add(op.id));
                              }}
                              disabled={wasInvited}
                              className="border border-[#d9a441]/45 bg-[#241e12] px-2.5 py-1 text-[11px] text-[#f2c94c] hover:bg-[#322918] disabled:opacity-50 cursor-pointer shrink-0"
                            >
                              {wasInvited ? 'Отправлено' : 'Пригласить'}
                            </button>
                          )}
                        </div>
                      );
                    })
                )}
              </div>
            </div>

            {/* Lobby Chat */}
            <div className="flex flex-1 flex-col justify-between border border-white/15 bg-[#0c120e]/95 p-4">
              <div>
                <div className="mb-2 border-b border-white/10 pb-2 text-xs font-semibold text-white">
                  КАНАЛ СВЯЗИ ЛОББИ
                </div>
                <div className="flex h-44 sm:h-48 flex-col gap-1.5 overflow-y-auto pr-1 text-xs">
                  {lobbyChat.length === 0 && (
                    <div className="text-[#7f8a7d]">
                      Сообщений пока нет. Обсудите тактику с командой.
                    </div>
                  )}
                  {lobbyChat.map((m) => (
                    <div key={m.id} className="leading-snug">
                      <span
                        className={`font-semibold ${
                          m.senderId === 'system'
                            ? 'text-[#d9a441]'
                            : m.team === 'alpha'
                            ? 'text-[#7be495]'
                            : 'text-[#eb5757]'
                        }`}
                      >
                        {m.senderCallsign}:{' '}
                      </span>
                      <span className="text-[#dce2da]">{m.text}</span>
                    </div>
                  ))}
                </div>
              </div>

              <form onSubmit={handleSendChat} className="mt-3 flex gap-2">
                <input
                  type="text"
                  maxLength={220}
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                  placeholder="Написать в чат лобби..."
                  className="min-w-0 flex-1 border border-white/15 bg-[#121914] px-3 py-2 text-xs text-white placeholder-[#687366] outline-none focus:border-[#7be495]"
                />
                <button
                  type="submit"
                  className="flex items-center gap-1 bg-[#436541] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#527a4f] cursor-pointer shrink-0"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* CREATE SERVER MODAL */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/84 p-3 sm:p-4">
          <form
            onSubmit={handleCreateServer}
            className="w-full max-w-2xl max-h-[92vh] overflow-y-auto border border-white/20 bg-[#0d120f] p-5 sm:p-6 text-[#e5e8e3]"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="font-display text-2xl font-bold tracking-wide text-white">
                СОЗДАНИЕ СЕРВЕРА
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="border border-white/15 p-1.5 text-[#9aa596] hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs text-[#9aa596] mb-1">Название сервера</label>
                <input
                  type="text"
                  required
                  maxLength={42}
                  value={srvName}
                  onChange={(e) => setSrvName(e.target.value)}
                  className="w-full border border-white/15 bg-[#131915] px-3 py-2 text-xs text-white outline-none focus:border-[#7be495]"
                />
              </div>

              <div>
                <label className="block text-xs text-[#9aa596] mb-1">Пароль (необязательно)</label>
                <input
                  type="password"
                  maxLength={64}
                  value={srvPassword}
                  onChange={(e) => setSrvPassword(e.target.value)}
                  placeholder="Без пароля"
                  className="w-full border border-white/15 bg-[#131915] px-3 py-2 text-xs text-white placeholder-[#667064] outline-none focus:border-[#7be495]"
                />
              </div>

              <div>
                <label className="block text-xs text-[#9aa596] mb-1">Карта (11 локаций)</label>
                <select
                  value={srvMap}
                  onChange={(e) => setSrvMap(e.target.value as MapBiomeId)}
                  className="w-full border border-white/15 bg-[#131915] px-3 py-2 text-xs text-white outline-none focus:border-[#7be495]"
                >
                  {MAPS_CATALOG.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} — {m.subtitle}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs text-[#9aa596] mb-1">Игровой режим</label>
                <select
                  value={srvMode}
                  onChange={(e) => setSrvMode(e.target.value as MultiplayerModeId)}
                  className="w-full border border-white/15 bg-[#131915] px-3 py-2 text-xs text-white outline-none focus:border-[#7be495]"
                >
                  {MULTIPLAYER_MODES.map((gm) => (
                    <option key={gm.id} value={gm.id}>
                      {gm.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="mt-4">
              <label className="block text-xs text-[#9aa596] mb-1.5">
                Максимум игроков: <span className="font-mono-tabular text-white">{srvMaxPlayers}</span>
              </label>
              <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
                {[2, 4, 6, 8, 10, 12, 16].map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => setSrvMaxPlayers(cnt)}
                    className={`border py-1.5 font-mono-tabular text-xs cursor-pointer ${
                      srvMaxPlayers === cnt
                        ? 'border-[#7be495] bg-[#1a291f] text-white'
                        : 'border-white/12 bg-[#141a16] text-[#9aa596]'
                    }`}
                  >
                    {cnt}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setSrvPublic((p) => !p)}
                className={`border p-3 text-left text-xs cursor-pointer ${
                  srvPublic
                    ? 'border-[#7be495]/60 bg-[#17241b] text-white'
                    : 'border-white/15 bg-[#141a16] text-[#cfd6cc]'
                }`}
              >
                <div className="font-semibold">
                  {srvPublic
                    ? 'Открытый сервер (виден в списке)'
                    : 'Закрытый сервер (скрыт из общего списка)'}
                </div>
                <div className="mt-0.5 text-[11px] text-[#9aa596]">
                  Нажмите, чтобы переключить видимость комнаты
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSrvInviteOnly((p) => !p)}
                className={`border p-3 text-left text-xs cursor-pointer ${
                  srvInviteOnly
                    ? 'border-[#d9a441]/60 bg-[#231d11] text-white'
                    : 'border-white/15 bg-[#141a16] text-[#cfd6cc]'
                }`}
              >
                <div className="font-semibold">
                  {srvInviteOnly
                    ? 'Доступ: только по приглашению'
                    : 'Доступ: свободный вход / по паролю'}
                </div>
                <div className="mt-0.5 text-[11px] text-[#9aa596]">
                  Вход только по коду комнаты или прямому инвайту
                </div>
              </button>
            </div>

            <div className="mt-6 flex items-center justify-end gap-3 border-t border-white/10 pt-4">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="border border-white/15 px-4 py-2.5 text-xs text-[#cfd6cc] hover:bg-white/10 cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="submit"
                className="bg-[#436541] border border-[#7be495]/50 px-6 py-2.5 text-xs font-semibold text-white hover:bg-[#527a4f] cursor-pointer"
              >
                СОЗДАТЬ
              </button>
            </div>
          </form>
        </div>
      )}

      {/* PASSWORD MODAL */}
      {passwordTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/84 p-4">
          <form
            onSubmit={handleSubmitPasswordJoin}
            className="w-full max-w-sm border border-white/20 bg-[#0d120f] p-6 text-[#e5e8e3]"
          >
            <div className="flex items-center gap-2 text-[#d9a441]">
              <KeyRound className="h-4 w-4" />
              <span className="text-xs font-semibold">ЗАКРЫТЫЙ СЕРВЕР</span>
            </div>
            <h3 className="mt-1 font-display text-xl font-bold text-white">{passwordTarget.name}</h3>
            <p className="mt-1 text-xs text-[#9aa596]">Введите пароль для входа на сервер.</p>

            <input
              type="password"
              autoFocus
              required
              value={joinPassword}
              onChange={(e) => setJoinPassword(e.target.value)}
              placeholder="Пароль сервера"
              className="mt-4 w-full border border-white/15 bg-[#131915] px-3 py-2.5 text-xs text-white outline-none focus:border-[#7be495]"
            />

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPasswordTarget(null)}
                className="border border-white/15 px-4 py-2 text-xs text-[#cfd6cc] hover:bg-white/10 cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="submit"
                className="bg-[#436541] px-5 py-2 text-xs font-semibold text-white hover:bg-[#527a4f] cursor-pointer"
              >
                Подключиться
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
