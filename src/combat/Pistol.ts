import { PISTOL } from '../config/CombatSettings';

export type PistolEvent = 'reloaded' | null;

/**
 * 권총 상태: 탄창, 발사 간격, 재장전.
 * 탄약은 발사 시점에 1발씩 차감. 재장전은 완료 시에만 탄창을 채운다 (취소 시 기존 잔탄 유지).
 */
export class Pistol {
  ammo: number = PISTOL.magazineSize;
  readonly magazineSize = PISTOL.magazineSize;
  reloading = false;
  private cooldown = 0;
  private reloadElapsed = 0;

  get fireCooldown(): number {
    return Math.max(0, this.cooldown);
  }

  get reloadProgress(): number {
    return this.reloading ? Math.min(1, this.reloadElapsed / PISTOL.reloadTimeSec) : 0;
  }

  update(dt: number): PistolEvent {
    if (this.cooldown > 0) this.cooldown -= dt;
    if (this.reloading) {
      this.reloadElapsed += dt;
      if (this.reloadElapsed >= PISTOL.reloadTimeSec) {
        this.reloading = false;
        this.reloadElapsed = 0;
        // 예비 탄약 무제한(테스트 전용) → 항상 가득 채움
        this.ammo = this.magazineSize;
        return 'reloaded';
      }
    }
    return null;
  }

  canFire(): boolean {
    return !this.reloading && this.cooldown <= 0 && this.ammo > 0;
  }

  /** 발사 처리 (탄 1발 차감, 간격 시작). canFire() 확인 후 호출 */
  fire(): void {
    this.ammo -= 1;
    this.cooldown = PISTOL.fireIntervalSec;
  }

  canReload(): boolean {
    return !this.reloading && this.ammo < this.magazineSize;
  }

  startReload(): boolean {
    if (!this.canReload()) return false;
    this.reloading = true;
    this.reloadElapsed = 0;
    return true;
  }

  /** 재장전 취소. 잔탄은 그대로 */
  cancelReload(): boolean {
    if (!this.reloading) return false;
    this.reloading = false;
    this.reloadElapsed = 0;
    return true;
  }

  reset(): void {
    this.ammo = this.magazineSize;
    this.reloading = false;
    this.reloadElapsed = 0;
    this.cooldown = 0;
  }
}
