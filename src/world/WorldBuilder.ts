import Phaser from 'phaser';
import { DEPTH, MAP } from '../config/GameSettings';
import { TextureKeys } from '../assets/AssetKeys';
import { CellType, MapData } from './MapData';
import { OBSTACLE_DEFS } from './ObstacleDefs';

export interface BuiltWorld {
  widthPx: number;
  heightPx: number;
  /** 정적 충돌체 그룹 (그래픽과 분리된 Zone) */
  colliders: Phaser.Physics.Arcade.StaticGroup;
  /** 깊이 정렬 대상 장애물 이미지 */
  obstacleImages: Phaser.GameObjects.Image[];
  /** 상자 셀 → 이미지·충돌 사각형 (v0.0.4 보급 상자 지정용). 키 = "tx,ty" */
  crates: Map<string, { tx: number; ty: number; image: Phaser.GameObjects.Image; rect: { x: number; y: number; width: number; height: number } }>;
  spawnPx: { x: number; y: number };
}

/**
 * MapData 를 실제 씬 오브젝트로 만든다.
 * - 바닥: Tilemap 레이어 1장 (드로우콜 최소화)
 * - 장애물: 개별 Image (Y 기반 깊이 정렬), 충돌은 별도 정적 Zone
 */
export class WorldBuilder {
  constructor(private readonly scene: Phaser.Scene) {}

  build(map: MapData): BuiltWorld {
    const ts = MAP.tileSize;
    const widthPx = map.width * ts;
    const heightPx = map.height * ts;

    this.buildFloor(map);
    const colliders = this.scene.physics.add.staticGroup();
    const obstacleImages: Phaser.GameObjects.Image[] = [];
    const crates: BuiltWorld['crates'] = new Map();

    this.buildWallColliders(map, colliders);

    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const type = map.cells[y][x];
        const def = OBSTACLE_DEFS[type];
        if (!def) continue;

        const cx = x * ts + ts / 2;
        const baseY = (y + 1) * ts + def.baseOffsetY;

        let frame: number | undefined;
        if (type === CellType.Wall) {
          // 바로 아래에 벽이 이어지면 앞면이 가려지므로 윗면 전용 프레임 사용
          const below = y + 1 < map.height ? map.cells[y + 1][x] : CellType.Wall;
          frame = below === CellType.Wall ? 1 : 0;
        }

        const img = this.scene.add.image(cx, baseY, def.texture, frame);
        img.setOrigin(def.originX, def.originY);
        img.setDepth(baseY);
        obstacleImages.push(img);

        if (!def.mergeable) {
          this.addCollider(colliders, cx, baseY - def.collider.height / 2, def.collider.width, def.collider.height);
          if (type === CellType.Crate) {
            const w = def.collider.width;
            const h = def.collider.height;
            crates.set(`${x},${y}`, { tx: x, ty: y, image: img, rect: { x: cx - w / 2, y: baseY - h, width: w, height: h } });
          }
        }
      }
    }

    const spawnPx = { x: map.spawn.tx * ts + ts / 2, y: map.spawn.ty * ts + ts / 2 };
    return { widthPx, heightPx, colliders, obstacleImages, spawnPx, crates };
  }

  private buildFloor(map: MapData): void {
    const ts = MAP.tileSize;
    const tilemap = this.scene.make.tilemap({ data: map.floor, tileWidth: ts, tileHeight: ts });
    const tileset = tilemap.addTilesetImage('floor', TextureKeys.floorTiles, ts, ts, 0, 0);
    if (!tileset) throw new Error('Failed to create floor tileset');
    const layer = tilemap.createLayer(0, tileset, 0, 0);
    if (!layer) throw new Error('Failed to create floor layer');
    layer.setDepth(DEPTH.floor);
  }

  /** 인접한 벽 셀을 큰 사각형으로 병합해 충돌체 수와 이음매 걸림을 줄인다. */
  private buildWallColliders(map: MapData, group: Phaser.Physics.Arcade.StaticGroup): void {
    const ts = MAP.tileSize;
    const used: boolean[][] = map.cells.map((row) => row.map(() => false));
    const isWall = (x: number, y: number) =>
      x < map.width && y < map.height && map.cells[y][x] === CellType.Wall && !used[y][x];

    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        if (!isWall(x, y)) continue;
        let w = 1;
        while (isWall(x + w, y)) w++;
        let h = 1;
        while (y + h < map.height && rowIsWall(x, y + h, w)) h++;
        for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) used[yy][xx] = true;
        this.addCollider(group, (x + w / 2) * ts, (y + h / 2) * ts, w * ts, h * ts);
      }
    }

    function rowIsWall(x: number, y: number, w: number): boolean {
      for (let i = 0; i < w; i++) if (!isWall(x + i, y)) return false;
      return true;
    }
  }

  private addCollider(group: Phaser.Physics.Arcade.StaticGroup, cx: number, cy: number, w: number, h: number): void {
    const zone = this.scene.add.zone(cx, cy, w, h);
    this.scene.physics.add.existing(zone, true);
    group.add(zone);
  }
}
