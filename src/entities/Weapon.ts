import Phaser from 'phaser';
import { WEAPON } from '../config/GameSettings';
import { PISTOL } from '../config/CombatSettings';
import { RECOIL } from '../config/FeedbackSettings';
import { TextureKeys } from '../assets/AssetKeys';
import { DepthLayer } from '../systems/DepthSort';

/**
 * 플레이어가 든 무기의 표시 (조준 회전, 반동). 발사 규칙은 combat/Pistol 이 담당한다.
 * 캐릭터 스프라이트와 별도 GameObject 로 렌더링 레이어를 분리한다.
 */
export class Weapon {
  readonly sprite: Phaser.GameObjects.Image;
  /** 반동 진행 (1 = 최대로 밀림 → 0 으로 복귀) */
  private recoil = 0;
  private angle = 0;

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
    this.angle = angle;
    const dist = WEAPON.holdDistance - this.recoil * RECOIL.kick;
    const x = pivotX + Math.cos(angle) * dist;
    const y = pivotY + Math.sin(angle) * dist;
    this.sprite.setPosition(x, y);
    this.sprite.setRotation(angle);
    // 왼쪽을 겨눌 때 총이 뒤집혀 보이지 않도록 상하 반전
    this.sprite.setFlipY(Math.cos(angle) < 0);
    this.sprite.setDepth(ownerDepth + (behindOwner ? DepthLayer.behindOwner : DepthLayer.frontOfOwner));
  }

  /** 발사 반동 시작 */
  kick(): void {
    this.recoil = 1;
  }

  update(dt: number): void {
    if (this.recoil > 0) this.recoil = Math.max(0, this.recoil - dt / RECOIL.recoverSec);
  }

  /** 총구 위치 (화면상). 반동 포함 현재 무기 위치 기준 */
  getMuzzle(out: Phaser.Math.Vector2): Phaser.Math.Vector2 {
    const c = Math.cos(this.angle);
    const s = Math.sin(this.angle);
    // 왼쪽 조준 시 무기가 상하 반전되므로 "총 위쪽" 방향도 반전
    const side = PISTOL.muzzleSide * (c < 0 ? -1 : 1);
    return out.set(this.sprite.x + c * PISTOL.muzzleForward - s * side, this.sprite.y + s * PISTOL.muzzleForward + c * side);
  }

  destroy(): void {
    this.sprite.destroy();
  }
}
