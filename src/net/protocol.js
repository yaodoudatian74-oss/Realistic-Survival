// 第95章：P2P通信の超強化（最大8人・ホスト承認・リアルタイム同期・差分同期・遅延補正・再接続・切断対策・セーブ保護・アイテム重複防止・建築権限）
// 通信路は抽象化（WebRTC DataChannel／テスト用のメモリ内チャンネル）。ホストが唯一の正しい世界を持つ
import { snapshot, loadSnapshot, DeltaTracker, applyDelta } from './sync.js';
import { Body } from '../sim/body.js';
import { Wardrobe } from '../sim/clothing.js';

export const MAX_PLAYERS = 8, PROTOCOL = 1, RECONNECT_MS = 10 * 60 * 1000;
// プレイヤーごとの状態（ホスト側）：位置・所持品・身体・衣服
export function newPlayerState(sim) { return { player: { x: sim.player.x + 2, z: sim.player.z + 2, y: sim.player.y, yaw: 0, pitch: 0 }, inventory: { stone_axe: { count: 1, dur: 120, sharp: 1 } }, body: new Body(), wardrobe: new Wardrobe() }; }
// ある参加者として操作を実行（所持品・位置・身体を一時的に切り替え、結果を検証してから戻す）
export function withPlayer(sim, ps, fn) {
  const saved = { player: sim.player, inventory: sim.inventory, body: sim.body, wardrobe: sim.wardrobe };
  Object.assign(sim, { player: ps.player, inventory: ps.inventory, body: ps.body, wardrobe: ps.wardrobe });
  try { return fn(); } finally { Object.assign(sim, saved); }
}

export class Host {
  constructor(sim, { approve = async () => true, actions } = {}) {
    this.sim = sim; this.approve = approve; this.actions = actions; this.peers = new Map(); this.players = new Map(); this.tracker = new DeltaTracker(sim); this.perms = new Map(); this.log = [];
    sim.dirtyCells = sim.dirtyCells ?? new Set();
    // セーブから参加者の枠を復元（同じ端末が再接続すると所持品・位置が戻る）
    for (const p of sim.netPlayers ?? []) { const body = Object.assign(new Body(), p.body); this.players.set(p.id, { token: p.token, name: p.name, player: p.player, inventory: p.inventory, body, wardrobe: Wardrobe.fromJSON(p.wardrobe), seen: new Set(), connected: false, leftAt: Date.now() }); this.perms.set(p.id, p.perm ?? 'build'); }
  }
  // セーブ前に参加者の状態を世界データへ書き込む
  persist() { this.sim.netPlayers = [...this.players.entries()].map(([id, p]) => ({ id, token: p.token, name: p.name, player: p.player, inventory: p.inventory, body: { ...p.body }, wardrobe: p.wardrobe.toJSON(), perm: this.perms.get(id) })); }
  playerCount() { return 1 + [...this.players.values()].filter((p) => p.connected).length; }
  attach(channel) {
    const peer = { channel, id: null, lastSeq: -1 };
    channel.onmessage = (m) => this.onMessage(peer, m).catch((e) => this.log.push(String(e)));
    channel.onclose = () => { if (peer.id) { const ps = this.players.get(peer.id); if (ps) { ps.connected = false; ps.leftAt = Date.now(); } this.log.push(`${peer.id} 切断`); } };
    return peer;
  }
  async onMessage(peer, m) {
    switch (m.type) {
      case 'hello': {
        if (m.protocol !== PROTOCOL) return peer.channel.send({ type: 'deny', reason: 'バージョンが違います' });
        const back = [...this.players.entries()].find(([, p]) => p.token === m.token);
        if (!back && this.playerCount() >= MAX_PLAYERS) return peer.channel.send({ type: 'deny', reason: `満員です（最大${MAX_PLAYERS}人）` });
        if (!back && !(await this.approve(m.name))) return peer.channel.send({ type: 'deny', reason: 'ホストが参加を許可しませんでした' });
        let id, ps;
        if (back && Date.now() - (back[1].leftAt ?? 0) < RECONNECT_MS) { [id, ps] = back; this.log.push(`${m.name} 再接続`); } // 再接続：所持品と位置を復元
        else { id = 'p' + Math.random().toString(36).slice(2, 8); ps = { ...newPlayerState(this.sim), token: m.token, name: m.name, seen: new Set() }; this.players.set(id, ps); this.perms.set(id, 'build'); }
        ps.connected = true; peer.id = id; this.peers.set(id, peer);
        peer.channel.send({ type: 'welcome', id, snapshot: await snapshot(this.sim), me: this.mine(id) });
        break;
      }
      case 'input': { // 位置：速度の上限を超える移動（瞬間移動）は修正して送り返す
        const ps = this.players.get(peer.id); if (!ps) return;
        const dt = Math.max(0.05, (m.t - (ps.lastInputT ?? m.t - 100)) / 1000), dist = Math.hypot(m.x - ps.player.x, m.z - ps.player.z);
        ps.lastInputT = m.t;
        if (dist > 12 * dt + 2 && !this.sim.settings.flight) peer.channel.send({ type: 'correct', x: ps.player.x, y: ps.player.y, z: ps.player.z });
        else Object.assign(ps.player, { x: m.x, y: m.y, z: m.z, yaw: m.yaw, pitch: m.pitch, anim: m.anim });
        break;
      }
      case 'action': { // 操作：ホストだけが実行。同じ番号の重複は無視（アイテム重複防止）
        const ps = this.players.get(peer.id); if (!ps) return;
        if (ps.seen.has(m.seq)) return peer.channel.send({ type: 'result', seq: m.seq, dup: true });
        ps.seen.add(m.seq); if (ps.seen.size > 500) ps.seen = new Set([...ps.seen].slice(-200));
        const fn = this.actions?.[m.name];
        if (!fn) return peer.channel.send({ type: 'result', seq: m.seq, ok: false, reason: '不明な操作' });
        if (fn.build && this.perms.get(peer.id) !== 'build') return peer.channel.send({ type: 'result', seq: m.seq, ok: false, reason: '建築・掘削の権限がありません' });
        const r = withPlayer(this.sim, ps, () => fn(this.sim, ...(m.args ?? [])));
        peer.channel.send({ type: 'result', seq: m.seq, ...r, me: this.mine(peer.id) });
        break;
      }
      case 'chat': this.broadcast({ type: 'chat', from: this.players.get(peer.id)?.name, text: String(m.text).slice(0, 200) }); break;
      case 'ping': peer.channel.send({ type: 'pong', t: m.t }); break;
    }
  }
  mine(id) { const ps = this.players.get(id); return { inventory: ps.inventory, body: ps.body, player: ps.player }; }
  setPermission(id, perm) { this.perms.set(id, perm); }
  kick(id) { const p = this.peers.get(id); p?.channel.send({ type: 'deny', reason: 'ホストにより退出' }); p?.channel.close?.(); }
  // 定期配信：差分＋全員の位置（ホスト自身も含む）
  tick() {
    const d = this.tracker.build();
    const others = [{ id: 'host', name: 'ホスト', ...this.sim.player }, ...[...this.players.entries()].filter(([, p]) => p.connected).map(([id, p]) => ({ id, name: p.name, ...p.player }))];
    for (const [id, peer] of this.peers) { if (!this.players.get(id)?.connected) continue; peer.channel.send({ type: 'delta', d, players: others.filter((o) => o.id !== id), me: this.mine(id), now: Date.now() }); }
    // 切断から一定時間たった枠を解放
    for (const [id, p] of this.players) if (!p.connected && Date.now() - (p.leftAt ?? 0) > RECONNECT_MS) { this.players.delete(id); this.peers.delete(id); }
  }
  broadcast(m) { for (const p of this.peers.values()) p.channel.send(m); }
}

export class Guest {
  constructor({ name, token }) { this.name = name; this.token = token; this.seq = 0; this.pending = new Map(); this.remote = new Map(); this.sim = null; this.id = null; this.events = []; }
  attach(channel) {
    this.channel = channel;
    channel.onmessage = (m) => this.onMessage(m).catch((e) => this.events.push({ type: 'error', text: String(e) }));
    channel.onclose = () => this.events.push({ type: 'disconnected' });
    channel.send({ type: 'hello', protocol: PROTOCOL, name: this.name, token: this.token });
  }
  async onMessage(m) {
    switch (m.type) {
      case 'welcome': this.id = m.id; this.sim = await loadSnapshot(m.snapshot); this.sim.isGuest = true; this.applyMe(m.me, true); this.events.push({ type: 'welcome' }); break;
      case 'deny': this.events.push({ type: 'deny', reason: m.reason }); break;
      case 'delta': if (!this.sim) return; applyDelta(this.sim, m.d); this.applyMe(m.me, false); for (const o of m.players) { const r = this.remote.get(o.id) ?? { buf: [] }; r.name = o.name; r.buf.push({ t: m.now, x: o.x, y: o.y, z: o.z, yaw: o.yaw, anim: o.anim }); if (r.buf.length > 10) r.buf.shift(); this.remote.set(o.id, r); } for (const id of this.remote.keys()) if (!m.players.some((o) => o.id === id)) this.remote.delete(id); break;
      case 'result': { const cb = this.pending.get(m.seq); this.pending.delete(m.seq); if (m.me) this.applyMe(m.me, false); cb?.(m); break; }
      case 'correct': if (this.sim) Object.assign(this.sim.player, { x: m.x, y: m.y, z: m.z }); break;
      case 'chat': this.events.push(m); break;
      case 'pong': this.rtt = Date.now() - m.t; break;
    }
  }
  // 自分の所持品・身体はホストの値を正とする（位置は自分で予測し、大きくずれたときだけ補正）
  applyMe(me, first) {
    if (!this.sim || !me) return;
    this.sim.inventory = me.inventory; Object.assign(this.sim.body, me.body);
    if (first || Math.hypot(me.player.x - this.sim.player.x, me.player.z - this.sim.player.z) > 6) Object.assign(this.sim.player, me.player);
    this.sim.recalcWeight?.();
  }
  sendInput() { const p = this.sim?.player; if (p) this.channel.send({ type: 'input', t: Date.now(), x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, anim: p.anim }); }
  action(name, ...args) { const seq = ++this.seq; return new Promise((res) => { this.pending.set(seq, res); this.channel.send({ type: 'action', seq, name, args }); }); }
  resend(seq, name, args) { this.channel.send({ type: 'action', seq, name, args }); } // 再送（同じ番号なら二重実行されない）
  // 遅延補正：他のプレイヤーは100ms前の位置を補間して表示
  remoteAt(id, now = Date.now()) {
    const r = this.remote.get(id); if (!r?.buf.length) return null;
    const t = now - 100, b = r.buf; let a = b[0], c = b[b.length - 1];
    for (let k = 0; k < b.length - 1; k++) if (b[k].t <= t && b[k + 1].t >= t) { a = b[k]; c = b[k + 1]; break; }
    const u = c.t === a.t ? 1 : Math.min(1, Math.max(0, (t - a.t) / (c.t - a.t)));
    return { x: a.x + (c.x - a.x) * u, y: a.y + (c.y - a.y) * u, z: a.z + (c.z - a.z) * u, yaw: c.yaw, name: r.name, anim: c.anim };
  }
}
// ホストで実行できる操作（build=true は建築権限が必要）
export const NET_ACTIONS = {
  dig: Object.assign((sim, x, z) => { const r = sim.dig(x, z); sim.dirtyCells?.add(r.cell); return { ok: true, msg: `${r.material}を入手` }; }, { build: true }),
  fill: Object.assign((sim, x, z) => { const r = sim.fill(x, z); if (r) sim.dirtyCells?.add(r.cell); return { ok: !!r }; }, { build: true }),
  fell: Object.assign((sim, x, z, yaw) => { const r = sim.fellNearest(x, z, yaw); return { ok: !!r && !r.needTool, msg: r?.needTool ? '斧が必要です' : r ? '伐採した' : '対象なし' }; }, { build: true }),
  gather: (sim, x, z) => { const r = sim.gather(x, z); return { ok: !!r, msg: r?.msg }; },
  place: Object.assign((sim, type, pos) => { const r = sim.structure.place(type, pos); return { ok: r.ok, reason: r.reason }; }, { build: true }),
  work: Object.assign((sim, key) => { const p = sim.structure.parts.get(key); if (!p) return { ok: false, reason: '対象なし' }; const r = sim.structure.work(p); return { ok: r.ok, reason: r.reason }; }, { build: true }),
  craft: (sim, id) => sim.craft(id),
  pickUp: (sim, entId) => { const e = sim.entities.byId(entId); return e ? sim.pickUp(e) : { ok: false, reason: '既にありません' }; }, // 同じ物を2人が同時に拾っても1人だけ
  eat: (sim, id) => { if (!(sim.inventory[id]?.count > 0)) return { ok: false, reason: '持っていません' }; sim.removeItem(id, 1); return { ok: true }; },
  give: (sim, id, n) => ({ ok: !!(sim.inventory[id]?.count >= n) }),
};
