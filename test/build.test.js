import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/sim/simulation.js';
import { defaultSettings } from '../src/core/config.js';
import { ITEMS } from '../src/sim/items.js';
import { RECIPES, sawYield, stepFurnace, bestTool, wearTool, toolSpeed } from '../src/sim/crafting.js';
import { EntitySystem } from '../src/sim/entities.js';
import { PARTS, keyOf } from '../src/sim/structure.js';
import { uValue } from '../src/sim/indoor.js';
import { CELL, idx } from '../src/sim/world.js';
import { serialize, deserialize } from '../src/save/save.js';

function mkSim(level = 1, extra = {}) {
  const settings = Object.assign(defaultSettings(level), { freeBuild: level <= 3, infiniteItems: true, timeFlow: true }, extra);
  const sim = new Simulation({ seed: 4242, settings, populate: false });
  return sim;
}
function flatSite(sim, cx, cz, r = 4) {
  const h = sim.world.height[idx(cx, cz)];
  for (let z = cz - r; z <= cz + r; z++) for (let x = cx - r; x <= cx + r; x++) { const i = idx(x, z); sim.world.height[i] = h; sim.world.baseHeight[i] = h; sim.water.depth[i] = 0; sim.soil.moisture[i] = 0.3; }
  return h;
}
// 1部屋（2m×2m）の小屋
function hut(sim, cx, cz, { wall = 'wall_plank', roof = 'roof_plank', window = false, door = false } = {}) {
  const S = sim.structure, put = (t, pos) => { const r = S.place(t, pos); assert.ok(r.ok, `${t} ${JSON.stringify(pos)} ${r.reason}`); while (r.part.state !== 'built') assert.ok(S.work(r.part).ok); return r.part; };
  put('found_stone', { cx, cz, lv: 0 });
  put('floor_pine', { cx, cz, lv: 0 });
  put(window ? 'window' : wall, { cx, cz, lv: 0, side: 'n' });
  put(door ? 'door' : wall, { cx, cz: cz + 1, lv: 0, side: 'n' });
  put(wall, { cx, cz, lv: 0, side: 'w' });
  put(wall, { cx: cx + 1, cz, lv: 0, side: 'w' });
  return put(roof, { cx, cz, lv: 0 });
}

test('第94章: アイテムは80種以上、必須情報を持ち、名前・物性の重複（水増し）がない', () => {
  const v = Object.values(ITEMS);
  assert.ok(v.length >= 80, `${v.length}`);
  const names = new Set(), sigs = new Set();
  for (const it of v) {
    for (const k of ['id', 'name', 'desc', 'material', 'size', 'mass', 'density', 'maxDurability', 'obtain', 'physics', 'model', 'textureHint', 'sync']) assert.ok(it[k] != null && it[k] !== '', `${it.id}.${k}`);
    assert.ok(it.mass > 0, it.id);
    assert.ok(!names.has(it.name), `名前重複 ${it.name}`); names.add(it.name);
    const sig = `${it.cat}|${it.material}|${it.size}|${it.nutrient ?? ''}|${it.metal ?? ''}|${it.crop ?? ''}|${it.fruit ?? ''}|${it.fish ?? ''}|${it.fat ?? ''}|${it.micron ?? ''}|${it.dish ?? ''}|${it.garment ?? ''}|${it.fabric ?? ''}|${it.preserve ?? ''}|${it.grain ?? ''}|${it.ware ?? ''}|${it.flavor ?? ''}|${it.clo ?? ''}|${it.sensor ?? ''}|${it.mass}|${it.furniture ?? ''}|${it.species ?? ''}|${it.jobs ?? ''}|${it.calories ?? ''}`;
    assert.ok(!sigs.has(sig), `物性重複 ${it.id}`); sigs.add(sig);
  }
  for (const it of v.filter((x) => x.cat === 'tool')) assert.ok(it.toolOnly && it.jobs.length, `${it.id} は作業専用`);
  for (const r of Object.values(RECIPES)) for (const id of [r.out[0], ...Object.keys(r.in)]) assert.ok(ITEMS[id], `recipe ${r.id} → ${id}`);
});

test('第56章: 木は浮き石は沈む・丸い物は斜面を転がる・重い物は持てない・積み重ね', () => {
  const sim = mkSim(); const E = sim.entities;
  const cx = 60, cz = 60; flatSite(sim, cx, cz, 6);
  const i = idx(cx, cz); sim.water.depth[i] = 1.5;
  const x = cx * CELL + 1, z = cz * CELL + 1, gy = sim.world.height[i];
  const wood = E.spawn('plank_pine', x, gy + 0.5, z), stone = E.spawn('stone', x + 0.6, gy + 0.5, z);
  for (let k = 0; k < 300; k++) { sim.water.flowX.fill(0); sim.water.flowY.fill(0); E.step(1 / 30); }
  assert.ok(wood.y > gy + 1.2, `木は水面付近 ${wood.y - gy}`); assert.ok(stone.y < gy + 0.3, `石は沈む ${stone.y - gy}`);
  // 斜面
  sim.water.depth[i] = 0;
  for (let zz = cz - 6; zz <= cz + 6; zz++) for (let xx = cx - 6; xx <= cx + 6; xx++) sim.world.height[idx(xx, zz)] = gy - (xx - cx) * 0.5;
  const ball = E.spawn('nut', cx * CELL, gy + 1, cz * CELL), box = E.spawn('stone_block', cx * CELL, gy + 1, cz * CELL + 3);
  const bx0 = ball.x, sx0 = box.x;
  for (let k = 0; k < 120; k++) E.step(1 / 30);
  assert.ok(ball.x - bx0 > 0.5, `転がる ${ball.x - bx0}`); assert.ok(Math.abs(box.x - sx0) < 0.2, `石材は摩擦で止まる ${box.x - sx0}`);
  const log = E.spawn('log', x, gy + 3, z, { dims: [4, 0.4, 0.4], mass: 300 });
  assert.equal(E.pickUp(log).ok, false);
  assert.ok(E.ropeTension({ a: log.id, anchor: { x: log.x, y: log.y + 3, z: log.z }, length: 3 }) >= 300 * 9.81 - 1);
  assert.ok(EntitySystem.sag(10, 9) > 1);
  // 積み重ね
  for (let zz = cz - 6; zz <= cz + 6; zz++) for (let xx = cx - 6; xx <= cx + 6; xx++) sim.world.height[idx(xx, zz)] = gy;
  const a = E.spawn('stone_block', x + 4, gy + 0.2, z + 4), b = E.spawn('stone_block', x + 4, gy + 1.0, z + 4);
  for (let k = 0; k < 120; k++) E.step(1 / 30);
  assert.ok(b.y > a.y + 0.15, `上に積まれる ${b.y - a.y}`);
});

test('第57章: 支えのない部材は置けない／柱を抜くと梁が部分倒壊（手動モード）', () => {
  const sim = mkSim(8); const S = sim.structure;
  const cx = 70, cz = 70; flatSite(sim, cx, cz);
  assert.equal(S.place('beam_pine', { cx, cz, lv: 0, side: 'n' }).ok, false);
  for (const [vx, vz] of [[cx, cz], [cx + 1, cz]]) { const r = S.place('post_pine', { vx, vz, lv: 0 }); for (const p of [r.part]) while (p.state !== 'built') assert.ok(S.work(p).ok); }
  const b = S.place('beam_pine', { cx, cz, lv: 0, side: 'n' }).part; while (b.state !== 'built') S.work(b);
  assert.ok(S.parts.has(keyOf(b)));
  S.remove(S.parts.get(`P:${cx},${cz},0`)); S.remove(S.parts.get(`P:${cx + 1},${cz},0`));
  assert.ok(!S.parts.has(keyOf(b)), '支えを失った梁は落下');
  assert.ok(sim.entities.list.some((e) => e.item === 'beam_pine'), 'がれきとして材料が残る');
});

test('第57章: 薄い板屋根は大雪で倒壊、自動モードでは自動補強される', () => {
  for (const [level, expectFail] of [[8, true], [1, false]]) {
    const sim = mkSim(level); const S = sim.structure;
    const cx = 80, cz = 80; flatSite(sim, cx, cz);
    const roof = hut(sim, cx, cz);
    while (roof.state !== 'built') S.work(roof);
    for (const p of S.parts.values()) while (p.state !== 'built') S.work(p);
    roof.snowSWE = 0.6; // 積雪水量600mm（湿った大雪 約2m）
    const ev = S.resolve();
    assert.equal(!S.parts.has(keyOf(roof)), expectFail, `level ${level}: ${ev.join(',')}`);
  }
});

test('第57章: 軟弱地盤・未整地では基礎の支持力が下がる', () => {
  const sim = mkSim(8); const S = sim.structure;
  const cx = 90, cz = 90; flatSite(sim, cx, cz);
  const f = S.makePart('found_stone', { cx, cz, lv: 0 });
  const firm = S.groundCapacity(f);
  sim.soil.moisture[idx(cx, cz)] = 0.95; sim.world.height[idx(cx + 1, cz)] += 1;
  assert.ok(S.groundCapacity(f) < firm * 0.6);
});

test('第58章: リアル度8は測量〜養生まで工程があり、時間と疲労がかかる。リアル度2は即設置', () => {
  const sim = mkSim(8); const S = sim.structure;
  const cx = 100, cz = 100; flatSite(sim, cx, cz);
  const f = S.place('found_stone', { cx, cz, lv: 0 }).part;
  assert.deepEqual(f.steps, ['survey', 'level', 'transport', 'foundation', 'cure']);
  const t0 = sim.time.t, fat0 = sim.body.fatigue;
  while (f.state !== 'built') assert.ok(S.work(f).ok);
  assert.ok(sim.time.t - t0 >= 86400, '養生で1日以上');
  assert.ok(sim.body.fatigue > fat0);
  const w = S.place('wall_plank', { cx, cz, lv: 0, side: 'n' }).part;
  assert.ok(w.steps.includes('cut') && w.steps.includes('fasten') && w.steps.includes('shape'));
  const sim2 = mkSim(2); flatSite(sim2, cx, cz);
  assert.equal(sim2.structure.place('found_stone', { cx, cz, lv: 0 }).part.state, 'built');
});

test('第58章: 道具がないと工程が進まない（材料も消費される）', () => {
  const sim = mkSim(8, { freeBuild: false, infiniteItems: false }); const S = sim.structure;
  const cx = 104, cz = 104; flatSite(sim, cx, cz);
  sim.inventory = {}; sim.addItem('stone_block', 16); sim.addItem('gravel', 4);
  const f = S.place('found_stone', { cx, cz, lv: 0 }).part;
  const r = S.work(f); assert.equal(r.ok, false); assert.match(r.reason, /巻尺/);
  sim.addItem('measure'); sim.addItem('shovel');
  while (f.state !== 'built') assert.ok(S.work(f).ok);
  assert.equal(sim.inventory.stone_block, undefined, '材料を消費');
});

test('第60章: 小屋の室温・断熱・暖房・結露・反響・遮音', () => {
  const sim = mkSim(1); const S = sim.structure;
  const cx = 110, cz = 110; flatSite(sim, cx, cz);
  hut(sim, cx, cz, { window: true });
  sim.indoor.detect();
  assert.equal(sim.indoor.rooms.length, 1);
  const room = sim.indoor.rooms[0];
  sim.airT.fill(-5); sim.weather.humidity = 0.6; sim.weather.cloudCover = 1;
  const st = sim.indoor.state.get(room.id); st.T = -5;
  for (let k = 0; k < 48; k++) sim.indoor.step(600);
  const unheated = st.T;
  const stove = sim.entities.spawn('wood_stove', cx * CELL + 1, sim.world.height[idx(cx, cz)] + 0.8, cz * CELL + 1, { f: { kind: 'stove', lit: true, fuelKg: 100, temp: 200, damper: 1 } });
  for (let k = 0; k < 48; k++) sim.indoor.step(600);
  assert.ok(st.T > unheated + 10, `暖房 ${unheated.toFixed(1)}→${st.T.toFixed(1)}`);
  stove.f.lit = false; st.T = 20; st.vapor = 12; sim.indoor.step(60);
  assert.ok(st.condensation > 0 || st.windowT < st.dew, '冷たい窓に結露');
  const ua0 = sim.indoor.analyze(room).UA;
  for (const w of room.walls) w.insulated = true;
  assert.ok(sim.indoor.analyze(room).UA < ua0 * 0.6, '断熱で熱損失減');
  const rt0 = sim.indoor.analyze(room).RT60;
  sim.entities.spawn('sofa', cx * CELL + 1, sim.world.height[idx(cx, cz)] + 0.5, cz * CELL + 1.2, { f: { kind: 'sofa' } });
  assert.ok(sim.indoor.analyze(room).RT60 < rt0, 'ソファで反響減');
  sim.entities.remove(stove);
  assert.ok(uValue({ type: 'wall_stone' }) > uValue({ type: 'wall_plank', insulated: true }), '石壁は断熱板壁より熱を通す');
  sim.weather.precip = 1;
  const nPlank = sim.indoor.analyze(room).noise;
  for (const w of room.walls) w.type = 'wall_stone';
  assert.ok(sim.indoor.analyze(room).noise < nPlank, '重い壁ほど雨音を遮る');
});

test('第59章: 塗装していない屋外の木材は早く劣化し、鉄はサビる。清掃で汚れが落ちる', () => {
  const sim = mkSim(1); const S = sim.structure;
  const cx = 120, cz = 120; flatSite(sim, cx, cz);
  S.place('found_stone', { cx, cz, lv: 0 }); S.place('found_stone', { cx: cx + 2, cz, lv: 0 });
  const bare = S.place('post_pine', { vx: cx, vz: cz, lv: 0 }).part, painted = S.place('post_pine', { vx: cx + 2, vz: cz, lv: 0 }).part;
  painted.paint = 1;
  sim.weather.precip = 0.5; sim.weather.humidity = 0.8;
  const ctx = { airTemp: () => 15 };
  for (let d = 0; d < 200; d++) S.step(86400, ctx);
  assert.ok(bare.weathering > painted.weathering + 0.1);
  assert.ok(bare.dirt > 0.3);
  S.finish(bare, 'clean'); assert.ok(bare.dirt < 0.01);
  const f2 = S.place('found_stone', { cx: cx + 4, cz, lv: 0 });
  assert.ok(f2.ok);
});

test('第61章: 家具が機能する（保冷箱・ランプ・時計・雨水タンク・引き出し・炉）', () => {
  const sim = mkSim(1); const F = sim.furniture, E = sim.entities;
  const cx = 130, cz = 130; flatSite(sim, cx, cz);
  sim.player.x = cx * CELL; sim.player.z = cz * CELL; sim.player.y = sim.world.height[idx(cx, cz)] + 1.7;
  sim.airT.fill(25);
  const box = F.place('icebox').entity; box.f.temp = 25;
  sim.inventory.ice_block = { count: 2 }; F.loadIce(box); F.loadIce(box);
  for (let k = 0; k < 24; k++) F.step(3600);
  assert.ok(box.f.temp < 5, `保冷 ${box.f.temp}`); assert.ok(box.f.iceKg < 2 * ITEMS.ice_block.mass, '氷が融ける');
  const lamp = F.place('oil_lamp').entity; F.toggleLamp(lamp); F.step(3600 * 11);
  assert.equal(lamp.f.lit, false, '油切れで消える');
  const clock = F.place('clock').entity; F.step(3600); const shown = clock.f.shown; clock.f.springH = 0; sim.time.advance(3600); F.step(3600);
  assert.equal(clock.f.shown, shown, 'ぜんまいが切れると止まる');
  const barrel = F.place('rain_barrel').entity; const l0 = barrel.f.liters; sim.weather.precip = 0.8; F.step(3600 * 3);
  assert.ok(barrel.f.liters > l0, '雨水がたまる');
  const chest = F.place('chest').entity; const item = E.spawn('nut', chest.x, chest.y, chest.z);
  assert.equal(F.store(chest, 0, item).ok, false, '閉じた引き出しには入らない');
  F.openSlot(chest, 0); assert.ok(F.store(chest, 0, item).ok); assert.equal(F.takeFrom(chest, 0), item);
  const fur = { lit: true, fuelKg: 50, fuelType: 'firewood', temp: 20 };
  for (let k = 0; k < 20; k++) stepFurnace(fur, 1800, 20);
  assert.ok(fur.temp < 1100 && fur.temp > 700, `薪の炉 ${fur.temp}`);
  const furC = { lit: true, fuelKg: 50, fuelType: 'coal', temp: 20 };
  for (let k = 0; k < 20; k++) stepFurnace(furC, 1800, 20);
  assert.ok(furC.temp > 1200, `石炭の炉 ${furC.temp}`);
  const furnace = F.place('furnace').entity; Object.assign(furnace.f, { lit: true, fuelKg: 100, fuelType: 'coal', temp: 1250 });
  assert.ok(F.startJob(furnace, 'iron_ingot').ok);
  F.step(3700);
  assert.ok(E.list.some((e) => e.item === 'iron_ingot'), '精錬で鉄インゴット');
});

test('第58/73章: 製材の歩留まり・道具の摩耗で作業速度が落ちる', () => {
  const y = sawYield({ wood: 'wood_oak', length: 6, diameter: 0.5, volume: 0.6 }, 'plank');
  assert.equal(y.id, 'plank_oak'); assert.ok(y.count >= 30 && y.count <= 40, `${y.count}`);
  assert.equal(sawYield({ wood: 'wood_pine', length: 1.5, diameter: 0.5, volume: 0.3 }, 'post').count, 0);
  const inv = { saw: { count: 1 } };
  const s0 = toolSpeed('saw', inv.saw); wearTool(inv, 'saw', 150);
  assert.ok(toolSpeed('saw', inv.saw) < s0 * 0.7);
  assert.equal(bestTool(inv, 'cut').id, 'saw'); assert.equal(bestTool(inv, 'fell'), null);
});

test('第56/96章: 建物・家具・物体がセーブ→ロードで復元される', () => {
  const sim = mkSim(1);
  const cx = 140, cz = 140; flatSite(sim, cx, cz);
  sim.player.x = cx * CELL + 1; sim.player.z = cz * CELL + 1;
  hut(sim, cx, cz, { door: true });
  sim.furniture.place('bed');
  const n = sim.structure.parts.size, ne = sim.entities.list.length;
  const back = deserialize(serialize(sim));
  assert.equal(back.structure.parts.size, n);
  assert.equal(back.entities.list.length, ne);
  assert.equal(back.indoor.rooms.length, 1);
  assert.ok(back.entities.list.some((e) => e.f?.kind === 'bed'));
});
