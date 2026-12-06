/**
 * 몬스터·AI·길찾기 설정 (v0.0.3). 모두 프로토타입용 임시값.
 * GAME_DESIGN.md 의 "프로토타입 임시 규칙" 과 같은 값을 유지한다.
 */

/** 변이체: 인간형 근접 공격 몬스터 */
export const MUTANT = {
  hp: 60,
  damage: 10,
  /** 이동속도 (px/s) */
  moveSpeed: 110,
  /** 탐지 범위 (발 사이 거리, px). 시야(장애물 차단)도 필요 */
  detectRange: 240,
  /** 추적 제한 거리: 몬스터-플레이어 거리가 이보다 멀어지면 추적 포기 */
  leashRange: 480,
  /** 공격 사거리 (발 기준 부채꼴 반경, px). 이 거리 안이고 시야가 있으면 공격 준비 시작 */
  attackRange: 36,
  /** 공격 부채꼴 전체 각도 (도) */
  attackArcDeg: 90,
  /** 공격 준비 (예고) 시간 */
  windupSec: 0.4,
  /** 공격 후 대기 (재공격 금지) */
  recoverSec: 0.8,
  /** 추적 중 시야를 잃은 상태가 이 시간 지속되면 추적 포기 → 배회 */
  loseTargetSec: 3,
  /** 감지(거리·시야) 재검사 간격. 개체별로 분산 */
  senseIntervalSec: 0.1,

  // ---- 피격 경직
  /** 사격 등 일반 피격 시 경직 시간 */
  hitStunSec: 0.12,
  /** 경직 후 다음 경직까지 최소 간격 (연속 사격으로 영구 행동 봉쇄 방지) */
  hitStunCooldownSec: 0.4,
  /** 공격 준비 중 일반 피격이 공격을 취소하는지 (false: 공격 준비 유지, 피해만 받음) */
  hitCancelsWindup: false,
  /** 근접(V) 넉백 시 경직 시간. 넉백은 항상 공격 준비를 취소한다 */
  knockbackStaggerSec: 0.3,
  /** 넉백 감속 (px/s²) */
  knockbackDecel: 1100,
  /** 피격 시 대상(플레이어)을 인지하고 추적 시작 */
  aggroOnHit: true,

  // ---- 몸·판정
  /** Arcade 충돌 바디 (발 기준, 폭×높이) */
  body: { width: 16, height: 10 },
  /** 투사체 피격 사각형 (발 기준, 화면상 몸통) */
  hurtbox: { left: -9, right: 9, top: -36, bottom: -2 },
  /** 근접 판정용 발 원 반경 */
  bodyRadius: 8,

  // ---- 배회
  /** 배회 목적지 반경 (타일, 생성 위치 기준) */
  wanderRadiusTiles: 4,
  /** 대기 시간 범위 (초) */
  idleSec: [1.0, 2.5] as const,
  /** 배회 이동 속도 배율 */
  wanderSpeedScale: 0.55,

  // ---- 무리
  /** 이 거리 안의 다른 몬스터와 서로 밀어내는 조향 (충돌 전 간격 유지) */
  separationRadius: 22,
  separationWeight: 0.8,
  /** 몸(바디)이 실제로 겹친 이웃에서 떨어지는 속도 px/s = 기본 + 겹친 깊이(px) × 계수, 상한 있음.
   *  Arcade 충돌은 깊이 겹친 바디를 분리하지 못하므로 이동·정지 상태와 무관하게 속도로 풀어 준다.
   *  깊게 겹칠수록 빨라져 뒤에서 미는 추적 개체(110px/s)보다 강해진다 (임시값) */
  overlapPushSpeed: 40,
  overlapPushPerPx: 25,
  overlapPushMax: 160,
  /** 다른 개체와 이 깊이(px)보다 깊게 겹쳐 있으면 공격 준비를 시작하지 않고 먼저 떨어진다.
   *  공격 준비 중에는 원점 고정을 위해 밀리지 않으므로, 겹친 두 개체가 함께 고정되어 겹침이 남는 것을 막는다 (v0.0.4) */
  windupMaxOverlap: 3,

  // ---- 사망
  /** 사망 후 시체가 사라지기까지 */
  deathFadeSec: 0.7,
} as const;

/** 생성 규칙 */
export const MONSTER_SPAWN = {
  /** 기본 배치 수 */
  defaultCount: 10,
  /** 개발자 수량 선택 (숫자 키 1~5) */
  countOptions: [1, 10, 30, 50, 100] as const,
  /** 플레이어와의 최소 거리 (px) — 생성 직후 탐지되지 않도록 탐지 범위보다 멀게 */
  minPlayerDist: 280,
  /** 다른 몬스터와의 최소 거리 */
  minMonsterDist: 28,
  /** 테스트 표적과의 최소 거리 */
  minTargetDist: 48,
  /** 배치 난수 시드 (같은 수량이면 같은 배치) */
  seed: 3003,
} as const;

/** 길찾기 (타일 A*) */
export const PATHFINDING = {
  /** 경로 재계산 최소 간격 (개체별, 생성 시 무작위로 분산) */
  repathSec: 0.5,
  /** 한 프레임에 처리하는 경로 요청 수 상한 (나머지는 다음 프레임) */
  maxPathsPerFrame: 6,
  /** A* 확장 노드 상한 (경로가 없을 때 무한 탐색 방지) */
  maxExpand: 2500,
  /** 경로 실패 후 재시도 대기 */
  failRetrySec: 1.0,
  /** 이 시간 동안 stuckDist 미만으로 움직이면 막힌 것으로 보고 재탐색 */
  stuckSec: 0.8,
  stuckDist: 4,
  /** 경유점 도달 판정 거리 */
  waypointReach: 6,
  /** 직선 이동·경로 단축 판정 시 장애물 여유 (바디 반폭 + 여유) */
  clearancePad: 9,
} as const;

/** 몬스터 연출 */
export const MONSTER_FX = {
  /** 공격 예고 부채꼴 (바닥) */
  telegraphColor: 0xff3b30,
  telegraphFillAlpha: [0.12, 0.42] as const,
  telegraphLineAlpha: 0.9,
  /** 발동 순간 부채꼴 강조 표시 시간 */
  strikeFlashSec: 0.12,
  /** HP 막대 */
  hpBarWidth: 18,
  hpBarColor: 0xc9281f,
  /** 피격 점멸 */
  hitFlashSec: 0.06,
} as const;
