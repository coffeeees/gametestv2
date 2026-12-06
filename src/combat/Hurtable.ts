import { Rect } from './Geometry';

/** 진영: 같은 진영 투사체에는 맞지 않는다 */
export type Faction = 'player' | 'enemy';

export interface DamageResult {
  /** 실제 적용된 피해량 (무적이면 0) */
  applied: number;
  killed: boolean;
}

/** 피해를 받을 수 있는 대상 (플레이어, 표적) */
export interface Hurtable {
  readonly hurtId: number;
  readonly faction: Faction;
  /** 살아 있고 판정 대상인지 */
  isHittable(): boolean;
  /** 투사체 피격 영역: 화면상 몸통 사각형 (월드 좌표). 투사체의 "그려지는 위치"로 판정한다 */
  getHurtRect(out: Rect): Rect;
  /** 바닥 평면 위치 (발) — 근접·넉백·시야 판정용 */
  readonly feetX: number;
  readonly feetY: number;
  /** 근접 판정용 몸 반경 */
  readonly bodyRadius: number;
  applyDamage(amount: number, dirX: number, dirY: number): DamageResult;
  /** 넉백 가능한 대상만 구현 */
  applyKnockback?(dirX: number, dirY: number, speed: number): void;
}

let nextId = 1;
export function allocHurtId(): number {
  return nextId++;
}
