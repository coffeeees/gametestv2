import Phaser from 'phaser';
import { WEAPON } from '../config/GameSettings';
import { TextureKeys } from '../assets/AssetKeys';
import { DepthLayer } from '../systems/DepthSort';

/**
 * 플레이어가 든 무기의 "표시"만 담당한다 (v0.0.1: 발사/재장전 없음).
 * 캐릭터 스프라이트와 별도 GameObject 로 렌더링 레이어를 분리한다.
 */
export class Weapon {
  readonly sprite: Phaser.GameObjects.Image;

  constructor(scene: Phaser.Scene, textureKey: string = TextureKeys.pistol) {
    this.sprite = scene.add.image(0, 0, textureKey);
    this.sprite.setOrigin(WEAPON.originX, WEAPON.originY);
  }

  /**
   * @param pivotX 회전 중심(어깨) 월드 X
   * @param pivotY 회전 중심(어깨) 월드 Y
   * @param angle  조준 각도 (라디안, 0 = 오른쪽)
   * @param ownerDepth 소유자 depth
   * @param behindOwner 캐릭터 뒤에 그릴지 (위쪽 조준 시)
   */
  updatePose(pivotX: number, pivotY: number, angle: number, ownerDepth: number, behindOwner: boolean): void {
    const x = pivotX + Math.cos(angle) * WEAPON.holdDistance;
    const y = pivotY + Math.sin(angle) * WEAPON.holdDistance;
    this.sprite.setPosition(x, y);
    this.sprite.setRotation(angle);
    // 왼쪽을 겨눌 때 총이 뒤집혀 보이지 않도록 상하 반전
    this.sprite.setFlipY(Math.cos(angle) < 0);
    this.sprite.setDepth(ownerDepth + (behindOwner ? DepthLayer.behindOwner : DepthLayer.frontOfOwner));
  }

  destroy(): void {
    this.sprite.destroy();
  }
}
