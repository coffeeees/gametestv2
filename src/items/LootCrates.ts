import Phaser from 'phaser';
import { TextureKeys } from '../assets/AssetKeys';
import { createRng } from '../assets/PixelPainter';
import { NavGrid } from '../ai/NavGrid';
import { Rect } from '../combat/Geometry';
import { StaticObstacles } from '../combat/StaticObstacles';
import { CRATES, ITEM_DEFS } from '../config/ItemSettings';
import { BuiltWorld } from '../world/WorldBuilder';
import { InventoryService } from './InventoryService';
import { rollCrateLoot } from './Loot';

export interface LootCrate {
  readonly id: string;
  readonly index: number;
  readonly tx: number;
  readonly ty: number;
  /** 충돌 사각형 (지형 장애물 목록의 같은 객체) */
  readonly rect: Rect;
  readonly image: Phaser.GameObjects.Image;
  /** 안내 표시 위치 (상자 위) */
  readonly cx: number;
  readonly cy: number;
}

/**
 * 조사 가능한 보급 상자 (v0.0.4). 기존 장애물 상자 중 일부를 지정해 텍스처만 바꾼다
 * → 지형 충돌·몬스터 길찾기 격자에 영향 없음.
 * 내용물은 장면 시작 시 한 번만 생성 (열고 닫아도 유지). 개발자 초기화 시에만 다시 생성.
 */
export class LootCrates {
  readonly crates: LootCrate[] = [];
  private rng: () => number;
  private version = -1;

  constructor(
    world: BuiltWorld,
    spawnTile: { tx: number; ty: number },
    obstacles: StaticObstacles,
    nav: NavGrid,
    private readonly svc: InventoryService,
  ) {
    this.rng = createRng(CRATES.seed);
    const cands = [...world.crates.values()]
      .map((c) => ({ c, d: Math.hypot(c.tx - spawnTile.tx, c.ty - spawnTile.ty) }))
      .filter(({ c, d }) => d >= CRATES.minSpawnDistTiles && hasOpenSide(nav, c.tx, c.ty))
      .sort((a, b) => a.d - b.d || a.c.ty - b.c.ty || a.c.tx - b.c.tx);
    for (const { c } of cands) {
      if (this.crates.length >= CRATES.count) break;
      if (this.crates.some((o) => Math.hypot(o.tx - c.tx, o.ty - c.ty) < CRATES.minSpacingTiles)) continue;
      // 지형 장애물 목록의 같은 사각형 객체 (조사 시야 검사에서 상자 자체를 제외하기 위해)
      const rect = obstacles.all().find((r) => Math.abs(r.x - c.rect.x) < 0.01 && Math.abs(r.y - c.rect.y) < 0.01 && r.width === c.rect.width && r.height === c.rect.height) ?? c.rect;
      const index = this.crates.length;
      const crate: LootCrate = { id: `crate_${index}`, index, tx: c.tx, ty: c.ty, rect, image: c.image, cx: rect.x + rect.width / 2, cy: rect.y - 22 };
      c.image.setTexture(TextureKeys.supplyCrate);
      svc.ensureContainer(crate.id, 'crate', `보급 상자 ${index + 1}`, CRATES.cols, CRATES.rows);
      this.crates.push(crate);
    }
    this.fillAll();
  }

  /** 내용물 생성 (빈 상자에만. 큰 아이템부터 넣는다) */
  private fillAll(): void {
    for (const c of this.crates) {
      const loot = rollCrateLoot(this.rng).sort((a, b) => area(b.itemId) - area(a.itemId));
      for (const e of loot) this.svc.grant(c.id, e.itemId, e.qty);
    }
  }

  /** (개발자) 모든 상자를 비우고 같은 시드로 다시 생성 */
  resetAll(): void {
    for (const c of this.crates) this.svc.clearContainer(c.id);
    this.rng = createRng(CRATES.seed);
    this.fillAll();
  }

  /** 빈 상자는 열린 모습 */
  sync(): void {
    if (this.svc.version === this.version) return;
    this.version = this.svc.version;
    for (const c of this.crates) {
      const empty = (this.svc.container(c.id)?.stacks.length ?? 0) === 0;
      c.image.setTexture(empty ? TextureKeys.supplyCrateOpen : TextureKeys.supplyCrate);
    }
  }

  byId(id: string): LootCrate | undefined {
    return this.crates.find((c) => c.id === id);
  }
}

function area(itemId: string): number {
  const d = ITEM_DEFS[itemId];
  return d.w * d.h;
}

/** 상하좌우 중 하나라도 이동 가능한 타일이 붙어 있어야 다가가서 조사할 수 있다 */
function hasOpenSide(nav: NavGrid, tx: number, ty: number): boolean {
  return nav.isWalkable(tx + 1, ty) || nav.isWalkable(tx - 1, ty) || nav.isWalkable(tx, ty + 1) || nav.isWalkable(tx, ty - 1);
}
