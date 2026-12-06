// 브라우저 검증 공통 헬퍼. Playwright 는 프로젝트 의존성이 아니며 실행 환경에 설치된 것을 사용한다.
// 사용: npm run dev 실행 후  node tests/browser/<script>.cjs [URL]
const { chromium } = require('playwright');

async function openGame(url, viewport = { width: 1280, height: 720 }) {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message} ${(e.stack || '').split('\n').slice(1, 6).join(' ')}`));
  page.on('console', (m) => {
    // ReadPixels 경고는 Playwright 스크린샷 때문에 생기는 드라이버 메시지
    if ((m.type() === 'error' || m.type() === 'warning') && !m.text().includes('ReadPixels')) errors.push(`[${m.type()}] ${m.text()}`);
  });
  await page.goto(url);
  await page.waitForFunction(() => window.__game && window.__game.scene.isActive('GameScene'), null, { timeout: 20000 });
  await page.waitForTimeout(500);
  return { browser, page, errors };
}

/** 키를 50ms 이상 눌렀다 뗀다 (같은 프레임에 down/up 이 처리되면 Phaser JustDown 이 놓침) */
async function tap(page, key, ms = 50) {
  await page.keyboard.down(key);
  await page.waitForTimeout(ms);
  await page.keyboard.up(key);
  await page.waitForTimeout(34);
}

/** n 프레임 대기 */
function frames(page, n = 1) {
  return page.evaluate((n) => new Promise((res) => {
    let c = 0;
    const g = window.__game;
    const f = () => { if (++c >= n) { g.events.off('poststep', f); res(); } };
    g.events.on('poststep', f);
  }), n);
}

/** 월드 좌표를 화면 좌표로 (카메라 현재 상태) */
function worldToScreen(page, x, y) {
  return page.evaluate(([x, y]) => {
    const c = window.__game.scene.getScene('GameScene').cameras.main;
    const ox = c.width * 0.5, oy = c.height * 0.5;
    return { x: Math.floor(ox + 0.5) + (x - c.scrollX - ox) * c.zoom, y: Math.floor(oy + 0.5) + (y - c.scrollY - oy) * c.zoom };
  }, [x, y]);
}

class Checker {
  constructor() { this.results = []; }
  check(name, ok, detail = '') {
    this.results.push({ name, ok: !!ok, detail });
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
  }
  summary() {
    const failed = this.results.filter((r) => !r.ok);
    console.log(`\n${this.results.length - failed.length}/${this.results.length} passed`);
    return failed.length === 0;
  }
}

module.exports = { openGame, tap, frames, worldToScreen, Checker };
