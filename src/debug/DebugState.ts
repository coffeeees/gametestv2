/**
 * 디버그 표시 상태와 수치. GameScene 이 매 프레임 갱신하고 UIScene 이 읽는다.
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
}

export class DebugState {
  overlayVisible: boolean;
  hitboxVisible: boolean;
  readonly stats: DebugStats = {
    fps: 0,
    playerX: 0,
    playerY: 0,
    tileX: 0,
    tileY: 0,
    speed: 0,
    measuredSpeed: 0,
    moveX: 0,
    moveY: 0,
    aimDeg: 0,
    facing: '',
    zoom: 1,
    requestedZoom: 1,
    minZoom: 0,
    viewWidth: 0,
    viewHeight: 0,
    displayObjects: 0,
    colliders: 0,
  };

  constructor(overlayVisible: boolean, hitboxVisible: boolean) {
    this.overlayVisible = overlayVisible;
    this.hitboxVisible = hitboxVisible;
  }
}

/** 씬 간 공유 키 (game.registry) */
export const DEBUG_STATE_REGISTRY_KEY = 'debugState';
