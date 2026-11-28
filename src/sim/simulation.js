// 第46章：世界全体のシミュレーション（地形・植物・水・空気・温度を相互連動）
import { generateWorld, SIZE, CELL, idx, sampleHeight, layerAt, SOIL, SOIL_NAMES, ORES, BIOMES, airTemperature } from './world.js';
import { GameTime } from './time.js';
import { SoilField } from './soil.js';
import { WaterField } from './water.js';
import { Weather } from './weather.js';
import { PlantSystem, SPECIES, SPECIES_INDEX } from './plants.js';
import { Body } from './body.js';
import { LODScheduler } from './lod.js';
import { defaultSettings, needsMultiplier } from '../core/config.js';
import { clamp } from '../core/rng.js';

export class Simulation {
  constructor({ seed = 12345, settings = null, populate = true, edgeDrain = true } = {}) {
    this.seed = seed;
    this.settings = settings ?? defaultSettings(5);
    this.world = generateWorld(seed);
    this.time = new GameTime();
    this.soil = new SoilField(this.world);
    this.water = new WaterField(this.world, { edgeDrain });
    this.weather = new Weather(this.world, seed);
    this.plants = new PlantSystem(this.world, seed);
    this.plants.yearLength = this.time.yearLength;
    if (populate) this.plants.populate();
    this.body = new Body();
    this.lod = new LODScheduler();
    this.airT = new Float32Array(SIZE * SIZE);
    this.inventory = {};
    this.player = { x: 0, z: 0, y: 0, yaw: 0, pitch: 0 };
    this.changes = { dug: 0, filled: 0, felled: 0, planted: 0 };
    this.lastPlantRebuild = 0;
    this.refreshAirTemp();
    // 川を事前に満たす（初期の水系）
    for (let k = 0; k < 200; k++) { for (const s of this.world.springs) this.water.depth[idx(s.x, s.y)] += s.rate * 60; this.water.flowIteration(); }
    this.player = this.findSpawn();
    // 開始地点の周囲には木を置かない（幹の内部から始まらないように）
    for (const p of this.plants.plants) if ((p.x - this.player.x) ** 2 + (p.z - this.player.z) ** 2 < 9) p.dead = true;
    this.plants.prune(); this.plants.rebuildCanopy();
  }
  // 開始地点：平原・平坦（周囲8セルの高低差が小さい）・水がない場所を中心から探す
  findSpawn() {
    const c = SIZE / 2, h = this.world.height;
    let fallback = null;
    for (let r = 0; r < SIZE / 2 - 4; r += 2) for (let a = 0; a < 24; a++) {
      const x = clamp(Math.round(c + Math.cos(a / 24 * 2 * Math.PI) * r), 4, SIZE - 5), y = clamp(Math.round(c + Math.sin(a / 24 * 2 * Math.PI) * r), 4, SIZE - 5);
      const i = idx(x, y);
      if (this.water.depth[i] > 0.01) continue;
      let relief = 0;
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) relief = Math.max(relief, Math.abs(h[idx(x + dx, y + dy)] - h[i]));
      const spot = { x: x * CELL, z: y * CELL, y: h[i] + 1.7, yaw: 0, pitch: 0 };
      if (relief < 2.5 && this.world.biome[i] === 3) return spot;
      if (relief < 2.5 && !fallback) fallback = spot;
    }
    return fallback ?? { x: c * CELL, z: c * CELL, y: h[idx(c, c)] + 1.7, yaw: 0, pitch: 0 };
  }
  refreshAirTemp() { for (let i = 0; i < this.airT.length; i++) this.airT[i] = airTemperature(this.world, i, this.time, this.weather); }
  playerCell() { return idx(clamp((this.player.x / CELL) | 0, 0, SIZE - 1), clamp((this.player.z / CELL) | 0, 0, SIZE - 1)); }
  ctx() {
    const pi = this.playerCell();
    return {
      settings: this.settings,
      airTemp: (i) => this.airT[i],
      humidity: this.weather.humidity, wind: this.weather.windSpeed, rain: this.weather.precip,
      soil: this.soil, water: this.water, snowSWE: this.weather.snowSWE,
      playerBiomeWeight: Array.from(this.world.biomeWeight.subarray(pi * 4, pi * 4 + 4)),
    };
  }
  plantEnv() {
    const sun = this.time.sunPosition();
    return {
      yearLength: this.time.yearLength, daysPerSeason: this.time.daysPerSeason, seasonIndex: this.settings.seasons ? this.time.seasonIndex : 1,
      airTemp: (i) => this.airT[i], soil: this.soil, water: this.water,
      sunFactor: clamp(Math.sin(Math.max(0, sun.altitude)) * 1.6, 0, 1) * 0.5 + 0.5 * (1 - this.weather.cloudCover * 0.7),
      windSpeed: this.weather.windSpeed, windDir: this.weather.windDir, rain: this.weather.precip,
    };
  }
  // realDt: 実時間秒。activity などはプレイヤー状態
  step(realDt, playerState = {}) {
    if (!this.settings.timeFlow) return;
    if (this.settings.realTimeClock) { const before = this.time.t; this.time.syncRealTime(); this.simulate(Math.max(0, this.time.t - before), playerState, false); return; }
    const dt = Math.min(realDt, 0.25) * this.settings.timeScale;
    this.time.advance(dt);
    this.simulate(dt, playerState, false);
  }
  simulate(dt, playerState = {}, statistical = false) {
    if (dt <= 0) return;
    this._tick = (this._tick ?? 0) + 1;
    if (this._tick % 4 === 0 || statistical) this.refreshAirTemp();
    const ctx = this.ctx();
    const ev = this.weather.step(dt, this.time, ctx);
    if (ev.lightning) this.lightningStrike();
    this.water.step(dt, ctx);
    // LOD：近距離は毎フレーム、中/遠距離はまとめて計算
    const pc = this.playerCell();
    const batches = statistical ? this.lod.cellsCache.map((cells, chunk) => ({ cells, dt, tier: 2, chunk })) : this.lod.collect(dt, pc % SIZE, (pc / SIZE) | 0);
    const env = this.plantEnv();
    const plantsByChunk = this.plantsByChunk();
    for (const b of batches) {
      this.soil.updateCells(b.cells, b.dt, ctx);
      const ps = plantsByChunk.get(b.chunk);
      if (ps) this.plants.update(ps, b.dt, env);
      if (this.settings.disasters.avalanche && b.tier === 0) this.weather.avalanche(b.cells);
    }
    this.plants.updateLogs(dt, ctx);
    if (this.time.t - this.lastPlantRebuild > 3600 * 6) { this.plants.prune(); this.plants.rebuildCanopy(); this.lastPlantRebuild = this.time.t; this._pbc = null; }
    // 身体
    const i = pc;
    const mult = needsMultiplier(this.settings);
    this.body.update(dt, {
      airTemp: this.airT[i], wind: this.weather.localWind(i), rain: this.weather.precip,
      activity: playerState.activity ?? 0, slope: playerState.slope ?? 0,
      mud: this.soil.isMud(i), inWater: this.water.depth[i] > 0.5, sheltered: false,
    }, this.settings, mult);
  }
  plantsByChunk() {
    if (this._pbc && this._pbcLen === this.plants.plants.length) return this._pbc;
    const m = new Map();
    for (const p of this.plants.plants) {
      const c = this.lod.chunkOfPos(p.x, p.z, CELL);
      if (!m.has(c)) m.set(c, []);
      m.get(c).push(p);
    }
    this._pbc = m; this._pbcLen = this.plants.plants.length;
    return m;
  }
  // 第46章：見ていない間（ゲーム終了中）の経過を統計的に処理
  catchUp(gameSeconds) {
    let left = Math.min(gameSeconds, 86400 * 60);
    while (left > 0) {
      const dt = Math.min(left, 86400);
      this.time.advance(dt);
      this.simulate(dt, {}, true);
      left -= dt;
    }
  }
  lightningStrike() {
    // 最も高い木付近に落雷。倒木は起こるが、生物のケガは発生しない
    let best = null;
    for (const p of this.plants.plants) if (!p.dead && SPECIES[p.sp].kind === 'tree' && (!best || p.h > best.h)) best = p;
    if (best && Math.random() < 0.3) {
      this.plants.fell(best, Math.random() * Math.PI * 2);
      this.weather.logEvent(this.time, '倒木（落雷）');
      if (this.settings.disasters.wildfire && this.soil.moisture[this.plants.cellOf(best)] < 0.1) this.weather.logEvent(this.time, '自然火災（小規模・自然鎮火）');
    }
  }

  // ===== プレイヤー操作（第84章：すべての変化は保存される） =====
  dig(wx, wz, amount = 0.25) {
    const i = idx(clamp((wx / CELL) | 0, 0, SIZE - 1), clamp((wz / CELL) | 0, 0, SIZE - 1));
    const layer = layerAt(this.world, i);
    if (layer.soil === SOIL.ROCK && !layer.ore && !this.settings.freeBuild && !this.inventory.pickaxe) {
      // 岩盤はつるはし無しでも少量の石を採取
      amount *= 0.3;
    }
    this.world.height[i] -= amount;
    const name = layer.ore ? ORES[layer.ore] : layer.soil === SOIL.ROCK ? '石' : SOIL_NAMES[layer.soil];
    const kg = amount * CELL * CELL * 0.05 * (layer.soil === SOIL.ROCK ? 2600 : 1500) / 10;
    this.addItem(name, 1, kg);
    this.changes.dug++;
    return { cell: i, material: name, kg };
  }
  fill(wx, wz, amount = 0.25) {
    const i = idx(clamp((wx / CELL) | 0, 0, SIZE - 1), clamp((wz / CELL) | 0, 0, SIZE - 1));
    const src = ['ローム', '腐葉土', '砂', '粘土', '砂利', '石'].find((n) => this.inventory[n]?.count > 0);
    if (!src && !this.settings.infiniteItems) return null;
    if (src && !this.settings.infiniteItems) this.removeItem(src, 1);
    this.world.height[i] += amount;
    this.soil.compaction[i] = 0.1;
    this.changes.filled++;
    return { cell: i, material: src ?? '土' };
  }
  plantSeed(wx, wz, speciesId) {
    const key = `種:${SPECIES[SPECIES_INDEX[speciesId]].name}`;
    if (!this.settings.infiniteItems) { if (!(this.inventory[key]?.count > 0)) return null; this.removeItem(key, 1); }
    const p = this.plants.spawn(SPECIES_INDEX[speciesId], wx, wz, 0);
    p.dormancy = 1;
    this.changes.planted++;
    this._pbc = null;
    return p;
  }
  fellNearest(wx, wz, yaw) {
    const p = this.plants.nearest(wx, wz, 4, (q) => q.stage >= 1 && q.h > 0.2);
    if (!p) return null;
    const res = this.plants.fell(p, yaw, this.weather.windDir, this.weather.windSpeed);
    const sp = SPECIES[p.sp];
    // 第56章：丸太は重さを持つ実体として地面に残る（数百kg〜数tは手で持てない）
    if (res.log) this.addItem(`枝:${sp.name}`, 2 + (p.h / 4 | 0), 1.2);
    else this.addItem(sp.name, 1, 0.5);
    if (Math.random() < 0.8) this.addItem(`種:${sp.name}`, 1 + (Math.random() * 3 | 0), 0.01);
    this.changes.felled++;
    this._pbc = null;
    return { plant: p, ...res };
  }
  addItem(name, n, kgEach) {
    const it = this.inventory[name] ?? (this.inventory[name] = { count: 0, kg: kgEach });
    it.count += n; it.kg = kgEach;
    this.recalcWeight();
  }
  removeItem(name, n) {
    const it = this.inventory[name]; if (!it) return;
    it.count -= n; if (it.count <= 0) delete this.inventory[name];
    this.recalcWeight();
  }
  recalcWeight() { this.body.carried = Object.values(this.inventory).reduce((s, it) => s + it.count * it.kg, 0); }
  groundInfo(wx, wz) {
    const i = idx(clamp((wx / CELL) | 0, 0, SIZE - 1), clamp((wz / CELL) | 0, 0, SIZE - 1));
    const layer = layerAt(this.world, i);
    return {
      i, biome: BIOMES[this.world.biome[i]], soil: SOIL_NAMES[layer.soil], ore: ORES[layer.ore],
      moisture: this.soil.moisture[i], soilTemp: this.soil.temp[i], compaction: this.soil.compaction[i],
      hardness: this.soil.hardness(i), bearing: this.soil.bearingStrength(i), density: this.soil.density(i),
      frozen: this.soil.isFrozen(i), mud: this.soil.isMud(i), cracked: this.soil.isCracked(i), footprint: this.soil.footprint[i],
      water: this.water.depth[i], ice: this.water.iceThickness(i), snow: this.weather.snowDepth(i), airTemp: this.airT[i],
      height: this.world.height[i], wind: this.weather.localWind(i), clarity: this.water.clarity(i), waterTemp: this.water.temp[i],
    };
  }
  heightAt(wx, wz) { return sampleHeight(this.world, wx, wz); }
}
