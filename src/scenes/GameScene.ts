import Phaser from 'phaser';
import { MAP } from '../config/GameSettings';
import { InputController } from '../input/InputController';
import { Player } from '../entities/Player';
import { CameraController } from '../systems/CameraController';
import { generateTestMap } from '../world/MapData';
import { WorldBuilder } from '../world/WorldBuilder';
import { DEBUG_STATE_REGISTRY_KEY, DebugState } from '../debug/DebugState';
import { HitboxDebugView } from '../debug/HitboxDebugView';
import { SceneKeys } from './SceneKeys';

/**
 * 월드 씬: 맵, 플레이어, 카메라.
 *
 * 프레임 순서 (Phaser 3.90 Systems.step: PRE_UPDATE → UPDATE → Scene.update() → POST_UPDATE)
 *  1) beforePhysics() [PRE_UPDATE]  : 입력 → 플레이어 속도 설정 (물리 계산 이전)
 *  2) Arcade Physics  [UPDATE]      : 이동 + 충돌 분리 (Phaser 내부)
 *  3) update()                      : 디버그 키 (토글/줌)
 *  4) lateUpdate()    [POST_UPDATE] : 카메라 → 조준 → 애니메이션/깊이/무기 → 디버그
 *
 * Arcade Physics 는 UPDATE 이벤트에서 계산되어 Scene.update() 보다 먼저 실행된다.
 * 속도를 update() 에서 설정하면 한 프레임 늦게 반영되므로 반드시 PRE_UPDATE 에서 설정한다.
 */
export class GameScene extends Phaser.Scene {
  private inputCtl!: InputController;
  private player!: Player;
  private cameraCtl!: CameraController;
  private debug!: DebugState;
  private hitboxView!: HitboxDebugView;
  private colliderCount = 0;
  private readonly aimPoint = new Phaser.Math.Vector2();
  private readonly lastPos = new Phaser.Math.Vector2();
  private measuredSpeed = 0;

  constructor() {
    super(SceneKeys.game);
  }

  create(): void {
    this.debug = this.registry.get(DEBUG_STATE_REGISTRY_KEY) as DebugState;

    const map = generateTestMap();
    const world = new WorldBuilder(this).build(map);
    this.physics.world.setBounds(0, 0, world.widthPx, world.heightPx);
    this.colliderCount = world.colliders.getLength();

    this.player = new Player(this, world.spawnPx.x, world.spawnPx.y);
    this.physics.add.collider(this.player.sprite, world.colliders);
    this.lastPos.set(this.player.sprite.x, this.player.sprite.y);

    this.cameraCtl = new CameraController(this, world.widthPx, world.heightPx);
    this.cameraCtl.follow(this.player.sprite);

    this.inputCtl = new InputController(this);
    this.input.on(
      Phaser.Input.Events.POINTER_WHEEL,
      (_p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number) => {
        if (dy < 0) this.cameraCtl.zoomIn();
        else if (dy > 0) this.cameraCtl.zoomOut();
      },
    );

    this.hitboxView = new HitboxDebugView(this);
    this.hitboxView.setEnabled(this.debug.hitboxVisible);

    this.events.on(Phaser.Scenes.Events.PRE_UPDATE, this.beforePhysics, this);
    this.events.on(Phaser.Scenes.Events.POST_UPDATE, this.lateUpdate, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.events.off(Phaser.Scenes.Events.PRE_UPDATE, this.beforePhysics, this);
      this.events.off(Phaser.Scenes.Events.POST_UPDATE, this.lateUpdate, this);
    });
  }

  /** 물리 계산 이전: 이번 프레임 입력을 이번 프레임 이동에 반영 */
  private beforePhysics(): void {
    this.player.applyMovement(this.inputCtl.getMoveVector());
  }

  update(): void {
    this.handleDebugKeys();
  }

  private lateUpdate(_time: number, delta: number): void {
    const sprite = this.player.sprite;

    this.cameraCtl.update(delta);

    const pointer = this.input.activePointer;
    this.cameraCtl.screenToWorld(pointer.x, pointer.y, this.aimPoint);
    this.player.aimAt(this.aimPoint.x, this.aimPoint.y);
    this.player.syncVisuals();

    // 실측 이동속도 (충돌로 막히면 0에 가까워짐). 지수 평활로 표시 떨림 감소
    if (delta > 0) {
      const instant = Phaser.Math.Distance.Between(this.lastPos.x, this.lastPos.y, sprite.x, sprite.y) / (delta / 1000);
      this.measuredSpeed += (instant - this.measuredSpeed) * 0.2;
    }
    this.lastPos.set(sprite.x, sprite.y);

    this.hitboxView.draw(this.player, this.aimPoint.x, this.aimPoint.y);
    this.writeStats();
  }

  private handleDebugKeys(): void {
    const input = this.inputCtl;
    if (input.justPressed('toggleOverlay')) this.debug.overlayVisible = !this.debug.overlayVisible;
    if (input.justPressed('toggleHitbox')) {
      this.debug.hitboxVisible = !this.debug.hitboxVisible;
      this.hitboxView.setEnabled(this.debug.hitboxVisible);
    }
    if (input.justPressed('zoomIn')) this.cameraCtl.zoomIn();
    if (input.justPressed('zoomOut')) this.cameraCtl.zoomOut();
    if (input.justPressed('zoomReset')) this.cameraCtl.resetZoom();
  }

  private writeStats(): void {
    const s = this.debug.stats;
    const p = this.player;
    const cam = this.cameraCtl.camera;
    const move = p.body.velocity;
    s.fps = this.game.loop.actualFps;
    s.playerX = p.sprite.x;
    s.playerY = p.sprite.y;
    s.tileX = Math.floor(p.sprite.x / MAP.tileSize);
    s.tileY = Math.floor(p.sprite.y / MAP.tileSize);
    s.speed = p.currentSpeed;
    s.measuredSpeed = this.measuredSpeed;
    s.moveX = move.x;
    s.moveY = move.y;
    s.aimDeg = Phaser.Math.RadToDeg(p.aimAngle);
    s.facing = p.facing;
    s.zoom = cam.zoom;
    s.requestedZoom = this.cameraCtl.requestedZoom;
    s.minZoom = this.cameraCtl.minZoom;
    s.viewWidth = cam.width;
    s.viewHeight = cam.height;
    s.displayObjects = this.children.length;
    s.colliders = this.colliderCount;
  }

  /** 자동화 테스트/콘솔 디버깅용 */
  getPlayer(): Player {
    return this.player;
  }
}
