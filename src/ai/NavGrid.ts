import { Rect, segmentVsRect } from '../combat/Geometry';
import { StaticObstacles } from '../combat/StaticObstacles';
import { PATHFINDING } from '../config/MonsterSettings';

export interface Point {
  x: number;
  y: number;
}

export interface PathResult {
  /** 경유점 (월드 좌표, 시작점 제외, 마지막 = 목적지) */
  points: Point[];
  /** 확장한 노드 수 (성능 확인용) */
  expanded: number;
}

const SQRT2 = Math.SQRT2;
const DX = [1, -1, 0, 0, 1, 1, -1, -1];
const DY = [0, 0, 1, -1, 1, -1, 1, -1];

/**
 * 타일 단위 이동 가능 격자 + A* 길찾기.
 *
 *  - 장애물 발판 사각형(벽·나무·상자)과 살아 있는 정적 표적 발판에 한 픽셀이라도 겹치는 타일은 막힌 타일
 *  - 격자(A*)·직선 이동 검사(clearLine)·경로 단축은 같은 장애물 집합(지형 + 동적 사각형)을 쓴다
 *    (지형만 보는 직선 검사가 A* 가 피한 표적을 다시 가로지르던 문제 수정)
 *  - 8방향 이동. 대각선은 양옆 두 직교 타일이 모두 열려 있을 때만 허용 (모서리 관통 금지)
 *  - 확장 노드 상한(PATHFINDING.maxExpand)을 넘으면 실패 → 무한 탐색 없음
 *  - 결과 경로는 장애물 여유(clearancePad)를 둔 직선 검사로 불필요한 경유점을 줄인다
 *
 * 탐색 작업 배열(g/f/parent/세대/힙)은 한 번 만들고 세대 번호로 재사용한다.
 * (결과 경로의 경유점 배열은 탐색마다 새로 만든다)
 */
export class NavGrid {
  readonly cols: number;
  readonly rows: number;
  private readonly blocked: Uint8Array;
  /** 지형 + 맵 가장자리만 막은 기본 격자 (동적 사각형 갱신 시 복원용) */
  private readonly baseBlocked: Uint8Array;
  /** 바뀔 수 있는 막힘 사각형 (살아 있는 정적 표적 발판) */
  private dynRects: Rect[] = [];
  private readonly g: Float32Array;
  private readonly f: Float32Array;
  private readonly parent: Int32Array;
  private readonly openGen: Uint32Array;
  private readonly closedGen: Uint32Array;
  private gen = 0;
  private readonly heap: Int32Array;
  /** 힙 항목별 삽입 시점의 f (불변 키). 같은 노드가 여러 번 들어가도 각 항목의 순서가 깨지지 않는다 */
  private readonly heapKey: Float32Array;
  private heapSize = 0;

  constructor(
    readonly tileSize: number,
    cols: number,
    rows: number,
    rects: readonly Rect[],
    private readonly obstacles: StaticObstacles,
  ) {
    this.cols = cols;
    this.rows = rows;
    const n = cols * rows;
    this.blocked = new Uint8Array(n);
    this.g = new Float32Array(n);
    this.f = new Float32Array(n);
    this.parent = new Int32Array(n);
    this.openGen = new Uint32Array(n);
    this.closedGen = new Uint32Array(n);
    // 갱신 시 중복 삽입(지연 삭제)하므로 노드 수보다 크게
    this.heap = new Int32Array(n * 8);
    this.heapKey = new Float32Array(n * 8);
    for (const r of rects) this.blockRect(r);
    // 맵 가장자리 타일은 항상 막음 (외곽 벽 + 경계)
    for (let x = 0; x < cols; x++) {
      this.blocked[x] = 1;
      this.blocked[(rows - 1) * cols + x] = 1;
    }
    for (let y = 0; y < rows; y++) {
      this.blocked[y * cols] = 1;
      this.blocked[y * cols + cols - 1] = 1;
    }
    this.baseBlocked = this.blocked.slice();
  }

  /** 동적 막힘 사각형 교체 (표적 파괴·리셋 시). 격자와 직선 검사에 함께 반영 */
  setDynamicRects(rects: readonly Rect[]): void {
    this.dynRects = rects.map((r) => ({ x: r.x, y: r.y, width: r.width, height: r.height }));
    this.blocked.set(this.baseBlocked);
    for (const r of this.dynRects) this.blockRect(r);
  }

  get dynamicRects(): readonly Rect[] {
    return this.dynRects;
  }

  /** 사각형과 겹치는 타일을 막는다 (경계에 딱 닿기만 하는 타일은 제외) */
  blockRect(r: Rect): void {
    const ts = this.tileSize;
    const x0 = Math.max(0, Math.floor((r.x + 0.01) / ts));
    const y0 = Math.max(0, Math.floor((r.y + 0.01) / ts));
    const x1 = Math.min(this.cols - 1, Math.floor((r.x + r.width - 0.01) / ts));
    const y1 = Math.min(this.rows - 1, Math.floor((r.y + r.height - 0.01) / ts));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.blocked[y * this.cols + x] = 1;
  }

  isWalkable(tx: number, ty: number): boolean {
    return tx >= 0 && ty >= 0 && tx < this.cols && ty < this.rows && this.blocked[ty * this.cols + tx] === 0;
  }

  tileOf(x: number, y: number): Point {
    return { x: Math.floor(x / this.tileSize), y: Math.floor(y / this.tileSize) };
  }

  /** 타일 중심 (발 위치로 쓸 때 바디가 타일 안에 들어오도록 약간 아래) */
  tileCenter(tx: number, ty: number): Point {
    const ts = this.tileSize;
    return { x: tx * ts + ts / 2, y: ty * ts + ts / 2 + 5 };
  }

  /** 모든 이동 가능 타일 (생성 위치 후보) */
  walkableTiles(): Point[] {
    const out: Point[] = [];
    for (let y = 0; y < this.rows; y++) for (let x = 0; x < this.cols; x++) if (this.blocked[y * this.cols + x] === 0) out.push({ x, y });
    return out;
  }

  /** (tx,ty) 가 막혀 있으면 가장 가까운 이동 가능 타일 (반경 r 타일 안) */
  nearestWalkable(tx: number, ty: number, r = 2): Point | null {
    if (this.isWalkable(tx, ty)) return { x: tx, y: ty };
    let best: Point | null = null;
    let bestD = Infinity;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (!this.isWalkable(tx + dx, ty + dy)) continue;
        const d = dx * dx + dy * dy;
        if (d < bestD) {
          bestD = d;
          best = { x: tx + dx, y: ty + dy };
        }
      }
    }
    return best;
  }

  /** 두 점 사이를 몸 폭(clearancePad)만큼 여유를 두고 직선으로 갈 수 있는지 */
  clearLine(x0: number, y0: number, x1: number, y1: number): boolean {
    const pad = PATHFINDING.clearancePad;
    if (this.obstacles.raycast(x0, y0, x1, y1, pad)) return false;
    for (const r of this.dynRects) if (segmentVsRect(x0, y0, x1, y1, r, pad) >= 0) return false;
    return true;
  }

  /**
   * (sx,sy) → (gx,gy) 경로. 실패하면 null.
   * 목적지 타일이 막혀 있으면(장애물에 붙어 선 플레이어 등) 가장 가까운 열린 타일로 대체한다.
   */
  findPath(sx: number, sy: number, gx: number, gy: number): PathResult | null {
    const ts = this.tileSize;
    const s = this.nearestWalkable(Math.floor(sx / ts), Math.floor(sy / ts), 1);
    const t = this.nearestWalkable(Math.floor(gx / ts), Math.floor(gy / ts), 2);
    if (!s || !t) return null;
    const cols = this.cols;
    const start = s.y * cols + s.x;
    const goal = t.y * cols + t.x;

    this.gen++;
    const gen = this.gen;
    this.heapSize = 0;
    this.g[start] = 0;
    this.f[start] = this.h(s.x, s.y, t.x, t.y);
    this.parent[start] = -1;
    this.openGen[start] = gen;
    this.push(start, this.f[start]);
    let expanded = 0;
    let found = start === goal;

    while (!found && this.heapSize > 0) {
      const cur = this.pop();
      if (this.closedGen[cur] === gen) continue;
      this.closedGen[cur] = gen;
      if (cur === goal) {
        found = true;
        break;
      }
      if (++expanded > PATHFINDING.maxExpand) break;
      const cx = cur % cols;
      const cy = (cur - cx) / cols;
      for (let k = 0; k < 8; k++) {
        const nx = cx + DX[k];
        const ny = cy + DY[k];
        if (!this.isWalkable(nx, ny)) continue;
        // 대각선: 두 직교 이웃이 모두 열려 있어야 함 (모서리 끼어 지나가기 금지)
        if (k >= 4 && (!this.isWalkable(cx + DX[k], cy) || !this.isWalkable(cx, cy + DY[k]))) continue;
        const ni = ny * cols + nx;
        if (this.closedGen[ni] === gen) continue;
        const ng = this.g[cur] + (k >= 4 ? SQRT2 : 1);
        if (this.openGen[ni] === gen && ng >= this.g[ni]) continue;
        this.openGen[ni] = gen;
        this.g[ni] = ng;
        this.f[ni] = ng + this.h(nx, ny, t.x, t.y);
        this.parent[ni] = cur;
        this.push(ni, this.f[ni]);
      }
    }
    if (!found) return null;

    // 타일 경로 → 월드 경유점
    const tiles: number[] = [];
    for (let i = goal; i !== -1 && i !== start; i = this.parent[i]) tiles.push(i);
    tiles.reverse();
    const raw: Point[] = tiles.map((i) => {
      const x = i % cols;
      return this.tileCenter(x, (i - x) / cols);
    });
    // 실제 목적지가 마지막 타일에서 직선으로 갈 수 있으면 목적지 자체를 마지막 경유점으로
    const last = raw.length > 0 ? raw[raw.length - 1] : { x: sx, y: sy };
    if (this.clearLine(last.x, last.y, gx, gy)) raw.push({ x: gx, y: gy });
    return { points: this.smooth(sx, sy, raw), expanded };
  }

  /** 여유 있는 직선으로 건너뛸 수 있는 경유점 제거 */
  private smooth(sx: number, sy: number, pts: Point[]): Point[] {
    if (pts.length <= 1) return pts;
    const out: Point[] = [];
    let ax = sx;
    let ay = sy;
    let i = 0;
    while (i < pts.length) {
      // 현재 기준점에서 가장 멀리 직선으로 갈 수 있는 경유점
      let j = pts.length - 1;
      while (j > i && !this.clearLine(ax, ay, pts[j].x, pts[j].y)) j--;
      out.push(pts[j]);
      ax = pts[j].x;
      ay = pts[j].y;
      i = j + 1;
    }
    return out;
  }

  private h(x0: number, y0: number, x1: number, y1: number): number {
    const dx = Math.abs(x1 - x0);
    const dy = Math.abs(y1 - y0);
    return dx + dy + (SQRT2 - 2) * Math.min(dx, dy);
  }

  // ---- 이진 힙 (키 최소). 지연 삭제: 비용이 줄면 새 항목을 넣고, 오래된 항목은 닫힘 검사로 건너뛴다.
  // 키를 공유 f[] 에서 읽으면 갱신된 노드의 오래된 항목 키가 제자리에서 바뀌어 힙 순서가 깨진다
  // (v0.0.4 검수: 300경로 중 12개가 최단보다 최대 0.83타일 길었음) → 항목마다 삽입 시점 키를 저장
  private push(i: number, key: number): void {
    const heap = this.heap;
    const keys = this.heapKey;
    let n = this.heapSize++;
    while (n > 0) {
      const p = (n - 1) >> 1;
      if (keys[p] <= key) break;
      heap[n] = heap[p];
      keys[n] = keys[p];
      n = p;
    }
    heap[n] = i;
    keys[n] = key;
  }

  private pop(): number {
    const heap = this.heap;
    const keys = this.heapKey;
    const top = heap[0];
    const size = --this.heapSize;
    const last = heap[size];
    const lastKey = keys[size];
    let n = 0;
    for (;;) {
      const l = n * 2 + 1;
      if (l >= size) break;
      const r = l + 1;
      const c = r < size && keys[r] < keys[l] ? r : l;
      if (keys[c] >= lastKey) break;
      heap[n] = heap[c];
      keys[n] = keys[c];
      n = c;
    }
    heap[n] = last;
    keys[n] = lastKey;
    return top;
  }
}
