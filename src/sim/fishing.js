// 第67章：超リアル釣り（生息場所・水深・水温・時間帯・天候・群れ・糸の物理・ウキ・リール・竿のしなり・重さ・大きさ・水槽・キャッチ＆リリース）
// 釣った魚は逃がすか水槽で飼う（傷つけない）
import { SIZE, CELL, idx, BIOME } from './world.js';
import { clamp, mulberry32 } from '../core/rng.js';
import { FISH_EXT } from './catalog.js';

// habitat: river(流れ) / lake(止水) / both, depth[m], temp[℃], time: d/n/c/any, w: 平均重量kg, school: 群れの大きさ, biomes
const RAW = [
  ['rainbow_trout', 'ニジマス', 'river', [0.3, 2], [8, 18], 'c', 0.8, 5, 'FIP'], ['char', 'イワナ', 'river', [0.2, 1.5], [4, 14], 'c', 0.3, 3, 'FI'],
  ['yamame', 'ヤマメ', 'river', [0.2, 1.2], [6, 16], 'd', 0.15, 6, 'F'], ['ayu', 'アユ', 'river', [0.2, 1], [12, 24], 'd', 0.1, 20, 'FP'],
  ['salmon', 'サケ', 'river', [0.5, 3], [5, 14], 'any', 3.5, 10, 'FI'], ['grayling', 'カワヒメマス', 'river', [0.3, 2], [4, 16], 'd', 0.5, 6, 'I'],
  ['dace', 'ウグイ', 'both', [0.2, 2], [6, 24], 'd', 0.2, 15, 'FP'], ['chub', 'オイカワ', 'river', [0.1, 1], [10, 26], 'd', 0.05, 25, 'P'],
  ['carp', 'コイ', 'lake', [0.5, 4], [12, 28], 'any', 4, 6, 'PF'], ['crucian', 'フナ', 'lake', [0.3, 2.5], [10, 28], 'd', 0.4, 12, 'P'],
  ['catfish', 'ナマズ', 'lake', [0.8, 4], [16, 30], 'n', 3, 2, 'PF'], ['bass', 'ブラックバス', 'lake', [0.5, 4], [15, 28], 'c', 1.2, 4, 'P'],
  ['bluegill', 'ブルーギル', 'lake', [0.3, 2], [16, 30], 'd', 0.15, 20, 'P'], ['perch', 'パーチ', 'lake', [0.5, 4], [10, 24], 'd', 0.3, 15, 'FI'],
  ['pike', 'カワカマス', 'lake', [0.5, 3], [8, 22], 'd', 3, 1, 'FI'], ['eel', 'ウナギ', 'both', [0.3, 3], [14, 28], 'n', 0.5, 1, 'PF'],
  ['loach', 'ドジョウ', 'lake', [0.1, 0.6], [12, 28], 'n', 0.02, 20, 'P'], ['goby', 'ヨシノボリ', 'river', [0.1, 0.8], [10, 26], 'd', 0.01, 10, 'FP'],
  ['smelt', 'ワカサギ', 'lake', [1, 5], [0, 16], 'd', 0.02, 60, 'I'], ['arctic_char', 'ホッキョクイワナ', 'lake', [1, 6], [0, 12], 'any', 1.5, 6, 'I'],
  ['whitefish', 'シロマス', 'lake', [1, 6], [2, 14], 'd', 0.8, 15, 'I'], ['burbot', 'カワメンタイ', 'lake', [2, 8], [0, 10], 'n', 1, 2, 'I'],
  ['tilapia', 'ティラピア', 'lake', [0.3, 2.5], [20, 34], 'd', 0.5, 15, 'D'], ['desert_pupfish', 'パプフィッシュ', 'lake', [0.05, 0.6], [18, 36], 'd', 0.003, 30, 'D'],
  ['barbel', 'バーベル', 'river', [0.4, 2.5], [14, 30], 'c', 1, 6, 'DP'], ['snakehead', 'ライギョ', 'lake', [0.3, 2], [18, 32], 'd', 2, 1, 'P'],
  ['sturgeon', 'チョウザメ', 'both', [2, 8], [6, 20], 'n', 12, 1, 'FI'], ['bitterling', 'タナゴ', 'lake', [0.2, 1.2], [12, 26], 'd', 0.01, 20, 'P'],
  ['minnow', 'モツゴ', 'lake', [0.1, 1], [10, 28], 'd', 0.01, 30, 'PF'], ['sculpin', 'カジカ', 'river', [0.1, 0.8], [4, 18], 'n', 0.05, 3, 'FI'],
];
export const FISH = RAW.map(([id, name, habitat, depth, temp, time, w, school, b]) => ({ id, name, habitat, depth, temp, time, w, school, biomes: [...b].map((c) => ({ F: BIOME.FOREST, D: BIOME.DESERT, I: BIOME.ICE, P: BIOME.PLAINS }[c])) }));
for (const [id, name, habitat, depth, temp, time, w, school, b] of FISH_EXT) FISH.push({ id, name, habitat, depth, temp, time, w, school, biomes: [...b].map((c) => ({ F: BIOME.FOREST, D: BIOME.DESERT, I: BIOME.ICE, P: BIOME.PLAINS }[c])) });
export const FISH_BY_ID = Object.fromEntries(FISH.map((f) => [f.id, f]));
export const RODS = { bamboo: { stiff: 0.6, lineKg: 3, maxCast: 15 }, carbon: { stiff: 1, lineKg: 8, maxCast: 35 } };

export class FishingSystem {
  constructor(sim) { this.sim = sim; this.rnd = mulberry32((sim.seed ^ 0xf15) >>> 0); this.state = null; this.released = 0; this.records = {}; this.schools = new Map(); }
  // その地点の水域条件
  waterAt(x, z) {
    const sim = this.sim, i = idx(clamp(Math.floor(x / CELL), 0, SIZE - 1), clamp(Math.floor(z / CELL), 0, SIZE - 1));
    return { i, depth: sim.water.depth[i], flow: sim.water.speed[i], temp: sim.water.temp[i], biome: sim.world.biome[i], ice: sim.water.iceThickness(i), clarity: sim.water.clarity(i) };
  }
  // 魚種ごとの適合度（0..1）：生息場所・水深・水温・時間帯・天候
  suitability(f, w) {
    if (w.depth < 0.05) return 0;
    const river = w.flow > 0.08;
    if (f.habitat === 'river' && !river || f.habitat === 'lake' && river) return 0;
    if (!f.biomes.includes(w.biome)) return 0;
    const dF = w.depth < f.depth[0] ? w.depth / f.depth[0] : w.depth > f.depth[1] ? 0.5 : 1;
    const tF = clamp(1 - Math.max(0, f.temp[0] - w.temp, w.temp - f.temp[1]) / 6, 0, 1);
    const h = this.sim.time.hour, dusk = (h > 4 && h < 8) || (h > 16 && h < 20), night = h < 5 || h > 20;
    const timeF = f.time === 'any' ? 1 : f.time === 'c' ? (dusk ? 1.6 : 0.6) : f.time === 'n' ? (night ? 1.5 : 0.3) : (night ? 0.3 : 1);
    const wx = this.sim.weather;
    const weatherF = (wx.cloudCover > 0.6 ? 1.3 : 1) * (wx.precip > 0.1 && wx.precip < 0.6 ? 1.2 : wx.precip >= 0.6 ? 0.7 : 1) * (1 - (1 - w.clarity) * 0.5);
    return dF * tF * timeF * weatherF;
  }
  // 群れ：水域セルごとに魚の数（季節と共に回遊）
  schoolAt(w, f) { const k = `${w.i}:${f.id}`; if (!this.schools.has(k)) this.schools.set(k, Math.floor(this.rnd() * f.school * 1.5)); return this.schools.get(k); }
  cast(power, rod = 'bamboo', bait = 'worm') {
    const sim = this.sim, R = RODS[rod];
    if (this.state) return { ok: false, reason: '仕掛けを回収してください' };
    const dist = clamp(power, 0.1, 1) * R.maxCast;
    const x = sim.player.x + Math.sin(sim.player.yaw) * dist, z = sim.player.z - Math.cos(sim.player.yaw) * dist;
    const w = this.waterAt(x, z);
    if (w.depth < 0.1) return { ok: false, reason: '水面に届きませんでした' };
    if (w.ice > 0.05) return { ok: false, reason: '氷が張っています（穴を開けて釣ります）' };
    this.state = { phase: 'wait', x, z, rod, bait, dist, line: dist + 1, tension: 0, bob: 0, bobV: 0, t: 0, fish: null, w };
    return { ok: true, dist };
  }
  // ウキ：浮力の復元力と減衰（ばね-ダンパー）。魚がつつくと上下し、食いつくと沈む
  step(dt) {
    const s = this.state; if (!s) return;
    s.t += dt;
    const k = 40, c = 4; let force = -k * s.bob - c * s.bobV;
    if (s.phase === 'wait') {
      const cands = FISH.map((f) => ({ f, p: this.suitability(f, s.w) * this.schoolAt(s.w, f) })).filter((x) => x.p > 0);
      const total = cands.reduce((a, b) => a + b.p, 0);
      if (this.rnd() < total * 0.004 * dt * 10) { // 食いつき
        let r = this.rnd() * total; const pick = cands.find((x) => (r -= x.p) <= 0) ?? cands[0];
        const ln = Math.exp((this.rnd() - 0.5) * 0.9); const weight = pick.f.w * ln;
        s.fish = { id: pick.f.id, weight, length: Math.cbrt(weight / 0.011) / 100, stamina: 1, pull: weight * 9.81 * (1.2 + this.rnd()) };
        s.phase = 'nibble'; s.nibbleT = 1 + this.rnd() * 3;
      }
    } else if (s.phase === 'nibble') {
      force += Math.sin(s.t * 18) * 15; s.nibbleT -= dt;
      if (s.nibbleT <= 0) { s.phase = 'bite'; s.biteT = 1.5; }
    } else if (s.phase === 'bite') { force -= 30; s.biteT -= dt; if (s.biteT <= 0) { s.phase = 'wait'; s.fish = null; s.missed = (s.missed ?? 0) + 1; } }
    else if (s.phase === 'fight') {
      const f = s.fish, R = RODS[s.rod];
      // 魚の引き（体力で弱まる）とリールの巻き取り。張力が糸の強度を超えると切れて魚は自由に
      const pull = f.pull * (0.3 + f.stamina * 0.7) * (0.7 + 0.3 * Math.sin(s.t * 3));
      s.tension = pull + (s.reeling ? f.weight * 9.81 * 0.8 : 0);
      if (!s.reeling) s.line += dt * f.stamina * 0.8;
      else s.line -= dt * 1.2 * (1 - f.stamina * 0.5);
      f.stamina = clamp(f.stamina - dt * (s.reeling ? 0.06 : 0.025), 0, 1);
      s.rodBend = clamp(s.tension / (R.stiff * 60), 0, 1.4);
      if (s.tension > R.lineKg * 9.81) { s.phase = 'snapped'; this.state = null; return this.lastEvent = { event: 'snap', fish: f }; }
      if (s.line <= 0.5) { s.phase = 'landed'; this.state = null; return this.lastEvent = { event: 'landed', fish: f }; }
    }
    s.bobV += force * dt; s.bob += s.bobV * dt;
    return null;
  }
  hook() { const s = this.state; if (!s) return { ok: false }; if (s.phase !== 'bite') { if (s.phase === 'nibble') { s.phase = 'wait'; s.fish = null; } return { ok: false, reason: '早すぎました' }; } s.phase = 'fight'; return { ok: true }; }
  reel(on) { if (this.state) this.state.reeling = on; }
  retrieve() { this.state = null; }
  // 釣り糸の形（垂れ下がり）：竿先からウキまでの点列
  linePoints(tip) {
    const s = this.state; if (!s) return [];
    const pts = [], n = 12, sag = s.phase === 'fight' ? 0.1 : Math.max(0.2, s.dist * 0.08);
    for (let k = 0; k <= n; k++) { const t = k / n; pts.push([tip[0] + (s.x - tip[0]) * t, tip[1] + (this.sim.heightAt(s.x, s.z) + s.w.depth + s.bob * 0.02 - tip[1]) * t - 4 * sag * t * (1 - t), tip[2] + (s.z - tip[2]) * t]); }
    return pts;
  }
  release(fish) { this.released++; this.records[fish.id] = Math.max(this.records[fish.id] ?? 0, fish.weight); return { ok: true }; }
  keep(fish, aquarium) {
    const cap = aquarium.f.capacityKg ?? 20;
    const used = (aquarium.f.fish ?? []).reduce((a, f) => a + f.weight, 0);
    if (used + fish.weight > cap) return { ok: false, reason: '水槽がいっぱいです' };
    const sp = FISH_BY_ID[fish.id];
    if (aquarium.f.temp != null && (aquarium.f.temp < sp.temp[0] - 4 || aquarium.f.temp > sp.temp[1] + 4)) return { ok: false, reason: `水温が合いません（${sp.temp[0]}〜${sp.temp[1]}℃）` };
    (aquarium.f.fish ??= []).push({ ...fish, t: this.sim.time.t });
    this.records[fish.id] = Math.max(this.records[fish.id] ?? 0, fish.weight);
    return { ok: true };
  }
  toJSON() { return { released: this.released, records: this.records }; }
  load(o) { this.released = o.released ?? 0; this.records = o.records ?? {}; }
}
