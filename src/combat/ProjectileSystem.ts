import Phaser from 'phaser';
import { PROJECTILE } from '../config/CombatSettings';
import { Rect, segmentVsRect } from './Geometry';
import { Faction, Hurtable } from './Hurtable';
import { StaticObstacles } from './StaticObstacles';

export interface ProjectileSpawn {
  faction: Faction;
  /** 발사자 발 위치 (바닥 평면). 발→총구 사이 벽을 먼저 검사해 벽 너머 발사를 막는다 */
  ownerX: number;
  ownerY: number;
  /** 총구의 바닥 평면 위치 */
  muzzleX: number;
  muzzleY: number;
  angle: number;
  speed: number;
  maxRange: number;
  damage: number;
}

export interface Projectile {
  readonly id: number;
  faction: Faction;
  /** 바닥 평면 위치 */
  x: number;
  y: number;
  dirX: number;
  dirY: number;
  angle: number;
  speed: number;
  travelled: number;
  maxRange: number;
  damage: number;
  alive: boolean;
  /** 이 투사체가 이미 피해를 준 대상 (관통 없음이므로 최대 1) — 중복 피해 방지 */
  readonly hitIds: Set<number>;
  sprite: Phaser.GameObjects.Sprite | null;
  spawnOrder: number;
}

export type ProjectileEnd = 'wall' | 'target' | 'range' | 'evicted' | 'cleared';

export interface ProjectileListener {
  onHitWall(p: Projectile, x: number, y: number): void;
  onHitTarget(p: Projectile, target: Hurtable, x: number, y: number, applied: number, killed: boolean): void;
  onExpire?(p: Projectile, reason: ProjectileEnd): void;
}

/** 투사체 그래픽 제공자 (진영별 텍스처/애니메이션) */
export interface ProjectileLook {
  texture: string;
  /** 반복 재생 애니메이션 (없으면 정지 이미지) */
  anim?: string;
  originX: number;
  originY: number;
  scale: number;
  /** 잔광(꼬리) 길이 (원본 픽셀). 발사 직후 꼬리가 총구 뒤로 삐져나오지 않도록 자른다 */
  tailLength?: number;
}

/**
 * 투사체: 물리 바디 없이 매 프레임 "이동 구간(선분)" 으로 판정한다.
 *  - 정적 장애물: 바닥 평면 선분 vs 발판 사각형
 *  - 피격 대상: 화면상 선분(높이만큼 위) vs 몸통 사각형, 단 맞은 지점(바닥)→대상 발 사이가 장애물에 막히면 제외 (차폐)
 *  - 가장 먼저 닿는 것 하나에서 종료 (관통 없음)
 * 스프라이트는 풀에서 재사용한다.
 */
export class ProjectileSystem {
  private readonly items: Projectile[] = [];
  private readonly pool: Phaser.GameObjects.Sprite[] = [];
  private nextId = 1;
  private order = 0;
  private readonly tmpRect: Rect = { x: 0, y: 0, width: 0, height: 0 };

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly obstacles: StaticObstacles,
    private readonly looks: (p: Projectile) => ProjectileLook,
    private readonly listener: ProjectileListener,
  ) {}

  /** 활성 투사체 수 */
  count(faction?: Faction): number {
    let n = 0;
    for (const p of this.items) if (p.alive && (!faction || p.faction === faction)) n++;
    return n;
  }

  /** 생성된 스프라이트 총수 (풀 포함) — 누적 확인용 */
  get spriteCount(): number {
    return this.pool.length + this.items.filter((p) => p.sprite).length;
  }

  active(): readonly Projectile[] {
    return this.items;
  }

  spawn(s: ProjectileSpawn): Projectile | null {
    this.evictIfFull(s.faction);
    const dirX = Math.cos(s.angle);
    const dirY = Math.sin(s.angle);
    const p: Projectile = {
      id: this.nextId++, faction: s.faction, x: s.muzzleX, y: s.muzzleY, dirX, dirY, angle: s.angle,
      speed: s.speed, travelled: 0, maxRange: s.maxRange, damage: s.damage, alive: true,
      hitIds: new Set(), sprite: null, spawnOrder: this.order++,
    };
    // 발 → 총구 사이가 벽으로 막혀 있으면 (벽에 붙어 쏜 경우) 그 지점에서 바로 충돌
    const blocked = this.obstacles.raycast(s.ownerX, s.ownerY, s.muzzleX, s.muzzleY, PROJECTILE.radius);
    if (blocked) {
      p.x = blocked.x;
      p.y = blocked.y;
      p.alive = false;
      this.listener.onHitWall(p, blocked.x, blocked.y);
      return null;
    }
    p.sprite = this.acquireSprite(p);
    this.items.push(p);
    this.syncSprite(p);
    return p;
  }

  update(dtSec: number, hurtables: readonly Hurtable[]): void {
    const H = PROJECTILE.height;
    const R = PROJECTILE.radius;
    for (const p of this.items) {
      if (!p.alive) continue;
      const step = Math.min(p.speed * dtSec, p.maxRange - p.travelled);
      const x1 = p.x + p.dirX * step;
      const y1 = p.y + p.dirY * step;

      // 1) 정적 장애물 (바닥 평면)
      const wall = this.obstacles.raycast(p.x, p.y, x1, y1, R);
      let bestT = wall ? wall.t : Infinity;
      let bestTarget: Hurtable | null = null;

      // 2) 피격 대상 (화면상 위치: y - H)
      for (const h of hurtables) {
        if (h.faction === p.faction || !h.isHittable() || p.hitIds.has(h.hurtId)) continue;
        const r = h.getHurtRect(this.tmpRect);
        const t = segmentVsRect(p.x, p.y - H, x1, y1 - H, r, R);
        if (t >= 0 && t < bestT && !this.occluded(p.x + (x1 - p.x) * t, p.y + (y1 - p.y) * t, h)) {
          bestT = t;
          bestTarget = h;
        }
      }

      if (bestT !== Infinity) {
        const hx = p.x + (x1 - p.x) * bestT;
        const hy = p.y + (y1 - p.y) * bestT;
        p.travelled += step * bestT;
        p.x = hx;
        p.y = hy;
        if (bestTarget) {
          p.hitIds.add(bestTarget.hurtId);
          const res = bestTarget.applyDamage(p.damage, p.dirX, p.dirY);
          this.listener.onHitTarget(p, bestTarget, hx, hy, res.applied, res.killed);
        } else {
          this.listener.onHitWall(p, hx, hy);
        }
        this.kill(p, bestTarget ? 'target' : 'wall');
        continue;
      }

      p.x = x1;
      p.y = y1;
      p.travelled += step;
      if (p.travelled >= p.maxRange - 1e-6) {
        this.kill(p, 'range');
        continue;
      }
      this.syncSprite(p);
    }
    this.compact();
  }

  /**
   * 차폐 검사: 몸통은 화면상 위치로 맞았지만, 그 지점(바닥 평면)과 대상의 발 사이에 장애물이 있으면
   * 대상은 장애물 뒤에 있는 것이므로 맞지 않는다 (예: 나무 뒤 표적을 나무 앞쪽에서 쏜 경우).
   * 끝점이 장애물 가장자리에 정확히 닿는 경우를 차폐로 보지 않도록 발 0.5px 앞에서 끝낸다.
   */
  private occluded(hx: number, hy: number, h: Hurtable): boolean {
    const dx = h.feetX - hx;
    const dy = h.feetY - hy;
    const len = Math.hypot(dx, dy);
    if (len <= 0.5) return false;
    const k = (len - 0.5) / len;
    return !this.obstacles.hasLineOfSight(hx, hy, hx + dx * k, hy + dy * k);
  }

  /** 모든 투사체 제거 (표적 초기화·장면 종료) */
  clear(): void {
    for (const p of this.items) if (p.alive) this.kill(p, 'cleared');
    this.compact();
  }

  /**
   * 장면 종료 정리. 이 시점에는 표시 목록이 스프라이트를 이미 파괴했을 수 있으므로
   * 풀 반환(kill → releaseSprite)·연출 콜백 없이 상태만 비운다
   */
  destroy(): void {
    for (const p of this.items) {
      p.alive = false;
      p.sprite?.destroy();
      p.sprite = null;
    }
    this.items.length = 0;
    for (const s of this.pool) s.destroy();
    this.pool.length = 0;
  }

  private evictIfFull(faction: Faction): void {
    if (this.count(faction) < PROJECTILE.maxActivePerFaction) return;
    let oldest: Projectile | null = null;
    for (const p of this.items) if (p.alive && p.faction === faction && (!oldest || p.spawnOrder < oldest.spawnOrder)) oldest = p;
    if (oldest) this.kill(oldest, 'evicted');
  }

  private kill(p: Projectile, reason: ProjectileEnd): void {
    p.alive = false;
    if (p.sprite) {
      this.releaseSprite(p.sprite);
      p.sprite = null;
    }
    this.listener.onExpire?.(p, reason);
  }

  private compact(): void {
    let w = 0;
    for (let i = 0; i < this.items.length; i++) if (this.items[i].alive) this.items[w++] = this.items[i];
    this.items.length = w;
  }

  private acquireSprite(p: Projectile): Phaser.GameObjects.Sprite {
    const look = this.looks(p);
    const s = this.pool.pop() ?? this.scene.add.sprite(0, 0, look.texture);
    s.setActive(true).setVisible(true);
    s.setTexture(look.texture);
    s.setOrigin(look.originX, look.originY).setScale(look.scale).setRotation(p.angle);
    s.setFlipY(Math.cos(p.angle) < 0);
    s.setData('tail', look.tailLength ?? 0);
    if (look.anim) s.play(look.anim);
    else s.anims.stop();
    return s;
  }

  private releaseSprite(s: Phaser.GameObjects.Sprite): void {
    s.anims.stop();
    s.setCrop();
    s.setActive(false).setVisible(false);
    this.pool.push(s);
  }

  private syncSprite(p: Projectile): void {
    const s = p.sprite;
    if (!s) return;
    s.setPosition(p.x, p.y - PROJECTILE.height);
    s.setDepth(p.y + 0.6);
    const tail = s.getData('tail') as number;
    if (tail > 0) {
      // 꼬리는 실제 이동 거리만큼만 보이게 (총구 뒤로 나오지 않도록)
      const visible = Math.min(tail, p.travelled / s.scaleX + 6);
      const fw = s.frame.width;
      const ox = s.originX * fw;
      const x0 = Math.max(0, Math.floor(ox - visible));
      s.setCrop(x0, 0, fw - x0, s.frame.height);
    }
  }
}
