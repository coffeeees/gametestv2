import Phaser from 'phaser';
import { KEYS, MAP, MAX_FRAME_MS } from '../config/GameSettings';
import { VFX } from '../config/FeedbackSettings';
import { InputController } from '../input/InputController';
import { Player } from '../entities/Player';
import { CameraController } from '../systems/CameraController';
import { generateTestMap } from '../world/MapData';
import { WorldBuilder } from '../world/WorldBuilder';
import { DEBUG_STATE_REGISTRY_KEY, DebugState, HUD_STATE_REGISTRY_KEY, HudState } from '../debug/DebugState';
import { HitboxDebugView } from '../debug/HitboxDebugView';
import { Rect } from '../combat/Geometry';
import { Hurtable } from '../combat/Hurtable';
import { Pistol } from '../combat/Pistol';
import { PlayerCombat } from '../combat/PlayerCombat';
import { PlayerHurtable } from '../combat/PlayerHurtable';
import { PlayerStats } from '../combat/PlayerStats';
import { Projectile, ProjectileLook, ProjectileSystem } from '../combat/ProjectileSystem';
import { StaticObstacles } from '../combat/StaticObstacles';
import { TargetManager } from '../targets/TargetManager';
import { NavGrid } from '../ai/NavGrid';
import { PathService } from '../ai/PathService';
import { MonsterManager } from '../monsters/MonsterManager';
import { CombatFeedbackView } from '../vfx/CombatFeedback';
import { getPixelFxMeta, vfxAnimKey, vfxTextureKey } from '../vfx/VfxAssets';
import { TextureKeys } from '../assets/AssetKeys';
import { ItemController } from '../items/ItemController';
import { ITEM_DEV } from '../config/ItemSettings';
import { SceneKeys } from './SceneKeys';

/**
 * 월드 씬: 맵, 플레이어, 전투, 표적, 카메라.
 *
 * 프레임 순서 (Phaser 3.90 Systems.step: PRE_UPDATE → UPDATE → Scene.update() → POST_UPDATE)
 *  1) beforePhysics() [PRE_UPDATE]  : SP 시간 진행, 대시 시작, 이동/달리기/대시 속도 설정 (물리 계산 이전)
 *  2) Arcade Physics  [UPDATE]      : 이동 + 충돌 분리 (Phaser 내부)
 *  3) update()                      : 개발자 키 (토글/줌/리셋)
 *  4) lateUpdate()    [POST_UPDATE] : 카메라 → 조준 → 전투 행동(근접/재장전/사격) → 표적 → 투사체
 *                                     → 애니메이션/깊이/무기 → 연출 → 디버그 → HUD 값
 *
 * Arcade Physics 는 UPDATE 이벤트에서 계산되어 Scene.update() 보다 먼저 실행된다.
 * 속도를 update() 에서 설정하면 한 프레임 늦게 반영되므로 반드시 PRE_UPDATE 에서 설정한다.
 */
export class GameScene extends Phaser.Scene {
  private inputCtl!: InputController;
  private player!: Player;
  private cameraCtl!: CameraController;
  private debug!: DebugState;
  private hud!: HudState;
  private hitboxView!: HitboxDebugView;
  private stats!: PlayerStats;
  private pistol!: Pistol;
  private combat!: PlayerCombat;
  private projectiles!: ProjectileSystem;
  private targets!: TargetManager;
  private feedback!: CombatFeedbackView;
  private hurtables: Hurtable[] = [];
  private playerHurtable!: PlayerHurtable;
  private obstacles!: StaticObstacles;
  private nav!: NavGrid;
  private paths!: PathService;
  private monsters!: MonsterManager;
  private items!: ItemController;
  private hurtablesVersion = -1;
  private integrityVersion = -1;
  /** 길찾기에 반영된 정적 표적 충돌체 활성 상태 (바뀌면 격자·직선 검사 갱신) */
  private navTargetKey = '';
  private colliderCount = 0;
  private readonly aimPoint = new Phaser.Math.Vector2();
  private readonly lastPos = new Phaser.Math.Vector2();
  private measuredSpeed = 0;

  constructor() {
    super(SceneKeys.game);
  }

  create(): void {
    this.debug = this.registry.get(DEBUG_STATE_REGISTRY_KEY) as DebugState;
    this.hud = this.registry.get(HUD_STATE_REGISTRY_KEY) as HudState;
    this.hurtables = [];
    this.hurtablesVersion = -1;
    this.integrityVersion = -1;
    this.measuredSpeed = 0;

    // ---- 월드
    const map = generateTestMap();
    const world = new WorldBuilder(this).build(map);
    this.physics.world.setBounds(0, 0, world.widthPx, world.heightPx);
    this.colliderCount = world.colliders.getLength();
    const obstacleRects: Rect[] = world.colliders.getChildren().map((c) => {
      const b = (c as Phaser.GameObjects.Zone).body as Phaser.Physics.Arcade.StaticBody;
      return { x: b.x, y: b.y, width: b.width, height: b.height };
    });
    const obstacles = new StaticObstacles(obstacleRects, { x: 0, y: 0, width: world.widthPx, height: world.heightPx });
    this.obstacles = obstacles;

    // ---- 플레이어
    this.player = new Player(this, world.spawnPx.x, world.spawnPx.y);
    this.physics.add.collider(this.player.sprite, world.colliders);
    this.lastPos.set(this.player.sprite.x, this.player.sprite.y);

    this.cameraCtl = new CameraController(this, world.widthPx, world.heightPx);
    this.cameraCtl.follow(this.player.sprite);
    this.cameraCtl.shakeEnabled = this.debug.shakeEnabled;
    this.inputCtl = new InputController(this);

    // ---- 전투
    this.stats = new PlayerStats();
    this.stats.infiniteStamina = this.debug.infiniteStamina;
    this.stats.godMode = this.debug.godMode;
    this.pistol = new Pistol();
    this.feedback = new CombatFeedbackView(this, this.player, this.cameraCtl);
    this.feedback.setVfxEnabled(this.debug.vfxEnabled);
    this.projectiles = new ProjectileSystem(this, obstacles, (p) => this.projectileLook(p), this.feedback);
    this.targets = new TargetManager(this, map, this.projectiles, (e) => this.feedback.onTurretFire(e));
    this.physics.add.collider(this.player.sprite, this.targets.staticColliders);
    for (const z of this.targets.movableColliders) {
      this.physics.add.collider(z, world.colliders);
      this.physics.add.collider(z, this.targets.staticColliders);
      this.physics.add.collider(this.player.sprite, z);
    }
    this.playerHurtable = new PlayerHurtable(this.player, this.stats);

    // ---- 몬스터 (v0.0.3): 길찾기 격자 = 지형 장애물 + 살아 있는 정적 표적 발판 (표적은 동적 사각형으로 갱신)
    this.nav = new NavGrid(MAP.tileSize, map.width, map.height, obstacleRects, obstacles);
    this.navTargetKey = '';
    this.syncNavTargets();
    this.paths = new PathService(this.nav);
    this.monsters = new MonsterManager(
      this, this.nav, this.paths, obstacles, this.feedback,
      {
        world: world.colliders,
        staticTargets: this.targets.staticColliders,
        movable: this.targets.movableColliders,
        player: this.player.sprite,
      },
      () => this.targets.targets.map((t) => ({ x: t.feetX, y: t.feetY })),
    );
    this.monsters.reset(this.debug.monsterCount, this.player.sprite.x, this.player.sprite.y);
    this.syncHurtables();
    this.combat = new PlayerCombat(
      this, this.player, this.stats, this.pistol, this.inputCtl, this.projectiles, obstacles,
      () => this.hurtables, this.feedback,
    );

    // ---- 아이템 (v0.0.4): 장면마다 새로 생성 (재시작 = 배낭·드롭·상자·UI 전부 초기화)
    this.items = new ItemController({
      scene: this, world, spawnTile: map.spawn, obstacles, nav: this.nav, player: this.player, stats: this.stats,
      combat: this.combat, input: this.inputCtl, monsters: this.monsters, feedback: this.feedback,
      notify: (text, kind) => this.notify(text, kind),
    });

    // ---- 입력/디버그
    this.input.on(
      Phaser.Input.Events.POINTER_WHEEL,
      (_p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number) => {
        // 인벤토리 창이 열려 있으면 (패널 밖 캔버스 휠 포함) 개발자 줌도 차단 — 키 입력과 같은 규칙
        if (!this.debug.devMode || this.items?.uiOpen) return;
        if (dy < 0) this.cameraCtl.zoomIn();
        else if (dy > 0) this.cameraCtl.zoomOut();
      },
    );
    this.hitboxView = new HitboxDebugView(this);
    this.hitboxView.setEnabled(this.debug.showHitbox);

    this.events.on(Phaser.Scenes.Events.PRE_UPDATE, this.beforePhysics, this);
    this.events.on(Phaser.Scenes.Events.POST_UPDATE, this.lateUpdate, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.events.off(Phaser.Scenes.Events.PRE_UPDATE, this.beforePhysics, this);
      this.events.off(Phaser.Scenes.Events.POST_UPDATE, this.lateUpdate, this);
      this.items.destroy();
      this.monsters.destroy();
      this.projectiles.destroy();
      this.feedback.destroy();
    });
  }

  /** 물리 계산 이전: 이번 프레임 입력을 이번 프레임 이동에 반영 */
  private beforePhysics(_time: number, delta: number): void {
    this.combat.beforePhysics(Math.min(delta, MAX_FRAME_MS) / 1000);
  }

  update(): void {
    // 인벤토리가 열려 있으면 개발자 키 무시 (닫을 때 입력 상태 초기화)
    if (this.items.uiOpen) return;
    this.handleDevKeys();
  }

  private lateUpdate(_time: number, delta: number): void {
    const frameMs = Math.min(delta, MAX_FRAME_MS);
    const dt = frameMs / 1000;
    const sprite = this.player.sprite;

    this.cameraCtl.update(frameMs);

    const pointer = this.input.activePointer;
    this.cameraCtl.screenToWorld(pointer.x, pointer.y, this.aimPoint);
    if (!this.stats.dead) this.player.aimAt(this.aimPoint.x, this.aimPoint.y);

    this.syncHurtables();
    this.combat.afterPhysics(dt);
    this.targets.update(dt, sprite.x, sprite.y, !this.stats.dead);
    this.syncNavTargets();
    const d = this.debug;
    this.monsters.update(
      { dt, player: this.playerHurtable, playerAlive: !this.stats.dead, aiEnabled: d.aiEnabled },
      d.devMode ? { showDetect: d.showDetect, showAttack: d.showAttackRange, showPaths: d.showPaths } : null,
    );
    this.syncHurtables();
    this.projectiles.update(dt, this.hurtables);
    this.items.update();

    this.player.updateTimers(dt);
    this.player.syncVisuals();
    this.player.sprite.setAlpha(this.stats.invulnerable ? 0.75 : 1);
    this.feedback.update(dt, this.combat.dashing, this.combat.dashStartedThisFrame);

    // 실측 이동속도 (충돌로 막히면 0에 가까워짐). 지수 평활로 표시 떨림 감소
    if (delta > 0) {
      const instant = Phaser.Math.Distance.Between(this.lastPos.x, this.lastPos.y, sprite.x, sprite.y) / (delta / 1000);
      this.measuredSpeed += (instant - this.measuredSpeed) * 0.2;
    }
    this.lastPos.set(sprite.x, sprite.y);

    this.hitboxView.draw({
      player: this.player,
      aimX: this.aimPoint.x,
      aimY: this.aimPoint.y,
      invulnerable: this.stats.invulnerable,
      hurtables: this.hurtables,
      projectiles: this.projectiles.active(),
      lastMelee: this.combat.lastMelee,
    });
    this.writeStats();
    this.writeHud();
  }

  /** 활성 정적 표적 충돌체(파괴되면 비활성)를 길찾기 격자·직선 검사에 반영. 바뀐 경우에만 다시 만든다 */
  private syncNavTargets(): void {
    const zones = this.targets.staticColliders.getChildren() as Phaser.GameObjects.Zone[];
    let key = '';
    for (const z of zones) {
      const b = z.body as Phaser.Physics.Arcade.StaticBody;
      key += b.enable ? `${b.x},${b.y};` : '-;';
    }
    if (key === this.navTargetKey) return;
    this.navTargetKey = key;
    const rects: Rect[] = [];
    for (const z of zones) {
      const b = z.body as Phaser.Physics.Arcade.StaticBody;
      if (b.enable) rects.push({ x: b.x, y: b.y, width: b.width, height: b.height });
    }
    this.nav.setDynamicRects(rects);
  }

  /**
   * 피격 대상 목록 = 플레이어 + 표적 + 살아 있는 몬스터. 몬스터 구성이 바뀐 경우에만 다시 만든다.
   * 같은 배열 객체를 유지한다 (전투·투사체·테스트가 참조)
   */
  private syncHurtables(): void {
    if (this.hurtablesVersion === this.monsters.version) return;
    this.hurtablesVersion = this.monsters.version;
    this.hurtables.length = 0;
    this.hurtables.push(this.playerHurtable, ...this.targets.targets, ...this.monsters.hurtables());
  }

  private projectileLook(p: Projectile): ProjectileLook {
    if (p.faction === 'enemy') {
      return { texture: TextureKeys.enemyBullet, originX: 0.5, originY: 0.5, scale: 1 };
    }
    if (!this.debug.vfxEnabled) {
      return { texture: TextureKeys.bullet, originX: 1, originY: 0.5, scale: 1 };
    }
    const spec = VFX.tracer;
    const meta = getPixelFxMeta(this, spec);
    const [w, h] = meta.frameSize;
    return {
      texture: vfxTextureKey(spec),
      anim: vfxAnimKey(spec),
      originX: meta.pivot[0] / w,
      originY: meta.pivot[1] / h,
      scale: spec.scale,
      tailLength: 80,
    };
  }

  // ---------------------------------------------------------------- 개발자 기능

  private handleDevKeys(): void {
    const input = this.inputCtl;
    const d = this.debug;
    if (input.justPressed('toggleDevMode')) {
      d.devMode = !d.devMode;
      if (!d.devMode) this.cameraCtl.resetZoom();
      this.hitboxView.setEnabled(d.showHitbox);
    }
    // 테스트 실패(HP 0) 상태: 개발자 모드와 무관하게 F7 = 전체 재시작 (플레이어·몬스터·표적·투사체·연출·타이머)
    if (input.justPressed('resetPlayer')) {
      if (this.stats.dead) {
        this.scene.restart();
        return;
      }
      if (d.devMode) this.resetPlayer();
    }

    const dev = d.devMode;
    if (input.justPressed('toggleOverlay') && dev) d.overlayVisible = !d.overlayVisible;
    if (input.justPressed('toggleHitbox') && dev) {
      d.hitboxVisible = !d.hitboxVisible;
      this.hitboxView.setEnabled(d.showHitbox);
    }
    if (input.justPressed('toggleVfx') && dev) {
      d.vfxEnabled = !d.vfxEnabled;
      this.feedback.setVfxEnabled(d.vfxEnabled);
    }
    if (input.justPressed('toggleShake') && dev) {
      d.shakeEnabled = !d.shakeEnabled;
      this.cameraCtl.shakeEnabled = d.shakeEnabled;
      if (!d.shakeEnabled) this.cameraCtl.stopShake();
    }
    if (input.justPressed('toggleInfiniteStamina') && dev) {
      d.infiniteStamina = !d.infiniteStamina;
      this.stats.infiniteStamina = d.infiniteStamina;
    }
    if (input.justPressed('resetTargets') && dev) this.resetTargets();
    if (input.justPressed('restartScene') && dev) {
      this.scene.restart();
      return;
    }
    if (input.justPressed('zoomIn') && dev) this.cameraCtl.zoomIn();
    if (input.justPressed('zoomOut') && dev) this.cameraCtl.zoomOut();
    if (input.justPressed('zoomReset') && dev) this.cameraCtl.resetZoom();

    // ---- 몬스터 (v0.0.3)
    if (!dev) return;
    const counts: Array<[Parameters<InputController['justPressed']>[0], number]> = [
      ['monsterCount1', 1], ['monsterCount10', 10], ['monsterCount30', 30], ['monsterCount50', 50], ['monsterCount100', 100],
    ];
    for (const [key, n] of counts) {
      if (input.justPressed(key)) {
        d.monsterCount = n;
        this.resetMonsters();
      }
    }
    const ps = this.player.sprite;
    if (input.justPressed('spawnMonster')) this.monsters.spawnNear(this.aimPoint.x, this.aimPoint.y, ps.x, ps.y);
    if (input.justPressed('clearMonsters')) this.monsters.clear();
    if (input.justPressed('resetMonsters')) this.resetMonsters();
    if (input.justPressed('toggleAi')) d.aiEnabled = !d.aiEnabled;
    if (input.justPressed('toggleGodMode')) {
      d.godMode = !d.godMode;
      this.stats.godMode = d.godMode;
    }
    if (input.justPressed('toggleDetectView')) d.showDetect = !d.showDetect;
    if (input.justPressed('toggleAttackView')) d.showAttackRange = !d.showAttackRange;
    if (input.justPressed('togglePathView')) d.showPaths = !d.showPaths;

    // ---- 아이템 (v0.0.4)
    const it = this.items;
    if (input.justPressed('devGrantItems')) {
      const rs = it.devGrant();
      const got = rs.reduce((a, r) => a + r.moved, 0);
      const want = rs.reduce((a, r) => a + r.requested, 0);
      this.notify(`테스트 아이템 지급 ${got}/${want}`, got < want ? 'warn' : 'ok');
    }
    if (input.justPressed('devSpawnDrops')) it.devSpawnDrops(ITEM_DEV.spawnSmall, this.aimPoint.x, this.aimPoint.y);
    if (input.justPressed('devSpawnDropsMany')) it.devSpawnDrops(ITEM_DEV.spawnLarge, this.aimPoint.x, this.aimPoint.y);
    if (input.justPressed('devClearBackpack')) it.devClearBackpack();
    if (input.justPressed('devResetCrates')) it.devResetCrates();
    if (input.justPressed('devClearDrops')) it.devClearDrops();
  }

  /** HUD 알림 (인벤토리 창 밖) */
  notify(text: string, kind: 'ok' | 'warn' = 'ok'): void {
    this.hud.toast = text;
    this.hud.toastKind = kind;
    this.hud.toastUntil = performance.now() + 2200;
    if (this.items?.uiOpen) this.items.ui.toast(text, kind);
  }

  /** ESC (UIScene): 인벤토리가 처리했으면 true → 일시정지하지 않음 */
  handleEscape(): boolean {
    if (!this.items || !this.scene.isActive()) return false;
    return this.items.handleEscape();
  }

  /** 일시정지 상태 변경 (UIScene) */
  onPauseChanged(paused: boolean): void {
    this.items?.setPaused(paused);
  }

  /** 몬스터 전체 제거 후 선택 수량으로 재배치 */
  resetMonsters(): void {
    const ps = this.player.sprite;
    this.monsters.reset(this.debug.monsterCount, ps.x, ps.y);
  }

  /** HP/SP·탄창·쿨타임 초기화 (테스트 실패 복구 포함) */
  resetPlayer(): void {
    this.combat.reset();
    this.inputCtl.clearTransient();
  }

  /** 표적 초기화 (HP·위치·발사 타이머) + 남은 투사체·연출 정리 */
  resetTargets(): void {
    this.targets.resetAll();
    this.feedback.clearAll();
  }

  /** 일시정지 해제·포커스 복귀 시 UIScene 이 호출 */
  onResumeFromPause(): void {
    this.inputCtl.clearTransient();
  }

  private writeStats(): void {
    const s = this.debug.stats;
    const p = this.player;
    const cam = this.cameraCtl.camera;
    const move = p.body.velocity;
    s.fps = this.game.loop.actualFps;
    s.playerX = p.sprite.x;
    s.playerY = p.sprite.y;
    s.tileX = Math.floor(p.sprite.x / MAP.tileSize);
    s.tileY = Math.floor(p.sprite.y / MAP.tileSize);
    s.speed = p.currentSpeed;
    s.measuredSpeed = this.measuredSpeed;
    s.moveX = move.x;
    s.moveY = move.y;
    s.aimDeg = Phaser.Math.RadToDeg(p.aimAngle);
    s.facing = p.facing;
    s.zoom = cam.zoom;
    s.requestedZoom = this.cameraCtl.requestedZoom;
    s.minZoom = this.cameraCtl.minZoom;
    s.viewWidth = cam.width;
    s.viewHeight = cam.height;
    s.displayObjects = this.children.length;
    s.colliders = this.colliderCount;
    s.moveState = this.combat.moveState;
    s.invulnerable = this.stats.invulnerable;
    s.meleeCooldown = this.combat.meleeCooldown;
    s.fireCooldown = this.pistol.fireCooldown;
    s.projectiles = this.projectiles.count('player');
    s.enemyProjectiles = this.projectiles.count('enemy');
    s.vfxSprites = this.feedback.vfx.activeCount;
    s.casings = this.feedback.casings.active;
    s.afterimages = this.feedback.afterimages.active;
    s.damageNumbers = this.feedback.numbers.active;
    s.targetsAlive = this.targets.aliveCount;
    s.targetsTotal = this.targets.targets.length;
    s.monstersAlive = this.monsters.aliveCount;
    s.monstersTotal = this.monsters.monsters.length;
    const c = this.monsters.stateCounts();
    s.monsterStates = `대기 ${c.idle} 배회 ${c.wander} 추적 ${c.chase} 준비 ${c.windup} 후딜 ${c.recover} 경직 ${c.stagger} 사망 ${c.dead}`;
    s.pathQueue = this.paths.pending;
    s.pathMs = this.paths.lastFrameMs;
    s.monsterMs = this.monsters.lastUpdateMs;
    const svc = this.items.svc;
    s.invWeightG = svc.weightG();
    s.invTier = svc.tier(s.invWeightG).label;
    s.invCells = `${svc.occupiedCells('backpack')}/${svc.backpack.cols * svc.backpack.rows}`;
    s.worldDrops = svc.drops.size;
    s.dropDisplays = this.items.view.displayCount;
    s.containers = svc.containerIds.length;
    s.invCommits = svc.commits;
    s.invRejects = svc.rejects;
    // 무결성 검사: 개발자 모드에서 상태가 바뀐 경우에만 (전체 검사)
    if (this.debug.devMode && svc.version !== this.integrityVersion) {
      this.integrityVersion = svc.version;
      s.integrity = svc.validate() ?? 'OK';
    }
    s.lootEvents = this.items.lootEvents;
  }

  private writeHud(): void {
    const h = this.hud;
    h.hp = this.stats.hp;
    h.maxHp = this.stats.maxHp;
    h.sp = this.stats.sp;
    h.maxSp = this.stats.maxSp;
    h.ammo = this.pistol.ammo;
    h.magazineSize = this.pistol.magazineSize;
    h.reloading = this.pistol.reloading;
    h.reloadProgress = this.pistol.reloadProgress;
    h.failed = this.stats.dead;
    const tier = this.items.weightTier;
    h.inventoryOpen = this.items.uiOpen;
    h.weightG = this.items.svc.weightG();
    h.weightLabel = tier.label;
    h.weightColor = tier.color;
    h.overweight = tier.key !== 'normal';
  }

  // ---------------------------------------------------------------- 자동화 테스트/콘솔 디버깅용

  getPlayer(): Player {
    return this.player;
  }

  getTestHandles() {
    return {
      player: this.player,
      stats: this.stats,
      pistol: this.pistol,
      combat: this.combat,
      projectiles: this.projectiles,
      targets: this.targets,
      feedback: this.feedback,
      camera: this.cameraCtl,
      input: this.inputCtl,
      obstacles: this.obstacles,
      hurtables: this.hurtables,
      playerHurtable: this.playerHurtable,
      monsters: this.monsters,
      items: this.items,
      nav: this.nav,
      paths: this.paths,
      debug: this.debug,
      keys: KEYS,
    };
  }
}
