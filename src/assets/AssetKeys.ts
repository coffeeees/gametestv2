/**
 * 텍스처/애니메이션 키 목록.
 * 임시 그래픽을 정식 에셋으로 교체할 때 키는 그대로 두고
 * 로딩 방식(PlaceholderAssetFactory → Loader)만 바꾸면 된다.
 */
export const TextureKeys = {
  floorTiles: 'tex_floor_tiles',
  player: 'tex_player',
  pistol: 'tex_pistol',
  wall: 'tex_wall',
  tree: 'tex_tree',
  crate: 'tex_crate',
  crosshair: 'tex_crosshair',
  // v0.0.2
  bullet: 'tex_bullet',
  enemyBullet: 'tex_enemy_bullet',
  casing: 'tex_casing',
  targetNormal: 'tex_target_normal',
  targetInfinite: 'tex_target_infinite',
  targetKnockback: 'tex_target_knockback',
  targetBroken: 'tex_target_broken',
  turretBase: 'tex_turret_base',
  turretBarrel: 'tex_turret_barrel',
  turretBroken: 'tex_turret_broken',
  // v0.0.3
  mutant: 'tex_mutant',
  mutantDead: 'tex_mutant_dead',
  // v0.0.4 아이템 (아이콘 키는 ItemSettings.ITEM_DEFS[].icon 과 같다)
  itemScrap: 'item_scrap',
  itemMechanicalParts: 'item_mechanical_parts',
  itemWood: 'item_wood',
  itemAnomalyCrystal: 'item_anomaly_crystal',
  itemBandage: 'item_bandage',
  dropMarker: 'tex_drop_marker',
  supplyCrate: 'tex_supply_crate',
  supplyCrateOpen: 'tex_supply_crate_open',
} as const;

export const AnimKeys = {
  playerIdleFront: 'anim_player_idle_front',
  playerWalkFront: 'anim_player_walk_front',
  playerIdleBack: 'anim_player_idle_back',
  playerWalkBack: 'anim_player_walk_back',
} as const;

/** 바닥 타일셋 내 타일 인덱스 */
export const FloorTile = {
  grassA: 0,
  grassB: 1,
  grassC: 2,
  dirt: 3,
  stone: 4,
} as const;
export const FLOOR_TILE_COUNT = 5;

/** 플레이어 스프라이트시트 레이아웃: 행 = 방향, 열 = 프레임 */
export const PlayerSheet = {
  columns: 6, // idle0, idle1, walk0..walk3
  rows: 2, // 0 = front, 1 = back
  idleFrames: [0, 1],
  walkFrames: [2, 3, 4, 5],
} as const;
