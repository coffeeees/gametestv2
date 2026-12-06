# gametestv2

PC 웹 브라우저용 2D 도트 쿼터뷰 액션 게임 — **v0.0.2 프로토타입** (기본 전투 조작·타격감 검증)

```bash
npm install
npm run dev
```

| 조작 | 키 |
|---|---|
| 이동 | W A S D |
| 조준 | 마우스 |
| 사격 (단발) | 마우스 좌클릭 |
| 재장전 | R |
| 달리기 | Shift + 이동 |
| 대시 | Space |
| 근접 공격 | V |
| 일시정지 | ESC |
| 개발자 모드 | ` (백틱) |

개발자 모드에서만: F1 디버그 패널 · F2 히트박스 · F3 VFX · F4 화면 흔들림 · F6 무한 스태미나 · F7 플레이어 리셋 · F8 표적 리셋 · F9 씬 재시작 · `-` `=` `0` / 휠 줌
(테스트 실패(HP 0) 상태에서는 개발자 모드가 아니어도 F7 로 복구)

브라우저 검증 (`npm run dev` 실행 중, 환경에 설치된 Playwright 사용):

```bash
node tests/browser/regression-v001.cjs
node tests/browser/combat-v002.cjs
node tests/browser/review-v002.cjs
```

문서: [GAME_DESIGN](GAME_DESIGN.md) · [TECHNICAL_DESIGN](TECHNICAL_DESIGN.md) · [CHANGELOG](CHANGELOG.md) · [UNIMPLEMENTED](UNIMPLEMENTED.md)

이펙트 일부는 [PixelFX](https://github.com/patch-gg/pixelfx) (MIT) 에서 생성 — `public/assets/vfx/pixelfx/LICENSE` 참고
