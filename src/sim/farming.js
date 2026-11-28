// 第62章：超本格農業 / 第63章：果樹園（作物の病気は実装しない）
import { SIZE, CELL, idx } from './world.js';
import { clamp } from '../core/rng.js';
import { CROPS_EXT, FRUITS_EXT } from './catalog.js';

// base: 生育基準温度℃、gdd: 成熟までの積算温度、opt: 最適気温、ph: 適正pH、n: 窒素要求、y: 区画(4m²)あたり収量kg、
// fam: 科（輪作）、frost: 耐霜性、water: 必要水分、flooded: 湛水栽培、fiber: 繊維作物、seasons: 播種適期
export const CROPS = [
  { id: 'wheat', name: '小麦', fam: 'grass', base: 0, gdd: 1500, opt: 18, ph: [6.0, 7.5], n: 0.5, y: 1.6, frost: true, water: 0.35, seasons: [2, 3] },
  { id: 'rice', name: '稲', fam: 'grass', base: 10, gdd: 1400, opt: 27, ph: [5.5, 6.5], n: 0.5, y: 2.4, frost: false, water: 0.9, flooded: true, seasons: [0, 1] },
  { id: 'corn', name: 'トウモロコシ', fam: 'grass', base: 10, gdd: 1300, opt: 27, ph: [5.8, 7.0], n: 0.8, y: 3.6, frost: false, water: 0.45, seasons: [0, 1] },
  { id: 'potato', name: 'ジャガイモ', fam: 'nightshade', base: 5, gdd: 1100, opt: 17, ph: [5.0, 6.5], n: 0.5, y: 12, frost: false, water: 0.45, seasons: [0, 2] },
  { id: 'sweet_potato', name: 'サツマイモ', fam: 'morning_glory', base: 15, gdd: 1500, opt: 27, ph: [5.5, 6.5], n: 0.2, y: 10, frost: false, water: 0.3, seasons: [0, 1] },
  { id: 'tomato', name: 'トマト', fam: 'nightshade', base: 10, gdd: 1200, opt: 24, ph: [6.0, 6.8], n: 0.6, y: 16, frost: false, water: 0.5, seasons: [0, 1] },
  { id: 'eggplant', name: 'ナス', fam: 'nightshade', base: 12, gdd: 1300, opt: 26, ph: [6.0, 6.8], n: 0.7, y: 12, frost: false, water: 0.55, seasons: [0, 1] },
  { id: 'pepper', name: 'ピーマン', fam: 'nightshade', base: 12, gdd: 1300, opt: 25, ph: [6.0, 6.8], n: 0.6, y: 8, frost: false, water: 0.5, seasons: [0, 1] },
  { id: 'cabbage', name: 'キャベツ', fam: 'brassica', base: 4, gdd: 900, opt: 16, ph: [6.0, 7.5], n: 0.8, y: 14, frost: true, water: 0.5, seasons: [0, 2] },
  { id: 'lettuce', name: 'レタス', fam: 'aster', base: 4, gdd: 600, opt: 16, ph: [6.0, 7.0], n: 0.4, y: 6, frost: true, water: 0.55, seasons: [0, 2] },
  { id: 'spinach', name: 'ホウレンソウ', fam: 'amaranth', base: 2, gdd: 500, opt: 15, ph: [6.5, 7.5], n: 0.6, y: 5, frost: true, water: 0.5, seasons: [2, 3, 0] },
  { id: 'carrot', name: 'ニンジン', fam: 'umbellifer', base: 4, gdd: 1000, opt: 18, ph: [6.0, 6.8], n: 0.3, y: 10, frost: true, water: 0.45, seasons: [0, 2] },
  { id: 'radish', name: 'ダイコン', fam: 'brassica', base: 4, gdd: 700, opt: 17, ph: [5.8, 6.8], n: 0.4, y: 14, frost: true, water: 0.45, seasons: [2] },
  { id: 'onion', name: 'タマネギ', fam: 'allium', base: 4, gdd: 1600, opt: 18, ph: [6.0, 7.0], n: 0.4, y: 10, frost: true, water: 0.4, seasons: [2, 3] },
  { id: 'garlic', name: 'ニンニク', fam: 'allium', base: 0, gdd: 1700, opt: 15, ph: [6.0, 7.0], n: 0.4, y: 3, frost: true, water: 0.35, seasons: [2] },
  { id: 'soybean', name: '大豆', fam: 'legume', base: 10, gdd: 1300, opt: 25, ph: [6.0, 7.0], n: -0.4, y: 1.2, frost: false, water: 0.45, seasons: [0, 1] },
  { id: 'pea', name: 'エンドウ', fam: 'legume', base: 4, gdd: 900, opt: 16, ph: [6.0, 7.5], n: -0.3, y: 2, frost: true, water: 0.45, seasons: [2, 3] },
  { id: 'pumpkin', name: 'カボチャ', fam: 'cucurbit', base: 10, gdd: 1200, opt: 24, ph: [6.0, 6.8], n: 0.5, y: 14, frost: false, water: 0.4, seasons: [0, 1] },
  { id: 'cucumber', name: 'キュウリ', fam: 'cucurbit', base: 12, gdd: 900, opt: 25, ph: [6.0, 7.0], n: 0.6, y: 12, frost: false, water: 0.6, seasons: [0, 1] },
  { id: 'watermelon', name: 'スイカ', fam: 'cucurbit', base: 13, gdd: 1400, opt: 28, ph: [6.0, 6.8], n: 0.5, y: 20, frost: false, water: 0.4, seasons: [0, 1] },
  { id: 'strawberry', name: 'イチゴ', fam: 'rose', base: 5, gdd: 1100, opt: 18, ph: [5.5, 6.5], n: 0.4, y: 3, frost: true, water: 0.5, seasons: [2] },
  { id: 'sunflower', name: 'ヒマワリ', fam: 'aster', base: 6, gdd: 1500, opt: 25, ph: [6.0, 7.5], n: 0.5, y: 1, frost: false, water: 0.35, seasons: [0, 1] },
  { id: 'cotton', name: 'ワタ', fam: 'mallow', base: 15, gdd: 1800, opt: 28, ph: [5.8, 7.0], n: 0.6, y: 1, frost: false, water: 0.4, fiber: true, seasons: [0, 1] },
  { id: 'flax', name: 'アマ', fam: 'flax', base: 3, gdd: 1000, opt: 17, ph: [6.0, 7.0], n: 0.3, y: 1.5, frost: true, water: 0.4, fiber: true, seasons: [0] },
];
for (const [id, name, fam, base, gdd, opt, ph0, ph1, n, y, frost, water, seasons, kcal, unit, type] of CROPS_EXT) CROPS.push({ id, name, fam, base, gdd, opt, ph: [ph0, ph1], n, y, frost, water, seasons, kcal, unit, type, fiber: type === 'fiber', flooded: id === 'lotus_root' });
export const CROP_INDEX = Object.fromEntries(CROPS.map((c, i) => [c.id, i]));
export const CROP_STAGES = ['発芽前', '発芽', '栄養成長', '開花', '結実', '成熟', '過熟'];
// 果樹：juv=実がなるまでの年数, self=自家結実性, bloom=開花季節, ripe=収穫季節, y=1本あたり最大kg
export const FRUIT_TREES = [
  { id: 'apple', name: 'リンゴ', juv: 3, self: false, bloom: 0, ripe: 2, y: 40, base: 5, frostHardy: true },
  { id: 'pear', name: 'ナシ', juv: 3, self: false, bloom: 0, ripe: 2, y: 35, base: 6, frostHardy: true },
  { id: 'peach', name: 'モモ', juv: 2, self: true, bloom: 0, ripe: 1, y: 25, base: 7, frostHardy: false },
  { id: 'cherry', name: 'サクランボ', juv: 3, self: false, bloom: 0, ripe: 1, y: 15, base: 5, frostHardy: true },
  { id: 'plum', name: 'スモモ', juv: 2, self: false, bloom: 0, ripe: 1, y: 20, base: 5, frostHardy: true },
  { id: 'citrus', name: 'ミカン', juv: 3, self: true, bloom: 0, ripe: 3, y: 30, base: 12, frostHardy: false },
  { id: 'lemon', name: 'レモン', juv: 3, self: true, bloom: 0, ripe: 3, y: 20, base: 12, frostHardy: false },
  { id: 'grape', name: 'ブドウ', juv: 2, self: true, bloom: 0, ripe: 2, y: 12, base: 10, frostHardy: true },
  { id: 'fig', name: 'イチジク', juv: 2, self: true, bloom: 1, ripe: 1, y: 10, base: 10, frostHardy: false },
  { id: 'persimmon', name: 'カキ', juv: 3, self: true, bloom: 0, ripe: 2, y: 30, base: 8, frostHardy: true },
  { id: 'olive', name: 'オリーブ', juv: 3, self: false, bloom: 0, ripe: 3, y: 15, base: 12, frostHardy: false },
  { id: 'blueberry', name: 'ブルーベリー', juv: 2, self: false, bloom: 0, ripe: 1, y: 4, base: 5, frostHardy: true },
  { id: 'kiwi', name: 'キウイ', juv: 3, self: false, bloom: 0, ripe: 2, y: 25, base: 8, frostHardy: false },
  { id: 'chestnut', name: 'クリ', juv: 3, self: false, bloom: 1, ripe: 2, y: 20, base: 6, frostHardy: true },
  { id: 'walnut', name: 'クルミ', juv: 4, self: true, bloom: 0, ripe: 2, y: 25, base: 6, frostHardy: true },
];
for (const [id, name, juv, self, bloom, ripe, y, base, frostHardy, kcal] of FRUITS_EXT) FRUIT_TREES.push({ id, name, juv, self, bloom, ripe, y, base, frostHardy, kcal });
export const FRUIT_INDEX = Object.fromEntries(FRUIT_TREES.map((c, i) => [c.id, i]));
const FERT = { compost: { n: 0.15, p: 0.1, k: 0.15, om: 0.2 }, manure: { n: 0.25, p: 0.15, k: 0.2, om: 0.15 }, wood_ash: { n: 0, p: 0.1, k: 0.35, om: 0, ph: 0.4 }, lime: { n: 0, p: 0, k: 0, om: 0, ph: 0.8 }, fertilizer: { n: 0.4, p: 0.3, k: 0.3, om: 0 } };

export class FarmSystem {
  constructor(sim) { this.sim = sim; this.plots = new Map(); this.trees = []; this.nextId = 1; this.version = 0; }
  key(cx, cz) { return `${cx},${cz}`; }
  plotAt(x, z) { return this.plots.get(this.key(Math.floor(x / CELL), Math.floor(z / CELL))); }
  cellIdx(p) { return idx(clamp(p.cx, 0, SIZE - 1), clamp(p.cz, 0, SIZE - 1)); }
  // 耕す：土を柔らかくし、雑草を除去。初期pHは土質から
  till(x, z) {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL), i = idx(cx, cz);
    const soil = this.sim.soil, t = soil.surfaceType(i);
    if (t >= 4) return { ok: false, reason: '砂利・岩盤は耕せません' };
    let p = this.plots.get(this.key(cx, cz));
    if (!p) { p = { cx, cz, ph: [5.8, 6.4, 6.2, 7.2][t] ?? 6.5, n: soil.nutrient[i] * 0.8, p: 0.4, k: 0.4, om: soil.nutrient[i], weeds: 0, crop: null, history: [], hydro: false }; this.plots.set(this.key(cx, cz), p); }
    p.weeds = 0; soil.compaction[i] = 0; p.tilled = true; this.version++;
    return { ok: true, plot: p };
  }
  plant(p, cropId, traits = null) {
    if (!p?.tilled && !p?.hydro) return { ok: false, reason: '先に耕してください' };
    if (p.crop) return { ok: false, reason: '既に植わっています' };
    const c = CROPS[CROP_INDEX[cropId]];
    p.crop = { id: cropId, gdd: 0, biomass: 0, stage: 0, health: 1, stress: 0, quality: 1, sown: this.sim.time.t, traits: traits ?? { yield: 1, speed: 1, cold: 0 }, inSeason: c.seasons.includes(this.sim.time.seasonIndex) };
    this.version++;
    return { ok: true };
  }
  fertilize(p, kind) { const f = FERT[kind]; if (!f) return false; p.n = clamp(p.n + f.n, 0, 1.5); p.p = clamp(p.p + f.p, 0, 1.5); p.k = clamp(p.k + f.k, 0, 1.5); p.om = clamp(p.om + f.om, 0, 1); if (f.ph) p.ph = clamp(p.ph + f.ph, 4, 8.5); return true; }
  weed(p) { const w = p.weeds; p.weeds = 0; return w; }
  water(p, liters) { this.sim.soil.addWater(this.cellIdx(p), liters / 1000 / (CELL * CELL) * 10); }
  // 環境（温室＝ガラス屋根の部屋内なら室温）
  envOf(p) {
    const sim = this.sim, i = this.cellIdx(p);
    const room = sim.indoor?.roomAt(p.cx * CELL + 1, p.cz * CELL + 1, sim.world.height[i] + 0.5);
    const st = room ? sim.indoor.state.get(room.id) : null;
    const glass = room && room.cells.every(([a, b]) => sim.structure.parts.get(`R:${a},${b},${room.lv}`)?.type === 'roof_glass');
    const sun = Math.max(0, Math.sin(sim.time.sunPosition().altitude));
    return { T: st ? st.T : sim.airT[i], greenhouse: !!glass, light: (room && !glass ? 0.1 : 1) * (1 - sim.weather.cloudCover * 0.5), dayLen: sim.time.dayLengthHours(), sun, moisture: p.hydro ? 0.8 : sim.soil.moisture[i], flooded: sim.water.depth[i] > 0.03 };
  }
  stepPlot(p, days) {
    const sim = this.sim, i = this.cellIdx(p), env = this.envOf(p);
    // 有機物の分解（無機化）で窒素が少しずつ供給される（地温が高いほど速い）
    if (env.T > 5) { const m = p.om * 0.003 * days * Math.min(2, env.T / 15); p.n = clamp(p.n + m, 0, 1.5); p.om = clamp(p.om - m * 0.3, 0, 1); }
    if (!p.crop) { if (p.tilled && env.T > 5) p.weeds = clamp(p.weeds + 0.01 * days * (0.5 + p.n), 0, 1); return; }
    const c = CROPS[CROP_INDEX[p.crop.id]], cr = p.crop;
    // 発芽：地温と水分
    if (cr.stage === 0) {
      if (sim.soil.temp[i] >= c.base + 2 - cr.traits.cold * 3 && env.moisture > 0.25) { cr.stage = 1; cr.gdd = 0; }
      return;
    }
    // 積算温度（GDD）
    const dd = Math.max(0, Math.min(env.T, 32) - c.base) * days * cr.traits.speed;
    cr.gdd += dd;
    const f = cr.gdd / c.gdd;
    cr.stage = f < 0.1 ? 1 : f < 0.55 ? 2 : f < 0.7 ? 3 : f < 1 ? 4 : f < 1.35 ? 5 : 6;
    // 生育係数：温度・水分・光・窒素・pH・雑草
    const tempF = clamp(1 - Math.abs(env.T - c.opt) / 18, 0, 1);
    const waterF = c.flooded ? (env.flooded ? 1 : 0.35) : clamp(1 - Math.abs(env.moisture - c.water) * 2.2, 0, 1);
    const nF = c.n < 0 ? 1 : clamp(0.3 + p.n / Math.max(0.1, c.n) * 0.9, 0, 1); // 無施肥でも土壌の地力で3割は育つ
    const phF = env.moisture != null ? clamp(1 - Math.max(0, c.ph[0] - p.ph, p.ph - c.ph[1]) * 0.6, 0, 1) : 1;
    const weedF = 1 - p.weeds * 0.6;
    const lightF = env.light * (0.75 + 0.25 * Math.min(1, env.dayLen / 14));
    const growth = tempF * waterF * nF * phF * weedF * lightF;
    if (cr.stage <= 5) cr.biomass += growth * dd / c.gdd;
    cr.stress += (1 - growth) * dd / c.gdd;
    // 霜害（気象による被害。病気ではない）
    if (env.T < -1 + cr.traits.cold * 4 && !c.frost && !env.greenhouse) cr.health = Math.max(0, cr.health - 0.2 * days);
    if (cr.stage === 6) cr.quality = Math.max(0.2, cr.quality - 0.05 * days); // 収穫遅れで品質低下
    // 養分吸収（マメ科は窒素固定）
    p.n = clamp(p.n - c.n * 0.4 * dd / c.gdd, 0, 1.5); p.k = clamp(p.k - 0.2 * dd / c.gdd, 0, 1.5);
    p.weeds = clamp(p.weeds + 0.008 * days, 0, 1);
    if (!env.greenhouse && !p.hydro) sim.soil.moisture[i] = Math.max(0.02, sim.soil.moisture[i] - growth * 0.01 * days);
    p.om = clamp(p.om - 0.001 * days, 0, 1);
  }
  harvest(p) {
    const cr = p.crop; if (!cr) return { ok: false, reason: '作物がありません' };
    if (cr.stage < 5) return { ok: false, reason: `まだ${CROP_STAGES[cr.stage]}です` };
    const c = CROPS[CROP_INDEX[cr.id]];
    // 輪作：同じ科の連作は収量減
    const repeats = p.history.slice(-2).filter((h) => h === c.fam).length;
    const rotation = 1 - repeats * 0.15;
    const kg = c.y * clamp(cr.biomass, 0, 1.3) * cr.health * cr.traits.yield * rotation;
    const quality = clamp(cr.quality * (1 - cr.stress * 0.5) * (cr.inSeason ? 1 : 0.85), 0, 1);
    const size = clamp(0.6 + cr.biomass * 0.5 - cr.stress * 0.3, 0.3, 1.5);
    // 種の採取：形質が受け継がれ、わずかに変異（品種改良）
    const mut = () => (Math.random() - 0.5) * 0.08;
    const seedTraits = { yield: clamp(cr.traits.yield * (1 + mut()) + (quality > 0.8 ? 0.02 : 0), 0.5, 2), speed: clamp(cr.traits.speed * (1 + mut()), 0.6, 1.6), cold: clamp(cr.traits.cold + mut() + (cr.health < 1 && cr.health > 0.5 ? 0.02 : 0), 0, 1) };
    p.history.push(c.fam); if (p.history.length > 4) p.history.shift();
    if (c.fam === 'legume') p.n = clamp(p.n + 0.25, 0, 1.5);
    p.crop = null; p.tilled = true; this.version++;
    return { ok: true, crop: c.id, kg, quality, size, seeds: Math.max(1, Math.round(kg * 2)), seedTraits, rotation };
  }
  // 品種改良：2つの区画の作物を交配（隣接）→ 形質を平均し変異
  crossBreed(a, b) {
    if (!a.crop || !b.crop || a.crop.id !== b.crop.id || a.crop.stage < 3 || b.crop.stage < 3) return null;
    const t = (k) => clamp((a.crop.traits[k] + b.crop.traits[k]) / 2 * (1 + (Math.random() - 0.4) * 0.1), 0, 2);
    return { yield: t('yield'), speed: t('speed'), cold: t('cold') };
  }
  // ---- 果樹園 ----
  plantTree(x, z, id) {
    const tree = { id: this.nextId++, sp: id, x, z, age: 0, pruned: 0, flowers: 0, pollinated: 0, fruits: 0, fruitSize: 0, sugar: 0, health: 1, harvestedYear: -1 };
    this.trees.push(tree); this.version++; return tree;
  }
  prune(t) { if (this.sim.time.seasonIndex !== 3) return { ok: false, reason: '剪定は冬に行います' }; t.pruned = 1; t.overgrowth = 0; return { ok: true }; }
  stepTree(t, days) {
    const sim = this.sim, sp = FRUIT_TREES[FRUIT_INDEX[t.sp]], season = sim.time.seasonIndex, yearLen = sim.time.yearLength;
    const i = idx(clamp(Math.floor(t.x / CELL), 0, SIZE - 1), clamp(Math.floor(t.z / CELL), 0, SIZE - 1));
    const T = sim.airT[i];
    t.age += days / yearLen;
    t.overgrowth = clamp((t.overgrowth ?? 0) + days / yearLen * 0.6, 0, 1);
    if (!sp.frostHardy && T < -3) t.health = Math.max(0.2, t.health - 0.05 * days);
    else t.health = Math.min(1, t.health + 0.01 * days);
    if (t.age < sp.juv) return;
    // 開花：基準温度を超えた開花季節に花が増える
    if (season === sp.bloom && T > sp.base) t.flowers = clamp(t.flowers + days * 0.08, 0, 1);
    // 受粉：自家結実性・他品種の果樹・ミツバチ
    if (t.flowers > 0.3 && season === sp.bloom) {
      const partner = sp.self || this.trees.some((o) => o !== t && o.sp === t.sp && o.age >= sp.juv && Math.hypot(o.x - t.x, o.z - t.z) < 30);
      const bees = sim.animals?.list.filter((a) => a.sp === 'bee' && Math.hypot(a.x - t.x, a.z - t.z) < 60).length ?? 0;
      const rate = (partner ? 0.06 : 0.01) + bees * 0.02 + (sim.weather.windSpeed > 2 ? 0.01 : 0);
      t.pollinated = clamp(t.pollinated + rate * days, 0, 1);
    }
    // 結実と肥大：剪定で大きく甘く、放置すると小さい実が多い
    if (season !== sp.bloom || t.pollinated > 0.5) {
      if (t.pollinated > 0.1 && t.fruits === 0 && season !== sp.ripe) t.fruits = Math.round(sp.y / 0.2 * t.pollinated * (1 + t.overgrowth * 0.5) * Math.min(1, (t.age - sp.juv + 1) / 3));
      if (t.fruits > 0) { t.fruitSize = clamp(t.fruitSize + days * 0.015 * t.health * (1 - t.overgrowth * 0.4), 0, 1); if (season === sp.ripe) t.sugar = clamp(t.sugar + days * 0.04 * (0.7 + t.pruned * 0.3), 0, 1.2); }
    }
    if (season === (sp.bloom + 3) % 4) { t.flowers = 0; if (t.fruits === 0) t.pollinated = 0; }
  }
  harvestTree(t) {
    const sp = FRUIT_TREES[FRUIT_INDEX[t.sp]];
    if (!t.fruits) return { ok: false, reason: '実がなっていません' };
    if (t.sugar < 0.4) return { ok: false, reason: `まだ熟していません（熟度${Math.round(t.sugar * 100)}%）` };
    const kgEach = 0.08 + t.fruitSize * 0.25;
    const quality = clamp((t.sugar > 1 ? 2 - t.sugar : t.sugar) * (0.6 + t.pruned * 0.4) * t.health, 0, 1);
    const res = { ok: true, fruit: sp.id, count: t.fruits, kg: t.fruits * kgEach, quality, seeds: Math.min(10, t.fruits) };
    t.fruits = 0; t.fruitSize = 0; t.sugar = 0; t.pollinated = 0; t.pruned = 0; t.harvestedYear = this.sim.time.year;
    return res;
  }
  step(dt) {
    const days = dt / 86400;
    for (const p of this.plots.values()) this.stepPlot(p, days);
    for (const t of this.trees) this.stepTree(t, days);
  }
  toJSON() { return { plots: [...this.plots.values()], trees: this.trees, nextId: this.nextId }; }
  load(o) { this.plots = new Map(o.plots.map((p) => [this.key(p.cx, p.cz), p])); this.trees = o.trees; this.nextId = o.nextId; this.version++; }
}
