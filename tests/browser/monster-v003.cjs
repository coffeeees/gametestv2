// v0.0.3 몬스터(변이체) 검증: 생성·배회·탐지·추적·추적 포기·길찾기·충돌·공격 판정·피격·사망·플레이어 사망/재시작·개발 기능·누수
// 사용: npm run dev 실행 후  node tests/browser/monster-v003.cjs [URL]
// 실제 게임 루프(실시간)로 AI 를 돌리고, 경계값 판정(부채꼴·무적·벽 차단)은 공격 판정 함수를 직접 호출해 검사한다.
const { openGame, tap, frames, worldToScreen, Checker } = require('./helpers.cjs');

const URL = process.argv[2] || 'http://localhost:5173/';
const TS = 32;
const tc = (t) => t * TS + TS / 2; // 타일 중심 (월드 px)

(async () => {
  const { browser, page, errors } = await openGame(URL);
  const C = new Checker();
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const until = (fn, arg, timeout = 8000) => page.waitForFunction(fn, arg, { timeout, polling: 16 }).then(() => true, () => false);

  // ---------------------------------------------------------------- 페이지 내 헬퍼
  const install = () => ev(() => {
    const T = (window.T = window.T || {});
    T.tc = (t) => t * 32 + 16;
    /** 발 위치 기준 몬스터 바디 사각형 (body.reset 직후에는 body.x/y 가 다음 물리 스텝 전까지 오프셋 미반영) */
    T.mBody = (m) => ({ x: m.feetX - 8, y: m.feetY - 10, width: 16, height: 10 });
    T.s = () => window.__game.scene.getScene('GameScene');
    T.h = () => T.s().getTestHandles();
    T.fbLog = [];
    T.instrument = () => {
      const fb = T.h().feedback;
      if (fb.__mon) return;
      fb.__mon = true;
      for (const name of ['monsterWindup', 'monsterStrike', 'monsterDeath']) {
        const orig = fb[name].bind(fb);
        fb[name] = (...a) => { T.fbLog.push({ name, id: a[0].hurtId, hit: a[1], applied: a[2], t: performance.now() }); return orig(...a); };
      }
    };
    T.take = () => { const l = T.fbLog; T.fbLog = []; return l; };
    T.setup = () => {
      const s = T.s(); const h = T.h();
      s.resetPlayer();
      s.resetTargets();
      h.monsters.clear();
      h.debug.aiEnabled = true;
      h.debug.godMode = false;
      h.stats.godMode = false;
      h.camera.shakeEnabled = false;
      h.camera.stopShake();
      h.projectiles.clear();
      T.fbLog = [];
    };
    T.placeP = (x, y) => { const h = T.h(); h.player.body.reset(x, y); h.player.body.setVelocity(0, 0); h.camera.snapToTarget(); };
    /** (x,y) 에 몬스터 1마리 (생성 규칙으로 만든 뒤 정확한 위치로 이동) */
    T.mon = (x, y) => {
      const h = T.h(); const p = h.player.sprite;
      const m = h.monsters.spawnNear(x, y, p.x, p.y);
      if (!m) return null;
      m.body.reset(x, y);
      return m;
    };
    T.m = (i = 0) => T.h().monsters.monsters[i];
    T.pf = () => ({ x: T.h().playerHurtable.feetX, y: T.h().playerHurtable.feetY });
    T.dist = (m) => { const p = T.pf(); return Math.hypot(m.feetX - p.x, m.feetY - p.y); };
    /** 매 프레임 기록 */
    T.rec = null;
    T.startRec = () => {
      const s = T.s();
      if (T.recHook) s.events.off('postupdate', T.recHook);
      T.rec = [];
      T.recHook = () => {
        const h = T.h();
        T.rec.push({
          t: performance.now(), hp: h.stats.hp, inv: h.stats.invulnerable,
          ms: h.monsters.monsters.map((m) => ({ id: m.hurtId, st: m.state, x: m.feetX, y: m.feetY, bx: m.body.x, by: m.body.y, bw: m.body.width, bh: m.body.height, en: m.body.enable, ac: m.attackCount, ang: m.attackAngle, path: m.path.length })),
        });
      };
      s.events.on('postupdate', T.recHook);
    };
    T.stopRec = () => { T.s().events.off('postupdate', T.recHook); T.recHook = null; const r = T.rec; T.rec = null; return r; };
    /** 공격 판정 직접 호출 (private strike) */
    T.strikeAt = (m, angle) => {
      const h = T.h();
      m.attackAngle = angle;
      // v0.0.4: 판정 원점 = 준비 시작 시 고정한 원점. 직접 호출 시 현재 발 위치로 고정
      m.attackX = m.feetX; m.attackY = m.feetY;
      m.strike({ dt: 0, player: h.playerHurtable, playerAlive: !h.stats.dead, aiEnabled: true, nav: h.nav, paths: h.paths, obstacles: h.obstacles, fb: h.feedback });
      return { ...m.lastAttack };
    };
    T.rectHit = (a, b) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
  });
  await install();
  await ev(() => { T.instrument(); });

  // 열린 시험 구역 (터렛 사거리 밖): 타일 (53,34) 주변 — 31~40행, 45~60열은 장애물 없음
  const OPEN = { x: tc(53), y: tc(35) };

  // ================================================================ 1. 기본 생성 (장면 시작 시 10마리)
  const init = await ev(() => {
    const h = T.h(); const nav = h.nav; const p = h.player.sprite;
    const ms = h.monsters.monsters;
    const obs = h.obstacles.all();
    let minPair = Infinity;
    for (let i = 0; i < ms.length; i++) for (let j = i + 1; j < ms.length; j++) minPair = Math.min(minPair, Math.hypot(ms[i].feetX - ms[j].feetX, ms[i].feetY - ms[j].feetY));
    return {
      n: ms.length, sel: h.debug.monsterCount,
      walk: ms.every((m) => { const t = nav.tileOf(m.feetX, m.feetY); return nav.isWalkable(t.x, t.y); }),
      obsOverlap: ms.filter((m) => obs.some((o) => T.rectHit(T.mBody(m), o))).length,
      minPlayer: Math.min(...ms.map((m) => Math.hypot(m.feetX - p.x, m.feetY - p.y))),
      minPair,
    };
  });
  C.check('장면 시작: 기본 10마리 생성', init.n === 10 && init.sel === 10, JSON.stringify(init));
  C.check('생성 위치: 이동 가능 타일, 장애물과 겹침 없음, 플레이어와 280px 이상, 서로 28px 이상', init.walk && init.obsOverlap === 0 && init.minPlayer >= 280 && init.minPair >= 28, JSON.stringify(init));

  // 100마리 생성 규칙 (시드 고정 → 같은 배치)
  const big = await ev(() => {
    T.setup();
    const h = T.h(); const nav = h.nav; const p = h.player.sprite;
    const made = h.monsters.reset(100, p.x, p.y);
    const ms = h.monsters.monsters;
    const obs = h.obstacles.all();
    const tgt = h.targets.targets;
    let minPair = Infinity;
    for (let i = 0; i < ms.length; i++) for (let j = i + 1; j < ms.length; j++) minPair = Math.min(minPair, Math.hypot(ms[i].feetX - ms[j].feetX, ms[i].feetY - ms[j].feetY));
    const pos1 = ms.map((m) => `${m.feetX},${m.feetY}`).join(';');
    h.monsters.reset(100, p.x, p.y);
    const pos2 = h.monsters.monsters.map((m) => `${m.feetX},${m.feetY}`).join(';');
    return {
      made,
      walk: ms.every((m) => { const t = nav.tileOf(m.feetX, m.feetY); return nav.isWalkable(t.x, t.y); }),
      obsOverlap: ms.filter((m) => obs.some((o) => T.rectHit(T.mBody(m), o))).length,
      minPlayer: Math.min(...ms.map((m) => Math.hypot(m.feetX - p.x, m.feetY - p.y))),
      minTarget: Math.min(...ms.flatMap((m) => tgt.map((t) => Math.hypot(m.feetX - t.feetX, m.feetY - t.feetY)))),
      minPair, same: pos1 === pos2,
    };
  });
  C.check('100마리 생성: 전부 유효 위치 (이동 가능·장애물/플레이어/표적/서로 겹침 없음)', big.made === 100 && big.walk && big.obsOverlap === 0 && big.minPlayer >= 280 && big.minTarget >= 48 && big.minPair >= 28, JSON.stringify(big));
  C.check('생성 배치 시드 고정 (같은 수 재배치 → 같은 위치)', big.same);

  // ================================================================ 2. 배회
  await ev(() => { T.setup(); T.placeP(1040, 1040); });
  const wHome = await ev(() => { const m = T.mon(1700, 1500); return { x: m.feetX, y: m.feetY }; });
  await ev(() => T.startRec());
  await page.waitForTimeout(7000);
  const wRec = await ev(() => T.stopRec());
  {
    const st = new Set(wRec.map((f) => f.ms[0] && f.ms[0].st));
    const xs = wRec.map((f) => f.ms[0]);
    const maxHome = Math.max(...xs.map((m) => Math.hypot(m.x - wHome.x, m.y - wHome.y)));
    const moved = xs.some((m) => Math.hypot(m.x - wHome.x, m.y - wHome.y) > 8);
    C.check('플레이어 미탐지: 대기 ↔ 배회 (추적 안 함)', st.has('wander') && st.has('idle') && !st.has('chase'), [...st].join(','));
    C.check('배회: 실제 이동, 생성 위치 반경 4타일(+여유) 이내', moved && maxHome <= 4 * 32 * 1.5 + 16, `최대 ${maxHome.toFixed(1)}px`);
  }

  // ================================================================ 3. 탐지 → 추적, 벽 뒤는 탐지 안 함
  await ev(([x, y]) => { T.setup(); T.placeP(x, y); T.h().debug.godMode = true; T.h().stats.godMode = true; }, [OPEN.x - 200, OPEN.y]);
  await ev(([x, y]) => { T.mon(x, y); T.startRec(); }, [OPEN.x, OPEN.y]);
  await page.waitForTimeout(1000);
  {
    const rec = await ev(() => T.stopRec());
    const p = await ev(() => T.pf());
    const i0 = rec.findIndex((f) => f.ms[0] && f.ms[0].st === 'chase');
    const tDetect = i0 >= 0 ? (rec[i0].t - rec[0].t) / 1000 : -1;
    const dA = i0 >= 0 ? Math.hypot(rec[i0].ms[0].x - p.x, rec[i0].ms[0].y - p.y) : -1;
    const last = rec[rec.length - 1].ms[0];
    const dB = Math.hypot(last.x - p.x, last.y - p.y);
    C.check('탐지 범위(240) 안 + 시야 → 0.2초 내 추적, 거리 감소', i0 >= 0 && tDetect <= 0.2 && dB < dA - 60, `감지 ${tDetect.toFixed(3)}s, ${dA.toFixed(0)} → ${dB.toFixed(0)}px`);
  }

  // 탐지 범위 밖 (300px) → 탐지 안 함
  await ev(([x, y]) => { T.setup(); T.placeP(x, y); }, [OPEN.x - 300, OPEN.y]);
  await ev(([x, y]) => { const m = T.mon(x, y); m.state = 'idle'; m.idleLeft = 99; }, [OPEN.x, OPEN.y]);
  await page.waitForTimeout(1200);
  const far = await ev(() => T.m().state);
  C.check('탐지 범위 밖(300px) → 추적 안 함', far !== 'chase', far);

  // 세로 벽 (55열, 10~23행) 반대편 192px → 시야 차단으로 탐지 안 함
  await ev(([x, y]) => { T.setup(); T.placeP(x, y); }, [tc(58), tc(15)]);
  await ev(([x, y]) => { const m = T.mon(x, y); m.idleLeft = 99; }, [tc(52), tc(15)]);
  await page.waitForTimeout(1500);
  const behind = await ev(() => ({ st: T.m().state, d: T.dist(T.m()), los: T.h().obstacles.hasLineOfSight(T.m().feetX, T.m().feetY, T.pf().x, T.pf().y) }));
  C.check('벽 너머(거리 192px, 시야 차단) → 탐지 안 함', behind.st !== 'chase' && !behind.los && behind.d < 240, JSON.stringify(behind));

  // ================================================================ 4. 추적 제한 거리(480) 초과 → 복귀
  await ev(([x, y]) => { T.setup(); T.placeP(x, y); T.h().stats.godMode = true; }, [OPEN.x - 200, OPEN.y]);
  await ev(([x, y]) => T.mon(x, y), [OPEN.x, OPEN.y]);
  await until(() => T.m().state === 'chase', null, 1500);
  await ev(([x, y]) => T.placeP(x, y), [tc(20), tc(33)]); // 약 1000px 밖
  const leashOk = await until(() => T.m().state === 'wander' || T.m().state === 'idle', null, 500);
  C.check('추적 제한 거리 초과 → 즉시 추적 포기(배회)', leashOk, await ev(() => T.m().state));

  // ================================================================ 5. 시야 상실 → 마지막 확인 위치로 이동 → 3초 후 포기
  // 세로 벽(55열, 10~20행). 몬스터 (52,12) / 플레이어 (52,17) 같은 쪽에서 발견 → 플레이어를 벽 반대편 (58,13) 으로 순간이동 (거리 < 480, 시야 차단)
  await ev(([x, y]) => { T.setup(); T.placeP(x, y); T.h().stats.godMode = true; }, [tc(52), tc(17)]);
  await ev(([x, y]) => { const m = T.mon(x, y); }, [tc(52), tc(12)]);
  await until(() => T.m().state === 'chase', null, 1500);
  const lastSeen0 = await ev(([x, y]) => { const p0 = T.pf(); T.placeP(x, y); T.startRec(); return p0; }, [tc(58), tc(13)]);
  await page.waitForTimeout(4500);
  const lsRec = await ev(() => T.stopRec());
  {
    const t0 = lsRec[0].t;
    const firstGiveUp = lsRec.find((f) => f.ms[0].st === 'wander' || f.ms[0].st === 'idle');
    const tGive = firstGiveUp ? (firstGiveUp.t - t0) / 1000 : -1;
    const minToLast = Math.min(...lsRec.map((f) => Math.hypot(f.ms[0].x - lastSeen0.x, f.ms[0].y - lastSeen0.y)));
    const sawAgain = lsRec.some((f) => f.ms[0].st === 'windup');
    console.log('  lastSeen', JSON.stringify(lastSeen0), 'final', JSON.stringify(lsRec[lsRec.length - 1].ms[0]));
    C.check('시야 상실: 마지막 확인 위치로 이동', minToLast <= 40, `최근접 ${minToLast.toFixed(1)}px`);
    C.check('시야 상실 지속 3초 → 추적 포기 (2.9~3.4초)', tGive >= 2.9 && tGive <= 3.4 && !sawAgain, `${tGive.toFixed(2)}s`);
  }

  // ================================================================ 6. 길찾기: 가로 벽(42행 44~55열) 우회
  await ev(([x, y]) => { T.setup(); T.placeP(x, y); T.h().stats.godMode = true; }, [tc(47), tc(44)]);
  await ev(([x, y]) => { const m = T.mon(x, y); m.playerRef = T.h().playerHurtable; m.raiseAlert(); }, [tc(47), tc(40)]); // 피격 경보와 같은 경로로 교전 시작
  await ev(() => T.startRec());
  const reached = await until(() => T.dist(T.m()) <= 40 || T.m().state === 'windup', null, 8000);
  const pRec = await ev(() => T.stopRec());
  {
    const obsHit = await ev((rec) => {
      const obs = T.h().obstacles.all();
      return rec.filter((f) => f.ms[0] && obs.some((o) => T.rectHit({ x: f.ms[0].bx, y: f.ms[0].by, width: f.ms[0].bw, height: f.ms[0].bh }, o))).length;
    }, pRec);
    const usedPath = pRec.some((f) => f.ms[0].path > 0);
    const tSec = (pRec[pRec.length - 1].t - pRec[0].t) / 1000;
    C.check('벽 너머 플레이어: A* 경로로 우회해 공격 사거리 도달', reached && usedPath, `${tSec.toFixed(2)}s, 경로 사용 ${usedPath}`);
    C.check('우회 중 장애물 겹침 0프레임', obsHit === 0, `${obsHit}프레임`);
  }
  const pathChk = await ev(() => {
    const nav = T.h().nav;
    const tc = T.tc;
    const r = nav.findPath(tc(47), tc(40), tc(47), tc(44));
    if (!r) return null;
    let ok = true; let px = tc(47), py = tc(40);
    for (const p of r.points) { if (!nav.clearLine(px, py, p.x, p.y)) ok = false; px = p.x; py = p.y; }
    // 대각선 모서리 끼어 지나가기 금지: 원시 타일 경로 검사 대신 경로 선분이 장애물을 지나지 않는지 (여유 9px)
    return { n: r.points.length, expanded: r.expanded, ok };
  });
  C.check('경로 선분 전부 장애물과 여유(9px) 확보 (모서리 끼어 지나가기 없음)', pathChk && pathChk.ok, JSON.stringify(pathChk));
  const cornerChk = await ev(() => {
    // 대각선 이웃 두 칸이 모두 막힌 모서리를 대각선으로 지나지 않는지 원시 탐색 규칙 확인: (1,1) 주변 인위 격자 대신
    // 실제 맵에서 대각선으로만 이어진 두 열린 타일 쌍이 있으면 그 사이 경로는 직교 우회여야 한다
    const nav = T.h().nav; const tc = T.tc;
    let pair = null;
    for (let y = 1; y < nav.rows - 2 && !pair; y++) for (let x = 1; x < nav.cols - 2 && !pair; x++) {
      if (nav.isWalkable(x, y) && nav.isWalkable(x + 1, y + 1) && !nav.isWalkable(x + 1, y) && !nav.isWalkable(x, y + 1)) pair = { x, y };
    }
    if (!pair) return { none: true };
    const r = nav.findPath(tc(pair.x), tc(pair.y), tc(pair.x + 1), tc(pair.y + 1));
    return { pair, len: r ? r.points.length : -1, ok: !r || r.points.length >= 2 };
  });
  C.check('대각선 모서리 끼어 지나가기 금지', cornerChk.none || cornerChk.ok, JSON.stringify(cornerChk));

  // ================================================================ 7. 공격 판정 경계 (판정 함수 직접 호출, AI OFF)
  const geo = await ev(([ox, oy]) => {
    T.setup();
    const h = T.h();
    h.debug.aiEnabled = false;
    T.placeP(ox - 300, oy);
    const m = T.mon(ox, oy);
    const R = 36, r = h.playerHurtable.bodyRadius;
    const at = (dx, dy, ang) => {
      h.stats.reset ? null : null;
      T.s().resetPlayer();
      T.placeP(m.feetX + dx, m.feetY + dy);
      // 플레이어 스프라이트 원점이 발이 아니면 차이만큼 보정
      const off = { x: h.playerHurtable.feetX - (m.feetX + dx), y: h.playerHurtable.feetY - (m.feetY + dy) };
      if (off.x || off.y) T.placeP(m.feetX + dx - off.x, m.feetY + dy - off.y);
      const hp0 = h.stats.hp;
      const a = T.strikeAt(m, ang);
      return { hit: a.hit, dmg: hp0 - h.stats.hp };
    };
    const out = {
      r,
      front: at(30, 0, 0),
      // v0.0.4: 판정 = 플레이어 발 중심점이 예고 부채꼴(반경 36) 안 (몸 반경을 더하지 않음)
      edgeIn: at(R - 0.5, 0, 0),
      edgeOut: at(R + 0.5, 0, 0),
      bodyOverEdge: at(R + r - 0.5, 0, 0),
      behind: at(-30, 0, 0),
      side44: at(30 * Math.cos(44 * Math.PI / 180), 30 * Math.sin(44 * Math.PI / 180), 0),
      // 45° 경계 밖 (60°) 이고 몸 반경으로만 경계선에 닿는 거리 → v0.0.4 규칙에서는 빗나감
      side60near: at(14 * Math.cos(60 * Math.PI / 180), 14 * Math.sin(60 * Math.PI / 180), 0),
      side46: at(30 * Math.cos(46 * Math.PI / 180), 30 * Math.sin(46 * Math.PI / 180), 0),
      side80: at(30 * Math.cos(80 * Math.PI / 180), 30 * Math.sin(80 * Math.PI / 180), 0),
    };
    // 대시 무적
    T.s().resetPlayer(); T.placeP(m.feetX + 30, m.feetY);
    h.stats.invulnerable = true;
    let hp0 = h.stats.hp; let a = T.strikeAt(m, 0);
    out.invuln = { hit: a.hit, dmg: hp0 - h.stats.hp };
    h.stats.invulnerable = false;
    // 무적 모드 (피해 0, 판정은 발생)
    h.stats.godMode = true;
    hp0 = h.stats.hp; a = T.strikeAt(m, 0);
    out.god = { hit: a.hit, dmg: hp0 - h.stats.hp, applied: a.applied };
    h.stats.godMode = false;
    return out;
  }, [OPEN.x, OPEN.y]);
  C.check('정면 30px → 적중, 피해 10', geo.front.hit && geo.front.dmg === 10, JSON.stringify(geo.front));
  C.check('사거리 경계 (발 중심): 35.5px 적중 / 36.5px 빗나감', geo.edgeIn.hit && geo.edgeIn.dmg === 10 && !geo.edgeOut.hit && geo.edgeOut.dmg === 0, `${JSON.stringify(geo.edgeIn)} ${JSON.stringify(geo.edgeOut)}`);
  C.check('예고 밖이면 몸이 걸쳐도 빗나감 (36+몸반경-0.5px, 60°·14px)', !geo.bodyOverEdge.hit && !geo.side60near.hit, JSON.stringify([geo.bodyOverEdge, geo.side60near]));
  C.check('뒤쪽 → 빗나감, 44° → 적중, 46°·80° → 빗나감', !geo.behind.hit && geo.side44.hit && !geo.side46.hit && !geo.side80.hit, JSON.stringify([geo.behind, geo.side44, geo.side46, geo.side80]));
  C.check('대시 무적 중 → 판정 없음, 피해 0', !geo.invuln.hit && geo.invuln.dmg === 0, JSON.stringify(geo.invuln));
  C.check('무적 모드(G) → 피해 0', geo.god.dmg === 0 && geo.god.applied === 0, JSON.stringify(geo.god));

  // 벽 너머 판정 차단: 세로 벽 55열 양쪽 (벽 두께 32px → 공격 사거리 밖이므로 얇은 장애물(나무)로 검사)
  const wallGeo = await ev(() => {
    T.setup();
    const h = T.h();
    h.debug.aiEnabled = false;
    // 폭 14px 이하 얇은 장애물 (나무 발판) 찾기
    const tree = h.obstacles.all().find((o) => o.width <= 16 && o.height <= 12 && o.x > 200 && o.y > 200);
    if (!tree) return null;
    const cx = tree.x + tree.width / 2, cy = tree.y + tree.height / 2;
    const mx = cx, my = tree.y + tree.height + 12; // 장애물 아래
    T.placeP(mx + 300, my);
    const m = T.mon(mx, my);
    m.body.reset(mx, my);
    T.placeP(cx, tree.y - 12); // 장애물 위 (거리 ≈ 장애물 높이 + 24)
    const hp0 = h.stats.hp;
    const d = Math.hypot(h.playerHurtable.feetX - m.feetX, h.playerHurtable.feetY - m.feetY);
    const a = T.strikeAt(m, Math.atan2(h.playerHurtable.feetY - m.feetY, h.playerHurtable.feetX - m.feetX));
    return { tree, d, hit: a.hit, dmg: hp0 - h.stats.hp };
  });
  C.check('장애물 너머 → 사거리 안이어도 판정 없음', wallGeo && !wallGeo.hit && wallGeo.dmg === 0 && wallGeo.d <= 36 + 9, JSON.stringify(wallGeo));

  // ================================================================ 8. 실시간 공격: 방향 고정·판정 시점 위치·1회 피해·후딜
  await ev(([x, y]) => { T.setup(); T.placeP(x, y); }, [OPEN.x, OPEN.y]);
  await ev(([x, y]) => { const m = T.mon(x, y); }, [OPEN.x + 60, OPEN.y]);
  // 정지한 플레이어 → 반복 공격: 공격당 피해 10, 공격 간격 ≥ 준비 0.4 + 후딜 0.8
  await ev(() => { T.take(); T.startRec(); });
  await page.waitForTimeout(3600);
  {
    const rec = await ev(() => T.stopRec());
    const log = await ev(() => T.take());
    const strikes = log.filter((e) => e.name === 'monsterStrike');
    const winds = log.filter((e) => e.name === 'monsterWindup');
    const hpLoss = rec[0].hp - rec[rec.length - 1].hp;
    const gaps = strikes.slice(1).map((s, i) => (s.t - strikes[i].t) / 1000);
    const hpSteps = rec.slice(1).map((f, i) => rec[i].hp - f.hp).filter((d) => d > 0);
    C.check('준비 → 판정: 공격마다 정확히 피해 10 (한 공격 = 한 번)', strikes.length >= 2 && strikes.every((s) => s.hit && s.applied === 10) && hpSteps.every((d) => d === 10) && hpLoss === strikes.length * 10 && winds.length >= strikes.length, `공격 ${strikes.length}회, 준비 ${winds.length}회, HP -${hpLoss}, 단계 ${JSON.stringify(hpSteps)}`);
    C.check('후딜 중 재공격 없음 (공격 간격 ≥ 1.2초)', gaps.every((g) => g >= 1.2 - 0.034), JSON.stringify(gaps.map((g) => +g.toFixed(3))));
    // 준비 중 방향 고정
    let locked = true;
    for (let i = 1; i < rec.length; i++) {
      const a = rec[i - 1].ms[0], b = rec[i].ms[0];
      if (a && b && a.st === 'windup' && b.st === 'windup' && a.ang !== b.ang) locked = false;
    }
    C.check('공격 준비 중 공격 방향 변하지 않음', locked);
  }
  // 준비 시작 후 플레이어가 반대편으로 이동 → 방향 고정, 판정 시점 위치로 판정 → 빗나감
  await ev(([x, y]) => { T.setup(); T.placeP(x, y); }, [OPEN.x, OPEN.y]);
  await ev(([x, y]) => T.mon(x, y), [OPEN.x + 30, OPEN.y]);
  const wStart = await until(() => T.m().state === 'windup', null, 2000);
  const dodge = await ev(() => {
    const m = T.m();
    const ang0 = m.attackAngle;
    T.take();
    // 몬스터 등 뒤(동쪽)로 이동 — 공격 방향(서쪽)의 반대
    T.placeP(m.feetX + 30, m.feetY);
    return { ang0, hp0: T.h().stats.hp };
  });
  await until(() => T.m().state === 'recover', null, 1000);
  const dodgeRes = await ev(() => ({ ang1: T.m().attackAngle, hp1: T.h().stats.hp, last: T.m().lastAttack, log: T.take() }));
  C.check('준비 중 플레이어가 뒤로 이동: 방향 유지, 판정 시점 위치 기준 빗나감 (피해 0)', wStart && Math.abs(dodgeRes.ang1 - dodge.ang0) < 1e-9 && dodgeRes.hp1 === dodge.hp0 && dodgeRes.last && !dodgeRes.last.hit, JSON.stringify({ ang0: dodge.ang0, ...dodgeRes, log: undefined }));
  // 준비 중 사거리 밖으로 이탈 → 피해 0
  await ev(([x, y]) => { T.setup(); T.placeP(x, y); }, [OPEN.x, OPEN.y]);
  await ev(([x, y]) => T.mon(x, y), [OPEN.x + 30, OPEN.y]);
  await until(() => T.m().state === 'windup', null, 2000);
  const hpOut0 = await ev(() => { T.placeP(T.m().feetX - 80, T.m().feetY); return T.h().stats.hp; });
  await until(() => T.m().state === 'recover', null, 1000);
  const hpOut1 = await ev(() => T.h().stats.hp);
  C.check('준비 중 사거리 밖(80px)으로 이탈 → 피해 0', hpOut0 === hpOut1, `${hpOut0} → ${hpOut1}`);

  // 실제 대시로 회피 (무적 중 판정)
  await ev(([x, y]) => { T.setup(); T.placeP(x, y); }, [OPEN.x, OPEN.y]);
  await ev(([x, y]) => T.mon(x, y), [OPEN.x + 30, OPEN.y]);
  await until(() => T.m().state === 'windup' && T.m().windupProgress > 0.5, null, 2000);
  // 남은 준비 시간 안에 대시가 끝나지 않도록, 판정 직전 프레임에 대시를 시작
  const dashDodge = await ev(() => new Promise((res) => {
    const s = T.s(); const h = T.h(); const m = T.m();
    const hp0 = h.stats.hp;
    let started = false; let invAtStrike = null;
    const f = () => {
      if (!started && m.state === 'windup' && m.windupProgress >= 0.85) { h.input.keys.dash._justDown = true; started = true; }
      if (m.state === 'recover' && invAtStrike === null) invAtStrike = { inv: h.stats.invulnerable, dashing: h.combat.dashing };
    };
    s.events.on('postupdate', f);
    setTimeout(() => { s.events.off('postupdate', f); res({ hp0, hp1: h.stats.hp, started, invAtStrike, last: m.lastAttack }); }, 700);
  }));
  C.check('실제 대시 무적 중 판정 → 피해 0', dashDodge.started && dashDodge.hp1 === dashDodge.hp0, JSON.stringify(dashDodge));

  // ================================================================ 9. 피격: 권총 3발 사망, 경직 규칙, 근접 넉백
  // 실제 마우스 사격
  await ev(([x, y]) => { T.setup(); T.placeP(x, y); T.h().debug.aiEnabled = false; }, [OPEN.x - 150, OPEN.y]);
  await ev(([x, y]) => T.mon(x, y), [OPEN.x, OPEN.y]);
  {
    await ev(() => T.take());
    const m0 = await ev(() => ({ x: T.m().feetX, y: T.m().feetY - 14 }));
    const sp = await worldToScreen(page, m0.x, m0.y);
    await page.mouse.move(sp.x, sp.y);
    await page.waitForTimeout(80);
    const hps = [];
    for (let i = 0; i < 3; i++) {
      await page.mouse.down(); await page.waitForTimeout(40); await page.mouse.up();
      await page.waitForTimeout(450);
      hps.push(await ev(() => (T.m() ? T.m().hp : null)));
    }
    const after = await ev(() => { const m = T.h().monsters.monsters[0]; return m ? { st: m.state, en: m.body.enable, hittable: m.isHittable(), inHurt: T.h().hurtables.includes(m), deaths: m.deathCount } : 'removed'; });
    const log = await ev(() => T.take());
    C.check('권총 3발(20×3) → HP 40/20/0, 사망', JSON.stringify(hps.slice(0, 2)) === '[40,20]' && (hps[2] === 0 || hps[2] === null), JSON.stringify(hps));
    C.check('사망 1회: 충돌체 비활성, 피격 대상 목록에서 제외, 사망 연출 1회', (after === 'removed' || (after.st === 'dead' && !after.en && !after.hittable && !after.inHurt && after.deaths === 1)) && log.filter((e) => e.name === 'monsterDeath').length === 1, JSON.stringify({ after, deaths: log.filter((e) => e.name === 'monsterDeath').length }));
    await page.waitForTimeout(900);
    const gone = await ev(() => ({ n: T.h().monsters.monsters.length, alive: T.h().monsters.aliveCount }));
    C.check('사망 연출(0.7초) 후 제거', gone.n === 0 && gone.alive === 0, JSON.stringify(gone));
    // 죽은 몬스터 위치로 쏜 탄은 통과
    const pass = await ev(([x, y]) => {
      const h = T.h();
      const p = h.projectiles.spawn({ faction: 'player', ownerX: x - 100, ownerY: y, muzzleX: x - 100, muzzleY: y, angle: 0, speed: 800, maxRange: 200, damage: 20 });
      let hitT = null; const o = h.feedback.onHitTarget; h.feedback.onHitTarget = (...a) => { hitT = a[1].hurtId; };
      for (let i = 0; i < 40 && p.alive; i++) h.projectiles.update(1 / 60, h.hurtables);
      h.feedback.onHitTarget = o;
      return hitT;
    }, [m0.x, m0.y + 14]);
    C.check('죽은 몬스터 자리로 쏜 탄 → 적중 없음', pass === null, String(pass));
  }

  // 사망 직전 공격 준비 중이던 몬스터 → 판정 취소
  await ev(([x, y]) => { T.setup(); T.placeP(x, y); }, [OPEN.x, OPEN.y]);
  await ev(([x, y]) => T.mon(x, y), [OPEN.x + 30, OPEN.y]);
  await until(() => T.m().state === 'windup', null, 2000);
  const killWind = await ev(() => { T.take(); const hp0 = T.h().stats.hp; T.m().applyDamage(999); return hp0; });
  await page.waitForTimeout(800);
  const kw = await ev(() => ({ hp: T.h().stats.hp, log: T.take().map((e) => e.name) }));
  C.check('공격 준비 중 사망 → 예약 공격 취소 (피해 0, 판정 없음)', kw.hp === killWind && !kw.log.includes('monsterStrike') && kw.log.filter((n) => n === 'monsterDeath').length === 1, JSON.stringify(kw));

  // 일반 피격 경직: 짧고(0.12s), 연속 사격에도 영구 경직 안 됨 (경직 최소 간격 0.4s)
  const stun = await ev(([x, y]) => new Promise((res) => {
    T.setup(); T.placeP(x - 200, y);
    const h = T.h(); const s = T.s();
    h.stats.godMode = true;
    const m = T.mon(x, y);
    m.hp = 1e6; // 사망하지 않게
    let n = 0, stag = 0, frames = 0;
    let lastT = performance.now(); let dtSum = 0;
    const f = () => {
      const now = performance.now(); const dt = (now - lastT) / 1000; lastT = now;
      frames++;
      if (m.state === 'stagger') stag += dt;
      dtSum += dt;
      // 초당 10발 (권총 최대 연사보다 빠름)
      if (frames % 6 === 0) { m.applyDamage(1); n++; }
    };
    s.events.on('postupdate', f);
    setTimeout(() => { s.events.off('postupdate', f); res({ hits: n, stagSec: stag, total: dtSum, st: m.state }); }, 3000);
  }), [OPEN.x, OPEN.y]);
  C.check('초당 10회 피격에도 경직 비율 ≤ 35% (영구 경직 없음)', stun.stagSec / stun.total <= 0.35, `${stun.hits}회 피격, 경직 ${(stun.stagSec).toFixed(2)}/${stun.total.toFixed(2)}s`);
  // 일반 피격은 공격 준비를 취소하지 않음 (hitCancelsWindup=false), 넉백은 취소
  await ev(([x, y]) => { T.setup(); T.placeP(x, y); }, [OPEN.x, OPEN.y]);
  await ev(([x, y]) => T.mon(x, y), [OPEN.x + 30, OPEN.y]);
  await until(() => T.m().state === 'windup', null, 2000);
  const wHit = await ev(() => { T.m().applyDamage(5); return T.m().state; });
  C.check('일반 피격(설정 hitCancelsWindup=false) → 공격 준비 유지', wHit === 'windup', wHit);

  // 근접(V): 피해 10 + 넉백, 공격 준비 취소
  await ev(([x, y]) => { T.setup(); T.placeP(x, y); }, [OPEN.x, OPEN.y]);
  await ev(([x, y]) => T.mon(x, y), [OPEN.x + 24, OPEN.y]);
  await until(() => T.m().state === 'windup', null, 2000);
  {
    const m0 = await ev(() => ({ x: T.m().feetX, y: T.m().feetY, hp: T.m().hp }));
    const sp = await worldToScreen(page, m0.x + 100, m0.y - 14);
    await page.mouse.move(sp.x, sp.y); await page.waitForTimeout(40);
    await ev(() => { T.take(); T.startRec(); });
    await tap(page, 'v');
    const st = await ev(() => T.m().state);
    await page.waitForTimeout(400);
    const rec = await ev(() => T.stopRec());
    const maxX = Math.max(...rec.map((f) => f.ms[0].x));
    const m1 = await ev(() => ({ x: T.m().feetX, y: T.m().feetY, hp: T.m().hp, log: T.take().map((e) => e.name) }));
    // 넉백 이동 거리: 300px/s, 감속 1100px/s² → 이론상 약 41px (경직 0.3초 안). 경직 후에는 다시 추적하므로 최대 변위로 판정
    C.check('근접 V: 피해 10, 넉백(동쪽으로 밀림), 공격 준비 취소(판정 없음)', m1.hp === m0.hp - 10 && maxX - m0.x > 25 && st === 'stagger' && !m1.log.includes('monsterStrike'), JSON.stringify({ m0, m1, st, push: +(maxX - m0.x).toFixed(1) }));
  }
  // 넉백이 벽을 통과하지 않음: 세로 벽(55열) 서쪽에 붙은 몬스터를 동쪽으로 밀기
  const wallKb = await ev(([x, y]) => new Promise((res) => {
    T.setup();
    const h = T.h(); h.debug.aiEnabled = false;
    T.placeP(x - 200, y);
    const m = T.mon(x, y);
    const wall = h.obstacles.all().find((o) => o.x <= x + 30 && o.x + o.width >= x + 20 && o.y <= y && o.y + o.height >= y);
    m.applyKnockback(1, 0, 600);
    setTimeout(() => res({ wallX: wall ? wall.x : null, bodyRight: m.body.x + m.body.width, x: m.feetX }), 500);
  }), [tc(55) - 16 - 10, tc(15)]);
  C.check('넉백이 벽을 통과하지 않음', wallKb.wallX !== null && wallKb.bodyRight <= wallKb.wallX + 0.5, JSON.stringify(wallKb));
  // 넉백이 다른 몬스터를 통과하지 않음 (몸끼리 충돌)
  const monKb = await ev(([x, y]) => new Promise((res) => {
    T.setup();
    const h = T.h(); h.debug.aiEnabled = false;
    T.placeP(x - 200, y);
    const a = T.mon(x, y); const b = T.mon(x + 40, y);
    a.body.reset(x, y); b.body.reset(x + 40, y);
    a.applyKnockback(1, 0, 600);
    let minGap = Infinity;
    const s = T.s();
    const f = () => { minGap = Math.min(minGap, (b.body.x) - (a.body.x + a.body.width)); };
    s.events.on('postupdate', f);
    setTimeout(() => { s.events.off('postupdate', f); res({ minGap, ax: a.feetX, bx: b.feetX }); }, 500);
  }), [OPEN.x, OPEN.y]);
  C.check('넉백된 몬스터가 다른 몬스터를 통과하지 않음', monKb.minGap >= -1 && monKb.ax < monKb.bx, JSON.stringify(monKb));

  // ================================================================ 10. 무리: 몸 충돌·간격·맵 밖 이탈 없음·끼임 없음
  await ev(([x, y]) => { T.setup(); T.placeP(x, y); T.h().stats.godMode = true; T.h().debug.godMode = true; }, [OPEN.x, OPEN.y]);
  await ev(() => {
    const h = T.h(); const p = h.player.sprite;
    // 플레이어 주변 반경 200~380px 고리에 30마리 (추적 제한 거리 480 안) → 전원 교전
    for (let i = 0; i < 30; i++) {
      const a = (i / 30) * Math.PI * 2; const r = 200 + (i % 3) * 90;
      h.monsters.spawnNear(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, p.x, p.y);
    }
    for (const m of h.monsters.monsters) { m.playerRef = h.playerHurtable; m.raiseAlert(); } // 피격 인지와 같은 경로로 전원 교전
  });
  await ev(() => T.startRec());
  await page.waitForTimeout(8000);
  {
    const res = await ev(() => {
      const rec = T.stopRec();
      const h = T.h(); const obs = h.obstacles.all();
      let minPair = Infinity, obsFrames = 0, outFrames = 0;
      const run = new Map(); let longest = 0;
      for (const f of rec) {
        const seen = new Set();
        const ms = f.ms.filter((m) => m.en);
        for (let i = 0; i < ms.length; i++) {
          const a = ms[i];
          if (a.bx < 0 || a.by < 0 || a.bx + a.bw > 2048 || a.by + a.bh > 2048) outFrames++;
          if (obs.some((o) => T.rectHit({ x: a.bx + 0.5, y: a.by + 0.5, width: a.bw - 1, height: a.bh - 1 }, o))) obsFrames++;
          for (let j = i + 1; j < ms.length; j++) {
            const b = ms[j];
            const ox = Math.min(a.bx + a.bw, b.bx + b.bw) - Math.max(a.bx, b.bx);
            const oy = Math.min(a.by + a.bh, b.by + b.bh) - Math.max(a.by, b.by);
            if (ox > 0 && oy > 0) {
              minPair = Math.min(minPair, -Math.min(ox, oy));
              if (Math.min(ox, oy) > 4) {
                const k = a.id + '-' + b.id; seen.add(k);
                const n = (run.get(k) || 0) + 1; run.set(k, n); longest = Math.max(longest, n);
              }
            }
          }
        }
        for (const k of [...run.keys()]) if (!seen.has(k)) run.delete(k);
      }
      const p = T.pf();
      const ms = h.monsters.monsters;
      const near = ms.filter((m) => Math.hypot(m.feetX - p.x, m.feetY - p.y) <= 120).length;
      const attacking = ms.filter((m) => m.attackCount > 0).length;
      return { n: ms.length, minPairOverlap: minPair === Infinity ? 0 : minPair, longest, obsFrames, outFrames, near, attacking, states: h.monsters.stateCounts() };
    });
    C.check('30마리 교전 8초: 장애물 겹침 0, 맵 밖 0', res.obsFrames === 0 && res.outFrames === 0, JSON.stringify(res));
    C.check('몬스터끼리 4px 넘는 몸 겹침이 0.5초(30프레임) 이상 지속되지 않음', res.longest < 30, `순간 최대 겹침 ${(-res.minPairOverlap).toFixed(2)}px, 4px 초과 최장 ${res.longest}프레임`);
    C.check('끼임 없이 다수 접근·공격 (120px 이내 ≥ 10마리, 공격한 개체 ≥ 5)', res.near >= 10 && res.attacking >= 5, JSON.stringify(res));
  }

  // ================================================================ 11. 플레이어 사망 → 정지, F7 재시작
  await ev(([x, y]) => { T.setup(); T.placeP(x, y); T.h().stats.hp = 10; }, [OPEN.x, OPEN.y]);
  await ev(([x, y]) => { T.mon(x + 30, y); T.mon(x - 30, y); T.mon(x, y + 30); }, [OPEN.x, OPEN.y]);
  const died = await until(() => T.h().stats.dead, null, 3000);
  await page.waitForTimeout(100);
  const deadSnap = await ev(() => { T.take(); return T.h().monsters.monsters.map((m) => ({ st: m.state, ac: m.attackCount })); });
  await page.waitForTimeout(2000);
  const deadAfter = await ev(() => ({ ms: T.h().monsters.monsters.map((m) => ({ st: m.state, ac: m.attackCount, vx: m.body.velocity.x, vy: m.body.velocity.y })), log: T.take(), hud: window.__game.registry.get('hudState').failed }));
  C.check('플레이어 HP 0 → 실패 상태, 몬스터 전원 정지(대기, 속도 0), 추가 공격 없음', died && deadAfter.hud && deadAfter.ms.every((m, i) => m.st === 'idle' && m.vx === 0 && m.vy === 0 && m.ac === deadSnap[i].ac) && deadAfter.log.length === 0, JSON.stringify(deadAfter.ms));
  // 진행 중 투사체·연출 생성 후 F7 (몬스터가 남아 있는 상태의 장면 종료 정리 포함)
  await ev(() => { const h = T.h(); const p = h.player.sprite; h.projectiles.spawn({ faction: 'player', ownerX: p.x, ownerY: p.y, muzzleX: p.x, muzzleY: p.y, angle: 1, speed: 100, maxRange: 600, damage: 20 }); h.monsters.monsters[0].applyDamage(999); });
  await page.waitForTimeout(50);
  await tap(page, 'F7');
  await page.waitForFunction(() => window.__game.scene.isActive('GameScene') && !T.h().stats.dead, null, { timeout: 5000 });
  await page.waitForTimeout(150);
  await install();
  await ev(() => T.instrument());
  const rs = await ev(() => {
    const h = T.h();
    return {
      hp: h.stats.hp, sp: h.stats.sp, ammo: h.pistol.ammo, dead: h.stats.dead,
      mons: h.monsters.monsters.length, full: h.monsters.monsters.every((m) => m.hp === 60 && m.alive),
      sel: h.debug.monsterCount, proj: h.projectiles.count(), vfx: h.feedback.vfx.activeCount, hud: window.__game.registry.get('hudState').failed,
    };
  });
  C.check('F7 재시작: HP/SP/탄약·몬스터(선택 수, 만피)·투사체 초기화', !rs.dead && rs.hp === 100 && rs.sp === 100 && rs.ammo === 12 && rs.mons === rs.sel && rs.full && rs.proj === 0 && !rs.hud, JSON.stringify(rs));

  // ================================================================ 12. 개발 기능 (개발자 모드 키)
  await ev(() => T.setup());
  await tap(page, 'Backquote');
  const devOn = await ev(() => T.h().debug.devMode);
  // 수량 선택
  const counts = {};
  for (const [key, n] of [['1', 1], ['2', 10], ['3', 30], ['4', 50], ['5', 100]]) {
    await tap(page, key);
    counts[n] = await ev(() => ({ sel: T.h().debug.monsterCount, n: T.h().monsters.monsters.length, panel: T.h().debug.stats ? undefined : undefined }));
  }
  C.check('수량 선택 1/10/30/50/100 → 즉시 재배치', devOn && Object.entries(counts).every(([n, v]) => v.sel === +n && v.n === +n), JSON.stringify(counts));
  await tap(page, '7');
  const cleared = await ev(() => ({ n: T.h().monsters.monsters.length, q: T.h().paths.pending }));
  await tap(page, '6');
  const spawned1 = await ev(() => T.h().monsters.monsters.length);
  await tap(page, '8');
  const reset100 = await ev(() => T.h().monsters.monsters.length);
  C.check('[7] 전체 제거(대기 경로 0) / [6] 1마리 생성 / [8] 선택 수로 초기화', cleared.n === 0 && cleared.q === 0 && spawned1 === 1 && reset100 === 100, JSON.stringify({ cleared, spawned1, reset100 }));
  // AI ON/OFF: 공격 준비 중 끄면 취소
  await tap(page, '7');
  await ev(([x, y]) => { T.s().resetPlayer(); T.placeP(x, y); }, [OPEN.x, OPEN.y]);
  await ev(([x, y]) => T.mon(x, y), [OPEN.x + 30, OPEN.y]);
  await until(() => T.m().state === 'windup', null, 2000);
  const hpAi0 = await ev(() => { T.take(); return T.h().stats.hp; });
  await tap(page, '9');
  const aiOff = await ev(() => ({ ai: T.h().debug.aiEnabled, st: T.m().state }));
  await page.waitForTimeout(1500);
  const aiOff2 = await ev(() => ({ st: T.m().state, hp: T.h().stats.hp, log: T.take().map((e) => e.name), vx: T.m().body.velocity.x }));
  C.check('[9] AI OFF: 공격 준비 취소, 정지, 피해 없음', !aiOff.ai && aiOff.st === 'idle' && aiOff2.st === 'idle' && aiOff2.hp === hpAi0 && !aiOff2.log.includes('monsterStrike') && aiOff2.vx === 0, JSON.stringify({ aiOff, aiOff2 }));
  await tap(page, '9');
  const aiOn = await until(() => T.h().debug.aiEnabled && (T.m().state === 'chase' || T.m().state === 'windup'), null, 1500);
  C.check('[9] AI ON: 다시 추적·공격', aiOn);
  // 무적 모드 G
  await tap(page, 'g');
  const god = await ev(() => ({ d: T.h().debug.godMode, s: T.h().stats.godMode }));
  const hpG0 = await ev(() => T.h().stats.hp);
  await page.waitForTimeout(2600);
  const godRes = await ev(() => ({ hp: T.h().stats.hp, strikes: T.take().filter((e) => e.name === 'monsterStrike') }));
  await tap(page, 'g');
  const god2 = await ev(() => ({ d: T.h().debug.godMode, s: T.h().stats.godMode, inv: T.h().stats.invulnerable }));
  C.check('[G] 무적 모드: 피격 판정은 발생, 피해 0 / 끄면 해제 (대시 무적과 별개)', god.d && god.s && godRes.hp === hpG0 && godRes.strikes.length >= 1 && godRes.strikes.every((s) => s.applied === 0) && !god2.d && !god2.s && !god2.inv, JSON.stringify({ god, hpG0, godRes: { hp: godRes.hp, n: godRes.strikes.length }, god2 }));
  // 표시 토글 T/Y/U
  const gfxLen = () => ev(() => T.h().monsters.debugGfx.commandBuffer.length);
  await ev(() => { const d = T.h().debug; d.showDetect = false; d.showAttackRange = false; d.showPaths = false; });
  await frames(page, 2);
  const g0 = await gfxLen();
  const tog = {};
  for (const [key, field] of [['t', 'showDetect'], ['y', 'showAttackRange'], ['u', 'showPaths']]) {
    await tap(page, key);
    await frames(page, 2);
    tog[key] = { on: await ev((f) => T.h().debug[f], field), len: await gfxLen() };
  }
  C.check('[T][Y][U] 탐지·공격·경로 표시 토글', tog.t.on && tog.y.on && tog.u.on && tog.t.len > g0 && tog.y.len >= tog.t.len, JSON.stringify({ g0, tog }));
  const panel = await ev(() => window.__game.scene.getScene('UIScene').children.list.filter((c) => c.type === 'Text').map((t) => t.text).join('\n'));
  C.check('디버그 패널: 몬스터 수·AI 상태·비용 표시', /몬스터\s+\d+/.test(panel) && /AI 상태/.test(panel) && /AI 비용/.test(panel) && /FPS/.test(panel), panel.split('\n').filter((l) => /몬스터|AI/.test(l)).join(' | '));
  await tap(page, 'Backquote');
  // 개발자 모드 꺼짐 → 숫자키 무시
  const nDev = await ev(() => T.h().monsters.monsters.length);
  await tap(page, '7');
  const nDev2 = await ev(() => T.h().monsters.monsters.length);
  C.check('개발자 모드 OFF: 몬스터 개발 키 무시', nDev === nDev2 && nDev > 0, `${nDev} → ${nDev2}`);

  // ================================================================ 13. 길 없음: 탐색 상한
  const noPath = await ev(() => {
    const nav = T.h().nav; const tc = T.tc;
    // 사방이 막힌 목적지: 3×3 고리로 둘러싼 타일 (5,5) — 장면 재시작 시 원상 복구
    for (let y = 4; y <= 6; y++) for (let x = 4; x <= 6; x++) if (x !== 5 || y !== 5) nav.blockRect({ x: x * 32 + 4, y: y * 32 + 4, width: 24, height: 24 });
    const t0 = performance.now();
    const r = nav.findPath(tc(50), tc(50), tc(5), tc(5));
    return { r, ms: performance.now() - t0 };
  });
  C.check('도달 불가 목적지 → 경로 없음(null), 탐색 상한으로 종료', noPath.r === null && noPath.ms < 50, `${noPath.ms.toFixed(2)}ms`);

  // ================================================================ 14. 누수: 반복 생성·제거·재시작
  const counter = () => ev(() => {
    const g = window.__game; const s = T.s(); const h = T.h();
    const ln = (ee) => ee.eventNames().reduce((n, k) => n + ee.listenerCount(k), 0);
    return {
      // 연출·투사체 스프라이트 풀은 상한까지 지연 생성되므로 제외하고 비교 (풀 크기는 별도 기록)
      // (v0.0.4) 사망 드롭은 바닥에 남는 게임 내용물: 바닥 아이템 표시(아이콘+표식 2개씩, 풀 포함)도 제외하고 별도 기록
      children: s.children.length - h.feedback.vfx.totalSprites - h.projectiles.spriteCount - (h.items ? 2 * (h.items.view.displayCount + h.items.view.pooledCount) : 0), vfxPool: h.feedback.vfx.totalSprites,
      drops: h.items ? h.items.svc.drops.size : 0, group: h.monsters.group.getLength(), bodies: s.physics.world.bodies.size, colliders: s.physics.world.colliders.length,
      monsters: h.monsters.monsters.length, pathQ: h.paths.pending, vfx: h.feedback.vfx.activeCount, proj: h.projectiles.count(),
      sceneEv: ln(s.events), gameEv: ln(g.events), worldEv: ln(s.physics.world), tweens: s.tweens.getTweens().length, timers: s.time.getAllEvents ? s.time.getAllEvents().length : -1,
    };
  });
  await tap(page, 'F9');
  await page.waitForFunction(() => window.__game.scene.isActive('GameScene'), null, { timeout: 5000 });
  await page.waitForTimeout(400);
  await install();
  await ev(() => { const h = T.h(); const p = h.player.sprite; h.debug.monsterCount = 10; h.monsters.reset(10, p.x, p.y); });
  await page.waitForTimeout(300);
  const lk0 = await counter();
  for (let i = 0; i < 10; i++) {
    await ev(() => { const h = T.h(); const p = h.player.sprite; h.monsters.reset(100, p.x, p.y); });
    await page.waitForTimeout(150);
    await ev(() => { const h = T.h(); const p = h.player.sprite; h.monsters.clear(); for (let k = 0; k < 5; k++) h.monsters.spawnNear(p.x + 100, p.y, p.x, p.y); for (const m of h.monsters.monsters) m.applyDamage(999); });
    await page.waitForTimeout(900);
    await ev(() => { const h = T.h(); const p = h.player.sprite; h.monsters.reset(h.debug.monsterCount, p.x, p.y); });
  }
  await page.waitForTimeout(300);
  const lk1 = await counter();
  const keys1 = ['children', 'group', 'bodies', 'colliders', 'monsters', 'sceneEv', 'gameEv', 'worldEv'];
  const diff1 = keys1.filter((k) => lk1[k] !== lk0[k]);
  console.log('  leak before', JSON.stringify(lk0));
  console.log('  leak after ', JSON.stringify(lk1));
  C.check('100마리 생성·제거·사망 10회 반복: 오브젝트·물리 바디·충돌체·리스너 수 동일', diff1.length === 0, diff1.map((k) => `${k} ${lk0[k]}→${lk1[k]}`).join(', '));
  let r0 = null, r5 = null;
  for (let i = 0; i < 5; i++) {
    await tap(page, 'F9');
    await page.waitForFunction(() => window.__game.scene.isActive('GameScene'), null, { timeout: 5000 });
    await page.waitForTimeout(600);
    await install();
    const c = await counter();
    if (i === 0) r0 = c; if (i === 4) r5 = c;
  }
  const diff2 = keys1.filter((k) => r5[k] !== r0[k]);
  C.check('장면 재시작 5회: 오브젝트·물리 바디·충돌체·리스너 수 동일', diff2.length === 0, diff2.map((k) => `${k} ${r0[k]}→${r5[k]}`).join(', '));

  // ================================================================ 15. v0.0.3 검수 지적 회귀 (Codex, 커밋 520a3e4)
  await ev(() => T.instrument());
  // [P2-1] 정적 표적을 가로지르는 직선 이동·경로 단축 → 표적 왼쪽에 끼임
  const tg = await ev(() => {
    T.setup();
    const h = T.h(); h.stats.godMode = true;
    const t = h.targets.targets.find((x) => x.kind === 'normal' && Math.abs(x.feetX - 1136) < 1 && Math.abs(x.feetY - 890) < 1);
    if (!t) return null;
    T.placeP(1216, 885);
    const m = T.mon(1056, 885);
    const b = t.collider.body;
    const rect = { x: b.x, y: b.y, width: b.width, height: b.height };
    const nav = h.nav;
    const r = nav.findPath(1056, 885, 1216, 885);
    let crosses = false; let px = 1056, py = 885;
    const segHit = (x0, y0, x1, y1) => { // 선분-사각형 (여유 없음)
      const n = 64; for (let k = 0; k <= n; k++) { const x = x0 + (x1 - x0) * k / n, y = y0 + (y1 - y0) * k / n; if (x > rect.x && x < rect.x + rect.width && y > rect.y && y < rect.y + rect.height) return true; } return false; };
    if (r) for (const q of r.points) { if (segHit(px, py, q.x, q.y)) crosses = true; px = q.x; py = q.y; }
    return { rect, mon: !!m, clear: nav.clearLine(1056, 885, 1216, 885), n: r ? r.points.length : -1, crosses };
  });
  C.check('[검수 P2-1] 표적 (1136,890) 을 가로지르는 직선 검사 false, 경로가 표적을 지나지 않음', tg && tg.mon && !tg.clear && tg.n >= 2 && !tg.crosses, JSON.stringify(tg));
  await ev(() => T.startRec());
  const tgReach = await until(() => T.dist(T.m()) <= 40 || T.m().state === 'windup', null, 8000);
  {
    const rec = await ev(() => T.stopRec());
    const tSec = (rec[rec.length - 1].t - rec[0].t) / 1000;
    const inRect = rec.filter((f) => f.ms[0] && f.ms[0].bx < tg.rect.x + tg.rect.width && f.ms[0].bx + f.ms[0].bw > tg.rect.x && f.ms[0].by < tg.rect.y + tg.rect.height && f.ms[0].by + f.ms[0].bh > tg.rect.y).length;
    C.check('[검수 P2-1] 몬스터 (1056,885) → 플레이어 (1216,885): 표적을 우회해 공격 사거리 도달', tgReach && inRect === 0, `${tSec.toFixed(2)}s, 표적 바디 겹침 ${inRect}프레임`);
  }
  const tgDyn = await ev(() => {
    const h = T.h();
    const t = h.targets.targets.find((x) => x.kind === 'normal' && Math.abs(x.feetX - 1136) < 1);
    t.applyDamage(99999);
    return new Promise((res) => setTimeout(() => {
      const afterBreak = h.nav.clearLine(1056, 885, 1216, 885);
      T.s().resetTargets();
      setTimeout(() => res({ afterBreak, afterReset: h.nav.clearLine(1056, 885, 1216, 885), dyn: h.nav.dynamicRects.length }), 100);
    }, 100));
  });
  C.check('[검수 P2-1] 표적 파괴 → 길찾기에서 제거, 리셋 → 다시 막힘', tgDyn.afterBreak && !tgDyn.afterReset && tgDyn.dyn === 4, JSON.stringify(tgDyn));

  // [P2-2] 피격 경직이 끝날 때 시야 밖으로 이동한 플레이어의 새 좌표를 읽음
  for (const kind of ['권총 피격', '근접 넉백']) {
    await ev(() => { T.setup(); T.placeP(1758, 690); });
    await ev(() => { const m = T.mon(1680, 560); m.body.reset(1680, 560); m.senseLeft = 99; m.idleLeft = 99; });
    await frames(page, 3);
    const hit = await ev((kind) => {
      const m = T.m(); const p0 = T.pf();
      const los0 = T.h().obstacles.hasLineOfSight(m.feetX, m.feetY, p0.x, p0.y);
      const st0 = m.state;
      m.senseLeft = 0; // 이후 감지는 정상 주기로
      if (kind === '권총 피격') m.applyDamage(20); else m.applyKnockback(0, -1, 0);
      T.placeP(1811.333333, 690); // 벽 뒤로 이동 (대시 결과와 같은 위치)
      const p1 = T.pf();
      T.startRec();
      T.lsLog = [];
      T.lsHook = () => T.lsLog.push({ st: m.state, vis: m.visible, ls: m.lastSeen && { ...m.lastSeen } });
      T.s().events.on('postupdate', T.lsHook);
      return { st0, los0, p0, p1, los1: T.h().obstacles.hasLineOfSight(m.feetX, m.feetY, p1.x, p1.y) };
    }, kind);
    await page.waitForTimeout(500);
    const lsRes = await ev(() => { T.stopRec(); T.s().events.off('postupdate', T.lsHook); return T.lsLog; });
    const firstChase = lsRes.find((f) => f.st === 'chase');
    const leaked = lsRes.filter((f) => !f.vis && f.ls && Math.abs(f.ls.x - hit.p1.x) < 0.5 && Math.abs(f.ls.y - hit.p1.y) < 0.5).length;
    C.check(`[검수 P2-2] ${kind} 후 벽 뒤로 이동: 경직 종료 시 목표 = 피격 순간 위치, 시야 없이 새 좌표를 기록하지 않음`,
      hit.st0 === 'idle' && hit.los0 && !hit.los1 && firstChase && Math.abs(firstChase.ls.x - hit.p0.x) < 0.5 && Math.abs(firstChase.ls.y - hit.p0.y) < 0.5 && leaked === 0,
      JSON.stringify({ st0: hit.st0, los0: hit.los0, los1: hit.los1, hitPos: hit.p0, newPos: hit.p1, firstChase: firstChase && firstChase.ls, leaked }));
  }

  // [P3-5] 넉백 이동 중 AI OFF / 플레이어 사망 → 즉시 정지
  for (const cause of ['AI OFF', '플레이어 사망']) {
    await ev(([x, y]) => { T.setup(); T.placeP(x - 200, y); T.mon(x, y); }, [OPEN.x, OPEN.y]);
    await frames(page, 2);
    await ev(() => T.m().applyKnockback(1, 0, 300));
    await frames(page, 2);
    const k0 = await ev((cause) => { const h = T.h(); if (cause === 'AI OFF') h.debug.aiEnabled = false; else h.stats.damage(1000); return T.m().feetX; }, cause);
    await frames(page, 2);
    const k1 = await ev(() => ({ x: T.m().feetX, st: T.m().state, vx: T.m().body.velocity.x }));
    await page.waitForTimeout(300);
    const k2 = await ev(() => ({ x: T.m().feetX, st: T.m().state, vx: T.m().body.velocity.x }));
    C.check(`[검수 P3-5] 넉백 이동 중 ${cause} → 즉시 정지(대기, 속도 0, 이후 이동 없음)`, k1.st === 'idle' && k1.vx === 0 && Math.abs(k2.x - k1.x) < 0.01 && k1.x - k0 < 12, JSON.stringify({ k0, k1, k2 }));
    await ev(() => { T.h().debug.aiEnabled = true; T.s().resetPlayer(); });
  }

  // [P2-3] 다수 교전 몸 겹침 지속: 배치 위상 5종 × 60/30fps
  {
    const res = [];
    for (const fps of [60, 30]) for (const ph of [0, 0.13, 0.29, 0.41, 0.57]) {
      res.push(await ev(([fps, ph, ox, oy]) => new Promise((done) => {
        const g = window.__game; const s = T.s(); const h = T.h(); const lp = g.loop;
        const setFps = (f) => { lp.fpsLimit = f; lp.hasFpsLimit = f > 0; lp._limitRate = f > 0 ? 1000 / f : 0; lp.sleep(); lp.wake(); };
        setFps(fps === 30 ? 30 : 0);
        T.setup(); h.stats.godMode = true; T.placeP(ox, oy);
        for (let i = 0; i < 30; i++) { const a = (i / 30 + ph) * Math.PI * 2; const r = 200 + ((i + Math.round(ph * 10)) % 3) * 90; h.monsters.spawnNear(ox + Math.cos(a) * r, oy + Math.sin(a) * r, ox, oy); }
        for (const m of h.monsters.monsters) { m.playerRef = h.playerHurtable; m.raiseAlert(); m.senseLeft = Math.random() * 0.1; }
        const obs = h.obstacles.all();
        const run = new Map(); let longest = 0, maxO = 0, obsHit = 0, frames = 0; let last = performance.now(); const t0 = last;
        const f = () => {
          const now = performance.now(); const dt = (now - last) / 1000; last = now; frames++;
          const ms = h.monsters.monsters; const seen = new Set();
          for (let i = 0; i < ms.length; i++) {
            const a = ms[i].body;
            if (obs.some((o) => a.x + 0.5 < o.x + o.width && a.right - 0.5 > o.x && a.y + 0.5 < o.y + o.height && a.bottom - 0.5 > o.y)) obsHit++;
            for (let j = i + 1; j < ms.length; j++) {
              const b = ms[j].body;
              const o = Math.min(Math.min(a.right, b.right) - Math.max(a.x, b.x), Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y));
              if (o > 0) maxO = Math.max(maxO, o);
              if (o > 4) { const k = i + '-' + j; seen.add(k); const v = (run.get(k) || 0) + dt; run.set(k, v); longest = Math.max(longest, v); }
            }
          }
          for (const k of [...run.keys()]) if (!seen.has(k)) run.delete(k);
          if (now - t0 > 6000) {
            s.events.off('postupdate', f); setFps(0);
            const p = T.pf();
            done({ fps, ph, frames, longest: +longest.toFixed(3), maxO: +maxO.toFixed(2), obsHit, near: ms.filter((m) => Math.hypot(m.feetX - p.x, m.feetY - p.y) < 120).length });
          }
        };
        s.events.on('postupdate', f);
      }), [fps, ph, OPEN.x, OPEN.y]));
    }
    const worst = Math.max(...res.map((r) => r.longest));
    console.log('  군집', res.map((r) => `${r.fps}fps/${r.ph}: 최장 ${r.longest}s 최대 ${r.maxO}px 근접 ${r.near}`).join(' | '));
    C.check('[검수 P2-3] 30마리 교전 (배치 위상 5종 × 60/30fps): 같은 쌍의 4px 초과 겹침 0.5초 미만', worst < 0.5, `최장 ${worst}s`);
    C.check('[검수 P2-3] 겹침 해소 중 장애물 겹침 0, 전원 접근 (120px 이내 ≥ 20)', res.every((r) => r.obsHit === 0 && r.near >= 20), JSON.stringify(res.map((r) => [r.obsHit, r.near])));
  }

  // ================================================================ 16. v0.0.4 선행 검수 항목 (정적 검수 지적 → 재현 후 수정)
  {
    // [P1] 같은 프레임: 한 몬스터의 판정으로 플레이어가 죽으면, 같은 프레임에 뒤이어 갱신되는 몬스터는 판정·공격 준비를 하지 않는다
    const sf = await ev(([x, y]) => new Promise((done) => {
      const s = T.s(); const h = T.h();
      T.setup(); T.placeP(x, y); h.stats.godMode = false; h.debug.aiEnabled = true;
      h.stats.hp = 10;
      const ms = [h.monsters.spawnNear(x + 30, y, x, y), h.monsters.spawnNear(x - 30, y, x, y), h.monsters.spawnNear(x, y + 30, x, y)];
      requestAnimationFrame(() => {
        for (const m of ms.slice(0, 2)) { m.visible = true; m.lastSeen = { x, y }; m.enterWindup(Math.atan2(y - m.feetY, x - m.feetX), h.feedback); m.windupLeft = 0.001; }
        const m3 = ms[2]; m3.enterChase(); m3.visible = true; m3.seenX = x; m3.seenY = y; m3.senseLeft = 10;
        const before = ms.map((m) => m.attackCount);
        const f = () => { s.events.off('postupdate', f); done({ dead: h.stats.dead, attacks: ms.map((m, i) => m.attackCount - before[i]), states: ms.map((m) => m.state) }); };
        s.events.on('postupdate', f);
      });
    }), [OPEN.x, OPEN.y]);
    C.check('[v0.0.4 P1] 같은 프레임 사망 후 다른 몬스터 판정·공격 준비 없음 (판정 1회만, 나머지 즉시 대기)',
      sf.dead && sf.attacks[0] + sf.attacks[1] === 1 && sf.attacks[2] === 0 && sf.states.filter((s) => s === 'windup').length === 0, JSON.stringify(sf));

    // [P1] 예고 부채꼴 = 실제 피해 경계: 예고 원점·방향·반경 주변 격자점 전수 비교 (발 중심점 기준)
    const fan = await ev(([x, y]) => {
      const h = T.h(); T.setup(); T.placeP(x - 300, y); h.debug.aiEnabled = false; h.stats.godMode = false;
      const m = T.mon(x, y);
      const ang = 0.6; const half = Math.PI / 4; const R = 36;
      let n = 0, mismatch = 0; const bad = [];
      for (let dy = -44; dy <= 44; dy += 2) for (let dx = -44; dx <= 44; dx += 2) {
        T.s().resetPlayer(); T.placeP(m.feetX + dx, m.feetY + dy);
        const px = h.playerHurtable.feetX - m.feetX, py = h.playerHurtable.feetY - m.feetY;
        const d = Math.hypot(px, py);
        let da = Math.atan2(py, px) - ang; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
        // 경계에서 ±0.05px / ±0.001rad 이내는 부동소수 경계라 제외
        if (Math.abs(d - R) < 0.05 || (d > 0.5 && Math.abs(Math.abs(da) - half) < 1e-3)) continue;
        const inTele = d <= R && (d < 1e-6 || Math.abs(da) <= half);
        const hp0 = h.stats.hp; const a = T.strikeAt(m, ang);
        n++; if (a.hit !== inTele || (hp0 - h.stats.hp > 0) !== inTele) { mismatch++; if (bad.length < 3) bad.push([dx, dy, inTele, a.hit]); }
      }
      return { n, mismatch, bad };
    }, [OPEN.x, OPEN.y]);
    C.check('[v0.0.4 P1] 예고 부채꼴 안 ⇔ 피해 (격자점 전수, 발 중심 기준)', fan.n > 1500 && fan.mismatch === 0, JSON.stringify(fan));

    // [P2] 공격 준비 중 원점 고정: 30마리 교전에서 준비 중 이동 0, 예고 원점 = 판정 원점
    const wl = await ev(([x, y]) => new Promise((done) => {
      const s = T.s(); const h = T.h(); T.setup(); T.placeP(x, y); h.stats.godMode = true; h.debug.aiEnabled = true;
      for (let i = 0; i < 30; i++) { const a = (i / 30) * Math.PI * 2; h.monsters.spawnNear(x + Math.cos(a) * 120, y + Math.sin(a) * 120, x, y); }
      for (const m of h.monsters.monsters) { m.playerRef = h.playerHurtable; m.raiseAlert(); }
      const st = new Map(); let maxShift = 0, strikes = 0, originDiff = 0, teleDiff = 0;
      const t0 = performance.now();
      const f = () => {
        for (const m of h.monsters.monsters) {
          if (m.state === 'windup') {
            if (!st.has(m)) st.set(m, [m.feetX, m.feetY, m.attackCount]);
            const v = st.get(m);
            maxShift = Math.max(maxShift, Math.hypot(m.feetX - v[0], m.feetY - v[1]));
            teleDiff = Math.max(teleDiff, Math.hypot(m.attackX - v[0], m.attackY - v[1]));
          } else if (st.has(m)) {
            const v = st.get(m);
            if (m.attackCount > v[2] && m.lastAttack) { strikes++; originDiff = Math.max(originDiff, Math.hypot(m.lastAttack.x - v[0], m.lastAttack.y - v[1])); }
            st.delete(m);
          }
        }
        if (performance.now() - t0 > 5000) { s.events.off('postupdate', f); done({ strikes, maxShift: +maxShift.toFixed(3), originDiff, teleDiff }); }
      };
      s.events.on('postupdate', f);
    }), [OPEN.x, OPEN.y]);
    C.check('[v0.0.4 P2] 공격 준비 중 밀림 없음·예고 원점 = 판정 원점 (30마리 교전)', wl.strikes >= 20 && wl.maxShift < 0.5 && wl.originDiff === 0 && wl.teleDiff === 0, JSON.stringify(wl));

    // [P2] A* 힙: 무작위 300쌍의 경로 비용 = 다익스트라 최단 비용
    const heap = await ev(() => {
      const nav = T.h().nav; const cols = nav.cols, rows = nav.rows;
      let seed = 12345; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
      const walk = nav.walkableTiles();
      const DX = [1, -1, 0, 0, 1, 1, -1, -1], DY = [0, 0, 1, -1, 1, -1, 1, -1];
      const dijkstra = (s, t) => {
        const dist = new Float64Array(cols * rows).fill(Infinity); const done = new Uint8Array(cols * rows); dist[s] = 0;
        const q = [[0, s]];
        while (q.length) {
          let bi = 0; for (let i = 1; i < q.length; i++) if (q[i][0] < q[bi][0]) bi = i;
          const [d, u] = q[bi]; q[bi] = q[q.length - 1]; q.pop();
          if (done[u]) continue; done[u] = 1; if (u === t) return d;
          const ux = u % cols, uy = (u - ux) / cols;
          for (let k = 0; k < 8; k++) {
            const nx = ux + DX[k], ny = uy + DY[k];
            if (!nav.isWalkable(nx, ny) || (k >= 4 && (!nav.isWalkable(ux + DX[k], uy) || !nav.isWalkable(ux, uy + DY[k])))) continue;
            const v = ny * cols + nx; const nd = d + (k >= 4 ? Math.SQRT2 : 1);
            if (nd < dist[v]) { dist[v] = nd; q.push([nd, v]); }
          }
        }
        return Infinity;
      };
      let n = 0, worse = 0, maxDiff = 0, nullReachable = 0, nullUnreachable = 0;
      for (let i = 0; i < 300; i++) {
        const A = walk[Math.floor(rnd() * walk.length)], B = walk[Math.floor(rnd() * walk.length)];
        const a = nav.tileCenter(A.x, A.y), b = nav.tileCenter(B.x, B.y);
        const opt = dijkstra(A.y * cols + A.x, B.y * cols + B.x);
        if (!nav.findPath(a.x, a.y, b.x, b.y)) {
          // (v0.0.4 검수 보강) 도달 가능한데 null 이면 실패로 집계 (건너뛰지 않음)
          if (opt < Infinity) nullReachable++; else nullUnreachable++;
          continue;
        }
        const got = nav.g[B.y * cols + B.x];
        n++; if (got > opt + 1e-3) { worse++; maxDiff = Math.max(maxDiff, got - opt); }
      }
      return { n, worse, maxDiff, nullReachable, nullUnreachable };
    });
    C.check('[v0.0.4 P2] A* 경로 비용 = 최단 비용 (무작위 300쌍, 수정 전 12쌍 최대 0.83타일 초과)', heap.n >= 250 && heap.worse === 0 && heap.nullReachable === 0, JSON.stringify(heap));

    // [P3] 걷기 애니메이션 시간 = 실제 dt 합 (30fps 제한에서도)
    const anim = await ev(([x, y]) => new Promise((done) => {
      const s = T.s(); const h = T.h(); T.setup(); T.placeP(x - 300, y); h.debug.aiEnabled = true;
      const m = T.mon(x, y);
      const loop = window.__game.loop; const setFps = (v) => { loop.fpsLimit = v; loop.hasFpsLimit = v > 0; loop._limitRate = v > 0 ? 1000 / v : 0; loop.sleep(); loop.wake(); };
      setFps(30);
      // 프레임별 비교 (FPS 전환 직후 3프레임 제외): 애니메이션 시간 증가량 = 그 프레임 dt
      let prev = null; let n = 0; let maxDiff = 0; let sum = 0;
      const f = (_t, delta) => {
        n++;
        if (n > 3 && prev !== null) { const dt = Math.min(delta, 50) / 1000; sum += dt; maxDiff = Math.max(maxDiff, Math.abs(m.animTime - prev - dt)); }
        prev = m.animTime;
        if (n >= 33) { s.events.off('postupdate', f); setFps(0); done({ frames: n - 4, sum: +sum.toFixed(4), maxDiff }); }
      };
      s.events.on('postupdate', f);
    }), [OPEN.x, OPEN.y]);
    C.check('[v0.0.4 P3] 몬스터 애니메이션 시간 = 실제 프레임 시간 합 (30fps)', anim.maxDiff < 1e-6 && anim.sum > 0.8, JSON.stringify(anim));
  }

  // ================================================================ 콘솔
  C.check('콘솔 오류·경고 없음', errors.length === 0, errors.slice(0, 5).join(' | '));
  const ok = C.summary();
  await browser.close();
  process.exit(ok ? 0 : 1);
})();
