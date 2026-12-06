import { PixelPainter } from '../PixelPainter';
import { PAL } from './palette';

export type Facing = 'front' | 'back';

interface Part {
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  shade?: string;
}

/**
 * 64×64 프레임 하나에 임시 캐릭터를 그린다. 발바닥 기준 y = 60.
 * frameIndex: 0,1 = idle / 2..5 = walk
 */
export function drawPlayerFrame(p: PixelPainter, facing: Facing, frameIndex: number): void {
  const isWalk = frameIndex >= 2;
  const walkPhase = isWalk ? frameIndex - 2 : 0;
  // 상체 흔들림(bob)
  const bob = isWalk ? (walkPhase % 2 === 1 ? 1 : 0) : frameIndex === 1 ? 1 : 0;
  // 다리 들림: walk0 왼다리, walk2 오른다리
  const leftLift = isWalk && walkPhase === 0 ? 2 : 0;
  const rightLift = isWalk && walkPhase === 2 ? 2 : 0;
  // 팔 흔들림
  const armSwing = isWalk ? (walkPhase === 0 ? 1 : walkPhase === 2 ? -1 : 0) : 0;

  p.ellipse(32, 60, 10, 3, PAL.shadow);

  const parts: Part[] = [
    // legs
    { x: 27, y: 47 - leftLift, w: 4, h: 10, color: PAL.pants, shade: PAL.pantsShade },
    { x: 33, y: 47 - rightLift, w: 4, h: 10, color: PAL.pants, shade: PAL.pantsShade },
    // boots
    { x: 26, y: 57 - leftLift, w: 5, h: 3, color: PAL.boot },
    { x: 33, y: 57 - rightLift, w: 5, h: 3, color: PAL.boot },
    // arms
    { x: 22, y: 36 + bob + armSwing, w: 3, h: 10, color: PAL.jacket, shade: PAL.jacketShade },
    { x: 39, y: 36 + bob - armSwing, w: 3, h: 10, color: PAL.jacket, shade: PAL.jacketShade },
    // torso
    { x: 25, y: 35 + bob, w: 14, h: 13, color: PAL.jacket, shade: PAL.jacketShade },
    // head
    { x: 25, y: 21 + bob, w: 14, h: 14, color: facing === 'front' ? PAL.skin : PAL.hair, shade: facing === 'front' ? PAL.skinShade : PAL.hairLight },
  ];

  // 외곽선 먼저, 그 위에 채우기
  for (const part of parts) p.rect(part.x - 1, part.y - 1, part.w + 2, part.h + 2, PAL.outline);
  for (const part of parts) {
    p.rect(part.x, part.y, part.w, part.h, part.color);
    if (part.shade) p.rect(part.x + part.w - 1, part.y, 1, part.h, part.shade);
  }

  // 손
  p.rect(22, 44 + bob + armSwing, 3, 2, PAL.skin);
  p.rect(39, 44 + bob - armSwing, 3, 2, PAL.skin);
  // 벨트
  p.rect(25, 46 + bob, 14, 2, PAL.belt);

  if (facing === 'front') {
    // 머리카락 (앞머리)
    p.rect(24, 19 + bob, 16, 5, PAL.outline);
    p.rect(25, 20 + bob, 14, 4, PAL.hair);
    p.rect(25, 24 + bob, 2, 4, PAL.hair);
    p.rect(37, 24 + bob, 2, 4, PAL.hair);
    p.rect(27, 20 + bob, 6, 1, PAL.hairLight);
    // 눈
    p.rect(29, 28 + bob, 1, 2, PAL.eye);
    p.rect(34, 28 + bob, 1, 2, PAL.eye);
    // 옷깃
    p.rect(30, 35 + bob, 4, 2, PAL.skinShade);
    p.rect(31, 37 + bob, 2, 8, PAL.jacketShade);
  } else {
    // 뒷머리
    p.rect(24, 19 + bob, 16, 3, PAL.outline);
    p.rect(25, 20 + bob, 14, 2, PAL.hair);
    p.rect(27, 23 + bob, 8, 1, PAL.hairLight);
    p.rect(30, 33 + bob, 4, 2, PAL.skinShade);
    // 배낭
    p.rect(26, 36 + bob, 12, 10, PAL.outline);
    p.rect(27, 37 + bob, 10, 8, PAL.backpack);
    p.rect(27, 41 + bob, 10, 1, PAL.backpackShade);
    p.rect(36, 37 + bob, 1, 8, PAL.backpackShade);
  }
}
