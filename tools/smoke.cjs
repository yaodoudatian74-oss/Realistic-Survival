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
