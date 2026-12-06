import { MAP } from '../config/GameSettings';
import { FloorTile } from '../assets/AssetKeys';
import { createRng } from '../assets/PixelPainter';

/** 셀 위 오브젝트 종류. 추후 오브젝트가 늘어나면 여기에 추가한다. */
export const CellType = {
  Empty: 0,
  Wall: 1,
  Tree: 2,
  Crate: 3,
} as const;
export type CellType = (typeof CellType)[keyof typeof CellType];

export interface MapData {
  width: number;
  height: number;
  /** [y][x] 바닥 타일 인덱스 */
  floor: number[][];
  /** [y][x] 셀 오브젝트 */
  cells: CellType[][];
  /** 플레이어 시작 타일 */
  spawn: { tx: number; ty: number };
}

/** 내부 벽 구조물 (고정 배치). [x, y, w, h] 타일 단위, 1줄짜리 벽 세그먼트 */
const WALL_SEGMENTS: Array<[number, number, number, number]> = [
  // 북서쪽 방 (문 2곳)
  [8, 8, 12, 1],
  [8, 9, 1, 10],
  [19, 9, 1, 4],
  [19, 15, 1, 4],
  [8, 18, 5, 1],
  [15, 18, 5, 1],
  // 북동쪽 L자 벽
  [42, 10, 14, 1],
  [55, 11, 1, 10],
  // 남서쪽 두꺼운 벽 블록 (2타일 두께)
  [10, 44, 10, 2],
  [10, 46, 2, 8],
  // 남동쪽 미로형 벽
  [40, 42, 1, 12],
  [44, 42, 12, 1],
  [44, 46, 1, 8],
  [48, 50, 8, 1],
  // 중앙 근처 짧은 벽 (깊이 정렬 테스트용)
  [26, 24, 4, 1],
  [36, 38, 1, 4],
];

const PATH_HALF_WIDTH = 1;

export function generateTestMap(): MapData {
  const width = MAP.widthInTiles;
  const height = MAP.heightInTiles;
  const rnd = createRng(MAP.seed);
  const spawn = { tx: Math.floor(width / 2), ty: Math.floor(height / 2) };

  const floor: number[][] = [];
  const cells: CellType[][] = [];
  for (let y = 0; y < height; y++) {
    floor.push([]);
    cells.push([]);
    for (let x = 0; x < width; x++) {
      const r = rnd();
      floor[y].push(r < 0.6 ? FloorTile.grassA : r < 0.85 ? FloorTile.grassB : FloorTile.grassC);
      cells[y].push(CellType.Empty);
    }
  }

  // 흙 패치
  for (let i = 0; i < 14; i++) {
    const cx = Math.floor(rnd() * width);
    const cy = Math.floor(rnd() * height);
    const r = 2 + Math.floor(rnd() * 3);
    for (let y = cy - r; y <= cy + r; y++) {
      for (let x = cx - r; x <= cx + r; x++) {
        if (!inBounds(x, y, width, height)) continue;
        if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r + rnd() * 3) floor[y][x] = FloorTile.dirt;
      }
    }
  }

  // 십자 돌길
  const isPath = (x: number, y: number) =>
    Math.abs(x - spawn.tx) <= PATH_HALF_WIDTH || Math.abs(y - spawn.ty) <= PATH_HALF_WIDTH;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) if (isPath(x, y)) floor[y][x] = FloorTile.stone;
  }

  // 외곽 벽
  for (let x = 0; x < width; x++) {
    cells[0][x] = CellType.Wall;
    cells[height - 1][x] = CellType.Wall;
  }
  for (let y = 0; y < height; y++) {
    cells[y][0] = CellType.Wall;
    cells[y][width - 1] = CellType.Wall;
  }

  // 내부 벽
  for (const [sx, sy, w, h] of WALL_SEGMENTS) {
    for (let y = sy; y < sy + h; y++) {
      for (let x = sx; x < sx + w; x++) if (inBounds(x, y, width, height)) cells[y][x] = CellType.Wall;
    }
  }

  const nearSpawn = (x: number, y: number) =>
    Math.abs(x - spawn.tx) <= MAP.spawnClearRadius && Math.abs(y - spawn.ty) <= MAP.spawnClearRadius;

  /** 주변 1칸에 다른 오브젝트가 없는지 */
  const isClearAround = (x: number, y: number) => {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (!inBounds(nx, ny, width, height) || cells[ny][nx] !== CellType.Empty) return false;
      }
    }
    return true;
  };

  // 나무
  let placed = 0;
  for (let attempt = 0; attempt < 5000 && placed < MAP.treeCount; attempt++) {
    const x = 2 + Math.floor(rnd() * (width - 4));
    const y = 2 + Math.floor(rnd() * (height - 4));
    if (nearSpawn(x, y) || isPath(x, y) || !isClearAround(x, y)) continue;
    cells[y][x] = CellType.Tree;
    placed++;
  }

  // 상자 묶음
  for (let i = 0; i < MAP.crateClusterCount; i++) {
    const cx = 2 + Math.floor(rnd() * (width - 6));
    const cy = 2 + Math.floor(rnd() * (height - 6));
    const count = 1 + Math.floor(rnd() * 4);
    for (let c = 0; c < count; c++) {
      const x = cx + (c % 2);
      const y = cy + Math.floor(c / 2);
      if (nearSpawn(x, y) || isPath(x, y) || cells[y][x] !== CellType.Empty) continue;
      cells[y][x] = CellType.Crate;
    }
  }

  // 근처 데모용 상자/나무 (스폰 지점에서 바로 충돌·깊이 정렬 확인 가능)
  const demo: Array<[number, number, CellType]> = [
    [spawn.tx + 5, spawn.ty - 3, CellType.Crate],
    [spawn.tx + 6, spawn.ty - 3, CellType.Crate],
    [spawn.tx - 5, spawn.ty + 3, CellType.Tree],
    [spawn.tx + 4, spawn.ty + 4, CellType.Tree],
  ];
  for (const [x, y, type] of demo) cells[y][x] = type;

  return { width, height, floor, cells, spawn };
}

function inBounds(x: number, y: number, w: number, h: number): boolean {
  return x >= 0 && y >= 0 && x < w && y < h;
}
