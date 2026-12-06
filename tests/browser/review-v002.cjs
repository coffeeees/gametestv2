// v0.0.2 Codex 검수 지적 4건 회귀 테스트 (커밋 994dd2a 에서 재현된 조건)
// 사용: npm run dev 실행 후  node tests/browser/review-v002.cjs [URL]
const { openGame, tap, frames, Checker } = require('./helpers.cjs');

const URL = process.argv[2] || 'http://localhost:5173/';

(async () => {
  const { browser, page, errors } = await openGame(URL);
  const C = new Checker();
  const ev = (fn, arg) => page.evaluate(fn, arg);

  await ev(() => {
    const T = (window.T = {});
    T.s = () => window.__game.scene.getScene('GameScene');
    T.h = () => T.s().getTestHandles();
    T.resetAll = () => {
      T.s().resetPlayer();
      T.s().resetTargets();
      T.h().camera.shakeEnabled = false;
      T.h().monsters.clear(); // v0.0.3: 몬스터 간섭 배제
    };
    /** 정적 표적을 발 위치 (x,y) 로 옮긴다 (테스트 전용) */
    T.moveTarget = (t, x, y) => {
      t.collider.setPosition(x, y - t.collider.height / 2);
      t.collider.body.updateFromGameObject();
      t.update(0);
    };
    /** 투사체를 직접 발사하고 끝날 때까지 진행 */
    T.shoot = (x, y, angle, dt = 1 / 60) => {
      const h = T.h();
      const out = { wall: null, target: null };
      const fb = h.feedback;
      const ow = fb.onHitWall, ot = fb.onHitTarget;
      fb.onHitWall = (p, hx, hy) => { out.wall = { x: hx, y: hy }; };
      fb.onHitTarget = (p, tg, hx, hy, applied) => { out.target = { id: tg.hurtId, x: hx, y: hy, applied }; };
      const p = h.projectiles.spawn({ faction: 'player', ownerX: x, ownerY: y, muzzleX: x, muzzleY: y, angle, speed: 800, maxRange: 640, damage: 20 });
      for (let i = 0; i < 200 && p && p.alive; i++) h.projectiles.update(dt, h.hurtables);
      fb.onHitWall = ow; fb.onHitTarget = ot;
      return out;
    };
  });
  await ev(() => T.resetAll());

  // ================================================================ 1. 나무 뒤 표적 피격 [P2]
  // 나무 발판 (873,1136,14×10), 표적 발 (880,1135), 투사체 시작 (880,1236) 에서 위로
  const tree = await ev(() => T.h().obstacles.all().find((r) => r.x === 873 && r.y === 1136 && r.width === 14 && r.height === 10) || null);
  C.check('재현 조건: 나무 발판 (873,1136,14×10) 존재', !!tree, JSON.stringify(tree));
  for (const dt of [1 / 60, 0.05, 0.5]) {
    const r1 = await ev((dt) => {
      const t = T.h().targets.targets.find((x) => x.kind === 'normal');
      T.s().resetTargets();
      T.moveTarget(t, 880, 1135);
      const hp0 = t.hp;
      const res = T.shoot(880, 1236, -Math.PI / 2, dt);
      return { dmg: hp0 - t.hp, ...res };
    }, dt);
    C.check(`나무 뒤 표적: 아래에서 위로 쏘면 나무에 막힘 (dt ${dt.toFixed(3)})`, r1.dmg === 0 && r1.wall && !r1.target, JSON.stringify(r1));
  }
  // 대조군: 같은 표적을 나무 반대편(북쪽)에서 쏘면 적중
  const r1b = await ev(() => {
    const t = T.h().targets.targets.find((x) => x.kind === 'normal');
    T.s().resetTargets();
    T.moveTarget(t, 880, 1135);
    const hp0 = t.hp;
    const res = T.shoot(880, 1000, Math.PI / 2);
    return { dmg: hp0 - t.hp, ...res };
  });
  C.check('대조군: 나무 앞(북쪽)에서 쏘면 표적 적중 20', r1b.dmg === 20 && r1b.target, JSON.stringify(r1b));
  // 대조군: 나무 옆을 수평으로 지나는 탄은 표적 적중 (차폐 없음)
  const r1c = await ev(() => {
    const t = T.h().targets.targets.find((x) => x.kind === 'normal');
    T.s().resetTargets();
    T.moveTarget(t, 880, 1135);
    const hp0 = t.hp;
    const res = T.shoot(780, 1135, 0);
    return { dmg: hp0 - t.hp, ...res };
  });
  C.check('대조군: 수평으로 쏘면 표적 적중 20', r1c.dmg === 20 && r1c.target, JSON.stringify(r1c));
  // 적 탄 → 나무 뒤 플레이어도 같은 규칙
  const r1d = await ev(() => {
    const h = T.h();
    T.resetAll();
    h.player.body.reset(880, 1135);
    const hp0 = h.stats.hp;
    const p = h.projectiles.spawn({ faction: 'enemy', ownerX: 880, ownerY: 1236, muzzleX: 880, muzzleY: 1236, angle: -Math.PI / 2, speed: 260, maxRange: 520, damage: 10 });
    for (let i = 0; i < 200 && p.alive; i++) h.projectiles.update(1 / 60, h.hurtables);
    return { dmg: hp0 - h.stats.hp };
  });
  C.check('나무 뒤 플레이어: 적 탄도 나무에 막힘', r1d.dmg === 0, JSON.stringify(r1d));
  await ev(() => T.resetAll());

  // ================================================================ 2. 벽에 비스듬히 대시 → 무적 연장 [P2]
  const dashRun = async (x, y, keys) => {
    await ev(() => T.resetAll());
    await ev(([x, y]) => { T.h().player.body.reset(x, y); T.h().camera.snapToTarget(); }, [x, y]);
    await frames(page, 3);
    await ev(() => {
      const s = T.s(); const h = T.h();
      window.__dlog = [];
      if (window.__dhook) s.events.off('postupdate', window.__dhook);
      window.__dhook = () => window.__dlog.push({ dt: window.__game.loop.delta / 1000, inv: h.stats.invulnerable, dashing: h.combat.dashing });
      s.events.on('postupdate', window.__dhook);
      // 물리 시간 기준 무적 시간: 무적인 상태로 시작한 물리 스텝 수 (렌더 프레임 하나에 스텝이 2번 돌 수 있어 렌더 dt 합은 흔들린다)
      window.__invSteps = 0;
      if (window.__shook) s.physics.world.off('worldstep', window.__shook);
      window.__shook = () => { if (h.stats.invulnerable) window.__invSteps++; };
      s.physics.world.on('worldstep', window.__shook);
    });
    for (const k of keys) await page.keyboard.down(k);
    await page.waitForTimeout(40);
    await tap(page, ' ');
    await page.waitForTimeout(500);
    for (const k of keys) await page.keyboard.up(k);
    return ev(() => {
      T.s().events.off('postupdate', window.__dhook);
      window.__dhook = null;
      T.s().physics.world.off('worldstep', window.__shook);
      window.__shook = null;
      const log = window.__dlog;
      let inv = 0, frames = 0, started = false;
      for (const f of log) {
        if (f.inv) { started = true; inv += f.dt; frames++; } else if (started) break;
      }
      const c = T.h().combat;
      return { invSec: inv, invFrames: frames, invPhysSec: window.__invSteps / T.s().physics.world.fps, early: c.lastDashEndedEarly, dist: c.lastDashDistance, x: T.h().player.sprite.x, y: T.h().player.sprite.y };
    });
  };
  const r2 = await dashRun(2006, 1040, ['d', 's']);
  C.check('벽에 비스듬히 대시 (2006,1040 D+S): 조기 종료', r2.early === true, JSON.stringify(r2));
  C.check('벽에 비스듬히 대시: 무적 0.2초 이하', r2.invSec <= 0.2 + 1e-6, `무적 ${r2.invSec.toFixed(4)}s (${r2.invFrames}프레임)`);
  // 반대쪽 벽 / 위쪽 벽 방향도
  const r2b = await ev(() => {
    // 왼쪽 외곽 벽 옆 빈 곳
    const h = T.h();
    const rects = h.obstacles.all();
    for (let y = 300; y < 1800; y += 8) {
      const x = 42;
      const blocked = rects.some((o) => x + 10 + 40 > o.x && x - 10 < o.x + o.width && y + 60 > o.y && y - 60 < o.y + o.height && o.x > 33);
      if (!blocked && rects.some((o) => o.x === 0 && o.y <= y - 60 && o.y + o.height >= y + 60)) return { x, y };
    }
    return null;
  });
  if (r2b) {
    const r = await dashRun(r2b.x, r2b.y, ['a', 'w']);
    C.check('왼쪽 벽에 비스듬히 대시 (A+W): 조기 종료, 무적 0.2초 이하', r.early && r.invSec <= 0.2 + 1e-6, JSON.stringify(r));
  } else C.check('왼쪽 벽 비스듬한 대시 (위치 없음 — 미검증)', false);
  // 열린 곳 대시는 그대로 80px, 무적 0.2초
  const open = await ev(() => {
    const h = T.h(); const sp = h.player.sprite;
    T.resetAll();
    for (let r = 0; r < 600; r += 16) for (const [dx, dy] of [[r, 0], [-r, 0], [0, r], [0, -r]]) {
      const x = 1040 + dx, y = 1408 + dy;
      let ok = true;
      for (let i = 0; i < 16 && ok; i++) { const a = (i / 16) * Math.PI * 2; ok = !h.obstacles.raycast(x, y, x + Math.cos(a) * 130, y + Math.sin(a) * 130, 12); }
      if (ok && !h.targets.targets.some((t) => Math.hypot(t.feetX - x, t.feetY - y) < 160)) return { x, y };
    }
    return null;
  });
  for (const keys of [['d', 's'], ['d'], ['a', 'w']]) {
    const r = await dashRun(open.x, open.y, keys);
    C.check(`열린 곳 대시 (${keys.join('+')}): 80px, 조기 종료 없음, 무적 약 0.2초`, Math.abs(r.dist - 80) < 1e-6 && !r.early && r.invSec <= 0.2 + 1e-6 && r.invPhysSec >= 0.18 && r.invPhysSec <= 0.2 + 1 / 60 + 1e-6, JSON.stringify(r));
    // invPhysSec: 렌더 프레임 하나에 물리 스텝이 2번 돈 경우, 대시 종료는 그 프레임 lateUpdate 에서 판정되므로 무적 스텝이 1개 더 셀 수 있다 (+1스텝 허용)
  }
  // 벽을 따라 평행하게 미끄러지는 대시는 (벽 쪽 성분이 없으므로) 막힘 아님
  const r2c = await dashRun(2006, 1040, ['s']);
  C.check('오른쪽 벽에 붙어 아래로 대시 (벽과 평행): 정상 80px', Math.abs(r2c.dist - 80) < 1e-6 && !r2c.early, JSON.stringify(r2c));

  // ================================================================ 3. 재장전 완료 직전 V [P2]
  const r3 = await ev(() => {
    const h = T.h(); const c = h.combat; const p = h.pistol;
    T.resetAll();
    h.player.body.reset(1040, 1408);
    p.ammo = 5;
    p.startReload();
    p.reloadElapsed = 1.19;
    c.meleeCooldown = 0;
    c.lastMelee = null;
    h.input.keys.melee._justDown = true;
    c.afterPhysics(0.02);
    return { ammo: p.ammo, reloading: p.reloading, melee: !!c.lastMelee };
  });
  C.check('재장전 경과 1.19s + V + afterPhysics(0.02): 재장전 취소·근접·잔탄 5', r3.ammo === 5 && !r3.reloading && r3.melee, JSON.stringify(r3));
  const r3b = await ev(() => {
    // 대조군: V 없이 같은 조건이면 재장전 완료 (12)
    const h = T.h(); const p = h.pistol;
    T.resetAll();
    p.ammo = 5; p.startReload(); p.reloadElapsed = 1.19;
    h.combat.afterPhysics(0.02);
    return { ammo: p.ammo, reloading: p.reloading };
  });
  C.check('대조군: V 없으면 같은 프레임에 재장전 완료 (12)', r3b.ammo === 12 && !r3b.reloading, JSON.stringify(r3b));
  const r3c = await ev(() => {
    // V 가 쿨다운 중이면 근접이 안 나가므로 재장전도 취소되지 않음
    const h = T.h(); const p = h.pistol; const c = h.combat;
    T.resetAll();
    p.ammo = 5; p.startReload(); p.reloadElapsed = 1.19;
    c.meleeCooldown = 0.5; c.lastMelee = null;
    h.input.keys.melee._justDown = true;
    c.afterPhysics(0.02);
    return { ammo: p.ammo, melee: !!c.lastMelee };
  });
  C.check('대조군: 근접 쿨다운 중 V 는 재장전을 취소하지 않음 (12)', r3c.ammo === 12 && !r3c.melee, JSON.stringify(r3c));
  await ev(() => T.resetAll());

  // ================================================================ 4. 근접 부채꼴 모서리 [P3]
  const fan = await ev(() => {
    const h = T.h(); const c = h.combat;
    const ox = 1040, oy = 1408;
    const at = (dist, deg) => {
      const a = (deg * Math.PI) / 180;
      const fake = {
        hurtId: 987654, faction: 'enemy', feetX: ox + Math.cos(a) * dist, feetY: oy + Math.sin(a) * dist, bodyRadius: 10, hits: 0,
        isHittable: () => true, getHurtRect: (o) => o, applyDamage() { this.hits++; return { applied: 10, killed: false }; },
      };
      const saved = h.hurtables.splice(0, h.hurtables.length, fake);
      h.player.body.reset(ox, oy);
      h.player.aimAngle = 0;
      c.meleeCooldown = 0;
      c.doMelee();
      h.hurtables.splice(0, h.hurtables.length, ...saved);
      return fake.hits;
    };
    // 45° 경계선(길이 40)에서 원 중심까지 최단 거리 = 10 ± 0.1 이 되는 위치
    const edge = (dPerp) => { const d = 30; return [d, 45 + (Math.asin(dPerp / d) * 180) / Math.PI]; };
    // 호(거리 40)의 바깥: 각도 0 에서 중심 거리 50 ± 0.1
    // 모서리(40, 45°)에서 거리 10 ± 0.1 인 점: 모서리 바깥 방향
    const cornerX = 40 * Math.cos(Math.PI / 4), cornerY = 40 * Math.sin(Math.PI / 4);
    const corner = (k) => { const x = cornerX + Math.cos(Math.PI / 4 + 0.6) * k, y = cornerY + Math.sin(Math.PI / 4 + 0.6) * k; return [Math.hypot(x, y), (Math.atan2(y, x) * 180) / Math.PI]; };
    return {
      codex_49_56: at(49, 56),
      edgeIn: at(...edge(9.9)), edgeOut: at(...edge(10.1)),
      arcIn: at(49.9, 0), arcOut: at(50.1, 0),
      cornerIn: at(...corner(9.9)), cornerOut: at(...corner(10.1)),
      inside: at(20, 30), back: at(20, 180), overlapOrigin: at(5, 170),
    };
  });
  C.check('근접 모서리: 거리 49·각도 56° (실제 범위와 겹치지 않음) 빗나감', fan.codex_49_56 === 0, JSON.stringify(fan));
  C.check('근접 경계선(45°) 최단 거리 9.9 적중 / 10.1 빗나감', fan.edgeIn === 1 && fan.edgeOut === 0);
  C.check('근접 호(40) 최단 거리 9.9 적중 / 10.1 빗나감', fan.arcIn === 1 && fan.arcOut === 0);
  C.check('근접 모서리 점 최단 거리 9.9 적중 / 10.1 빗나감', fan.cornerIn === 1 && fan.cornerOut === 0);
  C.check('근접 내부 적중, 후방 빗나감, 원점과 겹치면 적중', fan.inside === 1 && fan.back === 0 && fan.overlapOrigin === 1);

  C.check('콘솔 오류·경고 없음', errors.length === 0, errors.slice(0, 5).join(' / '));
  const ok = C.summary();
  await browser.close();
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
