// 第74章：機械シミュレーション（モーター・エンジン・歯車・ベルト・シャフト・ベアリング・回転数・トルク・摩擦・温度・潤滑・燃料/電力消費・摩耗・修理・部品交換）
// 第75章：工場・自動化（ベルトコンベア・自動搬送・仕分け・加工・製材・採掘・農業・梱包・倉庫・センサー・タイマー・スイッチ・制御装置・生産量設定・在庫管理・機械の連携）
import { ITEMS } from './items.js';
import { sawYield } from './crafting.js';
import { CROPS } from './farming.js';
import { clamp } from '../core/rng.js';

// 駆動源：誘導モーターは定格すべり約5%で定格トルク（最大は定格の2.5倍）、エンジンは中回転でトルク最大
export const DRIVES = {
  motor_small: { name: '小型モーター 0.75kW', kind: 'motor', P: 750, nsync: 1500 }, motor_medium: { name: '中型モーター 2.2kW', kind: 'motor', P: 2200, nsync: 1500 }, motor_large: { name: '大型モーター 3.7kW', kind: 'motor', P: 3700, nsync: 1500 },
  engine_small: { name: '小型エンジン 4kW', kind: 'engine', P: 4000, nmax: 3600, fuelLph: 1.4 }, water_wheel_drive: { name: '水車直結', kind: 'water', P: 1500, nmax: 30 }, hand_crank: { name: '手回し', kind: 'manual', P: 80, nmax: 60 },
};
// 機械：負荷トルク T = T0 + k·n（Nm, rpm）、必要回転数、処理時間
export const MACHINES = {
  sawmill: { name: '自動製材機', T0: 6, k: 0.003, nOpt: 1200, time: 300, drive: 'motor_large' }, crusher: { name: '粉砕機', T0: 15, k: 0.006, nOpt: 600, time: 120, drive: 'motor_large' },
  grain_mill: { name: '製粉機', T0: 6, k: 0.003, nOpt: 300, time: 240 }, auto_miner: { name: '自動採掘機', T0: 12, k: 0.005, nOpt: 400, time: 600, drive: 'motor_large' },
  auto_harvester: { name: '自動収穫機', T0: 6, k: 0.003, nOpt: 500, time: 60 }, packer: { name: '自動梱包機', T0: 3, k: 0.002, nOpt: 300, time: 60 },
  conveyor: { name: 'ベルトコンベア', T0: 1.5, k: 0.001, nOpt: 300, time: 0 }, sorter: { name: '自動仕分け機', T0: 1, k: 0.001, nOpt: 300, time: 0 },
};
// 1台の機械の動力伝達：駆動源 → 歯車（減速比） → ベルト（滑り） → シャフト → ベアリング → 機械
export function driveTrain(m, dt, amb = 20) {
  const D = DRIVES[m.drive], M = MACHINES[m.type], P = m.parts;
  const ratio = m.ratio ?? (D.kind === 'motor' ? D.nsync / M.nOpt : D.kind === 'engine' ? 2400 / M.nOpt : D.kind === 'water' ? D.nmax / M.nOpt : 1);
  const lub = clamp(m.lube ?? 1, 0, 1);
  const bearingLoss = (0.02 + P.bearing * 0.1) * (1.6 - lub * 0.6); // 摩耗・潤滑不足で摩擦増
  const gearEff = 0.97 - P.gear * 0.1, beltMaxT = 40 * (1 - P.belt * 0.6);
  const avail = m.on && (D.kind === 'motor' ? m.powered : D.kind === 'engine' ? (m.fuel ?? 0) > 0 : D.kind === 'water' ? (m.waterFlow ?? 0) > 0.05 : !!m.cranking);
  if (!avail || m.overheat) { m.rpm = Math.max(0, (m.rpm ?? 0) - dt * 600); m.torque = 0; m.drawW = 0; m.slip = 0; }
  else {
    const vf = m.voltage ? (m.voltage / 230) ** 2 : 1; // 電圧低下でトルクは電圧の2乗に比例して減る
    const Tr = D.kind === 'motor' ? D.P / (D.nsync * 0.95 * 2 * Math.PI / 60) : 0;
    const Tmax = D.kind === 'manual' ? 15 : D.kind === 'motor' ? Tr * 2.5 * vf : D.P / (D.nmax * 2 * Math.PI / 60) * 1.3;
    // 釣り合い：駆動トルク×減速比×効率 = 負荷トルク（機械側）+ ベアリング損失 を回転数で解く
    let lo = 0, hi = M.nOpt * 1.6;
    for (let k = 0; k < 30; k++) {
      const n = (lo + hi) / 2, nd = n * ratio;
      const Td = D.kind === 'motor' ? Math.min(Tmax, Tr * vf * Math.max(0, D.nsync - nd) / (D.nsync * 0.05)) : D.kind === 'engine' ? Tmax * Math.max(0, 1 - ((nd - 2400) / 2400) ** 2) * (m.throttle ?? 1) : Tmax * Math.max(0, 1 - n / M.nOpt / 1.3);
      const Tl = (M.T0 + M.k * n * (m.load ?? 0.5) * 10) * (1 + bearingLoss);
      if (Td * ratio * gearEff > Tl) lo = n; else hi = n;
    }
    const n = lo, Tl = (M.T0 + M.k * n * (m.load ?? 0.5) * 10) * (1 + bearingLoss);
    m.slip = Tl > beltMaxT ? clamp((Tl - beltMaxT) / beltMaxT, 0, 0.8) : 0; // ベルトが滑る
    m.rpm = n * (1 - m.slip); m.torque = Tl;
    const shaftW = Tl * m.rpm * 2 * Math.PI / 60;
    const eff = gearEff * (1 - m.slip * 0.5) * (D.kind === 'motor' ? 0.85 : D.kind === 'engine' ? 0.3 : 0.7);
    m.drawW = D.kind === 'motor' ? shaftW / eff : 0;
    if (D.kind === 'engine') m.fuel = Math.max(0, m.fuel - D.fuelLph * (0.3 + 0.7 * Math.min(1, shaftW / D.P)) * dt / 3600);
    // 熱：損失が熱になり、外気へ放熱。潤滑油は運転で減る
    const loss = shaftW * (1 / Math.max(0.2, eff) - 1) + Tl * bearingLoss * m.rpm * 0.05;
    m.temp = (m.temp ?? amb) + (loss * 0.02 - ((m.temp ?? amb) - amb) * 0.8) * dt / 600;
    m.lube = clamp(lub - dt / (3600 * 200) * (1 + (m.temp > 70 ? 2 : 0)), 0, 1);
    // 摩耗：負荷・回転・潤滑不足・滑りで進む
    const wear = dt / (3600 * 500) * (Tl / 20) * (m.rpm / M.nOpt + 0.2);
    P.bearing = clamp(P.bearing + wear * (2 - lub), 0, 1); P.gear = clamp(P.gear + wear * 0.6, 0, 1); P.belt = clamp(P.belt + wear * (1 + m.slip * 5), 0, 1); P.shaft = clamp(P.shaft + wear * 0.2, 0, 1);
    if (m.temp > 95) { m.overheat = true; } // 過熱保護で停止
  }
  if (m.overheat && (m.temp ?? amb) < 60) m.overheat = false;
  if (!avail) m.temp = (m.temp ?? amb) + (amb - (m.temp ?? amb)) * Math.min(1, dt / 1200);
  m.efficiency = clamp(m.rpm / M.nOpt, 0, 1.2);
  return m;
}
export const PART_NAMES = { bearing: 'ベアリング', gear: '歯車', belt: 'ベルト', shaft: 'シャフト' };

export class FactorySystem {
  constructor(sim) { this.sim = sim; this.rules = []; this.stock = {}; this.targets = {}; this.produced = {}; }
  machines() { return this.sim.entities.list.filter((e) => e.f?.machine); }
  // 仕分け機のフィルタ・センサー・タイマー・制御ルール
  sensors() { return this.sim.entities.list.filter((e) => e.f?.sensor); }
  readSensor(s) {
    const sim = this.sim, f = s.f;
    switch (f.sensor) {
      case 'item': return sim.entities.list.some((e) => !e.f && e.state === 'free' && Math.hypot(e.x - s.x, e.z - s.z) < 1.2);
      case 'light': return Math.max(0, Math.sin(sim.time.sunPosition().altitude)) * 100 > (f.threshold ?? 20);
      case 'temp': return sim.airT[sim.playerCell()] > (f.threshold ?? 25);
      case 'level': { const t = sim.entities.nearest(s.x, s.z, 4, (e) => e.f?.water === 'water_tank'); return t ? t.f.liters > (f.threshold ?? 500) : false; }
      case 'timer': { const h = sim.time.hour; return f.from < f.to ? h >= f.from && h < f.to : h >= f.from || h < f.to; }
      case 'switch': return !!f.on;
    }
    return false;
  }
  // 制御装置：IF センサー THEN 対象をON/OFF（ラダー論理の最小版）
  addRule(sensorId, targetId, invert = false) { this.rules.push({ sensorId, targetId, invert }); }
  step(dt, realDt) {
    const sim = this.sim, E = sim.entities;
    for (const r of this.rules) { const s = E.byId(r.sensorId), t = E.byId(r.targetId); if (!s || !t) continue; const v = this.readSensor(s) !== r.invert; if (t.f.machine) t.f.on = v; else if (t.f.power) t.f.on = v; else if (t.f.water) t.f.open = v ? 1 : 0; }
    // 生産量設定：倉庫の在庫が目標に達した機械は停止
    this.stock = {}; for (const w of E.list.filter((e) => e.f?.kind === 'warehouse')) for (const [k, n] of Object.entries(w.f.items ?? {})) this.stock[k] = (this.stock[k] ?? 0) + n;
    for (const e of this.machines()) {
      const m = e.f, amb = sim.airT[sim.playerCell()];
      if (m.drive === 'water_wheel_drive') { const i = Math.floor(e.z / 2) * 256 + Math.floor(e.x / 2); m.waterFlow = sim.water.speed[i] * sim.water.depth[i]; }
      const target = this.targets[m.outputId]; if (target != null && (this.stock[m.outputId] ?? 0) >= target) m.on = false;
      driveTrain(m, dt, amb);
      this.process(e, dt);
    }
    // コンベア上の物体を運ぶ（実時間）
    for (const c of this.machines().filter((e) => e.f.type === 'conveyor' && e.f.rpm > 30)) {
      const v = 0.5 * c.f.efficiency, dx = Math.sin(c.yaw), dz = -Math.cos(c.yaw);
      for (const it of E.list) {
        if (it.f || it.state !== 'free') continue;
        const rx = it.x - c.x, rz = it.z - c.z, along = rx * dx + rz * dz, across = -rx * dz + rz * dx;
        if (Math.abs(along) < 1.05 && Math.abs(across) < 0.35 && Math.abs(it.y - c.y) < 0.9) { it.vx = dx * v; it.vz = dz * v; it.sleep = false; it.x -= -dz * across * 0.1 * (realDt ?? 0.1); it.z -= dx * across * 0.1 * (realDt ?? 0.1); }
      }
    }
  }
  // 加工：入力ゾーンの物体を取り込み、処理時間（回転数に比例）後に出力
  process(e, dt) {
    const m = e.f, M = MACHINES[m.type], E = this.sim.entities;
    if (!M.time && m.type !== 'sorter') return;
    const out = (id, qty = 1) => { const ox = e.x + Math.sin(e.yaw) * 1.2, oz = e.z - Math.cos(e.yaw) * 1.2; if (m.type === 'packer' || !m.toWarehouse) E.spawn(id, ox, e.y + 0.6, oz, { qty }); this.produced[id] = (this.produced[id] ?? 0) + qty; m.outputId = id; };
    const input = () => E.list.find((it) => !it.f && it.state === 'free' && Math.hypot(it.x - (e.x - Math.sin(e.yaw) * 1.0), it.z - (e.z + Math.cos(e.yaw) * 1.0)) < 0.8);
    if (m.type === 'sorter') { const it = input(); if (it) { const match = m.filter ? ITEMS[it.item].cat === m.filter || it.item === m.filter : true; const side = match ? 1 : -1; it.x = e.x + Math.cos(e.yaw) * side * 1.1; it.z = e.z + Math.sin(e.yaw) * side * 1.1; it.vx = it.vz = 0; } return; }
    if (m.rpm < 30) return;
    if (!m.job) {
      if (m.type === 'auto_miner') m.job = { t: 0, kind: 'mine' };
      else if (m.type === 'auto_harvester') m.job = { t: 0, kind: 'harvest' };
      else { const it = input(); if (it && this.accepts(m.type, it)) { E.remove(it); m.job = { t: 0, item: it.item, qty: it.qty ?? 1, log: it.log }; } }
      if (!m.job) return;
    }
    m.job.t += dt * m.efficiency;
    if (m.job.t < M.time) return;
    const j = m.job; m.job = null;
    switch (m.type) {
      case 'sawmill': { const y = sawYield(j.log, m.product ?? 'plank'); if (y.count) out(y.id, y.count); out('firewood', 3); break; }
      case 'crusher': if (j.item === 'stone') { out('gravel', 2); out('sand', 1); } else if (ITEMS[j.item].metal) out(j.item, 1); break; // 鉱石は粉砕して選鉱
      case 'grain_mill': { const map = { crop_wheat: 'flour_wheat', crop_corn: 'cornmeal', crop_rice: 'rice_flour', crop_soybean: 'soy_flour' }; if (map[j.item]) out(map[j.item], Math.max(1, Math.floor(j.qty / 3))); break; }
      case 'packer': { const ox = e.x + Math.sin(e.yaw) * 1.2, oz = e.z - Math.cos(e.yaw) * 1.2; E.spawn('crate', ox, e.y + 0.6, oz, { contents: { item: j.item, qty: j.qty * 10 } }); this.produced.crate = (this.produced.crate ?? 0) + 1; m.outputId = 'crate'; break; }
      case 'auto_miner': { const r = this.sim.dig(e.x, e.z, 0.25); this.sim.removeItem(r.id, 1); out(r.id, 1); break; }
      case 'auto_harvester': { const F = this.sim.farm; for (const p of F.plots.values()) { if (Math.hypot(p.cx * 2 + 1 - e.x, p.cz * 2 + 1 - e.z) > 8 || !p.crop || p.crop.stage < 5) continue; const r = F.harvest(p); if (r.ok) { out(`crop_${r.crop}`, Math.max(1, Math.round(r.kg / ITEMS[`crop_${r.crop}`].mass))); out(`cseed_${r.crop}`, r.seeds); if (m.replant) F.plant(p, r.crop, r.seedTraits); } break; } break; }
    }
  }
  accepts(type, it) { return { sawmill: it.item === 'log' && it.log, crusher: ['stone', 'iron_ore', 'copper_ore'].includes(it.item), grain_mill: ['crop_wheat', 'crop_corn', 'crop_rice', 'crop_soybean'].includes(it.item), packer: !ITEMS[it.item].instance }[type] ?? false; }
  // 倉庫：近くの物体を自動で取り込み在庫管理
  absorb(w) { const E = this.sim.entities; for (const it of [...E.list]) if (!it.f && it.state === 'free' && !ITEMS[it.item].instance && Math.hypot(it.x - w.x, it.z - w.z) < 1.3) { (w.f.items ??= {})[it.item] = (w.f.items[it.item] ?? 0) + (it.qty ?? 1); E.remove(it); } }
  replacePart(m, part) { m.parts[part] = 0; if (part === 'bearing') m.lube = 1; }
  lubricate(m) { m.lube = 1; }
  toJSON() { return { rules: this.rules, targets: this.targets, produced: this.produced }; }
  load(o) { Object.assign(this, { rules: o.rules ?? [], targets: o.targets ?? {}, produced: o.produced ?? {} }); }
}
export function newMachine(type, drive = MACHINES[type].drive ?? 'motor_small') { return { machine: true, type, drive, on: true, rpm: 0, temp: 20, lube: 1, parts: { bearing: 0, gear: 0, belt: 0, shaft: 0 }, power: DRIVES[drive].kind === 'motor' ? 'machine' : undefined, fuel: DRIVES[drive].kind === 'engine' ? 5 : undefined }; }
void CROPS;
