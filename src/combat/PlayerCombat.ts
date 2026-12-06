import Phaser from 'phaser';
import { PLAYER, WEAPON } from '../config/GameSettings';
import { DASH, MELEE, PISTOL, PROJECTILE, SPRINT } from '../config/CombatSettings';
import { InputController } from '../input/InputController';
import { Player } from '../entities/Player';
import { circleInFan } from './Geometry';
import { Hurtable } from './Hurtable';
import { Pistol } from './Pistol';
import { PlayerStats } from './PlayerStats';
import { ProjectileSystem } from './ProjectileSystem';
import { StaticObstacles } from './StaticObstacles';

export type MoveState = 'idle' | 'walk' | 'sprint' | 'dash' | 'failed';

export interface MeleeHit {
  target: Hurtable;
  applied: number;
  killed: boolean;
  dirX: number;
  dirY: number;
}

/** 전투 행동 결과를 연출(VFX/SFX/HUD)로 전달하는 창구 */
export interface CombatFeedback {
  fire(muzzleX: number, muzzleY: number, angle: number): void;
  dryFire(): void;
  reloadStart(): void;
  reloadDone(): void;
  reloadCancel(): void;
  dashStart(): void;
  dashEnd(early: boolean): void;
  melee(centerX: number, centerY: number, angle: number, hits: MeleeHit[]): void;
}

export interface MeleeRecord {
  x: number;
  y: number;
  angle: number;
  age: number;
  hitCount: number;
}

/**
 * 대시 방향 성분 c 인 축에서, 한 스텝 기대 이동량(c × step) 대비 실제 이동량 moved 가 blockedRatio 미만이면 막힘.
 * 성분이 작은 축(벽과 거의 평행)은 판정하지 않는다.
 */
function axisBlocked(c: number, step: number, moved: number): boolean {
  if (Math.abs(c) < DASH.axisBlockMinComponent) return false;
  const expected = c * step;
  return moved * Math.sign(expected) < Math.abs(expected) * DASH.blockedRatio;
}

/**
 * 플레이어 전투 상태와 행동 우선순위.
 *
 * 프레임 내 처리
 *  - beforePhysics (PRE_UPDATE): SP 시간 진행, 대시 시작, 이동/달리기/대시 속도 설정
 *  - afterPhysics  (POST_UPDATE, 조준 갱신 후): 대시 진행·조기 종료, 재장전 타이머, 근접/재장전/사격
 *
 * 행동 규칙 (테스트 기본값, 정식 기획 아님)
 *  - 대시 중: 사격·근접·재장전 시작 금지. 대시 시작 시 진행 중 재장전 취소 (잔탄 유지)
 *  - 근접(V)과 사격이 같은 프레임: 근접 우선, 같은 프레임 사격은 무시
 *  - 재장전 중 V: 재장전 취소 후 근접
 *  - 재장전 중 사격 금지, 잔탄 0 사격 불가 (빈 격발음)
 *  - HP 0 (테스트 실패): 모든 이동·행동 정지
 *  - (v0.0.4) 인벤토리 UI 가 열려 있으면 inputBlocked: 새 이동·달리기·대시·사격·재장전·근접 입력 무시
 *    (1회성 입력은 소비해 닫은 뒤 발동하지 않음). 이미 진행 중인 대시·재장전은 기존 타이머대로 끝난다
 *  - (v0.0.4) 배낭 무게 배율: 기본·달리기 속도 × speedMul, 달리기 SP 소모 × sprintSpMul. 대시·공격·자연 회복은 무관
 */
export class PlayerCombat {
  moveState: MoveState = 'idle';
  meleeCooldown = 0;
  lastMelee: MeleeRecord | null = null;
  /** 대시 중 여부 */
  dashing = false;
  /** 마지막 대시의 이동 거리 (검증·디버그용) */
  lastDashDistance = 0;
  lastDashEndedEarly = false;
  /** 인벤토리 UI 등으로 월드 입력 차단 (v0.0.4) */
  inputBlocked = false;
  /** 배낭 무게 이동 배율 (v0.0.4). 기본 이동·달리기 속도에 곱한다 */
  loadSpeedMul = 1;
  /** 배낭 무게 달리기 SP 소모 배율 (v0.0.4) */
  loadSprintSpMul = 1;

  private sprintLocked = false;
  private dashDirX = 0;
  private dashDirY = 0;
  private dashElapsed = 0;
  private dashTravelled = 0;
  private preX = 0;
  private preY = 0;
  private dashJustStarted = false;
  /** 이번 프레임 실제 물리 스텝 수 (World.stepsLastFrame 은 스텝 없는 프레임에 0 으로 초기화되지 않아 직접 센다) */
  private physicsSteps = 0;
  /** 물리 스텝 직전 바디 위치 (축별 막힘 판정용) */
  private stepPrevX = 0;
  private stepPrevY = 0;
  /** 이번 대시에서 대시 방향 축이 장애물·맵 경계에 막혔는지 */
  private dashAxisBlocked = false;
  private readonly onWorldStep = (delta: number) => {
    this.physicsSteps++;
    const body = this.player.body;
    if (this.dashing) {
      // 스텝 갱신·충돌 분리 직후 호출됨 → 이번 스텝의 실제 축별 이동량
      const speed = DASH.distance / DASH.durationSec;
      if (
        axisBlocked(this.dashDirX, speed * delta, body.x - this.stepPrevX) ||
        axisBlocked(this.dashDirY, speed * delta, body.y - this.stepPrevY)
      ) {
        this.dashAxisBlocked = true;
      }
    }
    this.stepPrevX = body.x;
    this.stepPrevY = body.y;
  };
  private readonly tmp = new Phaser.Math.Vector2();

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly player: Player,
    readonly stats: PlayerStats,
    readonly pistol: Pistol,
    private readonly input: InputController,
    private readonly projectiles: ProjectileSystem,
    private readonly obstacles: StaticObstacles,
    private readonly hurtables: () => readonly Hurtable[],
    private readonly fb: CombatFeedback,
  ) {
    const world = scene.physics.world;
    world.on(Phaser.Physics.Arcade.Events.WORLD_STEP, this.onWorldStep);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => world.off(Phaser.Physics.Arcade.Events.WORLD_STEP, this.onWorldStep));
  }

  /** 이번 프레임 대시가 막 시작됐는지 (잔상 첫 프레임용) */
  get dashStartedThisFrame(): boolean {
    return this.dashJustStarted;
  }

  // ---------------------------------------------------------------- 이동 (물리 이전)

  beforePhysics(dt: number): void {
    this.stats.update(dt);
    this.dashJustStarted = false;
    this.physicsSteps = 0;
    const sprite = this.player.sprite;
    this.preX = sprite.x;
    this.preY = sprite.y;
    this.stepPrevX = this.player.body.x;
    this.stepPrevY = this.player.body.y;

    if (this.stats.dead) {
      if (this.dashing) this.endDash(true);
      this.player.stop();
      this.player.dead = true;
      this.moveState = 'failed';
      return;
    }
    this.player.dead = false;

    // 차단 중에도 1회성 입력은 소비한다 (닫는 순간 대시가 발동하지 않게)
    const wantDash = this.input.justPressed('dash');
    if (wantDash && !this.dashing && !this.inputBlocked) this.tryStartDash();

    if (this.dashing) {
      this.tmp.set(this.dashDirX, this.dashDirY);
      this.player.applyMovement(this.tmp, DASH.distance / DASH.durationSec);
      this.player.animSpeed = 2;
      this.moveState = 'dash';
      return;
    }

    const move = this.input.getMoveVector();
    if (this.inputBlocked) move.set(0, 0);
    const moving = move.lengthSq() > 0;
    const shift = this.input.isDown('sprint') && !this.inputBlocked;
    if (!shift) this.sprintLocked = false;

    // 무게 배율은 속도 크기에만 곱한다 (방향 벡터는 이미 길이 1 → 대각선 정규화 유지)
    let speed: number = PLAYER.moveSpeed * this.loadSpeedMul;
    if (moving && shift && !this.sprintLocked && (this.stats.infiniteStamina || this.stats.sp > 0)) {
      this.stats.drain(SPRINT.spCostPerSec * this.loadSprintSpMul * dt);
      speed = SPRINT.speed * this.loadSpeedMul;
      this.moveState = 'sprint';
      if (!this.stats.infiniteStamina && this.stats.sp <= 0 && SPRINT.requireRepressAfterExhaust) this.sprintLocked = true;
    } else {
      this.moveState = moving ? 'walk' : 'idle';
    }
    this.player.applyMovement(move, speed);
    this.player.animSpeed = this.moveState === 'sprint' ? 1.5 : 1;
  }

  private tryStartDash(): void {
    if (!this.stats.spend(DASH.spCost)) return;
    const move = this.input.getMoveVector();
    if (move.lengthSq() > 0) {
      this.dashDirX = move.x;
      this.dashDirY = move.y;
    } else {
      this.dashDirX = Math.cos(this.player.aimAngle);
      this.dashDirY = Math.sin(this.player.aimAngle);
    }
    if (this.pistol.cancelReload()) this.fb.reloadCancel();
    this.dashing = true;
    this.dashJustStarted = true;
    this.dashElapsed = 0;
    this.dashTravelled = 0;
    this.dashAxisBlocked = false;
    this.stats.invulnerable = true;
    this.fb.dashStart();
  }

  // ---------------------------------------------------------------- 행동 (물리 이후)

  afterPhysics(dt: number): void {
    // 대시가 이번 프레임에 끝나도 이 프레임은 대시 중으로 취급 (대시 중 들어온 입력이 종료 프레임에 발동하지 않게)
    const wasDashing = this.dashing;
    if (this.dashing) this.updateDash(dt);
    if (this.meleeCooldown > 0) this.meleeCooldown = Math.max(0, this.meleeCooldown - dt);
    if (this.lastMelee) this.lastMelee.age += dt;

    // 1회성 입력은 이번 프레임에 반드시 소비 (막혀 있어도 다음 프레임으로 이월하지 않음)
    const wantMelee = this.input.justPressed('melee');
    const wantReload = this.input.justPressed('reload');
    const wantFire = this.input.consumeFire();
    const canAct = !this.stats.dead && !wasDashing && !this.inputBlocked;

    // 근접 여부를 재장전 타이머 진행보다 먼저 확정한다:
    // 재장전 완료 직전 프레임의 V 도 "재장전 취소 → 근접" (같은 프레임에 탄창이 먼저 채워지지 않음)
    const meleeNow = canAct && wantMelee && this.meleeCooldown <= 0 && this.stats.canSpend(MELEE.spCost);
    if (meleeNow && this.pistol.cancelReload()) this.fb.reloadCancel();

    const pistolEvent = this.pistol.update(dt);
    if (pistolEvent === 'reloaded') this.fb.reloadDone();

    if (!canAct) return;

    if (meleeNow) {
      this.stats.spend(MELEE.spCost);
      this.doMelee();
      return;
    }

    if (wantReload && this.pistol.startReload()) this.fb.reloadStart();
    if (wantFire) {
      if (this.pistol.canFire()) this.doFire();
      else if (this.pistol.ammo <= 0 && !this.pistol.reloading) this.fb.dryFire();
    }
  }

  private updateDash(dt: number): void {
    const sprite = this.player.sprite;
    const moved = Math.hypot(sprite.x - this.preX, sprite.y - this.preY);
    this.dashTravelled += moved;
    this.dashElapsed += dt;
    // 무적은 대시가 길어져도 최대 DASH.invulnerableSec
    if (this.stats.invulnerable && this.dashElapsed >= DASH.invulnerableSec - 1e-9) this.stats.invulnerable = false;
    const world = this.scene.physics.world;
    const steps = this.physicsSteps;
    const expected = (DASH.distance / DASH.durationSec) * steps * (1 / world.fps);

    // 스텝 이동량 누적의 부동소수점 오차(예: 12 × 6.6667 = 79.99999)로 거리 도달이 한 프레임 늦어지면
    // 그 프레임에 무적 상한(0.2초)이 먼저 풀려 "대시 중인데 피격 가능" 한 프레임이 생긴다 → 미세 허용오차
    if (this.dashTravelled >= DASH.distance - 1e-3) {
      // 마지막 스텝의 초과분을 대시 경로를 따라 되돌린다 (지나온 길이므로 충돌 없음)
      const over = this.dashTravelled - DASH.distance;
      if (over > 0) this.player.body.reset(sprite.x - this.dashDirX * over, sprite.y - this.dashDirY * over);
      this.dashTravelled = DASH.distance;
      this.endDash(false);
    } else if (this.dashAxisBlocked || (steps > 0 && moved < expected * DASH.blockedRatio)) {
      // 장애물·맵 경계에 막힘 (정면 또는 대시 방향의 한 축) → 조기 종료 (무적도 함께 해제)
      this.endDash(true);
    } else if (this.dashElapsed >= DASH.durationSec + 0.1) {
      this.endDash(false);
    }
  }

  private endDash(early: boolean): void {
    this.dashing = false;
    this.stats.invulnerable = false;
    this.player.animSpeed = 1;
    this.lastDashDistance = this.dashTravelled;
    this.lastDashEndedEarly = early;
    this.fb.dashEnd(early);
  }

  private doFire(): void {
    this.pistol.fire();
    this.player.weapon.kick();
    const angle = this.player.aimAngle;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    // 총구 (화면상): 어깨 + 조준 방향 × (손잡이 거리 + 총구 거리) + 총 위쪽 보정
    const side = PISTOL.muzzleSide * (c < 0 ? -1 : 1);
    const reach = WEAPON.holdDistance + PISTOL.muzzleForward;
    const mx = this.player.shoulderX + c * reach - s * side;
    const my = this.player.shoulderY + s * reach + c * side;
    // 논리 위치는 바닥 평면: 화면 위치 + 투사체 높이
    this.projectiles.spawn({
      faction: 'player',
      ownerX: this.player.sprite.x,
      ownerY: this.player.sprite.y,
      muzzleX: mx,
      muzzleY: my + PROJECTILE.height,
      angle,
      speed: PISTOL.projectileSpeed,
      maxRange: PISTOL.maxRange,
      damage: PISTOL.damage,
    });
    this.fb.fire(mx, my, angle);
  }

  private doMelee(): void {
    const angle = this.player.aimAngle;
    const ox = this.player.sprite.x;
    const oy = this.player.sprite.y;
    const half = Phaser.Math.DegToRad(MELEE.arcDeg) / 2;
    const hits: MeleeHit[] = [];
    const struck = new Set<number>();
    for (const h of this.hurtables()) {
      if (h.faction === 'player' || !h.isHittable() || struck.has(h.hurtId)) continue;
      if (!circleInFan(ox, oy, angle, half, MELEE.range, h.feetX, h.feetY, h.bodyRadius)) continue;
      // 장애물 너머 타격 금지
      if (!this.obstacles.hasLineOfSight(ox, oy, h.feetX, h.feetY)) continue;
      struck.add(h.hurtId);
      let dx = h.feetX - ox;
      let dy = h.feetY - oy;
      const len = Math.hypot(dx, dy);
      if (len < 1e-3) {
        dx = Math.cos(angle);
        dy = Math.sin(angle);
      } else {
        dx /= len;
        dy /= len;
      }
      const res = h.applyDamage(MELEE.damage, dx, dy);
      h.applyKnockback?.(dx, dy, MELEE.knockbackSpeed);
      hits.push({ target: h, applied: res.applied, killed: res.killed, dirX: dx, dirY: dy });
    }
    this.meleeCooldown = MELEE.cooldownSec;
    this.lastMelee = { x: ox, y: oy, angle, age: 0, hitCount: hits.length };
    this.fb.melee(ox, oy - PROJECTILE.height, angle, hits);
  }

  /** 개발자 리셋 */
  reset(): void {
    if (this.dashing) {
      this.dashing = false;
      this.player.animSpeed = 1;
    }
    this.stats.reset();
    this.pistol.reset();
    this.meleeCooldown = 0;
    this.lastMelee = null;
    this.sprintLocked = false;
    this.moveState = 'idle';
    this.player.dead = false;
  }
}
