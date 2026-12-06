import Phaser from 'phaser';
import { CAMERA } from '../config/GameSettings';

/**
 * 플레이어 추적 카메라.
 *
 * Phaser 의 startFollow 대신 직접 스크롤을 계산한다:
 *  - 프레임레이트와 무관한 보간 (dt 기반 지수 감쇠)
 *  - 스크롤이 렌더 전에 확정되므로 같은 프레임에서 조준 월드좌표 계산이 정확함
 *  - 화면이 맵보다 커지지 않도록 최소 줌을 화면 크기에 맞춰 강제 → 맵 외부 표시 방지
 */
export class CameraController {
  readonly camera: Phaser.Cameras.Scene2D.Camera;
  private zoomIndex: number;
  private target?: { x: number; y: number };

  constructor(
    scene: Phaser.Scene,
    private readonly worldWidth: number,
    private readonly worldHeight: number,
  ) {
    this.camera = scene.cameras.main;
    this.camera.setBounds(0, 0, worldWidth, worldHeight);
    this.camera.setRoundPixels(true);
    this.zoomIndex = Math.max(0, CAMERA.zoomSteps.indexOf(CAMERA.defaultZoom));
    this.applyZoom();

    scene.scale.on(Phaser.Scale.Events.RESIZE, this.onResize, this);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      scene.scale.off(Phaser.Scale.Events.RESIZE, this.onResize, this);
    });
  }

  follow(target: { x: number; y: number }): void {
    this.target = target;
    this.snapToTarget();
  }

  /** 즉시 대상 위치로 이동 (시작/텔레포트 시) */
  snapToTarget(): void {
    if (!this.target) return;
    const cam = this.camera;
    cam.scrollX = cam.clampX(this.target.x - cam.width / 2);
    cam.scrollY = cam.clampY(this.target.y - CAMERA.followOffsetY - cam.height / 2);
  }

  update(deltaMs: number): void {
    if (!this.target) return;
    const cam = this.camera;
    const desiredX = this.target.x - cam.width / 2;
    const desiredY = this.target.y - CAMERA.followOffsetY - cam.height / 2;
    // 60fps 기준 lerp 계수를 프레임 시간에 맞게 환산
    const t = 1 - Math.pow(1 - CAMERA.followLerp, deltaMs / (1000 / 60));
    cam.scrollX = cam.clampX(cam.scrollX + (desiredX - cam.scrollX) * t);
    cam.scrollY = cam.clampY(cam.scrollY + (desiredY - cam.scrollY) * t);
  }

  /** 화면 좌표 → 월드 좌표 (현재 프레임의 스크롤/줌 기준, 회전 없음) */
  screenToWorld(screenX: number, screenY: number, out: Phaser.Math.Vector2): Phaser.Math.Vector2 {
    const cam = this.camera;
    const halfW = cam.width / 2;
    const halfH = cam.height / 2;
    return out.set(
      cam.scrollX + halfW + (screenX - cam.x - halfW) / cam.zoom,
      cam.scrollY + halfH + (screenY - cam.y - halfH) / cam.zoom,
    );
  }

  zoomIn(): void {
    this.setZoomIndex(this.zoomIndex + 1);
  }

  zoomOut(): void {
    this.setZoomIndex(this.zoomIndex - 1);
  }

  resetZoom(): void {
    this.setZoomIndex(CAMERA.zoomSteps.indexOf(CAMERA.defaultZoom));
  }

  /** 설정상 요청된 줌 단계 값 */
  get requestedZoom(): number {
    return CAMERA.zoomSteps[this.zoomIndex];
  }

  /** 화면이 맵 밖을 보이지 않기 위한 최소 줌 */
  get minZoom(): number {
    return Math.max(this.camera.width / this.worldWidth, this.camera.height / this.worldHeight);
  }

  private setZoomIndex(index: number): void {
    this.zoomIndex = Phaser.Math.Clamp(index, 0, CAMERA.zoomSteps.length - 1);
    // 이미 최소 줌에 막혀 있는데 더 축소하려는 경우 인덱스를 되돌림
    while (this.zoomIndex < CAMERA.zoomSteps.length - 1 && CAMERA.zoomSteps[this.zoomIndex + 1] <= this.minZoom) {
      this.zoomIndex++;
    }
    this.applyZoom();
  }

  private applyZoom(): void {
    const zoom = Math.max(this.requestedZoom, this.minZoom);
    this.camera.setZoom(zoom);
    this.snapToTargetIfOutOfBounds();
  }

  private onResize(gameSize: Phaser.Structs.Size): void {
    this.camera.setSize(gameSize.width, gameSize.height);
    this.applyZoom();
  }

  private snapToTargetIfOutOfBounds(): void {
    const cam = this.camera;
    cam.scrollX = cam.clampX(cam.scrollX);
    cam.scrollY = cam.clampY(cam.scrollY);
  }
}
