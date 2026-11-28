import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateWorld, SIZE, idx, BIOME, layerAt, SOIL } from '../src/sim/world.js';
import { GameTime } from '../src/sim/time.js';
import { WaterField } from '../src/sim/water.js';
import { SoilField } from '../src/sim/soil.js';
import { PlantSystem, SPECIES_INDEX } from '../src/sim/plants.js';
import { Body } from '../src/sim/body.js';
import { LODScheduler, TIER } from '../src/sim/lod.js';
import { Simulation } from '../src/sim/simulation.js';
import { REALISM_LEVELS, defaultSettings } from '../src/core/config.js';
import { MATERIALS, floats } from '../src/sim/materials.js';

const world = generateWorld(777);
const ctx0 = (soil) => ({ airTemp: () => 15, humidity: 0.5, wind: 2, rain: 0, soil });

test('第93章: 同じシードで同じ世界、4バイオームすべて存在', () => {
  const w2 = generateWorld(777);
  assert.deepEqual(w2.height.slice(0, 500), world.height.slice(0, 500));
  const counts = [0, 0, 0, 0];
  for (const b of world.biome) counts[b]++;
  for (const c of counts) assert.ok(c > 200, `biome counts ${counts}`);
  assert.ok(world.springs.length > 0, '河川の水源がある');
});

test('第47章: 掘るほど地層が変わる（表土→粘土→砂利→岩盤）', () => {
  const w = generateWorld(5);
  const i = idx(100, 100);
  const seen = new Set();
  for (let k = 0; k < 80; k++) { seen.add(layerAt(w, i).soil); w.height[i] -= 0.25; }
  assert.ok(seen.has(SOIL.CLAY) && seen.has(SOIL.GRAVEL) && seen.has(SOIL.ROCK), [...seen].join(','));
});

test('第50章: 水は質量保存し、掘った穴（低い場所）へ流れ込む', () => {
  const w = generateWorld(9);
  for (let i = 0; i < w.height.length; i++) w.height[i] = 10;
  w.springs = [];
  const water = new WaterField(w, { edgeDrain: false });
  const src = idx(50, 50), hole = idx(56, 50);
  water.depth[src] = 2;
  w.height[hole] = 8; // 穴を掘る
  const before = water.total();
  for (let k = 0; k < 600; k++) water.flowIteration();
  assert.ok(Math.abs(water.total() - before) < 1e-3, '質量保存');
  assert.ok(water.depth[hole] > water.depth[idx(44, 50)] + 0.05, `穴に水が溜まる ${water.depth[hole]}`);
});

test('第50章: 氷点下で凍結、気温上昇で融解', () => {
  const w = generateWorld(9);
  const water = new WaterField(w, { edgeDrain: false }); w.springs = [];
  const i = idx(80, 80); water.depth[i] = 0.5;
  water.step(3600 * 10, { airTemp: () => -10, humidity: 0.5, wind: 0, soil: null });
  assert.ok(water.ice[i] > 0, '凍結');
  water.step(3600 * 48, { airTemp: () => 15, humidity: 0.5, wind: 0, soil: null });
  assert.ok(water.ice[i] < 1e-6 || water.ice[i] < 0.01, '融解');
});

test('第47章: 濡れた土ほど足跡が深く、凍土には足跡が付かない', () => {
  const soil = new SoilField(world);
  const i = idx(120, 120), j = idx(121, 120);
  soil.moisture[i] = 0.1; soil.moisture[j] = 0.8; soil.temp[i] = soil.temp[j] = 10;
  const dry = soil.step(i, 80), wet = soil.step(j, 80);
  assert.ok(wet > dry, `${wet} > ${dry}`);
  soil.temp[i] = -5; soil.moisture[i] = 0.5; soil.footprint[i] = 0;
  assert.equal(soil.step(i, 80), 0);
  assert.ok(soil.wheel(j, 1200) > wet, 'タイヤ跡は深い');
});

test('第49章: 日陰の苗は日向の苗より育ちにくい（日光の競争）', () => {
  const w = generateWorld(3);
  const ps = new PlantSystem(w, 1); ps.yearLength = 112;
  const soil = new SoilField(w);
  soil.moisture.fill(0.6); soil.temp.fill(15);
  const big = ps.spawn(SPECIES_INDEX.oak, 100, 100, 3); big.h = 20; big.d = 0.8;
  const shaded = ps.spawn(SPECIES_INDEX.oak, 101, 101, 2); shaded.h = 1;
  const sunny = ps.spawn(SPECIES_INDEX.oak, 400, 400, 2); sunny.h = 1;
  ps.rebuildCanopy();
  const env = { yearLength: 112, daysPerSeason: 28, seasonIndex: 1, airTemp: () => 16, soil, water: { depth: new Float32Array(SIZE * SIZE) }, sunFactor: 1, windSpeed: 2, windDir: 0, rain: 0 };
  for (let d = 0; d < 112; d++) { soil.moisture.fill(0.6); ps.update([shaded, sunny], 86400, env); }
  assert.ok((sunny.h - 1) > (shaded.h - 1) * 2, `sunny ${sunny.h} shaded ${shaded.h}`);
});

test('第48章: 伐採すると受け口方向へ倒れ、丸太と切り株（年輪）が残る', () => {
  const ps = new PlantSystem(world, 2); ps.yearLength = 112;
  const t = ps.spawn(SPECIES_INDEX.oak, 200, 200, 3); t.h = 15; t.d = 0.5; t.age = 112 * 30;
  const res = ps.fell(t, Math.PI / 2, 0, 0);
  assert.ok(Math.abs(res.dir - Math.PI / 2) < 1e-6);
  assert.ok(res.log.z > t.z, '倒れた方向に丸太');
  assert.equal(ps.stumps[0].rings, 30);
  assert.ok(ps.logMass(res.log) > 300, '生木は重い');
});

test('第49章: 種は湿った暖かい土で発芽する', () => {
  const ps = new PlantSystem(world, 4);
  const soil = new SoilField(world); soil.moisture.fill(0.5); soil.temp.fill(14);
  const s = ps.spawn(SPECIES_INDEX.grass, 300, 300, 0); s.dormancy = 1;
  const env = { yearLength: 112, daysPerSeason: 28, seasonIndex: 0, airTemp: () => 15, soil, water: { depth: new Float32Array(SIZE * SIZE) }, sunFactor: 1, windSpeed: 2, windDir: 0 };
  for (let d = 0; d < 5; d++) ps.update([s], 86400, env);
  assert.ok(s.stage >= 1);
});

test('第81/82章: 太陽高度は正午に最大、夏は日が長い', () => {
  const t = new GameTime({ daysPerSeason: 28, latitude: 38, startDay: 28, startHour: 12 });
  const noon = t.sunPosition().altitude; t.advance(-6 * 3600);
  assert.ok(noon > t.sunPosition().altitude);
  const summer = new GameTime({ startDay: 28 }).dayLengthHours();
  const winter = new GameTime({ startDay: 84 }).dayLengthHours();
  assert.ok(summer > 13 && winter < 11, `${summer} ${winter}`);
  assert.ok(t.moonPhase() >= 0 && t.moonPhase() < 1);
  assert.equal(new GameTime({ startDay: 0 }).month, 3);
});

test('第70章: 身体は数値が尽きても死亡せず、速度が落ちるだけ', () => {
  const b = new Body(); const s = defaultSettings(8);
  for (let k = 0; k < 500; k++) b.update(3600, { airTemp: -20, wind: 10, activity: 2, slope: 0.2, rain: 1 }, s, 1.5);
  assert.equal(b.hunger, 0); assert.equal(b.hydration, 0);
  assert.ok(b.speedFactor(s) >= 0.3 && b.speedFactor(s) < 1);
  assert.equal(b.dead, undefined);
  const q1 = Body.sleepQuality({ bed: 1, roomTemp: 18 }), q2 = Body.sleepQuality({ bed: 0.1, roomTemp: 2, light: 1, noise: 1 });
  assert.ok(q1 > q2);
});

test('第97/99章: リアル度8段階と個別設定', () => {
  assert.equal(REALISM_LEVELS.length, 8);
  assert.equal(REALISM_LEVELS[7].name, 'REALISTIC × 8 GOD');
  const s = defaultSettings(1); assert.equal(s.freeBuild, true);
  const g = defaultSettings(8); assert.equal(g.disasters.wildfire, true);
  for (const L of REALISM_LEVELS) { const st = defaultSettings(L.id); assert.equal(st.combat, undefined); assert.equal(st.disease, undefined); }
});

test('第98章: 近距離は毎回、遠距離は間引いて計算される', () => {
  const lod = new LODScheduler();
  const counts = new Map();
  for (let k = 0; k < 32; k++) for (const b of lod.collect(1, 128, 128)) counts.set(b.chunk, (counts.get(b.chunk) ?? 0) + 1);
  const near = lod.tierOf(4 * 8 + 4, 4, 4), far = lod.tierOf(0, 4, 4);
  assert.equal(near, TIER.NEAR); assert.equal(far, TIER.FAR);
  assert.equal(counts.get(4 * 8 + 4), 32); assert.equal(counts.get(0), 2);
});

test('第55章: 素材ごとの物理特性（木は浮き、鉄は沈む）', () => {
  assert.ok(floats('wood_pine')); assert.ok(!floats('iron'));
  assert.ok(MATERIALS.iron.conductivity > MATERIALS.wood_oak.conductivity);
});

test('第46章: 統合シミュレーションで時間・天候・植物・土壌が進む', () => {
  const sim = new Simulation({ seed: 42 });
  const n0 = sim.plants.plants.length;
  const t0 = sim.time.t;
  for (let k = 0; k < 40; k++) sim.step(0.25, { activity: 1 });
  assert.ok(sim.time.t > t0);
  sim.catchUp(86400 * 20);
  assert.ok(sim.plants.plants.length > 0 && n0 > 100);
  const info = sim.groundInfo(sim.player.x, sim.player.z);
  assert.ok(Number.isFinite(info.moisture) && Number.isFinite(info.airTemp));
  const r = sim.dig(sim.player.x, sim.player.z);
  assert.ok(r.material);
  assert.ok(sim.inventory[r.material].count >= 1);
  const logsBefore = sim.plants.logs.length;
  for (let k = 0; k < 30 && sim.plants.logs.length === logsBefore; k++) { sim.player.x += 3; sim.fellNearest(sim.player.x, sim.player.z, 0); }
  assert.ok(sim.body.carried < 100, `丸太は所持品に入らない（${sim.body.carried}kg）`);
});
