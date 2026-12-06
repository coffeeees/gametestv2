import Phaser from 'phaser';
import { TARGETS, TargetKind } from '../config/CombatSettings';
import { HIT_FLASH } from '../config/FeedbackSettings';
import { TextureKeys } from '../assets/AssetKeys';
import { Rect } from '../combat/Geometry';
import { allocHurtId, DamageResult, Faction, Hurtable } from '../combat/Hurtable';

const TEXTURE: Record<TargetKind, string> = {
  normal: TextureKeys.targetNormal,
  infinite: TextureKeys.targetInfinite,
  knockback: TextureKeys.targetKnockback,
  turret: TextureKeys.turretBase,
};
/** 텍스처 내 발 기준선 Y (텍스처 높이 대비) */
const FOOT_ORIGIN_Y: Record<TargetKind, number> = {
  normal: 46 / 48,
  infinite: 46 / 48,
  knockback: 38 / 40,
  turret: 38 / 40,
};

/**
 * 테스트 표적. 종류별 차이:
 *  - normal:   유한 HP, 0 이 되면 파괴
 *  - infinite: 파괴되지 않음 (반복 공격/VFX 테스트)
 *  - knockback: 이동 가능한 충돌체 (Arcade 동적 바디). 근접 넉백, 장애물 충돌
 *  - turret:   고정 장치. 일정 간격으로 테스트 투사체 발사 (TargetManager 가 처리)
 */
export class TestTarget implements Hurtable {
  readonly hurtId = allocHurtId();
  readonly faction: Faction = 'enemy';
  readonly bodyRadius = TARGETS.bodyRadius;
  readonly sprite: Phaser.GameObjects.Image;
  readonly barrel?: Phaser.GameObjects.Image;
  /** 플레이어·지형과의 충돌체. 정적 표적은 정적 Zone, 넉백 표적은 동적 Zone */
  readonly collider: Phaser.GameObjects.Zone;
  hp: number;
  readonly maxHp: number;
  alive = true;
  /** 자동 공격 표적: 다음 발사까지 남은 시간 */
  fireTimer = 0;
  aimAngle = Math.PI;
  private flashTimer = 0;
  /** 마지막 피해 후 경과 (HP 막대 표시용) */
  sinceDamaged = Infinity;

  constructor(
    scene: Phaser.Scene,
    readonly kind: TargetKind,
    readonly homeX: number,
    readonly homeY: number,
  ) {
    this.maxHp = TARGETS[kind].hp;
    this.hp = this.maxHp;
    this.sprite = scene.add.image(homeX, homeY, TEXTURE[kind]).setOrigin(0.5, FOOT_ORIGIN_Y[kind]);
    if (kind === 'turret') {
      this.barrel = scene.add.image(homeX, homeY - 22, TextureKeys.turretBarrel).setOrigin(2 / 16, 0.5);
    }

    const fp = kind === 'knockback' ? TARGETS.knockback.body : TARGETS.footprint;
    this.collider = scene.add.zone(homeX, homeY - fp.height / 2, fp.width, fp.height);
    if (kind === 'knockback') {
      scene.physics.add.existing(this.collider, false);
      const body = this.body!;
      body.setDrag(TARGETS.knockback.drag, TARGETS.knockback.drag);
      body.setCollideWorldBounds(true);
      // 플레이어가 밀어서 움직이지 않도록 (넉백으로만 이동)
      body.pushable = false;
    } else {
      scene.physics.add.existing(this.collider, true);
    }
    this.syncVisual();
  }

  /** 넉백 표적의 동적 바디 */
  get body(): Phaser.Physics.Arcade.Body | null {
    return this.kind === 'knockback' ? (this.collider.body as Phaser.Physics.Arcade.Body) : null;
  }

  get feetX(): number {
    return this.collider.x;
  }
  get feetY(): number {
    return this.collider.y + this.collider.height / 2;
  }

  get infinite(): boolean {
    return !Number.isFinite(this.maxHp);
  }

  isHittable(): boolean {
    return this.alive;
  }

  getHurtRect(out: Rect): Rect {
    const h = TARGETS.hurtbox;
    out.x = this.feetX + h.left;
    out.y = this.feetY + h.top;
    out.width = h.right - h.left;
    out.height = h.bottom - h.top;
    return out;
  }

  applyDamage(amount: number): DamageResult {
    if (!this.alive || amount <= 0) return { applied: 0, killed: false };
    this.flashTimer = HIT_FLASH.durationSec;
    this.sinceDamaged = 0;
    if (this.infinite) return { applied: amount, killed: false };
    const applied = Math.min(this.hp, amount);
    this.hp -= applied;
    if (this.hp <= 0) {
      this.setDestroyed();
      return { applied, killed: true };
    }
    return { applied, killed: false };
  }

  applyKnockback(dirX: number, dirY: number, speed: number): void {
    const body = this.body;
    if (!body || !this.alive) return;
    body.setVelocity(dirX * speed, dirY * speed);
  }

  update(dt: number): void {
    this.sinceDamaged += dt;
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) this.sprite.clearTint();
      else this.sprite.setTintFill(0xffffff);
    }
    this.syncVisual();
  }

  reset(): void {
    this.hp = this.maxHp;
    this.alive = true;
    this.flashTimer = 0;
    this.sinceDamaged = Infinity;
    this.fireTimer = TARGETS.turret.initialDelaySec;
    this.aimAngle = Math.PI;
    this.sprite.clearTint().setTexture(TEXTURE[this.kind]);
    this.barrel?.setVisible(true);
    const body = this.collider.body as Phaser.Physics.Arcade.Body | Phaser.Physics.Arcade.StaticBody;
    body.enable = true;
    const fp = this.kind === 'knockback' ? TARGETS.knockback.body : TARGETS.footprint;
    if (this.body) {
      this.body.reset(this.homeX, this.homeY - fp.height / 2);
    }
    this.syncVisual();
  }

  private setDestroyed(): void {
    this.alive = false;
    this.flashTimer = 0;
    this.sprite.clearTint();
    this.sprite.setTexture(this.kind === 'turret' ? TextureKeys.turretBroken : TextureKeys.targetBroken);
    this.barrel?.setVisible(false);
    (this.collider.body as Phaser.Physics.Arcade.Body | Phaser.Physics.Arcade.StaticBody).enable = false;
  }

  private syncVisual(): void {
    const x = Math.round(this.feetX);
    const y = Math.round(this.feetY);
    this.sprite.setPosition(x, y).setDepth(this.feetY);
    if (this.barrel) {
      this.barrel.setPosition(x, y - 22).setRotation(this.aimAngle).setFlipY(Math.cos(this.aimAngle) < 0);
      this.barrel.setDepth(this.feetY + 0.2);
    }
  }
}
