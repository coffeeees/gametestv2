import Phaser from 'phaser';
import { PLAYER } from '../config/GameSettings';
import { AnimKeys, FLOOR_TILE_COUNT, FloorTile, PlayerSheet, TextureKeys } from './AssetKeys';
import { PixelPainter } from './PixelPainter';
import { drawPlayerFrame, Facing } from './placeholders/drawPlayer';
import {
  drawCrate,
  drawCrosshair,
  drawFloorTile,
  drawPistol,
  drawTree,
  drawWall,
  WALL_FRAME_HEIGHT,
  WALL_FRAME_WIDTH,
} from './placeholders/drawProps';
import {
  drawBrokenDummy,
  drawBullet,
  drawCasing,
  drawDummy,
  drawEnemyBullet,
  drawKnockbackTarget,
  drawTurretBarrel,
  drawTurretBase,
} from './placeholders/drawCombat';
import { drawMutantDead, drawMutantFrame, MUTANT_FRAME } from './placeholders/drawMonster';
import {
  drawAnomalyCrystal,
  drawBandage,
  drawDropMarker,
  drawMechanicalParts,
  drawScrap,
  drawSupplyCrate,
  drawSupplyCrateOpen,
  drawWood,
  ITEM_ICON_CELL,
} from './placeholders/drawItems';

/**
 * 코드로 임시 도트 텍스처를 생성한다.
 * 정식 에셋 도입 시 이 클래스 대신 Phaser Loader(spritesheet/image)로 같은 키를 로드하면 된다.
 * 프레임 번호 규칙(PlayerSheet 등)만 맞추면 나머지 코드는 수정할 필요가 없다.
 */
export class PlaceholderAssetFactory {
  constructor(private readonly scene: Phaser.Scene) {}

  createAll(): void {
    this.createFloorTiles();
    this.createPlayerSheet();
    this.single(TextureKeys.pistol, 24, 12, drawPistol);
    this.single(TextureKeys.crosshair, 17, 17, drawCrosshair);
    this.single(TextureKeys.tree, 64, 96, drawTree);
    this.single(TextureKeys.crate, 32, 40, drawCrate);
    this.createWall();
    this.createPlayerAnimations();
    // v0.0.2 전투 테스트용
    this.single(TextureKeys.bullet, 8, 3, drawBullet);
    this.single(TextureKeys.enemyBullet, 7, 7, drawEnemyBullet);
    this.single(TextureKeys.casing, 3, 2, drawCasing);
    this.single(TextureKeys.targetNormal, 32, 48, (p) => drawDummy(p, 'normal'));
    this.single(TextureKeys.targetInfinite, 32, 48, (p) => drawDummy(p, 'infinite'));
    this.single(TextureKeys.targetKnockback, 32, 40, drawKnockbackTarget);
    this.single(TextureKeys.targetBroken, 32, 48, drawBrokenDummy);
    this.single(TextureKeys.turretBase, 32, 40, (p) => drawTurretBase(p, false));
    this.single(TextureKeys.turretBroken, 32, 40, (p) => drawTurretBase(p, true));
    this.single(TextureKeys.turretBarrel, 16, 6, drawTurretBarrel);
    // v0.0.3 몬스터
    this.createMutantSheet();
    this.single(TextureKeys.mutantDead, MUTANT_FRAME.width, MUTANT_FRAME.height, drawMutantDead);
    // v0.0.4 아이템 아이콘 (칸당 16px) · 바닥 표시 · 보급 상자
    const c = ITEM_ICON_CELL;
    this.single(TextureKeys.itemScrap, c, c, drawScrap);
    this.single(TextureKeys.itemMechanicalParts, c * 2, c * 2, drawMechanicalParts);
    this.single(TextureKeys.itemWood, c, c * 3, drawWood);
    this.single(TextureKeys.itemAnomalyCrystal, c, c * 2, drawAnomalyCrystal);
    this.single(TextureKeys.itemBandage, c, c, drawBandage);
    this.single(TextureKeys.dropMarker, 10, 6, drawDropMarker);
    this.single(TextureKeys.supplyCrate, 32, 40, drawSupplyCrate);
    this.single(TextureKeys.supplyCrateOpen, 32, 40, drawSupplyCrateOpen);
  }

  private createMutantSheet(): void {
    const { width: fw, height: fh, frames } = MUTANT_FRAME;
    const tex = this.canvas(TextureKeys.mutant, fw * frames, fh);
    const p = new PixelPainter(tex.getContext());
    for (let i = 0; i < frames; i++) {
      p.setOrigin(i * fw, 0);
      drawMutantFrame(p, i);
    }
    tex.refresh();
    for (let i = 0; i < frames; i++) tex.add(i, 0, i * fw, 0, fw, fh);
  }

  private canvas(key: string, w: number, h: number): Phaser.Textures.CanvasTexture {
    const tex = this.scene.textures.createCanvas(key, w, h);
    if (!tex) throw new Error(`Failed to create canvas texture: ${key}`);
    return tex;
  }

  private single(key: string, w: number, h: number, draw: (p: PixelPainter) => void): void {
    const tex = this.canvas(key, w, h);
    draw(new PixelPainter(tex.getContext()));
    tex.refresh();
  }

  private createFloorTiles(): void {
    const tex = this.canvas(TextureKeys.floorTiles, 32 * FLOOR_TILE_COUNT, 32);
    const p = new PixelPainter(tex.getContext());
    const defs: Array<[number, 'grass' | 'dirt' | 'stone']> = [
      [FloorTile.grassA, 'grass'],
      [FloorTile.grassB, 'grass'],
      [FloorTile.grassC, 'grass'],
      [FloorTile.dirt, 'dirt'],
      [FloorTile.stone, 'stone'],
    ];
    for (const [index, kind] of defs) {
      p.setOrigin(index * 32, 0);
      drawFloorTile(p, kind, 100 + index);
    }
    tex.refresh();
  }

  private createWall(): void {
    const tex = this.canvas(TextureKeys.wall, WALL_FRAME_WIDTH * 2, WALL_FRAME_HEIGHT);
    const p = new PixelPainter(tex.getContext());
    drawWall(p, true);
    p.setOrigin(WALL_FRAME_WIDTH, 0);
    drawWall(p, false);
    tex.refresh();
    tex.add(0, 0, 0, 0, WALL_FRAME_WIDTH, WALL_FRAME_HEIGHT);
    tex.add(1, 0, WALL_FRAME_WIDTH, 0, WALL_FRAME_WIDTH, WALL_FRAME_HEIGHT);
  }

  private createPlayerSheet(): void {
    const fw = PLAYER.frameWidth;
    const fh = PLAYER.frameHeight;
    const tex = this.canvas(TextureKeys.player, fw * PlayerSheet.columns, fh * PlayerSheet.rows);
    const p = new PixelPainter(tex.getContext());
    const facings: Facing[] = ['front', 'back'];
    facings.forEach((facing, row) => {
      for (let col = 0; col < PlayerSheet.columns; col++) {
        p.setOrigin(col * fw, row * fh);
        drawPlayerFrame(p, facing, col);
      }
    });
    tex.refresh();
    for (let row = 0; row < PlayerSheet.rows; row++) {
      for (let col = 0; col < PlayerSheet.columns; col++) {
        tex.add(row * PlayerSheet.columns + col, 0, col * fw, row * fh, fw, fh);
      }
    }
  }

  private createPlayerAnimations(): void {
    const anims = this.scene.anims;
    const frames = (row: number, cols: readonly number[]) =>
      cols.map((c) => ({ key: TextureKeys.player, frame: row * PlayerSheet.columns + c }));

    const defs: Array<[string, number, readonly number[], number]> = [
      [AnimKeys.playerIdleFront, 0, PlayerSheet.idleFrames, PLAYER.anim.idleFrameRate],
      [AnimKeys.playerWalkFront, 0, PlayerSheet.walkFrames, PLAYER.anim.walkFrameRate],
      [AnimKeys.playerIdleBack, 1, PlayerSheet.idleFrames, PLAYER.anim.idleFrameRate],
      [AnimKeys.playerWalkBack, 1, PlayerSheet.walkFrames, PLAYER.anim.walkFrameRate],
    ];
    for (const [key, row, cols, rate] of defs) {
      if (anims.exists(key)) continue;
      anims.create({ key, frames: frames(row, cols), frameRate: rate, repeat: -1 });
    }
  }
}
