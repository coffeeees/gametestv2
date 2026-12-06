import { TextureKeys } from '../assets/AssetKeys';
import { CellType } from './MapData';

/**
 * 장애물 정의. 그래픽(텍스처/원점)과 충돌 영역을 분리해서 정의하므로
 * 그래픽 교체 시 충돌 판정은 영향을 받지 않는다.
 *
 * 좌표 기준: 셀의 하단 중앙 (cellCenterX, cellBottomY)
 */
export interface ObstacleDef {
  texture: string;
  /** 이미지 원점 (0~1). 원점이 "바닥 기준선"이 되어 깊이 정렬에 쓰인다. */
  originX: number;
  originY: number;
  /** 셀 하단 기준 바닥 기준선 Y 오프셋 (음수 = 위쪽) */
  baseOffsetY: number;
  /** 바닥 기준선에 붙는 충돌 박스 크기. (박스 하단 = 바닥 기준선) */
  collider: { width: number; height: number };
  /** 인접 셀 병합 가능한 타일형 장애물인지 (벽) */
  mergeable: boolean;
}

export const OBSTACLE_DEFS: Partial<Record<CellType, ObstacleDef>> = {
  [CellType.Wall]: {
    texture: TextureKeys.wall,
    originX: 0.5,
    originY: 1,
    baseOffsetY: 0,
    collider: { width: 32, height: 32 },
    mergeable: true,
  },
  [CellType.Tree]: {
    texture: TextureKeys.tree,
    originX: 0.5,
    originY: 92 / 96,
    baseOffsetY: -6,
    collider: { width: 14, height: 10 },
    mergeable: false,
  },
  [CellType.Crate]: {
    texture: TextureKeys.crate,
    originX: 0.5,
    originY: 1,
    baseOffsetY: -2,
    collider: { width: 28, height: 20 },
    mergeable: false,
  },
};
