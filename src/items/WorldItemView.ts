import Phaser from 'phaser';
import { TextureKeys } from '../assets/AssetKeys';
import { DEPTH } from '../config/GameSettings';
import { INTERACT, ITEM_DEFS, RARITY, WORLD_DROP } from '../config/ItemSettings';
import { InventoryService } from './InventoryService';

interface DropDisplay {
  icon: Phaser.GameObjects.Image;
  marker: Phaser.GameObjects.Image;
  itemId: string;
}

/**
 * 바닥 아이템 표시 (서비스 상태를 읽어 그리기만 함). 아이콘 + 등급 색 표시, 가까운 것만 이름·수량.
 * 표시 오브젝트는 풀링해 재사용한다 (생성·획득 반복 시 누수 없음). 충돌체 없음 → 이동을 막지 않는다.
 */
export class WorldItemView {
  private readonly shown = new Map<string, DropDisplay>();
  private readonly pool: DropDisplay[] = [];
  private readonly labels: Phaser.GameObjects.Text[] = [];
  private readonly prompt: Phaser.GameObjects.Text;
  private version = -1;
  /** 새로 생긴 바닥 아이템 (등장 연출용, sync 가 채우고 호출자가 비운다) */
  readonly appeared: string[] = [];
  private firstSync = true;

  constructor(private readonly scene: Phaser.Scene, private readonly svc: InventoryService) {
    const style = { fontFamily: 'monospace', fontSize: '8px', color: '#ffffff', stroke: '#1a1420', strokeThickness: 2, resolution: 2 };
    for (let i = 0; i < INTERACT.maxLabels; i++) this.labels.push(scene.add.text(0, 0, '', style).setOrigin(0.5, 1).setDepth(DEPTH.overlayFx - 2).setVisible(false));
    this.prompt = scene.add
      .text(0, 0, '', { ...style, fontSize: '9px', color: '#ffe486', backgroundColor: 'rgba(16,12,20,0.75)', padding: { x: 3, y: 1 }, strokeThickness: 0 })
      .setOrigin(0.5, 1)
      .setDepth(DEPTH.overlayFx - 1)
      .setVisible(false);
  }

  get displayCount(): number {
    return this.shown.size;
  }
  get pooledCount(): number {
    return this.pool.length;
  }

  /** 서비스가 바뀐 경우에만 표시 오브젝트 추가·제거 */
  sync(): void {
    if (this.svc.version === this.version) return;
    this.version = this.svc.version;
    const drops = this.svc.drops;
    for (const [id, d] of this.shown) {
      if (!drops.has(id)) {
        d.icon.setVisible(false);
        d.marker.setVisible(false);
        this.pool.push(d);
        this.shown.delete(id);
      }
    }
    for (const d of drops.values()) {
      let disp = this.shown.get(d.id);
      if (!disp) {
        disp = this.acquire(d.itemId);
        this.shown.set(d.id, disp);
        if (!this.firstSync) this.appeared.push(d.id);
      }
      const def = ITEM_DEFS[d.itemId];
      const y = Math.round(d.y);
      disp.marker.setPosition(Math.round(d.x), y).setDepth(d.y - 0.2).setVisible(true);
      disp.icon.setPosition(Math.round(d.x), y - 2).setDepth(d.y).setVisible(true);
      if (disp.itemId !== d.itemId) {
        disp.itemId = d.itemId;
        this.style(disp, def.icon, d.itemId);
      }
    }
    this.firstSync = false;
  }

  /** 가까운 바닥 아이템 이름·수량 (매 프레임, 가까운 순 maxLabels 개) */
  updateLabels(px: number, py: number): void {
    const near: Array<[number, string]> = [];
    const r2 = INTERACT.labelRangePx * INTERACT.labelRangePx;
    for (const d of this.svc.drops.values()) {
      const dd = (d.x - px) ** 2 + (d.y - py) ** 2;
      if (dd <= r2) near.push([dd, d.id]);
    }
    near.sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : 1));
    for (let i = 0; i < this.labels.length; i++) {
      const t = this.labels[i];
      const e = near[i];
      if (!e) {
        t.setVisible(false);
        continue;
      }
      const d = this.svc.drop(e[1])!;
      // 글자·색이 바뀔 때만 다시 그림 (Text 는 변경마다 캔버스 재생성·텍스처 업로드)
      const text = `${ITEM_DEFS[d.itemId].name} ×${d.qty}`;
      if (t.text !== text) t.setText(text);
      const color = RARITY[ITEM_DEFS[d.itemId].rarity].color;
      if (t.style.color !== color) t.setColor(color);
      t.setPosition(Math.round(d.x), Math.round(d.y) - 10).setVisible(true);
    }
  }

  /** E 안내 (대상 위). null 이면 숨김 */
  showPrompt(text: string | null, x = 0, y = 0): void {
    if (!text) {
      this.prompt.setVisible(false);
      return;
    }
    this.prompt.setText(text).setPosition(Math.round(x), Math.round(y)).setVisible(true);
  }
  get promptText(): string | null {
    return this.prompt.visible ? this.prompt.text : null;
  }

  destroy(): void {
    // 장면 종료: 표시 목록이 먼저 파괴할 수 있으므로 상태만 비운다
    this.shown.clear();
    this.pool.length = 0;
    this.labels.length = 0;
  }

  private acquire(itemId: string): DropDisplay {
    const def = ITEM_DEFS[itemId];
    let d = this.pool.pop();
    if (!d) {
      d = {
        icon: this.scene.add.image(0, 0, def.icon).setOrigin(0.5, 1),
        marker: this.scene.add.image(0, 0, TextureKeys.dropMarker).setOrigin(0.5, 0.5),
        itemId: '',
      };
    }
    d.itemId = itemId;
    this.style(d, def.icon, itemId);
    return d;
  }

  private style(d: DropDisplay, icon: string, itemId: string): void {
    d.icon.setTexture(icon);
    const fit = WORLD_DROP.iconPx / Math.max(d.icon.width, d.icon.height);
    d.icon.setScale(fit);
    d.marker.setTint(Phaser.Display.Color.HexStringToColor(RARITY[ITEM_DEFS[itemId].rarity].color).color);
  }
}
