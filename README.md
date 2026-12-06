# gametestv2

PC 웹 브라우저용 2D 도트 쿼터뷰 액션 게임 — **v0.0.4 프로토타입** (아이템 드롭·파밍, 테트리스형 배낭 인벤토리)

```bash
npm install
npm run dev
```

**바로 플레이 (설치·명령어 없음): https://coffeeees.github.io/gametestv2/** — 개발 브랜치에 push 할 때마다 자동 배포 (`.github/workflows/deploy-pages.yml`, 반영까지 1~2분)

Windows: 처음 한 번 `git clone` 한 뒤로는 폴더의 **`play.bat` 을 더블클릭**하면 최신 코드 받기 → 패키지 설치 → 게임 실행 → 브라우저 열기를 자동으로 한다 (Git·Node.js 필요).

| 조작 | 키 |
|---|---|
| 이동 | W A S D |
| 조준 | 마우스 |
| 사격 (단발) | 마우스 좌클릭 |
| 재장전 | R |
| 달리기 | Shift + 이동 |
| 대시 | Space |
| 근접 공격 | V |
| 줍기 / 보급 상자 조사 | E |
| 배낭 열기/닫기 | Tab |
| (배낭) 아이템 이동 / 회전 | 드래그 / 드래그 중 R |
| (배낭) 빠른 이동 / 나누기 / 메뉴(사용·버리기·상세) | Shift+클릭 / Ctrl+클릭 / 우클릭 |
| (배낭) 버리기 | 버리기 영역으로 끌어 놓기 또는 우클릭 → 버리기 |
| 일시정지 | ESC (배낭이 열려 있으면 드래그·팝업 취소 → 창 닫기 먼저) |
| 개발자 모드 | ` (백틱) |

개발자 모드에서만: F1 디버그 패널 · F2 히트박스 · F3 VFX · F4 화면 흔들림 · F6 무한 스태미나 · F7 플레이어 리셋 · F8 표적 리셋 · F9 씬 재시작 · `-` `=` `0` / 휠 줌
몬스터(개발자 모드): `1`~`5` 몬스터 1/10/30/50/100마리 · `6` 커서 위치에 1마리 · `7` 전체 제거 · `8` 몬스터 초기화 · `9` AI ON/OFF · `G` 무적 · `T` 탐지 범위 · `Y` 공격 범위 · `U` 경로 표시
아이템(개발자 모드, 배낭 창이 닫혀 있을 때): `I` 테스트 아이템 지급 · `O`/`P` 커서 주변에 아이템 10/100개 드롭 · `K` 배낭 비우기 · `L` 보급 상자 초기화 · `J` 바닥 아이템 제거. 디버그 패널(F1)에 무게·점유 칸·바닥 아이템 수·보관함 수·무결성 표시
(테스트 실패(HP 0) 상태에서는 개발자 모드가 아니어도 F7 로 전체 재시작 — 배낭·바닥 아이템·보급 상자도 초기화)

플레이 테스트: 몬스터를 처치하면 바닥에 아이템이 떨어진다 → 가까이 가서 E. 맵의 녹색 보급 상자(노란 띠·흰 십자) 5개를 E 로 조사. Tab 으로 배낭을 열어 정리·회전·나누기·버리기, 붕대는 HP 가 깎였을 때 우클릭 → 사용. 무게 25kg 을 넘기면 느려진다 (개발자 모드 `I` 를 여러 번 눌러 확인).

브라우저 검증 (`npm run dev` 실행 중, 환경에 설치된 Playwright 사용):

```bash
node tests/browser/regression-v001.cjs
node tests/browser/combat-v002.cjs
node tests/browser/review-v002.cjs
node tests/browser/monster-v003.cjs
node tests/browser/inventory-unit-v004.cjs
node tests/browser/inventory-v004.cjs
node tests/browser/perf-v003.cjs      # 몬스터 수별 FPS (측정용, 합격 기준 없음)
```

문서: [GAME_DESIGN](GAME_DESIGN.md) · [TECHNICAL_DESIGN](TECHNICAL_DESIGN.md) · [CHANGELOG](CHANGELOG.md) · [UNIMPLEMENTED](UNIMPLEMENTED.md)

이펙트 일부는 [PixelFX](https://github.com/patch-gg/pixelfx) (MIT) 에서 생성 — `public/assets/vfx/pixelfx/LICENSE` 참고
