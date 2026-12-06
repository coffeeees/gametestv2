import { PixelPainter } from '../PixelPainter';
import { PAL } from './palette';

/**
 * v0.0.4 임시 아이템 아이콘. 격자 1칸 = 16px (회전하지 않은 기준 크기 w×16 × h×16).
 * 인벤토리 UI(DOM)는 같은 캔버스를 이미지로 써서 칸 크기에 맞게 확대(최근접)한다.
 */
export const ITEM_ICON_CELL = 16;

const O = '#1a1420';

/** 고철 1×1 */
export function drawScrap(p: PixelPainter): void {
  p.rect(2, 7, 9, 6, O).rect(3, 8, 7, 4, '#8a8f98').rect(3, 8, 7, 1, '#c3c8cf');
  p.rect(7, 3, 7, 7, O).rect(8, 4, 5, 5, '#a46a3c').rect(8, 4, 5, 1, '#d39058').px(10, 6, '#6b3f22');
  p.rect(4, 10, 3, 1, '#5d6270').px(12, 8, '#6b3f22');
}

/** 기계 부품 2×2 (톱니 + 축) */
export function drawMechanicalParts(p: PixelPainter): void {
  const cx = 13;
  const cy = 13;
  p.ellipse(cx, cy, 10, 10, O);
  p.ellipse(cx, cy, 9, 9, '#9aa3ad');
  for (const [dx, dy] of [[0, -11], [0, 9], [-11, 0], [9, 0], [-8, -8], [6, -8], [-8, 6], [6, 6]]) p.rect(cx + dx, cy + dy, 3, 3, O).rect(cx + dx + 1, cy + dy + 1, 1, 1, '#9aa3ad');
  p.ellipse(cx, cy, 4, 4, O).ellipse(cx, cy, 3, 3, '#5d6270');
  p.rect(cx - 6, cy - 7, 6, 1, '#d7dde3');
  // 작은 톱니
  p.ellipse(24, 24, 6, 6, O).ellipse(24, 24, 5, 5, '#c9a24a').ellipse(24, 24, 2, 2, '#7a5a1e');
  p.rect(20, 20, 3, 1, '#f0d27a');
  // 축
  p.rect(2, 26, 14, 4, O).rect(3, 27, 12, 2, '#6f7782');
}

/** 목재 1×3 (세로) */
export function drawWood(p: PixelPainter): void {
  p.rect(3, 2, 10, 44, O);
  p.rect(4, 3, 8, 42, '#9a6431');
  p.rect(4, 3, 2, 42, '#c88a4c');
  p.rect(10, 3, 2, 42, '#6e4320');
  for (const y of [9, 20, 31, 39]) p.rect(6, y, 3, 1, '#6e4320');
  p.ellipse(8, 15, 1, 2, '#6e4320');
  // 단면
  p.rect(4, 3, 8, 3, '#e0b47a').rect(5, 4, 6, 1, '#c88a4c');
}

/** 이상 결정 1×2 */
export function drawAnomalyCrystal(p: PixelPainter): void {
  const pts: Array<[number, number, number]> = [
    [8, 3, 1], [7, 5, 3], [6, 8, 5], [5, 11, 7], [4, 14, 9], [4, 18, 9], [4, 22, 9], [5, 25, 7], [6, 27, 5], [7, 29, 3],
  ];
  for (const [x, y, w] of pts) p.rect(x - 1, y - 1, w + 2, 4, O);
  for (const [x, y, w] of pts) p.rect(x, y, w, 3, '#4aa8ff');
  p.rect(6, 9, 2, 14, '#bfe4ff');
  p.rect(10, 12, 2, 12, '#2a6fc0');
  p.px(8, 6, '#ffffff').px(7, 15, '#ffffff');
}

/** 붕대 1×1 */
export function drawBandage(p: PixelPainter): void {
  p.ellipse(8, 9, 6, 5, O);
  p.ellipse(8, 9, 5, 4, '#efe6d6');
  p.ellipse(8, 9, 2, 2, '#c9bda8');
  p.rect(10, 9, 5, 4, O).rect(11, 10, 4, 2, '#efe6d6');
  p.rect(4, 6, 3, 1, '#ffffff');
  p.rect(7, 3, 2, 3, '#d94040');
}

/** 바닥 아이템 아래 표시 (흰색 → 등급 색으로 틴트) 10×6 */
export function drawDropMarker(p: PixelPainter): void {
  p.rect(1, 2, 8, 2, '#ffffff');
  p.rect(2, 1, 6, 4, '#ffffff');
  p.rect(4, 0, 2, 6, '#ffffff');
}

/** 조사 가능한 보급 상자 32×40 (일반 상자와 구분: 군용 녹색 + 노란 띠 + 흰 표식) */
export function drawSupplyCrate(p: PixelPainter): void {
  p.rect(4, 37, 26, 3, PAL.shadow);
  p.rect(2, 6, 28, 33, PAL.outline);
  p.rect(3, 7, 26, 10, '#6f8a3a');
  p.rect(3, 11, 26, 1, '#56702b');
  p.rect(3, 17, 26, 21, '#56702b');
  p.rect(3, 17, 26, 1, PAL.outline);
  p.rect(3, 22, 26, 3, '#e8c547');
  p.rect(3, 22, 26, 1, '#fff0a0');
  p.rect(3, 18, 3, 20, '#3f5520');
  p.rect(26, 18, 3, 20, '#3f5520');
  // 흰 십자 표식
  p.rect(14, 28, 4, 8, '#f0f0f0').rect(12, 30, 8, 4, '#f0f0f0');
  p.rect(13, 9, 6, 2, '#a9c46a');
}

/** 열어 본(빈) 보급 상자 표시용: 뚜껑이 비스듬히 열린 상태 */
export function drawSupplyCrateOpen(p: PixelPainter): void {
  drawSupplyCrate(p);
  p.rect(3, 7, 26, 10, '#2a2f22');
  p.rect(3, 2, 26, 6, PAL.outline).rect(4, 3, 24, 4, '#7d9a44');
}
