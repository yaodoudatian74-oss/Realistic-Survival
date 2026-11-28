// WILD SURVIVAL GOD — エントリポイント（入力・HUD・設定・オートセーブ）
import { Simulation } from './sim/simulation.js';
import { WorldRenderer, detectQuality } from './render/renderer.js';
import { SaveManager, IDBStorage, MemoryStorage, serialize, exportCompressed, importCompressed, deserialize, AUTOSAVE_INTERVAL_MS } from './save/save.js';
import { REALISM_LEVELS, defaultSettings } from './core/config.js';
import { SPECIES, SPECIES_INDEX } from './sim/plants.js';
import { SIZE, CELL, idx } from './sim/world.js';
import { clamp } from './core/rng.js';

const $ = (s) => document.querySelector(s);
const storage = typeof indexedDB !== 'undefined' ? new IDBStorage() : new MemoryStorage();
const saves = new SaveManager(storage, 'world1');
let sim, view, quality = detectQuality();
const keys = new Set();
const touch = { move: { x: 0, y: 0, id: null, ox: 0, oy: 0 }, look: { id: null, x: 0, y: 0 } };
let stepAcc = 0, lastStepPos = { x: 0, z: 0 }, bobT = 0, vy = 0;
let lastSave = performance.now(), toastTimer = 0;
let selectedSeed = 'oak';

function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2200); }

async function boot() {
  $('#loading-msg').textContent = 'セーブデータを確認中…';
  let loaded = null;
  try { loaded = await saves.load({ applyOfflineTime: true }); } catch (e) { console.warn(e); }
  if (loaded) { sim = loaded.sim; if (loaded.generation > 0) setTimeout(() => toast(`最新セーブが破損していたため第${loaded.generation + 1}世代から復元しました`), 500); }
  else { $('#loading-msg').textContent = 'ワールドを生成中…'; await new Promise((r) => setTimeout(r, 30)); sim = new Simulation({ seed: (Math.random() * 1e9) | 0 }); }
  startRenderer();
  buildSettings();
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
  updateHUD();
  view.render(dt, { bob: sim.settings.cameraShake ? Math.sin(bobT) * 0.04 : 0 });
  view.adapt(dt * 1000);
  requestAnimationFrame(loop);
}

function updatePlayer(dt) {
  const p = sim.player, s = sim.settings;
  let mx = 0, mz = 0;
  if (keys.has('KeyW')) mz += 1; if (keys.has('KeyS')) mz -= 1; if (keys.has('KeyA')) mx -= 1; if (keys.has('KeyD')) mx += 1;
  mx += touch.move.x; mz += -touch.move.y;
  const len = Math.hypot(mx, mz);
  const sprint = (keys.has('ShiftLeft') || touch.sprint) && sim.body.stamina > 5;
  const i = sim.playerCell();
  const inWater = sim.water.depth[i] > 1.1;
  // 速度：地面（泥・砂・雪）× 身体 × 荷重
  let speed = 1.45 * (sprint ? 2.2 : 1) * sim.soil.speedFactor(i) * sim.weather.snowSpeedFactor(i) * sim.body.speedFactor(s);
  if (inWater) speed = 0.8;
  if (s.flight && keys.has('Space')) vy = 4;
  let slope = 0;
  if (len > 0.01) {
    const f = Math.min(1, len); mx /= len; mz /= len;
    const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
    const dx = (mx * cos + mz * sin) * speed * f * dt, dz = (mx * sin - mz * cos) * speed * f * dt;
    const h0 = sim.heightAt(p.x, p.z), h1 = sim.heightAt(p.x + dx, p.z + dz);
    slope = (h1 - h0) / Math.max(1e-4, Math.hypot(dx, dz));
    if (slope > 1.4 && !s.flight && !inWater) { /* 急斜面は登れない */ }
    else { p.x = clamp(p.x + dx, 1, (SIZE - 2) * CELL); p.z = clamp(p.z + dz, 1, (SIZE - 2) * CELL); }
    bobT += dt * speed * 5;
  }
  playerState = { activity: len > 0.01 ? (sprint ? 2 : 1) : 0, slope: Math.max(0, slope) };
  // 足跡（約0.7mごと）
  if (Math.hypot(p.x - lastStepPos.x, p.z - lastStepPos.z) > 0.7) { sim.soil.step(sim.playerCell(), 70 + sim.body.carried); lastStepPos = { x: p.x, z: p.z }; }
  // 地面追従（水中では浮く）
  const ground = sim.heightAt(p.x, p.z) + sim.weather.snowDepth(i) * 0.7 - sim.soil.footprint[i];
  const waterSurf = sim.world.height[i] + sim.water.depth[i];
  const target = inWater ? waterSurf + 0.3 : ground + 1.65;
  if (s.flight) { p.y += vy * dt; vy *= 0.9; if (keys.has('KeyC')) p.y -= 4 * dt; p.y = Math.max(p.y, target); }
  else { vy -= 9.8 * dt; p.y += vy * dt; if (p.y <= target) { p.y = target; vy = 0; } }
}

function bar(v, max = 100) { return `<span class="bar"><i style="width:${clamp(v / max * 100, 0, 100)}%"></i></span>`; }
let hudT = 0;
function updateHUD() {
  if (performance.now() - hudT < 200) return; hudT = performance.now();
  const t = sim.time, w = sim.weather, b = sim.body, g = sim.groundInfo(sim.player.x, sim.player.z);
  const pad = (n) => String(n).padStart(2, '0');
  const sky = w.sandstorm ? '砂嵐' : w.precip > 0.05 ? (g.airTemp < 1 ? (w.windSpeed > 12 ? '吹雪' : '雪') : w.precip > 0.7 ? '大雨' : '雨') : w.fog > 0.4 ? '霧' : w.cloudCover > 0.6 ? 'くもり' : '晴れ';
  const moon = ['新月', '三日月', '上弦', '十三夜', '満月', '十六夜', '下弦', '有明'][Math.floor(t.moonPhase() * 8) % 8];
  $('#hud-time').innerHTML = `${t.year}年目 ${t.season} ${t.month}月 第${t.week}週 ${t.dayOfYear + 1}日 <b>${pad(Math.floor(t.hour))}:${pad(t.minute)}:${pad(t.second)}</b><br>` +
    `${sky}${w.rainbow ? ' 🌈虹' : ''}${w.aurora > 0.3 ? ' オーロラ' : ''}　気温 ${g.airTemp.toFixed(1)}℃　湿度 ${(w.humidity * 100).toFixed(0)}%　気圧 ${w.pressure.toFixed(0)}hPa<br>` +
    `風 ${g.wind.toFixed(1)}m/s ${['東', '南東', '南', '南西', '西', '北西', '北', '北東'][Math.round(((w.windDir % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) / (Math.PI / 4)) % 8]}へ　日の出 ${t.sunriseHour().toFixed(1)}時 / 日の入り ${t.sunsetHour().toFixed(1)}時　月:${moon}`;
  $('#hud-body').innerHTML = `満腹 ${bar(b.hunger)}<br>水分 ${bar(b.hydration)}<br>体温 ${b.coreTemp.toFixed(1)}℃<br>スタミナ ${bar(b.stamina)}<br>疲労 ${bar(b.fatigue)}<br>眠気 ${bar(b.sleepNeed)}<br>濡れ ${bar(b.wetness, 1)}<br>汚れ ${bar(b.dirt)}<br>快適度 ${b.comfort(g.airTemp, g.wind).toFixed(0)}<br>荷物 ${b.carried.toFixed(1)}/${b.capacity}kg`;
  $('#hud-ground').innerHTML = `${g.biome}｜地面: ${g.soil}${g.ore !== 'なし' ? `（${g.ore}）` : ''}｜水分 ${(g.moisture * 100).toFixed(0)}%｜地温 ${g.soilTemp.toFixed(1)}℃｜硬さ ${(g.hardness * 100).toFixed(0)}｜地盤強度 ${(g.bearing * 100).toFixed(0)}｜密度 ${g.density.toFixed(0)}kg/m³｜圧縮 ${(g.compaction * 100).toFixed(0)}%` +
    `${g.frozen ? '｜凍土' : ''}${g.mud ? '｜ぬかるみ' : ''}${g.cracked ? '｜ひび割れ' : ''}${g.footprint > 0.002 ? `｜足跡 ${(g.footprint * 100).toFixed(1)}cm` : ''}${g.snow > 0.01 ? `｜積雪 ${(g.snow * 100).toFixed(0)}cm` : ''}${g.water > 0.02 ? `｜水深 ${(g.water * 100).toFixed(0)}cm 水温${g.waterTemp.toFixed(1)}℃ 透明度${(g.clarity * 100).toFixed(0)}%` : ''}${g.ice > 0.005 ? `｜氷厚 ${(g.ice * 100).toFixed(1)}cm` : ''}｜標高 ${g.height.toFixed(1)}m`;
  const inv = Object.entries(sim.inventory).map(([k, v]) => `${k}×${v.count}`).join('　') || '（なし）';
  $('#hud-inv').textContent = '所持品: ' + inv;
  $('#hud-events').innerHTML = w.events.slice(-4).map((e) => `・${e.name}`).join('<br>');
}

// ===== 操作 =====
const actions = {
  dig() { const r = sim.dig(...frontPos(1.6)); toast(`掘削：${r.material} を入手（地層が変化しました）`); view.updateTerrain(true); },
  fill() { const r = sim.fill(...frontPos(1.6)); toast(r ? `${r.material}で埋め戻しました` : '埋める土がありません'); view.updateTerrain(true); },
  fell() {
    const [x, z] = frontPos(1.5); const r = sim.fellNearest(x, z, sim.player.yaw);
    if (!r) return toast('近くに伐採できる植物がありません');
    toast(r.log ? `${SPECIES[r.plant.sp].name}を伐採：受け口の方向へ倒れました（樹高${r.plant.h.toFixed(1)}m・年輪${r.log.rings}本・丸太${sim.plants.logMass(r.log).toFixed(0)}kgは地面に残ります）` : `${SPECIES[r.plant.sp].name}を刈り取りました`);
    view.updatePlants();
  },
  plant() {
    const key = `種:${SPECIES[SPECIES_INDEX[selectedSeed]].name}`;
    const r = sim.plantSeed(...frontPos(1.2), selectedSeed);
    toast(r ? `${key}を植えました（土の水分と温度が揃うと発芽します）` : `${key} を持っていません（植物を伐採・採取すると入手できます）`);
  },
  gather() {
    const [x, z] = frontPos(1.5); const p = sim.plants.nearest(x, z, 4, (q) => q.fruit > 0.3 || (SPECIES[q.sp].kind === 'herb' && q.stage === 3));
    if (!p) return toast('採取できる実や草がありません');
    const sp = SPECIES[p.sp];
    if (p.fruit > 0.3) { sim.addItem('木の実', 1 + Math.floor(p.fruit * 3), 0.05); p.fruit = 0; toast(`${sp.name}の実を採取しました`); }
    else { sim.addItem(`種:${sp.name}`, 2, 0.01); p.h *= 0.3; toast(`${sp.name}から種を採取しました`); }
  },
  eat() { if (!sim.inventory['木の実']) return toast('食べられる物がありません（木の実を採取してください）'); sim.removeItem('木の実', 1); sim.body.eat({ calories: 8, water: 2, taste: 6 }); toast('木の実を食べました'); },
  drink() {
    const [x, z] = frontPos(1.5); const g = sim.groundInfo(x, z); const g2 = sim.groundInfo(sim.player.x, sim.player.z);
    if (g.water < 0.03 && g2.water < 0.03) return toast('近くに水がありません');
    sim.body.drink(30); toast('水を飲みました');
  },
  sleep() {
    const g = sim.groundInfo(sim.player.x, sim.player.z), sun = sim.time.sunPosition();
    const q = sim.body.constructor.sleepQuality({ bed: 0.15, roomTemp: g.airTemp, light: sun.altitude > 0 ? 1 : 0, noise: Math.min(1, sim.weather.windSpeed / 15 + sim.weather.precip) });
    sim.catchUp(8 * 3600); sim.body.sleep(8, q); view.updateTerrain(); view.updateWater(); view.updatePlants();
    toast(`8時間眠りました（睡眠の質 ${(q * 100).toFixed(0)}%：地面・気温・明るさ・騒音から算出）`);
  },
  wash() { const g = sim.groundInfo(sim.player.x, sim.player.z); if (g.water < 0.2) return toast('体を洗うには水辺に入ってください'); sim.body.wash(); toast('体を洗いました'); },
  view() { view.view = view.view === 'first' ? 'third' : 'first'; },
  save() { doSave(false); },
  settings() { $('#settings').classList.toggle('open'); refreshGenList(); },
};
function frontPos(d) { return [sim.player.x + Math.sin(sim.player.yaw) * d, sim.player.z - Math.cos(sim.player.yaw) * d]; }

const KEYMAP = { KeyF: 'dig', KeyR: 'fill', KeyE: 'fell', KeyT: 'plant', KeyG: 'gather', KeyQ: 'eat', KeyX: 'drink', KeyZ: 'sleep', KeyB: 'wash', KeyV: 'view', KeyP: 'save', Escape: 'settings' };
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  keys.add(e.code);
  if (!e.repeat && KEYMAP[e.code] && sim) actions[KEYMAP[e.code]]();
  if (e.code === 'Space' && sim && !sim.settings.flight && vy === 0) vy = 3.2;
});
addEventListener('keyup', (e) => keys.delete(e.code));
document.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); actions[b.dataset.act](); }));

function bindPointer(canvas) {
  canvas.addEventListener('click', () => { if (!matchMedia('(pointer: coarse)').matches) canvas.requestPointerLock?.(); });
  addEventListener('mousemove', (e) => {
    if (document.pointerLockElement !== canvas) return;
    sim.player.yaw += e.movementX * 0.0025; sim.player.pitch = clamp(sim.player.pitch - e.movementY * 0.0025, -1.45, 1.45);
  });
  // タッチ：左半分=移動スティック、右半分=視点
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
const TOGGLES = [['hunger', '空腹'], ['thirst', '水分'], ['bodyTemperature', '体温'], ['fatigue', '疲労'], ['sleep', '睡眠'], ['carryWeight', '重量'], ['durability', '耐久度'], ['foodSpoilage', '食料の腐敗'], ['timeFlow', '時間経過'], ['seasons', '季節変化'], ['realTimeClock', '現実時間と連動'], ['infiniteItems', '無限アイテム'], ['flight', '飛行（Space/C）'], ['freeBuild', '自由建築'], ['p2p', 'P2P通信'], ['cameraShake', '歩行時の揺れ']];
const DISASTERS = [['heavyRain', '大雨'], ['strongWind', '強風'], ['blizzard', '吹雪'], ['sandstorm', '砂嵐'], ['flood', '洪水・増水'], ['avalanche', '雪崩'], ['landslide', '地滑り'], ['lightning', '落雷・倒木'], ['wildfire', '自然火災']];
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
window.__wsg = { get sim() { return sim; }, actions };
boot();
