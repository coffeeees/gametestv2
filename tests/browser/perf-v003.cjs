// v0.0.3 몬스터 수별 성능 측정 (1/10/30/50/100). 같은 맵·같은 카메라(플레이어 고정 위치, 기본 줌)
// 사용: npm run dev 실행 후  node tests/browser/perf-v003.cjs [URL] [측정초=6]
// 시나리오
//  - 배치: 게임과 같은 생성 규칙으로 맵 전체에 배치 (대부분 대기·배회, 일부 탐지)
//  - 교전: 플레이어 주변 200~440px 고리에 배치 후 전원 추적·공격 (무적 모드로 플레이어 생존)
const { openGame, Checker } = require('./helpers.cjs');

const URL = process.argv[2] || 'http://localhost:5173/';
const SEC = +(process.argv[3] || 6);
const COUNTS = [1, 10, 30, 50, 100];

(async () => {
  const { browser, page, errors } = await openGame(URL);
  const C = new Checker();
  const ev = (fn, arg) => page.evaluate(fn, arg);
  await ev(() => {
    const T = (window.T = {});
    T.s = () => window.__game.scene.getScene('GameScene');
    T.h = () => T.s().getTestHandles();
    T.prep = (n, engaged) => {
      const s = T.s(); const h = T.h();
      s.resetPlayer(); s.resetTargets(); h.projectiles.clear();
      h.camera.shakeEnabled = false;
      h.debug.aiEnabled = true;
      h.stats.godMode = true;
      const x = 53 * 32 + 16, y = 35 * 32 + 16;
      h.player.body.reset(x, y); h.camera.snapToTarget();
      if (!engaged) { h.monsters.reset(n, x, y); return h.monsters.monsters.length; }
      h.monsters.clear();
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + i * 0.37; const r = 200 + (i % 5) * 60;
        h.monsters.spawnNear(x + Math.cos(a) * r, y + Math.sin(a) * r, x, y);
      }
      for (const m of h.monsters.monsters) { m.playerRef = h.playerHurtable; m.raiseAlert(); } // 피격 인지와 같은 경로로 전원 교전
      return h.monsters.monsters.length;
    };
    T.measure = (sec) => new Promise((res) => {
      const s = T.s(); const h = T.h();
      const dts = []; const mon = []; const path = []; let pathCount = 0; let last = 0; let maxQ = 0;
      const f = () => { mon.push(h.monsters.lastUpdateMs); path.push(h.paths.lastFrameMs); pathCount += h.paths.lastFrameCount; maxQ = Math.max(maxQ, h.paths.pending); };
      s.events.on('postupdate', f);
      const raf = (t) => { if (last) dts.push(t - last); last = t; if (dts.length < sec * 400 && t - t0 < sec * 1000) requestAnimationFrame(raf); else done(); };
      const t0 = performance.now();
      requestAnimationFrame(raf);
      function done() {
        s.events.off('postupdate', f);
        const sorted = [...dts].sort((a, b) => a - b);
        const sum = dts.reduce((a, b) => a + b, 0);
        const pct = (q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
        const avg = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
        res({
          frames: dts.length, fpsAvg: 1000 / (sum / dts.length), fpsMin: 1000 / sorted[sorted.length - 1],
          p50: pct(0.5), p99: pct(0.99), max: sorted[sorted.length - 1], hitch33: dts.filter((d) => d > 33.4).length, hitch50: dts.filter((d) => d > 50).length,
          monAvg: avg(mon), monMax: Math.max(...mon), pathAvg: avg(path), pathMax: Math.max(...path), pathsPerSec: pathCount / sec, maxQ,
          states: h.monsters.stateCounts(),
        });
      }
    });
  });
  const env = await ev(() => ({ ua: navigator.userAgent, renderer: window.__game.renderer.type === 2 ? 'WebGL' : 'Canvas', gl: (() => { try { const c = window.__game.renderer.gl; const d = c.getExtension('WEBGL_debug_renderer_info'); return d ? c.getParameter(d.UNMASKED_RENDERER_WEBGL) : c.getParameter(c.RENDERER); } catch (e) { return '?'; } })() }));
  console.log('환경', JSON.stringify(env));
  const rows = [];
  for (const engaged of [false, true]) {
    for (const n of COUNTS) {
      const made = await ev(([n, e]) => T.prep(n, e), [n, engaged]);
      await page.waitForTimeout(1000);
      const r = await ev((s) => T.measure(s), SEC);
      rows.push({ scen: engaged ? '교전' : '배치', n, made, ...r });
      console.log(`${engaged ? '교전' : '배치'} ${String(n).padStart(3)}마리(${made}) FPS 평균 ${r.fpsAvg.toFixed(1)} 최저 ${r.fpsMin.toFixed(1)} | 프레임 p50 ${r.p50.toFixed(1)} p99 ${r.p99.toFixed(1)} 최대 ${r.max.toFixed(1)}ms | >33ms ${r.hitch33} >50ms ${r.hitch50} / ${r.frames} | AI 평균 ${r.monAvg.toFixed(3)} 최대 ${r.monMax.toFixed(2)}ms | 경로 평균 ${r.pathAvg.toFixed(3)} 최대 ${r.pathMax.toFixed(2)}ms ${r.pathsPerSec.toFixed(1)}회/s 대기열최대 ${r.maxQ} | ${JSON.stringify(r.states)}`);
    }
  }
  if (process.env.PERF_OUT) require('fs').writeFileSync(process.env.PERF_OUT, JSON.stringify({ env, sec: SEC, rows }, null, 2));
  C.check('콘솔 오류·경고 없음', errors.length === 0, errors.slice(0, 3).join(' | '));
  C.summary();
  await browser.close();
})();
