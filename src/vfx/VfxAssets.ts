import Phaser from 'phaser';
import { VFX, VfxSpec } from '../config/FeedbackSettings';

export type VfxName = keyof typeof VFX;

/** PixelFX 스프라이트시트 경로 (public/ 기준). tools/bake-pixelfx.mjs 가 생성 */
const BASE = 'assets/vfx/pixelfx/';

export function vfxTextureKey(spec: VfxSpec): string {
  return `vfx_${spec.file}`;
}
export function vfxAnimKey(spec: VfxSpec): string {
  return `vfx_anim_${spec.file}`;
}

/** BootScene.preload 에서 호출: 아틀라스 로드 */
export function preloadVfx(scene: Phaser.Scene): void {
  const files = new Set(Object.values(VFX).map((s) => s.file));
  for (const f of files) scene.load.atlas(`vfx_${f}`, `${BASE}${f}.png`, `${BASE}${f}.json`);
}

interface PixelFxMeta {
  fps: number;
  loop: boolean;
  frameSize: [number, number];
  pivot: [number, number];
}

/** 로드된 아틀라스로 애니메이션 생성. 원본 fps 와 루프 여부는 시트 JSON 의 meta.pixelfx 를 따른다 */
export function createVfxAnimations(scene: Phaser.Scene): void {
  const done = new Set<string>();
  for (const spec of Object.values(VFX)) {
    if (done.has(spec.file)) continue;
    done.add(spec.file);
    const key = vfxTextureKey(spec);
    const meta = getPixelFxMeta(scene, spec);
    const names = scene.textures.get(key).getFrameNames()
      .sort((a, b) => frameIndex(a) - frameIndex(b));
    if (scene.anims.exists(vfxAnimKey(spec))) continue;
    scene.anims.create({
      key: vfxAnimKey(spec),
      frames: names.map((frame) => ({ key, frame })),
      frameRate: meta.fps,
      repeat: meta.loop ? -1 : 0,
    });
  }
}

export function getPixelFxMeta(scene: Phaser.Scene, spec: VfxSpec): PixelFxMeta {
  // Phaser 는 아틀라스 JSON 의 meta 를 texture.customData 에 보관한다
  const tex = scene.textures.get(vfxTextureKey(spec));
  const custom = (tex.customData as { meta?: { pixelfx?: PixelFxMeta } }).meta?.pixelfx;
  if (!custom) throw new Error(`PixelFX meta missing for ${spec.file}`);
  return custom;
}

/** 스펙의 회전 원점 (0~1) */
export function vfxOrigin(scene: Phaser.Scene, spec: VfxSpec): { x: number; y: number } {
  const meta = getPixelFxMeta(scene, spec);
  const [w, h] = meta.frameSize;
  const px = spec.pivot?.x ?? meta.pivot[0];
  const py = spec.pivot?.y ?? meta.pivot[1];
  return { x: px / w, y: py / h };
}

function frameIndex(name: string): number {
  const m = /(\d+)$/.exec(name);
  return m ? Number(m[1]) : 0;
}
