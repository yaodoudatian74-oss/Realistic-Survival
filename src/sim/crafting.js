// 第54章：精錬・加工 / 第58章：木材切断・部品加工 / 第73章：道具の摩耗
import { ITEMS } from './items.js';
import { GARMENTS, garmentProps } from './clothing.js';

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
// 料理・保存・衣服（第68〜72章）
r('salt', ['salt', 2], { rock_salt: 1 }, { station: 'quern', time: 900 });
r('jar', ['jar', 2], { sand: 1, quartz: 1 }, { station: 'furnace', heat: 1100, time: 2400 });
r('tin_can', ['tin_can', 8], { iron_sheet: 1 }, { station: 'workbench', tool: 'nail', time: 1800 });
r('kitchen_knife', ['kitchen_knife', 1], { iron_ingot: 1, branch: 1 }, { station: 'workbench', tool: 'nail', time: 1500 });
r('cooking_pot', ['cooking_pot', 1], { iron_sheet: 1 }, { station: 'workbench', tool: 'nail', time: 2400 });
r('frying_pan', ['frying_pan', 1], { iron_ingot: 1, branch: 1 }, { station: 'workbench', tool: 'nail', time: 2400 });
for (const [id, inp, t, st] of [['campfire', { stone: 8 }, 600, null], ['kitchen_stove', { iron_sheet: 3, iron_ingot: 3, brick: 30 }, 7200, 'workbench'], ['quern', { stone_block: 4 }, 3600, 'workbench'], ['churn', { plank_oak: 3, nail: 20 }, 2400, 'workbench'], ['smoker', { iron_sheet: 2 }, 2400, 'workbench'], ['wardrobe', { plank_oak: 10, hinge: 2, nail: 60 }, 7200, 'workbench'], ['tent', { fabric_canvas: 8, rope: 2, branch: 6 }, 3600, null], ['hammock', { fabric_canvas: 3, rope: 2 }, 2400, null], ['sleeping_bag', { fabric_cotton: 4, insulation: 2 }, 3600, null]]) r(id, [id, 1], inp, { station: st, tool: st === 'workbench' ? 'nail' : (id === 'sleeping_bag' ? 'sew' : null), time: t });
for (const [g, src] of [['flour_wheat', 'crop_wheat'], ['cornmeal', 'crop_corn'], ['rice_flour', 'crop_rice'], ['soy_flour', 'crop_soybean']]) r(g, [g, 1], { [src]: 3 }, { station: 'quern', time: 2400 });
r('sunflower_oil', ['sunflower_oil', 1], { crop_sunflower: 6 }, { station: 'quern', time: 3600 });
r('olive_oil', ['olive_oil', 1], { fruit_olive: 12 }, { station: 'quern', time: 3600 });
r('yeast', ['yeast', 1], { fruit_grape: 2 }, { time: 86400 * 3 });
r('cream', ['cream', 1], { milk_cow: 4 }, { time: 43200 });
r('butter', ['butter', 1], { cream: 2 }, { station: 'churn', time: 1800 });
r('cheese', ['cheese', 1], { milk_cow: 4, vinegar: 1 }, { station: 'kitchen_stove', time: 5400 });
r('yogurt', ['yogurt', 2], { milk_cow: 1, yogurt: 1 }, { time: 28800 });
r('yogurt_start', ['yogurt', 1], { milk_goat: 1 }, { time: 43200 });
r('smoked_cheese', ['smoked_cheese', 1], { cheese: 1, firewood: 2 }, { station: 'smoker', time: 21600 });
for (const t of ['apple', 'pear', 'peach', 'cherry', 'plum', 'citrus', 'lemon', 'grape', 'fig', 'persimmon', 'olive', 'blueberry', 'kiwi', 'chestnut', 'walnut']) {
  r(`juice_${t}`, [`juice_${t}`, 1], { [`fruit_${t}`]: 3 }, { tool: 'cut_food', time: 600 });
  r(`jam_${t}`, [`jam_${t}`, 1], { [`fruit_${t}`]: 6, honey: 1, jar: 1 }, { station: 'kitchen_stove', time: 3600 });
}
r('vinegar', ['vinegar', 1], { juice_apple: 2 }, { time: 86400 * 14 });
r('vinegar_grape', ['vinegar', 1], { juice_grape: 2 }, { time: 86400 * 14 });
for (const c of ['potato', 'sweet_potato', 'tomato', 'eggplant', 'pepper', 'cabbage', 'lettuce', 'spinach', 'carrot', 'radish', 'onion', 'garlic', 'pea', 'pumpkin', 'cucumber', 'watermelon', 'strawberry']) {
  r(`pickled_${c}`, [`pickled_${c}`, 1], { [`crop_${c}`]: 2, vinegar: 1, salt: 1, jar: 1 }, { tool: 'cut_food', time: 86400 * 3 });
  r(`canned_${c}`, [`canned_${c}`, 1], { [`crop_${c}`]: 2, tin_can: 1 }, { station: 'kitchen_stove', time: 5400 });
}
// 布：紡いで織る（作業台＝機織り）
for (const [f, inp] of [['cotton', { crop_cotton: 6 }], ['linen', { crop_flax: 4 }], ['wool', { wool_sheep: 1 }], ['alpaca', { wool_alpaca: 1 }], ['felt', { wool_sheep: 2 }], ['canvas', { crop_cotton: 12 }], ['waxed', { fabric_canvas: 1, resin: 2 }]]) r(`fabric_${f}`, [`fabric_${f}`, 1], inp, { station: 'workbench', time: 5400 });
// 機械・電力・水道・乗り物（第74〜79章）
r('copper_wire', ['copper_wire', 3], { copper_ingot: 1 }, { station: 'workbench', tool: 'nail', time: 1200 });
r('iron_pipe', ['iron_pipe', 2], { iron_sheet: 1 }, { station: 'workbench', tool: 'nail', time: 1800 });
r('valve', ['valve', 2], { copper_ingot: 1 }, { station: 'workbench', tool: 'nail', time: 1200 });
r('biodiesel', ['biodiesel', 2], { sunflower_oil: 2, wood_ash: 1 }, { station: 'kitchen_stove', time: 3600 });
r('lubricant', ['lubricant', 1], { sunflower_oil: 1 }, { station: 'kitchen_stove', time: 1800 });
for (const [id, inp, t] of [['bearing', { iron_ingot: 1 }, 1800], ['gearbox', { iron_ingot: 4, bearing: 2 }, 5400], ['v_belt', { resin: 4, fabric_canvas: 1 }, 1800], ['drive_shaft', { iron_ingot: 3 }, 2400], ['tire_road', { resin: 10, fabric_canvas: 2, iron_ingot: 1 }, 3600], ['tire_mud', { resin: 14, fabric_canvas: 2, iron_ingot: 1 }, 4200], ['tire_snow', { resin: 12, fabric_canvas: 2, iron_ingot: 2 }, 4200], ['brake_pad', { iron_ingot: 1, resin: 2 }, 1800], ['car_battery', { copper_ingot: 2, iron_ingot: 2, resin: 2 }, 3600], ['oars', { plank_oak: 2 }, 2400], ['sail', { fabric_canvas: 9, rope: 2 }, 3600], ['outboard_motor', { engine_small: 1, iron_ingot: 2 }, 5400], ['anchor', { iron_ingot: 3, rope: 1 }, 2400], ['motor_small', { copper_wire: 4, iron_ingot: 3, bearing: 2 }, 7200], ['motor_large', { copper_wire: 12, iron_ingot: 8, bearing: 2 }, 10800], ['engine_small', { iron_ingot: 10, bearing: 4, gear: 6 }, 14400], ['chainsaw', { engine_small: 1, iron_ingot: 2 }, 5400], ['drill', { motor_small: 1, car_battery: 1 }, 3600]]) r(id, [id, 1], inp, { station: 'workbench', tool: 'nail', time: t });
for (const [id, inp, t] of [['solar_panel', { glass_pane: 2, quartz: 6, copper_wire: 2, iron_ingot: 2 }, 10800], ['wind_turbine', { iron_ingot: 20, copper_wire: 10, bearing: 4, plank_oak: 6 }, 21600], ['water_wheel', { plank_oak: 20, copper_wire: 6, bearing: 2, iron_ingot: 4 }, 14400], ['generator', { engine_small: 1, copper_wire: 6 }, 7200], ['battery_bank', { copper_ingot: 8, iron_ingot: 6, resin: 6 }, 10800], ['power_panel', { copper_wire: 3, iron_sheet: 1 }, 3600], ['electric_lamp', { glass_pane: 1, copper_wire: 1 }, 1800], ['fridge', { iron_sheet: 3, insulation: 4, motor_small: 1, copper_wire: 2 }, 10800], ['freezer', { iron_sheet: 3, insulation: 6, motor_small: 1, copper_wire: 2 }, 10800], ['washing_machine', { iron_sheet: 3, motor_small: 1, copper_wire: 2, v_belt: 1 }, 10800], ['electric_stove', { iron_sheet: 2, copper_wire: 4 }, 5400], ['heater', { iron_sheet: 1, copper_wire: 3 }, 3600], ['air_conditioner', { iron_sheet: 2, motor_small: 1, copper_ingot: 4, copper_wire: 2 }, 10800], ['charger', { copper_wire: 2, iron_ingot: 1 }, 1800], ['river_intake', { iron_pipe: 2, iron_sheet: 1 }, 1800], ['water_tank', { plank_oak: 14, iron_ingot: 3, resin: 4 }, 7200], ['hand_pump', { iron_ingot: 4, iron_pipe: 2 }, 5400], ['water_pump', { motor_small: 1, iron_ingot: 2 }, 5400], ['sink', { stone_block: 4, iron_pipe: 1, valve: 1 }, 5400], ['shower', { iron_pipe: 2, valve: 2 }, 3600], ['bathtub', { stone_block: 12, iron_pipe: 1, valve: 1 }, 7200], ['sprinkler', { iron_pipe: 1, valve: 1 }, 1800], ['water_filter', { iron_sheet: 1, sand: 4, coal: 2 }, 3600], ['water_heater', { iron_sheet: 3, copper_wire: 3, insulation: 2 }, 7200], ['drain', { iron_pipe: 1 }, 900], ['sawmill_machine', { iron_ingot: 12, gearbox: 1, v_belt: 2, drive_shaft: 1, saw: 1 }, 14400], ['crusher', { iron_ingot: 16, gearbox: 1, drive_shaft: 1, bearing: 4 }, 14400], ['grain_mill', { stone_block: 4, gearbox: 1, drive_shaft: 1 }, 10800], ['auto_miner', { iron_ingot: 20, gearbox: 1, drive_shaft: 2, pickaxe: 1 }, 18000], ['auto_harvester', { iron_ingot: 10, gearbox: 1, sickle: 1, v_belt: 1 }, 14400], ['packer', { iron_ingot: 8, v_belt: 1, plank_pine: 4 }, 10800], ['conveyor', { iron_ingot: 3, v_belt: 2, bearing: 2 }, 5400], ['sorter', { iron_ingot: 4, bearing: 1, copper_wire: 1 }, 5400], ['warehouse', { plank_oak: 30, iron_ingot: 10, copper_wire: 4 }, 21600], ['item_sensor', { copper_wire: 1, glass_pane: 1 }, 1800], ['light_sensor', { copper_wire: 1, quartz: 1 }, 1800], ['temp_sensor', { copper_wire: 1, copper_ingot: 1 }, 1800], ['level_sensor', { copper_wire: 1, iron_pipe: 1 }, 1800], ['timer', { copper_wire: 1, gear: 4 }, 2400], ['switch', { copper_wire: 1 }, 900], ['controller', { copper_wire: 4, copper_ingot: 2, iron_sheet: 1 }, 5400], ['vehicle_pickup', { engine_small: 1, iron_sheet: 10, iron_ingot: 20, tire_road: 4, car_battery: 1, gearbox: 1, drive_shaft: 1 }, 43200], ['vehicle_van', { engine_small: 2, iron_sheet: 18, iron_ingot: 30, tire_road: 4, car_battery: 1, gearbox: 1, drive_shaft: 1, bed: 1 }, 64800], ['vehicle_tractor', { engine_small: 2, iron_ingot: 40, tire_mud: 4, car_battery: 1, gearbox: 2, drive_shaft: 2 }, 64800], ['vehicle_snowmobile', { engine_small: 1, iron_ingot: 10, v_belt: 2, car_battery: 1 }, 28800], ['boat_rowboat', { plank_oak: 16, nail: 80, pine_tar: 2 }, 21600], ['boat_sailboat', { plank_oak: 28, nail: 120, pine_tar: 3, beam_pine: 2 }, 36000], ['boat_motorboat', { plank_oak: 22, nail: 100, pine_tar: 3 }, 28800]]) r(id, [id, 1], inp, { station: 'workbench', tool: 'nail', time: t });
r('well', ['well', 1], { stone_block: 30, rope: 1, bucket: 1 }, { tool: 'dig', time: 86400 });
for (const [g, G] of Object.entries(GARMENTS)) for (const f of G.fabrics) r(`garment_${g}_${f}`, [`garment_${g}_${f}`, 1], { [`fabric_${f}`]: Math.max(1, Math.ceil(G.area * (g === 'coat' || g === 'jacket' ? 2 : 1) * 1.2)) }, { tool: 'sew', time: Math.round(1800 + G.area * 3600) });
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
  if (id === 'chainsaw' && !((st.fuel ?? 0) > 0)) return 0.05; // 燃料切れ
  if (id === 'drill' && !((st.charge ?? 0) > 0)) return 0.05; // 充電切れ
  return it.workSpeed * sharp * worn;
}
export function wearTool(inv, id, uses = 1) {
  const st = inv[id], it = ITEMS[id];
  st.dur = Math.max(0, (st.dur ?? it.maxDurability) - uses);
  if (it.sharp) st.sharp = Math.max(0, (st.sharp ?? 1) - 0.004 * uses);
  st.dirt = Math.min(1, (st.dirt ?? 0) + 0.01 * uses);
  if (id === 'chainsaw') st.fuel = Math.max(0, (st.fuel ?? 0) - 0.02 * uses);
  if (id === 'drill') st.charge = Math.max(0, (st.charge ?? 0) - 0.01 * uses);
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
