import Phaser from 'phaser';
import { MAP } from '../config/GameSettings';
import { PROJECTILE, TARGETS } from '../config/CombatSettings';
import { DEPTH } from '../config/GameSettings';
import { MapData, CellType } from '../world/MapData';
import { ProjectileSystem } from '../combat/ProjectileSystem';
import { TestTarget } from './TestTarget';

export interface TurretFireEvent {
  target: TestTarget;
  x: number;
  y: number;
  angle: number;
}

/**
 * 테스트 표적 4종 생성·갱신·초기화.
 * 배치는 설정(TARGETS.layout)의 스폰 기준 오프셋에서 가장 가까운 빈 칸을 찾아 기존 지형·동선을 막지 않는다.
 */
export class TargetManager {
  readonly targets: TestTarget[] = [];
  /** 정적 표적 충돌체 (플레이어와 충돌) */
  readonly staticColliders: Phaser.Physics.Arcade.StaticGroup;
  private readonly hpBars: Phaser.GameObjects.Graphics;

  constructor(
    scene: Phaser.Scene,
    map: MapData,
    private readonly projectiles: ProjectileSystem,
    private readonly onTurretFire: (e: TurretFireEvent) => void,
  ) {
    this.staticColliders = scene.physics.add.staticGroup();
    const occupied = new Set<string>();
    for (const spec of TARGETS.layout) {
      const cell = findFreeCell(map, map.spawn.tx + spec.tileOffset.x, map.spawn.ty + spec.tileOffset.y, occupied);
      occupied.add(`${cell.x},${cell.y}`);
      const ts = MAP.tileSize;
      const t = new TestTarget(scene, spec.kind, cell.x * ts + ts / 2, cell.y * ts + ts - 6);
      t.reset();
      if (spec.kind !== 'knockback') this.staticColliders.add(t.collider);
      this.targets.push(t);
    }
    this.hpBars = scene.add.graphics().setDepth(DEPTH.overlayFx - 1);
  }

  /** 넉백 표적 충돌체 목록 (지형/플레이어 충돌 등록용) */
  get movableColliders(): Phaser.GameObjects.Zone[] {
    return this.targets.filter((t) => t.kind === 'knockback').map((t) => t.collider);
  }

  get aliveCount(): number {
    return this.targets.filter((t) => t.alive).length;
  }

  update(dt: number, playerX: number, playerY: number, playerAlive: boolean): void {
    for (const t of this.targets) {
      t.update(dt);
      if (t.kind === 'turret' && t.alive) this.updateTurret(t, dt, playerX, playerY, playerAlive);
    }
    this.drawHpBars();
  }

  resetAll(): void {
    this.projectiles.clear();
    for (const t of this.targets) t.reset();
    this.drawHpBars();
  }

  private updateTurret(t: TestTarget, dt: number, px: number, py: number, playerAlive: boolean): void {
    const cfg = TARGETS.turret;
    const dist = Phaser.Math.Distance.Between(t.feetX, t.feetY, px, py);
    if (!playerAlive || dist > cfg.range) return;
    // 이동·추적 AI 없음: 고정 위치에서 플레이어 방향으로 포신만 돌린다
    t.aimAngle = Math.atan2(py - t.feetY, px - t.feetX);
    t.fireTimer -= dt;
    if (t.fireTimer > 0) return;
    t.fireTimer += cfg.fireIntervalSec;
    const fwd = 14;
    const mx = t.feetX + Math.cos(t.aimAngle) * fwd;
    const my = t.feetY + Math.sin(t.aimAngle) * fwd;
    this.projectiles.spawn({
      faction: 'enemy', ownerX: t.feetX, ownerY: t.feetY, muzzleX: mx, muzzleY: my,
      angle: t.aimAngle, speed: cfg.projectileSpeed, maxRange: cfg.maxRange, damage: cfg.damage,
    });
    this.onTurretFire({ target: t, x: mx, y: my - PROJECTILE.height, angle: t.aimAngle });
  }

  private drawHpBars(): void {
    const g = this.hpBars;
    g.clear();
    for (const t of this.targets) {
      if (!t.alive || t.infinite || t.sinceDamaged > 3) continue;
      const w = 22;
      const x = Math.round(t.feetX - w / 2);
      const y = Math.round(t.feetY + TARGETS.hurtbox.top - 7);
      g.fillStyle(0x1a1420, 0.85).fillRect(x - 1, y - 1, w + 2, 5);
      g.fillStyle(0xc9281f, 1).fillRect(x, y, Math.round((w * t.hp) / t.maxHp), 3);
    }
  }
}

function findFreeCell(map: MapData, tx: number, ty: number, occupied: Set<string>): { x: number; y: number } {
  const free = (x: number, y: number) => {
    if (x < 2 || y < 2 || x >= map.width - 2 || y >= map.height - 2) return false;
    if (occupied.has(`${x},${y}`)) return false;
    // 주변 1칸까지 비어 있어야 함 (접근·넉백 공간)
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (map.cells[y + dy][x + dx] !== CellType.Empty) return false;
    // 십자 돌길(주 동선) 위에는 두지 않음
    if (Math.abs(x - map.spawn.tx) <= 1 || Math.abs(y - map.spawn.ty) <= 1) return false;
    return true;
  };
  for (let r = 0; r < 10; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        if (free(tx + dx, ty + dy)) return { x: tx + dx, y: ty + dy };
      }
    }
  }
  return { x: tx, y: ty };
}
