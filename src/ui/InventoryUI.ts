import { SfxName } from '../audio/SfxSynth';
import { CATEGORY_LABEL, INVENTORY_UI, ITEM_DEFS, RARITY, WEIGHT } from '../config/ItemSettings';
import { BACKPACK_ID, dimsOf, getDef, InventoryService, ItemStack, REASON_TEXT, TxResult } from '../items/InventoryService';

/** UI 가 월드·플레이어에 접근해야 하는 동작 (버리기 위치, 사용 대상, 효과음) */
export interface InventoryUIHost {
  readonly svc: InventoryService;
  iconUrl(itemId: string): string;
  /** 월드 버리기 (위치 탐색 + 생성). 위치가 없으면 실패, 원본 유지 */
  discard(instanceId: string, qty?: number): TxResult;
  /** 사용 (붕대) */
  use(instanceId: string): TxResult;
  sfx(name: SfxName): void;
  /** 창이 닫힘 (월드 입력 복구) */
  onClosed(): void;
}

interface DragState {
  id: string;
  fromCid: string;
  rotated: boolean;
  /** 잡은 지점 (아이템 상자 기준 비율 0~1) */
  fx: number;
  fy: number;
  ghost: HTMLDivElement;
  /** 현재 대상 */
  target: { kind: 'grid'; cid: string; x: number; y: number; result: string } | { kind: 'zone' } | null;
}

const kg = (g: number) => (g / 1000).toFixed(1);

/**
 * 배낭(+ 상자) 인벤토리 UI. DOM 오버레이 (캔버스 위). 데이터를 소유하지 않으며 모든 변경은 InventoryService 트랜잭션으로.
 *
 * 조작 (지시서 8절)
 *  - 드래그 앤 드롭: 컨테이너 내부·사이 이동 / 드래그 중 R: 90° 회전 / 버리기 영역에 놓기: 월드 드롭
 *  - Shift+좌클릭: 열린 다른 컨테이너로 빠른 이동 / Ctrl+좌클릭: 수량 분할 팝업 / 우클릭: 상세·사용·버리기 메뉴
 *  - ESC (UIScene → handleEscape): 드래그·팝업 취소 → 창 닫기 → (닫혀 있으면) 기존 일시정지
 *  - 버리기 영역 외의 무효 드롭은 취소 (UI 밖으로 끌어냈다고 버리지 않음)
 * 좌표: 격자 요소의 실제 화면 사각형(getBoundingClientRect)으로 칸을 계산 → 창 크기·배율이 바뀌어도 일치
 */
export class InventoryUI {
  private readonly root: HTMLDivElement;
  private readonly wrap: HTMLDivElement;
  private readonly bpPanel: HTMLDivElement;
  private readonly lootPanel: HTMLDivElement;
  private readonly bpGrid: HTMLDivElement;
  private readonly lootGrid: HTMLDivElement;
  private readonly weightLine: HTMLDivElement;
  private readonly penaltyLine: HTMLDivElement;
  private readonly lootTitle: HTMLDivElement;
  private readonly zone: HTMLDivElement;
  private readonly msg: HTMLDivElement;
  private readonly tip: HTMLDivElement;
  private readonly menu: HTMLDivElement;
  private readonly popup: HTMLDivElement;
  private readonly style: HTMLStyleElement;

  private openState = false;
  private loot: string | null = null;
  private renderedVersion = -1;
  private drag: DragState | null = null;
  private pending: { id: string; cid: string; sx: number; sy: number; fx: number; fy: number } | null = null;
  private menuFor: string | null = null;
  private popupFor: string | null = null;
  private msgUntil = 0;
  private paused = false;
  /** 마지막 동작 결과 (테스트·디버그) */
  lastResult: TxResult | null = null;
  lastMessage = '';
  /** 사용 요청 횟수 (중복 입력 검증용) */
  useRequests = 0;

  private readonly onMove = (e: PointerEvent) => this.pointerMove(e);
  private readonly onUp = (e: PointerEvent) => this.pointerUp(e);
  private readonly onKey = (e: KeyboardEvent) => this.keyDown(e);
  private readonly onResize = () => this.fitScale();

  constructor(parent: HTMLElement, private readonly host: InventoryUIHost) {
    if (getComputedStyle(parent).position === 'static') parent.style.position = 'relative';
    this.style = document.createElement('style');
    this.style.textContent = CSS;
    document.head.appendChild(this.style);

    this.root = el('div', 'inv-root');
    this.root.style.display = 'none';
    parent.appendChild(this.root);
    this.wrap = el('div', 'inv-wrap', this.root);

    // ---- 배낭
    this.bpPanel = el('div', 'inv-panel', this.wrap);
    const bh = el('div', 'inv-head', this.bpPanel);
    el('div', 'inv-title', bh).textContent = '배낭';
    this.weightLine = el('div', 'inv-weight', bh);
    this.penaltyLine = el('div', 'inv-penalty', this.bpPanel);
    this.bpGrid = this.makeGrid(BACKPACK_ID, this.bpPanel);
    const bb = el('div', 'inv-buttons', this.bpPanel);
    this.button(bb, '자동 정리', 'sort-bp', () => this.sort(BACKPACK_ID));
    this.button(bb, '닫기 [Tab]', 'close', () => this.close());
    this.zone = el('div', 'inv-zone', this.bpPanel);
    this.zone.dataset.dropzone = '1';
    this.zone.textContent = '버리기: 여기로 끌어 놓기';
    this.msg = el('div', 'inv-msg', this.bpPanel);

    // ---- 상자
    this.lootPanel = el('div', 'inv-panel inv-loot', this.wrap);
    const lh = el('div', 'inv-head', this.lootPanel);
    this.lootTitle = el('div', 'inv-title', lh);
    this.lootGrid = this.makeGrid('', this.lootPanel);
    const lb = el('div', 'inv-buttons', this.lootPanel);
    this.button(lb, '모두 획득', 'take-all', () => this.takeAll());
    this.button(lb, '자동 정리', 'sort-loot', () => this.loot && this.sort(this.loot));

    this.tip = el('div', 'inv-tip', this.root);
    this.menu = el('div', 'inv-menu', this.root);
    this.popup = el('div', 'inv-popup', this.root);
    this.hideFloating();

    // 입력: 패널에서 일어난 마우스 이벤트는 게임(Phaser 창 리스너)으로 전파하지 않는다 → 클릭이 사격이 되지 않음
    for (const t of ['mousedown', 'mouseup', 'click', 'wheel', 'pointerdown'] as const) {
      this.root.addEventListener(t, (e) => {
        if (t === 'mousedown' && !(e.target instanceof HTMLInputElement)) e.preventDefault(); // 포커스·텍스트 선택 방지
        e.stopPropagation();
      });
    }
    this.root.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const item = (e.target as HTMLElement).closest<HTMLElement>('[data-inst]');
      if (item && !this.drag) this.openMenu(item.dataset.inst!, e.clientX, e.clientY);
      else this.closeMenu();
    });
    this.root.addEventListener('pointerdown', (e) => this.pointerDown(e), true);
    this.root.addEventListener('pointerover', (e) => this.hover(e));
    this.root.addEventListener('pointerout', (e) => {
      if ((e.target as HTMLElement).closest('[data-inst]')) this.tip.style.display = 'none';
    });
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('resize', this.onResize);
  }

  // ================================================================ 공개

  get isOpen(): boolean {
    return this.openState;
  }
  get lootCid(): string | null {
    return this.loot;
  }
  get dragging(): boolean {
    return this.drag !== null;
  }
  get popupOpen(): boolean {
    return this.popupFor !== null || this.menuFor !== null;
  }
  /** 테스트용 상태 요약 */
  debugState() {
    return { open: this.openState, loot: this.loot, dragging: !!this.drag, dragRotated: this.drag?.rotated ?? null, target: this.drag?.target ?? null, menu: this.menuFor, popup: this.popupFor, paused: this.paused, msg: this.lastMessage };
  }

  open(lootCid: string | null = null): void {
    this.cancelDrag();
    this.closeMenu();
    this.closePopup();
    this.loot = lootCid;
    this.openState = true;
    this.root.style.display = '';
    this.root.parentElement?.classList.add('inv-open');
    this.lootPanel.style.display = lootCid ? '' : 'none';
    this.lootGrid.dataset.cid = lootCid ?? '';
    this.renderedVersion = -1;
    this.render();
    this.fitScale();
    this.host.sfx('uiOpen');
  }

  close(): void {
    if (!this.openState) return;
    this.cancelDrag();
    this.closeMenu();
    this.closePopup();
    this.tip.style.display = 'none';
    this.openState = false;
    this.loot = null;
    this.root.style.display = 'none';
    this.root.parentElement?.classList.remove('inv-open');
    this.host.sfx('uiClose');
    this.host.onClosed();
  }

  /** ESC 순서: 드래그 취소 → 팝업·메뉴 닫기 → 창 닫기. 처리했으면 true (일시정지로 넘기지 않음) */
  handleEscape(): boolean {
    if (this.drag || this.pending) {
      this.cancelDrag();
      return true;
    }
    if (this.popupFor || this.menuFor) {
      this.closePopup();
      this.closeMenu();
      return true;
    }
    if (this.openState) {
      this.close();
      return true;
    }
    return false;
  }

  /** 드래그 취소: 아무것도 바꾸지 않는다 (놓기 전에는 서비스 상태를 건드리지 않음) */
  cancelDrag(): void {
    this.pending = null;
    if (!this.drag) return;
    this.drag.ghost.remove();
    this.drag = null;
    this.clearPreview();
    this.zone.classList.remove('hot');
    this.renderedVersion = -1;
    this.render();
  }

  /** 일시정지(포커스 상실)·사망 등: 드래그·팝업 취소, 조작 잠금 */
  setPaused(p: boolean): void {
    this.paused = p;
    if (p) {
      this.cancelDrag();
      this.closeMenu();
      this.closePopup();
    }
    this.root.classList.toggle('paused', p);
  }

  /** 매 프레임: 서비스가 바뀌었으면 다시 그림, 메시지 만료 */
  update(): void {
    if (!this.openState) return;
    if (this.host.svc.version !== this.renderedVersion) this.render();
    if (this.msgUntil && performance.now() > this.msgUntil) {
      this.msg.textContent = '';
      this.msgUntil = 0;
    }
    // 메뉴·팝업 대상이 사라졌으면 닫기 (다른 경로로 소모된 경우)
    if (this.menuFor && !this.host.svc.findStack(this.menuFor)) this.closeMenu();
    if (this.popupFor && !this.host.svc.findStack(this.popupFor)) this.closePopup();
  }

  toast(text: string, kind: 'ok' | 'warn' = 'ok'): void {
    this.lastMessage = text;
    this.msg.textContent = text;
    this.msg.className = `inv-msg ${kind}`;
    this.msgUntil = performance.now() + INVENTORY_UI.toastSec * 1000;
  }

  /** 결과를 메시지·효과음으로 (외부에서 획득 등에 재사용) */
  report(r: TxResult, verb: string, itemId?: string): void {
    this.lastResult = r;
    const name = itemId ? ITEM_DEFS[itemId]?.name ?? '' : '';
    if (!r.ok) {
      if (r.reason === 'noop') return;
      this.toast(`${verb} 실패: ${REASON_TEXT[r.reason ?? 'integrity']}`, 'warn');
      this.host.sfx('itemFail');
      return;
    }
    const left = r.requested - r.moved;
    const part = left > 0 && r.reason ? ` (${left}개 남음: ${REASON_TEXT[r.reason]})` : '';
    this.toast(`${name ? name + ' ' : ''}${r.moved}개 ${verb}${part}`, left > 0 ? 'warn' : 'ok');
  }

  destroy(): void {
    this.cancelDrag();
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('resize', this.onResize);
    this.root.parentElement?.classList.remove('inv-open');
    this.root.remove();
    this.style.remove();
  }

  // ================================================================ 그리기

  private render(): void {
    const svc = this.host.svc;
    this.renderedVersion = svc.version;
    this.renderGrid(this.bpGrid, BACKPACK_ID);
    if (this.loot) {
      this.renderGrid(this.lootGrid, this.loot);
      this.lootTitle.textContent = svc.container(this.loot)?.label ?? '';
    }
    const w = svc.weightG();
    const t = svc.tier(w);
    this.weightLine.innerHTML = `무게 <b style="color:${t.color}">${kg(w)}</b> / ${kg(WEIGHT.baseG)} kg <span class="dim">(한도 ${kg(WEIGHT.hardLimitG)})</span> · 점유 ${svc.occupiedCells(BACKPACK_ID)}/${svc.backpack.cols * svc.backpack.rows}칸`;
    this.penaltyLine.innerHTML =
      t.key === 'normal'
        ? `<span style="color:${t.color}">${t.label}</span> · 이동·달리기 SP 페널티 없음`
        : `<span style="color:${t.color}">${t.label}</span> · 이동 ×${t.speedMul.toFixed(2)} · 달리기 SP ×${t.sprintSpMul.toFixed(2)}`;
  }

  private makeGrid(cid: string, parent: HTMLElement): HTMLDivElement {
    const g = el('div', 'inv-grid', parent);
    g.dataset.grid = '1';
    g.dataset.cid = cid;
    return g;
  }

  private renderGrid(g: HTMLDivElement, cid: string): void {
    const c = this.host.svc.container(cid);
    if (!c) return;
    const cell = INVENTORY_UI.cellPx;
    g.style.width = `${c.cols * cell}px`;
    g.style.height = `${c.rows * cell}px`;
    g.style.backgroundSize = `${cell}px ${cell}px`;
    g.dataset.cols = String(c.cols);
    g.dataset.rows = String(c.rows);
    g.querySelectorAll('[data-inst]').forEach((n) => n.remove());
    for (const st of c.stacks) {
      const d = this.itemEl(st, cell);
      d.style.left = `${st.x * cell}px`;
      d.style.top = `${st.y * cell}px`;
      if (this.drag?.id === st.instanceId) d.classList.add('lifted');
      g.appendChild(d);
    }
  }

  private itemEl(st: Readonly<ItemStack>, cell: number, rotated = st.rotated): HTMLDivElement {
    const def = getDef(st.itemId);
    const { w, h } = dimsOf(def, rotated);
    const d = el('div', 'inv-item');
    d.dataset.inst = st.instanceId;
    d.style.width = `${w * cell}px`;
    d.style.height = `${h * cell}px`;
    d.style.borderColor = RARITY[def.rarity].color;
    const img = document.createElement('img');
    img.src = this.host.iconUrl(st.itemId);
    img.draggable = false;
    // 회전: 원본(회전 안 함) 크기로 두고 가운데 기준 90° 회전
    const iw = def.w * cell - 6;
    const ih = def.h * cell - 6;
    img.style.width = `${iw}px`;
    img.style.height = `${ih}px`;
    img.style.left = `${(w * cell - iw) / 2}px`;
    img.style.top = `${(h * cell - ih) / 2}px`;
    if (rotated) img.style.transform = 'rotate(90deg)';
    d.appendChild(img);
    if (def.maxStack > 1) el('span', 'inv-qty', d).textContent = String(st.qty);
    return d;
  }

  /** 화면이 작으면 전체를 축소 (좌표는 격자 실제 사각형 기준이라 그대로 맞음) */
  private fitScale(): void {
    this.wrap.style.transform = '';
    const r = this.wrap.getBoundingClientRect();
    const s = Math.min(1, (window.innerWidth - 24) / Math.max(1, r.width), (window.innerHeight - 24) / Math.max(1, r.height));
    if (s < 1) this.wrap.style.transform = `scale(${s.toFixed(3)})`;
  }

  // ================================================================ 마우스

  private pointerDown(e: PointerEvent): void {
    if (this.paused) return;
    const target = e.target as HTMLElement;
    if (!target.closest('.inv-menu')) this.closeMenu();
    if (e.button !== 0) return;
    const item = target.closest<HTMLElement>('[data-inst]');
    if (!item || this.drag) return;
    const id = item.dataset.inst!;
    const cid = (item.closest('[data-grid]') as HTMLElement | null)?.dataset.cid ?? '';
    if (e.shiftKey) {
      this.quickMove(id, cid);
      return;
    }
    if (e.ctrlKey || e.metaKey) {
      this.openSplit(id, e.clientX, e.clientY);
      return;
    }
    const r = item.getBoundingClientRect();
    this.pending = { id, cid, sx: e.clientX, sy: e.clientY, fx: (e.clientX - r.left) / r.width, fy: (e.clientY - r.top) / r.height };
  }

  private pointerMove(e: PointerEvent): void {
    this.pointerAt = { x: e.clientX, y: e.clientY };
    if (this.pending && !this.drag) {
      if (Math.hypot(e.clientX - this.pending.sx, e.clientY - this.pending.sy) < INVENTORY_UI.dragThresholdPx) return;
      this.startDrag();
    }
    if (this.drag) this.updateDrag(e.clientX, e.clientY);
  }

  private pointerUp(e: PointerEvent): void {
    if (this.drag) {
      this.updateDrag(e.clientX, e.clientY);
      this.drop();
    }
    this.pending = null;
  }

  private startDrag(): void {
    const p = this.pending!;
    this.pending = null;
    const st = this.host.svc.findStack(p.id);
    if (!st) return;
    this.tip.style.display = 'none';
    const ghost = el('div', 'inv-ghost', this.root);
    this.drag = { id: p.id, fromCid: p.cid, rotated: st.rotated, fx: p.fx, fy: p.fy, ghost, target: null };
    this.buildGhost();
    this.renderedVersion = -1;
    this.render();
  }

  private buildGhost(): void {
    const d = this.drag!;
    const st = this.host.svc.findStack(d.id);
    if (!st) return;
    d.ghost.innerHTML = '';
    const cell = this.cellPx(this.bpGrid);
    d.ghost.appendChild(this.itemEl(st, cell, d.rotated));
  }

  private updateDrag(x: number, y: number): void {
    const d = this.drag!;
    const st = this.host.svc.findStack(d.id);
    if (!st) {
      this.cancelDrag();
      return;
    }
    const def = getDef(st.itemId);
    const { w, h } = dimsOf(def, d.rotated);
    const cell = this.cellPx(this.bpGrid);
    d.ghost.style.left = `${x - d.fx * w * cell}px`;
    d.ghost.style.top = `${y - d.fy * h * cell}px`;
    this.clearPreview();
    this.zone.classList.remove('hot');
    d.target = null;
    const under = document.elementsFromPoint(x, y).find((n) => !d.ghost.contains(n)) as HTMLElement | undefined;
    if (!under) return;
    if (under.closest('[data-dropzone]')) {
      d.target = { kind: 'zone' };
      this.zone.classList.add('hot');
      return;
    }
    const grid = under.closest<HTMLElement>('[data-grid]');
    if (!grid || !grid.dataset.cid) return;
    const cid = grid.dataset.cid;
    const gr = grid.getBoundingClientRect();
    const gc = gr.width / Number(grid.dataset.cols);
    const tx = Math.round((x - d.fx * w * gc - gr.left) / gc);
    const ty = Math.round((y - d.fy * h * gc - gr.top) / gc);
    const result = this.host.svc.previewPlace(d.id, cid, tx, ty, d.rotated);
    d.target = { kind: 'grid', cid, x: tx, y: ty, result };
    // 점유 공간 미리보기 (격자 안쪽만 그림)
    const pv = el('div', `inv-preview ${result === 'ok' ? 'ok' : result === 'merge' ? 'merge' : result === 'noop' ? 'noop' : 'bad'}`, grid);
    const base = INVENTORY_UI.cellPx;
    const cx0 = Math.max(0, tx);
    const cy0 = Math.max(0, ty);
    const cx1 = Math.min(Number(grid.dataset.cols), tx + w);
    const cy1 = Math.min(Number(grid.dataset.rows), ty + h);
    pv.style.left = `${cx0 * base}px`;
    pv.style.top = `${cy0 * base}px`;
    pv.style.width = `${Math.max(0, cx1 - cx0) * base}px`;
    pv.style.height = `${Math.max(0, cy1 - cy0) * base}px`;
  }

  private drop(): void {
    const d = this.drag!;
    const target = d.target;
    const id = d.id;
    const rotated = d.rotated;
    const itemId = this.host.svc.findStack(id)?.itemId;
    d.ghost.remove();
    this.drag = null;
    this.clearPreview();
    this.zone.classList.remove('hot');
    this.renderedVersion = -1;
    if (!target) {
      // 무효 위치: 취소 (원래 상태 그대로)
      this.render();
      return;
    }
    if (target.kind === 'zone') {
      const r = this.host.discard(id);
      this.report(r, '버림', itemId);
      this.render();
      return;
    }
    const r = this.host.svc.move(id, target.cid, target.x, target.y, rotated);
    if (r.ok) this.host.sfx('itemMove');
    if (!r.ok || r.moved < r.requested) this.report(r, '이동', itemId);
    else this.lastResult = r;
    this.render();
  }

  private clearPreview(): void {
    this.root.querySelectorAll('.inv-preview').forEach((n) => n.remove());
  }

  private keyDown(e: KeyboardEvent): void {
    if (!this.openState) return;
    if (e.code === 'KeyR' && this.drag) {
      // 드래그 중 R: 90° 회전 (재장전은 GameScene 에서 이미 차단). 잡은 지점은 같은 상대 위치로
      const d = this.drag;
      d.rotated = !d.rotated;
      [d.fx, d.fy] = [1 - d.fy, d.fx];
      this.buildGhost();
      const p = this.lastPointer;
      if (p) this.updateDrag(p.x, p.y);
    } else if (e.code === 'Enter' && this.popupFor) {
      this.confirmSplit();
    }
  }

  private get lastPointer(): { x: number; y: number } | null {
    return this.pointerAt;
  }
  private pointerAt: { x: number; y: number } | null = null;

  private hover(e: PointerEvent): void {
    this.pointerAt = { x: e.clientX, y: e.clientY };
    if (this.drag || this.menuFor || this.popupFor) return;
    const item = (e.target as HTMLElement).closest<HTMLElement>('[data-inst]');
    if (!item) return;
    this.showTip(item.dataset.inst!, e.clientX, e.clientY);
  }

  private showTip(id: string, x: number, y: number): void {
    const st = this.host.svc.findStack(id);
    if (!st) return;
    const def = getDef(st.itemId);
    const r = RARITY[def.rarity];
    const { w, h } = dimsOf(def, st.rotated);
    const use = def.use ? `<div class="use">사용: HP ${def.use.amount} 회복 (우클릭 → 사용)</div>` : '';
    this.tip.innerHTML =
      `<div class="name" style="color:${r.color}">${def.name}</div>` +
      `<div class="dim">${r.label} · ${CATEGORY_LABEL[def.category]} · ${w}×${h}칸${st.rotated ? ' (회전)' : ''}</div>` +
      `<div>${def.desc}</div>` +
      `<div>수량 ${st.qty} / ${def.maxStack}</div>` +
      `<div>무게 개당 ${kg(def.weightG)}kg · 합계 ${kg(def.weightG * st.qty)}kg</div>` +
      use;
    this.tip.style.display = 'block';
    this.placeFloating(this.tip, x + 14, y + 14);
  }

  // ================================================================ 동작

  private otherCid(cid: string): string | null {
    if (cid === BACKPACK_ID) return this.loot;
    return BACKPACK_ID;
  }

  private quickMove(id: string, cid: string): void {
    const to = this.otherCid(cid);
    if (!to) {
      this.toast('열린 다른 보관함이 없음', 'warn');
      this.host.sfx('itemFail');
      return;
    }
    const itemId = this.host.svc.findStack(id)?.itemId;
    const r = this.host.svc.quickMove(id, to);
    if (r.ok) this.host.sfx('itemMove');
    this.report(r, '이동', itemId);
  }

  private sort(cid: string): void {
    const r = this.host.svc.sort(cid);
    if (r.ok) {
      this.host.sfx('itemMove');
      this.toast('정리 완료');
    } else if (r.reason !== 'noop') {
      this.toast(`정리 실패: ${REASON_TEXT[r.reason ?? 'integrity']} (배치 유지)`, 'warn');
      this.host.sfx('itemFail');
    }
    this.lastResult = r;
  }

  private takeAll(): void {
    if (!this.loot) return;
    const r = this.host.svc.takeAll(this.loot, BACKPACK_ID);
    if (r.ok) this.host.sfx('pickup');
    if (r.reason === 'noop') {
      this.toast('상자가 비어 있음');
      this.lastResult = r;
      return;
    }
    this.report(r, '획득');
  }

  // ---- 우클릭 메뉴
  private openMenu(id: string, x: number, y: number): void {
    if (this.paused) return;
    const st = this.host.svc.findStack(id);
    if (!st) return;
    this.closePopup();
    this.tip.style.display = 'none';
    const def = getDef(st.itemId);
    this.menuFor = id;
    this.menu.innerHTML = '';
    const title = el('div', 'title', this.menu);
    title.textContent = `${def.name} ×${st.qty}`;
    title.style.color = RARITY[def.rarity].color;
    if (def.use) this.menuItem('사용', 'use', () => this.useItem(id));
    this.menuItem('버리기', 'discard', () => this.report(this.host.discard(id), '버림', st.itemId));
    if (st.qty > 1) this.menuItem('1개 버리기', 'discard-one', () => this.report(this.host.discard(id, 1), '버림', st.itemId));
    if (st.qty > 1) this.menuItem('나누기…', 'split', () => this.openSplit(id, x, y));
    this.menuItem('상세', 'detail', () => this.showTip(id, x, y));
    this.menu.style.display = 'block';
    this.placeFloating(this.menu, x, y);
  }

  private menuItem(label: string, key: string, fn: () => void): void {
    const b = el('div', 'item', this.menu);
    b.textContent = label;
    b.dataset.action = key;
    // 한 번 누르면 메뉴가 먼저 닫힌다 → 같은 메뉴로 중복 실행 불가
    b.addEventListener('click', () => {
      if (!this.menuFor) return;
      this.closeMenu();
      fn();
    });
  }

  private closeMenu(): void {
    this.menuFor = null;
    this.menu.style.display = 'none';
  }

  private useItem(id: string): void {
    this.useRequests++;
    const st = this.host.svc.findStack(id);
    const r = this.host.use(id);
    this.lastResult = r;
    if (r.ok) this.toast(`${st ? ITEM_DEFS[st.itemId].name : ''} 사용`);
    else this.report(r, '사용');
  }

  // ---- 분할 팝업 (수량 선택)
  private openSplit(id: string, x: number, y: number): void {
    const st = this.host.svc.findStack(id);
    if (!st || this.paused) return;
    this.closeMenu();
    this.tip.style.display = 'none';
    if (st.qty < 2) {
      this.toast('나눌 수량이 없음 (2개 이상)', 'warn');
      this.host.sfx('itemFail');
      return;
    }
    this.popupFor = id;
    const def = getDef(st.itemId);
    this.popup.innerHTML = '';
    el('div', 'title', this.popup).textContent = `${def.name} 나누기 (${st.qty}개)`;
    const row = el('div', 'row', this.popup);
    const minus = el('div', 'btn small', row);
    minus.textContent = '−';
    const range = document.createElement('input');
    range.type = 'range';
    range.min = '1';
    range.max = String(st.qty - 1);
    range.step = '1';
    range.value = String(Math.floor(st.qty / 2));
    row.appendChild(range);
    const plus = el('div', 'btn small', row);
    plus.textContent = '+';
    const val = el('div', 'val', row);
    const sync = () => (val.textContent = `${range.value}개`);
    sync();
    range.addEventListener('input', sync);
    minus.addEventListener('click', () => {
      range.value = String(Math.max(1, Number(range.value) - 1));
      sync();
    });
    plus.addEventListener('click', () => {
      range.value = String(Math.min(st.qty - 1, Number(range.value) + 1));
      sync();
    });
    const btns = el('div', 'row', this.popup);
    const okB = el('div', 'btn', btns);
    okB.textContent = '나누기 [Enter]';
    okB.dataset.action = 'split-ok';
    okB.addEventListener('click', () => this.confirmSplit());
    const cancel = el('div', 'btn', btns);
    cancel.textContent = '취소 [Esc]';
    cancel.dataset.action = 'split-cancel';
    cancel.addEventListener('click', () => this.closePopup());
    this.popup.style.display = 'block';
    this.placeFloating(this.popup, x, y);
  }

  private confirmSplit(): void {
    const id = this.popupFor;
    if (!id) return;
    const range = this.popup.querySelector('input') as HTMLInputElement | null;
    const n = Number(range?.value);
    this.closePopup();
    const itemId = this.host.svc.findStack(id)?.itemId;
    const r = this.host.svc.split(id, n);
    if (r.ok) this.host.sfx('itemMove');
    this.report(r, '나눔', itemId);
  }

  private closePopup(): void {
    this.popupFor = null;
    this.popup.style.display = 'none';
  }

  private hideFloating(): void {
    this.tip.style.display = 'none';
    this.menu.style.display = 'none';
    this.popup.style.display = 'none';
  }

  private placeFloating(n: HTMLElement, x: number, y: number): void {
    const pr = this.root.getBoundingClientRect();
    n.style.left = '0px';
    n.style.top = '0px';
    const r = n.getBoundingClientRect();
    const lx = Math.min(x - pr.left, pr.width - r.width - 4);
    const ly = Math.min(y - pr.top, pr.height - r.height - 4);
    n.style.left = `${Math.max(4, lx)}px`;
    n.style.top = `${Math.max(4, ly)}px`;
  }

  private cellPx(grid: HTMLElement): number {
    const r = grid.getBoundingClientRect();
    const cols = Number(grid.dataset.cols) || 1;
    return r.width > 0 ? r.width / cols : INVENTORY_UI.cellPx;
  }

  private button(parent: HTMLElement, label: string, key: string, fn: () => void): void {
    const b = el('div', 'btn', parent);
    b.textContent = label;
    b.dataset.action = key;
    b.addEventListener('click', () => {
      if (!this.paused) fn();
    });
  }
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  n.className = cls;
  parent?.appendChild(n);
  return n;
}

const CSS = `
.inv-open canvas{cursor:default!important}
.inv-root{position:absolute;inset:0;z-index:20;font:12px/1.35 monospace;color:#e8e8e8;pointer-events:none;user-select:none;-webkit-user-select:none}
.inv-root.paused .inv-wrap{opacity:.55;pointer-events:none}
.inv-wrap{position:absolute;left:50%;top:50%;translate:-50% -50%;display:flex;gap:16px;align-items:flex-start;pointer-events:auto;transform-origin:center}
.inv-panel{background:rgba(20,16,26,.94);border:2px solid #4a4058;box-shadow:0 0 0 2px #0c0a10;padding:10px;min-width:200px}
.inv-head{display:flex;flex-direction:column;gap:2px;margin-bottom:4px}
.inv-title{font-size:14px;font-weight:bold;color:#ffd23f}
.inv-weight b{font-size:13px}
.inv-penalty{margin-bottom:6px;color:#c8c0d4}
.dim{color:#8c8498}
.inv-grid{position:relative;background-color:#15111b;background-image:linear-gradient(#2c2636 1px,transparent 1px),linear-gradient(90deg,#2c2636 1px,transparent 1px);border:1px solid #3a3346}
.inv-item{position:absolute;box-sizing:border-box;border:2px solid #888;background:rgba(40,34,50,.92);cursor:grab}
.inv-item:hover{background:rgba(70,60,90,.95)}
.inv-item.lifted{opacity:.3}
.inv-item img{position:absolute;image-rendering:pixelated;pointer-events:none}
.inv-qty{position:absolute;right:2px;bottom:0;font-size:11px;font-weight:bold;color:#fff;text-shadow:1px 1px 0 #000,-1px 0 0 #000}
.inv-ghost{position:fixed;left:0;top:0;pointer-events:none;z-index:30;opacity:.9}
.inv-ghost .inv-item{position:relative;cursor:grabbing}
.inv-preview{position:absolute;pointer-events:none;box-sizing:border-box;border:2px solid}
.inv-preview.ok{background:rgba(80,220,110,.25);border-color:#5fd46b}
.inv-preview.merge{background:rgba(255,210,63,.25);border-color:#ffd23f}
.inv-preview.noop{background:rgba(200,200,200,.12);border-color:#aaa}
.inv-preview.bad{background:rgba(255,70,70,.28);border-color:#ff5a5a}
.inv-buttons{display:flex;gap:6px;margin-top:8px}
.btn{padding:3px 8px;border:1px solid #6a5f7a;background:#2c2636;cursor:pointer;white-space:nowrap}
.btn:hover{background:#43395a}
.btn.small{padding:1px 7px}
.inv-zone{margin-top:8px;padding:8px;border:2px dashed #6a5f7a;text-align:center;color:#a99fb8}
.inv-zone.hot{border-color:#ff8a2a;color:#ffb26a;background:rgba(255,120,40,.12)}
.inv-msg{min-height:16px;margin-top:6px}
.inv-msg.warn{color:#ffb26a}
.inv-msg.ok{color:#8fe39a}
.inv-tip,.inv-menu,.inv-popup{position:absolute;pointer-events:auto;background:rgba(12,10,16,.97);border:2px solid #6a5f7a;padding:6px 8px;max-width:260px;z-index:25}
.inv-tip{pointer-events:none}
.inv-tip .name{font-weight:bold;font-size:13px}
.inv-tip .use{color:#8fe39a}
.inv-menu .title,.inv-popup .title{font-weight:bold;margin-bottom:4px}
.inv-menu .item{padding:2px 6px;cursor:pointer}
.inv-menu .item:hover{background:#43395a}
.inv-popup .row{display:flex;gap:6px;align-items:center;margin-top:4px}
.inv-popup input{width:120px}
.inv-popup .val{min-width:36px;text-align:right}
`;
