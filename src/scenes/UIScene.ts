import Phaser from 'phaser';
import { DEBUG_STATE_REGISTRY_KEY, DebugState } from '../debug/DebugState';
import { Crosshair } from '../ui/Crosshair';
import { DebugOverlay } from '../ui/DebugOverlay';
import { SceneKeys } from './SceneKeys';

/** 월드 카메라 줌과 무관한 화면 고정 UI (조준점, 디버그 패널) */
export class UIScene extends Phaser.Scene {
  private crosshair!: Crosshair;
  private overlay!: DebugOverlay;

  constructor() {
    super(SceneKeys.ui);
  }

  create(): void {
    const state = this.registry.get(DEBUG_STATE_REGISTRY_KEY) as DebugState;
    this.overlay = new DebugOverlay(this, state);
    this.crosshair = new Crosshair(this);
  }

  update(_time: number, delta: number): void {
    this.overlay.update(delta);
    this.crosshair.update();
  }
}
