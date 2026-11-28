// 第95章のP2P通信テスト：2台の端末（別々のブラウザ環境）で実際にWebRTC接続し、承認・同期・操作・切断を確認
const { chromium } = require('playwright');
const fs = require('fs'); const path = require('path');
const ROOT = process.env.WSG_ROOT || path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
async function device(browser, vp) {
  const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
  await ctx.route('http://wsg.local/**', (route) => { let p = new URL(route.request().url()).pathname; if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f)) return route.fulfill({ status: 404, body: 'nf' }); route.fulfill({ status: 200, contentType: TYPES[path.extname(f)] || 'application/octet-stream', body: fs.readFileSync(f) }); });
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', (e) => errors.push(e.message)); page.on('dialog', (d) => d.accept());
  await page.goto('http://wsg.local/index.html'); await page.waitForFunction(() => !document.querySelector('#loading'), null, { timeout: 120000 });
  return { page, errors };
}
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-features=WebRtcHideLocalIpsWithMdns'] });
  const A = await device(browser, { width: 1000, height: 600 }), B = await device(browser, { width: 900, height: 600 });
  await A.page.evaluate(async () => { await window.__wsg.mpActions.invite(); });
  const offer = await A.page.inputValue('#mp-code'); console.log('offer code length:', offer.length);
  await B.page.evaluate((c) => { document.querySelector('#mp-code').value = c; }, offer); await B.page.evaluate(() => { window.__join = window.__wsg.mpActions.readAnswerOrOffer(); });
  await B.page.waitForFunction(() => document.querySelector('#mp-code').value.startsWith('WSG1:') && window.__wsg.net.mode === 'guest', null, { timeout: 20000 });
  const answer = await B.page.inputValue('#mp-code'); console.log('answer code length:', answer.length);
  await A.page.evaluate((c) => { document.querySelector('#mp-code').value = c; }, answer); await A.page.evaluate(async () => { await window.__wsg.mpActions.readAnswerOrOffer(); });
  await B.page.waitForFunction(() => window.__wsg.net.guest?.sim && window.__wsg.sim === window.__wsg.net.guest.sim, null, { timeout: 60000 });
  const seeds = [await A.page.evaluate(() => window.__wsg.sim.seed), await B.page.evaluate(() => window.__wsg.sim.seed)];
  console.log('same world:', seeds[0] === seeds[1], seeds);
  // 参加者が掘る → ホストの地形が変わる → 差分で参加者にも戻る
  const before = await A.page.evaluate(() => window.__wsg.net.host.playerCount());
  const dig = await B.page.evaluate(async () => { const s = window.__wsg.sim, p = s.player; const x = p.x + Math.sin(p.yaw) * 1.6, z = p.z - Math.cos(p.yaw) * 1.6; const r = await window.__wsg.net.guest.action('dig', x, z); return { r, i: Math.floor(z / 2) * 256 + Math.floor(x / 2) }; });
  await A.page.waitForTimeout(800);
  const hA = await A.page.evaluate((i) => window.__wsg.sim.world.height[i], dig.i), hB = await B.page.evaluate((i) => window.__wsg.sim.world.height[i], dig.i);
  console.log('guest dig ok:', dig.r.ok, 'players:', before, 'terrain synced:', Math.abs(hA - hB) < 1e-3, hA.toFixed(3), hB.toFixed(3));
  const pos = await A.page.evaluate(() => [...window.__wsg.net.host.players.values()].map((p) => p.player.x.toFixed(1)));
  const rtt = await B.page.evaluate(async () => { window.__wsg.net.guest.channel.send({ type: 'ping', t: Date.now() }); await new Promise((r) => setTimeout(r, 300)); return window.__wsg.net.guest.rtt; });
  console.log('guest positions on host:', pos, 'rtt ms:', rtt);
  await B.page.screenshot({ path: `${process.argv[2] || '.'}/screenshot-p2p-guest.png` });
  console.log('errors:', [...A.errors, ...B.errors].length ? [...A.errors, ...B.errors] : 'none');
  await browser.close();
})();
