import Phaser from 'phaser';
import { DEPTH } from '../config/GameSettings';
import { Player } from '../entities/Player';

/**
 * 충돌 영역 표시 ON/OFF.
 * Arcade Physics 의 디버그 그래픽(바디 외곽선)에 더해
 * 깊이 정렬 기준점(발바닥)과 조준선을 그린다.
 */
export class HitboxDebugView {
  private readonly extra: Phaser.GameObjects.Graphics;
  private enabled = false;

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

  draw(player: Player, aimX: number, aimY: number): void {
    if (!this.enabled) return;
    const g = this.extra;
    g.clear();
    // 조준선
    g.lineStyle(1, 0xff4d4d, 0.8);
    g.lineBetween(player.shoulderX, player.shoulderY, aimX, aimY);
    // 무기 회전 중심
    g.fillStyle(0xffd23f, 1);
    g.fillRect(player.shoulderX - 1, player.shoulderY - 1, 3, 3);
    // 깊이 정렬 기준점 (발바닥)
    g.fillStyle(0x3fd2ff, 1);
    g.fillRect(player.sprite.x - 1, player.sprite.y - 1, 3, 3);
  }
}
