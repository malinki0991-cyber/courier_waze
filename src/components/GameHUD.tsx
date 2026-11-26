import React, { useEffect, useRef, useState } from 'react';
import {
  Battery,
  Crosshair,
  Flashlight,
  Gamepad2,
  HeartPulse,
  Map as MapIcon,
  MessageSquare,
  Mic,
  MicOff,
  Navigation,
  Pause,
  Radio,
  RotateCw,
  Send,
  Shield,
  ShieldAlert,
  Shovel,
  Skull,
  Truck,
  Users,
  Wifi,
  Wrench,
} from 'lucide-react';
import { PLACEABLE_CATALOG, SOIL_LABELS } from '../game/interactiveModels';
import { HudSnapshot, PlaceableObjectType, SoilType, WeaponSlot } from '../game/types';
import { ChatMessagePayload } from '../shared/multiplayer';
import { MinimapCanvas } from './MinimapCanvas';

export type TouchQuickAction =
  | 'interact_down'
  | 'interact_up'
  | 'crouch'
  | 'medkit'
  | 'grenade'
  | 'cycle_weapon'
  | 'recon_drone'
  | 'fpv_drone';

interface GameHUDProps {
  hud: HudSnapshot;
  onLockPointer: () => void;
  onSelectChoice?: (choiceId: string, optionId: string, label: string) => void;
  onSelectBuildItem?: (type: PlaceableObjectType) => void;
  onSelectShovelSoil?: (soil: SoilType) => void;
  onSwitchWeaponSlot?: (slot: WeaponSlot) => void;
  onOpenPause?: () => void;
  onOpenMap?: () => void;
  onOpenSquad?: () => void;
  onTouchMove?: (x: number, y: number, sprint?: boolean) => void;
  onTouchLook?: (dx: number, dy: number) => void;
  onTouchFire?: (pressed: boolean) => void;
  onTouchAim?: (aiming: boolean) => void;
  onTouchReload?: () => void;
  onTouchJump?: () => void;
  onTouchAction?: (action: TouchQuickAction) => void;
  chatOpen?: boolean;
  chatMessages?: ChatMessagePayload[];
  voiceEnabled?: boolean;
  voiceMuted?: boolean;
  onCloseChat?: () => void;
  onSendChat?: (text: string, channel: 'all' | 'team') => void;
  onToggleVoice?: () => void;
}

const STANCE_LABELS = {
  stand: 'СТОЯ',
  crouch: 'ПРИСЕД',
  prone: 'ЛЁЖА',
};

const STATE_LABELS: Record<string, string> = {
  FOLLOW: 'Следует',
  HOLD: 'Держит',
  MOVE: 'Выдвиж.',
  COMBAT: 'В бою',
  COVER: 'Укрытие',
  REVIVING: 'Лечит',
  DOWNED: 'Ранен',
};

const DroneVideoNoiseOverlay: React.FC<{
  interference: number;
  signal: number;
  isFpv: boolean;
}> = ({ interference, signal, isFpv }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let roll = 0;

    const draw = () => {
      roll = (roll + 3) % canvas.height;
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      ctx.fillStyle = isFpv ? 'rgba(0, 0, 0, 0.14)' : 'rgba(10, 30, 18, 0.1)';
      for (let y = 0; y < h; y += 3) {
        ctx.fillRect(0, y, w, 1);
      }

      const staticIntensity = Math.max(0.05, interference);
      const grainCount = Math.floor(staticIntensity * 420);
      for (let i = 0; i < grainCount; i++) {
        const gx = Math.random() * w;
        const gy = Math.random() * h;
        const gw = 4 + Math.random() * (interference > 0.45 ? 48 : 12);
        const lum = Math.random() > 0.5 ? 255 : 20;
        ctx.fillStyle = `rgba(${lum}, ${lum}, ${lum}, ${0.08 + staticIntensity * 0.34})`;
        ctx.fillRect(gx, gy, gw, 1.5);
      }

      if (signal < 75) {
        ctx.fillStyle = `rgba(220, 240, 220, ${Math.min(0.32, (1 - signal / 100) * 0.45)})`;
        ctx.fillRect(0, roll, w, 14);
        ctx.fillRect(0, (roll + h * 0.52) % h, w, 6);
      }

      animId = requestAnimationFrame(draw);
    };

    animId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(animId);
  }, [interference, signal, isFpv]);

  return (
    <canvas
      ref={canvasRef}
      width={640}
      height={360}
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
};

export const GameHUD: React.FC<GameHUDProps> = ({
  hud,
  onLockPointer,
  onSelectChoice,
  onSelectBuildItem,
  onSelectShovelSoil,
  onSwitchWeaponSlot,
  onOpenPause,
  onOpenMap,
  onOpenSquad,
  onTouchMove,
  onTouchLook,
  onTouchFire,
  onTouchAim,
  onTouchReload,
  onTouchJump,
  onTouchAction,
  chatOpen = false,
  chatMessages = [],
  voiceEnabled = false,
  voiceMuted = true,
  onCloseChat,
  onSendChat,
  onToggleVoice,
}) => {
  const [chatDraft, setChatDraft] = useState('');
  const [chatChannel, setChatChannel] = useState<'all' | 'team'>('all');

  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280
  );
  const [isCoarsePointer, setIsCoarsePointer] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia?.('(pointer: coarse)').matches ?? false;
  });
  const [manualTouchEnabled, setManualTouchEnabled] = useState<boolean | null>(null);

  // Virtual joystick + look pad state
  const [stickKnob, setStickKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const stickPointerIdRef = useRef<number | null>(null);
  const stickCenterRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const lookPointerRef = useRef<{ id: number; x: number; y: number } | null>(null);

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    const mq = window.matchMedia?.('(pointer: coarse)');
    const onMq = () => setIsCoarsePointer(Boolean(mq?.matches));
    window.addEventListener('resize', onResize);
    mq?.addEventListener?.('change', onMq);
    return () => {
      window.removeEventListener('resize', onResize);
      mq?.removeEventListener?.('change', onMq);
    };
  }, []);

  const touchActive = manualTouchEnabled ?? (isCoarsePointer || viewportWidth < 900);
  const compactMobile = viewportWidth < 768;

  // Release touch movement/fire cleanly if HUD unmounts or touch mode toggles off
  useEffect(() => {
    if (!touchActive) {
      onTouchMove?.(0, 0, false);
      onTouchFire?.(false);
    }
  }, [touchActive, onTouchMove, onTouchFire]);

  const activeObj = hud.objectives.find((o) => !o.completed);
  const spreadPx = Math.min(28, Math.max(4, Math.round(hud.crosshairSpread)));

  const formatTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const headingDeg = ((Math.round((-hud.playerYaw * 180) / Math.PI) % 360) + 360) % 360;
  const objBearingDeg = activeObj
    ? ((Math.round(
        (Math.atan2(activeObj.targetX - hud.playerX, -(activeObj.targetZ - hud.playerZ)) * 180) /
          Math.PI
      ) %
        360) +
        360) %
      360
    : null;
  const wpBearingDeg = hud.squadWaypoint
    ? ((Math.round(
        (Math.atan2(
          hud.squadWaypoint.x - hud.playerX,
          -(hud.squadWaypoint.z - hud.playerZ)
        ) *
          180) /
          Math.PI
      ) %
        360) +
        360) %
      360
    : null;

  const angleDiff = (a: number, b: number) => {
    let d = a - b;
    while (d > 180) d -= 360;
    while (d < -180) d += 360;
    return d;
  };

  const cardinalLabel = (deg: number): string | null => {
    if (deg === 0) return 'С';
    if (deg === 45) return 'СВ';
    if (deg === 90) return 'В';
    if (deg === 135) return 'ЮВ';
    if (deg === 180) return 'Ю';
    if (deg === 225) return 'ЮЗ';
    if (deg === 270) return 'З';
    if (deg === 315) return 'СЗ';
    return null;
  };

  const compassTicks = Array.from({ length: 24 }, (_, idx) => idx * 15);
  const signalBars = Math.ceil(hud.signalStrength / 20);
  const aliveSquadCount = hud.squad.filter((s) => s.state !== 'DOWNED').length;
  const isDroneCam = hud.cameraMode === 'recon_drone' || hud.cameraMode === 'fpv_drone';
  const isThermalAiming =
    hud.cameraMode === 'fps' && hud.isAiming && hud.opticName.toLowerCase().includes('тепло');

  // Virtual Thumbstick Handlers
  const maxStickRadius = 42;
  const handleStickStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    stickPointerIdRef.current = e.pointerId;
    stickCenterRef.current = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
    updateStickFromPointer(e.clientX, e.clientY);
  };

  const updateStickFromPointer = (clientX: number, clientY: number) => {
    const dx = clientX - stickCenterRef.current.x;
    const dy = clientY - stickCenterRef.current.y;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(maxStickRadius, dist);
    const angle = Math.atan2(dy, dx);
    const kx = dist > 0.001 ? Math.cos(angle) * clampedDist : 0;
    const ky = dist > 0.001 ? Math.sin(angle) * clampedDist : 0;
    setStickKnob({ x: kx, y: ky });

    const nx = kx / maxStickRadius;
    const fwd = -ky / maxStickRadius;
    const sprint = fwd > 0.72 && clampedDist >= maxStickRadius * 0.85;
    onTouchMove?.(nx, fwd, sprint);
  };

  const handleStickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    updateStickFromPointer(e.clientX, e.clientY);
  };

  const handleStickEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    stickPointerIdRef.current = null;
    setStickKnob({ x: 0, y: 0 });
    onTouchMove?.(0, 0, false);
  };

  // Right-side Touch Look Pad Handlers
  const handleLookDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerRef.current !== null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    lookPointerRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };

  const handleLookMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const cur = lookPointerRef.current;
    if (!cur || cur.id !== e.pointerId) return;
    const dx = e.clientX - cur.x;
    const dy = e.clientY - cur.y;
    cur.x = e.clientX;
    cur.y = e.clientY;
    onTouchLook?.(dx * 1.45, dy * 1.45);
  };

  const handleLookUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerRef.current?.id === e.pointerId) {
      lookPointerRef.current = null;
    }
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden text-[#e6ebe4]">
      {/* Right-half invisible touch look surface when touch controls active */}
      {touchActive && (
        <div
          className="touch-pad pointer-events-auto absolute inset-y-0 right-0 left-[40%]"
          onPointerDown={handleLookDown}
          onPointerMove={handleLookMove}
          onPointerUp={handleLookUp}
          onPointerCancel={handleLookUp}
        />
      )}

      {/* Night Vision Phosphor Overlay */}
      {hud.nvgActive && hud.cameraMode === 'fps' && (
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at center, rgba(64, 210, 110, 0.14) 35%, rgba(8, 36, 18, 0.72) 100%)',
            mixBlendMode: 'screen',
          }}
        />
      )}

      {/* Thermal Optic Aim Overlay */}
      {isThermalAiming && (
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at center, rgba(40, 140, 210, 0.16) 28%, rgba(6, 12, 18, 0.84) 68%)',
          }}
        />
      )}

      {hud.damageFlashTimer > 0 && (
        <div
          className="absolute inset-0 transition-opacity duration-150"
          style={{
            opacity: Math.min(0.72, hud.damageFlashTimer * 1.85),
            background:
              'radial-gradient(circle at center, transparent 44%, rgba(165, 24, 20, 0.88) 100%)',
          }}
        />
      )}

      {hud.damageDirectionAngle !== null && hud.damageFlashTimer > 0 && (
        <div
          className="absolute left-1/2 top-1/2 h-48 w-48"
          style={{
            transform: `translate(-50%, -50%) rotate(${hud.damageDirectionAngle}rad)`,
          }}
        >
          <div className="mx-auto h-3.5 w-14 bg-gradient-to-b from-red-500 to-red-500/20" />
        </div>
      )}

      {hud.cameraMode === 'fps' && hud.ewInterference > 0.22 && (
        <div
          className="absolute inset-0 overflow-hidden"
          style={{ opacity: Math.min(0.6, hud.ewInterference * 0.65) }}
        >
          <div
            className="absolute inset-0"
            style={{
              backgroundImage:
                'repeating-linear-gradient(0deg, rgba(255,255,255,0.08) 0px, rgba(0,0,0,0.28) 2px, transparent 4px)',
            }}
          />
          <div className="ew-scanline absolute inset-x-0 h-20 bg-gradient-to-b from-transparent via-amber-400/20 to-transparent" />
        </div>
      )}

      {/* DRONE CAMERA OVERLAY */}
      {isDroneCam && (
        <div className="absolute inset-0 border-2 border-emerald-400/35">
          <DroneVideoNoiseOverlay
            interference={hud.ewInterference}
            signal={hud.signalStrength}
            isFpv={hud.cameraMode === 'fpv_drone'}
          />

          <div className="absolute inset-x-0 top-14 flex justify-center px-3">
            <div className="border border-emerald-400/45 bg-[#090e0b]/92 px-3 sm:px-4 py-1.5 font-mono-tabular text-[10px] sm:text-xs tracking-wider text-emerald-300 text-center">
              {hud.cameraMode === 'recon_drone'
                ? `БПЛА · ВЫС ${hud.droneAltitude}М · ДИСТ ${hud.droneDistance}М · ${hud.droneZoom}X · СИГН ${hud.signalStrength}%`
                : `FPV · ВЫС ${hud.droneAltitude}М · ДИСТ ${hud.droneDistance}М · [ЛКМ / ПРОБЕЛ] ПОДРЫВ`}
            </div>
          </div>

          {hud.cameraMode === 'recon_drone' && !compactMobile && (
            <div className="absolute inset-x-0 top-24 flex justify-center">
              <div className="bg-[#090e0b]/84 px-3 py-1 font-mono-tabular text-[11px] text-[#cfd6cc]">
                [WASD] Полёт · [Пробел / Ctrl] Высота · [ЛКМ] Метка отряду · [ПКМ] Зум · [Q] Возврат
              </div>
            </div>
          )}

          {hud.droneTargets.map((t) => (
            <div
              key={t.id}
              className={`absolute -translate-x-1/2 -translate-y-1/2 border px-1.5 py-0.5 font-mono-tabular text-[10px] ${
                t.kind === 'enemy'
                  ? 'border-red-400/85 bg-red-950/55 text-red-200'
                  : t.kind === 'drone'
                  ? 'border-amber-400/85 bg-amber-950/55 text-amber-200'
                  : t.kind === 'vehicle'
                  ? 'border-sky-400/85 bg-sky-950/55 text-sky-200'
                  : 'border-fuchsia-400/85 bg-fuchsia-950/55 text-fuchsia-200'
              }`}
              style={{
                left: `${t.screenX * 100}%`,
                top: `${t.screenY * 100}%`,
              }}
            >
              {t.label} · {t.distance}м
            </div>
          ))}

          <div className="absolute left-1/2 top-1/2 h-36 w-52 sm:h-44 sm:w-64 -translate-x-1/2 -translate-y-1/2 border border-emerald-400/30">
            <div className="absolute -left-1 -top-1 h-4 w-4 border-l-2 border-t-2 border-emerald-300" />
            <div className="absolute -right-1 -top-1 h-4 w-4 border-r-2 border-t-2 border-emerald-300" />
            <div className="absolute -left-1 -bottom-1 h-4 w-4 border-b-2 border-l-2 border-emerald-300" />
            <div className="absolute -right-1 -bottom-1 h-4 w-4 border-b-2 border-r-2 border-emerald-300" />
            <div className="absolute left-1/2 top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 border border-emerald-300/75" />
            <div className="absolute bottom-1.5 left-2 font-mono-tabular text-[10px] text-emerald-300/85">
              BAT {(12.8 + (hud.droneBattery / 100) * 4.0).toFixed(1)}V
            </div>
            <div className="absolute bottom-1.5 right-2 font-mono-tabular text-[10px] text-emerald-300/85">
              ALT {hud.droneAltitude}M
            </div>
          </div>

          {hud.signalStrength < 35 && (
            <div className="absolute left-1/2 top-[34%] -translate-x-1/2 border border-red-500 bg-[#3a0f0f]/92 px-4 py-2 font-mono-tabular text-xs sm:text-sm font-bold tracking-wider text-red-200 text-center">
              ВНИМАНИЕ: ПОДАВЛЕНИЕ РЭБ · СИГНАЛ {hud.signalStrength}%
            </div>
          )}
        </div>
      )}

      {/* TOP CENTER: Tactical Compass Tape & Match Strip */}
      <div className="absolute left-1/2 top-2 sm:top-3 -translate-x-1/2 flex flex-col items-center">
        <div
          className="relative h-8 sm:h-10 w-[200px] sm:w-[380px] overflow-hidden border-b border-white/15"
          style={{
            background:
              'linear-gradient(90deg, rgba(8,12,10,0) 0%, rgba(8,12,10,0.88) 18%, rgba(8,12,10,0.88) 82%, rgba(8,12,10,0) 100%)',
          }}
        >
          <div className="absolute left-1/2 top-0 h-2 w-[2px] -translate-x-1/2 bg-[#d9a441]" />

          {compassTicks.map((deg) => {
            const diff = angleDiff(deg, headingDeg);
            if (Math.abs(diff) > 76) return null;
            const label = cardinalLabel(deg);
            return (
              <div
                key={deg}
                className="absolute top-1 -translate-x-1/2 flex flex-col items-center"
                style={{ left: `${50 + (diff / 76) * 50}%` }}
              >
                <div className={label ? 'h-2 w-[1.5px] bg-[#d8e0d5]' : 'h-1.5 w-px bg-white/35'} />
                {label ? (
                  <span className="mt-0.5 font-mono-tabular text-[10px] sm:text-[11px] font-bold text-[#e6ebe4]">
                    {label}
                  </span>
                ) : (
                  <span className="mt-0.5 hidden sm:inline font-mono-tabular text-[9px] text-[#8d9689]">
                    {deg}
                  </span>
                )}
              </div>
            );
          })}

          {objBearingDeg !== null &&
            (() => {
              const diff = angleDiff(objBearingDeg, headingDeg);
              if (Math.abs(diff) > 74) return null;
              return (
                <div
                  className="absolute bottom-1 h-2.5 w-2.5 -translate-x-1/2 rotate-45 border border-[#080c0a] bg-[#f2c94c]"
                  style={{ left: `${50 + (diff / 76) * 50}%` }}
                />
              );
            })()}

          {wpBearingDeg !== null &&
            (() => {
              const diff = angleDiff(wpBearingDeg, headingDeg);
              if (Math.abs(diff) > 74) return null;
              return (
                <div
                  className="absolute bottom-1 h-2 w-2 -translate-x-1/2 bg-[#6fcf97]"
                  style={{ left: `${50 + (diff / 76) * 50}%` }}
                />
              );
            })()}
        </div>
        <div className="mt-0.5 text-center font-mono-tabular text-[10px] sm:text-[11px] font-semibold tracking-wider text-[#d9a441]">
          {String(headingDeg).padStart(3, '0')}°
        </div>

        {hud.isMultiplayer && (
          <div className="mt-1 flex items-center gap-2 sm:gap-3 border border-white/15 bg-[#0a0f0c]/92 px-2.5 sm:px-3.5 py-1 font-mono-tabular text-[11px] sm:text-xs">
            {hud.mpMode === 'ffa' ? (
              <span className="font-semibold text-[#d9a441]">FFA</span>
            ) : hud.mpMode === 'coop_defense' || hud.mpMode === 'coop_patrol' ? (
              <span className="font-semibold text-[#7be495]">
                КООП · {hud.mpTeamScores?.alpha ?? 0}
              </span>
            ) : (
              <>
                <span className="font-bold text-[#7be495]">
                  А {hud.mpTeamScores?.alpha ?? 0}
                </span>
                <span className="text-[#6d766b]">:</span>
                <span className="font-bold text-[#eb5757]">
                  {hud.mpTeamScores?.bravo ?? 0} Б
                </span>
              </>
            )}
            <span className="border-l border-white/15 pl-2 sm:pl-3 text-white">
              {formatTime(hud.mpTimeRemaining ?? 0)}
            </span>
            {hud.mpCapturePoints && hud.mpCapturePoints.length > 0 && (
              <div className="hidden sm:flex items-center gap-1.5 border-l border-white/15 pl-3">
                {hud.mpCapturePoints.map((cp) => (
                  <span
                    key={cp.id}
                    className={`border px-1.5 py-0.5 text-[10px] font-bold ${
                      cp.owner === 'alpha'
                        ? 'border-[#7be495] bg-[#172b1d] text-[#7be495]'
                        : cp.owner === 'bravo'
                        ? 'border-[#eb5757] bg-[#2e1414] text-[#eb5757]'
                        : 'border-white/25 bg-[#161c18] text-[#cfd6cc]'
                    }`}
                  >
                    {cp.label}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {hud.activeEventBanner && (
          <div className="mt-1.5 border border-[#d9a441]/55 bg-[#18140b]/94 px-3 sm:px-4 py-1 text-[11px] sm:text-xs font-medium text-[#f2c94c] text-center max-w-[88vw] truncate">
            {hud.activeEventBanner}
          </div>
        )}
      </div>

      {/* TOP LEFT: Mission Objective, Compact Mobile Vitals & Fireteam Roster */}
      <div className="absolute left-2.5 top-2.5 sm:left-5 sm:top-5 flex w-44 sm:w-72 flex-col gap-2">
        <div className="relative border border-white/14 bg-[#0a0f0c]/92 p-2.5 sm:p-3.5">
          <div className="flex items-center justify-between gap-2 text-[11px] tracking-wider text-[#d9a441]">
            <span className="font-display text-xs sm:text-sm font-semibold tracking-wider truncate">
              {hud.missionTitle}
            </span>
            <span className="font-mono-tabular text-[#9aa596] shrink-0">
              {formatTime(hud.missionTimer)}
            </span>
          </div>
          {activeObj && (
            <div className="mt-1.5 border-t border-white/10 pt-1.5">
              <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs font-semibold text-white">
                <span className="truncate">{activeObj.title}</span>
                {activeObj.progressText && (
                  <span className="shrink-0 border border-[#d9a441]/30 bg-[#d9a441]/12 px-1 py-0.5 font-mono-tabular text-[10px] text-[#f2c94c]">
                    {activeObj.progressText}
                  </span>
                )}
              </div>
              {!compactMobile && (
                <p className="mt-1 text-[11px] leading-snug text-[#adb5a9]">
                  {activeObj.description}
                </p>
              )}
            </div>
          )}

          {/* Compact Mobile Vitals inside Top-Left when touch controls take bottom corners */}
          {touchActive && (
            <div className="mt-2 border-t border-white/10 pt-1.5 font-mono-tabular text-[10px]">
              <div className="flex items-center justify-between">
                <span
                  className="font-bold text-xs"
                  style={{
                    color: hud.hp > 50 ? '#7be495' : hud.hp > 25 ? '#f2c94c' : '#eb5757',
                  }}
                >
                  HP {hud.hp}
                </span>
                {hud.maxArmor > 0 && (
                  <span className="text-[#56ccf2]">БР {Math.round(hud.armor)}</span>
                )}
                <span className="text-[#8d9689]">{hud.kills}У</span>
              </div>
              <div className="mt-1 h-1.5 w-full bg-white/10">
                <div
                  className="h-full origin-left"
                  style={{
                    transform: `scaleX(${Math.max(0, Math.min(1, hud.hp / hud.maxHp))})`,
                    backgroundColor:
                      hud.hp > 50 ? '#6fcf97' : hud.hp > 25 ? '#f2c94c' : '#eb5757',
                  }}
                />
              </div>
            </div>
          )}

          {/* Mode-Specific Telemetry */}
          {hud.convoyHp !== null && hud.convoyProgress !== null && (
            <div className="mt-2 border-t border-white/10 pt-1.5 font-mono-tabular text-[10px] sm:text-[11px]">
              <div className="flex justify-between text-[#56ccf2]">
                <span>Колонна</span>
                <span>
                  {Math.round(hud.convoyHp)} HP · {Math.round(hud.convoyProgress)}%
                </span>
              </div>
              <div className="mt-1 h-1 w-full bg-white/10">
                <div
                  className="h-full bg-[#56ccf2]"
                  style={{ width: `${Math.min(100, Math.max(0, hud.convoyProgress))}%` }}
                />
              </div>
            </div>
          )}

          {hud.baseHp !== null && (
            <div className="mt-2 border-t border-white/10 pt-1.5 font-mono-tabular text-[10px] sm:text-[11px]">
              <div className="flex justify-between text-[#7be495]">
                <span>Узел обороны</span>
                <span>{Math.round(hud.baseHp)} HP</span>
              </div>
              <div className="mt-1 h-1 w-full bg-white/10">
                <div
                  className="h-full bg-[#7be495]"
                  style={{ width: `${Math.min(100, Math.max(0, (hud.baseHp / 1000) * 100))}%` }}
                />
              </div>
            </div>
          )}

          {hud.gameMode === 'survival' && (
            <div className="mt-1.5 flex items-center justify-between border-t border-white/10 pt-1.5 font-mono-tabular text-[10px] sm:text-[11px] text-[#f2c94c]">
              <span>Волна {hud.survivalWave}</span>
              <span>{hud.modeScore}</span>
            </div>
          )}
        </div>

        {/* Squad / MP Players panel (hidden on tiny mobile to protect center field of view) */}
        {!compactMobile &&
          (hud.isMultiplayer ? (
            <div className="border border-white/14 bg-[#0a0f0c]/90 p-3">
              <div className="mb-2 flex items-center justify-between text-xs text-[#9aa596]">
                <span className="flex items-center gap-1.5 font-display font-semibold tracking-wider text-[#cfd6cc]">
                  <Users className="h-3.5 w-3.5 text-[#56ccf2]" />
                  БОЙЦЫ В МАТЧЕ ({hud.mpPlayers?.length ?? 0})
                </span>
                <span className="font-mono-tabular text-[10px] text-[#8d9689]">[TAB]</span>
              </div>
              <div className="flex flex-col gap-1.5 max-h-40 overflow-y-auto pr-0.5">
                {(hud.mpPlayers ?? []).slice(0, 8).map((p) => {
                  const isAlly =
                    hud.mpMode === 'coop_defense' ||
                    hud.mpMode === 'coop_patrol' ||
                    (hud.mpMode !== 'ffa' && p.team === hud.mpTeam);
                  return (
                    <div
                      key={p.id}
                      className="flex items-center justify-between border-b border-white/6 pb-1 text-[11px] last:border-0 last:pb-0"
                    >
                      <div className="flex items-center gap-1.5 truncate">
                        <span
                          className={`font-semibold truncate ${
                            isAlly ? 'text-[#7be495]' : 'text-[#eb5757]'
                          }`}
                        >
                          {p.callsign}
                        </span>
                        {p.voiceSpeaking && !p.voiceMuted && (
                          <Mic className="h-3 w-3 shrink-0 text-[#56ccf2]" />
                        )}
                      </div>
                      <div className="flex items-center gap-2 font-mono-tabular text-[10px]">
                        <span className={p.alive ? 'text-[#cfd6cc]' : 'text-[#eb5757]'}>
                          {p.alive ? `${p.kills}/${p.deaths}` : 'Выбыл'}
                        </span>
                        <span className="text-[#8d9689]">{p.ping}мс</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="border border-white/14 bg-[#0a0f0c]/90 p-3">
              <div className="mb-2 flex items-center justify-between text-xs text-[#9aa596]">
                <span className="flex items-center gap-1.5 font-display font-semibold tracking-wider text-[#cfd6cc]">
                  <Users className="h-3.5 w-3.5 text-[#7be495]" />
                  ОТРЯД ({aliveSquadCount}/{hud.squad.length})
                </span>
                <span className="font-mono-tabular text-[10px] text-[#8d9689]">[TAB] ПРИКАЗЫ</span>
              </div>
              <div className="flex flex-col gap-1.5">
                {hud.squad.map((m) => {
                  const hpRatio = Math.max(0, Math.min(1, m.hp / m.maxHp));
                  return (
                    <div key={m.id} className="flex flex-col gap-0.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <div className="flex items-center gap-1.5 truncate">
                          <span className="font-semibold text-[#e6ebe4]">{m.callsign}</span>
                          <span className="text-[10px] text-[#7f8a7d]">
                            {m.role} · Ур.{m.level}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 font-mono-tabular text-[10px]">
                          <span
                            className={
                              m.state === 'DOWNED'
                                ? 'text-[#eb5757] font-semibold'
                                : m.state === 'COMBAT'
                                ? 'text-[#f2c94c]'
                                : m.state === 'REVIVING'
                                ? 'text-[#56ccf2]'
                                : 'text-[#8db98d]'
                            }
                          >
                            {m.state === 'DOWNED' ? `Ранен ${m.downedTimer}с` : STATE_LABELS[m.state]}
                          </span>
                          <span className="w-7 text-right text-[#8d9689]">
                            {m.distanceToPlayer}м
                          </span>
                        </div>
                      </div>
                      <div className="h-1 w-full bg-white/10">
                        <div
                          className="h-full origin-left transition-transform duration-150"
                          style={{
                            transform: `scaleX(${hpRatio})`,
                            backgroundColor:
                              m.state === 'DOWNED'
                                ? '#eb5757'
                                : m.hp < 50
                                ? '#f2c94c'
                                : '#6fcf97',
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
      </div>

      {/* TOP RIGHT: Quick Utility Bar, Minimap, Threats & Radio Feed */}
      <div className="absolute right-2.5 top-2.5 sm:right-5 sm:top-5 flex w-32 sm:w-64 flex-col items-end gap-2">
        {/* Quick Interactive Action Strip (Touch toggle, Map, Squad, Pause) */}
        <div className="pointer-events-auto flex items-center gap-1">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setManualTouchEnabled((prev) => !(prev ?? touchActive));
            }}
            title="Сенсорное управление"
            className={`border p-1.5 transition-colors cursor-pointer ${
              touchActive
                ? 'border-[#7be495]/65 bg-[#15241a] text-[#7be495]'
                : 'border-white/15 bg-[#0a0f0c]/90 text-[#9aa596] hover:text-white'
            }`}
          >
            <Gamepad2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenSquad?.();
            }}
            title="Отряд / Таблица [Tab]"
            className="border border-white/15 bg-[#0a0f0c]/90 p-1.5 text-[#cfd6cc] hover:border-white/30 hover:text-white cursor-pointer"
          >
            <Users className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenMap?.();
            }}
            title="Тактическая карта [M]"
            className="border border-white/15 bg-[#0a0f0c]/90 p-1.5 text-[#cfd6cc] hover:border-white/30 hover:text-white cursor-pointer"
          >
            <MapIcon className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenPause?.();
            }}
            title="Пауза [Esc]"
            className="border border-white/15 bg-[#0a0f0c]/90 p-1.5 text-[#cfd6cc] hover:border-white/30 hover:text-white cursor-pointer"
          >
            <Pause className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Minimap Card */}
        <div
          onClick={(e) => {
            e.stopPropagation();
            onOpenMap?.();
          }}
          className="pointer-events-auto relative border border-white/14 bg-[#0a0f0c]/92 p-1.5 sm:p-2 cursor-pointer"
        >
          {!compactMobile && (
            <div className="mb-1.5 flex items-center justify-between px-0.5 text-[11px] text-[#9aa596]">
              <span className="truncate font-medium text-[#d8dfd6]">{hud.zoneName}</span>
              <span className="shrink-0 font-mono-tabular text-[10px] text-[#7be495]">
                [M] КАРТА
              </span>
            </div>
          )}
          <MinimapCanvas hud={hud} size={compactMobile ? 112 : 220} />
          {!compactMobile && (
            <div className="mt-1 flex items-center justify-between px-0.5 font-mono-tabular text-[10px] text-[#7f8a7d]">
              <span>
                X:{Math.round(hud.playerX)} Z:{Math.round(hud.playerZ)}
              </span>
              <span>УСТРАНЕНО: {hud.kills}</span>
            </div>
          )}
        </div>

        {(hud.enemyFpvAlert || hud.enemyDroneAlert || hud.ewAlertText) && (
          <div className="flex w-44 sm:w-full flex-col gap-1.5">
            {hud.enemyFpvAlert && (
              <div className="radio-slide-in flex items-center gap-2 border border-[#eb5757]/65 bg-[#361010]/94 px-2.5 py-1.5 text-[11px] sm:text-xs font-semibold text-[#ffb8b8]">
                <ShieldAlert className="h-4 w-4 shrink-0 text-[#eb5757]" />
                <span className="truncate">УГРОЗА: ВРАЖЕСКИЙ FPV</span>
              </div>
            )}
            {hud.enemyDroneAlert && !hud.enemyFpvAlert && (
              <div className="radio-slide-in flex items-center gap-2 border border-[#f2c94c]/55 bg-[#2a220c]/94 px-2.5 py-1.5 text-[11px] sm:text-xs font-medium text-[#f6dc8d]">
                <Navigation className="h-4 w-4 shrink-0 text-[#f2c94c]" />
                <span className="truncate">РАЗВЕДДРОН В СЕКТОРЕ</span>
              </div>
            )}
            {hud.ewAlertText && (
              <div className="radio-slide-in flex items-center gap-2 border border-amber-500/55 bg-[#2a1f0d]/94 px-2.5 py-1.5 text-[11px] sm:text-xs font-medium text-amber-200">
                <Wifi className="h-4 w-4 shrink-0 text-amber-400" />
                <span className="truncate">{hud.ewAlertText}</span>
              </div>
            )}
          </div>
        )}

        {!compactMobile && hud.flyingObjects.length > 0 && (
          <div className="w-full border border-white/14 bg-[#0a0f0c]/90 p-2.5">
            <div className="mb-1.5 flex items-center justify-between text-[10px] font-medium tracking-wider text-[#9aa596]">
              <span className="flex items-center gap-1.5 text-[#ffd18c]">
                <Navigation className="h-3.5 w-3.5 text-[#ffb347]" />
                <span>ВОЗДУХ ({hud.flyingObjects.length})</span>
              </span>
              <span className="font-mono-tabular text-[#8d9689]">ВЫС · ДИСТ</span>
            </div>
            <div className="flex flex-col gap-1.5">
              {hud.flyingObjects.slice(0, 4).map((fo) => {
                const hpPct = Math.max(0, Math.min(100, (fo.hp / Math.max(1, fo.maxHp)) * 100));
                const stateTxt =
                  fo.state === 'crashed'
                    ? 'НА ЗЕМЛЕ [E]'
                    : fo.state === 'falling'
                    ? 'ПАДАЕТ'
                    : fo.state === 'damaged'
                    ? 'ПОВРЕЖДЁН'
                    : 'ПАТРУЛЬ';
                return (
                  <div key={fo.id} className="flex flex-col gap-0.5 text-[10px] font-mono-tabular">
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate font-semibold text-[#e6ebe4]">{fo.callsign}</span>
                      <span
                        className={
                          fo.state === 'crashed'
                            ? 'text-[#f2c94c]'
                            : fo.state === 'falling'
                            ? 'text-[#eb5757]'
                            : fo.state === 'damaged'
                            ? 'text-[#f2994a]'
                            : 'text-[#9aa596]'
                        }
                      >
                        {stateTxt} · {fo.altitude}м · {fo.distance}м
                      </span>
                    </div>
                    <div className="h-1 w-full bg-white/10">
                      <div
                        className="h-full transition-all duration-150"
                        style={{
                          width: `${hpPct}%`,
                          backgroundColor:
                            fo.state === 'crashed'
                              ? '#f2c94c'
                              : hpPct < 45
                              ? '#eb5757'
                              : '#ffb347',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {!compactMobile && hud.isMultiplayer && hud.mpKillfeed && hud.mpKillfeed.length > 0 && (
          <div className="w-full border border-white/14 bg-[#0a0f0c]/90 p-2.5">
            <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-medium tracking-wider text-[#9aa596]">
              <Skull className="h-3.5 w-3.5 text-[#eb5757]" />
              <span>СВОДКА БОЯ</span>
            </div>
            <div className="flex flex-col gap-1">
              {hud.mpKillfeed.slice(0, 5).map((kf) => (
                <div
                  key={kf.id}
                  className="flex items-center justify-between gap-1.5 text-[11px] font-mono-tabular"
                >
                  <span
                    className={`truncate font-semibold ${
                      kf.attackerTeam === hud.mpTeam ? 'text-[#7be495]' : 'text-[#f2c94c]'
                    }`}
                  >
                    {kf.attackerCallsign}
                  </span>
                  <span className="shrink-0 text-[10px] text-[#8d9689]">
                    {kf.isHeadshot ? '[ГОЛОВА]' : '→'}
                  </span>
                  <span
                    className={`truncate font-semibold ${
                      kf.victimTeam === hud.mpTeam ? 'text-[#7be495]' : 'text-[#eb5757]'
                    }`}
                  >
                    {kf.victimCallsign}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {!compactMobile && hud.radioLog.length > 0 && (
          <div className="w-full border border-white/14 bg-[#0a0f0c]/90 p-2.5">
            <div className="mb-1.5 flex items-center justify-between text-[10px] font-medium tracking-wider text-[#9aa596]">
              <span className="flex items-center gap-1.5">
                <Radio className="h-3.5 w-3.5 text-[#7be495]" />
                <span>РАДИОЭФИР</span>
              </span>
              <span className="font-mono-tabular text-[#7be495]">
                {hud.signalStrength > 45 ? '148.200 МГц' : 'ПОМЕХИ'}
              </span>
            </div>
            <div className="flex flex-col gap-2">
              {hud.radioLog.slice(0, 3).map((msg) => (
                <div key={msg.id} className="radio-slide-in text-[11px] leading-snug">
                  <span
                    className={`font-semibold ${
                      msg.priority === 'alert'
                        ? 'text-[#eb5757]'
                        : msg.priority === 'command'
                        ? 'text-[#d9a441]'
                        : 'text-[#8db98d]'
                    }`}
                  >
                    {msg.sender}:{' '}
                  </span>
                  <span className="text-[#d6dcd3]">{msg.text}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* CHOICE POINT PROMPT (F7 / F8 or Click) */}
      {hud.activeChoice && (
        <div className="pointer-events-auto absolute left-1/2 top-[22%] w-[calc(100vw-1.5rem)] max-w-lg -translate-x-1/2 border border-[#d9a441]/60 bg-[#0a0f0c]/95 p-4">
          <div className="text-xs font-semibold text-[#d9a441]">{hud.activeChoice.speaker}</div>
          <div className="mt-1 text-sm font-medium text-white">{hud.activeChoice.prompt}</div>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              onClick={() =>
                onSelectChoice?.(
                  hud.activeChoice!.id,
                  hud.activeChoice!.optionA.id,
                  hud.activeChoice!.optionA.label
                )
              }
              className="border border-[#7be495]/45 bg-[#162219] p-2.5 text-left hover:bg-[#203224] cursor-pointer"
            >
              <div className="font-mono-tabular text-[11px] text-[#7be495]">[F7] Вариант А</div>
              <div className="text-xs font-semibold text-white">
                {hud.activeChoice.optionA.label}
              </div>
              <div className="mt-0.5 text-[11px] text-[#9aa596]">
                {hud.activeChoice.optionA.effectText}
              </div>
            </button>
            <button
              onClick={() =>
                onSelectChoice?.(
                  hud.activeChoice!.id,
                  hud.activeChoice!.optionB.id,
                  hud.activeChoice!.optionB.label
                )
              }
              className="border border-[#d9a441]/45 bg-[#1e1a10] p-2.5 text-left hover:bg-[#2c2617] cursor-pointer"
            >
              <div className="font-mono-tabular text-[11px] text-[#d9a441]">[F8] Вариант Б</div>
              <div className="text-xs font-semibold text-white">
                {hud.activeChoice.optionB.label}
              </div>
              <div className="mt-0.5 text-[11px] text-[#9aa596]">
                {hud.activeChoice.optionB.effectText}
              </div>
            </button>
          </div>
        </div>
      )}

      {/* MULTIPLAYER CHAT & VOICE MODULE (desktop bottom-left; hidden when mobile touch stick occupies bottom-left) */}
      {hud.isMultiplayer && !touchActive && (
        <div className="absolute bottom-44 left-5 flex w-80 flex-col gap-1.5">
          {chatMessages.length > 0 && (
            <div className="border border-white/12 bg-[#0a0f0c]/88 p-2 text-[11px] max-h-32 overflow-y-auto">
              {chatMessages.slice(-5).map((m) => (
                <div key={m.id} className="leading-snug">
                  <span className="text-[#7be495] font-semibold">
                    {m.channel === 'team' ? '[Отряд] ' : ''}
                    {m.senderCallsign}:{' '}
                  </span>
                  <span className="text-[#e0e6de]">{m.text}</span>
                </div>
              ))}
            </div>
          )}

          {chatOpen ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const trimmed = chatDraft.trim();
                if (trimmed) onSendChat?.(trimmed, chatChannel);
                setChatDraft('');
                onCloseChat?.();
              }}
              className="pointer-events-auto flex items-center gap-1 border border-[#56ccf2]/60 bg-[#0a0f0c]/95 p-1.5"
            >
              <button
                type="button"
                onClick={() => setChatChannel((c) => (c === 'all' ? 'team' : 'all'))}
                className="shrink-0 border border-white/15 bg-[#161e19] px-1.5 py-1 text-[10px] font-semibold text-[#d9a441] cursor-pointer"
              >
                {chatChannel === 'all' ? 'Общий' : 'Команда'}
              </button>
              <input
                type="text"
                autoFocus
                maxLength={220}
                value={chatDraft}
                onChange={(e) => setChatDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    onCloseChat?.();
                  }
                }}
                placeholder="Сообщение..."
                className="min-w-0 flex-1 bg-transparent px-1.5 text-xs text-white outline-none"
              />
              <button
                type="submit"
                className="shrink-0 bg-[#436541] p-1 text-white hover:bg-[#527a4f] cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          ) : (
            <div className="pointer-events-auto flex items-center gap-2 text-[10px] font-mono-tabular">
              <span className="flex items-center gap-1 border border-white/12 bg-[#0a0f0c]/88 px-2 py-1 text-[#9aa596]">
                <MessageSquare className="h-3 w-3 text-[#56ccf2]" />
                [T] Чат
              </span>
              <button
                type="button"
                onClick={() => onToggleVoice?.()}
                className={`flex items-center gap-1 border px-2 py-1 cursor-pointer ${
                  voiceEnabled && !voiceMuted
                    ? 'border-[#7be495]/60 bg-[#142519] text-[#7be495]'
                    : 'border-white/12 bg-[#0a0f0c]/88 text-[#9aa596]'
                }`}
              >
                {voiceEnabled && !voiceMuted ? (
                  <Mic className="h-3 w-3" />
                ) : (
                  <MicOff className="h-3 w-3" />
                )}
                <span>[K] {voiceEnabled && !voiceMuted ? 'Микрофон ВКЛ' : 'Микрофон ВЫКЛ'}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* MULTIPLAYER RESPAWN COUNTDOWN OVERLAY */}
      {hud.isMultiplayer && !hud.mpAlive && (
        <div className="absolute left-1/2 top-[38%] -translate-x-1/2 border border-[#eb5757]/60 bg-[#1e0e0e]/94 px-6 py-4 text-center">
          <div className="font-display text-2xl font-bold tracking-wider text-[#ffb8b8]">
            БОЕЦ ВЫБЫЛ ИЗ СТРОЯ
          </div>
          <div className="mt-1 font-mono-tabular text-sm text-[#e6ebe4]">
            Возрождение через {Math.max(1, Math.ceil(hud.mpRespawnTimer ?? 4))} сек...
          </div>
        </div>
      )}

      {/* BOTTOM LEFT: Desktop Vitals OR Mobile Virtual Thumbstick */}
      {!touchActive ? (
        <div className="absolute bottom-5 left-5 w-72 border border-white/14 bg-[#0a0f0c]/90 p-3.5">
          <div className="flex items-baseline justify-between">
            <span className="flex items-center gap-1.5 font-display text-xs font-semibold tracking-wider text-[#9aa596]">
              <HeartPulse className="h-3.5 w-3.5 text-[#6fcf97]" />
              СОСТОЯНИЕ БОЙЦА
            </span>
            <span className="font-mono-tabular text-[11px] font-medium text-[#cfd6cc]">
              {STANCE_LABELS[hud.stance]}
            </span>
          </div>

          <div className="mt-2 flex items-center gap-3">
            <span
              className="font-mono-tabular text-3xl font-bold leading-none"
              style={{
                color: hud.hp > 50 ? '#ffffff' : hud.hp > 25 ? '#f2c94c' : '#eb5757',
              }}
            >
              {hud.hp}
            </span>
            <div className="flex flex-1 flex-col gap-1.5">
              <div className="h-2 w-full bg-white/10">
                <div
                  className="h-full origin-left transition-transform duration-150"
                  style={{
                    transform: `scaleX(${Math.max(0, Math.min(1, hud.hp / hud.maxHp))})`,
                    backgroundColor:
                      hud.hp > 50 ? '#6fcf97' : hud.hp > 25 ? '#f2c94c' : '#eb5757',
                  }}
                />
              </div>
              {hud.maxArmor > 0 && (
                <div className="flex items-center gap-2">
                  <Shield className="h-3 w-3 text-[#56ccf2] shrink-0" />
                  <div className="h-1 flex-1 bg-white/10">
                    <div
                      className="h-full origin-left bg-[#56ccf2] transition-transform duration-150"
                      style={{
                        transform: `scaleX(${Math.max(0, Math.min(1, hud.armor / hud.maxArmor))})`,
                      }}
                    />
                  </div>
                  <span className="font-mono-tabular text-[10px] text-[#56ccf2]">
                    {Math.round(hud.armor)}
                  </span>
                </div>
              )}
              <div className="flex items-center gap-2">
                <div className="h-1 flex-1 bg-white/10">
                  <div
                    className="h-full origin-left bg-[#7fb8e6] transition-transform duration-150"
                    style={{ transform: `scaleX(${Math.max(0, Math.min(1, hud.stamina / 100))})` }}
                  />
                </div>
                <span className="font-mono-tabular text-[10px] text-[#8d9689]">{hud.stamina}%</span>
              </div>
            </div>
          </div>

          <div className="mt-2 flex items-center justify-between border-t border-white/10 pt-1.5 font-mono-tabular text-[10px] text-[#9aa596]">
            <span className={hud.flashlightOn ? 'text-[#f2c94c]' : ''}>
              <Flashlight className="mr-1 inline h-3 w-3" />
              [L] Фонарь
            </span>
            <span className={hud.nvgActive ? 'text-[#7be495]' : ''}>[N] ПНВ</span>
            {hud.hp < 55 && hud.medkits > 0 && (
              <span className="text-[#7be495]">[H] Аптечка ({hud.medkits})</span>
            )}
          </div>
        </div>
      ) : (
        /* MOBILE VIRTUAL THUMBSTICK */
        <div className="pointer-events-auto absolute bottom-5 left-5 flex flex-col items-start gap-2">
          <div
            onPointerDown={handleStickStart}
            onPointerMove={handleStickMove}
            onPointerUp={handleStickEnd}
            onPointerCancel={handleStickEnd}
            className="touch-pad relative flex h-28 w-28 items-center justify-center rounded-full border border-white/25 bg-[#0a0f0c]/65"
          >
            <div className="h-12 w-12 rounded-full border border-white/12" />
            <div
              className="pointer-events-none absolute h-11 w-11 rounded-full border border-[#7be495]/75 bg-[#203526]/90"
              style={{
                transform: `translate(${stickKnob.x}px, ${stickKnob.y}px)`,
              }}
            />
          </div>
        </div>
      )}

      {/* BOTTOM CENTER: VEHICLE TELEMETRY WHEN DRIVING/FLYING */}
      {hud.cameraMode === 'vehicle' && hud.vehicleName && (
        <div className="absolute bottom-5 left-1/2 -translate-x-1/2 border border-[#d9a441]/50 bg-[#0a0f0c]/94 px-4 py-2.5 font-mono-tabular max-w-[90vw]">
          <div className="flex items-center gap-3 sm:gap-4">
            <Truck className="h-5 w-5 text-[#d9a441] shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white truncate">{hud.vehicleName}</div>
              {!touchActive && (
                <div className="text-[11px] text-[#9aa596]">
                  {hud.vehicleKind === 'heli'
                    ? '[WASD] Полёт · [Пробел / Ctrl] Высота · [E] Выйти'
                    : hud.vehicleHasTurret
                    ? '[WASD] Вождение · [ЛКМ] 30мм пушка · [E] Выйти'
                    : '[WASD] Вождение · [Shift] Ускорение · [E] Выйти'}
                </div>
              )}
            </div>
            <div className="border-l border-white/15 pl-3 text-right shrink-0">
              <div className="text-base sm:text-xl font-bold text-white">
                {hud.vehicleSpeedKmh} км/ч
              </div>
              <div className="text-[10px] sm:text-[11px] text-[#7be495]">
                {Math.round(hud.vehicleHp)} / {hud.vehicleMaxHp}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* BOTTOM RIGHT: Weapon Dock (Desktop) OR Touch Action Cluster + Compact Ammo (Mobile) */}
      {!touchActive ? (
        <div className="absolute bottom-5 right-5 flex flex-col items-end gap-2">
          {hud.carryingItemLabel && (
            <div className="border border-[#56ccf2]/55 bg-[#0a0f0c]/94 px-3 py-1 font-mono-tabular text-[11px] text-[#8fe0ff]">
              В РУКАХ: {hud.carryingItemLabel} · [ЛКМ] Поставить/Бросить · [R] Поворот · [F] Отпустить
            </div>
          )}

          {hud.cameraMode === 'fps' && hud.weaponSlot === 'shovel' && (
            <div className="pointer-events-auto w-[calc(100vw-2rem)] max-w-[370px] border border-[#d9a441]/45 bg-[#0a0f0c]/94 p-2.5">
              <div className="flex items-center justify-between text-[11px] font-semibold text-[#f2c94c]">
                <span className="flex items-center gap-1.5">
                  <Shovel className="h-3.5 w-3.5" />
                  ЛОПАТА · ИЗМЕНЕНИЕ ГРУНТА
                </span>
                <span className="font-mono-tabular text-[10px] text-[#cfd6cc]">
                  R={hud.shovelRadius.toFixed(1)}м · Правок: {hud.terrainEditsCount}
                </span>
              </div>
              <div className="mt-2 grid grid-cols-4 gap-1">
                {(['dirt', 'sand', 'snow', 'mud'] as SoilType[]).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => onSelectShovelSoil?.(s)}
                    className={`border px-1.5 py-1 text-[10px] font-medium cursor-pointer ${
                      hud.shovelSoil === s
                        ? 'border-[#7be495] bg-[#1b2f21] text-white'
                        : 'border-white/15 bg-[#131a15] text-[#9aa596] hover:text-white'
                    }`}
                  >
                    {SOIL_LABELS[s]}
                  </button>
                ))}
              </div>
              <div className="mt-1.5 font-mono-tabular text-[10px] text-[#9aa596]">
                [ЛКМ] Выкопать · [ПКМ] Подсыпать · [X] Грунт · [B] Радиус
              </div>
            </div>
          )}

          {hud.cameraMode === 'fps' && hud.weaponSlot === 'builder' && (
            <div className="pointer-events-auto w-[calc(100vw-2rem)] max-w-[410px] border border-[#7be495]/45 bg-[#0a0f0c]/94 p-2.5">
              <div className="flex items-center justify-between text-[11px] font-semibold text-[#7be495]">
                <span className="flex items-center gap-1.5">
                  <Wrench className="h-3.5 w-3.5" />
                  СТРОИТЕЛЬСТВО ЛАГЕРЯ ({hud.placedObjectsCount})
                </span>
                <span
                  className={`font-mono-tabular text-[10px] ${
                    hud.buildValid ? 'text-[#7be495]' : 'text-[#eb5757]'
                  }`}
                >
                  {hud.buildRotationDeg}° · {hud.buildValid ? 'МЕСТО СВОБОДНО' : 'СЛИШКОМ БЛИЗКО'}
                </span>
              </div>
              <div className="mt-2 grid grid-cols-4 gap-1 max-h-28 overflow-y-auto pr-0.5">
                {PLACEABLE_CATALOG.map((item) => (
                  <button
                    key={item.type}
                    type="button"
                    onClick={() => onSelectBuildItem?.(item.type)}
                    className={`truncate border px-1.5 py-1 text-left text-[10px] cursor-pointer ${
                      hud.buildItem === item.type
                        ? 'border-[#d9a441] bg-[#241f12] text-[#f6dc8d] font-semibold'
                        : 'border-white/12 bg-[#131a15] text-[#adb5a9] hover:text-white'
                    }`}
                    title={item.label}
                  >
                    {item.shortLabel}
                  </button>
                ))}
              </div>
              <div className="mt-1.5 font-mono-tabular text-[10px] text-[#9aa596]">
                [ЛКМ] Поставить · [R/ПКМ] Поворот · [Колесо/X] Выбор · [E] Свет · [F] Перенос · [U] Убрать
              </div>
            </div>
          )}

          <div className="pointer-events-auto flex items-stretch gap-2">
            <div className="relative flex items-center gap-4 border border-white/14 bg-[#0a0f0c]/90 px-4 py-2.5">
              <div>
                <div className="flex items-center gap-1.5 font-mono-tabular text-[10px] text-[#8d9689]">
                  {(['rifle', 'pistol', 'tablet', 'shovel', 'builder'] as WeaponSlot[]).map(
                    (slot, idx) => (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => onSwitchWeaponSlot?.(slot)}
                        className={`cursor-pointer ${
                          hud.weaponSlot === slot ? 'text-[#d9a441] font-bold' : 'hover:text-white'
                        }`}
                      >
                        [{idx + 1}]
                      </button>
                    )
                  )}
                  {hud.weaponSlot === 'rifle' && (
                    <span className="border border-white/15 px-1 text-[#cfd6cc]">
                      [B] {hud.fireMode === 'auto' ? 'АВТО' : 'ОДИН'}
                    </span>
                  )}
                  {(hud.weaponSlot === 'rifle' || hud.weaponSlot === 'pistol') && (
                    <span className="text-[#9aa596]">{hud.opticName}</span>
                  )}
                </div>
                <div className="mt-0.5 font-display text-lg font-semibold tracking-wide text-white">
                  {hud.weaponSlot === 'rifle'
                    ? hud.primaryWeaponName
                    : hud.weaponSlot === 'pistol'
                    ? hud.secondaryWeaponName
                    : hud.weaponSlot === 'shovel'
                    ? `ЛОПАТА (${SOIL_LABELS[hud.shovelSoil].toUpperCase()})`
                    : hud.weaponSlot === 'builder'
                    ? PLACEABLE_CATALOG.find((p) => p.type === hud.buildItem)?.shortLabel.toUpperCase() ??
                      'СТРОЙКА'
                    : 'ПУЛЬТ БПЛА'}
                </div>
              </div>

              {hud.weaponSlot !== 'tablet' &&
                hud.weaponSlot !== 'shovel' &&
                hud.weaponSlot !== 'builder' && (
                  <div className="border-l border-white/12 pl-4 font-mono-tabular">
                    {hud.isReloading ? (
                      <span className="text-xs font-semibold tracking-wider text-[#d9a441]">
                        ПЕРЕЗАРЯДКА...
                      </span>
                    ) : (
                      <div className="flex items-baseline gap-1.5">
                        <span
                          className={`text-3xl font-bold leading-none ${
                            hud.magAmmo <= 5 ? 'text-[#eb5757]' : 'text-white'
                          }`}
                        >
                          {hud.magAmmo}
                        </span>
                        <span className="text-xs text-[#8d9689]">/ {hud.reserveAmmo}</span>
                      </div>
                    )}
                  </div>
                )}

              <div className="border-l border-white/12 pl-4 font-mono-tabular text-[11px]">
                <div className="text-[#cfd6cc]">[V] Гран: {hud.grenades}</div>
                <div className="text-[#8db98d]">[H] Аптеч: {hud.medkits}</div>
                {(hud.placedObjectsCount > 0 || hud.cratersCount > 0) && (
                  <div className="text-[#9aa596] text-[10px]">
                    Объ:{hud.placedObjectsCount} · Вор:{hud.cratersCount}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-4 border border-white/14 bg-[#0a0f0c]/90 px-3.5 py-2 font-mono-tabular text-[11px]">
            <div className="flex items-center gap-2">
              <Battery className="h-3.5 w-3.5 text-[#7be495]" />
              <span className="text-[#9aa596]">[Q] БПЛА</span>
              <span className="font-semibold text-white">{hud.droneBattery}%</span>
              <div className="h-1.5 w-10 bg-white/10">
                <div
                  className="h-full origin-left bg-[#7be495]"
                  style={{ transform: `scaleX(${hud.droneBattery / 100})` }}
                />
              </div>
            </div>

            <div className="border-l border-white/12 pl-3">
              <span className="text-[#9aa596]">[G] FPV: </span>
              <span
                className={`font-semibold ${
                  hud.fpvCooldown > 0 ? 'text-[#f2c94c]' : 'text-[#7be495]'
                }`}
              >
                {hud.fpvCooldown > 0 ? `${hud.fpvCooldown}с` : 'ГОТОВ'}
              </span>
            </div>

            <div className="flex items-center gap-2 border-l border-white/12 pl-3">
              <span className="text-[#9aa596]">РЭБ</span>
              <div className="flex items-end gap-0.5">
                {[1, 2, 3, 4, 5].map((bar) => (
                  <div
                    key={bar}
                    className="w-1 transition-colors"
                    style={{
                      height: `${4 + bar * 2}px`,
                      backgroundColor:
                        bar <= signalBars
                          ? hud.signalStrength > 60
                            ? '#6fcf97'
                            : hud.signalStrength > 30
                            ? '#f2c94c'
                            : '#eb5757'
                          : 'rgba(255,255,255,0.15)',
                    }}
                  />
                ))}
              </div>
              <span className="font-semibold text-white">{hud.signalStrength}%</span>
            </div>
          </div>
        </div>
      ) : (
        /* MOBILE TOUCH COMBAT ACTION CLUSTER + COMPACT WEAPON BAR */
        <>
          {/* Bottom-center compact weapon & ammo strip */}
          <div className="pointer-events-auto absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-2 border border-white/15 bg-[#0a0f0c]/90 px-3 py-1.5 font-mono-tabular">
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                onTouchAction?.('cycle_weapon');
              }}
              className="text-left"
            >
              <div className="text-[10px] text-[#7be495] truncate max-w-[100px]">
                {hud.weaponSlot === 'rifle'
                  ? hud.primaryWeaponName
                  : hud.weaponSlot === 'pistol'
                  ? hud.secondaryWeaponName
                  : hud.weaponSlot === 'shovel'
                  ? 'ЛОПАТА'
                  : hud.weaponSlot === 'builder'
                  ? 'СТРОЙКА'
                  : 'БПЛА'}
              </div>
              <div className="text-xs font-bold text-white">
                {hud.isReloading
                  ? 'ПЕРЕЗ...'
                  : hud.weaponSlot === 'rifle' || hud.weaponSlot === 'pistol'
                  ? `${hud.magAmmo}/${hud.reserveAmmo}`
                  : 'ИНСТР.'}
              </div>
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                onTouchAction?.('recon_drone');
              }}
              className="border border-white/15 bg-[#121914] px-2 py-1 text-[10px] text-[#7be495]"
            >
              БПЛА
            </button>
          </div>

          {/* Bottom-right Fire / ADS / Tactical Action Buttons */}
          <div className="touch-pad pointer-events-auto absolute bottom-4 right-4 flex flex-col items-end gap-2">
            <div className="flex items-center gap-1.5">
              {hud.interactPrompt && (
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onTouchAction?.('interact_down');
                  }}
                  onPointerUp={(e) => {
                    e.stopPropagation();
                    onTouchAction?.('interact_up');
                  }}
                  onPointerCancel={(e) => {
                    e.stopPropagation();
                    onTouchAction?.('interact_up');
                  }}
                  className="border border-[#d9a441] bg-[#2a210e]/95 px-2.5 py-2 font-mono-tabular text-[11px] font-bold text-[#f2c94c]"
                >
                  [E] ДЕЙСТВИЕ
                </button>
              )}
              {hud.medkits > 0 && (
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onTouchAction?.('medkit');
                  }}
                  className="border border-[#7be495]/45 bg-[#132217]/90 px-2.5 py-2 font-mono-tabular text-[11px] text-[#7be495]"
                >
                  АПТ {hud.medkits}
                </button>
              )}
              {hud.grenades > 0 && (
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onTouchAction?.('grenade');
                  }}
                  className="border border-white/20 bg-[#121814]/90 px-2.5 py-2 font-mono-tabular text-[11px] text-[#cfd6cc]"
                >
                  ГР {hud.grenades}
                </button>
              )}
            </div>

            <div className="flex items-end gap-2">
              <div className="flex flex-col gap-1.5">
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onTouchAction?.('crouch');
                  }}
                  className={`border px-3 py-2 text-[11px] font-semibold ${
                    hud.stance === 'crouch'
                      ? 'border-[#d9a441] bg-[#241d0f] text-[#f2c94c]'
                      : 'border-white/20 bg-[#0b100d]/88 text-[#cfd6cc]'
                  }`}
                >
                  ПРИСЕД
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onTouchJump?.();
                  }}
                  className="border border-white/20 bg-[#0b100d]/88 px-3 py-2 text-[11px] font-semibold text-[#cfd6cc]"
                >
                  ПРЫЖОК
                </button>
              </div>

              <div className="flex flex-col gap-1.5">
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onTouchReload?.();
                  }}
                  className="flex items-center justify-center border border-white/20 bg-[#0b100d]/88 p-2.5 text-[#cfd6cc]"
                  title="Перезарядка"
                >
                  <RotateCw className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onTouchAim?.(!hud.isAiming);
                  }}
                  className={`flex items-center justify-center border p-2.5 ${
                    hud.isAiming
                      ? 'border-[#56ccf2] bg-[#132630] text-[#56ccf2]'
                      : 'border-white/20 bg-[#0b100d]/88 text-[#cfd6cc]'
                  }`}
                  title="Прицел"
                >
                  <Crosshair className="h-4 w-4" />
                </button>
              </div>

              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onTouchFire?.(true);
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  onTouchFire?.(false);
                }}
                onPointerCancel={(e) => {
                  e.stopPropagation();
                  onTouchFire?.(false);
                }}
                className="flex h-20 w-20 items-center justify-center rounded-full border-2 border-[#eb5757]/80 bg-[#3a1414]/88 font-display text-sm font-bold tracking-wider text-white active:bg-[#5e1e1e]"
              >
                ОГОНЬ
              </button>
            </div>
          </div>
        </>
      )}

      {/* CENTER: Tactical Crosshair, Optic Reticle, Hitmarker & Circular [E] Hold Prompt */}
      {(hud.cameraMode === 'fps' || (hud.cameraMode === 'vehicle' && hud.vehicleHasTurret)) &&
        !hud.isAiming && (
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
            <div className="relative h-1 w-1 rounded-full bg-white/85">
              <span
                className="absolute left-1/2 h-2.5 w-[1.5px] -translate-x-1/2 bg-white/85"
                style={{ bottom: `${spreadPx}px` }}
              />
              <span
                className="absolute left-1/2 h-2.5 w-[1.5px] -translate-x-1/2 bg-white/85"
                style={{ top: `${spreadPx}px` }}
              />
              <span
                className="absolute top-1/2 h-[1.5px] w-2.5 -translate-y-1/2 bg-white/85"
                style={{ right: `${spreadPx}px` }}
              />
              <span
                className="absolute top-1/2 h-[1.5px] w-2.5 -translate-y-1/2 bg-white/85"
                style={{ left: `${spreadPx}px` }}
              />
            </div>
          </div>
        )}

      {hud.cameraMode === 'fps' && hud.isAiming && (
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          <Crosshair
            className={`h-5 w-5 ${isThermalAiming ? 'text-cyan-300' : 'text-red-400/90'}`}
          />
        </div>
      )}

      {hud.hitMarkerTimer > 0 && (
        <div className="hitmarker-pop absolute left-1/2 top-1/2 h-6 w-6">
          <div
            className={`absolute inset-0 rotate-45 border-t-2 border-b-2 ${
              hud.headshotMarker ? 'border-amber-300' : 'border-red-400/95'
            }`}
          />
          <div
            className={`absolute inset-0 -rotate-45 border-t-2 border-b-2 ${
              hud.headshotMarker ? 'border-amber-300' : 'border-red-400/95'
            }`}
          />
        </div>
      )}

      {hud.interactPrompt && (
        <div className="absolute left-1/2 top-[59%] flex -translate-x-1/2 items-center gap-3 border border-[#d9a441]/55 bg-[#0a0f0c]/94 px-4 py-2 text-xs font-medium text-[#f6e4b8] max-w-[88vw]">
          {hud.interactProgress > 0 && (
            <svg className="h-6 w-6 shrink-0 -rotate-90" viewBox="0 0 24 24">
              <circle
                cx="12"
                cy="12"
                r="9"
                fill="none"
                stroke="rgba(255,255,255,0.16)"
                strokeWidth="2.5"
              />
              <circle
                cx="12"
                cy="12"
                r="9"
                fill="none"
                stroke="#f2c94c"
                strokeWidth="2.5"
                strokeDasharray={56.55}
                strokeDashoffset={56.55 * (1 - hud.interactProgress)}
              />
            </svg>
          )}
          <span className="truncate">{hud.interactPrompt}</span>
        </div>
      )}

      {!hud.pointerLocked && !touchActive && (
        <div className="pointer-events-auto absolute left-1/2 top-16 -translate-x-1/2">
          <button
            onClick={onLockPointer}
            className="cursor-pointer border border-white/20 bg-[#101612]/94 px-4 py-1.5 text-xs font-medium text-[#e6ebe4] transition-colors hover:bg-[#1a241d] whitespace-nowrap"
          >
            Нажмите на экран для захвата мыши · [Esc] Пауза
          </button>
        </div>
      )}
    </div>
  );
};
