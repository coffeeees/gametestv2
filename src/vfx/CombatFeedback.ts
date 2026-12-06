import Phaser from 'phaser';
import { DAMAGE_NUMBER, HIT_FLASH, SHAKE } from '../config/FeedbackSettings';
import { PROJECTILE, TARGETS } from '../config/CombatSettings';
import { SfxSynth } from '../audio/SfxSynth';
import { CombatFeedback, MeleeHit } from '../combat/PlayerCombat';
import { Hurtable } from '../combat/Hurtable';
import { Projectile, ProjectileListener } from '../combat/ProjectileSystem';
import { Player } from '../entities/Player';
import { CameraController } from '../systems/CameraController';
import { TurretFireEvent } from '../targets/TargetManager';
import { MonsterFeedback, Mutant } from '../monsters/Mutant';
import { Afterimages, Casings, DamageNumbers } from './SimpleEffects';
import { VfxSystem } from './VfxSystem';

/**
 * 전투 이벤트 → 연출 (PixelFX VFX, 자체 효과, 합성 효과음, 화면 흔들림).
 * 게임 규칙은 여기서 바꾸지 않는다.
 */
export class CombatFeedbackView implements CombatFeedback, ProjectileListener, MonsterFeedback {
  readonly vfx: VfxSystem;
  readonly casings: Casings;
  readonly afterimages: Afterimages;
  readonly numbers: DamageNumbers;
  readonly sfx: SfxSynth;
  private muzzle: Phaser.GameObjects.Sprite | null = null;
  private readonly tmp = new Phaser.Math.Vector2();

  constructor(
    scene: Phaser.Scene,
    private readonly player: Player,
    private readonly camera: CameraController,
  ) {
    this.vfx = new VfxSystem(scene);
    this.casings = new Casings(scene);
    this.afterimages = new Afterimages(scene);
    this.numbers = new DamageNumbers(scene);
    this.sfx = new SfxSynth(scene);
  }

  setVfxEnabled(on: boolean): void {
    this.vfx.enabled = on;
    this.casings.enabled = on;
    this.afterimages.enabled = on;
    if (!on) {
      this.vfx.stopAll();
      this.casings.clear();
      this.afterimages.clear();
      this.muzzle = null;
    }
  }

  /** 매 프레임 (플레이어 시각 갱신 후) */
  update(dt: number, dashing: boolean, dashStarted: boolean): void {
    // 총구 화염은 움직이는 총구를 따라간다
    if (this.muzzle) {
      if (this.vfx.isPlaying(this.muzzle)) {
        const m = this.player.weapon.getMuzzle(this.tmp);
        const a = this.player.aimAngle;
        this.muzzle.setPosition(m.x, m.y).setRotation(a).setFlipY(Math.cos(a) < 0);
        this.muzzle.setDepth(this.player.sprite.depth + 0.7);
      } else {
        this.muzzle = null;
      }
    }
    if (dashing) this.afterimages.emitFrom(this.player.sprite, dt, dashStarted);
    this.casings.update(dt);
    this.afterimages.update(dt);
    this.numbers.update(dt);
  }

  clearAll(): void {
    this.vfx.stopAll();
    this.casings.clear();
    this.afterimages.clear();
    this.numbers.clear();
    this.muzzle = null;
  }

  destroy(): void {
    this.vfx.destroy();
    this.sfx.destroy();
  }

  // ---------------------------------------------------------------- 플레이어 행동

  fire(muzzleX: number, muzzleY: number, angle: number): void {
    this.muzzle = this.vfx.play('muzzle', muzzleX, muzzleY, angle, this.player.sprite.depth + 0.7);
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    // 탄피: 총 위치(바닥 평면)에서 조준 오른쪽 수직 방향으로 배출
    this.casings.eject(this.player.sprite.x + c * 8, this.player.sprite.y + s * 8, PROJECTILE.height, -s, c, c, s);
    this.sfx.play('shot');
    this.camera.shake(SHAKE.fire.amplitude, SHAKE.fire.durationSec);
  }

  dryFire(): void {
    this.sfx.play('dryFire');
  }

  reloadStart(): void {
    this.sfx.play('reloadStart');
  }

  reloadDone(): void {
    this.sfx.play('reloadDone');
  }

  reloadCancel(): void {
    this.sfx.play('reloadCancel');
  }

  dashStart(): void {
    this.sfx.play('dash');
  }

  dashEnd(): void {
    // 별도 연출 없음
  }

  melee(cx: number, cy: number, angle: number, hits: MeleeHit[]): void {
    // 궤적 VFX: 반경 = 판정 반경. 중심은 판정 중심(발)과 같은 높이만큼 위로 그린다
    this.vfx.play('meleeSlash', cx, cy, angle, this.player.sprite.depth + 0.8);
    this.sfx.play('melee');
    for (const h of hits) {
      const bodyY = h.target.feetY + (TARGETS.hurtbox.top + TARGETS.hurtbox.bottom) / 2;
      this.vfx.play('meleeHit', h.target.feetX, bodyY, Math.atan2(h.dirY, h.dirX), h.target.feetY + 1);
      this.showDamage(h.target, h.applied, false);
      if (h.killed && !(h.target instanceof Mutant)) this.sfx.play('destroyed');
    }
    if (hits.length > 0) {
      this.sfx.play('meleeHit');
      this.camera.shake(SHAKE.melee.amplitude, SHAKE.melee.durationSec);
    }
  }

  // ---------------------------------------------------------------- 투사체

  onHitWall(p: Projectile, x: number, y: number): void {
    this.vfx.play('impactWall', x, y - PROJECTILE.height, p.angle, y + 1);
    if (p.faction === 'player') this.sfx.play('wallHit');
  }

  onHitTarget(p: Projectile, target: Hurtable, x: number, y: number, applied: number, killed: boolean): void {
    this.vfx.play('impactHit', x, y - PROJECTILE.height, p.angle, Math.max(y, target.feetY) + 1);
    if (target.faction === 'player') {
      if (applied > 0) this.playerHurt(target, applied);
      return;
    }
    this.sfx.play('hit');
    this.showDamage(target, applied, false);
    // 몬스터 사망 연출은 monsterDeath 에서 한 번만
    if (killed && !(target instanceof Mutant)) this.sfx.play('destroyed');
  }

  // ---------------------------------------------------------------- 몬스터

  monsterWindup(_m: Mutant): void {
    this.sfx.play('monsterWindup');
  }

  monsterStrike(m: Mutant, _hit: boolean, applied: number): void {
    // 궤적은 예고 부채꼴과 같은 위치(발, 바닥 높이)·방향·반경
    this.vfx.play('monsterSlash', m.feetX, m.feetY, m.attackAngle, m.sprite.depth + 0.5);
    this.sfx.play('monsterSwipe');
    if (applied > 0) {
      const p = this.player.sprite;
      this.vfx.play('meleeHit', p.x, p.y - 20, m.attackAngle, p.depth + 1);
      this.playerHurt({ feetX: p.x, feetY: p.y }, applied);
    }
  }

  monsterDeath(m: Mutant): void {
    this.vfx.play('deathPoof', m.feetX, m.feetY, 0, m.feetY + 1);
    this.sfx.play('monsterDeath');
  }

  private playerHurt(at: { feetX: number; feetY: number }, applied: number): void {
    this.player.flashHurt(HIT_FLASH.playerDurationSec);
    this.sfx.play('playerHurt');
    this.camera.shake(SHAKE.playerHit.amplitude, SHAKE.playerHit.durationSec);
    this.numbers.show(at.feetX, at.feetY - 46, String(Math.round(applied)), DAMAGE_NUMBER.playerColor);
  }

  onTurretFire(_e: TurretFireEvent): void {
    this.sfx.play('enemyShot');
  }

  private showDamage(target: Hurtable, amount: number, isPlayer: boolean): void {
    if (amount <= 0) return;
    const top = isPlayer ? -44 : TARGETS.hurtbox.top;
    this.numbers.show(target.feetX, target.feetY + top - 2, String(Math.round(amount)), isPlayer ? DAMAGE_NUMBER.playerColor : DAMAGE_NUMBER.color);
  }
}
