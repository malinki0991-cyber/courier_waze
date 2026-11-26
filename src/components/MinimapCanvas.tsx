import React, { useEffect, useRef } from 'react';
import {
  getBuildingFootprints,
  hasHarborWater,
  hasRiverOnMap,
  riverCenterZ,
  roadCenterX,
} from '../game/terrain';
import { HudSnapshot, MapBiomeId } from '../game/types';

interface MinimapCanvasProps {
  hud: HudSnapshot;
  size: number;
  fullMap?: boolean;
  onMapClick?: (worldX: number, worldZ: number) => void;
}

const BIOME_THEME: Record<
  MapBiomeId,
  { label: string; bgInner: string; bgOuter: string; tint: string; roadColor: string }
> = {
  forest_frontier: {
    label: 'СЕВЕРНЫЙ ЛЕС · ОКОПЫ',
    bgInner: '#121b13',
    bgOuter: '#090d09',
    tint: 'rgba(38, 76, 36, 0.24)',
    roadColor: 'rgba(155, 134, 98, 0.65)',
  },
  river_kpp: {
    label: 'РЕЧНОЙ КАНЬОН · ПЕРЕПРАВА',
    bgInner: '#141a15',
    bgOuter: '#090d0b',
    tint: 'rgba(84, 96, 52, 0.18)',
    roadColor: 'rgba(168, 148, 112, 0.68)',
  },
  rural_village: {
    label: 'ХУТОР ЗАРЕЧЬЕ · ДЕРЕВНЯ',
    bgInner: '#171912',
    bgOuter: '#0b0c09',
    tint: 'rgba(96, 86, 58, 0.20)',
    roadColor: 'rgba(176, 152, 114, 0.72)',
  },
  ruined_city: {
    label: 'РАЗРУШЕННЫЙ КВАРТАЛ',
    bgInner: '#16181a',
    bgOuter: '#0a0b0d',
    tint: 'rgba(84, 88, 94, 0.24)',
    roadColor: 'rgba(128, 132, 138, 0.74)',
  },
  alpine_base: {
    label: 'ВЫСОКОГОРНАЯ СНЕЖНАЯ БАЗА',
    bgInner: '#1b242b',
    bgOuter: '#0c1116',
    tint: 'rgba(178, 202, 222, 0.18)',
    roadColor: 'rgba(148, 162, 174, 0.72)',
  },
  industrial_zone: {
    label: 'ПРОМЗОНА «ВЕКТОР» · ЦЕХА',
    bgInner: '#17191b',
    bgOuter: '#0a0b0d',
    tint: 'rgba(92, 98, 104, 0.22)',
    roadColor: 'rgba(136, 140, 145, 0.72)',
  },
  mountain_ridge: {
    label: 'ПЕРЕВАЛ «ГРАНИТ» · ХРЕБЕТ',
    bgInner: '#182026',
    bgOuter: '#0a0e12',
    tint: 'rgba(124, 144, 162, 0.20)',
    roadColor: 'rgba(154, 148, 136, 0.70)',
  },
  farmlands: {
    label: 'СОВХОЗНЫЕ ПОЛЯ · АМБАРЫ',
    bgInner: '#191d12',
    bgOuter: '#0b0d09',
    tint: 'rgba(122, 118, 62, 0.22)',
    roadColor: 'rgba(174, 150, 108, 0.72)',
  },
  coastal_port: {
    label: 'МОРСКОЙ ПОРТ «ВОСТОК»',
    bgInner: '#121b20',
    bgOuter: '#080c0f',
    tint: 'rgba(56, 102, 128, 0.22)',
    roadColor: 'rgba(142, 148, 152, 0.72)',
  },
  abandoned_airfield: {
    label: 'АЭРОДРОМ «ЗАПАДНЫЙ» · ВПП',
    bgInner: '#181a18',
    bgOuter: '#0b0c0b',
    tint: 'rgba(104, 108, 96, 0.20)',
    roadColor: 'rgba(152, 154, 148, 0.78)',
  },
  rail_station: {
    label: 'УЗЛОВАЯ СТАНЦИЯ · ДЕПО',
    bgInner: '#161719',
    bgOuter: '#090a0c',
    tint: 'rgba(92, 86, 82, 0.22)',
    roadColor: 'rgba(140, 134, 126, 0.72)',
  },
};

export const MinimapCanvas: React.FC<MinimapCanvasProps> = ({
  hud,
  size,
  fullMap = false,
  onMapClick,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const mapId = hud.mapId ?? 'forest_frontier';
    const theme = BIOME_THEME[mapId] ?? BIOME_THEME.forest_frontier;

    const bgGrad = ctx.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w * 0.75);
    bgGrad.addColorStop(0, theme.bgInner);
    bgGrad.addColorStop(1, theme.bgOuter);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    const worldToScreen = (wx: number, wz: number): [number, number] => {
      if (fullMap) {
        const sx = ((wx + 160) / 320) * w;
        const sy = h - ((wz + 160) / 320) * h;
        return [sx, sy];
      }
      const range = 86;
      const sx = w / 2 + ((wx - hud.playerX) / range) * (w / 2);
      const sy = h / 2 - ((wz - hud.playerZ) / range) * (h / 2);
      return [sx, sy];
    };

    const pxPerMeter = fullMap ? w / 320 : w / 172;

    // Biome sector tint & label
    const [bx1, by2] = worldToScreen(-160, -160);
    const [bx2, by1] = worldToScreen(160, 160);
    ctx.fillStyle = theme.tint;
    ctx.fillRect(bx1, by1, bx2 - bx1, by2 - by1);

    // Harbor water on coastal_port
    if (hasHarborWater(mapId)) {
      const [hx1, hy1] = worldToScreen(-160, 160);
      const [hx2, hy2] = worldToScreen(160, 82);
      ctx.fillStyle = 'rgba(34, 108, 146, 0.45)';
      ctx.fillRect(hx1, hy1, hx2 - hx1, hy2 - hy1);
    }

    if (fullMap) {
      ctx.fillStyle = 'rgba(218, 228, 214, 0.62)';
      ctx.font = '600 11px "JetBrains Mono", monospace';
      ctx.fillText(theme.label, 12, 18);
    }

    // Tactical grid lines & range rings
    ctx.strokeStyle = 'rgba(130, 165, 136, 0.11)';
    ctx.lineWidth = 1;
    const step = fullMap ? w / 6 : w / 4;
    for (let i = step; i < w; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(w, i);
      ctx.stroke();
    }

    if (!fullMap) {
      ctx.strokeStyle = 'rgba(123, 228, 149, 0.14)';
      [0.28, 0.56, 0.84].forEach((r) => {
        ctx.beginPath();
        ctx.arc(w / 2, h / 2, (w / 2) * r, 0, Math.PI * 2);
        ctx.stroke();
      });

      const sweepAngle = (hud.missionTimer * 1.4) % (Math.PI * 2);
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.rotate(sweepAngle);
      const sweepGrad = ctx.createLinearGradient(0, 0, w * 0.45, 0);
      sweepGrad.addColorStop(0, 'rgba(123, 228, 149, 0.18)');
      sweepGrad.addColorStop(1, 'rgba(123, 228, 149, 0.02)');
      ctx.fillStyle = sweepGrad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, w * 0.5, -0.35, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Playable boundary outline
    ctx.strokeStyle = 'rgba(217, 164, 65, 0.36)';
    ctx.setLineDash([4, 4]);
    ctx.strokeRect(bx1, by1, bx2 - bx1, by2 - by1);
    ctx.setLineDash([]);

    // River / Creek
    if (hasRiverOnMap(mapId)) {
      ctx.strokeStyle = 'rgba(65, 145, 172, 0.78)';
      ctx.lineWidth = Math.max(2.2, (mapId === 'river_kpp' ? 6.4 : 4.2) * pxPerMeter);
      ctx.beginPath();
      for (let x = -160; x <= 160; x += 6) {
        const [rx, ry] = worldToScreen(x, riverCenterZ(x, mapId));
        if (x === -160) ctx.moveTo(rx, ry);
        else ctx.lineTo(rx, ry);
      }
      ctx.stroke();
    }

    // Main road / runway
    ctx.strokeStyle = theme.roadColor;
    ctx.lineWidth =
      mapId === 'abandoned_airfield'
        ? Math.max(6, 18 * pxPerMeter)
        : mapId === 'ruined_city'
        ? Math.max(4, 11 * pxPerMeter)
        : fullMap
        ? 4.2
        : 3.4;
    ctx.beginPath();
    const roadMaxZ = mapId === 'coastal_port' ? 80 : 160;
    for (let z = -160; z <= roadMaxZ; z += 6) {
      const [rx, ry] = worldToScreen(roadCenterX(z, mapId), z);
      if (z === -160) ctx.moveTo(rx, ry);
      else ctx.lineTo(rx, ry);
    }
    ctx.stroke();

    if (mapId === 'rail_station') {
      ctx.strokeStyle = 'rgba(180, 148, 112, 0.62)';
      ctx.lineWidth = Math.max(1.5, 2.2 * pxPerMeter);
      for (const tx of [2, 12, 22]) {
        const [sx1, sy1] = worldToScreen(tx, -150);
        const [sx2, sy2] = worldToScreen(tx, 150);
        ctx.beginPath();
        ctx.moveTo(sx1, sy1);
        ctx.lineTo(sx2, sy2);
        ctx.stroke();
      }
    }

    if (mapId === 'ruined_city') {
      const [cx1, cy1] = worldToScreen(-80, 10);
      const [cx2, cy2] = worldToScreen(80, 10);
      ctx.lineWidth = Math.max(3, 8 * pxPerMeter);
      ctx.beginPath();
      ctx.moveTo(cx1, cy1);
      ctx.lineTo(cx2, cy2);
      ctx.stroke();
    }

    // Bridges
    if (mapId === 'river_kpp') {
      ctx.fillStyle = '#c4a77d';
      const brZ = riverCenterZ(roadCenterX(8, mapId), mapId);
      const brX = roadCenterX(brZ, mapId);
      const [brSx, brSy] = worldToScreen(brX, brZ);
      ctx.fillRect(brSx - 4, brSy - 5, 8, 10);

      const wbZ = riverCenterZ(-16, mapId);
      const [wbSx, wbSy] = worldToScreen(-16, wbZ);
      ctx.fillRect(wbSx - 3, wbSy - 5, 6, 10);
    } else if (mapId === 'rural_village') {
      ctx.fillStyle = '#c4a77d';
      const brZ = riverCenterZ(roadCenterX(-58, mapId), mapId);
      const brX = roadCenterX(brZ, mapId);
      const [brSx, brSy] = worldToScreen(brX, brZ);
      ctx.fillRect(brSx - 4, brSy - 5, 8, 10);
    }

    // Helipad ring on Alpine Base
    if (mapId === 'alpine_base') {
      const [hpSx, hpSy] = worldToScreen(0, 28);
      ctx.strokeStyle = 'rgba(217, 164, 65, 0.72)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(hpSx, hpSy, Math.max(4, 10 * pxPerMeter), 0, Math.PI * 2);
      ctx.stroke();
    }

    // Per-map Building footprints
    getBuildingFootprints(mapId).forEach((bf) => {
      const [sx1, sy2] = worldToScreen(bf.x - bf.w / 2, bf.z - bf.d / 2);
      const [sx2, sy1] = worldToScreen(bf.x + bf.w / 2, bf.z + bf.d / 2);
      ctx.fillStyle =
        bf.kind === 'hangar' || bf.kind === 'factory'
          ? 'rgba(104, 134, 112, 0.8)'
          : bf.kind === 'bunker'
          ? 'rgba(128, 128, 118, 0.85)'
          : bf.kind === 'city_ruin'
          ? 'rgba(148, 132, 122, 0.78)'
          : bf.kind === 'bunker_log'
          ? 'rgba(120, 108, 88, 0.84)'
          : 'rgba(176, 166, 146, 0.8)';
      ctx.fillRect(sx1, sy1, sx2 - sx1, sy2 - sy1);
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1;
      ctx.strokeRect(sx1, sy1, sx2 - sx1, sy2 - sy1);
    });

    // EW Jamming Circles
    hud.markers.forEach((m) => {
      if (m.type === 'ew_zone' && m.radius) {
        const [ex, ey] = worldToScreen(m.x, m.z);
        const rPx = m.radius * pxPerMeter;
        ctx.fillStyle = 'rgba(220, 60, 50, 0.14)';
        ctx.strokeStyle = 'rgba(235, 87, 87, 0.78)';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(ex, ey, rPx, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
      }
    });

    // Markers
    hud.markers.forEach((m) => {
      const [mx, my] = worldToScreen(m.x, m.z);
      if (m.type === 'pickup') {
        ctx.fillStyle = '#56ccf2';
        ctx.fillRect(mx - 2.5, my - 2.5, 5, 5);
      } else if (m.type === 'vehicle') {
        ctx.strokeStyle = '#d9a441';
        ctx.fillStyle = 'rgba(217, 164, 65, 0.25)';
        ctx.lineWidth = 1.3;
        ctx.fillRect(mx - 4, my - 3, 8, 6);
        ctx.strokeRect(mx - 4, my - 3, 8, 6);
      } else if (m.type === 'convoy') {
        ctx.fillStyle = '#56ccf2';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.4;
        ctx.fillRect(mx - 5, my - 5, 10, 10);
        ctx.strokeRect(mx - 5, my - 5, 10, 10);
      } else if (m.type === 'survivor') {
        ctx.fillStyle = '#6fcf97';
        ctx.beginPath();
        ctx.arc(mx, my, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      } else if (m.type === 'event') {
        ctx.strokeStyle = '#f2994a';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(mx, my, 6.5, 0, Math.PI * 2);
        ctx.stroke();
      } else if (m.type === 'objective') {
        ctx.strokeStyle = 'rgba(242, 201, 76, 0.4)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(mx, my, 9, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#f2c94c';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(mx, my, 5.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#f2c94c';
        ctx.beginPath();
        ctx.arc(mx, my, 2.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (m.type === 'waypoint') {
        ctx.strokeStyle = '#6fcf97';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(mx - 5, my - 5);
        ctx.lineTo(mx + 5, my + 5);
        ctx.moveTo(mx + 5, my - 5);
        ctx.lineTo(mx - 5, my + 5);
        ctx.stroke();
      } else if (m.type === 'squad' || m.type === 'ally_patrol' || m.type === 'mp_ally') {
        ctx.fillStyle = m.type === 'mp_ally' ? '#56ccf2' : m.type === 'squad' ? '#5ca8ff' : '#73d6c4';
        ctx.beginPath();
        ctx.arc(mx, my, m.type === 'mp_ally' ? 4.4 : m.type === 'squad' ? 3.6 : 2.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#0c110e';
        ctx.lineWidth = 1;
        ctx.stroke();
        if ((fullMap || m.type === 'mp_ally') && m.label) {
          ctx.fillStyle = '#bfe6ff';
          ctx.font = '10px "Public Sans", sans-serif';
          ctx.fillText(m.label, mx + 6, my + 3);
        }
      } else if (m.type === 'enemy' || m.type === 'mp_enemy') {
        ctx.fillStyle = '#eb5757';
        ctx.beginPath();
        ctx.moveTo(mx, my - 4.8);
        ctx.lineTo(mx + 4.8, my);
        ctx.lineTo(mx, my + 4.8);
        ctx.lineTo(mx - 4.8, my);
        ctx.closePath();
        ctx.fill();
        if (fullMap && m.label) {
          ctx.fillStyle = '#ffb8b8';
          ctx.font = '10px "Public Sans", sans-serif';
          ctx.fillText(m.label, mx + 6, my + 3);
        }
      } else if (m.type === 'drone_ally') {
        ctx.strokeStyle = '#6fcf97';
        ctx.lineWidth = 1.6;
        ctx.strokeRect(mx - 4, my - 4, 8, 8);
      } else if (m.type === 'drone_enemy') {
        ctx.strokeStyle = '#ff6b4a';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(mx, my, 4.5, 0, Math.PI * 2);
        ctx.stroke();
      } else if (m.type === 'crater') {
        const rPx = Math.max(2.5, (m.radius ?? 2) * pxPerMeter);
        ctx.fillStyle = 'rgba(26, 20, 16, 0.72)';
        ctx.strokeStyle = 'rgba(138, 112, 86, 0.65)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(mx, my, rPx, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (m.type === 'camp_object') {
        ctx.fillStyle = '#9ee493';
        ctx.fillRect(mx - 2.5, my - 2.5, 5, 5);
        ctx.strokeStyle = '#0c110e';
        ctx.lineWidth = 0.8;
        ctx.strokeRect(mx - 2.5, my - 2.5, 5, 5);
      } else if (m.type === 'wreckage') {
        ctx.fillStyle = '#f2c94c';
        ctx.beginPath();
        ctx.arc(mx, my, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#14110a';
        ctx.lineWidth = 1;
        ctx.stroke();
        if (fullMap && m.label) {
          ctx.fillStyle = '#f6dc8d';
          ctx.font = '10px "Public Sans", sans-serif';
          ctx.fillText(m.label, mx + 6, my + 3);
        }
      } else if (m.type === 'flying_object') {
        ctx.strokeStyle = '#ffb347';
        ctx.fillStyle = 'rgba(255, 179, 71, 0.28)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(mx, my - 6);
        ctx.lineTo(mx + 5, my + 4);
        ctx.lineTo(mx - 5, my + 4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        if (fullMap && m.label) {
          ctx.fillStyle = '#ffd18c';
          ctx.font = '10px "JetBrains Mono", monospace';
          ctx.fillText(m.label, mx + 7, my + 3);
        }
      }
    });

    // Player cone + triangle
    const [px, py] = worldToScreen(hud.playerX, hud.playerZ);
    const heading = -hud.playerYaw;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(heading);
    const fovGrad = ctx.createLinearGradient(0, 0, 0, -34);
    fovGrad.addColorStop(0, 'rgba(123, 228, 149, 0.28)');
    fovGrad.addColorStop(1, 'rgba(123, 228, 149, 0.02)');
    ctx.fillStyle = fovGrad;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-16, -34);
    ctx.lineTo(16, -34);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#7be495';
    ctx.beginPath();
    ctx.moveTo(0, -6.5);
    ctx.lineTo(4.8, 5);
    ctx.lineTo(0, 2.8);
    ctx.lineTo(-4.8, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    if (!fullMap) {
      ctx.fillStyle = 'rgba(205, 220, 205, 0.55)';
      ctx.font = '600 9px "JetBrains Mono", monospace';
      ctx.fillText('С', w / 2 - 3, 11);
      ctx.fillText('Ю', w / 2 - 3, h - 4);
      ctx.fillText('З', 4, h / 2 + 3);
      ctx.fillText('В', w - 10, h / 2 + 3);
    }

    // EW interference static noise on minimap
    if (hud.ewInterference > 0.25) {
      ctx.fillStyle = `rgba(235, 87, 87, ${hud.ewInterference * 0.28})`;
      for (let i = 0; i < 24; i++) {
        ctx.fillRect(Math.random() * w, Math.random() * h, 18 + Math.random() * 34, 1.6);
      }
    }
  }, [hud, fullMap]);

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!fullMap || !onMapClick || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    const wx = nx * 320 - 160;
    const wz = (1 - ny) * 320 - 160;
    onMapClick(wx, wz);
  };

  return (
    <canvas
      ref={canvasRef}
      width={size}
      height={size}
      onClick={handleClick}
      className={`block border border-white/15 bg-[#090d0a] ${fullMap ? 'cursor-crosshair' : ''}`}
    />
  );
};
