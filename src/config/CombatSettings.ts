/**
 * v0.0.2 전투 프로토타입 테스트 수치.
 * 모두 프로토타입 전용이며 정식 밸런스가 아니다. (GAME_DESIGN.md "프로토타입 임시 규칙" 참고)
 */

export const PLAYER_STATS = {
  maxHp: 100,
  maxSp: 100,
} as const;

export const SPRINT = {
  /** 달리기 속도 (px/s). 일반 이동속도는 GameSettings.PLAYER.moveSpeed */
  speed: 240,
  /** 초당 SP 소모 */
  spCostPerSec: 10,
  /** SP 고갈 후 Shift 를 다시 눌러야 달리기 재개 (고갈 직후 회복/소모가 반복되며 끊기는 현상 방지) */
  requireRepressAfterExhaust: true,
} as const;

export const STAMINA = {
  /** 초당 SP 자연 회복 */
  regenPerSec: 20,
  /** 마지막 소모 후 회복 시작까지 지연 (초) */
  regenDelaySec: 0.5,
} as const;

export const DASH = {
  distance: 80,
  durationSec: 0.2,
  invulnerableSec: 0.2,
  spCost: 20,
  /** 장애물에 막혀 이 비율 미만으로 이동한 프레임이 생기면 대시를 조기 종료 */
  blockedRatio: 0.35,
  /**
   * 축별 막힘 판정: 대시 방향 성분이 이 값 이상인 축이 한 물리 스텝에서 기대 이동량의 blockedRatio 미만으로
   * 움직이면 막힌 것으로 보고 조기 종료 (벽에 비스듬히 대시해 미끄러지며 무적이 늘어나는 것 방지)
   */
  axisBlockMinComponent: 0.1,
} as const;

/** 투사체 공통: 쿼터뷰 높이 처리 */
export const PROJECTILE = {
  /**
   * 투사체의 시각적 높이 (px). 논리 위치는 바닥 평면(발 기준)에서 계산하고,
   * 화면에는 이만큼 위로 그린다. 플레이어 어깨 높이(PLAYER.shoulderOffset.y)와 같다.
   */
  height: 22,
  /** 투사체 판정 반경 (px) */
  radius: 2,
  /** 동시 활성 개수 상한 (진영별). 넘으면 가장 오래된 것부터 제거 */
  maxActivePerFaction: 64,
} as const;

export const PISTOL = {
  damage: 20,
  magazineSize: 12,
  /** 예비 탄약 무제한 — 테스트 전용 임시 규칙 */
  infiniteReserve: true,
  fireIntervalSec: 0.25,
  reloadTimeSec: 1.2,
  projectileSpeed: 800,
  maxRange: 640,
  /** 무기 회전 원점(손잡이)에서 총구까지 거리 (px, 조준 방향) */
  muzzleForward: 15,
  /** 총구의 조준 방향 수직 오프셋 (px, 음수 = 총 위쪽) */
  muzzleSide: -2,
} as const;

export const MELEE = {
  damage: 10,
  /** 사거리 (px): 플레이어 발 위치 기준 반경 */
  range: 40,
  /** 전방 부채꼴 전체 각도 (도) */
  arcDeg: 90,
  cooldownSec: 1,
  /** 근접 SP 소모 (초기 테스트: 0) */
  spCost: 0,
  /** 넉백 초기 속도 (px/s). 넉백 가능한 표적에만 적용 */
  knockbackSpeed: 300,
  /** 판정 표시 유지 시간 (디버그) */
  debugShowSec: 0.3,
} as const;

/** 플레이어 피격 영역: 화면상 몸통 사각형 (발 기준) */
export const PLAYER_HURTBOX = { left: -9, right: 9, top: -42, bottom: -4 } as const;

export type TargetKind = 'normal' | 'infinite' | 'knockback' | 'turret';

export interface TargetSpec {
  kind: TargetKind;
  /** 스폰 기준 타일 오프셋 (빈 칸을 자동 탐색) */
  tileOffset: { x: number; y: number };
}

export const TARGETS = {
  normal: { hp: 100 },
  infinite: { hp: Infinity },
  knockback: {
    hp: Infinity,
    /** 감속 (px/s²) */
    drag: 900,
    /** 이동 충돌체 크기 (발 기준) */
    body: { width: 20, height: 12 },
  },
  turret: {
    hp: 150,
    /** 발사 간격 (초) */
    fireIntervalSec: 1.5,
    damage: 10,
    projectileSpeed: 260,
    /** 사거리 (px). 플레이어가 이 안에 있을 때만 발사 */
    range: 420,
    maxRange: 520,
    /** 발사 시작 전 대기 (초). 스폰 직후 바로 맞지 않도록 */
    initialDelaySec: 1,
  },
  /** 공통 피격 영역 (화면상 몸통, 발 기준) */
  hurtbox: { left: -11, right: 11, top: -40, bottom: -2 },
  /** 근접 판정용 몸 반경 (발 기준 원) */
  bodyRadius: 10,
  /** 정적 표적의 이동 충돌체 (발 기준) */
  footprint: { width: 22, height: 12 },
  /** 배치 (스폰 타일 기준 오프셋). 기존 동선을 막지 않도록 길 밖 빈 칸에 둔다 */
  layout: [
    { kind: 'normal', tileOffset: { x: 5, y: -3 } },
    { kind: 'normal', tileOffset: { x: 8, y: -3 } },
    { kind: 'infinite', tileOffset: { x: 5, y: 3 } },
    { kind: 'knockback', tileOffset: { x: -4, y: 3 } },
    // 스폰 지점이 사거리(420px) 밖이 되도록 배치 → 다가가야 공격받는다
    { kind: 'turret', tileOffset: { x: -12, y: -8 } },
  ] as TargetSpec[],
} as const;
