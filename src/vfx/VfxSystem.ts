import Phaser from 'phaser';
import { VFX, VFX_LIMITS } from '../config/FeedbackSettings';
import { VfxName, vfxAnimKey, vfxOrigin, vfxTextureKey } from './VfxAssets';

/**
 * PixelFX 스프라이트시트 재생기 (Phaser Sprite 풀).
 * - 동시 개수 상한, 초과 시 가장 오래된 것 재사용
 * - 재생 완료 시 비활성화 후 풀로 반환 (리스너는 생성 시 1회만 등록)
 * - 방향성 이펙트는 오른쪽 기준 → 조준 각도로 회전, 왼쪽이면 상하 반전해 중력 방향 유지
 */
export class VfxSystem {
  enabled = true;
  private readonly sprites: Phaser.GameObjects.Sprite[] = [];
  private readonly free: Phaser.GameObjects.Sprite[] = [];
  private readonly busy = new Set<Phaser.GameObjects.Sprite>();
  private readonly order: Phaser.GameObjects.Sprite[] = [];

  constructor(private readonly scene: Phaser.Scene) {}

  get activeCount(): number {
    return this.busy.size;
  }

  get totalSprites(): number {
    return this.sprites.length;
  }

  /**
   * @param angle 이펙트 방향 (라디안, 0 = 오른쪽). 무방향이면 0
   * @param depth 렌더 깊이
   */
  play(name: VfxName, x: number, y: number, angle: number, depth: number): Phaser.GameObjects.Sprite | null {
    if (!this.enabled) return null;
    const spec = VFX[name];
    const s = this.acquire();
    const o = vfxOrigin(this.scene, spec);
    s.setTexture(vfxTextureKey(spec));
    s.setOrigin(o.x, o.y);
    s.setPosition(x, y).setRotation(angle).setDepth(depth);
    s.setScale(spec.scale).setAlpha(spec.alpha).setTint(spec.tint);
    s.setFlipY(Math.cos(angle) < 0);
    s.setVisible(true).setActive(true);
    s.play({ key: vfxAnimKey(spec), timeScale: spec.speed });
    return s;
  }

  /** 모든 재생 중지 (VFX OFF, 장면 초기화) */
  stopAll(): void {
    for (const s of [...this.busy]) this.release(s);
  }

  /** 장면 종료 정리. 표시 목록이 스프라이트를 먼저 파괴했을 수 있으므로 재생 중지(release) 없이 비운다 */
  destroy(): void {
    this.busy.clear();
    for (const s of this.sprites) s.destroy();
    this.sprites.length = 0;
    this.free.length = 0;
    this.order.length = 0;
  }

  isPlaying(s: Phaser.GameObjects.Sprite): boolean {
    return this.busy.has(s);
  }

  private acquire(): Phaser.GameObjects.Sprite {
    let s = this.free.pop();
    if (!s) {
      if (this.sprites.length < VFX_LIMITS.maxSprites) {
        s = this.scene.add.sprite(0, 0, '__DEFAULT');
        s.on(Phaser.Animations.Events.ANIMATION_COMPLETE, () => this.release(s!));
        this.sprites.push(s);
      } else {
        // 상한 도달: 가장 오래된 재생 중 스프라이트 재사용
        s = this.order.shift()!;
        this.busy.delete(s);
      }
    }
    this.busy.add(s);
    this.order.push(s);
    return s;
  }

  private release(s: Phaser.GameObjects.Sprite): void {
    if (!this.busy.delete(s)) return;
    const i = this.order.indexOf(s);
    if (i >= 0) this.order.splice(i, 1);
    s.anims.stop();
    s.setVisible(false).setActive(false);
    this.free.push(s);
  }
}
