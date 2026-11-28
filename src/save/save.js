// 第96章：セーブの超強化（差分セーブ・圧縮・世代別バックアップ・破損検出・復元・書き出し/読み込み）
// 第84章：環境の永続変化（地形・水・土壌・植物・丸太・切り株・時間・天候を保存）
import { Simulation } from '../sim/simulation.js';
import { GameTime } from '../sim/time.js';
import { Body } from '../sim/body.js';
import { ITEMS, itemByName } from '../sim/items.js';
import { Wardrobe } from '../sim/clothing.js';

export const SAVE_VERSION = 2;
const COMPAT = [1, 2];
export const GENERATIONS = 5;
export const AUTOSAVE_INTERVAL_MS = 60_000;

export function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}
function b64(u8) {
  if (typeof Buffer !== 'undefined') return Buffer.from(u8).toString('base64');
  let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
function unb64(s) {
  if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(s, 'base64'));
  const bin = atob(s), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return u8;
}
// 量子化して容量削減（水分 0..1 → 0..65535 など）
function quant(arr, scale) { const o = new Uint16Array(arr.length); for (let i = 0; i < arr.length; i++) o[i] = Math.max(0, Math.min(65535, Math.round(arr[i] * scale))); return b64(new Uint8Array(o.buffer)); }
function dequant(s, scale, out) { const u = unb64(s); const a = new Uint16Array(u.buffer, u.byteOffset, u.byteLength / 2); for (let i = 0; i < a.length; i++) out[i] = a[i] / scale; }

export function serialize(sim, meta = {}) {
  const w = sim.world;
  // 差分：生成直後の地形から変化したセルだけを保存
  const diff = [];
  for (let i = 0; i < w.height.length; i++) if (Math.abs(w.height[i] - w.baseHeight[i]) > 1e-4) diff.push(i, Math.round((w.height[i] - w.baseHeight[i]) * 1000));
  const data = {
    version: SAVE_VERSION, savedAt: Date.now(), seed: sim.seed, meta,
    settings: sim.settings, time: sim.time.toJSON(), body: sim.body.toJSON(), player: sim.player, inventory: sim.inventory, changes: sim.changes,
    terrainDiff: diff,
    water: { depth: quant(sim.water.depth, 1000), ice: quant(sim.water.ice, 10000), turb: quant(sim.water.turbidity, 1000), temp: quant(sim.water.temp.map((t) => t + 50), 100), drained: sim.water.drained, structures: [...sim.water.structures] },
    soil: { moisture: quant(sim.soil.moisture, 60000), temp: quant(sim.soil.temp.map((t) => t + 60), 400), compaction: quant(sim.soil.compaction, 60000), footprint: quant(sim.soil.footprint, 60000), nutrient: quant(sim.soil.nutrient, 60000) },
    weather: { pressure: sim.weather.pressure, humidity: sim.weather.humidity, cloudCover: sim.weather.cloudCover, windDir: sim.weather.windDir, windSpeed: sim.weather.windSpeed, precip: sim.weather.precip, sinceRain: sim.weather.sinceRain, events: sim.weather.events, snowSWE: quant(sim.weather.snowSWE, 10000), snowDensity: quant(sim.weather.snowDensity, 100) },
    entities: sim.entities.toJSON(), structure: sim.structure.toJSON(), indoor: sim.indoor.toJSON(),
    netPlayers: sim.netPlayers ?? null, // 第96章：マルチプレイ保存（参加者の位置・所持品・身体）
    wardrobe: sim.wardrobe.toJSON(), power: sim.power.toJSON(), plumbing: sim.plumbing.toJSON(), factory: sim.factory.toJSON(), vehicles: sim.vehicles.toJSON(), underground: sim.underground.toJSON(), farm: sim.farm.toJSON(), animals: sim.animals.toJSON(), fishing: sim.fishing.toJSON(),
    plants: { list: sim.plants.plants.filter((p) => !p.dead).map((p) => [p.id, p.sp, +p.x.toFixed(2), +p.z.toFixed(2), +p.age.toFixed(2), p.stage, +p.h.toFixed(3), +p.d.toFixed(4), +p.root.toFixed(3), +p.leaf.toFixed(3), +p.vigor.toFixed(3), +p.flower.toFixed(2), +p.fruit.toFixed(2), +p.dormancy.toFixed(1)]), logs: sim.plants.logs, stumps: sim.plants.stumps, nextId: sim.plants.nextId, felled: sim.plants.felledCount },
  };
  const json = JSON.stringify(data);
  return JSON.stringify({ checksum: fnv1a(json), payload: json });
}

export function verify(text) {
  try {
    const o = JSON.parse(text);
    if (typeof o.payload !== 'string' || fnv1a(o.payload) !== o.checksum) return null;
    const d = JSON.parse(o.payload);
    if (!COMPAT.includes(d.version)) return null;
    return d;
  } catch { return null; }
}

export function deserialize(text, { applyOfflineTime = false } = {}) {
  const d = verify(text);
  if (!d) throw new Error('セーブデータが破損しています');
  const sim = new Simulation({ seed: d.seed, settings: d.settings, populate: false });
  const w = sim.world;
  w.height.set(w.baseHeight);
  for (let k = 0; k < d.terrainDiff.length; k += 2) w.height[d.terrainDiff[k]] = w.baseHeight[d.terrainDiff[k]] + d.terrainDiff[k + 1] / 1000;
  sim.time = GameTime.fromJSON(d.time);
  sim.plants.yearLength = sim.time.yearLength;
  sim.body = Body.fromJSON(d.body);
  sim.player = d.player; sim.changes = d.changes;
  sim.inventory = {};
  for (const [k, st] of Object.entries(d.inventory)) { // v1（名前キー）→ v2（アイテムID）へ移行
    if (ITEMS[k]) sim.inventory[k] = st;
    else { const it = itemByName(k) ?? itemByName(k.replace('丸太:', '')); if (it) sim.inventory[it.id] = { count: st.count }; }
  }
  if (d.entities) sim.entities.load(d.entities);
  if (d.structure) sim.structure.load(d.structure);
  if (d.indoor) sim.indoor.load(d.indoor);
  if (d.farm) sim.farm.load(d.farm);
  if (d.wardrobe) sim.wardrobe = Wardrobe.fromJSON(d.wardrobe);
  sim.netPlayers = d.netPlayers ?? null;
  if (d.power) sim.power.load(d.power);
  if (d.plumbing) sim.plumbing.load(d.plumbing);
  if (d.factory) sim.factory.load(d.factory);
  if (d.vehicles) sim.vehicles.loadState(d.vehicles);
  if (d.underground) sim.underground.load(d.underground);
  if (d.animals) sim.animals.load(d.animals);
  if (d.fishing) sim.fishing.load(d.fishing);
  sim.indoor.detect(); sim._indoorVersion = sim.structure.version;
  dequant(d.water.depth, 1000, sim.water.depth);
  dequant(d.water.ice, 10000, sim.water.ice); dequant(d.water.turb, 1000, sim.water.turbidity);
  dequant(d.water.temp, 100, sim.water.temp); sim.water.temp.forEach((t, i) => { sim.water.temp[i] = t - 50; });
  sim.water.drained = d.water.drained; sim.water.structures = new Map(d.water.structures);
  dequant(d.soil.moisture, 60000, sim.soil.moisture); dequant(d.soil.temp, 400, sim.soil.temp); sim.soil.temp.forEach((t, i) => { sim.soil.temp[i] = t - 60; });
  dequant(d.soil.compaction, 60000, sim.soil.compaction); dequant(d.soil.footprint, 60000, sim.soil.footprint); dequant(d.soil.nutrient, 60000, sim.soil.nutrient);
  const wt = d.weather; Object.assign(sim.weather, { pressure: wt.pressure, humidity: wt.humidity, cloudCover: wt.cloudCover, windDir: wt.windDir, windSpeed: wt.windSpeed, precip: wt.precip, sinceRain: wt.sinceRain, events: wt.events });
  dequant(wt.snowSWE, 10000, sim.weather.snowSWE); dequant(wt.snowDensity, 100, sim.weather.snowDensity);
  sim.plants.plants = d.plants.list.map(([id, sp, x, z, age, stage, h, dd, root, leaf, vigor, flower, fruit, dormancy]) => ({ id, sp, x, z, age, stage, h, d: dd, root, leaf, vigor, sap: 0, flower, fruit, woodMoisture: 0.5, lean: 0, dormancy }));
  sim.plants.logs = d.plants.logs; sim.plants.stumps = d.plants.stumps; sim.plants.nextId = d.plants.nextId; sim.plants.felledCount = d.plants.felled;
  sim.plants.rebuildCanopy(); sim.refreshAirTemp(); sim.recalcWeight();
  if (applyOfflineTime && sim.settings.timeFlow) {
    const realElapsed = (Date.now() - d.savedAt) / 1000;
    sim.catchUp(realElapsed * sim.settings.timeScale);
  }
  return sim;
}

// ストレージは {get(key), set(key,val), remove(key), keys()} の非同期インターフェース
export class SaveManager {
  constructor(storage, slot = 'world1') { this.storage = storage; this.slot = slot; }
  key(gen) { return `wsg:${this.slot}:gen${gen}`; }
  async save(sim, meta) {
    const text = serialize(sim, meta);
    // 世代を1つずつずらす（gen0 が最新）
    for (let g = GENERATIONS - 1; g > 0; g--) {
      const prev = await this.storage.get(this.key(g - 1));
      if (prev != null) await this.storage.set(this.key(g), prev);
    }
    await this.storage.set(this.key(0), text);
    return text.length;
  }
  // 破損していれば古い世代から自動復元
  async load(opts) {
    for (let g = 0; g < GENERATIONS; g++) {
      const t = await this.storage.get(this.key(g));
      if (t == null) continue;
      if (verify(t)) return { sim: deserialize(t, opts), generation: g };
    }
    return null;
  }
  async listGenerations() {
    const out = [];
    for (let g = 0; g < GENERATIONS; g++) {
      const t = await this.storage.get(this.key(g));
      if (t == null) continue;
      const d = verify(t);
      out.push({ generation: g, ok: !!d, savedAt: d?.savedAt, size: t.length });
    }
    return out;
  }
  async duplicate(toSlot) {
    for (let g = 0; g < GENERATIONS; g++) { const t = await this.storage.get(this.key(g)); if (t != null) await this.storage.set(`wsg:${toSlot}:gen${g}`, t); }
  }
}

export class MemoryStorage {
  constructor() { this.m = new Map(); }
  async get(k) { return this.m.has(k) ? this.m.get(k) : null; }
  async set(k, v) { this.m.set(k, v); }
  async remove(k) { this.m.delete(k); }
  async keys() { return [...this.m.keys()]; }
}

// ブラウザ用：IndexedDB（容量が大きく、オフラインで永続）
export class IDBStorage {
  constructor(name = 'wild-survival-god') { this.name = name; this.db = null; }
  open() {
    if (this.db) return Promise.resolve(this.db);
    return new Promise((res, rej) => {
      const r = indexedDB.open(this.name, 1);
      r.onupgradeneeded = () => r.result.createObjectStore('saves');
      r.onsuccess = () => { this.db = r.result; res(this.db); };
      r.onerror = () => rej(r.error);
    });
  }
  async tx(mode, fn) { const db = await this.open(); return new Promise((res, rej) => { const t = db.transaction('saves', mode); const s = t.objectStore('saves'); const r = fn(s); t.oncomplete = () => res(r?.result ?? null); t.onerror = () => rej(t.error); }); }
  get(k) { return this.tx('readonly', (s) => s.get(k)).then((v) => v ?? null); }
  set(k, v) { return this.tx('readwrite', (s) => s.put(v, k)); }
  remove(k) { return this.tx('readwrite', (s) => s.delete(k)); }
  keys() { return this.tx('readonly', (s) => s.getAllKeys()); }
}

// 書き出し：gzip 圧縮（CompressionStream 対応環境）
export async function exportCompressed(text) {
  if (typeof CompressionStream === 'undefined') return new Blob([text]);
  const cs = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  return await new Response(cs).blob();
}
export async function importCompressed(blob) {
  const head = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
  if (head[0] === 0x1f && head[1] === 0x8b) return await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).text();
  return await blob.text();
}
