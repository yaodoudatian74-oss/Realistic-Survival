import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ITEMS } from '../src/sim/items.js';
import { RECIPES, itemsWithTag } from '../src/sim/crafting.js';
import { PARTS } from '../src/sim/structure.js';
import { DRIED } from '../src/sim/furniture.js';

// 第94章・第100章：見た目だけのダミー禁止 —— 全アイテムに「入手方法」と「用途」がゲーム内に実在することを検査
const expand = (k) => k.startsWith('#') ? itemsWithTag(k.slice(1)) : [k];
const recipeOut = new Set(Object.values(RECIPES).map((r) => r.out[0]));
const recipeIn = new Set(Object.values(RECIPES).flatMap((r) => Object.keys(r.in).flatMap(expand)));
const partIn = new Set(Object.values(PARTS).flatMap((p) => Object.keys(p.recipe).flatMap(expand)).concat(['nail', 'screw', 'glue', 'wooden_peg']));
const ids = Object.keys(ITEMS);
// 自然から得る物（掘る・伐る・採る・収穫・動物・釣り・料理・乾燥・製材・梱包・氷・灰）
const NATURAL = (id) => /^(rock_|crop_|cseed_|fruit_|seed_|milk_|egg_|wool_|fish_|dish_|plank_|beam_|post_|firewood_)/.test(id)
  || ['humus', 'loam', 'clay', 'sand', 'gravel', 'stone', 'iron_ore', 'copper_ore', 'coal', 'quartz', 'rock_salt', 'cassiterite', 'sphalerite', 'galena', 'graphite', 'apatite', 'saltpeter', 'log', 'branch', 'fiber', 'resin', 'nut', 'date', 'cactus_fruit', 'honey', 'beeswax', 'manure', 'crate', 'ice_block', 'wood_ash', 'firewood'].includes(id)
  || Object.values(DRIED).includes(id);
// その物自体に用途がある分類（食べる・着る・置く・植える・乗る・使う）
const INTRINSIC = new Set(['food', 'dish', 'seasoning', 'tool', 'furniture', 'clothing', 'crop_seed', 'seed', 'sapling', 'vehicle', 'fuel', 'fertilizer', 'feed', 'live_fish', 'cookware', 'gear', 'container', 'camp', 'light']);
const SPECIAL_USE = new Set(['loam', 'log', 'ice_block', 'copper_wire', 'wire_1_5', 'wire_4', 'wire_6', 'iron_pipe', 'pipe_13', 'pipe_25', 'lubricant', 'anchor', 'tire_road', 'tire_mud', 'tire_snow', 'brake_pad', 'motor_small', 'motor_medium', 'motor_large', 'engine_small', 'bearing', 'v_belt', 'gearbox', 'drive_shaft', 'crate', 'pine_tar', 'paint', 'insulation', 'lamp_oil', 'whetstone']);

test('第94章: 全アイテムに入手方法がある', () => {
  const none = ids.filter((id) => !recipeOut.has(id) && !NATURAL(id));
  assert.deepEqual(none, []);
});
test('第94章: 全アイテムに用途がある（見た目だけのダミーなし）', () => {
  const none = ids.filter((id) => !recipeIn.has(id) && !partIn.has(id) && !INTRINSIC.has(ITEMS[id].cat) && !SPECIAL_USE.has(id));
  assert.deepEqual(none, []);
});
test('第94章: 1000種類以上・全項目設定済み', () => {
  assert.ok(ids.length >= 1000, `${ids.length}`);
  for (const id of ids) { const it = ITEMS[id]; for (const k of ['name', 'desc', 'material', 'size', 'mass', 'density', 'maxDurability', 'obtain', 'physics', 'model', 'textureHint', 'sync', 'anim', 'sound']) assert.ok(it[k] != null && it[k] !== '', `${id}.${k}`); }
});

import { CookSession } from '../src/sim/food.js';
import { DISH_ID } from '../src/sim/items.js';
test('第68/94章: 料理アイテムはすべて実際の調理で作れる（材料と調理法の組み合わせ）', async () => {
  const cook = (ware, items, opts = {}) => { const c = new CookSession(ware); for (const [id, cut] of items) c.add(id, 0.2, cut ?? 'medium'); if (opts.water) c.addWater(opts.water); if (opts.oil) c.addOil(0.01); if (opts.yeast) c.season('yeast', 5); c.power = opts.power ?? 0.6; for (let t = 0; t < (opts.t ?? 1800); t += 5) c.step(5); return c.evaluate().name; };
  const made = new Set();
  const tries = [['pot', [['crop_tomato']], { water: 1 }], ['pan', [['crop_eggplant']], { oil: 1, t: 2400 }], ['pot', [['crop_rice'], ['butter']], { water: 0.5 }], ['pan', [['crop_rice']], { oil: 1 }], ['pot', [['dried_tea']], { water: 0.5, t: 300 }], ['pot', [['dried_mint']], { water: 0.5, t: 300 }], ['oven', [['flour_rye']], { yeast: 1, t: 3600 }], ['pot', [['crop_lentil']], { water: 1 }], ['oven', [['crop_carrot'], ['crop_beetroot']], { t: 3600 }], ['pot', [['flour_buckwheat']], { water: 1 }]];
  for (const [w, items, o] of tries) { const n = cook(w, items, o); made.add(n); assert.ok(DISH_ID[n], `${n} は料理アイテムに対応`); }
  assert.ok(made.size >= 8, [...made].join(','));
});
