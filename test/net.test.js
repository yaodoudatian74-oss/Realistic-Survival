import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/sim/simulation.js';
import { defaultSettings } from '../src/core/config.js';
import { Host, Guest, NET_ACTIONS, MAX_PLAYERS } from '../src/net/protocol.js';
import { encodeSDP, decodeSDP } from '../src/net/webrtc.js';

// メモリ内の双方向チャンネル（JSONで複製し、非同期に届ける＝実際の通信に近い）
function pipe() {
  const a = { onmessage: null, onclose: null }, b = { onmessage: null, onclose: null };
  const deliver = (to, m) => setTimeout(() => to.onmessage?.(JSON.parse(JSON.stringify(m))), 1);
  a.send = (m) => deliver(b, m); b.send = (m) => deliver(a, m);
  a.close = () => { setTimeout(() => { a.onclose?.(); b.onclose?.(); }, 1); }; b.close = a.close;
  return [a, b];
}
const wait = (ms = 30) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 4000) { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timeout'); await wait(10); } }
function mkHost(approve = async () => true) { const sim = new Simulation({ seed: 2024, populate: false, settings: defaultSettings(5) }); return new Host(sim, { approve, actions: NET_ACTIONS }); }
async function join(host, name = 'ゲスト', token = 't-' + name) { const [h, g] = pipe(); host.attach(h); const guest = new Guest({ name, token }); guest.attach(g); await until(() => guest.sim || guest.events.some((e) => e.type === 'deny')); return { guest, h, g }; }

test('第95章: ホスト承認後に世界のスナップショットを受け取り、同じ世界になる', async () => {
  const host = mkHost();
  host.sim.structure.place('found_stone', { cx: 120, cz: 120, lv: 0 });
  const { guest } = await join(host);
  assert.equal(guest.sim.seed, host.sim.seed);
  assert.equal(guest.sim.structure.parts.size, host.sim.structure.parts.size);
  assert.equal(guest.sim.world.height[5000], host.sim.world.height[5000]);
});
test('第95章: ホストが拒否すると参加できない。最大8人', async () => {
  const deny = mkHost(async () => false);
  const r = await join(deny); assert.ok(r.guest.events.some((e) => e.type === 'deny'));
  const host = mkHost(); const gs = [];
  for (let k = 0; k < MAX_PLAYERS - 1; k++) gs.push(await join(host, 'g' + k));
  assert.equal(host.playerCount(), MAX_PLAYERS);
  const extra = await join(host, 'extra'); assert.ok(extra.guest.events.some((e) => e.type === 'deny' && /満員/.test(e.reason)));
});
test('第95章: 参加者の操作はホストが実行し、差分同期で全員に反映。同じ操作番号は二重実行しない（アイテム重複防止）', async () => {
  const host = mkHost(); const a = await join(host, 'A'), b = await join(host, 'B');
  const ps = host.players.get(a.guest.id); const x = ps.player.x + 3, z = ps.player.z;
  const r = await a.guest.action('dig', x, z); assert.ok(r.ok);
  const cnt = Object.values(host.players.get(a.guest.id).inventory).reduce((s, v) => s + v.count, 0);
  a.guest.resend(a.guest.seq, 'dig', [x, z]); await wait(50);
  assert.equal(Object.values(host.players.get(a.guest.id).inventory).reduce((s, v) => s + v.count, 0), cnt, '再送しても1回分');
  assert.equal(host.sim.inventory.stone_axe.count, 1, 'ホスト自身の所持品は変わらない');
  host.tick(); await wait(60);
  const i = Math.floor(z / 2) * 256 + Math.floor(x / 2);
  assert.ok(Math.abs(b.guest.sim.world.height[i] - host.sim.world.height[i]) < 1e-3, '他の参加者にも地形の変化が届く');
  // 同じ物を2人が同時に拾う → 1人だけ成功
  const e = host.sim.entities.spawn('nail', ps.player.x, ps.player.y, ps.player.z, { qty: 5 });
  const [r1, r2] = await Promise.all([a.guest.action('pickUp', e.id), b.guest.action('pickUp', e.id)]);
  assert.equal([r1.ok, r2.ok].filter(Boolean).length, 1);
});
test('第95章: 建築権限のない参加者は掘れない。瞬間移動は補正される', async () => {
  const host = mkHost(); const a = await join(host, 'V');
  host.setPermission(a.guest.id, 'visitor');
  const r = await a.guest.action('dig', 100, 100); assert.equal(r.ok, false); assert.match(r.reason, /権限/);
  const p = host.players.get(a.guest.id).player; const x0 = p.x;
  a.guest.sim.player.x += 300; a.guest.sendInput(); await wait(40);
  assert.ok(Math.abs(host.players.get(a.guest.id).player.x - x0) < 1, 'ホスト側は採用しない');
  assert.ok(Math.abs(a.guest.sim.player.x - x0) < 1, '参加者側も補正される');
});
test('第95章: 切断しても再接続すると所持品と位置が戻る。参加者はセーブを書き換えない', async () => {
  const host = mkHost(); const a = await join(host, 'R', 'token-R');
  const ps = host.players.get(a.guest.id); ps.inventory.nail = { count: 42 };
  a.h.close(); await wait(30);
  assert.equal(host.players.get(a.guest.id).connected, false);
  const again = await join(host, 'R', 'token-R');
  assert.equal(again.guest.id, a.guest.id); assert.equal(again.guest.sim.inventory.nail.count, 42);
  assert.equal(again.guest.sim.isGuest, true);
});
test('第95章: 遅延補正（他プレイヤーは補間表示）と接続コードの圧縮', async () => {
  const g = new Guest({ name: 'x', token: 'y' }); const now = Date.now();
  g.remote.set('h', { name: 'H', buf: [{ t: now - 300, x: 0, y: 0, z: 0 }, { t: now - 50, x: 10, y: 0, z: 0 }] });
  const p = g.remoteAt('h', now); assert.ok(p.x > 3 && p.x < 10, `${p.x}`);
  const sdp = { type: 'offer', sdp: 'v=0\r\no=- 46117 2 IN IP4 127.0.0.1\r\n' + 'a=candidate:1 1 udp 2122260223 192.168.1.20 54321 typ host\r\n'.repeat(4) + 'a=fingerprint:sha-256 ' + 'AB:'.repeat(31) + 'CD\r\n' };
  const code = await encodeSDP(sdp); assert.ok(code.startsWith('WSG1:') && code.length < sdp.sdp.length);
  assert.deepEqual(await decodeSDP(code), sdp);
});

import { serialize, deserialize } from '../src/save/save.js';
test('第96章: マルチプレイ保存：ホストのセーブに参加者の所持品が残り、再起動後の再接続で戻る', async () => {
  const host = mkHost(); const a = await join(host, 'S', 'token-S');
  host.players.get(a.guest.id).inventory.screw = { count: 77 };
  host.persist(); const saved = serialize(host.sim);
  const host2 = new Host(deserialize(saved), { approve: async () => true, actions: NET_ACTIONS });
  const again = await join(host2, 'S', 'token-S');
  assert.equal(again.guest.sim.inventory.screw.count, 77);
});
