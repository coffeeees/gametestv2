# TECHNICAL_DESIGN — 기술 및 코드 구조

> 최종 갱신: v0.0.1

## 1. 기술 스택

| 항목 | 선택 | 비고 |
|---|---|---|
| 엔진 | Phaser 3.90 | 런타임 의존성은 Phaser 하나뿐 |
| 언어 | TypeScript (strict) | |
| 번들러 | Vite | `npm run dev` / `npm run build` |
| 렌더러 | WebGL (`Phaser.WEBGL`) | |
| 물리 | Arcade Physics (중력 0, 60Hz 고정 스텝) | |
| 픽셀 처리 | `pixelArt: true`, `roundPixels: true`, `antialias: false`, CSS `image-rendering: pixelated` | Nearest Neighbor |
| 화면 | `Scale.RESIZE` — 캔버스가 창 크기를 그대로 따라감 | |

## 2. 실행

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # 타입체크 + dist/ 생성
```

개발 모드에서는 `window.__game` 으로 Phaser.Game 인스턴스에 접근할 수 있다.
(`__game.scene.getScene('GameScene').getPlayer()`)

## 3. 디렉터리 구조

```
src/
├─ main.ts                     진입점
├─ config/
│  ├─ GameSettings.ts          ★ 모든 테스트 수치 (맵, 속도, 카메라, 키, 디버그)
│  └─ GameConfig.ts            Phaser.Game 설정
├─ assets/
│  ├─ AssetKeys.ts             텍스처/애니메이션 키, 스프라이트시트 레이아웃 규칙
│  ├─ PixelPainter.ts          픽셀 단위 그리기 헬퍼, 시드 난수
│  ├─ PlaceholderAssetFactory.ts  임시 텍스처·애니메이션 생성 (교체 지점)
│  └─ placeholders/            임시 도트 그래픽 그리기 함수
├─ scenes/
│  ├─ BootScene.ts             에셋 생성 → GameScene + UIScene 시작
│  ├─ GameScene.ts             월드 (맵, 플레이어, 카메라, 충돌)
│  └─ UIScene.ts               화면 고정 UI (조준점, 디버그 패널)
├─ world/
│  ├─ MapData.ts               맵 데이터 형식 + 테스트 맵 생성
│  ├─ ObstacleDefs.ts          장애물별 그래픽/원점/충돌 박스 정의
│  └─ WorldBuilder.ts          MapData → 타일맵/이미지/충돌체
├─ entities/
│  ├─ Player.ts                이동, 조준각, 애니메이션, 깊이
│  └─ Weapon.ts                무기 표시 (별도 레이어)
├─ input/InputController.ts    키/마우스 → 이동 벡터, 조준 좌표
├─ systems/
│  ├─ CameraController.ts      추적, 줌, 경계, 리사이즈
│  └─ DepthSort.ts             깊이 정렬 규칙
├─ debug/
│  ├─ DebugState.ts            디버그 상태/수치 (씬 간 공유, registry)
│  └─ HitboxDebugView.ts       충돌 영역 표시
└─ ui/
   ├─ Crosshair.ts             조준점
   └─ DebugOverlay.ts          디버그 패널
```

## 4. 씬 구성과 프레임 순서

- `BootScene` → 임시 에셋 생성, `DebugState` 를 `game.registry` 에 등록 → `GameScene` 시작, `UIScene` 병렬 실행
- `UIScene` 은 별도 카메라(줌 1)를 가지므로 월드 줌과 무관하게 조준점/패널 크기가 고정된다.

`GameScene` 한 프레임 (Phaser 3.90 `Systems.step`: `PRE_UPDATE` → `UPDATE` → `Scene.update()` → `POST_UPDATE` → 렌더):

0. (씬 단계 이전) Input Manager 가 키보드 이벤트 큐를 처리 → 이번 프레임 키 상태 확정
1. `beforePhysics()` (`PRE_UPDATE`) — 입력 → `Player.applyMovement()` (속도 설정)
2. Arcade Physics (`UPDATE`) — 이동, 정적 충돌체와 분리
3. `update()` — 디버그 키 처리 (패널/히트박스 토글, 줌)
4. `lateUpdate()` (`POST_UPDATE`) — 카메라 스크롤 계산 → 포인터 월드 좌표 → 조준각 → 애니메이션/깊이/무기 → 디버그 그리기 → 수치 기록
5. 렌더 — `Camera.preRender()` 가 스크롤 정수화·경계 처리 후 그리기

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

## 7. 설정 파일 (`src/config/GameSettings.ts`)

| 그룹 | 주요 값 |
|---|---|
| `MAP` | 타일 32, 64×64, 시드, 나무 수, 상자 묶음 수 |
| `PLAYER` | 프레임 64×64, 이동속도 160, 히트박스 20×10, 애니 속도 |
| `WEAPON` | 회전 거리, 원점 |
| `AIM` | 뒷모습 전환 각도 범위 |
| `CAMERA` | 보간 계수 0.12, 기본 줌 2, 줌 단계 |
| `DEBUG` | 시작 시 패널/히트박스 표시 여부 |
| `KEYS` | 키 바인딩 |

## 8. 성능 메모

- 바닥 4096타일은 Tilemap 레이어 1개로 렌더링
- 장애물 약 630개 이미지가 같은 몇 개의 텍스처를 공유 → WebGL 배치 효율 양호
- 정적 충돌체는 Arcade StaticGroup (RTree) 사용
- 측정: 헤드리스 Chromium + SwiftShader(소프트웨어 WebGL)에서 1280×720 약 58~60FPS
