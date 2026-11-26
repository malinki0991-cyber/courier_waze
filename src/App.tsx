import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHUD } from './components/GameHUD';
import { MainMenu, MenuSubView } from './components/MainMenu';
import { MultiplayerMenu } from './components/MultiplayerMenu';
import {
  MultiplayerOutcomeModal,
  MultiplayerScoreboardModal,
  OutcomeModal,
  PauseModal,
  SquadCommandModal,
  TacticalMapModal,
} from './components/TacticalModals';
import { FrontlineEngine, OperationCompletionStats } from './game/engine';
import { MISSIONS } from './game/missions';
import {
  ConnectionStatus,
  MatchResultBanner,
  MultiplayerClient,
  syncCharacterProfileToServer,
  VoiceChatManager,
} from './game/multiplayer';
import {
  applyOperationOutcome,
  hasStartedCampaign,
  loadSaveProgress,
  OperationOutcomeSummary,
  saveLoadoutOnly,
  savePresetSlot,
  saveSettingsOnly,
  saveSquadConfig,
  writeSaveProgress,
} from './game/storage';
import {
  GameModeId,
  GameSettings,
  HudSnapshot,
  LaunchRequest,
  PlayerLoadout,
  SaveProgress,
  SquadCommandType,
  SquadMemberProfile,
} from './game/types';
import {
  ChatMessagePayload,
  FriendInviteNotification,
  OnlineDirectoryPlayer,
  RoomSnapshot,
} from './shared/multiplayer';

type ActiveOverlay = 'none' | 'command' | 'map' | 'pause' | 'settings';

const CALLSIGN_STORAGE_KEY = 'frontline_mp_callsign_v1';

function loadSavedCallsign(): string {
  try {
    const val = localStorage.getItem(CALLSIGN_STORAGE_KEY)?.trim();
    if (val && val.length >= 2) return val.slice(0, 24);
  } catch {
    // ignore storage failures
  }
  return `Беркут-${Math.floor(10 + Math.random() * 89)}`;
}

export default function App() {
  const [save, setSave] = useState<SaveProgress>(() => loadSaveProgress());
  const [canContinue, setCanContinue] = useState<boolean>(() => hasStartedCampaign());
  const [screen, setScreen] = useState<'menu' | 'playing'>('menu');
  const [menuSubView, setMenuSubView] = useState<MenuSubView>('home');
  const [activeLaunch, setActiveLaunch] = useState<LaunchRequest>(() => {
    const idx = Math.max(0, Math.min(MISSIONS.length - 1, save.lastMissionIndex));
    const m = MISSIONS[idx];
    return {
      mode: 'campaign',
      mapId: m.mapId,
      missionIndex: idx,
      weather: m.weather,
      timeOfDay: m.timeOfDay,
    };
  });
  const [overlay, setOverlay] = useState<ActiveOverlay>('none');
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [outcome, setOutcome] = useState<{
    type: 'complete' | 'failed';
    mode: GameModeId;
    missionIndex: number;
    title: string;
    time?: number;
    kills?: number;
    headshots?: number;
    dronesDestroyed?: number;
    jammersDisabled?: number;
    vehiclesDrivenMeters?: number;
    survivorsRescued?: number;
    reason?: string;
    summary?: OperationOutcomeSummary;
  } | null>(null);

  // Multiplayer state
  const [mpCallsign, setMpCallsign] = useState<string>(() => loadSavedCallsign());
  const [mpStatus, setMpStatus] = useState<ConnectionStatus>('disconnected');
  const [mpPing, setMpPing] = useState<number>(24);
  const [mpPlayerId, setMpPlayerId] = useState<string | null>(null);
  const [mpRoom, setMpRoom] = useState<RoomSnapshot | null>(null);
  const [mpOnlinePlayers, setMpOnlinePlayers] = useState<OnlineDirectoryPlayer[]>([]);
  const [mpLobbyChat, setMpLobbyChat] = useState<ChatMessagePayload[]>([]);
  const [mpIncomingInvite, setMpIncomingInvite] = useState<FriendInviteNotification | null>(null);
  const [mpError, setMpError] = useState<string | null>(null);
  const [mpMatchResult, setMpMatchResult] = useState<MatchResultBanner | null>(null);
  const [mpChatOpen, setMpChatOpen] = useState<boolean>(false);
  const [mpVoiceEnabled, setMpVoiceEnabled] = useState<boolean>(false);
  const [mpVoiceMuted, setMpVoiceMuted] = useState<boolean>(true);

  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<FrontlineEngine | null>(null);
  const overlayRef = useRef<ActiveOverlay>('none');
  const activeLaunchRef = useRef<LaunchRequest>(activeLaunch);
  const mpChatOpenRef = useRef<boolean>(false);
  const mpPlayerIdRef = useRef<string | null>(null);
  const screenRef = useRef<'menu' | 'playing'>('menu');
  const pendingMpMatchRef = useRef<{
    room: RoomSnapshot;
    spawn: { x: number; y: number; z: number; yaw: number };
  } | null>(null);

  const mpClientRef = useRef<MultiplayerClient | null>(null);
  const mpVoiceRef = useRef<VoiceChatManager | null>(null);
  if (!mpClientRef.current) {
    mpClientRef.current = new MultiplayerClient();
  }
  if (!mpVoiceRef.current) {
    mpVoiceRef.current = new VoiceChatManager(mpClientRef.current);
  }

  overlayRef.current = overlay;
  activeLaunchRef.current = activeLaunch;
  mpChatOpenRef.current = mpChatOpen;
  mpPlayerIdRef.current = mpPlayerId;
  screenRef.current = screen;

  // Connect & subscribe to persistent MultiplayerClient
  useEffect(() => {
    const client = mpClientRef.current!;
    const voice = mpVoiceRef.current!;

    const unsub = client.subscribe({
      onStatusChange: (status, ping) => {
        setMpStatus(status);
        setMpPing(ping);
      },
      onWelcome: (pid, online) => {
        setMpPlayerId(pid);
        mpPlayerIdRef.current = pid;
        setMpOnlinePlayers(online);
      },
      onOnlinePlayers: (online) => {
        setMpOnlinePlayers(online);
      },
      onError: (_code, message) => {
        setMpError(message);
      },
      onRoomJoined: (room, yourPlayerId) => {
        setMpPlayerId(yourPlayerId);
        mpPlayerIdRef.current = yourPlayerId;
        setMpRoom(room);
        setMpError(null);
        setMpLobbyChat([]);
        setMpMatchResult(null);
        voice.syncRoomPeers(
          room.players.map((p) => p.id),
          yourPlayerId
        );
      },
      onRoomUpdated: (room) => {
        setMpRoom(room);
        voice.syncRoomPeers(
          room.players.map((p) => p.id),
          mpPlayerIdRef.current
        );
      },
      onRoomLeft: (reason) => {
        voice.stopAll();
        setMpVoiceEnabled(false);
        setMpVoiceMuted(true);
        setMpRoom(null);
        setMpMatchResult(null);
        setMpChatOpen(false);
        if (reason) setMpError(reason);
        if (screenRef.current === 'playing' && pendingMpMatchRef.current === null) {
          setOverlay('none');
          setMenuSubView('online');
          setScreen('menu');
        }
      },
      onMatchStarted: (room, spawn) => {
        setMpRoom(room);
        setMpMatchResult(null);
        setOutcome(null);
        setOverlay('none');
        setMpChatOpen(false);
        const myId = mpPlayerIdRef.current ?? client.getPlayerId() ?? '';
        if (screenRef.current === 'playing' && engineRef.current) {
          pendingMpMatchRef.current = null;
          engineRef.current.startMultiplayerMatch(room, myId, spawn, loadSaveProgress(), client);
        } else {
          pendingMpMatchRef.current = { room, spawn };
          setScreen('playing');
        }
      },
      onMatchEnded: (result) => {
        setMpMatchResult(result);
        setMpRoom(result.room);
        setMpChatOpen(false);
        setOverlay('none');
        engineRef.current?.setPaused(true);
      },
      onChatMessage: (msg) => {
        setMpLobbyChat((prev) => [...prev.slice(-39), msg]);
      },
      onFriendInvite: (invite) => {
        setMpIncomingInvite(invite);
      },
    });

    client.connect(mpCallsign, save.activeLoadout, save.level, save.unlockedItems);

    return () => {
      unsub();
      voice.dispose();
      client.disconnect();
    };
    // Run once on root mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const updateOverlay = useCallback((next: ActiveOverlay) => {
    setOverlay(next);
    engineRef.current?.setPaused(next !== 'none');
  }, []);

  const handleToggleVoice = useCallback(async () => {
    const voice = mpVoiceRef.current;
    if (!voice) return;
    if (!voice.isEnabled()) {
      const res = await voice.enableMic();
      if (!res.ok) {
        setMpError(res.error ?? 'Не удалось включить микрофон');
        return;
      }
      setMpVoiceEnabled(true);
      setMpVoiceMuted(false);
    } else {
      const muted = voice.toggleMute();
      setMpVoiceEnabled(true);
      setMpVoiceMuted(muted);
    }
  }, []);

  const handleCallsignChange = useCallback(
    (next: string) => {
      const cleaned = next.slice(0, 24);
      setMpCallsign(cleaned);
      try {
        localStorage.setItem(CALLSIGN_STORAGE_KEY, cleaned);
      } catch {
        // ignore
      }
      mpClientRef.current?.updateIdentity(
        cleaned || 'Боец',
        save.activeLoadout,
        save.level,
        save.unlockedItems
      );
    },
    [save.activeLoadout, save.level, save.unlockedItems]
  );

  const launchOperation = useCallback((req: LaunchRequest) => {
    const current = loadSaveProgress();
    let nextSave = current;
    if (req.mode === 'campaign') {
      const clamped = Math.max(0, Math.min(MISSIONS.length - 1, req.missionIndex));
      nextSave = {
        ...current,
        lastMissionIndex: clamped,
      };
      writeSaveProgress(nextSave);
      setSave(nextSave);
      setCanContinue(true);
    }

    pendingMpMatchRef.current = null;
    setMpMatchResult(null);
    setActiveLaunch(req);
    activeLaunchRef.current = req;
    setOutcome(null);
    setOverlay('none');
    setScreen('playing');

    if (engineRef.current) {
      engineRef.current.startOperation(req, nextSave);
    }
  }, []);

  const launchMission = useCallback(
    (missionIndex: number) => {
      const clamped = Math.max(0, Math.min(MISSIONS.length - 1, missionIndex));
      const m = MISSIONS[clamped];
      launchOperation({
        mode: 'campaign',
        mapId: m.mapId,
        missionIndex: clamped,
        weather: m.weather,
        timeOfDay: m.timeOfDay,
      });
    },
    [launchOperation]
  );

  // Mount Three.js engine once when entering 'playing' mode
  useEffect(() => {
    if (screen !== 'playing' || !canvasMountRef.current) return;

    const currentSave = loadSaveProgress();
    const engine = new FrontlineEngine(canvasMountRef.current, currentSave.settings, {
      onHudUpdate: (snapshot) => {
        setHud(snapshot);
      },
      onMissionComplete: (stats: OperationCompletionStats) => {
        const summary = applyOperationOutcome({
          won: true,
          mode: stats.mode,
          mapId: stats.mapId,
          missionIndex: stats.missionIndex,
          title: stats.title,
          kills: stats.kills,
          headshots: stats.headshots,
          dronesDestroyed: stats.dronesDestroyed,
          jammersDisabled: stats.jammersDisabled,
          vehiclesDrivenMeters: stats.vehiclesDrivenMeters,
          survivorsRescued: stats.survivorsRescued,
          elapsedSeconds: stats.time,
          xpBonus: stats.xpBonus,
          sideObjectiveDone: stats.sideObjectiveDone,
          choiceMade: stats.choiceMade,
        });
        setSave(summary.updatedSave);
        setCanContinue(true);
        setOutcome({
          type: 'complete',
          mode: stats.mode,
          missionIndex: stats.missionIndex,
          title: stats.title,
          time: stats.time,
          kills: stats.kills,
          headshots: stats.headshots,
          dronesDestroyed: stats.dronesDestroyed,
          jammersDisabled: stats.jammersDisabled,
          vehiclesDrivenMeters: stats.vehiclesDrivenMeters,
          survivorsRescued: stats.survivorsRescued,
          summary,
        });
      },
      onMissionFailed: (reason, partial) => {
        const req = activeLaunchRef.current;
        let summary: OperationOutcomeSummary | undefined;
        if (partial) {
          summary = applyOperationOutcome({
            won: false,
            mode: partial.mode,
            mapId: partial.mapId,
            missionIndex: partial.missionIndex,
            title: partial.title,
            kills: partial.kills,
            headshots: partial.headshots,
            dronesDestroyed: partial.dronesDestroyed,
            jammersDisabled: partial.jammersDisabled,
            vehiclesDrivenMeters: partial.vehiclesDrivenMeters,
            survivorsRescued: partial.survivorsRescued,
            elapsedSeconds: partial.time,
            xpBonus: partial.xpBonus,
            sideObjectiveDone: partial.sideObjectiveDone,
            choiceMade: partial.choiceMade,
          });
          setSave(summary.updatedSave);
          setCanContinue(true);
        }
        setOutcome({
          type: 'failed',
          mode: partial?.mode ?? req.mode,
          missionIndex: partial?.missionIndex ?? req.missionIndex,
          title:
            partial?.title ??
            MISSIONS[req.missionIndex]?.title ??
            'Боевой выход',
          time: partial?.time,
          kills: partial?.kills,
          headshots: partial?.headshots,
          dronesDestroyed: partial?.dronesDestroyed,
          jammersDisabled: partial?.jammersDisabled,
          vehiclesDrivenMeters: partial?.vehiclesDrivenMeters,
          survivorsRescued: partial?.survivorsRescued,
          reason,
          summary,
        });
      },
      onToggleCommandMenu: () => {
        updateOverlay(overlayRef.current === 'command' ? 'none' : 'command');
      },
      onToggleMapMenu: () => {
        updateOverlay(overlayRef.current === 'map' ? 'none' : 'map');
      },
      onTogglePauseMenu: () => {
        if (mpChatOpenRef.current) {
          setMpChatOpen(false);
          engineRef.current?.setInputBlocked(false);
          return;
        }
        if (overlayRef.current === 'settings') {
          updateOverlay('pause');
        } else {
          updateOverlay(overlayRef.current === 'none' ? 'pause' : 'none');
        }
      },
      onToggleChat: () => {
        const next = !mpChatOpenRef.current;
        setMpChatOpen(next);
        engineRef.current?.setInputBlocked(next);
      },
      onToggleVoiceMute: () => {
        void handleToggleVoice();
      },
    });

    engineRef.current = engine;
    if (pendingMpMatchRef.current) {
      const pending = pendingMpMatchRef.current;
      pendingMpMatchRef.current = null;
      const myId = mpPlayerIdRef.current ?? mpClientRef.current?.getPlayerId() ?? '';
      engine.startMultiplayerMatch(
        pending.room,
        myId,
        pending.spawn,
        currentSave,
        mpClientRef.current!
      );
    } else {
      engine.startOperation(activeLaunchRef.current, currentSave);
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
      setHud(null);
    };
    // Mount once per 'playing' session; operation switches use engine.startOperation directly
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen]);

  const handleUpdateSettings = useCallback((nextSettings: GameSettings) => {
    const updated = saveSettingsOnly(nextSettings);
    setSave(updated);
    engineRef.current?.setSettings(nextSettings);
  }, []);

  const handleUpdateLoadout = useCallback(
    (loadout: PlayerLoadout) => {
      const updated = saveLoadoutOnly(loadout);
      setSave(updated);
      mpClientRef.current?.updateIdentity(
        mpCallsign,
        updated.activeLoadout,
        updated.level,
        updated.unlockedItems
      );
      void syncCharacterProfileToServer({
        callsign: mpCallsign,
        level: updated.level,
        unlockedItems: updated.unlockedItems,
        activeLoadout: updated.activeLoadout,
        savedPresets: updated.savedPresets,
      });
    },
    [mpCallsign]
  );

  const handleSavePreset = useCallback(
    (slotIndex: number, loadout: PlayerLoadout) => {
      const updated = savePresetSlot(slotIndex, loadout);
      setSave(updated);
      void syncCharacterProfileToServer({
        callsign: mpCallsign,
        level: updated.level,
        unlockedItems: updated.unlockedItems,
        activeLoadout: updated.activeLoadout,
        savedPresets: updated.savedPresets,
      });
    },
    [mpCallsign]
  );

  const handleUpdateSquad = useCallback(
    (activeIds: string[], roster: SquadMemberProfile[]) => {
      const updated = saveSquadConfig(activeIds, roster);
      setSave(updated);
    },
    []
  );

  const handleSquadCommand = useCallback((cmd: SquadCommandType, point?: { x: number; z: number }) => {
    engineRef.current?.setSquadCommand(cmd, point);
  }, []);

  const handleExitToMenu = useCallback(() => {
    setOutcome(null);
    setOverlay('none');
    setMpChatOpen(false);
    setMenuSubView('home');
    setScreen('menu');
  }, []);

  const handleLeaveServer = useCallback(() => {
    mpVoiceRef.current?.stopAll();
    setMpVoiceEnabled(false);
    setMpVoiceMuted(true);
    mpClientRef.current?.leaveRoom();
    setMpRoom(null);
    setMpMatchResult(null);
    setMpChatOpen(false);
    setOutcome(null);
    setOverlay('none');
    setMenuSubView('online');
    setScreen('menu');
  }, []);

  const handleReturnToLobby = useCallback(() => {
    mpClientRef.current?.returnToLobby();
    setMpMatchResult(null);
    setMpChatOpen(false);
    setOverlay('none');
    setMenuSubView('online');
    setScreen('menu');
  }, []);

  const onlineStatusLabel =
    mpStatus === 'connected'
      ? `Узел активен · ${mpOnlinePlayers.length} в сети · ${mpPing} мс`
      : mpStatus === 'connecting'
      ? 'Подключение к игровому серверу...'
      : 'Серверы, лобби, PvP и кооператив в реальном времени';

  if (screen === 'menu') {
    return (
      <MainMenu
        save={save}
        canContinue={canContinue}
        initialSubView={menuSubView}
        onlineStatusLabel={onlineStatusLabel}
        renderOnlineView={(goHome) => (
          <MultiplayerMenu
            client={mpClientRef.current!}
            voice={mpVoiceRef.current!}
            callsign={mpCallsign}
            loadout={save.activeLoadout}
            room={mpRoom}
            myPlayerId={mpPlayerId}
            connectionStatus={mpStatus}
            pingMs={mpPing}
            onlinePlayers={mpOnlinePlayers}
            lobbyChat={mpLobbyChat}
            incomingInvite={mpIncomingInvite}
            errorBanner={mpError}
            onCallsignChange={handleCallsignChange}
            onDismissError={() => setMpError(null)}
            onDismissInvite={() => setMpIncomingInvite(null)}
            onBackToMainMenu={() => {
              setMenuSubView('home');
              goHome();
            }}
          />
        )}
        onNewGame={() => launchMission(0)}
        onContinue={() => launchMission(save.lastMissionIndex)}
        onStartMission={(idx) => launchMission(idx)}
        onLaunchOperation={launchOperation}
        onUpdateSettings={handleUpdateSettings}
        onUpdateLoadout={handleUpdateLoadout}
        onSavePreset={handleSavePreset}
        onUpdateSquad={handleUpdateSquad}
      />
    );
  }

  const isMpSession = Boolean(hud?.isMultiplayer);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#0b0e0c]">
      {/* Dedicated WebGL container isolated from React HUD state updates */}
      <div ref={canvasMountRef} className="h-full w-full" />

      {/* Tactical HUD */}
      {hud && !outcome && !mpMatchResult && overlay === 'none' && (
        <GameHUD
          hud={hud}
          onLockPointer={() => engineRef.current?.requestPointerLock()}
          onSelectChoice={(choiceId, optionId, label) =>
            engineRef.current?.resolveChoice(choiceId, optionId, label)
          }
          onSelectBuildItem={(type) => engineRef.current?.selectBuildItem(type)}
          onSelectShovelSoil={(soil) => engineRef.current?.selectShovelSoil(soil)}
          onSwitchWeaponSlot={(slot) => engineRef.current?.switchWeaponSlot(slot)}
          onOpenPause={() => updateOverlay('pause')}
          onOpenMap={() => updateOverlay('map')}
          onOpenSquad={() => updateOverlay('command')}
          onTouchMove={(x, y, sprint) => engineRef.current?.setTouchMoveInput(x, y, sprint)}
          onTouchLook={(dx, dy) => engineRef.current?.applyTouchLook(dx, dy)}
          onTouchFire={(pressed) => engineRef.current?.triggerTouchFire(pressed)}
          onTouchAim={(aiming) => engineRef.current?.setTouchAim(aiming)}
          onTouchReload={() => engineRef.current?.triggerTouchReload()}
          onTouchJump={() => engineRef.current?.triggerTouchJump()}
          onTouchAction={(action) => engineRef.current?.triggerTouchAction(action)}
          chatOpen={mpChatOpen}
          chatMessages={mpLobbyChat}
          voiceEnabled={mpVoiceEnabled}
          voiceMuted={mpVoiceMuted}
          onCloseChat={() => {
            setMpChatOpen(false);
            engineRef.current?.setInputBlocked(false);
          }}
          onSendChat={(text, channel) => {
            mpClientRef.current?.sendChat(text, channel);
          }}
          onToggleVoice={() => {
            void handleToggleVoice();
          }}
        />
      )}

      {/* Squad Command Screen / Multiplayer Scoreboard (Tab) */}
      {hud && overlay === 'command' && !outcome && !mpMatchResult && (
        isMpSession ? (
          <MultiplayerScoreboardModal
            hud={hud}
            myPlayerId={mpPlayerId}
            onClose={() => updateOverlay('none')}
          />
        ) : (
          <SquadCommandModal
            hud={hud}
            onCommand={(cmd) => handleSquadCommand(cmd)}
            onClose={() => updateOverlay('none')}
          />
        )
      )}

      {/* Fullscreen Tactical Map (M) */}
      {hud && overlay === 'map' && !outcome && !mpMatchResult && (
        <TacticalMapModal
          hud={hud}
          onSetWaypoint={(wx, wz) => handleSquadCommand('move_to_point', { x: wx, z: wz })}
          onClose={() => updateOverlay('none')}
        />
      )}

      {/* Pause Modal (Esc) */}
      {overlay === 'pause' && !outcome && !mpMatchResult && (
        <PauseModal
          missionTitle={hud?.missionTitle ?? 'FRONTLINE'}
          isMultiplayer={isMpSession}
          onResume={() => updateOverlay('none')}
          onRestart={() => launchOperation(activeLaunch)}
          onResetWorld={() => {
            engineRef.current?.resetPersistentWorld();
            updateOverlay('none');
          }}
          onOpenSettings={() => updateOverlay('settings')}
          onExitToMenu={handleExitToMenu}
          onLeaveServer={handleLeaveServer}
        />
      )}

      {/* In-Game Settings Overlay */}
      {overlay === 'settings' && !outcome && !mpMatchResult && (
        <div className="fixed inset-0 z-50">
          <MainMenu
            save={save}
            canContinue={canContinue}
            initialSubView="settings"
            inGameSettingsOnly
            onNewGame={() => {}}
            onContinue={() => {}}
            onStartMission={() => {}}
            onLaunchOperation={() => {}}
            onUpdateSettings={handleUpdateSettings}
            onUpdateLoadout={handleUpdateLoadout}
            onSavePreset={handleSavePreset}
            onUpdateSquad={handleUpdateSquad}
            onCloseSettingsOnly={() => updateOverlay('pause')}
          />
        </div>
      )}

      {/* Multiplayer Match Result Modal */}
      {mpMatchResult && (
        <MultiplayerOutcomeModal
          result={mpMatchResult}
          myPlayerId={mpPlayerId}
          onReturnToLobby={handleReturnToLobby}
          onLeaveServer={handleLeaveServer}
        />
      )}

      {/* Singleplayer Operation Complete / Failed Modal */}
      {outcome && !mpMatchResult && (
        <OutcomeModal
          outcome={outcome}
          onNextMission={() =>
            launchMission(Math.min(MISSIONS.length - 1, outcome.missionIndex + 1))
          }
          onRetry={() => launchOperation(activeLaunch)}
          onExitToMenu={handleExitToMenu}
        />
      )}
    </div>
  );
}

