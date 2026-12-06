/**
 * Y 좌표 기반 깊이 정렬 규칙.
 * 모든 월드 오브젝트는 "바닥 기준선(발/밑동) Y"를 depth 로 사용한다.
 * 같은 오브젝트에 딸린 레이어(무기 등)는 소수점 오프셋으로 앞/뒤를 구분한다.
 */
export const DepthLayer = {
  behindOwner: -0.5,
  frontOfOwner: 0.5,
} as const;

export function depthFromBaseY(baseY: number): number {
  return baseY;
}
