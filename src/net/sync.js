// 第95章：同期データの作成と適用（差分同期・データ圧縮）。ホストが世界の正しい状態を持ち、参加者へ配る
import { serialize, deserialize } from '../save/save.js';

// 圧縮：ブラウザは CompressionStream、Node.js は zlib（どちらも deflate）
export async function compress(str) {
  if (typeof CompressionStream !== 'undefined') { const cs = new Blob([str]).stream().pipeThrough(new CompressionStream('deflate-raw')); return new Uint8Array(await new Response(cs).arrayBuffer()); }
  const z = await import('node:zlib'); return new Uint8Array(z.deflateRawSync(Buffer.from(str)));
}
export async function decompress(u8) {
  if (typeof DecompressionStream !== 'undefined') { const ds = new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate-raw')); return await new Response(ds).text(); }
  const z = await import('node:zlib'); return z.inflateRawSync(Buffer.from(u8)).toString();
}
export const toB64 = (u8) => { if (typeof Buffer !== 'undefined') return Buffer.from(u8).toString('base64url'); let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
export const fromB64 = (s) => { if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(s, 'base64url')); const b = atob(s.replace(/-/g, '+').replace(/_/g, '/')); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };

// 初回：世界全体のスナップショット（セーブ形式を圧縮）
export async function snapshot(sim) { return toB64(await compress(serialize(sim))); }
export async function loadSnapshot(b64) { return deserialize(await decompress(fromB64(b64))); }

// 差分：前回送信時から変わったチャンネルだけを送る（バージョン番号と変更セル）
export class DeltaTracker {
  constructor(sim) { this.sim = sim; this.sent = {}; }
  build(force = false) {
    const s = this.sim, d = { t: s.time.t, weather: { p: s.weather.pressure, h: s.weather.humidity, c: s.weather.cloudCover, wd: s.weather.windDir, ws: s.weather.windSpeed, pr: s.weather.precip } };
    const ver = (k, v) => { if (force || this.sent[k] !== v) { this.sent[k] = v; return true; } return false; };
    if (s.dirtyCells?.size) { d.terrain = []; for (const i of s.dirtyCells) d.terrain.push(i, Math.round(s.world.height[i] * 1000)); s.dirtyCells.clear(); }
    if (ver('structure', s.structure.version)) d.structure = s.structure.toJSON();
    if (ver('entities', s.entities.version + ':' + s.entities.list.length)) d.entities = s.entities.toJSON();
    else d.ent = s.entities.list.filter((e) => !e.sleep && e.state !== 'slot').map((e) => [e.id, +e.x.toFixed(2), +e.y.toFixed(2), +e.z.toFixed(2), +(e.yaw ?? 0).toFixed(2)]);
    if (ver('plants', s.plants.version)) d.plants = s.plants.plants.map((p) => [p.id, p.sp, +p.x.toFixed(1), +p.z.toFixed(1), p.stage, +p.h.toFixed(2), +p.d.toFixed(3), +p.leaf.toFixed(2), +p.flower.toFixed(2), +p.fruit.toFixed(2)]);
    if (ver('farm', s.farm.version) || this.tick % 10 === 0) d.farm = s.farm.toJSON();
    d.animals = s.animals.list.map((a) => [a.id, a.sp, +a.x.toFixed(1), +a.y.toFixed(2), +a.z.toFixed(1), +a.heading.toFixed(2), +a.speed.toFixed(2), a.state, Math.round(a.affection), a.age | 0]);
    d.vehicles = s.vehicles.list.map((v) => ({ id: v.id, type: v.type, x: v.x, y: v.y, z: v.z, yaw: v.yaw, v: v.v, pitch: v.pitch, roll: v.roll, sail: v.sail, dirt: v.dirt }));
    if (ver('wires', s.power.wires.length + ':' + s.plumbing.pipes.length)) { d.wires = s.power.wires; d.pipes = s.plumbing.pipes; }
    if (ver('ug', s.underground.version)) d.ug = s.underground.toJSON();
    this.tick = (this.tick ?? 0) + 1;
    return d;
  }
}
export function applyDelta(sim, d) {
  sim.time.t = d.t;
  Object.assign(sim.weather, { pressure: d.weather.p, humidity: d.weather.h, cloudCover: d.weather.c, windDir: d.weather.wd, windSpeed: d.weather.ws, precip: d.weather.pr });
  if (d.terrain) for (let k = 0; k < d.terrain.length; k += 2) sim.world.height[d.terrain[k]] = d.terrain[k + 1] / 1000;
  if (d.structure) { sim.structure.load(d.structure); sim.indoor.detect(); }
  if (d.entities) { const held = sim.entities.list.filter((e) => e.state === 'held'); sim.entities.load(d.entities); void held; }
  if (d.ent) for (const [id, x, y, z, yaw] of d.ent) { const e = sim.entities.byId(id); if (e) Object.assign(e, { x, y, z, yaw }); }
  if (d.plants) { sim.plants.plants = d.plants.map(([id, sp, x, z, stage, h, dd, leaf, flower, fruit]) => ({ id, sp, x, z, stage, h, d: dd, leaf, flower, fruit, age: 0, root: h * 0.4, vigor: 1, sap: 0, woodMoisture: 0.5, lean: 0, dormancy: 0 })); sim.plants.version++; sim.plants.rebuildCanopy(); }
  if (d.farm) sim.farm.load(d.farm);
  if (d.animals) { const byId = new Map(sim.animals.list.map((a) => [a.id, a])); sim.animals.list = d.animals.map(([id, sp, x, y, z, heading, speed, state, affection, age]) => { const a = byId.get(id) ?? { id, sp, anim: { breath: 0, blink: 1, ear: 0, tail: 0, gait: 0, pose: 'stand' }, personality: { bold: 0.5, social: 0.5, curious: 0.5 }, home: { x, z, r: 30 } }; return Object.assign(a, { x, y, z, heading, speed, state, affection, age }); }); }
  if (d.vehicles) { const byId = new Map(sim.vehicles.list.map((v) => [v.id, v])); sim.vehicles.list = d.vehicles.map((o) => Object.assign(byId.get(o.id) ?? sim.vehicles.spawn(o.type, o.x, o.z, o.yaw), o)); }
  if (d.wires) { sim.power.wires = d.wires; sim.plumbing.pipes = d.pipes; }
  if (d.ug) sim.underground.load(d.ug);
}
