import { Rect, segmentVsRect } from './Geometry';

export interface RayHit {
  t: number;
  x: number;
  y: number;
  rect: Rect;
}

/**
 * 투사체·근접 시야 판정용 정적 장애물 목록 (벽/나무 밑동/상자의 바닥 발판).
 * Arcade 정적 충돌체와 같은 사각형을 쓴다.
 */
export class StaticObstacles {
  constructor(
    private readonly rects: Rect[],
    private readonly bounds: Rect,
  ) {}

  get count(): number {
    return this.rects.length;
  }

  all(): readonly Rect[] {
    return this.rects;
  }

  /** 선분이 처음 닿는 장애물 (맵 경계 밖으로 나가는 경우 포함). 없으면 null */
  raycast(x0: number, y0: number, x1: number, y1: number, pad = 0): RayHit | null {
    let best: RayHit | null = null;
    for (const r of this.rects) {
      const t = segmentVsRect(x0, y0, x1, y1, r, pad);
      if (t >= 0 && (!best || t < best.t)) best = { t, x: 0, y: 0, rect: r };
    }
    // 맵 경계: 끝점이 경계 밖이면 경계에서 멈춤
    const b = this.bounds;
    if (x1 < b.x || y1 < b.y || x1 > b.x + b.width || y1 > b.y + b.height) {
      const tb = exitT(x0, y0, x1, y1, b);
      if (!best || tb < best.t) best = { t: tb, x: 0, y: 0, rect: b };
    }
    if (best) {
      best.x = x0 + (x1 - x0) * best.t;
      best.y = y0 + (y1 - y0) * best.t;
    }
    return best;
  }

  /** 두 점 사이가 막혀 있지 않은지 (except 사각형 하나는 무시: 상자 자체를 조사할 때) */
  hasLineOfSightExcept(x0: number, y0: number, x1: number, y1: number, except: Rect | null): boolean {
    for (const r of this.rects) if (r !== except && segmentVsRect(x0, y0, x1, y1, r) >= 0) return false;
    return true;
  }

  /** 점이 장애물(pad 만큼 확장) 안이거나 맵 경계 밖(margin)인지 */
  isBlockedPoint(x: number, y: number, pad: number): boolean {
    const b = this.bounds;
    if (x < b.x + pad || y < b.y + pad || x > b.x + b.width - pad || y > b.y + b.height - pad) return true;
    for (const r of this.rects) if (x > r.x - pad && x < r.x + r.width + pad && y > r.y - pad && y < r.y + r.height + pad) return true;
    return false;
  }

  /** 두 점 사이가 막혀 있지 않은지 */
  hasLineOfSight(x0: number, y0: number, x1: number, y1: number): boolean {
    for (const r of this.rects) if (segmentVsRect(x0, y0, x1, y1, r) >= 0) return false;
    return true;
  }
}

function exitT(x0: number, y0: number, x1: number, y1: number, b: Rect): number {
  let t = 1;
  const dx = x1 - x0;
  const dy = y1 - y0;
  if (dx < 0) t = Math.min(t, (b.x - x0) / dx);
  if (dx > 0) t = Math.min(t, (b.x + b.width - x0) / dx);
  if (dy < 0) t = Math.min(t, (b.y - y0) / dy);
  if (dy > 0) t = Math.min(t, (b.y + b.height - y0) / dy);
  return Math.max(0, t);
}
