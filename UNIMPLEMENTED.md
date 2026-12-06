# UNIMPLEMENTED — 미구현 및 보류 콘텐츠

> 최종 갱신: v0.0.2

## 1. 구현 금지 (v0.0.2 범위 외, 이후 버전 예정)

| 항목 | 상태 | 확장 지점(예정) |
|---|---|---|
| 몬스터 / AI | 미구현. 테스트 표적만 있음 (자동 공격 표적도 이동·추적 AI 없음) | `combat/Hurtable` 구현 + `ProjectileSystem` 의 `enemy` 진영 재사용. 이동은 `physics.add.collider` 로 월드 충돌 재사용 |
| 탄약 관리 (예비 탄약·탄 종류) | 미구현. 예비 탄약 무한(`PISTOL.infiniteReserve`, 테스트 전용 규칙) | `combat/Pistol.ts` 의 `startReload()`/재장전 완료 시 예비 탄약 차감 |
| 추가 무기 / 무기 교체 | 미구현. 권총 1종 | `Pistol` 을 무기 데이터(설정) 기반으로 일반화, `PlayerCombat.doFire()` |
| 인벤토리 | 미구현 | — |
| 아이템 파밍 / 드롭 | 미구현 | `world/MapData.ts` CellType 확장 또는 별도 스폰 레이어 |
| 정식 능력치 시스템 | 미구현. HP/SP·속도는 설정 기본값 | `combat/PlayerStats.ts`, `Player.moveSpeed` 를 능력치가 덮어씀 |
| 은신처 | 미구현 | 별도 씬 |
| 제작 및 강화 | 미구현 | — |
| 총기 개조 | 미구현 | — |
| 생존 시스템 | 미구현 | — |
| 사망 / 게임 오버 흐름 | 미구현. HP 0 은 "테스트 실패" 표시 + F7 복구만 있음 | `PlayerStats.dead`, `Hud` 실패 오버레이 |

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
