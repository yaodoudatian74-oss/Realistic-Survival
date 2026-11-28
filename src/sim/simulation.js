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
import { ITEMS, itemByName } from './items.js';
import { ROCKS, ORES_EXT } from './catalog.js';
import { EntitySystem } from './entities.js';
import { StructureSystem } from './structure.js';
import { IndoorSystem } from './indoor.js';
import { FurnitureSystem } from './furniture.js';
import { RECIPES, bestTool, wearTool, sawYield, haveCount, consumeKey, keyName } from './crafting.js';
import { CROPS, FRUIT_TREES } from './farming.js';
import { FarmSystem } from './farming.js';
import { AnimalSystem } from './animals.js';
import { FishingSystem } from './fishing.js';
import { Wardrobe } from './clothing.js';
import { ageFood, isUsable } from './food.js';
import { PowerSystem } from './power.js';
import { PlumbingSystem } from './plumbing.js';
import { FactorySystem } from './machines.js';
import { VehicleSystem } from './vehicles.js';
import { Underground } from './underground.js';

const SOIL_ITEM = ['humus', 'loam', 'clay', 'sand', 'gravel', 'stone'];
const ORE_ITEM = [null, 'iron_ore', 'copper_ore', 'coal', 'quartz', 'rock_salt', ...ORES_EXT.map((o) => o[0])];
const FRUIT = { oak: 'nut', birch: 'nut', pine: 'nut', palm: 'date', cactus: 'cactus_fruit' };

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
    this.entities = new EntitySystem(this);
    this.structure = new StructureSystem(this);
    this.indoor = new IndoorSystem(this);
    this.furniture = new FurnitureSystem(this);
    this.farm = new FarmSystem(this);
    this.animals = new AnimalSystem(this);
    this.fishing = new FishingSystem(this);
    this.wardrobe = new Wardrobe();
    this.power = new PowerSystem(this); this.plumbing = new PlumbingSystem(this); this.factory = new FactorySystem(this); this.vehicles = new VehicleSystem(this); this.underground = new Underground(this);
    this.vehicleInput = {};
    this.dirtyCells = new Set(); // 第95章：地形の差分同期用
    let gid = 1; for (const [type, fabric] of [['undershirt', 'cotton'], ['shirt', 'cotton'], ['pants', 'canvas'], ['socks', 'wool'], ['boots', 'felt']]) this.wardrobe.wear({ id: gid++, type, fabric, item: `garment_${type}_${fabric}` });
    this._indoorVersion = -1;
    this.changes = { dug: 0, filled: 0, felled: 0, planted: 0 };
    this.lastPlantRebuild = 0;
    this.refreshAirTemp();
    // 川を事前に満たす（初期の水系）
    for (let k = 0; k < 200; k++) { for (const s of this.world.springs) this.water.depth[idx(s.x, s.y)] += s.rate * 60; this.water.flowIteration(); }
    this.player = this.findSpawn();
    // 開始地点の周囲には木を置かない（幹の内部から始まらないように）
    for (const p of this.plants.plants) if ((p.x - this.player.x) ** 2 + (p.z - this.player.z) ** 2 < 9) p.dead = true;
    this.plants.prune(); this.plants.rebuildCanopy();
    this.giveStarterKit();
    if (populate) this.animals.populate();
  }
  plantKind(p) { return SPECIES[p.sp].kind; }
  // 初期装備：低いリアル度ほど充実（高レベルは石斧のみ＝自力で道具を作る）
  giveStarterKit() {
    const L = this.settings.realismLevel;
    this.addItem('stone_axe', 1);
    if (L <= 5) { this.addItem('hammer', 1); this.addItem('saw', 1); this.addItem('nail', 200); this.addItem('shovel', 1); }
    if (L <= 5) { this.addItem('hoe', 1); this.addItem('rod_bamboo', 1); this.addItem('cseed_potato', 6); this.addItem('cseed_wheat', 20); }
    if (L <= 3) { this.addItem('measure', 1); this.addItem('brush', 1); this.addItem('screwdriver', 1); this.addItem('bucket', 1); }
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
    this.entities.step(Math.min(realDt, 0.25)); // 物体の物理は実時間で計算
    this._realDt = Math.min(realDt, 0.25);
    this.fishing.step(this._realDt);
    this.vehicles.step(this._realDt, this.vehicleInput);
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
    // 建築・室内・家具（第57〜61章）
    if (this.structure.version !== this._indoorVersion) { this.indoor.detect(); this._indoorVersion = this.structure.version; }
    const sev = this.structure.step(dt, ctx);
    if (sev.length) { for (const e of sev) this.weather.logEvent(this.time, e); this.indoor.detect(); this._indoorVersion = this.structure.version; }
    this.indoor.step(dt);
    this.furniture.step(dt);
    this.farm.step(dt);
    this.factory.step(dt, this._realDt);
    this.power.step(dt);
    this.plumbing.step(dt);
    this.underground.step(dt);
    for (const e of this.entities.list) if (e.f?.machine && e.f.power) { e.f.powered = !!e.f.powered; e.f.voltage = e.f.voltage ?? 230; }
    this.animals.step(dt, statistical ? Math.min(dt, 2) : (this._realDt ?? 0.1));
    if (this.time.t - this.lastPlantRebuild > 3600 * 6) { this.plants.prune(); this.plants.rebuildCanopy(); this.lastPlantRebuild = this.time.t; this._pbc = null; }
    // 身体
    const i = pc;
    const mult = needsMultiplier(this.settings);
    const room = this.indoor.roomAt(this.player.x, this.player.z, this.player.y - 1.6);
    const rs = room ? this.indoor.state.get(room.id) : null;
    const seat = this.player.sitting ? this.entities.byId(this.player.sitting) : null;
    this.recalcWeight();
    // 衣服（第71章）：重ね着の断熱・雨/汗の濡れ・汚れ → 体温と快適度へ
    const tent = this.entities.nearest(this.player.x, this.player.z, 1.4, (e) => e.f?.kind === 'tent');
    this.wardrobe.step(dt, { rain: rs || tent ? 0 : this.weather.precip, activity: playerState.activity ?? 0, airTemp: rs ? rs.T : this.airT[i], wind: rs ? 0 : this.weather.localWind(i), inWater: this.water.depth[i] > 0.5, mud: !room && this.soil.isMud(i) });
    this.body.insulation = this.wardrobe.clo() + (this.player.sleepingBag ? 4 : 0);
    // 食品の鮮度（第69章）：持ち歩く食品は体温に近い気温で劣化
    const days = dt / 86400, carryT = rs ? rs.T : this.airT[i] + 3;
    for (const [id, st] of Object.entries(this.inventory)) ageFood(st, id, days, carryT, this.weather.humidity);
    this.body.update(dt, {
      airTemp: rs ? rs.T : this.airT[i], wind: rs ? 0 : this.weather.localWind(i), rain: rs ? 0 : this.weather.precip,
      activity: seat ? 0 : playerState.activity ?? 0, slope: playerState.slope ?? 0, resting: seat ? (seat.f.kind === 'sofa' ? 2 : 1) : 0,
      mud: !room && this.soil.isMud(i), inWater: this.water.depth[i] > 0.5, sheltered: !!rs || !!tent,
    }, this.settings, mult);
    this.body.wetness = Math.max(this.body.wetness * 0.98, this.wardrobe.wetness());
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
    const hard = layer.soil === SOIL.ROCK || layer.ore;
    const tool = bestTool(this.inventory, hard ? 'mine' : 'dig');
    // 道具なしでは掘る量が少ない。岩盤はつるはしが無いとごく少量
    amount *= tool ? Math.min(1.5, tool.speed) : hard ? 0.15 : 0.4;
    if (tool) wearTool(this.inventory, tool.id, 1);
    this.world.height[i] -= amount; this.dirtyCells.add(i);
    // 岩盤は地域の岩石（3割は割れた雑石）
    const id = layer.ore ? ORE_ITEM[layer.ore] : layer.soil === SOIL.ROCK && Math.random() < 0.7 ? `rock_${ROCKS[this.world.rock[i]][0]}` : SOIL_ITEM[layer.soil];
    this.addItem(id, 1);
    this.changes.dug++;
    return { cell: i, material: ITEMS[id].name, id, tool: tool?.id ?? null };
  }
  fill(wx, wz, amount = 0.25) {
    const i = idx(clamp((wx / CELL) | 0, 0, SIZE - 1), clamp((wz / CELL) | 0, 0, SIZE - 1));
    const src = ['loam', 'humus', 'sand', 'clay', 'gravel', 'stone'].find((n) => this.inventory[n]?.count > 0);
    if (!src && !this.settings.infiniteItems) return null;
    if (src && !this.settings.infiniteItems) this.removeItem(src, 1);
    this.world.height[i] += amount; this.dirtyCells?.add(i);
    this.soil.compaction[i] = 0.1;
    if (src && ITEMS[src].nutrient != null) this.soil.nutrient[i] = ITEMS[src].nutrient; // 腐葉土で埋めると栄養が高い
    this.changes.filled++;
    return { cell: i, material: src ? ITEMS[src].name : '土' };
  }
  plantSeed(wx, wz, speciesId) {
    const key = `seed_${speciesId}`;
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
    const sp = SPECIES[p.sp];
    let tool = null;
    if (sp.kind === 'tree' && p.h > 1.5) {
      tool = bestTool(this.inventory, 'fell');
      if (!tool && !this.settings.freeBuild) return { needTool: true, plant: p };
    }
    const res = this.plants.fell(p, yaw, this.weather.windDir, this.weather.windSpeed);
    // 伐採にかかる時間（幹の断面積 ÷ 道具の速さ）。ケガは発生しない
    if (tool) { const minutes = Math.max(2, p.d * p.d * 400 / tool.speed); wearTool(this.inventory, tool.id, Math.ceil(minutes / 5)); res.minutes = Math.round(minutes); this.body.fatigue = Math.min(100, this.body.fatigue + minutes / 20); }
    // 第56章：丸太は重さを持つ実体として地面に残る（数十kg以上は手で持てない）
    if (res.log) {
      const l = res.log;
      this.plants.logs = this.plants.logs.filter((x) => x !== l);
      res.entity = this.entities.spawn('log', l.x, this.heightAt(l.x, l.z) + l.diameter / 2 + 0.05, l.z, { yaw: l.dir, dims: [l.length, l.diameter, l.diameter], mass: this.plants.logMass(l), material: l.wood, moisture: l.moisture, log: { species: l.species, wood: l.wood, length: l.length, diameter: l.diameter, volume: l.volume, rings: l.rings } });
      this.addItem('branch', 2 + Math.floor(p.h / 4));
    } else if (sp.kind === 'herb') this.addItem('fiber', 2 + Math.floor(p.h * 5));
    if (Math.random() < 0.8) this.addItem(`seed_${sp.id}`, 1 + (Math.random() * 3 | 0));
    this.changes.felled++;
    this._pbc = null;
    return { plant: p, ...res };
  }
  gather(wx, wz) {
    const p = this.plants.nearest(wx, wz, 4, (q) => q.fruit > 0.3 || (SPECIES[q.sp].kind === 'herb' && q.stage === 3) || (q.sap > 0.3 && ['pine', 'birch'].includes(SPECIES[q.sp].id)));
    if (!p) return null;
    const sp = SPECIES[p.sp];
    // 森の野生の果樹・野原の作物の原種：まれに果実や種が見つかる（果樹園・畑の始まり）
    if (sp.kind === 'tree' && p.fruit > 0.3 && Math.random() < 0.25) { const wild = FRUIT_TREES.filter((t) => t.ripe === this.time.seasonIndex && (t.frostHardy || this.world.biome[this.plants.cellOf(p)] !== 2)); if (wild.length) { const t = wild[Math.floor(Math.random() * wild.length)]; this.addItem(`fruit_${t.id}`, 2); p.fruit = 0; return { msg: `野生の${t.name}の実を見つけた` }; } }
    if (sp.kind === 'herb' && p.stage === 3 && Math.random() < 0.2) { const c = CROPS.filter((x) => x.seasons.includes(this.time.seasonIndex)); const pick = c[Math.floor(Math.random() * c.length)]; if (pick) { this.addItem(`cseed_${pick.id}`, 3); p.h *= 0.3; return { msg: `${pick.name}の原種の種を見つけた` }; } }
    if (p.fruit > 0.3) { const id = FRUIT[sp.id] ?? 'nut'; const n = 1 + Math.floor(p.fruit * 3); this.addItem(id, n); p.fruit = 0; return { msg: `${sp.name}の${ITEMS[id].name}を${n}個採取` }; }
    if (p.sap > 0.3) { this.addItem('resin', 1); p.sap -= 0.3; return { msg: `${sp.name}から樹脂を採取` }; }
    this.addItem('fiber', 2); this.addItem(`seed_${sp.id}`, 1); p.h *= 0.3; return { msg: `${sp.name}から植物繊維と種を採取` };
  }
  // ===== 製作（第54・58章） =====
  stationNear(kind, r = 3.5) { return this.entities.nearest(this.player.x, this.player.z, r, (e) => e.f?.kind === kind); }
  canCraft(id) {
    const r = RECIPES[id], inv = this.inventory, free = this.settings.infiniteItems;
    if (r.station && !this.stationNear(r.station)) return { ok: false, reason: `${Object.values(ITEMS).find((x) => x.furniture === r.station)?.name ?? r.station}の近くで作業してください` };
    for (const k of Object.keys(r.in)) if (!k.startsWith('#') && this.inventory[k] && !isUsable(this.inventory[k])) return { ok: false, reason: `${ITEMS[k].name}は傷んでいて使えません` };
    if (r.tool && !bestTool(inv, r.tool) && !free) return { ok: false, reason: '必要な道具がありません' };
    if (!free) { const miss = Object.entries(r.in).filter(([k, n]) => haveCount(inv, k) < n); if (miss.length) return { ok: false, reason: '材料不足：' + miss.map(([k, n]) => `${keyName(k)}×${n - haveCount(inv, k)}`).join('、') }; }
    return { ok: true };
  }
  craft(id) {
    const r = RECIPES[id];
    const c = this.canCraft(id); if (!c.ok) return c;
    if (r.station === 'furnace') return this.furniture.startJob(this.stationNear('furnace'), id);
    if (!this.settings.infiniteItems) for (const [k, n] of Object.entries(r.in)) consumeKey(this, k, n);
    const t = r.tool ? bestTool(this.inventory, r.tool) : null;
    const dur = r.time / (t?.speed ?? 1);
    if (t) wearTool(this.inventory, t.id, Math.ceil(dur / 600));
    this.catchUp(dur);
    this.body.fatigue = Math.min(100, this.body.fatigue + dur / 3600 * 4);
    const [out, n] = r.out;
    this.addItem(out, n);
    // 家具はその場で組み立てて設置（重くて背負えないため）
    if (ITEMS[out].cat === 'furniture') { const pl = this.furniture.place(out); return { ok: true, minutes: Math.round(dur / 60), placed: pl.ok }; }
    if (ITEMS[out].cat === 'vehicle') { this.removeItem(out, 1); const [x, z] = [this.player.x + Math.sin(this.player.yaw) * 4, this.player.z - Math.cos(this.player.yaw) * 4]; const v = this.vehicles.spawn(out.replace(/^(vehicle|boat)_/, ''), x, z, this.player.yaw); return { ok: true, minutes: Math.round(dur / 60), vehicle: v }; }
    return { ok: true, minutes: Math.round(dur / 60) };
  }
  // 製材：丸太の実体を作業台の近くで角材・板材・柱に切り出す（第58章 木材切断）
  sawLog(e, product) {
    if (!this.stationNear('workbench', 5)) return { ok: false, reason: '作業台の近くに丸太を転がしてきてください' };
    const t = bestTool(this.inventory, 'cut');
    if (!t && !this.settings.freeBuild) return { ok: false, reason: 'ノコギリが必要です' };
    const y = sawYield(e.log, product);
    if (!y.count) return { ok: false, reason: y.reason ?? '取れる材がありません' };
    const dur = y.cuts * 600 * (e.log.diameter / 0.3) / (t?.speed ?? 0.5);
    if (t) wearTool(this.inventory, t.id, y.cuts * 2);
    this.catchUp(dur);
    this.body.fatigue = Math.min(100, this.body.fatigue + dur / 3600 * 8);
    this.entities.remove(e);
    this.entities.spawn(y.id, e.x, e.y + 0.3, e.z, { qty: y.count, moisture: e.moisture });
    const fw = `firewood_${e.log.wood.replace('wood_', '')}`; this.addItem(ITEMS[fw] ? fw : 'firewood', Math.min(20, Math.max(1, Math.round(e.log.volume * 0.3 / 0.004)))); // 端材は樹種ごとの薪に
    return { ok: true, id: y.id, count: y.count, minutes: Math.round(dur / 60) };
  }
  // 拾う：小さな物は背負い袋へ、大きな物は手で持つ
  pickUp(e) {
    const it = ITEMS[e.item];
    if (e.f) return this.furniture.pickUpFurniture(e);
    if (!it.instance && it.stack > 1 && it.mass * (e.qty ?? 1) <= 60) { this.entities.remove(e); this.addItem(e.item, e.qty ?? 1); return { ok: true, msg: `${it.name}×${e.qty ?? 1}を拾った` }; }
    const r = this.entities.pickUp(e); return r.ok ? { ok: true, msg: `${it.name}を持った` } : r;
  }
  sharpenTools() {
    const stone = ['whetstone', 'pumice_stone'].find((k) => this.inventory[k]?.count > 0);
    if (!stone) return { ok: false, reason: '砥石がありません' };
    let n = 0; for (const [id, st] of Object.entries(this.inventory)) if (ITEMS[id]?.sharp) { st.sharp = 1; n++; }
    wearTool(this.inventory, stone, n); this.catchUp(600 * n);
    return { ok: true, n };
  }
  // 所持品はアイテムIDで管理（重量は第94章の定義から算出）。旧セーブの名前キーも受け付ける
  addItem(id, n = 1, fresh = 1) {
    if (!ITEMS[id]) { const it = itemByName(id); if (!it) return; id = it.id; }
    const st = this.inventory[id] ?? (this.inventory[id] = { count: 0 });
    if (ITEMS[id].perishDays) { st.fresh = ((st.fresh ?? 1) * st.count + fresh * n) / (st.count + n); if (st.fresh > 0) st.spoiled = false; } // 新しい物と混ざると平均鮮度
    st.count += n;
    if (ITEMS[id].maxDurability && ITEMS[id].cat === 'tool' && st.dur == null) { st.dur = ITEMS[id].maxDurability; st.sharp = 1; }
    this.recalcWeight();
  }
  removeItem(id, n = 1) {
    const st = this.inventory[id]; if (!st) return;
    st.count -= n; if (st.count <= 0) delete this.inventory[id];
    this.recalcWeight();
  }
  recalcWeight() {
    let kg = 0; for (const [id, st] of Object.entries(this.inventory)) kg += (ITEMS[id]?.mass ?? 0) * st.count + (st.water ?? 0);
    this.body.carried = kg + (this.entities?.heldMass() ?? 0);
    this.body.capacity = 25 + Object.keys(this.inventory).reduce((s, k) => s + (ITEMS[k]?.carryBonus ?? 0), 0); // リュック・袋で持てる量が増える
  }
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
