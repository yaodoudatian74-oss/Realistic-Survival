// 第68章：料理の物理シミュレーション / 第69章：食品保存（腐敗した食材は使用不可・食中毒は発生しない）
import { ITEMS, VEG_IDS } from './items.js';
import { CROPS } from './farming.js';
import { clamp } from '../core/rng.js';

const CP_WATER = 4186, LATENT_VAP = 2.26e6, LATENT_FUS = 334e3;
// 食材の組成（含水率・比熱・密度・デンプン/たんぱく質/糖/脂質）。未登録の食品は分類から推定
const COMPOSITION = {
  default_veg: { water: 0.9, starch: 0.04, protein: 0.01, sugar: 0.03, fat: 0, dens: 950 },
  potato: { water: 0.79, starch: 0.17, protein: 0.02, sugar: 0.01, fat: 0, dens: 1080 }, sweet_potato: { water: 0.7, starch: 0.2, protein: 0.02, sugar: 0.06, fat: 0, dens: 1050 },
  wheat: { water: 0.13, starch: 0.7, protein: 0.12, sugar: 0.01, fat: 0.02, dens: 780 }, rice: { water: 0.13, starch: 0.78, protein: 0.07, sugar: 0, fat: 0.01, dens: 850 }, corn: { water: 0.72, starch: 0.19, protein: 0.03, sugar: 0.06, fat: 0.01, dens: 1000 },
  soybean: { water: 0.1, starch: 0.3, protein: 0.36, sugar: 0.07, fat: 0.2, dens: 750 }, pumpkin: { water: 0.86, starch: 0.08, protein: 0.01, sugar: 0.04, fat: 0, dens: 980 },
  egg: { water: 0.76, starch: 0, protein: 0.13, sugar: 0, fat: 0.1, dens: 1030 }, milk: { water: 0.87, starch: 0, protein: 0.034, sugar: 0.05, fat: 0.037, dens: 1030 },
  fruit: { water: 0.85, starch: 0.01, protein: 0.005, sugar: 0.12, fat: 0, dens: 980 }, nut: { water: 0.05, starch: 0.15, protein: 0.15, sugar: 0.04, fat: 0.6, dens: 700 },
  honey: { water: 0.17, starch: 0, protein: 0, sugar: 0.82, fat: 0, dens: 1420 }, flour: { water: 0.12, starch: 0.72, protein: 0.12, sugar: 0.01, fat: 0.01, dens: 600 },
};
export function composition(id) {
  const it = ITEMS[id] ?? {};
  if (it.comp) return it.comp;
  if (it.crop && COMPOSITION[it.crop]) return COMPOSITION[it.crop];
  if (it.fruit) return ['walnut', 'chestnut'].includes(it.fruit) ? COMPOSITION.nut : COMPOSITION.fruit;
  if (id.startsWith('egg_')) return COMPOSITION.egg;
  if (id.startsWith('milk_')) return COMPOSITION.milk;
  return COMPOSITION[id] ?? COMPOSITION.default_veg;
}
// 切り方：塊の大きさ（m）。小さいほど表面積が増え、火の通りが速い
export const CUTS = { whole: { name: 'そのまま', size: null }, large: { name: '大きめ（4cm）', size: 0.04 }, medium: { name: '一口大（2cm）', size: 0.02 }, small: { name: '角切り（1cm）', size: 0.01 }, mince: { name: 'みじん切り（3mm）', size: 0.003 } };
// 調理器具：最大熱入力（W）、蓋で蒸発を抑える
export const COOKWARE = { pot: { name: '鍋', maxW: 3000, liquid: true }, pan: { name: 'フライパン', maxW: 2500, liquid: false, maxT: 260 }, oven: { name: 'オーブン', maxW: 2500, air: true, maxT: 300 } };

export class CookSession {
  constructor(ware = 'pot') { this.ware = ware; this.items = []; this.waterKg = 0; this.waterT = 20; this.oilKg = 0; this.panT = 20; this.airT = 20; this.power = 0; this.lid = false; this.salt = 0; this.sugarAdd = 0; this.spice = 0; this.vinegar = 0; this.yeast = 0; this.steam = 0; this.aroma = 0; this.t = 0; this.log = []; }
  add(id, mass, cut = 'whole') {
    const c = composition(id), it = ITEMS[id] ?? {};
    const size = CUTS[cut].size ?? Math.cbrt(mass / c.dens);
    this.items.push({ id, mass, cut, size, water: c.water, starch: c.starch, protein: c.protein, sugar: c.sugar, fat: c.fat, dens: c.dens, Ts: 20, Tc: 20, brown: 0, done: 0, frozen: 0, kcalPerKg: (it.calories ?? 5) * 20 / Math.max(0.01, it.mass ?? 0.2), fresh: 1 });
  }
  addWater(kg) { this.waterKg += kg; }
  addOil(kg) { this.oilKg += kg; }
  season(kind, g) { this[kind === 'salt' ? 'salt' : kind === 'sugar' ? 'sugarAdd' : kind === 'vinegar' ? 'vinegar' : kind === 'yeast' ? 'yeast' : 'spice'] += g / 1000; }
  mass() { return this.items.reduce((s, x) => s + x.mass, 0); }
  // 熱の移動（集中定数モデル）：表面は熱媒体（湯・油・空気）と熱伝達、中心は大きさの2乗に比例して遅れる
  step(dt, ambient = 20) {
    const W = COOKWARE[this.ware];
    const P = this.power * W.maxW;
    this.t += dt;
    let evap = 0;
    if (this.ware === 'pot' && this.waterKg > 0.01) {
      const C = this.waterKg * CP_WATER + this.mass() * 3500 + 1500;
      let q = P * dt - (this.waterT - ambient) * 4 * dt;
      // 食材が吸う熱
      for (const x of this.items) q -= 600 * this.area(x) * (this.waterT - x.Ts) * dt * 0.5;
      this.waterT += q / C;
      if (this.waterT > 100) { evap = (this.waterT - 100) * C / LATENT_VAP; this.waterT = 100; }
      evap += this.waterT > 70 && !this.lid ? (this.waterT - 70) / 30 * 0.00002 * dt : 0;
      evap = Math.min(evap * (this.lid ? 0.3 : 1), this.waterKg);
      this.waterKg -= evap;
      for (const x of this.items) this.heatItem(x, this.waterT, 600, dt);
    } else if (this.ware === 'pan' || (this.ware === 'pot' && this.waterKg <= 0.01)) {
      const C = 2500 + this.oilKg * 2000 + this.mass() * 1500;
      this.panT = clamp(this.panT + (P * dt - (this.panT - ambient) * 6 * dt) / C, ambient - 1, W.maxT ?? 300);
      for (const x of this.items) this.heatItem(x, this.panT, this.oilKg > 0.005 ? 300 : 120, dt);
    } else if (this.ware === 'oven') {
      const C = 20000;
      this.airT = clamp(this.airT + (P * dt - (this.airT - ambient) * 12 * dt) / C, ambient - 1, W.maxT);
      for (const x of this.items) this.heatItem(x, this.airT, 25, dt);
    }
    // 発酵（イースト）：25〜38℃で生地が膨らむ
    if (this.yeast > 0) for (const x of this.items) if (x.starch > 0.3 && x.Tc > 20 && x.Tc < 45) x.rise = clamp((x.rise ?? 0) + dt / 3600 * (1 - Math.abs(x.Tc - 32) / 15), 0, 1.2);
    this.steam = evap / Math.max(dt, 1e-3) * 1000; // g/s
    this.aroma = this.items.reduce((s, x) => s + (x.browning ?? 0), 0) * 1000 + this.spice * 50;
    return { steam: this.steam, aroma: this.aroma };
  }
  area(x) { const n = x.mass / (x.dens * x.size ** 3); return Math.max(n, 1) * 6 * x.size ** 2; }
  heatItem(x, Tm, h, dt) {
    const surfaceC = x.mass * 3600 * Math.min(1, 0.002 / x.size + 0.2);
    // 表面温度：熱伝達。水分が多い表面は100℃で止まる（蒸発で冷やされる）
    const cap = x.water > 0.2 && this.ware !== 'pot' ? 100 + (1 - x.water) * 250 : 200; // 表面は内部より早く乾く
    x.Ts = clamp(x.Ts + h * this.area(x) * (Tm - x.Ts) * dt / surfaceC, -30, Math.max(cap, Tm < cap ? Tm : cap));
    // 中心温度：拡散時間 τ ≈ ρc(L/2)²/k
    const tau = x.dens * 3600 * (x.size / 2) ** 2 / 0.5;
    x.Tc += (x.Ts - x.Tc) * (1 - Math.exp(-dt / Math.max(1, tau)));
    // 凍結・解凍（潜熱）
    if (x.Tc < -1 && x.frozen < 1) { x.frozen = clamp(x.frozen + dt / Math.max(60, tau * 3), 0, 1); x.Tc = Math.max(x.Tc, -1.5); }
    if (x.Tc > 0 && x.frozen > 0) { x.frozen = clamp(x.frozen - dt / Math.max(60, tau * 3), 0, 1); x.Tc = Math.min(x.Tc, 0.5); }
    // 加熱による変化：デンプンの糊化（60℃〜）・たんぱく質の凝固（62℃〜）
    if (x.Tc > 60) x.done = clamp(x.done + dt / (300 + 1500 * (x.starch > 0.3 ? 1 : 0.3)) * (x.Tc - 55) / 40, 0, 2);
    // 水分の蒸発（焼く・炒める・乾燥）
    if (this.ware !== 'pot' && x.Ts > 95 && x.water > 0.05) { const e = Math.min(x.water * x.mass, (x.Ts - 95) * this.area(x) * 0.00005 * dt); x.mass -= e; x.water = (x.water * (x.mass + e) - e) / x.mass; }
    // 焼き色（メイラード反応・カラメル化）：表面140℃以上・低水分で進む
    if (x.Ts > 140) { const r = Math.exp((x.Ts - 140) / 35) * 0.0005 * (1.2 - x.water) * (x.sugar + x.protein + 0.1) * dt; x.brown = clamp(x.brown + r, 0, 2); x.browning = r; }
    else x.browning = 0;
    // 煮込みで食材が水を吸う（米・麦・豆）
    if (this.ware === 'pot' && this.waterKg > 0 && x.starch > 0.3 && x.Tc > 70) { const ab = Math.min(this.waterKg, x.mass * 0.0004 * dt); this.waterKg -= ab; x.water = (x.water * x.mass + ab) / (x.mass + ab); x.mass += ab; }
  }
  // 食感と味の評価
  evaluate() {
    if (!this.items.length) return null;
    const m = this.mass() + this.waterKg;
    const saltPct = this.salt / Math.max(0.05, m) * 100;
    const avg = (f) => this.items.reduce((s, x) => s + f(x) * x.mass, 0) / this.mass();
    const done = avg((x) => x.done), brown = avg((x) => x.brown), rise = avg((x) => x.rise ?? 0);
    const texture = clamp(done < 1 ? done : 1 - (done - 1) * 0.8, 0, 1) * (avg((x) => x.frozen) > 0.2 ? 0.5 : 1);
    const saltScore = clamp(1 - Math.abs(saltPct - 0.9) / 1.2, 0, 1);
    const brownScore = this.ware === 'pot' ? 1 - Math.min(1, brown) * 0.3 : clamp(1 - Math.abs(brown - 0.6) / 0.6, 0, 1);
    const sweet = avg((x) => x.sugar) + this.sugarAdd / m;
    const taste = clamp(saltScore * 0.45 + brownScore * 0.35 + Math.min(0.2, this.spice / m * 20) + (sweet > 0.1 ? 0.1 : 0), 0, 1);
    const kcal = this.items.reduce((s, x) => s + x.kcalPerKg * x.mass / Math.max(0.3, 1 - (x.water - 0.7)), 0);
    return { name: this.dishName({ done, brown, rise, sweet }), texture, taste, quality: texture * 0.5 + taste * 0.5, kcal, mass: m, water: this.waterKg, burnt: brown > 1.3 };
  }
  dishName({ done, brown, rise, sweet }) {
    const ids = this.items.map((x) => x.id), has = (p) => ids.some((i) => i.includes(p));
    const vegs = [...new Set(this.items.map((x) => ITEMS[x.id]?.crop).filter((c) => c && VEG_IDS.includes(c)))];
    const W = this.waterKg, ware = this.ware, sweetener = sweet > 0.25 || this.sugarAdd > 0.02;
    // 第94章：材料と調理法から料理が決まる（拡張）
    if (ware === 'pot' && W > 0.2 && has('dried_tea')) return '緑茶';
    if (ware === 'pot' && W > 0.2 && (has('dried_') || has('crop_mint')) && vegs.length === 0 && !has('flour')) return 'ハーブティー';
    if (done >= 0.3) {
      if (has('flour_buckwheat') && ware === 'pot') return 'そば';
      if ((has('crop_chili') || has('crop_ginger')) && vegs.length >= 2 && ware === 'pot') return '野菜カレー';
      if (['crop_chickpea', 'crop_lentil', 'crop_adzuki', 'crop_kidney_bean', 'crop_mung_bean', 'crop_soybean'].some((i) => ids.includes(i)) && ware === 'pot') return '豆の煮込み';
      if (has('crop_oats') || has('flour_oats')) return 'オートミール';
      if (has('flour_rye') && this.yeast > 0 && ware === 'oven') return 'ライ麦パン';
      if (has('cornmeal') && ware === 'oven') return 'コーンブレッド';
      if (has('flour') && ware === 'oven' && has('crop_tomato') && has('cheese')) return 'ピザ';
      if (has('flour') && ware === 'oven' && has('fruit_')) return 'フルーツパイ';
      if (has('flour') && ware === 'oven' && has('honey')) return 'はちみつケーキ';
      if (has('flour') && ware === 'oven' && has('butter') && !this.yeast) return 'クッキー';
      if (has('flour') && ware === 'pan' && ['strawberry', 'blueberry', 'raspberry', 'mulberry'].some((b) => has(b))) return 'ベリーのパンケーキ';
      if (has('flour') && has('egg') && ware === 'pot' && W > 0.3) return 'ゆで麺';
      if (has('flour') && vegs.length && ware === 'pot') return '水餃子';
      if (has('crop_potato') && has('milk') && has('cheese') && ware === 'oven') return 'グラタン';
      if (has('crop_potato') && (has('milk') || has('butter')) && ware === 'pot' && W < 0.1) return 'マッシュポテト';
      if (has('crop_rice') && ware === 'pan') return '炒飯';
      if (has('crop_rice') && (has('cheese') || has('butter')) && ware === 'pot') return 'リゾット';
      if (has('crop_rice') && vegs.length && ware === 'pot' && W < 0.1) return 'ピラフ';
      if (has('crop_corn') && ware === 'pot' && W > 0.3) return 'コーンスープ';
      if (vegs.length >= 2 && ware === 'oven') return '野菜のロースト';
      if (vegs.length === 1 && this.items.length <= 2 && !sweetener) {
        const c = CROPS.find((k) => k.id === vegs[0]);
        if (ware === 'pot' && W > 0.3 && c.id !== 'pumpkin') return `${c.name}のスープ`;
        if ((ware === 'pan' || ware === 'oven') && brown > 0.3 && !['sweet_potato', 'potato'].includes(c.id)) return `焼き${c.name}`;
      }
    }
    const veg = this.items.filter((x) => (ITEMS[x.id]?.crop) && !['wheat', 'rice', 'corn'].includes(ITEMS[x.id].crop)).length;
    if (done < 0.3) return ids.length > 1 && veg > 1 ? 'サラダ' : '生の食材';
    if (has('fruit') && sweet > 0.3 && this.ware === 'pot' && this.waterKg < 0.05) return 'ジャム';
    if (has('wheat') && this.yeast > 0 && rise > 0.6 && this.ware === 'oven') return 'パン';
    if (has('wheat') && this.ware === 'pan') return 'パンケーキ';
    if (has('rice') && this.ware === 'pot') return this.waterKg > 0.3 ? 'おかゆ' : 'ご飯';
    if (has('egg') && this.ware === 'pan') return veg ? '野菜オムレツ' : '目玉焼き';
    if (has('egg') && this.ware === 'pot') return 'ゆで卵';
    if (this.ware === 'pot' && this.waterKg > 0.3) return veg >= 2 ? '野菜スープ' : has('pumpkin') ? 'カボチャのポタージュ' : '煮物';
    if (this.ware === 'pot') return '蒸し煮';
    if (this.ware === 'pan') return brown > 0.4 ? '野菜炒め' : 'ソテー';
    if (this.ware === 'oven') return has('potato') || has('sweet_potato') ? '焼き芋' : 'オーブン焼き';
    return '料理';
  }
}

// ---- 第69章：食品保存 ----
// 鮮度の低下速度：1/保存可能日数 × Q10^((T-20)/10) × 保存方法の係数
export const PRESERVE = { none: 1, sealed: 0.6, vacuum: 0.25, dried: 0.03, salted: 0.08, smoked: 0.12, pickled: 0.05, canned: 0.005, frozen: 0.03 };
export function spoilRate(perishDays, T, humidity = 0.6, method = 'none') {
  if (!perishDays) return 0;
  if (T < -5) method = method === 'none' ? 'frozen' : method;
  const q10 = Math.pow(2.5, (Math.max(-5, T) - 20) / 10);
  const hum = method === 'dried' ? 1 + Math.max(0, humidity - 0.6) * 4 : 1; // 乾物は湿気に弱い
  return (1 / perishDays) * q10 * hum * PRESERVE[method];
}
export function ageFood(st, id, days, T, humidity) {
  const it = ITEMS[id]; if (!it?.perishDays) return;
  st.fresh = clamp((st.fresh ?? 1) - spoilRate(it.perishDays, T, humidity, st.method ?? it.preserve ?? 'none') * days, 0, 1);
  if (st.fresh <= 0) st.spoiled = true;
}
export const isUsable = (st) => !st?.spoiled; // 腐敗したら食べる・料理に使うことはできない（堆肥にはできる）
