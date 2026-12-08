// v0.0.4 아이템·인벤토리 통합 검증 (실제 게임 장면 + 실제 마우스·키보드 입력)
// 사용: npm run dev 실행 후  node tests/browser/inventory-v004.cjs [URL]
const { openGame, tap, frames, Checker } = require('./helpers.cjs');

const URL = process.argv[2] || 'http://localhost:5173/';

(async () => {
  const { browser, page, errors } = await openGame(URL);
  const C = new Checker();
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const wait = (ms) => page.waitForTimeout(ms);

  await ev(() => {
    const T = (window.T = {});
    T.s = () => window.__game.scene.getScene('GameScene');
    T.h = () => T.s().getTestHandles();
    T.it = () => T.h().items;
    T.svc = () => T.it().svc;
    T.home = { x: 1040, y: 1040 };
    T.place = (x, y) => { const h = T.h(); h.player.body.reset(x, y); h.camera.snapToTarget(); };
    T.clean = () => {
      const s = T.s(); const h = T.h(); const it = h.items;
      if (it.ui.isOpen) it.ui.close();
      s.resetPlayer(); h.projectiles.clear();
      h.monsters.clear();
      h.debug.aiEnabled = false;
      h.stats.godMode = true;
      h.camera.shakeEnabled = false;
      it.devClearDrops(); it.devClearBackpack();
      T.place(T.home.x, T.home.y);
      h.input.clearTransient();
    };
    T.stacks = (cid = 'backpack') => T.svc().container(cid).stacks.map((s) => ({ ...s }));
    T.total = () => { const svc = T.svc(); const o = {}; for (const id of ['scrap', 'mechanical_parts', 'wood', 'anomaly_crystal', 'bandage']) o[id] = svc.totalQty(id); return o; };
    T.ledgerOk = () => { const svc = T.svc(); return ['scrap', 'mechanical_parts', 'wood', 'anomaly_crystal', 'bandage'].every((id) => svc.totalQty(id) === svc.ledgerQty(id)); };
    /** 보급 상자 i 옆의 빈 자리로 이동 (조사 가능 거리) */
    T.nearCrate = (i) => {
      const h = T.h(); const c = h.items.crates.crates[i]; const r = c.rect;
      const cands = [[r.x + r.width / 2, r.y + r.height + 12], [r.x - 14, r.y + r.height / 2], [r.x + r.width + 14, r.y + r.height / 2], [r.x + r.width / 2, r.y - 12]];
      for (const [x, y] of cands) if (!h.obstacles.isBlockedPoint(x, y, 6) && h.obstacles.hasLineOfSightExcept(x, y, Math.max(r.x, Math.min(x, r.x + r.width)), Math.max(r.y, Math.min(y, r.y + r.height)), r)) { T.place(x, y); return [x, y]; }
      return null;
    };
    T.cellRect = (cid, cx, cy) => {
      const g = document.querySelector(`.inv-grid[data-cid="${cid}"]`); const r = g.getBoundingClientRect(); const cell = r.width / Number(g.dataset.cols);
      return { x: r.left + (cx + 0.5) * cell, y: r.top + (cy + 0.5) * cell, cell };
    };
    T.itemCenter = (id) => { const n = document.querySelector(`[data-inst="${id}"]`); if (!n) return null; const r = n.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; };
    T.find = (itemId, cid = 'backpack') => T.svc().container(cid).stacks.filter((s) => s.itemId === itemId).map((s) => ({ ...s }));
    T.ui = () => T.it().ui.debugState();
  });

  /** 실제 마우스 드래그 (단계 이동). before: 놓기 직전에 실행할 동작 */
  async function drag(from, to, before) {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    for (let i = 1; i <= 6; i++) await page.mouse.move(from.x + ((to.x - from.x) * i) / 6, from.y + ((to.y - from.y) * i) / 6);
    await frames(page, 2);
    if (before) await before();
    await page.mouse.up();
    await frames(page, 2);
  }

  // =================================================================== A. 초기 상태
  const init = await ev(() => {
    const h = T.h(); const it = h.items; const svc = it.svc;
    const all = h.obstacles.all();
    return {
      n: it.crates.crates.length,
      dims: it.crates.crates.map((c) => `${svc.container(c.id).cols}x${svc.container(c.id).rows}`),
      tex: it.crates.crates.map((c) => c.image.texture.key),
      filled: it.crates.crates.map((c) => svc.container(c.id).stacks.length),
      sameRect: it.crates.crates.every((c) => all.includes(c.rect)),
      contents: it.crates.crates.map((c) => svc.container(c.id).stacks.map((s) => `${s.itemId}:${s.qty}@${s.x},${s.y}${s.rotated ? 'r' : ''}`).join('|')),
      valid: svc.validate(),
      bp: `${svc.backpack.cols}x${svc.backpack.rows}`,
      drops: svc.drops.size,
    };
  });
  C.check('A1 보급 상자 5개, 각 4×3, 전용 텍스처, 내용물 생성', init.n === 5 && init.dims.every((d) => d === '4x3') && init.tex.every((t) => t === 'tex_supply_crate') && init.filled.every((f) => f > 0), JSON.stringify({ dims: init.dims, tex: init.tex, filled: init.filled }));
  C.check('A2 상자 충돌 = 기존 지형 장애물 그대로 (길찾기·충돌 영향 없음)', init.sameRect);
  C.check('A3 배낭 6×5, 시작 시 비어 있음·바닥 아이템 0·무결성 OK', init.bp === '6x5' && init.drops === 0 && init.valid === null, `${init.bp} ${init.drops} ${init.valid}`);

  // =================================================================== B. 몬스터 드롭
  await ev(() => T.clean());
  const b1 = await ev(async () => {
    const h = T.h(); const it = h.items;
    const e0 = it.lootEvents; const d0 = h.monsters.deathEvents;
    const m = h.monsters.spawnNear(T.home.x + 150, T.home.y, T.home.x, T.home.y);
    m.applyDamage(9999); m.applyDamage(9999); // 같은 프레임 중복 처치
    await new Promise((r) => setTimeout(r, 200));
    const drops = [...it.svc.drops.values()];
    return { de: it.lootEvents - e0, dd: h.monsters.deathEvents - d0, drops: drops.map((d) => `${d.itemId}:${d.qty}`), near: drops.every((d) => Math.hypot(d.x - m.feetX, d.y - m.feetY) <= 15), shown: it.view.displayCount };
  });
  C.check('B1 몬스터 1마리 사망 → 드롭 이벤트 정확히 1회, 고철 포함, 사망 위치 근처', b1.de === 1 && b1.dd === 1 && b1.drops.some((d) => d.startsWith('scrap:')) && b1.near && b1.shown === b1.drops.length, JSON.stringify(b1));
  const b2 = await ev(async () => {
    const h = T.h(); const it = h.items;
    it.devClearDrops();
    const e0 = it.lootEvents;
    const ms = [];
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; const m = h.monsters.spawnNear(T.home.x + Math.cos(a) * 110, T.home.y + Math.sin(a) * 110, T.home.x, T.home.y); if (m) ms.push(m); }
    for (const m of ms) { m.applyDamage(9999); m.applyDamage(9999); m.applyDamage(1); }
    await new Promise((r) => setTimeout(r, 150));
    const mid = it.lootEvents - e0;
    await new Promise((r) => setTimeout(r, 600));
    return { n: ms.length, mid, after: it.lootEvents - e0, drops: it.svc.drops.size, valid: it.svc.validate() };
  });
  C.check('B2 10마리 같은 프레임 사망(중복 피해) → 드롭 이벤트 10회, 이후 추가 없음', b2.mid === b2.n && b2.after === b2.n && b2.n === 10 && b2.valid === null, JSON.stringify(b2));
  // 이동 방해 없음: 오른쪽 경로에 드롭 배치 후 D 키로 통과
  await ev(() => { T.clean(); const svc = T.svc(); for (let i = 1; i <= 4; i++) svc.spawnDrop('scrap', 1, T.home.x + 14 * i, T.home.y); });
  await page.keyboard.down('d'); await wait(600); await page.keyboard.up('d'); await frames(page, 2);
  const b3 = await ev(() => T.h().player.sprite.x - T.home.x);
  C.check('B3 바닥 아이템은 이동을 막지 않음 (위로 지나감)', b3 > 70, `이동 ${b3.toFixed(1)}px`);

  // =================================================================== C. 상호작용 (거리·시야·가장 가까운 대상)
  await ev(() => T.clean());
  const c1 = await ev(async () => {
    const it = T.it(); const svc = it.svc;
    svc.spawnDrop('scrap', 2, T.home.x + 47.5, T.home.y);
    await new Promise((r) => setTimeout(r, 80));
    const inR = { t: it.target && it.target.kind, prompt: it.view.promptText };
    it.devClearDrops();
    svc.spawnDrop('scrap', 2, T.home.x + 48.6, T.home.y);
    await new Promise((r) => setTimeout(r, 80));
    const outR = { t: it.target, prompt: it.view.promptText };
    return { inR, outR };
  });
  C.check('C1 범위 48px: 47.5px 대상·안내 표시 / 48.6px 대상 없음', c1.inR.t === 'drop' && /줍기/.test(c1.inR.prompt || '') && c1.outR.t === null && c1.outR.prompt === null, JSON.stringify(c1));
  const c2 = await ev(async () => {
    const h = T.h(); const it = h.items; const obs = h.obstacles;
    // 폭 12~30px 장애물: 왼쪽에 플레이어, 오른쪽에 드롭 (직선거리 48 이내, 시야 차단)
    for (const r of obs.all()) {
      if (r.width < 12 || r.width > 30 || r.height < 8) continue;
      const y = r.y + r.height / 2; const px = r.x - 8; const dx = r.x + r.width + 8;
      if (dx - px > 46) continue;
      if (obs.isBlockedPoint(px, y, 5) || obs.isBlockedPoint(dx, y, 5)) continue;
      T.clean(); T.place(px, y);
      it.svc.spawnDrop('wood', 1, dx, y);
      await new Promise((res) => setTimeout(res, 80));
      const ppx = h.player.sprite.x; const ppy = h.player.sprite.y;
      return { found: true, dist: Math.hypot(dx - ppx, y - ppy), los: obs.hasLineOfSight(ppx, ppy, dx, y), target: it.target, prompt: it.view.promptText };
    }
    return { found: false };
  });
  C.check('C2 시야 차단(장애물 너머) 드롭은 범위 안이어도 대상 아님', c2.found && c2.dist <= 48 && c2.los === false && c2.target === null && c2.prompt === null, JSON.stringify(c2));
  await ev(() => T.clean());
  const c3a = await ev(async () => {
    const it = T.it(); const svc = it.svc;
    const far = svc.spawnDrop('bandage', 1, T.home.x - 30, T.home.y).createdId;
    const near = svc.spawnDrop('scrap', 3, T.home.x + 20, T.home.y).createdId;
    await new Promise((r) => setTimeout(r, 80));
    return { near, far, t: it.target && it.target.id, prompt: it.view.promptText };
  });
  await tap(page, 'e'); await frames(page, 3);
  const c3b = await ev(() => ({ drops: [...T.svc().drops.keys()], t: T.it().target && T.it().target.id, prompt: T.it().view.promptText, bp: T.stacks().map((s) => `${s.itemId}:${s.qty}`) }));
  C.check('C3 가장 가까운 대상 = 안내 대상 = 실제 줍기 대상', c3a.t === c3a.near && /고철/.test(c3a.prompt) && c3b.drops.length === 1 && c3b.drops[0] === c3a.far && c3b.bp.join() === 'scrap:3' && c3b.t === c3a.far && /붕대/.test(c3b.prompt), JSON.stringify({ c3a, c3b }));
  // 부분 획득: 고철 25 + 붕대 145 (전 칸 사용), 바닥 고철 10 → 5 획득, 5 남음
  await ev(() => { T.clean(); const svc = T.svc(); svc.grant('backpack', 'scrap', 25); svc.grant('backpack', 'bandage', 145); svc.spawnDrop('scrap', 10, T.home.x + 20, T.home.y); });
  await frames(page, 3);
  await tap(page, 'e'); await frames(page, 3);
  const c4 = await ev(() => { const svc = T.svc(); const d = [...svc.drops.values()]; return { r: T.it().lastPickup, left: d.map((x) => `${x.itemId}:${x.qty}`), scrap: T.find('scrap').reduce((a, x) => a + x.qty, 0), toast: T.s().registry.get('hudState').toast, valid: svc.validate() }; });
  C.check('C4 부분 획득: 들어가는 만큼만(5) 획득, 나머지 5개 바닥 유지, 사유 표시', c4.r && c4.r.ok && c4.r.moved === 5 && c4.left.join() === 'scrap:5' && c4.scrap === 30 && /5개 남음/.test(c4.toast) && c4.valid === null, JSON.stringify(c4));
  await tap(page, 'e'); await frames(page, 3);
  const c5 = await ev(() => ({ r: T.it().lastPickup, left: [...T.svc().drops.values()].map((x) => `${x.itemId}:${x.qty}`), toast: T.s().registry.get('hudState').toast }));
  C.check('C5 공간 없음 → 획득 실패, 바닥 그대로, 사유 표시', c5.r && !c5.r.ok && c5.r.reason === 'no_space' && c5.left.join() === 'scrap:5' && /실패/.test(c5.toast), JSON.stringify(c5));
  // 무게 한도: 부품 40(32kg) + 고철 25(5kg) = 37kg, 바닥 고철 5 → 2개(0.4kg)만
  await ev(() => { T.clean(); const svc = T.svc(); svc.grant('backpack', 'mechanical_parts', 40); svc.grant('backpack', 'scrap', 25); svc.spawnDrop('scrap', 5, T.home.x + 20, T.home.y); });
  await frames(page, 3);
  await tap(page, 'e'); await frames(page, 3);
  const c6 = await ev(() => ({ r: T.it().lastPickup, w: T.svc().weightG(), left: [...T.svc().drops.values()].map((x) => x.qty), tier: T.svc().tier().key }));
  C.check('C6 무게 한도 37.5kg: 한도까지만 획득(2개), 나머지 바닥 유지', c6.r.ok && c6.r.moved === 2 && c6.r.reason === 'overweight' && c6.w === 37400 && c6.left.join() === '3' && c6.tier === 'heavy', JSON.stringify(c6));

  // C7 (v0.0.4 검수 1) 이동과 E 가 같은 프레임: E 실행 시점 위치로 거리·시야 재검사
  const c7 = await ev(() => {
    const game = window.__game; const h = T.h(); const it = h.items;
    T.clean();
    game.loop.stop();
    let t = game.loop.now;
    const step = () => game.step(t += 1000 / 60, 1000 / 60);
    const run = (dx, withMove) => {
      it.devClearDrops(); it.lastPickup = null;
      h.player.body.reset(T.home.x, T.home.y);
      T.s().physics.world._elapsed = 0;
      const dropX = T.home.x - dx;
      const id = it.svc.spawnDrop('scrap', 1, dropX, T.home.y).createdId;
      step();
      const shown = !!(it.target && it.target.id === id) && /줍기/.test(it.view.promptText || '');
      h.input.keys.right.isDown = withMove; it.keyE._justDown = true;
      step();
      h.input.keys.right.isDown = false;
      return { shown, dist: +(h.player.sprite.x - dropX).toFixed(4), picked: !it.svc.drop(id), pickup: it.lastPickup && it.lastPickup.ok };
    };
    const moving = run(47.5, true);
    const still = run(47.5, false);
    // 지난 프레임 상자 대상이 남아 있어도 현재 위치에서 범위 밖이면 열리지 않음
    it.devClearDrops(); step();
    it.target = { kind: 'crate', id: 'crate_0', x: 0, y: 0, dist: 0 };
    const staleCrate = it.interact();
    const staleOpen = it.ui.isOpen;
    game.loop.start(game.step.bind(game));
    return { moving, still, staleCrate, staleOpen };
  });
  await frames(page, 3);
  C.check('C7 [검수 1] 이동+E 같은 프레임: 실행 시점 48px 밖이면 줍지 않음 (정지 상태 47.5px 는 줍기), 지난 대상으로 상자 안 열림',
    c7.moving.shown && c7.moving.dist > 48 && !c7.moving.picked && c7.moving.pickup === null && c7.still.shown && c7.still.picked && c7.still.pickup === true && c7.staleCrate === null && !c7.staleOpen, JSON.stringify(c7));

  // =================================================================== D. 무게 이동 배율 (실측)
  async function measure(grantFn) {
    await ev((g) => { T.clean(); T.h().debug.infiniteStamina = false; T.h().stats.infiniteStamina = false; const svc = T.svc(); for (const [id, n] of g) svc.grant('backpack', id, n); }, grantFn);
    await frames(page, 3);
    // 걷기 속도
    await page.keyboard.down('d'); await wait(250);
    const walk = await ev(() => T.h().player.body.velocity.x);
    await page.keyboard.up('d'); await frames(page, 3);
    // 달리기 SP 소모율 (SP/s)
    await ev(() => T.place(T.home.x - 150, T.home.y));
    await page.keyboard.down('d'); await page.keyboard.down('Shift'); await wait(120);
    const sp = await ev(() => new Promise((res) => {
      const s = T.s(); const h = T.h(); let t = 0; let n = 0; const sp0 = h.stats.sp; let run = 0;
      const f = (_time, delta) => { t += Math.min(delta, 50) / 1000; run = Math.max(run, Math.abs(h.player.body.velocity.x)); if (++n >= 20) { s.events.off('postupdate', f); res({ rate: (sp0 - h.stats.sp) / t, run }); } };
      s.events.on('postupdate', f);
    }));
    await page.keyboard.up('Shift'); await page.keyboard.up('d'); await frames(page, 3);
    // 대시 속도
    await ev(() => { T.h().stats.reset(); T.place(T.home.x - 150, T.home.y); });
    await page.keyboard.down('d'); await wait(80);
    const dashP = ev(() => new Promise((res) => {
      const s = T.s(); const h = T.h(); let n = 0; let mx = 0;
      const f = () => { mx = Math.max(mx, Math.hypot(h.player.body.velocity.x, h.player.body.velocity.y)); if (++n >= 20) { s.events.off('postupdate', f); res(mx); } };
      s.events.on('postupdate', f);
    }));
    await tap(page, 'Space');
    const dash = await dashP;
    await page.keyboard.up('d'); await frames(page, 3);
    const tier = await ev(() => ({ key: T.svc().tier().key, w: T.svc().weightG(), mul: T.h().combat.loadSpeedMul, spMul: T.h().combat.loadSprintSpMul }));
    return { walk, rate: sp.rate, run: sp.run, dash, ...tier };
  }
  const w0 = await measure([]);
  const w1 = await measure([['mechanical_parts', 30], ['scrap', 10]]); // 26kg
  const w2 = await measure([['mechanical_parts', 30], ['scrap', 30], ['wood', 2]]); // 31kg
  console.log('    무게별 실측', JSON.stringify({ w0, w1, w2 }));
  C.check('D1 걷기 속도: ≤25kg 160 / ≤30kg 144(×0.9) / ≤37.5kg 120(×0.75)', Math.abs(w0.walk - 160) < 0.5 && Math.abs(w1.walk - 144) < 0.5 && Math.abs(w2.walk - 120) < 0.5 && w1.key === 'over' && w2.key === 'heavy', `${w0.walk} ${w1.walk} ${w2.walk}`);
  C.check('D2 달리기 SP 소모: ×1.25 / ×1.5 (실측 비율)', Math.abs(w1.rate / w0.rate - 1.25) < 0.04 && Math.abs(w2.rate / w0.rate - 1.5) < 0.05, `${w0.rate.toFixed(2)} ${w1.rate.toFixed(2)} ${w2.rate.toFixed(2)}`);
  C.check('D3 달리기 속도도 같은 배율 (이동속도 페널티)', Math.abs(w1.run / w0.run - 0.9) < 0.01 && Math.abs(w2.run / w0.run - 0.75) < 0.01, `${w0.run} ${w1.run} ${w2.run}`);
  C.check('D4 대시 속도는 무게 영향 없음', Math.abs(w1.dash - w0.dash) < 0.5 && Math.abs(w2.dash - w0.dash) < 0.5, `${w0.dash.toFixed(1)} ${w1.dash.toFixed(1)} ${w2.dash.toFixed(1)}`);
  const d5 = await ev(() => { const svc = T.svc(); const r = svc.grant('backpack', 'mechanical_parts', 20); return { r, w: svc.weightG(), valid: svc.validate() }; });
  C.check('D5 한도 초과 지급은 한도까지만 (37.5kg 넘지 않음)', d5.w <= 37500 && d5.r.moved < d5.r.requested && d5.valid === null, JSON.stringify(d5));

  // =================================================================== E. 보급 상자
  await ev(() => T.clean());
  const crate0 = await ev(() => T.nearCrate(1));
  await frames(page, 3);
  const e0 = await ev(() => ({ t: T.it().target, prompt: T.it().view.promptText, w: T.svc().weightG(), crate: T.stacks('crate_1').map((s) => `${s.itemId}:${s.qty}`), total: T.total() }));
  await tap(page, 'e'); await frames(page, 3);
  const e1 = await ev(() => ({ ui: T.ui(), grid: !!document.querySelector('.inv-grid[data-cid="crate_1"]'), cells: (() => { const g = document.querySelector('.inv-grid[data-cid="crate_1"]'); return g ? `${g.dataset.cols}x${g.dataset.rows}` : ''; })(), w: T.svc().weightG(), paused: T.s().sys.isPaused() }));
  C.check('E1 상자 옆 E → 배낭+상자 나란히 열림 (4×3), 일시정지 아님', crate0 && e0.t && e0.t.kind === 'crate' && /조사/.test(e0.prompt) && e1.ui.open && e1.ui.loot === 'crate_1' && e1.grid && e1.cells === '4x3' && !e1.paused, JSON.stringify({ e0, e1 }));
  C.check('E2 상자 내용물 무게는 플레이어 무게에 포함 안 됨', e0.w === 0 && e1.w === 0);
  // 시간·AI 계속: 열린 상태에서 몬스터가 움직임
  const e3 = await ev(async () => {
    const h = T.h(); h.debug.aiEnabled = true;
    const p = h.player.sprite; const m = h.monsters.spawnNear(p.x + 120, p.y + 40, p.x, p.y) || h.monsters.spawnNear(p.x - 120, p.y, p.x, p.y);
    if (!m) return { ok: false };
    m.playerRef = h.playerHurtable; m.raiseAlert();
    const x0 = m.feetX; const y0 = m.feetY; const t0 = T.s().time.now;
    await new Promise((r) => setTimeout(r, 500));
    const moved = Math.hypot(m.feetX - x0, m.feetY - y0); const dt = T.s().time.now - t0;
    h.monsters.clear(); h.debug.aiEnabled = false;
    return { ok: true, moved, dt, open: T.it().ui.isOpen };
  });
  C.check('E3 창이 열려 있어도 게임 시간·몬스터 AI 진행', e3.ok && e3.moved > 10 && e3.dt > 400 && e3.open, JSON.stringify(e3));
  // 모두 획득 (실제 클릭)
  const btn = await page.$('[data-action="take-all"]');
  await btn.click(); await frames(page, 3);
  const e4 = await ev(() => ({ crate: T.stacks('crate_1').length, bp: T.stacks().map((s) => `${s.itemId}:${s.qty}`), total: T.total(), ledger: T.ledgerOk(), valid: T.svc().validate(), ammo: T.h().pistol.ammo }));
  C.check('E4 모두 획득: 상자 → 배낭, 수량 보존, 클릭이 사격으로 새지 않음', e4.crate === 0 && JSON.stringify(e4.total) === JSON.stringify(e0.total) && e4.ledger && e4.valid === null && e4.ammo === 12, JSON.stringify({ e4, before: e0.crate }));
  await ev(() => T.it().crates.sync());
  const tex = await ev(() => T.it().crates.crates[1].image.texture.key);
  C.check('E5 빈 상자는 열린 모습으로 표시', tex === 'tex_supply_crate_open', tex);
  // 빠른 이동(Shift+클릭) 배낭 → 상자
  const firstBp = await ev(() => T.stacks()[0]);
  const fc = await ev((id) => T.itemCenter(id), firstBp.instanceId);
  await page.keyboard.down('Shift'); await page.mouse.click(fc.x, fc.y); await page.keyboard.up('Shift'); await frames(page, 3);
  const e6 = await ev((id) => ({ inCrate: T.svc().container('crate_1').stacks.some((s) => s.instanceId === id || true) && T.stacks('crate_1').length, bpHas: T.stacks().some((s) => s.instanceId === id), ledger: T.ledgerOk(), sp: T.h().stats.sp, dash: T.h().combat.dashing }), firstBp.instanceId);
  C.check('E6 Shift+클릭: 열린 상자로 빠른 이동 (달리기 입력으로 새지 않음)', e6.inCrate === 1 && !e6.bpHas && e6.ledger, JSON.stringify(e6));
  // 닫고 다시 열어도 내용 유지
  await tap(page, 'Tab'); await frames(page, 2);
  const closed = await ev(() => T.it().ui.isOpen);
  await tap(page, 'e'); await frames(page, 3);
  const e7 = await ev(() => ({ open: T.it().ui.isOpen, loot: T.it().ui.lootCid, crate: T.stacks('crate_1').map((s) => s.itemId) }));
  C.check('E7 닫았다 다시 열어도 상자 내용 유지 (재생성 없음)', closed === false && e7.open && e7.loot === 'crate_1' && e7.crate.length === 1 && e7.crate[0] === firstBp.itemId, JSON.stringify(e7));
  // 범위 이탈 → 자동 닫힘
  await ev(() => { const p = T.h().player.sprite; T.place(p.x, p.y + 120 < 2000 ? p.y + 120 : p.y - 120); });
  await frames(page, 3);
  const e8 = await ev(() => T.it().ui.isOpen);
  C.check('E8 상자 범위를 벗어나면 자동으로 닫힘', e8 === false);
  // 다른 상자 내용은 처음 생성 그대로
  const e9 = await ev(() => T.it().crates.crates.map((c) => T.svc().container(c.id).stacks.map((s) => `${s.itemId}:${s.qty}@${s.x},${s.y}${s.rotated ? 'r' : ''}`).join('|')));
  C.check('E9 다른 상자 내용물은 처음 생성한 그대로', [0, 2, 3, 4].every((i) => e9[i] === init.contents[i]));
  // 사망 → 닫힘, 사망 중 E 무시
  await ev(() => T.nearCrate(2));
  await frames(page, 3);
  await tap(page, 'e'); await frames(page, 3);
  const openBefore = await ev(() => T.it().ui.isOpen);
  await ev(() => { const h = T.h(); h.stats.godMode = false; h.stats.damage(999); });
  await frames(page, 3);
  const deadClosed = await ev(() => T.it().ui.isOpen);
  await tap(page, 'e'); await tap(page, 'Tab'); await frames(page, 3);
  const deadOpen = await ev(() => T.it().ui.isOpen);
  C.check('E10 사망 시 창 닫힘, 사망 중 E/Tab 으로 열리지 않음', openBefore && !deadClosed && !deadOpen, `${openBefore} ${deadClosed} ${deadOpen}`);

  // =================================================================== J1. F7 전체 재시작 (사망 상태)
  const dom0 = await ev(() => ({ roots: document.querySelectorAll('.inv-root').length, styles: document.querySelectorAll('style').length }));
  const oldId = await ev(() => { window.__oldItems = T.it(); return 1; });
  await tap(page, 'F7');
  await page.waitForFunction(() => window.__game.scene.isActive('GameScene') && T.it() !== window.__oldItems, null, { timeout: 5000 });
  await frames(page, 5);
  const j1 = await ev(() => {
    const h = T.h(); const it = h.items; const svc = it.svc;
    return {
      dead: h.stats.dead, hp: h.stats.hp, bp: svc.backpack.stacks.length, drops: svc.drops.size, shown: it.view.displayCount, events: it.lootEvents, open: it.ui.isOpen,
      contents: it.crates.crates.map((c) => svc.container(c.id).stacks.map((s) => `${s.itemId}:${s.qty}@${s.x},${s.y}${s.rotated ? 'r' : ''}`).join('|')),
      roots: document.querySelectorAll('.inv-root').length, styles: document.querySelectorAll('style').length, oldOnDeath: window.__oldItems && window.__oldItems.svc === svc,
      valid: svc.validate(),
    };
  });
  C.check('J1 사망 후 F7: 전체 재시작 — 배낭·드롭·상자·UI 새로 생성, DOM 중복 없음', !j1.dead && j1.hp === 100 && j1.bp === 0 && j1.drops === 0 && j1.shown === 0 && j1.events === 0 && !j1.open && JSON.stringify(j1.contents) === JSON.stringify(init.contents) && j1.roots === 1 && j1.styles === dom0.styles && !j1.oldOnDeath && j1.valid === null, JSON.stringify(j1));

  // =================================================================== F. UI 입력 충돌
  await ev(() => T.clean());
  await ev(() => { T.svc().grant('backpack', 'scrap', 10); T.svc().grant('backpack', 'bandage', 3); T.svc().grant('backpack', 'wood', 1); T.h().pistol.ammo = 5; });
  await tap(page, 'Tab'); await frames(page, 2);
  const f0 = await ev(() => ({ x: T.h().player.sprite.x, y: T.h().player.sprite.y, ammo: T.h().pistol.ammo, proj: T.h().projectiles.count('player'), open: T.it().ui.isOpen, blocked: T.h().combat.inputBlocked }));
  await page.keyboard.down('w'); await page.keyboard.down('d'); await wait(300);
  const f1v = await ev(() => ({ vx: T.h().player.body.velocity.x, vy: T.h().player.body.velocity.y }));
  await page.keyboard.up('w'); await page.keyboard.up('d');
  await tap(page, 'Space'); await tap(page, 'r'); await tap(page, 'v');
  const gridR = await ev(() => T.cellRect('backpack', 4, 3));
  await page.mouse.click(gridR.x, gridR.y); // 패널 빈 칸
  await page.mouse.click(30, 30); // 패널 밖 (월드)
  await frames(page, 4);
  const f1 = await ev(() => ({ x: T.h().player.sprite.x, y: T.h().player.sprite.y, ammo: T.h().pistol.ammo, proj: T.h().projectiles.count('player'), reloading: T.h().pistol.reloading, dashing: T.h().combat.dashing, melee: T.h().combat.meleeCooldown, open: T.it().ui.isOpen }));
  C.check('F1 창 열림: 이동·달리기 차단 (속도 0, 위치 고정)', f0.open && f0.blocked && f1v.vx === 0 && f1v.vy === 0 && Math.abs(f1.x - f0.x) < 0.01 && Math.abs(f1.y - f0.y) < 0.01, JSON.stringify({ f0, f1v, f1 }));
  C.check('F2 창 열림: 사격·대시·재장전·근접 차단, 클릭이 월드로 새지 않음', f1.ammo === 5 && f1.proj === 0 && !f1.reloading && !f1.dashing && f1.melee === 0 && f1.open, JSON.stringify(f1));
  // 개발자 키 무시
  await ev(() => { T.h().debug.devMode = true; });
  await tap(page, 'i'); await frames(page, 2);
  const f3 = await ev(() => T.stacks().length);
  C.check('F3 창 열림 중 개발자 키(I 지급) 무시', f3 === 3, `${f3}`);
  // F3b (v0.0.4 검수 2) 창 열림 + 개발자 모드: 패널 밖 캔버스 휠로 줌 안 바뀜 (닫으면 정상 동작)
  const z0 = await ev(() => T.h().camera.camera.zoom);
  await page.mouse.move(20, 20); await page.mouse.wheel(0, -120); await frames(page, 3);
  const pr = await ev(() => { const g = document.querySelector('.inv-grid[data-cid="backpack"]').getBoundingClientRect(); return { x: g.left + 5, y: g.top + 5 }; });
  await page.mouse.move(pr.x, pr.y); await page.mouse.wheel(0, -120); await frames(page, 3);
  const zOpen = await ev(() => ({ zoom: T.h().camera.camera.zoom, req: T.h().camera.requestedZoom, open: T.it().ui.isOpen }));
  C.check('F3b [검수 2] 창 열림 중 패널 밖·안 휠 → 개발자 줌 변화 없음', zOpen.open && zOpen.zoom === z0 && zOpen.req === z0, JSON.stringify({ z0, zOpen }));

  // Tab 닫기 후 이전 입력이 새지 않음
  await tap(page, 'Tab'); await frames(page, 4);
  const f4 = await ev(() => ({ ammo: T.h().pistol.ammo, proj: T.h().projectiles.count('player'), reloading: T.h().pistol.reloading, grant: T.stacks().length, blocked: T.h().combat.inputBlocked }));
  C.check('F4 닫은 뒤 쌓인 입력(클릭·R·I) 실행 안 됨, 입력 차단 해제', f4.ammo === 5 && f4.proj === 0 && !f4.reloading && f4.grant === 3 && !f4.blocked, JSON.stringify(f4));
  await page.mouse.move(20, 20); await page.mouse.wheel(0, -120); await frames(page, 3);
  const zClosed = await ev(() => T.h().camera.requestedZoom);
  C.check('F4b 창을 닫으면 개발자 휠 줌 정상 동작 (대조군)', zClosed > z0, `${z0} → ${zClosed}`);
  await ev(() => { T.h().camera.resetZoom(); });
  await ev(() => { T.h().debug.devMode = false; });

  // =================================================================== G. 드래그·회전·분할·메뉴 (실제 마우스)
  await tap(page, 'Tab'); await frames(page, 2);
  const st = await ev(() => ({ scrap: T.find('scrap')[0], wood: T.find('wood')[0], band: T.find('bandage')[0] }));
  // G1 이동
  await drag(await ev((id) => T.itemCenter(id), st.scrap.instanceId), await ev(() => T.cellRect('backpack', 5, 4)));
  const g1 = await ev((id) => T.svc().findStack(id), st.scrap.instanceId);
  C.check('G1 드래그 이동 → 지정 칸 (5,4)', g1 && g1.x === 5 && g1.y === 4, JSON.stringify(g1));
  // G2 드래그 중 R 회전 (재장전으로 새지 않음)
  let g2t = null;
  const woodC = await ev((id) => T.itemCenter(id), st.wood.instanceId);
  const tgt = await ev(() => T.cellRect('backpack', 2, 3));
  await drag(woodC, tgt, async () => {
    await tap(page, 'r');
    await page.mouse.move(tgt.x + 1, tgt.y); await page.mouse.move(tgt.x, tgt.y); await frames(page, 2);
    g2t = await ev(() => T.ui());
  });
  const g2 = await ev((id) => ({ s: T.svc().findStack(id), reloading: T.h().pistol.reloading, ammo: T.h().pistol.ammo }), st.wood.instanceId);
  C.check('G2 드래그 중 R: 90° 회전, 미리보기 위치에 배치, 재장전 안 됨', g2t && g2t.dragRotated === true && g2t.target && g2t.target.result === 'ok' && g2.s.rotated === true && g2.s.x === g2t.target.x && g2.s.y === g2t.target.y && !g2.reloading && g2.ammo === 5, JSON.stringify({ g2t, g2 }));
  // G3 무효 위치 드롭 → 취소
  const before3 = await ev(() => ({ st: T.stacks(), drops: T.svc().drops.size, v: T.svc().version }));
  await drag(await ev((id) => T.itemCenter(id), st.band.instanceId), { x: 30, y: 30 });
  const after3 = await ev(() => ({ st: T.stacks(), drops: T.svc().drops.size, v: T.svc().version, ammo: T.h().pistol.ammo }));
  C.check('G3 패널 밖(버리기 영역 아님)에 놓기 → 취소, 아무것도 바뀌지 않음·사격 안 됨', JSON.stringify(before3.st) === JSON.stringify(after3.st) && before3.drops === after3.drops && before3.v === after3.v && after3.ammo === 5);
  // G4 다른 아이템 위 → 거부 (교환 없음)
  const woodNow = await ev((id) => T.svc().findStack(id), st.wood.instanceId);
  const before4 = await ev(() => T.stacks());
  await drag(await ev((id) => T.itemCenter(id), st.band.instanceId), await ev((w) => T.cellRect('backpack', w.x, w.y), woodNow));
  const after4 = await ev(() => ({ st: T.stacks(), msg: T.ui().msg }));
  C.check('G4 다른 아이템 위에 놓기 → 거부, 원래 상태 유지, 사유 표시', JSON.stringify(before4) === JSON.stringify(after4.st) && /실패/.test(after4.msg), after4.msg);
  // G5 Ctrl+클릭 분할 팝업 → Enter
  const sc = await ev((id) => T.itemCenter(id), st.scrap.instanceId);
  await page.keyboard.down('Control'); await page.mouse.click(sc.x, sc.y); await page.keyboard.up('Control'); await frames(page, 2);
  const pop = await ev(() => ({ ui: T.ui(), visible: getComputedStyle(document.querySelector('.inv-popup')).display !== 'none', max: document.querySelector('.inv-popup input') && document.querySelector('.inv-popup input').max }));
  await tap(page, 'Enter'); await frames(page, 2);
  const g5 = await ev(() => ({ scrap: T.find('scrap').map((s) => s.qty).sort((a, b) => a - b), ledger: T.ledgerOk(), popup: T.ui().popup }));
  C.check('G5 Ctrl+클릭 → 수량 팝업(1~9) → 5/5 분할, 수량 보존', pop.visible && pop.ui.popup === st.scrap.instanceId && pop.max === '9' && g5.scrap.join() === '5,5' && g5.ledger && g5.popup === null, JSON.stringify({ pop, g5 }));
  // G6 같은 아이템 위 → 합치기
  const scr = await ev(() => T.find('scrap'));
  await drag(await ev((id) => T.itemCenter(id), scr[1].instanceId), await ev((s) => T.cellRect('backpack', s.x, s.y), scr[0]));
  const g6 = await ev(() => T.find('scrap').map((s) => s.qty));
  C.check('G6 같은 아이템 위 → 합치기 (5+5=10, 1묶음)', g6.join() === '10', g6.join());
  // G7 ESC 순서: 드래그 취소 → 창 닫기 → 일시정지
  const bc = await ev((id) => T.itemCenter(id), st.band.instanceId);
  await page.mouse.move(bc.x, bc.y); await page.mouse.down(); await page.mouse.move(bc.x + 30, bc.y + 10); await page.mouse.move(bc.x + 60, bc.y + 20); await frames(page, 2);
  const g7a = await ev(() => ({ drag: T.ui().dragging, v: T.svc().version }));
  await tap(page, 'Escape'); await frames(page, 2);
  const g7b = await ev(() => ({ drag: T.ui().dragging, open: T.it().ui.isOpen, paused: T.s().registry.get('hudState').paused }));
  await page.mouse.up(); await frames(page, 2);
  const g7v = await ev(() => T.svc().version);
  await tap(page, 'Escape'); await frames(page, 2);
  const g7c = await ev(() => ({ open: T.it().ui.isOpen, paused: T.s().registry.get('hudState').paused }));
  await tap(page, 'Escape'); await frames(page, 2);
  const g7d = await ev(() => T.s().registry.get('hudState').paused);
  await tap(page, 'Escape'); await frames(page, 2);
  const g7e = await ev(() => T.s().registry.get('hudState').paused);
  C.check('G7 ESC: 드래그 취소(상태 불변) → 창 닫기 → 일시정지 → 해제', g7a.drag && !g7b.drag && g7b.open && !g7b.paused && g7v === g7a.v && !g7c.open && !g7c.paused && g7d === true && g7e === false, JSON.stringify({ g7a, g7b, g7v, g7c, g7d, g7e }));

  // G8 우클릭 → 사용 (붕대) / 최대 HP 거부 / 중복 사용 없음
  await ev(() => { T.h().stats.godMode = false; T.h().stats.damage(50); T.h().stats.godMode = true; });
  await tap(page, 'Tab'); await frames(page, 2);
  const bc2 = await ev((id) => T.itemCenter(id), st.band.instanceId);
  await page.mouse.click(bc2.x, bc2.y, { button: 'right' }); await frames(page, 2);
  const menu = await ev(() => [...document.querySelectorAll('.inv-menu .item')].map((n) => n.dataset.action));
  const useBtn = await page.$('.inv-menu [data-action="use"]');
  await useBtn.dblclick(); await frames(page, 3);
  const g8 = await ev((id) => ({ hp: T.h().stats.hp, qty: T.svc().findStack(id).qty, menu: T.ui().menu, ledger: T.ledgerOk(), vfx: T.h().feedback.vfx.activeCount }), st.band.instanceId);
  C.check('G8 우클릭 메뉴(사용·버리기·상세) → 붕대 사용 HP 50→75, 더블클릭해도 1개만 소모', menu.includes('use') && menu.includes('discard') && menu.includes('detail') && g8.hp === 75 && g8.qty === 2 && g8.menu === null && g8.ledger, JSON.stringify({ menu, g8 }));
  await ev(() => T.h().stats.reset());
  await page.mouse.click(bc2.x, bc2.y, { button: 'right' }); await frames(page, 2);
  await (await page.$('.inv-menu [data-action="use"]')).click(); await frames(page, 2);
  const g9 = await ev((id) => ({ hp: T.h().stats.hp, qty: T.svc().findStack(id).qty, msg: T.ui().msg }), st.band.instanceId);
  C.check('G9 최대 HP에서 붕대 사용 거부 (소모 없음, 사유 표시)', g9.hp === 100 && g9.qty === 2 && /HP/.test(g9.msg), JSON.stringify(g9));
  // G10 버리기 영역으로 드래그 → 실제 월드 드롭
  const zone = await ev(() => { const r = document.querySelector('.inv-zone').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  const sid = await ev(() => T.find('scrap')[0].instanceId);
  await drag(await ev((id) => T.itemCenter(id), sid), zone);
  const g10 = await ev((id) => {
    const h = T.h(); const p = h.player.sprite; const d = [...T.svc().drops.values()];
    return { gone: !T.svc().findStack(id), drops: d.map((x) => ({ q: x.qty, it: x.itemId, dist: Math.hypot(x.x - p.x, x.y - p.y), blocked: h.obstacles.isBlockedPoint(x.x, x.y, 0), los: h.obstacles.hasLineOfSight(p.x, p.y, x.x, x.y) })), ledger: T.ledgerOk() };
  }, sid);
  C.check('G10 버리기 영역으로 드래그 → 플레이어 근처 유효 위치에 실제 드롭 생성', g10.gone && g10.drops.length === 1 && g10.drops[0].it === 'scrap' && g10.drops[0].q === 10 && g10.drops[0].dist <= 41 && !g10.drops[0].blocked && g10.drops[0].los && g10.ledger, JSON.stringify(g10));
  // G11 버릴 위치가 없으면 실패, 원본 유지
  await ev(() => { const it = T.it(); it.__orig = it.findDiscardSpot; it.findDiscardSpot = () => null; });
  await page.mouse.click(bc2.x, bc2.y, { button: 'right' }); await frames(page, 2);
  await (await page.$('.inv-menu [data-action="discard"]')).click(); await frames(page, 2);
  const g11 = await ev((id) => { const it = T.it(); it.findDiscardSpot = it.__orig; delete it.__orig; return { qty: T.svc().findStack(id) && T.svc().findStack(id).qty, drops: T.svc().drops.size, msg: T.ui().msg }; }, st.band.instanceId);
  C.check('G11 버릴 위치 없음 → 버리기 실패, 원본 유지', g11.qty === 2 && g11.drops === 1 && /실패/.test(g11.msg), JSON.stringify(g11));
  // G12 툴팁
  const wc = await ev((id) => T.itemCenter(id), st.wood.instanceId);
  await page.mouse.move(wc.x - 3, wc.y); await page.mouse.move(wc.x, wc.y); await frames(page, 2);
  const g12 = await ev(() => { const t = document.querySelector('.inv-tip'); const r = t.getBoundingClientRect(); return { vis: getComputedStyle(t).display !== 'none', text: t.textContent, inView: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight }; });
  C.check('G12 툴팁: 이름·등급·분류·크기·수량·무게 표시, 화면 안', g12.vis && /목재/.test(g12.text) && /일반/.test(g12.text) && /소재/.test(g12.text) && /3×1/.test(g12.text) && /무게/.test(g12.text) && g12.inView, g12.text);

  // =================================================================== H. 창 크기·카메라 줌과 좌표
  await page.setViewportSize({ width: 600, height: 380 });
  await frames(page, 4);
  const h1s = await ev(() => getComputedStyle(document.querySelector('.inv-wrap')).transform);
  const bid = st.band.instanceId;
  await drag(await ev((id) => T.itemCenter(id), bid), await ev(() => T.cellRect('backpack', 3, 2)));
  const h1 = await ev((id) => T.svc().findStack(id), bid);
  C.check('H1 작은 창(축소 표시)에서도 드래그 좌표 정확 → (3,2)', h1s !== 'none' && h1.x === 3 && h1.y === 2, `${h1s} ${h1.x},${h1.y}`);
  await ev(() => { T.h().camera.camera.setZoom(3); });
  await page.setViewportSize({ width: 1440, height: 900 });
  await frames(page, 4);
  await drag(await ev((id) => T.itemCenter(id), bid), await ev(() => T.cellRect('backpack', 0, 4)));
  const h2 = await ev((id) => T.svc().findStack(id), bid);
  C.check('H2 창 확대 + 카메라 줌 3배에서도 좌표 정확 → (0,4)', h2.x === 0 && h2.y === 4, `${h2.x},${h2.y}`);
  await page.setViewportSize({ width: 1280, height: 720 });
  await ev(() => { T.h().camera.resetZoom(); });
  await frames(page, 4);

  // =================================================================== I. 포커스 상실
  const bc3 = await ev((id) => T.itemCenter(id), bid);
  await page.mouse.move(bc3.x, bc3.y); await page.mouse.down(); await page.mouse.move(bc3.x + 40, bc3.y); await page.mouse.move(bc3.x + 80, bc3.y); await frames(page, 2);
  const i0 = await ev(() => ({ drag: T.ui().dragging, v: T.svc().version, st: JSON.stringify(T.stacks()) }));
  await ev(() => window.__game.events.emit('blur'));
  await frames(page, 1);
  const i1 = await ev(() => ({ drag: T.ui().dragging, paused: T.s().registry.get('hudState').paused, uiPaused: T.ui().paused, v: T.svc().version, st: JSON.stringify(T.stacks()) }));
  await page.mouse.up();
  await tap(page, 'Escape'); await frames(page, 3);
  const i2 = await ev(() => ({ paused: T.s().registry.get('hudState').paused, uiPaused: T.ui().paused, open: T.it().ui.isOpen }));
  C.check('I1 드래그 중 포커스 상실 → 일시정지, 드래그 취소(상태 불변), 해제 후 정상', i0.drag && !i1.drag && i1.paused && i1.uiPaused && i1.v === i0.v && i1.st === i0.st && !i2.paused && !i2.uiPaused && i2.open, JSON.stringify({ i0: { drag: i0.drag, v: i0.v }, i1: { drag: i1.drag, paused: i1.paused, v: i1.v }, i2 }));
  await tap(page, 'Tab');

  // =================================================================== K. 성능·누수
  const env = await ev(() => ({ ua: navigator.userAgent, gl: (() => { try { const c = window.__game.renderer.gl; const d = c.getExtension('WEBGL_debug_renderer_info'); return d ? c.getParameter(d.UNMASKED_RENDERER_WEBGL) : c.getParameter(c.RENDERER); } catch (e) { return '?'; } })() }));
  console.log('    환경', JSON.stringify(env));
  async function fps(sec) {
    return ev((sec) => new Promise((res) => {
      const dts = []; let last = 0; const t0 = performance.now();
      const raf = (t) => { if (last) dts.push(t - last); last = t; if (t - t0 < sec * 1000) requestAnimationFrame(raf); else { const s = [...dts].sort((a, b) => a - b); res({ avg: 1000 / (dts.reduce((a, b) => a + b, 0) / dts.length), p99: s[Math.floor(s.length * 0.99)], max: s[s.length - 1] }); } };
      requestAnimationFrame(raf);
    }), sec);
  }
  await ev(() => T.clean());
  await wait(500);
  const base = await fps(4);
  const k1n = await ev(() => { const it = T.it(); return it.devSpawnDrops(100, T.home.x + 30, T.home.y); });
  await ev(() => T.place(T.home.x + 30, T.home.y));
  await wait(500);
  const with100 = await fps(4);
  const k1 = await ev(() => ({ drops: T.svc().drops.size, shown: T.it().view.displayCount, labels: T.s().children.list.filter((c) => c.type === 'Text' && c.visible).length }));
  console.log(`    바닥 아이템 0개: FPS ${base.avg.toFixed(1)} p99 ${base.p99.toFixed(1)}ms 최대 ${base.max.toFixed(1)}ms / 100개: FPS ${with100.avg.toFixed(1)} p99 ${with100.p99.toFixed(1)}ms 최대 ${with100.max.toFixed(1)}ms`);
  C.check('K1 바닥 아이템 100개 + 이름 표시: FPS 저하 5% 이내', k1n === 100 && k1.drops === 100 && k1.shown === 100 && with100.avg >= base.avg * 0.95, `${base.avg.toFixed(1)} → ${with100.avg.toFixed(1)} ${JSON.stringify(k1)}`);
  // 100개 전부 줍고 버리기 반복 → 표시 오브젝트 풀 재사용 (누수 없음)
  const k2 = await ev(async () => {
    const s = T.s(); const it = T.it(); const svc = it.svc;
    const c0 = s.children.length;
    for (let round = 0; round < 3; round++) {
      for (const id of [...svc.drops.keys()]) svc.pickupDrop(id);
      await new Promise((r) => setTimeout(r, 50));
      for (const st of svc.backpack.stacks.map((x) => x.instanceId)) svc.discard(st, undefined, { x: T.home.x + 20 + Math.random() * 30, y: T.home.y + Math.random() * 30 });
      await new Promise((r) => setTimeout(r, 50));
      it.devSpawnDrops(100 - svc.drops.size, T.home.x + 30, T.home.y);
      await new Promise((r) => setTimeout(r, 50));
    }
    return { c0, c1: s.children.length, pool: it.view.pooledCount, shown: it.view.displayCount, drops: svc.drops.size, valid: svc.validate() };
  });
  C.check('K2 줍기·버리기·생성 반복 → 표시 오브젝트 증가 없음 (풀 재사용), 무결성 OK', k2.c1 <= k2.c0 + 2 && k2.valid === null, JSON.stringify(k2));
  // 상자 열기/닫기 50회
  const k3 = await ev(async () => {
    const it = T.it(); T.nearCrate(0); await new Promise((r) => setTimeout(r, 50));
    it.ui.open('crate_0'); it.ui.update(); it.ui.close(); // 첫 열기: 상자 격자 최초 그리기
    const n0 = document.querySelectorAll('*').length; const t0 = performance.now();
    for (let i = 0; i < 50; i++) { it.ui.open('crate_0'); it.ui.update(); it.ui.close(); }
    const ms = (performance.now() - t0) / 50;
    return { n0, n1: document.querySelectorAll('*').length, ms, open: it.ui.isOpen };
  });
  C.check('K3 상자 열기/닫기 50회 → DOM 노드 증가 없음', k3.n1 === k3.n0 && !k3.open, JSON.stringify(k3));
  // 장면 재시작 8회 → 오브젝트·DOM 일정
  const k4 = [];
  for (let i = 0; i < 8; i++) {
    await ev(() => { window.__oldItems = T.it(); T.s().scene.restart(); });
    await page.waitForFunction(() => window.__game.scene.isActive('GameScene') && T.it() !== window.__oldItems, null, { timeout: 5000 });
    await frames(page, 3);
    k4.push(await ev(() => ({ ch: T.s().children.length, dom: document.querySelectorAll('*').length, roots: document.querySelectorAll('.inv-root').length, drops: T.svc().drops.size })));
  }
  C.check('K4 장면 재시작 8회 → 표시 오브젝트·DOM·인벤토리 루트 일정', k4.every((r) => r.ch === k4[0].ch && r.dom === k4[0].dom && r.roots === 1 && r.drops === 0), JSON.stringify(k4.map((r) => `${r.ch}/${r.dom}`)));

  C.check('콘솔 오류·경고 없음', errors.length === 0, errors.slice(0, 3).join(' | '));
  const ok = C.summary();
  await browser.close();
  process.exit(ok ? 0 : 1);
})();
