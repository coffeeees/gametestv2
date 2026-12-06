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

/** 점 (px,py) 와 선분 (ax,ay)→(bx,by) 의 최단 거리 */
export function pointSegmentDistance(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const vx = bx - ax;
  const vy = by - ay;
  const len2 = vx * vx + vy * vy;
  let t = len2 > 0 ? ((px - ax) * vx + (py - ay) * vy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + vx * t), py - (ay + vy * t));
}

/**
 * 점(px,py)이 부채꼴(중심 ox,oy / 방향 angle / 반각 halfArc / 반경 range) 안에 있는지 (경계 포함).
 * 몬스터 공격 판정: 예고로 그리는 부채꼴과 정확히 같은 영역 (v0.0.4)
 */
export function pointInFan(ox: number, oy: number, angle: number, halfArc: number, range: number, px: number, py: number): boolean {
  const dx = px - ox;
  const dy = py - oy;
  const d = Math.hypot(dx, dy);
  if (d > range) return false;
  if (d < 1e-6) return true;
  return Math.abs(angleDiff(Math.atan2(dy, dx), angle)) <= halfArc + 1e-9;
}

/**
 * 원(cx,cy,r)이 부채꼴(중심 ox,oy / 방향 angle / 반각 halfArc / 반경 range)과 겹치는지.
 * 원 중심에서 부채꼴 영역까지의 정확한 최단 거리가 r 이하이면 겹친다 (halfArc ≤ π).
 *  - 중심이 부채꼴 안: 거리 0
 *  - 각도 범위 안, 반경 밖: 호까지의 거리 d − range
 *  - 그 외: 두 경계 반지름 선분(원점 → 호 끝점)까지의 거리 중 작은 값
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
  const inAngle = Math.abs(angleDiff(Math.atan2(dy, dx), angle)) <= halfArc;
  if (inAngle) return d - range <= r;
  let dist = Infinity;
  for (const side of [-1, 1]) {
    const a = angle + side * halfArc;
    dist = Math.min(dist, pointSegmentDistance(dx, dy, 0, 0, Math.cos(a) * range, Math.sin(a) * range));
  }
  return dist <= r;
}
