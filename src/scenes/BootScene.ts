import Phaser from 'phaser';
import { DEBUG } from '../config/GameSettings';
import { PlaceholderAssetFactory } from '../assets/PlaceholderAssetFactory';
import { DEBUG_STATE_REGISTRY_KEY, DebugState } from '../debug/DebugState';
import { SceneKeys } from './SceneKeys';

/** 에셋 준비 후 게임/UI 씬을 시작한다. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super(SceneKeys.boot);
  }

  create(): void {
    new PlaceholderAssetFactory(this).createAll();
    this.registry.set(
      DEBUG_STATE_REGISTRY_KEY,
      new DebugState(DEBUG.overlayVisibleOnStart, DEBUG.hitboxVisibleOnStart),
    );
    this.scene.start(SceneKeys.game);
    this.scene.launch(SceneKeys.ui);
  }
}
