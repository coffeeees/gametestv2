import { createRng, PixelPainter } from '../PixelPainter';
import { PAL } from './palette';

/** 권총 24×12. 손잡이(회전 원점) ≈ (6, 7) */
export function drawPistol(p: PixelPainter): void {
  // outline
  p.rect(3, 1, 20, 7, PAL.outline);
  p.rect(3, 5, 7, 7, PAL.outline);
  // slide
  p.rect(4, 2, 18, 4, PAL.metal);
  p.rect(4, 2, 18, 1, PAL.metalLight);
  p.rect(20, 3, 3, 2, PAL.metalDark); // muzzle
  p.rect(6, 3, 1, 1, PAL.metalDark);
  p.rect(8, 3, 1, 1, PAL.metalDark);
  // frame & trigger guard
  p.rect(4, 6, 12, 1, PAL.metalDark);
  p.rect(10, 7, 4, 1, PAL.metalDark);
  // grip
  p.rect(4, 6, 5, 5, PAL.grip);
  // hand
  p.rect(3, 6, 6, 4, PAL.outline);
  p.rect(4, 7, 4, 2, PAL.skin);
  p.rect(4, 9, 4, 1, PAL.skinShade);
}

/** 조준점 17×17 */
export function drawCrosshair(p: PixelPainter): void {
  const c = 8;
  const segs: Array<[number, number, number, number]> = [
    [1, c, 5, 1],
    [11, c, 5, 1],
    [c, 1, 1, 5],
    [c, 11, 1, 5],
  ];
  for (const [x, y, w, h] of segs) p.rect(x - 1, y - 1, w + 2, h + 2, PAL.black);
  p.rect(c - 1, c - 1, 3, 3, PAL.black);
  for (const [x, y, w, h] of segs) p.rect(x, y, w, h, PAL.white);
  p.px(c, c, '#ff4d4d');
}

/**
 * 벽 32×56. frame 0 = 앞면 포함, frame 1 = 윗면만 (아래에 벽이 이어질 때)
 * 바닥 기준선 = 이미지 하단. 앞면 높이 24px, 윗면 32px.
 */
export const WALL_FRAME_WIDTH = 32;
export const WALL_FRAME_HEIGHT = 56;
export function drawWall(p: PixelPainter, withFront: boolean): void {
  const topH = withFront ? 32 : 56;
  p.rect(0, 0, 32, topH, PAL.wallTop);
  p.rect(0, 0, 32, 1, PAL.wallTopLight);
  p.rect(0, 0, 1, topH, PAL.wallTopLight);
  p.rect(31, 0, 1, topH, PAL.wallFrontDark);
  // 윗면 질감
  for (let y = 6; y < topH; y += 10) p.rect(4 + ((y / 2) % 8), y, 8, 1, PAL.wallTopLight);
  if (!withFront) return;
  p.rect(0, 32, 32, 24, PAL.wallFront);
  p.rect(0, 32, 32, 1, PAL.outline);
  // 벽돌 줄눈
  for (let row = 0; row < 3; row++) {
    const y = 32 + row * 8;
    p.rect(0, y + 7, 32, 1, PAL.wallFrontDark);
    const shift = row % 2 === 0 ? 0 : 8;
    for (let x = shift; x < 32; x += 16) p.rect(x, y, 1, 8, PAL.wallFrontDark);
  }
  p.rect(0, 55, 32, 1, PAL.outline);
}

/** 나무 64×96. 밑동 기준선 y = 92 */
export function drawTree(p: PixelPainter): void {
  p.ellipse(32, 92, 18, 4, PAL.shadow);
  // trunk
  p.rect(26, 60, 12, 33, PAL.outline);
  p.rect(27, 60, 10, 32, PAL.trunk);
  p.rect(27, 60, 3, 32, PAL.trunkDark);
  p.rect(33, 70, 1, 6, PAL.trunkDark);
  // canopy
  p.ellipse(32, 42, 27, 27, PAL.outline);
  p.ellipse(32, 42, 26, 26, PAL.leafDark);
  p.ellipse(30, 38, 23, 22, PAL.leaf);
  p.ellipse(24, 30, 10, 8, PAL.leafLight);
  const rnd = createRng(7);
  for (let i = 0; i < 40; i++) {
    const a = rnd() * Math.PI * 2;
    const r = rnd() * 22;
    p.px(Math.round(32 + Math.cos(a) * r), Math.round(42 + Math.sin(a) * r), rnd() > 0.5 ? PAL.leafDark : PAL.leafLight);
  }
}

/** 상자 32×40. 바닥 기준선 = 이미지 하단 */
export function drawCrate(p: PixelPainter): void {
  p.rect(4, 37, 26, 3, PAL.shadow);
  p.rect(2, 6, 28, 33, PAL.outline);
  // top face
  p.rect(3, 7, 26, 10, PAL.woodLight);
  p.rect(3, 11, 26, 1, PAL.wood);
  // front face
  p.rect(3, 17, 26, 21, PAL.wood);
  p.rect(3, 17, 26, 1, PAL.outline);
  p.rect(3, 23, 26, 1, PAL.woodDark);
  p.rect(3, 30, 26, 1, PAL.woodDark);
  p.rect(3, 18, 3, 20, PAL.woodDark);
  p.rect(26, 18, 3, 20, PAL.woodDark);
}

/** 바닥 타일 32×32 */
export function drawFloorTile(p: PixelPainter, kind: 'grass' | 'dirt' | 'stone', seed: number): void {
  const rnd = createRng(seed);
  if (kind === 'stone') {
    p.rect(0, 0, 32, 32, PAL.stone);
    for (let y = 0; y < 32; y += 8) {
      p.rect(0, y, 32, 1, PAL.stoneDark);
      const shift = (y / 8) % 2 === 0 ? 0 : 8;
      for (let x = shift; x < 32; x += 16) p.rect(x, y, 1, 8, PAL.stoneDark);
      p.rect(shift + 2, y + 2, 4, 1, PAL.stoneLight);
    }
    return;
  }
  const base = kind === 'grass' ? PAL.grass : PAL.dirt;
  const dark = kind === 'grass' ? PAL.grassDark : PAL.dirtDark;
  const light = kind === 'grass' ? PAL.grassLight : PAL.dirtLight;
  p.rect(0, 0, 32, 32, base);
  const dots = kind === 'grass' ? 26 : 18;
  for (let i = 0; i < dots; i++) {
    const x = Math.floor(rnd() * 32);
    const y = Math.floor(rnd() * 32);
    if (kind === 'grass') {
      // 풀잎 (세로 2px)
      p.rect(x, y, 1, 2, rnd() > 0.4 ? dark : light);
    } else {
      p.rect(x, y, rnd() > 0.7 ? 2 : 1, 1, rnd() > 0.5 ? dark : light);
    }
  }
}
