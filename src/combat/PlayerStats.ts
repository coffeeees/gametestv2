import { PLAYER_STATS, STAMINA } from '../config/CombatSettings';

/**
 * 플레이어 HP / SP / 무적 / 실패 상태.
 * 시간은 게임 프레임 dt 누적(일시정지 중에는 흐르지 않음)으로 관리한다.
 */
export class PlayerStats {
  hp: number = PLAYER_STATS.maxHp;
  sp: number = PLAYER_STATS.maxSp;
  readonly maxHp = PLAYER_STATS.maxHp;
  readonly maxSp = PLAYER_STATS.maxSp;
  /** 대시 무적 */
  invulnerable = false;
  /** 개발자 옵션: SP 소모 없음 */
  infiniteStamina = false;
  /** 개발자 옵션: 피해 무시 (대시 무적과 독립. 피격 판정은 그대로 일어나고 피해만 0) */
  godMode = false;

  private time = 0;
  private lastSpendAt = -Infinity;

  get dead(): boolean {
    return this.hp <= 0;
  }

  update(dt: number): void {
    this.time += dt;
    if (this.sp < this.maxSp && this.time - this.lastSpendAt >= STAMINA.regenDelaySec) {
      this.sp = Math.min(this.maxSp, this.sp + STAMINA.regenPerSec * dt);
    }
  }

  canSpend(amount: number): boolean {
    return this.infiniteStamina || amount <= 0 || this.sp >= amount;
  }

  /** 즉시 소모 (대시 등). 부족하면 false */
  spend(amount: number): boolean {
    if (amount <= 0) return true;
    if (!this.canSpend(amount)) return false;
    if (!this.infiniteStamina) {
      this.sp = Math.max(0, this.sp - amount);
      this.lastSpendAt = this.time;
    }
    return true;
  }

  /** 지속 소모 (달리기). 남은 SP 만큼만 소모하고 실제 소모량 반환 */
  drain(amount: number): number {
    if (this.infiniteStamina || amount <= 0) return amount;
    const used = Math.min(this.sp, amount);
    this.sp -= used;
    this.lastSpendAt = this.time;
    return used;
  }

  /** 회복 (붕대 등). 사망 상태면 0. 최대 HP 상한. 실제 회복량 반환 */
  heal(amount: number): number {
    if (this.dead || amount <= 0) return 0;
    const applied = Math.min(this.maxHp - this.hp, amount);
    this.hp += applied;
    return applied;
  }

  /** 피해 적용. 무적/실패 상태면 0 */
  damage(amount: number): number {
    if (this.invulnerable || this.godMode || this.dead || amount <= 0) return 0;
    const applied = Math.min(this.hp, amount);
    this.hp -= applied;
    return applied;
  }

  reset(): void {
    this.hp = this.maxHp;
    this.sp = this.maxSp;
    this.invulnerable = false;
    this.lastSpendAt = -Infinity;
  }
}
