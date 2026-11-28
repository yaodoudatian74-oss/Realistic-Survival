// 第85章：地下世界（地層・地下水・鉱脈・地下洞窟・鍾乳石・地下湖・地下河川・湿度・気温・暗さ・反響音・水滴・地下室・トンネル・地下設備）
// 地表の高さマップとは別に、地下の空洞を2次元グリッド（深さレベル）で管理する
import { SIZE, CELL, idx, BIOME_CLIMATE, layerAt } from './world.js';
import { ridged, valueNoise, clamp } from '../core/rng.js';
import { ROCKS } from './catalog.js';

export const CAVE_DEPTH = 9; // 地表からの洞窟床の深さ（m）
export const ROCK = 0, CAVE = 1, TUNNEL = 2, BASEMENT = 3;
export class Underground {
  constructor(sim) {
    const N = SIZE * SIZE, w = sim.world;
    this.sim = sim; this.open = new Uint8Array(N); this.floorY = new Float32Array(N); this.water = new Float32Array(N); this.stal = new Float32Array(N); this.version = 0;
    this.inside = false;
    const s = w.seed >>> 0;
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      const i = idx(x, y);
      this.floorY[i] = w.baseHeight[i] - CAVE_DEPTH - valueNoise(x * 0.1, y * 0.1, s + 31) * 3;
      // 自然の洞窟網（尾根状ノイズの谷）。地下湖・地下河川は地下水位が高い場所
      if (w.cave[i] && ridged(x / SIZE * 9, y / SIZE * 9, s + 4242, 3) > 0.62) {
        this.open[i] = CAVE;
        if (w.groundwater[i] < 6 && valueNoise(x * 0.2, y * 0.2, s + 77) > 0.55) this.water[i] = 0.3 + valueNoise(x * 0.3, y * 0.3, s + 78) * 1.5;
        this.stal[i] = valueNoise(x * 0.7, y * 0.7, s + 79) > 0.6 ? 0.2 + valueNoise(x, y, s + 80) * 1.2 : 0; // 鍾乳石の長さ
      }
    }
    this.open0 = Uint8Array.from(this.open);
  }
  cellOf(x, z) { return idx(clamp(Math.floor(x / CELL), 0, SIZE - 1), clamp(Math.floor(z / CELL), 0, SIZE - 1)); }
  isOpen(i) { return this.open[i] !== ROCK; }
  // プレイヤーが地下にいるか（空洞セルの中で、地表より十分下）
  playerInside(p) { const i = this.cellOf(p.x, p.z); return this.isOpen(i) && p.y - 1.65 < this.floorY[i] + 3 && p.y < this.sim.world.height[i] - 1; }
  // 竪穴の底からの横穴掘り：前方のセルを空洞にし、地層に応じた素材を得る
  digTunnel(fromX, fromZ, yaw, floorY) {
    const x = fromX + Math.sin(yaw) * 2, z = fromZ - Math.cos(yaw) * 2, i = this.cellOf(x, z), w = this.sim.world;
    if (this.isOpen(i)) return { ok: false, reason: '既に空洞です' };
    if (w.height[i] - floorY < 3.5) return { ok: false, reason: '地表に近すぎて天井が崩れます（3.5m以上の土かぶりが必要）' };
    this.open[i] = TUNNEL; this.floorY[i] = floorY; this.version++;
    // 掘った深さの地層（第47・54章）
    const saved = w.height[i]; w.height[i] = floorY; const layer = layerAt(w, i); w.height[i] = saved;
    const id = layer.ore ? [null, 'iron_ore', 'copper_ore', 'coal', 'quartz', 'rock_salt', 'cassiterite', 'sphalerite', 'galena', 'graphite', 'apatite', 'saltpeter'][layer.ore] : layer.soil === 5 ? `rock_${ROCKS[w.rock[i]][0]}` : ['humus', 'loam', 'clay', 'sand', 'gravel', 'stone'][layer.soil];
    // 地下水位より深いと水がしみ出す
    if (w.baseHeight[i] - floorY > w.groundwater[i]) this.water[i] = Math.min(0.3, this.water[i] + 0.05);
    return { ok: true, id, cell: i, reachedCave: [i - 1, i + 1, i - SIZE, i + SIZE].some((j) => this.open[j] === CAVE) };
  }
  // 地下室：建物の床下を掘り下げた部屋
  digBasement(cx, cz) { const i = idx(cx, cz); this.open[i] = BASEMENT; this.floorY[i] = this.sim.world.height[i] - 3.2; this.version++; return i; }
  // 地下の環境：気温は年平均気温でほぼ一定、湿度は高く、光は届かない
  envAt(i) {
    const w = this.sim.world; let base = 0; for (let b = 0; b < 4; b++) base += BIOME_CLIMATE[b].base * w.biomeWeight[i * 4 + b];
    return { temp: base - 0.0065 * Math.max(0, w.height[i]) + 1, humidity: this.open[i] === CAVE ? 0.97 : 0.85, light: 0, drip: this.stal[i] > 0 || this.water[i] > 0 ? 1 : 0.2, rt60: this.open[i] === CAVE ? 3 : 1.4 };
  }
  // 時間経過：鍾乳石は水滴でごくゆっくり伸び（約0.1mm/年）、地下湖は地下水と雨でわずかに増減
  step(dt) {
    const days = dt / 86400, yr = days / this.sim.time.yearLength;
    if (yr <= 0) return;
    for (let i = 0; i < this.open.length; i += 97) if (this.stal[i] > 0) this.stal[i] += 0.0001 * yr;
  }
  // 差分セーブ：シードから再生成できるため、掘ったトンネル・地下室など変化したセルだけを保存
  toJSON() { const d = []; for (let i = 0; i < this.open.length; i++) if (this.open[i] !== this.open0[i]) d.push(i, this.open[i], Math.round(this.floorY[i] * 100), Math.round(this.water[i] * 100)); return { diff: d }; }
  load(o) {
    if (!o?.diff) return;
    for (let k = 0; k < o.diff.length; k += 4) { const i = o.diff[k]; this.open[i] = o.diff[k + 1]; this.floorY[i] = o.diff[k + 2] / 100; this.water[i] = o.diff[k + 3] / 100; }
    this.version++;
  }
}
