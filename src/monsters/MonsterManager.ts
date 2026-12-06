import Phaser from 'phaser';
import { NavGrid, Point } from '../ai/NavGrid';
import { PathService } from '../ai/PathService';
import { Hurtable } from '../combat/Hurtable';
import { StaticObstacles } from '../combat/StaticObstacles';
import { DEPTH } from '../config/GameSettings';
import { MONSTER_FX, MONSTER_SPAWN, MUTANT } from '../config/MonsterSettings';
import { MonsterContext, MonsterFeedback, Mutant, MutantState } from './Mutant';

export interface MonsterDebugFlags {
  showDetect: boolean;
  showAttack: boolean;
  showPaths: boolean;
}

export interface MonsterColliders {
  world: Phaser.Physics.Arcade.StaticGroup;
  staticTargets: Phaser.Physics.Arcade.StaticGroup;
  movable: Phaser.GameObjects.GameObject[];
  player: Phaser.Physics.Arcade.Sprite;
}

const STATES: MutantState[] = ['idle', 'wander', 'chase', 'windup', 'recover', 'stagger', 'dead'];
const STATE_COLOR: Record<MutantState, number> = {
  idle: 0x9aa0a6, wander: 0x6ad1ff, chase: 0xffb02e, windup: 0xff3b30, recover: 0xb36bff, stagger: 0xffffff, dead: 0x333333,
};

/** 시드 고정 난수 (mulberry32) */
function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 몬스터 생성·갱신·제거, 충돌 등록, 무리 간격, 공격 예고·HP 막대·디버그 표시.
 */
export class MonsterManager {
  readonly group: Phaser.Physics.Arcade.Group;
  readonly monsters: Mutant[] = [];
  /** 살아 있는 몬스터 목록이 바뀔 때마다 증가 (피격 대상 목록 갱신용) */
  version = 0;
  /** 성능 측정: 마지막 update 시간(ms) */
  lastUpdateMs = 0;
  totalSpawned = 0;
  totalRemoved = 0;
  private lastAlive = 0;
  /** 사망 드롭 이벤트 (v0.0.4). 개체당 정확히 한 번, 사망한 프레임의 몬스터 갱신 중 호출 */
  onDeath: ((m: Mutant) => void) | null = null;
  /** 발행한 드롭 이벤트 수 (검증용) */
  deathEvents = 0;
  /** 마지막 갱신의 플레이어 (새로 생성한 개체가 첫 갱신 전에 피격돼도 피격 인지 위치를 기록할 수 있게) */
  private lastPlayer: Hurtable | null = null;
  private readonly overlay: Phaser.GameObjects.Graphics;
  private readonly debugGfx: Phaser.GameObjects.Graphics;
  private rng: () => number;
  private readonly sepX: number[] = [];
  private readonly sepY: number[] = [];
  /** 몸(바디)이 실제로 겹친 이웃에서 멀어지는 방향 (정지 중 겹침 해소용) */
  private readonly pushX: number[] = [];
  private readonly pushY: number[] = [];
  private readonly buckets = new Map<number, number[]>();

  constructor(
    scene: Phaser.Scene,
    readonly nav: NavGrid,
    readonly paths: PathService,
    private readonly obstacles: StaticObstacles,
    private readonly fb: MonsterFeedback,
    colliders: MonsterColliders,
    /** 생성 위치에서 피해야 할 지점 (표적 등) */
    private readonly avoidPoints: () => Point[],
  ) {
    this.group = scene.physics.add.group();
    const physics = scene.physics.add;
    physics.collider(this.group, colliders.world);
    physics.collider(this.group, colliders.staticTargets);
    for (const m of colliders.movable) physics.collider(this.group, m);
    physics.collider(this.group, this.group);
    physics.collider(this.group, colliders.player);
    // 공격 예고는 바닥 위, 캐릭터 아래
    this.overlay = scene.add.graphics().setDepth(DEPTH.floor + 10);
    this.debugGfx = scene.add.graphics().setDepth(DEPTH.debugGraphics - 1);
    this.rng = makeRng(MONSTER_SPAWN.seed);
  }

  get aliveCount(): number {
    let n = 0;
    for (const m of this.monsters) if (m.alive) n++;
    return n;
  }

  /** 상태별 개수 (디버그 패널) */
  stateCounts(): Record<MutantState, number> {
    const c = Object.fromEntries(STATES.map((s) => [s, 0])) as Record<MutantState, number>;
    for (const m of this.monsters) c[m.state]++;
    return c;
  }

  /** 살아 있는 몬스터 (피격 대상) */
  hurtables(): Hurtable[] {
    return this.monsters.filter((m) => m.alive);
  }

  // ---------------------------------------------------------------- 생성 / 제거

  /** 전체 제거 후 count 마리를 시드 고정 위치에 배치 */
  reset(count: number, playerX: number, playerY: number): number {
    this.clear();
    this.rng = makeRng(MONSTER_SPAWN.seed);
    return this.spawnMany(count, playerX, playerY);
  }

  /** 이동 가능 타일 중 조건을 만족하는 곳에 count 마리 추가. 실제 생성 수 반환 */
  spawnMany(count: number, playerX: number, playerY: number): number {
    const tiles = this.nav.walkableTiles();
    // 시드 셔플
    for (let i = tiles.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
    }
    const avoid = this.avoidPoints();
    let made = 0;
    for (const t of tiles) {
      if (made >= count) break;
      const c = this.nav.tileCenter(t.x, t.y);
      if (Math.hypot(c.x - playerX, c.y - playerY) < MONSTER_SPAWN.minPlayerDist) continue;
      if (!this.isFree(c.x, c.y, avoid)) continue;
      this.add(c.x, c.y);
      made++;
    }
    return made;
  }

  /** (x,y) 근처 가장 가까운 빈 이동 가능 지점에 1마리. 플레이어와 겹치지 않게 */
  spawnNear(x: number, y: number, playerX: number, playerY: number): Mutant | null {
    const t = this.nav.tileOf(x, y);
    const avoid = this.avoidPoints();
    for (let r = 0; r <= 6; r++) {
      let best: Point | null = null;
      let bestD = Infinity;
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r || !this.nav.isWalkable(t.x + dx, t.y + dy)) continue;
          const c = this.nav.tileCenter(t.x + dx, t.y + dy);
          if (Math.hypot(c.x - playerX, c.y - playerY) < 32 || !this.isFree(c.x, c.y, avoid)) continue;
          const d = Math.hypot(c.x - x, c.y - y);
          if (d < bestD) {
            bestD = d;
            best = c;
          }
        }
      }
      if (best) return this.add(best.x, best.y);
    }
    return null;
  }

  private isFree(x: number, y: number, avoid: Point[]): boolean {
    for (const m of this.monsters) if (m.alive && Math.hypot(m.feetX - x, m.feetY - y) < MONSTER_SPAWN.minMonsterDist) return false;
    for (const a of avoid) if (Math.hypot(a.x - x, a.y - y) < MONSTER_SPAWN.minTargetDist) return false;
    return true;
  }

  private add(x: number, y: number): Mutant {
    const m = new Mutant(this.group, x, y, x, y, this.rng);
    m.playerRef = this.lastPlayer;
    this.monsters.push(m);
    this.totalSpawned++;
    this.version++;
    return m;
  }

  /** 전체 제거 (대기 중인 경로 요청 포함) */
  clear(): void {
    for (const m of this.monsters) m.destroy(this.group);
    this.totalRemoved += this.monsters.length;
    this.monsters.length = 0;
    this.paths.clear();
    this.overlay.clear();
    this.debugGfx.clear();
    this.version++;
  }

  destroy(): void {
    this.clear();
    this.overlay.destroy();
    this.debugGfx.destroy();
  }

  // ---------------------------------------------------------------- 갱신

  update(ctx: Omit<MonsterContext, 'nav' | 'paths' | 'obstacles' | 'fb'>, debug: MonsterDebugFlags | null): void {
    const t0 = performance.now();
    const full: MonsterContext = { ...ctx, nav: this.nav, paths: this.paths, obstacles: this.obstacles, fb: this.fb };
    this.lastPlayer = ctx.player;
    this.computeSeparation();
    let changed = false;
    for (let i = 0; i < this.monsters.length; i++) {
      const m = this.monsters[i];
      const wasAlive = m.alive;
      m.update(full, this.sepX[i] ?? 0, this.sepY[i] ?? 0, this.pushX[i] ?? 0, this.pushY[i] ?? 0);
      if (wasAlive !== m.alive) changed = true;
      // 사망 드롭: 사망 처리(1회)를 확인한 뒤 개체 플래그로 한 번만 발행 (사망 연출·제거 타이밍은 그대로)
      if (!m.alive && !m.lootDropped) {
        m.lootDropped = true;
        this.deathEvents++;
        this.onDeath?.(m);
      }
    }
    // 사망 연출이 끝난 개체 제거
    for (let i = this.monsters.length - 1; i >= 0; i--) {
      const m = this.monsters[i];
      if (m.removable) {
        m.destroy(this.group);
        this.monsters.splice(i, 1);
        this.totalRemoved++;
        changed = true;
      }
    }
    // 이번 프레임 이전(투사체·근접 처리 중)에 사망한 개체도 반영: 생존 수가 바뀌면 피격 대상 목록 갱신
    const alive = this.aliveCount;
    if (alive !== this.lastAlive) changed = true;
    this.lastAlive = alive;
    if (changed) this.version++;
    this.paths.update();
    this.drawOverlay();
    this.drawDebug(debug, ctx.player);
    this.lastUpdateMs = performance.now() - t0;
  }

  /** 피해 처리 중 사망한 개체 반영이 필요할 때 (같은 프레임에 피격 대상 목록 갱신) */
  markChanged(): void {
    this.version++;
  }

  /** 가까운 몬스터끼리 서로 밀어내는 방향 (공간 해시로 O(n)) */
  private computeSeparation(): void {
    const R = MUTANT.separationRadius;
    const cell = R;
    const b = this.buckets;
    for (const list of b.values()) list.length = 0;
    const ms = this.monsters;
    const key = (cx: number, cy: number) => cx * 4096 + cy;
    for (let i = 0; i < ms.length; i++) {
      this.sepX[i] = 0;
      this.sepY[i] = 0;
      this.pushX[i] = 0;
      this.pushY[i] = 0;
      if (!ms[i].alive) continue;
      const k = key(Math.floor(ms[i].feetX / cell), Math.floor(ms[i].feetY / cell));
      let list = b.get(k);
      if (!list) b.set(k, (list = []));
      list.push(i);
    }
    this.sepX.length = ms.length;
    this.sepY.length = ms.length;
    this.pushX.length = ms.length;
    this.pushY.length = ms.length;
    const bw = MUTANT.body.width;
    const bh = MUTANT.body.height;
    for (let i = 0; i < ms.length; i++) {
      const a = ms[i];
      if (!a.alive) continue;
      const cx = Math.floor(a.feetX / cell);
      const cy = Math.floor(a.feetY / cell);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const list = b.get(key(cx + dx, cy + dy));
          if (!list) continue;
          for (const j of list) {
            if (j <= i) continue;
            const o = ms[j];
            let ddx = a.feetX - o.feetX;
            let ddy = a.feetY - o.feetY;
            let d = Math.hypot(ddx, ddy);
            if (d >= R) continue;
            if (d < 1e-3) {
              // 완전히 겹치면 인덱스로 방향을 정한다 (결정적)
              ddx = ((i * 7919 + j) % 2) * 2 - 1;
              ddy = 0;
              d = 1;
            }
            const w = (R - d) / R / d;
            this.sepX[i] += ddx * w;
            this.sepY[i] += ddy * w;
            this.sepX[j] -= ddx * w;
            this.sepY[j] -= ddy * w;
            if (Math.abs(ddx) < bw && Math.abs(ddy) < bh) {
              // 방향 × 겹친 깊이 (두 축 중 작은 침투량, px) → 크기가 겹침 깊이를 나타낸다
              const depth = Math.max(0.5, Math.min(bw - Math.abs(ddx), bh - Math.abs(ddy)));
              this.pushX[i] += (ddx / d) * depth;
              this.pushY[i] += (ddy / d) * depth;
              this.pushX[j] -= (ddx / d) * depth;
              this.pushY[j] -= (ddy / d) * depth;
            }
          }
        }
      }
    }
  }

  // ---------------------------------------------------------------- 표시

  private drawOverlay(): void {
    const g = this.overlay;
    g.clear();
    const half = Phaser.Math.DegToRad(MUTANT.attackArcDeg) / 2;
    const R = MUTANT.attackRange;
    const col = MONSTER_FX.telegraphColor;
    const [a0, a1] = MONSTER_FX.telegraphFillAlpha;
    for (const m of this.monsters) {
      // 공격 예고: 실제 판정과 같은 부채꼴 (준비 시작 시 고정한 원점·방향, 반경 = 공격 사거리).
      // 판정은 플레이어 발 중심점이 이 영역 안일 때 → 예고 경계 = 피해 경계
      if (m.state === 'windup') {
        const p = m.windupProgress;
        const ox = m.attackX;
        const oy = m.attackY;
        g.fillStyle(col, a0 + (a1 - a0) * p);
        g.slice(ox, oy, R, m.attackAngle - half, m.attackAngle + half, false);
        g.fillPath();
        // 진행 표시: 안쪽에서 바깥으로 차오름
        g.fillStyle(col, 0.35);
        g.slice(ox, oy, R * p, m.attackAngle - half, m.attackAngle + half, false);
        g.fillPath();
        g.lineStyle(1, col, MONSTER_FX.telegraphLineAlpha);
        g.slice(ox, oy, R, m.attackAngle - half, m.attackAngle + half, false);
        g.strokePath();
      } else if (m.strikeFlash > 0 && m.lastAttack) {
        const k = m.strikeFlash / MONSTER_FX.strikeFlashSec;
        g.fillStyle(0xffffff, 0.45 * k);
        g.slice(m.lastAttack.x, m.lastAttack.y, R, m.lastAttack.angle - half, m.lastAttack.angle + half, false);
        g.fillPath();
      }
    }
    // HP 막대: 피해를 입은 살아 있는 개체 (머리 위)
    const w = MONSTER_FX.hpBarWidth;
    for (const m of this.monsters) {
      if (!m.alive || m.hp >= m.maxHp) continue;
      const x = Math.round(m.feetX - w / 2);
      const y = Math.round(m.feetY + MUTANT.hurtbox.top - 7);
      g.fillStyle(0x1a1420, 0.85).fillRect(x - 1, y - 1, w + 2, 5);
      g.fillStyle(MONSTER_FX.hpBarColor, 1).fillRect(x, y, Math.max(1, Math.round((w * m.hp) / m.maxHp)), 3);
    }
  }

  private drawDebug(flags: MonsterDebugFlags | null, player: Hurtable): void {
    const g = this.debugGfx;
    g.clear();
    if (!flags || (!flags.showDetect && !flags.showAttack && !flags.showPaths)) return;
    const half = Phaser.Math.DegToRad(MUTANT.attackArcDeg) / 2;
    for (const m of this.monsters) {
      if (!m.alive) continue;
      const col = STATE_COLOR[m.state];
      g.fillStyle(col, 1).fillRect(Math.round(m.feetX) - 2, Math.round(m.feetY + MUTANT.hurtbox.top - 4), 4, 4);
      if (flags.showDetect) {
        g.lineStyle(1, 0x6ad1ff, 0.35).strokeCircle(m.feetX, m.feetY, MUTANT.detectRange);
        if (m.state === 'chase' || m.state === 'windup' || m.state === 'recover') {
          g.lineStyle(1, 0xffb02e, 0.25).strokeCircle(m.feetX, m.feetY, MUTANT.leashRange);
          g.lineStyle(1, m.visible ? 0x5bff7a : 0xff5a5a, 0.6).lineBetween(m.feetX, m.feetY, player.feetX, player.feetY);
        }
      }
      if (flags.showAttack) {
        // 공격 사거리 원 + (준비 중이면) 고정된 판정 부채꼴 외곽선
        g.lineStyle(1, 0xff3b30, 0.5).strokeCircle(m.feetX, m.feetY, MUTANT.attackRange);
        if (m.state === 'windup') {
          g.lineStyle(2, 0xffffff, 0.9);
          g.slice(m.attackX, m.attackY, MUTANT.attackRange, m.attackAngle - half, m.attackAngle + half, false);
          g.strokePath();
        }
        g.lineStyle(1, 0xffffff, 0.4).strokeCircle(m.feetX, m.feetY, m.bodyRadius);
      }
      if (flags.showPaths) {
        if (m.path.length > 0) {
          g.lineStyle(1, 0x5bff7a, 0.8);
          g.beginPath();
          g.moveTo(m.feetX, m.feetY);
          for (let i = m.pathIndex; i < m.path.length; i++) g.lineTo(m.path[i].x, m.path[i].y);
          g.strokePath();
          for (let i = m.pathIndex; i < m.path.length; i++) g.fillStyle(0x5bff7a, 1).fillRect(m.path[i].x - 1, m.path[i].y - 1, 3, 3);
        } else if (m.moveGoal) {
          g.lineStyle(1, 0x5bff7a, 0.5).lineBetween(m.feetX, m.feetY, m.moveGoal.x, m.moveGoal.y);
        }
      }
    }
  }
}
