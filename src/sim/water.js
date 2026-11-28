// 第50章：超リアル水物理（簡易パイプモデル。質量保存、低い場所へ流れる、浸透・蒸発・凍結・濁り・水温）
import { SIZE, idx } from './world.js';
import { clamp } from '../core/rng.js';

export class WaterField {
  constructor(world, { edgeDrain = true } = {}) {
    const N = SIZE * SIZE;
    this.world = world;
    this.depth = new Float32Array(N);
    this.ice = new Float32Array(N);
    this.turbidity = new Float32Array(N);
    this.temp = new Float32Array(N).fill(8);
    this.speed = new Float32Array(N);
    this.flowX = new Float32Array(N);
    this.flowY = new Float32Array(N);
    this._out = new Float32Array(N * 4);
    this.edgeDrain = edgeDrain;
    this.drained = 0;
    this.springBoost = 1;
    this.structures = new Map(); // i -> {type:'dam'|'gate', open:bool, height}
  }
  total() { let s = 0; for (let i = 0; i < this.depth.length; i++) s += this.depth[i]; return s; }
  surface(i) { return this.world.height[i] + this.barrier(i) + this.depth[i] + this.ice[i]; }
  barrier(i) {
    const st = this.structures.get(i);
    if (!st) return 0;
    if (st.type === 'gate' && st.open) return 0;
    return st.height;
  }
  // 1反復の流れ計算
  flowIteration(k = 0.24) {
    const h = this.world.height, d = this.depth, out = this._out, N = SIZE;
    out.fill(0);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = idx(x, y);
      if (d[i] < 1e-5) continue;
      const si = this.surface(i);
      let tot = 0;
      const nb = [x < N - 1 ? i + 1 : -1, x > 0 ? i - 1 : -1, y < N - 1 ? i + N : -1, y > 0 ? i - N : -1];
      for (let n = 0; n < 4; n++) {
        const j = nb[n];
        if (j < 0) continue;
        const diff = si - this.surface(j);
        if (diff > 0) { const f = Math.min(d[i], diff) * k; out[i * 4 + n] = f; tot += f; }
      }
      if (tot > d[i]) { const sc = d[i] / tot; for (let n = 0; n < 4; n++) out[i * 4 + n] *= sc; }
    }
    this.flowX.fill(0); this.flowY.fill(0);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = idx(x, y);
      const o = out[i * 4], o1 = out[i * 4 + 1], o2 = out[i * 4 + 2], o3 = out[i * 4 + 3];
      const s = o + o1 + o2 + o3;
      if (s === 0) continue;
      d[i] -= s;
      if (x < N - 1) d[i + 1] += o; if (x > 0) d[i - 1] += o1;
      if (y < N - 1) d[i + N] += o2; if (y > 0) d[i - N] += o3;
      this.flowX[i] = o - o1; this.flowY[i] = o2 - o3;
    }
  }
  step(dt, ctx) {
    const iters = clamp(Math.round(dt / 10), 1, 4);
    for (let k = 0; k < iters; k++) this.flowIteration();
    const N = SIZE, d = this.depth, days = dt / 86400, hours = dt / 3600;
    // 泉（河川の水源）。降水・融雪で増水
    for (const s of this.world.springs) d[idx(s.x, s.y)] += s.rate * this.springBoost * Math.min(dt, 60);
    // 端は海・下流へ排水
    if (this.edgeDrain) {
      for (let a = 0; a < N; a++) {
        for (const i of [idx(a, 0), idx(a, N - 1), idx(0, a), idx(N - 1, a)]) { this.drained += d[i]; d[i] = 0; }
      }
    }
    for (let i = 0; i < d.length; i++) {
      const airT = ctx.airTemp(i);
      // 流速 = 流量 / 水深（セル幅で正規化）
      const q = Math.hypot(this.flowX[i], this.flowY[i]);
      this.speed[i] = d[i] > 0.005 ? clamp(q / d[i] * 2, 0, 3) : 0;
      if (d[i] > 0.001) {
        this.temp[i] += (Math.max(0, airT) - this.temp[i]) * clamp(days * 2 / (1 + d[i]), 0, 1);
        // 濁り：流速で土を巻き上げ、静水で沈殿
        this.turbidity[i] = clamp(this.turbidity[i] + this.speed[i] * 0.02 * hours - 0.3 * hours * this.turbidity[i], 0, 1);
      } else this.turbidity[i] = 0;
      // 凍結・融解（1時間あたり、気温差に比例）
      if (airT < 0 && d[i] > 0.001) {
        const f = Math.min(d[i], 0.003 * -airT * hours / (1 + this.ice[i] * 5));
        d[i] -= f; this.ice[i] += f; // 氷（水換算 m）
      } else if (airT > 0 && this.ice[i] > 0) {
        const m = Math.min(this.ice[i], 0.004 * airT * hours);
        this.ice[i] -= m; d[i] += m;
      }
      if (d[i] <= 0) { d[i] = 0; continue; }
      // 蒸発（25℃・乾燥で約 5mm/日）
      const ev = 0.005 * days * Math.max(0, (airT + 5) / 30) * (1.2 - ctx.humidity) * (1 + ctx.wind / 10);
      // 浸透
      const cap = ctx.soil ? ctx.soil.infiltrationCapacity(i) * 0.03 * days : 0;
      const inf = Math.min(d[i], cap);
      if (inf > 0) ctx.soil.addWater(i, inf);
      d[i] = Math.max(0, d[i] - inf - ev);
    }
  }
  addRain(metersPerCell) { for (let i = 0; i < this.depth.length; i++) this.depth[i] += metersPerCell; }
  // 水の透明度（0..1）
  clarity(i) { return 1 - this.turbidity[i] * 0.9; }
  // 水圧（Pa）= ρgh
  pressureAt(i, depthBelowSurface) { return 1000 * 9.81 * Math.min(depthBelowSurface, this.depth[i]); }
  iceThickness(i) { return this.ice[i] / 0.917; } // 実際の氷の厚さ(m)
  // 浮力（N）：沈んでいる体積 × ρ水 × g
  static buoyancy(submergedVolumeM3) { return submergedVolumeM3 * 1000 * 9.81; }
  setStructure(i, s) { if (s) this.structures.set(i, s); else this.structures.delete(i); }
}
