// WILD SURVIVAL GOD — エントリポイント（入力・HUD・建築・製作・家具操作・設定・オートセーブ）
import { Simulation } from './sim/simulation.js';
import { WorldRenderer, detectQuality } from './render/renderer.js';
import { SaveManager, IDBStorage, MemoryStorage, serialize, exportCompressed, importCompressed, deserialize, AUTOSAVE_INTERVAL_MS } from './save/save.js';
import { REALISM_LEVELS, defaultSettings } from './core/config.js';
import { SPECIES } from './sim/plants.js';
import { SIZE, CELL, idx } from './sim/world.js';
import { ITEMS } from './sim/items.js';
import { RECIPES, toolSpeed, keyName } from './sim/crafting.js';
import { PARTS, STEP_INFO, STORY, keyOf } from './sim/structure.js';
import { clamp } from './core/rng.js';
import { CROPS, CROP_INDEX, CROP_STAGES, FRUIT_TREES, FRUIT_INDEX } from './sim/farming.js';
import { SPECIES_BY_ID } from './sim/animals.js';
import { FISH_BY_ID } from './sim/fishing.js';
import { AudioEngine, footstepSurface } from './audio/audio.js';
import { COOKWARE, CUTS, isUsable } from './sim/food.js';
import { DISH_ID } from './sim/items.js';
import { FABRICS, GARMENTS, garmentProps, wash as washGarment, repair as repairGarment } from './sim/clothing.js';
import { LIFESTYLES, applyLifestyle } from './sim/lifestyle.js';
import { DEVICES as POWER_DEVICES } from './sim/power.js';
import { FIXTURES as PLUMB } from './sim/plumbing.js';
import { MACHINES, DRIVES, PART_NAMES } from './sim/machines.js';
import { VEHICLE_TYPES, BOAT_TYPES } from './sim/vehicles.js';
import { Host, Guest, NET_ACTIONS, MAX_PLAYERS } from './net/protocol.js';
import { hostInvite, guestJoin, decodeSDP, qrDataURL, scanQR } from './net/webrtc.js';
import { Avatar } from './render/avatar.js';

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
  netTick();
  if (net.mode === 'guest') { if (!net.guest?.sim) return; terrainTimer += 0.1; if (terrainTimer > 1) { view.updateTerrain(true); view.updatePlants(); view.updateWater(); terrainTimer = 0; } return; } // 参加者は世界を計算せず、ホストの状態を表示
  sim.step(0.1, playerState);
  const fe = sim.fishing.lastEvent; if (fe) { sim.fishing.lastEvent = null; if (fe.event === 'landed') { sim.fishing.pending = fe.fish; toast(`${FISH_BY_ID[fe.fish.id].name}が釣れた！ ${fe.fish.weight.toFixed(2)}kg`); } else toast('糸が切れて魚は逃げていった'); }
  terrainTimer += 0.1; waterTimer += 0.1; plantTimer += 0.1;
  if (waterTimer > 0.5) { view.updateWater(); waterTimer = 0; }
  if (terrainTimer > 2) { view.updateTerrain(); terrainTimer = 0; }
  if (plantTimer > 0.3) { view.updatePlants(); plantTimer = 0; }
  if (performance.now() - lastSave > AUTOSAVE_INTERVAL_MS) { lastSave = performance.now(); doSave(true); }
}
async function doSave(auto = false) {
  if (net.mode === 'guest') { if (!auto) toast('参加中はホストが世界を保存します（セーブ保護）'); return; }
  if (net.mode === 'host') net.host.persist();
  try { const n = await saves.save(sim, { auto }); toast(`${auto ? 'オートセーブ' : 'セーブ'}完了（${(n / 1024).toFixed(0)}KB）`); }
  catch (e) { toast('セーブ失敗: ' + e.message); }
}

let last = performance.now();
function loop(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  const px = sim.player.x, pz = sim.player.z;
  if (view.freeCam) updateFreeCam(dt); else updatePlayer(dt);
  const spd = Math.hypot(sim.player.x - px, sim.player.z - pz) / Math.max(dt, 1e-3);
  updateBuildTarget();
  updateHUD();
  try { audioTick(dt); } catch (err) { console.warn(err); }
  view.avatar.setTool(heldToolId());
  if (net.mode !== 'solo') syncRemoteAvatars(dt);
  view.render(dt, { bob: sim.settings.cameraShake ? Math.sin(bobT) * 0.04 : 0, avatar: avatarState(spd) });
  $('#drops').style.opacity = sim.weather.precip > 0.1 && !sim.indoor.roomAt(sim.player.x, sim.player.z, feetY()) && sim.player.pitch > -0.3 && !view.underwater && sim.airT[sim.playerCell()] > 1 ? Math.min(0.8, sim.weather.precip) : 0;
  $('#underwater').style.opacity = view.underwater ? 1 : 0;
  view.adapt(dt * 1000);
  requestAnimationFrame(loop);
}

function heldToolId() { const order = ['iron_axe', 'stone_axe', 'shovel', 'hoe', 'hammer', 'saw', 'pickaxe', 'rod_carbon', 'rod_bamboo']; return sim.entities.held() ? null : order.find((k) => sim.inventory[k]) ?? null; }
function updateFreeCam(dt) { const c = view.freeCam, sp = keys.has('ShiftLeft') ? 20 : 6; let mx = 0, mz = 0; if (keys.has('KeyW')) mz += 1; if (keys.has('KeyS')) mz -= 1; if (keys.has('KeyA')) mx -= 1; if (keys.has('KeyD')) mx += 1; mx += touch.move.x; mz -= touch.move.y; c.x += (mx * Math.cos(c.yaw) + mz * Math.sin(c.yaw) * Math.cos(c.pitch)) * sp * dt; c.z += (mx * Math.sin(c.yaw) - mz * Math.cos(c.yaw) * Math.cos(c.pitch)) * sp * dt; c.y += (mz * Math.sin(c.pitch) + (keys.has('Space') ? 1 : 0) - (keys.has('KeyC') ? 1 : 0)) * sp * dt; }
function frontPos(d) { return [sim.player.x + Math.sin(sim.player.yaw) * d, sim.player.z - Math.cos(sim.player.yaw) * d]; }
function feetY() { return sim.player.y - 1.65; }
function groundAt(x, z) {
  const i = idx(clamp((x / CELL) | 0, 0, SIZE - 1), clamp((z / CELL) | 0, 0, SIZE - 1));
  // 地下：空洞セルの床。岩盤セルへは進めない
  const U = sim.underground, f0 = feetY();
  if (U.isOpen(i) && f0 > U.floorY[i] - 1 && f0 < U.floorY[i] + 2.6 && f0 < sim.world.height[i] - 1) return U.floorY[i] + U.water[i] * 0.3;
  if (U.inside && !U.isOpen(i) && f0 < sim.world.height[i] - 1) return Infinity;
  let g = sim.heightAt(x, z) + sim.weather.snowDepth(i) * 0.7 - sim.soil.footprint[i];
  const s = sim.structure.surfaceAt(x, z, feetY() + 0.4); // 床・基礎の上を歩ける（段差40cmまで）
  if (s != null && s > g) g = s;
  for (const e of sim.entities.list) if (e.state === 'free' && Math.abs(e.x - x) < sim.entities.radius(e) * 0.8 && Math.abs(e.z - z) < sim.entities.radius(e) * 0.8) { const top = e.y + sim.entities.halfHeight(e); if (top > g && top < feetY() + 0.45) g = top; }
  return g;
}

function updatePlayer(dt) {
  const p = sim.player, s = sim.settings;
  if (sim.vehicles.driving) { sim.vehicleInput = { throttle: (keys.has('KeyW') || touch.move.y < -0.3) ? 1 : 0, brake: (keys.has('KeyS') || touch.move.y > 0.3) ? 1 : 0, steer: (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0) + touch.move.x, reverse: keys.has('KeyR'), oars: true }; const v = sim.vehicles.driving; if (sim.settings.cameraShake) bobT += dt * Math.abs(v.v); audio.enabled && !v.boat && audio.engine('veh' + v.id, [v.x, v.y, v.z], v.rpm, v.throttle); return; }
  sim.underground.inside = sim.underground.playerInside(p);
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
    climbing = false;
    if (slope > 1.4 && !s.flight && !inWater && !blocked && keys.has('Space') && sim.body.stamina > 8) { climbing = true; p.x += dx * 0.3; p.z += dz * 0.3; p.y = Math.max(p.y, sim.heightAt(p.x, p.z) + 1.65); sim.body.stamina = Math.max(0, sim.body.stamina - dt * 12); } // 岩登り：スタミナを使ってゆっくり登る
    else if ((slope > 1.4 && !s.flight && !inWater) || blocked) { /* 急斜面・壁は通れない */ }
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
  // はしご：はしごのあるマスでは上下に移動できる
  const lad = [...sim.structure.parts.values()].find((q) => q.kind === 'ladder' && q.state === 'built' && Math.floor(p.x / CELL) === q.cx && Math.floor(p.z / CELL) === q.cz && feetY() > q.y - 0.5 && feetY() < q.y + STORY + 0.2);
  p.onLadder = !!lad;
  if (lad && (keys.has('KeyW') || keys.has('Space') || touch.move.y < -0.5)) { p.y += 1.2 * dt; vy = 0; return; }
  if (lad && keys.has('KeyC')) { p.y -= 1.2 * dt; vy = 0; if (feetY() > ground + 0.1) return; }
  // 地下室へ降りる・上がる
  { const U = sim.underground, ci = U.cellOf(p.x, p.z); if (U.open[ci] === 3) { if (keys.has('KeyC') && feetY() > U.floorY[ci] + 0.1) { p.y = Math.max(U.floorY[ci] + 1.65, p.y - 1.5 * dt); vy = 0; return; } if (keys.has('Space') && U.inside) { p.y += 1.5 * dt; vy = 0; return; } } }
  // 潜水：Cで潜る。スタミナが減ると自動で浮上（溺れることはない）
  diving = inWater && keys.has('KeyC') && sim.body.stamina > 15;
  if (diving) sim.body.stamina = Math.max(0, sim.body.stamina - dt * 6);
  const target = p.sitting ? ground + 1.1 : inWater ? (diving ? Math.max(ground + 0.5, waterSurf - 1.8) : waterSurf + 0.3) : ground + 1.65;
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
      // ---- 電気・水道・機械（第74〜77章） ----
      if (f.power) {
        const D = POWER_DEVICES[f.power];
        const st = D.role === 'gen' ? `発電 ${Math.round(f.output ?? 0)}W${f.power === 'generator' ? ` 燃料${(f.fuel ?? 0).toFixed(1)}L` : ''}` : f.power === 'battery' ? `残量 ${Math.round((f.soc ?? f.wh / 5000) * 100)}%` : f.power === 'power_panel' ? `発電${Math.round(f.genW ?? 0)}W 消費${Math.round(f.useW ?? 0)}W ${(f.amps ?? 0).toFixed(1)}A${f.tripped ? ' 遮断中' : ''}${f.shed ? ` 停止${f.shed}台` : ''} 累計${(sim.power.meter.genWh / 1000).toFixed(1)}kWh` : `${f.on ? 'ON' : 'OFF'}${f.on ? (f.powered ? ` ${Math.round(f.voltage ?? 0)}V` : ' 電力不足') : ''}`;
        out.push([`${ITEMS[e.item].name}：${st}`, () => {}]);
        if (D.role === 'load' || f.power === 'generator') out.push([f.on ? 'スイッチを切る' : 'スイッチを入れる', () => { f.on = !f.on; }]);
        if (f.power === 'power_panel' && f.tripped) out.push(['ブレーカーを戻す', () => { f.tripped = false; }]);
        if (f.power === 'generator') out.push(['燃料を入れる', () => res(F.addFuel(e), (r) => r.msg)]);
        if (f.power === 'washing_machine') out.push([f.cycle > 0 ? `洗濯中 残り${Math.round(f.cycle / 60)}分` : '洗濯を始める（50L・45分）', () => { const tank = sim.plumbing.components().find((c) => c.includes(e))?.find((t) => t.f.water === 'water_tank' && t.f.liters > 50); if (!tank && !sim.settings.infiniteItems) return toast('水道（50L以上の貯水タンク）につないでください'); if (tank) tank.f.liters -= 50; f.on = true; f.cycle = 2700; toast('洗濯を始めた（電気が必要）'); }]);
        if (f.power === 'electric_stove') out.push([e._cook ? '料理中' : '料理する', () => openCook(e)]);
        out.push(['配線する（銅線）', () => linkMode('power', e)]);
      }
      if (f.water) {
        const W = PLUMB[f.water];
        out.push([`${ITEMS[e.item].name}${f.liters != null ? ` ${Math.round(f.liters)}L` : ''}${f.flow ? ` 流量${f.flow.toFixed(1)}L/分 ${(f.bar ?? 0).toFixed(2)}bar` : ''}${f.waterT ? ` ${f.waterT.toFixed(0)}℃` : ''}${f.turbidity > 0.1 ? ' 濁り' : ''}`, () => {}]);
        if (W.role === 'tap') out.push([f.open ? `蛇口を閉める（${Math.round(f.open * 100)}%）` : '蛇口を開ける', () => { f.open = sim.settings.directControl ? (f.open >= 1 ? 0 : (f.open ?? 0) + 0.25) : (f.open ? 0 : 1); }]);
        if (f.water === 'sink' && (f.flow > 0 || sim.settings.infiniteItems)) out.push(['水を飲む', () => { sim.body.drink(30); toast((f.turbidity ?? 0) > 0.1 ? '少し濁った水を飲んだ（ろ過器で透明になる）' : '水を飲んだ'); }]);
        if ((f.water === 'shower' || f.water === 'bathtub') && f.flow > 0) out.push([f.water === 'bathtub' ? '入浴する' : 'シャワーを浴びる', () => { sim.body.dirt = 0; sim.body.fatigue = Math.max(0, sim.body.fatigue - 20); sim.catchUp(1200); toast('さっぱりした（汚れと疲労が取れた）'); }]);
        if (f.water === 'hand_pump' || f.water === 'well') out.push(['ポンプを押す（約10L）', () => res(sim.plumbing.manualPump(e), (r) => `${r.liters}L汲み上げた${r.toTank ? '（タンクへ）' : ''}`)]);
        if (f.water === 'water_pump') out.push([`自動運転 ${f.auto === false ? 'OFF' : 'ON'}`, () => { f.auto = f.auto === false; }]);
        out.push(['配管する（鉄管）', () => linkMode('water', e)]);
      }
      if (f.machine) {
        const P = f.parts;
        out.push([`${MACHINES[f.type].name} ${f.on ? '運転' : '停止'}${f.overheat ? '（過熱停止）' : ''} ${Math.round(f.rpm)}rpm ${(f.torque ?? 0).toFixed(1)}Nm ${Math.round(f.temp)}℃ 潤滑${Math.round(f.lube * 100)}%${f.slip > 0.01 ? ` 滑り${Math.round(f.slip * 100)}%` : ''}`, () => {}]);
        out.push([`駆動：${DRIVES[f.drive].name}`, () => { const ks = Object.keys(DRIVES); let nx = f.drive; for (let k = 0; k < ks.length; k++) { nx = ks[(ks.indexOf(nx) + 1) % ks.length]; if (!ITEMS[nx] || sim.inventory[nx] || sim.settings.infiniteItems) break; } if (nx === f.drive) return toast('交換できる駆動源（モーター・エンジン）を持っていません'); if (ITEMS[f.drive]) sim.addItem(f.drive, 1); if (ITEMS[nx] && !sim.settings.infiniteItems) sim.removeItem(nx, 1); f.drive = nx; f.power = DRIVES[nx].kind === 'motor' ? 'machine' : undefined; if (DRIVES[nx].kind === 'engine') f.fuel = f.fuel ?? 0; toast(`駆動源を${DRIVES[nx].name}に付け替えた`); }]);
        out.push([f.on ? '停止する' : '運転する', () => { f.on = !f.on; }]);
        out.push([`摩耗 軸受${Math.round(P.bearing * 100)}% 歯車${Math.round(P.gear * 100)}% ベルト${Math.round(P.belt * 100)}% 軸${Math.round(P.shaft * 100)}%`, () => {}]);
        if (sim.inventory.lubricant) out.push(['注油する', () => { sim.factory.lubricate(f); sim.removeItem('lubricant', 1); toast('注油した'); }]);
        for (const [part, item] of [['bearing', 'bearing'], ['belt', 'v_belt'], ['gear', 'gearbox'], ['shaft', 'drive_shaft']]) if (P[part] > 0.3 && sim.inventory[item]) out.push([`${PART_NAMES[part]}を交換`, () => { sim.factory.replacePart(f, part); sim.removeItem(item, 1); sim.catchUp(1800); toast(`${PART_NAMES[part]}を新品に交換した`); }]);
        if (DRIVES[f.drive].kind === 'engine') out.push([`燃料を入れる（${(f.fuel ?? 0).toFixed(1)}L）`, () => res(F.addFuel(e), (r) => r.msg)]);
        if (DRIVES[f.drive].kind === 'manual') out.push(['ハンドルを回す（10秒）', () => { f.cranking = true; setTimeout(() => { f.cranking = false; }, 10000); sim.body.fatigue += 2; }]);
        if (f.type === 'sawmill') out.push([`製品：${{ plank: '板材', beam: '角材', post: '柱材' }[f.product ?? 'plank']}`, () => { const o = ['plank', 'beam', 'post']; f.product = o[(o.indexOf(f.product ?? 'plank') + 1) % 3]; }]);
        if (f.type === 'sorter') out.push([`仕分け：${f.filter ? (ITEMS[f.filter]?.name ?? f.filter) : 'すべて右'}`, () => { const o = [null, 'lumber', 'raw', 'food', 'metal']; f.filter = o[(o.indexOf(f.filter ?? null) + 1) % o.length]; }]);
        if (f.outputId) out.push([`生産目標：${ITEMS[f.outputId]?.name} ${sim.factory.targets[f.outputId] ?? '上限なし'}（在庫${sim.factory.stock[f.outputId] ?? 0}）`, () => { const t = sim.factory.targets; t[f.outputId] = t[f.outputId] == null ? 50 : t[f.outputId] >= 500 ? undefined : t[f.outputId] * 2; }]);
        out.push(['向きを変える', () => { e.yaw += Math.PI / 2; }]);
        if (f.power) out.push(['配線する（銅線）', () => linkMode('power', e)]);
      }
      if (f.sensor) {
        out.push([`${ITEMS[e.item].name}：${sim.factory.readSensor(e) ? 'ON' : 'OFF'}${f.sensor === 'timer' ? `（${f.from}時〜${f.to}時）` : f.sensor === 'switch' ? '' : `（しきい値${f.threshold}）`}`, () => { if (f.sensor === 'switch') f.on = !f.on; else if (f.sensor === 'timer') { f.from = (f.from + 1) % 24; } else f.threshold = (f.threshold + 10) % 110; }]);
        out.push(['機器と連携（制御）', () => linkMode('control', e)]);
      }
      if (f.kind === 'warehouse') out.push([`在庫：${Object.entries(f.items).slice(0, 6).map(([k, n]) => `${ITEMS[k]?.name}×${n}`).join(' ') || '空'}`, () => { for (const [k, n] of Object.entries(f.items)) sim.addItem(k, n); f.items = {}; toast('倉庫から取り出した'); }]);
      if (f.kind === 'fridge' || f.kind === 'freezer') out.push([`庫内 ${f.temp.toFixed(1)}℃（設定${f.setT}℃）${f.powered ? '' : ' 停電中'}`, () => {}]);
      if (f.kind === 'campfire' || f.kind === 'kitchen_stove') { out.push(['燃料をくべる', () => res(F.addFuel(e), (r) => r.msg)]); out.push([f.lit ? '火を消す' : '火を入れる', () => toast(F.light(e))]); out.push([e._cook ? `料理中（${COOKWARE[e._cook.ware].name}）` : '料理する', () => openCook(e)]); }
      if (f.kind === 'tent' || f.kind === 'hammock') out.push([`${f.kind === 'tent' ? 'テント' : 'ハンモック'}で眠る（${sim.settings.wakeHour}時まで）`, () => { const q = F.sleepIn(e, sleepHoursUntilWake()); afterTimeSkip(); toast(`ぐっすり眠った（睡眠の質 ${(q * 100).toFixed(0)}%）`); }]);
      if (f.kind === 'smoker' || f.kind === 'quern' || f.kind === 'churn' || f.kind === 'kitchen_stove') out.push(['製作（この設備を使うレシピ）', () => openCraft()]);
      if ((f.ashKg ?? 0) >= 0.5) out.push([`灰をかき出す（${f.ashKg.toFixed(1)}kg）`, () => res(F.collectAsh(e), (r) => `木灰×${r.n}（畑のカリ肥料・酸性土の改良に）`)]);
      if (f.kind === 'coop') { const n = Object.values(f.eggs).reduce((a, b) => a + b, 0); out.push([`卵を回収（${n}個）`, () => { for (const [k, c] of Object.entries(f.eggs)) sim.addItem(k, c); f.eggs = {}; toast(`卵を${n}個回収した`); }]); }
      if (f.kind === 'compost_bin') { const src = ['fiber', 'hay', 'branch'].find((k) => sim.inventory[k]); if (src && f.progress < 1) out.push([`${ITEMS[src].name}を入れる（${f.inputKg.toFixed(1)}kg・発酵${Math.round(f.progress * 100)}%）`, () => { const n = Math.min(5, sim.inventory[src].count); sim.removeItem(src, n); f.inputKg += ITEMS[src].mass * n; }]); if (f.progress >= 1) out.push(['堆肥を取り出す', () => { const n = Math.max(1, Math.round(f.inputKg / 3)); sim.addItem('compost', n); f.inputKg = 0; f.progress = 0; toast(`堆肥×${n}`); }]); }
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
      if (e.item === 'crate' && e.contents) out.push([`梱包箱を開ける（${ITEMS[e.contents.item]?.name}×${e.contents.qty}）`, () => { sim.addItem(e.contents.item, e.contents.qty); E.remove(e); sim.addItem('board_pine', 2); toast('梱包箱を開けた（箱は薄板に戻した）'); }]);
      if (e.log) for (const [k, n] of [['plank', '板材'], ['beam', '角材'], ['post', '柱材']]) out.push([`製材：${n}`, () => res(sim.sawLog(e, k), (r) => `${ITEMS[r.id].name}×${r.count}（${r.minutes}分）`)]);
      if (sim.inventory.rope) { const post = [...sim.structure.parts.values()].find((p) => (p.kind === 'beam' || p.kind === 'post') && Math.hypot(sim.structure.centerOf(p)[0] - e.x, sim.structure.centerOf(p)[2] - e.z) < 2.5); if (post && m < 200) out.push(['ロープで吊るす', () => { const [x, , z] = sim.structure.centerOf(post); const r = E.tie(e, { x, y: post.y + STORY, z }, 1.5); sim.removeItem('rope', 1); toast(`吊るした（張力 ${(r.tension / 1000).toFixed(2)}kN）`); }]); }
    }
  }
  { const g = sim.groundInfo(...frontPos(1.5)); if (g.ice > 0.1 && (sim.inventory.saw || sim.inventory.steel_saw || sim.inventory.bronze_saw)) out.push([`氷を切り出す（厚さ${(g.ice * 100).toFixed(0)}cm）`, () => { sim.water.ice[g.i] = Math.max(0, sim.water.ice[g.i] - 0.05); sim.addItem('ice_block', 1); sim.catchUp(900); workSound('saw'); toast('氷塊を切り出した（保冷箱で使える）'); }]);
    if (sim.inventory.bottle && !(sim.inventory.bottle.water >= 1) && (g.water > 0.05 || sim.groundInfo(sim.player.x, sim.player.z).water > 0.05)) out.push(['水筒に水を汲む', () => { sim.inventory.bottle.water = 1; sim.recalcWeight(); toast('水筒に1L汲んだ'); }]); }
  if (sim.inventory.candle && Math.sin(sim.time.sunPosition().altitude) < 0.05) out.push(['ろうそくを灯す', () => { sim.removeItem('candle', 1); const c = sim.entities.spawn('candle', ...[sim.player.x + Math.sin(sim.player.yaw) * 0.8, sim.player.y - 1.2, sim.player.z - Math.cos(sim.player.yaw) * 0.8], { f: { kind: 'lamp', lit: true, oilH: 6 } }); c.y = sim.entities.supportHeight(c) + 0.08; toast('ろうそくを灯した（約6時間）'); }]);
  if (sim.inventory.chainsaw && sim.inventory.biodiesel && (sim.inventory.chainsaw.fuel ?? 0) < 0.5) out.push([`チェーンソーに給油（${(sim.inventory.chainsaw.fuel ?? 0).toFixed(2)}L）`, () => { sim.removeItem('biodiesel', 1); sim.inventory.chainsaw.fuel = 1; }]);
  vehicleActions(out);
  undergroundActions(out);
  if (sim.vehicles.driving) return out.slice(0, 12);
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
    const fert = ['fertilizer', 'compost', 'manure', 'wood_ash', 'lime'].find((k) => inv[k]?.count > 0);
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
  let html = `<b>${s.name}</b>（${build.lv + 1}階）<br>材料: ${Object.entries(need).map(([k, n]) => `${keyName(k)}×${n}`).join('、')}<br>工程: ${steps}<br>構造計算モード: ${{ auto: '自動（自動補強）', assist: '補助', manual: '手動（実物理）' }[sim.structure.mode]}<br>`;
  if (pv) html += pv.ok ? `予測利用率 <b style="color:${pv.util > 1 ? '#f66' : pv.util > 0.7 ? '#fc4' : '#8f8'}">${(pv.util * 100).toFixed(0)}%</b>（${pv.mode}）` : `<span style="color:#f99">${pv.reason}</span>`;
  const p = targetPart();
  if (p) {
    const ps = PARTS[p.type];
    html += `<hr><b>対象: ${ps.name}</b> ${p.state === 'built' ? '完成' : `施工中 ${p.step}/${p.steps.length}：次は「${STEP_INFO[p.steps[p.step]].name}」`}<br>` +
      (p.state === 'built' ? `荷重/耐力 ${((p.util ?? 0) * 100).toFixed(0)}%（${p.failMode ?? '-'}）・たわみ ${((p.deform ?? 0) * 100).toFixed(0)}%<br>耐久 ${(p.durability * 100).toFixed(0)}%・含水 ${(p.moisture * 100).toFixed(0)}%・変色 ${(p.weathering * 100).toFixed(0)}%・塗装 ${(p.paint * 100).toFixed(0)}%・防水 ${(p.waterproof * 100).toFixed(0)}%<br>汚れ ${(p.dirt * 100).toFixed(0)}%・苔 ${(p.moss * 100).toFixed(0)}%・摩耗 ${(p.wear * 100).toFixed(0)}%${p.rust ? `・サビ ${(p.rust * 100).toFixed(0)}%` : ''}${ps.glass ? `・窓の汚れ ${(p.windowDirt * 100).toFixed(0)}%` : ''}${p.snowSWE > 0.001 ? `・積雪荷重 ${(p.snowSWE * 9810).toFixed(0)}N/m²` : ''}<br>${p.insulated ? '断熱済 ' : ''}${p.interior ? '内装済 ' : ''}${p.exterior ? '外装済 ' : ''}${p.reinforced ? `補強×${p.reinforced.toFixed(1)} ` : ''}接合: ${{ nail: '釘', screw: 'ネジ', none: 'ほぞ/自重' }[p.fastener] ?? '-'}${p.glued ? '+接着' : ''}` : '');
  }
  $('#build-info').innerHTML = html;
}

// ===== 第68〜72・88〜92章のUI =====
const audio = new AudioEngine();
addEventListener('pointerdown', () => audio.start(), { once: true });
addEventListener('keydown', () => audio.start(), { once: true });
let stepSoundT = 0, animalCallT = 0, climbing = false, diving = false;
function audioTick(dt) {
  if (!audio.enabled) return;
  const p = sim.player, g = sim.groundInfo(p.x, p.z), room = sim.indoor.roomAt(p.x, p.z, feetY()), rs = room ? sim.indoor.state.get(room.id) : null;
  const fire = sim.furniture.lights().some((e) => e.f.kind !== 'lamp' && Math.hypot(e.x - p.x, e.z - p.z) < 8);
  let water = 0; for (let k = 0; k < 6; k++) { const a = k / 6 * 6.283; const gi = sim.groundInfo(p.x + Math.cos(a) * 8, p.z + Math.sin(a) * 8); water = Math.max(water, gi.water > 0.1 ? Math.min(1, 0.2 + sim.water.speed[gi.i]) : 0); }
  const cave = !!sim.underground?.inside;
  audio.update({ wind: sim.weather.windSpeed, rain: sim.weather.precip, water, fire, indoor: !!rs, room: !!rs, rt60: rs?.RT60 ?? 0.3, cave, underwater: view.underwater });
  audio.listener([view.camera.position.x, view.camera.position.y, view.camera.position.z], [Math.sin(p.yaw), Math.sin(p.pitch), -Math.cos(p.yaw)]);
  // 足音：地面・床の素材で変わる
  stepSoundT += dt * (playerState.activity ? (playerState.activity > 1 ? 3 : 1.9) : 0);
  if (stepSoundT > 1) { stepSoundT = 0; const fl = sim.structure.floorUnder(p.x, p.z, feetY()); const surf = footstepSurface(g, fl ? (PARTS[fl.type].mat.startsWith('wood') ? 'wood' : 'stone') : null); audio.footstep([p.x, feetY(), p.z], surf, 1 + sim.body.carried / 60); }
  // 物体の衝突音
  for (const im of sim.entities.impacts?.splice(0) ?? []) audio.impact([im.x, im.y, im.z], im.material, im.mass, im.speed, { blocked: false });
  // 動物の声（近くの起きている動物がときどき鳴く。壁越しはこもる）
  animalCallT -= dt;
  if (animalCallT < 0) { animalCallT = 2 + Math.random() * 6; const a = sim.animals.list.filter((x) => x.state !== 'sleep' && Math.hypot(x.x - p.x, x.z - p.z) < 60)[Math.floor(Math.random() * 20)]; if (a) { const sp = SPECIES_BY_ID[a.sp]; audio.animal([a.x, a.y + 0.5, a.z], sp.voice, sp.plan, { blocked: sim.structure.blocks(p.x, p.z, a.x, a.z, feetY()) }); } }
  for (const e of sim.entities.list) if (e._cook && Math.hypot(e.x - p.x, e.z - p.z) < 10 && Math.random() < dt * 2) audio.work([e.x, e.y + 0.6, e.z], e._cook.waterKg > 0.05 && e._cook.waterT >= 99 ? 'boil' : 'sizzle');
}
function avatarState(speed) {
  const p = sim.player, i = sim.playerCell();
  const pose = p.sitting ? 'sit' : diving ? 'dive' : sim.water.depth[i] > 1.1 ? 'swim' : climbing ? 'climb' : p.onLadder ? 'ladder' : sim.entities.held() ? 'carry' : null;
  return { speed, pose };
}
function workSound(kind) { audio.work([sim.player.x + Math.sin(sim.player.yaw), sim.player.y - 0.5, sim.player.z - Math.cos(sim.player.yaw)], kind); view.avatar.act(); }

// ---- 料理パネル（第68章） ----
let cookHost = null;
function openCook(e) { cookHost = e; $('#cook').classList.add('open'); renderCook(); }
function renderCook() {
  const e = cookHost; if (!e) return;
  const c = e._cook, inv = sim.inventory;
  if (!c) { $('#cook-body').innerHTML = `<p>調理器具を選んでください（熱源：${ITEMS[e.item].name}${e.f.lit ? '・燃焼中' : '・火が入っていません'}）</p>` + ['pot', 'pan', ...(e.f.kind === 'kitchen_stove' ? ['oven'] : [])].map((w) => `<button data-ware="${w}">${COOKWARE[w].name}</button>`).join(''); document.querySelectorAll('[data-ware]').forEach((b) => b.onclick = () => { if (b.dataset.ware !== 'oven' && !inv[b.dataset.ware === 'pot' ? 'cooking_pot' : 'frying_pan'] && !sim.settings.infiniteItems) return toast(`${COOKWARE[b.dataset.ware].name}を持っていません`); sim.furniture.startCooking(e, b.dataset.ware); renderCook(); }); return; }
  const foods = Object.keys(inv).filter((k) => ['food'].includes(ITEMS[k]?.cat) && !inv[k].spoiled && !k.startsWith('dish_'));
  const ev = c.evaluate();
  $('#cook-body').innerHTML = `<b>${COOKWARE[c.ware].name}</b>｜火力 <input type="range" id="cook-heat" min="0" max="100" value="${Math.round(c.power * 100)}"> ${c.ware === 'pot' ? `<label><input type="checkbox" id="cook-lid" ${c.lid ? 'checked' : ''}>蓋</label>` : ''}<br>` +
    `${c.ware === 'pot' ? `湯 ${c.waterKg.toFixed(2)}kg ${c.waterT.toFixed(0)}℃${c.waterT >= 99.5 ? '（沸騰）' : ''}` : c.ware === 'pan' ? `鍋肌 ${c.panT.toFixed(0)}℃ 油${(c.oilKg * 1000).toFixed(0)}g` : `庫内 ${c.airT.toFixed(0)}℃`}｜湯気 ${c.steam.toFixed(2)}g/s｜香り ${c.aroma.toFixed(1)}｜経過 ${(c.t / 60).toFixed(0)}分<br>` +
    c.items.map((x) => `・${ITEMS[x.id]?.name ?? x.id}（${CUTS[x.cut].name} ${Math.round(x.mass * 1000)}g）表面${x.Ts.toFixed(0)}℃ 中心${x.Tc.toFixed(0)}℃ 火通り${Math.round(Math.min(1, x.done) * 100)}% 焼き色${Math.round(x.brown * 100)}%${x.rise ? ` 膨らみ${Math.round(x.rise * 100)}%` : ''}${x.frozen > 0 ? ' 凍結' : ''}`).join('<br>') +
    (ev ? `<br>見込み：<b>${ev.name}</b> 食感${Math.round(ev.texture * 100)} 味${Math.round(ev.taste * 100)}${ev.burnt ? '（焦げ）' : ''}` : '') +
    `<hr>切り方 <select id="cook-cut">${Object.entries(CUTS).map(([k, v]) => `<option value="${k}">${v.name}</option>`).join('')}</select> ` + foods.map((k) => `<button data-add="${k}">${ITEMS[k].name}×1を入れる</button>`).join('') +
    `<br><button data-cook="water">水0.5L</button><button data-cook="oil">油10g</button><button data-cook="salt">塩2g</button><button data-cook="honey">甘味（蜜・砂糖）</button><button data-cook="vinegar">酢</button><button data-cook="yeast">酵母</button><button data-cook="garlic">香辛料・ハーブ</button> <button data-cook="serve"><b>盛り付ける</b></button><button data-cook="close">閉じる</button>`;
  $('#cook-heat').oninput = (ev2) => { c.power = +ev2.target.value / 100; };
  const lid = $('#cook-lid'); if (lid) lid.onchange = () => { c.lid = lid.checked; };
  document.querySelectorAll('[data-add]').forEach((b) => b.onclick = () => { const id = b.dataset.add, cut = $('#cook-cut').value; if (cut !== 'whole' && !bestToolFor('cut_food')) return toast('切るには包丁が必要です'); c.add(id, ITEMS[id].mass, cut); c.items[c.items.length - 1].fresh = inv[id].fresh ?? 1; sim.removeItem(id, 1); if (cut !== 'whole') workSound('chop'); renderCook(); });
  document.querySelectorAll('[data-cook]').forEach((b) => b.onclick = () => {
    const k = b.dataset.cook;
    if (k === 'water') { const g = sim.groundInfo(sim.player.x, sim.player.z); if (inv.bucket?.water > 0.5) { inv.bucket.water -= 0.5; sim.recalcWeight(); } else if (g.water < 0.05 && !sim.entities.nearest(sim.player.x, sim.player.z, 6, (x) => x.f?.kind === 'barrel' && x.f.liters > 0.5)) return toast('水がありません（バケツ・雨水タンク・水辺）'); c.addWater(0.5); }
    else if (k === 'oil') { const o = ['sunflower_oil', 'olive_oil', 'peanut_oil', 'sesame_oil', 'butter'].find((x) => inv[x]); if (!o) return toast('油がありません'); c.addOil(0.01); if (Math.random() < 0.05) sim.removeItem(o, 1); }
    else if (k === 'salt') { if (!inv.salt) return toast('塩がありません（岩塩を石臼で砕く）'); c.season('salt', 2); }
    else if (k === 'honey') { const sw = ['honey', 'sugar'].find((x) => inv[x]); if (!sw) return toast('はちみつ・砂糖がありません'); c.season('sugar', 30); if (Math.random() < 0.1) sim.removeItem(sw, 1); }
    else if (k === 'vinegar') { if (!inv.vinegar) return toast('酢がありません'); c.season('vinegar', 15); }
    else if (k === 'yeast') { if (!inv.yeast) return toast('酵母がありません'); sim.removeItem('yeast', 1); c.season('yeast', 5); }
    else if (k === 'garlic') { const sp = ['crop_garlic', 'crop_ginger', 'crop_chili', ...Object.keys(inv).filter((x) => x.startsWith('dried_') && ITEMS[x].herb)].find((x) => inv[x]); if (!sp) return toast('香辛料・ハーブがありません'); sim.removeItem(sp, 1); c.season('spice', 5); toast(`${ITEMS[sp].name}で香り付け`); }
    else if (k === 'serve') {
      const r = c.evaluate(); if (!r) return toast('何も入っていません');
      const fruit = c.items.find((x) => ITEMS[x.id]?.fruit)?.id;
      let id = r.name === 'ジャム' && fruit && inv.jar ? `jam_${ITEMS[fruit].fruit}` : DISH_ID[r.name];
      if (r.name === 'ジャム' && id.startsWith('jam_')) sim.removeItem('jar', 1);
      if (!id) { toast('料理になりませんでした（材料を戻しました）'); for (const x of c.items) sim.addItem(x.id, 1); }
      else { sim.addItem(id, 1, Math.min(...c.items.map((x) => x.fresh ?? 1))); const st = inv[id]; st.quality = r.quality; st.kcal = r.kcal; toast(`${ITEMS[id].name}が完成！ 食感${Math.round(r.texture * 100)}・味${Math.round(r.taste * 100)}${r.burnt ? '（少し焦げた）' : ''}・${Math.round(r.kcal)}kcal`); }
      e._cook = null;
    } else if (k === 'close') { $('#cook').classList.remove('open'); cookHost = null; return; }
    renderCook();
  });
}
function bestToolFor(job) { return Object.keys(sim.inventory).find((k) => ITEMS[k]?.jobs?.includes(job)); }

// ---- 衣服パネル（第71章） ----
function openWardrobe() { $('#ward').classList.toggle('open'); renderWardrobe(); }
function renderWardrobe() {
  const W = sim.wardrobe, inv = sim.inventory;
  const worn = W.worn.map((w) => { const pr = garmentProps(w.type, w.fabric); return `<div>${FABRICS[w.fabric].name}の${GARMENTS[w.type].name}：${pr.clo.toFixed(2)}clo 濡れ${Math.round(w.wet / pr.absorbKg * 100)}% 汚れ${Math.round(w.dirt * 100)}% 摩耗${Math.round(w.wear * 100)}% <button data-off="${w.id}">脱ぐ</button><button data-wash="${w.id}">洗う</button><button data-mend="${w.id}">繕う</button></div>`; }).join('');
  const have = Object.keys(inv).filter((k) => ITEMS[k]?.cat === 'clothing').map((k) => `<button data-on="${k}">${ITEMS[k].name}を着る</button>`).join('');
  $('#ward-body').innerHTML = `合計断熱 <b>${W.clo().toFixed(2)}clo</b>・衣服の濡れ ${Math.round(W.wetness() * 100)}%・重さ ${W.mass().toFixed(2)}kg・外側の防水 ${Math.round(W.outerWaterproof() * 100)}%<hr>${worn || '何も着ていません'}<hr>${have || '着替えはありません（布を裁縫して作る）'}`;
  document.querySelectorAll('[data-off]').forEach((b) => b.onclick = () => { const w = W.remove(+b.dataset.off); if (w) sim.addItem(w.item ?? `garment_${w.type}_${w.fabric}`, 1); renderWardrobe(); });
  document.querySelectorAll('[data-on]').forEach((b) => b.onclick = () => { const it = ITEMS[b.dataset.on]; sim.removeItem(it.id, 1); const prev = W.worn.find((w) => GARMENTS[w.type].slot === GARMENTS[it.garment].slot && GARMENTS[w.type].layer === GARMENTS[it.garment].layer); if (prev) sim.addItem(prev.item ?? `garment_${prev.type}_${prev.fabric}`, 1); W.wear({ id: Date.now() % 1e9, type: it.garment, fabric: it.fabric, item: it.id }); renderWardrobe(); });
  document.querySelectorAll('[data-wash]').forEach((b) => b.onclick = () => { const w = W.worn.find((x) => x.id === +b.dataset.wash); const tub = sim.entities.nearest(sim.player.x, sim.player.z, 4, (e) => e.f?.kind === 'washtub'); if (!tub && sim.groundInfo(sim.player.x, sim.player.z).water < 0.1) return toast('洗濯たらいか水辺が必要です'); washGarment(w, garmentProps(w.type, w.fabric)); sim.catchUp(1200); renderWardrobe(); toast('洗った（濡れているので干して乾かす）'); });
  document.querySelectorAll('[data-mend]').forEach((b) => b.onclick = () => { const w = W.worn.find((x) => x.id === +b.dataset.mend); if (!sim.inventory.needle) return toast('裁縫針が必要です'); const fab = `fabric_${w.fabric}`; if (!sim.inventory[fab] && !sim.settings.infiniteItems) return toast(`${ITEMS[fab].name}が必要です`); if (sim.inventory[fab]) sim.removeItem(fab, 1); repairGarment(w); sim.catchUp(1800); renderWardrobe(); toast('繕った'); });
}

// ---- 睡眠（第72章） ----
function sleepHoursUntilWake() { const now = sim.time.hour; let h = (sim.settings.wakeHour - now + 24) % 24; if (h < 1) h += 24; return Math.min(14, h); }

// ---- カメラ（第88章） ----
function toggleFreeCam() { if (view.freeCam) { view.freeCam = null; toast('自由カメラ終了'); } else { const p = sim.player; view.freeCam = { x: p.x, y: p.y + 1, z: p.z, yaw: p.yaw, pitch: p.pitch }; toast('自由カメラ：WASDで移動、Space/Cで上下'); } }
function togglePhoto() { const on = document.body.classList.toggle('photo'); $('#photo').classList.toggle('open', on); sim.settings.depthOfField = on ? $('#ph-dof').checked : sim.settings.depthOfField; }

// ---- 配線・配管・制御の接続モード ----
let link = null;
function linkMode(kind, e) {
  if (!link || link.kind !== kind) { link = { kind, a: e }; return toast(`${{ power: '配線', water: '配管', control: '制御の連携' }[kind]}：つなぐ先の機器で同じ操作をしてください`); }
  if (link.a === e) { link = null; return toast('取り消しました'); }
  const a = link.a; link = null;
  if (kind === 'control') { const sensor = a.f.sensor ? a : e, target = a.f.sensor ? e : a; sim.factory.addRule(sensor.id, target.id); return toast(`${ITEMS[sensor.item].name} → ${ITEMS[target.item].name} を連携`); }
  const S = kind === 'power' ? sim.power : sim.plumbing, inv = sim.inventory;
  // 持っている中で一番太い電線・配管を使う（太いほど電圧降下・圧力損失が小さい）
  const item = kind === 'power' ? (['wire_6', 'wire_4', 'copper_wire', 'wire_1_5'].find((k) => inv[k]) ?? 'copper_wire') : (['pipe_25', 'iron_pipe', 'pipe_13'].find((k) => inv[k]) ?? 'iron_pipe'), per = kind === 'power' ? 10 : 2;
  if (kind === 'power') sim.power.nextMM2 = ITEMS[item].mm2 ?? 2.5; else sim.plumbing.nextDia = ITEMS[item].dia ?? 20;
  const len = Math.hypot(a.x - e.x, a.y - e.y, a.z - e.z) * 1.15, need = Math.ceil(len / per);
  if (!sim.settings.infiniteItems && (sim.inventory[item]?.count ?? 0) < need) return toast(`${ITEMS[item].name}が${need}本必要です`);
  const r = S.connect(a, e); if (!r.ok) return toast(r.reason);
  if (!sim.settings.infiniteItems) sim.removeItem(item, need);
  workSound(kind === 'power' ? 'metal' : 'hammer');
  toast(`${r.len.toFixed(1)}m ${kind === 'power' ? '配線' : '配管'}した（${ITEMS[item].name}×${need}）`);
}
// ---- 運転（第78・79章） ----
function vehicleActions(out) {
  const V = sim.vehicles, d = V.driving;
  if (d) {
    const T = VEHICLE_TYPES[d.type] ?? BOAT_TYPES[d.type];
    out.push([d.boat ? `${T.name} ${(d.v * 3.6).toFixed(1)}km/h 喫水${(d.draft * 100).toFixed(0)}cm${d.swamped ? ' 浸水' : ''}${d.aground ? ' 座礁' : ''}${d.anchored ? ' 停泊中' : ''}` : `${T.name} ${(d.v * 3.6).toFixed(0)}km/h ${Math.round(d.rpm)}rpm ${d.gear}速 燃料${d.fuel.toFixed(1)}L 路面:${d.surface}(μ${(d.mu ?? 0).toFixed(2)})${d.wheelspin ? ' 空転' : ''}${d.sliding ? ' 横滑り' : ''}`, () => {}]);
    out.push(['降りる', () => { V.exit(); sim.player.x += 2; toast('降りた'); }]);
    if (d.boat && BOAT_TYPES[d.type].prop === 'sail') out.push([d.sail ? '帆を下ろす' : '帆を上げる', () => { d.sail = d.sail ? 0 : 1; }]);
    if (d.boat && (sim.inventory.anchor || d.anchored)) out.push([d.anchored ? 'いかりを上げる' : 'いかりを下ろす', () => { d.anchored = !d.anchored; }]);
    if (VEHICLE_TYPES[d.type]?.bed && !d.v) out.push(['車中泊する', () => { const q = sim.furniture.sleepIn({ x: d.x, z: d.z, y: d.y, f: { kind: 'sofa' } }, sleepHoursUntilWake(), 0.5); afterTimeSkip(); toast(`車内で眠った（睡眠の質 ${(q * 100).toFixed(0)}%）`); }]);
    return;
  }
  const v = V.nearest(sim.player.x, sim.player.z, 4);
  if (!v) return;
  const T = VEHICLE_TYPES[v.type] ?? BOAT_TYPES[v.type];
  out.push([`${T.name}に乗る${v.boat ? '' : `（燃料${v.fuel.toFixed(1)}L・汚れ${Math.round(v.dirt * 100)}%）`}`, () => { V.enter(v); toast('W/Sで前後、A/Dで操舵、Eで降りる'); }]);
  if ((v.fuel != null) && sim.inventory.biodiesel) out.push(['給油する（1L）', () => { sim.removeItem('biodiesel', 1); v.fuel += 1; }]);
  const held = sim.entities.held(); if (held) out.push(['荷台に積む', () => res(V.load(v, sim.entities.mass(held), ITEMS[held.item].name), () => { sim.entities.remove(held); return '積み込んだ'; })]);
  if (!v.boat) {
    for (const [it, tt] of [['tire_road', 'road'], ['tire_mud', 'mud'], ['tire_snow', 'snow']]) if (sim.inventory[it]?.count >= 4) out.push([`${ITEMS[it].name}に交換`, () => { sim.removeItem(it, 4); v.tireType = tt; v.parts.tires = 0; sim.catchUp(3600); toast('タイヤを交換した'); }]);
    if (sim.inventory.brake_pad && v.parts.brakes > 0.3) out.push(['ブレーキパッド交換', () => { sim.removeItem('brake_pad', 1); V.repair(v, 'brakes'); }]);
    if (sim.inventory.lubricant && v.parts.oil > 0.3) out.push(['エンジンオイル交換', () => { sim.removeItem('lubricant', 1); V.repair(v, 'oil'); }]);
    if (v.dirt > 0.1 && sim.inventory.bucket?.water > 5) out.push(['洗車する', () => { V.wash(v); sim.inventory.bucket.water -= 5; }]);
  } else {
    const dock = [...sim.structure.parts.values()].find((p) => p.type === 'dock' && Math.hypot(p.cx * CELL + 1 - v.x, p.cz * CELL + 1 - v.z) < 4);
    if (dock && sim.inventory.rope) out.push([v.moored ? '係留をほどく' : 'ロープで係留する', () => { v.moored = v.moored ? null : dock.id; }]);
  }
}
// ---- 地下（第85章） ----
function undergroundActions(out) {
  const U = sim.underground, p = sim.player, i = U.cellOf(p.x, p.z), depth = sim.world.baseHeight[i] - sim.world.height[i];
  if (U.inside || depth > 4) out.push([`横穴を掘る（${U.inside ? '地下' : `竪穴の深さ${depth.toFixed(1)}m`}）`, () => { const r = U.digTunnel(p.x, p.z, p.yaw, U.inside ? U.floorY[i] : sim.world.height[i]); if (!r.ok) return toast(r.reason); sim.addItem(r.id, 1); workSound('dig'); sim.catchUp(1800); sim.body.fatigue += 3; toast(`横穴を掘った：${ITEMS[r.id].name}${r.reachedCave ? '　自然の洞窟につながった！' : ''}`); }]);
  const room = sim.indoor.roomAt(p.x, p.z, feetY());
  if (room && !U.isOpen(i)) out.push(['床下に地下室を掘る', () => { U.digBasement(Math.floor(p.x / CELL), Math.floor(p.z / CELL)); sim.addItem('loam', 4); sim.addItem('clay', 2); sim.catchUp(3600 * 4); toast('地下室を掘った（Cで降りる・Spaceで上がる）'); }]);
  if (U.inside) { const env = U.envAt(i); out.push([`地下 ${env.temp.toFixed(1)}℃ 湿度${Math.round(env.humidity * 100)}%${U.water[i] > 0 ? ' 地下水' : ''}${U.stal[i] > 0 ? ' 鍾乳石' : ''}`, () => {}]); }
}

// ===== 第95章：マルチプレイ（同一Wi-Fi・最大8人・ホストが世界を管理） =====
const net = { mode: 'solo', host: null, guest: null, invite: null, abort: null, inputT: 0, tickT: 0 };
const myToken = (() => { try { let t = localStorage.getItem('wsg-token'); if (!t) { t = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem('wsg-token', t); } return t; } catch { return Math.random().toString(36).slice(2); } })();
function mpRender() {
  const players = net.mode === 'host' ? [...net.host.players.entries()].map(([id, p]) => `<li>${p.name} ${p.connected ? '接続中' : '切断（再接続待ち）'} <button data-perm="${id}">${net.host.perms.get(id) === 'build' ? '建築可' : '見学のみ'}</button> <button data-kick="${id}">退出</button></li>`).join('') : '';
  $('#mp-status').innerHTML = { solo: 'ひとりで遊んでいます', host: `ホスト中：${net.host?.playerCount() ?? 1}/${MAX_PLAYERS}人<ul>${players}</ul>`, guest: `参加中（${net.guest?.id ?? '接続待ち'}）${net.guest?.rtt != null ? ` 遅延${net.guest.rtt}ms` : ''}` }[net.mode];
  document.querySelectorAll('[data-perm]').forEach((b) => b.onclick = () => { const id = b.dataset.perm; net.host.setPermission(id, net.host.perms.get(id) === 'build' ? 'visitor' : 'build'); mpRender(); });
  document.querySelectorAll('[data-kick]').forEach((b) => b.onclick = () => { net.host.kick(b.dataset.kick); mpRender(); });
}
function showCode(code, label) { $('#mp-code').value = code; $('#mp-qr').src = qrDataURL(code); $('#mp-qr').style.display = 'block'; $('#mp-label').textContent = label; }
async function readCode() {
  const typed = $('#mp-code').value.trim(); if (typed.startsWith('WSG1:') && typed !== net.lastShown) return typed;
  net.abort?.abort(); net.abort = new AbortController(); $('#mp-video').style.display = 'block';
  try { return await scanQR($('#mp-video'), $('#mp-canvas'), net.abort.signal); } finally { $('#mp-video').style.display = 'none'; }
}
const mpActions = {
  async startHost() {
    if (net.mode === 'guest') return toast('参加中はホストになれません');
    if (!sim.settings.p2p) return toast('設定でP2P通信がOFFになっています');
    net.mode = 'host'; net.host = new Host(sim, { approve: async (name) => confirm(`「${name}」が参加を希望しています。許可しますか？`), actions: NET_ACTIONS }); mpRender(); toast('ホストを開始しました');
  },
  async invite() {
    if (net.mode !== 'host') await mpActions.startHost();
    const inv = net.invite = await hostInvite(); net.host.attach(inv.channel);
    net.lastShown = inv.code; showCode(inv.code, '① 参加する人にこのQRコード（または文字列）を読み取ってもらう → ② 相手の応答コードを「コードを読む」で読み取る');
  },
  async readAnswerOrOffer() {
    const code = await readCode(); if (!code) return;
    try {
      const desc = await decodeSDP(code);
      if (desc.type === 'answer') { if (!net.invite) return toast('先に招待を作成してください'); await net.invite.accept(code); toast('接続しています…（相手の参加をホストが承認します）'); net.invite = null; return; }
      // 参加者：ホストの招待コードから応答コードを作る
      const j = await guestJoin(code); net.lastShown = j.code; showCode(j.code, 'この応答コードをホストに読み取ってもらってください');
      net.mode = 'guest'; net.guest = new Guest({ name: $('#mp-name').value || 'プレイヤー', token: myToken });
      const ch = await j.channelPromise; await ch.ready; net.guest.attach(ch); mpRender();
    } catch (err) { toast('接続コードを読めませんでした：' + err.message); }
  },
  leave() { if (net.mode === 'guest') { net.guest.channel?.close(); location.reload(); } else if (net.mode === 'host') { for (const id of net.host.peers.keys()) net.host.kick(id); net.mode = 'solo'; net.host = null; mpRender(); } },
};
function netTick() {
  if (net.mode === 'host') { net.tickT += 0.1; if (net.tickT >= 0.2) { net.tickT = 0; net.host.tick(); if (Math.random() < 0.05) mpRender(); } }
  if (net.mode === 'guest' && net.guest) {
    for (const ev of net.guest.events.splice(0)) {
      if (ev.type === 'welcome') { sim = net.guest.sim; startRenderer(); buildSettings(); toast('ホストの世界に参加しました'); mpRender(); }
      if (ev.type === 'deny') toast('参加できませんでした：' + ev.reason);
      if (ev.type === 'disconnected') toast('ホストとの接続が切れました（同じ招待で再接続すると所持品が戻ります）');
      if (ev.type === 'chat') toast(`${ev.from}：${ev.text}`);
    }
    if (net.guest.sim) { net.inputT += 0.1; if (net.inputT >= 0.1) { net.inputT = 0; net.guest.sendInput(); } if (Math.random() < 0.02) net.guest.channel.send({ type: 'ping', t: Date.now() }); }
  }
}
// 参加者の操作はホストへ送って実行してもらう（所持品はホストが管理＝重複しない）
function netAction(name, ...args) { return net.guest.action(name, ...args).then((r) => { toast(r.dup ? '処理済み' : r.ok ? (r.msg ?? '完了') : (r.reason ?? r.msg ?? '実行できません')); if (name === 'dig' || name === 'fill') view.updateTerrain(true); return r; }); }
// 他のプレイヤーの表示（遅延補正つき）
const remoteAvatars = new Map();
function syncRemoteAvatars(dt) {
  const list = net.mode === 'host' ? [...net.host.players.entries()].filter(([, p]) => p.connected).map(([id, p]) => [id, { ...p.player, name: p.name }]) : net.mode === 'guest' ? [...net.guest.remote.keys()].map((id) => [id, net.guest.remoteAt(id)]).filter(([, p]) => p) : [];
  const keep = new Set(list.map(([id]) => id));
  for (const [id, av] of remoteAvatars) if (!keep.has(id)) { view.scene.remove(av.root); remoteAvatars.delete(id); }
  for (const [id, p] of list) { let av = remoteAvatars.get(id); if (!av || av.sim !== sim) { av = new Avatar(view.scene, sim); remoteAvatars.set(id, av); } const prev = av.prev ?? p; const spd = Math.hypot(p.x - prev.x, p.z - prev.z) / Math.max(dt, 1e-3); av.prev = { ...p }; av.update(dt, { player: p, speed: spd, pose: p.anim }); }
}

// ===== 操作 =====
const actions = {
  dig() { workSound('dig'); if (net.mode === 'guest') return netAction('dig', ...frontPos(1.6)); const r = sim.dig(...frontPos(1.6)); toast(`掘削：${r.material} を入手${r.tool ? `（${ITEMS[r.tool].name}）` : '（素手・少量）'}`); view.updateTerrain(true); },
  fill() { if (net.mode === 'guest') return netAction('fill', ...frontPos(1.6)); const r = sim.fill(...frontPos(1.6)); toast(r ? `${r.material}で埋め戻しました` : '埋める土がありません'); view.updateTerrain(true); },
  fell() {
    if (sim.vehicles.driving) { sim.vehicles.exit(); sim.player.x += 2; return toast('降りた'); }
    const [x, z] = frontPos(1.5); workSound('chop'); if (net.mode === 'guest') return netAction('fell', x, z, sim.player.yaw); const r = sim.fellNearest(x, z, sim.player.yaw);
    if (!r) return toast('近くに伐採できる植物がありません');
    if (r.needTool) return toast('木を伐るには斧が必要です（石・枝・植物繊維で石斧を製作）');
    toast(r.log ? `${SPECIES[r.plant.sp].name}を伐採（${r.minutes ?? 0}分）：受け口の方向へ倒れました（樹高${r.plant.h.toFixed(1)}m・年輪${r.log.rings}本・丸太${sim.entities.mass(r.entity).toFixed(0)}kg）` : `${SPECIES[r.plant.sp].name}を刈り取りました`);
    view.updatePlants();
  },
  plant() { const r = sim.plantSeed(...frontPos(1.2), selectedSeed); toast(r ? `${ITEMS['seed_' + selectedSeed].name}を植えました（水分と温度が揃うと発芽）` : `${ITEMS['seed_' + selectedSeed].name}を持っていません`); },
  gather() { if (net.mode === 'guest') return netAction('gather', ...frontPos(1.5)); const r = sim.gather(...frontPos(1.5)); toast(r ? r.msg : '採取できる実・草・樹液がありません'); },
  eat() {
    const ids = Object.keys(sim.inventory).filter((k) => ['food', 'dish'].includes(ITEMS[k]?.cat));
    const id = ids.find((k) => k.startsWith('dish_') && isUsable(sim.inventory[k])) ?? ids.find((k) => isUsable(sim.inventory[k]));
    if (!id) return toast(ids.length ? '食べ物が傷んでいて食べられません（堆肥にできます）' : '食べられる物がありません（木の実などを採取）');
    const st = sim.inventory[id], it = ITEMS[id];
    const kcal = st.kcal ?? it.calories * 20, q = st.quality ?? 0.6;
    sim.removeItem(id, 1); sim.body.eat({ calories: kcal / 20, water: it.water ?? 1, taste: (it.taste ?? 5) * (0.5 + q) }); sim.body.satisfaction = Math.min(100, sim.body.satisfaction + q * 10);
    toast(`${it.name}を食べました（${Math.round(kcal)}kcal・鮮度${Math.round((st.fresh ?? 1) * 100)}%）`);
  },
  drink() {
    const g = sim.groundInfo(...frontPos(1.5)), g2 = sim.groundInfo(sim.player.x, sim.player.z);
    if (g.water >= 0.03 || g2.water >= 0.03) { sim.body.drink(30); return toast('水を飲みました'); }
    if (sim.inventory.bottle?.water > 0.25) { sim.inventory.bottle.water -= 0.25; sim.body.drink(25); sim.recalcWeight(); return toast(`水筒の水を飲みました（残り${sim.inventory.bottle.water.toFixed(2)}L）`); }
    if (sim.inventory.bucket?.water > 0.3) { sim.inventory.bucket.water -= 0.3; sim.body.drink(25); sim.recalcWeight(); return toast('バケツの水を飲みました'); }
    toast('近くに水がありません');
  },
  sleep() {
    const g = sim.groundInfo(sim.player.x, sim.player.z), sun = sim.time.sunPosition(), h = sleepHoursUntilWake();
    const bag = !!sim.inventory.sleeping_bag;
    const q = sim.body.constructor.sleepQuality({ bed: bag ? 0.45 : 0.15, roomTemp: g.airTemp + (bag ? 12 : 0), light: sun.altitude > 0 ? 1 : 0, noise: Math.min(1, sim.weather.windSpeed / 15 + sim.weather.precip) });
    sim.player.sleepingBag = bag; sim.catchUp(h * 3600); sim.body.sleep(h, q); sim.player.sleepingBag = false; afterTimeSkip();
    toast(`${bag ? '寝袋で' : '地面で'}${h.toFixed(1)}時間眠り、${sim.settings.wakeHour}時に起きました（睡眠の質 ${(q * 100).toFixed(0)}%）`);
  },
  nap() { sim.catchUp(3600); sim.body.nap(1); afterTimeSkip(); toast('1時間昼寝をした'); },
  wardrobe() { openWardrobe(); },
  freeCam() { toggleFreeCam(); },
  photo() { togglePhoto(); },
  wash() { const g = sim.groundInfo(sim.player.x, sim.player.z); if (g.water < 0.2) return toast('体を洗うには水辺に入ってください'); sim.body.wash(); toast('体を洗いました'); },
  view() { view.view = view.view === 'first' ? 'third' : 'first'; },
  save() { doSave(false); },
  multiplayer() { $('#mp').classList.toggle('open'); mpRender(); },
  settings() { $('#settings').classList.toggle('open'); refreshGenList(); },
  build() { build.on = !build.on; $('#build').classList.toggle('open', build.on); toast(build.on ? '建築モード：緑=安全／黄=余裕少／赤=耐力不足' : '建築モード終了'); },
  craft() { openCraft(); },
  callAnimals() { const n = sim.animals.call(sim.player.x, sim.player.z); toast(n ? `${n}匹が呼びかけに反応した` : '反応する動物がいません（なついた動物だけが来ます）'); },
  place() {
    if (!build.on) return;
    if (net.mode === 'guest') return netAction('place', build.type, build.pos);
    const r = sim.structure.place(build.type, build.pos);
    res(r, (x) => x.part.state === 'built' ? `${PARTS[build.type].name}を設置${x.events?.length ? '：' + x.events.join('、') : ''}` : `${PARTS[build.type].name}の施工を開始（「作業」で工程を進める）`);
  },
  work() { workSound('hammer'); const p = targetPart(); if (!p) return toast('対象の部品がありません'); const r = sim.structure.work(p); res(r, (x) => `${x.step}を完了（${x.minutes}分）${x.done ? '：完成！' : ''}${x.events?.length ? '：' + x.events.join('、') : ''}`); afterTimeSkip(); },
  removePart() { const p = targetPart(); if (!p) return toast('対象の部品がありません'); const ev = sim.structure.remove(p); toast(`${PARTS[p.type].name}を撤去（材料の約7割を回収）${ev.length ? '：' + ev.join('、') : ''}`); },
};
for (const k of ['insulate', 'waterproof', 'paint', 'interior', 'exterior', 'clean', 'repair']) actions['fin_' + k] = () => { const p = targetPart(); if (!p) return toast('対象の部品がありません'); res(sim.structure.finish(p, k), (x) => `施工完了（${x.minutes}分）`); };

function openCraft() { $('#craft').classList.toggle('open'); buildCraftList(); }
function buildCraftList() {
  const list = Object.values(RECIPES).map((r) => {
    const c = sim.canCraft(r.id), it = ITEMS[r.out[0]];
    return `<button class="recipe ${c.ok ? 'ok' : ''}" data-recipe="${r.id}" title="${c.reason ?? ''}"><b>${it.name}${r.out[1] > 1 ? '×' + r.out[1] : ''}</b><small>${Object.entries(r.in).map(([k, n]) => `${keyName(k)}×${n}`).join(' ')}${r.station ? `｜${r.station === 'furnace' ? `炉${r.heat}℃` : Object.values(ITEMS).find((x) => x.furniture === r.station)?.name ?? r.station}` : ''}｜${Math.round(r.time / 60)}分</small>${c.ok ? '' : `<small class="ng">${c.reason}</small>`}</button>`;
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

const KEYMAP = { KeyE: 'fell', KeyN: 'nap', KeyJ: 'wardrobe', KeyO: 'freeCam', KeyI: 'photo', KeyL: 'callAnimals', KeyF: 'dig', KeyR: 'fill', KeyE: 'fell', KeyT: 'plant', KeyG: 'gather', KeyQ: 'eat', KeyX: 'drink', KeyZ: 'sleep', KeyB: 'wash', KeyV: 'view', KeyP: 'save', Escape: 'settings', Tab: 'build', KeyK: 'craft' };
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
$('#mp-host').onclick = () => mpActions.startHost(); $('#mp-invite').onclick = () => mpActions.invite(); $('#mp-read').onclick = () => mpActions.readAnswerOrOffer(); $('#mp-leave').onclick = () => mpActions.leave();
$('#ph-focus').oninput = (e) => { view.focus = +e.target.value; };
$('#ph-exp').oninput = (e) => { view.exposureComp = +e.target.value; };
$('#ph-fov').oninput = (e) => { sim.settings.fov = +e.target.value; };
$('#ph-dof').onchange = (e) => { sim.settings.depthOfField = e.target.checked; };
$('#ph-blur').onchange = (e) => { sim.settings.motionBlur = e.target.checked; };
$('#ph-shot').onclick = () => { view.captureNext = (blob) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `wild-survival-${Date.now()}.png`; a.click(); toast('写真を保存しました'); }; };
$('#lv-up').onclick = () => { build.lv = Math.min(3, build.lv + 1); buildPartList(); };
$('#lv-down').onclick = () => { build.lv = Math.max(0, build.lv - 1); buildPartList(); };

function bindPointer(canvas) {
  canvas.addEventListener('click', () => { if (!matchMedia('(pointer: coarse)').matches) canvas.requestPointerLock?.(); });
  addEventListener('mousemove', (e) => {
    if (document.pointerLockElement !== canvas) return;
    const t = view.freeCam ?? sim.player, k = 0.0025 * (sim.settings.mouseSensitivity ?? 1); t.yaw += e.movementX * k; t.pitch = clamp(t.pitch - e.movementY * k, -1.45, 1.45);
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
      if (t.identifier === touch.look.id) { const tg = view.freeCam ?? sim.player, k = 0.005 * (sim.settings.mouseSensitivity ?? 1); tg.yaw += (t.clientX - touch.look.x) * k; tg.pitch = clamp(tg.pitch - (t.clientY - touch.look.y) * k, -1.45, 1.45); touch.look.x = t.clientX; touch.look.y = t.clientY; }
    }
    e.preventDefault();
  }, { passive: false });
  const end = (e) => { for (const t of e.changedTouches) { if (t.identifier === touch.move.id) { touch.move = { x: 0, y: 0, id: null }; touch.sprint = false; } if (t.identifier === touch.look.id) touch.look.id = null; } };
  canvas.addEventListener('touchend', end); canvas.addEventListener('touchcancel', end);
}

// ===== 設定（第97章・第99章） =====
const TOGGLES = [['hunger', '空腹'], ['thirst', '水分'], ['bodyTemperature', '体温'], ['fatigue', '疲労'], ['sleep', '睡眠'], ['carryWeight', '重量'], ['durability', '耐久度'], ['foodSpoilage', '食料の腐敗'], ['timeFlow', '時間経過'], ['seasons', '季節変化'], ['realTimeClock', '現実時間と連動'], ['infiniteItems', '無限アイテム'], ['flight', '飛行（Space/C）'], ['freeBuild', '自由建築（材料・道具不要）'], ['directControl', '直接操作（蛇口・引き出しを段階的に操作）'], ['p2p', 'P2P通信'], ['cameraShake', '歩行時の揺れ'], ['motionBlur', 'モーションブラー'], ['depthOfField', '被写界深度']];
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
  $('#set-wake').value = s.wakeHour; $('#set-wake').onchange = (e) => { sim.settings.wakeHour = clamp(+e.target.value, 0, 23); };
  $('#set-sens').value = s.mouseSensitivity ?? 1; $('#set-sens').oninput = (e) => { sim.settings.mouseSensitivity = +e.target.value; };
  $('#new-style').innerHTML = Object.entries(LIFESTYLES).map(([k, v]) => `<option value="${k}">${v.name}</option>`).join('');
  $('#set-seed').innerHTML = SPECIES.map((sp) => `<option value="${sp.id}" ${sp.id === selectedSeed ? 'selected' : ''}>${sp.name}</option>`).join('');
  $('#set-seed').onchange = (e) => { selectedSeed = e.target.value; };
  $('#btn-export').onclick = async () => { const blob = await exportCompressed(serialize(sim)); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `wild-survival-${sim.seed}.wsg`; a.click(); };
  $('#btn-import').onclick = () => $('#file-import').click();
  $('#file-import').onchange = async (e) => { try { const text = await importCompressed(e.target.files[0]); sim = deserialize(text); startRenderer(); buildSettings(); toast('セーブデータを読み込みました'); } catch (err) { toast('読み込み失敗: ' + err.message); } };
  $('#btn-new').onclick = () => { if (!confirm('新しいワールドを生成しますか？（現在のワールドはセーブ世代に残ります）')) return; doSave(false).then(() => { const seed = +($('#new-seed').value || (Math.random() * 1e9 | 0)); sim = new Simulation({ seed, settings: sim.settings }); const ls = applyLifestyle(sim, $('#new-style').value); startRenderer(); toast(`シード ${seed} で生成しました${ls.given.length ? `（${LIFESTYLES[$('#new-style').value].name}：持ち物${ls.given.length}種${ls.skipped.length ? `、未実装の${ls.skipped.length}種は省略` : ''}）` : ''}`); }); };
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
window.__wsg = { get sim() { return sim; }, actions, build, contextActions, net, mpActions };
boot();
