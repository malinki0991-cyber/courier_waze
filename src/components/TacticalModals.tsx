import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Award,
  Crown,
  Home,
  LogOut,
  MapPin,
  Mic,
  MicOff,
  Play,
  RotateCcw,
  Shield,
  Users,
  X,
} from 'lucide-react';
import { ACHIEVEMENTS_CATALOG, GAME_MODES } from '../game/catalog';
import { MISSIONS } from '../game/missions';
import { MatchResultBanner } from '../game/multiplayer';
import { OperationOutcomeSummary } from '../game/storage';
import { GameModeId, HudSnapshot, SquadCommandType } from '../game/types';
import { MULTIPLAYER_MODES } from '../shared/multiplayer';
import { MinimapCanvas } from './MinimapCanvas';

interface SquadCommandModalProps {
  hud: HudSnapshot;
  onCommand: (cmd: SquadCommandType) => void;
  onClose: () => void;
}

const COMMANDS: { id: SquadCommandType; key: string; title: string; desc: string }[] = [
  {
    id: 'follow',
    key: 'F1',
    title: 'Следовать за мной',
    desc: 'Отряд движется в боевом построении за игроком.',
  },
  {
    id: 'hold',
    key: 'F2',
    title: 'Остановиться и держать сектор',
    desc: 'Занять ближайшие укрытия и прикрывать подходы.',
  },
  {
    id: 'regroup',
    key: 'F3',
    title: 'Собраться вместе',
    desc: 'Плотный сбор всех бойцов в радиусе 3 метров от вас.',
  },
  {
    id: 'move_to_point',
    key: 'F4',
    title: 'Перейти к указанной точке',
    desc: 'Выдвинуться к точке в направлении вашего взгляда.',
  },
  {
    id: 'report',
    key: 'F5',
    title: 'Доложить обстановку',
    desc: 'Запросить состояние отряда и сводку по угрозам по рации.',
  },
  {
    id: 'return_to_player',
    key: 'F6',
    title: 'Вернуться к игроку',
    desc: 'Срочный отход к позиции командира с ускорением.',
  },
];

export const SquadCommandModal: React.FC<SquadCommandModalProps> = ({
  hud,
  onCommand,
  onClose,
}) => {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/80 p-3 sm:p-6">
      <div className="relative w-full max-w-4xl max-h-[92vh] overflow-y-auto border border-white/15 bg-[#0c120e] p-4 sm:p-6 text-[#e6ebe4]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <Users className="h-5 w-5 text-[#7be495] shrink-0" />
            <div>
              <h2 className="font-display text-xl sm:text-2xl font-bold tracking-wide text-white">
                КОМАНДОВАНИЕ ОТРЯДОМ
              </h2>
              <p className="text-xs text-[#9aa596]">
                Выберите тактический приказ или используйте горячие клавиши F1–F6
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="flex items-center gap-1.5 border border-white/15 bg-[#121914] px-3 py-1.5 text-xs hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
            <span>Закрыть [Tab]</span>
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-2">
          <div className="flex flex-col gap-2">
            <div className="text-xs font-semibold tracking-wider text-[#9aa596]">
              ТАКТИЧЕСКИЕ ПРИКАЗЫ
            </div>
            {COMMANDS.map((c) => {
              const active = hud.squadCommand === c.id;
              return (
                <button
                  key={c.id}
                  onClick={() => {
                    onCommand(c.id);
                    onClose();
                  }}
                  className={`flex items-start justify-between border p-3 text-left transition-colors cursor-pointer ${
                    active
                      ? 'border-[#7be495]/60 bg-[#17261c]'
                      : 'border-white/10 bg-[#121914] hover:border-white/25 hover:bg-[#18211b]'
                  }`}
                >
                  <div>
                    <div className="text-sm font-semibold text-white">{c.title}</div>
                    <div className="mt-0.5 text-xs text-[#9aa596]">{c.desc}</div>
                  </div>
                  <span className="ml-3 shrink-0 border border-white/15 px-2 py-0.5 font-mono-tabular text-xs text-[#d9a441]">
                    {c.key}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col gap-2.5">
            <div className="text-xs font-semibold tracking-wider text-[#9aa596]">
              ЛИЧНЫЙ СОСТАВ ГРУППЫ
            </div>
            {hud.squad.map((m) => (
              <div key={m.id} className="border border-white/10 bg-[#121914] p-3">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-sm font-semibold text-white">{m.callsign}</span>
                    <span className="ml-2 text-xs text-[#9aa596]">
                      · {m.role} · Ур. {m.level}
                    </span>
                  </div>
                  <span className="font-mono-tabular text-xs text-[#adb5a9]">
                    {m.distanceToPlayer} м
                  </span>
                </div>
                <div className="mt-2 flex items-center gap-3">
                  <div className="h-1.5 flex-1 bg-white/10">
                    <div
                      className="h-full"
                      style={{
                        width: `${Math.max(0, Math.min(100, (m.hp / m.maxHp) * 100))}%`,
                        backgroundColor: m.state === 'DOWNED' ? '#eb5757' : '#6fcf97',
                      }}
                    />
                  </div>
                  <span className="font-mono-tabular text-xs text-white">
                    {m.state === 'DOWNED' ? `Вне строя (${m.downedTimer}с)` : `${m.hp} HP`}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

interface TacticalMapModalProps {
  hud: HudSnapshot;
  onSetWaypoint: (x: number, z: number) => void;
  onClose: () => void;
}

export const TacticalMapModal: React.FC<TacticalMapModalProps> = ({
  hud,
  onSetWaypoint,
  onClose,
}) => {
  const [mapSize, setMapSize] = useState(() =>
    typeof window !== 'undefined'
      ? Math.max(260, Math.min(520, window.innerWidth - 56, window.innerHeight - 160))
      : 520
  );

  useEffect(() => {
    const onResize = () => {
      setMapSize(Math.max(260, Math.min(520, window.innerWidth - 56, window.innerHeight - 160)));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/84 p-3 sm:p-6">
      <div className="relative flex w-full max-w-5xl max-h-[92vh] overflow-y-auto flex-col gap-4 border border-white/15 bg-[#0c120e] p-4 sm:p-6 text-[#e6ebe4] md:flex-row">
        <div className="shrink-0 flex justify-center">
          <MinimapCanvas
            hud={hud}
            size={mapSize}
            fullMap
            onMapClick={(wx, wz) => {
              onSetWaypoint(wx, wz);
            }}
          />
        </div>
        <div className="flex flex-1 flex-col justify-between min-w-0">
          <div>
            <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
              <div>
                <h2 className="font-display text-xl sm:text-2xl font-bold tracking-wide text-white">
                  ТАКТИЧЕСКАЯ КАРТА
                </h2>
                <p className="text-xs text-[#9aa596]">
                  Нажмите на любую точку карты, чтобы направить туда отряд
                </p>
              </div>
              <button
                onClick={onClose}
                className="border border-white/15 bg-[#121914] p-2 hover:bg-white/10 cursor-pointer shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4">
              <div className="text-xs font-semibold tracking-wider text-[#9aa596]">
                БОЕВЫЕ ЗАДАЧИ
              </div>
              <div className="mt-2 flex flex-col gap-2 max-h-52 overflow-y-auto">
                {hud.objectives.map((o, idx) => (
                  <div
                    key={o.id}
                    className={`border p-2.5 text-xs ${
                      o.completed
                        ? 'border-emerald-500/30 bg-emerald-950/20 text-[#8db98d]'
                        : 'border-white/12 bg-[#131a15] text-white'
                    }`}
                  >
                    <div className="flex items-center justify-between font-semibold gap-2">
                      <span>
                        {idx + 1}. {o.title}
                      </span>
                      <span className="font-mono-tabular shrink-0">
                        {o.completed ? 'Выполнено' : o.progressText ?? 'Активно'}
                      </span>
                    </div>
                    <p className="mt-1 text-[#9aa596]">{o.description}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-4 border-t border-white/10 pt-3 text-xs text-[#9aa596]">
              <div className="font-semibold text-[#cfd6cc] mb-2">УСЛОВНЫЕ ОБОЗНАЧЕНИЯ</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-y-1.5 gap-x-2">
                <div>Зелёный треугольник — Вы</div>
                <div>Синие точки — Отряд и союзники</div>
                <div>Красные ромбы — Цели</div>
                <div>Жёлтый круг — Текущая задача</div>
                <div>Красные зоны — Подавление РЭБ</div>
                <div>Янтарные рамки — Техника</div>
                <div>Зелёные круги — Выжившие / Разведка</div>
                <div>Зелёный крест — Точка сбора отряда</div>
                <div>Оранжевые маркеры — «Герань» и БПЛА</div>
                <div>Зелёные квадраты — Постройки лагеря</div>
              </div>
            </div>
          </div>

          <button
            onClick={onClose}
            className="mt-4 w-full border border-white/15 bg-[#18211b] py-2.5 text-sm font-semibold text-white hover:bg-[#212d25] transition-colors cursor-pointer"
          >
            Вернуться в бой [M]
          </button>
        </div>
      </div>
    </div>
  );
};

interface PauseModalProps {
  missionTitle: string;
  isMultiplayer?: boolean;
  onResume: () => void;
  onRestart: () => void;
  onResetWorld?: () => void;
  onOpenSettings: () => void;
  onExitToMenu: () => void;
  onLeaveServer?: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  missionTitle,
  isMultiplayer = false,
  onResume,
  onRestart,
  onResetWorld,
  onOpenSettings,
  onExitToMenu,
  onLeaveServer,
}) => {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-4 sm:p-6">
      <div className="relative w-full max-w-md border border-white/15 bg-[#0c120e] p-5 sm:p-6 text-[#e6ebe4]">
        <div className="border-b border-white/10 pb-3">
          <div className="text-xs text-[#d9a441]">{missionTitle}</div>
          <h2 className="font-display text-3xl font-bold tracking-wide text-white">ПАУЗА</h2>
        </div>

        <div className="mt-5 flex flex-col gap-2.5">
          <button
            onClick={onResume}
            className="flex items-center justify-center gap-2 bg-[#436541] border border-[#7be495]/45 py-3 text-sm font-semibold text-white hover:bg-[#527a4f] transition-colors cursor-pointer"
          >
            <Play className="h-4 w-4" />
            <span>{isMultiplayer ? 'Вернуться в бой' : 'Продолжить операцию'}</span>
          </button>
          {!isMultiplayer && (
            <button
              onClick={onRestart}
              className="flex items-center justify-center gap-2 border border-white/15 bg-[#141b16] py-2.5 text-sm font-medium text-white hover:bg-[#1e2721] transition-colors cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Начать заново</span>
            </button>
          )}
          {onResetWorld && (
            <button
              onClick={onResetWorld}
              className="flex items-center justify-center gap-2 border border-amber-500/35 bg-[#1f1a0f] py-2.5 text-sm font-medium text-amber-200 hover:bg-[#2c2414] transition-colors cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Сбросить постройки и ландшафт</span>
            </button>
          )}
          <button
            onClick={onOpenSettings}
            className="flex items-center justify-center gap-2 border border-white/15 bg-[#141b16] py-2.5 text-sm font-medium text-white hover:bg-[#1e2721] transition-colors cursor-pointer"
          >
            <Shield className="h-4 w-4" />
            <span>Настройки</span>
          </button>
          {isMultiplayer ? (
            <button
              onClick={onLeaveServer ?? onExitToMenu}
              className="flex items-center justify-center gap-2 border border-red-500/35 bg-[#221313] py-2.5 text-sm font-medium text-red-200 hover:bg-[#311a1a] transition-colors cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              <span>Покинуть сервер</span>
            </button>
          ) : (
            <button
              onClick={onExitToMenu}
              className="flex items-center justify-center gap-2 border border-red-500/35 bg-[#221313] py-2.5 text-sm font-medium text-red-200 hover:bg-[#311a1a] transition-colors cursor-pointer"
            >
              <Home className="h-4 w-4" />
              <span>Выйти в главное меню</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

interface MultiplayerScoreboardModalProps {
  hud: HudSnapshot;
  myPlayerId: string | null;
  onClose: () => void;
}

export const MultiplayerScoreboardModal: React.FC<MultiplayerScoreboardModalProps> = ({
  hud,
  myPlayerId,
  onClose,
}) => {
  const players = [...(hud.mpPlayers ?? [])].sort((a, b) => b.score - a.score || b.kills - a.kills);
  const modeMeta = MULTIPLAYER_MODES.find((m) => m.id === hud.mpMode);
  const isFfaOrCoop =
    hud.mpMode === 'ffa' || hud.mpMode === 'coop_defense' || hud.mpMode === 'coop_patrol';
  const alphaPlayers = players.filter((p) => p.team === 'alpha');
  const bravoPlayers = players.filter((p) => p.team === 'bravo');

  const renderRows = (list: typeof players) => (
    <div className="divide-y divide-white/8 border border-white/10 bg-[#121914]">
      <div className="grid grid-cols-12 px-3 py-2 text-[11px] font-semibold text-[#9aa596]">
        <span className="col-span-5">Позывной</span>
        <span className="col-span-2 text-right">У</span>
        <span className="col-span-2 text-right">С</span>
        <span className="col-span-2 text-right">Очки</span>
        <span className="col-span-1 text-right">МС</span>
      </div>
      {list.length === 0 ? (
        <div className="px-3 py-4 text-center text-xs text-[#7f8a7d]">Нет участников</div>
      ) : (
        list.map((p) => (
          <div
            key={p.id}
            className={`grid grid-cols-12 items-center px-3 py-2 text-xs font-mono-tabular ${
              p.id === myPlayerId ? 'bg-[#1a2920] text-white' : 'text-[#d4dcd1]'
            }`}
          >
            <div className="col-span-5 flex items-center gap-1.5 truncate font-sans">
              {p.isHost && <Crown className="h-3.5 w-3.5 shrink-0 text-[#d9a441]" />}
              <span className="truncate font-semibold">{p.callsign}</span>
              {p.isBot && (
                <span className="border border-white/15 bg-white/6 px-1 py-0.5 font-mono-tabular text-[9px] uppercase text-[#9aa596]">
                  ИИ
                </span>
              )}
              {!p.alive && <span className="text-[10px] text-[#eb5757]">· Выбыл</span>}
              {!p.isBot &&
                (p.voiceMuted ? (
                  <MicOff className="h-3 w-3 shrink-0 text-[#6d766b]" />
                ) : (
                  <Mic
                    className={`h-3 w-3 shrink-0 ${
                      p.voiceSpeaking ? 'text-[#56ccf2]' : 'text-[#7be495]'
                    }`}
                  />
                ))}
            </div>
            <span className="col-span-2 text-right">{p.kills}</span>
            <span className="col-span-2 text-right">{p.deaths}</span>
            <span className="col-span-2 text-right font-semibold text-[#d9a441]">{p.score}</span>
            <span className="col-span-1 text-right text-[#8d9689]">{p.isBot ? '—' : p.ping}</span>
          </div>
        ))
      )}
    </div>
  );

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/82 p-3 sm:p-6">
      <div className="relative w-full max-w-4xl max-h-[92vh] overflow-y-auto border border-white/15 bg-[#0c120e] p-4 sm:p-6 text-[#e6ebe4]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-4">
          <div>
            <div className="text-xs font-mono-tabular text-[#56ccf2]">
              {modeMeta?.name ?? 'Сетевой матч'} · {hud.mpRoomName ?? hud.missionTitle}
            </div>
            <h2 className="font-display text-2xl font-bold tracking-wide text-white">
              ТАБЛИЦА ИГРОКОВ
            </h2>
          </div>
          <button
            onClick={onClose}
            className="flex items-center gap-1.5 border border-white/15 bg-[#121914] px-3 py-1.5 text-xs hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
            <span>Закрыть [Tab]</span>
          </button>
        </div>

        {isFfaOrCoop ? (
          <div className="mt-5">{renderRows(players)}</div>
        ) : (
          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <div className="mb-2 flex items-center justify-between text-xs font-semibold text-[#7be495]">
                <span>КОМАНДА «АЛЬФА»</span>
                <span className="font-mono-tabular text-sm">{hud.mpTeamScores?.alpha ?? 0}</span>
              </div>
              {renderRows(alphaPlayers)}
            </div>
            <div>
              <div className="mb-2 flex items-center justify-between text-xs font-semibold text-[#eb5757]">
                <span>КОМАНДА «БРАВО»</span>
                <span className="font-mono-tabular text-sm">{hud.mpTeamScores?.bravo ?? 0}</span>
              </div>
              {renderRows(bravoPlayers)}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

interface MultiplayerOutcomeModalProps {
  result: MatchResultBanner;
  myPlayerId: string | null;
  onReturnToLobby: () => void;
  onLeaveServer: () => void;
}

export const MultiplayerOutcomeModal: React.FC<MultiplayerOutcomeModalProps> = ({
  result,
  myPlayerId,
  onReturnToLobby,
  onLeaveServer,
}) => {
  const players = [...result.room.players].sort((a, b) => b.score - a.score || b.kills - a.kills);
  const winnerLabel =
    result.winnerTeam === 'alpha'
      ? 'ПОБЕДА КОМАНДЫ «АЛЬФА»'
      : result.winnerTeam === 'bravo'
      ? 'ПОБЕДА КОМАНДЫ «БРАВО»'
      : result.winnerTeam === 'draw'
      ? 'НИЧЬЯ В СЕКТОРЕ'
      : `ПОБЕДИТЕЛЬ: ${result.winnerTeam}`;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/85 p-3 sm:p-6">
      <div className="relative w-full max-w-2xl max-h-[92vh] overflow-y-auto border border-white/15 bg-[#0c120e] p-5 sm:p-7 text-[#e6ebe4]">
        <div className="text-xs font-mono-tabular text-[#56ccf2]">
          {result.room.name} · Счёт {result.room.teamScores.alpha} : {result.room.teamScores.bravo}
        </div>
        <h2 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-wide text-[#7be495]">
          {winnerLabel}
        </h2>
        <p className="mt-1 text-sm text-[#adb5a9]">{result.reason}</p>

        <div className="mt-5 max-h-60 overflow-y-auto border border-white/10 bg-[#121914] divide-y divide-white/8">
          <div className="grid grid-cols-12 px-3 py-2 text-[11px] font-semibold text-[#9aa596]">
            <span className="col-span-5">Боец</span>
            <span className="col-span-3">Команда</span>
            <span className="col-span-2 text-right">У / С</span>
            <span className="col-span-2 text-right">Очки</span>
          </div>
          {players.map((p) => (
            <div
              key={p.id}
              className={`grid grid-cols-12 px-3 py-2 text-xs font-mono-tabular ${
                p.id === myPlayerId ? 'bg-[#1a2920] text-white' : 'text-[#cfd6cc]'
              }`}
            >
              <span className="col-span-5 flex items-center gap-1.5 truncate font-sans font-semibold">
                <span className="truncate">{p.callsign}</span>
                {p.isBot && (
                  <span className="border border-white/15 bg-white/6 px-1 py-0.5 font-mono-tabular text-[9px] uppercase text-[#9aa596]">
                    ИИ
                  </span>
                )}
              </span>
              <span
                className={`col-span-3 ${
                  p.team === 'alpha' ? 'text-[#7be495]' : 'text-[#eb5757]'
                }`}
              >
                {p.team === 'alpha' ? 'Альфа' : 'Браво'}
              </span>
              <span className="col-span-2 text-right">
                {p.kills} / {p.deaths}
              </span>
              <span className="col-span-2 text-right font-bold text-[#d9a441]">{p.score}</span>
            </div>
          ))}
        </div>

        <div className="mt-6 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <button
            onClick={onReturnToLobby}
            className="flex items-center justify-center gap-2 bg-[#436541] border border-[#7be495]/45 py-3 text-sm font-semibold text-white hover:bg-[#527a4f] transition-colors cursor-pointer"
          >
            <Users className="h-4 w-4" />
            <span>Вернуться в лобби</span>
          </button>
          <button
            onClick={onLeaveServer}
            className="flex items-center justify-center gap-2 border border-red-500/35 bg-[#221313] py-3 text-sm font-medium text-red-200 hover:bg-[#311a1a] transition-colors cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            <span>Покинуть сервер</span>
          </button>
        </div>
      </div>
    </div>
  );
};

interface OutcomeModalProps {
  outcome: {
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
  };
  onNextMission: () => void;
  onRetry: () => void;
  onExitToMenu: () => void;
}

export const OutcomeModal: React.FC<OutcomeModalProps> = ({
  outcome,
  onNextMission,
  onRetry,
  onExitToMenu,
}) => {
  const isCampaign = outcome.mode === 'campaign';
  const hasNext = isCampaign && outcome.missionIndex + 1 < MISSIONS.length;
  const isWin = outcome.type === 'complete';
  const modeMeta = GAME_MODES.find((g) => g.id === outcome.mode);

  const formatDuration = (s = 0) => {
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${m}м ${sec}с`;
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/85 p-3 sm:p-6">
      <div className="relative w-full max-w-xl max-h-[92vh] overflow-y-auto border border-white/15 bg-[#0c120e] p-5 sm:p-7 text-[#e6ebe4]">
        <div className="text-xs font-mono-tabular text-[#9aa596]">
          {modeMeta?.name ?? 'Операция'} · {outcome.title}
        </div>
        <h2
          className={`mt-1 font-display text-3xl sm:text-4xl font-bold tracking-wide ${
            isWin ? 'text-[#7be495]' : 'text-[#eb5757]'
          }`}
        >
          {isWin ? 'ОПЕРАЦИЯ ЗАВЕРШЕНА' : 'ОПЕРАЦИЯ ПРОВАЛЕНА'}
        </h2>
        <p className="mt-2 text-sm text-[#adb5a9]">
          {isWin
            ? 'Все поставленные задачи в секторе выполнены. Отряд успешно завершил операцию.'
            : outcome.reason ?? 'Подразделение потеряло боеспособность.'}
        </p>

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3 border-y border-white/10 py-4 font-mono-tabular text-xs">
          <div className="flex justify-between">
            <span className="text-[#9aa596]">Время:</span>
            <span className="text-white font-semibold">{formatDuration(outcome.time)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#9aa596]">Нейтрализовано:</span>
            <span className="text-white font-semibold">
              {outcome.kills ?? 0} (в голову: {outcome.headshots ?? 0})
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#9aa596]">Сбито БПЛА:</span>
            <span className="text-white font-semibold">{outcome.dronesDestroyed ?? 0}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#9aa596]">Подавлено РЭБ:</span>
            <span className="text-white font-semibold">{outcome.jammersDisabled ?? 0}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#9aa596]">На технике:</span>
            <span className="text-white font-semibold">
              {Math.round(outcome.vehiclesDrivenMeters ?? 0)} м
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#9aa596]">Спасено бойцов:</span>
            <span className="text-white font-semibold">{outcome.survivorsRescued ?? 0}</span>
          </div>
        </div>

        {outcome.summary && (
          <div className="mt-4 border border-white/12 bg-[#121914] p-3.5 text-xs">
            <div className="flex items-center justify-between font-mono-tabular">
              <span className="text-[#cfd6cc]">Получено боевого опыта:</span>
              <span className="text-sm font-bold text-[#d9a441]">
                +{outcome.summary.xpEarned} XP
              </span>
            </div>
            {outcome.summary.leveledUp && (
              <div className="mt-1.5 font-semibold text-[#7be495]">
                Повышение! Новый уровень командира: {outcome.summary.newLevel}
                {outcome.summary.newlyUnlockedItemsCount > 0 &&
                  ` · Открыто снаряжение (${outcome.summary.newlyUnlockedItemsCount})`}
              </div>
            )}
            {outcome.summary.newlyUnlockedAchievements.length > 0 && (
              <div className="mt-2 flex flex-col gap-1 border-t border-white/10 pt-2">
                {outcome.summary.newlyUnlockedAchievements.map((achId) => {
                  const ach = ACHIEVEMENTS_CATALOG.find((a) => a.id === achId);
                  if (!ach) return null;
                  return (
                    <div key={achId} className="flex items-center gap-1.5 text-[#f2c94c]">
                      <Award className="h-3.5 w-3.5" />
                      <span>Достижение: {ach.title}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <div className="mt-6 flex flex-col gap-2.5">
          {isWin && hasNext && (
            <button
              onClick={onNextMission}
              className="flex items-center justify-center gap-2 bg-[#436541] border border-[#7be495]/45 py-3 text-sm font-semibold text-white hover:bg-[#527a4f] transition-colors cursor-pointer"
            >
              <span>Следующая миссия: {MISSIONS[outcome.missionIndex + 1].title}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
          <button
            onClick={onRetry}
            className="flex items-center justify-center gap-2 border border-white/15 bg-[#161e18] py-2.5 text-sm font-medium text-white hover:bg-[#1f2922] transition-colors cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
            <span>{isWin ? 'Повторить операцию' : 'Начать заново'}</span>
          </button>
          <button
            onClick={onExitToMenu}
            className="flex items-center justify-center gap-2 border border-white/15 bg-[#121613] py-2.5 text-sm font-medium text-[#cfd6cc] hover:bg-[#1a201c] transition-colors cursor-pointer"
          >
            <MapPin className="h-4 w-4" />
            <span>Главное меню</span>
          </button>
        </div>
      </div>
    </div>
  );
};
