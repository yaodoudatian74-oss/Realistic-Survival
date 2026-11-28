import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CookSession, spoilRate, ageFood, isUsable } from '../src/sim/food.js';
import { Wardrobe, garmentProps, wash } from '../src/sim/clothing.js';
import { Cloth } from '../src/sim/cloth.js';
import { impactSound, footstepSurface, reverbTime, occlusion } from '../src/audio/audio.js';
import { twoBoneIK } from '../src/render/avatar.js';
import { LIFESTYLES, applyLifestyle } from '../src/sim/lifestyle.js';
import { Simulation } from '../src/sim/simulation.js';
import { defaultSettings } from '../src/core/config.js';
import { ITEMS } from '../src/sim/items.js';
import { RECIPES } from '../src/sim/crafting.js';

test('第68章: 湯は100℃で沸騰して蒸発し、小さく切るほど早く火が通る', () => {
  const a = new CookSession('pot'), b = new CookSession('pot');
  for (const c of [a, b]) { c.addWater(1.5); c.power = 1; }
  a.add('crop_potato', 0.15, 'whole'); b.add('crop_potato', 0.15, 'small');
  for (let t = 0; t < 1200; t += 5) { a.step(5); b.step(5); }
  assert.ok(a.waterT >= 99.9 && a.waterT <= 100, `沸点 ${a.waterT}`);
  assert.ok(a.waterKg < 1.5, '蒸発');
  assert.ok(b.items[0].done > a.items[0].done, `角切り ${b.items[0].done} > 丸ごと ${a.items[0].done}`);
  assert.ok(b.items[0].Tc > 90);
});
test('第68章: フライパンで焼き色が付き、焦げすぎは評価が下がる。発酵で生地が膨らむ', () => {
  const p = new CookSession('pan'); p.addOil(0.01); p.power = 0.8; p.add('crop_potato', 0.15, 'medium'); p.season('salt', 1.5);
  let best = 0, peakT = 0;
  for (let t = 0; t < 3600; t += 5) { p.step(5); const e = p.evaluate(); if (e.quality > best) { best = e.quality; peakT = t; } }
  assert.ok(p.items[0].brown > 0.3, `焼き色 ${p.items[0].brown}`);
  assert.ok(p.evaluate().quality < best, '焼きすぎで品質低下'); assert.ok(peakT > 0);
  const d = new CookSession('oven'); d.add('flour_wheat', 0.5, 'whole'); d.season('yeast', 5); d.items[0].Tc = 30; d.items[0].Ts = 30;
  for (let t = 0; t < 3600 * 2; t += 30) { d.items[0].Tc = 30; d.step(30, 30); }
  assert.ok(d.items[0].rise > 0.5, `膨らみ ${d.items[0].rise}`);
});
test('第68章: 冷凍すると凍結し、解凍で戻る（潜熱）', () => {
  const c = new CookSession('pan'); c.add('crop_tomato', 0.15, 'whole');
  for (let t = 0; t < 3600 * 8; t += 10) c.step(10, -18); // 丸ごとのトマトは凍るまで数時間
  assert.ok(c.items[0].frozen > 0.9, `${c.items[0].frozen}`);
  for (let t = 0; t < 3600 * 8; t += 10) c.step(10, 20);
  assert.ok(c.items[0].frozen < 0.1);
});
test('第69章: 低温・乾燥・缶詰で長持ち。腐ると使えない（食中毒はない）', () => {
  assert.ok(spoilRate(10, 4) < spoilRate(10, 25) / 3, '冷蔵');
  assert.ok(spoilRate(10, 20, 0.5, 'canned') < spoilRate(10, 20) / 100, '缶詰');
  assert.ok(spoilRate(10, -18) < spoilRate(10, 4), '冷凍');
  const st = { count: 1 }; ageFood(st, 'crop_tomato', 30, 25, 0.6);
  assert.equal(isUsable(st), false);
  for (const k of ['poison', 'sick', 'foodPoisoning']) assert.equal(st[k], undefined);
});
test('第71章: 重ね着で暖かく、濡れると断熱が落ちる（ウールは濡れても比較的暖かい）。防水の外套は雨を防ぐ', () => {
  const w = new Wardrobe(); w.wear({ id: 1, type: 'shirt', fabric: 'cotton' });
  const c1 = w.clo(); w.wear({ id: 2, type: 'sweater', fabric: 'wool' }); w.wear({ id: 3, type: 'coat', fabric: 'wool' });
  assert.ok(w.clo() > c1 * 2);
  const dry = w.clo(); for (const g of w.worn) g.wet = garmentProps(g.type, g.fabric).absorbKg; assert.ok(w.clo() < dry);
  const cotton = { id: 9, type: 'sweater', fabric: 'cotton', wet: 0, dirt: 0, wear: 0 };
  void cotton;
  const a = new Wardrobe(); a.wear({ id: 1, type: 'shirt', fabric: 'cotton' }); a.wear({ id: 2, type: 'raincoat', fabric: 'waxed' });
  const b = new Wardrobe(); b.wear({ id: 1, type: 'shirt', fabric: 'cotton' });
  for (let k = 0; k < 10; k++) { a.step(600, { rain: 1, activity: 1, airTemp: 15, wind: 3 }); b.step(600, { rain: 1, activity: 1, airTemp: 15, wind: 3 }); }
  assert.ok(a.worn.find((x) => x.type === 'shirt').wet < b.worn[0].wet / 3, 'レインコートの下は濡れにくい');
  const g = { type: 'shirt', fabric: 'cotton', dirt: 0.8, wet: 0, wear: 0.1 }; wash(g, garmentProps('shirt', 'cotton'), true); assert.equal(g.dirt, 0); assert.ok(g.wet > 0);
});
test('第80章: 布はたるみ、風でなびき、ピン留めされた辺は動かない', () => {
  const c = new Cloth(2, 1.5, 8, 6, 'top');
  for (let k = 0; k < 200; k++) c.step(1 / 60, [3, 0, 2]);
  assert.ok(Math.abs(c.p[0][1]) < 1e-9 && c.p[0][0] === 0, '固定点');
  assert.ok(c.p[c.p.length - 1][2] > 0.05, '風で押される');
});
test('第89章: 2リンクIKで膝が曲がる（足が近いほど深く曲がる）', () => {
  const far = twoBoneIK(0.88), near = twoBoneIK(0.6);
  assert.ok(near.bend > far.bend && far.bend >= 0);
  assert.ok(twoBoneIK(2).reach < 0.9, '届かない距離は伸び切りで止まる');
});
test('第90章: 素材で音が変わり、室内・洞窟は残響が長く、壁越し・水中はこもる', () => {
  assert.ok(impactSound('iron', 1, 3).decay > impactSound('wood_pine', 1, 3).decay);
  assert.ok(impactSound('stone', 10, 3).freq < impactSound('stone', 0.1, 3).freq, '重い物ほど低い');
  assert.equal(footstepSurface({ water: 0, snow: 0.1, soil: 'ローム' }), 'snow');
  assert.equal(footstepSurface({ water: 0.3, soil: '砂' }), 'water');
  assert.ok(reverbTime({ cave: true }) > reverbTime({ room: true, rt60: 0.6 }));
  assert.ok(occlusion(true, false).cutoff < 2000 && occlusion(false, true).cutoff < 600);
});
test('第72/92章: 生活スタイルは開始地点と持ち物の提案だけ（強制しない）', () => {
  assert.ok(Object.keys(LIFESTYLES).length >= 13);
  const sim = new Simulation({ seed: 3, settings: defaultSettings(5) });
  const r = applyLifestyle(sim, 'farm');
  assert.ok(r.given.includes('hoe') && sim.inventory.cseed_wheat.count >= 40);
  assert.ok(sim.animals.list.some((a) => a.owner === 'player' && a.sp === 'cow'));
  assert.equal(sim.settings.freeBuild, false, '設定は変えない');
});
test('第68〜71章: 衣服・料理・保存のレシピがすべて実在アイテムを参照', () => {
  for (const r of Object.values(RECIPES)) for (const id of [r.out[0], ...Object.keys(r.in)]) assert.ok(id.startsWith('#') ? Object.values(ITEMS).some((x) => x.tags?.includes(id.slice(1))) : ITEMS[id], `${r.id}: ${id}`);
  assert.ok(Object.values(ITEMS).filter((i) => i.cat === 'clothing').length >= 40);
  assert.ok(RECIPES.garment_coat_wool && RECIPES.jam_apple && RECIPES.canned_tomato && RECIPES.flour_wheat);
});
