// 第92章：自由な生活スタイル（どれも強制しない。開始時の場所と持ち物の提案のみ）
import { BIOME } from './world.js';
export const LIFESTYLES = {
  free: { name: '自由（指定なし）', biome: null, kit: {} },
  log_house: { name: '森のログハウス生活', biome: BIOME.FOREST, kit: { iron_axe: 1, saw: 1, hammer: 1, nail: 400, chisel: 1, rope: 2 } },
  oasis: { name: '砂漠のオアシス生活', biome: BIOME.DESERT, nearWater: true, kit: { bucket: 1, bottle: 2, cseed_tomato: 6, sapling_fig: 1, hoe: 1 } },
  snow_cabin: { name: '雪山の山小屋生活', biome: BIOME.ICE, kit: { garment_coat_wool: 1, garment_mittens_wool: 1, garment_beanie_wool: 1, firewood: 30, wood_stove: 1 } },
  farm: { name: '平原の農場生活', biome: BIOME.PLAINS, kit: { hoe: 1, watering_can: 1, sickle: 1, cseed_wheat: 40, cseed_potato: 20, cseed_cabbage: 10, compost: 10 }, animals: ['chicken', 'chicken', 'cow', 'dog'] },
  camping: { name: 'キャンプ生活', biome: BIOME.FOREST, nearWater: true, kit: { tent: 1, sleeping_bag: 1, rod_bamboo: 1, cooking_pot: 1, campfire_kit: 1 } },
  car_camping: { name: '車中泊', biome: BIOME.PLAINS, kit: { sleeping_bag: 1, fuel_can: 2 }, vehicle: 'van' },
  self_sufficient: { name: '自給自足生活', biome: null, kit: { hoe: 1, cseed_potato: 10, cseed_soybean: 10, rod_bamboo: 1, needle: 5 } },
  big_farm: { name: '大規模農業', biome: BIOME.PLAINS, kit: { hoe: 2, watering_can: 1, sickle: 1, cseed_wheat: 200, cseed_corn: 80, cseed_soybean: 80, fertilizer: 30 } },
  factory: { name: '工場生活', biome: BIOME.PLAINS, kit: { pickaxe: 1, iron_ingot: 20, copper_ingot: 20, solar_panel: 2, battery: 1 } },
  underground: { name: '地下生活', biome: BIOME.ICE, kit: { pickaxe: 1, shovel: 1, oil_lamp: 2, lamp_oil: 6 } },
  water: { name: '水上生活', biome: BIOME.PLAINS, nearWater: true, kit: { rope: 4, rod_bamboo: 1 }, vehicle: 'rowboat' },
  villa: { name: '巨大別荘生活', biome: BIOME.FOREST, kit: {}, settings: { freeBuild: true, infiniteItems: true } },
  shared: { name: '友達との共同生活', biome: BIOME.PLAINS, kit: { hammer: 1, saw: 1, nail: 300 }, p2p: true },
};
import { SIZE, CELL, idx } from './world.js';
import { ITEMS } from './items.js';
// 生活スタイルの適用：開始地点（バイオーム・水辺）と持ち物の提案。存在しないアイテムは渡さない
export function applyLifestyle(sim, key) {
  const L = LIFESTYLES[key]; if (!L || key === 'free') return { given: [], skipped: [] };
  if (L.settings) Object.assign(sim.settings, L.settings);
  const w = sim.world;
  let best = null;
  for (let r = 4; r < SIZE / 2 && !best; r += 3) for (let a = 0; a < 32; a++) {
    const cx = Math.round(SIZE / 2 + Math.cos(a / 32 * 6.283) * r), cz = Math.round(SIZE / 2 + Math.sin(a / 32 * 6.283) * r);
    if (cx < 6 || cz < 6 || cx > SIZE - 7 || cz > SIZE - 7) continue;
    const i = idx(cx, cz);
    if (L.biome != null && w.biome[i] !== L.biome) continue;
    if (sim.water.depth[i] > 0.01) continue;
    if (L.nearWater && !sim.animals.nearWater(cx, cz)) continue;
    let relief = 0; for (let d = -2; d <= 2; d++) relief = Math.max(relief, Math.abs(w.height[idx(cx + d, cz)] - w.height[i]), Math.abs(w.height[idx(cx, cz + d)] - w.height[i]));
    if (relief < 2) { best = [cx, cz]; break; }
  }
  if (best) { sim.player.x = best[0] * CELL + 1; sim.player.z = best[1] * CELL + 1; sim.player.y = sim.heightAt(sim.player.x, sim.player.z) + 1.65; for (const p of sim.plants.plants) if ((p.x - sim.player.x) ** 2 + (p.z - sim.player.z) ** 2 < 16) p.dead = true; sim.plants.prune(); }
  const given = [], skipped = [];
  for (const [id, n] of Object.entries(L.kit)) { if (ITEMS[id]) { sim.addItem(id, n); given.push(id); } else skipped.push(id); }
  for (const a of L.animals ?? []) { const an = sim.animals.spawn(a, sim.player.x + 3 + Math.random() * 3, sim.player.z + Math.random() * 3); an.owner = 'player'; an.affection = 60; an.name = null; }
  sim.lifestyle = key;
  return { given, skipped, found: !!best };
}
