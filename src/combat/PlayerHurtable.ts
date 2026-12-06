import { PLAYER_HURTBOX } from '../config/CombatSettings';
import { Player } from '../entities/Player';
import { Rect } from './Geometry';
import { allocHurtId, DamageResult, Faction, Hurtable } from './Hurtable';
import { PlayerStats } from './PlayerStats';

/** 플레이어를 피격 대상으로 노출. 대시 무적 중에는 판정 대상이 아니다 (투사체가 통과) */
export class PlayerHurtable implements Hurtable {
  readonly hurtId = allocHurtId();
  readonly faction: Faction = 'player';
  readonly bodyRadius = 9;

  constructor(private readonly player: Player, private readonly stats: PlayerStats) {}

  get feetX(): number {
    return this.player.sprite.x;
  }
  get feetY(): number {
    return this.player.sprite.y;
  }

  isHittable(): boolean {
    return !this.stats.dead && !this.stats.invulnerable;
  }

  getHurtRect(out: Rect): Rect {
    out.x = this.feetX + PLAYER_HURTBOX.left;
    out.y = this.feetY + PLAYER_HURTBOX.top;
    out.width = PLAYER_HURTBOX.right - PLAYER_HURTBOX.left;
    out.height = PLAYER_HURTBOX.bottom - PLAYER_HURTBOX.top;
    return out;
  }

  applyDamage(amount: number): DamageResult {
    const applied = this.stats.damage(amount);
    return { applied, killed: applied > 0 && this.stats.dead };
  }
}
