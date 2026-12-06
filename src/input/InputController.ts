import Phaser from 'phaser';
import { KEYS } from '../config/GameSettings';

type KeyName = keyof typeof KEYS;

/**
 * 키보드/마우스 입력을 게임 의도(이동 벡터, 조준 지점)로 변환한다.
 * 게임 로직은 Phaser 키 객체를 직접 다루지 않는다 (추후 키 리바인딩/게임패드 확장 지점).
 */
export class InputController {
  private readonly keys: Record<KeyName, Phaser.Input.Keyboard.Key>;
  private readonly moveVec = new Phaser.Math.Vector2();
  private readonly aimWorld = new Phaser.Math.Vector2();
  /** 좌클릭 "눌림" 1회 (버튼을 누르고 있어도 연사되지 않음). 소비하면 false */
  private firePending = false;

  constructor(private readonly scene: Phaser.Scene) {
    const keyboard = scene.input.keyboard;
    if (!keyboard) throw new Error('Keyboard input is not available');
    const entries = Object.entries(KEYS) as Array<[KeyName, string]>;
    this.keys = Object.fromEntries(
      entries.map(([name, code]) => [name, keyboard.addKey(code, true)]),
    ) as Record<KeyName, Phaser.Input.Keyboard.Key>;
    // 우클릭 메뉴 방지 (추후 우클릭 입력 사용 대비)
    scene.input.mouse?.disableContextMenu();
    scene.input.on(Phaser.Input.Events.POINTER_DOWN, (pointer: Phaser.Input.Pointer) => {
      if (pointer.button === 0) this.firePending = true;
    });
  }

  /** 좌클릭 1회 입력을 소비 */
  consumeFire(): boolean {
    const v = this.firePending;
    this.firePending = false;
    return v;
  }

  isDown(name: KeyName): boolean {
    return this.keys[name].isDown;
  }

  /**
   * 일시정지 해제·포커스 복귀·리셋 시 호출: 쌓여 있던 1회성 입력을 버린다.
   * (Phaser 는 씬 일시정지·창 blur 시 키 상태를 자동으로 초기화한다)
   */
  clearTransient(): void {
    this.firePending = false;
    for (const key of Object.values(this.keys)) key.reset();
  }

  /** 정규화된 이동 방향 (입력 없으면 0 벡터). 대각선도 길이 1. */
  getMoveVector(): Phaser.Math.Vector2 {
    const x = (this.keys.right.isDown ? 1 : 0) - (this.keys.left.isDown ? 1 : 0);
    const y = (this.keys.down.isDown ? 1 : 0) - (this.keys.up.isDown ? 1 : 0);
    this.moveVec.set(x, y);
    if (x !== 0 || y !== 0) this.moveVec.normalize();
    return this.moveVec;
  }

  /**
   * 마우스 포인터의 월드 좌표.
   * 포인터가 멈춰 있어도 카메라가 움직이면 월드 좌표가 바뀌므로 매 프레임 재계산한다.
   */
  getAimWorldPoint(camera: Phaser.Cameras.Scene2D.Camera): Phaser.Math.Vector2 {
    const pointer = this.scene.input.activePointer;
    camera.getWorldPoint(pointer.x, pointer.y, this.aimWorld);
    return this.aimWorld;
  }

  justPressed(name: KeyName): boolean {
    return Phaser.Input.Keyboard.JustDown(this.keys[name]);
  }
}
