import Phaser from 'phaser';
import { DEBUG, KEYS, KEY_LABELS, PLAYER } from '../config/GameSettings';
import { DebugState } from '../debug/DebugState';

const k = (name: keyof typeof KEYS) => KEY_LABELS[name] ?? KEYS[name];
const onOff = (v: boolean) => (v ? 'ON' : 'OFF');

/** 화면 좌상단 디버그 정보 패널 (개발자 모드 전용) */
export class DebugOverlay {
  private readonly text: Phaser.GameObjects.Text;
  private elapsed = 0;

  constructor(scene: Phaser.Scene, private readonly state: DebugState) {
    this.text = scene.add
      .text(8, 8, '', {
        fontFamily: 'monospace',
        fontSize: '12px',
        color: '#e8e8e8',
        backgroundColor: 'rgba(0,0,0,0.6)',
        padding: { x: 8, y: 6 },
        lineSpacing: 1,
      })
      .setDepth(900);
  }

  update(deltaMs: number): void {
    this.text.setVisible(this.state.showOverlay);
    if (!this.state.showOverlay) return;
    this.elapsed += deltaMs;
    if (this.elapsed < DEBUG.overlayRefreshMs) return;
    this.elapsed = 0;

    const d = this.state;
    const s = d.stats;
    const zoomNote = s.zoom > s.requestedZoom + 1e-6 ? ` (요청 ${s.requestedZoom}, 최소 ${s.minZoom.toFixed(3)})` : '';
    this.text.setText([
      `FPS        ${s.fps.toFixed(1)}`,
      `좌표(px)   ${s.playerX.toFixed(1)}, ${s.playerY.toFixed(1)}`,
      `좌표(tile) ${s.tileX}, ${s.tileY}`,
      `속도       ${s.speed.toFixed(1)} px/s (기본 ${PLAYER.moveSpeed})  실측 ${s.measuredSpeed.toFixed(1)}`,
      `상태       ${s.moveState}${s.invulnerable ? '  [대시 무적]' : ''}`,
      `조준각     ${s.aimDeg.toFixed(1)}°  (${s.facing})`,
      `쿨타임     사격 ${s.fireCooldown.toFixed(2)}s  근접 ${s.meleeCooldown.toFixed(2)}s`,
      `투사체     플레이어 ${s.projectiles}  표적 ${s.enemyProjectiles}`,
      `이펙트     PixelFX ${s.vfxSprites}  탄피 ${s.casings}  잔상 ${s.afterimages}  숫자 ${s.damageNumbers}`,
      `표적       ${s.targetsAlive}/${s.targetsTotal}`,
      `몬스터     ${s.monstersAlive} (개체 ${s.monstersTotal}, 배치 ${d.monsterCount})  AI ${onOff(d.aiEnabled)}  무적 ${onOff(d.godMode)}`,
      `AI 상태    ${s.monsterStates}`,
      `AI 비용    갱신 ${s.monsterMs.toFixed(2)}ms  경로 ${s.pathMs.toFixed(2)}ms  대기열 ${s.pathQueue}`,
      `줌         x${s.zoom.toFixed(3)}${zoomNote}   화면 ${s.viewWidth}×${s.viewHeight}`,
      `오브젝트   ${s.displayObjects}  충돌체 ${s.colliders}`,
      `배낭       ${(s.invWeightG / 1000).toFixed(2)}kg ${s.invTier}  칸 ${s.invCells}  보관함 ${s.containers}`,
      `바닥 템    ${s.worldDrops} (표시 ${s.dropDisplays})  드롭 이벤트 ${s.lootEvents}  거래 ${s.invCommits}/거부 ${s.invRejects}  무결성 ${s.integrity}`,
      `히트박스 ${onOff(d.hitboxVisible)}  VFX ${onOff(d.vfxEnabled)}  흔들림 ${onOff(d.shakeEnabled)}  무한SP ${onOff(d.infiniteStamina)}`,
      '',
      `[${k('toggleOverlay')}] 패널  [${k('toggleHitbox')}] 히트박스  [${k('toggleVfx')}] VFX  [${k('toggleShake')}] 흔들림`,
      `[${k('toggleInfiniteStamina')}] 무한SP  [${k('resetPlayer')}] HP/SP 초기화  [${k('resetTargets')}] 표적 초기화`,
      `[${k('restartScene')}] 장면 재시작  [${k('zoomOut')}/${k('zoomIn')}/휠] 줌  [${k('zoomReset')}] 줌 초기화`,
      `[1~5] 몬스터 1/10/30/50/100  [${k('spawnMonster')}] 커서에 생성  [${k('clearMonsters')}] 전체 제거  [${k('resetMonsters')}] 몬스터 초기화`,
      `[${k('devGrantItems')}] 아이템 지급  [${k('devSpawnDrops')}/${k('devSpawnDropsMany')}] 커서에 드롭 10/100  [${k('devClearBackpack')}] 배낭 비우기  [${k('devResetCrates')}] 상자 초기화  [${k('devClearDrops')}] 바닥 템 제거`,
      `[${k('toggleAi')}] AI  [${k('toggleGodMode')}] 무적  [${k('toggleDetectView')}] 탐지 ${onOff(d.showDetect)}  [${k('toggleAttackView')}] 공격 ${onOff(d.showAttackRange)}  [${k('togglePathView')}] 경로 ${onOff(d.showPaths)}`,
    ]);
  }
}
