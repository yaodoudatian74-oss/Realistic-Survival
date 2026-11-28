// 第60章：室内環境（室温・湿度・日当たり・換気・照明・断熱・暖房・冷房・結露・カーテン・家具・反響・屋外音・快適度）
import { PARTS, STORY, keyOf } from './structure.js';
import { MATERIALS } from './materials.js';
import { CELL, SIZE, idx } from './world.js';
import { clamp } from '../core/rng.js';
import { stovePower } from './furniture.js';

const AIR_RHO = 1.2, AIR_CP = 1005;
// 吸音率（500Hz）
const ABSORB = { wood_pine: 0.1, wood_oak: 0.1, stone: 0.02, brick: 0.03, glass: 0.03, fiber: 0.45, iron: 0.05, cloth: 0.5 };
const FURN_SABINE = { rug: 1.2, sofa: 2.0, bed: 2.5, shelf: 0.3, chair: 0.1, table: 0.2, drawers: 0.2, cupboard: 0.2, curtain_open: 0.5, curtain_closed: 1.6 };
// 飽和水蒸気量 g/m3
export const satVapor = (T) => 5.018 + 0.32321 * T + 8.1847e-3 * T * T + 3.1243e-4 * T * T * T;
export function dewPoint(vapor) { let lo = -40, hi = 50; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (satVapor(m) > vapor) hi = m; else lo = m; } return (lo + hi) / 2; }
// 熱貫流率 U = 1 / (Rsi + Rse + t/k + 断熱)
export function uValue(part) {
  const s = PARTS[part.type], m = MATERIALS[s.mat];
  let R = 0.17 + s.t / m.conductivity + (part.insulated ? 2.5 : 0) + (part.interior ? 0.1 : 0) + (part.exterior ? 0.1 : 0);
  if (s.mat === 'fiber') R = 0.17 + s.t / 0.05;
  return 1 / R;
}

export class IndoorSystem {
  constructor(sim) { this.sim = sim; this.rooms = []; this.state = new Map(); this.version = 0; }
  // 部屋の検出：床のあるセルを壁で囲まれた範囲で塗りつぶし、屋根（または上階の床）があれば部屋
  detect() {
    const S = this.sim.structure, P = S.parts;
    const built = (k) => { const p = P.get(k); return p && p.state === 'built' && !p.failed ? p : null; };
    const seen = new Set(), rooms = [];
    for (const p of P.values()) {
      if (p.kind !== 'floor' || p.state !== 'built') continue;
      const start = `${p.cx},${p.cz},${p.lv}`; if (seen.has(start)) continue;
      const q = [[p.cx, p.cz]], cells = [], lv = p.lv; let closed = true; seen.add(start);
      const walls = new Map();
      while (q.length) {
        const [cx, cz] = q.pop(); cells.push([cx, cz]);
        if (!built(`R:${cx},${cz},${lv}`) && !built(`L:${cx},${cz},${lv + 1}`)) closed = false;
        for (const [k, nx, nz] of [[`W:${cx},${cz},${lv},n`, cx, cz - 1], [`W:${cx},${cz + 1},${lv},n`, cx, cz + 1], [`W:${cx},${cz},${lv},w`, cx - 1, cz], [`W:${cx + 1},${cz},${lv},w`, cx + 1, cz]]) {
          const w = built(k);
          if (w) { walls.set(k, w); continue; }
          const nk = `${nx},${nz},${lv}`;
          if (!built(`L:${nx},${nz},${lv}`)) { closed = false; continue; }
          if (!seen.has(nk)) { seen.add(nk); q.push([nx, nz]); }
        }
        if (cells.length > 64) { closed = false; break; }
      }
      if (!closed) continue;
      const id = cells.map((c) => c.join(',')).sort().join('|') + '@' + lv;
      const interiorKeys = new Set();
      for (const [cx, cz] of cells) { interiorKeys.add(`L:${cx},${cz},${lv}`); interiorKeys.add(`R:${cx},${cz},${lv}`); for (const [vx, vz] of [[cx, cz], [cx + 1, cz], [cx, cz + 1], [cx + 1, cz + 1]]) interiorKeys.add(`P:${vx},${vz},${lv}`); }
      rooms.push({ id, lv, cells, walls: [...walls.values()], interiorKeys, y: p.y });
    }
    this.rooms = rooms;
    for (const r of rooms) if (!this.state.has(r.id)) this.state.set(r.id, { T: this.outdoorT(r), vapor: satVapor(this.outdoorT(r)) * this.sim.weather.humidity, condensation: 0 });
    this.version++;
    return rooms;
  }
  outdoorT(r) { const [cx, cz] = r.cells[0]; return this.sim.airT[idx(clamp(cx, 0, SIZE - 1), clamp(cz, 0, SIZE - 1))]; }
  roomAt(x, z, y) {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    return this.rooms.find((r) => y >= r.y - 0.5 && y < r.y + STORY + 0.5 && r.cells.some(([a, b]) => a === cx && b === cz)) ?? null;
  }
  furnitureIn(r) {
    const list = this.sim.entities?.list ?? [];
    return list.filter((e) => e.f && r.cells.some(([a, b]) => Math.floor(e.x / CELL) === a && Math.floor(e.z / CELL) === b) && Math.abs(e.y - r.y) < STORY);
  }
  // 部屋の物理量
  analyze(r) {
    const S = this.sim.structure, P = S.parts, w = this.sim.weather, sun = this.sim.time.sunPosition();
    const area = r.cells.length * CELL * CELL, V = area * STORY;
    const Tout = this.outdoorT(r);
    let UA = 0, glass = 0, glassOpen = 0, doorsOpen = 0, absorb = 0, massC = 0, tl = 0, tlArea = 0, leaky = 0, finished = 0, glassClean = 0;
    const furn = this.furnitureIn(r);
    const curtainCover = (wall) => furn.some((e) => e.f.kind === 'curtain' && !e.f.open && Math.hypot(e.x - S.centerOf(wall)[0], e.z - S.centerOf(wall)[2]) < 1.3);
    for (const wl of r.walls) {
      const s = PARTS[wl.type], A = CELL * STORY;
      const gA = s.glass ?? 0, dA = s.door ?? 0;
      UA += uValue(wl) * (A - gA) + (gA ? 5.8 * gA * (curtainCover(wl) ? 0.7 : 1) : 0);
      glass += gA * (curtainCover(wl) ? 0.1 : 1); glassClean += gA * (1 - wl.windowDirt * 0.7) * (curtainCover(wl) ? 0.1 : 1);
      if (wl.open) { if (s.door) doorsOpen++; else glassOpen++; }
      absorb += (A - gA) * (ABSORB[s.mat] ?? 0.05) + gA * 0.03;
      massC += S.partMass(wl) * 900 * 0.3;
      const mPer = S.partMass(wl) / A;
      const TL = wl.open ? 3 : Math.max(10, 20 * Math.log10(mPer * 500) - 47);
      tl += A * 10 ** (-TL / 10); tlArea += A;
      if (!wl.interior) leaky++; else finished++;
    }
    for (const [cx, cz] of r.cells) {
      const roof = P.get(`R:${cx},${cz},${r.lv}`) ?? P.get(`L:${cx},${cz},${r.lv + 1}`);
      const floor = P.get(`L:${cx},${cz},${r.lv}`);
      if (roof) { UA += uValue(roof) * CELL * CELL * (roof.kind === 'floor' ? 0.2 : 1); absorb += CELL * CELL * (ABSORB[PARTS[roof.type].mat] ?? 0.05); if (roof.durability < 0.5 || roof.wear > 0.7) leaky += 2; }
      if (floor) { UA += uValue(floor) * CELL * CELL * 0.5; absorb += CELL * CELL * (ABSORB[PARTS[floor.type].mat] ?? 0.05); massC += S.partMass(floor) * 1000 * 0.3; }
    }
    for (const e of furn) absorb += FURN_SABINE[e.f.kind === 'curtain' ? (e.f.open ? 'curtain_open' : 'curtain_closed') : e.f.kind] ?? 0;
    // 換気回数（回/h）：隙間（内装なし）＋開いた窓・ドア
    const fans = furn.filter((e) => e.f.power === 'fan' && e.f.on && e.f.powered).length;
    const ach = 0.3 + leaky * 0.25 + glassOpen * 4 + doorsOpen * 6 + fans * (glassOpen + doorsOpen > 0 ? 3 : 0.5); // 扇風機は窓を開けると換気が大きく増える
    const Hvent = AIR_RHO * AIR_CP * V * ach / 3600;
    // 熱の発生：ストーブ・ランプ・人・日射
    const stove = furn.filter((e) => ['stove', 'kitchen_stove', 'campfire', 'electric_stove', 'heater', 'air_conditioner'].includes(e.f.kind)).reduce((s, e) => s + stovePower({ ...e.f, kind: e.f.kind }), 0);
    const lamps = furn.filter((e) => (e.f.kind === 'lamp' && e.f.lit) || (['electric_lamp', 'led_lamp'].includes(e.f.power) && e.f.on && e.f.powered));
    const playerIn = this.roomAt(this.sim.player.x, this.sim.player.z, this.sim.player.y - 1.6) === r;
    const irr = Math.max(0, Math.sin(sun.altitude)) * 800 * (1 - w.cloudCover * 0.75);
    const solar = glassClean * irr * 0.5;
    const gains = stove + lamps.length * 60 + (playerIn ? 100 : 0) + solar;
    const H = UA + Hvent;
    const C = AIR_RHO * AIR_CP * V + massC;
    // 照度（lx）：昼光（窓面積比）＋ランプ（約700lm）
    const outLux = Math.max(0, Math.sin(sun.altitude)) * 100000 * (1 - w.cloudCover * 0.7);
    const lux = outLux * (glassClean / area) * 0.12 + (glassOpen + doorsOpen) * outLux * 0.01 + lamps.length * 700 * 0.6 / area;
    // 残響時間（Sabine）と屋外音の透過
    const RT60 = 0.161 * V / Math.max(1, absorb);
    const outdoorDb = Math.max(30 + w.windSpeed * 2, w.precip > 0.05 ? 45 + w.precip * 25 : 0, w.sandstorm ? 75 : 0, w.lightningFlash > 0 ? 90 : 0);
    const TLcomp = tlArea ? -10 * Math.log10(tl / tlArea) : 0;
    const noise = Math.max(20, outdoorDb - TLcomp);
    return { area, V, UA, Hvent, ach, gains, H, C, Tout, lux, RT60, noise, outdoorDb, glass, leaky, stove: stove > 0, cooling: stove < 0, lamps: lamps.length, finished, solar };
  }
  step(dt) {
    if (!this.rooms.length) return;
    const w = this.sim.weather;
    for (const r of this.rooms) {
      const a = this.analyze(r), st = this.state.get(r.id);
      // 室温：一次遅れ（厳密解）。Teq = Tout + 発熱/熱損失係数
      const Teq = a.Tout + a.gains / a.H;
      st.T = Teq + (st.T - Teq) * Math.exp(-dt * a.H / a.C);
      // 湿度：換気で外気に近づき、人の呼気・屋根の雨漏りで増える
      const vOut = satVapor(a.Tout) * w.humidity;
      const k = Math.min(1, a.ach * dt / 3600);
      st.vapor += (vOut - st.vapor) * k;
      if (this.roomAt(this.sim.player.x, this.sim.player.z, this.sim.player.y - 1.6) === r) st.vapor += 40 * dt / 3600 / a.V;
      if (w.precip > 0.05 && a.leaky > 4) st.vapor += w.precip * 20 * dt / 3600 / a.V * a.leaky;
      for (const d of this.furnitureIn(r)) if (d.f.power === 'dehumidifier' && d.f.on && d.f.powered) st.vapor = Math.max(satVapor(st.T) * 0.4, st.vapor - 400 * dt / 3600 / a.V); // 除湿機：約10L/日
      st.vapor = Math.min(st.vapor, satVapor(st.T));
      // 結露：窓ガラス内側の表面温度が露点を下回る
      const Ts = st.T - (st.T - a.Tout) * 5.8 / 8;
      const Td = dewPoint(st.vapor);
      st.condensation = clamp(st.condensation + (a.glass > 0 && Ts < Td ? (Td - Ts) * 0.02 : -0.05) * dt / 3600, 0, 1);
      Object.assign(st, { RH: st.vapor / satVapor(st.T), lux: a.lux, RT60: a.RT60, noise: a.noise, ach: a.ach, UA: a.UA, dew: Td, windowT: Ts, stove: a.stove, lamps: a.lamps, comfort: this.comfort(st, a) });
    }
  }
  comfort(st, a) {
    const day = this.sim.time.sunPosition().altitude > 0;
    return clamp(100 - Math.abs(st.T - 21) * 5 - Math.max(0, Math.abs(st.RH * 100 - 50) - 10) * 0.6 - (day ? Math.max(0, 150 - st.lux) * 0.08 : 0) - Math.max(0, st.noise - 40) * 0.6 - st.condensation * 10 - Math.max(0, st.RT60 - 1.2) * 10, 0, 100);
  }
  info(r) { return { ...this.state.get(r.id), area: r.cells.length * CELL * CELL }; }
  toJSON() { return { state: [...this.state] }; }
  load(o) { this.state = new Map(o.state ?? []); }
}
