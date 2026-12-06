/** 축 정렬 사각형 (월드 좌표) */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * 선분 (x0,y0)→(x1,y1) 과 사각형(반경 pad 만큼 확장)의 최초 교차 비율 t (0~1).
 * 교차하지 않으면 -1. 시작점이 이미 안에 있으면 0.
 * 빠른 투사체의 터널링 방지용 (이동 구간 전체를 검사).
 */
export function segmentVsRect(x0: number, y0: number, x1: number, y1: number, r: Rect, pad = 0): number {
  const minX = r.x - pad;
  const minY = r.y - pad;
  const maxX = r.x + r.width + pad;
  const maxY = r.y + r.height + pad;
  const dx = x1 - x0;
  const dy = y1 - y0;
  let tMin = 0;
  let tMax = 1;

  if (Math.abs(dx) < 1e-9) {
    if (x0 < minX || x0 > maxX) return -1;
  } else {
    let t1 = (minX - x0) / dx;
    let t2 = (maxX - x0) / dx;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return -1;
  }
  if (Math.abs(dy) < 1e-9) {
    if (y0 < minY || y0 > maxY) return -1;
  } else {
    let t1 = (minY - y0) / dy;
    let t2 = (maxY - y0) / dy;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return -1;
  }
  return tMin;
}

/** 각도 차이 (-π ~ π) */
export function angleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * 원(cx,cy,r)이 부채꼴(중심 ox,oy / 방향 angle / 반각 halfArc / 반경 range)과 겹치는지.
 * 거리는 원 반경만큼, 각도는 원이 보이는 각(asin(r/d))만큼 여유를 둔다.
 */
export function circleInFan(
  ox: number, oy: number, angle: number, halfArc: number, range: number,
  cx: number, cy: number, r: number,
): boolean {
  const dx = cx - ox;
  const dy = cy - oy;
  const d = Math.hypot(dx, dy);
  if (d > range + r) return false;
  if (d <= r) return true;
  const slack = Math.asin(Math.min(1, r / d));
  return Math.abs(angleDiff(Math.atan2(dy, dx), angle)) <= halfArc + slack;
}
