import Phaser from 'phaser';
import { AIM, PLAYER } from '../config/GameSettings';
import { HIT_FLASH } from '../config/FeedbackSettings';
import { AnimKeys, TextureKeys } from '../assets/AssetKeys';
import { depthFromBaseY } from '../systems/DepthSort';
import { Weapon } from './Weapon';

export type PlayerFacing = 'front' | 'back';

const BACK_MIN = Phaser.Math.DegToRad(AIM.backFacingMinDeg);
const BACK_MAX = Phaser.Math.DegToRad(AIM.backFacingMaxDeg);

/**
 * 플레이어 엔티티.
 * - 스프라이트 원점 = 발바닥 → sprite.y 가 곧 깊이 정렬 기준
 * - 이동 방향과 조준 방향은 독립: 이동은 velocity, 시선/무기는 aimAngle
 */
export class Player {
  readonly sprite: Phaser.Physics.Arcade.Sprite;
  readonly weapon: Weapon;
  /** 현재 이동속도 (px/s). 추후 능력치 시스템이 이 값을 덮어쓴다. */
  moveSpeed: number = PLAYER.moveSpeed;
  aimAngle = 0;
  facing: PlayerFacing = 'front';
  isMoving = false;

  private readonly velocity = new Phaser.Math.Vector2();

  constructor(scene: Phaser.Scene, x: number, y: number) {
    this.sprite = scene.physics.add.sprite(x, y, TextureKeys.player, 0);
    this.sprite.setOrigin(0.5, PLAYER.footY / PLAYER.frameHeight);

    const body = this.body;
    const { width, height } = PLAYER.hitbox;
    body.setSize(width, height);
    // setOffset 은 프레임 좌상단 기준
    body.setOffset((PLAYER.frameWidth - width) / 2, PLAYER.footY - height);
    body.setCollideWorldBounds(true);

    this.weapon = new Weapon(scene);
    this.sprite.play(AnimKeys.playerIdleFront);
  }

  get body(): Phaser.Physics.Arcade.Body {
    return this.sprite.body as Phaser.Physics.Arcade.Body;
  }

  /** 무기 회전 중심(어깨) 월드 좌표 */
  get shoulderX(): number {
    return this.sprite.x + PLAYER.shoulderOffset.x;
  }
  get shoulderY(): number {
    return this.sprite.y + PLAYER.shoulderOffset.y;
  }

  /** 애니메이션 재생 속도 배율 (달리기/대시) */
  animSpeed = 1;
  /** 실패(HP 0) 상태 표시 */
  dead = false;
  private hurtTimer = 0;

  /** 물리 스텝 전에 호출: 이동 방향 × 속도 (기본: moveSpeed) */
  applyMovement(moveDir: Phaser.Math.Vector2, speed: number = this.moveSpeed): void {
    this.velocity.copy(moveDir).scale(speed);
    this.body.setVelocity(this.velocity.x, this.velocity.y);
    this.isMoving = moveDir.lengthSq() > 0;
  }

  stop(): void {
    this.body.setVelocity(0, 0);
    this.isMoving = false;
  }

  /** 피격 표시 (붉은 깜빡임) */
  flashHurt(durationSec: number): void {
    this.hurtTimer = durationSec;
  }

  updateTimers(dt: number): void {
    if (this.hurtTimer > 0) this.hurtTimer -= dt;
    this.weapon.update(dt);
  }

  /** 조준 지점(월드 좌표)을 향하도록 시선/무기 갱신 */
  aimAt(worldX: number, worldY: number): void {
    this.aimAngle = Phaser.Math.Angle.Between(this.shoulderX, this.shoulderY, worldX, worldY);
    this.facing = this.aimAngle > BACK_MIN && this.aimAngle < BACK_MAX ? 'back' : 'front';
  }

  /** 렌더링 직전 상태 반영 (애니메이션, 깊이, 무기 위치) */
  syncVisuals(): void {
    const aimingLeft = Math.cos(this.aimAngle) < 0;
    this.sprite.setFlipX(aimingLeft);

    const key = this.facing === 'back'
      ? (this.isMoving ? AnimKeys.playerWalkBack : AnimKeys.playerIdleBack)
      : (this.isMoving ? AnimKeys.playerWalkFront : AnimKeys.playerIdleFront);
    if (this.dead) {
      this.sprite.anims.pause();
    } else {
      this.sprite.anims.play(key, true);
      this.sprite.anims.timeScale = this.animSpeed;
    }
    if (this.dead) this.sprite.setTint(0x777777);
    else if (this.hurtTimer > 0) this.sprite.setTintFill(HIT_FLASH.playerTint);
    else this.sprite.clearTint();

    const depth = depthFromBaseY(this.sprite.y);
    this.sprite.setDepth(depth);
    this.weapon.updatePose(this.shoulderX, this.shoulderY, this.aimAngle, depth, this.facing === 'back');
  }

  /** 실제 속도 (px/s) */
  get currentSpeed(): number {
    return this.body.velocity.length();
  }
}
