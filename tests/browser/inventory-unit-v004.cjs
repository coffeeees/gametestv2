// v0.0.4 인벤토리 데이터 계층 단위 테스트 (InventoryService 를 Vite 개발 서버에서 직접 import)
// 사용: npm run dev 실행 후  node tests/browser/inventory-unit-v004.cjs [URL]
const { openGame, Checker } = require('./helpers.cjs');

const URL = process.argv[2] || 'http://localhost:5173/';

(async () => {
  const { browser, page, errors } = await openGame(URL);
  const C = new Checker();
  const R = await page.evaluate(async () => {
    const M = await import('/src/items/InventoryService.ts');
    const L = await import('/src/items/Loot.ts');
    const S = await import('/src/config/ItemSettings.ts');
    const out = {};
    const svc = () => new M.InventoryService();
    const BP = M.BACKPACK_ID;
    const snap = (s) => JSON.stringify(s.containerIds.map((id) => [id, s.container(id).stacks.map((st) => [st.instanceId, st.itemId, st.qty, st.x, st.y, st.rotated]).sort()]).concat([[...s.drops.values()].map((d) => [d.id, d.itemId, d.qty])]));
    const only = (s, itemId) => s.backpack.stacks.filter((st) => st.itemId === itemId);

    // ---------------- 격자
    {
      const s = svc();
      s.grant(BP, 'scrap', 1); // (0,0)
      const sc = s.backpack.stacks[0].instanceId;
      out.corner = s.move(sc, BP, 5, 4, false).ok && s.findStack(sc).x === 5 && s.findStack(sc).y === 4;
      out.outRight = s.move(sc, BP, 6, 4, false).reason;
      out.outNeg = s.move(sc, BP, -1, 0, false).reason;
      out.nonInt = s.move(sc, BP, 1.5, 0, false).reason;
      s.grant(BP, 'mechanical_parts', 1); // 2x2
      const mp = only(s, 'mechanical_parts')[0].instanceId;
      out.parts55 = s.move(mp, BP, 5, 3, false).reason; // 2x2 가 오른쪽 밖
      out.parts43 = s.move(mp, BP, 4, 3, false).reason; // (5,4) 의 고철과 겹침
      out.partsRotSame = (() => { const a = s.findStack(mp); return s.move(mp, BP, a.x, a.y, true).reason; })(); // 정사각형 회전 = 같은 점유 → 변경 없음 아님(회전 플래그만) → 허용
      s.grant(BP, 'wood', 1);
      const wd = only(s, 'wood')[0].instanceId;
      const before = snap(s);
      out.woodRotOut = s.move(wd, BP, 4, 0, true).reason; // 3x1 이 x=4 에서 밖
      out.woodRot = s.move(wd, BP, 3, 0, true).ok && M.stackDims(s.findStack(wd)).w === 3;
      out.woodUnrotBottom = s.move(wd, BP, 0, 3, false).reason; // 1x3 이 y=3 에서 밖
      const b2 = snap(s);
      out.overlapReject = s.move(wd, BP, 1, 0, false).reason; // 기계 부품(0,0 2x2)과 겹침
      out.overlapKeeps = snap(s) === b2;
      const w = s.findStack(wd);
      out.samePosNoop = s.move(wd, BP, w.x, w.y, w.rotated).reason;
      out.shiftSelf = s.move(wd, BP, w.x - 1, w.y, w.rotated).ok; // 자기 영역과 겹치는 이동 (원본 영역 제외)
      out.validA = s.validate();
      void before;
    }
    // ---------------- 중첩
    {
      const s = svc();
      s.grant(BP, 'scrap', 70);
      out.distribute = only(s, 'scrap').map((st) => st.qty).sort((a, b) => b - a);
      const s2 = svc();
      s2.grant(BP, 'scrap', 20);
      s2.grant(BP, 'scrap', 25); // 기존 20 → 30, 나머지 15 새 스택
      out.fillFirst = only(s2, 'scrap').map((st) => st.qty).sort((a, b) => b - a);
      // 드래그 합치기: 25 를 28 에 → 30 + 원본 23 남음
      const s3 = svc();
      s3.ensureContainer('c1', 'crate', '상자', 4, 3);
      s3.grant('c1', 'scrap', 25);
      s3.grant(BP, 'scrap', 28);
      const src = s3.container('c1').stacks[0].instanceId;
      const dst = only(s3, 'scrap')[0];
      const r = s3.move(src, BP, dst.x, dst.y, false);
      out.mergeRemain = { moved: r.moved, dst: s3.findStack(dst.instanceId).qty, src: s3.findStack(src)?.qty, reason: r.reason };
      out.mergeFull = s3.move(src, BP, dst.x, dst.y, false).reason;
      // 다른 아이템끼리 합치기 금지
      s3.grant('c1', 'bandage', 1);
      const bd = s3.container('c1').stacks.find((st) => st.itemId === 'bandage').instanceId;
      const b3 = snap(s3);
      out.diffMerge = s3.move(bd, BP, dst.x, dst.y, false).reason;
      out.diffKeeps = snap(s3) === b3;
      out.totals = [s3.totalQty('scrap'), s3.ledgerQty('scrap')];
      out.validB = s3.validate();
    }
    // ---------------- 분할
    {
      const s = svc();
      s.grant(BP, 'scrap', 10);
      const id = s.backpack.stacks[0].instanceId;
      const b = snap(s);
      out.splitBad = [0, -1, 1.5, 10, 11, NaN].map((q) => s.split(id, q).reason);
      out.splitBadKeeps = snap(s) === b;
      const r = s.split(id, 3);
      out.splitOk = r.ok && s.findStack(id).qty === 7 && s.findStack(r.createdId).qty === 3;
      // 지정 위치 분할: 다른 아이템 위면 거절, 원본 유지
      s.grant(BP, 'bandage', 1);
      const band = only(s, 'bandage')[0];
      const b2 = snap(s);
      out.splitOccupied = s.split(id, 2, { cid: BP, x: band.x, y: band.y, rotated: false }).reason;
      out.splitOccupiedKeeps = snap(s) === b2;
      // 공간 부족: 가득 찬 배낭에서 위치 없는 분할 → 원본 유지
      const f = svc();
      f.grant(BP, 'scrap', 30 * 30); // 30칸 × 30개 = 가득 (무게 180kg 이지만 한도 37.5kg 에서 잘림)
      out.fullWeightCut = f.weightG();
      const g = svc();
      g.ensureContainer('box', 'crate', '상자', 2, 1);
      g.grant('box', 'scrap', 30);
      g.grant('box', 'bandage', 5);
      const sid = g.container('box').stacks.find((st) => st.itemId === 'scrap').instanceId;
      const b3 = snap(g);
      out.splitNoSpace = g.split(sid, 5).reason;
      out.splitNoSpaceKeeps = snap(g) === b3;
      out.validC = s.validate();
    }
    // ---------------- 자동 정리
    {
      const s = svc();
      const grants = [['wood', 3], ['scrap', 12], ['mechanical_parts', 2], ['bandage', 2], ['scrap', 5], ['anomaly_crystal', 2], ['wood', 2]];
      for (const [i, q] of grants) s.grant(BP, i, q);
      // 흩어 놓기: 고철 스택을 나눠 여러 개로
      const sc = only(s, 'scrap')[0].instanceId;
      s.split(sc, 4);
      const w0 = s.weightG(); const q0 = S.ITEM_IDS.map((i) => s.totalQty(i)).join();
      const r1 = s.sort(BP);
      const lay1 = snap(s);
      const r2 = s.sort(BP);
      const lay2 = snap(s);
      out.sortOk = r1.ok && r2.ok;
      out.sortSame = s.weightG() === w0 && S.ITEM_IDS.map((i) => s.totalQty(i)).join() === q0;
      out.sortStable = lay1 === lay2;
      out.sortMerged = only(s, 'scrap').length; // 17 → 1 스택
      out.validD = s.validate();
      // 실패 원상복구: 4×4 바람개비 배치 (목재 1×3 네 개 + 기계 부품 2×2) — 전수 탐색으로 찾은, 정리 규칙으로는 다시 채울 수 없는 배치
      const k = svc();
      k.ensureContainer('x', 'crate', 'x', 4, 4);
      k.ensureContainer('st', 'crate', 'st', 10, 10);
      const place = [['wood', 0, 0, false], ['wood', 1, 0, true], ['mechanical_parts', 1, 1, false], ['wood', 3, 1, false], ['wood', 0, 3, true]];
      let placedAll = true;
      for (const [id, x, y, rot] of place) {
        const g = k.grant('st', id, S.ITEM_DEFS[id].maxStack); // 꽉 찬 스택 → 합쳐지지 않음
        const st = k.container('st').stacks.find((q) => q.itemId === id);
        if (!g.ok || !k.move(st.instanceId, 'x', x, y, rot).ok) placedAll = false;
      }
      const b = snap(k); const kw0 = k.weightG('x');
      const r = k.sort('x');
      out.sortFail = { placedAll, full: k.occupiedCells('x'), ok: r.ok, reason: r.reason, kept: snap(k) === b, weight: k.weightG('x') === kw0, valid: k.validate() };
    }
    // ---------------- 무게
    {
      const s = svc();
      out.tiers = [0, 25000, 25001, 30000, 30001, 37500, 37501].map((g) => [g, s.tier(g).key, s.tier(g).speedMul, s.tier(g).sprintSpMul]);
      // 37,400g (고철 187) → 붕대 1 (100g) 허용 = 37,500 → 추가 붕대 거절
      const a = s.grant(BP, 'scrap', 187);
      out.w37400 = [a.moved, s.weightG()];
      const d1 = s.spawnDrop('bandage', 2, 0, 0).createdId;
      const p1 = s.pickupDrop(d1);
      out.pick37500 = { moved: p1.moved, reason: p1.reason, weight: s.weightG(), left: s.drop(d1)?.qty };
      const p2 = s.pickupDrop(d1);
      out.pickOver = { ok: p2.ok, reason: p2.reason, weight: s.weightG(), left: s.drop(d1)?.qty };
      // 부분 획득: 무게로 일부만
      const s2 = svc();
      s2.grant(BP, 'scrap', 180); // 36,000g
      const d2 = s2.spawnDrop('mechanical_parts', 3, 0, 0).createdId; // 800g × 3
      const p3 = s2.pickupDrop(d2);
      out.partialWeight = { moved: p3.moved, reason: p3.reason, left: s2.drop(d2)?.qty, weight: s2.weightG() };
      // 다른 컨테이너 → 배낭 드래그도 무게 한도 (부분)
      s2.ensureContainer('c', 'crate', '상자', 4, 3);
      s2.grant('c', 'wood', 5); // 500g × 5
      const wid = s2.container('c').stacks[0].instanceId;
      const r = s2.move(wid, BP, 5, 2, false); // 36,800g → 목재(500g) 1개만
      out.dragWeight = { ok: r.ok, reason: r.reason, moved: r.moved };
      // 배낭 내부 이동·정리는 한도 근처에서도 허용
      const s3 = svc(); s3.grant(BP, 'scrap', 187); s3.grant(BP, 'bandage', 1);
      const inner = s3.backpack.stacks[0];
      out.innerMoveAtLimit = s3.move(inner.instanceId, BP, 5, 4, false).ok && s3.sort(BP).ok && s3.weightG() === 37500;
      // 상자에는 무게 제한 없음
      const s4 = svc(); s4.ensureContainer('big', 'crate', '상자', 10, 10); s4.grant('big', 'scrap', 3000);
      out.crateNoLimit = s4.weightG('big');
      // 무게 감소 즉시 반영
      out.weightDrop = [s3.tier().key];
      for (let i = 0; i < 3; i++) { s3.discard(s3.backpack.stacks[0].instanceId, undefined, { x: 1, y: 1 }); out.weightDrop.push(s3.tier().key + ':' + s3.weightG()); }
      out.validE = s.validate() || s2.validate() || s3.validate();
    }
    // ---------------- 빠른 이동·모두 획득·버리기·사용
    {
      const s = svc();
      s.ensureContainer('c', 'crate', '상자', 4, 3);
      s.grant('c', 'scrap', 6); s.grant('c', 'wood', 3); s.grant('c', 'mechanical_parts', 2); s.grant('c', 'bandage', 1);
      s.grant(BP, 'scrap', 28);
      const sc = s.container('c').stacks.find((st) => st.itemId === 'scrap').instanceId;
      const q = s.quickMove(sc, BP);
      out.quick = { moved: q.moved, bp: only(s, 'scrap').map((st) => st.qty).sort((a, b) => b - a) };
      const ta = s.takeAll('c', BP);
      out.takeAll = { ok: ta.ok, moved: ta.moved, left: s.container('c').stacks.length };
      const empty = s.takeAll('c', BP);
      out.takeAllEmpty = empty.reason;
      // 모두 획득 부분 성공: 배낭이 거의 가득
      const p = svc(); p.ensureContainer('c', 'crate', '상자', 4, 3);
      p.grant(BP, 'bandage', 140); // 붕대 28스택 = 28칸 (14kg), 빈 칸 2
      out.prefill = [p.weightG(), p.occupiedCells(BP)];
      p.grant('c', 'scrap', 6); p.grant('c', 'mechanical_parts', 1); p.grant('c', 'bandage', 2);
      const t2 = p.takeAll('c', BP);
      out.takeAllPartial = { ok: t2.ok, moved: t2.moved, requested: t2.requested, reason: t2.reason, left: p.container('c').stacks.map((st) => st.itemId + 'x' + st.qty) };
      // 버리기: 위치 없으면 실패·원본 유지
      const b = snap(p);
      const bid = only(p, 'bandage')[0].instanceId;
      out.discardNoSpot = p.discard(bid, undefined, null).reason;
      out.discardKeeps = snap(p) === b;
      const d = p.discard(bid, 4, { x: 10, y: 20 });
      out.discardPart = { ok: d.ok, left: p.findStack(bid).qty, drop: p.drop(d.createdId) && p.drop(d.createdId).qty };
      out.discardBad = [0, -2, 2.5, 99].map((n) => p.discard(bid, n, { x: 0, y: 0 }).reason);
      // 다시 획득
      const re = p.pickupDrop(d.createdId);
      out.repick = { ok: re.ok, moved: re.moved, gone: !p.drop(d.createdId) };
      // 사용: 붕대
      const u = svc(); u.grant(BP, 'bandage', 2);
      const bandId = only(u, 'bandage')[0].instanceId;
      const tgt = { hp: 90, maxHp: 100, dead: false, heal(n) { const a = Math.min(n, this.maxHp - this.hp); this.hp += a; return a; } };
      const u1 = u.use(bandId, tgt);
      out.use1 = { ok: u1.ok, hp: tgt.hp, left: u.findStack(bandId).qty, ledger: u.ledgerQty('bandage') };
      const u2 = u.use(bandId, tgt); // HP 가득 → 소비 안 함
      out.useFull = { reason: u2.reason, left: u.findStack(bandId).qty };
      tgt.hp = 0; tgt.dead = true;
      out.useDead = { reason: u.use(bandId, tgt).reason, left: u.findStack(bandId).qty };
      tgt.hp = 10; tgt.dead = false;
      const u3 = u.use(bandId, tgt);
      const u4 = u.use(bandId, tgt); // 스택 소진 후 같은 id 재사용 → 없음
      out.useLast = { u3: u3.ok, hp: tgt.hp, u4: u4.reason, gone: !u.findStack(bandId) };
      out.useScrap = (() => { u.grant(BP, 'scrap', 1); return u.use(only(u, 'scrap')[0].instanceId, { hp: 1, maxHp: 100, dead: false, heal() { return 0; } }).reason; })();
      // 재진입: 트랜잭션 처리 중 다른 트랜잭션 → busy
      const z = svc(); z.grant(BP, 'bandage', 3);
      const zid = z.backpack.stacks[0].instanceId;
      let inner = null;
      const zt = { hp: 10, maxHp: 100, dead: false, heal(n) { this.hp += n; return n; } };
      // 회복 콜백 안에서 다시 사용 요청 (중복 이벤트 모사): 회복은 커밋 뒤에 적용되므로 busy 가 아니라 별도 1개 소비
      zt.heal = function (n) { this.hp += n; if (inner === null) inner = z.use(zid, { ...zt, heal() { return 0; } }).ok; return n; };
      z.use(zid, zt);
      out.reentry = { inner, left: z.findStack(zid).qty };
      // 트랜잭션 콜백 안의 재진입은 busy (내부 tx 직접 호출)
      out.busy = (() => { let r = null; z.tx(0, () => { r = z.grant(BP, 'scrap', 1).reason; return { ok: false, moved: 0, requested: 0, reason: 'noop' }; }); return r; })();
      out.validF = s.validate() || p.validate() || u.validate() || z.validate();
    }
    // ---------------- 드롭 판정 분포
    {
      let seed = 99; const rng = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
      const n = 20000; const cnt = { scrap: 0, mechanical_parts: 0, anomaly_crystal: 0, bandage: 0 }; let scrapMin = 99, scrapMax = 0;
      for (let i = 0; i < n; i++) for (const e of L.rollMonsterLoot(rng)) { cnt[e.itemId]++; if (e.itemId === 'scrap') { scrapMin = Math.min(scrapMin, e.qty); scrapMax = Math.max(scrapMax, e.qty); } }
      out.loot = { scrap: cnt.scrap / n, parts: cnt.mechanical_parts / n, crystal: cnt.anomaly_crystal / n, bandage: cnt.bandage / n, scrapMin, scrapMax };
      // 상자 내용물이 4x3 격자에 항상 다 들어가는지 (1000회)
      let fitAll = true;
      for (let i = 0; i < 1000; i++) {
        const s = svc(); s.ensureContainer('c', 'crate', '상자', 4, 3);
        const loot = L.rollCrateLoot(rng).sort((a, b) => S.ITEM_DEFS[b.itemId].w * S.ITEM_DEFS[b.itemId].h - S.ITEM_DEFS[a.itemId].w * S.ITEM_DEFS[a.itemId].h);
        for (const e of loot) { const r = s.grant('c', e.itemId, e.qty); if (r.moved !== e.qty) fitAll = false; }
      }
      out.crateFit = fitAll;
    }
    // ---------------- (v0.0.4 검수 3) 읽기 API 반환값으로 내부 상태 변경 불가
    {
      const s = svc();
      s.grant(BP, 'scrap', 1);
      s.spawnDrop('wood', 2, 10, 10);
      const v0 = s.version; const before = snap(s);
      const tries = {};
      // 동결 객체 대입은 엄격 모드(앱 코드·모듈)에서 TypeError, 비엄격(콘솔)에서는 무시된다 → 둘 다 '차단', 판정은 실제 상태 비교
      const attempt = (name, fn) => {
        try { fn(); tries[name] = snap(s) === before && s.totalQty('scrap') === 1 && s.totalQty('wood') === 2 ? 'blocked' : 'CHANGED'; }
        catch (e) { tries[name] = e instanceof TypeError ? 'blocked' : String(e); }
      };
      attempt('backpack.qty', () => { s.backpack.stacks[0].qty = 2; });
      attempt('container.x', () => { s.container(BP).stacks[0].x = 3; });
      attempt('findStack.qty', () => { s.findStack(s.backpack.stacks[0].instanceId).qty = 9; });
      attempt('stacks.push', () => { s.backpack.stacks.push({ ...s.backpack.stacks[0], instanceId: 'x' }); });
      attempt('stacks.splice', () => { s.backpack.stacks.splice(0, 1); });
      attempt('container.cols', () => { s.backpack.cols = 99; });
      attempt('drop.qty', () => { s.drop([...s.drops.keys()][0]).qty = 5; });
      attempt('drops.delete', () => { if (typeof s.drops.delete !== 'function') throw new TypeError('no delete'); s.drops.delete([...s.drops.keys()][0]); });
      attempt('drops.set', () => { if (typeof s.drops.set !== 'function') throw new TypeError('no set'); s.drops.set('d', {}); });
      out.sealTries = tries;
      out.sealStrict = (() => { 'use strict'; try { s.backpack.stacks[0].qty = 7; return 'no-throw'; } catch (e) { return e instanceof TypeError ? 'TypeError' : String(e); } })();
      out.sealUnchanged = snap(s) === before && s.version === v0 && s.totalQty('scrap') === 1 && s.ledgerQty('scrap') === 1 && s.validate() === null;
      // 이후 트랜잭션은 정상 (봉인이 정상 변경을 막지 않음)
      const r = s.grant(BP, 'scrap', 3);
      out.sealAfterTx = r.ok && s.totalQty('scrap') === 4 && s.validate() === null && Object.isFrozen(s.backpack.stacks[0]);
    }
    // 바닥 아이템도 최대 겹침 이하 (40개 드롭 → 30 + 10)
    {
      const s = svc();
      s.spawnDrop('scrap', 40, 5, 5);
      out.dropStack = [...s.drops.values()].map((d) => d.qty).sort((a, b) => b - a).join() + '|' + s.validate();
    }
    return out;
  });

  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  // 격자
  C.check('격자: 6×5 경계 (5,4) 배치 / (6,4)·(-1,0)·소수 좌표 거절', R.corner && R.outRight === 'out_of_bounds' && R.outNeg === 'out_of_bounds' && R.nonInt === 'out_of_bounds', JSON.stringify([R.corner, R.outRight, R.outNeg, R.nonInt]));
  C.check('격자: 2×2 가 격자 밖이면 거절, 다른 아이템과 겹치면 거절', R.parts55 === 'out_of_bounds' && R.parts43 === 'occupied', `${R.parts55} ${R.parts43}`);
  C.check('회전: 1×3 → 3×1 (x=4 밖 거절, x=3 허용), 세로 1×3 은 y=3 밖', R.woodRotOut === 'out_of_bounds' && R.woodRot && R.woodUnrotBottom === 'out_of_bounds', JSON.stringify([R.woodRotOut, R.woodRot, R.woodUnrotBottom]));
  C.check('겹침 거절 시 원본 유지, 같은 위치 no-op, 자기 영역과 겹치는 이동 허용', R.overlapReject === 'occupied' && R.overlapKeeps && R.samePosNoop === 'noop' && R.shiftSelf, JSON.stringify([R.overlapReject, R.overlapKeeps, R.samePosNoop, R.shiftSelf]));
  // 중첩
  C.check('중첩: 고철 70 → 30/30/10 분배, 20+25 → 기존 스택 먼저 30/15', eq(R.distribute, [30, 30, 10]) && eq(R.fillFirst, [30, 15]), JSON.stringify([R.distribute, R.fillFirst]));
  C.check('합치기: 25 → 28 위로 = 30, 원본 23 남음 / 가득 찬 스택에 합치기 거절', R.mergeRemain.moved === 2 && R.mergeRemain.dst === 30 && R.mergeRemain.src === 23 && R.mergeFull === 'merge_full', JSON.stringify([R.mergeRemain, R.mergeFull]));
  C.check('서로 다른 아이템 합치기 금지 (원본 유지), 총수량 = 기록', R.diffMerge === 'occupied' && R.diffKeeps && R.totals[0] === R.totals[1] && R.totals[0] === 53, JSON.stringify([R.diffMerge, R.diffKeeps, R.totals]));
  // 분할
  C.check('분할: 0/음수/소수/전체/초과/NaN 거절, 원본 유지', R.splitBad.every((r) => r === 'invalid_qty') && R.splitBadKeeps, JSON.stringify(R.splitBad));
  C.check('분할 성공 10 → 7 + 3', R.splitOk);
  C.check('분할 위치에 다른 아이템 → 거절·원본 유지 / 빈 칸 없음 → 거절·원본 유지', R.splitOccupied === 'occupied' && R.splitOccupiedKeeps && R.splitNoSpace === 'no_space' && R.splitNoSpaceKeeps, JSON.stringify([R.splitOccupied, R.splitNoSpace]));
  // 정리
  C.check('자동 정리: 무게·아이템별 총수량 동일, 같은 아이템 합침', R.sortOk && R.sortSame && R.sortMerged === 1, JSON.stringify([R.sortOk, R.sortSame, R.sortMerged]));
  C.check('자동 정리 반복 실행 시 같은 배치 (안정성)', R.sortStable);
  C.check('자동 정리 실패 (4×4 바람개비 배치) → 거절, 배치·수량·무게 원상 유지', R.sortFail.placedAll && R.sortFail.full === 16 && !R.sortFail.ok && R.sortFail.reason === 'no_space' && R.sortFail.kept && R.sortFail.weight && !R.sortFail.valid, JSON.stringify(R.sortFail));
  // 무게
  const T = Object.fromEntries(R.tiers.map((t) => [t[0], t.slice(1)]));
  C.check('무게 구간: 25,000 정상 / 25,001 과적 / 30,000 과적 / 30,001 심각 / 37,500 심각 / 37,501 한도 초과',
    T[0][0] === 'normal' && T[25000][0] === 'normal' && T[25001][0] === 'over' && T[30000][0] === 'over' && T[30001][0] === 'heavy' && T[37500][0] === 'heavy' && T[37501][0] === 'max', JSON.stringify(R.tiers));
  C.check('배율: 정상 1.0/1.0, 과적 0.9/1.25, 심각 0.75/1.5', eq(T[25000].slice(1), [1, 1]) && eq(T[25001].slice(1), [0.9, 1.25]) && eq(T[30001].slice(1), [0.75, 1.5]), JSON.stringify(R.tiers));
  C.check('37,400g 에서 붕대 2개 획득 시도 → 1개만 (37,500g), 나머지 바닥 유지', R.w37400[1] === 37400 && R.pick37500.moved === 1 && R.pick37500.weight === 37500 && R.pick37500.left === 1 && R.pick37500.reason === 'overweight', JSON.stringify([R.w37400, R.pick37500]));
  C.check('37,500g 에서 추가 획득 거절 (37,501g 이상 불가)', !R.pickOver.ok && R.pickOver.reason === 'overweight' && R.pickOver.weight === 37500 && R.pickOver.left === 1, JSON.stringify(R.pickOver));
  C.check('무게 부분 획득: 36,000g + 기계 부품(800g) 3개 → 1개만, 2개 남음', R.partialWeight.moved === 1 && R.partialWeight.left === 2 && R.partialWeight.weight === 36800, JSON.stringify(R.partialWeight));
  C.check('상자 → 배낭 드래그도 무게 한도까지만 (부분 이동)', R.dragWeight.ok && R.dragWeight.moved === 1 && R.dragWeight.reason === 'overweight', JSON.stringify(R.dragWeight));
  C.check('한도에서도 배낭 내부 이동·정리 가능, 상자는 무게 제한 없음', R.innerMoveAtLimit && R.crateNoLimit === 600000, JSON.stringify([R.innerMoveAtLimit, R.crateNoLimit]));
  C.check('지급도 한도에서 잘림 (고철 900 지급 → 37,400g)', R.fullWeightCut === 37400, String(R.fullWeightCut));
  C.check('무게 감소 즉시 구간 반영 (버리기 3회: 심각 → 심각 31.5kg → 과적 25.5kg → 정상 19.5kg)', JSON.stringify(R.weightDrop) === JSON.stringify(['heavy', 'heavy:31500', 'over:25500', 'normal:19500']), JSON.stringify(R.weightDrop));
  // 이동·사용
  C.check('빠른 이동: 기존 스택 남은 용량 먼저 (28+2), 나머지 4 새 스택', eq(R.quick.bp, [30, 4]) && R.quick.moved === 6, JSON.stringify(R.quick));
  C.check('모두 획득 → 상자 비움, 빈 상자에서 다시 → 변경 없음', R.takeAll.ok && R.takeAll.left === 0 && R.takeAllEmpty === 'noop', JSON.stringify([R.takeAll, R.takeAllEmpty]));
  C.check('모두 획득 부분 성공: 들어가는 만큼만, 나머지 상자에 유지', R.takeAllPartial.ok && R.takeAllPartial.moved > 0 && R.takeAllPartial.moved < R.takeAllPartial.requested && R.takeAllPartial.left.length > 0, JSON.stringify([R.prefill, R.takeAllPartial]));
  C.check('모두 획득 부분 성공 상세: 빈 칸 2 → 고철 6·붕대 2 이동, 기계 부품(2×2) 남음', R.takeAllPartial.moved === 8 && JSON.stringify(R.takeAllPartial.left) === JSON.stringify(['mechanical_partsx1']) && R.takeAllPartial.reason === 'no_space', JSON.stringify(R.takeAllPartial));
  C.check('버리기: 위치 없음 → 실패·원본 유지, 잘못된 수량 거절', R.discardNoSpot === 'no_world_spot' && R.discardKeeps && R.discardBad.every((r) => r === 'invalid_qty'), JSON.stringify([R.discardNoSpot, R.discardBad]));
  C.check('버리기 4개 → 원본 1, 바닥 4 → 다시 획득', R.discardPart.ok && R.discardPart.left === 1 && R.discardPart.drop === 4 && R.repick.ok && R.repick.moved === 4 && R.repick.gone, JSON.stringify([R.discardPart, R.repick]));
  C.check('붕대: HP 90 → 100 (상한), 1개 소비, 총수량 기록도 감소', R.use1.ok && R.use1.hp === 100 && R.use1.left === 1 && R.use1.ledger === 1, JSON.stringify(R.use1));
  C.check('붕대: HP 가득·사망 상태에서 소비 안 함', R.useFull.reason === 'full_hp' && R.useFull.left === 1 && R.useDead.reason === 'dead' && R.useDead.left === 1, JSON.stringify([R.useFull, R.useDead]));
  C.check('붕대: 마지막 1개 사용 후 같은 스택 재사용 요청 → 없음 (중복 소비 없음), 사용 불가 아이템 거절', R.useLast.u3 && R.useLast.hp === 35 && R.useLast.u4 === 'not_found' && R.useLast.gone && R.useScrap === 'cannot_use', JSON.stringify([R.useLast, R.useScrap]));
  C.check('재진입: 트랜잭션 처리 중 요청은 busy 로 거절', R.busy === 'busy', String(R.busy));
  C.check('효과 적용 중 들어온 사용 요청은 별개 입력 1회 = 1개 (총 2개 소비)', R.reentry.inner === true && R.reentry.left === 1, JSON.stringify(R.reentry));
  // 드롭 분포
  const lt = R.loot;
  C.check('변이체 드롭 분포 (2만 회): 고철 100% 1~3개, 부품 ≈30%, 결정 ≈10%, 붕대 ≈15%',
    lt.scrap === 1 && lt.scrapMin === 1 && lt.scrapMax === 3 && Math.abs(lt.parts - 0.3) < 0.015 && Math.abs(lt.crystal - 0.1) < 0.01 && Math.abs(lt.bandage - 0.15) < 0.012, JSON.stringify(lt));
  C.check('보급 상자 내용물이 4×3 격자에 항상 전부 들어감 (1000회)', R.crateFit);
  C.check('무결성 검사 통과 (모든 시나리오)', !R.validA && !R.validB && !R.validC && !R.validD && !R.validE && !R.validF, JSON.stringify([R.validA, R.validB, R.validC, R.validD, R.validE, R.validF]));
  C.check('[검수 3] 읽기 API 반환값 변경 시도 전부 차단 (묶음·배열·컨테이너·바닥 아이템·Map), 내부 수량·버전·장부 불변', Object.values(R.sealTries).every((v) => v === 'blocked') && R.sealUnchanged && R.sealStrict === 'TypeError', JSON.stringify({ ...R.sealTries, strict: R.sealStrict }));
  C.check('[검수 3] 봉인 후에도 트랜잭션 정상, 커밋된 상태는 다시 동결', R.sealAfterTx);
  C.check('바닥 아이템 수량도 최대 겹침 이하 (40 → 30+10, 무결성 검사에 포함)', R.dropStack === '30,10|null', R.dropStack);
  C.check('콘솔 오류·경고 없음', errors.length === 0, errors.slice(0, 3).join(' | '));
  const ok = C.summary();
  await browser.close();
  process.exit(ok ? 0 : 1);
})();
