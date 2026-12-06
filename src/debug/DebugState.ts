import { FEEDBACK_DEFAULTS } from '../config/FeedbackSettings';
import { MONSTER_SPAWN } from '../config/MonsterSettings';

/**
 * 개발자 모드 상태와 디버그 수치. GameScene 이 갱신하고 UIScene 이 읽는다.
 */
export interface DebugStats {
  fps: number;
  playerX: number;
  playerY: number;
  tileX: number;
  tileY: number;
  /** 물리 바디 속도 크기 (px/s) */
  speed: number;
  /** 실제 위치 변화로 측정한 속도 (px/s, 충돌 시 감소) */
  measuredSpeed: number;
  moveX: number;
  moveY: number;
  aimDeg: number;
  facing: string;
  zoom: number;
  requestedZoom: number;
  minZoom: number;
  viewWidth: number;
  viewHeight: number;
  displayObjects: number;
  colliders: number;
  // v0.0.2
  moveState: string;
  invulnerable: boolean;
  meleeCooldown: number;
  fireCooldown: number;
  projectiles: number;
  enemyProjectiles: number;
  vfxSprites: number;
  casings: number;
  afterimages: number;
  damageNumbers: number;
  targetsAlive: number;
  targetsTotal: number;
  // v0.0.3
  monstersAlive: number;
  monstersTotal: number;
  /** 상태별 개수 요약 */
  monsterStates: string;
  pathQueue: number;
  pathMs: number;
  monsterMs: number;
}

export class DebugState {
  devMode: boolean;
  overlayVisible: boolean;
  hitboxVisible: boolean;
  vfxEnabled: boolean = FEEDBACK_DEFAULTS.vfxEnabled;
  shakeEnabled: boolean = FEEDBACK_DEFAULTS.shakeEnabled;
  infiniteStamina = false;
  // ---- v0.0.3 몬스터 (설정값은 장면 재시작 후에도 유지)
  aiEnabled = true;
  /** 플레이어 무적 모드 (대시 무적과 독립) */
  godMode = false;
  showDetect = false;
  showAttackRange = false;
  showPaths = false;
  /** 장면 시작·몬스터 초기화 시 배치할 수 */
  monsterCount: number = MONSTER_SPAWN.defaultCount;
  readonly stats: DebugStats = {
    fps: 0, playerX: 0, playerY: 0, tileX: 0, tileY: 0, speed: 0, measuredSpeed: 0, moveX: 0, moveY: 0,
    aimDeg: 0, facing: '', zoom: 1, requestedZoom: 1, minZoom: 0, viewWidth: 0, viewHeight: 0,
    displayObjects: 0, colliders: 0,
    moveState: '', invulnerable: false, meleeCooldown: 0, fireCooldown: 0, projectiles: 0, enemyProjectiles: 0,
    vfxSprites: 0, casings: 0, afterimages: 0, damageNumbers: 0, targetsAlive: 0, targetsTotal: 0,
    monstersAlive: 0, monstersTotal: 0, monsterStates: '', pathQueue: 0, pathMs: 0, monsterMs: 0,
  };

  constructor(devMode: boolean, overlayVisible: boolean, hitboxVisible: boolean) {
    this.devMode = devMode;
    this.overlayVisible = overlayVisible;
    this.hitboxVisible = hitboxVisible;
  }

  /** 개발자 모드가 켜져 있을 때만 의미가 있는 표시 */
  get showOverlay(): boolean {
    return this.devMode && this.overlayVisible;
  }
  get showHitbox(): boolean {
    return this.devMode && this.hitboxVisible;
  }
}

/** HUD 표시값. GameScene 이 매 프레임 실제 상태에서 복사한다. */
export class HudState {
  hp = 0;
  maxHp = 0;
  sp = 0;
  maxSp = 0;
  ammo = 0;
  magazineSize = 0;
  infiniteReserve = true;
  reloading = false;
  /** 0~1 */
  reloadProgress = 0;
  failed = false;
  paused = false;
}

/** 씬 간 공유 키 (game.registry) */
export const DEBUG_STATE_REGISTRY_KEY = 'debugState';
export const HUD_STATE_REGISTRY_KEY = 'hudState';
