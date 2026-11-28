// ブラウザ動作確認：PC/iPad/Android 相当で起動・操作・セーブ・リロード復元・スクリーンショット
// 使い方: node tools/smoke.cjs <出力先ディレクトリ>（サーバー不要：Playwright内でファイルを配信）
const { chromium, devices } = require('playwright');
const fs = require('fs'); const path = require('path');
const ROOT = process.env.WSG_ROOT || path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
async function serveFiles(ctx) {
  await ctx.route('http://wsg.local/**', (route) => {
    let p = new URL(route.request().url()).pathname; if (p.endsWith('/')) p += 'index.html';
    const f = path.join(ROOT, p);
    if (!f.startsWith(ROOT) || !fs.existsSync(f)) return route.fulfill({ status: 404, body: 'nf' });
    route.fulfill({ status: 200, contentType: TYPES[path.extname(f)] || 'application/octet-stream', body: fs.readFileSync(f) });
  });
}
(async () => {
  const out = process.argv[2] || '.';
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const errors = [];
  const targets = [['pc', { viewport: { width: 1280, height: 720 } }], ['ipad', devices['iPad Pro 11 landscape']], ['android', devices['Pixel 7 landscape'] || devices['Pixel 5 landscape']]];
  for (const [name, opts] of targets) {
    const ctx = await browser.newContext({ ...opts, serviceWorkers: 'block' }); await serveFiles(ctx); const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text()}`); });
    await page.goto('http://wsg.local/index.html');
    await page.waitForFunction(() => !document.querySelector('#loading'), null, { timeout: 120000 });
    await page.waitForTimeout(2500);
    const r = await page.evaluate(() => {
      const w = window.__wsg; const s = w.sim;
      w.actions.dig(); w.actions.fell(); w.actions.gather();
      return { inv: Object.keys(s.inventory), plants: s.plants.plants.length, seed: s.seed, t: s.time.t };
    });
    await page.screenshot({ path: `${out}/screenshot-${name}.png` });
    if (name === 'pc') {
      await page.evaluate(() => window.__wsg.actions.save());
      await page.waitForFunction(() => document.querySelector('#toast').textContent.includes('セーブ完了'), null, { timeout: 120000 });
      console.log('save:', await page.textContent('#toast'));
      const snap = () => page.evaluate(() => { const s = window.__wsg.sim; return { seed: s.seed, changes: s.changes, inv: s.inventory, logs: s.plants.logs.length, stumps: s.plants.stumps.length }; });
      const before = await snap();
      await page.reload();
      await page.waitForFunction(() => !document.querySelector('#loading'), null, { timeout: 120000 });
      const after = await snap();
      console.log('save/reload:', JSON.stringify(before) === JSON.stringify(after) ? 'OK' : 'MISMATCH', JSON.stringify(before), JSON.stringify(after));
      // フェーズ2：建築・家具・室内環境
      const house = await page.evaluate(() => {
        const w = window.__wsg, s = w.sim; Object.assign(s.settings, { freeBuild: true, infiniteItems: true, timeScale: 1 });
        const C = 2, p = s.player; const cx = Math.floor(p.x / C) + 2, cz = Math.floor(p.z / C) - 1;
        const h = s.world.height[cz * 256 + cx];
        for (let z = cz - 3; z <= cz + 4; z++) for (let x = cx - 3; x <= cx + 4; x++) { s.world.height[z * 256 + x] = h; s.world.baseHeight[z * 256 + x] = h; s.water.depth[z * 256 + x] = 0; }
        for (const q of s.plants.plants) if (Math.abs(q.x / C - cx - 1) < 4 && Math.abs(q.z / C - cz - 1) < 4) q.dead = true; s.plants.prune();
        const S = s.structure, put = (t, pos) => { const r = S.place(t, pos); if (!r.ok) throw new Error(t + ' ' + r.reason); return r.part; };
        for (const [x, z] of [[cx, cz], [cx + 1, cz]]) { put('found_slab', { cx: x, cz: z, lv: 0 }); put('floor_oak', { cx: x, cz: z, lv: 0 }); }
        put('window', { cx, cz, lv: 0, side: 'n' }); put('wall_plank', { cx: cx + 1, cz, lv: 0, side: 'n' });
        put('door', { cx, cz: cz + 1, lv: 0, side: 'n' }); put('window', { cx: cx + 1, cz: cz + 1, lv: 0, side: 'n' });
        put('wall_stone', { cx, cz, lv: 0, side: 'w' }); put('wall_plank', { cx: cx + 2, cz, lv: 0, side: 'w' });
        for (const x of [cx, cx + 1]) put('roof_thatch', { cx: x, cz, lv: 0 });
        s.indoor.detect();
        p.x = cx * C + 1; p.z = cz * C + 1.2; p.y = h + 0.4 + 0.03 + 1.65; p.yaw = Math.PI / 2;
        const X = cx * C, Z = cz * C, F = s.furniture;
        const at = (id, x, z, yaw = 0) => { p.x = x; p.z = z + 1.6; p.yaw = 0; const e = F.place(id).entity; e.x = x; e.z = z; e.yaw = yaw; e.y = s.entities.supportHeight(e) + s.entities.halfHeight(e); return e; };
        at('bed', X + 0.6, Z + 1.0); const stove = at('wood_stove', X + 3.6, Z + 0.45); const table = at('table', X + 2.2, Z + 1.1);
        const lamp = at('oil_lamp', X + 2.2, Z + 1.1); at('shelf', X + 3.75, Z + 1.5, Math.PI / 2); at('clock', X + 1.5, Z + 0.15); at('curtain', X + 1, Z + 0.12); at('chair', X + 2.2, Z + 1.75);
        s.furniture.toggleLamp(lamp); stove.f.fuelKg = 20; s.furniture.light(stove);
        s.time.t = Math.floor(s.time.t / 86400) * 86400 + 86400 + 3600 * 20;
        s.catchUp(3600 * 2);
        p.x = X + 3.5; p.z = Z + 1.75; p.y = h + 0.33 + 1.65; p.yaw = -Math.PI / 2 - 0.25; p.pitch = -0.3;
        const room = s.indoor.roomAt(p.x, p.z, p.y - 1.65), st = room && s.indoor.state.get(room.id);
        return { parts: S.parts.size, rooms: s.indoor.rooms.length, roomT: st?.T, outT: s.airT[s.playerCell()], ctx: w.contextActions().map((a) => a[0]) };
      });
      console.log('house:', JSON.stringify(house));
      await page.waitForTimeout(2500);
      await page.screenshot({ path: `${out}/screenshot-pc-interior.png` });
      await page.evaluate(() => { const s = window.__wsg.sim, p = s.player; const X = Math.floor(p.x / 2) * 2 - 2, Z = Math.floor(p.z / 2) * 2; p.x = X - 4; p.z = Z + 7; p.y = s.heightAt(p.x, p.z) + 1.65; p.yaw = Math.atan2(6, 6); p.pitch = -0.12; s.time.t += 3600 * 13; });
      await page.waitForTimeout(2500);
      await page.screenshot({ path: `${out}/screenshot-pc-house.png` });
      // フェーズ3：畑・果樹・家畜
      const farm = await page.evaluate(() => {
        const s = window.__wsg.sim, p = s.player, A = s.animals;
        const bx = p.x + 6, bz = p.z;
        for (let k = 0; k < 8; k++) { const pl = s.farm.till(bx + (k % 4) * 2, bz + Math.floor(k / 4) * 2).plot; s.farm.plant(pl, ['wheat', 'cabbage', 'tomato', 'corn'][k % 4]); pl.crop.stage = 4; pl.crop.gdd = 1000; pl.crop.biomass = 0.8; }
        const t = s.farm.plantTree(bx + 10, bz + 2, 'apple'); Object.assign(t, { age: 6, fruits: 20, fruitSize: 0.8, sugar: 0.9 });
        for (const [id, n] of [['cow', 2], ['sheep', 4], ['chicken', 5], ['dog', 1], ['horse', 1]]) for (let k = 0; k < n; k++) A.spawn(id, bx + 4 + Math.random() * 8, bz - 6 + Math.random() * 4, { herd: id + 'H' });
        s.farm.version++;
        p.yaw = Math.PI / 2 + 0.3; p.pitch = -0.2; p.y = s.heightAt(p.x, p.z) + 1.65;
        s.time.t = Math.floor(s.time.t / 86400) * 86400 + 86400 + 10 * 3600;
        return { animals: A.list.length, species: new Set(A.list.map((a) => a.sp)).size, plots: s.farm.plots.size };
      });
      console.log('farm:', JSON.stringify(farm));
      await page.waitForTimeout(3000);
      await page.screenshot({ path: `${out}/screenshot-pc-farm.png` });
      // フェーズ4：三人称のキャラクター・たき火で料理
      const cook = await page.evaluate(() => {
        const w = window.__wsg, s = w.sim, p = s.player;
        p.x -= 3; p.y = s.heightAt(p.x, p.z) + 1.65; p.yaw = Math.PI / 2; p.pitch = -0.15;
        const fire = s.furniture.place('campfire').entity; fire.f.fuelKg = 10; s.furniture.light(fire);
        const c = s.furniture.startCooking(fire, 'pot'); c.addWater(1); c.power = 1; c.add('crop_potato', 0.15, 'small');
        for (let k = 0; k < 120; k++) s.step(0.1, {});
        return { waterT: c.waterT, done: c.items[0].done, clo: s.wardrobe.clo(), items: Object.keys(window.__wsg.sim.inventory).length };
      });
      console.log('cook:', JSON.stringify(cook));
      await page.keyboard.press('KeyV');
      await page.waitForTimeout(2500);
      await page.screenshot({ path: `${out}/screenshot-pc-avatar.png` });
      await page.keyboard.press('KeyV');
      // フェーズ5：電力・機械・乗り物・船
      const ind = await page.evaluate(() => {
        const s = window.__wsg.sim, p = s.player, F = s.furniture;
        const at = (id, dx, dz) => { const e = F.place(id).entity; e.x = p.x + dx; e.z = p.z + dz; e.y = s.heightAt(e.x, e.z) + s.entities.halfHeight(e); return e; };
        const pv = at('solar_panel', 4, -4), bat = at('battery_bank', 5, -2), lamp = at('electric_lamp', 6, -4), wt = at('wind_turbine', 8, -8), saw = at('sawmill_machine', 4, 4);
        for (const e of [bat, lamp, wt, saw]) s.power.connect(pv, e); lamp.f.on = true; bat.f.wh = 4000;
        const car = s.vehicles.spawn('pickup', p.x - 4, p.z + 6, 0.5); car.engineOn = true;
        for (let k = 0; k < 30; k++) s.step(0.1, {});
        return { gen: Math.round(pv.f.output ?? 0), lamp: lamp.f.powered, saw: Math.round(saw.f.rpm), vehicles: s.vehicles.list.length, items: Object.keys(window.__wsg.sim.inventory).length };
      });
      console.log('industry:', JSON.stringify(ind));
      await page.waitForTimeout(2000);
      await page.screenshot({ path: `${out}/screenshot-pc-industry.png` });
      const fps = await page.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 3000) requestAnimationFrame(f); else r(n / 3); }; requestAnimationFrame(f); }));
      console.log('fps(swiftshader):', fps.toFixed(1));
      await page.evaluate(() => { const s = window.__wsg.sim; s.time.t += 86400 * 84 + 3600 * 10; s.weather.cloudCover = 0.95; s.weather.precip = 0.9; s.weather.pressure = 985; s.refreshAirTemp(); });
      await page.waitForTimeout(3000);
      await page.screenshot({ path: `${out}/screenshot-pc-winter-storm.png` });
      await page.evaluate(() => { const s = window.__wsg.sim; s.time.t += 86400 * 30 + 3600 * 9; s.weather.cloudCover = 0.1; s.weather.precip = 0; s.weather.pressure = 1025; s.refreshAirTemp(); });
      await page.waitForTimeout(2500);
      await page.screenshot({ path: `${out}/screenshot-pc-dusk.png` });
    }
    console.log(name, JSON.stringify(r));
    await ctx.close();
  }
  console.log('errors:', errors.length ? errors : 'none');
  await browser.close();
})();
