# TECHNICAL_DESIGN — 기술 및 코드 구조

> 최종 갱신: v0.0.4

## 1. 기술 스택

| 항목 | 선택 | 비고 |
|---|---|---|
| 엔진 | Phaser 3.90 | 런타임 의존성은 Phaser 하나뿐 (PixelFX 는 빌드 전 구운 이미지만 포함, 런타임 의존성 아님) |
| 언어 | TypeScript (strict) | |
| 번들러 | Vite | `npm run dev` / `npm run build` |
| 렌더러 | WebGL (`Phaser.WEBGL`) | |
| 물리 | Arcade Physics (중력 0, 60Hz 고정 스텝) | 이동·충돌만. 투사체·근접은 자체 기하 판정 |
| 오디오 | WebAudio 합성 (Phaser `sound.context`) | 외부 음원 파일 없음 |
| 픽셀 처리 | `pixelArt: true`, `roundPixels: true`, `antialias: false`, CSS `image-rendering: pixelated` | Nearest Neighbor |
| 화면 | `Scale.RESIZE` — 캔버스가 창 크기를 그대로 따라감 | |

## 2. 실행

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # 타입체크 + dist/ 생성
npm run typecheck
```

개발 서버(`npm run dev`)에서만 `window.__game` 으로 Phaser.Game 인스턴스에 접근할 수 있다. (프로덕션 빌드에는 노출되지 않음)
(`__game.scene.getScene('GameScene').getTestHandles()` → player, stats, pistol, combat, projectiles, targets, feedback, camera, input, obstacles, hurtables, playerHurtable, monsters, items, nav, paths, debug)
(`items` = `ItemController`: `svc`(InventoryService), `view`, `crates`, `ui`, `target`, `lootEvents`, 개발 기능 메서드)

### 브라우저 검증 스크립트

Playwright 는 프로젝트 의존성이 아니다. 실행 환경에 설치된 Playwright(`require('playwright')`)를 사용한다.

```bash
npm run dev                                   # 다른 터미널에서
node tests/browser/regression-v001.cjs        # v0.0.1 회귀 (이동 프레임, 조준=렌더, 줌·리사이즈, 충돌, Y 정렬) 20항목
node tests/browser/combat-v002.cjs            # v0.0.2 전투 72항목 (사격·재장전·달리기·대시·근접·표적·HUD·개발자 모드·일시정지·누수·리사이즈·FPS)
node tests/browser/review-v002.cjs            # v0.0.2 검수 지적 4건 회귀 23항목 (차폐, 비스듬한 벽 대시, 재장전 직전 V, 근접 모서리)
node tests/browser/monster-v003.cjs           # v0.0.3 몬스터 70항목 (생성·배회·탐지·추적 포기·길찾기·공격 판정·피격·사망·재시작·개발 기능·누수·검수 지적 회귀, v0.0.4 선행 검수 16절)
node tests/browser/inventory-unit-v004.cjs    # v0.0.4 인벤토리 데이터 40항목 (페이지 안에서 InventoryService 직접 검증: 격자·회전·합치기·나누기·정리·무게·트랜잭션·드롭표)
node tests/browser/inventory-v004.cjs         # v0.0.4 통합 55항목 (실제 키·마우스: 드롭·E 범위/시야·부분 획득·무게 실측·상자·입력 차단·드래그/회전/분할/메뉴·ESC·좌표·포커스·재시작·성능·누수)
node tests/browser/perf-v003.cjs [URL] [초]   # 몬스터 1/10/30/50/100 FPS·AI 비용 측정 (PERF_OUT=파일 로 JSON 저장)
```

v0.0.3 부터 기존 세 스크립트는 시작·리셋 시 몬스터를 제거하고 측정한다 (배회 몬스터가 이동·전투 측정에 끼어들지 않도록).
`combat-v002.cjs` 의 실패 상태 F7 항목은 F7 이 전체 재시작으로 바뀐 데 맞춰 재시작 완료를 기다린다.

모든 스크립트 URL 인자를 받는다 (기본 `http://localhost:5173/`). 실패 항목이 있으면 종료 코드 1.

## 3. 디렉터리 구조

```
src/
├─ main.ts                     진입점
├─ config/
│  ├─ GameSettings.ts          ★ 맵, 이동, 카메라, 키, 디버그 수치
│  ├─ CombatSettings.ts        ★ 전투 수치 (HP/SP, 달리기, 대시, 권총, 근접, 투사체, 표적)
│  ├─ FeedbackSettings.ts      ★ 연출 수치 (VFX 크기·속도·색, 풀 상한, 반동, 탄피, 흔들림, 음량)
│  ├─ MonsterSettings.ts       ★ 몬스터·생성·길찾기·몬스터 연출 수치 (v0.0.3)
│  ├─ ItemSettings.ts          ★ 아이템 정의·등급·배낭·무게 단계·상자·드롭표·상호작용·UI 수치 (v0.0.4)
│  └─ GameConfig.ts            Phaser.Game 설정
├─ assets/
│  ├─ AssetKeys.ts             텍스처/애니메이션 키, 스프라이트시트 레이아웃 규칙
│  ├─ PixelPainter.ts          픽셀 단위 그리기 헬퍼, 시드 난수
│  ├─ PlaceholderAssetFactory.ts  임시 텍스처·애니메이션 생성 (교체 지점)
│  └─ placeholders/            임시 도트 그래픽 (캐릭터, 지형, drawCombat: 탄·탄피·표적, drawMonster: 변이체, drawItems: 아이템 아이콘·보급 상자)
├─ scenes/
│  ├─ BootScene.ts             VFX 시트 로드, 임시 에셋 생성 → GameScene + UIScene 시작
│  ├─ GameScene.ts             월드, 전투 시스템 조립, 프레임 순서, 개발자 키
│  └─ UIScene.ts               조준점, HUD, 디버그 패널, 일시정지(ESC/포커스 상실)
├─ world/                      맵 데이터·장애물 정의·월드 생성 (v0.0.1)
├─ entities/
│  ├─ Player.ts                이동, 조준각, 애니메이션, 깊이, 피격 점멸
│  └─ Weapon.ts                무기 표시 (별도 레이어), 반동, 총구 위치
├─ combat/
│  ├─ Geometry.ts              선분-사각형(slab), 부채꼴-원 판정
│  ├─ StaticObstacles.ts       장애물 발판 목록, 레이캐스트, 시야 판정
│  ├─ Hurtable.ts              피격 대상 인터페이스 (진영, 몸통 사각형, 발 원)
│  ├─ PlayerStats.ts           HP/SP, 회복 지연, 무적
│  ├─ PlayerHurtable.ts        플레이어 피격 어댑터
│  ├─ Pistol.ts                탄창, 연사 간격, 재장전 타이머
│  ├─ ProjectileSystem.ts      투사체 이동·판정·풀
│  └─ PlayerCombat.ts          달리기·대시·근접·사격·재장전 상태와 행동 우선순위
├─ ai/
│  ├─ NavGrid.ts               이동 가능 타일 격자, A* (8방향·모서리 규칙·확장 상한), 경로 단축
│  └─ PathService.ts           경로 요청 대기열 (프레임당 처리 수 상한)
├─ monsters/
│  ├─ Mutant.ts                변이체: 상태 머신, 감지, 이동, 공격 판정, 피격·사망
│  └─ MonsterManager.ts        생성 규칙, 충돌체, 무리 간격(공간 해시), 갱신 순서, 예고·HP 막대, 디버그 그리기
├─ items/                      (v0.0.4)
│  ├─ InventoryService.ts      아이템 데이터·컨테이너·바닥 아이템 상태와 모든 트랜잭션, 무결성 검사 (Phaser 의존 없음)
│  ├─ Loot.ts                  드롭표·상자 내용물 굴림 (시드 난수)
│  ├─ LootCrates.ts            보급 상자 지정·내용물 생성·표시
│  ├─ WorldItemView.ts         바닥 아이템 표시(풀)·이름표·E 안내
│  └─ ItemController.ts        조립: 상호작용 대상 선택·E/Tab·드롭·버리기 위치·사용·무게 배율·연출·개발 기능
├─ targets/
│  ├─ TestTarget.ts            표적 4종 (일반/무한/넉백/자동 공격)
│  └─ TargetManager.ts         배치, 자동 공격 발사, HP 막대, 리셋
├─ vfx/
│  ├─ VfxAssets.ts             PixelFX 시트 로드·애니메이션 생성·메타 조회
│  ├─ VfxSystem.ts             PixelFX 스프라이트 풀
│  ├─ SimpleEffects.ts         탄피, 대시 잔상, 피해 숫자 (자체 구현, 풀)
│  └─ CombatFeedback.ts        전투 이벤트 → VFX/SFX/흔들림/숫자 연결
├─ audio/SfxSynth.ts           효과음 합성 (WebAudio)
├─ input/InputController.ts    키/마우스 → 이동 벡터, 조준 좌표, 1회성 사격 입력
├─ systems/
│  ├─ CameraController.ts      추적, 줌, 경계, 리사이즈, 화면 흔들림
│  └─ DepthSort.ts             깊이 정렬 규칙
├─ debug/
│  ├─ DebugState.ts            개발자 모드/토글/수치, HUD 상태 (registry 공유)
│  └─ HitboxDebugView.ts       충돌·피격·근접 범위·투사체 표시
└─ ui/
   ├─ Crosshair.ts             조준점
   ├─ Hud.ts                   HP/SP, 탄창/∞, 재장전 진행, 무게, 알림, 일시정지·실패 표시
   ├─ InventoryUI.ts           배낭·상자 창 (DOM 오버레이): 드래그·회전·분할·메뉴·툴팁·버리기 영역 (v0.0.4)
   └─ DebugOverlay.ts          디버그 패널
public/assets/vfx/pixelfx/     PixelFX 에서 구운 시트(PNG+JSON), manifest.json, LICENSE, NOTICE.md
tools/
├─ bake-pixelfx.mjs            PixelFX 체크아웃 → 시트 굽기 (개발 시 1회, 런타임 무관)
└─ pixelfx-adapters/fan-slash.mjs  탑다운 90° 휘두르기 (PixelFX sword-slash 기반 변형)
tests/browser/                 Playwright 검증 스크립트
```

## 4. 씬 구성과 프레임 순서

- `BootScene` → PixelFX 시트 로드(`preload`), 임시 에셋·VFX 애니메이션 생성, `DebugState`·`HudState` 를 `game.registry` 에 등록 → `GameScene` 시작, `UIScene` 병렬 실행
- `UIScene` 이 일시정지를 담당한다 (ESC, `game` BLUR 이벤트). 일시정지 = `scene.pause('GameScene')`, 재개 시 `GameScene.onResumeFromPause()` 로 쌓인 1회성 입력 폐기.
- (v0.0.4) ESC 는 먼저 `GameScene.handleEscape()` → `InventoryUI.handleEscape()` 에 넘긴다: 드래그·팝업 취소 → 창 닫기 순으로 처리했으면 일시정지하지 않음. 일시정지 상태가 바뀌면 `GameScene.onPauseChanged()` → 인벤토리 창 조작 잠금·드래그 취소.
- `UIScene` 은 별도 카메라(줌 1)를 가지므로 월드 줌과 무관하게 조준점/패널 크기가 고정된다.

`GameScene` 한 프레임 (Phaser 3.90 `Systems.step`: `PRE_UPDATE` → `UPDATE` → `Scene.update()` → `POST_UPDATE` → 렌더):

0. (씬 단계 이전) Input Manager 가 키보드 이벤트 큐를 처리 → 이번 프레임 키 상태 확정
1. `beforePhysics()` (`PRE_UPDATE`) — `PlayerCombat.beforePhysics()`: SP 시간 진행, 대시 시작(Space), 걷기/달리기/대시 속도 설정
2. Arcade Physics (`UPDATE`) — 이동, 정적 충돌체·표적 충돌체와 분리, 넉백 표적 이동
3. `update()` — 개발자 키 처리 (개발자 모드, 토글, 리셋, 재시작, 줌)
4. `lateUpdate()` (`POST_UPDATE`)
   1. 카메라 스크롤 계산 (+ 흔들림 오프셋) → 포인터 월드 좌표 → 조준각
   2. `PlayerCombat.afterPhysics()` — 대시 진행·조기 종료, 재장전 타이머, 근접/재장전/사격
   3. 표적 갱신 (자동 공격 발사) → 몬스터 갱신 (무리 간격 → 개체별 AI·공격 판정 → 사망 개체 드롭 이벤트(1회) → 사망 개체 제거 → 경로 요청 처리 → 예고·디버그 그리기) → 피격 대상 목록 동기화 → 투사체 이동·판정
   4. (v0.0.4) `ItemController.update()` — Tab/E, 상자 거리 자동 닫기, 바닥 아이템 표시 동기화·등장 연출, 이름표, 상호작용 대상 선택·안내, 무게 배율 → `PlayerCombat`, 입력 차단 플래그, 창 갱신. 무게 배율·입력 차단은 다음 프레임 `beforePhysics`·`afterPhysics` 부터 반영된다 (창을 연 프레임의 이동·행동은 이미 처리된 뒤이므로 1프레임 지연)
   5. 플레이어 표시, 연출 갱신, 디버그 그리기, 수치·HUD 기록
5. 렌더 — `Camera.preRender()` 가 스크롤 정수화·경계 처리 후 그리기

- `dt` 는 `MAX_FRAME_MS`(50ms) 로 상한을 둔다. 탭 전환 등으로 긴 프레임이 와도 타이머가 한 번에 크게 진행되지 않는다.
- 일시정지 중에는 GameScene 이 멈춰 시간이 흐르지 않는다 (재장전·쿨다운·SP 회복·표적 발사 모두 정지).
- Arcade Physics 는 `UPDATE` 이벤트에서 계산되어 `Scene.update()` 보다 **먼저** 실행된다.
  이동 속도를 `update()` 에서 설정하면 키를 누른 첫 프레임에는 움직이지 않고 놓은 프레임에 한 번 더 움직이므로,
  속도 설정은 반드시 `PRE_UPDATE` 에서 한다.
- 카메라 스크롤을 렌더 전에 직접 계산하므로, 같은 프레임 안에서 조준 월드 좌표가 정확하다.
  (Phaser `startFollow` 는 렌더 단계에서 스크롤을 갱신하므로 조준 계산이 1프레임 늦어진다.)

## 5. 핵심 설계

### 5.1 좌표·깊이 정렬

- 모든 월드 오브젝트의 원점은 **바닥 기준선**(발바닥, 나무 밑동, 벽/상자 하단)이다.
- `depth = 바닥 기준선 Y`. 화면 아래쪽 오브젝트가 앞에 그려진다.
- 같은 오브젝트에 딸린 레이어는 소수 오프셋: 무기 = 플레이어 depth ± 0.5 (`DepthSort.DepthLayer`)
- 바닥 Tilemap 은 depth −1000, 디버그 그래픽은 100000.

### 5.2 충돌

- 플레이어: 64×64 프레임 중 발 밑 20×10 박스 (`PLAYER.hitbox`)
- 장애물 충돌체는 그래픽과 **분리된 정적 Zone**. 그래픽을 바꿔도 충돌은 그대로다.
- 벽은 인접 셀을 탐욕적으로 큰 사각형으로 병합해 충돌체 수와 이음매 걸림을 줄인다.
- 맵 경계는 `physics.world.setBounds` + `setCollideWorldBounds`, 외곽 벽 이중 차단.

### 5.3 이동

- `InputController.getMoveVector()` 는 길이 1 로 정규화된 벡터를 반환 → `× moveSpeed`.
- `Player.moveSpeed` 는 인스턴스 값 (기본값 = `PLAYER.moveSpeed`). 추후 능력치 시스템이 덮어쓴다.
- v0.0.2: 실제 속도는 `PlayerCombat.beforePhysics()` 가 상태(걷기/달리기/대시)에 따라 `Player.applyMovement(dir, speed)` 로 지정한다.

### 5.4 조준

- 조준각 = 어깨(발 기준 `PLAYER.shoulderOffset`) → 포인터 월드 좌표의 각도.
- `cos(angle) < 0` → 캐릭터 좌우 반전 + 무기 상하 반전
- 각도가 `AIM.backFacingMinDeg ~ backFacingMaxDeg` (위쪽) → 뒷모습 + 무기를 캐릭터 뒤에

### 5.5 카메라

- 지수 보간: `t = 1 − (1 − lerp)^(dt / 16.67ms)` → 프레임레이트와 무관하게 동일한 추적감
- **스크롤 정수화 일치**: `roundPixels` 카메라의 `preRender()` 는 `scroll = clamp(floor(scroll))` 을 적용하고 그 값을 다시 `scrollX/Y` 에 기록한다.
  - 보간은 내부 실수 스크롤(`smoothX/Y`)로 계산한다. 정수화된 값에서 보간을 이어가면 1px 미만 이동이 버려져 카메라가 대상에 수렴하지 못한다.
  - 카메라에는 `preRender()` 를 거쳐도 변하지 않는 렌더링 스크롤(`clamp(floor(clamp(floor(v))))`)만 기록한다.
  - `screenToWorld()` 는 렌더링 스크롤과 `preRender()` 의 변환식(`floor(x + originX + 0.5)`, 줌)을 그대로 사용한다 → 조준 좌표 = 실제 렌더링 기준 포인터 좌표
- `camera.setBounds(맵)` + 스크롤 클램프
- 최소 줌 = `max(화면폭/맵폭, 화면높이/맵높이)` — 줌 아웃이나 창 확대 시에도 맵 외부가 보이지 않음
- 창 크기 변경(`Scale RESIZE` 이벤트) 시 카메라 크기·최소 줌 재계산

## 6. 임시 그래픽 교체 방법

1. 정식 에셋을 `public/assets/` 에 넣는다.
2. `BootScene` 에 `preload()` 를 추가하고 **같은 키**로 로드한다.
   ```ts
   this.load.spritesheet(TextureKeys.player, 'assets/player.png', { frameWidth: 64, frameHeight: 64 });
   ```
3. `PlaceholderAssetFactory` 에서 해당 텍스처 생성을 제거한다. (애니메이션 생성은 유지)
4. 지켜야 할 규칙
   - 플레이어 시트: 행 0 = 정면, 행 1 = 뒷면 / 열 0~1 대기, 2~5 걷기 (`PlayerSheet`)
   - 발바닥 위치 `PLAYER.footY`, 어깨 위치 `PLAYER.shoulderOffset`
   - 장애물 원점/충돌 박스는 `ObstacleDefs.ts`
   - 벽: 프레임 0 = 앞면 포함, 프레임 1 = 윗면만

## 7. 전투 구조 (v0.0.2)

### 7.1 상태와 책임

| 모듈 | 상태 | 비고 |
|---|---|---|
| `PlayerStats` | hp, sp, 회복 지연 타이머, invulnerable, infiniteStamina | `damage()` 는 무적·사망 시 0. `spend()` 는 부족하면 실패(소모 없음) |
| `Pistol` | ammo, reloading, 재장전 경과, 연사 쿨다운 | 시간 진행은 `update(dt)` 로만 (일시정지 시 자동 정지) |
| `PlayerCombat` | moveState(idle/walk/sprint/dash/failed), 대시 방향·진행 거리, 근접 쿨다운, 달리기 잠금 | 행동 우선순위를 한 곳에서 결정 |
| `ProjectileSystem` | 활성 투사체 목록, 스프라이트 풀 | 진영(`player`/`enemy`)별 동시 최대 64발, 초과 시 가장 오래된 것 제거 |
| `TargetManager` / `TestTarget` | 표적 HP, 파괴 여부, 자동 공격 발사 타이머 | 리셋 시 투사체도 정리 |

### 7.2 행동 우선순위 (`PlayerCombat.afterPhysics`)

1회성 입력(사격 클릭, V, R)은 **그 프레임에 반드시 소비**한다. 막힌 입력은 다음 프레임으로 이월되지 않는다.

1. 사망 → 아무 행동 없음 (이동도 `beforePhysics` 에서 정지)
2. 이번 프레임 시작 시 대시 중 → 사격·근접·재장전 무시 (대시가 이 프레임에 끝나도 마찬가지)
3. V (쿨다운 0, SP 충분) → 재장전 중이면 취소 → 근접. 같은 프레임 사격은 무시
   - 근접 여부는 **재장전 타이머를 진행하기 전에** 확정한다. 재장전이 이번 프레임에 끝날 상황이어도 V 가 들어오면 재장전 취소·근접·잔탄 유지 (탄창이 먼저 채워지지 않음)
4. R → 재장전 시작 (재장전 중·탄창 가득 참이면 무시)
5. 사격 → 연사 쿨다운·재장전 중이면 무시, 잔탄 0 이면 빈 격발음

대시 시작(`beforePhysics`): Space JustDown + 대시 중 아님 + SP 20 이상 → 진행 중 재장전 취소(잔탄 유지), 무적 시작. 방향 = 이동 입력, 없으면 조준 방향.

### 7.3 대시 판정

- 대시 속도 = 거리 / 시간 = 400px/s 를 Arcade 바디에 설정 → 장애물·맵 경계 충돌은 Arcade 가 처리 (통과 불가)
- 매 프레임 실제 이동 거리를 누적. 80px 에 도달하면(부동소수점 누적 오차 0.001px 허용) 초과분을 지나온 경로를 따라 되돌려 정확히 80px 에서 종료. 허용오차가 없으면 12스텝 × 6.6667 = 79.99999px 처럼 도달이 한 프레임 늦어져, 그 프레임에 무적 상한이 먼저 풀려 "대시 중인데 피격 가능" 한 프레임이 생겼다 (v0.0.3 에서 발견·수정)
- 막힘 → 조기 종료 + 무적 해제. 둘 중 하나라도 해당하면 막힘
  - 정면: 이번 프레임 물리 스텝 수 × 스텝 이동량 기대값의 35%(`DASH.blockedRatio`) 미만으로 움직임
  - 축별: `WORLD_STEP`(각 물리 스텝의 이동·충돌 분리 직후)마다 대시 방향의 x·y 축 실제 이동량을 기대값과 비교. 성분이 0.1(`DASH.axisBlockMinComponent`) 이상인 축이 기대값의 35% 미만이면 막힘. 벽에 비스듬히 대시하면 한 축만 막혀 전체 이동량은 약 70% 가 되므로 정면 판정만으로는 놓친다 (v0.0.2 검수 지적)
  - 벽과 거의 평행한 축(성분 0.1 미만)은 판정하지 않으므로, 벽을 따라 평행하게 대시하면 정상적으로 80px 이동
  - 물리 스텝 수는 `WORLD_STEP` 이벤트로 센다. `World.stepsLastFrame` 은 스텝이 없는 프레임에 0 으로 초기화되지 않아 쓰지 않는다
- 무적 상한: 대시가 어떤 이유로 길어져도 대시 경과 시간이 `DASH.invulnerableSec`(0.2초)에 도달한 프레임에 무적 해제
- 안전장치: 0.3초가 지나면 종료

### 7.4 투사체 판정 (`ProjectileSystem`)

- Arcade 바디 없음. 매 프레임 **이동 구간 선분**으로 판정 → 프레임 시간이 길어도 터널링 없음
- 논리 위치는 **바닥 평면**(발 높이). 화면에는 `PROJECTILE.height`(22px, 어깨 높이)만큼 위에 그린다
  - 장애물: 바닥 평면 선분 vs 장애물 발판 사각형 (Arcade 정적 충돌체와 같은 사각형, `StaticObstacles`)
  - 피격 대상: 화면상 선분(y − 22) vs 몸통 사각형 (`Hurtable.getHurtRect`)
  - 선분-사각형 판정은 slab 방식, 반지름 2px 만큼 사각형 확장
- **차폐**: 몸통 판정(화면상)과 장애물 판정(바닥 평면)의 공간이 달라, 대상이 장애물 바로 뒤에 있으면 탄이 장애물에 닿기 전에 몸통과 겹칠 수 있다. 그래서 몸통에 맞은 지점(바닥 평면)에서 대상의 발까지 선분이 장애물에 막히면 그 대상은 적중 후보에서 제외한다 (`ProjectileSystem.occluded`, 끝점은 발 0.5px 앞). 플레이어 피격도 같은 규칙
  - 예: 나무 발판 (873,1136,14×10) 뒤 표적 발 (880,1135) 을 (880,1236) 에서 위로 쏘면 나무에 막힘. 나무 앞쪽(북쪽)이나 옆에서 쏘면 적중
- 장애물·대상 중 **가장 먼저 닿는 것 하나**에서 종료 (관통 없음). 대상별 `hitIds` 로 중복 피해 방지
- 발사 시 발 → 총구 구간을 먼저 레이캐스트 → 벽에 붙어 쏴도 벽 너머로 탄이 생성되지 않음
- 사거리: 누적 이동 거리가 `maxRange` 에 정확히 도달하면 소멸 (마지막 프레임 이동량을 잘라냄)
- 플레이어 피격: `PlayerHurtable.isHittable()` = 생존 && 무적 아님 → 대시 무적 중 적 탄은 통과해 계속 날아감

### 7.5 근접 판정 (`PlayerCombat.doMelee`)

- 기준점: 플레이어 발 위치(바닥 평면), 방향 = 조준각
- 대상: 발 위치 원(반지름 `TARGETS.bodyRadius` 10px)이 부채꼴(반지름 40px, 90°)과 겹치면 적중 (`circleInFan`)
  - 정확한 판정: 원 중심에서 부채꼴 영역까지의 최단 거리 ≤ 반지름. 중심이 각도 범위 안이면 `d − 40`, 밖이면 두 경계 반지름 선분(원점 → 호 끝점)까지의 거리
  - v0.0.2 초기 구현은 거리 여유(+r)와 각도 여유(asin(r/d))를 따로 더하는 근사식이라 모서리 바깥(예: 거리 49px·각도 56°)까지 적중했다
- 발 → 대상 발 선분이 장애물에 막히면 제외 (`hasLineOfSight`)
- 한 번의 휘두르기에서 대상별 1회 (`Set` 으로 중복 제거)
- 넉백: `applyKnockback(방향, 300px/s)` → 넉백 표적의 동적 바디 속도 설정, 감속(drag)으로 정지, Arcade 충돌로 장애물 통과 불가
- 휘두르기 VFX(`melee_slash`)는 판정과 같은 반지름 40px·90° 로 구워졌고, 어깨 높이에 그린다. 디버그 표시(F2)는 실제 판정 부채꼴을 발 높이에 그린다

### 7.6 입력·일시정지 안전 처리

- 사격은 `POINTER_DOWN` 이벤트에서 1회성 플래그만 세운다 → 누르고 있어도 연사되지 않음
- 일시정지·포커스 상실: Phaser 가 키 상태를 초기화하고, 재개 시 `InputController.clearTransient()` 가 사격 플래그와 키 `_justDown` 을 지운다 → 끼인 키·의도치 않은 발사 없음
- 일시정지 중 GameScene 의 시간이 흐르지 않으므로 재장전·쿨다운·SP 회복이 누적되지 않는다
- 포커스 복귀 시 자동 재개하지 않는다 (ESC 로 재개)

## 8. VFX / SFX 구조

### 8.1 PixelFX 사용

| 항목 | 내용 |
|---|---|
| 출처 | https://github.com/patch-gg/pixelfx |
| 버전 / 커밋 | 0.3.1 / `5294518ce7c72e48b6100a744596e0acf57f2826` |
| 라이선스 | MIT, Copyright (c) 2026 Patch / Hugo Duprez. 원문 `public/assets/vfx/pixelfx/LICENSE`, 고지 `NOTICE.md` (Patch Pixel 폰트는 MIT 아님 — 사용하지 않음) |
| 포함 방식 | PixelFX 는 코드로 효과를 그리는 라이브러리이며 이미지 에셋이 없다. 저장소의 `tools/lib/fxlib.mjs` 로 필요한 효과만 **PNG 시트 + JSON** 으로 구워 `public/assets/vfx/pixelfx/` 에 포함 (v0.0.3 기준 총 약 412KB). 런타임에 외부 URL·PixelFX 코드를 사용하지 않음 |
| 재생성 | `git clone https://github.com/patch-gg/pixelfx <dir>` (커밋 고정) 후 `node tools/bake-pixelfx.mjs <dir>` |
| 기록 | `manifest.json` 에 출처·커밋·효과 ID·옵션·사용 프레임 구간·pivot·fps |

| 키 | PixelFX 효과 | 사용 프레임 | 용도 |
|---|---|---|---|
| `muzzle` | `projectiles/muzzle-pistol` | 0–5 (6) | 총구 화염 (이후 옆시점 연기 구간 제외) |
| `tracer` | `projectiles/bullet-tracer` (length 70) | 0–17 루프 | 총알 잔광 |
| `impact_wall` | `impacts/bullet-impact` | 0–20 (21) | 벽 명중 파편 |
| `impact_hit` | `impacts/hit-spark` | 16 | 표적 명중 스파크 |
| `melee_slash` | 어댑터 `fan-slash` (`melee/sword-slash` 의 초승달 그리기를 변형) | 0–12 (13) | 근접 휘두르기. 원본은 옆시점 약 200° 호라 판정(90°, 40px)과 맞지 않아 탑다운 부채꼴로 변형 |
| `melee_hit` | `impacts/blunt-hit` | 0–20 (21) | 근접 명중 |
| `monster_slash` | 어댑터 `fan-slash` (반경 36, 반각 45°, `melee/claw-swipe` 팔레트) | 0–12 (13) | 변이체 공격 궤적 (v0.0.3). 판정·예고와 같은 반경·각도. 원본 `claw-swipe` 는 옆시점 세로 할퀴기 + 캐릭터 포즈라 탑다운 판정과 맞지 않아 색만 사용 |
| `death_poof` | `spawn/poof` | 0–35 (36) | 몬스터 사망 연기 (v0.0.3). `disintegrate`·`dissolve-burn` 은 PixelFX 자체 캐릭터 몸을 그리는 효과라 제외 |

- Phaser 는 시트를 `load.atlas` 로 읽고, JSON 의 `meta.pixelfx`(fps, loop, pivot)는 `texture.customData` 에서 읽어 애니메이션 속도·회전 원점에 사용 (`VfxAssets.ts`)
- 크기·재생 속도·투명도·pivot·색은 `FeedbackSettings.VFX` 에서 조정

### 8.2 자체 구현 연출 (PixelFX 대체)

PixelFX 에 탑다운용 해당 효과가 없거나 게임 상태와 직접 연결해야 하는 연출은 자체 구현했다.

| 연출 | 구현 | 상한 |
|---|---|---|
| 탄피 배출 | `SimpleEffects.Casings` — 2.5D (바닥 위치 + 높이) 포물선, 바닥 튕김, 페이드 | 24 |
| 대시 잔상 | `SimpleEffects.Afterimages` — 현재 프레임 복사 + 색조 | 12 |
| 피해 숫자 | `SimpleEffects.DamageNumbers` — Text 풀 | 24 |
| 피격 점멸 | 표적 `setTintFill` 흰색 0.06초, 플레이어 빨강 0.12초 | — |
| 반동 | `Weapon.kick()` — 무기를 조준 반대 방향으로 3px, 0.09초 복귀 | — |
| 화면 흔들림 | `CameraController.shake()` — 정수 픽셀 오프셋을 렌더 스크롤에 더함 (조준 계산과 일치 유지). 개발자 모드 F4 로 끔 | — |
| 효과음 | `SfxSynth` — 사격, 적 사격, 빈 격발, 재장전 시작/완료/취소, 명중, 벽 명중, 휘두르기, 근접 명중, 대시, 피격, 파괴, 몬스터 공격 준비·할퀴기·사망 (v0.0.3) | 동시 16음 |
| 몬스터 공격 예고 | `MonsterManager.drawOverlay` — 발 위치 바닥에 판정과 같은 반경 36px·90° 부채꼴 (Graphics). 준비 진행에 따라 진해지고 진행 부채꼴이 채워짐, 발동 순간 0.12초 흰 강조 | — |
| 몬스터 HP 막대·피격 점멸 | 피해를 입은 개체만 HP 막대 표시. 피격 시 흰색 0.06초 | — |

### 8.3 풀·정리·오디오 제한

- PixelFX 스프라이트: 최대 48개 풀 (초과 시 가장 오래된 것 재사용). `ANIMATION_COMPLETE` 리스너는 스프라이트 생성 시 1회만 등록
- 투사체 스프라이트: 풀 재사용. 리셋(F8)·씬 재시작(F9) 시 모두 정리, 씬 SHUTDOWN 시 `destroy()`
- 씬 SHUTDOWN 시점에는 Phaser 표시 목록이 스프라이트를 먼저 파괴한다. 그래서 `ProjectileSystem.destroy()`·`VfxSystem.destroy()`·`Mutant.destroy()` 는 풀 반환(애니메이션 정지 등)이나 연출 콜백 없이 상태만 비운다 (v0.0.3 수정: 날아가는 탄·재생 중 VFX·몬스터가 있을 때 재시작하면 오류가 나던 문제)
- VFX 끄기(F3) 는 몬스터 할퀴기·사망 연기에도 적용된다. 예고 부채꼴은 판정 정보이므로 VFX 와 무관하게 항상 표시
- VFX 끄기(F3): PixelFX 효과·탄피·잔상 정지, 투사체는 단순 탄 이미지로 표시 (판정 동일)
- 오디오 자동재생 제한: Phaser 가 첫 사용자 입력에서 AudioContext 를 연다. `SfxSynth` 는 컨텍스트가 `running` 일 때만 재생하고, 그 전 소리는 버린다 (예외 없음)

## 9. 설정 파일

### `src/config/GameSettings.ts`

| 그룹 | 주요 값 |
|---|---|
| `MAP` | 타일 32, 64×64, 시드, 나무 수, 상자 묶음 수 |
| `PLAYER` | 프레임 64×64, 걷기 160, 히트박스 20×10, 어깨 위치 |
| `WEAPON` | 회전 거리, 원점 |
| `AIM` | 뒷모습 전환 각도 범위 |
| `CAMERA` | 보간 계수 0.12, 기본 줌 2, 줌 단계 |
| `DEBUG` | 개발자 모드 시작 여부(꺼짐), 패널/히트박스 기본값 |
| `KEYS` | 키 바인딩 |
| `MAX_FRAME_MS` | 프레임 시간 상한 50ms |

### `src/config/CombatSettings.ts`

| 그룹 | 주요 값 |
|---|---|
| `PLAYER_STATS` | HP 100, SP 100 |
| `SPRINT` | 240px/s, 10 SP/s, 소진 후 Shift 재입력 필요 |
| `STAMINA` | 회복 20/s, 지연 0.5초 |
| `DASH` | 80px, 0.2초, 무적 0.2초(상한), SP 20, 막힘 판정 비율 0.35, 축별 막힘 판정 최소 성분 0.1 |
| `PROJECTILE` | 그리기 높이 22, 반지름 2, 진영별 최대 64발 |
| `PISTOL` | 피해 20, 탄창 12, 예비 무한, 간격 0.25초, 재장전 1.2초, 탄속 800, 사거리 640, 총구 위치 |
| `MELEE` | 피해 10, 사거리 40, 90°, 쿨다운 1초, SP 0, 넉백 300px/s |
| `PLAYER_HURTBOX` | 플레이어 몸통 사각형 (발 기준) |
| `TARGETS` | 표적 종류별 HP·넉백·자동 공격 수치, 몸통·발판 크기, 배치 오프셋 |

### `src/config/MonsterSettings.ts` (v0.0.3)

| 객체 | 내용 |
|---|---|
| `MUTANT` | HP·피해·속도, 탐지·추적 제한·공격 사거리·각도, 준비·후딜·시야 상실 시간, 감지 간격, 경직 규칙(`hitStunSec`, `hitStunCooldownSec`, `hitCancelsWindup`, `knockbackStaggerSec`), 바디·피격 사각형, 배회, 무리 간격(`separationRadius`/`Weight`, `overlapPushSpeed`), 사망 연출 시간 |
| `MONSTER_SPAWN` | 기본 수 10, 수량 선택지, 플레이어·몬스터·표적과의 최소 거리, 시드 |
| `PATHFINDING` | 재탐색 간격, 프레임당 경로 수, A* 확장 상한, 실패 후 재시도, 막힘 판정, 경유점 도달 거리, 직선 여유 |
| `MONSTER_FX` | 예고 색·투명도, 발동 강조 시간, HP 막대, 피격 점멸 |

### `src/config/ItemSettings.ts` (v0.0.4)

| 객체 | 내용 |
|---|---|
| `RARITY`, `CATEGORY_LABEL` | 등급 이름·색, 분류 이름 |
| `ITEM_DEFS`, `ITEM_IDS` | 아이템 정의 (id·이름·설명·분류·등급·크기 w×h·무게 g·최대 겹침·아이콘 키·사용 효과). 정렬 순서 = `ITEM_IDS` 순서 |
| `BACKPACK` | 배낭 6×5 |
| `WEIGHT` | 기준 25000g, 한도 37500g, 단계별 이동/달리기 SP 배율·색 |
| `CRATES` | 보급 상자 수 5, 4×3, 시드, 스폰 최소 거리·상호 간격, 내용물 표 |
| `MONSTER_LOOT` | 드롭 시드·드롭표 |
| `INTERACT` | 상호작용 48px, 상자 자동 닫힘 56px, 이름표 96px·최대 6개 |
| `WORLD_DROP` | 흩뿌림 반경, 버리기 고리, 장애물 여유, 아이콘 크기, 최대 300개 |
| `INVENTORY_UI` | 칸 44px, 알림 시간, 드래그 시작 거리 |
| `ITEM_DEV` | 개발 지급 목록, 드롭 생성 수 10/100 |

### `src/config/FeedbackSettings.ts`

`VFX`(효과별 크기·속도·투명도·pivot·색), `VFX_LIMITS`, `RECOIL`, `CASING`, `AFTERIMAGE`, `HIT_FLASH`, `DAMAGE_NUMBER`, `SHAKE`(사격 1px·근접 2px·피격 3px), `AUDIO`(음량 0.35, 동시 16음), `FEEDBACK_DEFAULTS`

## 10. 개발자 모드

` 키로 켜고 끈다 (기본 꺼짐, 화면에 DEV 표시). 꺼져 있으면 아래 키·디버그 표시·줌이 모두 무시된다. 끌 때 줌은 기본값으로 돌아간다.

| 키 | 기능 |
|---|---|
| F1 | 디버그 패널 (FPS, 좌표, 속도, 상태/무적, 조준, 쿨다운, 투사체·연출 수, 표적, 줌, 토글 상태) |
| F2 | 충돌·피격 영역, 근접 범위, 투사체 판정 위치, 대시 무적(청록색) 표시 |
| F3 | VFX 켜기/끄기 |
| F4 | 화면 흔들림 켜기/끄기 |
| F6 | 무한 스태미나 |
| F7 | 플레이어 HP/SP/탄창 리셋 (테스트 실패 상태에서는 개발자 모드가 아니어도 동작) |
| F8 | 표적 리셋 (+ 투사체·연출 정리) |
| F9 | 씬 재시작 |
| - / = / 0, 휠 | 줌 아웃 / 인 / 초기화 |
| 1 / 2 / 3 / 4 / 5 | 몬스터 수 1 / 10 / 30 / 50 / 100 선택 → 즉시 재배치 (v0.0.3) |
| 6 | 마우스 커서 근처 빈 이동 가능 타일에 1마리 생성 |
| 7 | 몬스터 전체 제거 (대기 중 경로 요청 포함) |
| 8 | 몬스터 초기화 (선택 수로 재배치) |
| 9 | AI ON/OFF (끄면 공격 준비 취소 후 정지) |
| G | 플레이어 무적 모드 (피격 판정은 발생, 피해 0. 대시 무적과 별개 플래그) |
| T / Y / U | 탐지 범위(추적 중이면 추적 제한 거리·시야선) / 공격 범위·준비 부채꼴 / 경로 표시 |

- F7: 플레이어가 살아 있으면 플레이어만 리셋 (개발자 모드), 실패 상태(HP 0)면 개발자 모드와 무관하게 **씬 전체 재시작** (몬스터·표적·투사체·연출·타이머 초기화, `DebugState` 설정은 유지)
- 디버그 패널(F1)에 몬스터 수(살아 있는 수·전체·선택 수), AI/무적 상태, 상태별 개체 수, AI 갱신·경로 계산 시간, 경로 대기열 추가

v0.0.4 아이템 (개발자 모드, 인벤토리 창이 닫혀 있을 때만):

| 키 | 기능 |
|---|---|
| I | 테스트 아이템 지급 (고철 20·부품 2·목재 4·결정 2·붕대 3, 들어가는 만큼) |
| O / P | 커서 주변에 무작위 아이템 10 / 100개 드롭 |
| K | 배낭 비우기 |
| L | 보급 상자 초기화 (비우고 같은 시드로 다시 생성) |
| J | 바닥 아이템 전부 제거 |

- 디버그 패널: 배낭 무게(kg)·단계·점유 칸·보관함 수, 바닥 아이템 수(표시 오브젝트 수)·드롭 이벤트 수·트랜잭션 성공/거부 수·무결성 (`OK` 또는 위반 내용, 상태가 바뀐 경우에만 전체 검사)

## 11. 성능 메모

- 바닥 4096타일은 Tilemap 레이어 1개로 렌더링
- 장애물 약 630개 이미지가 같은 몇 개의 텍스처를 공유 → WebGL 배치 효율 양호
- 정적 충돌체는 Arcade StaticGroup (RTree) 사용
- 투사체는 물리 바디 없이 선분 판정 (장애물 사각형 순회). 동시 투사체·VFX·탄피·잔상·숫자에 모두 상한
- 몬스터 감지는 0.1초 간격·개체별 분산, 경로 계산은 대기열로 프레임당 6건, 무리 간격은 공간 해시로 이웃만 검사 (v0.0.3)
- 측정 (헤드리스 Chromium + SwiftShader 소프트웨어 WebGL, 1280×720): v0.0.1 약 58~60FPS. v0.0.2 대기 약 55~56FPS, 전투(연속 사격 + 자동 공격 표적 발사) 약 59FPS, 프레임 시간 p99 약 20~23ms. 실제 GPU 환경 측정은 미실시

### 11.1 몬스터 수별 측정 (v0.0.3, `tests/browser/perf-v003.cjs`)

조건: 헤드리스 Chromium 158, **SwiftShader 소프트웨어 WebGL** (GPU 없음, CPU 4코어), 1280×720, 기본 줌 2, 같은 맵·같은 카메라 (플레이어를 타일 (53,35) 열린 곳에 고정), 무적 모드, 몬스터 배치 1초 후 6초 측정. 표는 v0.0.3 검수 반영 후 측정 (괄호는 같은 조건 재측정 평균).
- 배치: 게임과 같은 생성 규칙으로 맵 전체 배치 (대부분 대기·배회, 화면 밖)
- 교전: 플레이어 주변 200~440px 에 배치하고 전원 추적·공격 (최악 조건: 전원이 화면 안에서 공격 예고·할퀴기 VFX 재생)

| 시나리오 | 수 | FPS 평균 (재측정) | FPS 최저 | 프레임 p50 (ms) | p99 (ms) | 33ms 초과 / 전체 프레임 | AI 갱신 평균 / 최대 (ms) | 경로 계산 평균 / 최대 (ms) | 경로 대기열 최대 |
|---|---|---|---|---|---|---|---|---|---|
| 배치 | 1 | 60.0 (59.2) | 59.5 | 16.7 | 16.8 | 0 / 360 | 0.04 / 2.10 | 0.006 / 1.80 | 0 |
| 배치 | 10 | 60.0 (59.8) | 59.5 | 16.7 | 16.8 | 0 / 361 | 0.07 / 0.80 | 0.010 / 0.70 | 0 |
| 배치 | 30 | 59.2 (59.5) | 20.0 | 16.7 | 33.3 | 1 / 356 | 0.16 / 1.20 | 0.007 / 0.10 | 0 |
| 배치 | 50 | 60.0 (58.7) | 59.5 | 16.7 | 16.8 | 0 / 360 | 0.17 / 0.50 | 0.007 / 0.20 | 0 |
| 배치 | 100 | 58.7 (58.5) | 29.9 | 16.7 | 33.3 | 1 / 352 | 0.34 / 1.70 | 0.014 / 0.30 | 0 |
| 교전 | 1 | 60.0 (59.2) | 59.5 | 16.7 | 16.8 | 0 / 361 | 0.18 / 0.60 | 0.001 / 0.10 | 0 |
| 교전 | 10 | 52.0 (56.7) | 29.9 | 16.7 | 33.4 | 14 / 313 | 0.24 / 0.50 | 0.002 / 0.10 | 0 |
| 교전 | 30 | 40.8 (44.0) | 29.9 | 16.7 | 33.4 | 38 / 245 | 0.39 / 3.40 | 0.002 / 0.10 | 0 |
| 교전 | 50 | 38.7 (37.2) | 20.0 | 33.3 | 33.4 | 30 / 232 | 0.42 / 2.20 | 0.009 / 0.30 | 0 |
| 교전 | 100 | 29.5 (26.9) | 20.0 | 33.3 | 50.1 | 52 / 178 | 0.67 / 1.20 | 0.021 / 0.30 | 5 |

- AI·길찾기 비용은 100마리 교전에서도 프레임당 평균 0.7ms 이하 (최대 1~3ms). 경로 대기열은 프레임당 6개 상한으로 분산되어 쌓였다가 해소된다 (최대 5~17).
- `AI 갱신` 은 `MonsterManager.lastUpdateMs` = 무리 간격 + 개체 갱신 + 경로 계산 + 예고·디버그 그리기 명령 생성이며 Arcade 물리 계산은 포함하지 않는다. `경로 계산` 은 그 일부이므로 두 값을 더하지 않는다.
- 검수 반영 전(커밋 `520a3e4`) 교전 평균은 10/30/50/100마리 57.0/49.2/42.8/32.3FPS 였다. 반영 후 낮아졌는데 AI 비용은 비슷하다. 겹침 해소로 몬스터가 덜 포개져 화면에 그려지는 면적과 동시 공격 연출이 늘어난 영향으로 추정한다 (그리기 비용 비교는 재측정하지 않음 — 미검증)
- 측정 환경 차이에 주의: Codex 검수 환경(Windows, 32 논리 CPU, Chromium 159, SwiftShader)에서는 반영 전 교전 100마리 56FPS, 그 외 60FPS 로 측정됐다. 장비에 따라 크게 달라지므로 우열 비교에 쓰지 않는다.
- 교전 30마리 이상의 FPS 저하는 **그리기 비용**으로 판단한다: 같은 100마리 교전에서 몬스터 스프라이트·예고 그래픽만 숨기면 32 → 45FPS. CPU 프로파일에서 JS 실행은 전체의 약 20%, 나머지는 소프트웨어 래스터화(네이티브)였다. 실제 GPU 환경 측정은 **미실시(미검증)**.
- 배치 시나리오의 최저 FPS 12~30 은 6초 중 1~3프레임의 단발 지연 (헤드리스 환경 특성 추정, 반복 시 위치가 바뀜).
- 누수: 100마리 생성·제거·사망 10회 반복, 씬 재시작 5회 후 오브젝트·물리 바디·충돌체·리스너 수 동일 (`monster-v003.cjs` 14). VFX 스프라이트 풀만 상한(48) 안에서 필요 시 늘어남.

### 11.2 아이템 (v0.0.4, `inventory-v004.cjs` K, `perf-v003.cjs` 재측정)

같은 환경 (헤드리스 Chromium 158, SwiftShader, CPU 4코어, 1280×720, 기본 줌 2).

- 바닥 아이템 0개 → 100개 (플레이어 바로 옆, 이름표 6개 표시): 평균 60.0 → 59.5FPS, p99 16.8 → 16.8ms
  - 처음 측정에서 100개일 때 56.0FPS (p99 33.4ms) 였다. 원인은 이름표 `Text.setColor()` 를 매 프레임 호출해 6개 글자 텍스처를 매 프레임 다시 그린 것 → 글자·색이 바뀔 때만 갱신하도록 수정
- 바닥 아이템 표시는 아이콘+표식 2개 Image 를 풀링. 100개 줍기·버리기·생성 3회 반복 후 표시 오브젝트 수 증가 없음
- 상자 창 열기/닫기 50회: 평균 0.43ms/회, DOM 노드 증가 없음. 장면 재시작 8회: 표시 오브젝트·DOM 노드·인벤토리 루트 수 일정
- 몬스터 수별 성능 (`perf-v003.cjs`, v0.0.4 코드): 배치 1~100마리 59.5~60.0FPS. 교전 1/10/30/50/100마리 60.0/57.3/46.7/40.2/35.6FPS (v0.0.3 검수 반영 후 60.0/52.0/40.8/38.7/29.5) — 아이템 연동으로 인한 저하 없음. 교전 측정은 무적 모드라 몬스터가 죽지 않아 드롭이 생기지 않는다. 측정 편차가 커서(재측정 ±4FPS) 향상으로 해석하지 않는다
- 인벤토리 트랜잭션은 상태 전체 복사 + 전체 검사 (배낭 30칸·상자 5개·바닥 최대 300개 규모에서 문제 없음). 바닥 아이템이 수천 개로 늘면 검사 범위 축소 필요

## 12. 몬스터 AI 구조 (v0.0.3)

### 12.1 갱신 순서와 책임

| 단계 | 위치 | 내용 |
|---|---|---|
| 물리 (`UPDATE`) | Arcade | 몬스터 바디 이동. 충돌체: 몬스터↔지형 정적 충돌체·정적 표적 발판·넉백 표적·몬스터끼리·플레이어. 몬스터 바디는 `pushable` (서로·플레이어와 반씩 밀림), 맵 경계 밖 금지 |
| `lateUpdate` | `MonsterManager.update` | ① 무리 간격 계산 (공간 해시, 22px 안 이웃) ② 개체별 `Mutant.update` (감지·상태·속도 설정·공격 판정) ③ 사망 연출이 끝난 개체 제거 ④ `PathService.update` (대기 중 경로 최대 6개 계산) ⑤ 예고·HP 막대·디버그 그리기 |
| 다음 프레임 물리 | Arcade | ②에서 설정한 속도로 이동 |

- 몬스터 AI 는 물리 이후(`POST_UPDATE`)에 돌고, 정한 속도는 다음 물리 스텝에 반영된다 (플레이어 입력과 같은 1프레임 구조).
- 피격 대상 목록(`GameScene.hurtables`)은 몬스터 구성 버전이 바뀔 때만 같은 배열 객체 안에서 다시 만든다. 투사체·근접 처리 중 사망한 개체는 다음 `MonsterManager.update` 에서 생존 수 변화로 감지해 버전을 올린다 (사망 개체는 `isHittable()` false 라 그 사이에도 맞지 않음).

### 12.2 상태 머신 (`Mutant`)

| 상태 | 동작 | 전환 |
|---|---|---|
| `idle` | 정지, 대기 시간 감소 | 탐지 → `chase`, 대기 끝 → `wander` |
| `wander` | 생성 위치 반경 4타일 안 무작위 이동 가능 타일로 경로 이동 (속도 ×0.55) | 탐지 → `chase`, 도착·경로 없음·막힘 → `idle` |
| `chase` | 보이면 플레이어, 아니면 마지막으로 본 위치로 이동. 직선 여유(9px)가 있으면 직선, 없으면 A* 경로 (0.5초마다 재탐색, 실패 시 1초 후 재시도, 0.8초 동안 4px 미만 이동이면 막힘으로 보고 재탐색) | 거리 > 480 또는 시야 상실 3초 → `wander`. 사거리 36px 안 + 시야 → `windup` |
| `windup` | 정지, 공격 방향 고정, 0.4초 예고 | 끝 → 판정 1회 → `recover` |
| `recover` | 정지 0.8초 (재공격 금지) | 보이면 `chase`, 아니면 `idle` |
| `stagger` | 경직 (일반 피격 0.12초) 또는 넉백 이동 (0.3초, 감속 1100px/s²) | 교전 중이었거나 피격 인지 → `chase`, 아니면 `idle` |
| `dead` | 바디 비활성, 쓰러진 모습, 0.7초 페이드 | 제거 |

- **타이머 잔존 방지**: `setState()` 가 대기·준비·후딜·경직 타이머, 경로, 이동 목표, 막힘 감지를 모두 초기화한다. 예약 공격은 `windup` 상태 자체이므로 상태가 바뀌면(사망·넉백·AI OFF·플레이어 사망) 판정이 일어나지 않는다. 별도 Phaser 타이머(`time.addEvent`)·트윈을 쓰지 않는다.
- **감지**: 0.1초 간격 (개체별 시작 시점 분산). `거리 ≤ (교전 중이면 480, 아니면 240) && 시야` 이면 보임. 보인 순간의 플레이어 위치를 저장하고, 감지 사이 프레임에는 그 위치만 사용한다 (벽 뒤로 순간 이동한 위치를 몰래 읽지 않음 — 개발 중 발견해 수정).
- **AI OFF / 플레이어 사망**: 넉백 이동 중이어도 즉시 `idle` 로 전환 (공격 준비 취소, 넉백 속도 제거), 속도 0. 지시서 7·9절(추적·이동·공격 정지) 기준. (검수 반영 전에는 넉백을 끝까지 진행했다)
- **피격**: `applyDamage` → 점멸, HP 0 이면 `die()` (1회만). 대기·배회 중이면 인지 → 추적. 인지 위치는 **피격 순간**의 플레이어 위치로 기록하고 (`raiseAlert`, 관리자가 넘겨준 플레이어 참조), 경직이 끝나면 그 위치를 목표로 추적한다. 이후 위치는 정상 감지로만 갱신 (검수 반영 전에는 경직 종료 시 현재 위치를 읽어 벽 뒤로 이동한 좌표를 알았다). 경직은 `stunCooldown`(0.4초)이 끝났고 경직 중이 아니며, 공격 준비 중이 아니거나 `hitCancelsWindup` 이 true 일 때만. `applyKnockback` 은 항상 경직(넉백)으로 공격 준비 취소.

### 12.3 공격 판정 (`Mutant.strike`)

- 판정 조건 (v0.0.4): 플레이어 생존 && `isHittable()` (대시 무적이면 false) && `pointInFan(공격 원점, 고정 방향, 반각 45°, 36px, 플레이어 발 중심)` && 공격 원점→플레이어 발 시야 (장애물 너머 불가)
- **공격 원점(`attackX/Y`)과 방향은 준비 시작 순간 고정**. 플레이어 위치는 **판정 순간**의 발 중심. 예고 부채꼴·디버그 부채꼴도 같은 원점으로 그리므로 "화면의 예고 안 = 피해" 가 정확히 일치한다 (`monster-v003.cjs` 16: 2019개 격자점 전수 비교 불일치 0).
- v0.0.3 까지는 `circleInFan(…, 몸 반경 9)` 라 예고 반경 36px 밖 최대 45px 까지 피해가 들어갔다 (v0.0.4 선행 검수 P1-b).
- 판정 시 플레이어가 죽으면 `ctx.playerAlive = false` 로 즉시 갱신 → 같은 프레임의 다음 몬스터들은 공격 단계로 들어가지 않고 정지 처리 (P1-a).
- 피해는 `PlayerHurtable.applyDamage` 1회 (무적 모드면 0 이 적용됨). 판정 결과는 `lastAttack` 에 기록 (디버그 표시·테스트용).
- 예고 부채꼴(`drawOverlay`)·디버그 부채꼴·할퀴기 VFX(`monster_slash`) 는 모두 같은 `MUTANT.attackRange`·`attackArcDeg` 로 그린다.

### 12.4 길찾기 (`NavGrid`, `PathService`)

- 격자: 32px 타일. 지형 장애물 발판과 **살아 있는** 정적 표적 발판 사각형이 겹치는 타일은 막힘, 맵 가장자리 타일은 항상 막힘. (넉백 표적은 움직이므로 격자에 없음 — 몸 충돌로 막히고 막힘 감지로 재탐색)
- 정적 표적은 동적 사각형(`NavGrid.setDynamicRects`)으로 관리한다. `GameScene.syncNavTargets` 가 매 프레임 표적 충돌체의 활성·위치를 비교해 바뀐 경우에만 격자를 다시 만든다 (파괴 → 통로 열림, 리셋 → 다시 막힘)
- **격자(A*)·직선 이동 검사(`clearLine`)·경로 단축·목적지 추가는 모두 같은 장애물 집합**(지형 + 동적 사각형)을 쓴다. 검수 반영 전에는 `clearLine` 이 지형만 봐서, A* 가 피한 표적을 직선 이동·경로 단축이 다시 가로질러 표적 앞에 끼였다 (재현: 몬스터 (1056,885)·플레이어 (1216,885)·표적 (1136,890))
- 시야(`hasLineOfSight`, 탐지·공격 차단)는 지형만 본다. 표적은 시야를 가리지 않는다
- A*: 8방향, 대각선은 두 직교 이웃이 모두 열려 있어야 함 (모서리 끼어 지나가기 금지), 옥타일 휴리스틱, 이진 힙, 세대 번호로 배열 재사용 (탐색마다 할당 없음). 확장 노드 2500 초과 시 실패 (경로 없는 목적지의 무한 탐색 방지 — 막힌 목적지 테스트 약 1ms).
- 출발·목적지 타일이 막혀 있으면 가까운 열린 타일로 대체. 마지막 타일에서 실제 목적지까지 직선 여유가 있으면 목적지를 마지막 경유점으로 추가. 경유점은 여유 9px 직선 검사로 단축.
- 요청 대기열: 개체당 1건 (중복 요청 무시), 프레임당 6건 처리, 처리 시점의 최신 출발·목적지 사용, 사망·제거된 개체의 요청은 버림. `clear()` 시 대기열 비움.

### 12.5 무리·몸 충돌

- Arcade 충돌로 몸끼리 통과하지 않는다. 다만 여러 개체가 한 번에 깊이 겹치면 Arcade 가 분리하지 못하므로 두 단계 보조를 둔다:
  - 이동 중: 22px 안 이웃에서 멀어지는 조향을 이동 방향에 섞음 (가중치 0.8, 원래 속도 이하로 제한)
  - 겹침 해소 (이동·정지 상태 무관): 몸(16×10)이 실제로 겹친 이웃이 있으면, 이웃 방향 × 겹친 깊이를 합한 벡터 쪽으로 ① 파고드는 속도 성분을 제거하고 ② `overlapPushSpeed + 깊이 × overlapPushPerPx` (40 + 25/px, 상한 160px/s) 로 떨어짐. 깊게 겹칠수록 뒤에서 미는 추적 개체(110px/s)보다 강해진다. 위치를 직접 옮기지 않으므로 벽은 Arcade 충돌로 그대로 막힌다
  - (v0.0.4) 공격 준비 중인 개체는 `body.pushable = false` + 겹침 해소 생략 → 다른 몸에 밀리지 않아 예고 위치가 고정된다 (벽 충돌은 그대로). 대신 몸이 `windupMaxOverlap`(3px) 넘게 겹친 상태에서는 공격 준비를 시작하지 않는다 (둘 다 준비에 들어가 서로 밀지 못하고 겹친 채 굳는 것 방지). 측정: 30마리 교전 94회 공격에서 준비 중 이동 최대 14.76px → 0px
- 측정 (`monster-v003.cjs` 15): 30마리가 한 플레이어를 둘러싼 교전, 배치 위상 5종 × 60/30fps, 각 6초 → 같은 쌍의 4px 초과 겹침 지속 최장 0초, 순간 최대 약 2~4px, 장애물 겹침 0
  - 검수 반영 전(정지 중에만 40px/s 해소): 같은 조건에서 최장 1.7초 (30fps), 순간 최대 약 9.9px. 해소 보조가 전혀 없을 때는 약 9.9px 겹침이 234프레임 지속

## 13. 아이템·인벤토리 구조 (v0.0.4)

### 13.1 책임 분리

| 계층 | 파일 | 역할 |
|---|---|---|
| 데이터 | `items/InventoryService.ts` | 유일한 상태 소유자. 컨테이너(배낭·상자)·아이템 묶음·바닥 아이템·장부(아이템별 기대 총량). 모든 변경은 트랜잭션. Phaser·DOM 의존 없음 (단위 테스트가 페이지 안에서 직접 import) |
| 표시 | `items/WorldItemView.ts`, `items/LootCrates.ts`(표시 부분), `ui/InventoryUI.ts`, `ui/Hud.ts` | 서비스 상태(`version`)가 바뀌면 다시 그림. 상태를 직접 바꾸지 않음 |
| 조립·입력 | `items/ItemController.ts` | E/Tab, 상호작용 대상, 몬스터 사망 → 드롭, 버리기 위치 탐색, 붕대 사용 대상, 무게 → 이동 배율, 연출, 개발 기능 |

- 아이템 정의(`ItemDef`, 설정)와 개별 아이템(`ItemStack {instanceId, itemId, qty, containerId, x, y, rotated}`) 분리. 바닥 아이템은 `WorldDrop {id, itemId, qty, x, y}`.
- 위치의 유일성: 하나의 `instanceId` 는 한 컨테이너의 `stacks` 에만 존재. 바닥으로 가면 묶음이 사라지고 `WorldDrop` 이 생긴다 (반대도 동일). 장면마다 새 서비스 (전역 상태 없음).

### 13.2 트랜잭션

`tx(requested, fn)`: ① 바쁨 플래그 확인 (재진입 시 `busy` 거부) ② 상태 깊은 복사 ③ 복사본에 `fn` 실행 ④ `checkState` 전체 검사 ⑤ 통과하면 복사본으로 교체·`version++`·`commits++`, 실패하면 버리고 `rejects++`.

**커밋 상태 봉인 (검수 3)**: 커밋 직후 `sealState` 가 컨테이너·묶음 배열·묶음·바닥 아이템을 `Object.freeze` 하고, 바닥 아이템 Map 은 읽기 전용 보기(`ReadonlyMapView`, set/delete 없음)로만 노출. 읽기 API(`container`, `backpack`, `findStack`, `drop`, `drops`)가 내부 객체를 돌려줘도 외부에서 수량·위치·배열을 바꿀 수 없다 (엄격 모드 TypeError, 비엄격 콘솔에서는 무시). 다음 트랜잭션은 `cloneState` 로 동결되지 않은 사본에서 작업. 이전에는 얕은 `Readonly` 타입뿐이라 `svc.backpack.stacks[0].qty = 2` 가 버전·장부를 거치지 않고 반영됐다.

`checkState` 검사 항목: ID 고유(묶음·바닥 전체), 컨테이너 경계, 칸 겹침, 수량 1 ~ 최대 겹침, 배낭 무게 ≤ 37500g, 바닥 아이템 수량(1 ~ 최대 겹침)·좌표 유효, **장부 = 실제 총량** (생성(지급·드롭)·소모(사용)·삭제(개발 기능)만 장부를 바꿈 → 이동·합치기·나누기·버리기·줍기·정리에서 수량이 새거나 복제되면 즉시 거부).

| 조작 | 규칙 |
|---|---|
| `move` | 빈 자리면 이동(일부 수량이면 새 묶음 생성), 같은 아이템 1묶음과 겹치면 합치기(남는 수량은 원래 자리), 그 외 겹침은 `occupied` 거부. 배낭으로 들어올 때 무게 한도 검사 |
| `quickMove` / `takeAll` / `pickupDrop` / `grant` | `autoInsert`: 무게 허용량 계산 → 같은 아이템 묶음 채우기 → 빈 자리(행 우선, 회전 안 함 → 회전) → 부분 성공 허용 (`moved < requested`, 사유 기록) |
| `split` | 1 ≤ 수량 < 원래 수량. 지정 위치 또는 첫 빈 자리 |
| `sort` | 합치기 → 넓이 내림차순 → `ITEM_IDS` 순서 → 수량 → ID → 행 우선 배치(회전 안 함 → 회전). 전부 배치될 때만 반영 |
| `discard` | 호출자가 찾은 월드 위치(없으면 `no_world_spot`)에 `WorldDrop` 생성. 최대 300개 |
| `use` | 대상 상태(사망·최대 HP)는 트랜잭션 전에 검사, 트랜잭션은 1개 소모만, 커밋된 뒤 회복 적용 → 소모 없이 회복되거나 회복 없이 소모되는 경우 없음 |

### 13.3 몬스터 드롭 1회 보장

`MonsterManager.update` 에서 개체 갱신 직후 `!m.alive && !m.lootDropped` 이면 `lootDropped = true` 로 바꾸고 `onDeath` 를 한 번 부른다 (사망 원인·피해 횟수와 무관). `deathEvents` 로 횟수 확인.

### 13.4 상호작용 대상

E 를 누른 프레임에는 **그 프레임 위치로 새로 계산한 대상**에만 동작하고 (`interact(target = findTarget(현재 발))`, 지난 프레임 `target` 재사용 금지 — 검수 1: 이동+E 같은 프레임에 50.17px 줍기·지난 상자 대상 열기 재현됨), 처리 후 안내용으로 다시 계산. 대상 계산: `ItemController.findTarget(발 위치)`: 바닥 아이템(점까지 거리)·보급 상자(상자 사각형의 가장 가까운 점까지 거리) 중 48px 이내 + 시야(상자는 자기 사각형을 제외한 `hasLineOfSightExcept`) → 거리 최소, 같으면 id 순. 안내 문구와 E 처리가 같은 결과(`target`)를 쓴다.

### 13.5 인벤토리 UI (DOM 오버레이)

- 게임 캔버스 부모(`#game`) 위에 절대 위치 DOM. Phaser 캔버스와 별개라 월드 줌·UI 카메라와 무관.
- 좌표: 드롭 위치는 격자 요소의 **실제 화면 사각형**(`getBoundingClientRect`)과 열 수로 칸 크기를 계산 → 창 크기 변경·작은 창 축소(`transform: scale`)·브라우저 배율과 무관하게 정확.
- 드래그는 놓기 전까지 서비스를 건드리지 않는다 (미리보기는 `previewPlace` 읽기 전용) → 취소·ESC·포커스 상실 시 상태 변화 없음.
- 입력 차단: 창 루트에서 마우스 이벤트 전파 중지 + 창이 열린 동안 `PlayerCombat.inputBlocked` (사격 입력은 매 프레임 소비만 하고 무시) + 개발자 키·휠 줌 무시 (`GameScene` 휠 핸들러도 `items.uiOpen` 검사, 패널 밖 캔버스 휠 포함 — 검수 2) + 닫을 때 `InputController.clearTransient()`. Tab·E·R 은 Phaser 키 캡처로 브라우저 기본 동작(포커스 이동) 방지.
- 아이콘은 Phaser 텍스처를 `textures.getBase64()` 로 1회 변환해 `<img>` 로 표시 (런타임 외부 리소스 없음).
- 장면 종료 시 `ItemController.destroy()` → UI DOM·스타일·창 리스너 제거, `monsters.onDeath` 해제, E/Tab 키 제거. 표시 오브젝트는 표시 목록이 먼저 파괴하므로 상태만 비운다.

### 13.6 연출

- VFX (PixelFX 파이프라인으로 구움, `tools/bake-pixelfx.mjs`): `item_drop` (collect-burst 금색, 드롭 생성), `item_pickup` (collect-burst 청록, 줍기), `heal` (holy/heal, 붕대). `FeedbackSettings.VFX.itemDrop/itemPickup/heal`
- SFX (WebAudio 합성): `itemDrop`, `pickup`, `itemMove`, `itemFail`, `heal`, `uiOpen`, `uiClose`
