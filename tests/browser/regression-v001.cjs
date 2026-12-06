// v0.0.1 기능 회귀 검증 (이동 입력 프레임, 조준-렌더 일치, 줌·리사이즈, 카메라 수렴, 충돌)
// 사용: npm run dev 실행 후  node tests/browser/regression-v001.cjs [URL]
// v0.0.2 부터 줌 키(- = 0)와 휠 줌은 개발자 모드(`)에서만 동작한다.
const { openGame, tap, Checker } = require('./helpers.cjs');

const URL = process.argv[2] || 'http://localhost:5173/';

(async () => {
  const { browser, page, errors } = await openGame(URL);
  const C = new Checker();

  // 프레임 기록기: lateUpdate 이후(렌더 전) 상태 + 렌더 직후 스크롤/포인터 월드 좌표
  await page.evaluate(() => {
    const g = window.__game; const s = g.scene.getScene('GameScene');
    const cam = s.cameras.main; const p = s.getPlayer();
    // 카메라 흔들림은 사격 시에만 발생하지만 영향 배제를 위해 끈다
    s.getTestHandles().camera.shakeEnabled = false;
    // v0.0.3: 배회 몬스터가 이동·충돌 측정에 끼어들지 않도록 제거
    s.getTestHandles().monsters.clear();
    window.__log = []; let cur = null;
    s.events.on('postupdate', () => {
      const k = s.inputCtl.keys;
      cur = { right: k.right.isDown, left: k.left.isDown, down: k.down.isDown, x: p.sprite.x, y: p.sprite.y,
        preSX: cam.scrollX, preSY: cam.scrollY, aimX: s.aimPoint.x, aimY: s.aimPoint.y };
    });
    g.events.on('postrender', () => {
      if (!cur) return;
      const ptr = s.input.activePointer;
      const wp = cam.getWorldPoint(ptr.x, ptr.y);
      Object.assign(cur, { postSX: cam.scrollX, postSY: cam.scrollY, renderAimX: wp.x, renderAimY: wp.y });
      window.__log.push(cur); cur = null;
    });
  });
  const take = () => page.evaluate(() => { const l = window.__log; window.__log = []; return l; });
  const tp = (x, y) => page.evaluate(([x, y]) => window.__game.scene.getScene('GameScene').getPlayer().body.reset(x, y), [x, y]);
  const pos = () => page.evaluate(() => { const p = window.__game.scene.getScene('GameScene').getPlayer(); return { x: p.sprite.x, y: p.sprite.y }; });

  // ---- 1) 이동 시작/정지 프레임 (Codex P2) ----
  for (const [key, field, axis, sign] of [['d', 'right', 'x', 1], ['a', 'left', 'x', -1], ['s', 'down', 'y', 1]]) {
    let worst = { start: Infinity, stop: 0, after: true };
    for (let trial = 0; trial < 3; trial++) {
      await take(); await page.waitForTimeout(100);
      await page.keyboard.down(key); await page.waitForTimeout(300); await page.keyboard.up(key); await page.waitForTimeout(200);
      const log = await take();
      let first = -1, rel = -1;
      for (let i = 1; i < log.length; i++) {
        if (first < 0 && log[i][field] && !log[i - 1][field]) first = i;
        if (first >= 0 && rel < 0 && !log[i][field] && log[i - 1][field]) rel = i;
      }
      const startMove = (log[first][axis] - log[first - 1][axis]) * sign;
      const stopMove = Math.abs(log[rel][axis] - log[rel - 1][axis]);
      const afterStop = log.slice(rel).every((f, j, a) => j === 0 || f[axis] === a[j - 1][axis]);
      worst = { start: Math.min(worst.start, startMove), stop: Math.max(worst.stop, stopMove), after: worst.after && afterStop };
    }
    C.check(`[${key}] 누른 첫 프레임 이동, 놓은 프레임 추가 이동 없음 (3회)`, worst.start > 0 && worst.stop === 0 && worst.after,
      `첫 프레임 최소 ${worst.start.toFixed(2)}px, 놓은 프레임 최대 ${worst.stop.toFixed(2)}px`);
  }

  // ---- 2) 이동 중 조준 = 렌더링 좌표 (Codex P3), 줌·리사이즈 ----
  async function aimCase(label) {
    await take();
    await page.mouse.move(913, 287);
    await page.keyboard.down('d'); await page.keyboard.down('s'); await page.waitForTimeout(700);
    await page.keyboard.up('d'); await page.keyboard.up('s');
    await page.waitForTimeout(400);
    await page.keyboard.down('a'); await page.keyboard.down('w'); await page.waitForTimeout(700);
    await page.keyboard.up('a'); await page.keyboard.up('w'); await page.waitForTimeout(400);
    const log = await take();
    let maxAim = 0, maxScroll = 0;
    for (const f of log) {
      maxAim = Math.max(maxAim, Math.abs(f.aimX - f.renderAimX), Math.abs(f.aimY - f.renderAimY));
      maxScroll = Math.max(maxScroll, Math.abs(f.preSX - f.postSX), Math.abs(f.preSY - f.postSY));
    }
    const vs = await page.evaluate(() => { const c = window.__game.scene.getScene('GameScene').cameras.main; return `${c.width}x${c.height} zoom ${c.zoom}`; });
    C.check(`조준=렌더 좌표 [${label}]`, maxAim < 1e-6 && maxScroll < 1e-6, `${vs}, ${log.length}프레임, 조준 차 ${maxAim}, 스크롤 차 ${maxScroll}`);
  }
  await aimCase('기본 줌');
  await tap(page, 'Backquote'); // 개발자 모드 (줌 키 허용)
  await tap(page, 'Minus'); await aimCase('줌 1.5');
  for (let i = 0; i < 6; i++) await tap(page, 'Minus');
  await aimCase('최소 줌');
  for (let i = 0; i < 8; i++) await tap(page, 'Equal');
  await aimCase('줌 4');
  await tap(page, 'Digit0');
  await page.setViewportSize({ width: 1001, height: 701 }); await page.waitForTimeout(300);
  await aimCase('홀수 해상도');
  for (let i = 0; i < 6; i++) await tap(page, 'Minus');
  await aimCase('홀수 해상도 최소 줌');
  await page.setViewportSize({ width: 1920, height: 1080 }); await page.waitForTimeout(300);
  await aimCase('1920 최소 줌');
  await tp(2000, 2000); await page.waitForTimeout(800);
  await aimCase('우하단 모서리');

  // ---- 3) 카메라 수렴 ----
  await tap(page, 'Digit0');
  await page.setViewportSize({ width: 1280, height: 720 });
  await tp(1040, 1040);
  await page.keyboard.down('d'); await page.keyboard.down('s'); await page.waitForTimeout(500);
  await page.keyboard.up('d'); await page.keyboard.up('s'); await page.waitForTimeout(2000);
  const conv = await page.evaluate(() => {
    const s = window.__game.scene.getScene('GameScene'); const c = s.cameras.main; const p = s.getPlayer();
    return { dx: p.sprite.x - (c.scrollX + c.width / 2), dy: (p.sprite.y - 24) - (c.scrollY + c.height / 2) };
  });
  C.check('정지 2초 후 카메라 중심 수렴 (<1px)', Math.abs(conv.dx) < 1 && Math.abs(conv.dy) < 1, `dx ${conv.dx.toFixed(2)} dy ${conv.dy.toFixed(2)}`);

  // ---- 4) 이동 속도·대각선 정규화 ----
  await tp(1040, 1408);
  await page.keyboard.down('d'); await page.keyboard.down('s'); await page.waitForTimeout(200);
  const v = await page.evaluate(() => { const b = window.__game.scene.getScene('GameScene').getPlayer().body; return Math.hypot(b.velocity.x, b.velocity.y); });
  await page.keyboard.up('d'); await page.keyboard.up('s');
  C.check('대각선 이동 속도 160 (정규화)', Math.abs(v - 160) < 1e-6, `${v.toFixed(3)}`);

  // ---- 5) 충돌 (지형) ----
  const walk = async (x, y, key, ms) => { await tp(x, y); await page.waitForTimeout(100); await page.keyboard.down(key); await page.waitForTimeout(ms); await page.keyboard.up(key); await page.waitForTimeout(50); return pos(); };
  let p = await walk(1120, 950, 'd', 1000);
  C.check('상자 왼쪽 충돌 (x≈1176)', Math.abs(p.x - 1176) < 0.5, `x ${p.x.toFixed(2)}`);
  p = await walk(1200, 900, 's', 1000);
  C.check('상자 위쪽 충돌 (y≈938)', Math.abs(p.y - 938) < 0.5, `y ${p.y.toFixed(2)}`);
  p = await walk(880, 1200, 'w', 1000);
  C.check('나무 밑동 아래쪽 충돌 (y≈1156)', Math.abs(p.y - 1156) < 0.5, `y ${p.y.toFixed(2)}`);
  p = await walk(880, 1100, 's', 800);
  C.check('나무 밑동 위쪽 충돌 (y≈1136)', Math.abs(p.y - 1136) < 0.5, `y ${p.y.toFixed(2)}`);
  p = await walk(300, 700, 'w', 1000);
  C.check('방 벽 앞면 충돌 (y≈618)', Math.abs(p.y - 618) < 0.5, `y ${p.y.toFixed(2)}`);
  // Y 정렬: 나무 위(북쪽)에 서면 나무보다 뒤
  const depth = await page.evaluate(() => {
    const s = window.__game.scene.getScene('GameScene'); const pl = s.getPlayer();
    pl.body.reset(880, 1120);
    return new Promise((r) => setTimeout(() => {
      const near = s.children.list.filter((o) => o !== pl.sprite && o.type === 'Image' && Math.abs(o.x - 880) < 20 && Math.abs(o.y - 1146) < 4);
      r({ player: pl.sprite.depth, tree: near.map((o) => o.depth) });
    }, 150));
  });
  C.check('Y 정렬: 나무 뒤(북쪽) 플레이어 depth < 나무 depth', depth.tree.length > 0 && depth.tree.every((d) => depth.player < d), JSON.stringify(depth));

  C.check('콘솔 오류·경고 없음', errors.length === 0, errors.slice(0, 5).join(' / '));
  const ok = C.summary();
  await browser.close();
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
