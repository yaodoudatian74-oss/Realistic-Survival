// 第54章：精錬・加工 / 第58章：木材切断・部品加工 / 第73章：道具の摩耗
import { ITEMS } from './items.js';

// station: null=手作業, 'workbench'=作業台, 'furnace'=炉（heat=必要温度℃）
const R = [];
const r = (id, out, inp, o = {}) => R.push({ id, out, in: inp, tool: o.tool ?? null, station: o.station ?? null, time: o.time ?? 300, heat: o.heat ?? 0 });
r('stone_axe', ['stone_axe', 1], { stone: 1, branch: 1, fiber: 3 }, { time: 900 });
r('workbench', ['workbench', 1], { branch: 8, fiber: 12, stone: 2 }, { time: 1800 });
r('furnace', ['furnace', 1], { stone: 24, clay: 6 }, { time: 3600 });
r('firewood', ['firewood', 3], { branch: 1 }, { tool: 'split', time: 120 });
r('rope', ['rope', 1], { fiber: 20 }, { time: 1200 });
r('cloth', ['cloth', 1], { fiber: 15 }, { station: 'workbench', time: 2400 });
r('thatch', ['thatch', 1], { fiber: 10 }, { time: 600 });
r('insulation', ['insulation', 1], { fiber: 12, cloth: 1 }, { station: 'workbench', tool: 'sew', time: 1200 });
r('stone_block', ['stone_block', 1], { stone: 3 }, { station: 'workbench', tool: 'stone', time: 900 });
r('whetstone', ['whetstone', 1], { stone: 1 }, { station: 'workbench', tool: 'stone', time: 600 });
r('candle', ['candle', 2], { resin: 1, fiber: 1 }, { time: 300 });
r('paint', ['paint', 1], { clay: 1, resin: 2 }, { station: 'workbench', time: 600 });
// 炉（第54章 精錬：鉄は石炭の高温が必要。薪では約900℃までしか上がらない）
r('iron_ingot', ['iron_ingot', 1], { iron_ore: 2 }, { station: 'furnace', heat: 1200, time: 3600 });
r('copper_ingot', ['copper_ingot', 1], { copper_ore: 2 }, { station: 'furnace', heat: 1085, time: 3000 });
r('glass_pane', ['glass_pane', 1], { sand: 2, quartz: 1 }, { station: 'furnace', heat: 1100, time: 3600 });
r('bottle', ['bottle', 1], { sand: 1, quartz: 1 }, { station: 'furnace', heat: 1100, time: 2400 });
r('brick', ['brick', 6], { clay: 1 }, { station: 'furnace', heat: 900, time: 5400 });
r('pine_tar', ['pine_tar', 1], { branch: 4 }, { station: 'furnace', heat: 350, time: 3600 });
r('glue', ['glue', 1], { resin: 2 }, { station: 'furnace', heat: 120, time: 900 });
r('lamp_oil', ['lamp_oil', 1], { resin: 3 }, { station: 'furnace', heat: 200, time: 1800 });
// 金属加工（作業台）
r('nail', ['nail', 100], { iron_ingot: 1 }, { station: 'workbench', tool: 'nail', time: 1800 });
r('screw', ['screw', 60], { iron_ingot: 1 }, { station: 'workbench', tool: 'nail', time: 2400 });
r('iron_sheet', ['iron_sheet', 1], { iron_ingot: 2 }, { station: 'workbench', tool: 'nail', time: 2400 });
r('hinge', ['hinge', 4], { iron_ingot: 1 }, { station: 'workbench', tool: 'nail', time: 1200 });
r('gear', ['gear', 4], { iron_ingot: 1 }, { station: 'workbench', tool: 'shape', time: 2400 });
r('needle', ['needle', 10], { iron_ingot: 1 }, { station: 'workbench', tool: 'nail', time: 900 });
for (const [id, inp, tool, t] of [['iron_axe', { iron_ingot: 2, branch: 1 }, 'nail', 1800], ['saw', { iron_ingot: 1, branch: 1 }, 'nail', 1800], ['hammer', { iron_ingot: 1, branch: 1 }, null, 1200], ['screwdriver', { iron_ingot: 1, branch: 1 }, 'nail', 900], ['shovel', { iron_ingot: 2, branch: 1 }, 'nail', 1500], ['pickaxe', { iron_ingot: 3, branch: 1 }, 'nail', 1800], ['chisel', { iron_ingot: 1 }, 'nail', 900], ['plane', { iron_ingot: 1, plank_oak: 1 }, 'nail', 1500], ['measure', { iron_ingot: 1, glass_pane: 1 }, 'nail', 1500], ['brush', { fiber: 3, branch: 1 }, null, 300], ['bucket', { plank_pine: 2, iron_ingot: 1 }, 'nail', 1800]]) r(id, [id, 1], inp, { station: 'workbench', tool, time: t });
// 家具（第61章）
for (const [id, inp, t] of [
  ['chest', { plank_pine: 6, nail: 40, hinge: 2 }, 5400], ['shelf', { plank_pine: 5, nail: 30 }, 3600], ['chair', { plank_oak: 2, beam_pine: 1, nail: 20 }, 3600],
  ['table', { plank_oak: 4, beam_pine: 2, nail: 30 }, 4800], ['bed', { plank_pine: 6, beam_pine: 2, cloth: 4, fiber: 10, nail: 40 }, 7200], ['sofa', { plank_pine: 4, beam_pine: 2, cloth: 6, insulation: 2, nail: 40 }, 7200],
  ['icebox', { plank_pine: 6, insulation: 3, hinge: 2, nail: 40 }, 5400], ['clock', { plank_oak: 1, gear: 6, glass_pane: 1, iron_ingot: 1 }, 7200], ['oil_lamp', { glass_pane: 1, iron_ingot: 1, fiber: 1 }, 2400],
  ['curtain', { cloth: 5, rope: 1 }, 2400], ['rain_barrel', { plank_oak: 6, iron_ingot: 2 }, 5400], ['cupboard', { plank_oak: 6, glass_pane: 1, hinge: 2, nail: 40 }, 6000],
  ['wood_stove', { iron_sheet: 3, iron_ingot: 2 }, 5400], ['washtub', { plank_pine: 3, iron_ingot: 1 }, 2400],
]) r(id, [id, 1], inp, { station: 'workbench', tool: 'nail', time: t });
// 農業・畜産・釣り（第62〜67章）
for (const [id, inp, t] of [['hoe', { iron_ingot: 2, branch: 1 }, 1500], ['sickle', { iron_ingot: 1, branch: 1 }, 1200], ['shears', { iron_ingot: 1 }, 1200], ['watering_can', { iron_sheet: 1 }, 1500], ['rod_carbon', { iron_ingot: 1, fiber: 6 }, 2400], ['feeder', { plank_pine: 6, nail: 30 }, 3600], ['trough', { plank_oak: 6, iron_ingot: 1 }, 3600], ['beehive', { plank_pine: 5, nail: 20 }, 3000], ['aquarium', { glass_pane: 3, plank_oak: 2, resin: 2 }, 4800], ['hydro_bed', { plank_pine: 6, resin: 4, nail: 30 }, 4800], ['drying_rack', { beam_pine: 2, plank_pine: 2, nail: 20 }, 2400]]) r(id, [id, 1], inp, { station: 'workbench', tool: 'nail', time: t });
r('groom_brush', ['groom_brush', 1], { fiber: 4, branch: 1 }, { time: 600 });
r('rod_bamboo', ['rod_bamboo', 1], { branch: 2, fiber: 6 }, { time: 900 });
r('straw_bed', ['straw_bed', 1], { hay: 4 }, { time: 600 });
r('hay', ['hay', 1], { fiber: 6 }, { time: 600 });
r('compost', ['compost', 2], { humus: 1, fiber: 6 }, { time: 1200 });
r('feed', ['feed', 2], { crop_wheat: 2, crop_corn: 1 }, { station: 'workbench', time: 900 });
r('lime', ['lime', 2], { stone: 2 }, { station: 'furnace', heat: 850, time: 3600 });
export const RECIPES = Object.fromEntries(R.map((x) => [x.id, x]));

// 道具の選択：その作業ができる道具のうち最も速いもの。なければ null
export function bestTool(inv, job) {
  let best = null;
  for (const [id, st] of Object.entries(inv)) {
    const it = ITEMS[id];
    if (!it?.jobs?.includes(job) || !(st.count > 0)) continue;
    const speed = toolSpeed(id, st);
    if (!best || speed > best.speed) best = { id, speed };
  }
  return best;
}
// 作業速度 = 基本速度 × 切れ味（摩耗で低下）× 耐久残量
export function toolSpeed(id, st) {
  const it = ITEMS[id];
  const sharp = it.sharp ? 0.35 + 0.65 * (st.sharp ?? 1) : 1;
  const worn = (st.dur ?? it.maxDurability) <= 0 ? 0.2 : 1;
  return it.workSpeed * sharp * worn;
}
export function wearTool(inv, id, uses = 1) {
  const st = inv[id], it = ITEMS[id];
  st.dur = Math.max(0, (st.dur ?? it.maxDurability) - uses);
  if (it.sharp) st.sharp = Math.max(0, (st.sharp ?? 1) - 0.004 * uses);
  st.dirt = Math.min(1, (st.dirt ?? 0) + 0.01 * uses);
}

// 製材（第58章 木材切断）：丸太の体積から歩留まり約60%で製品を切り出す
export const SAW_PRODUCTS = {
  plank: { pine: 'plank_pine', oak: 'plank_oak' }, beam: { pine: 'beam_pine', oak: 'beam_oak' }, post: { pine: 'post_pine', oak: 'post_oak' },
};
export function sawYield(log, product) {
  const group = log.wood === 'wood_oak' ? 'oak' : 'pine';
  const id = SAW_PRODUCTS[product][group];
  const it = ITEMS[id];
  const needLen = Math.max(it.size[0], it.size[1]);
  if (log.length < needLen) return { id, count: 0, reason: `長さ${needLen}m以上の丸太が必要です` };
  const unitVol = it.size[0] * it.size[1] * it.size[2];
  const minSide = Math.min(...it.size.filter((v) => v !== needLen));
  if (log.diameter * 0.7 < minSide) return { id, count: 0, reason: '丸太が細すぎます' };
  return { id, count: Math.floor(log.volume * 0.6 / unitVol), cuts: 2 + Math.ceil(log.length / needLen) };
}

// 第54章：炉の温度モデル。平衡温度 = 外気温 + 発熱量 / 放熱係数
export const FUELS = { firewood: { mj: 15, burnKgH: 2 }, branch: { mj: 14, burnKgH: 2.2 }, coal: { mj: 29, burnKgH: 1.5 } };
export function stepFurnace(f, dt, ambient) {
  const k = 9.1, C = k * 3600;
  let power = 0;
  if (f.lit && f.fuelKg > 0) {
    const fu = FUELS[f.fuelType] ?? FUELS.firewood;
    const burn = Math.min(f.fuelKg, fu.burnKgH * dt / 3600);
    f.fuelKg -= burn;
    power = fu.mj * 1e6 * fu.burnKgH / 3600;
    if (f.fuelKg <= 1e-6) { f.lit = false; f.fuelKg = 0; }
  }
  const tau = C / k;
  const eq = ambient + power / k;
  f.temp = eq + (f.temp - eq) * Math.exp(-dt / tau);
  return power;
}
