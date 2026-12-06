// PixelFX 이펙트를 Phaser 아틀라스(PNG + JSON)로 굽는 스크립트.
// 게임 런타임은 PixelFX 코드에 의존하지 않고, 이 스크립트가 만든 스프라이트시트만 사용한다.
//
// 사용법:
//   git clone https://github.com/patch-gg/pixelfx <dir>
//   git -C <dir> checkout 5294518ce7c72e48b6100a744596e0acf57f2826
//   node tools/bake-pixelfx.mjs <dir>
//
// 결과: public/assets/vfx/pixelfx/<key>.png, <key>.json, manifest.json
import { execSync } from "node:child_process";
import { mkdirSync, writeFileSync, copyFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const src = resolve(process.argv[2] ?? "");
const out = resolve("public/assets/vfx/pixelfx");
const lib = await import(pathToFileURL(join(src, "tools/lib/fxlib.mjs")).href);

/**
 * key: 게임에서 쓰는 텍스처 키 접미사
 * id: PixelFX 이펙트 id
 * frames: [시작, 끝] 사용할 프레임 범위 (포함). 생략 시 전체
 * actor: false 면 기본 캐릭터(더미)를 제외
 */
const EFFECTS = [
  { key: "muzzle", id: "projectiles/muzzle-pistol", frames: [0, 5], note: "총구 화염 구간만 사용 (이후 옆시점 연기/탄피 구간 제외)" },
  { key: "tracer", id: "projectiles/bullet-tracer", options: { length: 70 }, note: "총알 잔광 루프" },
  { key: "impact_wall", id: "impacts/bullet-impact", frames: [0, 20], note: "벽/장애물 충돌" },
  { key: "impact_hit", id: "impacts/hit-spark", note: "표적 피격 (총알)" },
  { key: "melee_slash", adapter: "fan-slash", basedOn: "melee/sword-slash", frames: [0, 12], note: "근접 궤적. sword-slash 레시피를 탑뷰 90° 부채꼴(반경 40px)로 변형한 어댑터" },
  { key: "melee_hit", id: "impacts/blunt-hit", frames: [0, 20], note: "근접 타격 지점" },
  // v0.0.3 몬스터
  {
    key: "monster_slash", adapter: "fan-slash", basedOn: "melee/sword-slash", frames: [0, 12],
    // 색상은 melee/claw-swipe 의 팔레트·불꽃색 (claw-swipe 자체는 옆시점 세 줄 할퀴기라 탑뷰 판정 부채꼴과 맞지 않음)
    options: {
      radius: 36, halfAngleDeg: 45, seed: 8,
      palette: ["#2a0808", "#5c0f12", "#a51d1d", "#e2401f", "#ff8a2a", "#ffd166", "#fff3c4"],
      sparks: ["#fff3c4", "#ffd166", "#ff8a2a", "#c42a1a"],
    },
    note: "변이체 공격 궤적. 판정과 같은 반경 36px·90° 부채꼴. 색은 claw-swipe 팔레트",
  },
  { key: "death_poof", id: "spawn/poof", frames: [0, 35], note: "몬스터 사망 (1.2초 구간, 이후 옅은 잔여 연기 제외)" },
  // v0.0.4 아이템
  {
    key: "item_drop", id: "pickups/collect-burst", frames: [0, 17],
    options: { palette: ["#1a1205", "#3d2a08", "#705012", "#b08a22", "#f5c93c", "#ffe486", "#fff6d2", "#ffffff"], seed: 3 },
    note: "바닥 아이템 등장 (0.6초 구간, 금색 팔레트). 획득 순간용 이펙트를 작게 재생",
  },
  {
    key: "item_pickup", id: "pickups/collect-burst", frames: [0, 23],
    options: { palette: ["#06141a", "#0a2f3d", "#125470", "#228ab0", "#3cc8f5", "#86e2ff", "#d2f6ff", "#ffffff"], seed: 5 },
    note: "아이템 획득 (0.8초 구간, 청록 팔레트)",
  },
  { key: "heal", id: "holy/heal", note: "붕대 사용 회복 (전체 1.9초)" },
];

/** tools/pixelfx-adapters/<name>.mjs 의 make(core) 로 이펙트 모듈을 만든다 */
async function loadAdapter(e) {
  const core = await import(pathToFileURL(join(src, "src/core/index.js")).href);
  const { make } = await import(pathToFileURL(resolve("tools/pixelfx-adapters", `${e.adapter}.mjs`)).href);
  const mod = make(core);
  const meta = { fps: 30, bg: "dark", loop: false, duration: 1, tags: [], options: {}, ...mod.meta };
  e.id = `adapter/${e.adapter}`;
  return { id: e.id, mod: { ...mod, meta }, meta };
}

mkdirSync(out, { recursive: true });
const commit = execSync("git rev-parse HEAD", { cwd: src }).toString().trim();
const pkg = JSON.parse(execSync("cat package.json", { cwd: src }).toString());
const manifest = { source: "https://github.com/patch-gg/pixelfx", version: pkg.version, commit, license: "MIT", effects: [] };

for (const e of EFFECTS) {
  const fx = e.adapter ? await loadAdapter(e) : await lib.loadEffect(e.id);
  const r = lib.renderFrames(fx, { actor: e.actor, options: e.options });
  const [a, b] = e.frames ?? [0, r.frames.length - 1];
  const frames = r.frames.slice(a, b + 1);
  const sheet = lib.spriteSheet(fx, { ...r, frames, n: frames.length }, e.key);
  writeFileSync(join(out, `${e.key}.png`), sheet.png);
  writeFileSync(join(out, `${e.key}.json`), JSON.stringify(sheet.json));
  const m = sheet.json.meta.pixelfx;
  manifest.effects.push({ key: e.key, id: e.id, ...(e.basedOn ? { basedOn: e.basedOn } : {}), options: e.options ?? {}, frames: [a, b], frameCount: frames.length, frameSize: m.frameSize, pivot: m.pivot, fps: m.fps, loop: m.loop, note: e.note });
  console.log(`${e.key.padEnd(12)} ${e.id.padEnd(28)} ${frames.length} frames ${m.frameSize.join("x")} pivot ${m.pivot}`);
}
writeFileSync(join(out, "manifest.json"), JSON.stringify(manifest, null, 2));
copyFileSync(join(src, "LICENSE"), join(out, "LICENSE"));
copyFileSync(join(src, "NOTICE.md"), join(out, "NOTICE.md"));
