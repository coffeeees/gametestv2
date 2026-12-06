/**
 * 테스트용 수치 설정 파일.
 * 게임 로직 코드에 하드코딩하지 않고 이 파일에서만 수치를 조정한다.
 */

export const DISPLAY = {
  /** 초기 캔버스 크기 (RESIZE 모드에서는 창 크기를 따라감) */
  initialWidth: 1280,
  initialHeight: 720,
  backgroundColor: '#101014',
  targetFps: 60,
} as const;

export const MAP = {
  tileSize: 32,
  widthInTiles: 64,
  heightInTiles: 64,
  /** 고정 맵 생성을 위한 시드 (같은 시드 = 같은 맵) */
  seed: 20261206,
  /** 플레이어 시작 지점 주변에 장애물을 배치하지 않는 반경(타일) */
  spawnClearRadius: 4,
  treeCount: 70,
  crateClusterCount: 18,
} as const;

export const PLAYER = {
  frameWidth: 64,
  frameHeight: 64,
  /** 프레임 내 발바닥 Y 위치 (스프라이트 원점 / 깊이 정렬 기준) */
  footY: 60,
  /** 기본 이동속도 (px/s) */
  moveSpeed: 160,
  /** 발 밑 충돌 영역 (프레임 기준) */
  hitbox: { width: 20, height: 10 },
  anim: {
    idleFrameRate: 3,
    walkFrameRate: 10,
  },
  /** 프레임 내 어깨(무기 회전 중심) 위치. 발바닥 기준 상대 좌표 */
  shoulderOffset: { x: 0, y: -22 },
} as const;

export const WEAPON = {
  /** 어깨 중심으로부터 무기 손잡이까지의 거리 (px) */
  holdDistance: 10,
  /** 무기 스프라이트 내 회전 원점 (손잡이 위치, 0~1) */
  originX: 0.25,
  originY: 0.5,
} as const;

export const AIM = {
  /** 이 각도 범위(라디안 기준 위쪽)를 조준하면 캐릭터 뒷모습 + 무기를 캐릭터 뒤 레이어로 */
  backFacingMinDeg: -150,
  backFacingMaxDeg: -30,
} as const;

export const CAMERA = {
  /** 추적 보간 계수 (0~1, 낮을수록 부드럽게 따라감) */
  followLerp: 0.12,
  /** 플레이어 몸통 중심을 보도록 발 기준 Y 오프셋 */
  followOffsetY: 24,
  defaultZoom: 2,
  /** 확대/축소 단계. 정수 배율이 픽셀이 가장 선명하다 */
  zoomSteps: [0.5, 0.75, 1, 1.5, 2, 3, 4] as readonly number[],
} as const;

export const DEBUG = {
  /** 개발자 모드 시작 상태. 일반 플레이 화면에서는 꺼져 있어야 한다. */
  devModeOnStart: false,
  overlayVisibleOnStart: true,
  hitboxVisibleOnStart: false,
  /** 디버그 텍스트 갱신 간격 (ms) */
  overlayRefreshMs: 100,
} as const;

/** 키 바인딩 (Phaser KeyCodes 이름) */
export const KEYS = {
  up: 'W',
  down: 'S',
  left: 'A',
  right: 'D',
  sprint: 'SHIFT',
  dash: 'SPACE',
  reload: 'R',
  melee: 'V',
  pause: 'ESC',
  // ---- v0.0.4 아이템 (E·Tab 은 ItemController 가 직접 등록) ----
  // ---- 개발자 모드 ----
  toggleDevMode: 'BACKTICK',
  toggleOverlay: 'F1',
  toggleHitbox: 'F2',
  toggleVfx: 'F3',
  toggleShake: 'F4',
  toggleInfiniteStamina: 'F6',
  resetPlayer: 'F7',
  resetTargets: 'F8',
  restartScene: 'F9',
  zoomIn: 'PLUS',
  zoomOut: 'MINUS',
  zoomReset: 'ZERO',
  // ---- 개발자 모드: 몬스터 (v0.0.3) ----
  monsterCount1: 'ONE',
  monsterCount10: 'TWO',
  monsterCount30: 'THREE',
  monsterCount50: 'FOUR',
  monsterCount100: 'FIVE',
  spawnMonster: 'SIX',
  clearMonsters: 'SEVEN',
  resetMonsters: 'EIGHT',
  toggleAi: 'NINE',
  toggleGodMode: 'G',
  toggleDetectView: 'T',
  toggleAttackView: 'Y',
  togglePathView: 'U',
  // ---- 개발자 모드: 아이템 (v0.0.4) ----
  devGrantItems: 'I',
  devSpawnDrops: 'O',
  devSpawnDropsMany: 'P',
  devClearBackpack: 'K',
  devResetCrates: 'L',
  devClearDrops: 'J',
} as const;

/** 아이템 상호작용 키 (표시·안내용. 실제 등록은 ItemController) */
export const ITEM_KEYS = { interact: 'E', inventory: 'Tab' } as const;

/** 화면에 표시할 키 이름 */
export const KEY_LABELS: Partial<Record<keyof typeof KEYS, string>> = {
  toggleDevMode: '`',
  zoomIn: '=',
  zoomOut: '-',
  zoomReset: '0',
  monsterCount1: '1',
  monsterCount10: '2',
  monsterCount30: '3',
  monsterCount50: '4',
  monsterCount100: '5',
  spawnMonster: '6',
  clearMonsters: '7',
  resetMonsters: '8',
  toggleAi: '9',
};

/** 한 프레임 시간 상한 (ms). 탭 전환·일시정지 복귀 시 타이머가 한꺼번에 흐르지 않도록 한다. */
export const MAX_FRAME_MS = 50;

export const DEPTH = {
  floor: -1000,
  /** 월드 오브젝트는 발바닥 Y 값을 depth 로 사용 (0 ~ 맵 높이) */
  /** 화면 위 효과 (피해량 숫자 등) */
  overlayFx: 90000,
  debugGraphics: 100000,
} as const;
