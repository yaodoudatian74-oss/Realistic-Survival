// 第61章：家具の完全機能化 / 第91章：環境との直接操作（直接操作と簡単操作の切り替え）
import { ITEMS, DRIED_MAP } from './items.js';
import { stepFurnace, RECIPES, FUELS } from './crafting.js';
import { Body } from './body.js';
import { CookSession, ageFood } from './food.js';
import { DEVICES } from './power.js';
import { FIXTURES } from './plumbing.js';
import { newMachine } from './machines.js';
import { SPECIES_BY_ID } from './animals.js';
import { clamp } from '../core/rng.js';
import { CELL, SIZE, idx } from './world.js';

const SLOT_COUNTS = { drawers: 3, shelf: 4, cupboard: 3, icebox: 2, fridge: 3, freezer: 2 };
const SLOT_CAP = { drawers: 6, shelf: 5, cupboard: 6, icebox: 6, fridge: 8, freezer: 8 };
export function initFurniture(kind) {
  const f = { kind };
  if (SLOT_COUNTS[kind]) f.slots = Array.from({ length: SLOT_COUNTS[kind] }, () => ({ open: kind === 'shelf', items: [] }));
  if (kind === 'icebox') Object.assign(f, { temp: 15, iceKg: 0 });
  if (kind === 'clock') Object.assign(f, { springH: 192, shown: null });
  if (kind === 'lamp') Object.assign(f, { lit: false, oilH: 10 });
  if (kind === 'curtain') f.open = true;
  if (kind === 'barrel') Object.assign(f, { liters: 20, faucet: 0 });
  if (kind === 'stove') Object.assign(f, { lit: false, fuelKg: 0, fuelType: 'firewood', temp: 15, damper: 0.4 });
  if (kind === 'furnace') Object.assign(f, { lit: false, fuelKg: 0, fuelType: 'firewood', temp: 15, job: null });
  if (kind === 'washtub') f.liters = 0;
  if (kind === 'feeder') f.feedKg = 0;
  if (kind === 'trough') f.liters = 0;
  if (kind === 'straw_bed') f.soil = 0;
  if (kind === 'beehive') Object.assign(f, { honeyKg: 0, colony: 1 });
  if (kind === 'aquarium') Object.assign(f, { fish: [], temp: 18, capacityKg: 20 });
  if (kind === 'hydro_bed') Object.assign(f, { liters: 0, nutrient: 0 });
  if (kind === 'drying_rack') f.items = [];
  if (kind === 'campfire' || kind === 'kitchen_stove') Object.assign(f, { lit: false, fuelKg: 0, fuelType: 'firewood', temp: 15, damper: 0.5, cook: null });
  if (kind === 'smoker' || kind === 'quern' || kind === 'churn') f.busy = 0;
  // 第76章：電気機器
  if (DEVICES[kind]) Object.assign(f, { power: kind, on: !['electric_lamp', 'led_lamp', 'heater', 'air_conditioner', 'electric_stove', 'generator', 'washing_machine', 'fan', 'dehumidifier', 'electric_kettle', 'electric_oven'].includes(kind) });
  if (kind === 'battery') f.power = 'battery', f.wh = 2500;
  if (kind === 'fridge' || kind === 'freezer') Object.assign(f, { temp: 20, setT: kind === 'fridge' ? 3 : -18, compressor: false });
  if (kind === 'generator') f.fuel = 0;
  // 第77章：水道設備
  if (FIXTURES[kind]) { f.water = kind; if (FIXTURES[kind].role === 'tank') f.liters = 0; if (FIXTURES[kind].role === 'tap') f.open = kind === 'sprinkler' ? 0 : 0; }
  if (kind === 'washing_machine') f.cycle = 0;
  if (kind === 'warehouse') f.items = {};
  if (kind === 'coop') Object.assign(f, { eggs: {} });
  if (kind === 'compost_bin') Object.assign(f, { inputKg: 0, progress: 0 });
  if (kind === 'battery_lead') { f.power = 'battery_lead'; f.wh = 1200; }
  return f;
}

export class FurnitureSystem {
  constructor(sim) { this.sim = sim; }
  get E() { return this.sim.entities; }
  all() { return this.E.list.filter((e) => e.f); }
  direct() { return !!this.sim.settings.directControl; }
  place(itemId) {
    const sim = this.sim, it = ITEMS[itemId];
    if (!(sim.inventory[itemId]?.count > 0) && !sim.settings.infiniteItems) return { ok: false, reason: `${it.name}を持っていません` };
    if (!sim.settings.infiniteItems) sim.removeItem(itemId, 1);
    const x = sim.player.x + Math.sin(sim.player.yaw) * 1.6, z = sim.player.z - Math.cos(sim.player.yaw) * 1.6;
    const e = this.E.spawn(itemId, x, sim.player.y + 0.5, z, { yaw: sim.player.yaw, f: initFurniture(it.furniture) });
    if (it.furniture === 'machine') Object.assign(e.f, newMachine(MACHINE_OF[itemId]));
    if (it.furniture === 'sensor') Object.assign(e.f, { sensor: it.sensor, threshold: 20, from: 6, to: 18, on: false });
    e.y = this.E.supportHeight(e) + this.E.halfHeight(e);
    return { ok: true, entity: e };
  }
  pickUpFurniture(e) {
    const contents = (e.f.slots ?? []).flatMap((s) => s.items);
    if (contents.length) return { ok: false, reason: '中身を出してから移動してください' };
    this.E.remove(e); this.sim.addItem(e.item, 1);
    return { ok: true };
  }
  // ---- 収納（引き出し・棚・食器棚・保冷箱） ----
  openSlot(e, n) {
    const s = e.f.slots[n]; if (!s) return null;
    if (this.direct()) s.openAmt = clamp((s.openAmt ?? (s.open ? 1 : 0)) + (s.open ? -0.5 : 0.5), 0, 1), s.open = s.openAmt > 0.4;
    else s.open = !s.open;
    return s.open;
  }
  store(e, n, ent) {
    const s = e.f.slots[n];
    if (!s) return { ok: false, reason: '段がありません' };
    if (!s.open && e.f.kind !== 'shelf') return { ok: false, reason: '先に開けてください' };
    if (s.items.length >= SLOT_CAP[e.f.kind]) return { ok: false, reason: 'いっぱいです' };
    if (this.E.mass(ent) > 30) return { ok: false, reason: '重すぎて入りません' };
    ent.state = 'slot'; ent.slot = { host: e.id, n };
    const d = ITEMS[e.item].size, k = s.items.length;
    ent.x = e.x + (k - 2) * 0.18 * Math.cos(e.yaw); ent.z = e.z + (k - 2) * 0.18 * Math.sin(e.yaw);
    ent.y = e.y - d[1] / 2 + (n + 0.5) * d[1] / SLOT_COUNTS[e.f.kind];
    s.items.push(ent.id); this.E.version++;
    return { ok: true };
  }
  takeFrom(e, n) {
    const s = e.f.slots[n]; if (!s || !s.items.length) return null;
    if (!s.open && e.f.kind !== 'shelf') return null;
    const ent = this.E.byId(s.items.pop()); if (!ent) return null;
    ent.state = 'free'; delete ent.slot; this.E.version++;
    return ent;
  }
  unslot(ent) { const host = this.E.byId(ent.slot.host); if (host) for (const s of host.f.slots) s.items = s.items.filter((id) => id !== ent.id); delete ent.slot; }
  // ---- 機能 ----
  toggleLamp(e) {
    if (e.f.lit) { e.f.lit = false; return '消灯'; }
    if (e.f.oilH <= 0) { if (this.sim.inventory.lamp_oil?.count > 0) { this.sim.removeItem('lamp_oil', 1); e.f.oilH = 20; } else return 'ランプ油がありません'; }
    e.f.lit = true; return '点灯';
  }
  toggleCurtain(e) { e.f.open = !e.f.open; return e.f.open ? 'カーテンを開けた' : 'カーテンを閉めた'; }
  windClock(e) { e.f.springH = 192; return 'ぜんまいを巻いた（約8日動きます）'; }
  // 蛇口：簡単操作は全開/閉、直接操作は1/4回転ずつ
  turnFaucet(e) {
    if (this.direct()) e.f.faucet = e.f.faucet >= 1 ? 0 : clamp(e.f.faucet + 0.25, 0, 1);
    else e.f.faucet = e.f.faucet > 0 ? 0 : 1;
    return e.f.faucet;
  }
  fillFromFaucet(e, liters) {
    const got = Math.min(liters, e.f.liters); e.f.liters -= got; return got;
  }
  addFuel(e) {
    const inv = this.sim.inventory;
    if (e.f.power === 'generator' || e.f.machine) { if (!inv.biodiesel) return { ok: false, reason: 'バイオ燃料がありません' }; this.sim.removeItem('biodiesel', 1); e.f.fuel = (e.f.fuel ?? 0) + 1; return { ok: true, msg: `燃料を1L補給（${e.f.fuel.toFixed(1)}L）` }; }
    const id = ['charcoal', 'coal'].find((k) => inv[k]?.count > 0) ?? Object.keys(inv).find((k) => ITEMS[k]?.tags?.includes('firewood') && inv[k].count > 0) ?? (inv.branch?.count > 0 ? 'branch' : null);
    if (!id) return { ok: false, reason: '燃料（木炭・石炭・薪・枝）がありません' };
    const n = Math.min(inv[id].count, id === 'branch' ? 4 : 3);
    this.sim.removeItem(id, n);
    e.f.fuelKg += ITEMS[id].mass * n; e.f.fuelType = FUELS[id] ? id : 'firewood';
    e.f.ashKg = (e.f.ashKg ?? 0) + ITEMS[id].mass * n * 0.01; // 燃えると約1%が灰に
    return { ok: true, msg: `${ITEMS[id].name}を${n}個くべた（燃料${e.f.fuelKg.toFixed(1)}kg）` };
  }
  setDamper(e) { const steps = [0.1, 0.4, 0.7, 1]; const k = (steps.findIndex((v) => v >= (e.f.damper ?? 0.4) - 1e-6) + 1) % steps.length; e.f.damper = steps[k]; return `空気調整 ${Math.round(e.f.damper * 100)}%（約${(stovePower(e.f) / 1000).toFixed(1)}kW）`; }
  light(e) { if (e.f.fuelKg <= 0) return '燃料がありません'; e.f.lit = !e.f.lit; return e.f.lit ? '火を入れた' : '火を消した'; }
  startJob(e, recipeId) {
    const r = RECIPES[recipeId]; const sim = this.sim;
    if (r.station !== 'furnace') return { ok: false, reason: '炉の作業ではありません' };
    if (e.f.job) return { ok: false, reason: '作業中です' };
    const miss = Object.entries(r.in).filter(([id, n]) => (sim.inventory[id]?.count ?? 0) < n);
    if (miss.length && !sim.settings.infiniteItems) return { ok: false, reason: '材料不足：' + miss.map(([id, n]) => `${ITEMS[id].name}×${n}`).join('、') };
    if (!sim.settings.infiniteItems) for (const [id, n] of Object.entries(r.in)) sim.removeItem(id, n);
    e.f.job = { recipe: recipeId, progress: 0 };
    return { ok: true };
  }
  loadIce(e) {
    if (!(this.sim.inventory.ice_block?.count > 0)) return { ok: false, reason: '氷塊がありません（凍った川や湖で採取）' };
    this.sim.removeItem('ice_block', 1); e.f.iceKg += ITEMS.ice_block.mass; return { ok: true };
  }
  sit(e) {
    const p = this.sim.player; p.sitting = e.id; p.x = e.x; p.z = e.z;
    return e.f.kind === 'sofa' ? 'ソファで休憩中（疲労が早く回復）' : '椅子に座った';
  }
  sleepIn(e, hours = 8, bedQ = null) {
    const sim = this.sim, room = sim.indoor.roomAt(e.x, e.z, e.y);
    const st = room ? sim.indoor.state.get(room.id) : null;
    const sun = sim.time.sunPosition();
    const bedBase = bedQ ?? { bed: 0.9, hammock: 0.7, tent: 0.55, sofa: 0.5 }[e.f.kind] ?? 0.4;
    const q = Body.sleepQuality({ bed: Math.min(1, bedBase + (sim.inventory.sleeping_bag ? 0.15 : 0)), roomTemp: st?.T ?? sim.airT[sim.playerCell()], light: st ? clamp(st.lux / 300, 0, 1) : sun.altitude > 0 ? 1 : 0, noise: st ? clamp((st.noise - 25) / 40, 0, 1) : 0.5 });
    sim.player.sleepingBag = !!sim.inventory.sleeping_bag && e.f.kind !== 'bed';
    sim.catchUp(hours * 3600); sim.body.sleep(hours, q); sim.player.sleepingBag = false;
    return q;
  }
  // ---- 畜産・園芸用の家具 ----
  refillFeeder(e) { const inv = this.sim.inventory; const id = ['feed', 'hay', 'crop_corn', 'crop_wheat'].find((k) => inv[k]?.count > 0); if (!id) return { ok: false, reason: '飼料（配合飼料・干し草・穀物）がありません' }; const n = Math.min(inv[id].count, 5); this.sim.removeItem(id, n); e.f.feedKg += ITEMS[id].mass * n; return { ok: true, msg: `${ITEMS[id].name}を${n}個補充（${e.f.feedKg.toFixed(1)}kg）` }; }
  fillTrough(e, liters) { e.f.liters = Math.min(200, e.f.liters + liters); }
  collectManure(e) { if (e.f.soil < 0.5) return { ok: false, reason: 'まだ汚れていません' }; e.f.soil = 0; this.sim.addItem('manure', 2); return { ok: true }; }
  harvestHoney(e) { if (e.f.honeyKg < 0.5) return { ok: false, reason: 'はちみつがまだ貯まっていません' }; const n = Math.floor(e.f.honeyKg / 0.5); e.f.honeyKg -= n * 0.5; this.sim.addItem('honey', n); this.sim.addItem('beeswax', Math.max(1, Math.floor(n / 3))); return { ok: true, n }; }
  collectAsh(e) { if (!(e.f.ashKg >= 0.5)) return { ok: false, reason: '灰がたまっていません' }; const n = Math.floor(e.f.ashKg); e.f.ashKg -= n; this.sim.addItem('wood_ash', n); return { ok: true, n }; }
  hang(e, itemId) { const inv = this.sim.inventory; if (!(inv[itemId]?.count > 0)) return { ok: false, reason: '干す物がありません' }; if (e.f.items.length >= 8) return { ok: false, reason: 'いっぱいです' }; this.sim.removeItem(itemId, 1); e.f.items.push({ id: itemId, dry: 0 }); return { ok: true }; }
  takeDried(e) {
    const done = e.f.items.filter((x) => x.dry >= 1); if (!done.length) return { ok: false, reason: 'まだ乾いていません' };
    e.f.items = e.f.items.filter((x) => x.dry < 1);
    for (const x of done) this.sim.addItem(DRIED[x.id] ?? x.id, 1);
    return { ok: true, n: done.length };
  }
  // ---- 時間経過 ----
  step(dt) {
    const sim = this.sim, w = sim.weather, hours = dt / 3600;
    for (const e of this.all()) {
      const f = e.f;
      const i = idx(clamp((e.x / CELL) | 0, 0, SIZE - 1), clamp((e.z / CELL) | 0, 0, SIZE - 1));
      const room = sim.indoor.roomAt(e.x, e.z, e.y);
      const amb = room ? sim.indoor.state.get(room.id)?.T ?? sim.airT[i] : sim.airT[i];
      switch (f.kind) {
        case 'feeder': break;
        case 'trough': if (!room && w.precip > 0.02 && sim.airT[i] > 0) f.liters = Math.min(200, f.liters + w.precip * 20 * hours * 0.75); f.liters = Math.max(0, f.liters - 0.2 * hours * (sim.airT[i] > 25 ? 2 : 1)); break;
        case 'straw_bed': { const n = sim.animals.list.filter((a) => a.state === 'sleep' && Math.hypot(a.x - e.x, a.z - e.z) < 2.5).length; f.soil = Math.min(1, f.soil + n * 0.004 * hours); break; }
        case 'beehive': {
          // ミツバチが周囲の花・果樹から蜜を集める（花の季節に増える）
          if (!sim.animals.list.some((a) => a.sp === 'bee' && a.hive === e.id)) for (let k = 0; k < 4; k++) { const b = sim.animals.spawn('bee', e.x, e.z); b.hive = e.id; b.home = { x: e.x, z: e.z, r: 40 }; b.owner = 'player'; b.affection = 50; }
          const flowers = sim.plants.plants.filter((p) => p.flower > 0.3 && Math.hypot(p.x - e.x, p.z - e.z) < 80).length + sim.farm.trees.filter((t) => t.flowers > 0.3 && Math.hypot(t.x - e.x, t.z - e.z) < 80).length * 5;
          f.honeyKg = Math.min(20, f.honeyKg + Math.min(1, flowers / 30) * 0.05 * hours / 24 * 24 * (sim.airT[i] > 12 ? 1 : 0));
          break;
        }
        case 'aquarium': f.temp = amb + (f.temp - amb) * Math.exp(-dt / (3600 * 8)); break;
        case 'hydro_bed': f.liters = Math.max(0, f.liters - 1.5 * hours); f.nutrient = Math.max(0, f.nutrient - 0.01 * hours); { const p = sim.farm.plots.get(sim.farm.key(Math.floor(e.x / CELL), Math.floor(e.z / CELL))); if (p) { p.hydro = f.liters > 5; p.n = Math.max(p.n, f.nutrient); p.ph = 6.2; } } break;
        case 'drying_rack': {
          const sunF = Math.max(0, Math.sin(sim.time.sunPosition().altitude)) * (room ? 0.2 : 1) * (w.precip > 0.05 && !room ? -1 : 1);
          for (const it of f.items) it.dry = clamp(it.dry + (sunF * 0.08 + w.windSpeed * 0.004) * hours, 0, 1);
          break;
        }
        case 'fridge': case 'freezer': {
          // サーモスタット：設定温度+1℃で圧縮機ON、−1℃でOFF。冷却能力 = 消費電力 × 成績係数2
          const UA = 0.8, C = 60000, cool = f.compressor && f.powered ? DEVICES[f.kind].w * 2 : 0;
          f.temp += (UA * (amb - f.temp) - cool) * dt / C; f.temp = Math.max(f.temp, f.setT - 3);
          if (f.temp > f.setT + 1) f.compressor = true; else if (f.temp < f.setT - 1) f.compressor = false;
          for (const s of f.slots) for (const id of s.items) { const it = sim.entities.byId(id); if (it) { it.temp = f.temp; ageFood(it, it.item, dt / 86400, f.temp, 0.6); } }
          break;
        }
        case 'washing_machine': if (f.cycle > 0 && f.powered) { f.cycle = Math.max(0, f.cycle - dt); if (f.cycle === 0) { for (const g of sim.wardrobe.worn) { g.dirt = 0; } f.done = true; } } break;
        case 'electric_stove': f.lit = f.on && f.powered; if (e._cook) { const c = e._cook, pw = c.power; c.power = f.lit ? c.power : 0; for (let t = 0; t < dt; t += 5) c.step(Math.min(5, dt - t), amb); c.power = pw; } break;
        case 'charger': if (f.powered) for (const k of ['drill']) { const st = sim.inventory[k]; if (st && Math.hypot(sim.player.x - e.x, sim.player.z - e.z) < 5) { st.charge = Math.min(1, (st.charge ?? 0) + dt / 3600); f.charging = st.charge < 1; } } break;
        case 'warehouse': sim.factory.absorb(e); break;
        case 'coop': { // 鶏小屋：中で眠ったメスの家禽の卵をためる
          for (const a of sim.animals.list) if (a.sex === 'f' && a.state === 'sleep' && SPECIES_BY_ID[a.sp].product === 'egg' && Math.hypot(a.x - e.x, a.z - e.z) < 3 && a.product >= 1) { const n = Math.floor(a.product); a.product -= n; f.eggs[`egg_${a.sp}`] = (f.eggs[`egg_${a.sp}`] ?? 0) + n; }
          break;
        }
        case 'compost_bin': if (f.inputKg > 0 && amb > 5) { f.progress = Math.min(1, f.progress + dt / (86400 * 20) * Math.min(1.5, amb / 20)); } break;
        case 'electric_kettle': case 'electric_oven': f.lit = f.on && f.powered; if (e._cook) { const c = e._cook, pw = c.power; c.power = f.lit ? c.power : 0; for (let t = 0; t < dt; t += 5) c.step(Math.min(5, dt - t), amb); c.power = pw; } break;
        case 'lamp': if (f.lit) { f.oilH -= hours; if (f.oilH <= 0) { f.oilH = 0; f.lit = false; } } break;
        case 'clock': if (f.springH > 0) { f.springH -= hours; f.shown = sim.time.t; } break; // 止まると針も止まる
        case 'barrel': {
          if (!room && w.precip > 0.02 && sim.airT[i] > 0) f.liters = Math.min(200, f.liters + w.precip * 20 * hours * 0.28 * 4); // 雨どい集水面4倍
          if (f.faucet > 0) { const out = Math.min(f.liters, 6 * 60 * hours * f.faucet); f.liters -= out; if (!e._filling) sim.water.depth[i] += out / 1000 / (CELL * CELL); }
          break;
        }
        case 'icebox': {
          for (const s of f.slots) for (const id of s.items) { const it = sim.entities.byId(id); if (it) ageFood(it, it.item, dt / 86400, f.temp, 0.85); }
          // 断熱箱：UA≈0.8W/K。氷が融解熱（334kJ/kg）を吸収して庫内を約2〜4℃に保つ
          const UA = 0.8, C = 40 * 1000;
          if (f.iceKg > 0) { const q = UA * (amb - 2) * dt; f.iceKg = Math.max(0, f.iceKg - Math.max(0, q) / 334000); f.temp = 2 + (f.temp - 2) * Math.exp(-dt / 3600); }
          else f.temp = amb + (f.temp - amb) * Math.exp(-dt * UA / C);
          for (const s of f.slots) for (const id of s.items) { const it = sim.entities.byId(id); if (it) it.temp = f.temp; }
          break;
        }
        case 'campfire': case 'kitchen_stove':
        case 'stove': {
          // 空気調整（ダンパー）で出力 2〜8kW。燃焼効率70%、薪 15MJ/kg
          if (f.lit && f.fuelKg > 0) { f.fuelKg = Math.max(0, f.fuelKg - stovePower({ ...f, kind: f.kind }) * dt / (15e6 * 0.7)); if (f.fuelKg <= 0) f.lit = false; }
          const target = f.lit ? 120 + 300 * (f.damper ?? 0.4) : amb; f.temp = target + (f.temp - target) * Math.exp(-dt / 900);
          if (e._cook) { const c = e._cook, heat = f.lit ? c.power : 0; const pw = c.power; c.power = heat * Math.min(1, stovePower(f) / 3000); for (let t = 0; t < dt; t += 5) c.step(Math.min(5, dt - t), amb); c.power = pw; }
          break;
        }
        case 'furnace': {
          f.bellows = sim.entities.list.some((b) => b.f?.kind === 'bellows' && Math.hypot(b.x - e.x, b.z - e.z) < 2.5);
          stepFurnace(f, dt, amb);
          if (f.job) {
            const r = RECIPES[f.job.recipe];
            if (f.temp >= r.heat) f.job.progress += dt;
            if (f.job.progress >= r.time) {
              const [id, n] = r.out;
              this.sim.entities.spawn(id, e.x + 0.9 * Math.cos(e.yaw), e.y, e.z + 0.9 * Math.sin(e.yaw), { qty: n, temp: f.temp * 0.3 });
              f.job = null;
            }
          }
          break;
        }
      }
    }
  }
  // 照明・暖房の一覧（描画用）
  lights() { return this.all().filter((e) => (e.f.kind === 'lamp' && e.f.lit) || (['electric_lamp', 'led_lamp'].includes(e.f.power) && e.f.on && e.f.powered) || (['stove', 'furnace', 'campfire', 'kitchen_stove'].includes(e.f.kind) && e.f.lit)); }
  // 料理：熱源の上の調理（第68章）
  startCooking(e, ware) { e._cook = new CookSession(ware); e._cook.power = 0.5; return e._cook; }
}
export { FUELS };
const MACHINE_OF = { sawmill_machine: 'sawmill', crusher: 'crusher', grain_mill: 'grain_mill', auto_miner: 'auto_miner', auto_harvester: 'auto_harvester', packer: 'packer', conveyor: 'conveyor', sorter: 'sorter' };
// 干し台で乾かすと変化する物（第69章の乾燥保存にも使用）
export const DRIED = { fiber: 'hay', ...DRIED_MAP };
export function stovePower(f) { if (f.kind === 'electric_stove' || f.power === 'electric_stove') return f.on && f.powered ? 2000 : 0; if (f.power === 'heater') return f.on && f.powered ? 1500 : 0; if (f.power === 'air_conditioner') return f.on && f.powered ? -2700 : 0; return f.lit ? (f.kind === 'campfire' ? 5000 : 2000 + 6000 * (f.damper ?? 0.4)) : 0; }
