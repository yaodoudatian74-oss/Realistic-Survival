// 第78章：乗り物（車両重量・重心・タイヤ摩擦・サスペンション・エンジン音・ギア・燃料・加速・ブレーキ・ハンドル・地形・泥や雪での滑り・積載・汚れ・修理・部品交換）
// 第79章：船（重量・浮力・水流・波・揺れ・風・積載量・速度・オール・帆・船外機・いかり・ロープ・船着き場）
import { SIZE, CELL, idx } from './world.js';
import { clamp } from '../core/rng.js';

const G = 9.81;
export const VEHICLE_TYPES = {
  pickup: { name: '軽トラック', mass: 850, L: 3.4, W: 1.48, wheelbase: 1.9, cgH: 0.6, Tmax: 90, rpmMax: 6000, gears: [3.6, 2.1, 1.4, 1.0, 0.8], final: 4.8, r: 0.28, fuelL: 34, lph: 6, cargoKg: 350, drive: 'rwd', tire: 'all' },
  van: { name: 'キャンピングバン', mass: 1900, L: 4.8, W: 1.8, wheelbase: 2.9, cgH: 0.8, Tmax: 300, rpmMax: 4500, gears: [4.0, 2.3, 1.5, 1.0, 0.8], final: 3.9, r: 0.33, fuelL: 65, lph: 9, cargoKg: 600, drive: 'rwd', tire: 'road', bed: true },
  tractor: { name: 'トラクター', mass: 2200, L: 3.5, W: 1.8, wheelbase: 2.0, cgH: 1.0, Tmax: 220, rpmMax: 2600, gears: [12, 7, 4.5, 2.8], final: 6, r: 0.6, fuelL: 60, lph: 5, cargoKg: 1500, drive: 'awd', tire: 'mud' },
  bicycle: { name: '自転車', mass: 13, L: 1.8, W: 0.6, wheelbase: 1.05, cgH: 1.0, Tmax: 35, rpmMax: 120, gears: [2.8, 2.2, 1.6, 1.2, 0.9], final: 1, r: 0.34, fuelL: 0, lph: 0, cargoKg: 20, drive: 'rwd', tire: 'road', human: true },
  hand_cart: { name: '手押し車', mass: 25, L: 1.5, W: 0.7, wheelbase: 0.8, cgH: 0.5, Tmax: 25, rpmMax: 60, gears: [3], final: 1, r: 0.3, fuelL: 0, lph: 0, cargoKg: 200, drive: 'rwd', tire: 'all', human: true },
  snowmobile: { name: 'スノーモービル', mass: 260, L: 3.0, W: 1.2, wheelbase: 1.6, cgH: 0.5, Tmax: 70, rpmMax: 8000, gears: [3.0], final: 4.5, r: 0.25, fuelL: 40, lph: 7, cargoKg: 120, drive: 'track', tire: 'snow' },
};
// タイヤと路面の摩擦係数
export const MU = { road: { soil: 0.65, mud: 0.25, sand: 0.35, gravel: 0.6, stone: 0.75, snow: 0.2, ice: 0.06, wood: 0.6 }, all: { soil: 0.65, mud: 0.38, sand: 0.42, gravel: 0.62, stone: 0.72, snow: 0.3, ice: 0.08, wood: 0.6 }, mud: { soil: 0.7, mud: 0.55, sand: 0.5, gravel: 0.6, stone: 0.6, snow: 0.35, ice: 0.08, wood: 0.55 }, snow: { soil: 0.55, mud: 0.4, sand: 0.4, gravel: 0.55, stone: 0.55, snow: 0.55, ice: 0.2, wood: 0.5 } };
const ROLL = { soil: 0.04, mud: 0.15, sand: 0.18, gravel: 0.03, stone: 0.015, snow: 0.08, ice: 0.01, wood: 0.015 };
export const BOAT_TYPES = {
  rowboat: { name: '手漕ぎボート', mass: 120, L: 3.6, B: 1.4, freeboard: 0.4, cargoKg: 250, drag: 60, prop: 'oars' },
  sailboat: { name: '小型帆船', mass: 350, L: 5, B: 1.9, freeboard: 0.5, cargoKg: 400, drag: 90, prop: 'sail', sailArea: 9 },
  canoe: { name: 'カヌー', mass: 30, L: 4.8, B: 0.85, freeboard: 0.3, cargoKg: 180, drag: 25, prop: 'oars' },
  raft: { name: 'いかだ', mass: 300, L: 4, B: 2.5, freeboard: 0.35, cargoKg: 600, drag: 140, prop: 'oars' },
  motorboat: { name: '船外機付きボート', mass: 280, L: 4.3, B: 1.7, freeboard: 0.5, cargoKg: 400, drag: 80, prop: 'motor', thrust: 900, lph: 3, fuelL: 20 },
};

export class VehicleSystem {
  constructor(sim) { this.sim = sim; this.list = []; this.nextId = 1; this.driving = null; }
  spawn(type, x, z, yaw = 0) {
    const boat = !!BOAT_TYPES[type], T = VEHICLE_TYPES[type] ?? BOAT_TYPES[type];
    const v = { id: this.nextId++, type, boat, x, z, y: this.sim.heightAt(x, z), yaw, vx: 0, vz: 0, v: 0, yawRate: 0, steer: 0, throttle: 0, brake: 0, gear: 1, rpm: 0, fuel: T.fuelL ?? 0, cargo: [], dirt: 0, pitch: 0, roll: 0, susp: [0, 0, 0, 0], parts: { tires: 0, brakes: 0, oil: 0, engine: 0 }, anchored: false, sail: 0, moored: null, odo: 0, tireType: T.tire ?? null, engineOn: false };
    this.list.push(v); return v;
  }
  cargoMass(v) { return v.cargo.reduce((s, c) => s + c.kg, 0); }
  surfaceAt(x, z) {
    const sim = this.sim, i = idx(clamp(Math.floor(x / CELL), 0, SIZE - 1), clamp(Math.floor(z / CELL), 0, SIZE - 1)), g = sim.groundInfo(x, z);
    if (sim.structure.floorUnder(x, z, sim.heightAt(x, z) + 0.5)) return 'wood';
    if (g.ice > 0.02) return 'ice'; if (g.snow > 0.05) return 'snow'; if (g.mud) return 'mud';
    return { 砂: 'sand', 砂利: 'gravel', 岩盤: 'stone' }[g.soil] ?? (sim.soil.compaction[i] > 0.6 ? 'gravel' : 'soil');
  }
  // 車両の動力学（二輪モデル＋前後荷重移動＋各輪サスペンション）
  stepCar(v, dt, input) {
    const T = VEHICLE_TYPES[v.type], sim = this.sim;
    const m = T.mass + this.cargoMass(v) + (this.driving === v ? 80 : 0);
    const surf = this.surfaceAt(v.x, v.z), mu = MU[v.tireType ?? T.tire][surf] * (1 - v.parts.tires * 0.4);
    const fwd = [Math.sin(v.yaw), -Math.cos(v.yaw)];
    const slope = (sim.heightAt(v.x + fwd[0], v.z + fwd[1]) - sim.heightAt(v.x - fwd[0], v.z - fwd[1])) / 2;
    v.throttle = input.throttle ?? 0; v.brake = input.brake ?? 0; v.steer += ((input.steer ?? 0) * 0.55 - v.steer) * Math.min(1, dt * 4);
    // 自動変速：回転数で上げ下げ
    const wheelRpm = Math.abs(v.v) / T.r * 60 / (2 * Math.PI);
    v.rpm = Math.max(v.engineOn ? 800 : 0, wheelRpm * T.gears[v.gear - 1] * T.final);
    if (input.auto !== false) { if (v.rpm > T.rpmMax * 0.8 && v.gear < T.gears.length) v.gear++; else if (v.rpm < T.rpmMax * 0.3 && v.gear > 1) v.gear--; }
    const on = v.engineOn && (T.human || v.fuel > 0); // 自転車・手押し車は人力（スタミナを使う）
    if (T.human && v.throttle > 0 && this.driving === v) this.sim.body.stamina = Math.max(0, this.sim.body.stamina - v.throttle * dt * 1.5);
    const Te = on ? T.Tmax * (1 - v.parts.engine * 0.3) * clamp(1 - ((v.rpm - T.rpmMax * 0.55) / (T.rpmMax * 0.6)) ** 2, 0.25, 1) * v.throttle : 0;
    let Fdrive = Te * T.gears[v.gear - 1] * T.final * 0.85 / T.r * (input.reverse ? -1 : 1);
    // 駆動輪の荷重（加速で後ろへ移動）と摩擦上限：超えると空転
    const driven = T.drive === 'awd' || T.drive === 'track' ? 1 : 0.5 + (v.lastAx ?? 0) * T.cgH / T.wheelbase / G;
    const Fmax = mu * m * G * clamp(driven, 0.2, 1) * (T.drive === 'track' ? 1.4 : 1);
    v.wheelspin = Math.abs(Fdrive) > Fmax; if (v.wheelspin) Fdrive = Math.sign(Fdrive) * Fmax;
    const Fbrake = v.brake * mu * m * G * (1 - v.parts.brakes * 0.5) * Math.sign(v.v);
    const Froll = ROLL[surf] * m * G * Math.sign(v.v), Faero = 0.5 * 1.2 * 0.38 * 2.2 * v.v * Math.abs(v.v), Fgrav = -m * G * slope / Math.sqrt(1 + slope * slope);
    const ax = (Fdrive - Fbrake - Froll - Faero + Fgrav) / m;
    const vPrev = v.v; v.v += ax * dt; if (Math.sign(v.v) !== Math.sign(vPrev) && Math.abs(Fdrive) < Math.abs(Froll + Fbrake)) v.v = 0;
    v.lastAx = ax;
    // 操舵：ヨーレート = v/L·tanδ。横加速度が摩擦を超えると曲がり切れずに滑る
    let yawRate = v.v / T.wheelbase * Math.tan(v.steer);
    const lat = Math.abs(v.v * yawRate); v.sliding = lat > mu * G;
    if (v.sliding) yawRate *= mu * G / lat;
    v.yaw += yawRate * dt;
    v.x = clamp(v.x + Math.sin(v.yaw) * v.v * dt, 2, SIZE * CELL - 2); v.z = clamp(v.z - Math.cos(v.yaw) * v.v * dt, 2, SIZE * CELL - 2);
    // サスペンション：4輪それぞれの地面高さに追従（ばね-ダンパー）、車体のピッチ・ロール
    const hw = T.W / 2, hl = T.wheelbase / 2, wheels = [[-hw, hl], [hw, hl], [-hw, -hl], [hw, -hl]].map(([sx, sz]) => sim.heightAt(v.x + Math.cos(v.yaw) * sx + Math.sin(v.yaw) * sz, v.z + Math.sin(v.yaw) * sx - Math.cos(v.yaw) * sz));
    wheels.forEach((h, k) => { v.susp[k] += ((h - (v.y - 0.1)) - v.susp[k]) * Math.min(1, dt * 12); });
    v.y += ((wheels.reduce((a, b) => a + b, 0) / 4 + 0.1) - v.y) * Math.min(1, dt * 10);
    v.pitch = Math.atan2((wheels[0] + wheels[1]) - (wheels[2] + wheels[3]), 2 * T.wheelbase) - ax * 0.004;
    v.roll = Math.atan2((wheels[0] + wheels[2]) - (wheels[1] + wheels[3]), 2 * T.W) + v.v * yawRate * 0.01;
    // 燃料・轍・汚れ・摩耗
    if (on) v.fuel = Math.max(0, v.fuel - T.lph * (0.25 + 0.75 * v.throttle) * dt / 3600);
    if (Math.abs(v.v) > 0.3) { const i = idx(clamp(Math.floor(v.x / CELL), 0, SIZE - 1), clamp(Math.floor(v.z / CELL), 0, SIZE - 1)); sim.soil.wheel(i, m / 4); if (surf === 'mud' || surf === 'sand') v.dirt = clamp(v.dirt + dt * 0.01, 0, 1); v.parts.tires = clamp(v.parts.tires + Math.abs(v.v) * dt / 4e6 * (v.wheelspin ? 10 : 1), 0, 1); v.parts.brakes = clamp(v.parts.brakes + v.brake * Math.abs(v.v) * dt / 2e5, 0, 1); v.parts.oil = clamp(v.parts.oil + (on ? dt / 3.6e6 : 0), 0, 1); v.odo += Math.abs(v.v) * dt; }
    if (on) v.parts.engine = clamp(v.parts.engine + (v.parts.oil > 0.8 ? dt / 1e6 : dt / 1e8), 0, 1);
    v.surface = surf; v.mu = mu;
  }
  // 船：浮力（喫水）・波・風・推進・水流・いかり・係留
  stepBoat(v, dt, input) {
    const B = BOAT_TYPES[v.type], sim = this.sim, w = sim.weather;
    const i = idx(clamp(Math.floor(v.x / CELL), 0, SIZE - 1), clamp(Math.floor(v.z / CELL), 0, SIZE - 1));
    const m = B.mass + this.cargoMass(v) + (this.driving === v ? 80 : 0);
    const waterplane = B.L * B.B * 0.7;
    v.draft = m / (1000 * waterplane);                 // 喫水 = 排水量 / (ρ·水線面積)
    // 定員・積載量を2割超えると、波で舷側から水が入って浸水する（木の船は沈まず漂う）
    v.swamped = v.draft > B.freeboard || this.cargoMass(v) > B.cargoKg * 1.2 * (1 - Math.min(0.3, w.windSpeed * 0.02));
    const depth = sim.water.depth[i], surfaceY = sim.world.height[i] + depth;
    v.aground = depth < v.draft + 0.05;
    const fwd = [Math.sin(v.yaw), -Math.cos(v.yaw)];
    let F = 0;
    if (!v.swamped && !v.aground) {
      if (B.prop === 'oars' || input.oars) F += (input.throttle ?? 0) * 160 - (input.brake ?? 0) * 120; // 人が漕ぐ力 約160N
      if (B.prop === 'motor' && v.fuel > 0 && v.engineOn) { F += B.thrust * (input.throttle ?? 0); v.fuel = Math.max(0, v.fuel - B.lph * (input.throttle ?? 0) * dt / 3600); v.rpm = 1000 + 4000 * (input.throttle ?? 0); }
      if (B.prop === 'sail' && v.sail > 0) { // 帆：見かけの風と帆の角度。真向かいには進めない
        const windAng = Math.atan2(Math.sin(w.windDir), Math.cos(w.windDir)), boatAng = Math.atan2(fwd[1], fwd[0]);
        const rel = Math.abs(((windAng - boatAng + Math.PI * 3) % (Math.PI * 2)) - Math.PI); // 0=追い風, π=向かい風
        const eff = rel > Math.PI * 0.78 ? 0 : Math.sin(Math.min(Math.PI / 2, (Math.PI - rel) * 0.9 + 0.2));
        F += 0.5 * 1.225 * B.sailArea * w.windSpeed ** 2 * 0.9 * eff * v.sail; v.heel = clamp(eff * w.windSpeed * 0.02 * v.sail, 0, 0.5);
      }
    }
    // 水流と風による漂流、いかりで保持
    const cur = [sim.water.flowX[i] * 6, sim.water.flowY[i] * 6];
    const drag = B.drag * (1 + v.draft * 3) * (v.swamped ? 4 : 1);
    v.v += (F - drag * v.v * Math.abs(v.v) - drag * 0.5 * v.v) / m * dt;
    if (v.anchored || v.moored) { v.v *= 0.8; cur[0] = cur[1] = 0; }
    v.yaw += (input.steer ?? 0) * 0.5 * dt * clamp(Math.abs(v.v) + (B.prop === 'oars' ? 0.5 : 0), 0, 1.5);
    let nx = v.x + (fwd[0] * v.v + cur[0] + Math.cos(w.windDir) * w.windSpeed * 0.01) * dt, nz = v.z + (fwd[1] * v.v + cur[1] + Math.sin(w.windDir) * w.windSpeed * 0.01) * dt;
    const ni = idx(clamp(Math.floor(nx / CELL), 0, SIZE - 1), clamp(Math.floor(nz / CELL), 0, SIZE - 1));
    if (sim.water.depth[ni] < v.draft) { nx = v.x; nz = v.z; v.v *= -0.2; } // 浅瀬で止まる
    v.x = nx; v.z = nz;
    // 波による上下動と揺れ（風速が強いほど大きい）
    const t = sim.time.t, amp = 0.02 + w.windSpeed * 0.012;
    v.y = surfaceY - v.draft + Math.sin(t * 1.3 + v.x * 0.3) * amp;
    v.pitch = Math.sin(t * 1.1 + v.z * 0.4) * amp * 0.8; v.roll = Math.sin(t * 0.9 + v.x * 0.2) * amp * 1.2 + (v.heel ?? 0);
  }
  enter(v) { this.driving = v; v.engineOn = !!(VEHICLE_TYPES[v.type] || BOAT_TYPES[v.type].prop === 'motor'); }
  exit() { const v = this.driving; this.driving = null; if (v) { v.throttle = 0; v.engineOn = false; } return v; }
  load(v, kg, name) { const T = VEHICLE_TYPES[v.type] ?? BOAT_TYPES[v.type]; if (this.cargoMass(v) + kg > T.cargoKg * (v.boat ? 1.6 : 1.3)) return { ok: false, reason: '積載量オーバー' }; v.cargo.push({ kg, name }); return { ok: true }; }
  repair(v, part) { v.parts[part] = 0; }
  wash(v) { v.dirt = 0; }
  step(dt, input = {}) {
    for (const v of this.list) {
      const inp = this.driving === v ? input : { throttle: 0, brake: v.boat ? 0 : 1, steer: 0 };
      if (v.boat) this.stepBoat(v, dt, inp); else this.stepCar(v, dt, inp);
    }
    if (this.driving) { const v = this.driving, p = this.sim.player; p.x = v.x; p.z = v.z; p.y = v.y + (v.boat ? 0.8 : 1.3); }
  }
  nearest(x, z, r = 3) { let b = null, bd = r; for (const v of this.list) { const d = Math.hypot(v.x - x, v.z - z); if (d < bd) { bd = d; b = v; } } return b; }
  toJSON() { return { list: this.list, nextId: this.nextId }; }
  loadState(o) { this.list = o.list ?? []; this.nextId = o.nextId ?? 1; }
}
