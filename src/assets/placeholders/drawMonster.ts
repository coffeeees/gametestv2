import { PixelPainter } from '../PixelPainter';
import { PAL } from './palette';

/**
 * 변이체 임시 도트 (32×40, 발 기준선 y = 38, 오른쪽을 바라봄).
 * 프레임: 0 대기, 1·2 걷기, 3 공격 준비(팔을 뒤로 젖힘)
 */
export const MUTANT_FRAME = { width: 32, height: 40, footY: 38, frames: 4 } as const;

const SKIN = '#7f9a6a';
const SKIN_SHADE = '#5d7550';
const SKIN_LIGHT = '#a3bd8c';
const RAG = '#5a4a5e';
const RAG_SHADE = '#43374a';
const CLAW = '#e8e2c8';
const EYE = '#ff5a3c';

export function drawMutantFrame(p: PixelPainter, frame: number): void {
  const step = frame === 1 ? 1 : frame === 2 ? -1 : 0;
  const windup = frame === 3;
  const lean = windup ? -2 : 0;
  p.ellipse(16, 38, 9, 2, PAL.shadow);

  // 다리 (걷기: 앞뒤로 엇갈림)
  p.rect(11 + step, 29, 4, 9, PAL.outline);
  p.rect(12 + step, 30, 2, 7, RAG_SHADE);
  p.rect(17 - step, 29, 4, 9, PAL.outline);
  p.rect(18 - step, 30, 2, 7, RAG);
  p.rect(10 + step, 36, 6, 2, PAL.outline);
  p.rect(16 - step, 36, 6, 2, PAL.outline);

  // 몸통 (구부정)
  const bx = 9 + lean;
  p.rect(bx, 14, 15, 17, PAL.outline);
  p.rect(bx + 1, 15, 13, 15, RAG);
  p.rect(bx + 10, 15, 4, 15, RAG_SHADE);
  p.rect(bx + 1, 15, 6, 6, SKIN);
  p.rect(bx + 2, 16, 3, 2, SKIN_LIGHT);
  p.rect(bx + 4, 24, 7, 2, RAG_SHADE);

  // 머리 (앞으로 튀어나옴)
  const hx = 15 + lean;
  p.rect(hx, 6, 11, 11, PAL.outline);
  p.rect(hx + 1, 7, 9, 9, SKIN);
  p.rect(hx + 1, 13, 9, 3, SKIN_SHADE);
  p.rect(hx + 2, 7, 4, 2, SKIN_LIGHT);
  p.rect(hx + 6, 9, 2, 2, EYE);
  p.px(hx + 9, 10, EYE);
  p.rect(hx + 5, 14, 5, 1, PAL.outline);
  p.px(hx + 6, 15, CLAW);
  p.px(hx + 8, 15, CLAW);

  // 뒤쪽 팔 (작음)
  p.rect(bx - 2, 17, 4, 9, PAL.outline);
  p.rect(bx - 1, 18, 2, 7, SKIN_SHADE);

  // 앞쪽 팔 (비대한 변이 팔 + 발톱)
  if (windup) {
    // 뒤로 젖혀 올린 팔
    p.rect(bx - 6, 4, 9, 14, PAL.outline);
    p.rect(bx - 5, 5, 7, 12, SKIN);
    p.rect(bx - 5, 12, 7, 5, SKIN_SHADE);
    p.rect(bx - 8, 1, 3, 4, PAL.outline);
    p.rect(bx - 7, 2, 1, 2, CLAW);
    p.rect(bx - 4, 0, 3, 4, PAL.outline);
    p.rect(bx - 3, 1, 1, 2, CLAW);
    p.rect(bx, 1, 3, 4, PAL.outline);
    p.rect(bx + 1, 2, 1, 2, CLAW);
  } else {
    const ay = 17 + (step !== 0 ? 1 : 0);
    p.rect(bx + 11, ay, 8, 12, PAL.outline);
    p.rect(bx + 12, ay + 1, 6, 10, SKIN);
    p.rect(bx + 12, ay + 7, 6, 4, SKIN_SHADE);
    p.rect(bx + 15, ay + 1, 2, 3, SKIN_LIGHT);
    // 발톱
    p.rect(bx + 18, ay + 8, 4, 2, PAL.outline);
    p.rect(bx + 19, ay + 8, 3, 1, CLAW);
    p.rect(bx + 18, ay + 11, 4, 2, PAL.outline);
    p.rect(bx + 19, ay + 11, 3, 1, CLAW);
    p.rect(bx + 16, ay + 12, 3, 3, PAL.outline);
    p.px(bx + 17, ay + 13, CLAW);
  }
}

/** 쓰러진 변이체 (32×40, 발 기준선 y = 38) */
export function drawMutantDead(p: PixelPainter): void {
  p.ellipse(16, 37, 13, 3, PAL.shadow);
  p.rect(3, 30, 26, 8, PAL.outline);
  p.rect(4, 31, 14, 6, RAG);
  p.rect(4, 34, 14, 3, RAG_SHADE);
  p.rect(18, 31, 10, 6, SKIN);
  p.rect(18, 34, 10, 3, SKIN_SHADE);
  p.rect(23, 32, 2, 1, PAL.outline);
  p.rect(0, 33, 5, 4, PAL.outline);
  p.rect(1, 34, 3, 2, SKIN_SHADE);
  p.px(0, 36, CLAW);
}
