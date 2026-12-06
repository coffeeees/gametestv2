import Phaser from 'phaser';
import { AFTERIMAGE, CASING, DAMAGE_NUMBER, VFX_LIMITS } from '../config/FeedbackSettings';
import { DEPTH } from '../config/GameSettings';
import { TextureKeys } from '../assets/AssetKeys';

/** 고정 크기 풀: 다 쓰면 가장 오래된 항목을 재사용 */
class RingPool<T extends { obj: Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Visible; life: number }> {
  readonly items: T[] = [];
  private cursor = 0;
  constructor(private readonly max: number, private readonly make: () => T) {}

  take(): T {
    for (const it of this.items) if (it.life <= 0) return it;
    if (this.items.length < this.max) {
      const it = this.make();
      this.items.push(it);
      return it;
    }
    const it = this.items[this.cursor];
    this.cursor = (this.cursor + 1) % this.items.length;
    return it;
  }

  get active(): number {
    let n = 0;
    for (const it of this.items) if (it.life > 0) n++;
    return n;
  }

  clear(): void {
    for (const it of this.items) {
      it.life = 0;
      it.obj.setVisible(false);
    }
  }
}

interface Casing {
  obj: Phaser.GameObjects.Image;
  life: number;
  gx: number; gy: number; // 바닥 평면 위치
  vx: number; vy: number;
  z: number; vz: number; // 높이
  spin: number;
  bounced: boolean;
}

/** 탄피 배출 (자체 구현): 바닥 평면 + 높이(z) 로 2.5D 낙하, 1회 튕김 후 사라짐 */
export class Casings {
  enabled = true;
  private readonly pool: RingPool<Casing>;

  constructor(scene: Phaser.Scene) {
    this.pool = new RingPool<Casing>(VFX_LIMITS.maxCasings, () => ({
      obj: scene.add.image(0, 0, TextureKeys.casing).setVisible(false),
      life: 0, gx: 0, gy: 0, vx: 0, vy: 0, z: 0, vz: 0, spin: 0, bounced: false,
    }));
  }

  get active(): number {
    return this.pool.active;
  }

  /** @param side 배출 방향 (조준 수직 단위벡터) */
  eject(gx: number, gy: number, height: number, sideX: number, sideY: number, aimX: number, aimY: number): void {
    if (!this.enabled) return;
    const c = this.pool.take();
    const sp = CASING.speed * (0.8 + Math.random() * 0.4);
    c.gx = gx; c.gy = gy; c.z = height;
    c.vx = sideX * sp - aimX * sp * 0.25;
    c.vy = sideY * sp - aimY * sp * 0.25;
    c.vz = 90 + Math.random() * 40;
    c.spin = (Math.random() < 0.5 ? -1 : 1) * 18;
    c.bounced = false;
    c.life = CASING.lifeSec;
    c.obj.setVisible(true).setAlpha(1).setRotation(Math.random() * Math.PI);
  }

  update(dt: number): void {
    for (const c of this.pool.items) {
      if (c.life <= 0) continue;
      c.life -= dt;
      if (c.life <= 0) {
        c.obj.setVisible(false);
        continue;
      }
      if (c.z > 0 || c.vz > 0) {
        c.vz -= CASING.gravity * dt;
        c.z += c.vz * dt;
        c.gx += c.vx * dt;
        c.gy += c.vy * dt;
        c.obj.rotation += c.spin * dt;
        if (c.z <= 0) {
          c.z = 0;
          if (!c.bounced) {
            c.bounced = true;
            c.vz = 45;
            c.vx *= 0.4;
            c.vy *= 0.4;
            c.spin *= 0.5;
          } else {
            c.vz = 0;
          }
        }
      }
      c.obj.setPosition(Math.round(c.gx), Math.round(c.gy - c.z));
      c.obj.setDepth(c.gy - 0.1);
      c.obj.setAlpha(Math.min(1, c.life / CASING.fadeSec));
    }
  }

  clear(): void {
    this.pool.clear();
  }
}

interface Ghost {
  obj: Phaser.GameObjects.Image;
  life: number;
}

/** 대시 잔상 (자체 구현): 현재 플레이어 프레임을 복사해 반투명하게 남긴다 */
export class Afterimages {
  enabled = true;
  private readonly pool: RingPool<Ghost>;
  private timer = 0;

  constructor(scene: Phaser.Scene) {
    this.pool = new RingPool<Ghost>(VFX_LIMITS.maxAfterimages, () => ({
      obj: scene.add.image(0, 0, TextureKeys.player, 0).setVisible(false).setTintFill(AFTERIMAGE.tint),
      life: 0,
    }));
  }

  get active(): number {
    return this.pool.active;
  }

  /** 대시 중 매 프레임 호출 */
  emitFrom(source: Phaser.GameObjects.Sprite, dt: number, first: boolean): void {
    if (!this.enabled) return;
    this.timer -= dt;
    if (!first && this.timer > 0) return;
    this.timer = AFTERIMAGE.intervalSec;
    const g = this.pool.take();
    g.life = AFTERIMAGE.lifeSec;
    g.obj.setTexture(source.texture.key, source.frame.name);
    g.obj.setOrigin(source.originX, source.originY).setFlipX(source.flipX);
    g.obj.setPosition(source.x, source.y).setDepth(source.depth - 0.3);
    g.obj.setVisible(true).setAlpha(AFTERIMAGE.alpha);
  }

  update(dt: number): void {
    for (const g of this.pool.items) {
      if (g.life <= 0) continue;
      g.life -= dt;
      if (g.life <= 0) g.obj.setVisible(false);
      else g.obj.setAlpha(AFTERIMAGE.alpha * (g.life / AFTERIMAGE.lifeSec));
    }
  }

  clear(): void {
    this.pool.clear();
  }
}

interface NumberItem {
  obj: Phaser.GameObjects.Text;
  life: number;
}

/** 피해량 표시 (자체 구현) */
export class DamageNumbers {
  private readonly pool: RingPool<NumberItem>;

  constructor(scene: Phaser.Scene) {
    this.pool = new RingPool<NumberItem>(VFX_LIMITS.maxDamageNumbers, () => ({
      obj: scene.add
        .text(0, 0, '', {
          fontFamily: 'monospace',
          fontSize: `${DAMAGE_NUMBER.fontSize}px`,
          fontStyle: 'bold',
          color: DAMAGE_NUMBER.color,
          stroke: DAMAGE_NUMBER.strokeColor,
          strokeThickness: 3,
        })
        .setOrigin(0.5, 1)
        .setResolution(2)
        .setVisible(false)
        .setDepth(DEPTH.overlayFx),
      life: 0,
    }));
  }

  get active(): number {
    return this.pool.active;
  }

  show(x: number, y: number, text: string, color: string = DAMAGE_NUMBER.color): void {
    const n = this.pool.take();
    n.life = DAMAGE_NUMBER.lifeSec;
    n.obj.setText(text).setColor(color).setPosition(x + (Math.random() * 8 - 4), y).setVisible(true).setAlpha(1);
  }

  update(dt: number): void {
    for (const n of this.pool.items) {
      if (n.life <= 0) continue;
      n.life -= dt;
      if (n.life <= 0) {
        n.obj.setVisible(false);
        continue;
      }
      n.obj.y -= DAMAGE_NUMBER.riseSpeed * dt;
      n.obj.setAlpha(Math.min(1, n.life / (DAMAGE_NUMBER.lifeSec * 0.5)));
    }
  }

  clear(): void {
    this.pool.clear();
  }
}
