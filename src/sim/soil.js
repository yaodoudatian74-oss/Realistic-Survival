// 第47章：超リアル地面（水分・温度・圧縮・凍土・ぬかるみ・ひび割れ・足跡・タイヤ跡・地盤強度）
import { SIZE, SOIL, SOIL_PROPS, layerAt } from './world.js';
import { clamp } from '../core/rng.js';

export class SoilField {
  constructor(world) {
    const N = SIZE * SIZE;
    this.world = world;
    this.moisture = new Float32Array(N).fill(0.35);
    this.temp = new Float32Array(N).fill(10);
    this.compaction = new Float32Array(N);
    this.footprint = new Float32Array(N);   // 足跡・轍の深さ(m)
    this.nutrient = new Float32Array(N).fill(0.5); // 腐葉土化による栄養（落葉で増える）
    for (let i = 0; i < N; i++) {
      const b = world.biome[i];
      this.moisture[i] = b === 1 ? 0.06 : b === 0 ? 0.5 : 0.35;
      this.nutrient[i] = b === 0 ? 0.8 : b === 1 ? 0.15 : 0.5;
    }
  }
  surfaceType(i) { return layerAt(this.world, i).soil; }
  isFrozen(i) { return this.temp[i] < 0 && this.moisture[i] > 0.1; }
  isMud(i) {
    const s = this.surfaceType(i);
    return !this.isFrozen(i) && this.moisture[i] > 0.62 && (s === SOIL.HUMUS || s === SOIL.LOAM || s === SOIL.CLAY);
  }
  isCracked(i) {
    const s = this.surfaceType(i);
    return this.moisture[i] < 0.1 && this.temp[i] > 20 && (s === SOIL.CLAY || s === SOIL.LOAM);
  }
  // 単位体積重量 kg/m3：乾燥密度 + 含水 + 圧縮
  density(i) { const base = [900, 1300, 1700, 1600, 1750, 2600][this.surfaceType(i)]; return base * (1 + this.compaction[i] * 0.25) + this.moisture[i] * 300; }
  hardness(i) {
    if (this.isFrozen(i)) return 0.9;
    const s = this.surfaceType(i);
    if (s === SOIL.ROCK) return 1;
    return clamp((1 - SOIL_PROPS[s].soft) * 0.5 + this.compaction[i] * 0.4 - this.moisture[i] * 0.3 + 0.2, 0, 1);
  }
  // 地盤強度（許容支持力の相対値 0..1）。建築の基礎計算で使用
  bearingStrength(i) { return clamp(this.hardness(i) * (1 - Math.max(0, this.moisture[i] - 0.5)), 0.05, 1); }
  // 歩行速度係数
  speedFactor(i) {
    let f = 1;
    if (this.isMud(i)) f *= 0.6;
    const s = this.surfaceType(i);
    if (s === SOIL.SAND) f *= 0.8;
    if (s === SOIL.GRAVEL) f *= 0.92;
    return f;
  }
  // 足跡：質量・水分・柔らかさ・圧縮で深さが変化
  step(i, massKg) {
    const s = this.surfaceType(i);
    if (this.isFrozen(i) || s === SOIL.ROCK) return 0;
    const depth = SOIL_PROPS[s].soft * (0.01 + this.moisture[i] * 0.06) * (1 - this.compaction[i] * 0.8) * (massKg / 80);
    this.footprint[i] = Math.max(this.footprint[i], depth);
    this.compaction[i] = clamp(this.compaction[i] + 0.0015 * massKg / 80, 0, 1);
    return depth;
  }
  // タイヤ：接地圧が高く轍が深い
  wheel(i, massKg) {
    const d = this.step(i, massKg * 3) * 1.5;
    this.footprint[i] = Math.max(this.footprint[i], d);
    return d;
  }
  // dt はゲーム秒。i0..i1 の範囲（LODチャンク単位）を更新
  updateCells(cells, dt, ctx) {
    const days = dt / 86400;
    for (const i of cells) {
      const s = this.surfaceType(i);
      const p = SOIL_PROPS[s];
      const airT = ctx.airTemp(i);
      const snow = ctx.snowSWE ? ctx.snowSWE[i] : 0;
      // 地温は気温に遅れて追従（積雪は断熱）
      const tau = snow > 0.02 ? 6 : 1.2;
      this.temp[i] += (airT - this.temp[i]) * clamp(days / tau, 0, 1);
      // 排水（重力）と蒸発
      const evap = this.isFrozen(i) ? 0 : Math.max(0, (airT + 5) / 30) * (1.2 - ctx.humidity) * (1 + ctx.wind / 10) * 0.08 * (snow > 0.01 ? 0.1 : 1);
      const drain = p.perm * 0.25 * Math.max(0, this.moisture[i] - p.retention * 0.5);
      this.moisture[i] = clamp(this.moisture[i] - (evap + drain) * days, 0.01, 1);
      // 足跡の自然回復（雨で速く消える）
      const rec = 0.4 + ctx.rain * 6;
      this.footprint[i] *= Math.exp(-rec * days);
      this.compaction[i] = Math.max(0, this.compaction[i] - 0.002 * days);
    }
  }
  addWater(i, meters) {
    // 0.15m 厚の土層・間隙率 0.4 に浸透させる
    this.moisture[i] = clamp(this.moisture[i] + meters / 0.06, 0, 1);
  }
  infiltrationCapacity(i) {
    if (this.isFrozen(i)) return 0;
    return SOIL_PROPS[this.surfaceType(i)].perm * (1 - this.moisture[i]) * (1 - this.compaction[i] * 0.7);
  }
}
