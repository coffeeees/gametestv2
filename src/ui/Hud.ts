import Phaser from 'phaser';
import { ITEM_KEYS, KEYS, KEY_LABELS } from '../config/GameSettings';
import { WEIGHT } from '../config/ItemSettings';
import { DebugState, HudState } from '../debug/DebugState';

const label = (k: keyof typeof KEYS) => KEY_LABELS[k] ?? KEYS[k];

/**
 * 최소 HUD: HP, SP, 탄창/예비탄, 재장전 진행. 화면 고정 (UIScene, 줌 1).
 * 정식 UI 디자인은 보류.
 */
export class Hud {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly hpText: Phaser.GameObjects.Text;
  private readonly spText: Phaser.GameObjects.Text;
  private readonly ammoText: Phaser.GameObjects.Text;
  private readonly reloadText: Phaser.GameObjects.Text;
  private readonly hintText: Phaser.GameObjects.Text;
  private readonly devBadge: Phaser.GameObjects.Text;
  private readonly overlayBg: Phaser.GameObjects.Rectangle;
  private readonly overlayText: Phaser.GameObjects.Text;
  private readonly weightText: Phaser.GameObjects.Text;
  private readonly toastText: Phaser.GameObjects.Text;

  constructor(private readonly scene: Phaser.Scene, private readonly hud: HudState, private readonly debug: DebugState) {
    const style = { fontFamily: 'monospace', fontSize: '13px', color: '#e8e8e8', stroke: '#000000', strokeThickness: 3 };
    this.g = scene.add.graphics().setDepth(800);
    this.hpText = scene.add.text(0, 0, '', style).setDepth(801);
    this.spText = scene.add.text(0, 0, '', style).setDepth(801);
    this.ammoText = scene.add.text(0, 0, '', { ...style, fontSize: '22px', fontStyle: 'bold' }).setOrigin(1, 1).setDepth(801);
    this.reloadText = scene.add.text(0, 0, '', { ...style, color: '#ffd23f' }).setOrigin(1, 1).setDepth(801);
    this.hintText = scene.add.text(0, 0, '', { ...style, fontSize: '11px', color: '#b8b8c0' }).setOrigin(0.5, 1).setDepth(801);
    this.devBadge = scene.add
      .text(0, 8, 'DEV', { ...style, fontSize: '12px', color: '#1a1420', backgroundColor: '#ffd23f', padding: { x: 6, y: 2 }, strokeThickness: 0 })
      .setOrigin(1, 0)
      .setDepth(801);
    this.weightText = scene.add.text(0, 0, '', { ...style, fontSize: '12px' }).setDepth(801);
    this.toastText = scene.add.text(0, 0, '', { ...style, fontSize: '13px' }).setOrigin(0.5, 1).setDepth(801);
    this.overlayBg = scene.add.rectangle(0, 0, 10, 10, 0x000000, 0.55).setOrigin(0, 0).setDepth(950);
    this.overlayText = scene.add
      .text(0, 0, '', { ...style, fontSize: '20px', align: 'center', lineSpacing: 8 })
      .setOrigin(0.5)
      .setDepth(951);
  }

  update(): void {
    const { width, height } = this.scene.scale;
    const h = this.hud;
    const g = this.g;
    g.clear();

    // HP / SP 막대 (좌하단)
    const x = 16;
    const barW = 180;
    const hpY = height - 46;
    const spY = height - 24;
    this.bar(g, x, hpY, barW, 12, h.maxHp > 0 ? h.hp / h.maxHp : 0, 0xd94040);
    this.bar(g, x, spY, barW, 8, h.maxSp > 0 ? h.sp / h.maxSp : 0, this.debug.infiniteStamina ? 0x7fd2ff : 0xe8c547);
    this.hpText.setText(`HP ${Math.ceil(h.hp)}/${h.maxHp}`).setPosition(x + barW + 8, hpY - 3);
    this.spText.setText(`SP ${Math.floor(h.sp)}/${h.maxSp}${this.debug.infiniteStamina ? ' ∞' : ''}`).setPosition(x + barW + 8, spY - 5);

    // 탄창 (우하단)
    const rx = width - 16;
    this.ammoText.setText(`${h.ammo} / ${h.infiniteReserve ? '∞' : '-'}`).setPosition(rx, height - 22);
    this.ammoText.setColor(h.ammo === 0 && !h.reloading ? '#ff6464' : '#ffffff');
    if (h.reloading) {
      const w = 120;
      this.bar(g, rx - w, height - 16, w, 6, h.reloadProgress, 0xffd23f);
      this.reloadText.setText('재장전').setPosition(rx, height - 50).setVisible(true);
    } else if (h.ammo === 0) {
      this.reloadText.setText(`[${label('reload')}] 재장전`).setPosition(rx, height - 50).setVisible(true);
    } else {
      this.reloadText.setVisible(false);
    }

    // 무게 (HP 막대 위). 페널티 단계면 색과 배율 표시
    const kg = (g: number) => (g / 1000).toFixed(1);
    this.weightText
      .setText(`무게 ${kg(h.weightG)}/${kg(WEIGHT.baseG)}kg ${h.weightLabel}${h.overweight ? ' (이동 감소)' : ''}`)
      .setColor(h.weightColor)
      .setPosition(x, hpY - 22);

    // 알림 (획득·실패 등)
    const showToast = !!h.toast && performance.now() < h.toastUntil && !h.inventoryOpen;
    this.toastText
      .setVisible(showToast)
      .setText(h.toast)
      .setColor(h.toastKind === 'warn' ? '#ffb26a' : '#8fe39a')
      .setPosition(width / 2, height - 64);

    this.hintText
      .setText(`[${ITEM_KEYS.interact}] 줍기/조사   [${ITEM_KEYS.inventory}] 배낭   [${label('pause')}] 일시정지   [${label('toggleDevMode')}] 개발자 모드`)
      .setPosition(width / 2, height - 6);
    this.devBadge.setVisible(this.debug.devMode).setX(width - 8);

    // 일시정지 / 테스트 실패 오버레이
    const showOverlay = h.paused || h.failed;
    this.overlayBg.setVisible(showOverlay).setSize(width, height);
    this.overlayText.setVisible(showOverlay).setPosition(width / 2, height / 2);
    if (h.paused) {
      this.overlayText.setText(`일시정지\n\n[${label('pause')}] 계속하기`);
    } else if (h.failed) {
      this.overlayText.setText(`테스트 실패 (HP 0)\n\n[${label('resetPlayer')}] 재시작 (플레이어·몬스터·표적·투사체 초기화)`);
    }
  }

  private bar(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, ratio: number, color: number): void {
    const r = Phaser.Math.Clamp(ratio, 0, 1);
    g.fillStyle(0x000000, 0.6).fillRect(x - 2, y - 2, w + 4, h + 4);
    g.fillStyle(0x2a2a33, 1).fillRect(x, y, w, h);
    g.fillStyle(color, 1).fillRect(x, y, Math.round(w * r), h);
  }
}
