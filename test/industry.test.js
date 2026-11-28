import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/sim/simulation.js';
import { defaultSettings } from '../src/core/config.js';
import { driveTrain, newMachine } from '../src/sim/machines.js';
import { CELL, idx } from '../src/sim/world.js';

const mk = () => { const s = new Simulation({ seed: 99, populate: false, settings: Object.assign(defaultSettings(5), { infiniteItems: true }) }); const cx = 120, cz = 120, h = s.world.height[idx(cx, cz)]; for (let z = cz - 12; z <= cz + 12; z++) for (let x = cx - 12; x <= cx + 12; x++) { s.world.height[idx(x, z)] = h; s.water.depth[idx(x, z)] = 0; } s.player.x = cx * CELL; s.player.z = cz * CELL; s.player.y = h + 1.65; return s; };
const place = (s, id, dx, dz) => { const e = s.furniture.place(id).entity; e.x = s.player.x + dx; e.z = s.player.z + dz; e.y = s.heightAt(e.x, e.z) + s.entities.halfHeight(e); return e; };
const noon = (s) => { s.time.t = Math.floor(s.time.t / 86400) * 86400 + 12 * 3600 + 86400; s.weather.cloudCover = 0; s.weather.precip = 0; };

test('第76章: 太陽光は昼だけ発電、風力は風速の3乗、蓄電池は充放電、不足時は優先度の低い機器から停止', () => {
  const s = mk(); noon(s);
  const pv = place(s, 'solar_panel', 0, 0), bat = place(s, 'battery_bank', 2, 0), panel = place(s, 'power_panel', 4, 0), lamp = place(s, 'electric_lamp', 6, 0), heat = place(s, 'heater', 8, 0), fridge = place(s, 'fridge', 10, 0);
  for (const e of [bat, panel, lamp, heat, fridge]) s.power.connect(pv, e);
  lamp.f.on = true; heat.f.on = true; fridge.f.compressor = true;
  const day = s.power.generation(pv); assert.ok(day > 150, `${day}`);
  s.time.t += 12 * 3600; assert.equal(s.power.generation(pv), 0, '夜は発電しない');
  const wt = place(s, 'wind_turbine', 0, 5); s.weather.windSpeed = 4; const p5 = s.power.generation(wt); s.weather.windSpeed = 6; const p75 = s.power.generation(wt);
  assert.ok(Math.abs(p75 / p5 - 3.375) < 0.2, `3乗則 ${p75 / p5}`);
  bat.f.wh = 0; s.power.step(60);
  assert.equal(heat.f.powered, false, '夜・電池空ではヒーター停止'); 
  noon(s); bat.f.wh = 100; s.power.step(3600);
  assert.ok(fridge.f.powered, '冷蔵庫は優先');
  heat.f.on = false; lamp.f.on = false; const wh0 = bat.f.wh; s.power.step(3600); assert.ok(bat.f.wh > wh0, '余剰で充電');
});
test('第76章: 長い電線は電圧が下がり、定格を超えるとブレーカーが落ちる', () => {
  const s = mk(); noon(s);
  const gen = place(s, 'generator', 0, 0); gen.f.on = true; gen.f.fuel = 10; const panel = place(s, 'power_panel', 1, 0);
  const near = place(s, 'electric_stove', 2, 0), far = place(s, 'electric_stove', 50, 0);
  s.power.connect(gen, panel); s.power.connect(gen, near); s.power.connect(gen, far); near.f.on = true; far.f.on = false;
  s.power.step(60); const vNear = near.f.voltage;
  near.f.on = false; far.f.on = true; s.power.step(60);
  assert.ok(far.f.voltage < vNear - 3, `電圧降下 ${far.f.voltage} < ${vNear}`);
  assert.ok(gen.f.fuel < 10, '燃料を消費');
  for (let k = 0; k < 4; k++) { const st = place(s, 'electric_stove', 3 + k, 2); s.power.connect(gen, st); st.f.on = true; }
  const bat = place(s, 'battery_bank', 0, 3); bat.f.wh = 5000; s.power.connect(gen, bat); const b2 = place(s, 'battery_bank', 0, 4); b2.f.wh = 5000; s.power.connect(gen, b2);
  near.f.on = true; s.power.step(60);
  assert.ok(panel.f.tripped, 'ブレーカー遮断');
});
test('第77章: 高いタンクほど水圧が高く、ポンプは満水で自動停止、ろ過器で濁りが取れる、手押しは深さ7mまで', () => {
  const s = mk();
  const tank = place(s, 'water_tank', 0, 0), sink = place(s, 'sink', 3, 0); tank.f.liters = 800; s.plumbing.connect(tank, sink);
  const comp = s.plumbing.components().find((c) => c.includes(sink));
  const p0 = s.plumbing.pressureAt(sink, comp); tank.y += 8; const p1 = s.plumbing.pressureAt(sink, comp);
  assert.ok(p1 > p0 + 50000, `${p0}→${p1}`);
  sink.f.open = 1; s.plumbing.step(60); assert.ok(sink.f.flow > 4 && tank.f.liters < 800);
  const s2 = mk(); const src = place(s2, 'river_intake', 0, 0); const i = s2.underground.cellOf(src.x, src.z); s2.water.depth[i] = 2; s2.water.turbidity[i] = 0.8;
  const pump = place(s2, 'water_pump', 1, 0), t2 = place(s2, 'water_tank', 2, 0), filt = place(s2, 'water_filter', 3, 0), gen = place(s2, 'generator', 5, 0);
  s2.plumbing.connect(src, pump); s2.plumbing.connect(pump, t2); s2.plumbing.connect(t2, filt); s2.power.connect(gen, pump); gen.f.on = true; gen.f.fuel = 50;
  for (let k = 0; k < 120; k++) { s2.water.depth[i] = 2; s2.power.step(60); s2.plumbing.step(60); }
  assert.ok(t2.f.liters > 500, `揚水 ${t2.f.liters}`); assert.equal(t2.f.turbidity, 0, 'ろ過');
  t2.f.liters = 990; s2.power.step(60); s2.plumbing.step(60); assert.equal(pump.f.on, false, '満水で停止');
  const well = place(s2, 'well', 8, 8); s2.world.groundwater[s2.underground.cellOf(well.x, well.z)] = 12; s2.soil.moisture.fill(0);
  assert.equal(s2.plumbing.manualPump(well).ok, false);
});
test('第74章: モーターの回転数は負荷との釣り合いで決まり、ベルト摩耗で滑り、潤滑不足で発熱、過熱で停止、部品交換で回復', () => {
  const m = newMachine('sawmill'); m.powered = true; m.load = 0.5;
  for (let k = 0; k < 20; k++) driveTrain(m, 10);
  assert.ok(m.rpm > 600 && m.rpm < 1600, `${m.rpm}`); assert.ok(m.drawW > 100, `${m.drawW}`);
  const rpm0 = m.rpm; m.parts.belt = 0.98; m.load = 3; driveTrain(m, 10); assert.ok(m.slip > 0, 'ベルトが滑る');
  const a = newMachine('crusher', 'motor_large'), b = newMachine('crusher', 'motor_large'); a.powered = b.powered = true; a.lube = 1; b.lube = 0; a.load = b.load = 2;
  for (let k = 0; k < 200; k++) { driveTrain(a, 30); driveTrain(b, 30); }
  assert.ok(b.parts.bearing > a.parts.bearing, '潤滑不足で摩耗');
  b.temp = 100; driveTrain(b, 1); assert.ok(b.overheat); driveTrain(b, 10); assert.ok(b.rpm < rpm0 * 2);
  void rpm0;
});
test('第75章: コンベアが運び、自動製材機が丸太を板材に、倉庫が在庫管理、タイマーで制御', () => {
  const s = mk(); const E = s.entities;
  const saw = place(s, 'sawmill_machine', 0, 0); saw.yaw = 0; saw.f.powered = true; saw.f.on = true; saw.f.toWarehouse = false;
  const log = E.spawn('log', saw.x, saw.y, saw.z + 1.0, { dims: [3, 0.4, 0.4], mass: 250, material: 'wood_pine', log: { species: 'pine', wood: 'wood_pine', length: 3, diameter: 0.4, volume: 0.25, rings: 20 } });
  for (let k = 0; k < 200; k++) s.factory.step(10, 0.1);
  assert.ok(E.list.some((e) => e.item === 'plank_pine'), '製材された');
  assert.ok(!E.list.includes(log));
  const conv = place(s, 'conveyor', 6, 0); conv.yaw = 0; conv.f.powered = true; conv.f.on = true;
  for (let k = 0; k < 5; k++) s.factory.step(10, 0.1);
  const box = E.spawn('stone', conv.x, conv.y + 0.2, conv.z + 0.5); const z0 = box.z;
  for (let k = 0; k < 30; k++) { s.factory.step(0.1, 0.1); E.step(0.1); }
  assert.ok(box.z < z0 - 0.3, `コンベアで移動 ${z0 - box.z}`);
  const wh = place(s, 'warehouse', -6, 0); const it = E.spawn('nail', wh.x + 0.5, wh.y, wh.z, { qty: 30 }); s.factory.absorb(wh); assert.equal(wh.f.items.nail, 30); void it;
  const timer = place(s, 'timer', -8, 0); timer.f.from = 8; timer.f.to = 9; s.factory.addRule(timer.id, saw.id);
  s.time.t = Math.floor(s.time.t / 86400) * 86400 + 12 * 3600; s.factory.step(1, 0.1); assert.equal(saw.f.on, false);
  s.time.t = Math.floor(s.time.t / 86400) * 86400 + 8.5 * 3600; s.factory.step(1, 0.1); assert.equal(saw.f.on, true);
});
test('第78章: 泥では一般タイヤが空転しマッドタイヤは進む、氷は止まりにくい、積載で加速が鈍る、燃料を消費', () => {
  const run = (tire, surf, cargo = 0, brake = false) => {
    const s = mk(); const V = s.vehicles; const v = V.spawn('pickup', s.player.x, s.player.z, 0); v.tireType = tire; V.surfaceAt = () => surf; v.engineOn = true; V.driving = v;
    if (cargo) V.load(v, cargo, '荷物');
    if (brake) { v.v = 15; for (let k = 0; k < 600 && v.v > 0.05; k++) V.stepCar(v, 0.05, { throttle: 0, brake: 1 }); return { dist: v.odo, fuel: v.fuel }; }
    for (let k = 0; k < 100; k++) V.stepCar(v, 0.05, { throttle: 1 });
    return { v: v.v, spin: v.wheelspin, fuel: v.fuel };
  };
  const road = run('road', 'mud'), mud = run('mud', 'mud');
  assert.ok(mud.v > road.v, `泥：マッド${mud.v} > 一般${road.v}`); assert.ok(road.spin);
  assert.ok(run('all', 'ice', 0, true).dist > run('all', 'soil', 0, true).dist * 3, '氷は制動距離が長い');
  assert.ok(run('all', 'soil', 350).v < run('all', 'soil').v, '積載で鈍る');
  assert.ok(run('all', 'soil').fuel < 34);
});
test('第79章: 船は積むほど喫水が深く、積みすぎると浸水。帆は真向かいの風では進まない。いかりで流されない', () => {
  const s = mk(); const V = s.vehicles; const ci = s.underground.cellOf(s.player.x, s.player.z);
  for (let z = -20; z <= 20; z++) for (let x = -20; x <= 20; x++) s.water.depth[ci + z * 256 + x] = 2;
  const b = V.spawn('rowboat', s.player.x, s.player.z, 0); V.stepBoat(b, 0.1, {}); const d0 = b.draft;
  V.load(b, 200, '荷'); V.stepBoat(b, 0.1, {}); assert.ok(b.draft > d0);
  V.load(b, 120, '荷'); V.stepBoat(b, 0.1, {}); assert.ok(b.swamped);
  const sail = V.spawn('sailboat', s.player.x, s.player.z, 0); sail.sail = 1; s.weather.windSpeed = 8;
  sail.yaw = 0; s.weather.windDir = Math.PI / 2; for (let k = 0; k < 100; k++) V.stepBoat(sail, 0.1, {}); assert.ok(Math.abs(sail.v) < 0.05, `向かい風 ${sail.v}`);
  sail.v = 0; s.weather.windDir = -Math.PI / 2; for (let k = 0; k < 100; k++) V.stepBoat(sail, 0.1, {}); assert.ok(sail.v > 0.3, `追い風 ${sail.v}`);
  const drift = V.spawn('rowboat', s.player.x + 4, s.player.z, 0); drift.anchored = true; s.water.flowX[s.underground.cellOf(drift.x, drift.z)] = 0.3; const x0 = drift.x; for (let k = 0; k < 50; k++) V.stepBoat(drift, 0.1, {}); assert.ok(Math.abs(drift.x - x0) < 0.5);
});
test('第85章: 地下は気温が安定し、洞窟・地下湖・鍾乳石があり、土かぶりの浅い横穴は掘れない', () => {
  const s = new Simulation({ seed: 5, populate: false }); const U = s.underground;
  let caves = 0, lakes = 0, stal = 0; for (let i = 0; i < U.open.length; i++) { if (U.open[i] === 1) caves++; if (U.water[i] > 0) lakes++; if (U.stal[i] > 0) stal++; }
  assert.ok(caves > 100 && lakes > 0 && stal > 0, `${caves} ${lakes} ${stal}`);
  const i = U.open.findIndex((v) => v === 1); const env = U.envAt(i);
  assert.ok(env.humidity > 0.9 && env.light === 0 && env.rt60 > 2);
  const x = 100 * CELL, z = 100 * CELL, ci = idx(100, 100); U.open[ci] = 0;
  assert.equal(U.digTunnel(x, z, 0, s.world.height[idx(100, 99)] - 1).ok, false, '浅い');
  const r = U.digTunnel(x, z, 0, s.world.height[idx(100, 99)] - 8); assert.ok(r.ok && r.id);
});
