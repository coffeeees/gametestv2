import Phaser from 'phaser';
import { DEPTH } from '../config/GameSettings';
import { MELEE, PROJECTILE } from '../config/CombatSettings';
import { Player } from '../entities/Player';
import { Rect } from '../combat/Geometry';
import { Hurtable } from '../combat/Hurtable';
import { Projectile } from '../combat/ProjectileSystem';
import { MeleeRecord } from '../combat/PlayerCombat';

export interface HitboxDebugInput {
  player: Player;
  aimX: number;
  aimY: number;
  invulnerable: boolean;
  hurtables: readonly Hurtable[];
  projectiles: readonly Projectile[];
  lastMelee: MeleeRecord | null;
}

/**
 * 충돌 영역 표시 ON/OFF (개발자 모드).
 *  - Arcade 바디 외곽선 (지형·플레이어·표적 충돌체)
 *  - 조준선, 무기 회전 중심, 깊이 정렬 기준점
 *  - 투사체 판정 위치(화면상)와 바닥 평면 위치
 *  - 피격 영역: 표적 몸통(주황), 플레이어 몸통(초록 / 대시 무적 중 하늘색)
 *  - 근접 판정 부채꼴: 바닥 평면(발 기준)에 그림. 상시 미리보기(옅게) + 최근 공격(진하게)
 */
export class HitboxDebugView {
  private readonly extra: Phaser.GameObjects.Graphics;
  private enabled = false;
  private readonly rect: Rect = { x: 0, y: 0, width: 0, height: 0 };

  constructor(private readonly scene: Phaser.Scene) {
    this.extra = scene.add.graphics().setDepth(DEPTH.debugGraphics + 1);
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    const world = this.scene.physics.world;
    if (enabled && !world.debugGraphic) world.createDebugGraphic();
    world.drawDebug = enabled;
    if (world.debugGraphic) {
      world.debugGraphic.clear();
      world.debugGraphic.setVisible(enabled).setDepth(DEPTH.debugGraphics);
    }
    this.extra.clear().setVisible(enabled);
  }

  draw(d: HitboxDebugInput): void {
    if (!this.enabled) return;
    const g = this.extra;
    const p = d.player;
    g.clear();

    // 피격 영역
    for (const h of d.hurtables) {
      const r = h.getHurtRect(this.rect);
      if (h.faction === 'player') {
        g.lineStyle(1, d.invulnerable ? 0x3fd2ff : 0x4dff7a, 1);
      } else {
        g.lineStyle(1, h.isHittable() ? 0xff9f3f : 0x666666, 1);
        g.strokeCircle(h.feetX, h.feetY, h.bodyRadius);
      }
      g.strokeRect(r.x, r.y, r.width, r.height);
    }
    if (d.invulnerable) {
      g.fillStyle(0x3fd2ff, 0.25);
      g.fillRect(this.rect.x, this.rect.y, this.rect.width, this.rect.height);
    }

    // 근접 부채꼴 (바닥 평면, 발 기준)
    const half = Phaser.Math.DegToRad(MELEE.arcDeg) / 2;
    this.fan(g, p.sprite.x, p.sprite.y, p.aimAngle, half, MELEE.range, 0xffffff, 0.25);
    const m = d.lastMelee;
    if (m && m.age < MELEE.debugShowSec) {
      const a = 1 - m.age / MELEE.debugShowSec;
      this.fan(g, m.x, m.y, m.angle, half, MELEE.range, m.hitCount > 0 ? 0xff4d4d : 0xffd23f, a);
    }

    // 투사체: 화면상 판정 원 + 바닥 위치 점
    for (const pr of d.projectiles) {
      if (!pr.alive) continue;
      const color = pr.faction === 'player' ? 0xffe26b : 0xff4d4d;
      g.lineStyle(1, color, 1);
      g.strokeCircle(pr.x, pr.y - PROJECTILE.height, PROJECTILE.radius + 1);
      g.fillStyle(color, 0.6);
      g.fillRect(pr.x - 1, pr.y - 1, 2, 2);
    }

    // 조준선, 무기 회전 중심, 깊이 정렬 기준점
    g.lineStyle(1, 0xff4d4d, 0.6);
    g.lineBetween(p.shoulderX, p.shoulderY, d.aimX, d.aimY);
    g.fillStyle(0xffd23f, 1);
    g.fillRect(p.shoulderX - 1, p.shoulderY - 1, 3, 3);
    g.fillStyle(0x3fd2ff, 1);
    g.fillRect(p.sprite.x - 1, p.sprite.y - 1, 3, 3);
  }

  private fan(g: Phaser.GameObjects.Graphics, x: number, y: number, angle: number, half: number, r: number, color: number, alpha: number): void {
    g.lineStyle(1, color, alpha);
    g.beginPath();
    g.moveTo(x, y);
    g.arc(x, y, r, angle - half, angle + half, false);
    g.closePath();
    g.strokePath();
  }
}
