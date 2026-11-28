import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/sim/simulation.js';
import { defaultSettings } from '../src/core/config.js';
import { CROPS, FRUIT_TREES } from '../src/sim/farming.js';
import { ANIMAL_SPECIES, SPECIES_BY_ID } from '../src/sim/animals.js';
import { FISH, FISH_BY_ID } from '../src/sim/fishing.js';
import { CELL, idx } from '../src/sim/world.js';

const mk = (o = {}) => new Simulation({ seed: 777, populate: false, settings: Object.assign(defaultSettings(5), { infiniteItems: true }, o) });
function site(sim, cx = 100, cz = 100) { const h = sim.world.height[idx(cx, cz)]; for (let z = cz - 8; z <= cz + 8; z++) for (let x = cx - 8; x <= cx + 8; x++) { sim.world.height[idx(x, z)] = h; sim.water.depth[idx(x, z)] = 0; } sim.player.x = cx * CELL; sim.player.z = cz * CELL; return h; }
function grow(sim, p, T, moisture, days, step = 1) { for (let d = 0; d < days; d += step) { if (d % 10 === 0) sim.farm.weed(p); sim.airT.fill(T); sim.soil.temp.fill(T); sim.soil.moisture[sim.farm.cellIdx(p)] = moisture; sim.farm.stepPlot(p, step); } }

test('第62章: 作物は積算温度で成熟し、適温・適湿ほどよく育つ（病気は存在しない）', () => {
  assert.ok(CROPS.length >= 24);
  const sim = mk(); site(sim);
  const a = sim.farm.till(200, 200).plot, b = sim.farm.till(204, 200).plot;
  sim.farm.fertilize(a, 'compost'); sim.farm.fertilize(b, 'compost'); sim.farm.weed(a);
  sim.farm.plant(a, 'potato'); sim.farm.plant(b, 'potato');
  grow(sim, a, 17, 0.45, 100); grow(sim, b, 30, 0.1, 100);
  assert.ok(a.crop.stage >= 5, `stage ${a.crop.stage}`);
  const ha = sim.farm.harvest(a);
  assert.ok(ha.ok && ha.kg > 4, `${ha.kg}`);
  assert.ok(!b.crop || b.crop.biomass < 0.5, '高温乾燥では育たない');
  assert.equal(typeof sim.farm.disease, 'undefined');
});

test('第62章: 輪作（連作は減収）・マメ科は窒素を増やす・肥料とpH', () => {
  const sim = mk(); site(sim);
  const p = sim.farm.till(200, 200).plot;
  const yields = [];
  for (let k = 0; k < 3; k++) { p.n = 0.8; sim.farm.plant(p, 'tomato'); grow(sim, p, 24, 0.5, 120); yields.push(sim.farm.harvest(p)); }
  assert.ok(yields[2].rotation < yields[0].rotation);
  const n0 = p.n; sim.farm.plant(p, 'soybean'); grow(sim, p, 25, 0.45, 120); sim.farm.harvest(p);
  assert.ok(p.n > n0, 'マメ科で窒素が増える');
  const ph0 = p.ph; sim.farm.fertilize(p, 'lime'); assert.ok(p.ph > ph0);
});

test('第62章: 品種改良（採種で形質が遺伝・交配）と温室', () => {
  const sim = mk(); site(sim);
  const p = sim.farm.till(200, 200).plot;
  sim.farm.plant(p, 'wheat', { yield: 1.3, speed: 1, cold: 0.2 }); grow(sim, p, 18, 0.35, 140);
  const r = sim.farm.harvest(p);
  assert.ok(r.seedTraits.yield > 1.1, '親の高収量形質を受け継ぐ');
  const q = sim.farm.till(204, 200).plot; sim.farm.plant(p, 'wheat', { yield: 1.5, speed: 1, cold: 0 }); sim.farm.plant(q, 'wheat', { yield: 1.0, speed: 1.2, cold: 0.6 });
  grow(sim, p, 18, 0.35, 70); grow(sim, q, 18, 0.35, 70);
  const x = sim.farm.crossBreed(p, q); assert.ok(x.yield > 1.0 && x.cold > 0.1);
});

test('第63章: 果樹は受粉相手で実がなり、剪定で品質が上がる', () => {
  assert.ok(FRUIT_TREES.length >= 15);
  const run = (pair, prune) => {
    const sim = mk(); site(sim); sim.airT.fill(18);
    const t = sim.farm.plantTree(200, 200, 'apple'); t.age = 5;
    if (pair) { const u = sim.farm.plantTree(206, 200, 'apple'); u.age = 5; }
    if (prune) { sim.time.t = sim.time.yearLength * 3 * 86400 + 86400; sim.farm.prune(t); }
    sim.time.t = Math.floor(sim.time.t / (sim.time.yearLength * 86400) + 1) * sim.time.yearLength * 86400;
    for (let d = 0; d < sim.time.yearLength * 0.74; d++) { sim.time.advance(86400); sim.airT.fill(18); sim.farm.stepTree(t, 1); }
    return sim.farm.harvestTree(t);
  };
  const lone = run(false, false), paired = run(true, false), pruned = run(true, true);
  assert.ok(paired.ok, JSON.stringify(paired));
  assert.ok(!lone.ok || lone.count < paired.count, '自家不和合性');
  assert.ok(pruned.quality >= paired.quality, `${pruned.quality} ${paired.quality}`);
});

test('第64/65章: 動物60種以上・個性・群れ・好感度・呼びかけ・繁殖（戦闘・捕食・病気なし）', () => {
  assert.ok(ANIMAL_SPECIES.length >= 60);
  const sim = mk(); site(sim);
  const A = sim.animals;
  for (const fn of ['attack', 'hunt', 'kill', 'damage', 'infect']) assert.equal(A[fn], undefined);
  const herd = [];
  for (let k = 0; k < 6; k++) herd.push(A.spawn('sheep', 200 + k * 8, 200, { herd: 'h1' }));
  sim.time.t = Math.floor(sim.time.t / 86400) * 86400 + 12 * 3600;
  for (const a of herd) { a.state = 'idle'; a.timer = 100; a.hunger = 0; a.thirst = 0; }
  const spread0 = Math.max(...herd.map((a) => a.x)) - Math.min(...herd.map((a) => a.x));
  for (let k = 0; k < 600; k++) { for (const a of herd) { a.timer = 100; a.state = 'idle'; } A.step(1, 0.1); }
  const spread1 = Math.max(...herd.map((a) => a.x)) - Math.min(...herd.map((a) => a.x));
  assert.ok(spread1 < spread0, `群れがまとまる ${spread0}→${spread1}`);
  assert.notEqual(herd[0].personality.bold, herd[1].personality.bold);
  const dog = A.spawn('dog', 220, 220);
  for (let k = 0; k < 8; k++) A.feed(dog, dog.fav);
  assert.ok(dog.affection > 50 && dog.owner === 'player' && dog.name);
  assert.ok(A.call(sim.player.x, sim.player.z) >= 1);
  const d0 = Math.hypot(dog.x - sim.player.x, dog.z - sim.player.z);
  for (let k = 0; k < 200; k++) { dog.hunger = 0; dog.thirst = 0; A.think(dog, 1, 0); }
  assert.ok(Math.hypot(dog.x - sim.player.x, dog.z - sim.player.z) < d0, '呼ぶと近づく');
  const mom = A.spawn('chicken', 210, 210); mom.sex = 'f'; mom.gestation = 0.1;
  const before = A.count('chicken'); A.think(mom, 86400, 1);
  assert.ok(A.count('chicken') > before, '繁殖');
  const chick = A.list.find((a) => a.mother === mom.id); assert.ok(chick && !A.isAdult(chick));
});

test('第66章: 搾乳・卵・毛刈り（動物は傷つかない）・給餌器', () => {
  const sim = mk(); site(sim); const A = sim.animals;
  const cow = A.spawn('cow', 200, 200); cow.sex = 'f'; cow.product = 1.5; cow.hunger = 20;
  const m = A.milk(cow); assert.ok(m.ok && m.liters > 5, JSON.stringify(m));
  assert.equal(A.milk(cow).ok, false, '1日1回');
  const hen = A.spawn('chicken', 200, 200); hen.sex = 'f'; hen.product = 1.2;
  assert.equal(A.collectEggs(hen).count, 1);
  const sh = A.spawn('sheep', 200, 200); sh.wool = 1;
  assert.equal(A.shear(sh, false).ok, false);
  const w = A.shear(sh, true); assert.ok(w.ok && w.kg > 2 && A.list.includes(sh), '毛刈り後も元気');
  const feeder = sim.furniture.place('feeder').entity; feeder.f.feedKg = 10; feeder.x = sh.x + 3; feeder.z = sh.z;
  sh.hunger = 80; sim.time.t = Math.floor(sim.time.t / 86400) * 86400 + 12 * 3600;
  for (let k = 0; k < 300; k++) { sh.timer = 0; A.think(sh, 2, 0); }
  assert.ok(feeder.f.feedKg < 10 && sh.hunger < 80, '給餌器から食べる');
});

test('第67章: 魚は水温・水深・流れで変わり、糸は張力で切れる。キャッチ＆リリース', () => {
  assert.ok(FISH.length >= 30);
  const sim = mk(); const F = sim.fishing;
  const river = { depth: 0.8, flow: 0.3, temp: 12, biome: 0, ice: 0, clarity: 1 }, lake = { ...river, flow: 0, temp: 22, depth: 2, biome: 3 };
  sim.time.t = Math.floor(sim.time.t / 86400) * 86400 + 6 * 3600;
  assert.ok(F.suitability(FISH_BY_ID.rainbow_trout, river) > 0.5);
  assert.equal(F.suitability(FISH_BY_ID.rainbow_trout, lake), 0);
  assert.ok(F.suitability(FISH_BY_ID.carp, lake) > 0);
  assert.equal(F.suitability(FISH_BY_ID.carp, { ...lake, temp: 2 }), 0);
  // 戦い：竹竿（3kg）で大物は糸が切れ、魚は自由に
  F.state = { phase: 'fight', rod: 'bamboo', line: 10, t: 0, bob: 0, bobV: 0, w: lake, fish: { id: 'carp', weight: 9, pull: 9 * 9.81 * 1.8, stamina: 1 }, reeling: true };
  let ev = null; for (let k = 0; k < 100 && !ev; k++) ev = F.step(0.1);
  assert.equal(ev.event, 'snap');
  F.state = { phase: 'fight', rod: 'carbon', line: 6, t: 0, bob: 0, bobV: 0, w: lake, fish: { id: 'crucian', weight: 0.4, pull: 0.4 * 9.81 * 1.5, stamina: 1 }, reeling: true };
  ev = null; for (let k = 0; k < 600 && !ev; k++) ev = F.step(0.1);
  assert.equal(ev.event, 'landed');
  assert.ok(F.release(ev.fish).ok); assert.equal(F.released, 1);
});
