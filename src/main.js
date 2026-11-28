// WILD SURVIVAL GOD — エントリポイント（入力・HUD・建築・製作・家具操作・設定・オートセーブ）
import { Simulation } from './sim/simulation.js';
import { WorldRenderer, detectQuality } from './render/renderer.js';
import { SaveManager, IDBStorage, MemoryStorage, serialize, exportCompressed, importCompressed, deserialize, AUTOSAVE_INTERVAL_MS } from './save/save.js';
import { REALISM_LEVELS, defaultSettings } from './core/config.js';
import { SPECIES } from './sim/plants.js';
import { SIZE, CELL, idx } from './sim/world.js';
import { ITEMS } from './sim/items.js';
import { RECIPES, toolSpeed } from './sim/crafting.js';
import { PARTS, STEP_INFO, STORY, keyOf } from './sim/structure.js';
import { clamp } from './core/rng.js';
import { CROPS, CROP_INDEX, CROP_STAGES, FRUIT_TREES, FRUIT_INDEX } from './sim/farming.js';
import { SPECIES_BY_ID } from './sim/animals.js';
import { FISH_BY_ID } from './sim/fishing.js';

const $ = (s) => document.querySelector(s);
const storage = typeof indexedDB !== 'undefined' ? new IDBStorage() : new MemoryStorage();
const saves = new SaveManager(storage, 'world1');
let sim, view, quality = detectQuality();
const keys = new Set();
const touch = { move: { x: 0, y: 0, id: null, ox: 0, oy: 0 }, look: { id: null, x: 0, y: 0 } };
let lastStepPos = { x: 0, z: 0 }, bobT = 0, vy = 0;
let lastSave = performance.now(), toastTimer = 0;
let selectedSeed = 'oak';
const build = { on: false, type: 'found_stone', lv: 0, pv: null, pos: null };
let ctxActions = [];

function toast(msg, ms = 2600) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), ms); }
const res = (r, okMsg) => toast(r?.ok ? (typeof okMsg === 'function' ? okMsg(r) : okMsg) : (r?.reason ?? '実行できません'));

async function boot() {
  $('#loading-msg').textContent = 'セーブデータを確認中…';
  let loaded = null;
  try { loaded = await saves.load({ applyOfflineTime: true }); } catch (e) { console.warn(e); }
  if (loaded) { sim = loaded.sim; if (loaded.generation > 0) setTimeout(() => toast(`最新セーブが破損していたため第${loaded.generation + 1}世代から復元しました`), 500); }
  else { $('#loading-msg').textContent = 'ワールドを生成中…'; await new Promise((r) => setTimeout(r, 30)); sim = new Simulation({ seed: (Math.random() * 1e9) | 0 }); }
  startRenderer();
  buildSettings(); buildPartList(); buildCraftList();
  $('#loading').remove();
  requestAnimationFrame(loop);
  setInterval(simTick, 100); // 第98章：シミュレーションは10Hz固定（描画とは非同期）
}
function startRenderer() {
  const canvas = $('#game');
  const fresh = canvas.cloneNode(); canvas.replaceWith(fresh);
  quality = sim.settings.graphics === 'auto' ? quality : sim.settings.graphics;
  view = new WorldRenderer(fresh, sim, quality);
  bindPointer(fresh);
  lastStepPos = { x: sim.player.x, z: sim.player.z };
}

let playerState = { activity: 0, slope: 0 };
let terrainTimer = 0, waterTimer = 0, plantTimer = 0;
function simTick() {
  sim.step(0.1, playerState);
  const fe = sim.fishing.lastEvent; if (fe) { sim.fishing.lastEvent = null; if (fe.event === 'landed') { sim.fishing.pending = fe.fish; toast(`${FISH_BY_ID[fe.fish.id].name}が釣れた！ ${fe.fish.weight.toFixed(2)}kg`); } else toast('糸が切れて魚は逃げていった'); }
  terrainTimer += 0.1; waterTimer += 0.1; plantTimer += 0.1;
  if (waterTimer > 0.5) { view.updateWater(); waterTimer = 0; }
  if (terrainTimer > 2) { view.updateTerrain(); terrainTimer = 0; }
  if (plantTimer > 0.3) { view.updatePlants(); plantTimer = 0; }
  if (performance.now() - lastSave > AUTOSAVE_INTERVAL_MS) { lastSave = performance.now(); doSave(true); }
}
async function doSave(auto = false) {
  try { const n = await saves.save(sim, { auto }); toast(`${auto ? 'オートセーブ' : 'セーブ'}完了（${(n / 1024).toFixed(0)}KB）`); }
  catch (e) { toast('セーブ失敗: ' + e.message); }
}

let last = performance.now();
function loop(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  updatePlayer(dt);
  updateBuildTarget();
  updateHUD();
  view.render(dt, { bob: sim.settings.cameraShake ? Math.sin(bobT) * 0.04 : 0 });
  view.adapt(dt * 1000);
  requestAnimationFrame(loop);
}

function frontPos(d) { return [sim.player.x + Math.sin(sim.player.yaw) * d, sim.player.z - Math.cos(sim.player.yaw) * d]; }
function feetY() { return sim.player.y - 1.65; }
function groundAt(x, z) {
  const i = idx(clamp((x / CELL) | 0, 0, SIZE - 1), clamp((z / CELL) | 0, 0, SIZE - 1));
  let g = sim.heightAt(x, z) + sim.weather.snowDepth(i) * 0.7 - sim.soil.footprint[i];
  const s = sim.structure.surfaceAt(x, z, feetY() + 0.4); // 床・基礎の上を歩ける（段差40cmまで）
  if (s != null && s > g) g = s;
  for (const e of sim.entities.list) if (e.state === 'free' && Math.abs(e.x - x) < sim.entities.radius(e) * 0.8 && Math.abs(e.z - z) < sim.entities.radius(e) * 0.8) { const top = e.y + sim.entities.halfHeight(e); if (top > g && top < feetY() + 0.45) g = top; }
  return g;
}

function updatePlayer(dt) {
  const p = sim.player, s = sim.settings;
  let mx = 0, mz = 0;
  if (keys.has('KeyW')) mz += 1; if (keys.has('KeyS')) mz -= 1; if (keys.has('KeyA')) mx -= 1; if (keys.has('KeyD')) mx += 1;
  mx += touch.move.x; mz += -touch.move.y;
  const len = Math.hypot(mx, mz);
  if (len > 0.01 && p.sitting) { p.sitting = null; toast('立ち上がった'); }
  const sprint = (keys.has('ShiftLeft') || touch.sprint) && sim.body.stamina > 5;
  const i = sim.playerCell();
  const indoors = !!sim.indoor.roomAt(p.x, p.z, feetY());
  const inWater = sim.water.depth[i] > 1.1 && !indoors;
  let speed = 1.45 * (sprint ? 2.2 : 1) * (indoors ? 1 : sim.soil.speedFactor(i) * sim.weather.snowSpeedFactor(i)) * sim.body.speedFactor(s);
  if (inWater) speed = 0.8;
  if (s.flight && keys.has('Space')) vy = 4;
  let slope = 0;
  if (len > 0.01) {
    const f = Math.min(1, len); mx /= len; mz /= len;
    const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
    const dx = (mx * cos + mz * sin) * speed * f * dt, dz = (mx * sin - mz * cos) * speed * f * dt;
    const h0 = groundAt(p.x, p.z), h1 = groundAt(p.x + dx, p.z + dz);
    slope = (h1 - h0) / Math.max(1e-4, Math.hypot(dx, dz));
    const nx = clamp(p.x + dx, 1, (SIZE - 2) * CELL), nz = clamp(p.z + dz, 1, (SIZE - 2) * CELL);
    const blocked = sim.structure.blocks(p.x, p.z, nx, nz, feetY());
    if ((slope > 1.4 && !s.flight && !inWater) || blocked) { /* 急斜面・壁は通れない */ }
    else { p.x = nx; p.z = nz; }
    bobT += dt * speed * 5;
  }
  playerState = { activity: len > 0.01 ? (sprint ? 2 : 1) : 0, slope: Math.max(0, slope) };
  p.running = sprint && len > 0.01;
  if (Math.hypot(p.x - lastStepPos.x, p.z - lastStepPos.z) > 0.7) {
    const fl = sim.structure.onFootstep(p.x, p.z, feetY());
    if (!fl) sim.soil.step(sim.playerCell(), 70 + sim.body.carried);
    lastStepPos = { x: p.x, z: p.z };
  }
  const ground = groundAt(p.x, p.z);
  const waterSurf = sim.world.height[i] + sim.water.depth[i];
  const target = p.sitting ? ground + 1.1 : inWater ? waterSurf + 0.3 : ground + 1.65;
  if (s.flight) { p.y += vy * dt; vy *= 0.9; if (keys.has('KeyC')) p.y -= 4 * dt; p.y = Math.max(p.y, target); }
  else { vy -= 9.8 * dt; p.y += vy * dt; if (p.y <= target) { p.y = target; vy = 0; } }
}

// ===== 建築モード（第57・58章） =====
function snapTarget() {
  const [wx, wz] = frontPos(3.2), kind = PARTS[build.type].kind, lv = build.lv;
  if (kind === 'post') return { vx: Math.round(wx / CELL), vz: Math.round(wz / CELL), lv };
  const cx = Math.floor(wx / CELL), cz = Math.floor(wz / CELL);
  if (['wall', 'beam', 'brace'].includes(kind)) {
    const fx = wx / CELL - cx, fz = wz / CELL - cz;
    const c = [[fz, { cx, cz, side: 'n' }], [1 - fz, { cx, cz: cz + 1, side: 'n' }], [fx, { cx, cz, side: 'w' }], [1 - fx, { cx: cx + 1, cz, side: 'w' }]].sort((a, b) => a[0] - b[0])[0][1];
    return { ...c, lv };
  }
  return { cx, cz, lv: kind === 'found' ? 0 : lv };
}
let pvTimer = 0;
function updateBuildTarget() {
  if (!build.on) { view.buildings.showGhost(null); return; }
  if (performance.now() - pvTimer < 150) return; pvTimer = performance.now();
  build.pos = snapTarget();
  build.pv = sim.structure.preview(build.type, build.pos);
  view.buildings.showGhost(build.pv, build.type);
}
function targetPart() {
  const [wx, wz] = frontPos(2.2); let best = null, bd = 2.2;
  for (const p of sim.structure.parts.values()) {
    const [x, y, z] = sim.structure.centerOf(p);
    if (Math.abs(y - sim.player.y) > STORY) continue;
    const d = Math.hypot(x - wx, z - wz); if (d < bd) { bd = d; best = p; }
  }
  return best;
}
function targetEntity() {
  const [wx, wz] = frontPos(1.4);
  return sim.entities.nearest(wx, wz, 1.6, (e) => Math.abs(e.y - sim.player.y) < 2.6);
}

// ===== 状況に応じた操作（第61・91章） =====
function contextActions() {
  const out = [], E = sim.entities, F = sim.furniture, held = E.held();
  if (held) { out.push(['置く', () => { E.drop(held, true); toast('置いた'); }]); }
  const e = targetEntity(), part = targetPart();
  if (e && e.state !== 'held') {
    const it = ITEMS[e.item];
    if (e.f) {
      const f = e.f, name = it.name;
      if (f.slots) f.slots.forEach((s, n) => {
        if (f.kind !== 'shelf') out.push([`${n + 1}段目を${s.open ? '閉める' : '開ける'}`, () => { F.openSlot(e, n); }]);
        if (held && (s.open || f.kind === 'shelf')) out.push([`${n + 1}段目に入れる`, () => res(F.store(e, n, held), '収納した')]);
        if (s.items.length && (s.open || f.kind === 'shelf')) out.push([`${n + 1}段目から出す(${s.items.length})`, () => { const x = F.takeFrom(e, n); if (x) { const r = sim.pickUp(x); res(r, r.msg); } }]);
      });
      if (f.kind === 'chair' || f.kind === 'sofa') out.push(['座る', () => toast(F.sit(e))]);
      if (f.kind === 'bed') out.push(['眠る（8時間）', () => { const q = F.sleepIn(e); afterTimeSkip(); toast(`ベッドで眠った（睡眠の質 ${(q * 100).toFixed(0)}%）`); }]);
      if (f.kind === 'icebox') out.push(['氷塊を入れる', () => res(F.loadIce(e), `庫内 ${e.f.temp.toFixed(1)}℃・氷 ${e.f.iceKg.toFixed(1)}kg`)]);
      if (f.kind === 'clock') out.push(['ぜんまいを巻く', () => toast(F.windClock(e))]);
      if (f.kind === 'lamp') out.push([f.lit ? '消灯' : '点灯', () => toast(F.toggleLamp(e))]);
      if (f.kind === 'curtain') out.push([f.open ? 'カーテンを閉める' : 'カーテンを開ける', () => toast(F.toggleCurtain(e))]);
      if (f.kind === 'barrel') {
        out.push([`蛇口をひねる（${(f.faucet * 100).toFixed(0)}%・残り${f.liters.toFixed(0)}L）`, () => { const v = F.turnFaucet(e); toast(v > 0 ? `蛇口を開けた（${(v * 100).toFixed(0)}%）` : '蛇口を閉めた'); }]);
        out.push(['蛇口から飲む', () => { if (F.fillFromFaucet(e, 0.3) > 0.1) { sim.body.drink(25); toast('水を飲んだ'); } else toast('水がありません'); }]);
        if (sim.inventory.bucket) out.push(['バケツに汲む', () => { const got = F.fillFromFaucet(e, 10 - (sim.inventory.bucket.water ?? 0)); sim.inventory.bucket.water = (sim.inventory.bucket.water ?? 0) + got; sim.recalcWeight(); toast(`バケツに${got.toFixed(1)}L汲んだ`); }]);
      }
      if (f.kind === 'stove' || f.kind === 'furnace') {
        out.push(['燃料をくべる', () => res(F.addFuel(e), (r) => r.msg)]);
        out.push([f.lit ? '火を消す' : '火を入れる', () => toast(F.light(e))]);
        if (f.kind === 'stove') out.push([`空気調整（${Math.round((f.damper ?? 0.4) * 100)}%）`, () => toast(F.setDamper(e))]);
        if (f.kind === 'furnace') out.push([`炉 ${f.temp.toFixed(0)}℃${f.job ? `・${ITEMS[RECIPES[f.job.recipe].out[0]].name} ${(f.job.progress / RECIPES[f.job.recipe].time * 100).toFixed(0)}%` : ''}`, () => openCraft()]);
      }
      if (f.kind === 'workbench') out.push(['製作する', () => openCraft()]);
      if (f.kind === 'feeder') out.push([`飼料を補充（${f.feedKg.toFixed(1)}kg）`, () => res(F.refillFeeder(e), (r) => r.msg)]);
      if (f.kind === 'trough' && sim.inventory.bucket?.water > 0) out.push([`水を入れる（${f.liters.toFixed(0)}L）`, () => { F.fillTrough(e, sim.inventory.bucket.water); sim.inventory.bucket.water = 0; sim.recalcWeight(); toast('水を入れた'); }]);
      if (f.kind === 'straw_bed') out.push([`厩肥を回収（汚れ${(f.soil * 100).toFixed(0)}%）`, () => res(F.collectManure(e), '厩肥を回収し、わらを交換した')]);
      if (f.kind === 'beehive') out.push([`採蜜（${f.honeyKg.toFixed(1)}kg）`, () => res(F.harvestHoney(e), (r) => `はちみつ×${r.n}`)]);
      if (f.kind === 'aquarium') out.push([`水槽 ${f.temp.toFixed(1)}℃：${f.fish.map((x) => FISH_BY_ID[x.id].name).join('・') || '空'}`, () => {}]);
      if (f.kind === 'hydro_bed') out.push([`培養液を補充（${f.liters.toFixed(0)}L）`, () => { if (!(sim.inventory.bucket?.water > 0) || !sim.inventory.compost) return toast('水の入ったバケツと堆肥が必要です'); f.liters = Math.min(200, f.liters + sim.inventory.bucket.water); sim.inventory.bucket.water = 0; sim.removeItem('compost', 1); f.nutrient = 0.8; sim.farm.till(e.x, e.z); sim.recalcWeight(); toast('培養液を補充した'); }]);
      if (f.kind === 'drying_rack') { const hangable = Object.keys(sim.inventory).find((k) => k === 'fiber' || k.startsWith('fruit_') || k.startsWith('crop_')); if (hangable) out.push([`${ITEMS[hangable].name}を干す`, () => res(F.hang(e, hangable), '干した')]); if (f.items.length) out.push([`取り込む（${f.items.map((x) => Math.round(x.dry * 100) + '%').join(' ')}）`, () => res(F.takeDried(e), (r) => `${r.n}個取り込んだ`)]); }

      if (f.kind === 'washtub') out.push(['道具を洗う', () => { for (const st of Object.values(sim.inventory)) if (st.dirt) st.dirt = 0; if (held) held.dirt = 0; sim.catchUp(600); toast('道具の汚れを落とした'); }]);
      out.push([`${name}を移動（回収）`, () => res(sim.pickUp(e), '回収した')]);
    } else {
      const m = E.mass(e);
      out.push([`拾う／持つ（${it.name}${(e.qty ?? 1) > 1 ? '×' + e.qty : ''} ${m.toFixed(1)}kg）`, () => res(sim.pickUp(e), (r) => r.msg)]);
      out.push(['押す・転がす', () => res(E.push(e, sim.player.yaw), (r) => `${r.v.toFixed(2)}m/sで動いた`)]);
      if (e.log) for (const [k, n] of [['plank', '板材'], ['beam', '角材'], ['post', '柱材']]) out.push([`製材：${n}`, () => res(sim.sawLog(e, k), (r) => `${ITEMS[r.id].name}×${r.count}（${r.minutes}分）`)]);
      if (sim.inventory.rope) { const post = [...sim.structure.parts.values()].find((p) => (p.kind === 'beam' || p.kind === 'post') && Math.hypot(sim.structure.centerOf(p)[0] - e.x, sim.structure.centerOf(p)[2] - e.z) < 2.5); if (post && m < 200) out.push(['ロープで吊るす', () => { const [x, , z] = sim.structure.centerOf(post); const r = E.tie(e, { x, y: post.y + STORY, z }, 1.5); sim.removeItem('rope', 1); toast(`吊るした（張力 ${(r.tension / 1000).toFixed(2)}kN）`); }]); }
    }
  }
  // ---- 畑・果樹（第62・63章） ----
  const [fx, fz] = frontPos(1.6), F2 = sim.farm, inv = sim.inventory;
  const plot = F2.plotAt(fx, fz);
  if (!plot && (inv.hoe || inv.shovel || sim.settings.freeBuild)) out.push(['耕す', () => res(F2.till(fx, fz), '耕した（pH・養分は土質で決まる）')]);
  if (plot) {
    const cr = plot.crop;
    out.push([`畑 pH${plot.ph.toFixed(1)} 窒素${(plot.n * 100).toFixed(0)}% 雑草${(plot.weeds * 100).toFixed(0)}%${cr ? `｜${CROPS[CROP_INDEX[cr.id]].name}：${CROP_STAGES[cr.stage]} 生育${(cr.biomass * 100).toFixed(0)}%` : ''}`, () => {}]);
    if (!cr) { const seed = Object.keys(inv).find((k) => k.startsWith('cseed_')); if (seed) out.push([`${ITEMS[seed].name}をまく`, () => { const st = inv[seed]; const r = F2.plant(plot, ITEMS[seed].crop, st.traits); if (r.ok) sim.removeItem(seed, 1); res(r, `${ITEMS[seed].name}をまいた${CROPS[CROP_INDEX[ITEMS[seed].crop]].seasons.includes(sim.time.seasonIndex) ? '' : '（播種適期外）'}`); }]); }
    if (cr && cr.stage >= 5) out.push(['収穫する', () => { const r = F2.harvest(plot); if (!r.ok) return toast(r.reason); const unit = ITEMS[`crop_${r.crop}`].mass, n = Math.max(1, Math.round(r.kg / unit)); sim.addItem(`crop_${r.crop}`, n); sim.addItem(`cseed_${r.crop}`, r.seeds); inv[`cseed_${r.crop}`].traits = r.seedTraits; toast(`${CROPS[CROP_INDEX[r.crop]].name} ${r.kg.toFixed(1)}kg（品質${(r.quality * 100).toFixed(0)}%・大きさ${(r.size * 100).toFixed(0)}%${r.rotation < 1 ? '・連作で減収' : ''}）と種${r.seeds}個`); }]);
    if (plot.weeds > 0.1) out.push(['除草', () => { F2.weed(plot); sim.addItem('fiber', 1); sim.catchUp(900); toast('雑草を抜いた'); }]);
    const fert = ['compost', 'manure', 'wood_ash', 'lime'].find((k) => inv[k]?.count > 0);
    if (fert) out.push([`${ITEMS[fert].name}をまく`, () => { F2.fertilize(plot, fert); sim.removeItem(fert, 1); toast(`${ITEMS[fert].name}をまいた（pH${plot.ph.toFixed(1)}・窒素${(plot.n * 100).toFixed(0)}%）`); }]);
    if (inv.watering_can || inv.bucket?.water > 0) out.push(['水やり（8L）', () => { if (!inv.watering_can) { const l = Math.min(8, inv.bucket.water); inv.bucket.water -= l; sim.recalcWeight(); } F2.water(plot, 8); toast(`水をまいた（土壌水分 ${(sim.soil.moisture[F2.cellIdx(plot)] * 100).toFixed(0)}%）`); }]);
  }
  const sap = Object.keys(inv).find((k) => k.startsWith('sapling_'));
  if (sap) out.push([`${ITEMS[sap].name}を植える`, () => { F2.plantTree(fx, fz, ITEMS[sap].fruit); sim.removeItem(sap, 1); toast('苗木を植えた'); }]);
  const tree = F2.trees.find((t) => Math.hypot(t.x - fx, t.z - fz) < 2.5);
  if (tree) {
    const sp = FRUIT_TREES[FRUIT_INDEX[tree.sp]];
    out.push([`${sp.name} 樹齢${tree.age.toFixed(1)}年 花${(tree.flowers * 100).toFixed(0)}% 受粉${(tree.pollinated * 100).toFixed(0)}% 実${tree.fruits}個 熟度${(tree.sugar * 100).toFixed(0)}%`, () => {}]);
    if (inv.shears || inv.saw) out.push(['剪定する', () => res(F2.prune(tree), '剪定した（実が大きく甘くなる）')]);
    if (tree.fruits) out.push(['果実を収穫', () => { const r = F2.harvestTree(tree); if (!r.ok) return toast(r.reason); sim.addItem(`fruit_${r.fruit}`, r.count); toast(`${sp.name}×${r.count}（${r.kg.toFixed(1)}kg・品質${(r.quality * 100).toFixed(0)}%）`); }]);
  }
  // ---- 動物（第65・66章） ----
  const an = sim.animals.nearest(...frontPos(1.5), 3);
  if (an) {
    const sp = SPECIES_BY_ID[an.sp];
    out.push([`${an.name ? an.name + '（' + sp.name + '）' : sp.name}${sim.animals.isAdult(an) ? '' : '・子ども'} ${an.sex === 'f' ? '♀' : '♂'} 好感度${an.affection.toFixed(0)} 空腹${an.hunger.toFixed(0)} ${{ sleep: '睡眠中', eat: '食事中', drink: '水を飲んでいる', wander: '散歩中', idle: 'のんびり', flee: '警戒', come: 'こちらへ', curious: '興味津々', follow_mother: '母親についていく', follow_owner: 'ついてくる' }[an.state] ?? ''}`, () => {}]);
    out.push(['撫でる', () => { sim.animals.pet(an); toast(`${sp.name}を撫でた（好感度${an.affection.toFixed(0)}）`); }]);
    const food = inv[`crop_${an.fav}`] ? `crop_${an.fav}` : inv[`fruit_${an.fav}`] ? `fruit_${an.fav}` : inv[an.fav] ? an.fav : Object.keys(inv).find((k) => ['food', 'feed'].includes(ITEMS[k]?.cat));
    if (food) out.push([`${ITEMS[food]?.name ?? food}をあげる`, () => { const r = sim.animals.feed(an, food.replace(/^(crop_|fruit_)/, '')); sim.removeItem(food, 1); toast(`${r.fav ? '大好物で大喜び！' : '食べた'}（好感度${an.affection.toFixed(0)}${an.name ? '・名前：' + an.name : ''}）`); }]);
    if (inv.groom_brush) out.push(['ブラッシング', () => { sim.animals.brush(an); toast('毛並みが整った'); }]);
    if (sp.product === 'milk' && an.sex === 'f') out.push(['搾乳する', () => { const r = sim.animals.milk(an); if (!r.ok) return toast(r.reason); sim.addItem(r.item, Math.max(1, Math.floor(r.liters))); toast(`${ITEMS[r.item].name}を${r.liters.toFixed(1)}L搾った`); }]);
    if (sp.product === 'egg') out.push(['卵を集める', () => { const r = sim.animals.collectEggs(an); if (!r.ok) return toast(r.reason); sim.addItem(r.item, r.count); toast(`卵を${r.count}個集めた`); }]);
    if (sp.product === 'wool') out.push(['毛刈り', () => { const r = sim.animals.shear(an, !!inv.shears); if (!r.ok) return toast(r.reason); sim.addItem(r.item, Math.max(1, Math.round(r.kg))); toast(`${r.kg.toFixed(1)}kg刈り取った（品質${(r.quality * 100).toFixed(0)}%）`); }]);
  }
  // ---- 釣り（第67章） ----
  const FS = sim.fishing, rod = inv.rod_carbon ? 'carbon' : inv.rod_bamboo ? 'bamboo' : null;
  if (FS.state) {
    const st = FS.state;
    out.push([`釣り：${{ wait: '待機中', nibble: 'ウキがつつかれている…', bite: 'ウキが沈んだ！', fight: `やり取り中 張力${(st.tension / 9.81).toFixed(1)}kg 残り${st.line.toFixed(1)}m` }[st.phase] ?? ''}`, () => {}]);
    if (st.phase === 'bite' || st.phase === 'nibble') out.push(['アワセる', () => res(FS.hook(), '掛かった！')]);
    if (st.phase === 'fight') out.push([st.reeling ? 'リールを止める' : 'リールを巻く', () => FS.reel(!st.reeling)]);
    out.push(['仕掛けを回収', () => FS.retrieve()]);
  } else if (rod && !FS.pending && sim.groundInfo(...frontPos(8)).water > 0.1) out.push(['釣り竿を投げる', () => res(FS.cast(0.8, rod), (r) => `${r.dist.toFixed(0)}m先に投げた`)]);
  if (FS.pending) {
    const f = FS.pending, sp = FISH_BY_ID[f.id];
    out.push([`${sp.name} ${f.weight.toFixed(2)}kg ${(f.length * 100).toFixed(0)}cm`, () => {}]);
    out.push(['逃がす（キャッチ＆リリース）', () => { FS.release(f); FS.pending = null; toast(`${sp.name}を水に返した（通算${FS.released}匹）`); }]);
    const aq = sim.entities.nearest(sim.player.x, sim.player.z, 6, (e) => e.f?.kind === 'aquarium');
    if (aq) out.push(['水槽に入れる', () => { const r = FS.keep(f, aq); if (r.ok) FS.pending = null; res(r, `${sp.name}を水槽に入れた`); }]);
  }
  for (const r of E.ropes) { const x = E.byId(r.a); if (x && Math.hypot(x.x - sim.player.x, x.z - sim.player.z) < 2.5) out.push(['ロープをほどく', () => { E.untie(r); sim.addItem('rope'); toast('ほどいた'); }]); }
  if (part && PARTS[part.type].openable && part.state === 'built') out.push([`${PARTS[part.type].door ? 'ドア' : '窓'}を${part.open ? '閉める' : '開ける'}`, () => { sim.structure.setOpen(part, !part.open); }]);
  if (sim.inventory.bucket?.water > 0) out.push([`水やり（${sim.inventory.bucket.water.toFixed(1)}L）`, () => { const [x, z] = frontPos(1.2); const i = idx(clamp((x / CELL) | 0, 0, SIZE - 1), clamp((z / CELL) | 0, 0, SIZE - 1)); const l = Math.min(5, sim.inventory.bucket.water); sim.soil.addWater(i, l / 1000 / (CELL * CELL) * 10); sim.inventory.bucket.water -= l; sim.recalcWeight(); toast(`${l.toFixed(1)}Lを地面に与えた（土壌水分 ${(sim.soil.moisture[i] * 100).toFixed(0)}%）`); }]);
  if (sim.inventory.bucket && !(sim.inventory.bucket.water > 9)) { const g = sim.groundInfo(...frontPos(1.5)); if (g.water > 0.1) out.push(['バケツで水を汲む', () => { sim.inventory.bucket.water = 10; sim.recalcWeight(); toast('バケツに10L汲んだ'); }]); }
  return out.slice(0, 12);
}
let ctxT = 0;
function renderContext() {
  if (performance.now() - ctxT < 300) return; ctxT = performance.now();
  ctxActions = contextActions();
  const html = ctxActions.map(([n], k) => `<button data-ctx="${k}">${n}${k < 9 ? `<kbd>${k + 1}</kbd>` : ''}</button>`).join('');
  if ($('#ctx').innerHTML !== html) {
    $('#ctx').innerHTML = html;
    document.querySelectorAll('[data-ctx]').forEach((b) => b.onclick = (ev) => { ev.stopPropagation(); ctxActions[+b.dataset.ctx]?.[1](); ctxT = 0; });
  }
}
function afterTimeSkip() { view.updateTerrain(); view.updateWater(); view.updatePlants(); }

function bar(v, max = 100) { return `<span class="bar"><i style="width:${clamp(v / max * 100, 0, 100)}%"></i></span>`; }
let hudT = 0;
function updateHUD() {
  renderContext();
  if (performance.now() - hudT < 250) return; hudT = performance.now();
  const t = sim.time, w = sim.weather, b = sim.body, g = sim.groundInfo(sim.player.x, sim.player.z);
  const pad = (n) => String(n).padStart(2, '0');
  const sky = w.sandstorm ? '砂嵐' : w.precip > 0.05 ? (g.airTemp < 1 ? (w.windSpeed > 12 ? '吹雪' : '雪') : w.precip > 0.7 ? '大雨' : '雨') : w.fog > 0.4 ? '霧' : w.cloudCover > 0.6 ? 'くもり' : '晴れ';
  const moon = ['新月', '三日月', '上弦', '十三夜', '満月', '十六夜', '下弦', '有明'][Math.floor(t.moonPhase() * 8) % 8];
  $('#hud-time').innerHTML = `${t.year}年目 ${t.season} ${t.month}月 第${t.week}週 ${t.dayOfYear + 1}日 <b>${pad(Math.floor(t.hour))}:${pad(t.minute)}:${pad(t.second)}</b><br>` +
    `${sky}${w.rainbow ? ' 🌈虹' : ''}${w.aurora > 0.3 ? ' オーロラ' : ''}　気温 ${g.airTemp.toFixed(1)}℃　湿度 ${(w.humidity * 100).toFixed(0)}%　気圧 ${w.pressure.toFixed(0)}hPa<br>` +
    `風 ${g.wind.toFixed(1)}m/s　日の出 ${t.sunriseHour().toFixed(1)}時 / 日の入り ${t.sunsetHour().toFixed(1)}時　月:${moon}`;
  const room = sim.indoor.roomAt(sim.player.x, sim.player.z, feetY());
  const rs = room ? sim.indoor.state.get(room.id) : null;
  $('#hud-body').innerHTML = `満腹 ${bar(b.hunger)}<br>水分 ${bar(b.hydration)}<br>体温 ${b.coreTemp.toFixed(1)}℃<br>スタミナ ${bar(b.stamina)}<br>疲労 ${bar(b.fatigue)}<br>眠気 ${bar(b.sleepNeed)}<br>濡れ ${bar(b.wetness, 1)}<br>汚れ ${bar(b.dirt)}<br>快適度 ${(rs ? rs.comfort : b.comfort(g.airTemp, g.wind)).toFixed(0)}<br>荷物 ${b.carried.toFixed(1)}/${b.capacity}kg`;
  $('#hud-ground').innerHTML = rs
    ? `🏠室内（${room.cells.length * 4}m²）｜室温 ${rs.T.toFixed(1)}℃（外 ${g.airTemp.toFixed(1)}℃）｜湿度 ${(rs.RH * 100).toFixed(0)}%｜照度 ${rs.lux.toFixed(0)}lx｜換気 ${rs.ach.toFixed(1)}回/h｜残響 ${rs.RT60.toFixed(2)}秒｜騒音 ${rs.noise.toFixed(0)}dB｜熱損失 ${rs.UA.toFixed(0)}W/K${rs.condensation > 0.05 ? `｜窓の結露 ${(rs.condensation * 100).toFixed(0)}%` : ''}${rs.stove ? '｜🔥暖房中' : ''}`
    : `${g.biome}｜地面: ${g.soil}${g.ore !== 'なし' ? `（${g.ore}）` : ''}｜水分 ${(g.moisture * 100).toFixed(0)}%｜地温 ${g.soilTemp.toFixed(1)}℃｜硬さ ${(g.hardness * 100).toFixed(0)}｜地盤強度 ${(g.bearing * 100).toFixed(0)}｜密度 ${g.density.toFixed(0)}kg/m³｜圧縮 ${(g.compaction * 100).toFixed(0)}%` +
    `${g.frozen ? '｜凍土' : ''}${g.mud ? '｜ぬかるみ' : ''}${g.cracked ? '｜ひび割れ' : ''}${g.footprint > 0.002 ? `｜足跡 ${(g.footprint * 100).toFixed(1)}cm` : ''}${g.snow > 0.01 ? `｜積雪 ${(g.snow * 100).toFixed(0)}cm` : ''}${g.water > 0.02 ? `｜水深 ${(g.water * 100).toFixed(0)}cm 水温${g.waterTemp.toFixed(1)}℃ 透明度${(g.clarity * 100).toFixed(0)}%` : ''}${g.ice > 0.005 ? `｜氷厚 ${(g.ice * 100).toFixed(1)}cm` : ''}｜標高 ${g.height.toFixed(1)}m`;
  const held = sim.entities.held();
  const inv = Object.entries(sim.inventory).map(([k, v]) => `${ITEMS[k]?.name ?? k}×${v.count}${v.water ? `(水${v.water.toFixed(0)}L)` : ''}`).join('　') || '（なし）';
  $('#hud-inv').textContent = (held ? `手に持っている物: ${ITEMS[held.item].name}（${sim.entities.mass(held).toFixed(1)}kg）｜` : '') + '所持品: ' + inv;
  $('#hud-events').innerHTML = w.events.slice(-4).map((e) => `・${e.name}`).join('<br>');
  if (build.on) renderBuildInfo();
}

function renderBuildInfo() {
  const pv = build.pv, s = PARTS[build.type];
  const need = sim.structure.recipeFor(build.type, s.fasteners ? sim.structure.chooseFastener(sim.inventory) : null);
  const steps = sim.structure.stepsFor(build.type).map((x) => STEP_INFO[x].name).join('→') || '即時設置';
  let html = `<b>${s.name}</b>（${build.lv + 1}階）<br>材料: ${Object.entries(need).map(([k, n]) => `${ITEMS[k].name}×${n}`).join('、')}<br>工程: ${steps}<br>構造計算モード: ${{ auto: '自動（自動補強）', assist: '補助', manual: '手動（実物理）' }[sim.structure.mode]}<br>`;
  if (pv) html += pv.ok ? `予測利用率 <b style="color:${pv.util > 1 ? '#f66' : pv.util > 0.7 ? '#fc4' : '#8f8'}">${(pv.util * 100).toFixed(0)}%</b>（${pv.mode}）` : `<span style="color:#f99">${pv.reason}</span>`;
  const p = targetPart();
  if (p) {
    const ps = PARTS[p.type];
    html += `<hr><b>対象: ${ps.name}</b> ${p.state === 'built' ? '完成' : `施工中 ${p.step}/${p.steps.length}：次は「${STEP_INFO[p.steps[p.step]].name}」`}<br>` +
      (p.state === 'built' ? `荷重/耐力 ${((p.util ?? 0) * 100).toFixed(0)}%（${p.failMode ?? '-'}）・たわみ ${((p.deform ?? 0) * 100).toFixed(0)}%<br>耐久 ${(p.durability * 100).toFixed(0)}%・含水 ${(p.moisture * 100).toFixed(0)}%・変色 ${(p.weathering * 100).toFixed(0)}%・塗装 ${(p.paint * 100).toFixed(0)}%・防水 ${(p.waterproof * 100).toFixed(0)}%<br>汚れ ${(p.dirt * 100).toFixed(0)}%・苔 ${(p.moss * 100).toFixed(0)}%・摩耗 ${(p.wear * 100).toFixed(0)}%${p.rust ? `・サビ ${(p.rust * 100).toFixed(0)}%` : ''}${ps.glass ? `・窓の汚れ ${(p.windowDirt * 100).toFixed(0)}%` : ''}${p.snowSWE > 0.001 ? `・積雪荷重 ${(p.snowSWE * 9810).toFixed(0)}N/m²` : ''}<br>${p.insulated ? '断熱済 ' : ''}${p.interior ? '内装済 ' : ''}${p.exterior ? '外装済 ' : ''}${p.reinforced ? `補強×${p.reinforced.toFixed(1)} ` : ''}接合: ${{ nail: '釘', screw: 'ネジ', none: 'ほぞ/自重' }[p.fastener] ?? '-'}${p.glued ? '+接着' : ''}` : '');
  }
  $('#build-info').innerHTML = html;
}

// ===== 操作 =====
const actions = {
  dig() { const r = sim.dig(...frontPos(1.6)); toast(`掘削：${r.material} を入手${r.tool ? `（${ITEMS[r.tool].name}）` : '（素手・少量）'}`); view.updateTerrain(true); },
  fill() { const r = sim.fill(...frontPos(1.6)); toast(r ? `${r.material}で埋め戻しました` : '埋める土がありません'); view.updateTerrain(true); },
  fell() {
    const [x, z] = frontPos(1.5); const r = sim.fellNearest(x, z, sim.player.yaw);
    if (!r) return toast('近くに伐採できる植物がありません');
    if (r.needTool) return toast('木を伐るには斧が必要です（石・枝・植物繊維で石斧を製作）');
    toast(r.log ? `${SPECIES[r.plant.sp].name}を伐採（${r.minutes ?? 0}分）：受け口の方向へ倒れました（樹高${r.plant.h.toFixed(1)}m・年輪${r.log.rings}本・丸太${sim.entities.mass(r.entity).toFixed(0)}kg）` : `${SPECIES[r.plant.sp].name}を刈り取りました`);
    view.updatePlants();
  },
  plant() { const r = sim.plantSeed(...frontPos(1.2), selectedSeed); toast(r ? `${ITEMS['seed_' + selectedSeed].name}を植えました（水分と温度が揃うと発芽）` : `${ITEMS['seed_' + selectedSeed].name}を持っていません`); },
  gather() { const r = sim.gather(...frontPos(1.5)); toast(r ? r.msg : '採取できる実・草・樹液がありません'); },
  eat() {
    const id = Object.keys(sim.inventory).find((k) => ITEMS[k]?.cat === 'food');
    if (!id) return toast('食べられる物がありません（木の実などを採取）');
    sim.removeItem(id, 1); sim.body.eat(ITEMS[id]); toast(`${ITEMS[id].name}を食べました`);
  },
  drink() {
    const g = sim.groundInfo(...frontPos(1.5)), g2 = sim.groundInfo(sim.player.x, sim.player.z);
    if (g.water >= 0.03 || g2.water >= 0.03) { sim.body.drink(30); return toast('水を飲みました'); }
    if (sim.inventory.bucket?.water > 0.3) { sim.inventory.bucket.water -= 0.3; sim.body.drink(25); sim.recalcWeight(); return toast('バケツの水を飲みました'); }
    toast('近くに水がありません');
  },
  sleep() {
    const g = sim.groundInfo(sim.player.x, sim.player.z), sun = sim.time.sunPosition();
    const q = sim.body.constructor.sleepQuality({ bed: 0.15, roomTemp: g.airTemp, light: sun.altitude > 0 ? 1 : 0, noise: Math.min(1, sim.weather.windSpeed / 15 + sim.weather.precip) });
    sim.catchUp(8 * 3600); sim.body.sleep(8, q); afterTimeSkip();
    toast(`地面で8時間眠りました（睡眠の質 ${(q * 100).toFixed(0)}%。ベッドの方がよく眠れます）`);
  },
  wash() { const g = sim.groundInfo(sim.player.x, sim.player.z); if (g.water < 0.2) return toast('体を洗うには水辺に入ってください'); sim.body.wash(); toast('体を洗いました'); },
  view() { view.view = view.view === 'first' ? 'third' : 'first'; },
  save() { doSave(false); },
  settings() { $('#settings').classList.toggle('open'); refreshGenList(); },
  build() { build.on = !build.on; $('#build').classList.toggle('open', build.on); toast(build.on ? '建築モード：緑=安全／黄=余裕少／赤=耐力不足' : '建築モード終了'); },
  craft() { openCraft(); },
  callAnimals() { const n = sim.animals.call(sim.player.x, sim.player.z); toast(n ? `${n}匹が呼びかけに反応した` : '反応する動物がいません（なついた動物だけが来ます）'); },
  place() {
    if (!build.on) return;
    const r = sim.structure.place(build.type, build.pos);
    res(r, (x) => x.part.state === 'built' ? `${PARTS[build.type].name}を設置${x.events?.length ? '：' + x.events.join('、') : ''}` : `${PARTS[build.type].name}の施工を開始（「作業」で工程を進める）`);
  },
  work() { const p = targetPart(); if (!p) return toast('対象の部品がありません'); const r = sim.structure.work(p); res(r, (x) => `${x.step}を完了（${x.minutes}分）${x.done ? '：完成！' : ''}${x.events?.length ? '：' + x.events.join('、') : ''}`); afterTimeSkip(); },
  removePart() { const p = targetPart(); if (!p) return toast('対象の部品がありません'); const ev = sim.structure.remove(p); toast(`${PARTS[p.type].name}を撤去（材料の約7割を回収）${ev.length ? '：' + ev.join('、') : ''}`); },
};
for (const k of ['insulate', 'waterproof', 'paint', 'interior', 'exterior', 'clean', 'repair']) actions['fin_' + k] = () => { const p = targetPart(); if (!p) return toast('対象の部品がありません'); res(sim.structure.finish(p, k), (x) => `施工完了（${x.minutes}分）`); };

function openCraft() { $('#craft').classList.toggle('open'); buildCraftList(); }
function buildCraftList() {
  const list = Object.values(RECIPES).map((r) => {
    const c = sim.canCraft(r.id), it = ITEMS[r.out[0]];
    return `<button class="recipe ${c.ok ? 'ok' : ''}" data-recipe="${r.id}" title="${c.reason ?? ''}"><b>${it.name}${r.out[1] > 1 ? '×' + r.out[1] : ''}</b><small>${Object.entries(r.in).map(([k, n]) => `${ITEMS[k].name}×${n}`).join(' ')}${r.station ? `｜${r.station === 'workbench' ? '作業台' : `炉${r.heat}℃`}` : ''}｜${Math.round(r.time / 60)}分</small>${c.ok ? '' : `<small class="ng">${c.reason}</small>`}</button>`;
  }).join('');
  const tools = Object.entries(sim.inventory).filter(([k]) => ITEMS[k]?.cat === 'tool').map(([k, st]) => `${ITEMS[k].name} 耐久${Math.round((st.dur ?? 0) / ITEMS[k].maxDurability * 100)}%${ITEMS[k].sharp ? ` 切れ味${Math.round((st.sharp ?? 1) * 100)}%` : ''} 速さ${toolSpeed(k, st).toFixed(2)}`).join('<br>');
  const furn = Object.keys(sim.inventory).filter((k) => ITEMS[k]?.cat === 'furniture').map((k) => `<button data-placefurn="${k}">${ITEMS[k].name}を設置</button>`).join('');
  $('#craft-list').innerHTML = list; $('#craft-tools').innerHTML = (tools || '道具なし') + (sim.inventory.whetstone ? '<br><button id="btn-sharpen">刃物を研ぐ</button>' : '') + (furn ? '<br>' + furn : '');
  document.querySelectorAll('[data-recipe]').forEach((b) => b.onclick = () => { res(sim.craft(b.dataset.recipe), (r) => r.minutes != null ? `${ITEMS[RECIPES[b.dataset.recipe].out[0]].name}を製作（${r.minutes}分）` : '炉で作業を開始しました（必要温度に達すると進みます）'); afterTimeSkip(); buildCraftList(); });
  document.querySelectorAll('[data-placefurn]').forEach((b) => b.onclick = () => { res(sim.furniture.place(b.dataset.placefurn), '設置しました'); buildCraftList(); });
  const sh = $('#btn-sharpen'); if (sh) sh.onclick = () => { res(sim.sharpenTools(), (r) => `${r.n}本の刃物を研いだ`); buildCraftList(); };
}
function buildPartList() {
  $('#part-list').innerHTML = Object.entries(PARTS).map(([k, p]) => `<button data-part="${k}" class="${k === build.type ? 'sel' : ''}">${p.name}</button>`).join('');
  document.querySelectorAll('[data-part]').forEach((b) => b.onclick = () => { build.type = b.dataset.part; buildPartList(); pvTimer = 0; });
  $('#lv-label').textContent = `${build.lv + 1}階`;
}

const KEYMAP = { KeyL: 'callAnimals', KeyF: 'dig', KeyR: 'fill', KeyE: 'fell', KeyT: 'plant', KeyG: 'gather', KeyQ: 'eat', KeyX: 'drink', KeyZ: 'sleep', KeyB: 'wash', KeyV: 'view', KeyP: 'save', Escape: 'settings', Tab: 'build', KeyK: 'craft' };
const BUILD_KEYMAP = { KeyF: 'place', KeyE: 'work', KeyX: 'removePart' };
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  if (e.code === 'Tab') e.preventDefault();
  keys.add(e.code);
  if (!sim || e.repeat) return;
  if (/^Digit[1-9]$/.test(e.code)) { ctxActions[+e.code.slice(5) - 1]?.[1](); ctxT = 0; return; }
  if (build.on && BUILD_KEYMAP[e.code]) return actions[BUILD_KEYMAP[e.code]]();
  if (build.on && (e.code === 'PageUp' || e.code === 'PageDown')) { build.lv = clamp(build.lv + (e.code === 'PageUp' ? 1 : -1), 0, 3); buildPartList(); return; }
  if (KEYMAP[e.code]) actions[KEYMAP[e.code]]();
  if (e.code === 'Space' && !sim.settings.flight && vy === 0) vy = 3.2;
});
addEventListener('keyup', (e) => keys.delete(e.code));
document.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); actions[b.dataset.act](); }));
$('#lv-up').onclick = () => { build.lv = Math.min(3, build.lv + 1); buildPartList(); };
$('#lv-down').onclick = () => { build.lv = Math.max(0, build.lv - 1); buildPartList(); };

function bindPointer(canvas) {
  canvas.addEventListener('click', () => { if (!matchMedia('(pointer: coarse)').matches) canvas.requestPointerLock?.(); });
  addEventListener('mousemove', (e) => {
    if (document.pointerLockElement !== canvas) return;
    sim.player.yaw += e.movementX * 0.0025; sim.player.pitch = clamp(sim.player.pitch - e.movementY * 0.0025, -1.45, 1.45);
  });
  canvas.addEventListener('mousedown', (e) => { if (document.pointerLockElement === canvas && build.on && e.button === 0) actions.place(); });
  canvas.addEventListener('touchstart', (e) => {
    for (const t of e.changedTouches) {
      if (t.clientX < innerWidth / 2 && touch.move.id === null) { touch.move.id = t.identifier; touch.move.ox = t.clientX; touch.move.oy = t.clientY; }
      else if (touch.look.id === null) { touch.look.id = t.identifier; touch.look.x = t.clientX; touch.look.y = t.clientY; }
    }
    e.preventDefault();
  }, { passive: false });
  canvas.addEventListener('touchmove', (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === touch.move.id) { touch.move.x = clamp((t.clientX - touch.move.ox) / 50, -1, 1); touch.move.y = clamp((t.clientY - touch.move.oy) / 50, -1, 1); touch.sprint = Math.hypot(t.clientX - touch.move.ox, t.clientY - touch.move.oy) > 90; }
      if (t.identifier === touch.look.id) { sim.player.yaw += (t.clientX - touch.look.x) * 0.005; sim.player.pitch = clamp(sim.player.pitch - (t.clientY - touch.look.y) * 0.005, -1.45, 1.45); touch.look.x = t.clientX; touch.look.y = t.clientY; }
    }
    e.preventDefault();
  }, { passive: false });
  const end = (e) => { for (const t of e.changedTouches) { if (t.identifier === touch.move.id) { touch.move = { x: 0, y: 0, id: null }; touch.sprint = false; } if (t.identifier === touch.look.id) touch.look.id = null; } };
  canvas.addEventListener('touchend', end); canvas.addEventListener('touchcancel', end);
}

// ===== 設定（第97章・第99章） =====
const TOGGLES = [['hunger', '空腹'], ['thirst', '水分'], ['bodyTemperature', '体温'], ['fatigue', '疲労'], ['sleep', '睡眠'], ['carryWeight', '重量'], ['durability', '耐久度'], ['foodSpoilage', '食料の腐敗'], ['timeFlow', '時間経過'], ['seasons', '季節変化'], ['realTimeClock', '現実時間と連動'], ['infiniteItems', '無限アイテム'], ['flight', '飛行（Space/C）'], ['freeBuild', '自由建築（材料・道具不要）'], ['directControl', '直接操作（蛇口・引き出しを段階的に操作）'], ['p2p', 'P2P通信'], ['cameraShake', '歩行時の揺れ']];
const DISASTERS = [['heavyRain', '大雨'], ['strongWind', '強風'], ['blizzard', '吹雪（屋根の大雪）'], ['sandstorm', '砂嵐'], ['flood', '洪水・増水'], ['avalanche', '雪崩'], ['landslide', '地滑り'], ['lightning', '落雷・倒木'], ['wildfire', '自然火災']];
function buildSettings() {
  const s = sim.settings;
  $('#set-level').innerHTML = REALISM_LEVELS.map((l) => `<option value="${l.id}" ${l.id === s.realismLevel ? 'selected' : ''}>LEVEL ${l.id}：${l.name}</option>`).join('');
  $('#set-level').onchange = (e) => { const lv = +e.target.value; const keep = { fov: s.fov, graphics: s.graphics, timeScale: s.timeScale }; sim.settings = Object.assign(defaultSettings(lv), keep); buildSettings(); toast(`リアル度 LEVEL ${lv}：${REALISM_LEVELS[lv - 1].name}`); };
  $('#set-toggles').innerHTML = TOGGLES.map(([k, n]) => `<label><input type="checkbox" data-k="${k}" ${s[k] ? 'checked' : ''}> ${n}</label>`).join('');
  $('#set-disasters').innerHTML = DISASTERS.map(([k, n]) => `<label><input type="checkbox" data-d="${k}" ${s.disasters[k] ? 'checked' : ''}> ${n}</label>`).join('');
  document.querySelectorAll('[data-k]').forEach((c) => c.onchange = () => { sim.settings[c.dataset.k] = c.checked; });
  document.querySelectorAll('[data-d]').forEach((c) => c.onchange = () => { sim.settings.disasters[c.dataset.d] = c.checked; });
  $('#set-timescale').value = s.timeScale; $('#set-timescale').onchange = (e) => { sim.settings.timeScale = clamp(+e.target.value, 1, 3600); };
  $('#set-fov').value = s.fov; $('#set-fov').oninput = (e) => { sim.settings.fov = +e.target.value; };
  $('#set-graphics').value = s.graphics; $('#set-graphics').onchange = (e) => { sim.settings.graphics = e.target.value; startRenderer(); };
  $('#set-seed').innerHTML = SPECIES.map((sp) => `<option value="${sp.id}" ${sp.id === selectedSeed ? 'selected' : ''}>${sp.name}</option>`).join('');
  $('#set-seed').onchange = (e) => { selectedSeed = e.target.value; };
  $('#btn-export').onclick = async () => { const blob = await exportCompressed(serialize(sim)); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `wild-survival-${sim.seed}.wsg`; a.click(); };
  $('#btn-import').onclick = () => $('#file-import').click();
  $('#file-import').onchange = async (e) => { try { const text = await importCompressed(e.target.files[0]); sim = deserialize(text); startRenderer(); buildSettings(); toast('セーブデータを読み込みました'); } catch (err) { toast('読み込み失敗: ' + err.message); } };
  $('#btn-new').onclick = () => { if (!confirm('新しいワールドを生成しますか？（現在のワールドはセーブ世代に残ります）')) return; doSave(false).then(() => { const seed = +($('#new-seed').value || (Math.random() * 1e9 | 0)); sim = new Simulation({ seed, settings: sim.settings }); startRenderer(); toast(`シード ${seed} で生成しました`); }); };
  $('#btn-dup').onclick = async () => { await saves.duplicate('copy-' + Date.now()); toast('ワールドを複製しました'); };
  $('#seed-label').textContent = sim.seed;
}
async function refreshGenList() {
  const gens = await saves.listGenerations();
  $('#gen-list').innerHTML = gens.map((g) => `<li>第${g.generation + 1}世代 ${g.ok ? '✔' : '✖破損'} ${g.savedAt ? new Date(g.savedAt).toLocaleString() : ''} ${(g.size / 1024).toFixed(0)}KB ${g.ok ? `<button data-gen="${g.generation}">復元</button>` : ''}</li>`).join('') || '<li>セーブなし</li>';
  document.querySelectorAll('[data-gen]').forEach((b) => b.onclick = async () => { const t = await storage.get(saves.key(+b.dataset.gen)); sim = deserialize(t); startRenderer(); buildSettings(); toast(`第${+b.dataset.gen + 1}世代から復元しました`); });
}
addEventListener('visibilitychange', () => { if (document.hidden && sim) doSave(true); });

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('./sw.js').catch(() => {});
window.__wsg = { get sim() { return sim; }, actions, build, contextActions };
boot();
