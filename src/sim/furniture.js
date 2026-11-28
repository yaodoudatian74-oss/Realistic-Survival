// 第61章：家具の完全機能化 / 第91章：環境との直接操作（直接操作と簡単操作の切り替え）
import { ITEMS } from './items.js';
import { stepFurnace, RECIPES, FUELS } from './crafting.js';
import { Body } from './body.js';
import { clamp } from '../core/rng.js';
import { CELL, SIZE, idx } from './world.js';

const SLOT_COUNTS = { drawers: 3, shelf: 4, cupboard: 3, icebox: 2 };
const SLOT_CAP = { drawers: 6, shelf: 5, cupboard: 6, icebox: 6 };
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
    const id = ['coal', 'firewood', 'branch'].find((k) => inv[k]?.count > 0);
    if (!id) return { ok: false, reason: '燃料（石炭・薪・枝）がありません' };
    const n = Math.min(inv[id].count, id === 'branch' ? 4 : 3);
    this.sim.removeItem(id, n);
    e.f.fuelKg += ITEMS[id].mass * n; e.f.fuelType = id;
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
  sleepIn(e, hours = 8) {
    const sim = this.sim, room = sim.indoor.roomAt(e.x, e.z, e.y);
    const st = room ? sim.indoor.state.get(room.id) : null;
    const sun = sim.time.sunPosition();
    const q = Body.sleepQuality({ bed: 0.9, roomTemp: st?.T ?? sim.airT[sim.playerCell()], light: st ? clamp(st.lux / 300, 0, 1) : sun.altitude > 0 ? 1 : 0, noise: st ? clamp((st.noise - 25) / 40, 0, 1) : 0.5 });
    sim.catchUp(hours * 3600); sim.body.sleep(hours, q);
    return q;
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
        case 'lamp': if (f.lit) { f.oilH -= hours; if (f.oilH <= 0) { f.oilH = 0; f.lit = false; } } break;
        case 'clock': if (f.springH > 0) { f.springH -= hours; f.shown = sim.time.t; } break; // 止まると針も止まる
        case 'barrel': {
          if (!room && w.precip > 0.02 && sim.airT[i] > 0) f.liters = Math.min(200, f.liters + w.precip * 20 * hours * 0.28 * 4); // 雨どい集水面4倍
          if (f.faucet > 0) { const out = Math.min(f.liters, 6 * 60 * hours * f.faucet); f.liters -= out; if (!e._filling) sim.water.depth[i] += out / 1000 / (CELL * CELL); }
          break;
        }
        case 'icebox': {
          // 断熱箱：UA≈0.8W/K。氷が融解熱（334kJ/kg）を吸収して庫内を約2〜4℃に保つ
          const UA = 0.8, C = 40 * 1000;
          if (f.iceKg > 0) { const q = UA * (amb - 2) * dt; f.iceKg = Math.max(0, f.iceKg - Math.max(0, q) / 334000); f.temp = 2 + (f.temp - 2) * Math.exp(-dt / 3600); }
          else f.temp = amb + (f.temp - amb) * Math.exp(-dt * UA / C);
          for (const s of f.slots) for (const id of s.items) { const it = sim.entities.byId(id); if (it) it.temp = f.temp; }
          break;
        }
        case 'stove': {
          // 空気調整（ダンパー）で出力 2〜8kW。燃焼効率70%、薪 15MJ/kg
          if (f.lit && f.fuelKg > 0) { f.fuelKg = Math.max(0, f.fuelKg - stovePower(f) * dt / (15e6 * 0.7)); if (f.fuelKg <= 0) f.lit = false; }
          const target = f.lit ? 120 + 300 * (f.damper ?? 0.4) : amb; f.temp = target + (f.temp - target) * Math.exp(-dt / 900);
          break;
        }
        case 'furnace': {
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
  lights() { return this.all().filter((e) => (e.f.kind === 'lamp' && e.f.lit) || ((e.f.kind === 'stove' || e.f.kind === 'furnace') && e.f.lit)); }
}
export { FUELS };
export function stovePower(f) { return f.lit ? 2000 + 6000 * (f.damper ?? 0.4) : 0; }
