// 第48章：超リアル樹木 / 第49章：植物の生命シミュレーション
import { SIZE, CELL, idx, BIOME, SOIL } from './world.js';
import { clamp, mulberry32 } from '../core/rng.js';
import { MATERIALS } from './materials.js';
import { WOODS } from './catalog.js';

// 樹種・植物種。optT: 最適気温, maxH: 最大樹高(m), rate: 年間成長係数, soil: 土壌相性
export const SPECIES = [
  { id: 'oak',    name: 'ナラ',     kind: 'tree', deciduous: true,  maxH: 24, maxD: 1.0, rate: 0.45, optT: 16, minT: 4,  water: 0.45, shadeTol: 0.5, wood: 'wood_oak',  flowerSeason: 0, fruitSeason: 2, soil: { [SOIL.HUMUS]: 1, [SOIL.LOAM]: 0.9, [SOIL.CLAY]: 0.7, [SOIL.SAND]: 0.3, [SOIL.GRAVEL]: 0.4 }, biomes: [BIOME.FOREST, BIOME.PLAINS] },
  { id: 'pine',   name: 'マツ',     kind: 'tree', conifer: true, deciduous: false, maxH: 30, maxD: 0.8, rate: 0.6,  optT: 10, minT: -5, water: 0.3,  shadeTol: 0.3, wood: 'wood_pine', flowerSeason: 0, fruitSeason: 2, soil: { [SOIL.HUMUS]: 0.9, [SOIL.LOAM]: 0.8, [SOIL.CLAY]: 0.5, [SOIL.SAND]: 0.7, [SOIL.GRAVEL]: 0.8 }, biomes: [BIOME.FOREST, BIOME.ICE] },
  { id: 'birch',  name: 'シラカバ', kind: 'tree', deciduous: true,  maxH: 18, maxD: 0.5, rate: 0.8,  optT: 8,  minT: -8, water: 0.5,  shadeTol: 0.2, wood: 'wood_birch', flowerSeason: 0, fruitSeason: 1, soil: { [SOIL.HUMUS]: 1, [SOIL.LOAM]: 0.9, [SOIL.CLAY]: 0.6, [SOIL.SAND]: 0.5, [SOIL.GRAVEL]: 0.7 }, biomes: [BIOME.FOREST, BIOME.ICE, BIOME.PLAINS] },
  { id: 'palm',   name: 'ナツメヤシ', kind: 'tree', deciduous: false, maxH: 18, maxD: 0.45, rate: 0.5, optT: 30, minT: 12, water: 0.15, shadeTol: 0.4, wood: 'wood_palm', flowerSeason: 0, fruitSeason: 1, soil: { [SOIL.SAND]: 1, [SOIL.LOAM]: 0.8, [SOIL.CLAY]: 0.5, [SOIL.HUMUS]: 0.6, [SOIL.GRAVEL]: 0.4 }, biomes: [BIOME.DESERT] },
  { id: 'cactus', name: 'サボテン', kind: 'shrub', deciduous: false, maxH: 4, maxD: 0.4, rate: 0.12, optT: 32, minT: 5, water: 0.03, shadeTol: 0.1, wood: null, flowerSeason: 1, fruitSeason: 1, soil: { [SOIL.SAND]: 1, [SOIL.GRAVEL]: 0.8, [SOIL.LOAM]: 0.4 }, biomes: [BIOME.DESERT] },
  { id: 'grass',  name: '野草',     kind: 'herb', deciduous: true,  maxH: 0.6, maxD: 0.01, rate: 4, optT: 18, minT: 3, water: 0.35, shadeTol: 0.4, wood: null, flowerSeason: 1, fruitSeason: 1, soil: { [SOIL.LOAM]: 1, [SOIL.HUMUS]: 1, [SOIL.CLAY]: 0.7, [SOIL.SAND]: 0.4, [SOIL.GRAVEL]: 0.4 }, biomes: [BIOME.PLAINS, BIOME.FOREST] },
  { id: 'flower', name: '野花',     kind: 'herb', deciduous: true,  maxH: 0.4, maxD: 0.01, rate: 3, optT: 17, minT: 4, water: 0.4, shadeTol: 0.3, wood: null, flowerSeason: 0, fruitSeason: 1, soil: { [SOIL.LOAM]: 1, [SOIL.HUMUS]: 0.9, [SOIL.CLAY]: 0.6 }, biomes: [BIOME.PLAINS] },
];
for (const [id, name, , , , , biomes, maxH, deciduous, optT, minT] of WOODS) SPECIES.push({ id, name, kind: 'tree', conifer: !deciduous && ['cedar', 'spruce', 'juniper'].includes(id) || id === 'larch', deciduous, maxH, maxD: maxH / 32, rate: 0.5, optT, minT, water: id === 'willow' ? 0.7 : id === 'acacia' ? 0.12 : 0.4, shadeTol: 0.4, wood: `wood_${id}`, flowerSeason: 0, fruitSeason: 2, soil: { [SOIL.HUMUS]: 1, [SOIL.LOAM]: 0.9, [SOIL.CLAY]: 0.7, [SOIL.SAND]: id === 'acacia' ? 1 : 0.4, [SOIL.GRAVEL]: 0.6 }, biomes: [...biomes].map((c) => ({ F: BIOME.FOREST, D: BIOME.DESERT, I: BIOME.ICE, P: BIOME.PLAINS }[c])) });
export const SPECIES_INDEX = Object.fromEntries(SPECIES.map((s, i) => [s.id, i]));
export const STAGES = ['種', '発芽', '若木', '成木'];
const MAX_PLANTS = 7000;

export class PlantSystem {
  constructor(world, seed = 1) {
    this.world = world;
    this.rnd = mulberry32(seed ^ 0x7ee5);
    this.plants = [];
    this.logs = [];         // 伐採・倒木した丸太（地面に実体として残る）
    this.stumps = [];
    this.nextId = 1;
    this.canopy = new Float32Array(SIZE * SIZE); // セルごとの最大樹冠高さ（日光競争用）
    this.felledCount = 0;
    this.version = 0;       // 描画更新用
    this.yearLength = 112;
  }
  populate() {
    const r = this.rnd, w = this.world;
    for (let k = 0; k < 9000 && this.plants.length < MAX_PLANTS * 0.7; k++) {
      const x = r() * (SIZE - 2) + 1, y = r() * (SIZE - 2) + 1;
      const i = idx(x | 0, y | 0);
      const b = w.biome[i];
      const density = [0.75, 0.08, 0.18, 0.35][b];
      if (r() > density) continue;
      const cands = SPECIES.filter((s) => s.biomes.includes(b));
      const sp = cands[(r() * cands.length) | 0];
      const age = r() * (sp.kind === 'tree' ? 80 : 2) * this.yearLength;
      const p = this.spawn(SPECIES_INDEX[sp.id], x * CELL, y * CELL, 3);
      p.age = age;
      const yrs = age / this.yearLength;
      p.h = sp.maxH * (1 - Math.exp(-sp.rate * yrs / sp.maxH * 3));
      p.d = sp.maxD * Math.min(1, p.h / sp.maxH);
      p.root = Math.max(0.2, p.h * 0.4);
    }
    this.rebuildCanopy();
  }
  spawn(sp, x, z, stage = 0) {
    const p = { id: this.nextId++, sp, x, z, age: 0, stage, h: stage === 0 ? 0 : 0.05, d: 0.005, root: 0.02, leaf: 1, vigor: 1, sap: 0, flower: 0, fruit: 0, woodMoisture: 0.5, lean: 0, dormancy: 10 + this.rnd() * 20 };
    this.plants.push(p);
    return p;
  }
  cellOf(p) { return idx(clamp((p.x / CELL) | 0, 0, SIZE - 1), clamp((p.z / CELL) | 0, 0, SIZE - 1)); }
  rebuildCanopy() {
    this.canopy.fill(0);
    for (const p of this.plants) {
      if (p.stage < 2) continue;
      const cx = (p.x / CELL) | 0, cz = (p.z / CELL) | 0;
      const r = Math.max(0, Math.round(this.crownRadius(p) / CELL));
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        const x = cx + dx, z = cz + dz;
        if (x < 0 || z < 0 || x >= SIZE || z >= SIZE) continue;
        const i = idx(x, z);
        if (p.h > this.canopy[i]) this.canopy[i] = p.h;
      }
    }
  }
  crownRadius(p) { const sp = SPECIES[p.sp]; return sp.kind === 'tree' ? Math.max(0.3, p.h * 0.22) : p.h * 0.5; }
  // 日照：太陽高度 × 雲量 × 上層樹冠による遮光
  lightFor(p, sunFactor) {
    const i = this.cellOf(p);
    const above = this.canopy[i] > p.h + 0.5;
    const tol = SPECIES[p.sp].shadeTol;
    return sunFactor * (above ? 0.15 + tol * 0.5 : 1);
  }
  // dt: ゲーム秒。cells が与えられたらその範囲の植物のみ（LOD）
  update(plants, dt, env) {
    const days = dt / 86400, yearLen = env.yearLength;
    const season = env.seasonIndex;
    for (const p of plants) {
      if (p.dead) continue;
      const sp = SPECIES[p.sp];
      const i = this.cellOf(p);
      const T = env.airTemp(i);
      const soilM = env.soil.moisture[i];
      p.age += days;
      if (p.stage === 0) { // 種：休眠後、水分と温度が揃うと発芽
        p.dormancy -= days;
        if (p.dormancy <= 0 && soilM > 0.2 + sp.water * 0.3 && env.soil.temp[i] > sp.minT && !env.soil.isFrozen(i)) { p.stage = 1; p.h = 0.03; p.age = 0; this.version++; }
        else if (p.dormancy < -yearLen * 2) p.dead = true;
        continue;
      }
      const light = this.lightFor(p, env.sunFactor);
      const tempF = clamp(1 - Math.abs(T - sp.optT) / 22, 0, 1) * (T < sp.minT ? 0 : 1);
      const waterF = clamp(soilM / Math.max(0.05, sp.water), 0, 1) * (env.water.depth[i] > 0.3 && sp.kind !== 'herb' ? 0.5 : 1);
      const soilF = sp.soil[env.soil.surfaceType(i)] ?? 0.2;
      // 落葉樹：秋に葉を落とし、春に芽吹く
      if (sp.deciduous) {
        if (season === 2) p.leaf = Math.max(0, p.leaf - days / (env.daysPerSeason * 0.8));
        else if (season === 3) p.leaf = 0;
        else p.leaf = Math.min(1, p.leaf + days / (env.daysPerSeason * 0.4) * tempF);
        if (season === 2 && sp.kind === 'tree') env.soil.nutrient[i] = Math.min(1, env.soil.nutrient[i] + 0.002 * days * p.h);
      }
      // 光合成量
      const photo = light * tempF * waterF * soilF * (sp.deciduous ? p.leaf : 1) * (0.6 + env.soil.nutrient[i] * 0.4);
      p.vigor += (photo - p.vigor) * clamp(days / 10, 0, 1);
      // 水分吸収：根が広いほど土壌水分を取る
      env.soil.moisture[i] = Math.max(0.01, soilM - photo * 0.002 * days * Math.min(3, p.root));
      // 樹高・幹・根の成長（ロジスティック）
      const yrs = days / yearLen;
      const dh = sp.rate * photo * yrs * 3 * (1 - p.h / sp.maxH);
      p.h = Math.min(sp.maxH, p.h + Math.max(0, dh));
      p.d = Math.max(p.d, sp.maxD * Math.pow(p.h / sp.maxH, 1.2));
      p.root = Math.max(p.root, p.h * 0.45);
      const prevStage = p.stage;
      p.stage = p.h < 0.4 && sp.kind === 'tree' ? 1 : p.h < sp.maxH * 0.35 ? 2 : 3;
      if (sp.kind !== 'tree') p.stage = p.h < sp.maxH * 0.3 ? 1 : 3;
      if (p.stage !== prevStage) this.version++;
      // 樹液：春の昇温期に流れる
      p.sap = sp.kind === 'tree' && season === 0 && T > 2 ? clamp(p.sap + days * 0.2, 0, 1) : Math.max(0, p.sap - days * 0.1);
      // 開花→受粉→結実→種の拡散
      if (p.stage === 3) {
        if (season === sp.flowerSeason) p.flower = clamp(p.flower + days / 7 * photo, 0, 1);
        else p.flower = Math.max(0, p.flower - days / 5);
        const pollinated = p.flower > 0.6 && (env.windSpeed > 1 || sp.kind === 'herb'); // 風媒・虫媒の近似
        if (pollinated) p.fruit = clamp(p.fruit + days / 14, 0, 1);
        if (season === sp.fruitSeason && p.fruit > 0.8) { this.disperse(p, env); p.fruit = 0; }
      }
      // 風による枝のたわみ（描画で使用）
      p.lean = clamp(env.windSpeed * env.windSpeed * p.h / Math.max(0.05, p.d) * 0.00002, 0, 0.35);
      // 長期の日照不足・極端な乾燥で枯死（病気ではない自然な世代交代）
      if (p.vigor < 0.02 && p.age > yearLen * 2 && this.rnd() < 0.002 * days) { p.dead = true; this.version++; }
    }
  }
  disperse(p, env) {
    if (this.plants.length >= MAX_PLANTS) return;
    const sp = SPECIES[p.sp];
    const n = sp.kind === 'tree' ? 3 : 2;
    for (let k = 0; k < n; k++) {
      const dist = (1 + this.rnd() * (sp.kind === 'tree' ? p.h * 1.5 : 6)) * (1 + env.windSpeed / 8);
      const ang = env.windDir + (this.rnd() - 0.5) * 2.4;
      const x = p.x + Math.cos(ang) * dist, z = p.z + Math.sin(ang) * dist;
      if (x < 2 || z < 2 || x > (SIZE - 2) * CELL || z > (SIZE - 2) * CELL) continue;
      this.spawn(p.sp, x, z, 0);
    }
  }
  prune() {
    const before = this.plants.length;
    this.plants = this.plants.filter((p) => !p.dead);
    if (this.plants.length !== before) this.version++;
  }
  nearest(x, z, maxDist = 3, filter = () => true) {
    let best = null, bd = maxDist * maxDist;
    for (const p of this.plants) {
      if (p.dead || !filter(p)) continue;
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  // 伐採：受け口を作った方向（notchAngle）へ倒れる。風が強いと風下へ偏る
  fell(p, notchAngle, windDir = 0, windSpeed = 0) {
    const sp = SPECIES[p.sp];
    const bias = clamp(windSpeed / 30, 0, 0.5);
    const dir = Math.atan2(Math.sin(notchAngle) * (1 - bias) + Math.sin(windDir) * bias, Math.cos(notchAngle) * (1 - bias) + Math.cos(windDir) * bias);
    p.dead = true;
    this.felledCount++;
    this.stumps.push({ x: p.x, z: p.z, d: p.d, sp: p.sp, rings: Math.floor(p.age / this.yearLength) });
    if (!sp.wood) { this.version++; return { dir, log: null }; }
    const length = p.h * 0.85;
    const volume = Math.PI * (p.d / 2) ** 2 * length * 0.5; // テーパー補正
    const log = {
      id: this.nextId++, species: sp.id, wood: sp.wood,
      x: p.x + Math.cos(dir) * length / 2, z: p.z + Math.sin(dir) * length / 2, dir,
      length, diameter: p.d, volume, moisture: p.woodMoisture, decay: 0,
      rings: Math.floor(p.age / this.yearLength),
    };
    this.logs.push(log);
    this.version++;
    return { dir, log };
  }
  logMass(log) { return MATERIALS[log.wood].density * log.volume * (1 + log.moisture * 0.6); }
  // 丸太の乾燥と自然劣化（地面で湿ると腐朽が進む）
  updateLogs(dt, env) {
    const days = dt / 86400;
    for (const l of this.logs) {
      const i = idx(clamp((l.x / CELL) | 0, 0, SIZE - 1), clamp((l.z / CELL) | 0, 0, SIZE - 1));
      const eq = 0.12 + env.soil.moisture[i] * 0.25 + (env.rain > 0.05 ? 0.2 : 0);
      l.moisture += (eq - l.moisture) * clamp(days * MATERIALS[l.wood].dryRate, 0, 1);
      l.decay = clamp(l.decay + days * 0.0008 * (l.moisture > 0.25 ? 2 : 0.3), 0, 1);
    }
    const n = this.logs.length;
    this.logs = this.logs.filter((l) => l.decay < 1);
    if (n !== this.logs.length) this.version++;
  }
}
