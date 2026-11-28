// 第76章：電力シミュレーション（発電量・消費電力・電圧降下・バッテリー・充放電・電線・配電盤・スイッチ・メーター・太陽光・風力・水力・発電機・自動電力管理）
import { SIZE, CELL, idx } from './world.js';
import { clamp } from '../core/rng.js';

export const V_NOM = 230, RHO_CU = 1.68e-8, WIRE_MM2 = 2.5;
// 機器の定格（W）と優先度（自動電力管理：数値が小さいほど先に止める）
export const DEVICES = {
  solar_panel: { role: 'gen', area: 1.6, eff: 0.2, rated: 330 }, wind_turbine: { role: 'gen', rotor: 3.2, cp: 0.35, rated: 1500, cutIn: 3, cutOut: 25 },
  water_wheel: { role: 'gen', head: 1.2, eff: 0.6, rated: 2000 }, generator: { role: 'gen', rated: 3000, fuelLph: 1.1 },
  battery: { role: 'store', wh: 5000, maxW: 2500, eff: 0.92 }, power_panel: { role: 'panel', breakerA: 32 },
  electric_lamp: { role: 'load', w: 60, prio: 3, light: 800 }, fridge: { role: 'load', w: 120, prio: 5 }, freezer: { role: 'load', w: 150, prio: 5 },
  washing_machine: { role: 'load', w: 500, prio: 1, water: 50 }, electric_stove: { role: 'load', w: 2000, prio: 2, heat: true }, heater: { role: 'load', w: 1500, prio: 1, heat: true },
  air_conditioner: { role: 'load', w: 900, prio: 1, cop: 3 }, water_pump: { role: 'load', w: 750, prio: 4 }, pump_large: { role: 'load', w: 1500, prio: 4 }, water_heater: { role: 'load', w: 2000, prio: 2 },
  charger: { role: 'load', w: 200, prio: 2 }, machine: { role: 'load', w: 0, prio: 2 },
  led_lamp: { role: 'load', w: 10, prio: 3, light: 800 }, solar_panel_poly: { role: 'gen', area: 1.6, eff: 0.17, rated: 280 }, battery_lead: { role: 'store', wh: 2400, maxW: 1200, eff: 0.8 },
  fan: { role: 'load', w: 40, prio: 1 }, dehumidifier: { role: 'load', w: 250, prio: 1 }, electric_kettle: { role: 'load', w: 1200, prio: 2, heat: true }, electric_oven: { role: 'load', w: 2000, prio: 2, heat: true },
};
export class PowerSystem {
  constructor(sim) { this.sim = sim; this.wires = []; this.meter = { genWh: 0, useWh: 0 }; this.grids = []; this.events = []; }
  devices() { return this.sim.entities.list.filter((e) => e.f?.power); }
  connect(a, b) {
    const len = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) * 1.15;
    if (len > 60) return { ok: false, reason: '60m以上は配線できません' };
    if (this.wires.some((w) => (w.a === a.id && w.b === b.id) || (w.a === b.id && w.b === a.id))) return { ok: false, reason: '既に配線済み' };
    this.wires.push({ a: a.id, b: b.id, len, mm2: this.nextMM2 ?? WIRE_MM2 }); return { ok: true, len };
  }
  disconnect(e) { this.wires = this.wires.filter((w) => w.a !== e.id && w.b !== e.id); }
  // 連結成分（ひとつの電力網）を求める
  components() {
    const ds = this.devices(), parent = new Map(ds.map((d) => [d.id, d.id]));
    const find = (x) => { while (parent.get(x) !== x) x = parent.get(x); return x; };
    for (const w of this.wires) if (parent.has(w.a) && parent.has(w.b)) parent.set(find(w.a), find(w.b));
    const groups = new Map(); for (const d of ds) { const r = find(d.id); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(d); }
    return [...groups.values()];
  }
  // 発電量（W）
  generation(e) {
    const sim = this.sim, f = e.f, D = DEVICES[f.power];
    const i = idx(clamp(Math.floor(e.x / CELL), 0, SIZE - 1), clamp(Math.floor(e.z / CELL), 0, SIZE - 1));
    switch (f.power) {
      case 'solar_panel_poly': case 'solar_panel': {
        const alt = sim.time.sunPosition().altitude; if (alt <= 0) return 0;
        const irr = 1000 * Math.sin(alt) * (1 - 0.75 * sim.weather.cloudCover) * (1 - sim.weather.precip * 0.5);
        const snow = (f.snow ?? 0) > 0.01 ? 0.05 : 1; // 雪が積もると発電しない
        return Math.min(D.rated, irr * D.area * D.eff * (1 - (f.dirt ?? 0) * 0.5) * snow * (sim.indoor.roomAt(e.x, e.z, e.y) ? 0.05 : 1));
      }
      case 'wind_turbine': {
        const v = sim.weather.localWind(i) * 1.3; // ハブ高さで風が強い
        if (v < D.cutIn || v > D.cutOut) return 0;
        const A = Math.PI * (D.rotor / 2) ** 2; f.rpm = v * 60 / (Math.PI * D.rotor) * 6;
        return Math.min(D.rated, 0.5 * 1.225 * A * v ** 3 * D.cp);
      }
      case 'water_wheel': {
        const Q = sim.water.speed[i] * sim.water.depth[i] * CELL; // 流量 m³/s
        f.rpm = sim.water.speed[i] * 20;
        return Math.min(D.rated, 1000 * 9.81 * Q * D.head * D.eff);
      }
      case 'generator': {
        if (!f.on || (f.fuel ?? 0) <= 0) return 0;
        return D.rated;
      }
    }
    return 0;
  }
  // 消費電力（W）：スイッチON・機器の状態で変化
  demand(e) {
    const f = e.f, D = DEVICES[f.power];
    if (D.role !== 'load' || !f.on) return 0;
    if (f.power === 'fridge' || f.power === 'freezer') return f.compressor ? D.w : 5; // サーモスタットで圧縮機が断続運転
    if (f.power === 'washing_machine') return f.cycle > 0 ? D.w : 2;
    if (f.power === 'water_heater') return f.heating ? D.w : 3;
    if (f.power === 'machine') return f.drawW ?? 0;
    if (f.power === 'charger') return f.charging ? D.w : 1;
    return D.w;
  }
  step(dt) {
    const h = dt / 3600;
    this.grids = [];
    for (const comp of this.components()) {
      const gens = comp.filter((e) => DEVICES[e.f.power].role === 'gen'), loads = comp.filter((e) => DEVICES[e.f.power].role === 'load'), bats = comp.filter((e) => DEVICES[e.f.power].role === 'store'), panel = comp.find((e) => e.f.power === 'power_panel');
      let gen = 0; for (const g of gens) { g.f.output = this.generation(g); gen += g.f.output; if (g.f.power === 'generator' && g.f.on) { g.f.fuel = Math.max(0, (g.f.fuel ?? 0) - DEVICES.generator.fuelLph * h * (0.3 + 0.7 * Math.min(1, g.f.output / DEVICES.generator.rated))); if (g.f.fuel <= 0) g.f.on = false; } }
      // 電線の抵抗による電圧降下：機器ごとに配線経路の長さで計算
      const wireLen = (e) => this.wires.filter((w) => w.a === e.id || w.b === e.id).reduce((s, w) => s + w.len * WIRE_MM2 / (w.mm2 ?? WIRE_MM2), 0); // 太い電線ほど抵抗が小さい（2.5mm²換算の長さ）
      let want = 0; for (const l of loads) { l.f.powered = false; want += this.demand(l); }
      // バッテリー：余剰で充電、不足で放電（最大出力・効率）
      let batAvail = 0; for (const b of bats) batAvail += Math.min(DEVICES[b.f.power].maxW, (b.f.wh ?? 0) / Math.max(h, 1e-6) * 0.999);
      let supply = gen + batAvail;
      // 自動電力管理：不足時は優先度の低い機器から止める
      const order = [...loads].sort((a, b) => DEVICES[b.f.power].prio - DEVICES[a.f.power].prio);
      let used = 0; const shed = [];
      for (const l of order) { const d = this.demand(l); if (d === 0) { l.f.powered = l.f.on; continue; } if (used + d <= supply + 1e-6) { used += d; l.f.powered = true; } else { l.f.powered = false; shed.push(l); } }
      // 配電盤のブレーカー：定格電流を超えると遮断
      const amps = used / V_NOM;
      if (panel && amps > DEVICES.power_panel.breakerA) { panel.f.tripped = true; for (const l of loads) l.f.powered = false; used = 0; this.events.push('ブレーカーが落ちました'); }
      if (panel?.f.tripped) { for (const l of loads) l.f.powered = false; used = 0; }
      for (const l of loads) { const I = this.demand(l) / V_NOM, R = RHO_CU * wireLen(l) * 2 / (WIRE_MM2 * 1e-6); l.f.voltage = l.f.powered ? V_NOM - I * R : 0; }
      const net = gen - used;
      for (const b of bats) {
        b.f.wh = b.f.wh ?? 0;
        const B = DEVICES[b.f.power];
        if (net > 0) b.f.wh = Math.min(B.wh, b.f.wh + Math.min(net / bats.length, B.maxW) * h * B.eff);
        else b.f.wh = Math.max(0, b.f.wh + net / bats.length * h / B.eff);
        b.f.soc = b.f.wh / B.wh;
      }
      this.meter.genWh += gen * h; this.meter.useWh += used * h;
      if (panel) Object.assign(panel.f, { genW: gen, useW: used, amps, soc: bats.length ? bats.reduce((s, b) => s + b.f.soc, 0) / bats.length : null, shed: shed.length });
      this.grids.push({ devices: comp.length, gen, used, shed: shed.length, soc: bats.length ? bats.reduce((s, b) => s + (b.f.soc ?? 0), 0) / bats.length : null });
    }
  }
  toJSON() { return { wires: this.wires, meter: this.meter }; }
  load(o) { this.wires = o.wires ?? []; this.meter = o.meter ?? this.meter; }
}
