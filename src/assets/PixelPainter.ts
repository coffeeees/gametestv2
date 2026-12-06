/**
 * 캔버스에 정수 좌표 픽셀 단위로 그리는 헬퍼.
 * 임시 도트 그래픽 생성 전용이다.
 */
export class PixelPainter {
  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private ox = 0,
    private oy = 0,
  ) {
    ctx.imageSmoothingEnabled = false;
  }

  /** 이후 그리기 좌표의 원점을 이동 (스프라이트시트 프레임 단위 작업용) */
  setOrigin(x: number, y: number): this {
    this.ox = x;
    this.oy = y;
    return this;
  }

  rect(x: number, y: number, w: number, h: number, color: string): this {
    this.ctx.fillStyle = color;
    this.ctx.fillRect(Math.round(this.ox + x), Math.round(this.oy + y), Math.round(w), Math.round(h));
    return this;
  }

  px(x: number, y: number, color: string): this {
    return this.rect(x, y, 1, 1, color);
  }

  /** 픽셀 단위 채워진 타원 (안티앨리어싱 없음) */
  ellipse(cx: number, cy: number, rx: number, ry: number, color: string): this {
    for (let y = -ry; y <= ry; y++) {
      const half = Math.floor(rx * Math.sqrt(Math.max(0, 1 - (y * y) / (ry * ry))));
      if (half <= 0) continue;
      this.rect(cx - half, cy + y, half * 2, 1, color);
    }
    return this;
  }

  /** 1px 외곽선 사각형 */
  outline(x: number, y: number, w: number, h: number, color: string): this {
    this.rect(x, y, w, 1, color);
    this.rect(x, y + h - 1, w, 1, color);
    this.rect(x, y, 1, h, color);
    this.rect(x + w - 1, y, 1, h, color);
    return this;
  }
}

/** 시드 기반 의사 난수 (mulberry32). 텍스처/맵 생성을 결정적으로 만든다. */
export function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
