import Phaser from 'phaser';
import { DEBUG } from '../config/GameSettings';
import { PlaceholderAssetFactory } from '../assets/PlaceholderAssetFactory';
import { DEBUG_STATE_REGISTRY_KEY, DebugState, HUD_STATE_REGISTRY_KEY, HudState } from '../debug/DebugState';
import { createVfxAnimations, preloadVfx } from '../vfx/VfxAssets';
import { SceneKeys } from './SceneKeys';

/** 에셋 준비 후 게임/UI 씬을 시작한다. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super(SceneKeys.boot);
  }

  preload(): void {
    // PixelFX 스프라이트시트 (프로젝트에 포함된 정적 파일, 외부 URL 의존 없음)
    preloadVfx(this);
  }

  create(): void {
    new PlaceholderAssetFactory(this).createAll();
    createVfxAnimations(this);
    this.registry.set(
      DEBUG_STATE_REGISTRY_KEY,
      new DebugState(DEBUG.devModeOnStart, DEBUG.overlayVisibleOnStart, DEBUG.hitboxVisibleOnStart),
    );
    this.registry.set(HUD_STATE_REGISTRY_KEY, new HudState());
    this.scene.start(SceneKeys.game);
    this.scene.launch(SceneKeys.ui);
  }
}
