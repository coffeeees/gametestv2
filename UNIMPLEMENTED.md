# UNIMPLEMENTED — 미구현 및 보류 콘텐츠

> 최종 갱신: v0.0.4

## 1. 구현 금지 (v0.0.4 범위 외, 이후 버전 예정)

| 항목 | 상태 | 확장 지점(예정) |
|---|---|---|
| 추가 몬스터 / 보스 / 원거리 적 | 미구현. v0.0.3 은 근접 변이체 1종만 | `monsters/Mutant.ts` 를 기반 클래스로 일반화, 원거리는 `ProjectileSystem` 의 `enemy` 진영 재사용 |
| 경험치 / 레벨업 | 미구현 | — |
| 정식 캐릭터·몬스터 8방향 스프라이트·애니메이션 | 미구현. 임시 도트 (몬스터는 좌우 반전 4프레임) | `assets/placeholders/drawMonster.ts` → Loader |
| 주·보조무기 전환, 탄약 파밍/제작, 방어구/장신구 | 미구현 | — |
| 속성·상태이상·스킬·마법 | 미구현 | — |
| 정식 탈출 / 사망 페널티 | 미구현. HP 0 은 실패 표시 + F7 전체 재시작 (배낭·드롭·상자도 초기화되지만 페널티로 설계된 것은 아님) (v0.0.5 예정) | `GameScene`, `Hud` 실패 오버레이, `ItemController` |
| 배고픔·갈증·사냥·요리 | 미구현 | — |
| 랜덤 필드 선택 / 생성, 필드 이동 | 미구현. 고정 시드 맵 1개 (v0.0.6 예정) | `world/` |
| 탄약 관리·탄약 파밍/제작 | 미구현. 예비 탄약 무한(`PISTOL.infiniteReserve`, 테스트 전용 규칙). 권총·탄약은 아이템이 아님 | `combat/Pistol.ts` 의 재장전에서 `InventoryService` 로 탄약 아이템 차감 |
| 추가 무기 / 무기 교체 | 미구현. 권총 1종 | `Pistol` 을 무기 데이터(설정) 기반으로 일반화, `PlayerCombat.doFire()` |
| 장비창·방어구/능력치 아이템 | 미구현. 배낭만 있음 | `InventoryService` 에 `kind: 'equipment'` 컨테이너 추가 |
| 가방 종류·확장 | 미구현. 배낭 6×5 고정 (`BACKPACK`) | `ensureContainer` 크기 변경 + 기존 배치 이전 규칙 필요 |
| 채집 | 미구현 | 보급 상자와 같은 `WorldDrop`/컨테이너 재사용 가능 |
| 정식 아이템·드롭 밸런스 | 미구현. 테스트 아이템 5종·임시 확률 | `config/ItemSettings.ts` |
| 영구 보관함 | 미구현. 장면 재시작 시 배낭·상자 초기화 | 저장 계층 필요 (`InventoryService` 상태는 직렬화 가능한 평면 구조) |
| 정식 능력치 시스템 | 미구현. HP/SP·속도는 설정 기본값 | `combat/PlayerStats.ts`, `Player.moveSpeed` 를 능력치가 덮어씀 |
| 은신처 / 시설 | 미구현 (v0.0.6 예정) | 별도 씬 |
| 제작 및 강화 | 미구현. 소재 아이템(고철·부품·목재·결정)은 용도 없음 | `InventoryService` 트랜잭션으로 소재 소모·결과 생성 |
| 총기 개조 | 미구현 | — |
| 생존 시스템 | 미구현 | — |

## 2. 보류 / 임시 처리

| 항목 | 현재 상태 | 비고 |
|---|---|---|
| 정식 그래픽 | 코드로 생성한 임시 도트 그래픽 (캐릭터·지형·표적·탄·탄피) | `assets/PlaceholderAssetFactory.ts` 를 Loader 로 교체 (TECHNICAL_DESIGN 참고) |
| 전투 수치 | 모두 테스트 값 (GAME_DESIGN 4.2) | `config/CombatSettings.ts` |
| 캐릭터 방향 | 정면/뒷면 2방향 + 좌우 반전 | 8방향 스프라이트는 정식 에셋 단계에서 검토 |
| 걷기 애니메이션 | 이동/조준 방향이 반대일 때도 정방향 재생. 대시 전용 애니메이션 없음 (걷기 2배속 + 잔상) | 뒷걸음·대시 애니메이션 보류 |
| 근접 공격 모션 | 캐릭터 모션 없음. 휘두르기 VFX 만 표시 | |
| 무기 잡는 손 | 무기 스프라이트에 손 포함, 캐릭터 팔과 연결 없음 | |
| 피격 판정 높이 | 투사체는 고정 높이(어깨, 22px)로 날아감. 표적 몸통 사각형은 화면상 위치로 판정 | 지형 높이·점프 없음 |
| 탄피 | 바닥에 닿으면 짧게 튀고 사라짐. 바닥에 남지 않음 (최대 24개) | `FeedbackSettings.CASING` |
| 효과음 | WebAudio 합성 임시음 (외부 음원 없음). 볼륨 설정은 `AUDIO.masterVolume` 만 있음, 음량 UI 없음 | 정식 음원으로 교체 시 `audio/SfxSynth.ts` 의 `play(name)` 인터페이스 유지 |
| 일부 VFX | 탄피·대시 잔상·피해 숫자·피격 점멸·반동·화면 흔들림은 PixelFX 가 아닌 자체 구현 | PixelFX 에 탑다운용 해당 효과 없음 (TECHNICAL_DESIGN 8) |
| 비정수 줌 | 0.625, 0.75, 1.5 등에서 픽셀 크기가 불균일할 수 있음 | 개발자 모드 전용 테스트 기능 |
| 맵 에디터/Tiled 연동 | 미적용, 시드 기반 코드 생성 | `MapData` 형식만 맞추면 Tiled JSON 으로 교체 가능 |
| 게임패드 / 키 리바인딩 UI | 없음 | `input/InputController.ts`, `GameSettings.KEYS` |
| 설정 메뉴 (VFX/흔들림/음량) | 없음. 개발자 모드 토글만 있음 | `DebugState` 의 `vfxEnabled`/`shakeEnabled` 를 설정 메뉴로 이전 가능 |
| 짧은 키 입력 | 한 프레임(약 16ms)보다 짧은 키 입력은 `JustDown` 이 감지하지 못함 (Phaser `Key.onUp` 이 같은 프레임에 플래그 해제) | 사람 입력에는 영향 없음. 자동화 테스트는 키를 50ms 이상 누름 |
| 자동화 테스트 | `tests/browser/*.cjs` Playwright 스크립트 (실행 환경의 Playwright 사용, 프로젝트 의존성 아님). 테스트 러너·CI 없음 | |
| 몬스터 수치·AI | 모두 임시값 (GAME_DESIGN 4.4) | `config/MonsterSettings.ts` |
| 몬스터 그래픽·연출 | 임시 도트 4프레임 (대기·걷기 2·공격 준비), 쓰러진 모습 1장. 피격 경직·넉백 전용 모션 없음 (점멸만) | `assets/placeholders/drawMonster.ts` |
| 몬스터 공격 예고 | 바닥에 그린 빨간 부채꼴 (Graphics). PixelFX 에 탑다운 예고 효과 없음 | `MonsterManager.drawOverlay` |
| 길찾기 | 32px 타일 격자 A* (8방향, 모서리 끼어 지나가기 금지). 지형은 바뀌지 않는다고 가정. 정적 표적은 파괴·리셋 시 격자·직선 검사에 반영. 움직이는 장애물·넉백 표적은 격자에 없음 → 막힘 감지 후 재탐색 | `ai/NavGrid.ts`, `ai/PathService.ts` |
| 대량 몬스터 렌더링 성능 | 소프트웨어 WebGL(SwiftShader) 측정에서 교전 50마리 이상 FPS 저하. 실제 GPU 측정 미실시 (TECHNICAL_DESIGN 11) | |
| 아이템 아이콘·보급 상자 그래픽 | 코드로 그린 임시 도트 (`assets/placeholders/drawItems.ts`). UI 는 같은 텍스처를 확대(최근접) 표시 | 정식 아이콘으로 교체 시 `ItemDef.icon` 키 유지 |
| 인벤토리 UI | DOM 오버레이 임시 디자인 (모노스페이스, 어두운 패널). 게임패드·키보드만으로 조작 불가 (마우스 필요) | `ui/InventoryUI.ts` |
| 바닥 아이템 수명 | 사라지지 않음. 동시 최대 300개 (초과 드롭은 생성 안 됨, 실패 사유 `drop_limit`) | `WORLD_DROP.maxDrops` |
| 붕대 단축키 | 없음. 배낭 창 우클릭 → 사용만 가능 | `ItemController.use` |
| 상자 무게 표시 | 상자 창에는 무게를 표시하지 않음 (상자는 무게 제한 없음) | |
| 자동 정리 알고리즘 | 결정적 탐욕 배치 (큰 것부터, 행 우선, 필요 시 회전). 이론상 들어갈 수 있는 배치를 못 찾는 경우가 있음 (예: 4×4 바람개비 배치) → 실패 시 기존 배치 유지 | `InventoryService.sort` |
