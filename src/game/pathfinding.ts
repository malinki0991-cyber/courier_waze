import * as THREE from 'three';
import {
  BoxCollider,
  CoverSpot,
  distanceToRiver,
  distanceToRoad,
  getActiveMapId,
  getPondProximityAt,
  groundHeightAt,
  hasHarborWater,
  hasRiverOnMap,
  PLAYABLE_BOUNDS,
  riverCenterZ,
  roadCenterX,
  WorldCollisionData,
} from './terrain';
import { MapBiomeId } from './types';

export interface NavPoint {
  x: number;
  z: number;
}

export class NavGrid {
  public readonly cellSize = 1.6;
  public readonly minX = -164;
  public readonly minZ = -164;
  public readonly cols = 206; // covers -164 .. +165.6
  public readonly rows = 206; // covers -164 .. +165.6
  private readonly grid: Uint8Array; // 0 = walkable, 1 = blocked
  private currentMapId: MapBiomeId = 'forest_frontier';

  // Preallocated scratch buffers for zero-GC A*
  private readonly gScore: Float32Array;
  private readonly fScore: Float32Array;
  private readonly cameFrom: Int32Array;
  private readonly closed: Uint8Array;
  private readonly openHeap: Int32Array;
  private readonly inOpen: Uint8Array;
  private readonly rawPath: number[] = [];

  constructor(collisions: WorldCollisionData, mapId: MapBiomeId = getActiveMapId()) {
    const total = this.cols * this.rows;
    this.grid = new Uint8Array(total);
    this.gScore = new Float32Array(total);
    this.fScore = new Float32Array(total);
    this.cameFrom = new Int32Array(total);
    this.closed = new Uint8Array(total);
    this.openHeap = new Int32Array(total);
    this.inOpen = new Uint8Array(total);

    this.rebuild(collisions, mapId);
  }

  public worldToCell(wx: number, wz: number): [number, number] {
    const c = Math.max(0, Math.min(this.cols - 1, Math.floor((wx - this.minX) / this.cellSize)));
    const r = Math.max(0, Math.min(this.rows - 1, Math.floor((wz - this.minZ) / this.cellSize)));
    return [c, r];
  }

  public cellToWorld(c: number, r: number): NavPoint {
    return {
      x: this.minX + (c + 0.5) * this.cellSize,
      z: this.minZ + (r + 0.5) * this.cellSize,
    };
  }

  public isCellWalkable(c: number, r: number): boolean {
    if (c < 0 || c >= this.cols || r < 0 || r >= this.rows) return false;
    return this.grid[r * this.cols + c] === 0;
  }

  public isWorldWalkable(wx: number, wz: number): boolean {
    const [c, r] = this.worldToCell(wx, wz);
    return this.isCellWalkable(c, r);
  }

  public rebuild(collisions: WorldCollisionData, mapId: MapBiomeId = getActiveMapId()): void {
    this.currentMapId = mapId;
    this.grid.fill(0);

    const hasRiver = hasRiverOnMap(mapId);
    const hasHarbor = hasHarborWater(mapId);
    const mainBridgeZ = hasRiver ? riverCenterZ(roadCenterX(0, mapId), mapId) : 0;
    const mainBridgeX = hasRiver ? roadCenterX(mainBridgeZ, mapId) : 0;
    const westBridgeX =
      mapId === 'river_kpp'
        ? -16
        : mapId === 'forest_frontier'
        ? -22
        : mapId === 'rural_village'
        ? -24
        : roadCenterX(-58, mapId);
    const westBridgeZ = hasRiver ? riverCenterZ(westBridgeX, mapId) : 0;

    for (let r = 0; r < this.rows; r++) {
      const wz = this.minZ + (r + 0.5) * this.cellSize;
      for (let c = 0; c < this.cols; c++) {
        const wx = this.minX + (c + 0.5) * this.cellSize;

        if (
          wx < PLAYABLE_BOUNDS.minX + 1 ||
          wx > PLAYABLE_BOUNDS.maxX - 1 ||
          wz < PLAYABLE_BOUNDS.minZ + 1 ||
          wz > PLAYABLE_BOUNDS.maxZ - 1
        ) {
          this.grid[r * this.cols + c] = 1;
          continue;
        }

        if (hasHarbor && wz > 83 && Math.abs(wx) > 9) {
          this.grid[r * this.cols + c] = 1;
          continue;
        }

        const pond = getPondProximityAt(wx, wz, mapId);
        if (pond.pond && pond.normDist < 0.85 && groundHeightAt(wx, wz, mapId) < pond.pond.waterY - 0.14) {
          this.grid[r * this.cols + c] = 1;
          continue;
        }

        if (hasRiver) {
          const nearMainBridge =
            Math.abs(wx - mainBridgeX) < 3.4 && Math.abs(wz - mainBridgeZ) < 8.0;
          const nearWestBridge =
            (mapId === 'river_kpp' &&
              Math.abs(wx - westBridgeX) < 2.2 &&
              Math.abs(wz - westBridgeZ) < 7.5) ||
            ((mapId === 'forest_frontier' || mapId === 'rural_village') &&
              Math.abs(wx - westBridgeX) < 1.35 &&
              Math.abs(wz - westBridgeZ) < 5.2);
          if (!nearMainBridge && !nearWestBridge && distanceToRiver(wx, wz, mapId) < 3.6) {
            if (groundHeightAt(wx, wz, mapId) < -0.35 && distanceToRoad(wx, wz, mapId) > 3.2) {
              this.grid[r * this.cols + c] = 1;
              continue;
            }
          }
        }
      }
    }

    // 2. Mark cylinders (trees/rocks/barrels)
    for (let i = 0; i < collisions.cylinders.length; i++) {
      const cy = collisions.cylinders[i];
      if (cy.radius < 0.35) continue;
      const rad = cy.radius + 0.45;
      const [c0, r0] = this.worldToCell(cy.x - rad, cy.z - rad);
      const [c1, r1] = this.worldToCell(cy.x + rad, cy.z + rad);
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          const p = this.cellToWorld(c, r);
          if (Math.hypot(p.x - cy.x, p.z - cy.z) <= rad) {
            this.grid[r * this.cols + c] = 1;
          }
        }
      }
    }

    // 3. Mark solid ground-level boxes (walls, props, vehicles)
    for (let i = 0; i < collisions.boxes.length; i++) {
      this.markBox(collisions.boxes[i], 1);
    }

    if (hasRiver) {
      const carveRect = (minX: number, maxX: number, minZ: number, maxZ: number) => {
        const [c0, r0] = this.worldToCell(minX, minZ);
        const [c1, r1] = this.worldToCell(maxX, maxZ);
        for (let r = r0; r <= r1; r++) {
          for (let c = c0; c <= c1; c++) {
            this.grid[r * this.cols + c] = 0;
          }
        }
      };
      carveRect(mainBridgeX - 2.8, mainBridgeX + 2.8, mainBridgeZ - 7.5, mainBridgeZ + 7.5);
      if (mapId === 'river_kpp') {
        carveRect(westBridgeX - 1.6, westBridgeX + 1.6, westBridgeZ - 7.0, westBridgeZ + 7.0);
      } else if (mapId === 'forest_frontier' || mapId === 'rural_village') {
        carveRect(westBridgeX - 1.0, westBridgeX + 1.0, westBridgeZ - 5.0, westBridgeZ + 5.0);
      }
    }
  }

  public markBox(b: BoxCollider, blocked: 0 | 1): void {
    if (b.maxY <= -99) return;
    const minY = b.minY ?? -10;
    const groundY = groundHeightAt(
      (b.minX + b.maxX) * 0.5,
      (b.minZ + b.maxZ) * 0.5,
      this.currentMapId
    );
    if (minY > groundY + 2.2) return;
    if (b.maxY < groundY + 0.55) return;

    // Modest pad preserves interior doorways (1.9m–2.2m wide) walkable for AI
    const pad = 0.34;
    const [c0, r0] = this.worldToCell(b.minX - pad, b.minZ - pad);
    const [c1, r1] = this.worldToCell(b.maxX + pad, b.maxZ + pad);
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        this.grid[r * this.cols + c] = blocked;
      }
    }
  }

  private findNearestWalkable(c: number, r: number): [number, number] {
    if (this.isCellWalkable(c, r)) return [c, r];
    for (let rad = 1; rad <= 6; rad++) {
      for (let dr = -rad; dr <= rad; dr++) {
        for (let dc = -rad; dc <= rad; dc++) {
          if (Math.abs(dr) !== rad && Math.abs(dc) !== rad) continue;
          if (this.isCellWalkable(c + dc, r + dr)) return [c + dc, r + dr];
        }
      }
    }
    return [c, r];
  }

  private hasLineOfSight(c0: number, r0: number, c1: number, r1: number): boolean {
    const steps = Math.max(Math.abs(c1 - c0), Math.abs(r1 - r0)) * 2;
    if (steps === 0) return true;
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const c = Math.round(c0 + (c1 - c0) * t);
      const r = Math.round(r0 + (r1 - r0) * t);
      if (!this.isCellWalkable(c, r)) return false;
    }
    return true;
  }

  public findPath(sx: number, sz: number, gx: number, gz: number, maxExpansions = 2200): NavPoint[] {
    let [sc, sr] = this.worldToCell(sx, sz);
    let [gc, gr] = this.worldToCell(gx, gz);
    [sc, sr] = this.findNearestWalkable(sc, sr);
    [gc, gr] = this.findNearestWalkable(gc, gr);

    if (sc === gc && sr === gr) {
      return [{ x: gx, z: gz }];
    }

    if (Math.hypot(gc - sc, gr - sr) < 28 && this.hasLineOfSight(sc, sr, gc, gr)) {
      return [{ x: gx, z: gz }];
    }

    this.gScore.fill(1e9);
    this.fScore.fill(1e9);
    this.cameFrom.fill(-1);
    this.closed.fill(0);
    this.inOpen.fill(0);

    const startIdx = sr * this.cols + sc;
    const goalIdx = gr * this.cols + gc;

    this.gScore[startIdx] = 0;
    const h0 = Math.hypot(gc - sc, gr - sr);
    this.fScore[startIdx] = h0;

    let heapSize = 0;
    const pushHeap = (nodeIdx: number) => {
      let i = heapSize++;
      this.openHeap[i] = nodeIdx;
      this.inOpen[nodeIdx] = 1;
      while (i > 0) {
        const parent = (i - 1) >> 1;
        if (this.fScore[this.openHeap[parent]] <= this.fScore[this.openHeap[i]]) break;
        const tmp = this.openHeap[parent];
        this.openHeap[parent] = this.openHeap[i];
        this.openHeap[i] = tmp;
        i = parent;
      }
    };
    const popHeap = (): number => {
      const top = this.openHeap[0];
      heapSize--;
      if (heapSize > 0) {
        this.openHeap[0] = this.openHeap[heapSize];
        let i = 0;
        while (true) {
          let smallest = i;
          const l = i * 2 + 1;
          const r = l + 1;
          if (l < heapSize && this.fScore[this.openHeap[l]] < this.fScore[this.openHeap[smallest]]) {
            smallest = l;
          }
          if (r < heapSize && this.fScore[this.openHeap[r]] < this.fScore[this.openHeap[smallest]]) {
            smallest = r;
          }
          if (smallest === i) break;
          const tmp = this.openHeap[i];
          this.openHeap[i] = this.openHeap[smallest];
          this.openHeap[smallest] = tmp;
          i = smallest;
        }
      }
      this.inOpen[top] = 0;
      return top;
    };

    pushHeap(startIdx);
    let bestClosest = startIdx;
    let bestClosestH = h0;
    let expansions = 0;
    let found = false;

    const dirs = [
      [1, 0, 1],
      [-1, 0, 1],
      [0, 1, 1],
      [0, -1, 1],
      [1, 1, 1.414],
      [-1, 1, 1.414],
      [1, -1, 1.414],
      [-1, -1, 1.414],
    ];

    while (heapSize > 0 && expansions < maxExpansions) {
      const curr = popHeap();
      if (curr === goalIdx) {
        found = true;
        break;
      }
      this.closed[curr] = 1;
      expansions++;

      const cc = curr % this.cols;
      const cr = (curr / this.cols) | 0;

      for (let d = 0; d < 8; d++) {
        const nc = cc + dirs[d][0];
        const nr = cr + dirs[d][1];
        if (!this.isCellWalkable(nc, nr)) continue;
        if (d >= 4) {
          if (!this.isCellWalkable(cc + dirs[d][0], cr) || !this.isCellWalkable(cc, cr + dirs[d][1])) {
            continue;
          }
        }
        const nIdx = nr * this.cols + nc;
        if (this.closed[nIdx]) continue;

        const tentativeG = this.gScore[curr] + dirs[d][2];
        if (tentativeG < this.gScore[nIdx]) {
          this.cameFrom[nIdx] = curr;
          this.gScore[nIdx] = tentativeG;
          const dx = gc - nc;
          const dz = gr - nr;
          const h = Math.max(Math.abs(dx), Math.abs(dz)) + 0.414 * Math.min(Math.abs(dx), Math.abs(dz));
          this.fScore[nIdx] = tentativeG + h * 1.15;
          if (h < bestClosestH) {
            bestClosestH = h;
            bestClosest = nIdx;
          }
          if (!this.inOpen[nIdx]) {
            pushHeap(nIdx);
          }
        }
      }
    }

    let trace = found ? goalIdx : bestClosest;
    this.rawPath.length = 0;
    while (trace !== -1 && trace !== startIdx) {
      this.rawPath.push(trace);
      trace = this.cameFrom[trace];
    }
    this.rawPath.reverse();

    if (this.rawPath.length === 0) {
      return [{ x: gx, z: gz }];
    }

    const smoothed: NavPoint[] = [];
    let anchorC = sc;
    let anchorR = sr;
    let idx = 0;
    while (idx < this.rawPath.length) {
      let furthest = idx;
      for (let k = Math.min(this.rawPath.length - 1, idx + 14); k > idx; k--) {
        const node = this.rawPath[k];
        const kc = node % this.cols;
        const kr = (node / this.cols) | 0;
        if (this.hasLineOfSight(anchorC, anchorR, kc, kr)) {
          furthest = k;
          break;
        }
      }
      const chosen = this.rawPath[furthest];
      const cc = chosen % this.cols;
      const cr = (chosen / this.cols) | 0;
      smoothed.push(chosen === goalIdx ? { x: gx, z: gz } : this.cellToWorld(cc, cr));
      anchorC = cc;
      anchorR = cr;
      idx = furthest + 1;
    }

    return smoothed;
  }
}

export function findTacticalCoverPoint(
  actorPos: THREE.Vector3,
  threatPos: THREE.Vector3,
  covers: CoverSpot[],
  navGrid: NavGrid,
  maxRadius = 22,
  lateralBias = 0
): NavPoint | null {
  let bestScore = Infinity;
  let bestSpot: NavPoint | null = null;

  for (let i = 0; i < covers.length; i++) {
    const cov = covers[i];
    const distFromActor = Math.hypot(cov.x - actorPos.x, cov.z - actorPos.z);
    if (distFromActor > maxRadius) continue;

    const tx = threatPos.x - cov.x;
    const tz = threatPos.z - cov.z;
    const tLen = Math.hypot(tx, tz);
    if (tLen < 3.5) continue;

    const dirToThreatX = tx / tLen;
    const dirToThreatZ = tz / tLen;
    const perpX = -dirToThreatZ;
    const perpZ = dirToThreatX;

    const standX = cov.x - dirToThreatX * 1.28 + perpX * lateralBias * 0.75;
    const standZ = cov.z - dirToThreatZ * 1.28 + perpZ * lateralBias * 0.75;
    if (!navGrid.isWorldWalkable(standX, standZ)) continue;

    const distToThreat = Math.hypot(standX - threatPos.x, standZ - threatPos.z);
    if (distToThreat < 5.5) continue;

    const score = distFromActor * 1.15 - Math.min(24, distToThreat) * 0.25;
    if (score < bestScore) {
      bestScore = score;
      bestSpot = { x: standX, z: standZ };
    }
  }

  return bestSpot;
}
