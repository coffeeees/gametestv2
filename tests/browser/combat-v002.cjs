// v0.0.2 전투 검증. 사용: npm run dev 실행 후  node tests/browser/combat-v002.cjs [URL]
// 실제 입력(키보드·마우스)으로 검증할 수 있는 항목은 입력으로, 기하 판정(사거리·각도·터널링 등)은
// 게임 객체를 직접 호출해 경계값을 검사한다.
const { openGame, tap, frames, worldToScreen, Checker } = require('./helpers.cjs');

const URL = process.argv[2] || 'http://localhost:5173/';
const near = (a, b, eps) => Math.abs(a - b) <= eps;

(async () => {
  const { browser, page, errors } = await openGame(URL);
  const C = new Checker();
  const ev = (fn, arg) => page.evaluate(fn, arg);

  // ---------------------------------------------------------------- 페이지 내 헬퍼
  const install = () => ev(() => {
    const T = (window.T = {});
    T.s = () => window.__game.scene.getScene('GameScene');
    T.h = () => T.s().getTestHandles();
    T.ev = [];
    T.instrument = () => {
      const fb = T.h().feedback;
      if (fb.__instrumented) return;
      fb.__instrumented = true;
      for (const name of ['fire', 'dryFire', 'reloadStart', 'reloadDone', 'reloadCancel', 'dashStart', 'dashEnd', 'melee', 'onHitWall', 'onHitTarget', 'onExpire']) {
        const orig = fb[name] ? fb[name].bind(fb) : null;
        fb[name] = (...a) => {
          const e = { name, t: performance.now(), frame: window.__game.loop.frame };
          if (name === 'onExpire') { e.reason = a[1]; e.travelled = a[0].travelled; e.faction = a[0].faction; e.id = a[0].id; }
          if (name === 'onHitWall') { e.x = a[1]; e.y = a[2]; e.id = a[0].id; }
          if (name === 'onHitTarget') { e.id = a[0].id; e.applied = a[4]; e.target = a[1].hurtId; e.faction = a[0].faction; }
          if (name === 'melee') e.hits = a[3].length;
          if (name === 'fire') e.angle = a[2];
          T.ev.push(e);
          if (orig) return orig(...a);
        };
      }
    };
    T.take = () => { const e = T.ev; T.ev = []; return e; };
    /** 플레이어 순간이동 + 카메라 고정 + 상태 초기화 */
    T.place = (x, y) => {
      const h = T.h();
      h.player.body.reset(x, y);
      h.camera.snapToTarget();
    };
    T.resetAll = () => {
      const s = T.s();
      s.resetPlayer();
      s.resetTargets();
      const h = T.h();
      h.camera.shakeEnabled = false;
      h.camera.stopShake();
      h.monsters.clear(); // v0.0.3: 배회 몬스터가 전투 측정에 끼어들지 않도록 제거
    };
    /** 모든 연출 풀을 상한 이상으로 요청해 상한까지 채운 뒤 정리 (풀 크기를 결정적으로 만들고 상한 준수 확인) */
    T.fillPools = () => {
      const h = T.h(); const fb = h.feedback; const p = h.player.sprite;
      for (let i = 0; i < 80; i++) {
        fb.casings.eject(p.x, p.y, 22, 0, 1, 1, 0);
        fb.numbers.show(p.x, p.y, '1');
        fb.afterimages.emitFrom(p, 0, true);
        fb.vfx.play('muzzle', p.x, p.y, 0, 1);
      }
      const sizes = { casing: fb.casings.pool.items.length, ghost: fb.afterimages.pool.items.length, number: fb.numbers.pool.items.length, vfx: fb.vfx.totalSprites };
      fb.casings.clear(); fb.afterimages.clear(); fb.numbers.clear(); fb.vfx.stopAll();
      return sizes;
    };
    T.target = (kind) => T.h().targets.targets.find((t) => t.kind === kind);
    T.pos = () => { const p = T.h().player.sprite; return { x: p.x, y: p.y }; };
    T.clear = (x0, y0, x1, y1) => !T.h().obstacles.raycast(x0, y0, x1, y1, 2);
  });
  await install();
  await ev(() => { T.instrument(); T.resetAll(); });
  const SPAWN = await ev(() => T.pos());
  const fireOnce = async (hold = 40) => { await page.mouse.down(); await page.waitForTimeout(hold); await page.mouse.up(); await page.waitForTimeout(20); };
  const placeAndAim = async (x, y, angleDeg, dist = 120) => {
    await ev(([x, y]) => T.place(x, y), [x, y]);
    await frames(page, 3);
    const a = (angleDeg * Math.PI) / 180;
    const p = await worldToScreen(page, x + Math.cos(a) * dist, y - 22 + Math.sin(a) * dist);
    await page.mouse.move(p.x, p.y);
    await frames(page, 3);
  };
  const take = () => ev(() => T.take());

  // ================================================================ 사격
  await placeAndAim(SPAWN.x, SPAWN.y, 0);
  await take();
  let ammo0 = await ev(() => T.h().pistol.ammo);
  await fireOnce(400); // 누르고 있어도 1발
  await page.waitForTimeout(400);
  let ammo1 = await ev(() => T.h().pistol.ammo);
  C.check('좌클릭 1회(0.4s 유지) = 1발', ammo0 - ammo1 === 1, `${ammo0}→${ammo1}`);

  // 연사 간격: 0.25s 안에 두 번 클릭 → 1발, 간격 지난 뒤 → 발사
  await take();
  await fireOnce(20); await page.waitForTimeout(60); await fireOnce(20);
  await page.waitForTimeout(300);
  await fireOnce(20); await page.waitForTimeout(100);
  let fires = (await take()).filter((e) => e.name === 'fire');
  C.check('발사 간격 0.25s 이내 재클릭 무시, 이후 클릭 발사', fires.length === 2, `발사 ${fires.length}회`);
  if (fires.length === 2) C.check('두 발 사이 시간 ≥ 0.25s', fires[1].t - fires[0].t >= 245, `${(fires[1].t - fires[0].t).toFixed(0)}ms`);

  // 360° 조준 발사
  await ev(() => T.resetAll());
  let maxAngErr = 0; let dirCount = 0;
  for (let deg = 0; deg < 360; deg += 45) {
    await placeAndAim(SPAWN.x, SPAWN.y, deg, 150);
    await take();
    await fireOnce();
    await page.waitForTimeout(280);
    const f = (await take()).find((e) => e.name === 'fire');
    const aim = await ev(() => T.h().player.aimAngle);
    if (f) {
      dirCount++;
      const d = Math.abs(Math.atan2(Math.sin(f.angle - aim), Math.cos(f.angle - aim)));
      maxAngErr = Math.max(maxAngErr, d);
    }
  }
  C.check('360° 8방향 모두 발사, 탄 방향 = 조준 방향', dirCount === 8 && maxAngErr < 1e-6, `발사 ${dirCount}/8, 최대 오차 ${maxAngErr}`);

  // 이동 중 사격
  await ev(() => T.resetAll());
  await placeAndAim(SPAWN.x, SPAWN.y, 0);
  await take();
  await page.keyboard.down('d'); await page.waitForTimeout(150);
  await fireOnce(); await page.waitForTimeout(100);
  const movingState = await ev(() => T.h().combat.moveState);
  await page.keyboard.up('d');
  fires = (await take()).filter((e) => e.name === 'fire');
  C.check('이동 중 사격', fires.length === 1 && movingState === 'walk', `발사 ${fires.length}, 상태 ${movingState}`);

  // 사거리 640: 경로가 비어 있는 방향으로 직접 발사
  await ev(() => T.resetAll());
  const rangeRes = await ev(async ([sx, sy]) => {
    const h = T.h();
    let angle = null;
    for (const a of [Math.PI, 0, -Math.PI / 2, Math.PI / 2]) {
      if (T.clear(sx, sy, sx + Math.cos(a) * 700, sy + Math.sin(a) * 700)) {
        const tgtNear = h.targets.targets.some((t) => {
          const px = t.feetX - sx, py = t.feetY - sy;
          const along = px * Math.cos(a) + py * Math.sin(a);
          const perp = Math.abs(-px * Math.sin(a) + py * Math.cos(a));
          return along > 0 && along < 700 && perp < 60;
        });
        if (!tgtNear) { angle = a; break; }
      }
    }
    if (angle === null) return { skip: true };
    T.take();
    h.projectiles.spawn({ faction: 'player', ownerX: sx, ownerY: sy, muzzleX: sx, muzzleY: sy, angle, speed: 800, maxRange: 640, damage: 20 });
    await new Promise((r) => setTimeout(r, 1200));
    return { skip: false, angle, ev: T.take().filter((e) => e.name === 'onExpire') };
  }, [SPAWN.x, SPAWN.y]);
  if (rangeRes.skip) C.check('사거리 640 (빈 방향 없음 — 미검증)', false);
  else {
    const e = rangeRes.ev[0];
    C.check('사거리 640 도달 시 소멸', e && e.reason === 'range' && near(e.travelled, 640, 1e-6), e ? `${e.reason} ${e.travelled}` : '이벤트 없음');
  }

  // 벽 명중 + 큰 dt 터널링
  const wallRes = await ev(([sx, sy]) => {
    const h = T.h();
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * Math.PI * 2;
      const hit = h.obstacles.raycast(sx, sy, sx + Math.cos(a) * 600, sy + Math.sin(a) * 600, 2);
      if (!hit || hit.rect.width > 1000) continue;
      const d = hit.t * 600;
      if (d < 120) continue;
      // 경로상 표적 없는 방향
      const blocked = h.targets.targets.some((t) => {
        const px = t.feetX - sx, py = t.feetY - sy;
        const along = px * Math.cos(a) + py * Math.sin(a);
        const perp = Math.abs(-px * Math.sin(a) + py * Math.cos(a));
        return along > -20 && along < d + 30 && perp < 60;
      });
      if (blocked) continue;
      T.take();
      h.projectiles.spawn({ faction: 'player', ownerX: sx, ownerY: sy, muzzleX: sx, muzzleY: sy, angle: a, speed: 800, maxRange: 2000, damage: 20 });
      // 한 번에 1.5s(=1200px) 진행: 벽 두께(≤32px)보다 훨씬 큰 이동
      h.projectiles.update(1.5, h.hurtables);
      const evs = T.take();
      const w = evs.find((e) => e.name === 'onHitWall');
      return { ok: true, d, expect: { x: sx + Math.cos(a) * d, y: sy + Math.sin(a) * d }, w, alive: h.projectiles.count('player') };
    }
    return { ok: false };
  }, [SPAWN.x, SPAWN.y]);
  if (!wallRes.ok) C.check('벽 명중/터널링 (적당한 벽 없음 — 미검증)', false);
  else C.check('큰 dt(1200px 이동)에서도 벽을 통과하지 않고 첫 접촉점에서 소멸', wallRes.w && near(wallRes.w.x, wallRes.expect.x, 0.01) && near(wallRes.w.y, wallRes.expect.y, 0.01) && wallRes.alive === 0,
    wallRes.w ? `벽 거리 ${wallRes.d.toFixed(1)}, 충돌점 오차 ${Math.hypot(wallRes.w.x - wallRes.expect.x, wallRes.w.y - wallRes.expect.y).toExponential(1)}` : '벽 이벤트 없음');

  // 표적 터널링 + 중복 피해 없음 + 관통 없음 (같은 선상의 두 번째 대상은 피해 없음)
  const tunRes = await ev(() => {
    const h = T.h();
    const t = T.target('normal');
    const hp0 = t.hp;
    T.take();
    // 표적에서 300px 떨어진 빈 경로에서 표적 방향으로 (논리 y = 발 → 화면상 높이 22 로 몸통 통과)
    let a = null;
    for (const c of [Math.PI, 0, Math.PI / 2, -Math.PI / 2, Math.PI * 0.75, Math.PI * 0.25, -Math.PI * 0.25, -Math.PI * 0.75]) {
      const sx = t.feetX + Math.cos(c) * 300, sy = t.feetY + Math.sin(c) * 300;
      const others = h.targets.targets.some((o) => o !== t && Math.hypot(o.feetX - (sx + t.feetX) / 2, o.feetY - (sy + t.feetY) / 2) < 190);
      if (T.clear(sx, sy, t.feetX, t.feetY) && !others) { a = c; break; }
    }
    if (a === null) return { skip: true };
    const sx = t.feetX + Math.cos(a) * 300, sy = t.feetY + Math.sin(a) * 300;
    h.projectiles.spawn({ faction: 'player', ownerX: sx, ownerY: sy, muzzleX: sx, muzzleY: sy, angle: a + Math.PI, speed: 800, maxRange: 2000, damage: 20 });
    h.projectiles.update(1.0, h.hurtables); // 800px 한 번에
    h.projectiles.update(1.0, h.hurtables);
    const evs = T.take();
    return { dmg: hp0 - t.hp, hits: evs.filter((e) => e.name === 'onHitTarget').length, walls: evs.filter((e) => e.name === 'onHitWall').length, alive: h.projectiles.count('player') };
  });
  if (tunRes.skip) C.check('표적 터널링 (경로 없음 — 미검증)', false); else C.check('큰 dt(800px 이동)에서 표적 터널링 없음, 피해 1회(20)', tunRes.dmg === 20 && tunRes.hits === 1 && tunRes.alive === 0, JSON.stringify(tunRes));

  // ================================================================ 탄창·재장전
  await ev(() => T.resetAll());
  await placeAndAim(SPAWN.x, SPAWN.y, 180);
  await take();
  for (let i = 0; i < 12; i++) { await fireOnce(20); await page.waitForTimeout(270); }
  let st = await ev(() => ({ ammo: T.h().pistol.ammo }));
  await fireOnce(); await page.waitForTimeout(280);
  await fireOnce(); await page.waitForTimeout(100);
  let evs = await take();
  C.check('탄창 12발 발사 후 0', st.ammo === 0 && evs.filter((e) => e.name === 'fire').length === 12, `잔탄 ${st.ammo}, 발사 ${evs.filter((e) => e.name === 'fire').length}`);
  C.check('잔탄 0 클릭 = 빈 격발 (발사 없음)', evs.filter((e) => e.name === 'dryFire').length === 2);

  await tap(page, 'r');
  const reloadStartT = await ev(() => performance.now());
  await fireOnce(); await page.waitForTimeout(50);
  st = await ev(() => ({ reloading: T.h().pistol.reloading, ammo: T.h().pistol.ammo }));
  C.check('재장전 중 사격 금지', st.reloading && st.ammo === 0 && (await take()).filter((e) => e.name === 'fire').length === 0);
  await page.waitForTimeout(1400);
  evs = await take();
  const done = evs.find((e) => e.name === 'reloadDone');
  st = await ev(() => ({ reloading: T.h().pistol.reloading, ammo: T.h().pistol.ammo }));
  C.check('재장전 1.2s 후 12발', done && st.ammo === 12 && !st.reloading, done ? `탭 기준 ≈${(done.t - reloadStartT + 80).toFixed(0)}ms (키 유지 50ms 포함)` : '');
  // 정밀 시간: 게임 시간으로 측정
  const reloadSec = await ev(() => {
    const p = T.h().pistol; p.ammo = 3; p.startReload();
    let t = 0; while (p.update(1 / 60) !== 'reloaded' && t < 5) t += 1 / 60;
    return t + 1 / 60;
  });
  C.check('재장전 시간 (게임 시간 1/60 스텝)', near(reloadSec, 1.2, 1 / 60 + 1e-9), `${reloadSec.toFixed(4)}s`);
  await take();
  await tap(page, 'r'); await page.waitForTimeout(50);
  st = await ev(() => ({ reloading: T.h().pistol.reloading }));
  C.check('탄창 가득 찬 상태 재장전 무시', !st.reloading && (await take()).filter((e) => e.name === 'reloadStart').length === 0);

  // 대시로 재장전 취소 (잔탄 유지)
  await ev(() => { T.resetAll(); T.h().pistol.ammo = 5; });
  await placeAndAim(SPAWN.x, SPAWN.y, 180);
  await tap(page, 'r'); await page.waitForTimeout(200);
  await tap(page, ' '); await page.waitForTimeout(400);
  st = await ev(() => ({ reloading: T.h().pistol.reloading, ammo: T.h().pistol.ammo }));
  evs = await take();
  C.check('재장전 중 대시 → 재장전 취소, 잔탄 유지', !st.reloading && st.ammo === 5 && evs.some((e) => e.name === 'reloadCancel') && evs.some((e) => e.name === 'dashStart'), JSON.stringify(st));

  // V 로 재장전 취소 후 근접
  await ev(() => { T.resetAll(); T.h().pistol.ammo = 5; });
  await placeAndAim(SPAWN.x, SPAWN.y, 180);
  await tap(page, 'r'); await page.waitForTimeout(200);
  await take();
  await tap(page, 'v'); await page.waitForTimeout(100);
  st = await ev(() => ({ reloading: T.h().pistol.reloading, ammo: T.h().pistol.ammo }));
  evs = await take();
  C.check('재장전 중 V → 재장전 취소 후 근접', !st.reloading && st.ammo === 5 && evs.findIndex((e) => e.name === 'reloadCancel') < evs.findIndex((e) => e.name === 'melee') && evs.some((e) => e.name === 'melee'));

  // V + 사격 같은 프레임
  await ev(() => T.resetAll());
  await frames(page, 2);
  await take();
  const sameFrame = await ev(() => new Promise((res) => {
    const s = T.s();
    const h = T.h();
    const ammo = h.pistol.ammo;
    s.events.once('update', () => {
      h.input.firePending = true;
      h.input.keys.melee._justDown = true;
    });
    s.events.once('postupdate', () => {
      // lateUpdate 이후 실행되도록 한 프레임 더
      s.events.once('postupdate', () => res({ ammoDiff: ammo - h.pistol.ammo, ev: T.take() }));
    });
  }));
  C.check('V 와 사격 같은 프레임 → 근접만', sameFrame.ammoDiff === 0 && sameFrame.ev.some((e) => e.name === 'melee') && !sameFrame.ev.some((e) => e.name === 'fire'), JSON.stringify({ ammoDiff: sameFrame.ammoDiff, ev: sameFrame.ev.map((e) => e.name) }));
  await page.waitForTimeout(100);
  await fireOnce(); await page.waitForTimeout(100);
  C.check('같은 프레임 사격 입력이 다음 프레임으로 이월되지 않음 / 이후 정상 발사', (await take()).filter((e) => e.name === 'fire').length === 1);

  // ================================================================ 달리기·SP
  await ev(() => T.resetAll());
  await placeAndAim(SPAWN.x - 300, SPAWN.y, 0);
  await ev(() => T.place(T.pos().x, T.pos().y));
  const sp0 = await ev(() => T.h().stats.sp);
  await page.keyboard.down('Shift'); await page.keyboard.down('d');
  await page.waitForTimeout(150);
  const a0 = await ev(() => ({ x: T.pos().x, t: performance.now(), sp: T.h().stats.sp }));
  await page.waitForTimeout(600);
  const a1 = await ev(() => ({ x: T.pos().x, t: performance.now(), sp: T.h().stats.sp, state: T.h().combat.moveState, vx: T.h().player.body.velocity.x }));
  await page.keyboard.up('d'); await page.keyboard.up('Shift');
  const spd = ((a1.x - a0.x) / (a1.t - a0.t)) * 1000;
  const drain = ((a0.sp - a1.sp) / (a1.t - a0.t)) * 1000;
  C.check('달리기 속도 240', a1.state === 'sprint' && a1.vx === 240 && near(spd, 240, 15), `velocity ${a1.vx}, 측정 ${spd.toFixed(1)}px/s`);
  C.check('달리기 SP 소모 10/s', near(drain, 10, 1.5) && sp0 === 100, `${drain.toFixed(2)}/s`);
  // Shift 만 (이동 없음) → 소모 없음
  await ev(() => T.resetAll());
  await page.keyboard.down('Shift'); await page.waitForTimeout(400);
  const spShift = await ev(() => ({ sp: T.h().stats.sp, state: T.h().combat.moveState }));
  await page.keyboard.up('Shift');
  C.check('Shift 단독 = 달리기 아님, SP 소모 없음', spShift.sp === 100 && spShift.state === 'idle', JSON.stringify(spShift));

  // SP 회복: 게임 시간 기준으로 정밀 측정
  const regen = await ev(() => {
    const s = T.h().stats; s.sp = 50; s.spend(0.0001); // 지연 타이머 시작
    const out = [];
    let t = 0;
    for (let i = 0; i < 90; i++) { s.update(1 / 60); t += 1 / 60; out.push([t, s.sp]); }
    const firstUp = out.find(([, v], i) => i > 0 && v > out[i - 1][1]);
    const at15 = out[89][1];
    return { firstUp: firstUp ? firstUp[0] : null, at15 };
  });
  C.check('SP 회복 지연 0.5s 후 20/s', regen.firstUp && regen.firstUp > 0.49 && regen.firstUp < 0.52 && near(regen.at15, 50 - 0.0001 + 20 * 1.0, 0.4), `첫 회복 ${regen.firstUp?.toFixed(3)}s, 1.5s 시점 SP ${regen.at15.toFixed(2)}`);

  // 소진: SP 1 에서 달리기 → 0 → 걷기 속도, Shift 유지 중엔 회복돼도 달리기 재개 안 함
  await ev(() => { T.resetAll(); T.h().stats.sp = 1; });
  await placeAndAim(SPAWN.x - 300, SPAWN.y, 0);
  await page.keyboard.down('Shift'); await page.keyboard.down('d');
  await page.waitForTimeout(1200);
  const ex = await ev(() => ({ sp: T.h().stats.sp, state: T.h().combat.moveState, vx: T.h().player.body.velocity.x }));
  await page.keyboard.up('d'); await page.keyboard.up('Shift');
  C.check('SP 소진 시 걷기로 전환, Shift 유지 중 재개 없음', ex.state === 'walk' && ex.vx === 160 && ex.sp > 0, JSON.stringify(ex));

  // ================================================================ 대시
  // 열린 공간 찾기 (사방 120px 비어 있음)
  const open = await ev(([sx, sy]) => {
    for (let r = 0; r < 600; r += 16) {
      for (const [dx, dy] of [[r, 0], [-r, 0], [0, r], [0, -r]]) {
        const x = sx + dx, y = sy + dy;
        let ok = true;
        for (let i = 0; i < 16 && ok; i++) {
          const a = (i / 16) * Math.PI * 2;
          ok = T.clear(x, y, x + Math.cos(a) * 130, y + Math.sin(a) * 130);
        }
        if (ok && !T.h().targets.targets.some((t) => Math.hypot(t.feetX - x, t.feetY - y) < 160)) return { x, y };
      }
    }
    return null;
  }, [SPAWN.x, SPAWN.y]);
  C.check('대시 테스트용 열린 공간', !!open, JSON.stringify(open));

  const dashCase = async (keys, aimDeg) => {
    await ev(() => T.resetAll());
    await placeAndAim(open.x, open.y, aimDeg);
    await take();
    const p0 = await ev(() => T.pos());
    for (const k of keys) await page.keyboard.down(k);
    await ev(() => new Promise((r) => {
      // 이동키가 눌린 첫 프레임 이후 대시
      requestAnimationFrame(() => r());
    }));
    const pk = await ev(() => T.pos());
    await tap(page, ' ', 50);
    await page.waitForTimeout(300);
    const pAfterDash = await ev(() => ({ ...T.pos(), dist: T.h().combat.lastDashDistance, early: T.h().combat.lastDashEndedEarly, sp: T.h().stats.sp, inv: T.h().stats.invulnerable }));
    for (const k of keys) await page.keyboard.up(k);
    return { p0, pk, ...pAfterDash, ev: await take() };
  };
  let d = await dashCase([], 30);
  const dx = d.x - d.p0.x, dy = d.y - d.p0.y;
  C.check('정지 상태 대시 = 조준 방향 80px', near(d.dist, 80, 1e-6) && near(Math.hypot(dx, dy), 80, 0.01) && near(Math.atan2(dy, dx), Math.PI / 6, 0.02) && !d.early,
    `거리 ${Math.hypot(dx, dy).toFixed(3)}, 각도 ${(Math.atan2(dy, dx) * 180 / Math.PI).toFixed(2)}°`);
  C.check('대시 SP 20 소모, 종료 후 무적 해제', near(d.sp, 80, 0.01) && !d.inv, `SP ${d.sp}`);
  d = await dashCase(['s', 'd'], 180);
  C.check('대각선 이동 중 대시 = 이동 방향 80px', near(d.dist, 80, 1e-6) && d.ev.some((e) => e.name === 'dashStart'), `대시 거리 ${d.dist}`);
  d = await dashCase(['a'], 0);
  C.check('이동 방향 우선 (조준 0°, 이동 ←)', d.x < d.pk.x - 60, `x ${d.pk.x.toFixed(1)}→${d.x.toFixed(1)}`);

  // SP 부족
  await ev(() => T.resetAll());
  await placeAndAim(open.x, open.y, 0);
  await ev(() => { const s = T.h().stats; s.sp = 19.0001; s.spend(0.0001); }); // 회복 지연 시작 (0.5s 안에 시험)
  await take();
  await tap(page, ' '); await page.waitForTimeout(100);
  evs = await take();
  st = await ev(() => ({ sp: T.h().stats.sp }));
  C.check('SP 부족(19) 시 대시 불가', !evs.some((e) => e.name === 'dashStart') && st.sp >= 19 && st.sp < 20, `SP ${st.sp}`);
  // 길게 눌러도 1회
  await ev(() => T.resetAll());
  await placeAndAim(open.x, open.y, 0);
  await take();
  await page.keyboard.down(' '); await page.waitForTimeout(700); await page.keyboard.up(' ');
  await page.waitForTimeout(50);
  evs = await take();
  C.check('Space 0.7s 유지 = 대시 1회', evs.filter((e) => e.name === 'dashStart').length === 1);

  // 대시 중 사격/근접/재장전 금지
  await ev(() => { T.resetAll(); T.h().pistol.ammo = 5; });
  await placeAndAim(open.x, open.y, 0);
  await take();
  const duringDash = await ev(() => new Promise((res) => {
    const s = T.s(); const h = T.h();
    let n = 0;
    const tick = () => {
      if (h.combat.dashing) {
        h.input.firePending = true;
        h.input.keys.melee._justDown = true;
        h.input.keys.reload._justDown = true;
        n++;
      }
    };
    s.events.on('update', tick);
    h.input.keys.dash._justDown = true;
    setTimeout(() => { s.events.off('update', tick); res(n); }, 500);
  }));
  evs = await take();
  st = await ev(() => ({ ammo: T.h().pistol.ammo, reloading: T.h().pistol.reloading }));
  C.check('대시 중 사격·근접·재장전 입력 무시', duringDash > 0 && !evs.some((e) => ['fire', 'melee', 'reloadStart'].includes(e.name)) && st.ammo === 5 && !st.reloading, `대시 중 입력 ${duringDash}프레임`);

  // 벽으로 대시 → 조기 종료 + 무적 해제
  const wallSpot = await ev(([sx, sy]) => {
    const h = T.h();
    for (const r of h.obstacles.all()) {
      if (r.width < 20 || r.height < 10) continue;
      // 사각형 왼쪽 40px 지점에서 오른쪽으로
      const x = r.x - 40, y = r.y + r.height / 2;
      if (Math.hypot(x - sx, y - sy) > 900) continue;
      if (!T.clear(x - 60, y, x - 1, y)) continue;
      const free = !h.obstacles.all().some((o) => o !== r && x + 12 > o.x && x - 12 < o.x + o.width && y + 8 > o.y && y - 8 < o.y + o.height);
      if (free && !h.targets.targets.some((t) => Math.hypot(t.feetX - x, t.feetY - y) < 80)) return { x, y, wall: r.x };
    }
    return null;
  }, [SPAWN.x, SPAWN.y]);
  if (!wallSpot) C.check('벽 대시 (위치 없음 — 미검증)', false);
  else {
    await ev(() => T.resetAll());
    await placeAndAim(wallSpot.x, wallSpot.y, 0);
    await take();
    await tap(page, ' '); await page.waitForTimeout(350);
    const w = await ev(() => ({ ...T.pos(), dist: T.h().combat.lastDashDistance, early: T.h().combat.lastDashEndedEarly, inv: T.h().stats.invulnerable, dashing: T.h().combat.dashing }));
    const de = (await take()).filter((e) => e.name === 'dashStart' || e.name === 'dashEnd');
    C.check('벽으로 대시 → 통과 없음, 조기 종료, 무적 해제', w.early && !w.inv && !w.dashing && w.x + 10 <= wallSpot.wall + 0.5 && w.dist < 80,
      `이동 ${w.dist.toFixed(1)}px, 발 x ${w.x.toFixed(1)} (벽 x ${wallSpot.wall}), 대시 ${de.length >= 2 && de[1].frame - de[0].frame}프레임`);
  }
  // 맵 경계로 대시: 맵 가장자리는 벽 타일로 둘러싸여 있어 위의 벽 대시와 같은 경로로 처리된다.
  const border = await ev(() => T.h().obstacles.all().filter((r) => r.x <= 0 || r.y <= 0).length);
  C.check('맵 가장자리 = 벽 충돌체 (경계 대시는 벽 대시와 동일 처리)', border > 0, `가장자리 충돌체 ${border}개`);

  // ================================================================ 자동 공격 표적 / 무적
  await ev(() => T.resetAll());
  const turretSpot = await ev(() => {
    const t = T.target('turret');
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * Math.PI * 2;
      const x = t.feetX + Math.cos(a) * 160, y = t.feetY + Math.sin(a) * 160;
      if (T.clear(t.feetX, t.feetY, x, y) && T.clear(x - 14, y, x + 14, y)) return { x, y };
    }
    return null;
  });
  if (!turretSpot) C.check('자동 공격 표적 (위치 없음 — 미검증)', false);
  else {
    await placeAndAim(turretSpot.x, turretSpot.y, 0);
    await page.waitForTimeout(2200);
    const hp = await ev(() => T.h().stats.hp);
    C.check('자동 공격 표적: 사거리 내 발사, 피격 피해 10', hp < 100 && (100 - hp) % 10 === 0, `HP ${hp}`);
    // 무적: 무적 플래그 동안 탄이 통과(피해 0, 계속 진행)
    const inv = await ev(() => {
      const h = T.h();
      h.projectiles.clear();
      const hp0 = h.stats.hp;
      const p = h.player.sprite;
      h.stats.invulnerable = true;
      const pr = h.projectiles.spawn({ faction: 'enemy', ownerX: p.x - 100, ownerY: p.y, muzzleX: p.x - 100, muzzleY: p.y, angle: 0, speed: 260, maxRange: 520, damage: 10 });
      h.projectiles.update(0.5, h.hurtables);
      const passed = pr.alive && pr.x > p.x;
      h.stats.invulnerable = false;
      const hp1 = h.stats.hp;
      const pr2 = h.projectiles.spawn({ faction: 'enemy', ownerX: p.x - 100, ownerY: p.y, muzzleX: p.x - 100, muzzleY: p.y, angle: 0, speed: 260, maxRange: 520, damage: 10 });
      h.projectiles.update(0.5, h.hurtables);
      return { hp0, hp1, hp2: h.stats.hp, passed, hit2: !pr2.alive };
    });
    C.check('무적 중 적 탄 통과(피해 0), 무적 해제 후 피격 10', inv.passed && inv.hp1 === inv.hp0 && inv.hp2 === inv.hp0 - 10 && inv.hit2, JSON.stringify(inv));
    // 실제 대시 중 isHittable=false 확인
    const dashInv = await ev(() => new Promise((res) => {
      const s = T.s(); const h = T.h();
      const ph = h.hurtables.find((x) => x.faction === 'player');
      const seen = [];
      const f = () => seen.push([h.combat.dashing, ph.isHittable(), h.stats.invulnerable, +h.combat.dashElapsed.toFixed(4), +h.combat.dashTravelled.toFixed(1), window.__game.loop.delta.toFixed(1)]);
      s.events.on('postupdate', f);
      h.input.keys.dash._justDown = true;
      setTimeout(() => { s.events.off('postupdate', f); res(seen); }, 450);
    }));
    const dashingFrames = dashInv.filter(([d]) => d);
    C.check('실제 대시 동안 무적(피격 불가), 종료 후 피격 가능', dashingFrames.length > 0 && dashingFrames.every(([, hit]) => !hit) && dashInv[dashInv.length - 1][1] === true, `대시 ${dashingFrames.length}프레임, 대시 중 피격 가능 프레임 ${JSON.stringify(dashingFrames.filter((x) => x[1]))}`);
  }

  // ================================================================ 근접
  await ev(() => T.resetAll());
  const melee = await ev(() => {
    const h = T.h(); const c = h.combat;
    const t = T.target('infinite');
    const out = {};
    const at = (dist, angDeg, faceDeg) => {
      const a = (angDeg * Math.PI) / 180;
      h.player.body.reset(t.feetX - Math.cos(a) * dist, t.feetY - Math.sin(a) * dist);
      h.player.aimAngle = (faceDeg * Math.PI) / 180;
      c.meleeCooldown = 0;
      T.take();
      c.doMelee();
      const e = T.take().find((x) => x.name === 'melee');
      return e ? e.hits : -1;
    };
    // 표적 반지름 10 → 중심 거리 50 이하면 범위 40 에 닿음
    out.d30 = at(30, 0, 0);
    out.d49 = at(49, 0, 0);
    out.d52 = at(52, 0, 0);
    out.back = at(30, 0, 180);
    // 각도: 45° + 표적 반지름이 걸치는 각
    out.off40 = at(30, 0, 40);
    out.off70 = at(30, 0, 70);
    out.off90 = at(30, 0, 90);
    return out;
  });
  C.check('근접 사거리 40 (+표적 반지름 10): 30/49 적중, 52 빗나감', melee.d30 === 1 && melee.d49 === 1 && melee.d52 === 0, JSON.stringify(melee));
  C.check('근접 전방 90°: 40° 적중, 70°/90°/후방 빗나감', melee.off40 === 1 && melee.off70 === 0 && melee.off90 === 0 && melee.back === 0);
  const meleeDup = await ev(() => {
    const h = T.h(); const t = T.target('normal');
    const hp0 = t.hp;
    // 같은 표적을 목록에 두 번 넣어도 1회만 피해
    const list = h.hurtables;
    list.push(t);
    h.player.body.reset(t.feetX - 30, t.feetY);
    h.player.aimAngle = 0;
    h.combat.meleeCooldown = 0;
    h.combat.doMelee();
    list.pop();
    return hp0 - t.hp;
  });
  C.check('근접 같은 대상 중복 피해 없음 (10)', meleeDup === 10, `${meleeDup}`);
  const los = await ev(() => {
    const h = T.h();
    // 얇은 장애물 양쪽에 플레이어·가짜 대상을 두고 시야 차단 확인
    for (const r of h.obstacles.all()) {
      if (r.width > 30 || r.height > 30) continue;
      const y = r.y + r.height / 2;
      const px = r.x - 3, tx = r.x + r.width + 12;
      if (tx - px > 49) continue;
      const fake = {
        hurtId: 999999, faction: 'enemy', feetX: tx, feetY: y, bodyRadius: 10, hits: 0,
        isHittable: () => true, getHurtRect: (o) => o, applyDamage() { this.hits++; return { applied: 10, killed: false }; },
      };
      h.hurtables.push(fake);
      h.player.body.reset(px, y);
      h.player.aimAngle = 0;
      h.combat.meleeCooldown = 0;
      h.combat.doMelee();
      // 대조군: 장애물이 없는 위치로 같은 거리
      h.hurtables.pop();
      return { blocked: fake.hits === 0, dist: tx - px, rect: [r.x, r.y, r.width, r.height] };
    }
    return null;
  });
  C.check('근접 장애물 너머 타격 금지', los && los.blocked, JSON.stringify(los));

  // 쿨다운 1s (실제 입력)
  await ev(() => T.resetAll());
  const inf = await ev(() => ({ x: T.target('infinite').feetX, y: T.target('infinite').feetY }));
  await placeAndAim(inf.x - 28, inf.y, 0);
  await take();
  await tap(page, 'v'); await page.waitForTimeout(300); await tap(page, 'v'); await page.waitForTimeout(800); await tap(page, 'v');
  await page.waitForTimeout(50);
  evs = (await take()).filter((e) => e.name === 'melee');
  C.check('근접 쿨다운 1s (0.38s 후 재입력 무시, 1.2s 후 발동)', evs.length === 2 && evs[1].t - evs[0].t >= 990 && evs.every((e) => e.hits === 1), `발동 ${evs.length}회`);

  // 넉백 + 장애물 충돌
  await ev(() => T.resetAll());
  const kb = await ev(() => ({ x: T.target('knockback').feetX, y: T.target('knockback').feetY }));
  await placeAndAim(kb.x - 28, kb.y, 0);
  await tap(page, 'v'); await page.waitForTimeout(800);
  const kb1 = await ev(() => ({ x: T.target('knockback').feetX, y: T.target('knockback').feetY }));
  C.check('넉백 표적 밀려남 (+x)', kb1.x - kb.x > 20, `${(kb1.x - kb.x).toFixed(1)}px`);
  const kbWall = await ev(() => new Promise((res) => {
    const h = T.h(); const t = T.target('knockback');
    for (const r of h.obstacles.all()) {
      if (r.width < 20 || r.height < 12 || r.x < 200 || r.y < 200) continue;
      const x = r.x - 30, y = r.y + r.height - 6;
      const free = !h.obstacles.all().some((o) => o !== r && x + 30 > o.x && x - 30 < o.x + o.width && y + 10 > o.y && y - 16 < o.y + o.height);
      if (!free || Math.hypot(x - h.player.sprite.x, y - h.player.sprite.y) < 60) continue;
      t.body.reset(x, y - t.collider.height / 2);
      t.applyKnockback(1, 0, 600);
      setTimeout(() => {
        const b = t.body;
        res({ right: b.right, wall: r.x, overlap: b.right > r.x + 0.5 && b.bottom > r.y && b.top < r.y + r.height });
      }, 500);
      return;
    }
    res(null);
  }));
  C.check('넉백 표적 장애물 통과 없음', kbWall && !kbWall.overlap, JSON.stringify(kbWall));

  // ================================================================ 표적 파괴 / 리셋 / HUD / 개발자 모드
  await ev(() => T.resetAll());
  const destroy = await ev(() => {
    const t = T.target('normal');
    for (let i = 0; i < 6; i++) t.applyDamage(20);
    return { alive: t.alive, hp: t.hp, hittable: t.isHittable(), body: t.collider.body.enable };
  });
  C.check('일반 표적 HP 100 → 0 파괴 (피격·충돌 비활성)', !destroy.alive && destroy.hp === 0 && !destroy.hittable && !destroy.body, JSON.stringify(destroy));
  await tap(page, 'F8'); await page.waitForTimeout(50);
  let alive = await ev(() => T.target('normal').alive);
  C.check('개발자 모드 꺼짐: F8 표적 리셋 무시', !alive);
  await tap(page, 'Backquote'); await page.waitForTimeout(50);
  await tap(page, 'F8'); await page.waitForTimeout(50);
  alive = await ev(() => ({ a: T.target('normal').alive, hp: T.target('normal').hp }));
  C.check('개발자 모드: F8 표적 리셋 (HP 100)', alive.a && alive.hp === 100);

  // HUD 일치
  await ev(() => { T.h().stats.hp = 73; T.h().stats.sp = 41; T.h().pistol.ammo = 7; });
  await frames(page, 2);
  const hud = await ev(() => { const r = window.__game.registry.get('hudState'); const h = T.h(); return { hp: r.hp, sp: r.sp, ammo: r.ammo, mag: r.magazineSize, inf: r.infiniteReserve, realHp: h.stats.hp, realSp: h.stats.sp, realAmmo: h.pistol.ammo }; });
  C.check('HUD 값 = 실제 상태 (HP/SP/탄창/∞)', hud.hp === hud.realHp && hud.hp === 73 && hud.sp === hud.realSp && hud.ammo === hud.realAmmo && hud.ammo === 7 && hud.mag === 12 && hud.inf === true, JSON.stringify(hud));
  const hudText = await ev(() => {
    const ui = window.__game.scene.getScene('UIScene');
    return ui.children.list.filter((o) => o.type === 'Text' && o.visible).map((o) => o.text).join(' | ');
  });
  C.check('HUD 텍스트에 탄창 7 / ∞ 표시', /7\s*\/\s*∞/.test(hudText), hudText.slice(0, 160));

  // 개발자 토글 (현재 dev on)
  const dbg = () => ev(() => { const d = window.__game.registry.get('debugState'); return { dev: d.devMode, hb: d.hitboxVisible, vfx: d.vfxEnabled, shake: d.shakeEnabled, inf: d.infiniteStamina, zoom: T.h().camera.requestedZoom }; });
  let d0 = await dbg();
  for (const k of ['F2', 'F3', 'F4', 'F6', 'Equal']) await tap(page, k);
  let d1 = await dbg();
  C.check('개발자 모드: F2/F3/F4/F6/= 동작', d1.hb !== d0.hb && d1.vfx !== d0.vfx && d1.shake !== d0.shake && d1.inf !== d0.inf && d1.zoom > d0.zoom, `${JSON.stringify(d0)} → ${JSON.stringify(d1)}`);
  const infSp = await ev(() => { const s = T.h().stats; s.sp = 100; return s.spend(20) && s.sp; });
  C.check('무한 스태미나: 소모 없음', infSp === 100, `${infSp}`);
  for (const k of ['F2', 'F3', 'F4', 'F6']) await tap(page, k);
  await tap(page, 'Backquote');
  d0 = await dbg();
  C.check('개발자 모드 끄면 줌 기본값 복귀', !d0.dev && d0.zoom === 2, JSON.stringify(d0));
  for (const k of ['F2', 'F3', 'F4', 'F6', 'Equal', 'Minus']) await tap(page, k);
  await page.mouse.wheel(0, -300); await page.waitForTimeout(100);
  d1 = await dbg();
  C.check('개발자 모드 꺼짐: 토글·줌·휠 무시', JSON.stringify(d0) === JSON.stringify(d1), JSON.stringify(d1));
  const showHb = await ev(() => window.__game.registry.get('debugState').showHitbox);
  C.check('개발자 모드 꺼짐: 히트박스 표시 안 됨', showHb === false);

  // ================================================================ 일시정지 / 포커스
  await ev(() => T.resetAll());
  await placeAndAim(open.x, open.y, 0);
  await ev(() => { T.h().pistol.ammo = 5; });
  await tap(page, 'r'); await page.waitForTimeout(300);
  await page.keyboard.down('d');
  await tap(page, 'Escape');
  const paused = await ev(() => window.__game.scene.isPaused('GameScene'));
  const pr0 = await ev(() => T.h().pistol.reloadProgress);
  await fireOnce(); await tap(page, ' ');
  await page.waitForTimeout(1500);
  await page.keyboard.up('d');
  const pr1 = await ev(() => T.h().pistol.reloadProgress);
  const posP = await ev(() => T.pos());
  await take();
  await tap(page, 'Escape');
  await page.waitForTimeout(300);
  const posR = await ev(() => T.pos());
  evs = await take();
  C.check('ESC 일시정지: 게임 정지, 재장전 시간 누적 없음', paused && near(pr0, pr1, 1e-9), `진행 ${pr0.toFixed(3)} → ${pr1.toFixed(3)}`);
  C.check('일시정지 중 입력(클릭·대시·이동키 유지 후 해제)이 재개 후 발동하지 않음', !evs.some((e) => ['fire', 'dashStart'].includes(e.name)) && near(posP.x, posR.x, 0.01), `x ${posP.x.toFixed(1)} → ${posR.x.toFixed(1)}`);
  // 재개 후 재장전 이어서 완료
  await page.waitForTimeout(1200);
  C.check('재개 후 재장전 이어서 완료', await ev(() => T.h().pistol.ammo === 12));

  // 포커스 상실 → 자동 일시정지, 누르고 있던 키 해제
  await page.keyboard.down('d');
  await page.waitForTimeout(100);
  await ev(() => window.dispatchEvent(new Event('blur')));
  await page.waitForTimeout(100);
  const blurPaused = await ev(() => ({ paused: window.__game.scene.isPaused('GameScene'), d: T.h().input.keys.right.isDown }));
  await page.keyboard.up('d');
  await ev(() => window.dispatchEvent(new Event('focus')));
  await page.waitForTimeout(200);
  const stillPaused = await ev(() => window.__game.scene.isPaused('GameScene'));
  await tap(page, 'Escape'); await page.waitForTimeout(200);
  const afterBlur = await ev(() => ({ vx: T.h().player.body.velocity.x, d: T.h().input.keys.right.isDown }));
  C.check('포커스 상실 → 자동 일시정지, 키 상태 초기화', blurPaused.paused && !blurPaused.d, JSON.stringify(blurPaused));
  C.check('포커스 복귀 시 자동 재개 안 함, ESC 재개 후 키 끼임 없음', stillPaused && afterBlur.vx === 0 && !afterBlur.d, JSON.stringify(afterBlur));

  // ================================================================ 실패 상태 / F7 복구
  await ev(() => { T.resetAll(); T.h().stats.damage(1000); });
  await frames(page, 2);
  await take();
  await page.keyboard.down('d'); await page.waitForTimeout(200);
  await fireOnce(); await tap(page, ' '); await tap(page, 'v');
  await page.keyboard.up('d');
  const fail = await ev(() => ({ hp: T.h().stats.hp, dead: T.h().stats.dead, vx: T.h().player.body.velocity.x, state: T.h().combat.moveState, hud: window.__game.registry.get('hudState').failed }));
  evs = await take();
  C.check('HP 0 → 테스트 실패 상태 (이동·행동 정지, HUD 표시)', fail.dead && fail.vx === 0 && fail.state === 'failed' && fail.hud && !evs.some((e) => ['fire', 'dashStart', 'melee'].includes(e.name)), JSON.stringify(fail));
  // v0.0.3: 실패 상태 F7 = 전체 장면 재시작 (몬스터 포함 초기화)
  await tap(page, 'F7');
  await page.waitForFunction(() => window.__game.scene.isActive('GameScene') && T.h().stats.hp === 100);
  await page.waitForTimeout(100);
  const rec = await ev(() => ({ hp: T.h().stats.hp, sp: T.h().stats.sp, ammo: T.h().pistol.ammo, dead: T.h().stats.dead, hud: window.__game.registry.get('hudState').failed }));
  C.check('F7 (개발자 모드 아님) 로 실패 상태 복구', !rec.dead && rec.hp === 100 && rec.sp === 100 && rec.ammo === 12 && !rec.hud, JSON.stringify(rec));
  await ev(() => { T.instrument(); T.resetAll(); });

  // ================================================================ 누적(누수) 검사
  const counts = () => ev(() => {
    const g = window.__game; const s = T.s(); const h = T.h();
    const ui = g.scene.getScene('UIScene');
    const ln = (ee) => ee.eventNames().reduce((n, k) => n + ee.listenerCount(k), 0);
    return {
      // 연출 풀(잔상·탄피·숫자·PixelFX·투사체)은 상한까지 필요 시 생성되므로 프레임 타이밍에 따라 크기가 다를 수 있다 → 제외하고 비교
      children: s.children.length - h.feedback.afterimages.pool.items.length - h.feedback.casings.pool.items.length - h.feedback.numbers.pool.items.length - h.feedback.vfx.totalSprites - h.projectiles.spriteCount,
      uiChildren: ui.children.length,
      rawChildren: s.children.length,
      casingPool: h.feedback.casings.pool.items.length, ghostPool: h.feedback.afterimages.pool.items.length, numberPool: h.feedback.numbers.pool.items.length,
      projSprites: h.projectiles.spriteCount, vfxSprites: h.feedback.vfx.totalSprites,
      projActive: h.projectiles.count(), vfxActive: h.feedback.vfx.activeCount,
      gameEvents: ln(g.events), sceneEvents: ln(s.events), inputEvents: ln(s.input), worldEvents: ln(s.physics.world),
      kbKeys: s.input.keyboard.keys.filter(Boolean).length, textures: g.textures.getTextureKeys().length, anims: g.anims.anims.size,
      tweens: s.tweens.getTweens().length, timers: s.time.getAllEvents ? s.time.getAllEvents().length : -1,
    };
  });
  await tap(page, 'Backquote'); // dev on
  await ev(() => T.resetAll());
  await placeAndAim(SPAWN.x, SPAWN.y, 0);
  await page.waitForTimeout(500);
  const c0 = await counts();
  // 대량 발사·대시·근접·리셋
  await ev(() => { T.h().stats.infiniteStamina = true; });
  for (let i = 0; i < 40; i++) {
    await ev(() => { T.h().pistol.ammo = 12; });
    await fireOnce(10); await page.waitForTimeout(260);
    if (i % 5 === 0) await tap(page, ' ');
    if (i % 7 === 0) await tap(page, 'v');
    if (i % 10 === 0) await tap(page, 'F8');
  }
  await page.waitForTimeout(2000);
  const c1 = await counts();
  console.log('  counts before', JSON.stringify(c0));
  console.log('  counts after ', JSON.stringify(c1));
  C.check('40발·대시·근접·리셋 후 활성 투사체/VFX 0, 스프라이트 풀 상한 이내', c1.projActive === 0 && c1.vfxActive === 0 && c1.projSprites <= 64 + 8 && c1.vfxSprites <= 48, `투사체 풀 ${c1.projSprites}, VFX 풀 ${c1.vfxSprites}`);
  C.check('리스너 수 증가 없음 (게임·씬·입력·물리)', c1.gameEvents === c0.gameEvents && c1.sceneEvents === c0.sceneEvents && c1.inputEvents === c0.inputEvents && c1.worldEvents === c0.worldEvents);
  C.check('연출 풀 크기 상한 이내 (탄피 ≤24, 잔상 ≤12, 숫자 ≤24)', c1.casingPool <= 24 && c1.ghostPool <= 12 && c1.numberPool <= 24, `탄피 ${c1.casingPool}, 잔상 ${c1.ghostPool}, 숫자 ${c1.numberPool}`);
  const filled = await ev(() => T.fillPools());
  C.check('연출 풀을 80회씩 요청해도 상한에서 멈춤 (탄피 24, 잔상 12, 숫자 24, PixelFX 48)', filled.casing === 24 && filled.ghost === 12 && filled.number === 24 && filled.vfx === 48, JSON.stringify(filled));
  C.check('리셋 후 연출 정리 (캐싱·잔상·숫자는 수명 후 0)', await ev(() => T.h().feedback.casings.active === 0 && T.h().feedback.afterimages.active === 0 && T.h().feedback.numbers.active === 0));

  // 씬 재시작 5회
  let r0 = null;
  for (let i = 0; i < 5; i++) {
    await tap(page, 'F9');
    await page.waitForFunction(() => window.__game.scene.isActive('GameScene'));
    await page.waitForTimeout(400);
    await ev(() => { T.instrument(); T.resetAll(); });
    await placeAndAim(SPAWN.x, SPAWN.y, 0);
    await fireOnce(); await page.waitForTimeout(300); await tap(page, ' '); await page.waitForTimeout(800);
    await ev(() => T.fillPools()); // 풀을 상한까지 채운 상태로 비교 → 이전 씬의 풀 객체가 남으면 rawChildren 이 늘어난다
    await page.waitForTimeout(50);
    const c = await counts();
    if (i === 0) r0 = c;
    if (i === 4) {
      console.log('  restart #1', JSON.stringify(r0));
      console.log('  restart #5', JSON.stringify(c));
      const keys = ['children', 'rawChildren', 'casingPool', 'ghostPool', 'numberPool', 'vfxSprites', 'uiChildren', 'gameEvents', 'sceneEvents', 'inputEvents', 'worldEvents', 'kbKeys', 'textures', 'anims', 'projSprites'];
      const diff = keys.filter((k) => c[k] !== r0[k]);
      C.check('씬 재시작 5회: 오브젝트·리스너·키·텍스처·애니메이션 수 동일', diff.length === 0, diff.map((k) => `${k} ${r0[k]}→${c[k]}`).join(', '));
    }
  }
  const restartState = await ev(() => ({ dev: window.__game.registry.get('debugState').devMode, hp: T.h().stats.hp }));
  C.check('재시작 후 정상 동작', restartState.hp === 100, JSON.stringify(restartState));

  // ================================================================ 리사이즈
  for (const vp of [{ width: 800, height: 600 }, { width: 1920, height: 1080 }, { width: 1280, height: 720 }]) {
    await page.setViewportSize(vp);
    await page.waitForTimeout(400);
    const cam = await ev(() => { const c = T.s().cameras.main; return { w: c.width, h: c.height }; });
    await placeAndAim(SPAWN.x, SPAWN.y, 0);
    await take(); await fireOnce(); await page.waitForTimeout(300);
    const f = (await take()).find((e) => e.name === 'fire');
    const aim = await ev(() => T.h().player.aimAngle);
    C.check(`리사이즈 ${vp.width}x${vp.height}: 카메라 크기·조준 사격 정상`, cam.w === vp.width && cam.h === vp.height && f && Math.abs(aim) < 0.05, `${cam.w}x${cam.h}, 조준 ${(aim * 180 / Math.PI).toFixed(2)}°`);
  }

  // ================================================================ FPS
  await tap(page, 'Backquote');
  await ev(() => { T.resetAll(); });
  const turretT = await ev(() => ({ x: T.target('turret').feetX, y: T.target('turret').feetY }));
  const fpsRun = async (label, withCombat) => {
    await placeAndAim(withCombat ? turretT.x + 200 : SPAWN.x, withCombat ? turretT.y + 40 : SPAWN.y, 180);
    const samples = [];
    const t0 = Date.now();
    while (Date.now() - t0 < 5000) {
      if (withCombat) { await ev(() => { T.h().pistol.ammo = 12; }); await fireOnce(10); }
      await page.waitForTimeout(250);
      samples.push(await ev(() => window.__game.loop.actualFps));
    }
    const frameTimes = await ev(() => new Promise((res) => {
      const out = []; let last = performance.now();
      const g = window.__game;
      const f = () => { const n = performance.now(); out.push(n - last); last = n; };
      g.events.on('postrender', f);
      setTimeout(() => { g.events.off('postrender', f); res(out); }, 2000);
    }));
    frameTimes.sort((a, b) => a - b);
    const avg = samples.reduce((a, b) => a + b, 0) / samples.length;
    const p99 = frameTimes[Math.floor(frameTimes.length * 0.99)];
    console.log(`  FPS[${label}] 평균 ${avg.toFixed(1)}, 최소 ${Math.min(...samples).toFixed(1)}, 프레임 시간 p99 ${p99.toFixed(1)}ms, 최대 ${frameTimes[frameTimes.length - 1].toFixed(1)}ms`);
    return avg;
  };
  await ev(() => { T.h().stats.infiniteStamina = true; T.s().resetPlayer(); });
  const fpsIdle = await fpsRun('대기', false);
  const fpsCombat = await fpsRun('전투(연속 사격+포탑)', true);
  C.check('FPS 측정 (헤드리스 환경 참고치)', fpsIdle > 0 && fpsCombat > 0, `대기 ${fpsIdle.toFixed(1)} / 전투 ${fpsCombat.toFixed(1)}`);

  C.check('콘솔 오류·경고 없음', errors.length === 0, errors.slice(0, 5).join(' / '));
  const ok = C.summary();
  await browser.close();
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
