// 第56章：アイテムの実体化（置く・持つ・棚・箱・積む・吊るす・ロープ固定・転がす・運ぶ・浮かぶ・衝突・汚れ・摩耗）
// 第80章：ロープのたるみと張力
import { ITEMS } from './items.js';
import { MATERIALS } from './materials.js';
import { SIZE, CELL, idx } from './world.js';
import { clamp } from '../core/rng.js';

const G = 9.81;

export class EntitySystem {
  constructor(sim) {
    this.sim = sim;
    this.list = [];
    this.ropes = [];
    this.nextId = 1;
    this.version = 0;
  }
  dims(e) { return e.dims ?? ITEMS[e.item].size; }
  mass(e) { return (e.mass ?? ITEMS[e.item].mass) * (e.qty ?? 1) * (1 + (e.moisture ?? 0) * (MATERIALS[ITEMS[e.item].material].absorb)); }
  material(e) { return e.material ?? ITEMS[e.item].material; }
  density(e) { const d = this.dims(e); const shapeF = ITEMS[e.item].shape === 'cyl' ? Math.PI / 4 : 1; return this.mass(e) / Math.max(1e-6, d[0] * d[1] * d[2] * shapeF * (e.qty ?? 1)); }
  halfHeight(e) { const d = this.dims(e); return (ITEMS[e.item].shape === 'cyl' ? Math.min(d[1], d[2]) : d[1]) / 2; }
  radius(e) { const d = this.dims(e); return Math.max(d[0], d[2], ITEMS[e.item].shape === 'cyl' ? d[1] : 0) / 2; }
  spawn(item, x, y, z, o = {}) {
    const e = { id: this.nextId++, item, qty: 1, x, y, z, vx: 0, vy: 0, vz: 0, yaw: 0, state: 'free', dirt: 0, wear: 0, moisture: 0, sleep: false, ...o };
    this.list.push(e); this.version++;
    return e;
  }
  remove(e) { this.list = this.list.filter((x) => x !== e); this.ropes = this.ropes.filter((r) => r.a !== e.id && r.b !== e.id); this.version++; }
  byId(id) { return this.list.find((e) => e.id === id); }
  nearest(x, z, maxD = 2.5, filter = () => true) {
    let best = null, bd = maxD * maxD;
    for (const e of this.list) { if (e.state === 'held' || !filter(e)) continue; const d = (e.x - x) ** 2 + (e.z - z) ** 2; if (d < bd) { bd = d; best = e; } }
    return best;
  }
  // 地面・建築物の床・他の物体の上面を合成した「支持面」の高さ
  supportHeight(e) {
    let h = this.sim.heightAt(e.x, e.z);
    const sh = this.sim.structure?.surfaceAt(e.x, e.z, e.y + 0.3);
    if (sh != null && sh > h) h = sh;
    for (const o of this.list) {
      if (o === e || o.state !== 'free') continue;
      const r = this.radius(o) * 0.9;
      if (Math.abs(o.x - e.x) < r && Math.abs(o.z - e.z) < r) { const top = o.y + this.halfHeight(o); if (top > h && top <= e.y + 0.05) h = top; } // 積み重ね
    }
    return h;
  }
  step(dt) {
    const sim = this.sim;
    for (const e of this.list) {
      if (e.state === 'held') { e.x = sim.player.x + Math.sin(sim.player.yaw) * 0.7; e.z = sim.player.z - Math.cos(sim.player.yaw) * 0.7; e.y = sim.player.y - 0.6; continue; }
      if (e.state === 'slot' || e.state === 'hung') continue;
      if (e.sleep && !this._wake) continue;
      const i = idx(clamp((e.x / CELL) | 0, 0, SIZE - 1), clamp((e.z / CELL) | 0, 0, SIZE - 1));
      const ground = this.supportHeight(e);
      const hh = this.halfHeight(e);
      const water = sim.water.depth[i], waterTop = sim.world.height[i] + water;
      const it = ITEMS[e.item], mat = MATERIALS[this.material(e)];
      // 浮力：水中の体積分の浮力。密度が水より小さい物は浮かんで流れに乗る
      let ay = -G;
      if (water > 0.05 && e.y - hh < waterTop) {
        const sub = clamp((waterTop - (e.y - hh)) / (2 * hh), 0, 1);
        ay += G * sub * 1000 / Math.max(50, this.density(e));
        e.vx += (sim.water.flowX[i] * 6 - e.vx) * Math.min(1, dt * 2);
        e.vz += (sim.water.flowY[i] * 6 - e.vz) * Math.min(1, dt * 2);
        e.vy *= 1 - Math.min(1, dt * 3); // 水の抵抗
        e.moisture = Math.min(1, (e.moisture ?? 0) + dt * 0.01 * mat.absorb);
        e.dirt = Math.max(0, e.dirt - dt * 0.01); // 水で汚れが落ちる
      }
      e.vy += ay * dt;
      e.x += e.vx * dt; e.y += e.vy * dt; e.z += e.vz * dt;
      e.x = clamp(e.x, 1, (SIZE - 2) * CELL); e.z = clamp(e.z, 1, (SIZE - 2) * CELL);
      if (e.y - hh <= ground) {
        e.y = ground + hh;
        if (e.vy < -2) { this.onImpact(e, -e.vy); }
        e.vy = 0;
        // 斜面：静止摩擦を超えると滑る／円柱・球は転がる
        const gx = (sim.heightAt(e.x + 0.5, e.z) - sim.heightAt(e.x - 0.5, e.z)), gz = (sim.heightAt(e.x, e.z + 0.5) - sim.heightAt(e.x, e.z - 0.5));
        const slope = Math.hypot(gx, gz), round = it.shape === 'cyl' || it.shape === 'sphere';
        const mu = round ? 0.02 : mat.friction;
        if (slope > mu && slope > 0.02) {
          const a = G * (slope - mu) / Math.sqrt(1 + slope * slope) * (round ? (it.shape === 'sphere' ? 5 / 7 : 2 / 3) : 1);
          e.vx -= gx / slope * a * dt; e.vz -= gz / slope * a * dt;
          if (round) e.roll = (e.roll ?? 0) + Math.hypot(e.vx, e.vz) * dt / Math.max(0.02, hh);
        }
        const fr = Math.exp(-dt * (round ? 0.6 : mat.friction * 8));
        e.vx *= fr; e.vz *= fr;
        if (Math.abs(e.vx) + Math.abs(e.vz) < 0.01 && water < 0.05) { e.vx = e.vz = 0; e.sleep = true; }
        e.dirt = Math.min(1, e.dirt + (sim.soil.isMud(i) ? dt * 0.002 : 0));
      } else e.sleep = false;
    }
    this.collide();
    this._wake = false;
  }
  // 物体同士の衝突（水平方向の押し合い。重い物ほど動きにくい）
  collide() {
    const L = this.list.filter((e) => e.state === 'free' && !e.f); // 家具は意図して配置されるため押し合わない（物は家具の上に載る）
    for (let a = 0; a < L.length; a++) for (let b = a + 1; b < L.length; b++) {
      const A = L[a], B = L[b];
      const dx = B.x - A.x, dz = B.z - A.z, r = this.radius(A) + this.radius(B);
      if (Math.abs(dx) > r || Math.abs(dz) > r || Math.abs(A.y - B.y) > this.halfHeight(A) + this.halfHeight(B) - 0.02) continue;
      const d = Math.hypot(dx, dz) || 1e-3;
      if (d >= r) continue;
      const pen = r - d, mA = this.mass(A), mB = this.mass(B), wA = mB / (mA + mB), wB = mA / (mA + mB);
      A.x -= dx / d * pen * wA; A.z -= dz / d * pen * wA; B.x += dx / d * pen * wB; B.z += dz / d * pen * wB;
      A.sleep = B.sleep = false;
    }
  }
  onImpact(e, speed) { (this.impacts ??= []).push({ x: e.x, y: e.y, z: e.z, material: this.material(e), mass: this.mass(e), speed }); if (this.impacts.length > 20) this.impacts.shift(); e.wear = Math.min(1, e.wear + speed * 0.002 / Math.max(0.1, MATERIALS[this.material(e)].durability)); }
  wake() { this._wake = true; for (const e of this.list) e.sleep = false; }

  // ---- プレイヤー操作 ----
  // 持ち上げ：一人で持てるのは約40kgまで（それ以上は転がす・押す・製材して小さくする）
  canLift(e) { return this.mass(e) <= 40; }
  pickUp(e) {
    if (!this.canLift(e)) return { ok: false, reason: `${this.mass(e).toFixed(0)}kgは重すぎて持ち上げられません（押す・転がす・製材で小さくする）` };
    const held = this.held(); if (held) this.drop(held);
    if (e.slot) this.sim.furniture?.unslot(e);
    e.state = 'held'; e.sleep = false; this.version++;
    return { ok: true };
  }
  held() { return this.list.find((e) => e.state === 'held'); }
  heldMass() { const h = this.held(); return h ? this.mass(h) : 0; }
  drop(e, place = false) {
    e.state = 'free'; e.vx = e.vy = e.vz = 0; e.sleep = false;
    if (place) { e.x = this.sim.player.x + Math.sin(this.sim.player.yaw) * 1.1; e.z = this.sim.player.z - Math.cos(this.sim.player.yaw) * 1.1; e.y = this.supportHeight(e) + this.halfHeight(e) + 0.02; }
    this.version++;
  }
  // 押す：力 300N を加える。軽い物・丸い物ほどよく動く
  push(e, dirYaw, force = 300) {
    const m = this.mass(e), it = ITEMS[e.item];
    const mu = it.shape === 'cyl' || it.shape === 'sphere' ? 0.05 : MATERIALS[this.material(e)].friction;
    const net = force - mu * m * G;
    if (net <= 0) return { ok: false, reason: `摩擦（${(mu * m * G).toFixed(0)}N）に負けて動きません` };
    const v = Math.min(3, net / m * 0.5);
    e.vx += Math.sin(dirYaw) * v; e.vz -= Math.cos(dirYaw) * v; e.sleep = false;
    return { ok: true, v };
  }
  // 吊るす・固定：ロープで2点を結ぶ（a=物体ID または アンカー座標）
  tie(e, anchor, ropeLength) {
    const rope = { id: this.nextId++, a: e.id, anchor, length: ropeLength };
    this.ropes.push(rope);
    e.state = 'hung'; e.vx = e.vy = e.vz = 0;
    const span = Math.hypot(anchor.x - e.x, anchor.z - e.z);
    const drop = Math.sqrt(Math.max(0, ropeLength ** 2 - span ** 2));
    e.y = anchor.y - drop - this.halfHeight(e);
    this.version++;
    return { rope, tension: this.ropeTension(rope) };
  }
  untie(rope) { const e = this.byId(rope.a); this.ropes = this.ropes.filter((r) => r !== rope); if (e) { e.state = 'free'; e.sleep = false; } this.version++; }
  // ロープの張力：吊り下げ角から T = mg / (2 sinθ)（片側支持は mg / sinθ）
  ropeTension(rope) {
    const e = this.byId(rope.a); if (!e) return 0;
    const span = Math.hypot(rope.anchor.x - e.x, rope.anchor.z - e.z);
    const sinT = clamp(Math.sqrt(Math.max(1e-4, 1 - (span / rope.length) ** 2)), 0.05, 1);
    return this.mass(e) * G / sinT;
  }
  // たるみ（2点間に張ったロープの中央の垂れ下がり：放物線近似 s = sqrt(3 L (L-D) / 8)）
  static sag(length, distance) { return length <= distance ? 0 : Math.sqrt(3 * length * (length - distance) / 8); }
  clean(e) { e.dirt = 0; }
  toJSON() { return { list: this.list.map((e) => ({ ...e, sleep: false })), ropes: this.ropes, nextId: this.nextId }; }
  load(o) { this.list = o.list; this.ropes = o.ropes; this.nextId = o.nextId; this.version++; }
}
