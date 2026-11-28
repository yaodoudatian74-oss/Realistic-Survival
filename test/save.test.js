import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/sim/simulation.js';
import { serialize, deserialize, verify, SaveManager, MemoryStorage, exportCompressed, importCompressed } from '../src/save/save.js';

test('第96章/84章: セーブ→ロードで地形・植物・時間・土壌が復元される', () => {
  const sim = new Simulation({ seed: 99 });
  sim.catchUp(86400 * 2);
  const d = sim.dig(sim.player.x, sim.player.z, 0.5);
  sim.fellNearest(sim.player.x, sim.player.z, 0);
  const text = serialize(sim);
  const back = deserialize(text);
  assert.equal(back.world.height[d.cell].toFixed(3), sim.world.height[d.cell].toFixed(3));
  assert.equal(back.time.t, sim.time.t);
  assert.equal(back.plants.plants.length, sim.plants.plants.filter((p) => !p.dead).length);
  assert.ok(Math.abs(back.soil.moisture[1234] - sim.soil.moisture[1234]) < 1e-3);
  assert.deepEqual(back.inventory, sim.inventory);
  assert.ok(text.length < 3_000_000, `size ${text.length}`);
});

test('第96章: 破損検出と旧世代からの自動復元', async () => {
  const st = new MemoryStorage();
  const sm = new SaveManager(st, 't');
  const sim = new Simulation({ seed: 7 });
  await sm.save(sim);
  sim.catchUp(86400);
  await sm.save(sim);
  const latest = await st.get(sm.key(0));
  await st.set(sm.key(0), latest.slice(0, latest.length - 50) + 'XXXX"}');
  assert.equal(verify(await st.get(sm.key(0))), null);
  const r = await sm.load();
  assert.equal(r.generation, 1);
  const gens = await sm.listGenerations();
  assert.equal(gens[0].ok, false); assert.equal(gens[1].ok, true);
});

test('第96章: 圧縮書き出しと読み込み', async () => {
  const sim = new Simulation({ seed: 8 });
  const text = serialize(sim);
  const blob = await exportCompressed(text);
  assert.ok(blob.size < text.length);
  assert.equal(await importCompressed(blob), text);
});
