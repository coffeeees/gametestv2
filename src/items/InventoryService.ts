import { BACKPACK, ITEM_DEFS, ITEM_IDS, ItemDef, WEIGHT, WORLD_DROP } from '../config/ItemSettings';

/**
 * 아이템·컨테이너·바닥 아이템의 유일한 소유자 (v0.0.4).
 *
 * 원칙
 *  - 정의(ItemDef, 불변)와 인스턴스(ItemStack: instanceId·itemId·수량·컨테이너·격자 원점·회전)를 분리
 *  - UI·월드 표시는 이 서비스의 상태를 읽어 그리기만 한다. 모든 변경은 아래 공개 메서드(트랜잭션)로만
 *  - 트랜잭션: 현재 상태의 작업 사본에서 변경 → 무결성 검사 → 통과하면 사본으로 교체(커밋). 실패하면 원본 그대로
 *  - 재진입 방지: 트랜잭션 처리 중 다른 트랜잭션 요청은 'busy' 로 거절
 *  - 수량 보존: 아이템별 "존재해야 하는 총수량"(ledger)을 생성(드롭·상자·지급)·소모(사용)·삭제(개발자)에서만 바꾸고,
 *    커밋마다 컨테이너 + 바닥 합계와 일치하는지 검사한다 (이동·합치기·분할·정리·버리기·획득은 총량 불변)
 *  - 무게는 정수 g. 배낭 무게는 절대 한도(37,500g)를 넘는 획득을 거절 (배낭 내부 이동·회전·정리는 무게 불변이라 항상 허용)
 *
 * 컨테이너는 격자 크기만 다른 같은 구조 (배낭·상자, 이후 보관함·장비창·제작대에 재사용 가능). 영구 저장은 하지 않는다.
 */

export interface ItemStack {
  readonly instanceId: string;
  itemId: string;
  qty: number;
  containerId: string;
  x: number;
  y: number;
  rotated: boolean;
}

export type ContainerKind = 'backpack' | 'crate';

export interface Container {
  readonly id: string;
  readonly kind: ContainerKind;
  readonly label: string;
  readonly cols: number;
  readonly rows: number;
  stacks: ItemStack[];
}

/** 바닥 아이템 (월드 좌표 + 수량). 한 엔티티 = 한 종류 */
export interface WorldDrop {
  readonly id: string;
  itemId: string;
  qty: number;
  x: number;
  y: number;
}

export type FailReason =
  | 'busy' | 'not_found' | 'invalid_qty' | 'out_of_bounds' | 'occupied' | 'merge_full' | 'no_space'
  | 'overweight' | 'noop' | 'cannot_use' | 'full_hp' | 'dead' | 'no_world_spot' | 'drop_limit' | 'integrity';

export const REASON_TEXT: Record<FailReason, string> = {
  busy: '처리 중',
  not_found: '아이템을 찾을 수 없음',
  invalid_qty: '잘못된 수량',
  out_of_bounds: '격자 밖',
  occupied: '다른 아이템이 있음',
  merge_full: '합칠 수 없음 (최대 수량)',
  no_space: '공간 부족',
  overweight: '무게 초과',
  noop: '변경 없음',
  cannot_use: '사용할 수 없음',
  full_hp: 'HP 가득 참',
  dead: '사망 상태',
  no_world_spot: '버릴 위치 없음',
  drop_limit: '바닥 아이템 상한',
  integrity: '무결성 검사 실패',
};

export interface TxResult {
  ok: boolean;
  /** 실제로 이동·생성·소모된 수량 */
  moved: number;
  /** 요청 수량 (부분 성공 판단용) */
  requested: number;
  /** 실패 사유 또는 부분 성공 시 남은 수량의 사유 */
  reason?: FailReason;
  /** 무결성 검사 실패 상세 (개발용) */
  detail?: string;
  /** 새로 생긴 스택·바닥 아이템 id (분할·버리기 등) */
  createdId?: string;
}

export interface WeightTier {
  key: 'normal' | 'over' | 'heavy' | 'max';
  label: string;
  speedMul: number;
  sprintSpMul: number;
  color: string;
}

/** 사용 대상 (붕대) */
export interface UseTarget {
  readonly hp: number;
  readonly maxHp: number;
  readonly dead: boolean;
  heal(amount: number): number;
}

interface State {
  containers: Map<string, Container>;
  drops: Map<string, WorldDrop>;
  ledger: Map<string, number>;
  nextInst: number;
  nextDrop: number;
  /** 커밋된 상태의 바닥 아이템 읽기 전용 보기 (sealState 가 설정) */
  dropsView?: ReadonlyMap<string, WorldDrop>;
}

export const BACKPACK_ID = 'backpack';

export function getDef(itemId: string): ItemDef {
  const d = ITEM_DEFS[itemId];
  if (!d) throw new Error(`unknown item ${itemId}`);
  return d;
}

/** 회전을 반영한 점유 크기 */
export function dimsOf(def: ItemDef, rotated: boolean): { w: number; h: number } {
  return rotated ? { w: def.h, h: def.w } : { w: def.w, h: def.h };
}

export function stackDims(s: ItemStack): { w: number; h: number } {
  return dimsOf(getDef(s.itemId), s.rotated);
}

const isPosInt = (n: number) => Number.isInteger(n) && n > 0;

function weightTierOf(weightG: number): WeightTier {
  for (const t of WEIGHT.tiers) if (weightG <= t.upToG) return t;
  return { key: 'max', label: '한도 초과', speedMul: WEIGHT.tiers[2].speedMul, sprintSpMul: WEIGHT.tiers[2].sprintSpMul, color: '#ff3b30' };
}

export class InventoryService {
  private s: State;
  private busy = false;
  /** 커밋할 때마다 증가 (UI·월드 표시 갱신 판단) */
  version = 0;
  /** 마지막 무결성 검사 결과 (개발자 패널) */
  lastIntegrity: string | null = null;
  commits = 0;
  rejects = 0;

  constructor() {
    this.s = { containers: new Map(), drops: new Map(), ledger: new Map(), nextInst: 0, nextDrop: 0 };
    this.s.containers.set(BACKPACK_ID, { id: BACKPACK_ID, kind: 'backpack', label: '배낭', cols: BACKPACK.cols, rows: BACKPACK.rows, stacks: [] });
    for (const id of ITEM_IDS) this.s.ledger.set(id, 0);
    this.s = sealState(this.s);
  }

  // ================================================================ 읽기

  get containerIds(): string[] {
    return [...this.s.containers.keys()];
  }
  container(cid: string): Readonly<Container> | undefined {
    return this.s.containers.get(cid);
  }
  get backpack(): Readonly<Container> {
    return this.s.containers.get(BACKPACK_ID)!;
  }
  findStack(instanceId: string): Readonly<ItemStack> | undefined {
    for (const c of this.s.containers.values()) for (const st of c.stacks) if (st.instanceId === instanceId) return st;
    return undefined;
  }
  /** 읽기 전용 보기 (내부 Map 을 직접 내주지 않음: set/delete 불가) */
  get drops(): ReadonlyMap<string, Readonly<WorldDrop>> {
    return this.s.dropsView!;
  }
  drop(id: string): Readonly<WorldDrop> | undefined {
    return this.s.drops.get(id);
  }
  weightG(cid = BACKPACK_ID): number {
    const c = this.s.containers.get(cid);
    return c ? containerWeight(c) : 0;
  }
  /** 무게 구간 (배낭) */
  tier(weightG = this.weightG()): WeightTier {
    return weightTierOf(weightG);
  }
  occupiedCells(cid: string): number {
    const c = this.s.containers.get(cid);
    if (!c) return 0;
    let n = 0;
    for (const st of c.stacks) {
      const d = stackDims(st);
      n += d.w * d.h;
    }
    return n;
  }
  /** 컨테이너 + 바닥 아이템 합계 */
  totalQty(itemId: string): number {
    let n = 0;
    for (const c of this.s.containers.values()) for (const st of c.stacks) if (st.itemId === itemId) n += st.qty;
    for (const d of this.s.drops.values()) if (d.itemId === itemId) n += d.qty;
    return n;
  }
  ledgerQty(itemId: string): number {
    return this.s.ledger.get(itemId) ?? 0;
  }
  /** 점유 칸 → instanceId (UI 표시·테스트) */
  grid(cid: string): (string | null)[][] {
    const c = this.s.containers.get(cid)!;
    const g: (string | null)[][] = Array.from({ length: c.rows }, () => Array<string | null>(c.cols).fill(null));
    for (const st of c.stacks) {
      const d = stackDims(st);
      for (let y = st.y; y < st.y + d.h; y++) for (let x = st.x; x < st.x + d.w; x++) if (g[y] && x < c.cols) g[y][x] = st.instanceId;
    }
    return g;
  }
  /** (x,y) 칸을 차지한 스택 */
  stackAt(cid: string, x: number, y: number): Readonly<ItemStack> | undefined {
    const c = this.s.containers.get(cid);
    if (!c) return undefined;
    return c.stacks.find((st) => {
      const d = stackDims(st);
      return x >= st.x && x < st.x + d.w && y >= st.y && y < st.y + d.h;
    });
  }
  /**
   * 배치 미리보기: (x,y) 에 instanceId 를 회전 rotated 로 놓을 때의 판정 (UI 표시용, 상태 변경 없음).
   * split=true 면 원본이 제자리에 남는 분할 이동 (원본 영역을 제외하지 않음)
   */
  previewPlace(instanceId: string, toCid: string, x: number, y: number, rotated: boolean, split = false): 'ok' | 'merge' | FailReason {
    const src = this.findStack(instanceId);
    const t = this.s.containers.get(toCid);
    if (!src || !t) return 'not_found';
    const { w, h } = dimsOf(getDef(src.itemId), rotated);
    if (x < 0 || y < 0 || x + w > t.cols || y + h > t.rows) return 'out_of_bounds';
    const overlaps = overlapping(t, x, y, w, h, split ? null : instanceId);
    if (overlaps.length === 0) {
      if (src.containerId === toCid && src.x === x && src.y === y && src.rotated === rotated && !split) return 'noop';
      if (t.kind === 'backpack' && src.containerId !== toCid && this.weightAllowance(t, src.itemId) <= 0) return 'overweight';
      return 'ok';
    }
    if (overlaps.length === 1 && overlaps[0].itemId === src.itemId && overlaps[0].instanceId !== instanceId) {
      return overlaps[0].qty >= getDef(src.itemId).maxStack ? 'merge_full' : 'merge';
    }
    return 'occupied';
  }

  // ================================================================ 컨테이너 관리

  /** 상자 등 컨테이너 추가 (이미 있으면 그대로) */
  ensureContainer(id: string, kind: ContainerKind, label: string, cols: number, rows: number): void {
    if (this.s.containers.has(id)) return;
    this.s.containers.set(id, Object.freeze({ id, kind, label, cols, rows, stacks: Object.freeze([]) as unknown as ItemStack[] }));
    this.version++;
  }

  // ================================================================ 트랜잭션

  /**
   * 외부에서 새로 생긴 아이템을 컨테이너에 자동 배치 (상자 내용물 생성·개발자 지급).
   * 기존 스택 남은 용량 → 빈 칸(행 우선, 회전 안 함 → 회전) 순. 배낭이면 절대 무게 한도까지만. 부분 성공 가능.
   * 들어가지 못한 수량은 생성하지 않는다 (총량 기록에도 넣지 않음)
   */
  grant(cid: string, itemId: string, qty: number): TxResult {
    return this.tx(qty, (s) => {
      if (!ITEM_DEFS[itemId]) return fail(qty, 'not_found');
      if (!isPosInt(qty)) return fail(qty, 'invalid_qty');
      const c = s.containers.get(cid);
      if (!c) return fail(qty, 'not_found');
      const r = autoInsert(s, c, itemId, qty);
      addLedger(s, itemId, r.moved);
      return r.moved > 0 ? ok(qty, r.moved, r.moved < qty ? r.reason : undefined) : fail(qty, r.reason ?? 'no_space');
    });
  }

  /** 바닥 아이템 생성 (몬스터 드롭·개발자). 최대 중첩을 넘으면 여러 엔티티로 나눈다 */
  spawnDrop(itemId: string, qty: number, x: number, y: number): TxResult {
    return this.tx(qty, (s) => {
      if (!ITEM_DEFS[itemId]) return fail(qty, 'not_found');
      if (!isPosInt(qty)) return fail(qty, 'invalid_qty');
      const max = getDef(itemId).maxStack;
      const n = Math.ceil(qty / max);
      if (s.drops.size + n > WORLD_DROP.maxDrops) return fail(qty, 'drop_limit');
      let left = qty;
      let first: string | undefined;
      while (left > 0) {
        const q = Math.min(max, left);
        const id = `drop_${++s.nextDrop}`;
        first ??= id;
        s.drops.set(id, { id, itemId, qty: q, x, y });
        left -= q;
      }
      addLedger(s, itemId, qty);
      return { ...ok(qty, qty), createdId: first };
    });
  }

  /** 바닥 아이템 획득 → 배낭. 들어가는 정수 수량만 (공간·절대 무게 한도). 나머지는 바닥에 남는다 */
  pickupDrop(dropId: string): TxResult {
    const d0 = this.s.drops.get(dropId);
    const req = d0?.qty ?? 0;
    return this.tx(req, (s) => {
      const d = s.drops.get(dropId);
      if (!d) return fail(req, 'not_found');
      const bp = s.containers.get(BACKPACK_ID)!;
      const r = autoInsert(s, bp, d.itemId, d.qty);
      if (r.moved === 0) return fail(req, r.reason ?? 'no_space');
      d.qty -= r.moved;
      if (d.qty <= 0) s.drops.delete(dropId);
      return ok(req, r.moved, r.moved < req ? r.reason : undefined);
    });
  }

  /**
   * 드래그 앤 드롭 이동 (컨테이너 내부·사이). qty 생략 = 스택 전체, 지정 = 분할 이동 (원본은 성공한 만큼만 차감).
   *  - 빈 영역: 이동 (배낭으로 들어오면 무게 한도까지만 → 부분 이동)
   *  - 같은 아이템 스택 하나와 겹침: 최대 중첩까지 합치고 남은 수량은 원본에 남김
   *  - 다른 아이템과 겹침: 거절 (자동 교환은 보류)
   *  - 같은 위치·같은 회전에 스택 전체를 놓음: no-op
   */
  move(instanceId: string, toCid: string, x: number, y: number, rotated: boolean, qty?: number): TxResult {
    const src0 = this.findStack(instanceId);
    const req = qty ?? src0?.qty ?? 0;
    return this.tx(req, (s) => {
      const found = findIn(s, instanceId);
      const t = s.containers.get(toCid);
      if (!found || !t) return fail(req, 'not_found');
      const { c: from, st: src } = found;
      const amount = qty ?? src.qty;
      if (!isPosInt(amount) || amount > src.qty) return fail(req, 'invalid_qty');
      if (!Number.isInteger(x) || !Number.isInteger(y)) return fail(req, 'out_of_bounds');
      const whole = amount === src.qty;
      const def = getDef(src.itemId);
      const { w, h } = dimsOf(def, rotated);
      if (x < 0 || y < 0 || x + w > t.cols || y + h > t.rows) return fail(req, 'out_of_bounds');
      if (whole && from.id === toCid && src.x === x && src.y === y && src.rotated === rotated) return fail(req, 'noop');
      // 이동 중인 원본의 점유 영역만 제외 (분할 이동이면 원본은 제자리에 남으므로 제외하지 않음)
      const overlaps = overlapping(t, x, y, w, h, whole ? src.instanceId : null);
      const crossIn = t.kind === 'backpack' && from.id !== toCid;
      const allowW = crossIn ? weightAllowanceIn(t, src.itemId) : Infinity;
      if (overlaps.length === 0) {
        const n = Math.min(amount, allowW);
        if (n <= 0) return fail(req, 'overweight');
        if (n === src.qty) {
          // 스택 그대로 옮김
          from.stacks.splice(from.stacks.indexOf(src), 1);
          src.containerId = toCid;
          src.x = x;
          src.y = y;
          src.rotated = rotated;
          t.stacks.push(src);
          return ok(req, n);
        }
        const id = `inst_${++s.nextInst}`;
        t.stacks.push({ instanceId: id, itemId: src.itemId, qty: n, containerId: toCid, x, y, rotated });
        src.qty -= n;
        return { ...ok(req, n, n < amount ? 'overweight' : undefined), createdId: id };
      }
      if (overlaps.length === 1 && overlaps[0].itemId === src.itemId && overlaps[0].instanceId !== src.instanceId) {
        const dst = overlaps[0];
        const room = def.maxStack - dst.qty;
        if (room <= 0) return fail(req, 'merge_full');
        const n = Math.min(amount, room, allowW);
        if (n <= 0) return fail(req, 'overweight');
        dst.qty += n;
        src.qty -= n;
        if (src.qty === 0) from.stacks.splice(from.stacks.indexOf(src), 1);
        return ok(req, n, n < amount ? (n === room ? 'merge_full' : 'overweight') : undefined);
      }
      return fail(req, 'occupied');
    });
  }

  /** 빠른 이동 (Shift+클릭): 다른 컨테이너의 같은 스택 남은 용량 → 빈 칸. 들어간 만큼만 이동 */
  quickMove(instanceId: string, toCid: string): TxResult {
    const req = this.findStack(instanceId)?.qty ?? 0;
    return this.tx(req, (s) => {
      const found = findIn(s, instanceId);
      const t = s.containers.get(toCid);
      if (!found || !t) return fail(req, 'not_found');
      if (found.c.id === toCid) return fail(req, 'noop');
      const r = transfer(s, found.c, found.st, t);
      return r.moved > 0 ? ok(req, r.moved, r.moved < req ? r.reason : undefined) : fail(req, r.reason ?? 'no_space');
    });
  }

  /** 모두 획득: from 의 모든 스택을 to 로 (행 우선 순서). 들어가는 만큼만, 나머지는 남김 */
  takeAll(fromCid: string, toCid: string): TxResult {
    const f0 = this.s.containers.get(fromCid);
    const req = f0 ? f0.stacks.reduce((a, b) => a + b.qty, 0) : 0;
    return this.tx(req, (s) => {
      const from = s.containers.get(fromCid);
      const t = s.containers.get(toCid);
      if (!from || !t) return fail(req, 'not_found');
      if (from === t || req === 0) return fail(req, 'noop');
      let moved = 0;
      let reason: FailReason | undefined;
      const order = [...from.stacks].sort((a, b) => a.y - b.y || a.x - b.x);
      for (const st of order) {
        const r = transfer(s, from, st, t);
        moved += r.moved;
        if (r.reason) reason ??= r.reason;
      }
      return moved > 0 ? ok(req, moved, moved < req ? reason : undefined) : fail(req, reason ?? 'no_space');
    });
  }

  /**
   * 수량 분할: qty 개를 새 스택으로. 위치를 주면 그 위치(move 와 같은 규칙), 없으면 같은 컨테이너의 빈 칸.
   * qty 는 1 이상 (원본 수량 − 1) 이하의 정수. 새 스택 배치가 확보되기 전에는 원본을 차감하지 않는다
   */
  split(instanceId: string, qty: number, to?: { cid: string; x: number; y: number; rotated: boolean }): TxResult {
    const src0 = this.findStack(instanceId);
    if (!src0) return fail(qty, 'not_found');
    if (!isPosInt(qty) || qty >= src0.qty) return this.reject(fail(qty, 'invalid_qty'));
    if (to) return this.move(instanceId, to.cid, to.x, to.y, to.rotated, qty);
    return this.tx(qty, (s) => {
      const found = findIn(s, instanceId);
      if (!found) return fail(qty, 'not_found');
      const { c, st } = found;
      const spot = findSpot(c, getDef(st.itemId), null);
      if (!spot) return fail(qty, 'no_space');
      const id = `inst_${++s.nextInst}`;
      c.stacks.push({ instanceId: id, itemId: st.itemId, qty, containerId: c.id, x: spot.x, y: spot.y, rotated: spot.rotated });
      st.qty -= qty;
      return { ...ok(qty, qty), createdId: id };
    });
  }

  /**
   * 자동 정리: 같은 아이템 중첩 → 큰 면적 우선 → 결정적 순서(아이템 정의 순, 수량 많은 순)로 행 우선 빈 칸 탐색 → 필요 시 회전.
   * 빈 격자 사본에 전부 배치되는 경우에만 적용. 실패하면 배치·수량 모두 그대로. 무게·총수량·소유권 불변
   */
  sort(cid: string): TxResult {
    const c0 = this.s.containers.get(cid);
    const req = c0 ? c0.stacks.reduce((a, b) => a + b.qty, 0) : 0;
    return this.tx(req, (s) => {
      const c = s.containers.get(cid);
      if (!c) return fail(req, 'not_found');
      // 1) 같은 아이템 합치기 (기존 instanceId 를 id 순으로 재사용)
      const byItem = new Map<string, ItemStack[]>();
      for (const st of c.stacks) {
        const list = byItem.get(st.itemId) ?? [];
        list.push(st);
        byItem.set(st.itemId, list);
      }
      const merged: ItemStack[] = [];
      for (const [itemId, list] of byItem) {
        const max = getDef(itemId).maxStack;
        let total = list.reduce((a, b) => a + b.qty, 0);
        const ids = list.map((st) => st.instanceId).sort(idOrder);
        let k = 0;
        while (total > 0) {
          const q = Math.min(max, total);
          merged.push({ instanceId: ids[k++], itemId, qty: q, containerId: cid, x: -1, y: -1, rotated: false });
          total -= q;
        }
      }
      // 2) 큰 면적 → 아이템 정의 순 → 수량 많은 순
      merged.sort((a, b) => {
        const da = getDef(a.itemId);
        const db = getDef(b.itemId);
        return db.w * db.h - da.w * da.h || ITEM_IDS.indexOf(a.itemId) - ITEM_IDS.indexOf(b.itemId) || b.qty - a.qty || idOrder(a.instanceId, b.instanceId);
      });
      // 3) 빈 격자 사본에 배치 (회전 안 함 우선, 다음 회전). 하나라도 실패하면 전체 취소
      const tmp: Container = { ...c, stacks: [] };
      for (const st of merged) {
        const spot = findSpot(tmp, getDef(st.itemId), null);
        if (!spot) return fail(req, 'no_space');
        st.x = spot.x;
        st.y = spot.y;
        st.rotated = spot.rotated;
        tmp.stacks.push(st);
      }
      c.stacks = tmp.stacks;
      return ok(req, req);
    });
  }

  /** 버리기: 지정 수량을 월드 (x,y) 의 바닥 아이템으로. 위치가 없으면(null) 실패 → 원본 유지 */
  discard(instanceId: string, qty: number | undefined, spot: { x: number; y: number } | null): TxResult {
    const src0 = this.findStack(instanceId);
    const req = qty ?? src0?.qty ?? 0;
    return this.tx(req, (s) => {
      const found = findIn(s, instanceId);
      if (!found) return fail(req, 'not_found');
      const amount = qty ?? found.st.qty;
      if (!isPosInt(amount) || amount > found.st.qty) return fail(req, 'invalid_qty');
      if (!spot) return fail(req, 'no_world_spot');
      if (s.drops.size + 1 > WORLD_DROP.maxDrops) return fail(req, 'drop_limit');
      found.st.qty -= amount;
      if (found.st.qty === 0) found.c.stacks.splice(found.c.stacks.indexOf(found.st), 1);
      const id = `drop_${++s.nextDrop}`;
      s.drops.set(id, { id, itemId: found.st.itemId, qty: amount, x: spot.x, y: spot.y });
      return { ...ok(req, amount), createdId: id };
    });
  }

  /**
   * 사용 (붕대): 1개 소비 후 효과. HP 가득 참·사망·사용 불가 아이템이면 소비하지 않는다.
   * 소비 커밋이 성공한 경우에만 효과를 적용한다 (한 번의 호출 = 최대 1개)
   */
  use(instanceId: string, target: UseTarget): TxResult {
    const st0 = this.findStack(instanceId);
    if (!st0) return this.reject(fail(1, 'not_found'));
    const def = getDef(st0.itemId);
    if (!def.use) return this.reject(fail(1, 'cannot_use'));
    if (target.dead) return this.reject(fail(1, 'dead'));
    if (target.hp >= target.maxHp) return this.reject(fail(1, 'full_hp'));
    const r = this.tx(1, (s) => {
      const found = findIn(s, instanceId);
      if (!found) return fail(1, 'not_found');
      found.st.qty -= 1;
      if (found.st.qty === 0) found.c.stacks.splice(found.c.stacks.indexOf(found.st), 1);
      addLedger(s, found.st.itemId, -1);
      return ok(1, 1);
    });
    if (r.ok && def.use.kind === 'heal') target.heal(def.use.amount);
    return r;
  }

  /** (개발자) 컨테이너 비우기 */
  clearContainer(cid: string): TxResult {
    return this.tx(0, (s) => {
      const c = s.containers.get(cid);
      if (!c) return fail(0, 'not_found');
      let n = 0;
      for (const st of c.stacks) {
        addLedger(s, st.itemId, -st.qty);
        n += st.qty;
      }
      c.stacks = [];
      return ok(n, n);
    });
  }

  /** (개발자) 바닥 아이템 전체 제거 */
  clearDrops(): TxResult {
    return this.tx(0, (s) => {
      let n = 0;
      for (const d of s.drops.values()) {
        addLedger(s, d.itemId, -d.qty);
        n += d.qty;
      }
      s.drops.clear();
      return ok(n, n);
    });
  }

  /** 무결성 검사 (현재 상태). 문제없으면 null */
  validate(): string | null {
    this.lastIntegrity = checkState(this.s);
    return this.lastIntegrity;
  }

  /** 현재 배낭에 itemId 를 몇 개 더 넣을 수 있는지 (무게 기준) */
  private weightAllowance(c: Container, itemId: string): number {
    return weightAllowanceIn(c, itemId);
  }

  // ---------------------------------------------------------------- 트랜잭션 실행

  private reject(r: TxResult): TxResult {
    this.rejects++;
    return r;
  }

  private tx(_req: number, fn: (s: State) => TxResult): TxResult {
    if (this.busy) return this.reject(fail(_req, 'busy'));
    this.busy = true;
    try {
      const work = cloneState(this.s);
      const r = fn(work);
      if (!r.ok) return this.reject(r);
      const err = checkState(work);
      if (err) return this.reject({ ...fail(_req, 'integrity'), detail: err });
      this.s = sealState(work);
      this.version++;
      this.commits++;
      return r;
    } finally {
      this.busy = false;
    }
  }
}

// ================================================================ 순수 함수 (작업 사본에서만 호출)

function ok(requested: number, moved: number, reason?: FailReason): TxResult {
  return { ok: true, moved, requested, ...(reason ? { reason } : {}) };
}
function fail(requested: number, reason: FailReason): TxResult {
  return { ok: false, moved: 0, requested, reason };
}

function idOrder(a: string, b: string): number {
  const na = Number(a.slice(a.lastIndexOf('_') + 1));
  const nb = Number(b.slice(b.lastIndexOf('_') + 1));
  return na - nb || (a < b ? -1 : a > b ? 1 : 0);
}

/**
 * 커밋된 상태 봉인: 컨테이너·묶음 배열·묶음·바닥 아이템 객체를 동결하고 바닥 아이템은 읽기 전용 보기로 노출.
 * 읽기 API 가 내부 객체를 돌려줘도 외부에서 수량·위치를 바꿀 수 없다 (엄격 모드에서 TypeError).
 * 변경은 오직 tx() → cloneState() 사본에서만. 사본은 동결되지 않은 새 객체다.
 */
function sealState(s: State): State {
  for (const c of s.containers.values()) {
    for (const st of c.stacks) Object.freeze(st);
    Object.freeze(c.stacks);
    Object.freeze(c);
  }
  for (const d of s.drops.values()) Object.freeze(d);
  s.dropsView = new ReadonlyMapView(s.drops);
  return s;
}

class ReadonlyMapView<K, V> implements ReadonlyMap<K, V> {
  constructor(private readonly m: Map<K, V>) {
    Object.freeze(this);
  }
  get size(): number {
    return this.m.size;
  }
  get(k: K): V | undefined {
    return this.m.get(k);
  }
  has(k: K): boolean {
    return this.m.has(k);
  }
  keys(): MapIterator<K> {
    return this.m.keys();
  }
  values(): MapIterator<V> {
    return this.m.values();
  }
  entries(): MapIterator<[K, V]> {
    return this.m.entries();
  }
  forEach(fn: (v: V, k: K, map: ReadonlyMap<K, V>) => void): void {
    this.m.forEach((v, k) => fn(v, k, this));
  }
  [Symbol.iterator](): MapIterator<[K, V]> {
    return this.m.entries();
  }
}

function cloneState(s: State): State {
  const containers = new Map<string, Container>();
  for (const [k, c] of s.containers) containers.set(k, { ...c, stacks: c.stacks.map((st) => ({ ...st })) });
  const drops = new Map<string, WorldDrop>();
  for (const [k, d] of s.drops) drops.set(k, { ...d });
  return { containers, drops, ledger: new Map(s.ledger), nextInst: s.nextInst, nextDrop: s.nextDrop };
}

function addLedger(s: State, itemId: string, n: number): void {
  s.ledger.set(itemId, (s.ledger.get(itemId) ?? 0) + n);
}

function findIn(s: State, instanceId: string): { c: Container; st: ItemStack } | null {
  for (const c of s.containers.values()) for (const st of c.stacks) if (st.instanceId === instanceId) return { c, st };
  return null;
}

function containerWeight(c: Container): number {
  let g = 0;
  for (const st of c.stacks) g += st.qty * getDef(st.itemId).weightG;
  return g;
}

/** 배낭이면 절대 무게 한도까지 더 넣을 수 있는 개수, 그 외 컨테이너는 무제한 */
function weightAllowanceIn(c: Container, itemId: string): number {
  if (c.kind !== 'backpack') return Infinity;
  const left = WEIGHT.hardLimitG - containerWeight(c);
  return left <= 0 ? 0 : Math.floor(left / getDef(itemId).weightG);
}

function overlapping(c: Container, x: number, y: number, w: number, h: number, ignoreId: string | null): ItemStack[] {
  const out: ItemStack[] = [];
  for (const st of c.stacks) {
    if (st.instanceId === ignoreId) continue;
    const d = stackDims(st);
    if (x < st.x + d.w && x + w > st.x && y < st.y + d.h && y + h > st.y) out.push(st);
  }
  return out;
}

/** 결정적 빈 칸 탐색: 회전 안 함으로 행 우선 전체 → (정사각형이 아니면) 회전으로 행 우선 전체 */
function findSpot(c: Container, def: ItemDef, ignoreId: string | null): { x: number; y: number; rotated: boolean } | null {
  const rots = def.w === def.h ? [false] : [false, true];
  for (const rotated of rots) {
    const { w, h } = dimsOf(def, rotated);
    for (let y = 0; y + h <= c.rows; y++) {
      for (let x = 0; x + w <= c.cols; x++) {
        if (overlapping(c, x, y, w, h, ignoreId).length === 0) return { x, y, rotated };
      }
    }
  }
  return null;
}

/** 자동 배치 (생성·획득): 무게 한도 → 기존 스택 → 빈 칸. 들어간 수량과 남은 사유 */
function autoInsert(s: State, c: Container, itemId: string, qty: number): { moved: number; reason?: FailReason } {
  const def = getDef(itemId);
  const allowW = weightAllowanceIn(c, itemId);
  let left = Math.min(qty, allowW);
  const limitedByWeight = left < qty;
  const existing = c.stacks.filter((st) => st.itemId === itemId).sort((a, b) => a.y - b.y || a.x - b.x);
  for (const st of existing) {
    if (left <= 0) break;
    const n = Math.min(left, def.maxStack - st.qty);
    if (n > 0) {
      st.qty += n;
      left -= n;
    }
  }
  let noSpace = false;
  while (left > 0) {
    const spot = findSpot(c, def, null);
    if (!spot) {
      noSpace = true;
      break;
    }
    const n = Math.min(left, def.maxStack);
    c.stacks.push({ instanceId: `inst_${++s.nextInst}`, itemId, qty: n, containerId: c.id, x: spot.x, y: spot.y, rotated: spot.rotated });
    left -= n;
  }
  const placed = Math.min(qty, allowW) - left;
  const reason: FailReason | undefined = placed < qty ? (noSpace ? 'no_space' : limitedByWeight ? 'overweight' : undefined) : undefined;
  return { moved: placed, reason };
}

/** 스택 st 를 컨테이너 t 로 자동 이동 (빠른 이동·모두 획득). 원본은 이동한 만큼만 차감 */
function transfer(s: State, from: Container, st: ItemStack, t: Container): { moved: number; reason?: FailReason } {
  const r = autoInsert(s, t, st.itemId, st.qty);
  st.qty -= r.moved;
  if (st.qty === 0) from.stacks.splice(from.stacks.indexOf(st), 1);
  return r;
}

/** 전체 무결성 검사. 문제 목록 문자열 또는 null */
function checkState(s: State): string | null {
  const errs: string[] = [];
  const ids = new Set<string>();
  const totals = new Map<string, number>();
  for (const [cid, c] of s.containers) {
    if (c.id !== cid) errs.push(`container id ${cid}`);
    const occ = new Array<string | null>(c.cols * c.rows).fill(null);
    for (const st of c.stacks) {
      if (ids.has(st.instanceId)) errs.push(`dup ${st.instanceId}`);
      ids.add(st.instanceId);
      if (st.containerId !== cid) errs.push(`${st.instanceId} containerId ${st.containerId}≠${cid}`);
      const def = ITEM_DEFS[st.itemId];
      if (!def) {
        errs.push(`${st.instanceId} unknown item`);
        continue;
      }
      if (!Number.isInteger(st.qty) || st.qty < 1 || st.qty > def.maxStack) errs.push(`${st.instanceId} qty ${st.qty}`);
      const { w, h } = dimsOf(def, st.rotated);
      if (!Number.isInteger(st.x) || !Number.isInteger(st.y) || st.x < 0 || st.y < 0 || st.x + w > c.cols || st.y + h > c.rows) {
        errs.push(`${st.instanceId} bounds`);
        continue;
      }
      for (let y = st.y; y < st.y + h; y++) {
        for (let x = st.x; x < st.x + w; x++) {
          const k = y * c.cols + x;
          if (occ[k]) errs.push(`${st.instanceId} overlaps ${occ[k]}`);
          occ[k] = st.instanceId;
        }
      }
      totals.set(st.itemId, (totals.get(st.itemId) ?? 0) + st.qty);
    }
    if (c.kind === 'backpack' && containerWeight(c) > WEIGHT.hardLimitG) errs.push(`backpack weight ${containerWeight(c)}`);
  }
  for (const [id, d] of s.drops) {
    if (d.id !== id || ids.has(id)) errs.push(`drop id ${id}`);
    ids.add(id);
    if (!ITEM_DEFS[d.itemId] || !Number.isInteger(d.qty) || d.qty < 1 || d.qty > ITEM_DEFS[d.itemId].maxStack) errs.push(`drop ${id} qty ${d.qty}`);
    if (!Number.isFinite(d.x) || !Number.isFinite(d.y)) errs.push(`drop ${id} pos`);
    totals.set(d.itemId, (totals.get(d.itemId) ?? 0) + d.qty);
  }
  for (const itemId of ITEM_IDS) {
    const want = s.ledger.get(itemId) ?? 0;
    const got = totals.get(itemId) ?? 0;
    if (want !== got) errs.push(`ledger ${itemId} ${got}≠${want}`);
  }
  return errs.length ? errs.slice(0, 5).join('; ') : null;
}
