// 탑뷰 근접 부채꼴 궤적 — PixelFX 어댑터 이펙트.
//
// PixelFX `melee/sword-slash` (https://github.com/patch-gg/pixelfx, MIT, Copyright (c) 2026 Patch)
// 의 crescent / drawSlash 레시피를 변형했다. 원본 레시피는 Sprite Fusion 의 open-source slash
// (https://www.spritefusion.com/pixel-art-vfx/slash, MIT, Copyright (c) 2026 Hugo Duprez) 에서 왔다.
//
// 변경점: 옆 시점의 기울어진 약 200° 타원 → 위에서 본 원형 부채꼴. 중심 = 플레이어(원점),
// 반경과 각도 범위를 옵션으로 받아 게임의 실제 근접 판정(반경 40px, 전방 90°)과 일치시킨다.
// 오른쪽(+x)이 공격 방향. 게임에서 조준 각도로 회전시킨다.

/** @param core PixelFX src/core/index.js 모듈 */
export function make(core) {
  const { Particles, P, Rng, fit, sparkle, clamp, smooth, ease, TAU } = core;
  const RADIUS = 40, HALF_DEG = 45, PAD = 12;
  const S = (RADIUS + PAD) * 2;

  const meta = {
    name: "Fan slash (top-down)",
    desc: "Top-down adaptation of sword-slash: a flat crescent sweeping a forward fan around the attacker.",
    tags: ["melee", "slash", "top-down", "directional", "one-shot"],
    size: [S, S],
    origin: [S / 2, S / 2],
    duration: 0.5,
    loop: false,
    fps: 30,
    bg: "dark",
    options: {
      palette: ["#2b2d42", "#3f4a78", "#6a7fb8", "#9fb6e6", "#d3def5", "#f2f6ff", "#ffffff"],
      sparks: ["#ffffff", "#e8f1ff", "#b8c9e8", "#6a7fb8"],
      radius: RADIUS,
      halfAngleDeg: HALF_DEG,
      seed: 2,
    },
  };

  const onArc = (s, r, a) => [s.cx + Math.cos(a) * r, s.cy + Math.sin(a) * r];

  function crescent(p, s, ta, L, W, age) {
    if (Math.abs(L) < 0.02 || W < 0.3) return;
    const R = s.ramp, n = R.length, dir = Math.sign(L), span = Math.abs(L), B = s.R + 2;
    p.shade(s.cx - B, s.cy - B, s.cx + B, s.cy + B, (x, y, out) => {
      const lx = x - s.cx, ly = y - s.cy, r = Math.hypot(lx, ly);
      if (r > s.R + 0.5 || r < s.R - W - 1) return;
      let u = (dir * (Math.atan2(ly, lx) - ta)) % TAU;
      if (u < 0) u += TAU;
      if (u > span) return;
      const v = u / span, w = W * Math.pow(Math.sin(Math.PI * Math.pow(v, 2.2)), 0.6);
      if (w < 0.35) return;
      const q = (s.R - r) / w;
      if (q < 0 || q > 1) return;
      const ci = q < 0.22 && age < 0.5 ? 0 : Math.round(q * (n - 1) * 0.75 + age * 2.4 - v * 0.8 + 0.4);
      out.c = R[n - 1 - clamp(ci, 0, n - 1)];
      out.a = Math.min(1, v / 0.4);
    });
    for (let u = 0; u <= span; u += 0.3) {
      const [x, y] = onArc(s, s.R - W * 0.4, ta + dir * u);
      p.glow(x, y, 5 + W, R[n - 3], 0.22 * (1 - age) * (u / span));
    }
  }

  function drawSlash(p, s, t) {
    const u = t - s.t0;
    if (u < 0) return;
    const span = s.a1 - s.a0, head = ease.outExpo(clamp(u / s.sweep)), tail = smooth(s.sweep + s.hold, s.sweep + s.hold + s.trail, u);
    const age = clamp(u / (s.sweep + s.hold + s.trail));
    if (tail < 1) crescent(p, s, s.a0 + span * tail, span * (head - tail), s.W * (1 - tail * 0.55), age);
    const th = 0.7 * (1 - clamp((u - s.sweep - s.hold) / (s.trail + 0.2)));
    if (tail > 0.02 && th > 0)
      for (let k = 0; k <= tail; k += 0.6 / (Math.abs(span) * s.R)) {
        const [x, y] = onArc(s, s.R - 0.5, s.a0 + span * k);
        p.dot(x, y, s.ramp[1], th * (0.4 + 0.6 * k));
      }
  }

  function create(o) {
    const C = fit(o.palette, 7), Rg = new Rng(o.seed);
    // 탑뷰: 바닥 없음 (입자가 원점 높이에서 튕기지 않도록)
    const ps = new Particles({ rng: Rg, ground: () => 1e9, sparks: o.sparks });
    const half = (o.halfAngleDeg * Math.PI) / 180, R0 = o.radius;
    const A = { cx: 0, cy: 0, R: R0, a0: -half, a1: half, W: 9, t0: 0, sweep: 0.06, hold: 0.05, trail: 0.2, ramp: C };
    const E = { ...A, R: R0 * 0.78, W: 4, a0: -half * 0.85, a1: half * 0.9, t0: 0.017, hold: 0.03, trail: 0.17, ramp: C.slice(0, 6) };
    const [tx, ty] = onArc(A, A.R - A.W * 0.3, A.a1);
    let t = 0, landed = false;
    return {
      update(dt) {
        t += dt;
        if (!landed && t >= A.sweep) {
          landed = true;
          const tang = A.a1 + Math.PI / 2;
          for (let i = 0; i < 8; i++) {
            const a = tang + Rg.range(-0.5, 0.5), sp = Rg.range(120, 300);
            ps.spawn(P.SPARK, tx, ty, Math.cos(a) * sp, Math.sin(a) * sp, Rg.range(0.08, 0.22));
          }
        }
        ps.update(dt);
      },
      draw(p) {
        drawSlash(p, E, t);
        drawSlash(p, A, t);
        const g = t - A.sweep * 0.6;
        if (g > 0 && g < 0.2) sparkle(p, tx, ty, 7 * ease.outBack(Math.min(1, g / 0.05)) * (1 - g / 0.2), C[5], C[3], 0.6);
        if (t < 0.25) {
          const [x, y] = onArc(A, A.R - 4, A.a0 + (A.a1 - A.a0) * ease.outExpo(clamp(t / A.sweep)));
          p.glow(x, y, 26, C[3], 0.45 * (1 - t / 0.25));
        }
        ps.draw(p);
      },
    };
  }

  return { meta, create };
}
