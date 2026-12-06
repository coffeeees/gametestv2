/**
 * 아이템·인벤토리·파밍 설정 (v0.0.4). 별도 표시가 없는 수치는 모두 프로토타입 임시값.
 * 확정 사항: D안 = 테트리스형 격자 인벤토리 + 무게 제한.
 * GAME_DESIGN.md "아이템·인벤토리" 절과 같은 값을 유지한다.
 */

/** 등급 (테두리 색만 적용. 등급별 능력치·확률 체계는 보류) */
export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'special';

export const RARITY: Record<Rarity, { label: string; color: string }> = {
  common: { label: '일반', color: '#a9b1bc' },
  uncommon: { label: '고급', color: '#5fd46b' },
  rare: { label: '희귀', color: '#4aa8ff' },
  epic: { label: '영웅', color: '#b46bff' },
  legendary: { label: '전설', color: '#ffb02e' },
  special: { label: '특수', color: '#ff5a7a' },
};

export type ItemCategory = 'material' | 'consumable';
export const CATEGORY_LABEL: Record<ItemCategory, string> = { material: '소재', consumable: '소모품' };

/** 사용 효과 (현재는 회복만) */
export interface UseEffect {
  kind: 'heal';
  amount: number;
}

/** 아이템 정의 (불변 데이터). 인스턴스(스택)는 itemId 로 참조한다 */
export interface ItemDef {
  id: string;
  name: string;
  desc: string;
  category: ItemCategory;
  rarity: Rarity;
  /** 기본(회전하지 않은) 가로·세로 칸 수 */
  w: number;
  h: number;
  /** 개당 무게 (정수 g) */
  weightG: number;
  /** 최대 중첩 수량 */
  maxStack: number;
  /** 아이콘 텍스처 키 */
  icon: string;
  use?: UseEffect;
}

/** 테스트 아이템 5종 (지시서 3절 표) */
export const ITEM_DEFS: Record<string, ItemDef> = {
  scrap: {
    id: 'scrap', name: '고철', desc: '쓸 만한 금속 조각. 제작 재료.', category: 'material', rarity: 'common',
    w: 1, h: 1, weightG: 200, maxStack: 30, icon: 'item_scrap',
  },
  mechanical_parts: {
    id: 'mechanical_parts', name: '기계 부품', desc: '톱니와 축이 달린 정밀 부품 묶음.', category: 'material', rarity: 'uncommon',
    w: 2, h: 2, weightG: 800, maxStack: 10, icon: 'item_mechanical_parts',
  },
  wood: {
    id: 'wood', name: '목재', desc: '길게 자른 목재. 건축·제작 재료.', category: 'material', rarity: 'common',
    w: 1, h: 3, weightG: 500, maxStack: 10, icon: 'item_wood',
  },
  anomaly_crystal: {
    id: 'anomaly_crystal', name: '이상 결정', desc: '희미하게 빛나는 결정. 변이체 체내에서 발견된다.', category: 'material', rarity: 'rare',
    w: 1, h: 2, weightG: 400, maxStack: 5, icon: 'item_anomaly_crystal',
  },
  bandage: {
    id: 'bandage', name: '붕대', desc: '응급 처치용 붕대.', category: 'consumable', rarity: 'common',
    w: 1, h: 1, weightG: 100, maxStack: 5, icon: 'item_bandage', use: { kind: 'heal', amount: 25 },
  },
};

export const ITEM_IDS = Object.keys(ITEM_DEFS);

/** 배낭 (지시서 4·5절) */
export const BACKPACK = {
  cols: 6,
  rows: 5,
} as const;

/** 무게 (정수 g). 기준 25kg, 절대 획득 한도 150% = 37.5kg (지시서 5절 확정 표) */
export const WEIGHT = {
  baseG: 25_000,
  hardLimitG: 37_500,
  /** 기준 대비 무게 구간: upToG 이하이면 해당 배율 (위에서부터 검사) */
  tiers: [
    { key: 'normal', label: '정상', upToG: 25_000, speedMul: 1.0, sprintSpMul: 1.0, color: '#e8e8e8' },
    { key: 'over', label: '과적', upToG: 30_000, speedMul: 0.9, sprintSpMul: 1.25, color: '#ffd23f' },
    { key: 'heavy', label: '심각한 과적', upToG: 37_500, speedMul: 0.75, sprintSpMul: 1.5, color: '#ff6464' },
  ],
} as const;

/** 보급 상자 (지시서 7절, 임시) */
export const CRATES = {
  count: 5,
  cols: 4,
  rows: 3,
  /** 내용물 난수 시드 (장면 시작 시 한 번 생성, 열고 닫아도 유지) */
  seed: 404,
  /** 스폰에서 최소 거리 (타일). 테스트 편의상 가까운 기존 상자부터 사용 */
  minSpawnDistTiles: 4,
  /** 상자끼리 최소 간격 (타일) */
  minSpacingTiles: 5,
  /** 내용물 후보 (각 항목 독립 판정). qty: [최소, 최대] */
  contents: [
    { itemId: 'scrap', chance: 1.0, qty: [2, 6] },
    { itemId: 'wood', chance: 0.7, qty: [1, 3] },
    { itemId: 'mechanical_parts', chance: 0.5, qty: [1, 2] },
    // 붕대 1개 또는 이상 결정 1개 중 하나 (pickOne)
    { pickOne: ['bandage', 'anomaly_crystal'], chance: 0.6, qty: [1, 1] },
  ] as ReadonlyArray<{ itemId?: string; pickOne?: string[]; chance: number; qty: readonly [number, number] }>,
} as const;

/** 변이체 드롭 (지시서 6절 제안값, 각 항목 독립 판정) */
export const MONSTER_LOOT = {
  seed: 4004,
  table: [
    { itemId: 'scrap', chance: 1.0, qty: [1, 3] },
    { itemId: 'mechanical_parts', chance: 0.3, qty: [1, 1] },
    { itemId: 'anomaly_crystal', chance: 0.1, qty: [1, 1] },
    { itemId: 'bandage', chance: 0.15, qty: [1, 1] },
  ] as ReadonlyArray<{ itemId: string; chance: number; qty: readonly [number, number] }>,
} as const;

/** 상호작용 (E) */
export const INTERACT = {
  /** 바닥 아이템·상자까지 최대 거리 (플레이어 발 기준, px) */
  rangePx: 48,
  /** 상자 조사 중 이 거리를 넘으면 조사 창 자동 종료 (열 때보다 약간 넓게: 경계에서 떨림 방지) */
  closeRangePx: 56,
  /** 바닥 아이템 이름·수량 표시 거리 */
  labelRangePx: 96,
  /** 이름표 최대 표시 개수 (가까운 순) */
  maxLabels: 6,
} as const;

/** 바닥 아이템 */
export const WORLD_DROP = {
  /** 한 몬스터의 여러 드롭을 흩뿌리는 반경 (px) */
  scatterPx: 14,
  /** 버리기 위치 후보 거리 (플레이어 발 기준, px) */
  discardRingsPx: [18, 28, 40] as readonly number[],
  /** 장애물과 이 거리(px) 이상 떨어진 위치에만 놓는다 */
  obstaclePadPx: 6,
  /** 바닥 아이콘 크기 (월드 px) */
  iconPx: 14,
  /** 바닥 아이템 동시 존재 상한 (넘으면 생성 거절 → 원본 유지) */
  maxDrops: 300,
} as const;

/** 인벤토리 UI */
export const INVENTORY_UI = {
  /** 격자 칸 크기 (CSS px) */
  cellPx: 44,
  /** 메시지 표시 시간 (초) */
  toastSec: 2.2,
  /** 드래그 시작 이동 거리 (CSS px) */
  dragThresholdPx: 4,
} as const;

/** 개발자 기능 */
export const ITEM_DEV = {
  /** I: 테스트 아이템 지급 (배낭 자동 배치, 남는 것은 지급 안 함) */
  grant: [
    { itemId: 'scrap', qty: 20 },
    { itemId: 'mechanical_parts', qty: 2 },
    { itemId: 'wood', qty: 4 },
    { itemId: 'anomaly_crystal', qty: 2 },
    { itemId: 'bandage', qty: 3 },
  ],
  /** O / P: 커서 위치에 바닥 아이템 생성 개수 */
  spawnSmall: 10,
  spawnLarge: 100,
} as const;
