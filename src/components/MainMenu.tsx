import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Check,
  Crosshair,
  Keyboard,
  Lock,
  LogOut,
  Map as MapIcon,
  Maximize2,
  Play,
  RotateCcw,
  Settings,
  Shield,
  Sliders,
  Users,
  Wifi,
} from 'lucide-react';
import {
  ACHIEVEMENTS_CATALOG,
  BACKPACKS,
  GADGETS,
  GAME_MODES,
  HELMETS,
  MAPS_CATALOG,
  OPTICS,
  PRIMARY_WEAPONS,
  SECONDARY_WEAPONS,
  SQUAD_BEHAVIOR_LABELS,
  SQUAD_CLASSES,
  TIME_OF_DAY_OPTIONS,
  VEHICLES_CATALOG,
  VESTS,
  WEATHER_OPTIONS,
  xpForLevel,
} from '../game/catalog';
import { CHARACTER_CLASSES } from '../shared/character';
import { CharacterStudio } from './CharacterStudio';
import { MISSIONS } from '../game/missions';
import {
  BackpackId,
  DifficultyLevel,
  GameModeId,
  GameSettings,
  GraphicsQuality,
  HelmetId,
  LaunchRequest,
  MapBiomeId,
  PlayerLoadout,
  PrimaryWeaponId,
  SaveProgress,
  SquadBehaviorType,
  SquadMemberProfile,
  TimeOfDayMode,
  VestId,
  WeatherMode,
} from '../game/types';

export type MenuSubView =
  | 'home'
  | 'missions'
  | 'modes'
  | 'squad'
  | 'loadout'
  | 'dossier'
  | 'settings'
  | 'controls'
  | 'standby'
  | 'online';

interface MainMenuProps {
  save: SaveProgress;
  canContinue: boolean;
  initialSubView?: MenuSubView;
  inGameSettingsOnly?: boolean;
  renderOnlineView?: (goHome: () => void) => React.ReactNode;
  onlineStatusLabel?: string;
  onNewGame: () => void;
  onContinue: () => void;
  onStartMission: (index: number) => void;
  onLaunchOperation: (req: LaunchRequest) => void;
  onUpdateSettings: (settings: GameSettings) => void;
  onUpdateLoadout: (loadout: PlayerLoadout) => void;
  onSavePreset: (slotIndex: number, loadout: PlayerLoadout) => void;
  onUpdateSquad: (activeIds: string[], roster: SquadMemberProfile[]) => void;
  onCloseSettingsOnly?: () => void;
}

export const MainMenu: React.FC<MainMenuProps> = ({
  save,
  canContinue,
  initialSubView = 'home',
  inGameSettingsOnly = false,
  renderOnlineView,
  onlineStatusLabel,
  onNewGame,
  onContinue,
  onStartMission,
  onLaunchOperation,
  onUpdateSettings,
  onUpdateLoadout,
  onSavePreset,
  onUpdateSquad,
  onCloseSettingsOnly,
}) => {
  const [subView, setSubView] = useState<MenuSubView>(initialSubView);
  const [selectedMission, setSelectedMission] = useState<number>(
    Math.min(MISSIONS.length - 1, Math.max(0, save.lastMissionIndex))
  );
  const [selectedMode, setSelectedMode] = useState<GameModeId>('freeroam');
  const [selectedMap, setSelectedMap] = useState<MapBiomeId>('forest_frontier');
  const [selectedWeather, setSelectedWeather] = useState<WeatherMode>('mist');
  const [selectedTime, setSelectedTime] = useState<TimeOfDayMode>('dawn');
  const [selectedSquadMemberId, setSelectedSquadMemberId] = useState<string>(
    save.activeSquadIds[0] ?? save.squadRoster[0]?.id ?? 'voron'
  );
  const [dossierTab, setDossierTab] = useState<'stats' | 'achievements' | 'journal'>('stats');
  const [draftSettings, setDraftSettings] = useState<GameSettings>(save.settings);
  const bgCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    setSubView(initialSubView);
  }, [initialSubView]);

  useEffect(() => {
    setDraftSettings(save.settings);
  }, [save.settings]);

  // Animated atmospheric woodland, drifting mist & soldier silhouettes background
  useEffect(() => {
    const canvas = bgCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let time = 0;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const trees = Array.from({ length: 56 }, (_, i) => ({
      x: i / 56 + Math.sin(i * 7.3) * 0.015,
      h: 0.32 + ((i * 19) % 11) * 0.036,
      w: 0.01 + ((i * 7) % 5) * 0.0035,
      layer: i % 3,
      phase: i * 0.7,
    }));

    const fogBands = Array.from({ length: 8 }, (_, i) => ({
      x: i * 0.16,
      y: 0.54 + (i % 4) * 0.085,
      w: 0.42 + (i % 3) * 0.14,
      speed: 0.01 + (i % 3) * 0.005,
      alpha: 0.065 + (i % 3) * 0.025,
    }));

    const particles = Array.from({ length: 48 }, (_, i) => ({
      x: (i * 0.037) % 1,
      y: (i * 0.083) % 1,
      vx: -0.018 - (i % 4) * 0.006,
      vy: 0.07 + (i % 5) * 0.03,
      len: 8 + (i % 4) * 4,
      alpha: 0.08 + (i % 3) * 0.05,
    }));

    const drawSoldierSilhouette = (
      cx: number,
      groundY: number,
      scale: number,
      rifleAngle: number,
      hasNvg: boolean,
      breatheOffset: number
    ) => {
      ctx.save();
      ctx.translate(cx, groundY);
      ctx.scale(scale, scale);
      ctx.fillStyle = '#070a08';

      ctx.fillRect(-12, -54, 8, 54);
      ctx.fillRect(3, -54, 8, 54);
      ctx.fillRect(-14, -7, 11, 7);
      ctx.fillRect(2, -7, 11, 7);

      const by = breatheOffset;
      ctx.fillRect(-15, -104 + by, 29, 52);
      ctx.fillRect(-21, -99 + by, 8, 36);
      ctx.fillRect(-17, -124 + by, 1.5, 26);
      ctx.fillRect(-10, -108 + by, 20, 6);

      ctx.beginPath();
      ctx.arc(0, -118 + by, 11.5, Math.PI, 0);
      ctx.lineTo(11, -112 + by);
      ctx.lineTo(-12, -112 + by);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(-8, -113 + by, 16, 8);
      if (hasNvg) {
        ctx.fillRect(8, -123 + by, 7, 4);
        ctx.fillRect(13, -120 + by, 5, 3);
      }

      ctx.save();
      ctx.translate(5, -88 + by);
      ctx.rotate(rifleAngle);
      ctx.fillRect(-8, -3, 52, 5.5);
      ctx.fillRect(42, -2.5, 13, 4.5);
      ctx.fillRect(6, -8, 13, 4);
      ctx.fillRect(13, 2.5, 6, 13);
      ctx.fillRect(-16, -2, 10, 8);
      ctx.restore();

      ctx.restore();
    };

    const render = () => {
      time += 0.016;
      const w = canvas.width;
      const h = canvas.height;

      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#070a08');
      sky.addColorStop(0.46, '#131c17');
      sky.addColorStop(0.75, '#19241e');
      sky.addColorStop(1, '#070a08');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      const glow = ctx.createRadialGradient(w * 0.7, h * 0.3, 12, w * 0.7, h * 0.3, w * 0.45);
      glow.addColorStop(0, 'rgba(134, 158, 140, 0.16)');
      glow.addColorStop(1, 'rgba(10, 14, 12, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      const amberGlow = ctx.createRadialGradient(w * 0.54, h * 0.74, 4, w * 0.54, h * 0.74, w * 0.2);
      amberGlow.addColorStop(0, 'rgba(217, 142, 52, 0.11)');
      amberGlow.addColorStop(1, 'rgba(217, 142, 52, 0)');
      ctx.fillStyle = amberGlow;
      ctx.fillRect(0, 0, w, h);

      ctx.save();
      const beamAngle = -0.35 + Math.sin(time * 0.25) * 0.28;
      ctx.translate(w * 0.84, h * 0.76);
      ctx.rotate(beamAngle);
      const beamGrad = ctx.createLinearGradient(0, 0, 0, -h * 0.75);
      beamGrad.addColorStop(0, 'rgba(180, 210, 190, 0.09)');
      beamGrad.addColorStop(1, 'rgba(180, 210, 190, 0)');
      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.moveTo(-4, 0);
      ctx.lineTo(-w * 0.14, -h * 0.75);
      ctx.lineTo(w * 0.14, -h * 0.75);
      ctx.lineTo(4, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = '#0e1511';
      ctx.beginPath();
      ctx.moveTo(0, h * 0.72);
      ctx.quadraticCurveTo(w * 0.22, h * 0.62, w * 0.48, h * 0.69);
      ctx.quadraticCurveTo(w * 0.74, h * 0.6, w, h * 0.7);
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fill();

      for (let layer = 0; layer < 3; layer++) {
        ctx.fillStyle = layer === 0 ? '#111814' : layer === 1 ? '#0c120e' : '#080c09';
        const horizonY = h * (0.71 + layer * 0.055);

        trees.forEach((t) => {
          if (t.layer !== layer) return;
          const sway = Math.sin(time * 0.9 + t.phase) * (3.5 + layer * 2);
          const tx = t.x * w;
          const th = t.h * h;
          const tw = t.w * w;

          ctx.fillRect(tx - tw * 0.28, horizonY - th * 0.45, tw * 0.56, th * 0.5);

          for (let c = 0; c < 4; c++) {
            const cy = horizonY - th * (0.3 + c * 0.18);
            const cw = tw * (3.9 - c * 0.75);
            ctx.beginPath();
            ctx.moveTo(tx + sway * (c + 1) * 0.35, cy - th * 0.24);
            ctx.lineTo(tx - cw, cy + th * 0.08);
            ctx.lineTo(tx + cw, cy + th * 0.08);
            ctx.closePath();
            ctx.fill();
          }
        });

        fogBands.forEach((f, idx) => {
          if (idx % 3 !== layer) return;
          const fx = (((f.x + time * f.speed) % 1.4) - 0.2) * w;
          const fy = f.y * h;
          const grad = ctx.createRadialGradient(fx, fy, 10, fx, fy, f.w * w * 0.5);
          grad.addColorStop(0, `rgba(170, 186, 175, ${f.alpha})`);
          grad.addColorStop(1, 'rgba(170, 186, 175, 0)');
          ctx.fillStyle = grad;
          ctx.fillRect(0, fy - h * 0.16, w, h * 0.32);
        });
      }

      const groundY = h * 0.87;
      ctx.fillStyle = '#060807';
      ctx.beginPath();
      ctx.moveTo(0, h);
      ctx.lineTo(0, groundY + 12);
      ctx.quadraticCurveTo(w * 0.46, groundY - 24, w, groundY + 4);
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();

      drawSoldierSilhouette(
        w * 0.61,
        groundY - 3,
        1.04,
        0.16 + Math.sin(time * 0.8) * 0.02,
        true,
        Math.sin(time * 1.4) * 0.8
      );
      drawSoldierSilhouette(w * 0.7, groundY + 2, 1.22, 0.24, true, Math.sin(time * 1.3 + 1.1) * 0.9);
      drawSoldierSilhouette(w * 0.8, groundY + 5, 0.98, 0.11, false, Math.sin(time * 1.5 + 2.4) * 0.7);

      ctx.lineWidth = 1;
      particles.forEach((p) => {
        const px = ((((p.x + time * p.vx) % 1) + 1) % 1) * w;
        const py = ((((p.y + time * p.vy) % 1) + 1) % 1) * h;
        ctx.strokeStyle = `rgba(185, 200, 190, ${p.alpha})`;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px - p.len * 0.25, py + p.len);
        ctx.stroke();
      });

      const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.25, w * 0.5, h * 0.5, w * 0.72);
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(1, 'rgba(3,5,4,0.72)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.();
    } else {
      void document.exitFullscreen?.();
    }
  };

  const applySettings = (next: GameSettings) => {
    setDraftSettings(next);
    onUpdateSettings(next);
  };

  const handleSelectMap = (mapId: MapBiomeId) => {
    setSelectedMap(mapId);
    const meta = MAPS_CATALOG.find((m) => m.id === mapId);
    if (meta) {
      setSelectedWeather(meta.defaultWeather);
      setSelectedTime(meta.defaultTime);
    }
  };

  const toggleActiveSquadMember = (id: string) => {
    const isActive = save.activeSquadIds.includes(id);
    if (isActive) {
      if (save.activeSquadIds.length <= 1) return;
      onUpdateSquad(
        save.activeSquadIds.filter((s) => s !== id),
        save.squadRoster
      );
    } else {
      if (save.activeSquadIds.length >= 5) {
        onUpdateSquad([...save.activeSquadIds.slice(0, 4), id], save.squadRoster);
      } else {
        onUpdateSquad([...save.activeSquadIds, id], save.squadRoster);
      }
    }
  };

  const updateMemberField = <K extends keyof SquadMemberProfile>(
    id: string,
    key: K,
    val: SquadMemberProfile[K]
  ) => {
    const nextRoster = save.squadRoster.map((m) => (m.id === id ? { ...m, [key]: val } : m));
    onUpdateSquad(save.activeSquadIds, nextRoster);
  };

  const curLevelXpBase = save.level <= 1 ? 0 : xpForLevel(save.level);
  const nextLevelXp = xpForLevel(save.level + 1);
  const xpProgress = Math.max(
    0,
    Math.min(1, (save.xp - curLevelXpBase) / Math.max(1, nextLevelXp - curLevelXpBase))
  );

  if (subView === 'standby') {
    return (
      <div className="relative flex h-full w-full items-center justify-center bg-[#090c0a] text-[#e5e8e3]">
        <canvas ref={bgCanvasRef} className="absolute inset-0 h-full w-full" />
        <div className="relative z-10 w-full max-w-md border border-white/15 bg-[#0e1310]/94 p-8 text-center">
          <h2 className="font-display text-3xl font-bold tracking-wider text-white">
            Сеанс завершён
          </h2>
          <p className="mt-2 text-sm text-[#9aa596]">
            Прогресс кампании, профиль бойца и настройки сохранены.
          </p>
          <button
            onClick={() => setSubView('home')}
            className="mt-6 w-full bg-[#4a6b48] py-3 text-sm font-semibold text-white hover:bg-[#587e55] transition-colors cursor-pointer"
          >
            Вернуться в главное меню
          </button>
        </div>
      </div>
    );
  }

  const navItems: { id: MenuSubView; label: string }[] = [
    { id: 'home', label: 'Штаб' },
    { id: 'online', label: 'Онлайн' },
    { id: 'missions', label: 'Кампания' },
    { id: 'modes', label: 'Операции и карты' },
    { id: 'squad', label: 'Отряд' },
    { id: 'loadout', label: '3D-Боец' },
    { id: 'dossier', label: 'Досье' },
  ];

  const activePrimary = PRIMARY_WEAPONS[save.activeLoadout.primary];
  const activeSecondary = SECONDARY_WEAPONS[save.activeLoadout.secondary];
  const activeOptic = OPTICS[save.activeLoadout.optic];
  const activeVest = VESTS[save.activeLoadout.vest];
  const activeBackpack = BACKPACKS[save.activeLoadout.backpack];
  const activeGadget = GADGETS[save.activeLoadout.gadget];
  const activeCharClass =
    CHARACTER_CLASSES[save.activeLoadout.character?.classId ?? 'assault'] ?? CHARACTER_CLASSES.assault;
  const activeSquadMembers = save.activeSquadIds
    .map((id) => save.squadRoster.find((m) => m.id === id))
    .filter((m): m is SquadMemberProfile => Boolean(m));

  const selectedMember =
    save.squadRoster.find((m) => m.id === selectedSquadMemberId) ?? save.squadRoster[0];

  const selectedModeMeta = GAME_MODES.find((g) => g.id === selectedMode) ?? GAME_MODES[1];
  const selectedMapMeta = MAPS_CATALOG.find((m) => m.id === selectedMap) ?? MAPS_CATALOG[0];

  const formatPlaytime = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const hrs = Math.floor(mins / 60);
    return hrs > 0 ? `${hrs} ч ${mins % 60} м` : `${mins} мин`;
  };

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#0a0e0c] text-[#e5e8e3]">
      <canvas ref={bgCanvasRef} className="absolute inset-0 h-full w-full" />

      <div className="relative z-10 flex h-full w-full flex-col justify-between px-6 py-5 md:px-10 md:py-7">
        {/* Top Bar Contract: Wordmark — Nav Links — Primary Action */}
        {!inGameSettingsOnly ? (
          <header className="flex items-center justify-between gap-8 border-b border-white/12 pb-4">
            <button
              onClick={() => setSubView('home')}
              className="font-display text-3xl font-bold tracking-[0.14em] text-white whitespace-nowrap shrink-0 cursor-pointer hover:text-[#7be495] transition-colors"
            >
              FRONTLINE
            </button>

            <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-[#aeb8aa]">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  onClick={() => setSubView(item.id)}
                  className={`whitespace-nowrap shrink-0 pb-1 border-b-2 transition-colors cursor-pointer ${
                    subView === item.id
                      ? 'border-[#7be495] text-white'
                      : 'border-transparent hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </nav>

            <div className="flex items-center gap-3 shrink-0">
              <button
                onClick={() => setSubView('settings')}
                className="flex items-center gap-1.5 border border-white/15 bg-[#101612]/90 px-3 py-2 text-xs text-[#cfd6cc] hover:border-white/30 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Settings className="h-3.5 w-3.5" />
                <span>Настройки</span>
              </button>
              <button
                onClick={toggleFullscreen}
                className="hidden sm:flex items-center gap-1.5 border border-white/15 bg-[#101612]/90 px-3 py-2 text-xs text-[#cfd6cc] hover:border-white/30 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
                title="Полный экран"
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={() => (canContinue ? onContinue() : onNewGame())}
                className="flex items-center gap-2 bg-[#436541] border border-[#7be495]/45 px-4 py-2 text-xs font-semibold text-white hover:bg-[#527a4f] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Play className="h-3.5 w-3.5" />
                <span>{canContinue ? 'В бой' : 'Начать кампанию'}</span>
              </button>
            </div>
          </header>
        ) : (
          <header className="flex items-center justify-between gap-8 border-b border-white/12 pb-4">
            <span className="font-display text-2xl font-bold tracking-[0.14em] text-white whitespace-nowrap shrink-0">
              FRONTLINE
            </span>
            <button
              onClick={() => onCloseSettingsOnly?.()}
              className="flex items-center gap-1.5 border border-white/15 bg-[#101612] px-4 py-2 text-xs text-white hover:bg-[#1a241e] cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Вернуться к паузе</span>
            </button>
          </header>
        )}

        {/* Mobile/Tablet Quick Nav Strip */}
        {!inGameSettingsOnly && (
          <div className="flex lg:hidden items-center gap-2 overflow-x-auto py-2 border-b border-white/10">
            {navItems.map((item) => (
              <button
                key={item.id}
                onClick={() => setSubView(item.id)}
                className={`px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 border ${
                  subView === item.id
                    ? 'border-[#7be495]/60 bg-[#1a291f] text-white'
                    : 'border-white/12 bg-[#111713] text-[#aeb8aa]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}

        {/* MAIN VIEW AREA */}
        <main
          className={
            subView === 'loadout' && !inGameSettingsOnly
              ? 'flex min-h-0 flex-1 items-stretch justify-center py-2 overflow-hidden'
              : 'my-auto flex-1 overflow-y-auto py-4 flex items-center justify-center'
          }
        >
          {/* ONLINE MULTIPLAYER VIEW */}
          {subView === 'online' && !inGameSettingsOnly && renderOnlineView?.(() => setSubView('home'))}

          {/* HOME VIEW */}
          {subView === 'home' && !inGameSettingsOnly && (
            <div className="grid w-full max-w-6xl grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
              <div className="lg:col-span-5 flex flex-col justify-between border border-white/14 bg-[#0c110e]/92 p-6">
                <div>
                  <div className="text-xs text-[#9aa596]">
                    Отряд «Беркут-2» · Сектор 47.4°N 39.7°E
                  </div>
                  <h1 className="mt-2 font-display text-4xl font-bold tracking-wide text-white">
                    Командный пункт
                  </h1>
                  <p className="mt-2 text-sm text-[#adb5a9] leading-relaxed">
                    10 сюжетных операций, 11 больших карт с интерьерами, 9 режимов, управляемая техника,
                    БПЛА и система радиоэлектронной борьбы.
                  </p>

                  <div className="mt-5 flex flex-col gap-2.5">
                    <button
                      onClick={() => setSubView('online')}
                      className="group relative overflow-hidden flex items-center justify-between border border-[#56ccf2]/55 bg-gradient-to-r from-[#11242c] via-[#152d36] to-[#112026] px-5 py-3.5 text-left text-sm font-semibold text-white transition-all duration-200 hover:border-[#7be495]/75 hover:from-[#16313b] hover:to-[#18382c] cursor-pointer"
                    >
                      <span className="pointer-events-none absolute inset-y-0 -left-1/3 w-1/3 bg-gradient-to-r from-transparent via-[#56ccf2]/18 to-transparent skew-x-[-20deg] transition-transform duration-700 group-hover:translate-x-[420%]" />
                      <span className="relative flex flex-col">
                        <span className="font-display text-base tracking-[0.08em] text-[#dff6ff]">
                          ОНЛАЙН · СЕТЕВАЯ ИГРА
                        </span>
                        <span className="text-[11px] font-normal text-[#96b8c4]">
                          {onlineStatusLabel ?? 'Серверы, лобби, PvP и кооператив в реальном времени'}
                        </span>
                      </span>
                      <Wifi className="relative h-5 w-5 text-[#56ccf2] transition-transform duration-200 group-hover:scale-110 group-hover:text-[#7be495]" />
                    </button>

                    <button
                      onClick={onNewGame}
                      className="flex items-center justify-between bg-[#436541] border border-[#7be495]/45 px-5 py-3 text-left text-sm font-semibold text-white hover:bg-[#527a4f] transition-colors cursor-pointer"
                    >
                      <span>Новая кампания (ОП-01)</span>
                      <Play className="h-4 w-4" />
                    </button>

                    <button
                      onClick={onContinue}
                      disabled={!canContinue}
                      className={`flex items-center justify-between border px-5 py-3 text-left text-sm font-medium transition-colors ${
                        canContinue
                          ? 'border-white/15 bg-[#121814] text-white hover:border-white/30 hover:bg-[#1c2620] cursor-pointer'
                          : 'border-white/8 bg-[#101411]/60 text-[#5d665b] cursor-not-allowed'
                      }`}
                    >
                      <span>
                        Продолжить ({MISSIONS[Math.min(MISSIONS.length - 1, save.lastMissionIndex)].code})
                      </span>
                      <RotateCcw className="h-4 w-4" />
                    </button>

                    <button
                      onClick={() => setSubView('modes')}
                      className="flex items-center justify-between border border-white/15 bg-[#121814] px-5 py-3 text-left text-sm font-medium text-white hover:border-white/30 hover:bg-[#1c2620] transition-colors cursor-pointer"
                    >
                      <span>Свободные операции и карты (9 режимов)</span>
                      <MapIcon className="h-4 w-4 text-[#d9a441]" />
                    </button>

                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        onClick={() => setSubView('loadout')}
                        className="flex items-center justify-between border border-white/15 bg-[#121814] px-4 py-2.5 text-xs font-medium text-white hover:border-[#7be495]/50 hover:bg-[#1c2620] transition-colors cursor-pointer"
                      >
                        <span>3D-Боец</span>
                        <Crosshair className="h-3.5 w-3.5 text-[#7be495]" />
                      </button>
                      <button
                        onClick={() => setSubView('squad')}
                        className="flex items-center justify-between border border-white/15 bg-[#121814] px-4 py-2.5 text-xs font-medium text-white hover:border-white/30 hover:bg-[#1c2620] transition-colors cursor-pointer"
                      >
                        <span>Отряд ({save.activeSquadIds.length}/5)</span>
                        <Users className="h-3.5 w-3.5 text-[#9aa596]" />
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        onClick={() => setSubView('controls')}
                        className="flex items-center justify-between border border-white/15 bg-[#121814] px-4 py-2.5 text-xs font-medium text-white hover:border-white/30 hover:bg-[#1c2620] transition-colors cursor-pointer"
                      >
                        <span>Управление</span>
                        <Keyboard className="h-3.5 w-3.5 text-[#9aa596]" />
                      </button>
                      <button
                        onClick={() => setSubView('standby')}
                        className="flex items-center justify-between border border-white/12 bg-[#121814]/80 px-4 py-2.5 text-xs font-medium text-[#adb5a9] hover:border-red-400/40 hover:text-red-200 transition-colors cursor-pointer"
                      >
                        <span>Завершить сеанс</span>
                        <LogOut className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Column: Live Operator Readiness Summary */}
              <div className="lg:col-span-7 flex flex-col justify-between border border-white/14 bg-[#0c110e]/92 p-6 gap-5">
                <div className="flex items-center justify-between border-b border-white/10 pb-4">
                  <div>
                    <div className="text-xs text-[#9aa596]">Боевой профиль командира</div>
                    <div className="mt-0.5 font-display text-2xl font-bold text-white">
                      Уровень {save.level}
                    </div>
                  </div>
                  <div className="text-right font-mono-tabular">
                    <div className="text-xs text-[#d9a441]">{save.xp} XP</div>
                    <div className="text-[11px] text-[#8d9689]">
                      След. уровень: {nextLevelXp} XP
                    </div>
                  </div>
                </div>

                <div>
                  <div className="h-2 w-full bg-white/10">
                    <div
                      className="h-full bg-[#7be495] transition-all"
                      style={{ width: `${Math.round(xpProgress * 100)}%` }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="border border-white/10 bg-[#111713] p-4">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-semibold text-[#9aa596]">Активный комплект</span>
                      <button
                        onClick={() => setSubView('loadout')}
                        className="text-xs text-[#7be495] hover:underline cursor-pointer"
                      >
                        Изменить
                      </button>
                    </div>
                    <div className="text-sm font-semibold text-white">
                      {save.activeLoadout.name} ·{' '}
                      <span className="text-[#7be495]">{activeCharClass.name}</span>
                    </div>
                    <div className="mt-2 flex flex-col gap-1 text-xs text-[#cfd6cc]">
                      <div>Основное: {activePrimary.name}</div>
                      <div>Прицел: {activeOptic.name}</div>
                      <div>Пистолет: {activeSecondary.name}</div>
                      <div>
                        Броня: {activeVest.name} · Рюкзак: {activeBackpack.name}
                      </div>
                      <div>Спецсредство: {activeGadget.name}</div>
                    </div>
                  </div>

                  <div className="border border-white/10 bg-[#111713] p-4">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-semibold text-[#9aa596]">Боевой расчёт</span>
                      <button
                        onClick={() => setSubView('squad')}
                        className="text-xs text-[#7be495] hover:underline cursor-pointer"
                      >
                        Настроить
                      </button>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      {activeSquadMembers.map((m) => (
                        <div
                          key={m.id}
                          className="flex items-center justify-between text-xs border-b border-white/6 pb-1 last:border-0 last:pb-0"
                        >
                          <span className="font-medium text-white">
                            {m.callsign} · <span className="text-[#8d9689]">{m.roleTitle}</span>
                          </span>
                          <span className="font-mono-tabular text-[#d9a441]">Ур. {m.level}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-3 border-t border-white/10 pt-4 font-mono-tabular">
                  <div>
                    <div className="text-[11px] text-[#7f8a7d]">Операций</div>
                    <div className="text-lg font-semibold text-white">
                      {save.completedMissions.length}/{MISSIONS.length}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#7f8a7d]">Устранено</div>
                    <div className="text-lg font-semibold text-white">{save.stats.totalKills}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#7f8a7d]">Подавлено РЭБ</div>
                    <div className="text-lg font-semibold text-white">
                      {save.stats.jammersDisabled}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#7f8a7d]">Достижений</div>
                    <div className="text-lg font-semibold text-white">
                      {save.achievements.length}/{ACHIEVEMENTS_CATALOG.length}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* CAMPAIGN MISSIONS VIEW (10 MISSIONS) */}
          {subView === 'missions' && (
            <div className="grid w-full max-w-6xl grid-cols-1 gap-5 border border-white/15 bg-[#0d120f]/95 p-6 md:grid-cols-12">
              <div className="flex flex-col gap-2 md:col-span-5 max-h-[540px] overflow-y-auto pr-1">
                <div className="mb-1 flex items-center justify-between">
                  <span className="font-display text-xl font-bold tracking-wide text-white">
                    Операции кампании (10)
                  </span>
                  <button
                    onClick={() => setSubView('home')}
                    className="flex items-center gap-1 text-xs text-[#9aa596] hover:text-white cursor-pointer"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" /> Назад
                  </button>
                </div>
                {MISSIONS.map((m) => {
                  const unlocked =
                    m.index <= save.highestUnlockedMission ||
                    save.completedMissions.includes(m.index);
                  const done = save.completedMissions.includes(m.index);
                  const active = selectedMission === m.index;
                  return (
                    <button
                      key={m.index}
                      onClick={() => setSelectedMission(m.index)}
                      className={`flex items-center justify-between border p-3 text-left transition-colors cursor-pointer ${
                        active
                          ? 'border-[#7be495]/60 bg-[#18261d]'
                          : 'border-white/10 bg-[#131915] hover:border-white/25'
                      }`}
                    >
                      <div>
                        <div className="font-mono-tabular text-[11px] text-[#9aa596]">
                          {m.code} · {m.subtitle}
                        </div>
                        <div className="text-sm font-semibold text-white">{m.title}</div>
                      </div>
                      {done ? (
                        <Check className="h-4 w-4 text-[#7be495] shrink-0" />
                      ) : !unlocked ? (
                        <Lock className="h-4 w-4 text-[#6d766b] shrink-0" />
                      ) : null}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-col justify-between border-t border-white/10 pt-4 md:col-span-7 md:border-l md:border-t-0 md:pl-6 md:pt-0">
                {(() => {
                  const m = MISSIONS[selectedMission] ?? MISSIONS[0];
                  const unlocked =
                    m.index <= save.highestUnlockedMission ||
                    save.completedMissions.includes(m.index);
                  const weatherLabel =
                    WEATHER_OPTIONS.find((w) => w.id === m.weather)?.label ?? m.weather;
                  const timeLabel =
                    TIME_OF_DAY_OPTIONS.find((t) => t.id === m.timeOfDay)?.label ?? m.timeOfDay;
                  return (
                    <>
                      <div>
                        <div className="font-mono-tabular text-xs text-[#d9a441]">
                          {m.code} · {m.zoneLabel} · Награда +{m.xpReward} XP
                        </div>
                        <h3 className="mt-1 font-display text-3xl font-bold text-white">{m.title}</h3>
                        <p className="mt-3 text-sm leading-relaxed text-[#cfd6cc]">{m.briefing}</p>

                        <div className="mt-4 border-t border-white/10 pt-3">
                          <div className="text-xs font-semibold text-[#9aa596] mb-2">
                            Этапы операции
                          </div>
                          <div className="flex flex-col gap-1.5 text-xs text-[#cfd6cc]">
                            {m.stages.map((st, idx) => (
                              <div key={st.id}>
                                {idx + 1}. {st.title} —{' '}
                                <span className="text-[#8d9689]">{st.description}</span>
                              </div>
                            ))}
                            {m.sideObjective && (
                              <div className="mt-1 text-[#d9a441]">
                                Побочная цель: {m.sideObjective.title} (+{m.sideObjective.xpBonus} XP)
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="mt-4 border-t border-white/10 pt-3">
                          <div className="text-xs font-semibold text-[#9aa596] mb-2">
                            Назначенный отряд
                          </div>
                          <div className="grid grid-cols-5 gap-1.5 font-mono-tabular text-[11px]">
                            {activeSquadMembers.map((s) => (
                              <div key={s.id} className="border border-white/10 bg-[#121814] px-2 py-1.5">
                                <div className="font-semibold text-white truncate">{s.callsign}</div>
                                <div className="text-[10px] text-[#8d9689] truncate">
                                  {s.roleTitle}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="mt-6 flex items-center justify-between gap-3">
                        <span className="text-xs text-[#9aa596]">
                          {weatherLabel} · {timeLabel}
                        </span>
                        <button
                          onClick={() => onStartMission(m.index)}
                          disabled={!unlocked}
                          className={`px-6 py-3 text-sm font-semibold transition-colors whitespace-nowrap ${
                            unlocked
                              ? 'bg-[#436541] border border-[#7be495]/40 text-white hover:bg-[#527a4f] cursor-pointer'
                              : 'bg-[#1a201c] text-[#6a7268] cursor-not-allowed'
                          }`}
                        >
                          {unlocked ? 'Начать операцию' : 'Заблокировано (пройдите предыдущую)'}
                        </button>
                      </div>
                    </>
                  );
                })()}
              </div>
            </div>
          )}

          {/* MODES & MAPS VIEW (9 MODES × 11 MAPS) */}
          {subView === 'modes' && (
            <div className="grid w-full max-w-6xl grid-cols-1 gap-5 border border-white/15 bg-[#0d120f]/95 p-6 lg:grid-cols-12">
              <div className="lg:col-span-4 flex flex-col gap-2 max-h-[540px] overflow-y-auto pr-1">
                <div className="font-display text-lg font-bold text-white mb-1">
                  1. Игровой режим (9)
                </div>
                {GAME_MODES.map((gm) => (
                  <button
                    key={gm.id}
                    onClick={() => setSelectedMode(gm.id)}
                    className={`border p-3 text-left transition-colors cursor-pointer ${
                      selectedMode === gm.id
                        ? 'border-[#7be495]/65 bg-[#18261d]'
                        : 'border-white/10 bg-[#131915] hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-white">{gm.name}</span>
                      <span className="text-[11px] text-[#d9a441]">{gm.shortLabel}</span>
                    </div>
                    <p className="mt-1 text-xs text-[#9aa596] line-clamp-2">{gm.description}</p>
                  </button>
                ))}
              </div>

              <div className="lg:col-span-4 flex flex-col gap-2 max-h-[540px] overflow-y-auto pr-1">
                <div className="font-display text-lg font-bold text-white mb-1">
                  2. Локация и биом (11)
                </div>
                {MAPS_CATALOG.map((mp) => (
                  <button
                    key={mp.id}
                    onClick={() => handleSelectMap(mp.id)}
                    className={`border p-3 text-left transition-colors cursor-pointer ${
                      selectedMap === mp.id
                        ? 'border-[#7be495]/65 bg-[#18261d]'
                        : 'border-white/10 bg-[#131915] hover:border-white/25'
                    }`}
                  >
                    <div className="text-sm font-semibold text-white">{mp.name}</div>
                    <div className="text-[11px] text-[#9aa596]">{mp.subtitle}</div>
                  </button>
                ))}
              </div>

              <div className="lg:col-span-4 flex flex-col justify-between border-t border-white/10 pt-4 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
                <div>
                  <div className="text-xs text-[#d9a441]">{selectedModeMeta.name}</div>
                  <h3 className="mt-1 font-display text-2xl font-bold text-white">
                    {selectedMapMeta.name}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-[#cfd6cc]">
                    {selectedMapMeta.description}
                  </p>
                  <div className="mt-3 text-xs text-[#9aa596]">
                    Особенности: <span className="text-[#e5e8e3]">{selectedMapMeta.tacticalFeatures}</span>
                  </div>
                  <div className="mt-2 text-xs text-[#9aa596]">
                    Техника в секторе:{' '}
                    <span className="text-[#e5e8e3]">
                      {selectedMapMeta.vehicles.map((v) => VEHICLES_CATALOG[v].shortName).join(', ')}
                    </span>
                  </div>

                  <div className="mt-4 border-t border-white/10 pt-3">
                    <div className="text-xs font-semibold text-[#9aa596] mb-2">Погодные условия</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {WEATHER_OPTIONS.map((w) => (
                        <button
                          key={w.id}
                          onClick={() => setSelectedWeather(w.id)}
                          className={`border py-1.5 px-2 text-xs text-left cursor-pointer ${
                            selectedWeather === w.id
                              ? 'border-[#7be495] bg-[#1a291f] text-white'
                              : 'border-white/12 bg-[#141a16] text-[#9aa596]'
                          }`}
                        >
                          {w.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="mt-4 border-t border-white/10 pt-3">
                    <div className="text-xs font-semibold text-[#9aa596] mb-2">Время суток</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {TIME_OF_DAY_OPTIONS.map((t) => (
                        <button
                          key={t.id}
                          onClick={() => setSelectedTime(t.id)}
                          className={`border py-1.5 px-2 text-xs text-left cursor-pointer ${
                            selectedTime === t.id
                              ? 'border-[#7be495] bg-[#1a291f] text-white'
                              : 'border-white/12 bg-[#141a16] text-[#9aa596]'
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="mt-5 border-t border-white/10 pt-4">
                  <div className="mb-3 text-xs text-[#9aa596]">
                    Задача: <span className="text-white">{selectedModeMeta.objectiveSummary}</span>
                  </div>
                  <button
                    onClick={() => {
                      if (selectedMode === 'campaign') {
                        onStartMission(save.lastMissionIndex);
                      } else {
                        onLaunchOperation({
                          mode: selectedMode,
                          mapId: selectedMap,
                          missionIndex: 99,
                          weather: selectedWeather,
                          timeOfDay: selectedTime,
                        });
                      }
                    }}
                    className="flex w-full items-center justify-center gap-2 bg-[#436541] border border-[#7be495]/45 py-3 text-sm font-semibold text-white hover:bg-[#527a4f] transition-colors cursor-pointer"
                  >
                    <Play className="h-4 w-4" />
                    <span>Высадиться в сектор</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* SQUAD MANAGEMENT VIEW */}
          {subView === 'squad' && (
            <div className="grid w-full max-w-6xl grid-cols-1 gap-5 border border-white/15 bg-[#0d120f]/95 p-6 lg:grid-cols-12">
              <div className="lg:col-span-5 flex flex-col gap-2 max-h-[540px] overflow-y-auto pr-1">
                <div className="flex items-center justify-between mb-1">
                  <span className="font-display text-xl font-bold text-white">
                    Состав отряда ({save.activeSquadIds.length}/5 в группе)
                  </span>
                </div>
                {save.squadRoster.map((m) => {
                  const inSquad = save.activeSquadIds.includes(m.id);
                  const selected = selectedMember?.id === m.id;
                  return (
                    <div
                      key={m.id}
                      onClick={() => setSelectedSquadMemberId(m.id)}
                      className={`flex items-center justify-between border p-3 transition-colors cursor-pointer ${
                        selected
                          ? 'border-[#7be495]/65 bg-[#18261d]'
                          : 'border-white/10 bg-[#131915] hover:border-white/25'
                      }`}
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-white">{m.callsign}</span>
                          <span className="text-xs text-[#9aa596]">· {m.roleTitle}</span>
                        </div>
                        <div className="mt-0.5 font-mono-tabular text-[11px] text-[#8d9689]">
                          Ур. {m.level} · {SQUAD_BEHAVIOR_LABELS[m.behavior]} ·{' '}
                          {PRIMARY_WEAPONS[m.weapon].name}
                        </div>
                      </div>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleActiveSquadMember(m.id);
                        }}
                        className={`px-3 py-1.5 text-xs font-medium border cursor-pointer shrink-0 ${
                          inSquad
                            ? 'border-[#7be495]/50 bg-[#24422a] text-white'
                            : 'border-white/15 bg-[#111612] text-[#9aa596] hover:text-white'
                        }`}
                      >
                        {inSquad ? 'В строю' : 'В резерве'}
                      </button>
                    </div>
                  );
                })}
              </div>

              {selectedMember && (
                <div className="lg:col-span-7 flex flex-col justify-between border-t border-white/10 pt-4 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
                  <div>
                    <div className="flex items-center justify-between border-b border-white/10 pb-3">
                      <div>
                        <div className="text-xs text-[#d9a441]">
                          {SQUAD_CLASSES[selectedMember.classId].label} · Уровень{' '}
                          {selectedMember.level} ({selectedMember.xp} XP)
                        </div>
                        <h3 className="font-display text-3xl font-bold text-white">
                          {selectedMember.callsign}
                        </h3>
                      </div>
                      <button
                        onClick={() => toggleActiveSquadMember(selectedMember.id)}
                        className={`px-4 py-2 text-xs font-semibold border cursor-pointer ${
                          save.activeSquadIds.includes(selectedMember.id)
                            ? 'border-[#7be495]/50 bg-[#24422a] text-white'
                            : 'border-white/15 bg-[#151c18] text-[#cfd6cc]'
                        }`}
                      >
                        {save.activeSquadIds.includes(selectedMember.id)
                          ? 'Убрать из отряда'
                          : 'Включить в отряд'}
                      </button>
                    </div>

                    <p className="mt-3 text-sm text-[#cfd6cc]">
                      {SQUAD_CLASSES[selectedMember.classId].summary}
                    </p>

                    <div className="mt-4 grid grid-cols-3 gap-3 border border-white/10 bg-[#111713] p-3 font-mono-tabular text-xs">
                      <div>
                        <div className="text-[#8d9689]">Здоровье</div>
                        <div className="text-white font-semibold">
                          {135 + selectedMember.maxHpBonus + (selectedMember.level - 1) * 6} HP
                        </div>
                      </div>
                      <div>
                        <div className="text-[#8d9689]">Точность</div>
                        <div className="text-white font-semibold">
                          +{Math.round((selectedMember.accuracyBonus + (selectedMember.level - 1) * 0.02) * 100)}%
                        </div>
                      </div>
                      <div>
                        <div className="text-[#8d9689]">Мобильность</div>
                        <div className="text-white font-semibold">
                          {selectedMember.speedBonus >= 0 ? '+' : ''}
                          {selectedMember.speedBonus.toFixed(1)} м/с
                        </div>
                      </div>
                    </div>

                    <div className="mt-4">
                      <div className="text-xs font-semibold text-[#9aa596] mb-1.5">
                        Тактическая модель поведения ИИ
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {(Object.keys(SQUAD_BEHAVIOR_LABELS) as SquadBehaviorType[]).map((beh) => (
                          <button
                            key={beh}
                            onClick={() => updateMemberField(selectedMember.id, 'behavior', beh)}
                            className={`border py-2 px-3 text-xs text-left cursor-pointer ${
                              selectedMember.behavior === beh
                                ? 'border-[#7be495] bg-[#1a291f] text-white'
                                : 'border-white/12 bg-[#141a16] text-[#9aa596]'
                            }`}
                          >
                            {SQUAD_BEHAVIOR_LABELS[beh]}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="mt-4 grid grid-cols-2 gap-4">
                      <div>
                        <div className="text-xs font-semibold text-[#9aa596] mb-1.5">Вооружение</div>
                        <div className="grid grid-cols-2 gap-1.5">
                          {(Object.keys(PRIMARY_WEAPONS) as PrimaryWeaponId[]).map((wId) => (
                            <button
                              key={wId}
                              onClick={() => updateMemberField(selectedMember.id, 'weapon', wId)}
                              className={`border py-1.5 px-2 text-xs text-left cursor-pointer truncate ${
                                selectedMember.weapon === wId
                                  ? 'border-[#7be495] bg-[#1a291f] text-white'
                                  : 'border-white/12 bg-[#141a16] text-[#9aa596]'
                              }`}
                            >
                              {PRIMARY_WEAPONS[wId].name}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <div className="text-xs font-semibold text-[#9aa596] mb-1.5">Шлем</div>
                        <div className="grid grid-cols-2 gap-1.5">
                          {(Object.keys(HELMETS) as HelmetId[]).map((hId) => (
                            <button
                              key={hId}
                              onClick={() => updateMemberField(selectedMember.id, 'helmet', hId)}
                              className={`border py-1.5 px-2 text-xs text-left cursor-pointer truncate ${
                                selectedMember.helmet === hId
                                  ? 'border-[#7be495] bg-[#1a291f] text-white'
                                  : 'border-white/12 bg-[#141a16] text-[#9aa596]'
                              }`}
                            >
                              {HELMETS[hId].name}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <div className="text-xs font-semibold text-[#9aa596] mb-1.5">Бронежилет</div>
                        <div className="grid grid-cols-3 gap-1.5">
                          {(Object.keys(VESTS) as VestId[]).map((vId) => (
                            <button
                              key={vId}
                              onClick={() => updateMemberField(selectedMember.id, 'vest', vId)}
                              className={`border py-1.5 px-2 text-xs text-left cursor-pointer truncate ${
                                selectedMember.vest === vId
                                  ? 'border-[#7be495] bg-[#1a291f] text-white'
                                  : 'border-white/12 bg-[#141a16] text-[#9aa596]'
                              }`}
                            >
                              {VESTS[vId].name}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <div className="text-xs font-semibold text-[#9aa596] mb-1.5">Рюкзак</div>
                        <div className="grid grid-cols-2 gap-1.5">
                          {(Object.keys(BACKPACKS) as BackpackId[]).map((bId) => (
                            <button
                              key={bId}
                              onClick={() => updateMemberField(selectedMember.id, 'backpack', bId)}
                              className={`border py-1.5 px-2 text-xs text-left cursor-pointer truncate ${
                                selectedMember.backpack === bId
                                  ? 'border-[#7be495] bg-[#1a291f] text-white'
                                  : 'border-white/12 bg-[#141a16] text-[#9aa596]'
                              }`}
                            >
                              {BACKPACKS[bId].name}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 3D CHARACTER CUSTOMIZATION STUDIO */}
          {subView === 'loadout' && (
            <CharacterStudio
              save={save}
              onApplyLoadout={onUpdateLoadout}
              onSavePreset={onSavePreset}
              onBack={() => setSubView('home')}
            />
          )}

          {/* DOSSIER: STATS, ACHIEVEMENTS, JOURNAL */}
          {subView === 'dossier' && (
            <div className="flex w-full max-w-6xl flex-col gap-4 border border-white/15 bg-[#0d120f]/95 p-6">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <h2 className="font-display text-2xl font-bold text-white">
                  Личное дело бойца и журнал операций
                </h2>
                <div className="flex items-center gap-2">
                  {(
                    [
                      ['stats', 'Статистика'],
                      ['achievements', `Достижения (${save.achievements.length}/${ACHIEVEMENTS_CATALOG.length})`],
                      ['journal', `Журнал (${save.journal.length})`],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      onClick={() => setDossierTab(id)}
                      className={`px-3.5 py-1.5 text-xs font-medium border cursor-pointer whitespace-nowrap ${
                        dossierTab === id
                          ? 'border-[#7be495]/65 bg-[#18261d] text-white'
                          : 'border-white/12 bg-[#121814] text-[#9aa596] hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {dossierTab === 'stats' && (
                <div className="grid grid-cols-2 gap-3 md:grid-cols-3 font-mono-tabular">
                  {[
                    ['Ликвидировано целей', save.stats.totalKills],
                    ['Попаданий в голову', save.stats.headshots],
                    ['Сбито БПЛА и FPV', save.stats.dronesDestroyed],
                    ['Подавлено станций РЭБ', save.stats.jammersDisabled],
                    ['Выполнено операций', save.stats.missionsCompleted],
                    ['Освоено режимов', `${save.stats.modesPlayed} / 9`],
                    ['Пробег на технике', `${save.stats.vehiclesDrivenMeters} м`],
                    ['Эвакуировано бойцов', save.stats.survivorsRescued],
                    ['Боевое время', formatPlaytime(save.stats.playTimeSeconds)],
                  ].map(([label, value]) => (
                    <div key={String(label)} className="border border-white/10 bg-[#121814] p-4">
                      <div className="text-xs text-[#9aa596]">{label}</div>
                      <div className="mt-1 text-2xl font-bold text-white">{value}</div>
                    </div>
                  ))}
                </div>
              )}

              {dossierTab === 'achievements' && (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3 max-h-[440px] overflow-y-auto pr-1">
                  {ACHIEVEMENTS_CATALOG.map((ach) => {
                    const unlocked = save.achievements.includes(ach.id);
                    return (
                      <div
                        key={ach.id}
                        className={`border p-4 ${
                          unlocked
                            ? 'border-[#7be495]/55 bg-[#162219]'
                            : 'border-white/10 bg-[#121713] opacity-70'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="flex items-center gap-1.5 text-xs font-semibold text-[#d9a441]">
                            <Award className="h-3.5 w-3.5" />+{ach.xpReward} XP
                          </span>
                          {unlocked ? (
                            <Check className="h-4 w-4 text-[#7be495]" />
                          ) : (
                            <Lock className="h-3.5 w-3.5 text-[#6d766b]" />
                          )}
                        </div>
                        <div className="mt-1.5 text-sm font-semibold text-white">{ach.title}</div>
                        <p className="mt-1 text-xs text-[#adb5a9]">{ach.description}</p>
                      </div>
                    );
                  })}
                </div>
              )}

              {dossierTab === 'journal' && (
                <div className="flex flex-col gap-2 max-h-[440px] overflow-y-auto pr-1">
                  {save.journal.length === 0 ? (
                    <div className="border border-white/10 bg-[#121814] p-8 text-center text-sm text-[#9aa596]">
                      Записей пока нет. Завершите первую операцию, чтобы пополнить боевой журнал.
                    </div>
                  ) : (
                    save.journal.map((entry) => (
                      <div
                        key={entry.id}
                        className="flex flex-wrap items-center justify-between gap-2 border border-white/10 bg-[#121814] p-3.5"
                      >
                        <div>
                          <div className="flex items-center gap-2 text-xs text-[#9aa596]">
                            <span>{entry.date}</span>
                            <span>·</span>
                            <span
                              className={
                                entry.outcome === 'win' ? 'text-[#7be495]' : 'text-[#eb5757]'
                              }
                            >
                              {entry.outcome === 'win' ? 'Успех' : 'Провал'}
                            </span>
                          </div>
                          <div className="text-sm font-semibold text-white">{entry.title}</div>
                          <div className="text-xs text-[#adb5a9]">{entry.summary}</div>
                          {entry.choiceMade && (
                            <div className="mt-1 text-xs text-[#d9a441]">
                              Решение: {entry.choiceMade}
                            </div>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}

          {/* SETTINGS VIEW */}
          {subView === 'settings' && (
            <div className="w-full max-w-3xl border border-white/15 bg-[#0e1310]/95 p-6">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <h2 className="flex items-center gap-2 font-display text-2xl font-bold tracking-wide text-white">
                  <Sliders className="h-5 w-5 text-[#7be495]" />
                  <span>Настройки графики, звука и боя</span>
                </h2>
                <button
                  onClick={() => {
                    if (inGameSettingsOnly && onCloseSettingsOnly) onCloseSettingsOnly();
                    else setSubView('home');
                  }}
                  className="flex items-center gap-1 text-xs text-[#9aa596] hover:text-white cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Назад
                </button>
              </div>

              <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <label className="block text-xs text-[#9aa596] mb-1.5">
                    Сложность ИИ противников
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        ['recruit', 'Новобранец'],
                        ['soldier', 'Боец'],
                        ['veteran', 'Ветеран'],
                      ] as [DifficultyLevel, string][]
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        onClick={() => applySettings({ ...draftSettings, difficulty: val })}
                        className={`py-2 text-xs font-medium border cursor-pointer ${
                          draftSettings.difficulty === val
                            ? 'border-[#7be495] bg-[#1a291f] text-white'
                            : 'border-white/12 bg-[#141a16] text-[#9aa596]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-[#9aa596] mb-1.5">Качество графики</label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        ['low', 'Низкое'],
                        ['medium', 'Среднее'],
                        ['high', 'Высокое'],
                      ] as [GraphicsQuality, string][]
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        onClick={() => applySettings({ ...draftSettings, graphicsQuality: val })}
                        className={`py-2 text-xs font-medium border cursor-pointer ${
                          draftSettings.graphicsQuality === val
                            ? 'border-[#7be495] bg-[#1a291f] text-white'
                            : 'border-white/12 bg-[#141a16] text-[#9aa596]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="flex justify-between text-xs text-[#9aa596] mb-1">
                    <span>Угол обзора (FOV)</span>
                    <span className="font-mono-tabular text-white">{draftSettings.fov}°</span>
                  </label>
                  <input
                    type="range"
                    min={60}
                    max={100}
                    value={draftSettings.fov}
                    onChange={(e) => applySettings({ ...draftSettings, fov: Number(e.target.value) })}
                    className="w-full accent-[#6fcf97]"
                  />
                </div>

                <div>
                  <label className="flex justify-between text-xs text-[#9aa596] mb-1">
                    <span>Чувствительность мыши</span>
                    <span className="font-mono-tabular text-white">
                      {draftSettings.mouseSensitivity.toFixed(1)}
                    </span>
                  </label>
                  <input
                    type="range"
                    min={0.3}
                    max={2.5}
                    step={0.1}
                    value={draftSettings.mouseSensitivity}
                    onChange={(e) =>
                      applySettings({ ...draftSettings, mouseSensitivity: Number(e.target.value) })
                    }
                    className="w-full accent-[#6fcf97]"
                  />
                </div>

                <div>
                  <label className="flex justify-between text-xs text-[#9aa596] mb-1">
                    <span>Общая громкость</span>
                    <span className="font-mono-tabular text-white">
                      {Math.round(draftSettings.masterVolume * 100)}%
                    </span>
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={draftSettings.masterVolume}
                    onChange={(e) =>
                      applySettings({ ...draftSettings, masterVolume: Number(e.target.value) })
                    }
                    className="w-full accent-[#6fcf97]"
                  />
                </div>

                <div>
                  <label className="flex justify-between text-xs text-[#9aa596] mb-1">
                    <span>Громкость эффектов (SFX)</span>
                    <span className="font-mono-tabular text-white">
                      {Math.round(draftSettings.sfxVolume * 100)}%
                    </span>
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={draftSettings.sfxVolume}
                    onChange={(e) =>
                      applySettings({ ...draftSettings, sfxVolume: Number(e.target.value) })
                    }
                    className="w-full accent-[#6fcf97]"
                  />
                </div>

                <div>
                  <label className="flex justify-between text-xs text-[#9aa596] mb-1">
                    <span>Громкость рации</span>
                    <span className="font-mono-tabular text-white">
                      {Math.round(draftSettings.radioVolume * 100)}%
                    </span>
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={draftSettings.radioVolume}
                    onChange={(e) =>
                      applySettings({ ...draftSettings, radioVolume: Number(e.target.value) })
                    }
                    className="w-full accent-[#6fcf97]"
                  />
                </div>

                <div>
                  <label className="flex justify-between text-xs text-[#9aa596] mb-1">
                    <span>Громкость музыки</span>
                    <span className="font-mono-tabular text-white">
                      {Math.round((draftSettings.musicVolume ?? 0.45) * 100)}%
                    </span>
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={draftSettings.musicVolume ?? 0.45}
                    onChange={(e) =>
                      applySettings({ ...draftSettings, musicVolume: Number(e.target.value) })
                    }
                    className="w-full accent-[#6fcf97]"
                  />
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-4">
                <label className="flex items-center gap-2.5 text-sm text-[#cfd6cc] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draftSettings.rainEnabled}
                    onChange={(e) =>
                      applySettings({ ...draftSettings, rainEnabled: e.target.checked })
                    }
                    className="accent-[#6fcf97]"
                  />
                  <span>Эффекты осадков и капель</span>
                </label>

                <button
                  onClick={toggleFullscreen}
                  className="border border-white/15 bg-[#161c18] px-4 py-2 text-xs font-medium text-white hover:bg-[#222c26] cursor-pointer"
                >
                  Полный экран
                </button>
              </div>
            </div>
          )}

          {/* CONTROLS VIEW */}
          {subView === 'controls' && (
            <div className="w-full max-w-4xl border border-white/15 bg-[#0e1310]/95 p-6">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <h2 className="flex items-center gap-2 font-display text-2xl font-bold tracking-wide text-white">
                  <Shield className="h-5 w-5 text-[#7be495]" />
                  <span>Управление и боевые механики</span>
                </h2>
                <button
                  onClick={() => setSubView('home')}
                  className="flex items-center gap-1 text-xs text-[#9aa596] hover:text-white cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Назад
                </button>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-x-8 gap-y-2 text-xs md:grid-cols-2">
                {[
                  ['W A S D', 'Передвижение / Вождение техники / Полёт БПЛА'],
                  ['Shift', 'Бег / Форсаж техники'],
                  ['Ctrl / C', 'Присесть / Снижение вертолёта и БПЛА'],
                  ['Z', 'Положение лёжа (снижает заметность и отдачу)'],
                  ['Пробел', 'Прыжок / Набор высоты (Ми-8 и БПЛА)'],
                  ['ЛКМ / ПКМ', 'Огонь (и пушка БТР) / Прицел (Зум, метка на БПЛА)'],
                  ['R / B / I', 'Перезарядка / Режим огня / Осмотр оружия'],
                  ['1 / 2 / 3', 'Основное / Пистолет / Планшет БПЛА'],
                  ['V / H', 'Бросить гранату / Применить аптечку'],
                  ['L / N', 'Тактический фонарь / Прибор ночного видения (ПНВ)'],
                  ['E', 'Взаимодействие (техника, двери, РЭБ, ящики, помощь)'],
                  ['Q / G', 'Разведдрон / Ударный FPV-дрон'],
                  ['Tab / F1–F6', 'Командование отрядом и быстрые приказы'],
                  ['F7 / F8', 'Выбор варианта решения в сюжетных развилках'],
                  ['M', 'Большая тактическая карта (клик — маршрут отряду)'],
                  ['Esc', 'Пауза и настройки'],
                ].map(([key, label]) => (
                  <div
                    key={key}
                    className="flex items-center justify-between border-b border-white/8 py-1.5"
                  >
                    <span className="text-[#cfd6cc]">{label}</span>
                    <span className="font-mono-tabular font-semibold text-[#d9a441]">{key}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </main>

        {/* Quiet bottom line */}
        <footer className="flex items-center justify-between border-t border-white/10 pt-3 text-xs text-[#7d877a]">
          <span>
            11 карт: Лес · Каньон · Деревня · Город · База · Промзона · Перевал · Поля · Порт · Аэродром · Вокзал
          </span>
          <span className="font-mono-tabular">
            Пройдено кампании: {save.completedMissions.length} / {MISSIONS.length}
          </span>
        </footer>
      </div>
    </div>
  );
};
