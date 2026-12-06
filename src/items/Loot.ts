import { CRATES, MONSTER_LOOT } from '../config/ItemSettings';

export interface LootEntry {
  itemId: string;
  qty: number;
}

const randInt = (rng: () => number, [a, b]: readonly [number, number]) => a + Math.floor(rng() * (b - a + 1));

/** 변이체 드롭: 항목별 독립 판정 (임시 확률, ItemSettings.MONSTER_LOOT) */
export function rollMonsterLoot(rng: () => number): LootEntry[] {
  const out: LootEntry[] = [];
  for (const e of MONSTER_LOOT.table) {
    if (rng() < e.chance) out.push({ itemId: e.itemId, qty: randInt(rng, e.qty) });
  }
  return out;
}

/** 보급 상자 내용물: 항목별 독립 판정, pickOne 은 후보 중 하나 */
export function rollCrateLoot(rng: () => number): LootEntry[] {
  const out: LootEntry[] = [];
  for (const e of CRATES.contents) {
    if (rng() >= e.chance) continue;
    const itemId = e.pickOne ? e.pickOne[Math.floor(rng() * e.pickOne.length)] : e.itemId!;
    out.push({ itemId, qty: randInt(rng, e.qty) });
  }
  return out;
}
