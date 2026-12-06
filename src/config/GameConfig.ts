import Phaser from 'phaser';
import { DISPLAY } from './GameSettings';
import { BootScene } from '../scenes/BootScene';
import { GameScene } from '../scenes/GameScene';
import { UIScene } from '../scenes/UIScene';

export function createGameConfig(parent: string): Phaser.Types.Core.GameConfig {
  return {
    type: Phaser.WEBGL,
    parent,
    backgroundColor: DISPLAY.backgroundColor,
    // 픽셀 아트: 최근접 필터링 + 정수 좌표 렌더링
    pixelArt: true,
    roundPixels: true,
    antialias: false,
    scale: {
      mode: Phaser.Scale.RESIZE,
      width: DISPLAY.initialWidth,
      height: DISPLAY.initialHeight,
    },
    fps: { target: DISPLAY.targetFps },
    physics: {
      default: 'arcade',
      arcade: { gravity: { x: 0, y: 0 }, debug: false, fps: DISPLAY.targetFps },
    },
    input: { keyboard: true, mouse: true },
    scene: [BootScene, GameScene, UIScene],
  };
}
