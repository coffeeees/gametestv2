import Phaser from 'phaser';
import { KEYS } from '../config/GameSettings';
import { DEBUG_STATE_REGISTRY_KEY, DebugState, HUD_STATE_REGISTRY_KEY, HudState } from '../debug/DebugState';
import { Crosshair } from '../ui/Crosshair';
import { DebugOverlay } from '../ui/DebugOverlay';
import { Hud } from '../ui/Hud';
import { SceneKeys } from './SceneKeys';
import type { GameScene } from './GameScene';

/**
 * 월드 카메라 줌과 무관한 화면 고정 UI (조준점, HUD, 디버그 패널) + 일시정지.
 * 일시정지는 GameScene 을 scene.pause 하므로 ESC 는 이 씬에서 받는다.
 */
export class UIScene extends Phaser.Scene {
  private crosshair!: Crosshair;
  private overlay!: DebugOverlay;
  private hudView!: Hud;
  private hud!: HudState;
  private pauseKey!: Phaser.Input.Keyboard.Key;

  constructor() {
    super(SceneKeys.ui);
  }

  create(): void {
    const state = this.registry.get(DEBUG_STATE_REGISTRY_KEY) as DebugState;
    this.hud = this.registry.get(HUD_STATE_REGISTRY_KEY) as HudState;
    this.hud.paused = false;
    this.overlay = new DebugOverlay(this, state);
    this.hudView = new Hud(this, this.hud, state);
    this.crosshair = new Crosshair(this);
    this.pauseKey = this.input.keyboard!.addKey(KEYS.pause, true);

    // 창 포커스 상실 → 자동 일시정지 (입력 고착·의도치 않은 발사 방지)
    const onBlur = () => this.setPaused(true);
    this.game.events.on(Phaser.Core.Events.BLUR, onBlur);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.game.events.off(Phaser.Core.Events.BLUR, onBlur));
  }

  update(_time: number, delta: number): void {
    // ESC: 일시정지 해제 → (인벤토리) 드래그·팝업 취소 → 창 닫기 → 일시정지
    if (Phaser.Input.Keyboard.JustDown(this.pauseKey)) {
      if (this.hud.paused) this.setPaused(false);
      else if (!(this.scene.get(SceneKeys.game) as GameScene).handleEscape()) this.setPaused(true);
    }
    this.crosshair.setVisible(!this.hud.inventoryOpen || this.hud.paused);
    this.overlay.update(delta);
    this.hudView.update();
    this.crosshair.update();
  }

  setPaused(paused: boolean): void {
    const game = this.scene.get(SceneKeys.game) as GameScene;
    if (paused === this.hud.paused) return;
    this.hud.paused = paused;
    game.onPauseChanged(paused);
    if (paused) {
      this.scene.pause(SceneKeys.game);
    } else {
      game.onResumeFromPause();
      this.scene.resume(SceneKeys.game);
    }
  }
}
