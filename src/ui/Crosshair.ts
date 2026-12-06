import Phaser from 'phaser';
import { TextureKeys } from '../assets/AssetKeys';

/** 마우스 조준점. UI 카메라(줌 1) 위에 화면 좌표로 그려 줌과 무관하게 같은 크기를 유지한다. */
export class Crosshair {
  private readonly image: Phaser.GameObjects.Image;

  constructor(private readonly scene: Phaser.Scene) {
    this.image = scene.add.image(0, 0, TextureKeys.crosshair).setDepth(1000);
  }

  setVisible(v: boolean): void {
    this.image.setVisible(v);
  }

  update(): void {
    const pointer = this.scene.input.activePointer;
    this.image.setPosition(Math.round(pointer.x), Math.round(pointer.y));
  }
}
