// 第77章：水道シミュレーション（水源・井戸・ポンプ・水圧・流量・貯水量・水道管・蛇口・バルブ・排水・ろ過・給湯器・水温・自動散水・水位センサー）
import { SIZE, CELL, idx } from './world.js';
import { clamp } from '../core/rng.js';

const RHO = 1000, G = 9.81;
export const FIXTURES = {
  well: { role: 'source', name: '井戸' }, river_intake: { role: 'source', name: '取水口' }, water_tank: { role: 'tank', liters: 1000 }, water_tank_large: { role: 'tank', liters: 3000 }, pump_large: { role: 'pump', w: 1500, eff: 0.55 }, rain_barrel: { role: 'tank', liters: 200 },
  hand_pump: { role: 'pump', manual: true }, water_pump: { role: 'pump', w: 750, eff: 0.5 },
  sink: { role: 'tap', flowLpm: 8 }, shower: { role: 'tap', flowLpm: 10, hot: true }, bathtub: { role: 'tap', flowLpm: 15, hot: true, liters: 200 }, sprinkler: { role: 'tap', flowLpm: 6, radius: 6 },
  trough: { role: 'tap', flowLpm: 10 }, washing_machine: { role: 'tap', flowLpm: 8 }, water_filter: { role: 'filter' }, water_heater: { role: 'heater', liters: 100, w: 2000 }, drain: { role: 'drain' },
};
export class PlumbingSystem {
  constructor(sim) { this.sim = sim; this.pipes = []; this.grids = []; }
  fixtures() { return this.sim.entities.list.filter((e) => e.f?.water || (e.f && FIXTURES[e.f.kind] && ['barrel', 'trough', 'washing_machine'].includes(e.f.kind))); }
  role(e) { return FIXTURES[e.f.water ?? (e.f.kind === 'barrel' ? 'rain_barrel' : e.f.kind)]?.role; }
  type(e) { return e.f.water ?? (e.f.kind === 'barrel' ? 'rain_barrel' : e.f.kind); }
  connect(a, b) { const len = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) * 1.1; if (len > 50) return { ok: false, reason: '50m以上は配管できません' }; this.pipes.push({ a: a.id, b: b.id, len, valve: true, dia: this.nextDia ?? 20 }); return { ok: true, len }; }
  components() {
    const ds = this.fixtures(), parent = new Map(ds.map((d) => [d.id, d.id]));
    const find = (x) => { while (parent.get(x) !== x) x = parent.get(x); return x; };
    for (const p of this.pipes) if (p.valve && parent.has(p.a) && parent.has(p.b)) parent.set(find(p.a), find(p.b));
    const g = new Map(); for (const d of ds) { const r = find(d.id); if (!g.has(r)) g.set(r, []); g.get(r).push(d); } return [...g.values()];
  }
  // 井戸の水位：地下水面までの深さ（第85章の地下水脈）
  wellDepth(e) { const i = idx(clamp(Math.floor(e.x / CELL), 0, SIZE - 1), clamp(Math.floor(e.z / CELL), 0, SIZE - 1)); return this.sim.world.groundwater[i] * (1 - this.sim.soil.moisture[i] * 0.3); }
  liters(e) { return e.f.liters ?? 0; }
  // 水圧（Pa）：タンクの水面と蛇口の高さの差＋ポンプの揚程
  pressureAt(e, comp) {
    let head = 0;
    for (const t of comp) if (this.role(t) === 'tank' && t.f.liters > 1) head = Math.max(head, t.y + (FIXTURES[this.type(t)].liters > 500 ? 1.5 : 0.5) * t.f.liters / FIXTURES[this.type(t)].liters - e.y);
    const pump = comp.find((p) => ['water_pump', 'pump_large'].includes(this.type(p)) && p.f.powered);
    if (pump) head = Math.max(head, this.type(pump) === 'pump_large' ? 40 : 25); // 電動ポンプ：約2.5bar
    const lenLoss = this.pipes.filter((p) => p.a === e.id || p.b === e.id).reduce((s, p) => s + p.len * Math.pow(20 / (p.dia ?? 20), 4.87), 0) * 0.02; // ヘーゼン・ウィリアムズ式：損失は管径の4.87乗に反比例
    return Math.max(0, head - lenLoss) * RHO * G;
  }
  step(dt) {
    const sim = this.sim, min = dt / 60;
    this.grids = [];
    for (const comp of this.components()) {
      const tanks = comp.filter((e) => this.role(e) === 'tank');
      const sources = comp.filter((e) => this.role(e) === 'source');
      const pump = comp.find((e) => ['water_pump', 'pump_large'].includes(this.type(e)));
      const filter = comp.some((e) => this.type(e) === 'water_filter');
      // ポンプ：電力で揚水 Q = P·η / (ρ g H)
      if (pump) {
        pump.f.on = pump.f.on ?? true;
        const src = sources[0];
        if (src && pump.f.powered) {
          const H = (this.type(src) === 'well' ? this.wellDepth(src) : 0.5) + Math.max(0, ...tanks.map((t) => t.y - src.y), 0) + 2;
          const PF = FIXTURES[this.type(pump)]; let q = PF.w * PF.eff / (RHO * G * H) * 1000 * 60 * min; // L
          if (this.type(src) === 'river_intake') { const i = idx(clamp(Math.floor(src.x / CELL), 0, SIZE - 1), clamp(Math.floor(src.z / CELL), 0, SIZE - 1)); const avail = sim.water.depth[i] * CELL * CELL * 1000 * 0.5; q = Math.min(q, avail); sim.water.depth[i] -= q / 1000 / (CELL * CELL); src.f.turbidity = sim.water.turbidity[i]; }
          for (const t of tanks) { const space = FIXTURES[this.type(t)].liters - t.f.liters; const add = Math.min(space, q / Math.max(1, tanks.length)); t.f.liters += add; t.f.turbidity = filter ? 0 : (src.f.turbidity ?? 0); t.f.waterT = t.f.waterT ?? 12; }
          pump.f.lph = q / Math.max(min, 1e-6) * 60;
        }
        // 水位センサーによる自動停止：満水でOFF、2割でON
        const full = tanks.length && tanks.every((t) => t.f.liters > FIXTURES[this.type(t)].liters * 0.95), low = tanks.some((t) => t.f.liters < FIXTURES[this.type(t)].liters * 0.2);
        if (pump.f.auto !== false) { if (full) pump.f.on = false; else if (low) pump.f.on = true; }
      }
      // 給湯器：電力でタンク内の水を加熱（比熱4186 J/kg·K）
      for (const hw of comp.filter((e) => this.type(e) === 'water_heater')) {
        hw.f.waterT = hw.f.waterT ?? 12; hw.f.heating = hw.f.on && hw.f.waterT < (hw.f.setT ?? 55);
        if (hw.f.heating && hw.f.powered) hw.f.waterT += FIXTURES.water_heater.w * dt / (FIXTURES.water_heater.liters * 4186);
        hw.f.waterT -= (hw.f.waterT - 15) * dt / (3600 * 24);
      }
      // 蛇口・散水：開いている分だけ水圧に応じて流れる Q ∝ √p
      let drawn = 0;
      for (const tap of comp.filter((e) => this.role(e) === 'tap')) {
        const fx = FIXTURES[this.type(tap)];
        const open = tap.f.open ?? (tap.f.sprinkle ? 1 : 0);
        if (!open && this.type(tap) !== 'trough') { tap.f.flow = 0; continue; }
        const p = this.pressureAt(tap, comp); const bar = p / 1e5;
        let want = (this.type(tap) === 'trough' ? Math.max(0, 200 - (tap.f.liters ?? 0)) / Math.max(min, 1e-6) : fx.flowLpm * open * clamp(Math.sqrt(bar / 1.5), 0, 1.2)) * min;
        const store = tanks.reduce((s, t) => s + t.f.liters, 0);
        want = Math.min(want, store);
        for (const t of tanks) { const take = Math.min(t.f.liters, want * t.f.liters / Math.max(1, store)); t.f.liters -= take; }
        tap.f.flow = want / Math.max(min, 1e-6); tap.f.bar = bar; drawn += want;
        tap.f.turbidity = tanks[0]?.f.turbidity ?? 0;
        if (this.type(tap) === 'trough') tap.f.liters = Math.min(200, (tap.f.liters ?? 0) + want);
        else if (this.type(tap) === 'sprinkler') { // 自動散水：半径内の畑と土壌へ
          const r = FIXTURES.sprinkler.radius;
          for (const pl of sim.farm.plots.values()) if (Math.hypot(pl.cx * CELL + 1 - tap.x, pl.cz * CELL + 1 - tap.z) < r) sim.farm.water(pl, want / Math.max(1, sim.farm.plots.size));
        } else { const i = idx(clamp(Math.floor(tap.x / CELL), 0, SIZE - 1), clamp(Math.floor(tap.z / CELL), 0, SIZE - 1)); sim.water.depth[i] += want / 1000 / (CELL * CELL) * (comp.some((e) => this.type(e) === 'drain') ? 0 : 1); } // 排水口がなければ地面へ
      }
      this.grids.push({ fixtures: comp.length, stored: tanks.reduce((s, t) => s + t.f.liters, 0), drawn });
    }
    // 雨水タンクへの集水
    for (const t of this.sim.entities.list.filter((e) => e.f?.water === 'water_tank')) if (!sim.indoor.roomAt(t.x, t.z, t.y) && sim.weather.precip > 0.02) t.f.liters = Math.min(FIXTURES.water_tank.liters, t.f.liters + sim.weather.precip * 20 * dt / 3600 * 2);
  }
  manualPump(e) { // 手押しポンプ：1回で約10L汲み上げる（深さ7mまで）
    const src = e; if (this.wellDepth(src) > 7) return { ok: false, reason: `地下水が深すぎます（${this.wellDepth(src).toFixed(1)}m）。電動ポンプが必要です` };
    const comp = this.components().find((c) => c.includes(e)) ?? [e];
    const tank = comp.find((t) => this.role(t) === 'tank');
    if (tank) tank.f.liters = Math.min(FIXTURES[this.type(tank)].liters, tank.f.liters + 10);
    return { ok: true, liters: 10, toTank: !!tank };
  }
  toJSON() { return { pipes: this.pipes }; }
  load(o) { this.pipes = o.pipes ?? []; }
}
