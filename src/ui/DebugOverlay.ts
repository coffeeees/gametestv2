import Phaser from 'phaser';
import { DEBUG, KEYS, PLAYER } from '../config/GameSettings';
import { DebugState } from '../debug/DebugState';

/** 화면 좌상단 디버그 정보 패널 */
export class DebugOverlay {
  private readonly text: Phaser.GameObjects.Text;
  private elapsed = 0;

  constructor(scene: Phaser.Scene, private readonly state: DebugState) {
    this.text = scene.add
      .text(8, 8, '', {
        fontFamily: 'monospace',
        fontSize: '13px',
        color: '#e8e8e8',
        backgroundColor: 'rgba(0,0,0,0.6)',
        padding: { x: 8, y: 6 },
        lineSpacing: 2,
      })
      .setDepth(900);
  }

  update(deltaMs: number): void {
    this.text.setVisible(this.state.overlayVisible);
    if (!this.state.overlayVisible) return;
    this.elapsed += deltaMs;
    if (this.elapsed < DEBUG.overlayRefreshMs) return;
    this.elapsed = 0;

    const s = this.state.stats;
    const zoomNote = s.zoom > s.requestedZoom + 1e-6 ? ` (요청 ${s.requestedZoom}, 최소 ${s.minZoom.toFixed(3)})` : '';
    this.text.setText([
      `FPS        ${s.fps.toFixed(1)}`,
      `좌표(px)   ${s.playerX.toFixed(1)}, ${s.playerY.toFixed(1)}`,
      `좌표(tile) ${s.tileX}, ${s.tileY}`,
      `속도       ${s.speed.toFixed(1)} px/s (기본 ${PLAYER.moveSpeed})`,
      `실측 속도  ${s.measuredSpeed.toFixed(1)} px/s`,
      `속도벡터   ${s.moveX.toFixed(1)}, ${s.moveY.toFixed(1)}`,
      `조준각     ${s.aimDeg.toFixed(1)}°  (${s.facing})`,
      `줌         x${s.zoom.toFixed(3)}${zoomNote}`,
      `화면       ${s.viewWidth}×${s.viewHeight}`,
      `오브젝트   ${s.displayObjects}  충돌체 ${s.colliders}`,
      `히트박스   ${this.state.hitboxVisible ? 'ON' : 'OFF'}`,
      '',
      `[WASD] 이동  [마우스] 조준`,
      `[${KEYS.toggleOverlay}] 패널  [${KEYS.toggleHitbox}] 히트박스`,
      `[${KEYS.zoomOut}/${KEYS.zoomIn}/휠] 줌  [${KEYS.zoomReset}] 줌 초기화`,
    ]);
  }
}
