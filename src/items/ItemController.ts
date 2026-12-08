import Phaser from 'phaser';
import { NavGrid } from '../ai/NavGrid';
import { SfxName } from '../audio/SfxSynth';
import { PlayerCombat } from '../combat/PlayerCombat';
import { PlayerStats } from '../combat/PlayerStats';
import { StaticObstacles } from '../combat/StaticObstacles';
import { Player } from '../entities/Player';
import { InputController } from '../input/InputController';
import { INTERACT, ITEM_DEFS, ITEM_DEV, MONSTER_LOOT, WORLD_DROP } from '../config/ItemSettings';
import { createRng } from '../assets/PixelPainter';
import { MonsterManager } from '../monsters/MonsterManager';
import { InventoryUI } from '../ui/InventoryUI';
import { CombatFeedbackView } from '../vfx/CombatFeedback';
import { BuiltWorld } from '../world/WorldBuilder';
import { BACKPACK_ID, InventoryService, REASON_TEXT, TxResult, WeightTier } from './InventoryService';
import { rollMonsterLoot } from './Loot';
import { LootCrate, LootCrates } from './LootCrates';
import { WorldItemView } from './WorldItemView';

export type InteractTarget =
  | { kind: 'drop'; id: string; x: number; y: number; dist: number }
  | { kind: 'crate'; id: string; x: number; y: number; dist: number };

export interface ItemControllerDeps {
  scene: Phaser.Scene;
  world: BuiltWorld;
  spawnTile: { tx: number; ty: number };
  obstacles: StaticObstacles;
  nav: NavGrid;
  player: Player;
  stats: PlayerStats;
  combat: PlayerCombat;
  input: InputController;
  monsters: MonsterManager;
  feedback: CombatFeedbackView;
  /** 화면 밖 알림 (HUD) */
  notify: (text: string, kind: 'ok' | 'warn') => void;
}

/**
 * v0.0.4 아이템 시스템 연동: 서비스(데이터) · 바닥 표시 · 보급 상자 · 배낭 UI · 입력.
 * 장면마다 새로 만든다 (F7/F9 재시작 = 서비스·드롭·상자·UI 전부 재생성).
 *
 * 상호작용 대상 선택 (프롬프트와 실제 동작이 항상 같은 대상):
 *  - 후보: 발 위치 기준 INTERACT.rangePx 이내 + 시야(지형 장애물) 확보된 바닥 아이템·내용물 있는 보급 상자
 *  - 가장 가까운 것 (거리 같으면 id 순). 매 프레임 한 번 계산해 프롬프트와 E 처리에 같은 값을 쓴다
 */
export class ItemController {
  readonly svc = new InventoryService();
  readonly view: WorldItemView;
  readonly crates: LootCrates;
  readonly ui: InventoryUI;
  private readonly lootRng = createRng(MONSTER_LOOT.seed);
  private readonly iconCache = new Map<string, string>();
  private readonly d: ItemControllerDeps;
  /** 이번 프레임 상호작용 대상 */
  target: InteractTarget | null = null;
  /** 사망 → 드롭 이벤트 수 (몬스터 1마리당 정확히 1회 확인용) */
  lootEvents = 0;
  lastPickup: TxResult | null = null;
  private tierKey = 'normal';
  private keyE: Phaser.Input.Keyboard.Key;
  private keyTab: Phaser.Input.Keyboard.Key;

  constructor(d: ItemControllerDeps) {
    this.d = d;
    this.svc.ensureContainer(BACKPACK_ID, 'backpack', '배낭', 6, 5);
    this.view = new WorldItemView(d.scene, this.svc);
    this.crates = new LootCrates(d.world, d.spawnTile, d.obstacles, d.nav, this.svc);
    const kb = d.scene.input.keyboard!;
    this.keyE = kb.addKey('E', true);
    this.keyTab = kb.addKey('TAB', true);
    this.ui = new InventoryUI(d.scene.game.canvas.parentElement ?? document.body, {
      svc: this.svc,
      iconUrl: (id) => this.iconUrl(id),
      discard: (id, qty) => this.discard(id, qty),
      use: (id) => this.use(id),
      sfx: (n) => this.sfx(n),
      onClosed: () => d.input.clearTransient(),
    });
    d.monsters.onDeath = (m) => this.onMonsterDeath(m.feetX, m.feetY);
  }

  get uiOpen(): boolean {
    return this.ui.isOpen;
  }

  // ================================================================ 프레임

  /** lateUpdate 에서 호출 (몬스터 갱신 이후: 같은 프레임 사망 드롭까지 반영) */
  update(): void {
    const { player, stats, combat } = this.d;
    const px = player.sprite.x;
    const py = player.sprite.y;

    // 사망: 창 닫기
    if (stats.dead && this.ui.isOpen) this.ui.close();

    // 열기/닫기 키 (사망 시 무시)
    const tab = Phaser.Input.Keyboard.JustDown(this.keyTab);
    const e = Phaser.Input.Keyboard.JustDown(this.keyE);
    if (!stats.dead) {
      if (tab) {
        if (this.ui.isOpen) this.ui.close();
        else this.ui.open(null);
      } else if (e) {
        if (this.ui.isOpen) this.ui.close();
        // 이번 프레임(물리 이동 이후) 위치로 대상을 새로 계산해 실행 — 이전 프레임 대상 재사용 금지
        else this.interact(this.findTarget(px, py));
      }
    }

    // 상자 범위를 벗어나면 자동으로 닫기
    const lc = this.ui.lootCid;
    if (lc) {
      const c = this.crates.byId(lc);
      if (!c || this.crateDist(c, px, py) > INTERACT.closeRangePx) this.ui.close();
    }

    // 표시 동기화 + 등장 연출
    this.view.sync();
    this.crates.sync();
    if (this.view.appeared.length) {
      for (const id of this.view.appeared) {
        const dr = this.svc.drop(id);
        if (dr) this.d.feedback.vfx.play('itemDrop', dr.x, dr.y - 4, 0, dr.y + 1);
      }
      this.sfx('itemDrop');
      this.view.appeared.length = 0;
    }
    this.view.updateLabels(px, py);

    // 상호작용 대상 + 안내 (창이 열려 있으면 숨김). E 처리와 같은 위치 기준, 줍기 이후 상태로 다시 계산
    this.target = !stats.dead && !this.ui.isOpen ? this.findTarget(px, py) : null;
    const t = this.target;
    if (!t) this.view.showPrompt(null);
    else if (t.kind === 'drop') {
      const dr = this.svc.drop(t.id)!;
      this.view.showPrompt(`[E] 줍기: ${ITEM_DEFS[dr.itemId].name} ×${dr.qty}`, t.x, t.y - 20);
    } else {
      const c = this.crates.byId(t.id)!;
      this.view.showPrompt(`[E] 조사: ${this.svc.container(c.id)?.label ?? ''}`, t.x, t.y);
    }

    // 무게 → 이동·달리기 SP 배율 (대시·공격·사격·재장전·SP 회복은 무관)
    const tier = this.svc.tier();
    combat.loadSpeedMul = tier.speedMul;
    combat.loadSprintSpMul = tier.sprintSpMul;
    if (tier.key !== this.tierKey) {
      if (this.tierKey !== '') this.d.notify(`무게 단계: ${tier.label}`, tier.key === 'normal' ? 'ok' : 'warn');
      this.tierKey = tier.key;
    }

    // 창이 열려 있는 동안 전투·이동 입력 차단 (일시정지 아님: 시간·AI 는 계속)
    combat.inputBlocked = this.ui.isOpen;
    this.ui.update();
  }

  get weightTier(): WeightTier {
    return this.svc.tier();
  }

  // ================================================================ 상호작용

  /** 현재 위치에서 가장 가까운 유효 대상 */
  findTarget(px: number, py: number): InteractTarget | null {
    const R = INTERACT.rangePx;
    const obs = this.d.obstacles;
    let best: InteractTarget | null = null;
    const better = (dist: number, id: string) => !best || dist < best.dist - 1e-6 || (Math.abs(dist - best.dist) <= 1e-6 && id < best.id);
    for (const dr of this.svc.drops.values()) {
      const dist = Math.hypot(dr.x - px, dr.y - py);
      if (dist > R || !better(dist, dr.id)) continue;
      if (!obs.hasLineOfSight(px, py, dr.x, dr.y)) continue;
      best = { kind: 'drop', id: dr.id, x: dr.x, y: dr.y, dist };
    }
    for (const c of this.crates.crates) {
      const dist = this.crateDist(c, px, py);
      if (dist > R || !better(dist, c.id)) continue;
      const near = nearestOnRect(c.rect, px, py);
      if (!obs.hasLineOfSightExcept(px, py, near.x, near.y, c.rect)) continue;
      best = { kind: 'crate', id: c.id, x: c.cx, y: c.cy, dist };
    }
    return best;
  }

  /**
   * E: 대상에 동작. 대상은 반드시 실행 시점 위치로 계산한 것 (기본값 = 현재 플레이어 발 위치로 새로 계산).
   * 캐시된 `target`(지난 프레임 안내용)은 쓰지 않는다 — 이동과 E 가 같은 프레임이면 거리·시야가 달라질 수 있음
   */
  interact(t: InteractTarget | null = this.findTarget(this.d.player.sprite.x, this.d.player.sprite.y)): TxResult | null {
    if (!t) return null;
    if (t.kind === 'crate') {
      this.ui.open(t.id);
      return null;
    }
    const dr = this.svc.drop(t.id);
    const r = this.svc.pickupDrop(t.id);
    this.lastPickup = r;
    const name = dr ? ITEM_DEFS[dr.itemId].name : '';
    if (r.ok) {
      this.d.feedback.vfx.play('itemPickup', t.x, t.y - 4, 0, t.y + 1);
      this.sfx('pickup');
      const left = r.requested - r.moved;
      this.d.notify(left > 0 ? `${name} ${r.moved}개 획득 (${left}개 남음: ${reasonText(r)})` : `${name} ${r.moved}개 획득`, left > 0 ? 'warn' : 'ok');
    } else {
      this.sfx('itemFail');
      this.d.notify(`${name} 획득 실패: ${reasonText(r)}`, 'warn');
    }
    return r;
  }

  crateDist(c: LootCrate, px: number, py: number): number {
    const n = nearestOnRect(c.rect, px, py);
    return Math.hypot(n.x - px, n.y - py);
  }

  // ================================================================ 드롭·버리기·사용

  private onMonsterDeath(x: number, y: number): void {
    this.lootEvents++;
    for (const e of rollMonsterLoot(this.lootRng)) {
      const p = this.scatter(x, y);
      this.svc.spawnDrop(e.itemId, e.qty, p.x, p.y);
    }
  }

  /** 사망 위치 주변 흩뿌리기 (막힌 곳이면 사망 위치 그대로) */
  private scatter(x: number, y: number): { x: number; y: number } {
    const a = this.lootRng() * Math.PI * 2;
    const r = this.lootRng() * WORLD_DROP.scatterPx;
    const nx = x + Math.cos(a) * r;
    const ny = y + Math.sin(a) * r;
    if (!this.d.obstacles.isBlockedPoint(nx, ny, 0) && this.d.obstacles.hasLineOfSight(x, y, nx, ny)) return { x: nx, y: ny };
    return { x, y };
  }

  /**
   * 버리기 위치: 플레이어 발 주변 고리(가까운 것부터)를 조준 방향부터 시계 방향으로 탐색.
   * 장애물 여유 + 맵 경계 + 플레이어에서의 시야를 만족하는 첫 지점. 없으면 null (버리기 실패, 원본 유지)
   */
  findDiscardSpot(): { x: number; y: number } | null {
    const px = this.d.player.sprite.x;
    const py = this.d.player.sprite.y;
    const obs = this.d.obstacles;
    const a0 = this.d.player.aimAngle;
    for (const r of WORLD_DROP.discardRingsPx) {
      const n = 12;
      for (let i = 0; i < n; i++) {
        const a = a0 + (i * Math.PI * 2) / n;
        const x = px + Math.cos(a) * r;
        const y = py + Math.sin(a) * r;
        if (obs.isBlockedPoint(x, y, WORLD_DROP.obstaclePadPx)) continue;
        if (!obs.hasLineOfSight(px, py, x, y)) continue;
        return { x, y };
      }
    }
    return null;
  }

  discard(instanceId: string, qty?: number): TxResult {
    const r = this.svc.discard(instanceId, qty, this.findDiscardSpot());
    if (!r.ok) this.sfx('itemFail');
    return r;
  }

  use(instanceId: string): TxResult {
    const s = this.d.stats;
    const r = this.svc.use(instanceId, { hp: s.hp, maxHp: s.maxHp, dead: s.dead, heal: (n) => s.heal(n) });
    if (r.ok) {
      const p = this.d.player.sprite;
      this.d.feedback.vfx.play('heal', p.x, p.y - 16, 0, p.y + 2);
      this.sfx('heal');
    } else this.sfx('itemFail');
    return r;
  }

  // ================================================================ 개발자 기능

  devGrant(): TxResult[] {
    return ITEM_DEV.grant.map((g) => this.svc.grant(BACKPACK_ID, g.itemId, g.qty));
  }
  /** 조준 지점 주변에 무작위 아이템 n 개 드롭 */
  devSpawnDrops(n: number, x: number, y: number): number {
    const rng = createRng((this.svc.commits * 7919 + n) | 0);
    const ids = Object.keys(ITEM_DEFS);
    let made = 0;
    for (let i = 0; i < n; i++) {
      const a = rng() * Math.PI * 2;
      const r = 8 + rng() * 60;
      const px = x + Math.cos(a) * r;
      const py = y + Math.sin(a) * r;
      if (this.d.obstacles.isBlockedPoint(px, py, 2)) continue;
      const res = this.svc.spawnDrop(ids[Math.floor(rng() * ids.length)], 1, px, py);
      if (res.ok) made++;
      else if (res.reason === 'drop_limit') break;
    }
    return made;
  }
  devClearBackpack(): void {
    this.svc.clearContainer(BACKPACK_ID);
  }
  devResetCrates(): void {
    if (this.ui.lootCid) this.ui.close();
    this.crates.resetAll();
  }
  devClearDrops(): void {
    this.svc.clearDrops();
  }

  // ================================================================ 일시정지·종료

  /** ESC: 드래그/팝업 → 창. 처리했으면 true */
  handleEscape(): boolean {
    return this.ui.handleEscape();
  }

  setPaused(p: boolean): void {
    this.ui.setPaused(p);
  }

  destroy(): void {
    this.d.monsters.onDeath = null;
    this.d.combat.inputBlocked = false;
    this.ui.destroy();
    this.view.destroy();
    const kb = this.d.scene.input.keyboard;
    kb?.removeKey(this.keyE, false);
    kb?.removeKey(this.keyTab, false);
  }

  // ================================================================ 내부

  private iconUrl(itemId: string): string {
    let u = this.iconCache.get(itemId);
    if (!u) {
      u = this.d.scene.textures.getBase64(ITEM_DEFS[itemId].icon);
      this.iconCache.set(itemId, u);
    }
    return u;
  }

  private sfx(n: SfxName): void {
    this.d.feedback.sfx.play(n);
  }
}

function nearestOnRect(r: { x: number; y: number; width: number; height: number }, px: number, py: number): { x: number; y: number } {
  return { x: Phaser.Math.Clamp(px, r.x, r.x + r.width), y: Phaser.Math.Clamp(py, r.y, r.y + r.height) };
}

function reasonText(r: TxResult): string {
  return r.reason ? REASON_TEXT[r.reason] : '';
}
