import type { NavGridBalance } from "../config/balance";
import { distanceToPath } from "../world/heightfield";

export interface NavObstacle {
  x: number;
  z: number;
  radius: number;
}

const SQRT2 = Math.SQRT2;
const NEIGHBOR_DX = [1, -1, 0, 0, 1, 1, -1, -1] as const;
const NEIGHBOR_DZ = [0, 0, 1, -1, 1, -1, 1, -1] as const;
const NEIGHBOR_STEP = [1, 1, 1, 1, SQRT2, SQRT2, SQRT2, SQRT2] as const;

export class NavGrid {
  readonly cols: number;
  readonly rows: number;
  readonly cellSize: number;
  readonly minX: number;
  readonly minZ: number;
  readonly baseCost: Float32Array;
  readonly blocked: Uint8Array;
  private versionCounter = 1;

  private readonly gScore: Float32Array;
  private readonly fScore: Float32Array;
  private readonly cameFrom: Int32Array;
  private readonly openRun: Uint32Array;
  private readonly closedRun: Uint32Array;
  private readonly heap: Int32Array;
  private readonly heapIndex: Int32Array;
  private readonly rawPath: Int32Array;
  private runCounter = 1;

  constructor(config: NavGridBalance) {
    this.cellSize = config.cellSize;
    this.minX = config.minX;
    this.minZ = config.minZ;
    this.cols = Math.max(4, Math.round((config.maxX - config.minX) / config.cellSize));
    this.rows = Math.max(4, Math.round((config.maxZ - config.minZ) / config.cellSize));

    const total = this.cols * this.rows;
    this.baseCost = new Float32Array(total);
    this.blocked = new Uint8Array(total);
    this.gScore = new Float32Array(total);
    this.fScore = new Float32Array(total);
    this.cameFrom = new Int32Array(total);
    this.openRun = new Uint32Array(total);
    this.closedRun = new Uint32Array(total);
    this.heap = new Int32Array(total);
    this.heapIndex = new Int32Array(total);
    this.rawPath = new Int32Array(total);

    for (let row = 0; row < this.rows; row++) {
      const worldZ = this.cellCenterZ(row);
      for (let col = 0; col < this.cols; col++) {
        const worldX = this.cellCenterX(col);
        const onRoad = distanceToPath(worldX, worldZ) <= config.roadHalfWidth;
        this.baseCost[row * this.cols + col] = onRoad ? config.roadCost : config.offRoadCost;
      }
    }
  }

  get version(): number {
    return this.versionCounter;
  }

  cellCenterX(col: number): number {
    return this.minX + (col + 0.5) * this.cellSize;
  }

  cellCenterZ(row: number): number {
    return this.minZ + (row + 0.5) * this.cellSize;
  }

  worldToCol(x: number): number {
    const raw = Math.floor((x - this.minX) / this.cellSize);
    return Math.max(0, Math.min(this.cols - 1, raw));
  }

  worldToRow(z: number): number {
    const raw = Math.floor((z - this.minZ) / this.cellSize);
    return Math.max(0, Math.min(this.rows - 1, raw));
  }

  isCellBlocked(col: number, row: number): boolean {
    if (col < 0 || col >= this.cols || row < 0 || row >= this.rows) return true;
    return this.blocked[row * this.cols + col] !== 0;
  }

  /**
   * يعيد بناء قناع العوائق الحية (الأبراج السليمة والمتاريس والبوابة المغلقة) دون أي تخصيص ذاكرة.
   */
  syncObstacles(obstacles: readonly NavObstacle[], activeCount: number, gateClosedX: number | null): void {
    this.blocked.fill(0);
    for (let i = 0; i < activeCount; i++) {
      const obs = obstacles[i];
      if (!obs || obs.radius <= 0) continue;
      const minCol = this.worldToCol(obs.x - obs.radius);
      const maxCol = this.worldToCol(obs.x + obs.radius);
      const minRow = this.worldToRow(obs.z - obs.radius);
      const maxRow = this.worldToRow(obs.z + obs.radius);
      const rSq = obs.radius * obs.radius;
      for (let row = minRow; row <= maxRow; row++) {
        const cz = this.cellCenterZ(row);
        for (let col = minCol; col <= maxCol; col++) {
          const cx = this.cellCenterX(col);
          const dx = cx - obs.x;
          const dz = cz - obs.z;
          if (dx * dx + dz * dz <= rSq) {
            this.blocked[row * this.cols + col] = 1;
          }
        }
      }
    }

    if (gateClosedX !== null) {
      const gateCol = this.worldToCol(gateClosedX);
      for (let row = 0; row < this.rows; row++) {
        this.blocked[row * this.cols + gateCol] = 1;
      }
    }

    this.versionCounter++;
  }

  /**
   * يحسب أقصر مسار حتمي عبر A* ويكتب نقاط العبور [x0, z0, x1, z1, ...] في المصفوفة المعطاة.
   * يعيد عدد نقاط العبور المكتوبة (أزواج إحداثيات).
   */
  findPath(startX: number, startZ: number, goalX: number, goalZ: number, outWaypoints: Float32Array): number {
    const maxWaypoints = Math.floor(outWaypoints.length / 2);
    if (maxWaypoints <= 0) return 0;

    const startCell = this.findNearestOpenCell(this.worldToCol(startX), this.worldToRow(startZ));
    const goalCell = this.findNearestOpenCell(this.worldToCol(goalX), this.worldToRow(goalZ));
    if (startCell < 0 || goalCell < 0) {
      outWaypoints[0] = goalX;
      outWaypoints[1] = goalZ;
      return 1;
    }

    if (startCell === goalCell) {
      outWaypoints[0] = this.blocked[goalCell] === 0 ? goalX : this.cellCenterX(goalCell % this.cols);
      outWaypoints[1] = this.blocked[goalCell] === 0 ? goalZ : this.cellCenterZ(Math.floor(goalCell / this.cols));
      return 1;
    }

    this.runCounter++;
    if (this.runCounter >= 0xfffffff0) {
      this.openRun.fill(0);
      this.closedRun.fill(0);
      this.runCounter = 1;
    }
    const runId = this.runCounter;

    const goalCol = goalCell % this.cols;
    const goalRow = Math.floor(goalCell / this.cols);

    let heapSize = 0;
    const pushOrDecrease = (cell: number, f: number): void => {
      let idx = this.openRun[cell] === runId ? (this.heapIndex[cell] ?? -1) : -1;
      if (idx < 0) {
        idx = heapSize++;
        this.heap[idx] = cell;
        this.heapIndex[cell] = idx;
        this.openRun[cell] = runId;
      }
      this.fScore[cell] = f;
      while (idx > 0) {
        const parentIdx = (idx - 1) >> 1;
        const parentCell = this.heap[parentIdx] ?? 0;
        if ((this.fScore[parentCell] ?? 0) <= f) break;
        this.heap[idx] = parentCell;
        this.heapIndex[parentCell] = idx;
        idx = parentIdx;
      }
      this.heap[idx] = cell;
      this.heapIndex[cell] = idx;
    };

    const popMin = (): number => {
      const top = this.heap[0] ?? -1;
      heapSize--;
      if (heapSize > 0) {
        const last = this.heap[heapSize] ?? 0;
        const lastF = this.fScore[last] ?? 0;
        let idx = 0;
        for (;;) {
          const left = (idx << 1) + 1;
          if (left >= heapSize) break;
          const right = left + 1;
          let smallest = left;
          const leftCell = this.heap[left] ?? 0;
          let smallestF = this.fScore[leftCell] ?? 0;
          if (right < heapSize) {
            const rightCell = this.heap[right] ?? 0;
            const rightF = this.fScore[rightCell] ?? 0;
            if (rightF < smallestF) {
              smallest = right;
              smallestF = rightF;
            }
          }
          if (lastF <= smallestF) break;
          const swapCell = this.heap[smallest] ?? 0;
          this.heap[idx] = swapCell;
          this.heapIndex[swapCell] = idx;
          idx = smallest;
        }
        this.heap[idx] = last;
        this.heapIndex[last] = idx;
      }
      this.heapIndex[top] = -1;
      return top;
    };

    this.gScore[startCell] = 0;
    this.cameFrom[startCell] = -1;
    pushOrDecrease(
      startCell,
      this.octileHeuristic(startCell % this.cols, Math.floor(startCell / this.cols), goalCol, goalRow)
    );

    let bestFallbackCell = startCell;
    let bestFallbackH = this.fScore[startCell] ?? Infinity;
    let reachedCell = -1;

    while (heapSize > 0) {
      const current = popMin();
      if (current === goalCell) {
        reachedCell = current;
        break;
      }
      this.closedRun[current] = runId;

      const curCol = current % this.cols;
      const curRow = Math.floor(current / this.cols);
      const curG = this.gScore[current] ?? 0;

      for (let dir = 0; dir < 8; dir++) {
        const dx = NEIGHBOR_DX[dir] ?? 0;
        const dz = NEIGHBOR_DZ[dir] ?? 0;
        const nextCol = curCol + dx;
        const nextRow = curRow + dz;
        if (nextCol < 0 || nextCol >= this.cols || nextRow < 0 || nextRow >= this.rows) continue;

        const nextCell = nextRow * this.cols + nextCol;
        if (this.blocked[nextCell] !== 0 || this.closedRun[nextCell] === runId) continue;

        // منع قطع الزوايا القطرية عبر الخلايا المسدودة
        if (dx !== 0 && dz !== 0) {
          if (this.blocked[curRow * this.cols + nextCol] !== 0 || this.blocked[nextRow * this.cols + curCol] !== 0) {
            continue;
          }
        }

        const stepDist = NEIGHBOR_STEP[dir] ?? 1;
        const terrainWeight = this.baseCost[nextCell] ?? 1;
        const tentativeG = curG + stepDist * terrainWeight;

        if (this.openRun[nextCell] !== runId || tentativeG < (this.gScore[nextCell] ?? Infinity)) {
          this.cameFrom[nextCell] = current;
          this.gScore[nextCell] = tentativeG;
          const h = this.octileHeuristic(nextCol, nextRow, goalCol, goalRow);
          if (h < bestFallbackH) {
            bestFallbackH = h;
            bestFallbackCell = nextCell;
          }
          pushOrDecrease(nextCell, tentativeG + h);
        }
      }
    }

    const targetCell = reachedCell >= 0 ? reachedCell : bestFallbackCell;
    let length = 0;
    let cursor = targetCell;
    while (cursor >= 0 && cursor !== startCell && length < this.rawPath.length) {
      this.rawPath[length++] = cursor;
      cursor = this.cameFrom[cursor] ?? -1;
    }

    if (length === 0) {
      outWaypoints[0] = this.cellCenterX(targetCell % this.cols);
      outWaypoints[1] = this.cellCenterZ(Math.floor(targetCell / this.cols));
      return 1;
    }

    // تبسيط المسار بإزالة النقاط المتسامتة لتبدو حركة الوحدات طبيعية وسلسة
    let written = 0;
    let prevCol = startCell % this.cols;
    let prevRow = Math.floor(startCell / this.cols);

    for (let idx = length - 1; idx >= 0 && written < maxWaypoints; idx--) {
      const cell = this.rawPath[idx] ?? 0;
      const col = cell % this.cols;
      const row = Math.floor(cell / this.cols);

      if (idx > 0 && written < maxWaypoints - 1) {
        const nextCell = this.rawPath[idx - 1] ?? 0;
        const nextCol = nextCell % this.cols;
        const nextRow = Math.floor(nextCell / this.cols);
        const dirCol1 = col - prevCol;
        const dirRow1 = row - prevRow;
        const dirCol2 = nextCol - col;
        const dirRow2 = nextRow - row;
        if (dirCol1 === dirCol2 && dirRow1 === dirRow2) {
          prevCol = col;
          prevRow = row;
          continue;
        }
      }

      const isFinalReached = idx === 0 && reachedCell === goalCell && this.blocked[goalCell] === 0;
      outWaypoints[written * 2] = isFinalReached ? goalX : this.cellCenterX(col);
      outWaypoints[written * 2 + 1] = isFinalReached ? goalZ : this.cellCenterZ(row);
      written++;
      prevCol = col;
      prevRow = row;
    }

    return written;
  }

  private octileHeuristic(colA: number, rowA: number, colB: number, rowB: number): number {
    const dx = Math.abs(colA - colB);
    const dz = Math.abs(rowA - rowB);
    return dx + dz + (SQRT2 - 2) * Math.min(dx, dz);
  }

  private findNearestOpenCell(col: number, row: number): number {
    const direct = row * this.cols + col;
    if (this.blocked[direct] === 0) return direct;
    for (let radius = 1; radius <= 6; radius++) {
      let bestCell = -1;
      let bestDistSq = Infinity;
      for (let r = Math.max(0, row - radius); r <= Math.min(this.rows - 1, row + radius); r++) {
        for (let c = Math.max(0, col - radius); c <= Math.min(this.cols - 1, col + radius); c++) {
          const cell = r * this.cols + c;
          if (this.blocked[cell] !== 0) continue;
          const dSq = (c - col) * (c - col) + (r - row) * (r - row);
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestCell = cell;
          }
        }
      }
      if (bestCell >= 0) return bestCell;
    }
    return -1;
  }
}
