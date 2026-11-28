// 第71章：衣服シミュレーション（生地・重量・厚さ・防寒・通気・防水・吸水・乾燥・汚れ・摩耗・洗濯・裁縫・修理・重ね着）
import { clamp } from '../core/rng.js';

// 生地：g/m²・厚さmm・clo/mm・透湿性(0..1)・防水性(0..1)・吸水率(g/g)・乾きやすさ・耐摩耗
export const FABRICS = {
  cotton: { name: '綿', gsm: 150, mm: 0.5, cloPerMm: 0.35, breath: 0.85, waterproof: 0.05, absorb: 0.25, dry: 0.5, abrasion: 0.6 },
  linen: { name: '麻', gsm: 170, mm: 0.5, cloPerMm: 0.28, breath: 0.95, waterproof: 0.05, absorb: 0.2, dry: 0.8, abrasion: 0.7 },
  wool: { name: 'ウール', gsm: 280, mm: 2.0, cloPerMm: 0.4, breath: 0.75, waterproof: 0.25, absorb: 0.3, dry: 0.35, abrasion: 0.5, wetWarm: 0.7 },
  alpaca: { name: 'アルパカ', gsm: 240, mm: 2.0, cloPerMm: 0.48, breath: 0.75, waterproof: 0.3, absorb: 0.25, dry: 0.4, abrasion: 0.45, wetWarm: 0.75 },
  felt: { name: 'フェルト', gsm: 600, mm: 4, cloPerMm: 0.35, breath: 0.5, waterproof: 0.4, absorb: 0.3, dry: 0.25, abrasion: 0.7, wetWarm: 0.6 },
  canvas: { name: '帆布', gsm: 400, mm: 0.9, cloPerMm: 0.25, breath: 0.6, waterproof: 0.3, absorb: 0.2, dry: 0.4, abrasion: 0.95 },
  hemp: { name: '麻（大麻）', gsm: 220, mm: 0.6, cloPerMm: 0.27, breath: 0.92, waterproof: 0.08, absorb: 0.2, dry: 0.75, abrasion: 0.9 },
  straw: { name: 'わら', gsm: 900, mm: 6, cloPerMm: 0.05, breath: 0.95, waterproof: 0.35, absorb: 0.25, dry: 0.7, abrasion: 0.35 },
  waxed: { name: 'ワックス帆布', gsm: 450, mm: 1.0, cloPerMm: 0.25, breath: 0.25, waterproof: 0.95, absorb: 0.03, dry: 0.9, abrasion: 0.95 },
};
// 衣服の種類：部位・層・面積m²・覆う割合
export const GARMENTS = {
  undershirt: { name: '肌着', slot: 'torso', layer: 0, area: 0.6, cover: 0.35, fabrics: ['cotton', 'linen', 'wool'] },
  shirt: { name: 'シャツ', slot: 'torso', layer: 1, area: 0.9, cover: 0.45, fabrics: ['cotton', 'linen', 'wool', 'hemp'] },
  yukata: { name: '浴衣', slot: 'torso', layer: 1, area: 1.6, cover: 0.6, fabrics: ['cotton', 'linen'] },
  sweater: { name: 'セーター', slot: 'torso', layer: 2, area: 1.0, cover: 0.45, fabrics: ['wool', 'alpaca'] },
  vest: { name: 'ベスト', slot: 'torso', layer: 2, area: 0.5, cover: 0.25, fabrics: ['wool', 'felt', 'canvas'] },
  jacket: { name: '上着', slot: 'torso', layer: 3, area: 1.3, cover: 0.5, fabrics: ['canvas', 'wool', 'felt', 'waxed'] },
  coat: { name: 'コート', slot: 'torso', layer: 3, area: 1.8, cover: 0.65, fabrics: ['wool', 'felt', 'alpaca', 'waxed'] },
  raincoat: { name: 'レインコート', slot: 'torso', layer: 4, area: 1.8, cover: 0.7, fabrics: ['waxed'] },
  long_johns: { name: 'タイツ（下着）', slot: 'legs', layer: 0, area: 0.7, cover: 0.35, fabrics: ['cotton', 'wool'] },
  pants: { name: 'ズボン', slot: 'legs', layer: 1, area: 1.0, cover: 0.4, fabrics: ['cotton', 'linen', 'canvas', 'wool', 'hemp'] },
  shorts: { name: '短パン', slot: 'legs', layer: 1, area: 0.4, cover: 0.15, fabrics: ['cotton', 'linen'] },
  overalls: { name: 'オーバーオール', slot: 'legs', layer: 2, area: 1.5, cover: 0.55, fabrics: ['canvas', 'waxed'] },
  hat: { name: '帽子', slot: 'head', layer: 1, area: 0.15, cover: 0.06, fabrics: ['felt', 'linen', 'canvas', 'straw', 'hemp'] },
  rain_hat: { name: '雨帽子', slot: 'head', layer: 2, area: 0.2, cover: 0.07, fabrics: ['waxed'] },
  sandals: { name: 'わらじ', slot: 'feet', layer: 1, area: 0.06, cover: 0.02, fabrics: ['straw'] },
  beanie: { name: 'ニット帽', slot: 'head', layer: 1, area: 0.12, cover: 0.07, fabrics: ['wool', 'alpaca'] },
  scarf: { name: 'マフラー', slot: 'neck', layer: 1, area: 0.3, cover: 0.04, fabrics: ['wool', 'alpaca', 'cotton'] },
  gloves: { name: '手袋', slot: 'hands', layer: 1, area: 0.08, cover: 0.05, fabrics: ['wool', 'felt', 'canvas'] },
  mittens: { name: 'ミトン', slot: 'hands', layer: 2, area: 0.09, cover: 0.05, fabrics: ['wool', 'alpaca', 'felt'] },
  socks: { name: '靴下', slot: 'feet', layer: 0, area: 0.08, cover: 0.04, fabrics: ['cotton', 'wool', 'alpaca'] },
  boots: { name: 'ブーツ（木底）', slot: 'feet', layer: 1, area: 0.15, cover: 0.06, fabrics: ['felt', 'waxed', 'canvas'] },
  apron: { name: 'エプロン', slot: 'apron', layer: 4, area: 0.6, cover: 0.2, fabrics: ['canvas', 'linen', 'hemp'] },
};
export function garmentProps(type, fabric) {
  const g = GARMENTS[type], f = FABRICS[fabric], layers = type === 'coat' || type === 'jacket' ? 2 : 1;
  return { mass: g.area * f.gsm * layers / 1000, clo: f.mm * f.cloPerMm * layers * g.cover / 0.45 * 0.8, breath: f.breath, waterproof: f.waterproof, absorbKg: g.area * f.gsm / 1000 * f.absorb * 4, dry: f.dry, abrasion: f.abrasion, wetWarm: f.wetWarm ?? 0.3, slot: g.slot, layer: g.layer };
}

export class Wardrobe {
  constructor() { this.worn = []; } // { id, type, fabric, wet(kg), dirt, wear }
  wear(item) { const p = garmentProps(item.type, item.fabric); this.worn = this.worn.filter((w) => !(GARMENTS[w.type].slot === p.slot && GARMENTS[w.type].layer === p.layer)); this.worn.push({ wet: 0, dirt: 0, wear: 0, ...item }); }
  remove(id) { const w = this.worn.find((x) => x.id === id); this.worn = this.worn.filter((x) => x.id !== id); return w; }
  // 重ね着の合計断熱（clo）：層が重なるほど空気層で効率アップ、濡れると低下（ウールは濡れても暖かい）
  clo() {
    let c = 0.1;
    for (const w of this.worn) {
      const p = garmentProps(w.type, w.fabric), wetFrac = clamp(w.wet / Math.max(0.01, p.absorbKg), 0, 1);
      c += p.clo * (1 - wetFrac * (1 - p.wetWarm)) * (1 - w.wear * 0.4);
    }
    const layers = new Set(this.worn.map((w) => GARMENTS[w.type].slot + GARMENTS[w.type].layer)).size;
    return c * (1 + Math.min(0.2, layers * 0.03));
  }
  mass() { return this.worn.reduce((s, w) => s + garmentProps(w.type, w.fabric).mass + w.wet, 0); }
  outerWaterproof() { const outer = this.worn.filter((w) => GARMENTS[w.type].slot === 'torso').sort((a, b) => GARMENTS[b.type].layer - GARMENTS[a.type].layer)[0]; return outer ? garmentProps(outer.type, outer.fabric).waterproof : 0; }
  breathability() { const ws = this.worn.filter((w) => GARMENTS[w.type].slot === 'torso'); return ws.length ? Math.min(...ws.map((w) => garmentProps(w.type, w.fabric).breath)) : 1; }
  // 雨・汗・乾燥・汚れ・摩耗
  step(dt, env) {
    const h = dt / 3600;
    const rainIn = env.rain * (1 - this.outerWaterproof()) * 0.6 * h;
    const sweat = env.activity >= 2 ? 0.25 * h * (1 - this.breathability()) : env.activity === 1 && env.airTemp > 24 ? 0.05 * h : 0;
    const sorted = [...this.worn].sort((a, b) => GARMENTS[b.type].layer - GARMENTS[a.type].layer);
    let water = rainIn;
    for (const w of sorted) { const p = garmentProps(w.type, w.fabric); const take = Math.min(water, p.absorbKg - w.wet); if (take > 0) { w.wet += take; water -= take; } }
    for (const w of sorted.reverse()) { const p = garmentProps(w.type, w.fabric); const take = Math.min(sweat, p.absorbKg - w.wet); if (take > 0 && GARMENTS[w.type].layer <= 1) w.wet += take; }
    for (const w of this.worn) {
      const p = garmentProps(w.type, w.fabric);
      if (env.rain < 0.05 && !env.inWater) w.wet = Math.max(0, w.wet - p.dry * 0.15 * h * Math.max(0.1, (env.airTemp + 10) / 30) * (1 + env.wind / 6) * (1 + (env.bodyHeat ?? 0.3)));
      if (env.inWater) w.wet = p.absorbKg;
      w.dirt = clamp(w.dirt + (env.mud ? 0.02 : 0.002) * h * (env.activity + 0.2), 0, 1);
      w.wear = clamp(w.wear + 0.0004 * h * (env.activity + 0.3) / p.abrasion, 0, 1);
    }
  }
  wetness() { const tot = this.worn.reduce((s, w) => s + garmentProps(w.type, w.fabric).absorbKg, 0); return tot ? this.worn.reduce((s, w) => s + w.wet, 0) / tot : 0; }
  dirt() { return this.worn.length ? this.worn.reduce((s, w) => s + w.dirt, 0) / this.worn.length : 0; }
  toJSON() { return { worn: this.worn }; }
  static fromJSON(o) { const w = new Wardrobe(); w.worn = o?.worn ?? []; return w; }
}
// 洗濯：汚れが落ち、水を含む（その後乾かす）。裁縫で摩耗を修理
export function wash(item, props, soap = false) { item.dirt = soap ? 0 : item.dirt * 0.3; item.wet = props.absorbKg; item.wear = clamp(item.wear + 0.005, 0, 1); }
export function repair(item) { item.wear = Math.max(0, item.wear - 0.6); }
