import { PATHFINDING } from '../config/MonsterSettings';
import { NavGrid, PathResult } from './NavGrid';

export interface PathRequester {
  /** 요청 대기 중 여부 (중복 요청 방지) */
  pathPending: boolean;
  /** 살아 있는 요청자인지 (사망·제거된 개체의 요청은 버린다) */
  readonly active: boolean;
  /** 요청 처리 시점의 출발·목적지 (요청 후 위치가 바뀌어도 최신 값으로 계산) */
  pathStart(): { x: number; y: number };
  pathGoal(): { x: number; y: number } | null;
  onPath(result: PathResult | null): void;
}

/**
 * 경로 요청 대기열. 한 프레임에 최대 maxPathsPerFrame 개만 계산해 다수 개체의 A* 가 한 프레임에 몰리지 않게 한다.
 */
export class PathService {
  private queue: PathRequester[] = [];
  /** 통계 (디버그 패널·성능 확인) */
  lastFrameCount = 0;
  lastFrameMs = 0;
  totalRequests = 0;
  totalFailed = 0;

  constructor(readonly grid: NavGrid) {}

  get pending(): number {
    return this.queue.length;
  }

  request(r: PathRequester): void {
    if (r.pathPending) return;
    r.pathPending = true;
    this.queue.push(r);
  }

  update(): void {
    const t0 = performance.now();
    let n = 0;
    while (n < PATHFINDING.maxPathsPerFrame && this.queue.length > 0) {
      const r = this.queue.shift()!;
      r.pathPending = false;
      if (!r.active) continue;
      const goal = r.pathGoal();
      if (!goal) continue;
      const s = r.pathStart();
      const res = this.grid.findPath(s.x, s.y, goal.x, goal.y);
      this.totalRequests++;
      if (!res) this.totalFailed++;
      r.onPath(res);
      n++;
    }
    this.lastFrameCount = n;
    this.lastFrameMs = performance.now() - t0;
  }

  clear(): void {
    for (const r of this.queue) r.pathPending = false;
    this.queue = [];
  }
}
