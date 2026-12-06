import Phaser from 'phaser';
import { CAMERA } from '../config/GameSettings';

/**
 * 플레이어 추적 카메라.
 *
 * Phaser 의 startFollow 대신 직접 스크롤을 계산한다:
 *  - 프레임레이트와 무관한 보간 (dt 기반 지수 감쇠)
 *  - 스크롤이 렌더 전에 확정되므로 같은 프레임에서 조준 월드좌표 계산이 정확함
 *  - 화면이 맵보다 커지지 않도록 최소 줌을 화면 크기에 맞춰 강제 → 맵 외부 표시 방지
 *
 * 스크롤 값의 정수화:
 *  Camera.preRender() 는 roundPixels 가 켜져 있으면 scrollX/Y 를 floor 한 뒤 경계 clamp 하고
 *  그 결과를 scrollX/Y 에 다시 기록한다. 보간을 그 값에서 이어가면 1px 미만 이동이 버려지고,
 *  조준을 소수 스크롤로 계산하면 렌더링 좌표와 최대 1 월드 px 어긋난다.
 *  → 보간은 내부 실수 스크롤(smoothX/Y)로 하고, 카메라에는 preRender 가 그대로 유지할
 *    "렌더링 스크롤"만 기록한다. 조준 계산도 이 렌더링 스크롤을 사용한다.
 */
export class CameraController {
  readonly camera: Phaser.Cameras.Scene2D.Camera;
  private zoomIndex: number;
  private target?: { x: number; y: number };
  /** 보간용 실수 스크롤 (렌더링에는 정수화된 값이 쓰임) */
  private smoothX = 0;
  private smoothY = 0;
  /** 화면 흔들림 (월드 px). 렌더링 스크롤에 정수로 더해지므로 조준 계산과 항상 일치 */
  shakeEnabled = true;
  private shakeAmp = 0;
  private shakeTime = 0;
  private shakeDuration = 0;
  private shakeX = 0;
  private shakeY = 0;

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
    this.smoothX = this.target.x - cam.width / 2;
    this.smoothY = this.target.y - CAMERA.followOffsetY - cam.height / 2;
    this.commitScroll();
  }

  update(deltaMs: number): void {
    if (!this.target) return;
    const cam = this.camera;
    const desiredX = this.target.x - cam.width / 2;
    const desiredY = this.target.y - CAMERA.followOffsetY - cam.height / 2;
    // 60fps 기준 lerp 계수를 프레임 시간에 맞게 환산
    const t = 1 - Math.pow(1 - CAMERA.followLerp, deltaMs / (1000 / 60));
    this.smoothX += (desiredX - this.smoothX) * t;
    this.smoothY += (desiredY - this.smoothY) * t;
    this.updateShake(deltaMs / 1000);
    this.commitScroll();
  }

  /** 화면 흔들림 추가. 진행 중인 흔들림보다 약하면 무시 */
  shake(amplitude: number, durationSec: number): void {
    if (!this.shakeEnabled || amplitude <= 0) return;
    const current = this.shakeDuration > 0 ? this.shakeAmp * (1 - this.shakeTime / this.shakeDuration) : 0;
    if (amplitude < current) return;
    this.shakeAmp = amplitude;
    this.shakeDuration = durationSec;
    this.shakeTime = 0;
  }

  stopShake(): void {
    this.shakeDuration = 0;
    this.shakeX = 0;
    this.shakeY = 0;
  }

  private updateShake(dt: number): void {
    if (!this.shakeEnabled || this.shakeDuration <= 0) {
      this.stopShake();
      return;
    }
    this.shakeTime += dt;
    if (this.shakeTime >= this.shakeDuration) {
      this.stopShake();
      return;
    }
    const a = this.shakeAmp * (1 - this.shakeTime / this.shakeDuration);
    this.shakeX = Math.round((Math.random() * 2 - 1) * a);
    this.shakeY = Math.round((Math.random() * 2 - 1) * a);
  }

  /**
   * 화면 좌표 → 월드 좌표. 이번 프레임에 실제 렌더링될 카메라 변환과 동일한 식을 쓴다 (회전 없음).
   * Camera.preRender(): matrix = translate(floor(x + originX + 0.5)) · scale(zoom) · translate(-originX),
   * 오브젝트에는 -scroll 이 더해진다 → screen = tx + zoom · (world − scroll − originX)
   */
  screenToWorld(screenX: number, screenY: number, out: Phaser.Math.Vector2): Phaser.Math.Vector2 {
    const cam = this.camera;
    const originX = cam.width * cam.originX;
    const originY = cam.height * cam.originY;
    const tx = Math.floor(cam.x + originX + 0.5);
    const ty = Math.floor(cam.y + originY + 0.5);
    return out.set(
      (screenX - tx) / cam.zoomX + originX + cam.scrollX,
      (screenY - ty) / cam.zoomY + originY + cam.scrollY,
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
    this.commitScroll();
  }

  private onResize(gameSize: Phaser.Structs.Size): void {
    this.camera.setSize(gameSize.width, gameSize.height);
    this.applyZoom();
  }

  /**
   * 실수 스크롤을 경계 안으로 제한하고, 렌더링 스크롤을 카메라에 기록한다.
   * 줌·화면 크기가 바뀌면 경계도 바뀌므로 그때마다 다시 호출해야 한다.
   */
  private commitScroll(): void {
    const cam = this.camera;
    this.smoothX = cam.clampX(this.smoothX);
    this.smoothY = cam.clampY(this.smoothY);
    cam.scrollX = this.toRenderScroll(this.smoothX + this.shakeX, (v) => cam.clampX(v));
    cam.scrollY = this.toRenderScroll(this.smoothY + this.shakeY, (v) => cam.clampY(v));
  }

  /**
   * preRender 가 적용할 정수화·경계 처리(clamp(floor(v)))를 미리 적용한다.
   * 한 번 적용한 결과는 경계값이 소수일 때 다시 floor 되면 값이 바뀔 수 있으므로,
   * 두 번 적용해 preRender 를 거쳐도 변하지 않는 값(고정점)을 만든다.
   *  - 경계 안의 정수: floor·clamp 해도 그대로
   *  - 하한 경계(소수): floor 하면 하한보다 작아져 다시 하한으로 clamp → 그대로
   */
  private toRenderScroll(value: number, clamp: (v: number) => number): number {
    if (!this.camera.roundPixels) return clamp(value);
    const once = clamp(Math.floor(value));
    return clamp(Math.floor(once));
  }
}
