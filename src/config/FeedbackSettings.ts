/**
 * 타격감·연출 설정 (크기, 색, 재생 속도, 강도). 모두 조정 가능한 테스트 값.
 */

export interface VfxSpec {
  /** 텍스처/애니메이션 키 (public/assets/vfx/pixelfx/<file>.png|json) */
  file: string;
  /** 배율 (1 = PixelFX 원본 픽셀 크기 = 월드 픽셀) */
  scale: number;
  /** 재생 속도 배율 (1 = 원본 fps) */
  speed: number;
  alpha: number;
  /** 회전 원점 (원본 프레임 픽셀 좌표). 생략 시 PixelFX pivot */
  pivot?: { x: number; y: number };
  /** 색 보정 (0xffffff = 원본) */
  tint: number;
}

export const VFX: Record<'muzzle' | 'tracer' | 'impactWall' | 'impactHit' | 'meleeSlash' | 'meleeHit' | 'monsterSlash' | 'deathPoof' | 'itemDrop' | 'itemPickup' | 'heal', VfxSpec> = {
  // 총구 화염: 이펙트 원점은 바닥, 총구는 바닥에서 height(26)px 위 → (44, 66-26)
  muzzle: { file: 'muzzle', scale: 0.6, speed: 1, alpha: 1, pivot: { x: 44, y: 40 }, tint: 0xffffff },
  tracer: { file: 'tracer', scale: 0.6, speed: 1, alpha: 1, tint: 0xffffff },
  // 벽 충돌: 원점(116,84)에서 height(24)px 위가 충돌 지점
  impactWall: { file: 'impact_wall', scale: 0.55, speed: 1.2, alpha: 1, pivot: { x: 116, y: 60 }, tint: 0xffffff },
  // 표적 피격: 원점(44,64)에서 height(20)px 위
  impactHit: { file: 'impact_hit', scale: 0.55, speed: 1.2, alpha: 1, pivot: { x: 44, y: 44 }, tint: 0xffffff },
  // 근접 궤적: 원점 = 공격자 중심, 반경 40px (판정과 동일 크기이므로 scale 은 1 고정 권장)
  meleeSlash: { file: 'melee_slash', scale: 1, speed: 1, alpha: 0.95, tint: 0xffffff },
  // 근접 타격 지점: 원점(64,72)에서 height(22)px 위
  meleeHit: { file: 'melee_hit', scale: 0.45, speed: 1.3, alpha: 1, pivot: { x: 64, y: 50 }, tint: 0xffffff },
  // v0.0.3 몬스터: 공격 궤적(판정 부채꼴과 같은 반경 36px·90°, 바닥 높이에 그림), 사망
  monsterSlash: { file: 'monster_slash', scale: 1, speed: 1, alpha: 0.95, tint: 0xffffff },
  deathPoof: { file: 'death_poof', scale: 0.6, speed: 1.2, alpha: 0.9, tint: 0xffffff },
  // v0.0.4 아이템: 바닥 아이템 등장(금색, 작게), 획득(청록), 붕대 회복 (원점 = 바닥)
  itemDrop: { file: 'item_drop', scale: 0.3, speed: 1.2, alpha: 0.9, tint: 0xffffff },
  itemPickup: { file: 'item_pickup', scale: 0.35, speed: 1.3, alpha: 0.95, tint: 0xffffff },
  heal: { file: 'heal', scale: 0.55, speed: 1.4, alpha: 0.9, tint: 0xffffff },
};

export const VFX_LIMITS = {
  /** PixelFX 스프라이트 동시 개수 상한 (초과 시 가장 오래된 것 재사용) */
  maxSprites: 48,
  maxCasings: 24,
  maxAfterimages: 12,
  maxDamageNumbers: 24,
} as const;

export const RECOIL = {
  /** 발사 시 무기가 뒤로 밀리는 거리 (px) */
  kick: 3,
  recoverSec: 0.09,
} as const;

export const CASING = {
  /** 배출 속도 (px/s, 조준 방향 수직 + 약간 뒤) */
  speed: 70,
  /** 떨어지는 높이 기준 중력 (px/s²) */
  gravity: 520,
  lifeSec: 1.2,
  fadeSec: 0.4,
} as const;

export const AFTERIMAGE = {
  intervalSec: 0.035,
  lifeSec: 0.22,
  alpha: 0.5,
  tint: 0x7fb4ff,
} as const;

export const HIT_FLASH = {
  durationSec: 0.06,
  playerTint: 0xff5050,
  playerDurationSec: 0.12,
} as const;

export const DAMAGE_NUMBER = {
  fontSize: 10,
  riseSpeed: 28,
  lifeSec: 0.6,
  color: '#ffffff',
  playerColor: '#ff6464',
  strokeColor: '#1a1420',
} as const;

/** 화면 흔들림 (월드 px, 감쇠 시간) */
export const SHAKE = {
  fire: { amplitude: 1, durationSec: 0.06 },
  melee: { amplitude: 2, durationSec: 0.1 },
  playerHit: { amplitude: 3, durationSec: 0.16 },
} as const;

export const AUDIO = {
  masterVolume: 0.35,
  /** 동시 재생 상한 */
  maxVoices: 16,
} as const;

export const FEEDBACK_DEFAULTS = {
  vfxEnabled: true,
  shakeEnabled: true,
} as const;
