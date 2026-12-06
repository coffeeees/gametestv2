import Phaser from 'phaser';
import { TextureKeys } from '../assets/AssetKeys';
import { MUTANT_FRAME } from '../assets/placeholders/drawMonster';
import { pointInFan, Rect } from '../combat/Geometry';
import { allocHurtId, DamageResult, Faction, Hurtable } from '../combat/Hurtable';
import { StaticObstacles } from '../combat/StaticObstacles';
import { MONSTER_FX, MUTANT, PATHFINDING } from '../config/MonsterSettings';
import { NavGrid, PathResult, Point } from '../ai/NavGrid';
import { PathRequester, PathService } from '../ai/PathService';

export type MutantState = 'idle' | 'wander' | 'chase' | 'windup' | 'recover' | 'stagger' | 'dead';

/** 몬스터 행동 → 연출 */
export interface MonsterFeedback {
  monsterWindup(m: Mutant): void;
  monsterStrike(m: Mutant, hit: boolean, applied: number): void;
  monsterDeath(m: Mutant): void;
}

/** 매 프레임 몬스터에 전달하는 공유 정보 */
export interface MonsterContext {
  dt: number;
  player: Hurtable;
  playerAlive: boolean;
  aiEnabled: boolean;
  nav: NavGrid;
  paths: PathService;
  obstacles: StaticObstacles;
  fb: MonsterFeedback;
}

export interface MonsterAttackRecord {
  x: number;
  y: number;
  angle: number;
  hit: boolean;
  applied: number;
  /** 발동 후 경과 (디버그 표시용) */
  age: number;
}

const HALF_ARC = Phaser.Math.DegToRad(MUTANT.attackArcDeg) / 2;

/**
 * 변이체: 인간형 근접 몬스터. 상태 머신으로 동작한다.
 *
 * 상태와 전환 (타이머는 상태 진입 시 setState() 에서 모두 초기화 → 이전 상태 타이머가 남지 않음)
 *  - idle    : 정지·대기. 탐지(거리 ≤ 탐지 범위 + 시야) → chase. 대기 시간 끝 → wander
 *  - wander  : 생성 위치 주변 이동 가능 타일로 이동. 도착/경로 없음/막힘 → idle. 탐지 → chase
 *  - chase   : 플레이어(보이면) 또는 마지막 확인 위치로 이동. 공격 사거리 + 시야 → windup
 *              추적 제한 거리 초과 또는 시야 상실 지속(loseTargetSec) → wander(복귀)
 *  - windup  : 정지, 공격 원점(발 위치)·방향 고정, 예고 표시. 밀리지 않음(pushable false). 시간 끝 → 판정 1회 → recover
 *  - recover : 정지, 공격 금지. 시간 끝 → 보이면 chase, 아니면 idle
 *  - stagger : 경직(피격) 또는 넉백 이동. 끝 → 교전 중이었으면 chase, 아니면 idle
 *  - dead    : AI·공격·충돌 비활성. 사망 연출 후 제거
 * AI OFF / 플레이어 사망: 예약 공격(windup) 취소, 넉백 이동도 즉시 멈추고 → idle 정지
 */
export class Mutant implements Hurtable, PathRequester {
  readonly hurtId = allocHurtId();
  readonly faction: Faction = 'enemy';
  readonly bodyRadius = MUTANT.bodyRadius;
  readonly sprite: Phaser.Physics.Arcade.Sprite;
  readonly maxHp = MUTANT.hp;
  hp: number = MUTANT.hp;
  state: MutantState = 'idle';
  /** 현재 상태 경과 시간 */
  stateTime = 0;
  /** 공격 준비 시 고정한 방향 */
  attackAngle = 0;
  /** 공격 준비 시작 순간 고정한 공격 원점 (발 위치). 예고와 판정이 같은 원점을 쓴다 (v0.0.4) */
  attackX = 0;
  attackY = 0;
  /** 공격 준비 진행 (0~1) */
  windupProgress = 0;
  /** 마지막 공격 (판정 기록) */
  lastAttack: MonsterAttackRecord | null = null;
  attackCount = 0;
  hitCount = 0;
  deathCount = 0;
  /** 시야로 마지막으로 확인한 플레이어 위치 */
  lastSeen: Point | null = null;
  /** 이번 감지 결과 */
  visible = false;
  /** 현재 따라가는 경로 (디버그 표시) */
  path: Point[] = [];
  pathIndex = 0;
  /** 이동 목표 (디버그 표시) */
  moveGoal: Point | null = null;
  pathPending = false;
  /** 사망 연출 끝 → 제거 대상 */
  removable = false;
  /** 드롭 이벤트를 이미 발행했는지 (사망 1회당 1번, v0.0.4) */
  lootDropped = false;

  // ---- 상태별 타이머 (setState 가 모두 초기화)
  private idleLeft = 0;
  private windupLeft = 0;
  private recoverLeft = 0;
  private staggerLeft = 0;
  private deadTime = 0;
  // ---- 상태와 무관한 타이머
  private senseLeft: number;
  private repathLeft: number;
  private pathFailLeft = 0;
  private stunCooldown = 0;
  private lostTime = 0;
  private flashLeft = 0;
  private strikeFlashLeft = 0;
  private stuckLeft: number = PATHFINDING.stuckSec;
  private stuckRefX = 0;
  private stuckRefY = 0;
  private kbVX = 0;
  private kbVY = 0;
  /** 경직 후 추적으로 돌아갈지 */
  private engaged = false;
  private alertPending = false;
  private wanderGoal: Point | null = null;
  private directClear = false;
  /** 마지막 감지 시점(시야 확인 시점)의 플레이어 위치. 감지 사이 프레임에 현재 위치를 몰래 읽지 않는다 */
  private seenX = 0;
  private seenY = 0;
  /** 피격으로 인지한 플레이어 위치 (피격 순간에 기록, 경직이 끝난 뒤 추적 목표로 사용) */
  private alertX = 0;
  private alertY = 0;
  /** 피격 순간 위치를 읽기 위한 플레이어 참조 (생성 시 관리자가 넣고, update 에서 갱신) */
  playerRef: Hurtable | null = null;
  private animTime = 0;

  constructor(
    group: Phaser.Physics.Arcade.Group,
    x: number,
    y: number,
    readonly homeX: number,
    readonly homeY: number,
    private readonly rng: () => number,
  ) {
    this.sprite = group.create(x, y, TextureKeys.mutant, 0) as Phaser.Physics.Arcade.Sprite;
    this.sprite.setOrigin(0.5, MUTANT_FRAME.footY / MUTANT_FRAME.height);
    const body = this.body;
    body.setSize(MUTANT.body.width, MUTANT.body.height);
    body.setOffset((MUTANT_FRAME.width - MUTANT.body.width) / 2, MUTANT_FRAME.footY - MUTANT.body.height);
    body.setCollideWorldBounds(true);
    body.pushable = true;
    // 위치를 바디 기준으로 다시 맞춘다 (setSize 후 원점 정렬)
    body.reset(x, y);
    // 감지·경로 갱신 시점을 개체별로 흩어 한 프레임에 몰리지 않게 한다
    this.senseLeft = rng() * MUTANT.senseIntervalSec;
    this.repathLeft = rng() * PATHFINDING.repathSec;
    this.enterIdle();
    this.syncVisual();
  }

  get body(): Phaser.Physics.Arcade.Body {
    return this.sprite.body as Phaser.Physics.Arcade.Body;
  }

  get feetX(): number {
    return this.sprite.x;
  }
  get feetY(): number {
    return this.sprite.y;
  }
  get alive(): boolean {
    return this.state !== 'dead';
  }
  /** PathRequester */
  get active(): boolean {
    return this.alive && !this.removable;
  }
  get strikeFlash(): number {
    return this.strikeFlashLeft;
  }

  // ---------------------------------------------------------------- Hurtable

  isHittable(): boolean {
    return this.alive;
  }

  getHurtRect(out: Rect): Rect {
    const h = MUTANT.hurtbox;
    out.x = this.feetX + h.left;
    out.y = this.feetY + h.top;
    out.width = h.right - h.left;
    out.height = h.bottom - h.top;
    return out;
  }

  applyDamage(amount: number): DamageResult {
    if (!this.alive || amount <= 0) return { applied: 0, killed: false };
    const applied = Math.min(this.hp, amount);
    this.hp -= applied;
    this.flashLeft = MONSTER_FX.hitFlashSec;
    this.hitCount++;
    if (this.hp <= 0) {
      this.die();
      return { applied, killed: true };
    }
    if (this.state === 'idle' || this.state === 'wander') this.raiseAlert();
    // 일반 피격 경직: 짧게, 최소 간격을 두고, 공격 준비 중에는 설정에 따라
    const canStun = this.stunCooldown <= 0 && this.state !== 'stagger' && (this.state !== 'windup' || MUTANT.hitCancelsWindup);
    if (canStun) {
      this.stunCooldown = MUTANT.hitStunCooldownSec;
      this.enterStagger(MUTANT.hitStunSec, 0, 0);
    }
    return { applied, killed: false };
  }

  /** 근접(V) 넉백: 항상 공격 준비를 취소하고 밀려난다. 벽·다른 개체는 Arcade 충돌로 통과하지 않음 */
  applyKnockback(dirX: number, dirY: number, speed: number): void {
    if (!this.alive) return;
    if (this.state === 'idle' || this.state === 'wander') this.raiseAlert();
    this.enterStagger(MUTANT.knockbackStaggerSec, dirX * speed, dirY * speed);
  }

  /**
   * 피격 인지: 피격 **순간**의 플레이어 위치를 기록한다. 이후 위치는 정상 감지(시야)로만 갱신
   * (경직이 끝날 때 현재 위치를 읽으면 그 사이 벽 뒤로 이동한 위치를 알게 된다 — v0.0.3 검수 지적)
   */
  private raiseAlert(): void {
    if (!MUTANT.aggroOnHit || !this.playerRef) return;
    this.alertPending = true;
    this.alertX = this.playerRef.feetX;
    this.alertY = this.playerRef.feetY;
  }

  // ---------------------------------------------------------------- PathRequester

  pathStart(): Point {
    return { x: this.feetX, y: this.feetY };
  }

  pathGoal(): Point | null {
    if (this.state === 'chase') return this.lastSeen;
    if (this.state === 'wander') return this.wanderGoal;
    return null;
  }

  onPath(res: PathResult | null): void {
    if (!res || res.points.length === 0) {
      this.path = [];
      this.pathIndex = 0;
      this.pathFailLeft = PATHFINDING.failRetrySec;
      // 배회 목적지로 가는 길이 없으면 대기로 (무한 탐색하지 않음)
      if (this.state === 'wander') this.enterIdle();
      return;
    }
    this.path = res.points;
    this.pathIndex = 0;
  }

  // ---------------------------------------------------------------- 상태 전환

  /** 상태 변경. 모든 상태 타이머를 초기화해 이전 상태의 타이머가 남지 않게 한다 */
  private setState(s: MutantState): void {
    this.state = s;
    this.stateTime = 0;
    this.idleLeft = 0;
    this.windupLeft = 0;
    this.recoverLeft = 0;
    this.staggerLeft = 0;
    this.windupProgress = 0;
    // 공격 준비 중에만 다른 개체·플레이어에게 밀리지 않는다 (예고 위치 고정)
    if (this.sprite) this.body.pushable = s !== 'windup';
    this.path = [];
    this.pathIndex = 0;
    this.moveGoal = null;
    this.resetStuck();
  }

  private enterIdle(): void {
    this.setState('idle');
    this.engaged = false;
    const [a, b] = MUTANT.idleSec;
    this.idleLeft = a + (b - a) * this.rng();
  }

  private enterWander(): void {
    // 생성 위치 주변의 이동 가능 타일 (몇 번 시도)
    this.setState('wander');
    this.engaged = false;
    this.wanderGoal = null;
  }

  private enterChase(): void {
    this.setState('chase');
    this.engaged = true;
    this.lostTime = 0;
    this.repathLeft = 0;
  }

  private enterWindup(angle: number, fb: MonsterFeedback): void {
    this.setState('windup');
    this.engaged = true;
    this.attackAngle = angle;
    this.attackX = this.feetX;
    this.attackY = this.feetY;
    this.body.setVelocity(0, 0);
    this.windupLeft = MUTANT.windupSec;
    fb.monsterWindup(this);
  }

  private enterRecover(): void {
    this.setState('recover');
    this.recoverLeft = MUTANT.recoverSec;
  }

  private enterStagger(sec: number, vx: number, vy: number): void {
    const wasEngaged = this.engaged || this.state === 'chase' || this.state === 'windup' || this.state === 'recover';
    this.setState('stagger');
    this.engaged = wasEngaged;
    this.staggerLeft = sec;
    this.kbVX = vx;
    this.kbVY = vy;
  }

  private die(): void {
    if (this.state === 'dead') return; // 정확히 한 번
    this.setState('dead');
    this.deathCount++;
    this.engaged = false;
    this.alertPending = false;
    this.lastSeen = null;
    this.kbVX = this.kbVY = 0;
    const body = this.body;
    body.setVelocity(0, 0);
    body.enable = false;
    this.sprite.setTexture(TextureKeys.mutantDead).clearTint();
    this.deadTime = 0;
    this.pendingDeathFx = true;
  }

  /** 사망 연출은 다음 update 에서 (피해 처리 중 호출 순서와 무관하게 한 번) */
  private pendingDeathFx = false;

  /** 외부 정지 (AI OFF·플레이어 사망): 예약 공격 취소 */
  private haltForExternal(): void {
    this.kbVX = this.kbVY = 0;
    if (this.state === 'idle') return;
    // 넉백 이동 중이어도 즉시 정지 (지시서 7·9절: 추적·이동·공격 정지)
    this.enterIdle();
  }

  // ---------------------------------------------------------------- 갱신 (물리 이후, 다음 물리 스텝용 속도 설정)

  update(ctx: MonsterContext, sepX: number, sepY: number, pushX = 0, pushY = 0): void {
    const dt = ctx.dt;
    this.stateTime += dt;
    if (this.flashLeft > 0) this.flashLeft -= dt;
    if (this.strikeFlashLeft > 0) this.strikeFlashLeft -= dt;
    if (this.lastAttack) this.lastAttack.age += dt;

    if (this.state === 'dead') {
      if (this.pendingDeathFx) {
        this.pendingDeathFx = false;
        ctx.fb.monsterDeath(this);
      }
      this.deadTime += dt;
      const a = 1 - Math.max(0, (this.deadTime - MUTANT.deathFadeSec * 0.4) / (MUTANT.deathFadeSec * 0.6));
      this.sprite.setAlpha(Math.max(0, a));
      if (this.deadTime >= MUTANT.deathFadeSec) this.removable = true;
      this.syncVisual();
      return;
    }

    if (this.stunCooldown > 0) this.stunCooldown -= dt;
    this.playerRef = ctx.player;
    const px = ctx.player.feetX;
    const py = ctx.player.feetY;
    const dist = Math.hypot(px - this.feetX, py - this.feetY);

    // ---- AI 정지 조건 (AI OFF·플레이어 사망): 넉백 이동 포함 즉시 정지, 예약 공격 취소
    if (!ctx.aiEnabled || !ctx.playerAlive) {
      this.haltForExternal();
      this.alertPending = false;
      this.body.setVelocity(0, 0);
      this.syncVisual(dt);
      return;
    }

    // ---- 경직 (피격 경직 / 넉백 이동)
    if (this.state === 'stagger') {
      const sp = Math.hypot(this.kbVX, this.kbVY);
      if (sp > 0) {
        const ns = Math.max(0, sp - MUTANT.knockbackDecel * dt);
        this.kbVX *= ns / sp;
        this.kbVY *= ns / sp;
      }
      this.body.setVelocity(this.kbVX, this.kbVY);
      this.staggerLeft -= dt;
      if (this.staggerLeft <= 0) {
        this.kbVX = this.kbVY = 0;
        this.body.setVelocity(0, 0);
        // 목표: 피격 인지 위치 > 마지막으로 본 위치. 둘 다 없으면 대기 (현재 위치를 몰래 읽지 않음)
        const goal = this.alertPending ? { x: this.alertX, y: this.alertY } : this.lastSeen;
        const resume = (this.engaged || this.alertPending) && goal !== null;
        if (resume) {
          this.lastSeen = goal;
          this.alertPending = false;
          this.enterChase();
        } else {
          this.alertPending = false;
          this.enterIdle();
        }
      }
      this.syncVisual(dt);
      return;
    }

    // ---- 감지 (분산된 간격)
    this.senseLeft -= dt;
    if (this.senseLeft <= 0) {
      this.senseLeft += MUTANT.senseIntervalSec;
      if (this.senseLeft <= 0) this.senseLeft = MUTANT.senseIntervalSec;
      const range = this.engaged ? MUTANT.leashRange : MUTANT.detectRange;
      // 대시 무적 중에도 보이기는 한다 (피해 판정만 무시)
      this.visible = dist <= range && ctx.obstacles.hasLineOfSight(this.feetX, this.feetY, px, py);
      if (this.visible) {
        this.seenX = px;
        this.seenY = py;
      }
      const goal = this.visible ? { x: px, y: py } : this.lastSeen;
      this.directClear = !!goal && ctx.nav.clearLine(this.feetX, this.feetY, goal.x, goal.y);
    }
    if (this.alertPending) {
      this.alertPending = false;
      this.lastSeen = { x: this.alertX, y: this.alertY };
      this.enterChase();
    }

    let vx = 0;
    let vy = 0;
    switch (this.state) {
      case 'idle': {
        if (this.visible && dist <= MUTANT.detectRange) {
          this.lastSeen = { x: this.seenX, y: this.seenY };
          this.enterChase();
          break;
        }
        this.idleLeft -= dt;
        if (this.idleLeft <= 0) this.enterWander();
        break;
      }
      case 'wander': {
        if (this.visible && dist <= MUTANT.detectRange) {
          this.lastSeen = { x: this.seenX, y: this.seenY };
          this.enterChase();
          break;
        }
        if (!this.wanderGoal) {
          this.wanderGoal = this.pickWanderGoal(ctx.nav);
          if (!this.wanderGoal) {
            this.enterIdle();
            break;
          }
          ctx.paths.request(this);
        }
        this.moveGoal = this.wanderGoal;
        const reached = Math.hypot(this.wanderGoal.x - this.feetX, this.wanderGoal.y - this.feetY) <= PATHFINDING.waypointReach;
        if (reached) {
          this.enterIdle();
          break;
        }
        if (this.path.length > 0) {
          [vx, vy] = this.followPath(MUTANT.moveSpeed * MUTANT.wanderSpeedScale);
        }
        if (this.checkStuck(dt)) this.enterIdle();
        break;
      }
      case 'chase': {
        if (this.visible) {
          this.lastSeen = { x: this.seenX, y: this.seenY };
          this.lostTime = 0;
        } else {
          this.lostTime += dt;
        }
        if (dist > MUTANT.leashRange || this.lostTime >= MUTANT.loseTargetSec) {
          this.enterWander();
          break;
        }
        if (
          this.visible &&
          dist <= MUTANT.attackRange &&
          Math.hypot(pushX, pushY) <= MUTANT.windupMaxOverlap &&
          ctx.obstacles.hasLineOfSight(this.feetX, this.feetY, px, py)
        ) {
          this.enterWindup(Math.atan2(py - this.feetY, px - this.feetX), ctx.fb);
          break;
        }
        const goal = this.lastSeen;
        if (!goal) {
          this.enterIdle();
          break;
        }
        this.moveGoal = goal;
        const gd = Math.hypot(goal.x - this.feetX, goal.y - this.feetY);
        const stopDist = this.visible ? MUTANT.attackRange * 0.75 : PATHFINDING.waypointReach;
        if (gd <= stopDist) break; // 도착 (보이지 않으면 상실 시간이 쌓여 포기)
        if (this.directClear) {
          this.path = [];
          vx = ((goal.x - this.feetX) / gd) * MUTANT.moveSpeed;
          vy = ((goal.y - this.feetY) / gd) * MUTANT.moveSpeed;
        } else {
          this.repathLeft -= dt;
          if (this.pathFailLeft > 0) this.pathFailLeft -= dt;
          if ((this.repathLeft <= 0 || this.path.length === 0) && this.pathFailLeft <= 0) {
            this.repathLeft = PATHFINDING.repathSec;
            ctx.paths.request(this);
          }
          if (this.path.length > 0) [vx, vy] = this.followPath(MUTANT.moveSpeed);
        }
        if (this.checkStuck(dt)) {
          this.path = [];
          this.repathLeft = 0;
          this.directClear = false;
        }
        break;
      }
      case 'windup': {
        this.windupLeft -= dt;
        this.windupProgress = Math.min(1, 1 - this.windupLeft / MUTANT.windupSec);
        if (this.windupLeft <= 0) {
          this.strike(ctx);
          this.enterRecover();
        }
        break;
      }
      case 'recover': {
        this.recoverLeft -= dt;
        if (this.recoverLeft <= 0) {
          if (this.visible && dist <= MUTANT.leashRange) {
            this.lastSeen = { x: this.seenX, y: this.seenY };
            this.enterChase();
          } else {
            this.enterIdle();
          }
        }
        break;
      }
    }

    // 무리 간격 유지 (이동 중일 때만)
    if ((vx !== 0 || vy !== 0) && (sepX !== 0 || sepY !== 0)) {
      const max = Math.hypot(vx, vy);
      vx += sepX * MUTANT.moveSpeed * MUTANT.separationWeight;
      vy += sepY * MUTANT.moveSpeed * MUTANT.separationWeight;
      const l = Math.hypot(vx, vy);
      if (l > max) {
        vx = (vx / l) * max;
        vy = (vy / l) * max;
      }
    }
    // 몸이 다른 개체와 실제로 겹쳐 있으면 (이동·정지 상태와 무관하게) 겹침을 푼다.
    // Arcade 충돌은 깊이 겹친 바디(겹침 > 바이어스)를 분리하지 못하므로 속도로 해소한다:
    //  ① 겹친 이웃 쪽으로 파고드는 속도 성분 제거 ② 떨어지는 방향으로 overlapPushSpeed 추가
    // 벽은 Arcade 충돌로 그대로 막히므로 위치를 직접 옮기지 않는다
    let pushing = false;
    if ((pushX !== 0 || pushY !== 0) && this.state !== 'windup') {
      const l = Math.hypot(pushX, pushY);
      const nx = pushX / l;
      const ny = pushY / l;
      const into = vx * nx + vy * ny;
      if (into < 0) {
        vx -= into * nx;
        vy -= into * ny;
      }
      pushing = vx === 0 && vy === 0;
      const ps = Math.min(MUTANT.overlapPushMax, MUTANT.overlapPushSpeed + l * MUTANT.overlapPushPerPx);
      vx += nx * ps;
      vy += ny * ps;
    }
    this.body.setVelocity(vx, vy);
    if (vx !== 0 && !pushing) this.sprite.setFlipX(vx < 0);
    this.syncVisual(dt);
  }

  private strike(ctx: MonsterContext): void {
    const p = ctx.player;
    // 준비 시작 시 고정한 원점 = 예고 부채꼴 원점
    const fx = this.attackX;
    const fy = this.attackY;
    let hit = false;
    let applied = 0;
    // 판정 시점의 플레이어 **발 중심점**이 예고 부채꼴(고정 원점·방향, 반경 attackRange) 안일 때만 적중.
    // 몸 반경을 더하지 않는다 → 화면의 예고 경계 = 실제 피해 경계 (v0.0.4 검수: 반경 차이 9px 제거)
    // 장애물 너머 불가, 대시 무적이면 판정 대상 아님
    if (
      ctx.playerAlive &&
      p.isHittable() &&
      pointInFan(fx, fy, this.attackAngle, HALF_ARC, MUTANT.attackRange, p.feetX, p.feetY) &&
      ctx.obstacles.hasLineOfSight(fx, fy, p.feetX, p.feetY)
    ) {
      hit = true;
      const res = p.applyDamage(MUTANT.damage, Math.cos(this.attackAngle), Math.sin(this.attackAngle));
      applied = res.applied;
      // 플레이어가 이 판정으로 사망하면 같은 프레임에 뒤이어 갱신되는 몬스터도 즉시 정지 (공유 컨텍스트 갱신)
      if (res.killed) ctx.playerAlive = false;
    }
    this.attackCount++;
    this.lastAttack = { x: fx, y: fy, angle: this.attackAngle, hit, applied, age: 0 };
    this.strikeFlashLeft = MONSTER_FX.strikeFlashSec;
    ctx.fb.monsterStrike(this, hit, applied);
  }

  private followPath(speed: number): [number, number] {
    while (this.pathIndex < this.path.length) {
      const wp = this.path[this.pathIndex];
      const d = Math.hypot(wp.x - this.feetX, wp.y - this.feetY);
      if (d > PATHFINDING.waypointReach) return [((wp.x - this.feetX) / d) * speed, ((wp.y - this.feetY) / d) * speed];
      this.pathIndex++;
    }
    return [0, 0];
  }

  private pickWanderGoal(nav: NavGrid): Point | null {
    const home = nav.tileOf(this.homeX, this.homeY);
    const r = MUTANT.wanderRadiusTiles;
    for (let i = 0; i < 8; i++) {
      const tx = home.x + Math.round((this.rng() * 2 - 1) * r);
      const ty = home.y + Math.round((this.rng() * 2 - 1) * r);
      if (nav.isWalkable(tx, ty)) return nav.tileCenter(tx, ty);
    }
    return null;
  }

  private resetStuck(): void {
    this.stuckLeft = PATHFINDING.stuckSec;
    this.stuckRefX = this.sprite ? this.feetX : 0;
    this.stuckRefY = this.sprite ? this.feetY : 0;
  }

  /** 이동하려는데 stuckSec 동안 거의 못 움직였으면 true */
  private checkStuck(dt: number): boolean {
    this.stuckLeft -= dt;
    if (this.stuckLeft > 0) return false;
    const moved = Math.hypot(this.feetX - this.stuckRefX, this.feetY - this.stuckRefY);
    this.resetStuck();
    return moved < PATHFINDING.stuckDist;
  }

  private syncVisual(dt = 0): void {
    const s = this.sprite;
    s.setDepth(s.y);
    if (this.state === 'dead') return;
    // 실제 프레임 시간으로 진행 (30fps 에서 걷기 애니가 절반 속도가 되지 않게, v0.0.4)
    this.animTime += dt;
    if (this.state === 'windup') {
      s.setFrame(3);
      s.setFlipX(Math.cos(this.attackAngle) < 0);
    } else if (this.body.velocity.lengthSq() > 1 && this.state !== 'stagger') {
      s.setFrame(1 + (Math.floor(this.animTime * 8) % 2));
    } else {
      s.setFrame(0);
    }
    if (this.flashLeft > 0) s.setTintFill(0xffffff);
    else s.clearTint();
  }

  /** 제거 (풀링 없음: 수량 변경 빈도가 낮음) */
  destroy(group: Phaser.Physics.Arcade.Group): void {
    this.removable = true;
    this.path = [];
    // 장면 종료 중에는 물리 그룹이 먼저 파괴될 수 있다 (children 없음) → 스프라이트만 파괴
    if (group.children) group.remove(this.sprite, true, true);
    else this.sprite.destroy();
  }
}
