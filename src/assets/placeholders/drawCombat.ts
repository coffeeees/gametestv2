import { PixelPainter } from '../PixelPainter';
import { PAL } from './palette';

/** VFX OFF 일 때의 총알 (8×3, 원점 = 앞쪽 끝) */
export function drawBullet(p: PixelPainter): void {
  p.rect(0, 0, 8, 3, 'rgba(255,200,80,0.35)');
  p.rect(2, 1, 6, 1, '#ffe26b');
  p.rect(6, 0, 2, 3, '#fff3a6');
  p.px(7, 1, '#ffffff');
}

/** 자동 공격 표적의 테스트 투사체 (7×7 붉은 구) */
export function drawEnemyBullet(p: PixelPainter): void {
  p.ellipse(3, 3, 3, 3, '#5c0f12');
  p.ellipse(3, 3, 2, 2, '#e2401f');
  p.rect(2, 2, 2, 2, '#ffb38a');
  p.px(2, 2, '#ffffff');
}

/** 탄피 3×2 */
export function drawCasing(p: PixelPainter): void {
  p.rect(0, 0, 3, 2, '#8c5c1c');
  p.rect(0, 0, 2, 1, '#ffe39a');
  p.px(2, 1, '#4a2e10');
}

/** 표적 32×48, 발 기준선 y = 46 */
export function drawDummy(p: PixelPainter, variant: 'normal' | 'infinite'): void {
  const body = variant === 'normal' ? '#c9a15a' : '#8f8aa3';
  const shade = variant === 'normal' ? '#9c7a3e' : '#6a6680';
  const band = variant === 'normal' ? '#c9281f' : '#ffd23f';
  p.ellipse(16, 46, 10, 3, PAL.shadow);
  // 받침대
  p.rect(9, 42, 14, 5, PAL.outline);
  p.rect(10, 43, 12, 3, PAL.trunkDark);
  p.rect(14, 30, 4, 13, PAL.outline);
  p.rect(15, 30, 2, 13, PAL.trunk);
  // 몸통
  p.rect(7, 13, 18, 19, PAL.outline);
  p.rect(8, 14, 16, 17, body);
  p.rect(21, 14, 3, 17, shade);
  p.rect(8, 21, 16, 3, band);
  // 머리
  p.rect(10, 3, 12, 11, PAL.outline);
  p.rect(11, 4, 10, 9, body);
  p.rect(19, 4, 2, 9, shade);
  if (variant === 'normal') {
    p.rect(13, 7, 2, 2, PAL.outline);
    p.rect(17, 7, 2, 2, PAL.outline);
  } else {
    // ∞ 표시
    p.rect(12, 7, 3, 3, PAL.outline);
    p.rect(17, 7, 3, 3, PAL.outline);
    p.px(13, 8, body);
    p.px(18, 8, body);
    p.px(15, 8, PAL.outline);
    p.px(16, 8, PAL.outline);
  }
  // 팔
  p.rect(3, 15, 5, 4, PAL.outline);
  p.rect(4, 16, 4, 2, body);
  p.rect(24, 15, 5, 4, PAL.outline);
  p.rect(24, 16, 4, 2, body);
}

/** 넉백 표적 (모래주머니 통) 32×40, 발 기준선 y = 38 */
export function drawKnockbackTarget(p: PixelPainter): void {
  p.ellipse(16, 38, 11, 3, PAL.shadow);
  p.rect(5, 8, 22, 31, PAL.outline);
  p.rect(6, 9, 20, 29, '#3f6fa8');
  p.rect(6, 9, 20, 4, '#62a0d8');
  p.rect(22, 13, 4, 25, '#2c4f7c');
  p.rect(6, 20, 20, 2, '#1d3557');
  p.rect(6, 30, 20, 2, '#1d3557');
  p.rect(10, 15, 3, 3, '#ffffff');
}

/** 부서진 표적 32×48 (그루터기) */
export function drawBrokenDummy(p: PixelPainter): void {
  p.ellipse(16, 46, 10, 3, PAL.shadow);
  p.rect(9, 42, 14, 5, PAL.outline);
  p.rect(10, 43, 12, 3, PAL.trunkDark);
  p.rect(14, 36, 4, 7, PAL.outline);
  p.rect(15, 37, 2, 6, PAL.trunk);
  p.rect(9, 44, 4, 2, '#c9a15a');
  p.rect(20, 45, 3, 1, '#c9a15a');
}

/** 자동 공격 표적 받침 32×40, 발 기준선 y = 38. 포신 회전축 ≈ (16, 16) = 바닥에서 22px 위 */
export function drawTurretBase(p: PixelPainter, broken: boolean): void {
  p.ellipse(16, 38, 12, 3, PAL.shadow);
  p.rect(4, 22, 24, 17, PAL.outline);
  p.rect(5, 23, 22, 15, broken ? '#4a4757' : '#5e5a6b');
  p.rect(5, 23, 22, 3, broken ? '#5e5a6b' : '#8d8a99');
  p.rect(8, 30, 16, 2, PAL.outline);
  if (!broken) {
    p.rect(9, 10, 14, 13, PAL.outline);
    p.rect(10, 11, 12, 11, '#6f6f78');
    p.rect(10, 11, 12, 2, '#86868f');
    p.rect(14, 32, 4, 3, '#ff4d4d');
  } else {
    p.rect(10, 18, 12, 5, PAL.outline);
    p.rect(11, 19, 10, 3, '#4a4757');
  }
}

/** 포신 16×6, 원점 = (2, 3) */
export function drawTurretBarrel(p: PixelPainter): void {
  p.rect(0, 0, 16, 6, PAL.outline);
  p.rect(1, 1, 14, 4, PAL.metal);
  p.rect(1, 1, 14, 1, PAL.metalLight);
  p.rect(13, 1, 2, 4, '#e2401f');
}
